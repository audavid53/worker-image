"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, CircleNotch, FilmSlate, FilmStrip, Play } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useProject, useProjects } from "@/lib/store";
import { useMe } from "@/lib/use-me";
import { schedulePush } from "@/lib/sync";
import { isSample, refreshedSample } from "@/lib/sample-registry";
import { PHASES, type PhaseId, type Project, type Timeline } from "@/lib/types";
import { api } from "@/lib/api";
import { buildTimeline } from "@/lib/build-timeline";
import { formatTime } from "@/lib/utils";
import { ScriptPhase } from "./phases/script-phase";
import { CastPhase } from "./phases/cast-phase";
import { Rail, STAGE_COLOR, STAGE_ICON } from "./rail";

// 3D-heavy stages load on demand (keeps the first paint light on phones).
const EnvironmentPhase = dynamic(() => import("./phases/environment-phase").then((m) => m.EnvironmentPhase), { ssr: false, loading: () => <PhaseLoading /> });
const TimelineEditor = dynamic(() => import("./phases/timeline-phase").then((m) => m.TimelineEditor), { ssr: false, loading: () => <PhaseLoading /> });
const RenderEditor = dynamic(() => import("./phases/render-phase").then((m) => m.RenderEditor), { ssr: false, loading: () => <PhaseLoading /> });

function PhaseLoading() {
  return (
    <div className="grid h-dvh flex-1 place-items-center text-brand-500">
      <CircleNotch weight="bold" className="size-7 animate-spin" />
    </div>
  );
}

const APPROVE_LABEL: Partial<Record<PhaseId, string>> = { script: "Approve", cast: "Approve", environment: "Approve sets" };

export function Workspace({ id }: { id: string }) {
  const hydrated = useProjects((s) => s.hydrated);
  const put = useProjects((s) => s.put);
  const update = useProjects((s) => s.update);
  const project = useProject(id);
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [railOpen, setRailOpen] = useState(false);
  // Direct and Render are full-screen editors; closing one returns to the stage navigation.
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

  const idx = PHASES.findIndex((p) => p.id === project.phase);
  const go = (phase: PhaseId) => {
    update(id, (d) => void (d.phase = phase));
    setEditorOpen(true);
  };

  const approve = async () => {
    const phase = project.phase;
    const next = PHASES[idx + 1]?.id;
    if (!next) return;
    if (phase === "environment" && project.timeline.clips.length === 0) {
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
        update(id, (d) => {
          d.timeline = r.data;
          d.approved.environment = true;
          d.phase = "timeline";
        });
        setEditorOpen(true);
        toast(
          r.fallback
            ? `The AI director didn't answer in time${"error" in r && r.error ? ` (${r.error})` : ""}, so the timeline was drafted from the script. Edit it in Direct.`
            : r.offline
              ? "Timeline drafted from the script (offline)."
              : "Timeline blocked out — every action, line and shot is laid out.",
          r.fallback ? "info" : "success",
        );
      } catch (e) {
        toast(e instanceof Error ? e.message : "Could not build the timeline", "error");
      } finally {
        setBusy(false);
      }
      return;
    }
    update(id, (d: Project) => {
      d.approved[phase] = true;
      d.phase = next;
    });
    setEditorOpen(true);
    toast(`${PHASES[idx].label} approved`, "success");
  };

  const editorStage = project.phase === "timeline" || project.phase === "render";
  if (editorStage && editorOpen) {
    return (
      <div className="mx-auto h-dvh max-w-[520px] bg-background">
        {project.phase === "timeline" ? (
          <TimelineEditor
            project={project}
            onClose={() => (setEditorOpen(false), setRailOpen(true))}
            onDone={() => {
              update(id, (d) => {
                d.approved.timeline = true;
                d.phase = "render";
              });
              toast("Edit locked — on to render", "success");
            }}
          />
        ) : (
          <RenderEditor project={project} onClose={() => (setEditorOpen(false), setRailOpen(true))} />
        )}
      </div>
    );
  }

  const Icon = STAGE_ICON[project.phase];
  return (
    <div className="mx-auto flex h-dvh max-w-[520px] bg-[#4e9a1a]">
      <Rail project={project} expanded={railOpen} onExpand={setRailOpen} onGo={go} />
      <div className="flex min-w-0 flex-1 flex-col rounded-l-[30px] bg-background">
        <header className="flex items-center gap-2 px-4 pb-2 pt-[max(env(safe-area-inset-top),14px)]">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl text-white shadow-sm" style={{ background: STAGE_COLOR[project.phase] }}>
            <Icon weight="fill" className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-bold uppercase tracking-widest text-muted-foreground">
              {String(idx + 1).padStart(2, "0")} · {PHASES[idx].label}
            </p>
            <p className="truncate text-[16px] font-extrabold leading-tight">{project.title}</p>
          </div>
          {APPROVE_LABEL[project.phase] ? (
            <Button variant="primary" size="sm" onClick={approve} disabled={busy} className="h-9 rounded-full px-3.5">
              {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <Check weight="bold" />}
              {APPROVE_LABEL[project.phase]}
            </Button>
          ) : null}
        </header>
        <main className="relative flex min-h-0 flex-1 flex-col">
          {project.phase === "script" && <ScriptPhase project={project} />}
          {project.phase === "cast" && <CastPhase project={project} />}
          {project.phase === "environment" && <EnvironmentPhase project={project} />}
          {editorStage && <EditorLanding project={project} onOpen={() => setEditorOpen(true)} />}
        </main>
      </div>
    </div>
  );
}

/** What you see after closing the Direct / Render editor. */
function EditorLanding({ project, onOpen }: { project: Project; onOpen: () => void }) {
  const render = project.phase === "render";
  const segs = project.render.segments;
  return (
    <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-4 pb-6">
      <button onClick={onOpen} className="relative block w-full overflow-hidden rounded-[26px] p-5 text-left text-white shadow-card active:scale-[0.99]" style={{ background: `linear-gradient(140deg, ${STAGE_COLOR[project.phase]}, ${render ? "#0e7c70" : "#1f6fb8"})` }}>
        <span className="absolute -right-8 -top-8 size-36 rounded-full bg-white/15" />
        {render ? <FilmStrip weight="fill" className="size-9" /> : <FilmSlate weight="fill" className="size-9" />}
        <p className="mt-3 text-xl font-extrabold">{render ? "Open the render editor" : "Open the timeline"}</p>
        <p className="mt-1 text-sm text-white/85">{render ? "Generate each sequence, add music and titles, export." : "Block actions, place cameras and voice every line."}</p>
        <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-extrabold" style={{ color: STAGE_COLOR[project.phase] }}>
          <Play weight="fill" /> Open
        </span>
      </button>
      <p className="px-1 pt-2 text-[12px] font-extrabold uppercase tracking-wider text-brand-700">Story beats</p>
      {project.timeline.beats.map((b, i) => {
        const done = segs.filter((s) => s.beatId === b.id && s.videoUrl).length;
        return (
          <div key={b.id} className="flex items-center gap-3 rounded-[22px] bg-white p-3 shadow-sm">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl text-lg font-extrabold text-white" style={{ background: b.color }}>
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-extrabold">{b.title}</span>
              <span className="block text-xs text-muted-foreground">
                {b.sequence} · {formatTime(b.end - b.start, false)}
                {render ? ` · ${done} rendered` : ""}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
