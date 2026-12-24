"use client";
// Settings for one thing on the 2D layer, shared by Direct (a beat's labels) and Video (the whole film's).
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/chip";
import { Textarea } from "@/components/ui/input";
import { finishSketch, TEXT_STYLES } from "@/lib/overlay";
import type { OverlayClip } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CheckCircle } from "@phosphor-icons/react";

const COLORS = { "#ffffff": "White", "#facc15": "Yellow", "#7ab82b": "Green", "#3ba7f5": "Blue", "#f25ca2": "Pink", "#ff7a59": "Coral", "#16210c": "Black" };

export const overlayName = (c: OverlayClip) => (c.role === "sketch" ? "Sketch" : c.content.type === "text" ? TEXT_STYLES[c.content.style].label : c.content.type === "strokes" ? "Drawing" : { arrow: "Arrow", circle: "Ring", box: "Box" }[c.content.shape]);

export function OverlayPanel({ clip, onChange, people, onPin }: { clip: OverlayClip; onChange: (fn: (x: OverlayClip) => void) => void; people?: { id: string; name: string }[]; onPin?: (to: "screen" | { id: string }) => void }) {
  const text = clip.content.type === "text" ? clip.content : null;
  const sketch = clip.role === "sketch";
  return (
    <div className="space-y-3">
      {text ? (
        <Textarea
          rows={2}
          aria-label="Text"
          className="min-h-0 text-base font-bold"
          value={text.text}
          onChange={(e) =>
            onChange((x) => {
              if (x.content.type === "text") x.content.text = x.label = e.target.value;
            })
          }
        />
      ) : null}
      {sketch ? (
        <>
          <p className="text-sm text-muted-foreground">A sketch is a guide. It is never in the film. Say what it means, and the scene writer and the video prompt will be told.</p>
          <Textarea rows={2} aria-label="What the sketch means" placeholder="Eyebrows shoot up; sweat drops fly off" value={clip.note ?? ""} onChange={(e) => onChange((x) => void (x.note = e.target.value))} />
          <Button variant="primary" className="w-full" onClick={() => onChange(finishSketch)}>
            <CheckCircle weight="fill" /> Finish: put it in the film
          </Button>
        </>
      ) : null}
      {people && onPin ? (
        <Field label="Follows">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            <Chip active={clip.pin.to === "screen"} onClick={() => onPin("screen")}>
              Nothing
            </Chip>
            {people.map((p) => (
              <Chip key={p.id} active={clip.pin.to === "subject" && clip.pin.id === p.id} onClick={() => onPin({ id: p.id })}>
                {p.name}
              </Chip>
            ))}
          </div>
        </Field>
      ) : null}
      {text ? (
        <Segmented
          value={text.style}
          onChange={(v) =>
            onChange((x) => {
              if (x.content.type !== "text") return;
              x.content.style = v;
              if (x.pin.to === "screen") x.pin.offset[0] = TEXT_STYLES[v].offset[0];
            })
          }
          options={(["title", "caption", "label"] as const).map((v) => ({ value: v, label: TEXT_STYLES[v].label }))}
        />
      ) : null}
      {text ? (
        <Field label="Size">
          <Segmented
            value={(text.size ?? 1) < 1.3 ? "1" : (text.size ?? 1) < 1.9 ? "1.6" : "2.2"}
            onChange={(v) => onChange((x) => void (x.content.type === "text" && (x.content.size = Number(v))))}
            options={[
              { value: "1", label: "Small" },
              { value: "1.6", label: "Medium" },
              { value: "2.2", label: "Large" },
            ]}
          />
        </Field>
      ) : null}
      {text && clip.pin.to === "screen" ? (
        <Field label="Place">
          <Segmented
            value={String(clip.pin.offset[1])}
            onChange={(v) => onChange((x) => void (x.pin.offset = [x.content.type === "text" ? TEXT_STYLES[x.content.style].offset[0] : 0.5, Number(v)]))}
            options={[
              { value: "0.1", label: "Top" },
              { value: "0.5", label: "Middle" },
              { value: "0.88", label: "Bottom" },
            ]}
          />
        </Field>
      ) : null}
      {sketch ? null : (
        <>
          <Field label="Comes in">
            <Segmented
              value={clip.enter}
              onChange={(v) => onChange((x) => void (x.enter = v))}
              options={[
                { value: "none", label: "Cut" },
                { value: "fade", label: "Fade" },
                ...(text ? [{ value: "pop" as const, label: "Pop" }] : []),
                { value: "draw-on", label: text ? "Write on" : "Draw on" },
              ]}
            />
          </Field>
          <Field label="Goes out">
            <Segmented
              value={clip.exit}
              onChange={(v) => onChange((x) => void (x.exit = v))}
              options={[
                { value: "none", label: "Cut" },
                { value: "fade", label: "Fade" },
              ]}
            />
          </Field>
        </>
      )}
      <div className="flex gap-3 pt-1">
        {Object.entries(COLORS).map(([c, name]) => (
          <button key={c} onClick={() => onChange((x) => void (x.content.color = c))} aria-pressed={clip.content.color === c} className={cn("size-9 rounded-full ring-2 ring-offset-2", clip.content.color === c ? "ring-[#16210c]" : "ring-black/10")} style={{ background: c }} aria-label={name} />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Drag it on the picture to place it freely.</p>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3" role="group" aria-label={label}>
      <span className="w-16 shrink-0 text-xs font-bold text-muted-foreground">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
