"use client";
// Beat-scoped track lanes. The playhead moves with time: drag it (or tap the ruler) to scrub, and the
// view follows it during playback. Scroll with the wheel (sideways when the lanes fit), a swipe, or by
// dragging empty lane space with the mouse. Zoom with the − / + buttons, a pinch or ctrl + wheel.
// Tap a clip to select it; tap empty lane space to deselect. The camera lane holds every shot; a shot's camera keys show as ticks.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Cube, MagnifyingGlassMinus, MagnifyingGlassPlus, MapPin, Microphone, MusicNotes, Plus, SpeakerHigh, VideoCamera } from "@phosphor-icons/react";
import { useEditor } from "@/lib/editor-store";
import { CAMERA_COLOR, shotLabel } from "@/lib/camera";
import type { Clip, Project, Track } from "@/lib/types";
import { cn, formatTime } from "@/lib/utils";

const LANE_H = 46;
const LABEL_W = 118;

function TrackIcon({ t }: { t: Track }) {
  const cls = "size-4 shrink-0 text-[#3d4735]";
  if (t.group === "object") return <Cube weight="fill" className={cls} />;
  if (t.group === "camera") return <VideoCamera weight="fill" className={cls} />;
  if (t.group === "scene") return <MapPin weight="fill" className={cls} />;
  if (t.audioKind === "voice") return <Microphone weight="fill" className={cls} />;
  if (t.audioKind === "music") return <MusicNotes weight="fill" className={cls} />;
  return <SpeakerHigh weight="fill" className={cls} />;
}

function clipColor(c: Clip, t: Track) {
  if (c.kind === "shot") return CAMERA_COLOR;
  return t.color;
}

function clipText(c: Clip) {
  switch (c.kind) {
    case "shot":
      return `${c.shotId} · ${shotLabel(c.params)}`;
    case "dialogue":
      return `“${c.text}”`;
    default:
      return c.label;
  }
}

/** Does this clip belong on this lane? */
export function onLane(c: Clip, track: Track) {
  if (track.group === "camera") return c.kind === "shot";
  return c.trackId === track.id;
}

const PAD_R = 72;

