---
name: blockout-oner-previz
description: Direct a block-out "oner" previz in Frontyr, the style where colour-coded box characters and box cars move through flat grey sets and one continuous camera follows, leads, orbits and cranes around them, ready to guide a video model (Seedance, MiniMax). Use when the user wants a previz or block-out "like the JSFILMZ clip", "one-take", "oner", "continuous shot", "follow cam", a chase, a vehicle shot, or asks to recreate a reference video's camera and motion in Frontyr. Covers breaking down a reference, the camera-key grammar (where · height · size), block bodies and cars, sets, authoring the timeline (in the app or as a sample in code) and checking it frame by frame against the reference.
---

# Block-out oner previz (Frontyr)

The measured reference is `frontyr/docs/reference-oner-blockout.md`, and the worked example is the
**Night Courier** sample (`frontyr/lib/sample-courier.ts`). Read the breakdown before the first
oner of a session: every rule below comes from it.

## The look in one paragraph

Two-box characters (a body slab and a head cube with a hair cap), coded **front red, sides green,
back black**, with the cap in the character's hair colour. Box cars with a **yellow front bumper,
white headlights, red tail lights, black pillars and a grey roof**. Flat matte grey sets, darker
floor, lighter sky, colour only on a few props (tan crates, yellow bollards, a blue tarp). No limb
animation: bodies glide, **lean into turns** and change posture. Wide lenses everywhere. One
continuous camera per take that rides with its subject. The video model reads facing from the
colours, swaps boxes for the real cast and set, and animates skating, running and climbing out of
cars on its own.

## The camera grammar (all you need)

A shot is a list of **keys**. Each key answers three questions about one subject or a group:

| Question | Choices |
| --- | --- |
| Where | **front** · **side** · **back** (plus their left / right; missing = keep the side it is on) |
| Height | **low** (below the eyes, looking up) · **eye** · **high** (above, looking down) |
| Size | **wide** (whole body with room) · **medium** (head to below the knees) · **close** (head to mid-thigh) |

That is 27 framings. A key can also **look at** someone else (over the shoulder, a reaction past
someone). The camera rides with the subject: it moves when they move and swings round when they
turn. Between keys it blends on a smooth monotone curve, so moves are just two framings:

| Move | Keys |
| --- | --- |
| Follow | back → back on a moving subject (wide → medium closes in) |
| Lead | front on a moving subject |
| Overtake | back → front (the camera passes them) |
| Orbit | front → side → back |
| Push in / pull out | wide → medium → close, or the reverse |
| Crane down / up | high → eye → low, or the reverse |
| Reveal | a key on one subject, the next on another |
| Over the shoulder | back, on the listener, look at the speaker |
| Hold | two equal keys (the camera waits between them) |

Rules from the reference:
- **One take, no cuts inside it.** 17–28 s per take; four takes make a 97 s film.
- **A key every 1.5–4 s** in action, every 4–14 s in a quiet scene. The camera should almost never
  be still in action.
- **Change one or two of the three answers per key**, not all three. Alternate close / wide to
  give speed: a close lead, then drop back low and wide as the subject accelerates.
- **Low and wide for speed and jumps**, close front for a face beat, side for a swerve or a pass,
  back to end a take (the subject leaves frame into the next place).
- Watch for the camera ending up inside geometry: a side key on a driver's side puts the camera in
  the car; a back key right after a turn can be inside a stall. Flip the key's side.
- `handheld` is a shot-level switch; use it for the tense half of a take only if the whole take can
  carry it.

## Bodies, cars, props

- **Blocks are the default** (`project.bodies` unset). The Blocks / Rigged pill on the Direct
  preview and the cast sheet swaps in rigged or generated models; anything without one stays blocks.
- Characters differ by **height, build and cap colour**. Give each a distinct `color` (the cap).
- Postures: `stand`, `sit` (lower slab + lap), `kneel`, `crouch`, `lie`. Gestures show one arm
  block: `point`, `reach`, `arms-out`, `hands-up`. Motions: idle, walk, run, **ride**, talk, point,
  reach, turn, sit, kneel, jump, fall. Pick the motion for the words in the prompt; the blocks
  barely move.
- **Riders.** A board under a skater: the *board's* clip has `holder: { id: rider, at: "feet" }`
  and the rider has the path with motion `ride`. A driver: the *driver's* clip has
  `holder: { id: car, at: "seat" }`, motion and pose `sit`. Carried props: `right-hand`,
  `left-hand`, `both-hands` (a parcel at the chest), `on-top`.
- **Cars** are SceneObjects with shape `car`, scale = width × height × length (a coupe
  `[1.9, 1.4, 4.4]`, a van `[2.1, 2.2, 5.2]`), front at +z. Mark them `animated` to move them.
- Lean is automatic from speed and turn rate (capped near 29°). Smooth curves give smooth leans:
  put a few points through a corner rather than one sharp one.

## Workflow

1. **Break down the reference** (if there is one). Find the cuts with ffmpeg scene detection,
   make 2 fps contact sheets of each take, and write one row per key: time, where, height, size,
   what happens. Write it into a `docs/reference-*.md` like the existing one.
2. **Sets.** One environment per take. Lay the route first (where the subject goes, how fast:
   riders 4–6 m/s, walkers 1.3–2, traffic 3–5), then put props *along* it: what the camera passes
   is what sells speed. Grey boxes; a few coloured props.
3. **Cast.** Characters with heights, builds and cap colours; their prompts describe the real look.
4. **Blocking.** Marks at each take's start; action clips with paths. Split a run into clips per
   section so you control where the subject is at each key time (one clip per straight, per
   corner, per jump).
5. **Camera.** One shot per take, keys at the breakdown's times. In the app: Direct → Camera tab →
   Add shot → Framing (pick key, set Where / Height / Size, On, Look at) → Key here at the
   playhead. In code, follow `oner(start, end, [[t, k(on, where, height, size, extra)], ...])` in
   `lib/sample-courier.ts`.
6. **Check against the reference**, frame by frame (below). Fix by moving a key's time, flipping
   its side, changing one of the three answers, or moving the subject's timing, never by adding
   camera parameters.
7. **Render.** Render stage, model Seedance or MiniMax, video mode *reference*: the block-out
   guides the motion; the prompt already carries the block legend and a one-take description
   ("One continuous take, no cuts… at 8.5 s the camera overtakes him and leads, close").

## Frame-by-frame check

With the dev server running (`npm run dev` in `frontyr/`, `ALLOW_GUEST=true` in `.env.local`):

```bash
node .claude/skills/blockout-oner-previz/scripts/frames.cjs sample-night-courier /tmp/frames 1,5,9,14,18.5,23.6
```

```bash
python3 .claude/skills/blockout-oner-previz/scripts/compare.py reference.mp4 /tmp/frames /tmp/compare.jpg 1,5,9,14,18.5,23.6
```

Read the sheet: reference on the left, Frontyr on the right. Check, in this order: which side of
the subject the camera is on (colour of the face you see), how big they are in frame, camera
height (horizon line), what is between camera and subject, then lean and posture. When adding a
sample in code, bump its `*_SAMPLE_VERSION` so stored copies refresh, and register it in
`lib/sample-registry.ts`.

## Don'ts

- Don't add camera parameters (lens, dolly amount, free paths): every framing in the reference fits
  the three questions; if one doesn't seem to, the key is in the wrong place or on the wrong subject.
- Don't animate limbs or add detail to the blocks; the colour code is the information.
- Don't texture the set or colour it broadly; keep colour for props the model should keep.
- Don't cut inside a take. A new take is a new shot (and usually a new beat and set).
