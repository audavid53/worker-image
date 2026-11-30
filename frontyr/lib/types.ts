// Frontyr project model. One project = one JSON document, so it can be stored as a single
// row (jsonb) and synced cheaply. Every stage reads from and writes to this shape.
import { z } from "zod";

export const VIDEO_TYPES = [
  { id: "story", label: "Story", blurb: "Characters, scenes, a beginning-middle-end.", available: true },
  { id: "skit", label: "Skit", blurb: "Short comedic beats with a punchline.", available: true },
  { id: "educational", label: "Educational", blurb: "Explain a concept with visuals.", available: false },
  { id: "motion", label: "Motion graphics", blurb: "Type, shapes and kinetic layouts.", available: false },
] as const;
export type VideoType = (typeof VIDEO_TYPES)[number]["id"];

export const ASPECTS = [
  { id: "9:16", label: "9:16", hint: "Reels · TikTok · Shorts", w: 9, h: 16 },
  { id: "16:9", label: "16:9", hint: "YouTube · TV", w: 16, h: 9 },
  { id: "1:1", label: "1:1", hint: "Feed", w: 1, h: 1 },
  { id: "4:5", label: "4:5", hint: "Portrait feed", w: 4, h: 5 },
  { id: "2.39:1", label: "2.39:1", hint: "Cinemascope", w: 2.39, h: 1 },
] as const;
export type Aspect = (typeof ASPECTS)[number]["id"];

export const PHASES = [
  { id: "script", label: "Script", short: "Script" },
  { id: "cast", label: "Style & Cast", short: "Cast" },
  { id: "environment", label: "Sets", short: "Sets" },
  { id: "timeline", label: "Timeline", short: "Direct" },
  { id: "render", label: "Render", short: "Render" },
] as const;
export type PhaseId = (typeof PHASES)[number]["id"];

export type Vec3 = [number, number, number];

/* ───────────────────────── Script ───────────────────────── */

export interface StoryBible {
  logline: string;
  premise: string;
  tone: string;
  /** Short overview paragraph per section, as in the reference "Story Setup". */
  charactersOverview: string;
  environmentsOverview: string;
}

export interface OutlineRow {
  id: string;
  sequence: string; // "01 The Intervention"
  beat: string; // "Hook"
  summary: string;
}

export type ScriptBlock =
  | {
      id: string;
      kind: "action";
      start: number; // seconds from film start
      end: number;
      text: string;
    }
  | {
      id: string;
      kind: "dialogue";
      characterIds: string[]; // speaking together when >1
      delivery: string; // parenthetical: how it is acted
      text: string;
      start: number;
      end: number;
    }
  | {
      id: string;
      kind: "sound";
      text: string;
      start: number;
      end: number;
    };

export interface ScriptScene {
  id: string;
  environmentId: string;
  continued?: boolean;
  blocks: ScriptBlock[];
}

export interface ScriptBeat {
  id: string;
  sequence: string;
  title: string; // beat name e.g. "Hook"
  summary: string;
  color: string;
  scenes: ScriptScene[];
}

/* ───────────────────────── Style & cast ───────────────────────── */

export interface StyleCard {
  name: string;
  look: string; // one-paragraph visual description
  palette: string[]; // hex
  lighting: string;
  lens: string;
  references: string;
  prompt: string; // compiled style prompt used in every render prompt
  imageUrl?: string;
  /** An image the user attached as reference (used by vision checks and image-to-image). */
  refUrl?: string;
}

export const BLOCKOUT_KINDS = ["humanoid", "robot", "creature", "prop"] as const;
export type BlockoutKind = (typeof BLOCKOUT_KINDS)[number];

export interface Blockout {
  kind: BlockoutKind;
  height: number; // metres
  build: "slim" | "average" | "stocky";
  head: "sphere" | "box" | "capsule";
  body: "box" | "capsule" | "cylinder";
  color: string;
  accent: string;
  eyes: number;
  /** Humanoids use a rigged base body from the library ("none" keeps the primitive block-out). */
  rig?: RigBody;
}

/** Rigged base bodies (public/characters/base-*.glb), shared with Aesyr Studio. */
export const RIG_BODIES = [
  { id: "regular", label: "Regular" },
  { id: "female", label: "Female" },
  { id: "strong", label: "Strong" },
  { id: "big", label: "Big" },
  { id: "none", label: "Block-out" },
] as const;
export type RigBody = (typeof RIG_BODIES)[number]["id"];

