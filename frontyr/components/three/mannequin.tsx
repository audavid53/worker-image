"use client";
// Block bodies: the default stand-in for every character (docs/reference-oner-blockout.md).
// Two boxes coded by side, the convention a video model reads facing from:
//   front RED · sides GREEN · back BLACK · a cap on the head in the character's hair colour.
// The action rig below poses the rigged library bodies (components/three/rigged.tsx); block
// bodies only change posture, as in the reference film.
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MeshStandardMaterial, type Group, type Mesh } from "three";
import type { ActionMotion, Blockout, Pose } from "@/lib/types";

type Joint = [number, number, number];
export interface Rig {
  spine: Joint;
  head: Joint;
  lShoulder: Joint;
  lElbow: Joint;
  rShoulder: Joint;
  rElbow: Joint;
  lHip: Joint;
  lKnee: Joint;
  rHip: Joint;
  rKnee: Joint;
  rootY: number; // fraction of height
  rootTilt: number; // rad around x (lying, falling)
}

const Z: Joint = [0, 0, 0];
const base = (): Rig => ({ spine: Z, head: Z, lShoulder: [0, 0, 0.1], lElbow: Z, rShoulder: [0, 0, -0.1], rElbow: Z, lHip: Z, lKnee: Z, rHip: Z, rKnee: Z, rootY: 0, rootTilt: 0 });

export const POSE_RIGS: Record<Pose, Partial<Rig>> = {
  stand: {},
  sit: { lHip: [-1.5, 0, 0], rHip: [-1.5, 0, 0], lKnee: [1.5, 0, 0], rKnee: [1.5, 0, 0], rootY: -0.42, lShoulder: [-0.5, 0, 0.1], rShoulder: [-0.5, 0, -0.1], lElbow: [-0.6, 0, 0], rElbow: [-0.6, 0, 0] },
  crouch: { lHip: [-1.1, 0, 0], rHip: [-1.1, 0, 0], lKnee: [1.9, 0, 0], rKnee: [1.9, 0, 0], spine: [0.4, 0, 0], rootY: -0.35, lShoulder: [-0.6, 0, 0.15], rShoulder: [-0.6, 0, -0.15] },
  kneel: { lHip: [-1.5, 0, 0], lKnee: [1.5, 0, 0], rHip: [0, 0, 0], rKnee: [1.55, 0, 0], rootY: -0.23, spine: [0.1, 0, 0], lShoulder: [-0.4, 0, 0.1], lElbow: [-0.9, 0, 0] },
  lie: { rootTilt: -Math.PI / 2, rootY: 0.1, lShoulder: [0, 0, 0.4], rShoulder: [0, 0, -0.4] },
  "arms-out": { lShoulder: [0, 0, 1.35], rShoulder: [0, 0, -1.35], lHip: [0, 0, 0.15], rHip: [0, 0, -0.15] },
  "hands-up": { lShoulder: [-0.6, 0, 1.2], lElbow: [-1.4, 0, 0], rShoulder: [-0.6, 0, -1.2], rElbow: [-1.4, 0, 0], spine: [-0.12, 0, 0] },
  point: { rShoulder: [-1.5, 0, -0.1] },
  reach: { lShoulder: [-1.2, 0, 0.15], rShoulder: [-1.2, 0, -0.15], lElbow: [-0.2, 0, 0], rElbow: [-0.2, 0, 0], spine: [0.25, 0, 0] },
};

/** A rider's stance: knees soft, arms a little out for balance. */
const RIDE: Partial<Rig> = { lHip: [-0.35, 0, 0.05], rHip: [-0.35, 0, -0.05], lKnee: [0.65, 0, 0], rKnee: [0.65, 0, 0], spine: [0.18, 0, 0], rootY: -0.06, lShoulder: [-0.2, 0, 0.55], rShoulder: [-0.2, 0, -0.55], lElbow: [-0.5, 0, 0], rElbow: [-0.5, 0, 0] };

