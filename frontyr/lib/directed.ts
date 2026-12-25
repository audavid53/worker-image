// The director's breakdown: its fields, their order on screen, and where each beat sits in the film.
import { planLabel } from "./overlay";
import { syncShot } from "./acts";
import type { Act, DirectedBeat, DirectedLine, Project, ScriptBeat } from "./types";
import { uid } from "./utils";

interface Field {
  path: string;
  label: string;
  long?: boolean;
}
/** Every editable text field of a shot, grouped the way a director thinks. `path` also names it in `assumed`. */
export const FIELD_GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: "Story",
    fields: [
      { path: "action", label: "What happens", long: true },
      { path: "purpose", label: "Purpose", long: true },
      { path: "emotion", label: "Emotion" },
    ],
  },
  // Only for shots without beats: otherwise these are read from the beats.
  {
    title: "Movement",
    fields: [
      { path: "intent", label: "Intent" },
      { path: "startPose", label: "Starts" },
      { path: "endPose", label: "Ends" },
      { path: "path", label: "Path", long: true },
      { path: "speed", label: "Speed" },
      { path: "weight", label: "Weight" },
    ],
  },
  {
    title: "Where things sit",
    fields: [
      { path: "staging.world", label: "In the space", long: true },
      { path: "staging.screenStart", label: "On screen, start" },
      { path: "staging.screenEnd", label: "On screen, end" },
      { path: "staging.direction", label: "Direction across the frame" },
      { path: "staging.depth", label: "Depth" },
      { path: "staging.facing", label: "Facing" },
      { path: "eyeline", label: "Looks at" },
    ],
  },
  {
    title: "Camera",
    fields: [
      { path: "camera.size", label: "Framing" },
      { path: "camera.angle", label: "Angle" },
      { path: "camera.height", label: "Height" },
      { path: "camera.lens", label: "Lens" },
      { path: "camera.move", label: "Move", long: true },
      { path: "camera.follows", label: "Follows" },
      { path: "camera.timing", label: "Leads, follows or lags" },
    ],
  },
  {
    title: "Cut into this shot",
    fields: [
      { path: "cut.point", label: "Cut point" },
      { path: "cut.transition", label: "Transition" },
      { path: "cut.mustMatch", label: "Must match" },
      { path: "cut.reason", label: "Why cut here" },
    ],
  },
  {
    title: "Surroundings and sound",
    fields: [
      { path: "surroundings", label: "Contact, light, effects", long: true },
      { path: "sound", label: "Effects and music", long: true },
    ],
  },
  { title: "On top", fields: [{ path: "overlay", label: "Label or drawing", long: true }] },
];
/** The groups to show and send: movement comes from the beats when there are any. */
export const fieldGroups = (b: Pick<DirectedBeat, "acts">) => (b.acts?.length ? FIELD_GROUPS.filter((g) => g.title !== "Movement") : FIELD_GROUPS);
/** Fields a shot keeps for itself. */
export const SHOT_PATHS = FIELD_GROUPS.filter((g) => g.title !== "Movement").flatMap((g) => g.fields.map((f) => f.path));
export const FIELD_PATHS = FIELD_GROUPS.flatMap((g) => g.fields.map((f) => f.path));

/** Fields that may be empty in a complete breakdown (older projects lack some). */
const OPTIONAL = new Set(["overlay", "staging.depth", "staging.facing", "camera.timing", "cut.point"]);

export function getField(b: DirectedBeat, path: string): string {
  const [a, c] = path.split(".");
  const v = (b as unknown as Record<string, unknown>)[a];
  return String((c ? (v as Record<string, string> | undefined)?.[c] : v) ?? "");
}

/** Set a field. The user writing it means it is no longer an assumption. */
export function setField(b: DirectedBeat, path: string, value: string) {
  const [a, c] = path.split(".");
  const o = b as unknown as Record<string, unknown>;
  if (c) (o[a] as Record<string, string>)[c] = value;
  else o[a] = value;
  b.assumed = b.assumed.filter((x) => x !== path);
}

/** What a beat still lacks before a reader could picture it. */
export const missingFields = (b: DirectedBeat): string[] => [
  ...(b.acts?.length ? SHOT_PATHS : FIELD_PATHS).filter((p) => !OPTIONAL.has(p) && !getField(b, p).trim()),
  ...(b.acts ?? []).flatMap((a) => (["intent", "action", "from", "to", "path", "spacing", "weight"] as const).filter((k) => !a[k].trim()).map((k) => `${a.id}.${k}`)),
];

export interface BeatSpan {
  beat: DirectedBeat;
  index: number;
  start: number;
  end: number;
}

/** Where every directed beat sits in the film. */
export function beatSpans(p: Pick<Project, "directed">): BeatSpan[] {
  let t = 0;
  return (p.directed ?? []).map((beat, index) => {
    const start = t;
    t = r2(t + beat.seconds);
    return { beat, index, start, end: t };
  });
}
export const filmLength = (p: Pick<Project, "directed">) => beatSpans(p).at(-1)?.end ?? 0;

