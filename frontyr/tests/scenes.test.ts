import { describe, expect, it } from "vitest";
import { draftBreakdown, fingerprint, FIELD_PATHS, filmLength, mergeBreakdown, missingFields, scriptKey } from "@/lib/directed";
import { offlineLesson, LESSON_PARTS } from "@/lib/lesson";
import { measureScene } from "@/lib/scene/measure";
import { specFor, specKey, staleness } from "@/lib/scene/spec";
import { deleteBeat, setControl, setCue, setLocked, setSeconds, splitBeat } from "@/lib/scene/ops";
import { buildSegments, previzKey } from "@/lib/render";
import { measure, names, play, SAMPLE_PROJECTS, story } from "./play";

describe("director's breakdown", () => {
  it("is complete for different scripts, and says what it assumed", () => {
    const scripts = [...SAMPLE_PROJECTS, offlineLesson("How does a lever multiply force", "explain leverage", "16:9")];
    expect(scripts.length).toBeGreaterThanOrEqual(3);
    for (const p of scripts) {
      const d = draftBreakdown(p, p.script.map((s) => s.id));
      expect(new Set(d.map((b) => b.scriptBeatId)).size).toBe(p.script.length);
      for (const b of d) {
        expect(missingFields(b)).toEqual([]);
        expect(b.who.length).toBeGreaterThan(0);
        expect(b.assumed.every((f) => FIELD_PATHS.includes(f))).toBe(true);
        for (const l of b.lines) expect(l.at + l.seconds).toBeLessThanOrEqual(b.seconds + 0.01);
      }
      const spoken = p.script.flatMap((s) => s.scenes.flatMap((x) => x.blocks.filter((k) => k.kind === "dialogue")));
      expect(d.flatMap((b) => b.lines).length).toBe(spoken.length);
    }
  });
  it("follows the lesson template in order", () => {
    expect(offlineLesson("Levers", "", "9:16").script.map((s) => s.title)).toEqual([...LESSON_PARTS]);
  });
  it("keeps approved beats when a script beat is broken down again, and spots changed words", () => {
    const p = story();
    const before = scriptKey(p.script[0]);
    const block = p.script[0].scenes[0].blocks[0];
    if (block.kind === "action") block.text += " Slowly.";
    expect(scriptKey(p.script[0])).not.toBe(before);
    p.directed![0].status = "approved";
    const fresh = draftBreakdown(p, p.script.map((s) => s.id));
    const merged = mergeBreakdown(p.script, p.directed!, fresh, p.script.map((s) => s.id));
    expect(merged.slice(0, 3).map((b) => b.id)).toEqual(p.directed!.slice(0, 3).map((b) => b.id));
    expect(merged.slice(3).every((b) => fresh.includes(b))).toBe(true);
  });
});

