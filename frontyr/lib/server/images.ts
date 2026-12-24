import "server-only";
import { env, features } from "./env";
import { HttpError } from "./errors";
import { generationDownload, ReplicateClient, WavespeedClient } from "./providers";
import { ownPath, signedUrl } from "./storage";
import { storeMedia } from "./media";
import { loadOwnImage } from "./fetch-media";

// Image models, all billed per picture:
//  - WaveSpeed (preferred): Seedream 5.5, Nano Banana 2.1 and GPT Image 2, each with an edit model
//    that redraws from reference pictures.
//  - Google (GEMINI_API_KEY): Nano Banana straight from Google; first choice for that model.
//  - Replicate: Nano Banana, only when WaveSpeed is not configured.
// OpenAI's own gpt-image stays in lib/ai/openai.ts as the fallback for GPT Image.

export const NANO_BANANA = "google/nano-banana";
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export type Aspect3 = "square" | "portrait" | "landscape" | "tall" | "wide";
const RATIO: Record<Aspect3, string> = { square: "1:1", portrait: "2:3", landscape: "3:2", tall: "9:16", wide: "16:9" };

export type WavespeedImageModel = "seedream" | "nano-banana" | "gpt-image";
export const WAVESPEED_IMAGE: Record<WavespeedImageModel, { text: string; edit: string; label: string }> = {
  seedream: { text: "bytedance/seedream-v5.5", edit: "bytedance/seedream-v5.5/edit", label: "Seedream 5.5" },
  "nano-banana": { text: "google/nano-banana-2.1/text-to-image", edit: "google/nano-banana-2.1/edit", label: "Nano Banana 2.1" },
  "gpt-image": { text: "openai/gpt-image-2/text-to-image", edit: "openai/gpt-image-2/edit", label: "GPT Image 2" },
};

/** Which image models this server can run. */
export const imageModels = () => ({
  seedream: features.wavespeed,
  "nano-banana": features.gemini || features.wavespeed || features.replicate,
  "gpt-image": features.wavespeed || features.ai,
});

/** A reference the provider can fetch: the user's own stored picture as a signed link (data URLs are stored first). */
async function fetchableRef(url: string, userId: string): Promise<string> {
  if (url.startsWith("data:image/")) {
    const m = url.match(/^data:(image\/(png|jpeg|webp));base64,(.+)$/);
    if (!m) throw new HttpError(400, "That picture format is not supported.");
    const stored = await storeMedia(userId, "img-ref", Buffer.from(m[3], "base64"), m[1], m[2] === "jpeg" ? "jpg" : m[2]);
    if (stored.startsWith("data:")) throw new HttpError(501, "Reference pictures need storage (Supabase) to be configured.");
    url = stored;
  }
  return signedUrl(ownPath(url, userId), 3600);
}

/** Seedream, Nano Banana or GPT Image on WaveSpeed; with references it uses the model's edit endpoint. */
export async function wavespeedImage(model: WavespeedImageModel, prompt: string, aspect: Aspect3, refs: string[], userId: string): Promise<{ bytes: Uint8Array; mime: string; ext: string }> {
  const images = await Promise.all(refs.map((u) => fetchableRef(u, userId)));
  const m = WAVESPEED_IMAGE[model];
  const input: Record<string, unknown> = {
    prompt: prompt.slice(0, 4000),
    aspect_ratio: RATIO[aspect],
    resolution: "1k",
    output_format: "png",
    ...(model === "gpt-image" ? { quality: "medium" } : {}),
    ...(images.length ? { images } : {}),
  };
  const out = await new WavespeedClient(env.wavespeedKey).image(images.length ? m.edit : m.text, input);
  const bytes = await generationDownload(out, MAX_IMAGE_BYTES);
  const png = bytes[0] === 0x89 && bytes[1] === 0x50;
  return { bytes, mime: png ? "image/png" : "image/jpeg", ext: png ? "png" : "jpg" };
}

interface GeminiReply {
  candidates?: { finishReason?: string; content?: { parts?: { thought?: boolean; inlineData?: { mimeType?: string; data?: string } }[] } }[];
  promptFeedback?: { blockReason?: string };
}

/** Nano Banana from Google. The user's own pictures go in the request, in order, before the words. */
export async function geminiImage(prompt: string, aspect: Aspect3, refs: string[], userId: string): Promise<{ bytes: Uint8Array; mime: string; ext: string }> {
  const pictures = await Promise.all(refs.map((u) => loadOwnImage(u, userId)));
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiImageModel)}:generateContent`, {
    method: "POST",
    signal: AbortSignal.timeout(120_000),
    headers: { "x-goog-api-key": env.geminiKey, "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [...pictures.map((p) => ({ inlineData: { mimeType: p.mime, data: Buffer.from(p.bytes).toString("base64") } })), { text: prompt.slice(0, 6000) }] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: RATIO[aspect] } },
    }),
  });
  if (!res.ok) {
    const why = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? "";
    throw new HttpError(502, `Google: ${why.slice(0, 200) || `HTTP ${res.status}`}`);
  }
  const reply = (await res.json()) as GeminiReply;
  const picture = reply.candidates?.[0]?.content?.parts?.findLast((p) => !p.thought && p.inlineData?.data)?.inlineData;
  if (!picture?.data) throw new HttpError(502, `Google returned no picture${reply.promptFeedback?.blockReason || reply.candidates?.[0]?.finishReason ? ` (${reply.promptFeedback?.blockReason ?? reply.candidates?.[0]?.finishReason})` : ""}.`);
  const bytes = new Uint8Array(Buffer.from(picture.data, "base64"));
  const mime = bytes[0] === 0x89 ? "image/png" : bytes[0] === 0xff ? "image/jpeg" : "image/webp";
  return { bytes, mime, ext: mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp" };
}

/** Nano Banana on Replicate with optional reference pictures (fallback when WaveSpeed is not set). */
export async function nanoBanana(prompt: string, aspect: Aspect3, refs: string[], userId: string): Promise<Uint8Array> {
  const image_input = await Promise.all(refs.map((u) => (u.startsWith("data:image/") ? u : signedUrl(ownPath(u, userId), 3600))));
  const out = await new ReplicateClient(env.replicateKey).image(NANO_BANANA, {
    prompt: prompt.slice(0, 4000),
    aspect_ratio: RATIO[aspect],
    output_format: "png",
    ...(image_input.length ? { image_input } : {}),
  });
  return generationDownload(out, MAX_IMAGE_BYTES);
}
