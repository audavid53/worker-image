"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { CircleNotch, Copy, MagicWand, Palette, Sparkle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/chip";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { saveVersion, useProjects } from "@/lib/store";
import { ACTION_MOTIONS, BLOCKOUT_KINDS, RIG_BODIES, type ActionMotion, type Character, type Project } from "@/lib/types";
import { rigFor } from "@/lib/rig";
import { useCredits } from "@/lib/use-credits";
import { cn } from "@/lib/utils";
import { usePendingModels } from "../timeline/add-subject";
import { BlockoutGlyph } from "../blockout-glyph";
import { IMAGE_3D_TABS, ImageActions, ImageView, PillTabs, useImageActions } from "../media-card";

const CharacterPreview = dynamic(() => import("@/components/three/character-preview"), { ssr: false, loading: () => <div className="size-full animate-pulse bg-brand-50" /> });

function scriptText(p: Project) {
  return p.script
    .map((b) => `## ${b.title}\n${b.scenes.flatMap((s) => s.blocks.map((x) => (x.kind === "dialogue" ? `${x.characterIds.join("+")} (${x.delivery}): ${x.text}` : x.text))).join("\n")}`)
    .join("\n\n")
    .slice(0, 38000);
}

/** Offline: fill the sheet fields from what the script already tells us. */
function offlineCast(p: Project): Pick<Project, "style" | "characters"> {
  const style = p.style.prompt
    ? p.style
    : { name: "Bright toy-box 3D", look: "Stylised 3D animation, rounded toy-like shapes, saturated colours.", palette: ["#7ab82b", "#3ba7f5", "#ff7a59", "#ffb020", "#f8fafc"], lighting: "Warm key, cool fill, soft shadows.", lens: "24mm wides, 35–50mm coverage.", references: "Feature-animation shorts.", prompt: "Stylised 3D animated short, soft rounded toy-like characters, saturated palette, soft global illumination, gentle depth of field." };
  return {
    style,
    characters: p.characters.map((c) => ({
      ...c,
      appearance: c.appearance || c.description,
      personality: c.personality || "Defined by their actions in the script.",
      want: c.want || "What they chase on screen.",
      need: c.need || "What they learn by the end.",
      flaw: c.flaw || "What gets in their way.",
      arc: c.arc || "How they change across the beats.",
      voice: c.voice || "Natural, expressive.",
      prompt: c.prompt || c.description,
    })),
  };
}

const sheetAspect = (p: Project) => (p.aspect === "9:16" || p.aspect === "4:5" ? "portrait" : "landscape") as "portrait" | "landscape";

