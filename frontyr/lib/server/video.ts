import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env, features, secretKey } from "./env";
import { HttpError } from "./errors";
import { charge, refund, videoCost } from "./credits";
import { exists, ownPath, putObject, signedUrl } from "./storage";
import { createJob, getJobAny, getJobByKey, refundJob, updateJob, type JobRow } from "./jobs";
import { generationDownload, GenerationRejected, MiniMaxClient, predictionState, ReplicateClient, WavespeedClient, type GenerationState } from "./providers";
import { providerInput, VideoRequest } from "../video-input";
import { VIDEO_OPTIONS, videoOption } from "../video-options";

// Durable video jobs on MiniMax (direct), WaveSpeed and Replicate, ported from Aesyr Studio (server/video.ts).
//  - The provider and model are snapshotted on the job, so a deploy never re-routes an old job.
//  - A paid submission is never retried: if it can't be confirmed the job goes to needs_review and
//    keeps its credits until someone checks the provider dashboard.
//  - Completion arrives by webhook (HMAC ticket per job) or by the client's poll, whichever is first.
//    Webhook bodies are never trusted: status is always re-read from the provider.
//  - The finished MP4 is copied into Supabase Storage (provider links expire).

export { VideoRequest };
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export const availableOptions = () =>
  Object.entries(VIDEO_OPTIONS)
    .filter(([, o]) => (o.provider === "minimax" ? !!env.minimaxKey : o.provider === "wavespeed" ? !!env.wavespeedKey : !!env.replicateKey))
    .map(([id]) => id);

const PROVIDER_NAME = { minimax: "MiniMax", wavespeed: "WaveSpeed", replicate: "Replicate" } as const;

const ticket = (id: string) => createHmac("sha256", createHmac("sha256", secretKey()).update("frontyr-video-webhook-v1").digest()).update(`video:${id}`).digest("hex");

export async function createVideo(userId: string, body: z.infer<typeof VideoRequest>) {
  if (!features.video) throw new HttpError(501, "Video generation isn't connected yet. Set the Supabase keys and MINIMAX_API_KEY, WAVESPEED_API_TOKEN or REPLICATE_API_TOKEN.");
  const option = videoOption(body.option);
  const info = VIDEO_OPTIONS[option];
  if (!availableOptions().includes(option)) throw new HttpError(503, `${info.label} is not configured on this server.`);

  // Same request key → same job (double taps and retries never pay twice).
  const prior = await getJobByKey(userId, body.requestKey);
  if (prior) return prior;

  // Validate the request shape and every reference before charging anything.
  // The real references are passed: several models refuse a request without any, and that must be said before charging.
  const frameMode = body.mode !== "reference";
  providerInput(body, body.referenceImageUrls, body.previzUrl && info.video && !frameMode ? [body.previzUrl] : []);
  const paths = [...body.referenceImageUrls, ...(body.previzUrl && !frameMode ? [body.previzUrl] : [])].map((u) => ownPath(u, userId));
  for (const p of paths) if (!(await exists(p))) throw new HttpError(400, "Upload every reference before generating.");

  const credits = videoCost(option, body.seconds, body.mode);
  const id = `vj_${crypto.randomUUID()}`;
  await charge(userId, credits, `video:${option}:${body.seconds}s`, id);
  let job: JobRow;
  try {
    job = await createJob({ id, user_id: userId, project_id: body.projectId, segment_id: body.segmentId, request_key: body.requestKey, option, provider: info.provider, input: { model: info.model, resolution: info.resolution, seconds: body.seconds, mode: body.mode }, credits });
  } catch (e) {
    // Nothing was submitted: return the credits. A parallel request with the same key wins the insert.
    await refund(userId, credits, "refund: video job not created", id).catch(() => {});
    const raced = await getJobByKey(userId, body.requestKey);
    if (raced) return raced;
    throw e;
  }

  let submitted = false;
  try {
    const images = await Promise.all(body.referenceImageUrls.map((u) => signedUrl(ownPath(u, userId), 6 * 3600)));
    const videos = body.previzUrl && info.video && !frameMode ? [await signedUrl(ownPath(body.previzUrl, userId), 6 * 3600)] : [];
    const request = providerInput(body, images, videos);
    const webhook = env.videoCallbacks && env.appUrl ? `${env.appUrl}/api/video/webhook/${id}?ticket=${ticket(id)}` : undefined;
    submitted = true;
    const providerId =
      request.provider === "minimax"
        ? await new MiniMaxClient(env.minimaxKey).submit(request.model, request.input, webhook)
        : request.provider === "wavespeed"
          ? await new WavespeedClient(env.wavespeedKey).submit(request.model, request.input, webhook)
          : (await new ReplicateClient(env.replicateKey).submit(request.model, request.input, webhook)).id;
    job = await updateJob(job, { provider_id: providerId, status: "queued" }, ["dispatching"]);
    return job;
  } catch (e) {
    if (!submitted || e instanceof GenerationRejected) {
      // Definitely not started: fail the job and give the credits back.
      job = await updateJob(job, { status: "failed", error: e instanceof Error ? e.message : "Could not prepare the references." }, ["dispatching"]);
      await refundJob(job.id, "refund: video rejected");
      return { ...job, refunded: true };
    }
    // Ambiguous: the provider may be rendering (and billing). Do not refund or resubmit.
    return updateJob(job, { status: "needs_review", error: `Submission could not be confirmed. Check the ${PROVIDER_NAME[info.provider]} dashboard before retrying.` }, ["dispatching"]);
  }
}

