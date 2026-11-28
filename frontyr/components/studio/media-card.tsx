"use client";
// Image ⇄ 3D card used by characters, sets and the style frame.
// Image side: attach a reference (used by the vision check), generate a new image, or regenerate
// from the current image (image-to-image).
import { useState } from "react";
import { ArrowsClockwise, Cube, Image as ImageIcon, MagicWand, Paperclip, X } from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";
import { api, uploadFile } from "@/lib/api";
import { cn } from "@/lib/utils";

export type MediaKind = "character" | "environment" | "style";

export function PillTabs<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon: typeof Cube }[]; className?: string }) {
  return (
    <div className={cn("inline-flex rounded-full bg-[#16210c]/85 p-1 text-white shadow-lg backdrop-blur", className)} role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-extrabold transition", value === o.value ? "bg-white text-[#16210c]" : "text-white/80")}>
          <o.icon weight="fill" className="size-4" /> {o.label}
        </button>
      ))}
    </div>
  );
}

export function useImageActions({ kind, title, prompt, style, aspect, imageUrl, refUrl, onChange }: { kind: MediaKind; title: string; prompt: string; style: string; aspect: "square" | "portrait" | "landscape"; imageUrl?: string; refUrl?: string; onChange: (patch: { imageUrl?: string; refUrl?: string | undefined }) => void }) {
  const [busy, setBusy] = useState<"gen" | "regen" | "ref" | null>(null);
  const run = async (mode: "gen" | "regen") => {
    const source = mode === "regen" ? (imageUrl ?? refUrl) : undefined;
    if (mode === "regen" && !source) return toast("Attach a reference or generate an image first.");
    setBusy(mode);
    try {
      const r = await api<{ url: string; offline: boolean }>("/api/ai/image", { kind, title, prompt: prompt || title, style, aspect, sourceUrl: source });
      onChange({ imageUrl: r.url });
      if (r.offline) toast("Placeholder image (offline). Add an OpenAI key for real images.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Image failed", "error");
    } finally {
      setBusy(null);
    }
  };
  const attach = async (file: File) => {
    setBusy("ref");
    try {
      const { url } = await uploadFile(file, "image");
      onChange({ refUrl: url });
      toast("Reference attached — used for vision checks and “from image”.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "error");
    } finally {
      setBusy(null);
    }
  };
  return { busy, generate: () => run("gen"), regenerate: () => run("regen"), attach };
}

export function ImageActions({ actions, hasImage }: { actions: ReturnType<typeof useImageActions>; hasImage: boolean }) {
  const btn = "flex flex-1 flex-col items-center gap-1 rounded-[18px] py-2.5 text-[11px] font-extrabold transition active:scale-95 disabled:opacity-40";
  return (
    <div className="flex gap-2">
      <label className={cn(btn, "cursor-pointer bg-sky/12 text-sky")}>
        <Paperclip weight="fill" className={cn("size-6", actions.busy === "ref" && "animate-pulse")} />
        Attach ref
        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && actions.attach(e.target.files[0])} />
      </label>
      <button className={cn(btn, "bg-brand-100 text-brand-700")} onClick={actions.generate} disabled={!!actions.busy}>
        <MagicWand weight="fill" className={cn("size-6", actions.busy === "gen" && "animate-spin")} />
        Generate
      </button>
      <button className={cn(btn, "bg-violet/12 text-violet")} onClick={actions.regenerate} disabled={!!actions.busy || !hasImage}>
        <ArrowsClockwise weight="fill" className={cn("size-6", actions.busy === "regen" && "animate-spin")} />
        From image
      </button>
    </div>
  );
}

/** Image view with the reference shown as a removable thumbnail. */
export function ImageView({ imageUrl, refUrl, empty, onClearRef, className }: { imageUrl?: string; refUrl?: string; empty: React.ReactNode; onClearRef?: () => void; className?: string }) {
  const main = imageUrl ?? refUrl;
  return (
    <div className={cn("relative size-full overflow-hidden bg-brand-50", className)}>
      {main ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={main} alt="" className="size-full object-cover" />
      ) : (
        <div className="grid size-full place-items-center p-6 text-center text-sm text-muted-foreground">{empty}</div>
      )}
      {refUrl && imageUrl ? (
        <div className="absolute bottom-3 left-3 h-16 w-16 overflow-hidden rounded-2xl border-[3px] border-white shadow-lg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={refUrl} alt="Reference" className="size-full object-cover" />
          <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[8px] font-extrabold uppercase tracking-wider text-white">Ref</span>
          {onClearRef ? (
            <button onClick={onClearRef} aria-label="Remove reference" className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-black/60 text-white">
              <X weight="bold" className="size-2.5" />
            </button>
          ) : null}
        </div>
      ) : refUrl ? (
        <span className="absolute bottom-3 left-3 rounded-full bg-sky px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">Reference</span>
      ) : null}
    </div>
  );
}

export const IMAGE_3D_TABS = [
  { value: "image" as const, label: "Image", icon: ImageIcon },
  { value: "3d" as const, label: "3D", icon: Cube },
];
