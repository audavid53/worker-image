import { describe, expect, it } from "vitest";
import { CAMERA_PRESETS, clampSize, describeCamera, defaultParams, paramsForCamera, solveCamera, type SubjectLookup } from "@/lib/camera";
import { buildSegments, compilePrompt, collectSegment } from "@/lib/render";
import { labShortProject, offlineDraft } from "@/lib/samples";
import { buildTimeline } from "@/lib/build-timeline";
import { pointAlong, subjectAt } from "@/lib/scene-state";

const one: SubjectLookup = (id) => (id === "a" ? { position: [0, 0, 0], height: 1.8, facing: 0 } : id === "b" ? { position: [2, 0, 0], height: 1.6, facing: -90 } : undefined);
const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

describe("camera solver", () => {
  it("places a front orbit camera on +z, looking at the subject", () => {
    const cam = solveCamera(defaultParams("C2", { subjectIds: ["a"], part: "upper" }), one, 0, 16 / 9)!;
    expect(cam.position[2]).toBeGreaterThan(0.5);
    expect(Math.abs(cam.position[0])).toBeGreaterThan(0.1); // C2 default is three-quarter
    expect(cam.target[1]).toBeCloseTo(1.8 * 0.74, 1);
  });

  it("tighter shot sizes sit closer to the focus", () => {
    const wide = solveCamera({ ...defaultParams("C1", { subjectIds: ["a"], part: "full" }), size: "wide" }, one, 0, 1)!;
    const close = solveCamera({ ...defaultParams("C3", { subjectIds: ["a"], part: "face" }), angle: "front" }, one, 0, 1)!;
    expect(dist(close.position, close.target)).toBeLessThan(dist(wide.position, wide.target));
  });

  it("dolly-in moves closer over the shot", () => {
    const p = { ...defaultParams("C1", { subjectIds: ["a"], part: "full" }), motion: "dolly-in" as const, motionAmount: 1 };
    const s = solveCamera(p, one, 0, 1)!;
    const e = solveCamera(p, one, 1, 1)!;
    expect(dist(e.position, e.target)).toBeLessThan(dist(s.position, s.target) * 0.6);
  });

  it("endFocus re-aims from one subject to another", () => {
    const p = { ...defaultParams("C1", { subjectIds: ["a"], part: "full" }), endFocus: { subjectIds: ["b"], part: "full" as const } };
    const e = solveCamera(p, one, 1, 1)!;
    expect(e.target[0]).toBeCloseTo(2, 0);
  });

  it("POV sits at the anchor's eyes", () => {
    const p = { ...defaultParams("C4", { subjectIds: ["b"], part: "face" }), anchorId: "a" };
    const c = solveCamera(p, one, 0, 1)!;
    expect(c.position[1]).toBeCloseTo(1.8 * 0.92, 1);
    expect(Math.abs(c.position[0])).toBeLessThan(0.2);
  });

  it("OTS sits behind the anchor, on the chosen shoulder", () => {
    const p = { ...defaultParams("C5", { subjectIds: ["b"], part: "upper" }, "a"), shoulder: "right" as const };
    const c = solveCamera(p, one, 0, 1)!;
    expect(c.position[0]).toBeLessThan(0); // behind a (a→b is +x)
    const l = solveCamera({ ...p, shoulder: "left" }, one, 0, 1)!;
    expect(Math.sign(c.position[2])).not.toBe(Math.sign(l.position[2]));
  });

  it("keeps sizes inside each camera's allowed range", () => {
    expect(clampSize("C1", "close")).toBe("full");
    expect(clampSize("C3", "wide")).toBe("medium-close");
    expect(CAMERA_PRESETS.C4.sizes).toHaveLength(0);
    expect(paramsForCamera("C3", defaultParams("C1", { subjectIds: ["a"], part: "full" })).size).toBe("close");
  });

  it("describes a shot in plain words", () => {
    const text = describeCamera({ ...defaultParams("C1", { subjectIds: ["a", "b"], part: "full" }), motion: "dolly-in", endFocus: { subjectIds: ["a"], part: "upper" } }, (id) => id.toUpperCase());
    expect(text).toMatch(/wide shot of A and B/);
    expect(text).toMatch(/dollies in/);
    expect(text).toMatch(/ending on A/);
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
    expect(prompt).toMatch(/CAMERA: C1 Wide/);
    expect(prompt).toMatch(/And three!/);
    expect(prompt).toMatch(/BLOCKING:/);
    const veo = compilePrompt(p, first, "veo");
    expect(veo).toMatch(/Ethan, stepping into the line of aim, says: "And three!"/);
    expect(compilePrompt(p, first, "runway").length).toBeLessThanOrEqual(1000);
  });
});
