// Where every subject is, which way it faces and what it is doing at time t.
// Pure functions over the Project, shared by the 3D preview, the camera solver and prompt compilation.
import type { ActionClip, ActionMotion, Beat, Character, HoldPlace, Mark, PathPoint, Pose, Project, SceneObject, ShotClip, Vec3 } from "./types";
import { motionAt, speedAt, travel } from "./keys";
import type { SubjectLookup, SubjectState, SubjectTrack } from "./camera";

export interface SubjectPose extends SubjectState {
  /** Objects: width (x) of the object, for seats. */
  extentW?: number;
  id: string;
  kind: "character" | "object";
  moving: boolean;
  speed: number; // m/s along path
  action?: ActionClip;
  actionProgress: number; // 0..1 within action
  /** What the body plays now (the action's section at this moment). */
  motion: ActionMotion;
  pose: Pose;
}

const DEG = Math.PI / 180;

export function beatAt(project: Project, t: number): Beat | undefined {
  const beats = project.timeline.beats;
  return beats.find((b) => t >= b.start && t < b.end) ?? (t >= (beats[beats.length - 1]?.end ?? 0) ? beats[beats.length - 1] : beats[0]);
}

export function environmentForBeat(project: Project, beat?: Beat) {
  return project.environments.find((e) => e.id === beat?.environmentId) ?? project.environments[0];
}

export function subjectsInBeat(project: Project, beat?: Beat): string[] {
  if (!beat) return [];
  const ids = new Set(Object.keys(beat.marks));
  for (const c of project.timeline.clips) {
    if (c.kind === "action" && c.start < beat.end && c.end > beat.start) ids.add(c.subjectId);
  }
  return [...ids];
}

export function findCharacter(project: Project, id: string): Character | undefined {
  return project.characters.find((c) => c.id === id);
}

export function findObject(project: Project, id: string): { obj: SceneObject; envId: string } | undefined {
  for (const env of project.environments) {
    const obj = env.objects.find((o) => o.id === id);
    if (obj) return { obj, envId: env.id };
  }
  return undefined;
}

export function subjectName(project: Project, id: string): string {
  return findCharacter(project, id)?.name ?? findObject(project, id)?.obj.name ?? id;
}

/** Length of a polyline. */
export function pathLength(points: PathPoint[]): number {
  let l = 0;
  for (let i = 1; i < points.length; i++) l += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return l;
}

/** Heights resolved along a subject path: a point without y keeps the height of the point before. */
export function resolveHeights(points: PathPoint[], startY = 0): (PathPoint & { y: number })[] {
  let y = startY;
  return points.map((p) => ((y = p.y ?? y), { ...p, y }));
}

/**
 * Point at fraction u of arc length along a polyline (arc length is measured on the floor; height
 * follows). Slightly below 0 or above 1 (anticipation, overshoot) extends the end segments.
 */
export function pointAlong(points: PathPoint[], u: number): { x: number; y: number; z: number; heading: number } {
  if (points.length === 0) return { x: 0, y: 0, z: 0, heading: 0 };
  if (points.length === 1) return { x: points[0].x, y: points[0].y ?? 0, z: points[0].z, heading: 0 };
  const total = pathLength(points);
  const lerp = (a: PathPoint, b: PathPoint, k: number) => ({ x: a.x + (b.x - a.x) * k, y: (a.y ?? 0) + ((b.y ?? a.y ?? 0) - (a.y ?? 0)) * Math.min(1, Math.max(0, k)), z: a.z + (b.z - a.z) * k, heading: Math.atan2(b.x - a.x, b.z - a.z) / DEG });
  if (u < 0) {
    const [a, b] = points;
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    return lerp(a, b, seg > 0 ? (u * total) / seg : 0);
  }
  let target = u * total;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (target <= seg || i === points.length - 1) return lerp(a, b, seg > 0 ? (i === points.length - 1 ? target / seg : Math.min(1, target / seg)) : 1);
    target -= seg;
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y ?? 0, z: last.z, heading: 0 };
}

