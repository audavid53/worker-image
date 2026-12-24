// Builds and plays whole scene projects in tests, through the same runtime the sealed frame uses.
import { beforeAll } from "vitest";
import { draftBreakdown } from "@/lib/directed";
import { labShortProject, offlineDraft } from "@/lib/samples";
import { nightCourierProject } from "@/lib/sample-courier";
import { draftScene, draftSet } from "@/lib/scene/draft";
import { measureScene, seenOf } from "@/lib/scene/measure";
import { basisFor, specFor } from "@/lib/scene/spec";
import { timelineFromScenes } from "@/lib/scene/timeline";
import type { DirectedBeat, Project } from "@/lib/types";
import type { SceneReport, SceneSpec } from "@/lib/scene/protocol";

export const SAMPLE_PROJECTS = [labShortProject(), nightCourierProject()];

export let play: (s: SceneSpec) => SceneReport;
beforeAll(async () => {
  // The runtime expects a worker. Measuring needs no drawing, so it runs here unchanged.
  (globalThis as { self?: unknown }).self ??= {};
  const w = await import("@/scene-runtime/worker");
  play = (s) => w.report(w.build(s));
});

export const names = (p: Project) => Object.fromEntries(p.characters.map((c) => [c.id, c.name]));
export function measure(p: Project, b: DirectedBeat) {
  const r = play(specFor(p, b));
  b.measured = measureScene(b, r, names(p)).clips;
  b.seen = seenOf(r);
  b.scene!.end = r.end;
  b.scene!.controls = r.controls;
}
export function built(p: Project): Project {
  p.engine = "scenes";
  p.directed = draftBreakdown(p, p.script.map((s) => s.id));
  for (const e of p.environments) e.setCode = draftSet(e);
  for (const b of p.directed) {
    const basis = basisFor(p, b);
    b.scene = { code: draftScene(b, basis.cast.filter((c) => b.who.includes(c.id))), by: "draft", built: b.seconds, ...basis, controls: [], cues: {}, review: [], versions: [] };
    measure(p, b);
  }
  p.timeline = timelineFromScenes(p);
  return p;
}
export const story = () => built(offlineDraft("A shy robot janitor finds a lost puppy", "story", "9:16"));

