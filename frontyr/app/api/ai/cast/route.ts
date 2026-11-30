import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { CastAI } from "@/lib/ai/schemas";
import { CAST_INSTRUCTIONS } from "@/lib/ai/prompts";
import { mapCast } from "@/lib/ai/map";
import type { Character } from "@/lib/types";

export const maxDuration = 300;

const Body = z.object({
  type: z.string().max(32),
  story: z.object({ logline: z.string().max(2000), premise: z.string().max(4000), tone: z.string().max(400) }),
  characters: z.array(z.any()).max(12),
  scriptText: z.string().max(40000),
});

export const POST = aiRoute(
  Body,
  async (b) => {
    const chars = b.characters as Character[];
    if (features.offline) return { offline: true, data: null };
    const ai = await structured({
      schema: CastAI,
      name: "style_and_cast",
      instructions: CAST_INSTRUCTIONS,
      input: `Type: ${b.type}\nLogline: ${b.story.logline}\nPremise: ${b.story.premise}\nTone: ${b.story.tone}\n\nCharacters (keys must match):\n${chars.map((c) => `- key=${c.id} | ${c.name} | ${c.role} | ${c.description}`).join("\n")}\n\nScript:\n${b.scriptText}`,
    });
    return { offline: false, data: mapCast(ai, chars) };
  },
  { credits: PRICES.cast, reason: "cast" },
);
