import "server-only";
import { db } from "./db";

export interface JobRow {
  id: string;
  user_id: string;
  project_id: string;
  segment_id: string;
  model: string;
  provider_id: string;
  status: "queued" | "running" | "succeeded" | "failed";
  credits: number;
  video_url: string | null;
  error: string | null;
  refunded: boolean;
  created_at: string;
}

const mem = new Map<string, JobRow>();

export async function createJob(j: Omit<JobRow, "created_at" | "video_url" | "error" | "refunded" | "status">): Promise<JobRow> {
  const row: JobRow = { ...j, status: "queued", video_url: null, error: null, refunded: false, created_at: new Date().toISOString() };
  const s = db();
  if (!s || j.user_id.startsWith("guest:")) {
    mem.set(row.id, row);
    return row;
  }
  await s`insert into video_jobs (id, user_id, project_id, segment_id, model, provider_id, status, credits)
          values (${row.id}, ${row.user_id}, ${row.project_id}, ${row.segment_id}, ${row.model}, ${row.provider_id}, ${row.status}, ${row.credits})`;
  return row;
}

export async function getJob(userId: string, id: string): Promise<JobRow | null> {
  const s = db();
  if (!s || userId.startsWith("guest:")) {
    const r = mem.get(id);
    return r && r.user_id === userId ? r : null;
  }
  const rows = (await s`select * from video_jobs where id = ${id} and user_id = ${userId}`) as JobRow[];
  return rows[0] ?? null;
}

export async function updateJob(row: JobRow, patch: Partial<Pick<JobRow, "status" | "video_url" | "error" | "refunded">>): Promise<JobRow> {
  const next = { ...row, ...patch };
  const s = db();
  if (!s || row.user_id.startsWith("guest:")) {
    mem.set(row.id, next);
    return next;
  }
  await s`update video_jobs set status = ${next.status}, video_url = ${next.video_url}, error = ${next.error}, refunded = ${next.refunded}, updated_at = now()
          where id = ${row.id} and user_id = ${row.user_id}`;
  return next;
}
