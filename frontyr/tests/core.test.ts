import { describe, expect, it } from "vitest";
import { addKey, cameraTags, describeCamera, defaultKey, defaultParams, keyIndexAt, pchip, shotLabel, solveCamera, splitKeys, type ShotLike, type SubjectLookup } from "@/lib/camera";
import { buildSegments, compilePrompt, collectSegment } from "@/lib/render";
import { labShortProject, offlineDraft } from "@/lib/samples";
import { buildTimeline } from "@/lib/build-timeline";
import { pointAlong, subjectAt } from "@/lib/scene-state";
import type { CameraKey } from "@/lib/types";

const one: SubjectLookup = (id) => (id === "a" ? { position: [0, 0, 0], height: 1.8, facing: 0 } : id === "b" ? { position: [2, 0, 0], height: 1.6, facing: -90 } : undefined);
const still = () => one;
const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const shot = (...keys: CameraKey[]): ShotLike => ({ start: 0, end: 10, params: { keys } });
const key = (at: number, extra: Partial<CameraKey> = {}) => ({ ...defaultKey(["a"], extra), at });

describe("camera keys", () => {
  it("places a front key in front of the subject, aimed at it", () => {
    const cam = solveCamera(shot(key(0, { angle: "front", size: "medium" })), still, 0, 16 / 9)!;
    expect(cam.position[2]).toBeGreaterThan(1); // facing +z: front is +z
    expect(Math.abs(cam.position[0])).toBeGreaterThan(0.1); // a little off axis, as a real camera is
    expect(cam.target[1]).toBeCloseTo(1.8 * 0.62, 1);
  });

  it("puts back behind and side to one side, on the subject's left or right", () => {
    const back = solveCamera(shot(key(0, { angle: "back" })), still, 0, 1)!;
    expect(back.position[2]).toBeLessThan(-1);
    const left = solveCamera(shot(key(0, { angle: "side", side: "left" })), still, 0, 1)!;
    const right = solveCamera(shot(key(0, { angle: "side", side: "right" })), still, 0, 1)!;
    expect(left.position[0]).toBeGreaterThan(1); // facing +z, the subject's left is +x
    expect(right.position[0]).toBeLessThan(-1);
  });

  it("tighter sizes sit closer; high looks down, low looks up", () => {
    const d = (size: CameraKey["size"]) => { const c = solveCamera(shot(key(0, { size })), still, 0, 1)!; return dist(c.position, c.target); };
    expect(d("close")).toBeLessThan(d("medium"));
    expect(d("medium")).toBeLessThan(d("wide"));
    const high = solveCamera(shot(key(0, { height: "high" })), still, 0, 1)!;
    const low = solveCamera(shot(key(0, { height: "low" })), still, 0, 1)!;
    expect(high.position[1]).toBeGreaterThan(high.target[1]);
    expect(low.position[1]).toBeLessThan(low.target[1]);
  });

  it("blends between keys: wide → close is a push in, front → side an orbit", () => {
    const push = shot(key(0, { size: "wide" }), key(1, { size: "close" }));
    const d = (t: number) => { const c = solveCamera(push, still, t, 1)!; return dist(c.position, c.target); };
    expect(d(5)).toBeLessThan(d(0));
    expect(d(10)).toBeLessThan(d(5));
    const orbit = shot(key(0, { angle: "front", side: "left" }), key(1, { angle: "side", side: "left" }));
    const az = (t: number) => { const c = solveCamera(orbit, still, t, 1)!; return Math.atan2(c.position[0], c.position[2]); };
    expect(az(0)).toBeLessThan(az(5));
    expect(az(5)).toBeLessThan(az(10));
  });

  it("rides with a moving subject (a follow)", () => {
    const moving = (t: number): SubjectLookup => (id) => (id === "a" ? { position: [0, 0, t * 4], height: 1.7, facing: 0 } : undefined);
    const s = shot(key(0, { angle: "back" }));
    const c0 = solveCamera(s, moving, 0, 1)!;
    const c5 = solveCamera(s, moving, 5, 1)!;
    expect(c5.position[2] - c0.position[2]).toBeCloseTo(20, 0);
  });

  it("re-aims at a key's look-at subject (over the shoulder)", () => {
    const c = solveCamera(shot(key(0, { angle: "back", look: ["b"] })), still, 0, 1)!;
    expect(c.target[0]).toBeCloseTo(2, 0);
  });

  it("pchip passes through its points without overshoot", () => {
    const xs = [0, 0.5, 1];
    const ys = [0, 1, 1];
    expect(pchip(xs, ys, 0.5)).toBeCloseTo(1);
    for (let x = 0; x <= 1; x += 0.05) expect(pchip(xs, ys, x)).toBeLessThanOrEqual(1 + 1e-9);
    expect(pchip(xs, ys, 0.75)).toBeCloseTo(1);
  });

  it("adds, finds and splits keys", () => {
    const params = defaultParams(["a"], { size: "wide" });
    const i = addKey(params, 0.5, { size: "close" });
    expect(i).toBe(1);
    expect(keyIndexAt(params, 0.4)).toBe(0);
    expect(keyIndexAt(params, 0.6)).toBe(1);
    const [head, rest] = splitKeys(params, 0.25);
    expect(head.keys).toHaveLength(1);
    expect(rest.keys.map((k) => Math.round(k.at * 1000) / 1000)).toEqual([0, 0.333]);
    expect(shotLabel(params)).toBe("Oner · 2 keys");
    expect(shotLabel(defaultParams(["a"], { angle: "back" }))).toBe("Back · Medium");
  });

  it("describes a oner in plain words", () => {
    const s = { start: 0, end: 10, params: { keys: [key(0, { angle: "back", size: "medium" }), key(0.5, { angle: "front", size: "close" })] } };
    const text = describeCamera(s, (id) => id.toUpperCase());
    expect(text).toMatch(/One continuous take/);
    expect(text).toMatch(/A/);
    expect(cameraTags(s)).toMatch(/\[/);
  });
});

describe("scene state", () => {
  it("walks along a path", () => {
    expect(pointAlong([{ x: 0, z: 0 }, { x: 10, z: 0 }], 0.5).x).toBeCloseTo(5);
    const p = labShortProject();
    const before = subjectAt(p, "ethan", 1)!;
    const after = subjectAt(p, "ethan", 3.5)!;
    expect(before.position[0]).toBeLessThan(-2);
    expect(after.position[0]).toBeCloseTo(0, 0);
  });
  it("drops a falling prop to the floor", () => {
    const p = labShortProject();
    expect(subjectAt(p, "apple", 1)!.position[1]).toBeGreaterThan(1.5);
    expect(subjectAt(p, "apple", 7)!.position[1]).toBeLessThan(0.05);
  });
});

describe("timeline + render", () => {
  it("builds lanes, dialogue and shots from a script", () => {
    const d = offlineDraft("A kid builds a rocket out of a fridge", "story", "9:16");
    const tl = buildTimeline(d);
    expect(tl.beats).toHaveLength(3);
    expect(tl.tracks.some((t) => t.group === "camera")).toBe(true);
    expect(tl.clips.filter((c) => c.kind === "dialogue").length).toBeGreaterThanOrEqual(4);
    expect(tl.clips.filter((c) => c.kind === "shot").length).toBeGreaterThan(3);
    expect(tl.clips.filter((c) => c.kind === "action").length).toBeGreaterThan(3);
  });

  it("packs shots into segments that never exceed the chunk", () => {
    const p = labShortProject();
    for (const chunk of [10, 15, 30]) {
      const segs = buildSegments(p, chunk);
      expect(segs.length).toBeGreaterThan(0);
      for (const s of segs) expect(s.end - s.start).toBeLessThanOrEqual(chunk + 1e-6);
      // contiguous coverage of each beat
      for (const b of p.timeline.beats) {
        const mine = segs.filter((s) => s.beatId === b.id);
        expect(mine[0].start).toBeCloseTo(b.start, 1);
        expect(mine[mine.length - 1].end).toBeCloseTo(b.end, 1);
      }
    }
  });

  it("compiles a prompt with camera, dialogue and blocking", () => {
    const p = labShortProject();
    const [first] = buildSegments(p, 10);
    const data = collectSegment(p, first);
    expect(data.characters.map((c) => c.name)).toContain("Ethan");
    const prompt = compilePrompt(p, first, "generic");
    expect(prompt).toMatch(/CAMERA: Single shot, 24 mm wide lens\. It opens on a wide shot of Chase and Orange Scientist/);
    expect(prompt).toMatch(/And three!/);
    expect(prompt).toMatch(/BLOCKING:/);
    const veo = compilePrompt(p, first, "veo");
    expect(veo).toMatch(/Ethan, stepping into the line of aim, says: "And three!"/);
    expect(compilePrompt(p, first, "runway").length).toBeLessThanOrEqual(1000);
  });
});
