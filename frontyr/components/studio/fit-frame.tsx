"use client";
import { useLayoutEffect, useRef, useState } from "react";

/** Fits an aspect-ratio frame inside its parent box (portrait or landscape). */
export function FitFrame({ aspect, children, className }: { aspect: number; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = Math.min(el.clientWidth, el.clientHeight * aspect);
      setBox({ w, h: w / aspect });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [aspect]);
  return (
    <div ref={ref} className="absolute inset-0 grid place-items-center">
      {box.w > 0 ? (
        <div className={className ?? "relative overflow-hidden rounded-[18px]"} style={{ width: box.w, height: box.h }}>
          {children}
        </div>
      ) : null}
    </div>
  );
}
