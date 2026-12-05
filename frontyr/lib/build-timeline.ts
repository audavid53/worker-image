// Script → timeline. Deterministic, so it works offline and gives the AI pass a solid first draft.
// Mirrors the reference breakdown: lanes for characters, animated objects, audio, camera and scene;
// every action gets an owner, a start/end, a label, and Sound / Path / Motion details.
import { defaultParams, shotLabel } from "./camera";
import type {
  ActionClip,
  ActionMotion,
  Beat,
  CameraParams,
  Clip,
  DialogueClip,
  Mark,
  Pose,
  Project,
  SceneClip,
  ShotClip,
  SoundClip,
  Timeline,
  Track,
} from "./types";

export const TRACK_COLORS = {
  character: "#8b6cf6",
  object: "#ffb020",
  voice: "#3ba7f5",
  sfx: "#16b8a6",
  ambience: "#64748b",
  music: "#f25ca2",
  camera: "#ff7a59",
  scene: "#7ab82b",
} as const;

const MOTION_WORDS: [RegExp, ActionMotion, Pose][] = [
  [/\b(skate|skates|board|ride|rides|riding|cycle|cycles)/i, "ride", "stand"],
  [/\b(rush|run|sprint|dash|race)/i, "run", "stand"],
  [/\b(walk|step|enter|cross|approach|wheel|leave|exit|stroll)/i, "walk", "stand"],
  [/\b(jump|spring|leap|dive)/i, "jump", "stand"],
  [/\b(fall|drop|trip|tumble|land)/i, "fall", "stand"],
  [/\b(lie|lies|lying|sprawl)/i, "idle", "lie"],
  [/\b(kneel|kneels|kneeling)/i, "kneel", "kneel"],
  [/\b(crouch|duck|ducks|hide|hides)/i, "idle", "crouch"],
  [/\b(sit|seated|sits|drive|drives|driving)/i, "sit", "sit"],
  [/\b(point)/i, "point", "point"],
  [/\b(reach|take|grab|lift|catch|hand)/i, "reach", "reach"],
  [/\b(turn|spin|look)/i, "turn", "stand"],
  [/\b(gesture|spread|wave|arms out|open(s)? (his|her|their) hands)/i, "talk", "arms-out"],
  [/\b(cheer|celebrate|dance)/i, "jump", "hands-up"],
];

export function guessMotion(text: string): { motion: ActionMotion; pose: Pose } {
  for (const [re, motion, pose] of MOTION_WORDS) if (re.test(text)) return { motion, pose };
  return { motion: "idle", pose: "stand" };
}

const OBJECT_OF = /\b(towards?|to|at|with|from|past|behind|beside|on|after|over|between|around|near|of)\s+(the\s+)?$/i;

/**
 * Short label for what a subject does in an action line, plus whether they are the one acting.
 * "Ethan answers and turns towards Chase" → Ethan: "Answers", Chase: (reacting) "Watch Ethan…".
 */
export function actionFor(text: string, name: string): { label: string; acting: boolean; sentence: string } {
  const first = name.split(/\s+/)[0];
  const nameRe = new RegExp(`\\b(${escapeRe(name)}|${escapeRe(first)})('s)?\\b`, "i");
  const sentences = text.split(/(?<=[.!?])\s+/);
  const sentence = sentences.find((x) => nameRe.test(x)) ?? sentences[0] ?? text;
  const clauses = sentence.split(/,|;| and | as | while | then /);
  const clause = clauses.find((c) => nameRe.test(c)) ?? sentence;
  const m = clause.match(nameRe);
  const before = m ? clause.slice(0, m.index) : "";
  const after = m ? clause.slice((m.index ?? 0) + m[0].length) : clause;
  const possessive = !!m?.[2];
  const acting = !OBJECT_OF.test(before) && !possessive;
  let label: string;
  if (!acting) label = "React";
  else if (after.trim().length > 3) label = after;
  else label = clause.replace(nameRe, "").replace(/^\s*(the|a|an)\s+/i, "");
  label = label.replace(/[.!?]$/, "").replace(/\s+/g, " ").trim();
  label = label.charAt(0).toUpperCase() + label.slice(1);
  return { label: label.slice(0, 48) || "Act", acting, sentence };
}

