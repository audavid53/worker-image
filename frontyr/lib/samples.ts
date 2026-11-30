// Seed content: the "Lab Short" reference (the whole film, rebuilt from the measured breakdown) and an offline generator
// used when no OPENAI_API_KEY is configured, so every stage can be exercised without spending credits.
import { CAMERA_PRESETS, defaultParams } from "./camera";
import type {
  ActionClip,
  Aspect,
  Beat,
  CameraParams,
  Character,
  Clip,
  Environment,
  Focus,
  Look,
  Mark,
  Project,
  SceneObject,
  ScriptBeat,
  ScriptBlock,
  ShotClip,
  SpeedTiming,
  StyleCard,
  Timeline,
  Track,
  VideoType,
} from "./types";
import { uid } from "./utils";

export const CHARACTER_COLORS = ["#7ab82b", "#3ba7f5", "#ff9f1c", "#8b6cf6", "#f25ca2", "#16b8a6", "#ff7a59", "#ffb020"];
export const BEAT_COLORS = ["#8b6cf6", "#3ba7f5", "#ff7a59", "#16b8a6", "#f25ca2", "#ffb020", "#7ab82b"];

const F = (frame: number) => Math.round((frame / 30) * 100) / 100;

const obj = (id: string, name: string, shape: SceneObject["shape"], position: [number, number, number], scale: [number, number, number], color: string, extra: Partial<SceneObject> = {}): SceneObject => ({
  id,
  name,
  shape,
  position,
  rotation: [0, 0, 0],
  scale,
  color,
  ...extra,
});

/* ───────────────────────── Lab short ───────────────────────── */
// The reference short, rebuilt from the measured breakdown (docs/reference-lab-short.md): 19 shots on
// reused camera set-ups, the measured spacing on the moves, held props, and set pictures with the
// camera each was taken from. Frame numbers are the reference video's (30 fps).

/** Bump when the sample changes: stored copies of an older sample are replaced on open. */
export const LAB_SAMPLE_VERSION = 10;

const IMG = "/samples/lab";

function labCharacters(): Character[] {
  return [
    {
      id: "ethan",
      name: "Ethan",
      color: "#7ab82b",
      role: "Workplace authority",
      description: "The green, three-eyed manager who redirects the scientists and removes distractions.",
      appearance:
        "Short and round: a lime-green cone-shaped head and body in one, three big eyes (two side by side, one above), a wide grin; a white short-sleeved collared shirt with a blue-rimmed name badge, a red tie, charcoal trousers and brown shoes. Soft felt-and-clay texture.",
      personality: "Upbeat, relentless, passive-aggressively cheerful.",
      want: "Get the scientists to do real work on company time.",
      need: "To admit that the play is where their best ideas come from.",
      flaw: "Treats every distraction as a threat to be confiscated.",
      arc: "From policing fun to being outplayed by the next plan (left open by the cliffhanger).",
      voice: "Bright, fast, game-show-host energy with a manager's polish.",
      ttsVoice: "verse",
      prompt:
        "a short, round lime-green creature whose cone-shaped head and body are one shape, three big eyes and a wide grin, white short-sleeved shirt with a name badge, red tie, charcoal trousers, brown shoes, soft felt-and-clay toy texture",
      imageUrl: `${IMG}/ethan.webp`,
      blockout: { kind: "humanoid", height: 1.35, build: "stocky", head: "capsule", body: "capsule", color: "#8ccf2a", accent: "#f4f1ea", eyes: 3, rig: "big" },
    },
    {
      id: "chase",
      name: "Chase",
      color: "#3ba7f5",
      role: "Scientist",
      description: "The tall, blue, cap-wearing scientist who resists Ethan and calls himself the personality hire.",
      appearance:
        "Tall and thin: pale sky-blue skin, a long narrow head with one big eye and a round blue nose, a maroon flat cap, a long cream lab coat over a dark taupe shirt, olive trousers and brown shoes.",
      personality: "Cocky, lazy, quick with an insult.",
      want: "Keep playing and never work.",
      need: "To earn the title he gives himself.",
      flaw: "All attitude, no follow-through.",
      arc: "Plots a comeback: 'I have a better idea'.",
      voice: "Laid-back drawl, dry and sarcastic.",
      ttsVoice: "ash",
      prompt:
        "a tall, thin pale-blue cyclops with a long narrow head, one big eye, a round blue nose and a maroon flat cap, long cream lab coat over a taupe shirt, olive trousers, brown shoes, soft felt-and-clay toy texture",
      imageUrl: `${IMG}/chase.webp`,
      blockout: { kind: "humanoid", height: 1.9, build: "slim", head: "capsule", body: "box", color: "#9fd3e6", accent: "#efe6d6", eyes: 1, rig: "regular" },
    },
    {
      id: "orange",
      name: "Orange Scientist",
      color: "#ff9f1c",
      role: "Scientist, Chase's playmate",
      description: "Chase's playmate and colleague; game for any stunt.",
      appearance:
        "Stocky and orange: a mane of spiky orange petal-like hair, two yellow-green horns, big googly eyes, a pig-like snout and a tentacle beard; a cream lab coat over a dark tank top, grey-green shorts and brown boots. In the pool scene: bare orange torso and lime-green swim trunks.",
      personality: "Eager, gullible, easily delighted.",
      want: "Fun, right now.",
      need: "A friend who isn't a bad influence.",
      flaw: "Follows Chase anywhere.",
      arc: "Reaches for the glowing gadget and nearly starts the next mess.",
      voice: "High, excitable, lots of vocal noises.",
      ttsVoice: "ballad",
      prompt:
        "a stocky orange creature with a mane of spiky orange hair, two yellow-green horns, googly eyes, a pig-like snout and a tentacle beard, cream lab coat over a dark tank top, grey-green shorts, brown boots, soft felt-and-clay toy texture",
      imageUrl: `${IMG}/orange-scientist.webp`,
      blockout: { kind: "humanoid", height: 1.6, build: "stocky", head: "sphere", body: "capsule", color: "#f07a1e", accent: "#efe6d6", eyes: 2, rig: "strong" },
    },
    {
      id: "fridgebot",
      name: "Fridge Bot",
      color: "#8b6cf6",
      role: "Robot colleague",
      description: "Single-eyed robot colleague and table-tennis opponent, caught mining Bitcoin.",
      appearance: "A beige fridge-shaped body with a door handle, one round glowing orange lamp eye on a short stalk, jointed dark-grey arms and legs, claw hands.",
      personality: "Deadpan, melodramatic when cornered.",
      want: "Compute.",
      need: "Plausible deniability.",
      flaw: "Thinks Bitcoin is worth any price.",
      arc: "Boxed up, unrepentant: 'Worth!'.",
      voice: "Flat synthetic monotone that turns theatrical.",
      ttsVoice: "onyx",
      prompt: "a beige fridge-shaped robot with a door handle, one round glowing orange lamp eye on a stalk, jointed dark-grey limbs and claw hands, worn toy-like finish",
      imageUrl: `${IMG}/fridge-bot.webp`,
      blockout: { kind: "robot", height: 1.5, build: "stocky", head: "box", body: "box", color: "#e9dfcf", accent: "#ff7a1a", eyes: 1, rig: "none" },
    },
  ];
}

