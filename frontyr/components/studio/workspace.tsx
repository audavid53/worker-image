"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, CircleNotch, Play } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { saveVersion, useProject, useProjects } from "@/lib/store";
import { useMe } from "@/lib/use-me";
import { schedulePush } from "@/lib/sync";
import { isSample, refreshedSample } from "@/lib/sample-registry";
import { PHASES, type PhaseId, type Project, type Timeline } from "@/lib/types";
import { api } from "@/lib/api";
import { buildTimeline } from "@/lib/build-timeline";
import { formatTime } from "@/lib/utils";
import { ScriptPhase } from "./phases/script-phase";
import { breakDown, StoryPhase, toBreakDown, type StoryTab } from "./phases/story-phase";
import { WorldCards, writeWorld } from "./phases/world-cards";
import { worldWritten } from "@/lib/world";
import { WorldPhase } from "./phases/world-phase";
import { HistoryControls } from "./history-controls";
import { Rail } from "./rail";
import { STAGE_ICON } from "./stage-icons";

// 3D-heavy stages load on demand (keeps the first paint light on phones).
const TimelineEditor = dynamic(() => import("./phases/timeline-phase").then((m) => m.TimelineEditor), { ssr: false, loading: () => <PhaseLoading /> });
const SceneEditor = dynamic(() => import("./direct/scene-editor").then((m) => m.SceneEditor), { ssr: false, loading: () => <PhaseLoading /> });
const VideoEditor = dynamic(() => import("./phases/video-phase").then((m) => m.VideoEditor), { ssr: false, loading: () => <PhaseLoading /> });

function PhaseLoading() {
  return (
    <div className="grid h-dvh flex-1 place-items-center text-brand-500">
      <CircleNotch weight="bold" className="size-7 animate-spin" />
    </div>
  );
}

