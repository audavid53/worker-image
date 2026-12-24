// Video models Frontyr can render with, shared by the server and the browser (no secrets here).
// MiniMax H3 goes to MiniMax directly; Seedance 2.0 and Wan 3.0 go to WaveSpeed; the rest to Replicate.
// Credits are priced at 25 per US dollar of provider cost, exactly (fractions allowed; a job rounds up
// once): `creditsPerSecond` covers the output plus the billed block-out video (reference mode);
// `frame.creditsPerSecond` is the cheaper first-frame mode, where only the output is billed. What each model takes, so the studio only sends what it uses:
//  - video "edit": the previz is re-rendered (cuts, camera and timing kept); "reference": it guides motion;
//  - people false: the model refuses reference pictures of real people;
//  - images: how many reference pictures it takes.
export type VideoFamily = "minimax" | "seedance" | "omni" | "h3lite" | "pruna" | "kling" | "ws-seedance" | "ws-seedance-i2v" | "ws-wan" | "ws-wan-i2v";
export type VideoProvider = "minimax" | "replicate" | "wavespeed";

export interface VideoOptionInfo {
  family: VideoFamily;
  provider: VideoProvider;
  model: string;
  label: string;
  note: string;
  resolution: string;
  creditsPerSecond: number;
  video?: "edit" | "reference";
  people?: boolean;
  images: number;
  /** Prompt style used by lib/render.ts compilePrompt. */
  prompt: "minimax" | "seedance" | "generic" | "kling";
  color: string;
  /** First-frame mode: start from the block-out's first frame instead of sending the block-out video. */
  frame?: { model?: string; creditsPerSecond: number };
}

/** words: nothing of the animatic is sent; the prompt (and pictures) carry it. */
export type VideoMode = "reference" | "frame" | "words";

