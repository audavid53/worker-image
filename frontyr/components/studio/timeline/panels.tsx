"use client";
// Content of the panels that slide up from the timeline's bottom toolbar.
import { useState } from "react";
import { Eraser, HandTap, MagicWand, Pause, Play, Plus, Sparkle, UploadSimple } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/chip";
import { Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api, uploadFile } from "@/lib/api";
import { CAMERA_PRESETS, clampSize, describeCamera, sizeLabel, solveCamera } from "@/lib/camera";
import { useEditor } from "@/lib/editor-store";
import { actionStart } from "@/lib/timeline-ops";
import { beatAt, lookupAt, subjectName } from "@/lib/scene-state";
import {
  ACTION_MOTIONS,
  ANGLES,
  CAMERA_IDS,
  FOCUS_PARTS,
  FRAMES,
  HEIGHTS,
  HOLD_PLACES,
  POSES,
  type Look,
  type ActionClip,
  type CameraParams,
  type DialogueClip,
  type Focus,
  type Project,
  type ShotClip,
  type SoundClip,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { ensureSections, insertKey, removeKey, sectionIndex } from "@/lib/keys";
import type { MotionSection, PathPoint } from "@/lib/types";
import { KeyLane, PacingLane } from "./key-lanes";
import { HOLD_WORDS, MOTION_INFO, POSE_INFO } from "@/lib/motions";
import { movementWords, shotsInRange } from "@/lib/render";
import { DEFAULT_VOICE, ELEVEN_VOICES } from "@/lib/voices";
import { useCredits } from "@/lib/use-credits";
import { useProjects } from "@/lib/store";
import { rigFor, rigUrl } from "@/lib/rig";

type Patch<T> = (fn: (c: T) => void) => void;

export function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

function ChipGrid<T extends string>({ values, value, onPick, color, label = (v) => v.replace(/-/g, " "), allowed }: { values: readonly T[]; value: T; onPick: (v: T) => void; color: string; label?: (v: T) => string; allowed?: readonly T[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((v) => (
        <Chip key={v} active={value === v} color={color} disabled={allowed ? !allowed.includes(v) : false} onClick={() => onPick(v)} className="h-9 capitalize disabled:opacity-30">
          {label(v)}
        </Chip>
      ))}
    </div>
  );
}

function Times({ start, end, onChange }: { start: number; end: number; onChange: (s: number, e: number) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="text-[11px] font-semibold text-muted-foreground">
        Start (s)
        <Input type="number" step="0.1" min={0} value={Math.round(start * 10) / 10} onChange={(e) => onChange(Number(e.target.value), end)} className="mt-1 h-10" />
      </label>
      <label className="text-[11px] font-semibold text-muted-foreground">
        End (s)
        <Input type="number" step="0.1" min={0} value={Math.round(end * 10) / 10} onChange={(e) => onChange(start, Number(e.target.value))} className="mt-1 h-10" />
      </label>
    </div>
  );
}

/* ───────────────────────── Actions ───────────────────────── */

export type ActionSection = "edit" | "path" | "motion" | "pose" | "facing" | "mocap";

/** Lighting and look overrides for a beat or a shot (empty = inherit from the set / beat). */
export function LookFields({ look, onChange, inherit }: { look?: Look; onChange: (l: Look | undefined) => void; inherit: string }) {
  const set = (k: keyof Look, v: string) => {
    const next = { ...(look ?? {}), [k]: v || undefined };
    onChange(Object.values(next).some(Boolean) ? next : undefined);
  };
  return (
    <div className="space-y-2">
      <Input value={look?.lighting ?? ""} onChange={(e) => set("lighting", e.target.value)} placeholder={`Lighting (inherits: ${inherit.slice(0, 60)})`} />
      <Input value={look?.grade ?? ""} onChange={(e) => set("grade", e.target.value)} placeholder="Colour / style change (e.g. darker, neon reflections)" />
    </div>
  );
}

/** Who holds this object during the clip. */
function HeldBy({ project, clip, patch }: { project: Project; clip: ActionClip; patch: Patch<ActionClip> }) {
  const holders = [...project.characters.map((c) => ({ id: c.id, name: c.name, color: c.color })), ...project.environments.flatMap((e) => e.objects.filter((o) => o.animated && o.id !== clip.subjectId).map((o) => ({ id: o.id, name: o.name, color: "#ffb020" })))];
  return (
    <Section title="Held by">
      <div className="flex flex-wrap gap-1.5">
        <Chip active={!clip.holder} className="h-9" onClick={() => patch((c) => void (c.holder = undefined))}>
          Nobody
        </Chip>
        {holders.map((h) => (
          <Chip key={h.id} active={clip.holder?.id === h.id} color={h.color} className="h-9" onClick={() => patch((c) => void (c.holder = { id: h.id, at: c.holder?.at ?? "right-hand" }))}>
            {h.name}
          </Chip>
        ))}
      </div>
      {clip.holder ? (
        <>
          <Segmented value={clip.holder.at} onChange={(v) => patch((c) => void (c.holder = { id: c.holder!.id, at: v }))} options={HOLD_PLACES.map((p) => ({ value: p, label: HOLD_WORDS[p].replace(/^in the |^in |^on /, "") }))} />
          <p className="text-[11.5px] text-muted-foreground">It rides with the holder and stays where it is let go when the clip ends. Rendered block-outs hide props in hands; the prompt names who holds it.</p>
        </>
      ) : null}
    </Section>
  );
}

/** How this action's path will read in the video prompt, through each shot that sees it. */
function PromptPreview({ project, clip }: { project: Project; clip: ActionClip }) {
  const name = subjectName(project, clip.subjectId);
  const lines = shotsInRange(project, clip.start, clip.end).flatMap((sh) =>
    movementWords(project, sh, Math.max(sh.start, clip.start), Math.min(sh.end, clip.end))
      .filter((l) => l.startsWith(name))
      .map((l) => `${sh.shotId}: ${l}`),
  );
  if (!lines.length) return null;
  return (
    <div className="rounded-[16px] bg-muted p-2.5">
      <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">In the prompt</p>
      {lines.map((l) => (
        <p key={l} className="text-[11.5px] leading-snug">
          {l}.
        </p>
      ))}
    </div>
  );
}

export function ActionPanel({ project, clip, patch, section }: { project: Project; clip: ActionClip; patch: Patch<ActionClip>; section: ActionSection }) {
  const draw = useEditor((s) => s.drawPath);
  const setDraw = useEditor((s) => s.setDrawPath);
  const pathView = useEditor((s) => s.pathView);
  const setPathView = useEditor((s) => s.setPathView);
  const setPreviewMode = useEditor((s) => s.setPreviewMode);
  const [busy, setBusy] = useState(false);
  const color = project.characters.find((c) => c.id === clip.subjectId)?.color ?? "#ffb020";

  if (section === "edit")
    return (
      <div className="space-y-3">
        <Section title="Action">
          <Input value={clip.label} onChange={(e) => patch((c) => void (c.label = e.target.value))} className="h-11 font-bold" />
        </Section>
        <Section title="Sound the action makes">
          <Input value={clip.sound} onChange={(e) => patch((c) => void (c.sound = e.target.value))} />
        </Section>
        <Section title="Path note">
          <Textarea rows={2} className="min-h-0" value={clip.pathNote} onChange={(e) => patch((c) => void (c.pathNote = e.target.value))} />
        </Section>
        <Section title="Motion note (speed, holds, easing)">
          <Textarea rows={2} className="min-h-0" value={clip.motionNote} onChange={(e) => patch((c) => void (c.motionNote = e.target.value))} />
        </Section>
        {!project.characters.some((c) => c.id === clip.subjectId) ? <HeldBy project={project} clip={clip} patch={patch} /> : null}
        <Times start={clip.start} end={clip.end} onChange={(s, e) => patch((c) => ((c.start = Math.max(0, s)), (c.end = Math.max(s + 0.1, e))))} />
      </div>
    );

  if (section === "path") {
    const suggest = async () => {
      setBusy(true);
      try {
        const env = project.environments.find((e) => e.id === beatAt(project, clip.start)?.environmentId) ?? project.environments[0];
        const set = (env?.objects ?? []).map((o) => `${o.name}: centre (${o.position[0]}, ${o.position[2]}), size ${o.scale[0]}×${o.scale[2]} m`).join("\n") + `\nSet bounds: ±${(env?.size[0] ?? 10) / 2} x, ±${(env?.size[1] ?? 10) / 2} z`;
        const r = await api<{ offline: boolean; data: { path: { x: number; z: number }[]; facing: number | null } }>("/api/ai/path", { subject: subjectName(project, clip.subjectId), action: `${clip.label}. ${clip.pathNote}. ${clip.motionNote}`, start: actionStart(project, clip), set });
        patch((c) => {
          c.path = r.data.path;
          if (r.data.facing !== null) c.facing = r.data.facing;
          if (c.motion === "idle") c.motion = "walk";
        });
        toast(r.offline ? "Path sketched (offline heuristic)." : "Path planned around the set.", "success");
      } catch (e) {
        toast(e instanceof Error ? e.message : "Could not plan a path", "error");
      } finally {
        setBusy(false);
      }
    };
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <button onClick={() => (setDraw(!draw), !draw && (setPreviewMode("edit"), setPathView("top")))} className={cn("flex flex-col items-center gap-1 rounded-[18px] py-3 text-[11px] font-extrabold", draw ? "text-white" : "")} style={{ background: draw ? color : `${color}1f`, color: draw ? undefined : color }}>
            <HandTap weight="fill" className="size-6" /> {draw ? "Tap floor…" : "Draw"}
          </button>
          <button onClick={suggest} disabled={busy} className="flex flex-col items-center gap-1 rounded-[18px] bg-violet/12 py-3 text-[11px] font-extrabold text-violet disabled:opacity-50">
            <MagicWand weight="fill" className={cn("size-6", busy && "animate-spin")} /> AI path
          </button>
          <button onClick={() => patch((c) => void (c.path = []))} disabled={!clip.path.length} className="flex flex-col items-center gap-1 rounded-[18px] bg-red-50 py-3 text-[11px] font-extrabold text-red-500 disabled:opacity-40">
            <Eraser weight="fill" className="size-6" /> Clear
          </button>
        </div>
        <Segmented value={pathView} onChange={setPathView} options={(["persp", "top", "front", "side"] as const).map((v) => ({ value: v, label: v === "persp" ? "3D" : v }))} />
        <p className="text-[11.5px] text-muted-foreground">{clip.path.length ? `${clip.path.length} point${clip.path.length > 1 ? "s" : ""}. Drag a point to move it, double-tap to remove.` : "Stays in place. Draw on the floor in the 3D view, or let AI plan it around the set."}</p>
        <ActionKeyLanes clip={clip} patch={patch} color={color} />
        <PromptPreview project={project} clip={clip} />
      </div>
    );
  }
  if (section === "motion")
    return (
      <div className="space-y-2">
        <ChipGrid values={ACTION_MOTIONS} value={clip.motion} onPick={(v) => patch((c) => void (c.motion = v))} color={color} label={(v) => MOTION_INFO[v].label} />
        <p className="text-[11.5px] text-muted-foreground">Prompt: “{MOTION_INFO[clip.motion].prompt}”. The preview animates it; the render holds the pose and the prompt carries the acting.</p>
      </div>
    );
  if (section === "pose") return <ChipGrid values={POSES} value={clip.pose} onPick={(v) => patch((c) => void (c.pose = v))} color={color} label={(v) => POSE_INFO[v].label} />;
  if (section === "facing")
    return (
      <Section title={`Facing at the end · ${Math.round(clip.facing ?? 0)}°`}>
        <input type="range" min={-180} max={180} step={5} value={clip.facing ?? 0} onChange={(e) => patch((c) => void (c.facing = Number(e.target.value)))} className="w-full accent-[var(--brand-500)]" />
        <div className="flex justify-between text-[10px] font-bold text-muted-foreground">
          <span>Away</span>
          <span>Left</span>
          <span>Camera</span>
          <span>Right</span>
          <span>Away</span>
        </div>
      </Section>
    );
  return (
    <div className="space-y-2">
      <MotionJob project={project} clip={clip} patch={patch} color={color} />
      <p className="text-[12px] text-muted-foreground">Or attach an animated GLB (mocap, Blender, UniMate). It replaces the built-in motion; nothing on the timeline moves.</p>
      <div className="flex items-center gap-2">
        <Input value={clip.clipUrl ?? ""} onChange={(e) => patch((c) => void (c.clipUrl = e.target.value || undefined))} placeholder="https://… .glb" />
        <label className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1 rounded-2xl bg-brand-100 px-3 text-xs font-extrabold text-brand-800">
          <UploadSimple weight="fill" className="size-4" /> GLB
          <input
            type="file"
            accept=".glb,model/gltf-binary"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const { url } = await uploadFile(f, "model");
                patch((c) => void (c.clipUrl = url));
              } catch (err) {
                toast(err instanceof Error ? err.message : "Upload failed", "error");
              }
            }}
          />
        </label>
      </div>
    </div>
  );
}

