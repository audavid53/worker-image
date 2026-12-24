// The Frontyr camera.
//
// A shot is a list of camera KEYS. Each key answers three questions about one subject (or group):
//
//   where    front · side · back      which side of the subject the camera is on
//   height   low · eye · high         below the eyes looking up, at eye level, above looking down
//   size     wide · medium · close    how big the subject is in frame (the lens follows the size)
//
// The camera rides with the subject: as it moves, the camera moves with it; as it turns, the
// camera swings round with it. Between keys the camera blends from one framing to the next, so
// front → side is an orbit, wide → close a push-in, high → eye a crane down, back on a moving
// subject a follow, front on a moving subject a lead. One shot with several keys is a oner.
//
// The blend uses a monotone cubic spline through the keys (no overshoot, no stop at a key unless
// the framing holds there) and eases in and out at the first and last key. A key's `look` aims
// at someone else (over-the-shoulder, a reaction past someone).
//
// Plain math on arrays, so it runs on the server too (prompt compilation) and is unit-tested.
// See docs/reference-oner-blockout.md for the film this was measured from.

import type { CameraAngle, CameraHeight, CameraKey, CameraParams, ShotSize, Vec3 } from "./types";

export interface SubjectState {
  position: Vec3; // feet position
  height: number;
  facing: number; // degrees, 0 = facing +z
  /** Objects: the largest horizontal size (a car is long, not tall). */
  extent?: number;
}

export type SubjectLookup = (id: string) => SubjectState | undefined;
/** Where every subject is at any time (seconds). */
export type SubjectTrack = (t: number) => SubjectLookup;

export interface SolvedCamera {
  position: Vec3;
  target: Vec3;
  fov: number; // vertical, degrees
}

/** The shot a camera belongs to (a ShotClip, or anything with the same fields). */
export interface ShotLike {
  start: number;
  end: number;
  params: CameraParams;
}

/* ───────────────────────── Vocabulary ───────────────────────── */

/** Azimuth from the subject's facing, towards the side the key is on (degrees). Front and back sit a little off the axis, as a real camera does. */
const ANGLE_AZ: Record<CameraAngle, number> = { front: 20, side: 90, back: 160 };
/** Elevation of the camera above the aim point (degrees). */
const HEIGHT_EL: Record<CameraHeight, number> = { low: -14, eye: 4, high: 38 };
/**
 * Frame height as a multiple of the subject, where on the subject to aim (fraction of height), and
 * the lens. Measured on the reference: close is head to mid-thigh, medium head to below the knees,
 * wide the whole body with room around it, and the lens stays wide, so a close shot is the camera
 * coming near rather than a long lens.
 */
const SIZE_RIG: Record<ShotSize, { frame: number; aim: number; lens: number }> = {
  wide: { frame: 2.6, aim: 0.5, lens: 24 },
  medium: { frame: 1.35, aim: 0.62, lens: 24 },
  close: { frame: 0.75, aim: 0.76, lens: 28 },
};

export const ANGLE_LABEL: Record<CameraAngle, string> = { front: "Front", side: "Side", back: "Back" };
export const HEIGHT_LABEL: Record<CameraHeight, string> = { low: "Low", eye: "Eye", high: "High" };
export const SIZE_LABEL: Record<ShotSize, string> = { wide: "Wide", medium: "Medium", close: "Close" };
export const CAMERA_COLOR = "#5f6f52";

const DEG = Math.PI / 180;
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (t: number) => t * t * (3 - 2 * t);
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const lerpAngle = (a: number, b: number, t: number) => a + wrap(b - a) * t;

export const lensToFov = (mm: number) => (2 * Math.atan(12 / mm)) / DEG; // 24mm-tall sensor
export const sizeLens = (size: ShotSize) => SIZE_RIG[size].lens;

/* ───────────────────────── Keys ───────────────────────── */

export function defaultKey(on: string[], extra: Partial<CameraKey> = {}): CameraKey {
  return { at: 0, on, angle: "front", height: "eye", size: "medium", ...extra };
}

export function defaultParams(on: string[], extra: Partial<CameraKey> = {}): CameraParams {
  return { keys: [defaultKey(on, extra)] };
}

/** Keys in time order, with fractions clamped to the shot. */
export function sortedKeys(params: CameraParams): CameraKey[] {
  return [...(params.keys ?? [])].map((k) => ({ ...k, at: Math.min(1, Math.max(0, k.at)) })).sort((a, b) => a.at - b.at);
}

