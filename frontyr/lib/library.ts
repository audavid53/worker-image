// Libraries for the Direct editor's "Add character" and "Add object": the rigged base bodies,
// a prop library built from primitives, and block-outs sketched from a few words.
import type { Blockout, BlockoutKind, Character, Primitive, Project, RigBody, SceneObject, Vec3 } from "./types";
import { beatAt } from "./scene-state";
import { uid } from "./utils";

const PALETTE = ["#8b6cf6", "#3ba7f5", "#f25ca2", "#16b8a6", "#ff7a59", "#7ab82b", "#ffb020", "#0ea5e9"];

export const BODY_LIBRARY: { body: Exclude<RigBody, "none">; label: string; height: number; build: Blockout["build"] }[] = [
  { body: "regular", label: "Regular", height: 1.78, build: "average" },
  { body: "female", label: "Female", height: 1.68, build: "slim" },
  { body: "strong", label: "Strong", height: 1.85, build: "average" },
  { body: "big", label: "Big", height: 1.8, build: "stocky" },
];

export const PROP_LIBRARY: { name: string; shape: Primitive; scale: Vec3; color: string }[] = [
  { name: "Crate", shape: "box", scale: [0.6, 0.6, 0.6], color: "#b7895a" },
  { name: "Chair", shape: "box", scale: [0.5, 0.9, 0.5], color: "#8b5e3c" },
  { name: "Table", shape: "box", scale: [1.4, 0.75, 0.8], color: "#a0714f" },
  { name: "Ball", shape: "sphere", scale: [0.3, 0.3, 0.3], color: "#ef4444" },
  { name: "Door", shape: "box", scale: [0.9, 2.1, 0.08], color: "#64748b" },
  { name: "Lamp", shape: "cylinder", scale: [0.3, 1.5, 0.3], color: "#facc15" },
  { name: "Bottle", shape: "cylinder", scale: [0.09, 0.3, 0.09], color: "#22c55e" },
  { name: "Barrel", shape: "cylinder", scale: [0.6, 0.9, 0.6], color: "#92400e" },
  { name: "Cone", shape: "cone", scale: [0.35, 0.7, 0.35], color: "#f97316" },
  { name: "Gadget", shape: "capsule", scale: [0.35, 0.5, 0.35], color: "#3ba7f5" },
];

const pick = <T,>(xs: T[], seed: number) => xs[Math.abs(seed) % xs.length];
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) | 0, 7);

/** A block-out guessed from a few words ("a tall robot", "a small dog"). */
export function blockoutFromWords(words: string): { kind: BlockoutKind; blockout: Blockout } {
  const w = words.toLowerCase();
  const kind: BlockoutKind = /robot|droid|android|machine|bot\b/.test(w) ? "robot" : /dog|cat|creature|animal|monster|alien|beast|bird/.test(w) ? "creature" : /box|prop|object|thing/.test(w) ? "prop" : "humanoid";
  const height = /giant|huge|very tall/.test(w) ? 2.4 : /tall/.test(w) ? 1.95 : /tiny/.test(w) ? 0.6 : /small|short|child|kid/.test(w) ? 1.2 : kind === "creature" ? 0.9 : 1.75;
  const build: Blockout["build"] = /thin|slim|skinny|lanky/.test(w) ? "slim" : /big|stocky|heavy|chunky|round|fat|strong|muscular/.test(w) ? "stocky" : "average";
  const color = pick(PALETTE, hash(w));
  return {
    kind,
    blockout: { kind, height, build, head: kind === "robot" ? "box" : "sphere", body: kind === "robot" ? "box" : "capsule", color, accent: "#ffffff", eyes: /cyclops|one eye/.test(w) ? 1 : /three eyes/.test(w) ? 3 : 2, rig: "none" },
  };
}

