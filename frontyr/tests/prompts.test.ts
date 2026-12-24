import { describe, expect, it } from "vitest";
import { buildSegments, collectSegment, compilePrompt, fitPrompt } from "@/lib/render";
import { cameraMoments, defaultKey, defaultParams } from "@/lib/camera";
import { providerInput, VideoRequest } from "@/lib/video-input";
import { VIDEO_MODELS, type Project, type VideoModel } from "@/lib/types";
import { SAMPLE_PROJECTS, story } from "./play";

/** Time as a prompt writes it. */
const sec = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const first = (t: string) => t.split(";")[0].replace(/[.\s]+$/, "");

describe("every action, time and position reaches every model", () => {
  const films: [string, () => Project][] = [["AI-built scenes", story], ...SAMPLE_PROJECTS.map((p): [string, () => Project] => [`${p.title} (block timeline)`, () => p])];
  const MODELS = VIDEO_MODELS.map((m) => m.id).filter((m) => m !== "runway") as VideoModel[];
  for (const [title, film] of films)
    it.each(MODELS)(`${title}: %s matches the timeline`, (m) => {
      const p = film();
      for (const seg of buildSegments(p, 10)) {
        const d = collectSegment(p, seg);
          for (const opts of [{ limit: 12_000 }, { words: true, limit: 12_000 }]) {
            const text = compilePrompt(p, seg, m, opts).replace(/\s+/g, " ");
            for (const s of d.shots) {
              for (const a of s.actions) {
                expect(text, `${m}: ${a.text}`).toContain(first(a.text).replace(/\s+/g, " "));
                if (m !== "generic") expect(text).toContain(`From ${sec(a.at)} to ${sec(a.end)} s: ${a.who}`);
              }
              for (const b of s.blocking) expect(text, `${m}: blocking`).toContain(b.replace(/\s+/g, " "));
            }
            if (opts.words) expect(text).not.toMatch(/@Video1/);
          }
      }
    });
  it("fits the pasted limits without cutting a word", () => {
    const p = story();
    for (const seg of buildSegments(p, 10))
      for (const [m, max] of [["kling", 2500], ["runway", 1000], ["seedance", 4000], ["minimax", 7000]] as const) {
        const text = compilePrompt(p, seg, m);
        expect(text.length).toBeLessThanOrEqual(max);
        for (const line of text.split("\n")) expect(line, m).toMatch(/[.!?"”:\])|]$/);
        if (m !== "runway") for (const s of collectSegment(p, seg).shots) for (const a of s.actions) expect(text).toContain(first(a.text));
      }
  });
  it("drops the least important sentences first, whole", () => {
    const r = fitPrompt([{ text: "Keep this.", rank: 0 }, { text: "One. Two. Three.", rank: 3 }, { text: "Cast is here.", rank: 1 }], 32);
    expect(r).toEqual({ text: "Keep this.\nOne.\nCast is here.", left: ["Two.", "Three."] });
  });
  it("puts each MiniMax camera command beside its moment in a one-take", () => {
    const keys = [defaultKey(["a"], { size: "medium" }), defaultKey(["a"], { size: "close" }), defaultKey(["a"], { size: "wide" })].map((k, i) => ({ ...k, id: `k${i}`, at: i / 2 }));
    const m = cameraMoments({ start: 0, end: 8, params: { ...defaultParams(["a"], { size: "medium" }), keys } } as never, 0, 8, false);
    expect(m.map((x) => [x.at, x.end, x.tag])).toEqual([[0, 4, "[Push in]"], [4, 8, "[Pull out]"]]);
  });
});

describe("words-only video", () => {
  const u = "/media/u1/image/12345678-1234-1234-1234-123456789012.png";
  const v = "/media/u1/video/12345678-1234-1234-1234-123456789012.mp4";
  const req = (o: object) => VideoRequest.parse({ projectId: "p", segmentId: "s", option: "h3-lite-480", seconds: 6, aspect: "9:16", prompt: "A long enough prompt", referenceImageUrls: [], requestKey: "abcdefgh", mode: "words", ...o });
  it("sends no video, even if one is given", () => {
    expect(JSON.stringify(providerInput(req({ previzUrl: v }), [], [v]).input)).not.toContain("video_url");
    expect(providerInput(req({ option: "wan3-480", referenceImageUrls: [u] }), [u], [v]).input.reference_videos).toBeUndefined();
  });
  it("says so when a model needs a picture, or needs the block-out", () => {
    expect(() => providerInput(req({ option: "wan3-480" }), [], [])).toThrow(/picture/);
    expect(() => providerInput(req({ option: "omni-flash-720" }), [], [])).toThrow(/words-only/);
  });
  it("accepts a Wan request once its real references are passed (an empty check refused all of them)", () => {
    const wan = req({ option: "wan3-480", mode: "reference", referenceImageUrls: [u], previzUrl: v });
    expect(() => providerInput(wan, [], [])).toThrow();
    expect(() => providerInput(wan, wan.referenceImageUrls, [v])).not.toThrow();
  });
});
