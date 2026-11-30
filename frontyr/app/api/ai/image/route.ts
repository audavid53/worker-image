import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute, HttpError } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { editImage, generateImage } from "@/lib/ai/openai";
import { placeholderImage } from "@/lib/ai/offline";
import { storeMedia } from "@/lib/server/media";
import { loadOwnImage } from "@/lib/server/fetch-media";
import { imageModels, nanoBanana, wavespeedImage } from "@/lib/server/images";

export const maxDuration = 300;

const Body = z.object({
  kind: z.enum(["character", "environment", "style"]),
  title: z.string().max(120),
  prompt: z.string().min(4).max(4000),
  style: z.string().max(2000),
  aspect: z.enum(["square", "portrait", "landscape"]),
  /** Regenerate from this image (image-to-image) instead of from text alone. */
  sourceUrl: z.string().max(12_000_000).optional(),
  /** auto: the cheapest configured model. "openai" and "free" are older names (GPT Image, auto). */
  provider: z.enum(["auto", "seedream", "nano-banana", "gpt-image", "openai", "free"]).default("auto"),
});
type BodyT = z.infer<typeof Body>;
type Model = "seedream" | "nano-banana" | "gpt-image";

const FRAMING = {
  character: "Character turnaround sheet on a clean light background: front, three-quarter and side views, neutral A-pose, consistent proportions, no text.",
  environment: "Wide establishing concept frame of the empty set, eye-level camera, no characters, no text.",
  style: "Style frame that captures the look of the film, no text.",
};

function pick(b: BodyT): Model | null {
  const on = imageModels();
  const asked = b.provider === "openai" ? "gpt-image" : b.provider === "free" ? "auto" : b.provider;
  if (asked !== "auto") return on[asked] ? asked : null;
  return on.seedream ? "seedream" : on["gpt-image"] ? "gpt-image" : on["nano-banana"] ? "nano-banana" : null;
}

const price = (b: BodyT) => {
  const m = pick(b);
  if (!m) return 0;
  if (m === "gpt-image") return features.wavespeed ? PRICES.imageGpt : PRICES.image;
  return m === "seedream" ? PRICES.imageSeedream : PRICES.imageNanoBanana;
};

export const POST = aiRoute(
  Body,
  async (b, user) => {
    const model = pick(b);
    const prompt = `${FRAMING[b.kind]}\nStyle: ${b.style}\nSubject: ${b.prompt}`;
    const redraw = b.sourceUrl ? `Redraw this image as: ${prompt}\nKeep the composition, identity and proportions of the source.` : prompt;
    if (!model) {
      if (b.provider !== "auto" && b.provider !== "free") throw new HttpError(501, "That image model is not configured on this server.");
      return { offline: true, url: placeholderImage(b.title, b.sourceUrl ? "Regenerated (offline)" : b.kind === "character" ? "Character sheet" : b.kind === "environment" ? "Concept frame" : "Style frame", b.title.length + (b.sourceUrl ? 2 : 0)) };
    }
    if (features.wavespeed) {
      const img = await wavespeedImage(model, redraw, b.aspect, b.sourceUrl ? [b.sourceUrl] : [], user.id);
      return { offline: false, provider: model, url: await storeMedia(user.id, `img-${b.kind}`, img.bytes, img.mime, img.ext) };
    }
    if (model === "gpt-image") {
      const img = b.sourceUrl ? await editImage(await loadOwnImage(b.sourceUrl, user.id), redraw, b.aspect) : await generateImage(prompt, b.aspect);
      return { offline: false, provider: model, url: await storeMedia(user.id, `img-${b.kind}`, Buffer.from(img.b64, "base64"), img.mime, "webp") };
    }
    if (model === "nano-banana") {
      const bytes = await nanoBanana(redraw, b.aspect, b.sourceUrl ? [b.sourceUrl] : [], user.id);
      return { offline: false, provider: model, url: await storeMedia(user.id, `img-${b.kind}`, bytes, "image/png", "png") };
    }
    throw new HttpError(501, "That image model is not configured on this server.");
  },
  { credits: price, reason: "image" },
);
