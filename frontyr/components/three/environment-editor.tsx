"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, GizmoHelper, GizmoViewport, OrbitControls, PivotControls } from "@react-three/drei";
import { Euler, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { Character, Environment, PlateCamera, SceneObject, Vec3 } from "@/lib/types";
import { lensToFov } from "@/lib/camera";
import { Stage } from "./stage";
import { PrimitiveMesh } from "./primitive";
import { CharacterBody } from "./rigged";

const DEG = Math.PI / 180;
export const AXIS_COLORS: [string, string, string] = ["#ff7a59", "#7ab82b", "#3ba7f5"];

/** "plate": look through the camera a set picture was taken from (to line the block-out up with it). */
export type ViewPreset = "persp" | "front" | "top" | "side" | "plate";
export interface EditorHandle {
  snapshot: (maxW?: number) => string;
  setView: (v: ViewPreset) => void;
  /** The current view as a plate camera (position, target, lens). */
  getCamera: () => PlateCamera;
}

function Selected({ obj, onCommit }: { obj: SceneObject; onCommit: (patch: Pick<SceneObject, "position" | "rotation" | "scale">) => void }) {
  // The pivot holds position/rotation and a relative scale; the mesh keeps its own size.
  const matrix = useMemo(() => {
    const m = new Matrix4();
    m.compose(new Vector3(...obj.position), new Quaternion().setFromEuler(new Euler(obj.rotation[0] * DEG, obj.rotation[1] * DEG, obj.rotation[2] * DEG)), new Vector3(1, 1, 1));
    return m;
  }, [obj.position, obj.rotation]);
  const live = useRef(new Matrix4());
  useEffect(() => void live.current.copy(matrix), [matrix]);

  return (
    <PivotControls
      matrix={matrix}
      autoTransform={false}
      onDrag={(l) => {
        matrix.copy(l);
        live.current.copy(l);
      }}
      onDragEnd={() => {
        const p = new Vector3();
        const q = new Quaternion();
        const s = new Vector3();
        live.current.decompose(p, q, s);
        const e = new Euler().setFromQuaternion(q);
        const r2 = (n: number) => Math.round(n * 100) / 100;
        onCommit({
          position: [r2(p.x), r2(Math.max(0, p.y)), r2(p.z)],
          rotation: [r2(e.x / DEG), r2(e.y / DEG), r2(e.z / DEG)],
          scale: [r2(obj.scale[0] * s.x), r2(obj.scale[1] * s.y), r2(obj.scale[2] * s.z)] as Vec3,
        });
      }}
      scale={80}
      fixed
      lineWidth={3.5}
      axisColors={AXIS_COLORS}
      hoveredColor="#ffb020"
      depthTest={false}
      annotations
      annotationsClass="rounded-md bg-[#16210c] px-1.5 py-0.5 font-mono text-[10px] text-white"
    >
      <PrimitiveMesh shape={obj.shape} color={obj.color} scale={obj.shape === "plane" ? [obj.scale[0], obj.scale[1], 1] : obj.scale} selected />
    </PivotControls>
  );
}

/** Sets a camera lens (outside the component, where three.js objects are driven imperatively). */
function setFov(camera: PerspectiveCamera, fov: number) {
  camera.fov = fov;
  camera.updateProjectionMatrix();
}

function ViewRig({ preset, size, controls, plate }: { preset: ViewPreset; size: [number, number]; controls: React.RefObject<OrbitControlsImpl | null>; plate?: PlateCamera }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  useEffect(() => {
    if (preset === "plate" && plate) {
      camera.position.set(...plate.position);
      setFov(camera, lensToFov(plate.lens));
      controls.current?.target.set(...plate.target);
      controls.current?.update();
      return;
    }
    const r = Math.max(size[0], size[1]);
    const pos: Record<Exclude<ViewPreset, "plate">, Vec3> = { persp: [r * 0.55, r * 0.5, r * 0.9], front: [0, 1.5, r * 1.05], top: [0, r * 1.4, 0.01], side: [r * 1.05, 1.5, 0] };
    camera.position.set(...pos[preset === "plate" ? "front" : preset]);
    setFov(camera, 45);
    controls.current?.target.set(0, preset === "top" ? 0 : 0.8, 0);
    controls.current?.update();
  }, [preset, size, camera, controls, plate]);
  return null;
}

function Snapshotter({ handle, setView, controls }: { handle: React.Ref<EditorHandle>; setView: (v: ViewPreset) => void; controls: React.RefObject<OrbitControlsImpl | null> }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  useImperativeHandle(handle, () => ({
    snapshot: (maxW = 768) => {
      const src = gl.domElement;
      const k = Math.min(1, maxW / src.width);
      const c = document.createElement("canvas");
      c.width = Math.round(src.width * k);
      c.height = Math.round(src.height * k);
      c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.82);
    },
    setView,
    getCamera: () => {
      const r2 = (v: number) => Math.round(v * 100) / 100;
      const t = controls.current?.target ?? new Vector3(0, 0.8, 0);
      return { position: [r2(camera.position.x), r2(camera.position.y), r2(camera.position.z)], target: [r2(t.x), r2(t.y), r2(t.z)], lens: Math.round(12 / Math.tan((camera.fov * DEG) / 2)) };
    },
  }));
  return null;
}

export const EnvironmentEditor = forwardRef<
  EditorHandle,
  {
    env: Environment;
    characters: Character[];
    selectedId: string | null;
    onSelect: (id: string | null) => void;
    onCommit: (id: string, patch: Pick<SceneObject, "position" | "rotation" | "scale">) => void;
    view: ViewPreset;
    onViewChange: (v: ViewPreset) => void;
    showCast: boolean;
    /** The picture camera the "plate" view looks through. */
    plate?: PlateCamera;
  }
>(function EnvironmentEditor({ env, characters, selectedId, onSelect, onCommit, view, onViewChange, showCast, plate }, ref) {
  const controls = useRef<OrbitControlsImpl | null>(null);
  const selected = env.objects.find((o) => o.id === selectedId);
  const hide = useMemo(() => new Set(selected ? [selected.id] : []), [selected]);
  return (
    <Canvas shadows dpr={[1, 2]} gl={{ preserveDrawingBuffer: true, antialias: true }} camera={{ fov: 45, position: [6, 5, 9] }} onPointerMissed={() => onSelect(null)}>
      <Stage env={env} selectedId={selectedId} onSelectObject={onSelect} hideIds={hide} />
      {selected ? <Selected key={selected.id + selected.position.join() + selected.rotation.join() + selected.scale.join()} obj={selected} onCommit={(p) => onCommit(selected.id, p)} /> : null}
      {showCast
        ? characters.map((c, i) => (
            <group key={c.id} position={[(i - (characters.length - 1) / 2) * 1.2, 0, Math.min(env.size[1] / 2 - 0.6, 2.4)]}>
              <CharacterBody character={c} opacity={0.55} />
            </group>
          ))
        : null}
      <ContactShadows position={[0, 0.003, 0]} opacity={0.25} scale={Math.max(...env.size)} blur={2.5} far={3} />
      <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.12} maxPolarAngle={Math.PI / 2 - 0.02} minDistance={1.5} maxDistance={60} />
      <ViewRig preset={view} size={env.size} controls={controls} plate={plate} />
      <GizmoHelper alignment="bottom-right" margin={[54, 54]} onUpdate={() => onViewChange("persp")}>
        <GizmoViewport axisColors={AXIS_COLORS} labelColor="#fff" />
      </GizmoHelper>
      <Snapshotter handle={ref} setView={onViewChange} controls={controls} />
    </Canvas>
  );
});
