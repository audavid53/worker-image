import { z } from "zod";
import { HttpError } from "./server/errors";
import { clipSeconds, MAX_CLIP_SECONDS, MIN_CLIP_SECONDS, promptLimit, supports, VIDEO_OPTION_IDS, VIDEO_OPTIONS, type VideoOptionInfo } from "./video-options";

// Request validation and the per-model request body (pure, unit-tested in tests/video.test.ts).

const mediaUrl = z.string().regex(/^\/media\/[a-zA-Z0-9_-]+\/[a-z0-9-]+\/[0-9a-f-]{36}\.(png|jpg|webp)$/, "references must be uploaded images");
export const VideoRequest = z.object({
  projectId: z.string().max(64),
  segmentId: z.string().max(80),
  option: z.enum(VIDEO_OPTION_IDS),
  seconds: z.number().min(MIN_CLIP_SECONDS).max(MAX_CLIP_SECONDS).transform(clipSeconds),
  aspect: z.enum(["9:16", "16:9", "1:1"]),
  prompt: z.string().trim().min(10).max(12_000),
  previzUrl: z.string().regex(/^\/media\/[a-zA-Z0-9_-]+\/video\/[0-9a-f-]{36}\.(mp4|webm)$/, "the previz must be uploaded").optional(),
  referenceImageUrls: z.array(mediaUrl).max(9),
  seed: z.number().int().min(0).max(2 ** 32 - 1).optional(),
  requestKey: z.string().regex(/^[\w-]{8,128}$/),
  /** reference: the block-out video (and pictures) guide the motion; frame: start from the block-out's first frame (cheaper); words: the prompt and pictures only. */
  mode: z.enum(["reference", "frame", "words"]).default("reference"),
});
export type VideoRequestT = z.infer<typeof VideoRequest>;

/** How each model names its references in the prompt (the studio may write @Image1, @Video1). */
function refWords(prompt: string, family: string) {
  const sub = (img: string, vid: string) => prompt.replace(/@Image(\d+)/g, img).replace(/@Video(\d+)/g, vid);
  switch (family) {
    case "seedance":
      return sub("[Image$1]", "[Video$1]");
    case "kling":
      return sub("@image_$1", "@video_$1");
    case "ws-seedance":
    case "ws-wan":
      // WaveSpeed reference-to-video names inputs "@Image 1", "@Video 1".
      return sub("@Image $1", "@Video $1");
    case "ws-seedance-i2v":
    case "ws-wan-i2v":
      return sub("the start frame", "the motion described");
    case "omni":
      return sub("reference image $1", "the input video");
    default:
      return sub("reference image $1", "reference video $1");
  }
}

/** First-frame mode: one picture (the block-out's first frame) and the prompt; nothing else is sent. */
function frameInput(input: VideoRequestT, option: VideoOptionInfo, image: string | undefined): { provider: VideoOptionInfo["provider"]; model: string; input: Record<string, unknown> } {
  if (!image) throw new HttpError(400, "First-frame mode starts from the block-out's first frame. Capture the previz first.");
  const prompt = input.prompt.replace(/@Image\d+/g, "the first frame").replace(/@Video\d+/g, "the motion described");
  const max = promptLimit(option.family);
  if (prompt.length > max) throw new HttpError(400, `${option.label} prompts must be ${max} characters or fewer.`);
  const seconds = input.seconds;
  if (option.family === "minimax") {
    // Image-to-video: the first frame sets the composition; ratio follows the picture.
    return { provider: option.provider, model: option.model, input: { content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: image }, role: "first_frame" }], duration: seconds, resolution: option.resolution } };
  }
  const model = option.frame?.model ?? option.model;
  return { provider: option.provider, model, input: { prompt, image, resolution: option.resolution, aspect_ratio: input.aspect, duration: seconds, generate_audio: true, ...(option.family === "ws-wan" ? { seed: input.seed ?? 0 } : {}) } };
}

