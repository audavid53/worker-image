// Writes scene code from the breakdown without AI: a plain, honest staging that follows the plan's
// words where it can read them. Used when no AI key is set, and when the AI's scene cannot run.
// The result is ordinary scene code, run by the same sealed frame as the AI's.
import type { DirectedBeat, Environment } from "../types";
import { angleOf, cameraMove, heightRange, lensOf, screenPlace, sizeRange, staysPut } from "./words";

const J = JSON.stringify;
const n2 = (n: number) => Math.round(n * 100) / 100;

const SETS: { match: RegExp; items: string }[] = [
  {
    match: /roof|terrace/i,
    items: `kit.box([1.6, 1.2, 1.2], "#aab0ad", { at: [-3.4, 0.6, -3], solid: true, name: "vent" });
kit.box([14, 0.5, 0.3], "#9aa19d", { at: [0, 0.25, -6], solid: true, name: "parapet" });
for (let i = 0; i < 7; i++) kit.box([4, 6 + (i % 3) * 3, 4], "#b9c1bf", { at: [-18 + i * 6, -1 + (i % 3), -18], name: "tower" });`,
  },
  {
    match: /street|city|road|town|alley|market|park|outside|yard|garden|field/i,
    items: `for (let i = 0; i < 5; i++) kit.box([4, 5 + (i % 3) * 1.5, 3], ["#d6cbb8", "#c3cfd4", "#d9c0b0"][i % 3], { at: [-10 + i * 5, (5 + (i % 3) * 1.5) / 2, -8], solid: true, name: "building" });
kit.cylinder(0.07, 4, "#4b5457", { at: [-3.2, 2, -4], solid: true, name: "lamp post" });
kit.box([1.6, 0.45, 0.5], "#8f7355", { at: [3.4, 0.22, -4], solid: true, name: "bench" });
kit.cylinder(0.14, 1.8, "#7b6248", { at: [5.4, 0.9, -4.6], solid: true, name: "tree" });
kit.ball(1.1, "#7da35f", { at: [5.4, 2.6, -4.6] });`,
  },
  {
    match: /lab|kitchen|shop|office|work|studio|garage|bar|counter/i,
    items: `kit.box([10, 3.2, 0.2], "#dfe4df", { at: [0, 1.6, -4.4], solid: true, name: "back wall" });
kit.box([4.6, 0.9, 0.7], "#b98c62", { at: [0.6, 0.45, -3.4], solid: true, name: "long bench" });
kit.box([2.4, 0.9, 0.35], "#c5ccc6", { at: [0.6, 2, -4.1], name: "shelf" });
kit.cylinder(0.24, 0.5, "#5b6664", { at: [-2.6, 0.25, -2.8], solid: true, name: "stool" });`,
  },
  {
    match: /class|school|lesson|board|lecture/i,
    items: `kit.box([10, 3.2, 0.2], "#e4e7e0", { at: [0, 1.6, -4.4], solid: true, name: "back wall" });
kit.box([3.6, 1.6, 0.06], "#2f4a3d", { at: [0, 1.75, -4.25], name: "board" });
kit.box([1.5, 0.75, 0.6], "#b98c62", { at: [2.6, 0.38, -2.9], solid: true, name: "desk" });`,
  },
];

export function draftSet(env: Pick<Environment, "name" | "description" | "layout" | "landmarks" | "timeOfDay" | "lighting" | "size">): string {
  const words = `${env.name} ${env.description} ${env.layout ?? ""} ${env.landmarks ?? ""}`;
  const items = SETS.find((s) => s.match.test(words))?.items ?? `kit.box([10, 3, 0.2], "#dde2dc", { at: [0, 1.5, -4.6], solid: true, name: "back wall" });
kit.box([1.8, 0.75, 0.8], "#b98c62", { at: [-2.6, 0.38, -3], solid: true, name: "table" });`;
  const night = /night|midnight|dark/i.test(`${env.timeOfDay ?? ""} ${env.lighting}`);
  const dusk = /dusk|sunset|dawn|golden|evening/i.test(`${env.timeOfDay ?? ""} ${env.lighting}`);
  const sky = night ? "#27323d" : dusk ? "#f0d2b4" : "#e6edef";
  return `// ${env.name.replace(/\s+/g, " ")}: a plain draft of the set.
scene.background = new THREE.Color(${J(sky)});
kit.floor(${Math.max(40, env.size[0] * 2)}, ${Math.max(40, env.size[1] * 2)}, ${J(night ? "#6c7577" : "#c9cec8")});
${night ? "lights.sun.intensity = 1.1; lights.sky.intensity = 0.9;\n" : ""}${items}`;
}

