import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { EnvironmentAI } from "@/lib/ai/schemas";
import { ENVIRONMENT_INSTRUCTIONS, REFINE_INSTRUCTIONS } from "@/lib/ai/prompts";
import { mapEnvironment } from "@/lib/ai/map";
import { offlineEnvironment, offlineRefine } from "@/lib/ai/offline";
import type { Environment } from "@/lib/types";

export const maxDuration = 300;

const Body = z.object({
  environment: z.any(),
  style: z.string().max(2000),
  context: z.string().max(20000),
  instruction: z.string().max(1000).optional(),
});

const describe = (e: Environment) =>
  JSON.stringify({
    name: e.name,
    description: e.description,
    width: e.size[0],
    depth: e.size[1],
    objects: e.objects.map((o) => ({ id: o.id, name: o.name, shape: o.shape, x: o.position[0], y: o.position[1], z: o.position[2], rotY: o.rotation[1], sx: o.scale[0], sy: o.scale[1], sz: o.scale[2], color: o.color, animated: !!o.animated })),
  });

export const POST = aiRoute(
  Body,
  async (b) => {
    const env = b.environment as Environment;
    if (!env?.id || !Array.isArray(env.objects)) return Response.json({ error: "Invalid environment" }, { status: 400 });
    if (features.offline) return { offline: true, data: b.instruction ? offlineRefine(env, b.instruction) : offlineEnvironment(env) };
    const refining = !!b.instruction && env.objects.length > 0;
    const ai = await structured({
      schema: EnvironmentAI,
      name: "environment_blockout",
      instructions: refining ? REFINE_INSTRUCTIONS : ENVIRONMENT_INSTRUCTIONS,
      input: `Style: ${b.style}\n\nSet: ${refining ? describe(env) : `${env.name} — ${env.description}`}\n\nScript moments in this set:\n${b.context}${refining ? `\n\nInstruction: ${b.instruction}` : ""}`,
      fast: refining,
    });
    return { offline: false, data: mapEnvironment(ai, env) };
  },
  { credits: PRICES.environment, reason: "environment" },
);
