// Status page for the router: is it configured, which projects does it feed, can it reach them.
//
// Reachability is a plain GET to each destination's webhook URL (no body, no signature), which a
// webhook endpoint answers with 405/401/400 without doing anything. Results are cached briefly so a
// page left open, or many visitors, don't turn into a stream of requests to the apps.

import { loadConfig } from "./router.js";

const PROBE_TTL_MS = 20_000;
const PROBE_TIMEOUT_MS = 5_000;
let probeCache = { key: "", at: 0, results: null };

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** What a GET to the webhook URL tells us about whether Paystack's POSTs will get through. */
export function classifyProbe(status, contentType = "", body = "") {
  if (status >= 300 && status < 400)
    return { state: "warn", label: "Redirects", hint: "Use the final URL: a redirect drops the webhook body." };
  if ((status === 401 || status === 403) && /html/i.test(contentType) && /vercel/i.test(body))
    return { state: "bad", label: "Blocked by Vercel login", hint: "Use the project's production domain, or add a protection-bypass header to this route." };
  if (status === 404) return { state: "bad", label: "Not found", hint: "The webhook path is wrong." };
  if (status >= 500) return { state: "warn", label: `Server error ${status}`, hint: "The app is up but failing." };
  return { state: "ok", label: "Reachable", hint: "" };
}

