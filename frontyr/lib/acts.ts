// The beats inside a shot. Scene → shot → beat: a beat is one action by one subject, described in words
// that can each be changed. The shot's own path, speed, weight and poses are worked out from its beats,
// so nothing is written in two places.
import type { Act, DirectedBeat } from "./types";
import { getField, r2, SHOT_PATHS } from "./directed";
import { staysPut } from "./scene/words";

export const ACT_FIELDS: { key: ActText; label: string; hint: string; long?: boolean }[] = [
  { key: "intent", label: "Intent", hint: "Why it moves, and how that feels" },
  { key: "action", label: "Action", hint: "The verb and its end state", long: true },
  { key: "from", label: "Starts as", hint: "Pose and place on the first frame" },
  { key: "to", label: "Ends as", hint: "Pose and place on the last frame" },
  { key: "path", label: "Path", hint: "Arc, line, zigzag, spiral or settle, in metres" },
  { key: "spacing", label: "Spacing", hint: "Ease in, ease out, constant, or a snap and a hold" },
  { key: "weight", label: "Weight and force", hint: "Heavy or light, push-off and impact" },
  { key: "secondary", label: "What follows", hint: "Parts that lag or trail: hair, cloth, tail, chain" },
  { key: "contact", label: "Contact", hint: "What it touches, and what that does" },
  { key: "cues", label: "Effects and sound", hint: "What is set off at this moment" },
];
export type ActText = "intent" | "action" | "from" | "to" | "path" | "spacing" | "weight" | "secondary" | "contact" | "cues";

const none = (s: string) => !s.trim() || /^(none|nothing|no|n\/a)\.?$/i.test(s.trim());
const join = (list: string[]) => [...new Set(list.map((s) => s.trim().replace(/[.;\s]+$/, "")).filter((s) => !none(s)))].join("; then ");

/** Keep beats in order and inside the shot. One subject does one thing at a time; different subjects may overlap. */
export function tidyActs(b: DirectedBeat) {
  if (!b.acts) return;
  const free = new Map<string, number>();
  b.acts.sort((a, z) => a.start - z.start);
  for (const a of b.acts) {
    const start = Math.min(b.seconds - 0.1, Math.max(0, a.start, free.get(a.who) ?? 0));
    a.start = r2(Math.max(0, start));
    a.end = r2(Math.min(b.seconds, Math.max(a.start + 0.1, a.end)));
    free.set(a.who, a.end);
  }
  syncShot(b);
}

/** The shot's summary fields, from its beats. They follow the subject the shot is about. */
export function syncShot(b: DirectedBeat) {
  if (!b.acts?.length) return;
  const mine = b.acts.filter((a) => a.who === b.who[0]);
  const list = mine.length ? mine : b.acts;
  const going = list.filter((a) => !none(a.path) && !staysPut(a.path));
  Object.assign(b, {
    startPose: list[0].from,
    endPose: list.at(-1)!.to,
    path: going.length ? join(going.map((a) => a.path)) : "Stays in place",
    speed: join(list.map((a) => a.spacing)),
    weight: join(list.map((a) => a.weight)),
    intent: list[0].intent || b.intent,
  });
}

/** Ids are local to the shot, and name the cue in the scene's code. */
const nextId = (b: DirectedBeat) => `b${Math.max(0, ...(b.acts ?? []).map((a) => Number(a.id.slice(1)) || 0)) + 1}`;

/** Add an empty beat after another one, in the time that is free, or by sharing that beat's time. */
export function addAct(b: DirectedBeat, after?: string): string {
  const list = (b.acts ??= []);
  // A shot from before beats existed: its own lines become the first one.
  if (!list.length) {
    list.push({ id: "b1", who: b.who[0] ?? "", start: 0, end: b.seconds, intent: b.intent, action: b.action, from: b.startPose, to: b.endPose, path: b.path, spacing: b.speed, weight: b.weight, secondary: "", contact: "", cues: "" });
    return "b1";
  }
  const prev = list.find((a) => a.id === after) ?? list.at(-1);
  const next = prev && list.find((a) => a.who === prev.who && a.start >= prev.end - 0.01);
  const id = nextId(b);
  let start = prev?.end ?? 0;
  let end = next?.start ?? b.seconds;
  if (prev && end - start < 0.3) {
    end = prev.end;
    start = prev.end = r2((prev.start + prev.end) / 2);
  }
  list.push({ id, who: prev?.who ?? b.who[0] ?? "", start: r2(start), end: r2(end), intent: prev?.intent ?? "", action: "", from: prev?.to ?? "", to: "", path: "", spacing: "", weight: "", secondary: "", contact: "", cues: "" });
  tidyActs(b);
  return id;
}

