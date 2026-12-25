"use client";
// Story: the script, and the director's breakdown of it, side by side.
import { useState } from "react";
import { CaretDown, CircleNotch, Lock, Sparkle, Trash } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { beatSpans, filmLength, mergeBreakdown, missingFields, scriptKey } from "@/lib/directed";
import { saveVersion, useProjects } from "@/lib/store";
import type { DirectedBeat, Project } from "@/lib/types";
import { cn, formatTime } from "@/lib/utils";
import { ShotWords } from "../breakdown/shot-words";
import { ScriptPhase } from "./script-phase";

export type StoryTab = "script" | "breakdown";

/** Script beats with no breakdown, or whose words changed since theirs was written. */
export function toBreakDown(p: Project): string[] {
  return p.script.filter((s) => p.directedFrom?.[s.id] !== scriptKey(s) || !p.directed?.some((b) => b.scriptBeatId === s.id)).map((s) => s.id);
}

/** Ask for the breakdown of some script beats. Approved beats are never replaced. */
export async function breakDown(project: Project, ids: string[]) {
  const r = await api<{ offline: boolean; data: DirectedBeat[] }>("/api/ai/breakdown", { script: project.script, characters: project.characters, environments: project.environments, type: project.type, title: project.title, goal: project.goal, aspect: project.aspect, tone: project.story.tone.slice(0, 1000), ids });
  const locked = new Set(project.directed?.filter((b) => b.status === "approved").map((b) => b.scriptBeatId));
  await saveVersion(project.id, "Before the director's breakdown");
  useProjects.getState().update(project.id, (d) => {
    d.directed = mergeBreakdown(d.script, d.directed ?? [], r.data, ids);
    d.directedFrom = { ...d.directedFrom, ...Object.fromEntries(project.script.filter((s) => ids.includes(s.id)).map((s) => [s.id, scriptKey(s)])) };
  });
  const kept = ids.filter((id) => locked.has(id)).length;
  toast(`${r.offline ? "Breakdown drafted from the script (no AI key set)." : "Breakdown written."}${kept ? ` ${kept} kept as approved.` : ""}`, "success");
}

export function StoryPhase({ project, tab, onTab, busy }: { project: Project; tab: StoryTab; onTab: (t: StoryTab) => void; busy: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Segmented
        value={tab}
        onChange={onTab}
        className="mx-4 mb-3 shrink-0"
        options={[
          { value: "script", label: "Script" },
          { value: "breakdown", label: "Breakdown" },
        ]}
      />
      {tab === "script" ? <ScriptPhase project={project} /> : <Breakdown project={project} busy={busy} />}
    </div>
  );
}

function Breakdown({ project, busy }: { project: Project; busy: boolean }) {
  const update = useProjects((s) => s.update);
  const [open, setOpen] = useState<string | null>(null);
  const [redoing, setRedoing] = useState<string | null>(null);
  const spans = beatSpans(project);
  const todo = new Set(toBreakDown(project));

  if (!spans.length)
    return (
      <div className="flex-1 px-5 pt-2">
        <p className="text-[17px] font-bold leading-snug">{busy ? "Working out every shot…" : "The breakdown says exactly what each shot shows."}</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Each shot holds its beats, one action at a time, checked against animation practice. You can change any line, and guesses are marked.</p>
      </div>
    );

  const redo = async (id: string) => {
    setRedoing(id);
    try {
      await breakDown(project, [id]);
    } catch (e) {
      toast(e instanceof Error ? e.message : "The breakdown failed", "error");
    } finally {
      setRedoing(null);
    }
  };

  return (
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-6">
      <p className="px-1 pb-1 text-sm text-muted-foreground">
        {spans.length} {spans.length === 1 ? "shot" : "shots"}, {spans.reduce((n, s) => n + (s.beat.acts?.length ?? 0), 0) || "no"} beats, {formatTime(filmLength(project), false)}
      </p>
      {project.script.map((s) => {
        const mine = spans.filter((x) => x.beat.scriptBeatId === s.id);
        return (
          <section key={s.id} className="mt-3">
            <div className="flex min-h-9 items-center gap-2 px-1">
              <h3 className="min-w-0 flex-1 truncate text-[15px] font-extrabold">{s.title}</h3>
              {mine.length ? (
                <Button size="sm" variant={todo.has(s.id) ? "soft" : "ghost"} disabled={busy || !!redoing || mine.some((m) => m.beat.status === "approved")} onClick={() => redo(s.id)}>
                  {redoing === s.id ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} {todo.has(s.id) ? "Script changed, redo" : "Redo"}
                </Button>
              ) : null}
            </div>
            <ol className="mt-1 divide-y divide-border rounded-[20px] bg-white px-3 shadow-sm">
              {mine.map(({ beat: b, index, start }) => {
                const isOpen = open === b.id;
                const missing = missingFields(b).length;
                return (
                  <li key={b.id}>
                    <button onClick={() => setOpen(isOpen ? null : b.id)} aria-expanded={isOpen} className="flex w-full gap-3 py-3 text-left">
                      <span className="w-6 shrink-0 pt-px text-sm font-extrabold text-brand-700">{index + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-[15px] font-semibold leading-snug", !isOpen && "line-clamp-2")}>{b.action}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {formatTime(start, false)} · {b.seconds.toFixed(1)} s · {b.camera.size}, {b.camera.move.toLowerCase()}
                        </span>
                        <span className={cn("mt-0.5 block text-xs font-semibold", missing ? "text-amber-800" : "text-muted-foreground")}>{missing ? `${missing} not filled in` : b.assumed.length ? `${b.assumed.length} assumed` : "All confirmed"}</span>
                      </span>
                      {b.status === "approved" ? <Lock weight="fill" className="mt-0.5 size-4 shrink-0 text-brand-700" aria-label="Approved" /> : null}
                      <CaretDown weight="bold" className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition", isOpen && "rotate-180")} />
                    </button>
                    {isOpen ? (
                      <div className="pb-4">
                        <ShotWords project={project} beat={b} />
                        {b.status === "approved" ? null : (
                          <div className="mt-4 flex gap-2">
                            {b.assumed.length ? (
                              <Button size="sm" variant="soft" onClick={() => update(project.id, (d) => void (d.directed!.find((x) => x.id === b.id)!.assumed = []))}>
                                The guesses are right
                              </Button>
                            ) : null}
                            <Button size="sm" variant="danger" onClick={() => update(project.id, (d) => void (d.directed = d.directed!.filter((x) => x.id !== b.id)))}>
                              <Trash weight="fill" /> Delete shot
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })}
              {!mine.length ? <li className="py-3 text-sm text-muted-foreground">Not broken down yet.</li> : null}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
