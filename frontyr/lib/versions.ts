"use client";
// Saved versions of a project, kept on this device next to it. One is saved before every AI change,
// so an AI rewrite can always be taken back, even after a reload (undo only lasts for the session).
import { create } from "zustand";
import { idbStorage } from "./idb";
import type { Project } from "./types";
import { uid } from "./utils";

export interface Version {
  id: string;
  label: string;
  at: string;
  project: Project;
}

export const VERSION_LIMIT = 12;
const key = (projectId: string) => `frontyr-versions:${projectId}`;

export const addVersion = (list: Version[], v: Version) => [v, ...list].slice(0, VERSION_LIMIT);

interface VersionsState {
  byProject: Record<string, Version[] | undefined>;
  load: (projectId: string) => Promise<Version[]>;
  save: (project: Project, label: string) => Promise<void>;
  clear: (projectId: string) => Promise<void>;
}

// One write at a time, so two saves in a row cannot drop each other.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(fn: () => Promise<T>): Promise<T> => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

async function read(projectId: string): Promise<Version[]> {
  try {
    return JSON.parse((await idbStorage.getItem(key(projectId))) ?? "[]") as Version[];
  } catch {
    return [];
  }
}

export const useVersions = create<VersionsState>((set) => {
  const show = (projectId: string, list: Version[]) => set((s) => ({ byProject: { ...s.byProject, [projectId]: list } }));
  return {
    byProject: {},
    load: (projectId) =>
      inTurn(async () => {
        const list = await read(projectId);
        show(projectId, list);
        return list;
      }),
    save: (project, label) =>
      inTurn(async () => {
        const list = addVersion(await read(project.id), { id: uid("v"), label, at: new Date().toISOString(), project });
        await idbStorage.setItem(key(project.id), JSON.stringify(list));
        show(project.id, list);
      }),
    clear: (projectId) =>
      inTurn(async () => {
        await idbStorage.removeItem(key(projectId));
        show(projectId, []);
      }),
  };
});