const OBJECT_PRESETS = ["spin", "bob", "hover", "sway", "wobble", "pulse", "pop-in", "door-swing", "lid-open", "fall-over", "drive-forward"] as const;

/**
 * Generated motion on the RunPod workers: UniMate animates a rigged character from words; Blender
 * bakes an object recipe onto an object's 3D model. The finished GLB becomes the clip's animation.
 */
function MotionJob({ project, clip, patch, color }: { project: Project; clip: ActionClip; patch: Patch<ActionClip>; color: string }) {
  const { motion, prices } = useCredits();
  const char = project.characters.find((c) => c.id === clip.subjectId);
  const obj = char ? undefined : project.environments.flatMap((e) => e.objects).find((o) => o.id === clip.subjectId);
  const body = char ? rigFor(char.blockout) : null;
  const modelUrl = char ? (char.model?.url && char.model.rigged ? char.model.url : body ? rigUrl(body) : undefined) : obj?.model?.url;
  const [prompt, setPrompt] = useState(() => `A person ${clip.motion === "idle" ? "stands" : clip.motion}s. ${clip.label}`.slice(0, 200));
  const [preset, setPreset] = useState<(typeof OBJECT_PRESETS)[number]>("spin");
  const [busy, setBusy] = useState(false);
  const running = clip.motionJob?.status === "running" || clip.motionJob?.status === "queued";
  const start = async () => {
    if (!modelUrl) return;
    setBusy(true);
    try {
      const r = await api<{ job: { id: string } }>("/api/motion", char ? { kind: "unimate", modelUrl, prompt } : { kind: "blender", modelUrl, preset, duration: Math.round((clip.end - clip.start) * 10) / 10, loop: false });
      patch((c) => void (c.motionJob = { id: r.job.id, status: "running" }));
      toast("Motion is generating on the worker. It plays here when ready.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not start the motion job", "error");
    } finally {
      setBusy(false);
    }
  };
  if (!modelUrl)
    return <p className="rounded-[14px] bg-black/[0.03] p-3 text-[12px] text-muted-foreground">{char ? "Generated motion needs a rigged body: pick a library body in Cast, or rig its Tripo model." : "Generated object motion needs a 3D model for this object (Add object → Tripo)."}</p>;
  const ok = char ? motion.unimate : motion.blender;
  return (
    <div className="space-y-2 rounded-[18px] bg-black/[0.03] p-3">
      <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">{char ? "UniMate · motion from words" : "Blender · object motion"}</p>
      {char ? (
        <Textarea rows={2} className="min-h-0" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {OBJECT_PRESETS.map((p) => (
            <Chip key={p} className="h-8 capitalize" active={preset === p} color={color} onClick={() => setPreset(p)}>
              {p.replace("-", " ")}
            </Chip>
          ))}
        </div>
      )}
      <Button variant="primary" className="w-full" disabled={busy || running || !ok} onClick={start}>
        <Sparkle weight="fill" className={cn((busy || running) && "animate-spin")} /> {running ? "Generating motion…" : `Generate motion · ${char ? (prices?.motionUnimate ?? 16) : (prices?.motionBlender ?? 4)} credits`}
      </Button>
      {clip.motionJob?.status === "failed" ? <p className="text-[11px] font-semibold text-red-600">{clip.motionJob.error ?? "The last motion job failed."} Credits were refunded.</p> : null}
      {!ok ? <p className="text-[11px] text-muted-foreground">Needs Google sign-in plus RUNPOD_API_KEY and the {char ? "UniMate" : "Blender"} endpoint on the server.</p> : null}
    </div>
  );
}

