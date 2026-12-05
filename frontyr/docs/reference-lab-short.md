# Reference breakdown: the Lab short

The first reference film for Frontyr's directing skill. This breakdown measures the original
video (vertical 720×1280, 30 fps, 1,920 frames, 64 s) against the owner's frame-breakdown
script. It records what the film needs at each stage of Frontyr's pipeline: a visual script,
character and set images, the 3D block-out, the timeline and the export. The point is to decide
what to add and which motions to generate from evidence, not guesses.

Method: Blender (installed locally) decoded the video. Contact sheets were made every 10 frames,
cuts were found from frame-to-frame differences, and moves were measured by tracking Ethan's green
and the Orange Scientist's orange pixels every 2 frames.

## Headline findings

- **19 shots plus an end card**, not the 52 segments in the script. The script's segments are
  action beats inside shots. Mean shot 3.3 s, median 2.2 s. Long takes are the masters (8.8 s,
  10.1 s); the rest are 0.6–2.8 s punches. Frontyr's split between shot clips (camera lanes) and
  action clips (subject lanes) is the right model.
- **Coverage is a pattern, not a sequence of unique shots.** Two master set-ups return three times
  each (Lab Floor: S01, S04, S19; Workbench: S05, S13, S16). Dialogue is covered with
  over-the-shoulder pairs (S02/S03, S10/S11, S17/S18) and two inserts for object business (S06
  shelf, S08 ball). This maps directly onto Frontyr's camera lanes: one camera per set-up, reused.
- **The look is low and centred.** 15 of 19 shots sit below the characters' chests, on a wide
  lens, framed symmetrically, with the ceiling filling the top third. Over-the-shoulder shots keep
  a large, soft foreground shoulder.
- **Only 6 of 19 shots move**, and each move is motivated. A push-in ends the hook (S04), a truck
  follows attention (S05), a pull-back reveals the lock (S06), an arc adds energy to the game
  (S07), a snap pull-back lands the joke (S09), and a push-in starts the dive (S12).
- **Props are in nearly every shot.** 13 of 19 shots have a prop that is held, handed over or
  carried: a bow, an apple on a cap, a can, a bottle, a handheld device, paddles, a ball, flasks,
  a cart with boxes and a robot, and a glowing gadget. Frontyr has no way to put an object in a
  hand. This is the largest gap.
- **Animated at 24 fps.** Every fifth frame repeats, so the film was made at 24 fps and delivered
  at 30.
- **Captions are part of the style.** Lines appear word by word, low in frame, each speaker in
  their own colour (Ethan green, Chase blue, Orange Scientist orange, Fridge Bot in pixel type).

## Shot list (measured cuts)

Times are seconds at 30 fps. "Frontyr" is how the shot was set up in the six-camera system
(C1–C6) that this breakdown was written for. **Bold** marks what Frontyr could not express then.

> **Since the camera-keys rewrite** (see `reference-oner-blockout.md`), every row is a list of keys
> of *where · height · size* on a subject: C1/C2/C3 are a wide/medium/close key, C5 over a shoulder
> is a *back* key on the anchor that *looks at* the other subject, a move is two keys, and S14's
> free camera is a key on the cart. The Lab Short sample (`lib/samples.ts`) is written that way.

