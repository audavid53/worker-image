// Small, pure edits on the timeline used by the Direct stage.
import { defaultParams } from "./camera";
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
    const tail: ShotClip = { ...structuredClone(current), id: uid("s"), start: t };
    current.end = t;
    p.timeline.clips.push(tail);
    renumberShots(p);
    return tail;
  }
  const who = beat ? Object.keys(beat.marks).filter((id) => p.characters.some((c) => c.id === id)) : [];
  const clip: ShotClip = { id: uid("s"), kind: "shot", trackId: "t-cam", start: t, end: Math.min(beat?.end ?? t + 3, t + 3), label: "Wide", shotId: "", params: defaultParams("C1", { subjectIds: who.length ? who : p.characters.slice(0, 1).map((c) => c.id), part: "full" }) };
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
