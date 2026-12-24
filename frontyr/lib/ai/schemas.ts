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

/* Director's breakdown: open wording in every field, never a list to pick from. */
const Words = (d: string) => z.string().describe(d);
export const BreakdownAI = z.object({
  beats: z.array(
    z.object({
      scriptBeat: z.string().describe("the id of the script beat it comes from"),
      environment: z.string().describe("the environment id"),
      purpose: Words("why the film needs this beat, and what the audience should feel or learn"),
      intent: Words("what the character wants right now"),
      emotion: z.string(),
      who: z.array(z.string()).describe("ids of the characters in the beat, the one the beat is about first"),
      action: Words("one action, present tense, physical and exact"),
      startPose: z.string(),
      endPose: z.string(),
      eyeline: Words("who or what they look at"),
      seconds: z.number().describe("1 to 12"),
      path: Words("where they travel, with distances and heights in metres, or 'Stays in place'"),
      speed: Words("timing and changes of speed"),
      weight: Words("anticipation, weight and follow-through"),
      staging: z.object({ world: Words("where in the place, relative to its landmarks"), screenStart: Words("where in the frame it starts: left, centre, right, upper, lower, off-screen"), screenEnd: z.string(), direction: Words("direction of travel across the frame") }),
      camera: z.object({ size: z.string(), angle: z.string(), height: z.string(), lens: Words("in mm"), move: z.string(), follows: z.string() }),
      cut: z.object({ reason: Words("why it cuts here, into this beat"), transition: z.string(), mustMatch: Words("what must match across the cut") }),
      surroundings: Words("contact with objects, light, effects"),
      sound: Words("sound effects, music cue or silence; not the spoken lines"),
      overlay: Words('what the app draws on top: the exact words to show in double quotes, then "title", "caption" or "label", then the name of the character it is pinned to if any, such as "Fulcrum" label pinned to Ada. Lessons need one for each key term, the first time it is said. Empty if none'),
      lines: z.array(z.object({ who: z.string(), text: z.string(), delivery: z.string() })).describe("the script's spoken lines in this beat, word for word"),
      assumed: z.array(z.string()).describe("names of the fields you had to guess because the script does not say, such as 'camera.lens' or 'surroundings'"),
    }),
  ),
});
export type BreakdownAI = z.infer<typeof BreakdownAI>;

/* World: text for every card */
export const WorldAI = z.object({
  style: CastAI.shape.style,
  characters: z.array(
    z.object({
      key: z.string(),
      appearance: Words("face, hair, build, skin, distinguishing features"),
      clothes: z.string(),
      height: z.number().describe("metres"),
      build: z.enum(["slim", "average", "stocky"]),
      personality: z.string(),
      moves: Words("how they move"),
      carries: Words("props they carry, or 'Nothing'"),
      voice: Words("how they sound, written as direction for a voice actor"),
      color: Words("hex: the one colour that marks them in the preview, usually their hair or hat"),
      prompt: Words("compact picture prompt with the same wording every time"),
    }),
  ),
  environments: z.array(
    z.object({
      key: z.string(),
      description: z.string(),
      layout: Words("where things stand and how far apart, in metres, seen from the main camera side"),
      landmarks: Words("2 to 5 things that make the place recognisable"),
      timeOfDay: z.string(),
      mood: z.string(),
      lighting: z.string(),
      prompt: Words("picture prompt for the empty place, no characters"),
    }),
  ),
});
export type WorldAI = z.infer<typeof WorldAI>;

/* Scene engine */
export const SceneCodeAI = z.object({ code: Words("the body of the scene function, plain JavaScript, no markdown"), notes: Words("one sentence on what changed or what could not be done") });
export const SceneReviewAI = z.object({
  passed: z.array(z.string()).describe("parts of the plan the frames and numbers show, a few words each"),
  missed: z.array(z.string()).describe("parts that are wrong or not visible, each with the time and what is seen instead"),
  fix: Words("what to change in the code, concretely; empty when nothing was missed"),
});
