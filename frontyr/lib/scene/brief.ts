// The plan for one beat, written out for the model that builds or reviews its scene.
import { actWords } from "../acts";
import { fieldGroups, getField } from "../directed";
import type { DirectedBeat, Environment, Project } from "../types";
import { castFor, startState } from "./spec";

/** What the director drew over this beat, in their own words. The drawing itself is never sent. */
export const sketchNotes = (b: DirectedBeat) => (b.overlays ?? []).filter((c) => c.role === "sketch" && c.note?.trim()).map((c) => ({ at: c.start, end: Math.min(c.end, b.seconds), text: c.note!.trim() }));

// Labels are left out: the app draws those itself, so a scene without them is not wrong.
export function planWords(p: Project, b: DirectedBeat): string {
  const names = Object.fromEntries(p.characters.map((c) => [c.id, c.name]));
  const fields = fieldGroups(b).flatMap((g) => g.fields.filter((f) => f.path !== "overlay").map((f) => [`${g.title} / ${f.label}`, getField(b, f.path)] as const)).filter(([, v]) => v.trim());
  const objects = [...new Set((b.acts ?? []).map((a) => a.who).filter((w) => w && !names[w]))];
  return [
    `Length: ${b.seconds} s. Frame: ${p.aspect}.`,
    `Subjects to name: ${b.who.map((id) => `${id} (${names[id] ?? id})`).join(", ") || "none"}`,
    ...(objects.length ? [`Objects to name as subjects too: ${objects.join(", ")}`] : []),
    ...(b.acts?.length ? ["BEATS, in order:", ...b.acts.map((a) => actWords(a, names[a.who] ? `${names[a.who]} (${a.who})` : a.who)), "THE SHOT:"] : []),
    ...fields.map(([k, v]) => `${k}: ${v}`),
    ...sketchNotes(b).map((s) => `Director's sketch, ${s.at.toFixed(1)} to ${s.end.toFixed(1)} s: ${s.text}`),
    ...b.lines.map((l) => `Line ${l.at.toFixed(1)}–${(l.at + l.seconds).toFixed(1)} s, ${names[l.who] ?? l.who} (${l.delivery}): "${l.text}"`),
  ].join("\n");
}

export function beatBrief(p: Project, b: DirectedBeat): string {
  const all = p.directed ?? [];
  const i = all.findIndex((x) => x.id === b.id);
  const env = p.environments.find((e) => e.id === b.environmentId);
  const from = startState(p, b);
  const cast = castFor(p).filter((c) => b.who.includes(c.id));
  return [
    `SHOT ${i + 1} of ${all.length}`,
    planWords(p, b),
    `\nPLACE: ${env?.name ?? ""}. ${env?.description ?? ""}\nLayout: ${env?.layout ?? "as in the set's code"}\nLandmarks: ${env?.landmarks ?? ""}`,
    `\nCAST:\n${cast.map((c) => `- ${c.id}: ${c.name}, ${c.kind}, ${c.height} m, ${c.build}. ${c.looks}. Moves: ${p.characters.find((x) => x.id === c.id)?.moves ?? "naturally"}`).join("\n")}`,
    all[i - 1] ? `\nBEFORE: ${all[i - 1].action} (ends: ${all[i - 1].endPose})` : "",
    all[i + 1] ? `AFTER: ${all[i + 1].action} (starts: ${all[i + 1].startPose})` : "",
    from ? `START STATE: ${JSON.stringify(from)}` : "START STATE: nothing carries over; place everyone from the plan.",
  ].join("\n");
}

export function setBrief(p: Project, e: Environment): string {
  const uses = (p.directed ?? []).filter((b) => b.environmentId === e.id).map((b) => `- ${b.action} (${b.staging.world}; ${b.path})`);
  return `PLACE: ${e.name}\n${e.description}\nLayout: ${e.layout ?? ""}\nLandmarks: ${e.landmarks ?? ""}\nTime of day: ${e.timeOfDay ?? ""}\nMood: ${e.mood}\nLight: ${e.lighting}\n\nWHAT HAPPENS HERE (leave room for it):\n${uses.slice(0, 30).join("\n")}`.slice(0, 7800);
}
