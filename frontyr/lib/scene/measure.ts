// Turns a played scene into timeline clips and compares it with the breakdown. Numbers come from the
// samples; names come from the cues the scene's author declared. Pure, so it is tested without a browser.
import type { BeatCheck, DirectedBeat, MeasuredClip, MeasuredTrack, SeenAt, Vec3 } from "../types";
import { craftCheck, craftWords, travelled } from "./craft";
import type { FrameSample, SceneReport } from "./protocol";
import { cameraMove, heightRange, screenPlace, sizeRange, staysPut, type Move, plansCut } from "./words";

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const TRACKS: MeasuredTrack[] = ["action", "path", "camera", "effects", "transition", "sound", "2d"];

/** In the picture: its middle is inside the frame, or part of a subject larger than the frame is. */
export const inFrame = (s: { x: number; y: number; tall: number; wide: number; depth: number } | undefined) =>
  !!s && s.depth > 0 && Math.abs(s.x) - s.wide < 0.98 && Math.abs(s.y) - s.tall < 0.98;

export function placeName(x: number, y: number): string {
  if (Math.abs(x) > 1.05) return x < 0 ? "off-screen left" : "off-screen right";
  const h = x < -0.25 ? "left" : x > 0.25 ? "right" : "centre";
  const v = y > 0.4 ? "upper " : y < -0.4 ? "lower " : "";
  return `${v}${h}`;
}
/** Where the camera is, seen from the subject: 0 = its front, 180 = its back. */
export function aroundSubject(s: { p: Vec3; ry: number }, cam: Vec3): number {
  const a = (Math.atan2(cam[0] - s.p[0], cam[2] - s.p[2]) * 180) / Math.PI - s.ry;
  return ((a + 540) % 360) - 180;
}
export function facingName(deg: number): string {
  const a = Math.abs(deg);
  if (a < 35) return "facing the camera";
  if (a < 75) return "three-quarter to the camera";
  if (a < 115) return "in profile";
  if (a < 150) return "three-quarter away";
  return "back to the camera";
}
const elevation = (s: FrameSample, id: string) => {
  const x = s.s[id];
  if (!x) return 0;
  const mid: Vec3 = [x.p[0], x.p[1] + x.h * 0.6, x.p[2]];
  return (Math.atan2(s.cam.p[1] - mid[1], Math.max(0.05, flat(s.cam.p, mid))) * 180) / Math.PI;
};
export const lensMm = (fov: number) => Math.round(12 / Math.tan((fov * Math.PI) / 360));

/** Frames where the camera is somewhere else than the frame before could lead to. */
export function findCuts(samples: FrameSample[]): number[] {
  const steps = samples.slice(1).map((s, i) => dist(s.cam.p, samples[i].cam.p));
  const cuts: number[] = [];
  steps.forEach((d, i) => {
    const turn = 1 - samples[i + 1].cam.d.reduce((n, v, k) => n + v * samples[i].cam.d[k], 0);
    const around = Math.max(steps[i - 1] ?? 0, steps[i + 1] ?? 0);
    if ((d > 0.8 && d > around * 4) || (turn > 0.18 && d > 0.25)) cuts.push(i + 1);
  });
  return cuts;
}

/** What the camera does between two samples, relative to who it is on. */
export function moveBetween(a: FrameSample, b: FrameSample, id: string | undefined): { move: Move; travel: number; turned: number } {
  const travel = dist(a.cam.p, b.cam.p);
  const x = id ? a.s[id] : undefined;
  const y = id ? b.s[id] : undefined;
  if (!x || !y) return { move: travel < 0.25 ? "still" : "track", travel, turned: 0 };
  const turned = ((aroundSubject({ p: y.p, ry: 0 }, b.cam.p) - aroundSubject({ p: x.p, ry: 0 }, a.cam.p) + 540) % 360) - 180;
  const went = dist(x.p, y.p);
  const da = dist(a.cam.p, x.p);
  const db = dist(b.cam.p, y.p);
  const zoom = (db / Math.tan((a.cam.fov * Math.PI) / 360)) * Math.tan((b.cam.fov * Math.PI) / 360);
  let move: Move = "still";
  if (Math.abs(turned) > 25 && da > 0.8) move = "orbit";
  else if (zoom < da * 0.85) move = "in";
  else if (zoom > da * 1.18) move = "out";
  else if (Math.abs(b.cam.p[1] - a.cam.p[1]) > Math.max(0.5, travel * 0.6)) move = b.cam.p[1] > a.cam.p[1] ? "up" : "down";
  else if (travel > 0.35) move = went > 0.35 ? "track" : "track";
  return { move, travel, turned };
}
export const MOVE_NAME: Record<Move, string> = { still: "Holds still", in: "Moves in", out: "Pulls back", track: "Travels", orbit: "Swings round", up: "Rises", down: "Drops" };

