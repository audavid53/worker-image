"use client";
import { create } from "zustand";

export type Filter = "characters" | "objects" | "sound" | "camera" | "scene";
export type Selection = { kind: "clip"; id: string } | { kind: "subject"; id: string } | null;
export type PathView = "persp" | "top" | "front" | "side";

interface EditorState {
  t: number;
  playing: boolean;
  filters: Record<Filter, boolean>;
  selection: Selection;
  previewMode: "shot" | "edit";
  pathView: PathView;
  drawPath: boolean;
  pxPerSec: number;
  /** True while the previz is captured for a video model: bodies hold poses, held props hide. */
  previzRender: boolean;
  setPrevizRender: (v: boolean) => void;
  setT: (t: number) => void;
  setPlaying: (p: boolean) => void;
  toggleFilter: (f: Filter) => void;
  select: (s: Selection) => void;
  setPreviewMode: (m: "shot" | "edit") => void;
  setPathView: (v: PathView) => void;
  setDrawPath: (v: boolean) => void;
  setPxPerSec: (v: number) => void;
}

export const useEditor = create<EditorState>((set) => ({
  t: 0,
  playing: false,
  filters: { characters: true, objects: true, sound: true, camera: true, scene: true },
  selection: null,
  previewMode: "shot",
  pathView: "persp",
  drawPath: false,
  pxPerSec: 60,
  previzRender: false,
  setPrevizRender: (previzRender) => set({ previzRender }),
  setT: (t) => set({ t: Math.max(0, t) }),
  setPlaying: (playing) => set({ playing }),
  toggleFilter: (f) => set((s) => ({ filters: { ...s.filters, [f]: !s.filters[f] } })),
  select: (selection) => set({ selection, drawPath: false }),
  setPreviewMode: (previewMode) => set({ previewMode }),
  setPathView: (pathView) => set({ pathView }),
  setDrawPath: (drawPath) => set({ drawPath }),
  setPxPerSec: (pxPerSec) => set({ pxPerSec: Math.min(240, Math.max(16, pxPerSec)) }),
}));

// Development only: lets a capture script scrub the timeline (frames for side-by-side checks).
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as { __frontyrEditor?: typeof useEditor }).__frontyrEditor = useEditor;
