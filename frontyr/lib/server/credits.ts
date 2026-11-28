import "server-only";
import { db } from "./db";
import { env } from "./env";
import { HttpError } from "./errors";

// Credits: every paid action (AI text, images, voices, video) costs credits. Balances live in Postgres
// with an append-only ledger, so the system works the same whether one or ten thousand people are
// generating at once (the debit is a single conditional UPDATE — no read-modify-write race).
// Without DATABASE_URL, balances are kept in memory (local development only).

export const PRICES = {
  script: 2,
  cast: 1,
  environment: 1,
  timeline: 2,
  vision: 2,
  path: 1,
  image: 4,
  tts: 1,
  /** per second of generated video */
  videoPerSecond: { seedance: 4, minimax: 5 } as Record<string, number>,
} as const;

export function videoCost(model: string, seconds: number) {
  return Math.ceil((PRICES.videoPerSecond[model] ?? 5) * seconds);
}

const mem = new Map<string, number>();

export async function getBalance(userId: string): Promise<number> {
  const s = db();
  if (!s || userId.startsWith("guest:")) {
    if (!mem.has(userId)) mem.set(userId, env.devCredits);
    return mem.get(userId)!;
  }
  const rows = (await s`insert into credits (user_id, balance) values (${userId}, ${env.signupCredits})
                         on conflict (user_id) do update set user_id = excluded.user_id
                         returning balance`) as { balance: number }[];
  return rows[0]?.balance ?? 0;
}

export async function charge(userId: string, amount: number, reason: string, ref?: string): Promise<number> {
  if (amount <= 0) return getBalance(userId);
  const s = db();
  if (!s || userId.startsWith("guest:")) {
    const bal = await getBalance(userId);
    if (bal < amount) throw new HttpError(402, `Not enough credits — this needs ${amount}, you have ${bal}.`);
    mem.set(userId, bal - amount);
    return bal - amount;
  }
  await getBalance(userId); // make sure the row exists (grants signup credits once)
  const rows = (await s`update credits set balance = balance - ${amount}, updated_at = now()
                         where user_id = ${userId} and balance >= ${amount} returning balance`) as { balance: number }[];
  if (!rows.length) throw new HttpError(402, `Not enough credits — this needs ${amount}.`);
  await s`insert into credit_ledger (user_id, delta, reason, ref) values (${userId}, ${-amount}, ${reason}, ${ref ?? null})`;
  return rows[0].balance;
}

export async function refund(userId: string, amount: number, reason: string, ref?: string) {
  if (amount <= 0) return;
  const s = db();
  if (!s || userId.startsWith("guest:")) {
    mem.set(userId, (await getBalance(userId)) + amount);
    return;
  }
  await s`update credits set balance = balance + ${amount}, updated_at = now() where user_id = ${userId}`;
  await s`insert into credit_ledger (user_id, delta, reason, ref) values (${userId}, ${amount}, ${reason}, ${ref ?? null})`;
}
