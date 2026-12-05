# Reference breakdown: the block-out oners

The second reference film for Frontyr's directing skill. It is a 107 s split-screen clip
(480×600, 23.976 fps): the top half is a Blender block-out, the bottom half is what Seedance made
from it. It shows what a video model can take from a very plain block-out, and it is the style the
**Night Courier** sample (`lib/sample-courier.ts`) and the `blockout-oner-previz` skill recreate.

Method: ffmpeg scene detection found the cuts. Contact sheets of the block-out half were made at
2 fps for every segment, and full-resolution frames were read for the details. The sample was then
rendered at the same times and compared frame by frame with the reference (the
`blockout-oner-previz` skill's compare script); the tables below are the corrected keys.

## Headline findings

- **Four shots, all one-takes.** Cuts at 24.0 s, 52.0 s and 80.7 s; the last segment ends at
  97 s, followed by a 10 s end card. Each take is 17–28 s with **no cuts inside it**. The camera
  never stops moving in three of the four.
- **The camera works relative to the subject.** In every take it is easiest to describe as
  "behind Kai, medium, at hip height" or "high in front of the car, wide", not as positions in the
  world. When the subject moves, the camera moves with it; when it turns, the camera swings round.
  Every moment of the four takes fits **three questions**: which side of the subject (front, side,
  back), how high (low, eye, high) and how big (wide, medium, close).
- **Moves are blends between those framings.** Front → side is an orbit, wide → close is a push,
  high → eye is a crane down, back on a moving subject is a follow, front on a moving subject is a
  lead. Nothing in the film needs a dolly track, a lens change or a free path.
- **The lens stays wide** (about 24–28 mm equivalent) even in close-ups, so close-ups are the
  camera being near, with strong perspective. Depth of field is the video model's job.
- **The bodies are two boxes, colour-coded by side.** One body slab and one head cube with a small
  hair cap; no arms or legs. Sitting, kneeling and crouching just make the slab shorter (a seated
  body gets a lap block). Measured framings: close is head to mid-thigh, medium head to below the
  knees, wide the whole body with room.
- **Colour code.** Every character uses the same code: **front red,
  sides green, back black**, with the top of the head in the character's hair colour (orange for the
  boy, silver for the woman). A video model reads facing from it instantly. Characters are told
  apart by height, hair colour and where they are.
- **No limb animation.** Bodies glide, lean and change posture (stand, sit, kneel, crouch) but
  never swing legs or arms. The model animated skating, running, climbing out of a car and kneeling
  on its own. This confirms the "Simple" finding in `blockout-for-video-models.md`.
- **Lean carries the motion.** The skater banks 20–35° into every turn and tips forward when fast.
  That one rotation is what made the render read as skating.
- **Vehicles are colour-coded too.** Cars are a coloured body with a yellow front bumper, white
  headlights, red tail lights, black pillars and a grey roof slab, so their direction reads the same
  way people's does.
- **The world is grey.** Flat matte greys, darker floor, lighter sky, no textures, soft light, no
  strong shadows. The only colour in the set is a few props (tan crates, yellow bollards and lines,
  a blue tarp), which the model kept as props.
