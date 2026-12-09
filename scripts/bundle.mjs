import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createPluginBundlerPresets } from "@paperclipai/plugin-sdk/bundlers";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(__dirname, "..");

const presets = createPluginBundlerPresets({
  pluginRoot,
  manifestEntry: "./src/manifest.ts",
  workerEntry: "./src/worker.ts",
  uiEntry: "./src/ui/index.tsx",
  outdir: "./dist",
});

await build(presets.esbuild.manifest);
await build(presets.esbuild.worker);
if (presets.esbuild.ui) {
  await build({
    ...presets.esbuild.ui,
    outdir: path.join(pluginRoot, "dist/ui"),
  });
}

console.log("✅ Paperclip OctopusCMS plugin bundles built to ./dist");
