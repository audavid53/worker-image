import "server-only";
import { env } from "./env";
import { HttpError } from "./errors";

// Tripo v3 and RunPod serverless clients, ported from Aesyr Studio (server/providers/tripo.ts and
// runpod.ts). Same endpoints and payloads as Aesyr, so both apps share the UniMate and Blender workers.

/* ───────── Tripo ───────── */

export type TripoStatus = "queued" | "running" | "success" | "failed" | "cancelled";
export interface TripoTask {
  status: TripoStatus;
  progress: number;
  output?: { model_url?: string; pbr_model?: string; rendered_image_url?: string };
  error?: string;
}

async function tripo<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!env.tripoKey) throw new HttpError(503, "Set TRIPO_API_KEY on the server to generate 3D models.");
  const res = await fetch(`https://openapi.tripo3d.ai/v3${path}`, {
    ...init,
    signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Bearer ${env.tripoKey}`, "content-type": "application/json", ...init.headers },
  });
  let body: { code?: number; data?: T; message?: string };
  try {
    body = await res.json();
  } catch {
    throw new HttpError(502, `Tripo returned HTTP ${res.status}.`);
  }
  if (!res.ok || body.code !== 0) {
    if (body.code === 2010) throw new HttpError(402, "The Tripo account is out of credit. Top it up in the Tripo console.");
    throw new HttpError(res.status === 429 ? 429 : 502, `Tripo: ${(body.message || `error ${body.code ?? res.status}`).slice(0, 160)}`);
  }
  return body.data as T;
}

async function tripoTask(path: string, body: Record<string, unknown>) {
  const d = await tripo<{ task_id: string }>(path, { method: "POST", body: JSON.stringify(body) });
  if (!d?.task_id) throw new HttpError(502, "Tripo did not return a task id.");
  return d.task_id;
}

export const tripoTextToModel = (prompt: string) => tripoTask("/generation/text-to-model", { prompt, model: env.tripoModel, texture: true, pbr: true, face_limit: 40_000 });
export const tripoImageToModel = (imageUrl: string) => tripoTask("/generation/image-to-model", { input: imageUrl, model: env.tripoModel, texture: true, pbr: true, face_limit: 40_000 });
export const tripoRig = (input: string, rigType = "biped") => tripoTask("/animations/rig", { input, model: env.tripoRigModel, rig_type: rigType, out_format: "glb" });

export async function tripoStatus(id: string): Promise<TripoTask> {
  const d = await tripo<{ status: string; progress?: number; output?: TripoTask["output"]; error_message?: string }>(`/tasks/${encodeURIComponent(id)}`);
  const status: TripoStatus = ["queued", "running", "success", "failed", "cancelled"].includes(d.status) ? (d.status as TripoStatus) : d.status === "banned" || d.status === "expired" ? "failed" : "running";
  return { status, progress: d.progress ?? 0, output: d.output, error: d.error_message };
}

/* ───────── RunPod ───────── */

export type RunpodStatus = "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED" | "TIMED_OUT";

async function runpod<T>(url: string, init: RequestInit = {}): Promise<T> {
  if (!env.runpodKey) throw new HttpError(503, "Set RUNPOD_API_KEY on the server to use the motion workers.");
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${env.runpodKey}`, "content-type": "application/json" } });
  if (res.status === 401) throw new HttpError(503, "RunPod rejected RUNPOD_API_KEY.");
  if (!res.ok) throw new HttpError(502, `RunPod returned HTTP ${res.status}.`);
  return (await res.json()) as T;
}

export async function runpodRun(endpoint: string, input: unknown, policy = { executionTimeout: 15 * 60_000, ttl: 60 * 60_000 }) {
  const body = await runpod<{ id?: string }>(`https://api.runpod.ai/v2/${encodeURIComponent(endpoint)}/run`, { method: "POST", body: JSON.stringify({ input, policy }) });
  if (!body.id) throw new HttpError(502, "RunPod did not return a job id.");
  return body.id;
}

export async function runpodStatus<T>(endpoint: string, id: string): Promise<{ status: RunpodStatus; output?: T; error?: string }> {
  const body = await runpod<{ status: RunpodStatus; output?: T & { error?: string }; error?: string }>(`https://api.runpod.ai/v2/${encodeURIComponent(endpoint)}/status/${encodeURIComponent(id)}`);
  // The workers report their own failures as {error} inside a COMPLETED output.
  if (body.status === "COMPLETED" && body.output && typeof body.output === "object" && "error" in body.output && body.output.error) return { status: "FAILED", error: String(body.output.error) };
  return { status: body.status, output: body.output, error: body.error };
}

/** Worker errors in plain words (never the raw traceback). */
export const workerError = (e: string) => (/out of memory|CUDA/i.test(e) ? "the worker ran out of memory" : /no mesh|skinned/i.test(e) ? "the model has no rig to animate" : "the worker could not finish");
