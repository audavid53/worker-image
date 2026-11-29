"use client";
// Buy credits with Paystack (hosted checkout), and confirm the payment when Paystack sends the user back.
import { useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useCredits, useCreditsStore } from "@/lib/use-credits";
import { cn } from "@/lib/utils";

interface Pack { id: string; credits: number; amount: number; label: string; badge?: string }

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;

export function TopUp({ className }: { className?: string }) {
  const { billing } = useCredits();
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (billing && !packs) api<{ topups: Pack[] }>("/api/billing").then((d) => setPacks(d.topups)).catch(() => {});
  }, [billing, packs]);
  if (!billing || !packs) return null;
  const buy = async (id: string) => {
    setBusy(id);
    try {
      const r = await api<{ url: string }>("/api/billing", { action: "checkout", pack: id });
      window.location.assign(r.url); // Paystack hosted checkout (external)
    } catch (e) {
      toast(e instanceof Error ? e.message : "Checkout failed", "error");
      setBusy(null);
    }
  };
  return (
    <div className={cn("grid grid-cols-3 gap-1.5", className)}>
      {packs.map((p) => (
        <button key={p.id} onClick={() => buy(p.id)} disabled={!!busy} className="rounded-2xl bg-white/15 px-1.5 py-2 text-center text-white transition active:scale-95 disabled:opacity-50">
          <span className="block text-[15px] font-extrabold leading-none">+{p.credits}</span>
          <span className="block pt-0.5 text-[10.5px] font-bold text-white/80">{naira(p.amount)}</span>
          {p.badge ? <span className="mt-1 inline-block rounded-full bg-amber-300 px-1.5 text-[9px] font-extrabold text-[#16210c]">{p.badge}</span> : null}
        </button>
      ))}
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

