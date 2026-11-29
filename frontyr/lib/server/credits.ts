import "server-only";
import { supa, rpc } from "./supabase";
import { env } from "./env";
import { HttpError } from "./errors";
import { VIDEO_OPTIONS, type VideoOptionId } from "@/lib/video-options";

// Credits: every paid action (AI text, images, voices, video) costs credits. Balances live in Supabase
// with an append-only ledger; the debit is one conditional UPDATE inside fy_charge, so concurrent
// requests cannot overspend. Without Supabase (or for guests) balances are in memory (local dev only).

export const PRICES = {
  script: 2,
  cast: 1,
  environment: 1,
  timeline: 2,
  vision: 2,
  path: 1,
  image: 4,
  /** Nano Banana on Replicate (billed to your Replicate account). */
  imageNanoBanana: 3,
  /** Pollinations: free. */
  imageFree: 0,
  tts: 1,
  /** ElevenLabs */
  audioVoice: 1,
  audioSfx: 2,
  /** Tripo model, and rigging it */
  model3d: 24,
  rig3d: 12,
  /** RunPod: UniMate text-to-motion take, Blender object recipe */
  motionUnimate: 16,
  motionBlender: 4,
  /** per second of generated video, by video option */
  videoPerSecond: Object.fromEntries(Object.entries(VIDEO_OPTIONS).map(([id, o]) => [id, o.creditsPerSecond])) as Record<string, number>,
} as const;

export function videoCost(option: VideoOptionId, seconds: number) {
  return Math.ceil(VIDEO_OPTIONS[option].creditsPerSecond * seconds);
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
