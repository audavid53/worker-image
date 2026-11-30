# Paystack webhook router

Paystack allows **one webhook URL per account** (one for test mode, one for live). This small Vercel project is that one URL. For each event it:

1. checks Paystack's `x-paystack-signature` (HMAC-SHA512 of the body with your secret key),
2. works out which app the event belongs to,
3. forwards the **exact same body and signature** to that app's existing webhook endpoint.

Because the bytes and signature are unchanged, each app's webhook handler keeps verifying with the same secret key. You don't change any webhook code.

```
Paystack ──► router.vercel.app/api/paystack ──┬─► studio.vercel.app/api/paystack/webhook
            (verify signature, pick route)    ├─► other-app.vercel.app/api/webhooks/paystack
                                              └─► …
```

It has no dependencies and no database.

## Live setup

- Vercel project `paystack-router`, deployed from this folder (not Git-connected, so redeploy after changes).
- **Status page:** `https://aesyr-paystack-router.vercel.app`: health, the webhook URL to copy, each connected project with a live reachability check and the rules that send it events. It refreshes every 30 s.

  ![Status page](docs/status-page.png)

- **Paystack webhook URL:** `https://aesyr-paystack-router.vercel.app/api/paystack`
- Routes: `frontyr` → `https://frontyr-beta.vercel.app/api/billing/webhook`.
- Runs with `VERIFY_AT_DESTINATION=true` (frontyr's key is a write-only Vercel secret). To verify at the router too, add `PAYSTACK_SECRET_KEY` to the project and redeploy.

## How an event is matched to an app

A route claims an event when **any** of its rules match:

| Rule | Matches | Use it for |
|---|---|---|
| `apps` | `data.metadata.app` (or a dashboard custom field named `app`) | One-off payments: credit packs, pay-as-you-go top-ups |
| `plans` | the plan code (`data.plan.plan_code`, or `data.subscription.plan` on invoices) | Subscriptions and their **renewals**. Renewal charges don't carry your original metadata, so add every plan code. |
| `referencePrefixes` | `data.reference` (or `transaction_reference` on refunds) starts with the prefix | Apps that already prefix their references |
| `hosts` | the host in `data.metadata.referrer`, which Paystack Inline/Popup fills in with the paying page's URL | Routing with no code changes at all |

Optional route settings:
- `events`: only these events, e.g. `["charge.success", "subscription.*"]`
- `always: true`: also receive every event, on top of the matched app (e.g. an audit log)
- `headers`: extra headers to send, e.g. a Vercel Deployment Protection bypass

**Events no route claims** follow `unmatched`:
- `"all"` (default): sent to every route. This is safe because each app ignores references it doesn't know, and nothing gets lost.
- `"none"`: dropped.
- `["studio"]`: sent to the named routes.

### Tag your payments (recommended)

When an app starts a transaction, add its name to the metadata:

```js
// POST https://api.paystack.co/transaction/initialize
{
  email, amount, reference: `studio_${id}`,
  metadata: { app: "studio", user_id, credits: 500 }   // ← app tag
}
```

Subscriptions: list each plan code under `plans`, so renewals, `invoice.*` and `subscription.*` events reach the right app.

## Deploy (about 5 minutes)

1. **Vercel → Add New → Project** and import this repo. Set **Root Directory** to `tools/paystack-webhook-router`. Leave Framework as "Other" and keep the build settings empty.
2. **Settings → Environment Variables** (Production):
   - `PAYSTACK_SECRET_KEY`: the key your apps already use. To accept both modes, give both, comma-separated: `sk_live_…,sk_test_…`.
   - `WEBHOOK_ROUTES`: your routes as one-line JSON (copy and edit `routes.example.json`). Use each app's **production** URL and its existing webhook path.
   - Optional: `FORWARD_TIMEOUT_MS` (default 8000), `ENFORCE_PAYSTACK_IPS=true` (also rejects requests not from Paystack's IPs) and `DASHBOARD_LOGS_URL` (the "Vercel logs" link on the status page).
3. Deploy, then open `https://<router>.vercel.app/api/paystack`. The GET shows the routes it loaded, or the config error.
4. **Paystack → Settings → API Keys & Webhooks**: set the Webhook URL (test, live, or both) to `https://<router>.vercel.app/api/paystack`.
5. Test it with your **test** key:
   ```bash
   PAYSTACK_SECRET_KEY=sk_test_xxx node scripts/send-test-event.mjs https://<router>.vercel.app/api/paystack --app studio
   ```
   The reply lists every app it forwarded to with that app's HTTP status. **Vercel → router project → Logs** shows one line per event.

Every time you change `WEBHOOK_ROUTES`, redeploy, because env vars only apply to new deployments.

## Failures and retries

- If every destination returns 2xx, the router answers Paystack with 200.
- If any destination fails, times out or **redirects**, the router answers 502, so Paystack retries. A redirect would drop the POST body, so fix the URL instead: use the exact final URL, with or without `www` and the trailing slash as the app expects.
- A retry goes to every matched app again. Your handlers must be idempotent: before granting credits, check whether that `reference` was already processed. Paystack can send duplicates anyway.
- If the config is broken, the router answers 500, so Paystack keeps retrying until you fix it and redeploy.
- **Vercel Deployment Protection**: if an app's URL returns 401 to the router, the protection is on. Use the production domain, or add `"headers": {"x-vercel-protection-bypass": "<secret>"}` to that route.

## Develop

```bash
npm test
```
