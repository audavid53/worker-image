"use client";
// Whole-film lane timeline for the render editor (video segments, text overlays, music).
// Same interaction model as the Direct timeline: centre playhead, scroll to scrub, tap to select,
// drag/trim the selected item when it is editable.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Plus } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { useEditor } from "@/lib/editor-store";
import { cn, formatTime } from "@/lib/utils";

export interface Lane {
  id: string;
  label: string;
  icon: Icon;
  color: string;
  height?: number;
  onAdd?: () => void;
}

export interface LaneItem {
  id: string;
  lane: string;
  start: number;
  end: number;
  label: string;
  color: string;
  editable?: boolean;
  badge?: React.ReactNode;
  thumb?: string;
  striped?: boolean;
}

const LABEL_W = 84;

export function Lanes({ lanes, items, duration, selectedId, onSelect, onMove }: { lanes: Lane[]; items: LaneItem[]; duration: number; selectedId: string | null; onSelect: (id: string | null) => void; onMove: (id: string, start: number, end: number) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);
  const pps = useEditor((s) => s.pxPerSec);
  const t = useEditor((s) => s.t);
  const ignore = useRef(false);
  const half = Math.max(0, (width - LABEL_W) / 2);
  const x0 = LABEL_W + half;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const want = t * pps;
    if (Math.abs(el.scrollLeft - want) > 1) {
      ignore.current = true;
      el.scrollLeft = want;
    }
  }, [t, pps]);

  const ticks = useMemo(() => {
    const step = pps >= 60 ? 2 : pps >= 25 ? 5 : 10;
    const out: number[] = [];
    for (let s = 0; s <= duration + 0.001; s += step) out.push(s);
    return out;
  }, [pps, duration]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-[3px] rounded-full bg-[#16210c]" style={{ left: x0 - 1.5 }}>
        <span className="absolute -left-[5px] -top-0.5 size-[13px] rounded-full border-[3px] border-[#16210c] bg-white" />
      </div>
      <div
        ref={scroller}
        onScroll={() => {
          const el = scroller.current;
          if (!el) return;
          if (ignore.current) {
            ignore.current = false;
            return;
          }
          const st = useEditor.getState();
          if (st.playing) st.setPlaying(false);
          st.setT(Math.min(duration, el.scrollLeft / pps));
        }}
        onClick={(e) => e.target === e.currentTarget && onSelect(null)}
        className="no-scrollbar relative min-h-0 flex-1 overflow-auto overscroll-contain"
      >
        <div className="relative" style={{ width: x0 + half + duration * pps, minHeight: "100%" }}>
          <div className="sticky top-0 z-10 h-6 bg-background/95 backdrop-blur">
            {ticks.map((s) => (
              <span key={s} className="absolute top-1 font-mono text-[9.5px] font-semibold text-muted-foreground" style={{ left: x0 + s * pps }}>
                <span className="absolute -top-1 left-0 h-1.5 w-px bg-muted-foreground/50" />
                {formatTime(s, false)}
              </span>
            ))}
          </div>
          {lanes.map((lane) => (
            <div key={lane.id} className="relative" style={{ height: lane.height ?? 46 }}>
              <div className="sticky left-0 z-10 flex h-full items-center gap-1 bg-background/95 pl-2 pr-1 backdrop-blur" style={{ width: LABEL_W }}>
                <span className="flex min-w-0 flex-1 items-center gap-1 text-[11px] font-extrabold" style={{ color: lane.color }}>
                  <lane.icon weight="fill" className="size-4 shrink-0" />
                  <span className="truncate">{lane.label}</span>
                </span>
                {lane.onAdd ? (
                  <button onClick={lane.onAdd} aria-label={`Add ${lane.label}`} className="grid size-7 shrink-0 place-items-center rounded-full text-white shadow-sm active:scale-90" style={{ background: lane.color }}>
                    <Plus weight="bold" className="size-3.5" />
                  </button>
                ) : null}
              </div>
              {items
                .filter((i) => i.lane === lane.id)
                .map((i) => (
                  <Item key={i.id} item={i} x0={x0} pps={pps} selected={selectedId === i.id} onSelect={() => onSelect(i.id)} onMove={(s, e) => onMove(i.id, s, e)} />
                ))}
            </div>
          ))}
          <div style={{ height: 12 }} />
        </div>
      </div>
    </div>
  );
}

function Item({ item, x0, pps, selected, onSelect, onMove }: { item: LaneItem; x0: number; pps: number; selected: boolean; onSelect: () => void; onMove: (s: number, e: number) => void }) {
  const drag = useRef<{ mode: "move" | "l" | "r"; x: number; s: number; e: number } | null>(null);
  const [live, setLive] = useState<{ s: number; e: number } | null>(null);
  const s = live?.s ?? item.start;
  const e = live?.e ?? item.end;
  const down = (mode: "move" | "l" | "r", ev: React.PointerEvent) => {
    if (!selected || !item.editable) return;
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    drag.current = { mode, x: ev.clientX, s: item.start, e: item.end };
  };
  const move = (ev: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dt = (ev.clientX - d.x) / pps;
    const snap = (v: number) => Math.round(v * 10) / 10;
    if (d.mode === "move") setLive({ s: snap(Math.max(0, d.s + dt)), e: snap(Math.max(0, d.s + dt) + (d.e - d.s)) });
    if (d.mode === "l") setLive({ s: snap(Math.min(d.e - 0.3, Math.max(0, d.s + dt))), e: d.e });
    if (d.mode === "r") setLive({ s: d.s, e: snap(Math.max(d.s + 0.3, d.e + dt)) });
  };
  const up = () => {
    if (drag.current && live) onMove(live.s, live.e);
    drag.current = null;
    setLive(null);
  };
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(ev) => (ev.stopPropagation(), onSelect())}
      onPointerDown={(ev) => down("move", ev)}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      className={cn("absolute bottom-1.5 top-1.5 flex items-center gap-1.5 overflow-hidden rounded-[14px] px-2 text-[11px] font-bold text-white shadow-sm", selected ? "z-10 ring-[3px] ring-[#16210c]" : "")}
      style={{
        left: x0 + s * pps + 1,
        width: Math.max(8, (e - s) * pps - 2),
        background: item.striped ? `repeating-linear-gradient(135deg, ${item.color}, ${item.color} 8px, ${item.color}cc 8px, ${item.color}cc 16px)` : item.color,
        touchAction: selected && item.editable ? "none" : "auto",
      }}
    >
      {item.thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.thumb} alt="" className="h-full w-10 shrink-0 rounded-[10px] object-cover" />
      ) : null}
      <span className="truncate">{item.label}</span>
      {item.badge}
      {selected && item.editable ? (
        <>
          <span onPointerDown={(ev) => down("l", ev)} className="absolute inset-y-0 left-0 grid w-3.5 cursor-ew-resize place-items-center bg-[#16210c]">
            <span className="h-3 w-0.5 rounded bg-white" />
          </span>
          <span onPointerDown={(ev) => down("r", ev)} className="absolute inset-y-0 right-0 grid w-3.5 cursor-ew-resize place-items-center bg-[#16210c]">
            <span className="h-3 w-0.5 rounded bg-white" />
          </span>
        </>
      ) : null}
    </div>
  );
}
