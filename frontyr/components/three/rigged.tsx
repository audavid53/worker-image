"use client";
/* eslint-disable react-hooks/refs, react-hooks/immutability -- bones and materials are three.js objects driven imperatively in useFrame (idiomatic R3F). */
// Rigged characters from the library (public/characters/base-*.glb, shared with Aesyr Studio) and
// generated models (Tripo). The rigged bodies are posed by the same action rig as the block-out
// mannequin, so every motion, pose and path on the timeline works unchanged:
//   each mannequin joint's rotation is applied in character space on top of the bone's rest pose,
//   after a per-bone correction that turns the library's A-pose limbs to hang straight down.
// A clip with an animated GLB (UniMate / Blender / mocap) plays that animation instead.
import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { AnimationMixer, Bone, Box3, Euler, Group, Material, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3, type AnimationClip } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { ActionMotion, Blockout, Character, Pose, RigBody } from "@/lib/types";
import { actionRig, BlockBody } from "./mannequin";
import { rigFor, rigUrl } from "@/lib/rig";

export type BodyDriver = () => { motion: ActionMotion; pose: Pose; progress: number; speed: number; time: number; clip?: { url: string; time: number } };

export { rigFor, rigUrl };

type JointKey = "spine" | "head" | "lShoulder" | "lElbow" | "rShoulder" | "rElbow" | "lHip" | "lKnee" | "rHip" | "rKnee";
const BONE: Record<JointKey, string> = { spine: "Spine01", head: "Head", lShoulder: "L_Upperarm", lElbow: "L_Forearm", rShoulder: "R_Upperarm", rElbow: "R_Forearm", lHip: "L_Thigh", lKnee: "L_Calf", rHip: "R_Thigh", rKnee: "R_Calf" };
const PARENT: Record<JointKey, JointKey | null> = { spine: null, head: "spine", lShoulder: "spine", lElbow: "lShoulder", rShoulder: "spine", rElbow: "rShoulder", lHip: null, lKnee: "lHip", rHip: null, rKnee: "rHip" };
const ORDER: JointKey[] = ["spine", "head", "lShoulder", "lElbow", "rShoulder", "rElbow", "lHip", "lKnee", "rHip", "rKnee"];
/** The joint each limb bone points at (its rest direction is turned to hang straight down). */
const TIP: Record<string, string> = { L_Upperarm: "L_Forearm", L_Forearm: "L_Hand", R_Upperarm: "R_Forearm", R_Forearm: "R_Hand", L_Thigh: "L_Calf", L_Calf: "L_Foot", R_Thigh: "R_Calf", R_Calf: "R_Foot" };
const DOWN = new Vector3(0, -1, 0);

/* ───────── animated clips (UniMate / Blender / mocap GLBs) ───────── */

const clipCache = new Map<string, Promise<AnimationClip | null>>();
function loadClip(url: string) {
  if (!clipCache.has(url)) clipCache.set(url, new GLTFLoader().loadAsync(url).then((g) => g.animations[0] ?? null, () => null));
  return clipCache.get(url)!;
}
/** Plays an animated GLB's first clip on a model at a given time; returns false until it has loaded. */
function useClipPlayer(root: Object3D) {
  const mixer = useMemo(() => new AnimationMixer(root), [root]);
  const state = useRef<{ url?: string; clip?: AnimationClip | null }>({});
  return (clip?: { url: string; time: number }) => {
    if (!clip) {
      if (state.current.url) (mixer.stopAllAction(), (state.current = {}));
      return false;
    }
    if (state.current.url !== clip.url) {
      mixer.stopAllAction();
      state.current = { url: clip.url };
      loadClip(clip.url).then((c) => {
        if (state.current.url !== clip.url) return;
        state.current.clip = c;
        if (c) mixer.clipAction(c).play();
      });
    }
    const c = state.current.clip;
    if (!c) return false;
    mixer.setTime(Math.max(0, clip.time) % Math.max(0.01, c.duration));
    return true;
  };
}

/* ───────── materials ───────── */

function paint(root: Object3D, colors: { body: string; accent: string }, opacity: number, selected: boolean) {
  root.traverse((o) => {
    const m = (o as Mesh).material as Material | Material[] | undefined;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      const s = mat as MeshStandardMaterial;
      if (s.color && (s.name === "Base_Body" || s.name === "Base_Joint")) s.color.set(s.name === "Base_Joint" ? colors.accent : colors.body);
      s.transparent = opacity < 1;
      s.opacity = opacity;
      s.depthWrite = opacity >= 1;
      if (s.emissive) {
        s.emissive.set(selected ? "#7ab82b" : "#000000");
        s.emissiveIntensity = selected ? 0.3 : 0;
      }
    }
  });
}