function labEnvironments(): Environment[] {
  const pillar = (id: string, x: number, z: number, glow = "#3ad1b0") => obj(id, "Glowing pillar", "cylinder", [x, 2, z], [0.95, 4, 0.95], glow);
  return [
    {
      id: "lab-floor",
      name: "Lab Floor",
      description: "A long glossy tiled aisle with turquoise-glowing chrome pillars, beige lab benches on both sides and black shelves of flasks at the back.",
      mood: "bright, playful corporate",
      lighting: "Even cool overhead panel light from a checkerboard ceiling, a red ceiling lamp, glossy floor reflections",
      prompt: "a bright stylised science lab with a long glossy white tiled aisle, chrome pillars glowing turquoise, beige lab benches with flasks on both sides and a checkerboard ceiling with a red lamp",
      imageUrl: `${IMG}/lab-floor.webp`,
      plate: { position: [0, 1.25, 7], target: [0, 1.15, -6], lens: 20 },
      size: [14, 14],
      floorColor: "#e3e8ea",
      skyColor: "#d9dee3",
      objects: [
        // Measured from the picture through its camera (20 mm at x 0, y 1.25, z 7): the back wall is
        // about 10 m away, two rows of pillars stand at x ±3.7, benches line both sides.
        obj("lf-wall", "Back wall", "box", [0, 2, -3.2], [14, 4, 0.2], "#d3d8dc"),
        pillar("lf-p1", -3.7, 2.3),
        pillar("lf-p2", 3.7, 2.3),
        pillar("lf-p3", -3.8, -1.5),
        pillar("lf-p4", 3.8, -1.5),
        obj("lf-bench-l", "Bench (left)", "box", [-5.1, 0.48, 3.2], [1.5, 0.96, 4], "#8f7b6c"),
        obj("lf-bench-r", "Bench (right)", "box", [5.1, 0.48, 3.2], [1.5, 0.96, 4], "#8f7b6c"),
        obj("lf-bench-bl", "Bench (back left)", "box", [-2.9, 0.48, -1.9], [1.8, 0.96, 1], "#8f7b6c"),
        obj("lf-bench-br", "Bench (back right)", "box", [2.9, 0.48, -1.9], [1.8, 0.96, 1], "#8f7b6c"),
        obj("lf-shelf-l", "Flask shelves (left)", "box", [-1.9, 1.05, -2.9], [1.2, 1.9, 0.4], "#22262b"),
        obj("lf-shelf-r", "Flask shelves (right)", "box", [1.9, 1.05, -2.9], [1.2, 1.9, 0.4], "#22262b"),
        obj("lf-lamp", "Red ceiling lamp", "cylinder", [0, 3.7, -0.6], [1.2, 0.15, 1.2], "#ff5a5a"),
        obj("apple", "Apple", "sphere", [-0.8, 2, 0], [0.11, 0.11, 0.11], "#d11f2f", { animated: true, description: "a shiny red apple" }),
        obj("bow", "Bow", "torus", [0.8, 1.2, 0], [0.5, 0.9, 0.06], "#8a5a2b", { animated: true, description: "a wooden recurve bow with an arrow nocked" }),
      ],
    },
    {
      id: "lab-bench",
      name: "Lab Workbench",
      description: "A long dark-topped workbench with beige drawers, two black office chairs, a sticker-covered laptop and glowing green and blue flasks; shelves and glowing pillars behind, a steel lift (elevator) with a red LAB sign on the back wall to the right.",
      mood: "cosy, cluttered",
      lighting: "Bright cool panel light from a checkerboard ceiling with red reflections, green and blue glow from the flasks",
      prompt: "a long lab workbench with beige drawers and a black top, two black office chairs, a sticker-covered laptop and glowing green and blue flasks, glowing turquoise pillars and flask shelves behind",
      imageUrl: `${IMG}/workbench.webp`,
      plate: { position: [0, 1.4, 4.2], target: [0, 1.25, -3], lens: 26 },
      views: [{ id: "elevator", name: "Lift wall", url: `${IMG}/elevator-bay.webp`, plate: { position: [0.6, 1.35, -1.5], target: [5.9, 1.35, -1.5], lens: 24 } }],
      size: [12, 12],
      floorColor: "#dfe4e7",
      skyColor: "#d6dbe0",
      objects: [
        obj("wb-counter", "Counter", "box", [0, 0.48, 0], [5.2, 0.96, 1.1], "#a08c7c"),
        obj("wb-top", "Bench top", "box", [0, 0.98, 0], [5.3, 0.05, 1.2], "#202326"),
        obj("wb-chair-1", "Chair (left)", "box", [-1.1, 0.55, -1], [0.6, 1.1, 0.6], "#17191c"),
        obj("wb-chair-2", "Chair (right)", "box", [1.1, 0.55, -1], [0.6, 1.1, 0.6], "#17191c"),
        obj("laptop", "Laptop", "box", [-1.3, 1.12, -0.1], [0.42, 0.26, 0.04], "#3a3f45"),
        // Measured from the picture through its camera (26 mm at x 0, y 1.4, z 4.2).
        obj("wb-wall", "Back wall", "box", [0, 2, -3.9], [12, 4, 0.2], "#cfd5da"),
        obj("wb-back", "Back counter", "box", [0, 0.48, -3.5], [5, 0.96, 0.6], "#8f7b6c"),
        obj("wb-wall-r", "Right wall", "box", [6, 2, 0], [0.2, 4, 12], "#cfd5da"),
        obj("wb-lift", "Lift doors", "box", [5.86, 1.25, -1.5], [0.08, 2.5, 1.6], "#a9b0b7"),
        obj("wb-sign", "Red LAB sign", "box", [5.84, 2.75, -1.5], [0.05, 0.25, 0.7], "#e0302f"),
        pillar("wb-p3", 5.3, -3.2),
        pillar("wb-p4", 5.3, 0.2),
        pillar("wb-p1", -3.1, -3.3),
        pillar("wb-p2", 3.1, -3.3),
        obj("wb-shelf", "Flask shelves", "box", [0, 1.75, -3.6], [1.8, 1.4, 0.4], "#22262b"),
        obj("can", "Can", "cylinder", [1.2, 1.07, 0.1], [0.07, 0.13, 0.07], "#c9ced3", { animated: true, description: "a silver soda can" }),
        obj("device", "Handheld device", "box", [-1, 1.05, 0.2], [0.18, 0.03, 0.1], "#2b2d31", { animated: true, description: "a dark handheld game console" }),
        obj("flask", "Glowing flask", "cone", [1.5, 1.12, 0.1], [0.16, 0.24, 0.16], "#7cf05a", { animated: true, description: "a glass flask of glowing green liquid" }),
        obj("cart", "Cart of boxes", "box", [3.6, 0.42, -2.8], [1.1, 0.84, 0.7], "#c48a4a", { animated: true, description: "a steel cart loaded with open cardboard boxes" }),
        obj("gadget", "Glowing gadget", "box", [0.8, 1.0, 0.6], [0.22, 0.12, 0.12], "#ff5a2a", { animated: true, description: "an angular red-orange gadget that crackles with pink electric arcs" }),
      ],
    },
    {
      id: "timeout-shelf",
      name: "Timeout Shelf",
      description: "A rounded white wall cabinet with two shelves of confiscated toys and a red digital lock grid that lights up across the opening.",
      mood: "deadpan punchline",
      lighting: "Clean white cabinet light; a red glow when the lock grid fires",
      prompt: "a rounded white wall cabinet with two shelves holding a silver can, a dark handheld console, a blue toy car and an orange fidget spinner, a glowing red lock grid reading TIMEOUT SHELF",
      imageUrl: `${IMG}/timeout-shelf.webp`,
      plate: { position: [0, 1.0, 3.2], target: [0, 1.0, -0.6], lens: 30 },
      size: [5, 5],
      floorColor: "#cfd4d9",
      skyColor: "#e4e7ea",
      objects: [
        obj("ts-wall", "Wall", "box", [0, 1.6, -0.9], [5, 3.2, 0.2], "#e4e7ea"),
        obj("ts-cab", "Cabinet", "box", [0, 1.05, -0.65], [1.9, 1.7, 0.35], "#f4f5f6"),
        obj("ts-shelf-1", "Top shelf", "box", [0, 1.32, -0.55], [1.6, 0.04, 0.32], "#e2e6ea"),
        obj("ts-shelf-2", "Lower shelf", "box", [0, 0.86, -0.55], [1.6, 0.04, 0.32], "#e2e6ea"),
        obj("ts-can", "Can (shelf)", "cylinder", [-0.45, 1.41, -0.55], [0.07, 0.14, 0.07], "#c9ced3"),
        obj("ts-car", "Toy car", "box", [-0.45, 0.93, -0.55], [0.22, 0.1, 0.1], "#3b6fd9"),
        obj("ts-spinner", "Fidget spinner", "torus", [0.45, 0.9, -0.55], [0.12, 0.12, 0.03], "#f26b1d"),
        obj("ts-device", "Handheld device (shelf)", "box", [0.9, 1.2, 0.3], [0.18, 0.03, 0.1], "#2b2d31", { animated: true, description: "the confiscated handheld console" }),
        obj("lock", "Lock grid", "plane", [0, 1.05, -0.45], [1.7, 1.5, 1], "#ff3b3b", { animated: true, description: "a glowing red lock grid with the words TIMEOUT SHELF and a padlock icon" }),
      ],
    },
    {
      id: "table-tennis",
      name: "Lab Table Tennis Area",
      description: "The darkened lab: a blue table-tennis table with glowing edges, chrome pillars glowing turquoise and flask shelves on beige cabinets.",
      mood: "after-hours, competitive",
      lighting: "Darkened room, the table glows blue along its edges, turquoise pillar glow and a red ceiling lamp, glossy reflections",
      prompt: "a darkened stylised lab with a blue table-tennis table glowing along its edges, chrome pillars glowing turquoise, flask shelves on beige cabinets and a red ceiling lamp",
      imageUrl: `${IMG}/table-tennis.webp`,
      plate: { position: [-0.9, 1.45, 3.3], target: [0.5, 0.6, -1.6], lens: 24 },
      size: [12, 12],
      floorColor: "#5a6470",
      skyColor: "#2a3038",
      objects: [
        obj("tt-table", "Table", "box", [0, 0.72, 0], [2.74, 0.06, 1.52], "#1f4fae"),
        obj("tt-legs", "Table frame", "box", [0, 0.36, 0], [2.2, 0.7, 0.2], "#202326"),
        obj("tt-net", "Net", "plane", [0, 0.82, 0], [0.02, 0.16, 1], "#e8eef5", { rotation: [0, 90, 0] }),
        obj("tt-wall", "Back wall", "box", [0, 2, -4.4], [12, 4, 0.2], "#4a525c"),
        pillar("tt-p1", -1.9, -3.2, "#2fd9c2"),
        pillar("tt-p2", 3.4, -3.2, "#2fd9c2"),
        obj("tt-cab", "Back cabinets", "box", [0, 0.5, -3.9], [4, 1, 0.7], "#8d7a6b"),
        obj("ball", "Ball", "sphere", [1.6, 1.1, 0], [0.04, 0.04, 0.04], "#ff8a1f", { animated: true, description: "an orange table-tennis ball" }),
        obj("paddle-c", "Chase's paddle", "cylinder", [-1.8, 1, -0.5], [0.16, 0.02, 0.16], "#d93a2b", { animated: true, description: "a red table-tennis paddle" }),
        obj("paddle-o", "Orange's paddle", "cylinder", [-1.8, 1, 0.5], [0.16, 0.02, 0.16], "#d93a2b", { animated: true, description: "a red table-tennis paddle" }),
        obj("paddle-f", "Fridge Bot's paddle", "cylinder", [1.9, 1, 0], [0.16, 0.02, 0.16], "#d93a2b", { animated: true, description: "a red table-tennis paddle" }),
      ],
    },
    {
      id: "pool-deck",
      name: "Pool Deck",
      description: "A sunlit pool with turquoise water, coral-pink paving and a scalloped coral wall, palms, a striped lounger, a chrome ladder, a ring buoy and a raised diving board on the right.",
      mood: "sunny, carefree",
      lighting: "Bright midday sun, clear blue sky, sparkling water caustics",
      prompt: "a sunny stylised pool deck with turquoise water, coral-pink paving, a scalloped coral wall, two palm trees, a striped lounger, a chrome ladder, a red ring buoy and a raised diving board",
      imageUrl: `${IMG}/pool-deck.webp`,
      plate: { position: [0, 1.4, 6.5], target: [0, 1.4, -4], lens: 24 },
      size: [16, 14],
      floorColor: "#f0a59a",
      skyColor: "#5ab4f0",
      objects: [
        obj("pd-water", "Pool water", "box", [0, 0.03, 0.6], [9, 0.06, 4.4], "#39d6d0"),
        obj("pd-wall", "Coral wall", "box", [0, 1.1, -3.4], [16, 2.2, 0.3], "#f08a80"),
        obj("pd-door", "Octagonal doorway", "plane", [0, 1.15, -3.2], [1.8, 1.8, 1], "#cfd6dc"),
        obj("pd-board", "Diving board", "box", [4.3, 3.6, -1.9], [3, 0.12, 0.6], "#f2b2b6"),
        obj("pd-stand", "Board stand", "box", [5.6, 1.8, -2.2], [0.5, 3.6, 0.5], "#e9e2dc"),
        obj("pd-palm-l", "Palm trunk (left)", "cylinder", [-5.5, 2.6, -4], [0.35, 5.2, 0.35], "#9a6a3c"),
        obj("pd-palm-r", "Palm trunk (right)", "cylinder", [5.2, 2.6, -4], [0.35, 5.2, 0.35], "#9a6a3c"),
        obj("pd-lounger", "Striped lounger", "box", [-4.4, 0.3, -2.6], [2, 0.3, 0.7], "#9bd6c2"),
        obj("pd-ladder", "Ladder", "box", [2.8, 0.6, -1.5], [0.6, 1.2, 0.08], "#c9ced3"),
        obj("pd-ring", "Ring buoy", "torus", [4.2, 1.4, -3.2], [0.5, 0.5, 0.12], "#e33b2f"),
      ],
    },
    {
      id: "end-card",
      name: "End Card",
      description: "A plain black card.",
      mood: "teaser",
      lighting: "Black, no light",
      prompt: "a plain black title card",
      size: [6, 6],
      floorColor: "#000000",
      skyColor: "#000000",
      objects: [],
    },
  ];
}

