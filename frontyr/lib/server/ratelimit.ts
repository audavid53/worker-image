import "server-only";
import { env } from "./env";
import { HttpError } from "./errors";
import { rpc, supa } from "./supabase";

// Per-user limits: a burst limit (protects the API from loops/abuse) and a daily cap (a safety net on
// top of credits). With Supabase they are global across serverless instances (fy_rate_limit);
// without it they fall back to per-instance memory, which is fine for local dev only.

const mem = new Map<string, { n: number; reset: number }>();
function memLimit(key: string, max: number, windowMs: number, cost: number) {
  const now = Date.now();
  const cur = mem.get(key);
  if (!cur || cur.reset < now) {
    mem.set(key, { n: cost, reset: now + windowMs });
    return cost <= max;
  }
  cur.n += cost;
  return cur.n <= max;
}

/** A named limit: `limit(userId, "video", 20, 3600)` allows 20 per hour. */
export async function limit(userId: string, scope: string, max: number, seconds: number, cost = 1): Promise<boolean> {
  if (!supa() || userId.startsWith("guest:")) return memLimit(`${scope}:${userId}`, max, seconds * 1000, cost);
  return rpc<boolean>("fy_rate_limit", { p_scope: `${scope}:${userId}`, p_limit: max, p_seconds: seconds, p_cost: cost });
}

export async function rateLimit(userId: string, cost = 1): Promise<void> {
  const [burst, daily] = await Promise.all([limit(userId, "burst", 20, 60), limit(userId, "daily", env.dailyAiLimit, 86_400, cost)]);
  if (!burst) throw new HttpError(429, "Slow down a little. Too many requests this minute.");
  if (!daily) throw new HttpError(429, "You have reached today's AI limit. It resets in 24 hours.");
}