/** Joint angles the draft needs, picked from the plan's own words. */
function poseCode(text: string): string {
  const t = text.toLowerCase();
  if (/\b(kneel|one knee|knees)/.test(t)) return "{ drop: 0.22, hipL: [-85, 0, 0], kneeL: [85, 0, 0], hipR: [5, 0, 0], kneeR: [88, 0, 0] }";
  if (/\b(crouch|duck|hunch|bend)/.test(t)) return "{ drop: 0.14, chest: [32, 0, 0], hipL: [-62, 0, 0], kneeL: [84, 0, 0], hipR: [-62, 0, 0], kneeR: [84, 0, 0], shoulderL: [-30, 0, 0], shoulderR: [-30, 0, 0] }";
  if (/\b(sit|seated)/.test(t)) return "{ drop: 0.22, hipL: [-88, 0, 0], kneeL: [88, 0, 0], hipR: [-88, 0, 0], kneeR: [88, 0, 0], shoulderL: [-24, 0, 0], shoulderR: [-24, 0, 0] }";
  if (/\b(lie|lying|on (his|her|their) back|collapsed)/.test(t)) return "{ drop: 0.42, hips: [-88, 0, 0] }";
  if (/\b(hands? up|arms? up|cheer|celebrat)/.test(t)) return "{ shoulderL: [-165, 0, 12], shoulderR: [-165, 0, -12] }";
  if (/\b(arms? (out|wide|spread))/.test(t)) return "{ shoulderL: [0, 0, 82], shoulderR: [0, 0, -82] }";
  if (/\b(point|reach|hand|offer|grab|hold|push|press|take)/.test(t)) return "{ shoulderR: [-82, 0, 0], elbowR: [-8, 0, 0], chest: [6, 0, 0] }";
  if (/\b(lean|forward|ready)/.test(t)) return "{ chest: [12, 0, 0], shoulderL: [10, 0, 4], shoulderR: [-14, 0, -4] }";
  return "{ shoulderL: [2, 0, 5], shoulderR: [2, 0, -5] }";
}

