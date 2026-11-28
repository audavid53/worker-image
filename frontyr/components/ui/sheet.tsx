"use client";
import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Bottom sheet — slides up from the dock like editing apps (CapCut-style).
 * `modal` dims the page; non-modal sheets sit above the dock and leave the preview usable.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  modal = true,
  className,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  modal?: boolean;
  className?: string;
  actions?: React.ReactNode;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className={cn("fixed inset-0 z-50 flex items-end justify-center", !modal && "pointer-events-none")}>
      {modal ? <button aria-label="Close" className="absolute inset-0 bg-[#16210c]/30 backdrop-blur-[2px] animate-in fade-in" onClick={onClose} /> : null}
      <section
        role="dialog"
        aria-modal={modal}
        className={cn(
          "pointer-events-auto relative flex max-h-[88dvh] w-full max-w-[520px] flex-col rounded-t-[28px] bg-white shadow-dock animate-in slide-in-from-bottom duration-300",
          className,
        )}
      >
        <div className="flex justify-center pt-2.5">
          <span className="h-1.5 w-10 rounded-full bg-black/10" />
        </div>
        {title !== undefined ? (
          <header className="flex items-center gap-2 px-5 pb-2 pt-2">
            <h2 className="min-w-0 flex-1 truncate text-base font-bold">{title}</h2>
            {actions}
            <button onClick={onClose} className="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground" aria-label="Close">
              <X className="size-4" />
            </button>
          </header>
        ) : null}
        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-[max(env(safe-area-inset-bottom),20px)]">{children}</div>
      </section>
    </div>
  );
}
