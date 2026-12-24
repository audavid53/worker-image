// The 2D layer's one renderer: the player and the export both call drawOverlays, so what the user
// sees over the video is exactly what is exported. Time decides everything; nothing is animated by the clock.
import type { OverlayClip, TextItem } from "./types";
import { uid } from "./utils";

export const ENTER_SECONDS = 0.45;
export const EXIT_SECONDS = 0.35;

export const TEXT_STYLES: Record<TextItem["style"], { label: string; size: number; offset: [number, number]; sample: string }> = {
  title: { label: "Title", size: 0.075, offset: [0.5, 0.5], sample: "Your title" },
  caption: { label: "Caption", size: 0.042, offset: [0.5, 0.88], sample: "Your caption" },
  label: { label: "Label", size: 0.032, offset: [0.06, 0.1], sample: "Label" },
};

export function newOverlay(style: TextItem["style"], start: number, end: number): OverlayClip {
  const s = TEXT_STYLES[style];
  return {
    id: uid("ov"),
    trackId: "t-2d",
    kind: "overlay",
    role: "final",
    start,
    end,
    label: s.sample,
    content: { type: "text", text: s.sample, style, color: style === "label" ? "#7ab82b" : "#ffffff" },
    pin: { to: "screen", offset: [...s.offset] },
    enter: style === "title" ? "pop" : "fade",
    exit: "fade",
  };
}

export interface OverlayPose {
  alpha: number;
  scale: number;
  /** How much of the text is written on, 0..1. */
  reveal: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Ease out with a small overshoot. */
const back = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;

/** How a clip looks at time t, or null when it is off screen. Short clips squeeze both moves to fit. */
export function overlayPose(c: Pick<OverlayClip, "start" | "end" | "enter" | "exit">, t: number): OverlayPose | null {
  if (t < c.start || t >= c.end) return null;
  const half = (c.end - c.start) / 2;
  const p = clamp01((t - c.start) / Math.min(ENTER_SECONDS, half));
  const out = c.exit === "fade" ? clamp01((c.end - t) / Math.min(EXIT_SECONDS, half)) : 1;
  return {
    alpha: (c.enter === "fade" ? p : c.enter === "pop" ? clamp01(p * 2) : 1) * out,
    scale: c.enter === "pop" ? 0.7 + 0.3 * back(p) : 1,
    // Writing takes as long as the words need, up to half the clip.
    reveal: c.enter === "draw-on" ? clamp01((t - c.start) / Math.min(1.4, half)) : 1,
  };
}

/** Break text to fit a width: typed line breaks are kept, and a word too long for a line is split. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      while (measure(word) > maxWidth && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && measure(word.slice(0, n)) > maxWidth) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

/** Draw every finished overlay that is on screen at time t. Sketches are guides and are never drawn here. */
export function drawOverlays(g: CanvasRenderingContext2D, overlays: OverlayClip[], t: number, W: number, H: number, fontFamily = "system-ui, sans-serif") {
  for (const c of overlays) {
    const pose = c.role === "final" ? overlayPose(c, t) : null;
    if (!pose || pose.alpha <= 0) continue;
    const { text, style, color } = c.content;
    const size = Math.min(W, H * 1.2) * TEXT_STYLES[style].size;
    const left = style === "label";
    const x = c.pin.offset[0] * W;
    const y = c.pin.offset[1] * H;
    g.save();
    g.font = `800 ${size}px ${fontFamily}`;
    g.textBaseline = "middle";
    g.textAlign = "left";
    const pad = style === "title" ? 0 : size * 0.6;
    const room = left ? W * 0.94 - x : 2 * Math.min(x, W - x) - W * 0.08;
    const lines = wrapText(text, Math.max(size * 2, room - pad * 2), (s) => g.measureText(s).width);
    const lineH = size * (style === "title" ? 1.08 : 1.3);
    const widths = lines.map((l) => g.measureText(l).width);
    const w = Math.max(...widths) + pad * 2;
    const h = lines.length * lineH + pad * 0.6;
    // Keep the whole block inside the frame, however many lines it takes.
    const cy = Math.min(Math.max(y, h / 2 + H * 0.03), Math.max(H / 2, H - h / 2 - H * 0.03));
    const cx = left ? x + w / 2 : x;
    g.globalAlpha = pose.alpha;
    g.translate(cx, cy);
    g.scale(pose.scale, pose.scale);
    if (style === "title") {
      g.shadowColor = "rgba(0,0,0,0.45)";
      g.shadowBlur = size * 0.3;
    } else {
      g.fillStyle = left ? color : "rgba(0,0,0,0.6)";
      g.beginPath();
      g.roundRect(-w / 2, -h / 2, w, h, Math.min(h / 2, size * 0.6));
      g.fill();
    }
    g.fillStyle = left ? "#ffffff" : color;
    let budget = Math.ceil(pose.reveal * lines.reduce((n, l) => n + l.length, 0));
    lines.forEach((line, i) => {
      const shown = line.slice(0, Math.max(0, budget));
      budget -= line.length;
      // The start stays put while a line is written on.
      if (shown) g.fillText(shown, left ? -w / 2 + pad : -widths[i] / 2, (i - (lines.length - 1) / 2) * lineH);
    });
    g.restore();
  }
}
