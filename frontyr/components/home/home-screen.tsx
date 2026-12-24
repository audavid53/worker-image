"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "@phosphor-icons/react";
import { Wordmark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { saveIdea } from "@/lib/idea-draft";
import { STAGE_ICON } from "@/components/studio/stage-icons";
import { PHASES, type PhaseId } from "@/lib/types";

const STAGE_TEXT: Record<PhaseId, string> = {
  story: "Your idea becomes scenes, action and dialogue you can edit.",
  world: "Characters, places and one style, in words and pictures.",
  direct: "Watch a 3D animatic and change any beat before you pay for video.",
  video: "Generate the video from the animatic, with exact titles drawn on top.",
};

export function HomeScreen() {
  const router = useRouter();
  const [idea, setIdea] = useState("");

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    saveIdea(idea.trim());
    router.push("/studio/new");
  };

  return (
    <div className="mx-auto min-h-dvh max-w-[520px] bg-background pb-10">
      <header className="flex items-center justify-between px-5 pb-2 pt-[max(env(safe-area-inset-top),16px)]">
        <Wordmark />
        <Link href="/studio" className="rounded-full bg-white px-4 py-2 text-sm font-bold text-brand-800 shadow-sm">
          My projects
        </Link>
      </header>

      <main className="px-5">
        <section className="mt-2 rounded-[28px] bg-brand-gradient p-5 shadow-card">
          <h1 className="text-[36px] font-extrabold leading-[1.02] tracking-[-0.035em] text-[#16210c]">Direct it before you generate it.</h1>
          <form onSubmit={start} className="mt-5 rounded-[22px] bg-white p-2">
            <textarea
              aria-label="Your idea"
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              rows={4}
              maxLength={4000}
              placeholder="Describe your video in a sentence or two"
              className="block w-full resize-none rounded-[16px] px-3 py-2 text-base leading-relaxed outline-none placeholder:text-muted-foreground"
            />
            <Button type="submit" variant="dark" size="lg" className="w-full rounded-[18px]">
              Start <ArrowRight weight="bold" />
            </Button>
          </form>
        </section>

        <h2 className="mt-9 text-xl font-extrabold tracking-tight">From idea to video in four stages</h2>
        <ol className="mt-2 divide-y divide-border">
          {PHASES.map((p) => {
            const Icon = STAGE_ICON[p.id];
            return (
              <li key={p.id} className="flex gap-4 py-4">
                <Icon weight="fill" className="mt-0.5 size-6 shrink-0 text-brand-600" />
                <div>
                  <h3 className="font-extrabold leading-tight">{p.label}</h3>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{STAGE_TEXT[p.id]}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </main>
    </div>
  );
}
