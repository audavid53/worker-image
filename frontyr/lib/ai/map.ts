// Map AI outputs onto the project model (pure; used by API routes and tests).
import { planLabel } from "../overlay";
import { ACT_FIELDS, scaleActs, tidyActs } from "@/lib/acts";
import { FIELD_PATHS, layLines, setField, SHOT_PATHS } from "@/lib/directed";
import { buildTimeline, TRACK_COLORS } from "@/lib/build-timeline";
import { shotLabel } from "@/lib/camera";
import { BEAT_COLORS, CHARACTER_COLORS } from "@/lib/samples";
import type { ActionClip, Character, DirectedBeat, Environment, Project, SceneObject, ScriptBeat, ShotClip, SoundClip, Timeline } from "@/lib/types";
import { uid } from "@/lib/utils";
import type { BreakdownAI, CastAI, EnvironmentAI, ScriptAI, TimelineAI, WorldAI } from "./schemas";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32) || "x";
const hex = (s: string, fallback: string) => (/^#[0-9a-f]{6}$/i.test(s) ? s : fallback);
const r2 = (n: number) => Math.round(n * 100) / 100;

export function mapScript(ai: ScriptAI): Pick<Project, "title" | "story" | "outline" | "script" | "characters" | "environments"> {
  const charIds = new Map<string, string>();
  const characters: Character[] = ai.characters.map((c, i) => {
    const id = slug(c.key || c.name);
    charIds.set(c.key, id);
    charIds.set(c.name.toLowerCase(), id);
    const color = CHARACTER_COLORS[i % CHARACTER_COLORS.length];
    return {
      id,
      name: c.name,
      color,
      role: c.role,
      description: c.description,
      appearance: "",
      personality: "",
      want: "",
      need: "",
      flaw: "",
      arc: "",
      voice: "",
      prompt: c.description,
      blockout: { kind: "humanoid", height: 1.7, build: "average", head: "sphere", body: "capsule", color, accent: "#ffffff", eyes: 2 },
    };
  });
  const envIds = new Map<string, string>();
  const environments: Environment[] = ai.environments.map((e) => {
    const id = slug(e.key || e.name);
    envIds.set(e.key, id);
    envIds.set(e.name.toLowerCase(), id);
    return { id, name: e.name, description: e.description, mood: "", lighting: "", prompt: e.description, size: [10, 10], floorColor: "#eef2e6", skyColor: "#f8fbf4", objects: [] };
  });
  let k = 0;
  const script: ScriptBeat[] = ai.beats.map((b, i) => ({
    id: `b${i + 1}`,
    sequence: b.sequence,
    title: b.title,
    summary: b.summary,
    color: BEAT_COLORS[i % BEAT_COLORS.length],
    scenes: b.scenes.map((s, j) => ({
      id: `b${i + 1}s${j + 1}`,
      environmentId: envIds.get(s.environmentKey) ?? envIds.get(s.environmentKey.toLowerCase()) ?? environments[0]?.id ?? "",
      blocks: s.blocks.map((bl) => {
        const start = Math.max(0, r2(bl.start));
        const end = Math.max(start + 0.5, r2(bl.end));
        const id = `k${++k}`;
        if (bl.kind === "dialogue") {
          const speakers = bl.speakers.map((sp) => charIds.get(sp) ?? charIds.get(sp.toLowerCase())).filter((x): x is string => !!x);
          return { id, kind: "dialogue" as const, start, end, characterIds: speakers.length ? speakers : [characters[0]?.id ?? ""], delivery: bl.delivery, text: bl.text };
        }
        return { id, kind: bl.kind, start, end, text: bl.text };
      }),
    })),
  }));
  return {
    title: ai.title,
    story: { logline: ai.logline, premise: ai.premise, tone: ai.tone, charactersOverview: ai.charactersOverview, environmentsOverview: ai.environmentsOverview },
    outline: ai.outline.map((o, i) => ({ id: `o${i + 1}`, ...o })),
    script,
    characters,
    environments,
  };
}

export function mapCast(ai: CastAI, characters: Character[]): Pick<Project, "style" | "characters"> {
  const byKey = new Map(ai.characters.map((c) => [c.key, c]));
  return {
    style: { ...ai.style, palette: ai.style.palette.map((p, i) => hex(p, CHARACTER_COLORS[i % CHARACTER_COLORS.length])) },
    characters: characters.map((c) => {
      const a = byKey.get(c.id) ?? byKey.get(c.name) ?? ai.characters.find((x) => x.key.toLowerCase() === c.name.toLowerCase());
      if (!a) return c;
      return {
        ...c,
        appearance: a.appearance,
        personality: a.personality,
        want: a.want,
        need: a.need,
        flaw: a.flaw,
        arc: a.arc,
        voice: a.voice,
        ttsVoice: a.ttsVoice,
        prompt: a.prompt,
        blockout: {
          ...a.blockout,
          height: Math.min(3, Math.max(0.3, a.blockout.height)),
          eyes: Math.min(5, Math.max(0, a.blockout.eyes)),
          color: hex(a.blockout.color, c.color),
          accent: hex(a.blockout.accent, "#ffffff"),
        },
      };
    }),
  };
}

export function mapObjects(objects: EnvironmentAI["objects"], prev: SceneObject[] = []): SceneObject[] {
  const used = new Set<string>();
  return objects.slice(0, 80).map((o, i) => {
    let id = o.id && prev.some((p) => p.id === o.id) ? o.id : `${slug(o.name)}-${i}`;
    while (used.has(id)) id = `${id}x`;
    used.add(id);
    const clampS = (v: number) => Math.min(60, Math.max(0.02, Math.abs(v)));
    return {
      id,
      name: o.name,
      shape: o.shape,
      position: [r2(o.x), r2(Math.max(0, o.y)), r2(o.z)],
      rotation: [0, r2(o.rotY), 0],
      scale: [clampS(o.sx), clampS(o.sy), clampS(o.sz)],
      color: hex(o.color, "#cbd5e1"),
      animated: o.animated,
      description: o.description,
    };
  });
}

export function mapEnvironment(ai: EnvironmentAI, env: Environment): Environment {
  return {
    ...env,
    description: ai.description || env.description,
    mood: ai.mood,
    lighting: ai.lighting,
    prompt: ai.prompt,
    size: [Math.min(60, Math.max(3, ai.width)), Math.min(60, Math.max(3, ai.depth))],
    floorColor: hex(ai.floorColor, env.floorColor),
    skyColor: hex(ai.skyColor, env.skyColor),
    objects: mapObjects(ai.objects, env.objects),
  };
}

/**
 * Merge the AI's blocking/camera pass over the deterministic timeline (which already holds
 * dialogue, scene and ambience lanes taken straight from the script).
 */
export function mapTimeline(ai: TimelineAI, project: Pick<Project, "script" | "characters" | "environments">): Timeline {
  const base = buildTimeline(project);
  const subjects = new Set([...project.characters.map((c) => c.id), ...project.environments.flatMap((e) => e.objects.map((o) => o.id))]);
  const trackFor = (subject: string) => {
    let t = base.tracks.find((x) => x.refId === subject && (x.group === "character" || x.group === "object"));
    if (!t) {
      const obj = project.environments.flatMap((e) => e.objects).find((o) => o.id === subject);
      t = { id: `t-${subject}`, group: "object", label: obj?.name ?? subject, refId: subject, color: TRACK_COLORS.object };
      base.tracks.splice(base.tracks.findIndex((x) => x.group === "audio"), 0, t);
    }
    return t;
  };
  let shotNo = 0;
  let n = 0;
  for (const b of ai.beats) {
    const beat = base.beats[b.beatIndex];
    if (!beat) continue;
    const inBeat = (s: number, e: number) => ({ start: Math.max(beat.start, r2(s)), end: Math.min(beat.end, Math.max(r2(s) + 0.3, r2(e))) });
    if (b.look && (b.look.lighting || b.look.grade)) beat.look = { lighting: b.look.lighting || undefined, grade: b.look.grade || undefined };
    if (b.marks.length) {
      beat.marks = {};
      for (const m of b.marks) if (subjects.has(m.subject)) beat.marks[m.subject] = { x: r2(m.x), z: r2(m.z), facing: r2(m.facing) };
    }
    if (b.actions.length) {
      base.clips = base.clips.filter((c) => !(c.kind === "action" && c.start >= beat.start && c.start < beat.end));
      for (const a of b.actions) {
        if (!subjects.has(a.subject)) continue;
        base.clips.push({
          id: `ai-a${++n}`,
          kind: "action",
          trackId: trackFor(a.subject).id,
          ...inBeat(a.start, a.end),
          label: a.label,
          subjectId: a.subject,
          motion: a.motion,
          pose: a.pose,
          sound: a.sound,
          pathNote: a.pathNote,
          motionNote: a.motionNote,
          path: a.path.slice(0, 24).map((p) => ({ x: r2(p.x), z: r2(p.z) })),
          facing: a.facing ?? undefined,
          ...(a.spacing && a.path.length ? { timing: { keys: [], speeds: [1], eases: [a.spacing] } } : {}),
          ...(a.holder && subjects.has(a.holder.subject) && a.holder.subject !== a.subject ? { holder: { id: a.holder.subject, at: a.holder.at } } : {}),
        } satisfies ActionClip);
      }
    }
    if (b.shots.length) {
      base.clips = base.clips.filter((c) => !(c.kind === "shot" && c.start >= beat.start && c.start < beat.end));
      for (const s of b.shots) {
        const span = inBeat(s.start, s.end);
        const dur = Math.max(0.01, span.end - span.start);
        const keys = s.keys
          .map((k) => ({
            at: Math.min(1, Math.max(0, r2(k.at) / dur)),
            on: k.on.filter((x) => subjects.has(x)),
            ...(k.look?.some((x) => subjects.has(x)) ? { look: k.look.filter((x) => subjects.has(x)) } : {}),
            angle: k.angle,
            height: k.height,
            size: k.size,
            ...(k.side ? { side: k.side } : {}),
          }))
          .filter((k) => k.on.length)
          .slice(0, 12);
        if (!keys.length) continue;
        const params = { keys, ...(s.handheld ? { handheld: true } : {}) };
        base.clips.push({ id: `ai-s${++n}`, kind: "shot", trackId: "t-cam", ...span, label: shotLabel(params), shotId: "", params } satisfies ShotClip);
      }
    }
    for (const fx of b.sfx) base.clips.push({ id: `ai-fx${++n}`, kind: "sfx", trackId: "t-sfx", ...inBeat(fx.start, fx.end), label: fx.text.slice(0, 40), text: fx.text } satisfies SoundClip);
  }
  base.clips
    .filter((c): c is ShotClip => c.kind === "shot")
    .sort((a, b) => a.start - b.start)
    .forEach((s) => (s.shotId = `S${String(++shotNo).padStart(2, "0")}`));
  return base;
}

/** The director's breakdown onto the project: unknown ids are dropped, and every spoken line gets time to be said. */
export function mapBreakdown(ai: BreakdownAI, p: Pick<Project, "script" | "characters" | "environments">, ids: string[]): DirectedBeat[] {
  const person = (k: string) => p.characters.find((c) => c.id === k || c.name.toLowerCase() === k.toLowerCase())?.id;
  const out: DirectedBeat[] = [];
  for (const b of ai.shots) {
    const src = p.script.find((s) => s.id === b.scriptBeat);
    if (!src || !ids.includes(src.id)) continue;
    const lines = b.lines.flatMap((l) => (person(l.who) && l.text.trim() ? [{ who: person(l.who)!, text: l.text.trim(), delivery: l.delivery }] : []));
    const laid = layLines(lines, Math.min(12, Math.max(0.8, r2(b.seconds) || 3)));
    const { scriptBeat, environment, who, seconds, lines: _lines, assumed, beats, ...text } = b;
    void [scriptBeat, seconds, _lines];
    const beat: DirectedBeat = {
      ...text,
      // Read from the beats once those are in order.
      intent: "",
      startPose: "",
      endPose: "",
      path: "",
      speed: "",
      weight: "",
      acts: beats.filter((a) => a.action.trim()).map((a, i) => ({ ...(Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v])) as typeof a), id: `b${i + 1}`, who: person(a.who) ?? a.who.trim() })),
      id: uid("db"),
      scriptBeatId: src.id,
      environmentId: p.environments.some((e) => e.id === environment) ? environment : (src.scenes[0]?.environmentId ?? ""),
      who: [...new Set([...who.map(person), ...lines.map((l) => l.who)])].filter((x): x is string => !!x),
      seconds: laid.seconds,
      lines: laid.lines,
      assumed: [],
      status: "draft",
    };
    // Normalise the text once, then record what was guessed (setField clears it).
    for (const f of SHOT_PATHS) setField(beat, f, String(f.split(".").reduce((o: unknown, k) => (o as Record<string, unknown>)?.[k], b) ?? "").trim());
    // Beats timed for a longer shot than this one keep their share of it.
    const asked = Math.max(0.1, ...beats.map((a) => a.end));
    if (asked > beat.seconds + 0.01) scaleActs(beat, beat.seconds / asked);
    tidyActs(beat);
    beat.overlays = planLabel(beat, Object.fromEntries(p.characters.map((c) => [c.id, c.name])));
    beat.assumed = assumed.filter((f) => FIELD_PATHS.includes(f));
    out.push(beat);
  }
  // A script beat with nothing directed would silently drop out of the film.
  return out;
}

