// The two pictures the app draws for the user: a character sheet, and a finished opening frame drawn over the block-out.
import { api } from "./api";
import { segmentReferences, type PromptRef } from "./render";
import type { Character, Project, RenderSegment } from "./types";
import { useCreditsStore } from "./use-credits";
import { mainPicture, SHEET } from "./world";

type Drawn = { url: string; offline: boolean };

/** Nano Banana keeps a person the same across pictures, so both use it when the server has it. */
const provider = () => (useCreditsStore.getState().images["nano-banana"] ? "nano-banana" : "auto");
export const canDraw = () => Object.values(useCreditsStore.getState().images).some(Boolean);
export const drawCost = () => {
  const { images, prices } = useCreditsStore.getState();
  return !canDraw() ? 0 : images["nano-banana"] ? (prices?.imageNanoBanana ?? 1) : images.seedream ? (prices?.imageSeedream ?? 1) : (prices?.imageGpt ?? 2);
};

export const characterPrompt = (c: Character) => [c.prompt || c.appearance || c.description, c.clothes, c.carries && !/^nothing/i.test(c.carries) ? `Carries: ${c.carries}` : ""].filter(Boolean).join(". ");
const styleOf = (p: Project) => (p.style.prompt || p.style.look).slice(0, 2000);

/** A placeholder is never returned: it must not reach a video model. */
async function draw(body: Record<string, unknown>): Promise<string> {
  const r = await api<Drawn>("/api/ai/image", { provider: provider(), ...body });
  if (r.offline) throw new Error("No image model is set up on this server.");
  return r.url;
}

/** Outfit from the front without the head, outfit from behind, and the face close up, in one picture. */
export const drawSheet = (p: Project, c: Character) => draw({ kind: "character", title: c.name.slice(0, 120), prompt: characterPrompt(c).slice(0, 4000), style: styleOf(p), aspect: "landscape", view: SHEET, sourceUrl: mainPicture(c) });

const openingRefs = (p: Project, s: RenderSegment): PromptRef[] => segmentReferences(p, s).slice(0, 5);
/** Changes when the block-out's first frame, or a picture it is drawn from, changes. */
export const openingKey = (p: Project, s: RenderSegment) => [s.frameUrl, ...openingRefs(p, s).map((r) => r.url), styleOf(p)].join("|");
export const openingReady = (p: Project, s: RenderSegment) => !!s.openingUrl && !!s.frameUrl && s.openingKey === openingKey(p, s);

/** The block-out's first frame, drawn over with the real characters, place and style. */
export function drawOpening(p: Project, s: RenderSegment): Promise<string> {
  const refs = openingRefs(p, s);
  const beat = p.timeline.beats.find((b) => b.id === s.beatId);
  const env = p.environments.find((e) => e.id === beat?.environmentId);
  const who = refs.map((r, i) => `Picture ${i + 2} is ${r.kind === "character" ? `${r.label}'s character sheet` : r.kind === "set" ? "the place" : "the style"}.`).join(" ");
  const cast = p.characters.filter((c) => refs.some((r) => r.kind === "character" && r.label === c.name)).map((c) => `${c.name}: ${characterPrompt(c)}`);
  return draw({
    kind: "frame",
    title: "Opening frame",
    prompt: [who, env ? `Place: ${env.name}. ${env.description} ${env.lighting}` : "", ...cast].filter(Boolean).join("\n").slice(0, 3200),
    style: styleOf(p),
    aspect: p.aspect === "9:16" ? "tall" : p.aspect === "1:1" ? "square" : "wide",
    sourceUrl: s.frameUrl,
    refs: refs.map((r) => r.url),
  });
}
