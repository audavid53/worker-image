// Frontyr project model. One project = one JSON document, so it can be stored as a single
// row (jsonb) and synced cheaply. Every stage reads from and writes to this shape.
import { z } from "zod";

export const VIDEO_TYPES = [
  { id: "story", label: "Story", blurb: "Characters, scenes, a beginning-middle-end.", available: true },
  { id: "skit", label: "Skit", blurb: "Short comedic beats with a punchline.", available: true },
  { id: "educational", label: "Educational", blurb: "Explain a concept with visuals.", available: true },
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
  { id: "story", label: "Story", blurb: "What happens" },
  { id: "world", label: "World", blurb: "Who, where, what style" },
  { id: "direct", label: "Direct", blurb: "Preview every beat" },
  { id: "video", label: "Video", blurb: "Generate, add titles, export" },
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

/* ───────────────────────── Director's breakdown ───────────────────────── */
// One directed beat is one action. The text fields are open wording on purpose: there are no lists
// to pick from. `assumed` names the fields the AI had to guess, so the user can check them.

export interface DirectedLine {
  id: string;
  who: string; // character id
  text: string;
  delivery: string;
  /** Seconds from the start of the beat. */
  at: number;
  seconds: number;
  audio?: { source: "tts" | "upload" | "browser"; url?: string };
}

/** A beat inside a shot: one action by one subject. Seconds are from the start of the shot. */
export interface Act {
  /** "b1", "b2": also the name of its cue in the scene's code, so its timing can be moved without AI. */
  id: string;
  /** A character id, or the plain name of an object that moves. */
  who: string;
  start: number;
  end: number;
  intent: string;
  action: string;
  from: string;
  to: string;
  path: string;
  spacing: string;
  weight: string;
  secondary: string;
  contact: string;
  cues: string;
}

/** One beat held against the animation standard, as it plays. */
export interface BeatCheck {
  good: string[];
  fix: string[];
  /** Its real seconds in the shot. */
  from: number;
  to: number;
  /** The scene names this beat, so its timing can be moved without rebuilding. */
  linked: boolean;
}

/** One shot: a continuous stretch of camera, with the beats that happen in it. */
export interface DirectedBeat {
  acts?: Act[];
  /** By beat id, from the last time the scene was played. */
  checks?: Record<string, BeatCheck>;
  id: string;
  /** The script beat and scene it comes from. */
  scriptBeatId: string;
  environmentId: string;
  purpose: string;
  intent: string;
  emotion: string;
  /** Character ids in the beat. */
  who: string[];
  action: string;
  startPose: string;
  endPose: string;
  eyeline: string;
  seconds: number;
  path: string;
  speed: string;
  weight: string;
  staging: { world: string; screenStart: string; screenEnd: string; direction: string; depth?: string; facing?: string };
  camera: { size: string; angle: string; height: string; lens: string; move: string; follows: string; timing?: string };
  cut: { reason: string; point?: string; transition: string; mustMatch: string };
  surroundings: string;
  sound: string;
  soundAudio?: { source: "tts" | "upload" | "browser"; url?: string };
  overlay: string;
  lines: DirectedLine[];
  /** Paths of the fields the AI guessed ("camera.lens"). */
  assumed: string[];
  /** An approved beat is locked: nothing rewrites it until it is unlocked. */
  status: "draft" | "approved";
  scene?: BeatScene;
  /** What the scene really does, read from playing it (lib/scene/measure.ts). */
  measured?: MeasuredClip[];
  /** Where each subject is on screen over time, read from the scene: prompts and pinned labels use it. */
  seen?: Record<string, SeenAt[]>;
  /** Labels and drawings on this beat, in seconds from its start, so they move with it. They sit on top of the scene and never change it. */
  overlays?: OverlayClip[];
}

/** [seconds, x, y, share of the frame height, depth in metres, degrees between the camera and its front]. x and y run −1…1. */
export type SeenAt = [number, number, number, number, number, number];

export type MeasuredTrack = "action" | "path" | "camera" | "effects" | "transition" | "sound" | "2d";

export interface MeasuredClip {
  id: string;
  track: MeasuredTrack;
  /** The subject it belongs to (action and path). */
  who?: string;
  label: string;
  /** Seconds from the start of the beat. */
  start: number;
  end: number;
  data: Record<string, number | string>;
  matchesPlan: boolean;
  note?: string;
  /** The cue in the scene's code this clip came from: its timing can be edited directly. */
  cue?: string;
}

export interface SceneControl {
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
}

export interface SceneReview {
  round: number;
  passed: string[];
  missed: string[];
}

/** One attempt at a beat: enough to bring it back exactly. */
export interface SceneVersion {
  plan?: Record<string, string>;
  oneTake?: true;
  id: string;
  label: string;
  at: string;
  code: string;
  /** The length the code was written for. */
  built: number;
  seconds: number;
  controls: SceneControl[];
  cues: Record<string, [number, number]>;
  by: "ai" | "draft";
  world: string;
  start?: SceneState;
  cast: SceneCast[];
  window?: [number, number];
}

/** A beat's scene: code written by the AI, run only inside the sealed frame (lib/scene/host.ts). */
export interface BeatScene {
  code: string;
  by: "ai" | "draft";
  built: number;
  /** The part of the code's time this beat plays, after a split. */
  window?: [number, number];
  /** What it was built on, kept with it: the set (by fingerprint), the start state and the cast. Changes elsewhere never alter a built beat. */
  world: string;
  start?: SceneState;
  cast: SceneCast[];
  controls: SceneControl[];
  /** Direct timing edits, by cue id (seconds, in the code's own time). */
  cues: Record<string, [number, number]>;
  review: SceneReview[];
  versions: SceneVersion[];
  /** Played as one unbroken shot: camera snaps are smoothed out. Older scenes play as they always did. */
  oneTake?: true;
  /** The words it was built from, to show what changed since. */
  plan?: Record<string, string>;
  /** Animation faults found by measuring, to replace when it is measured again. */
  measuredNotes?: string[];
  /** Faults measured in the picture as it is now. */
  problems?: string[];
  /** Where everything stands on the last frame; the next beat starts here. */
  end?: SceneState;
}

export interface SceneCast {
  id: string;
  name: string;
  height: number;
  build: string;
  color: string;
  kind: string;
  looks: string;
}

export type SceneState = Record<string, { p: Vec3; ry: number }>;

/* ───────────────────────── Style & cast ───────────────────────── */

export interface WorldImage {
  id: string;
  view: string; // "Front", "Side", "Wide view"
  url: string;
  source: "generated" | "uploaded";
  /** The front picture it was redrawn from. */
  from?: string;
}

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
  clothes?: string;
  /** How they move. */
  moves?: string;
  /** What they carry. */
  carries?: string;
  /** More pictures of the same person: side, back, expressions, props. `imageUrl` is the front view. */
  images?: WorldImage[];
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

/** "car" is a block vehicle (body, bumper, lights, pillars, roof) colour-coded front and back; scale = width × height × length. */
export const PRIMITIVES = ["box", "cylinder", "sphere", "cone", "capsule", "plane", "torus", "car"] as const;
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
  /** Where things are, in words. */
  layout?: string;
  landmarks?: string;
  timeOfDay?: string;
  /** Other angles. `imageUrl` is the wide view. */
  images?: WorldImage[];
  /** The simple set every scene here shares: code, written once with the first scene (never edited by hand). */
  setCode?: string;
  /** What the place's card said when the set was written. */
  setFrom?: string;
  /** Earlier versions of the set that built beats still use, by fingerprint. */
  oldSets?: Record<string, string>;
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

/**
 * What a body does during an action. Kept short on purpose: the render holds poses, so the acting
 * reaches the video model through each action's label and notes; these drive the preview and the
 * verb in the prompt.
 */
export const ACTION_MOTIONS = ["idle", "walk", "run", "ride", "talk", "point", "reach", "turn", "sit", "kneel", "jump", "fall"] as const;
export type ActionMotion = (typeof ACTION_MOTIONS)[number];

/** The shape a body holds: what a block-out shows the model as the target pose. */
export const POSES = ["stand", "sit", "crouch", "kneel", "lie", "arms-out", "hands-up", "point", "reach"] as const;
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
  /** Who holds or carries this subject during the clip (a prop in a hand, a driver in a car, a board under a rider). Its own path is ignored while held. */
  holder?: Holder;
}

