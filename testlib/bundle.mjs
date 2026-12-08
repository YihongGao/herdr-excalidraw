// @excalidraw/element imports a subpath @excalidraw/math does not export, so Node cannot load
// src/ directly. Bundle an entry with the same alias build.mjs uses and import the result.
import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** Bundles an entry for Node and returns the output path. */
export async function bundleTo(entry) {
  const outfile = join(await mkdtemp(join(tmpdir(), "excalidraw-test-")), "out.mjs");
  await build({
    entryPoints: [join(root, entry)], bundle: true, format: "esm", platform: "node", outfile, logLevel: "silent",
    alias: { "@excalidraw/math/ellipse": "@excalidraw/math" }, conditions: ["production"], mainFields: ["module", "main"],
    banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
  });
  return outfile;
}

export async function bundle(entry) {
  return import(pathToFileURL(await bundleTo(entry)).href);
}
