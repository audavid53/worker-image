// The rest of the app (sequences, export, prompts, audio) reads project.timeline. For AI-built scenes
// that timeline is not edited: it is worked out from the directed beats and what their scenes do.
import { beatSpans, r2 } from "../directed";
import type { ActionClip, Beat, Clip, Project, Timeline, Track } from "../types";

const COLORS = { voice: "#64748b", sfx: "#94a3b8", camera: "#5f6f52", scene: "#7ab82b" };

export function timelineFromScenes(p: Project): Timeline {
  const spans = beatSpans(p);
  const beats: Beat[] = [];
  const clips: Clip[] = [];
  const tracks: Track[] = [
    ...p.characters.map((c): Track => ({ id: `t-${c.id}`, group: "character", label: c.name, refId: c.id, color: c.color })),
    { id: "t-voice", group: "audio", label: "Voice", audioKind: "voice", color: COLORS.voice },
    { id: "t-sfx", group: "audio", label: "Effects", audioKind: "sfx", color: COLORS.sfx },
    { id: "t-cam", group: "camera", label: "Camera", color: COLORS.camera },
    { id: "t-scene", group: "scene", label: "Place", color: COLORS.scene },
  ];
  spans.forEach(({ beat: b, index, start, end }) => {
    const src = p.script.find((s) => s.id === b.scriptBeatId);
    const open = beats.at(-1);
    // One film beat for each run of directed beats from the same script beat in the same place.
    if (open && open.end === start && open.id.startsWith(`${b.scriptBeatId}~`) && open.environmentId === b.environmentId) {
      open.end = end;
      for (const id of b.who) open.marks[id] ??= { x: 0, z: 0, facing: 0 };
    } else {
      const n = beats.filter((x) => x.id.startsWith(`${b.scriptBeatId}~`)).length;
      beats.push({ id: `${b.scriptBeatId}~${n}`, title: src?.title ?? "Beat", sequence: src?.sequence ?? "", start, end, color: src?.color ?? "#7ab82b", environmentId: b.environmentId, marks: Object.fromEntries(b.who.map((id) => [id, { x: 0, z: 0, facing: 0 }])) });
    }
    clips.push({ id: `sc-${b.id}`, trackId: "t-scene", kind: "scene", start, end, label: p.environments.find((e) => e.id === b.environmentId)?.name ?? "", environmentId: b.environmentId });
    // Not a keyed camera: the scene's own code moves it. Kept as a shot so sequences cut on beats.
    clips.push({ id: `sh-${b.id}`, trackId: "t-cam", kind: "shot", start, end, label: [b.camera.size, b.camera.move].filter(Boolean).join(" · "), shotId: `S${String(index + 1).padStart(2, "0")}`, params: { keys: [] } });
    const actions = (b.measured ?? []).filter((m) => m.track === "action");
    for (const a of actions.length ? actions : [{ id: b.id, who: b.who[0], label: b.action, start: 0, end: b.seconds }]) {
      const who = a.who ?? b.who[0];
      if (!who) continue;
      clips.push({ id: `ac-${b.id}-${a.id}`, trackId: `t-${who}`, kind: "action", start: r2(start + a.start), end: r2(start + a.end), label: a.label, subjectId: who, motion: "idle", pose: "stand", sound: "—", pathNote: "", motionNote: "", path: [] } satisfies ActionClip);
    }
    for (const l of b.lines) clips.push({ id: `ln-${l.id}`, trackId: "t-voice", kind: "dialogue", start: r2(start + l.at), end: r2(Math.min(end, start + l.at + l.seconds)), label: l.text, characterId: l.who, text: l.text, delivery: l.delivery, audio: l.audio });
    if (b.sound.trim()) clips.push({ id: `fx-${b.id}`, trackId: "t-sfx", kind: "sfx", start, end, label: b.sound, text: b.sound, audio: b.soundAudio });
  });
  return { duration: spans.at(-1)?.end ?? 0, beats, tracks, clips };
}
