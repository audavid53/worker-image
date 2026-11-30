# What a block-out should show a video model

Frontyr doesn't animate the film itself. It directs a video model. The captured block-out (previz)
goes to MiniMax H3 or Seedance as a reference video, together with the character, set and style
pictures and the compiled prompt (`lib/video-input.ts`, `render-phase.tsx`). So the block-out only
has to show what the model should copy. Anything stiff or wrong in it gets copied too.

Source: a short explainer on what Seedance and MiniMax take from a 3D block-out (owner's reference,
analysed frame by frame from its captions and examples).

## The two approaches it describes

1. **Simple block-out, prompt-led.** Plain shapes set the scene, the composition and the camera.
   The action comes from the prompt and the reference pictures, which gives the model freedom to
   animate naturally. A prop doesn't even need to be in the block-out: in its street example, the
   cyclist is a plain standing figure with no bike, and the prompt adds the bike. Other examples:
   a wooden mannequin becomes a snow monkey, coloured pills on a see-saw become sea creatures,
   block passengers become an anime train carriage.
2. **Detailed animation, motion-led.** Fully animated bodies with precise movement and timing give
   the model a strong motion reference. Use this when a specific action or move has to come out
   exactly. Props are present as simple shapes moving with the hands: in its examples, a red ball
   is thrown and caught. The bodies are coloured by part (head, torso, legs) so the model can read
   the limbs.

**The rule:** avoid the in-between. A block-out with some movement that is stiff or limited makes
the model keep the stiffness instead of adding natural motion. Its example is a figure sitting on a
beam with a rigid arm, and the result kept the rigid arm.

## What this means for Frontyr

Frontyr's procedural motions (talk, gesture, point, reach, celebrate and so on, played on the rig)
are exactly the in-between. They move, but stiffly and generically. Sent as the reference video,
they risk stiff acting in every shot.

So each shot should pick one approach on purpose:

| | Simple (default) | Detailed |
| --- | --- | --- |
| Bodies | Hold a **pose** per action section (no procedural limb motion) | Play a **library motion clip** (UniMate, made once) |
| Travel | Marks, paths and spacing as set | Same |
| Camera | Exact: lens, height, move and spacing | Same |
| Props | Shown at their marks; one that is taken or held is **hidden** while held, and the prompt says who holds it | Follow the holder's hand |
| Prompt | Describes the acting in full ("Chase puts a hand on his hip and flicks a dismissive hand at Ethan") and says the reference sets placement and camera only | Says to follow the reference motion closely |

A shot can only be Detailed when every acting character in it has a library clip. Otherwise it
stays Simple. That keeps the in-between out by construction.

The camera is the one thing the model copies precisely in both approaches. That makes spacing on
camera moves more important, not less.

## Held props, revised

One field on an object's clip, **Held by** (a character, and which hand), does both jobs:

- **Simple shot:** the prop is hidden in the previz while held, and the prompt gets "Ethan holds
  the can in his right hand", with the can's picture among the references. Nothing has to line up
  with a hand.
- **Detailed shot:** the prop is attached to that hand's bone and moves with the motion clip.

Hand-overs stay a split clip with a different holder. The bone attachment only matters once
library clips exist, so it comes second.

## Effect on the Lab short

- **Simple** covers nearly all of it. The dialogue scenes (S02, S03, S10, S11, S13, S15–S18) are
  poses plus a full acting description. The montage takes (S05, S06) are poses plus "Ethan takes the
  can", with the can hidden while held. The masters are marks, paths and camera.
- **Detailed** is only worth it where the exact timing of a body action is the joke:
  - Ethan's run-in landing on "And three!" (S01);
  - the dive (S12);
  - the ball catch (S08).
- **The motion library shrinks.** The 12 talking gestures are better as prompt text plus a held
  pose. Generate only the motions whose shape and timing a prompt can't pin down:
  1. run in and plant;
  2. push a cart;
  3. reach and take;
  4. place on a shelf;
  5. catch;
  6. crouch and spring;
  7. flail in the air;
  8. land sprawled;
  9. draw a bow;
  10. table-tennis swing.

  That's 10 billable runs instead of 30.
- **Poses matter more.** In Simple shots, the held pose is the acting signal the model sees. The
  pose list needs the film's key poses:
  - a hand on one hip;
  - a stop hand;
  - hands raised in a startle;
  - a hand to the head;
  - a wide stance with arms out;
  - slumped in a box;
  - seated with hands forward.

