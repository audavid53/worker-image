// The status page, served at the router's root (see vercel.json).
import { renderDashboard } from "../lib/dashboard.js";

export function GET(request) {
  return renderDashboard(process.env, { origin: new URL(request.url).origin });
}
