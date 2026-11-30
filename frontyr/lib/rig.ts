import type { Blockout, RigBody } from "./types";

/** The rigged library bodies, served from public/characters (shared with Aesyr Studio). */
export const rigUrl = (b: Exclude<RigBody, "none">) => `/characters/base-${b}.glb`;
/** Humanoids use a rigged library body unless the user picked the primitive block-out. */
export const rigFor = (b: Blockout): Exclude<RigBody, "none"> | null => (b.rig === "none" ? null : (b.rig ?? (b.kind === "humanoid" ? "regular" : null)));
