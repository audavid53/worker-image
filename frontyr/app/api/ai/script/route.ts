import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { ScriptAI } from "@/lib/ai/schemas";
import { SCRIPT_INSTRUCTIONS } from "@/lib/ai/prompts";
import { mapScript } from "@/lib/ai/map";
import { offlineDraft } from "@/lib/samples";

export const maxDuration = 300;

const Body = z.object({
  idea: z.string().trim().min(8, "Tell us a little more about the idea.").max(4000),
  type: z.enum(["story", "skit"]),
  aspect: z.enum(["9:16", "16:9", "1:1", "4:5", "2.39:1"]),
  seconds: z.number().int().min(15).max(180),
  notes: z.string().max(2000).optional(),
});

export const POST = aiRoute(
  Body,
  async (b) => {
    if (features.offline) {
      const d = offlineDraft(b.idea, b.type, b.aspect);
      return { offline: true, data: { title: d.title, story: d.story, outline: d.outline, script: d.script, characters: d.characters, environments: d.environments, style: d.style } };
    }
    const ai = await structured({
      schema: ScriptAI,
      name: "visual_script",
      instructions: SCRIPT_INSTRUCTIONS,
      input: `Video type: ${b.type}\nAspect ratio: ${b.aspect}\nTarget length: about ${b.seconds} seconds\n\nIdea:\n${b.idea}${b.notes ? `\n\nRevision notes from the director:\n${b.notes}` : ""}`,
      effort: "medium",
    });
    return { offline: false, data: mapScript(ai) };
  },
  { credits: PRICES.script, reason: "script" },
);
