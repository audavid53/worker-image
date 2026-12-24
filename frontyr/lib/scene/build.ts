"use client";
// Builds a beat's scene: write, run, measure, look, fix, up to three rounds, and keep the best attempt.
// The model only ever returns text; every attempt runs in the sealed frame (host.ts).
import { plansCut } from "./words";
import { create } from "zustand";
import { api } from "../api";
import { fingerprint } from "../directed";
import { saveVersion, useProjects } from "../store";
import type { BeatScene, DirectedBeat, Environment, Project, SceneReview, SceneVersion } from "../types";
import { uid } from "../utils";
import { beatBrief, planWords, setBrief } from "./brief";
import { draftScene, draftSet } from "./draft";
import { reportScene, sheetScene } from "./host";
import { measureScene, reportWords, seenOf, type Measured } from "./measure";
import type { SceneReport } from "./protocol";
import { shortest } from "./ops";
import { basisFor, setCodeFor, specFor, specKey } from "./spec";

/** The reviewer always finds something; a third round cost as much as the first two and rarely changed the staging. */
export const MAX_ROUNDS = 2;
const MAX_VERSIONS = 8;

/** What is being built now, shown on the beat. One build at a time. */
export const useBuild = create<{ projectId: string | null; beatId: string | null; step: string; at: number; of: number; stop: boolean }>(() => ({ projectId: null, beatId: null, step: "", at: 0, of: 0, stop: false }));
const say = (step: string) => useBuild.setState({ step });
class Stopped extends Error {}
const checkStop = () => {
  if (useBuild.getState().stop) throw new Stopped("Stopped.");
};

const project = (id: string) => {
  const p = useProjects.getState().projects[id];
  if (!p) throw new Error("Project not found.");
  return p;
};
const beatOf = (p: Project, id: string) => {
  const b = p.directed?.find((x) => x.id === id);
  if (!b) throw new Error("That beat no longer exists.");
  return b;
};
export const namesOf = (p: Project) => Object.fromEntries(p.characters.map((c) => [c.id, c.name]));

/** Pictures the model can open: the user's uploads. Placeholders and samples are left out. */
const sendable = (u?: string) => !!u && (u.startsWith("/media/") || (/^data:image\/(png|jpeg|webp);base64,/.test(u) && u.length < 1_000_000));
function worldPictures(p: Project, b: DirectedBeat): string[] {
  const env = p.environments.find((e) => e.id === b.environmentId);
  return [env?.imageUrl ?? env?.refUrl, ...b.who.map((id) => p.characters.find((c) => c.id === id)).map((c) => c?.imageUrl ?? c?.refUrl)].filter(sendable).slice(0, 4) as string[];
}

/** The parts of a place's card that its set is built from. */
const placeKey = (e: Environment) => fingerprint([e.description, e.layout, e.landmarks, e.timeOfDay, e.lighting, e.imageUrl ?? e.refUrl]);

/** Write the place's shared set the first time a scene needs it, or again when asked. */
export async function ensureSet(projectId: string, environmentId: string, rebuild = false): Promise<void> {
  const p = project(projectId);
  const env = p.environments.find((e) => e.id === environmentId);
  if (!env || (env.setCode && env.setFrom === placeKey(env) && !rebuild)) return;
  say(`Building ${env.name}`);
  const brief = setBrief(p, env);
  const pictures = [env.imageUrl ?? env.refUrl].filter(sendable) as string[];
  let code = "";
  let problem = "";
  for (let i = 0; i < 2 && !code; i++) {
    checkStop();
    const r = await api<{ offline: boolean; code?: string }>("/api/ai/scene", { mode: "set", brief, pictures, ...(problem ? { code: problem.split("\u0000")[1], problem: problem.split("\u0000")[0] } : {}) });
    if (r.offline || !r.code) break;
    const spec = { ...EMPTY, world: r.code };
    try {
      await reportScene(specKey(spec), spec);
      code = r.code;
    } catch (e) {
      problem = `${e instanceof Error ? e.message : e}\u0000${r.code}`;
    }
  }
  code ||= draftSet(env);
  useProjects.getState().update(
    projectId,
    (d) => {
      const e = d.environments.find((x) => x.id === environmentId);
      if (!e) return;
      // Beats already built here keep the set they were built on.
      const inUse = new Set((d.directed ?? []).filter((b) => b.environmentId === e.id).flatMap((b) => [b.scene?.world, ...(b.scene?.versions ?? []).map((v) => v.world)]));
      if (e.setCode) e.oldSets = { ...e.oldSets, [fingerprint(e.setCode)]: e.setCode };
      if (e.oldSets) e.oldSets = Object.fromEntries(Object.entries(e.oldSets).filter(([k]) => inUse.has(k)));
      e.setCode = code;
      e.setFrom = placeKey(env);
    },
    { track: false },
  );
}
const EMPTY = { code: "return { subjects: {}, update() {} };", world: "", seconds: 1, built: 1, aspect: 1, seed: 1, cast: [], need: [], lines: [], cues: {}, values: {} };