/**
 * The action's two timelines: the first splits it into sections that each play their own motion and
 * pose; the second splits the path into sections that each move at their own speed.
 */
function ActionKeyLanes({ clip, patch, color }: { clip: ActionClip; patch: Patch<ActionClip>; color: string }) {
  const [mSel, setMSel] = useState(0);
  const sections = ensureSections(clip);
  const mi = Math.min(mSel, sections.length - 1);
  const setMotion = (fn: (s: MotionSection) => void) =>
    patch((c) => {
      const all = ensureSections(c);
      fn(all[mi]);
      c.sections = all;
      c.motionKeys = c.motionKeys ?? [];
      if (mi === 0) ((c.motion = all[0].motion), (c.pose = all[0].pose));
    });
  return (
    <div className="space-y-3 rounded-[18px] bg-black/[0.03] p-3">
      <KeyLane
        title="Action · motion per section"
        keys={clip.motionKeys ?? []}
        start={clip.start}
        end={clip.end}
        selected={mi}
        color={color}
        onSelect={setMSel}
        onAddKey={(u) =>
          patch((c) => {
            const r = insertKey(c.motionKeys, ensureSections(c), u);
            if (r) ((c.motionKeys = r.keys), (c.sections = r.values), setMSel(sectionIndex(r.keys, u)));
          })
        }
        onRemoveKey={(i) =>
          patch((c) => {
            const r = removeKey(c.motionKeys ?? [], ensureSections(c), i);
            ((c.motionKeys = r.keys), (c.sections = r.values), setMSel(Math.max(0, i)));
          })
        }
        onMoveKey={(k) => patch((c) => void (c.motionKeys = k))}
        section={(i, on) => (
          <span className="absolute inset-0 flex items-center px-1.5 text-[10.5px] font-extrabold capitalize" style={{ background: on ? color : `${color}33`, color: on ? "#fff" : color }}>
            <span className="truncate">{sections[i]?.motion ?? clip.motion}</span>
          </span>
        )}
      />
      <ChipGrid values={ACTION_MOTIONS} value={sections[mi].motion} onPick={(v) => setMotion((s) => void (s.motion = v))} color={color} label={(v) => MOTION_INFO[v].label} />
      <ChipGrid values={POSES} value={sections[mi].pose} onPick={(v) => setMotion((s) => void (s.pose = v))} color={color} label={(v) => POSE_INFO[v].label} />
      <PacingLane timing={clip.timing} start={clip.start} end={clip.end} color={color} onChange={(t) => patch((c) => void (c.timing = t))} />
    </div>
  );
}