export interface Measured {
  clips: MeasuredClip[];
  /** Things that are wrong whatever the plan says. */
  problems: string[];
  /** Every beat against the animation standard. */
  checks: Record<string, BeatCheck>;
  /** Where the scene differs from the plan. */
  differs: string[];
}

/** The subject the shot is about: the one the plan's camera follows, else the first in the beat. */
export function leadOf(b: Pick<DirectedBeat, "who" | "camera">, names: Record<string, string>, subjects: string[]): string | undefined {
  const f = b.camera.follows.toLowerCase();
  return b.who.find((id) => f.includes((names[id] ?? id).toLowerCase()) && subjects.includes(id)) ?? b.who.find((id) => subjects.includes(id)) ?? subjects[0];
}

export function measureScene(b: DirectedBeat, r: SceneReport, names: Record<string, string>): Measured {
  const clips: MeasuredClip[] = [];
  const problems: string[] = [];
  const S = r.samples;
  const T = r.seconds;
  const [from, to] = r.window;
  const k = r.seconds / (to - from);
  const inBeat = (t: number) => (t - from) * k; // code time → beat time
  const first = S[0];
  const last = S[S.length - 1];
  const at = (t: number) => S.reduce((best, s) => (Math.abs(s.t - t) < Math.abs(best.t - t) ? s : best), first);
  const name = (id: string) => names[id] ?? id;
  const lead = leadOf(b, names, r.subjects);
  const cuts = findCuts(S);

  if (!r.steady) problems.push("The same second does not always show the same picture. Compute everything from t; keep nothing between calls to update.");

  /* Actions, effects, transitions, sound: named by the author, checked against the picture. */
  for (const c of r.cues) {
    const track = (TRACKS as string[]).includes(c.track) ? (c.track as MeasuredTrack) : "action";
    // After a split, what happens in the other half belongs to the other half.
    if (inBeat(c.end) <= 0.05 || (inBeat(c.start) >= T - 0.05 && c.start < r.built - 0.05)) continue;
    const start = r2(Math.max(0, inBeat(c.start)));
    const end = r2(Math.min(T, inBeat(c.end)));
    let note: string | undefined;
    const data: MeasuredClip["data"] = {};
    if (start >= T - 0.02 || end <= start) note = "Falls outside the shot";
    // What the camera does is measured below; as an "action" it would be told as something the lead does.
    if (track === "action" && c.who && /^cam(era)?$/i.test(c.who)) continue;
    const id = c.who && r.subjects.includes(c.who) ? c.who : track === "action" ? lead : undefined;
    if (id && track === "action" && !note) {
      const span = S.filter((s) => s.t >= start - 0.01 && s.t <= end + 0.01);
      const vis = span.filter((s) => inFrame(s.s[id]) && s.s[id].seen > 0).length / Math.max(1, span.length);
      data.visible = r2(vis);
      const a = at(start).s[id];
      const z = at(end).s[id];
      if (a && z) Object.assign(data, { from: placeName(a.x, a.y), to: placeName(z.x, z.y) });
      if (vis < 0.6) note = `${name(id)} is in view for only ${Math.round(vis * 100)}% of this action`;
    }
    clips.push({ id: `m-${c.id}`, track, who: id, label: c.label, start, end: Math.max(end, start + 0.05), data, matchesPlan: !note, note, cue: c.id });
  }

  if (cuts.length && !plansCut(b.camera.move)) problems.push(`The camera jumps at ${cuts.map((i) => r1(S[i].t)).join(" and ")} s. This is one unbroken shot: make the camera's position, aim and lens continuous there`);

  /* Paths: one clip for each stretch in which a subject travels. */
  for (const id of r.subjects) {
    let from = -1;
    const flush = (to: number) => {
      if (from < 0) return;
      const run = S.slice(from, to + 1).filter((s) => s.s[id]);
      const a = run[0];
      const z = run[run.length - 1];
      from = -1;
      if (!a || !z || z.t - a.t < 0.15) return;
      const len = Math.min(run.slice(1).reduce((n, s, i) => n + dist(s.s[id].p, run[i].s[id].p), 0), travelled(run.map((s) => s.s[id])));
      if (len < 0.3) return;
      const speeds = run.slice(1).map((s, i) => dist(s.s[id].p, run[i].s[id].p) / Math.max(0.01, s.t - run[i].t));
      const top = Math.max(...speeds);
      const third = Math.max(1, Math.floor(speeds.length / 3));
      const mean = (x: number[]) => x.reduce((n, v) => n + v, 0) / Math.max(1, x.length);
      const [v0, v1, v2] = [mean(speeds.slice(0, third)), mean(speeds.slice(third, -third)), mean(speeds.slice(-third))];
      const pace = v0 < v1 * 0.6 && v2 < v1 * 0.6 ? "builds, then slows to a stop" : v2 < v0 * 0.55 ? "starts fast and slows" : v2 > v0 * 1.8 ? "speeds up" : "at an even pace";
      const lift = Math.max(...run.map((s) => s.s[id].p[1])) - a.s[id].p[1];
      const drop = a.s[id].p[1] - z.s[id].p[1];
      const p = a.s[id];
      const q = z.s[id];
      clips.push({
        id: `m-path-${id}-${clips.length}`,
        track: "path",
        who: id,
        label: `${r1(len)} m, ${placeName(p.x, p.y)} to ${placeName(q.x, q.y)}`,
        start: a.t,
        end: z.t,
        data: { metres: r1(len), topSpeed: r1(top), pace, from: placeName(p.x, p.y), to: placeName(q.x, q.y), rise: r1(lift), ...(drop > 0.2 ? { drop: r1(drop) } : {}), nearer: q.depth < p.depth * 0.75 ? "towards the camera" : q.depth > p.depth * 1.35 ? "away from the camera" : "across the frame" },
        matchesPlan: true,
      });
    };
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1].s[id];
      const z = S[i].s[id];
      const v = a && z ? dist(a.p, z.p) / Math.max(0.01, S[i].t - S[i - 1].t) : 0;
      if (a && z && v > 45) problems.push(`${name(id)} jumps ${r1(dist(a.p, z.p))} m in one frame at ${r1(S[i].t)} s`);
      if (v > 0.35) {
        if (from < 0) from = i - 1;
      } else if (from >= 0 && !(i + 1 < S.length && S[i + 1].s[id] && z && dist(S[i + 1].s[id].p, z.p) / Math.max(0.01, S[i + 1].t - S[i].t) > 0.35)) flush(i);
    }
    flush(S.length - 1);
  }

  /* Camera: one clip for each shot inside the beat. */
  const marks = [0, ...cuts, S.length];
  for (let i = 0; i < marks.length - 1; i++) {
    const a = S[marks[i]];
    const z = S[Math.max(marks[i], marks[i + 1] - 1)];
    const m = moveBetween(a, z, lead);
    const p = lead ? a.s[lead] : undefined;
    const q = lead ? z.s[lead] : undefined;
    clips.push({
      id: `m-cam-${i}`,
      track: "camera",
      label: MOVE_NAME[m.move],
      start: a.t,
      end: i === marks.length - 2 ? T : S[marks[i + 1]].t,
      data: {
        move: m.move,
        travel: r1(m.travel),
        turned: Math.round(m.turned),
        lens: lensMm(a.cam.fov),
        ...(lead && p && q ? { on: lead, tallFrom: r2(p.tall), tallTo: r2(q.tall), angle: Math.round(aroundSubject(p, a.cam.p)), angleTo: Math.round(aroundSubject(q, z.cam.p)), elevation: Math.round(elevation(a, lead)) } : {}),
      },
      matchesPlan: true,
    });
    if (i > 0) clips.push({ id: `m-cut-${i}`, track: "transition", label: "Cut", start: a.t, end: Math.min(T, a.t + 0.1), data: {}, matchesPlan: true });
  }

  /* Problems a still can hide. */
  const held = new Map<string, number[]>();
  for (const s of S) for (const h of s.hits ?? []) held.set(h, [...(held.get(h) ?? []), s.t]);
  for (const [h, ts] of held) if (ts.length > 1 || h.startsWith("camera")) problems.push(`${h.replace(/^(\S+) inside/, (_, id: string) => `${name(id)} inside`).replace(/inside (\S+)$/, (_, id: string) => `inside ${name(id)}`)} from ${r1(ts[0])} to ${r1(ts[ts.length - 1])} s`);
  if (lead) {
    const hidden = S.filter((s) => inFrame(s.s[lead]) && s.s[lead].seen === 0).length / S.length;
    if (hidden > 0.35) problems.push(`${name(lead)} is hidden behind something for ${Math.round(hidden * 100)}% of the shot`);
  }

  /* The plan, where its words can be checked. */
  const differs: string[] = [];
  const flag = (pick: (c: MeasuredClip) => boolean, note: string) => {
    differs.push(note);
    const c = clips.find((x) => pick(x) && x.matchesPlan);
    if (c) Object.assign(c, { matchesPlan: false, note });
  };
  for (const id of b.who) {
    if (!r.subjects.includes(id)) continue;
    if (!S.some((s) => inFrame(s.s[id]) && s.s[id].seen > 0)) flag((c) => c.who === id, `${name(id)} is never seen`);
  }
  if (lead) {
    for (const [when, plan, s] of [["starts", b.staging.screenStart, first], ["ends", b.staging.screenEnd, last]] as const) {
      const want = screenPlace(plan);
      const x = s.s[lead];
      if (!want || !x) continue;
      const seen = inFrame(x);
      const got = placeName(x.x, x.y);
      // "Left" planned: anything clearly on the right (or the reverse) is wrong; the middle is close enough only for "centre".
      const bad = want.off ? seen && Math.abs(x.x) < 0.9 : !seen || (want.x === -1 && x.x > -0.12) || (want.x === 1 && x.x < 0.12) || (want.x === 0 && Math.abs(x.x) > 0.5);
      if (bad) flag((c) => c.track === "path" && c.who === lead, `${name(lead)} ${when} ${seen ? got : "out of frame"}; the plan says ${plan.toLowerCase()}`);
    }
    const cam = (c: MeasuredClip) => c.track === "camera";
    const size = sizeRange(b.camera.size);
    const tall = [...S].map((s) => s.s[lead]?.tall ?? 0).sort((a, z) => a - z)[Math.floor(S.length / 2)];
    if (size && (tall < size[0] * 0.8 || tall > size[1] * 1.25)) flag(cam, `${name(lead)} fills ${Math.round(tall * 100)}% of the frame height; "${b.camera.size}" needs ${tall < size[0] ? "more" : "less"}`);
    const h = heightRange(b.camera.height);
    const el = [...S].map((s) => elevation(s, lead)).sort((a, z) => a - z)[Math.floor(S.length / 2)];
    if (h && (el < h[0] - 6 || el > h[1] + 6)) flag(cam, `The camera is ${Math.round(Math.abs(el))}° ${el > 0 ? "above" : "below"} ${name(lead)}; the plan says "${b.camera.height}"`);
    const move = cameraMove(b.camera.move);
    const got = clips.filter(cam).map((c) => c.data.move);
    if (move && !cuts.length && ((move === "still" && got[0] !== "still" && Number(clips.find(cam)?.data.travel) > 0.6) || (move !== "still" && got.every((g) => g === "still")))) flag(cam, `The camera ${String(MOVE_NAME[got[0] as Move]).toLowerCase()}; the plan says "${b.camera.move}"`);
    const went = clips.filter((c) => c.track === "path" && c.who === lead).reduce((n, c) => n + Number(c.data.metres), 0);
    if (staysPut(b.path) && went > 1.2) flag((c) => c.track === "path" && c.who === lead, `${name(lead)} travels ${r1(went)} m; the plan says they stay`);
    if (/\d\s*(m\b|met)|\b(across|along|over to|towards|runs?|walks?)\b/i.test(b.path) && !staysPut(b.path) && went < 0.3) flag((c) => c.track === "action" && c.who === lead, `${name(lead)} does not travel; the plan says "${b.path}"`);
  }
  for (const c of clips) if (!c.matchesPlan && c.note && !differs.includes(c.note)) differs.push(`${c.label}: ${c.note}`);

  // Spoken lines, from the plan (nothing in the scene can say them wrong).
  for (const l of b.lines) clips.push({ id: `m-line-${l.id}`, track: "sound", who: l.who, label: `“${l.text}”`, start: r2(l.at), end: r2(Math.min(T, l.at + l.seconds)), data: { line: l.id }, matchesPlan: true });

  return { clips: clips.sort((a, z) => TRACKS.indexOf(a.track) - TRACKS.indexOf(z.track) || a.start - z.start), problems: [...new Set(problems)], differs, checks: craftCheck(b, r) };
}