| Shot | Frames | Time | Set | What the camera does | Frontyr |
| --- | --- | --- | --- | --- | --- |
| S01 | 0–264 | 0.0–8.8 | Lab Floor | Master. Centred wide down the aisle, near the floor, static. Apple falls off the cap and rolls to camera. | C1 · wide · front · low · center · static · 18–20 mm |
| S02 | 265–339 | 8.8–11.3 | Lab Floor | Over Ethan's right shoulder onto Chase, medium, looking up. | C5 · anchor Ethan · right shoulder · medium · low |
| S03 | 340–424 | 11.3–14.1 | Lab Floor | Reverse over Chase's left shoulder onto Ethan and Orange. | C5 · anchor Chase · left shoulder · medium |
| S04 | 425–594 | 14.2–19.8 | Lab Floor | Master returns, then pushes in to a low medium-wide on the trio. | C1 · dolly-in · **spacing on the move** |
| S05 | 595–753 | 19.8–25.1 | Workbench | Counter-height medium on Orange (seated). Ethan's hand takes the can; the camera trucks left to Chase. | C2 · truck-left · focus Orange → Chase · **spacing** · **held props** |
| S06 | 754–808 | 25.1–26.9 | Timeout Shelf | Insert on the shelf; Ethan's hand slides the device in, the camera pulls back as the red grid lights. | C3 · close · hands · dolly-out · **held prop**; grid is prompt |
| S07 | 809–875 | 27.0–29.2 | Table Tennis | Low arc around the table past Fridge Bot's soft body. | C1 · arc · low · past Fridge Bot (C5) |
| S08 | 876–894 | 29.2–29.8 | Table Tennis | Extreme close-up: Ethan's fingers catch the ball. | C3 · extreme-close · hands · **held prop** |
| S09 | 895–934 | 29.8–31.1 | Table Tennis | Front of Ethan, then a snap pull-back to a centred master. | C1 · dolly-out · **Snap spacing** |
| S10 | 935–972 | 31.2–32.4 | Table Tennis | Over Fridge Bot onto Ethan, hand on hip. | C5 · anchor Fridge Bot |
| S11 | 973–1019 | 32.4–34.0 | Table Tennis | Reverse onto Fridge Bot past Ethan's soft shoulder. | C5 · anchor Ethan |
| S12 | 1020–1142 | 34.0–38.1 | Pool → Chamber | Quick push in, then static. Orange springs, arcs over the pool and lands on tiles as the chamber builds around the frame. | C1 · wide · path with height for the dive; set change is prompt |
| S13 | 1143–1445 | 38.1–48.2 | Workbench | Master. Front, counter height, centred, static. Ethan and the cart arrive behind. | C1 · wide · front · low · static |
| S14 | 1446–1493 | 48.2–49.8 | Workbench | Moving angle from the cart, its contents soft in front; the scientists recoil. | C6 free camera on the cart's path |
| S15 | 1494–1577 | 49.8–52.6 | Workbench | Fridge Bot slumped in the boxes, medium, static. | C2 · medium · Fridge Bot |
| S16 | 1578–1632 | 52.6–54.4 | Workbench | Master again. | C1 (same set-up as S13) |
| S17 | 1633–1679 | 54.4–56.0 | Workbench | Ground-level angle from the cart past the boxes onto Ethan. | C5 · anchor Fridge Bot · ground |
| S18 | 1680–1728 | 56.0–57.6 | Elevator Bay | Reverse onto Fridge Bot; Ethan's scolding hand in the foreground. | C5 · anchor Ethan |
| S19 | 1729–1902 | 57.6–63.4 | Lab Floor | Wide, low, static. Ethan wheels the cart out left; the gadget beat plays out. | C1 · wide · low · static · **cart carried** |
| Card | 1903–1919 | 63.4–64.0 | End card | "PART 3 / NEXT WEEK" in green on black. | Render text overlay |

Story beats → shots: Hook S01–S04 · Montage setup S05–S06 · Escalation S07–S12 · Back to work
S13 · Reveal and reversal S14–S18 · Cliffhanger S19.

## Measured spacing

These are the moves that make the film feel directed. Each fits one of Frontyr's spacing presets.