export function CastPhase({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [styleOpen, setStyleOpen] = useState(false);
  const generated = !!project.style.prompt && project.characters.every((c) => c.want);

  const generate = async () => {
    setBusy(true);
    try {
      const r = await api<{ offline: boolean; data: Pick<Project, "style" | "characters"> | null }>("/api/ai/cast", {
        type: project.type,
        story: { logline: project.story.logline, premise: project.story.premise, tone: project.story.tone },
        characters: project.characters,
        scriptText: scriptText(project),
      });
      const data = r.data ?? offlineCast(project);
      await saveVersion(project.id, "Before designing the style and cast");
      update(project.id, (d) => {
        d.style = { ...data.style, imageUrl: d.style.imageUrl, refUrl: d.style.refUrl };
        d.characters = data.characters.map((c) => ({ ...c, imageUrl: d.characters.find((x) => x.id === c.id)?.imageUrl, refUrl: d.characters.find((x) => x.id === c.id)?.refUrl }));
      });
      toast(r.offline ? "Cast filled from the script (offline)." : "Style and cast designed.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not design the cast", "error");
    } finally {
      setBusy(false);
    }
  };

  const selected = project.characters.find((c) => c.id === open);
  const pal = project.style.palette.length ? project.style.palette : ["#b4e05a", "#7ab82b", "#3ba7f5"];

  return (
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-6">
      {!generated ? (
        <div className="mb-4 rounded-[26px] bg-brand-gradient p-5 text-white shadow-card">
          <p className="text-lg font-extrabold">Design the look and the cast</p>
          <p className="mt-1 text-sm text-white/90">Frontyr reads the approved script and writes a style guide plus a sheet for every character.</p>
          <Button variant="secondary" className="mt-4 w-full" onClick={generate} disabled={busy}>
            {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <MagicWand weight="fill" />} {busy ? "Designing…" : "Generate style & cast"}
          </Button>
        </div>
      ) : null}

      {/* Style card */}
      <button onClick={() => setStyleOpen(true)} className="block w-full overflow-hidden rounded-[26px] bg-white text-left shadow-sm transition active:scale-[0.99]">
        <div className="relative h-32" style={{ background: `linear-gradient(120deg, ${pal.join(", ")})` }}>
          {project.style.imageUrl || project.style.refUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={project.style.imageUrl ?? project.style.refUrl} alt="" className="size-full object-cover" />
          ) : null}
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-[#16210c]/85 px-3 py-1.5 text-[11px] font-extrabold text-white">
            <Palette weight="fill" className="size-4" /> Story style
          </span>
        </div>
        <div className="p-4">
          <p className="text-[16px] font-extrabold">{project.style.name || "Style not set yet"}</p>
          <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{project.style.look || "Generate the cast to get a style guide."}</p>
          <div className="mt-2 flex gap-1">
            {project.style.palette.map((c, i) => (
              <span key={`${c}${i}`} className="size-6 rounded-full ring-2 ring-white" style={{ background: c }} />
            ))}
          </div>
        </div>
      </button>

      {/* Cast carousel */}
      <p className="mb-2 mt-5 px-1 text-[12px] font-extrabold uppercase tracking-wider text-brand-700">Cast · {project.characters.length}</p>
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2">
        {project.characters.map((c) => (
          <CastCard key={c.id} c={c} onOpen={() => setOpen(c.id)} />
        ))}
      </div>

      {generated ? (
        <Button variant="soft" className="mt-4 w-full" onClick={generate} disabled={busy}>
          {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} Regenerate style & cast
        </Button>
      ) : null}

      {selected ? <CharacterSheet project={project} c={selected} onClose={() => setOpen(null)} /> : null}
      <StyleSheet project={project} open={styleOpen} onClose={() => setStyleOpen(false)} />
    </div>
  );
}

function CastCard({ c, onOpen }: { c: Character; onOpen: () => void }) {
  const [tab, setTab] = useState<"image" | "3d">(c.imageUrl || c.refUrl ? "image" : "3d");
  return (
    <div className="w-[74%] max-w-[300px] shrink-0 snap-center overflow-hidden rounded-[28px] bg-white shadow-card">
      <div className="relative h-56" style={{ background: `linear-gradient(160deg, ${c.color}33, ${c.color}99)` }}>
        <button onClick={onOpen} className="absolute inset-0 grid place-items-center" aria-label={`Open ${c.name}`}>
          {tab === "image" && (c.imageUrl || c.refUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.imageUrl ?? c.refUrl} alt={c.name} className="size-full object-cover" />
          ) : tab === "image" ? (
            <span className="rounded-2xl bg-white/80 px-3 py-2 text-xs font-bold text-muted-foreground">No image yet — open to generate</span>
          ) : (
            <BlockoutGlyph b={c.blockout} className="h-48" />
          )}
        </button>
        <PillTabs value={tab} onChange={setTab} options={IMAGE_3D_TABS} className="absolute left-3 top-3 scale-90 origin-top-left" />
      </div>
      <button onClick={onOpen} className="block w-full p-4 text-left">
        <p className="text-lg font-extrabold leading-tight">{c.name}</p>
        <p className="text-xs font-bold" style={{ color: c.color }}>
          {c.role} · {c.blockout.height.toFixed(2)} m
        </p>
        <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{c.description}</p>
        {c.want ? (
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11.5px]">
            <span className="rounded-2xl bg-muted p-2 text-muted-foreground">
              <b className="block text-[10px] uppercase tracking-wide">Want</b>
              <span className="line-clamp-2 text-foreground/80">{c.want}</span>
            </span>
            <span className="rounded-2xl bg-muted p-2 text-muted-foreground">
              <b className="block text-[10px] uppercase tracking-wide">Need</b>
              <span className="line-clamp-2 text-foreground/80">{c.need}</span>
            </span>
          </div>
        ) : null}
      </button>
    </div>
  );
}

