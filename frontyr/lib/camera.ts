// The Frontyr camera system.
//
// Every scene has five cameras rolling at once (C1–C5). They all point at a shared FOCUS —
// a subject, a group, or a part of a subject (face, hands…). Change the focus and every camera
// snaps to the new subject; each camera keeps its own framing rules:
//
//   C1 Wide / C2 Medium / C3 Close-up   ORBIT   — sit on a sphere around the focus. Zoom (shot
//                                                  size) sets the sphere's radius; angle + height
//                                                  pick the point on the sphere.
//   C4 POV                               ANCHOR  — locked to a subject's eyes, only re-aims.
//   C5 Over-the-shoulder                 SHOULDER — locked behind an anchor subject's shoulder,
//                                                  distance bound by where the focus stands.
//   C6 Free                              FREE    — flies its own path; focus keys re-aim it and
//                                                  speed keys pace it along the path.
//
// MOTION adds a second focus (`endFocus`) and/or a move (dolly, truck, arc…) over the shot.
// Everything here is plain math on arrays so it runs on the server too (prompt compilation)
// and is unit-tested.

import type {
  CameraAngle,
  CameraHeight,
  CameraId,
  CameraMotion,
  CameraParams,
  Focus,
  FocusPart,
  Frame,
  ShotSize,
  Vec3,
} from "./types";
import { describePacing, sectionBounds, sectionIndex, travel } from "./keys";

export type CameraMode = "orbit" | "pov" | "shoulder" | "free";

export interface CameraPreset {
  id: CameraId;
  name: string;
  short: string;
  mode: CameraMode;
  color: string;
  lens: number;
  sizes: ShotSize[]; // allowed zoom values; empty = locked
  canAngle: boolean;
  canHeight: boolean;
  canFrame: boolean;
  motions: CameraMotion[];
  defaults: Pick<CameraParams, "size" | "angle" | "height" | "frame">;
}

const ALL_MOVES: CameraMotion[] = [
  "static",
  "dolly-in",
  "dolly-out",
  "truck-left",
  "truck-right",
  "pan-left",
  "pan-right",
  "tilt-up",
  "tilt-down",
  "crane-up",
  "crane-down",
  "arc-left",
  "arc-right",
  "dolly-zoom",
  "handheld",
];

export const CAMERA_PRESETS: Record<CameraId, CameraPreset> = {
  C1: {
    id: "C1",
    name: "Wide",
    short: "WS",
    mode: "orbit",
    color: "#7ab82b",
    lens: 24,
    sizes: ["extreme-wide", "wide", "full"],
    canAngle: true,
    canHeight: true,
    canFrame: true,
    motions: ALL_MOVES,
    defaults: { size: "wide", angle: "front", height: "eye", frame: "center" },
  },
  C2: {
    id: "C2",
    name: "Medium",
    short: "MS",
    mode: "orbit",
    color: "#3ba7f5",
    lens: 35,
    sizes: ["full", "medium", "medium-close"],
    canAngle: true,
    canHeight: true,
    canFrame: true,
    motions: ALL_MOVES,
    defaults: { size: "medium", angle: "three-quarter-left", height: "eye", frame: "center" },
  },
  C3: {
    id: "C3",
    name: "Close-up",
    short: "CU",
    mode: "orbit",
    color: "#f25ca2",
    lens: 50,
    sizes: ["medium-close", "close", "extreme-close"],
    canAngle: true,
    canHeight: true,
    canFrame: true,
    motions: ["static", "dolly-in", "dolly-out", "pan-left", "pan-right", "tilt-up", "tilt-down", "arc-left", "arc-right", "dolly-zoom", "handheld"],
    defaults: { size: "close", angle: "three-quarter-right", height: "eye", frame: "center" },
  },
  C4: {
    id: "C4",
    name: "POV",
    short: "POV",
    mode: "pov",
    color: "#ffb020",
    lens: 28,
    sizes: [],
    canAngle: false,
    canHeight: false,
    canFrame: false,
    motions: ["static", "pan-left", "pan-right", "tilt-up", "tilt-down", "handheld"],
    defaults: { size: "medium", angle: "front", height: "eye", frame: "center" },
  },
  C5: {
    id: "C5",
    name: "Over-the-shoulder",
    short: "OTS",
    mode: "shoulder",
    color: "#8b6cf6",
    lens: 40,
    sizes: ["medium", "medium-close", "close"],
    canAngle: false,
    canHeight: true,
    canFrame: false,
    motions: ["static", "dolly-in", "dolly-out", "handheld"],
    defaults: { size: "medium", angle: "front", height: "eye", frame: "center" },
  },
  C6: {
    id: "C6",
    name: "Free",
    short: "FREE",
    mode: "free",
    color: "#0ea5e9",
    lens: 32,
    sizes: [],
    canAngle: false,
    canHeight: false,
    canFrame: false,
    motions: ["static", "handheld"],
    defaults: { size: "wide", angle: "front", height: "eye", frame: "center" },
  },
};

