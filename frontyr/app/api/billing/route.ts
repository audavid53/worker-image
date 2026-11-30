import { z } from "zod";
import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { billingState, checkout, verifyReturn } from "@/lib/server/billing";
import { limit } from "@/lib/server/ratelimit";

export async function GET() {
  try {
    const user = await requireUser();
    return json(await billingState(user.id), { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("checkout"), pack: z.string().regex(/^[a-z0-9-]{1,40}$/) }),
  z.object({ action: z.literal("custom"), naira: z.number().int().min(1).max(10_000_000) }),
  z.object({ action: z.literal("verify"), reference: z.string().max(64) }),
]);

// checkout → Paystack's hosted page; verify → after Paystack redirects back to /studio?reference=…
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (user.guest) throw new HttpError(403, "Sign in to buy credits.");
    const b = await readBody(req, Body);
    if (b.action === "checkout" || b.action === "custom") {
      if (!(await limit(user.id, "checkout", 10, 600))) throw new HttpError(429, "Too many checkouts. Try again shortly.");
      return json(await checkout(user.id, user.email, b.action === "custom" ? { naira: b.naira } : { pack: b.pack }));
    }
    return json(await verifyReturn(user.id, b.reference));
  } catch (e) {
    return errorResponse(e);
  }
}
