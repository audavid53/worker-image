// Phase 5: split the film into render segments (≤ 10/15/30 s, cut on shot boundaries) and compile
// each segment's timeline data into a prompt for a chosen video model.
import { sheetPicture } from "./world";
import { cameraMoments, cameraTags, describeCamera, solveCamera } from "./camera";
import { beatAt, environmentForBeat, lookupAt, subjectAt, subjectName, aspectRatio, subjectsInBeat, trackOf } from "./scene-state";
import type { ActionClip, Beat, DialogueClip, Environment, PlateCamera, Project, RenderSegment, ShotClip, SoundClip, VideoModel, Vec3 } from "./types";
import { formatTime } from "./utils";
import { beatSpans, fingerprint } from "./directed";
import { specFor } from "./scene/spec";
import { collectScenes } from "./scene/segment";
import { coveredArea, filmOverlays } from "./overlay";
import { describePacing, motionAt } from "./keys";
import { holdSentence, MOTION_INFO, POSE_INFO } from "./motions";

const EPS = 1e-6;

export function shotsInRange(project: Project, start: number, end: number): ShotClip[] {
  return project.timeline.clips
    .filter((c): c is ShotClip => c.kind === "shot" && c.start < end - EPS && c.end > start + EPS)
    .sort((a, b) => a.start - b.start);
}

/**
 * Greedy packing: consecutive shots join a segment while it stays ≤ chunk seconds.
 * A single shot longer than the chunk is split into equal parts. Segments never cross a beat.
 */
export function buildSegments(project: Project, chunk: number, previous: RenderSegment[] = []): RenderSegment[] {
  const out: RenderSegment[] = [];
  const keep = (s: RenderSegment) => {
    const old = previous.find((p) => Math.abs(p.start - s.start) < 0.05 && Math.abs(p.end - s.end) < 0.05);
    // Keep everything recorded on the segment (video, previz, first frame, running job, note); only its timing is rebuilt.
    out.push(old ? { ...old, ...s } : s);
  };
  for (const beat of project.timeline.beats) {
    const shots = shotsInRange(project, beat.start, beat.end).map((s) => ({ ...s, start: Math.max(s.start, beat.start), end: Math.min(s.end, beat.end) }));
    let n = 0;
    const mk = (start: number, end: number, shotIds: string[]): RenderSegment => ({ id: `${beat.id}-r${++n}`, beatId: beat.id, start, end, shotIds });
    if (!shots.length) {
      for (let t = beat.start; t < beat.end - EPS; t += chunk) keep(mk(t, Math.min(beat.end, t + chunk), []));
      continue;
    }
    let cur: typeof shots = [];
    const flush = () => {
      if (cur.length) keep(mk(cur[0].start, cur[cur.length - 1].end, cur.map((s) => s.shotId)));
      cur = [];
    };
    for (const s of shots) {
      const dur = s.end - s.start;
      if (dur > chunk + EPS) {
        flush();
        const parts = Math.ceil(dur / chunk - EPS);
        const step = dur / parts;
        for (let i = 0; i < parts; i++) keep(mk(s.start + i * step, s.start + (i + 1) * step, [s.shotId]));
        continue;
      }
      const curStart = cur[0]?.start ?? s.start;
      if (s.end - curStart > chunk + EPS) flush();
      cur.push(s);
    }
    flush();
  }
  return out;
}

/**
 * Fingerprint of everything the captured previz shows. When it differs from the one stored with a
 * segment's previz, the animatic has changed since and the previz must be captured again.
 */
