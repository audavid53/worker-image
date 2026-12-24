import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

afterEach(() => (vi.unstubAllGlobals(), vi.unstubAllEnvs()));

// The real client with only the network replaced: a request it refuses to build never reaches fetch.
it.each([{}, { timeoutMs: 90_000.4, retries: 0 }])("sends a structured request with options %o", async (opts) => {
  vi.stubEnv("OPENAI_API_KEY", "test");
  const body = { id: "r", object: "response", status: "completed", output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: '{"ok":true}', annotations: [] }] }] };
  const net = vi.fn(async () => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", net);
  vi.resetModules();
  const { structured } = await import("@/lib/ai/openai");
  expect(await structured({ schema: z.object({ ok: z.boolean() }), name: "t", instructions: "i", input: "x", ...opts })).toEqual({ ok: true });
  expect(net).toHaveBeenCalledTimes(1);
});
