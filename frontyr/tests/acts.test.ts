// Scene → shot → beat: the words, the cross-check against the animation standard, and changing a shot by words.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Act, DirectedBeat, Project } from "@/lib/types";

const h = vi.hoisted(() => ({ calls: [] as { mode: string; change?: string; lines?: string }[], answer: (() => ({ offline: true })) as (b: { mode: string }) => unknown }));
vi.mock("@/lib/api", async (real) => ({ ...(await real<object>()), api: async (_: string, body: { mode: string }) => (h.calls.push(body), h.answer(body)) }));
vi.mock("@/lib/scene/host", async () => {
  const m = await import("./play");
  return { reportScene: async (_: string, s: never) => m.play(s), sheetScene: async () => ({ strip: "data:s", top: "data:t" }) };
});
vi.mock("idb-keyval", () => ({ get: async () => undefined, set: async () => {}, del: async () => {}, createStore: () => ({}), update: async () => {} }));

import { addAct, checkAct, checkCut, planChanges, planSnapshot, syncShot, tidyActs } from "@/lib/acts";
import { ANIMATION_SKILL } from "@/lib/ai/animation-skill";
import { applyFixes, mapBreakdown } from "@/lib/ai/map";
import { BREAKDOWN_INSTRUCTIONS, SCENE_INSTRUCTIONS, SCENE_REVIEW_INSTRUCTIONS } from "@/lib/ai/prompts";
import { missingFields } from "@/lib/directed";
import { buildSegments, collectSegment, compilePrompt } from "@/lib/render";
import { planWords } from "@/lib/scene/brief";
import { applyWords, buildBeats } from "@/lib/scene/build";
import { measureScene } from "@/lib/scene/measure";
import { setActTime, setSeconds, splitBeat } from "@/lib/scene/ops";
import { specFor } from "@/lib/scene/spec";
import { useProjects } from "@/lib/store";
import { measure, names, play, story } from "./play";

const act = (o: Partial<Act>): Act => ({ id: "b1", who: "", start: 0, end: 1, intent: "", action: "Jumps, lands in a crouch", from: "Standing", to: "Crouched", path: "", spacing: "", weight: "", secondary: "", contact: "", cues: "", ...o });
let p: Project;
let b: DirectedBeat;
beforeEach(() => {
  p = story();
  b = p.directed![0];
  b.seconds = 4;
  b.acts = [act({ who: b.who[0], start: 0.5, end: 1.5, path: "High arc, 1.2 m high" }), act({ id: "b2", who: b.who[0], start: 1.5, end: 3, action: "Rolls forward, stops on one knee", from: "Crouched", to: "On one knee", path: "Forward 2 m along the floor" }), act({ id: "b3", who: "crate", start: 2, end: 3.5, action: "Tips over", from: "Upright", to: "On its side" })];
  syncShot(b);
  h.calls.length = 0;
  useProjects.setState({ projects: { [p.id]: p } });
});

/** The subject jumps `up` metres in `air` seconds from 0.5 s, by gravity or as a slow hover; each beat is a cue. */
const jump = (up: number, air: number) => `const m = kit.person(cast[0]); const crate = kit.box([1, 1, 1], "#aaa", { at: [3, 0.5, 0] });
const c = cue("b1", { track: "action", who: cast[0].id, label: "jumps", start: 0.5, end: 1.5 });
return { subjects: { [cast[0].id]: m, crate }, update(t) { const u = kit.clamp((t - c.start) / ${air}); m.position.y = ${up} * 4 * u * (1 - u); kit.frame(camera, { on: [0, 1, 0], height: 1.7, fill: 0.4 }); } };`;

