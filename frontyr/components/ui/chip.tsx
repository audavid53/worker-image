import * as React from "react";
import { cn } from "@/lib/utils";

/** Pill toggle. `color` tints the active state so every category can have its own hue. */
export function Chip({ active, color, className, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; color?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition active:scale-95 [&_svg]:size-3.5",
        active ? "border-transparent text-white shadow-sm" : "border-border bg-white text-foreground/80 hover:bg-brand-50",
        className,
      )}
      style={active ? { background: color ?? "var(--brand-500)" } : undefined}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({ color = "#7ab82b", className, children }: { color?: string; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", className)} style={{ background: `${color}1f`, color }}>
      {children}
    </span>
  );
}

/** Segmented control. */
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; disabled?: boolean }[]; className?: string }) {
  return (
    <div className={cn("flex rounded-2xl bg-muted p-1", className)} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition disabled:opacity-40",
            value === o.value ? "bg-white text-brand-800 shadow-sm" : "text-muted-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