/** The key whose framing is active at fraction p (the last key at or before it). */
export function keyIndexAt(params: CameraParams, p: number): number {
  const keys = sortedKeys(params);
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].at <= p + 1e-6) i++;
  return i;
}

/** Which side each key is on: its own, else the side the camera was already on (continuity), else the subject's left. */
function resolvedSides(keys: CameraKey[]): ("left" | "right")[] {
  let cur: "left" | "right" = "left";
  return keys.map((k) => (cur = k.side ?? cur));
}

/** Add a key at fraction p with the framing the camera has there now. Returns the new key's index. */
export function addKey(params: CameraParams, p: number, base?: Partial<CameraKey>): number {
  const keys = sortedKeys(params);
  const i = keyIndexAt(params, p);
  const from = keys[i] ?? defaultKey([]);
  const k: CameraKey = { ...structuredClone(from), ...base, at: Math.round(p * 1000) / 1000 };
  if (keys.some((x) => Math.abs(x.at - k.at) < 0.01)) return keys.findIndex((x) => Math.abs(x.at - k.at) < 0.01);
  keys.push(k);
  keys.sort((a, b) => a.at - b.at);
  params.keys = keys;
  return keys.indexOf(k);
}

/** Split a shot's keys at fraction f: the first part ends on the framing at f, the second starts on it. */
export function splitKeys(params: CameraParams, f: number): [CameraParams, CameraParams] {
  const keys = sortedKeys(params);
  const at = keys[keyIndexAt(params, f)] ?? defaultKey([]);
  const left = keys.filter((k) => k.at < f - 1e-6).map((k) => ({ ...k, at: k.at / Math.max(1e-6, f) }));
  const right = keys.filter((k) => k.at > f + 1e-6).map((k) => ({ ...k, at: (k.at - f) / Math.max(1e-6, 1 - f) }));
  if (!left.length) left.push({ ...structuredClone(at), at: 0 });
  right.unshift({ ...structuredClone(at), at: 0 });
  return [
    { ...params, keys: left },
    { ...params, keys: right },
  ];
}

/* ───────────────────────── Monotone cubic (PCHIP) ───────────────────────── */

/** Monotone cubic interpolation through (xs, ys) with flat ends: never overshoots, holds where values repeat. */
export function pchip(xs: number[], ys: number[], x: number): number {
  const n = xs.length;
  if (n === 0) return 0;
  if (n === 1 || x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(Math.max(1e-6, xs[i + 1] - xs[i]));
    d.push((ys[i + 1] - ys[i]) / h[i]);
  }
  const m = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const w1 = 2 * h[i] + h[i - 1];
    const w2 = h[i] + 2 * h[i - 1];
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  let i = 0;
  while (i < n - 2 && x > xs[i + 1]) i++;
  const t = (x - xs[i]) / h[i];
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
}

/* ───────────────────────── Solving ───────────────────────── */

interface Frame {
  feet: Vec3; // centre of the subjects, on their base
  height: number; // the measure the size is relative to
  facing: number; // smoothed facing (direction of travel when moving)
  spread: number; // horizontal extent of a group
}

/** The size a framing is measured against: a body's height, or most of a long object's length (a car, a ship side-on). */
function measure(s: SubjectState) {
  return Math.max(s.height, (s.extent ?? 0) * 0.7);
}

/** Where a group stands and which way it faces at time t. */
function frameAt(ids: string[], track: SubjectTrack, t: number, lo: number, hi: number): Frame | undefined {
  const now = track(t);
  const subjects = ids.map(now).filter((s): s is SubjectState => !!s);
  if (!subjects.length) return undefined;
  const c = scale(
    subjects.reduce((acc, s) => add(acc, s.position), [0, 0, 0] as Vec3),
    1 / subjects.length,
  );
  let spread = 0;
  for (const a of subjects) for (const b of subjects) spread = Math.max(spread, Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]));
  // Facing is smoothed over a second so the camera swings round a turn instead of snapping.
  let fx = 0;
  let fz = 0;
  const W = [-0.45, -0.22, 0, 0.22, 0.45];
  const weight = [1, 2, 3, 2, 1];
  W.forEach((dt, i) => {
    const at = Math.min(hi, Math.max(lo, t + dt));
    const look = at === t ? now : track(at);
    for (const id of ids) {
      const s = look(id);
      if (!s) continue;
      fx += Math.sin(s.facing * DEG) * weight[i];
      fz += Math.cos(s.facing * DEG) * weight[i];
    }
  });
  // A group whose members face each other has no shared facing: frame it from the world front.
  const facing = Math.hypot(fx, fz) < 0.35 * 9 * subjects.length ? (subjects.length === 1 ? subjects[0].facing : 0) : Math.atan2(fx, fz) / DEG;
  return { feet: [c[0], Math.min(...subjects.map((s) => s.position[1])), c[2]], height: Math.max(...subjects.map(measure)), facing, spread };
}