/* ───────────────────────── Camera ───────────────────────── */

export type CameraSection = "edit" | "focus" | "position" | "frame" | "motion" | "path";

/** Start a free camera where the shot's previous camera was, with a short move to the right. */
export function seedFreePath(project: Project, clip: ShotClip): PathPoint[] {
  const solved = solveCamera(clip.params, lookupAt(project, clip.start), 0, 16 / 9, clip.start);
  const p = solved?.position ?? [0, 1.6, 6];
  const t = solved?.target ?? [0, 1, 0];
  const f = [t[0] - p[0], t[2] - p[2]];
  const l = Math.hypot(f[0], f[1]) || 1;
  const right = [-f[1] / l, f[0] / l];
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return [
    { x: r2(p[0]), y: r2(Math.max(0.2, p[1])), z: r2(p[2]) },
    { x: r2(p[0] + right[0] * 1.5), y: r2(Math.max(0.2, p[1])), z: r2(p[2] + right[1] * 1.5) },
  ];
}

/** The free camera's path tools: draw, heights, then focus keys and speed keys along it. */
function FreeCameraPath({ project, clip, patch }: { project: Project; clip: ShotClip; patch: Patch<ShotClip> }) {
  const draw = useEditor((s) => s.drawPath);
  const setDraw = useEditor((s) => s.setDrawPath);
  const setPreviewMode = useEditor((s) => s.setPreviewMode);
  const [fSel, setFSel] = useState(0);
  const [pt, setPt] = useState(0);
  const color = CAMERA_PRESETS.C6.color;
  const p = clip.params;
  const path = p.path ?? [];
  const focusSections = p.focusSections?.length ? p.focusSections : [p.focus];
  const fKeys = (p.focusKeys ?? []).slice(0, focusSections.length - 1);
  const fi = Math.min(fSel, focusSections.length - 1);
  const pi = Math.min(pt, Math.max(0, path.length - 1));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <button onClick={() => (setPreviewMode("edit"), setDraw(!draw))} className={cn("flex flex-col items-center gap-1 rounded-[18px] py-3 text-[11px] font-extrabold", draw ? "text-white" : "")} style={{ background: draw ? color : `${color}1f`, color: draw ? undefined : color }}>
          <HandTap weight="fill" className="size-6" /> {draw ? "Tap floor…" : "Draw path"}
        </button>
        <button onClick={() => patch((c) => void (c.params.path = seedFreePath(project, c)))} className="flex flex-col items-center gap-1 rounded-[18px] bg-violet/12 py-3 text-[11px] font-extrabold text-violet">
          <MagicWand weight="fill" className="size-6" /> From shot
        </button>
        <button onClick={() => patch((c) => void (c.params.path = []))} disabled={!path.length} className="flex flex-col items-center gap-1 rounded-[18px] bg-red-50 py-3 text-[11px] font-extrabold text-red-500 disabled:opacity-40">
          <Eraser weight="fill" className="size-6" /> Clear
        </button>
      </div>
      {path.length ? (
        <Section title={`Point ${pi + 1} of ${path.length} · height ${(path[pi]?.y ?? 1.6).toFixed(1)} m`}>
          <div className="flex flex-wrap gap-1.5">
            {path.map((_, i) => (
              <Chip key={i} className="h-8" active={i === pi} color={color} onClick={() => setPt(i)}>
                {i + 1}
              </Chip>
            ))}
          </div>
          <input type="range" min={0.1} max={8} step={0.1} value={path[pi]?.y ?? 1.6} onChange={(e) => patch((c) => void (c.params.path = (c.params.path ?? []).map((q, j) => (j === pi ? { ...q, y: Number(e.target.value) } : q))))} className="w-full accent-[var(--brand-500)]" />
        </Section>
      ) : (
        <p className="text-[11.5px] text-muted-foreground">Tap “Draw path” and tap the floor in the 3D view to lay the camera’s route, or start from where this shot’s camera is.</p>
      )}
      <div className="space-y-3 rounded-[18px] bg-black/[0.03] p-3">
        <KeyLane
          title="Focus · what it looks at"
          keys={fKeys}
          start={clip.start}
          end={clip.end}
          selected={fi}
          color={color}
          onSelect={setFSel}
          onAddKey={(u) =>
            patch((c) => {
              const secs = c.params.focusSections?.length ? c.params.focusSections : [c.params.focus];
              const r = insertKey(c.params.focusKeys?.slice(0, secs.length - 1), secs, u);
              if (r) ((c.params.focusKeys = r.keys), (c.params.focusSections = r.values), setFSel(sectionIndex(r.keys, u)));
            })
          }
          onRemoveKey={(i) =>
            patch((c) => {
              const secs = c.params.focusSections?.length ? c.params.focusSections : [c.params.focus];
              const r = removeKey(c.params.focusKeys ?? [], secs, i);
              ((c.params.focusKeys = r.keys), (c.params.focusSections = r.values), (c.params.focus = r.values[0]), setFSel(Math.max(0, i)));
            })
          }
          onMoveKey={(k) => patch((c) => void (c.params.focusKeys = k))}
          section={(i, on) => (
            <span className="absolute inset-0 flex items-center px-1.5 text-[10.5px] font-extrabold" style={{ background: on ? color : `${color}33`, color: on ? "#fff" : color }}>
              <span className="truncate">{focusSections[i]?.subjectIds.map((id) => subjectName(project, id)).join(" + ") || "—"}</span>
            </span>
          )}
        />
        <FocusPicker
          project={project}
          focus={focusSections[fi]}
          onChange={(f) =>
            patch((c) => {
              const secs = [...(c.params.focusSections?.length ? c.params.focusSections : [c.params.focus])];
              secs[fi] = f;
              c.params.focusSections = secs;
              c.params.focusKeys = c.params.focusKeys ?? [];
              if (fi === 0) c.params.focus = f;
            })
          }
        />
        <PacingLane title="Spacing along the path" timing={p.timing} start={clip.start} end={clip.end} color={color} onChange={(t) => patch((c) => void (c.params.timing = t))} />
      </div>
    </div>
  );
}