const add = (a: Joint, b: Joint): Joint => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Joint angles for a motion played over a pose at time t (progress 0..1 through the action). */
export function actionRig(motion: ActionMotion, pose: Pose, t: number, progress: number, speed: number): Rig {
  const r: Rig = { ...base(), ...(POSE_RIGS[pose] ?? {}) };
  switch (motion) {
    case "walk":
    case "run": {
      const s = Math.sin(t * (motion === "run" ? 11 : 7));
      const amp = motion === "run" ? 0.9 : 0.55;
      const k = Math.min(1, speed / (motion === "run" ? 2.5 : 1.2) + 0.25);
      r.lHip = [s * amp * k, 0, 0];
      r.rHip = [-s * amp * k, 0, 0];
      r.lKnee = [Math.max(0, -s) * amp * 1.2 * k, 0, 0];
      r.rKnee = [Math.max(0, s) * amp * 1.2 * k, 0, 0];
      if (pose === "stand") {
        r.lShoulder = [-s * amp * 0.8 * k, 0, 0.1];
        r.rShoulder = [s * amp * 0.8 * k, 0, -0.1];
      }
      r.rootY = Math.abs(s) * 0.03 * k;
      if (motion === "run") r.spine = [0.18, 0, 0];
      break;
    }
    case "ride":
      Object.assign(r, RIDE);
      r.spine = add(RIDE.spine!, [0, Math.sin(t * 1.3) * 0.05, 0]);
      break;
    case "talk":
      r.head = add(r.head, [Math.sin(t * 5) * 0.08, Math.sin(t * 2.3) * 0.1, 0]);
      r.rShoulder = add(r.rShoulder, [-0.3 - Math.sin(t * 3) * 0.2, 0, 0]);
      r.rElbow = add(r.rElbow, [-0.6, 0, 0]);
      break;
    case "point":
      r.rShoulder = [-1.5, 0, -0.1];
      break;
    case "reach": {
      const e = Math.sin(Math.min(1, progress * 2) * Math.PI * 0.5);
      r.rShoulder = add(r.rShoulder, [-1.3 * e, 0, 0]);
      r.spine = add(r.spine, [0.25 * e, 0, 0]);
      break;
    }
    case "turn":
      r.head = add(r.head, [0, Math.sin(progress * Math.PI) * 0.5, 0]);
      break;
    case "sit":
      Object.assign(r, POSE_RIGS.sit);
      break;
    case "kneel": {
      const k = Math.min(1, progress * 2.5);
      const kn = POSE_RIGS.kneel;
      r.lHip = [kn.lHip![0] * k, 0, 0];
      r.lKnee = [kn.lKnee![0] * k, 0, 0];
      r.rKnee = [kn.rKnee![0] * k, 0, 0];
      r.rootY = kn.rootY! * k;
      break;
    }
    case "jump": {
      const h = Math.sin(Math.min(1, progress) * Math.PI);
      r.rootY = h * 0.4;
      r.lHip = r.rHip = [-0.6 * h, 0, 0];
      r.lKnee = r.rKnee = [1.0 * h, 0, 0];
      r.lShoulder = [-2.4 * h, 0, 0.2];
      r.rShoulder = [-2.4 * h, 0, -0.2];
      break;
    }
    case "fall": {
      const f = Math.min(1, progress * 1.6);
      r.rootTilt = -f * (Math.PI / 2);
      r.rootY = 0.1 * f;
      r.lShoulder = [-1.2 * (1 - f), 0, 1.2];
      r.rShoulder = [-1.2 * (1 - f), 0, -1.2];
      break;
    }
    case "idle":
    default:
      r.spine = add(r.spine, [Math.sin(t * 1.6) * 0.02, 0, 0]);
  }
  return r;
}

/* ───────────────────────── Block body ───────────────────────── */

export const BLOCK_COLORS = { front: "#b3141e", side: "#2e9d43", back: "#151515", top: "#7d1219", bottom: "#222222" };

/** One material per face, in BoxGeometry order: +x (left side), −x (right side), +y top, −y bottom, +z front, −z back. */
function faceMaterials(top: string, opacity: number, selected: boolean): MeshStandardMaterial[] {
  const m = (color: string) =>
    new MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, transparent: opacity < 1, opacity, depthWrite: opacity >= 1, emissive: selected ? "#7ab82b" : "#000000", emissiveIntensity: selected ? 0.3 : 0 });
  return [m(BLOCK_COLORS.side), m(BLOCK_COLORS.side), m(top), m(BLOCK_COLORS.bottom), m(BLOCK_COLORS.front), m(BLOCK_COLORS.back)];
}

/** The posture a block body takes: a lower, shorter slab for sit, kneel and crouch (fractions of height). */
const POSTURE: Record<"stand" | "sit" | "kneel" | "crouch" | "lie", { y: number; h: number; tilt: number }> = {
  stand: { y: 0, h: 0.8, tilt: 0 },
  sit: { y: 0.26, h: 0.38, tilt: -0.06 },
  kneel: { y: 0, h: 0.6, tilt: 0.04 },
  crouch: { y: 0, h: 0.5, tilt: 0.3 },
  lie: { y: 0, h: 0.8, tilt: 0 },
};
/** Arm blocks appear only for gestures (rotation x forward/up, z out to the side). */
const ARMS: Partial<Record<string, { l?: [number, number]; r?: [number, number] }>> = {
  point: { r: [-1.5, 0] },
  reach: { l: [-1.3, 0.1], r: [-1.3, -0.1] },
  "arms-out": { l: [0, 1.4], r: [0, -1.4] },
  "hands-up": { l: [-2.9, 0.2], r: [-2.9, -0.2] },
};

/**
 * A block body as the reference film draws it: one body slab and one head cube with a hair cap,
 * coded front red, sides green, back black. No limbs: posture changes the slab, an arm block shows
 * only for a gesture, and the video model animates the rest. A held prop floats where the hands are.
 */
