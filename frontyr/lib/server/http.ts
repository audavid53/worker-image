import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { getSessionUser, type SessionUser } from "./session";
import { rateLimit } from "./ratelimit";
import { charge, refund } from "./credits";
import { features } from "./env";

import { HttpError } from "./errors";
export { HttpError };

export const json = (data: unknown, init?: ResponseInit) => NextResponse.json(data, init);

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Please sign in.");
  return user;
}

const MAX_BODY = 6 * 1024 * 1024; // 6 MB (images for vision checks are downscaled client-side)

export async function readBody<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) throw new HttpError(413, "Request too large.");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HttpError(413, "Request too large.");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON.");
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new HttpError(400, `Invalid request: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`);
  return parsed.data;
}

/**
 * Wrap an AI route: auth, burst rate limit, credits (charged up front, refunded if the call fails)
 * and uniform errors. Offline mode (no OpenAI key) never charges.
 */
export function aiRoute<T>(
  schema: z.ZodType<T>,
  handler: (body: T, user: SessionUser, req: Request) => Promise<Response | unknown>,
  opts: { credits?: number | ((body: T) => number); reason?: string } = {},
) {
  return async (req: Request) => {
    let charged: { user: SessionUser; amount: number } | null = null;
    try {
      const user = await requireUser();
      await rateLimit(user.id, 1);
      const body = await readBody(req, schema);
      // A function decides per request (e.g. which image provider); a number applies only with OpenAI on.
      const amount = typeof opts.credits === "function" ? opts.credits(body) : features.ai ? (opts.credits ?? 0) : 0;
      if (amount > 0) {
        await charge(user.id, amount, opts.reason ?? new URL(req.url).pathname);
        charged = { user, amount };
      }
      const out = await handler(body, user, req);
      return out instanceof Response ? out : json(out);
    } catch (err) {
      if (charged) await refund(charged.user.id, charged.amount, "refund: failed request").catch(() => {});
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof HttpError) return json({ error: err.message }, { status: err.status });
  console.error("[frontyr] unhandled", err);
  const message = err instanceof Error && /^OpenAI:|declined/i.test(err.message) ? err.message : "Something went wrong. Please try again.";
  return json({ error: message }, { status: 500 });
}
