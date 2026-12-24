"use client";
// Bottom dock: at most five thick tools for whatever is selected (the rest sit under More), and
// panels that slide up from it. Icons are dark grey; green means active, red means delete.
import { useState } from "react";
import type { Icon } from "@phosphor-icons/react";
import { CaretDown, DotsThree } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export interface Tool {
  id: string;
  label: string;
  icon: Icon;
  danger?: boolean;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

const MAX_TOOLS = 5;

function ToolButton({ tool: t, onClick }: { tool: Tool; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick ?? t.onClick}
      disabled={t.disabled}
      aria-pressed={t.active}
      className={cn("flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-0.5 pb-1 pt-1 text-[11px] font-bold transition active:scale-90 disabled:opacity-35", t.danger ? "text-red-600" : t.active ? "text-brand-800" : "text-foreground/75")}
    >
      <span className={cn("grid size-11 place-items-center rounded-[16px] transition", t.active ? "bg-brand-gradient text-white shadow-md" : t.danger ? "bg-red-50 text-red-600" : "bg-muted text-[#3d4735]")}>
        <t.icon weight="fill" className="size-[22px]" />
      </span>
      <span className="max-w-full truncate">{t.label}</span>
    </button>
  );
}

export function ToolBar({ tools, lead, className }: { tools: Tool[]; lead?: React.ReactNode; className?: string }) {
  // The open menu belongs to one set of tools: selecting something else closes it.
  const key = tools.map((t) => t.id).join();
  const [openFor, setOpenFor] = useState<string | null>(null);
  const fits = tools.length <= MAX_TOOLS;
  const shown = fits ? tools : tools.slice(0, MAX_TOOLS - 1);
  const rest = fits ? [] : tools.slice(MAX_TOOLS - 1);
  const open = !fits && openFor === key;
  return (
    <div className={cn("relative z-40 rounded-t-[26px] bg-white px-2 pt-2 shadow-dock safe-bottom", className)}>
      {open ? (
        <>
          <button aria-label="Close more tools" className="fixed inset-0 cursor-default" onClick={() => setOpenFor(null)} />
          <div className="absolute inset-x-2 bottom-full mb-2 grid grid-cols-4 gap-y-2 rounded-[22px] bg-white p-3 shadow-card ring-1 ring-black/5 animate-in fade-in slide-in-from-bottom-2 duration-200">
            {rest.map((t) => (
              <ToolButton key={t.id} tool={t} onClick={() => (setOpenFor(null), t.onClick())} />
            ))}
          </div>
        </>
      ) : null}
      <div className="flex items-stretch gap-1">
        {lead}
        {shown.map((t) => (
          <ToolButton key={t.id} tool={t} />
        ))}
        {fits ? null : <ToolButton tool={{ id: "more", label: "More", icon: DotsThree, active: open, onClick: () => setOpenFor(open ? null : key) }} />}
      </div>
    </div>
  );
}

/** Panel that slides up above the toolbar, inside a `relative` parent. `tone` is only for a colour that means something (a character, an object). */
export function ToolPanel({ open, title, onClose, children, className, tone }: { open: boolean; title: React.ReactNode; onClose: () => void; children: React.ReactNode; className?: string; tone?: string }) {
  if (!open) return null;
  return (
    <div className={cn("absolute inset-x-0 bottom-0 z-30 flex max-h-full flex-col rounded-t-[26px] bg-white shadow-dock animate-in slide-in-from-bottom-8 fade-in duration-300", className)}>
      <header className="flex items-center gap-2 px-4 pb-1 pt-3">
        {tone ? <span className="size-2.5 rounded-full" style={{ background: tone }} /> : null}
        <h3 className="min-w-0 flex-1 truncate text-[15px] font-extrabold">{title}</h3>
        <button onClick={onClose} aria-label="Close panel" className="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
          <CaretDown weight="bold" className="size-4" />
        </button>
      </header>
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1">{children}</div>
    </div>
  );
}
