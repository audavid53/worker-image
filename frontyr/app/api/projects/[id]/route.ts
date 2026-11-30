import { errorResponse, HttpError, json, readBody, requireUser } from "@/lib/server/http";
import { deleteProject, getProject, saveProject } from "@/lib/server/db";
import { features } from "@/lib/server/env";
import { ProjectEnvelope } from "@/lib/types";
import { z } from "zod";

type Ctx = { params: Promise<{ id: string }> };
const Body = ProjectEnvelope.passthrough();

async function owner() {
  const user = await requireUser();
  if (user.guest) throw new HttpError(403, "Sign in with Google to sync projects.");
  if (!features.db) throw new HttpError(501, "Cloud sync is not configured (SUPABASE_URL, SUPABASE_SECRET_KEY).");
  return user;
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await owner();
    const { id } = await ctx.params;
    const row = await getProject(user.id, id);
    if (!row) throw new HttpError(404, "Not found");
    return json({ project: row.data }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  try {
    const user = await owner();
    const { id } = await ctx.params;
    const project = await readBody(req, Body as z.ZodType<z.infer<typeof Body>>);
    if (project.id !== id) throw new HttpError(400, "id mismatch");
    const ok = await saveProject(user.id, id, project.title || "Untitled", project);
    if (!ok) throw new HttpError(409, "That project id belongs to someone else.");
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await owner();
    const { id } = await ctx.params;
    await deleteProject(user.id, id);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
