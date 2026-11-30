import { errorResponse, HttpError, json, requireUser } from "@/lib/server/http";
import { getJob } from "@/lib/server/jobs";
import { cancelVideo, settle } from "@/lib/server/video";
import { publicJob } from "@/lib/server/job-view";

export const maxDuration = 120;

type Ctx = { params: Promise<{ id: string }> };

async function own(ctx: Ctx) {
  const user = await requireUser();
  const { id } = await ctx.params;
  if (!/^vj_[0-9a-f-]{36}$/.test(id)) throw new HttpError(400, "Invalid job id");
  const job = await getJob(user.id, id);
  if (!job) throw new HttpError(404, "Job not found");
  return job;
}

// Poll a job: the server asks the provider, stores a finished MP4, refunds a failure once.
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const job = await settle(await own(ctx));
    return json({ job: publicJob(job) }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

// Cancel (Replicate only; MiniMax tasks run to the end once accepted).
export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    return json({ job: publicJob(await cancelVideo(await own(ctx))) });
  } catch (e) {
    return errorResponse(e);
  }
}
