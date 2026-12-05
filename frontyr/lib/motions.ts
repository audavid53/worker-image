// The motion and pose library: what each one looks like, in words a video model can act out.
// Rendered previz holds poses (see docs/blockout-for-video-models.md), so the acting reaches the
// model through these phrases and the clip's own notes; the 3D preview animates them for the user.
import type { ActionMotion, HoldPlace, Pose } from "./types";

export const MOTION_INFO: Record<ActionMotion, { label: string; prompt: string }> = {
  idle: { label: "Idle", prompt: "stands naturally, breathing and shifting weight" },
  walk: { label: "Walk", prompt: "walks" },
  run: { label: "Run", prompt: "runs" },
  ride: { label: "Ride", prompt: "rides, knees bent, leaning into the turns" },
  talk: { label: "Talk", prompt: "talks, gesturing with open hands" },
  point: { label: "Point", prompt: "points and calls out" },
  reach: { label: "Reach", prompt: "reaches out and takes hold" },
  turn: { label: "Turn", prompt: "turns to look" },
  sit: { label: "Sit", prompt: "sits" },
  kneel: { label: "Kneel", prompt: "drops to one knee" },
  jump: { label: "Jump", prompt: "jumps" },
  fall: { label: "Fall", prompt: "falls" },
};

export const POSE_INFO: Record<Pose, { label: string; prompt: string }> = {
  stand: { label: "Stand", prompt: "standing" },
  sit: { label: "Sit", prompt: "seated" },
  crouch: { label: "Crouch", prompt: "crouched low" },
  kneel: { label: "Kneel", prompt: "kneeling on one knee" },
  lie: { label: "Lie", prompt: "lying down" },
  "arms-out": { label: "Arms out", prompt: "feet wide, both arms out" },
  "hands-up": { label: "Hands up", prompt: "both hands raised" },
  point: { label: "Point", prompt: "one arm out, pointing" },
  reach: { label: "Reach", prompt: "reaching forward" },
};

export const HOLD_WORDS: Record<HoldPlace, string> = {
  "right-hand": "in the right hand",
  "left-hand": "in the left hand",
  "both-hands": "in both hands",
  "on-top": "on top",
  seat: "in the driver's seat",
  feet: "under the feet",
};

/** How a held object is said in a prompt: "The Apple sits on top of Chase", "Ethan holds the Can in the right hand". */
export function holdSentence(objectName: string, holderName: string, at: HoldPlace): string {
  if (at === "on-top") return `The ${objectName} rides on top of ${holderName}`;
  if (at === "seat") return `${objectName} rides inside the ${holderName}, in the driver's seat`;
  if (at === "feet") return `${holderName} rides the ${objectName}, standing on it`;
  return `${holderName} holds the ${objectName} ${HOLD_WORDS[at]}`;
}
