"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowsClockwise,
  CaretLeft,
  Check,
  CircleNotch,
  Coins,
  Copy,
  DownloadSimple,
  Export,
  FilmStrip,
  FilmSlate,
  Link as LinkIcon,
  MagicWand,
  MusicNotes,
  Pause,
  Play,
  Record,
  SkipBack,
  SpeakerHigh,
  TextAa,
  Trash,
  UploadSimple,
  VideoCamera,
  X,
  Image as ImageIcon,
  Stack,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/chip";
import { Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api, uploadFile } from "@/lib/api";
import { CAMERA_COLOR, shotLabel } from "@/lib/camera";
import { buildSegments, collectSegment, compilePrompt, segmentReferences, shotsInRange, type PromptRef } from "@/lib/render";
import { promptPack } from "@/lib/prompt-pack";
import { aspectRatio } from "@/lib/scene-state";
import { useProjects } from "@/lib/store";
import { useEditor } from "@/lib/editor-store";
import { useCredits } from "@/lib/use-credits";
import { VIDEO_MODELS, type MusicClip, type Project, type RenderSegment, type TextOverlay, type VideoJob } from "@/lib/types";
import { clipSeconds, MAX_CLIP_SECONDS, perSecond, supports, VIDEO_OPTIONS, videoOption, type VideoMode, type VideoOptionId } from "@/lib/video-options";
import { cn, formatTime, uid } from "@/lib/utils";
import { ToolBar, ToolPanel, type Tool } from "../tool-dock";
import { Lanes, type LaneItem } from "../render/lanes";
import { SequencePlayer } from "../render/sequence-player";
import { recordPreview } from "../render/recorder";

type Sel = { kind: "seg" | "text" | "music"; id: string } | null;
type PanelId = "generate" | "prompt" | "chunk" | "style" | "text" | "volume" | "export" | "library" | null;
/** A render as the server keeps it: the library lists every one, so no paid render is ever lost. */
type LibraryJob = VideoJob & { segmentId: string; videoUrl: string | null };
const elapsed = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const TEXT_COLORS = ["#ffffff", "#facc15", "#7ab82b", "#3ba7f5", "#f25ca2", "#ff7a59", "#16210c"];

function dataUrlToFile(url: string, name: string): File {
  const [head, b64] = url.split(",");
  const mime = head.match(/data:([^;]+)/)?.[1] ?? "image/jpeg";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type: mime });
}

function useRenderPlayback(duration: number) {
  const playing = useEditor((s) => s.playing);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const st = useEditor.getState();
      const t = st.t + (now - last) / 1000;
      last = now;
      if (t >= duration) {
        st.setT(duration);
        st.setPlaying(false);
        return;
      }
      st.setT(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, duration]);
}