interface Attempt {
  code: string;
  report: SceneReport;
  measured: Measured;
  review: SceneReview;
  score: number;
}

const asVersion = (b: DirectedBeat, label: string): SceneVersion => ({ id: uid("sv"), label, at: new Date().toISOString(), code: b.scene!.code, built: b.scene!.built, seconds: b.seconds, controls: b.scene!.controls, cues: b.scene!.cues, by: b.scene!.by, world: b.scene!.world, start: b.scene!.start, cast: b.scene!.cast, window: b.scene!.window, oneTake: b.scene!.oneTake });
/** Put the scene the beat has now on its list of earlier attempts. */
export const keepVersion = (b: DirectedBeat, label: string): SceneVersion[] => (b.scene ? [asVersion(b, label), ...b.scene.versions].slice(0, MAX_VERSIONS) : []);

/**
 * Build or change one beat. `change` is the user's instruction; without it the beat is written from its
 * plan. A locked beat is refused. Nothing is saved until an attempt has run and been measured.
 */
async function buildOne(projectId: string, beatId: string, change?: string): Promise<{ offline: boolean; missed: number }> {
  const first = beatOf(project(projectId), beatId);
  if (first.status === "approved") throw new Error("This beat is approved. Unlock it to change it.");
  await ensureSet(projectId, first.environmentId);
  const p = project(projectId);
  const b = beatOf(p, beatId);
  const names = namesOf(p);
  const oneTake = plansCut(b.camera.move) ? undefined : (true as const);
  const basis = { ...basisFor(p, b), oneTake };
  const set = setCodeFor(p, b);
  const brief = beatBrief(p, b);
  const pictures = worldPictures(p, b);
  const reviews: SceneReview[] = [];
  let best: Attempt | undefined;
  let code = change ? b.scene?.code : undefined;
  let ask = change ? `The director asks: ${change}` : undefined;
  let offline = false;
  let trouble = "";
  let repairs = 0;

  // Stopped after an attempt that runs: a new beat keeps it. A change is dropped, so the beat stays as it was.
  const halt = () => {
    if (!best || change) checkStop();
    return useBuild.getState().stop;
  };

  // A fault you can measure (a camera that jumps, a body in a wall) earns one more try; a matter of taste does not.
  for (let round = 1; round <= MAX_ROUNDS + (best?.measured.problems.length ? 1 : 0); ) {
    if (halt()) break;
    say(round === 1 ? (change ? "Changing the scene" : "Writing the scene") : `Fixing, round ${round} of ${Math.max(round, MAX_ROUNDS)}`);
    const w = await api<{ offline: boolean; code?: string }>("/api/ai/scene", { mode: "write", brief, set, pictures, ...(code ? { code, change: ask } : {}) }).catch((e: unknown) => {
      // A later round failing must not lose a scene that already runs.
      if (best) return { offline: false, code: undefined };
      throw e;
    });
    offline = w.offline;
    if (!w.code) break;
    code = w.code;
    if (halt()) break;
    say("Playing and measuring it");
    const spec = specFor(p, b, { ...basis, code, built: b.seconds, controls: change ? b.scene?.controls : undefined });
    let report: SceneReport;
    try {
      report = await reportScene(specKey(spec), spec);
    } catch (e) {
      trouble = e instanceof Error ? e.message : String(e);
      ask = `It does not run: ${trouble}. Fix that.${change ? ` Keep the director's change: ${change}` : ""}`;
      // Errors are cheap to put right and are not a round of review, but they are not free either.
      if (++repairs > 2) break;
      continue;
    }
    const measured = measureScene(b, report, names);
    const found = [...measured.problems, ...measured.differs];
    say("Reviewing the frames");
    const sheet = await sheetScene(specKey(spec), spec);
    if (halt()) break;
    const v = await api<{ offline: boolean; passed?: string[]; missed?: string[]; fix?: string }>("/api/ai/scene", { mode: "review", brief: `${planWords(p, b)}${change ? `\nThe director just asked: ${change}` : ""}`, numbers: reportWords(b, report, measured, names).slice(0, 12_000), pictures: [sheet.strip, sheet.top] }).catch(() => null);
    const missed = [...new Set([...found, ...(v?.missed ?? [])])].slice(0, 12);
    const review: SceneReview = { round, passed: (v?.passed ?? []).slice(0, 12), missed };
    reviews.push(review);
    // Broken physics or framing weighs more than an unmet wish.
    const score = -(measured.problems.length * 3 + measured.differs.length * 2 + (v?.missed?.length ?? 0));
    if (!best || score > best.score) best = { code, report, measured, review, score };
    if (!missed.length) break;
    code = best.code;
    ask = `The review of the current code found:\n- ${best.review.missed.join("\n- ")}\n${v?.fix && best.review === review ? `Suggested fix: ${v.fix}` : ""}${change ? `\nKeep the director's change: ${change}` : ""}`;
    round++;
  }

  if (!best) {
    if (change && !offline) throw new Error(trouble ? `The changed scene did not run (${trouble}), so the beat was left as it was.` : "The change did not come back, so the beat was left as it was.");
    if (change) throw new Error("Changing a beat by prompt needs OPENAI_API_KEY in the app's settings. You can still adjust it with the sliders and timing.");
    // No AI, or nothing it wrote would run: stage the plan plainly instead of leaving a hole.
    const draft = draftScene(b, basis.cast.filter((c) => b.who.includes(c.id)));
    const spec = specFor(p, b, { ...basis, code: draft, built: b.seconds });
    const report = await reportScene(specKey(spec), spec);
    const measured = measureScene(b, report, names);
    const missed = [...measured.problems, ...measured.differs, ...(trouble ? [`The AI's scene did not run (${trouble}); this is a plain draft.`] : [])];
    best = { code: draft, report, measured, review: { round: 1, passed: [], missed }, score: 0 };
    reviews.push(best.review);
  }

  const done = best;
  const by: BeatScene["by"] = offline || done.code.startsWith("// Draft staging") ? "draft" : "ai";
  useProjects.getState().update(projectId, (d) => {
    const x = d.directed?.find((y) => y.id === beatId);
    // Approved or removed while it was being built: the user's decision wins.
    if (!x || x.status === "approved") return;
    x.scene = {
      code: done.code,
      by,
      built: b.seconds,
      ...basis,
      controls: done.report.controls,
      cues: {},
      problems: done.measured.problems,
      review: [...reviews.filter((r) => r !== done.review), done.review],
      versions: keepVersion(x, change ? `Before “${change.slice(0, 50)}”` : "Before the rebuild"),
      end: done.report.end,
    };
    x.measured = done.measured.clips;
    x.seen = seenOf(done.report);
  });
  return { offline, missed: done.review.missed.length };
}

