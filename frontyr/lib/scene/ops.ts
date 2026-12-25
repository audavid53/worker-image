// Direct edits to a beat that need no AI: length, cue timing, sliders, split, duplicate, restore, lock.
// Every one of them refuses an approved beat, so a lock holds whatever the screen allows.
import { scaleActs, tidyActs, trimPlan } from "../acts";
import { r2 } from "../directed";
import type { DirectedBeat, Project } from "../types";
import { uid } from "../utils";

export const MIN_BEAT = 0.5;
export const MAX_BEAT = 15;

const open = (p: Project, id: string): DirectedBeat | undefined => p.directed?.find((b) => b.id === id && b.status !== "approved");
export const codeWindow = (b: DirectedBeat): [number, number] => b.scene?.window ?? [0, b.scene?.built ?? b.seconds];
/** Seconds of the beat → seconds of its code, and back. */
export const toCode = (b: DirectedBeat, t: number) => {
  const [a, z] = codeWindow(b);
  return a + (t * (z - a)) / b.seconds;
};
export const fromCode = (b: DirectedBeat, t: number) => {
  const [a, z] = codeWindow(b);
  return ((t - a) * b.seconds) / (z - a);
};

/** Change a shot's length. Its scene stretches with it, and so do its beats. */
export function stretch(b: DirectedBeat, seconds: number) {
  const was = b.seconds;
  b.seconds = r2(seconds);
  if (b.seconds !== was) scaleActs(b, b.seconds / was);
}

/** A beat is never shorter than the lines said in it. */
export const shortest = (b: DirectedBeat) => r2(Math.max(MIN_BEAT, ...b.lines.map((l) => l.at + l.seconds)));

export function setSeconds(p: Project, id: string, seconds: number) {
  const b = open(p, id);
  if (b) stretch(b, Math.min(MAX_BEAT, Math.max(shortest(b), seconds)));
}

/** Move what a cue names, in seconds of the beat. */
export function setCue(p: Project, id: string, cue: string, start: number, end: number) {
  const b = open(p, id);
  if (!b?.scene) return;
  const s = Math.min(b.seconds - 0.1, Math.max(0, start));
  const e = Math.min(b.seconds, Math.max(s + 0.1, end));
  b.scene.cues = { ...b.scene.cues, [cue]: [r2(toCode(b, s)), r2(toCode(b, e))] };
  const a = b.acts?.find((x) => x.id === cue);
  if (a) Object.assign(a, { start: r2(s), end: r2(e) });
}

/** Whether the scene can follow this beat's timing by itself. */
export const timed = (b: DirectedBeat, act: string) => !!b.scene && (b.measured ?? []).some((c) => c.cue === act);

/** Move a beat inside its shot. A scene that names the beat follows at once; otherwise the words change and wait. */
export function setActTime(p: Project, id: string, act: string, start: number, end: number) {
  const b = open(p, id);
  const a = b?.acts?.find((x) => x.id === act);
  if (!b || !a) return;
  const s = r2(Math.min(b.seconds - 0.1, Math.max(0, start)));
  Object.assign(a, { start: s, end: r2(Math.min(b.seconds, Math.max(s + 0.1, end))) });
  if (timed(b, act)) setCue(p, id, act, a.start, a.end);
}

export function setControl(p: Project, id: string, control: string, value: number) {
  const c = open(p, id)?.scene?.controls.find((x) => x.id === control);
  if (c) c.value = Math.min(c.max, Math.max(c.min, value));
}

export function setLineAt(p: Project, id: string, line: string, at: number) {
  const b = open(p, id);
  const l = b?.lines.find((x) => x.id === line);
  if (b && l) l.at = r2(Math.min(b.seconds - l.seconds, Math.max(0, at)));
}

/** One beat becomes two that play the same scene without a gap. Returns the second one's id. */
export function splitBeat(p: Project, id: string, at: number): string | null {
  const b = open(p, id);
  if (!b || at < MIN_BEAT || at > b.seconds - MIN_BEAT) return null;
  // A line cannot be cut in two.
  if (b.lines.some((l) => l.at < at - 0.01 && l.at + l.seconds > at + 0.01)) return null;
  const [a, z] = codeWindow(b);
  const mid = toCode(b, at);
  const second: DirectedBeat = structuredClone(b);
  second.id = uid("db");
  second.seconds = r2(b.seconds - at);
  second.lines = b.lines.filter((l) => l.at >= at - 0.01).map((l) => ({ ...l, at: r2(Math.max(0, l.at - at)) }));
  // Labels go with the half they are in; one across the cut plays in both.
  second.overlays = b.overlays?.filter((c) => c.end > at + 0.1).map((c) => ({ ...structuredClone(c), id: c.start < at ? uid("ov") : c.id, start: r2(Math.max(0, c.start - at)), end: r2(c.end - at), enter: c.start < at ? ("none" as const) : c.enter }));
  b.overlays = b.overlays?.filter((c) => c.start < at - 0.1).map((c) => ({ ...c, end: r2(Math.min(at, c.end)), exit: c.end > at + 0.1 ? ("none" as const) : c.exit }));
  // Beats go with their half; one across the cut is in both, as it is in the picture.
  second.acts = b.acts?.filter((a) => a.end > at + 0.05).map((a) => ({ ...structuredClone(a), start: r2(Math.max(0, a.start - at)), end: r2(a.end - at) }));
  b.acts = b.acts?.filter((a) => a.start < at - 0.05).map((a) => ({ ...a, end: r2(Math.min(at, a.end)) }));
  second.checks = undefined;
  second.startPose = b.endPose;
  b.lines = b.lines.filter((l) => l.at < at - 0.01);
  b.seconds = r2(at);
  for (const half of [b, second]) {
    tidyActs(half);
    trimPlan(half);
  }
  if (b.scene && second.scene) {
    b.scene.window = [a, mid];
    second.scene.window = [mid, z];
    b.scene.versions = [];
    second.scene.versions = [];
  }
  p.directed!.splice(p.directed!.indexOf(b) + 1, 0, second);
  return second.id;
}

export function duplicateBeat(p: Project, id: string): string | null {
  const i = p.directed?.findIndex((b) => b.id === id) ?? -1;
  if (i < 0) return null;
  const copy = structuredClone(p.directed![i]);
  copy.id = uid("db");
  copy.status = "draft";
  copy.overlays = copy.overlays?.map((c) => ({ ...c, id: uid("ov") }));
  copy.lines = copy.lines.map((l) => ({ ...l, id: uid("ln") }));
  p.directed!.splice(i + 1, 0, copy);
  return copy.id;
}

export function deleteBeat(p: Project, id: string) {
  if (open(p, id)) p.directed = p.directed!.filter((b) => b.id !== id);
}

export function setLocked(p: Project, id: string, locked: boolean) {
  const b = p.directed?.find((x) => x.id === id);
  if (b) b.status = locked ? "approved" : "draft";
}
