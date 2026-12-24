// Which of the four stages are open. A stage opens when every stage before it is approved.
import { PHASES, type PhaseId, type Project } from "./types";

export const stageIndex = (id: PhaseId) => PHASES.findIndex((p) => p.id === id);

export function unlockedIndex(p: Pick<Project, "approved">) {
  let i = 0;
  while (i < PHASES.length - 1 && p.approved[PHASES[i].id]) i++;
  return i;
}
