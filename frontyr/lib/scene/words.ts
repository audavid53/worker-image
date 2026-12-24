// Reads a director's open wording where it says something that can be checked. Anything it does not
// recognise returns undefined: that is "not checked", never "passed".

export interface ScreenPlace {
  x?: -1 | 0 | 1;
  y?: -1 | 0 | 1;
  off?: boolean;
}
export function screenPlace(text: string): ScreenPlace | undefined {
  const t = text.toLowerCase();
  const out: ScreenPlace = {};
  if (/off[- ]?(screen|frame)|out of (frame|shot)|outside the frame/.test(t)) out.off = true;
  const l = /\bleft\b/.test(t);
  const r = /\bright\b/.test(t);
  if (l !== r) out.x = l ? -1 : 1;
  else if (/\b(cent(re|er)|middle)\b/.test(t)) out.x = 0;
  const up = /\b(upper|top|high)\b/.test(t);
  const down = /\b(lower|bottom|low)\b/.test(t);
  if (up !== down) out.y = up ? 1 : -1;
  return Object.keys(out).length ? out : undefined;
}

/** Share of the frame height a person takes, by shot size: [least, most, typical]. */
export function sizeRange(text: string): [number, number, number] | undefined {
  const t = text.toLowerCase();
  if (/extreme close|insert|macro/.test(t)) return [1.6, 99, 5];
  if (/medium close|bust/.test(t)) return [1.3, 3.6, 2.1];
  if (/close/.test(t)) return [1.5, 7, 3.2];
  if (/medium wide|medium long|cowboy|three[- ]quarter/.test(t)) return [0.65, 1.6, 1.05];
  if (/medium|mid|waist/.test(t)) return [0.9, 2.6, 1.5];
  if (/extreme wide|very wide|establishing/.test(t)) return [0.02, 0.45, 0.25];
  if (/wide|long|full/.test(t)) return [0.15, 0.98, 0.6];
  return undefined;
}

/** Camera height as an angle above (+) or below (−) the subject's middle, in degrees: [least, most, typical]. */
export function heightRange(text: string): [number, number, number] | undefined {
  const t = text.toLowerCase();
  if (/overhead|top[- ]?down|bird/.test(t)) return [50, 91, 78];
  if (/\blow\b|worm|ground|from below|knee|ankle/.test(t)) return [-91, 4, -6];
  if (/\bhigh\b|above/.test(t)) return [12, 91, 28];
  if (/eye|chest|shoulder|level|neutral/.test(t)) return [-14, 24, 5];
  return undefined;
}

/** Which side of the subject the camera is on, in degrees from its front. */
export function angleOf(text: string): number | undefined {
  const t = text.toLowerCase();
  if (/three[- ]quarter back|over[- ]the[- ]shoulder|behind and/.test(t)) return 150;
  if (/\b(back|behind|rear)\b/.test(t)) return 180;
  if (/three[- ]quarter|slightly to|one side/.test(t)) return 28;
  if (/\b(side|profile)\b/.test(t)) return 90;
  if (/\bfront|facing|head[- ]on/.test(t)) return 8;
  return undefined;
}

export type Move = "still" | "in" | "out" | "track" | "orbit" | "up" | "down";
export function cameraMove(text: string): Move | undefined {
  const t = text.toLowerCase();
  if (/push|dolly in|zoom in|closer|moves in|creep/.test(t)) return "in";
  if (/pull|dolly out|zoom out|back(s|ing)? (away|off)|widen/.test(t)) return "out";
  if (/orbit|arc|circle|swing|around/.test(t)) return "orbit";
  if (/crane up|rise|boom up|lift|pedestal up/.test(t)) return "up";
  if (/crane down|drop|lower|boom down|descend/.test(t)) return "down";
  if (/track|follow|alongside|lead|travel|with (him|her|them|it)|truck|chase/.test(t)) return "track";
  if (/static|still|locked|fixed|no move|holds?\b|none/.test(t)) return "still";
  return undefined;
}

export const lensOf = (text: string): number | undefined => {
  const mm = /(\d{2,3})\s*mm/i.exec(text)?.[1];
  if (mm) return Math.min(200, Math.max(10, Number(mm)));
  if (/ultra[- ]?wide|fish/i.test(text)) return 16;
  if (/wide/i.test(text)) return 24;
  if (/tele|long/i.test(text)) return 85;
  if (/normal|standard/i.test(text)) return 45;
  return undefined;
};

/** True when the plan says the subject stays where it is. */
export const staysPut = (path: string) => /\b(stays?|holds?|in place|none|no (path|travel|movement)|does not (move|travel)|stationary|still)\b/i.test(path) && !/\b(then|before|until)\b/i.test(path);

/** Whether the plan asks for a change of angle inside the beat. Otherwise a beat is one unbroken shot. */
export const plansCut = (move: string) => /\b(cuts?|switch(es)?|jump cut|reverse angle)\b/i.test(move.replace(/\b(no|without|never|any)\s+(\w+\s+)?cuts?\b/gi, ""));
