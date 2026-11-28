"use client";
// Five cameras, always rolling. One canvas, five scissored viewports (one WebGL context on phones),
// laid out side by side inside a horizontally scrolling strip.
import { useMemo } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera as PCam, type Scene } from "three";
import { Stage } from "@/components/three/stage";
import { Mannequin } from "@/components/three/mannequin";
import { CAMERA_PRESETS, paramsForCamera, solveCamera } from "@/lib/camera";
import { aspectRatio, beatAt, environmentForBeat, lookupAt, subjectAt, subjectsInBeat } from "@/lib/scene-state";
import { useEditor } from "@/lib/editor-store";
import { CAMERA_IDS, type CameraId, type Project, type ShotClip } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useRef } from "react";
import type { Group } from "three";

const DEG = Math.PI / 180;

function Rig({ project, shot, w, h }: { project: Project; shot: ShotClip; w: number; h: number }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene) as Scene;
  const cams = useMemo(() => CAMERA_IDS.map(() => new PCam(40, w / h, 0.05, 200)), [w, h]);
  useFrame(() => {
    const t = useEditor.getState().t;
    const lookup = lookupAt(project, t);
    const progress = (t - shot.start) / Math.max(0.01, shot.end - shot.start);
    gl.setScissorTest(true);
    CAMERA_IDS.forEach((id, i) => {
      const params = paramsForCamera(id, shot.params);
      const s = solveCamera(params, lookup, progress, aspectRatio(project), t);
      const cam = cams[i];
      if (s) {
        cam.position.set(...s.position);
        cam.fov = s.fov;
        cam.lookAt(...s.target);
      }
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      gl.setViewport(i * w, 0, w, h);
      gl.setScissor(i * w, 0, w, h);
      gl.render(scene, cam);
    });
    gl.setScissorTest(false);
  }, 1);
  return null;
}

function Subjects({ project }: { project: Project }) {
  const beatId = useEditor((s) => beatAt(project, s.t)?.id);
  const beat = project.timeline.beats.find((b) => b.id === beatId);
  const ids = useMemo(() => subjectsInBeat(project, beat), [project, beat]);
  return (
    <>
      <Stage env={environmentForBeat(project, beat)} showGrid={false} hideIds={new Set(ids)} />
      {ids.map((id) => (
        <Animated key={id} project={project} id={id} />
      ))}
    </>
  );
}

function Animated({ project, id }: { project: Project; id: string }) {
  const ref = useRef<Group>(null);
  const char = project.characters.find((c) => c.id === id);
  const obj = project.environments.flatMap((e) => e.objects).find((o) => o.id === id);
  const st = useRef({ motion: "idle" as const as never, pose: "stand" as never, progress: 0, speed: 0, time: 0 });
  useFrame(() => {
    const t = useEditor.getState().t;
    const s = subjectAt(project, id, t);
    if (!s || !ref.current) return;
    ref.current.position.set(s.position[0], obj ? s.position[1] + obj.scale[1] / 2 : 0, s.position[2]);
    ref.current.rotation.y = s.facing * DEG;
    st.current = { motion: (s.moving ? "walk" : s.action?.motion ?? "idle") as never, pose: (s.action?.pose ?? "stand") as never, progress: s.actionProgress, speed: s.speed, time: t };
  });
  return (
    <group ref={ref}>
      {char ? <Mannequin blockout={char.blockout} driver={() => st.current} /> : obj ? (
        <mesh scale={obj.scale}>
          <sphereGeometry args={[0.5, 16, 12]} />
          <meshStandardMaterial color={obj.color} />
        </mesh>
      ) : null}
    </group>
  );
}

export function MultiCam({ project, shot, onPick }: { project: Project; shot: ShotClip; onPick: (id: CameraId) => void }) {
  const a = aspectRatio(project);
  const h = a < 1 ? 190 : Math.round(176 / a);
  const w = Math.round(h * a);
  const nameOf = (id: string) => project.characters.find((c) => c.id === id)?.name ?? id;
  return (
    <div className="no-scrollbar -mx-3 overflow-x-auto px-3">
      <div className="relative" style={{ width: w * 5, height: h + 30 }}>
        <div className="absolute left-0 top-0" style={{ width: w * 5, height: h }}>
          <Canvas dpr={[1, 1.5]} frameloop="always" gl={{ antialias: true }} style={{ width: w * 5, height: h }} flat>
            <Subjects project={project} />
            <Rig project={project} shot={shot} w={w} h={h} />
          </Canvas>
        </div>
        {/* Click targets + labels laid over each viewport */}
        {CAMERA_IDS.map((id, i) => {
          const p = CAMERA_PRESETS[id];
          const active = shot.params.camera === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onPick(id)}
              className={cn("absolute top-0 rounded-xl text-left ring-inset transition", active ? "ring-[3px]" : "ring-1 ring-black/10")}
              style={{ left: i * w, width: w, height: h + 30, ["--tw-ring-color" as string]: p.color }}
              aria-pressed={active}
              aria-label={`${id} ${p.name}`}
            >
              <span className="absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white shadow" style={{ background: p.color }}>
                {id} · {p.short}
              </span>
              {active ? <span className="absolute right-1.5 top-1.5 rounded-full bg-red-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white">● LIVE</span> : null}
              <span className="absolute inset-x-1 bottom-1 truncate text-[10.5px] font-semibold text-foreground/80">
                {p.name} · {p.mode === "pov" ? `${shot.params.anchorId ? nameOf(shot.params.anchorId) : "—"}'s eyes` : p.mode === "shoulder" ? `over ${shot.params.anchorId ? nameOf(shot.params.anchorId) : "—"}` : "orbit"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
