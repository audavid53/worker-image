"use client";

import { useEffect, useMemo, useRef } from "react";
import { Box, Camera, Eye, Footprints, MapPin, Minus, Pause, Play, Plus, SkipBack, Users, Video, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { useProjects } from "@/lib/store";
import { useEditor, type Filter } from "@/lib/editor-store";
import { beatAt, shotAt, subjectAt, subjectName } from "@/lib/scene-state";
import { addAction, addShot, findClip, removeClip } from "@/lib/timeline-ops";
import { CAMERA_PRESETS, paramsForCamera } from "@/lib/camera";
import { POSES, type ActionClip, type Clip, type DialogueClip, type Project, type SceneClip, type ShotClip, type SoundClip } from "@/lib/types";
import { formatTime } from "@/lib/utils";
import { AspectFrame, SceneView } from "../timeline/scene-view";
import { MultiCam } from "../timeline/multicam";
import { filterOf, Tracks } from "../timeline/tracks";
import { ActionInspector, AudioInspector, CameraInspector, SceneInspector, speak } from "../timeline/inspectors";

const FILTERS: { id: Filter; label: string; icon: typeof Camera; color: string }[] = [
  { id: "camera", label: "Camera", icon: Camera, color: "#ff7a59" },
  { id: "sound", label: "Sound", icon: Volume2, color: "#3ba7f5" },
  { id: "characters", label: "Characters", icon: Users, color: "#8b6cf6" },
  { id: "objects", label: "Objects", icon: Box, color: "#ffb020" },
  { id: "scene", label: "Scene", icon: MapPin, color: "#7ab82b" },
];

function usePlayback(project: Project, duration: number) {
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
      if (t >= duration) {
        st.setT(duration);
        st.setPlaying(false);
        return;
      }
      // Fire dialogue / sounds whose start we just crossed.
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
  }, [playing, duration, project]);
}

function BeatScrubber({ project, duration }: { project: Project; duration: number }) {
  const t = useEditor((s) => s.t);
  const setT = useEditor((s) => s.setT);
  const ref = useRef<HTMLDivElement>(null);
  const scrub = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setT(Math.max(0, Math.min(duration, ((clientX - r.left) / r.width) * duration)));
  };
  const current = beatAt(project, t);
  return (
    <div className="px-3">
      <div
        ref={ref}
        className="relative flex h-9 touch-none gap-1 rounded-2xl bg-white p-1 shadow-sm"
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          useEditor.getState().setPlaying(false);
          scrub(e.clientX);
        }}
        onPointerMove={(e) => e.buttons && scrub(e.clientX)}
      >
        {project.timeline.beats.map((b) => (
          <div
            key={b.id}
            className="flex min-w-0 items-center justify-center overflow-hidden rounded-xl px-1.5 text-[10.5px] font-extrabold transition"
            style={{ flex: `${Math.max(0.5, b.end - b.start)} 1 0`, background: current?.id === b.id ? b.color : `${b.color}26`, color: current?.id === b.id ? "#fff" : b.color }}
          >
            <span className="truncate">{b.title}</span>
          </div>
        ))}
        <span className="pointer-events-none absolute -bottom-1 -top-1 w-1 rounded-full bg-[#16210c] shadow" style={{ left: `calc(${(t / Math.max(0.01, duration)) * 100}% - 2px)` }} />
      </div>
    </div>
  );
}

