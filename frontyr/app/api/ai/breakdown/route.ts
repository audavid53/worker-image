import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { BreakdownAI, BreakdownFixAI } from "@/lib/ai/schemas";
import { BREAKDOWN_FIX_INSTRUCTIONS, BREAKDOWN_INSTRUCTIONS } from "@/lib/ai/prompts";
import { applyFixes, mapBreakdown } from "@/lib/ai/map";
import { checkShot, planSnapshot } from "@/lib/acts";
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
    const began = Date.now();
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
      timeoutMs: 240_000,
      retries: 0,
    });
    const data = mapBreakdown(ai, p, b.ids);
    // The cross-check: what the words promise, against gravity, speed and the cut. Only faults cost a second look.
    const faults = data.map((s, i) => ({ i, s, notes: checkShot(data[i - 1], s) })).filter((x) => x.notes.length);
    const left = 285_000 - (Date.now() - began);
    if (faults.length && left > 20_000) {
      const lines = (s: (typeof data)[number]) => [...Object.entries(planSnapshot(s)).filter(([k, v]) => v && !/^b\d+\.(time|who)$/.test(k)).map(([k, v]) => `${k}: ${v}`), ...(s.acts ?? []).map((a) => `${a.id}.start: ${a.start}, ${a.id}.end: ${a.end}`)].join("\n");
      const input = faults.map(({ i, s, notes }) => `SHOT S${i + 1}, seconds ${s.seconds}\n${lines(s)}\nFAULTS\n- ${notes.join("\n- ")}`).join("\n\n");
      const fixed = await structured({ schema: BreakdownFixAI, name: "breakdown_fixes", instructions: BREAKDOWN_FIX_INSTRUCTIONS, input: input.slice(0, 40_000), effort: "low", timeoutMs: Math.min(60_000, left), retries: 0 }).catch(() => null);
      // The plan stands without it: what is still wrong is shown on the beat.
      if (fixed) applyFixes(data, fixed.changes);
    }
    // A script beat the model skipped would drop out of the film: draft it instead.
    const skipped = b.ids.filter((id) => !data.some((d) => d.scriptBeatId === id));
    return { offline: false, data: [...data, ...draftBreakdown(p, skipped)] };
  },
  { credits: PRICES.script, reason: "breakdown" },
);
