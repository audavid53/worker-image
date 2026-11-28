import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/server/env";
import { createSessionToken, safeNext, SESSION_COOKIE, sessionCookieOptions } from "@/lib/server/session";

// Guest sessions: on in development, off in production unless ALLOW_GUEST=true.
export async function POST(req: NextRequest) {
  if (!env.allowGuest) return NextResponse.json({ error: "Guest access is disabled." }, { status: 403 });
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const token = await createSessionToken({ id: `guest:${crypto.randomUUID()}`, name: "Guest Director", guest: true });
  const res = NextResponse.json({ ok: true, next });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
}
