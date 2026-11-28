"use client";
// Track lanes with a fixed centre playhead (scroll = scrub), like mobile video editors.
// Tap a clip to select it; a selected clip can be dragged (move) or trimmed by its handles.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Box, Camera, Clapperboard, MapPin, Mic, Music, User, Volume2 } from "lucide-react";
import { useEditor, type Filter } from "@/lib/editor-store";
import { CAMERA_PRESETS } from "@/lib/camera";
import type { Clip, Project, Track } from "@/lib/types";
import { cn, formatTime } from "@/lib/utils";

const LANE_H = 38;
const LABEL_W = 76;

export function filterOf(t: Track): Filter {
  if (t.group === "character") return "characters";
  if (t.group === "object") return "objects";
  if (t.group === "audio") return "sound";
  if (t.group === "camera") return "camera";
  return "scene";
}

function TrackIcon({ t }: { t: Track }) {
  const cls = "size-3.5 shrink-0";
  if (t.group === "character") return <User className={cls} />;
  if (t.group === "object") return <Box className={cls} />;
  if (t.group === "camera") return <Camera className={cls} />;
  if (t.group === "scene") return <MapPin className={cls} />;
  if (t.audioKind === "voice") return <Mic className={cls} />;
  if (t.audioKind === "music") return <Music className={cls} />;
  return <Volume2 className={cls} />;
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
  onSelectClip,
  onMoveClip,
  compact = false,
}: {
  project: Project;
  tracks: Track[];
  onSelectClip: (id: string | null) => void;
  onMoveClip: (id: string, start: number, end: number) => void;
  compact?: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);
  const pps = useEditor((s) => s.pxPerSec);
  const t = useEditor((s) => s.t);
  const selection = useEditor((s) => s.selection);
  const ignore = useRef(false);
  const duration = Math.max(project.timeline.duration, ...project.timeline.clips.map((c) => c.end), 1);
  const half = Math.max(0, (width - LABEL_W) / 2);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Keep the scroll position in sync with the playhead (playback, beat jumps, zoom).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const want = t * pps;
    if (Math.abs(el.scrollLeft - want) > 1) {
      ignore.current = true;
      el.scrollLeft = want;
    }
  }, [t, pps]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    if (ignore.current) {
      ignore.current = false;
      return;
    }
    const st = useEditor.getState();
    if (st.playing) st.setPlaying(false);
    st.setT(Math.min(duration, el.scrollLeft / pps));
  };

  // Pinch / ctrl+wheel to zoom.
  const pinch = useRef<{ d: number; pps: number } | null>(null);

  const ticks = useMemo(() => {
    const step = pps >= 90 ? 1 : pps >= 40 ? 2 : pps >= 20 ? 5 : 10;
    const out: number[] = [];
    for (let s = 0; s <= duration + 0.001; s += step) out.push(s);
    return out;
  }, [pps, duration]);

  const selectedId = selection?.kind === "clip" ? selection.id : null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* centre playhead */}
      <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-[#16210c]" style={{ left: LABEL_W + half - 1 }}>
        <span className="absolute -left-[5px] -top-0.5 size-3 rotate-45 rounded-[3px] bg-[#16210c]" />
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
        <div className="relative" style={{ width: LABEL_W + half * 2 + duration * pps, minHeight: "100%" }}>
          {/* ruler */}
          <div className="sticky top-0 z-10 h-6 bg-background/95 backdrop-blur" style={{ width: "100%" }}>
            {ticks.map((s) => (
              <span key={s} className="absolute top-1 font-mono text-[9.5px] text-muted-foreground" style={{ left: LABEL_W + half + s * pps }}>
                <span className="absolute -top-1 left-0 h-1.5 w-px bg-muted-foreground/50" />
                {formatTime(s, false)}
              </span>
            ))}
          </div>
          {/* beat bands */}
          {project.timeline.beats.map((b) => (
            <div key={b.id} className="pointer-events-none absolute bottom-0 top-6" style={{ left: LABEL_W + half + b.start * pps, width: (b.end - b.start) * pps, background: `${b.color}0d`, borderLeft: `1px dashed ${b.color}55` }} />
          ))}
          {tracks.map((track) => (
            <div key={track.id} className="relative" style={{ height: compact ? 44 : LANE_H }}>
              {/* sticky lane label */}
              <div className="sticky left-0 z-10 flex h-full items-center gap-1 bg-background/95 pl-2 pr-1 text-[10.5px] font-bold backdrop-blur" style={{ width: LABEL_W, color: track.color }}>
                <TrackIcon t={track} />
                <span className="truncate">{track.label.replace(" · voice", "")}</span>
              </div>
              {project.timeline.clips
                .filter((c) => c.trackId === track.id)
                .map((c) => (
                  <ClipBlock
                    key={c.id}
                    clip={c}
                    color={clipColor(c, track)}
                    text={clipText(c, project)}
                    left={LABEL_W + half + c.start * pps}
                    width={Math.max(6, (c.end - c.start) * pps)}
                    selected={selectedId === c.id}
                    pps={pps}
                    onSelect={() => onSelectClip(c.id)}
                    onMove={(s, e) => onMoveClip(c.id, s, e)}
                    kindIcon={c.kind === "shot" ? <Clapperboard className="size-3 shrink-0" /> : null}
                  />
                ))}
            </div>
          ))}
          <div style={{ height: 24 }} />
        </div>
      </div>
    </div>
  );
}

function ClipBlock({
  clip,
  color,
  text,
  left,
  width,
  selected,
  pps,
  onSelect,
  onMove,
  kindIcon,
}: {
  clip: Clip;
  color: string;
  text: string;
  left: number;
  width: number;
  selected: boolean;
  pps: number;
  onSelect: () => void;
  onMove: (start: number, end: number) => void;
  kindIcon: React.ReactNode;
}) {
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
      className={cn(
        "absolute top-1 flex items-center gap-1 overflow-hidden rounded-[10px] px-2 text-[10.5px] font-semibold leading-none text-white shadow-sm transition-shadow",
        selected ? "z-10 ring-2 ring-[#16210c] ring-offset-1" : "",
      )}
      style={{
        left: left + (s - clip.start) * pps,
        width: Math.max(6, width + (e - s - (clip.end - clip.start)) * pps),
        bottom: 4,
        background: clip.kind === "dialogue" || clip.kind === "sfx" || clip.kind === "ambience" ? `linear-gradient(90deg, ${color}, ${color}cc)` : color,
        touchAction: selected ? "none" : "auto",
      }}
    >
      {kindIcon}
      <span className="truncate">{text}</span>
      {selected ? (
        <>
          <span onPointerDown={(ev) => down("l", ev)} className="absolute inset-y-0 left-0 w-3 cursor-ew-resize rounded-l-[10px] bg-[#16210c]/80" />
          <span onPointerDown={(ev) => down("r", ev)} className="absolute inset-y-0 right-0 w-3 cursor-ew-resize rounded-r-[10px] bg-[#16210c]/80" />
        </>
      ) : null}
    </div>
  );
}
