import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { DUMMY_HASH, hashPassword, verifyPassword } = await import("@/lib/server/password");

describe("email account passwords", () => {
  it("verifies the right password and rejects the wrong one", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("correct horse batterY", h)).toBe(false);
  });

  it("salts every hash and never matches the dummy or malformed hashes", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
    expect(await verifyPassword("anything", DUMMY_HASH)).toBe(false);
    expect(await verifyPassword("anything", "plain-text")).toBe(false);
    expect(await verifyPassword("anything", null)).toBe(false);
  });
});

describe("picture prices", () => {
  it("charges WaveSpeed pictures less than GPT Image straight from OpenAI, with no free model", async () => {
    const { PRICES } = await import("@/lib/server/credits");
    expect(PRICES.imageSeedream).toBeGreaterThan(0);
    expect(PRICES.imageNanoBanana).toBeGreaterThan(0);
    expect(PRICES.imageGpt).toBeLessThan(PRICES.image);
    expect("imageFree" in PRICES).toBe(false);
  });
});
