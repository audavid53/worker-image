import { NextResponse, type NextRequest } from "next/server";
import { decodeIdToken } from "arctic";
import { googleClient } from "@/lib/server/google";
import { createSessionToken, safeNext, SESSION_COOKIE, sessionCookieOptions } from "@/lib/server/session";
import { upsertUser } from "@/lib/server/db";

// Step 2: Google redirects back here. Verify state, exchange the code (PKCE), read the ID token.
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const savedState = req.cookies.get("g_state")?.value;
  const verifier = req.cookies.get("g_verifier")?.value;
  const next = safeNext(req.cookies.get("g_next")?.value);
  const fail = (reason: string) => NextResponse.redirect(new URL(`/signin?error=${reason}`, req.url));
  if (!code || !state || !savedState || !verifier || state !== savedState) return fail("state_mismatch");

  try {
    const tokens = await googleClient(req.nextUrl.origin).validateAuthorizationCode(code, verifier);
    const claims = decodeIdToken(tokens.idToken()) as { sub: string; name?: string; email?: string; email_verified?: boolean; picture?: string };
    if (!claims.sub) return fail("no_subject");
    const user = { id: `google:${claims.sub}`, name: claims.name ?? claims.email?.split("@")[0] ?? "Director", email: claims.email_verified ? claims.email : undefined, picture: claims.picture };
    await upsertUser(user).catch((e) => console.error("[frontyr] upsertUser", e));
    const res = NextResponse.redirect(new URL(next, req.url));
    res.cookies.set(SESSION_COOKIE, await createSessionToken(user), sessionCookieOptions);
    for (const c of ["g_state", "g_verifier", "g_next"]) res.cookies.delete(c);
    return res;
  } catch (e) {
    console.error("[frontyr] google callback", e);
    return fail("exchange_failed");
  }
}
