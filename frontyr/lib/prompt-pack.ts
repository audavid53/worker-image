// The downloadable prompt package: every render sequence's prompt, written for each video model,
// plus a shot list, the cast/set/style references and the full plan, so a film can be generated
// anywhere (or by hand) without credits.
import { describeCamera } from "./camera";
import { buildSegments, collectSegment, compilePrompt, shotsInRange } from "./render";
import { subjectName } from "./scene-state";
import { VIDEO_MODELS, type Project } from "./types";
import { zip } from "./zip";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "x";
const csv = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export function promptPack(project: Project, origin = ""): { name: string; bytes: Uint8Array } {
  const segments = buildSegments(project, project.render.chunk, project.render.segments);
  const files: { name: string; data: string }[] = [];
  const pad = (n: number) => String(n).padStart(2, "0");
  const abs = (u?: string) => (!u ? "" : u.startsWith("/") ? `${origin}${u}` : u.startsWith("data:") ? "(embedded image: download it from the app)" : u);

  segments.forEach((s, i) => {
    const beat = project.timeline.beats.find((b) => b.id === s.beatId);
    const dir = `prompts/${pad(i + 1)}-${slug(beat?.title ?? "sequence")}`;
    for (const m of VIDEO_MODELS) files.push({ name: `${dir}/${m.id}.txt`, data: compilePrompt(project, s, m.id) + "\n" });
    const shots = shotsInRange(project, s.start, s.end).map((sh) => `${sh.shotId} ${sh.start.toFixed(1)}–${sh.end.toFixed(1)}s  ${project.engine === "scenes" ? sh.label : describeCamera(sh, (id) => subjectName(project, id))}`);
    files.push({ name: `${dir}/shots.txt`, data: shots.join("\n") + "\n" });
  });

  const rows = [["sequence", "beat", "start_s", "end_s", "length_s", "shots", "cameras", "previz", "generated_video"].join(",")];
  segments.forEach((s, i) => {
    const beat = project.timeline.beats.find((b) => b.id === s.beatId);
    const shots = shotsInRange(project, s.start, s.end);
    rows.push([pad(i + 1), csv(beat?.title), s.start.toFixed(2), s.end.toFixed(2), (s.end - s.start).toFixed(2), csv(shots.map((x) => x.shotId).join(" ")), csv(shots.map((x) => x.label).join(" | ")), csv(abs(s.previzUrl)), csv(abs(s.videoUrl))].join(","));
  });
  files.push({ name: "shotlist.csv", data: rows.join("\n") + "\n" });

  const refs = [
    `STYLE — ${project.style.name}`,
    project.style.prompt,
    abs(project.style.imageUrl ?? project.style.refUrl),
    "",
    ...project.characters.flatMap((c) => [`CHARACTER — ${c.name} (${c.role})`, c.prompt, abs(c.imageUrl ?? c.refUrl), ""]),
    ...project.environments.flatMap((e) => [`SET — ${e.name}`, e.prompt || e.description, abs(e.imageUrl ?? e.refUrl), ""]),
  ];
  files.push({ name: "references.txt", data: refs.join("\n") });

  const script = project.script
    .map((b) => [`## ${b.sequence} · ${b.title}`, ...b.scenes.flatMap((sc) => sc.blocks.map((bl) => (bl.kind === "dialogue" ? `${bl.characterIds.map((id) => subjectName(project, id).toUpperCase()).join(" & ")}${bl.delivery ? ` (${bl.delivery})` : ""}: ${bl.text}` : bl.text)))].join("\n"))
    .join("\n\n");
  files.push({ name: "script.txt", data: script + "\n" });

  files.push({
    name: "plan.json",
    data: JSON.stringify({ app: "frontyr.ai", exportedAt: new Date().toISOString(), project: { id: project.id, title: project.title, aspect: project.aspect, style: project.style, characters: project.characters, environments: project.environments }, segments: segments.map((s) => ({ ...s, data: collectSegment(project, s) })) }, null, 2),
  });

  files.unshift({
    name: "README.txt",
    data: [
      `${project.title} — prompt package from Frontyr`,
      "",
      `Aspect ${project.aspect}. ${segments.length} sequences of up to ${project.render.chunk} s.`,
      "",
      "prompts/NN-beat/<model>.txt   the sequence's prompt, phrased for that video model",
      "prompts/NN-beat/shots.txt     the cuts inside the sequence, camera by camera",
      "shotlist.csv                  every sequence with its timing, shots and cameras",
      "references.txt                style, character and set prompts with their reference images",
      "script.txt                    the script, beat by beat",
      "plan.json                     the full directed plan (positions, paths, cameras)",
      "",
      "Generate each sequence with its prompt, attach the character, set and style references,",
      "and use the sequence's previz video as the motion reference where the model accepts one.",
      "Links to media in this app need you to be signed in.",
      "",
    ].join("\n"),
  });
  return { name: `${slug(project.title)}-prompt-pack.zip`, bytes: zip(files) };
}
