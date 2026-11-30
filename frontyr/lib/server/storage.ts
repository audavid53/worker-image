import "server-only";
import { env } from "./env";
import { HttpError } from "./errors";
import { dbError, must } from "./supabase";

// Media (generated images, voices, uploaded/rendered video) lives in a private Supabase Storage bucket.
// The app stores paths as `/media/<user>/<kind>/<uuid>.<ext>`; GET /media/... checks the session and
// redirects to a short-lived signed URL. Uploads go browser → Supabase through signed upload URLs, so
// large files never pass through (or time out) a Vercel function.

const ALLOWED: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/webm": "weba",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "model/gltf-binary": "glb",
};
export const MAX_UPLOAD = 50 * 1024 * 1024; // matches the bucket's file_size_limit

export const extFor = (mime: string) => ALLOWED[mime];
const safeUser = (userId: string) => userId.replace(/[^a-zA-Z0-9_-]/g, "_");

/** Storage object path for a new file of this user. */
export function mediaKey(userId: string, kind: string, ext: string) {
  return `${safeUser(userId)}/${kind.replace(/[^a-z0-9-]/gi, "")}/${crypto.randomUUID()}.${ext.replace(/[^a-z0-9]/gi, "")}`;
}

const MEDIA_RE = /^\/media\/([a-zA-Z0-9_-]+\/[a-z0-9-]+\/[0-9a-f-]{36}\.[a-z0-9]{2,5})$/;
export const isMediaUrl = (url: string) => MEDIA_RE.test(url);

/** The storage path behind an app media URL, only if it belongs to this user. */
export function ownPath(url: string, userId: string): string {
  const m = MEDIA_RE.exec(url);
  if (!m || !m[1].startsWith(`${safeUser(userId)}/`)) throw new HttpError(400, "That file is not one of your uploads.");
  return m[1];
}

export async function presignUpload(key: string, contentType: string, size: number) {
  if (!ALLOWED[contentType]) throw new HttpError(415, "That file type is not supported.");
  if (size > MAX_UPLOAD) throw new HttpError(413, "Files are limited to 50 MB.");
  const { data, error } = await must().storage.from(env.mediaBucket).createSignedUploadUrl(key, { upsert: false });
  dbError(error);
  return { uploadUrl: data!.signedUrl, publicUrl: `/media/${key}` };
}

export async function putObject(key: string, body: ArrayBuffer | Uint8Array, contentType: string, upsert = false): Promise<string> {
  const { error } = await must().storage.from(env.mediaBucket).upload(key, body, { contentType, upsert });
  dbError(error);
  return `/media/${key}`;
}

/** A signed URL a provider (or the browser) can fetch. */
export async function signedUrl(path: string, seconds = 3600): Promise<string> {
  const { data, error } = await must().storage.from(env.mediaBucket).createSignedUrl(path, seconds);
  dbError(error);
  return data!.signedUrl;
}

export async function download(path: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const { data, error } = await must().storage.from(env.mediaBucket).download(path);
  dbError(error);
  return { bytes: new Uint8Array(await data!.arrayBuffer()), mime: data!.type || "application/octet-stream" };
}

export async function exists(path: string): Promise<boolean> {
  const { error } = await must().storage.from(env.mediaBucket).info(path);
  return !error;
}