describe("the animation standard", () => {
  it("is the same one for the plan, the scene and the review", () => {
    for (const s of [BREAKDOWN_INSTRUCTIONS, SCENE_INSTRUCTIONS, SCENE_REVIEW_INSTRUCTIONS]) expect(s).toContain(ANIMATION_SKILL);
  });
  it("finds what the words promise and a body cannot do", () => {
    expect(checkAct(b, act({ path: "High arc, 1.2 m high" }))).toEqual([]);
    expect(checkAct(b, act({ path: "High arc, 3 m high", end: 0.6 })).join()).toMatch(/in the air for about 1\.6 s/);
    expect(checkAct(b, act({ path: "Arc 3 m high", end: 0.6, spacing: "slow motion" }))).toEqual([]);
    expect(checkAct(b, act({ action: "Runs", path: "30 m straight" })).join()).toMatch(/faster than anyone runs/);
    expect(checkAct(b, act({ action: "Is pulled into the portal", path: "30 m backwards", end: 0.1, spacing: "snap" }))).toEqual([]);
    expect(checkAct(b, act({ to: "" })).join()).toMatch(/how it ends/);
  });
  it("finds a flipped direction across a cut, unless the turn is meant", () => {
    const c = structuredClone(b);
    b.staging.direction = "Left to right";
    c.staging.direction = "Right to left";
    expect(checkCut(b, c)).toHaveLength(1);
    c.action = "Turns and runs back";
    expect(checkCut(b, c)).toEqual([]);
  });
  it("asks for an ease in and out of rest, but not for a snap", () => {
    const slide = (u: string) => `const m = kit.person(cast[0]); cue("b2", { track: "action", who: cast[0].id, label: "slides", start: 1.5, end: 3 }); return { subjects: { [cast[0].id]: m }, update(t) { const u = kit.seg(t, 1.5, 3); m.position.x = ${u} * 5; kit.frame(camera, { on: [2, 1, 0], height: 1.7, fill: 0.2 }); } };`;
    b.scene!.built = 4;
    const fix = (u: string) => measureScene(b, play({ ...specFor(p, b), code: slide(u) }), names(p)).checks.b2.fix.join();
    expect(fix("u")).toMatch(/full speed from rest.*Stops dead/);
    expect(fix("kit.ease.inOut(u)")).toBe("");
    b.acts![1].spacing = "A snap, then a hold";
    expect(fix("u")).toBe("");
  });
  it("does not call growing in place travelling", () => {
    b.scene!.built = 4;
    const code = `const m = kit.person(cast[0]); const crate = kit.box([1, 1, 1], "#aaa", { at: [2, 2, 0] }); return { subjects: { [cast[0].id]: m, crate }, update(t) { crate.scale.setScalar(0.1 + kit.ease.out(kit.seg(t, 2, 3.5)) * 3.9); kit.frame(camera, { on: [1, 1, 0], height: 1.7, fill: 0.3 }); } };`;
    b.acts![2].path = "Stays in place, opens outward";
    const m = measureScene(b, play({ ...specFor(p, b), code }), names(p));
    expect(m.checks.b3.fix).toEqual([]);
    expect(m.clips.filter((c) => c.track === "path")).toEqual([]);
  });
  it("checks every subject's every beat in the played scene", () => {
    const checks = (code: string) => measureScene(b, play({ ...specFor(p, b), code }), names(p)).checks;
    const good = checks(jump(1.2, 1));
    expect(good.b1).toMatchObject({ fix: [], linked: true });
    expect(good.b1.good).toContain("Gravity");
    expect(checks(jump(0.4, 2.4)).b1.fix.join()).toMatch(/Floats/);
    expect(checks(jump(2.5, 0.5)).b1.fix.join()).toMatch(/Falls too fast/);
    expect(good.b3.fix).toEqual([]);
    expect(checks(jump(1.2, 1).replace(", crate }", " }")).b3.fix.join()).toMatch(/crate is not in the scene/);
  });
});