/** Point at fraction u of arc length along a 3D path (y defaults to eye height). */
export function pointOnPath(path: { x: number; z: number; y?: number }[], u: number): Vec3 {
  const pts: Vec3[] = path.map((p) => [p.x, p.y ?? 1.6, p.z]);
  if (!pts.length) return [0, 1.6, 6];
  if (pts.length === 1) return pts[0];
  const seg = pts.slice(1).map((p, i) => len(sub(p, pts[i])));
  let target = Math.min(1, Math.max(0, u)) * seg.reduce((a, b) => a + b, 0);
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i] || i === seg.length - 1) return lerp3(pts[i], pts[i + 1], seg[i] > 0 ? Math.min(1, target / seg[i]) : 1);
    target -= seg[i];
  }
  return pts[pts.length - 1];
}

/** The free camera's aim: each focus section in turn, blended across a short window at every key. */
function freeAim(params: CameraParams, lookup: SubjectLookup, p: number): Vec3 | undefined {
  const keys = params.focusKeys ?? [];
  const sections = params.focusSections?.length ? params.focusSections : [params.focus];
  const aimOf = (i: number) => resolveFocus(sections[Math.min(i, sections.length - 1)] ?? params.focus, lookup)?.aim;
  const i = sectionIndex(keys, p);
  const here = aimOf(i);
  const W = 0.06;
  const [from] = sectionBounds(keys, i);
  if (i > 0 && p - from < W) {
    const prev = aimOf(i - 1);
    if (prev && here) return lerp3(prev, here, smooth(0.5 + (p - from) / (2 * W)));
  }
  const [, to] = sectionBounds(keys, i);
  if (i < keys.length && to - p < W) {
    const next = aimOf(i + 1);
    if (next && here) return lerp3(here, next, smooth(0.5 - (to - p) / (2 * W)));
  }
  return here;
}

/** Frame height as a multiple of the subject's height. */
const SIZE_FRAME: Record<ShotSize, number> = {
  "extreme-wide": 5.2,
  wide: 2.7,
  full: 1.3,
  medium: 0.62,
  "medium-close": 0.42,
  close: 0.27,
  "extreme-close": 0.12,
};

/** Where on the subject the camera aims, as a fraction of height. */
const PART_HEIGHT: Record<FocusPart, number> = {
  full: 0.52,
  upper: 0.74,
  face: 0.9,
  hands: 0.55,
  feet: 0.08,
};

/** Camera azimuth offset from the subject's facing (degrees). +ve = towards the subject's left. */
const ANGLE_OFFSET: Record<CameraAngle, number> = {
  front: 0,
  "three-quarter-left": 40,
  left: 90,
  "back-left": 140,
  back: 180,
  "back-right": -140,
  right: -90,
  "three-quarter-right": -40,
};

const HEIGHT_ELEVATION: Record<CameraHeight, number> = {
  ground: -6,
  low: -18,
  eye: 0,
  high: 28,
  overhead: 82,
};

export interface SubjectState {
  position: Vec3; // feet position
  height: number;
  facing: number; // degrees, 0 = facing +z
}

export type SubjectLookup = (id: string) => SubjectState | undefined;

export interface SolvedCamera {
  position: Vec3;
  target: Vec3;
  fov: number; // vertical, degrees
}

