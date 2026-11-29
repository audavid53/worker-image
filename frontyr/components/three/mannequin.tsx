"use client";
/* eslint-disable react-hooks/refs -- joints are three.js objects driven imperatively in useFrame (idiomatic R3F); refs are never read to render JSX. */
// Block-out character: a mannequin made of easily replaceable primitives (see the reference image).
// Each body part is its own mesh in a joint hierarchy, so a rigged GLB or mocap clip can later
// replace it without touching the timeline — actions only drive joint angles.
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import type { ActionMotion, Blockout, Pose } from "@/lib/types";

type Joint = [number, number, number];
interface Rig {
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
  rootY: number; // metres
  rootTilt: number; // rad around x (lying, falling)
}

const Z: Joint = [0, 0, 0];
const base = (): Rig => ({ spine: Z, head: Z, lShoulder: [0, 0, 0.12], lElbow: Z, rShoulder: [0, 0, -0.12], rElbow: Z, lHip: Z, lKnee: Z, rHip: Z, rKnee: Z, rootY: 0, rootTilt: 0 });

export const POSE_RIGS: Record<Pose, Partial<Rig>> = {
  stand: {},
  "arms-out": { lShoulder: [0, 0, 1.35], rShoulder: [0, 0, -1.35] },
  "hands-on-hips": { lShoulder: [0, 0, 0.7], lElbow: [0, 0, -1.6], rShoulder: [0, 0, -0.7], rElbow: [0, 0, 1.6] },
  "hand-on-hip": { lShoulder: [0, 0, 0.7], lElbow: [0, 0, -1.6] },
  "stop-hand": { rShoulder: [-1.45, 0, -0.15], spine: [-0.05, 0, 0] },
  "hands-up": { lShoulder: [-0.6, 0, 1.2], lElbow: [-1.4, 0, 0], rShoulder: [-0.6, 0, -1.2], rElbow: [-1.4, 0, 0], spine: [-0.15, 0, 0] },
  "hand-to-head": { rShoulder: [-0.3, 0, -2.2], rElbow: [0, 0, 1.9], head: [0, 0, 0.15] },
  aim: { lShoulder: [-1.55, 0, 0.1], rShoulder: [-1.5, 0, -0.1], rElbow: [-2.2, 0, 0], spine: [0, 0.3, 0] },
  ready: { lHip: [-0.5, 0, 0], rHip: [-0.5, 0, 0], lKnee: [0.8, 0, 0], rKnee: [0.8, 0, 0], spine: [0.25, 0, 0], rootY: -0.1, lShoulder: [-0.6, 0, 0.2], rShoulder: [-0.6, 0, -0.2], lElbow: [-1, 0, 0], rElbow: [-1, 0, 0] },
  "crossed-arms": { lShoulder: [-0.9, 0.5, 0.2], lElbow: [0, -1.6, 0], rShoulder: [-0.9, -0.5, -0.2], rElbow: [0, 1.6, 0] },
  point: { rShoulder: [-1.5, 0, -0.1], rElbow: [0, 0, 0] },
  reach: { lShoulder: [-1.2, 0, 0.15], rShoulder: [-1.2, 0, -0.15], lElbow: [-0.2, 0, 0], rElbow: [-0.2, 0, 0], spine: [0.25, 0, 0] },
  sit: { lHip: [-1.5, 0, 0], rHip: [-1.5, 0, 0], lKnee: [1.5, 0, 0], rKnee: [1.5, 0, 0], rootY: -0.42 },
  "sit-reach": { lHip: [-1.5, 0, 0], rHip: [-1.5, 0, 0], lKnee: [1.5, 0, 0], rKnee: [1.5, 0, 0], rootY: -0.42, lShoulder: [-1.3, 0, 0.15], rShoulder: [-1.3, 0, -0.15], spine: [0.3, 0, 0] },
  crouch: { lHip: [-1.1, 0, 0], rHip: [-1.1, 0, 0], lKnee: [1.9, 0, 0], rKnee: [1.9, 0, 0], spine: [0.4, 0, 0], rootY: -0.35 },
  lie: { rootTilt: -Math.PI / 2, rootY: 0.18, lShoulder: [0, 0, 0.5], rShoulder: [0, 0, -0.5] },
  slump: { spine: [0.5, 0, 0], head: [0.35, 0, 0], lShoulder: [0.1, 0, 0.05], rShoulder: [0.1, 0, -0.05], rootY: -0.03 },
};

