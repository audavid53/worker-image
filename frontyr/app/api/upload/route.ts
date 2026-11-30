import { z } from "zod";
import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { extFor, mediaKey, presignUpload } from "@/lib/server/storage";
import { features } from "@/lib/server/env";
import { limit } from "@/lib/server/ratelimit";

const Body = z.object({ contentType: z.string().max(80), size: z.number().int().positive(), kind: z.enum(["video", "audio", "image", "model"]) });

// Returns a signed upload URL so the browser uploads straight to Supabase Storage.
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const b = await readBody(req, Body);
    if (!features.storage) return json({ local: true });
    if (!(await limit(user.id, "uploads", 100, 60))) throw new HttpError(429, "Upload limit reached. Try again shortly.");
    const ext = extFor(b.contentType);
    if (!ext) throw new HttpError(415, "That file type is not supported.");
    return json(await presignUpload(mediaKey(user.id, b.kind, ext), b.contentType, b.size));
  } catch (e) {
    return errorResponse(e);
  }
}
