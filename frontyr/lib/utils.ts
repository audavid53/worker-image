import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Short, URL-safe id. Not for secrets. */
export function uid(prefix = ""): string {
  const s = Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  return prefix ? `${prefix}_${s}` : s;
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 75.4 -> "01:15.4" */
export function formatTime(sec: number, withTenths = true): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  const whole = Math.floor(r);
  const base = `${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}`;
  return withTenths ? `${base}.${Math.floor((r - whole) * 10)}` : base;
}