/** Put the second look's changes in. Anything it names that does not exist is dropped. */
export function applyFixes(shots: DirectedBeat[], changes: { shot: string; beat: string; field: string; value: string }[]) {
  for (const c of changes) {
    const b = shots[Number(c.shot.replace(/\D/g, "")) - 1];
    if (!b) continue;
    // The line may come back as it was listed: "b1.path".
    const field = c.field.trim().replace(/^b\d+\./, "");
    const a = b.acts?.find((x) => x.id === (/^b\d+(?=\.)/.exec(c.field.trim())?.[0] ?? c.beat.trim()));
    const n = Number.parseFloat(c.value);
    if (a && (field === "start" || field === "end")) {
      if (Number.isFinite(n)) a[field] = n;
    } else if (a) {
      const f = ACT_FIELDS.find((x) => x.key === field)?.key;
      if (f && c.value.trim()) a[f] = c.value.trim();
    } else if (field === "seconds") {
      const least = Math.max(0.8, ...b.lines.map((l) => l.at + l.seconds));
      if (Number.isFinite(n)) b.seconds = r2(Math.min(15, Math.max(least, n)));
    } else if (SHOT_PATHS.includes(field) && c.value.trim()) setField(b, field, c.value.trim());
  }
  for (const b of shots) tidyActs(b);
}

