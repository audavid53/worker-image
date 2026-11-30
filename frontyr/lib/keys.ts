// Keyed sections on a clip: shared by the action timeline (motion per section), the path timeline
// (spacing per section) and the free camera (focus and spacing per section).
// Keys are sorted fractions (0..1) of the clip's duration; section values have keys.length + 1 entries.
import type { ActionClip, MotionSection, SpeedTiming } from "./types";

const EPS = 0.02;

/** Index of the section that contains fraction u. */
export function sectionIndex(keys: number[] | undefined, u: number): number {
  if (!keys?.length) return 0;
  let i = 0;
  while (i < keys.length && u >= keys[i]) i++;
  return i;
}

/** Section bounds [from, to] as fractions. */
export function sectionBounds(keys: number[] | undefined, i: number): [number, number] {
  const k = keys ?? [];
  return [i === 0 ? 0 : k[i - 1], i >= k.length ? 1 : k[i]];
}

/** Insert a key at u, duplicating the section it splits. Returns the new arrays, or null if too close to an existing key. */
export function insertKey<T>(keys: number[] | undefined, values: T[], u: number): { keys: number[]; values: T[] } | null {
  const k = [...(keys ?? [])];
  if (u <= EPS || u >= 1 - EPS || k.some((x) => Math.abs(x - u) < EPS)) return null;
  const i = sectionIndex(k, u);
  k.splice(i, 0, u);
  const v = [...values];
  v.splice(i, 0, structuredClone(values[i] ?? values[values.length - 1]));
  return { keys: k, values: v };
}

/** Remove key i, merging the two sections around it (the earlier one wins). */
export function removeKey<T>(keys: number[], values: T[], i: number): { keys: number[]; values: T[] } {
  const k = keys.filter((_, j) => j !== i);
  const v = values.filter((_, j) => j !== i + 1);
  return { keys: k, values: v };
}