function CopyBox({ label, text }: { label: string; text: string }) {
  return (
    <div className="rounded-2xl bg-[#16210c] p-3 text-[12.5px] leading-relaxed text-brand-100">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-widest text-brand-300">{label}</span>
        <button className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-200" onClick={() => navigator.clipboard.writeText(text).then(() => toast("Copied"))}>
          <Copy weight="fill" className="size-3" /> Copy
        </button>
      </div>
      <p className="font-mono">{text || "—"}</p>
    </div>
  );
}

function CharacterSheet({ project, c, onClose }: { project: Project; c: Character; onClose: () => void }) {
  const update = useProjects((s) => s.update);
  const [motion, setMotion] = useState<ActionMotion>("idle");
  const [tab, setTab] = useState<"image" | "3d">(c.imageUrl || c.refUrl ? "image" : "3d");
  const set = (fn: (x: Character) => void) => update(project.id, (d) => fn(d.characters.find((x) => x.id === c.id)!));
  const actions = useImageActions({
    kind: "character",
    title: c.name,
    prompt: c.prompt || c.appearance,
    style: project.style.prompt || project.style.look,
    aspect: sheetAspect(project),
    imageUrl: c.imageUrl,
    refUrl: c.refUrl,
    onChange: (p) => {
      set((x) => Object.assign(x, p));
      if (p.imageUrl) setTab("image");
    },
  });

  const field = (k: "description" | "appearance" | "personality" | "want" | "need" | "flaw" | "arc" | "voice", label: string, tint: string) => (
    <div className="rounded-[20px] p-3" style={{ background: `${tint}14` }}>
      <Label style={{ color: tint }}>{label}</Label>
      <Textarea rows={2} className="min-h-0 border-0 bg-transparent p-0 focus:ring-0" value={c[k]} onChange={(e) => set((x) => void (x[k] = e.target.value))} />
    </div>
  );

  return (
    <Sheet open onClose={onClose} title={<span style={{ color: c.color }}>{c.name}</span>} className="max-h-[94dvh]">
      <div className="space-y-4 pb-3">
        <div className="relative -mx-1 h-72 overflow-hidden rounded-[24px] bg-brand-50">
          {tab === "3d" ? (
            <>
              <CharacterPreview blockout={c.blockout} model={c.model} color={c.color} bodies={project.bodies ?? "blocks"} motion={motion} />
              <div className="no-scrollbar absolute inset-x-2 bottom-2 flex gap-1 overflow-x-auto">
                {ACTION_MOTIONS.map((m) => (
                  <Chip key={m} active={motion === m} color={c.color} onClick={() => setMotion(m)} className="bg-white/90 capitalize backdrop-blur">
                    {m}
                  </Chip>
                ))}
              </div>
            </>
          ) : (
            <ImageView imageUrl={c.imageUrl} refUrl={c.refUrl} onClearRef={() => set((x) => void (x.refUrl = undefined))} empty="Attach a reference or generate a character sheet." />
          )}
          <PillTabs value={tab} onChange={setTab} options={IMAGE_3D_TABS} className="absolute left-3 top-3" />
        </div>
        <ImageActions actions={actions} hasImage={!!(c.imageUrl || c.refUrl)} onPromptChange={(p) => set((x) => void (x.prompt = p))} />

        <div>
          <Label>Role</Label>
          <Input value={c.role} onChange={(e) => set((x) => void (x.role = e.target.value))} />
        </div>
        {field("description", "Description", "#64748b")}
        {field("appearance", "Appearance", "#f25ca2")}
        {field("personality", "Personality", "#8b6cf6")}
        <div className="grid grid-cols-2 gap-2">
          {field("want", "Want", "#ff7a59")}
          {field("need", "Need", "#3ba7f5")}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {field("flaw", "Flaw", "#ef4444")}
          {field("arc", "Arc", "#16b8a6")}
        </div>
        {field("voice", "Voice (acting direction for TTS)", "#ffb020")}
        <div>
          <Label>Visual prompt</Label>
          <Textarea rows={3} value={c.prompt} onChange={(e) => set((x) => void (x.prompt = e.target.value))} />
        </div>
        <CopyBox label="Used in every render prompt" text={`${c.name}: ${c.prompt}`} />

        <div className="space-y-2 rounded-[22px] bg-muted p-3">
          <p className="text-sm font-extrabold">Body</p>
          <BodiesToggle project={project} />
          <p className="text-xs text-muted-foreground">
            {(project.bodies ?? "blocks") === "blocks"
              ? "Blocks: jointed boxes, front red, sides green, back black, the top of the head in this character's colour. A video model reads which way everyone faces and swaps the boxes for the real cast."
              : "Rigged: the character's generated model, or a rigged library body, so generated motion (UniMate) works on them. Anything without one stays as blocks."}
          </p>
          {(project.bodies ?? "blocks") === "rigged" ? (
            <>
              <div className="grid grid-cols-5 gap-1.5">
                {RIG_BODIES.map((b) => {
                  const on = (rigFor(c.blockout) ?? "none") === b.id;
                  return (
                    <button key={b.id} onClick={() => set((x) => ((x.blockout.rig = b.id), b.id !== "none" && (x.blockout.kind = "humanoid")))} className={cn("rounded-[14px] py-2 text-[11.5px] font-extrabold transition", on ? "text-white shadow" : "bg-white")} style={on ? { background: c.color } : { color: c.color }}>
                      {b.label}
                    </button>
                  );
                })}
              </div>
              <TripoModel project={project} c={c} />
              <div className="flex items-center gap-3 text-xs font-semibold">
                <label className="flex items-center gap-2">
                  Main <input type="color" value={c.blockout.color} onChange={(e) => set((x) => void (x.blockout.color = e.target.value))} className="size-8 rounded-lg" />
                </label>
                <label className="flex items-center gap-2">
                  Accent <input type="color" value={c.blockout.accent} onChange={(e) => set((x) => void (x.blockout.accent = e.target.value))} className="size-8 rounded-lg" />
                </label>
              </div>
            </>
          ) : (
            <label className="flex items-center gap-2 text-xs font-semibold">
              Head top <input type="color" value={c.color} onChange={(e) => set((x) => void (x.color = e.target.value))} className="size-8 rounded-lg" />
            </label>
          )}
          <Segmented value={c.blockout.kind} onChange={(v) => set((x) => void (x.blockout.kind = v))} options={BLOCKOUT_KINDS.map((k) => ({ value: k, label: k }))} />
          <Segmented value={c.blockout.build} onChange={(v) => set((x) => void (x.blockout.build = v))} options={(["slim", "average", "stocky"] as const).map((k) => ({ value: k, label: k }))} />
          <label className="flex items-center gap-3 text-xs font-semibold">
            Height {c.blockout.height.toFixed(2)} m
            <input type="range" min={0.4} max={2.6} step={0.05} value={c.blockout.height} onChange={(e) => set((x) => void (x.blockout.height = Number(e.target.value)))} className="flex-1 accent-[var(--brand-500)]" />
          </label>
        </div>
      </div>
    </Sheet>
  );
}

