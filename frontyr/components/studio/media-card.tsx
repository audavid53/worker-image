"use client";
// Image ⇄ 3D card used by characters, sets and the style frame.
// Image side: attach a reference (used by the vision check), generate a new image, or regenerate
// from the current image (image-to-image).
import { useState } from "react";
import { ArrowsClockwise, Cube, Image as ImageIcon, MagicWand, Paperclip, X } from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api, uploadFile } from "@/lib/api";
import { useCredits, useCreditsStore } from "@/lib/use-credits";
import { cn } from "@/lib/utils";

export type MediaKind = "character" | "environment" | "style";

/** Which image model to use (WaveSpeed): Seedream, Nano Banana or GPT Image. All can redraw from a picture. */
export type ImageProvider = "auto" | "seedream" | "nano-banana" | "gpt-image";
type ImageModel = Exclude<ImageProvider, "auto">;
const useImageProvider = create<{ provider: ImageProvider; set: (p: ImageProvider) => void }>()(
  persist((set) => ({ provider: "auto", set: (provider) => set({ provider }) }), { name: "frontyr.imageProvider" }),
);

/** Every image model, always listed; the ones this server can't run are shown greyed with the reason. */
export function ImageProviderPicker() {
  const { images } = useCredits();
  const { provider, set } = useImageProvider();
  const options = (["seedream", "nano-banana", "gpt-image"] as const).map((id) => ({ id, ...MODEL_INFO[id], cost: imageCost(id), on: images[id] }));
  const current = resolveProvider(provider);
  return (
    <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Image model">
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={current === o.id}
          disabled={!o.on}
          onClick={() => set(o.id)}
          className={cn("rounded-[14px] p-2 text-left transition disabled:opacity-40", current === o.id ? "bg-[#16210c] text-white shadow" : "bg-black/[0.04]")}
        >
          <span className="block text-[12px] font-extrabold">{o.label}</span>
          <span className={cn("block text-[10px] leading-tight", current === o.id ? "text-white/75" : "text-muted-foreground")}>{o.note}</span>
          <span className={cn("mt-0.5 block text-[10.5px] font-bold", current === o.id ? "text-amber-200" : "text-foreground/60")}>{o.cost ? `${o.cost} credits` : "free"}</span>
        </button>
      ))}
    </div>
  );
}

const MODEL_INFO: Record<ImageModel, { label: string; note: string }> = {
  seedream: { label: "Seedream", note: "ByteDance 5.5 · cheapest" },
  "nano-banana": { label: "Nano Banana", note: "Google 2.1 · keeps likeness" },
  "gpt-image": { label: "GPT Image", note: "OpenAI 2 · best text" },
};

function imageCost(m: ImageModel): number {
  const { prices } = useCreditsStore.getState();
  return m === "seedream" ? (prices?.imageSeedream ?? 1) : m === "nano-banana" ? (prices?.imageNanoBanana ?? 1) : (prices?.imageGpt ?? 2);
}

/** The model a choice resolves to here: the chosen one if this server runs it, else Nano Banana, which keeps a person the same from picture to picture. */
function resolveProvider(p: ImageProvider): ImageModel {
  const { images } = useCreditsStore.getState();
  if (p !== "auto" && images[p]) return p;
  return images["nano-banana"] ? "nano-banana" : images.seedream ? "seedream" : images["gpt-image"] ? "gpt-image" : "seedream";
}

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

