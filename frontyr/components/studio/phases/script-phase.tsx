"use client";

import { useMemo, useRef, useState } from "react";
import { BookOpenText, CaretLeft, CaretRight, ChatTeardropText, FilmSlate, MapPin, PencilSimple, Sparkle, Trash } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useProjects } from "@/lib/store";
import type { Character, Project, ScriptBlock } from "@/lib/types";
import { cn, uid } from "@/lib/utils";

/*
 * The Frontyr script: one story beat at a time.
 *  ▸ ACTION lines describe what the camera sees (sound is implied by the action)
 *  ▸ DIALOGUE: the speaker in their colour, (the action they do while saying it), then the line
 * Timing lives in the data (the timeline needs it) but never clutters the page.
 */

type Editing = { beatId: string; sceneId: string; blockId: string | null; kind: "action" | "dialogue" } | null;

/** Estimated screen time for a new block. */
const durationOf = (b: Pick<ScriptBlock, "kind" | "text">) => (b.kind === "dialogue" ? Math.max(1.2, b.text.split(/\s+/).length / 2.5 + 0.4) : 3);

/** Push every block that starts at or after `t` later by `dt` seconds. */
function shiftAfter(p: Project, t: number, dt: number, except: string) {
  for (const b of p.script)
    for (const s of b.scenes)
      for (const x of s.blocks)
        if (x.id !== except && x.start >= t - 1e-6) {
          x.start += dt;
          x.end += dt;
        }
}

