import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { BreakdownAI } from "@/lib/ai/schemas";
import { BREAKDOWN_INSTRUCTIONS } from "@/lib/ai/prompts";
import { mapBreakdown } from "@/lib/ai/map";
import { draftBreakdown } from "@/lib/directed";
import type { Project } from "@/lib/types";

export const maxDuration = 300;

const Body = z.object({
  script: z.array(z.any()).max(40),
  characters: z.array(z.any()).max(12),
  environments: z.array(z.any()).max(20),
  type: z.string().max(32),
  title: z.string().max(300).default(""),
  goal: z.string().max(1000).optional(),
  aspect: z.string().max(16),
  tone: z.string().max(1000).default(""),
  /** The script beats to break down. */
  ids: z.array(z.string().max(64)).min(1).max(40),
});

export const POST = aiRoute(
  Body,
  async (b) => {
    const p = b as unknown as Pick<Project, "script" | "characters" | "environments" | "type" | "title">;
    if (!features.ai) return { offline: true, data: draftBreakdown(p, b.ids) };
    const script = p.script
      .map((beat) => {
        const blocks = beat.scenes.flatMap((s) => s.blocks);
        const text = beat.scenes.map((s) => `[${s.environmentId}]\n${s.blocks.map((x) => (x.kind === "dialogue" ? `${x.characterIds.join(" + ")} (${x.delivery}): "${x.text}"` : x.text)).join("\n")}`).join("\n");
        const secs = blocks.length ? Math.max(...blocks.map((x) => x.end)) - Math.min(...blocks.map((x) => x.start)) : 0;
        return `SCRIPT BEAT ${beat.id} "${beat.title}"${b.ids.includes(beat.id) ? ` (break this down, about ${Math.round(secs) || 6} s)` : " (context only)"}\n${text}`;
      })
      .join("\n\n")
      .slice(0, 60_000);
    const ai = await structured({
      schema: BreakdownAI,
      name: "directors_breakdown",
      instructions: BREAKDOWN_INSTRUCTIONS,
      input: `Film: ${b.title ? `"${b.title}", ` : ""}${b.type}, ${b.aspect}.${b.goal ? ` Learning goal: ${b.goal}.` : ""} Tone: ${b.tone || "as written"}\nCharacters:\n${p.characters.map((c) => `- ${c.id}: ${c.name}. ${c.description}`).join("\n")}\nEnvironments:\n${p.environments.map((e) => `- ${e.id}: ${e.name}. ${e.description}`).join("\n")}\n\n${script}`,
      effort: "medium",
      timeoutMs: 270_000,
      retries: 0,
    });
    const data = mapBreakdown(ai, p, b.ids);
    // A script beat the model skipped would drop out of the film: draft it instead.
    const skipped = b.ids.filter((id) => !data.some((d) => d.scriptBeatId === id));
    return { offline: false, data: [...data, ...draftBreakdown(p, skipped)] };
  },
  { credits: PRICES.script, reason: "breakdown" },
);
