import { z } from "zod";
import { PRICES } from "@/lib/server/credits";
import { aiRoute } from "@/lib/server/http";
import { env, features } from "@/lib/server/env";
import { structured } from "@/lib/ai/openai";
import { BeatCodeAI, SceneCodeAI, SceneReviewAI } from "@/lib/ai/schemas";
import { SCENE_INSTRUCTIONS, SCENE_REVIEW_INSTRUCTIONS, SET_INSTRUCTIONS } from "@/lib/ai/prompts";
import { ownPath, signedUrl } from "@/lib/server/storage";

export const maxDuration = 300;

const image = z.string().max(2_500_000).refine((s) => /^data:image\/(png|jpeg|webp);base64,/.test(s) || s.startsWith("/media/"), "must be an uploaded picture");
const code = z.string().max(60_000);
const Body = z.discriminatedUnion("mode", [
  /** The shared set of one environment. */
  z.object({ mode: z.literal("set"), brief: z.string().max(8000), pictures: z.array(image).max(3).default([]), code: code.optional(), problem: z.string().max(2000).optional() }),
  /** A beat: written from the plan, then changed or fixed from its own code. */
  z.object({ mode: z.literal("write"), brief: z.string().max(20_000), set: code, pictures: z.array(image).max(6).default([]), code: code.optional(), change: z.string().max(8000).optional(), lines: z.string().max(14_000).optional() }),
  /** Frames and measurements against the plan. */
  z.object({ mode: z.literal("review"), brief: z.string().max(20_000), numbers: z.string().max(12_000), pictures: z.array(image).min(1).max(2) }),
]);

const clean = (s: string) => s.replace(/^\s*```[a-z]*\n?/i, "").replace(/```\s*$/, "").trim();

// Scene code is only ever returned as text here. It runs in the browser's sealed frame, never on the server.
export const POST = aiRoute(
  Body,
  async (b, user) => {
    if (!features.ai) return { offline: true };
    const images = await Promise.all(b.pictures.map(async (u) => ({ url: u.startsWith("/media/") ? await signedUrl(ownPath(u, user.id), 600) : u })));
    const call = { model: env.modelScene, images, timeoutMs: 280_000, retries: 0 };
    if (b.mode === "review") {
      const r = await structured({ ...call, schema: SceneReviewAI, name: "scene_review", instructions: SCENE_REVIEW_INSTRUCTIONS, input: `PLAN\n${b.brief}\n\nMEASURED\n${b.numbers}`, effort: "low" });
      return { offline: false, ...r };
    }
    if (b.mode === "set") {
      const r = await structured({ ...call, schema: SceneCodeAI, name: "set_code", instructions: SET_INSTRUCTIONS, input: `${b.brief}${b.code ? `\n\nYour last code:\n${b.code}\n\nIt failed: ${b.problem}\nReturn the whole corrected code.` : ""}`, effort: "low" });
      return { offline: false, code: clean(r.code), notes: r.notes };
    }
    const r = await structured({
      ...call,
      schema: BeatCodeAI,
      name: "scene_code",
      instructions: SCENE_INSTRUCTIONS,
      input: `${b.brief}\n\nTHE SET'S CODE (already run; do not repeat it)\n${b.set || "none"}${b.code ? `\n\nTHE SHOT'S CURRENT CODE\n${b.code}\n\nCHANGE IT\n${b.change ?? ""}\nKeep everything that already works, including cue and slider ids. Return the whole code.` : ""}${b.lines ? `\n\nPLAN LINES, by name. In "words", rewrite those that the director's change makes untrue, and no others:\n${b.lines}` : ""}`,
      effort: b.code ? "low" : "medium",
    });
    return { offline: false, code: clean(r.code), notes: r.notes, words: r.words };
  },
  { credits: PRICES.timeline, reason: "scene" },
);
