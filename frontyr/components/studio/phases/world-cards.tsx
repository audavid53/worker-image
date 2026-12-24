"use client";
// World for AI-built scenes: one card for the style, one per character, one per place. Each is text
// plus pictures of the same thing from several views, all drawn from the first. No 3D editing here:
// the sets are built from these cards.
import { canDraw, characterPrompt, drawCost, drawSheet } from "@/lib/pictures";
import { useCredits } from "@/lib/use-credits";
import { useState } from "react";
import { CircleNotch, Sparkle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { saveVersion, useProjects } from "@/lib/store";
import type { Character, Environment, Project, StyleCard } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CHARACTER_VIEWS, SHEET, sheetPicture, mainPicture, offlineWorld, outOfDate, PLACE_VIEWS, setView, viewPicture } from "@/lib/world";
import { ImageActions, useImageActions } from "../media-card";

type Tab = "characters" | "places" | "style";

const scriptText = (p: Project) =>
  p.script
    .map((b) => `## ${b.title}\n${b.scenes.flatMap((s) => s.blocks.map((x) => (x.kind === "dialogue" ? `${x.characterIds.join("+")} (${x.delivery}): ${x.text}` : x.text))).join("\n")}`)
    .join("\n\n")
    .slice(0, 38_000);

/** Write the text of every card. Pictures are kept. */
export async function writeWorld(project: Project, notes?: string) {
  const r = await api<{ offline: boolean; data: Pick<Project, "style" | "characters" | "environments"> | null }>("/api/ai/world", {
    idea: project.idea,
    story: { tone: project.story.tone },
    // Pictures and set code are not needed to write text, and can be large.
    style: { ...project.style, imageUrl: undefined, refUrl: undefined },
    characters: project.characters.map((c) => ({ ...c, imageUrl: undefined, refUrl: undefined, images: undefined })),
    environments: project.environments.map((e) => ({ ...e, imageUrl: undefined, refUrl: undefined, images: undefined, setCode: undefined, oldSets: undefined, views: undefined })),
    script: scriptText(project),
    notes,
  });
  const data = r.data ?? offlineWorld(project);
  await saveVersion(project.id, "Before writing the world");
  useProjects.getState().update(project.id, (d) => {
    const keep = <T extends { id: string; imageUrl?: string; refUrl?: string; images?: unknown }>(now: T[], next: T[]) => now.map((x) => ({ ...x, ...(next.find((n) => n.id === x.id) ?? {}), imageUrl: x.imageUrl, refUrl: x.refUrl, images: x.images }));
    d.style = { ...data.style, imageUrl: d.style.imageUrl, refUrl: d.style.refUrl };
    d.characters = keep(d.characters, data.characters);
    d.environments = keep(d.environments, data.environments).map((e, i) => ({ ...e, setCode: d.environments[i].setCode, setFrom: d.environments[i].setFrom, oldSets: d.environments[i].oldSets, views: d.environments[i].views }));
  });
  toast(r.offline ? "Cards filled from the script (no AI key set)." : "Every card is written.", "success");
}

export function WorldCards({ project, busy, onWrite }: { project: Project; busy: boolean; onWrite: (notes?: string) => Promise<void> }) {
  const [tab, setTab] = useState<Tab>("characters");
  const [rewrite, setRewrite] = useState(false);
  const [notes, setNotes] = useState("");
  const update = useProjects((s) => s.update);
  useCredits();
  const [drawing, setDrawing] = useState("");
  const missing = project.characters.filter((c) => !sheetPicture(c));
  const drawAll = async () => {
    try {
      for (const c of missing) {
        setDrawing(c.name);
        const url = await drawSheet(project, c);
        update(project.id, (d) => setView(d.characters.find((x) => x.id === c.id)!, SHEET, "Front", url, "generated"));
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "The picture could not be made.", "error");
    } finally {
      setDrawing("");
    }
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Segmented
        value={tab}
        onChange={setTab}
        className="mx-4 mb-3 shrink-0"
        options={[
          { value: "characters", label: "Characters" },
          { value: "places", label: "Places" },
          { value: "style", label: "Style" },
        ]}
      />
      <div className="no-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-6">
        {tab === "characters" && missing.length && canDraw() ? (
          <Button variant="primary" className="w-full" disabled={busy || !!drawing} onClick={drawAll}>
            {drawing ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} {drawing ? `Drawing ${drawing}…` : `Draw character sheets · ${missing.length * drawCost()} credit${missing.length * drawCost() === 1 ? "" : "s"}`}
          </Button>
        ) : null}
        {tab === "characters" ? project.characters.map((c) => <CharacterCard key={c.id} project={project} c={c} />) : null}
        {tab === "places" ? project.environments.map((e) => <PlaceCard key={e.id} project={project} e={e} />) : null}
        {tab === "style" ? <StyleCardView project={project} s={project.style} /> : null}
        <Button variant="soft" className="w-full" disabled={busy} onClick={() => setRewrite(true)}>
          <Sparkle weight="fill" /> Rewrite the cards
        </Button>
      </div>
      <Sheet open={rewrite} onClose={() => setRewrite(false)} title="Rewrite the cards">
        <p className="mb-3 text-sm text-muted-foreground">Say what should change. The text of every card is rewritten so they agree; your pictures stay.</p>
        <Textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Set it at night, and make Maya older." />
        <Button variant="primary" className="mt-3 w-full" disabled={busy || notes.trim().length < 3} onClick={() => onWrite(notes.trim()).then(() => (setRewrite(false), setNotes("")))}>
          {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} {busy ? "Rewriting…" : "Rewrite"}
        </Button>
      </Sheet>
    </div>
  );
}

