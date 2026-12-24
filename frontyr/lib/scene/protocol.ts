// What crosses between the app and the sealed frame. Plain data only.
import type { SceneCast, SceneControl, SceneState, Vec3 } from "../types";

export interface SceneSpec {
  /** One unbroken shot: a snap in the camera is smoothed out by the player. */
  oneTake?: true;
  code: string;
  /** The shared set's code. */
  world: string;
  /** The beat's length now, and the length the code was written for. */
  seconds: number;
  built: number;
  /** The part of the code's own time that plays (default: all of it). */
  window?: [number, number];
  aspect: number;
  seed: number;
  cast: SceneCast[];
  /** Subjects the scene must name. */
  need: string[];
  start?: SceneState;
  lines: { who: string; text: string; start: number; end: number }[];
  /** Edited timing and slider values. */
  cues: Record<string, [number, number]>;
  values: Record<string, number>;
}

export interface SubjectSample {
  /** Middle of its footprint, on its lowest point (metres). */
  p: Vec3;
  /** Its own origin. */
  o: Vec3;
  ry: number;
  h: number;
  /** Middle on screen: −1…1, left to right and bottom to top. 9 = behind the camera. */
  x: number;
  y: number;
  /** Share of the frame it covers. */
  tall: number;
  wide: number;
  depth: number;
  /** Share of it nothing stands in front of. */
  seen: number;
}

export interface FrameSample {
  t: number;
  cam: { p: Vec3; d: Vec3; fov: number };
  s: Record<string, SubjectSample>;
  hits?: string[];
}

export interface SceneCue {
  id: string;
  track: string;
  who?: string;
  label: string;
  start: number;
  end: number;
}

export interface SceneReport {
  seconds: number;
  built: number;
  window: [number, number];
  cues: SceneCue[];
  controls: SceneControl[];
  subjects: string[];
  solids: string[];
  triangles: number;
  /** The same second gives the same picture. */
  steady: boolean;
  samples: FrameSample[];
  end: SceneState;
}
