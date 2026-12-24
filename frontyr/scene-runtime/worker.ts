// Runs scene code, and nothing else. This worker lives inside a sandboxed frame with an opaque
// origin and a policy that allows no connections, so scene code has no network, no cookies, no
// storage and no page. The app talks to it over one MessagePort, and can end it at any moment.
import * as THREE from "three";
import { makeKit, type V3 } from "./kit";
import type { FrameSample, SceneReport, SceneSpec } from "../lib/scene/protocol";

const LIMITS = { triangles: 400_000, objects: 6000, buildMs: 4000 };
const HIDDEN = ["self", "window", "globalThis", "postMessage", "close", "fetch", "XMLHttpRequest", "WebSocket", "WebTransport", "EventSource", "importScripts", "Worker", "navigator", "caches", "indexedDB", "BroadcastChannel", "setTimeout", "setInterval", "requestAnimationFrame", "queueMicrotask", "performance", "Date", "crypto", "OffscreenCanvas"];

const seeded = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Scene code is a function body. It sees `ctx` and plain language features only. */
function run(code: string, ctx: Record<string, unknown>, rand: () => number) {
  const M = Object.create(null) as Record<string, unknown>;
  for (const k of Object.getOwnPropertyNames(Math)) M[k] = (Math as unknown as Record<string, unknown>)[k];
  M.random = rand;
  const names = Object.keys(ctx);
  // Hidden names are parameters without a value, so using one fails with a clear message.
  const fn = new Function(...names, "Math", ...HIDDEN, `"use strict";\n${code}`);
  return fn(...names.map((n) => ctx[n]), M) as unknown;
}

interface Built {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  subjects: Record<string, THREE.Object3D>;
  solids: { name: string; box: THREE.Box3 }[];
  update: (t: number) => void;
  spec: SceneSpec;
  cues: SceneReport["cues"];
  controls: SceneReport["controls"];
  triangles: number;
  dispose: () => void;
}

/** A moment where the camera is suddenly somewhere else: by how much, and how long there is to spread it. */
interface Snap {
  t: number;
  by: THREE.Vector3;
  turn: THREE.Quaternion;
  fov: number;
  spread: number;
}

/** Sixty looks a second. A snap is a step far bigger than the steps around it, so a fast move is not one. */
function findSnaps(camera: THREE.PerspectiveCamera, update: (t: number) => void, seconds: number): Snap[] {
  const n = Math.min(3600, Math.round(seconds * 60));
  const poses = Array.from({ length: n + 1 }, (_, i) => {
    update((seconds * i) / n);
    return { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov };
  });
  const steps = poses.slice(1).map((z, i) => ({ d: z.p.distanceTo(poses[i].p), r: z.q.angleTo(poses[i].q) }));
  const calm = (i: number, k: "d" | "r") => Math.max(steps[i - 1]?.[k] ?? 0, steps[i + 1]?.[k] ?? 0);
  const at = steps.flatMap((s, i) => ((s.d > 0.12 && s.d > calm(i, "d") * 3) || (s.r > 0.05 && s.r > calm(i, "r") * 3) ? [i] : []));
  return at.map((i, k) => {
    const [x, z] = [poses[i], poses[i + 1]];
    const t = (seconds * (i + 0.5)) / n;
    // Neighbouring snaps share the time between them, so their corrections never overlap.
    const room = Math.min(t - (k ? (seconds * (at[k - 1] + 0.5)) / n : 0), (k + 1 < at.length ? (seconds * (at[k + 1] + 0.5)) / n : seconds) - t);
    return { t, by: z.p.clone().sub(x.p), turn: z.q.clone().multiply(x.q.clone().invert()), fov: z.fov - x.fov, spread: Math.max(0.05, Math.min(0.6, room / 2)) };
  });
}

/** Half the difference is made up before the snap and half after, so the camera glides through it. */
function smooth(camera: THREE.PerspectiveCamera, s: Snap, t: number) {
  const x = 1 - Math.abs(t - s.t) / s.spread;
  if (x <= 0) return;
  const k = (x * x * (3 - 2 * x)) / 2;
  const after = t >= s.t;
  camera.position.addScaledVector(s.by, after ? -k : k);
  camera.quaternion.premultiply(new THREE.Quaternion().slerp(after ? s.turn.clone().invert() : s.turn, k));
  camera.fov += after ? -k * s.fov : k * s.fov;
}

