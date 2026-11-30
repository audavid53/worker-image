"use client";
// The render editor's preview: for each moment of the film, the generated video for that segment
// if there is one, otherwise the live 3D previz through the shot camera. Text overlays and music
// play on top. Everything the recorder needs is in this container.
import { forwardRef, useEffect, useRef } from "react";
import { SceneView } from "../timeline/scene-view";
import { FitFrame } from "../fit-frame";
import { useEditor } from "@/lib/editor-store";
import { aspectRatio } from "@/lib/scene-state";
import type { MusicClip, Project, RenderSegment, TextOverlay } from "@/lib/types";
import { cn } from "@/lib/utils";
import { attachToBus } from "./recorder";

export function TextLayer({ texts, t }: { texts: TextOverlay[]; t: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col p-[6%]">
      {texts
        .filter((x) => t >= x.start && t < x.end)
        .map((x) => (
          <div key={x.id} className={cn("absolute inset-x-[6%] flex", x.position === "top" ? "top-[7%]" : x.position === "center" ? "top-1/2 -translate-y-1/2" : "bottom-[9%]", x.style === "label" ? "justify-start" : "justify-center")}>
            {x.style === "title" ? (
              <span className="text-center text-[clamp(18px,7cqw,44px)] font-extrabold leading-[1.05] tracking-tight drop-shadow-[0_3px_10px_rgba(0,0,0,0.45)]" style={{ color: x.color }}>
                {x.text}
              </span>
            ) : x.style === "caption" ? (
              <span className="rounded-xl bg-black/60 px-3 py-1.5 text-center text-[clamp(12px,3.6cqw,22px)] font-bold leading-snug" style={{ color: x.color }}>
                {x.text}
              </span>
            ) : (
              <span className="rounded-full px-3 py-1 text-[clamp(10px,2.8cqw,16px)] font-extrabold uppercase tracking-wider text-white" style={{ background: x.color }}>
                {x.text}
              </span>
            )}
          </div>
        ))}
    </div>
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

export const SequencePlayer = forwardRef<HTMLDivElement, { project: Project; segments: RenderSegment[]; forcePreviz?: boolean }>(function SequencePlayer({ project, segments, forcePreviz }, ref) {
  const t = useEditor((s) => s.t);
  const seg = segments.find((s) => t >= s.start && t < s.end) ?? segments[segments.length - 1];
  const showVideo = !!seg?.videoUrl && !forcePreviz;
  return (
    <div ref={ref} className="absolute inset-0">
      <FitFrame aspect={aspectRatio(project)} className="relative overflow-hidden rounded-[18px] [container-type:inline-size]">
        <SceneView project={project} mode="shot" onSelectSubject={() => {}} />
        {showVideo && seg ? <SegmentVideo key={seg.id} seg={seg} /> : null}
        <TextLayer texts={project.render.texts ?? []} t={t} />
        <span className={cn("pointer-events-none absolute right-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow", showVideo ? "bg-teal" : "bg-black/50")}>{showVideo ? "Generated" : "Previz"}</span>
      </FitFrame>
      {(project.render.music ?? []).map((m) => (
        <MusicTrack key={m.id} clip={m} />
      ))}
    </div>
  );
});
