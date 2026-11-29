import { errorResponse, json, requireUser } from "@/lib/server/http";
import { env } from "@/lib/server/env";
import { finishGen, getGen, publicGen, type GenJob } from "@/lib/server/gen-jobs";
import { generationDownload } from "@/lib/server/providers";
import { mediaKey, putObject } from "@/lib/server/storage";
import { runpodStatus, tripoStatus, workerError } from "@/lib/server/workers";

export const maxDuration = 120;

const MAX_MODEL = 60 * 1024 * 1024;

/** Ask the provider once; store a finished GLB; refund a failure once. Transient errors just keep it running. */
async function settle(job: GenJob): Promise<GenJob> {
  if (job.status !== "running") return job;
  const store = (bytes: Uint8Array) => putObject(mediaKey(job.user_id, "model", "glb"), bytes, "model/gltf-binary");
  try {
    if (job.kind === "tripo_model" || job.kind === "tripo_rig") {
      const t = await tripoStatus(job.ref);
      if (t.status === "failed" || t.status === "cancelled") return finishGen(job, { status: "failed", error: "Tripo could not build this model. Try a clearer description or picture." });
      const url = t.output?.pbr_model ?? t.output?.model_url;
      if (t.status !== "success" || !url) return job;
      return finishGen(job, { status: "succeeded", output_url: await store(await generationDownload(url, MAX_MODEL)) });
    }
    const endpoint = job.kind === "unimate" ? env.runpodUnimate : env.runpodBlender;
    const r = await runpodStatus<{ motions?: { glb_b64?: string }[]; glb_b64?: string }>(endpoint, job.ref);
    if (r.status === "IN_QUEUE" || r.status === "IN_PROGRESS") return job;
    if (r.status !== "COMPLETED") return finishGen(job, { status: "failed", error: `Motion failed: ${workerError(r.error ?? "")}.` });
    const b64 = job.kind === "unimate" ? r.output?.motions?.find((m) => m.glb_b64)?.glb_b64 : r.output?.glb_b64;
    if (!b64) return finishGen(job, { status: "failed", error: "The worker returned no animation." });
    return finishGen(job, { status: "succeeded", output_url: await store(new Uint8Array(Buffer.from(b64, "base64"))) });
  } catch {
    return job; // provider or storage hiccup: the next poll tries again with the same paid result
  }
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    return json({ job: publicGen(await settle(await getGen(user.id, id))) }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
