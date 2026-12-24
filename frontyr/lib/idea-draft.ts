"use client";
// Carries the idea from the home page to the new-project screen, through sign-in if that comes between.
// Session storage, not the URL, so what people write never lands in a server log.
const KEY = "frontyr-idea";

export function saveIdea(idea: string) {
  try {
    sessionStorage.setItem(KEY, idea);
  } catch {
    /* private mode: they type it again */
  }
}
export function readIdea(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
export function clearIdea() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing stored */
  }
}
