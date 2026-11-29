import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env, features } from "./env";
import { HttpError } from "./errors";
import { dbError, must, rpc } from "./supabase";

// Credit top-ups through Paystack (NGN), ported from Aesyr Studio (server/billing.ts).
// The server prices the pack (the client only names it), records a pending payment under a fresh
// reference and returns Paystack's hosted checkout URL, so no card data touches this app. Credits are
// granted once per reference by fy_fulfil_payment, from whichever arrives first: the signed webhook
// (charge.success) or the return page's verify call. Amounts are in kobo.

export interface TopUp { id: string; credits: number; amount: number; label: string; badge?: string }
export const TOPUPS: TopUp[] = [
  { id: "c100", credits: 100, amount: 550_000, label: "Starter" },
  { id: "c250", credits: 250, amount: 1_250_000, label: "Director", badge: "Popular" },
  { id: "c600", credits: 600, amount: 2_990_000, label: "Studio", badge: "Best value" },
];

interface PaystackTx { status: string; reference: string; amount: number; currency: string }

async function paystack<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!env.paystackSecret) throw new HttpError(503, "Payments are not configured yet.");
  const res = await fetch(`https://api.paystack.co${path}`, {
    ...init,
    signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${env.paystackSecret}`, "content-type": "application/json", ...init.headers },
  });
  const body = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
  if (res.status === 401) throw new HttpError(503, "Paystack rejected the server's secret key.");
  if (!res.ok || body.status === false) throw new HttpError(res.status >= 500 ? 502 : 400, `Paystack: ${(body.message || `HTTP ${res.status}`).slice(0, 200)}`);
  return body.data as T;
}

export async function billingState(userId: string) {
  if (!features.billing) return { configured: false, currency: "NGN", topups: TOPUPS, payments: [] };
  const { data, error } = await must().from("payments").select("reference,item,amount,credits,status,created_at,paid_at").eq("user_id", userId).eq("status", "paid").order("created_at", { ascending: false }).limit(20);
  dbError(error);
  return { configured: true, currency: "NGN", topups: TOPUPS, payments: data ?? [] };
}

export async function checkout(userId: string, email: string | undefined, packId: string) {
  if (!features.billing) throw new HttpError(503, "Payments are not configured yet.");
  if (!email) throw new HttpError(400, "Your Google account has no verified email for the receipt.");
  const pack = TOPUPS.find((t) => t.id === packId);
  if (!pack) throw new HttpError(404, "That pack is no longer offered.");
  const reference = `fy_${crypto.randomUUID().replace(/-/g, "")}`;
  const { error } = await must().from("payments").insert({ reference, user_id: userId, item: pack.id, amount: pack.amount, credits: pack.credits });
  dbError(error);
  const init = await paystack<{ authorization_url: string }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({ email, amount: pack.amount, currency: "NGN", reference, callback_url: `${env.appUrl}/studio?payment=return`, metadata: JSON.stringify({ user: userId, item: pack.id, credits: pack.credits }) }),
  });
  return { url: init.authorization_url, reference };
}

async function fulfil(tx: PaystackTx) {
  if (tx.status !== "success") return { status: tx.status };
  if (tx.currency !== "NGN") return { status: "unsupported-currency" };
  const r = await rpc<{ fresh: boolean; credits: number }>("fy_fulfil_payment", { p_reference: tx.reference, p_amount: tx.amount });
  return { status: "paid", fresh: r.fresh, credits: r.credits };
}

/** The return page: confirm with Paystack, then grant (idempotent with the webhook). */
export async function verifyReturn(userId: string, reference: string) {
  if (!/^fy_[a-f0-9]{32}$/.test(reference)) throw new HttpError(400, "Invalid payment reference.");
  const { data, error } = await must().from("payments").select("user_id,status").eq("reference", reference).maybeSingle();
  dbError(error);
  if (!data || data.user_id !== userId) throw new HttpError(404, "Payment not found.");
  if (data.status === "paid") return { status: "paid", fresh: false };
  const result = await fulfil(await paystack<PaystackTx>(`/transaction/verify/${encodeURIComponent(reference)}`));
  if (["failed", "abandoned", "reversed"].includes(result.status)) await must().from("payments").update({ status: "failed" }).eq("reference", reference).eq("status", "pending");
  return result;
}

/** Paystack signs each webhook body with HMAC-SHA512 of the secret key (x-paystack-signature). */
export function validSignature(raw: string, signature: string | null) {
  if (!env.paystackSecret || !signature || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", env.paystackSecret).update(raw).digest("hex");
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature.toLowerCase()));
}

export async function webhook(raw: string, signature: string | null) {
  if (!validSignature(raw, signature)) throw new HttpError(401, "Invalid signature");
  const event = JSON.parse(raw) as { event?: string; data?: { reference?: string } };
  if (event.event !== "charge.success") return { handled: "ignored" };
  const reference = String(event.data?.reference ?? "");
  if (!/^fy_[a-f0-9]{32}$/.test(reference)) return { handled: "ignored" };
  // Never trust the event body for the amount: re-read the transaction from Paystack.
  return { handled: (await fulfil(await paystack<PaystackTx>(`/transaction/verify/${encodeURIComponent(reference)}`))).status };
}