export function Workspace({ id }: { id: string }) {
  const hydrated = useProjects((s) => s.hydrated);
  const put = useProjects((s) => s.put);
  const update = useProjects((s) => s.update);
  const project = useProject(id);
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  const [storyTab, setStoryTab] = useState<StoryTab>("script");
  // Direct and Video are full-screen editors; closing one returns to the stage navigation.
  const [editorOpen, setEditorOpen] = useState(true);

  useEffect(() => {
    const fresh = hydrated ? refreshedSample(id, project) : undefined;
    if (fresh) put(fresh);
  }, [hydrated, project, id, put]);

  useEffect(() => {
    if (project && me?.features.db && me.user && !me.user.guest) schedulePush(project);
  }, [project, me]);

  if (!hydrated || (!project && isSample(id))) return <PhaseLoading />;
  if (!project)
    return (
      <div className="mx-auto grid min-h-dvh max-w-[520px] place-items-center p-6 text-center">
        <div>
          <p className="font-bold">Project not found on this device.</p>
          <Link href="/studio" className="mt-3 inline-block text-sm font-bold text-brand-700">
            Back to projects
          </Link>
        </div>
      </div>
    );

  const go = (phase: PhaseId) => {
    update(id, (d) => void (d.phase = phase), { track: false });
    setEditorOpen(true);
  };

  /** Approve this stage and open the next. Approving can be undone; moving between stages is not an edit. */
  const approve = (phase: PhaseId, next: PhaseId, change?: (d: Project) => void) => {
    update(id, (d) => {
      change?.(d);
      d.approved[phase] = true;
      d.phase = next;
    });
    setEditorOpen(true);
  };

  // World → Direct: the animatic is laid out from the script the first time.
  const buildAnimatic = async () => {
    if (project.timeline.clips.length) return approve("world", "direct");
    setBusy(true);
    try {
      const input = { script: project.script, characters: project.characters, environments: project.environments };
      // If the AI call fails (timeout, network, credits), draft the timeline from the script here so the project still moves on.
      const r = await api<{ offline: boolean; fallback?: boolean; data: Timeline }>("/api/ai/timeline", input).catch((e: unknown) => ({
        offline: true,
        fallback: true,
        error: e instanceof Error ? e.message : String(e),
        data: buildTimeline(input),
      }));
      await saveVersion(id, "Before building the animatic");
      approve("world", "direct", (d) => void (d.timeline = r.data));
      toast(
        r.fallback
          ? `The AI director didn't answer in time${"error" in r && r.error ? ` (${r.error})` : ""}, so the animatic was drafted from the script. Edit it here.`
          : r.offline
            ? "Animatic drafted from the script (offline)."
            : "Animatic ready: every action, line and shot is laid out.",
        r.fallback ? "info" : "success",
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not build the animatic", "error");
    } finally {
      setBusy(false);
    }
  };

  // AI-built scenes: Story ends with a complete breakdown, World with every card written.
  const scenes = project.engine === "scenes";
  const todo = scenes && project.phase === "story" ? toBreakDown(project) : [];
  const blank = scenes && project.phase === "world" && !worldWritten(project);
  const attempt = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast(e instanceof Error ? e.message : "That did not work", "error");
    } finally {
      setBusy(false);
    }
  };
  const step = !scenes
    ? {
        label: busy ? "Building the animatic…" : project.phase === "story" ? "Approve story" : project.timeline.clips.length ? "Approve world" : "Approve world and build animatic",
        run: project.phase === "story" ? () => approve("story", "world") : buildAnimatic,
      }
    : project.phase === "story"
      ? todo.length
        ? {
            label: busy ? "Breaking it down…" : project.directed?.length ? "Update the breakdown" : "Break it into shots",
            run: () => attempt(async () => (setStoryTab("breakdown"), await breakDown(project, todo))),
          }
        : { label: "Approve story", run: () => approve("story", "world") }
      : blank
        ? { label: busy ? "Writing the cards…" : "Write the cards", run: () => attempt(() => writeWorld(project)) }
        : { label: busy ? "Writing the cards…" : "Approve world", run: () => approve("world", "direct") };

  const editorStage = project.phase === "direct" || project.phase === "video";
  if (editorStage && editorOpen) {
    const close = () => (setEditorOpen(false), setRailOpen(true));
    return (
      <div className="mx-auto h-dvh max-w-[520px] bg-background">
        {project.phase === "direct" && scenes ? <SceneEditor project={project} onClose={close} onDone={() => approve("direct", "video")} /> : project.phase === "direct" ? <TimelineEditor project={project} onClose={close} onDone={() => approve("direct", "video")} /> : <VideoEditor project={project} onClose={close} />}
      </div>
    );
  }

  const stage = PHASES.find((p) => p.id === project.phase)!;
  return (
    <div className="mx-auto flex h-dvh max-w-[520px] bg-[#4e9a1a]">
      <Rail project={project} expanded={railOpen} onExpand={setRailOpen} onGo={go} />
      <div className="flex min-w-0 flex-1 flex-col rounded-l-[30px] bg-background">
        <header className="flex items-center gap-2 px-4 pb-3 pt-[max(env(safe-area-inset-top),14px)]">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-extrabold leading-tight">{stage.label}</h1>
            <p className="truncate text-[13px] font-medium text-muted-foreground">{project.title}</p>
          </div>
          <HistoryControls project={project} disabled={busy} />
        </header>
        <main className="relative flex min-h-0 flex-1 flex-col">
          {project.phase === "story" && (scenes ? <StoryPhase project={project} tab={storyTab} onTab={setStoryTab} busy={busy} /> : <ScriptPhase project={project} />)}
          {project.phase === "world" && (scenes ? <WorldCards project={project} busy={busy} onWrite={(notes) => attempt(() => writeWorld(project, notes))} /> : <WorldPhase project={project} />)}
          {editorStage && <EditorLanding project={project} onOpen={() => setEditorOpen(true)} />}
        </main>
        {/* One main button per stage: approve and move on. */}
        {editorStage ? null : (
          <footer className="relative z-30 bg-white px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-2">
            <Button variant="primary" className="h-12 w-full" disabled={busy} onClick={step.run}>
              {step.label}
              {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <ArrowRight weight="bold" />}
            </Button>
          </footer>
        )}
      </div>
    </div>
  );
}

/** What you see after closing the Direct / Video editor. */
function EditorLanding({ project, onOpen }: { project: Project; onOpen: () => void }) {
  const video = project.phase === "video";
  const Icon = STAGE_ICON[project.phase];
  const segs = project.render.segments;
  return (
    <div className="no-scrollbar flex-1 overflow-y-auto px-4 pb-6">
      <button onClick={onOpen} className="block w-full rounded-[26px] bg-brand-gradient p-5 text-left text-white shadow-card active:scale-[0.99]">
        <Icon weight="fill" className="size-9" />
        <span className="mt-3 block text-xl font-extrabold">{video ? "Open the video" : "Open the animatic"}</span>
        <span className="mt-1 block text-sm font-medium">{video ? "Generate it from the animatic, add titles, export." : "Block actions, place cameras and voice every line."}</span>
        <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-extrabold text-brand-700">
          <Play weight="fill" /> Open
        </span>
      </button>
      <h2 className="mt-6 px-1 text-sm font-extrabold">{project.engine === "scenes" ? "Scenes" : "Beats"}</h2>
      <ol className="mt-1 divide-y divide-border">
        {project.timeline.beats.map((b, i) => {
          const done = segs.filter((s) => s.beatId === b.id && s.videoUrl).length;
          return (
            <li key={b.id} className="flex items-center gap-3 px-1 py-3">
              <span className="w-5 shrink-0 text-sm font-bold text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate font-bold">{b.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatTime(b.end - b.start, false)}
                {video ? ` · ${done} generated` : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