export function build(spec: SceneSpec): Built {
  const began = performance.now();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#e8eef0");
  const worldGroup = new THREE.Group();
  const actors = new THREE.Group();
  scene.add(worldGroup, actors);
  const camera = new THREE.PerspectiveCamera(46, spec.aspect, 0.05, 600);
  camera.position.set(0, 1.6, 6);
  const sun = new THREE.DirectionalLight("#ffffff", 2.4);
  sun.position.set(6, 12, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 0.5, far: 50 });
  const sky = new THREE.HemisphereLight("#ffffff", "#8a9188", 1.5);
  scene.add(sun, sun.target, sky);

  const solids: Built["solids"] = [];
  const { kit, use: target } = makeKit(worldGroup, spec.aspect, solids);
  const rand = seeded(spec.seed);
  const lights = { sun, sky };
  if (spec.world.trim()) {
    try {
      run(spec.world, { THREE, scene, world: worldGroup, kit, lights }, rand);
    } catch (e) {
      throw new Error(`Set code: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  target(actors);

  const cues: SceneReport["cues"] = [];
  const controls: SceneReport["controls"] = [];
  const ctx = {
    THREE,
    scene,
    camera,
    kit,
    lights,
    rand,
    solids,
    seconds: spec.built,
    aspect: spec.aspect,
    cast: spec.cast,
    start: spec.start ?? {},
    lines: spec.lines,
    cue: (id: string, o: { track?: string; who?: string; label?: string; start?: number; end?: number }) => {
      if (cues.length >= 60) throw new Error("At most 60 cues in one beat.");
      if (cues.some((c) => c.id === id)) throw new Error(`Two cues are called "${id}".`);
      const [start, end] = spec.cues[id] ?? [Number(o.start ?? 0), Number(o.end ?? spec.built)];
      if (!(end > start)) throw new Error(`Cue "${id}" must end after it starts.`);
      cues.push({ id: String(id).slice(0, 40), track: String(o.track ?? "action"), who: o.who ? String(o.who) : undefined, label: String(o.label ?? id).slice(0, 120), start, end });
      return { start, end, u: (t: number) => Math.min(1, Math.max(0, (t - start) / (end - start))), on: (t: number) => t >= start && t < end };
    },
    slider: (id: string, label: string, min: number, max: number, value: number) => {
      if (controls.length >= 6) throw new Error("At most 6 sliders in one beat.");
      const v = Math.min(max, Math.max(min, spec.values[id] ?? value));
      controls.push({ id: String(id).slice(0, 40), label: String(label).slice(0, 40), min: Number(min), max: Number(max), value: v });
      return v;
    },
  };
  const out = run(spec.code, ctx, rand) as { subjects?: Record<string, THREE.Object3D>; update?: (t: number) => void } | undefined;
  if (!out || typeof out.update !== "function") throw new Error("The scene must return { subjects, update }.");
  const subjects = out.subjects ?? {};
  for (const [id, o] of Object.entries(subjects)) if (!(o instanceof THREE.Object3D)) throw new Error(`Subject "${id}" is not a THREE object.`);
  const lost = spec.need.filter((id) => !subjects[id]);
  if (lost.length) throw new Error(`These subjects are missing from "subjects": ${lost.join(", ")}.`);

  const user = out.update;
  const [a, b] = spec.window ?? [0, spec.built];
  // The beat's length can change without new code: its time is stretched to fit.
  // What the code last set, before any smoothing: code that sets the lens once must find it as it left it.
  const raw = { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov };
  let snaps: Snap[] = [];
  const update = (t: number) => {
    camera.position.copy(raw.p);
    camera.quaternion.copy(raw.q);
    camera.fov = raw.fov;
    // Just short of the end: a cue that runs to the last second is still on in the last frame.
    user(Math.min(b - 1e-6, Math.max(a, a + (t * (b - a)) / spec.seconds)));
    raw.p.copy(camera.position);
    raw.q.copy(camera.quaternion);
    raw.fov = camera.fov;
    for (const s of snaps) smooth(camera, s, t);
    camera.aspect = spec.aspect;
    camera.updateProjectionMatrix();
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
  };
  update(0);
  if (spec.oneTake) snaps = findSnaps(camera, update, spec.seconds);
  update(0);

  let objects = 0;
  let triangles = 0;
  scene.traverse((o) => {
    objects++;
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    triangles += ((g.index?.count ?? g.attributes.position?.count ?? 0) / 3) * (m.isInstancedMesh ? m.count : 1);
  });
  if (triangles > LIMITS.triangles) throw new Error(`The scene is too heavy: ${Math.round(triangles)} triangles, the limit is ${LIMITS.triangles}.`);
  if (objects > LIMITS.objects) throw new Error(`The scene is too heavy: ${objects} objects, the limit is ${LIMITS.objects}.`);
  if (performance.now() - began > LIMITS.buildMs) throw new Error("The scene takes too long to build.");
  return {
    scene,
    camera,
    subjects,
    solids,
    update,
    spec,
    cues,
    controls,
    triangles: Math.round(triangles),
    dispose: () =>
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        for (const x of [m.material].flat()) x?.dispose();
      }),
  };
}

/* ───────────────────────── Measuring ───────────────────────── */

const box = new THREE.Box3();
const v = new THREE.Vector3();
const round = (n: number, k = 1000) => Math.round(n * k) / k;
const triple = (p: THREE.Vector3): V3 => [round(p.x), round(p.y), round(p.z)];

function shown(o: THREE.Object3D) {
  for (let x: THREE.Object3D | null = o; x; x = x.parent) if (!x.visible) return false;
  return true;
}

function sample(b: Built, t: number, rays: THREE.Raycaster): FrameSample {
  b.update(t);
  const cam = b.camera;
  const dir = cam.getWorldDirection(new THREE.Vector3());
  const eye = cam.getWorldPosition(new THREE.Vector3());
  const out: FrameSample = { t: round(t), cam: { p: triple(eye), d: triple(dir), fov: round(cam.fov, 10) }, s: {} };
  const boxes = new Map<string, THREE.Box3>();
  for (const [id, o] of Object.entries(b.subjects)) {
    box.setFromObject(o);
    if (box.isEmpty()) continue;
    boxes.set(id, box.clone());
  }
  for (const [id, bb] of boxes) {
    const o = b.subjects[id];
    const c = bb.getCenter(new THREE.Vector3());
    const size = bb.getSize(new THREE.Vector3());
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    let front = 0;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
      const depth = v.clone().sub(eye).dot(dir);
      if (depth < 0.05) continue;
      front++;
      v.project(cam);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const mid = c.clone().project(cam);
    const depth = c.clone().sub(eye).dot(dir);
    // Seen: rays from the camera to the middle, the top and the lower part reach it first.
    let seen = 0;
    if (shown(o) && depth > 0)
      for (const f of [0.5, 0.88, 0.2]) {
        const target = new THREE.Vector3(c.x, bb.min.y + size.y * f, c.z);
        const to = target.clone().sub(eye);
        const dist = to.length();
        rays.set(eye, to.normalize());
        rays.far = dist;
        const hit = rays.intersectObjects(b.scene.children, true).find((h) => (h.object as THREE.Mesh).isMesh && shown(h.object) && !((h.object as THREE.Mesh).material as THREE.Material)?.transparent);
        let own = !hit || hit.distance > dist - Math.max(size.x, size.z) * 0.75;
        for (let p: THREE.Object3D | null = hit?.object ?? null; p && !own; p = p.parent) own = p === o;
        if (own) seen++;
      }
    const q = o.getWorldQuaternion(new THREE.Quaternion());
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    out.s[id] = {
      p: [round((bb.min.x + bb.max.x) / 2), round(bb.min.y), round((bb.min.z + bb.max.z) / 2)],
      o: triple(o.getWorldPosition(new THREE.Vector3())),
      ry: round(Math.atan2(fwd.x, fwd.z) * (180 / Math.PI), 10),
      h: round(size.y),
      x: depth > 0 ? round(mid.x) : 9,
      y: depth > 0 ? round(mid.y) : 9,
      tall: front ? round((y1 - y0) / 2) : 0,
      wide: front ? round((x1 - x0) / 2) : 0,
      depth: round(depth),
      seen: round(seen / 3, 100),
    };
  }
  // Problems a still can hide.
  const hits: string[] = [];
  for (const [id, bb] of boxes) {
    if (!shown(b.subjects[id])) continue;
    if (bb.containsPoint(eye)) hits.push(`camera inside ${id}`);
    const body = bb.clone().expandByScalar(-Math.min(0.12, bb.getSize(v).length() * 0.08));
    for (const s of b.solids) {
      if (!body.intersectsBox(s.box)) continue;
      const i = body.clone().intersect(s.box).getSize(new THREE.Vector3());
      if (Math.min(i.x, i.z) > 0.18 && i.y > 0.18) hits.push(`${id} inside ${s.name}`);
    }
  }
  for (const s of b.solids) if (s.box.containsPoint(eye)) hits.push(`camera inside ${s.name}`);
  if (eye.y < 0.02) hits.push("camera below the floor");
  if (hits.length) out.hits = [...new Set(hits)];
  return out;
}

const RATE = 12;
export function report(b: Built): SceneReport {
  const rays = new THREE.Raycaster();
  const n = Math.max(6, Math.min(240, Math.ceil(b.spec.seconds * RATE)));
  const samples = Array.from({ length: n + 1 }, (_, i) => sample(b, (b.spec.seconds * i) / n, rays));
  // Rule 1: the same second always shows the same picture. Ask for one again, out of order.
  const k = Math.floor(n / 3);
  const again = sample(b, samples[k].t, rays);
  const same = (x: V3, y: V3) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 0.02;
  const steady = same(again.cam.p, samples[k].cam.p) && Object.keys(again.s).every((id) => same(again.s[id].p, samples[k].s[id]?.p ?? [99, 99, 99]));
  const last = samples[n];
  return {
    seconds: b.spec.seconds,
    built: b.spec.built,
    window: b.spec.window ?? [0, b.spec.built],
    cues: b.cues,
    controls: b.controls,
    subjects: Object.keys(b.subjects),
    solids: b.solids.map((s) => s.name),
    triangles: b.triangles,
    steady,
    samples,
    end: Object.fromEntries(Object.entries(last.s).map(([id, s]) => [id, { p: s.o, ry: s.ry }])),
  };
}

/* ───────────────────────── Drawing ───────────────────────── */

let canvas: OffscreenCanvas | null = null;
let renderer: THREE.WebGLRenderer | null = null;
function draw(b: Built, camera: THREE.Camera, w: number, h: number) {
  if (!renderer) {
    canvas = new OffscreenCanvas(w, h);
    renderer = new THREE.WebGLRenderer({ canvas: canvas as unknown as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  if (canvas!.width !== w || canvas!.height !== h) renderer.setSize(w, h, false);
  renderer.render(b.scene, camera);
  return canvas!;
}

/** What the reviewer looks at: frames across the beat with their times, then the scene from above. */
async function sheet(b: Built, count: number) {
  const land = b.spec.aspect >= 1;
  const w = land ? 384 : 216;
  const h = Math.round(w / b.spec.aspect);
  const cols = land ? 3 : 4;
  const rows = Math.ceil(count / cols);
  const c = new OffscreenCanvas(cols * w, rows * h);
  const g = c.getContext("2d")!;
  for (let i = 0; i < count; i++) {
    const t = (b.spec.seconds * (i + 0.02)) / (count - 1 + 0.04);
    b.update(t);
    const x = (i % cols) * w;
    const y = Math.floor(i / cols) * h;
    g.drawImage(draw(b, b.camera, w, h), x, y);
    g.fillStyle = "#000";
    g.fillRect(x, y, 58, 20);
    g.fillStyle = "#fff";
    g.font = "bold 14px sans-serif";
    g.fillText(`${t.toFixed(1)} s`, x + 6, y + 15);
  }
  const strip = await (await c.convertToBlob({ type: "image/jpeg", quality: 0.8 })).arrayBuffer();

  // From above: everyone's trail, and where the camera stands and looks.
  const r = report(b);
  const pts = r.samples.flatMap((s) => [s.cam.p, ...Object.values(s.s).map((x) => x.p)]);
  const min = [Math.min(...pts.map((p) => p[0])) - 1.5, Math.min(...pts.map((p) => p[2])) - 1.5];
  const max = [Math.max(...pts.map((p) => p[0])) + 1.5, Math.max(...pts.map((p) => p[2])) + 1.5];
  const span = Math.min(60, Math.max(max[0] - min[0], max[1] - min[1], 4));
  const mid = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
  const S = 512;
  const top = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0.1, 200);
  top.position.set(mid[0], 100, mid[1]);
  top.up.set(0, 0, -1);
  top.lookAt(mid[0], 0, mid[1]);
  top.updateMatrixWorld();
  b.update(0);
  const c2 = new OffscreenCanvas(S, S);
  const g2 = c2.getContext("2d")!;
  g2.drawImage(draw(b, top, S, S), 0, 0);
  const at = (p: V3) => [((p[0] - mid[0]) / span + 0.5) * S, ((p[2] - mid[1]) / span + 0.5) * S];
  const trail = (list: V3[], color: string, name: string) => {
    if (!list.length) return;
    g2.strokeStyle = g2.fillStyle = color;
    g2.lineWidth = 3;
    g2.beginPath();
    list.forEach((p, i) => (i ? g2.lineTo(at(p)[0], at(p)[1]) : g2.moveTo(at(p)[0], at(p)[1])));
    g2.stroke();
    const [x, y] = at(list[list.length - 1]);
    g2.fillRect(x - 4, y - 4, 8, 8);
    g2.font = "bold 14px sans-serif";
    g2.fillText(name, x + 7, y + 4);
  };
  r.subjects.forEach((id, i) => trail(r.samples.flatMap((s) => (s.s[id] ? [s.s[id].p] : [])), ["#0a58ff", "#ff6a00", "#a200c8", "#007a5a"][i % 4], id));
  trail(r.samples.map((s) => s.cam.p), "#d10000", "camera");
  const above = await (await c2.convertToBlob({ type: "image/jpeg", quality: 0.8 })).arrayBuffer();
  return { strip, top: above };
}

/* ───────────────────────── The port ───────────────────────── */

const built = new Map<string, Built>();
const get = (key: string, spec?: SceneSpec) => {
  let b = built.get(key);
  if (!b) {
    if (!spec) throw new Error("Scene not loaded.");
    b = build(spec);
    built.set(key, b);
    if (built.size > 8) {
      const [old, x] = built.entries().next().value!;
      x.dispose();
      built.delete(old);
    }
  }
  return b;
};

function serve(port: MessagePort) {
  port.onmessage = async (e) => {
    const { id, op, key, spec, t, w, h, count } = e.data;
    try {
      const b = get(key, spec);
      if (op === "frame") {
        b.update(t);
        draw(b, b.camera, w, h);
        const image = canvas!.transferToImageBitmap();
        port.postMessage({ id, ok: image }, [image]);
      } else if (op === "report") port.postMessage({ id, ok: report(b) });
      else if (op === "sheet") {
        const s = await sheet(b, count);
        port.postMessage({ id, ok: s }, [s.strip, s.top]);
      } else port.postMessage({ id, ok: true });
    } catch (err) {
      built.delete(key);
      const line = err instanceof Error ? /<anonymous>:(\d+):\d+/.exec(err.stack ?? "")?.[1] : undefined;
      // The wrapper adds two lines before the code's first line, and one for "use strict".
      port.postMessage({ id, error: `${err instanceof Error ? err.message : String(err)}${line ? ` (line ${Math.max(1, Number(line) - 3)})` : ""}` });
    }
  };
  port.postMessage({ ready: true });
}

self.onmessage = (e: MessageEvent) => e.data?.port && serve(e.data.port as MessagePort);
