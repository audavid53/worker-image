import { errorResponse, json } from "@/lib/server/http";
import { webhook } from "@/lib/server/billing";

// Paystack events. Authorised by the HMAC-SHA512 signature of the raw body, not a session.
export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (raw.length > 1_000_000) return json({ error: "Too large" }, { status: 413 });
    return json(await webhook(raw, req.headers.get("x-paystack-signature")));
  } catch (e) {
    return errorResponse(e);
  }
}
