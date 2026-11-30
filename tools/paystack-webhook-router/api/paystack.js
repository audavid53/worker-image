// Vercel Function: set this URL as the webhook URL in Paystack (Settings → API Keys & Webhooks).
//   https://<your-router>.vercel.app/api/paystack
import { handleStatus, handleWebhook } from "../lib/router.js";

export function GET() {
  return handleStatus(process.env);
}

export function POST(request) {
  return handleWebhook(request, process.env);
}
