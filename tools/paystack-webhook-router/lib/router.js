// Paystack webhook router.
//
// Paystack sends every event for an account (per mode) to one URL. This module receives that one
// webhook, checks Paystack's signature, works out which app(s) the event belongs to, and forwards
// the exact same bytes with the exact same `x-paystack-signature` header. The apps' own webhook
// handlers therefore keep verifying the signature with the same secret key; nothing in them changes.
//
// No dependencies: Node 18+ (crypto, fetch, AbortSignal.timeout).

import { createHmac, timingSafeEqual } from "node:crypto";

// Paystack's published webhook source IPs. Checked only when ENFORCE_PAYSTACK_IPS=true.
export const PAYSTACK_IPS = ["52.31.139.75", "52.49.173.169", "52.214.14.220"];

// Set on every forwarded request. If one ever comes back in, a route points at the router itself.
const LOOP_HEADER = "x-paystack-router";

// ---------- config ----------

export class ConfigError extends Error {}

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]).map((x) => String(x).trim()).filter(Boolean);
const lower = (xs) => xs.map((x) => x.toLowerCase());

/**
 * Reads the router config from environment variables.
 *  PAYSTACK_SECRET_KEY   sk_live_… (comma-separate several, e.g. live and test, to accept either)
 *  VERIFY_AT_DESTINATION "true" to run without PAYSTACK_SECRET_KEY: the router then forwards events
 *                        unverified and relies on each app checking the signature (they must).
 *  WEBHOOK_ROUTES        JSON, see routes.example.json
 *  FORWARD_TIMEOUT_MS    per-destination timeout, default 8000
 *  ENFORCE_PAYSTACK_IPS  "true" to also reject requests that don't come from Paystack's IPs
 */
export function loadConfig(env) {
  const secrets = list((env.PAYSTACK_SECRET_KEY ?? "").split(","));
  const verifyAtDestination = String(env.VERIFY_AT_DESTINATION ?? "").toLowerCase() === "true";
  if (!secrets.length && !verifyAtDestination)
    throw new ConfigError("PAYSTACK_SECRET_KEY is not set (or set VERIFY_AT_DESTINATION=true)");

  let raw;
  try {
    raw = JSON.parse(env.WEBHOOK_ROUTES ?? "");
  } catch {
    throw new ConfigError("WEBHOOK_ROUTES is missing or is not valid JSON");
  }
  const rawRoutes = Array.isArray(raw) ? raw : raw?.routes;
  if (!Array.isArray(rawRoutes) || !rawRoutes.length) throw new ConfigError("WEBHOOK_ROUTES has no routes");

  const names = new Set();
  const routes = rawRoutes.map((r, i) => {
    const name = String(r?.name ?? "").trim();
    if (!name) throw new ConfigError(`route ${i + 1} has no name`);
    if (names.has(name)) throw new ConfigError(`route name "${name}" is used twice`);
    names.add(name);
    let url;
    try {
      url = new URL(r.url);
    } catch {
      throw new ConfigError(`route "${name}" has an invalid url`);
    }
    const local = ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !(local && url.protocol === "http:"))
      throw new ConfigError(`route "${name}" must use https`);
    const headers = r.headers ?? {};
    if (typeof headers !== "object" || Array.isArray(headers)) throw new ConfigError(`route "${name}" headers must be an object`);
    return {
      name,
      url: url.toString(),
      apps: lower(list(r.apps ?? r.app)),
      plans: list(r.plans ?? r.plan),
      referencePrefixes: list(r.referencePrefixes ?? r.referencePrefix),
      hosts: lower(list(r.hosts ?? r.host)),
      events: list(r.events),
      always: r.always === true,
      headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, String(v)])),
    };
  });

  // What to do with an event no route claims: "all" (default), "none", or a list of route names.
  let unmatched = Array.isArray(raw) ? "all" : (raw.unmatched ?? "all");
  if (Array.isArray(unmatched)) {
    for (const n of unmatched) if (!names.has(n)) throw new ConfigError(`unmatched names unknown route "${n}"`);
  } else if (unmatched !== "all" && unmatched !== "none") {
    throw new ConfigError(`unmatched must be "all", "none" or a list of route names`);
  }

  const timeoutMs = Number(env.FORWARD_TIMEOUT_MS ?? 8000);
  return {
    secrets,
    verifyAtDestination: !secrets.length,
    routes,
    unmatched,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 8000,
    enforceIps: String(env.ENFORCE_PAYSTACK_IPS ?? "").toLowerCase() === "true",
  };
}

