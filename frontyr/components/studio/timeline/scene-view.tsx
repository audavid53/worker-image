"use client";

import { useMemo, useRef, useState } from "react";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, GizmoHelper, GizmoViewport, Html, OrbitControls, PerspectiveCamera } from "@react-three/drei";
import { CatmullRomCurve3, Vector3, type Group, type PerspectiveCamera as PCam } from "three";
import { Mannequin } from "@/components/three/mannequin";
import { PrimitiveMesh } from "@/components/three/primitive";
import { Stage } from "@/components/three/stage";
import { AXIS_COLORS } from "@/components/three/environment-editor";
import { solveCamera } from "@/lib/camera";
import { aspectRatio, beatAt, environmentForBeat, lookupAt, shotAt, subjectAt, subjectsInBeat } from "@/lib/scene-state";
import { useEditor, type PathView } from "@/lib/editor-store";
import type { ActionClip, PathPoint, Project } from "@/lib/types";

const DEG = Math.PI / 180;

/** Drives the default camera from the active shot at the playhead. */
function ShotCamera({ project }: { project: Project }) {
  useFrame((state) => {
    const camera = state.camera as PCam;
    const size = state.size;
    const t = useEditor.getState().t;
    const shot = shotAt(project, t);
    const aspect = size.width / Math.max(1, size.height);
    const solved = shot ? solveCamera(shot.params, lookupAt(project, t), (t - shot.start) / Math.max(0.01, shot.end - shot.start), aspect, t) : undefined;
    if (solved) {
      camera.position.set(...solved.position);
      camera.fov = solved.fov;
      camera.lookAt(...solved.target);
    } else {
      camera.position.set(0, 2.2, 8);
      camera.fov = 40;
      camera.lookAt(0, 1, 0);
    }
    camera.updateProjectionMatrix();
  });
  return null;
}

function Subject({ project, id, ghost, selected, onSelect }: { project: Project; id: string; ghost: boolean; selected: boolean; onSelect: () => void }) {
  const ref = useRef<Group>(null);
  const char = project.characters.find((c) => c.id === id);
  const obj = useMemo(() => project.environments.flatMap((e) => e.objects).find((o) => o.id === id), [project.environments, id]);
  const state = useRef({ motion: "idle" as ActionClip["motion"], pose: "stand" as ActionClip["pose"], progress: 0, speed: 0, time: 0 });

  useFrame(() => {
    const t = useEditor.getState().t;
    const s = subjectAt(project, id, t);
    if (!s || !ref.current) return;
    ref.current.position.set(s.position[0], obj ? s.position[1] + obj.scale[1] / 2 : 0, s.position[2]);
    ref.current.rotation.y = s.facing * DEG;
    const a = s.action;
    state.current = {
      motion: s.moving ? (a?.motion === "run" ? "run" : "walk") : (a?.motion ?? "idle"),
      pose: a?.pose ?? "stand",
      progress: s.actionProgress,
      speed: s.speed,
      time: t,
    };
  });

  return (
    <group ref={ref}>
      {char ? (
        <Mannequin blockout={char.blockout} opacity={ghost ? 0.18 : 1} selected={selected} onSelect={onSelect} driver={() => state.current} />
      ) : obj ? (
        <PrimitiveMesh
          shape={obj.shape}
          color={obj.color}
          rotation={[obj.rotation[0] * DEG, 0, obj.rotation[2] * DEG]}
          scale={obj.shape === "plane" ? [obj.scale[0], obj.scale[1], 1] : obj.scale}
          opacity={ghost ? 0.2 : 1}
          selected={selected}
          onClick={(e) => (e.stopPropagation(), onSelect())}
        />
      ) : null}
      {selected && char ? (
        <Html position={[0, char.blockout.height + 0.25, 0]} center distanceFactor={8} zIndexRange={[10, 0]}>
          <span className="whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold text-white shadow" style={{ background: char.color }}>
            {char.name}
          </span>
        </Html>
      ) : null}
    </group>
  );
}

/** Translucent thick path + draggable control points (the "not a line" path from the reference). */
function PathEditor({ project, clip, color, onChange, draw }: { project: Project; clip: ActionClip; color: string; onChange: (pts: PathPoint[]) => void; draw: boolean }) {
  const start = useMemo(() => {
    const s = subjectAt(project, clip.subjectId, Math.max(0, clip.start - 0.001));
    return s ? { x: s.position[0], z: s.position[2] } : { x: 0, z: 0 };
  }, [project, clip.subjectId, clip.start]);
  const [drag, setDrag] = useState<number | null>(null);
  const [live, setLive] = useState<PathPoint[] | null>(null);
  const pts = live ?? clip.path;
  const all = useMemo(() => [start, ...pts], [start, pts]);
  const curve = useMemo(() => (all.length >= 2 ? new CatmullRomCurve3(all.map((p) => new Vector3(p.x, 0.06, p.z)), false, "centripetal") : null), [all]);

  const onFloor = (e: ThreeEvent<PointerEvent>) => {
    const p = { x: Math.round(e.point.x * 100) / 100, z: Math.round(e.point.z * 100) / 100 };
    if (drag !== null) {
      const next = [...pts];
      next[drag] = p;
      setLive(next);
    }
  };
  return (
    <group>
      {/* Invisible floor catches taps (add point) and drags */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.005, 0]}
        onPointerMove={onFloor}
        onPointerUp={() => {
          if (drag !== null && live) onChange(live);
          setDrag(null);
          setLive(null);
        }}
        onClick={(e) => {
          if (!draw || drag !== null) return;
          e.stopPropagation();
          onChange([...clip.path, { x: Math.round(e.point.x * 100) / 100, z: Math.round(e.point.z * 100) / 100 }]);
        }}
      >
        <planeGeometry args={[200, 200]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {curve ? (
        <mesh>
          <tubeGeometry args={[curve, Math.max(24, all.length * 24), 0.16, 12, false]} />
          <meshStandardMaterial color={color} transparent opacity={0.38} emissive={color} emissiveIntensity={0.35} depthWrite={false} />
        </mesh>
      ) : null}
      {/* start ring */}
      <mesh position={[start.x, 0.03, start.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.22, 0.32, 32]} />
        <meshBasicMaterial color={color} transparent opacity={0.8} />
      </mesh>
      {pts.map((p, i) => (
        <mesh
          key={i}
          position={[p.x, 0.16, p.z]}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.target as Element | null)?.releasePointerCapture?.(e.pointerId);
            setDrag(i);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onChange(clip.path.filter((_, j) => j !== i));
          }}
        >
          <sphereGeometry args={[i === pts.length - 1 ? 0.2 : 0.15, 20, 16]} />
          <meshStandardMaterial color={i === pts.length - 1 ? "#ffffff" : color} emissive={color} emissiveIntensity={drag === i ? 0.8 : 0.3} />
        </mesh>
      ))}
    </group>
  );
}

