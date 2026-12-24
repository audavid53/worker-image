"use client";
// Undo, redo and saved versions, the same three buttons in every stage.
import { useEffect, useState } from "react";
import { ArrowUUpLeft, ArrowUUpRight, BookmarkSimple, ClockCounterClockwise } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { useEditor } from "@/lib/editor-store";
import { saveVersion, useProjects } from "@/lib/store";
import { PHASES, type Project } from "@/lib/types";
import { useVersions, VERSION_LIMIT, type Version } from "@/lib/versions";
import { cn } from "@/lib/utils";

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export function HistoryControls({ project, disabled, className }: { project: Project; disabled?: boolean; className?: string }) {
  const history = useProjects((s) => s.history[project.id]);
  const [open, setOpen] = useState(false);
  const canUndo = !disabled && !!history?.past.length;
  const canRedo = !disabled && !!history?.future.length;

  const move = (dir: "undo" | "redo") => {
    // What is selected may not exist in the state we go back to.
    const ed = useEditor.getState();
    ed.setPlaying(false);
    ed.select(null);
    useProjects.getState()[dir](project.id);
  };

  // ⌘/Ctrl+Z on a keyboard. Text fields keep their own undo.
  useEffect(() => {
    if (disabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || typing(e.target)) return;
      const k = e.key.toLowerCase();
      const dir = k === "y" || (k === "z" && e.shiftKey) ? "redo" : k === "z" ? "undo" : null;
      if (!dir) return;
      e.preventDefault();
      const ed = useEditor.getState();
      ed.setPlaying(false);
      ed.select(null);
      useProjects.getState()[dir](project.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [project.id, disabled]);

  const btn = "grid size-9 place-items-center rounded-full text-[#3d4735] transition active:scale-90 disabled:opacity-30";
  return (
    <>
      <div className={cn("flex shrink-0 items-center rounded-full bg-white p-0.5 shadow-sm", className)}>
        <button onClick={() => move("undo")} disabled={!canUndo} aria-label="Undo" className={btn}>
          <ArrowUUpLeft weight="bold" className="size-[18px]" />
        </button>
        <button onClick={() => move("redo")} disabled={!canRedo} aria-label="Redo" className={btn}>
          <ArrowUUpRight weight="bold" className="size-[18px]" />
        </button>
        <button onClick={() => setOpen(true)} disabled={disabled} aria-label="Versions" className={btn}>
          <ClockCounterClockwise weight="bold" className="size-[18px]" />
        </button>
      </div>
      {open ? <VersionsSheet project={project} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function VersionsSheet({ project, onClose }: { project: Project; onClose: () => void }) {
  const list = useVersions((s) => s.byProject[project.id]);
  const load = useVersions((s) => s.load);
  useEffect(() => void load(project.id), [load, project.id]);

  const restore = async (v: Version) => {
    await saveVersion(project.id, "Before restoring a version");
    useEditor.getState().select(null);
    useProjects.getState().restoreVersion(project.id, v.project);
    toast("Version restored. Undo takes you back.", "success");
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title="Versions">
      <p className="mb-3 text-sm text-muted-foreground">Frontyr saves one before every AI change. The last {VERSION_LIMIT} are kept on this device.</p>
      <Button variant="soft" className="w-full" onClick={() => saveVersion(project.id, "Saved by you").then(() => toast("Version saved", "success"))}>
        <BookmarkSimple weight="fill" /> Save this version
      </Button>
      <ul className="mt-3 divide-y divide-border pb-2">
        {!list ? (
          <li className="py-4 text-sm text-muted-foreground">Loading…</li>
        ) : list.length === 0 ? (
          <li className="py-4 text-sm text-muted-foreground">No versions yet.</li>
        ) : (
          list.map((v) => (
            <li key={v.id} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{v.label}</span>
                <span className="block text-xs text-muted-foreground">
                  {new Date(v.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })} · in {PHASES.find((p) => p.id === v.project.phase)?.label ?? "Story"}
                </span>
              </span>
              <Button size="sm" onClick={() => restore(v)}>
                Restore
              </Button>
            </li>
          ))
        )}
      </ul>
    </Sheet>
  );
}
