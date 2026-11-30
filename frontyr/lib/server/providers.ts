import "server-only";
import { HttpError } from "./errors";

// Direct provider clients, ported from Aesyr Studio (server/providers/*). Keys stay server-side.
// Safety rules carried over:
//  - only a definite 4xx rejection proves a paid submission did not start (GenerationRejected);
//  - provider error bodies are never shown (they can echo signed URLs or prompt text);
//  - output downloads are https-only, size-capped and streamed.

export class GenerationRejected extends HttpError {}
export class GenerationUnconfirmed extends HttpError {}
export interface GenerationState { status: "queued" | "running" | "succeeded" | "failed" | "cancelled"; url?: string; error?: string }

export async function providerCall<T>(provider: string, key: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${key}`, "content-type": "application/json", ...init.headers } });
  if (!res.ok) {
    const message = res.status === 401 ? `${provider} rejected the API key.` : res.status === 402 ? `${provider} needs account credit.` : res.status === 429 ? `${provider} is at its rate limit. Try again later.` : `${provider} returned HTTP ${res.status}.`;
    if (res.status >= 400 && res.status < 500 && res.status !== 408) throw new GenerationRejected(res.status === 401 ? 503 : res.status, message);
    throw new HttpError(502, message);
  }
  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

export async function generationDownload(url: string, maxBytes: number): Promise<Uint8Array> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new HttpError(502, "Unexpected generation output location.");
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new HttpError(502, `Could not download generation output (HTTP ${res.status}).`);
  if (Number(res.headers.get("content-length")) > maxBytes) throw new HttpError(502, "Generation output is larger than allowed.");
  const reader = res.body?.getReader();
  if (!reader) throw new HttpError(502, "Generation output is empty.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) throw new HttpError(502, "Generation output is larger than allowed.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/* ───────── MiniMax (direct API) ───────── */

export function minimaxTaskError(error: unknown) {
  const message = typeof error === "object" && error && "message" in error ? String((error as { message: unknown }).message) : "";
  if (/image size|each side/i.test(message)) return "MiniMax refused a reference picture: each side must be at least 256 px. Generate that picture again at full resolution.";
  if (/invalid param/i.test(message)) return `MiniMax refused the request: ${message.slice(0, 160)}`;
  if (/sensitive|safety|policy/i.test(message)) return "MiniMax flagged an input or output as sensitive. Change the pictures or the prompt and try again.";
  return "MiniMax generation failed. Review the task in the provider dashboard.";
}

export class MiniMaxClient {
  constructor(private key: string) {
    if (!key) throw new HttpError(503, "Set MINIMAX_API_KEY on the server.");
  }
  private call<T>(path: string, init: RequestInit = {}) {
    return providerCall<T>("MiniMax", this.key, `https://api.minimax.io/v2/${path}`, init);
  }
  async submit(model: string, input: Record<string, unknown>, webhook?: string) {
    const r = await this.call<{ task_id?: string }>("video_generation", { method: "POST", body: JSON.stringify({ model, ...input, ...(webhook ? { callback_url: webhook } : {}) }) });
    if (!r.task_id) throw new HttpError(502, "MiniMax did not return a task ID.");
    return r.task_id;
  }
  async status(id: string): Promise<GenerationState> {
    const { task } = await this.call<{ task: { status: GenerationState["status"]; content?: { url?: string }; error?: unknown } }>(`query/video_generation/${encodeURIComponent(id)}`);
    if (!task || !["queued", "running", "succeeded", "failed", "cancelled"].includes(task.status)) throw new HttpError(502, "MiniMax returned an unknown task status.");
    return { status: task.status, url: task.content?.url, error: task.error ? minimaxTaskError(task.error) : undefined };
  }
}

/* ───────── WaveSpeed (Seedance 2.0, Wan 3.0) ───────── */
// POST https://api.wavespeed.ai/api/v3/{model} → { data: { id } }; GET /api/v3/predictions/{id}/result.
// Inputs are URLs (our signed Storage links). Webhook bodies are ignored: status is re-read here.

