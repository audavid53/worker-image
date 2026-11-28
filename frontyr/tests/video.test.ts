import { describe, expect, it } from "vitest";
import { __test } from "@/lib/server/video";
import { videoCost } from "@/lib/server/credits";
import { compilePrompt, buildSegments } from "@/lib/render";
import { labShortProject } from "@/lib/samples";

describe("video aggregator adapter", () => {
  it("normalises the many status shapes aggregators return", () => {
    expect(__test.parseStatus({ status: "IN_PROGRESS" }).status).toBe("running");
    expect(__test.parseStatus({ status: "queued" }).status).toBe("queued");
    expect(__test.parseStatus({ status: "completed", output: { video_url: "https://cdn.x/v.mp4" } })).toEqual({ status: "succeeded", videoUrl: "https://cdn.x/v.mp4", error: undefined });
    expect(__test.parseStatus({ state: "succeeded", data: { outputs: ["https://cdn.x/a.mp4"] } }).videoUrl).toBe("https://cdn.x/a.mp4");
    expect(__test.parseStatus({ status: "failed", error: "nsfw" })).toMatchObject({ status: "failed", error: "nsfw" });
    // "done" without a URL yet is still running
    expect(__test.parseStatus({ status: "done" }).status).toBe("running");
    expect(__test.parseJob({ request_id: "abc" })).toBe("abc");
    expect(() => __test.parseJob({})).toThrow();
  });

  it("prices video per second and per model", () => {
    expect(videoCost("seedance", 10)).toBe(40);
    expect(videoCost("minimax", 15)).toBe(75);
  });

  it("writes MiniMax camera commands", () => {
    const p = labShortProject();
    const [first] = buildSegments(p, 10);
    expect(compilePrompt(p, first, "minimax")).toMatch(/\[Static shot\]/);
  });
});
