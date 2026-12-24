"use client";
// The app's side of the sealed frame. Scene code never runs in this page: it is handed to a worker
// inside a sandboxed frame, and only pictures and numbers come back. If the frame stops answering
// it is thrown away and a new one started, so a bad scene cannot freeze the app.
import type { SceneReport, SceneSpec } from "./protocol";

const TIMEOUT = { load: 12_000, frame: 6_000, report: 30_000, sheet: 45_000 } as const;
type Op = keyof typeof TIMEOUT;

interface Link {
  port: MessagePort;
  frame: HTMLIFrameElement;
  sent: Set<string>;
  waiting: Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>;
}

let source: Promise<string> | null = null;
let link: Promise<Link> | null = null;
let n = 0;

async function open(): Promise<Link> {
  source ??= fetch("/scene/worker.js").then((r) => {
    if (!r.ok) throw new Error("The scene player could not be loaded.");
    return r.text();
  });
  const code = await source.catch((e) => {
    source = null;
    throw e;
  });
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.title = "Scene player";
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;width:2px;height:2px;left:0;bottom:0;border:0;opacity:0;pointer-events:none";
  frame.src = "/scene/frame.html";
  return new Promise<Link>((resolve, reject) => {
    const timer = setTimeout(() => {
      frame.remove();
      removeEventListener("message", hello);
      reject(new Error("The scene player did not start. This browser may not support it."));
    }, 15_000);
    const hello = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || e.data !== "scene-frame-ready") return;
      removeEventListener("message", hello);
      const ch = new MessageChannel();
      const l: Link = { port: ch.port1, frame, sent: new Set(), waiting: new Map() };
      ch.port1.onmessage = (m) => {
        const d = m.data as { ready?: boolean; id?: number; ok?: unknown; error?: string };
        if (d.ready) {
          clearTimeout(timer);
          return resolve(l);
        }
        const w = l.waiting.get(d.id!);
        if (!w) return;
        l.waiting.delete(d.id!);
        clearTimeout(w.timer);
        if (d.error !== undefined) w.fail(new Error(String(d.error).slice(0, 400)));
        else w.ok(d.ok);
      };
      // The frame's origin is opaque, so there is no origin to name here; the source check above picks the window.
      frame.contentWindow!.postMessage({ worker: code }, "*", [ch.port2]);
    };
    addEventListener("message", hello);
    document.body.append(frame);
  });
}

function kill(l: Link, why: string) {
  link = null;
  l.port.close();
  l.frame.remove();
  for (const w of l.waiting.values()) {
    clearTimeout(w.timer);
    w.fail(new Error(why));
  }
  l.waiting.clear();
}

async function call<T>(op: Op, key: string, spec: SceneSpec, extra: Record<string, unknown> = {}): Promise<T> {
  link ??= open();
  const l = await link.catch((e) => {
    link = null;
    throw e;
  });
  return new Promise<T>((ok, fail) => {
    const id = ++n;
    const timer = setTimeout(() => kill(l, "The scene took too long and was stopped."), TIMEOUT[op]);
    l.waiting.set(id, { ok: ok as (v: unknown) => void, fail, timer });
    l.port.postMessage({ id, op, key, spec, ...extra });
  });
}

export const checkScene = (key: string, spec: SceneSpec) => call<true>("load", key, spec);
export const drawScene = (key: string, spec: SceneSpec, t: number, w: number, h: number) => call<ImageBitmap>("frame", key, spec, { t, w, h });
export const reportScene = (key: string, spec: SceneSpec) => call<SceneReport>("report", key, spec);
export async function sheetScene(key: string, spec: SceneSpec, count = 8): Promise<{ strip: string; top: string }> {
  const r = await call<{ strip: ArrayBuffer; top: ArrayBuffer }>("sheet", key, spec, { count });
  const url = (b: ArrayBuffer) =>
    new Promise<string>((ok, fail) => {
      const f = new FileReader();
      f.onload = () => ok(String(f.result));
      f.onerror = () => fail(f.error);
      f.readAsDataURL(new Blob([b], { type: "image/jpeg" }));
    });
  return { strip: await url(r.strip), top: await url(r.top) };
}