export function scaleActs(b: DirectedBeat, k: number) {
  for (const a of b.acts ?? []) Object.assign(a, { start: r2(a.start * k), end: r2(a.end * k) });
}

/* ───────────────────────── What changed since the scene was built ───────────────────────── */

const LABEL = Object.fromEntries(ACT_FIELDS.map((f) => [f.key, f.label.toLowerCase()]));

/** Every word the scene was built from, by place. */
export function planSnapshot(b: DirectedBeat): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of SHOT_PATHS) if (p !== "overlay") out[p] = getField(b, p);
  for (const a of b.acts ?? []) {
    out[`${a.id}.who`] = a.who;
    out[`${a.id}.time`] = `${a.start}–${a.end} s of ${b.seconds} s`;
    for (const f of ACT_FIELDS) out[`${a.id}.${f.key}`] = a[f.key];
  }
  return out;
}

/** A shot made longer stretches its scene too: only a beat's share of the shot is a change. */
function sameShare(a: string, b: string): boolean {
  const [x, y] = [a, b].map((s) => (s.match(/[\d.]+/g) ?? []).map(Number));
  return Math.abs(x[0] / x[2] - y[0] / y[2]) < 0.02 && Math.abs(x[1] / x[2] - y[1] / y[2]) < 0.02;
}

/** A scene from before its words were kept: they are the ones it has now, so the next edit counts as a change. */
export function rememberPlan(b: DirectedBeat) {
  if (b.scene && !b.scene.plan) b.scene.plan = planSnapshot(b);
}

/** After a split, each half was built from its own beats. */
export function trimPlan(b: DirectedBeat) {
  if (!b.scene?.plan) return;
  const now = planSnapshot(b);
  b.scene.plan = Object.fromEntries(Object.entries(b.scene.plan).flatMap(([k, v]) => (k in now ? [[k, k.endsWith(".time") ? now[k] : v]] : [])));
}

/** The user's word changes, one line each, for the scene writer. Timing that the scene can follow by itself is not a change. */
export function planChanges(b: DirectedBeat): string[] {
  const was = b.scene?.plan;
  if (!was) return [];
  const now = planSnapshot(b);
  const linked = new Set((b.measured ?? []).map((c) => c.cue));
  const num = (id: string) => (b.acts?.findIndex((a) => a.id === id) ?? -1) + 1;
  const out: string[] = [];
  for (const key of new Set([...Object.keys(was), ...Object.keys(now)])) {
    const [id, field] = key.split(".");
    const beat = /^b\d+$/.test(id);
    if (beat && !(`${id}.action` in now)) {
      if (field === "action") out.push(`Remove beat ${id} (${was[key]}).`);
      continue;
    }
    if (beat && !(`${id}.action` in was)) {
      const a = b.acts!.find((x) => x.id === id)!;
      if (field === "action" && a.action.trim()) out.push(`Add beat ${id}, ${a.start} to ${a.end} s: ${a.action}.`);
      continue;
    }
    if (was[key] === now[key] || (field === "time" && (linked.has(id) || sameShare(was[key], now[key])))) continue;
    out.push(`${beat ? `Beat ${num(id)} (${id}), ${LABEL[field] ?? field}` : key.replace(".", " ")}: now "${now[key] || "nothing"}" (was "${was[key] || "nothing"}").`);
  }
  return out;
}

/* ───────────────────────── Checks on the words: free, and before anything is built ───────────────────────── */

const G = 9.81;
const metres = (n: string, unit: string) => Number(n) * (/^c/i.test(unit) ? 0.01 : 1);
const SNAP = /\b(snap|teleport|whip|instant|yank|pull(ed|s)?|suck(ed|s)?|launch|explo|blast|shot|flung|thrown)/i;
const FLOATS = /\b(slow[- ]motion|slow-mo|float|fl(y|ies|ying)|hover|glide|levitat|weightless|wings?|jet|portal|pulled|suspended|bullet[- ]time)/i;
const wordsOf = (a: Act) => `${a.action} ${a.path} ${a.spacing} ${a.weight}`;
export const isSnap = (a: Act | undefined) => !!a && SNAP.test(wordsOf(a));
export const isWeightless = (a: Act | undefined) => !!a && FLOATS.test(wordsOf(a));

