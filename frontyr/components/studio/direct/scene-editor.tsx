"use client";
// Direct for AI-built scenes: build each beat's scene, see what it really does, change it, approve it.
// The timeline here is a measurement, not an input: it is read from playing the scene.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  CaretLeft,
  CaretRight,
  CheckCircle,
  Circle,
  ClosedCaptioning,
  CircleNotch,
  ClockCounterClockwise,
  Copy,
  Cube,
  FilmStrip,
  ListBullets,
  Lock,
  LockOpen,
  MagicWand,
  Pause,
  PencilSimple,
  Play,
  Scissors,
  Square,
  Tag,
  SlidersHorizontal,
  Sparkle,
  SpeakerHigh,
  Stop,
  TextAa,
  Timer,
  Trash,
  X,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { planChanges } from "@/lib/acts";
import { beatSpans, filmLength, r2, spanAt } from "@/lib/directed";
import { useEditor } from "@/lib/editor-store";
import { BEAT_LABEL, copyOverlay, editOverlay, filmOverlays, freeSpot, newOverlay, planLabel, repin } from "@/lib/overlay";
import { applyWords, buildBeats, remeasure, restoreScene, useBuild } from "@/lib/scene/build";
import { facingName } from "@/lib/scene/measure";
import { deleteBeat, duplicateBeat, fromCode, MAX_BEAT, setControl, setCue, setLineAt, setLocked, setSeconds, shortest, splitBeat } from "@/lib/scene/ops";
import { staleness } from "@/lib/scene/spec";
import { aspectRatio } from "@/lib/scene-state";
import { useProjects } from "@/lib/store";
import type { DirectedBeat, MeasuredClip, OverlayClip, Project, TextItem } from "@/lib/types";
import { cn, formatTime, uid } from "@/lib/utils";
import { ShotWords } from "../breakdown/shot-words";
import { FitFrame } from "../fit-frame";
import { HistoryControls } from "../history-controls";
import { usePlayback } from "../phases/timeline-phase";
import { DrawLayer, type DrawTool } from "../draw-layer";
import { OverlayPanel, overlayName } from "../overlay-panel";
import { OverlayLayer } from "../render/sequence-player";
import { ToolBar, ToolPanel, type Tool } from "../tool-dock";
import { BeatLanes, type Lane } from "./beat-lanes";
import { BeatAudio } from "./beat-audio";
import { SceneCanvas } from "./scene-canvas";

type Tab = "2d" | "3d" | "camera" | "audio";
type Panel = "words" | "overlay" | "prompt" | "adjust" | "timing" | "versions" | "clip" | null;
const TABS: { id: Tab; label: string; icon: Tool["icon"] }[] = [
  { id: "2d", label: "2D", icon: TextAa },
  { id: "3d", label: "3D", icon: Cube },
  { id: "camera", label: "Camera", icon: Camera },
  { id: "audio", label: "Audio", icon: SpeakerHigh },
];

