// The built-in samples. Each is rebuilt from code when the app ships a newer version, and none is
// pushed to the cloud (they are the same for everyone).
import { COURIER_SAMPLE_ID, COURIER_SAMPLE_VERSION, nightCourierProject } from "./sample-courier";
import { LAB_SAMPLE_VERSION, labShortProject } from "./samples";
import type { Project } from "./types";

export interface Sample {
  id: string;
  version: number;
  title: string;
  blurb: string;
  make: () => Project;
}

export const SAMPLES: Sample[] = [
  { id: COURIER_SAMPLE_ID, version: COURIER_SAMPLE_VERSION, title: "Night Courier", blurb: "Four block-out oners: follow, lead, orbit and crane on colour-coded block bodies.", make: nightCourierProject },
  { id: "sample-lab-short", version: LAB_SAMPLE_VERSION, title: "Lab Short", blurb: "A fully directed comedy short: script, cast, sets, cut coverage.", make: labShortProject },
];

export const sampleById = (id: string) => SAMPLES.find((s) => s.id === id);
export const isSample = (id: string) => !!sampleById(id);
/** The sample's current project if the stored copy is missing or older, else undefined. */
export function refreshedSample(id: string, stored?: Project): Project | undefined {
  const s = sampleById(id);
  return s && stored?.sampleVersion !== s.version ? s.make() : undefined;
}
