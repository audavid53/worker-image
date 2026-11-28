import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { editImage, generateImage } from "@/lib/ai/openai";
import { placeholderImage } from "@/lib/ai/offline";
import { storeMedia } from "@/lib/server/media";
import { loadOwnImage } from "@/lib/server/fetch-media";

export const maxDuration = 300;

const Body = z.object({
  kind: z.enum(["character", "environment", "style"]),
  title: z.string().max(120),
  prompt: z.string().min(4).max(4000),
  style: z.string().max(2000),
  aspect: z.enum(["square", "portrait", "landscape"]),
  /** Regenerate from this image (image-to-image) instead of from text alone. */
  sourceUrl: z.string().max(12_000_000).optional(),
});

const FRAMING = {
  character: "Character turnaround sheet on a clean light background: front, three-quarter and side views, neutral A-pose, consistent proportions, no text.",
  environment: "Wide establishing concept frame of the empty set, eye-level camera, no characters, no text.",
  style: "Style frame that captures the look of the film, no text.",
};

export const POST = aiRoute(
  Body,
  async (b, user) => {
    if (!features.ai) return { offline: true, url: placeholderImage(b.title, b.sourceUrl ? "Regenerated (offline)" : b.kind === "character" ? "Character sheet" : b.kind === "environment" ? "Concept frame" : "Style frame", b.title.length + (b.sourceUrl ? 2 : 0)) };
    const prompt = `${FRAMING[b.kind]}\nStyle: ${b.style}\nSubject: ${b.prompt}`;
    const img = b.sourceUrl
      ? await editImage(await loadOwnImage(b.sourceUrl), `Redraw this image as: ${prompt}\nKeep the composition, identity and proportions of the source.`, b.aspect)
      : await generateImage(prompt, b.aspect);
    const url = await storeMedia(user.id, `img-${b.kind}`, Buffer.from(img.b64, "base64"), img.mime, "webp");
    return { offline: false, url };
  },
  { credits: PRICES.image, reason: "image" },
);