function useOwnMaterials(root: Object3D) {
  useMemo(() => {
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((x) => x.clone()) : mesh.material.clone();
    });
  }, [root]);
}

/* ───────── rigged library body ───────── */

interface Rest {
  bones: Bone[]; // parents first
  restLocal: Map<Bone, Quaternion>;
  restWorld: Map<Bone, Quaternion>;
  correction: Map<Bone, Quaternion>;
  joint: Map<Bone, JointKey>;
  rootParent: Quaternion; // world rotation above the first bone (the armature)
  height: number;
}

function analyse(root: Object3D): Rest {
  root.updateMatrixWorld(true);
  const byName = new Map<string, Bone>();
  root.traverse((o) => (o as Bone).isBone && byName.set(o.name, o as Bone));
  const first = byName.get("Hip") ?? [...byName.values()][0];
  const bones: Bone[] = [];
  first?.traverse((o) => (o as Bone).isBone && bones.push(o as Bone));
  const restLocal = new Map<Bone, Quaternion>();
  const restWorld = new Map<Bone, Quaternion>();
  const correction = new Map<Bone, Quaternion>();
  const joint = new Map<Bone, JointKey>();
  for (const b of bones) {
    restLocal.set(b, b.quaternion.clone());
    restWorld.set(b, b.getWorldQuaternion(new Quaternion()));
  }
  for (const k of ORDER) {
    const b = byName.get(BONE[k]);
    if (!b) continue;
    joint.set(b, k);
    const tip = byName.get(TIP[b.name] ?? "");
    if (tip) {
      const dir = tip.getWorldPosition(new Vector3()).sub(b.getWorldPosition(new Vector3())).normalize();
      correction.set(b, new Quaternion().setFromUnitVectors(dir, DOWN));
    } else correction.set(b, new Quaternion());
  }
  const rootParent = first?.parent ? first.parent.getWorldQuaternion(new Quaternion()) : new Quaternion();
  const box = new Box3().setFromObject(root);
  return { bones, restLocal, restWorld, correction, joint, rootParent, height: Math.max(0.5, box.max.y - box.min.y) };
}

function RiggedBody({ body, blockout, opacity, selected, onSelect, driver }: { body: Exclude<RigBody, "none">; blockout: Blockout; opacity: number; selected: boolean; onSelect?: () => void; driver?: BodyDriver }) {
  const gltf = useGLTF(rigUrl(body));
  const model = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  useOwnMaterials(model);
  const rest = useMemo(() => analyse(model), [model]);
  const outer = useRef<Group>(null);
  const play = useClipPlayer(model);

  useEffect(() => paint(model, { body: blockout.color, accent: blockout.accent }, opacity, selected), [model, blockout.color, blockout.accent, opacity, selected]);

  const scratch = useMemo(() => ({ A: new Map<JointKey, Quaternion>(), cur: new Map<Bone, Quaternion>(), e: new Euler(), q: new Quaternion(), inv: new Quaternion() }), []);

  useFrame((state) => {
    const d = driver?.();
    const H = blockout.height;
    const s = H / rest.height;
    const w = blockout.build === "slim" ? 0.9 : blockout.build === "stocky" ? 1.12 : 1;
    if (outer.current) outer.current.scale.set(s * w, s, s * w);
    if (play(d?.clip)) {
      if (outer.current) (outer.current.position.y = 0), (outer.current.rotation.x = 0);
      return;
    }
    const rig = actionRig(d?.motion ?? "idle", d?.pose ?? "stand", d?.time ?? state.clock.elapsedTime, d?.progress ?? 0, d?.speed ?? 0);
    if (outer.current) {
      outer.current.position.y = rig.rootY * H;
      outer.current.rotation.x = rig.rootTilt;
    }
    // Character-space rotation of each joint, accumulated down the mannequin's hierarchy.
    const { A, cur, e, q, inv } = scratch;
    for (const k of ORDER) {
      const v = rig[k];
      const local = new Quaternion().setFromEuler(e.set(v[0], v[1], v[2]));
      const p = PARENT[k];
      A.set(k, p ? A.get(p)!.clone().multiply(local) : local);
    }
    cur.clear();
    for (const b of rest.bones) {
      const parentQ = (b.parent && cur.get(b.parent as Bone)) || rest.rootParent;
      const k = rest.joint.get(b);
      if (k) {
        const target = A.get(k)!.clone().multiply(rest.correction.get(b)!).multiply(rest.restWorld.get(b)!);
        b.quaternion.copy(inv.copy(parentQ).invert().multiply(target));
        cur.set(b, target);
      } else {
        b.quaternion.copy(rest.restLocal.get(b)!);
        cur.set(b, q.copy(parentQ).multiply(b.quaternion).clone());
      }
    }
  });

  return (
    <group ref={outer} onClick={(ev) => (ev.stopPropagation(), onSelect?.())}>
      <primitive object={model} />
    </group>
  );
}

