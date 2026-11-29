"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, GizmoHelper, GizmoViewport, Html, OrbitControls, PerspectiveCamera, PivotControls } from "@react-three/drei";
import { CatmullRomCurve3, DoubleSide, Euler, Matrix4, Quaternion, Vector3, type Group, type PerspectiveCamera as PCam } from "three";
import { ArrowClockwise, ArrowsOutCardinal, ArrowsVertical } from "@phosphor-icons/react";
import { PrimitiveMesh } from "@/components/three/primitive";
import { Stage } from "@/components/three/stage";
import { AXIS_COLORS } from "@/components/three/environment-editor";
import { CharacterBody, ModelBody, type BodyDriver } from "@/components/three/rigged";
import { CAMERA_PRESETS, solveCamera } from "@/lib/camera";
import { aspectRatio, beatAt, environmentForBeat, lookupAt, resolveHeights, shotAt, subjectAt, subjectsInBeat } from "@/lib/scene-state";
import { useEditor, type PathView } from "@/lib/editor-store";
import type { ActionClip, PathPoint, Project, ShotClip } from "@/lib/types";

const DEG = Math.PI / 180;

/** While a handle is dragged, the orbit camera must not move with it. */
/* eslint-disable react-hooks/immutability -- three.js controls are toggled imperatively (idiomatic R3F). */
function useLockOrbit() {
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  return (locked: boolean) => {
    if (controls) controls.enabled = !locked;
  };
}

/* eslint-enable react-hooks/immutability */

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

/**
 * The live offset of the subject being dragged, so it follows the gizmo before the edit is committed
 * (committing on release keeps one undo step and one save per move).
 */
const nudge = { id: "", d: [0, 0, 0] as [number, number, number], yaw: 0 };
const startNudge = (id: string) => ((nudge.id = id), (nudge.d = [0, 0, 0]), (nudge.yaw = 0));
const setNudge = (d: [number, number, number], yaw = nudge.yaw) => ((nudge.d = d), (nudge.yaw = yaw));
/** Cleared two frames after the commit, once the moved position has reached the scene. */
const clearNudge = () => requestAnimationFrame(() => requestAnimationFrame(() => startNudge("")));
const r2 = (v: number) => Math.round(v * 100) / 100;

function Subject({ project, id, ghost, selected, onSelect }: { project: Project; id: string; ghost: boolean; selected: boolean; onSelect: () => void }) {
  const ref = useRef<Group>(null);
  const char = project.characters.find((c) => c.id === id);
  const obj = useMemo(() => project.environments.flatMap((e) => e.objects).find((o) => o.id === id), [project.environments, id]);
  const state = useRef<ReturnType<BodyDriver>>({ motion: "idle", pose: "stand", progress: 0, speed: 0, time: 0 });

  useFrame(() => {
    const t = useEditor.getState().t;
    const s = subjectAt(project, id, t);
    if (!s || !ref.current) return;
    const n = nudge.id === id ? nudge : null;
    ref.current.position.set(s.position[0] + (n?.d[0] ?? 0), s.position[1] + (obj && !obj.model ? obj.scale[1] / 2 : 0) + (n?.d[1] ?? 0), s.position[2] + (n?.d[2] ?? 0));
    ref.current.rotation.y = (s.facing + (n?.yaw ?? 0)) * DEG;
    const a = s.action;
    // Rendering for a video model: hold the pose (no stiff procedural motion) unless a real motion
    // clip drives the body, and hide props riding in hands (the prompt describes them).
    const render = useEditor.getState().previzRender;
    ref.current.visible = !(render && obj && a?.holder && a.holder.at !== "on-top");
    const travel = s.motion === "run" || s.motion === "plant" ? "run" : s.motion === "push" ? "push" : "walk";
    state.current = {
      motion: render && !a?.clipUrl ? "idle" : s.moving ? travel : s.motion,
      pose: s.pose,
      progress: s.actionProgress,
      speed: s.speed,
      time: t,
      clip: a?.clipUrl ? { url: a.clipUrl, time: t - a.start } : undefined,
    };
  });
  const driver = () => state.current;
  const opacity = ghost ? 0.2 : 1;

  return (
    <group ref={ref}>
      {char ? (
        <CharacterBody character={char} opacity={ghost ? 0.18 : 1} selected={selected} onSelect={onSelect} driver={driver} />
      ) : obj?.model?.url ? (
        <Suspense fallback={null}>
          <ModelBody url={obj.model.url} size={obj.scale} opacity={opacity} selected={selected} onSelect={onSelect} driver={driver} />
        </Suspense>
      ) : obj ? (
        <PrimitiveMesh
          shape={obj.shape}
          color={obj.color}
          rotation={[obj.rotation[0] * DEG, 0, obj.rotation[2] * DEG]}
          scale={obj.shape === "plane" ? [obj.scale[0], obj.scale[1], 1] : obj.scale}
          opacity={opacity}
          selected={selected}
          onClick={(e) => (e.stopPropagation(), onSelect())}
        />
      ) : null}
    </group>
  );
}