/** Screen positions over time, about six a second, plus both sides of every cut. */
export function seenOf(r: SceneReport): Record<string, SeenAt[]> {
  const cuts = new Set(findCuts(r.samples).flatMap((i) => [i - 1, i]));
  const keep = r.samples.filter((_, i) => i % 2 === 0 || i === r.samples.length - 1 || cuts.has(i));
  return Object.fromEntries(r.subjects.map((id) => [id, keep.flatMap((s): SeenAt[] => (s.s[id] ? [[r2(s.t), r2(s.s[id].x), r2(s.s[id].y), r2(s.s[id].tall), r1(s.s[id].depth), Math.round(aroundSubject(s.s[id], s.cam.p))]] : []))]));
}

/** The numbers in words, for the reviewer. */
export function reportWords(b: DirectedBeat, r: SceneReport, m: Measured, names: Record<string, string>): string {
  const out = [`Length ${r.seconds} s. ${r.triangles} triangles.`];
  for (const c of m.clips.filter((x) => x.track !== "sound" || x.cue)) out.push(`${c.track} ${c.start.toFixed(1)}–${c.end.toFixed(1)} s${c.who ? ` ${names[c.who] ?? c.who}` : ""}: ${c.label}${Object.keys(c.data).length ? ` (${Object.entries(c.data).map(([k, v]) => `${k} ${v}`).join(", ")})` : ""}`);
  const step = Math.max(1, Math.floor(r.samples.length / 6));
  for (let i = 0; i < r.samples.length; i += step) {
    const s = r.samples[i];
    out.push(`${s.t.toFixed(1)} s: ${b.who.filter((id) => s.s[id]).map((id) => `${names[id] ?? id} ${inFrame(s.s[id]) ? `${placeName(s.s[id].x, s.s[id].y)}, ${Math.round(s.s[id].tall * 100)}% of frame height, ${facingName(aroundSubject(s.s[id], s.cam.p))}` : "out of frame"}`).join("; ")}`);
  }
  if (m.problems.length) out.push(`PROBLEMS: ${m.problems.join("; ")}`);
  const craft = craftWords(b, m.checks, names);
  if (craft.length) out.push(`BREAKS THE ANIMATION STANDARD: ${craft.join("; ")}`);
  if (m.differs.length) out.push(`DIFFERS FROM THE PLAN: ${m.differs.join("; ")}`);
  return out.join("\n");
}
