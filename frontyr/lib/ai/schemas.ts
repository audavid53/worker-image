// Strict JSON schemas for every AI step. Structured Outputs need every field present, so
// "optional" values are nullable instead. Each schema maps 1:1 onto part of the Project.
import { z } from "zod";
import { ACTION_MOTIONS, BLOCKOUT_KINDS, CAMERA_ANGLES, CAMERA_HEIGHTS, HOLD_PLACES, POSES, PRIMITIVES, SHOT_SIZES } from "@/lib/types";

/** Spacing presets (lib/keys EASES) the director picks per move. */
export const SPACINGS = ["smooth", "linear", "ease-in", "ease-out", "snap", "build", "overshoot", "anticipate"] as const;

export const TTS_VOICES = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"] as const;

/* Phase 1 — script */
export const ScriptBlockAI = z.object({
  kind: z.enum(["action", "dialogue"]),
  start: z.number().describe("seconds from the start of the film"),
  end: z.number(),
  text: z.string().describe("action: present-tense, visual, one shot's worth; dialogue: the spoken line only"),
  speakers: z.array(z.string()).describe("character keys speaking this line; empty for action"),
  delivery: z.string().describe("dialogue only: the physical action/acting while saying it (parenthetical), e.g. 'leaning in, whispering'; empty otherwise"),
});

export const ScriptAI = z.object({
  title: z.string(),
  logline: z.string(),
  premise: z.string(),
  tone: z.string(),
  charactersOverview: z.string(),
  environmentsOverview: z.string(),
  characters: z.array(z.object({ key: z.string().describe("lowercase slug, unique"), name: z.string(), role: z.string(), description: z.string() })),
  environments: z.array(z.object({ key: z.string(), name: z.string(), description: z.string() })),
  outline: z.array(z.object({ sequence: z.string(), beat: z.string(), summary: z.string() })),
  beats: z.array(
    z.object({
      sequence: z.string().describe("e.g. '01 The Intervention'"),
      title: z.string().describe("story beat name, e.g. Hook, Escalation, Payoff"),
      summary: z.string(),
      scenes: z.array(z.object({ environmentKey: z.string(), blocks: z.array(ScriptBlockAI) })),
    }),
  ),
});
export type ScriptAI = z.infer<typeof ScriptAI>;

/* Phase 2 — style & cast */
export const BlockoutAI = z.object({
  kind: z.enum(BLOCKOUT_KINDS),
  height: z.number().describe("metres, 0.3–3"),
  build: z.enum(["slim", "average", "stocky"]),
  head: z.enum(["sphere", "box", "capsule"]),
  body: z.enum(["box", "capsule", "cylinder"]),
  color: z.string().describe("hex main colour"),
  accent: z.string().describe("hex accent colour"),
  eyes: z.number().int(),
});

export const CastAI = z.object({
  style: z.object({
    name: z.string(),
    look: z.string(),
    palette: z.array(z.string()).describe("4–6 hex colours"),
    lighting: z.string(),
    lens: z.string(),
    references: z.string(),
    prompt: z.string().describe("one dense style sentence reused at the top of every video prompt"),
  }),
  characters: z.array(
    z.object({
      key: z.string(),
      appearance: z.string(),
      personality: z.string(),
      want: z.string(),
      need: z.string(),
      flaw: z.string(),
      arc: z.string(),
      voice: z.string().describe("how they sound; used as TTS acting direction"),
      ttsVoice: z.enum(TTS_VOICES),
      prompt: z.string().describe("compact visual description for image/video models; consistent wording"),
      blockout: BlockoutAI,
    }),
  ),
});
export type CastAI = z.infer<typeof CastAI>;

/* Phase 3 — environments */
export const ObjectAI = z.object({
  id: z.string().nullable().describe("existing object id to keep/modify, or null for a new object"),
  name: z.string(),
  shape: z.enum(PRIMITIVES),
  x: z.number(),
  y: z.number().describe("centre height; an object resting on the floor has y = sy/2"),
  z: z.number(),
  rotY: z.number().describe("degrees"),
  sx: z.number(),
  sy: z.number(),
  sz: z.number(),
  color: z.string(),
  animated: z.boolean().describe("true only for props that move during the story"),
  description: z.string(),
});

export const EnvironmentAI = z.object({
  description: z.string(),
  mood: z.string(),
  lighting: z.string(),
  prompt: z.string().describe("image prompt for a concept frame of this set, no characters"),
  width: z.number(),
  depth: z.number(),
  floorColor: z.string(),
  skyColor: z.string(),
  objects: z.array(ObjectAI),
});
export type EnvironmentAI = z.infer<typeof EnvironmentAI>;

export const VisionAI = z.object({
  score: z.number().describe("0–10 how well the block-out matches the reference"),
  notes: z.string(),
  objects: z.array(ObjectAI).describe("the full corrected object list"),
});

/* Phase 4 — timeline */
export const TimelineBeatAI = z.object({
  beatIndex: z.number().int(),
  marks: z.array(z.object({ subject: z.string(), x: z.number(), z: z.number(), facing: z.number() })),
  actions: z.array(
    z.object({
      subject: z.string(),
      start: z.number(),
      end: z.number(),
      label: z.string().describe("2–5 words, verb first"),
      motion: z.enum(ACTION_MOTIONS),
      pose: z.enum(POSES),
      sound: z.string().describe("sound the action itself makes, or —"),
      pathNote: z.string(),
      motionNote: z.string(),
      path: z.array(z.object({ x: z.number(), z: z.number() })).describe("world XZ points travelled during the action; empty if stationary"),
      facing: z.number().nullable(),
      spacing: z.enum(SPACINGS).nullable().describe("how the move is paced along its path (null when stationary): overshoot for fast arrivals, ease-out to land on a mark, snap for a dart, linear for carts and robots"),
      holder: z
        .object({ subject: z.string(), at: z.enum(HOLD_PLACES) })
        .nullable()
        .describe("who holds or carries it during this action: a prop in a hand or on top, a character in a vehicle's seat, a board under a rider's feet (it rides with them and stays where it is let go)"),
    }),
  ),
  shots: z.array(
    z.object({
      start: z.number(),
      end: z.number(),
      keys: z
        .array(
          z.object({
            at: z.number().describe("seconds from the start of the shot when the camera reaches this framing"),
            on: z.array(z.string()).describe("the subject (or group) the camera rides with and frames"),
            look: z.array(z.string()).nullable().describe("aim at these instead: over-the-shoulder (angle back on the listener, look at the speaker) or a reaction"),
            angle: z.enum(CAMERA_ANGLES),
            height: z.enum(CAMERA_HEIGHTS),
            size: z.enum(SHOT_SIZES),
            side: z.enum(["left", "right"]).nullable().describe("the subject's left or right; null keeps the side the camera is on"),
          }),
        )
        .describe("one key for a fixed framing; several for a one-take that follows, leads, orbits, pushes or cranes"),
      handheld: z.boolean(),
    }),
  ),
  look: z.object({ lighting: z.string(), grade: z.string() }).nullable().describe("only when the lighting or look of this beat differs from its set (night, a glow, a wardrobe change)"),
  sfx: z.array(z.object({ start: z.number(), end: z.number(), text: z.string() })),
});
export const TimelineAI = z.object({ beats: z.array(TimelineBeatAI) });
export type TimelineAI = z.infer<typeof TimelineAI>;

export const PathAI = z.object({
  path: z.array(z.object({ x: z.number(), z: z.number() })),
  facing: z.number().nullable(),
  reasoning: z.string(),
});