function EditCameras({ view, focus }: { view: PathView; focus: [number, number, number] }) {
  // Long-lens perspective cameras read as near-orthographic for top/front/side, and keep
  // raycasting (path drawing) identical across views.
  const cfg: Record<PathView, { pos: [number, number, number]; fov: number }> = {
    persp: { pos: [focus[0] + 5, 4.5, focus[2] + 7], fov: 45 },
    top: { pos: [focus[0], 22, focus[2] + 0.01], fov: 30 },
    front: { pos: [focus[0], 1.3, focus[2] + 20], fov: 22 },
    side: { pos: [focus[0] + 20, 1.3, focus[2]], fov: 22 },
  };
  const c = cfg[view];
  return (
    <>
      <PerspectiveCamera key={view} makeDefault position={c.pos} fov={c.fov} near={0.05} far={300} />
      <OrbitControls key={`oc-${view}`} makeDefault target={[focus[0], view === "top" ? 0 : 0.9, focus[2]]} enableRotate={view === "persp"} enableDamping maxPolarAngle={Math.PI / 2 - 0.02} />
    </>
  );
}

export function SceneView({
  project,
  mode,
  isolateId,
  selectedClip,
  onSelectSubject,
  onPathChange,
}: {
  project: Project;
  mode: "shot" | "edit";
  isolateId?: string | null;
  selectedClip?: ActionClip | null;
  onSelectSubject: (id: string) => void;
  onPathChange?: (pts: PathPoint[]) => void;
}) {
  const beatId = useEditor((s) => beatAt(project, s.t)?.id);
  const pathView = useEditor((s) => s.pathView);
  const draw = useEditor((s) => s.drawPath);
  const beat = project.timeline.beats.find((b) => b.id === beatId);
  const env = environmentForBeat(project, beat);
  const ids = useMemo(() => subjectsInBeat(project, beat), [project, beat]);
  const envObjIds = useMemo(() => new Set(ids), [ids]);
  const focus = useMemo<[number, number, number]>(() => {
    if (!isolateId) return [0, 0, 0];
    const s = subjectAt(project, isolateId, useEditor.getState().t);
    return s ? s.position : [0, 0, 0];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isolateId, beatId]);
  const accent = project.characters.find((c) => c.id === selectedClip?.subjectId)?.color ?? "#ffb020";

  return (
    <Canvas shadows dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }} camera={{ fov: 40, position: [0, 2, 8] }}>
      <Stage env={env} showGrid={mode === "edit"} ghost={!!isolateId} hideIds={envObjIds} />
      {ids.map((id) => (
        <Subject key={id} project={project} id={id} ghost={!!isolateId && id !== isolateId} selected={id === isolateId} onSelect={() => onSelectSubject(id)} />
      ))}
      <ContactShadows position={[0, 0.004, 0]} opacity={0.3} scale={Math.max(...(env?.size ?? [10, 10]))} blur={2.4} far={3} />
      {mode === "shot" ? <ShotCamera project={project} /> : <EditCameras view={pathView} focus={focus} />}
      {mode === "edit" && selectedClip && onPathChange ? <PathEditor project={project} clip={selectedClip} color={accent} onChange={onPathChange} draw={draw} /> : null}
      {mode === "edit" ? (
        <GizmoHelper alignment="bottom-right" margin={[44, 44]}>
          <GizmoViewport axisColors={AXIS_COLORS} labelColor="#fff" scale={34} />
        </GizmoHelper>
      ) : null}
    </Canvas>
  );
}

/** Letterboxed frame that matches the project's aspect ratio inside the available box. */
export function AspectFrame({ project, children, maxH }: { project: Project; children: React.ReactNode; maxH: string }) {
  const a = aspectRatio(project);
  return (
    <div className="flex w-full justify-center">
      <div className="relative overflow-hidden rounded-[22px] bg-black/5 shadow-card" style={{ aspectRatio: `${a}`, width: `min(100%, calc(${maxH} * ${a.toFixed(4)}))` }}>
        {children}
      </div>
    </div>
  );
}
