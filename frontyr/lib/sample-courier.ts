// "Night Courier": the second built-in sample, rebuilt from the block-out oner reference
// (docs/reference-oner-blockout.md). Four one-takes, no cuts inside them, every camera move written
// as keys on a subject (where · height · size), colour-coded block bodies and block cars in grey
// sets. Times are the reference's, in seconds, so the two can be compared side by side.
import { shotLabel } from "./camera";
import { BEAT_COLORS, k, obj, type Act } from "./samples";
import type { Beat, CameraKey, Character, Clip, Environment, Mark, PathPoint, Project, ScriptBeat, ScriptBlock, StyleCard, Track } from "./types";

/** Bump when the sample changes: stored copies of an older sample are replaced on open. */
export const COURIER_SAMPLE_VERSION = 6;
export const COURIER_SAMPLE_ID = "sample-night-courier";

/* ───────────────────────── Cast ───────────────────────── */
// Block bodies read who is who from height, build and the colour on top of the head (hair, helmet).

function person(id: string, name: string, color: string, role: string, appearance: string, prompt: string, height: number, build: "slim" | "average" | "stocky", kind: "humanoid" | "robot" = "humanoid"): Character {
  return {
    id,
    name,
    color,
    role,
    description: role,
    appearance,
    personality: "",
    want: "",
    need: "",
    flaw: "",
    arc: "",
    voice: "",
    prompt,
    blockout: { kind, height, build, head: "box", body: "box", color: "#9aa0a6", accent: "#4b5563", eyes: 0 },
  };
}

function courierCharacters(): Character[] {
  return [
    person("kai", "Kai", "#ff8a1e", "A teenage courier on a hoverboard", "A wiry teenage boy with messy orange hair, a black bomber jacket over a hoodie, cargo trousers and chunky trainers; a courier bag across his chest.", "a wiry teenage boy with messy orange hair, black bomber jacket over a grey hoodie, cargo trousers, chunky trainers, a courier bag across his chest", 1.6, "slim"),
    person("vendor", "Auntie Lo", "#3b2a20", "Night-market stall owner", "A small woman in her sixties, dark hair in a bun, a padded apron over a cardigan.", "a small woman in her sixties with dark hair in a bun, a padded apron over a cardigan", 1.55, "average"),
    person("robot", "Delivery robot", "#ffd21e", "A tall sidewalk delivery robot", "A tall boxy delivery robot on legs, white panels, a yellow lid and a glowing visor.", "a tall boxy sidewalk delivery robot with white panels, a yellow lid and a glowing blue visor", 2.3, "stocky", "robot"),
    person("rin", "Rin", "#c9ccd2", "A getaway driver", "A woman in her thirties with a silver bob, a long dark coat, black gloves.", "a woman in her thirties with a sleek silver bob, a long dark charcoal coat, black leather gloves", 1.72, "slim"),
    person("vos", "Vos", "#556b2f", "Dropship trooper", "A broad soldier in olive armour with an olive helmet.", "a broad soldier in matte olive armour and an olive helmet, a rifle slung across his chest", 1.88, "stocky"),
    person("mara", "Mara", "#2f3a44", "Dropship trooper", "A soldier in olive armour with a dark slate helmet.", "a soldier in matte olive armour with a dark slate-grey helmet", 1.76, "average"),
  ];
}

/* ───────────────────────── Sets ───────────────────────── */
// Flat matte greys, darker floor, lighter sky. Colour only on a few props (tan crates, yellow
// bollards, a blue tarp) and on the cars' bumpers and lights.

const GREY = "#8d9196";
const DARK = "#62666b";
const LIGHT = "#b4b8bc";
const TAN = "#b48a5a";
const YELLOW = "#e7c33a";
const TARP = "#3f6fae";

