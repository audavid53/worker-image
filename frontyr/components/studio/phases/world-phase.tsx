"use client";
// World: who is in the story, where it happens and what it looks like, in one stage.
import dynamic from "next/dynamic";
import { useState } from "react";
import { CircleNotch } from "@phosphor-icons/react";
import { Segmented } from "@/components/ui/chip";
import type { Project } from "@/lib/types";
import { CastPhase } from "./cast-phase";

// The set editor brings the 3D engine with it, so it loads on demand.
const EnvironmentPhase = dynamic(() => import("./environment-phase").then((m) => m.EnvironmentPhase), {
  ssr: false,
  loading: () => (
    <div className="grid flex-1 place-items-center text-brand-500">
      <CircleNotch weight="bold" className="size-7 animate-spin" />
    </div>
  ),
});

export function WorldPhase({ project }: { project: Project }) {
  const [tab, setTab] = useState<"cast" | "sets">("cast");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Segmented
        value={tab}
        onChange={setTab}
        className="mx-4 mb-3 shrink-0"
        options={[
          { value: "cast", label: "Style & characters" },
          { value: "sets", label: "Environments" },
        ]}
      />
      {tab === "cast" ? <CastPhase project={project} /> : <EnvironmentPhase project={project} />}
    </div>
  );
}
