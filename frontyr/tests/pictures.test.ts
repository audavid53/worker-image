import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSegments, collectSegment, compilePrompt, segmentReferences } from "@/lib/render";
import { openingKey, openingReady } from "@/lib/pictures";
import { setView, SHEET, sheetPicture } from "@/lib/world";
import { story } from "./play";

afterEach(() => (vi.unstubAllGlobals(), vi.unstubAllEnvs()));

const withSheets = () => {
  const p = story();
  for (const c of p.characters) {
    c.imageUrl = `/media/u/img/${c.id}-front.png`;
    setView(c, SHEET, "Front", `/media/u/img/${c.id}-sheet.png`, "generated");
  }
  return p;
};

describe("character sheets", () => {
  it("are the picture each video model is given, and the prompt says how to read them", () => {
    const p = withSheets();
    const seg = buildSegments(p, 10)[0];
    const refs = segmentReferences(p, seg).filter((r) => r.kind === "character");
    expect(refs.length).toBeGreaterThan(0);
    for (const r of refs) expect(r).toMatchObject({ sheet: true, url: expect.stringContaining("-sheet") });
    for (const words of [true, false]) expect(compilePrompt(p, seg, "minimax", { words, limit: 12_000 })).toMatch(/@Image1 is .+'s character sheet \(one person in three views/);
  });
  it("are left out once the person is redrawn", () => {
    const p = withSheets();
    const c = p.characters[0];
    c.imageUrl = "/media/u/img/new.png";
    expect(sheetPicture(c)).toBeUndefined();
  });
});

it("a drawn opening frame is used until the block-out or a picture changes, and the prompt stops describing blocks", () => {
  const p = withSheets();
  const seg = { ...buildSegments(p, 10)[0], frameUrl: "/media/u/f1.jpg" };
  const drawn = { ...seg, openingUrl: "/media/u/o.png", openingKey: openingKey(p, seg) };
  expect(openingReady(p, drawn)).toBe(true);
  expect(openingReady(p, { ...drawn, frameUrl: "/media/u/f2.jpg" })).toBe(false);
  const text = compilePrompt(p, seg, "minimax", { frame: true, drawn: true });
  expect(text).toMatch(/already finished/);
  expect(text).not.toMatch(/block-out/i);
  expect(compilePrompt(p, seg, "minimax", { frame: true })).toMatch(/block-out/i);
});

it("a planned moving camera is never called static", () => {
  const p = story();
  const b = p.directed![0];
  Object.assign(b, { scene: undefined, measured: undefined, seen: undefined });
  const seg = buildSegments(p, 10)[0];
  const tag = (move: string) => ((b.camera.move = move), collectSegment(p, seg).shots[0].tags);
  expect(tag("smooth moving chase forward, counter-clockwise orbit with a crane rise")).toBe("");
  expect(tag("Locked off; no pan, tilt, zoom, or shake")).toBe("[Static shot]");
  expect(tag("No camera movement")).toBe("[Static shot]");
  expect(tag("starts static, then pushes in")).toBe("");
});

it("asks Google for the picture with the references first, and reads the final image", async () => {
  vi.stubEnv("GEMININ_API_KEY", "k");
  vi.resetModules();
  const png = Buffer.from([0x89, 0x50, 1, 2]).toString("base64");
  const net = vi.fn(async () => Response.json({ candidates: [{ content: { parts: [{ thought: true, inlineData: { data: "AAAA" } }, { inlineData: { mimeType: "image/png", data: png } }] } }] }));
  vi.stubGlobal("fetch", net);
  const { geminiImage, imageModels } = await import("@/lib/server/images");
  expect(imageModels()["nano-banana"]).toBe(true);
  const r = await geminiImage("draw", "tall", [`data:image/png;base64,${png}`], "u");
  expect([r.mime, r.bytes[1]]).toEqual(["image/png", 0x50]);
  const [url, init] = net.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).not.toContain("k=");
  const body = JSON.parse(init.body as string);
  expect(body.contents[0].parts.map((x: object) => Object.keys(x)[0])).toEqual(["inlineData", "text"]);
  expect(body.generationConfig.imageConfig.aspectRatio).toBe("9:16");
  net.mockImplementation(async () => Response.json({ candidates: [{ finishReason: "SAFETY" }] }));
  await expect(geminiImage("draw", "tall", [], "u")).rejects.toThrow(/no picture \(SAFETY\)/);
});

it("a camera that skips in an unbroken shot is still told as one shot", () => {
  const p = story();
  const b = p.directed![0];
  const cam = (start: number, end: number, move: string) => ({ id: `m-cam-${start}`, track: "camera" as const, label: move, start, end, data: { move, lens: 24 }, matchesPlan: true });
  b.measured = [...(b.measured ?? []).filter((c) => c.track !== "camera"), cam(0, 1, "orbit"), cam(1, b.seconds, "track")];
  const mine = (move: string) => ((b.camera.move = move), collectSegment(p, buildSegments(p, 10)[0]).shots.filter((s) => /^B1[a-z]?$/.test(s.id)));
  const one = mine("orbits to her front with no cuts, then tracks back");
  expect(one).toHaveLength(1);
  expect(one[0].camera).toMatch(/One unbroken shot/);
  expect(one[0].moments.map((m) => m.tag)).toEqual(["[Truck left,Pan right]", "[Tracking shot]"]);
  expect(mine("orbits, then cuts to a tracking shot")).toHaveLength(2);
});
