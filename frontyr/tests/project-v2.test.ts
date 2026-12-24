import { describe, expect, it } from "vitest";
import { emptyHistory, HISTORY_LIMIT, MERGE_MS, record, redo, undo } from "@/lib/history";
import { migrateProject } from "@/lib/migrate";
import { drawOverlays, newOverlay, overlayPose, wrapText } from "@/lib/overlay";
import { buildSegments, compilePrompt, previzKey } from "@/lib/render";
import { nightCourierProject } from "@/lib/sample-courier";
import { labShortProject } from "@/lib/samples";
import { unlockedIndex } from "@/lib/stages";
import { ProjectEnvelope, type Project } from "@/lib/types";
import { addVersion, VERSION_LIMIT, type Version } from "@/lib/versions";

/** A project as version 1 stored it: five stages, titles inside the render settings. */
function v1(phase: string, approved: Record<string, boolean>): Project {
  const p = structuredClone(labShortProject()) as unknown as Record<string, unknown>;
  delete p.overlays;
  const texts = [
    { id: "a", start: 1, end: 3, text: "Hello", position: "top", style: "label", color: "#7ab82b" },
    { id: "b", start: 60, end: 64, text: "PART 3\nNEXT WEEK", position: "center", style: "title", color: "#ffffff" },
  ];
  return { ...p, version: 1, phase, approved, render: { ...(p.render as object), texts } } as unknown as Project;
}

describe("project version 2", () => {
  it("maps the five old stages onto four", () => {
    const to = { script: "story", cast: "world", environment: "world", timeline: "direct", render: "video" };
    for (const [from, want] of Object.entries(to)) expect(migrateProject(v1(from, {})).phase).toBe(want);
  });

  it("keeps the same stages open, and World needs both of the stages it replaced", () => {
    expect(unlockedIndex(migrateProject(v1("cast", { script: true })))).toBe(1);
    expect(unlockedIndex(migrateProject(v1("environment", { script: true, cast: true })))).toBe(1);
    expect(unlockedIndex(migrateProject(v1("timeline", { script: true, cast: true, environment: true })))).toBe(2);
    expect(unlockedIndex(migrateProject(v1("render", { script: true, cast: true, environment: true, timeline: true })))).toBe(3);
  });

  it("turns text overlays into final clips on the 2D layer, once", () => {
    const p = migrateProject(v1("render", {}));
    expect(p.version).toBe(2);
    expect(p.render).not.toHaveProperty("texts");
    expect(p.overlays.map((o) => [o.start, o.end, o.role, (o.content as { text: string }).text, o.pin.offset])).toEqual([
      [1, 3, "final", "Hello", [0.06, 0.1]],
      [60, 64, "final", "PART 3\nNEXT WEEK", [0.5, 0.5]],
    ]);
    expect(migrateProject(structuredClone(p))).toEqual(p);
  });

  it("leaves the story, cast, sets and timeline of an old project as they were", () => {
    const before = v1("timeline", {});
    const after = migrateProject(structuredClone(before));
    for (const k of ["story", "outline", "script", "style", "characters", "environments", "timeline"] as const) expect(after[k]).toEqual(before[k]);
  });

  it("both samples are already current, and the server accepts both versions", () => {
    for (const p of [labShortProject(), nightCourierProject()]) {
      expect(migrateProject(structuredClone(p))).toEqual(p);
      expect(ProjectEnvelope.safeParse(p).success).toBe(true);
      expect(ProjectEnvelope.safeParse({ ...p, version: 1 }).success).toBe(true);
    }
  });
});

describe("undo and versions", () => {
  const base = labShortProject();
  const titled = (title: string, more: Partial<Project> = {}): Project => ({ ...base, title, ...more });

  it("goes back and forward one step at a time", () => {
    let h = record(emptyHistory(), titled("one"), 1000);
    h = record(h, titled("two"), 5000);
    const a = undo(h, titled("three"))!;
    expect(a.project.title).toBe("two");
    const b = undo(a.history, a.project)!;
    expect(b.project.title).toBe("one");
    expect(undo(b.history, b.project)).toBeNull();
    const c = redo(b.history, b.project)!;
    expect(c.project.title).toBe("two");
    expect(redo(c.history, c.project)!.project.title).toBe("three");
  });

  it("merges a burst of changes into one step, and a new edit drops the redo branch", () => {
    let h = record(emptyHistory(), titled("start"), 1000);
    for (let i = 1; i <= 20; i++) h = record(h, titled(`typing ${i}`), 1000 + i * (MERGE_MS / 2));
    expect(h.past.map((p) => p.title)).toEqual(["start"]);
    const back = undo(h, titled("typed"))!;
    expect(back.history.future).toHaveLength(1);
    const edited = record(back.history, back.project, 1000 + 21 * (MERGE_MS / 2));
    expect(edited.future).toEqual([]);
    expect(edited.past.at(-1)!.title).toBe("start");
  });

  it("keeps a bounded number of steps", () => {
    let h = emptyHistory();
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) h = record(h, titled(String(i)), i * 10_000);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0].title).toBe("10");
  });

  it("never undoes a paid render", () => {
    const segments = buildSegments(base, 10).map((s, i) => (i === 0 ? { ...s, videoUrl: "/media/paid.mp4" } : s));
    const h = record(emptyHistory(), titled("before"), 1000);
    const r = undo(h, titled("after", { render: { ...base.render, segments } }))!;
    expect(r.project.title).toBe("before");
    expect(r.project.render.segments[0].videoUrl).toBe("/media/paid.mp4");
  });

  it("undoing an approval takes the user back to a stage that is open", () => {
    const h = record(emptyHistory(), titled("p", { approved: { story: true }, phase: "world" }), 1000);
    const r = undo(h, titled("p", { approved: { story: true, world: true }, phase: "direct" }))!;
    expect(r.project.phase).toBe("world");
  });

  it("keeps the newest versions first", () => {
    let list: Version[] = [];
    for (let i = 0; i < VERSION_LIMIT + 3; i++) list = addVersion(list, { id: String(i), label: "", at: "", project: base });
    expect(list).toHaveLength(VERSION_LIMIT);
    expect(list[0].id).toBe(String(VERSION_LIMIT + 2));
  });
});

