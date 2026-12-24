"use client";
// Shows the animatic of a film whose scenes are AI-written code: asks the sealed frame for the picture
// at the playhead and paints it on a normal canvas, which the recorder can film. Never runs the code here.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useEditor } from "@/lib/editor-store";
import { beatSpans, spanAt } from "@/lib/directed";
import { checkScene, drawScene } from "@/lib/scene/host";
import { specFor, specKey } from "@/lib/scene/spec";
import type { Project } from "@/lib/types";

export function SceneCanvas({ project }: { project: Project }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const t = useEditor((s) => s.t);
  const filming = useEditor((s) => s.previzRender);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  const spans = useMemo(() => beatSpans(project), [project]);
  const span = spanAt(spans, t);
  const beat = span?.beat;
  const scene = useMemo(() => {
    if (!beat?.scene) return null;
    const spec = specFor(project, beat);
    return { spec, key: specKey(spec) };
  }, [project, beat]);
  const next = span ? spans[span.index + 1]?.beat : undefined;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  // Load the beat after this one while this one plays, so a cut is a cut and not a pause.
  useEffect(() => {
    if (!next?.scene) return;
    const spec = specFor(project, next);
    checkScene(specKey(spec), spec).catch(() => {});
  }, [project, next]);

  // One picture is asked for at a time; when it comes back, only the newest wish is asked for next.
  const want = useRef<{ key: string; draw: () => Promise<ImageBitmap>; t: number } | null>(null);
  const busy = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || !size.w || !span || !scene) {
      want.current = null;
      if (el && el.dataset.t) {
        el.getContext("2d")?.clearRect(0, 0, el.width, el.height);
        delete el.dataset.t;
      }
      return;
    }
    const k = filming ? 720 / size.w : Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round((size.w * k) / 2) * 2;
    const h = Math.round((size.h * k) / 2) * 2;
    const local = Math.min(span.beat.seconds, Math.max(0, t - span.start));
    want.current = { key: scene.key, t, draw: () => drawScene(scene.key, scene.spec, local, w, h) };
    if (busy.current) return;
    busy.current = true;
    void (async () => {
      while (want.current && live.current) {
        const job = want.current;
        want.current = null;
        try {
          const img = await job.draw();
          const c = ref.current;
          if (c) {
            if (c.width !== img.width || c.height !== img.height) ((c.width = img.width), (c.height = img.height));
            c.getContext("2d")!.drawImage(img, 0, 0);
            c.dataset.t = String(job.t);
          }
          img.close();
          setError((e) => (e ? null : e));
        } catch (e) {
          setError({ key: job.key, text: e instanceof Error ? e.message : String(e) });
        }
      }
      busy.current = false;
    })();
  }, [t, scene, span, size, filming]);

  return (
    <div className="absolute inset-0 bg-[#e8eef0]">
      <canvas ref={ref} data-scene="true" className="absolute inset-0 size-full" />
      {beat && !beat.scene ? (
        <div className="absolute inset-0 flex flex-col justify-end bg-[#eef3e8] p-4 pb-16 text-foreground">
          <p className="text-xs font-bold text-muted-foreground">Beat {span!.index + 1}, not built yet</p>
          <p className="mt-1 line-clamp-6 text-[15px] font-semibold leading-snug">{beat.action}</p>
        </div>
      ) : null}
      {error && error.key === scene?.key ? <p className="absolute inset-x-3 top-12 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">This scene stopped: {error.text}</p> : null}
    </div>
  );
}
