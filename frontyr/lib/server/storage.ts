import "server-only";
import { AwsClient } from "aws4fetch";
import { env, features } from "./env";
import { HttpError } from "./errors";

// Media (generated images, TTS audio, uploaded/rendered video) lives in Cloudflare R2:
// S3-compatible, zero egress fees — the right call once users start attaching videos.
// Uploads go browser → R2 directly through short-lived presigned URLs, so large files never
// pass through (or time out) a Vercel function.

const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp", "audio/mpeg", "audio/wav", "audio/webm", "video/mp4", "video/webm", "video/quicktime", "model/gltf-binary"]);

function client() {
  if (!features.storage) throw new HttpError(501, "Storage is not configured (R2_* env vars).");
  return new AwsClient({ accessKeyId: env.r2.accessKeyId, secretAccessKey: env.r2.secretAccessKey, service: "s3", region: "auto" });
}

const endpoint = (key: string) => `https://${env.r2.accountId}.r2.cloudflarestorage.com/${env.r2.bucket}/${key}`;

export function mediaKey(userId: string, kind: string, ext: string) {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `u/${safeUser}/${kind}/${crypto.randomUUID()}.${ext.replace(/[^a-z0-9]/gi, "")}`;
}

export async function presignUpload(key: string, contentType: string, size: number) {
  if (!ALLOWED.has(contentType)) throw new HttpError(415, "That file type is not supported.");
  if (size > 200 * 1024 * 1024) throw new HttpError(413, "Files are limited to 200 MB.");
  const url = new URL(endpoint(key));
  url.searchParams.set("X-Amz-Expires", "600");
  const signed = await client().sign(new Request(url, { method: "PUT", headers: { "content-type": contentType } }), { aws: { signQuery: true } });
  return { uploadUrl: signed.url, publicUrl: `${env.r2.publicBase}/${key}` };
}

export async function putObject(key: string, body: ArrayBuffer | Uint8Array, contentType: string): Promise<string> {
  const res = await client().fetch(endpoint(key), { method: "PUT", body: body as BodyInit, headers: { "content-type": contentType } });
  if (!res.ok) throw new HttpError(502, `Upload failed (${res.status}).`);
  return `${env.r2.publicBase}/${key}`;
}
