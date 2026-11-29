"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowsOutCardinal,
  CaretLeft,
  CaretRight,
  Check,
  Copy,
  Crosshair,
  Cube,
  FilmSlate,
  FrameCorners,
  Footprints,
  MapPin,
  Microphone,
  Pause,
  PencilSimple,
  PersonSimpleWalk,
  Path,
  Play,
  Plus,
  Scissors,
  SkipBack,
  SpeakerHigh,
  TextAa,
  Trash,
  UsersThree,
  VideoCamera,
  Waveform,
  X,
  Compass,
  PersonArmsSpread,
  Sparkle,
  UserPlus,
} from "@phosphor-icons/react";
import { useProjects } from "@/lib/store";
import { useEditor } from "@/lib/editor-store";
import { aspectRatio, beatAt, environmentForBeat, shotAt, subjectAt, subjectName, subjectsInBeat } from "@/lib/scene-state";
import { addAction, addLine, addShot, addSound, duplicateClip, findClip, removeClip, splitClip } from "@/lib/timeline-ops";
import { CAMERA_PRESETS, paramsForCamera } from "@/lib/camera";
import { CAMERA_IDS, type ActionClip, type CameraId, type Clip, type DialogueClip, type Project, type ShotClip, type SoundClip, type Track } from "@/lib/types";
import { api } from "@/lib/api";
import { toast } from "@/components/ui/toast";
import { AddSubject, usePendingModels } from "../timeline/add-subject";
import { AudioBatch } from "../timeline/audio-batch";
import { seedFreePath } from "../timeline/panels";
import { cn, formatTime } from "@/lib/utils";
import { SceneView } from "../timeline/scene-view";
import { FitFrame } from "../fit-frame";
import { CameraSquares } from "../timeline/multicam";
import { Tracks } from "../timeline/tracks";
import { ActionPanel, AudioPanel, CameraPanel, LookFields, playClip, speak, type ActionSection, type AudioSection, type CameraSection } from "../timeline/panels";
import { ToolBar, ToolPanel, type Tool } from "../tool-dock";
import { Chip } from "@/components/ui/chip";

type Tab = "character" | "scene" | "audio" | "camera";
const TABS: { id: Tab; label: string; icon: typeof UsersThree; color: string }[] = [
  { id: "character", label: "Character", icon: UsersThree, color: "#8b6cf6" },
  { id: "scene", label: "Scene", icon: Cube, color: "#ffb020" },
  { id: "audio", label: "Audio", icon: Waveform, color: "#3ba7f5" },
  { id: "camera", label: "Camera", icon: VideoCamera, color: "#ff7a59" },
];

// Character: the cast. Scene: the props and objects that act. The location is a beat setting (Scene → Location).
const tabOf = (t: Track): Tab => (t.group === "character" ? "character" : t.group === "object" || t.group === "scene" ? "scene" : t.group === "audio" ? "audio" : "camera");

/** One lane per camera; the shots cut to that camera sit on its lane. */
const CAMERA_LANES: Track[] = CAMERA_IDS.map((id) => ({ id: `cam:${id}`, group: "camera", label: CAMERA_PRESETS[id].name, refId: id, color: CAMERA_PRESETS[id].color }));

