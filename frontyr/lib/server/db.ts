import "server-only";
import { dbError, rpc, supa } from "./supabase";

// One row keeps the project document (jsonb) per user, in Supabase Postgres.
// Schema: supabase/migrations/*.sql

export interface ProjectRow {
  id: string;
  title: string;
  updated_at: string;
  data?: unknown;
}

export async function upsertUser(u: { id: string; name: string; email?: string; picture?: string }) {
  const s = supa();
  if (!s) return;
  const { error } = await s.from("users").upsert({ id: u.id, name: u.name, email: u.email ?? null, picture: u.picture ?? null, last_seen_at: new Date().toISOString() });
  dbError(error);
}

export async function listProjects(userId: string): Promise<ProjectRow[]> {
  const s = supa();
  if (!s) return [];
  const { data, error } = await s.from("projects").select("id,title,updated_at").eq("user_id", userId).is("deleted_at", null).order("updated_at", { ascending: false }).limit(100);
  dbError(error);
  return (data ?? []) as ProjectRow[];
}

export async function getProject(userId: string, id: string): Promise<ProjectRow | null> {
  const s = supa();
  if (!s) return null;
  const { data, error } = await s.from("projects").select("id,title,updated_at,data").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle();
  dbError(error);
  return (data as ProjectRow | null) ?? null;
}

/** False when the id already belongs to someone else (the function refuses the overwrite). */
export async function saveProject(userId: string, id: string, title: string, data: unknown): Promise<boolean> {
  if (!supa()) return false;
  return rpc<boolean>("fy_save_project", { p_user: userId, p_id: id, p_title: title, p_data: data });
}

export async function deleteProject(userId: string, id: string) {
  const s = supa();
  if (!s) return;
  const { error } = await s.from("projects").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId);
  dbError(error);
}