## A/B test result (MiniMax H3, 768P, 6 s)

The shot: the Lab short's opening, 0–6 s of the sample project. Chase and Orange count, Ethan
rushes in from the left, plants himself between them, the apple drops and rolls, and Ethan starts
talking.

- Both variants used the same project data, camera, prompt and four reference pictures (Ethan,
  Chase, Orange Scientist, Lab Floor), and the same settings.
- The only difference was the previz body motion:
  - **A:** today's procedural motion (walk cycle while moving, generic arm motion after).
  - **B:** Simple (each body holds its pose, with no procedural motion; Ethan glides in with his
    arms out).
- The previz was captured frame by frame at 30 fps.

| | A: procedural motion | B: held poses (Simple) |
| --- | --- | --- |
| Camera, framing, positions, timing | Followed the previz | Followed the previz |
| Ethan's entrance | A plain walk, copied from the walk cycle | A low, fast dash with real leg action; **no glide** |
| Ethan's landing | A forward lunge with one arm reaching | **Wide stance with both arms flung out**, as scripted and as in the original film |
| Apple drop and roll, bow lowering | Yes | Yes |

**Verdict:** the held pose did not come out as a glide. MiniMax animated the travel itself and
took the held pose as the target pose, which is the acting the script asked for. The procedural
walk and arm motion were copied as plain, generic movement. Simple is the right default.

This is one sample per variant (no fixed seed), so it shows the direction, not a measured rate.
Each render billed 12 s (6 s of reference video in, 6 s out). The generated audio was not
reviewed.

## What is built (from this decision)

- **Render mode.** The 3D preview still animates every motion so the director can judge the
  acting. While the previz is captured for a video model (Render → Capture previz), bodies hold
  their pose instead of playing procedural motion, unless the action has a real motion clip (an
  animated GLB). Props held in a hand are hidden in that capture. Shots where every acting body
  has a clip are marked detailed, and the prompt then asks the model to follow the motion closely.
- **Paths become words.** Each shot's prompt reads the paths through that shot's own camera:
  where a move starts and ends on screen (or off screen), who it passes in front of or behind,
  whether it comes towards the camera, and its spacing. The words are rebuilt from the current
  project at render time, so a path edited in the preview reaches the prompt as soon as the edit
  is made. The Path panel shows the wording under the path.
- **Framing words.** Each shot states the lens ("20 mm ultra-wide lens") and how tall the
  characters stand in frame ("about a third of the frame tall").
- **Held by.** An object's action can be held by a character (right hand, left hand, both hands)
  or ride on top of a character or object. The prop follows the holder in the preview, stays where
  it is let go, and the prompt says who holds it.
- **The set matches its picture.** A set picture has the camera it was taken from (Sets → Picture
  camera: look through it with the picture on top, line the shapes up, save the view). A set can
  have more pictures for reverse angles. Each render sends the picture whose camera is nearest the
  shot's camera and tells the model how the shot's camera differs ("turned about 42° to the left,
  1.5 m further in, on a 46 mm lens instead of 24 mm: keep the set's layout exactly and change only
  the perspective"). The vision check now photographs the block-out from the picture's camera.
- **References are numbered.** The prompt names every picture it is sent with, in the order they
  are sent ("@Image1 is Ethan's character sheet … @Image4 is the set (Lab Floor)"), and says what
  the block-out video is for.

## Style and lighting per scene or shot

One global style frame cannot cover a film whose lighting changes (the darkened table-tennis room,
the sunny pool, the gadget's glow). Looks now stack, the most specific winning:

1. **Style** (Cast stage): the rendering style, materials and palette for the whole film. It opens
   every prompt, and its picture (if any) is sent as the style reference.
2. **Set lighting** (Sets stage): each set's own lighting and mood, and its pictures.
3. **Beat look** (timeline → Location panel): lighting and a look note for one beat, for example a
   wardrobe change ("only lime-green swim trunks") or night in the same set. Optional picture.
4. **Shot look** (camera → Edit): lighting and a look note for one shot, for example the gadget
   lighting up or the pool turning into the tiled chamber, with an optional look picture (the
   sample uses the tiled-chamber picture this way).

The prompt writes the beat's lighting in the setting line, adds a shot's lighting or look only when
it differs, and sends a look picture in place of nothing else (it joins the character, set and
style pictures). Workflow: pick the style once, give each set its lighting and pictures, and add
beat or shot looks only where the film changes. A look that recurs across many beats is a sign it
should be its own set.
