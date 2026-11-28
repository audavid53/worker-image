"use client";

import { useRef, useState } from "react";
import { Box, Check, Copy, Cone, Cylinder, Eye, ImagePlus, Loader2, MapPin, Move3d, Plus, Send, Sparkles, Trash2, Upload, Users, Wand2, Circle, Pill, Square, Donut, ArrowDownToLine, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Chip } from "@/components/ui/chip";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { EnvironmentEditor, type EditorHandle, type ViewPreset } from "@/components/three/environment-editor";
import { api, uploadFile } from "@/lib/api";
import { useProjects } from "@/lib/store";
import { PRIMITIVES, type Environment, type Primitive, type Project, type SceneObject } from "@/lib/types";
import { cn, uid } from "@/lib/utils";

const SHAPE_ICON: Record<Primitive, typeof Box> = { box: Box, cylinder: Cylinder, sphere: Circle, cone: Cone, capsule: Pill, plane: Square, torus: Donut };
const SWATCHES = ["#ffffff", "#e2e8f0", "#94a3b8", "#111827", "#ef4444", "#ff7a59", "#ffb020", "#facc15", "#7ab82b", "#22c55e", "#16b8a6", "#2cc4c0", "#3ba7f5", "#8b6cf6", "#f25ca2", "#b7794b"];

function sceneContext(p: Project, envId: string) {
  return p.script
    .flatMap((b) => b.scenes.filter((s) => s.environmentId === envId).flatMap((s) => s.blocks.filter((x) => x.kind === "action").map((x) => `- ${x.text}`)))
    .join("\n")
    .slice(0, 18000);
}