type MoveFn = (dx: number, dy: number, dz: number, dYaw: number) => void;

/**
 * 3D view: translucent move/lift/turn gizmo on the selected subject. Dragging it moves where the
 * subject starts this beat (its mark), so the whole blocking follows; nothing else in the view moves.
 */
function SubjectGizmo({ project, id, onMove }: { project: Project; id: string; onMove: MoveFn }) {
  const t = useEditor((s) => s.t);
  const s = subjectAt(project, id, t);
  const lock = useLockOrbit();
  const matrix = useMemo(() => {
    const m = new Matrix4();
    if (s) m.compose(new Vector3(s.position[0], s.position[1], s.position[2]), new Quaternion().setFromEuler(new Euler(0, s.facing * DEG, 0)), new Vector3(1, 1, 1));
    return m;
  }, [s]);
  const start = useRef(new Matrix4());
  const live = useRef(new Matrix4());
  const delta = () => {
    const p0 = new Vector3(), p1 = new Vector3(), q0 = new Quaternion(), q1 = new Quaternion(), sc = new Vector3();
    start.current.decompose(p0, q0, sc);
    live.current.decompose(p1, q1, sc);
    const yaw = (q: Quaternion) => new Euler().setFromQuaternion(q, "YXZ").y / DEG;
    return { d: [p1.x - p0.x, p1.y - p0.y, p1.z - p0.z] as [number, number, number], yaw: yaw(q1) - yaw(q0) };
  };
  if (!s) return null;
  return (
    <PivotControls
      matrix={matrix}
      autoTransform={false}
      disableScaling
      scale={70}
      fixed
      lineWidth={2.5}
      opacity={0.55}
      depthTest={false}
      axisColors={AXIS_COLORS}
      hoveredColor="#ffb020"
      onDragStart={() => (lock(true), startNudge(id), start.current.copy(matrix), live.current.copy(matrix))}
      onDrag={(l) => {
        matrix.copy(l);
        live.current.copy(l);
        const { d, yaw } = delta();
        setNudge(d, yaw);
      }}
      onDragEnd={() => {
        lock(false);
        const { d, yaw } = delta();
        onMove(r2(d[0]), r2(d[1]), r2(d[2]), Math.round(yaw));
        clearNudge();
      }}
    />
  );
}

/* eslint-disable react-hooks/refs -- the handles' pointer callbacks read refs only when fired, never during render. */
/**
 * Shot view: a translucent screen-space handle on the selected subject, held at the camera's
 * height so it stays in frame even in a close-up. Drag the centre to move (sideways, and up the
 * screen to push away), the top arrow to lift, the ring to turn. Released moves commit to the mark.
 */
