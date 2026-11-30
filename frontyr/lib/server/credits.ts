import "server-only";
import { supa, rpc } from "./supabase";
import { env } from "./env";
import { HttpError } from "./errors";
import { perSecond, VIDEO_OPTIONS, type VideoMode, type VideoOptionId } from "@/lib/video-options";

// Credits: every paid action (AI text, images, voices, video) costs credits. Balances live in Supabase
// with an append-only ledger; the debit is one conditional UPDATE inside fy_charge, so concurrent
// requests cannot overspend. Without Supabase (or for guests) balances are in memory (local dev only).

export const PRICES = {
  // The text steps (script, cast, sets, timeline, vision check, path) are free; the daily AI limit caps them.
  script: 0,
  cast: 0,
  environment: 0,
  timeline: 0,
  vision: 0,
  path: 0,
  /** GPT Image straight from OpenAI (only when WaveSpeed is not configured). */
  image: 4,
  /** Pictures on WaveSpeed, at 25 credits per US dollar (rounded up): Seedream 5.5 ~$0.02-0.03, Nano Banana 2.1 ~$0.04, GPT Image 2 medium ~$0.06-0.07. */
  imageSeedream: 1,
  imageNanoBanana: 1,
  imageGpt: 2,
  tts: 1,
  /** ElevenLabs */
  audioVoice: 1,
  audioSfx: 1,
  /** Tripo model (image to 3D with texture, about $0.20–0.30), and auto-rig ($0.25) */
  model3d: 8,
  rig3d: 7,
  /** RunPod: UniMate text-to-motion take, Blender object recipe */
  motionUnimate: 16,
  motionBlender: 4,
  /** per second of generated video, by video option */
  videoPerSecond: Object.fromEntries(Object.entries(VIDEO_OPTIONS).map(([id, o]) => [id, o.creditsPerSecond])) as Record<string, number>,
  /** per second in first-frame mode, for the options that offer it */
  videoFramePerSecond: Object.fromEntries(Object.keys(VIDEO_OPTIONS).map((id) => [id, perSecond(id as VideoOptionId, "frame")])) as Record<string, number>,
} as const;

/** Credits for a clip, rounded up once (per-second rates can be fractions). */
export function videoCost(option: VideoOptionId, seconds: number, mode: VideoMode = "reference") {
  return Math.ceil(perSecond(option, mode) * seconds - 1e-9);
}

const mem = new Map<string, number>();
const local = (userId: string) => !supa() || userId.startsWith("guest:");

export async function getBalance(userId: string): Promise<number> {
  if (local(userId)) {
    if (!mem.has(userId)) mem.set(userId, env.devCredits);
    return mem.get(userId)!;
  }
  return Number(await rpc<number>("fy_balance", { p_user: userId, p_grant: env.signupCredits }));
}

export async function charge(userId: string, amount: number, reason: string, ref?: string): Promise<number> {
  if (amount <= 0) return getBalance(userId);
  if (local(userId)) {
    const bal = await getBalance(userId);
    if (bal < amount) throw new HttpError(402, `Not enough credits. This needs ${amount}, you have ${bal}.`);
    mem.set(userId, bal - amount);
    return bal - amount;
  }
  return Number(await rpc<number>("fy_charge", { p_user: userId, p_amount: amount, p_reason: reason, p_ref: ref ?? null, p_grant: env.signupCredits }));
}

export async function refund(userId: string, amount: number, reason: string, ref?: string) {
  if (amount <= 0) return;
  if (local(userId)) {
    mem.set(userId, (await getBalance(userId)) + amount);
    return;
  }
  await rpc("fy_credit", { p_user: userId, p_amount: amount, p_reason: reason, p_ref: ref ?? null });
}