export function useImageActions({ kind, title, prompt, style, aspect, imageUrl, refUrl, onChange, view, from }: { /** One view of a World card, and the picture a new one is drawn from. */ view?: string; from?: string; kind: MediaKind; title: string; prompt: string; style: string; aspect: "square" | "portrait" | "landscape"; imageUrl?: string; refUrl?: string; onChange: (patch: { imageUrl?: string; refUrl?: string | undefined }) => void }) {
  const [busy, setBusy] = useState<"gen" | "regen" | "ref" | null>(null);
  /** "gen" / "regen" while the prompt panel is open for that mode. */
  const [open, setOpen] = useState<"gen" | "regen" | null>(null);
  const run = async (mode: "gen" | "regen", text = prompt) => {
    const source = mode === "regen" ? (imageUrl ?? refUrl) : from;
    if (mode === "regen" && !source) return toast("Attach a reference or generate an image first.");
    setBusy(mode);
    try {
      const provider = resolveProvider(useImageProvider.getState().provider);
      const r = await api<{ url: string; offline: boolean }>("/api/ai/image", { kind, title, prompt: text || title, style, aspect, sourceUrl: source, provider, view });
      onChange({ imageUrl: r.url });
      setOpen(null);
      if (r.offline) toast("Placeholder image: no image model is configured on this server yet.");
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
  return {
    busy,
    open,
    prompt,
    hasSource: !!(imageUrl ?? refUrl),
    close: () => setOpen(null),
    /** Opens the prompt and model options; the panel's button runs it. */
    generate: () => setOpen("gen"),
    regenerate: () => (imageUrl ?? refUrl ? setOpen("regen") : toast("Attach a reference or generate an image first.")),
    run,
    attach,
  };
}

/** The prompt and model options shown whenever Generate or From image is tapped. */
export function GeneratePanel({ actions, onPromptChange }: { actions: ReturnType<typeof useImageActions>; onPromptChange?: (p: string) => void }) {
  const [text, setText] = useState(actions.prompt);
  const provider = useImageProvider((s) => s.provider);
  useCredits();
  const mode = actions.open;
  if (!mode) return null;
  const cost = imageCost(resolveProvider(provider));
  return (
    <div className="space-y-2.5 rounded-[22px] border border-black/5 bg-white p-3 shadow-card">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">{mode === "regen" ? "Redraw from the current image" : "Generate an image"}</p>
        <button onClick={actions.close} aria-label="Close" className="grid size-7 place-items-center rounded-full bg-black/5">
          <X weight="bold" className="size-3.5" />
        </button>
      </div>
      <Textarea rows={4} value={text} onChange={(e) => (setText(e.target.value), onPromptChange?.(e.target.value))} placeholder="Describe the picture" />
      <ImageProviderPicker />
      <Button variant="primary" className="w-full" disabled={!!actions.busy || text.trim().length < 4} onClick={() => actions.run(mode, text.trim())}>
        <MagicWand weight="fill" className={cn(actions.busy && "animate-spin")} /> {actions.busy ? "Generating…" : `${mode === "regen" ? "Redraw" : "Generate"} · ${cost ? `${cost} credits` : "free"}`}
      </Button>
    </div>
  );
}

export function ImageActions({ actions, hasImage, onPromptChange }: { actions: ReturnType<typeof useImageActions>; hasImage: boolean; onPromptChange?: (p: string) => void }) {
  const btn = "flex flex-1 flex-col items-center gap-1 rounded-[18px] py-2.5 text-[11px] font-extrabold transition active:scale-95 disabled:opacity-40";
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <label className={cn(btn, "cursor-pointer bg-muted text-foreground/80")}>
          <Paperclip weight="fill" className={cn("size-6", actions.busy === "ref" && "animate-pulse")} />
          Attach ref
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && actions.attach(e.target.files[0])} />
        </label>
        <button className={cn(btn, actions.open === "gen" ? "bg-brand-500 text-white" : "bg-brand-100 text-brand-700")} onClick={actions.generate} disabled={!!actions.busy}>
          <MagicWand weight="fill" className={cn("size-6", actions.busy === "gen" && "animate-spin")} />
          Generate
        </button>
        <button className={cn(btn, actions.open === "regen" ? "bg-brand-500 text-white" : "bg-muted text-foreground/80")} onClick={actions.regenerate} disabled={!!actions.busy || !hasImage}>
          <ArrowsClockwise weight="fill" className={cn("size-6", actions.busy === "regen" && "animate-spin")} />
          From image
        </button>
      </div>
      <GeneratePanel key={actions.open ?? "closed"} actions={actions} onPromptChange={onPromptChange} />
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
        <span className="absolute bottom-3 left-3 rounded-full bg-[#16210c] px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">Reference</span>
      ) : null}
    </div>
  );
}

export const IMAGE_3D_TABS = [
  { value: "image" as const, label: "Image", icon: ImageIcon },
  { value: "3d" as const, label: "3D", icon: Cube },
];
