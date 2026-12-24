"use client";
// The Video stage's preview: for each moment of the film, the generated video for that segment
// if there is one, otherwise the live 3D previz through the shot camera. The 2D layer and music
// play on top. Everything the recorder needs is in this container.
import { forwardRef, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SceneView } from "../timeline/scene-view";
import { SceneCanvas } from "../direct/scene-canvas";
import { FitFrame } from "../fit-frame";
import { useEditor } from "@/lib/editor-store";
import { aspectRatio } from "@/lib/scene-state";
import type { MusicClip, Project, RenderSegment } from "@/lib/types";
import { cn } from "@/lib/utils";
import { drawOverlays, filmOverlays, type PlacedOverlay } from "@/lib/overlay";
import { attachToBus, loadOverlayFont, overlayFont } from "./recorder";

/** The 2D layer: a canvas over the video, drawn by the same code as the export. Drag the selected clip to move it. */
export function OverlayLayer({ overlays, t, selectedId, onMove, sketches }: { overlays: PlacedOverlay[]; sketches?: boolean; t: number; selectedId?: string; onMove?: (id: string, offset: [number, number]) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [fonts, setFonts] = useState(false);
  const drag = useRef<{ x: number; y: number; from: [number, number] } | null>(null);
  const selected = overlays.find((c) => c.id === selectedId && t >= c.start && t < c.end);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let live = true;
    void loadOverlayFont().then(() => live && setFonts(true));
    return () => void (live = false);
  }, []);
  useEffect(() => {
    const el = ref.current;
    const g = el?.getContext("2d");
    if (!el || !g || !size.w) return;
    const k = Math.min(3, window.devicePixelRatio || 1);
    el.width = Math.round(size.w * k);
    el.height = Math.round(size.h * k);
    drawOverlays(g, overlays, t, el.width, el.height, overlayFont(), sketches);
  }, [overlays, t, size, fonts, sketches]);

  return (
    <canvas
      ref={ref}
      data-overlay="true"
      className={cn("absolute inset-0 size-full", selected && onMove ? "cursor-move touch-none" : "pointer-events-none")}
      onPointerDown={(e) => {
        if (!selected) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, from: selected.pin.offset };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || !selected || !size.w) return;
        // Offsets from a moving character can be negative; drawings carry their own size.
        const loose = selected.pin.to === "subject" || selected.content.type !== "text";
        const at = (v: number) => Math.round((loose ? Math.min(0.97, Math.max(-0.97, v)) : Math.min(0.97, Math.max(0.03, v))) * 1000) / 1000;
        onMove?.(selected.id, [at(d.from[0] + (e.clientX - d.x) / size.w), at(d.from[1] + (e.clientY - d.y) / size.h)]);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    />
  );
}

function SegmentVideo({ seg }: { seg: RenderSegment }) {
  const ref = useRef<HTMLVideoElement>(null);
  const t = useEditor((s) => s.t);
  const playing = useEditor((s) => s.playing);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    attachToBus(v);
    const want = Math.max(0, t - seg.start);
    if (!playing || Math.abs(v.currentTime - want) > 0.35) v.currentTime = want;
    if (playing && v.paused) v.play().catch(() => {});
    if (!playing && !v.paused) v.pause();
  }, [t, playing, seg.start]);
  return <video ref={ref} data-active="true" src={seg.videoUrl} playsInline crossOrigin="anonymous" preload="auto" className="absolute inset-0 size-full bg-black object-cover" />;
}

function MusicTrack({ clip }: { clip: MusicClip }) {
  const ref = useRef<HTMLAudioElement>(null);
  const t = useEditor((s) => s.t);
  const playing = useEditor((s) => s.playing);
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    attachToBus(a);
    a.volume = clip.volume;
    const inside = t >= clip.start && t < clip.end;
    if (playing && inside) {
      const want = t - clip.start;
      if (Math.abs(a.currentTime - want) > 0.4) a.currentTime = want;
      if (a.paused) a.play().catch(() => {});
    } else if (!a.paused) a.pause();
  }, [t, playing, clip]);
  return <audio ref={ref} src={clip.url} preload="auto" crossOrigin="anonymous" />;
}

export const SequencePlayer = forwardRef<HTMLDivElement, { project: Project; segments: RenderSegment[]; forcePreviz?: boolean; selectedOverlay?: string; onMoveOverlay?: (id: string, offset: [number, number]) => void }>(function SequencePlayer({ project, segments, forcePreviz, selectedOverlay, onMoveOverlay }, ref) {
  const t = useEditor((s) => s.t);
  const seg = segments.find((s) => t >= s.start && t < s.end) ?? segments[segments.length - 1];
  const overlays = useMemo(() => filmOverlays(project), [project]);
  const showVideo = !!seg?.videoUrl && !forcePreviz;
  return (
    <div ref={ref} className="absolute inset-0">
      <FitFrame aspect={aspectRatio(project)} className="relative overflow-hidden rounded-[18px]">
        {project.engine === "scenes" ? <SceneCanvas project={project} /> : <SceneView project={project} mode="shot" onSelectSubject={() => {}} />}
        {showVideo && seg ? <SegmentVideo key={seg.id} seg={seg} /> : null}
        {forcePreviz || project.overlaysHidden ? null : <OverlayLayer overlays={overlays} t={t} selectedId={selectedOverlay} onMove={onMoveOverlay} />}
        <span className={cn("pointer-events-none absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold text-white shadow", showVideo ? "bg-brand-700" : "bg-black/60")}>{showVideo ? "Generated" : "Animatic"}</span>
      </FitFrame>
      {(project.render.music ?? []).map((m) => (
        <MusicTrack key={m.id} clip={m} />
      ))}
    </div>
  );
});
