import { describe, expect, it } from "vitest";
import { providerInput, VideoRequest } from "@/lib/video-input";
import { predictionState } from "@/lib/server/providers";
import { videoCost } from "@/lib/server/credits";
import { clipSeconds, videoOption, VIDEO_OPTIONS } from "@/lib/video-options";
import { compilePrompt, buildSegments } from "@/lib/render";
import { labShortProject } from "@/lib/samples";

const img = (n: number) => `/media/google_123/image/0000000${n}-0000-4000-8000-000000000000.png`;
const base = {
  projectId: "p1",
  segmentId: "s1",
  option: "h3-768",
  seconds: 10,
  aspect: "9:16",
  prompt: "A wide shot of the lab. @Image1 walks in.",
  referenceImageUrls: [img(1), img(2)],
  requestKey: "seg-1-h3-abcdef",
};

describe("video providers (MiniMax direct, Replicate)", () => {
  it("validates requests: uploaded media only, 4-15 s", () => {
    expect(VideoRequest.parse(base).seconds).toBe(10);
    expect(VideoRequest.parse({ ...base, seconds: 9.6 }).seconds).toBe(10);
    expect(VideoRequest.safeParse({ ...base, seconds: 30 }).success).toBe(false);
    expect(VideoRequest.safeParse({ ...base, referenceImageUrls: ["https://evil.example/a.png"] }).success).toBe(false);
    expect(VideoRequest.safeParse({ ...base, option: "sora" }).success).toBe(false);
    expect(clipSeconds(2)).toBe(4);
  });

  it("builds MiniMax reference-to-video content with the previz video", () => {
    const r = providerInput(VideoRequest.parse(base), ["https://s/1", "https://s/2"], ["https://s/v"]);
    expect(r.provider).toBe("minimax");
    expect(r.model).toBe("MiniMax-H3");
    const content = r.input.content as { type: string; role?: string; text?: string }[];
    expect(content[0]).toEqual({ type: "text", text: "A wide shot of the lab. reference image 1 walks in." });
    expect(content.filter((c) => c.role === "reference_image")).toHaveLength(2);
    expect(content.at(-1)?.role).toBe("reference_video");
    expect(r.input).toMatchObject({ duration: 10, resolution: "768P", ratio: "9:16" });
  });

  it("routes Seedance to Replicate with its own reference words", () => {
    const r = providerInput(VideoRequest.parse({ ...base, option: "seedance-fast-480" }), ["https://s/1"], []);
    expect(r).toMatchObject({ provider: "replicate", model: "bytedance/seedance-2.0-fast" });
    expect(r.input.prompt).toContain("[Image1]");
    expect(r.input.reference_videos).toBeUndefined();
  });

  it("refuses prompts longer than the model allows", () => {
    expect(() => providerInput(VideoRequest.parse({ ...base, option: "seedance-720", prompt: "x".repeat(4500) }), [], [])).toThrow(/4000 characters/);
  });

  it("maps Replicate prediction states and hides raw provider errors", () => {
    expect(predictionState({ id: "a", status: "processing" }).status).toBe("running");
    expect(predictionState({ id: "a", status: "succeeded", output: ["https://r/v.mp4"] })).toMatchObject({ status: "succeeded", url: "https://r/v.mp4" });
    expect(predictionState({ id: "a", status: "failed", error: "secret signed url https://x?sig=1" }).error).toBe("Replicate generation failed. Review the prediction in the provider dashboard.");
  });

  it("prices video per second and per option, and maps old project models", () => {
    expect(videoCost("h3-768", 10)).toBe(10 * VIDEO_OPTIONS["h3-768"].creditsPerSecond);
    expect(videoOption("seedance")).toBe("seedance-fast-480");
    expect(videoOption("minimax")).toBe("h3-768");
    expect(videoOption("kling-flash-720")).toBe("kling-flash-720");
  });

  it("writes MiniMax camera commands", () => {
    const p = labShortProject();
    const [first] = buildSegments(p, 10);
    expect(compilePrompt(p, first, "minimax")).toMatch(/\[Static shot\]/);
  });
});