/**
 * A path as a smooth curve: centripetal Catmull-Rom through the points, sampled densely, so
 * subjects travel round corners instead of snapping (and the camera riding with them swings
 * smoothly). Passes through every point; heights follow the same curve.
 */
export function smoothPath(points: (PathPoint & { y: number })[]): (PathPoint & { y: number })[] {
  if (points.length < 3) return points;
  const out: (PathPoint & { y: number })[] = [points[0]];
  const P = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  const knot = (a: PathPoint, b: PathPoint) => Math.max(1e-4, Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)));
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = i === 0 ? { x: 2 * P(0).x - P(1).x, z: 2 * P(0).z - P(1).z, y: P(0).y } : P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = i + 2 >= points.length ? { x: 2 * p2.x - p1.x, z: 2 * p2.z - p1.z, y: p2.y } : P(i + 2);
    const t1 = knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    const N = Math.max(4, Math.min(16, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) * 2)));
    for (let s = 1; s <= N; s++) {
      const t = t1 + ((t2 - t1) * s) / N;
      const f = (k: "x" | "z" | "y") => {
        const a1 = ((t1 - t) * p0[k] + t * p1[k]) / t1;
        const a2 = ((t2 - t) * p1[k] + (t - t1) * p2[k]) / (t2 - t1);
        const a3 = ((t3 - t) * p2[k] + (t - t2) * p3[k]) / (t3 - t2);
        const b1 = ((t2 - t) * a1 + t * a2) / t2;
        const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
        return ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
      };
      out.push(s === N ? p2 : { x: f("x"), z: f("z"), y: f("y") });
    }
  }
  return out;
}

function defaultMark(project: Project, id: string, beat?: Beat): Mark {
  const chars = project.characters;
  const i = chars.findIndex((c) => c.id === id);
  if (i >= 0) {
    const n = chars.length;
    return { x: (i - (n - 1) / 2) * 1.4, z: 0, facing: 0 };
  }
  const obj = findObject(project, id)?.obj;
  if (obj) return { x: obj.position[0], z: obj.position[2], facing: obj.rotation[1] };
  void beat;
  return { x: 0, z: 0, facing: 0 };
}

/** Objects: the largest horizontal size (so a long car is framed by its length). */
export function subjectExtent(project: Project, id: string): number | undefined {
  const o = findObject(project, id)?.obj;
  return o ? Math.max(o.scale[0], o.scale[2]) : undefined;
}

export function subjectHeight(project: Project, id: string): number {
  const c = findCharacter(project, id);
  if (c) return c.blockout.height;
  const o = findObject(project, id)?.obj;
  if (o) return Math.max(0.05, o.scale[1]);
  return 1.7;
}

const HANDS_FORWARD = new Set<string>(["reach", "point"]);
const HANDS_OUT = new Set<string>(["arms-out", "ride"]);
const HANDS_UP = new Set<string>(["hands-up", "jump"]);

/**
 * Where a held object rides on its holder, in world space (approximate hand positions by pose).
 * Returns the point the object's centre sits at, and the holder's facing.
 */
