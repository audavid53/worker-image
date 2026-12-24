import { FilmSlate, FilmStrip, GlobeHemisphereWest, Scroll, type Icon } from "@phosphor-icons/react";
import type { PhaseId } from "@/lib/types";

export const STAGE_ICON: Record<PhaseId, Icon> = { story: Scroll, world: GlobeHemisphereWest, direct: FilmSlate, video: FilmStrip };