export function SceneEditor({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const update = useProjects((s) => s.update);
  const t = useEditor((s) => s.t);
  const setT = useEditor((s) => s.setT);
  const playing = useEditor((s) => s.playing);
  const setPlaying = useEditor((s) => s.setPlaying);
  const build = useBuild();
  const [tab, setTab] = useState<Tab>("3d");
  const [panel, setPanel] = useState<Panel>(null);
  const [clip, setClip] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  /** Drawing on the picture: the tool, and the sketch that new strokes join. */
  const [draw, setDraw] = useState<{ tool: DrawTool; id?: string } | null>(null);
  const overlays = useMemo(() => filmOverlays(project), [project]);

  const spans = useMemo(() => beatSpans(project), [project]);
  const span = spanAt(spans, t);
  const beat = span?.beat;
  usePlayback(project, all ? filmLength(project) : (span?.end ?? 0));

  useEffect(() => {
    useEditor.getState().setPlaying(false);
    useEditor.getState().select(null);
    useEditor.getState().setT(0);
  }, [project.id]);

  // A direct edit changes the scene at once; what it does is measured again when the edits pause.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const edit = (fn: (d: Project, id: string) => void) => {
    if (!beat) return;
    const id = beat.id;
    update(project.id, (d) => fn(d, id));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => remeasure(project.id, id).catch((e: unknown) => toast(e instanceof Error ? e.message : "The scene could not be measured", "error")), 450);
  };

  if (!beat || !span)
    return (
      <div className="grid h-dvh place-items-center p-6 text-center">
        <div>
          <p className="font-bold">There are no shots yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">Break the script down in Story first.</p>
          <Button className="mt-4" onClick={onClose}>
            Back to the stages
          </Button>
        </div>
      </div>
    );

  const here = build.projectId === project.id;
  const locked = beat.status === "approved";
  const unbuilt = spans.filter((s) => !s.beat.scene).map((s) => s.beat.id);
  const open = spans.filter((s) => s.beat.status !== "approved");
  const goBeat = (i: number) => {
    const s = spans[Math.max(0, Math.min(spans.length - 1, i))];
    setPlaying(false);
    setAll(false);
    setPanel(null);
    setClip(null);
    setDraw(null);
    setT(s.start);
  };

  const run = async (ids: string[], change?: string, words = false) => {
    setPanel(null);
    setPlaying(false);
    try {
      const r = await (words ? applyWords(project.id, ids[0]) : buildBeats(project.id, ids, change));
      if (r.error) toast(r.built ? `${r.built} of ${ids.length} built. ${r.error}` : r.error, "error");
      else if (r.offline) toast("Plain draft scenes built from the plan. The AI scene writer needs OPENAI_API_KEY in the app's settings.");
      else toast(r.missed ? `Done. ${r.missed} thing${r.missed > 1 ? "s" : ""} could be better. See Words or Prompt.` : "Done. It matches the plan and the animation standard.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "The scene could not be built", "error");
    }
  };
  const approve = () => {
    const i = span.index;
    update(project.id, (d) => setLocked(d, beat.id, true));
    const next = spans.find((s) => s.index > i && s.beat.status !== "approved") ?? spans.find((s) => s.index !== i && s.beat.status !== "approved");
    if (next) goBeat(next.index);
    else setPanel(null);
  };

  const clips = beat.measured ?? [];
  const lanes = [...(tab === "2d" ? overlayLanes(beat) : []), ...lanesFor(project, clips, tab)];
  const drawn = beat.overlays?.find((c) => c.id === clip);
  const planned = planLabel(beat, Object.fromEntries(project.characters.map((c) => [c.id, c.name]))).filter((x) => !beat.overlays?.some((c) => c.label === x.label));
  const picked = clips.find((c) => c.id === clip);
  const stale = staleness(project, beat);
  const craft = (beat.acts ?? []).flatMap((a) => (beat.checks?.[a.id]?.fix ?? []).map((f) => `${project.characters.find((c) => c.id === a.who)?.name ?? a.who}, “${a.action}”: ${f}`));
  const missed = [...(beat.scene?.review.at(-1)?.missed ?? []), ...craft];
  const changed = planChanges(beat);

  const local = Math.min(beat.seconds, Math.max(0, t - span.start));
  /** Labels sit on top of the scene, so they can be changed on an approved beat too. */
  const addOverlay = (c: OverlayClip, open = true) => {
    update(project.id, (d) => {
      (d.directed!.find((b) => b.id === beat.id)!.overlays ??= []).push(c);
      d.overlaysHidden = undefined;
    });
    setClip(c.id);
    if (!open) return;
    setPlaying(false);
    setPanel("overlay");
    // The entrance starts invisible: show it in place.
    setT(Math.min(span.end - 0.02, span.start + c.start + 0.6));
  };
  const addText = (style: TextItem["style"]) => {
    const start = r2(Math.min(local, Math.max(0, beat.seconds - 1)));
    const c = newOverlay(style, start, beat.seconds);
    if (style === "label") c.content.size = BEAT_LABEL;
    c.pin.offset = freeSpot(beat, c);
    addOverlay(c);
  };
  const stroke = (path: [number, number][]) => {
    const id = draw?.id;
    if (id && beat.overlays?.some((c) => c.id === id)) return update(project.id, (d) => editOverlay(d, id, (c) => void (c.content.type === "strokes" && c.content.paths.push(path))));
    const c = drawing({ type: "strokes", paths: [path], color: "#facc15" }, [0, 0], "sketch", local, beat.seconds);
    addOverlay(c, false);
    setDraw((x) => x && { ...x, id: c.id });
  };

  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
  const marks: Tool[] = drawn
    ? [
        { id: "edit", label: "Edit", icon: SlidersHorizontal, active: panel === "overlay", onClick: () => toggle("overlay") },
        { id: "dup", label: "Duplicate", icon: Copy, onClick: () => update(project.id, (d) => copyOverlay(d, drawn.id)) },
        { id: "del", label: "Delete", icon: Trash, danger: true, onClick: () => (update(project.id, (d) => editOverlay(d, drawn.id, () => false)), setClip(null), setPanel(null)) },
      ]
    : [
        { id: "label", label: "Label", icon: Tag, onClick: () => addText("label") },
        { id: "title", label: "Title", icon: TextAa, onClick: () => addText("title") },
        { id: "sketch", label: "Sketch", icon: PencilSimple, onClick: () => (setPlaying(false), setPanel(null), setDraw({ tool: "pen" })) },
        { id: "arrow", label: "Arrow", icon: ArrowUpRight, onClick: () => (setPlaying(false), setPanel(null), setDraw({ tool: "arrow" })) },
        { id: "caption", label: "Caption", icon: ClosedCaptioning, onClick: () => addText("caption") },
        { id: "circle", label: "Ring", icon: Circle, onClick: () => (setPlaying(false), setPanel(null), setDraw({ tool: "circle" })) },
        { id: "box", label: "Box", icon: Square, onClick: () => (setPlaying(false), setPanel(null), setDraw({ tool: "box" })) },
      ];
  const tools: Tool[] = tab === "2d" ? marks : [
    { id: "words", label: "Words", icon: ListBullets, active: panel === "words", onClick: () => toggle("words") },
    { id: "prompt", label: "Prompt", icon: Sparkle, active: panel === "prompt", onClick: () => toggle("prompt") },
    { id: "adjust", label: "Adjust", icon: SlidersHorizontal, active: panel === "adjust", onClick: () => toggle("adjust") },
    { id: "timing", label: "Timing", icon: Timer, active: panel === "timing", onClick: () => toggle("timing") },
    { id: "versions", label: "Versions", icon: ClockCounterClockwise, active: panel === "versions", onClick: () => toggle("versions") },
    { id: "lock", label: locked ? "Unlock" : "Lock", icon: locked ? LockOpen : Lock, disabled: here, onClick: () => update(project.id, (d) => setLocked(d, beat.id, !locked)) },
    {
      id: "split",
      label: "Split",
      icon: Scissors,
      disabled: here || locked,
      onClick: () => {
        const at = r2(t - span.start);
        let id: string | null = null;
        update(project.id, (d) => void (id = splitBeat(d, beat.id, at)));
        if (!id) return toast("Move the playhead at least half a second from either end, and not into a spoken line.");
        void Promise.all([remeasure(project.id, beat.id), remeasure(project.id, id)]).catch(() => {});
      },
    },
    { id: "dup", label: "Duplicate", icon: Copy, disabled: here, onClick: () => update(project.id, (d) => void duplicateBeat(d, beat.id)) },
    { id: "film", label: "Play film", icon: FilmStrip, onClick: () => (setAll(true), setT(0), setPlaying(true)) },
    {
      id: "del",
      label: "Delete",
      icon: Trash,
      danger: true,
      disabled: here || locked || spans.length < 2,
      onClick: () => {
        update(project.id, (d) => deleteBeat(d, beat.id));
        setT(spans[Math.max(0, span.index - 1)].start);
      },
    },
  ];

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex items-center gap-2 px-3 pb-2 pt-[max(env(safe-area-inset-top),10px)]">
        <button onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-white shadow-sm active:scale-90">
          <X weight="bold" className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-extrabold leading-tight">{project.script.find((s) => s.id === beat.scriptBeatId)?.title ?? "Direct"}</h1>
          <p className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
            Shot {span.index + 1} of {spans.length}
            {locked ? <Lock weight="fill" className="size-3.5 text-brand-700" aria-label="Approved" /> : null}
          </p>
        </div>
        <HistoryControls project={project} disabled={here} />
      </header>

      <div className="relative mx-2 h-[42dvh] shrink-0 overflow-hidden rounded-[26px] bg-[#1b2413]">
        <FitFrame aspect={aspectRatio(project)}>
          <SceneCanvas project={project} />
          {project.overlaysHidden ? null : <OverlayLayer overlays={overlays} t={t} sketches={!all} selectedId={tab === "2d" ? drawn?.id : undefined} onMove={(id, offset) => update(project.id, (d) => editOverlay(d, id, (c) => void (c.pin.offset = offset)))} />}
          {draw ? (
            <DrawLayer
              tool={draw.tool}
              color="#facc15"
              onStroke={stroke}
              onShape={(shape, from, to) => {
                setDraw(null);
                addOverlay(drawing({ type: "shape", shape, to: [r2(to[0] - from[0]), r2(to[1] - from[1])], color: "#facc15" }, from, "final", local, beat.seconds));
              }}
            />
          ) : null}
        </FitFrame>
        {here ? (
          <div className="absolute inset-x-3 top-3 flex items-center gap-2 rounded-2xl bg-[#16210c]/90 py-2 pl-3 pr-2 text-white" role="status">
            <CircleNotch weight="bold" className="size-5 shrink-0 animate-spin" />
            <span className="min-w-0 flex-1 text-[13px] font-semibold leading-tight">
              {build.of > 1 ? `Shot ${build.at} of ${build.of}. ` : ""}
              {build.stop ? "Stopping…" : `${build.step}…`}
            </span>
            <button onClick={() => useBuild.setState({ stop: true })} disabled={build.stop} className="flex h-9 items-center gap-1 rounded-xl bg-white/15 px-3 text-xs font-bold disabled:opacity-50">
              <Stop weight="fill" className="size-4" /> Stop
            </button>
          </div>
        ) : beat.scene?.by === "draft" ? (
          <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-bold text-white">Plain draft</span>
        ) : null}
        <div className={cn("absolute inset-x-0 bottom-2.5 flex justify-center", draw && "hidden")}>
          <div className="flex items-center gap-1 rounded-full bg-black/60 p-1 text-white">
            <button onClick={() => goBeat(span.index - 1)} disabled={span.index === 0} aria-label="Previous shot" className="grid size-9 place-items-center rounded-full active:scale-90 disabled:opacity-35">
              <CaretLeft weight="bold" className="size-4" />
            </button>
            <button
              onClick={() => {
                if (!playing && t >= span.end - 0.05) setT(span.start);
                if (playing) setAll(false);
                setPlaying(!playing);
              }}
              aria-label={playing ? "Pause" : "Play"}
              className="grid size-9 place-items-center rounded-full bg-white text-[#16210c] active:scale-90"
            >
              {playing ? <Pause weight="fill" className="size-4" /> : <Play weight="fill" className="size-4" />}
            </button>
            <span className="px-1.5 text-xs font-semibold tabular-nums">
              {(t - span.start).toFixed(1)} / {beat.seconds.toFixed(1)} s
            </span>
            <button onClick={() => goBeat(span.index + 1)} disabled={span.index >= spans.length - 1} aria-label="Next shot" className="grid size-9 place-items-center rounded-full active:scale-90 disabled:opacity-35">
              <CaretRight weight="bold" className="size-4" />
            </button>
          </div>
        </div>
      </div>

      <BeatStrip spans={spans} current={span.index} building={here ? build.beatId : null} onPick={goBeat} />

      <div className="flex gap-1 px-2" role="tablist" aria-label="What to look at">
        {TABS.map((x) => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => (setTab(x.id), setPanel(null), setClip(null), setDraw(null))} className={cn("flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl text-[13px] font-bold transition", tab === x.id ? "bg-brand-100 text-brand-800" : "text-foreground/70")}>
            <x.icon weight="fill" className="size-4" /> {x.label}
          </button>
        ))}
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <BeatLanes
          project={project}
          lanes={lanes}
          start={span.start}
          seconds={beat.seconds}
          selected={clip ?? undefined}
          onSelect={(c) => (setClip(c.id), setPanel(beat.overlays?.some((x) => x.id === c.id) ? "overlay" : "clip"))}
          empty={!beat.scene ? "Build the scene to see what happens and when." : tab === "2d" ? "Nothing is on top of this shot. Add a label, or sketch what the scene should show." : "Nothing here in this shot."}
        >
          {tab === "2d" && planned.length && !panel ? (
            <Button variant="soft" className="mt-2" onClick={() => planned.forEach((c) => addOverlay(c, false))}>
              Add {planned.map((c) => `“${c.label}”`).join(", ")} from the plan
            </Button>
          ) : null}
          {tab === "audio" && !panel ? <BeatAudio project={project} beat={beat} /> : null}
        </BeatLanes>
        <ToolPanel open={!!panel} title={panel === "overlay" ? (drawn ? overlayName(drawn) : "On top") : panel === "clip" ? (picked?.label ?? "Clip") : panel === "prompt" ? "Change this shot" : panel === "words" ? "The shot in words" : panel === "adjust" ? "Adjust" : panel === "timing" ? "Timing" : "Versions of this shot"} onClose={() => setPanel(null)}>
          {locked && panel !== "clip" && panel !== "overlay" ? (
            <p className="mb-3 flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-900">
              <Lock weight="fill" className="size-4 shrink-0" /> Approved and locked. Unlock it under More to change it.
            </p>
          ) : null}
          {panel === "overlay" && drawn ? (
            <div className="space-y-3">
              <OverlayPanel
                clip={drawn}
                onChange={(fn) => {
                  update(project.id, (d) => editOverlay(d, drawn.id, fn));
                  // A finished sketch draws itself on: show it done, not at its empty first moment.
                  const now = useProjects.getState().projects[project.id]?.directed?.find((b) => b.id === beat.id)?.overlays?.find((c) => c.id === drawn.id);
                  if (drawn.role === "sketch" && now?.role === "final") setT(Math.min(span.end - 0.4, span.start + now.start + 1.5));
                }}
                people={beat.who.map((id) => ({ id, name: project.characters.find((c) => c.id === id)?.name ?? id })).filter((p) => beat.seen?.[p.id]?.length)}
                onPin={(to) => update(project.id, (d) => editOverlay(d, drawn.id, (c) => void (c.pin = repin(drawn, beat, to, local))))}
              />
              <div className="grid grid-cols-2 gap-4">
                <Range label="Starts" unit=" s" min={0} max={Math.max(0.2, beat.seconds - 0.2)} step={0.1} value={drawn.start} onChange={(v) => update(project.id, (d) => editOverlay(d, drawn.id, (c) => void ((c.start = span.start + v), (c.end = Math.max(c.end, c.start + 0.2)))))} />
                <Range label="Ends" unit=" s" min={0.2} max={beat.seconds} step={0.1} value={Math.min(drawn.end, beat.seconds)} onChange={(v) => update(project.id, (d) => editOverlay(d, drawn.id, (c) => void ((c.end = span.start + v), (c.start = Math.min(c.start, c.end - 0.2)))))} />
              </div>
            </div>
          ) : null}
          {panel === "clip" && picked ? <ClipDetail project={project} beat={beat} clip={picked} edit={edit} /> : null}
          {panel === "prompt" ? <PromptPanel key={beat.id} beat={beat} busy={!!build.projectId} missed={missed} stale={stale} onRun={(change) => run([beat.id], change)} /> : null}
          {panel === "adjust" ? (
            <div className="space-y-5">
              {beat.scene?.controls.length ? (
                <fieldset disabled={locked} className="space-y-3 disabled:opacity-60">
                  {beat.scene.controls.map((c) => (
                    <Range key={c.id} label={c.label} min={c.min} max={c.max} step={(c.max - c.min) / 100} value={c.value} onChange={(v) => edit((d, id) => setControl(d, id, c.id, v))} />
                  ))}
                </fieldset>
              ) : (
                <p className="text-sm text-muted-foreground">This scene has no sliders. Change it with Words or Prompt.</p>
              )}
            </div>
          ) : null}
          {panel === "words" ? (
            <>
              <ShotWords key={beat.id} project={project} beat={beat} at={local} onTime={edit} />
              {locked || (!changed.length && beat.scene) ? null : (
                <div className="sticky -bottom-4 -mx-4 -mb-4 mt-2 border-t border-border bg-white px-4 pb-3 pt-2.5">
                  <Button variant="primary" className="h-12 w-full" disabled={!!build.projectId} onClick={() => run([beat.id], undefined, true)}>
                    <Sparkle weight="fill" /> {!beat.scene ? "Build this shot" : `Use ${changed.length} changed ${changed.length === 1 ? "line" : "lines"} in this shot`}
                  </Button>
                </div>
              )}
            </>
          ) : null}
          {panel === "timing" ? <TimingPanel beat={beat} locked={locked} edit={edit} /> : null}
          {panel === "versions" ? (
            <ul className="divide-y divide-border">
              {beat.scene?.versions.length ? (
                beat.scene.versions.map((v) => (
                  <li key={v.id} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{v.label}</span>
                      <span className="text-xs text-muted-foreground">{new Date(v.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                    </span>
                    <Button size="sm" disabled={locked || here} onClick={() => restoreScene(project.id, beat.id, v.id).catch((e: unknown) => toast(e instanceof Error ? e.message : "Could not go back", "error"))}>
                      Use this
                    </Button>
                  </li>
                ))
              ) : (
                <li className="py-3 text-sm text-muted-foreground">Every AI change to this shot is kept here, so you can go back.</li>
              )}
            </ul>
          ) : null}
        </ToolPanel>
      </div>

      {panel ? null : draw ? (
        <div className="px-3 pb-2">
          <Button
            variant="primary"
            className="h-12 w-full"
            onClick={() => {
              const id = draw.id;
              setDraw(null);
              if (id) (setClip(id), setPanel("overlay"));
            }}
          >
            {draw.id ? "Done drawing" : draw.tool === "pen" ? "Draw on the picture, or tap to stop" : "Drag on the picture, or tap to stop"}
          </Button>
        </div>
      ) : (
        <div className="px-3 pb-2">
          {unbuilt.length ? (
            <Button variant="primary" className="h-12 w-full" disabled={!!build.projectId} onClick={() => run(unbuilt)}>
              <MagicWand weight="fill" /> {here ? "Building…" : unbuilt.length === spans.length ? "Build the animatic" : `Build ${unbuilt.length} shot${unbuilt.length > 1 ? "s" : ""}`}
            </Button>
          ) : open.length ? (
            locked ? (
              <Button variant="primary" className="h-12 w-full" onClick={() => goBeat(open[0].index)}>
                Next shot to approve <ArrowRight weight="bold" />
              </Button>
            ) : (
              <Button variant="primary" className="h-12 w-full" disabled={here} onClick={approve}>
                <CheckCircle weight="fill" /> Approve shot {span.index + 1}
              </Button>
            )
          ) : (
            <Button variant="primary" className="h-12 w-full" onClick={onDone}>
              Approve the animatic <ArrowRight weight="bold" />
            </Button>
          )}
        </div>
      )}
      <ToolBar
        tools={tools}
        lead={
          tab === "2d" && drawn ? (
            <button onClick={() => (setClip(null), setPanel(null))} aria-label="Deselect" className="flex min-w-[56px] flex-col items-center gap-1 pt-1 text-[10.5px] font-extrabold text-foreground/70">
              <span className="grid size-11 place-items-center rounded-[16px] bg-[#16210c] text-white">
                <CaretLeft weight="bold" className="size-5" />
              </span>
              Back
            </button>
          ) : null
        }
      />
    </div>
  );
}