function FocusPicker({ project, focus, onChange }: { project: Project; focus: Focus; onChange: (f: Focus) => void }) {
  const subjects = [...project.characters.map((c) => ({ id: c.id, name: c.name, color: c.color })), ...project.environments.flatMap((e) => e.objects.filter((o) => o.animated).map((o) => ({ id: o.id, name: o.name, color: "#ffb020" })))];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {subjects.map((s) => {
          const on = focus.subjectIds.includes(s.id);
          return (
            <Chip
              key={s.id}
              active={on}
              color={s.color}
              className="h-9"
              onClick={() => {
                const ids = on ? focus.subjectIds.filter((x) => x !== s.id) : [...focus.subjectIds, s.id];
                if (ids.length) onChange({ ...focus, subjectIds: ids });
              }}
            >
              {s.name}
            </Chip>
          );
        })}
      </div>
      <Segmented value={focus.part} onChange={(v) => onChange({ ...focus, part: v })} options={FOCUS_PARTS.map((p) => ({ value: p, label: p }))} />
    </div>
  );
}

export function CameraPanel({ project, clip, patch, section }: { project: Project; clip: ShotClip; patch: Patch<ShotClip>; section: CameraSection }) {
  const p = clip.params;
  const preset = CAMERA_PRESETS[p.camera];
  const set = (fn: (x: CameraParams) => void) => patch((c) => fn(c.params));
  const banner = (
    <div className="rounded-[18px] p-3 text-[12.5px] font-medium leading-snug text-white" style={{ background: `linear-gradient(135deg, ${preset.color}, ${preset.color}cc)` }}>
      <p className="mb-0.5 text-[10px] font-extrabold uppercase tracking-widest opacity-80">{clip.shotId} · recorded as</p>
      {describeCamera(p, (id) => subjectName(project, id))}
    </div>
  );

  if (section === "path") return <FreeCameraPath project={project} clip={clip} patch={patch} />;
  if (section === "edit")
    return (
      <div className="space-y-3">
        {banner}
        <Section title="Camera">
          <div className="grid grid-cols-6 gap-1.5">
            {CAMERA_IDS.map((id) => {
              const c = CAMERA_PRESETS[id];
              const on = p.camera === id;
              return (
                <button
                  key={id}
                  onClick={() =>
                    patch((cl) => {
                      if (c.mode === "free" && !cl.params.path?.length) cl.params.path = seedFreePath(project, cl);
                      cl.params.camera = id;
                      cl.params.size = clampSize(id, cl.params.size);
                      cl.label = c.name;
                      if ((c.mode === "pov" || c.mode === "shoulder") && !cl.params.anchorId) cl.params.anchorId = project.characters.find((ch) => !cl.params.focus.subjectIds.includes(ch.id))?.id;
                    })
                  }
                  className={cn("rounded-[16px] py-2.5 text-center text-[12px] font-extrabold transition", on ? "text-white shadow" : "")}
                  style={on ? { background: c.color } : { background: `${c.color}1c`, color: c.color }}
                >
                  {id}
                  <span className="block text-[9.5px] font-bold opacity-80">{c.short}</span>
                </button>
              );
            })}
          </div>
        </Section>
        {(preset.mode === "pov" || preset.mode === "shoulder") && (
          <Section title={preset.mode === "pov" ? "Through whose eyes" : "Over whose shoulder"}>
            <div className="flex flex-wrap gap-1.5">
              {project.characters.map((c) => (
                <Chip key={c.id} active={p.anchorId === c.id} color={c.color} className="h-9" onClick={() => set((x) => void (x.anchorId = c.id))}>
                  {c.name}
                </Chip>
              ))}
            </div>
            {preset.mode === "shoulder" ? <Segmented value={p.shoulder ?? "right"} onChange={(v) => set((x) => void (x.shoulder = v))} options={[{ value: "left", label: "Left shoulder" }, { value: "right", label: "Right shoulder" }]} /> : null}
          </Section>
        )}
        <Section title="Look for this shot">
          <LookFields look={clip.look} onChange={(l) => patch((c) => void (c.look = l))} inherit={project.timeline.beats.find((b) => clip.start >= b.start && clip.start < b.end)?.look?.lighting ?? project.environments.find((e) => e.id === project.timeline.beats.find((b) => clip.start >= b.start && clip.start < b.end)?.environmentId)?.lighting ?? project.style.lighting} />
        </Section>
        <Times start={clip.start} end={clip.end} onChange={(s, e) => patch((c) => ((c.start = Math.max(0, s)), (c.end = Math.max(s + 0.1, e))))} />
      </div>
    );
  if (section === "focus")
    return (
      <div className="space-y-3">
        <p className="text-[12px] text-muted-foreground">Every camera points at the focus. Tap several subjects to frame a group.</p>
        <FocusPicker project={project} focus={p.focus} onChange={(f) => set((x) => void (x.focus = f))} />
      </div>
    );
  if (section === "position")
    return (
      <div className="space-y-3">
        {preset.canAngle ? (
          <Section title="Angle around the focus">
            <ChipGrid values={ANGLES} value={p.angle} onPick={(v) => set((x) => void (x.angle = v))} color={preset.color} />
          </Section>
        ) : (
          <p className="text-[12px] text-muted-foreground">{preset.name} is locked to {preset.mode === "pov" ? "a character's eyes" : "a shoulder"} — pick whose in Edit.</p>
        )}
        {preset.canHeight ? (
          <Section title="Height">
            <Segmented value={p.height} onChange={(v) => set((x) => void (x.height = v))} options={HEIGHTS.map((h) => ({ value: h, label: h }))} />
          </Section>
        ) : null}
      </div>
    );
  if (section === "frame")
    return (
      <div className="space-y-3">
        {preset.sizes.length ? (
          <Section title="Zoom">
            <ChipGrid values={["extreme-wide", "wide", "full", "medium", "medium-close", "close", "extreme-close"] as const} allowed={preset.sizes} value={clampSize(p.camera, p.size)} onPick={(v) => set((x) => void (x.size = v))} color={preset.color} label={sizeLabel} />
          </Section>
        ) : (
          <p className="text-[12px] text-muted-foreground">POV has a fixed lens.</p>
        )}
        {preset.canFrame ? (
          <Section title="Where the subject sits">
            <Segmented value={p.frame} onChange={(v) => set((x) => void (x.frame = v))} options={FRAMES.map((f) => ({ value: f, label: f }))} />
          </Section>
        ) : null}
      </div>
    );
  return (
    <div className="space-y-3">
      {banner}
      <ChipGrid values={preset.motions} value={preset.motions.includes(p.motion) ? p.motion : "static"} onPick={(v) => set((x) => void (x.motion = v))} color={preset.color} />
      {p.motion !== "static" ? (
        <label className="flex items-center gap-3 text-[11px] font-bold text-muted-foreground">
          Amount
          <input type="range" min={0.1} max={1} step={0.05} value={p.motionAmount} onChange={(e) => set((x) => void (x.motionAmount = Number(e.target.value)))} className="flex-1 accent-[var(--brand-500)]" />
        </label>
      ) : null}
      {p.motion !== "static" && p.motion !== "handheld" ? <PacingLane title="Spacing of the move" timing={p.timing} start={clip.start} end={clip.end} color={preset.color} onChange={(t) => set((x) => void (x.timing = t))} /> : null}
      <Section title="Second focus — the move ends on it">
        {p.endFocus ? (
          <>
            <FocusPicker project={project} focus={p.endFocus} onChange={(f) => set((x) => void (x.endFocus = f))} />
            <Button size="sm" variant="ghost" onClick={() => set((x) => void (x.endFocus = undefined))}>
              Remove second focus
            </Button>
          </>
        ) : (
          <Chip onClick={() => set((x) => void (x.endFocus = { ...x.focus }))}>
            <Plus weight="bold" /> Add second focus
          </Chip>
        )}
      </Section>
    </div>
  );
}