interface WavespeedTask { id?: string; status?: string; outputs?: string[]; error?: string | null }

export function wavespeedError(error: string) {
  if (/sensitive|safety|policy|nsfw|flagged/i.test(error)) return "The model flagged an input or output as sensitive. Change the pictures or the prompt and try again.";
  if (/real person|celebrity|face/i.test(error)) return "The model refused a reference picture that looks like a real person. Use the character sheets and the set picture only.";
  if (/duration|too short|too long/i.test(error)) return "The previz video length was not accepted. Capture it again (2–15 s).";
  return "WaveSpeed generation failed. Review the task in the WaveSpeed dashboard.";
}

export function wavespeedState(t: WavespeedTask): GenerationState {
  const s = t.status ?? "";
  if (s === "completed") return { status: "succeeded", url: t.outputs?.[0] };
  if (s === "failed" || s === "timeout" || s === "deleted") return { status: "failed", error: wavespeedError(String(t.error ?? s)) };
  if (s === "cancelled" || s === "canceled") return { status: "cancelled" };
  if (s === "created" || s === "queued" || s === "pending") return { status: "queued" };
  if (s === "processing" || s === "running" || s === "starting") return { status: "running" };
  throw new HttpError(502, "WaveSpeed returned an unknown task status.");
}

export class WavespeedClient {
  constructor(private key: string) {
    if (!key) throw new HttpError(503, "Set WAVESPEED_API_TOKEN on the server.");
  }
  private call<T>(path: string, init: RequestInit = {}) {
    return providerCall<{ code?: number; data?: T }>("WaveSpeed", this.key, `https://api.wavespeed.ai/api/v3/${path}`, init);
  }
  async submit(model: string, input: Record<string, unknown>, webhook?: string): Promise<string> {
    if (!/^[\w-]+\/[\w.-]+(\/[\w.-]+)*$/.test(model)) throw new HttpError(500, "Invalid WaveSpeed model configuration.");
    const q = webhook ? `?webhook=${encodeURIComponent(webhook)}` : "";
    const r = await this.call<WavespeedTask>(`${model}${q}`, { method: "POST", body: JSON.stringify(input) });
    if (!r.data?.id) throw new HttpError(502, "WaveSpeed did not return a task ID.");
    return r.data.id;
  }
  async status(id: string): Promise<GenerationState> {
    const r = await this.call<WavespeedTask>(`predictions/${encodeURIComponent(id)}/result`);
    if (!r.data) throw new HttpError(502, "WaveSpeed returned no task.");
    return wavespeedState(r.data);
  }
  /** One picture: sync mode first (up to ~105 s), then polls the same task. Never resubmits. */
  async image(model: string, input: Record<string, unknown>): Promise<string> {
    if (!/^[\w-]+\/[\w.-]+(\/[\w.-]+)*$/.test(model)) throw new HttpError(500, "Invalid WaveSpeed model configuration.");
    const r = await this.call<WavespeedTask>(model, { method: "POST", body: JSON.stringify({ ...input, enable_sync_mode: true }), signal: AbortSignal.timeout(120_000) });
    const id = r.data?.id;
    if (!r.data || !id) throw new HttpError(502, "WaveSpeed did not return a task ID.");
    let state = wavespeedState(r.data);
    const deadline = Date.now() + 150_000;
    while ((state.status === "queued" || state.status === "running") && Date.now() < deadline) {
      await new Promise((res) => setTimeout(res, 2500));
      state = await this.status(id).catch(() => state);
    }
    if (state.status === "succeeded" && state.url) return state.url;
    if (state.status === "failed" || state.status === "cancelled") throw new GenerationRejected(422, state.error ?? "WaveSpeed image generation failed.");
    throw new GenerationUnconfirmed(504, `The picture is still rendering (WaveSpeed task ${id}). Check the WaveSpeed dashboard before trying again.`);
  }
}