export function Tracks({
  project,
  tracks,
  range,
  onSelectClip,
  onMoveClip,
  onAdd,
}: {
  project: Project;
  tracks: Track[];
  range: { start: number; end: number };
  onSelectClip: (id: string | null) => void;
  onMoveClip: (id: string, start: number, end: number) => void;
  onAdd?: (track: Track) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const pps = useEditor((s) => s.pxPerSec);
  const t = useEditor((s) => s.t);
  const playing = useEditor((s) => s.playing);
  const selection = useEditor((s) => s.selection);
  const span = Math.max(0.5, range.end - range.start);
  const xOf = (time: number) => LABEL_W + (time - range.start) * pps;
  const head = xOf(Math.min(range.end, Math.max(range.start, t)));

  // Follow the playhead while playing (and when time jumps off-screen, e.g. a new beat).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const left = el.scrollLeft + LABEL_W + 8;
    const right = el.scrollLeft + el.clientWidth - 24;
    if (head < left || head > right) el.scrollLeft = Math.max(0, head - LABEL_W - (playing ? 24 : el.clientWidth / 3));
  }, [head, playing]);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = 0;
  }, [range.start]);

  /** Time under a pointer (clamped to the beat). */
  const timeAt = (clientX: number) => {
    const el = scroller.current!;
    const x = clientX - el.getBoundingClientRect().left + el.scrollLeft;
    return Math.min(range.end - 0.001, Math.max(range.start, range.start + (x - LABEL_W) / pps));
  };
  const scrub = useRef(false);
  const scrubDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    scrub.current = true;
    const st = useEditor.getState();
    st.setPlaying(false);
    st.setT(timeAt(e.clientX));
  };
  const scrubMove = (e: React.PointerEvent) => {
    if (scrub.current) useEditor.getState().setT(timeAt(e.clientX));
  };
  const scrubUp = () => void (scrub.current = false);

  const zoom = (k: number) => {
    const st = useEditor.getState();
    st.setPxPerSec(st.pxPerSec * k);
  };
  const pinch = useRef<{ d: number; pps: number } | null>(null);
  // Wheel: ctrl/⌘ zooms; otherwise scroll sideways when there is nothing to scroll vertically
  // (a native listener, because React wheel listeners are passive and cannot stop page zoom).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const st = useEditor.getState();
        st.setPxPerSec(st.pxPerSec * (e.deltaY < 0 ? 1.15 : 0.87));
        return;
      }
      const canY = el.scrollHeight > el.clientHeight + 1;
      if ((e.shiftKey || !canY) && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  // Mouse drag on empty lane space pans (touch already pans natively). A drag never deselects.
  const pan = useRef<{ x: number; y: number; l: number; t: number; moved: boolean; id: number } | null>(null);
  const panEnded = useRef(0);
  const panDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const el = scroller.current!;
    pan.current = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop, moved: false, id: e.pointerId };
  };
  const panMove = (e: React.PointerEvent) => {
    const p = pan.current;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(dx, dy) < 5) return;
    const el = scroller.current!;
    if (!p.moved) {
      p.moved = true;
      try {
        el.setPointerCapture(p.id);
      } catch {
        /* pointer already released */
      }
    }
    el.scrollLeft = p.l - dx;
    el.scrollTop = p.t - dy;
  };
  const panUp = () => {
    if (pan.current?.moved) panEnded.current = performance.now();
    pan.current = null;
  };
  const ticks = useMemo(() => {
    const step = pps >= 160 ? 0.5 : pps >= 90 ? 1 : pps >= 40 ? 2 : pps >= 20 ? 5 : 10;
    const out: number[] = [];
    for (let s = 0; s <= span + 0.001; s += step) out.push(Math.round(s * 10) / 10);
    return out;
  }, [pps, span]);

  const selectedId = selection?.kind === "clip" ? selection.id : null;
  const width = LABEL_W + span * pps + PAD_R;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="absolute right-2 top-0 z-30 flex gap-1">
        <button onClick={() => zoom(0.75)} aria-label="Zoom out" className="grid size-7 place-items-center rounded-full bg-white text-foreground/70 shadow-sm active:scale-90">
          <MagnifyingGlassMinus weight="bold" className="size-3.5" />
        </button>
        <button onClick={() => zoom(1.33)} aria-label="Zoom in" className="grid size-7 place-items-center rounded-full bg-white text-foreground/70 shadow-sm active:scale-90">
          <MagnifyingGlassPlus weight="bold" className="size-3.5" />
        </button>
      </div>
      <div
        ref={scroller}
        onTouchStart={(e) => {
          if (e.touches.length === 2) pinch.current = { d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), pps };
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 2 && pinch.current) {
            const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
            useEditor.getState().setPxPerSec(pinch.current.pps * (d / pinch.current.d));
          }
        }}
        onTouchEnd={() => (pinch.current = null)}
        onPointerDown={panDown}
        onPointerMove={panMove}
        onPointerUp={panUp}
        onPointerCancel={panUp}
        onClickCapture={(e) => {
          // The click that ends a pan is not a tap.
          if (performance.now() - panEnded.current > 250) return;
          panEnded.current = 0;
          e.stopPropagation();
        }}
        onClick={() => onSelectClip(null)}
        className="relative min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-width:thin]"
      >
        <div className="relative" style={{ width, minHeight: "100%" }}>
          {/* Ruler: tap or drag to scrub */}
          <div className="sticky top-0 z-20 h-7 cursor-ew-resize touch-none bg-background/95 backdrop-blur" onPointerDown={scrubDown} onPointerMove={scrubMove} onPointerUp={scrubUp} onPointerCancel={scrubUp} onClick={(e) => e.stopPropagation()}>
            {ticks.map((s) => (
              <span key={s} className="absolute top-1.5 font-mono text-[9.5px] font-semibold text-muted-foreground" style={{ left: LABEL_W + s * pps }}>
                <span className="absolute -top-1.5 left-0 h-1.5 w-px bg-muted-foreground/50" />
                {formatTime(s, false)}
              </span>
            ))}
          </div>
          {tracks.map((track) => (
            <div key={track.id} className="relative" style={{ height: LANE_H }}>
              <div className="sticky left-0 z-10 flex h-full items-center gap-1 bg-background/95 pl-2 pr-1 backdrop-blur" style={{ width: LABEL_W }} onClick={(e) => e.stopPropagation()}>
                <span className="flex min-w-0 flex-1 items-center gap-1 text-[11px] font-bold">
                  {track.group === "character" ? <span className="size-2.5 shrink-0 rounded-full" style={{ background: track.color }} /> : <TrackIcon t={track} />}
                  <span className="truncate">{track.label.replace(" · voice", "")}</span>
                </span>
                {onAdd && track.group !== "scene" ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAdd(track);
                    }}
                    aria-label={`Add to ${track.label}`}
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-foreground/75 shadow-sm active:scale-90"
                  >
                    <Plus weight="bold" className="size-3.5" />
                  </button>
                ) : null}
              </div>
              <div className="pointer-events-none absolute inset-y-1 rounded-[14px] bg-black/[0.025]" style={{ left: LABEL_W, width: span * pps }} />
              {project.timeline.clips
                .filter((c) => onLane(c, track) && c.end > range.start + 1e-3 && c.start < range.end - 1e-3)
                .map((c) => (
                  <ClipBlock
                    key={c.id}
                    clip={c}
                    color={clipColor(c, track)}
                    text={clipText(c)}
                    left={xOf(c.start)}
                    width={Math.max(6, (c.end - c.start) * pps)}
                    selected={selectedId === c.id}
                    pps={pps}
                    onSelect={() => onSelectClip(c.id)}
                    onMove={(s, e) => onMoveClip(c.id, s, e)}
                  />
                ))}
            </div>
          ))}
          <div style={{ height: 16 }} />
          {/* Playhead */}
          <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-[3px] -translate-x-1/2 rounded-full bg-[#16210c]" style={{ left: head }}>
            <span
              className="pointer-events-auto absolute -left-[7px] top-0.5 size-[17px] cursor-ew-resize touch-none rounded-full border-[3px] border-[#16210c] bg-white shadow"
              onPointerDown={scrubDown}
              onPointerMove={scrubMove}
              onPointerUp={scrubUp}
              onPointerCancel={scrubUp}
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function ClipBlock({ clip, color, text, left, width, selected, pps, onSelect, onMove }: { clip: Clip; color: string; text: string; left: number; width: number; selected: boolean; pps: number; onSelect: () => void; onMove: (start: number, end: number) => void }) {
  const drag = useRef<{ mode: "move" | "l" | "r"; x: number; s: number; e: number } | null>(null);
  const [live, setLive] = useState<{ s: number; e: number } | null>(null);
  const s = live?.s ?? clip.start;
  const e = live?.e ?? clip.end;

  const down = (mode: "move" | "l" | "r", ev: React.PointerEvent) => {
    if (!selected) return;
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    drag.current = { mode, x: ev.clientX, s: clip.start, e: clip.end };
  };
  const move = (ev: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dt = (ev.clientX - d.x) / pps;
    const snap = (v: number) => Math.round(v * 10) / 10;
    if (d.mode === "move") setLive({ s: snap(Math.max(0, d.s + dt)), e: snap(Math.max(0, d.s + dt) + (d.e - d.s)) });
    if (d.mode === "l") setLive({ s: snap(Math.min(d.e - 0.2, Math.max(0, d.s + dt))), e: d.e });
    if (d.mode === "r") setLive({ s: d.s, e: snap(Math.max(d.s + 0.2, d.e + dt)) });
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
      onClick={(ev) => {
        ev.stopPropagation();
        onSelect();
      }}
      onPointerDown={(ev) => down("move", ev)}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      className={cn("absolute top-1.5 flex items-center gap-1 overflow-hidden rounded-[14px] px-2.5 text-[11px] font-bold leading-tight text-foreground", selected ? "z-10 ring-[3px] ring-[#16210c]" : "")}
      style={{
        left: left + (s - clip.start) * pps,
        width: Math.max(6, width + (e - s - (clip.end - clip.start)) * pps),
        bottom: 6,
        background: `color-mix(in srgb, ${color} 15%, white)`,
        borderLeft: `4px solid ${color}`,
        touchAction: selected ? "none" : "auto",
      }}
    >
      {clip.kind === "shot" && clip.params.keys.length > 1
        ? clip.params.keys.map((k, i) => (
            <span key={i} className="pointer-events-none absolute bottom-1 size-2 -translate-x-1/2 rotate-45 rounded-[2px] bg-[#16210c]/60" style={{ left: `${Math.min(97, Math.max(3, k.at * 100))}%` }} />
          ))
        : null}
      <span className="truncate">{text}</span>
      {selected ? (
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
