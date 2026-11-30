"use client";
import { create } from "zustand";
import { CheckCircle2, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "info" | "success" | "error";
interface Toast {
  id: number;
  text: string;
  tone: Tone;
}
const useToasts = create<{ items: Toast[] }>(() => ({ items: [] }));
let n = 0;

export function toast(text: string, tone: Tone = "info") {
  const id = ++n;
  useToasts.setState((s) => ({ items: [...s.items.slice(-2), { id, text, tone }] }));
  setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) })), tone === "error" ? 6000 : 3500);
}

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-4">
      {items.map((t) => {
        const Icon = t.tone === "success" ? CheckCircle2 : t.tone === "error" ? TriangleAlert : Info;
        return (
          <div
            key={t.id}
            role="status"
            className={cn(
              "pointer-events-auto flex max-w-md items-start gap-2 rounded-2xl px-4 py-3 text-sm font-medium shadow-card animate-in slide-in-from-top-4 fade-in",
              t.tone === "error" ? "bg-red-600 text-white" : t.tone === "success" ? "bg-brand-700 text-white" : "bg-[#16210c] text-white",
            )}
          >
            <Icon className="mt-0.5 size-4 shrink-0" />
            <span>{t.text}</span>
          </div>
        );
      })}
    </div>
  );
}