describe("scenes as code", () => {
  it("runs every draft scene, steadily, with its cast on screen", () => {
    const p = story();
    for (const b of p.directed!) {
      const r = play(specFor(p, b));
      expect(r.steady).toBe(true);
      expect(b.who.every((id) => r.subjects.includes(id))).toBe(true);
      expect(measureScene(b, r, names(p)).problems).toEqual([]);
    }
  });
  it("starts a beat where the one before ends", () => {
    const p = story();
    expect(p.directed![0].scene!.start).toBeUndefined();
    const again = p.directed!.flatMap((b, i) => (i && b.scene!.start && b.environmentId === p.directed![i - 1].environmentId ? [[p.directed![i - 1], b]] : []));
    expect(again.length).toBeGreaterThan(0);
    for (const [a, b] of again) {
      const shared = a.who.filter((id) => b.who.includes(id));
      const first = play(specFor(p, b)).samples[0];
      const last = play(specFor(p, a)).samples.at(-1)!;
      // Turning shifts the measured middle a little; the place on the floor carries over.
      for (const id of shared) expect(Math.hypot(first.s[id].p[0] - last.s[id].p[0], first.s[id].p[2] - last.s[id].p[2])).toBeLessThan(0.4);
    }
  });
  it("refuses hidden names, missing subjects and endless weight", () => {
    const p = story();
    const s = specFor(p, p.directed![0]);
    const code = (c: string) => () => play({ ...s, code: c });
    for (const k of ["fetch('/x')", "postMessage(1)", "indexedDB.open('x')", "setTimeout(() => {}, 1)", "Date.now()"]) expect(code(`${k}; return { subjects: {}, update() {} }`)).toThrow();
    expect(code("return { subjects: {}, update() {} }")).toThrow(/missing/);
    expect(code("for (let i = 0; i < 7000; i++) scene.add(new THREE.Group()); return { subjects: Object.fromEntries(cast.map((c) => [c.id, new THREE.Group()])), update() {} }")).toThrow(/too heavy/);
  });
  it("catches scenes that keep state between frames, jump, or lose the character", () => {
    const p = story();
    const b = p.directed![0];
    const run = (c: string) => measureScene(b, play({ ...specFor(p, b), code: c }), names(p));
    const body = (u: string) => `let n = 0; const m = kit.person(cast[0]); return { subjects: { ${b.who[0]}: m }, update(t) { ${u} kit.frame(camera, { on: [0, 1, 0], height: 1.7, fill: 0.6 }); } }`;
    expect(run(body("m.position.x = n += 0.05;")).problems.join()).toMatch(/same second/);
    expect(run(body("m.position.x = t > 1 ? 6 : 0;")).problems.join()).toMatch(/jumps/);
    expect(run(body("m.position.x = 40;")).differs.join()).toMatch(/never seen/);
    expect(run(body("")).problems).toEqual([]);
  });
});

describe("approve, lock and edit by beat", () => {
  it("changing one beat leaves every locked beat identical", () => {
    const p = story();
    for (const b of p.directed!) if (b !== p.directed![1]) setLocked(p, b.id, true);
    const others = () => p.directed!.filter((_, i) => i !== 1).map((b) => fingerprint([b, specKey(specFor(p, b))]));
    const before = others();
    const mine = fingerprint(p.directed![1].measured);
    // Everything around a locked beat changes: length, controls, the set, a character.
    setSeconds(p, p.directed![1].id, 6);
    setControl(p, p.directed![1].id, "reach", 1.8);
    measure(p, p.directed![1]);
    const env = p.environments[0];
    env.oldSets = { [fingerprint(env.setCode)]: env.setCode! };
    env.setCode += "\nkit.box([1, 1, 1], '#aaa');";
    p.characters[0].blockout.height = 2.4;
    expect(others()).toEqual(before);
    expect(fingerprint(p.directed![1].measured)).not.toBe(mine);
    expect(staleness(p, p.directed![0])).toEqual(["The set was rebuilt", "A character changed"]);
  });
  it("refuses every direct edit to a locked beat", () => {
    const p = story();
    const id = p.directed![1].id;
    setLocked(p, id, true);
    const before = fingerprint(p.directed);
    setSeconds(p, id, 9);
    setCue(p, id, "main", 0, 1);
    setControl(p, id, "reach", 2);
    deleteBeat(p, id);
    expect(splitBeat(p, id, 1.5)).toBeNull();
    expect(fingerprint(p.directed)).toBe(before);
  });
  it("moves a cue and the measured clip follows", () => {
    const p = story();
    const b = p.directed![3];
    const path = () => b.measured!.find((x) => x.track === "path")!.start;
    const before = path();
    setCue(p, b.id, "main", 1, 2);
    measure(p, b);
    const c = b.measured!.find((x) => x.cue === "main")!;
    expect([c.start, c.end]).toEqual([1, 2]);
    expect(path()).toBeGreaterThan(before + 0.2); // the body starts turning just before it travels
  });
  it("splits a beat without a gap, and never inside a line", () => {
    const p = story();
    const b = p.directed![4];
    const whole = play(specFor(p, b));
    const length = filmLength(p);
    const id = splitBeat(p, b.id, 1.5)!;
    const second = p.directed!.find((x) => x.id === id)!;
    const a = play(specFor(p, b)).samples.at(-1)!;
    const z = play(specFor(p, second)).samples[0];
    expect(a.cam.p).toEqual(z.cam.p);
    expect(play(specFor(p, second)).samples.at(-1)!.cam.p).toEqual(whole.samples.at(-1)!.cam.p);
    expect(filmLength(p)).toBeCloseTo(length, 5);
    const talk = p.directed!.find((x) => x.lines.length)!;
    expect(splitBeat(p, talk.id, talk.lines[0].at + 0.5)).toBeNull();
  });
  it("puts every directed beat on the timeline, without gaps, and re-films only what changed", () => {
    const p = story();
    const shots = p.timeline.clips.filter((c) => c.kind === "shot").sort((a, b) => a.start - b.start);
    expect(shots.length).toBe(p.directed!.length);
    shots.slice(1).forEach((s, i) => expect(s.start).toBeCloseTo(shots[i].end, 5));
    const segs = buildSegments(p, 10);
    const keys = segs.map((s) => previzKey(p, s));
    setControl(p, p.directed!.at(-1)!.id, "size", 1.4);
    const after = segs.map((s) => previzKey(p, s));
    expect(after.slice(0, -1)).toEqual(keys.slice(0, -1));
    expect(after.at(-1)).not.toBe(keys.at(-1));
  });
});

