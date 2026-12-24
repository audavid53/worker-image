import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute, HttpError } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { editImage, generateImage } from "@/lib/ai/openai";
import { placeholderImage } from "@/lib/ai/offline";
import { storeMedia } from "@/lib/server/media";
import { loadOwnImage } from "@/lib/server/fetch-media";
import { geminiImage, imageModels, nanoBanana, wavespeedImage } from "@/lib/server/images";

export const maxDuration = 300;

const Body = z.object({
  kind: z.enum(["character", "environment", "style", "frame"]),
  title: z.string().max(120),
  prompt: z.string().min(4).max(4000),
  style: z.string().max(2000),
  /** One view of a World card ("Front", "Side", "Wide view"): replaces the default framing. */
  view: z.string().max(40).optional(),
  aspect: z.enum(["square", "portrait", "landscape", "tall", "wide"]),
  /** Regenerate from this image (image-to-image) instead of from text alone. */
  sourceUrl: z.string().max(12_000_000).optional(),
  /** More pictures after the source: character sheets, the place, the style. */
  refs: z.array(z.string().max(500)).max(5).default([]),
  /** auto: the cheapest configured model. "openai" and "free" are older names (GPT Image, auto). */
  provider: z.enum(["auto", "seedream", "nano-banana", "gpt-image", "openai", "free"]).default("auto"),
});
type BodyT = z.infer<typeof Body>;
type Model = "seedream" | "nano-banana" | "gpt-image";

const FRAMING = {
  character: "Character turnaround sheet on a clean light background: front, three-quarter and side views, neutral A-pose, consistent proportions, no text.",
  environment: "Wide establishing concept frame of the empty set, eye-level camera, no characters, no text.",
  frame:
    "Picture 1 is a plain 3D block-out of the opening frame of a film shot. Draw over it to make the finished frame. Keep its camera, lens, perspective, horizon and framing, and every figure's place, size, pose and the way they face. In the block-out red marks a figure's front, green the sides and black the back: read the facing from those colours, then paint the real character over it, so no block shapes or marker colours remain. A figure seen from behind stays seen from behind. Replace plain set shapes with the real place. Fill the whole frame, no text, no borders, no extra people.",
  style: "Style frame that captures the look of the film, no text.",
};

/** Each view of a card. With a source picture, it is the same person or place seen another way. */
const VIEWS: Record<string, string> = {
  Front: "One person, full body from head to feet, standing straight and facing the camera squarely, arms slightly away from the body, plain light background, even light, no text. Exactly one figure.",
  Sheet:
    "A professional character reference sheet of one person: three panels side by side on a plain light grey background with even studio light. Left panel: the outfit only, from the front, standing straight, like a headless shop mannequin: the top edge of the panel cuts at the collar, so no chin, mouth, face or hair is visible in it. Middle panel: the same person from behind, full body from head to feet. Right panel: a large close-up of the face and hair, looking straight at the camera, neutral expression. The same clothes, colours, materials and proportions in every panel. Left and right in the description are the person's own: something on their left side is on the viewer's right from the front, and on the viewer's left from behind. Exactly these three views, no other figures, no text, no labels.",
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

const openaiAspect = (a: BodyT["aspect"]) => (a === "tall" ? "portrait" : a === "wide" ? "landscape" : a);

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
    const pictures = [...(b.sourceUrl ? [b.sourceUrl] : []), ...b.refs];
    const frame = VIEWS[b.view ?? ""] ?? FRAMING[b.kind];
    const prompt = `${frame}\nStyle: ${b.style}\nSubject: ${b.prompt}`;
    // Another view keeps who or where it is, not the picture's composition.
    const other = b.view && !["Front", "Wide view", "Look"].includes(b.view);
    const redraw = b.kind === "frame" ? prompt : b.sourceUrl && other ? `The picture shows the ${b.kind === "environment" ? "place" : "person"}. Make a new picture of exactly the same ${b.kind === "environment" ? "place: same objects, materials, colours and distances" : "person: same face, hair, build, clothes, colours, materials and proportions"}.\n${prompt}` : b.sourceUrl ? `Redraw this image as: ${prompt}\nKeep the composition, identity and proportions of the source.` : prompt;
    if (!model) {
      if (b.provider !== "auto" && b.provider !== "free") throw new HttpError(501, "That image model is not configured on this server.");
      return { offline: true, url: placeholderImage(b.title, b.sourceUrl ? "Regenerated (offline)" : b.view ? b.view : b.kind === "character" ? "Character sheet" : b.kind === "environment" ? "Concept frame" : "Style frame", b.title.length + (b.sourceUrl ? 2 : 0)) };
    }
    if (model === "nano-banana" && features.gemini) {
      try {
        const img = await geminiImage(redraw, b.aspect, pictures, user.id);
        return { offline: false, provider: model, via: "google", url: await storeMedia(user.id, `img-${b.kind}`, img.bytes, img.mime, img.ext) };
      } catch (e) {
        // The same model is on WaveSpeed too, so a problem on Google's side need not stop the user.
        if (!features.wavespeed) throw e;
        console.warn("[frontyr] Google image failed, using WaveSpeed:", e instanceof Error ? e.message : e);
      }
    }
    if (features.wavespeed) {
      const img = await wavespeedImage(model, redraw, b.aspect, pictures, user.id);
      return { offline: false, provider: model, via: "wavespeed", url: await storeMedia(user.id, `img-${b.kind}`, img.bytes, img.mime, img.ext) };
    }
    if (model === "gpt-image") {
      const img = b.sourceUrl ? await editImage(await loadOwnImage(b.sourceUrl, user.id), redraw, openaiAspect(b.aspect)) : await generateImage(prompt, openaiAspect(b.aspect));
      return { offline: false, provider: model, url: await storeMedia(user.id, `img-${b.kind}`, Buffer.from(img.b64, "base64"), img.mime, "webp") };
    }
    if (model === "nano-banana") {
      const bytes = await nanoBanana(redraw, b.aspect, pictures, user.id);
      return { offline: false, provider: model, url: await storeMedia(user.id, `img-${b.kind}`, bytes, "image/png", "png") };
    }
    throw new HttpError(501, "That image model is not configured on this server.");
  },
  { credits: price, reason: "image" },
);