export function TimelinePhase({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const filters = useEditor((s) => s.filters);
  const toggleFilter = useEditor((s) => s.toggleFilter);
  const playing = useEditor((s) => s.playing);
  const setPlaying = useEditor((s) => s.setPlaying);
  const t = useEditor((s) => s.t);
  const setT = useEditor((s) => s.setT);
  const previewMode = useEditor((s) => s.previewMode);
  const setPreviewMode = useEditor((s) => s.setPreviewMode);
  const duration = Math.max(project.timeline.duration, ...project.timeline.clips.map((c) => c.end), 1);
  usePlayback(project, duration);

  // Reset selection when entering the stage / switching projects.
  useEffect(() => select(null), [project.id, select]);

  const clip = selection?.kind === "clip" ? findClip(project, selection.id) : undefined;
  const subjectId = selection?.kind === "subject" ? selection.id : clip?.kind === "action" ? clip.subjectId : undefined;

  const patchClip = <T extends Clip>(id: string) => (fn: (c: T) => void) =>
    update(project.id, (d) => {
      const c = d.timeline.clips.find((x) => x.id === id) as T | undefined;
      if (c) fn(c);
      d.timeline.duration = Math.max(d.timeline.duration, ...d.timeline.clips.map((x) => x.end));
    });

  const isolated = useMemo(() => {
    const tracks = project.timeline.tracks;
    if (!selection) return tracks.filter((tr) => filters[filterOf(tr)]);
    if (subjectId) return tracks.filter((tr) => tr.refId === subjectId);
    if (clip) return tracks.filter((tr) => tr.id === clip.trackId);
    return tracks;
  }, [project.timeline.tracks, selection, subjectId, clip, filters]);

  const activeShot = clip?.kind === "shot" ? clip : undefined;
  const editMode = !!subjectId || previewMode === "edit";
  const currentShot = shotAt(project, t);
  const currentBeat = beatAt(project, t);

  const onPathChange = clip?.kind === "action" ? (pts: ActionClip["path"]) => patchClip<ActionClip>(clip.id)((c) => void (c.path = pts)) : undefined;

  const newAction = (sid: string) => {
    let id = "";
    update(project.id, (d) => void (id = addAction(d, sid, t).id));
    select({ kind: "clip", id });
  };

  if (!project.timeline.beats.length) {
    return <p className="p-6 text-center text-sm text-muted-foreground">The timeline is built when you approve the sets.</p>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <BeatScrubber project={project} duration={duration} />

      {/* Contextual options (top) */}
      <div className="no-scrollbar flex min-h-9 items-center gap-1.5 overflow-x-auto px-3">
        {selection ? (
          <Chip onClick={() => select(null)} className="bg-[#16210c] text-white">
            <X /> {clip?.kind === "shot" ? clip.shotId : subjectId ? subjectName(project, subjectId) : clip?.label ?? "Done"}
          </Chip>
        ) : (
          <>
            <Chip active={previewMode === "shot"} color="#ff7a59" onClick={() => setPreviewMode("shot")}>
              <Video /> Shot view
            </Chip>
            <Chip active={previewMode === "edit"} color="#3ba7f5" onClick={() => setPreviewMode("edit")}>
              <Eye /> Edit view
            </Chip>
          </>
        )}
        {subjectId ? (
          <>
            <Chip onClick={() => newAction(subjectId)}>
              <Plus /> Add action
            </Chip>
            {project.characters.some((c) => c.id === subjectId)
              ? POSES.slice(0, 6).map((p) => (
                  <Chip
                    key={p}
                    active={clip?.kind === "action" && clip.pose === p}
                    color="#8b6cf6"
                    className="capitalize"
                    onClick={() => {
                      if (clip?.kind === "action") patchClip<ActionClip>(clip.id)((c) => void (c.pose = p));
                      else {
                        let id = "";
                        update(project.id, (d) => {
                          const a = addAction(d, subjectId, t);
                          a.pose = p;
                          a.label = p.replace("-", " ");
                          id = a.id;
                        });
                        select({ kind: "clip", id });
                      }
                    }}
                  >
                    {p.replace(/-/g, " ")}
                  </Chip>
                ))
              : null}
          </>
        ) : !selection ? (
          <>
            <Chip
              onClick={() => {
                let id = "";
                update(project.id, (d) => void (id = addShot(d, t).id));
                select({ kind: "clip", id });
              }}
            >
              <Camera /> {currentShot ? "Cut here" : "Add shot"}
            </Chip>
            {project.characters
              .filter((c) => currentBeat && subjectAt(project, c.id, t) && Object.keys(currentBeat.marks).includes(c.id))
              .map((c) => (
                <Chip key={c.id} onClick={() => select({ kind: "subject", id: c.id })}>
                  <Footprints style={{ color: c.color }} /> {c.name.split(" ")[0]}
                </Chip>
              ))}
          </>
        ) : null}
      </div>

      {/* Preview */}
      <div className="px-3">
        {activeShot ? (
          <MultiCam
            project={project}
            shot={activeShot}
            onPick={(cam) =>
              patchClip<ShotClip>(activeShot.id)((c) => {
                const next = paramsForCamera(cam, c.params);
                c.params = { ...next, anchorId: next.anchorId ?? project.characters.find((ch) => !c.params.focus.subjectIds.includes(ch.id))?.id };
                c.label = CAMERA_PRESETS[cam].name;
              })
            }
          />
        ) : (
          <AspectFrame project={project} maxH={selection ? "28dvh" : "34dvh"}>
            <SceneView
              project={project}
              mode={editMode ? "edit" : "shot"}
              isolateId={subjectId}
              selectedClip={clip?.kind === "action" ? clip : null}
              onSelectSubject={(id) => select({ kind: "subject", id })}
              onPathChange={onPathChange}
            />
            {!editMode && currentShot ? (
              <span className="pointer-events-none absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white shadow" style={{ background: CAMERA_PRESETS[currentShot.params.camera].color }}>
                {currentShot.shotId} · {currentShot.params.camera} {CAMERA_PRESETS[currentShot.params.camera].short}
              </span>
            ) : null}
            <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/55 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">{formatTime(t)}</span>
          </AspectFrame>
        )}
      </div>

      {/* Filters + transport */}
      {!selection ? (
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3">
          {FILTERS.map((f) => (
            <Chip key={f.id} active={filters[f.id]} color={f.color} onClick={() => toggleFilter(f.id)}>
              <f.icon /> {f.label}
            </Chip>
          ))}
        </div>
      ) : null}
      <div className="flex items-center gap-2 px-3">
        <Button size="iconSm" variant="ghost" onClick={() => (setPlaying(false), setT(currentBeat?.start ?? 0))} aria-label="Back to beat start">
          <SkipBack />
        </Button>
        <Button size="icon" variant="primary" className="rounded-full" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <Pause /> : <Play />}
        </Button>
        <span className="font-mono text-xs font-semibold">
          {formatTime(t)} <span className="text-muted-foreground">/ {formatTime(duration)}</span>
        </span>
        <span className="flex-1" />
        <Button size="iconSm" variant="ghost" onClick={() => useEditor.getState().setPxPerSec(useEditor.getState().pxPerSec * 0.75)} aria-label="Zoom out">
          <Minus />
        </Button>
        <Button size="iconSm" variant="ghost" onClick={() => useEditor.getState().setPxPerSec(useEditor.getState().pxPerSec * 1.33)} aria-label="Zoom in">
          <Plus />
        </Button>
      </div>

      {/* Tracks (isolated when something is selected) + inspector */}
      <div className={selection ? "flex shrink-0 flex-col" : "flex min-h-0 flex-1 flex-col"} style={selection ? { height: 24 + Math.min(3, isolated.length) * 44 + 8 } : undefined}>
        <Tracks
          project={project}
          tracks={isolated}
          compact={!!selection}
          onSelectClip={(id) => select(id ? { kind: "clip", id } : null)}
          onMoveClip={(id, s, e) =>
            patchClip<Clip>(id)((c) => {
              c.start = s;
              c.end = e;
            })
          }
        />
      </div>
      {selection ? (
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto rounded-t-[26px] bg-white px-4 pb-4 pt-3 shadow-dock">
          {clip?.kind === "action" ? (
            <ActionInspector
              project={project}
              clip={clip}
              patch={patchClip<ActionClip>(clip.id)}
              onDelete={() => (update(project.id, (d) => removeClip(d, clip.id)), select(null))}
              onAddNext={() => {
                let id = "";
                update(project.id, (d) => void (id = addAction(d, clip.subjectId, clip.end).id));
                select({ kind: "clip", id });
              }}
            />
          ) : clip?.kind === "shot" ? (
            <CameraInspector
              project={project}
              clip={clip}
              patch={patchClip<ShotClip>(clip.id)}
              onDelete={() => (update(project.id, (d) => removeClip(d, clip.id)), select(null))}
              onSplit={() => {
                if (t <= clip.start + 0.2 || t >= clip.end - 0.2) return;
                let id = "";
                update(project.id, (d) => void (id = addShot(d, t).id));
                select({ kind: "clip", id });
              }}
            />
          ) : clip?.kind === "dialogue" || clip?.kind === "sfx" || clip?.kind === "ambience" || clip?.kind === "music" ? (
            <AudioInspector project={project} clip={clip as DialogueClip | SoundClip} patch={patchClip<DialogueClip | SoundClip>(clip.id)} onDelete={() => (update(project.id, (d) => removeClip(d, clip.id)), select(null))} />
          ) : clip?.kind === "scene" ? (
            <SceneInspector project={project} clip={clip as SceneClip} patch={patchClip<SceneClip>(clip.id)} />
          ) : subjectId ? (
            <SubjectPanel project={project} id={subjectId} onAdd={() => newAction(subjectId)} />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function SubjectPanel({ project, id, onAdd }: { project: Project; id: string; onAdd: () => void }) {
  const update = useProjects((s) => s.update);
  const t = useEditor((s) => s.t);
  const select = useEditor((s) => s.select);
  const beat = beatAt(project, t);
  const mark = beat?.marks[id];
  const s = subjectAt(project, id, t);
  const setMark = (patch: Partial<{ x: number; z: number; facing: number }>) =>
    update(project.id, (d) => {
      const b = d.timeline.beats.find((x) => x.id === beat?.id);
      if (!b) return;
      b.marks[id] = { x: mark?.x ?? s?.position[0] ?? 0, z: mark?.z ?? s?.position[2] ?? 0, facing: mark?.facing ?? s?.facing ?? 0, ...patch };
    });
  const actions = project.timeline.clips.filter((c): c is ActionClip => c.kind === "action" && c.subjectId === id && !!beat && c.start >= beat.start && c.start < beat.end);
  return (
    <div className="space-y-3">
      <p className="text-sm font-bold">{subjectName(project, id)} · {beat?.title}</p>
      <div className="space-y-1.5 rounded-2xl bg-muted p-3">
        <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">Opening mark</p>
        {(["x", "z", "facing"] as const).map((k) => (
          <label key={k} className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="w-12 uppercase">{k}</span>
            <input
              type="range"
              min={k === "facing" ? -180 : -8}
              max={k === "facing" ? 180 : 8}
              step={k === "facing" ? 5 : 0.1}
              value={(mark?.[k] ?? (k === "facing" ? s?.facing : k === "x" ? s?.position[0] : s?.position[2])) ?? 0}
              onChange={(e) => setMark({ [k]: Number(e.target.value) })}
              className="flex-1 accent-[var(--brand-500)]"
            />
            <span className="w-10 text-right font-mono">{((mark?.[k] ?? 0) as number).toFixed(k === "facing" ? 0 : 1)}</span>
          </label>
        ))}
      </div>
      <div className="space-y-1.5">
        <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">Actions in this beat</p>
        {actions.map((a) => (
          <button key={a.id} onClick={() => select({ kind: "clip", id: a.id })} className="flex w-full items-center justify-between rounded-xl bg-white px-3 py-2 text-left text-sm shadow-sm ring-1 ring-border">
            <span className="font-semibold">{a.label}</span>
            <span className="font-mono text-[10px] text-muted-foreground">
              {formatTime(a.start)}–{formatTime(a.end)}
            </span>
          </button>
        ))}
        <Button variant="soft" className="w-full" onClick={onAdd}>
          <Plus /> Add action at {formatTime(t)}
        </Button>
      </div>
    </div>
  );
}