/* ───────────────────────── Audio ───────────────────────── */

export function speak(text: string, delivery = "") {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (/shout|yell|excit|thrill/i.test(delivery)) {
    u.rate = 1.15;
    u.pitch = 1.2;
  }
  if (/whisper|slow|sad|droop/i.test(delivery)) {
    u.rate = 0.85;
    u.pitch = 0.9;
  }
  window.speechSynthesis.speak(u);
}

export function playClip(clip: DialogueClip | SoundClip) {
  if (clip.audio?.url) new Audio(clip.audio.url).play().catch(() => {});
  else speak(clip.text, clip.kind === "dialogue" ? clip.delivery : "");
}

export type AudioSection = "voice" | "text";

/** Generate one clip with ElevenLabs: a line in the character's voice, or a sound effect. */
export async function generateClipAudio(project: Project, clip: DialogueClip | SoundClip): Promise<string> {
  if (clip.kind === "dialogue") {
    const char = project.characters.find((c) => c.id === clip.characterId);
    const r = await api<{ url: string }>("/api/ai/audio", { kind: "voice", text: clip.text, delivery: clip.delivery, voice: char?.elevenVoice ?? DEFAULT_VOICE });
    return r.url;
  }
  const r = await api<{ url: string }>("/api/ai/audio", { kind: "sfx", text: clip.text || clip.label, seconds: Math.min(22, Math.max(0.5, clip.end - clip.start)) });
  return r.url;
}