const add = (a: Joint, b: Joint): Joint => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Ease out with a small overshoot past 1 (arms landing, hands snapping up). */
const backOut = (x: number) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);

/** Procedural action layer on top of the pose: time-based joint offsets. */
export function actionRig(motion: ActionMotion, pose: Pose, t: number, progress: number, speed: number): Rig {
  const r: Rig = { ...base(), ...POSE_RIGS[pose] };
  const s = Math.sin(t * (motion === "run" ? 11 : 7));
  switch (motion) {
    case "walk":
    case "push":
    case "run": {
      const amp = motion === "run" ? 0.9 : 0.55;
      const k = Math.min(1, speed / (motion === "run" ? 2.5 : 1.2) + 0.25);
      r.lHip = [s * amp * k, 0, 0];
      r.rHip = [-s * amp * k, 0, 0];
      r.lKnee = [Math.max(0, -s) * amp * 1.2 * k, 0, 0];
      r.rKnee = [Math.max(0, s) * amp * 1.2 * k, 0, 0];
      if (pose === "stand") {
        r.lShoulder = [-s * amp * 0.8 * k, 0, 0.12];
        r.rShoulder = [s * amp * 0.8 * k, 0, -0.12];
      }
      r.rootY = Math.abs(s) * 0.04 * k;
      if (motion === "run") r.spine = [0.18, 0, 0];
      if (motion === "push") {
        r.lShoulder = [-1.2, 0, 0.15];
        r.rShoulder = [-1.2, 0, -0.15];
        r.lElbow = r.rElbow = [-0.4, 0, 0];
        r.spine = [0.2, 0, 0];
      }
      break;
    }
    case "plant": {
      // Arms fling out with a little overshoot as the feet plant.
      const e = backOut(Math.min(1, progress * 4));
      r.lShoulder = [0, 0, 1.35 * e];
      r.rShoulder = [0, 0, -1.35 * e];
      r.lHip = [0, 0, 0.18 * e];
      r.rHip = [0, 0, -0.18 * e];
      break;
    }
    case "gather": {
      const k = Math.sin(Math.min(1, progress) * Math.PI);
      r.lShoulder = [-0.8 * k, 0, 1.35 - 0.7 * k];
      r.rShoulder = [-0.8 * k, 0, -1.35 + 0.7 * k];
      break;
    }
    case "stop":
      r.rShoulder = [-1.45 + Math.sin(t * 12) * 0.08, 0, -0.15];
      r.spine = [-0.05, 0, 0];
      break;
    case "wag":
      r.rShoulder = [-1.1, 0, -0.3];
      r.rElbow = [-1.2, 0, Math.sin(t * 10) * 0.25];
      r.head = [0, Math.sin(t * 5) * 0.12, 0];
      break;
    case "shrug": {
      const k = Math.min(1, progress * 2.5);
      r.rShoulder = [-0.3 * k, 0, -2.2 * k];
      r.rElbow = [0, 0, 1.9 * k];
      r.head = [0, 0, 0.15 * k];
      break;
    }
    case "protest": {
      const k = Math.sin(Math.min(1, progress * 1.5) * Math.PI * 0.5);
      r.spine = [-0.2 * k, 0, 0.1 * k];
      r.rShoulder = [-0.6 * k, 0, -2.1 * k];
      r.rElbow = [-0.5 * k, 0, 0];
      break;
    }
    case "startle": {
      const k = backOut(Math.min(1, progress * 5));
      r.lShoulder = [-0.6 * k, 0, 1.2 * k];
      r.rShoulder = [-0.6 * k, 0, -1.2 * k];
      r.lElbow = r.rElbow = [-1.4 * k, 0, 0];
      r.spine = [-0.2 * k, 0, 0];
      r.rootY = -0.03 * k;
      break;
    }
    case "take":
    case "place": {
      const e = Math.sin(Math.min(1, progress) * Math.PI);
      r.rShoulder = add(r.rShoulder, [(motion === "take" ? -1.3 : -1.0) * e, 0, 0]);
      r.spine = add(r.spine, [(motion === "take" ? 0.2 : 0.35) * e, 0, 0]);
      break;
    }
    case "catch": {
      const k = backOut(Math.min(1, progress * 6));
      r.rShoulder = [-1.9 * k, 0, -0.2];
      r.rElbow = [-0.5 * k, 0, 0];
      break;
    }
    case "aim":
      Object.assign(r, POSE_RIGS.aim);
      r.rElbow = [-2.2 + Math.sin(t * 9) * 0.03, 0, 0];
      break;
    case "swing": {
      Object.assign(r, POSE_RIGS.ready);
      const a = Math.sin(progress * Math.PI * 2);
      r.rShoulder = [-1.0, 0, -0.6 - 0.8 * a];
      r.spine = [0.25, 0.5 * a, 0];
      break;
    }
    case "type":
      r.lShoulder = [-0.5, 0, 0.15];
      r.rShoulder = [-0.5, 0, -0.15];
      r.lElbow = [-1.4 + Math.sin(t * 14) * 0.05, 0, 0];
      r.rElbow = [-1.4 - Math.sin(t * 13) * 0.05, 0, 0];
      r.head = [0.2, 0, 0];
      break;
    case "tinker":
      r.lShoulder = [-1.0, 0, 0.2];
      r.rShoulder = [-1.0, 0, -0.2];
      r.lElbow = r.rElbow = [-1.2, 0, 0];
      r.spine = [0.15, 0, 0];
      r.head = [0.1, Math.sin(t * 2) * 0.2, 0];
      break;
    case "spring": {
      // Crouch for the first third, then extend and reach up and forward.
      const c = progress < 0.35 ? Math.sin((progress / 0.35) * Math.PI * 0.5) : Math.max(0, 1 - (progress - 0.35) * 5);
      const up = progress < 0.35 ? 0 : Math.min(1, (progress - 0.35) * 4);
      r.lHip = r.rHip = [-1.1 * c, 0, 0];
      r.lKnee = r.rKnee = [1.9 * c, 0, 0];
      r.spine = [0.4 * c + 0.3 * up, 0, 0];
      r.rootY = -0.3 * c;
      r.lShoulder = [-2.6 * up + 0.6 * c, 0, 0.2];
      r.rShoulder = [-2.6 * up + 0.6 * c, 0, -0.2];
      break;
    }
    case "flail":
      r.lShoulder = [Math.sin(t * 12) * 1.2, 0, 1.6 + Math.sin(t * 9) * 0.6];
      r.rShoulder = [Math.cos(t * 11) * 1.2, 0, -1.6 - Math.sin(t * 8) * 0.6];
      r.lHip = [Math.sin(t * 10) * 0.6, 0, 0.2];
      r.rHip = [-Math.sin(t * 10) * 0.6, 0, -0.2];
      r.lKnee = [Math.max(0, Math.sin(t * 10)) * 0.9, 0, 0];
      r.rKnee = [Math.max(0, -Math.sin(t * 10)) * 0.9, 0, 0];
      break;
    case "talk":
      r.head = add(r.head, [Math.sin(t * 5) * 0.08, Math.sin(t * 2.3) * 0.1, 0]);
      r.rShoulder = add(r.rShoulder, [-0.3 - Math.sin(t * 3) * 0.2, 0, 0]);
      r.rElbow = add(r.rElbow, [-0.6, 0, 0]);
      break;
    case "gesture":
      r.lShoulder = add(r.lShoulder, [-0.5 + Math.sin(t * 3) * 0.3, 0, 0.6]);
      r.rShoulder = add(r.rShoulder, [-0.5 - Math.sin(t * 3) * 0.3, 0, -0.6]);
      r.lElbow = [-0.6, 0, 0];
      r.rElbow = [-0.6, 0, 0];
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
    case "jump": {
      const h = Math.sin(Math.min(1, progress) * Math.PI);
      r.rootY = h * 0.7;
      r.lHip = r.rHip = [-0.6 * h, 0, 0];
      r.lKnee = r.rKnee = [1.0 * h, 0, 0];
      r.lShoulder = [-2.4 * h, 0, 0.2];
      r.rShoulder = [-2.4 * h, 0, -0.2];
      break;
    }
    case "fall": {
      const f = Math.min(1, progress * 1.6);
      r.rootTilt = -f * (Math.PI / 2);
      r.rootY = 0.18 * f;
      r.lShoulder = [-1.2 * (1 - f), 0, 1.2];
      r.rShoulder = [-1.2 * (1 - f), 0, -1.2];
      break;
    }
    case "lie":
      Object.assign(r, POSE_RIGS.lie);
      break;
    case "celebrate":
      r.lShoulder = [0, 0, 2.6 + Math.sin(t * 8) * 0.2];
      r.rShoulder = [0, 0, -2.6 - Math.sin(t * 8) * 0.2];
      r.rootY = Math.abs(Math.sin(t * 8)) * 0.12;
      break;
    case "slump":
      Object.assign(r, POSE_RIGS.slump);
      break;
    case "idle":
    default:
      r.spine = add(r.spine, [Math.sin(t * 1.6) * 0.02, 0, 0]);
  }
  return r;
}