/** The market street runs from z +40 (the vendor's stall) to z -45 (the alley), with stalls on both sides. */
function marketSet(): Environment {
  const objects = [];
  let n = 0;
  for (let z = 32; z > -40; z -= 7) {
    for (const side of [-1, 1]) {
      if (side === 1 && z === 39) continue;
      const x = side * 5.4;
      objects.push(obj(`mk-stall-${++n}`, "Stall", "box", [x, 0.5, z], [1.6, 1, 3.2], GREY));
      objects.push(obj(`mk-roof-${n}`, "Stall awning", "box", [x - side * 0.3, 2.3, z], [2.4, 0.08, 3.6], n % 3 === 0 ? TARP : LIGHT));
      objects.push(obj(`mk-pole-${n}`, "Awning pole", "cylinder", [x - side * 1.4, 1.15, z + 1.6], [0.08, 2.3, 0.08], DARK));
      if (n % 2 === 0) objects.push(obj(`mk-crate-${n}`, "Crates", "box", [x - side * 1.4, 0.3, z - 1], [0.6, 0.6, 0.6], TAN));
    }
  }
  objects.push(obj("mk-wall-l", "Buildings", "box", [-8.5, 5, -2], [3, 10, 86], DARK));
  objects.push(obj("mk-wall-r", "Buildings", "box", [8.5, 5, 1.5], [3, 10, 79], DARK)); // stops at the alley
  objects.push(
    obj("mk-stall-lo", "Auntie Lo's stall", "box", [4.3, 0.5, 40], [1.4, 1, 3], GREY),
    obj("mk-roof-lo", "Auntie Lo's awning", "box", [4.6, 2.3, 40], [2.4, 0.08, 3.6], TARP),
    obj("mk-crates", "Crate stack", "box", [1.6, 0.55, -2.5], [1.2, 1.1, 1.2], TAN),
    obj("mk-ramp", "Loading ramp", "box", [0, 0.22, -8.6], [6, 0.45, 1.4], LIGHT, { rotation: [-17, 0, 0] }),
    obj("mk-deck", "Loading deck (the ledge)", "box", [0, 0.22, -11.5], [8, 0.45, 4.6], LIGHT),
    obj("mk-alley-l", "Alley wall", "box", [11, 5, -39.5], [8, 10, 3], DARK),
    obj("mk-alley-r", "Alley wall", "box", [11, 5, -47.5], [8, 10, 3], DARK),
    obj("parcel", "Parcel", "box", [5, 1.1, 40], [0.34, 0.24, 0.28], TAN, { animated: true, description: "a taped cardboard parcel" }),
    obj("board", "Hoverboard", "box", [3.4, 0.06, 39.4], [0.3, 0.07, 0.95], "#3f5fa8", { animated: true, description: "a sleek blue hoverboard with glowing edges" }),
  );
  for (const z of [30, 16, 2, -26, -36]) objects.push(obj(`mk-bollard-${z}`, "Bollard", "cylinder", [-3.6, 0.45, z], [0.22, 0.9, 0.22], YELLOW));
  return {
    id: "market",
    name: "Night Market",
    description: "A long night-market street between tall buildings: stalls under awnings on both sides, crates, bollards, a loading deck with a ramp, an alley at the far end.",
    mood: "busy, neon, humid night",
    lighting: "Night: warm stall bulbs and neon signs, wet asphalt reflections, haze",
    prompt: "a crowded neon night market street in a dense Asian megacity, food stalls under tarps and awnings, hanging bulbs, steam, wet reflective asphalt, signs in many colours",
    size: [24, 96],
    floorColor: DARK,
    skyColor: LIGHT,
    objects,
  };
}

/** Three lanes along z (x -3.6, 0, +3.6), the coupe in the middle lane. */
function highwaySet(): Environment {
  const objects = [
    obj("hw-barrier-l", "Barrier", "box", [-6, 0.45, -10], [0.4, 0.9, 140], LIGHT),
    obj("hw-barrier-r", "Barrier", "box", [6, 0.45, -29], [0.4, 0.9, 102], LIGHT),
    obj("hw-barrier-r2", "Barrier", "box", [6, 0.45, 47], [0.4, 0.9, 26], LIGHT), // the gap is a side road the van comes out of
    obj("hw-tower-1", "Tower", "box", [-22, 30, -40], [16, 60, 16], GREY),
    obj("hw-tower-2", "Tower", "box", [24, 40, -20], [18, 80, 18], GREY),
    obj("hw-tower-3", "Tower", "box", [-24, 22, 20], [14, 44, 14], GREY),
    obj("coupe", "Rin's coupe", "car", [0, 0.7, -40], [1.9, 1.4, 4.4], "#3a6fb0", { animated: true, description: "a dark blue sports coupe" }),
    obj("van", "Van", "car", [13, 1.1, 28.5], [2.1, 2.2, 5.2], "#e8e8e8", { animated: true, rotation: [0, -90, 0], description: "a white delivery van" }),
    obj("case", "Case", "box", [0.4, 0.6, -40], [0.45, 0.32, 0.12], "#2b2b2b", { animated: true, description: "a black hard-shell case" }),
  ];
  for (let i = 0; i < 18; i++) objects.push(obj(`hw-lamp-${i}`, "Street light", "cylinder", [i % 2 ? 6.4 : -6.4, 4, -70 + i * 8], [0.15, 8, 0.15], DARK));
  return {
    id: "highway",
    name: "City Highway",
    description: "A three-lane city road between barriers, towers on both sides, dense traffic.",
    mood: "tense, crowded",
    lighting: "Night: sodium street lights, red tail lights and white headlights everywhere, light rain",
    prompt: "a three-lane city expressway at night in dense traffic between glass towers, sodium street lights, rain-slick road full of tail lights and headlights",
    size: [40, 140],
    floorColor: DARK,
    skyColor: LIGHT,
    objects,
  };
}

