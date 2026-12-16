// `cli.mjs open`: shows a drawing to the person beside the terminal that asked, whatever they are looking at. Herdr's own
// defaults for pane.split and tab.new are the focused pane and the shown space, which are the person's, not the caller's.
import { execFile } from "node:child_process";
import { basename, resolve } from "node:path";
import { promisify } from "node:util";
import { sidecar } from "./sidecar.js";

const exec = promisify(execFile);

async function herdr(...args) {
  try {
    return JSON.parse((await exec("herdr-app", args, { encoding: "utf8" })).stdout || "null");
  } catch (e) {
    if (e.code === "ENOENT") throw new Error("herdr-app is not on PATH; open works inside the Herdr desktop app");
    throw new Error(`herdr-app ${args.slice(0, 2).join(" ")}: ${(e.stderr || e.message).trim()}`);
  }
}
const command = (name, args) => herdr("do", name, JSON.stringify(args));

/** The pane and space of a terminal; a sub-agent, which has no pane, is at its parent's. */
export function locate(tree, id) {
  for (const space of tree?.spaces ?? []) {
    for (const tab of space.tabs ?? []) {
      const entry = (tab.terminals ?? []).find((t) => t.terminal === id || t.sub_agents?.includes(id));
      if (entry?.pane) return { space: space.id, pane: entry.pane };
    }
  }
  return null;
}

export function openArgs(argv) {
  const out = { where: "right", focus: false, name: null, file: null };
  const rest = [...argv];
  while (rest.length) {
    const a = rest.shift();
    if (a === "--right" || a === "--down" || a === "--tab") out.where = a.slice(2);
    else if (a === "--focus") out.focus = true;
    else if (a === "--name" && rest.length) out.name = rest.shift();
    else if (a.startsWith("--") || out.file) return null;
    else out.file = a;
  }
  return out.file ? out : null;
}

export async function open({ where, focus, name, file }, id = process.env.HC_TERMINAL_ID) {
  if (!id) throw new Error("HC_TERMINAL_ID is not set, so this is not a Herdr terminal; ask the person to open the drawing");
  const path = resolve(file);
  const title = name ?? basename(path);
  const here = locate(await herdr("ls"), id);
  if (!here) throw new Error(`terminal ${id} has no pane in Herdr; ask the person to open the drawing`);
  if (where === "tab") {
    const made = await command("tab.new", { name: title, space: here.space, mod: "excalidraw", props: { file: path }, focus });
    return { ok: true, pane: made.pane, space: here.space };
  }
  const before = (await herdr("status"))?.focused_pane;
  const props = where === "right" ? sidecar(path, here.pane) : { file: path };
  const { pane } = await command("pane.split", { direction: where, pane: here.pane, mod: "excalidraw", props });
  // It is open now: a failure below must not read as one, or the caller opens it again.
  const warnings = [];
  const attempt = (p) => p.catch((e) => warnings.push(e.message));
  await attempt(command("pane.rename", { pane, name: title }));
  if (!focus && before) await attempt(herdr("status").then((now) => now?.focused_pane === pane && command("pane.focus", { pane: before })));
  return { ok: true, pane, space: here.space, ...(warnings.length ? { warnings } : {}) };
}
