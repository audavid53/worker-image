import { describe, expect, it } from "vitest";
import { anchor, cleanPath, editOverlay, filmOverlays, finishSketch, newOverlay, place, planLabel, repin } from "@/lib/overlay";
import { draftBreakdown, beatSpans } from "@/lib/directed";
import { offlineLesson } from "@/lib/lesson";
import { setLocked, setSeconds, splitBeat } from "@/lib/scene/ops";
import { specFor, specKey } from "@/lib/scene/spec";
import { buildSegments, compilePrompt } from "@/lib/render";
import { VIDEO_MODELS, type OverlayClip } from "@/lib/types";
import { story } from "./play";

const label = (text: string, start: number, end: number): OverlayClip => {
  const c = newOverlay("label", start, end);
  c.content.text = c.label = text;
  return c;
};

describe("labels on beats", () => {
  it("move with their beat, and never change the scene or a locked beat", () => {
    const p = story();
    const b = p.directed![2];
    setLocked(p, b.id, true);
    const key = specKey(specFor(p, b));
    b.overlays = [label("Gadget", 1, 2)];
    const start = beatSpans(p)[2].start;
    expect(filmOverlays(p)[0].start).toBeCloseTo(start + 1, 2);
    setSeconds(p, p.directed![0].id, p.directed![0].seconds + 2);
    expect(filmOverlays(p)[0].start).toBeCloseTo(start + 3, 2);
    expect(specKey(specFor(p, b))).toBe(key);
  });
  it("follow a character to where the scene puts them", () => {
    const p = story();
    const b = p.directed!.find((x) => x.measured?.some((c) => c.track === "path"))!;
    const id = b.who[0];
    const c = label("Bolt", 0, b.seconds);
    c.pin = { to: "subject", id, offset: [0, 0] };
    const placed = place(c, b, 10);
    for (const [t, x, y, tall] of b.seen![id]) {
      if (tall <= 0 || Math.abs(x) >= 1.15) continue;
      const at = anchor(placed, 10 + t)!;
      expect(at[0]).toBeCloseTo((x + 1) / 2, 5);
      expect(at[1]).toBeCloseTo((1 - y) / 2, 5);
    }
    c.pin = { to: "subject", id: "nobody", offset: [0, 0] };
    expect(anchor(place(c, b, 0), 1)).toBeNull();
  });
  it("stay put on the frame when a drawing is hung on a character, and back", () => {
    const p = story();
    const b = p.directed![0];
    const c: OverlayClip = { ...label("", 0, 3), content: { type: "strokes", paths: [[[0.4, 0.4], [0.5, 0.5]]], color: "#fff" }, pin: { to: "screen", offset: [0.1, 0.05] } };
    c.pin = repin(c, b, { id: b.who[0] }, 1);
    expect(c.pin.to).toBe("subject");
    const back = repin(c, b, "screen", 1);
    expect(back.offset[0]).toBeCloseTo(0.1, 2);
    expect(back.offset[1]).toBeCloseTo(0.05, 2);
  });
  it("split with the beat", () => {
    const p = story();
    const b = p.directed![0];
    b.overlays = [label("early", 0.2, 1), label("across", 1, 3), label("late", 2, 3)];
    const id = splitBeat(p, b.id, 1.5);
    const second = p.directed!.find((x) => x.id === id)!;
    expect(b.overlays!.map((c) => [c.label, c.start, c.end])).toEqual([["early", 0.2, 1], ["across", 1, 1.5]]);
    expect(second.overlays!.map((c) => [c.label, c.start, c.end])).toEqual([["across", 0, 1.5], ["late", 0.5, 1.5]]);
    expect(new Set(filmOverlays(p).map((c) => c.id)).size).toBe(4);
  });
  it("edit and delete in film time, kept inside the beat", () => {
    const p = story();
    const b = p.directed![1];
    const c = label("x", 0.5, 1);
    b.overlays = [c];
    const { start } = beatSpans(p)[1];
    editOverlay(p, c.id, (x) => void ((x.start = start + 1), (x.end = start + 99)));
    expect([b.overlays![0].start, b.overlays![0].end]).toEqual([1, b.seconds]);
    editOverlay(p, c.id, () => false);
    expect(b.overlays).toEqual([]);
  });
  it("come from the quoted words in the plan, spelled exactly", () => {
    const b = { overlay: 'Show "Fulcrum" as a label pinned to Ada, then “2 × 3 = 6”', seconds: 4, who: ["ada"] };
    const got = planLabel(b, { ada: "Ada" });
    expect(got.map((c) => c.label)).toEqual(["Fulcrum", "2 × 3 = 6"]);
    expect(got[0].pin).toMatchObject({ to: "subject", id: "ada" });
    expect(planLabel({ ...b, overlay: "An arrow showing force" }, {})).toEqual([]);
  });
  it("name every part of a lesson once", () => {
    const p = offlineLesson("How a lever multiplies force", "explain it", "9:16");
    const d = draftBreakdown(p, p.script.map((s) => s.id));
    expect(d.flatMap((b) => b.overlays!.map((c) => c.label))).toHaveLength(p.script.length);
  });
});

describe("sketches", () => {
  it("clean up: straight, round and free lines", () => {
    const line = Array.from({ length: 20 }, (_, i): [number, number] => [0.1 + i * 0.02, 0.3 + (i % 2) * 0.004]);
    expect(cleanPath(line)).toEqual([line[0], line[19]]);
    const ring = Array.from({ length: 30 }, (_, i): [number, number] => [0.5 + (0.2 + (i % 3) * 0.006) * Math.cos((i / 29) * 6.283), 0.5 + 0.1 * Math.sin((i / 29) * 6.283)]);
    const r = cleanPath(ring);
    expect(r).toHaveLength(41);
    for (const [x, y] of r) expect(Math.hypot((x - 0.5) / 0.206, (y - 0.5) / 0.1)).toBeCloseTo(1, 1);
    const bend = cleanPath([[0, 0], [0.2, 0], [0.2, 0.3]]);
    expect(bend[0]).toEqual([0, 0]);
    expect(bend.at(-1)).toEqual([0.2, 0.3]);
  });
  it("never reach the film until finished; their meaning reaches the prompt, finished ones ask for room", () => {
    const p = story();
    const b = p.directed![0];
    const c: OverlayClip = { ...label("Sketch", 0.5, 2), role: "sketch", note: "sweat drops fly off", content: { type: "strokes", paths: [[[0.1, 0.1], [0.2, 0.15], [0.3, 0.1]]], color: "#fff" }, pin: { to: "screen", offset: [0, 0] } };
    b.overlays = [c];
    const seg = buildSegments(p, 10)[0];
    for (const { id } of VIDEO_MODELS.filter((m) => m.id !== "runway")) {
      const text = compilePrompt(p, seg, id, { limit: 9000 });
      expect(text, id).toContain("sweat drops fly off");
      expect(text, id).not.toContain("calm and uncluttered");
    }
    finishSketch(c);
    expect(c.role).toBe("final");
    for (const { id } of VIDEO_MODELS) expect(compilePrompt(p, seg, id, { limit: 9000 }), id).toContain("From 0.5 to 2.0 s: keep the upper left of the frame calm");
  });
  it("words on screen are never told to the video model", () => {
    const p = story();
    p.directed![0].overlays = [label("Zyzzyva", 0, 2)];
    expect(compilePrompt(p, buildSegments(p, 10)[0], "seedance", { limit: 9000 })).not.toContain("Zyzzyva");
  });
});