/** A generated 3D model (Tripo) replacing the block-out. */
export interface Model3D {
  url: string;
  source: "tripo" | "upload";
  rigged?: boolean;
  /** The pending job (model or rig) while it runs; cleared when it finishes. */
  taskId?: string;
  /** True while taskId is a rig job (the current url stays in use until it finishes). */
  rigging?: boolean;
  /** The finished Tripo model job, which rigging starts from. */
  jobId?: string;
}

export interface Character {
  id: string;
  name: string;
  color: string; // UI colour for script + tracks
  role: string;
  description: string;
  appearance: string;
  personality: string;
  want: string;
  need: string;
  flaw: string;
  arc: string;
  voice: string; // how they sound, used by TTS instructions
  ttsVoice?: string;
  /** ElevenLabs voice id (lib/voices.ts) used for this character's lines. */
  elevenVoice?: string;
  prompt: string; // compiled appearance prompt for image/video models
  imageUrl?: string;
  refUrl?: string;
  blockout: Blockout;
  model?: Model3D;
}

/* ───────────────────────── Environments ───────────────────────── */

export const PRIMITIVES = ["box", "cylinder", "sphere", "cone", "capsule", "plane", "torus"] as const;
export type Primitive = (typeof PRIMITIVES)[number];

export interface SceneObject {
  id: string;
  name: string;
  shape: Primitive;
  position: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3; // size in metres
  color: string;
  /** Animated props get their own timeline lane. */
  animated?: boolean;
  description?: string;
  model?: Model3D;
}

export interface Environment {
  id: string;
  name: string;
  description: string;
  mood: string;
  lighting: string;
  prompt: string;
  imageUrl?: string;
  refUrl?: string;
  size: [number, number]; // width (x) × depth (z) in metres
  floorColor: string;
  skyColor: string;
  objects: SceneObject[];
  approved?: boolean;
  visionNotes?: string;
  /** Where the camera stood for the set picture (imageUrl/refUrl), so the 3D set can be matched to it. */
  plate?: PlateCamera;
  /** More pictures of the same set from other cameras (reverse angles). The nearest one is sent. */
  views?: SetView[];
}

export interface PlateCamera {
  position: Vec3;
  target: Vec3;
  lens: number; // mm
}
export interface SetView {
  id: string;
  name: string;
  url: string;
  plate: PlateCamera;
}

/* ───────────────────────── Timeline ───────────────────────── */

export type TrackGroup = "character" | "object" | "audio" | "camera" | "scene";

export interface Track {
  id: string;
  group: TrackGroup;
  label: string;
  refId?: string; // characterId / objectId
  audioKind?: "voice" | "sfx" | "ambience" | "music";
  color: string;
}

export const ACTION_MOTIONS = [
  "idle",
  "walk",
  "run",
  "plant",
  "push",
  "talk",
  "gesture",
  "point",
  "gather",
  "stop",
  "wag",
  "shrug",
  "protest",
  "startle",
  "reach",
  "take",
  "place",
  "catch",
  "aim",
  "swing",
  "type",
  "tinker",
  "turn",
  "sit",
  "jump",
  "spring",
  "flail",
  "fall",
  "lie",
  "celebrate",
  "slump",
] as const;
export type ActionMotion = (typeof ACTION_MOTIONS)[number];

export const POSES = [
  "stand",
  "arms-out",
  "hands-on-hips",
  "hand-on-hip",
  "crossed-arms",
  "point",
  "stop-hand",
  "hands-up",
  "hand-to-head",
  "reach",
  "aim",
  "ready",
  "sit",
  "sit-reach",
  "crouch",
  "lie",
  "slump",
] as const;
export type Pose = (typeof POSES)[number];

export interface PathPoint {
  x: number;
  z: number;
  /** Height above the floor. Subject paths: where the feet are (missing = same as the point before). Free camera: lens height. */
  y?: number;
}

/**
 * Keys split a clip's time into sections. `keys` are sorted fractions (0..1) of the clip;
 * each array of section values has keys.length + 1 entries.
 */
export interface MotionSection {
  motion: ActionMotion;
  pose: Pose;
}
export interface SpeedTiming {
  keys: number[];
  /** Relative pace per section: 0 holds, 1 is even, 2 covers twice the distance. */
  speeds: number[];
  /** Spacing preset per section (EASES in lib/keys): ease in & out, ease in, snap, overshoot… */
  eases?: string[];
}

