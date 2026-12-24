"use client";
// Collapsible left navigation rail: the four stages. Collapsed: a green strip with vertical labels and
// a notch that joins the active stage to the page. Icons are white; the active one is green.
import Link from "next/link";
import { ArrowLeft, CheckCircle, Coins, Lock, SidebarSimple, X } from "@phosphor-icons/react";
import { PHASES, type PhaseId, type Project } from "@/lib/types";
import { unlockedIndex } from "@/lib/stages";
import { useCredits } from "@/lib/use-credits";
import { STAGE_ICON } from "./stage-icons";
import { TopUp } from "./top-up";
import { cn } from "@/lib/utils";

export function Rail({ project, expanded, onExpand, onGo }: { project: Project; expanded: boolean; onExpand: (v: boolean) => void; onGo: (id: PhaseId) => void }) {
  const credits = useCredits();
  const maxOpen = unlockedIndex(project);
  return (
    <>
      {/* Collapsed strip */}
      <nav aria-label="Stages" className="relative z-30 flex w-[60px] shrink-0 flex-col items-center bg-gradient-to-b from-[#86c43a] via-[#6db02a] to-[#4e9a1a] pb-[max(env(safe-area-inset-bottom),12px)] pt-[max(env(safe-area-inset-top),12px)] text-white">
        <button onClick={() => onExpand(true)} aria-label="Open stages panel" className="grid size-11 place-items-center rounded-2xl bg-white/15 active:scale-95">
          <SidebarSimple weight="fill" className="size-6" />
        </button>
        <ul className="mt-4 flex flex-1 flex-col justify-center gap-3">
          {PHASES.map((ph, i) => {
            const Icon = STAGE_ICON[ph.id];
            const active = ph.id === project.phase;
            const open = i <= maxOpen;
            return (
              <li key={ph.id} className="relative">
                {active ? (
                  <>
                    {/* inverted corners make the notch flow into the page */}
                    <span className="pointer-events-none absolute -right-0 -top-4 size-4 [background:radial-gradient(circle_at_0_0,transparent_15.5px,var(--background)_16px)]" />
                    <span className="pointer-events-none absolute -bottom-4 -right-0 size-4 [background:radial-gradient(circle_at_0_100%,transparent_15.5px,var(--background)_16px)]" />
                  </>
                ) : null}
                <button
                  onClick={() => open && onGo(ph.id)}
                  disabled={!open}
                  aria-label={open ? ph.label : `${ph.label} (locked)`}
                  aria-current={active ? "step" : undefined}
                  className={cn("relative flex w-[60px] flex-col items-center gap-2 py-3.5 transition", active ? "ml-2 w-[52px] rounded-l-[22px] bg-background text-brand-600" : "text-white", !open && "opacity-60")}
                >
                  {open ? <Icon weight="fill" className="size-6" /> : <Lock weight="fill" className="size-5" />}
                  <span className={cn("rotate-180 text-[12px] font-extrabold tracking-wide [writing-mode:vertical-rl]", active && "text-brand-700")}>{ph.label}</span>
                  {project.approved[ph.id] && !active ? <span className="absolute right-2 top-2 size-2 rounded-full bg-white" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <span className="mt-2 inline-flex flex-col items-center gap-0.5 text-[11px] font-bold">
          <Coins weight="fill" className="size-5" />
          {credits.balance ?? "·"}
        </span>
      </nav>

      {/* Expanded panel */}
      {expanded ? (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-label="Stages">
          <div className="no-scrollbar flex max-h-dvh w-[78%] max-w-[300px] flex-col overflow-y-auto overscroll-contain bg-gradient-to-b from-[#86c43a] via-[#6db02a] to-[#4e9a1a] px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-[max(env(safe-area-inset-top),16px)] text-white shadow-2xl animate-in slide-in-from-left duration-300 [&>*]:shrink-0">
            <div className="flex items-center justify-between">
              <Link href="/studio" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold">
                <ArrowLeft weight="bold" className="size-3.5" /> Projects
              </Link>
              <button onClick={() => onExpand(false)} aria-label="Close stages panel" className="grid size-9 place-items-center rounded-full bg-white/15">
                <X weight="bold" className="size-4" />
              </button>
            </div>
            <h2 className="mt-5 text-2xl font-extrabold leading-tight">{project.title}</h2>
            <p className="mt-1 text-xs font-semibold capitalize">
              {project.type} · {project.aspect}
            </p>
            <ol className="mt-5 space-y-2">
              {PHASES.map((ph, i) => {
                const Icon = STAGE_ICON[ph.id];
                const active = ph.id === project.phase;
                const open = i <= maxOpen;
                return (
                  <li key={ph.id}>
                    <button
                      disabled={!open}
                      onClick={() => {
                        onGo(ph.id);
                        onExpand(false);
                      }}
                      className={cn("flex w-full items-center gap-3 rounded-[20px] p-2.5 text-left transition active:scale-[0.98]", active ? "bg-white text-foreground shadow-lg" : "bg-white/10", !open && "opacity-60")}
                    >
                      <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl", active ? "bg-brand-gradient text-white" : "bg-white/15 text-white")}>
                        {open ? <Icon weight="fill" className="size-6" /> : <Lock weight="fill" className="size-5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-extrabold">
                          {i + 1}. {ph.label}
                        </span>
                        <span className={cn("block text-xs", active ? "text-muted-foreground" : "text-white")}>{ph.blurb}</span>
                      </span>
                      {project.approved[ph.id] ? <CheckCircle weight="fill" className={cn("size-5", active ? "text-brand-500" : "text-white")} /> : null}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="mt-auto space-y-2 rounded-[20px] bg-white/15 p-3">
              <div className="flex items-center gap-3">
                <Coins weight="fill" className="size-7" />
                <span>
                  <span className="block text-lg font-extrabold leading-none">{credits.balance ?? "—"}</span>
                  <span className="text-xs">credits</span>
                </span>
              </div>
              <TopUp />
            </div>
          </div>
          <button className="flex-1 bg-[#16210c]/35 backdrop-blur-[2px]" aria-label="Close" onClick={() => onExpand(false)} />
        </div>
      ) : null}
    </>
  );
}
