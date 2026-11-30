"use client";
// Project settings, editable at any stage: title, idea, type, aspect ratio and length.
// Saving only changes the settings; "Save & rewrite" also regenerates the script from them.
import { useState } from "react";
import { ArrowsClockwise, FloppyDisk } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/chip";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { useProjects } from "@/lib/store";
import { schedulePush } from "@/lib/sync";
import { useMe } from "@/lib/use-me";
import { applyScript, requestScript, targetSeconds } from "@/lib/script-gen";
import { ASPECTS, VIDEO_TYPES, type Aspect, type Project, type VideoType } from "@/lib/types";

const LENGTHS = [15, 30, 60, 90, 120, 180];

type Draft = {
  title: string;
  idea: string;
  type: VideoType;
  aspect: Aspect;
  seconds: number;
};
const draftOf = (p: Project): Draft => ({
  title: p.title,
  idea: p.idea,
  type: p.type,
  aspect: p.aspect,
  seconds: targetSeconds(p),
});

export function ProjectSettings({ project, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  // The form mounts each time the sheet opens, so it always starts from the saved settings.
  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title="Project settings">
      <SettingsForm project={project} busy={busy} setBusy={setBusy} onClose={onClose} />
    </Sheet>
  );
}

function SettingsForm({ project, busy, setBusy, onClose }: { project: Project; busy: boolean; setBusy: (v: boolean) => void; onClose: () => void }) {
  const update = useProjects((s) => s.update);
  const me = useMe();
  const [draft, setDraft] = useState<Draft>(() => draftOf(project));
  const [confirm, setConfirm] = useState(false);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const lengths = LENGTHS.includes(draft.seconds) ? LENGTHS : [...LENGTHS, draft.seconds].sort((a, b) => a - b);
  const hasScript = project.script.length > 0;
  const ideaOk = draft.idea.trim().length >= 8;

  const save = (d: Project) => {
    d.title = draft.title.trim() || d.title;
    d.idea = draft.idea.trim();
    d.type = draft.type;
    d.aspect = draft.aspect;
    d.seconds = draft.seconds;
  };

  // Settings can be changed from the project list too, where the workspace isn't there to sync them.
  const commit = (fn: (d: Project) => void) => {
    update(project.id, fn);
    const saved = useProjects.getState().projects[project.id];
    if (saved && me?.features.db && me.user && !me.user.guest) schedulePush(saved);
  };

  const onSave = () => {
    if (!ideaOk) return toast("Tell us a little more about the idea.", "error");
    commit(save);
    toast("Project settings saved.", "success");
    onClose();
  };

  const onRewrite = async () => {
    if (!ideaOk) return toast("Tell us a little more about the idea.", "error");
    setBusy(true);
    try {
      const r = await requestScript({ idea: draft.idea.trim(), type: draft.type, aspect: draft.aspect }, draft.seconds);
      commit((d) => {
        save(d);
        const keepTitle = draft.title.trim() !== project.title;
        const title = d.title;
        applyScript(d, r.data);
        if (keepTitle) d.title = title; // a title the user just typed wins over the generated one
      });
      toast(r.offline ? "Offline mode: draft regenerated." : "Script rewritten with the new settings.", "success");
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not rewrite the script", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-2">
      <div>
        <Label>Title</Label>
        <Input value={draft.title} maxLength={200} onChange={(e) => set("title", e.target.value)} />
      </div>
      <div>
        <Label>Idea</Label>
        <Textarea value={draft.idea} maxLength={4000} rows={4} onChange={(e) => set("idea", e.target.value)} />
      </div>
      <div>
        <Label>Type</Label>
        <Segmented
          value={draft.type}
          onChange={(v) => set("type", v)}
          options={VIDEO_TYPES.map((t) => ({
            value: t.id,
            label: t.available ? t.label : `${t.label.split(" ")[0]} · soon`,
            disabled: !t.available,
          }))}
        />
      </div>
      <div>
        <Label>Aspect ratio</Label>
        <Segmented value={draft.aspect} onChange={(v) => set("aspect", v)} options={ASPECTS.map((a) => ({ value: a.id, label: a.label }))} />
      </div>
      <div>
        <Label>Length</Label>
        <Segmented value={String(draft.seconds)} onChange={(v) => set("seconds", Number(v))} options={lengths.map((s) => ({ value: String(s), label: `${s}s` }))} />
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        The aspect ratio applies everywhere straight away. A new idea, type or length shapes the next script you generate; use <b>Save &amp; rewrite</b> to regenerate it now.
      </p>

      <Button variant="primary" className="w-full" onClick={onSave} disabled={busy}>
        <FloppyDisk weight="fill" /> Save
      </Button>

      {confirm || !hasScript ? (
        <div className="space-y-2 rounded-2xl bg-amber/10 p-3">
          {hasScript ? (
            <p className="text-xs leading-relaxed text-[#8a5a00]">This replaces the script, characters and sets with a new draft and clears the timeline. Generated images and videos in later stages will need redoing.</p>
          ) : null}
          <Button variant="soft" className="w-full" onClick={onRewrite} disabled={busy || !ideaOk}>
            <ArrowsClockwise weight="bold" className={busy ? "animate-spin" : undefined} /> {busy ? "Rewriting the script…" : "Save & rewrite the script"}
          </Button>
        </div>
      ) : (
        <Button variant="soft" className="w-full" onClick={() => setConfirm(true)} disabled={busy}>
          <ArrowsClockwise weight="bold" /> Save &amp; rewrite the script…
        </Button>
      )}
    </div>
  );
}