export function holdPoint(holder: SubjectPose, at: HoldPlace): { point: Vec3; facing: number } {
  const H = holder.height;
  const [x, y, z] = holder.position;
  const f = holder.facing * DEG;
  const fwd: Vec3 = [Math.sin(f), 0, Math.cos(f)];
  const right: Vec3 = [-Math.cos(f), 0, Math.sin(f)];
  if (at === "on-top") return { point: [x, y + H, z], facing: holder.facing };
  if (at === "feet") return { point: [x, y, z], facing: holder.facing };
  if (at === "seat") {
    // The driver's seat of a vehicle (front left, at seat height); for a character, their lap.
    const w = holder.extentW ?? H * 0.5;
    const l = holder.extent ?? H * 0.5;
    const left: Vec3 = [-right[0], 0, -right[2]];
    return { point: [x + left[0] * w * 0.2 + fwd[0] * l * 0.04, y + H * 0.2, z + left[2] * w * 0.2 + fwd[2] * l * 0.04], facing: holder.facing };
  }
  const key = (k: string) => HANDS_FORWARD.has(k) || HANDS_OUT.has(k) || HANDS_UP.has(k);
  const look = key(holder.motion) ? holder.motion : holder.pose;
  const seated = holder.pose === "sit" || holder.motion === "sit";
  let side = 0.2;
  let ahead = 0.05;
  let up = 0.48;
  if (HANDS_FORWARD.has(look)) [side, ahead, up] = [0.12, 0.32, seated ? 0.5 : 0.72];
  else if (HANDS_OUT.has(look)) [side, ahead, up] = [0.45, 0.02, 0.78];
  else if (HANDS_UP.has(look)) [side, ahead, up] = [0.2, 0.15, 0.95];
  else if (seated) [side, ahead, up] = [0.18, 0.2, 0.42];
  if (at === "both-hands") [side, ahead, up] = [0, Math.max(ahead, 0.28), Math.min(up, 0.62)];
  const s = at === "left-hand" ? -side : side;
  return {
    point: [x + right[0] * s * H + fwd[0] * ahead * H, y + up * H, z + right[2] * s * H + fwd[2] * ahead * H],
    facing: holder.facing,
  };
}

/** Full state of one subject at time t. */
export function subjectAt(project: Project, id: string, t: number, depth = 0): SubjectPose | undefined {
  const beat = beatAt(project, t);
  const isChar = !!findCharacter(project, id);
  const objInfo = isChar ? undefined : findObject(project, id);
  if (!isChar && !objInfo) return undefined;

  const mark = beat?.marks[id] ?? defaultMark(project, id, beat);
  let x = mark.x;
  let z = mark.z;
  let facing = mark.facing;
  let baseY = mark.y ?? (objInfo ? objInfo.obj.position[1] - objInfo.obj.scale[1] / 2 : 0);
  let moving = false;
  let speed = 0;
  let current: ActionClip | undefined;
  let progress = 0;

  const actions = project.timeline.clips
    .filter((c): c is ActionClip => c.kind === "action" && c.subjectId === id && (!beat || (c.start >= beat.start - 1e-6 && c.start < beat.end)))
    .sort((a, b) => a.start - b.start);

  for (const a of actions) {
    if (a.start > t) break;
    const dur = Math.max(0.01, a.end - a.start);
    const u = Math.min(1, (t - a.start) / dur);
    if (t <= a.end) {
      current = a;
      progress = u;
    }
    // Held or riding: move with the holder (now, or where it was let go when the clip ended).
    if (a.holder && depth < 3) {
      const h = subjectAt(project, a.holder.id, Math.min(t, a.end), depth + 1);
      if (h) {
        const { point, facing: hf } = holdPoint(h, a.holder.at);
        const ownH = objInfo ? objInfo.obj.scale[1] : 0;
        // A seated rider's hips go on the seat: the sitting body starts this far above its feet (mannequin POSTURE.sit).
        const half = a.holder.at === "seat" ? (isChar ? subjectHeight(project, id) * 0.26 : 0) : a.holder.at === "on-top" ? 0 : a.holder.at === "feet" ? ownH : ownH / 2;
        x = point[0];
        z = point[2];
        baseY = a.holder.at === "seat" ? point[1] - half : Math.max(0, point[1] - half);
        facing = hf;
        continue;
      }
    }
    // Objects that fall drop to the floor over the first quarter of the action and stay there.
    if (objInfo && a.motion === "fall") baseY = baseY * (1 - Math.min(1, u / 0.25));
    if (a.path.length >= 1) {
      const pts = smoothPath(resolveHeights([{ x, z }, ...a.path], baseY));
      const travelled = pathLength(pts);
      const p = pointAlong(pts, travel(u, a.timing));
      if (travelled > 0.05) {
        facing = u < 1 ? p.heading : a.facing ?? p.heading;
        const rel = speedAt(u, a.timing);
        if (t <= a.end && u < 1 && rel > 0.05) {
          moving = true;
          speed = (travelled / dur) * rel;
        }
      }
      x = p.x;
      z = p.z;
      baseY = p.y;
    }
    if (a.facing !== undefined && (u >= 1 || a.path.length === 0)) {
      // turn to the requested facing over the first half of a static action
      const k = a.path.length === 0 ? Math.min(1, u * 2) : 1;
      const delta = ((((a.facing - facing) % 360) + 540) % 360) - 180;
      facing = facing + delta * k;
    }
  }

  const now = current ? motionAt(current, progress) : { motion: "idle" as ActionMotion, pose: "stand" as Pose };
  return {
    id,
    kind: isChar ? "character" : "object",
    motion: now.motion,
    pose: now.pose,
    position: [x, baseY, z] as Vec3,
    height: subjectHeight(project, id),
    extent: isChar ? undefined : subjectExtent(project, id),
    extentW: objInfo?.obj.scale[0],
    facing,
    moving,
    speed,
    action: current,
    actionProgress: progress,
  };
}

