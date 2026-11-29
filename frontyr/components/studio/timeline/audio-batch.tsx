"use client";
// Generate the whole beat's audio with ElevenLabs: every line in each character's chosen voice,
// and (optionally) every sound effect, one clip at a time so progress and failures stay visible.
import { useState } from "react";
import { Sparkle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useEditor } from "@/lib/editor-store";
import { beatAt } from "@/lib/scene-state";
import { useProjects } from "@/lib/store";
import { useCredits } from "@/lib/use-credits";
import type { DialogueClip, Project, SoundClip } from "@/lib/types";
import { cn } from "@/lib/utils";
import { generateClipAudio, VoicePicker } from "./panels";

export function AudioBatch({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  const t = useEditor((s) => s.t);
  const { audio, prices } = useCredits();
  const [effects, setEffects] = useState(true);
  const [redo, setRedo] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const beat = beatAt(project, t);
  const inBeat = (c: { start: number }) => !!beat && c.start >= beat.start - 1e-6 && c.start < beat.end;
  const lines = project.timeline.clips.filter((c): c is DialogueClip => c.kind === "dialogue" && inBeat(c));
  const sfx = project.timeline.clips.filter((c): c is SoundClip => c.kind === "sfx" && inBeat(c));
  const todo = [...lines, ...(effects ? sfx : [])].filter((c) => redo || c.audio?.source !== "tts" || !c.audio.url);
  const speakers = project.characters.filter((c) => lines.some((l) => l.characterId === c.id));
  const cost = todo.reduce((n, c) => n + (c.kind === "dialogue" ? (prices?.audioVoice ?? 1) : (prices?.audioSfx ?? 2)), 0);

  const run = async () => {
    setDone(0);
    let ok = 0;
    for (const clip of todo) {
      try {
        const url = await generateClipAudio(useProjects.getState().projects[project.id] ?? project, clip);
        update(project.id, (d) => {
          const c = d.timeline.clips.find((x) => x.id === clip.id) as DialogueClip | SoundClip | undefined;
          if (c) c.audio = { source: "tts", url };
        });
        ok++;
      } catch (e) {
        toast(`${clip.kind === "dialogue" ? "A line" : "An effect"} failed: ${e instanceof Error ? e.message : "error"}`, "error");
        if (e instanceof Error && /ELEVENLABS|credits|limit/i.test(e.message)) break;
      }
      setDone((n) => (n ?? 0) + 1);
    }
    setDone(null);
    toast(`${ok} of ${todo.length} clips generated.`, ok ? "success" : "error");
  };

  return (
    <div className="space-y-3">
      {speakers.map((c) => (
        <div key={c.id} className="space-y-1">
          <p className="text-[12px] font-extrabold" style={{ color: c.color }}>
            {c.name} · {lines.filter((l) => l.characterId === c.id).length} line(s)
          </p>
          <VoicePicker value={c.elevenVoice} color={c.color} onChange={(id) => update(project.id, (d) => void (d.characters.find((x) => x.id === c.id)!.elevenVoice = id))} />
        </div>
      ))}
      {!speakers.length ? <p className="text-[12px] text-muted-foreground">No lines in this beat yet.</p> : null}
      <label className="flex items-center gap-2 text-[12.5px] font-bold">
        <input type="checkbox" checked={effects} onChange={(e) => setEffects(e.target.checked)} className="size-4 accent-[var(--brand-500)]" /> Sound effects too ({sfx.length})
      </label>
      <label className="flex items-center gap-2 text-[12.5px] font-bold">
        <input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} className="size-4 accent-[var(--brand-500)]" /> Redo clips that already have generated audio
      </label>
      <Button variant="primary" className="w-full" disabled={!audio || !todo.length || done !== null} onClick={run}>
        <Sparkle weight="fill" className={cn(done !== null && "animate-spin")} />
        {done !== null ? `Generating ${done + 1} of ${todo.length}…` : `Generate ${todo.length} clip${todo.length === 1 ? "" : "s"} · ${cost} credits`}
      </Button>
      {!audio ? <p className="text-[11px] text-muted-foreground">Needs ELEVENLABS_API_KEY on the server.</p> : null}
    </div>
  );
}
