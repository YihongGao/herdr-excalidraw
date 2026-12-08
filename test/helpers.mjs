// Bundles src/transform.js with @excalidraw/element the way build.mjs does (same alias, same
// shim) so node can run it: the package imports a subpath its dependency only exports for types.
import { build } from "esbuild";
import { readFile, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

export async function loadModules() {
  const out = await build({
    stdin: {
      contents: `export * from "@excalidraw/element"; export * from "./src/transform.js";`,
      resolveDir: root,
      loader: "js",
    },
    bundle: true,
    format: "esm",
    platform: "neutral",
    mainFields: ["module", "main"],
    conditions: ["production"],
    alias: { "@excalidraw/math/ellipse": "@excalidraw/math" },
    banner: { js: await readFile(join(root, "src", "shim.js"), "utf8") },
    write: false,
    logLevel: "error",
  });
  const dir = await mkdtemp(join(tmpdir(), "excalidraw-transform-"));
  const file = join(dir, "bundle.mjs");
  await writeFile(file, out.outputFiles[0].text);
  // The host provides a `window`; the packages read window.DEBUG_FRACTIONAL_INDICES.
  globalThis.window ??= {};
  return import(pathToFileURL(file).href);
}