export function ScriptPhase({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  const [page, setPage] = useState(0); // 0 = story setup, 1..n = beats
  const [editing, setEditing] = useState<Editing>(null);
  const [rewrite, setRewrite] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [editSetup, setEditSetup] = useState(false);
  const touch = useRef<number | null>(null);

  const charById = useMemo(() => new Map(project.characters.map((c) => [c.id, c])), [project.characters]);
  const envById = useMemo(() => new Map(project.environments.map((e) => [e.id, e])), [project.environments]);
  const pages = project.script.length + 1;
  const beat = page > 0 ? project.script[page - 1] : undefined;
  const outlineRow = beat ? project.outline.find((o) => o.beat === beat.title) ?? project.outline[page - 1] : undefined;
  const goTo = (p: number) => setPage(Math.max(0, Math.min(pages - 1, p)));

  const doRewrite = async () => {
    setBusy(true);
    try {
      const duration = Math.max(0, ...project.script.flatMap((b) => b.scenes.flatMap((s) => s.blocks.map((x) => x.end))));
      const r = await api<{ offline: boolean; data: Pick<Project, "title" | "story" | "outline" | "script" | "characters" | "environments"> }>("/api/ai/script", {
        idea: project.idea,
        type: project.type === "skit" ? "skit" : "story",
        aspect: project.aspect,
        seconds: Math.max(15, Math.min(180, Math.round(duration) || 30)),
        notes: `${notes}\n\nCurrent beats for reference:\n${project.script.map((b) => `${b.title}: ${b.summary}`).join("\n")}`,
      });
      update(project.id, (d) => {
        Object.assign(d, r.data);
        d.timeline = { duration: 0, beats: [], tracks: [], clips: [] };
        d.approved = {};
      });
      setRewrite(false);
      setNotes("");
      setPage(0);
      toast(r.offline ? "Offline mode: draft regenerated." : "Script rewritten.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Rewrite failed", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Beat pager */}
      <div className="flex items-center gap-2 px-4 pb-3">
        <button onClick={() => goTo(page - 1)} disabled={page === 0} aria-label="Previous beat" className="grid size-11 shrink-0 place-items-center rounded-full bg-[#16210c] text-white shadow-md transition active:scale-90 disabled:opacity-25">
          <CaretLeft weight="bold" className="size-5" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-[15px] font-extrabold" style={{ color: beat?.color ?? "var(--brand-700)" }}>
            {beat ? beat.title : "Story setup"}
          </p>
          <div className="mt-1 flex justify-center gap-1">
            {Array.from({ length: pages }, (_, i) => (
              <button key={i} onClick={() => goTo(i)} aria-label={i === 0 ? "Story setup" : project.script[i - 1].title} className={cn("h-1.5 rounded-full transition-all", i === page ? "w-6" : "w-1.5 bg-black/15")} style={i === page ? { background: beat?.color ?? "var(--brand-500)" } : undefined} />
            ))}
          </div>
        </div>
        <button onClick={() => goTo(page + 1)} disabled={page >= pages - 1} aria-label="Next beat" className="grid size-11 shrink-0 place-items-center rounded-full bg-[#16210c] text-white shadow-md transition active:scale-90 disabled:opacity-25">
          <CaretRight weight="bold" className="size-5" />
        </button>
      </div>

      <div
        key={page}
        className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-6 animate-in fade-in slide-in-from-right-4 duration-300"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current === null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 70) goTo(page + (dx < 0 ? 1 : -1));
        }}
      >
        {page === 0 ? (
          <>
            <section className="rounded-[26px] bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wider text-brand-700">
                  <BookOpenText weight="fill" className="size-4" /> Premise
                </span>
                <Button size="iconSm" variant="soft" onClick={() => setEditSetup(true)} aria-label="Edit story setup">
                  <PencilSimple weight="fill" />
                </Button>
              </div>
              <p className="text-[16px] font-bold leading-snug">{project.story.logline}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-foreground/80">{project.story.premise}</p>
            </section>

            <section className="mt-3 rounded-[26px] bg-white p-4 shadow-sm">
              <p className="mb-2 text-[12px] font-extrabold uppercase tracking-wider text-pink">Characters</p>
              <p className="text-[14px] leading-relaxed text-foreground/80">{project.story.charactersOverview}</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {project.characters.map((c) => (
                  <span key={c.id} className="rounded-full px-3 py-1 text-xs font-extrabold text-white" style={{ background: c.color }}>
                    {c.name}
                  </span>
                ))}
              </div>
            </section>

            <section className="mt-3 rounded-[26px] bg-white p-4 shadow-sm">
              <p className="mb-2 text-[12px] font-extrabold uppercase tracking-wider text-amber-600">Environments</p>
              <p className="text-[14px] leading-relaxed text-foreground/80">{project.story.environmentsOverview}</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {project.environments.map((e) => (
                  <span key={e.id} className="inline-flex items-center gap-1 rounded-full bg-amber/15 px-3 py-1 text-xs font-extrabold text-amber-700">
                    <MapPin weight="fill" className="size-3.5" />
                    {e.name}
                  </span>
                ))}
              </div>
            </section>

            <p className="mb-2 mt-5 px-1 text-[12px] font-extrabold uppercase tracking-wider text-brand-700">Outline · tap a beat</p>
            <ol className="space-y-2">
              {project.script.map((b, i) => (
                <li key={b.id}>
                  <button onClick={() => goTo(i + 1)} className="flex w-full items-center gap-3 rounded-[22px] bg-white p-3 text-left shadow-sm transition active:scale-[0.99]">
                    <span className="grid size-12 shrink-0 place-items-center rounded-2xl text-lg font-extrabold text-white" style={{ background: b.color }}>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-semibold text-muted-foreground">{b.sequence}</span>
                      <span className="block font-extrabold">{b.title}</span>
                      <span className="line-clamp-2 text-[12.5px] text-muted-foreground">{b.summary}</span>
                    </span>
                    <CaretRight weight="bold" className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ol>
            <Button variant="soft" className="mt-4 w-full" onClick={() => setRewrite(true)}>
              <Sparkle weight="fill" /> Rewrite with notes
            </Button>
          </>
        ) : beat ? (
          <>
            <section className="relative overflow-hidden rounded-[26px] p-4 text-white shadow-card" style={{ background: `linear-gradient(140deg, ${beat.color}, ${beat.color}bb)` }}>
              <span className="absolute -right-6 -top-6 size-24 rounded-full bg-white/15" />
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/80">
                {/^\d/.test(beat.sequence) ? beat.sequence : `${String(page).padStart(2, "0")} · ${beat.sequence}`}
              </p>
              <p className="text-2xl font-extrabold tracking-tight">{beat.title}</p>
              <p className="mt-1 text-[13.5px] leading-snug text-white/90">{outlineRow?.summary ?? beat.summary}</p>
            </section>

            {beat.scenes.map((scene) => (
              <section key={scene.id} className="mt-3 rounded-[26px] bg-white p-4 shadow-sm">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-500 px-3 py-1.5 text-[11.5px] font-extrabold uppercase tracking-wide text-white">
                  <MapPin weight="fill" className="size-3.5" />
                  {envById.get(scene.environmentId)?.name ?? "Location"}
                  {scene.continued ? " (cont.)" : ""}
                </span>
                <div className="mt-3 space-y-3.5">
                  {scene.blocks
                    .filter((b) => b.kind !== "sound")
                    .map((b) => (
                      <BlockView key={b.id} block={b} chars={charById} onEdit={() => setEditing({ beatId: beat.id, sceneId: scene.id, blockId: b.id, kind: b.kind === "dialogue" ? "dialogue" : "action" })} />
                    ))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button onClick={() => setEditing({ beatId: beat.id, sceneId: scene.id, blockId: null, kind: "action" })} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-slate-100 text-sm font-extrabold text-slate-700 active:scale-95">
                    <FilmSlate weight="fill" className="size-4" /> Action
                  </button>
                  <button onClick={() => setEditing({ beatId: beat.id, sceneId: scene.id, blockId: null, kind: "dialogue" })} className="flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-sky/15 text-sm font-extrabold text-sky active:scale-95">
                    <ChatTeardropText weight="fill" className="size-4" /> Line
                  </button>
                </div>
              </section>
            ))}
          </>
        ) : null}
      </div>

      <BlockEditor project={project} editing={editing} onClose={() => setEditing(null)} />

      <Sheet open={rewrite} onClose={() => setRewrite(false)} title="Rewrite the script">
        <p className="mb-3 text-sm text-muted-foreground">Give notes like a director: what to cut, punch up or change. This replaces the current draft.</p>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={5} placeholder="Make the ending land harder. Give Chase one more insult." />
        <Button variant="primary" className="mt-3 w-full" onClick={doRewrite} disabled={busy || notes.trim().length < 3}>
          <Sparkle weight="fill" /> {busy ? "Rewriting…" : "Rewrite"}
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
  if (block.kind === "dialogue") {
    const speakers = block.characterIds.map((id) => chars.get(id)).filter(Boolean) as Character[];
    const color = speakers[0]?.color ?? "#3ba7f5";
    // A curved bracket in the speaker's colour holds the cue: NAME, (how it's played), then the line.
    return (
      <button onClick={onEdit} className="relative block w-full py-1 pl-4 pr-1 text-left transition active:scale-[0.99]">
        <span aria-hidden className="absolute inset-y-0 left-0 w-3 rounded-l-[16px] border-y-[2.5px] border-l-[3px]" style={{ borderColor: color }} />
        <span className="block text-[13px] font-extrabold uppercase tracking-wide" style={{ color }}>
          {speakers.map((s) => s.name).join(" & ") || "Unknown"}
        </span>
        {block.delivery ? <span className="block text-[13px] italic text-amber-700">({block.delivery})</span> : null}
        <p className="mt-0.5 flex gap-1.5 text-[16px] font-semibold leading-snug text-foreground">
          <ChatTeardropText weight="duotone" className="mt-[3px] size-4 shrink-0 opacity-60" style={{ color }} />
          <span>{block.text}</span>
        </p>
      </button>
    );
  }
  return (
    <button onClick={onEdit} className="flex w-full gap-1.5 text-left text-[14.5px] leading-relaxed text-slate-700 transition active:opacity-70">
      <FilmSlate weight="duotone" className="mt-[3px] size-4 shrink-0 text-slate-400" />
      <span>
        <HighlightNames text={block.text} chars={chars} />
      </span>
    </button>
  );
}

/** Character names light up in their colour inside action lines. */
function HighlightNames({ text, chars }: { text: string; chars: Map<string, Character> }) {
  const list = [...chars.values()];
  const names = list.map((c) => c.name).sort((a, b) => b.length - a.length);
  if (!names.length) return <>{text}</>;
  const re = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return (
    <>
      {text.split(re).map((part, i) => {
        const c = list.find((x) => x.name === part);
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
  const [draft, setDraft] = useState<ScriptBlock | null>(null);
  const [key, setKey] = useState("");

  const existing = editing?.blockId ? project.script.find((b) => b.id === editing.beatId)?.scenes.find((s) => s.id === editing.sceneId)?.blocks.find((b) => b.id === editing.blockId) : undefined;
  const editingKey = editing ? `${editing.sceneId}:${editing.blockId ?? "new"}:${editing.kind}` : "";
  if (editingKey !== key) {
    setKey(editingKey);
    if (!editing) setDraft(null);
    else if (existing) setDraft(structuredClone(existing));
    else
      setDraft(
        editing.kind === "dialogue"
          ? { id: uid("k"), kind: "dialogue", start: 0, end: 0, characterIds: project.characters[0] ? [project.characters[0].id] : [], delivery: "", text: "" }
          : { id: uid("k"), kind: "action", start: 0, end: 0, text: "" },
      );
  }
  if (!editing || !draft) return null;

  const save = () => {
    if (!draft.text.trim()) return toast("Write something first.", "error");
    update(project.id, (d) => {
      const scene = d.script.find((b) => b.id === editing.beatId)?.scenes.find((s) => s.id === editing.sceneId);
      if (!scene) return;
      const i = scene.blocks.findIndex((b) => b.id === draft.id);
      if (i >= 0) {
        scene.blocks[i] = draft;
      } else {
        // New blocks go at the end of the scene; everything after moves later to make room.
        const start = Math.max(0, ...scene.blocks.map((b) => b.end));
        const dur = durationOf(draft);
        shiftAfter(d, start, dur, draft.id);
        scene.blocks.push({ ...draft, start, end: start + dur });
      }
    });
    if (project.timeline.clips.length) toast("Script updated. The directed timeline keeps your edits — add the new moment there too.");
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
      title={existing ? (draft.kind === "dialogue" ? "Edit line" : "Edit action") : draft.kind === "dialogue" ? "New line" : "New action"}
      actions={
        existing ? (
          <Button size="iconSm" variant="danger" onClick={remove} aria-label="Delete">
            <Trash weight="fill" />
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
                  <Chip key={c.id} active={draft.characterIds.includes(c.id)} color={c.color} onClick={() => setDraft({ ...draft, characterIds: draft.characterIds.includes(c.id) ? draft.characterIds.filter((x) => x !== c.id) : [...draft.characterIds, c.id] })}>
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <Label>(What they do while saying it)</Label>
              <Input value={draft.delivery} onChange={(e) => setDraft({ ...draft, delivery: e.target.value })} placeholder="leaning in, whispering" className="italic" />
            </div>
          </>
        ) : null}
        <div>
          <Label>{draft.kind === "dialogue" ? "Line" : "What the camera sees"}</Label>
          <Textarea rows={draft.kind === "action" ? 4 : 2} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} autoFocus />
        </div>
        <Button variant="primary" className="w-full" onClick={save}>
          Save
        </Button>
      </div>
    </Sheet>
  );
}
