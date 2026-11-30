"use client";
// Buy credits with Paystack (hosted checkout), and confirm the payment when Paystack sends the user back.
// Packs, or any amount from ₦500 up, shown as how many seconds of video it buys.
import { useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useCredits, useCreditsStore } from "@/lib/use-credits";
import { cn } from "@/lib/utils";

interface Pack { id: string; credits: number; amount: number; label: string; badge?: string }
interface Custom { nairaPerCredit: number; min: number; max: number }

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;
const ngn = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;

/** Video options the custom amount is described in, cheapest first. */
const VIDEO_YARDSTICKS = [
  { id: "wan3-480", label: "Wan 3.0" },
  { id: "ws-seedance-mini-480", label: "Seedance Mini" },
  { id: "ws-seedance-480", label: "Seedance 2.0" },
];

function duration(seconds: number) {
  if (seconds < 10) return `${(Math.floor(seconds * 10) / 10).toFixed(1)} s`;
  if (seconds < 60) return `${Math.floor(seconds)} s`;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return s ? `${m} min ${s} s` : `${m} min`;
}

export function TopUp({ className }: { className?: string }) {
  const { billing, prices, videoOptions } = useCredits();
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [custom, setCustom] = useState<Custom | null>(null);
  const [amount, setAmount] = useState(500);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (billing && !packs)
      api<{ topups: Pack[]; custom?: Custom }>("/api/billing")
        .then((d) => {
          setPacks(d.topups);
          if (d.custom) (setCustom(d.custom), setAmount(d.custom.min));
        })
        .catch(() => {});
  }, [billing, packs]);
  if (!billing || !packs) return null;

  const perSecond = (id: string) => prices?.videoPerSecond?.[id] ?? 0;
  const yardsticks = VIDEO_YARDSTICKS.filter((y) => perSecond(y.id) > 0 && (!videoOptions.length || videoOptions.includes(y.id)));
  const creditsFor = (n: number) => (custom ? Math.floor(n / custom.nairaPerCredit) : 0);
  /** Naira for a length of video on one model, rounded up to the next ₦500. */
  const nairaFor = (id: string, seconds: number) => (custom ? Math.max(custom.min, Math.ceil((perSecond(id) * seconds * custom.nairaPerCredit) / 500) * 500) : 0);
  const quick = custom && yardsticks[0] ? [custom.min, nairaFor(yardsticks[0].id, 10), nairaFor(yardsticks[0].id, 60), ...(yardsticks.at(-1) ? [nairaFor(yardsticks.at(-1)!.id, 120)] : [])] : [];
  const quickLabel = (i: number) => (i === 0 ? "Smallest" : i === 1 ? `10 s ${yardsticks[0].label}` : i === 2 ? `1 min ${yardsticks[0].label}` : `2 min ${yardsticks.at(-1)!.label}`);

  const go = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    try {
      const r = await api<{ url: string }>("/api/billing", body);
      window.location.assign(r.url); // Paystack hosted checkout (external)
    } catch (e) {
      toast(e instanceof Error ? e.message : "Checkout failed", "error");
      setBusy(null);
    }
  };
  const valid = !!custom && amount >= custom.min && amount <= custom.max && creditsFor(amount) >= 1;
  const credits = creditsFor(amount);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="grid grid-cols-3 gap-1.5">
        {packs.map((p) => (
          <button key={p.id} onClick={() => go(p.id, { action: "checkout", pack: p.id })} disabled={!!busy} className="rounded-2xl bg-white/15 px-1.5 py-2 text-center text-white transition active:scale-95 disabled:opacity-50">
            <span className="block text-[15px] font-extrabold leading-none">+{p.credits}</span>
            <span className="block pt-0.5 text-[10.5px] font-bold text-white/80">{naira(p.amount)}</span>
            {p.badge ? <span className="mt-1 inline-block rounded-full bg-amber-300 px-1.5 text-[9px] font-extrabold text-[#16210c]">{p.badge}</span> : null}
          </button>
        ))}
      </div>
      {custom ? (
        <div className="space-y-1.5 rounded-2xl bg-white/10 p-2 text-white">
          <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-white/70">Any amount from {ngn(custom.min)}</p>
          {quick.length ? (
            <div className="no-scrollbar flex gap-1 overflow-x-auto">
              {quick.map((n, i) => (
                <button key={`${i}-${n}`} onClick={() => setAmount(n)} className={cn("shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold", amount === n ? "bg-white text-[#16210c]" : "bg-white/15")}>
                  {quickLabel(i)} · {ngn(n)}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex items-center gap-1.5">
            <span className="text-[15px] font-extrabold">₦</span>
            <input
              type="number"
              inputMode="numeric"
              min={custom.min}
              max={custom.max}
              step={500}
              value={amount}
              onChange={(e) => setAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))}
              aria-label="Top-up amount in naira"
              className="h-9 min-w-0 flex-1 rounded-xl border-0 bg-white/90 px-2.5 text-[15px] font-extrabold text-[#16210c] outline-none"
            />
            <button onClick={() => go("custom", { action: "custom", naira: amount })} disabled={!!busy || !valid} className="h-9 shrink-0 rounded-xl bg-amber-300 px-3 text-[12px] font-extrabold text-[#16210c] disabled:opacity-50">
              Buy {credits > 0 ? `+${credits}` : ""}
            </button>
          </div>
          {valid ? (
            <p className="text-[10.5px] leading-snug text-white/80">
              About {yardsticks.map((y) => `${duration(credits / perSecond(y.id))} of ${y.label}`).join(" · ")} at 480p
            </p>
          ) : (
            <p className="text-[10.5px] text-amber-200">Enter {ngn(custom.min)} or more.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Mounted on /studio: Paystack redirects to /studio?payment=return&reference=… after checkout. */
export function PaymentReturn() {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const reference = q.get("reference") ?? q.get("trxref");
    if (q.get("payment") !== "return" || !reference) return;
    window.history.replaceState(null, "", window.location.pathname);
    api<{ status: string; fresh?: boolean; credits?: number }>("/api/billing", { action: "verify", reference })
      .then((r) => {
        if (r.status === "paid") toast(r.credits ? `${r.credits} credits added.` : "Payment confirmed.", "success");
        else toast(`Payment ${r.status}. No credits were added.`, "error");
        useCreditsStore.getState().refresh();
      })
      .catch((e) => toast(e instanceof Error ? e.message : "Could not confirm the payment", "error"));
  }, []);
  return null;
}