export function Mannequin({
  blockout,
  motion = "idle",
  pose = "stand",
  progress = 0,
  speed = 0,
  time,
  opacity = 1,
  selected = false,
  onSelect,
  driver,
}: {
  blockout: Blockout;
  motion?: ActionMotion;
  pose?: Pose;
  progress?: number;
  speed?: number;
  /** Externally driven time (timeline). When omitted, animates with the clock (previews). */
  time?: number;
  opacity?: number;
  selected?: boolean;
  onSelect?: () => void;
  /** Per-frame animation source (timeline playback) — avoids re-rendering React at 60 fps. */
  driver?: () => { motion: ActionMotion; pose: Pose; progress: number; speed: number; time: number };
}) {
  const H = blockout.height;
  const w = blockout.build === "slim" ? 0.8 : blockout.build === "stocky" ? 1.25 : 1;
  const robot = blockout.kind === "robot";
  const prop = blockout.kind === "prop";

  // Proportions (fractions of height)
  const dims = useMemo(() => {
    const head = H * (robot ? 0.2 : 0.17);
    const leg = H * 0.46;
    const torso = H * 0.34;
    return {
      head,
      leg,
      torso,
      hipY: leg,
      shoulderY: leg + torso * 0.92,
      torsoW: H * 0.23 * w,
      torsoD: H * 0.14 * w,
      armL: H * 0.36,
      limb: H * 0.055 * w,
    };
  }, [H, w, robot]);

  // One ref map filled by stable callback refs; joints are driven imperatively in useFrame.
  type JointName = "root" | "spine" | "head" | "lS" | "lE" | "rS" | "rE" | "lH" | "lK" | "rH" | "rK";
  const joints = useRef<Partial<Record<JointName, Group | null>>>({});
  const bind = useMemo(() => {
    const names: JointName[] = ["root", "spine", "head", "lS", "lE", "rS", "rE", "lH", "lK", "rH", "rK"];
    return Object.fromEntries(names.map((n) => [n, (g: Group | null) => void (joints.current[n] = g)])) as Record<JointName, (g: Group | null) => void>;
  }, []);

  useFrame((state) => {
    const d = driver?.();
    const t = d?.time ?? time ?? state.clock.elapsedTime;
    const rig = d ? actionRig(d.motion, d.pose, t, d.progress, d.speed) : actionRig(motion, pose, t, progress, speed);
    const j = joints.current;
    const set = (g: Group | null | undefined, v: Joint) => g?.rotation.set(v[0], v[1], v[2]);
    set(j.spine, rig.spine);
    set(j.head, rig.head);
    set(j.lS, rig.lShoulder);
    set(j.lE, rig.lElbow);
    set(j.rS, rig.rShoulder);
    set(j.rE, rig.rElbow);
    set(j.lH, rig.lHip);
    set(j.lK, rig.lKnee);
    set(j.rH, rig.rHip);
    set(j.rK, rig.rKnee);
    if (j.root) {
      j.root.position.y = rig.rootY * H;
      j.root.rotation.x = rig.rootTilt;
    }
  });

  const mat = (color: string, extra?: { emissive?: string }) => (
    <meshStandardMaterial
      color={color}
      roughness={robot ? 0.35 : 0.6}
      metalness={robot ? 0.25 : 0.02}
      transparent={opacity < 1}
      opacity={opacity}
      emissive={selected ? "#7ab82b" : extra?.emissive ?? "#000"}
      emissiveIntensity={selected ? 0.3 : extra?.emissive ? 0.9 : 0}
    />
  );

  if (prop) {
    return (
      <group onClick={(e) => (e.stopPropagation(), onSelect?.())}>
        <mesh position={[0, H / 2, 0]} castShadow>
          <boxGeometry args={[H * 0.6, H, H * 0.6]} />
          {mat(blockout.color)}
        </mesh>
      </group>
    );
  }

  const { head, leg, torso, hipY, shoulderY, torsoW, torsoD, armL, limb } = dims;
  const Limb = ({ length, r, color }: { length: number; r: number; color: string }) =>
    robot ? (
      <mesh position={[0, -length / 2, 0]} castShadow>
        <boxGeometry args={[r * 2, length, r * 2]} />
        {mat(color)}
      </mesh>
    ) : (
      <mesh position={[0, -length / 2, 0]} castShadow>
        <capsuleGeometry args={[r, Math.max(0.01, length - r * 2), 6, 12]} />
        {mat(color)}
      </mesh>
    );

  const eyeCount = Math.max(0, Math.min(5, blockout.eyes));
  const eyes = Array.from({ length: eyeCount }, (_, i) => (i - (eyeCount - 1) / 2) * head * 0.28);

  return (
    <group
      ref={bind.root}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.();
      }}
    >
      {/* Legs */}
      {[1, -1].map((side) => (
        <group key={side} ref={side === 1 ? bind.lH : bind.rH} position={[side * torsoW * 0.27, hipY, 0]}>
          <Limb length={leg * 0.5} r={limb * 1.1} color={blockout.color} />
          <group ref={side === 1 ? bind.lK : bind.rK} position={[0, -leg * 0.5, 0]}>
            <Limb length={leg * 0.5} r={limb} color={blockout.color} />
            <mesh position={[0, -leg * 0.5 + limb * 0.4, limb * 1.2]} castShadow>
              <boxGeometry args={[limb * 2.2, limb * 1.2, limb * 3.6]} />
              {mat(blockout.accent)}
            </mesh>
          </group>
        </group>
      ))}
      {/* Spine / torso */}
      <group ref={bind.spine} position={[0, hipY, 0]}>
        <mesh position={[0, torso / 2, 0]} castShadow>
          {blockout.body === "box" ? (
            <boxGeometry args={[torsoW, torso, torsoD]} />
          ) : blockout.body === "cylinder" ? (
            <cylinderGeometry args={[torsoW / 2, torsoW / 2.3, torso, 20]} />
          ) : (
            <capsuleGeometry args={[torsoW / 2, Math.max(0.01, torso - torsoW), 8, 16]} />
          )}
          {mat(blockout.color)}
        </mesh>
        {/* accent belt */}
        <mesh position={[0, torso * 0.08, 0]}>
          <cylinderGeometry args={[torsoW * 0.53, torsoW * 0.53, torso * 0.08, 20]} />
          {mat(blockout.accent)}
        </mesh>
        {/* Arms */}
        {[1, -1].map((side) => (
          <group key={side} ref={side === 1 ? bind.lS : bind.rS} position={[side * (torsoW / 2 + limb), shoulderY - hipY, 0]}>
            <Limb length={armL * 0.5} r={limb} color={blockout.color} />
            <group ref={side === 1 ? bind.lE : bind.rE} position={[0, -armL * 0.5, 0]}>
              <Limb length={armL * 0.45} r={limb * 0.9} color={blockout.color} />
              <mesh position={[0, -armL * 0.48, 0]} castShadow>
                <sphereGeometry args={[limb * 1.25, 12, 10]} />
                {mat(blockout.accent)}
              </mesh>
            </group>
          </group>
        ))}
        {/* Head */}
        <group ref={bind.head} position={[0, torso + head * 0.15, 0]}>
          <mesh position={[0, head * 0.55, 0]} castShadow>
            {blockout.head === "box" ? (
              <boxGeometry args={[head * 0.95, head, head * 0.9]} />
            ) : blockout.head === "capsule" ? (
              <capsuleGeometry args={[head * 0.42, head * 0.25, 8, 16]} />
            ) : (
              <sphereGeometry args={[head * 0.55, 24, 18]} />
            )}
            {mat(blockout.color)}
          </mesh>
          {eyes.map((x, i) => (
            <mesh key={i} position={[x, head * 0.62, head * (blockout.head === "box" ? 0.46 : 0.5)]}>
              <sphereGeometry args={[head * (eyeCount === 1 ? 0.16 : 0.1), 12, 10]} />
              {mat(robot ? blockout.accent : "#1f2937", { emissive: robot ? blockout.accent : undefined })}
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}