/* ───────── Replicate ───────── */

export interface Prediction { id: string; status: "starting" | "processing" | "succeeded" | "failed" | "canceled"; output?: string | string[] | null; error?: string | null }

export function predictionError(error: string) {
  if (/real person|PrivacyInformation/i.test(error)) return "Seedance refuses reference pictures that show a real person. Render this sequence with MiniMax H3, or send only the set and the previz.";
  if (/duration .*must be greater/i.test(error)) return "The previz video was too short for the model. Capture it again.";
  if (/sensitive|flagged/i.test(error)) return "The model flagged an input or output as sensitive. Change the pictures or the prompt and try again.";
  return "Replicate generation failed. Review the prediction in the provider dashboard.";
}

export function predictionState(p: Prediction): GenerationState {
  const states = { starting: "queued", processing: "running", succeeded: "succeeded", failed: "failed", canceled: "cancelled" } as const;
  if (!states[p.status]) throw new HttpError(502, "Replicate returned an unknown prediction status.");
  return { status: states[p.status], url: typeof p.output === "string" ? p.output : p.output?.[0], error: p.error ? predictionError(p.error) : undefined };
}

const IMAGE_FAILED = "Nano Banana generation failed.";
const IMAGE_OUTAGE = "Nano Banana is failing on Replicate's side right now, not because of your prompt. Try again later, or use the free image model.";

export class ReplicateClient {
  constructor(private key: string) {
    if (!key) throw new HttpError(503, "Set REPLICATE_API_TOKEN on the server.");
  }
  private call<T>(path: string, init: RequestInit = {}) {
    return providerCall<T>("Replicate", this.key, `https://api.replicate.com/v1/${path}`, init);
  }
  async submit(model: string, input: unknown, webhook?: string, wait = false) {
    if (!/^[\w-]+\/[\w.-]+$/.test(model)) throw new HttpError(500, "Invalid Replicate model configuration.");
    const p = await this.call<Prediction>(`models/${model}/predictions`, {
      method: "POST",
      headers: wait ? { Prefer: "wait=20" } : {},
      body: JSON.stringify({ input, ...(webhook ? { webhook, webhook_events_filter: ["completed"] } : {}) }),
    });
    if (!p.id) throw new HttpError(502, "Replicate did not return a prediction ID.");
    return p;
  }
  status(id: string) {
    return this.call<Prediction>(`predictions/${encodeURIComponent(id)}`);
  }
  cancel(id: string) {
    return this.call<Prediction>(`predictions/${encodeURIComponent(id)}/cancel`, { method: "POST" });
  }
  /** Synchronous image (Nano Banana): waits up to two minutes. */
  async image(model: string, input: unknown): Promise<string> {
    let id: string | undefined;
    try {
      let p = await this.submit(model, input, undefined, true);
      id = p.id;
      const deadline = Date.now() + 120_000;
      while (["starting", "processing"].includes(p.status) && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        p = await this.status(p.id);
      }
      const state = predictionState(p);
      if (state.status === "failed" || state.status === "cancelled") {
        const outage = /invalid_grant|jwt|credential|unavailable|internal|quota|overloaded/i.test(String(p.error ?? ""));
        throw new GenerationRejected(outage ? 503 : 422, outage ? IMAGE_OUTAGE : IMAGE_FAILED);
      }
      if (state.status !== "succeeded" || !state.url) throw new GenerationUnconfirmed(502, `Image is still processing. Check Replicate prediction ${id} before retrying.`);
      return state.url;
    } catch (e) {
      if (e instanceof GenerationUnconfirmed || (e instanceof GenerationRejected && (!id || e.message === IMAGE_FAILED || e.message === IMAGE_OUTAGE))) throw e;
      throw new GenerationUnconfirmed(502, `Image submission could not be confirmed. Check the Replicate dashboard${id ? ` (prediction ${id})` : ""} before retrying.`);
    }
  }
}
