"use client";

import { useMemo, useState } from "react";
import { Check, Clapperboard, Copy, Download, FileVideo, Link2, Mic, Upload, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Chip, Segmented } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { uploadFile } from "@/lib/api";
import { CAMERA_PRESETS } from "@/lib/camera";
import { buildSegments, collectSegment, compilePrompt, shotsInRange } from "@/lib/render";
import { useProjects } from "@/lib/store";
import { VIDEO_MODELS, type Project, type RenderSegment } from "@/lib/types";
import { formatTime } from "@/lib/utils";

export function RenderPhase({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  const [open, setOpen] = useState<RenderSegment | null>(null);
  const { chunk, model } = project.render;
  const segments = useMemo(() => buildSegments(project, chunk, project.render.segments), [project, chunk]);
  const duration = Math.max(0.01, ...segments.map((s) => s.end));
  const done = segments.filter((s) => s.videoUrl).length;

  const saveSegment = (seg: RenderSegment, patch: Partial<RenderSegment>) =>
    update(project.id, (d) => {
      const all = buildSegments(d, d.render.chunk, d.render.segments);
      d.render.segments = all.map((s) => (s.id === seg.id ? { ...s, ...patch } : s));
    });

  const exportJson = () => {
    const payload = {
      app: "frontyr.ai",
      exportedAt: new Date().toISOString(),
      project: { id: project.id, title: project.title, aspect: project.aspect, style: project.style, characters: project.characters, environments: project.environments },
      model,
      segments: segments.map((s) => ({ ...s, data: collectSegment(project, s), prompt: compilePrompt(project, s, model) })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${project.title.replace(/\W+/g, "-").toLowerCase()}-render-plan.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const copyAll = () =>
    navigator.clipboard
      .writeText(segments.map((s, i) => `### Segment ${i + 1} (${formatTime(s.start)}–${formatTime(s.end)})\n${compilePrompt(project, s, model)}`).join("\n\n"))
      .then(() => toast("All prompts copied", "success"));

  return (
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-6">
      <div className="rounded-[24px] bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <p className="text-[15px] font-extrabold">Render plan</p>
          <Badge color="#16b8a6">
            {done}/{segments.length} rendered
          </Badge>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Cut on shot boundaries into chunks your video model can take. Each chunk carries its cast, set, actions, lines, sound and camera — as text.</p>
        <div className="mt-3 space-y-2">
          <Segmented value={String(chunk) as "10" | "15" | "30"} onChange={(v) => update(project.id, (d) => void (d.render.chunk = Number(v) as 10 | 15 | 30))} options={["10", "15", "30"].map((v) => ({ value: v as "10" | "15" | "30", label: `≤ ${v}s` }))} />
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {VIDEO_MODELS.map((m) => (
              <Chip key={m.id} active={model === m.id} color="#16b8a6" onClick={() => update(project.id, (d) => void (d.render.model = m.id))}>
                {m.label}
              </Chip>
            ))}
          </div>
        </div>
        {/* overview strip */}
        <div className="mt-3 flex h-7 gap-0.5 overflow-hidden rounded-xl">
          {segments.map((s) => {
            const beat = project.timeline.beats.find((b) => b.id === s.beatId);
            return (
              <button key={s.id} onClick={() => setOpen(s)} className="relative h-full" style={{ flex: `${s.end - s.start} 1 0`, background: s.videoUrl ? "#16b8a6" : `${beat?.color ?? "#7ab82b"}66` }} aria-label={`Segment ${formatTime(s.start)}`}>
                {s.videoUrl ? <Check className="absolute inset-0 m-auto size-3.5 text-white" /> : null}
              </button>
            );
          })}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
          <span>00:00</span>
          <span>{formatTime(duration, false)}</span>
        </div>
      </div>

      <ol className="mt-4 space-y-3">
        {segments.map((s, i) => {
          const beat = project.timeline.beats.find((b) => b.id === s.beatId);
          const data = collectSegment(project, s);
          const shots = shotsInRange(project, s.start, s.end);
          return (
            <li key={s.id} className="overflow-hidden rounded-[24px] bg-white shadow-sm">
              <div className="flex items-center gap-2 px-4 pt-3">
                <span className="font-mono text-xs font-bold" style={{ color: beat?.color }}>
                  #{String(i + 1).padStart(2, "0")}
                </span>
                <span className="text-sm font-extrabold">{beat?.title}</span>
                <span className="flex-1" />
                <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-semibold">
                  {formatTime(s.start)}–{formatTime(s.end)} · {(s.end - s.start).toFixed(1)}s
                </span>
              </div>
              <div className="no-scrollbar flex gap-1 overflow-x-auto px-4 pt-2">
                {shots.map((sh) => (
                  <span key={sh.id} className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white" style={{ background: CAMERA_PRESETS[sh.params.camera].color }}>
                    {sh.shotId} {sh.params.camera}
                  </span>
                ))}
                {data.environment ? <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">{data.environment.name}</span> : null}
              </div>
              <div className="flex gap-3 px-4 pt-2 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3" /> {data.characters.map((c) => c.name.split(" ")[0]).join(", ") || "—"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Mic className="size-3" /> {data.shots.reduce((n, x) => n + x.dialogue.length, 0)} lines
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clapperboard className="size-3" /> {data.shots.reduce((n, x) => n + x.actions.length, 0)} actions
                </span>
              </div>
              {s.videoUrl ? <video src={s.videoUrl} controls playsInline className="mt-3 aspect-video w-full bg-black" /> : null}
              <div className="flex gap-2 p-3">
                <Button size="sm" variant="secondary" className="flex-1" onClick={() => navigator.clipboard.writeText(compilePrompt(project, s, model)).then(() => toast("Prompt copied", "success"))}>
                  <Copy /> Copy prompt
                </Button>
                <Button size="sm" variant="soft" className="flex-1" onClick={() => setOpen(s)}>
                  <FileVideo /> {s.videoUrl ? "Details" : "Prompt & video"}
                </Button>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={copyAll}>
          <Copy /> Copy all
        </Button>
        <Button variant="primary" onClick={exportJson}>
          <Download /> Export plan
        </Button>
      </div>

      {open ? <SegmentSheet project={project} seg={segments.find((x) => x.id === open.id) ?? open} onClose={() => setOpen(null)} onSave={(p) => saveSegment(open, p)} /> : null}
    </div>
  );
}

function SegmentSheet({ project, seg, onClose, onSave }: { project: Project; seg: RenderSegment; onClose: () => void; onSave: (p: Partial<RenderSegment>) => void }) {
  const [url, setUrl] = useState(seg.videoUrl ?? "");
  const prompt = compilePrompt(project, seg, project.render.model);
  return (
    <Sheet open onClose={onClose} title={`Segment ${formatTime(seg.start)}–${formatTime(seg.end)}`}>
      <div className="space-y-3 pb-3">
        <div className="rounded-2xl bg-[#16210c] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-widest text-brand-300">{project.render.model} prompt · {prompt.length} chars</span>
            <button className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-200" onClick={() => navigator.clipboard.writeText(prompt).then(() => toast("Prompt copied", "success"))}>
              <Copy className="size-3" /> Copy
            </button>
          </div>
          <pre className="max-h-[40dvh] overflow-auto whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed text-brand-50">{prompt}</pre>
        </div>
        {seg.videoUrl ? <video src={seg.videoUrl} controls playsInline className="w-full rounded-2xl bg-black" /> : null}
        <p className="text-sm font-bold">Attach the render</p>
        <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border text-sm font-semibold text-muted-foreground">
          <Upload className="size-4" /> Upload video
          <input
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const r = await uploadFile(f, "video");
                onSave({ videoUrl: r.url });
                setUrl(r.local ? "" : r.url);
                toast(r.local ? "Attached on this device (add R2 storage to keep videos in the cloud)." : "Video attached", "success");
              } catch (err) {
                toast(err instanceof Error ? err.message : "Upload failed", "error");
              }
            }}
          />
        </label>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^https:\/\//.test(url)) return toast("Paste an https:// link", "error");
            onSave({ videoUrl: url });
            toast("Video linked", "success");
          }}
        >
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="…or paste a video link (https://)" />
          <Button type="submit" size="icon" variant="primary" aria-label="Save link">
            <Link2 />
          </Button>
        </form>
        {seg.videoUrl ? (
          <Button variant="danger" className="w-full" onClick={() => onSave({ videoUrl: undefined })}>
            Remove video
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}