/** A troop bay open on its +x side, hanging high above a grey city. The back wall stands in for the ship. */
function dropshipSet(): Environment {
  const Y = 8;
  return {
    id: "dropship",
    name: "Dropship Bay",
    description: "The troop bay of a flying dropship, open along one side: a floor, a roof, a back wall with a bench, a cockpit nose, engines and a wing.",
    mood: "loud, windy, tense",
    lighting: "Overcast daylight through the open side, red interior safety lights",
    prompt: "the open side door of a military dropship flying over a city, troop bay with a bench and cargo straps, wind and haze, overcast daylight, red interior lights",
    size: [40, 40],
    floorColor: "#55595e",
    skyColor: "#5d6268",
    objects: [
      obj("dropship", "Dropship", "box", [-1.8, Y + 1.75, 0], [0.4, 3.2, 10], GREY, { animated: true, description: "a grey military dropship" }),
      obj("ds-floor", "Bay floor", "box", [0, Y, 0], [4, 0.3, 10], DARK),
      obj("ds-roof", "Bay roof", "box", [0, Y + 3.5, 0], [4, 0.3, 10], GREY),
      obj("ds-nose", "Cockpit nose", "box", [0, Y + 1.75, 6.25], [3.6, 3.4, 2.5], GREY),
      obj("ds-nose-tip", "Nose tip", "cone", [0, Y + 1.5, 9.4], [3, 3.6, 2.4], GREY, { rotation: [90, 0, 0] }),
      obj("ds-nose-light", "Nose light", "sphere", [0, Y + 1.5, 11.2], [0.3, 0.3, 0.3], "#c0392b"),
      obj("ds-tail", "Rear wall", "box", [0, Y + 1.75, -5.2], [4, 3.4, 0.4], GREY),
      obj("ds-boom", "Tail boom", "box", [0, Y + 2.4, -8], [2.2, 1.8, 5.2], GREY),
      obj("ds-fin", "Tail fin", "box", [0, Y + 4.2, -9.4], [0.3, 2.4, 2.2], GREY, { rotation: [-25, 0, 0] }),
      obj("ds-stab", "Tail plane", "box", [0, Y + 3, -9.8], [5, 0.25, 1.4], GREY),
      obj("ds-engine-1", "Engine", "cylinder", [-2.8, Y + 1, -3.5], [1.3, 3.2, 1.3], DARK, { rotation: [90, 0, 0] }),
      obj("ds-wing", "Wing", "box", [-5, Y + 2.4, -1.5], [6, 0.3, 3], GREY),
      obj("ds-bench", "Bench", "box", [-1.25, Y + 0.375, -1.5], [0.6, 0.45, 4], "#4a4e53"),
      obj("ds-light", "Red safety light", "box", [-1.55, Y + 3.2, 0], [0.1, 0.1, 6], "#c0392b"),
      obj("ds-city", "City far below", "box", [0, 0.5, 0], [36, 1, 36], "#6b7075"),
    ],
  };
}

