"use client";
// Video: two layers. The video layer is generated from the animatic; the titles layer is drawn by the
// app on top of it (lib/overlay.ts), so its spelling and timing stay exact and editable.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowsClockwise,
  CaretLeft,
  Check,
  CircleNotch,
  ClosedCaptioning,
  Copy,
  DownloadSimple,
  Export,
  Eye,
  EyeSlash,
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
  Tag,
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
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { api, uploadFile } from "@/lib/api";
import { shotLabel } from "@/lib/camera";
import { buildSegments, collectSegment, compilePrompt, previzKey, segmentReferences, shotsInRange, type PromptRef } from "@/lib/render";
import { beatSpans } from "@/lib/directed";
import { cameraJumps } from "@/lib/scene/segment";
import { copyOverlay, editOverlay, filmOverlays, newOverlay } from "@/lib/overlay";
import { OverlayPanel, overlayName } from "../overlay-panel";
import { promptPack } from "@/lib/prompt-pack";
import { aspectRatio } from "@/lib/scene-state";
import { useProjects } from "@/lib/store";
import { useEditor } from "@/lib/editor-store";
import { useCredits } from "@/lib/use-credits";
import { canDraw, drawCost, drawOpening, drawSheet, openingKey, openingReady } from "@/lib/pictures";
import { SHEET, setView, sheetPicture } from "@/lib/world";
import { VIDEO_MODELS, type MusicClip, type OverlayClip, type Project, type RenderSegment, type TextItem, type VideoJob } from "@/lib/types";
import { clipSeconds, MAX_CLIP_SECONDS, perSecond, promptLimit, supports, VIDEO_OPTIONS, videoOption, type VideoMode, type VideoOptionId } from "@/lib/video-options";
import { cn, formatTime, uid } from "@/lib/utils";
import { HistoryControls } from "../history-controls";
import { ToolBar, ToolPanel, type Tool } from "../tool-dock";
import { Lanes, type LaneItem } from "../render/lanes";
import { SequencePlayer } from "../render/sequence-player";
import { recordPreview } from "../render/recorder";

type Layer = "video" | "titles";
type Sel = { kind: "seg" | "text" | "music"; id: string } | null;
type PanelId = "generate" | "prompt" | "chunk" | "style" | "text" | "volume" | "export" | "library" | null;
/** A render as the server keeps it: the library lists every one, so no paid render is ever lost. */
type LibraryJob = VideoJob & { segmentId: string; videoUrl: string | null };
const elapsed = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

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

