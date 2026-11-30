import { NextResponse, type NextRequest } from "next/server";
import { generateCodeVerifier, generateState } from "arctic";
import { features } from "@/lib/server/env";
import { googleClient } from "@/lib/server/google";
import { safeNext } from "@/lib/server/session";

// Step 1 of Google sign-in: redirect to Google with state + PKCE verifier stored in short-lived cookies.
export async function GET(req: NextRequest) {
  if (!features.google) return NextResponse.redirect(new URL("/signin?error=google_not_configured", req.url));
  const state = generateState();
  const verifier = generateCodeVerifier();
  const url = googleClient(req.nextUrl.origin).createAuthorizationURL(state, verifier, ["openid", "profile", "email"]);
  url.searchParams.set("prompt", "select_account");
  const res = NextResponse.redirect(url);
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 600 };
  res.cookies.set("g_state", state, opts);
  res.cookies.set("g_verifier", verifier, opts);
  res.cookies.set("g_next", safeNext(req.nextUrl.searchParams.get("next")), opts);
  return res;
}