| Move | Measured | Frontyr spacing |
| --- | --- | --- |
| Ethan runs in and plants (S01, F56–90, 1.1 s) | Enters at speed from off-left and covers about 75% of the distance in the first tenth. Then he decelerates, passes his mark by about 4% at F86 and settles back by F90. | One section, **Overshoot**, fast pace |
| Push-in on the trio (S04) | Slow drift for the first 44% of the shot (15% of the move). Smooth acceleration and deceleration from 44% to 79% (85% of the move). Holds to the cut. | Keys at 0.44 and 0.79: Even at 0.3 pace → **Ease in & out** → hold |
| Truck to Chase (S05) | Holds on Orange until 58% of the shot, eases across to Chase by 77%, holds. | Keys at 0.58 and 0.77: hold → Ease in & out → hold |
| Snap pull-back (S09, 1.3 s) | 76% of the move happens in the first 4 frames (10% of the shot), the rest is a long settle. | **Snap** |
| The dive (S12, F1035–1099) | Two dips on the board (the board bounces), launch at F1059, rising with falling speed to the apex at F1071, a 4-frame hang, then an accelerating fall. | Path with height. Sections: **Anticipate** (board) → **Ease out** (rise) → **Ease in** (fall). Motions: crouch → jump → flail → lie |
| Cart exit (S19, F1729–1757) | Already moving at the cut (cut on action), even pace, leaves frame in about 1 s. | **Even** |

Takeaways for the directing skill: characters arrive fast and settle (overshoot), cameras hold,
move with ease in & out, then hold again, and comic reveals snap. A camera never moves at a
constant speed in this film.

## What each pipeline stage needs for this film

| Stage | The film needs | Frontyr today |
| --- | --- | --- |
| Script | Story setup, outline table, per-beat script with set headings, action lines and dialogue | The script phase already uses this structure |
| Cast | 4 characters, each with a model sheet (front, three-quarter, profile, rear, plus expression or action insets) | Character images and Tripo models; all four must be rigged bodies (Fridge Bot too) |
| Sets | 7 sets (Lab Floor, Workbench, Timeout Shelf, Table Tennis, Pool Deck, Tiled Chamber, Elevator Bay) and an end card | Set images and block-out objects; the supplied plates are 16:9 reference for a 9:16 film, which is fine for block-out |
| Props | About 20 (apple, bow and arrow, can, bottle, handheld device, toy car, fidget spinner, 3 paddles, ball, laptop, flasks, cart, boxes, gadget, chairs, diving board, lounger, ladder, ring buoy) | Library props, block-outs or Tripo; **none can be held** |
| Timeline | 6 beats, 19 shots on reused camera set-ups, eased moves, acting per line, props changing hands | Covered except held props and spacing on preset camera moves |
| Export | Clips plus word-by-word captions in each speaker's colour, 24 fps | Text overlays exist but are typed by hand |

Left to the prompt (one-off effects, not worth a system): the pool turning into the tiled
chamber, the red lock grid, the gadget's glow and sparks, depth of field.

## Decision: what to add (keep it to these)

Revised after `blockout-for-video-models.md`: Frontyr directs a video model rather than animating
the film. So each shot is either Simple (poses, marks, camera; the prompt carries the acting) or
Detailed (library motion clips), never the stiff in-between.

1. **Simple or Detailed per shot**, with Simple the default. Simple holds a pose per action
   section instead of playing procedural limb motion, and writes the acting into the prompt.
2. **Held props as one field.** "Held by" picks a character and which hand. In a Simple shot, the
   prop is hidden in the previz while held and the prompt says who holds it. In a Detailed shot,
   it follows the hand bone (built once library clips exist). A hand-over is a split clip with a
   different holder. This covers the bow, the apple on the cap, the can, the device, the paddles,
   the ball, the flasks, the gadget and the cart.
3. **Spacing on every camera move.** ~~The same spacing lane the free camera has~~ Superseded:
   camera keys blend on a monotone spline, so a move's pace comes from where its keys sit in time
   (two keys close together for a snap, as in S09; equal keys to hold).
4. **Captions from dialogue at export.** Word by word, timed from the dialogue clips, coloured by
   speaker, with a toggle. No typing.
5. **24 fps output option**, so motion lands on the same frames as the reference.

The shot-sheet importer, lens keys and facing keys from `shot-breakdown.md` are not needed for
this film. The importer becomes worth building once there are several reference films.

## Motion library: what to generate