export interface ClipBase {
  id: string;
  trackId: string;
  start: number;
  end: number;
  label: string;
  cue?: string; // shared cue id, e.g. A1-02
}

export interface ActionClip extends ClipBase {
  kind: "action";
  subjectId: string; // character or object id
  motion: ActionMotion;
  pose: Pose;
  sound: string;
  pathNote: string;
  motionNote: string;
  path: PathPoint[]; // world XZ, travelled over the clip duration
  /** End facing in degrees (0 = towards +z / camera default). */
  facing?: number;
  /** A mocap/keyframed clip to replace the procedural motion later (GLB/FBX URL). */
  clipUrl?: string;
  /** Action timeline: keys divide the clip, each section plays its own motion and pose. */
  motionKeys?: number[];
  sections?: MotionSection[];
  /** Path timeline: keys divide the path, each section has its own speed. */
  timing?: SpeedTiming;
  /** A UniMate / Blender motion job animating this clip. */
  motionJob?: { id: string; status: "queued" | "running" | "succeeded" | "failed"; error?: string };
  /** Objects only: who holds or carries it during this clip. Its own path is ignored while held. */
  holder?: Holder;
}

/** Where a held object rides on its holder. */
export const HOLD_PLACES = ["right-hand", "left-hand", "both-hands", "on-top"] as const;
export type HoldPlace = (typeof HOLD_PLACES)[number];
export interface Holder {
  id: string; // character or object
  at: HoldPlace;
}

/**
 * A look override for a beat or a shot: lighting, colour and style changes on top of the global
 * style frame and the set's own lighting. The prompt uses shot > beat > set.
 */
export interface Look {
  lighting?: string;
  /** Colour, grade or style change ("cooler, desaturated", "neon reflections"). */
  grade?: string;
  /** A reference picture for this look (sent with the set and cast pictures). */
  refUrl?: string;
}

export interface DialogueClip extends ClipBase {
  kind: "dialogue";
  characterId: string;
  text: string;
  delivery: string;
  audio?: { source: "tts" | "upload" | "browser"; url?: string };
}

export interface SoundClip extends ClipBase {
  kind: "sfx" | "ambience" | "music";
  text: string;
  audio?: { source: "tts" | "upload" | "browser"; url?: string };
}

export interface SceneClip extends ClipBase {
  kind: "scene";
  environmentId: string;
}

/* Camera system ------------------------------------------------------- */

export const CAMERA_IDS = ["C1", "C2", "C3", "C4", "C5", "C6"] as const;
export type CameraId = (typeof CAMERA_IDS)[number];

export const SHOT_SIZES = ["extreme-wide", "wide", "full", "medium", "medium-close", "close", "extreme-close"] as const;
export type ShotSize = (typeof SHOT_SIZES)[number];

export const ANGLES = ["front", "three-quarter-left", "left", "back-left", "back", "back-right", "right", "three-quarter-right"] as const;
export type CameraAngle = (typeof ANGLES)[number];

export const HEIGHTS = ["ground", "low", "eye", "high", "overhead"] as const;
export type CameraHeight = (typeof HEIGHTS)[number];

export const FRAMES = ["left", "center", "right"] as const;
export type Frame = (typeof FRAMES)[number];

export const MOTIONS = [
  "static",
  "dolly-in",
  "dolly-out",
  "truck-left",
  "truck-right",
  "pan-left",
  "pan-right",
  "tilt-up",
  "tilt-down",
  "crane-up",
  "crane-down",
  "arc-left",
  "arc-right",
  "dolly-zoom",
  "handheld",
] as const;
export type CameraMotion = (typeof MOTIONS)[number];

export const FOCUS_PARTS = ["full", "upper", "face", "hands", "feet"] as const;
export type FocusPart = (typeof FOCUS_PARTS)[number];

export interface Focus {
  subjectIds: string[]; // one subject, or a group
  part: FocusPart;
}

export interface CameraParams {
  camera: CameraId;
  focus: Focus;
  size: ShotSize;
  angle: CameraAngle;
  height: CameraHeight;
  frame: Frame;
  motion: CameraMotion;
  motionAmount: number; // 0..1
  /** Motion adds a second focus: the camera re-frames from `focus` to `endFocus` over the shot. */
  endFocus?: Focus;
  /** C4: whose eyes we look through. C5: whose shoulder is in the foreground. */
  anchorId?: string;
  shoulder?: "left" | "right";
  lens?: number; // mm (35mm full-frame equivalent)
  /** C6 free camera: its own path (x, y, z control points), travelled over the shot. */
  path?: PathPoint[];
  /** Spacing of the move: C6 along its path; other cameras along their dolly, truck, arc... */
  timing?: SpeedTiming;
  /** C6: focus keys; focusSections has focusKeys.length + 1 entries, blended at each key. */
  focusKeys?: number[];
  focusSections?: Focus[];
}