export function actionLabel(text: string, name: string): string {
  return actionFor(text, name).label;
}

function mentions(text: string, name: string): boolean {
  const first = name.split(/\s+/)[0];
  const re = new RegExp(`\\b(${escapeRe(name)}|${escapeRe(first)})\\b`, "i");
  return re.test(text);
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function autoMarks(ids: string[]): Record<string, Mark> {
  const marks: Record<string, Mark> = {};
  const n = ids.length;
  ids.forEach((id, i) => {
    const x = (i - (n - 1) / 2) * 1.6;
    // face slightly towards the group centre
    marks[id] = { x, z: 0, facing: n > 1 ? -Math.sign(x) * 25 : 0 };
  });
  return marks;
}

export function buildTimeline(project: Pick<Project, "script" | "characters" | "environments">): Timeline {
  const tracks: Track[] = [];
  const clips: Clip[] = [];
  const beats: Beat[] = [];
  let n = 0;
  const id = (p: string) => `${p}${(++n).toString(36)}`;

  const charTrack = new Map<string, Track>();
  const voiceTrack = new Map<string, Track>();
  for (const c of project.characters) {
    const t: Track = { id: `t-${c.id}`, group: "character", label: c.name, refId: c.id, color: c.color };
    charTrack.set(c.id, t);
    tracks.push(t);
  }
  const animated = project.environments.flatMap((e) => e.objects.filter((o) => o.animated));
  for (const o of animated) tracks.push({ id: `t-${o.id}`, group: "object", label: o.name, refId: o.id, color: TRACK_COLORS.object });
  for (const c of project.characters) {
    const t: Track = { id: `t-v-${c.id}`, group: "audio", audioKind: "voice", label: `${c.name} · voice`, refId: c.id, color: c.color };
    voiceTrack.set(c.id, t);
    tracks.push(t);
  }
  const sfx: Track = { id: "t-sfx", group: "audio", audioKind: "sfx", label: "Sound effects", color: TRACK_COLORS.sfx };
  const amb: Track = { id: "t-amb", group: "audio", audioKind: "ambience", label: "Ambience", color: TRACK_COLORS.ambience };
  const cam: Track = { id: "t-cam", group: "camera", label: "Camera", color: TRACK_COLORS.camera };
  const scene: Track = { id: "t-scene", group: "scene", label: "Location", color: TRACK_COLORS.scene };
  tracks.push(sfx, amb, cam, scene);

  let shotNo = 0;
  let end = 0;

  for (const b of project.script) {
    const blocks = b.scenes.flatMap((s) => s.blocks);
    if (!blocks.length) continue;
    const bStart = Math.min(...blocks.map((x) => x.start));
    const bEnd = Math.max(...blocks.map((x) => x.end));
    end = Math.max(end, bEnd);

    const present = new Set<string>();
    for (const bl of blocks) {
      if (bl.kind === "dialogue") bl.characterIds.forEach((c) => present.add(c));
      if (bl.kind === "action") for (const c of project.characters) if (mentions(bl.text, c.name)) present.add(c.id);
    }
    const envId = b.scenes[0]?.environmentId ?? project.environments[0]?.id ?? "";
    beats.push({ id: `beat-${b.id}`, title: b.title, sequence: b.sequence, start: bStart, end: bEnd, color: b.color, environmentId: envId, marks: autoMarks([...present]) });

    for (const sc of b.scenes) {
      const sStart = Math.min(...sc.blocks.map((x) => x.start));
      const sEnd = Math.max(...sc.blocks.map((x) => x.end));
      const env = project.environments.find((e) => e.id === sc.environmentId);
      clips.push({ id: id("sc"), kind: "scene", trackId: scene.id, start: sStart, end: sEnd, label: env?.name ?? "Scene", environmentId: sc.environmentId } satisfies SceneClip);
      clips.push({ id: id("am"), kind: "ambience", trackId: amb.id, start: sStart, end: sEnd, label: `${env?.name ?? "Room"} tone`, text: `${env?.name ?? "Room"} ambience (${env?.mood || "neutral"})` } satisfies SoundClip);

      let firstShot = true;
      for (const bl of sc.blocks) {
        if (bl.kind === "dialogue") {
          for (const cid of bl.characterIds) {
            const t = voiceTrack.get(cid);
            if (!t) continue;
            clips.push({ id: id("d"), kind: "dialogue", trackId: t.id, start: bl.start, end: bl.end, label: bl.text.slice(0, 40), characterId: cid, text: bl.text, delivery: bl.delivery, audio: { source: "browser" } } satisfies DialogueClip);
          }
        } else if (bl.kind === "sound") {
          clips.push({ id: id("fx"), kind: "sfx", trackId: sfx.id, start: bl.start, end: bl.end, label: bl.text.slice(0, 40), text: bl.text } satisfies SoundClip);
        } else {
          const who = project.characters.filter((c) => mentions(bl.text, c.name));
          for (const c of who) {
            const t = charTrack.get(c.id);
            if (!t) continue;
            const a = actionFor(bl.text, c.name);
            let { motion, pose } = guessMotion(a.label);
            if (motion === "idle" && a.acting) ({ motion, pose } = guessMotion(a.sentence.replace(/drops?|falls?/gi, "")));
            if (!a.acting) ({ motion, pose } = { motion: "idle", pose: "stand" });
            clips.push({
              id: id("a"),
              kind: "action",
              trackId: t.id,
              start: bl.start,
              end: bl.end,
              label: a.label,
              subjectId: c.id,
              motion,
              pose,
              sound: "—",
              pathNote: motion === "walk" || motion === "run" ? "Moves across the set" : "Holds position",
              motionNote: motion,
              path: [],
            } satisfies ActionClip);
          }
          for (const o of animated) {
            if (!mentions(bl.text, o.name)) continue;
            clips.push({ id: id("p"), kind: "action", trackId: `t-${o.id}`, start: bl.start, end: bl.end, label: actionLabel(bl.text, o.name), subjectId: o.id, motion: "idle", pose: "stand", sound: "—", pathNote: "", motionNote: "", path: [] } satisfies ActionClip);
          }
          // Camera: open each scene wide on everyone present, then a medium on the speaker
          // (over the listener's shoulder when someone is listening), else a medium on who acts.
          const speakers = sc.blocks.filter((x) => x.kind === "dialogue" && x.start < bl.end && x.end > bl.start).flatMap((x) => (x.kind === "dialogue" ? x.characterIds : []));
          const focusIds = who.length ? who.map((c) => c.id) : [...present];
          let params: CameraParams;
          if (firstShot || focusIds.length > 2) {
            params = defaultParams(focusIds.length ? focusIds : [...present].slice(0, 1), { size: "wide" });
          } else if (speakers.length === 1 && present.size >= 2) {
            const other = [...present].find((p) => p !== speakers[0])!;
            params = defaultParams([other], { look: [speakers[0]], angle: "back", side: shotNo % 2 ? "left" : "right" });
          } else {
            params = defaultParams(focusIds.slice(0, 2));
          }
          shotNo++;
          clips.push({ id: id("s"), kind: "shot", trackId: cam.id, start: bl.start, end: bl.end, label: shotLabel(params), shotId: `S${String(shotNo).padStart(2, "0")}`, params } satisfies ShotClip);
          firstShot = false;
        }
      }
    }
  }

  // Drop empty object lanes.
  const used = new Set(clips.map((c) => c.trackId));
  const keepTracks = tracks.filter((t) => t.group !== "object" || used.has(t.id));
  return { duration: Math.ceil(end), beats, tracks: keepTracks, clips };
}