export function spanAt(spans: BeatSpan[], t: number): BeatSpan | undefined {
  return spans.find((s) => t < s.end - 1e-6) ?? spans.at(-1);
}

export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Fingerprint of any JSON value (short, stable, not cryptographic). */
export function fingerprint(v: unknown): string {
  const s = typeof v === "string" ? v : JSON.stringify(v ?? null);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}-${s.length.toString(36)}`;
}

/** What the breakdown of a script beat was written from: when it changes, the breakdown is out of date. */
export const scriptKey = (b: ScriptBeat) => fingerprint(b.scenes.map((s) => [s.environmentId, s.blocks.map((x) => (x.kind === "dialogue" ? [x.characterIds, x.delivery, x.text] : x.text))]));

/**
 * Put new breakdowns in place of the old ones for some script beats, in script order. Approved
 * (locked) beats survive: a script beat that has any keeps its whole breakdown.
 */
export function mergeBreakdown(script: ScriptBeat[], old: DirectedBeat[], fresh: DirectedBeat[], ids: string[]): DirectedBeat[] {
  const locked = new Set(old.filter((b) => b.status === "approved").map((b) => b.scriptBeatId));
  return script.flatMap((s) => (ids.includes(s.id) && !locked.has(s.id) ? fresh : old).filter((b) => b.scriptBeatId === s.id));
}

/** Seconds a spoken line needs. */
export const lineSeconds = (text: string) => r2(Math.max(0.8, text.trim().split(/\s+/).length / 2.6 + 0.25));

/** Lines follow each other inside the beat, and the beat is long enough to say them. */
export function layLines(lines: Omit<DirectedLine, "at" | "seconds" | "id">[], seconds: number): { lines: DirectedLine[]; seconds: number } {
  let t = 0.2;
  const out = lines.map((l) => {
    const s = lineSeconds(l.text);
    const line: DirectedLine = { ...l, id: uid("ln"), at: r2(t), seconds: s };
    t += s + 0.2;
    return line;
  });
  return { lines: out, seconds: r2(Math.min(15, Math.max(seconds, out.length ? t : 0))) };
}

/* ───────────────────────── Drafting without AI ───────────────────────── */

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const firstSentence = (s: string) => s.split(/(?<=[.!?])\s/)[0] ?? s;

/** One beat for each step the script names ("runs, then jumps"), sharing the shot's time. */
function draftActs(b: DirectedBeat): Act[] {
  const steps = b.action.split(/;\s*|,?\s+(?:and )?then\s+|(?<=[.!?])\s+/).map((x) => x.trim().replace(/[.\s]+$/, "")).filter((x) => x.length > 2 && !/^(an? )?(extreme |medium |very )?(wide|close|medium|close-up|establishing)( shot)? (on|of)\b/i.test(x)).slice(0, 5);
  const n = steps.length || 1;
  return (steps.length ? steps : [b.action]).map((action, i) => ({
    id: `b${i + 1}`,
    who: b.who[0] ?? "",
    start: r2((b.seconds * i) / n),
    end: r2((b.seconds * (i + 1)) / n),
    intent: b.intent,
    action: cap(action),
    from: i ? "As the last beat ends" : b.startPose,
    to: i === n - 1 ? b.endPose : "Ready for the next beat",
    path: i ? "Carries on" : b.path,
    spacing: b.speed,
    weight: b.weight,
    secondary: "Loose parts trail a little and settle",
    contact: "Feet on the ground",
    cues: b.sound,
  }));
}

/** A complete, plain breakdown read straight from the script: one directed beat per action block. */
export function draftBreakdown(p: Pick<Project, "script" | "characters" | "environments"> & Partial<Pick<Project, "type" | "title">>, ids: string[]): DirectedBeat[] {
  const out: DirectedBeat[] = [];
  const named = (t: string) => p.characters.filter((c) => new RegExp(`\\b${c.name.replace(/[^\w ]/g, ".")}\\b`, "i").test(t)).sort((a, b) => t.toLowerCase().indexOf(a.name.toLowerCase()) - t.toLowerCase().indexOf(b.name.toLowerCase()));
  for (const sb of p.script.filter((b) => ids.includes(b.id))) {
    let n = 0;
    for (const scene of sb.scenes) {
      const env = p.environments.find((e) => e.id === scene.environmentId);
      // Lines play over the action they follow.
      const groups: { action: string; start: number; end: number; lines: Omit<DirectedLine, "at" | "seconds" | "id">[] }[] = [];
      for (const bl of scene.blocks) {
        if (bl.kind === "action") groups.push({ action: bl.text, start: bl.start, end: bl.end, lines: [] });
        else if (bl.kind === "dialogue") {
          if (!groups.length) groups.push({ action: `${bl.delivery ? cap(bl.delivery) : "Speaks"}`, start: bl.start, end: bl.end, lines: [] });
          groups.at(-1)!.lines.push({ who: bl.characterIds[0] ?? "", text: bl.text, delivery: bl.delivery });
        }
      }
      for (const g of groups) {
        const text = g.action.toLowerCase();
        const cast = named(g.action);
        const who = [...new Set([...cast.map((c) => c.id), ...g.lines.map((l) => l.who)])].filter(Boolean);
        if (!who.length && p.characters[0]) who.push(p.characters[0].id);
        const lead = p.characters.find((c) => c.id === who[0]);
        // A name can be a verb too ("Bolt"), so read the action without the names.
        const plain = p.characters.reduce((t, c) => t.replaceAll(c.name.toLowerCase(), "·"), text);
        const moves = /\b(run|sprint|race|chase|dash|bolt|walk|stride|roll|enter|leave|cross|climb|jump|leap|fly|drive|slide|burst|follow|step|zip|enter)/.exec(plain)?.[1];
        const toRight = !/\bleft\b/.test(text) || /from the left/.test(text);
        const size = n === 0 ? "wide" : g.lines.length ? "medium" : /\b(hand|face|eye|button|label|look|smile|stare)/.test(text) ? "close" : "medium wide";
        const laid = layLines(g.lines, Math.max(1.5, Math.min(12, g.end - g.start)));
        n++;
        out.push({
          id: uid("db"),
          scriptBeatId: sb.id,
          environmentId: scene.environmentId,
          purpose: n === 1 ? sb.summary || `Opens ${sb.title.toLowerCase()}.` : firstSentence(g.action),
          intent: lead?.want || `${lead?.name ?? "The subject"} wants to get through this moment.`,
          emotion: g.lines[0]?.delivery || (/\b(fall|crash|alarm|storm|chase)/.test(text) ? "Alarmed" : "Focused"),
          who,
          action: g.action,
          startPose: moves ? "Standing, weight forward, ready to go" : "Standing, relaxed",
          endPose: moves ? "Standing, just arrived" : "Standing, settled",
          eyeline: who[1] ? p.characters.find((c) => c.id === who[1])?.name ?? "Ahead" : "Ahead, where they are going",
          seconds: laid.seconds,
          path: moves ? `${cap(moves)}s about 3 metres to the ${toRight ? "right" : "left"}` : "Stays in place",
          speed: moves ? (/(run|sprint|race|chase|dash|bolt|burst|leap)/.test(moves) ? "Fast, easing to a stop" : "Even, easing to a stop") : "Still",
          weight: moves ? "Leans into the start and settles on the stop" : "Balanced on both feet",
          staging: {
            world: `Near the middle of ${env?.name ?? "the set"}${who.length > 1 ? ", about a metre apart" : ""}`,
            screenStart: moves ? (toRight ? "Left" : "Right") : "Centre",
            screenEnd: moves ? (toRight ? "Right" : "Left") : "Centre",
            direction: moves ? (toRight ? "Left to right" : "Right to left") : "None",
            depth: "Midground, at a steady distance",
            facing: moves ? "The way they travel" : "Towards the camera, slightly to one side",
          },
          camera: { size: cap(size), angle: "Front, slightly to one side", height: /\b(tower|giant|loom|hero)/.test(text) ? "Low" : "Eye level", lens: size === "close" ? "50 mm" : "28 mm", move: moves ? "Tracks alongside" : n === 1 ? "Slow push in" : "Static", follows: lead?.name ?? "The action", timing: moves ? "Follows a moment behind, and settles after them" : "Eases in and out" },
          cut: { reason: n === 1 ? "New place or moment" : "The next action starts", point: n === 1 ? "On the first clear pose" : "As the action begins", transition: "Hard cut", mustMatch: n === 1 ? "Nothing carries over" : "Position and direction of travel" },
          surroundings: env?.lighting || "Even light; feet stay on the ground",
          sound: moves ? "Footsteps" : "Room tone",
          // A lesson names each part on screen; only words from the script or the idea are used.
          overlay: p.type === "educational" && n === 1 ? `"${(/question/i.test(sb.title) && p.title) || sb.title}" label` : "",
          lines: laid.lines,
          assumed: ["intent", "emotion", "startPose", "endPose", "eyeline", "path", "speed", "weight", "staging.world", "staging.screenStart", "staging.screenEnd", "staging.direction", "camera.size", "camera.angle", "camera.height", "camera.lens", "camera.move", "cut.reason", "cut.mustMatch", "surroundings", "sound"],
          status: "draft",
        });
      }
    }
  }
  for (const b of out) {
    b.acts = draftActs(b);
    syncShot(b);
  }
  const names = Object.fromEntries(p.characters.map((c) => [c.id, c.name]));
  for (const b of out) b.overlays = planLabel(b, names);
  return out;
}
