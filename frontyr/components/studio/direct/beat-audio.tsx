"use client";
// Voices and effects for one directed beat. A generated line's real length sets the timing: the lines
// after it move, and the beat grows if it has to.
import { useState } from "react";
import { CircleNotch, Sparkle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { r2 } from "@/lib/directed";
import { remeasure } from "@/lib/scene/build";
import { stretch } from "@/lib/scene/ops";
import { useProjects } from "@/lib/store";
import { useCredits } from "@/lib/use-credits";
import type { DialogueClip, DirectedBeat, Project, SoundClip } from "@/lib/types";
import { generateClipAudio, VoicePicker } from "../timeline/panels";

const lengthOf = (url: string) =>
  new Promise<number | undefined>((ok) => {
    const a = new Audio();
    const done = (v?: number) => (clearTimeout(timer), ok(v));
    const timer = setTimeout(() => done(), 8000);
    a.preload = "metadata";
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : undefined);
    a.onerror = () => done();
    a.src = url;
  });

/** A line now lasts as long as its recording: later lines keep their gap, and the beat makes room. */
export function fitLine(b: DirectedBeat, lineId: string, seconds: number) {
  const l = b.lines.find((x) => x.id === lineId);
  if (!l) return;
  const by = seconds - l.seconds;
  const end = l.at + l.seconds;
  for (const o of b.lines) if (o !== l && o.at >= end - 0.05) o.at = r2(o.at + by);
  l.seconds = r2(seconds);
  stretch(b, Math.min(15, Math.max(b.seconds, ...b.lines.map((x) => x.at + x.seconds + 0.15))));
}

export function BeatAudio({ project, beat }: { project: Project; beat: DirectedBeat }) {
  const update = useProjects((s) => s.update);
  const { audio, prices } = useCredits();
  const [busy, setBusy] = useState("");
  const locked = beat.status === "approved";
  const lines = beat.lines.filter((l) => !l.audio?.url);
  const fx = beat.sound.trim() && !/^(none|silence)$/i.test(beat.sound.trim()) && !beat.soundAudio?.url;
  const voice = prices?.audioVoice ?? 1;
  const speakers = project.characters.filter((c) => beat.lines.some((l) => l.who === c.id));
  const clip = (id: string) => project.timeline.clips.find((c): c is DialogueClip | SoundClip => c.id === id);

  const patch = (fn: (b: DirectedBeat) => void) =>
    update(project.id, (d) => {
      const b = d.directed?.find((x) => x.id === beat.id);
      if (b && b.status !== "approved") fn(b);
    });
  const run = async (what: "lines" | "sound") => {
    setBusy(what);
    try {
      if (what === "sound") {
        const c = clip(`fx-${beat.id}`);
        if (c) {
          const url = await generateClipAudio(project, c);
          patch((b) => void (b.soundAudio = { source: "tts", url }));
        }
      } else
        for (const l of lines) {
          const c = clip(`ln-${l.id}`);
          if (!c) continue;
          const url = await generateClipAudio(project, c);
          const s = await lengthOf(url);
          patch((b) => {
            const x = b.lines.find((y) => y.id === l.id);
            if (x) x.audio = { source: "tts", url };
            if (s) fitLine(b, l.id, s);
          });
        }
      await remeasure(project.id, beat.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Audio failed", "error");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-2 px-3 pb-2">
      {speakers.map((c) => (
        <div key={c.id}>
          <p className="mb-1 text-xs font-bold" style={{ color: c.color }}>
            {c.name}&apos;s voice
          </p>
          <VoicePicker value={c.elevenVoice} color={c.color} onChange={(id) => update(project.id, (d) => void (d.characters.find((x) => x.id === c.id)!.elevenVoice = id))} />
        </div>
      ))}
      <div className="flex gap-2">
        {lines.length ? (
          <Button size="sm" variant="soft" className="h-10 flex-1" disabled={!audio || locked || !!busy} onClick={() => run("lines")}>
            {busy === "lines" ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} Voice {lines.length} line{lines.length > 1 ? "s" : ""}, {lines.length * voice} credit{lines.length * voice === 1 ? "" : "s"}
          </Button>
        ) : null}
        {fx ? (
          <Button size="sm" variant="soft" className="h-10 flex-1" disabled={!audio || locked || !!busy} onClick={() => run("sound")}>
            {busy === "sound" ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} Effects, {prices?.audioSfx ?? 2} credit{(prices?.audioSfx ?? 2) === 1 ? "" : "s"}
          </Button>
        ) : null}
      </div>
      {!audio && (lines.length || fx) ? <p className="text-xs text-muted-foreground">Generated audio needs ELEVENLABS_API_KEY in the app&apos;s settings. Until then, lines play in this browser&apos;s voice.</p> : null}
    </div>
  );
}
