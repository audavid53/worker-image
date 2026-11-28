import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { env, features } from "./env";
import { HttpError } from "./errors";

// Two limits per user: a burst limit (protects the API from loops/abuse) and a daily request cap
// (a safety net on top of credits). Upstash Redis makes them global across serverless instances;
// without it we fall back to per-instance memory, which is fine for local dev only.

let burst: Ratelimit | null = null;
let daily: Ratelimit | null = null;
if (features.redis) {
  const redis = new Redis({ url: env.upstashUrl, token: env.upstashToken });
  burst = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(20, "1 m"), prefix: "frontyr:burst", analytics: false });
  daily = new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(env.dailyAiLimit, "1 d"), prefix: "frontyr:daily", analytics: false });
}

const mem = new Map<string, { n: number; reset: number }>();
function memLimit(key: string, max: number, windowMs: number, cost: number) {
  const now = Date.now();
  const cur = mem.get(key);
  if (!cur || cur.reset < now) {
    mem.set(key, { n: cost, reset: now + windowMs });
    return true;
  }
  cur.n += cost;
  return cur.n <= max;
}

export async function rateLimit(userId: string, cost = 1): Promise<void> {
  if (burst && daily) {
    const [b, d] = await Promise.all([burst.limit(userId), daily.limit(userId, { rate: cost })]);
    if (!b.success) throw new HttpError(429, "Slow down a little — too many requests this minute.");
    if (!d.success) throw new HttpError(429, "You have reached today's AI limit. It resets in 24 hours.");
    return;
  }
  if (!memLimit(`b:${userId}`, 20, 60_000, 1)) throw new HttpError(429, "Slow down a little — too many requests this minute.");
  if (!memLimit(`d:${userId}`, env.dailyAiLimit, 86_400_000, cost)) throw new HttpError(429, "You have reached today's AI limit.");
}