/** Where a held object (or a riding character) sits on its holder: seat = inside a vehicle, feet = a board under the holder's feet. */
export const HOLD_PLACES = ["right-hand", "left-hand", "both-hands", "on-top", "seat", "feet"] as const;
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
// A shot is a list of camera keys. Each key answers three questions about one subject:
// which side the camera is on, how high it is and how big the subject is. The camera rides with
// the subject between keys and blends from one key to the next, so a single shot can be a oner
// that follows, leads, orbits, pushes and cranes (see lib/camera.ts and docs/reference-oner-blockout.md).

export const CAMERA_ANGLES = ["front", "side", "back"] as const;
export type CameraAngle = (typeof CAMERA_ANGLES)[number];

export const CAMERA_HEIGHTS = ["low", "eye", "high"] as const;
export type CameraHeight = (typeof CAMERA_HEIGHTS)[number];

export const SHOT_SIZES = ["wide", "medium", "close"] as const;
export type ShotSize = (typeof SHOT_SIZES)[number];

export interface CameraKey {
  /** Fraction (0..1) of the shot where the camera reaches this framing. */
  at: number;
  /** The subject (or group) the camera is placed around and frames. */
  on: string[];
  /** Aim at these instead (over-the-shoulder, a reaction past someone). Missing = aim at `on`. */
  look?: string[];
  angle: CameraAngle;
  height: CameraHeight;
  size: ShotSize;
  /** The subject's left or right side (for side, and the slight offset of front and back). Missing = keep the side the camera is already on. */
  side?: "left" | "right";
}