export function VideoEditor({ project, onClose }: { project: Project; onClose: () => void }) {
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
  const [layer, setLayer] = useState<Layer>("video");
  const [panel, setPanel] = useState<PanelId>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [batch, setBatch] = useState<{ at: number; of: number } | null>(null);
  const [exportUrl, setExportUrl] = useState<{ url: string; name: string } | null>(null);
  const { chunk, model } = project.render;
  // Only offer the models this server has keys for; older projects stored "seedance" / "minimax".
  const offered = (credits.videoOptions.length ? credits.videoOptions : Object.keys(VIDEO_OPTIONS)) as VideoOptionId[];
  const stored = videoOption(project.render.genModel);
  const genModel: VideoOptionId = offered.includes(stored) ? stored : offered[0];
  const genInfo = VIDEO_OPTIONS[genModel];
  // First-frame mode only where the option offers it (options without a video input always start from a frame).
  const modes = genInfo.video ? (["reference", "frame", "words"] as const).filter((m) => supports(genModel, m)) : (["reference"] as const);
  const canChooseMode = modes.length > 1;
  const videoMode: VideoMode = modes.find((m) => m === project.render.videoMode) ?? "reference";
  const pending = (s?: RenderSegment) => s?.job?.status === "running" || s?.job?.status === "queued";

  const segments = useMemo(() => buildSegments(project, chunk, project.render.segments), [project, chunk]);
  const duration = Math.max(1, ...segments.map((s) => s.end));
  const titles = filmOverlays(project).filter((x) => x.role === "final");
  const music = project.render.music ?? [];
  useRenderPlayback(duration);

  useEffect(() => {
    useEditor.getState().select(null);
    useEditor.getState().setT(0);
    useEditor.getState().setPxPerSec(22);
  }, [project.id]);

  const seg = sel?.kind === "seg" ? segments.find((s) => s.id === sel.id) : undefined;
  const text = sel?.kind === "text" ? titles.find((x) => x.id === sel.id) : undefined;
  const track = sel?.kind === "music" ? music.find((x) => x.id === sel.id) : undefined;

  // Renders, captures and jobs are not edits: undo never takes away something that was paid for.
  const saveSegment = (id: string, patch: Partial<RenderSegment>) =>
    update(
      project.id,
      (d) => {
        const all = buildSegments(d, d.render.chunk, d.render.segments);
        d.render.segments = all.map((s) => (s.id === id ? { ...s, ...patch } : s));
      },
      { track: false },
    );
  /** The project as it is now, for work that outlives a render (capturing and submitting several sequences). */
  const latest = () => useProjects.getState().projects[project.id] ?? project;
  const patchTitle = (id: string, fn: (x: OverlayClip) => void) => update(project.id, (d) => editOverlay(d, id, fn));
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
      const newest = jobs.find((j) => j.segmentId === s.id && (j.status === "queued" || j.status === "running" || (j.status === "succeeded" && j.videoUrl)));
      return newest ? [{ id: s.id, patch: { job: toJob(newest), ...(newest.status === "succeeded" && newest.videoUrl ? { videoUrl: newest.videoUrl } : {}) } }] : [];
    });
    if (!plan.length) return;
    update(
      project.id,
      (d) => {
        const all = buildSegments(d, d.render.chunk, d.render.segments);
        d.render.segments = all.map((s) => ({ ...s, ...(plan.find((x) => x.id === s.id)?.patch ?? {}) }));
      },
      { track: false },
    );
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
            if (r.job.status === "succeeded") (toast("A sequence is ready and now plays in place of its animatic", "success"), loadLibrary());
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
  type Capture = Required<Pick<RenderSegment, "previzUrl" | "frameUrl" | "previzKey" | "previzH264">>;
  /** Film the animatic for one sequence, without titles: the video model must not copy them. */
  const capturePreviz = async (s: RenderSegment): Promise<Capture | null> => {
    if (!player.current) return null;
    setBusy(`previz:${s.id}`);
    setProgress(0);
    try {
      const key = previzKey(latest(), s);
      const { blob, firstFrame, mime, h264 } = await recordPreview({ container: player.current, from: s.start, to: s.end, width: 720, aspect: aspectRatio(project), forcePreviz: true, onProgress: setProgress });
      const vid = await uploadFile(new File([blob], `previz-${s.id}.${mime.includes("mp4") ? "mp4" : "webm"}`, { type: mime }), "video");
      const img = await uploadFile(dataUrlToFile(firstFrame, `frame-${s.id}.jpg`), "image");
      const shot: Capture = { previzUrl: vid.url, frameUrl: img.url, previzKey: key, previzH264: h264 };
      saveSegment(s.id, shot);
      return shot;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Capture failed", "error");
      return null;
    } finally {
      setBusy(null);
    }
  };
  /** Captured, and the animatic has not changed since. */
  const isCaptured = (s: RenderSegment) => !!s.previzUrl && !!s.frameUrl && s.previzKey === previzKey(project, s);

  // Characters, the set picture nearest each shot's camera, the beat/shot look and the style frame.
  const references = (s: RenderSegment) => segmentReferences(latest(), s);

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
      }, { track: false });
    return refs.map((r) => ({ ...r, url: copies.get(r.url) ?? r.url }));
  };

  /** Everyone in this sequence who has no character sheet yet. */
  const noSheet = (s: RenderSegment) => {
    const names = collectSegment(latest(), s).characters.map((c) => c.name);
    return latest().characters.filter((c) => names.includes(c.name) && !sheetPicture(c));
  };
  const addSheets = async (s: RenderSegment) => {
    for (const c of canDraw() ? noSheet(s) : []) {
      setBusy(`sheet:${c.name}`);
      const url = await drawSheet(latest(), c);
      update(project.id, (d) => setView(d.characters.find((x) => x.id === c.id)!, SHEET, "Front", url, "generated"), { track: false });
    }
  };
  /** Film the opening if needed, then have it drawn over. The user can look at it before paying for video. */
  const makeOpening = async (target: RenderSegment): Promise<RenderSegment | null> => {
    let s = target;
    if (!isCaptured(s)) {
      const shot = await capturePreviz(s);
      if (!shot) return null;
      s = { ...s, ...shot };
    }
    try {
      await addSheets(s);
      setBusy(`opening:${s.id}`);
      const patch = { openingUrl: await drawOpening(latest(), s), openingKey: openingKey(latest(), s) };
      saveSegment(s.id, patch);
      return { ...s, ...patch };
    } catch (e) {
      toast(e instanceof Error ? e.message : "The opening frame could not be drawn.", "error");
      return null;
    } finally {
      setBusy(null);
    }
  };

  const generate = async (target: RenderSegment): Promise<boolean> => {
    let s = target;
    // The animatic is filmed when it is needed: the first time, and again after it was changed.
    const words = videoMode === "words";
    if (!words && project.engine === "scenes" && beatSpans(project).some((b) => !b.beat.scene && b.start < s.end - 0.01 && b.end > s.start + 0.01)) {
      toast("A beat in this sequence has no scene yet. Build it in Direct, or generate from words only.", "error");
      return false;
    }
    if (!words && !isCaptured(s)) {
      const shot = await capturePreviz(s);
      if (!shot) return false;
      s = { ...s, ...shot };
    }
    const jumps = cameraJumps(latest(), s);
    if (jumps.length && videoMode === "reference") {
      toast(`The camera jumps inside beat ${jumps.join(" and ")}, and the video would copy that. Rebuild it in Direct first. Nothing was sent and no credits were used.`, "error");
      return false;
    }
    if (videoMode === "reference" && genInfo.video && genInfo.provider === "minimax" && s.previzH264 === false) {
      toast("This browser can't film the animatic in the format MiniMax takes (H.264), so nothing was sent and no credits were used. Open the project in Safari or Chrome, or use First frame or Words only.", "error");
      return false;
    }
    if (videoMode === "frame" && canDraw() && !openingReady(latest(), s)) {
      const drawn = await makeOpening(s);
      if (!drawn) return false;
      s = drawn;
    }
    try {
      if (videoMode !== "frame") await addSheets(s);
      setBusy(`gen:${s.id}`);
      // Providers fetch only uploaded media. The previz frame leads the pictures when the model can't take the previz video.
      const uploaded = (u?: string) => !!u && u.startsWith("/media/");
      const frameMode = videoMode === "frame";
      if (!words && (!uploaded(s.frameUrl) || !uploaded(s.previzUrl))) throw new Error("The animatic could not be uploaded, so nothing was sent and no credits were used. Check that storage is set up.");
      const drawn = frameMode && openingReady(latest(), s) && uploaded(s.openingUrl);
      const sendVideo = !words && !frameMode && !!genInfo.video;
      // The prompt names the pictures in the order they are sent, so build that list once.
      const frame: PromptRef[] = !words && !sendVideo && uploaded(s.frameUrl) ? [{ label: "Previz frame", url: drawn ? s.openingUrl! : s.frameUrl!, kind: "frame" }] : [];
      const sent = frameMode ? frame : [...frame, ...(await adoptBundled(references(s))).filter((r) => uploaded(r.url))].filter((r, i, arr) => arr.findIndex((x) => x.url === r.url) === i).slice(0, genInfo.images);
      const r = await api<{ job: VideoJob }>("/api/video/generate", {
        projectId: project.id,
        segmentId: s.id,
        option: genModel,
        seconds: clipSeconds(s.end - s.start),
        aspect: project.aspect,
        prompt: compilePrompt(latest(), s, genInfo.prompt, { refs: sent, video: sendVideo, frame: frameMode, drawn, words, limit: promptLimit(genInfo.family) - 24 * genInfo.images - 100 }),
        mode: videoMode,
        previzUrl: sendVideo ? s.previzUrl : undefined,
        referenceImageUrls: sent.map((r) => r.url),
        // One key per segment + model + content: a double tap never pays twice.
        requestKey: `${s.id}-${genModel}-${videoMode[0]}-${Math.round(s.start * 10)}-${Math.round(s.end * 10)}-${s.previzUrl?.slice(-12) ?? "np"}-${Date.now().toString(36).slice(0, -3)}`.replace(/[^\w-]/g, "_").slice(0, 128),
      });
      saveSegment(s.id, { job: r.job });
      if (r.job.status === "failed") toast(`${genInfo.label} refused the request. Credits refunded. ${r.job.error ?? ""}`, "error");
      else if (r.job.status === "needs_review") toast(r.job.error ?? "Submission could not be confirmed. Check the provider dashboard before retrying.", "error");
      else toast(`Rendering with ${genInfo.label}: ${r.job.credits} credits. It takes the animatic's place when it's done.`, "success");
      loadLibrary();
      return r.job.status !== "failed" && r.job.status !== "needs_review";
    } catch (e) {
      toast(e instanceof Error ? e.message : "Generation failed", "error");
      return false;
    } finally {
      setBusy(null);
    }
  };

  /** One sequence after another. The first problem stops the rest, so it cannot repeat and cost more. */
  const generateAll = async (list: RenderSegment[]) => {
    setPanel(null);
    for (let i = 0; i < list.length; i++) {
      setBatch(list.length > 1 ? { at: i + 1, of: list.length } : null);
      if (!(await generate(list[i]))) {
        if (i < list.length - 1) toast(`Stopped. ${list.length - 1 - i} more sequence${list.length - i > 2 ? "s were" : " was"} not sent.`, "error");
        break;
      }
    }
    setBatch(null);
  };

  const addTitle = (style: TextItem["style"]) => {
    const start = Math.min(t, Math.max(0, duration - 0.5));
    const o = newOverlay(style, start, Math.min(duration, start + 3));
    update(project.id, (d) => {
      d.overlays.push(o);
      d.overlaysHidden = undefined;
    });
    setLayer("titles");
    setSel({ kind: "text", id: o.id });
    setPanel("text");
    // The entrance starts invisible: move the playhead to where the new title is fully on screen.
    setT(Math.min(o.end - 0.05, o.start + 0.6));
  };
  const removeTitle = (id: string) => {
    update(project.id, (d) => editOverlay(d, id, () => false));
    setSel(null);
    setPanel(null);
  };

  const addMusic = async (file: File) => {
    try {
      const { url, local } = await uploadFile(file, "audio");
      const id = uid("mu");
      update(project.id, (d) => (d.render.music ??= []).push({ id, start: 0, end: duration, name: file.name.replace(/\.[^.]+$/, ""), url, volume: 0.6 }));
      setSel({ kind: "music", id });
      if (local && file.size >= 4 * 1024 * 1024) toast("Large music files stay on this device until storage is set up.");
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
      const { blob, mime } = await recordPreview({ container: player.current, from: 0, to: duration, width: 1080, aspect: aspectRatio(project), overlays: project.overlaysHidden ? [] : titles, audio: true, onProgress: setProgress });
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
    const payload = { app: "frontyr.ai", exportedAt: new Date().toISOString(), project: { id: project.id, title: project.title, aspect: project.aspect, style: project.style, characters: project.characters, environments: project.environments }, overlays: titles, music, segments: segments.map((s) => ({ ...s, data: collectSegment(project, s), prompt: compilePrompt(project, s, model) })) };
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
    ...titles.map((x) => ({ id: x.id, lane: "titles", start: x.start, end: x.end, label: x.content.type === "text" ? x.content.text.replace(/\s+/g, " ") : overlayName(x), color: x.content.color === "#ffffff" ? "#9aa58f" : x.content.color, editable: true })),
    ...segments.map((s, i) => {
      const name = `${i + 1}. ${project.timeline.beats.find((b) => b.id === s.beatId)?.title ?? ""}`;
      return {
        id: s.id,
        lane: "video",
        start: s.start,
        end: s.end,
        label: pending(s) ? `${name} · generating ${elapsed(s.job!.createdAt)}` : s.videoUrl ? name : `${name} · animatic`,
        color: s.videoUrl ? "#7ab82b" : "#c3cbb9",
        striped: !s.videoUrl,
        thumb: s.frameUrl,
        badge: pending(s) ? <CircleNotch weight="bold" className="size-3.5 shrink-0 animate-spin" /> : s.videoUrl ? <Check weight="bold" className="size-3.5 shrink-0 text-brand-700" /> : null,
      };
    }),
    ...music.map((m) => ({ id: m.id, lane: "music", start: m.start, end: m.end, label: m.name, color: "#64748b", editable: true })),
  ];
  // Top of the stack first, as it is seen.
  const lanes = [
    { id: "titles", label: "Titles", icon: TextAa, onAdd: () => addTitle("title") },
    { id: "video", label: "Video", icon: FilmStrip, height: 54 },
    { id: "music", label: "Music", icon: MusicNotes, onAdd: () => musicInput.current?.click() },
  ];

  /* ── Tools ── */
  const todo = segments.filter((s) => !s.videoUrl && !pending(s));
  // What the Generate panel acts on: the selected sequence, or every one that has no video yet.
  const wanted = seg ? [seg] : todo;
  const tooLong = wanted.filter((s) => s.end - s.start > MAX_CLIP_SECONDS + 0.05);
  const targets = wanted.filter((s) => !tooLong.includes(s) && !pending(s));
  const costOf = (id: VideoOptionId, mode: VideoMode) => targets.reduce((n, s) => n + Math.ceil(perSecond(id, mode) * clipSeconds(s.end - s.start) - 1e-9), 0);
  const cost = costOf(genModel, videoMode);
  // Pictures the app will draw first, each once however many sequences need it.
  const sheetsToDraw = canDraw() ? new Set(targets.flatMap((s) => noSheet(s).map((c) => c.id))).size : 0;
  const openingsToDraw = canDraw() && videoMode === "frame" ? targets.filter((s) => !isCaptured(s) || !openingReady(project, s)).length : 0;
  const pictureCost = (sheetsToDraw + openingsToDraw) * drawCost();
  const seconds = targets.reduce((n, s) => n + clipSeconds(s.end - s.start), 0);

  let tools: Tool[];
  if (seg) {
    tools = [
      { id: "gen", label: seg.videoUrl ? "Generate again" : "Generate", icon: MagicWand, active: panel === "generate", disabled: !!busy, onClick: () => toggle("generate") },
      { id: "prompt", label: "Prompt", icon: FilmSlate, active: panel === "prompt", onClick: () => toggle("prompt") },
      { id: "library", label: "Library", icon: Stack, active: panel === "library", onClick: () => (loadLibrary(), toggle("library")) },
      { id: "replace", label: "Upload", icon: UploadSimple, onClick: () => videoInput.current?.click() },
      ...(seg.videoUrl ? [{ id: "rm", label: "Use animatic", icon: Trash, danger: true, onClick: () => saveSegment(seg.id, { videoUrl: undefined }) } as Tool] : []),
    ];
  } else if (text) {
    tools = [
      { id: "edit", label: "Edit", icon: TextAa, active: panel === "text", onClick: () => toggle("text") },
      { id: "dup", label: "Duplicate", icon: Copy, onClick: () => update(project.id, (d) => copyOverlay(d, text.id)) },
      { id: "del", label: "Delete", icon: Trash, danger: true, onClick: () => removeTitle(text.id) },
    ];
  } else if (track) {
    tools = [
      { id: "vol", label: "Volume", icon: SpeakerHigh, active: panel === "volume", onClick: () => toggle("volume") },
      { id: "rep", label: "Replace", icon: ArrowsClockwise, onClick: () => (update(project.id, (d) => void (d.render.music = (d.render.music ?? []).filter((x) => x.id !== track.id))), musicInput.current?.click()) },
      { id: "del", label: "Delete", icon: Trash, danger: true, onClick: () => (update(project.id, (d) => void (d.render.music = (d.render.music ?? []).filter((x) => x.id !== track.id))), setSel(null), setPanel(null)) },
    ];
  } else if (layer === "titles") {
    tools = [
      { id: "title", label: "Title", icon: TextAa, onClick: () => addTitle("title") },
      { id: "caption", label: "Caption", icon: ClosedCaptioning, onClick: () => addTitle("caption") },
      { id: "label", label: "Label", icon: Tag, onClick: () => addTitle("label") },
      { id: "show", label: project.overlaysHidden ? "Show layer" : "Hide layer", icon: project.overlaysHidden ? EyeSlash : Eye, active: !!project.overlaysHidden, onClick: () => update(project.id, (d) => void (d.overlaysHidden = d.overlaysHidden ? undefined : true)) },
    ];
  } else {
    tools = [
      { id: "gen", label: "Generate", icon: MagicWand, active: panel === "generate", disabled: !!busy || !todo.length, onClick: () => toggle("generate") },
      { id: "library", label: "Library", icon: Stack, active: panel === "library", onClick: () => (loadLibrary(), toggle("library")) },
      { id: "music", label: "Music", icon: MusicNotes, onClick: () => musicInput.current?.click() },
      { id: "chunk", label: "Length", icon: FilmStrip, active: panel === "chunk", onClick: () => toggle("chunk") },
      { id: "style", label: "Prompt style", icon: VideoCamera, active: panel === "style", onClick: () => toggle("style") },
      { id: "pack", label: "Prompt pack", icon: DownloadSimple, onClick: downloadPack },
    ];
  }

  const panelTitle: Record<string, string> = { generate: seg ? "Generate this sequence" : "Generate the video", prompt: "Prompt", chunk: "Sequence length", style: "Prompt style", text: text ? overlayName(text) : "Title", volume: "Music volume", export: "Export ready", library: "Library" };
  const ready = segments.filter((s) => s.videoUrl).length;
  const allReady = ready === segments.length && segments.length > 0;
  const capturing = !!busy?.startsWith("previz:");

  return (
    <div className="flex h-dvh flex-col bg-background">
      <input ref={musicInput} type="file" accept="audio/*" className="hidden" onChange={(e) => e.target.files?.[0] && addMusic(e.target.files[0])} />
      <input ref={videoInput} type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => e.target.files?.[0] && replaceVideo(e.target.files[0])} />

      <header className="flex items-center gap-2 px-3 pb-2 pt-[max(env(safe-area-inset-top),10px)]">
        <button onClick={onClose} aria-label="Close the Video stage" className="grid size-10 shrink-0 place-items-center rounded-full bg-white shadow-sm active:scale-90">
          <X weight="bold" className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[15px] font-extrabold leading-tight">Video</h1>
          <p className="truncate text-[11px] font-semibold text-muted-foreground">{credits.balance ?? "—"} credits</p>
        </div>
        <HistoryControls project={project} disabled={!!busy} />
        {/* Export is the main button once every sequence is there; until then, Generate is. */}
        <Button variant={allReady ? "primary" : "secondary"} className="h-10 rounded-full px-3.5 font-extrabold" disabled={!!busy} onClick={doExport}>
          <Export weight="fill" /> Export
        </Button>
      </header>

      <div className="relative mx-2 h-[50dvh] shrink-0 overflow-hidden rounded-[26px] bg-[#1b2413]">
        <SequencePlayer ref={player} project={project} segments={segments} forcePreviz={capturing} selectedOverlay={text?.id} onMoveOverlay={(id, offset) => patchTitle(id, (x) => void (x.pin.offset = offset))} />
        {busy ? (
          <div className="absolute inset-x-6 top-4 rounded-2xl bg-black/70 p-2.5 backdrop-blur" role="status">
            <div className="h-2 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-brand-gradient transition-all" style={{ width: `${Math.round((/^(gen|sheet|opening):/.test(busy) ? 1 : progress) * 100)}%` }} />
            </div>
            <p className="pt-1.5 text-center text-xs font-bold text-white">
              {batch ? `Sequence ${batch.at} of ${batch.of}: ` : ""}
              {busy === "export" ? "Exporting in real time" : capturing ? "filming the animatic" : busy.startsWith("sheet:") ? `drawing ${busy.slice(6)}'s character sheet` : busy.startsWith("opening:") ? "drawing the opening frame" : "sending it to the video model"}
            </p>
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

      {/* The two layers: tapping one shows its tools */}
      <div className="flex gap-1.5 px-2 pt-2" role="tablist" aria-label="Layers">
        {(
          [
            { id: "video", label: "Video", note: `${ready} of ${segments.length} generated${running.length ? `, ${running.length} running` : ""}`, icon: FilmStrip },
            { id: "titles", label: "Titles", note: project.overlaysHidden ? "Hidden" : `${titles.length} on top`, icon: TextAa },
          ] as const
        ).map((l) => (
          <button
            key={l.id}
            role="tab"
            aria-selected={layer === l.id}
            onClick={() => (setLayer(l.id), setSel(null), setPanel(null))}
            className={cn("flex h-12 flex-1 items-center gap-2.5 rounded-2xl px-3 text-left transition", layer === l.id ? "bg-brand-100 text-brand-800" : "bg-white text-foreground/80")}
          >
            <l.icon weight="fill" className="size-5 shrink-0" />
            <span className="min-w-0">
              <span className="block text-[13px] font-extrabold leading-tight">{l.label}</span>
              <span className="block truncate text-[11px] font-medium">{l.note}</span>
            </span>
          </button>
        ))}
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
            setSel(it ? { kind: it.lane === "video" ? "seg" : it.lane === "titles" ? "text" : "music", id } : null);
            setLayer(it?.lane === "titles" ? "titles" : "video");
          }}
          onMove={(id, s, e) => {
            if (titles.some((x) => x.id === id)) patchTitle(id, (x) => ((x.start = s), (x.end = Math.min(duration, e))));
            else patchMusic(id, (x) => ((x.start = s), (x.end = e)));
          }}
        />
        <ToolPanel open={!!panel} title={panel ? panelTitle[panel] : ""} onClose={() => setPanel(null)}>
          {panel === "generate" ? (
            <div className="space-y-3">
              <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 py-1">
                {offered.map((id) => {
                  const m = VIDEO_OPTIONS[id];
                  const on = genModel === id;
                  return (
                    <button key={id} onClick={() => update(project.id, (d) => void (d.render.genModel = id))} aria-pressed={on} className={cn("w-[150px] shrink-0 snap-start rounded-[18px] p-3 text-left transition", on ? "bg-brand-100 text-brand-900 ring-2 ring-brand-500" : "bg-muted")}>
                      <span className="block text-[14px] font-extrabold leading-tight">{m.label}</span>
                      <span className="mt-0.5 block text-[11px]">
                        {m.resolution} · {costOf(id, supports(id, videoMode) ? videoMode : "reference")} credits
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
                    options={modes.map((m) => ({ value: m as VideoMode, label: `${{ reference: "Animatic", frame: "First frame", words: "Words only" }[m]} · ${costOf(genModel, m)}` }))}
                  />
                  <p className="text-[11px] leading-snug text-muted-foreground">
                    {videoMode === "words"
                      ? "Nothing of the animatic is sent. The prompt describes every action, time, position and camera move, and your pictures give the look. The model has the most freedom."
                      : videoMode === "frame"
                      ? "Half the credits: the model starts on the animatic's first frame and follows the written blocking and acting. Best for single-shot clips."
                      : "The model follows the animatic's motion, cuts and timing, and takes the look from your pictures."}
                  </p>
                </div>
              ) : null}
              {seg ? (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-muted-foreground">Sent with the prompt</p>
                  <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                    {videoMode === "words" ? null : <Attachment label="Animatic" url={seg.frameUrl} hint={isCaptured(seg) ? "ready" : "filmed when you generate"} icon={<Record weight="fill" className="size-5" />} />}
                    {(videoMode === "frame" ? [] : references(seg)).map((r) => (
                      <Attachment key={r.label} label={r.label} url={r.url} hint="picture" icon={<ImageIcon weight="fill" className="size-5" />} />
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">Shots: {shotsInRange(project, seg.start, seg.end).map((sh) => `${sh.shotId} ${project.engine === "scenes" ? sh.label : shotLabel(sh.params)}`).join(", ")}</p>
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">Frontyr films the animatic for each sequence, then sends it with its prompt and your pictures. Filming runs in real time, so keep this screen open. Titles are never sent.</p>
              )}
              {seg && videoMode === "frame" && canDraw() ? (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-muted-foreground">Opening frame</p>
                  {openingReady(project, seg) ? (
                    <Attachment label="Opening frame" url={seg.openingUrl} hint="tap to see it large" icon={<ImageIcon weight="fill" className="size-5" />} />
                  ) : null}
                  <Button variant="secondary" className="w-full" disabled={!!busy} onClick={() => makeOpening(seg)}>
                    <ImageIcon weight="fill" /> {busy?.startsWith("opening:") ? "Drawing…" : `${openingReady(project, seg) ? "Draw it again" : "Draw it over the block-out"} · ${(1 + sheetsToDraw) * drawCost()} credits`}
                  </Button>
                </div>
              ) : null}
              {pictureCost ? <p className="text-xs text-muted-foreground">Includes {pictureCost} for pictures drawn first: {[sheetsToDraw ? `${sheetsToDraw} character sheet${sheetsToDraw > 1 ? "s" : ""}` : "", openingsToDraw ? `${openingsToDraw} opening frame${openingsToDraw > 1 ? "s" : ""}` : ""].filter(Boolean).join(" and ")}.</p> : null}
              {seg?.job?.status === "failed" || seg?.job?.status === "cancelled" ? <p className="rounded-xl bg-red-50 p-2 text-xs font-semibold text-red-600">Last attempt {seg.job.status}: {seg.job.error}. Credits were refunded.</p> : null}
              {seg?.job?.status === "needs_review" ? <p className="rounded-xl bg-amber-50 p-2 text-xs font-semibold text-amber-700">{seg.job.error} The {seg.job.credits} credits are held until it is checked.</p> : null}
              {tooLong.length ? <p className="rounded-xl bg-amber-50 p-2 text-xs font-semibold text-amber-700">{seg ? "This sequence is" : `${tooLong.length} of these are`} longer than {MAX_CLIP_SECONDS}s, the most a video model takes. Set the sequence length to 10s or 15s.</p> : null}
              {credits.video && credits.balance !== null && cost + pictureCost > credits.balance ? <p className="text-center text-xs font-semibold text-amber-700">You have {credits.balance} credits. The sequences they cover are sent first, then it stops.</p> : null}
              {!credits.video ? <p className="text-center text-[11px] text-muted-foreground">Generating needs a signed-in account, storage and a video model key on the server. Until then, copy the prompt or upload your own video.</p> : null}
              {/* Always in reach, however long the panel is */}
              <div className="sticky -bottom-4 -mx-4 bg-white px-4 pb-4 pt-2">
                <Button variant="primary" size="lg" className="w-full" disabled={!!busy || !targets.length || !credits.video} onClick={() => generateAll(targets)}>
                  {seg && pending(seg) ? <CircleNotch weight="bold" className="animate-spin" /> : <MagicWand weight="fill" />}
                  {seg && pending(seg) ? "Generating…" : `Generate ${seconds}s · ${cost + pictureCost} credits`}
                </Button>
              </div>
            </div>
          ) : null}
          {panel === "library" ? (
            <div className="max-h-[42dvh] space-y-2 overflow-y-auto">
              {!library ? (
                <p className="text-sm font-bold text-muted-foreground">Loading your videos…</p>
              ) : library.length === 0 ? (
                <p className="text-sm font-bold text-muted-foreground">Nothing generated yet.</p>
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
                          {i >= 0 ? `${i + 1}. ${project.timeline.beats.find((b) => b.id === target.beatId)?.title ?? ""}` : "Sequence no longer in the cut"}
                        </p>
                        <p className="truncate text-[11px] font-bold text-muted-foreground">
                          {VIDEO_OPTIONS[videoOption(j.model)].label} · {j.credits} cr · {new Date(j.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </p>
                        <p className={cn("text-[11px] font-extrabold", j.status === "succeeded" || busyJob ? "text-brand-700" : "text-red-600")}>
                          {busyJob ? `Generating · ${elapsed(j.createdAt)}` : j.status === "succeeded" ? "Done" : `${j.status}${j.refunded ? " · refunded" : ""}${j.error ? ` · ${j.error}` : ""}`}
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
                  <Chip key={m.id} active={model === m.id} onClick={() => update(project.id, (d) => void (d.render.model = m.id))}>
                    {m.label}
                  </Chip>
                ))}
              </div>
              <pre className="max-h-[30dvh] overflow-auto whitespace-pre-wrap rounded-2xl bg-[#16210c] p-3 font-mono text-[11px] leading-relaxed text-brand-50">{compilePrompt(project, seg, model, { words: videoMode === "words" })}</pre>
              <Button variant="secondary" className="w-full" onClick={() => navigator.clipboard.writeText(compilePrompt(project, seg, model, { words: videoMode === "words" })).then(() => toast("Prompt copied", "success"))}>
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
                <Chip key={m.id} className="h-10" active={model === m.id} onClick={() => update(project.id, (d) => void (d.render.model = m.id))}>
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
          {panel === "text" && text ? <OverlayPanel clip={text} onChange={(fn) => patchTitle(text.id, fn)} /> : null}
          {panel === "volume" && track ? (
            <label className="flex items-center gap-3 text-sm font-extrabold">
              <SpeakerHigh weight="fill" className="size-5 text-[#3d4735]" />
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

function Attachment({ label, url, hint, icon }: { label: string; url?: string; hint: string; icon: React.ReactNode }) {
  const [big, setBig] = useState(false);
  return (
    <>
    <button type="button" disabled={!url} onClick={() => setBig(true)} aria-label={`See ${label} large`} className="w-28 shrink-0 overflow-hidden rounded-[16px] bg-muted text-left">
      <div className="grid h-16 place-items-center text-muted-foreground">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          icon
        )}
      </div>
      <p className="truncate px-2 pt-1 text-[11px] font-bold">{label}</p>
      <p className="px-2 pb-1.5 text-[10.5px] leading-tight text-muted-foreground">{hint}</p>
    </button>
      <Sheet open={big} onClose={() => setBig(false)} title={label}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={label} className="mx-auto max-h-[70dvh] w-full rounded-2xl object-contain" />
      </Sheet>
    </>
  );
}