/** Seconds in the air for a jump that rises `h` metres and lands level. */
export const airTime = (h: number) => 2 * Math.sqrt((2 * h) / G);

/** What the words of a beat promise that a body could not do, or a viewer could not read. */
export function checkAct(b: DirectedBeat, a: Act): string[] {
  const out: string[] = [];
  const T = a.end - a.start;
  const text = `${a.action} ${a.path}`;
  if (a.action.trim() && !a.to.trim()) out.push("Say how it ends, so the movement has somewhere to go.");
  if (T < 0.2 && !isSnap(a)) out.push(`${T.toFixed(1)} s is too short to read. Give it at least 0.2 s.`);
  const up = /(\d+(?:\.\d+)?)\s*(cm|m|metres?|meters?)\s*(?:high|up\b|above|off the|into the air|in height)/i.exec(text) ?? /(?:height of|peak(?:s|ing)? at|apex (?:of|at)|rises?|clears?[^.;,]{0,24}? by)\s*(?:about\s*)?(\d+(?:\.\d+)?)\s*(cm|m|metres?|meters?)\b/i.exec(text);
  if (up && /\b(jump|leap|vault|hop|bound|flip|somersault)/i.test(text) && !isWeightless(a) && !isSnap(a)) {
    const need = airTime(metres(up[1], up[2]));
    if (T < need * 0.85) out.push(`A ${metres(up[1], up[2])} m jump is in the air for about ${need.toFixed(1)} s; this beat has ${T.toFixed(1)} s. Give it more time or less height.`);
  }
  const far = [...a.path.matchAll(/(\d+(?:\.\d+)?)\s*(m|metres?|meters?)\b(?!\s*(?:high|up\b|above|in height|tall|wide))/gi)].map((m) => Number(m[1]));
  if (far.length && /\b(run|sprint|walk|jog|stride|step|chase|dash|march|creep)/i.test(text) && !isSnap(a)) {
    const v = Math.max(...far) / T;
    const top = /\b(walk|stroll|step|march|creep)/i.test(text) && !/\b(run|sprint|dash|chase)/i.test(text) ? 3 : 11;
    if (v > top) out.push(`${Math.max(...far)} m in ${T.toFixed(1)} s is ${v.toFixed(0)} m/s, faster than anyone ${top === 3 ? "walks" : "runs"}.`);
  }
  if (a.end > b.seconds + 0.01) out.push("Runs past the end of the shot.");
  return out;
}

const way = (s: string) => (/left[- ]to[- ]right|rightwards?/i.test(s) ? 1 : /right[- ]to[- ]left|leftwards?/i.test(s) ? -1 : 0);
/** Travel that flips across a cut makes a viewer think the subject turned back. */
export function checkCut(before: DirectedBeat | undefined, b: DirectedBeat): string[] {
  if (!before || before.environmentId !== b.environmentId || before.who[0] !== b.who[0]) return [];
  const [x, y] = [way(before.staging.direction), way(b.staging.direction)];
  const meant = /\b(turn|reverse|doubles? back|crosses? the line|opposite)/i.test(`${b.action} ${b.cut.reason} ${b.cut.mustMatch} ${b.staging.direction} ${before.endPose}`);
  return x && y && x !== y && !meant ? [`Travel flips from "${before.staging.direction}" to "${b.staging.direction}" across the cut. Keep it, or show the turn.`] : [];
}

/** Everything to put right in a shot, for the breakdown's own second look. */
export const checkShot = (before: DirectedBeat | undefined, b: DirectedBeat): string[] => [
  ...(b.acts ?? []).flatMap((a) => checkAct(b, a).map((n) => `Beat ${a.id} (${a.action.slice(0, 60)}): ${n}`)),
  ...checkCut(before, b),
];

/** One beat as a line of the plan. */
export const actWords = (a: Act, name: string): string =>
  [`${a.id}, ${a.start.toFixed(1)} to ${a.end.toFixed(1)} s, ${name}: ${a.action}`, ...ACT_FIELDS.filter((f) => f.key !== "action" && !none(a[f.key])).map((f) => `  ${f.label}: ${a[f.key]}`)].join("\n");