export const VIDEO_OPTIONS = {
  // MiniMax direct. Lite (MiniMax's own) and NC (hosted by a MiniMax partner) are the cheapest that
  // follow the block-out video; per output second: Lite 480P $0.025 / 768P $0.04, NC $0.022 / $0.03.
  "h3-lite-480": { family: "minimax", provider: "minimax", model: "MiniMax-H3-Lite", label: "MiniMax H3 Lite", note: "Cheapest good draft: block-out and pictures as references", resolution: "480P", creditsPerSecond: 1.25, video: "reference", images: 9, prompt: "minimax", color: "#a48bf8", frame: { creditsPerSecond: 0.625 } },
  "h3-nc-480": { family: "minimax", provider: "minimax", model: "MiniMax-H3-NC", label: "MiniMax H3 NC", note: "Lowest price, run by a MiniMax partner: block-out and pictures as references", resolution: "480P", creditsPerSecond: 1.1, video: "reference", images: 9, prompt: "minimax", color: "#c4b5fd", frame: { creditsPerSecond: 0.55 } },
  "h3-lite-768": { family: "minimax", provider: "minimax", model: "MiniMax-H3-Lite", label: "MiniMax H3 Lite HD", note: "Sharper draft: block-out and pictures as references", resolution: "768P", creditsPerSecond: 2, video: "reference", images: 9, prompt: "minimax", color: "#8b6cf6", frame: { creditsPerSecond: 1 } },
  "h3-nc-768": { family: "minimax", provider: "minimax", model: "MiniMax-H3-NC", label: "MiniMax H3 NC HD", note: "Run by a MiniMax partner: block-out and pictures as references", resolution: "768P", creditsPerSecond: 1.5, video: "reference", images: 9, prompt: "minimax", color: "#b39dfb", frame: { creditsPerSecond: 0.75 } },
  "h3-768": { family: "minimax", provider: "minimax", model: "MiniMax-H3", label: "MiniMax H3", note: "Strongest character likeness: block-out and pictures as references", resolution: "768P", creditsPerSecond: 4, video: "reference", images: 9, prompt: "minimax", color: "#7c5cf0", frame: { creditsPerSecond: 2 } },
  "h3-2k": { family: "minimax", provider: "minimax", model: "MiniMax-H3", label: "MiniMax H3 2K", note: "Highest detail: block-out and pictures as references", resolution: "2K", creditsPerSecond: 6.5, video: "reference", images: 9, prompt: "minimax", color: "#6d4ee0", frame: { creditsPerSecond: 3.25 } },
  // WaveSpeed: reference-to-video takes the block-out as @Video and the pictures as @Image.
  "wan3-480": { family: "ws-wan", provider: "wavespeed", model: "alibaba/wan-3.0/reference-to-video", label: "Wan 3.0", note: "Block-out and pictures as references, with sound", resolution: "480p", creditsPerSecond: 2.5, video: "reference", images: 9, prompt: "seedance", color: "#f97316", frame: { model: "alibaba/wan-3.0/image-to-video", creditsPerSecond: 1.25 } },
  "wan3-720": { family: "ws-wan", provider: "wavespeed", model: "alibaba/wan-3.0/reference-to-video", label: "Wan 3.0 HD", note: "Block-out and pictures as references, with sound", resolution: "720p", creditsPerSecond: 5, video: "reference", images: 9, prompt: "seedance", color: "#ea580c", frame: { model: "alibaba/wan-3.0/image-to-video", creditsPerSecond: 2.5 } },
  "ws-seedance-mini-480": { family: "ws-seedance", provider: "wavespeed", model: "bytedance/seedance-2.0-mini/reference-to-video", label: "Seedance 2.0 Mini", note: "Half the price of Seedance 2.0: block-out and pictures as references, with sound", resolution: "480p", creditsPerSecond: 3, video: "reference", people: false, images: 9, prompt: "seedance", color: "#5eead4" },
  "ws-seedance-480": { family: "ws-seedance", provider: "wavespeed", model: "bytedance/seedance-2.0/reference-to-video", label: "Seedance 2.0", note: "Premium motion: block-out and pictures as references, with sound. No real people in pictures", resolution: "480p", creditsPerSecond: 6, video: "reference", people: false, images: 9, prompt: "seedance", color: "#14b8a6", frame: { model: "bytedance/seedance-2.0/image-to-video", creditsPerSecond: 3 } },
  "ws-seedance-720": { family: "ws-seedance", provider: "wavespeed", model: "bytedance/seedance-2.0/reference-to-video", label: "Seedance 2.0 HD", note: "Premium motion: block-out and pictures as references, with sound. No real people in pictures", resolution: "720p", creditsPerSecond: 12, video: "reference", people: false, images: 9, prompt: "seedance", color: "#0d9488", frame: { model: "bytedance/seedance-2.0/image-to-video", creditsPerSecond: 6 } },
  "ws-seedance-fast-480": { family: "ws-seedance-i2v", provider: "wavespeed", model: "bytedance/seedance-2.0-fast/image-to-video", label: "Seedance 2.0 Fast", note: "Starts from the block-out first frame; motion comes from the words", resolution: "480p", creditsPerSecond: 2.5, video: undefined, images: 1, prompt: "seedance", color: "#2dd4bf" },
  // Replicate (only when REPLICATE_API_TOKEN is set).
  "seedance-fast-480": { family: "seedance", provider: "replicate", model: "bytedance/seedance-2.0-fast", label: "Seedance 2.0 Fast (Replicate)", note: "Draft with sound. No real people in pictures", resolution: "480p", creditsPerSecond: 4, video: "reference", people: false, images: 9, prompt: "seedance", color: "#16b8a6" },
  "h3-lite-768-rep": { family: "h3lite", provider: "replicate", model: "minimax/h3-lite", label: "MiniMax H3 Lite (Replicate)", note: "Block-out and pictures as references", resolution: "768P", creditsPerSecond: 4, video: "reference", images: 9, prompt: "minimax", color: "#a48bf8" },
  "omni-flash-720": { family: "omni", provider: "replicate", model: "google/gemini-omni-1.2-flash", label: "Gemini Omni Flash", note: "Re-renders the previz itself: keeps its cuts and camera. People come from the words", resolution: "720p", creditsPerSecond: 4, video: "edit", images: 6, prompt: "generic", color: "#4f8df5" },
  "pruna-ref-768": { family: "pruna", provider: "replicate", model: "prunaai/p-video-2-pro-reference", label: "H3 Reference", note: "Previz and pictures as references", resolution: "768p", creditsPerSecond: 4, video: "reference", images: 9, prompt: "minimax", color: "#c77dff" },
  "kling-flash-720": { family: "kling", provider: "replicate", model: "kwaivgi/kling-v4-flash", label: "Kling 4 Flash", note: "Camera and motion from the previz, with sound", resolution: "720p", creditsPerSecond: 8, video: "reference", images: 9, prompt: "kling", color: "#f5a524" },
  "seedance-fast-720": { family: "seedance", provider: "replicate", model: "bytedance/seedance-2.0-fast", label: "Seedance 2.0 Fast HD", note: "Balanced detail, with sound. No real people in pictures", resolution: "720p", creditsPerSecond: 8, video: "reference", people: false, images: 9, prompt: "seedance", color: "#11a090" },
  "seedance-720": { family: "seedance", provider: "replicate", model: "bytedance/seedance-2.0", label: "Seedance 2.0", note: "Quality render, with sound. No real people in pictures", resolution: "720p", creditsPerSecond: 12, video: "reference", people: false, images: 9, prompt: "seedance", color: "#0c8577" },
} as const satisfies Record<string, VideoOptionInfo>;

