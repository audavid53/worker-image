"use client";
// In-browser recorder: plays the preview in real time and records what's on screen (generated
// video or 3D previz), the 2D layer, and the music/video audio, into a video file.
// Used for "capture previz" (motion reference for the video model) and for the final export.
import { useEditor } from "@/lib/editor-store";
import { drawOverlays } from "@/lib/overlay";
import type { OverlayClip } from "@/lib/types";

let ctx: AudioContext | null = null;
let bus: GainNode | null = null;
const connected = new WeakSet<HTMLMediaElement>();

/** Route a media element through one shared audio bus (so it can be recorded, and stays audible). */
export function attachToBus(el: HTMLMediaElement) {
  if (connected.has(el) || typeof window === "undefined") return;
  try {
    ctx ??= new AudioContext();
    if (!bus) {
      bus = ctx.createGain();
      bus.connect(ctx.destination);
    }
    ctx.createMediaElementSource(el).connect(bus);
    connected.add(el);
  } catch {
    /* cross-origin media without CORS: it still plays, it just can't be recorded */
  }
}

export function pickMime(): string {
  const options = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return options.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "video/webm";
}

/** The app's own typeface, as the page loaded it (next/font gives it a generated name). */
export const overlayFont = () => getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
/** Canvas text does not wait for web fonts, so load the weight titles use before drawing. */
export const loadOverlayFont = () => document.fonts.load(`800 24px ${overlayFont()}`).then(() => {}, () => {});

function drawCover(g: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, W: number, H: number) {
  if (!sw || !sh) return;
  const k = Math.max(W / sw, H / sh);
  const w = sw * k;
  const h = sh * k;
  g.drawImage(src, (W - w) / 2, (H - h) / 2, w, h);
}

export interface RecordOptions {
  container: HTMLElement;
  from: number;
  to: number;
  width: number;
  aspect: number;
  /** The 2D layer, drawn over the picture. Leave it out when capturing the block-out for a video model. */
  overlays?: OverlayClip[];
  audio?: boolean;
  forcePreviz?: boolean;
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
}

export async function recordPreview(o: RecordOptions): Promise<{ blob: Blob; firstFrame: string; mime: string }> {
  const W = Math.round(o.width / 2) * 2;
  const H = Math.round(W / o.aspect / 2) * 2;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  await loadOverlayFont();
  const font = overlayFont();
  const ed = useEditor.getState();
  ed.setPlaying(false);
  if (o.forcePreviz) ed.setPrevizRender(true);
  ed.setT(o.from);
  await new Promise((r) => setTimeout(r, 400));
  // AI-built scenes are drawn in another process: wait until the first picture asked for has arrived.
  for (let i = 0; i < 80; i++) {
    const c = o.container.querySelector<HTMLCanvasElement>("canvas[data-scene]");
    if (!c || Math.abs(Number(c.dataset.t ?? -1) - o.from) < 0.02) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  const tracks: MediaStreamTrack[] = [...canvas.captureStream(30).getVideoTracks()];
  let dest: MediaStreamAudioDestinationNode | null = null;
  if (o.audio && ctx && bus) {
    await ctx.resume().catch(() => {});
    dest = ctx.createMediaStreamDestination();
    bus.connect(dest);
    tracks.push(...dest.stream.getAudioTracks());
  }
  const mime = pickMime();
  const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  let firstFrame = "";

  const done = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
  rec.start(250);
  useEditor.getState().setPlaying(true);

  await new Promise<void>((resolve) => {
    const frame = () => {
      const t = useEditor.getState().t;
      g.fillStyle = "#000";
      g.fillRect(0, 0, W, H);
      const video = o.forcePreviz ? null : (o.container.querySelector('video[data-active="true"]') as HTMLVideoElement | null);
      const gl = o.container.querySelector("canvas:not([data-overlay])") as HTMLCanvasElement | null;
      if (video && video.readyState >= 2) drawCover(g, video, video.videoWidth, video.videoHeight, W, H);
      else if (gl) drawCover(g, gl, gl.width, gl.height, W, H);
      if (o.overlays) drawOverlays(g, o.overlays, t, W, H, font);
      if (!firstFrame) firstFrame = canvas.toDataURL("image/jpeg", 0.85);
      o.onProgress?.(Math.min(1, (t - o.from) / Math.max(0.01, o.to - o.from)));
      const stopped = !useEditor.getState().playing;
      if (t >= o.to - 0.02 || o.signal?.aborted || stopped) return resolve();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  useEditor.getState().setPlaying(false);
  if (o.forcePreviz) useEditor.getState().setPrevizRender(false);
  rec.stop();
  await done;
  if (dest && bus) bus.disconnect(dest);
  return { blob: new Blob(chunks, { type: mime.split(";")[0] }), firstFrame, mime: mime.split(";")[0] };
}
