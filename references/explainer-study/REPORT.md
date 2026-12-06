# Explainer lessons: reference study

This study measured two animated lesson films for the **Explainer** project type, frame by frame:
- **Film A:** 4 min 34 s, 640×360, 23.976 fps, narrated, about mythic story structure.
- **Film B:** 5 min 49 s, same format, narrated, about learning through play.

It is a private study. The films, their frames, audio and copy are **not stored or reused**. Only derived numbers and rules are kept here, in `measurements.json`.

Tools: `tools/reference-analyser/` (`measure`, `segment`, `moves`) plus Silero VAD for narration coverage. Word timing still needs a transcription key (see the end of this page).

## 1. What each film is made of

**Film A: ink on parchment, silhouette actors.**
- **Look:** warm parchment ground (`#E9CDAE` → `#CCAC8A`), a hand-inked display face and black ink.
  - Acts change tint: pale sage and sun for the "ordinary world", near-black and oxblood for trials (`#0B0403`, `#3F1919`), a pale cyan around the reward and return, then back to parchment.
- **Character scenes:** stylised, faceless 3D silhouettes with long limbs, lit with rim and sun in painterly, sparse sets.
  - They act each story stage: digging, reaching, sword fights, a fall, a glowing reward.
- **Illustrated scenes:**
  - **A recurring ink diagram** is the spine of the film. A brush circle draws on, splits into two halves (two worlds), then grows numbered nodes with labels.
  - **Kinetic words**: a cloud of story titles in 3D type.
  - **An open book** whose pages hold line drawings that apply the idea to examples.
  - **A full-screen quote card.**
  - **Ink-blot icon morphs.**
- **The hybrid move:** each stage's name stands as **large 3D letters inside the character scene's set**, weathered into the landscape like a monument. The character acts the stage in front of its own label.

**Film B: flat colour chapters, a mascot cast.**
- **Look:** each chapter owns one saturated background colour: green `#05B04B`, grey `#686868`, blue `#0162A2`, yellow `#FCC004`, orange `#F77D1C`, then green again.
  - There is no gradient world. The chapter colour *is* the set.
- **Character scenes:** a recurring cast of round seedling mascots, cel-animated with simple faces, acting small vignettes such as playing, being told off, sitting in class and building.
- **Illustrated scenes:**
  - **Concept objects with faces:** a cube, a pyramid and a cylinder are the "learning material".
  - **Giant hands** stand in for the adult or teacher, placing and taking things.
  - **A grey papercraft pop-up book** (0:33–0:57) shows the "old school". Desaturation marks the problem; the pages turn, desks fold up and the hand lifts the mascot out.
  - **A data glyph** (bar chart).
  - **A drawings-on-a-desk collage.**
- **Bookends:** the film opens and closes in the same green chapter with the same mascot in the same hand.

## 2. Measured grammar

| Measure | Film A | Film B | Template default |
|---|---|---|---|
| Hard cuts per 10 s | 1.39 | 1.03 | **≈1.2** |
| Shot length (median, p25–p75) | 2.6 s (1.3–9.4) | 4.2 s (0.8–9.3) | **3 s median, with long takes** |
| Longest continuous take | 68 s | 47 s | **one scene can be a single 15–60 s take** |
| Camera: hold / drift / move | 67 / 8 / 25 % | 89 / 2 / 9 % | **hold ≥ 70 %** |
| Move events per 10 s | 3.6 | 2.6 | **3** |
| Move length (median) | 14 frames | 9 frames | **9–14 frames** |
| Move envelope (attack / release) | 3 / 5 frames | 2 / 4 frames | **snap in 2–3 frames, settle in 4–5** |
| Pull-outs vs push-ins | 38 vs 32 | 30 vs 15 | **reveal by pulling out** |
| Zoom per move (median) | 19 % | 14 % | **12–20 %** |
| Narration coverage | 85 % | 96 % | **wall-to-wall narration** |
| Narration pauses | p90 0.6 s, max 2.2 s | p90 0.3 s, max 1.7 s | **breaths of ≤ 2 s; no silent beats** |
| Narration starts at | 13.8 s (after the opener) | 6.9 s | **in the first 2 s of the lesson** |

Few hard cuts with short median shots means most scene changes are **transitions inside the picture**, not cuts:
- an ink line draws on into the next shape
- a page turns
- a word pulls back into the set behind it
- a hand carries the character into the next world
- the background colour floods to the next chapter

The cut detector reads many of these as one long "shot". That is why the longest takes run 47–68 s.

## 3. Structure (mapped to beats)

**Film A:**

| Time | Beat | Scene kind |
|---|---|---|
| 0–13 s | Opener (channel ident) | not part of a lesson template |
| 13–30 | Hook: familiar heroes, "what do they share?" | character (a silhouette line-up) |
| 30–43 | Who found the pattern; a cloud of story titles | illustrated (kinetic type) |
| 43–63 | **The model**: circle → two worlds → numbered stages | illustrated (the spine diagram) |
| 63–160 | **Walk the model**: one stage per 6–12 s, each with its 3D word in the set | character, with an in-world title |
| 160–205 | **Apply it**: an example drawn in a book, stage by stage | illustrated (book pages, line art) |
| 205–235 | **Turn it on you**: your own journey and fears | character → illustrated (a planet and a monster) |
| 235–255 | Quote card, then the diagram recap | illustrated |
| 255–262 | Final image (the reward icon) | illustrated |

