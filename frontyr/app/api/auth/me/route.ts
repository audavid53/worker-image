import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/session";
import { env, features } from "@/lib/server/env";

export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json(
    { user, features: { ...features, guest: env.allowGuest } },
    { headers: { "cache-control": "private, no-store" } },
  );
}
