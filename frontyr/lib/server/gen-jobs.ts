import "server-only";
import { charge, refund } from "./credits";
import { HttpError } from "./errors";
import { dbError, must, rpc, supa } from "./supabase";

// Async generation jobs besides video: Tripo models/rigs and RunPod motion (UniMate, Blender).
// Credits are charged when the provider accepts the job and refunded once if it fails.
// Without Supabase (local dev) jobs live in memory.

export type GenKind = "tripo_model" | "tripo_rig" | "unimate" | "blender";
export interface GenJob {
  id: string;
  user_id: string;
  kind: GenKind;
  ref: string;
  status: "running" | "succeeded" | "failed";
  credits: number;
  output_url: string | null;
  error: string | null;
  refunded: boolean;
}

const mem = new Map<string, GenJob>();
const local = (userId: string) => !supa() || userId.startsWith("guest:");

/** Charge, run `submit` (which returns the provider ref), and record the job. Refunds if submit throws. */
export async function startGen(userId: string, kind: GenKind, credits: number, submit: () => Promise<string>): Promise<GenJob> {
  const id = `gj_${crypto.randomUUID()}`;
  await charge(userId, credits, kind, id);
  let ref: string;
  try {
    ref = await submit();
  } catch (e) {
    await refund(userId, credits, `refund: ${kind} not started`, id).catch(() => {});
    throw e;
  }
  const job: GenJob = { id, user_id: userId, kind, ref, status: "running", credits, output_url: null, error: null, refunded: false };
  if (local(userId)) mem.set(id, job);
  else {
    const { error } = await must().from("gen_jobs").insert(job);
    dbError(error);
  }
  return job;
}

export async function getGen(userId: string, id: string): Promise<GenJob> {
  if (!/^gj_[0-9a-f-]{36}$/.test(id)) throw new HttpError(400, "Invalid job id");
  if (local(userId)) {
    const j = mem.get(id);
    if (!j || j.user_id !== userId) throw new HttpError(404, "Job not found");
    return j;
  }
  const { data, error } = await must().from("gen_jobs").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  dbError(error);
  if (!data) throw new HttpError(404, "Job not found");
  return data as GenJob;
}

export async function finishGen(job: GenJob, patch: { status: "succeeded"; output_url: string } | { status: "failed"; error: string }): Promise<GenJob> {
  const next = { ...job, ...patch } as GenJob;
  if (local(job.user_id)) {
    if (patch.status === "failed" && !job.refunded) {
      await refund(job.user_id, job.credits, `refund: ${job.kind} failed`, job.id);
      next.refunded = true;
    }
    mem.set(job.id, next);
    return next;
  }
  const { data, error } = await must().from("gen_jobs").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", job.id).eq("status", "running").select("*").maybeSingle();
  dbError(error);
  if (patch.status === "failed") next.refunded = await rpc<boolean>("fy_refund_gen", { p_job: job.id, p_reason: `refund: ${job.kind} failed` }).then((r) => r || job.refunded);
  return (data as GenJob | null) ?? next;
}

export const publicGen = (j: GenJob) => ({ id: j.id, kind: j.kind, status: j.status, url: j.output_url, error: j.error ?? undefined, refunded: j.refunded });
