// Video models Frontyr can render with, shared by the server and the browser (no secrets here).
// MiniMax H3 goes to MiniMax directly; Seedance 2.0 and Wan 3.0 go to WaveSpeed; the rest to Replicate.
// Credits are priced at 25 per US dollar of provider cost (output plus the billed reference video). What each model takes, so the studio only sends what it uses:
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
}

export const VIDEO_OPTIONS = {
  // WaveSpeed: reference-to-video takes the previz as @Video and the pictures as @Image.
  "wan3-480": { family: "ws-wan", provider: "wavespeed", model: "alibaba/wan-3.0/reference-to-video", label: "Wan 3.0", note: "Cheapest: previz and pictures as references, with sound", resolution: "480p", creditsPerSecond: 3, video: "reference", images: 9, prompt: "seedance", color: "#f97316" },
  "wan3-720": { family: "ws-wan", provider: "wavespeed", model: "alibaba/wan-3.0/reference-to-video", label: "Wan 3.0 HD", note: "Previz and pictures as references, with sound", resolution: "720p", creditsPerSecond: 5, video: "reference", images: 9, prompt: "seedance", color: "#ea580c" },
  "wan3-i2v-480": { family: "ws-wan-i2v", provider: "wavespeed", model: "alibaba/wan-3.0/image-to-video", label: "Wan 3.0 Frame", note: "Cheapest of all: starts from the previz first frame; motion comes from the words", resolution: "480p", creditsPerSecond: 2, video: undefined, images: 1, prompt: "seedance", color: "#fb923c" },
  "ws-seedance-mini-480": { family: "ws-seedance", provider: "wavespeed", model: "bytedance/seedance-2.0-mini/reference-to-video", label: "Seedance 2.0 Mini", note: "Half the price of Seedance 2.0: previz and pictures as references, with sound", resolution: "480p", creditsPerSecond: 3, video: "reference", people: false, images: 9, prompt: "seedance", color: "#5eead4" },
  "ws-seedance-480": { family: "ws-seedance", provider: "wavespeed", model: "bytedance/seedance-2.0/reference-to-video", label: "Seedance 2.0", note: "Previz and pictures as references, with sound. No real people in pictures", resolution: "480p", creditsPerSecond: 6, video: "reference", people: false, images: 9, prompt: "seedance", color: "#14b8a6" },
  "ws-seedance-720": { family: "ws-seedance", provider: "wavespeed", model: "bytedance/seedance-2.0/reference-to-video", label: "Seedance 2.0 HD", note: "Previz and pictures as references, with sound. No real people in pictures", resolution: "720p", creditsPerSecond: 12, video: "reference", people: false, images: 9, prompt: "seedance", color: "#0d9488" },
  "ws-seedance-fast-480": { family: "ws-seedance-i2v", provider: "wavespeed", model: "bytedance/seedance-2.0-fast/image-to-video", label: "Seedance 2.0 Fast", note: "Starts from the previz first frame; motion comes from the words", resolution: "480p", creditsPerSecond: 3, video: undefined, images: 1, prompt: "seedance", color: "#2dd4bf" },
  "h3-768": { family: "minimax", provider: "minimax", model: "MiniMax-H3", label: "MiniMax H3", note: "Strong character likeness; previz and pictures as references", resolution: "768P", creditsPerSecond: 4, video: "reference", images: 9, prompt: "minimax", color: "#8b6cf6" },
  "seedance-fast-480": { family: "seedance", provider: "replicate", model: "bytedance/seedance-2.0-fast", label: "Seedance 2.0 Fast", note: "Cheapest draft, with sound. No real people in pictures", resolution: "480p", creditsPerSecond: 4, video: "reference", people: false, images: 9, prompt: "seedance", color: "#16b8a6" },
  "h3-lite-768": { family: "h3lite", provider: "replicate", model: "minimax/h3-lite", label: "MiniMax H3 Lite", note: "Previz and pictures as references", resolution: "768P", creditsPerSecond: 4, video: "reference", images: 9, prompt: "minimax", color: "#a48bf8" },
  "omni-flash-720": { family: "omni", provider: "replicate", model: "google/gemini-omni-1.2-flash", label: "Gemini Omni Flash", note: "Re-renders the previz itself: keeps its cuts and camera. People come from the words", resolution: "720p", creditsPerSecond: 4, video: "edit", images: 6, prompt: "generic", color: "#4f8df5" },
  "pruna-ref-768": { family: "pruna", provider: "replicate", model: "prunaai/p-video-2-pro-reference", label: "H3 Reference", note: "Previz and pictures as references", resolution: "768p", creditsPerSecond: 4, video: "reference", images: 9, prompt: "minimax", color: "#c77dff" },
  "kling-flash-720": { family: "kling", provider: "replicate", model: "kwaivgi/kling-v4-flash", label: "Kling 4 Flash", note: "Camera and motion from the previz, with sound", resolution: "720p", creditsPerSecond: 8, video: "reference", images: 9, prompt: "kling", color: "#f5a524" },
  "seedance-fast-720": { family: "seedance", provider: "replicate", model: "bytedance/seedance-2.0-fast", label: "Seedance 2.0 Fast HD", note: "Balanced detail, with sound. No real people in pictures", resolution: "720p", creditsPerSecond: 8, video: "reference", people: false, images: 9, prompt: "seedance", color: "#11a090" },
  "h3-2k": { family: "minimax", provider: "minimax", model: "MiniMax-H3", label: "MiniMax H3 2K", note: "Highest detail; previz and pictures as references", resolution: "2K", creditsPerSecond: 8, video: "reference", images: 9, prompt: "minimax", color: "#6d4ee0" },
  "seedance-720": { family: "seedance", provider: "replicate", model: "bytedance/seedance-2.0", label: "Seedance 2.0", note: "Quality render, with sound. No real people in pictures", resolution: "720p", creditsPerSecond: 12, video: "reference", people: false, images: 9, prompt: "seedance", color: "#0c8577" },
} as const satisfies Record<string, VideoOptionInfo>;

export type VideoOptionId = keyof typeof VIDEO_OPTIONS;
export const VIDEO_OPTION_IDS = Object.keys(VIDEO_OPTIONS) as [VideoOptionId, ...VideoOptionId[]];
export const DEFAULT_VIDEO_OPTION: VideoOptionId = "h3-768";

/** Providers render 4–15 s per clip. */
export const MIN_CLIP_SECONDS = 4;
export const MAX_CLIP_SECONDS = 15;
export const clipSeconds = (seconds: number) => Math.min(MAX_CLIP_SECONDS, Math.max(MIN_CLIP_SECONDS, Math.round(seconds)));

/** Older projects stored "seedance" / "minimax"; map them onto a current option. */
export function videoOption(id: string | undefined): VideoOptionId {
  if (id && id in VIDEO_OPTIONS) return id as VideoOptionId;
  if (id === "seedance") return "seedance-fast-480";
  return DEFAULT_VIDEO_OPTION;
}
