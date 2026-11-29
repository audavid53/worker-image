import "server-only";
import { env } from "./env";
import { HttpError } from "./errors";
import { generationDownload, ReplicateClient } from "./providers";
import { ownPath, signedUrl } from "./storage";

// Image providers ported from Aesyr Studio (server/mobile.ts castImage):
//  - "free": Pollinations (flux), no key and no credits; keeps the free path working.
//  - "nano-banana": Google Nano Banana on Replicate; takes reference pictures (image-to-image).
// OpenAI gpt-image stays in lib/ai/openai.ts.

export const NANO_BANANA = "google/nano-banana";
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export type Aspect3 = "square" | "portrait" | "landscape";
const SIZE: Record<Aspect3, [number, number]> = { square: [1024, 1024], portrait: [832, 1248], landscape: [1248, 832] };
const RATIO: Record<Aspect3, string> = { square: "1:1", portrait: "2:3", landscape: "3:2" };

export async function pollinations(prompt: string, aspect: Aspect3, seed: number): Promise<Uint8Array> {
  const [w, h] = SIZE[aspect];
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 1500))}?width=${w}&height=${h}&seed=${seed}&nologo=true&model=flux`;
  const headers: Record<string, string> = env.pollinationsToken ? { authorization: `Bearer ${env.pollinationsToken}` } : {};
  // Anonymous Pollinations serves one request at a time (402/429 otherwise): back off and retry.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(150_000) }).catch(() => null);
    if (res?.ok) {
      const type = res.headers.get("content-type") ?? "";
      if (!type.startsWith("image/")) throw new HttpError(502, "The free image service returned something that is not a picture.");
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > MAX_IMAGE_BYTES) throw new HttpError(502, "The free image service returned a picture that is too large.");
      return bytes;
    }
    if (attempt < 3 && (!res || res.status === 402 || res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 4000 * 2 ** attempt));
      continue;
    }
    throw new HttpError(503, "The free image service is busy. Try again in a minute.");
  }
}

/** Nano Banana with optional reference pictures (the user's own uploads, or a data URL). */
export async function nanoBanana(prompt: string, aspect: Aspect3, refs: string[], userId: string): Promise<Uint8Array> {
  const image_input = await Promise.all(refs.map((u) => (u.startsWith("data:image/") ? u : signedUrl(ownPath(u, userId), 3600))));
  const out = await new ReplicateClient(env.replicateKey).image(NANO_BANANA, {
    prompt: prompt.slice(0, 4000),
    aspect_ratio: RATIO[aspect],
    output_format: "png",
    ...(image_input.length ? { image_input } : {}),
  });
  return generationDownload(out, MAX_IMAGE_BYTES);
}
