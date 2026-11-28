"use client";
import { useEffect } from "react";
import { create } from "zustand";

interface CreditsState {
  balance: number | null;
  video: boolean;
  prices: { image: number; videoPerSecond: Record<string, number> } | null;
  refresh: () => void;
}

export const useCreditsStore = create<CreditsState>((set) => ({
  balance: null,
  video: false,
  prices: null,
  refresh: () => {
    fetch("/api/credits", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && set({ balance: d.balance, video: d.video, prices: d.prices }))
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