// ---------- signature ----------

/** Paystack signs the raw request body with HMAC-SHA512 using the account's secret key. */
export function verifySignature(rawBody, signature, secrets) {
  if (typeof signature !== "string" || !signature) return false;
  const given = Buffer.from(signature.trim().toLowerCase());
  return secrets.some((secret) => {
    const expected = Buffer.from(createHmac("sha512", secret).update(rawBody).digest("hex"));
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}

export function sign(rawBody, secret) {
  return createHmac("sha512", secret).update(rawBody).digest("hex");
}

// ---------- reading an event ----------

function asObject(v) {
  if (v && typeof v === "object" && !Array.isArray(v)) return v;
  if (typeof v === "string" && v.trim().startsWith("{")) {
    try {
      return asObject(JSON.parse(v));
    } catch {}
  }
  return {};
}

function hostOf(v) {
  if (typeof v !== "string" || !v) return "";
  try {
    return new URL(v).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Pulls out the facts routes can match on. Paystack's payloads differ by event, so look in several places. */
export function describeEvent(event) {
  const d = asObject(event?.data);
  const md = asObject(d.metadata);
  // Paystack's dashboard "custom fields" arrive as metadata.custom_fields: [{variable_name, value}].
  const field = (name) =>
    Array.isArray(md.custom_fields) ? md.custom_fields.find((f) => f?.variable_name === name)?.value : undefined;
  const plan = asObject(d.plan).plan_code ?? (typeof d.plan === "string" ? d.plan : undefined) ?? d.plan_code ??
    asObject(asObject(d.subscription).plan).plan_code;
  const reference = d.reference ?? d.transaction_reference ?? asObject(d.transaction).reference ?? "";
  return {
    event: String(event?.event ?? ""),
    app: String(md.app ?? field("app") ?? "").trim().toLowerCase(),
    plan: String(plan ?? "").toLowerCase(),
    reference: String(reference),
    host: hostOf(md.referrer),
  };
}

// ---------- choosing destinations ----------

/** "subscription.*" matches "subscription.create"; "*" matches everything. */
function eventMatches(pattern, event) {
  if (pattern === "*" || pattern === event) return true;
  return pattern.endsWith(".*") && event.startsWith(pattern.slice(0, -1));
}

function claims(route, f) {
  return (
    (f.app && route.apps.includes(f.app)) ||
    (f.plan && route.plans.some((p) => p.toLowerCase() === f.plan)) ||
    (f.reference && route.referencePrefixes.some((p) => f.reference.startsWith(p))) ||
    (f.host && route.hosts.some((h) => f.host === h || f.host.endsWith("." + h)))
  );
}

/** Returns {routes, reason}: the routes this event goes to and why. */
export function pickRoutes(config, facts) {
  const wants = (r) => !r.events.length || r.events.some((p) => eventMatches(p, facts.event));
  const eligible = config.routes.filter(wants);
  const always = eligible.filter((r) => r.always);
  let chosen = eligible.filter((r) => !r.always && claims(r, facts));
  let reason = "matched";
  if (!chosen.length) {
    reason = `unmatched:${Array.isArray(config.unmatched) ? "list" : config.unmatched}`;
    if (config.unmatched === "all") chosen = eligible.filter((r) => !r.always);
    else if (Array.isArray(config.unmatched)) chosen = eligible.filter((r) => config.unmatched.includes(r.name));
  }
  const routes = [...chosen, ...always.filter((r) => !chosen.includes(r))];
  return { routes, reason };
}

// ---------- forwarding ----------

export async function forward(route, rawBody, signature, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const started = Date.now();
  try {
    const res = await fetchImpl(route.url, {
      method: "POST",
      headers: {
        ...route.headers,
        "content-type": "application/json",
        "x-paystack-signature": signature,
        [LOOP_HEADER]: "1",
      },
      body: rawBody,
      // A redirect would turn the POST into a GET and lose the body, so treat it as a failure to fix the URL.
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const ok = res.status >= 200 && res.status < 300;
    const text = await res.text().catch(() => "");
    return {
      route: route.name, ok, status: res.status, ms: Date.now() - started,
      ...(!ok && { reply: text.replace(/\s+/g, " ").slice(0, 160) }),
    };
  } catch (e) {
    const error = e?.name === "TimeoutError" ? `timed out after ${timeoutMs}ms` : String(e?.message ?? e);
    return { route: route.name, ok: false, error, ms: Date.now() - started };
  }
}

// ---------- HTTP handlers (Web Request → Response) ----------

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function clientIp(request) {
  return (request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
}

export async function handleWebhook(request, env, { fetchImpl = fetch, log = console.log } = {}) {
  if (request.headers.get(LOOP_HEADER)) return json(508, { error: "a route points back at the router" });

  let config;
  try {
    config = loadConfig(env);
  } catch (e) {
    // 500 makes Paystack retry later, so events aren't lost while the config is being fixed.
    log(JSON.stringify({ level: "error", msg: "config error", error: e.message }));
    return json(500, { error: "router is not configured" });
  }

  if (config.enforceIps && !PAYSTACK_IPS.includes(clientIp(request))) return json(403, { error: "forbidden" });

  const rawBody = Buffer.from(await request.arrayBuffer());
  const signature = request.headers.get("x-paystack-signature") ?? "";
  if (config.verifyAtDestination) {
    // No key here: only check the shape; every app still verifies the HMAC itself.
    if (!/^[a-f0-9]{128}$/i.test(signature)) return json(401, { error: "invalid signature" });
  } else if (!verifySignature(rawBody, signature, config.secrets)) {
    return json(401, { error: "invalid signature" });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return json(400, { error: "body is not JSON" });
  }

  const facts = describeEvent(event);
  const { routes, reason } = pickRoutes(config, facts);
  const results = await Promise.all(
    routes.map((r) => forward(r, rawBody, signature, { fetchImpl, timeoutMs: config.timeoutMs })),
  );
  const ok = results.every((r) => r.ok);
  log(JSON.stringify({ level: ok ? "info" : "warn", msg: "routed", ...facts, reason, results }));
  // The reply snippets stay in the logs; the caller only learns route names and statuses.
  const summary = results.map(({ reply, ...r }) => r);

  // Any failed destination → non-2xx, so Paystack retries the delivery (to every matched app again;
  // webhook handlers must be idempotent on the reference anyway, as Paystack's docs require).
  return json(ok ? 200 : 502, { ok, event: facts.event, reason, results: summary });
}

/** GET: a health check that shows whether the config loads, without exposing URLs or secrets. */
export function handleStatus(env) {
  try {
    const c = loadConfig(env);
    return json(200, {
      ok: true,
      signatureCheckedBy: c.verifyAtDestination ? "destination apps only" : "router and destination apps",
      secretKeys: c.secrets.map((s) => (s.startsWith("sk_test_") ? "test" : s.startsWith("sk_live_") ? "live" : "unknown")),
      unmatched: c.unmatched,
      routes: c.routes.map((r) => ({
        name: r.name,
        host: new URL(r.url).host,
        apps: r.apps,
        plans: r.plans,
        referencePrefixes: r.referencePrefixes,
        hosts: r.hosts,
        events: r.events,
        always: r.always,
      })),
    });
  } catch (e) {
    return json(500, { ok: false, error: e.message });
  }
}