/* ───────── generated models (Tripo) ───────── */

export function ModelBody({ url, height, size, opacity = 1, selected = false, onSelect, driver }: { url: string; height?: number; size?: [number, number, number]; opacity?: number; selected?: boolean; onSelect?: () => void; driver?: BodyDriver }) {
  const gltf = useGLTF(url);
  const model = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  useOwnMaterials(model);
  const fit = useMemo(() => {
    const box = new Box3().setFromObject(model);
    const dim = box.getSize(new Vector3());
    const k = size ? Math.min(size[0] / Math.max(0.01, dim.x), size[1] / Math.max(0.01, dim.y), size[2] / Math.max(0.01, dim.z)) : (height ?? 1.7) / Math.max(0.01, dim.y);
    return { k, y: -box.min.y * k, cx: -((box.min.x + box.max.x) / 2) * k, cz: -((box.min.z + box.max.z) / 2) * k };
  }, [model, height, size]);
  const play = useClipPlayer(model);
  const own = useMemo(() => (gltf.animations[0] ? new AnimationMixer(model) : null), [gltf.animations, model]);
  useEffect(() => {
    if (own && gltf.animations[0]) own.clipAction(gltf.animations[0]).play();
  }, [own, gltf.animations]);
  useEffect(() => {
    model.traverse((o) => {
      const m = (o as Mesh).material as MeshStandardMaterial | undefined;
      if (!m) return;
      m.transparent = opacity < 1;
      m.opacity = opacity;
      if (m.emissive) (m.emissive.set(selected ? "#7ab82b" : "#000000"), (m.emissiveIntensity = selected ? 0.25 : 0));
    });
  }, [model, opacity, selected]);
  useFrame(() => {
    const d = driver?.();
    if (play(d?.clip)) return;
    if (own && d) own.setTime(d.time); // a model that came with its own animation plays it on the timeline clock
  });
  return (
    <group position={[fit.cx, fit.y, fit.cz]} scale={fit.k} onClick={(ev) => (ev.stopPropagation(), onSelect?.())}>
      <primitive object={model} />
    </group>
  );
}

/* ───────── one entry point for any character ───────── */

/**
 * A character as the project draws it. Blocks (the default) are the colour-coded stand-ins a video
 * model reads best; "rigged" swaps in the character's generated model, or its rigged library body,
 * and falls back to blocks for anything without one (robots, creatures, props).
 */
export function CharacterBody({
  character,
  bodies = "blocks",
  opacity = 1,
  selected = false,
  onSelect,
  driver,
}: {
  character: Pick<Character, "blockout" | "model"> & { color?: string };
  bodies?: "blocks" | "rigged";
  opacity?: number;
  selected?: boolean;
  onSelect?: () => void;
  driver?: BodyDriver;
}) {
  const blocks = <BlockBody blockout={character.blockout} hair={character.color} opacity={opacity} selected={selected} onSelect={onSelect} driver={driver} />;
  if (bodies === "blocks") return blocks;
  if (character.model?.url) {
    return (
      <Suspense fallback={blocks}>
        <ModelBody url={character.model.url} height={character.blockout.height} opacity={opacity} selected={selected} onSelect={onSelect} driver={driver} />
      </Suspense>
    );
  }
  const rig = rigFor(character.blockout);
  if (!rig) return blocks;
  return (
    <Suspense fallback={blocks}>
      <RiggedBody body={rig} blockout={character.blockout} opacity={opacity} selected={selected} onSelect={onSelect} driver={driver} />
    </Suspense>
  );
}
