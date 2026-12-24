// World cards: the views each card can hold, and the text a card starts with when no AI key is set.
import type { Character, Environment, Project, WorldImage } from "./types";
import { uid } from "./utils";

export const CHARACTER_VIEWS = ["Front", "Sheet", "Side", "Back", "Expressions", "Props"] as const;
export const PLACE_VIEWS = ["Wide view", "Reverse angle", "From above", "Details"] as const;

/** The view a video model is given: outfit without the head, back, and face close up. */
export const SHEET = "Sheet";

type Card = Pick<Character, "imageUrl" | "refUrl" | "images"> | Pick<Environment, "imageUrl" | "refUrl" | "images">;
/** The first view is the card's main picture; every other view is drawn from it. */
export const mainPicture = (c: Card) => c.imageUrl ?? c.refUrl;
export const viewPicture = (c: Card, view: string, first: string): WorldImage | undefined =>
  view === first ? (mainPicture(c) ? { id: "main", view, url: mainPicture(c)!, source: c.imageUrl ? "generated" : "uploaded" } : undefined) : c.images?.find((i) => i.view === view);
/** A view drawn from an earlier main picture may no longer show the same person. */
export const outOfDate = (c: Card, i: WorldImage | undefined) => !!i?.from && !!mainPicture(c) && i.from !== mainPicture(c);

/** The character sheet, unless the person has been redrawn since. */
export const sheetPicture = (c: Pick<Character, "imageUrl" | "refUrl" | "images">) => {
  const s = c.images?.find((i) => i.view === SHEET);
  return s && !outOfDate(c, s) ? s.url : undefined;
};

export function setView(c: Card, view: string, first: string, url: string, source: WorldImage["source"]) {
  if (view === first) {
    if (source === "generated") c.imageUrl = url;
    else ((c.refUrl = url), (c.imageUrl = undefined));
    return;
  }
  c.images = [...(c.images ?? []).filter((i) => i.view !== view), { id: uid("wi"), view, url, source, from: source === "generated" ? mainPicture(c) : undefined }];
}

/** Every card has the text a picture or a scene needs. */
export const worldWritten = (p: Project) => !!p.style.prompt && p.characters.every((c) => c.clothes && c.moves) && p.environments.every((e) => e.layout && e.landmarks);

/** Without AI: what the script already says, in the right boxes, with plain defaults. Nothing the user wrote is replaced. */
export function offlineWorld(p: Project): Pick<Project, "style" | "characters" | "environments"> {
  const s = p.style;
  return {
    style: {
      ...s,
      name: s.name || "Clean stylised 3D",
      look: s.look || "Stylised 3D animation with simple rounded shapes and clear silhouettes.",
      palette: s.palette.length ? s.palette : ["#7ab82b", "#3ba7f5", "#ff7a59", "#ffb020", "#f8fafc"],
      lighting: s.lighting || "Warm key light, cool fill, soft shadows.",
      lens: s.lens || "24 mm wides, 35 to 50 mm coverage.",
      references: s.references || "Feature animation shorts.",
      prompt: s.prompt || "Stylised 3D animated short, simple rounded shapes, clear silhouettes, soft light, gentle depth of field.",
    },
    characters: p.characters.map((c) => ({
      ...c,
      appearance: c.appearance || c.description,
      clothes: c.clothes || "Simple everyday clothes in their own colour.",
      moves: c.moves || "Naturally, with clear intention.",
      carries: c.carries || "Nothing",
      personality: c.personality || "Shown by what they do.",
      voice: c.voice || "Natural and expressive.",
      prompt: c.prompt || c.appearance || c.description,
    })),
    environments: p.environments.map((e) => ({
      ...e,
      layout: e.layout || "Open floor of about 6 by 6 metres in the middle; the landmarks stand along the back.",
      landmarks: e.landmarks || (e.objects.length ? e.objects.slice(0, 5).map((o) => o.name).join(", ") : e.description),
      timeOfDay: e.timeOfDay || (/night|moon/i.test(e.lighting) ? "Night" : "Day"),
      prompt: e.prompt || e.description,
    })),
  };
}
