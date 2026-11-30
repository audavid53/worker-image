import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { creditsFor, MIN_TOPUP_NAIRA, NAIRA_PER_CREDIT, TOPUPS } = await import("@/lib/server/billing");
const { PRICES } = await import("@/lib/server/credits");

// A credit is worth US$0.04 of provider cost. Paystack local cards: 1.5% + ₦100 (the ₦100 is waived
// under ₦2,500), capped at ₦2,000.
const COST_PER_CREDIT_USD = 0.04;
const paystackFee = (naira: number) => Math.min(2000, naira * 0.015 + (naira >= 2500 ? 100 : 0));

describe("credit pricing in naira", () => {
  it("covers provider cost plus Paystack's fee even if the naira weakens to ₦1,600 per dollar", () => {
    const worstRate = 1600;
    for (const p of TOPUPS) {
      const paid = p.amount / 100;
      const cost = p.credits * COST_PER_CREDIT_USD * worstRate + paystackFee(paid);
      expect(paid, p.id).toBeGreaterThan(cost);
    }
    const smallest = MIN_TOPUP_NAIRA;
    expect(smallest).toBeGreaterThan(creditsFor(smallest) * COST_PER_CREDIT_USD * worstRate + paystackFee(smallest));
  });

  it("starts custom top-ups at ₦500 and rounds down to whole credits", () => {
    expect(MIN_TOPUP_NAIRA).toBe(500);
    expect(creditsFor(500)).toBe(Math.floor(500 / NAIRA_PER_CREDIT));
    expect(creditsFor(500)).toBeGreaterThanOrEqual(1);
  });

  it("gives bigger packs a better rate per credit", () => {
    const rate = TOPUPS.map((p) => p.amount / p.credits);
    expect(rate[1]).toBeLessThan(rate[0]);
    expect(rate[2]).toBeLessThan(rate[1]);
  });

  it("charges nothing for the text steps", () => {
    for (const k of ["script", "cast", "environment", "timeline", "vision", "path"] as const) expect(PRICES[k], k).toBe(0);
  });
});