export interface CameraParams {
  keys: CameraKey[];
  /** A gentle handheld float. */
  handheld?: boolean;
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
  /** The first frame drawn over with the real characters and place, and what it was drawn from (lib/pictures.ts). */
  openingUrl?: string;
  openingKey?: string;
  /** Whether the previz is H.264. Some providers refuse anything else. */
  previzH264?: boolean;
  /** Fingerprint of the animatic the previz was captured from (previzKey in lib/render); a mismatch means capture again. */
  previzKey?: string;
  job?: VideoJob;
  note?: string;
}

/* 2D layer ------------------------------------------------------------ */
// Drawn by the app over the generated video (lib/overlay.ts), so spelling and numbers stay exact.
// Never part of the captured block-out: a video model must not copy it.

export interface TextItem {
  type: "text";
  text: string;
  style: "title" | "caption" | "label";
  color: string;
  /** Times the usual size of its style. */
  size?: number;
}

/** Freehand lines. Points are fractions of the frame, measured from the pin. */
export interface Strokes {
  type: "strokes";
  paths: [number, number][][];
  color: string;
}

/** An arrow, ring or box from the pin to `to`, in fractions of the frame. */
export interface ShapeItem {
  type: "shape";
  shape: "arrow" | "circle" | "box";
  to: [number, number];
  color: string;
}

/** Where a drawing hangs: on the frame, or on a character as the scene moves them. */
export type OverlayPin = { to: "screen"; offset: [number, number] } | { to: "subject"; id: string; offset: [number, number] };

export interface OverlayClip extends ClipBase {
  kind: "overlay";
  /** "sketch" is a storyboard guide and is never exported; "final" is rendered over the video. */
  role: "sketch" | "final";
  content: TextItem | Strokes | ShapeItem;
  /** Fractions of the frame: from the top left for "screen", from the middle of the character for "subject". Titles and captions centre on it; labels start at it. */
  pin: OverlayPin;
  /** Sketches: what the drawing means. It goes to the scene writer and into the video prompt; the drawing itself never does. */
  note?: string;
  enter: "none" | "fade" | "draw-on" | "pop";
  exit: "none" | "fade";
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
  videoMode?: "reference" | "frame" | "words";
  segments: RenderSegment[];
  music?: MusicClip[];
}

/* ───────────────────────── Project ───────────────────────── */

export interface Project {
  id: string;
  version: 2;
  title: string;
  type: VideoType;
  aspect: Aspect;
  idea: string;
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
  /** "scenes": the animatic is AI-written code per beat. Missing on older projects, which keep the block timeline. */
  engine?: "scenes";
  /** Educational projects: what the viewer should be able to do afterwards. */
  goal?: string;
  /** The director's breakdown, in film order. */
  directed?: DirectedBeat[];
  /** What each script beat said when it was broken down (scriptKey), to spot a breakdown that is out of date. */
  directedFrom?: Record<string, string>;
  /** The 2D layer, on top of the video. */
  overlays: OverlayClip[];
  /** Hides the 2D layer in the player and leaves it out of the export. */
  overlaysHidden?: boolean;
  /** How characters are drawn: colour-coded blocks (default) or their rigged / generated models. */
  bodies?: "blocks" | "rigged";
  /** Built-in samples only: replaced when the app ships a newer version. */
  sampleVersion?: number;
}

/** Light structural validation for data crossing the network (server-side sync). */
export const ProjectEnvelope = z.object({
  id: z.string().min(1).max(64),
  // A tab opened before an update may still save version 1; it is upgraded when it is next read.
  version: z.union([z.literal(1), z.literal(2)]),
  title: z.string().max(200),
  type: z.string().max(32),
  aspect: z.string().max(16),
  updatedAt: z.string().max(64),
});
