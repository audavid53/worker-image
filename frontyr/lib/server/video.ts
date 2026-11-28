import "server-only";
import { env } from "./env";
import { HttpError } from "./errors";

// Video aggregator adapter (Seedance, MiniMax… through one API, Higgsfield-style).
// Everything provider-specific lives in this file: if your aggregator's field names differ,
// edit `submitBody` / `parseJob` / `parseStatus` and nothing else changes.
//
// Assumed contract (common to most aggregators):
//   POST {VIDEO_API_BASE}/generations   → { id }            Authorization: Bearer {VIDEO_API_KEY}
//   GET  {VIDEO_API_BASE}/generations/:id → { status, video_url | output… }

export interface VideoRequest {
  model: "seedance" | "minimax";
  prompt: string;
  duration: number; // seconds
  aspect: string; // "9:16"
  startFrameUrl?: string; // image-to-video first frame (previz frame or concept)
  referenceVideoUrl?: string; // previz render: motion / blocking reference
  referenceImageUrls: string[]; // character sheets, set concept, style frame
}

export interface ProviderStatus {
  status: "queued" | "running" | "succeeded" | "failed";
  videoUrl?: string;
  error?: string;
}

function headers() {
  return { authorization: `Bearer ${env.video.key}`, "content-type": "application/json", accept: "application/json" };
}

function submitBody(r: VideoRequest) {
  return {
    model: r.model === "seedance" ? env.video.seedance : env.video.minimax,
    prompt: r.prompt,
    duration: r.duration,
    aspect_ratio: r.aspect,
    image_url: r.startFrameUrl,
    reference_video_url: r.referenceVideoUrl,
    reference_image_urls: r.referenceImageUrls,
  };
}

function parseJob(body: Record<string, unknown>): string {
  const id = body.id ?? body.request_id ?? body.task_id ?? (body.data as Record<string, unknown> | undefined)?.id;
  if (!id) throw new HttpError(502, "The video service did not return a job id.");
  return String(id);
}

function pickUrl(o: unknown): string | undefined {
  if (!o) return undefined;
  if (typeof o === "string") return /^https?:\/\//.test(o) ? o : undefined;
  if (Array.isArray(o)) return o.map(pickUrl).find(Boolean);
  if (typeof o === "object") {
    const r = o as Record<string, unknown>;
    return pickUrl(r.video_url ?? r.url ?? r.video ?? r.output ?? r.outputs ?? r.result ?? r.data);
  }
  return undefined;
}

function parseStatus(body: Record<string, unknown>): ProviderStatus {
  const raw = String(body.status ?? body.state ?? (body.data as Record<string, unknown> | undefined)?.status ?? "").toLowerCase();
  const failed = /fail|error|cancel|reject/.test(raw);
  const done = /succe|complete|done|finish|ready/.test(raw);
  const running = /run|process|progress|generat|start/.test(raw);
  const videoUrl = done ? pickUrl(body) : undefined;
  return {
    status: failed ? "failed" : done ? (videoUrl ? "succeeded" : "running") : running ? "running" : "queued",
    videoUrl,
    error: failed ? String(body.error ?? body.message ?? body.detail ?? "Generation failed") : undefined,
  };
}

export async function submitVideo(r: VideoRequest): Promise<string> {
  const res = await fetch(`${env.video.base}/generations`, { method: "POST", headers: headers(), body: JSON.stringify(submitBody(r)), signal: AbortSignal.timeout(60_000) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new HttpError(502, `Video service: ${String(body.error ?? body.message ?? res.status)}`);
  return parseJob(body);
}

export async function pollVideo(providerId: string): Promise<ProviderStatus> {
  const res = await fetch(`${env.video.base}/generations/${encodeURIComponent(providerId)}`, { headers: headers(), signal: AbortSignal.timeout(30_000) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) return { status: "running" }; // transient: try again on the next poll
  return parseStatus(body);
}

export const __test = { parseStatus, parseJob, submitBody };
