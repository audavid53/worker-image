import "server-only";
import { neon } from "@neondatabase/serverless";
import { env, features } from "./env";

// One table keeps the project document (jsonb) per user. Neon's HTTP driver suits serverless:
// no connection pool to exhaust when 1,000 users hit Vercel functions at once.
// Schema: db/schema.sql

type Sql = ReturnType<typeof neon>;
let sql: Sql | null = null;
export function db(): Sql | null {
  if (!features.db) return null;
  if (!sql) sql = neon(env.databaseUrl);
  return sql;
}

export interface ProjectRow {
  id: string;
  title: string;
  updated_at: string;
  data?: unknown;
}

export async function upsertUser(u: { id: string; name: string; email?: string; picture?: string }) {
  const s = db();
  if (!s) return;
  await s`insert into users (id, name, email, picture) values (${u.id}, ${u.name}, ${u.email ?? null}, ${u.picture ?? null})
          on conflict (id) do update set name = excluded.name, email = excluded.email, picture = excluded.picture, last_seen_at = now()`;
}

export async function listProjects(userId: string): Promise<ProjectRow[]> {
  const s = db();
  if (!s) return [];
  return (await s`select id, title, updated_at from projects where user_id = ${userId} and deleted_at is null order by updated_at desc limit 100`) as ProjectRow[];
}

export async function getProject(userId: string, id: string): Promise<ProjectRow | null> {
  const s = db();
  if (!s) return null;
  const rows = (await s`select id, title, updated_at, data from projects where id = ${id} and user_id = ${userId} and deleted_at is null`) as ProjectRow[];
  return rows[0] ?? null;
}

export async function saveProject(userId: string, id: string, title: string, data: unknown): Promise<boolean> {
  const s = db();
  if (!s) return false;
  // The WHERE on the conflict branch stops one user overwriting another user's project id.
  const rows = await s`insert into projects (id, user_id, title, data) values (${id}, ${userId}, ${title}, ${JSON.stringify(data)}::jsonb)
          on conflict (id) do update set title = excluded.title, data = excluded.data, updated_at = now()
          where projects.user_id = ${userId}
          returning id`;
  return (rows as unknown[]).length > 0;
}

export async function deleteProject(userId: string, id: string) {
  const s = db();
  if (!s) return;
  await s`update projects set deleted_at = now() where id = ${id} and user_id = ${userId}`;
}