async function probe(route, fetchImpl) {
  const started = Date.now();
  try {
    const res = await fetchImpl(route.url, {
      method: "GET",
      headers: { ...route.headers, "x-paystack-router": "probe" },
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    const body = (await res.text().catch(() => "")).slice(0, 4000);
    return { status: res.status, ms: Date.now() - started, ...classifyProbe(res.status, res.headers.get("content-type") ?? "", body) };
  } catch (e) {
    const timedOut = e?.name === "TimeoutError";
    return { status: 0, ms: Date.now() - started, state: "bad", label: timedOut ? "Timed out" : "Unreachable", hint: timedOut ? `No answer in ${PROBE_TIMEOUT_MS / 1000}s.` : String(e?.message ?? e) };
  }
}

export async function probeRoutes(routes, { fetchImpl = fetch, now = Date.now() } = {}) {
  const key = routes.map((r) => r.url).join("|");
  if (probeCache.results && probeCache.key === key && now - probeCache.at < PROBE_TTL_MS) return probeCache.results;
  const results = await Promise.all(routes.map((r) => probe(r, fetchImpl)));
  probeCache = { key, at: now, results };
  return results;
}

export function resetProbeCache() {
  probeCache = { key: "", at: 0, results: null };
}

function rules(route, config) {
  const chips = [];
  for (const a of route.apps) chips.push(["metadata.app", a]);
  for (const p of route.plans) chips.push(["plan", p]);
  for (const p of route.referencePrefixes) chips.push(["reference", `${p}…`]);
  for (const h of route.hosts) chips.push(["paid on", h]);
  const unmatched = config.unmatched === "all" || (Array.isArray(config.unmatched) && config.unmatched.includes(route.name));
  if (route.always) chips.push(["receives", "every event"]);
  else if (unmatched) chips.push(["receives", "unclaimed events"]);
  if (route.events.length) chips.push(["only", route.events.join(", ")]);
  return chips;
}

const CSS = `
:root{--bg:#f6f7f9;--card:#fff;--ink:#14171c;--muted:#5d6672;--line:#e3e6ea;--chip:#f0f2f5;
--ok:#12805c;--ok-bg:#e3f5ee;--warn:#9a5b00;--warn-bg:#fdf1dc;--bad:#b42318;--bad-bg:#fde8e6;--accent:#0b5fff}
@media (prefers-color-scheme:dark){:root{--bg:#0e1116;--card:#161a21;--ink:#e8ebef;--muted:#9aa3ae;--line:#262c35;--chip:#1e242d;
--ok:#4cc79a;--ok-bg:#12302a;--warn:#f0b85a;--warn-bg:#342813;--bad:#ff8a80;--bad-bg:#3a1a18;--accent:#6ea0ff}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:880px;margin:0 auto;padding:32px 16px 48px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:24px}
h1{font-size:22px;margin:0;letter-spacing:-.01em}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:32px 0 12px;font-weight:600}
.sub{color:var(--muted);font-size:14px;margin:2px 0 0}
.pill{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;font-weight:600;font-size:14px}
.pill::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.ok{color:var(--ok);background:var(--ok-bg)}.warn{color:var(--warn);background:var(--warn-bg)}.bad{color:var(--bad);background:var(--bad-bg)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 20px}
.url{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.url code{flex:1 1 280px;font:14px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--chip);padding:10px 12px;border-radius:8px;overflow-wrap:anywhere}
button{font:inherit;font-weight:600;font-size:14px;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:9px 14px;border-radius:8px;cursor:pointer}
button:hover{border-color:var(--accent)}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
.fact b{display:block;font-size:13px;color:var(--muted);font-weight:500}
.fact span{font-weight:600}
.routes{display:grid;gap:12px}
.route{display:grid;grid-template-columns:1fr auto;gap:8px 16px;align-items:start}
.route h3{margin:0;font-size:17px}
.host{color:var(--muted);font-size:14px;overflow-wrap:anywhere}
.chips{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px}
.chip{background:var(--chip);border-radius:6px;padding:3px 8px;font-size:13px}
.chip i{font-style:normal;color:var(--muted)}
.hint{grid-column:1/-1;font-size:14px;color:var(--muted);margin:0}
.meta{color:var(--muted);font-size:13px;text-align:right;white-space:nowrap}
.note{color:var(--muted);font-size:14px}
a{color:var(--accent)}
footer{margin-top:32px;color:var(--muted);font-size:13px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
@media (max-width:520px){.route{grid-template-columns:1fr}.meta{text-align:left}}
`;

// Outside <main>, so swapping <main> on refresh never re-runs it. Copy uses event delegation.
const SCRIPT = `
document.addEventListener("click",async(e)=>{const b=e.target.closest("#copy");if(!b)return;
try{await navigator.clipboard.writeText(b.dataset.url);b.textContent="Copied";setTimeout(()=>b.textContent="Copy",1500)}catch{}});
setInterval(async()=>{try{const r=await fetch(location.href,{cache:"no-store"});
const m=new DOMParser().parseFromString(await r.text(),"text/html").querySelector("main");
if(m)document.querySelector("main").replaceWith(m)}catch{}},30000);
`;

/** Renders the whole page. `origin` is the router's own origin, for the webhook URL to copy. */
export async function renderDashboard(env, { origin, fetchImpl = fetch, now = new Date() } = {}) {
  let config, error;
  try {
    config = loadConfig(env);
  } catch (e) {
    error = e.message;
  }
  const webhookUrl = `${origin}/api/paystack`;
  const probes = config ? await probeRoutes(config.routes, { fetchImpl, now: now.getTime() }) : [];
  const worst = error ? "bad" : probes.some((p) => p.state === "bad") ? "bad" : probes.some((p) => p.state === "warn") ? "warn" : "ok";
  const headline = error ? "Not configured" : worst === "ok" ? "All projects reachable" : worst === "warn" ? "Needs attention" : "A project can't be reached";
  const logsUrl = env.DASHBOARD_LOGS_URL;

  const facts = config
    ? [
        ["Signature check", config.verifyAtDestination ? "By each project" : "Router and each project"],
        ["Paystack keys", config.secrets.length ? config.secrets.map((s) => (s.startsWith("sk_test_") ? "Test" : s.startsWith("sk_live_") ? "Live" : "Custom")).join(" + ") : "Not stored here"],
        ["Unclaimed events", config.unmatched === "all" ? "Sent to every project" : config.unmatched === "none" ? "Dropped" : `Sent to ${config.unmatched.join(", ")}`],
        ["Projects", String(config.routes.length)],
      ]
    : [];

  const routeCards = config
    ? config.routes
        .map((r, i) => {
          const p = probes[i];
          const host = new URL(r.url).host;
          return `<article class="card route">
  <div><h3>${esc(r.name)}</h3><div class="host">${esc(host)}</div></div>
  <div class="meta"><span class="pill ${p.state}">${esc(p.label)}</span><div>${p.status ? `HTTP ${p.status} · ` : ""}${p.ms} ms</div></div>
  ${p.hint ? `<p class="hint">${esc(p.hint)}</p>` : ""}
  <div class="chips">${rules(r, config).map(([k, v]) => `<span class="chip"><i>${esc(k)}</i> ${esc(v)}</span>`).join("")}</div>
</article>`;
        })
        .join("\n")
    : "";

  const body = `<main>
<header>
  <div><h1>Aesyr Paystack Router</h1><p class="sub">One Paystack webhook, forwarded to each connected project.</p></div>
  <span class="pill ${worst}">${esc(headline)}</span>
</header>
${error ? `<section class="card"><b>Configuration error:</b> ${esc(error)}<p class="note">Fix the environment variables on the Vercel project and redeploy. Until then the router answers Paystack with an error, so Paystack keeps the events and retries.</p></section>` : ""}
<h2>Webhook URL for Paystack</h2>
<section class="card">
  <div class="url"><code>${esc(webhookUrl)}</code><button id="copy" data-url="${esc(webhookUrl)}">Copy</button></div>
  <p class="note">Paste it in Paystack → Settings → API Keys &amp; Webhooks, for live and test mode.</p>
</section>
${config ? `<h2>Router</h2><section class="card facts">${facts.map(([k, v]) => `<div class="fact"><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join("")}</section>` : ""}
${config ? `<h2>Connected projects</h2><section class="routes">${routeCards}</section>` : ""}
<p class="note">Each event goes to the project whose rules match it; events no project claims follow the “Unclaimed events” setting. ${logsUrl ? `Every delivery is logged in <a href="${esc(logsUrl)}" target="_blank" rel="noopener">Vercel logs</a>.` : "Every delivery is logged in the project's Vercel logs."}</p>
<footer><span>Checked ${esc(now.toUTCString())}</span><span>Refreshes every 30 s</span></footer>
</main>`;

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Paystack Router</title><meta name="robots" content="noindex"><style>${CSS}</style></head><body>${body}<script>${SCRIPT}</script></body></html>`;
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
