import { describe, expect, it } from "vitest";
import { describePacing, EASES, EASE_IDS, ensureSections, insertKey, mergeTiming, motionAt, moveKey, removeKey, sectionIndex, speedAt, splitTiming, travel } from "@/lib/keys";
import { pointOnPath, solveCamera, describeCamera } from "@/lib/camera";
import { pointAlong, resolveHeights, subjectAt } from "@/lib/scene-state";
import { labShortProject } from "@/lib/samples";
import { crc32, zip } from "@/lib/zip";
import { promptPack } from "@/lib/prompt-pack";
import type { ActionClip, CameraParams } from "@/lib/types";

describe("keyed sections", () => {
  it("splits, moves and merges sections", () => {
    const a = insertKey<number>([], [1], 0.5)!;
    expect(a).toEqual({ keys: [0.5], values: [1, 1] });
    expect(insertKey(a.keys, a.values, 0.505)).toBeNull(); // too close to a key
    const b = insertKey(a.keys, [1, 2], 0.25)!;
    expect(b.keys).toEqual([0.25, 0.5]);
    expect(b.values).toEqual([1, 1, 2]);
    expect(sectionIndex(b.keys, 0.1)).toBe(0);
    expect(sectionIndex(b.keys, 0.3)).toBe(1);
    expect(sectionIndex(b.keys, 0.9)).toBe(2);
    expect(moveKey(b.keys, 0, 0.9)[0]).toBeLessThan(0.5); // stays before its neighbour
    expect(removeKey(b.keys, b.values, 1)).toEqual({ keys: [0.25], values: [1, 1] });
  });

  it("paces travel by the speed graph, holding at speed 0", () => {
    expect(travel(0.5)).toBeCloseTo(0.5); // eased, symmetric
    const hold = { keys: [0.5], speeds: [1, 0] };
    expect(travel(0.5, hold)).toBeCloseTo(1); // all distance covered in the first half
    expect(travel(0.8, hold)).toBeCloseTo(1); // then holds
    const fastSlow = { keys: [0.5], speeds: [3, 1] };
    expect(travel(0.5, fastSlow)).toBeCloseTo(0.75);
    expect(speedAt(0.7, hold)).toBe(0);
  });

  it("plays each section's motion, and moves the subject along a keyed path", () => {
    const p = labShortProject();
    const clip = p.timeline.clips.find((c): c is ActionClip => c.kind === "action" && c.path.length > 0)!;
    clip.motionKeys = [0.5];
    clip.sections = ensureSections({ ...clip, motionKeys: [0.5] });
    clip.sections[1] = { motion: "jump", pose: "arms-out" };
    expect(motionAt(clip, 0.2).motion).toBe(clip.sections[0].motion);
    expect(motionAt(clip, 0.7)).toEqual({ motion: "jump", pose: "arms-out" });
    clip.timing = { keys: [0.5], speeds: [1, 0] };
    const mid = subjectAt(p, clip.subjectId, clip.start + (clip.end - clip.start) * 0.75)!;
    const end = subjectAt(p, clip.subjectId, clip.end - 0.001)!;
    expect(mid.position[0]).toBeCloseTo(end.position[0], 3); // holding: already at the end of the path
    expect(mid.moving).toBe(false);
  });
});

describe("spacing presets", () => {
  it("every preset starts at 0 and lands on 1", () => {
    for (const id of EASE_IDS) {
      expect(EASES[id].f(0)).toBeCloseTo(0, 3);
      expect(EASES[id].f(1)).toBeCloseTo(1, 3);
    }
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => EASES.overshoot.f(i / 49)))).toBeGreaterThan(1);
    expect(Math.min(...Array.from({ length: 50 }, (_, i) => EASES.anticipate.f(i / 49)))).toBeLessThan(0);
  });

  it("shapes travel, and splitting an ease in & out keeps its shape", () => {
    expect(travel(0.25, { keys: [], speeds: [1], eases: ["ease-in"] })).toBeCloseTo(0.0625);
    expect(travel(0.25, { keys: [], speeds: [1], eases: ["linear"] })).toBeCloseTo(0.25);
    expect(speedAt(0.02, { keys: [], speeds: [1], eases: ["snap"] })).toBeGreaterThan(3); // bursts off
    const split = splitTiming(undefined, 0.5)!;
    expect(split.eases).toEqual(["ease-in", "ease-out"]);
    for (const u of [0.1, 0.3, 0.5, 0.8]) expect(travel(u, split)).toBeCloseTo(travel(u), 5);
    expect(mergeTiming(split, 0)).toBeUndefined(); // back to the default
    expect(describePacing(split)).toBe("starts slowly and accelerates, then decelerates smoothly to a stop");
    expect(describePacing({ keys: [0.5], speeds: [1, 0], eases: ["snap", "linear"] })).toBe("darts off quickly, then settles gently, then holds still");
  });

  it("carries heights along a subject path and overshoots past its end", () => {
    const pts = resolveHeights([{ x: 0, z: 0 }, { x: 2, z: 0, y: 1 }, { x: 4, z: 0 }], 0);
    expect(pts.map((p) => p.y)).toEqual([0, 1, 1]);
    expect(pointAlong(pts, 0.25).y).toBeCloseTo(0.5);
    expect(pointAlong(pts, 1.05).x).toBeCloseTo(4.2);
  });
});

describe("free camera (C6)", () => {
  const base: CameraParams = { camera: "C6", focus: { subjectIds: ["a"], part: "full" }, size: "wide", angle: "front", height: "eye", frame: "center", motion: "static", motionAmount: 0.5 };
  const look = (id: string) => (id === "a" ? { position: [0, 0, 0] as [number, number, number], height: 1.7, facing: 0 } : id === "b" ? { position: [4, 0, 0] as [number, number, number], height: 1.7, facing: 0 } : undefined);

  it("flies its path and re-aims at each focus key", () => {
    const p: CameraParams = { ...base, path: [{ x: 0, y: 2, z: 6 }, { x: 6, y: 2, z: 6 }], focusKeys: [0.5], focusSections: [base.focus, { subjectIds: ["b"], part: "full" }] };
    const start = solveCamera(p, look, 0, 16 / 9)!;
    const end = solveCamera(p, look, 1, 16 / 9)!;
    expect(start.position).toEqual([0, 2, 6]);
    expect(end.position[0]).toBeCloseTo(6);
    expect(start.target[0]).toBeCloseTo(0);
    expect(end.target[0]).toBeCloseTo(4);
    expect(pointOnPath([{ x: 0, z: 0, y: 1 }, { x: 10, z: 0, y: 1 }], 0.3)).toEqual([3, 1, 0]);
    expect(describeCamera(p, (id) => id.toUpperCase())).toMatch(/2-point path.*framing A.*then B/);
  });
});

describe("prompt package", () => {
  it("writes a valid zip with prompts for every model", () => {
    expect(crc32(new TextEncoder().encode("hello"))).toBe(0x3610a686);
    const z = zip([{ name: "a.txt", data: "hi" }]);
    expect(new DataView(z.buffer).getUint32(0, true)).toBe(0x04034b50);
    const pack = promptPack(labShortProject(), "https://frontyr.ai");
    const text = new TextDecoder().decode(pack.bytes);
    expect(pack.name).toMatch(/prompt-pack\.zip$/);
    expect(text).toContain("README.txt");
    expect(text).toContain("shotlist.csv");
    expect(text).toMatch(/prompts\/01-[a-z-]+\/minimax\.txt/);
  });
});