export function EnvironmentPhase({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  const editor = useRef<EditorHandle>(null);
  const [envId, setEnvId] = useState(project.environments[0]?.id ?? "");
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<ViewPreset>("persp");
  const [showCast, setShowCast] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState<"gen" | "refine" | "img" | "vision" | null>(null);
  const [sheet, setSheet] = useState<"add" | "concept" | "objects" | null>(null);
  const [vision, setVision] = useState<{ score: number | null; notes: string; objects: SceneObject[] } | null>(null);

  const env = project.environments.find((e) => e.id === envId) ?? project.environments[0];
  if (!env) return <p className="p-6 text-center text-sm text-muted-foreground">No environments in this script.</p>;
  const obj = env.objects.find((o) => o.id === selected);

  const setEnv = (fn: (e: Environment) => void) => update(project.id, (d) => fn(d.environments.find((e) => e.id === env.id)!));
  const setObj = (id: string, fn: (o: SceneObject) => void) => setEnv((e) => fn(e.objects.find((o) => o.id === id)!));

  const runLayout = async (instruction?: string) => {
    setBusy(instruction ? "refine" : "gen");
    try {
      const r = await api<{ offline: boolean; data: Environment }>("/api/ai/environment", { environment: env, style: project.style.prompt, context: sceneContext(project, env.id), instruction });
      setEnv((e) => Object.assign(e, { ...r.data, id: e.id, name: e.name, imageUrl: e.imageUrl, approved: false }));
      if (instruction) setPrompt("");
      toast(r.offline ? (instruction ? "Applied with the offline editor." : "Block-out drafted (offline).") : instruction ? "Set updated." : "Block-out generated.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Layout failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const genImage = async () => {
    setBusy("img");
    try {
      const r = await api<{ url: string; offline: boolean }>("/api/ai/image", { kind: "environment", title: env.name, prompt: env.prompt || env.description, style: project.style.prompt, aspect: project.aspect === "9:16" || project.aspect === "4:5" ? "portrait" : "landscape" });
      setEnv((e) => void (e.imageUrl = r.url));
      if (r.offline) toast("Placeholder concept (offline).");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Image failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const runVision = async () => {
    if (!env.imageUrl) {
      setSheet("concept");
      return toast("Add a concept image first — the vision check compares against it.");
    }
    setBusy("vision");
    try {
      editor.current?.setView("front");
      await new Promise((r) => setTimeout(r, 350));
      const snapshot = editor.current?.snapshot() ?? "";
      const r = await api<{ offline: boolean; data: { score: number | null; notes: string; objects: SceneObject[] } }>("/api/ai/vision", { environment: env, reference: env.imageUrl, snapshot });
      setVision(r.data);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Vision check failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const addShape = (shape: Primitive) => {
    const id = uid("o");
    const size: SceneObject["scale"] = shape === "plane" ? [1.5, 1.5, 1] : shape === "cylinder" ? [0.6, 1, 0.6] : [0.8, 0.8, 0.8];
    setEnv((e) => e.objects.push({ id, name: shape[0].toUpperCase() + shape.slice(1), shape, position: [0, shape === "plane" ? 0.75 : size[1] / 2, 0], rotation: [0, 0, 0], scale: size, color: SWATCHES[(e.objects.length * 5) % SWATCHES.length] }));
    setSelected(id);
    setSheet(null);
  };

  const uploadConcept = async (file: File) => {
    try {
      const { url } = await uploadFile(file, "image");
      setEnv((e) => void (e.imageUrl = url));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "error");
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Set picker */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-2">
        {project.environments.map((e) => (
          <Chip key={e.id} active={e.id === env.id} color="#ffb020" onClick={() => (setEnvId(e.id), setSelected(null))}>
            <MapPin /> {e.name}
            {e.approved ? <Check className="!size-3" /> : e.objects.length ? <span className="size-1.5 rounded-full bg-current opacity-60" /> : null}
          </Chip>
        ))}
      </div>

      {/* Viewport */}
      <div className="relative mx-3 min-h-[300px] flex-1 overflow-hidden rounded-[26px] bg-brand-50 shadow-card">
        <EnvironmentEditor
          ref={editor}
          env={env}
          characters={project.characters}
          selectedId={selected}
          onSelect={setSelected}
          onCommit={(id, patch) => setObj(id, (o) => Object.assign(o, patch))}
          view={view}
          onViewChange={setView}
          showCast={showCast}
        />
        <div className="no-scrollbar absolute inset-x-2 top-2 flex gap-1 overflow-x-auto">
          {(["persp", "front", "top", "side"] as const).map((v) => (
            <Chip key={v} active={view === v} onClick={() => setView(v)} className="h-7 bg-white/90 capitalize backdrop-blur">
              {v === "persp" ? "3D" : v}
            </Chip>
          ))}
          <Chip active={showCast} color="#8b6cf6" onClick={() => setShowCast(!showCast)} className="h-7 bg-white/90 backdrop-blur">
            <Users /> Scale
          </Chip>
        </div>
        {env.imageUrl ? (
          <button onClick={() => setSheet("concept")} className="absolute left-2 top-11 h-16 w-24 overflow-hidden rounded-xl border-2 border-white shadow-md" aria-label="Concept image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={env.imageUrl} alt="" className="size-full object-cover" />
          </button>
        ) : null}
        {env.objects.length === 0 ? (
          <div className="absolute inset-0 grid place-items-center bg-white/60 p-6 text-center backdrop-blur-sm">
            <div>
              <p className="text-lg font-extrabold">{env.name}</p>
              <p className="mx-auto mt-1 max-w-[30ch] text-sm text-muted-foreground">{env.description}</p>
              <Button variant="primary" className="mt-4" onClick={() => runLayout()} disabled={!!busy}>
                {busy === "gen" ? <Loader2 className="animate-spin" /> : <Wand2 />} Generate block-out
              </Button>
            </div>
          </div>
        ) : null}
        {obj ? (
          <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5 rounded-2xl bg-white/95 p-1.5 shadow-lg backdrop-blur animate-in slide-in-from-bottom-2">
            <Move3d className="ml-1 size-4 shrink-0 text-brand-600" />
            <input value={obj.name} onChange={(e) => setObj(obj.id, (o) => void (o.name = e.target.value))} className="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none" aria-label="Object name" />
            <label className="size-7 shrink-0 overflow-hidden rounded-lg ring-1 ring-border" style={{ background: obj.color }}>
              <input type="color" value={obj.color} onChange={(e) => setObj(obj.id, (o) => void (o.color = e.target.value))} className="size-full opacity-0" aria-label="Colour" />
            </label>
            <Button size="iconSm" variant="ghost" aria-label="Drop to floor" onClick={() => setObj(obj.id, (o) => void (o.position[1] = o.shape === "plane" ? o.position[1] : o.scale[1] / 2))}>
              <ArrowDownToLine />
            </Button>
            <Button size="iconSm" variant={obj.animated ? "soft" : "ghost"} aria-label="Animated prop" title="Animated prop (gets a timeline lane)" onClick={() => setObj(obj.id, (o) => void (o.animated = !o.animated))}>
              <Sparkles />
            </Button>
            <Button
              size="iconSm"
              variant="ghost"
              aria-label="Duplicate"
              onClick={() => {
                const id = uid("o");
                setEnv((e) => e.objects.push({ ...structuredClone(obj), id, name: `${obj.name} copy`, position: [obj.position[0] + 0.6, obj.position[1], obj.position[2]] }));
                setSelected(id);
              }}
            >
              <Copy />
            </Button>
            <Button size="iconSm" variant="danger" aria-label="Delete" onClick={() => (setEnv((e) => void (e.objects = e.objects.filter((o) => o.id !== obj.id))), setSelected(null))}>
              <Trash2 />
            </Button>
          </div>
        ) : null}
      </div>

      {/* Tools */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pt-2.5">
        <Chip onClick={() => setSheet("add")}>
          <Plus /> Shape
        </Chip>
        <Chip onClick={() => setSheet("concept")}>
          <ImagePlus /> Concept
        </Chip>
        <Chip onClick={runVision} disabled={!!busy}>
          {busy === "vision" ? <Loader2 className="animate-spin" /> : <ScanSearch />} Vision check
        </Chip>
        <Chip onClick={() => setSheet("objects")}>
          <Eye /> Objects · {env.objects.length}
        </Chip>
        <Chip
          active={!!env.approved}
          color="#7ab82b"
          onClick={() => {
            setEnv((e) => void (e.approved = !e.approved));
            if (!env.approved) toast(`${env.name} approved`, "success");
          }}
        >
          <Check /> {env.approved ? "Approved" : "Approve set"}
        </Chip>
      </div>
      <form
        className="flex items-center gap-2 px-3 pb-2 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (prompt.trim()) runLayout(prompt.trim());
        }}
      >
        <Input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder={`Refine: "add a red sofa against the back wall"`} className="h-11 rounded-full" maxLength={1000} />
        <Button type="submit" size="icon" variant="primary" className="shrink-0 rounded-full" disabled={!!busy || !prompt.trim()} aria-label="Apply">
          {busy === "refine" ? <Loader2 className="animate-spin" /> : <Send />}
        </Button>
      </form>

      <Sheet open={sheet === "add"} onClose={() => setSheet(null)} title="Add a shape">
        <div className="grid grid-cols-4 gap-2 pb-3">
          {PRIMITIVES.map((s) => {
            const Icon = SHAPE_ICON[s];
            return (
              <button key={s} onClick={() => addShape(s)} className="flex flex-col items-center gap-1.5 rounded-2xl bg-muted py-3 text-xs font-semibold capitalize transition active:scale-95">
                <Icon className="size-6 text-brand-600" />
                {s}
              </button>
            );
          })}
        </div>
      </Sheet>

      <Sheet open={sheet === "concept"} onClose={() => setSheet(null)} title={`${env.name} · concept`}>
        <div className="space-y-3 pb-3">
          {env.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={env.imageUrl} alt={`${env.name} concept`} className="w-full rounded-2xl" />
          ) : (
            <p className="rounded-2xl border-2 border-dashed border-border p-5 text-center text-sm text-muted-foreground">Generate or upload a concept frame. The vision check compares your block-out against it.</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="primary" onClick={genImage} disabled={!!busy}>
              {busy === "img" ? <Loader2 className="animate-spin" /> : <Sparkles />} Generate
            </Button>
            <label className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border bg-white text-sm font-semibold">
              <Upload className="size-4" /> Upload
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && uploadConcept(e.target.files[0])} />
            </label>
          </div>
          <div>
            <Label>Description</Label>
            <Textarea rows={3} value={env.description} onChange={(e) => setEnv((x) => void (x.description = e.target.value))} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Mood</Label>
              <Input value={env.mood} onChange={(e) => setEnv((x) => void (x.mood = e.target.value))} />
            </div>
            <div>
              <Label>Lighting</Label>
              <Input value={env.lighting} onChange={(e) => setEnv((x) => void (x.lighting = e.target.value))} />
            </div>
          </div>
          <div>
            <Label>Image prompt</Label>
            <Textarea rows={3} value={env.prompt} onChange={(e) => setEnv((x) => void (x.prompt = e.target.value))} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-xs font-semibold">
              Floor <input type="color" value={env.floorColor} onChange={(e) => setEnv((x) => void (x.floorColor = e.target.value))} className="mt-1 block h-9 w-full rounded-xl" />
            </label>
            <label className="text-xs font-semibold">
              Sky <input type="color" value={env.skyColor} onChange={(e) => setEnv((x) => void (x.skyColor = e.target.value))} className="mt-1 block h-9 w-full rounded-xl" />
            </label>
            <label className="text-xs font-semibold">
              Size (m)
              <span className="mt-1 flex gap-1">
                <input type="number" min={3} max={60} value={env.size[0]} onChange={(e) => setEnv((x) => void (x.size[0] = Number(e.target.value)))} className="h-9 w-full rounded-xl border border-border px-2" />
                <input type="number" min={3} max={60} value={env.size[1]} onChange={(e) => setEnv((x) => void (x.size[1] = Number(e.target.value)))} className="h-9 w-full rounded-xl border border-border px-2" />
              </span>
            </label>
          </div>
          {env.objects.length ? (
            <Button variant="soft" className="w-full" onClick={() => runLayout()} disabled={!!busy}>
              <Wand2 /> Regenerate block-out
            </Button>
          ) : null}
        </div>
      </Sheet>

      <Sheet open={sheet === "objects"} onClose={() => setSheet(null)} title="Objects">
        <ul className="space-y-1.5 pb-3">
          {env.objects.map((o) => {
            const Icon = SHAPE_ICON[o.shape];
            return (
              <li key={o.id}>
                <button onClick={() => (setSelected(o.id), setSheet(null))} className={cn("flex w-full items-center gap-3 rounded-2xl p-2 text-left", selected === o.id ? "bg-brand-50" : "hover:bg-muted")}>
                  <span className="grid size-9 place-items-center rounded-xl" style={{ background: `${o.color}33` }}>
                    <Icon className="size-4" style={{ color: o.color === "#ffffff" ? "#64748b" : o.color }} />
                  </span>
                  <span className="flex-1 text-sm font-semibold">{o.name}</span>
                  {o.animated ? <Badge color="#ffb020">animated</Badge> : null}
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {o.position[0].toFixed(1)}, {o.position[2].toFixed(1)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>

      <Sheet open={!!vision} onClose={() => setVision(null)} title="Vision check">
        {vision ? (
          <div className="space-y-3 pb-3">
            {vision.score !== null ? (
              <div className="flex items-center gap-3">
                <span className="grid size-16 place-items-center rounded-2xl bg-brand-gradient text-2xl font-extrabold text-white">{vision.score}</span>
                <p className="text-sm text-muted-foreground">Match score out of 10 between your block-out and the concept frame.</p>
              </div>
            ) : null}
            <p className="whitespace-pre-line rounded-2xl bg-muted p-3 text-sm leading-relaxed">{vision.notes}</p>
            {vision.score !== null ? (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => setVision(null)}>
                  Keep mine
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    setEnv((e) => void (e.objects = vision.objects));
                    setVision(null);
                    toast("Corrections applied", "success");
                  }}
                >
                  <Check /> Apply fixes
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
