import { test } from "node:test";
import assert from "node:assert/strict";
import { ConfigError, describeEvent, handleStatus, handleWebhook, loadConfig, pickRoutes, sign } from "../lib/router.js";

const SECRET = "sk_test_abc";
const ROUTES = {
  routes: [
    { name: "studio", url: "https://studio.example.com/api/paystack", apps: ["studio"], plans: ["PLN_studio"], hosts: ["studio.example.com"], headers: { "x-vercel-protection-bypass": "byp" } },
    { name: "cc", url: "https://cc.example.com/hook", app: "career-compass", referencePrefixes: ["cc_"] },
    { name: "audit", url: "https://audit.example.com/log", always: true, events: ["subscription.*"] },
  ],
  unmatched: "all",
};
const env = (over = {}) => ({ PAYSTACK_SECRET_KEY: SECRET, WEBHOOK_ROUTES: JSON.stringify(ROUTES), ...over });

function fakeFetch(statusFor = () => 200) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    const s = statusFor(url);
    if (s instanceof Error) throw s;
    return new Response("ok", { status: s });
  };
  return { calls, impl };
}

function paystack(event, { secret = SECRET, headers = {} } = {}) {
  const body = JSON.stringify(event);
  return new Request("https://router.example.com/api/paystack", {
    method: "POST",
    headers: { "content-type": "application/json", "x-paystack-signature": sign(body, secret), ...headers },
    body,
  });
}

const run = async (req, e = env(), fetchSpec) => {
  const f = fakeFetch(fetchSpec);
  const res = await handleWebhook(req, e, { fetchImpl: f.impl, log: () => {} });
  return { res, body: await res.json(), calls: f.calls };
};

test("routes by metadata.app and forwards the exact body and signature", async () => {
  const req = paystack({ event: "charge.success", data: { reference: "x1", metadata: { app: "Studio" } } });
  const sentBody = await req.clone().text();
  const sentSig = req.headers.get("x-paystack-signature");
  const { res, calls } = await run(req);
  assert.equal(res.status, 200);
  assert.deepEqual(calls.map((c) => c.url), ["https://studio.example.com/api/paystack"]);
  const fwd = calls[0].init;
  assert.equal(Buffer.from(fwd.body).toString(), sentBody);
  assert.equal(fwd.headers["x-paystack-signature"], sentSig);
  assert.equal(fwd.headers["x-vercel-protection-bypass"], "byp");
  assert.equal(fwd.redirect, "manual");
});

test("metadata sent as a JSON string, and dashboard custom fields, are understood", () => {
  assert.equal(describeEvent({ data: { metadata: JSON.stringify({ app: "studio" }) } }).app, "studio");
  assert.equal(describeEvent({ data: { metadata: { custom_fields: [{ variable_name: "app", value: "cc" }] } } }).app, "cc");
});

test("routes subscription renewals by plan code, reference prefix and referrer host", async () => {
  const c = loadConfig(env());
  const names = (ev) => pickRoutes(c, describeEvent(ev)).routes.map((r) => r.name);
  assert.deepEqual(names({ event: "charge.success", data: { reference: "r", plan: { plan_code: "PLN_studio" } } }), ["studio"]);
  assert.deepEqual(names({ event: "invoice.update", data: { subscription: { plan: { plan_code: "PLN_studio" } } } }), ["studio"]);
  assert.deepEqual(names({ event: "charge.success", data: { reference: "cc_991" } }), ["cc"]);
  assert.deepEqual(names({ event: "refund.processed", data: { transaction_reference: "cc_7" } }), ["cc"]);
  assert.deepEqual(names({ event: "charge.success", data: { reference: "z", metadata: { referrer: "https://www.studio.example.com/pay" } } }), ["studio"]);
  // "always" routes get their events on top of the matched route.
  assert.deepEqual(names({ event: "subscription.create", data: { plan: { plan_code: "PLN_studio" } } }), ["studio", "audit"]);
});

test("unmatched events: all, none, or a named list", () => {
  const ev = describeEvent({ event: "charge.success", data: { reference: "unknown" } });
  const pick = (unmatched) =>
    pickRoutes(loadConfig(env({ WEBHOOK_ROUTES: JSON.stringify({ ...ROUTES, unmatched }) })), ev).routes.map((r) => r.name);
  assert.deepEqual(pick("all"), ["studio", "cc"]);
  assert.deepEqual(pick("none"), []);
  assert.deepEqual(pick(["cc"]), ["cc"]);
});

