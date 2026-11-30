// The motion and pose library: what each one looks like, in words a video model can act out.
// Rendered previz holds poses (see docs/blockout-for-video-models.md), so the acting reaches the
// model through these phrases and the clip's own notes; the 3D preview animates them for the user.
import type { ActionMotion, HoldPlace, Pose } from "./types";

export const MOTION_INFO: Record<ActionMotion, { label: string; group: "move" | "talk" | "react" | "object" | "seated" | "stunt"; prompt: string }> = {
  idle: { label: "Idle", group: "talk", prompt: "stands naturally, breathing and shifting weight" },
  walk: { label: "Walk", group: "move", prompt: "walks" },
  run: { label: "Run", group: "move", prompt: "runs" },
  plant: { label: "Run in & plant", group: "move", prompt: "sprints in and skids to a stop, feet planted wide, arms flung out" },
  push: { label: "Push cart", group: "move", prompt: "walks pushing a cart with both hands" },
  talk: { label: "Talk", group: "talk", prompt: "talks, explaining with open hands" },
  gesture: { label: "Gesture", group: "talk", prompt: "gestures expressively with both hands" },
  point: { label: "Point", group: "talk", prompt: "points and calls out" },
  gather: { label: "Gather", group: "talk", prompt: "spreads both arms and draws the others in" },
  stop: { label: "Stop hand", group: "talk", prompt: "holds out a flat stopping hand" },
  wag: { label: "Finger wag", group: "talk", prompt: "wags a scolding finger" },
  shrug: { label: "Unsure", group: "react", prompt: "hesitates, a hand drifting up to the side of the head" },
  protest: { label: "Protest", group: "react", prompt: "leans back and throws a hand up in protest" },
  startle: { label: "Startle", group: "react", prompt: "recoils in surprise, both hands up" },
  reach: { label: "Reach", group: "object", prompt: "reaches out" },
  take: { label: "Take", group: "object", prompt: "reaches in and takes it from the other's hand" },
  place: { label: "Place", group: "object", prompt: "sets it down / slides it onto the surface" },
  catch: { label: "Catch", group: "object", prompt: "snaps a hand out and catches it in mid-air" },
  aim: { label: "Draw & aim", group: "object", prompt: "draws and holds the aim" },
  swing: { label: "Swing", group: "stunt", prompt: "swings the paddle in a quick forehand" },
  type: { label: "Type", group: "seated", prompt: "types on the laptop" },
  tinker: { label: "Tinker", group: "object", prompt: "lifts and tilts the glassware, inspecting it" },
  turn: { label: "Turn", group: "talk", prompt: "turns to look" },
  sit: { label: "Sit", group: "seated", prompt: "sits" },
  jump: { label: "Jump", group: "stunt", prompt: "jumps" },
  spring: { label: "Crouch & spring", group: "stunt", prompt: "crouches, then springs up and off" },
  flail: { label: "Flail", group: "stunt", prompt: "flails arms and legs in mid-air" },
  fall: { label: "Fall", group: "stunt", prompt: "falls" },
  lie: { label: "Lie sprawled", group: "stunt", prompt: "lies sprawled on the floor" },
  celebrate: { label: "Celebrate", group: "react", prompt: "celebrates, arms up" },
  slump: { label: "Slump", group: "react", prompt: "slumps in disappointment" },
};

export const POSE_INFO: Record<Pose, { label: string; prompt: string }> = {
  stand: { label: "Stand", prompt: "standing" },
  "arms-out": { label: "Arms out", prompt: "feet wide, both arms out" },
  "hands-on-hips": { label: "Hands on hips", prompt: "hands on hips" },
  "hand-on-hip": { label: "Hand on hip", prompt: "one hand on the hip" },
  "crossed-arms": { label: "Arms crossed", prompt: "arms crossed" },
  point: { label: "Point", prompt: "pointing" },
  "stop-hand": { label: "Stop hand", prompt: "one arm held out, palm forward" },
  "hands-up": { label: "Hands up", prompt: "both hands raised in surprise" },
  "hand-to-head": { label: "Hand to head", prompt: "a hand at the side of the head" },
  reach: { label: "Reach", prompt: "reaching forward" },
  aim: { label: "Aim", prompt: "one arm out, the other drawn back, aiming" },
  ready: { label: "Ready stance", prompt: "knees bent, ready stance" },
  sit: { label: "Sit", prompt: "seated" },
  "sit-reach": { label: "Seated reach", prompt: "seated, reaching forward with both arms" },
  crouch: { label: "Crouch", prompt: "crouched" },
  lie: { label: "Lie", prompt: "lying down" },
  slump: { label: "Slump", prompt: "slumped" },
};

export const HOLD_WORDS: Record<HoldPlace, string> = {
  "right-hand": "in the right hand",
  "left-hand": "in the left hand",
  "both-hands": "in both hands",
  "on-top": "on top",
};

/** How a held object is said in a prompt: "The Apple sits on top of Chase", "Ethan holds the Can in the right hand". */
export function holdSentence(objectName: string, holderName: string, at: HoldPlace): string {
  return at === "on-top" ? `The ${objectName} rides on top of ${holderName}` : `${holderName} holds the ${objectName} ${HOLD_WORDS[at]}`;
}
