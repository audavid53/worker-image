// Offline fallbacks used when OPENAI_API_KEY is not set. They let every stage work end to end
// (and power the demo), and make it obvious in the UI that real AI is not connected yet.
import { BEAT_COLORS } from "@/lib/samples";
import type { Environment, PathPoint, SceneObject } from "@/lib/types";
import { uid } from "@/lib/utils";

const PRESETS: { match: RegExp; objects: Omit<SceneObject, "id">[] }[] = [
  {
    match: /lab|science|office|work/i,
    objects: [
      { name: "Back counter", shape: "box", position: [0, 0.45, -3], rotation: [0, 0, 0], scale: [5, 0.9, 0.8], color: "#ffffff" },
      { name: "Wall units", shape: "box", position: [0, 1.6, -3.6], rotation: [0, 0, 0], scale: [6, 1.2, 0.4], color: "#2cc4c0" },
      { name: "Desk", shape: "box", position: [-2.5, 0.38, 0], rotation: [0, 90, 0], scale: [1.6, 0.76, 0.8], color: "#e2e8f0" },
      { name: "Chair", shape: "cylinder", position: [-1.8, 0.25, 0], rotation: [0, 0, 0], scale: [0.5, 0.5, 0.5], color: "#111827" },
      { name: "Lamp", shape: "cone", position: [2.5, 1.1, -3], rotation: [0, 0, 0], scale: [0.3, 0.4, 0.3], color: "#ffb020" },
    ],
  },
  {
    match: /street|city|road|town|outside|park/i,
    objects: [
      { name: "Building", shape: "box", position: [-4, 2.5, -5], rotation: [0, 0, 0], scale: [4, 5, 3], color: "#f59e0b" },
      { name: "Building 2", shape: "box", position: [3, 3.5, -6], rotation: [0, 0, 0], scale: [5, 7, 3], color: "#60a5fa" },
      { name: "Lamp post", shape: "cylinder", position: [2, 2, -1.5], rotation: [0, 0, 0], scale: [0.12, 4, 0.12], color: "#334155" },
      { name: "Bench", shape: "box", position: [-1.5, 0.25, -2], rotation: [0, 0, 0], scale: [1.6, 0.5, 0.5], color: "#a16207" },
      { name: "Tree", shape: "sphere", position: [5, 2.4, -3], rotation: [0, 0, 0], scale: [2, 2, 2], color: "#22c55e" },
    ],
  },
];

const DEFAULT: Omit<SceneObject, "id">[] = [
  { name: "Back wall", shape: "box", position: [0, 1.5, -4], rotation: [0, 0, 0], scale: [8, 3, 0.2], color: "#e2e8f0" },
  { name: "Table", shape: "box", position: [0, 0.38, -1.8], rotation: [0, 0, 0], scale: [1.8, 0.76, 0.9], color: "#b7794b" },
  { name: "Plant", shape: "sphere", position: [-3, 0.6, -3], rotation: [0, 0, 0], scale: [0.9, 1.2, 0.9], color: "#22c55e" },
  { name: "Window", shape: "plane", position: [2, 1.8, -3.88], rotation: [0, 0, 0], scale: [1.6, 1.2, 1], color: "#bae6fd" },
  { name: "Rug", shape: "cylinder", position: [0, 0.01, 0], rotation: [0, 0, 0], scale: [3, 0.02, 3], color: "#f472b6" },
];

export function offlineEnvironment(env: Environment): Environment {
  const preset = PRESETS.find((p) => p.match.test(`${env.name} ${env.description}`))?.objects ?? DEFAULT;
  const objects = env.objects.length ? env.objects : preset.map((o) => ({ ...o, id: uid("o") }));
  return {
    ...env,
    mood: env.mood || "warm, inviting",
    lighting: env.lighting || "Soft key light from the front-left, gentle fill",
    prompt: env.prompt || `${env.name}: ${env.description}`,
    objects,
  };
}

