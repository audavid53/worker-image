import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

// Gate the studio: unauthenticated visitors are sent to /signin with a return path.
// API routes check the session themselves (and return 401 JSON instead of redirecting).
const secret = () => {
  const s = process.env.AUTH_SECRET || (process.env.NODE_ENV !== "production" ? "frontyr-dev-only-secret-change-me-0000000000" : "");
  return new TextEncoder().encode(s);
};

export async function proxy(req: NextRequest) {
  const token = req.cookies.get("frontyr_session")?.value;
  if (token) {
    try {
      await jwtVerify(token, secret(), { issuer: "frontyr", algorithms: ["HS256"] });
      return NextResponse.next();
    } catch {
      /* fall through */
    }
  }
  const url = new URL("/signin", req.url);
  url.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/studio/:path*"],
};