export function BlockBody({
  blockout,
  hair = "#e0a030",
  opacity = 1,
  selected = false,
  onSelect,
  driver,
}: {
  blockout: Blockout;
  /** Top of the head: the character's hair (or UI) colour, so blocks can be told apart. */
  hair?: string;
  opacity?: number;
  selected?: boolean;
  onSelect?: () => void;
  /** Per-frame animation source (timeline playback); without one the body idles on the clock. */
  driver?: () => { motion: ActionMotion; pose: Pose; progress: number; speed: number; time: number };
}) {
  const H = blockout.height;
  const w = blockout.build === "slim" ? 0.85 : blockout.build === "stocky" ? 1.25 : 1;
  const mats = useMemo(() => faceMaterials(BLOCK_COLORS.top, opacity, selected), [opacity, selected]);
  const cap = useMemo(() => faceMaterials(hair, opacity, selected).map((m, i) => (i === 3 ? m : (m.color.set(hair), m))), [hair, opacity, selected]);
  const bw = H * 0.34 * w;
  const bd = H * 0.22 * w;
  const headS = H * 0.15;
  const armW = H * 0.07 * w;
  const armL = H * 0.36;

  const root = useRef<Group>(null);
  const tilt = useRef<Group>(null);
  const body = useRef<Mesh>(null);
  const lap = useRef<Mesh>(null);
  const head = useRef<Group>(null);
  const lArm = useRef<Group>(null);
  const rArm = useRef<Group>(null);

  useFrame((state) => {
    const d = driver?.();
    const motion = d?.motion ?? "idle";
    const pose = d?.pose ?? "stand";
    const t = d?.time ?? state.clock.elapsedTime;
    const progress = d?.progress ?? 0;
    const name = motion === "sit" ? "sit" : motion === "kneel" ? "kneel" : pose === "sit" || pose === "kneel" || pose === "crouch" || pose === "lie" ? pose : "stand";
    const p = POSTURE[name];
    // Jumps lift the whole body, falls tip it over, a lying body is flat on its back.
    let lift = 0;
    let tip = name === "lie" ? -Math.PI / 2 : 0;
    if (motion === "jump") lift = Math.sin(Math.min(1, progress) * Math.PI) * 0.35 * H;
    if (motion === "fall") tip = -Math.min(1, progress * 1.6) * (Math.PI / 2);
    if (root.current) {
      root.current.position.y = lift + (tip ? (bd / 2) * Math.abs(Math.sin(tip)) : 0);
      root.current.rotation.x = tip;
    }
    if (tilt.current) tilt.current.rotation.x = p.tilt;
    if (body.current) {
      body.current.scale.set(bw, p.h * H, bd);
      body.current.position.y = p.y * H + (p.h * H) / 2;
    }
    if (lap.current) lap.current.visible = name === "sit";
    if (head.current) {
      head.current.position.y = (p.y + p.h) * H + headS / 2;
      // Talking nods the head a little; a turn glances round. Nothing else moves.
      head.current.rotation.set(motion === "talk" ? Math.sin(t * 5) * 0.08 : 0, motion === "turn" ? Math.sin(progress * Math.PI) * 0.5 : 0, 0);
    }
    const g = ARMS[motion === "point" || motion === "reach" ? motion : pose];
    const shoulder = (p.y + p.h * 0.92) * H;
    for (const [ref, v] of [
      [lArm, g?.l],
      [rArm, g?.r],
    ] as const) {
      if (!ref.current) continue;
      ref.current.visible = !!v;
      ref.current.position.y = shoulder;
      if (v) ref.current.rotation.set(v[0], 0, v[1]);
    }
  });

  if (blockout.kind === "prop") {
    return (
      <group onClick={(e) => (e.stopPropagation(), onSelect?.())}>
        <mesh position={[0, H / 2, 0]} material={mats} castShadow>
          <boxGeometry args={[H * 0.6, H, H * 0.6]} />
        </mesh>
      </group>
    );
  }

  return (
    <group ref={root} onClick={(e) => (e.stopPropagation(), onSelect?.())}>
      <group ref={tilt}>
        <mesh ref={body} material={mats} castShadow>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
        <mesh ref={lap} position={[0, H * 0.26 + H * 0.06, bd * 0.5 + H * 0.12]} material={mats} castShadow visible={false}>
          <boxGeometry args={[bw, H * 0.12, H * 0.26]} />
        </mesh>
        <group ref={head}>
          <mesh material={mats} castShadow>
            <boxGeometry args={[headS, headS, headS]} />
          </mesh>
          <mesh position={[0, headS * 0.5 + headS * 0.12, -headS * 0.04]} material={cap} castShadow>
            <boxGeometry args={[headS * 0.78, headS * 0.24, headS * 0.82]} />
          </mesh>
        </group>
        {[1, -1].map((side) => (
          <group key={side} ref={side === 1 ? lArm : rArm} position={[side * (bw / 2 + armW / 2), 0, 0]} visible={false}>
            <mesh position={[0, -armL / 2, 0]} material={mats} castShadow>
              <boxGeometry args={[armW, armL, armW]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}