/** A primitive guessed from a few words ("a round table", "a tall lamp"). */
export function propFromWords(words: string): Pick<SceneObject, "name" | "shape" | "scale" | "color"> {
  const w = words.toLowerCase();
  const lib = PROP_LIBRARY.find((p) => w.includes(p.name.toLowerCase()));
  const shape: Primitive = lib?.shape ?? (/ball|sphere|globe|orb/.test(w) ? "sphere" : /pole|lamp|bottle|can|pipe|tube|barrel/.test(w) ? "cylinder" : /cone|tree/.test(w) ? "cone" : /ring|donut|tyre|tire/.test(w) ? "torus" : "box");
  const k = /huge|giant/.test(w) ? 2 : /big|large/.test(w) ? 1.4 : /small|tiny/.test(w) ? 0.5 : 1;
  const base: Vec3 = lib?.scale ?? [0.6, 0.6, 0.6];
  const name = words.trim().replace(/^(an?|the)\s+/i, "").slice(0, 40) || "Object";
  return { name: name[0].toUpperCase() + name.slice(1), shape, scale: base.map((v) => Math.round(v * k * 100) / 100) as Vec3, color: lib?.color ?? pick(PALETTE, hash(w)) };
}

export function ensureCharacterTracks(p: Project, c: Character) {
  if (!p.timeline.tracks.some((t) => t.id === `t-${c.id}`)) {
    const at = p.timeline.tracks.findIndex((t) => t.group !== "character");
    p.timeline.tracks.splice(at < 0 ? p.timeline.tracks.length : at, 0, { id: `t-${c.id}`, group: "character", label: c.name, refId: c.id, color: c.color });
  }
  if (!p.timeline.tracks.some((t) => t.id === `t-v-${c.id}`)) {
    const at = p.timeline.tracks.findIndex((t) => t.id === "t-sfx");
    p.timeline.tracks.splice(at < 0 ? p.timeline.tracks.length : at, 0, { id: `t-v-${c.id}`, group: "audio", audioKind: "voice", label: `${c.name} · voice`, refId: c.id, color: c.color });
  }
}

/** Put a subject on its mark in the beat at time t (a free spot in front of the others). */
export function placeInBeat(p: Project, id: string, t: number) {
  const beat = p.timeline.beats.find((b) => b.id === beatAt(p, t)?.id);
  if (!beat || beat.marks[id]) return;
  const xs = Object.values(beat.marks).map((m) => m.x);
  const x = xs.length ? Math.max(...xs) + 1.4 : 0;
  beat.marks[id] = { x: Math.round(x * 10) / 10, z: 0.6, facing: 0 };
}

export function newCharacter(p: Project, opts: { name: string; description: string; blockout: Blockout; model?: Character["model"] }): Character {
  const c: Character = {
    id: uid("c"),
    name: opts.name,
    color: opts.blockout.color,
    role: "Supporting",
    description: opts.description,
    appearance: opts.description,
    personality: "",
    want: "",
    need: "",
    flaw: "",
    arc: "",
    voice: "",
    prompt: opts.description,
    blockout: opts.blockout,
    model: opts.model,
  };
  p.characters.push(c);
  ensureCharacterTracks(p, c);
  return c;
}

export function libraryBlockout(body: Exclude<RigBody, "none">, n: number): Blockout {
  const b = BODY_LIBRARY.find((x) => x.body === body)!;
  return { kind: "humanoid", height: b.height, build: b.build, head: "sphere", body: "capsule", color: PALETTE[n % PALETTE.length], accent: "#f1f5f9", eyes: 2, rig: body };
}

/** Add an animated object to the beat's set, with its own timeline lane. */
export function newObject(p: Project, t: number, o: Pick<SceneObject, "name" | "shape" | "scale" | "color"> & { model?: SceneObject["model"] }): SceneObject | null {
  const beat = beatAt(p, t);
  const env = p.environments.find((e) => e.id === beat?.environmentId) ?? p.environments[0];
  if (!env) return null;
  const obj: SceneObject = { id: uid("o"), name: o.name, shape: o.shape, position: [0, o.scale[1] / 2, 1], rotation: [0, 0, 0], scale: o.scale, color: o.color, animated: true, model: o.model };
  env.objects.push(obj);
  animateObject(p, obj);
  return obj;
}

/** Give an existing set object its own lane so it can act. */
export function animateObject(p: Project, obj: SceneObject) {
  obj.animated = true;
  if (!p.timeline.tracks.some((t) => t.id === `t-${obj.id}`)) {
    const at = p.timeline.tracks.findIndex((t) => t.group === "audio");
    p.timeline.tracks.splice(at < 0 ? p.timeline.tracks.length : at, 0, { id: `t-${obj.id}`, group: "object", label: obj.name, refId: obj.id, color: "#ffb020" });
  }
}