**Revised:** generate only the 10 listed in `blockout-for-video-models.md` (run in and plant,
push a cart, take, place, catch, spring, flail, land sprawled, bow draw, paddle swing). The
talking and reacting gestures below become prompt text plus a held pose. The full inventory stays
here as the record of what the characters do.

Derived from what the four characters actually do on screen, ordered by how much screen time it
covers. Most of the film is dialogue acting, so talking gestures come first. ✓ means a procedural
version exists in Frontyr today; a library clip would replace it.

**Talking and reacting (about 60% of screen time)**
1. Talk, explaining with open hands ✓ (talk)
2. Talk, sassy: hand on hip with a dismissive flick (Chase)
3. Talk, gesturing to self (Chase, "I'm the personality hire")
4. Point and call out ✓ (point)
5. Gather: spread arms and draw two people in (Ethan)
6. Stop hand: arm held out, "no, no, no"
7. Scold: finger wag (Ethan, "naughty")
8. Unsure: hand to the side of the head (Orange, "uhhh… yes?")
9. Protest: lean and throw a hand up (Chase)
10. Disappointed droop ✓ (slump)
11. Startle and recoil, hands up (both scientists)
12. Present or announce, arms wide and grinning ✓ (celebrate)

**Moving**
13. Walk ✓
14. Run in and plant, ending in a wide stance with arms out
15. Turn in place ✓
16. Push a cart (walk with both hands forward)

**Object business**
17. Reach and take from someone else's hand
18. Place or slide onto a surface or shelf
19. Catch in mid-air
20. Hold up and show
21. Handle glassware at a bench (tinker, pour)
22. Type at a laptop

**Seated**
23. Sit idle ✓ (sit)
24. Sit and talk with gestures
25. Reach after something from the seat and sink back

**Stunts and sport**
26. Draw a bow and hold the aim, then lower it
27. Table-tennis ready stance and swing
28. Crouch and spring (dive take-off) ✓ (jump)
29. Flail in mid-air
30. Land and lie sprawled ✓ (lie)

**Poses** (joint presets, no generation): wide stance arms out (exists), hands on hips (exists),
slumped sideways in a box, seated, crossed arms (exists).

Generate the 30 once with UniMate on the shared rig and keep them as the free library. Each
generation is one billable worker run, so this waits for the owner's go-ahead. Blender handles the
object motions here (apple fall and roll, cart roll, ball arc), and those can stay procedural.

## Recreating it in Frontyr

The built-in sample (Lab Short) is now this film, rebuilt from the measurements above:

- **Format:** 9:16 at 64 s.
- **Characters:** the four characters, with their model sheets as their pictures.
- **Sets:** seven sets with the owner's pictures, plus the end card. Each picture has its camera,
  and the Lab Floor, Workbench, table-tennis and pool block-outs were lined up against their
  pictures. The lift picture is a second view of the Workbench set, so the reverse shots get it.
- **Timeline:** nine beats with one set each. Every script line is in, and all 19 shots plus the
  end card are on reused camera set-ups:
  - the measured spacing on the push (S04), the truck (S05) and the pull-back (S09);
  - Ethan's entrance from off-screen left, passing in front of Chase;
  - the dive as a path with height;
  - held props for every hand-off;
  - beat looks for the table-tennis room and the pool, and shot looks for the tiled chamber and
    the glowing gadget.

Where it deviates:
- The cliffhanger (S19) is staged in the Workbench set, because the reference frames show the
  workbench behind the scientists.
- Ethan's entrance uses Snap rather than Overshoot: on a 5 m run, the Overshoot preset swings
  about half a metre past the mark.
- The S09 pull-back uses Snap, which is slightly gentler than the measured curve (about 44% of
  the move in the first tenth, against 76% measured).

Opening the sample replaces any older stored copy (`LAB_SAMPLE_VERSION` in `lib/samples.ts`).
The pictures live in `public/samples/lab`. Video models only take uploaded media, so upload those
pictures in Cast and Sets before generating from the sample.
