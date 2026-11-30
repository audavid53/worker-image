import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { VisionAI } from "@/lib/ai/schemas";
import { VISION_INSTRUCTIONS } from "@/lib/ai/prompts";
import { mapObjects } from "@/lib/ai/map";
import type { Environment } from "@/lib/types";
import { ownPath, signedUrl } from "@/lib/server/storage";

export const maxDuration = 300;

const img = z.string().max(4_000_000).refine((s) => s.startsWith("data:image/") || s.startsWith("https://") || s.startsWith("/media/"), "must be an image URL");
const Body = z.object({ environment: z.any(), reference: img, snapshot: img });

/** Our private media becomes a short signed link the model can fetch. */
const reachable = (url: string, userId: string) => (url.startsWith("/media/") ? signedUrl(ownPath(url, userId), 600) : url);

export const POST = aiRoute(
  Body,
  async (b, user) => {
    b.reference = await reachable(b.reference, user.id);
    b.snapshot = await reachable(b.snapshot, user.id);
    const env = b.environment as Environment;
    if (features.offline) return { offline: true, data: { score: null, notes: "Vision check needs OPENAI_API_KEY. Your layout was not changed.", objects: env.objects } };
    const ai = await structured({
      schema: VisionAI,
      name: "vision_check",
      instructions: VISION_INSTRUCTIONS,
      input: `Set: ${env.name} — ${env.description}\nCurrent objects:\n${JSON.stringify(env.objects.map((o) => ({ id: o.id, name: o.name, shape: o.shape, x: o.position[0], y: o.position[1], z: o.position[2], rotY: o.rotation[1], sx: o.scale[0], sy: o.scale[1], sz: o.scale[2], color: o.color, animated: !!o.animated })))}`,
      images: [{ url: b.reference }, { url: b.snapshot }],
    });
    return { offline: false, data: { score: Math.round(ai.score * 10) / 10, notes: ai.notes, objects: mapObjects(ai.objects, env.objects) } };
  },
  { credits: PRICES.vision, reason: "vision" },
);