const drawing = (content: OverlayClip["content"], offset: [number, number], role: OverlayClip["role"], at: number, seconds: number): OverlayClip => {
  const start = r2(Math.min(at, Math.max(0, seconds - 1)));
  return { id: uid("ov"), trackId: "t-2d", kind: "overlay", role, start, end: seconds, label: content.type === "strokes" ? "Sketch" : "Shape", content, pin: { to: "screen", offset }, enter: "draw-on", exit: "fade" };
};

/** One row for each thing on top, so two at the same moment never hide each other. */
const overlayLanes = (b: DirectedBeat): Lane[] =>
  (b.overlays ?? []).map((c) => ({
    id: c.id,
    label: overlayName(c),
    color: "#5f6f52",
    clips: [{ id: c.id, track: "2d", label: c.content.type === "text" ? c.content.text : c.note || overlayName(c), start: c.start, end: Math.min(c.end, b.seconds), data: {}, matchesPlan: true }],
  }));

function lanesFor(p: Project, clips: MeasuredClip[], tab: Tab): Lane[] {
  const name = (id?: string) => p.characters.find((c) => c.id === id)?.name ?? id ?? "";
  const of = (...tracks: MeasuredClip["track"][]) => clips.filter((c) => tracks.includes(c.track));
  const lane = (id: string, label: string, list: MeasuredClip[], color?: string): Lane[] => (list.length ? [{ id, label, clips: list, color }] : []);
  if (tab === "camera") return [...lane("camera", "Camera", of("camera"), "#5f6f52"), ...lane("cut", "Cuts", of("transition"), "#5f6f52")];
  if (tab === "2d") return lane("2d", "On top", of("2d"), "#5f6f52");
  if (tab === "audio") {
    const lines = of("sound").filter((c) => c.data.line);
    return [...[...new Set(lines.map((c) => c.who))].flatMap((id) => lane(`v-${id}`, name(id), lines.filter((c) => c.who === id), p.characters.find((c) => c.id === id)?.color)), ...lane("sound", "Effects", of("sound").filter((c) => !c.data.line), "#64748b")];
  }
  const who = [...new Set(of("action", "path").map((c) => c.who))];
  return [
    ...who.flatMap((id) => [
      ...lane(`a-${id}`, id ? name(id) : "Action", of("action").filter((c) => c.who === id), p.characters.find((c) => c.id === id)?.color ?? "#5f6f52"),
      ...lane(`p-${id}`, `${name(id)}'s path`, of("path").filter((c) => c.who === id), p.characters.find((c) => c.id === id)?.color ?? "#5f6f52"),
    ]),
    ...lane("fx", "Effects", of("effects"), "#5f6f52"),
  ];
}