/** How tall a body is in a posture, as a fraction of its standing height (what the camera frames). */
const POSTURE_HEIGHT: Partial<Record<string, number>> = { sit: 0.82, kneel: 0.78, crouch: 0.66, lie: 0.3 };

export function lookupAt(project: Project, t: number): SubjectLookup {
  const cache = new Map<string, SubjectPose | undefined>();
  return (id: string) => {
    if (!cache.has(id)) {
      const s = subjectAt(project, id, t);
      const k = s?.kind === "character" ? (POSTURE_HEIGHT[s.motion] ?? POSTURE_HEIGHT[s.pose] ?? 1) : 1;
      cache.set(id, s && k !== 1 ? { ...s, height: s.height * k } : s);
    }
    return cache.get(id);
  };
}

/** Subjects at any time: what the camera rides with (it reads ahead and behind to smooth turns). */
export function trackOf(project: Project): SubjectTrack {
  const cache = new Map<number, SubjectLookup>();
  return (t: number) => {
    const k = Math.round(t * 1000);
    let l = cache.get(k);
    if (!l) {
      if (cache.size > 64) cache.clear();
      l = lookupAt(project, t);
      cache.set(k, l);
    }
    return l;
  };
}

/**
 * How far a moving character leans (radians): banked into turns like a rider (from speed and turn
 * rate) and tipped forward with speed. Blocks don't animate limbs, so lean is what sells motion.
 */
export function leanAt(project: Project, id: string, t: number): { bank: number; pitch: number } {
  if (!findCharacter(project, id)) return { bank: 0, pitch: 0 };
  const now = subjectAt(project, id, t);
  if (!now?.moving || now.speed < 0.6 || now.action?.holder?.at === "seat") return { bank: 0, pitch: 0 };
  const dt = 0.25; // a wide window, so a corner reads as one smooth lean rather than a twitch
  const a = subjectAt(project, id, t - dt);
  const b = subjectAt(project, id, t + dt);
  if (!a || !b) return { bank: 0, pitch: 0 };
  const yawRate = ((((b.facing - a.facing + 540) % 360) - 180) * DEG) / (2 * dt);
  const bank = Math.max(-0.5, Math.min(0.5, Math.atan((now.speed * yawRate) / 9.8)));
  const pitch = Math.min(0.22, now.speed * 0.035);
  return { bank, pitch };
}

export function shotAt(project: Project, t: number): ShotClip | undefined {
  return project.timeline.clips.find((c): c is ShotClip => c.kind === "shot" && t >= c.start && t < c.end);
}

export function aspectRatio(project: Project): number {
  const [w, h] = project.aspect.split(":").map(Number);
  return w / (h || 1);
}
