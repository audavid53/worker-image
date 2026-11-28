"use client";
// Beat-scoped track lanes with a fixed centre playhead (scroll = scrub), like mobile video editors.
// Each lane name has a "+" to add to that lane. Tap a clip to select it; a selected clip can be
// dragged (move) or trimmed by its handles.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Cube, MapPin, Microphone, MusicNotes, Plus, SpeakerHigh, User, VideoCamera } from "@phosphor-icons/react";
import { useEditor } from "@/lib/editor-store";
import { CAMERA_PRESETS } from "@/lib/camera";
import type { Clip, Project, Track } from "@/lib/types";
import { cn, formatTime } from "@/lib/utils";

const LANE_H = 46;
const LABEL_W = 118;

function TrackIcon({ t }: { t: Track }) {
  const cls = "size-4 shrink-0";
  if (t.group === "character") return <User weight="fill" className={cls} />;
  if (t.group === "object") return <Cube weight="fill" className={cls} />;
  if (t.group === "camera") return <VideoCamera weight="fill" className={cls} />;
  if (t.group === "scene") return <MapPin weight="fill" className={cls} />;
  if (t.audioKind === "voice") return <Microphone weight="fill" className={cls} />;
  if (t.audioKind === "music") return <MusicNotes weight="fill" className={cls} />;
  return <SpeakerHigh weight="fill" className={cls} />;
}

function clipColor(c: Clip, t: Track) {
  if (c.kind === "shot") return CAMERA_PRESETS[c.params.camera].color;
  return t.color;
}

function clipText(c: Clip, project: Project) {
  switch (c.kind) {
    case "shot":
      return `${c.shotId} · ${c.params.camera} ${CAMERA_PRESETS[c.params.camera].short} · ${c.params.focus.subjectIds.map((id) => project.characters.find((x) => x.id === id)?.name.split(" ")[0] ?? id).join(", ")}`;
    case "dialogue":
      return `“${c.text}”`;
    default:
      return c.label;
  }
}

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
  const [width, setWidth] = useState(360);
  const pps = useEditor((s) => s.pxPerSec);
  const t = useEditor((s) => s.t);
  const selection = useEditor((s) => s.selection);
  const ignore = useRef(false);
  const span = Math.max(0.5, range.end - range.start);
  const half = Math.max(0, (width - LABEL_W) / 2);
  const x0 = LABEL_W + half; // content x of range.start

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
    const want = (t - range.start) * pps;
    if (Math.abs(el.scrollLeft - want) > 1) {
      ignore.current = true;
      el.scrollLeft = want;
    }
  }, [t, pps, range.start]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    if (ignore.current) {
      ignore.current = false;
      return;
    }
    const st = useEditor.getState();
    if (st.playing) st.setPlaying(false);
    st.setT(Math.min(range.end - 0.001, range.start + el.scrollLeft / pps));
  };

  const pinch = useRef<{ d: number; pps: number } | null>(null);
  const ticks = useMemo(() => {
    const step = pps >= 90 ? 1 : pps >= 40 ? 2 : pps >= 20 ? 5 : 10;
    const out: number[] = [];
    for (let s = 0; s <= span + 0.001; s += step) out.push(s);
    return out;
  }, [pps, span]);

  const selectedId = selection?.kind === "clip" ? selection.id : null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-[3px] rounded-full bg-[#16210c]" style={{ left: x0 - 1.5 }}>
        <span className="absolute -left-[5px] -top-0.5 size-[13px] rounded-full border-[3px] border-[#16210c] bg-white" />
      </div>
      <div
        ref={scroller}
        onScroll={onScroll}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const st = useEditor.getState();
            st.setPxPerSec(st.pxPerSec * (e.deltaY < 0 ? 1.15 : 0.87));
          }
        }}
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
        onClick={(e) => {
          if (e.target === e.currentTarget) onSelectClip(null);
        }}
        className="no-scrollbar relative min-h-0 flex-1 overflow-auto overscroll-contain"
      >
        <div className="relative" style={{ width: x0 + half + span * pps, minHeight: "100%" }}>
          <div className="sticky top-0 z-10 h-6 bg-background/95 backdrop-blur">
            {ticks.map((s) => (
              <span key={s} className="absolute top-1 font-mono text-[9.5px] font-semibold text-muted-foreground" style={{ left: x0 + s * pps }}>
                <span className="absolute -top-1 left-0 h-1.5 w-px bg-muted-foreground/50" />
                {formatTime(s, false)}
              </span>
            ))}
          </div>
          {tracks.map((track) => (
            <div key={track.id} className="relative" style={{ height: LANE_H }}>
              <div className="sticky left-0 z-10 flex h-full items-center gap-1 bg-background/95 pl-2 pr-1 backdrop-blur" style={{ width: LABEL_W }}>
                <span className="flex min-w-0 flex-1 items-center gap-1 text-[11px] font-extrabold" style={{ color: track.color }}>
                  <TrackIcon t={track} />
                  <span className="truncate">{track.label.replace(" · voice", "")}</span>
                </span>
                {onAdd && track.group !== "scene" ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAdd(track);
                    }}
                    aria-label={`Add to ${track.label}`}
                    className="grid size-6 shrink-0 place-items-center rounded-full text-white shadow-sm active:scale-90"
                    style={{ background: track.color }}
                  >
                    <Plus weight="bold" className="size-3.5" />
                  </button>
                ) : null}
              </div>
              {project.timeline.clips
                .filter((c) => c.trackId === track.id && c.end > range.start + 1e-3 && c.start < range.end - 1e-3)
                .map((c) => (
                  <ClipBlock
                    key={c.id}
                    clip={c}
                    color={clipColor(c, track)}
                    text={clipText(c, project)}
                    left={x0 + (c.start - range.start) * pps}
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
      className={cn("absolute top-1.5 flex items-center gap-1 overflow-hidden rounded-[14px] px-2.5 text-[11px] font-bold leading-none text-white shadow-sm", selected ? "z-10 ring-[3px] ring-[#16210c]" : "")}
      style={{
        left: left + (s - clip.start) * pps,
        width: Math.max(6, width + (e - s - (clip.end - clip.start)) * pps),
        bottom: 6,
        background: `linear-gradient(180deg, ${color}, ${color}d9)`,
        touchAction: selected ? "none" : "auto",
      }}
    >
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
