"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Boxes, Check, Clapperboard, Loader2, Lock, ScrollText, Users, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useProject, useProjects } from "@/lib/store";
import { useMe } from "@/lib/use-me";
import { schedulePush } from "@/lib/sync";
import { labShortProject } from "@/lib/samples";
import { PHASES, type PhaseId, type Project, type Timeline } from "@/lib/types";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ScriptPhase } from "./phases/script-phase";
import { CastPhase } from "./phases/cast-phase";
import { RenderPhase } from "./phases/render-phase";

// 3D-heavy stages load on demand (keeps the first paint light on phones).
const EnvironmentPhase = dynamic(() => import("./phases/environment-phase").then((m) => m.EnvironmentPhase), { ssr: false, loading: () => <PhaseLoading /> });
const TimelinePhase = dynamic(() => import("./phases/timeline-phase").then((m) => m.TimelinePhase), { ssr: false, loading: () => <PhaseLoading /> });

function PhaseLoading() {
  return (
    <div className="grid flex-1 place-items-center text-muted-foreground">
      <Loader2 className="size-6 animate-spin" />
    </div>
  );
}

const ICONS: Record<PhaseId, typeof ScrollText> = { script: ScrollText, cast: Users, environment: Boxes, timeline: Clapperboard, render: Video };
const DOCK_COLORS: Record<PhaseId, string> = { script: "#8b6cf6", cast: "#f25ca2", environment: "#ffb020", timeline: "#3ba7f5", render: "#16b8a6" };
const APPROVE_LABEL: Record<PhaseId, string> = { script: "Approve script", cast: "Approve cast", environment: "Approve sets", timeline: "Lock edit", render: "" };

export function Workspace({ id }: { id: string }) {
  const hydrated = useProjects((s) => s.hydrated);
  const put = useProjects((s) => s.put);
  const update = useProjects((s) => s.update);
  const project = useProject(id);
  const me = useMe();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (hydrated && !project && id === "sample-lab-short") put(labShortProject());
  }, [hydrated, project, id, put]);

  useEffect(() => {
    if (project && me?.features.db && me.user && !me.user.guest) schedulePush(project);
  }, [project, me]);

  if (!hydrated || (!project && id === "sample-lab-short")) return <PhaseLoading />;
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
  const unlocked = (i: number) => i === 0 || PHASES.slice(0, i).every((p) => project.approved[p.id]);

  const go = (phase: PhaseId) => update(id, (d) => void (d.phase = phase));

  const approve = async () => {
    const phase = project.phase;
    const next = PHASES[idx + 1]?.id;
    if (!next) return;
    if (phase === "environment" && project.timeline.clips.length === 0) {
      setBusy(true);
      try {
        const r = await api<{ offline: boolean; data: Timeline }>("/api/ai/timeline", { script: project.script, characters: project.characters, environments: project.environments });
        update(id, (d) => {
          d.timeline = r.data;
          d.approved.environment = true;
          d.phase = "timeline";
        });
        toast(r.offline ? "Timeline drafted from the script (offline)." : "Timeline blocked out — every action, line and shot is laid out.", "success");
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
    toast(`${PHASES[idx].label} approved`, "success");
  };

  return (
    <div className="mx-auto flex h-dvh max-w-[520px] flex-col bg-background">
      <header className="z-10 flex items-center gap-2 px-3 pb-2 pt-[max(env(safe-area-inset-top),10px)]">
        <Link href="/studio" aria-label="Back to projects" className="grid size-10 place-items-center rounded-2xl hover:bg-black/5">
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-extrabold leading-tight">{project.title}</p>
          <div className="mt-1 flex items-center gap-1">
            {PHASES.map((p, i) => (
              <span key={p.id} className="h-1 flex-1 rounded-full transition-colors" style={{ background: project.approved[p.id] ? DOCK_COLORS[p.id] : i === idx ? `${DOCK_COLORS[p.id]}88` : "var(--brand-100)" }} />
            ))}
          </div>
        </div>
        {APPROVE_LABEL[project.phase] ? (
          <Button variant="primary" size="sm" onClick={approve} disabled={busy} className="h-9 px-3.5">
            {busy ? <Loader2 className="animate-spin" /> : <Check />}
            {APPROVE_LABEL[project.phase]}
          </Button>
        ) : null}
      </header>

      <main className="relative flex min-h-0 flex-1 flex-col">
        {project.phase === "script" && <ScriptPhase project={project} />}
        {project.phase === "cast" && <CastPhase project={project} />}
        {project.phase === "environment" && <EnvironmentPhase project={project} />}
        {project.phase === "timeline" && <TimelinePhase project={project} />}
        {project.phase === "render" && <RenderPhase project={project} />}
      </main>

      <nav className="z-30 rounded-t-[26px] bg-white px-2 pt-1.5 shadow-dock safe-bottom" aria-label="Stages">
        <ul className="flex">
          {PHASES.map((p, i) => {
            const Icon = ICONS[p.id];
            const active = p.id === project.phase;
            const open = unlocked(i);
            return (
              <li key={p.id} className="flex-1">
                <button
                  type="button"
                  onClick={() => (open ? go(p.id) : toast(`Approve ${PHASES[i - 1].label.toLowerCase()} first`))}
                  className={cn("relative flex w-full flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[10.5px] font-bold transition", active ? "" : "text-muted-foreground", !open && "opacity-45")}
                  style={active ? { color: DOCK_COLORS[p.id] } : undefined}
                  aria-current={active ? "step" : undefined}
                >
                  <span className={cn("grid h-8 w-12 place-items-center rounded-full transition")} style={active ? { background: `${DOCK_COLORS[p.id]}1f` } : undefined}>
                    {open ? <Icon className="size-5" /> : <Lock className="size-4" />}
                  </span>
                  {p.short}
                  {project.approved[p.id] ? <span className="absolute right-[22%] top-1 size-2 rounded-full ring-2 ring-white" style={{ background: DOCK_COLORS[p.id] }} /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
