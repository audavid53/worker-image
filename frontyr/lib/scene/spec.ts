// Everything a beat's scene needs to run, gathered from the project. Pure: the preview, the capture and
// the measurement all start from the same spec, so they show the same thing.
import { fingerprint, r2 } from "../directed";
import { aspectRatio } from "../scene-state";
import type { BeatScene, DirectedBeat, Project, SceneCast, SceneState } from "../types";
import type { SceneSpec } from "./protocol";

export function setCodeFor(p: Pick<Project, "environments">, b: Pick<DirectedBeat, "environmentId">): string {
  return p.environments.find((e) => e.id === b.environmentId)?.setCode ?? "";
}

/** Where the beat's cast stands when it opens: the last frame of the beat before, if it is the same place. */
export function startState(p: Pick<Project, "directed">, b: DirectedBeat): SceneState | undefined {
  const all = p.directed ?? [];
  const prev = all[all.findIndex((x) => x.id === b.id) - 1];
  return prev?.environmentId === b.environmentId ? prev.scene?.end : undefined;
}

const near = (a: number, b: number, d: number) => Math.abs(a - b) < d;
/** A small drift does not count as a different start. */
export function sameState(a: SceneState | undefined, b: SceneState | undefined, ids: string[]): boolean {
  return ids.every((id) => {
    const x = a?.[id];
    const y = b?.[id];
    if (!x || !y) return !x && !y;
    return near(x.p[0], y.p[0], 0.1) && near(x.p[1], y.p[1], 0.1) && near(x.p[2], y.p[2], 0.1);
  });
}

export const castFor = (p: Pick<Project, "characters">): SceneCast[] =>
  p.characters.map((c) => ({ id: c.id, name: c.name, height: c.blockout.height, build: c.blockout.build, color: c.blockout.color, kind: c.blockout.kind, looks: [c.appearance, c.clothes, c.carries].filter(Boolean).join(" ").slice(0, 400) }));

/** What a new attempt at this beat would be built on now. */
export const basisFor = (p: Project, b: DirectedBeat) => ({ world: fingerprint(setCodeFor(p, b)), start: startState(p, b), cast: castFor(p) });

/** Run `code` on `basis`, or by default the beat's own scene on what it was built on. */
export function specFor(p: Project, b: DirectedBeat, attempt?: { code: string; built: number; cues?: BeatScene["cues"]; controls?: BeatScene["controls"]; oneTake?: true } & ReturnType<typeof basisFor>): SceneSpec {
  const s = attempt ?? b.scene;
  const env = p.environments.find((e) => e.id === b.environmentId);
  const current = env?.setCode ?? "";
  const window = attempt ? undefined : b.scene?.window;
  const built = s?.built ?? b.seconds;
  const [a, z] = window ?? [0, built];
  // Lines are planned in beat time; the code reads them in its own.
  const own = (t: number) => r2(a + (t * (z - a)) / b.seconds);
  return {
    code: s?.code ?? "",
    world: !s || s.world === fingerprint(current) ? current : (env?.oldSets?.[s.world] ?? current),
    seconds: b.seconds,
    built,
    ...(window ? { window } : {}),
    ...(s?.oneTake ? { oneTake: true as const } : {}),
    aspect: aspectRatio(p),
    seed: [...b.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7),
    cast: s?.cast ?? castFor(p),
    need: b.who,
    start: s?.start,
    lines: b.lines.map((l) => ({ who: l.who, text: l.text, start: own(l.at), end: own(l.at + l.seconds) })),
    cues: s?.cues ?? {},
    values: Object.fromEntries((s?.controls ?? []).map((c) => [c.id, c.value])),
  };
}
export const specKey = (s: SceneSpec) => fingerprint(s);

/** What changed around a beat since its scene was built. Its own scene keeps what it was built on. */
export function staleness(p: Project, b: DirectedBeat): string[] {
  if (!b.scene) return [];
  const out: string[] = [];
  if (b.scene.world !== fingerprint(setCodeFor(p, b))) out.push("The set was rebuilt");
  if (!sameState(b.scene.start, startState(p, b), b.who)) out.push("The shot before now ends somewhere else");
  if (fingerprint(b.scene.cast.filter((c) => b.who.includes(c.id))) !== fingerprint(castFor(p).filter((c) => b.who.includes(c.id)))) out.push("A character changed");
  return out;
}
