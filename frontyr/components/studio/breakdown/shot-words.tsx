"use client";
// One shot as nested words: its beats on a time line, each opening into its own lines, then the shot's
// own lines. Used in Story → Breakdown and in Direct, where a beat also shows how it holds up in the scene.
import { useState } from "react";
import { CaretDown, CheckCircle, Plus, Trash, WarningCircle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Textarea } from "@/components/ui/input";
import { ACT_FIELDS, addAct, checkAct, rememberPlan, syncShot } from "@/lib/acts";
import { setActTime } from "@/lib/scene/ops";
import { useProjects } from "@/lib/store";
import type { Act, DirectedBeat, Project } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BeatFields } from "./beat-fields";

type Edit = (fn: (d: Project, id: string) => void) => void;
const line = "scroll-mb-24 mt-0.5 min-h-0 resize-none rounded-none border-0 bg-transparent px-0 py-0.5 text-[15px] leading-snug [field-sizing:content] focus:ring-0";

/** `onTime` measures the scene again after a move; without it only the words change. */
export function ShotWords({ project, beat, at, onTime }: { project: Project; beat: DirectedBeat; at?: number; onTime?: Edit }) {
  const update = useProjects((s) => s.update);
  const [open, setOpen] = useState<string | null>(null);
  const [rest, setRest] = useState(!beat.acts?.length);
  const locked = beat.status === "approved";
  const patch = (fn: (b: DirectedBeat) => void) =>
    update(project.id, (d) => {
      const b = d.directed?.find((x) => x.id === beat.id);
      if (!b || b.status === "approved") return;
      rememberPlan(b);
      fn(b);
    });
  const time: Edit = onTime ?? ((fn) => update(project.id, (d) => fn(d, beat.id)));
  const acts = beat.acts ?? [];
  return (
    <div>
      <ol className="space-y-1.5">
        {acts.map((a, i) => (
          <BeatRow
            key={a.id}
            project={project}
            shot={beat}
            act={a}
            index={i}
            open={open === a.id}
            now={at !== undefined && at >= a.start && at < a.end}
            locked={locked}
            onOpen={() => setOpen(open === a.id ? null : a.id)}
            onWords={(fn) =>
              patch((b) => {
                const x = b.acts?.find((y) => y.id === a.id);
                if (!x) return;
                fn(x);
                syncShot(b);
              })
            }
            onTime={(s, e) => time((d, id) => setActTime(d, id, a.id, s, e))}
            onDelete={acts.length > 1 ? () => patch((b) => ((b.acts = b.acts!.filter((x) => x.id !== a.id)), syncShot(b))) : undefined}
          />
        ))}
      </ol>
      {locked ? null : (
        <Button
          size="sm"
          variant="ghost"
          className="mt-1"
          onClick={() => {
            let id = "";
            patch((b) => void (id = addAct(b, open ?? undefined)));
            setOpen(id);
          }}
        >
          <Plus weight="bold" /> {acts.length ? "Add a beat" : "Break it into beats"}
        </Button>
      )}
      <button onClick={() => setRest(!rest)} aria-expanded={rest} className="mt-2 flex w-full items-center gap-2 border-t border-border py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-extrabold">The whole shot</span>
          {rest ? null : (
            <span className="block truncate text-xs text-muted-foreground">
              {[beat.camera.size, beat.camera.height, beat.camera.move].filter(Boolean).join(" · ")}
            </span>
          )}
        </span>
        <CaretDown weight="bold" className={cn("size-4 shrink-0 text-muted-foreground transition", rest && "rotate-180")} />
      </button>
      {rest ? <BeatFields project={project} beat={beat} /> : null}
    </div>
  );
}