/** An empty lot under tower blocks, a street lamp, the parked coupe and the garage mouth to the north (-z). */
function garageSet(): Environment {
  return {
    id: "garage",
    name: "Garage Lot",
    description: "An empty parking lot under tower blocks at night: painted bays, bollards, a tall street lamp, the dark mouth of a multistorey garage.",
    mood: "quiet, lonely, after the chase",
    lighting: "Night: one sodium street lamp, a few lit windows high in the towers",
    prompt: "an empty parking lot at night under brutalist tower blocks, a single sodium street lamp, painted bays, the dark entrance of a concrete multistorey garage",
    size: [60, 120],
    floorColor: DARK,
    skyColor: LIGHT,
    objects: [
      obj("tower", "Tower blocks", "box", [4, 30, -70], [22, 60, 18], GREY, { animated: true, description: "brutalist concrete tower blocks" }),
      obj("gl-tower-2", "Tower", "box", [-26, 36, -60], [18, 72, 16], GREY),
      obj("gl-tower-3", "Tower", "box", [30, 24, -52], [14, 48, 14], GREY),
      obj("gl-garage", "Garage", "box", [-6, 4, -18], [16, 8, 10], GREY),
      obj("gl-garage-2", "Garage", "box", [12, 4, -18], [12, 8, 10], GREY),
      obj("gl-mouth", "Garage entrance (dark inside)", "box", [4, 4, -22.9], [4, 8, 0.2], "#2a2c2f"),
      obj("gl-lintel", "Garage over the entrance", "box", [4, 5.7, -18], [4, 4.6, 10], GREY),
      obj("gl-lamp", "Street lamp", "cylinder", [-2.6, 4, 5], [0.18, 8, 0.18], DARK),
      obj("gl-lamp-head", "Lamp head", "box", [-2, 8, 5], [1.4, 0.25, 0.5], "#f3d27a"),
      obj("gl-line-1", "Bay line", "box", [-1.4, 0.01, 0], [0.1, 0.02, 5], YELLOW),
      obj("gl-line-2", "Bay line", "box", [1.4, 0.01, 0], [0.1, 0.02, 5], YELLOW),
      obj("gl-line-3", "Bay line", "box", [4.2, 0.01, 0], [0.1, 0.02, 5], YELLOW),
      obj("gl-bollard-1", "Bollard", "cylinder", [-4.5, 0.45, -6], [0.22, 0.9, 0.22], YELLOW),
      obj("gl-bollard-2", "Bollard", "cylinder", [7.5, 0.45, -6], [0.22, 0.9, 0.22], YELLOW),
      obj("coupe-2", "Rin's coupe", "car", [0, 0.7, 0], [1.9, 1.4, 4.4], "#3a6fb0", { animated: true, description: "the same dark blue sports coupe" }),
    ],
  };
}

/* ───────────────────────── Script ───────────────────────── */

function courierScript(): ScriptBeat[] {
  let n = 0;
  const A = (start: number, end: number, text: string): ScriptBlock => ({ id: `nc${++n}`, kind: "action", start, end, text });
  const beat = (id: string, title: string, i: number, environmentId: string, summary: string, blocks: ScriptBlock[]): ScriptBeat => ({ id, sequence: `0${i + 1} ${title}`, title, summary, color: BEAT_COLORS[i], scenes: [{ id: `${id}-s1`, environmentId, blocks }] });
  return [
    beat("run", "Market Run", 0, "market", "Kai takes a parcel at a night-market stall and rides it out on his hoverboard, weaving through the market and into an alley. One take.", [
      A(0, 2.5, "Over Kai's shoulder, Auntie Lo hands him a taped parcel across her stall."),
      A(2.5, 4, "He turns, drops the hoverboard and steps on."),
      A(4, 8.5, "He kicks off down the market; the camera follows close behind him, then lets him pull away."),
      A(8.5, 13.5, "The camera overtakes him and leads, his grin filling the frame, then drops low and wide as he picks up speed."),
      A(13.5, 16, "He swerves hard round a stack of crates, leaning deep into the turn."),
      A(16, 18, "He hops off the loading deck, the camera low on the ground ahead of him."),
      A(18, 21, "He shoots past a tall delivery robot plodding the other way."),
      A(21, 24, "A last look at his grin, then he carves right into an alley and away."),
    ]),
    beat("traffic", "Traffic", 1, "highway", "Rin drives through dense traffic; the camera dives from above the road through her windscreen, round to her window, and out as a van cuts her off. She gets out and ducks by the car with the case. One take.", [
      A(24, 30, "High above three lanes of night traffic, Rin's coupe comes towards camera."),
      A(30, 36, "The camera sinks to the windscreen and through it: Rin at the wheel, then round to her profile at the driver's window."),
      A(36, 42, "A van brakes across the road ahead. The camera pulls back as she stops hard."),
      A(42, 52, "She gets out with a black case and ducks beside the front wheel, then looks over the bonnet."),
    ]),
    beat("drop", "Dropship", 2, "dropship", "A dropship flies side-on, its bay open; the camera drifts into the bay where two troopers wait. Vos crosses and kneels beside Mara. One take.", [
      A(52, 59, "The dropship flies side-on over the city, its troop bay open. The camera drifts closer and into the bay."),
      A(59, 73, "Inside: Vos sits on the bench on the left, Mara kneels by the door on the right, both looking out."),
      A(73, 80, "Vos stands, crosses the bay and kneels beside Mara. The camera pushes in on them."),
    ]),
    beat("garage", "Garage", 3, "garage", "Looking up at the tower blocks, the camera cranes down to Rin's coupe in an empty lot. She gets out and walks into the garage, the camera beside her, then behind. One take.", [
      A(80, 84, "Low, looking up at the tower blocks against the night sky."),
      A(84, 87, "The camera cranes down past the street lamp to the blue coupe alone in the lot."),
      A(87, 92, "Rin gets out and walks off; the camera tracks beside her."),
      A(92, 97, "It swings behind her and follows her into the dark garage."),
    ]),
  ];
}