function ShotGizmo({ project, id, color, onMove }: { project: Project; id: string; color: string; onMove: MoveFn }) {
  const g = useRef<Group>(null);
  const camera = useThree((s) => s.camera) as PCam;
  const size = useThree((s) => s.size);
  const drag = useRef<{ mode: "move" | "lift" | "turn"; x: number; y: number; wpp: number; right: Vector3; fwd: Vector3 } | null>(null);
  useFrame(() => {
    const s = subjectAt(project, id, useEditor.getState().t);
    if (!s || !g.current) return;
    const n = nudge.id === id ? nudge.d : [0, 0, 0];
    const base = s.position[1] + n[1];
    const y = Math.min(base + s.height * 0.95, Math.max(base + 0.15, camera.position.y));
    g.current.position.set(s.position[0] + n[0], y, s.position[2] + n[2]);
  });
  const begin = (mode: "move" | "lift" | "turn") => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* pointer already released */
    }
    useEditor.getState().setPlaying(false);
    const p = g.current?.getWorldPosition(new Vector3()) ?? new Vector3();
    const dist = camera.position.distanceTo(p);
    const wpp = (2 * dist * Math.tan((camera.fov * DEG) / 2)) / Math.max(1, size.height);
    const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).setY(0);
    const fwd = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0);
    if (fwd.lengthSq() < 1e-4) fwd.copy(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).setY(0));
    right.normalize();
    fwd.normalize();
    startNudge(id);
    drag.current = { mode, x: e.clientX, y: e.clientY, wpp, right, fwd };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.mode === "move") {
      const v = d.right.clone().multiplyScalar(dx * d.wpp).add(d.fwd.clone().multiplyScalar(-dy * d.wpp * 2));
      setNudge([v.x, 0, v.z]);
    } else if (d.mode === "lift") setNudge([0, -dy * d.wpp, 0]);
    else setNudge(nudge.d, dx * 0.6);
  };
  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    onMove(r2(nudge.d[0]), r2(nudge.d[1]), r2(nudge.d[2]), Math.round(nudge.yaw));
    clearNudge();
  };
  const handle = (mode: "move" | "lift" | "turn") => ({ onPointerDown: begin(mode), onPointerMove: move, onPointerUp: end, onPointerCancel: end, onClick: (e: React.MouseEvent) => e.stopPropagation(), style: { pointerEvents: "auto" as const, touchAction: "none" as const } });
  return (
    <group ref={g}>
      <Html center zIndexRange={[20, 0]} pointerEvents="none">
        <div className="relative size-[104px] select-none" style={{ pointerEvents: "none" }}>
          <div {...handle("turn")} aria-label="Drag sideways to turn" className="absolute inset-0 cursor-ew-resize rounded-full border-[7px] border-white/40 shadow-[0_0_0_1px_rgba(0,0,0,0.08)]">
            <ArrowClockwise weight="bold" className="absolute -right-1 top-1/2 size-5 -translate-y-1/2 rounded-full bg-white/70 p-0.5 text-[#16210c]" />
          </div>
          <div {...handle("move")} aria-label="Drag to move" className="absolute left-1/2 top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 cursor-move place-items-center rounded-full text-white shadow-lg backdrop-blur-sm" style={{ ...handle("move").style, background: `${color}aa` }}>
            <ArrowsOutCardinal weight="bold" className="size-6" />
          </div>
          <div {...handle("lift")} aria-label="Drag up or down to lift" className="absolute -top-9 left-1/2 grid size-8 -translate-x-1/2 cursor-ns-resize place-items-center rounded-full bg-white/60 text-[#16210c] shadow backdrop-blur-sm">
            <ArrowsVertical weight="bold" className="size-4" />
          </div>
        </div>
      </Html>
    </group>
  );
}

/* eslint-enable react-hooks/refs */

/**
 * Translucent thick path + draggable control points. Dragging never moves the view. In the top and
 * 3D views points move on the floor; in the front and side views they move up and down too.
 */