function BeatRow({ project, shot, act: a, index, open, now, locked, onOpen, onWords, onTime, onDelete }: { project: Project; shot: DirectedBeat; act: Act; index: number; open: boolean; now: boolean; locked: boolean; onOpen: () => void; onWords: (fn: (a: Act) => void) => void; onTime: (start: number, end: number) => void; onDelete?: () => void }) {
  const who = project.characters.find((c) => c.id === a.who);
  const color = who?.color ?? "#5f6f52";
  const check = shot.checks?.[a.id];
  // Before a scene exists the words are checked on their own; afterwards the scene's own check stands, with the words' as they change.
  const fix = [...new Set([...checkAct(shot, a), ...(check?.fix ?? [])])];
  const good = check?.good ?? [];
  const pct = (n: number) => `${(n / shot.seconds) * 100}%`;
  return (
    <li className={cn("rounded-2xl bg-muted/60 px-3", now && "ring-2 ring-brand-400")}>
      <button onClick={onOpen} aria-expanded={open} className="flex w-full items-start gap-2.5 py-2.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-xs font-bold">
            <span style={{ color }}>{who?.name ?? (a.who || "Nobody yet")}</span>
            <span className="tabular-nums text-muted-foreground">
              {a.start.toFixed(1)} to {a.end.toFixed(1)} s
            </span>
          </span>
          <span className={cn("mt-0.5 block text-[15px] font-semibold leading-snug", !open && "line-clamp-2", !a.action && "text-muted-foreground")}>{a.action || `Beat ${index + 1}: say what happens`}</span>
          <span className="relative mt-1.5 block h-1.5 rounded-full bg-black/10">
            <span className="absolute inset-y-0 min-w-1.5 rounded-full" style={{ left: pct(a.start), width: pct(a.end - a.start), background: color }} />
          </span>
        </span>
        {fix.length ? <WarningCircle weight="fill" className="mt-0.5 size-5 shrink-0 text-amber-600" aria-label={`${fix.length} to improve`} /> : check ? <CheckCircle weight="fill" className="mt-0.5 size-5 shrink-0 text-brand-600" aria-label="Follows the animation standard" /> : null}
        <CaretDown weight="bold" className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition", open && "rotate-180")} />
      </button>
      {open ? (
        <fieldset disabled={locked} className="pb-3 disabled:opacity-60">
          {fix.length || good.length ? (
            <div className={cn("mb-2 rounded-xl px-3 py-2 text-sm", fix.length ? "bg-amber-50 text-amber-950" : "bg-brand-50 text-brand-900")}>
              <ul className="space-y-1">
                {fix.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              {good.length ? <p className={cn("text-[13px]", fix.length && "mt-1 opacity-75")}>Good: {good.map((g, i) => (i ? g.toLowerCase() : g)).join(", ")}</p> : null}
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-4">
            <Seconds label="Starts" value={a.start} max={Math.max(0.1, shot.seconds - 0.1)} onChange={(v) => onTime(v, Math.max(a.end, v + 0.1))} />
            <Seconds label="Ends" value={a.end} max={shot.seconds} onChange={(v) => onTime(Math.min(a.start, Math.max(0, v - 0.1)), v)} />
          </div>
          <div className="divide-y divide-border">
            {ACT_FIELDS.map((f) => (
              <div key={f.key} className="py-2">
                <label htmlFor={`${shot.id}-${a.id}-${f.key}`} className="text-xs font-semibold text-muted-foreground">
                  {f.label}
                </label>
                <Textarea id={`${shot.id}-${a.id}-${f.key}`} rows={1} className={line} value={a[f.key]} placeholder={f.hint} onChange={(e) => onWords((x) => void (x[f.key] = e.target.value))} />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs font-semibold text-muted-foreground">Who does it</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {project.characters.map((c) => (
              <Chip key={c.id} active={a.who === c.id} color={c.color} onClick={() => onWords((x) => void (x.who = c.id))}>
                {c.name}
              </Chip>
            ))}
            {!who && a.who ? <Chip active>{a.who}</Chip> : null}
            {onDelete ? (
              <Button size="sm" variant="danger" className="ml-auto" onClick={onDelete}>
                <Trash weight="fill" /> Delete
              </Button>
            ) : null}
          </div>
        </fieldset>
      ) : null}
    </li>
  );
}

function Seconds({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="flex justify-between text-[13px] font-semibold">
        {label}
        <span className="tabular-nums text-muted-foreground">{value.toFixed(2)} s</span>
      </span>
      <input type="range" min={0} max={max} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 h-7 w-full accent-[var(--brand-500)]" />
    </label>
  );
}