export interface ShotClip extends ClipBase {
  kind: "shot";
  shotId: string; // S01…
  params: CameraParams;
  /** Lighting / style change for this shot only. */
  look?: Look;
}

export type Clip = ActionClip | DialogueClip | SoundClip | SceneClip | ShotClip;

export interface Mark {
  x: number;
  z: number;
  /** Height of the subject's base above the floor (standing on a box, a hovering prop). */
  y?: number;
  facing: number; // degrees
}

export interface Beat {
  id: string;
  title: string;
  sequence: string;
  start: number;
  end: number;
  color: string;
  environmentId: string;
  /** Where each subject stands when the beat opens. */
  marks: Record<string, Mark>;
  /** Lighting / style change for this beat (over the set's own lighting). */
  look?: Look;
}

export interface Timeline {
  duration: number;
  beats: Beat[];
  tracks: Track[];
  clips: Clip[];
}

/* ───────────────────────── Render ───────────────────────── */

/** Prompt styles (how the compiled prompt is phrased). */
export const VIDEO_MODELS = [
  { id: "generic", label: "Any model" },
  { id: "seedance", label: "Seedance" },
  { id: "minimax", label: "MiniMax" },
  { id: "sora", label: "Sora" },
  { id: "veo", label: "Veo" },
  { id: "kling", label: "Kling" },
  { id: "runway", label: "Runway" },
] as const;
export type VideoModel = (typeof VIDEO_MODELS)[number]["id"];

/** Video options the render stage generates with (MiniMax direct, Replicate): see lib/video-options.ts. */
export type GenModel = string;

export interface VideoJob {
  id: string; // our job id
  model: GenModel;
  /** needs_review: the paid submission could not be confirmed; check the provider dashboard. */
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled" | "needs_review";
  credits: number;
  refunded?: boolean;
  error?: string;
  createdAt: string;
}

export interface RenderSegment {
  id: string;
  beatId: string;
  start: number;
  end: number;
  shotIds: string[];
  /** Generated or uploaded video that replaces the previz for this segment. */
  videoUrl?: string;
  /** Recorded 3D previz of the segment (sent to the video model as motion reference). */
  previzUrl?: string;
  /** First frame of the previz (image-to-video start frame). */
  frameUrl?: string;
  job?: VideoJob;
  note?: string;
}

export interface TextOverlay {
  id: string;
  start: number;
  end: number;
  text: string;
  position: "top" | "center" | "bottom";
  style: "title" | "caption" | "label";
  color: string;
}

export interface MusicClip {
  id: string;
  start: number;
  end: number;
  name: string;
  url: string;
  volume: number; // 0..1
}

export interface RenderSettings {
  chunk: 10 | 15 | 30;
  model: VideoModel;
  genModel?: GenModel;
  /** "reference": the block-out video guides the motion; "frame": start from its first frame (half the credits). */
  videoMode?: "reference" | "frame";
  segments: RenderSegment[];
  texts?: TextOverlay[];
  music?: MusicClip[];
}

/* ───────────────────────── Project ───────────────────────── */

export interface Project {
  id: string;
  version: 1;
  title: string;
  type: VideoType;
  aspect: Aspect;
  idea: string;
  /** Target length in seconds, as picked at creation (older projects: inferred from the script). */
  seconds?: number;
  createdAt: string;
  updatedAt: string;
  phase: PhaseId;
  approved: Partial<Record<PhaseId, boolean>>;
  story: StoryBible;
  outline: OutlineRow[];
  script: ScriptBeat[];
  style: StyleCard;
  characters: Character[];
  environments: Environment[];
  timeline: Timeline;
  render: RenderSettings;
  /** Built-in samples only: replaced when the app ships a newer version. */
  sampleVersion?: number;
}

/** Light structural validation for data crossing the network (server-side sync). */
export const ProjectEnvelope = z.object({
  id: z.string().min(1).max(64),
  version: z.literal(1),
  title: z.string().max(200),
  type: z.string().max(32),
  aspect: z.string().max(16),
  updatedAt: z.string().max(64),
});
