import "server-only";
import type { JobRow } from "./jobs";

/** What the browser sees of a job (no provider ids). */
export const publicJob = (j: JobRow) => ({
  id: j.id,
  segmentId: j.segment_id,
  model: j.option,
  status: j.status === "dispatching" ? "queued" : j.status,
  credits: j.credits,
  refunded: j.refunded,
  videoUrl: j.video_url,
  error: j.error ?? undefined,
  createdAt: j.created_at,
});
