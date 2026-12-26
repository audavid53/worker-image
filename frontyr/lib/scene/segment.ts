// What a video model is told about a sequence of AI-built scenes. Everything here is read from the
// played scene (measured clips and sampled positions), so the words match the picture; the plan adds
// what cannot be measured: intention, poses, weight, contact and what must match across cuts.
import { beatSpans, r2 } from "../directed";
import type { Act, DirectedBeat, MeasuredClip, Project, RenderSegment, SeenAt } from "../types";
import type { SegmentData } from "../render";
import { sketchNotes } from "./brief";
import { MOVE_NAME, facingName } from "./measure";
import { plansCut, type Move } from "./words";

export const TAG: Record<Move, string> = { still: "Static shot", in: "Push in", out: "Pull out", track: "Tracking shot", orbit: "Truck left,Pan right", up: "Pedestal up", down: "Pedestal down" };
const clean = (s: string) => s.trim().replace(/[.;\s]+$/, "");
const low = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const says = (s: string) => !!s.trim() && !/^(none|no|nothing( carries over)?|n\/a|not set)\.?$/i.test(s.trim());

export const sideOf = (x: number) => (x < -1.05 ? "off-screen left" : x > 1.05 ? "off-screen right" : x < -0.33 ? "frame left" : x > 0.33 ? "frame right" : "centre frame");
const sizeOf = (tall: number) => (tall >= 2.6 ? "in close-up" : tall >= 1.5 ? "from the chest up" : tall >= 1.1 ? "from the waist or knees up" : tall >= 0.85 ? "filling the frame height" : tall >= 0.6 ? "about two-thirds of the frame tall" : tall >= 0.42 ? "about half the frame tall" : tall >= 0.26 ? "about a third of the frame tall" : "small in the frame");

const nearest = (list: SeenAt[] | undefined, t: number) => list?.reduce<SeenAt | undefined>((b, s) => (!b || Math.abs(s[0] - t) < Math.abs(b[0] - t) ? s : b), undefined);

/** A planned camera with no built scene is only called static when the plan says so; its own words carry any move. */
const stands = (move: string) => !says(move) || (/\b(static|locked|still|fixed|no (camera )?mov)/i.test(move) && !/\b(orbit|track|dolly|push|pull|crane|rise|pan|tilt|follow|chase)/i.test(move.replace(/\bno [^;.]*/gi, "")));

/** The camera in words, from its measured clip. */
export function cameraWords(c: MeasuredClip, names: Record<string, string>): string {
  const d = c.data;
  const on = d.on ? (names[String(d.on)] ?? String(d.on)) : "the action";
  const el = Number(d.elevation ?? 0);
  const move = d.move as Move;
  const turned = Math.abs(Number(d.turned ?? 0));
  const how = move === "still" ? "The camera holds still" : `The camera ${low(MOVE_NAME[move] ?? "moves")}${move === "track" ? ` with ${on}` : ""}${Number(d.travel) >= 0.3 ? `, ${d.travel} m` : ""}${move === "orbit" ? `, ${turned}° around ${on}` : ""}`;
  const size = Number(d.tallFrom ?? 0);
  const grows = size && Number(d.tallTo) / size;
  return `${on} ${size ? sizeOf(size) : "in view"}${grows && (grows > 1.35 || grows < 0.74) ? `, ending ${sizeOf(Number(d.tallTo))}` : ""}, ${d.angle !== undefined ? facingName(Number(d.angle)) : "seen from the front"}, camera ${Math.abs(el) < 8 ? "at their level" : `${Math.abs(el)}° ${el > 0 ? "above, looking down" : "below, looking up"}`}, ${d.lens} mm lens. ${how}.`;
}

/** One beat of the plan for the video model: the action first, so that is what stays when space runs out. */
function actText(a: Act, before: Act | undefined): string {
  const part = (label: string, s: string) => (says(s) ? `${label}${low(clean(s))}` : "");
  return [clean(a.action), a.intent !== before?.intent ? part("feels like: ", a.intent) : "", part("ends ", a.to), part("path: ", a.path), part("speed: ", a.spacing), part("weight: ", a.weight), part("follows through: ", a.secondary), part("contact: ", a.contact)].filter(Boolean).join("; ");
}

