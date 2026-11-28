import type { Blockout } from "@/lib/types";

/** Flat SVG silhouette of a block-out (cheap enough to show many in a carousel). */
export function BlockoutGlyph({ b, className }: { b: Blockout; className?: string }) {
  const robot = b.kind === "robot";
  const w = b.build === "slim" ? 0.8 : b.build === "stocky" ? 1.25 : 1;
  const tw = 26 * w;
  const r = robot ? 3 : 10;
  const eyes = Math.max(0, Math.min(5, b.eyes));
  return (
    <svg viewBox="0 0 100 130" className={className} aria-hidden>
      <ellipse cx="50" cy="124" rx="26" ry="4" fill="#000" opacity=".08" />
      <rect x={50 - tw / 2 + 2} y="78" width={tw * 0.36} height="44" rx={robot ? 2 : 6} fill={b.color} />
      <rect x={50 + tw / 2 - 2 - tw * 0.36} y="78" width={tw * 0.36} height="44" rx={robot ? 2 : 6} fill={b.color} />
      <rect x={50 - tw / 2 - 9} y="44" width="8" height="40" rx={robot ? 2 : 4} fill={b.color} />
      <rect x={50 + tw / 2 + 1} y="44" width="8" height="40" rx={robot ? 2 : 4} fill={b.color} />
      <rect x={50 - tw / 2} y="40" width={tw} height="44" rx={b.body === "box" ? 4 : r} fill={b.color} />
      <rect x={50 - tw / 2} y="76" width={tw} height="5" fill={b.accent} />
      {b.head === "box" ? <rect x="34" y="6" width="32" height="32" rx="5" fill={b.color} /> : <circle cx="50" cy="22" r="17" fill={b.color} />}
      {Array.from({ length: eyes }, (_, i) => (
        <circle key={i} cx={50 + (i - (eyes - 1) / 2) * 8} cy="22" r={eyes === 1 ? 4.5 : 3} fill={robot ? b.accent : "#1f2937"} />
      ))}
    </svg>
  );
}
