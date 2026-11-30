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

describe("WaveSpeed video (Seedance 2.0, Wan 3.0)", () => {
  it("sends Wan 3.0 the previz and pictures as references, naming them the WaveSpeed way", () => {
    const r = providerInput(VideoRequest.parse({ ...base, option: "wan3-480", prompt: "@Image1 waves at @Image2. Follow @Video1." }), ["https://s/1", "https://s/2"], ["https://s/v"]);
    expect(r).toMatchObject({ provider: "wavespeed", model: "alibaba/wan-3.0/reference-to-video" });
    expect(r.input).toMatchObject({ reference_images: ["https://s/1", "https://s/2"], reference_videos: ["https://s/v"], resolution: "480p", aspect_ratio: "9:16", duration: 10 });
    expect(String(r.input.prompt)).toBe("@Image 1 waves at @Image 2. Follow @Video 1.");
  });

  it("uses Seedance reference-to-video, and the start frame for Seedance Fast", () => {
    const r = providerInput(VideoRequest.parse({ ...base, option: "ws-seedance-720" }), ["https://s/1"], ["https://s/v"]);
    expect(r).toMatchObject({ provider: "wavespeed", model: "bytedance/seedance-2.0/reference-to-video" });
    expect(r.input).toMatchObject({ resolution: "720p", reference_videos: ["https://s/v"] });
    const f = providerInput(VideoRequest.parse({ ...base, option: "ws-seedance-fast-480", referenceImageUrls: [img(1)] }), ["https://s/frame"], []);
    expect(f.input).toMatchObject({ image: "https://s/frame", resolution: "480p" });
    expect(VIDEO_OPTIONS["ws-seedance-fast-480"].video).toBeUndefined();
  });

  it("prices Wan below MiniMax H3 per second", () => {
    expect(videoCost("wan3-480", 10)).toBeLessThan(videoCost("h3-768", 10));
  });

  it("maps WaveSpeed task states and hides raw provider errors", async () => {
    const { wavespeedState } = await import("@/lib/server/providers");
    expect(wavespeedState({ status: "created" }).status).toBe("queued");
    expect(wavespeedState({ status: "processing" }).status).toBe("running");
    expect(wavespeedState({ status: "completed", outputs: ["https://o/v.mp4"] })).toEqual({ status: "succeeded", url: "https://o/v.mp4" });
    expect(wavespeedState({ status: "failed", error: "secret https://x?sig=1" }).error).toBe("WaveSpeed generation failed. Review the task in the WaveSpeed dashboard.");
    expect(() => wavespeedState({ status: "weird" })).toThrow();
  });
});

describe("more WaveSpeed models and picture prices", () => {
  it("starts Wan 3.0 Frame from the previz first frame and uses Seedance 2.0 Mini for references", () => {
    const f = providerInput(VideoRequest.parse({ ...base, option: "wan3-480", mode: "frame", referenceImageUrls: [img(1)] }), ["https://s/frame"], []);
    expect(f).toMatchObject({ provider: "wavespeed", model: "alibaba/wan-3.0/image-to-video" });
    expect(f.input).toMatchObject({ image: "https://s/frame", resolution: "480p", duration: 10 });
    const m = providerInput(VideoRequest.parse({ ...base, option: "ws-seedance-mini-480" }), ["https://s/1"], ["https://s/v"]);
    expect(m).toMatchObject({ model: "bytedance/seedance-2.0-mini/reference-to-video" });
    expect(m.input).toMatchObject({ reference_videos: ["https://s/v"], resolution: "480p" });
  });

  it("orders the cheapest video options below MiniMax H3", () => {
    for (const id of ["h3-lite-480", "h3-nc-480", "wan3-480", "ws-seedance-mini-480", "ws-seedance-fast-480"] as const) expect(videoCost(id, 10)).toBeLessThan(videoCost("h3-768", 10));
  });
});

describe("MiniMax lower tiers and first-frame mode", () => {
  it("defaults to MiniMax H3 Lite at 480P", async () => {
    const { DEFAULT_VIDEO_OPTION } = await import("@/lib/video-options");
    expect(DEFAULT_VIDEO_OPTION).toBe("h3-lite-480");
    expect(videoOption(undefined)).toBe("h3-lite-480");
    expect(VIDEO_OPTIONS["h3-lite-480"]).toMatchObject({ provider: "minimax", model: "MiniMax-H3-Lite", resolution: "480P" });
    expect(VIDEO_OPTIONS["h3-nc-768"]).toMatchObject({ model: "MiniMax-H3-NC", resolution: "768P" });
  });

  it("prices exactly at 25 credits per dollar, rounding up once per clip", () => {
    // Lite 480P: $0.025/s out + $0.025/s block-out video = $0.05/s = 1.25 credits/s.
    expect(videoCost("h3-lite-480", 10)).toBe(13);
    expect(videoCost("h3-lite-480", 10, "frame")).toBe(7);
    expect(videoCost("h3-768", 10)).toBe(40);
    expect(videoCost("h3-768", 10, "frame")).toBe(20);
  });

  it("sends MiniMax only the first frame (no pictures, no video) in first-frame mode", () => {
    const r = providerInput(VideoRequest.parse({ ...base, option: "h3-lite-480", mode: "frame", referenceImageUrls: [img(1)], prompt: "@Image1 waves. Follow @Video1." }), ["https://s/frame"], []);
    expect(r).toMatchObject({ provider: "minimax", model: "MiniMax-H3-Lite" });
    const content = r.input.content as { type: string; role?: string; text?: string; image_url?: { url: string } }[];
    expect(content.filter((c) => c.type === "image_url")).toEqual([{ type: "image_url", image_url: { url: "https://s/frame" }, role: "first_frame" }]);
    expect(content.some((c) => c.type === "video_url")).toBe(false);
    expect(content[0].text).toBe("the first frame waves. Follow the motion described.");
    expect(() => providerInput(VideoRequest.parse({ ...base, option: "h3-lite-480", mode: "frame" }), ["https://s/1", "https://s/2"], [])).toThrow(/only the block-out/);
  });

  it("uses image-to-video models for WaveSpeed first frames, and refuses where none exists", () => {
    const s = providerInput(VideoRequest.parse({ ...base, option: "ws-seedance-480", mode: "frame", referenceImageUrls: [img(1)] }), ["https://s/frame"], []);
    expect(s).toMatchObject({ model: "bytedance/seedance-2.0/image-to-video" });
    expect(() => providerInput(VideoRequest.parse({ ...base, option: "ws-seedance-mini-480", mode: "frame", referenceImageUrls: [img(1)] }), ["https://s/frame"], [])).toThrow(/first-frame/);
  });
});