export function collectScenes(project: Project, segment: RenderSegment): SegmentData {
  const names = Object.fromEntries(project.characters.map((c) => [c.id, c.name]));
  const name = (id?: string) => (id ? (names[id] ?? id) : "");
  const spans = beatSpans(project).filter((s) => s.start < segment.end - 0.01 && s.end > segment.start + 0.01);
  const env = project.environments.find((e) => e.id === spans[0]?.beat.environmentId);
  const who = new Set(spans.flatMap((s) => [...s.beat.who, ...s.beat.lines.map((l) => l.who)]));
  const shots: SegmentData["shots"] = [];

  for (const { beat: b, start } of spans) {
    const at = (t: number) => r2(Math.min(segment.end, Math.max(segment.start, start + t)) - segment.start);
    const clips = b.measured ?? [];
    const cams = clips.filter((c) => c.track === "camera");
    // A camera that skips in an unbroken shot is a flaw in the block-out. Told as two shots, a video model plays the action twice.
    const oneTake = cams.length > 1 && !plansCut(b.camera.move);
    const views: MeasuredClip[] = oneTake ? [{ ...cams[0], end: cams[cams.length - 1].end }] : cams.length ? cams : [planned(b)];
    views.forEach((cam, i) => {
      if (start + cam.end <= segment.start + 0.01 || start + cam.start >= segment.end - 0.01) return;
      const mine = (c: { start: number }) => c.start < cam.end - 0.01 && (i === 0 || c.start >= cam.start - 0.01) && start + c.start < segment.end - 0.01;
      const from = Math.max(cam.start, segment.start - start);
      const acts = clips.filter((c) => c.track === "action" && mine(c));
      const own = env && b.environmentId !== env.id ? project.environments.find((e) => e.id === b.environmentId) : undefined;
      // The plan's own sentence leads, over the whole beat; the scene's cues give the exact moments in it.
      // Each beat of the plan is one line at the seconds its own cue plays; older shots have one line for all of it.
      const cue = (a: Act) => clips.find((c) => c.cue === a.id);
      const planned = (b.acts ?? []).filter((a) => a.action.trim()).map((a) => ({ a, start: cue(a)?.start ?? a.start, end: cue(a)?.end ?? a.end }));
      const beats = planned.filter(mine).map((x) => ({ at: at(x.start), end: at(x.end), who: name(x.a.who), text: actText(x.a, planned[planned.indexOf(x) - 1]?.a) }));
      if (beats[0] && i === 0 && says(b.emotion)) beats[0].text += `; ${low(clean(b.emotion))}`;
      const main = planned.length
        ? beats
        : i === 0
          ? [{ at: at(0), end: at(b.seconds), who: name(b.who[0]), text: [clean(b.action), says(b.startPose) ? `starts ${low(clean(b.startPose))}` : "", says(b.endPose) ? `ends ${low(clean(b.endPose))}` : "", says(b.emotion) ? low(clean(b.emotion)) : "", says(b.weight) ? low(clean(b.weight)) : ""].filter(Boolean).join("; ") }]
          : [];
      const named = planned.some((x) => cue(x.a));
      const detail = acts.filter((c) => !(planned.length && (named ? planned.some((x) => x.a.id === c.cue) : true)) && !(acts.length === 1 && b.action.startsWith(clean(c.label).slice(0, 40)))).map((c) => ({ at: at(c.start), end: at(c.end), who: name(c.who), text: clean(c.label) }));
      const effects = clips.filter((c) => c.track === "effects" && mine(c)).map((c) => ({ at: at(c.start), end: at(c.end), who: "Effects", text: clean(c.label) }));
      const only = acts.length === 1 && !detail.length ? acts[0] : undefined;
      if (only && !planned.length && main[0]) Object.assign(main[0], { at: at(only.start), end: at(only.end) });
      const move = cam.data.move as Move | undefined;
      const tag = move ? `[${TAG[move] ?? "Static shot"}]` : stands(b.camera.move) ? "[Static shot]" : "";
      shots.push({
        id: `B${spans.findIndex((s) => s.beat === b) + 1}${views.length > 1 ? String.fromCharCode(97 + i) : ""}`,
        from: at(cam.start),
        to: at(cam.end),
        camera: oneTake ? `One unbroken shot, no cuts. ${cams.map((c) => cameraWords(c, names)).join(" Then, without a cut: ")}` : cams.length ? cameraWords(cam, names) : `${[b.camera.size, b.camera.angle, b.camera.height, b.camera.lens].filter(says).map(clean).join(", ")}. ${says(b.camera.move) ? `${clean(b.camera.move)}${says(b.camera.follows) ? `, on ${b.camera.follows}` : ""}.` : ""}`,
        tags: tag,
        moments: oneTake ? cams.map((c) => ({ at: at(c.start), end: at(c.end), tag: `[${TAG[c.data.move as Move] ?? "Static shot"}]` })) : tag ? [{ at: at(cam.start), end: at(cam.end), tag }] : [],
        framing: "",
        blocking: b.who.flatMap((id) => {
          const s = nearest(b.seen?.[id], from + 0.01);
          if (!s) return i === 0 && !b.seen ? [`${name(id)}: ${low(clean(b.staging.screenStart))}`] : [];
          const [, x, , tall, , facing] = s;
          if (tall <= 0 || Math.abs(x) > 1.6) return [`${name(id)}: ${x > 1.05 && x < 8 ? "off-screen right" : x < -1.05 ? "off-screen left" : "out of frame"}`];
          return [`${name(id)}: ${sideOf(x)}, ${facingName(facing)}`];
        }),
        movement: clips
          .filter((c) => c.track === "path" && mine(c))
          .map((c) => `${name(c.who)} travels ${c.data.metres} m from ${c.data.from} to ${c.data.to}${cams.some((v) => v.data.move === "orbit") ? "" : `, ${c.data.nearer}`}, from ${at(c.start).toFixed(1)} to ${at(c.end).toFixed(1)} s, ${c.data.pace}${Number(c.data.rise) > 0.2 ? `, rising ${c.data.rise} m` : ""}${c.data.drop ? `, ending ${c.data.drop} m lower` : ""}`)
          .concat(!b.measured && i === 0 && says(b.path) ? [`${name(b.who[0])}: ${low(clean(b.path))}, ending ${low(clean(b.staging.screenEnd))}`] : []),
        holds: [],
        look: { lighting: (own ?? env)?.lighting || project.style.lighting, grade: "" },
        perspective: "",
        detailed: b.scene?.by === "ai",
        notes: [
          own && i === 0 ? `Now in ${own.name}: ${own.description}` : "",
          i === 0 && says(b.surroundings) ? `Surroundings: ${clean(b.surroundings)}` : "",
          i === 0 && says(b.eyeline) ? `${name(b.who[0])} looks at ${low(clean(b.eyeline))}` : "",
          i === 0 && says(b.staging.depth ?? "") ? `Depth: ${low(clean(b.staging.depth!))}` : "",
          i === 0 && says(b.camera.timing ?? "") ? `The camera ${low(clean(b.camera.timing!))}` : "",
          i === 0 && start > segment.start && says(b.cut.point ?? "") ? `The cut lands ${low(clean(b.cut.point!))}` : "",
          i === 0 && start > segment.start && says(b.cut.mustMatch) ? `Across the cut, match ${low(clean(b.cut.mustMatch))}` : "",
          ...sketchNotes(b).filter((s) => mine({ start: s.at })).map((s) => `From ${at(s.at).toFixed(1)} to ${at(s.end).toFixed(1)} s: ${clean(s.text)}`),
        ].filter(Boolean),
        actions: [...main, ...detail, ...effects].filter((a) => a.text),
        dialogue: b.lines.filter((l) => mine({ start: l.at })).map((l) => ({ at: at(l.at), end: at(l.at + l.seconds), who: name(l.who), delivery: l.delivery, text: l.text })),
        sounds: [...planned.filter((x) => says(x.a.cues) && x.a.cues !== b.sound && mine(x)).map((x) => ({ at: at(x.start), text: clean(x.a.cues) })), ...clips.filter((c) => c.track === "sound" && !c.data.line && mine(c)).map((c) => ({ at: at(c.start), text: clean(c.label) })), ...(i === 0 && says(b.sound) ? [{ at: at(0), text: clean(b.sound) }] : [])].filter((x, k, all) => all.findIndex((y) => y.text === x.text) === k),
      });
    });
  }

  return {
    segment,
    duration: segment.end - segment.start,
    environment: env ? { name: env.name, description: [env.description, env.layout, env.landmarks ? `Landmarks: ${env.landmarks}` : ""].filter(Boolean).join(" "), lighting: env.lighting, mood: env.mood } : undefined,
    characters: project.characters.filter((c) => who.has(c.id)).map((c) => ({ name: c.name, look: [c.prompt || c.appearance, c.clothes, c.carries && !/^nothing/i.test(c.carries) ? `carries ${c.carries}` : ""].filter((x): x is string => !!x).map(clean).join("; ") })),
    props: [],
    shots,
    ambience: [],
    scriptAction: [],
  };
}

/** A beat with no built scene still has a camera: the plan's. */
const planned = (b: DirectedBeat): MeasuredClip => ({ id: "plan", track: "camera", label: b.camera.move, start: 0, end: b.seconds, data: {}, matchesPlan: true });

/** Beats of this sequence whose camera jumps though the plan is one unbroken shot. Video models turn that into a repeated action. */
export const cameraJumps = (project: Project, segment: Pick<RenderSegment, "start" | "end">): number[] =>
  beatSpans(project).flatMap(({ beat: b, start }, i) =>
    start < segment.end - 0.01 && start + b.seconds > segment.start + 0.01 && !plansCut(b.camera.move) && (b.measured ?? []).filter((c) => c.track === "camera").length > 1 ? [i + 1] : [],
  );
