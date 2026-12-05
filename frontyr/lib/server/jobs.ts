import "server-only";
import { dbError, must, rpc } from "./supabase";
import type { VideoProvider } from "../video-options";

export type JobStatus = "dispatching" | "queued" | "running" | "succeeded" | "failed" | "cancelled" | "needs_review";

export interface JobRow {
  id: string;
  user_id: string;
  project_id: string;
  segment_id: string;
  request_key: string;
  option: string;
  provider: VideoProvider;
  provider_id: string | null;
  input: Record<string, unknown>;
  status: JobStatus;
  credits: number;
  video_url: string | null;
  error: string | null;
  refunded: boolean;
  created_at: string;
}

const COLS = "id,user_id,project_id,segment_id,request_key,option,provider,provider_id,input,status,credits,video_url,error,refunded,created_at";

export async function createJob(j: Pick<JobRow, "id" | "user_id" | "project_id" | "segment_id" | "request_key" | "option" | "provider" | "input" | "credits">): Promise<JobRow> {
  const { data, error } = await must().from("video_jobs").insert({ ...j, status: "dispatching" }).select(COLS).single();
  dbError(error);
  return data as JobRow;
}

export async function getJob(userId: string, id: string): Promise<JobRow | null> {
  const { data, error } = await must().from("video_jobs").select(COLS).eq("id", id).eq("user_id", userId).maybeSingle();
  dbError(error);
  return (data as JobRow | null) ?? null;
}

/** Webhooks only: the job id is authenticated by its HMAC ticket, not by a session. */
export async function getJobAny(id: string): Promise<JobRow | null> {
  const { data, error } = await must().from("video_jobs").select(COLS).eq("id", id).maybeSingle();
  dbError(error);
  return (data as JobRow | null) ?? null;
}

/** A user's renders for one project, newest first (the render library). */
export async function listJobs(userId: string, projectId: string, limit = 60): Promise<JobRow[]> {
  const { data, error } = await must().from("video_jobs").select(COLS).eq("user_id", userId).eq("project_id", projectId).order("created_at", { ascending: false }).limit(limit);
  dbError(error);
  return (data ?? []) as JobRow[];
}

export async function getJobByKey(userId: string, key: string): Promise<JobRow | null> {
  const { data, error } = await must().from("video_jobs").select(COLS).eq("user_id", userId).eq("request_key", key).maybeSingle();
  dbError(error);
  return (data as JobRow | null) ?? null;
}

/** Conditional transition: only applies while the job is still in one of `from` (concurrent polls are safe). */
export async function updateJob(row: JobRow, patch: Partial<Pick<JobRow, "status" | "video_url" | "error" | "provider_id">>, from: JobStatus[]): Promise<JobRow> {
  const { data, error } = await must()
    .from("video_jobs")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("user_id", row.user_id)
    .in("status", from)
    .select(COLS)
    .maybeSingle();
  dbError(error);
  if (data) return data as JobRow;
  return (await getJob(row.user_id, row.id)) ?? row; // someone else moved it first
}

/** Give a job's credits back, exactly once (fy_refund_job flips `refunded` atomically). */
export async function refundJob(id: string, reason: string): Promise<boolean> {
  return rpc<boolean>("fy_refund_job", { p_job: id, p_reason: reason });
}
