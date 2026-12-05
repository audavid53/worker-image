// Bring a stored project up to the current model: the keyed camera (lib/camera.ts) and the
// short motion and pose lists (lib/motions.ts). Runs on every project read from the device or the
// cloud; a project already in the current shape passes through unchanged.
import { ACTION_MOTIONS, POSES, type ActionMotion, type CameraAngle, type CameraHeight, type CameraKey, type CameraParams, type Pose, type Project, type ShotSize } from "./types";

const MOTION_MAP: Record<string, ActionMotion> = {
  plant: "run",
  push: "walk",
  gesture: "talk",
  gather: "talk",
  stop: "point",
  wag: "point",
  shrug: "talk",
  protest: "talk",
  startle: "idle",
  take: "reach",
  place: "reach",
  catch: "reach",
  aim: "point",
  swing: "reach",
  type: "sit",
  tinker: "reach",
  spring: "jump",
  flail: "fall",
  lie: "idle",
  celebrate: "jump",
  slump: "idle",
};
const POSE_MAP: Record<string, Pose> = {
  "hands-on-hips": "stand",
  "hand-on-hip": "stand",
  "crossed-arms": "stand",
  "stop-hand": "point",
  "hand-to-head": "hands-up",
  aim: "point",
  ready: "crouch",
  "sit-reach": "sit",
  slump: "stand",
};

export const migrateMotion = (m: string): ActionMotion => ((ACTION_MOTIONS as readonly string[]).includes(m) ? (m as ActionMotion) : MOTION_MAP[m] ?? "idle");
export const migratePose = (p: string): Pose => ((POSES as readonly string[]).includes(p) ? (p as Pose) : POSE_MAP[p] ?? "stand");

interface OldFocus {
  subjectIds: string[];
}
interface OldParams {
  camera?: string;
  focus?: OldFocus;
  endFocus?: OldFocus;
  anchorId?: string;
  shoulder?: "left" | "right";
  size?: string;
  angle?: string;
  height?: string;
  motion?: string;
}

/** The six-camera parameters (C1–C6, focus, angle, height, size, motion) as camera keys. */
export function migrateCamera(old: OldParams): CameraParams {
  const size: ShotSize = ["extreme-wide", "wide", "full"].includes(old.size ?? "") ? "wide" : ["close", "extreme-close"].includes(old.size ?? "") ? "close" : "medium";
  const a = old.angle ?? "front";
  const angle: CameraAngle = a.startsWith("back") ? "back" : a === "left" || a === "right" ? "side" : "front";
  const side = a.includes("right") ? "right" : a.includes("left") ? "left" : undefined;
  const h = old.height ?? "eye";
  const height: CameraHeight = h === "ground" || h === "low" ? "low" : h === "high" || h === "overhead" ? "high" : "eye";
  const on = old.focus?.subjectIds ?? [];
  let first: CameraKey = { at: 0, on, angle, height, size, ...(side ? { side } : {}) };
  if ((old.camera === "C5" || old.camera === "C4") && old.anchorId && !on.includes(old.anchorId)) {
    first = { at: 0, on: [old.anchorId], look: on, angle: "back", height, size: old.camera === "C4" ? "close" : size, side: old.shoulder ?? "right" };
  }
  const keys: CameraKey[] = [first];
  const m = old.motion ?? "static";
  if (old.endFocus || (m !== "static" && m !== "handheld")) {
    const end: CameraKey = { ...first, at: 1, ...(old.endFocus ? { on: old.endFocus.subjectIds, look: undefined } : {}) };
    if (m === "dolly-in") end.size = size === "wide" ? "medium" : "close";
    if (m === "dolly-out") end.size = size === "close" ? "medium" : "wide";
    if (m === "crane-up") end.height = "high";
    if (m === "crane-down") end.height = "low";
    if (m === "arc-left" || m === "arc-right") end.angle = angle === "front" ? "side" : "front";
    keys.push(end);
  }
  return { keys, ...(m === "handheld" ? { handheld: true } : {}) };
}

export function migrateProject(p: Project): Project {
  for (const c of p.timeline?.clips ?? []) {
    if (c.kind === "shot" && !Array.isArray((c.params as Partial<CameraParams>)?.keys)) c.params = migrateCamera(c.params as unknown as OldParams);
    if (c.kind === "action") {
      c.motion = migrateMotion(c.motion);
      c.pose = migratePose(c.pose);
      if (c.sections) c.sections = c.sections.map((s) => ({ motion: migrateMotion(s.motion), pose: migratePose(s.pose) }));
    }
  }
  return p;
}