/** Reference pictures bundled with the sample (Seedream 5.5, from each prompt): character turnarounds, set plates, a style frame. */
const samplePicture = (name: string) => `${SAMPLE_PICTURES}/${name}.jpg`;
export const SAMPLE_PICTURES = "/samples/night-courier";

function courierStyle(): StyleCard {
  return {
    name: "Neon-noir live action",
    look: "Live-action science-fiction thriller: night-time megacity, wet streets, neon, haze, anamorphic flares, grounded handheld energy inside smooth one-take camera moves.",
    palette: ["#0d1b2a", "#ff8a1e", "#3a6fb0", "#e7c33a", "#c0392b", "#c9ccd2"],
    lighting: "Night exteriors lit by practicals: neon signs, sodium street lights, headlights and tail lights; soft haze; wet reflective ground.",
    lens: "Wide lenses (24–28 mm) throughout, close-ups by moving close; long continuous takes that follow, lead and orbit the subject.",
    references: "Modern live-action sci-fi chase films, long one-take action sequences.",
    prompt: "Cinematic live-action science-fiction, a neon-lit night megacity, wet reflective streets, haze and rain, practical lighting, wide-angle lenses, one continuous take with fluid camera movement, photoreal, 24 fps.",
  };
}

/* ───────────────────────── Project ───────────────────────── */