- **One prop rule.** A carried object is a tan box at the hands (the boy's parcel) or rides with the
  holder (the board under his feet, the driver inside the car).

## Take by take

Times are seconds in the reference. Each row is one camera key: the framing the camera reaches at
that moment. Frontyr keys use the same three words.

### 1 · Market run (0.0–24.0 s), boy on a board through a night market

| Time | Where | Height | Size | What happens |
| --- | --- | --- | --- | --- |
| 0.0 | back (over his right shoulder) | eye | medium | He takes a parcel from the vendor across the stall |
| 3.4 | back | eye | medium | He turns away and steps onto the board; the camera swings round behind him |
| 4.0 | back | eye | medium | He rides off down the market; the camera follows |
| 7.0 | back | eye | wide | He pulls away; the camera keeps following, he gets smaller |
| 8.5 | front | eye | close | The camera overtakes and leads; his face fills the frame |
| 11.0 | front | low | wide | It drops back and low as he picks up speed |
| 13.5 | side | eye | medium | He swerves hard, leaning 35° |
| 16.0 | front | low | wide | He hops off a ledge; the camera is near the ground |
| 18.0 | side | eye | medium | He passes a tall delivery robot |
| 21.0 | front | eye | close | A last look at his grin |
| 22.0 | side | eye | close | He turns into an alley |
| 23.0 | back | eye | medium | He rides away; the take ends behind him |

### 2 · Traffic (24.0–52.0 s), woman driving in dense traffic

| Time | Where | Height | Size | What happens |
| --- | --- | --- | --- | --- |
| 24.0 | front | high | wide | The car comes towards camera in three lanes of traffic |
| 30.0 | front | high | medium | The camera sinks towards the windscreen |
| 33.5 | front | eye | medium | It passes through the windscreen: the driver at the wheel |
| 36.0 | side | eye | medium | It orbits to her profile, outside the driver's window |
| 40.0 | side | high | wide | It pulls back and up as a van brakes across the road ahead |
| 42.0 | front | low | medium | She gets out, her back to the van, and ducks beside the car |
| 44.5 | front | low | close | Handheld on her, crouched by the wheel, a case in her hand |
| 51.0 | side | low | close | She looks over the bonnet |

### 3 · Dropship (52.0–80.7 s), two soldiers in a flying troop bay

| Time | Where | Height | Size | What happens |
| --- | --- | --- | --- | --- |
| 52.0 | side (of the ship) | eye | wide | The ship flies side-on, its bay open |
| 56.0 | side | eye | medium | A slow push into the bay |
| 59.0 | front (of the soldiers) | eye | medium | Inside: one soldier seated left, one kneeling right |
| 73.0 | front | eye | wide | The seated soldier stands and crosses |
| 77.0 | front | eye | medium | He kneels by the other; the frame tightens as the pair closes up |

### 4 · Garage (80.7–97.0 s), the woman parks and walks into a garage

| Time | Where | Height | Size | What happens |
| --- | --- | --- | --- | --- |
| 80.7 | front (of the towers) | low | wide | Looking up at tower blocks |
| 84.0 | front | low | wide | Still on the towers, past the arm of a street lamp |
| 87.5 | front | eye | wide | The camera cranes down to the car alone in an empty lot |
| 90.5 | side | eye | medium | She gets out and walks off; the camera tracks beside her |
| 93.5 | back | eye | medium | It swings behind her and follows her into the garage |

## What Frontyr needed (and what it no longer needs)

| The film needs | Frontyr before | Frontyr now |
| --- | --- | --- |
| A camera that follows, leads and orbits a moving subject through a 25 s take | Six cameras with 15 preset moves on one focus; the free camera flew a world path that did not follow anyone | **Camera keys**: each key is a subject plus where / height / size; the camera blends between keys and rides with the subject |
| Smooth handover between framings | Ease in & out per preset move | Keys interpolate with a monotone spline, so a take never stops at a key unless the framing holds |
| Boxes coded by side | Capsule mannequins in one colour, or rigged library bodies | **Blocks** by default (front red, sides green, back black, hair on top), with a **Blocks / Rigged** toggle |
| Lean into turns | Bodies snapped to the path direction | Paths are smoothed curves and moving bodies bank and tip forward automatically |
| A rider on a board, a driver in a car | Only props could be held | Characters ride too: **seat** (in a vehicle) and **feet** (a board under them) |
| Box cars, coded front and back | Primitives only | A **car** shape: body, yellow bumper, white headlights, red tail lights, pillars and roof |
| Prompt words for a oner | One sentence per cut | One continuous-take description with the timed framings ("at 8.5 s the camera overtakes him and leads, close") |

Removed because neither reference film needs it: the six named cameras and their lanes, focus
parts, left/right framing, 15 preset moves and their amounts, the second focus, per-shot lens,
over-the-shoulder and POV modes (a key's **look at** covers both), the free camera's world path,
focus keys and camera spacing keys.
