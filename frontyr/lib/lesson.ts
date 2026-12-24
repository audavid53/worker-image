// The offline draft of an educational project (no OpenAI key): the five-part lesson template with
// the user's own idea and goal in it. It says plainly that the facts still have to be written.
import { CHARACTER_COLORS, BEAT_COLORS, offlineDraft } from "./samples";
import type { Aspect, Project, ScriptBeat } from "./types";

export const LESSON_PARTS = ["Question", "Explanation", "Worked example", "Common mistake", "Recap"] as const;

export function offlineLesson(idea: string, goal: string, aspect: Aspect): Project {
  const base = offlineDraft(idea, "educational", aspect);
  const topic = idea.replace(/[.?!\s]+$/, "");
  const parts: { show: string; say: string }[] = [
    { show: `Ada stands beside the board and points at one large question mark.`, say: `Here is today's question. ${topic}. How does it work?` },
    { show: `Ada walks to the board and draws the main idea as three simple shapes, one at a time.`, say: `Let's build it up one part at a time.` },
    { show: `Ada picks up a real object from the desk and works through one example, step by step.`, say: `Now one example, with real values.` },
    { show: `Ada crosses out a wrong answer on the board and steps back to look at it.`, say: `This is the mistake most people make. Here is why it fails.` },
    { show: `Ada turns to the viewer and points at the finished drawing.`, say: goal ? `So now you can ${goal.replace(/^(to )/i, "").replace(/[.?!\s]+$/, "")}.` : `So that is the answer, in one sentence.` },
  ];
  const script: ScriptBeat[] = parts.map((x, i) => ({
    id: `b${i + 1}`,
    sequence: `0${i + 1} ${LESSON_PARTS[i]}`,
    title: LESSON_PARTS[i],
    summary: x.show,
    color: BEAT_COLORS[i % BEAT_COLORS.length],
    scenes: [
      {
        id: `b${i + 1}s1`,
        environmentId: "classroom",
        blocks: [
          { id: `l${i}a`, kind: "action", start: i * 6, end: i * 6 + 6, text: x.show },
          { id: `l${i}b`, kind: "dialogue", start: i * 6 + 0.3, end: i * 6 + 5.5, characterIds: ["ada"], delivery: "clear and friendly, to the viewer", text: x.say },
        ],
      },
    ],
  }));
  const ada = { ...base.characters[0], id: "ada", name: "Ada", color: CHARACTER_COLORS[0], role: "Presenter", description: "A calm, curious teacher who shows before she tells.", appearance: "Short dark hair and round glasses.", personality: "Curious, patient, precise.", voice: "Clear, warm and unhurried.", prompt: "a friendly teacher with short dark hair, round glasses and a green cardigan" };
  const room = { ...base.environments[0], id: "classroom", name: "Classroom", description: "A bright classroom with one large board and a desk.", mood: "Calm", lighting: "Soft daylight from the left", prompt: "a bright, tidy classroom with one large green board and a wooden desk, soft daylight", objects: [] };
  return {
    ...base,
    // The idea in full: a title with words left out reads as a mistake when it is shown in the film.
    title: topic.charAt(0).toUpperCase() + topic.slice(1, 80),
    goal: goal || undefined,
    script,
    characters: [ada],
    environments: [room],
    outline: script.map((b, i) => ({ id: `o${i + 1}`, sequence: b.sequence, beat: b.title, summary: b.summary })),
    story: { logline: goal ? `After this film you can ${goal.replace(/^(to )/i, "")}` : topic, premise: `${idea} This is a template: the real facts and example are written when an AI key is connected, or by you.`, tone: "Clear and friendly", charactersOverview: "Ada presents and shows each idea at the board.", environmentsOverview: "One bright classroom with a large board." },
  };
}
