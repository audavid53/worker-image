import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { WorldAI } from "@/lib/ai/schemas";
import { WORLD_INSTRUCTIONS } from "@/lib/ai/prompts";
import { mapWorld } from "@/lib/ai/map";
import type { Project } from "@/lib/types";

export const maxDuration = 300;

const Body = z.object({ idea: z.string().max(4000), story: z.any(), style: z.any(), characters: z.array(z.any()).max(12), environments: z.array(z.any()).max(20), script: z.string().max(40_000), notes: z.string().max(2000).optional() });

/** Write (or rewrite) the text of every World card in one go, so the cards agree with each other. */
export const POST = aiRoute(
  Body,
  async (b) => {
    const p = b as unknown as Pick<Project, "style" | "characters" | "environments">;
    if (!features.ai) return { offline: true, data: null };
    const ai = await structured({
      schema: WorldAI,
      name: "world",
      instructions: WORLD_INSTRUCTIONS,
      input: `Idea: ${b.idea}\nTone: ${(b.story as Project["story"])?.tone ?? ""}\n${b.notes ? `The user asks: ${b.notes}\n` : ""}Current style: ${JSON.stringify({ ...p.style, imageUrl: undefined, refUrl: undefined })}\nCharacters:\n${p.characters.map((c) => `- ${c.id}: ${c.name}, ${c.role}. ${c.description} ${c.appearance}`).join("\n")}\nEnvironments:\n${p.environments.map((e) => `- ${e.id}: ${e.name}. ${e.description}`).join("\n")}\n\nScript:\n${b.script}`,
      timeoutMs: 270_000,
      retries: 0,
    });
    return { offline: false, data: mapWorld(ai, p) };
  },
  { credits: PRICES.cast, reason: "world" },
);