export function nightCourierProject(): Project {
  const characters = courierCharacters().map((c) => ({ ...c, imageUrl: samplePicture(c.id) }));
  const environments = [marketSet(), highwaySet(), dropshipSet(), garageSet()].map((e) => ({ ...e, imageUrl: samplePicture(e.id) }));
  const script = courierScript();
  const clips: Clip[] = [];
  const tracks: Track[] = [];
  let n = 0;
  const nid = (p: string) => `${p}${(++n).toString(36)}`;

  for (const c of characters) tracks.push({ id: `t-${c.id}`, group: "character", label: c.name, refId: c.id, color: c.color });
  for (const o of environments.flatMap((e) => e.objects.filter((x) => x.animated))) tracks.push({ id: `t-${o.id}`, group: "object", label: o.name, refId: o.id, color: "#ffb020" });
  tracks.push(
    { id: "t-sfx", group: "audio", audioKind: "sfx", label: "Sound effects", color: "#16b8a6" },
    { id: "t-amb", group: "audio", audioKind: "ambience", label: "Ambience", color: "#64748b" },
    { id: "t-cam", group: "camera", label: "Camera", color: "#ff7a59" },
    { id: "t-scene", group: "scene", label: "Location", color: "#7ab82b" },
  );

  const act = (subjectId: string, start: number, end: number, a: Act) => clips.push({ id: nid("a"), kind: "action", trackId: `t-${subjectId}`, subjectId, start, end, sound: "—", pathNote: "", motionNote: "", path: [], ...a });
  const sfx = (start: number, end: number, text: string) => clips.push({ id: nid("fx"), kind: "sfx", trackId: "t-sfx", start, end, label: text.slice(0, 40), text });
  const P = (x: number, z: number, y?: number): PathPoint => (y === undefined ? { x, z } : { x, z, y });
  let shotNo = 0;
  /** A one-take: keys at absolute times (seconds), turned into fractions of the shot. */
  const oner = (start: number, end: number, keys: [number, CameraKey][], handheld = false) => {
    const params = { keys: keys.map(([t, key]) => ({ ...key, at: Math.round(((t - start) / (end - start)) * 1000) / 1000 })), ...(handheld ? { handheld } : {}) };
    clips.push({ id: nid("s"), kind: "shot", trackId: "t-cam", start, end, label: shotLabel(params), shotId: `S${String(++shotNo).padStart(2, "0")}`, params });
  };

  for (const b of script)
    for (const sc of b.scenes) {
      const s0 = Math.min(...sc.blocks.map((x) => x.start));
      const s1 = Math.max(...sc.blocks.map((x) => x.end));
      const env = environments.find((e) => e.id === sc.environmentId);
      clips.push({ id: nid("sc"), kind: "scene", trackId: "t-scene", start: s0, end: s1, label: env?.name ?? "Scene", environmentId: sc.environmentId });
      clips.push({ id: nid("am"), kind: "ambience", trackId: "t-amb", start: s0, end: s1, label: `${env?.name ?? "Set"} tone`, text: `${env?.name ?? "Set"} ambience (${env?.mood ?? ""})` });
    }

  /* 1 · Market run (0–24 s) */
  act("vendor", 0, 2.4, { label: "Hands the parcel across the stall", motion: "reach", pose: "reach", facing: -90 });
  act("vendor", 2.4, 24, { label: "Watches him go", motion: "idle", pose: "stand" });
  act("parcel", 0, 2.4, { label: "In Auntie Lo's hand", motion: "idle", pose: "stand", holder: { id: "vendor", at: "right-hand" } });
  act("parcel", 2.4, 24, { label: "Under Kai's arm", motion: "idle", pose: "stand", holder: { id: "kai", at: "both-hands" } });
  act("kai", 0, 2.6, { label: "Takes the parcel", motion: "reach", pose: "reach", facing: 90 });
  act("kai", 2.6, 3.4, { label: "Turns away from the stall", motion: "turn", pose: "stand", facing: 180 });
  act("kai", 3.4, 3.9, { label: "Steps onto the board", motion: "walk", pose: "stand", path: [P(3.4, 39.4)], facing: 180 });
  act("board", 0, 3.9, { label: "Waits on the ground", motion: "idle", pose: "stand" });
  act("board", 3.9, 24, { label: "Under Kai's feet", motion: "idle", pose: "stand", holder: { id: "kai", at: "feet" }, sound: "A low electric hum that rises with speed" });
  act("kai", 3.9, 8.5, { label: "Kicks off down the market", motion: "ride", pose: "stand", path: [P(1.6, 36), P(0.3, 30), P(0, 24)], timing: { keys: [], speeds: [1], eases: ["ease-in"] } });
  act("kai", 8.5, 13, { label: "Picks up speed", motion: "ride", pose: "stand", path: [P(0, 14), P(0.2, 1.5)] });
  act("kai", 13, 15, { label: "Swerves hard round the crates", motion: "ride", pose: "stand", path: [P(-2.2, -3), P(-0.2, -8.2)] });
  act("kai", 15, 16.6, { label: "Up the ramp, along the deck and off the ledge", motion: "ride", pose: "stand", path: [P(-0.1, -9.4, 0.45), P(0, -13.6, 0.45), P(0, -14.6, 0)], sound: "A thump as the board lands" });
  act("kai", 16.6, 21.6, { label: "Races past the delivery robot", motion: "ride", pose: "stand", path: [P(0.4, -26), P(0.3, -39)] });
  act("kai", 21.6, 24, { label: "Carves right into the alley", motion: "ride", pose: "stand", path: [P(1.5, -41.8), P(4.5, -43.4), P(11, -43.6)] });
  act("robot", 0, 24, { label: "Plods up the market the other way", motion: "walk", pose: "stand", path: [P(-2.4, -15.4)] });
  sfx(1.8, 2.6, "Paper rustle as the parcel changes hands");
  sfx(13, 15, "Board whine as he swerves");
  oner(0, 24, [
    [0, k(["kai"], "back", "eye", "medium", { look: ["vendor"], side: "right" })],
    [2.5, k(["kai"], "back", "eye", "medium", { side: "right" })],
    [4, k(["kai"], "back", "eye", "medium", { side: "left" })],
    [7, k(["kai"], "back", "eye", "wide")],
    [8.5, k(["kai"], "front", "eye", "close")],
    [11, k(["kai"], "front", "low", "wide")],
    [13.5, k(["kai"], "side", "eye", "medium", { side: "left" })],
    [16, k(["kai"], "front", "low", "wide")],
    [18, k(["kai"], "side", "eye", "medium", { side: "left" })],
    [21, k(["kai"], "front", "eye", "close")],
    [22, k(["kai"], "side", "eye", "close", { side: "right" })],
    [23, k(["kai"], "back", "eye", "medium")],
  ]);

  /* 2 · Traffic (24–52 s): the coupe faces and drives +z in the middle lane. */
  const traffic: [string, string, number, number, number][] = [
    // id, colour, lane x, start z, speed factor
    ["car-a", "#8b2a2a", -3.6, -34, 1],
    ["car-b", "#d8d8d8", 3.6, -56, 1.05],
    ["car-c", "#2c2c2c", 0, -26, 1],
    ["car-d", "#6b4a8a", -3.6, -50, 1],
    ["car-e", "#a0a4a8", 3.6, -44, 0.95],
    ["car-f", "#2f6b4a", 0, -52, 1],
    ["car-g", "#c47a2a", -3.6, -22, 1],
  ];
  const highway = environments[1];
  for (const [id, color, x, z0, f] of traffic) {
    highway.objects.push(obj(id, "Car", "car", [x, 0.7, z0], [1.9, 1.4, 4.4], color, { animated: true }));
    tracks.splice(tracks.findIndex((t) => t.id === "t-sfx"), 0, { id: `t-${id}`, group: "object", label: "Traffic car", refId: id, color: "#ffb020" });
    act(id, 24, 41.5, { label: "Traffic", motion: "idle", pose: "stand", path: [P(x, z0 + 62 * f)], timing: { keys: [0.9], speeds: [1, 0.4], eases: ["linear", "ease-out"] } });
  }
  act("coupe", 24, 40, { label: "Drives through the traffic", motion: "idle", pose: "stand", path: [P(0, 20)], sound: "Engine and rain on the road" });
  act("coupe", 40, 41.5, { label: "Brakes hard", motion: "idle", pose: "stand", path: [P(0, 22.5)], timing: { keys: [], speeds: [1], eases: ["ease-out"] }, sound: "Tyres screech" });
  act("van", 38.5, 41, { label: "Cuts across the road and brakes", motion: "idle", pose: "stand", path: [P(1.5, 28.5)], timing: { keys: [], speeds: [1], eases: ["ease-out"] }, sound: "Van horn and brakes" });
  act("rin", 24, 41.8, { label: "Drives", motion: "sit", pose: "sit", holder: { id: "coupe", at: "seat" } });
  act("case", 24, 52, { label: "In Rin's hand", motion: "idle", pose: "stand", holder: { id: "rin", at: "right-hand" } });
  act("rin", 41.8, 43, { label: "Gets out of the car, back to the van", motion: "walk", pose: "stand", path: [P(1.8, 22.4)], facing: 180 });
  act("rin", 43, 44, { label: "Ducks by the front wheel", motion: "walk", pose: "crouch", path: [P(1.5, 23.7)], facing: 180 });
  act("rin", 44, 50.5, { label: "Crouches by the wheel, case in hand", motion: "idle", pose: "crouch", facing: 180 });
  act("rin", 50.5, 52, { label: "Rises and looks back over the bonnet", motion: "turn", pose: "crouch", facing: 60 });
  sfx(41.8, 42.4, "Car door opens");
  oner(24, 52, [
    [24, k(["coupe"], "front", "high", "wide")],
    [30, k(["coupe"], "front", "high", "medium")],
    [33.5, k(["rin"], "front", "eye", "medium")],
    [36, k(["rin"], "side", "eye", "medium", { side: "left" })],
    [40, k(["rin"], "side", "high", "wide", { side: "left" })],
    [42, k(["rin"], "front", "low", "medium", { side: "right" })],
    [44.5, k(["rin"], "front", "low", "close")],
    [51, k(["rin"], "side", "low", "close")],
  ]);

  /* 3 · Dropship (52–80 s): the bay opens to +x; both troopers face out of it. */
  act("vos", 52, 73, { label: "Sits on the bench", motion: "sit", pose: "sit", facing: 90 });
  act("vos", 73, 74, { label: "Stands", motion: "idle", pose: "stand", facing: 90 });
  act("vos", 74, 76.5, { label: "Crosses the bay to Mara", motion: "walk", pose: "stand", path: [P(-0.3, -0.4), P(0.75, 0.25)], facing: 90 });
  act("vos", 76.5, 80, { label: "Kneels beside her", motion: "kneel", pose: "kneel", facing: 90 });
  act("mara", 52, 80, { label: "Kneels at the open door, looking out", motion: "kneel", pose: "kneel", facing: 90 });
  act("dropship", 52, 80, { label: "Flies side-on", motion: "idle", pose: "stand", sound: "Engine roar and wind" });
  oner(52, 80, [
    [52, k(["dropship"], "side", "eye", "wide", { side: "left" })],
    [56, k(["dropship"], "side", "eye", "medium", { side: "left" })],
    [59, k(["vos", "mara"], "front", "eye", "medium")],
    [73, k(["vos", "mara"], "front", "eye", "medium")],
    [77, k(["vos", "mara"], "front", "eye", "medium")],
  ]);

  /* 4 · Garage (80–97 s): the coupe is parked facing +z; the garage is to the north (-z). */
  act("coupe-2", 80, 97, { label: "Parked", motion: "idle", pose: "stand" });
  act("rin", 80, 89, { label: "Sits in the parked car", motion: "sit", pose: "sit", holder: { id: "coupe-2", at: "seat" } });
  act("rin", 89, 90.2, { label: "Gets out", motion: "walk", pose: "stand", path: [P(1.9, 0.3)], facing: -20 });
  act("rin", 90.2, 91, { label: "Shuts the door", motion: "turn", pose: "stand", facing: 180 });
  act("rin", 91, 97, { label: "Walks into the garage", motion: "walk", pose: "stand", path: [P(2.8, -5), P(3.6, -10.5), P(4, -15)] });
  sfx(90.4, 91, "Car door slams");
  oner(80, 97, [
    [80, k(["coupe-2"], "back", "low", "wide", { look: ["tower"] })],
    [84, k(["coupe-2"], "back", "low", "wide", { look: ["tower"] })],
    [87.5, k(["coupe-2"], "front", "eye", "wide", { side: "left" })],
    [90.5, k(["rin"], "side", "eye", "medium", { side: "right" })],
    [93.5, k(["rin"], "back", "eye", "medium")],
  ]);

  const marks: Record<string, Record<string, Mark>> = {
    run: {
      kai: { x: 3.4, z: 40, facing: 90 },
      vendor: { x: 5.4, z: 40, facing: -90 },
      board: { x: 3.4, z: 39.4, facing: 180 },
      robot: { x: -2.4, z: -37, facing: 0 },
    },
    traffic: {
      coupe: { x: 0, z: -40, facing: 0 },
      van: { x: 13, z: 28.5, facing: -90 },
      ...Object.fromEntries(traffic.map(([id, , x, z]) => [id, { x, z, facing: 0 }])),
    },
    drop: {
      vos: { x: -1.25, z: -1.5, y: 8.15, facing: 90 },
      mara: { x: 0.9, z: 1.2, y: 8.15, facing: 90 },
      dropship: { x: -1.8, z: 0, y: 8.15, facing: 0 },
    },
    garage: {
      "coupe-2": { x: 0, z: 0, facing: 0 },
      tower: { x: 4, z: -70, facing: 0 },
    },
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
    };
  });

  const now = new Date().toISOString();
  return {
    id: COURIER_SAMPLE_ID,
    version: 1,
    sampleVersion: COURIER_SAMPLE_VERSION,
    title: "Night Courier",
    type: "story",
    aspect: "16:9",
    idea: "Four one-take action moments in a neon city: a courier's hoverboard run, a getaway driver cut off in traffic, troopers in a dropship, and the driver ditching her car at a garage.",
    createdAt: now,
    updatedAt: now,
    phase: "timeline",
    approved: { script: true, cast: true, environment: true, timeline: true }, // Render is open: the sample is ready to generate
    story: {
      logline: "A courier, a driver and two troopers move one parcel across a city in a single night.",
      premise: "Kai picks up a parcel and races it through the night market. Rin carries the case through gridlocked traffic until a van cuts her off. Two troopers ride a dropship over the city. Rin ditches the car and walks into a garage.",
      tone: "Kinetic, tense, cinematic",
      charactersOverview: "Kai is a teenage courier on a hoverboard. Auntie Lo runs the stall that hands him the parcel. Rin is a silver-haired getaway driver. Vos and Mara are dropship troopers.",
      environmentsOverview: "A long night market with an alley at the end; a three-lane city highway; a dropship bay open to the sky; an empty lot under tower blocks beside a garage.",
    },
    outline: script.map((b, i) => ({ id: `o${i + 1}`, sequence: b.sequence, beat: b.title, summary: b.summary })),
    script,
    style: { ...courierStyle(), imageUrl: samplePicture("style") },
    characters,
    environments,
    timeline: { duration: 97, beats, tracks, clips },
    // Providers render 4–15 s a clip, so each oner is cut into two segments. MiniMax H3 takes the block-out video plus
    // up to nine pictures and accepts photoreal character sheets (Seedance refuses pictures that look like real people).
    render: { chunk: 15, model: "minimax", genModel: "h3-768", videoMode: "reference", segments: [] },
  };
}