**Film B:**

| Time | Beat | Scene kind |
|---|---|---|
| 0–7 s | Partner card | not part of a lesson template |
| 7–33 | Hook: a child playing; why play matters | character, green chapter |
| 33–57 | **The problem**: school as a grey pop-up book | illustrated (papercraft), grey chapter |
| 57–80 | Evidence 1: animals and young play | character, blue chapter |
| 80–122 | The concept: learning materials as characters | illustrated (shape characters and hands), yellow |
| 122–198 | Evidence 2: guided play, an adult beside the child | character, orange and yellow |
| 198–279 | What it looks like: a group building and drawing | character, green |
| 279–330 | Payoff: the grown-up builder | character, orange and yellow |
| 330–349 | Bookend in the hand, end card | character, green |

**Share by eye, sampled every 5 s:**
- **Film A:** about 55 % character and 45 % illustrated.
- **Film B:** about 75 % character and 25 % illustrated.

## 4. Rules for the Explainer template

1. **Script first, narration-led.** The voice-over runs wall to wall and the picture follows it.
   - A scene is one to three narration sentences: **8–20 s**, with longer for the walkthrough of the model.
   - The scene's length comes from the narration timing, never the other way round.
2. **The lesson arc:** hook (character) → the idea (illustrated model) → walk the model (character scenes, one per part) → apply it (illustrated example) → turn it on the viewer → recap of the model → final image. Film B's version: problem → evidence → concept → what good looks like → payoff, with a bookend.
3. **One spine graphic per lesson.** A diagram, object or icon introduced early, revisited and finally recapped. It changes state between visits: drawn on, split, gaining nodes, a node lit. *Requirement:* illustrated scenes share **project-level motifs** whose state carries over from scene to scene.
4. **Colour marks the chapter.** Each chapter, or story stage, owns a tint, and the bookend returns to the first one. A desaturated chapter marks "the problem". *Requirement:* the project style spec holds a **tint for each chapter**, and every scene names its chapter.
5. **Label in the world.** In character scenes, the term being taught stands inside the set as large type, or rises from it. *Requirement:* a character scene can carry a **title layer**. Either the block-out includes a text object the video model renders, or the style runtime composites it over the generated clip with alpha.
6. **Join, don't cut.** Write a transition into every scene: an ink draw-on, a page turn, a word pull-back, a colour flood, or a carry (a hand or a character takes the viewer through). Hard cuts are about 1 per 10 s.
7. **Snap, then hold.** The camera holds ≥ 70 % of the time. Moves are short (9–14 frames, a 2–3 frame attack) and reveals pull out.
8. **Metaphor objects act.** Abstract things (shapes, data, ideas) get faces or hands and perform. A giant hand is the "outside force". In illustrated scenes these are the "characters".
9. **Bookend:** the last scene answers the first visually, with the same character, place or object.

## 5. Styles this adds to the library

The references suggest three style packs besides papercraft. Each is defined by its *grammar*, never by copying either film's art.

| Style | From | Grammar |
|---|---|---|
| **papercraft** (first) | Film B's pop-up book (and `xikhar/papercraft`) | pop-up cards on hinges, page turns as transitions, a grey "problem" variant |
| **ink & parchment** | Film A | parchment ground with a fibre texture, brush-circle draw-ons, hand-inked display type, ink-blot morphs, a tint for each act, book-page line drawings |
| **flat chapters** | Film B | one flat saturated colour for each chapter, round mascot props, concept shapes with faces, giant-hand device, colour-flood transitions |
| **clean explainer** | the earlier product study | near-white UI, kinetic type, 3D cursors |

## 6. Not yet measured

- **Words per second and word timings.** Transcription is blocked here: there is no `OPENAI_API_KEY` in this session for `transcribe.mjs`, and the network blocks Hugging Face, so a local Whisper model can't be downloaded. Run `transcribe.mjs` where a key exists to fill this in. Until then, use about 2.5 words/s, the pace Frontyr's prompts already assume.
- **The example script outline** you mentioned has not been uploaded yet. When it arrives, map it onto section 3's arc and adjust the script schema.

## Reproduce

From the repository root, for each film:

```bash
node tools/reference-analyser/measure.mjs ffmpeg film.mp4 frames.json
```

```bash
node tools/reference-analyser/segment.mjs frames.json shots.json
```

```bash
node tools/reference-analyser/moves.mjs frames.json shots.json ffmpeg film.mp4 moves.json
```

Narration coverage comes from Silero VAD (bundled with `faster-whisper`) on 16 kHz mono audio. Note that `measure.mjs` assumes an 854 px source width for its pan figures. These films are 640 px wide, so their pan speeds read about 33 % high (854 ÷ 640). Zoom and timing figures are unaffected.