/** Blocks (default) or rigged bodies, for the whole project. */
export function BodiesToggle({ project, className }: { project: Project; className?: string }) {
  const update = useProjects((s) => s.update);
  return (
    <Segmented
      className={className}
      value={project.bodies ?? "blocks"}
      onChange={(v) => update(project.id, (d) => void (d.bodies = v === "blocks" ? undefined : v))}
      options={[
        { value: "blocks", label: "Blocks" },
        { value: "rigged", label: "Rigged" },
      ]}
    />
  );
}

function StyleSheet({ project, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const update = useProjects((s) => s.update);
  const s = project.style;
  const set = (k: "name" | "look" | "lighting" | "lens" | "references" | "prompt", v: string) => update(project.id, (d) => void (d.style[k] = v));
  const actions = useImageActions({
    kind: "style",
    title: s.name || project.title,
    prompt: s.look || project.story.logline,
    style: s.prompt,
    aspect: sheetAspect(project),
    imageUrl: s.imageUrl,
    refUrl: s.refUrl,
    onChange: (p) => update(project.id, (d) => void Object.assign(d.style, p)),
  });
  return (
    <Sheet open={open} onClose={onClose} title="Story style">
      <div className="space-y-3 pb-3">
        <div className="h-52 overflow-hidden rounded-[22px]">
          <ImageView imageUrl={s.imageUrl} refUrl={s.refUrl} onClearRef={() => update(project.id, (d) => void (d.style.refUrl = undefined))} empty="Attach a mood reference or generate a style frame." />
        </div>
        <ImageActions actions={actions} hasImage={!!(s.imageUrl || s.refUrl)} />
        <div>
          <Label>Name</Label>
          <Input value={s.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        {(["look", "lighting", "lens", "references"] as const).map((k) => (
          <div key={k}>
            <Label>{k}</Label>
            <Textarea rows={2} value={s[k]} onChange={(e) => set(k, e.target.value)} />
          </div>
        ))}
        <div>
          <Label>Palette</Label>
          <div className="flex flex-wrap gap-2">
            {s.palette.map((c, i) => (
              <input key={i} type="color" value={c} onChange={(e) => update(project.id, (d) => void (d.style.palette[i] = e.target.value))} className="size-9 rounded-xl" />
            ))}
            <Button size="iconSm" variant="soft" onClick={() => update(project.id, (d) => void d.style.palette.push("#7ab82b"))} aria-label="Add colour">
              +
            </Button>
          </div>
        </div>
        <div>
          <Label>Style prompt</Label>
          <Textarea rows={4} value={s.prompt} onChange={(e) => set("prompt", e.target.value)} />
        </div>
        <CopyBox label="Prepended to every render prompt" text={s.prompt} />
      </div>
    </Sheet>
  );
}

/** Generate this character as a textured 3D model with Tripo (from its picture or its prompt), then rig it for motion. */
function TripoModel({ project, c }: { project: Project; c: Character }) {
  const update = useProjects((s) => s.update);
  const { tripo, prices } = useCredits();
  const [busy, setBusy] = useState(false);
  usePendingModels(project);
  const set = (fn: (x: Character) => void) => update(project.id, (d) => fn(d.characters.find((x) => x.id === c.id)!));
  const picture = [c.imageUrl, c.refUrl].find((u) => u?.startsWith("/media/"));
  const start = async (body: Record<string, unknown>, rig: boolean) => {
    setBusy(true);
    try {
      const r = await api<{ job: { id: string } }>("/api/model3d", body);
      set((x) => void (x.model = rig ? { ...x.model!, taskId: r.job.id, rigging: true } : { url: "", source: "tripo", taskId: r.job.id }));
      toast(rig ? "Rigging the model with Tripo…" : "Tripo is building the model. It appears here in a few minutes.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Tripo failed to start", "error");
    } finally {
      setBusy(false);
    }
  };
  const pending = !!c.model?.taskId;
  return (
    <div className="space-y-2 rounded-[18px] bg-white p-3">
      <p className="text-[12px] font-extrabold">Tripo 3D model {c.model?.url ? (c.model.rigged ? "· rigged" : "· ready") : ""}</p>
      {pending ? (
        <p className="flex items-center gap-2 text-[12px] font-semibold text-muted-foreground">
          <CircleNotch weight="bold" className="size-4 animate-spin" /> {c.model?.rigging ? "Rigging…" : "Building the model…"}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant="secondary" disabled={busy || !tripo} onClick={() => start({ prompt: c.prompt || c.appearance || c.name, imageUrl: picture }, false)}>
            <Sparkle weight="fill" /> {c.model?.url ? "Rebuild" : picture ? "From picture" : "From prompt"} · {prices?.model3d ?? 24}
          </Button>
          {c.model?.url && !c.model.rigged && c.model.jobId ? (
            <Button size="sm" variant="secondary" disabled={busy || !tripo} onClick={() => start({ rigFrom: c.model!.jobId }, true)}>
              Rig for motion · {prices?.rig3d ?? 12}
            </Button>
          ) : c.model?.url ? (
            <Button size="sm" variant="ghost" onClick={() => set((x) => void (x.model = undefined))}>
              Use the body instead
            </Button>
          ) : null}
        </div>
      )}
      {!tripo ? <p className="text-[11px] text-muted-foreground">Needs Google sign-in plus TRIPO_API_KEY and Supabase storage on the server.</p> : null}
    </div>
  );
}