describe("one unbroken shot", () => {
  const snap = (who: string) => `const m = kit.person(cast[0]); camera.fov = 40; return { subjects: { ${who}: m }, update(t) { const z = t < seconds / 2 ? 0 : 1; camera.position.set(z * 1.2, 1.5 + t * 0.1, 5 - z); camera.lookAt(z * 0.8, 1, 0); if (z) camera.fov = 55; else camera.fov = 40; } }`;
  const setup = () => {
    const p = story();
    const b = p.directed![0];
    b.camera.move = "one smooth move, no cuts";
    return { p, b, spec: { ...specFor(p, b), code: snap(b.who[0]) } };
  };
  it("glides through a camera snap, the same in any order, and leaves the rest of the move alone", () => {
    const { p, b, spec } = setup();
    expect(measureScene(b, play(spec), names(p)).problems.join()).toMatch(/camera jumps/);
    const r = play({ ...spec, oneTake: true });
    const m = measureScene(b, r, names(p));
    expect(r.steady).toBe(true);
    expect(m.problems.join()).not.toMatch(/camera jumps/);
    expect(m.clips.filter((c) => c.track === "camera")).toHaveLength(1);
    const before = play(spec).samples;
    for (const i of [0, before.length - 1]) expect(r.samples[i].cam).toEqual(before[i].cam);
  });
  it("does not touch a fast but continuous move", () => {
    const { b, spec } = setup();
    const code = `const m = kit.person(cast[0]); return { subjects: { ${b.who[0]}: m }, update(t) { const a = (t / seconds) * 6; camera.position.set(Math.sin(a) * 6, 1.5, Math.cos(a) * 6); camera.lookAt(0, 1, 0); } }`;
    expect(play({ ...spec, code, oneTake: true }).samples.map((s) => s.cam)).toEqual(play({ ...spec, code }).samples.map((s) => s.cam));
  });
});

it("the last frame still shows an action that runs to the end", () => {
  const p = story();
  const b = p.directed![0];
  const r = play({ ...specFor(p, b), code: `const m = kit.person(cast[0]); const c = cue("run", { track: "action", who: "${b.who[0]}", label: "runs", start: 0, end: seconds }); return { subjects: { ${b.who[0]}: m }, update(t) { m.position.x = c.on(t) ? 2 + t * 0.1 : 0; kit.frame(camera, { on: [2, 1, 0], height: 1.7, fill: 0.5 }); } }` });
  expect(r.samples.at(-1)!.s[b.who[0]].p[0]).toBeGreaterThan(1.9);
});