export function mapWorld(ai: WorldAI, p: Pick<Project, "style" | "characters" | "environments">): Pick<Project, "style" | "characters" | "environments"> {
  const find = <T extends { key: string }>(list: T[], id: string, name: string) => list.find((x) => x.key === id || x.key.toLowerCase() === name.toLowerCase());
  return {
    style: { ...p.style, ...ai.style, palette: ai.style.palette.map((x, i) => hex(x, CHARACTER_COLORS[i % CHARACTER_COLORS.length])) },
    characters: p.characters.map((c) => {
      const a = find(ai.characters, c.id, c.name);
      if (!a) return c;
      return { ...c, appearance: a.appearance, clothes: a.clothes, personality: a.personality, moves: a.moves, carries: a.carries, voice: a.voice, prompt: a.prompt, blockout: { ...c.blockout, height: Math.min(30, Math.max(0.1, a.height || c.blockout.height)), build: a.build, color: hex(a.color, c.blockout.color) } };
    }),
    environments: p.environments.map((e) => {
      const a = find(ai.environments, e.id, e.name);
      return a ? { ...e, description: a.description, layout: a.layout, landmarks: a.landmarks, timeOfDay: a.timeOfDay, mood: a.mood, lighting: a.lighting, prompt: a.prompt } : e;
    }),
  };
}
