import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireUser } from "@/lib/server/http";
import { features } from "@/lib/server/env";
import { ownPath, signedUrl } from "@/lib/server/storage";

// Private media: only the owner gets a 15-minute signed link to their own file.
export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    const user = await requireUser();
    if (!features.storage) throw new HttpError(404, "Not found");
    const { path } = await ctx.params;
    const url = await signedUrl(ownPath(`/media/${path.join("/")}`, user.id), 900);
    return NextResponse.redirect(url, { status: 302, headers: { "cache-control": "private, max-age=600" } });
  } catch (e) {
    return errorResponse(e);
  }
}