const DEG = Math.PI / 180;
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const smooth = (t: number) => t * t * (3 - 2 * t);

export const lensToFov = (mm: number) => 2 * Math.atan(12 / mm) / DEG; // 24mm-tall sensor

export interface FocusInfo {
  aim: Vec3;
  height: number; // reference height (tallest subject)
  facing: number; // primary subject's facing
  spread: number; // horizontal extent of a group
  primary: SubjectState;
}

export function resolveFocus(focus: Focus, lookup: SubjectLookup): FocusInfo | undefined {
  const subjects = focus.subjectIds.map(lookup).filter((s): s is SubjectState => !!s);
  if (!subjects.length) return undefined;
  const c: Vec3 = scale(subjects.reduce((acc, s) => add(acc, s.position), [0, 0, 0] as Vec3), 1 / subjects.length);
  const height = Math.max(...subjects.map((s) => s.height));
  let spread = 0;
  for (const a of subjects) for (const b of subjects) spread = Math.max(spread, Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]));
  const baseY = Math.min(...subjects.map((s) => s.position[1]));
  // A group faces the average of its members' facings (vector mean, so 350° and 10° → 0°).
  const fx = subjects.reduce((acc, s) => acc + Math.sin(s.facing * DEG), 0);
  const fz = subjects.reduce((acc, s) => acc + Math.cos(s.facing * DEG), 0);
  // Members facing each other cancel out: frame the group from the world front (+z) instead.
  const facing = subjects.length === 1 ? subjects[0].facing : Math.hypot(fx, fz) / subjects.length > 0.35 ? Math.atan2(fx, fz) / DEG : 0;
  return {
    aim: [c[0], baseY + height * PART_HEIGHT[focus.part], c[2]],
    height,
    facing,
    spread,
    primary: subjects[0],
  };
}

/** Pick a size the camera allows, closest to the requested one. */
export function clampSize(camera: CameraId, size: ShotSize): ShotSize {
  const allowed = CAMERA_PRESETS[camera].sizes;
  if (!allowed.length || allowed.includes(size)) return size;
  const order = ["extreme-wide", "wide", "full", "medium", "medium-close", "close", "extreme-close"] as ShotSize[];
  const i = order.indexOf(size);
  return allowed.reduce((best, s) => (Math.abs(order.indexOf(s) - i) < Math.abs(order.indexOf(best) - i) ? s : best), allowed[0]);
}

/** The params a camera uses when it shares another shot's focus (the "all cameras rolling" view). */
export function paramsForCamera(camera: CameraId, from: CameraParams): CameraParams {
  if (camera === from.camera) return from;
  const p = CAMERA_PRESETS[camera];
  return {
    ...p.defaults,
    camera,
    focus: from.focus,
    endFocus: undefined,
    size: clampSize(camera, p.defaults.size),
    motion: "static",
    motionAmount: 0.5,
    anchorId: from.anchorId,
    shoulder: from.shoulder,
  };
}

export function defaultParams(camera: CameraId, focus: Focus, anchorId?: string): CameraParams {
  const p = CAMERA_PRESETS[camera];
  return { ...p.defaults, camera, focus, motion: "static", motionAmount: 0.5, anchorId, shoulder: "right" };
}

/**
 * Solve a camera's world transform.
 * @param progress 0..1 through the shot (drives motion + endFocus)
 * @param aspect frame width / height
 * @param time absolute seconds, only used for handheld noise
 */
