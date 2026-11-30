import { describe, expect, it } from "vitest";
import { labShortProject } from "@/lib/samples";
import { collectSegment, compilePrompt, movementWords, nearestSetPicture, perspectiveWords, segmentReferences, shotCameraAt } from "@/lib/render";
import { holdPoint, subjectAt } from "@/lib/scene-state";
import { solveCamera } from "@/lib/camera";
import { MOTION_INFO, POSE_INFO } from "@/lib/motions";
import { ACTION_MOTIONS, POSES, type ShotClip } from "@/lib/types";

const shots = (p: ReturnType<typeof labShortProject>) => p.timeline.clips.filter((c): c is ShotClip => c.kind === "shot").sort((a, b) => a.start - b.start);

describe("rebuilt Lab short sample", () => {
  const p = labShortProject();

  it("has the measured 19 shots plus the end card, each inside one beat", () => {
    const s = shots(p);
    expect(s).toHaveLength(20);
    for (const shot of s) {
      const beat = p.timeline.beats.find((b) => shot.start >= b.start - 1e-6 && shot.start < b.end);
      expect(beat, shot.shotId).toBeTruthy();
      expect(shot.end).toBeLessThanOrEqual(beat!.end + 1e-6);
    }
  });

  it("only references subjects that exist, and every beat has one set", () => {
    const ids = new Set([...p.characters.map((c) => c.id), ...p.environments.flatMap((e) => e.objects.map((o) => o.id))]);
    for (const c of p.timeline.clips) {
      if (c.kind === "action") expect(ids.has(c.subjectId), c.label).toBe(true);
      if (c.kind === "action" && c.holder) expect(ids.has(c.holder.id), c.label).toBe(true);
    }
    for (const b of p.timeline.beats) expect(p.environments.some((e) => e.id === b.environmentId)).toBe(true);
  });

  it("describes Ethan's entrance from off-screen, in front of Chase, with its spacing", () => {
    const s01 = shots(p)[0];
    const words = movementWords(p, s01, s01.start, s01.end).find((l) => l.startsWith("Ethan"));
    expect(words).toMatch(/enters from off-screen left/);
    expect(words).toMatch(/passing in front of Chase/);
    expect(words).toMatch(/darts off quickly, then settles/);
  });

  it("keeps the apple on Chase's cap until it drops", () => {
    const chase = subjectAt(p, "chase", 1)!;
    const apple = subjectAt(p, "apple", 1)!;
    expect(apple.position[1]).toBeCloseTo(chase.position[1] + chase.height, 5);
    expect(apple.position[0]).toBeCloseTo(chase.position[0], 5);
  });

  it("sends the lift-wall picture for the reverse onto Fridge Bot", () => {
    const s18 = shots(p)[17];
    const env = p.environments.find((e) => e.id === "lab-bench");
    const cam = shotCameraAt(p, s18, s18.start + 0.01);
    expect(nearestSetPicture(env, cam)?.url).toMatch(/elevator-bay/);
    const front = shotCameraAt(p, shots(p)[12], shots(p)[12].start + 0.01);
    expect(nearestSetPicture(env, front)?.url).toMatch(/workbench/);
  });

  it("compiles a MiniMax prompt with references, framing and movement", () => {
    const seg = { id: "x", beatId: "beat-hook", start: 0, end: 8.83, shotIds: ["S01"], previzUrl: "/media/u/video/x.mp4" };
    const text = compilePrompt(p, seg, "minimax");
    expect(text).toMatch(/@Image1 is Ethan's character sheet/);
    expect(text).toMatch(/@Video1 is the 3D block-out/);
    expect(text).toMatch(/Framing: .*of the frame tall/);
    expect(text).toMatch(/Movement: Ethan enters from off-screen left/);
    expect(text).toMatch(/The Apple rides on top of Chase/);
    expect(text.length).toBeLessThan(7000);
    expect(segmentReferences(p, seg).map((r) => r.kind)).toEqual(["character", "character", "character", "set"]);
    expect(collectSegment(p, seg).shots[0].detailed).toBe(false);
  });
});

describe("direction helpers", () => {
  it("spaces preset camera moves with the shot's spacing keys", () => {
    const p = labShortProject();
    const s09 = shots(p)[8];
    // Free camera, snap: most of the pull-back is done early.
    const lookup = () => undefined;
    const start = solveCamera(s09.params, lookup, 0, 9 / 16)!;
    const early = solveCamera(s09.params, lookup, 0.15, 9 / 16)!;
    const end = solveCamera(s09.params, lookup, 1, 9 / 16)!;
    expect((early.position[2] - start.position[2]) / (end.position[2] - start.position[2])).toBeGreaterThan(0.5);
    const s04 = shots(p)[3];
    const pr = (u: number) => solveCamera(s04.params, (id) => subjectAt(p, id, s04.start), u, 9 / 16)!.position[2];
    // Holds for the first 44% (slow drift), pushes, then holds.
    expect(Math.abs(pr(0.3) - pr(0))).toBeLessThan(Math.abs(pr(0.79) - pr(0.44)));
    expect(pr(1)).toBeCloseTo(pr(0.85), 1);
  });

  it("puts a held prop in the holder's right hand on the correct side", () => {
    const holder = { id: "h", kind: "character" as const, position: [0, 0, 0] as [number, number, number], height: 2, facing: 0, moving: false, speed: 0, actionProgress: 0, motion: "idle" as const, pose: "stand" as const };
    const right = holdPoint(holder, "right-hand").point;
    const left = holdPoint(holder, "left-hand").point;
    expect(right[0]).toBeLessThan(0); // facing +z, the right hand is on -x
    expect(left[0]).toBeGreaterThan(0);
    expect(holdPoint(holder, "on-top").point[1]).toBe(2);
  });

  it("describes a reverse angle against the set picture", () => {
    const plate = { position: [0, 1.2, 5] as [number, number, number], target: [0, 1.2, -5] as [number, number, number], lens: 24 };
    const words = perspectiveWords(plate, { position: [0, 1.2, -4], target: [0, 1.2, 5], fov: 53 });
    expect(words).toMatch(/reverse angle/);
  });

  it("has words for every motion and pose", () => {
    for (const m of ACTION_MOTIONS) expect(MOTION_INFO[m].prompt.length).toBeGreaterThan(3);
    for (const pz of POSES) expect(POSE_INFO[pz].prompt.length).toBeGreaterThan(3);
  });
});