/** Bring back an earlier attempt. The one shown now takes its place on the list. */
export async function restoreScene(projectId: string, beatId: string, versionId: string): Promise<void> {
  useProjects.getState().update(projectId, (d) => {
    const b = d.directed?.find((x) => x.id === beatId);
    const v = b?.scene?.versions.find((x) => x.id === versionId);
    if (!b?.scene || !v || b.status === "approved") return;
    const versions = [asVersion(b, "Before going back"), ...b.scene.versions.filter((x) => x.id !== versionId)].slice(0, MAX_VERSIONS);
    b.scene = { code: v.code, by: v.by, built: v.built, window: v.window, world: v.world, start: v.start, cast: v.cast, controls: v.controls, cues: v.cues, review: [], versions, oneTake: v.oneTake ?? (plansCut(b.camera.move) ? undefined : true) };
    b.seconds = Math.max(v.seconds, shortest(b));
  });
  await remeasure(projectId, beatId);
}

/** Play the beat's own scene again and replace its clips: after a slider, a timing edit or a restore. */
export async function remeasure(projectId: string, beatId: string): Promise<void> {
  const p = project(projectId);
  const b = beatOf(p, beatId);
  if (!b.scene) return;
  const spec = specFor(p, b);
  const report = await reportScene(specKey(spec), spec);
  const now = beatOf(project(projectId), beatId);
  // Edited again meanwhile: that edit measures itself.
  if (!now.scene || specKey(specFor(project(projectId), now)) !== specKey(spec)) return;
  const m = measureScene(now, report, namesOf(p));
  useProjects.getState().update(
    projectId,
    (d) => {
      const x = d.directed?.find((y) => y.id === beatId);
      if (!x?.scene) return;
      x.measured = m.clips;
      x.seen = seenOf(report);
      x.scene.end = report.end;
      x.scene.problems = m.problems;
      const last = x.scene.review.at(-1);
      x.scene.review = [...x.scene.review.slice(0, -1), { round: last?.round ?? 1, passed: last?.passed ?? [], missed: [...m.problems, ...m.differs] }];
    },
    { track: false },
  );
}

/** Build beats one after another, in film order, so each can start where the one before ends. */
export async function buildBeats(projectId: string, ids: string[], change?: string): Promise<{ built: number; offline: boolean; missed: number; error?: string }> {
  if (useBuild.getState().projectId) throw new Error("A scene is already being built.");
  const p = project(projectId);
  const order = (p.directed ?? []).map((b) => b.id).filter((id) => ids.includes(id));
  let built = 0;
  let missed = 0;
  let offline = false;
  useBuild.setState({ projectId, beatId: null, step: "Getting ready", at: 0, of: order.length, stop: false });
  try {
    await saveVersion(projectId, change ? "Before changing a beat" : order.length > 1 ? "Before building the scenes" : "Before building a beat");
    for (const [i, id] of order.entries()) {
      useBuild.setState({ beatId: id, at: i + 1 });
      const r = await buildOne(projectId, id, change);
      built++;
      missed += r.missed;
      offline ||= r.offline;
    }
    return { built, offline, missed };
  } catch (e) {
    return { built, offline, missed, error: e instanceof Stopped ? "Stopped." : e instanceof Error ? e.message : String(e) };
  } finally {
    useBuild.setState({ projectId: null, beatId: null, step: "", at: 0, of: 0, stop: false });
  }
}