export function providerInput(input: VideoRequestT, images: string[], videos: string[]) {
  const option: VideoOptionInfo = VIDEO_OPTIONS[input.option];
  if (!supports(input.option, input.mode)) throw new HttpError(400, `${option.label} can't run in ${input.mode === "frame" ? "first-frame" : input.mode === "words" ? "words-only" : "block-out video"} mode.`);
  if (input.mode === "frame" && option.video) {
    if (input.referenceImageUrls.length > 1) throw new HttpError(400, "First-frame mode sends only the block-out's first frame.");
    return frameInput(input, option, images[0]);
  }
  if (input.referenceImageUrls.length > option.images) throw new HttpError(400, `${option.label} takes up to ${option.images} pictures.`);
  const prompt = refWords(input.prompt, option.family);
  const max = promptLimit(option.family);
  if (prompt.length > max) throw new HttpError(400, `${option.label} prompts must be ${max} characters or fewer. Switch the prompt style or shorten the sequence.`);
  const seconds = input.seconds;
  if (input.mode === "words" && !images.length && /^ws-/.test(option.family)) throw new HttpError(400, `${option.label} needs at least one picture. Add a character or place picture in World, or choose a MiniMax model.`);
  const v = videos.length && input.mode !== "words" ? videos : undefined;
  const im = images.length ? images : undefined;
  const seed = input.seed ?? 0;
  const body: Record<string, unknown> = (() => {
    switch (option.family) {
      case "minimax":
        // Reference-to-video: pictures and the previz video together (no first/last frame in this mode).
        return {
          content: [
            { type: "text", text: prompt },
            ...images.map((url) => ({ type: "image_url", image_url: { url }, role: "reference_image" })),
            ...(v ?? []).map((url) => ({ type: "video_url", video_url: { url }, role: "reference_video" })),
          ],
          duration: seconds,
          resolution: option.resolution,
          ratio: input.aspect,
        };
      case "omni":
        // Edits the previz itself; editing a video takes no pictures.
        return { prompt, video: v?.[0], reference_images: v ? undefined : images, resolution: option.resolution, aspect_ratio: input.aspect === "9:16" ? "9:16" : "16:9", duration: v ? undefined : seconds };
      case "h3lite":
        return { prompt, duration: seconds, resolution: option.resolution, ratio: input.aspect, reference_image_urls: images, reference_video_urls: v };
      case "pruna":
        return { prompt, image: im, video: v, duration: Math.max(5, seconds), resolution: option.resolution, aspect_ratio: input.aspect, mode: "cost", prompt_upsampler: "turbo", seed };
      case "kling":
        return { prompt, duration: Math.max(3, seconds), reference_images: images, reference_videos: v, aspect_ratio: input.aspect };
      case "ws-wan":
        // Wan 3.0 reference-to-video: at least one reference; previz + output must stay within 30 s.
        if (!images.length && !videos.length) throw new HttpError(400, "Wan needs the previz or at least one picture as a reference.");
        return { prompt, reference_images: im, reference_videos: v, resolution: option.resolution, aspect_ratio: input.aspect, duration: seconds, generate_audio: true, seed };
      case "ws-seedance":
        if (!images.length && !videos.length) throw new HttpError(400, "Seedance needs the previz or at least one picture as a reference.");
        return { prompt, reference_images: im, reference_videos: v, resolution: option.resolution, aspect_ratio: input.aspect, duration: seconds, generate_audio: true };
      case "ws-wan-i2v":
        if (!images.length) throw new HttpError(400, "Wan 3.0 Frame starts from a picture. Capture the previz first.");
        return { prompt, image: images[0], resolution: option.resolution, aspect_ratio: input.aspect, duration: seconds, generate_audio: true, seed };
      case "ws-seedance-i2v":
        // Image-to-video: the first picture (the previz first frame when captured) is the start frame.
        if (!images.length) throw new HttpError(400, "Seedance Fast starts from a picture. Capture the previz first.");
        return { prompt, image: images[0], resolution: option.resolution, aspect_ratio: input.aspect, duration: seconds, generate_audio: true };
      default:
        return { prompt, reference_images: images, reference_videos: v, duration: seconds, resolution: option.resolution, aspect_ratio: input.aspect, generate_audio: true, seed };
    }
  })();
  return { provider: option.provider, model: option.model, input: body };
}
