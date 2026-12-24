"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useProjects } from "@/lib/store";
import { clearIdea, readIdea } from "@/lib/idea-draft";
import { ASPECTS, VIDEO_TYPES, type Aspect, type Project, type VideoType } from "@/lib/types";
import { uid } from "@/lib/utils";

const IDEAS = [
  "A grandma secretly trains pigeons to deliver her famous cookies across the city.",
  "Two rival food-truck owners get stuck in the same tiny parking spot during a storm.",
  "A shy robot janitor finds a lost puppy in a museum after closing time.",
  "An office intern accidentally becomes the CEO for one day.",
];

type ScriptResponse = { offline: boolean; data: Pick<Project, "title" | "story" | "outline" | "script" | "characters" | "environments"> & { style?: Project["style"] } };

const noStore = () => () => {};
const TYPES = VIDEO_TYPES.filter((t) => t.available);

export function NewProject() {
  const params = useSearchParams();
  const router = useRouter();
  const put = useProjects((s) => s.put);
  const [type, setType] = useState<VideoType>(TYPES.find((t) => t.id === params.get("type"))?.id ?? "story");
  const [aspect, setAspect] = useState<Aspect>((ASPECTS.find((a) => a.id === params.get("aspect"))?.id ?? "9:16") as Aspect);
  const [seconds, setSeconds] = useState(30);
  const [goal, setGoal] = useState("");
  const lesson = type === "educational";
  // The idea typed on the home page, until it is edited here.
  const carried = useSyncExternalStore(noStore, readIdea, () => "");
  const [typed, setIdea] = useState<string | null>(null);
  const idea = typed ?? carried;
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (idea.trim().length < 8) return toast("Tell us a little more about your idea.", "error");
    setBusy(true);
    try {
      const r = await api<ScriptResponse>("/api/ai/script", { idea, type, aspect, seconds, goal: lesson && goal.trim() ? goal.trim() : undefined });
      const now = new Date().toISOString();
      const project: Project = {
        id: uid("p"),
        version: 2,
        title: r.data.title,
        type,
        aspect,
        idea,
        createdAt: now,
        updatedAt: now,
        phase: "story",
        approved: {},
        story: r.data.story,
        outline: r.data.outline,
        script: r.data.script,
        style: r.data.style ?? { name: "", look: "", palette: [], lighting: "", lens: "", references: "", prompt: "" },
        characters: r.data.characters,
        environments: r.data.environments,
        timeline: { duration: 0, beats: [], tracks: [], clips: [] },
        render: { chunk: 10, model: "generic", segments: [] },
        overlays: [],
        engine: "scenes",
        goal: lesson && goal.trim() ? goal.trim() : undefined,
        directed: [],
      };
      put(project);
      clearIdea();
      if (r.offline) toast("Offline draft created — add an OpenAI key for real scripts.");
      router.push(`/studio/${project.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not write the script", "error");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto min-h-dvh max-w-[520px] px-5 pb-36 pt-[max(env(safe-area-inset-top),16px)]">
      <Button size="icon" variant="ghost" onClick={() => router.back()} aria-label="Back" className="-ml-2">
        <ArrowLeft />
      </Button>

      <h1 className="mt-2 text-[30px] font-extrabold leading-tight tracking-tight">What&apos;s the idea?</h1>
      <Textarea
        aria-label="Your idea"
        value={idea}
        onChange={(e) => setIdea(e.target.value)}
        maxLength={4000}
        rows={6}
        placeholder="A sentence or two is enough. For example: a courier leaps between rooftops and is pulled through a portal."
        className="mt-4 rounded-[22px] text-base"
        autoFocus
      />
      {idea.trim() ? null : (
        <div className="mt-3">
          <p className="text-sm font-semibold text-muted-foreground">Or start from one of these</p>
          <ul className="mt-1 divide-y divide-border">
            {IDEAS.map((i) => (
              <li key={i}>
                <button onClick={() => setIdea(i)} className="w-full py-3 text-left text-sm font-medium leading-snug active:text-brand-700">
                  {i}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6 space-y-3">
        <Row label="Type">
          <Segmented value={type} onChange={setType} options={TYPES.map((t) => ({ value: t.id as VideoType, label: t.label }))} />
        </Row>
        {lesson ? (
          <label className="block">
            <span className="text-sm font-bold">Learning goal</span>
            <Input value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={500} placeholder="Explain how blood moves through the heart" className="mt-1" />
            <span className="mt-1 block text-xs text-muted-foreground">What the viewer can do afterwards. The film asks a question, explains, works an example, shows a common mistake and recaps.</span>
          </label>
        ) : null}
        <Row label="Shape">
          <Segmented value={aspect} onChange={setAspect} options={ASPECTS.map((a) => ({ value: a.id, label: a.label }))} />
        </Row>
        <Row label="Length">
          <Segmented value={String(seconds)} onChange={(v) => setSeconds(Number(v))} options={["15", "30", "60", "90"].map((s) => ({ value: s, label: `${s}s` }))} />
        </Row>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[520px] bg-gradient-to-t from-background via-background to-transparent px-5 pb-[max(env(safe-area-inset-bottom),18px)] pt-6">
        <Button variant="primary" size="lg" className="w-full" onClick={create} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Wand2 />}
          {busy ? "Writing the script…" : "Write the script"}
        </Button>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3" role="group" aria-label={label}>
      <span className="w-14 shrink-0 text-sm font-bold">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