export function solveCamera(params: CameraParams, lookup: SubjectLookup, progress: number, aspect: number, time = 0): SolvedCamera | undefined {
  const preset = CAMERA_PRESETS[params.camera] ?? CAMERA_PRESETS.C1;
  if (preset.mode === "free") {
    const pr = Math.min(1, Math.max(0, progress));
    let position = params.path?.length ? pointOnPath(params.path, travel(pr, params.timing)) : ([0, 1.7, 7] as Vec3);
    let target = freeAim(params, lookup, pr) ?? ([0, 1, 0] as Vec3);
    if (params.motion === "handheld") {
      const n = 0.012 + 0.02 * (params.motionAmount ?? 0.5);
      position = add(position, [Math.sin(time * 1.7) * n, Math.sin(time * 2.3 + 1) * n, Math.cos(time * 1.3) * n]);
      target = add(target, [Math.sin(time * 1.1 + 2) * n, Math.cos(time * 1.9) * n, 0]);
    }
    return { position, target, fov: lensToFov(params.lens ?? preset.lens) };
  }
  const startF = resolveFocus(params.focus, lookup);
  if (!startF) return undefined;
  // Spacing of the move: the shot's own spacing keys when set, else ease in & out.
  const pr = Math.min(1, Math.max(0, progress));
  const p = params.timing ? travel(pr, params.timing) : smooth(pr);
  const amt = Math.min(1, Math.max(0, params.motionAmount ?? 0.5));
  const endF = params.endFocus ? resolveFocus(params.endFocus, lookup) : undefined;
  const aim = endF ? lerp3(startF.aim, endF.aim, p) : startF.aim;
  const height = endF ? startF.height + (endF.height - startF.height) * p : startF.height;
  const spread = endF ? startF.spread + (endF.spread - startF.spread) * p : startF.spread;

  let fov = lensToFov(params.lens ?? preset.lens);
  const size = clampSize(params.camera, params.size);
  let frameH = Math.max(SIZE_FRAME[size] * height, (spread * 1.25) / Math.max(0.5, aspect));
  let position: Vec3;
  let target: Vec3 = aim;

  if (preset.mode === "pov" && params.anchorId) {
    const anchor = lookup(params.anchorId);
    if (anchor) {
      const f: Vec3 = [Math.sin(anchor.facing * DEG), 0, Math.cos(anchor.facing * DEG)];
      position = add(add(anchor.position, [0, anchor.height * 0.92, 0]), scale(f, Math.max(0.2, anchor.height * 0.13))); // just in front of the face, outside the head mesh
    } else {
      position = add(aim, [0, 0, 3]);
    }
  } else if (preset.mode === "shoulder" && params.anchorId && params.anchorId !== params.focus.subjectIds[0]) {
    const anchor = lookup(params.anchorId);
    if (anchor) {
      const shoulderY = anchor.position[1] + anchor.height * 0.86;
      const toFocus = norm([aim[0] - anchor.position[0], 0, aim[2] - anchor.position[2]]);
      const right: Vec3 = [-toFocus[2], 0, toFocus[0]]; // right of the line anchor→focus, seen from behind the anchor
      const side = params.shoulder === "left" ? -1 : 1;
      position = add(add([anchor.position[0], shoulderY, anchor.position[2]], scale(toFocus, -0.75)), scale(right, side * 0.42));
      // Size on an OTS = lens choice: tighter sizes swap to longer glass.
      const d = len(sub(aim, position));
      fov = 2 * Math.atan(frameH / 2 / Math.max(0.5, d)) / DEG;
      fov = Math.min(70, Math.max(14, fov * 1.25));
      // Frame: focus subject sits opposite the foreground shoulder.
      const camRight = norm([-(aim[2] - position[2]), 0, aim[0] - position[0]]);
      target = add(aim, scale(camRight, side * frameH * aspect * 0.12));
    } else {
      position = add(aim, [0, 0, 3]);
    }
  } else {
    // ORBIT on a sphere around the focus.
    let azimuth = (endF ? startF.facing + ((((endF.facing - startF.facing + 540) % 360) - 180) * p) : startF.facing) + ANGLE_OFFSET[params.angle];
    if (params.motion === "arc-left") azimuth += 90 * amt * p;
    if (params.motion === "arc-right") azimuth -= 90 * amt * p;
    const elev = HEIGHT_ELEVATION[params.height] * DEG;
    let dist = frameH / 2 / Math.tan((fov * DEG) / 2);
    if (params.motion === "dolly-in") dist *= 1 - 0.55 * amt * p;
    if (params.motion === "dolly-out") dist *= 1 + 1.4 * amt * p;
    if (params.motion === "dolly-zoom") {
      const d2 = dist * (1 + 1.6 * amt * p);
      fov = 2 * Math.atan(frameH / 2 / d2) / DEG; // subject stays the same size, background warps
      dist = d2;
    }
    dist = Math.max(0.35, dist);
    const dir: Vec3 = [Math.cos(elev) * Math.sin(azimuth * DEG), Math.sin(elev), Math.cos(elev) * Math.cos(azimuth * DEG)];
    position = add(aim, scale(dir, dist));
    if (params.height === "eye") position[1] = Math.max(position[1], startF.primary.position[1] + height * 0.88 - (PART_HEIGHT[params.focus.part] < 0.6 ? 0.25 : 0));
    if (params.height === "ground") position[1] = Math.max(0.12, Math.min(position[1], 0.3));
    position[1] = Math.max(0.1, position[1]);

    // Frame left/right: put the subject on a third by aiming beside it.
    const fwd = norm(sub(aim, position));
    const right: Vec3 = norm([-fwd[2], 0, fwd[0]]);
    const frameW = frameH * aspect;
    const frameShift = params.frame === "left" ? 1 : params.frame === "right" ? -1 : 0;
    target = add(aim, scale(right, (frameShift * frameW) / 6));
  }

  // Shared moves that translate or rotate the whole rig.
  const fwd = norm(sub(target, position));
  const right: Vec3 = norm([-fwd[2], 0, fwd[0]]);
  frameH = Math.max(frameH, 0.2);
  switch (params.motion) {
    case "truck-left":
      position = add(position, scale(right, -frameH * aspect * amt * p));
      target = add(target, scale(right, -frameH * aspect * amt * p));
      break;
    case "truck-right":
      position = add(position, scale(right, frameH * aspect * amt * p));
      target = add(target, scale(right, frameH * aspect * amt * p));
      break;
    case "crane-up":
      position = add(position, [0, 2.4 * amt * p, 0]);
      break;
    case "crane-down":
      position = add(position, [0, -Math.min(position[1] - 0.15, 2.4 * amt * p), 0]);
      break;
    case "pan-left":
    case "pan-right": {
      const a = (params.motion === "pan-left" ? 1 : -1) * 40 * amt * p * DEG;
      const v = sub(target, position);
      const c = Math.cos(a);
      const s = Math.sin(a);
      target = add(position, [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]);
      break;
    }
    case "tilt-up":
      target = add(target, [0, frameH * 0.9 * amt * p, 0]);
      break;
    case "tilt-down":
      target = add(target, [0, -frameH * 0.9 * amt * p, 0]);
      break;
    case "handheld": {
      const n = 0.012 + 0.02 * amt;
      position = add(position, [Math.sin(time * 1.7) * n, Math.sin(time * 2.3 + 1) * n, Math.cos(time * 1.3) * n]);
      target = add(target, [Math.sin(time * 1.1 + 2) * n, Math.cos(time * 1.9) * n, 0]);
      break;
    }
  }

  return { position, target, fov };
}