export function RenderEditor({ project, onClose }: { project: Project; onClose: () => void }) {
  const update = useProjects((s) => s.update);
  const credits = useCredits();
  const t = useEditor((s) => s.t);
  const setT = useEditor((s) => s.setT);
  const playing = useEditor((s) => s.playing);
  const setPlaying = useEditor((s) => s.setPlaying);
  const player = useRef<HTMLDivElement>(null);
  const musicInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const [sel, setSel] = useState<Sel>(null);
  const [panel, setPanel] = useState<PanelId>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [exportUrl, setExportUrl] = useState<{ url: string; name: string } | null>(null);
  const { chunk, model } = project.render;
  // Only offer the models this server has keys for; older projects stored "seedance" / "minimax".
  const offered = (credits.videoOptions.length ? credits.videoOptions : Object.keys(VIDEO_OPTIONS)) as VideoOptionId[];
  const stored = videoOption(project.render.genModel);
  const genModel: VideoOptionId = offered.includes(stored) ? stored : offered[0];
  const genInfo = VIDEO_OPTIONS[genModel];
  // First-frame mode only where the option offers it (options without a video input always start from a frame).
  const canChooseMode = !!genInfo.video && supports(genModel, "frame");
  const videoMode: VideoMode = canChooseMode && project.render.videoMode === "frame" ? "frame" : "reference";
  const pending = (s?: RenderSegment) => s?.job?.status === "running" || s?.job?.status === "queued";

  const segments = useMemo(() => buildSegments(project, chunk, project.render.segments), [project, chunk]);
  const duration = Math.max(1, ...segments.map((s) => s.end));
  const texts = project.render.texts ?? [];
  const music = project.render.music ?? [];
  useRenderPlayback(duration);

  useEffect(() => {
    useEditor.getState().select(null);
    useEditor.getState().setT(0);
    useEditor.getState().setPxPerSec(22);
  }, [project.id]);

  const seg = sel?.kind === "seg" ? segments.find((s) => s.id === sel.id) : undefined;
  const text = sel?.kind === "text" ? texts.find((x) => x.id === sel.id) : undefined;
  const track = sel?.kind === "music" ? music.find((x) => x.id === sel.id) : undefined;

  const saveSegment = (id: string, patch: Partial<RenderSegment>) =>
    update(project.id, (d) => {
      const all = buildSegments(d, d.render.chunk, d.render.segments);
      d.render.segments = all.map((s) => (s.id === id ? { ...s, ...patch } : s));
    });
  const patchText = (id: string, fn: (x: TextOverlay) => void) => update(project.id, (d) => fn((d.render.texts ??= []).find((x) => x.id === id)!));
  const patchMusic = (id: string, fn: (x: MusicClip) => void) => update(project.id, (d) => fn((d.render.music ??= []).find((x) => x.id === id)!));

  /* ── Render library (server) ── */
  const [library, setLibrary] = useState<LibraryJob[] | null>(null);
  const loadLibrary = async () => {
    try {
      const r = await api<{ jobs: LibraryJob[] }>(`/api/video/jobs?projectId=${encodeURIComponent(project.id)}`);
      setLibrary(r.jobs);
      return r.jobs;
    } catch {
      setLibrary((cur) => cur ?? []);
      return [];
    }
  };
  // Pick up renders the project lost track of (closed tab, another device, an older build): a clip with no video
  // gets its newest finished render; a clip with nothing running gets its running job back, so progress shows.
  const adoptFromLibrary = (jobs: LibraryJob[]) => {
    const toJob = (j: LibraryJob): VideoJob => ({ id: j.id, model: j.model, status: j.status, credits: j.credits, refunded: j.refunded, error: j.error, createdAt: j.createdAt });
    const plan = segments.flatMap((s) => {
      if (s.videoUrl || pending(s)) return [];
      const latest = jobs.find((j) => j.segmentId === s.id && (j.status === "queued" || j.status === "running" || (j.status === "succeeded" && j.videoUrl)));
      return latest ? [{ id: s.id, patch: { job: toJob(latest), ...(latest.status === "succeeded" && latest.videoUrl ? { videoUrl: latest.videoUrl } : {}) } }] : [];
    });
    if (!plan.length) return;
    update(project.id, (d) => {
      const all = buildSegments(d, d.render.chunk, d.render.segments);
      d.render.segments = all.map((s) => ({ ...s, ...(plan.find((x) => x.id === s.id)?.patch ?? {}) }));
    });
    const found = plan.filter((x) => x.patch.videoUrl).length;
    if (found) toast(`Found ${found} finished render${found > 1 ? "s" : ""} in your library and put ${found > 1 ? "them" : "it"} on the timeline.`, "success");
  };
  useEffect(() => {
    const t = setTimeout(() => void loadLibrary().then(adoptFromLibrary), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  /* ── Poll running video jobs ── */
  const running = segments.filter((s) => pending(s));
  const runningKey = running.map((s) => s.job!.id).join(",");
  useEffect(() => {
    if (!runningKey) return;
    const iv = setInterval(async () => {
      for (const s of running) {
        try {
          const r = await api<{ job: { status: VideoJob["status"]; videoUrl: string | null; error?: string; refunded?: boolean } }>(`/api/video/jobs/${s.job!.id}`);
          if (r.job.status !== s.job!.status || r.job.videoUrl) {
            saveSegment(s.id, { job: { ...s.job!, status: r.job.status, error: r.job.error, refunded: r.job.refunded }, ...(r.job.videoUrl ? { videoUrl: r.job.videoUrl } : {}) });
            if (r.job.status === "succeeded") (toast("A sequence finished rendering and replaced its previz", "success"), loadLibrary());
            if (r.job.status === "failed" || r.job.status === "cancelled") toast(`Render ${r.job.status}. Credits refunded. ${r.job.error ?? ""}`, "error");
          }
        } catch {
          /* keep polling */
        }
      }
    }, 6000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runningKey]);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!runningKey) return;
    const iv = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(iv);
  }, [runningKey]);

  /* ── Actions ── */
  const capturePreviz = async (s: RenderSegment) => {
    if (!player.current) return;
    setBusy(`previz:${s.id}`);
    setProgress(0);
    try {
      const { blob, firstFrame, mime } = await recordPreview({ container: player.current, from: s.start, to: s.end, width: 720, aspect: aspectRatio(project), forcePreviz: true, onProgress: setProgress });
      const vid = await uploadFile(new File([blob], `previz-${s.id}.${mime.includes("mp4") ? "mp4" : "webm"}`, { type: mime }), "video");
      const img = await uploadFile(dataUrlToFile(firstFrame, `frame-${s.id}.jpg`), "image");
      saveSegment(s.id, { previzUrl: vid.url, frameUrl: img.url });
      toast(vid.local ? "Previz captured on this device. Connect Supabase storage so the video model can use it." : "Previz captured and attached.", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Capture failed", "error");
    } finally {
      setBusy(null);
    }
  };

  // Every segment still without a recorded previz, one after another (each records in real time).
  const captureAll = async () => {
    for (const s of segments.filter((x) => !x.previzUrl)) await capturePreviz(s);
  };

  // Characters, the set picture nearest each shot's camera, the beat/shot look and the style frame.
  const references = (s: RenderSegment) => segmentReferences(project, s);

  // Bundled sample pictures (/samples/...) are not uploads, and providers fetch only uploads: copy each to the user's
  // storage once, point the project at the copy, and send that.
  const adoptBundled = async (refs: PromptRef[]): Promise<PromptRef[]> => {
    const bundled = [...new Set(refs.map((r) => r.url).filter((u) => u.startsWith("/samples/")))];
    if (!bundled.length) return refs;
    const copies = new Map<string, string>();
    for (const u of bundled) {
      const blob = await (await fetch(u)).blob();
      const up = await uploadFile(new File([blob], u.split("/").pop() ?? "reference.jpg", { type: blob.type || "image/jpeg" }), "image");
      if (!up.local) copies.set(u, up.url);
    }
    if (copies.size)
      update(project.id, (d) => {
        const swap = (o: { imageUrl?: string }) => void (o.imageUrl && copies.has(o.imageUrl) && (o.imageUrl = copies.get(o.imageUrl)));
        d.characters.forEach(swap);
        d.environments.forEach(swap);
        swap(d.style);
      });
    return refs.map((r) => ({ ...r, url: copies.get(r.url) ?? r.url }));
  };

  const generate = async (s: RenderSegment) => {
    setBusy(`gen:${s.id}`);
    try {
      // Providers fetch only uploaded media. The previz frame leads the pictures when the model can't take the previz video.
      const uploaded = (u?: string) => !!u && u.startsWith("/media/");
      const frameMode = videoMode === "frame";
      if (frameMode && !uploaded(s.frameUrl)) throw new Error("First-frame mode needs the previz captured (and uploaded) first.");
      const sendVideo = !frameMode && !!genInfo.video && uploaded(s.previzUrl);
      // The prompt names the pictures in the order they are sent, so build that list once.
      const frame: PromptRef[] = !sendVideo && uploaded(s.frameUrl) ? [{ label: "Previz frame", url: s.frameUrl!, kind: "frame" }] : [];
      const sent = frameMode ? frame : [...frame, ...(await adoptBundled(references(s))).filter((r) => uploaded(r.url))].filter((r, i, arr) => arr.findIndex((x) => x.url === r.url) === i).slice(0, genInfo.images);
      const r = await api<{ job: VideoJob }>("/api/video/generate", {
        projectId: project.id,
        segmentId: s.id,
        option: genModel,
        seconds: clipSeconds(s.end - s.start),
        aspect: project.aspect,
        prompt: compilePrompt(project, s, genInfo.prompt, { refs: sent, video: sendVideo, frame: frameMode }),
        mode: videoMode,
        previzUrl: sendVideo ? s.previzUrl : undefined,
        referenceImageUrls: sent.map((r) => r.url),
        // One key per segment + model + content: a double tap never pays twice.
        requestKey: `${s.id}-${genModel}-${videoMode[0]}-${Math.round(s.start * 10)}-${Math.round(s.end * 10)}-${s.previzUrl?.slice(-12) ?? "np"}-${Date.now().toString(36).slice(0, -3)}`.replace(/[^\w-]/g, "_").slice(0, 128),
      });
      saveSegment(s.id, { job: r.job });
      setPanel(null);
      if (r.job.status === "failed") toast(`${genInfo.label} refused the request. Credits refunded. ${r.job.error ?? ""}`, "error");
      else if (r.job.status === "needs_review") toast(r.job.error ?? "Submission could not be confirmed. Check the provider dashboard before retrying.", "error");
      else toast(`Rendering with ${genInfo.label}: ${r.job.credits} credits. It replaces the previz when it's done.`, "success");
      loadLibrary();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Generation failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const addText = () => {
    const id = uid("tx");
    update(project.id, (d) => (d.render.texts ??= []).push({ id, start: t, end: Math.min(duration, t + 3), text: "Your title", position: "center", style: "title", color: "#ffffff" }));
    setSel({ kind: "text", id });
    setPanel("text");
  };

  const addMusic = async (file: File) => {
    try {
      const { url, local } = await uploadFile(file, "audio");
      const id = uid("mu");
      update(project.id, (d) => (d.render.music ??= []).push({ id, start: 0, end: duration, name: file.name.replace(/\.[^.]+$/, ""), url, volume: 0.6 }));
      setSel({ kind: "music", id });
      if (local && file.size >= 4 * 1024 * 1024) toast("Large music files stay on this device until R2 storage is set up.");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "error");
    }
  };

  const replaceVideo = async (file: File) => {
    if (!seg) return;
    try {
      const r = await uploadFile(file, "video");
      saveSegment(seg.id, { videoUrl: r.url });
      toast("Sequence replaced", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed", "error");
    }
  };

  const doExport = async () => {
    if (!player.current) return;
    setBusy("export");
    setProgress(0);
    setSel(null);
    try {
      const { blob, mime } = await recordPreview({ container: player.current, from: 0, to: duration, width: 1080, aspect: aspectRatio(project), texts, audio: true, onProgress: setProgress });
      const name = `${project.title.replace(/\W+/g, "-").toLowerCase()}.${mime.includes("mp4") ? "mp4" : "webm"}`;
      setExportUrl({ url: URL.createObjectURL(blob), name });
      setPanel("export");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Export failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const exportPlan = () => {
    const payload = { app: "frontyr.ai", exportedAt: new Date().toISOString(), project: { id: project.id, title: project.title, aspect: project.aspect, style: project.style, characters: project.characters, environments: project.environments }, texts, music, segments: segments.map((s) => ({ ...s, data: collectSegment(project, s), prompt: compilePrompt(project, s, model) })) };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    a.download = `${project.title.replace(/\W+/g, "-").toLowerCase()}-render-plan.json`;
    a.click();
  };

  const downloadPack = () => {
    const pack = promptPack(project, window.location.origin);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([pack.bytes as BlobPart], { type: "application/zip" }));
    a.download = pack.name;
    a.click();
    toast("Prompt package downloaded.", "success");
  };

  const toggle = (p: PanelId) => setPanel((cur) => (cur === p ? null : p));

  /* ── Lanes ── */
  const items: LaneItem[] = [
    ...segments.map((s, i) => {
      const beat = project.timeline.beats.find((b) => b.id === s.beatId);
      const st = s.job?.status;
      return {
        id: s.id,
        lane: "video",
        start: s.start,
        end: s.end,
        label: pending(s) ? `#${i + 1} ${beat?.title ?? ""} · rendering ${elapsed(s.job!.createdAt)}` : s.videoUrl ? `#${i + 1} ${beat?.title ?? ""}` : `#${i + 1} ${beat?.title ?? ""} · previz`,
        color: s.videoUrl ? "#16b8a6" : (beat?.color ?? "#7ab82b"),
        striped: !s.videoUrl,
        thumb: s.frameUrl,
        badge: st === "queued" || st === "running" ? <CircleNotch weight="bold" className="size-3.5 shrink-0 animate-spin" /> : s.videoUrl ? <Check weight="bold" className="size-3.5 shrink-0" /> : null,
      };
    }),
    ...texts.map((x) => ({ id: x.id, lane: "text", start: x.start, end: x.end, label: x.text, color: "#f25ca2", editable: true })),
    ...music.map((m) => ({ id: m.id, lane: "music", start: m.start, end: m.end, label: m.name, color: "#8b6cf6", editable: true })),
  ];
  const lanes = [
    { id: "video", label: "Video", icon: FilmStrip, color: "#16b8a6", height: 54 },
    { id: "text", label: "Text", icon: TextAa, color: "#f25ca2", onAdd: addText },
    { id: "music", label: "Music", icon: MusicNotes, color: "#8b6cf6", onAdd: () => musicInput.current?.click() },
  ];

  /* ── Tools ── */
  let tools: Tool[];
  if (seg) {
    tools = [
      { id: "gen", label: "Generate", icon: MagicWand, color: "#16b8a6", active: panel === "generate", onClick: () => toggle("generate") },
      { id: "prompt", label: "Prompt", icon: FilmSlate, color: "#3ba7f5", active: panel === "prompt", onClick: () => toggle("prompt") },
      { id: "library", label: "Library", icon: Stack, color: "#16b8a6", active: panel === "library", onClick: () => (loadLibrary(), toggle("library")) },
      { id: "previz", label: "Capture previz", icon: Record, color: "#ff7a59", disabled: !!busy, onClick: () => capturePreviz(seg) },
      { id: "replace", label: "Replace", icon: UploadSimple, color: "#8b6cf6", onClick: () => videoInput.current?.click() },
      ...(seg.videoUrl ? [{ id: "rm", label: "Back to previz", icon: Trash, danger: true, onClick: () => saveSegment(seg.id, { videoUrl: undefined }) } as Tool] : []),
    ];
  } else if (text) {
    tools = [
      { id: "edit", label: "Edit text", icon: TextAa, color: "#f25ca2", active: panel === "text", onClick: () => toggle("text") },
      { id: "dup", label: "Duplicate", icon: Copy, color: "#64748b", onClick: () => update(project.id, (d) => (d.render.texts ??= []).push({ ...text, id: uid("tx"), start: text.end, end: text.end + (text.end - text.start) })) },
      { id: "del", label: "Delete", icon: Trash, danger: true, onClick: () => (update(project.id, (d) => void (d.render.texts = (d.render.texts ?? []).filter((x) => x.id !== text.id))), setSel(null), setPanel(null)) },
    ];
  } else if (track) {
    tools = [
      { id: "vol", label: "Volume", icon: SpeakerHigh, color: "#8b6cf6", active: panel === "volume", onClick: () => toggle("volume") },
      { id: "rep", label: "Replace", icon: ArrowsClockwise, color: "#3ba7f5", onClick: () => (update(project.id, (d) => void (d.render.music = (d.render.music ?? []).filter((x) => x.id !== track.id))), musicInput.current?.click()) },
      { id: "del", label: "Delete", icon: Trash, danger: true, onClick: () => (update(project.id, (d) => void (d.render.music = (d.render.music ?? []).filter((x) => x.id !== track.id))), setSel(null), setPanel(null)) },
    ];
  } else {
    tools = [
      { id: "chunk", label: `≤ ${chunk}s cuts`, icon: FilmStrip, color: "#16b8a6", active: panel === "chunk", onClick: () => toggle("chunk") },
      { id: "library", label: "Library", icon: Stack, color: "#16b8a6", active: panel === "library", onClick: () => (loadLibrary(), toggle("library")) },
      { id: "capall", label: "Capture all", icon: Record, color: "#ff7a59", disabled: !!busy || segments.every((x) => x.previzUrl), onClick: captureAll },
      { id: "music", label: "Music", icon: MusicNotes, color: "#8b6cf6", onClick: () => musicInput.current?.click() },
      { id: "text", label: "Text", icon: TextAa, color: "#f25ca2", onClick: addText },
      { id: "style", label: "Prompt style", icon: VideoCamera, color: "#3ba7f5", active: panel === "style", onClick: () => toggle("style") },
      { id: "pack", label: "Prompt pack", icon: DownloadSimple, color: "#16b8a6", onClick: downloadPack },
      { id: "export", label: "Export", icon: Export, color: "#ff7a59", disabled: !!busy, onClick: doExport },
    ];
  }

  const segSeconds = seg ? clipSeconds(seg.end - seg.start) : chunk;
  const tooLong = !!seg && seg.end - seg.start > MAX_CLIP_SECONDS + 0.05;
  const cost = Math.ceil(perSecond(genModel, videoMode) * segSeconds - 1e-9);
  const panelTitle: Record<string, string> = { generate: "Generate this sequence", prompt: "Prompt", chunk: "Sequence length", style: "Prompt style", text: "Text overlay", volume: "Music volume", export: "Export ready", library: "Render library" };

  return (
    <div className="flex h-dvh flex-col bg-background">
      <input ref={musicInput} type="file" accept="audio/*" className="hidden" onChange={(e) => e.target.files?.[0] && addMusic(e.target.files[0])} />
      <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => e.target.files?.[0] && replaceVideo(e.target.files[0])} />

      <header className="flex items-center gap-2 px-3 pb-2 pt-[max(env(safe-area-inset-top),10px)]">
        <button onClick={onClose} aria-label="Close render editor" className="grid size-10 place-items-center rounded-full bg-white shadow-sm active:scale-90">
          <X weight="bold" className="size-5" />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-[15px] font-extrabold leading-tight">Render</p>
          <p className="text-[10.5px] font-bold text-muted-foreground">
            {segments.filter((s) => s.videoUrl).length}/{segments.length} sequences generated
            {running.length ? ` · ${running.length} rendering` : ""}
          </p>
        </div>
        <span className="flex h-10 items-center gap-1.5 rounded-full bg-[#16210c] px-3 text-sm font-extrabold text-white">
          <Coins weight="fill" className="size-4 text-amber-300" /> {credits.balance ?? "—"}
        </span>
      </header>

      <div className="relative mx-2 h-[50dvh] shrink-0 overflow-hidden rounded-[26px] bg-[#1b2413]">
        <SequencePlayer ref={player} project={project} segments={segments} forcePreviz={busy?.startsWith("previz:")} />
        {busy === "export" || busy?.startsWith("previz:") ? (
          <div className="absolute inset-x-6 top-4 rounded-full bg-black/60 p-1.5 backdrop-blur">
            <div className="h-2 rounded-full bg-brand-gradient transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
            <p className="pt-1 text-center text-[10.5px] font-extrabold text-white">{busy === "export" ? "Exporting in real time…" : "Capturing previz…"}</p>
          </div>
        ) : null}
        <div className="absolute inset-x-0 bottom-2.5 flex justify-center">
          <div className="flex items-center gap-1 rounded-full bg-black/55 p-1 pr-3 text-white shadow-lg backdrop-blur-md">
            <button onClick={() => (setPlaying(false), setT(0))} aria-label="Back to start" className="grid size-9 place-items-center rounded-full active:scale-90">
              <SkipBack weight="fill" className="size-4" />
            </button>
            <button onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"} className="grid size-9 place-items-center rounded-full bg-white text-[#16210c] active:scale-90" disabled={!!busy}>
              {playing ? <Pause weight="fill" className="size-4" /> : <Play weight="fill" className="size-4" />}
            </button>
            <span className="pl-1.5 font-mono text-[11px] font-semibold">
              {formatTime(t)} <span className="text-white/55">/ {formatTime(duration)}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col pt-2">
        <Lanes
          lanes={lanes}
          items={items}
          duration={duration}
          selectedId={sel?.id ?? null}
          onSelect={(id) => {
            setPanel(null);
            if (!id) return setSel(null);
            const it = items.find((i) => i.id === id);
            setSel(it ? { kind: it.lane === "video" ? "seg" : it.lane === "text" ? "text" : "music", id } : null);
          }}
          onMove={(id, s, e) => {
            if (texts.some((x) => x.id === id)) patchText(id, (x) => ((x.start = s), (x.end = Math.min(duration, e))));
            else patchMusic(id, (x) => ((x.start = s), (x.end = e)));
          }}
        />
        <ToolPanel open={!!panel} title={panel ? panelTitle[panel] : ""} onClose={() => setPanel(null)} tone="#16b8a6">
          {panel === "generate" && seg ? (
            <div className="space-y-3">
              <div className="no-scrollbar -mx-4 flex snap-x gap-2 overflow-x-auto px-4">
                {offered.map((id) => {
                  const m = VIDEO_OPTIONS[id];
                  const on = genModel === id;
                  return (
                    <button key={id} onClick={() => update(project.id, (d) => void (d.render.genModel = id))} className={cn("w-[150px] shrink-0 snap-start rounded-[18px] p-3 text-left transition", on ? "text-white shadow-md" : "")} style={{ background: on ? m.color : `${m.color}18`, color: on ? undefined : m.color }}>
                      <VideoCamera weight="fill" className="size-6" />
                      <span className="mt-1 block text-[14px] font-extrabold leading-tight">{m.label}</span>
                      <span className={cn("block text-[11px]", on ? "text-white/85" : "text-foreground/60")}>
                        {m.resolution} · {segSeconds}s · {Math.ceil(perSecond(id, videoMode === "frame" && supports(id, "frame") ? "frame" : "reference") * segSeconds - 1e-9)} credits
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">{genInfo.note}</p>
              {canChooseMode ? (
                <div className="space-y-1">
                  <Segmented
                    value={videoMode}
                    onChange={(v) => update(project.id, (d) => void (d.render.videoMode = v))}
                    options={[
                      { value: "reference", label: `Block-out video · ${Math.ceil(perSecond(genModel, "reference") * segSeconds - 1e-9)}` },
                      { value: "frame", label: `First frame · ${Math.ceil(perSecond(genModel, "frame") * segSeconds - 1e-9)}` },
                    ]}
                  />
                  <p className="text-[11px] leading-snug text-muted-foreground">
                    {videoMode === "frame"
                      ? "Half the credits: the model starts on your block-out's first frame and follows the written blocking, spacing and acting. Best for single-shot clips."
                      : "The model follows the whole block-out video (motion, cuts and timing) plus the character and set pictures."}
                  </p>
                </div>
              ) : null}
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-muted-foreground">Sent with the prompt</p>
                <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                  <Attachment label="Previz" url={seg.frameUrl} ok={!!seg.previzUrl} hint={seg.previzUrl ? (seg.previzUrl.startsWith("/media/") ? (genInfo.video && videoMode === "reference" ? "3D motion ref" : "first frame only") : "local only") : "tap Capture previz"} icon={<Record weight="fill" className="size-5" />} />
                  {(videoMode === "frame" ? [] : references(seg)).map((r) => (
                    <Attachment key={r.label} label={r.label} url={r.url} ok hint="reference" icon={<ImageIcon weight="fill" className="size-5" />} />
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {shotsInRange(project, seg.start, seg.end).map((sh) => (
                  <span key={sh.id} className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white" style={{ background: CAMERA_COLOR }}>
                    {sh.shotId} {shotLabel(sh.params)}
                  </span>
                ))}
              </div>
              {seg.job?.status === "failed" || seg.job?.status === "cancelled" ? <p className="rounded-xl bg-red-50 p-2 text-xs font-semibold text-red-600">Last attempt {seg.job.status}: {seg.job.error}. Credits were refunded.</p> : null}
              {seg.job?.status === "needs_review" ? <p className="rounded-xl bg-amber-50 p-2 text-xs font-semibold text-amber-700">{seg.job.error} The {seg.job.credits} credits are held until it is checked.</p> : null}
              {tooLong ? <p className="rounded-xl bg-amber-50 p-2 text-xs font-semibold text-amber-700">Video models render up to {MAX_CLIP_SECONDS}s per clip. Set the sequence length to 10s or 15s to generate this one.</p> : null}
              <Button variant="primary" size="lg" className="w-full" disabled={!!busy || pending(seg) || tooLong || !credits.video} onClick={() => generate(seg)}>
                {busy === `gen:${seg.id}` || pending(seg) ? <CircleNotch weight="bold" className="animate-spin" /> : <MagicWand weight="fill" />}
                {pending(seg) ? "Rendering…" : `Generate ${segSeconds}s · ${cost} credits`}
              </Button>
              {!credits.video ? <p className="text-center text-[11px] text-muted-foreground">Video needs Google sign-in plus Supabase and a MiniMax or Replicate key on the server. Until then, copy the prompt or replace with your own render.</p> : null}
            </div>
          ) : null}
          {panel === "library" ? (
            <div className="max-h-[42dvh] space-y-2 overflow-y-auto">
              {!library ? (
                <p className="text-sm font-bold text-muted-foreground">Loading your renders…</p>
              ) : library.length === 0 ? (
                <p className="text-sm font-bold text-muted-foreground">No renders yet. Select a sequence and tap Generate.</p>
              ) : (
                library.map((j) => {
                  const i = segments.findIndex((x) => x.id === j.segmentId);
                  const target = segments[i];
                  const inUse = !!j.videoUrl && target?.videoUrl === j.videoUrl;
                  const busyJob = j.status === "queued" || j.status === "running";
                  return (
                    <div key={j.id} className="flex items-center gap-3 rounded-2xl bg-muted/60 p-2">
                      {j.videoUrl ? (
                        <video src={j.videoUrl} className="h-16 w-28 shrink-0 rounded-xl bg-black object-cover" muted playsInline preload="metadata" controls />
                      ) : (
                        <div className="grid h-16 w-28 shrink-0 place-items-center rounded-xl bg-[#16210c] text-white">{busyJob ? <CircleNotch weight="bold" className="size-5 animate-spin" /> : <X weight="bold" className="size-5" />}</div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-extrabold">
                          {i >= 0 ? `#${i + 1} ${project.timeline.beats.find((b) => b.id === target.beatId)?.title ?? ""}` : "Sequence no longer in the cut"}
                        </p>
                        <p className="truncate text-[11px] font-bold text-muted-foreground">
                          {VIDEO_OPTIONS[videoOption(j.model)].label} · {j.credits} cr · {new Date(j.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </p>
                        <p className={cn("text-[11px] font-extrabold", j.status === "succeeded" ? "text-[#0d9488]" : busyJob ? "text-[#3ba7f5]" : "text-red-600")}>
                          {busyJob ? `Rendering · ${elapsed(j.createdAt)}` : j.status === "succeeded" ? "Done" : `${j.status}${j.refunded ? " · refunded" : ""}${j.error ? ` · ${j.error}` : ""}`}
                        </p>
                      </div>
                      {j.videoUrl && (seg ?? target) ? (
                        <Button
                          size="sm"
                          variant={inUse ? "secondary" : "primary"}
                          disabled={inUse && !seg}
                          onClick={() => {
                            const to = seg ?? target!;
                            saveSegment(to.id, { videoUrl: j.videoUrl! });
                            toast(`Using this render for #${segments.indexOf(to) + 1}`, "success");
                          }}
                        >
                          {inUse && (!seg || seg.id === target?.id) ? "In use" : seg ? "Use here" : "Use"}
                        </Button>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          ) : null}
          {panel === "prompt" && seg ? (
            <div className="space-y-2">
              <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
                {VIDEO_MODELS.map((m) => (
                  <Chip key={m.id} active={model === m.id} color="#3ba7f5" onClick={() => update(project.id, (d) => void (d.render.model = m.id))}>
                    {m.label}
                  </Chip>
                ))}
              </div>
              <pre className="max-h-[30dvh] overflow-auto whitespace-pre-wrap rounded-2xl bg-[#16210c] p-3 font-mono text-[11px] leading-relaxed text-brand-50">{compilePrompt(project, seg, model)}</pre>
              <Button variant="secondary" className="w-full" onClick={() => navigator.clipboard.writeText(compilePrompt(project, seg, model)).then(() => toast("Prompt copied", "success"))}>
                <Copy weight="fill" /> Copy prompt
              </Button>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = new FormData(e.currentTarget).get("url") as string;
                  if (!/^https:\/\//.test(v)) return toast("Paste an https:// video link", "error");
                  saveSegment(seg.id, { videoUrl: v });
                  toast("Video linked", "success");
                }}
              >
                <Input name="url" placeholder="…or paste a rendered video link" />
                <Button type="submit" size="icon" variant="primary" aria-label="Link video">
                  <LinkIcon weight="bold" />
                </Button>
              </form>
            </div>
          ) : null}
          {panel === "chunk" ? (
            <div className="space-y-2">
              <p className="text-[12px] text-muted-foreground">The film is cut on shot boundaries into sequences no longer than this. Each one is generated as a {chunk}-second video.</p>
              <Segmented value={String(chunk) as "10" | "15" | "30"} onChange={(v) => update(project.id, (d) => void (d.render.chunk = Number(v) as 10 | 15 | 30))} options={["10", "15", "30"].map((v) => ({ value: v as "10" | "15" | "30", label: `${v} seconds` }))} />
            </div>
          ) : null}
          {panel === "style" ? (
            <div className="flex flex-wrap gap-1.5">
              {VIDEO_MODELS.map((m) => (
                <Chip key={m.id} className="h-10" active={model === m.id} color="#3ba7f5" onClick={() => update(project.id, (d) => void (d.render.model = m.id))}>
                  {m.label}
                </Chip>
              ))}
              <Button variant="soft" className="mt-2 w-full" onClick={downloadPack}>
                <DownloadSimple weight="fill" /> Download the prompt package (ZIP)
              </Button>
              <Button variant="ghost" className="w-full" onClick={exportPlan}>
                Export the full plan (JSON)
              </Button>
            </div>
          ) : null}
          {panel === "text" && text ? (
            <div className="space-y-3">
              <Textarea rows={2} className="min-h-0 text-base font-bold" value={text.text} onChange={(e) => patchText(text.id, (x) => void (x.text = e.target.value))} autoFocus />
              <Segmented value={text.style} onChange={(v) => patchText(text.id, (x) => void (x.style = v))} options={[{ value: "title", label: "Title" }, { value: "caption", label: "Caption" }, { value: "label", label: "Label" }]} />
              <Segmented value={text.position} onChange={(v) => patchText(text.id, (x) => void (x.position = v))} options={[{ value: "top", label: "Top" }, { value: "center", label: "Centre" }, { value: "bottom", label: "Bottom" }]} />
              <div className="flex gap-2">
                {TEXT_COLORS.map((c) => (
                  <button key={c} onClick={() => patchText(text.id, (x) => void (x.color = c))} className={cn("size-9 rounded-full ring-2 ring-offset-2", text.color === c ? "ring-[#16210c]" : "ring-black/10")} style={{ background: c }} aria-label={c} />
                ))}
              </div>
            </div>
          ) : null}
          {panel === "volume" && track ? (
            <label className="flex items-center gap-3 text-sm font-extrabold">
              <SpeakerHigh weight="fill" className="size-5 text-violet" />
              <input type="range" min={0} max={1} step={0.05} value={track.volume} onChange={(e) => patchMusic(track.id, (x) => void (x.volume = Number(e.target.value)))} className="flex-1 accent-[var(--brand-500)]" />
              {Math.round(track.volume * 100)}%
            </label>
          ) : null}
          {panel === "export" && exportUrl ? (
            <div className="space-y-3">
              <video src={exportUrl.url} controls playsInline className="max-h-[28dvh] w-full rounded-2xl bg-black" />
              <a href={exportUrl.url} download={exportUrl.name} className="flex h-12 items-center justify-center gap-2 rounded-[20px] bg-brand-gradient font-extrabold text-white">
                <DownloadSimple weight="fill" className="size-5" /> Save {exportUrl.name}
              </a>
            </div>
          ) : null}
        </ToolPanel>
      </div>

      <ToolBar
        tools={tools}
        lead={
          sel ? (
            <button onClick={() => (setSel(null), setPanel(null))} aria-label="Deselect" className="flex min-w-[56px] flex-col items-center gap-1 pt-1 text-[10.5px] font-extrabold text-foreground/70">
              <span className="grid size-11 place-items-center rounded-[16px] bg-[#16210c] text-white">
                <CaretLeft weight="bold" className="size-5" />
              </span>
              Back
            </button>
          ) : null
        }
      />
    </div>
  );
}

function Attachment({ label, url, ok, hint, icon }: { label: string; url?: string; ok: boolean; hint: string; icon: React.ReactNode }) {
  return (
    <div className={cn("w-24 shrink-0 overflow-hidden rounded-[16px] border-2", ok ? "border-teal" : "border-dashed border-border")}>
      <div className="grid h-16 place-items-center bg-muted text-muted-foreground">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          icon
        )}
      </div>
      <p className="truncate px-1.5 pt-1 text-[10.5px] font-extrabold">{label}</p>
      <p className="truncate px-1.5 pb-1 text-[9.5px] text-muted-foreground">{hint}</p>
    </div>
  );
}
