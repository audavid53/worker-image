"use client";
// Mini timelines inside a clip, for the Path tools of characters, props and the free camera.
//  - A key lane: keys (diamonds) split the clip into sections; tap a section to pick it, "+ Key"
//    adds a key at the playhead, drag a key to move it, double-tap a key to remove it.
//  - The spacing lane draws each section's velocity curve (its spacing preset at its pace; hatched = hold).
import { useRef, useState } from "react";
import { Plus, Trash } from "@phosphor-icons/react";
import { useEditor } from "@/lib/editor-store";
import { describePacing, EASE_IDS, EASES, ensureTiming, mergeTiming, moveKey, sectionBounds, sectionEases, sectionIndex, splitTiming, tidyTiming, type EaseId } from "@/lib/keys";
import type { SpeedTiming } from "@/lib/types";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";

export interface KeyLaneProps {
  title: string;
  keys: number[];
  /** Clip range on the film clock, so the playhead and scrubbing line up with the main timeline. */
  start: number;
  end: number;
  selected: number;
  onSelect: (i: number) => void;
  onAddKey: (u: number) => void;
  onRemoveKey: (i: number) => void;
  onMoveKey: (keys: number[]) => void;
  /** Section body: a label strip, or the speed graph. */
  section: (i: number, on: boolean) => React.ReactNode;
  color: string;
  height?: number;
}