function labScript(): ScriptBeat[] {
  let k = 0;
  const A = (f0: number, f1: number, text: string): ScriptBlock => ({ id: `lb${++k}`, kind: "action", start: F(f0), end: F(f1 + 1), text });
  const D = (f0: number, f1: number, who: string[], delivery: string, text: string): ScriptBlock => ({ id: `lb${++k}`, kind: "dialogue", start: F(f0), end: F(f1 + 1), characterIds: who, delivery, text });
  const scene = (id: string, environmentId: string, blocks: ScriptBlock[], continued = false) => ({ id, environmentId, continued, blocks });
  return [
    {
      id: "hook",
      sequence: "01 The Intervention",
      title: "Hook",
      summary: "Two scientists are in the middle of a bow-and-arrow stunt when Ethan steps between them and asks what they are doing with company time.",
      color: BEAT_COLORS[0],
      scenes: [
        scene("hook-s1", "lab-floor", [
          A(0, 57, "In a centred wide shot down the lab aisle, Chase balances a red apple on his cap on the left. The Orange Scientist faces him from the right with a bow raised and drawn. They count in unison."),
          D(1, 57, ["chase", "orange"], "counting together", "One. Two."),
          A(58, 88, "Ethan sprints in from off-screen left, passes in front of Chase and plants himself between them with his feet wide and both arms out."),
          D(58, 88, ["ethan"], "stepping into the line of aim", "And three!"),
          A(89, 175, "The wide holds. Ethan turns between the two scientists, gesturing as the red apple drops and rolls across the glossy tiles towards the camera. The Orange Scientist starts to lower his bow."),
          D(89, 175, ["ethan"], "looking between them", "Okay, guys, is this the best use of company time?"),
          A(176, 264, "The Orange Scientist hesitates, bow down at his side, then raises a hand to his head. The apple settles in the foreground. Ethan answers and turns towards Chase."),
          D(176, 239, ["orange"], "hesitating", "Uhhh… yes?"),
          D(240, 264, ["ethan"], "turning to Chase", "No. Chase?"),
          A(265, 339, "Cut closer on Chase with Ethan's shoulder large and soft in the right foreground. Chase puts a hand on his hip and flicks a dismissive hand at Ethan."),
          D(270, 339, ["chase"], "hand on hip, waving Ethan off", "I don't answer to corpo-wojack chuds."),
          A(340, 424, "Reverse past Chase's shoulder. Ethan faces him with the Orange Scientist behind and to the right. Ethan opens his hands, then turns and gestures between the scientists."),
          D(340, 424, ["ethan"], "addressing Chase, bright and firm", "Fun fact! You do! Now, let's see what happens…"),
          A(425, 507, "Back to the aisle wide as Ethan's line continues. He spreads his arms and draws the scientists in from both sides. They bunch together while the camera starts to advance down the aisle, the apple at the bottom of frame."),
          D(425, 507, ["ethan"], "bringing them together", "…when we put those big brains to work on some work!"),
          A(508, 594, "The camera pushes in on the trio. Chase leans back and throws up a hand, the Orange Scientist slumps with his mouth open, and Ethan stays between them, grinning as he announces the edit."),
          D(508, 535, ["orange"], "drooping", "Aww."),
          D(536, 565, ["chase"], "protesting", "Ugh, come on, bro."),
          D(566, 594, ["ethan"], "speaking over their protests", "Cue the montage!"),
        ]),
      ],
    },
    {
      id: "montage",
      sequence: "02 The Montage",
      title: "Montage Setup",
      summary: "Ethan starts confiscating distractions: a drink and a handheld device.",
      color: BEAT_COLORS[1],
      scenes: [
        scene("montage-s1", "lab-bench", [
          A(595, 639, "Hard cut to the Orange Scientist seated behind the workbench. He smiles, gestures and lifts a silver can."),
          A(640, 687, "Ethan's green hand reaches in and takes the can. The Orange Scientist reaches after it, then sags as Ethan sets a pale blue bottle on the counter."),
          D(640, 687, ["orange"], "reaching, then slumping", "Huh— awww."),
          A(688, 716, "The camera trucks left along the counter to Chase. He sits in a black chair, gripping a dark handheld device in both hands."),
          A(717, 753, "Ethan leans in and takes the handheld device. Chase reaches after him with both arms, then sinks back into his seat."),
          D(717, 753, ["chase"], "reaching after the device", "Awww, dude!"),
        ]),
      ],
    },
    {
      id: "shelf",
      sequence: "02 The Montage",
      title: "Montage Setup",
      summary: "The red lock display turns the shelf into a punch line.",
      color: BEAT_COLORS[1],
      scenes: [
        scene("montage-s2", "timeout-shelf", [
          A(754, 772, "Cut to the white shelves. The can stands on the top shelf and Ethan's green hand slides the dark handheld device onto the same shelf. A blue toy car and an orange fidget spinner sit below."),
          A(773, 808, "A red grid lights across the opening. The camera pulls back to reveal the glowing words \"TIMEOUT SHELF\" and a padlock icon over the confiscated objects."),
        ]),
      ],
    },
    {
      id: "pingpong",
      sequence: "02 The Montage",
      title: "Escalation",
      summary: "Ethan stops a table-tennis game.",
      color: BEAT_COLORS[2],
      scenes: [
        scene("esc-s1", "table-tennis", [
          A(809, 859, "Hard cut into the darkened lab. The blue table glows along its edges. The camera arcs past Fridge Bot's boxy body and paddle in the foreground; Chase and the Orange Scientist are on the far side with paddles raised."),
          D(809, 859, ["orange"], "calling out from the far side", "Marty Supreme!"),
          A(860, 875, "The angle continues around the table. The orange ball comes down near the near edge and Fridge Bot's red paddle rises on the right."),
          A(876, 894, "Tight on the orange ball against blurred lab lights. Ethan's fingers snap in and catch it in mid-air; his face comes into view behind his hand."),
          A(895, 934, "From a front view of Ethan at the net, the camera snaps back into a centred master: Ethan in the middle, the two scientists at left, Fridge Bot alone on the right. The game stops."),
          A(935, 972, "Past Fridge Bot's soft housing towards Ethan. He stands with a hand on his hip, looking across at the robot."),
          A(973, 1019, "Reverse across the table onto Fridge Bot's single orange eye above its boxy body. Ethan's shoulder stays soft at the left edge."),
        ]),
      ],
    },
    {
      id: "pool",
      sequence: "02 The Montage",
      title: "Escalation",
      summary: "A dive that ends on tile.",
      color: BEAT_COLORS[2],
      scenes: [
        scene("esc-s2", "pool-deck", [
          A(1020, 1039, "Hard cut to a sunlit pool. The camera pushes towards the Orange Scientist, now in lime-green swim trunks, crouching on the raised diving board."),
          A(1040, 1072, "He springs off the board. Glowing blocks trace an octagonal opening in the far wall with Ethan standing inside it. The diver rises and tips forward over the pool."),
          A(1073, 1098, "The Orange Scientist sails across the blue sky, flailing. Bright tiles spread out of the opening and build a floor and walls across his landing path."),
          D(1073, 1098, ["orange"], "flailing in mid-air", "Whaaa!"),
          A(1099, 1142, "The pool is gone: a brown tiled chamber closes around the frame. The Orange Scientist hits the tiles and lies sprawled. Ethan stands upright in the distant octagonal doorway."),
        ]),
      ],
    },
    {
      id: "work",
      sequence: "03 Back in the Lab",
      title: "Back to Work",
      summary: "The scientists work and trade insults until Ethan calls for the elevator.",
      color: BEAT_COLORS[3],
      scenes: [
        scene("work-s1", "lab-bench", [
          A(1143, 1203, "A front wide of the bright lab. Chase sits behind a sticker-covered laptop while the Orange Scientist lifts and tilts glowing glassware."),
          A(1204, 1299, "Chase raises his head from the laptop and gestures to himself. The Orange Scientist keeps handling the glassware."),
          D(1204, 1299, ["chase"], "gesturing to himself", "This sucks. I shouldn't be working. I'm the personality hire."),
          A(1300, 1367, "The Orange Scientist turns to Chase and gestures as he answers. Behind them, Ethan pushes a cart of boxes into view; a white mechanical claw sticks up out of it."),
          D(1300, 1367, ["orange"], "looking at Chase", "Isn't the personality hire supposed to be funny?"),
          A(1368, 1445, "Ethan stands behind the workbench beside the loaded cart and points as he calls to both scientists."),
          D(1368, 1445, ["ethan"], "addressing both scientists", "Hey, superstars! Can one of you get the elevator for me?"),
        ]),
      ],
    },
    {
      id: "reveal",
      sequence: "03 Back in the Lab",
      title: "Reveal and Reversal",
      summary: "Fridge Bot turns up in a box for mining Bitcoin on company power and calls it worth it.",
      color: BEAT_COLORS[4],
      scenes: [
        scene("rev-s1", "lab-bench", [
          A(1446, 1493, "From beside the cart, its boxes soft in the foreground, both scientists turn from the counter, recoil and throw their hands up."),
          D(1446, 1470, ["orange"], "startled", "Huh!"),
          D(1471, 1493, ["chase", "orange"], "recognising him", "Fridge Bot?!"),
          A(1494, 1577, "Reverse to Fridge Bot slumped sideways among open cardboard boxes on the cart, his orange eye lit, a claw sticking up."),
          D(1494, 1577, ["fridgebot"], "slumped in the box, theatrical", "To die. To sleep. No more…"),
          A(1578, 1632, "Back to the workbench wide. The scientists face Ethan, who spreads his hands as he explains."),
          D(1578, 1632, ["ethan"], "matter-of-fact", "Oh, yeah. Turns out it was mining…"),
          A(1633, 1679, "A low angle from the cart, past the cardboard and the robot, onto Ethan under the ceiling lights."),
          D(1633, 1679, ["ethan"], "continuing across the cut", "…Bitcoin on company power!"),
          A(1680, 1711, "Reverse: Fridge Bot in the boxes in front of the closed lift doors under the red LAB sign. He raises a prong, eye still glowing."),
          D(1680, 1711, ["fridgebot"], "raising a prong", "Worth!"),
          A(1712, 1728, "Ethan's green hand rises between the camera and the cart, wagging a scolding finger."),
          D(1712, 1728, ["ethan"], "scolding", "Naughty…"),
        ]),
      ],
    },
    {
      id: "cliff",
      sequence: "03 Back in the Lab",
      title: "Cliffhanger",
      summary: "The Orange Scientist activates a gadget. Chase stops him and hints at another plan.",
      color: BEAT_COLORS[5],
      scenes: [
        scene("cliff-s1", "lab-bench", [
          A(1729, 1757, "Wide and low: Ethan wheels the loaded cart left across the foreground and out of frame. Chase and the Orange Scientist stay by the workbench."),
          D(1729, 1757, ["ethan"], "leaving", "…naughty."),
          A(1758, 1786, "The scientists face each other in the open aisle. The Orange Scientist glances down and brings his hands together in front of his coat."),
          A(1787, 1810, "A red-orange angular gadget lights up in his hand, pink arcs flickering around it. He holds it out as Chase reaches across."),
          A(1811, 1848, "Chase keeps his arm out in a stopping hand; the Orange Scientist pauses with the gadget held away from his body."),
          D(1811, 1848, ["chase"], "holding out a stopping hand", "No, no, no, no. No."),
          A(1849, 1902, "The Orange Scientist draws the gadget back to his chest; its light plays on his coat and the floor as Chase delivers his last line."),
          D(1849, 1902, ["chase"], "still holding out his hand, scheming", "I have a better idea."),
        ]),
      ],
    },
    {
      id: "card",
      sequence: "03 Back in the Lab",
      title: "End Card",
      summary: "PART 3 / NEXT WEEK.",
      color: BEAT_COLORS[6],
      scenes: [scene("card-s1", "end-card", [A(1903, 1919, "Hard cut to black. Centred green text reads \"PART 3 / NEXT WEEK\".")])],
    },
  ];
}