describe("the 2D layer", () => {
  const measure = (s: string) => s.length * 10;

  it("wraps at words, keeps typed line breaks and splits words that cannot fit", () => {
    expect(wrapText("one two three", 80, measure)).toEqual(["one two", "three"]);
    expect(wrapText("PART 3\nNEXT WEEK", 500, measure)).toEqual(["PART 3", "NEXT WEEK"]);
    expect(wrapText("abcdefghij", 40, measure)).toEqual(["abcd", "efgh", "ij"]);
  });

  it("only depends on time: off screen outside its clip, full in the middle, fading at the ends", () => {
    const c = { start: 2, end: 5, enter: "fade", exit: "fade" } as const;
    expect(overlayPose(c, 1.99)).toBeNull();
    expect(overlayPose(c, 5)).toBeNull();
    expect(overlayPose(c, 2)!.alpha).toBe(0);
    expect(overlayPose(c, 3.5)).toEqual({ alpha: 1, scale: 1, reveal: 1 });
    expect(overlayPose(c, 4.9)!.alpha).toBeLessThan(0.5);
    expect(overlayPose({ ...c, enter: "draw-on" }, 2.5)!.reveal).toBeCloseTo(0.5 / 1.4, 5);
    // A pop settles exactly on size.
    expect(overlayPose({ ...c, enter: "pop" }, 3.5)!.scale).toBeCloseTo(1, 6);
  });

  /** A stand-in canvas that records what is written on it. */
  function fake() {
    const drawn: { text: string; x: number; y: number }[] = [];
    let at = [0, 0];
    const nothing = () => {};
    const g = {
      save: nothing,
      restore: nothing,
      scale: nothing,
      beginPath: nothing,
      roundRect: nothing,
      fill: nothing,
      measureText: (s: string) => ({ width: s.length * 20 }),
      translate: (x: number, y: number) => void (at = [x, y]),
      fillText: (text: string, x: number, y: number) => void drawn.push({ text, x: at[0] + x, y: at[1] + y }),
    };
    return { g: g as unknown as CanvasRenderingContext2D, drawn };
  }

  it("draws every finished word inside the frame, and never a sketch", () => {
    const long = { ...newOverlay("title", 0, 5), enter: "none" as const, content: { type: "text" as const, style: "title" as const, color: "#fff", text: "A very long title that would run off both sides of a phone video" } };
    const { g, drawn } = fake();
    drawOverlays(g, [long, { ...long, id: "s", role: "sketch" }], 2, 720, 1280);
    expect(drawn.map((d) => d.text).join(" ")).toBe(long.content.text);
    for (const d of drawn) {
      expect(d.x).toBeGreaterThanOrEqual(0);
      expect(d.x + d.text.length * 20).toBeLessThanOrEqual(720);
    }
  });

  it("stays out of the prompt sent to the video model", () => {
    const p = labShortProject();
    const last = buildSegments(p, 10).at(-1)!;
    expect(p.overlays[0].start).toBeLessThan(last.end);
    expect(compilePrompt(p, last, "generic")).not.toContain("NEXT WEEK");
  });
});

describe("previz fingerprint", () => {
  it("changes when the animatic of that sequence changes, and only then", () => {
    const p = labShortProject();
    const segs = buildSegments(p, 10);
    const [first] = segs;
    const last = segs.at(-1)!;
    const before = [previzKey(p, first), previzKey(p, last)];
    p.title = "Renamed";
    p.overlays = [];
    p.characters[0].voice = "deeper";
    expect([previzKey(p, first), previzKey(p, last)]).toEqual(before);
    const clip = p.timeline.clips.find((c) => c.kind === "action" && c.start < first.end)!;
    if (clip.kind === "action") clip.pose = clip.pose === "sit" ? "stand" : "sit";
    expect(previzKey(p, first)).not.toBe(before[0]);
    expect(previzKey(p, last)).toBe(before[1]);
  });
});
