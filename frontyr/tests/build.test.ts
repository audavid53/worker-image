// The scene writer's loop, with the AI's answers scripted. No model is called.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@/lib/types";

const h = vi.hoisted(() => ({ calls: [] as { mode: string; code?: string; change?: string }[], answer: (() => ({ offline: true })) as (b: { mode: string; code?: string; change?: string }) => unknown }));
vi.mock("@/lib/api", async (real) => ({ ...(await real<object>()), api: async (_: string, body: { mode: string }) => (h.calls.push(body), h.answer(body)) }));
vi.mock("@/lib/scene/host", async () => {
  const m = await import("./play");
  return { reportScene: async (_: string, s: never) => m.play(s), sheetScene: async () => ({ strip: "data:s", top: "data:t" }) };
});
vi.mock("idb-keyval", () => ({ get: async () => undefined, set: async () => {}, del: async () => {}, createStore: () => ({}), update: async () => {} }));

import { buildBeats, useBuild, MAX_ROUNDS, restoreScene } from "@/lib/scene/build";
import { useProjects } from "@/lib/store";
import { story } from "./play";
import { fingerprint } from "@/lib/directed";

let p: Project;
const now = () => useProjects.getState().projects[p.id];
beforeEach(() => {
  p = story();
  h.calls.length = 0;
  useProjects.setState({ projects: { [p.id]: p } });
});
const good = (n: number) => `/* v${n} */ const m = {}; cast.forEach((c, i) => (m[c.id] = kit.person(c), (m[c.id].position.x = i))); return { subjects: m, update() { kit.frame(camera, { on: [0, 0.9, 0], height: 1.7, fill: 0.7 }); } };`;

describe("the scene writer", () => {
  it("shows a failed review to the writer, stops at the round limit and keeps the best", async () => {
    let n = 0;
    h.answer = (b) => (b.mode === "write" ? { offline: false, code: good(++n) } : b.mode === "review" ? { offline: false, passed: [], missed: n === 2 ? ["one thing"] : ["a", "b", "c"], fix: "do x" } : { offline: true });
    const r = await buildBeats(p.id, [p.directed![0].id]);
    expect(r.error).toBeUndefined();
    const writes = h.calls.filter((c) => c.mode === "write");
    expect(writes.length).toBe(MAX_ROUNDS);
    expect(writes[1].change).toMatch(/a\n- b/);
    expect(now().directed![0].scene).toMatchObject({ by: "ai" });
    expect(now().directed![0].scene!.code).toContain("v2");
    expect(now().directed![0].scene!.review).toHaveLength(MAX_ROUNDS);
  });
  it("sends a crash back as an error, and falls back to a plain draft if it never runs", async () => {
    h.answer = (b) => (b.mode === "write" ? { offline: false, code: "nope(" } : { offline: true });
    const r = await buildBeats(p.id, [p.directed![0].id]);
    expect(r.error).toBeUndefined();
    expect(h.calls.filter((c) => c.mode === "write")[1].change).toMatch(/does not run/);
    expect(now().directed![0].scene!.by).toBe("draft");
    expect(now().directed![0].scene!.review.at(-1)!.missed.join()).toMatch(/did not run/);
  });
  it("saves a version for each change, can go back, and leaves the other beats alone", async () => {
    let n = 0;
    h.answer = (b) => (b.mode === "write" ? { offline: false, code: good(++n) } : { offline: false, passed: ["ok"], missed: [] });
    const [first, ...rest] = now().directed!;
    const before = fingerprint(rest);
    await buildBeats(p.id, [first.id], "wave at the camera");
    const s = now().directed![0].scene!;
    expect(h.calls.find((c) => c.mode === "write")!.change).toMatch(/wave at the camera/);
    expect(s.versions[0].code).toBe(first.scene!.code);
    expect(fingerprint(now().directed!.slice(1))).toBe(before);
    await restoreScene(p.id, first.id, s.versions[0].id);
    expect(now().directed![0].scene!.code).toBe(first.scene!.code);
  });
  it("leaves the beat as it was when a change fails, and refuses approved beats", async () => {
    h.answer = (b) => (b.mode === "write" ? { offline: false, code: "nope(" } : { offline: true });
    const before = fingerprint(p.directed![0]);
    expect((await buildBeats(p.id, [p.directed![0].id], "spin")).error).toMatch(/left as it was/);
    expect(fingerprint(now().directed![0])).toBe(before);
    useProjects.getState().update(p.id, (d) => void (d.directed![1].status = "approved"));
    h.calls.length = 0;
    expect((await buildBeats(p.id, [p.directed![1].id], "spin")).error).toMatch(/approved/);
    expect(h.calls).toEqual([]);
  });
  it("stops when asked, keeping beats already built", async () => {
    let n = 0;
    h.answer = (b) => {
      if (b.mode === "write" && ++n === 2) useBuild.setState({ stop: true });
      return b.mode === "write" ? { offline: false, code: good(n) } : { offline: false, passed: [], missed: ["again"] };
    };
    const r = await buildBeats(p.id, p.directed!.map((b) => b.id));
    // Stopped in the second round of the first beat: its first attempt runs, so it is kept.
    expect(r).toMatchObject({ built: 1, error: "Stopped." });
    expect(now().directed![0].scene!.code).toContain("v1");
    expect(now().directed![1].scene!.by).toBe("draft");
    expect(useBuild.getState().projectId).toBeNull();
  });
});
