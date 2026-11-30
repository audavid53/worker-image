import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { getBalance } from "@/lib/server/credits";
import { createVideo, VideoRequest } from "@/lib/server/video";
import { publicJob } from "@/lib/server/job-view";

export const maxDuration = 60;

// Submit one render sequence to MiniMax or Replicate. Credits are charged up front, refunded if the
// provider rejects the job or it fails later, and kept (needs_review) if submission is ambiguous.
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (user.guest) throw new HttpError(403, "Sign in with Google to render video.");
    if (!(await limit(user.id, "video", 20, 3600))) throw new HttpError(429, "Video limit reached for this hour.");
    const body = await readBody(req, VideoRequest);
    const job = await createVideo(user.id, body);
    return json({ job: publicJob(job), balance: await getBalance(user.id) }, { status: 202 });
  } catch (e) {
    return errorResponse(e);
  }
}