export function draftScene(b: DirectedBeat, cast: { id: string; name: string; height: number; build: string; color: string }[]): string {
  const from = screenPlace(b.staging.screenStart);
  const to = screenPlace(b.staging.screenEnd);
  const still = staysPut(b.path);
  const dist = Number(/(\d+(?:\.\d+)?)\s*(?:m\b|met)/i.exec(b.path)?.[1] ?? 3);
  const text = `${b.path} ${b.action}`.toLowerCase();
  const jump = /\b(jump|leap|vault|hop|bound)/.test(text);
  const vertical = /\b(climb|rise|fly|float|ascend)/.test(text) && !jump;
  const dir = /right[- ]to[- ]left/i.test(b.staging.direction) || (!/left[- ]to[- ]right/i.test(b.staging.direction) && (from?.x ?? 0) > (to?.x ?? 0)) ? -1 : 1;
  const away = /\b(towards? (the )?camera|closer)/.test(text) ? 1 : /\b(away|into the distance)/.test(text) ? -1 : 0;
  const x0 = from?.off ? -dir * 5 : (from?.x ?? 0) * 1.3 || (still ? 0 : (-dir * Math.min(6, dist)) / 2);
  const dx = still ? 0 : dir * Math.min(12, dist) * (away ? 0.3 : 1);
  const dz = still ? 0 : away * Math.min(8, dist);
  const [, , fill] = sizeRange(b.camera.size) ?? [0, 0, 0.6];
  const [, , elev] = heightRange(b.camera.height) ?? [0, 0, 5];
  const az = angleOf(b.camera.angle) ?? 24;
  const move = cameraMove(b.camera.move) ?? "still";
  const lens = lensOf(b.camera.lens) ?? 28;
  const names = Object.fromEntries(cast.map((c) => [c.id, c.name]));
  const people = b.who.map((id) => cast.find((c) => c.id === id) ?? { id, name: id, height: 1.7, build: "average", color: "#555555" });
  const label = b.action.replace(/\s+/g, " ").split(/(?<=[.!?])\s/)[0].slice(0, 80);
  const T = b.seconds;
  const g0 = still ? 0 : n2(Math.min(0.3, T * 0.1));
  const g1 = still ? T : n2(Math.max(g0 + 0.4, T * 0.8));
  const lead = people[0];

  return `// Draft staging from the breakdown: ${label.replace(/[^\w ,.'-]/g, "")}
const { lerp, seg, ease } = kit;
const go = cue("main", { track: "action", who: ${J(lead?.id ?? "")}, label: ${J(label)}, start: ${g0}, end: ${g1} });
${b.surroundings && /scatter|dust|spark|splash|gravel|smoke|debris/i.test(b.surroundings) ? `const hit = cue("effect", { track: "effects", label: ${J(b.surroundings.slice(0, 80))}, start: ${n2(g1 * 0.7)}, end: ${n2(Math.min(T, g1 * 0.7 + 1))} });\n` : ""}${b.sound && !/^(none|silence|room tone)$/i.test(b.sound) ? `cue("sound", { track: "sound", label: ${J(b.sound.slice(0, 80))}, start: ${g0}, end: ${g1} });\n` : ""}const size = slider("size", "Shot tightness", 0.5, 2, 1);
${still ? "" : `const reach = slider("reach", "Distance travelled", 0.3, 2, 1);\n`}${jump ? `const lift = slider("lift", "Jump height", 0.2, 3, 0.9);\n` : ""}
const list = ${J(people.map((p) => ({ id: p.id, height: p.height, build: p.build, color: p.color })))};
const subjects = {};
const from = {};
list.forEach((c, i) => {
  subjects[c.id] = kit.person(c);
  // Stand where the last beat left them; otherwise where the plan puts them.
  const s = start[c.id];
  from[c.id] = s ? [s.p[0], 0, s.p[2]] : [${n2(x0)} + i * ${dir * -1.15}, 0, i * -0.35];
});
const A = ${poseCode(b.startPose)};
const B = ${poseCode(`${b.endPose} ${still ? b.action : ""}`)};
const lead = list[0];
const way = ${still ? "null" : `kit.path([from[lead.id], [from[lead.id][0] + ${n2(dx * 0.5)} * reach, ${vertical ? "0.8" : "0"}, from[lead.id][2] + ${n2(dz * 0.5 + 0.15)} * reach], [from[lead.id][0] + ${n2(dx)} * reach, ${vertical ? "1.6" : "0"}, from[lead.id][2] + ${n2(dz)} * reach]])`};
${b.surroundings && /scatter|dust|spark|splash|gravel|smoke|debris/i.test(b.surroundings) ? `const bits = kit.burst({ color: "#8d877c", from: way ? way.at(0.7).toArray() : from[lead.id], rand });\n` : ""}
function update(t) {
  const u = ease.inOut(go.u(t));
  list.forEach((c, i) => {
    const p = subjects[c.id];
    const talking = lines.some((l) => l.who === c.id && t >= l.start && t < l.end);
    let pose = kit.mix(A, B, i ? 0 : u);
    if (i === 0 && way) {
      const at = way.at(u);
      ${jump ? "at.y += Math.sin(Math.PI * u) * lift;" : ""}
      // Eases from facing the camera into the direction of travel, and back out at the end.
      const turn = Math.min(1, seg(t, go.start - 0.2, go.start + 0.15), 1 - 0.55 * seg(t, go.end - 0.2, go.end + 0.25));
      kit.place(p, at, way.heading(Math.min(0.98, u)) * turn);
      pose = kit.stride(pose, u * way.length, c.height, Math.min(1, Math.sin(Math.PI * go.u(t)) * 1.6));
    } else {
      const other = list[i ? 0 : 1];
      const o = other ? subjects[other.id].position : null;
      kit.place(p, from[c.id], o ? (Math.atan2(o.x - from[c.id][0], o.z - from[c.id][2]) * 180 / Math.PI) * 0.6 : 0);
    }
    if (talking) {
      const s = Math.sin(t * 7);
      pose = { ...pose, neck: [s * 5, 0, 0], elbowR: [-38 - s * 14, 0, 0], shoulderR: [-28 + s * 6, 0, -6] };
    }
    kit.pose(p, pose);
    if (!(i === 0 && way)) kit.ground(p, from[c.id][1]);
  });
  ${b.surroundings && /scatter|dust|spark|splash|gravel|smoke|debris/i.test(b.surroundings) ? "bits.at(t - hit.start);" : ""}
  const c = ${T};
  const v = ease.inOut(seg(t, 0, c));
  const tall = lead.height;
  // A group shot steps back until everyone fits.
  const spread = Math.max(0, ...list.map((x) => subjects[x.id].position.distanceTo(subjects[lead.id].position)));
  const all = list.map((x) => subjects[x.id].position);
  const mid = all.reduce((s, x) => s.add(x), new THREE.Vector3()).multiplyScalar(1 / all.length);
  const body = ${fill >= 1 ? "subjects[lead.id].position.clone()" : "mid"};
  const fill = ${fill >= 1 ? n2(fill) : `Math.min(${n2(fill)}, (tall * aspect) / (spread + 1))`} * size${move === "in" ? " * lerp(0.88, 1.14, v)" : move === "out" ? " * lerp(1.14, 0.88, v)" : ""};
  // Off centre only as far as the whole body still fits the width of the frame.
  const side = Math.min(1, Math.max(0, (1 - (fill * 0.3) / aspect) / 0.42));
  // Tight shots aim at the face, wide ones at the whole body.
  const aimY = tall * lerp(0.5, 0.88, seg(fill, 0.9, 2.2));
  const target = ${move === "track" || fill >= 1 || still ? "[body.x, body.y + aimY, body.z]" : `[from[lead.id][0] + ${n2(dx / 2)}${still ? "" : " * reach"}, aimY, from[lead.id][2] + ${n2(dz / 2)}]`};
  kit.frame(camera, {
    on: target,
    height: tall,
    fill${move !== "track" && !still && fill < 1 ? `: Math.min(fill, tall / Math.max(tall, (${n2(Math.abs(dx))} * reach + 1.4) / aspect))` : ""},
    azimuth: ${n2(az)}${move === "orbit" ? " + lerp(-35, 35, v)" : ""},
    elevation: ${n2(elev)}${move === "up" ? " + lerp(0, 22, v)" : move === "down" ? " + lerp(22, 0, v)" : ""},
    lens: ${lens},
    screen: ${move === "track" && !still ? `[side * lerp(${n2((from?.off ? -dir : (from?.x ?? 0)) * 0.42)}, ${n2((to?.x ?? 0) * 0.42)}, u), ${n2((to?.y ?? 0) * 0.2)}]` : `[${n2(still ? (to?.x ?? 0) * 0.42 : 0)}, 0]`},
  });
}
return { subjects, update };
// ${Object.entries(names).filter(([id]) => b.who.includes(id)).map(([, v]) => v.replace(/[^\w ]/g, "")).join(", ")}`.replace("\n\n\n", "\n\n");
}
