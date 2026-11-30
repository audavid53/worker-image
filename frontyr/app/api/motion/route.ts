import { z } from "zod";
import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { env, features } from "@/lib/server/env";
import { PRICES } from "@/lib/server/credits";
import { limit } from "@/lib/server/ratelimit";
import { publicGen, startGen } from "@/lib/server/gen-jobs";
import { ownPath, signedUrl } from "@/lib/server/storage";
import { runpodRun } from "@/lib/server/workers";

// Motion on the RunPod workers shared with Aesyr Studio:
//  - unimate: text → motion for a rigged character (the library bodies or a rigged Tripo model);
//  - blender: a fixed object recipe (spin, bob, door swing…) baked onto an object model.
// Both return an animated GLB that the clip plays instead of the built-in motion. Poll GET /api/gen/:id.

const BLENDER_PRESETS = ["spin", "bob", "hover", "sway", "wobble", "pulse", "pop-in", "door-swing", "lid-open", "fall-over", "drive-forward"] as const;
const LIBRARY = /^\/characters\/base-(regular|female|strong|big)\.glb$/;

const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unimate"), modelUrl: z.string().max(300), prompt: z.string().trim().min(3).max(300) }),
  z.object({ kind: z.literal("blender"), modelUrl: z.string().max(300), preset: z.enum(BLENDER_PRESETS), duration: z.number().min(0.2).max(30), loop: z.boolean().default(false) }),
]);

/** A link the worker can download: the user's own media (signed) or a library body on this site. */
async function workerModel(url: string, userId: string) {
  if (url.startsWith("/media/")) return signedUrl(ownPath(url, userId), 3 * 3600);
  if (LIBRARY.test(url)) {
    if (!env.appUrl || /localhost|127\.0\.0\.1/.test(env.appUrl)) throw new HttpError(400, "Library bodies are animated from the deployed site (APP_URL), not localhost.");
    return `${env.appUrl}${url}`;
  }
  throw new HttpError(400, "Animate a library body or a model stored in Frontyr.");
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (user.guest) throw new HttpError(403, "Sign in with Google to generate motion.");
    if (!(await limit(user.id, "motion", 30, 3600))) throw new HttpError(429, "Motion limit reached for this hour.");
    const b = await readBody(req, Body);
    if (b.kind === "unimate") {
      if (!features.unimate) throw new HttpError(501, "Text-to-motion needs RUNPOD_API_KEY and RUNPOD_UNIMATE_ENDPOINT_ID on the server.");
      const model_url = await workerModel(b.modelUrl, user.id);
      const job = await startGen(user.id, "unimate", PRICES.motionUnimate, () =>
        runpodRun(env.runpodUnimate, { model_url, prompts: [b.prompt], num_repetitions: 1, cfg_scale: 2.5, seed: 1 }, { executionTimeout: 20 * 60_000, ttl: 60 * 60_000 }),
      );
      return json({ job: publicGen(job) });
    }
    if (!features.blender) throw new HttpError(501, "Object motion needs RUNPOD_API_KEY and RUNPOD_BLENDER_ENDPOINT_ID on the server.");
    const model_url = await workerModel(b.modelUrl, user.id);
    const recipe = { recipe: "object-preset", preset: b.preset, name: b.preset, duration: b.duration, loop: b.loop };
    const job = await startGen(user.id, "blender", PRICES.motionBlender, () => runpodRun(env.runpodBlender, { model_url, recipe, sources: [] }, { executionTimeout: 10 * 60_000, ttl: 30 * 60_000 }));
    return json({ job: publicGen(job) });
  } catch (e) {
    return errorResponse(e);
  }
}