const Field = ({ label, value, onChange, single }: { label: string; value: string; onChange: (v: string) => void; single?: boolean }) => (
  <label className="block py-2">
    <span className="text-xs font-semibold text-muted-foreground">{label}</span>
    <Textarea rows={single ? 1 : 2} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Not written yet" className="mt-0.5 min-h-0 resize-none rounded-none border-0 bg-transparent px-0 py-0.5 text-[15px] leading-snug [field-sizing:content] focus:ring-0" />
  </label>
);

/** The pictures of one card: pick a view, see it, make it. Views after the first are drawn from the first. */
function Views({ card, views, kind, title, prompt, style, aspect, color, onSet }: { card: Character | Environment; views: readonly string[]; kind: "character" | "environment"; title: string; prompt: string; style: string; aspect: "portrait" | "landscape"; color?: string; onSet: (view: string, url: string, source: "generated" | "uploaded") => void }) {
  const [view, setV] = useState<string>(() => (views.includes(SHEET) && viewPicture(card, SHEET, views[0]) ? SHEET : views[0]));
  const first = views[0];
  const pic = viewPicture(card, view, first);
  const main = mainPicture(card);
  const isFirst = view === first;
  const actions = useImageActions({
    kind,
    title: `${title}`,
    prompt,
    style,
    aspect: view === SHEET || view === "Expressions" || view === "Props" ? "landscape" : aspect,
    imageUrl: pic?.url,
    view,
    from: isFirst ? undefined : main,
    onChange: (p) => {
      if (p.imageUrl) onSet(view, p.imageUrl, "generated");
      else if (p.refUrl) onSet(view, p.refUrl, "uploaded");
    },
  });
  return (
    <div>
      <div className={cn("relative overflow-hidden", aspect === "portrait" ? "h-80" : "aspect-video")} style={{ background: color ? `${color}22` : "#eef3e8" }}>
        {pic ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={pic.url} alt={`${title}, ${view.toLowerCase()}`} className="size-full object-contain" />
        ) : (
          <div className="grid size-full place-items-center px-8 text-center text-sm text-muted-foreground">{view === SHEET && !pic ? "Outfit from the front without the head, from behind, and the face close up. This is the picture video models are given." : !isFirst && !main ? `Make the ${first.toLowerCase()} first. The other views are drawn from it, so they match.` : `No ${view.toLowerCase()} picture yet.`}</div>
        )}
        {outOfDate(card, pic) ? <span className="absolute inset-x-3 bottom-3 rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900">Drawn from an earlier {first.toLowerCase()} picture. Generate it again to match.</span> : null}
      </div>
      <div className="no-scrollbar flex gap-1 overflow-x-auto px-3 pt-3" role="tablist" aria-label="Views">
        {views.map((v) => (
          <button key={v} role="tab" aria-selected={v === view} onClick={() => setV(v)} className={cn("h-9 shrink-0 rounded-xl px-3 text-[13px] font-bold transition", v === view ? "bg-brand-100 text-brand-800" : "text-muted-foreground")}>
            {v}
            {viewPicture(card, v, first) ? <span className="ml-1.5 inline-block size-1.5 rounded-full bg-brand-500 align-middle" aria-label="made" /> : null}
          </button>
        ))}
      </div>
      {isFirst || main || view === SHEET ? (
        <div className="px-3 pt-3">
          <ImageActions key={view} actions={actions} hasImage={!!pic} />
        </div>
      ) : null}
    </div>
  );
}