test("rejects bad signatures, wrong keys and requests looping back from the router", async () => {
  const ev = { event: "charge.success", data: { metadata: { app: "studio" } } };
  assert.equal((await run(paystack(ev, { secret: "sk_test_other" }))).res.status, 401);
  const noSig = new Request("https://r/api", { method: "POST", body: "{}" });
  assert.equal((await run(noSig)).res.status, 401);
  assert.equal((await run(paystack(ev, { headers: { "x-paystack-router": "1" } }))).res.status, 508);
});

test("accepts either of several secret keys (live and test)", async () => {
  const ev = { event: "charge.success", data: { metadata: { app: "studio" } } };
  const e = env({ PAYSTACK_SECRET_KEY: "sk_live_zzz, sk_test_abc" });
  assert.equal((await run(paystack(ev), e)).res.status, 200);
});

test("a failed or timed-out destination returns 502 so Paystack retries", async () => {
  const ev = { event: "charge.success", data: { reference: "nobody" } }; // fans out to studio + cc
  const { res, body } = await run(paystack(ev), env(), (url) => (url.includes("cc.") ? 500 : 200));
  assert.equal(res.status, 502);
  assert.deepEqual(body.results.map((r) => [r.route, r.ok]), [["studio", true], ["cc", false]]);
  const thrown = await run(paystack(ev), env(), () => new Error("ECONNREFUSED"));
  assert.equal(thrown.res.status, 502);
  const redirect = await run(paystack(ev), env(), () => 308);
  assert.equal(redirect.res.status, 502);
});

test("IP allowlist is optional", async () => {
  const ev = { event: "charge.success", data: { metadata: { app: "studio" } } };
  const e = env({ ENFORCE_PAYSTACK_IPS: "true" });
  assert.equal((await run(paystack(ev, { headers: { "x-real-ip": "1.2.3.4" } }), e)).res.status, 403);
  assert.equal((await run(paystack(ev, { headers: { "x-real-ip": "52.31.139.75" } }), e)).res.status, 200);
});

test("config errors are clear, and the webhook answers 500 so Paystack retries", async () => {
  assert.throws(() => loadConfig({ WEBHOOK_ROUTES: "[]" }), ConfigError);
  assert.throws(() => loadConfig(env({ WEBHOOK_ROUTES: "{" })), /not valid JSON/);
  assert.throws(() => loadConfig(env({ WEBHOOK_ROUTES: JSON.stringify([{ name: "a", url: "http://a.com" }]) })), /https/);
  assert.throws(() => loadConfig(env({ WEBHOOK_ROUTES: JSON.stringify({ routes: [{ name: "a", url: "https://a.com" }], unmatched: ["b"] }) })), /unknown route/);
  const { res } = await run(paystack({ event: "x" }), { PAYSTACK_SECRET_KEY: SECRET });
  assert.equal(res.status, 500);
});

test("GET status shows routes without URLs paths or secrets", async () => {
  const body = await handleStatus(env()).json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.secretKeys, ["test"]);
  assert.equal(body.routes[0].host, "studio.example.com");
  assert.ok(!JSON.stringify(body).includes(SECRET));
  assert.ok(!JSON.stringify(body).includes("/api/paystack"));
  assert.ok(!JSON.stringify(body).includes("byp"));
});

test("without a key, VERIFY_AT_DESTINATION forwards well-formed signatures and lets apps check them", async () => {
  const ev = { event: "charge.success", data: { metadata: { app: "studio" } } };
  const e = env({ PAYSTACK_SECRET_KEY: "", VERIFY_AT_DESTINATION: "true" });
  assert.throws(() => loadConfig(env({ PAYSTACK_SECRET_KEY: "" })), /VERIFY_AT_DESTINATION/);
  const ok = await run(paystack(ev, { secret: "sk_any" }), e);
  assert.equal(ok.res.status, 200);
  assert.equal(ok.calls.length, 1);
  const junk = new Request("https://r/api", { method: "POST", headers: { "x-paystack-signature": "nope" }, body: "{}" });
  assert.equal((await run(junk, e)).res.status, 401);
  // An app that rejects the signature makes the router answer 502; its reply goes to the log only.
  const logs = [];
  const res = await handleWebhook(paystack(ev, { secret: "sk_any" }), e, {
    fetchImpl: async () => new Response('{"error":"Invalid signature"}', { status: 401 }), log: (l) => logs.push(l),
  });
  assert.equal(res.status, 502);
  assert.ok(!JSON.stringify(await res.json()).includes("Invalid signature"));
  assert.ok(logs[0].includes("Invalid signature"));
  assert.equal((await handleStatus(e).json()).signatureCheckedBy, "destination apps only");
});