export function previzKey(project: Project, seg: Pick<RenderSegment, "start" | "end">): string {
  const inRange = (x: { start: number; end: number }) => x.start < seg.end - EPS && x.end > seg.start + EPS;
  const beats = project.timeline.beats.filter(inRange);
  // AI-built scenes: what is seen is the scenes' code and what they were built on.
  if (project.engine === "scenes") return fingerprint([seg.start, seg.end, project.aspect, beatSpans(project).filter(inRange).map((s) => [s.start, s.beat.scene ? specFor(project, s.beat) : null])]);
  const seen = JSON.stringify([
    seg.start,
    seg.end,
    project.aspect,
    project.bodies,
    beats,
    // Everything in these beats, not only the segment: an earlier action decides where a body stands now.
    project.timeline.clips.filter((c) => (c.kind === "action" || c.kind === "shot" || c.kind === "scene") && beats.some((b) => c.start < b.end && c.end > b.start)),
    project.characters.map((c) => [c.id, c.color, c.blockout, c.model?.url]),
    project.environments.map((e) => [e.id, e.size, e.floorColor, e.skyColor, e.objects]),
  ]);
  let h = 5381;
  for (let i = 0; i < seen.length; i++) h = ((h * 33) ^ seen.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}-${seen.length.toString(36)}`;
}

/* ───────────────────────── Natural-language blocking ───────────────────────── */

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Where each subject sits in frame at time t through a shot's camera, in words. */
export function blockingWords(project: Project, shot: ShotClip, t: number): string[] {
  const aspect = aspectRatio(project);
  const lookup = lookupAt(project, t);
  const cam = solveCamera(shot, trackOf(project), t, aspect);
  if (!cam) return [];
  const fwd = norm(sub(cam.target, cam.position));
  const right = norm([-fwd[2], 0, fwd[0]]);
  const tanV = Math.tan((cam.fov * Math.PI) / 360);
  const tanH = tanV * aspect;
  const focusDist = Math.hypot(...sub(cam.target, cam.position));
  const beat = beatAt(project, t);
  const ids = beat ? Object.keys(beat.marks) : [];
  const lines: string[] = [];
  for (const id of ids) {
    const s = lookup(id);
    if (!s || !project.characters.some((c) => c.id === id)) continue;
    const centre: Vec3 = [s.position[0], s.position[1] + s.height * 0.6, s.position[2]];
    const v = sub(centre, cam.position);
    const depth = dot(v, fwd);
    if (depth <= 0.1) continue;
    const x = dot(v, right) / (depth * tanH);
    if (Math.abs(x) > 1.15) continue;
    const side = x < -0.33 ? "frame left" : x > 0.33 ? "frame right" : "centre frame";
    const plane = depth < focusDist * 0.7 ? "foreground" : depth > focusDist * 1.5 ? "background" : "mid-ground";
    const rel = ((((s.facing - Math.atan2(-fwd[0], -fwd[2]) * (180 / Math.PI)) % 360) + 540) % 360) - 180;
    const facingWords = Math.abs(rel) < 45 ? "facing camera" : Math.abs(rel) > 135 ? "back to camera" : rel > 0 ? "turned to frame right" : "turned to frame left";
    lines.push(`${subjectName(project, id)}: ${side}, ${plane}, ${facingWords}`);
  }
  return lines;
}


/* ───────────────────────── Screen-space blocking over time ───────────────────────── */

interface Screen {
  x: number; // -1 (left edge) … 1 (right edge); beyond is off screen
  depth: number; // metres along the lens axis
  frac: number; // subject height / frame height
  focusDist: number;
}

/** Where a subject sits through a shot's camera at time t (undefined behind the camera). */
export function screenOf(project: Project, shot: ShotClip, id: string, t: number): Screen | undefined {
  const aspect = aspectRatio(project);
  const lookup = lookupAt(project, t);
  const cam = solveCamera(shot, trackOf(project), t, aspect);
  const s = lookup(id);
  if (!cam || !s) return undefined;
  const fwd = norm(sub(cam.target, cam.position));
  const right = norm([-fwd[2], 0, fwd[0]]);
  const tanV = Math.tan((cam.fov * Math.PI) / 360);
  const centre: Vec3 = [s.position[0], s.position[1] + s.height * 0.6, s.position[2]];
  const v = sub(centre, cam.position);
  const depth = dot(v, fwd);
  if (depth <= 0.1) return undefined;
  return { x: dot(v, right) / (depth * tanV * aspect), depth, frac: s.height / (2 * depth * tanV), focusDist: Math.hypot(...sub(cam.target, cam.position)) };
}

const sideWord = (x: number) => (x < -1.05 ? "off-screen left" : x > 1.05 ? "off-screen right" : x < -0.33 ? "frame left" : x > 0.33 ? "frame right" : "centre frame");
const planeWord = (s: Screen) => (s.depth < s.focusDist * 0.7 ? "foreground" : s.depth > s.focusDist * 1.5 ? "background" : "mid-ground");
const placeWords = (s: Screen) => (Math.abs(s.x) > 1.05 ? sideWord(s.x) : `${sideWord(s.x)}, ${planeWord(s)}`);

/** "about a third of the frame tall" */
export function sizeWords(frac: number): string {
  if (frac >= 1.1) return "larger than the frame (cropped)";
  if (frac >= 0.85) return "filling the frame height";
  if (frac >= 0.6) return "about two-thirds of the frame tall";
  if (frac >= 0.42) return "about half the frame tall";
  if (frac >= 0.26) return "about a third of the frame tall";
  if (frac >= 0.16) return "about a fifth of the frame tall";
  return "small in the frame";
}

/** How big the characters in frame read at time t: the framing the model must keep. */
export function framingWords(project: Project, shot: ShotClip, t: number): string {
  const ids = subjectsInBeat(project, beatAt(project, t)).filter((id) => project.characters.some((c) => c.id === id));
  const seen = ids.map((id) => ({ id, s: screenOf(project, shot, id, t) })).filter((x): x is { id: string; s: Screen } => !!x.s && Math.abs(x.s.x) <= 1.05);
  if (!seen.length) return "";
  const groups = new Map<string, string[]>();
  for (const { id, s } of seen) {
    const w = sizeWords(s.frac);
    groups.set(w, [...(groups.get(w) ?? []), subjectName(project, id)]);
  }
  return [...groups].map(([w, names]) => `${names.join(", ")} ${w}`).join("; ");
}

/**
 * Every move inside a shot, read from the paths through that shot's camera: where it starts and
 * ends on screen, who it passes in front of or behind, and its spacing. Edits to a path in the
 * preview change these words directly.
 */
export function movementWords(project: Project, shot: ShotClip, from: number, to: number): string[] {
  const out: string[] = [];
  const beat = beatAt(project, from);
  const others = subjectsInBeat(project, beat).filter((id) => project.characters.some((c) => c.id === id));
  const moves = project.timeline.clips
    .filter((c): c is ActionClip => c.kind === "action" && c.path.length > 0 && !c.holder && c.start < to - EPS && c.end > from + EPS)
    .sort((a, b) => a.start - b.start);
  for (const a of moves) {
    const t0 = Math.max(a.start, from) + 0.01;
    const t1 = Math.min(a.end, to) - 0.01;
    const p0 = screenOf(project, shot, a.subjectId, t0);
    const p1 = screenOf(project, shot, a.subjectId, t1);
    if (!p0 || !p1) continue;
    const name = subjectName(project, a.subjectId);
    const crossings: string[] = [];
    const N = 16;
    const prev: Record<string, number> = {};
    for (let i = 0; i <= N; i++) {
      const t = t0 + ((t1 - t0) * i) / N;
      const me = screenOf(project, shot, a.subjectId, t);
      if (!me) continue;
      for (const o of others) {
        if (o === a.subjectId) continue;
        const them = screenOf(project, shot, o, t);
        if (!them || Math.abs(them.x) > 1.05) continue;
        const d = me.x - them.x;
        if (prev[o] !== undefined && Math.sign(prev[o]) !== Math.sign(d) && Math.abs(me.x) <= 1.1) {
          const w = `passing ${me.depth < them.depth ? "in front of" : "behind"} ${subjectName(project, o)}`;
          if (!crossings.includes(w)) crossings.push(w);
        }
        prev[o] = d;
      }
    }
    const verb = MOTION_INFO[motionAt(a, 0.3).motion]?.prompt ?? "moves";
    const start = Math.abs(p0.x) > 1.05 ? `enters from ${sideWord(p0.x)}` : `starts ${placeWords(p0)}`;
    const toward = p1.depth < p0.depth * 0.7 ? ", coming towards the camera" : p1.depth > p0.depth * 1.4 ? ", going away from the camera" : "";
    const end = a.end <= to + EPS ? (Math.abs(p1.x) > 1.05 ? `and exits ${sideWord(p1.x)}` : `and ends ${placeWords(p1)}`) : `and is still moving at the cut (${placeWords(p1)})`;
    const pace = a.timing ? `; spacing: ${describePacing(a.timing)}` : "";
    out.push(`${name} ${start}, ${verb}${toward}${crossings.length ? `, ${crossings.join(", ")}` : ""}, ${end}${pace}`);
  }
  return out;
}

/** Objects held or carried during a window, as sentences. */
export function holdWords(project: Project, from: number, to: number): string[] {
  const out: string[] = [];
  for (const c of project.timeline.clips) {
    if (c.kind !== "action" || !c.holder || !(c.start < to - EPS && c.end > from + EPS)) continue;
    const w = holdSentence(subjectName(project, c.subjectId), subjectName(project, c.holder.id), c.holder.at);
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

/* ───────────────────────── Look (style and lighting per beat / shot) ───────────────────────── */

export function lookFor(project: Project, beat: Beat | undefined, shot: ShotClip | undefined): { lighting: string; grade: string; refUrl?: string } {
  const env = environmentForBeat(project, beat);
  return {
    lighting: shot?.look?.lighting || beat?.look?.lighting || env?.lighting || project.style.lighting,
    grade: shot?.look?.grade || beat?.look?.grade || "",
    refUrl: shot?.look?.refUrl || beat?.look?.refUrl,
  };
}

/* ───────────────────────── Reference pictures and the set's perspective ───────────────────────── */

export interface PromptRef {
  label: string;
  url: string;
  kind: "frame" | "character" | "set" | "look" | "style";
  /** Set pictures: the camera the picture was taken from. */
  plate?: PlateCamera;
  /** Characters: a three-panel sheet (lib/world.ts SHEET), not a single view. */
  sheet?: boolean;
}

export function shotCameraAt(project: Project, shot: ShotClip | undefined, t: number) {
  if (!shot) return undefined;
  return solveCamera(shot, trackOf(project), t, aspectRatio(project));
}

/** The set picture whose camera looks most like this shot's camera (front plate vs reverse angle). */
export function nearestSetPicture(env: Environment | undefined, cam: { position: Vec3; target: Vec3 } | undefined): { name: string; url: string; plate?: PlateCamera } | undefined {
  if (!env) return undefined;
  const main = env.imageUrl ?? env.refUrl;
  const options = [...(main ? [{ name: env.name, url: main, plate: env.plate }] : []), ...(env.views ?? []).map((v) => ({ name: `${env.name} (${v.name})`, url: v.url, plate: v.plate }))];
  if (!options.length) return undefined;
  if (!cam) return options[0];
  const f = norm(sub(cam.target, cam.position));
  const score = (o: (typeof options)[number]) => {
    if (!o.plate) return 0.5;
    const pf = norm(sub(o.plate.target, o.plate.position));
    return 1 - dot(f, pf); // 0 same direction … 2 opposite
  };
  return options.reduce((best, o) => (score(o) < score(best) ? o : best), options[0]);
}

/** The pictures sent with a segment, in order. The prompt numbers them the same way. */
export function segmentReferences(project: Project, segment: RenderSegment): PromptRef[] {
  const d = collectSegment(project, segment);
  const beat = project.timeline.beats.find((b) => b.id === segment.beatId) ?? beatAt(project, segment.start);
  const env = environmentForBeat(project, beat);
  const firstShot = shotsInRange(project, segment.start, segment.end)[0];
  const refs: PromptRef[] = [];
  for (const c of project.characters) {
    const sheet = sheetPicture(c);
    const url = sheet ?? c.imageUrl ?? c.refUrl;
    if (url && d.characters.some((x) => x.name === c.name)) refs.push({ label: c.name, url, kind: "character", ...(sheet ? { sheet: true } : {}) });
  }
  const set = nearestSetPicture(env, shotCameraAt(project, firstShot, Math.max(segment.start, firstShot?.start ?? 0) + 0.01));
  if (set) refs.push({ label: set.name, url: set.url, kind: "set", plate: set.plate });
  const look = lookFor(project, beat, firstShot);
  if (look.refUrl) refs.push({ label: "Look", url: look.refUrl, kind: "look" });
  const style = project.style.imageUrl ?? project.style.refUrl;
  if (style) refs.push({ label: "Style", url: style, kind: "style" });
  return refs;
}

/** How this shot's camera differs from the camera of the set picture, so the model can re-project the set. */
export function perspectiveWords(plate: PlateCamera | undefined, cam: { position: Vec3; target: Vec3; fov: number } | undefined): string {
  if (!plate || !cam) return "";
  const pf = norm(sub(plate.target, plate.position));
  const cf = norm(sub(cam.target, cam.position));
  const yaw = ((Math.atan2(cf[0], cf[2]) - Math.atan2(pf[0], pf[2])) * 180) / Math.PI;
  const d = ((yaw + 540) % 360) - 180;
  const right: Vec3 = norm([-pf[2], 0, pf[0]]);
  const move = sub(cam.position, plate.position);
  const lateral = dot(move, right);
  const ahead = dot(move, [pf[0], 0, pf[2]]);
  const up = move[1];
  const bits: string[] = [];
  if (Math.abs(d) > 135) bits.push("the reverse angle (looking back the other way)");
  else if (Math.abs(d) > 10) bits.push(`turned about ${Math.round(Math.abs(d))}° to the ${d > 0 ? "left" : "right"}`);
  else bits.push("looking the same way");
  if (Math.abs(lateral) > 0.4) bits.push(`${Math.abs(lateral).toFixed(1)} m to the ${lateral > 0 ? "right" : "left"}`);
  if (Math.abs(ahead) > 0.5) bits.push(`${Math.abs(ahead).toFixed(1)} m ${ahead > 0 ? "further in" : "further back"}`);
  if (Math.abs(up) > 0.25) bits.push(`${Math.abs(up).toFixed(1)} m ${up > 0 ? "higher" : "lower"}`);
  const lens = Math.round(12 / Math.tan((cam.fov * Math.PI) / 360));
  const plateLens = Math.round(plate.lens);
  if (Math.abs(lens - plateLens) > 4) bits.push(`on a ${lens} mm lens instead of ${plateLens} mm`);
  return `Compared with the set picture's camera, this shot is ${bits.join(", ")}: keep the set's layout exactly and change only the perspective.`;
}

/* ───────────────────────── Prompt compilation ───────────────────────── */

export interface SegmentData {
  segment: RenderSegment;
  duration: number;
  environment?: { name: string; description: string; lighting: string; mood: string };
  characters: { name: string; look: string }[];
  props: { name: string; description: string }[];
  shots: {
    id: string;
    from: number;
    to: number;
    camera: string;
    /** MiniMax-style bracket commands for the camera's moves in this window. */
    tags: string;
    /** The same commands, each with the seconds it covers. */
    moments: { at: number; end: number; tag: string }[];
    /** On-screen size of the characters at the start of the shot. */
    framing: string;
    blocking: string[];
    /** Moves read from the paths through this shot's camera (crossings, entries, exits, spacing). */
    movement: string[];
    /** Objects held or carried in this shot. */
    holds: string[];
    /** Lighting and grade for this shot (shot > beat > set). */
    look: { lighting: string; grade: string };
    /** Where the shot's camera stands relative to the set picture's camera. */
    perspective: string;
    /** True when every acting character plays a real motion clip (the previz carries the motion). */
    detailed: boolean;
    /** More to say about the shot, from the plan. */
    notes?: string[];
    actions: { at: number; end: number; who: string; text: string }[];
    dialogue: { at: number; end: number; who: string; delivery: string; text: string }[];
    sounds: { at: number; text: string }[];
  }[];
  ambience: string[];
  scriptAction: string[];
}

/** An action in words: label, what the body does (motion + end pose), notes and spacing. */
function actionText(a: ActionClip): string {
  const bits = [a.label];
  const m = MOTION_INFO[a.motion]?.prompt;
  if (m && !["idle", "walk", "run"].includes(a.motion)) bits.push(m);
  const pose = POSE_INFO[a.pose]?.prompt;
  if (pose && a.pose !== "stand") bits.push(`ending ${pose}`);
  if (a.sections?.length) {
    const seq = a.sections.map((x) => MOTION_INFO[x.motion]?.prompt ?? x.motion).filter((x, i, arr) => arr.indexOf(x) === i);
    if (seq.length > 1) bits.push(`then ${seq.slice(1).join(", then ")}`);
  }
  if (a.pathNote && a.pathNote !== "—" && a.pathNote !== "Holds position") bits.push(`path: ${a.pathNote}`);
  if (a.motionNote && a.motionNote !== a.label && a.motionNote !== a.motion) bits.push(`motion: ${a.motionNote}`);
  if (a.timing && a.path.length) bits.push(`spacing: ${describePacing(a.timing)}`);
  return bits.join("; ");
}

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) => aStart < bEnd - EPS && aEnd > bStart + EPS;

/** Does anyone the shot is on travel during [from, to]? (A camera riding with them is tracking.) */
function travels(project: Project, shot: ShotClip, from: number, to: number): boolean {
  const ids = new Set(shot.params.keys.flatMap((k) => k.on));
  for (const id of ids) {
    const a = subjectAt(project, id, from + 0.01);
    const b = subjectAt(project, id, Math.max(from + 0.01, to - 0.01));
    if (a && b && Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]) > 0.5) return true;
  }
  return false;
}

export function collectSegment(project: Project, segment: RenderSegment): SegmentData {
  if (project.engine === "scenes") return collectScenes(project, segment);
  const { start, end } = segment;
  const beat = project.timeline.beats.find((b) => b.id === segment.beatId) ?? beatAt(project, start);
  const env = environmentForBeat(project, beat);
  const name = (id: string) => subjectName(project, id);
  const clips = project.timeline.clips.filter((c) => overlaps(c.start, c.end, start, end));
  const actions = clips.filter((c): c is ActionClip => c.kind === "action");
  const dialogue = clips.filter((c): c is DialogueClip => c.kind === "dialogue");
  const sounds = clips.filter((c): c is SoundClip => c.kind === "sfx" || c.kind === "music");
  const ambience = clips.filter((c): c is SoundClip => c.kind === "ambience");

  const present = new Set<string>([...actions.map((a) => a.subjectId), ...dialogue.map((d) => d.characterId), ...(beat ? Object.keys(beat.marks) : [])]);
  const characters = project.characters.filter((c) => present.has(c.id)).map((c) => ({ name: c.name, look: c.prompt || c.appearance }));
  const props = (env?.objects ?? []).filter((o) => o.animated && present.has(o.id)).map((o) => ({ name: o.name, description: o.description ?? o.shape }));

  const shotClips = shotsInRange(project, start, end);
  const windows = shotClips.length ? shotClips.map((s) => ({ shot: s as ShotClip | undefined, from: Math.max(start, s.start), to: Math.min(end, s.end) })) : [{ shot: undefined, from: start, to: end }];

  const setPicture = nearestSetPicture(env, shotCameraAt(project, shotClips[0], Math.max(start, shotClips[0]?.start ?? start) + 0.01));
  const shots = windows.map(({ shot, from, to }) => {
    const inWin = <T extends { start: number; end: number }>(xs: T[]) => xs.filter((x) => overlaps(x.start, x.end, from, to)).sort((a, b) => a.start - b.start);
    const at = (t: number) => Math.max(0, Math.max(t, from) - start);
    const until = (t: number) => Math.min(t, to) - start;
    const acting = inWin(actions).filter((a) => project.characters.some((c) => c.id === a.subjectId));
    return {
      id: shot?.shotId ?? "—",
      from: from - start,
      to: to - start,
      camera: shot ? describeCamera(shot, name, from, to) : "Camera: wide establishing view.",
      tags: shot ? cameraTags(shot, from, to, travels(project, shot, from, to)) : "[Static shot]",
      moments: shot ? cameraMoments(shot, from, to, travels(project, shot, from, to)).map((m) => ({ at: m.at - start, end: m.end - start, tag: m.tag })) : [{ at: from - start, end: to - start, tag: "[Static shot]" }],
      framing: shot ? framingWords(project, shot, from + 0.01) : "",
      blocking: shot ? blockingWords(project, shot, from + 0.01) : [],
      movement: shot ? movementWords(project, shot, from, to) : [],
      holds: holdWords(project, from, to),
      look: lookFor(project, beat, shot),
      perspective: shot ? perspectiveWords(setPicture?.plate, shotCameraAt(project, shot, from + 0.01)) : "",
      detailed: acting.length > 0 && acting.every((a) => !!a.clipUrl),
      // Held props are described once, as Props (holds).
      actions: inWin(actions)
        .filter((a) => !a.holder)
        .map((a) => ({ at: at(a.start), end: until(a.end), who: name(a.subjectId), text: actionText(a) })),
      dialogue: inWin(dialogue).map((d) => ({ at: at(d.start), end: until(d.end), who: name(d.characterId), delivery: d.delivery, text: d.text })),
      sounds: [
        ...inWin(sounds).map((x) => ({ at: at(x.start), text: x.text })),
        ...inWin(actions)
          .filter((a) => a.sound && a.sound !== "—")
          .map((a) => ({ at: at(a.start), text: a.sound })),
      ].filter((x, i, arr) => arr.findIndex((y) => y.text === x.text) === i),
    };
  });

  const scriptAction: string[] = [];
  for (const b of project.script)
    for (const sc of b.scenes)
      for (const bl of sc.blocks) if (bl.kind === "action" && overlaps(bl.start, bl.end, start, end)) scriptAction.push(bl.text);

  return {
    segment,
    duration: end - start,
    environment: env ? { name: env.name, description: env.description, lighting: env.lighting, mood: env.mood } : undefined,
    characters,
    props,
    shots,
    ambience: [...new Set(ambience.map((a) => a.text))],
    scriptAction,
  };
}


const AVOID = "No on-screen text, captions, subtitles or watermarks. Keep every character on-model and consistent between shots. No extra characters.";

const REF_KIND: Record<PromptRef["kind"], string> = {
  frame: "the first frame of the 3D block-out (composition and camera)",
  character: "character sheet",
  set: "the set",
  look: "the look (lighting and colour) for this part",
  style: "the overall style",
};

const SHEET_WORDS = " (one person in three views: the outfit from the front with the head left out, the outfit from behind, and the face close up; take the face from the close-up and never show the panels)";

/** The reference pictures and the previz, named the way the studio writes them (@Image1, @Video1). */
export function referenceLines(refs: PromptRef[], video: boolean, detailed: boolean, blocks: boolean | string = true): string[] {
  const out: string[] = [];
  if (refs.length) out.push(`References: ${refs.map((r, i) => `@Image${i + 1} is ${r.kind === "character" ? `${r.label}'s ${REF_KIND.character}${r.sheet ? SHEET_WORDS : ""}` : r.kind === "set" ? `${REF_KIND.set} (${r.label})` : REF_KIND[r.kind]}`).join("; ")}.`);
  if (video)
    out.push(
      detailed
        ? "@Video1 is the 3D animatic of this shot: follow its camera, lens, framing, set layout, timing and body motion closely, and restyle it into the final look."
        : "@Video1 is the 3D block-out of this shot: copy its camera, lens, framing, set layout, where everyone stands and when they move. Its bodies are placeholders holding poses, so animate everyone naturally and expressively as described. Objects carried in hands are not shown in it; add them as described.",
    );
  if (video && blocks) out.push(typeof blocks === "string" ? blocks : BLOCK_LEGEND);
  return out;
}

/** How to read the block-out: every placeholder is coded by side, so facing reads at a glance. */
export const BLOCK_LEGEND =
  "In the block-out, each character is two boxes, a body and a head, coded by side: red is their front, green their sides, black their back, and the cap on the head is their hair colour. Box cars are coded the same way: yellow bumper and white lights at the front, red lights at the back. Read who faces where from those colours, then replace every box with the real character, vehicle or prop described here, in full detail, and replace the grey set with the real location.";



/** The same, for AI-built scenes: figures have limbs, and creatures or vehicles have shapes of their own. */
export const SCENE_LEGEND =
  "In the block-out, characters are plain jointed figures coded by side: red is their front, green their sides, black their back, and the cap on the head is their hair colour. Read who faces where from those colours, then replace every plain shape with the real character, creature, vehicle or prop described here, in full detail, and replace the plain set with the real location.";

/** The extra per-shot lines every prompt style carries. */
function shotExtras(s: SegmentData["shots"][number], baseLighting: string): string[] {
  const out: string[] = [];
  if (s.framing) out.push(`Framing: ${s.framing}.`);
  if (s.movement.length) out.push(`Movement: ${s.movement.join(". ")}.`);
  if (s.holds.length) out.push(`Props: ${s.holds.join(". ")}.`);
  if (s.look.lighting && s.look.lighting !== baseLighting) out.push(`Lighting for this shot: ${s.look.lighting}.`);
  if (s.look.grade) out.push(`Look: ${s.look.grade}.`);
  if (s.perspective) out.push(s.perspective);
  for (const n of s.notes ?? []) out.push(`${n}.`);
  return out;
}

export interface CompileOptions {
  /** The pictures actually sent, in order (default: every reference the segment has). */
  refs?: PromptRef[];
  /** Whether the previz video is sent with the prompt (default: when the segment has one). */
  video?: boolean;
  /** First-frame mode: only the block-out's first frame is sent; the words carry the rest. */
  frame?: boolean;
  /** The first frame was already drawn over with the final look. */
  drawn?: boolean;
  /** Words-only mode: nothing of the animatic is sent, so the words must carry all of it. */
  words?: boolean;
  /** The most characters the model takes (default: the usual limit of that prompt style). */
  limit?: number;
}

/** What the model is told in first-frame mode. */
export const FRAME_LINE =
  "The video starts exactly on the given first frame, a 3D block-out of this shot: keep its composition, camera, lens and where everyone stands, restyle the placeholder shapes into the characters and set described here, and animate everyone naturally as described.";

const DRAWN_LINE = "The video starts exactly on the given first frame, which is already finished: keep its characters, place, look, composition and camera position, and carry on from there as described.";

/** Where the app will draw on top of this sequence, so the model leaves it calm. Never says what is drawn: a model told about words tries to write them. */
export function roomLines(project: Project, seg: Pick<RenderSegment, "start" | "end">): string[] {
  if (project.overlaysHidden) return [];
  const areas = new Map<string, [number, number]>();
  for (const c of filmOverlays(project)) {
    const area = c.start < seg.end && c.end > seg.start ? coveredArea(c) : null;
    if (!area) continue;
    const at: [number, number] = [Math.max(0, c.start - seg.start), Math.min(seg.end, c.end) - seg.start];
    const had = areas.get(area);
    areas.set(area, had ? [Math.min(had[0], at[0]), Math.max(had[1], at[1])] : at);
  }
  return [...areas].map(([area, [at, end]]) => `${span({ at, end })} keep ${area} calm and uncluttered, with no important action there.`);
}

const secs = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const span = (x: { at: number; end: number }) => `From ${secs(x.at)} to ${secs(x.end)} s:`;

/** The usual limits when a prompt is pasted by hand. In the app the chosen model's own limit is used. */
const ONCE = "Every action happens once only, at the time given. Shorter timed lines are the moments of the longer action, never a repeat of it.";
const STYLE_LIMIT = { kling: 2500, runway: 1000, minimax: 7000, seedance: 4000 } as const;

export interface PromptPart {
  text: string;
  /** 0 is never dropped: actions, times and positions. */
  rank: number;
  /** A shorter way to say it, used before anything of rank 0 would be lost. */
  brief?: string;
  /** Parts joined with "; ", most important first: the last ones go before the look or the cast does. */
  clauses?: true;
}

/** Everything that happens in a shot in time order: camera moves, actions, lines and sounds, each with its seconds. */
function timeline(s: SegmentData["shots"][number], model: VideoModel): PromptPart[] {
  const rows: (PromptPart & { at: number; order: number })[] = [
    // MiniMax reads bracketed camera commands where they stand, so each goes beside its own moment.
    ...(model === "minimax" ? s.moments.map((m) => ({ at: m.at, order: 0, rank: 0, text: s.moments.length > 1 ? `${m.tag} from ${secs(m.at)} to ${secs(m.end)} s.` : m.tag })) : []),
    ...s.actions.map((a) => ({ at: a.at, order: 1, rank: 0, clauses: true as const, text: `${span(a)} ${a.who} — ${a.text}.`, brief: `${secs(a.at)}–${secs(a.end)}s ${a.who}: ${a.text.split(";")[0].replace(/[.\s]+$/, "")}.` })),
    ...s.dialogue.map((l) => ({ at: l.at, order: 2, rank: 1, text: `${span(l)} ${l.who}${l.delivery ? ` (${l.delivery})` : ""} says "${l.text}"` })),
    // Runway makes no sound.
    ...(model === "runway" ? [] : s.sounds.map((x) => ({ at: x.at, order: 3, rank: 3, text: `Sound at ${secs(x.at)} s: ${x.text}.` }))),
  ];
  return rows.sort((a, b) => a.at - b.at || a.order - b.order);
}

const joined = (parts: PromptPart[]) => parts.map((p) => p.text.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");

/**
 * Make a prompt fit without ever cutting a sentence: first the least important sentences go, then the
 * important ones are said shorter. `left` lists what did not fit.
 */
export function fitPrompt(parts: PromptPart[], limit: number): { text: string; left: string[] } {
  let list = parts.filter((p) => p.text.trim()).map((p) => ({ ...p }));
  const left: string[] = [];
  for (let rank = 3; rank > 0 && joined(list).length > limit; rank--) {
    for (let i = list.length - 1; i >= 0 && joined(list).length > limit; i--) {
      if (list[i].rank !== rank) continue;
      // Take sentences off the end of a part before giving it up.
      const sentences = list[i].text.match(/[^.!?|]+(?:[.!?|]+["”]?|$)\s*/g) ?? [list[i].text];
      while (sentences.length && joined(list).length > limit) {
        left.unshift(sentences.pop()!.trim());
        list[i].text = sentences.join("").replace(/[|\s]+$/, "").replace(/([^.!?"”:\])|])$/, "$1.");
      }
    }
    list = list.filter((p) => p.text.trim());
    // How something moves goes before who it is and where: one detail from every action at a time.
    for (let more = rank === 3; more && joined(list).length > limit; ) {
      more = false;
      for (let i = list.length - 1; i >= 0 && joined(list).length > limit; i--) {
        const c = list[i].clauses ? list[i].text.split("; ") : [];
        if (c.length <= 3) continue;
        list[i].text = `${c.slice(0, -1).join("; ")}.`;
        more = true;
      }
    }
  }
  for (const p of list) {
    if (joined(list).length <= limit) break;
    if (p.brief !== undefined) p.text = p.brief;
  }
  list = list.filter((p) => p.text.trim());
  while (list.length > 1 && joined(list).length > limit) left.unshift(list.pop()!.text);
  return { text: joined(list), left };
}

export function compilePrompt(project: Project, segment: RenderSegment, model: VideoModel, opts: CompileOptions = {}): string {
  const d = collectSegment(project, segment);
  const dur = Math.round(d.duration * 10) / 10;
  const aspect = project.aspect;
  const cast = d.characters.map((c) => `${c.name}: ${c.look}`);
  const env = d.environment;
  const refs = opts.refs ?? segmentReferences(project, segment);
  const video = !opts.words && (opts.video ?? !!segment.previzUrl);
  const blocks = project.engine === "scenes" ? SCENE_LEGEND : (project.bodies ?? "blocks") === "blocks";
  const refLines = opts.frame && opts.drawn ? [DRAWN_LINE] : opts.frame ? [FRAME_LINE, ...(blocks ? [typeof blocks === "string" ? blocks : BLOCK_LEGEND] : [])] : referenceLines(refs, video, d.shots.every((s) => s.detailed), blocks);
  const room = roomLines(project, segment);
  const baseLighting = env?.lighting ?? "";
  const lightLine = d.shots[0]?.look.lighting ? `Lighting: ${d.shots[0].look.lighting}.` : "";

  if (model === "veo" || model === "sora") {
    // Shot-by-shot with spoken lines in quotes; both models generate synced audio.
    const lines: string[] = [];
    lines.push(`${project.style.prompt}`);
    lines.push(`Format: ${aspect}, ${dur} seconds, ${d.shots.length} shot${d.shots.length > 1 ? "s" : ""} with hard cuts.`);
    lines.push(...refLines);
    if (env) lines.push(`Setting — ${env.name}: ${env.description} ${lightLine} Mood: ${env.mood}.`);
    if (cast.length) lines.push(`Characters — ${cast.join(" | ")}`);
    d.shots.forEach((s, i) => {
      lines.push("");
      lines.push(`Shot ${i + 1} (${formatTime(s.from)}–${formatTime(s.to)}): ${s.camera}`);
      if (s.blocking.length) lines.push(`Blocking: ${s.blocking.join("; ")}.`);
      lines.push(...shotExtras(s, d.shots[0]?.look.lighting ?? baseLighting));
      for (const a of s.actions) lines.push(`${span(a)} ${a.who} — ${a.text}.`);
      for (const dl of s.dialogue) lines.push(`${span(dl)} ${dl.who}${dl.delivery ? `, ${dl.delivery},` : ""} says: "${dl.text}"`);
      if (s.sounds.length) lines.push(`Sound: ${s.sounds.map((x) => x.text).join("; ")}.`);
    });
    lines.push(...room);
    if (d.ambience.length) lines.push(`\nAmbience: ${d.ambience.join("; ")}.`);
    lines.push(`\n${AVOID}`);
    return lines.join("\n");
  }

  if (model === "kling" || model === "runway" || model === "minimax" || model === "seedance") {
    const look = d.shots[0]?.look.lighting ?? baseLighting;
    const many = d.shots.length > 1;
    // Lower numbers matter more: when a prompt is too long, whole sentences go, from the highest number down.
    const parts: PromptPart[] = [
      { rank: 0, text: `${aspect}, ${dur}s.` },
      { rank: 2, text: project.style.prompt },
      ...refLines.map((text, i) => ({ rank: i === 0 ? 0 : 1, text })),
      ...(env ? [{ rank: 2, text: `Scene: ${env.name}. ${env.description} ${lightLine}`.trim() }] : []),
      ...(d.shots.some((s) => s.actions.length > 1) ? [{ rank: 0, text: ONCE }] : []),
      ...(cast.length ? [{ rank: 1, text: `Cast: ${cast.join(" | ").replace(/[.\s]+$/, "")}.` }] : []),
    ];
    d.shots.forEach((s, i) => {
      if (many) parts.push({ rank: 0, text: `${i && model === "seedance" ? "[cut] " : ""}Shot ${i + 1}, ${secs(s.from)} to ${secs(s.to)} s:` });
      parts.push({ rank: 1, text: s.camera });
      if (s.blocking.length) parts.push({ rank: 0, text: `Blocking: ${s.blocking.join("; ")}.` });
      if (s.movement.length) parts.push({ rank: 0, text: `Movement: ${s.movement.join(". ")}.`, brief: "" });
      for (const text of shotExtras({ ...s, movement: [] }, look)) parts.push({ rank: 3, text });
      parts.push(...timeline(s, model));
    });
    parts.push(...room.map((text) => ({ rank: 1, text })), { rank: 1, text: AVOID });
    return fitPrompt(parts, opts.limit ?? STYLE_LIMIT[model]).text;
  }

  // Generic: fully structured, every field labelled.
  const out: string[] = [];
  out.push(`STYLE: ${project.style.prompt}`);
  out.push(`FORMAT: ${aspect} · ${dur}s · ${d.shots.length} shot(s)`);
  if (refLines.length) out.push(`REFERENCES:\n${refLines.map((l) => `- ${l}`).join("\n")}`);
  if (env) out.push(`SETTING: ${env.name} — ${env.description} | Lighting: ${d.shots[0]?.look.lighting ?? env.lighting} | Mood: ${env.mood}`);
  if (cast.length) out.push(`CAST:\n${cast.map((c) => `- ${c}`).join("\n")}`);
  if (d.props.length) out.push(`PROPS:\n${d.props.map((p) => `- ${p.name}: ${p.description}`).join("\n")}`);
  d.shots.forEach((s, i) => {
    out.push(`\nSHOT ${i + 1} · ${s.id} · ${formatTime(s.from)}–${formatTime(s.to)}`);
    out.push(`CAMERA: ${s.camera}`);
    if (s.framing) out.push(`FRAMING: ${s.framing}`);
    if (s.blocking.length) out.push(`BLOCKING: ${s.blocking.join("; ")}`);
    if (s.movement.length) out.push(`MOVEMENT:\n${s.movement.map((m) => `  - ${m}`).join("\n")}`);
    if (s.holds.length) out.push(`PROPS: ${s.holds.join(". ")}`);
    if (s.notes?.length) out.push(`NOTES:\n${s.notes.map((n) => `  - ${n}`).join("\n")}`);
    if (s.look.lighting !== (d.shots[0]?.look.lighting ?? "")) out.push(`LIGHTING: ${s.look.lighting}`);
    if (s.look.grade) out.push(`LOOK: ${s.look.grade}`);
    if (s.perspective) out.push(`PERSPECTIVE: ${s.perspective}`);
    const ts = (t: number) => `[${formatTime(t)}]`;
    if (s.actions.length) out.push(`ACTION:\n${s.actions.map((a) => `  ${ts(a.at)} ${a.who} — ${a.text}`).join("\n")}`);
    if (s.dialogue.length) out.push(`DIALOGUE:\n${s.dialogue.map((a) => `  ${ts(a.at)} ${a.who.toUpperCase()}${a.delivery ? ` (${a.delivery})` : ""}: "${a.text}"`).join("\n")}`);
    if (s.sounds.length) out.push(`SFX:\n${s.sounds.map((a) => `  ${ts(a.at)} ${a.text}`).join("\n")}`);
  });
  if (d.ambience.length) out.push(`\nAMBIENCE: ${d.ambience.join("; ")}`);
  if (room.length) out.push(`KEEP CLEAR:\n${room.map((l) => `  - ${l}`).join("\n")}`);
  out.push(`AVOID: ${AVOID}`);
  return out.join("\n");
}
