import { z } from "zod";
import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { PRICES } from "@/lib/server/credits";
import { limit } from "@/lib/server/ratelimit";
import { getGen, publicGen, startGen } from "@/lib/server/gen-jobs";
import { ownPath, signedUrl } from "@/lib/server/storage";
import { tripoImageToModel, tripoRig, tripoTextToModel } from "@/lib/server/workers";

const Body = z.union([
  z.object({ prompt: z.string().trim().min(3).max(1000), imageUrl: z.string().max(300).optional() }),
  z.object({ rigFrom: z.string().max(64), rigType: z.enum(["biped", "quadruped", "avian", "others"]).default("biped") }),
]);

// Tripo: text or picture → textured 3D model, then optionally auto-rig it. Poll GET /api/gen/:id.
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (user.guest) throw new HttpError(403, "Sign in with Google to generate 3D models.");
    if (!features.tripo) throw new HttpError(501, "3D generation needs TRIPO_API_KEY and Supabase storage on the server.");
    if (!(await limit(user.id, "model3d", 20, 3600))) throw new HttpError(429, "3D generation limit reached for this hour.");
    const b = await readBody(req, Body);
    if ("rigFrom" in b) {
      const model = await getGen(user.id, b.rigFrom);
      if (model.kind !== "tripo_model" || model.status !== "succeeded") throw new HttpError(409, "Rig a finished Tripo model.");
      return json({ job: publicGen(await startGen(user.id, "tripo_rig", PRICES.rig3d, () => tripoRig(model.ref, b.rigType))) });
    }
    const image = b.imageUrl?.startsWith("/media/") ? await signedUrl(ownPath(b.imageUrl, user.id), 3600) : undefined;
    const job = await startGen(user.id, "tripo_model", PRICES.model3d, () => (image ? tripoImageToModel(image) : tripoTextToModel(b.prompt)));
    return json({ job: publicGen(job) });
  } catch (e) {
    return errorResponse(e);
  }
}
