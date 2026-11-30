import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSessionToken, safeNext, SESSION_COOKIE, sessionCookieOptions } from "@/lib/server/session";
import { createEmailUser, findEmailUser } from "@/lib/server/db";
import { supa } from "@/lib/server/supabase";
import { DUMMY_HASH, hashPassword, verifyPassword } from "@/lib/server/password";
import { limit } from "@/lib/server/ratelimit";
import { errorResponse, HttpError } from "@/lib/server/http";

// Email + password accounts, alongside Google. Accounts live in public.users (password_hash).
const Body = z.object({
  mode: z.enum(["signup", "signin"]),
  name: z.string().trim().max(60).optional(),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8, "Use at least 8 characters.").max(200),
  next: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  try {
    if (!supa()) throw new HttpError(503, "Email accounts need the database (Supabase) to be configured.");
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
    if (!(await limit(`ip:${ip}`, "auth-email", 10, 600))) throw new HttpError(429, "Too many attempts. Try again in a few minutes.");
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Check your email and password.");
    const { mode, email, password } = parsed.data;
    const next = safeNext(parsed.data.next);

    let user: { id: string; name: string; email: string };
    if (mode === "signup") {
      if (await findEmailUser(email)) throw new HttpError(409, "An account with that email already exists. Sign in instead.");
      const name = parsed.data.name || email.split("@")[0];
      user = { id: `email:${crypto.randomUUID()}`, name, email };
      await createEmailUser({ ...user, passwordHash: await hashPassword(password) });
    } else {
      const found = await findEmailUser(email);
      const ok = await verifyPassword(password, found?.password_hash ?? DUMMY_HASH);
      if (!found || !ok) throw new HttpError(401, "That email and password don't match.");
      user = { id: found.id, name: found.name, email: found.email };
    }

    const res = NextResponse.json({ ok: true, next });
    res.cookies.set(SESSION_COOKIE, await createSessionToken(user), sessionCookieOptions);
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
