import { z } from "zod";
import { PRICES, refund } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { TimelineAI } from "@/lib/ai/schemas";
import { TIMELINE_INSTRUCTIONS } from "@/lib/ai/prompts";
import { mapTimeline } from "@/lib/ai/map";
import { buildTimeline } from "@/lib/build-timeline";
import type { Project } from "@/lib/types";

export const maxDuration = 300;

const Body = z.object({ script: z.array(z.any()).max(40), characters: z.array(z.any()).max(12), environments: z.array(z.any()).max(20) });

export const POST = aiRoute(
  Body,
  async (b, user) => {
    const p = b as unknown as Pick<Project, "script" | "characters" | "environments">;
    if (!features.ai) return { offline: true, data: buildTimeline(p) };
    const subjects = [
      ...p.characters.map((c) => `- ${c.id}: ${c.name} (character, ${c.blockout.height} m tall)`),
      ...p.environments.flatMap((e) => e.objects.filter((o) => o.animated).map((o) => `- ${o.id}: ${o.name} (prop in ${e.name})`)),
    ].join("\n");
    const sets = p.environments
      .map((e) => `${e.id} "${e.name}" ${e.size[0]}×${e.size[1]} m: ${e.objects.map((o) => `${o.name}@(${o.position[0]},${o.position[2]}) size ${o.scale[0]}×${o.scale[2]}`).join("; ")}`)
      .join("\n");
    const script = p.script
      .map((beat, i) => `BEAT ${i} — ${beat.title} [${beat.scenes.map((s) => s.environmentId).join(", ")}]\n${beat.scenes.flatMap((s) => s.blocks.map((bl) => `${bl.start.toFixed(1)}–${bl.end.toFixed(1)}s ${bl.kind.toUpperCase()}${bl.kind === "dialogue" ? ` ${bl.characterIds.join("+")} (${bl.delivery})` : ""}: ${bl.text}`)).join("\n")}`)
      .join("\n\n");
    try {
      // One attempt, time-boxed well inside maxDuration: a long script must never strand the project on Sets.
      const ai = await structured({ schema: TimelineAI, name: "director_timeline", instructions: TIMELINE_INSTRUCTIONS, input: `Subjects:\n${subjects}\n\nSets:\n${sets}\n\nScript:\n${script}`, effort: "low", timeoutMs: 230_000, retries: 0 });
      return { offline: false, data: mapTimeline(ai, p) };
    } catch (e) {
      console.error("[frontyr] timeline AI failed, drafting from the script", e);
      await refund(user.id, PRICES.timeline, "refund: timeline drafted from the script").catch(() => {});
      return { offline: true, fallback: true, data: buildTimeline(p) };
    }
  },
  { credits: PRICES.timeline, reason: "timeline" },
);
