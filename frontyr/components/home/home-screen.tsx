"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Cube, FilmSlate, FilmStrip, GraduationCap, Lock, MaskHappy, Scroll, Shapes, Smiley, Sparkle, UsersThree } from "@phosphor-icons/react";
import { Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { ASPECTS, VIDEO_TYPES, type Aspect, type VideoType } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPE_STYLE: Record<VideoType, { icon: typeof FilmStrip; bg: string; fg: string }> = {
  story: { icon: MaskHappy, bg: "linear-gradient(160deg,#b4e05a,#7ab82b)", fg: "#fff" },
  skit: { icon: Smiley, bg: "linear-gradient(160deg,#ffd27a,#ff9f1c)", fg: "#fff" },
  educational: { icon: GraduationCap, bg: "linear-gradient(160deg,#a5d8ff,#3ba7f5)", fg: "#fff" },
  motion: { icon: Shapes, bg: "linear-gradient(160deg,#d3c4ff,#8b6cf6)", fg: "#fff" },
};

const STAGES = [
  { icon: Scroll, title: "Script", text: "Every action, line and delivery, colour-coded.", color: "#8b6cf6", img: "https://images.unsplash.com/photo-1455390582262-044cdead277a?w=240&q=70&auto=format&fit=crop" },
  { icon: UsersThree, title: "Style & cast", text: "Character sheets with wants, needs and a block-out body.", color: "#f25ca2", img: "https://images.unsplash.com/photo-1485846234645-a62644f84728?w=240&q=70&auto=format&fit=crop" },
  { icon: Cube, title: "Sets", text: "Concept art → 3D block-out you can drag around.", color: "#ffb020", img: "https://images.unsplash.com/photo-1478720568477-152d9b164e26?w=240&q=70&auto=format&fit=crop" },
  { icon: FilmSlate, title: "Direct", text: "Five cameras always rolling. Pick a focus, snap a shot.", color: "#3ba7f5", img: "https://images.unsplash.com/photo-1492691527719-9d1e07e534b4?w=240&q=70&auto=format&fit=crop" },
  { icon: FilmStrip, title: "Render", text: "10/15/30 s chunks with prompts that know every shot.", color: "#16b8a6", img: "https://images.unsplash.com/photo-1440404653325-ab127d49abc1?w=240&q=70&auto=format&fit=crop" },
];

function AspectGlyph({ w, h, active }: { w: number; h: number; active: boolean }) {
  const s = 22 / Math.max(w, h);
  return <span className={cn("block rounded-[4px] border-2", active ? "border-white" : "border-brand-600")} style={{ width: Math.max(8, w * s), height: Math.max(8, h * s) }} />;
}

export function HomeScreen() {
  const router = useRouter();
  const [type, setType] = useState<VideoType>("story");
  const [aspect, setAspect] = useState<Aspect>("9:16");

  const go = () => router.push(`/studio/new?type=${type}&aspect=${encodeURIComponent(aspect)}`);

  return (
    <div className="mx-auto flex min-h-dvh max-w-[520px] flex-col bg-background">
      <header className="flex items-center justify-between px-5 pb-2 pt-[max(env(safe-area-inset-top),16px)]">
        <Wordmark />
        <Link href="/studio" className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-800 shadow-sm">
          My projects
        </Link>
      </header>

      <main className="flex-1 space-y-7 px-5 pb-36">
        <section className="relative mt-2 overflow-hidden rounded-[28px] bg-brand-gradient p-6 text-white shadow-card">
          <div className="pointer-events-none absolute -right-10 -top-10 size-44 rounded-full bg-white/15" />
          <div className="pointer-events-none absolute -bottom-16 right-10 size-40 rounded-full bg-white/10" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider backdrop-blur">
            <Sparkle weight="fill" className="size-3.5" /> Pre-visualisation for AI video
          </span>
          <h1 className="mt-4 text-[34px] font-extrabold leading-[1.02] tracking-[-0.035em]">
            Visualize your prompt.
            <br />
            Direct it before
            <br />
            you hit generate.
          </h1>
          <p className="mt-3 max-w-[30ch] text-sm leading-relaxed text-white/90">
            Script, cast, block out the sets and frame every shot — Frontyr writes the video prompt, so you stop paying for trial and error.
          </p>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-bold tracking-tight">What are you making?</h2>
          <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 py-2">
            {VIDEO_TYPES.map((t) => {
              const st = TYPE_STYLE[t.id];
              const Icon = st.icon;
              const active = type === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={!t.available}
                  onClick={() => setType(t.id)}
                  aria-pressed={active}
                  className={cn(
                    "relative flex h-[148px] w-[124px] shrink-0 flex-col justify-between rounded-[22px] p-3.5 text-left transition active:scale-[0.97]",
                    active ? "ring-4 ring-brand-300 ring-offset-2 ring-offset-background" : "",
                    !t.available && "opacity-60",
                  )}
                  style={{ background: st.bg, color: st.fg }}
                >
                  <span className="grid size-10 place-items-center rounded-2xl bg-white/25 backdrop-blur">
                    <Icon weight="fill" className="size-6" />
                  </span>
                  <span>
                    <span className="block text-[15px] font-bold leading-tight">{t.label}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug opacity-90">{t.available ? t.blurb : "Coming soon"}</span>
                  </span>
                  {!t.available ? (
                    <span className="absolute right-3 top-3 grid size-6 place-items-center rounded-full bg-white/30">
                      <Lock weight="fill" className="size-3" />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-bold tracking-tight">Aspect ratio</h2>
          <div className="grid grid-cols-5 gap-2">
            {ASPECTS.map((a) => {
              const active = aspect === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAspect(a.id)}
                  aria-pressed={active}
                  className={cn(
                    "flex h-[84px] flex-col items-center justify-center gap-2 rounded-2xl border text-xs font-bold transition active:scale-95",
                    active ? "border-transparent bg-brand-500 text-white shadow-card" : "border-border bg-white text-foreground",
                  )}
                >
                  <span className="grid h-7 place-items-center">
                    <AspectGlyph w={a.w} h={a.h} active={active} />
                  </span>
                  {a.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{ASPECTS.find((a) => a.id === aspect)?.hint}</p>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-bold tracking-tight">Five stages, one direction</h2>
          <ol className="space-y-2.5">
            {STAGES.map((s, i) => (
              <li key={s.title} className="flex items-center gap-3 rounded-[22px] bg-white p-2.5 pr-4 shadow-sm">
                <span className="relative size-14 shrink-0 overflow-hidden rounded-2xl" style={{ background: `${s.color}22` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.img} alt="" className="size-full object-cover" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} />
                  <span className="absolute inset-0 grid place-items-center" style={{ background: `linear-gradient(160deg, ${s.color}55, ${s.color}cc)` }}>
                    <s.icon weight="fill" className="size-7 text-white" />
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold">{s.title}</span>
                  <span className="block text-xs text-muted-foreground">{s.text}</span>
                </span>
                <span className="font-mono text-lg font-bold" style={{ color: s.color }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[520px] bg-gradient-to-t from-background via-background to-transparent px-5 pb-[max(env(safe-area-inset-bottom),18px)] pt-6">
        <Button variant="primary" size="lg" className="w-full" onClick={go}>
          Start directing <ArrowRight weight="bold" />
        </Button>
      </div>
    </div>
  );
}