function BeatStrip({ spans, current, building, onPick }: { spans: ReturnType<typeof beatSpans>; current: number; building: string | null; onPick: (i: number) => void }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = ref.current?.children[current] as HTMLElement | undefined;
    if (el && ref.current) ref.current.scrollTo({ left: el.offsetLeft - ref.current.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [current]);
  return (
    <ol ref={ref} className="no-scrollbar relative flex shrink-0 gap-1.5 overflow-x-auto px-3 py-2">
      {spans.map(({ beat: b, index: i }) => {
        const flagged = !!b.scene && (!!b.scene.review.at(-1)?.missed.length || Object.values(b.checks ?? {}).some((c) => c.fix.length));
        return (
          <li key={b.id}>
            <button
              onClick={() => onPick(i)}
              aria-current={i === current}
              aria-label={`Shot ${i + 1}, ${b.status === "approved" ? "approved" : b.scene ? "built" : "not built"}`}
              className={cn("flex h-9 min-w-11 items-center justify-center gap-1 rounded-xl px-2 text-[13px] font-bold tabular-nums", i === current ? "bg-[#16210c] text-white" : b.scene ? "bg-white text-foreground" : "border border-dashed border-black/20 text-muted-foreground")}
            >
              {i + 1}
              {building === b.id ? <CircleNotch weight="bold" className="size-3.5 animate-spin" /> : b.status === "approved" ? <Lock weight="fill" className={cn("size-3.5", i === current ? "text-brand-300" : "text-brand-700")} /> : flagged ? <span className="size-1.5 rounded-full bg-amber-500" /> : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Range({ label, min, max, step, value, onChange, unit = "" }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <label className="block">
      <span className="flex justify-between text-[13px] font-semibold">
        {label}
        <span className="tabular-nums text-muted-foreground">
          {value.toFixed(max - min > 20 ? 0 : max - min > 3 ? 1 : 2)}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 h-7 w-full accent-[var(--brand-500)]" />
    </label>
  );
}

function PromptPanel({ beat, busy, missed, stale, onRun }: { beat: DirectedBeat; busy: boolean; missed: string[]; stale: string[]; onRun: (change?: string) => void }) {
  const [text, setText] = useState("");
  const off = busy || beat.status === "approved";
  if (!beat.scene)
    return (
      <Button variant="primary" className="w-full" disabled={off} onClick={() => onRun()}>
        <MagicWand weight="fill" /> Build this shot
      </Button>
    );
  return (
    <div className="space-y-3">
      {stale.length ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Since this scene was built: {stale.map((s) => s.toLowerCase()).join("; ")}. It still plays as it was.
        </p>
      ) : null}
      {missed.length ? (
        <div>
          <p className="text-sm font-bold">To put right</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-foreground/80">
            {missed.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <Textarea rows={3} value={text} disabled={off} onChange={(e) => setText(e.target.value)} placeholder="Jump higher, and land facing the camera." aria-label="What should change" />
      <Button variant="primary" className="w-full" disabled={off || text.trim().length < 3} onClick={() => onRun(text.trim())}>
        <Sparkle weight="fill" /> Change it
      </Button>
      <div className="flex gap-2">
        {missed.length ? (
          <Button variant="soft" className="flex-1" disabled={off} onClick={() => onRun(`Put these right: ${missed.join("; ")}`)}>
            Fix these
          </Button>
        ) : null}
        <Button variant="secondary" className="flex-1" disabled={off} onClick={() => onRun()}>
          Rebuild from the plan
        </Button>
      </div>
    </div>
  );
}

type Edit = (fn: (d: Project, id: string) => void) => void;

function CueRange({ beat, clip, edit }: { beat: DirectedBeat; clip: MeasuredClip; edit: Edit }) {
  const [s, e] = beat.scene?.cues[clip.cue!] ? beat.scene.cues[clip.cue!].map((x) => fromCode(beat, x)) : [clip.start, clip.end];
  return (
    <div className="grid grid-cols-2 gap-4">
      <Range label="Starts" unit=" s" min={0} max={beat.seconds} step={0.05} value={s} onChange={(v) => edit((d, id) => setCue(d, id, clip.cue!, v, Math.max(e, v + 0.1)))} />
      <Range label="Ends" unit=" s" min={0} max={beat.seconds} step={0.05} value={e} onChange={(v) => edit((d, id) => setCue(d, id, clip.cue!, Math.min(s, v - 0.1), v))} />
    </div>
  );
}

function TimingPanel({ beat, locked, edit }: { beat: DirectedBeat; locked: boolean; edit: Edit }) {
  const cues = (beat.measured ?? []).filter((c) => c.cue);
  return (
    <fieldset disabled={locked} className="space-y-4 disabled:opacity-60">
      <Range label="Length of the shot" unit=" s" min={shortest(beat)} max={MAX_BEAT} step={0.1} value={beat.seconds} onChange={(v) => edit((d, id) => setSeconds(d, id, v))} />
      {cues.map((c) => (
        <div key={c.id}>
          <p className="mb-1 text-sm font-bold">{c.label}</p>
          <CueRange beat={beat} clip={c} edit={edit} />
        </div>
      ))}
      {beat.lines.map((l) => (
        <Range key={l.id} label={`“${l.text.length > 38 ? `${l.text.slice(0, 36)}…` : l.text}” starts`} unit=" s" min={0} max={Math.max(0.05, beat.seconds - l.seconds)} step={0.05} value={l.at} onChange={(v) => edit((d, id) => setLineAt(d, id, l.id, v))} />
      ))}
    </fieldset>
  );
}

/** One measured clip in numbers a person can check. */
function ClipDetail({ project, beat, clip, edit }: { project: Project; beat: DirectedBeat; clip: MeasuredClip; edit: Edit }) {
  const d = clip.data;
  const on = project.characters.find((c) => c.id === d.on)?.name;
  const facts = [
    `${formatTime(clip.start)} to ${formatTime(clip.end)}`,
    clip.track === "path" ? `${d.pace}, up to ${d.topSpeed} m/s${Number(d.rise) > 0.2 ? `, rises ${d.rise} m` : ""}${d.drop ? `, ends ${d.drop} m lower` : ""}, ${d.nearer}` : "",
    clip.track === "camera" ? `${d.lens} mm lens${on ? `, on ${on}: ${facingName(Number(d.angle))}, ${Math.round(Number(d.tallFrom) * 100)}% to ${Math.round(Number(d.tallTo) * 100)}% of the frame height, ${Math.abs(Number(d.elevation)) < 6 ? "level with them" : `${Math.abs(Number(d.elevation))}° ${Number(d.elevation) > 0 ? "above" : "below"}`}` : ""}` : "",
    clip.track === "action" && d.from ? `${d.from} to ${d.to} in the frame, in view ${Math.round(Number(d.visible) * 100)}% of the time` : "",
  ].filter(Boolean);
  return (
    <div className="space-y-3">
      {clip.note ? <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{clip.note}</p> : null}
      <ul className="space-y-0.5 text-sm text-foreground/80">
        {facts.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      {clip.cue && beat.status !== "approved" ? <CueRange beat={beat} clip={clip} edit={edit} /> : clip.cue ? null : clip.track === "path" || clip.track === "camera" ? <p className="text-sm text-muted-foreground">Measured from the scene. Change it with Prompt or Adjust.</p> : null}
    </div>
  );
}
