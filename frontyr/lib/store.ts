"use client";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { emptyHistory, record, redo, restore, undo, type History } from "./history";
import { idbStorage } from "./idb";
import type { Project } from "./types";
import { migrateProject } from "./migrate";
import { timelineFromScenes } from "./scene/timeline";
import { useVersions } from "./versions";

interface ProjectsState {
  projects: Record<string, Project>;
  hydrated: boolean;
  /** Undo and redo, per project, for this session only (never stored). */
  history: Record<string, History | undefined>;
  put: (p: Project) => void;
  /**
   * Mutate a deep copy of the project; the copy replaces the original and the change can be undone.
   * `track: false` is for what the user did not edit: moving between stages, and finished jobs landing.
   */
  update: (id: string, fn: (draft: Project) => void, opts?: { track?: boolean }) => void;
  undo: (id: string) => void;
  redo: (id: string) => void;
  /** Go back to a saved version (itself undoable). */
  restoreVersion: (id: string, snapshot: Project) => void;
  remove: (id: string) => void;
}

const stamp = (p: Project): Project => ({ ...p, updatedAt: new Date().toISOString() });

export const useProjects = create<ProjectsState>()(
  persist(
    (set, get) => {
      const step = (id: string, move: typeof undo) => {
        const { projects, history } = get();
        const cur = projects[id];
        const r = cur && move(history[id] ?? emptyHistory(), cur);
        if (r) set({ projects: { ...projects, [id]: stamp(r.project) }, history: { ...history, [id]: r.history } });
      };
      return {
        projects: {},
        hydrated: false,
        history: {},
        // A project arriving whole (new, from the cloud, a refreshed sample) starts a new history.
        put: (p) => set((s) => ({ projects: { ...s.projects, [p.id]: stamp(migrateProject(p)) }, history: { ...s.history, [p.id]: undefined } })),
        update: (id, fn, opts) => {
          const cur = get().projects[id];
          if (!cur) return;
          const draft = structuredClone(cur);
          fn(draft);
          // With AI-built scenes the timeline is worked out from the beats, never edited.
          if (draft.engine === "scenes") draft.timeline = timelineFromScenes(draft);
          set((s) => ({
            projects: { ...s.projects, [id]: stamp(draft) },
            ...(opts?.track === false ? {} : { history: { ...s.history, [id]: record(s.history[id] ?? emptyHistory(), cur, Date.now()) } }),
          }));
        },
        undo: (id) => step(id, undo),
        redo: (id) => step(id, redo),
        restoreVersion: (id, snapshot) => {
          const cur = get().projects[id];
          if (!cur) return;
          const next = restore(migrateProject(structuredClone(snapshot)), cur);
          // at: 0 keeps the restore a step of its own, however quickly an edit follows.
          set((s) => ({ projects: { ...s.projects, [id]: stamp(next) }, history: { ...s.history, [id]: { ...record({ ...(s.history[id] ?? emptyHistory()), at: 0 }, cur, Date.now()), at: 0 } } }));
        },
        remove: (id) => {
          set((s) => {
            const projects = { ...s.projects };
            delete projects[id];
            return { projects, history: { ...s.history, [id]: undefined } };
          });
          void useVersions.getState().clear(id);
        },
      };
    },
    {
      name: "frontyr-projects",
      // v2: keyed camera and the short motion list. v3: project version 2 (lib/migrate.ts).
      version: 3,
      migrate: (state) => {
        const s = state as { projects?: Record<string, Project> };
        // One damaged project must not stop the others from opening (and then being saved over).
        for (const p of Object.values(s.projects ?? {})) {
          try {
            migrateProject(p);
          } catch (e) {
            console.error("Could not upgrade project", p?.id, e);
          }
        }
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

/** Before an AI change replaces the user's work: keep a version of it as it is now. */
export function saveVersion(projectId: string, label: string) {
  const p = useProjects.getState().projects[projectId];
  return p ? useVersions.getState().save(p, label) : Promise.resolve();
}