const COLOR_WORDS: Record<string, string> = { red: "#ef4444", blue: "#3b82f6", green: "#22c55e", yellow: "#facc15", orange: "#f97316", pink: "#ec4899", purple: "#8b5cf6", white: "#ffffff", black: "#111827", brown: "#92400e", grey: "#94a3b8", gray: "#94a3b8" };

/** Tiny keyword editor so "add a red table", "remove the plant", "make the lamp blue" work offline. */
export function offlineRefine(env: Environment, instruction: string): Environment {
  const text = instruction.toLowerCase();
  let objects = [...env.objects];
  const color = Object.entries(COLOR_WORDS).find(([w]) => text.includes(w))?.[1];
  const target = objects.find((o) => text.includes(o.name.toLowerCase().split(" ")[0]));
  if (/\b(remove|delete)\b/.test(text) && target) objects = objects.filter((o) => o !== target);
  else if (/\b(add|place|put)\b/.test(text)) {
    const noun = text.match(/(?:add|place|put)\s+(?:a|an|the|some)?\s*(?:\w+\s)?(\w+)/)?.[1] ?? "block";
    const shape = /lamp|cone|tree top/.test(noun) ? "cone" : /ball|plant|bush|tree/.test(noun) ? "sphere" : /chair|stool|pillar|barrel|lamp post|bin/.test(noun) ? "cylinder" : "box";
    objects.push({ id: uid("o"), name: noun[0].toUpperCase() + noun.slice(1), shape, position: [Math.random() * 4 - 2, 0.4, -1 - Math.random() * 2], rotation: [0, 0, 0], scale: [0.8, 0.8, 0.8], color: color ?? "#a3e635" });
  } else if (target && color) objects = objects.map((o) => (o === target ? { ...o, color } : o));
  else if (target && /\b(bigger|larger)\b/.test(text)) objects = objects.map((o) => (o === target ? { ...o, scale: o.scale.map((s) => s * 1.3) as SceneObject["scale"] } : o));
  else if (target && /\b(smaller)\b/.test(text)) objects = objects.map((o) => (o === target ? { ...o, scale: o.scale.map((s) => s * 0.75) as SceneObject["scale"] } : o));
  return { ...env, objects };
}

/** Straight-ish path towards the side of the set the action text mentions. */
export function offlinePath(text: string, start: PathPoint): { path: PathPoint[]; facing: number | null } {
  const t = text.toLowerCase();
  const dx = /\bleft\b/.test(t) ? -2.5 : /\bright\b/.test(t) ? 2.5 : 0;
  const dz = /\b(towards camera|forward|front|approach)\b/.test(t) ? 2 : /\b(away|back|leave|exit)\b/.test(t) ? -2.5 : dx === 0 ? 1.5 : 0;
  const end = { x: start.x + dx, z: start.z + dz };
  return { path: [{ x: (start.x + end.x) / 2 + dz * 0.2, z: (start.z + end.z) / 2 - dx * 0.2 }, end], facing: null };
}

/** An SVG "concept card" used instead of a generated image when AI images are off. */
export function placeholderImage(title: string, subtitle: string, seed = 0): string {
  const c1 = BEAT_COLORS[seed % BEAT_COLORS.length];
  const c2 = BEAT_COLORS[(seed + 3) % BEAT_COLORS.length];
  const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="0 0 768 768"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="768" height="768" rx="48" fill="url(#g)"/><circle cx="600" cy="170" r="120" fill="#fff" opacity=".18"/><circle cx="150" cy="620" r="180" fill="#fff" opacity=".12"/><text x="56" y="600" font-family="system-ui,sans-serif" font-size="54" font-weight="800" fill="#fff">${esc(title.slice(0, 22))}</text><text x="56" y="660" font-family="system-ui,sans-serif" font-size="26" fill="#fff" opacity=".85">${esc(subtitle.slice(0, 44))}</text><text x="56" y="96" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#fff" opacity=".8">FRONTYR · OFFLINE PREVIEW</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
