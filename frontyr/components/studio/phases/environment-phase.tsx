"use client";

import { useRef, useState } from "react";
import {
  ArrowLineDown,
  ArrowsClockwise,
  Camera,
  Car,
  CheckCircle,
  Circle,
  Copy,
  Cube,
  Cylinder,
  Eye,
  Info,
  MagicWand,
  MapPin,
  Paperclip,
  PaintBucket,
  PaperPlaneRight,
  PersonSimple,
  Plus,
  Scan,
  Sparkle,
  Square,
  TextAa,
  Trash,
  X,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge, Chip } from "@/components/ui/chip";
import { Input, Label, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { EnvironmentEditor, type EditorHandle, type ViewPreset } from "@/components/three/environment-editor";
import { api, uploadFile } from "@/lib/api";
import { useProjects } from "@/lib/store";
import { PRIMITIVES, type Environment, type Primitive, type Project, type SceneObject } from "@/lib/types";
import { cn, uid } from "@/lib/utils";
import { ToolBar, ToolPanel, type Tool } from "../tool-dock";
import { GeneratePanel, IMAGE_3D_TABS, ImageView, PillTabs, useImageActions } from "../media-card";

const SHAPE_ICON: Record<Primitive, typeof Cube> = { box: Cube, cylinder: Cylinder, sphere: Circle, cone: Cube, capsule: Cylinder, plane: Square, torus: Circle, car: Car };
const SWATCHES = ["#ffffff", "#e2e8f0", "#94a3b8", "#111827", "#ef4444", "#ff7a59", "#ffb020", "#facc15", "#7ab82b", "#22c55e", "#16b8a6", "#2cc4c0", "#3ba7f5", "#8b6cf6", "#f25ca2", "#b7794b"];

type Panel = "shape" | "objects" | "refine" | "info" | "color" | "name" | "vision" | "plate" | null;

function sceneContext(p: Project, envId: string) {
  return p.script
    .flatMap((b) => b.scenes.filter((s) => s.environmentId === envId).flatMap((s) => s.blocks.filter((x) => x.kind === "action").map((x) => `- ${x.text}`)))
    .join("\n")
    .slice(0, 18000);
}

export function EnvironmentPhase({ project }: { project: Project }) {
  const update = useProjects((s) => s.update);
  const editor = useRef<EditorHandle>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [envId, setEnvId] = useState(project.environments[0]?.id ?? "");
  const [tab, setTab] = useState<"image" | "3d">("3d");
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<ViewPreset>("persp");
  const [showCast, setShowCast] = useState(true);
  // Picture cameras: -1 is the set's main picture, 0.. are the extra views (reverse angles).
  const [plateIdx, setPlateIdx] = useState(-1);
  const [overlay, setOverlay] = useState(0.5);
  const [plateAspect, setPlateAspect] = useState(16 / 9);
  const plateFile = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState<"gen" | "refine" | "vision" | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [vision, setVision] = useState<{ score: number | null; notes: string; objects: SceneObject[] } | null>(null);

  const env = project.environments.find((e) => e.id === envId) ?? project.environments[0];
  const setEnv = (fn: (e: Environment) => void) => update(project.id, (d) => fn(d.environments.find((e) => e.id === env.id)!));
  const actions = useImageActions({
    kind: "environment",
    title: env?.name ?? "Set",
    prompt: env?.prompt || env?.description || "",
    style: project.style.prompt,
    aspect: project.aspect === "9:16" || project.aspect === "4:5" ? "portrait" : "landscape",
    imageUrl: env?.imageUrl,
    refUrl: env?.refUrl,
    onChange: (p) => {
      setEnv((e) => Object.assign(e, p));
      setTab("image");
    },
  });
  if (!env) return <p className="p-6 text-center text-sm text-muted-foreground">No environments in this script.</p>;
  const obj = env.objects.find((o) => o.id === selected);
  const activePlate = plateIdx < 0 ? env.plate : env.views?.[plateIdx]?.plate;
  const activeUrl = plateIdx < 0 ? (env.imageUrl ?? env.refUrl) : env.views?.[plateIdx]?.url;
  const setObj = (id: string, fn: (o: SceneObject) => void) => setEnv((e) => fn(e.objects.find((o) => o.id === id)!));

  const runLayout = async (instruction?: string) => {
    setBusy(instruction ? "refine" : "gen");
    try {
      const r = await api<{ offline: boolean; data: Environment }>("/api/ai/environment", { environment: env, style: project.style.prompt, context: sceneContext(project, env.id), instruction });
      setEnv((e) => Object.assign(e, { ...r.data, id: e.id, name: e.name, imageUrl: e.imageUrl, refUrl: e.refUrl, approved: false }));
      if (instruction) setPrompt("");
      setTab("3d");
      toast(r.offline ? (instruction ? "Applied with the offline editor." : "Block-out drafted (offline).") : instruction ? "Set updated." : "Block-out generated.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Layout failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const runVision = async () => {
    const reference = env.refUrl ?? env.imageUrl;
    if (!reference) {
      setTab("image");
      return toast("Attach a reference or generate a concept first — the vision check compares against it.");
    }
    setBusy("vision");
    try {
      setTab("3d");
      if (env.plate) setPlateIdx(-1);
      editor.current?.setView(env.plate ? "plate" : "front");
      await new Promise((r) => setTimeout(r, 450));
      const snapshot = editor.current?.snapshot() ?? "";
      const r = await api<{ offline: boolean; data: { score: number | null; notes: string; objects: SceneObject[] } }>("/api/ai/vision", { environment: env, reference, snapshot });
      setVision(r.data);
      setPanel("vision");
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
    setPanel(null);
    setTab("3d");
  };

  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));

  const tools: Tool[] =
    tab === "image"
      ? [
          { id: "ref", label: "Attach ref", icon: Paperclip, color: "#3ba7f5", onClick: () => fileRef.current?.click() },
          { id: "gen", label: "Generate", icon: MagicWand, color: "#7ab82b", disabled: !!actions.busy, onClick: actions.generate },
          { id: "regen", label: "From image", icon: ArrowsClockwise, color: "#8b6cf6", disabled: !!actions.busy || !(env.imageUrl || env.refUrl), onClick: actions.regenerate },
          { id: "vision", label: "Vision check", icon: Scan, color: "#f25ca2", disabled: !!busy, onClick: runVision },
          { id: "info", label: "Set info", icon: Info, color: "#64748b", active: panel === "info", onClick: () => toggle("info") },
        ]
      : obj
        ? [
            { id: "color", label: "Colour", icon: PaintBucket, color: obj.color === "#ffffff" ? "#64748b" : obj.color, active: panel === "color", onClick: () => toggle("color") },
            { id: "name", label: "Rename", icon: TextAa, color: "#3ba7f5", active: panel === "name", onClick: () => toggle("name") },
            { id: "floor", label: "To floor", icon: ArrowLineDown, color: "#16b8a6", onClick: () => setObj(obj.id, (o) => void (o.position[1] = o.shape === "plane" ? o.position[1] : o.scale[1] / 2)) },
            { id: "anim", label: obj.animated ? "Animated" : "Animate", icon: Sparkle, color: "#ffb020", active: !!obj.animated, onClick: () => setObj(obj.id, (o) => void (o.animated = !o.animated)) },
            {
              id: "dup",
              label: "Duplicate",
              icon: Copy,
              color: "#8b6cf6",
              onClick: () => {
                const id = uid("o");
                setEnv((e) => e.objects.push({ ...structuredClone(obj), id, name: `${obj.name} copy`, position: [obj.position[0] + 0.6, obj.position[1], obj.position[2]] }));
                setSelected(id);
              },
            },
            { id: "del", label: "Delete", icon: Trash, danger: true, onClick: () => (setEnv((e) => void (e.objects = e.objects.filter((o) => o.id !== obj.id))), setSelected(null), setPanel(null)) },
          ]
        : [
            { id: "shape", label: "Add shape", icon: Plus, color: "#7ab82b", active: panel === "shape", onClick: () => toggle("shape") },
            { id: "refine", label: "Refine", icon: MagicWand, color: "#8b6cf6", active: panel === "refine", onClick: () => toggle("refine") },
            { id: "vision", label: "Vision check", icon: Scan, color: "#f25ca2", disabled: !!busy, onClick: runVision },
            { id: "objects", label: "Objects", icon: Eye, color: "#3ba7f5", active: panel === "objects", onClick: () => toggle("objects") },
            { id: "plate", label: "Picture camera", icon: Camera, color: "#0ea5e9", active: panel === "plate", onClick: () => toggle("plate") },
            { id: "scale", label: "Cast scale", icon: PersonSimple, color: "#ff7a59", active: showCast, onClick: () => setShowCast(!showCast) },
            { id: "info", label: "Set info", icon: Info, color: "#64748b", active: panel === "info", onClick: () => toggle("info") },
            {
              id: "approve",
              label: env.approved ? "Approved" : "Approve set",
              icon: CheckCircle,
              color: "#5f9a1c",
              active: !!env.approved,
              onClick: () => {
                setEnv((e) => void (e.approved = !e.approved));
                if (!env.approved) toast(`${env.name} approved`, "success");
              },
            },
          ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && actions.attach(e.target.files[0])} />
      {/* Set picker */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-2">
        {project.environments.map((e) => (
          <Chip key={e.id} active={e.id === env.id} color="#ffb020" onClick={() => (setEnvId(e.id), setSelected(null), setPanel(null))}>
            <MapPin weight="fill" /> {e.name}
            {e.approved ? <CheckCircle weight="fill" className="!size-3.5" /> : null}
          </Chip>
        ))}
      </div>

      <div className="relative mx-3 min-h-0 flex-1">
        <div className="relative size-full overflow-hidden rounded-[28px] bg-brand-50 shadow-card">
          {tab === "3d" ? (
            <div className={cn("relative", view === "plate" && activePlate ? "absolute inset-0 m-auto max-h-full max-w-full" : "size-full")} style={view === "plate" && activePlate ? { aspectRatio: plateAspect } : undefined}>
              <EnvironmentEditor
                ref={editor}
                env={env}
                characters={project.characters}
                selectedId={selected}
                onSelect={(id) => (setSelected(id), setPanel(null))}
                onCommit={(id, patch) => setObj(id, (o) => Object.assign(o, patch))}
                view={view}
                onViewChange={setView}
                showCast={showCast}
                plate={activePlate}
              />
              {view === "plate" && activeUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- user and generated pictures (data:, /media) are not optimisable
                <img src={activeUrl} alt="" onLoad={(e) => setPlateAspect(e.currentTarget.naturalWidth / Math.max(1, e.currentTarget.naturalHeight))} className="pointer-events-none absolute inset-0 size-full object-fill" style={{ opacity: overlay }} />
              ) : null}
            </div>
          ) : (
            <ImageView imageUrl={env.imageUrl} refUrl={env.refUrl} onClearRef={() => setEnv((e) => void (e.refUrl = undefined))} empty="Attach a reference photo, or generate a concept frame of the set." />
          )}
          <PillTabs value={tab} onChange={(v) => (setTab(v), setPanel(null))} options={IMAGE_3D_TABS} className="absolute left-3 top-3" />
          {tab === "3d" ? (
            <div className="absolute right-3 top-3 flex flex-col gap-1">
              {(activePlate ? (["persp", "front", "top", "side", "plate"] as const) : (["persp", "front", "top", "side"] as const)).map((v) => (
                <button key={v} onClick={() => setView(v)} className={cn("h-8 rounded-full px-3 text-[11px] font-extrabold capitalize shadow-sm", view === v ? "bg-[#16210c] text-white" : "bg-white/90 text-foreground")}>
                  {v === "persp" ? "3D" : v === "plate" ? "Picture" : v}
                </button>
              ))}
            </div>
          ) : null}
          {obj && tab === "3d" ? (
            <button onClick={() => setSelected(null)} className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-[#16210c] px-3 py-1.5 text-xs font-extrabold text-white shadow-lg">
              <X weight="bold" className="size-3.5" /> {obj.name}
            </button>
          ) : null}
          {tab === "3d" && env.objects.length === 0 ? (
            <div className="absolute inset-0 grid place-items-center bg-white/60 p-6 text-center backdrop-blur-sm">
              <div>
                <p className="text-lg font-extrabold">{env.name}</p>
                <p className="mx-auto mt-1 max-w-[30ch] text-sm text-muted-foreground">{env.description}</p>
                <Button variant="primary" className="mt-4" onClick={() => runLayout()} disabled={!!busy}>
                  <MagicWand weight="fill" /> Generate block-out
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Panels slide up over the lower part of the viewport */}
        <ToolPanel open={!!actions.open} title={actions.open === "regen" ? "Redraw from the image" : "Generate the set image"} tone="#7ab82b" onClose={actions.close} className="max-h-[80%]">
          <GeneratePanel key={actions.open ?? "closed"} actions={actions} onPromptChange={(p) => setEnv((e) => void (e.prompt = p))} />
        </ToolPanel>
        <ToolPanel open={panel === "plate"} title="Picture cameras" tone="#0ea5e9" onClose={() => setPanel(null)} className="max-h-[70%]">
          <div className="space-y-3">
            <p className="text-[12px] text-muted-foreground">Match the block-out to each picture of this set: look through the picture&apos;s camera, line the shapes up with the picture on top, and save the camera. Renders send the picture nearest each shot&apos;s camera and tell the model how the perspective changes.</p>
            <input
              ref={plateFile}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const { url } = await uploadFile(file, "image");
                  const cam = editor.current?.getCamera() ?? { position: [0, 1.5, 6], target: [0, 1, 0], lens: 24 };
                  setEnv((x) => void (x.views = [...(x.views ?? []), { id: uid("v"), name: `View ${(x.views?.length ?? 0) + 2}`, url, plate: cam }]));
                  toast("Picture added. Look through it and save its camera.", "success");
                } catch (err) {
                  toast(err instanceof Error ? err.message : "Upload failed", "error");
                }
              }}
            />
            {[{ i: -1, name: "Main picture", url: env.imageUrl ?? env.refUrl, plate: env.plate }, ...(env.views ?? []).map((v, i) => ({ i, name: v.name, url: v.url, plate: v.plate }))].map((p) => (
              <div key={p.i} className={cn("flex items-center gap-2 rounded-[18px] p-2", plateIdx === p.i ? "bg-sky-50 ring-2 ring-sky-300" : "bg-muted")}>
                {p.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- user and generated pictures
                  <img src={p.url} alt="" className="h-12 w-20 shrink-0 rounded-xl object-cover" />
                ) : (
                  <span className="grid h-12 w-20 shrink-0 place-items-center rounded-xl bg-white text-[10px] font-bold text-muted-foreground">No picture</span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-extrabold">{p.name}</p>
                  <p className="text-[10.5px] text-muted-foreground">{p.plate ? `${p.plate.lens} mm · camera at ${p.plate.position.join(", ")}` : "Camera not set"}</p>
                </div>
                <Button size="sm" variant="secondary" disabled={!p.plate} onClick={() => (setPlateIdx(p.i), setView("plate"))}>
                  Look
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const cam = editor.current?.getCamera();
                    if (!cam) return;
                    setEnv((x) => {
                      if (p.i < 0) x.plate = cam;
                      else if (x.views?.[p.i]) x.views[p.i].plate = cam;
                    });
                    setPlateIdx(p.i);
                    toast("Camera saved from the current view", "success");
                  }}
                >
                  Save view
                </Button>
              </div>
            ))}
            {view === "plate" ? (
              <label className="flex items-center gap-3 text-[11px] font-bold text-muted-foreground">
                Picture on top
                <input type="range" min={0} max={1} step={0.05} value={overlay} onChange={(e) => setOverlay(Number(e.target.value))} className="flex-1 accent-sky-500" />
              </label>
            ) : null}
            {activePlate ? (
              <label className="flex items-center gap-3 text-[11px] font-bold text-muted-foreground">
                Lens (mm)
                <Input
                  type="number"
                  min={10}
                  max={200}
                  value={activePlate.lens}
                  onChange={(e) =>
                    setEnv((x) => {
                      const lens = Math.max(10, Math.min(200, Number(e.target.value) || 24));
                      if (plateIdx < 0 && x.plate) x.plate.lens = lens;
                      else if (x.views?.[plateIdx]) x.views[plateIdx].plate.lens = lens;
                    })
                  }
                  className="h-9 w-24"
                />
              </label>
            ) : null}
            <Button variant="secondary" className="w-full" onClick={() => plateFile.current?.click()}>
              <Plus weight="bold" /> Add another picture of this set
            </Button>
          </div>
        </ToolPanel>
        <ToolPanel open={panel === "shape"} title="Add a shape" onClose={() => setPanel(null)} className="max-h-[60%]">
          <div className="grid grid-cols-4 gap-2">
            {PRIMITIVES.map((s) => {
              const Icon = SHAPE_ICON[s];
              return (
                <button key={s} onClick={() => addShape(s)} className="flex flex-col items-center gap-1.5 rounded-[18px] bg-brand-50 py-3 text-xs font-extrabold capitalize text-brand-800 active:scale-95">
                  <Icon weight="fill" className="size-7 text-brand-500" />
                  {s}
                </button>
              );
            })}
          </div>
        </ToolPanel>
        <ToolPanel open={panel === "refine"} title="Refine with a prompt" tone="#8b6cf6" onClose={() => setPanel(null)} className="max-h-[60%]">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (prompt.trim()) runLayout(prompt.trim());
            }}
          >
            <Input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="add a red sofa against the back wall" className="h-12 rounded-full" maxLength={1000} autoFocus />
            <Button type="submit" size="icon" variant="primary" className="size-12 shrink-0 rounded-full" disabled={!!busy || !prompt.trim()} aria-label="Apply">
              <PaperPlaneRight weight="fill" />
            </Button>
          </form>
          <Button variant="soft" className="mt-3 w-full" onClick={() => runLayout()} disabled={!!busy}>
            <ArrowsClockwise weight="fill" /> Regenerate the whole block-out
          </Button>
        </ToolPanel>
        <ToolPanel open={panel === "objects"} title={`Objects · ${env.objects.length}`} tone="#3ba7f5" onClose={() => setPanel(null)} className="max-h-[70%]">
          <ul className="space-y-1.5">
            {env.objects.map((o) => {
              const Icon = SHAPE_ICON[o.shape];
              return (
                <li key={o.id}>
                  <button onClick={() => (setSelected(o.id), setPanel(null), setTab("3d"))} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-muted">
                    <span className="grid size-9 place-items-center rounded-xl" style={{ background: `${o.color}33` }}>
                      <Icon weight="fill" className="size-5" style={{ color: o.color === "#ffffff" ? "#64748b" : o.color }} />
                    </span>
                    <span className="flex-1 text-sm font-bold">{o.name}</span>
                    {o.animated ? <Badge color="#ffb020">animated</Badge> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </ToolPanel>
        <ToolPanel open={panel === "color" && !!obj} title="Colour" tone={obj?.color} onClose={() => setPanel(null)} className="max-h-[50%]">
          <div className="grid grid-cols-8 gap-2">
            {SWATCHES.map((c) => (
              <button key={c} onClick={() => obj && setObj(obj.id, (o) => void (o.color = c))} className={cn("aspect-square rounded-full ring-2 ring-offset-2", obj?.color === c ? "ring-[#16210c]" : "ring-transparent")} style={{ background: c }} aria-label={c} />
            ))}
          </div>
        </ToolPanel>
        <ToolPanel open={panel === "name" && !!obj} title="Rename" onClose={() => setPanel(null)} className="max-h-[50%]">
          {obj ? (
            <>
              <Input value={obj.name} onChange={(e) => setObj(obj.id, (o) => void (o.name = e.target.value))} autoFocus />
              <Textarea rows={2} className="mt-2" value={obj.description ?? ""} placeholder="What is it? (used in prompts for animated props)" onChange={(e) => setObj(obj.id, (o) => void (o.description = e.target.value))} />
            </>
          ) : null}
        </ToolPanel>
        <ToolPanel open={panel === "info"} title={`${env.name} · set info`} tone="#64748b" onClose={() => setPanel(null)} className="max-h-[80%]">
          <div className="space-y-3">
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
          </div>
        </ToolPanel>
        <ToolPanel open={panel === "vision" && !!vision} title="Vision check" tone="#f25ca2" onClose={() => setPanel(null)} className="max-h-[80%]">
          {vision ? (
            <div className="space-y-3">
              {vision.score !== null ? (
                <div className="flex items-center gap-3">
                  <span className="grid size-16 place-items-center rounded-2xl bg-brand-gradient text-2xl font-extrabold text-white">{vision.score}</span>
                  <p className="text-sm text-muted-foreground">Match out of 10 between your block-out and the {env.refUrl ? "reference" : "concept"} image.</p>
                </div>
              ) : null}
              <p className="whitespace-pre-line rounded-2xl bg-muted p-3 text-sm leading-relaxed">{vision.notes}</p>
              {vision.score !== null ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => setPanel(null)}>
                    Keep mine
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => {
                      setEnv((e) => void (e.objects = vision.objects));
                      setPanel(null);
                      toast("Corrections applied", "success");
                    }}
                  >
                    <CheckCircle weight="fill" /> Apply fixes
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </ToolPanel>
      </div>

      <ToolBar tools={tools} className="mt-2" />
    </div>
  );
}
