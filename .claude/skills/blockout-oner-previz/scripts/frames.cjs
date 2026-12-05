// Capture Frontyr's shot view at given times (dev server only: it scrubs through window.__frontyrEditor).
//   node frames.cjs <projectId> <outDir> <t1,t2,...> [edit]
// BASE_URL defaults to http://localhost:3000. Signs in as a guest (needs ALLOW_GUEST=true in .env.local).
// Writes <outDir>/t<seconds>.png, e.g. t009.0.png, the names compare.py reads.
const { chromium } = require("playwright");
(async () => {
  const [, , id, out, times, mode] = process.argv;
  if (!id || !out || !times) throw new Error("usage: node frames.cjs <projectId> <outDir> <t1,t2,...> [edit]");
  const base = process.env.BASE_URL || "http://localhost:3000";
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader"] });
  const p = await (await b.newContext({ viewport: { width: 900, height: 1100 }, deviceScaleFactor: 1 })).newPage();
  p.on("pageerror", (e) => console.log("PAGEERR", e.message));
  await p.goto(base + "/");
  await p.evaluate(() => fetch("/api/auth/guest", { method: "POST" }));
  await p.goto(`${base}/studio/${id}`);
  await p.waitForTimeout(6000);
  if (mode === "edit") await p.evaluate(() => window.__frontyrEditor.getState().setPreviewMode("edit"));
  const canvas = p.locator("canvas").first();
  for (const t of times.split(",").map(Number)) {
    await p.evaluate((t) => {
      const s = window.__frontyrEditor.getState();
      s.setPlaying(false);
      s.setT(t);
    }, t);
    await p.waitForTimeout(700);
    await canvas.screenshot({ path: `${out}/t${t.toFixed(1).padStart(5, "0")}.png` });
  }
  await b.close();
})();
