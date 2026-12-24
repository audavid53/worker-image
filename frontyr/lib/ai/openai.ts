import "server-only";
import OpenAI, { toFile } from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { env } from "@/lib/server/env";
import { HttpError } from "@/lib/server/errors";

let client: OpenAI | null = null;
export function openai(): OpenAI {
  if (!env.openaiKey) throw new HttpError(501, "AI is not configured (OPENAI_API_KEY).");
  if (!client) client = new OpenAI({ apiKey: env.openaiKey, maxRetries: 1, timeout: 140_000 }); // two tries stay inside a route's 300 s limit, so a failed call is still refunded
  return client;
}

type ImageInput = { url: string }; // https:// or data: URL

/** Structured JSON from the Responses API, validated by a Zod schema. */
export async function structured<T extends z.ZodType>(opts: {
  schema: T;
  name: string;
  instructions: string;
  input: string;
  images?: ImageInput[];
  fast?: boolean;
  model?: string;
  effort?: "minimal" | "low" | "medium" | "high";
  /** Per-attempt timeout and retries, for calls that must finish well inside the route's limit. */
  timeoutMs?: number;
  retries?: number;
}): Promise<z.infer<T>> {
  const content: OpenAI.Responses.ResponseInputContent[] = [{ type: "input_text", text: opts.input }];
  for (const img of opts.images ?? []) content.push({ type: "input_image", image_url: img.url, detail: "auto" });
  try {
    const res = await openai().responses.parse({
      model: opts.model ?? (opts.fast ? env.modelFast : env.modelReasoning),
      instructions: opts.instructions,
      input: [{ role: "user", content }],
      reasoning: { effort: opts.effort ?? (opts.fast ? "low" : "medium") },
      text: { format: zodTextFormat(opts.schema, opts.name) },
      // Only what is set: the client rejects `timeout: undefined` instead of using its default.
    }, { ...(opts.timeoutMs !== undefined && { timeout: Math.round(opts.timeoutMs) }), ...(opts.retries !== undefined && { maxRetries: opts.retries }) });
    if (!res.output_parsed) throw new HttpError(502, "The model returned no structured output.");
    return res.output_parsed as z.infer<T>;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof OpenAI.APIError) throw new HttpError(e.status && e.status < 500 ? 502 : 503, `OpenAI: ${e.message}`);
    throw e;
  }
}

export async function generateImage(prompt: string, aspect: "square" | "portrait" | "landscape"): Promise<{ b64: string; mime: string }> {
  const size = aspect === "portrait" ? "1024x1536" : aspect === "landscape" ? "1536x1024" : "1024x1024";
  try {
    const res = await openai().images.generate({ model: env.modelImage, prompt, size, quality: "medium", output_format: "webp", output_compression: 80, n: 1 });
    const b64 = res.data?.[0]?.b64_json;
    if (!b64) throw new HttpError(502, "No image returned.");
    return { b64, mime: "image/webp" };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof OpenAI.APIError) throw new HttpError(502, `OpenAI: ${e.message}`);
    throw e;
  }
}

export async function speech(text: string, voice: string, instructions: string): Promise<ArrayBuffer> {
  try {
    const res = await openai().audio.speech.create({ model: env.modelTts, voice, input: text, instructions, response_format: "mp3" });
    return await res.arrayBuffer();
  } catch (e) {
    if (e instanceof OpenAI.APIError) throw new HttpError(502, `OpenAI: ${e.message}`);
    throw e;
  }
}

/** Image-to-image: regenerate from an existing picture (reference or previous generation). */
export async function editImage(source: { bytes: Uint8Array; mime: string }, prompt: string, aspect: "square" | "portrait" | "landscape"): Promise<{ b64: string; mime: string }> {
  const size = aspect === "portrait" ? "1024x1536" : aspect === "landscape" ? "1536x1024" : "1024x1024";
  try {
    const ext = source.mime.split("/")[1] ?? "png";
    const image = await toFile(source.bytes, `source.${ext}`, { type: source.mime });
    const res = await openai().images.edit({ model: env.modelImage, image, prompt, size, quality: "medium", output_format: "webp", output_compression: 80, n: 1 });
    const b64 = res.data?.[0]?.b64_json;
    if (!b64) throw new HttpError(502, "No image returned.");
    return { b64, mime: "image/webp" };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof OpenAI.APIError) throw new HttpError(502, `OpenAI: ${e.message}`);
    throw e;
  }
}