function labStyle(): StyleCard {
  return {
    name: "Felt-and-clay toy 3D",
    look: "Stylised 3D animation with soft felt-and-clay toy characters, clean glossy lab interiors, saturated accents (turquoise glow, red lamps), low wide-angle centred framing and comedic snap timing.",
    palette: ["#8ccf2a", "#9fd3e6", "#f07a1e", "#3ad1b0", "#e0302f", "#efe6d6"],
    lighting: "Bright cool panel light with soft global illumination, coloured practicals (turquoise pillars, red ceiling lamps), glossy floor reflections.",
    lens: "Low, centred 20–24 mm masters; 35–50 mm over-the-shoulder coverage with a soft foreground shoulder; extreme close inserts.",
    references: "Modern feature-animation comedy shorts with felt-and-clay toy characters; clean corporate sci-fi interiors.",
    prompt:
      "Stylised 3D animated comedy short, soft felt-and-clay toy characters with matte fuzzy textures, clean glossy lab interiors with turquoise glowing pillars and red lamps, soft global illumination, shallow depth of field, low wide-angle centred framing, snappy comedic timing, 24 fps animation.",
  };
}

/* Timeline authoring helpers (frames → seconds). */
type Act = Omit<ActionClip, "id" | "kind" | "trackId" | "subjectId" | "start" | "end" | "sound" | "pathNote" | "motionNote" | "path"> & Partial<Pick<ActionClip, "sound" | "pathNote" | "motionNote" | "path">>;

