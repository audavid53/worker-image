import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { classifyProbe, renderDashboard, resetProbeCache } from "../lib/dashboard.js";

const env = {
  VERIFY_AT_DESTINATION: "true",
  WEBHOOK_ROUTES: JSON.stringify({
    routes: [
      { name: "frontyr", url: "https://frontyr.example.com/api/billing/webhook", apps: ["frontyr"] },
      { name: "dev <app>", url: "https://dev.example.com/hook", apps: ["dev"], plans: ["PLN_x"], referencePrefixes: ["dv_"] },
    ],
    unmatched: ["frontyr"],
  }),
};
beforeEach(resetProbeCache);

const page = async (e, fetchImpl) => (await renderDashboard(e, { origin: "https://router.example.com", fetchImpl })).text();

test("probe results map to plain-language states", () => {
  assert.equal(classifyProbe(405).state, "ok");
  assert.equal(classifyProbe(401, "application/json", '{"error":"Invalid signature"}').state, "ok");
  assert.equal(classifyProbe(401, "text/html", "<title>Vercel Authentication</title>").label, "Blocked by Vercel login");
  assert.equal(classifyProbe(308).state, "warn");
  assert.equal(classifyProbe(404).state, "bad");
  assert.equal(classifyProbe(502).state, "warn");
});

test("shows the webhook URL, each project's state and rules, escaped", async () => {
  const calls = [];
  const html = await page(env, async (url, init) => {
    calls.push([url, init.method]);
    if (url.includes("dev.")) throw new Error("ECONNREFUSED");
    return new Response("", { status: 405 });
  });
  assert.deepEqual(calls.map((c) => c[1]), ["GET", "GET"]);
  assert.match(html, /https:\/\/router\.example\.com\/api\/paystack/);
  assert.match(html, /A project can&#39;t be reached/);
  assert.match(html, /Reachable/);
  assert.match(html, /Unreachable/);
  assert.match(html, /dev &lt;app&gt;/);
  assert.ok(!html.includes("dev <app>"));
  assert.match(html, /<i>plan<\/i> PLN_x/i);
  assert.match(html, /<i>reference<\/i> dv_…/);
  assert.match(html, /Sent to frontyr/);
  assert.ok(!html.includes("/api/billing/webhook"), "destination paths stay private");
});

test("probes are cached briefly", async () => {
  let n = 0;
  const f = async () => (n++, new Response("", { status: 405 }));
  await page(env, f);
  await page(env, f);
  assert.equal(n, 2); // two routes, probed once
});

test("a config error is shown instead of projects", async () => {
  const html = await page({ WEBHOOK_ROUTES: "{" }, async () => { throw new Error("should not probe"); });
  assert.match(html, /Not configured/);
  assert.match(html, /Configuration error/);
});
