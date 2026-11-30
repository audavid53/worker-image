"use client";
// CapCut-style bottom dock: a row of thick filled tools that changes with the selection,
// and panels that animate up from it to show more options.
import type { Icon } from "@phosphor-icons/react";
import { CaretDown } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export interface Tool {
  id: string;
  label: string;
  icon: Icon;
  color?: string;
  danger?: boolean;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export function ToolBar({ tools, lead, className }: { tools: Tool[]; lead?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative z-20 flex items-stretch gap-1 rounded-t-[26px] bg-white px-2 pt-2 shadow-dock safe-bottom", className)}>
      {lead}
      <div className="no-scrollbar flex flex-1 gap-1 overflow-x-auto">
        {tools.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={t.onClick}
            disabled={t.disabled}
            aria-pressed={t.active}
            className={cn("flex min-w-[62px] shrink-0 flex-col items-center gap-1 rounded-2xl px-1.5 pb-1 pt-1 text-[10.5px] font-extrabold transition active:scale-90 disabled:opacity-35", t.danger ? "text-red-500" : "text-foreground/75")}
          >
            <span
              className={cn("grid size-11 place-items-center rounded-[16px] transition", t.active ? "text-white shadow-md" : "")}
              style={{ background: t.active ? (t.color ?? "var(--brand-500)") : t.danger ? "#fee2e2" : `${t.color ?? "#7ab82b"}1c`, color: t.active ? undefined : t.danger ? "#ef4444" : (t.color ?? "#5f9a1c") }}
            >
              <t.icon weight="fill" className="size-[22px]" />
            </span>
            <span className="max-w-[64px] truncate">{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Panel that slides up above the toolbar, inside a `relative` parent. */
export function ToolPanel({ open, title, onClose, children, className, tone = "#7ab82b" }: { open: boolean; title: React.ReactNode; onClose: () => void; children: React.ReactNode; className?: string; tone?: string }) {
  if (!open) return null;
  return (
    <div className={cn("absolute inset-x-0 bottom-0 z-30 flex max-h-full flex-col rounded-t-[26px] bg-white shadow-dock animate-in slide-in-from-bottom-8 fade-in duration-300", className)}>
      <header className="flex items-center gap-2 px-4 pb-1 pt-3">
        <span className="h-5 w-1.5 rounded-full" style={{ background: tone }} />
        <h3 className="min-w-0 flex-1 truncate text-[15px] font-extrabold">{title}</h3>
        <button onClick={onClose} aria-label="Close panel" className="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
          <CaretDown weight="bold" className="size-4" />
        </button>
      </header>
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1">{children}</div>
    </div>
  );
}
