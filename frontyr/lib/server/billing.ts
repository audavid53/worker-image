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

// Pricing: one credit is worth US$0.04 of provider cost (lib/video-options.ts, PRICES). At about
// ₦1,450 to the dollar that is ~₦58 of cost, so a credit sells for NAIRA_PER_CREDIT (default ₦90):
// it covers Paystack's fee, exchange-rate swings, failed-job refunds and the free sign-up credits.
export const NAIRA_PER_CREDIT = Math.max(1, Number(process.env.NAIRA_PER_CREDIT ?? 90));
export const MIN_TOPUP_NAIRA = 500;
export const MAX_TOPUP_NAIRA = 1_000_000;

export interface TopUp { id: string; credits: number; amount: number; label: string; badge?: string }
/** Credits for a naira amount (custom top-ups round down to whole credits). */
export const creditsFor = (naira: number) => Math.floor(naira / NAIRA_PER_CREDIT);
const pack = (id: string, credits: number, discount: number, label: string, badge?: string): TopUp => ({ id, credits, amount: Math.round(credits * NAIRA_PER_CREDIT * (1 - discount)) * 100, label, ...(badge ? { badge } : {}) });
export const TOPUPS: TopUp[] = [
  pack("c60", 60, 0, "Starter"),
  pack("c200", 200, 0.05, "Director", "Popular"),
  pack("c600", 600, 0.1, "Studio", "Best value"),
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
  const custom = { nairaPerCredit: NAIRA_PER_CREDIT, min: MIN_TOPUP_NAIRA, max: MAX_TOPUP_NAIRA };
  if (!features.billing) return { configured: false, currency: "NGN", topups: TOPUPS, custom, payments: [] };
  const { data, error } = await must().from("payments").select("reference,item,amount,credits,status,created_at,paid_at").eq("user_id", userId).eq("status", "paid").order("created_at", { ascending: false }).limit(20);
  dbError(error);
  return { configured: true, currency: "NGN", topups: TOPUPS, custom, payments: data ?? [] };
}

/** A pack by id, or a custom amount in naira (₦500 and up). The server always sets the price. */
export async function checkout(userId: string, email: string | undefined, choice: { pack: string } | { naira: number }) {
  if (!features.billing) throw new HttpError(503, "Payments are not configured yet.");
  if (!email) throw new HttpError(400, "Your account has no email for the receipt.");
  let pack: TopUp | undefined;
  if ("naira" in choice) {
    const naira = Math.round(choice.naira);
    if (!Number.isFinite(naira) || naira < MIN_TOPUP_NAIRA) throw new HttpError(400, `The smallest top-up is ₦${MIN_TOPUP_NAIRA.toLocaleString("en-NG")}.`);
    if (naira > MAX_TOPUP_NAIRA) throw new HttpError(400, `The largest top-up is ₦${MAX_TOPUP_NAIRA.toLocaleString("en-NG")}.`);
    pack = { id: "custom", credits: creditsFor(naira), amount: naira * 100, label: "Custom" };
  } else pack = TOPUPS.find((t) => t.id === choice.pack);
  if (!pack) throw new HttpError(404, "That pack is no longer offered.");
  if (pack.credits < 1) throw new HttpError(400, "That amount buys no credits.");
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