/** Bring a job up to date with its provider. Safe to call from polls and webhooks concurrently. */
export async function settle(job: JobRow): Promise<JobRow> {
  if (!["queued", "running"].includes(job.status) || !job.provider_id) return job;
  let state: GenerationState;
  try {
    state =
      job.provider === "minimax"
        ? await new MiniMaxClient(env.minimaxKey).status(job.provider_id)
        : job.provider === "wavespeed"
          ? await new WavespeedClient(env.wavespeedKey).status(job.provider_id)
          : predictionState(await new ReplicateClient(env.replicateKey).status(job.provider_id));
  } catch {
    return job; // transient: the next poll tries again
  }
  if (state.status === "queued" || state.status === "running") return state.status === job.status ? job : updateJob(job, { status: state.status }, ["queued", "running"]);
  if (state.status === "failed" || state.status === "cancelled") {
    const next = await updateJob(job, { status: state.status, error: state.error ?? (state.status === "cancelled" ? "Cancelled" : "Video generation failed") }, ["queued", "running"]);
    await refundJob(job.id, `refund: video ${state.status}`);
    return { ...next, refunded: true };
  }
  if (!state.url) throw new HttpError(502, "The provider finished without a video. Check the provider dashboard.");
  // Storage failures keep the job running, so the next poll reuses the same paid result.
  const bytes = await generationDownload(state.url, MAX_VIDEO_BYTES);
  if (String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp") throw new HttpError(502, "The provider returned a file that is not an MP4.");
  const url = await putObject(`${job.user_id.replace(/[^a-zA-Z0-9_-]/g, "_")}/video/${job.id.slice(3)}.mp4`, bytes, "video/mp4", true);
  return updateJob(job, { status: "succeeded", video_url: url }, ["queued", "running"]);
}

export async function cancelVideo(job: JobRow): Promise<JobRow> {
  if (["succeeded", "failed", "cancelled"].includes(job.status)) return job;
  if (!job.provider_id) throw new HttpError(409, "Submission is unconfirmed. Review the provider dashboard before cancelling.");
  // MiniMax DELETE can delete a just-finished task during a race, losing paid output.
  if (job.provider === "minimax") throw new HttpError(409, "MiniMax clips continue once submitted.");
  if (job.provider === "wavespeed") throw new HttpError(409, "WaveSpeed clips continue once submitted.");
  const client = new ReplicateClient(env.replicateKey);
  const before = predictionState(await client.status(job.provider_id));
  if (!["succeeded", "failed", "cancelled"].includes(before.status)) {
    try {
      await client.cancel(job.provider_id);
    } catch (e) {
      if (!(e instanceof GenerationRejected) || e.status !== 409) throw e;
    }
  }
  return settle(job);
}

export async function videoWebhook(id: string, sig: string, body: unknown) {
  if (!/^vj_[0-9a-f-]{36}$/.test(id) || !/^[a-f0-9]{64}$/.test(sig) || !timingSafeEqual(Buffer.from(sig), Buffer.from(ticket(id)))) throw new HttpError(403, "Invalid webhook ticket");
  // MiniMax verifies its callback URL synchronously before accepting a task.
  if (body && typeof body === "object" && "challenge" in body) {
    const challenge = (body as { challenge: unknown }).challenge;
    if (typeof challenge !== "string" && typeof challenge !== "number") throw new HttpError(400, "Invalid callback challenge");
    return { challenge };
  }
  const job = await getJobAny(id);
  if (!job) throw new HttpError(404, "Video job not found");
  return { status: (await settle(job)).status };
}
