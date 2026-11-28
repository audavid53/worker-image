// Seed content: the "Lab Short" reference (first two beats in full detail) and an offline generator
// used when no OPENAI_API_KEY is configured, so every stage can be exercised without spending credits.
import { buildTimeline } from "./build-timeline";
import { defaultParams } from "./camera";
import type {
  ActionClip,
  Aspect,
  Character,
  Environment,
  Project,
  SceneObject,
  ScriptBeat,
  ScriptBlock,
  ShotClip,
  StyleCard,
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

function labCharacters(): Character[] {
  return [
    {
      id: "ethan",
      name: "Ethan",
      color: "#7ab82b",
      role: "Workplace authority",
      description: "The green, three-eyed manager who redirects the scientists and removes distractions.",
      appearance: "Lime-green skin, three eyes in a row, rounded square head, crisp white lab coat over a teal shirt.",
      personality: "Upbeat, relentless, passive-aggressively cheerful.",
      want: "Get the scientists to do real work on company time.",
      need: "To admit that the play is where their best ideas come from.",
      flaw: "Treats every distraction as a threat to be confiscated.",
      arc: "From policing fun to grudgingly recognising its value (left open by the cliffhanger).",
      voice: "Bright, fast, game-show-host energy with a manager's polish.",
      ttsVoice: "verse",
      prompt: "a cheerful lime-green alien manager with three eyes in a row, rounded square head, white lab coat, chunky stylised 3D proportions",
      blockout: { kind: "humanoid", height: 1.75, build: "average", head: "box", body: "capsule", color: "#7ab82b", accent: "#ffffff", eyes: 3 },
    },
    {
      id: "chase",
      name: "Chase",
      color: "#3ba7f5",
      role: "Scientist",
      description: "The blue, cap-wearing scientist who resists Ethan and calls himself the personality hire.",
      appearance: "Sky-blue skin, backwards red cap, white lab coat with rolled sleeves, sneakers.",
      personality: "Cocky, lazy, quick with an insult.",
      want: "Keep playing and never work.",
      need: "To earn the title he gives himself.",
      flaw: "All attitude, no follow-through.",
      arc: "Plots a comeback — 'I have a better idea'.",
      voice: "Laid-back drawl, sarcastic, slightly nasal.",
      ttsVoice: "ash",
      prompt: "a sky-blue cartoon scientist wearing a backwards red cap and a white lab coat with rolled sleeves, chunky stylised 3D proportions",
      blockout: { kind: "humanoid", height: 1.7, build: "slim", head: "sphere", body: "box", color: "#3ba7f5", accent: "#ef4444", eyes: 2 },
    },
    {
      id: "orange",
      name: "Orange Scientist",
      color: "#ff9f1c",
      role: "Scientist, Chase's playmate",
      description: "Chase's playmate and colleague; game for any stunt.",
      appearance: "Bright orange skin, round goggles on his forehead, white lab coat, green swim trunks in the pool scene.",
      personality: "Eager, gullible, easily delighted.",
      want: "Fun, right now.",
      need: "A friend who isn't a bad influence.",
      flaw: "Follows Chase anywhere.",
      arc: "Reaches for the glowing device — nearly starts the next mess.",
      voice: "High, excitable, lots of vocal noises.",
      ttsVoice: "ballad",
      prompt: "a round bright-orange cartoon scientist with goggles on his forehead and a white lab coat, chunky stylised 3D proportions",
      blockout: { kind: "humanoid", height: 1.6, build: "stocky", head: "sphere", body: "capsule", color: "#ff9f1c", accent: "#ffffff", eyes: 2 },
    },
    {
      id: "fridgebot",
      name: "Fridge Bot",
      color: "#8b6cf6",
      role: "Robot colleague",
      description: "Single-eyed robot colleague and table-tennis opponent, caught mining Bitcoin.",
      appearance: "White fridge-shaped body, one glowing orange eye, claw arms on telescopic rods.",
      personality: "Deadpan, melodramatic when cornered.",
      want: "Compute.",
      need: "Plausible deniability.",
      flaw: "Thinks Bitcoin is worth any price.",
      arc: "Boxed up, unrepentant: 'Worth!'.",
      voice: "Flat synthetic monotone that turns theatrical.",
      ttsVoice: "onyx",
      prompt: "a white fridge-shaped robot with a single glowing orange eye and claw arms, chunky stylised 3D proportions",
      blockout: { kind: "robot", height: 1.5, build: "stocky", head: "box", body: "box", color: "#f1f5f9", accent: "#ff7a1a", eyes: 1 },
    },
  ];
}

function labEnvironments(): Environment[] {
  return [
    {
      id: "lab-floor",
      name: "Lab Floor",
      description: "A glossy central aisle beneath a checkerboard ceiling, turquoise lab units on both sides.",
      mood: "bright, playful corporate",
      lighting: "Even overhead panel light, glossy floor reflections",
      prompt: "a bright stylised science lab with a long glossy white aisle, turquoise lab units on both sides and a black-and-white checkerboard ceiling",
      size: [10, 16],
      floorColor: "#e8f1f2",
      skyColor: "#f7fbff",
      objects: [
        obj("lf-unit-l", "Lab units (left)", "box", [-4, 0.9, -2], [1.2, 1.8, 9], "#2cc4c0"),
        obj("lf-unit-r", "Lab units (right)", "box", [4, 0.9, -2], [1.2, 1.8, 9], "#2cc4c0"),
        obj("lf-bench", "Bench island", "box", [0, 0.5, -6], [3, 1, 1.2], "#ffffff"),
        obj("lf-lamp", "Ceiling lamp", "cylinder", [0, 3.4, -1], [1.2, 0.1, 1.2], "#fff7cc"),
        obj("apple", "Apple", "sphere", [-1.6, 1.82, 0], [0.12, 0.12, 0.12], "#e11d48", { animated: true, description: "A shiny red apple balanced on Chase's cap" }),
        obj("bow", "Bow", "torus", [1.45, 1.2, 0], [0.5, 0.9, 0.08], "#7c4a1e", { animated: true, description: "A wooden recurve bow", rotation: [0, 90, 0] }),
      ],
    },
    {
      id: "lab-bench",
      name: "Lab Workbench",
      description: "Chairs, a sticker-covered laptop and glowing glassware along a long counter.",
      mood: "cosy, cluttered",
      lighting: "Warm desk lamps with green and blue glow from the glassware",
      prompt: "a long white lab workbench with black office chairs, a sticker-covered laptop and glowing green and blue glassware",
      size: [8, 8],
      floorColor: "#eef2f7",
      skyColor: "#f5f9ff",
      objects: [
        obj("wb-counter", "Counter", "box", [0, 0.45, -0.9], [4.5, 0.9, 0.9], "#ffffff"),
        obj("wb-chair-1", "Chair (left)", "cylinder", [-1, 0.25, 0.2], [0.5, 0.5, 0.5], "#111827"),
        obj("wb-chair-2", "Chair (right)", "cylinder", [1, 0.25, 0.2], [0.5, 0.5, 0.5], "#111827"),
        obj("laptop", "Laptop", "box", [-1, 0.95, -0.9], [0.4, 0.04, 0.3], "#94a3b8", { animated: false }),
        obj("coke", "Coke can", "cylinder", [1, 0.98, -0.75], [0.07, 0.14, 0.07], "#dc2626", { animated: true, description: "A silver-and-red soda can" }),
        obj("device", "Handheld device", "box", [-1, 1.0, -0.6], [0.18, 0.03, 0.09], "#1f2937", { animated: true, description: "A dark handheld game device" }),
        obj("flask-g", "Green flask", "cone", [0.3, 1.05, -1], [0.14, 0.24, 0.14], "#22c55e"),
        obj("flask-b", "Blue flask", "cone", [0.6, 1.05, -1], [0.12, 0.22, 0.12], "#3b82f6"),
      ],
    },
    {
      id: "timeout-shelf",
      name: "Timeout Shelf",
      description: "A white cabinet with open shelves and a red digital lock that lights up across the opening.",
      mood: "deadpan punchline",
      lighting: "Clean cabinet light; red glow when the lock grid fires",
      prompt: "a white cabinet with open shelves holding a soda can, a handheld game device, a blue toy car and an orange fidget spinner, with a glowing red lock grid",
      size: [4, 4],
      floorColor: "#f1f5f9",
      skyColor: "#ffffff",
      objects: [
        obj("shelf-cab", "Cabinet", "box", [0, 1, -0.6], [1.6, 2, 0.5], "#ffffff"),
        obj("shelf-1", "Shelf (top)", "box", [0, 1.4, -0.45], [1.5, 0.04, 0.4], "#e2e8f0"),
        obj("shelf-2", "Shelf (bottom)", "box", [0, 0.8, -0.45], [1.5, 0.04, 0.4], "#e2e8f0"),
        obj("toycar", "Toy car", "box", [-0.3, 0.88, -0.45], [0.2, 0.1, 0.1], "#2563eb"),
        obj("spinner", "Fidget spinner", "torus", [0.35, 0.86, -0.45], [0.1, 0.1, 0.03], "#f97316"),
        obj("lock", "Lock display", "plane", [0, 1.2, -0.33], [1.4, 1.2, 1], "#ef4444", { animated: true, description: "A red glowing lock grid reading TIMEOUT SHELF" }),
      ],
    },
  ];
}

function labScript(): ScriptBeat[] {
  let k = 0;
  const A = (f0: number, f1: number, text: string): ScriptBlock => ({ id: `lb${++k}`, kind: "action", start: F(f0), end: F(f1 + 1), text });
  const D = (f0: number, f1: number, who: string[], delivery: string, text: string): ScriptBlock => ({ id: `lb${++k}`, kind: "dialogue", start: F(f0), end: F(f1 + 1), characterIds: who, delivery, text });
  const S = (f0: number, f1: number, text: string): ScriptBlock => ({ id: `lb${++k}`, kind: "sound", start: F(f0), end: F(f1 + 1), text });
  return [
    {
      id: "hook",
      sequence: "01 The Intervention",
      title: "Hook",
      summary: "Two scientists are in the middle of a bow-and-arrow stunt when Ethan steps between them and asks what they are doing with company time.",
      color: BEAT_COLORS[0],
      scenes: [
        {
          id: "hook-s1",
          environmentId: "lab-floor",
          blocks: [
            A(0, 57, "In a centred wide shot down the lab aisle, Chase balances a red apple on his cap on the left. The Orange Scientist faces him from the right with a bow raised and drawn. They count in unison."),
            D(1, 57, ["chase", "orange"], "counting together", "One. Two."),
            S(0, 88, "Bowstring tension creak"),
            A(58, 88, "Ethan rushes in from the left and plants himself between them with his feet wide and both arms out."),
            D(58, 88, ["ethan"], "stepping into the line of aim", "And three!"),
            A(89, 175, "The wide holds. Ethan turns between the two scientists, gesturing as the red apple drops and travels across the glossy tiles in front of them. The Orange Scientist starts to lower his bow."),
            D(89, 175, ["ethan"], "looking between them", "Okay, guys, is this the best use of company time?"),
            S(89, 175, "Light tap on tile, followed by a roll"),
            A(176, 264, "The Orange Scientist hesitates, bow down at his side, then raises a hand near his head. The apple settles in the foreground. Ethan answers and turns towards Chase."),
            D(176, 239, ["orange"], "hesitating", "Uhhh… yes?"),
            D(240, 264, ["ethan"], "turning to Chase", "No. Chase?"),
            A(265, 339, "Cut closer on Chase with Ethan's shoulder and hand large in the right foreground. Chase puts a hand on his hip and gestures towards Ethan, framed against the turquoise lab units."),
            D(270, 339, ["chase"], "gesturing towards Ethan", "I don't answer to corpo-wojack chuds."),
            A(340, 424, "Reverse past Chase's shoulder. Ethan faces him with the Orange Scientist behind and to the right. Ethan opens his hands, then turns and gestures between the scientists."),
            D(340, 424, ["ethan"], "addressing Chase", "Fun fact! You do! Now, let's see what happens…"),
            A(425, 507, "Cut back to the aisle wide as Ethan's line continues. He spreads his arms and draws the scientists in from both sides. They bunch together while the camera advances down the aisle, leaving the apple at the bottom of frame."),
            D(425, 507, ["ethan"], "bringing them together", "…when we put those big brains to work on some work!"),
            A(508, 594, "The camera closes in on the trio. Chase leans and throws up a hand, the Orange Scientist slumps with his mouth open, and Ethan stays between them, grinning as he announces the edit."),
            D(508, 535, ["orange"], "drooping", "Aww."),
            D(536, 565, ["chase"], "protesting", "Ugh, come on, bro."),
            D(566, 594, ["ethan"], "speaking over their protests", "Cue the montage!"),
          ],
        },
      ],
    },
    {
      id: "montage",
      sequence: "02 The Montage",
      title: "Montage Setup",
      summary: "Ethan starts confiscating distractions. The red lock display turns the shelf into a punch line and sets the pattern for the montage.",
      color: BEAT_COLORS[1],
      scenes: [
        {
          id: "montage-s1",
          environmentId: "lab-bench",
          blocks: [
            A(595, 639, "Hard cut to the Orange Scientist seated behind the workbench. He smiles, gestures and lifts a silver Coke can."),
            S(595, 639, "[happy noises]"),
            A(640, 687, "Ethan's green hand reaches in and takes the Coke can. The Orange Scientist reaches after it, then sags as Ethan brings a pale blue bottle into the shot and sets it on the counter."),
            D(640, 687, ["orange"], "reaching, then slumping", "Huh— awww."),
            A(688, 716, "The framing moves left along the counter to Chase. He sits in a black chair with his attention on a dark handheld device, gripping it in both hands."),
            A(717, 753, "Ethan leans in from the left and takes the handheld device. Chase reaches after him with both arms, then sinks back into his seat."),
            D(717, 753, ["chase"], "reaching after the device", "Awww, dude!"),
          ],
        },
        {
          id: "montage-s2",
          environmentId: "timeout-shelf",
          blocks: [
            A(754, 772, "Cut to the white shelves. The Coke can stands on the top shelf and Ethan's green hand slides the dark handheld device onto the same shelf. A blue toy car and orange fidget spinner sit below."),
            A(773, 808, "A red grid lights across the opening. The view pulls back to reveal the glowing words \"TIMEOUT SHELF\" and a padlock icon over the confiscated objects; the Lock display glows."),
            S(773, 808, "Electronic activation tone"),
          ],
        },
      ],
    },
  ];
}

function labStyle(): StyleCard {
  return {
    name: "Glossy toy-box 3D",
    look: "Stylised 3D animation with chunky, toy-like characters, bright saturated lab colours (turquoise, white, orange), glossy floors and comedic snap timing.",
    palette: ["#2cc4c0", "#ffffff", "#ff9f1c", "#7ab82b", "#3ba7f5", "#ef4444"],
    lighting: "Soft global illumination, bright overhead key, gentle rim light, reflective floors.",
    lens: "Wide 24mm masters, 35–50mm coverage, shallow depth of field on close-ups.",
    references: "Modern feature-animation comedy shorts; clean corporate sci-fi interiors.",
    prompt: "Stylised 3D animated comedy short, chunky toy-like characters with smooth plastic-like materials, bright saturated turquoise-white-orange lab palette, soft global illumination, glossy reflective floors, cinematic shallow depth of field, snappy comedic timing.",
  };
}

export function labShortProject(): Project {
  const characters = labCharacters();
  const environments = labEnvironments();
  const script = labScript();
  const timeline = buildTimeline({ script, characters, environments });
  const hook = timeline.beats[0];
  const montage = timeline.beats[1];
  // Blocking from the reference: Chase left, Orange right facing each other, Ethan enters from the left.
  hook.marks = {
    chase: { x: -1.6, z: 0, facing: 90 },
    orange: { x: 1.8, z: 0, facing: -90 },
    ethan: { x: -3.2, z: 2.4, facing: 90 },
    apple: { x: -1.6, z: 0, facing: 0 },
    bow: { x: 1.45, z: 0, facing: 90 },
  };
  montage.marks = {
    orange: { x: 1, z: 0.2, facing: 180 },
    chase: { x: -1, z: 0.2, facing: 180 },
    ethan: { x: 0, z: 1.4, facing: 180 },
    coke: { x: 1, z: -0.75, facing: 0 },
    device: { x: -1, z: -0.6, facing: 0 },
  };
  // Hand-place the key paths from "Motion Keys".
  const act = (subject: string, startS: number) =>
    timeline.clips.find((c): c is ActionClip => c.kind === "action" && c.subjectId === subject && Math.abs(c.start - startS) < 0.05);
  const enter = act("ethan", F(58));
  if (enter) {
    enter.start = F(45);
    enter.label = "Enter and block aim";
    enter.motion = "run";
    enter.pose = "arms-out";
    enter.path = [
      { x: -1.6, z: 1.6 },
      { x: 0, z: 0.4 },
    ];
    enter.facing = 0;
    enter.sound = "Quick footsteps as he enters the aisle";
    enter.pathNote = "Left side → aisle centre";
    enter.motionNote = "Quick entry → stop";
  }
  const huddleChase = act("chase", F(425));
  if (huddleChase) {
    huddleChase.label = "Move into huddle";
    huddleChase.motion = "walk";
    huddleChase.path = [{ x: -0.7, z: 0.3 }];
    huddleChase.facing = 20;
  }
  const huddleOrange = act("orange", F(425));
  if (huddleOrange) {
    huddleOrange.label = "Move into huddle";
    huddleOrange.motion = "walk";
    huddleOrange.path = [{ x: 0.75, z: 0.3 }];
    huddleOrange.facing = -20;
  }
  // Apple: drop off the cap and roll along the aisle (P01-01).
  timeline.clips = timeline.clips.filter((c) => !(c.kind === "action" && c.subjectId === "apple"));
  if (!timeline.tracks.some((t) => t.id === "t-apple")) timeline.tracks.push({ id: "t-apple", group: "object", label: "Apple", refId: "apple", color: "#ffb020" });
  timeline.clips.push({
    id: "apple-drop",
    kind: "action",
    trackId: "t-apple",
    subjectId: "apple",
    start: F(89),
    end: F(224),
    label: "Drop and roll",
    cue: "P01-01",
    motion: "fall",
    pose: "stand",
    sound: "Light tap on tile, followed by a roll",
    pathNote: "Chase's cap → aisle tiles → centre seam",
    motionNote: "Fall, make contact, then roll forward and ease to a stop",
    path: [
      { x: -1.2, z: 0.6 },
      { x: -0.4, z: 2.2 },
      { x: 0, z: 3.2 },
    ],
  });
  // Cameras from the "Camera Setup" sheet.
  const shots = timeline.clips.filter((c): c is ShotClip => c.kind === "shot" && c.start < hook.end);
  const set = (i: number, patch: Partial<ShotClip["params"]>, s?: number, e?: number) => {
    const shot = shots[i];
    if (!shot) return;
    shot.params = { ...shot.params, ...patch };
    if (s !== undefined) shot.start = s;
    if (e !== undefined) shot.end = e;
  };
  // S01 C1 wide on the trio 0–8.8s (merge first four action shots)
  set(0, { ...defaultParams("C1", { subjectIds: ["chase", "orange"], part: "full" }), size: "wide" }, 0, F(265));
  timeline.clips = timeline.clips.filter((c) => !(c.kind === "shot" && c.start > 0.01 && c.start < F(264)));
  const rest = timeline.clips.filter((c): c is ShotClip => c.kind === "shot" && c.start >= F(264) && c.start < hook.end);
  const patch = (i: number, p: ShotClip["params"]) => rest[i] && (rest[i].params = p);
  patch(0, { ...defaultParams("C5", { subjectIds: ["chase"], part: "upper" }, "ethan"), shoulder: "right", frame: "left" });
  patch(1, { ...defaultParams("C5", { subjectIds: ["ethan"], part: "upper" }, "chase"), shoulder: "left" });
  patch(2, { ...defaultParams("C1", { subjectIds: ["ethan", "chase", "orange"], part: "full" }), motion: "dolly-in", motionAmount: 0.7, endFocus: { subjectIds: ["ethan", "chase", "orange"], part: "upper" } });
  patch(3, { ...defaultParams("C2", { subjectIds: ["ethan", "chase", "orange"], part: "upper" }), angle: "front", motion: "dolly-in", motionAmount: 0.4 });
  // renumber
  let no = 0;
  timeline.clips
    .filter((c): c is ShotClip => c.kind === "shot")
    .sort((a, b) => a.start - b.start)
    .forEach((s) => (s.shotId = `S${String(++no).padStart(2, "0")}`));

  const now = new Date().toISOString();
  return {
    id: "sample-lab-short",
    version: 1,
    title: "Lab Short",
    type: "skit",
    aspect: "16:9",
    idea: "A manager tries to get two distracted scientists back to work in a lab that doubles as their playground.",
    createdAt: now,
    updatedAt: now,
    phase: "timeline",
    approved: { script: true, cast: true, environment: true },
    story: {
      logline: "A relentlessly cheerful manager confiscates every distraction from two scientists — until their robot colleague turns out to be the worst offender.",
      premise:
        "Ethan tries to get two distracted scientists back to work in a lab that doubles as their playground. Every diversion gives him something new to shut down. The immediate stakes are company time and power, while the last exchange shows that the pair are already plotting their next move.",
      tone: "Snappy workplace comedy",
      charactersOverview:
        "Ethan is the green, three-eyed workplace authority who redirects the scientists and removes distractions. Chase is the blue, cap-wearing scientist who resists Ethan and calls himself the personality hire. The Orange Scientist is Chase's playmate and colleague. Fridge Bot is their single-eyed robot colleague and table-tennis opponent.",
      environmentsOverview:
        "Lab Floor has a glossy central aisle beneath a checkerboard ceiling. Lab Workbench has chairs, a stickered laptop and glowing glassware. Timeout Shelf is a white cabinet with a red digital lock.",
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
    render: { chunk: 10, model: "generic", segments: [] },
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
            { id: "x6", kind: "sound", start: 6, end: 9, text: "Rising electrical hum" },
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
            { id: "y4", kind: "sound", start: 12, end: 15, text: "Whoosh past camera, car alarm chirps" },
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
