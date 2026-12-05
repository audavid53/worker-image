"use client";
// Cloud sync (only when Supabase is configured and the user signed in with Google).
// Local IndexedDB is the source of truth while editing; changes are pushed with a debounce.
import { api } from "./api";
import { isSample } from "./sample-registry";
import { useProjects } from "./store";
import type { Project } from "./types";

export async function pullRemoteProjects() {
  const { projects: remote, sync } = await api<{ sync: boolean; projects: { id: string; updated_at: string }[] }>("/api/projects");
  if (!sync) return;
  const local = useProjects.getState().projects;
  for (const r of remote) {
    const l = local[r.id];
    if (!l || new Date(r.updated_at) > new Date(l.updatedAt)) {
      const { project } = await api<{ project: Project }>(`/api/projects/${r.id}`);
      useProjects.getState().put(project);
    }
  }
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
export function schedulePush(p: Project, delay = 2500) {
  if (isSample(p.id)) return;
  clearTimeout(timers.get(p.id));
  timers.set(
    p.id,
    setTimeout(() => {
      // Large inline media stays local; the server stores the document only.
      const slim = JSON.parse(JSON.stringify(p, (_k, v) => (typeof v === "string" && v.startsWith("data:") && v.length > 50_000 ? undefined : v)));
      api(`/api/projects/${p.id}`, slim, "PUT").catch(() => {});
    }, delay),
  );
}
