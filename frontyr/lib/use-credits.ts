"use client";
import { useEffect } from "react";
import { create } from "zustand";

interface CreditsState {
  balance: number | null;
  video: boolean;
  /** Video options this server has keys for (lib/video-options.ts ids). */
  videoOptions: string[];
  /** Image models this server can run. */
  images: { seedream: boolean; "nano-banana": boolean; "gpt-image": boolean };
  billing: boolean;
  audio: boolean;
  tripo: boolean;
  motion: { unimate: boolean; blender: boolean };
  prices: { image: number; imageSeedream: number; imageNanoBanana: number; imageGpt: number; audioVoice: number; audioSfx: number; model3d: number; rig3d: number; motionUnimate: number; motionBlender: number; videoPerSecond: Record<string, number> } | null;
  refresh: () => void;
}

export const useCreditsStore = create<CreditsState>((set) => ({
  balance: null,
  video: false,
  videoOptions: [],
  images: { seedream: false, "nano-banana": false, "gpt-image": false },
  billing: false,
  audio: false,
  tripo: false,
  motion: { unimate: false, blender: false },
  prices: null,
  refresh: () => {
    fetch("/api/credits", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && set({ balance: d.balance, video: d.video, videoOptions: d.videoOptions ?? [], images: d.images ?? { seedream: false, "nano-banana": false, "gpt-image": false }, billing: !!d.billing, audio: !!d.audio, tripo: !!d.tripo, motion: d.motion ?? { unimate: false, blender: false }, prices: d.prices }))
      .catch(() => {});
  },
}));

/** Live credit balance; refreshes after every AI or video request. */
export function useCredits() {
  const s = useCreditsStore();
  useEffect(() => {
    const st = useCreditsStore.getState();
    if (st.balance === null) st.refresh();
    const on = () => useCreditsStore.getState().refresh();
    window.addEventListener("frontyr:credits", on);
    return () => window.removeEventListener("frontyr:credits", on);
  }, []);
  return s;
}
