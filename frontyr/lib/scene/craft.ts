// The cross-check: every subject's every beat, as it plays, against the animation standard
// (lib/ai/animation-skill.ts). Only what can be measured is judged here; the
// reviewer judges the rest by eye, and acts.ts checks the words themselves.
import { airTime, isSnap, isWeightless } from "../acts";
import { r2 } from "../directed";
import type { Act, BeatCheck, DirectedBeat } from "../types";
import type { FrameSample, SceneReport, SubjectSample } from "./protocol";
import { staysPut } from "./words";

/** The passes given here, as opposed to by the reviewer. */
export const MEASURED_GOOD = ["In view", "Gravity", "Eases in and out"];

const len = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Movement is read from its middle: something that grows or folds where it stands goes nowhere, though its lowest point moves. */
const mid = (s: SubjectSample) => [s.p[0], s.p[1] + s.h / 2, s.p[2]];
/** Metres it travels over the ground, or up and down when that is all it does. Read about four times a second, so a tumble or a stride is not counted as distance. */
export const travelled = (list: SubjectSample[]) => {
  const few = list.filter((_, i) => i % 3 === 0 || i === list.length - 1).map(mid);
  const flat = few.slice(1).reduce((n, m, i) => n + Math.hypot(m[0] - few[i][0], m[2] - few[i][2]), 0);
  return Math.max(flat, Math.abs((few.at(-1)?.[1] ?? 0) - (few[0]?.[1] ?? 0)));
};

/** A beat's subject in the scene: a character id, or an object named by its own words. */
export const subjectOf = (a: Act, subjects: string[]) => subjects.find((s) => s === a.who) ?? subjects.find((s) => s.toLowerCase() === a.who.trim().toLowerCase());

/** The seconds a beat really has in the scene: its cue's, when the scene names it. */
export function actSpan(b: DirectedBeat, r: SceneReport, a: Act): [number, number] {
  const c = r.cues.find((x) => x.id === a.id);
  if (!c) return [a.start, a.end];
  const k = r.seconds / (r.window[1] - r.window[0]);
  return [r2(Math.max(0, (c.start - r.window[0]) * k)), r2(Math.min(b.seconds, (c.end - r.window[0]) * k))];
}

/** Stretches where the subject's lowest point is off whatever it left and lands on. */
export function flights(S: FrameSample[], id: string): { from: number; to: number; up: number }[] {
  const pts = S.flatMap((s) => (s.s[id] ? [{ t: s.t, y: s.s[id].p[1] }] : []));
  const out: { from: number; to: number; up: number }[] = [];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].y - pts[i - 1].y < 0.03) continue;
    const base = pts[i - 1];
    let j = i;
    let top = pts[i].y;
    // Landing: back near the ground it left, or resting on something higher.
    while (j < pts.length - 1 && pts[j].y > base.y + 0.03 && !(pts[j].y < top - 0.05 && Math.abs(pts[j + 1].y - pts[j].y) < 0.01)) top = Math.max(top, pts[++j].y);
    if (j < pts.length - 1 && top - base.y > 0.12) out.push({ from: base.t, to: pts[j].t, up: top - Math.max(base.y, pts[j].y) });
    i = j;
  }
  return out;
}

export function craftCheck(b: DirectedBeat, r: SceneReport): Record<string, BeatCheck> {
  const S = r.samples;
  const out: Record<string, BeatCheck> = {};
  for (const a of b.acts ?? []) {
    const good: string[] = [];
    const fix: string[] = [];
    const id = subjectOf(a, r.subjects);
    const [from, to] = actSpan(b, r, a);
    const linked = r.cues.some((c) => c.id === a.id);
    out[a.id] = { good, fix, from, to, linked };
    if (!id) {
      fix.push(`${a.who || "Its subject"} is not in the scene.`);
      continue;
    }
    const span = S.filter((s) => s.t >= from - 0.01 && s.t <= to + 0.01 && s.s[id]);
    if (span.length < 3) continue;
    const speed = span.slice(1).map((s, i) => len(mid(s.s[id]), mid(span[i].s[id])) / Math.max(0.01, s.t - span[i].t));
    const top = Math.max(...speed);
    const seen = span.filter((s) => Math.abs(s.s[id].x) < 1 && Math.abs(s.s[id].y) < 1.2 && s.s[id].seen > 0).length / span.length;
    if (seen >= 0.8) good.push("In view");

    // Gravity: how long a rise and fall of that height takes.
    const air = flights(S, id).filter((f) => f.from < to - 0.05 && f.to > from + 0.05 && f.up > 0.12);
    if (air.length && !isWeightless(a) && !isSnap(a)) {
      const f = air.reduce((x, y) => (y.up > x.up ? y : x));
      const [had, need] = [f.to - f.from, airTime(f.up)];
      if (had > need * 1.7 + 0.12) fix.push(`Floats: ${f.up.toFixed(1)} m up takes about ${need.toFixed(1)} s, and it is in the air for ${had.toFixed(1)} s.`);
      else if (had < need * 0.6 - 0.05) fix.push(`Falls too fast: ${f.up.toFixed(1)} m up takes about ${need.toFixed(1)} s, and it is in the air for ${had.toFixed(1)} s.`);
      else good.push("Gravity");
    }

    // Ease in and out of rest. A body in the air leaves the ground at full speed and lands at it.
    if (top > 2 && !air.length && !isSnap(a)) {
      const before = S.filter((s) => s.t <= from + 0.01 && s.s[id]).slice(-2);
      const rest = before.length > 1 && len(mid(before[0].s[id]), mid(before[1].s[id])) / Math.max(0.01, before[1].t - before[0].t) < 0.35;
      const after = S.filter((s) => s.t >= to - 0.01 && s.s[id]).slice(0, 2);
      const stops = after.length > 1 && len(mid(after[0].s[id]), mid(after[1].s[id])) / Math.max(0.01, after[1].t - after[0].t) < 0.35;
      const go = speed.find((v) => v > 0.35) ?? 0;
      const end = [...speed].reverse().find((v) => v > 0.35) ?? 0;
      const hardStart = rest && go > top * 0.85;
      const hardStop = stops && end > top * 0.85;
      if (hardStart) fix.push("Starts at full speed from rest. Add a small wind-up and ease in.");
      if (hardStop) fix.push("Stops dead from full speed. Ease out and let it settle.");
      if (!hardStart && !hardStop) good.push("Eases in and out");
    }
    if (staysPut(a.path) && travelled(span.map((s) => s.s[id])) > 1.2) fix.push("It travels, though its path says it stays.");
  }
  return out;
}

/** The notes as lines for the writer and the reviewer. */
export const craftWords = (b: DirectedBeat, c: Record<string, BeatCheck>, names: Record<string, string>): string[] =>
  (b.acts ?? []).flatMap((a) => (c[a.id]?.fix ?? []).map((f) => `Beat ${a.id}, ${names[a.who] ?? a.who}: ${f}`));