function CharacterCard({ project, c }: { project: Project; c: Character }) {
  const update = useProjects((s) => s.update);
  const set = (fn: (x: Character) => void) => update(project.id, (d) => fn(d.characters.find((x) => x.id === c.id)!));
  return (
    <article className="overflow-hidden rounded-[24px] bg-white shadow-sm">
      <Views card={c} views={CHARACTER_VIEWS} kind="character" title={c.name} prompt={characterPrompt(c)} style={project.style.prompt || project.style.look} aspect="portrait" color={c.color} onSet={(v, url, src) => set((x) => setView(x, v, "Front", url, src))} />
      <div className="px-4 pb-4 pt-3">
        <h3 className="text-xl font-extrabold">{c.name}</h3>
        <p className="text-sm text-muted-foreground">{c.role}</p>
        <div className="mt-2 divide-y divide-border">
          <Field label="Looks" value={c.appearance} onChange={(v) => set((x) => void (x.appearance = v))} />
          <Field label="Clothes" value={c.clothes ?? ""} onChange={(v) => set((x) => void (x.clothes = v))} />
          <label className="flex items-center gap-3 py-2">
            <span className="flex-1 text-xs font-semibold text-muted-foreground">Height</span>
            <Input type="number" min={0.1} max={30} step={0.05} defaultValue={c.blockout.height} onBlur={(e) => Number(e.target.value) > 0 && set((x) => void (x.blockout.height = Math.min(30, Math.max(0.1, Number(e.target.value)))))} className="h-9 w-24 text-right" /> <span className="text-sm">m</span>
          </label>
          <Field label="Personality" value={c.personality} onChange={(v) => set((x) => void (x.personality = v))} />
          <Field label="How they move" value={c.moves ?? ""} onChange={(v) => set((x) => void (x.moves = v))} />
          <Field label="Carries" value={c.carries ?? ""} onChange={(v) => set((x) => void (x.carries = v))} single />
          <Field label="Voice" value={c.voice} onChange={(v) => set((x) => void (x.voice = v))} />
          <Field label="Picture prompt" value={c.prompt} onChange={(v) => set((x) => void (x.prompt = v))} />
        </div>
      </div>
    </article>
  );
}

function PlaceCard({ project, e }: { project: Project; e: Environment }) {
  const update = useProjects((s) => s.update);
  const set = (fn: (x: Environment) => void) => update(project.id, (d) => fn(d.environments.find((x) => x.id === e.id)!));
  return (
    <article className="overflow-hidden rounded-[24px] bg-white shadow-sm">
      <Views card={e} views={PLACE_VIEWS} kind="environment" title={e.name} prompt={[e.prompt || e.description, e.layout, e.landmarks, e.timeOfDay, e.lighting].filter(Boolean).join(". ").slice(0, 3800)} style={project.style.prompt || project.style.look} aspect="landscape" onSet={(v, url, src) => set((x) => setView(x, v, "Wide view", url, src))} />
      <div className="px-4 pb-4 pt-3">
        <h3 className="text-xl font-extrabold">{e.name}</h3>
        <div className="mt-1 divide-y divide-border">
          <Field label="What it is" value={e.description} onChange={(v) => set((x) => void (x.description = v))} />
          <Field label="Layout" value={e.layout ?? ""} onChange={(v) => set((x) => void (x.layout = v))} />
          <Field label="Landmarks" value={e.landmarks ?? ""} onChange={(v) => set((x) => void (x.landmarks = v))} />
          <Field label="Time of day" value={e.timeOfDay ?? ""} onChange={(v) => set((x) => void (x.timeOfDay = v))} single />
          <Field label="Mood" value={e.mood} onChange={(v) => set((x) => void (x.mood = v))} single />
          <Field label="Light" value={e.lighting} onChange={(v) => set((x) => void (x.lighting = v))} single />
          <Field label="Picture prompt" value={e.prompt} onChange={(v) => set((x) => void (x.prompt = v))} />
        </div>
      </div>
    </article>
  );
}

function StyleCardView({ project, s }: { project: Project; s: StyleCard }) {
  const update = useProjects((x) => x.update);
  const set = (fn: (x: StyleCard) => void) => update(project.id, (d) => fn(d.style));
  const actions = useImageActions({ kind: "style", view: "Look", title: s.name || "Style", prompt: s.prompt || s.look, style: s.look, aspect: "landscape", imageUrl: s.imageUrl, refUrl: s.refUrl, onChange: (p) => set((x) => void Object.assign(x, p)) });
  const pic = s.imageUrl ?? s.refUrl;
  return (
    <article className="overflow-hidden rounded-[24px] bg-white shadow-sm">
      <div className="grid aspect-video place-items-center bg-brand-50 text-sm text-muted-foreground">
        {pic ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={pic} alt="Style" className="size-full object-cover" />
        ) : (
          "No style picture yet."
        )}
      </div>
      <div className="px-3 pt-3">
        <ImageActions actions={actions} hasImage={!!pic} onPromptChange={(v) => set((x) => void (x.prompt = v))} />
      </div>
      <div className="px-4 pb-4 pt-3">
        <h3 className="text-xl font-extrabold">{s.name || "Style"}</h3>
        <div className="mt-2 flex gap-1.5">
          {s.palette.map((c, i) => (
            <input key={i} type="color" value={c} aria-label={`Colour ${i + 1}`} onChange={(e) => set((x) => void (x.palette[i] = e.target.value))} className="size-9 cursor-pointer rounded-xl border border-border bg-white p-0.5" />
          ))}
        </div>
        <div className="mt-1 divide-y divide-border">
          <Field label="Look" value={s.look} onChange={(v) => set((x) => void (x.look = v))} />
          <Field label="Light" value={s.lighting} onChange={(v) => set((x) => void (x.lighting = v))} />
          <Field label="Lens" value={s.lens} onChange={(v) => set((x) => void (x.lens = v))} single />
          <Field label="References" value={s.references} onChange={(v) => set((x) => void (x.references = v))} />
          <Field label="Style prompt, used in every video prompt" value={s.prompt} onChange={(v) => set((x) => void (x.prompt = v))} />
        </div>
      </div>
    </article>
  );
}
