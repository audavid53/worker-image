"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/chip";
import { Label, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useProjects } from "@/lib/store";
import { ASPECTS, VIDEO_TYPES, type Aspect, type Project, type VideoType } from "@/lib/types";
import { uid } from "@/lib/utils";

const IDEAS = [
  "A grandma secretly trains pigeons to deliver her famous cookies across the city.",
  "Two rival food-truck owners get stuck in the same tiny parking spot during a storm.",
  "A shy robot janitor finds a lost puppy in a museum after closing time.",
  "An office intern accidentally becomes the CEO for one day.",
];

type ScriptResponse = { offline: boolean; data: Pick<Project, "title" | "story" | "outline" | "script" | "characters" | "environments"> & { style?: Project["style"] } };

export function NewProject() {
  const params = useSearchParams();
  const router = useRouter();
  const put = useProjects((s) => s.put);
  const [type, setType] = useState<VideoType>((params.get("type") as VideoType) === "skit" ? "skit" : "story");
  const [aspect, setAspect] = useState<Aspect>((ASPECTS.find((a) => a.id === params.get("aspect"))?.id ?? "9:16") as Aspect);
  const [seconds, setSeconds] = useState(30);
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (idea.trim().length < 8) return toast("Tell us a little more about your idea.", "error");
    setBusy(true);
    try {
      const r = await api<ScriptResponse>("/api/ai/script", { idea, type, aspect, seconds });
      const now = new Date().toISOString();
      const project: Project = {
        id: uid("p"),
        version: 1,
        title: r.data.title,
        type,
        aspect,
        idea,
        seconds,
        createdAt: now,
        updatedAt: now,
        phase: "script",
        approved: {},
        story: r.data.story,
        outline: r.data.outline,
        script: r.data.script,
        style: r.data.style ?? { name: "", look: "", palette: [], lighting: "", lens: "", references: "", prompt: "" },
        characters: r.data.characters,
        environments: r.data.environments,
        timeline: { duration: 0, beats: [], tracks: [], clips: [] },
        render: { chunk: 10, model: "generic", segments: [] },
      };
      put(project);
      if (r.offline) toast("Offline draft created — add an OpenAI key for real scripts.");
      router.push(`/studio/${project.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not write the script", "error");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto min-h-dvh max-w-[520px] px-5 pb-36 pt-[max(env(safe-area-inset-top),16px)]">
      <header className="flex items-center gap-2">
        <Button size="icon" variant="ghost" onClick={() => router.back()} aria-label="Back">
          <ArrowLeft />
        </Button>
        <span className="text-sm font-bold text-muted-foreground">New project</span>
      </header>

      <h1 className="mt-3 text-[28px] font-extrabold leading-tight tracking-tight">What&apos;s the idea?</h1>
      <p className="text-sm text-muted-foreground">A sentence or a page — we&apos;ll break it into a visual script you can direct.</p>

      <div className="mt-5 space-y-5">
        <div>
          <Textarea value={idea} onChange={(e) => setIdea(e.target.value)} maxLength={4000} rows={6} placeholder="e.g. A manager tries to get two distracted scientists back to work in a lab that doubles as their playground…" className="text-[15px]" autoFocus />
          <div className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5">
            {IDEAS.map((i) => (
              <Chip key={i} onClick={() => setIdea(i)} className="max-w-[240px] truncate">
                <Sparkles /> <span className="truncate">{i}</span>
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <Label>Type</Label>
          <Segmented value={type} onChange={setType} options={VIDEO_TYPES.map((t) => ({ value: t.id, label: t.available ? t.label : `${t.label.split(" ")[0]} · soon`, disabled: !t.available }))} />
        </div>
        <div>
          <Label>Aspect ratio</Label>
          <Segmented value={aspect} onChange={setAspect} options={ASPECTS.map((a) => ({ value: a.id, label: a.label }))} />
        </div>
        <div>
          <Label>Length</Label>
          <Segmented value={String(seconds)} onChange={(v) => setSeconds(Number(v))} options={["15", "30", "60", "90"].map((s) => ({ value: s, label: `${s}s` }))} />
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[520px] bg-gradient-to-t from-background via-background to-transparent px-5 pb-[max(env(safe-area-inset-bottom),18px)] pt-6">
        <Button variant="primary" size="lg" className="w-full" onClick={create} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Wand2 />}
          {busy ? "Writing your visual script…" : "Write the script"}
        </Button>
      </div>
    </div>
  );
}