/** The camera of a shot at absolute time t. */
export function solveCamera(shot: ShotLike, track: SubjectTrack, t: number, aspect: number): SolvedCamera | undefined {
  const keys = sortedKeys(shot.params);
  if (!keys.length) return undefined;
  const dur = Math.max(0.01, shot.end - shot.start);
  const p = Math.min(1, Math.max(0, (t - shot.start) / dur));
  const sides = resolvedSides(keys);
  const lo = shot.start;
  const hi = Math.max(shot.start, shot.end - 0.001);

  // Each key's framing, evaluated now (subjects keep moving under every key). A key that looks at
  // someone else measures where from the line towards them: back = over the shoulder, side = a
  // profile two-shot, front = beyond the subject looking back past them.
  const frames = keys.map((k) => {
    const f = frameAt(k.on, track, t, lo, hi);
    const l = f && k.look?.length ? frameAt(k.look, track, t, lo, hi) : undefined;
    if (!f || !l) return f;
    const dx = l.feet[0] - f.feet[0];
    const dz = l.feet[2] - f.feet[2];
    return Math.hypot(dx, dz) > 0.05 ? { ...f, facing: Math.atan2(dx, dz) / DEG } : f;
  });
  const valid = frames.map((f, i) => (f ? i : -1)).filter((i) => i >= 0);
  if (!valid.length) return undefined;
  const fx = (i: number) => frames[i] ?? frames[valid.reduce((best, j) => (Math.abs(j - i) < Math.abs(best - i) ? j : best), valid[0])]!;

  const xs = keys.map((k) => k.at);
  const az: number[] = [];
  keys.forEach((k, i) => {
    const raw = ANGLE_AZ[k.angle] * (sides[i] === "left" ? 1 : -1);
    az.push(i === 0 ? raw : az[i - 1] + wrap(raw - az[i - 1]));
  });
  const el = keys.map((k) => HEIGHT_EL[k.height]);
  const fov = keys.map((k) => lensToFov(SIZE_RIG[k.size].lens));
  const aimFrac = keys.map((k) => SIZE_RIG[k.size].aim);
  const dist = keys.map((k, i) => {
    const f = fx(i);
    const frameH = Math.max(SIZE_RIG[k.size].frame * f.height, (f.spread * 1.3) / Math.max(0.4, aspect));
    return frameH / 2 / Math.tan((fov[i] * DEG) / 2);
  });

  const A = pchip(xs, az, p);
  const E = pchip(xs, el, p) * DEG;
  const D = Math.max(0.35, pchip(xs, dist, p));
  const F = pchip(xs, fov, p);
  const aim = pchip(xs, aimFrac, p);

  // The reference frame (who the camera rides with) blends between the two keys around p.
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].at <= p) i++;
  const j = Math.min(keys.length - 1, i + 1);
  const w = j === i ? 0 : smooth(Math.min(1, Math.max(0, (p - keys[i].at) / Math.max(1e-6, keys[j].at - keys[i].at))));
  const fi = fx(i);
  const fj = fx(j);
  const pivot = (f: Frame): Vec3 => [f.feet[0], f.feet[1] + f.height * aim, f.feet[2]];
  const centre = lerp3(pivot(fi), pivot(fj), w);
  const facing = lerpAngle(fi.facing, fj.facing, w);

  const yaw = (facing + A) * DEG;
  const dir: Vec3 = [Math.cos(E) * Math.sin(yaw), Math.sin(E), Math.cos(E) * Math.cos(yaw)];
  let position = add(centre, scale(dir, D));
  position[1] = Math.max(0.2, position[1]);

  const aimAt = (k: CameraKey, f: Frame): Vec3 => {
    if (!k.look?.length) return pivot(f);
    const l = frameAt(k.look, track, t, lo, hi);
    return l ? [l.feet[0], l.feet[1] + l.height * Math.max(0.6, aim), l.feet[2]] : pivot(f);
  };
  let target = lerp3(aimAt(keys[i], fi), aimAt(keys[j], fj), w);

  if (shot.params.handheld) {
    const n = 0.025;
    position = add(position, [Math.sin(t * 1.7) * n, Math.sin(t * 2.3 + 1) * n, Math.cos(t * 1.3) * n]);
    target = add(target, [Math.sin(t * 1.1 + 2) * n, Math.cos(t * 1.9) * n, 0]);
  }
  return { position, target, fov: F };
}