describe("the nested words", () => {
  it("maps the AI's shots and beats, and puts its second look's changes in", () => {
    const row = { ...act({}), who: p.characters[0].name };
    const { id: _, ...ai } = row;
    void _;
    const shot = { scriptBeat: p.script[0].id, environment: "", purpose: "x", emotion: "x", who: [p.characters[0].id], action: "x", eyeline: "x", seconds: 3, beats: [{ ...ai, start: 0, end: 2 }, { ...ai, start: 1, end: 6, who: "door" }, { ...ai, start: 1, end: 6 }], staging: { world: "x", screenStart: "x", screenEnd: "x", direction: "x", depth: "x", facing: "x" }, camera: { size: "x", angle: "x", height: "x", lens: "x", move: "x", follows: "x", timing: "x" }, cut: { reason: "x", point: "x", transition: "x", mustMatch: "x" }, surroundings: "x", sound: "x", overlay: "", lines: [], assumed: ["path"] };
    const [d] = mapBreakdown({ shots: [shot] }, p, [p.script[0].id]);
    expect(d.acts!.map((a) => [a.id, a.who, a.start, a.end])).toEqual([["b1", p.characters[0].id, 0, 1], ["b2", "door", 0.5, 3], ["b3", p.characters[0].id, 1, 3]]);
    expect(d.endPose).toBe("Crouched");
    expect(missingFields(d)).toContain("b1.path");
    applyFixes([d], [{ shot: "S1", beat: "b1", field: "path", value: "Low arc" }, { shot: "S1", beat: "", field: "b1.end", value: "0.8" }, { shot: "S1", beat: "b9", field: "path", value: "?" }, { shot: "S7", beat: "b1", field: "path", value: "?" }]);
    expect(d.acts![0]).toMatchObject({ path: "Low arc", end: 0.8 });
    expect(d.path).toContain("Low arc");
  });
  it("keeps one subject's beats in line, and lets others overlap", () => {
    b.acts![1].start = 1;
    tidyActs(b);
    expect(b.acts!.map((a) => a.start)).toEqual([0.5, 1.5, 2]);
    const id = addAct(b, "b2");
    expect(b.acts!.find((a) => a.id === id)).toMatchObject({ who: b.who[0], start: 3, end: 4, from: "On one knee" });
  });
  it("gives a shot from an older project its first beat from its own lines", () => {
    b.acts = undefined;
    expect(planWords(p, b)).toMatch(/Movement \/ Path/);
    addAct(b);
    expect(b.acts).toMatchObject([{ id: "b1", start: 0, end: 4, action: b.action }]);
  });
  it("stretches and splits with the shot", () => {
    setSeconds(p, b.id, 8);
    expect(b.acts!.map((a) => [a.start, a.end])).toEqual([[1, 3], [3, 6], [4, 7]]);
    b.lines = [];
    b.scene!.plan = planSnapshot(b);
    const id = splitBeat(p, b.id, 4);
    const second = p.directed!.find((x) => x.id === id)!;
    expect([b.acts!.map((a) => a.id), second.acts!.map((a) => a.id)]).toEqual([["b1", "b2"], ["b2", "b3"]]);
    expect(planChanges(second)).toEqual([]);
  });
  it("moves a beat without AI when the scene names it", () => {
    b.scene = { ...b.scene!, code: jump(1.2, 1), by: "ai", built: 4, cues: {} };
    b.scene.plan = planSnapshot(b);
    measure(p, b);
    setActTime(p, b.id, "b1", 1, 2);
    measure(p, b);
    expect(b.measured!.find((c) => c.cue === "b1")).toMatchObject({ start: 1, end: 2 });
    expect(planChanges(b)).toEqual([]);
    setActTime(p, b.id, "b3", 0, 1);
    expect(planChanges(b).join()).toMatch(/Beat 3 \(b3\), time/);
  });
  it("reach the scene writer and the video model, each at its own seconds", () => {
    expect(planWords(p, b)).toMatch(/b1, 0\.5 to 1\.5 s, .*: Jumps, lands in a crouch\n(.*\n)*.*Path: High arc/);
    expect(planWords(p, b)).toMatch(/Objects to name as subjects too: crate/);
    b.measured = undefined;
    const seg = buildSegments(p, 10)[0];
    const lines = collectSegment(p, seg).shots[0].actions;
    expect(lines.slice(0, 3).map((a) => [a.at, a.who])).toEqual([[0.5, names(p)[b.who[0]]], [1.5, names(p)[b.who[0]]], [2, "crate"]]);
    expect(compilePrompt(p, seg, "minimax")).toMatch(/Rolls forward, stops on one knee/);
  });
});

describe("changing a shot by its words", () => {
  const now = () => useProjects.getState().projects[p.id].directed![0];
  const write = (words: object[] = []) => (h.answer = (x) => (x.mode === "write" ? { offline: false, code: jump(1.2, 1), words } : { offline: false, passed: ["ok"], missed: [], beats: [{ beat: "b2", good: ["Arcs"], fix: ["Lands without bending the knees"] }] }));
  it("sends only the changed lines, for that shot alone, and marks each beat with the review", async () => {
    write();
    await buildBeats(p.id, [b.id]);
    expect(now().checks!.b2).toMatchObject({ good: expect.arrayContaining(["Arcs"]), fix: expect.arrayContaining(["Lands without bending the knees"]) });
    const rest = JSON.stringify(useProjects.getState().projects[p.id].directed!.slice(1));
    useProjects.getState().update(p.id, (d) => void (d.directed![0].acts![1].spacing = "Fast, slowing to a stop"));
    expect(planChanges(now())).toHaveLength(1);
    expect(now().acts![0]).toMatchObject({ start: 0.5, end: 1.5 });
    h.calls.length = 0;
    await applyWords(p.id, b.id);
    const first = h.calls.find((c) => c.mode === "write")!;
    expect(first.change).toMatch(/Beat 2 \(b2\), spacing: now "Fast, slowing to a stop"/);
    expect(first.change).not.toMatch(/Beat 1/);
    expect(planChanges(now())).toEqual([]);
    expect(JSON.stringify(useProjects.getState().projects[p.id].directed!.slice(1))).toBe(rest);
  });
  it("keeps the words true after a change by prompt", async () => {
    write();
    await buildBeats(p.id, [b.id]);
    write([{ line: "b1.path", text: "Higher arc, 1.8 m high" }, { line: "b8.path", text: "no such beat" }]);
    h.calls.length = 0;
    await buildBeats(p.id, [b.id], "jump higher");
    expect(h.calls[0].lines).toMatch(/b1\.path: High arc/);
    expect(now().acts![0].path).toBe("Higher arc, 1.8 m high");
    expect(planChanges(now())).toEqual([]);
  });
});
