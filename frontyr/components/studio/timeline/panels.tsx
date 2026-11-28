"use client";
// Content of the panels that slide up from the timeline's bottom toolbar.
import { useState } from "react";
import { Eraser, HandTap, MagicWand, Pause, Play, Plus, Sparkle, UploadSimple } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/chip";
import { Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api, uploadFile } from "@/lib/api";
import { CAMERA_PRESETS, clampSize, describeCamera, sizeLabel } from "@/lib/camera";
import { useEditor } from "@/lib/editor-store";
import { actionStart } from "@/lib/timeline-ops";
import { beatAt, subjectName } from "@/lib/scene-state";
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
  type ShotClip,
  type SoundClip,
} from "@/lib/types";
import { cn } from "@/lib/utils";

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

export function ActionPanel({ project, clip, patch, section }: { project: Project; clip: ActionClip; patch: Patch<ActionClip>; section: ActionSection }) {
  const draw = useEditor((s) => s.drawPath);
  const setDraw = useEditor((s) => s.setDrawPath);
  const pathView = useEditor((s) => s.pathView);
  const setPathView = useEditor((s) => s.setPathView);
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
          <button onClick={() => (setDraw(!draw), !draw && setPathView("top"))} className={cn("flex flex-col items-center gap-1 rounded-[18px] py-3 text-[11px] font-extrabold", draw ? "text-white" : "")} style={{ background: draw ? color : `${color}1f`, color: draw ? undefined : color }}>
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
        <p className="text-[11.5px] text-muted-foreground">{clip.path.length ? `${clip.path.length} point${clip.path.length > 1 ? "s" : ""} — drag a point to move it, double-tap to remove.` : "Stays in place. Draw on the floor in the preview, or let AI plan it around the set."}</p>
      </div>
    );
  }
  if (section === "motion") return <ChipGrid values={ACTION_MOTIONS} value={clip.motion} onPick={(v) => patch((c) => void (c.motion = v))} color={color} />;
  if (section === "pose") return <ChipGrid values={POSES} value={clip.pose} onPick={(v) => patch((c) => void (c.pose = v))} color={color} />;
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
      <p className="text-[12px] text-muted-foreground">The block-out plays a built-in version of this action. Attach a GLB from UniMate, Blender or mocap and it replaces the motion — nothing on the timeline moves.</p>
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

/* ───────────────────────── Camera ───────────────────────── */

export type CameraSection = "edit" | "focus" | "position" | "frame" | "motion";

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

  if (section === "edit")
    return (
      <div className="space-y-3">
        {banner}
        <Section title="Camera">
          <div className="grid grid-cols-5 gap-1.5">
            {CAMERA_IDS.map((id) => {
              const c = CAMERA_PRESETS[id];
              const on = p.camera === id;
              return (
                <button
                  key={id}
                  onClick={() =>
                    patch((cl) => {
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
