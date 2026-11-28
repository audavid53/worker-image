// Where every subject is, which way it faces and what it is doing at time t.
// Pure functions over the Project, shared by the 3D preview, the camera solver and prompt compilation.
import type { ActionClip, Beat, Character, Mark, PathPoint, Project, SceneObject, ShotClip, Vec3 } from "./types";
import type { SubjectLookup, SubjectState } from "./camera";

export interface SubjectPose extends SubjectState {
  id: string;
  kind: "character" | "object";
  moving: boolean;
  speed: number; // m/s along path
  action?: ActionClip;
  actionProgress: number; // 0..1 within action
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

/** Point at fraction u (0..1) of arc length along a polyline. */
export function pointAlong(points: PathPoint[], u: number): { x: number; z: number; heading: number } {
  if (points.length === 0) return { x: 0, z: 0, heading: 0 };
  if (points.length === 1) return { ...points[0], heading: 0 };
  const total = pathLength(points);
  let target = Math.min(1, Math.max(0, u)) * total;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (target <= seg || i === points.length - 1) {
      const k = seg > 0 ? Math.min(1, target / seg) : 1;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, heading: Math.atan2(b.x - a.x, b.z - a.z) / DEG };
    }
    target -= seg;
  }
  const last = points[points.length - 1];
  return { ...last, heading: 0 };
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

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

export function subjectHeight(project: Project, id: string): number {
  const c = findCharacter(project, id);
  if (c) return c.blockout.height;
  const o = findObject(project, id)?.obj;
  if (o) return Math.max(0.05, o.scale[1]);
  return 1.7;
}

/** Full state of one subject at time t. */
export function subjectAt(project: Project, id: string, t: number): SubjectPose | undefined {
  const beat = beatAt(project, t);
  const isChar = !!findCharacter(project, id);
  const objInfo = isChar ? undefined : findObject(project, id);
  if (!isChar && !objInfo) return undefined;

  const mark = beat?.marks[id] ?? defaultMark(project, id, beat);
  let x = mark.x;
  let z = mark.z;
  let facing = mark.facing;
  let baseY = objInfo ? objInfo.obj.position[1] - objInfo.obj.scale[1] / 2 : 0;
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
    // Objects that fall drop to the floor over the first quarter of the action and stay there.
    if (objInfo && a.motion === "fall") baseY = baseY * (1 - Math.min(1, u / 0.25));
    if (a.path.length >= 1) {
      const pts = [{ x, z }, ...a.path];
      const travelled = pathLength(pts);
      const p = pointAlong(pts, easeInOut(u));
      if (travelled > 0.05) {
        facing = u < 1 ? p.heading : a.facing ?? p.heading;
        if (t <= a.end && u < 1) {
          moving = true;
          speed = travelled / dur;
        }
      }
      x = p.x;
      z = p.z;
    }
    if (a.facing !== undefined && (u >= 1 || a.path.length === 0)) {
      // turn to the requested facing over the first half of a static action
      const k = a.path.length === 0 ? Math.min(1, u * 2) : 1;
      const delta = ((((a.facing - facing) % 360) + 540) % 360) - 180;
      facing = facing + delta * k;
    }
  }

  return {
    id,
    kind: isChar ? "character" : "object",
    position: [x, baseY, z] as Vec3,
    height: subjectHeight(project, id),
    facing,
    moving,
    speed,
    action: current,
    actionProgress: progress,
  };
}

export function lookupAt(project: Project, t: number): SubjectLookup {
  const cache = new Map<string, SubjectPose | undefined>();
  return (id: string) => {
    if (!cache.has(id)) cache.set(id, subjectAt(project, id, t));
    return cache.get(id);
  };
}

export function shotAt(project: Project, t: number): ShotClip | undefined {
  return project.timeline.clips.find((c): c is ShotClip => c.kind === "shot" && t >= c.start && t < c.end);
}

export function aspectRatio(project: Project): number {
  const [w, h] = project.aspect.split(":").map(Number);
  return w / (h || 1);
}