/* ───────────────────────── Natural language ───────────────────────── */

const SIZE_WORDS: Record<ShotSize, string> = { wide: "wide shot", medium: "medium shot", close: "close-up" };
const HEIGHT_WORDS: Record<CameraHeight, string> = { low: "from a low angle looking up", eye: "at eye level", high: "from a high angle looking down" };
const angleWords = (k: CameraKey, side: "left" | "right") =>
  k.angle === "front" ? "from the front" : k.angle === "back" ? `from behind, over their ${side} shoulder` : `in profile from their ${side} side`;

const names = (ids: string[], nameOf: (id: string) => string) => {
  const n = ids.map(nameOf);
  return n.length <= 1 ? n[0] ?? "the subject" : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
};

/** "24 mm wide lens" — the lens a framing uses, in words. */
export function lensWords(size: ShotSize): string {
  const mm = SIZE_RIG[size].lens;
  return `${mm} mm ${mm <= 24 ? "wide" : mm <= 30 ? "wide-normal" : "normal"} lens`;
}

/** One framing in words: "medium shot of Kai from behind, over their right shoulder, at eye level". */
export function keyWords(k: CameraKey, side: "left" | "right", nameOf: (id: string) => string): string {
  const who = names(k.on, nameOf);
  if (k.look?.length) {
    const target = names(k.look, nameOf);
    if (k.angle === "back") return `${SIZE_WORDS[k.size]} on ${target} over ${who}'s ${side} shoulder (soft in the foreground), ${HEIGHT_WORDS[k.height]}`;
    return `${SIZE_WORDS[k.size]} from ${who}'s ${k.angle === "front" ? "front" : `${side} side`}, aimed at ${target}, ${HEIGHT_WORDS[k.height]}`;
  }
  return `${SIZE_WORDS[k.size]} of ${who} ${angleWords(k, side)}, ${HEIGHT_WORDS[k.height]}`;
}

const SIZE_ORDER: Record<ShotSize, number> = { wide: 0, medium: 1, close: 2 };
const HEIGHT_ORDER: Record<CameraHeight, number> = { low: 0, eye: 1, high: 2 };

/** How the camera gets from one key to the next, in words ("orbits round and pushes in"). */
export function moveWords(a: CameraKey, b: CameraKey, sa: "left" | "right", sb: "left" | "right", nameOf: (id: string) => string): string {
  const verbs: string[] = [];
  if (b.on.join() !== a.on.join()) verbs.push(`moves over to ${names(b.on, nameOf)}`);
  if (b.angle !== a.angle || sa !== sb) {
    const half = (a.angle === "front" && b.angle === "back") || (a.angle === "back" && b.angle === "front") || (a.angle === "side" && b.angle === "side");
    verbs.push(half ? "swings all the way round" : b.angle === "front" ? "comes round to the front" : b.angle === "back" ? "swings round behind" : "orbits round to the side");
  }
  const ds = SIZE_ORDER[b.size] - SIZE_ORDER[a.size];
  if (ds > 0) verbs.push("pushes in");
  if (ds < 0) verbs.push("pulls back");
  const dh = HEIGHT_ORDER[b.height] - HEIGHT_ORDER[a.height];
  if (dh > 0) verbs.push("rises");
  if (dh < 0) verbs.push(a.height === "high" ? "cranes down" : "drops low");
  if ((b.look ?? []).join() !== (a.look ?? []).join()) verbs.push(b.look?.length ? `turns to ${names(b.look, nameOf)}` : `turns back to ${names(b.on, nameOf)}`);
  return verbs.length ? verbs.join(" and ") : "holds the framing";
}

const fmt = (s: number) => `${Math.round(s * 10) / 10} s`;

/**
 * A shot (or the part of it between `from` and `to`, absolute seconds) in words: the opening
 * framing, then every key the camera reaches, timed from `from`.
 */
