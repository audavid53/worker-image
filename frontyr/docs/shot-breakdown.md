# Breaking a reference video into Frontyr

The goal is to turn a professionally directed clip into Frontyr's own editable pieces, so the
shot can be rebuilt, changed and re-prompted. This is the plan for the reverse-engineering step
and for the directing skill built from it. Keep only the systems a shot needs to be rebuilt, so the
result stays easy to edit.

## The pipeline

1. **Cut**: split the video at its edits. Each continuous shot is one unit, as Shot Reader expects.
2. **Read**: for each shot, get a shot sheet. The source is
   [Shot Reader](https://huggingface.co/voyager-so/shot-reader-8b), a Qwen3-VL-8B fine-tune
   (Apache 2.0). Claude reading the same 16 frames with the same schema is the fallback. The
   sheet gives the camera's height, pitch, field of view and move, and the framing. For each
   subject it gives class, size, posture and a timed ground path (position and facing). It also
   lists events ("P01 reaches door") and set pieces (walls and props, with size and yaw).
3. **Spacing**: Shot Reader's paths are piecewise linear, so spacing has to be measured. Sample
   each subject's distance along its path over time, and fit Frontyr's spacing presets: split the
   time where the speed changes character, and pick the closest preset for each section. This is
   the part that makes a move feel professional.
4. **Map**: write the beat into the project (table below), then review it in the shot view.
5. **Learn**: save each breakdown (sheet + fitted spacing + the human corrections) as an example
   for the directing skill.

## How a shot sheet maps onto Frontyr

| Shot sheet | Frontyr |
| --- | --- |
| `shot.start` / `end` | A shot clip on the camera's lane (Camera tab) |
| `camera.move` static, pan, tilt, push_in, pull_out, truck, crane, orbit | Shot preset + motion (static, pan, tilt, dolly in/out, truck, crane, arc) |
| `camera.move` follow, or any compound move | Free camera: a path with focus keys and spacing keys |
| `camera.framing` wide / full / medium / close | Shot size |
| `camera.angle`, `pitch_deg`, `height_m` | Camera height (ground, low, eye, high, overhead); free camera point height |
| `camera.fov_deg` | Lens (mm), from the horizontal field of view |
| `camera.handheld` | Motion: handheld |
| subject `class`, `size_m` | A cast character (rigged body), or an object (library prop, block-out or Tripo) |
| subject `posture` stand / sit | Pose per motion section |
| subject `path` keys `{t, pos_m, facing_deg}` | Start mark (x, z, facing) + the action's path points; positions are metres, origin under the first-frame camera |
| timing between path keys | Path · spacing lane: keys, a preset per section, pace, hold |
| events `{t, what}` | Action · motion keys: a section per event, with its motion and pose |
| set walls, props | Location objects (size, position, yaw) |

## What Frontyr still needs, kept to major systems

The first measured reference film (`reference-lab-short.md`) reorders this list: held props and
spacing on preset camera moves come first. The items below matter once there are several
reference films.

1. **Shot sheet import.** Paste or upload a sheet (or a video that Claude reads) to create a beat:
   cameras, shot clips, marks, paths, motion sections and set pieces. Everything it creates stays
   editable in the timeline.
2. **Camera keys on the free camera.** Its path already carries position and height. Each point
   also needs a lens (zoom and dolly-zoom) and, optionally, a tilt or roll override. One
   timeline, with keys that hold those values.
3. **Facing along a path.** A subject's facing comes from its direction of travel, plus an end
   facing. Walking backwards, side-stepping or looking around while moving needs facing keys on
   the action timeline.
4. **A motion library.** Ready-made motions and poses that any rigged body can play, picked per
   motion section (see the next section).

Leave these out for now; the prompt covers them: lighting changes, depth of field and focus
pulls, crowd simulation, cloth and hair, facial performance.

## Motions and poses

- **Generate once with UniMate, keep forever.** Build a fixed set of about 30 motions (walk,
  run, sit down, stand up, wave, point, pick up, turn, fall, jump, idle variations…). Run each
  once on the shared rig, store the GLB under the project's media, and offer it as a library
  motion: no worker cost when it is used again. We own these outputs.
- **Blender** stays for object motion (doors, lids, spins, falls), baked from recipes onto object
  models.
- **Mixamo** is free to use inside your own films, but Adobe's terms forbid redistributing its
  animation files on their own. A library inside the app, which serves those files to every user,
  needs Adobe's permission first. The files must also be retargeted from the Mixamo skeleton to
  our rig. Fine for personal tests; for the product, use UniMate output or openly licensed mocap
  (for example CMU's), and check each licence.
- **Poses** stay as joint presets on the rig (no files), so they are free and editable.