export type VideoOptionId = keyof typeof VIDEO_OPTIONS;
export const VIDEO_OPTION_IDS = Object.keys(VIDEO_OPTIONS) as [VideoOptionId, ...VideoOptionId[]];
export const DEFAULT_VIDEO_OPTION: VideoOptionId = "h3-lite-480";

/** Credits per second for an option in a mode (first frame is half price where the option offers it). */
export function perSecond(id: VideoOptionId, mode: VideoMode = "reference"): number {
  const o: VideoOptionInfo = VIDEO_OPTIONS[id];
  // Without the block-out video only the output is billed, which is the first-frame price where there is one.
  return mode !== "reference" && o.frame ? o.frame.creditsPerSecond : o.creditsPerSecond;
}

/** Whether an option can run in a mode. Every option runs in the normal mode (frame-only models start from the first picture); first-frame mode needs a frame model. */
export function supports(id: VideoOptionId, mode: VideoMode): boolean {
  const o: VideoOptionInfo = VIDEO_OPTIONS[id];
  // An option that re-renders the previz itself has nothing to work on without it.
  if (mode === "words") return o.video === "reference";
  return mode === "frame" ? !!o.frame || !o.video : true;
}

/** The longest prompt an option takes, in characters. */
const PROMPT_LIMIT: Partial<Record<VideoFamily, number>> = { minimax: 7000, kling: 12000 };
export const promptLimit = (family: VideoFamily) => PROMPT_LIMIT[family] ?? 4000;

/** Providers render 4–15 s per clip. */
export const MIN_CLIP_SECONDS = 4;
export const MAX_CLIP_SECONDS = 15;
export const clipSeconds = (seconds: number) => Math.min(MAX_CLIP_SECONDS, Math.max(MIN_CLIP_SECONDS, Math.round(seconds)));

/** Older projects stored "seedance" / "minimax"; map them onto a current option. */
export function videoOption(id: string | undefined): VideoOptionId {
  if (id && id in VIDEO_OPTIONS) return id as VideoOptionId;
  if (id === "seedance") return "seedance-fast-480";
  if (id === "wan3-i2v-480") return "wan3-480";
  if (id === "minimax") return "h3-768";
  return DEFAULT_VIDEO_OPTION;
}
