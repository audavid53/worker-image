import { errorResponse, json, requireUser } from "@/lib/server/http";
import { listProjects } from "@/lib/server/db";
import { features } from "@/lib/server/env";

export async function GET() {
  try {
    const user = await requireUser();
    return json({ sync: features.db && !user.guest, projects: user.guest ? [] : await listProjects(user.id) }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
