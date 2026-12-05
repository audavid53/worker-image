"use client";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { idbStorage } from "./idb";
import type { Project } from "./types";
import { migrateProject } from "./migrate";

interface ProjectsState {
  projects: Record<string, Project>;
  hydrated: boolean;
  put: (p: Project) => void;
  /** Mutate a deep copy of the project; the copy replaces the original. */
  update: (id: string, fn: (draft: Project) => void) => void;
  remove: (id: string) => void;
}

export const useProjects = create<ProjectsState>()(
  persist(
    (set, get) => ({
      projects: {},
      hydrated: false,
      put: (p) => set((s) => ({ projects: { ...s.projects, [p.id]: { ...migrateProject(p), updatedAt: new Date().toISOString() } } })),
      update: (id, fn) => {
        const cur = get().projects[id];
        if (!cur) return;
        const draft = structuredClone(cur);
        fn(draft);
        draft.updatedAt = new Date().toISOString();
        set((s) => ({ projects: { ...s.projects, [id]: draft } }));
      },
      remove: (id) =>
        set((s) => {
          const next = { ...s.projects };
          delete next[id];
          return { projects: next };
        }),
    }),
    {
      name: "frontyr-projects",
      // v2: keyed camera and the short motion list (lib/migrate.ts).
      version: 2,
      migrate: (state) => {
        const s = state as { projects?: Record<string, Project> };
        for (const p of Object.values(s.projects ?? {})) migrateProject(p);
        return s as { projects: Record<string, Project> };
      },
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ projects: s.projects }),
      onRehydrateStorage: () => () => useProjects.setState({ hydrated: true }),
    },
  ),
);

export function useProject(id: string) {
  return useProjects((s) => s.projects[id]);
}
