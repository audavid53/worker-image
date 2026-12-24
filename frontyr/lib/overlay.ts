// The 2D layer's one renderer: the player and the export both call drawOverlays, so what the user
// sees over the video is exactly what is exported. Time decides everything; nothing is animated by the clock.
import { beatSpans, r2 } from "./directed";
import type { DirectedBeat, OverlayClip, OverlayPin, Project, SeenAt, TextItem } from "./types";
import { uid } from "./utils";

export const ENTER_SECONDS = 0.45;
export const EXIT_SECONDS = 0.35;

export const TEXT_STYLES: Record<TextItem["style"], { label: string; size: number; offset: [number, number]; sample: string }> = {
  title: { label: "Title", size: 0.075, offset: [0.5, 0.5], sample: "Your title" },
  caption: { label: "Caption", size: 0.042, offset: [0.5, 0.88], sample: "Your caption" },
  label: { label: "Label", size: 0.032, offset: [0.06, 0.1], sample: "Label" },
};

export function newOverlay(style: TextItem["style"], start: number, end: number): OverlayClip & { content: TextItem } {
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

/* ── Beats ── */

/** A clip placed in film time, with the path of the character it is pinned to: [seconds, x, y] in fractions of the frame, y NaN while out of sight. */
export type PlacedOverlay = OverlayClip & { follow?: [number, number, number][] };

const point = ([t, x, y, tall]: SeenAt): [number, number, number] => [t, (x + 1) / 2, tall > 0 && Math.abs(x) < 1.15 ? (1 - y) / 2 : NaN];

/** Everything on the 2D layer, in film time: the film's own titles and every beat's labels. */
export function filmOverlays(p: Project): PlacedOverlay[] {
  const beats = beatSpans(p).flatMap(({ beat: b, start }) => (b.overlays ?? []).filter((c) => c.start < b.seconds).map((c): PlacedOverlay => place(c, b, start)));
  return beats.length ? [...p.overlays, ...beats] : p.overlays;
}
export function place(c: OverlayClip, b: DirectedBeat, start: number): PlacedOverlay {
  const seen = c.pin.to === "subject" ? b.seen?.[c.pin.id] : undefined;
  return { ...c, start: r2(start + c.start), end: r2(start + Math.min(c.end, b.seconds)), ...(c.pin.to === "subject" ? { follow: (seen ?? []).map(point).map(([t, x, y]): [number, number, number] => [start + t, x, y]) } : {}) };
}

/** Where the followed character is at time t, or null while out of sight. */
export function followed(path: [number, number, number][], t: number): [number, number] | null {
  let i = path.findIndex((s) => s[0] >= t);
  if (i < 0) i = path.length - 1;
  if (i < 0) return null;
  const b = path[i];
  const a = path[Math.max(0, i - 1)];
  // Do not glide across a cut or in from out of sight.
  const jump = Math.hypot(b[1] - a[1], b[2] - a[2]) > 0.35;
  const u = b[0] > a[0] ? clamp01((t - a[0]) / (b[0] - a[0])) : 1;
  const s = jump || Number.isNaN(a[2] + b[2]) ? (u < 0.5 ? a : b) : [t, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  return Number.isNaN(s[2]) ? null : [s[1], s[2]];
}

/** The clip's pin on the frame at time t, or null when what it is pinned to is out of sight. */
export function anchor(c: PlacedOverlay, t: number): [number, number] | null {
  if (c.pin.to === "screen") return c.pin.offset;
  const at = followed(c.follow ?? [], t);
  return at && [at[0] + c.pin.offset[0], at[1] + c.pin.offset[1]];
}

/** Hang a clip on something else without moving it on the frame at time `t` (seconds of the beat). */
export function repin(c: OverlayClip, b: DirectedBeat, to: "screen" | { id: string }, t: number): OverlayPin {
  const now = anchor(place(c, b, 0), t) ?? [0.5, 0.3];
  if (to === "screen") return { to: "screen", offset: [r3(now[0]), r3(now[1])] };
  const at = followed((b.seen?.[to.id] ?? []).map(point), t);
  if (!at) return { to: "subject", id: to.id, offset: [0, -0.2] };
  // Words go just above the head; drawings stay where they were drawn.
  if (c.content.type === "text") {
    const s = b.seen![to.id].reduce((x, y) => (Math.abs(y[0] - t) < Math.abs(x[0] - t) ? y : x));
    return { to: "subject", id: to.id, offset: [0, r3(-Math.min(0.42, s[3] / 2 + 0.05))] };
  }
  return { to: "subject", id: to.id, offset: [r3(now[0] - at[0]), r3(now[1] - at[1])] };
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Change a clip wherever it lives. `fn` sees film time; a beat's clip is kept inside its beat. Returning false removes it. */
export function editOverlay(p: Project, id: string, fn: (c: OverlayClip) => void | false) {
  const own = p.overlays.findIndex((c) => c.id === id);
  if (own >= 0) {
    if (fn(p.overlays[own]) === false) p.overlays.splice(own, 1);
    return;
  }
  for (const { beat: b, start } of beatSpans(p)) {
    const i = b.overlays?.findIndex((c) => c.id === id) ?? -1;
    if (i < 0) continue;
    const c = b.overlays![i];
    [c.start, c.end] = [c.start + start, c.end + start];
    if (fn(c) === false) return void b.overlays!.splice(i, 1);
    c.start = r2(Math.min(b.seconds - 0.2, Math.max(0, c.start - start)));
    c.end = r2(Math.min(b.seconds, Math.max(c.start + 0.2, c.end - start)));
    return;
  }
}

/** Labels on a beat are read on a phone while things move, so they start larger. */
export const BEAT_LABEL = 1.6;

/** A free spot for another label: under the ones already on the frame. */
export function freeSpot(b: DirectedBeat, c: OverlayClip): [number, number] {
  const taken = (b.overlays ?? []).filter((x) => x.pin.to === "screen" && x.content.type === "text" && x.start < c.end && x.end > c.start).map((x) => x.pin.offset[1]);
  const x = c.pin.offset[0];
  let y = c.pin.offset[1];
  const step = y > 0.6 ? -0.1 : 0.1;
  while (taken.some((v) => Math.abs(v - y) < 0.08) && y + step > 0.05 && y + step < 0.95) y = r3(y + step);
  return [x, y];
}

/** A copy right beside the original. */
export function copyOverlay(p: Project, id: string) {
  const list = p.overlays.some((c) => c.id === id) ? p.overlays : p.directed?.find((b) => b.overlays?.some((c) => c.id === id))?.overlays;
  const c = list?.find((x) => x.id === id);
  if (!list || !c) return;
  const copy = structuredClone(c);
  copy.id = uid("ov");
  if (list === p.overlays) [copy.start, copy.end] = [c.end, c.end + (c.end - c.start)];
  else copy.pin.offset = [copy.pin.offset[0], copy.pin.offset[1] + (c.pin.offset[1] > 0.6 ? -0.09 : 0.09)];
  list.push(copy);
}

/**
 * The label a beat's plan asks for: the words in quotes, hung on the character it names. A plan without
 * quoted words is a description, not a label, so nothing is invented from it.
 */
export function planLabel(b: Pick<DirectedBeat, "overlay" | "seconds" | "who">, names: Record<string, string>): OverlayClip[] {
  const found = [...(b.overlay ?? "").matchAll(/[“"]([^”"]{1,80})[”"]/g)].map((m) => m[1].trim()).filter(Boolean).slice(0, 3);
  const rest = (b.overlay ?? "").replace(/[“"][^”"]*[”"]/g, " ").toLowerCase();
  const who = b.who.find((id) => names[id] && rest.includes(names[id].toLowerCase()));
  const style: TextItem["style"] = /\btitle\b/.test(rest) ? "title" : /\bcaption\b|\bsubtitle\b/.test(rest) ? "caption" : "label";
  return found.map((text, i) => {
    const c = newOverlay(style, r2(Math.min(0.4, b.seconds * 0.1) + i * 0.4), b.seconds);
    c.content.text = c.label = text;
    if (style === "label") c.content.size = BEAT_LABEL;
    if (who) c.pin = { to: "subject", id: who, offset: [0, -0.3 + i * 0.09] };
    else c.pin.offset = [c.pin.offset[0], c.pin.offset[1] + i * 0.09 * (style === "caption" ? -1 : 1)];
    return c;
  });
}

/* ── Sketch to finished drawing ── */

type P = [number, number];
const gap = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Redraw a hand-drawn line cleanly: nearly straight becomes straight, a closed round shape becomes an ellipse, the rest is smoothed. */
export function cleanPath(path: P[]): P[] {
  if (path.length < 3) return path;
  const a = path[0];
  const z = path[path.length - 1];
  const length = path.slice(1).reduce((n, p, i) => n + gap(p, path[i]), 0);
  const chord = gap(a, z);
  const off = Math.max(...path.map((p) => Math.abs((z[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (z[1] - a[1])) / Math.max(1e-6, chord)));
  if (chord > length * 0.9 && off < chord * 0.08) return [a, z];
  if (chord < length * 0.18 && length > 0.12) {
    const xs = path.map((p) => p[0]);
    const ys = path.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const [cx, cy, rx, ry] = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2];
    const round = path.map((p) => Math.hypot((p[0] - cx) / Math.max(1e-6, rx), (p[1] - cy) / Math.max(1e-6, ry)));
    if (round.every((d) => d > 0.78 && d < 1.2)) return Array.from({ length: 41 }, (_, i): P => [r3(cx + rx * Math.cos((i / 40) * 2 * Math.PI)), r3(cy + ry * Math.sin((i / 40) * 2 * Math.PI))]);
  }
  // Drop jitter, then cut the corners twice.
  let q = path.filter((p, i) => !i || i === path.length - 1 || gap(p, path[i - 1]) > 0.004);
  q = q.map((p, i) => (i && i < q.length - 1 ? [(q[i - 1][0] + p[0] * 2 + q[i + 1][0]) / 4, (q[i - 1][1] + p[1] * 2 + q[i + 1][1]) / 4] : p));
  for (let k = 0; k < 2; k++) q = [q[0], ...q.slice(1).flatMap((p, i): P[] => [[q[i][0] * 0.75 + p[0] * 0.25, q[i][1] * 0.75 + p[1] * 0.25], [q[i][0] * 0.25 + p[0] * 0.75, q[i][1] * 0.25 + p[1] * 0.75]]), q[q.length - 1]];
  return q.map(([x, y]) => [r3(x), r3(y)]);
}

/** Turn a sketch into part of the film. */
export function finishSketch(c: OverlayClip) {
  c.role = "final";
  c.enter = "draw-on";
  if (c.content.type === "strokes") c.content.paths = c.content.paths.map(cleanPath);
}

/* ── Drawing ── */

/** Draw as much of each path as `reveal` allows. */
function drawPaths(g: CanvasRenderingContext2D, paths: P[][], reveal: number) {
  const total = paths.reduce((n, p) => n + p.slice(1).reduce((m, q, i) => m + gap(q, p[i]), 0), 0);
  let left = total * reveal;
  for (const p of paths) {
    if (left <= 0 && reveal < 1) return;
    g.beginPath();
    g.moveTo(...p[0]);
    if (p.length === 1) g.lineTo(p[0][0] + 0.1, p[0][1]);
    for (let i = 1; i < p.length; i++) {
      const d = gap(p[i], p[i - 1]);
      if (reveal < 1 && d > left) {
        const u = d ? Math.max(0, left) / d : 0;
        g.lineTo(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u);
        left = 0;
        break;
      }
      g.lineTo(...p[i]);
      left -= d;
    }
    g.stroke();
  }
}

/** A shape as lines, in pixels. */
function shapePaths(shape: "arrow" | "circle" | "box", x: number, y: number, dx: number, dy: number, size: number): P[][] {
  if (shape === "box") return [[[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy], [x, y]]];
  if (shape === "circle") return [Array.from({ length: 49 }, (_, i): P => [x + dx / 2 + (dx / 2) * Math.cos((i / 48) * 2 * Math.PI), y + dy / 2 + (dy / 2) * Math.sin((i / 48) * 2 * Math.PI)])];
  const a = Math.atan2(dy, dx);
  const h = Math.min(size * 7, Math.hypot(dx, dy) * 0.5);
  const tip: P = [x + dx, y + dy];
  return [[[x, y], tip], [[tip[0] - h * Math.cos(a - 0.5), tip[1] - h * Math.sin(a - 0.5)], tip, [tip[0] - h * Math.cos(a + 0.5), tip[1] - h * Math.sin(a + 0.5)]]];
}

/**
 * Draw every finished overlay that is on screen at time t. Sketches are guides: they are drawn only
 * where `sketches` is asked for (the Direct screen), never in the player's film or the export.
 */
export function drawOverlays(g: CanvasRenderingContext2D, overlays: PlacedOverlay[], t: number, W: number, H: number, fontFamily = "system-ui, sans-serif", sketches = false) {
  for (const c of overlays) {
    const sketch = c.role === "sketch";
    if (sketch && !sketches) continue;
    const pose = sketch ? (t >= c.start && t < c.end ? { alpha: 0.85, scale: 1, reveal: 1 } : null) : overlayPose(c, t);
    if (!pose || pose.alpha <= 0) continue;
    const at = anchor(c, t);
    if (!at) continue;
    if (c.content.type !== "text") {
      const line = Math.min(W, H * 1.2) * 0.009;
      g.save();
      g.globalAlpha = pose.alpha;
      g.lineCap = g.lineJoin = "round";
      if (sketch) g.setLineDash([line * 2.4, line * 2]);
      const [x, y] = [at[0] * W, at[1] * H];
      const paths = c.content.type === "strokes" ? c.content.paths.map((p) => p.map(([a, b]): P => [x + a * W, y + b * H])) : shapePaths(c.content.shape, x, y, c.content.to[0] * W, c.content.to[1] * H, line);
      // A dark edge keeps the line readable over any picture.
      for (const [width, color] of [[line * 1.7, "rgba(0,0,0,0.35)"], [line, c.content.color]] as const) {
        g.lineWidth = width;
        g.strokeStyle = color;
        drawPaths(g, paths, pose.reveal);
      }
      g.restore();
      continue;
    }
    const { text, style, color } = c.content;
    const size = Math.min(W, H * 1.2) * TEXT_STYLES[style].size * (c.content.size ?? 1);
    const hangs = c.pin.to === "subject";
    const chip = style === "label";
    const left = chip && !hangs;
    const x = Math.min(0.96, Math.max(0.04, at[0])) * W;
    const y = at[1] * H;
    g.save();
    g.font = `800 ${size}px ${fontFamily}`;
    g.textBaseline = "middle";
    g.textAlign = "left";
    const pad = style === "title" ? 0 : size * 0.6;
    const room = left ? W * 0.94 - x : hangs ? W * 0.7 : 2 * Math.min(x, W - x) - W * 0.08;
    const lines = wrapText(text, Math.max(size * 2, room - pad * 2), (s) => g.measureText(s).width);
    const lineH = size * (style === "title" ? 1.08 : 1.3);
    const widths = lines.map((l) => g.measureText(l).width);
    const w = Math.max(...widths) + pad * 2;
    const h = lines.length * lineH + pad * 0.6;
    // Keep the whole block inside the frame, however many lines it takes.
    const cy = Math.min(Math.max(y, h / 2 + H * 0.03), Math.max(H / 2, H - h / 2 - H * 0.03));
    const cx = left ? x + w / 2 : hangs ? Math.min(Math.max(x, w / 2 + W * 0.03), W - w / 2 - W * 0.03) : x;
    g.globalAlpha = pose.alpha;
    if (hangs && chip) {
      // A short line shows who the label is about, even when it was pushed back into the frame.
      const [tx, ty] = [(at[0] - c.pin.offset[0]) * W, (at[1] - c.pin.offset[1] * 0.15) * H];
      if (Math.abs(ty - cy) > h * 0.6) {
        g.strokeStyle = color;
        g.lineWidth = size * 0.14;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(cx, cy + Math.sign(ty - cy) * h * 0.5);
        g.lineTo(tx, ty);
        g.stroke();
      }
    }
    g.translate(cx, cy);
    g.scale(pose.scale, pose.scale);
    if (style === "title") {
      g.shadowColor = "rgba(0,0,0,0.45)";
      g.shadowBlur = size * 0.3;
    } else {
      g.fillStyle = chip ? color : "rgba(0,0,0,0.6)";
      g.beginPath();
      g.roundRect(-w / 2, -h / 2, w, h, Math.min(h / 2, size * 0.6));
      g.fill();
    }
    g.fillStyle = chip ? (color === "#ffffff" ? "#16210c" : "#ffffff") : color;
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

/* ── The video prompt ── */

/** Which part of the frame a finished clip covers, in words a video model follows. */
export function coveredArea(c: PlacedOverlay): string | null {
  if (c.role !== "final" || c.pin.to !== "screen") return null;
  let [x, y] = c.pin.offset;
  if (c.content.type === "shape") [x, y] = [x + c.content.to[0] / 2, y + c.content.to[1] / 2];
  if (c.content.type === "strokes") {
    const all = c.content.paths.flat();
    if (!all.length) return null;
    [x, y] = [x + all.reduce((n, p) => n + p[0], 0) / all.length, y + all.reduce((n, p) => n + p[1], 0) / all.length];
  } else if (c.content.type === "text" && c.content.style !== "label") x = 0.5;
  const v = y < 0.36 ? "upper" : y > 0.64 ? "lower" : "middle";
  const wide = c.content.type === "text" && c.content.style !== "label";
  return wide ? `the ${v} third of the frame` : `the ${v} ${x < 0.4 ? "left" : x > 0.6 ? "right" : "centre"} of the frame`;
}
