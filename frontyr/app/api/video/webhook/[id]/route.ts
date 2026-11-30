import { errorResponse, json } from "@/lib/server/http";
import { videoWebhook } from "@/lib/server/video";

export const maxDuration = 120;

// Provider completion callback. Authorised by a per-job HMAC ticket in the URL, not a session;
// the body is never trusted (status is re-read from the provider).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const ticket = new URL(req.url).searchParams.get("ticket") ?? "";
    const text = await req.text();
    if (text.length > 256_000) return json({ error: "Too large" }, { status: 413 });
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return json(await videoWebhook(id, ticket, body));
  } catch (e) {
    return errorResponse(e);
  }
}
