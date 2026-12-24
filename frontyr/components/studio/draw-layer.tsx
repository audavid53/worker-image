"use client";
// Draw on the picture with a finger, pen or mouse. Reports each finished stroke or shape once, in fractions of the frame.
import { useRef, useState } from "react";
import type { ShapeItem } from "@/lib/types";

export type DrawTool = "pen" | ShapeItem["shape"];
type P = [number, number];

export function DrawLayer({ tool, color, onStroke, onShape }: { tool: DrawTool; color: string; onStroke: (path: P[]) => void; onShape: (shape: ShapeItem["shape"], from: P, to: P) => void }) {
  const [path, setPath] = useState<P[]>([]);
  const live = useRef<P[]>([]);
  const at = (e: React.PointerEvent): P => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    return [f((e.clientX - r.left) / r.width), f((e.clientY - r.top) / r.height)];
  };
  const end = () => {
    const p = live.current;
    live.current = [];
    setPath([]);
    if (!p.length) return;
    if (tool === "pen") return onStroke(p);
    const [a, z] = [p[0], p[p.length - 1]];
    // A tap is not a shape.
    if (Math.hypot(z[0] - a[0], z[1] - a[1]) > 0.03) onShape(tool, a, z);
  };
  const [a, z] = [path[0], path[path.length - 1]];
  const line = { fill: "none", stroke: color, strokeWidth: 3, strokeLinecap: "round" as const, vectorEffect: "non-scaling-stroke" as const };
  return (
    <svg
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full cursor-crosshair touch-none"
      role="img"
      aria-label="Draw here"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        live.current = [at(e)];
        setPath(live.current);
      }}
      onPointerMove={(e) => {
        const last = live.current.at(-1);
        if (!last) return;
        const p = at(e);
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.006) return;
        live.current = [...live.current, p].slice(0, 600);
        setPath(live.current);
      }}
      onPointerUp={end}
      onPointerCancel={() => ((live.current = []), setPath([]))}
    >
      {!a || !z ? null : tool === "pen" ? (
        <polyline points={path.map((p) => p.join(",")).join(" ")} {...line} />
      ) : tool === "circle" ? (
        <ellipse cx={(a[0] + z[0]) / 2} cy={(a[1] + z[1]) / 2} rx={Math.abs(z[0] - a[0]) / 2} ry={Math.abs(z[1] - a[1]) / 2} {...line} />
      ) : tool === "box" ? (
        <rect x={Math.min(a[0], z[0])} y={Math.min(a[1], z[1])} width={Math.abs(z[0] - a[0])} height={Math.abs(z[1] - a[1])} {...line} />
      ) : (
        <line x1={a[0]} y1={a[1]} x2={z[0]} y2={z[1]} {...line} />
      )}
    </svg>
  );
}
