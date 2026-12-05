import { describe, expect, it } from "vitest";
import { mapScript, mapTimeline, mapEnvironment } from "@/lib/ai/map";
import { ScriptAI, TimelineAI, EnvironmentAI } from "@/lib/ai/schemas";
import { offlineRefine } from "@/lib/ai/offline";
import { labShortProject } from "@/lib/samples";

const script = ScriptAI.parse({
  title: "Test",
  logline: "l",
  premise: "p",
  tone: "t",
  charactersOverview: "c",
  environmentsOverview: "e",
  characters: [
    { key: "ana", name: "Ana", role: "lead", description: "d" },
    { key: "bo", name: "Bo", role: "friend", description: "d" },
  ],
  environments: [{ key: "kitchen", name: "Kitchen", description: "a kitchen" }],
  outline: [{ sequence: "01", beat: "Hook", summary: "s" }],
  beats: [
    {
      sequence: "01",
      title: "Hook",
      summary: "s",
      scenes: [
        {
          environmentKey: "kitchen",
          blocks: [
            { kind: "action", start: 0, end: 3, text: "Ana walks to the fridge.", speakers: [], delivery: "" },
            { kind: "dialogue", start: 0.5, end: 2.5, text: "Hungry!", speakers: ["ana"], delivery: "grinning" },
            { kind: "action", start: 3, end: 6, text: "Bo points at the clock.", speakers: [], delivery: "" },
          ],
        },
      ],
    },
  ],
});

describe("AI mapping", () => {
  it("maps a script onto the project model with stable ids", () => {
    const m = mapScript(script);
    expect(m.characters.map((c) => c.id)).toEqual(["ana", "bo"]);
    expect(m.script[0].scenes[0].environmentId).toBe("kitchen");
    const d = m.script[0].scenes[0].blocks[1];
    expect(d.kind === "dialogue" && d.characterIds).toEqual(["ana"]);
  });

  it("merges an AI blocking pass and ignores unknown subjects", () => {
    const base = mapScript(script);
    const ai = TimelineAI.parse({
      beats: [
        {
          beatIndex: 0,
          marks: [{ subject: "ana", x: -1, z: 0, facing: 90 }, { subject: "ghost", x: 0, z: 0, facing: 0 }],
          actions: [{ subject: "ana", start: 0, end: 3, label: "Walk to fridge", motion: "walk", pose: "stand", sound: "Footsteps", pathNote: "to the fridge", motionNote: "brisk", path: [{ x: 1, z: -2 }], facing: null, spacing: "ease-out", holder: null }],
          shots: [
            { start: 0, end: 3, keys: [{ at: 0, on: ["ana", "bo"], look: null, angle: "front", height: "eye", size: "wide", side: null }, { at: 2, on: ["ana", "ghost"], look: null, angle: "side", height: "eye", size: "medium", side: "left" }], handheld: false },
            { start: 3, end: 6, keys: [{ at: 3, on: ["ana"], look: ["bo"], angle: "back", height: "eye", size: "medium", side: "left" }], handheld: true },
          ],
          look: null,
          sfx: [],
        },
      ],
    });
    const tl = mapTimeline(ai, base);
    expect(tl.beats[0].marks).toHaveProperty("ana");
    expect(tl.beats[0].marks).not.toHaveProperty("ghost");
    const shots = tl.clips.filter((c) => c.kind === "shot");
    expect(shots.map((s) => s.kind === "shot" && s.shotId)).toEqual(["S01", "S02"]);
    expect(tl.clips.some((c) => c.kind === "action" && c.label === "Walk to fridge" && c.path.length === 1 && c.timing?.eases?.[0] === "ease-out")).toBe(true);
    const [s1, s2] = shots.filter((s) => s.kind === "shot").map((s) => (s.kind === "shot" ? s : null)!);
    expect(s1.params.keys.map((k) => Math.round(k.at * 100) / 100)).toEqual([0, 0.67]);
    expect(s1.params.keys[1].on).toEqual(["ana"]); // unknown subjects dropped
    expect(s2.params.keys[0]).toMatchObject({ on: ["ana"], look: ["bo"], angle: "back", side: "left" });
    expect(s2.params.handheld).toBe(true);
    expect(tl.clips.filter((c) => c.kind === "dialogue")).toHaveLength(1);
  });

  it("clamps environment sizes and keeps existing object ids", () => {
    const env = labShortProject().environments[0];
    const ai = EnvironmentAI.parse({
      description: "d", mood: "m", lighting: "l", prompt: "p", width: 999, depth: 1, floorColor: "nope", skyColor: "#ffffff",
      objects: [{ id: env.objects[0].id, name: "Unit", shape: "box", x: 0, y: -3, z: 0, rotY: 0, sx: -2, sy: 1, sz: 1, color: "#123456", animated: false, description: "" }],
    });
    const out = mapEnvironment(ai, env);
    expect(out.size).toEqual([60, 3]);
    expect(out.floorColor).toBe(env.floorColor);
    expect(out.objects[0].id).toBe(env.objects[0].id);
    expect(out.objects[0].position[1]).toBe(0);
    expect(out.objects[0].scale[0]).toBe(2);
  });

  it("offline refine understands add / remove / recolour", () => {
    const env = labShortProject().environments[1];
    expect(offlineRefine(env, "add a red sofa").objects.length).toBe(env.objects.length + 1);
    expect(offlineRefine(env, "remove the laptop").objects.some((o) => o.name === "Laptop")).toBe(false);
    expect(offlineRefine(env, "make the counter blue").objects.find((o) => o.name === "Counter")?.color).toBe("#3b82f6");
  });
});