/* ───────────────────────── Natural language ───────────────────────── */

const SIZE_WORDS: Record<ShotSize, string> = {
  "extreme-wide": "extreme wide shot",
  wide: "wide shot",
  full: "full shot",
  medium: "medium shot",
  "medium-close": "medium close-up",
  close: "close-up",
  "extreme-close": "extreme close-up",
};
const PART_WORDS: Record<FocusPart, string> = {
  full: "full body",
  upper: "face and upper body",
  face: "face",
  hands: "hands",
  feet: "feet",
};
const ANGLE_WORDS: Record<CameraAngle, string> = {
  front: "from the front",
  "three-quarter-left": "from a three-quarter angle on their left",
  left: "in profile from their left",
  "back-left": "from behind, over their left side",
  back: "from behind",
  "back-right": "from behind, over their right side",
  right: "in profile from their right",
  "three-quarter-right": "from a three-quarter angle on their right",
};
const HEIGHT_WORDS: Record<CameraHeight, string> = {
  ground: "at ground level",
  low: "from a low angle",
  eye: "at eye level",
  high: "from a high angle",
  overhead: "from directly overhead",
};
const FRAME_WORDS: Record<Frame, string> = {
  left: "framed left of centre",
  center: "centred in frame",
  right: "framed right of centre",
};
const MOTION_WORDS: Record<CameraMotion, string> = {
  static: "The camera holds static.",
  "dolly-in": "The camera dollies in",
  "dolly-out": "The camera pulls back",
  "truck-left": "The camera trucks left",
  "truck-right": "The camera trucks right",
  "pan-left": "The camera pans left",
  "pan-right": "The camera pans right",
  "tilt-up": "The camera tilts up",
  "tilt-down": "The camera tilts down",
  "crane-up": "The camera cranes up",
  "crane-down": "The camera cranes down",
  "arc-left": "The camera arcs left around the subject",
  "arc-right": "The camera arcs right around the subject",
  "dolly-zoom": "Dolly zoom: the camera pulls back while zooming in, warping the background",
  handheld: "Handheld, with subtle organic shake.",
};

