"use client";
// "Add character" / "Add object" for the Direct editor: pick from the cast or the set, the rigged
// body library or the prop library, sketch a block-out from a few words, or generate a model with Tripo.
import { useEffect, useState } from "react";
import { Cube, Cylinder, MagicWand, PersonSimple, Sparkle, UsersThree } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useEditor } from "@/lib/editor-store";
import { animateObject, BODY_LIBRARY, blockoutFromWords, libraryBlockout, newCharacter, newObject, placeInBeat, PROP_LIBRARY, propFromWords } from "@/lib/library";
import { beatAt, environmentForBeat } from "@/lib/scene-state";
import { useProjects } from "@/lib/store";
import { useCredits } from "@/lib/use-credits";
import type { Project } from "@/lib/types";
import { cn } from "@/lib/utils";

type Source = "have" | "library" | "blockout" | "tripo";

export function AddSubject({ project, kind, onAdded }: { project: Project; kind: "character" | "object"; onAdded: (id: string) => void }) {
  const update = useProjects((s) => s.update);
  const t = useEditor((s) => s.t);
  const { tripo, prices } = useCredits();
  const [source, setSource] = useState<Source>("have");
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const beat = beatAt(project, t);
  const env = environmentForBeat(project, beat);
  const isChar = kind === "character";
  const color = isChar ? "#8b6cf6" : "#ffb020";

  const add = (fn: (d: Project) => string | null) => {
    let id: string | null = null;
    update(project.id, (d) => void (id = fn(d)));
    if (id) onAdded(id);
  };
  const mark = (d: Project, id: string, x: number, z: number) => {
    const b = d.timeline.beats.find((x2) => x2.id === beat?.id);
    if (b && !b.marks[id]) b.marks[id] = { x, z, facing: 0 };
  };

  const fromTripo = async () => {
    if (words.trim().length < 3) return toast("Describe the model in a few words.");
    setBusy(true);
    try {
      const r = await api<{ job: { id: string } }>("/api/model3d", { prompt: words.trim() });
      add((d) => {
        if (isChar) {
          const c = newCharacter(d, { name: words.trim().split(/\s+/).slice(-1)[0].replace(/^\w/, (x) => x.toUpperCase()), description: words.trim(), blockout: blockoutFromWords(words).blockout, model: { url: "", source: "tripo", taskId: r.job.id } });
          placeInBeat(d, c.id, t);
          return c.id;
        }
        const o = newObject(d, t, { ...propFromWords(words), model: { url: "", source: "tripo", taskId: r.job.id } });
        if (o) mark(d, o.id, o.position[0], o.position[2]);
        return o?.id ?? null;
      });
      toast("Tripo is building the model. It replaces the block-out when it's ready (a few minutes).", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not start Tripo", "error");
    } finally {
      setBusy(false);
    }
  };

  const inBeat = new Set(Object.keys(beat?.marks ?? {}));
  const cast = project.characters.filter((c) => !inBeat.has(c.id));
  const setObjects = env?.objects.filter((o) => !inBeat.has(o.id)) ?? [];

  return (
    <div className="space-y-3">
      <Segmented
        value={source}
        onChange={setSource}
        options={[
          { value: "have", label: isChar ? "Cast" : "In set" },
          { value: "library", label: "Library" },
          { value: "blockout", label: "Block-out" },
          { value: "tripo", label: "Tripo" },
        ]}
      />
      {source === "have" ? (
        <div className="grid grid-cols-2 gap-2">
          {(isChar ? cast : setObjects).map((s) => (
            <button
              key={s.id}
              onClick={() =>
                add((d) => {
                  if (isChar) placeInBeat(d, s.id, t);
                  else {
                    const o = d.environments.flatMap((e) => e.objects).find((x) => x.id === s.id)!;
                    animateObject(d, o);
                    mark(d, o.id, o.position[0], o.position[2]);
                  }
                  return s.id;
                })
              }
              className="flex items-center gap-2 rounded-[18px] p-3 text-left text-sm font-extrabold text-white active:scale-95"
              style={{ background: "color" in s ? s.color : color }}
            >
              {isChar ? <UsersThree weight="fill" className="size-5" /> : <Cube weight="fill" className="size-5" />}
              <span className="truncate">{s.name}</span>
            </button>
          ))}
          {!(isChar ? cast : setObjects).length ? <p className="col-span-2 text-[12px] text-muted-foreground">{isChar ? "Everyone in the cast is already in this beat." : "Every object in this set is already in the beat."}</p> : null}
        </div>
      ) : null}
      {source === "library" ? (
        isChar ? (
          <div className="grid grid-cols-2 gap-2">
            {BODY_LIBRARY.map((b) => (
              <button
                key={b.body}
                onClick={() =>
                  add((d) => {
                    const n = d.characters.length;
                    const c = newCharacter(d, { name: `${b.label} ${n + 1}`, description: `${b.label.toLowerCase()} build person`, blockout: libraryBlockout(b.body, n) });
                    placeInBeat(d, c.id, t);
                    return c.id;
                  })
                }
                className="flex items-center gap-2 rounded-[18px] bg-muted p-3 text-left text-sm font-extrabold text-foreground/80 active:scale-95"
              >
                <PersonSimple weight="fill" className="size-6" />
                <span>
                  {b.label}
                  <span className="block text-[10.5px] font-semibold opacity-70">Rigged body · {b.height} m</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {PROP_LIBRARY.map((p) => (
              <button
                key={p.name}
                onClick={() =>
                  add((d) => {
                    const o = newObject(d, t, p);
                    if (o) mark(d, o.id, o.position[0], o.position[2]);
                    return o?.id ?? null;
                  })
                }
                className="flex flex-col items-center gap-1 rounded-[18px] py-3 text-[11.5px] font-extrabold active:scale-95"
                style={{ background: `${p.color}22`, color: p.color }}
              >
                {p.shape === "cylinder" ? <Cylinder weight="fill" className="size-6" /> : <Cube weight="fill" className="size-6" />}
                {p.name}
              </button>
            ))}
          </div>
        )
      ) : null}
      {source === "blockout" || source === "tripo" ? (
        <div className="space-y-2">
          <Input value={words} onChange={(e) => setWords(e.target.value)} placeholder={isChar ? "e.g. a tall delivery robot" : "e.g. a round wooden table"} />
          {source === "blockout" ? (
            <Button
              variant="primary"
              className="w-full"
              disabled={words.trim().length < 2}
              onClick={() =>
                add((d) => {
                  if (isChar) {
                    const b = blockoutFromWords(words);
                    const c = newCharacter(d, { name: words.trim().replace(/^(an?|the)\s+/i, "").split(/\s+/).slice(-1)[0].replace(/^\w/, (x) => x.toUpperCase()), description: words.trim(), blockout: b.blockout });
                    placeInBeat(d, c.id, t);
                    return c.id;
                  }
                  const o = newObject(d, t, propFromWords(words));
                  if (o) mark(d, o.id, o.position[0], o.position[2]);
                  return o?.id ?? null;
                })
              }
            >
              <MagicWand weight="fill" /> Make the block-out · free
            </Button>
          ) : (
            <>
              <Button variant="primary" className="w-full" disabled={busy || !tripo} onClick={fromTripo}>
                <Sparkle weight="fill" className={cn(busy && "animate-spin")} /> Generate 3D model · {prices?.model3d ?? 24} credits
              </Button>
              <p className="text-[11px] text-muted-foreground">{tripo ? "A textured model from Tripo. A block-out stands in until it is ready; you can rig it afterwards for motion." : "Needs Google sign-in plus TRIPO_API_KEY and Supabase storage on the server."}</p>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Poll Tripo jobs for characters and objects still waiting for their model. */
export function usePendingModels(project: Project) {
  const update = useProjects((s) => s.update);
  const pending = [...project.characters.map((c) => ({ id: c.id, model: c.model })), ...project.environments.flatMap((e) => e.objects.map((o) => ({ id: o.id, model: o.model })))].filter((x) => !!x.model?.taskId);
  const key = pending.map((p) => p.model!.taskId).join(",");
  useEffect(() => {
    if (!key) return;
    const iv = setInterval(async () => {
      for (const p of pending) {
        try {
          const r = await api<{ job: { status: string; url: string | null; error?: string } }>(`/api/gen/${p.model!.taskId}`);
          if (r.job.status === "running") continue;
          update(project.id, (d) => {
            const target = d.characters.find((c) => c.id === p.id) ?? d.environments.flatMap((e) => e.objects).find((o) => o.id === p.id);
            if (!target?.model) return;
            const m = target.model;
            if (r.job.status === "succeeded" && r.job.url) target.model = m.rigging ? { url: r.job.url, source: "tripo", rigged: true, jobId: m.jobId } : { url: r.job.url, source: "tripo", jobId: m.taskId };
            else target.model = m.rigging ? { ...m, taskId: undefined, rigging: false } : undefined;
          }, { track: false });
          if (r.job.status === "succeeded") toast("A Tripo model is ready.", "success");
          else toast(`Tripo failed: ${r.job.error ?? "no model"}. Credits refunded.`, "error");
        } catch {
          /* keep polling */
        }
      }
    }, 8000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
