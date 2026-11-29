import "server-only";
import { HttpError } from "./errors";
import { features } from "./env";
import { download, ownPath } from "./storage";

/**
 * Load an image the user referenced. Only data: URLs and the user's own media are accepted —
 * never arbitrary URLs (that would let anyone make our server fetch internal addresses).
 */
export async function loadOwnImage(url: string, userId: string): Promise<{ bytes: Uint8Array; mime: string }> {
  const m = url.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  if (m) return { bytes: new Uint8Array(Buffer.from(m[2], "base64")), mime: m[1] };
  if (features.storage && url.startsWith("/media/")) {
    const file = await download(ownPath(url, userId));
    const mime = file.mime.split(";")[0];
    if (!/^image\/(png|jpeg|webp)$/.test(mime)) throw new HttpError(415, "Source must be PNG, JPEG or WebP.");
    if (file.bytes.byteLength > 20 * 1024 * 1024) throw new HttpError(413, "Source image is too large.");
    return { bytes: file.bytes, mime };
  }
  throw new HttpError(400, "The source image must be uploaded to Frontyr first (PNG, JPEG or WebP).");
}