export function focusWords(focus: Focus, nameOf: (id: string) => string): string {
  const names = focus.subjectIds.map(nameOf);
  const who = names.length <= 1 ? names[0] ?? "the subject" : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${who} (${PART_WORDS[focus.part]})`;
}

/** One sentence a person (or a video model) can read: what the camera sees and how it moves. */
/** "24 mm wide lens" — the lens a shot uses, in words. */
export function lensWords(params: CameraParams): string {
  const mm = Math.round(params.lens ?? CAMERA_PRESETS[params.camera].lens);
  const kind = mm <= 20 ? "ultra-wide" : mm <= 28 ? "wide" : mm <= 40 ? "normal-wide" : mm <= 60 ? "normal" : "long";
  return `${mm} mm ${kind} lens`;
}

export function describeCamera(params: CameraParams, nameOf: (id: string) => string): string {
  const preset = CAMERA_PRESETS[params.camera];
  const size = SIZE_WORDS[clampSize(params.camera, params.size)];
  const subject = focusWords(params.focus, nameOf);
  let first: string;
  if (preset.mode === "free") {
    const n = params.path?.length ?? 0;
    const foci = (params.focusSections?.length ? params.focusSections : [params.focus]).map((f) => focusWords(f, nameOf));
    const route = n >= 2 ? `the camera glides along a ${n}-point path${params.timing ? ` and ${describePacing(params.timing)}` : ""}` : "a free camera holds its position";
    return `${preset.id} ${preset.name}: ${route}, framing ${foci.join(", then ")}.${params.motion === "handheld" ? " Handheld." : ""}`;
  }
  if (preset.mode === "pov") {
    first = `${preset.id} ${preset.name}: point-of-view through ${params.anchorId ? nameOf(params.anchorId) : "a character"}'s eyes, looking at ${subject}`;
  } else if (preset.mode === "shoulder") {
    first = `${preset.id} ${preset.name}: ${size} on ${subject}, over ${params.anchorId ? nameOf(params.anchorId) : "a character"}'s ${params.shoulder ?? "right"} shoulder (soft, large in the foreground), ${HEIGHT_WORDS[params.height]}`;
  } else {
    first = `${preset.id} ${preset.name}: ${size} of ${subject} ${ANGLE_WORDS[params.angle]}, ${HEIGHT_WORDS[params.height]}, ${FRAME_WORDS[params.frame]}, ${lensWords(params)}`;
  }
  let move = MOTION_WORDS[params.motion];
  if (params.motion !== "static" && params.motion !== "handheld") {
    const strength = params.motionAmount >= 0.75 ? " quickly" : params.motionAmount <= 0.3 ? " gently" : "";
    move = `${move}${strength}`;
    move += params.endFocus ? `, ending on ${focusWords(params.endFocus, nameOf)}` : "";
    move += params.timing ? `; the move ${describePacing(params.timing)}.` : ".";
  } else if (params.endFocus) {
    move = `${move} Focus shifts to ${focusWords(params.endFocus, nameOf)}.`;
  }
  return `${first}. ${move}`;
}

export const sizeLabel = (s: ShotSize) => SIZE_WORDS[s].replace(/\b\w/g, (c) => c.toUpperCase());
