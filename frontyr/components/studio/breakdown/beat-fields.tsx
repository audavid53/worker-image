"use client";
// The lines a shot has as a whole, editable. Used by Story → Breakdown and by Direct.
import { Chip } from "@/components/ui/chip";
import { Textarea } from "@/components/ui/input";
import { fieldGroups, getField, layLines, setField } from "@/lib/directed";
import { rememberPlan } from "@/lib/acts";
import { stretch } from "@/lib/scene/ops";
import { useProjects } from "@/lib/store";
import type { DirectedBeat, Project } from "@/lib/types";
import { cn } from "@/lib/utils";

export function BeatFields({ project, beat }: { project: Project; beat: DirectedBeat }) {
  const update = useProjects((s) => s.update);
  const locked = beat.status === "approved";
  const patch = (fn: (b: DirectedBeat) => void) =>
    update(project.id, (d) => {
      const b = d.directed?.find((x) => x.id === beat.id);
      if (!b || b.status === "approved") return;
      rememberPlan(b);
      fn(b);
    });
  return (
    <fieldset disabled={locked} className="space-y-5 disabled:opacity-60">
      <div>
        <p className="text-sm font-extrabold">Who is in it</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {project.characters.map((c) => (
            <Chip
              key={c.id}
              active={beat.who.includes(c.id)}
              color={c.color}
              onClick={() => patch((b) => void (b.who = b.who.includes(c.id) ? b.who.filter((x) => x !== c.id) : [...b.who, c.id]))}
            >
              {c.name}
            </Chip>
          ))}
        </div>
        {project.environments.length > 1 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {project.environments.map((e) => (
              <Chip key={e.id} active={beat.environmentId === e.id} onClick={() => patch((b) => void (b.environmentId = e.id))}>
                {e.name}
              </Chip>
            ))}
          </div>
        ) : null}
      </div>
      {fieldGroups(beat).map((g) => (
        <section key={g.title}>
          <h4 className="text-sm font-extrabold">{g.title}</h4>
          <div className="mt-1 divide-y divide-border">
            {g.fields.map((f) => {
              const guessed = beat.assumed.includes(f.path);
              const id = `${beat.id}-${f.path}`;
              return (
                <div key={f.path} className="py-2">
                  <label htmlFor={id} className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                    {f.label}
                    {guessed ? <span className="rounded-full bg-amber-100 px-1.5 py-px text-[11px] font-bold text-amber-900">Assumed</span> : null}
                  </label>
                  <Textarea
                    id={id}
                    rows={f.long ? 2 : 1}
                    className={cn("mt-0.5 min-h-0 resize-none rounded-none border-0 bg-transparent px-0 py-0.5 text-[15px] leading-snug [field-sizing:content] focus:ring-0")}
                    value={getField(beat, f.path)}
                    placeholder={f.path === "overlay" ? "Nothing" : "Not set"}
                    onChange={(e) => patch((b) => setField(b, f.path, e.target.value))}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {beat.lines.length ? (
        <section>
          <h4 className="text-sm font-extrabold">Lines</h4>
          {beat.lines.map((l) => (
            <div key={l.id} className="py-2">
              <p className="text-xs font-bold" style={{ color: project.characters.find((c) => c.id === l.who)?.color }}>
                {project.characters.find((c) => c.id === l.who)?.name ?? l.who}
              </p>
              <Textarea
                aria-label="Line"
                rows={1}
                className="mt-0.5 min-h-0 resize-none rounded-none border-0 bg-transparent px-0 py-0.5 text-[15px] leading-snug [field-sizing:content] focus:ring-0"
                value={l.text}
                onChange={(e) =>
                  patch((b) => {
                    const i = b.lines.findIndex((x) => x.id === l.id);
                    if (i < 0) return;
                    // New words need new audio and their own time.
                    b.lines[i] = { ...b.lines[i], text: e.target.value, audio: undefined };
                    const laid = layLines(b.lines, b.seconds);
                    b.lines = laid.lines.map((x, k) => ({ ...x, id: b.lines[k].id }));
                    stretch(b, laid.seconds);
                  })
                }
              />
            </div>
          ))}
        </section>
      ) : null}
    </fieldset>
  );
}
