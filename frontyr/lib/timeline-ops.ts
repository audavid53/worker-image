// Small, pure edits on the timeline used by the Direct stage.
import { defaultParams, shotLabel, splitKeys } from "./camera";
import { beatAt, subjectAt } from "./scene-state";
import type { ActionClip, Clip, Project, ShotClip, Track } from "./types";
import { uid } from "./utils";

export function trackOfSubject(p: Project, subjectId: string): Track | undefined {
  return p.timeline.tracks.find((t) => t.refId === subjectId && (t.group === "character" || t.group === "object"));
}

export function ensureSubjectTrack(p: Project, subjectId: string): Track {
  const existing = trackOfSubject(p, subjectId);
  if (existing) return existing;
  const c = p.characters.find((x) => x.id === subjectId);
  const obj = p.environments.flatMap((e) => e.objects).find((o) => o.id === subjectId);
  const t: Track = c ? { id: `t-${c.id}`, group: "character", label: c.name, refId: c.id, color: c.color } : { id: `t-${subjectId}`, group: "object", label: obj?.name ?? subjectId, refId: subjectId, color: "#ffb020" };
  const at = p.timeline.tracks.findIndex((x) => x.group === "audio");
  p.timeline.tracks.splice(at < 0 ? p.timeline.tracks.length : at, 0, t);
  return t;
}

/** Add an action for a subject at time t (after any action already running there). */
export function addAction(p: Project, subjectId: string, t: number, length = 2): ActionClip {
  const track = ensureSubjectTrack(p, subjectId);
  const beat = beatAt(p, t);
  const busy = p.timeline.clips.filter((c) => c.trackId === track.id && c.start <= t && c.end > t);
  const start = busy.length ? Math.max(...busy.map((c) => c.end)) : t;
  const end = Math.min(beat?.end ?? start + length, start + length);
  const clip: ActionClip = { id: uid("a"), kind: "action", trackId: track.id, subjectId, start, end: Math.max(end, start + 0.5), label: "New action", motion: "idle", pose: "stand", sound: "—", pathNote: "", motionNote: "", path: [] };
  p.timeline.clips.push(clip);
  p.timeline.duration = Math.max(p.timeline.duration, clip.end);
  return clip;
}

export function addShot(p: Project, t: number): ShotClip {
  const beat = beatAt(p, t);
  const current = p.timeline.clips.find((c): c is ShotClip => c.kind === "shot" && c.start <= t && c.end > t);
  if (current && t - current.start > 0.3 && current.end - t > 0.3) {
    // split the running shot at the playhead
    const f = (t - current.start) / Math.max(0.01, current.end - current.start);
    const [head, rest] = splitKeys(current.params, f);
    const tail: ShotClip = { ...structuredClone(current), id: uid("s"), start: t, params: rest, label: shotLabel(rest) };
    current.end = t;
    current.params = head;
    current.label = shotLabel(head);
    p.timeline.clips.push(tail);
    renumberShots(p);
    return tail;
  }
  const who = beat ? Object.keys(beat.marks).filter((id) => p.characters.some((c) => c.id === id)) : [];
  const params = defaultParams(who.length ? who : p.characters.slice(0, 1).map((c) => c.id), { size: "wide" });
  const clip: ShotClip = { id: uid("s"), kind: "shot", trackId: "t-cam", start: t, end: Math.min(beat?.end ?? t + 3, t + 3), label: shotLabel(params), shotId: "", params };
  p.timeline.clips.push(clip);
  renumberShots(p);
  return clip;
}

export function renumberShots(p: Project) {
  let n = 0;
  p.timeline.clips
    .filter((c): c is ShotClip => c.kind === "shot")
    .sort((a, b) => a.start - b.start)
    .forEach((s) => (s.shotId = `S${String(++n).padStart(2, "0")}`));
}

export function removeClip(p: Project, id: string) {
  p.timeline.clips = p.timeline.clips.filter((c) => c.id !== id);
  renumberShots(p);
}

export function findClip(p: Project, id: string): Clip | undefined {
  return p.timeline.clips.find((c) => c.id === id);
}

/** Where a subject stands when an action starts (start of its path). */
export function actionStart(p: Project, a: ActionClip) {
  const s = subjectAt(p, a.subjectId, Math.max(0, a.start - 0.001));
  return s ? { x: s.position[0], z: s.position[2] } : { x: 0, z: 0 };
}

/** Cut a clip in two at time t. Returns the new (right-hand) clip id. */
export function splitClip(p: Project, id: string, t: number): string | null {
  const c = p.timeline.clips.find((x) => x.id === id);
  if (!c || t <= c.start + 0.15 || t >= c.end - 0.15) return null;
  const right = { ...structuredClone(c), id: uid(c.kind[0]), start: t } as Clip;
  if (right.kind === "action") right.path = []; // the second half starts where the first ends
  if (c.kind === "shot" && right.kind === "shot") {
    const [head, rest] = splitKeys(c.params, (t - c.start) / Math.max(0.01, c.end - c.start));
    c.params = head;
    right.params = rest;
    c.label = shotLabel(head);
    right.label = shotLabel(rest);
  }
  c.end = t;
  p.timeline.clips.push(right);
  renumberShots(p);
  return right.id;
}

export function duplicateClip(p: Project, id: string): string | null {
  const c = p.timeline.clips.find((x) => x.id === id);
  if (!c) return null;
  const len = c.end - c.start;
  const copy = { ...structuredClone(c), id: uid(c.kind[0]), start: c.end, end: c.end + len } as Clip;
  p.timeline.clips.push(copy);
  p.timeline.duration = Math.max(p.timeline.duration, copy.end);
  renumberShots(p);
  return copy.id;
}

export function addLine(p: Project, characterId: string, t: number): string {
  let track = p.timeline.tracks.find((x) => x.group === "audio" && x.audioKind === "voice" && x.refId === characterId);
  const c = p.characters.find((x) => x.id === characterId);
  if (!track) {
    track = { id: `t-v-${characterId}`, group: "audio", audioKind: "voice", label: `${c?.name ?? "Voice"} · voice`, refId: characterId, color: c?.color ?? "#3ba7f5" };
    p.timeline.tracks.push(track);
  }
  const clip: Clip = { id: uid("d"), kind: "dialogue", trackId: track.id, characterId, start: t, end: t + 2, label: "New line", text: "New line", delivery: "", audio: { source: "browser" } };
  p.timeline.clips.push(clip);
  return clip.id;
}

export function addSound(p: Project, trackId: string, t: number, kind: "sfx" | "ambience" | "music" = "sfx"): string {
  const clip: Clip = { id: uid("fx"), kind, trackId, start: t, end: t + 1.5, label: "New sound", text: "Describe the sound" };
  p.timeline.clips.push(clip);
  return clip.id;
}
