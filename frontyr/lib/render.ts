// Phase 5: split the film into render segments (≤ 10/15/30 s, cut on shot boundaries) and compile
// each segment's timeline data into a prompt for a chosen video model.
import { CAMERA_PRESETS, describeCamera, solveCamera } from "./camera";
import { beatAt, environmentForBeat, lookupAt, subjectName, aspectRatio } from "./scene-state";
import type { ActionClip, DialogueClip, Project, RenderSegment, ShotClip, SoundClip, VideoModel, Vec3 } from "./types";
import { formatTime } from "./utils";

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
    out.push(old ? { ...s, videoUrl: old.videoUrl, note: old.note } : s);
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
  const progress = (t - shot.start) / Math.max(0.01, shot.end - shot.start);
  const cam = solveCamera(shot.params, lookup, progress, aspect, t);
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
    blocking: string[];
    actions: { at: number; who: string; text: string }[];
    dialogue: { at: number; who: string; delivery: string; text: string }[];
    sounds: { at: number; text: string }[];
  }[];
  ambience: string[];
  scriptAction: string[];
}

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) => aStart < bEnd - EPS && aEnd > bStart + EPS;

export function collectSegment(project: Project, segment: RenderSegment): SegmentData {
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

  const shots = windows.map(({ shot, from, to }) => {
    const inWin = <T extends { start: number; end: number }>(xs: T[]) => xs.filter((x) => overlaps(x.start, x.end, from, to)).sort((a, b) => a.start - b.start);
    const at = (t: number) => Math.max(0, Math.max(t, from) - start);
    return {
      id: shot?.shotId ?? "—",
      from: from - start,
      to: to - start,
      camera: shot ? describeCamera(shot.params, name) : "Camera: wide establishing view.",
      blocking: shot ? blockingWords(project, shot, from + 0.01) : [],
      actions: inWin(actions).map((a) => {
        const bits = [a.label];
        if (a.pathNote && a.pathNote !== "—" && a.pathNote !== "Holds position") bits.push(`path: ${a.pathNote}`);
        if (a.motionNote && a.motionNote !== a.label && a.motionNote !== a.motion) bits.push(`motion: ${a.motionNote}`);
        return { at: at(a.start), who: name(a.subjectId), text: bits.join("; ") };
      }),
      dialogue: inWin(dialogue).map((d) => ({ at: at(d.start), who: name(d.characterId), delivery: d.delivery, text: d.text })),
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

export function compilePrompt(project: Project, segment: RenderSegment, model: VideoModel): string {
  const d = collectSegment(project, segment);
  const dur = Math.round(d.duration * 10) / 10;
  const aspect = project.aspect;
  const cast = d.characters.map((c) => `${c.name}: ${c.look}`);
  const env = d.environment;

  if (model === "veo" || model === "sora") {
    // Shot-by-shot with spoken lines in quotes; both models generate synced audio.
    const lines: string[] = [];
    lines.push(`${project.style.prompt}`);
    lines.push(`Format: ${aspect}, ${dur} seconds, ${d.shots.length} shot${d.shots.length > 1 ? "s" : ""} with hard cuts.`);
    if (env) lines.push(`Setting — ${env.name}: ${env.description} Lighting: ${env.lighting}. Mood: ${env.mood}.`);
    if (cast.length) lines.push(`Characters — ${cast.join(" | ")}`);
    d.shots.forEach((s, i) => {
      lines.push("");
      lines.push(`Shot ${i + 1} (${formatTime(s.from)}–${formatTime(s.to)}): ${s.camera}`);
      if (s.blocking.length) lines.push(`Blocking: ${s.blocking.join("; ")}.`);
      if (s.actions.length) lines.push(`Action: ${s.actions.map((a) => `${a.who} — ${a.text}`).join(". ")}.`);
      for (const dl of s.dialogue) lines.push(`${dl.who}${dl.delivery ? `, ${dl.delivery},` : ""} says: "${dl.text}"`);
      if (s.sounds.length) lines.push(`Sound: ${s.sounds.map((x) => x.text).join("; ")}.`);
    });
    if (d.ambience.length) lines.push(`\nAmbience: ${d.ambience.join("; ")}.`);
    lines.push(`\n${AVOID}`);
    return lines.join("\n");
  }

  if (model === "kling" || model === "runway") {
    // Compact, visual-first; these models do not take dialogue/audio well.
    const parts: string[] = [];
    parts.push(`${aspect}, ${dur}s. ${project.style.prompt}`);
    if (env) parts.push(`${env.name}: ${env.description}`);
    if (cast.length) parts.push(cast.join(". "));
    d.shots.forEach((s, i) => {
      const acts = s.actions.map((a) => `${a.who} ${a.text.split(";")[0].toLowerCase()}`).join("; ");
      parts.push(`${d.shots.length > 1 ? `Shot ${i + 1}: ` : ""}${s.camera} ${acts ? `${acts}.` : ""} ${s.dialogue.length ? `Characters talk animatedly (${s.dialogue.length} line${s.dialogue.length > 1 ? "s" : ""}).` : ""}`.trim());
    });
    parts.push(AVOID);
    const text = parts.join("\n");
    return model === "kling" ? text.slice(0, 2500) : text.slice(0, 1000);
  }

  if (model === "minimax") {
    // MiniMax (Hailuo) reads bracketed camera commands inline with the description.
    const TAG: Record<string, string> = {
      static: "[Static shot]",
      "dolly-in": "[Push in]",
      "dolly-out": "[Pull out]",
      "truck-left": "[Truck left]",
      "truck-right": "[Truck right]",
      "pan-left": "[Pan left]",
      "pan-right": "[Pan right]",
      "tilt-up": "[Tilt up]",
      "tilt-down": "[Tilt down]",
      "crane-up": "[Pedestal up]",
      "crane-down": "[Pedestal down]",
      "arc-left": "[Truck left,Pan right]",
      "arc-right": "[Truck right,Pan left]",
      "dolly-zoom": "[Pull out,Zoom in]",
      handheld: "[Shake]",
    };
    const parts: string[] = [`${project.style.prompt} ${aspect}, ${dur}s.`];
    if (env) parts.push(`${env.name}: ${env.description}`);
    if (cast.length) parts.push(cast.join(" | "));
    const shots = shotsInRange(project, segment.start, segment.end);
    d.shots.forEach((s, i) => {
      const tag = TAG[shots[i]?.params.motion ?? "static"] ?? "[Static shot]";
      const acts = s.actions.map((a) => `${a.who} ${a.text.split(";")[0].toLowerCase()}`).join("; ");
      const lines = s.dialogue.map((x) => `${x.who} (${x.delivery}) says "${x.text}"`).join(" ");
      parts.push(`${tag} ${s.camera} ${acts}. ${lines}`.trim());
    });
    parts.push(AVOID);
    return parts.join("\n");
  }

  if (model === "seedance") {
    const parts: string[] = [`${project.style.prompt} ${aspect}, ${dur}s.`];
    if (env) parts.push(`Scene: ${env.name}. ${env.description}`);
    if (cast.length) parts.push(`Cast: ${cast.join(" | ")}`);
    parts.push(
      d.shots
        .map((s) => `${s.camera} ${s.actions.map((a) => `${a.who} — ${a.text}`).join(". ")} ${s.dialogue.map((x) => `${x.who}: "${x.text}"`).join(" ")}`.trim())
        .join(" [cut] "),
    );
    parts.push(AVOID);
    return parts.join("\n");
  }

  // Generic: fully structured, every field labelled.
  const out: string[] = [];
  out.push(`STYLE: ${project.style.prompt}`);
  out.push(`FORMAT: ${aspect} · ${dur}s · ${d.shots.length} shot(s)`);
  if (env) out.push(`SETTING: ${env.name} — ${env.description} | Lighting: ${env.lighting} | Mood: ${env.mood}`);
  if (cast.length) out.push(`CAST:\n${cast.map((c) => `- ${c}`).join("\n")}`);
  if (d.props.length) out.push(`PROPS:\n${d.props.map((p) => `- ${p.name}: ${p.description}`).join("\n")}`);
  d.shots.forEach((s, i) => {
    out.push(`\nSHOT ${i + 1} · ${s.id} · ${formatTime(s.from)}–${formatTime(s.to)}`);
    out.push(`CAMERA: ${s.camera}`);
    if (s.blocking.length) out.push(`BLOCKING: ${s.blocking.join("; ")}`);
    const ts = (t: number) => `[${formatTime(t)}]`;
    if (s.actions.length) out.push(`ACTION:\n${s.actions.map((a) => `  ${ts(a.at)} ${a.who} — ${a.text}`).join("\n")}`);
    if (s.dialogue.length) out.push(`DIALOGUE:\n${s.dialogue.map((a) => `  ${ts(a.at)} ${a.who.toUpperCase()}${a.delivery ? ` (${a.delivery})` : ""}: "${a.text}"`).join("\n")}`);
    if (s.sounds.length) out.push(`SFX:\n${s.sounds.map((a) => `  ${ts(a.at)} ${a.text}`).join("\n")}`);
  });
  if (d.ambience.length) out.push(`\nAMBIENCE: ${d.ambience.join("; ")}`);
  out.push(`AVOID: ${AVOID}`);
  return out.join("\n");
}

export function cameraColor(id: keyof typeof CAMERA_PRESETS) {
  return CAMERA_PRESETS[id].color;
}