function PathEditor({ start, points, color, onChange, draw, editable, free }: { start?: PathPoint; points: PathPoint[]; color: string; onChange: (pts: PathPoint[]) => void; draw: boolean; editable: boolean; free?: boolean }) {
  const view = useEditor((s) => s.pathView);
  const [drag, setDrag] = useState<number | null>(null);
  const [live, setLive] = useState<PathPoint[] | null>(null);
  const lock = useLockOrbit();
  const pts = live ?? points;
  const startY = start?.y ?? 0;
  const lift = free ? 0 : 0.06;
  const ys = useMemo(() => (free ? pts.map((p) => p.y ?? 1.6) : resolveHeights(pts, startY).map((p) => p.y)), [pts, free, startY]);
  const curve = useMemo(() => {
    const all = [...(start ? [new Vector3(start.x, startY + lift, start.z)] : []), ...pts.map((p, i) => new Vector3(p.x, ys[i] + lift, p.z))];
    return all.length >= 2 ? new CatmullRomCurve3(all, false, "centripetal") : null;
  }, [start, startY, pts, ys, lift]);
  const vertical = view === "front" || view === "side";
  const tapY = free ? 0.005 : (ys.at(-1) ?? startY) + 0.005;
  const end = () => {
    if (drag !== null && live) onChange(live);
    setDrag(null);
    setLive(null);
    lock(false);
  };
  // While dragging, an invisible plane at the point catches the pointer: flat on the floor in the
  // top/3D views, standing up (facing the view) in the front/side views so height can change.
  const plane: { rotation: [number, number, number]; position: [number, number, number] } =
    drag === null
      ? { rotation: [-Math.PI / 2, 0, 0], position: [0, tapY, 0] }
      : view === "front"
        ? { rotation: [0, 0, 0], position: [0, 0, pts[drag].z] }
        : view === "side"
          ? { rotation: [0, Math.PI / 2, 0], position: [pts[drag].x, 0, 0] }
          : { rotation: [-Math.PI / 2, 0, 0], position: [0, ys[drag] + lift, 0] };

  return (
    <group>
      {editable ? (
        <mesh
          rotation={plane.rotation}
          position={plane.position}
          onPointerMove={(e: ThreeEvent<PointerEvent>) => {
            if (drag === null) return;
            e.stopPropagation();
            const next = [...pts];
            const q = { ...next[drag] };
            if (view !== "side") q.x = r2(e.point.x);
            if (view !== "front") q.z = r2(e.point.z);
            if (vertical) q.y = r2(Math.max(free ? 0.1 : 0, e.point.y - lift));
            next[drag] = q;
            setLive(next);
          }}
          onPointerUp={end}
          onClick={(e) => {
            if (!draw || drag !== null || vertical) return;
            e.stopPropagation();
            onChange([...points, { x: r2(e.point.x), z: r2(e.point.z), ...(free ? { y: points.at(-1)?.y ?? 1.6 } : {}) }]);
          }}
        >
          <planeGeometry args={[200, 200]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} side={DoubleSide} />
        </mesh>
      ) : null}
      {curve ? (
        <mesh>
          <tubeGeometry args={[curve, Math.max(24, (pts.length + 1) * 24), free ? 0.06 : 0.16, 12, false]} />
          <meshStandardMaterial color={color} transparent opacity={0.38} emissive={color} emissiveIntensity={0.35} depthWrite={false} />
        </mesh>
      ) : null}
      {start ? (
        <mesh position={[start.x, startY + 0.03, start.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.22, 0.32, 32]} />
          <meshBasicMaterial color={color} transparent opacity={0.8} side={DoubleSide} />
        </mesh>
      ) : null}
      {pts.map((p, i) => {
        const y = free ? ys[i] : ys[i] + 0.16;
        return (
          <group key={i}>
            {y > 0.2 ? (
              <mesh position={[p.x, y / 2, p.z]}>
                <cylinderGeometry args={[0.012, 0.012, y, 6]} />
                <meshBasicMaterial color={color} transparent opacity={0.5} />
              </mesh>
            ) : null}
            <mesh
              position={[p.x, y, p.z]}
              onPointerDown={(e) => {
                if (!editable) return;
                e.stopPropagation();
                (e.target as Element | null)?.releasePointerCapture?.(e.pointerId);
                lock(true);
                setDrag(i);
              }}
              onPointerUp={end}
              onDoubleClick={(e) => {
                if (!editable) return;
                e.stopPropagation();
                onChange(points.filter((_, j) => j !== i));
              }}
            >
              <sphereGeometry args={[i === pts.length - 1 ? 0.2 : 0.15, 20, 16]} />
              <meshStandardMaterial color={i === pts.length - 1 ? "#ffffff" : color} emissive={color} emissiveIntensity={drag === i ? 0.8 : 0.3} transparent opacity={0.85} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** The free camera as a small glyph on its path, aimed where it looks (3D view only). */
function CameraGlyph({ project, shot }: { project: Project; shot: ShotClip }) {
  const ref = useRef<Group>(null);
  useFrame(() => {
    const t = useEditor.getState().t;
    const p = Math.min(1, Math.max(0, (t - shot.start) / Math.max(0.01, shot.end - shot.start)));
    const solved = solveCamera(shot.params, lookupAt(project, Math.min(shot.end - 0.001, Math.max(shot.start, t))), p, 16 / 9, t);
    if (!solved || !ref.current) return;
    ref.current.position.set(...solved.position);
    ref.current.lookAt(...solved.target);
  });
  const color = CAMERA_PRESETS[shot.params.camera].color;
  return (
    <group ref={ref}>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.18]}>
        <coneGeometry args={[0.16, 0.36, 4]} />
        <meshStandardMaterial color={color} transparent opacity={0.8} />
      </mesh>
      <mesh>
        <boxGeometry args={[0.22, 0.16, 0.22]} />
        <meshStandardMaterial color={color} />
      </mesh>
    </group>
  );
}

function EditCameras({ view, focus }: { view: PathView; focus: [number, number, number] }) {
  // Long-lens perspective cameras read as near-orthographic for top/front/side, and keep raycasting
  // (path drawing) identical across views. The view is placed once per view/beat: selecting a
  // subject never moves it.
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
  selectedShot,
  onSelectSubject,
  onPathChange,
  onShotPathChange,
  onMoveSubject,
}: {
  project: Project;
  mode: "shot" | "edit";
  isolateId?: string | null;
  selectedClip?: ActionClip | null;
  selectedShot?: ShotClip | null;
  onSelectSubject: (id: string) => void;
  onPathChange?: (pts: PathPoint[]) => void;
  onShotPathChange?: (pts: PathPoint[]) => void;
  onMoveSubject?: (id: string, dx: number, dy: number, dz: number, dYaw: number) => void;
}) {
  const beatId = useEditor((s) => beatAt(project, s.t)?.id);
  const pathView = useEditor((s) => s.pathView);
  const draw = useEditor((s) => s.drawPath);
  const beat = project.timeline.beats.find((b) => b.id === beatId);
  const env = environmentForBeat(project, beat);
  const ids = useMemo(() => subjectsInBeat(project, beat), [project, beat]);
  const envObjIds = useMemo(() => new Set(ids), [ids]);
  // The 3D view centres on the beat's blocking once; it does not chase the selection.
  const focus = useMemo<[number, number, number]>(() => {
    if (!beat) return [0, 0, 0];
    const marks = Object.values(beat.marks);
    if (!marks.length) return [0, 0, 0];
    return [marks.reduce((a, m) => a + m.x, 0) / marks.length, 0, marks.reduce((a, m) => a + m.z, 0) / marks.length];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beatId]);
  const accent = project.characters.find((c) => c.id === selectedClip?.subjectId)?.color ?? "#ffb020";
  const actionStartPt = useMemo(() => {
    if (!selectedClip) return undefined;
    const s = subjectAt(project, selectedClip.subjectId, Math.max(0, selectedClip.start - 0.001));
    return s ? { x: s.position[0], y: s.position[1], z: s.position[2] } : { x: 0, y: 0, z: 0 };
  }, [project, selectedClip]);
  const freeShot = selectedShot && CAMERA_PRESETS[selectedShot.params.camera].mode === "free" ? selectedShot : null;

  return (
    <Canvas shadows dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }} camera={{ fov: 40, position: [0, 2, 8] }}>
      <Stage env={env} showGrid={mode === "edit"} ghost={!!isolateId} hideIds={envObjIds} />
      {ids.map((id) => (
        // The 3D view fades the others to isolate the selection; the shot view keeps the whole composition.
        <Subject key={id} project={project} id={id} ghost={mode === "edit" && !!isolateId && id !== isolateId} selected={id === isolateId} onSelect={() => onSelectSubject(id)} />
      ))}
      {isolateId && onMoveSubject && ids.includes(isolateId) ? (
        mode === "edit" ? (
          <SubjectGizmo project={project} id={isolateId} onMove={(dx, dy, dz, yaw) => onMoveSubject(isolateId, dx, dy, dz, yaw)} />
        ) : (
          <ShotGizmo project={project} id={isolateId} color={project.characters.find((c) => c.id === isolateId)?.color ?? "#ffb020"} onMove={(dx, dy, dz, yaw) => onMoveSubject(isolateId, dx, dy, dz, yaw)} />
        )
      ) : null}
      <ContactShadows position={[0, 0.004, 0]} opacity={0.3} scale={Math.max(...(env?.size ?? [10, 10]))} blur={2.4} far={3} />
      {mode === "shot" ? <ShotCamera project={project} /> : <EditCameras view={pathView} focus={focus} />}
      {selectedClip && onPathChange ? <PathEditor start={actionStartPt} points={selectedClip.path} color={accent} onChange={onPathChange} draw={draw} editable={mode === "edit"} /> : null}
      {freeShot && onShotPathChange && mode === "edit" ? (
        <>
          <PathEditor points={freeShot.params.path ?? []} color={CAMERA_PRESETS.C6.color} onChange={onShotPathChange} draw={draw} editable free />
          <CameraGlyph project={project} shot={freeShot} />
        </>
      ) : null}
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
