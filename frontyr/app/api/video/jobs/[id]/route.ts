import { errorResponse, HttpError, json, requireUser } from "@/lib/server/http";
import { getJob, updateJob } from "@/lib/server/jobs";
import { pollVideo } from "@/lib/server/video";
import { refund } from "@/lib/server/credits";
import { features } from "@/lib/server/env";
import { mediaKey, putObject } from "@/lib/server/storage";

export const maxDuration = 120;

// Poll a job. On success the video is copied into our bucket (provider links usually expire);
// on failure the credits go back to the user, exactly once.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    let job = await getJob(user.id, id);
    if (!job) throw new HttpError(404, "Job not found");
    if (job.status === "queued" || job.status === "running") {
      const s = await pollVideo(job.provider_id);
      if (s.status === "succeeded" && s.videoUrl) {
        let url = s.videoUrl;
        if (features.storage) {
          const res = await fetch(s.videoUrl, { signal: AbortSignal.timeout(90_000) });
          if (res.ok) url = await putObject(mediaKey(user.id, "video", "mp4"), new Uint8Array(await res.arrayBuffer()), "video/mp4");
        }
        job = await updateJob(job, { status: "succeeded", video_url: url });
      } else if (s.status === "failed") {
        if (!job.refunded) await refund(user.id, job.credits, "refund: video failed", job.id);
        job = await updateJob(job, { status: "failed", error: s.error ?? "Generation failed", refunded: true });
      } else if (s.status !== job.status) {
        job = await updateJob(job, { status: s.status });
      }
    }
    return json({ job: { id: job.id, status: job.status, videoUrl: job.video_url, error: job.error, credits: job.credits } }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
