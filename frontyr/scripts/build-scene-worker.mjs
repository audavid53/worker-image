// Bundles the scene runtime (three.js, the kit and the worker) into one file the sealed frame can run.
import { rolldown } from "rolldown";

const bundle = await rolldown({ input: "scene-runtime/worker.ts" });
await bundle.write({ file: "public/scene/worker.js", format: "iife", minify: true });
await bundle.close();
