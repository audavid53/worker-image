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
  /** One view of a World card ("Front", "Side", "Wide view"): replaces the default framing. */
  view: z.string().max(40).optional(),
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

/** Each view of a card. With a source picture, it is the same person or place seen another way. */
const VIEWS: Record<string, string> = {
  Front: "One person, full body from head to feet, standing straight and facing the camera squarely, arms slightly away from the body, plain light background, even light, no text. Exactly one figure.",
  Side: "The same person, full body from head to feet, seen exactly from the side in profile facing left, same stance, plain light background, even light, no text. Exactly one figure.",
  Back: "The same person, full body from head to feet, seen exactly from behind with the face not visible, same stance, plain light background, even light, no text. Exactly one figure.",
  Expressions: "The same person's face six times in a tidy 3 by 2 grid: neutral, happy, worried, angry, surprised, determined. Plain light background, no text.",
  Props: "Only the things this person carries, laid out separately on a plain light background, no person, no text.",
  "Wide view": FRAMING.environment,
  "Reverse angle": "The same empty place seen from the opposite side, looking back at where the first camera stood. Same time of day and light, no characters, no text.",
  "From above": "The same empty place seen from high above at a steep angle so the layout is clear. Same time of day and light, no characters, no text.",
  Details: "A closer view of the landmarks in the same empty place. Same time of day and light, no characters, no text.",
  Look: FRAMING.style,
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
    const frame = VIEWS[b.view ?? ""] ?? FRAMING[b.kind];
    const prompt = `${frame}\nStyle: ${b.style}\nSubject: ${b.prompt}`;
    // Another view keeps who or where it is, not the picture's composition.
    const other = b.view && !["Front", "Wide view", "Look"].includes(b.view);
    const redraw = b.sourceUrl && other ? `The picture shows the ${b.kind === "environment" ? "place" : "person"}. Make a new picture of exactly the same ${b.kind === "environment" ? "place: same objects, materials, colours and distances" : "person: same face, hair, build, clothes, colours, materials and proportions"}.\n${prompt}` : b.sourceUrl ? `Redraw this image as: ${prompt}\nKeep the composition, identity and proportions of the source.` : prompt;
    if (!model) {
      if (b.provider !== "auto" && b.provider !== "free") throw new HttpError(501, "That image model is not configured on this server.");
      return { offline: true, url: placeholderImage(b.title, b.sourceUrl ? "Regenerated (offline)" : b.view ? b.view : b.kind === "character" ? "Character sheet" : b.kind === "environment" ? "Concept frame" : "Style frame", b.title.length + (b.sourceUrl ? 2 : 0)) };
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
