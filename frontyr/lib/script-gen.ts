"use client";
import { api } from "@/lib/api";
import type { Project } from "@/lib/types";

export type ScriptDraft = Pick<Project, "title" | "story" | "outline" | "script" | "characters" | "environments"> & { style?: Project["style"] };

/** Length of the current script in seconds (0 when empty). */
export const scriptSeconds = (p: Project) => Math.max(0, ...p.script.flatMap((b) => b.scenes.flatMap((s) => s.blocks.map((x) => x.end))));

/** The target length: what was picked at creation, else what the script runs to, clamped to what the API accepts. */
export const targetSeconds = (p: Project) => Math.max(15, Math.min(180, Math.round(p.seconds ?? scriptSeconds(p)) || 30));

/** Ask the server for a fresh visual script from the project's idea and settings. */
export function requestScript(p: Pick<Project, "idea" | "type" | "aspect">, seconds: number, notes?: string) {
  return api<{ offline: boolean; data: ScriptDraft }>("/api/ai/script", {
    idea: p.idea,
    type: p.type === "skit" ? "skit" : "story",
    aspect: p.aspect,
    seconds,
    ...(notes ? { notes: notes.slice(0, 2000) } : {}),
  });
}

/** Swap a new script into a project. Later stages were built on the old one, so they start over. */
export function applyScript(d: Project, data: ScriptDraft) {
  Object.assign(d, data);
  d.timeline = { duration: 0, beats: [], tracks: [], clips: [] };
  d.approved = {};
  d.phase = "script";
}
