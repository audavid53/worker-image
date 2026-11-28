import { z } from "zod";
import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/ratelimit";
import { charge, refund, videoCost, getBalance } from "@/lib/server/credits";
import { features } from "@/lib/server/env";
import { submitVideo } from "@/lib/server/video";
import { createJob } from "@/lib/server/jobs";

const media = z.string().max(6_000_000).refine((s) => s.startsWith("https://") || s.startsWith("data:image/"), "must be https:// or an image data URL");
const Body = z.object({
  projectId: z.string().max(64),
  segmentId: z.string().max(80),
  model: z.enum(["seedance", "minimax"]),
  duration: z.union([z.literal(10), z.literal(15), z.literal(30)]),
  aspect: z.string().max(10),
  prompt: z.string().min(10).max(8000),
  startFrameUrl: media.optional(),
  previzUrl: z.string().max(2000).refine((s) => s.startsWith("https://"), "the previz video must be uploaded (https)").optional(),
  referenceImageUrls: z.array(media).max(6),
});

// Submit a segment to the video aggregator. Credits are taken up front and refunded if the
// provider rejects the job or it fails later (see jobs/[id]).
export async function POST(req: Request) {
  let held: { userId: string; credits: number } | null = null;
  try {
    const user = await requireUser();
    await rateLimit(user.id, 1);
    const b = await readBody(req, Body);
    if (!features.video) throw new HttpError(501, "Video generation isn't connected yet — set VIDEO_API_BASE and VIDEO_API_KEY.");
    const credits = videoCost(b.model, b.duration);
    await charge(user.id, credits, `video:${b.model}:${b.duration}s`, b.segmentId);
    held = { userId: user.id, credits };
    const providerId = await submitVideo({
      model: b.model,
      prompt: b.prompt,
      duration: b.duration,
      aspect: b.aspect,
      startFrameUrl: b.startFrameUrl,
      referenceVideoUrl: b.previzUrl,
      referenceImageUrls: b.referenceImageUrls,
    });
    const job = await createJob({ id: `vj_${crypto.randomUUID()}`, user_id: user.id, project_id: b.projectId, segment_id: b.segmentId, model: b.model, provider_id: providerId, credits });
    held = null;
    return json({ job: { id: job.id, model: b.model, status: job.status, credits, createdAt: job.created_at }, balance: await getBalance(user.id) });
  } catch (e) {
    if (held) await refund(held.userId, held.credits, "refund: video submit failed").catch(() => {});
    return errorResponse(e);
  }
}
