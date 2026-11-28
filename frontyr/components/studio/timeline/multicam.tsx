"use client";
// Five cameras, always rolling — shown as small live squares over the preview.
// One transparent canvas, five scissored viewports (a single WebGL context on phones).
import { useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera as PCam, type Group, type Scene } from "three";
import { Stage } from "@/components/three/stage";
import { Mannequin } from "@/components/three/mannequin";
import { CAMERA_PRESETS, paramsForCamera, solveCamera } from "@/lib/camera";
import { aspectRatio, beatAt, environmentForBeat, lookupAt, subjectAt, subjectsInBeat } from "@/lib/scene-state";
import { useEditor } from "@/lib/editor-store";
import { CAMERA_IDS, type ActionMotion, type CameraId, type Pose, type Project, type ShotClip } from "@/lib/types";
import { cn } from "@/lib/utils";

const DEG = Math.PI / 180;

function Rig({ project, shot, size, gap }: { project: Project; shot: ShotClip; size: number; gap: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene) as Scene;
  const cams = useMemo(() => CAMERA_IDS.map(() => new PCam(40, 1, 0.05, 200)), []);
  useFrame(() => {
    const t = useEditor.getState().t;
    const lookup = lookupAt(project, t);
    const progress = (t - shot.start) / Math.max(0.01, shot.end - shot.start);
    gl.setScissorTest(false);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    gl.setScissorTest(true);
    // POV / OTS need someone to look through or past: default to a character in the beat who isn't the focus.
    const beat = beatAt(project, t);
    const fallbackAnchor = beat ? Object.keys(beat.marks).find((id) => project.characters.some((c) => c.id === id) && !shot.params.focus.subjectIds.includes(id)) : undefined;
    CAMERA_IDS.forEach((id, i) => {
      const params = paramsForCamera(id, shot.params);
      if (!params.anchorId) params.anchorId = fallbackAnchor;
      const s = solveCamera(params, lookup, progress, aspectRatio(project), t);
      const cam = cams[i];
      if (s) {
        cam.position.set(...s.position);
        cam.fov = s.fov;
        cam.lookAt(...s.target);
      }
      cam.aspect = 1;
      cam.updateProjectionMatrix();
      const x = i * (size + gap);
      gl.setViewport(x, 0, size, size);
      gl.setScissor(x, 0, size, size);
      gl.render(scene, cam);
    });
    gl.setScissorTest(false);
  }, 1);
  return null;
}

function Animated({ project, id }: { project: Project; id: string }) {
  const ref = useRef<Group>(null);
  const char = project.characters.find((c) => c.id === id);
  const obj = project.environments.flatMap((e) => e.objects).find((o) => o.id === id);
  const st = useRef<{ motion: ActionMotion; pose: Pose; progress: number; speed: number; time: number }>({ motion: "idle", pose: "stand", progress: 0, speed: 0, time: 0 });
  useFrame(() => {
    const t = useEditor.getState().t;
    const s = subjectAt(project, id, t);
    if (!s || !ref.current) return;
    ref.current.position.set(s.position[0], obj ? s.position[1] + obj.scale[1] / 2 : 0, s.position[2]);
    ref.current.rotation.y = s.facing * DEG;
    st.current = { motion: s.moving ? "walk" : (s.action?.motion ?? "idle"), pose: s.action?.pose ?? "stand", progress: s.actionProgress, speed: s.speed, time: t };
  });
  return (
    <group ref={ref}>
      {char ? (
        <Mannequin blockout={char.blockout} driver={() => st.current} />
      ) : obj ? (
        <mesh scale={obj.scale}>
          <sphereGeometry args={[0.5, 16, 12]} />
          <meshStandardMaterial color={obj.color} />
        </mesh>
      ) : null}
    </group>
  );
}

function Subjects({ project }: { project: Project }) {
  const beatId = useEditor((s) => beatAt(project, s.t)?.id);
  const beat = project.timeline.beats.find((b) => b.id === beatId);
  const ids = useMemo(() => subjectsInBeat(project, beat), [project, beat]);
  const hide = useMemo(() => new Set(ids), [ids]);
  return (
    <>
      <Stage env={environmentForBeat(project, beat)} showGrid={false} hideIds={hide} />
      {ids.map((id) => (
        <Animated key={id} project={project} id={id} />
      ))}
    </>
  );
}

export function CameraSquares({ project, shot, onPick, size = 58, gap = 6 }: { project: Project; shot: ShotClip; onPick: (id: CameraId) => void; size?: number; gap?: number }) {
  const width = size * 5 + gap * 4;
  return (
    <div className="relative" style={{ width, height: size + 16 }}>
      <div className="absolute left-0 top-0" style={{ width, height: size }}>
        <Canvas dpr={[1, 1.5]} gl={{ antialias: true, alpha: true }} style={{ width, height: size }} flat>
          <Subjects project={project} />
          <Rig project={project} shot={shot} size={size} gap={gap} />
        </Canvas>
      </div>
      {CAMERA_IDS.map((id, i) => {
        const p = CAMERA_PRESETS[id];
        const active = shot.params.camera === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onPick(id)}
            aria-pressed={active}
            aria-label={`${id} ${p.name}`}
            className={cn("absolute top-0 flex flex-col items-center rounded-[14px] transition active:scale-95", active ? "ring-[3px]" : "ring-2 ring-white/70")}
            style={{ left: i * (size + gap), width: size, height: size, ["--tw-ring-color" as string]: active ? p.color : undefined }}
          >
            <span className="absolute -bottom-4 rounded-full px-1.5 py-px text-[9.5px] font-extrabold text-white shadow" style={{ background: p.color }}>
              {id} {p.short}
            </span>
          </button>
        );
      })}
    </div>
  );
}