export function describeCamera(shot: ShotLike, nameOf: (id: string) => string, from = shot.start, to = shot.end): string {
  const keys = sortedKeys(shot.params);
  if (!keys.length) return "Static wide shot.";
  const sides = resolvedSides(keys);
  const dur = Math.max(0.01, shot.end - shot.start);
  const timeOf = (k: CameraKey) => shot.start + k.at * dur;
  const first = keyIndexAt(shot.params, (from - shot.start) / dur);
  const inside = keys.map((k, i) => ({ k, i })).filter(({ k, i }) => i > first && timeOf(k) > from + 0.05 && timeOf(k) <= to + 0.05);
  const k0 = keys[first];
  const rides = `The camera travels with ${names(k0.on, nameOf)}, keeping this framing as they move`;
  const parts = [`${inside.length ? "One continuous take, no cuts" : "Single shot"}, ${lensWords(k0.size)}. It opens on a ${keyWords(k0, sides[first], nameOf)}. ${rides}.`];
  for (const { k, i } of inside) {
    parts.push(`At ${fmt(timeOf(k) - from)} it ${moveWords(keys[i - 1], k, sides[i - 1], sides[i], nameOf)} to a ${keyWords(k, sides[i], nameOf)}.`);
  }
  if (shot.params.handheld) parts.push("Handheld, with a gentle organic float.");
  return parts.join(" ");
}

/** MiniMax-style bracket commands for the moves in a window. */
export function cameraTags(shot: ShotLike, from = shot.start, to = shot.end, travels = true): string {
  const keys = sortedKeys(shot.params);
  const dur = Math.max(0.01, shot.end - shot.start);
  const tags: string[] = [];
  for (let i = 1; i < keys.length; i++) {
    const t = shot.start + keys[i].at * dur;
    if (t <= from + 0.05 || t > to + 0.05) continue;
    const a = keys[i - 1];
    const b = keys[i];
    if (SIZE_ORDER[b.size] > SIZE_ORDER[a.size]) tags.push("Push in");
    if (SIZE_ORDER[b.size] < SIZE_ORDER[a.size]) tags.push("Pull out");
    if (HEIGHT_ORDER[b.height] > HEIGHT_ORDER[a.height]) tags.push("Pedestal up");
    if (HEIGHT_ORDER[b.height] < HEIGHT_ORDER[a.height]) tags.push("Pedestal down");
    if (b.angle !== a.angle) tags.push("Truck left", "Pan right");
  }
  // A camera on a subject that travels moves with it; on a subject that stays put it holds.
  if (travels) tags.push("Tracking shot");
  if (shot.params.handheld) tags.push("Shake");
  if (!tags.length) tags.push("Static shot");
  return `[${[...new Set(tags)].join(",")}]`;
}

/** The same commands, each at its own moment: a one-take needs every move beside what happens then. */
export function cameraMoments(shot: ShotLike, from = shot.start, to = shot.end, travels = true): { at: number; end: number; tag: string }[] {
  const keys = sortedKeys(shot.params);
  const dur = Math.max(0.01, shot.end - shot.start);
  const cuts = [from, ...keys.map((k) => shot.start + k.at * dur).filter((t) => t > from + 0.05 && t < to - 0.05), to];
  const out: { at: number; end: number; tag: string }[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const [a, b] = [cuts[i - 1], cuts[i]];
    // Moves are attributed to the keys that end inside a window, so ask just past its end, and only for the key that ends it.
    const part = keys.filter((k) => shot.start + k.at * dur <= b + 0.05).slice(-2);
    const lands = part.length === 2 && Math.abs(shot.start + part[1].at * dur - b) < 0.06;
    const tag = cameraTags({ ...shot, params: { ...shot.params, keys: lands ? part : keys.length ? [part.at(-1) ?? keys[0]] : [] } }, from, to + 1, travels);
    const last = out.at(-1);
    if (last?.tag === tag) last.end = b;
    else out.push({ at: a, end: b, tag });
  }
  return out;
}

/** A short label for a shot clip: "Back · Medium" or "Oner · 6 keys". */
export function shotLabel(params: CameraParams): string {
  const keys = sortedKeys(params);
  if (keys.length > 1) return `Oner · ${keys.length} keys`;
  const k = keys[0];
  return k ? `${ANGLE_LABEL[k.angle]} · ${SIZE_LABEL[k.size]}` : "Shot";
}
