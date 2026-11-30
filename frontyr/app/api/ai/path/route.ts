import { PRICES } from "@/lib/server/credits";
import { z } from "zod";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { PathAI } from "@/lib/ai/schemas";
import { PATH_INSTRUCTIONS } from "@/lib/ai/prompts";
import { offlinePath } from "@/lib/ai/offline";

const Body = z.object({
  subject: z.string().max(80),
  action: z.string().max(2000),
  start: z.object({ x: z.number(), z: z.number() }),
  set: z.string().max(20000),
  topView: z.string().max(3_000_000).optional(),
});

export const POST = aiRoute(Body, async (b) => {
  if (features.offline) return { offline: true, data: { ...offlinePath(b.action, b.start), reasoning: "Offline heuristic" } };
  const out = await structured({
    schema: PathAI,
    name: "path_plan",
    instructions: PATH_INSTRUCTIONS,
    input: `Subject: ${b.subject}\nStart: x=${b.start.x.toFixed(2)}, z=${b.start.z.toFixed(2)}\nAction: ${b.action}\n\nSet objects:\n${b.set}`,
    images: b.topView?.startsWith("data:image/") ? [{ url: b.topView }] : [],
    fast: !b.topView,
  });
  return { offline: false, data: { ...out, path: out.path.slice(0, 8) } };
}, { credits: PRICES.path, reason: "path" });
