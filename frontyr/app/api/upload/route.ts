import { z } from "zod";
import { errorResponse, json, readBody, requireUser } from "@/lib/server/http";
import { mediaKey, presignUpload } from "@/lib/server/storage";
import { features } from "@/lib/server/env";

const Body = z.object({ contentType: z.string().max(80), size: z.number().int().positive(), kind: z.enum(["video", "audio", "image", "model"]) });

// Returns a presigned PUT URL so the browser uploads straight to R2.
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const b = await readBody(req, Body);
    if (!features.storage) return json({ local: true });
    const ext = b.contentType.split("/")[1]?.replace("quicktime", "mov").replace("mpeg", "mp3").replace("gltf-binary", "glb") ?? "bin";
    return json(await presignUpload(mediaKey(user.id, b.kind, ext), b.contentType, b.size));
  } catch (e) {
    return errorResponse(e);
  }
}