/** Move key i to u, kept between its neighbours. */
export function moveKey(keys: number[], i: number, u: number): number[] {
  const lo = (i === 0 ? 0 : keys[i - 1]) + EPS;
  const hi = (i === keys.length - 1 ? 1 : keys[i + 1]) - EPS;
  const k = [...keys];
  k[i] = Math.min(hi, Math.max(lo, u));
  return k;
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const BACK = 1.2;
const EXPO = 1 - Math.pow(2, -8);

/**
 * Spacing presets: how a section covers its distance over its time. These are the animator's
 * spacing choices (slow in and slow out, snaps, overshoots), each with words for the video prompt.
 */
export const EASES = {
  smooth: { label: "Ease in & out", hint: "Starts gently, glides, and settles softly on the mark. The natural default for people and cameras.", prompt: "eases in and out smoothly", f: easeInOut },
  linear: { label: "Even", hint: "Constant, mechanical pace with no acceleration: conveyor belts, robots, a locked-off dolly.", prompt: "moves at a steady, even pace", f: (t: number) => t },
  "ease-in": { label: "Ease in", hint: "Starts from rest and gathers speed, leaving at full pace: setting off, a camera pushing into a move.", prompt: "starts slowly and accelerates", f: (t: number) => t * t },
  "ease-out": { label: "Ease out", hint: "Arrives quickly and decelerates to a soft stop: landing on a mark, a camera settling on a frame.", prompt: "decelerates smoothly to a stop", f: (t: number) => 1 - (1 - t) * (1 - t) },
  snap: { label: "Snap", hint: "Bursts into motion, then a long soft settle. Decisive and energetic, a whip into position.", prompt: "darts off quickly, then settles gently", f: (t: number) => (t >= 1 ? 1 : (1 - Math.pow(2, -8 * t)) / EXPO) },
  build: { label: "Slow build", hint: "A long hesitant start that commits into a fast finish: reluctance, tension, a creeping reveal.", prompt: "hesitates, then commits and finishes fast", f: (t: number) => (t <= 0 ? 0 : (Math.pow(2, 8 * t - 8) - Math.pow(2, -8)) / EXPO) },
  overshoot: { label: "Overshoot", hint: "Goes slightly past the mark and settles back: weight and follow-through.", prompt: "overshoots its mark slightly and settles back", f: (t: number) => 1 + (BACK + 1) * Math.pow(t - 1, 3) + BACK * Math.pow(t - 1, 2) },
  anticipate: { label: "Anticipate", hint: "Pulls back a touch before setting off: the wind-up before a move.", prompt: "pulls back slightly in anticipation, then sets off", f: (t: number) => (BACK + 1) * t * t * t - BACK * t * t },
} satisfies Record<string, { label: string; hint: string; prompt: string; f: (t: number) => number }>;
export type EaseId = keyof typeof EASES;
export const EASE_IDS = Object.keys(EASES) as EaseId[];

/** Each section's spacing preset. A single section eases in and out; keyed sections default to even. */
export function sectionEases(timing?: SpeedTiming): EaseId[] {
  const n = (timing?.keys.length ?? 0) + 1;
  const e = timing?.eases ?? [];
  const out: EaseId[] = [];
  for (let i = 0; i < n; i++) out.push(e[i] && e[i] in EASES ? (e[i] as EaseId) : n === 1 ? "smooth" : "linear");
  return out;
}

/**
 * Fraction of the path travelled at time fraction u. Each section covers a share of the distance
 * in proportion to its pace (0 holds still) and spaces it out with its preset curve.
 * Overshoot and anticipation go briefly outside 0..1; subject paths extend their end segments for that.
 */
export function travel(u: number, timing?: SpeedTiming): number {
  const x = Math.min(1, Math.max(0, u));
  const keys = timing?.keys ?? [];
  const eases = sectionEases(timing);
  let total = 0;
  let done = 0;
  for (let i = 0; i <= keys.length; i++) {
    const [a, b] = sectionBounds(keys, i);
    const w = (b - a) * Math.max(0, timing?.speeds[i] ?? 1);
    total += w;
    if (x >= b) done += w;
    else if (x > a) done += w * EASES[eases[i]].f((x - a) / Math.max(1e-6, b - a));
  }
  return total > 0 ? done / total : x;
}

/** Relative speed at u (1 = the clip's average pace), for the walk cycle and the "is moving" flag. */
export function speedAt(u: number, timing?: SpeedTiming): number {
  const h = 0.01;
  const a = Math.max(0, u - h);
  const b = Math.min(1, u + h);
  return Math.max(0, (travel(b, timing) - travel(a, timing)) / Math.max(1e-6, b - a));
}

/** Split the section at u. Splitting an ease in & out keeps its shape: ease in, then ease out. */
export function splitTiming(timing: SpeedTiming | undefined, u: number): SpeedTiming | null {
  const cur = ensureTiming(timing);
  const r = insertKey(cur.keys, cur.speeds, u);
  if (!r) return null;
  const i = sectionIndex(r.keys, u) - 1;
  const eases = sectionEases(cur);
  const e = eases[i];
  const pair: [EaseId, EaseId] = e === "smooth" ? ["ease-in", "ease-out"] : e === "ease-in" || e === "build" || e === "anticipate" ? [e, "linear"] : e === "ease-out" || e === "snap" || e === "overshoot" ? ["linear", e] : [e, e];
  eases.splice(i, 1, ...pair);
  return { keys: r.keys, speeds: r.values, eases };
}

/** Remove key i, merging its two sections (an ease in followed by an ease out becomes ease in & out). */
export function mergeTiming(timing: SpeedTiming, i: number): SpeedTiming | undefined {
  const cur = ensureTiming(timing);
  const eases = sectionEases(cur);
  const [a, b] = [eases[i], eases[i + 1]];
  const merged: EaseId = a === "ease-in" && b === "ease-out" ? "smooth" : a === "linear" ? b : a;
  const r = removeKey(cur.keys, cur.speeds, i);
  eases.splice(i, 2, merged);
  return tidyTiming({ keys: r.keys, speeds: r.values, eases });
}

/** Drop a timing that is only the default (one section, ease in & out, even pace). */
export function tidyTiming(t: SpeedTiming): SpeedTiming | undefined {
  if (!t.keys.length && (t.speeds[0] ?? 1) === 1 && sectionEases(t)[0] === "smooth") return undefined;
  return t;
}

/** The spacing in words for the prompt, e.g. "starts slowly and accelerates, then holds still". */
export function describePacing(timing?: SpeedTiming): string {
  const eases = sectionEases(timing);
  const parts: string[] = [];
  eases.forEach((e, i) => {
    const s = timing?.speeds[i] ?? 1;
    const w = s === 0 ? "holds still" : `${EASES[e].prompt}${s >= 1.75 ? ", fast" : s <= 0.5 ? ", slowly" : ""}`;
    if (parts.at(-1) !== w) parts.push(w);
  });
  return parts.join(", then ");
}

/** The motion and pose an action plays at fraction u. */
export function motionAt(clip: Pick<ActionClip, "motion" | "pose" | "motionKeys" | "sections">, u: number): MotionSection {
  if (!clip.motionKeys?.length || !clip.sections?.length) return { motion: clip.motion, pose: clip.pose };
  return clip.sections[sectionIndex(clip.motionKeys, u)] ?? { motion: clip.motion, pose: clip.pose };
}

/** Normalise a clip's sections so they always line up with its keys. */
export function ensureSections(clip: ActionClip): MotionSection[] {
  const n = (clip.motionKeys?.length ?? 0) + 1;
  const s = [...(clip.sections ?? [])];
  while (s.length < n) s.push({ motion: clip.motion, pose: clip.pose });
  return s.slice(0, n);
}

export function ensureTiming(timing?: SpeedTiming): SpeedTiming {
  const keys = [...(timing?.keys ?? [])];
  const speeds = [...(timing?.speeds ?? [])];
  while (speeds.length < keys.length + 1) speeds.push(1);
  return { keys, speeds: speeds.slice(0, keys.length + 1), eases: sectionEases(timing) };
}
