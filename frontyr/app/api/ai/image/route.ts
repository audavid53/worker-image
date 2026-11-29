import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute, HttpError } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { editImage, generateImage } from "@/lib/ai/openai";
import { placeholderImage } from "@/lib/ai/offline";
import { storeMedia } from "@/lib/server/media";
import { loadOwnImage } from "@/lib/server/fetch-media";
import { nanoBanana, pollinations } from "@/lib/server/images";

export const maxDuration = 300;

const Body = z.object({
  kind: z.enum(["character", "environment", "style"]),
  title: z.string().max(120),
  prompt: z.string().min(4).max(4000),
  style: z.string().max(2000),
  aspect: z.enum(["square", "portrait", "landscape"]),
  /** Regenerate from this image (image-to-image) instead of from text alone. */
  sourceUrl: z.string().max(12_000_000).optional(),
  /** auto: OpenAI when configured, else the free model. */
  provider: z.enum(["auto", "openai", "nano-banana", "free"]).default("auto"),
});
type BodyT = z.infer<typeof Body>;

const FRAMING = {
  character: "Character turnaround sheet on a clean light background: front, three-quarter and side views, neutral A-pose, consistent proportions, no text.",
  environment: "Wide establishing concept frame of the empty set, eye-level camera, no characters, no text.",
  style: "Style frame that captures the look of the film, no text.",
};

const pick = (b: BodyT) => (b.provider === "auto" ? (features.ai ? "openai" : "free") : b.provider);
const price = (b: BodyT) => ({ openai: features.ai ? PRICES.image : 0, "nano-banana": PRICES.imageNanoBanana, free: PRICES.imageFree })[pick(b)];

export const POST = aiRoute(
  Body,
  async (b, user) => {
    const provider = pick(b);
    const prompt = `${FRAMING[b.kind]}\nStyle: ${b.style}\nSubject: ${b.prompt}`;
    if (provider === "openai") {
      if (!features.ai) return { offline: true, url: placeholderImage(b.title, b.sourceUrl ? "Regenerated (offline)" : b.kind === "character" ? "Character sheet" : b.kind === "environment" ? "Concept frame" : "Style frame", b.title.length + (b.sourceUrl ? 2 : 0)) };
      const img = b.sourceUrl
        ? await editImage(await loadOwnImage(b.sourceUrl, user.id), `Redraw this image as: ${prompt}\nKeep the composition, identity and proportions of the source.`, b.aspect)
        : await generateImage(prompt, b.aspect);
      return { offline: false, provider, url: await storeMedia(user.id, `img-${b.kind}`, Buffer.from(img.b64, "base64"), img.mime, "webp") };
    }
    if (provider === "nano-banana") {
      if (!features.replicate) throw new HttpError(501, "Nano Banana needs REPLICATE_API_TOKEN on the server.");
      const bytes = await nanoBanana(b.sourceUrl ? `Redraw this image as: ${prompt}\nKeep the identity and proportions of the source.` : prompt, b.aspect, b.sourceUrl ? [b.sourceUrl] : [], user.id);
      return { offline: false, provider, url: await storeMedia(user.id, `img-${b.kind}`, bytes, "image/png", "png") };
    }
    // Free: text only (Pollinations cannot see a source picture).
    const bytes = await pollinations(prompt, b.aspect, Math.floor(Math.random() * 1e9));
    return { offline: false, provider, url: await storeMedia(user.id, `img-${b.kind}`, bytes, "image/jpeg", "jpg") };
  },
  { credits: price, reason: "image" },
);