export function labShortProject(): Project {
  const characters = labCharacters();
  const environments = labEnvironments();
  const script = labScript();
  const clips: Clip[] = [];
  const tracks: Track[] = [];
  let n = 0;
  const nid = (p: string) => `${p}${(++n).toString(36)}`;

  for (const c of characters) tracks.push({ id: `t-${c.id}`, group: "character", label: c.name, refId: c.id, color: c.color });
  for (const o of environments.flatMap((e) => e.objects.filter((x) => x.animated))) tracks.push({ id: `t-${o.id}`, group: "object", label: o.name, refId: o.id, color: "#ffb020" });
  for (const c of characters) tracks.push({ id: `t-v-${c.id}`, group: "audio", audioKind: "voice", label: `${c.name} · voice`, refId: c.id, color: c.color });
  tracks.push(
    { id: "t-sfx", group: "audio", audioKind: "sfx", label: "Sound effects", color: "#16b8a6" },
    { id: "t-amb", group: "audio", audioKind: "ambience", label: "Ambience", color: "#64748b" },
    { id: "t-cam", group: "camera", label: "Camera", color: "#ff7a59" },
    { id: "t-scene", group: "scene", label: "Location", color: "#7ab82b" },
  );

  const act = (subjectId: string, f0: number, f1: number, a: Act) =>
    clips.push({ id: nid("a"), kind: "action", trackId: `t-${subjectId}`, subjectId, start: F(f0), end: F(f1 + 1), sound: "—", pathNote: "", motionNote: "", path: [], ...a });
  const hold = (objectId: string, f0: number, f1: number, label: string, holder: ActionClip["holder"]) => act(objectId, f0, f1, { label, motion: "idle", pose: "stand", holder });
  const sfx = (f0: number, f1: number, text: string) => clips.push({ id: nid("fx"), kind: "sfx", trackId: "t-sfx", start: F(f0), end: F(f1 + 1), label: text.slice(0, 40), text });
  let shotNo = 0;
  const shot = (f0: number, f1: number, params: CameraParams, look?: ShotClip["look"]) =>
    clips.push({ id: nid("s"), kind: "shot", trackId: "t-cam", start: F(f0), end: F(f1 + 1), label: CAMERA_PRESETS[params.camera].name, shotId: `S${String(++shotNo).padStart(2, "0")}`, params, ...(look ? { look } : {}) });
  const cam = (camera: CameraParams["camera"], ids: string[], part: Focus["part"], extra: Partial<CameraParams> = {}, anchorId?: string): CameraParams => ({ ...defaultParams(camera, { subjectIds: ids, part }, anchorId), ...extra });
  const pace = (keys: number[], speeds: number[], eases: string[]): SpeedTiming => ({ keys, speeds, eases });

  // Dialogue and scene clips straight from the script.
  for (const b of script)
    for (const sc of b.scenes) {
      const s0 = Math.min(...sc.blocks.map((x) => x.start));
      const s1 = Math.max(...sc.blocks.map((x) => x.end));
      const env = environments.find((e) => e.id === sc.environmentId);
      clips.push({ id: nid("sc"), kind: "scene", trackId: "t-scene", start: s0, end: s1, label: env?.name ?? "Scene", environmentId: sc.environmentId });
      if (sc.environmentId !== "end-card") clips.push({ id: nid("am"), kind: "ambience", trackId: "t-amb", start: s0, end: s1, label: `${env?.name ?? "Room"} tone`, text: `${env?.name ?? "Room"} ambience (${env?.mood ?? ""})` });
      for (const bl of sc.blocks)
        if (bl.kind === "dialogue")
          for (const who of bl.characterIds) clips.push({ id: nid("d"), kind: "dialogue", trackId: `t-v-${who}`, start: bl.start, end: bl.end, label: bl.text.slice(0, 40), characterId: who, text: bl.text, delivery: bl.delivery, audio: { source: "browser" } });
    }

  /* 1 · Hook — Lab Floor (S01–S04) */
  act("chase", 0, 264, { label: "Balances the apple on his cap", motion: "idle", pose: "stand" });
  act("orange", 0, 88, { label: "Aims the bow at the apple", motion: "aim", pose: "aim" });
  hold("bow", 0, 175, "Drawn, then lowered", { id: "orange", at: "left-hand" });
  hold("apple", 0, 88, "Balanced on Chase's cap", { id: "chase", at: "on-top" });
  act("ethan", 45, 88, {
    label: "Sprints in and plants between them",
    motion: "plant",
    pose: "arms-out",
    path: [
      { x: -1.9, z: 0.9 },
      { x: 0, z: 0.4 },
    ],
    facing: 0,
    sound: "Quick slapping footsteps and a squeak as he stops",
    pathNote: "From off-screen left, in front of Chase, to the middle of the aisle",
    motionNote: "Arrives at full speed and skids to a stop, settling back a touch (measured: most of the distance early)",
    timing: pace([], [1], ["snap"]),
  });
  act("ethan", 89, 175, { label: "Turns between them, gesturing", motion: "gesture", pose: "stand", facing: 0 });
  act("orange", 89, 175, { label: "Starts to lower his bow", motion: "idle", pose: "stand" });
  act("apple", 89, 224, {
    label: "Drops off the cap and rolls to camera",
    motion: "fall",
    pose: "stand",
    path: [
      { x: -0.7, z: 0.5, y: 0 },
      { x: -0.4, z: 2.2, y: 0 },
      { x: -0.1, z: 3.4, y: 0 },
    ],
    sound: "A light tap on tile, then a soft roll",
    timing: pace([], [1], ["ease-out"]),
  });
  act("orange", 176, 264, { label: "Hesitates, hand to his head", motion: "shrug", pose: "hand-to-head" });
  act("ethan", 176, 264, { label: "Answers, turns to Chase", motion: "turn", pose: "stand", facing: -90 });
  act("chase", 265, 339, { label: "Hand on hip, waves Ethan off", motion: "gesture", pose: "hand-on-hip", facing: 90 });
  act("ethan", 340, 424, { label: "Opens his hands, gestures between them", motion: "talk", pose: "stand", facing: -90 });
  act("ethan", 425, 507, { label: "Spreads his arms and gathers them in", motion: "gather", pose: "arms-out", facing: 0 });
  act("chase", 425, 507, { label: "Gets drawn into the huddle", motion: "walk", pose: "stand", path: [{ x: -0.55, z: 0.3 }], facing: 30 });
  act("orange", 425, 507, { label: "Gets drawn into the huddle", motion: "walk", pose: "stand", path: [{ x: 0.55, z: 0.3 }], facing: -30 });
  act("chase", 508, 594, { label: "Leans back, throws up a hand", motion: "protest", pose: "stand" });
  act("orange", 508, 594, { label: "Slumps, mouth open", motion: "slump", pose: "slump" });
  act("ethan", 508, 594, { label: "Grins and announces the montage", motion: "point", pose: "point" });
  shot(0, 264, cam("C1", ["chase", "orange"], "full", { size: "wide", height: "low", lens: 20 }));
  shot(265, 339, cam("C5", ["chase"], "upper", { shoulder: "right", height: "low" }, "ethan"));
  shot(340, 424, cam("C5", ["ethan"], "upper", { shoulder: "left", height: "low" }, "chase"));
  shot(
    425,
    594,
    cam("C1", ["ethan", "chase", "orange"], "full", {
      size: "wide",
      height: "low",
      lens: 20,
      motion: "dolly-in",
      motionAmount: 0.85,
      endFocus: { subjectIds: ["ethan", "chase", "orange"], part: "upper" },
      // Measured: a slow drift to 44%, the push between 44% and 79%, then it holds.
      timing: pace([0.44, 0.79], [0.3, 1, 0], ["linear", "smooth", "linear"]),
    }),
  );

  /* 2 · Montage — Workbench (S05) */
  act("orange", 595, 639, { label: "Lifts the can, happy noises", motion: "gesture", pose: "sit" });
  hold("can", 595, 639, "In the Orange Scientist's hand", { id: "orange", at: "right-hand" });
  act("ethan", 640, 687, { label: "Reaches in and takes the can; sets down a pale blue bottle", motion: "take", pose: "stand", facing: -150 });
  hold("can", 640, 753, "Confiscated", { id: "ethan", at: "right-hand" });
  act("orange", 640, 687, { label: "Reaches after it, then sags", motion: "reach", pose: "sit-reach", motionKeys: [0.5], sections: [{ motion: "reach", pose: "sit-reach" }, { motion: "slump", pose: "sit" }] });
  act("ethan", 688, 716, { label: "Slides along the counter to Chase", motion: "walk", pose: "stand", path: [{ x: -0.2, z: 0.6 }], facing: -150, timing: pace([], [1], ["smooth"]) });
  act("chase", 595, 716, { label: "Plays the handheld device", motion: "type", pose: "sit" });
  hold("device", 595, 716, "In Chase's hands", { id: "chase", at: "both-hands" });
  act("ethan", 717, 753, { label: "Leans in and takes the device", motion: "take", pose: "stand", facing: -150 });
  hold("device", 717, 753, "Confiscated", { id: "ethan", at: "left-hand" });
  act("chase", 717, 753, { label: "Reaches after him, sinks back", motion: "reach", pose: "sit-reach", motionKeys: [0.5], sections: [{ motion: "reach", pose: "sit-reach" }, { motion: "slump", pose: "sit" }] });
  shot(
    595,
    753,
    cam("C2", ["orange"], "upper", {
      size: "medium",
      height: "low",
      motion: "truck-left",
      motionAmount: 0.55,
      endFocus: { subjectIds: ["chase"], part: "upper" },
      timing: pace([0.58, 0.77], [0, 1, 0], ["linear", "smooth", "linear"]),
    }),
  );

  /* 3 · Montage — Timeout Shelf (S06) */
  hold("ts-device", 754, 768, "Slid onto the top shelf", { id: "ethan", at: "right-hand" });
  act("ethan", 754, 772, { label: "Slides the device onto the shelf", motion: "place", pose: "stand", facing: -150 });
  act("lock", 773, 808, { label: "Red lock grid lights up: TIMEOUT SHELF", motion: "idle", pose: "stand", sound: "A digital lock chirp and hum" });
  shot(754, 808, cam("C2", ["ts-cab"], "full", { size: "medium", height: "eye", motion: "dolly-out", motionAmount: 0.6, timing: pace([0.35], [0, 1], ["linear", "ease-out"]) }));

  /* 4 · Escalation — Table tennis (S07–S11) */
  for (const [o, who] of [
    ["paddle-c", "chase"],
    ["paddle-o", "orange"],
    ["paddle-f", "fridgebot"],
  ] as const)
    hold(o, 809, 1019, "Paddle in hand", { id: who, at: "right-hand" });
  act("orange", 809, 894, { label: "Calls out, mid-rally", motion: "swing", pose: "ready" });
  act("chase", 809, 894, { label: "Plays, paddle raised", motion: "swing", pose: "ready" });
  act("fridgebot", 809, 894, { label: "Returns the ball", motion: "swing", pose: "ready" });
  act("ball", 809, 875, {
    label: "Bounces across the table",
    motion: "idle",
    pose: "stand",
    path: [
      { x: 0.8, z: 0.2, y: 0.78 },
      { x: -0.4, z: 0, y: 1.35 },
      { x: -1.1, z: -0.1, y: 0.78 },
      { x: -0.2, z: 0.25, y: 1.5 },
      { x: 0.1, z: 0.5, y: 1.25 },
    ],
    sound: "Quick ping-pong clicks",
  });
  act("ethan", 860, 875, { label: "Darts in to the net", motion: "run", pose: "stand", path: [{ x: 0, z: 1.05 }], facing: 0, timing: pace([], [1], ["snap"]) });
  hold("ball", 876, 1019, "Caught", { id: "ethan", at: "right-hand" });
  act("ethan", 876, 894, { label: "Snaps a hand out and catches the ball", motion: "catch", pose: "stand" });
  act("ethan", 895, 934, { label: "Holds the ball out, the game stops", motion: "idle", pose: "reach" });
  act("ethan", 935, 1019, { label: "Hand on hip, looks across at the robot", motion: "idle", pose: "hand-on-hip", facing: 90 });
  act("chase", 895, 1019, { label: "Freezes mid-rally", motion: "idle", pose: "stand" });
  act("orange", 895, 1019, { label: "Freezes mid-rally", motion: "idle", pose: "stand" });
  act("fridgebot", 895, 1019, { label: "Stares back, eye glowing", motion: "idle", pose: "stand" });
  shot(809, 875, cam("C1", ["chase", "orange"], "full", { size: "wide", height: "low", motion: "arc-left", motionAmount: 0.35, timing: pace([], [1], ["linear"]) }));
  shot(876, 894, cam("C3", ["ethan"], "hands", { size: "extreme-close", height: "eye" }));
  // A free camera so the pull-back ends on a centred master (Measured: 76% of the move lands in the first 10% of the shot).
  shot(
    895,
    934,
    cam("C6", ["ethan"], "upper", {
      lens: 24,
      path: [
        { x: 0, y: 1.1, z: 2.3 },
        { x: 0, y: 0.9, z: 7.2 },
      ],
      timing: pace([], [1], ["snap"]),
    }),
  );
  shot(935, 972, cam("C5", ["ethan"], "upper", { shoulder: "right", height: "eye" }, "fridgebot"));
  shot(973, 1019, cam("C5", ["fridgebot"], "upper", { shoulder: "left", height: "eye" }, "ethan"));

  /* 5 · Escalation — Pool (S12) */
  act("orange", 1020, 1058, { label: "Crouches on the board and springs", motion: "spring", pose: "crouch" });
  act("orange", 1059, 1098, {
    label: "Sails over the pool, flailing",
    motion: "flail",
    pose: "stand",
    path: [
      { x: 2.4, z: -1.4, y: 4.8 },
      { x: 0.9, z: -0.6, y: 4.0 },
      { x: 0, z: 0, y: 0 },
    ],
    facing: -90,
    // Measured: rising with falling speed to the apex, a short hang, then an accelerating fall.
    timing: pace([0.4], [1, 1], ["ease-out", "ease-in"]),
    sound: "Board twang, then a long cry",
  });
  act("orange", 1099, 1142, { label: "Hits the tiles and lies sprawled", motion: "lie", pose: "lie", sound: "A flat slap on tile" });
  act("ethan", 1020, 1142, { label: "Stands in the octagonal doorway", motion: "idle", pose: "stand" });
  shot(
    1020,
    1142,
    cam("C6", ["orange", "ethan"], "full", {
      lens: 24,
      path: [
        { x: 0, y: 1.6, z: 8.5 },
        { x: 0, y: 1.45, z: 6.8 },
      ],
      // A quick push in over the first 6% of the shot, then it holds.
      timing: pace([0.06], [1, 0], ["snap", "linear"]),
    }),
    {
      grade:
        "As he springs, glowing blocks trace an octagonal opening in the far wall with Ethan standing inside it; bright tiles spread out of it and build a floor and walls over the pool, and by the landing the pool deck has become a brown tiled chamber (as in the look picture).",
      refUrl: `${IMG}/tiled-chamber.webp`,
    },
  );

  /* 6 · Back to work — Workbench (S13) */
  act("chase", 1143, 1203, { label: "Types on the laptop", motion: "type", pose: "sit" });
  act("orange", 1143, 1299, { label: "Lifts and tilts the glowing glassware", motion: "tinker", pose: "stand" });
  hold("flask", 1143, 1445, "In the Orange Scientist's hands", { id: "orange", at: "both-hands" });
  act("chase", 1204, 1299, { label: "Looks up, gestures to himself", motion: "talk", pose: "sit" });
  act("orange", 1300, 1367, { label: "Turns to Chase and answers", motion: "talk", pose: "stand", facing: -60 });
  act("chase", 1300, 1445, { label: "Listens, unimpressed", motion: "idle", pose: "sit" });
  act("ethan", 1300, 1367, { label: "Pushes the cart into view", motion: "push", pose: "stand", path: [{ x: 4.5, z: -1.6 }], facing: -90, timing: pace([], [1], ["ease-out"]) });
  act("cart", 1300, 1367, { label: "Rolls in behind the bench", motion: "idle", pose: "stand", path: [{ x: 3.6, z: -1.6 }], timing: pace([], [1], ["ease-out"]), sound: "Squeaky cart wheels" });
  act("fridgebot", 1300, 1367, { label: "Rides in the boxes, claw sticking up", motion: "idle", pose: "slump", path: [{ x: 3.6, z: -1.6 }], timing: pace([], [1], ["ease-out"]) });
  act("ethan", 1368, 1445, { label: "Calls out and points", motion: "point", pose: "point", facing: -100 });
  act("orange", 1368, 1445, { label: "Keeps handling the glassware", motion: "tinker", pose: "stand", facing: 0 });
  // Masters frame the workbench itself, so the camera stays square to the set whoever turns.
  shot(1143, 1445, cam("C1", ["wb-counter"], "full", { size: "extreme-wide", height: "low", lens: 24 }));

  /* 7 · Reveal and reversal — Workbench (S14–S18) */
  act("chase", 1446, 1493, { label: "Turns, recoils, hands up", motion: "startle", pose: "hands-up", facing: 100 });
  act("orange", 1446, 1493, { label: "Turns, recoils, hands up", motion: "startle", pose: "hands-up", facing: 105 });
  act("fridgebot", 1446, 1679, { label: "Slumped in the boxes, delivers his lines", motion: "talk", pose: "slump" });
  act("ethan", 1578, 1679, { label: "Spreads his hands and explains", motion: "talk", pose: "arms-out", facing: -100 });
  act("chase", 1494, 1728, { label: "Faces Ethan", motion: "idle", pose: "stand", facing: 100 });
  act("orange", 1494, 1728, { label: "Faces Ethan", motion: "idle", pose: "stand", facing: 105 });
  act("fridgebot", 1680, 1711, { label: "Raises a prong", motion: "point", pose: "point" });
  act("ethan", 1712, 1728, { label: "Wags a scolding finger", motion: "wag", pose: "stand", facing: 75 });
  shot(1446, 1493, cam("C5", ["chase", "orange"], "upper", { shoulder: "left", motion: "truck-left", motionAmount: 0.2 }, "fridgebot"));
  shot(1494, 1577, cam("C2", ["fridgebot"], "upper", { size: "medium", height: "low" }));
  shot(1578, 1632, cam("C1", ["wb-counter"], "full", { size: "extreme-wide", height: "low", lens: 24 }));
  shot(1633, 1679, cam("C5", ["ethan"], "upper", { shoulder: "right", height: "low" }, "fridgebot"));
  shot(1680, 1728, cam("C5", ["fridgebot"], "upper", { shoulder: "right" }, "ethan"));

  /* 8 · Cliffhanger — Workbench, open aisle (S19) */
  act("ethan", 1729, 1757, { label: "Wheels the cart out of frame", motion: "push", pose: "stand", path: [{ x: -5, z: 2.2 }], facing: -90, timing: pace([], [1], ["linear"]) });
  act("cart", 1729, 1757, { label: "Rolls out left", motion: "idle", pose: "stand", path: [{ x: -5.8, z: 2.2 }], timing: pace([], [1], ["linear"]) });
  act("fridgebot", 1729, 1757, { label: "Carted off in the boxes", motion: "idle", pose: "slump", path: [{ x: -5.8, z: 2.2 }], timing: pace([], [1], ["linear"]) });
  act("orange", 1758, 1786, { label: "Glances down, brings his hands together", motion: "tinker", pose: "stand" });
  act("orange", 1787, 1848, { label: "Holds out the crackling gadget", motion: "reach", pose: "reach" });
  hold("gadget", 1758, 1902, "Glowing in the Orange Scientist's hand", { id: "orange", at: "right-hand" });
  act("chase", 1787, 1902, { label: "Holds out a stopping hand", motion: "stop", pose: "stop-hand" });
  act("orange", 1849, 1902, { label: "Draws the gadget back to his chest", motion: "idle", pose: "stand" });
  shot(1729, 1902, cam("C1", ["chase", "orange"], "full", { size: "wide", height: "low", lens: 22 }), {
    grade: "From 59 s the gadget glows red-orange with flickering pink electric arcs, lighting his coat and the floor.",
  });
  sfx(1787, 1902, "Electric crackle and hum from the gadget");

  /* End card */
  shot(1903, 1919, cam("C1", [], "full"));

  // Beats: one per script beat (one set each), with the opening marks.
  const marks: Record<string, Record<string, Mark>> = {
    hook: {
      chase: { x: -0.8, z: 0, facing: 90 },
      orange: { x: 0.8, z: 0, facing: -90 },
      ethan: { x: -4.6, z: 0.6, facing: 90 },
      apple: { x: -0.8, z: 0, facing: 0 },
      bow: { x: 0.8, z: 0, facing: -90 },
    },
    montage: {
      orange: { x: 1, z: -0.9, facing: 0 },
      chase: { x: -1, z: -0.9, facing: 0 },
      ethan: { x: 1.9, z: 0.5, facing: -150 },
      can: { x: 1.2, z: 0.1, facing: 0 },
      device: { x: -1, z: 0.2, facing: 0 },
    },
    shelf: { ethan: { x: 0.95, z: 0.55, facing: -150 }, "ts-device": { x: 0.9, z: 0.3, facing: 0 }, lock: { x: 0, z: -0.45, facing: 0 } },
    pingpong: {
      chase: { x: -1.9, z: -0.45, facing: 90 },
      orange: { x: -1.9, z: 0.45, facing: 90 },
      fridgebot: { x: 2, z: 0, facing: -90 },
      ethan: { x: 1.4, z: 3.2, facing: -30 },
      ball: { x: 1.6, z: 0, y: 1.1, facing: 0 },
    },
    pool: { orange: { x: 3.4, z: -1.9, y: 3.66, facing: -90 }, ethan: { x: 0, z: -2.9, facing: 0 } },
    work: {
      chase: { x: -1, z: -0.9, facing: 0 },
      orange: { x: 0.9, z: -0.8, facing: 0 },
      ethan: { x: 5.4, z: -1.6, facing: -90 },
      cart: { x: 4.6, z: -1.6, facing: 0 },
      fridgebot: { x: 4.6, z: -1.6, y: 0.84, facing: -100 },
      flask: { x: 1.5, z: 0.1, facing: 0 },
    },
    reveal: {
      chase: { x: -1, z: -0.9, facing: 0 },
      orange: { x: 0.9, z: -0.8, facing: 0 },
      ethan: { x: 2.5, z: -0.9, facing: -100 },
      cart: { x: 3.6, z: -1.6, facing: 0 },
      fridgebot: { x: 3.6, z: -1.6, y: 0.84, facing: -100 },
    },
    cliff: {
      chase: { x: -0.7, z: 0.9, facing: 70 },
      orange: { x: 0.8, z: 0.9, facing: -70 },
      ethan: { x: 1.6, z: 2.2, facing: -90 },
      cart: { x: 0.8, z: 2.2, facing: 0 },
      fridgebot: { x: 0.8, z: 2.2, y: 0.84, facing: -90 },
      gadget: { x: 0.8, z: 0.6, facing: 0 },
    },
    card: {},
  };
  const looks: Record<string, Look | undefined> = {
    pingpong: { lighting: "Darkened lab after hours: the table glows blue along its edges, turquoise pillar glow, a red ceiling lamp, glossy reflections" },
    pool: { lighting: "Bright midday sun, clear blue sky, sparkling water", grade: "The Orange Scientist wears only lime-green swim trunks: bare orange torso, no lab coat." },
    card: { lighting: "Black", grade: "A plain black card, no characters." },
  };
  const beats: Beat[] = script.map((b) => {
    const blocks = b.scenes.flatMap((s) => s.blocks);
    return {
      id: `beat-${b.id}`,
      title: b.title,
      sequence: b.sequence,
      start: Math.min(...blocks.map((x) => x.start)),
      end: Math.max(...blocks.map((x) => x.end)),
      color: b.color,
      environmentId: b.scenes[0].environmentId,
      marks: marks[b.id] ?? {},
      ...(looks[b.id] ? { look: looks[b.id] } : {}),
    };
  });
  const used = new Set(clips.map((c) => c.trackId));
  const timeline: Timeline = { duration: 64, beats, tracks: tracks.filter((t) => t.group !== "object" || used.has(t.id)), clips };

  const now = new Date().toISOString();
  return {
    id: "sample-lab-short",
    version: 1,
    sampleVersion: LAB_SAMPLE_VERSION,
    title: "Lab Short",
    type: "skit",
    aspect: "9:16",
    idea: "A manager tries to get two distracted scientists back to work in a lab that doubles as their playground.",
    createdAt: now,
    updatedAt: now,
    phase: "timeline",
    approved: { script: true, cast: true, environment: true },
    story: {
      logline: "A relentlessly cheerful manager confiscates every distraction from two scientists, until their robot colleague turns out to be the worst offender.",
      premise:
        "Ethan tries to get two distracted scientists back to work in a lab that doubles as their playground. Every diversion gives him something new to shut down. The immediate stakes are company time and power, while the last exchange shows that the pair are already plotting their next move.",
      tone: "Snappy workplace comedy",
      charactersOverview:
        "Ethan is the green, three-eyed workplace authority who redirects the scientists and removes distractions. Chase is the blue, cap-wearing scientist who resists Ethan and calls himself the personality hire. The Orange Scientist is Chase's playmate and colleague. Fridge Bot is their single-eyed robot colleague and table-tennis opponent.",
      environmentsOverview:
        "Lab Floor has a glossy central aisle beneath a checkerboard ceiling. Lab Workbench has chairs, a stickered laptop and glowing glassware, with the lift on the back wall. Timeout Shelf is a white cabinet with a red digital lock. Lab Table Tennis Area is the darkened lab with an illuminated blue table. Pool Deck has palms and a raised diving board, and turns into a tiled chamber. End Card is the closing black graphic.",
    },
    outline: [
      { id: "o1", sequence: "01 The Intervention", beat: "Hook", summary: "Ethan steps into the apple-and-arrow stunt and challenges their use of company time. Chase objects. Ethan pulls the pair together and cues a work montage." },
      { id: "o2", sequence: "02 The Montage", beat: "Montage Setup", summary: "A drink and a handheld device are confiscated and locked away." },
      { id: "o3", sequence: "02 The Montage", beat: "Escalation", summary: "Ethan stops a table-tennis game and interrupts a dive that ends on tile." },
      { id: "o4", sequence: "03 Back in the Lab", beat: "Back to Work", summary: "The scientists work and trade insults until Ethan calls for the elevator." },
      { id: "o5", sequence: "03 Back in the Lab", beat: "Reveal and Reversal", summary: "Fridge Bot turns up in a box for mining Bitcoin on company power and calls it worth it." },
      { id: "o6", sequence: "03 Back in the Lab", beat: "Cliffhanger", summary: "The Orange Scientist activates a device. Chase stops him and hints at another plan." },
    ],
    script,
    style: labStyle(),
    characters,
    environments,
    timeline,
    render: {
      chunk: 10,
      model: "minimax",
      genModel: "h3-lite-480",
      segments: [],
      texts: [{ id: "card", start: F(1903), end: 64, text: "PART 3\nNEXT WEEK", position: "center", style: "title", color: "#7ab82b" }],
    },
  };
}

