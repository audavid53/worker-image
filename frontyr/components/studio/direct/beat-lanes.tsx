"use client";
// What the beat's scene really does, read from playing it. A clip that differs from the plan says so.
import { useRef } from "react";
import { WarningCircle } from "@phosphor-icons/react";
import { useEditor } from "@/lib/editor-store";
import type { MeasuredClip, Project } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface Lane {
  id: string;
  label: string;
  color?: string;
  clips: MeasuredClip[];
}

export function BeatLanes({ project, lanes, start, seconds, selected, onSelect, empty, children }: { project: Project; lanes: Lane[]; start: number; seconds: number; selected?: string; onSelect: (c: MeasuredClip) => void; children?: React.ReactNode; empty: string }) {
  const t = useEditor((s) => s.t);
  const box = useRef<HTMLDivElement>(null);
  const local = Math.min(seconds, Math.max(0, t - start));
  const seek = (x: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r?.width) return;
    const ed = useEditor.getState();
    ed.setPlaying(false);
    ed.setT(start + Math.min(0.9999, Math.max(0, (x - r.left) / r.width)) * seconds);
  };
  const ticks = Array.from({ length: Math.floor(seconds) + 1 }, (_, i) => i);
  return (
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-3">
      <div className="flex">
        <div className="w-[68px] shrink-0" />
        <div
          ref={box}
          role="slider"
          tabIndex={0}
          aria-label="Playhead"
          aria-valuemin={0}
          aria-valuemax={seconds}
          aria-valuenow={Number(local.toFixed(1))}
          className="relative h-7 flex-1 cursor-pointer touch-none"
          onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), seek(e.clientX))}
          onPointerMove={(e) => e.buttons && seek(e.clientX)}
          onKeyDown={(e) => {
            const d = e.key === "ArrowRight" ? 0.1 : e.key === "ArrowLeft" ? -0.1 : 0;
            if (d) useEditor.getState().setT(Math.min(start + seconds - 0.001, Math.max(start, t + d)));
          }}
        >
          {ticks.map((s) => (
            <span key={s} className="absolute bottom-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground" style={{ left: `${(s / seconds) * 100}%` }}>
              {s}
            </span>
          ))}
          <span className="pointer-events-none absolute bottom-0 z-10 h-4 w-0.5 -translate-x-1/2 bg-[#16210c]" style={{ left: `${(local / seconds) * 100}%` }} />
        </div>
      </div>
      {lanes.length ? (
        lanes.map((l) => (
          <div key={l.id} className="flex items-stretch border-t border-border/70 py-1">
            <span className="flex w-[68px] shrink-0 items-center pr-2 text-[11.5px] font-bold leading-tight" style={{ color: l.color }}>
              <span className="line-clamp-2">{l.label}</span>
            </span>
            <div className="relative min-h-9 flex-1">
              {l.clips.map((c) => {
                const color = c.who ? project.characters.find((x) => x.id === c.who)?.color : l.color;
                const left = Math.min(98, (c.start / seconds) * 100);
                return (
                  <button
                    key={c.id}
                    onClick={() => onSelect(c)}
                    aria-pressed={selected === c.id}
                    title={c.note ?? c.label}
                    className={cn("absolute inset-y-0 flex min-w-2 items-center gap-1 overflow-hidden rounded-[10px] px-2 text-left text-[12px] font-semibold text-foreground", selected === c.id && "ring-2 ring-[#16210c]", !c.matchesPlan && "ring-2 ring-amber-500")}
                    style={{ left: `${left}%`, width: `calc(${Math.max(2, ((c.end - c.start) / seconds) * 100)}% - 2px)`, background: `color-mix(in srgb, ${color ?? "#7ab82b"} 26%, white)` }}
                  >
                    {c.matchesPlan ? null : <WarningCircle weight="fill" className="size-4 shrink-0 text-amber-600" aria-label="Differs from the plan" />}
                    <span className="truncate">{c.label}</span>
                  </button>
                );
              })}
              <span className="pointer-events-none absolute -inset-y-1 z-10 w-0.5 -translate-x-1/2 bg-[#16210c]/60" style={{ left: `${(local / seconds) * 100}%` }} />
            </div>
          </div>
        ))
      ) : (
        <p className="border-t border-border/70 py-4 text-sm text-muted-foreground">{empty}</p>
      )}
      {children}
    </div>
  );
}
