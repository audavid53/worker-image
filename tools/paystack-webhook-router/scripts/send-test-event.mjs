// Sends a signed, fake Paystack event to the router so you can see where it goes.
//
//   PAYSTACK_SECRET_KEY=sk_test_… node scripts/send-test-event.mjs <router-url> [--app studio] [--plan PLN_x]
//                                   [--reference studio_123] [--referrer https://studio.example.com/billing]
//                                   [--event charge.success]
//
// Use your TEST secret key: the signature is real, so destinations will accept the event as genuine.
// The reference is fake, so a well-behaved app will fail to verify the transaction and grant nothing.
import { sign } from "../lib/router.js";

const [url, ...rest] = process.argv.slice(2);
const opt = (name) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
const secret = (process.env.PAYSTACK_SECRET_KEY ?? "").split(",")[0].trim();
if (!url || !secret) {
  console.error("usage: PAYSTACK_SECRET_KEY=sk_test_… node scripts/send-test-event.mjs <router-url> [--app name] …");
  process.exit(1);
}
if (secret.startsWith("sk_live_")) console.warn("warning: signing with a LIVE key; prefer your test key.");

const event = {
  event: opt("event") ?? "charge.success",
  data: {
    id: 0,
    status: "success",
    reference: opt("reference") ?? `router_test_${Date.now()}`,
    amount: 100,
    currency: "NGN",
    customer: { email: "router-test@example.com" },
    metadata: { ...(opt("app") && { app: opt("app") }), ...(opt("referrer") && { referrer: opt("referrer") }), router_test: true },
    ...(opt("plan") && { plan: { plan_code: opt("plan") } }),
  },
};
const body = JSON.stringify(event);
const res = await fetch(url, {
  method: "POST",
  headers: { "content-type": "application/json", "x-paystack-signature": sign(body, secret) },
  body,
});
console.log(res.status, await res.text());