/** Poll UniMate / Blender motion jobs on action clips and attach the animated GLB when it is ready. */
function usePendingMotion(project: Project) {
  const update = useProjects((s) => s.update);
  const pending = project.timeline.clips.filter((c): c is ActionClip => c.kind === "action" && (c.motionJob?.status === "running" || c.motionJob?.status === "queued"));
  const key = pending.map((c) => c.motionJob!.id).join(",");
  useEffect(() => {
    if (!key) return;
    const iv = setInterval(async () => {
      for (const c of pending) {
        try {
          const r = await api<{ job: { status: string; url: string | null; error?: string } }>(`/api/gen/${c.motionJob!.id}`);
          if (r.job.status === "running") continue;
          update(project.id, (d) => {
            const x = d.timeline.clips.find((y) => y.id === c.id) as ActionClip | undefined;
            if (!x?.motionJob) return;
            if (r.job.status === "succeeded" && r.job.url) ((x.clipUrl = r.job.url), (x.motionJob = { ...x.motionJob, status: "succeeded" }));
            else x.motionJob = { ...x.motionJob, status: "failed", error: r.job.error };
          });
          toast(r.job.status === "succeeded" ? "Generated motion is on the clip." : `Motion failed: ${r.job.error ?? ""} Credits refunded.`, r.job.status === "succeeded" ? "success" : "error");
        } catch {
          /* keep polling */
        }
      }
    }, 8000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

function usePlayback(project: Project, end: number) {
  const playing = useEditor((s) => s.playing);
  useEffect(() => {
    if (!playing) {
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
      return;
    }
    let raf = 0;
    let last = performance.now();
    const audios: HTMLAudioElement[] = [];
    const tick = (now: number) => {
      const st = useEditor.getState();
      const prev = st.t;
      const t = prev + (now - last) / 1000;
      last = now;
      if (t >= end) {
        st.setT(end - 0.001);
        st.setPlaying(false);
        return;
      }
      for (const c of project.timeline.clips) {
        if ((c.kind === "dialogue" || c.kind === "sfx") && c.start > prev && c.start <= t) {
          if (c.audio?.url) {
            const a = new Audio(c.audio.url);
            audios.push(a);
            a.play().catch(() => {});
          } else if (c.kind === "dialogue") speak(c.text, c.delivery);
        }
      }
      st.setT(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      audios.forEach((a) => a.pause());
    };
  }, [playing, end, project]);
}

type PanelId = `action:${ActionSection}` | `camera:${CameraSection}` | `audio:${AudioSection}` | "location" | "mark" | "who-action" | "who-line" | "add-character" | "add-object" | "gen-audio" | null;

export function TimelineEditor({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const update = useProjects((s) => s.update);
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const playing = useEditor((s) => s.playing);
  const setPlaying = useEditor((s) => s.setPlaying);
  const t = useEditor((s) => s.t);
  const setT = useEditor((s) => s.setT);
  const previewMode = useEditor((s) => s.previewMode);
  const setPreviewMode = useEditor((s) => s.setPreviewMode);
  const pathView = useEditor((s) => s.pathView);
  const setPathView = useEditor((s) => s.setPathView);
  const [tab, setTab] = useState<Tab>("character");
  const [panel, setPanel] = useState<PanelId>(null);

  const beats = project.timeline.beats;
  const beat = beatAt(project, t) ?? beats[0];
  const bi = Math.max(0, beats.findIndex((b) => b.id === beat?.id));
  usePlayback(project, beat?.end ?? 0);
  usePendingModels(project);
  usePendingMotion(project);

  useEffect(() => {
    select(null);
    if (beats[0]) useEditor.getState().setT(beats[0].start);
  }, [project.id, select]); // eslint-disable-line react-hooks/exhaustive-deps

  const clip = selection?.kind === "clip" ? findClip(project, selection.id) : undefined;
  const subjectId = selection?.kind === "subject" ? selection.id : clip?.kind === "action" ? clip.subjectId : undefined;
  const activeShot = clip?.kind === "shot" ? clip : shotAt(project, t);
  // Selecting never switches the view: the 3D view is only entered on purpose (its button, or drawing a path).
  const editMode = previewMode === "edit";

  const patchClip =
    <T extends Clip>(id: string) =>
    (fn: (c: T) => void) =>
      update(project.id, (d) => {
        const c = d.timeline.clips.find((x) => x.id === id) as T | undefined;
        if (c) fn(c);
        d.timeline.duration = Math.max(d.timeline.duration, ...d.timeline.clips.map((x) => x.end));
      });
  const mutate = (fn: (d: Project) => string | null | void) => {
    let out: string | null | void = null;
    update(project.id, (d) => void (out = fn(d)));
    return out as string | null;
  };
  const selectClip = (id: string | null, open?: PanelId) => {
    select(id ? { kind: "clip", id } : null);
    setPanel(open ?? null);
    if (id) {
      const c = project.timeline.clips.find((x) => x.id === id);
      const tr = project.timeline.tracks.find((x) => x.id === c?.trackId);
      if (tr) setTab(tabOf(tr));
    }
  };

  const goBeat = (i: number) => {
    const b = beats[Math.max(0, Math.min(beats.length - 1, i))];
    if (!b) return;
    setPlaying(false);
    select(null);
    setPanel(null);
    setT(b.start);
  };

  // Lanes for this beat only: the characters in it, the animated objects of its set, their voices.
  const tracks = useMemo(() => {
    if (tab === "camera") return CAMERA_LANES;
    const here = new Set(subjectsInBeat(project, beat));
    if (beat) for (const c of project.timeline.clips) if (c.kind === "dialogue" && c.start < beat.end && c.end > beat.start) here.add(c.characterId);
    const setObjects = new Set((environmentForBeat(project, beat)?.objects ?? []).filter((o) => o.animated).map((o) => o.id));
    return project.timeline.tracks.filter((tr) => {
      if (tabOf(tr) !== tab || tr.group === "scene") return false;
      if (tr.group === "character") return here.has(tr.refId ?? "");
      if (tr.group === "object") return here.has(tr.refId ?? "") || setObjects.has(tr.refId ?? "");
      if (tr.audioKind === "voice" && tr.refId) return here.has(tr.refId);
      return true;
    });
  }, [project, beat, tab]);
  const charsInBeat = project.characters.filter((c) => beat && (beat.marks[c.id] || subjectAt(project, c.id, t)));

  const onAdd = (track: Track) => {
    if (track.group === "character" || track.group === "object") {
      const id = mutate((d) => addAction(d, track.refId!, t).id);
      if (id) selectClip(id, "action:edit");
    } else if (track.group === "camera") {
      const cam = (track.refId ?? "C1") as CameraId;
      const id = mutate((d) => {
        const s = addShot(d, t);
        if (s.params.camera !== cam) {
          const next = paramsForCamera(cam, s.params);
          s.params = cam === "C6" ? { ...next, path: seedFreePath(d, s) } : next;
          s.label = CAMERA_PRESETS[cam].name;
        }
        return s.id;
      });
      if (id) selectClip(id, cam === "C6" ? "camera:path" : "camera:edit");
    } else if (track.audioKind === "voice" && track.refId) {
      const id = mutate((d) => addLine(d, track.refId!, t));
      if (id) selectClip(id, "audio:text");
    } else if (track.group === "audio") {
      const id = mutate((d) => addSound(d, track.id, t, track.audioKind === "ambience" ? "ambience" : "sfx"));
      if (id) selectClip(id, "audio:text");
    }
  };

  const del = () => {
    if (!clip) return;
    mutate((d) => removeClip(d, clip.id));
    selectClip(null);
  };
  const toggle = (p: PanelId) => setPanel((cur) => (cur === p ? null : p));

  /* ── Bottom tools change with the selection (CapCut-style) ── */
  let tools: Tool[] = [];
  if (clip?.kind === "action") {
    const color = project.characters.find((c) => c.id === clip.subjectId)?.color ?? "#ffb020";
    const t1 = (id: ActionSection, label: string, icon: Tool["icon"]): Tool => ({ id, label, icon, color, active: panel === `action:${id}`, onClick: () => toggle(`action:${id}`) });
    tools = [
      t1("edit", "Edit", PencilSimple),
      t1("path", "Path", Path),
      t1("motion", "Motion", PersonSimpleWalk),
      t1("pose", "Pose", PersonArmsSpread),
      t1("facing", "Facing", Compass),
      t1("mocap", "Animate", Sparkle),
      { id: "split", label: "Split", icon: Scissors, color: "#64748b", onClick: () => selectClip(mutate((d) => splitClip(d, clip.id, t)) ?? clip.id) },
      { id: "dup", label: "Duplicate", icon: Copy, color: "#64748b", onClick: () => selectClip(mutate((d) => duplicateClip(d, clip.id))) },
      { id: "del", label: "Delete", icon: Trash, danger: true, onClick: del },
    ];
  } else if (clip?.kind === "shot") {
    const color = CAMERA_PRESETS[clip.params.camera].color;
    const t1 = (id: CameraSection, label: string, icon: Tool["icon"]): Tool => ({ id, label, icon, color, active: panel === `camera:${id}`, onClick: () => toggle(`camera:${id}`) });
    const free = CAMERA_PRESETS[clip.params.camera].mode === "free";
    tools = [
      t1("edit", "Edit", PencilSimple),
      ...(free ? [t1("path", "Path", Path)] : [t1("focus", "Focus", Crosshair), t1("position", "Position", ArrowsOutCardinal), t1("frame", "Frame", FrameCorners), t1("motion", "Motion", FilmSlate)]),
      { id: "split", label: "Cut here", icon: Scissors, color: "#64748b", onClick: () => selectClip(mutate((d) => splitClip(d, clip.id, t)) ?? clip.id) },
      { id: "del", label: "Delete", icon: Trash, danger: true, onClick: del },
    ];
  } else if (clip && (clip.kind === "dialogue" || clip.kind === "sfx" || clip.kind === "ambience" || clip.kind === "music")) {
    const au = clip as DialogueClip | SoundClip;
    tools = [
      ...(clip.kind !== "ambience" ? [{ id: "voice", label: clip.kind === "dialogue" ? "Voice" : "Audio", icon: Microphone, color: "#8b6cf6", active: panel === "audio:voice", onClick: () => toggle("audio:voice") } as Tool] : []),
      { id: "text", label: clip.kind === "dialogue" ? "Line" : "Describe", icon: TextAa, color: "#3ba7f5", active: panel === "audio:text", onClick: () => toggle("audio:text") },
      { id: "play", label: "Play", icon: Play, color: "#16b8a6", onClick: () => playClip(au) },
      { id: "split", label: "Split", icon: Scissors, color: "#64748b", onClick: () => selectClip(mutate((d) => splitClip(d, clip.id, t)) ?? clip.id) },
      { id: "del", label: "Delete", icon: Trash, danger: true, onClick: del },
    ];
  } else if (clip?.kind === "scene") {
    tools = [
      { id: "loc", label: "Location", icon: MapPin, color: "#7ab82b", active: panel === "location", onClick: () => toggle("location") },
      { id: "del", label: "Delete", icon: Trash, danger: true, onClick: del },
    ];
  } else if (subjectId) {
    tools = [
      { id: "add", label: "Add action", icon: Plus, color: "#7ab82b", onClick: () => selectClip(mutate((d) => addAction(d, subjectId, t).id), "action:edit") },
      { id: "mark", label: "Start mark", icon: Footprints, color: "#8b6cf6", active: panel === "mark", onClick: () => toggle("mark") },
    ];
  } else if (tab === "character") {
    tools = [
      { id: "addc", label: "Add character", icon: UserPlus, color: "#8b6cf6", active: panel === "add-character", onClick: () => toggle("add-character") },
      { id: "add", label: "Add action", icon: Plus, color: "#7ab82b", active: panel === "who-action", onClick: () => toggle("who-action") },
    ];
  } else if (tab === "scene") {
    tools = [
      { id: "addo", label: "Add object", icon: Plus, color: "#ffb020", active: panel === "add-object", onClick: () => toggle("add-object") },
      { id: "add", label: "Add action", icon: PersonSimpleWalk, color: "#7ab82b", active: panel === "who-action", onClick: () => toggle("who-action") },
      { id: "loc", label: "Location", icon: MapPin, color: "#64748b", active: panel === "location", onClick: () => toggle("location") },
    ];
  } else if (tab === "audio") {
    tools = [
      { id: "line", label: "Add line", icon: Microphone, color: "#3ba7f5", active: panel === "who-line", onClick: () => toggle("who-line") },
      { id: "sfx", label: "Add sound", icon: SpeakerHigh, color: "#16b8a6", onClick: () => selectClip(mutate((d) => addSound(d, "t-sfx", t)), "audio:text") },
      { id: "gen", label: "Generate", icon: Sparkle, color: "#8b6cf6", active: panel === "gen-audio", onClick: () => toggle("gen-audio") },
    ];
  } else {
    tools = [
      { id: "cut", label: activeShot ? "Cut here" : "Add shot", icon: Scissors, color: "#ff7a59", onClick: () => selectClip(mutate((d) => addShot(d, t).id), "camera:edit") },
      ...(activeShot
        ? [
            { id: "edit", label: "Edit shot", icon: PencilSimple, color: CAMERA_PRESETS[activeShot.params.camera].color, onClick: () => selectClip(activeShot.id, "camera:edit") } as Tool,
            { id: "motion", label: "Motion", icon: FilmSlate, color: CAMERA_PRESETS[activeShot.params.camera].color, onClick: () => selectClip(activeShot.id, "camera:motion") } as Tool,
          ]
        : []),
    ];
  }

  const panelTitle: Record<string, string> = {
    "action:edit": "Edit action",
    "action:path": "Path",
    "action:motion": "Motion",
    "action:pose": "Pose",
    "action:facing": "Facing",
    "action:mocap": "Animate",
    "camera:path": "Free camera path",
    "camera:edit": "Camera",
    "camera:focus": "Focus",
    "camera:position": "Position",
    "camera:frame": "Zoom & frame",
    "camera:motion": "Camera motion",
    "audio:voice": "Voice",
    "audio:text": "Line",
    location: "Location for this beat",
    mark: "Start mark",
    "who-action": "Add an action for…",
    "who-line": "Add a line for…",
    "add-character": "Add a character",
    "add-object": "Add an object",
    "gen-audio": "Generate this beat's audio",
  };

  const mark = subjectId && beat ? beat.marks[subjectId] : undefined;
  const subjectNow = subjectId ? subjectAt(project, subjectId, t) : undefined;

  return (
    <div className="flex h-dvh flex-col bg-background">
      {/* Top: close · beat navigation · done */}
      <header className="flex items-center gap-2 px-3 pb-2 pt-[max(env(safe-area-inset-top),10px)]">
        <button onClick={onClose} aria-label="Close timeline" className="grid size-10 place-items-center rounded-full bg-white shadow-sm active:scale-90">
          <X weight="bold" className="size-5" />
        </button>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
          <button onClick={() => goBeat(bi - 1)} disabled={bi === 0} aria-label="Previous beat" className="grid size-9 place-items-center rounded-full bg-[#16210c] text-white active:scale-90 disabled:opacity-25">
            <CaretLeft weight="bold" className="size-4" />
          </button>
          <div className="min-w-0 px-1 text-center">
            <p className="truncate text-[15px] font-extrabold leading-tight" style={{ color: beat?.color }}>
              {beat?.title ?? "—"}
            </p>
            <p className="text-[10.5px] font-bold text-muted-foreground">
              Beat {bi + 1}/{beats.length}
            </p>
          </div>
          <button onClick={() => goBeat(bi + 1)} disabled={bi >= beats.length - 1} aria-label="Next beat" className="grid size-9 place-items-center rounded-full bg-[#16210c] text-white active:scale-90 disabled:opacity-25">
            <CaretRight weight="bold" className="size-4" />
          </button>
        </div>
        <button onClick={onDone} aria-label="Lock edit and go to render" className="flex h-10 items-center gap-1 rounded-full bg-brand-gradient px-3.5 text-sm font-extrabold text-white shadow-md active:scale-95">
          <Check weight="bold" className="size-4" /> Done
        </button>
      </header>

      {/* Preview: always half the screen, letterboxed for any aspect ratio */}
      <div className="relative mx-2 h-[50dvh] shrink-0 overflow-hidden rounded-[26px] bg-[#1b2413]">
        <FitFrame aspect={aspectRatio(project)}>
          <SceneView
            project={project}
            mode={editMode ? "edit" : "shot"}
            isolateId={subjectId}
            selectedClip={clip?.kind === "action" ? clip : null}
            selectedShot={clip?.kind === "shot" ? clip : null}
            onSelectSubject={(id) => {
              // Picking someone in the preview selects their action at the playhead (or the nearest one this beat).
              setTab(project.characters.some((c) => c.id === id) ? "character" : "scene");
              const acts = project.timeline.clips.filter((c): c is ActionClip => c.kind === "action" && c.subjectId === id && !!beat && c.start < beat.end && c.end > beat.start).sort((a, b) => a.start - b.start);
              const a = acts.find((c) => t >= c.start && t <= c.end) ?? acts.filter((c) => c.start <= t).at(-1) ?? acts[0];
              if (a) {
                select({ kind: "clip", id: a.id });
                setPanel((p) => (p?.startsWith("action:") ? p : null));
              } else {
                select({ kind: "subject", id });
                setPanel(null);
              }
            }}
            onPathChange={clip?.kind === "action" ? (pts) => patchClip<ActionClip>(clip.id)((c) => void (c.path = pts)) : undefined}
            onShotPathChange={clip?.kind === "shot" ? (pts) => patchClip<ShotClip>(clip.id)((c) => void (c.params.path = pts)) : undefined}
            onMoveSubject={(id, dx, dy, dz, dYaw) =>
              update(project.id, (d) => {
                const b = d.timeline.beats.find((x) => x.id === beat?.id);
                if (!b) return;
                const r = (v: number) => Math.round(v * 100) / 100;
                const s0 = subjectAt(d, id, b.start);
                const cur = b.marks[id] ?? { x: s0?.position[0] ?? 0, z: s0?.position[2] ?? 0, facing: s0?.facing ?? 0 };
                const y0 = cur.y ?? s0?.position[1] ?? 0;
                const y = r(Math.max(0, y0 + dy));
                b.marks[id] = { x: r(cur.x + dx), z: r(cur.z + dz), facing: Math.round(cur.facing + dYaw), ...(y > 0.005 || cur.y !== undefined ? { y } : {}) };
                // Paths are absolute: move them with the subject so the blocking keeps its shape.
                for (const c of d.timeline.clips)
                  if (c.kind === "action" && c.subjectId === id && c.start >= b.start - 1e-6 && c.start < b.end)
                    c.path = c.path.map((p) => ({ ...p, x: r(p.x + dx), z: r(p.z + dz), ...(p.y !== undefined ? { y: r(Math.max(0, p.y + dy)) } : {}) }));
              })
            }
          />
        </FitFrame>
        {/* Shot view / 3D view, always reachable from the preview (every tab) */}
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <button
            onClick={() => setPreviewMode(editMode ? "shot" : "edit")}
            aria-label={editMode ? "Back to the shot view" : "Open the 3D view"}
            className="flex h-8 items-center gap-1.5 rounded-full bg-black/55 pl-2 pr-3 text-[11px] font-extrabold text-white shadow backdrop-blur-md active:scale-95"
          >
            {editMode ? <VideoCamera weight="fill" className="size-4" /> : <Cube weight="fill" className="size-4" />}
            {editMode ? "Shot view" : "3D view"}
          </button>
          {!editMode && activeShot ? (
            <span className="pointer-events-none rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white shadow" style={{ background: CAMERA_PRESETS[activeShot.params.camera].color }}>
              {activeShot.shotId} · {CAMERA_PRESETS[activeShot.params.camera].name}
            </span>
          ) : null}
        </div>
        {editMode ? (
          <div className="absolute right-3 top-3 flex flex-col gap-1">
            {(["persp", "top", "front", "side"] as const).map((v) => (
              <button key={v} onClick={() => setPathView(v)} className={cn("h-7 rounded-full px-2.5 text-[10.5px] font-extrabold capitalize shadow", pathView === v ? "bg-white text-[#16210c]" : "bg-black/45 text-white")}>
                {v === "persp" ? "3D" : v}
              </button>
            ))}
          </div>
        ) : null}
        {tab === "camera" && activeShot ? (
          <div className="absolute inset-x-0 bottom-14 flex justify-center">
            <CameraSquares
              size={48}
              project={project}
              shot={activeShot}
              onPick={(cam) =>
                patchClip<ShotClip>(activeShot.id)((c) => {
                  const next = paramsForCamera(cam, c.params);
                  const inBeat = beat ? Object.keys(beat.marks) : [];
                  const path = cam === "C6" && !c.params.path?.length ? seedFreePath(project, c) : c.params.path;
                  c.params = { ...next, path, anchorId: next.anchorId ?? project.characters.find((ch) => inBeat.includes(ch.id) && !c.params.focus.subjectIds.includes(ch.id))?.id };
                  c.label = CAMERA_PRESETS[cam].name;
                })
              }
            />
          </div>
        ) : null}
        {/* floating transport */}
        <div className="absolute inset-x-0 bottom-2.5 flex justify-center">
          <div className="flex items-center gap-1 rounded-full bg-black/55 p-1 pr-3 text-white shadow-lg backdrop-blur-md">
            <button onClick={() => (setPlaying(false), setT(beat?.start ?? 0))} aria-label="Back to beat start" className="grid size-9 place-items-center rounded-full active:scale-90">
              <SkipBack weight="fill" className="size-4" />
            </button>
            <button onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"} className="grid size-9 place-items-center rounded-full bg-white text-[#16210c] active:scale-90">
              {playing ? <Pause weight="fill" className="size-4" /> : <Play weight="fill" className="size-4" />}
            </button>
            <span className="pl-1.5 font-mono text-[11px] font-semibold">
              {formatTime(t - (beat?.start ?? 0))} <span className="text-white/55">/ {formatTime((beat?.end ?? 0) - (beat?.start ?? 0))}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 px-2 pt-2">
        {TABS.map((tb) => {
          const on = tab === tb.id;
          return (
            <button
              key={tb.id}
              onClick={() => {
                setTab(tb.id);
                select(null);
                setPanel(null);
              }}
              className={cn("flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-[12px] font-extrabold transition", on ? "text-white shadow-md" : "bg-white text-foreground/70")}
              style={on ? { background: tb.color } : undefined}
            >
              <tb.icon weight="fill" className="size-4" /> {tb.label}
            </button>
          );
        })}
      </div>

      {/* Tracks + panels that slide up over them (the preview never shrinks) */}
      <div className="relative flex min-h-0 flex-1 flex-col pt-1">
        {beat ? <Tracks project={project} tracks={tracks} range={{ start: beat.start, end: beat.end }} onSelectClip={(id) => selectClip(id)} onAdd={onAdd} onMoveClip={(id, s, e) => patchClip<Clip>(id)((c) => ((c.start = s), (c.end = e)))} /> : null}
        <ToolPanel open={!!panel} title={panel ? panelTitle[panel] : ""} onClose={() => setPanel(null)} tone={TABS.find((x) => x.id === tab)?.color}>
          {panel?.startsWith("action:") && clip?.kind === "action" ? <ActionPanel project={project} clip={clip} patch={patchClip<ActionClip>(clip.id)} section={panel.slice(7) as ActionSection} /> : null}
          {panel?.startsWith("camera:") && clip?.kind === "shot" ? <CameraPanel project={project} clip={clip} patch={patchClip<ShotClip>(clip.id)} section={panel.slice(7) as CameraSection} /> : null}
          {panel?.startsWith("audio:") && clip && (clip.kind === "dialogue" || clip.kind === "sfx" || clip.kind === "ambience" || clip.kind === "music") ? (
            <AudioPanel project={project} clip={clip as DialogueClip | SoundClip} patch={patchClip<DialogueClip | SoundClip>(clip.id)} section={panel.slice(6) as AudioSection} />
          ) : null}
          {panel === "location" && beat ? (
            <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {project.environments.map((e) => (
                <Chip
                  key={e.id}
                  className="h-10"
                  active={beat.environmentId === e.id}
                  color="#7ab82b"
                  onClick={() =>
                    update(project.id, (d) => {
                      const b = d.timeline.beats.find((x) => x.id === beat.id);
                      if (b) b.environmentId = e.id;
                      for (const c of d.timeline.clips)
                        if (c.kind === "scene" && c.start >= beat.start && c.start < beat.end) {
                          c.environmentId = e.id;
                          c.label = e.name;
                        }
                    })
                  }
                >
                  <MapPin weight="fill" /> {e.name}
                </Chip>
              ))}
            </div>
            <div className="space-y-1.5">
              <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">Look for this beat</p>
              <LookFields
                look={beat.look}
                inherit={environmentForBeat(project, beat)?.lighting ?? project.style.lighting}
                onChange={(l) =>
                  update(project.id, (d) => {
                    const b = d.timeline.beats.find((x) => x.id === beat.id);
                    if (b) b.look = l;
                  })
                }
              />
              <p className="text-[11.5px] text-muted-foreground">Overrides the set&apos;s lighting for every shot in this beat; a shot can override it again.</p>
            </div>
            </div>
          ) : null}
          {panel === "add-character" || panel === "add-object" ? (
            <AddSubject
              project={project}
              kind={panel === "add-character" ? "character" : "object"}
              onAdded={(id) => {
                select({ kind: "subject", id });
                setPanel(null);
              }}
            />
          ) : null}
          {panel === "gen-audio" ? <AudioBatch project={project} /> : null}
          {panel === "who-action" || panel === "who-line" ? (
            <div className="grid grid-cols-2 gap-2">
              {(panel === "who-line" ? project.characters : tab === "scene" ? project.environments.flatMap((e) => (e.id === beat?.environmentId ? e.objects.filter((o) => o.animated) : [])) : charsInBeat).map((s) => {
                const color = "color" in s && typeof s.color === "string" && !("shape" in s) ? s.color : "#ffb020";
                return (
                  <button
                    key={s.id}
                    onClick={() => (panel === "who-line" ? selectClip(mutate((d) => addLine(d, s.id, t)), "audio:text") : selectClip(mutate((d) => addAction(d, s.id, t).id), "action:edit"))}
                    className="flex items-center gap-2 rounded-[18px] p-3 text-left text-sm font-extrabold text-white active:scale-95"
                    style={{ background: color }}
                  >
                    {"shape" in s ? <Cube weight="fill" className="size-5" /> : <UsersThree weight="fill" className="size-5" />}
                    <span className="truncate">{s.name}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
          {panel === "mark" && subjectId && beat ? (
            <div className="space-y-2">
              <p className="text-[12px] text-muted-foreground">Where {subjectName(project, subjectId)} stands when “{beat.title}” opens.</p>
              {(["x", "z", "facing"] as const).map((k) => {
                const fallback = k === "facing" ? subjectNow?.facing : k === "x" ? subjectNow?.position[0] : subjectNow?.position[2];
                const val = mark?.[k] ?? fallback ?? 0;
                return (
                  <label key={k} className="flex items-center gap-3 text-[11px] font-extrabold">
                    <span className="w-14 uppercase text-muted-foreground">{k === "x" ? "Left/right" : k === "z" ? "Depth" : "Facing"}</span>
                    <input
                      type="range"
                      min={k === "facing" ? -180 : -8}
                      max={k === "facing" ? 180 : 8}
                      step={k === "facing" ? 5 : 0.1}
                      value={val}
                      onChange={(e) =>
                        update(project.id, (d) => {
                          const b = d.timeline.beats.find((x) => x.id === beat.id);
                          if (!b) return;
                          const cur = b.marks[subjectId] ?? { x: subjectNow?.position[0] ?? 0, z: subjectNow?.position[2] ?? 0, facing: subjectNow?.facing ?? 0 };
                          b.marks[subjectId] = { ...cur, [k]: Number(e.target.value) };
                        })
                      }
                      className="flex-1 accent-[var(--brand-500)]"
                    />
                    <span className="w-10 text-right font-mono">{val.toFixed(k === "facing" ? 0 : 1)}</span>
                  </label>
                );
              })}
            </div>
          ) : null}
        </ToolPanel>
      </div>

      <ToolBar
        tools={tools}
        lead={
          selection ? (
            <button onClick={() => selectClip(null)} aria-label="Deselect" className="flex min-w-[56px] flex-col items-center gap-1 pt-1 text-[10.5px] font-extrabold text-foreground/70">
              <span className="grid size-11 place-items-center rounded-[16px] bg-[#16210c] text-white">
                <CaretLeft weight="bold" className="size-5" />
              </span>
              Back
            </button>
          ) : null
        }
      />
    </div>
  );
}
