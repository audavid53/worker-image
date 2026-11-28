"use client";

import { useMemo, useState } from "react";
import { MapPin, MessageSquareQuote, Pencil, Plus, RefreshCw, Sparkles, Trash2, Volume2, Clapperboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Chip } from "@/components/ui/chip";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useProjects } from "@/lib/store";
import type { Character, Project, ScriptBlock } from "@/lib/types";
import { cn, formatTime, uid } from "@/lib/utils";

/*
 * The Frontyr script format — built for visual development, not page count:
 *  ▸ every ACTION line is one shot's worth of what the camera sees, with a timecode
 *  ▸ DIALOGUE is attached to its speaker's colour, with the DELIVERY (how it is acted) right above it
 *  ▸ SOUND cues sit inline, LOCATIONS are pills, BEATS carry their own colour into the timeline
 */
const LEGEND = [
  { label: "Action", color: "#334155" },
  { label: "Dialogue", color: "#3ba7f5" },
  { label: "Delivery", color: "#d97706" },
  { label: "Sound", color: "#16b8a6" },
  { label: "Location", color: "#5f9a1c" },
];

type Editing = { beatId: string; sceneId: string; blockId: string | null; kind: ScriptBlock["kind"] } | null;

export function ScriptPhase({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  const [editing, setEditing] = useState<Editing>(null);
  const [rewrite, setRewrite] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [editSetup, setEditSetup] = useState(false);

  const charById = useMemo(() => new Map(project.characters.map((c) => [c.id, c])), [project.characters]);
  const envById = useMemo(() => new Map(project.environments.map((e) => [e.id, e])), [project.environments]);
  const duration = Math.max(0, ...project.script.flatMap((b) => b.scenes.flatMap((s) => s.blocks.map((x) => x.end))));

  const doRewrite = async () => {
    setBusy(true);
    try {
      const r = await api<{ offline: boolean; data: Pick<Project, "title" | "story" | "outline" | "script" | "characters" | "environments"> }>("/api/ai/script", {
        idea: project.idea,
        type: project.type === "skit" ? "skit" : "story",
        aspect: project.aspect,
        seconds: Math.max(15, Math.min(180, Math.round(duration) || 30)),
        notes: `${notes}\n\nCurrent script for reference:\n${project.script.map((b) => `${b.title}: ${b.summary}`).join("\n")}`,
      });
      update(project.id, (d) => {
        Object.assign(d, r.data);
        d.timeline = { duration: 0, beats: [], tracks: [], clips: [] };
        d.approved = {};
      });
      setRewrite(false);
      setNotes("");
      toast(r.offline ? "Offline mode: draft regenerated." : "Script rewritten.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Rewrite failed", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-6">
      {/* Legend */}
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-3">
        {LEGEND.map((l) => (
          <span key={l.label} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold shadow-sm">
            <span className="size-2 rounded-full" style={{ background: l.color }} />
            {l.label}
          </span>
        ))}
        <span className="inline-flex shrink-0 items-center rounded-full bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-muted-foreground shadow-sm">{formatTime(duration, false)} total</span>
      </div>

      {/* Story setup */}
      <section className="rounded-[24px] bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[13px] font-extrabold uppercase tracking-wider text-brand-700">Story setup</h2>
          <Button size="iconSm" variant="ghost" onClick={() => setEditSetup(true)} aria-label="Edit story setup">
            <Pencil />
          </Button>
        </div>
        <p className="text-[15px] font-semibold leading-snug">{project.story.logline}</p>
        <dl className="mt-3 space-y-2.5 text-[13.5px] leading-relaxed">
          <div>
            <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Premise</dt>
            <dd>{project.story.premise}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Characters</dt>
            <dd>{project.story.charactersOverview}</dd>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {project.characters.map((c) => (
                <span key={c.id} className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white" style={{ background: c.color }}>
                  {c.name}
                </span>
              ))}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Environments</dt>
            <dd>{project.story.environmentsOverview}</dd>
            <dd className="mt-1.5 flex flex-wrap gap-1.5">
              {project.environments.map((e) => (
                <span key={e.id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-700">
                  <MapPin className="size-3" />
                  {e.name}
                </span>
              ))}
            </dd>
          </div>
        </dl>
      </section>

      {/* Outline */}
      <section className="mt-4">
        <h2 className="mb-2 px-1 text-[13px] font-extrabold uppercase tracking-wider text-brand-700">Story outline</h2>
        <ol className="space-y-2">
          {project.outline.map((o, i) => (
            <li key={o.id} className="flex gap-3 rounded-[20px] bg-white p-3 shadow-sm">
              <span className="font-mono text-xs font-bold text-violet">{String(i + 1).padStart(2, "0")}</span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-muted-foreground">{o.sequence}</span>
                  <Badge color={project.script.find((b) => b.title === o.beat)?.color ?? "#8b6cf6"}>{o.beat}</Badge>
                </div>
                <p className="mt-1 text-[13.5px] leading-snug">{o.summary}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Script */}
      <section className="mt-5 space-y-5">
        {project.script.map((beat) => (
          <article key={beat.id} className="overflow-hidden rounded-[24px] bg-white shadow-sm">
            <header className="px-4 pb-3 pt-4" style={{ background: `linear-gradient(180deg, ${beat.color}1a, transparent)` }}>
              <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Main script / {beat.sequence}</p>
              <h3 className="mt-0.5 flex items-center gap-2 text-xl font-extrabold tracking-tight">
                <span className="h-5 w-1.5 rounded-full" style={{ background: beat.color }} />
                {beat.title}
              </h3>
              <p className="mt-1 text-[13px] italic leading-snug text-muted-foreground">{beat.summary}</p>
            </header>
            {beat.scenes.map((scene) => (
              <div key={scene.id} className="border-t border-border/70 px-4 py-3">
                <div className="mb-2 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-500 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white">
                    <MapPin className="size-3" />
                    {envById.get(scene.environmentId)?.name ?? "Location"}
                  </span>
                  {scene.continued ? <span className="text-[11px] italic text-muted-foreground">(continued)</span> : null}
                </div>
                <div className="space-y-2.5">
                  {scene.blocks.map((b) => (
                    <BlockView key={b.id} block={b} chars={charById} onEdit={() => setEditing({ beatId: beat.id, sceneId: scene.id, blockId: b.id, kind: b.kind })} />
                  ))}
                </div>
                <div className="mt-2 flex gap-1.5">
                  <Chip onClick={() => setEditing({ beatId: beat.id, sceneId: scene.id, blockId: null, kind: "action" })}>
                    <Plus /> Action
                  </Chip>
                  <Chip onClick={() => setEditing({ beatId: beat.id, sceneId: scene.id, blockId: null, kind: "dialogue" })}>
                    <Plus /> Line
                  </Chip>
                  <Chip onClick={() => setEditing({ beatId: beat.id, sceneId: scene.id, blockId: null, kind: "sound" })}>
                    <Plus /> Sound
                  </Chip>
                </div>
              </div>
            ))}
          </article>
        ))}
      </section>

      <Button variant="soft" className="mt-5 w-full" onClick={() => setRewrite(true)}>
        <Sparkles /> Rewrite with notes
      </Button>

      <BlockEditor project={project} editing={editing} onClose={() => setEditing(null)} />

      <Sheet open={rewrite} onClose={() => setRewrite(false)} title="Rewrite the script">
        <p className="mb-3 text-sm text-muted-foreground">Give notes like a director: what to cut, punch up or change. This replaces the current draft.</p>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={5} placeholder="Make the ending land harder. Give Chase one more insult. Keep it under 30 seconds." />
        <Button variant="primary" className="mt-3 w-full" onClick={doRewrite} disabled={busy || notes.trim().length < 3}>
          {busy ? <RefreshCw className="animate-spin" /> : <Sparkles />} {busy ? "Rewriting…" : "Rewrite"}
        </Button>
      </Sheet>

      <Sheet open={editSetup} onClose={() => setEditSetup(false)} title="Story setup">
        <div className="space-y-3 pb-2">
          {(
            [
              ["title", "Title"],
              ["logline", "Logline"],
              ["premise", "Premise"],
              ["tone", "Tone"],
              ["charactersOverview", "Characters overview"],
              ["environmentsOverview", "Environments overview"],
            ] as const
          ).map(([k, label]) => (
            <div key={k}>
              <Label>{label}</Label>
              {k === "title" || k === "tone" ? (
                <Input value={k === "title" ? project.title : project.story.tone} onChange={(e) => update(project.id, (d) => (k === "title" ? (d.title = e.target.value) : (d.story.tone = e.target.value)))} />
              ) : (
                <Textarea rows={3} value={project.story[k]} onChange={(e) => update(project.id, (d) => void (d.story[k] = e.target.value))} />
              )}
            </div>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function BlockView({ block, chars, onEdit }: { block: ScriptBlock; chars: Map<string, Character>; onEdit: () => void }) {
  const time = (
    <span className="mb-1 inline-block rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-muted-foreground">
      {formatTime(block.start)} – {formatTime(block.end)}
    </span>
  );
  if (block.kind === "dialogue") {
    const speakers = block.characterIds.map((id) => chars.get(id)).filter(Boolean) as Character[];
    const color = speakers[0]?.color ?? "#3ba7f5";
    return (
      <button onClick={onEdit} className="block w-full rounded-2xl py-1 pl-3 pr-2 text-left transition hover:bg-black/[0.02]" style={{ borderLeft: `3px solid ${color}` }}>
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] font-extrabold uppercase tracking-wide" style={{ color }}>
            {speakers.map((s) => s.name).join(" & ") || "Unknown"}
          </span>
          <span className="font-mono text-[10px] text-muted-foreground">{formatTime(block.start)}</span>
        </div>
        {block.delivery ? <p className="text-[12.5px] italic text-amber-600">({block.delivery})</p> : null}
        <p className="text-[15px] font-medium leading-snug text-foreground">
          <MessageSquareQuote className="mr-1 inline size-3.5 -translate-y-px opacity-40" />
          {block.text}
        </p>
      </button>
    );
  }
  if (block.kind === "sound") {
    return (
      <button onClick={onEdit} className="flex w-full items-center gap-2 rounded-xl bg-teal/10 px-2.5 py-1.5 text-left text-[12.5px] font-semibold text-teal">
        <Volume2 className="size-3.5 shrink-0" /> <span className="flex-1">{block.text}</span>
        <span className="font-mono text-[10px] opacity-70">{formatTime(block.start)}</span>
      </button>
    );
  }
  return (
    <button onClick={onEdit} className="block w-full rounded-2xl text-left transition hover:bg-black/[0.02]">
      {time}
      <p className="text-[14px] leading-relaxed text-slate-700">
        <Clapperboard className="mr-1 inline size-3.5 -translate-y-px text-slate-400" />
        <HighlightNames text={block.text} chars={chars} />
      </p>
    </button>
  );
}

/** Character names light up in their colour inside action lines. */
function HighlightNames({ text, chars }: { text: string; chars: Map<string, Character> }) {
  const names = [...chars.values()].map((c) => c.name).sort((a, b) => b.length - a.length);
  if (!names.length) return <>{text}</>;
  const re = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return (
    <>
      {text.split(re).map((part, i) => {
        const c = [...chars.values()].find((x) => x.name === part);
        return c ? (
          <b key={i} style={{ color: c.color }}>
            {part}
          </b>
        ) : (
          <span key={i}>{part}</span>
        );
      })}
    </>
  );
}

function BlockEditor({ project, editing, onClose }: { project: Project; editing: Editing; onClose: () => void }) {
  const update = useProjects((s) => s.update);
  const existing = useMemo(() => {
    if (!editing?.blockId) return null;
    return project.script.find((b) => b.id === editing.beatId)?.scenes.find((s) => s.id === editing.sceneId)?.blocks.find((b) => b.id === editing.blockId) ?? null;
  }, [editing, project.script]);
  const [draft, setDraft] = useState<ScriptBlock | null>(null);
  const [key, setKey] = useState<string>("");

  const editingKey = editing ? `${editing.sceneId}:${editing.blockId ?? "new"}:${editing.kind}` : "";
  if (editingKey !== key) {
    setKey(editingKey);
    if (editing) {
      if (existing) setDraft(structuredClone(existing));
      else {
        const scene = project.script.find((b) => b.id === editing.beatId)?.scenes.find((s) => s.id === editing.sceneId);
        const last = scene?.blocks[scene.blocks.length - 1];
        const start = last?.end ?? 0;
        const base = { id: uid("k"), start, end: start + 3 };
        setDraft(
          editing.kind === "dialogue"
            ? { ...base, kind: "dialogue", characterIds: project.characters[0] ? [project.characters[0].id] : [], delivery: "", text: "" }
            : editing.kind === "sound"
              ? { ...base, kind: "sound", text: "" }
              : { ...base, kind: "action", text: "" },
        );
      }
    } else setDraft(null);
  }

  if (!editing || !draft) return null;

  const save = () => {
    if (!draft.text.trim()) return toast("Write something first.", "error");
    update(project.id, (d) => {
      const scene = d.script.find((b) => b.id === editing.beatId)?.scenes.find((s) => s.id === editing.sceneId);
      if (!scene) return;
      const i = scene.blocks.findIndex((b) => b.id === draft.id);
      if (i >= 0) scene.blocks[i] = draft;
      else scene.blocks.push(draft);
      scene.blocks.sort((a, b) => a.start - b.start);
      d.timeline = { duration: 0, beats: [], tracks: [], clips: [] };
    });
    onClose();
  };
  const remove = () => {
    update(project.id, (d) => {
      const scene = d.script.find((b) => b.id === editing.beatId)?.scenes.find((s) => s.id === editing.sceneId);
      if (scene) scene.blocks = scene.blocks.filter((b) => b.id !== draft.id);
    });
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? `Edit ${draft.kind}` : `New ${draft.kind}`}
      actions={
        existing ? (
          <Button size="iconSm" variant="danger" onClick={remove} aria-label="Delete">
            <Trash2 />
          </Button>
        ) : null
      }
    >
      <div className="space-y-3 pb-2">
        {draft.kind === "dialogue" ? (
          <>
            <div>
              <Label>Who speaks</Label>
              <div className="flex flex-wrap gap-1.5">
                {project.characters.map((c) => (
                  <Chip
                    key={c.id}
                    active={draft.characterIds.includes(c.id)}
                    color={c.color}
                    onClick={() => setDraft({ ...draft, characterIds: draft.characterIds.includes(c.id) ? draft.characterIds.filter((x) => x !== c.id) : [...draft.characterIds, c.id] })}
                  >
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <Label>Delivery — how it&apos;s acted</Label>
              <Input value={draft.delivery} onChange={(e) => setDraft({ ...draft, delivery: e.target.value })} placeholder="whispering, leaning in" className="italic" />
            </div>
          </>
        ) : null}
        <div>
          <Label>{draft.kind === "dialogue" ? "Line" : draft.kind === "sound" ? "Sound" : "What the camera sees"}</Label>
          <Textarea rows={draft.kind === "action" ? 4 : 2} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label>Start (s)</Label>
            <Input type="number" step="0.1" min={0} value={draft.start} onChange={(e) => setDraft({ ...draft, start: Number(e.target.value) })} />
          </div>
          <div>
            <Label>End (s)</Label>
            <Input type="number" step="0.1" min={0} value={draft.end} onChange={(e) => setDraft({ ...draft, end: Number(e.target.value) })} />
          </div>
        </div>
        <Button variant="primary" className={cn("w-full")} onClick={save}>
          Save
        </Button>
      </div>
    </Sheet>
  );
}