/** A voice picker that sets the character's ElevenLabs voice for all their lines. */
export function VoicePicker({ value, onChange, color }: { value?: string; onChange: (id: string) => void; color: string }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
      {ELEVEN_VOICES.map((v) => (
        <Chip key={v.id} className="h-auto shrink-0 flex-col items-start py-1.5" active={(value ?? DEFAULT_VOICE) === v.id} color={color} onClick={() => onChange(v.id)}>
          <span className="text-[12px] font-extrabold">{v.name}</span>
          <span className="text-[10px] font-semibold opacity-75">{v.note}</span>
        </Chip>
      ))}
    </div>
  );
}

function ElevenGenerate({ project, clip, patch }: { project: Project; clip: DialogueClip | SoundClip; patch: Patch<DialogueClip | SoundClip> }) {
  const update = useProjects((s) => s.update);
  const { audio, prices } = useCredits();
  const [busy, setBusy] = useState(false);
  const isLine = clip.kind === "dialogue";
  const char = isLine ? project.characters.find((c) => c.id === clip.characterId) : undefined;
  const cost = isLine ? (prices?.audioVoice ?? 1) : (prices?.audioSfx ?? 2);
  const go = async () => {
    setBusy(true);
    try {
      const url = await generateClipAudio(project, clip);
      patch((c) => void (c.audio = { source: "tts", url }));
      new Audio(url).play().catch(() => {});
    } catch (e) {
      toast(e instanceof Error ? e.message : "Audio generation failed", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 rounded-[18px] bg-black/[0.03] p-3">
      <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">ElevenLabs · {isLine ? `${char?.name ?? "character"}'s voice` : "sound effect"}</p>
      {isLine && char ? <VoicePicker value={char.elevenVoice} color={char.color} onChange={(id) => update(project.id, (d) => void (d.characters.find((x) => x.id === char.id)!.elevenVoice = id))} /> : null}
      <Button variant="primary" className="w-full" disabled={busy || !audio} onClick={go}>
        <Sparkle weight="fill" className={cn(busy && "animate-spin")} /> {busy ? "Generating…" : `Generate ${isLine ? "line" : "effect"} · ${cost} credit${cost === 1 ? "" : "s"}`}
      </Button>
      {!audio ? <p className="text-[11px] text-muted-foreground">Needs ELEVENLABS_API_KEY on the server.</p> : null}
    </div>
  );
}

export function AudioPanel({ project, clip, patch, section }: { project: Project; clip: DialogueClip | SoundClip; patch: Patch<DialogueClip | SoundClip>; section: AudioSection }) {
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const isLine = clip.kind === "dialogue";
  const char = isLine ? project.characters.find((c) => c.id === clip.characterId) : undefined;
  const src = clip.audio?.source ?? "browser";

  const generate = async () => {
    setBusy(true);
    try {
      const r = await api<{ url: string }>("/api/ai/tts", { text: clip.text, delivery: isLine ? clip.delivery : "", voiceNote: char?.voice ?? "", voice: char?.ttsVoice ?? "alloy" });
      patch((c) => void (c.audio = { source: "tts", url: r.url }));
      new Audio(r.url).play().catch(() => {});
    } catch (e) {
      toast(e instanceof Error ? e.message : "Voice generation failed", "error");
    } finally {
      setBusy(false);
    }
  };

  if (section === "text")
    return (
      <div className="space-y-3">
        {isLine ? (
          <Section title="(What they do while saying it)">
            <Input value={clip.delivery} onChange={(e) => patch((c) => void ((c as DialogueClip).delivery = e.target.value))} className="italic" />
          </Section>
        ) : null}
        <Section title={isLine ? "Line" : "Sound"}>
          <Textarea rows={2} className="min-h-0" value={clip.text} onChange={(e) => patch((c) => ((c.text = e.target.value), (c.label = e.target.value.slice(0, 40))))} />
        </Section>
        <Times start={clip.start} end={clip.end} onChange={(s, e) => patch((c) => ((c.start = Math.max(0, s)), (c.end = Math.max(s + 0.1, e))))} />
      </div>
    );

  const card = (id: "browser" | "tts" | "upload", title: string, text: string, icon: React.ReactNode, color: string) => (
    <button
      onClick={() => {
        if (id === "tts") generate();
        else patch((c) => void (c.audio = { source: id, url: id === "upload" ? c.audio?.url : undefined }));
      }}
      className={cn("flex flex-col items-start gap-1 rounded-[18px] p-3 text-left transition", src === id ? "text-white shadow-md" : "")}
      style={{ background: src === id ? color : `${color}18`, color: src === id ? undefined : color }}
    >
      {icon}
      <span className="text-[13px] font-extrabold">{title}</span>
      <span className={cn("text-[10.5px] leading-snug", src === id ? "text-white/85" : "text-foreground/60")}>{text}</span>
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="rounded-full px-3 py-1 text-[11px] font-extrabold uppercase text-white" style={{ background: char?.color ?? "#16b8a6" }}>
          {char?.name ?? clip.kind}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm italic text-muted-foreground">“{clip.text}”</span>
        <Button
          size="iconSm"
          variant="primary"
          aria-label="Play"
          onClick={() => {
            setPlaying(true);
            playClip(clip);
            setTimeout(() => setPlaying(false), 1200);
          }}
        >
          {playing ? <Pause weight="fill" /> : <Play weight="fill" />}
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {card("browser", "Free voice", "Your device's TTS. Instant, good for timing.", <Play weight="fill" className="size-6" />, "#3ba7f5")}
        {card("tts", busy ? "Generating…" : "AI voice", `Acted from the delivery note${char?.ttsVoice ? ` · ${char.ttsVoice}` : ""}.`, <Sparkle weight="fill" className={cn("size-6", busy && "animate-spin")} />, "#8b6cf6")}
        {card("upload", "Upload", "Use your own recording.", <UploadSimple weight="fill" className="size-6" />, "#16b8a6")}
      </div>
      <ElevenGenerate project={project} clip={clip} patch={patch} />
      {src === "upload" ? (
        <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border text-sm font-bold text-muted-foreground">
          <UploadSimple weight="fill" className="size-4" /> {clip.audio?.url ? "Replace audio file" : "Choose an audio file"}
          <input
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const { url } = await uploadFile(f, "audio");
                patch((c) => void (c.audio = { source: "upload", url }));
              } catch (err) {
                toast(err instanceof Error ? err.message : "Upload failed", "error");
              }
            }}
          />
        </label>
      ) : null}
    </div>
  );
}
