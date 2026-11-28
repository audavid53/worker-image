import "server-only";
import { env } from "./env";
import { HttpError } from "./errors";

/**
 * Load an image the user referenced. Only data: URLs and our own media bucket are accepted —
 * never arbitrary URLs (that would let anyone make our server fetch internal addresses).
 */
export async function loadOwnImage(url: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const m = url.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  if (m) return { bytes: new Uint8Array(Buffer.from(m[2], "base64")), mime: m[1] };
  if (env.r2.publicBase && url.startsWith(`${env.r2.publicBase}/`)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new HttpError(400, "Could not read the source image.");
    const mime = res.headers.get("content-type")?.split(";")[0] ?? "image/png";
    if (!/^image\/(png|jpeg|webp)$/.test(mime)) throw new HttpError(415, "Source must be PNG, JPEG or WebP.");
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > 20 * 1024 * 1024) throw new HttpError(413, "Source image is too large.");
    return { bytes: buf, mime };
  }
  throw new HttpError(400, "The source image must be uploaded to Frontyr first (PNG, JPEG or WebP).");
}