export function KeyLane({ title, keys, start, end, selected, onSelect, onAddKey, onRemoveKey, onMoveKey, section, color, height = 38 }: KeyLaneProps) {
  const t = useEditor((s) => s.t);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ i: number; moved: boolean } | null>(null);
  const dur = Math.max(0.01, end - start);
  const u = Math.min(1, Math.max(0, (t - start) / dur));
  const at = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };
  const n = keys.length + 1;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">{title}</p>
        <div className="flex gap-1">
          {keys.length ? (
            <button onClick={() => onRemoveKey(Math.max(0, selected - 1))} disabled={selected === 0} className="flex h-7 items-center gap-1 rounded-full bg-red-50 px-2.5 text-[11px] font-extrabold text-red-500 disabled:opacity-30">
              <Trash weight="bold" className="size-3" /> Key
            </button>
          ) : null}
          <button onClick={() => onAddKey(u)} className="flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-extrabold text-white" style={{ background: color }}>
            <Plus weight="bold" className="size-3" /> Key at playhead
          </button>
        </div>
      </div>
      <div
        ref={box}
        className="relative w-full touch-none overflow-hidden rounded-[12px] bg-black/[0.04]"
        style={{ height }}
        onPointerDown={(e) => {
          const st = useEditor.getState();
          st.setPlaying(false);
          st.setT(start + at(e.clientX) * dur);
        }}
      >
        {Array.from({ length: n }, (_, i) => {
          const [a, b] = sectionBounds(keys, i);
          const on = i === selected;
          return (
            <button
              key={i}
              onClick={() => onSelect(i)}
              className={cn("absolute inset-y-0 overflow-hidden border-r border-white/70 text-left transition", on ? "ring-2 ring-inset" : "")}
              style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%`, ["--tw-ring-color" as string]: color }}
            >
              {section(i, on)}
            </button>
          );
        })}
        {keys.map((k, i) => (
          <span
            key={i}
            role="slider"
            aria-label={`Key ${i + 1}`}
            aria-valuenow={Math.round(k * 100)}
            className="absolute top-1/2 z-10 size-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-ew-resize rounded-[3px] border-2 border-white shadow"
            style={{ left: `${k * 100}%`, background: color }}
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              drag.current = { i, moved: false };
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              drag.current.moved = true;
              onMoveKey(moveKey(keys, drag.current.i, at(e.clientX)));
            }}
            onPointerUp={() => (drag.current = null)}
            onDoubleClick={(e) => (e.stopPropagation(), onRemoveKey(i))}
          />
        ))}
        <span className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-[#16210c]" style={{ left: `${u * 100}%` }} />
      </div>
    </div>
  );
}

/**
 * One section of the spacing graph: its velocity curve (how fast it moves through the section),
 * scaled by its pace. A hold is hatched.
 */
export function SpeedCurve({ ease, pace, color, on }: { ease: EaseId; pace: number; color: string; on: boolean }) {
  const f = EASES[ease].f;
  const N = 24;
  const v = Array.from({ length: N + 1 }, (_, i) => {
    const a = Math.max(0, i / N - 0.02);
    const b = Math.min(1, i / N + 0.02);
    return Math.max(0, ((f(b) - f(a)) / (b - a)) * pace);
  });
  const top = 4;
  const d = v.map((y, i) => `${i === 0 ? "M" : "L"}${(i / N) * 100},${100 - Math.min(100, (y / top) * 100)}`).join(" ");
  return (
    <span className="absolute inset-0">
      {pace === 0 ? (
        <span className="absolute inset-0" style={{ background: "repeating-linear-gradient(45deg,#cbd5e1 0 4px,transparent 4px 8px)" }} />
      ) : (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <path d={`${d} L100,100 L0,100 Z`} fill={on ? color : `${color}66`} />
          <path d={d} fill="none" stroke={on ? "#16210c" : color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <span className={cn("absolute left-1 top-0.5 rounded bg-white/80 px-1 text-[9.5px] font-extrabold", on ? "text-[#16210c]" : "text-foreground/60")}>{pace === 0 ? "Hold" : EASES[ease].label}</span>
    </span>
  );
}

export const SPEED_STEPS = [0, 0.5, 1, 1.5, 2, 3];

/**
 * The path's spacing timeline. Keys split the path's time into sections; each section has a
 * spacing preset (ease in, snap, overshoot…, described for the prompt) and a relative pace.
 */
export function PacingLane({ timing, start, end, color, onChange, title = "Path · spacing" }: { timing?: SpeedTiming; start: number; end: number; color: string; onChange: (t: SpeedTiming | undefined) => void; title?: string }) {
  const [sel, setSel] = useState(0);
  const cur = ensureTiming(timing);
  const eases = sectionEases(cur);
  const si = Math.min(sel, cur.speeds.length - 1);
  const set = (fn: (t: SpeedTiming) => void) => {
    const next = ensureTiming(timing);
    fn(next);
    onChange(tidyTiming(next));
  };
  const e = eases[si];
  const pace = cur.speeds[si] ?? 1;
  return (
    <div className="space-y-2">
      <KeyLane
        title={title}
        keys={cur.keys}
        start={start}
        end={end}
        selected={si}
        color={color}
        height={52}
        onSelect={setSel}
        onAddKey={(u) => {
          const r = splitTiming(timing, u);
          if (r) (onChange(r), setSel(sectionIndex(r.keys, u)));
        }}
        onRemoveKey={(i) => (onChange(mergeTiming(cur, i)), setSel(Math.max(0, i)))}
        onMoveKey={(k) => set((t) => void (t.keys = k))}
        section={(i, on) => <SpeedCurve ease={eases[i]} pace={cur.speeds[i] ?? 1} color={color} on={on} />}
      />
      <div className="flex flex-wrap gap-1.5">
        {EASE_IDS.map((id) => (
          <button key={id} onClick={() => set((t) => void ((t.eases = sectionEases(t).map((x, j) => (j === si ? id : x))), pace === 0 && (t.speeds[si] = 1)))} className={cn("flex h-9 items-center gap-1.5 rounded-full pl-1.5 pr-2.5 text-[11px] font-extrabold", e === id && pace > 0 ? "text-white shadow-sm" : "bg-black/[0.04] text-foreground/75")} style={e === id && pace > 0 ? { background: color } : undefined}>
            <CurveIcon ease={id} on={e === id && pace > 0} />
            {EASES[id].label}
          </button>
        ))}
      </div>
      <p className="rounded-[12px] bg-black/[0.03] px-2.5 py-2 text-[11.5px] leading-snug text-muted-foreground">
        <b className="text-foreground">{pace === 0 ? "Hold" : EASES[e].label}.</b> {pace === 0 ? "Stays on its spot for this section." : EASES[e].hint} <span className="italic">Prompt: “{describePacing(cur)}”.</span>
      </p>
      <div className="flex items-center gap-1.5">
        <span className="w-12 text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">Pace</span>
        {SPEED_STEPS.map((v) => (
          <Chip key={v} className="h-8 px-2.5" active={pace === v} color={color} onClick={() => set((t) => void (t.speeds = t.speeds.map((x, j) => (j === si ? v : x))))}>
            {v === 0 ? "Hold" : `${v}×`}
          </Chip>
        ))}
      </div>
      {!cur.keys.length ? <p className="text-[11px] text-muted-foreground">Add a key to give part of the path its own spacing: ease into a walk, hold, then snap to the next mark.</p> : null}
    </div>
  );
}

/** The position curve of a preset (distance over time), as a small chip icon. */
function CurveIcon({ ease, on }: { ease: EaseId; on: boolean }) {
  const f = EASES[ease].f;
  const d = Array.from({ length: 17 }, (_, i) => `${i ? "L" : "M"}${2 + (i / 16) * 16},${17 - f(i / 16) * 14}`).join(" ");
  return (
    <svg viewBox="0 0 20 20" className={cn("size-6 rounded-full p-0.5", on ? "bg-white/25" : "bg-white")}>
      <path d={d} fill="none" stroke={on ? "#fff" : "#16210c"} strokeWidth={2} strokeLinecap="round" />
    </svg>
  );
}
