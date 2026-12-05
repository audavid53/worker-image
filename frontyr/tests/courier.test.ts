import { describe, expect, it } from "vitest";
import { nightCourierProject } from "@/lib/sample-courier";
import { SAMPLES, refreshedSample } from "@/lib/sample-registry";
import { solveCamera } from "@/lib/camera";
import { buildSegments, compilePrompt, referenceLines, segmentReferences } from "@/lib/render";
import { existsSync } from "node:fs";
import { MAX_CLIP_SECONDS, videoOption } from "@/lib/video-options";
import { leanAt, subjectAt, trackOf } from "@/lib/scene-state";
import type { ShotClip } from "@/lib/types";

describe("Night Courier sample", () => {
  const p = nightCourierProject();
  const shots = p.timeline.clips.filter((c): c is ShotClip => c.kind === "shot").sort((a, b) => a.start - b.start);

  it("is four one-takes cut where the reference cuts", () => {
    expect(shots.map((s) => [s.start, s.end])).toEqual([
      [0, 24],
      [24, 52],
      [52, 80],
      [80, 97],
    ]);
    for (const s of shots)
      for (const k of s.params.keys) {
        expect(k.at).toBeGreaterThanOrEqual(0);
        expect(k.at).toBeLessThanOrEqual(1);
      }
    expect(shots[0].params.keys.length).toBe(12);
    expect(p.bodies).toBeUndefined(); // blocks by default
  });

  it("keeps every camera above the floor and pointed at someone, every half second", () => {
    const track = trackOf(p);
    for (const s of shots)
      for (let t = s.start; t < s.end; t += 0.5) {
        const c = solveCamera(s, track, t, 16 / 9)!;
        expect(c).toBeDefined();
        expect(c.position[1]).toBeGreaterThanOrEqual(0.2);
        expect(Math.hypot(c.position[0] - c.target[0], c.position[1] - c.target[1], c.position[2] - c.target[2])).toBeGreaterThan(0.3);
      }
  });

  it("rides: the board under Kai's feet, Rin in the driver's seat", () => {
    const kai = subjectAt(p, "kai", 10)!;
    const board = subjectAt(p, "board", 10)!;
    expect(Math.hypot(kai.position[0] - board.position[0], kai.position[2] - board.position[2])).toBeLessThan(0.05);
    expect(kai.moving).toBe(true);
    const coupe = subjectAt(p, "coupe", 30)!;
    const rin = subjectAt(p, "rin", 30)!;
    expect(Math.hypot(coupe.position[0] - rin.position[0], coupe.position[2] - rin.position[2])).toBeLessThan(1);
    expect(leanAt(p, "rin", 30).bank).toBe(0); // drivers don't bank
    expect(Math.abs(leanAt(p, "kai", 14).bank)).toBeGreaterThan(0.2); // the swerve
  });

  it("writes each take as one continuous take", () => {
    const [seg] = buildSegments(p, 30);
    const prompt = compilePrompt(p, seg, "seedance");
    expect(prompt).toMatch(/One continuous take/);
    expect(referenceLines([], true, false).join(" ")).toMatch(/red is their front/);
    expect(referenceLines([], true, false, false).join(" ")).not.toMatch(/red is their front/);
  });

  it("is registered and refreshed when a stored copy is older", () => {
    expect(SAMPLES.map((s) => s.id)).toContain(p.id);
    expect(refreshedSample(p.id, { ...p, sampleVersion: 0 })).toBeDefined();
    expect(refreshedSample(p.id, p)).toBeUndefined();
  });

  it("is ready for an AI video test: clips within the provider limit, each with its pictures", () => {
    expect(videoOption(p.render.genModel)).toBe("h3-768");
    const segs = buildSegments(p, p.render.chunk);
    expect(segs).toHaveLength(8);
    for (const seg of segs) {
      expect(seg.end - seg.start).toBeLessThanOrEqual(MAX_CLIP_SECONDS + 1e-6);
      const refs = segmentReferences(p, seg);
      expect(refs.some((r) => r.kind === "character")).toBe(true);
      expect(refs.some((r) => r.kind === "set")).toBe(true);
      expect(refs.some((r) => r.kind === "style")).toBe(true);
      expect(refs.length).toBeLessThanOrEqual(9);
      for (const r of refs) expect(existsSync(`public${r.url}`), r.url).toBe(true);
    }
  });

  it("keeps a clip's previz, first frame and running job when the cut is rebuilt", () => {
    const first = buildSegments(p, 15);
    const job = { id: "vj_x", model: "h3-768", status: "running" as const, credits: 48, createdAt: new Date().toISOString() };
    const saved = first.map((s, i) => (i === 0 ? { ...s, previzUrl: "/media/u/video/a.mp4", frameUrl: "/media/u/image/a.jpg", job } : s));
    const again = buildSegments(p, 15, saved);
    expect(again[0]).toMatchObject({ previzUrl: "/media/u/video/a.mp4", frameUrl: "/media/u/image/a.jpg", job });
    expect(again[0].id).toBe(first[0].id);
  });
});
