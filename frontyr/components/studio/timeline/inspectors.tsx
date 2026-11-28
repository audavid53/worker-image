"use client";

import { useState } from "react";
import { Eraser, Loader2, MousePointerClick, Pause, Play, Plus, Route, Sparkles, Trash2, Upload, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/chip";
import { Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api, uploadFile } from "@/lib/api";
import { CAMERA_PRESETS, clampSize, describeCamera, sizeLabel } from "@/lib/camera";
import { useEditor } from "@/lib/editor-store";
import { actionStart } from "@/lib/timeline-ops";
import { subjectName } from "@/lib/scene-state";
import {
  ACTION_MOTIONS,
  ANGLES,
  CAMERA_IDS,
  FOCUS_PARTS,
  FRAMES,
  HEIGHTS,
  POSES,
  type ActionClip,
  type CameraParams,
  type DialogueClip,
  type Focus,
  type Project,
  type SceneClip,
  type ShotClip,
  type SoundClip,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type Patch<T> = (fn: (c: T) => void) => void;

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <p className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

function ChipRow<T extends string>({ values, value, onPick, color, label = (v) => v.replace(/-/g, " "), allowed }: { values: readonly T[]; value: T; onPick: (v: T) => void; color: string; label?: (v: T) => string; allowed?: readonly T[] }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
      {values.map((v) => (
        <Chip key={v} active={value === v} color={color} disabled={allowed ? !allowed.includes(v) : false} onClick={() => onPick(v)} className="capitalize disabled:opacity-35">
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
        <Input type="number" step="0.1" min={0} value={start} onChange={(e) => onChange(Number(e.target.value), end)} className="mt-1 h-9" />
      </label>
      <label className="text-[11px] font-semibold text-muted-foreground">
        End (s)
        <Input type="number" step="0.1" min={0} value={end} onChange={(e) => onChange(start, Number(e.target.value))} className="mt-1 h-9" />
      </label>
    </div>
  );
}

/* ───────────────────────── Action ───────────────────────── */

export function ActionInspector({ project, clip, patch, onDelete, onAddNext }: { project: Project; clip: ActionClip; patch: Patch<ActionClip>; onDelete: () => void; onAddNext: () => void }) {
  const draw = useEditor((s) => s.drawPath);
  const setDraw = useEditor((s) => s.setDrawPath);
  const pathView = useEditor((s) => s.pathView);
  const setPathView = useEditor((s) => s.setPathView);
  const [busy, setBusy] = useState(false);
  const color = project.characters.find((c) => c.id === clip.subjectId)?.color ?? "#ffb020";
  const isChar = project.characters.some((c) => c.id === clip.subjectId);

  const suggestPath = async () => {
    setBusy(true);
    try {
      const env = project.environments.find((e) => project.timeline.beats.some((b) => b.environmentId === e.id && clip.start >= b.start && clip.start < b.end)) ?? project.environments[0];
      const set = (env?.objects ?? []).map((o) => `${o.name}: centre (${o.position[0]}, ${o.position[2]}), size ${o.scale[0]}×${o.scale[2]} m`).join("\n") + `\nSet bounds: ±${(env?.size[0] ?? 10) / 2} x, ±${(env?.size[1] ?? 10) / 2} z`;
      const r = await api<{ offline: boolean; data: { path: { x: number; z: number }[]; facing: number | null } }>("/api/ai/path", {
        subject: subjectName(project, clip.subjectId),
        action: `${clip.label}. ${clip.pathNote}. ${clip.motionNote}`,
        start: actionStart(project, clip),
        set,
      });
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
    <div className="space-y-3.5">
      <div className="flex items-center gap-2">
        <span className="size-3 rounded-full" style={{ background: color }} />
        <Input value={clip.label} onChange={(e) => patch((c) => void (c.label = e.target.value))} className="h-9 flex-1 font-bold" aria-label="Action label" />
        <Button size="iconSm" variant="soft" onClick={onAddNext} aria-label="Add next action">
          <Plus />
        </Button>
        <Button size="iconSm" variant="danger" onClick={onDelete} aria-label="Delete action">
          <Trash2 />
        </Button>
      </div>

      <Section title="Path">
        <div className="flex flex-wrap gap-1.5">
          <Chip active={draw} color={color} onClick={() => (setDraw(!draw), !draw && setPathView("top"))}>
            <MousePointerClick /> {draw ? "Tap the floor to add points" : "Draw path"}
          </Chip>
          <Chip onClick={suggestPath} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Wand2 />} AI path
          </Chip>
          <Chip onClick={() => patch((c) => void (c.path = []))} disabled={!clip.path.length}>
            <Eraser /> Clear
          </Chip>
        </div>
        <Segmented value={pathView} onChange={setPathView} options={(["persp", "top", "front", "side"] as const).map((v) => ({ value: v, label: v === "persp" ? "3D" : v }))} />
        <p className="text-[11px] text-muted-foreground">
          <Route className="mr-1 inline size-3" />
          {clip.path.length ? `${clip.path.length} point${clip.path.length > 1 ? "s" : ""} · drag points to adjust, double-tap to remove.` : "Stays in place. Draw a path to move it."}
        </p>
      </Section>

      <Section title="Motion">
        <ChipRow values={ACTION_MOTIONS} value={clip.motion} onPick={(v) => patch((c) => void (c.motion = v))} color={color} />
      </Section>
      {isChar ? (
        <Section title="Pose">
          <ChipRow values={POSES} value={clip.pose} onPick={(v) => patch((c) => void (c.pose = v))} color={color} />
        </Section>
      ) : null}
      <Section title={`Facing at end · ${Math.round(clip.facing ?? 0)}°`}>
        <input type="range" min={-180} max={180} step={5} value={clip.facing ?? 0} onChange={(e) => patch((c) => void (c.facing = Number(e.target.value)))} className="w-full accent-[var(--brand-500)]" />
      </Section>
      <Times start={clip.start} end={clip.end} onChange={(s, e) => patch((c) => ((c.start = Math.max(0, s)), (c.end = Math.max(s + 0.1, e))))} />
      <Section title="Sound the action makes">
        <Input value={clip.sound} onChange={(e) => patch((c) => void (c.sound = e.target.value))} className="h-9" />
      </Section>
      <div className="grid grid-cols-1 gap-2">
        <Section title="Path note">
          <Textarea rows={2} value={clip.pathNote} onChange={(e) => patch((c) => void (c.pathNote = e.target.value))} className="min-h-0" />
        </Section>
        <Section title="Motion note (speed, holds, easing)">
          <Textarea rows={2} value={clip.motionNote} onChange={(e) => patch((c) => void (c.motionNote = e.target.value))} className="min-h-0" />
        </Section>
      </div>
      <Section title="Mocap / keyframed clip (optional)">
        <div className="flex items-center gap-2">
          <Input value={clip.clipUrl ?? ""} onChange={(e) => patch((c) => void (c.clipUrl = e.target.value || undefined))} placeholder="https://… .glb from UniMate / Blender" className="h-9" />
          <label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-border bg-white px-3 text-xs font-semibold">
            <Upload className="size-3.5" />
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
        <p className="text-[11px] text-muted-foreground">The block-out plays a procedural version now. Attach a clip later and it replaces the motion without moving anything on the timeline.</p>
      </Section>
    </div>
  );
}

/* ───────────────────────── Camera ───────────────────────── */

function FocusPicker({ project, focus, onChange, color, title }: { project: Project; focus: Focus; onChange: (f: Focus) => void; color: string; title: string }) {
  const subjects = [...project.characters.map((c) => ({ id: c.id, name: c.name, color: c.color })), ...project.environments.flatMap((e) => e.objects.filter((o) => o.animated).map((o) => ({ id: o.id, name: o.name, color: "#ffb020" })))];
  return (
    <Section title={title}>
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {subjects.map((s) => {
          const on = focus.subjectIds.includes(s.id);
          return (
            <Chip
              key={s.id}
              active={on}
              color={s.color}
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
      <p className="text-[10.5px] text-muted-foreground" style={{ color }}>
        Tap several to frame a group.
      </p>
    </Section>
  );
}

export function CameraInspector({ project, clip, patch, onDelete, onSplit }: { project: Project; clip: ShotClip; patch: Patch<ShotClip>; onDelete: () => void; onSplit: () => void }) {
  const p = clip.params;
  const preset = CAMERA_PRESETS[p.camera];
  const set = (fn: (x: CameraParams) => void) => patch((c) => fn(c.params));
  const nameOf = (id: string) => subjectName(project, id);
  return (
    <div className="space-y-3.5">
      <div className="rounded-2xl p-3 text-[13px] leading-snug text-white" style={{ background: `linear-gradient(135deg, ${preset.color}, ${preset.color}cc)` }}>
        <p className="mb-1 text-[10px] font-extrabold uppercase tracking-widest opacity-80">{clip.shotId} · recorded as</p>
        {describeCamera(p, nameOf)}
      </div>

      <Section title="Camera">
        <div className="grid grid-cols-5 gap-1.5">
          {CAMERA_IDS.map((id) => {
            const c = CAMERA_PRESETS[id];
            const on = p.camera === id;
            return (
              <button
                key={id}
                onClick={() =>
                  set((x) => {
                    x.camera = id;
                    x.size = clampSize(id, x.size);
                    if ((c.mode === "pov" || c.mode === "shoulder") && !x.anchorId) x.anchorId = project.characters.find((ch) => !x.focus.subjectIds.includes(ch.id))?.id;
                  })
                }
                className={cn("rounded-2xl py-2 text-center text-[11px] font-extrabold transition", on ? "text-white shadow" : "bg-muted text-foreground/70")}
                style={on ? { background: c.color } : undefined}
              >
                {id}
                <span className="block text-[9.5px] font-semibold opacity-80">{c.short}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <FocusPicker project={project} focus={p.focus} onChange={(f) => set((x) => void (x.focus = f))} color={preset.color} title="Focus — every camera points here" />

      {preset.sizes.length ? (
        <Section title="Zoom">
          <ChipRow values={["extreme-wide", "wide", "full", "medium", "medium-close", "close", "extreme-close"] as const} allowed={preset.sizes} value={clampSize(p.camera, p.size)} onPick={(v) => set((x) => void (x.size = v))} color={preset.color} label={sizeLabel} />
        </Section>
      ) : null}

      {(preset.mode === "pov" || preset.mode === "shoulder") && (
        <Section title={preset.mode === "pov" ? "Through whose eyes" : "Over whose shoulder"}>
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {project.characters.map((c) => (
              <Chip key={c.id} active={p.anchorId === c.id} color={c.color} onClick={() => set((x) => void (x.anchorId = c.id))}>
                {c.name}
              </Chip>
            ))}
          </div>
          {preset.mode === "shoulder" ? <Segmented value={p.shoulder ?? "right"} onChange={(v) => set((x) => void (x.shoulder = v))} options={[{ value: "left", label: "Left shoulder" }, { value: "right", label: "Right shoulder" }]} /> : null}
        </Section>
      )}

      {preset.canAngle ? (
        <Section title="Position — angle around the focus">
          <ChipRow values={ANGLES} value={p.angle} onPick={(v) => set((x) => void (x.angle = v))} color={preset.color} />
        </Section>
      ) : null}
      {preset.canHeight ? (
        <Section title="Height">
          <Segmented value={p.height} onChange={(v) => set((x) => void (x.height = v))} options={HEIGHTS.map((h) => ({ value: h, label: h }))} />
        </Section>
      ) : null}
      {preset.canFrame ? (
        <Section title="Frame the subject">
          <Segmented value={p.frame} onChange={(v) => set((x) => void (x.frame = v))} options={FRAMES.map((f) => ({ value: f, label: f }))} />
        </Section>
      ) : null}

      <Section title="Motion">
        <ChipRow values={preset.motions} value={preset.motions.includes(p.motion) ? p.motion : "static"} onPick={(v) => set((x) => void (x.motion = v))} color={preset.color} />
        {p.motion !== "static" ? (
          <label className="flex items-center gap-3 text-[11px] font-semibold text-muted-foreground">
            Amount
            <input type="range" min={0.1} max={1} step={0.05} value={p.motionAmount} onChange={(e) => set((x) => void (x.motionAmount = Number(e.target.value)))} className="flex-1 accent-[var(--brand-500)]" />
          </label>
        ) : null}
      </Section>

      <Section title="Second focus (motion re-frames to it)">
        {p.endFocus ? (
          <>
            <FocusPicker project={project} focus={p.endFocus} onChange={(f) => set((x) => void (x.endFocus = f))} color={preset.color} title="End focus" />
            <Button size="sm" variant="ghost" onClick={() => set((x) => void (x.endFocus = undefined))}>
              Remove second focus
            </Button>
          </>
        ) : (
          <Chip onClick={() => set((x) => void (x.endFocus = { ...x.focus }))}>
            <Plus /> Add second focus
          </Chip>
        )}
      </Section>

      <Times start={clip.start} end={clip.end} onChange={(s, e) => patch((c) => ((c.start = Math.max(0, s)), (c.end = Math.max(s + 0.1, e))))} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="soft" onClick={onSplit}>
          Split at playhead
        </Button>
        <Button variant="danger" onClick={onDelete}>
          <Trash2 /> Delete shot
        </Button>
      </div>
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

export function AudioInspector({ project, clip, patch, onDelete }: { project: Project; clip: DialogueClip | SoundClip; patch: Patch<DialogueClip | SoundClip>; onDelete: () => void }) {
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const isLine = clip.kind === "dialogue";
  const char = isLine ? project.characters.find((c) => c.id === clip.characterId) : undefined;
  const text = clip.text;
  const src = clip.audio?.source ?? "browser";

  const play = () => {
    if (clip.audio?.url) {
      const a = new Audio(clip.audio.url);
      setPlaying(true);
      a.onended = () => setPlaying(false);
      a.play().catch(() => setPlaying(false));
    } else {
      speak(text, isLine ? clip.delivery : "");
    }
  };

  const generate = async () => {
    setBusy(true);
    try {
      const r = await api<{ url: string }>("/api/ai/tts", { text, delivery: isLine ? clip.delivery : "", voiceNote: char?.voice ?? "", voice: char?.ttsVoice ?? "alloy" });
      patch((c) => void (c.audio = { source: "tts", url: r.url }));
      new Audio(r.url).play().catch(() => {});
    } catch (e) {
      toast(e instanceof Error ? e.message : "Voice generation failed", "error");
      patch((c) => void (c.audio = { source: "browser" }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex items-center gap-2">
        <span className="rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase text-white" style={{ background: char?.color ?? "#16b8a6" }}>
          {char?.name ?? clip.kind}
        </span>
        <span className="flex-1" />
        <Button size="iconSm" variant="primary" onClick={play} aria-label="Play">
          {playing ? <Pause /> : <Play />}
        </Button>
        <Button size="iconSm" variant="danger" onClick={onDelete} aria-label="Delete">
          <Trash2 />
        </Button>
      </div>
      {isLine ? (
        <Section title="Delivery — how it's acted">
          <Input value={clip.delivery} onChange={(e) => patch((c) => void ((c as DialogueClip).delivery = e.target.value))} className="h-9 italic" />
        </Section>
      ) : null}
      <Section title={isLine ? "Line" : "Sound"}>
        <Textarea rows={2} value={text} onChange={(e) => patch((c) => ((c.text = e.target.value), (c.label = e.target.value.slice(0, 40))))} className="min-h-0" />
      </Section>
      <Section title="Audio source">
        <Segmented
          value={src}
          onChange={(v) => {
            if (v === "tts") generate();
            else patch((c) => void (c.audio = { source: v, url: v === "upload" ? c.audio?.url : undefined }));
          }}
          options={[
            { value: "browser", label: "Free voice" },
            { value: "tts", label: busy ? "Generating…" : "AI voice" },
            { value: "upload", label: "Upload" },
          ]}
        />
        {src === "upload" ? (
          <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border text-sm font-semibold text-muted-foreground">
            <Upload className="size-4" /> {clip.audio?.url ? "Replace audio file" : "Choose an audio file"}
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
        <p className="text-[11px] text-muted-foreground">
          <Sparkles className="mr-1 inline size-3" />
          {src === "tts" ? `AI voice “${char?.ttsVoice ?? "alloy"}”, acted with the delivery note and ${char?.name ?? "the"}'s voice direction.` : src === "upload" ? "Use your own recording." : "Your device's built-in text-to-speech. Free, instant, good for timing."}
        </p>
      </Section>
      <Times start={clip.start} end={clip.end} onChange={(s, e) => patch((c) => ((c.start = Math.max(0, s)), (c.end = Math.max(s + 0.1, e))))} />
    </div>
  );
}

export function SceneInspector({ project, clip, patch }: { project: Project; clip: SceneClip; patch: Patch<SceneClip> }) {
  return (
    <div className="space-y-3">
      <Section title="Location">
        <div className="flex flex-wrap gap-1.5">
          {project.environments.map((e) => (
            <Chip key={e.id} active={clip.environmentId === e.id} color="#7ab82b" onClick={() => patch((c) => ((c.environmentId = e.id), (c.label = e.name)))}>
              {e.name}
            </Chip>
          ))}
        </div>
      </Section>
      <Times start={clip.start} end={clip.end} onChange={(s, e) => patch((c) => ((c.start = s), (c.end = e)))} />
    </div>
  );
}