/* ───────────────────────── Offline generator ───────────────────────── */

function titleFrom(idea: string): string {
  const words = idea
    .replace(/[^\p{L}\p{N}\s'-]/gu, "")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^(the|and|who|that|with|about|from|into|their|there|this|when|where|what)$/i.test(w))
    .slice(0, 3);
  const t = words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" ");
  return t || "Untitled Story";
}

/** A believable three-beat draft built from the idea text. Used when AI is not configured. */
export function offlineDraft(idea: string, type: VideoType, aspect: Aspect): Project {
  const title = titleFrom(idea);
  const hero: Character = {
    id: "maya",
    name: "Maya",
    color: CHARACTER_COLORS[0],
    role: "Protagonist",
    description: `A determined maker at the centre of: ${idea}`,
    appearance: "Short curly hair, mint-green jacket, round glasses, sneakers.",
    personality: "Curious, stubborn, quick to laugh.",
    want: "Pull off the plan before anyone notices.",
    need: "To accept help.",
    flaw: "Does everything alone.",
    arc: "From lone tinkerer to team captain.",
    voice: "Warm, quick, slightly breathless when excited.",
    ttsVoice: "coral",
    prompt: "a young woman with short curly hair, round glasses and a mint-green jacket, stylised 3D animation",
    blockout: { kind: "humanoid", height: 1.65, build: "slim", head: "sphere", body: "capsule", color: CHARACTER_COLORS[0], accent: "#ffffff", eyes: 2 },
  };
  const side: Character = {
    id: "bolt",
    name: "Bolt",
    color: CHARACTER_COLORS[1],
    role: "Sidekick",
    description: "A boxy helper robot with more confidence than battery.",
    appearance: "Sky-blue boxy body, one antenna, wide screen face with pixel eyes.",
    personality: "Literal, loyal, dramatic.",
    want: "To be useful.",
    need: "To be told it already is.",
    flaw: "Takes every instruction literally.",
    arc: "From gadget to friend.",
    voice: "Clipped robotic tone that cracks with emotion.",
    ttsVoice: "echo",
    prompt: "a small sky-blue boxy robot with an antenna and a screen face with pixel eyes, stylised 3D animation",
    blockout: { kind: "robot", height: 1.1, build: "stocky", head: "box", body: "box", color: CHARACTER_COLORS[1], accent: "#ffb020", eyes: 2 },
  };
  const envA: Environment = {
    id: "workshop",
    name: "Workshop",
    description: "A cluttered garage workshop with a long workbench, pegboard tools and a big roll-up door.",
    mood: "warm, hopeful",
    lighting: "Golden late-afternoon sun through the roll-up door, practical desk lamp",
    prompt: "a cosy cluttered garage workshop with a long workbench, pegboard of tools and a half-open roll-up door, golden light",
    size: [10, 10],
    floorColor: "#e7e0d6",
    skyColor: "#fff6e5",
    objects: [
      obj("ws-bench", "Workbench", "box", [0, 0.45, -2], [3.2, 0.9, 0.9], "#b7794b"),
      obj("ws-peg", "Pegboard", "box", [0, 1.6, -2.6], [3, 1.4, 0.06], "#d6b38a"),
      obj("ws-door", "Roll-up door", "box", [3.8, 1.5, -1], [0.1, 3, 3], "#94a3b8"),
      obj("ws-lamp", "Desk lamp", "cone", [-1, 1.1, -2], [0.25, 0.3, 0.25], "#ffb020"),
      obj("gadget", "Gadget", "sphere", [0.4, 1.05, -2], [0.25, 0.25, 0.25], "#ff7a59", { animated: true, description: "The invention at the heart of the story" }),
    ],
  };
  const envB: Environment = {
    id: "street",
    name: "Street",
    description: "A sunny neighbourhood street with parked cars, a lamp post and a crowd gathering.",
    mood: "bright, buzzing",
    lighting: "High sun, crisp shadows",
    prompt: "a sunny suburban street with parked cars, a lamp post and neighbours gathering on the pavement",
    size: [16, 12],
    floorColor: "#cbd5e1",
    skyColor: "#e0f2fe",
    objects: [
      obj("st-car", "Parked car", "box", [-4, 0.6, -2], [3.8, 1.2, 1.7], "#ef4444"),
      obj("st-lamp", "Lamp post", "cylinder", [3, 2, -2.5], [0.12, 4, 0.12], "#334155"),
      obj("st-hedge", "Hedge", "box", [0, 0.5, -4], [10, 1, 0.8], "#4ade80"),
      obj("st-tree", "Tree", "sphere", [5, 2.6, -4], [2, 2, 2], "#22c55e"),
    ],
  };
  const script: ScriptBeat[] = [
    {
      id: "b1",
      sequence: "01 Setup",
      title: "Hook",
      summary: `Maya is seconds away from finishing the gadget — ${idea.slice(0, 140)}`,
      color: BEAT_COLORS[0],
      scenes: [
        {
          id: "b1s1",
          environmentId: "workshop",
          blocks: [
            { id: "x1", kind: "action", start: 0, end: 3, text: "Wide on the workshop. Maya hunches over the workbench, tightening the last screw on the glowing gadget." },
            { id: "x2", kind: "action", start: 3, end: 6, text: "Bolt rolls in from the left, carrying far too many tools, and stops beside Maya." },
            { id: "x3", kind: "dialogue", start: 3.2, end: 5.8, characterIds: ["bolt"], delivery: "proudly, dropping a wrench", text: "I brought every tool. Every. Single. One." },
            { id: "x4", kind: "action", start: 6, end: 9, text: "Maya turns to Bolt and points at the gadget, eyes wide." },
            { id: "x5", kind: "dialogue", start: 6.2, end: 8.8, characterIds: ["maya"], delivery: "whispering, thrilled", text: "Don't move. I think it's actually working." },
          ],
        },
      ],
    },
    {
      id: "b2",
      sequence: "02 Trouble",
      title: "Turn",
      summary: "The gadget gets loose and takes off down the street.",
      color: BEAT_COLORS[1],
      scenes: [
        {
          id: "b2s1",
          environmentId: "street",
          blocks: [
            { id: "y1", kind: "action", start: 9, end: 12, text: "The Gadget bursts through the roll-up door and zips along the street. Maya runs after it." },
            { id: "y2", kind: "dialogue", start: 9.5, end: 11.5, characterIds: ["maya"], delivery: "shouting, running", text: "No, no, no — come back!" },
            { id: "y3", kind: "action", start: 12, end: 15, text: "Bolt jumps onto the hedge and reaches out as the Gadget arcs over the parked car." },
          ],
        },
      ],
    },
    {
      id: "b3",
      sequence: "03 Payoff",
      title: "Payoff",
      summary: "Teamwork lands the catch.",
      color: BEAT_COLORS[2],
      scenes: [
        {
          id: "b3s1",
          environmentId: "street",
          blocks: [
            { id: "z1", kind: "action", start: 15, end: 18, text: "Bolt catches the Gadget and tosses it to Maya, who catches it and falls onto the pavement, laughing." },
            { id: "z2", kind: "dialogue", start: 15.5, end: 17.8, characterIds: ["bolt"], delivery: "deadpan", text: "Was that useful?" },
            { id: "z3", kind: "dialogue", start: 18, end: 20, characterIds: ["maya"], delivery: "laughing, out of breath", text: "That was perfect." },
            { id: "z4", kind: "action", start: 18, end: 20, text: "Maya celebrates with Bolt as neighbours gather in the background." },
          ],
        },
      ],
    },
  ];
  const characters = [hero, side];
  const environments = [envA, envB];
  const now = new Date().toISOString();
  return {
    id: uid("p"),
    version: 1,
    title,
    type,
    aspect,
    idea,
    createdAt: now,
    updatedAt: now,
    phase: "script",
    approved: {},
    story: {
      logline: `${title}: a maker and her literal-minded robot chase down an invention that refuses to sit still.`,
      premise: idea,
      tone: type === "skit" ? "Fast physical comedy" : "Warm adventure with comic beats",
      charactersOverview: "Maya is the stubborn maker at the centre of the story. Bolt is her boxy robot helper who takes every instruction literally.",
      environmentsOverview: "Workshop is a cluttered garage with golden light. Street is a sunny neighbourhood road where the chase plays out.",
    },
    outline: script.map((b, i) => ({ id: `o${i + 1}`, sequence: b.sequence, beat: b.title, summary: b.summary })),
    script,
    style: {
      name: "Bright toy-box 3D",
      look: "Stylised 3D animation with soft rounded shapes, saturated colours and gentle depth of field.",
      palette: ["#7ab82b", "#3ba7f5", "#ff7a59", "#ffb020", "#f8fafc"],
      lighting: "Warm key light, cool fill, soft shadows.",
      lens: "24mm wides, 35–50mm coverage.",
      references: "Feature-animation shorts.",
      prompt: "Stylised 3D animated short, soft rounded toy-like characters, saturated warm palette, soft global illumination, gentle depth of field, expressive comedic acting.",
    },
    characters,
    environments,
    timeline: { duration: 0, beats: [], tracks: [], clips: [] },
    render: { chunk: 10, model: "generic", segments: [] },
  };
}
