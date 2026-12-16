import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { bundleTo } from "../testlib/bundle.mjs";

const cli = await bundleTo("src/cli.js");
const t = (terminal, pane, sub_agents = []) => ({ terminal, pane, sub_agents });
const tree = { spaces: [
  { id: "shown", active: true, tabs: [{ id: "x", terminals: [t("t1", "p1")] }] },
  { id: "mine", tabs: [{ id: "y", terminals: [t("t2", "p2", ["t9"])] }] },
] };

// A stand-in herdr-app: logs each call and answers as the window would, the new pane taking the focus if `takes`.
function herdr({ takes = false, fails = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "excalidraw-open-")), log = join(dir, "log");
  writeFileSync(log, "");
  writeFileSync(join(dir, "herdr-app"), `#!${process.execPath}
const fs = require("fs"), [verb, name, json] = process.argv.slice(2), log = ${JSON.stringify(log)};
const split = fs.readFileSync(log, "utf8").includes("pane.split");
if (name) fs.appendFileSync(log, JSON.stringify([name, JSON.parse(json)]) + "\\n");
if (name === ${JSON.stringify(fails)}) { console.error("no such thing"); process.exit(1); }
console.log(JSON.stringify(verb === "ls" ? ${JSON.stringify(tree)} : verb === "status" ? { focused_pane: split && ${takes} ? "new" : "p1" } : { pane: "new" }));
`, { mode: 0o755 });
  const run = (id, ...args) => {
    const env = { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, HC_TERMINAL_ID: id };
    if (!id) delete env.HC_TERMINAL_ID;
    const r = spawnSync(process.execPath, [cli, "open", ...args], { encoding: "utf8", env, cwd: dir });
    return { ...r, calls: readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) };
  };
  return { run };
}
const skip = process.platform === "win32" && "the stand-in herdr-app is a script";

test("open goes beside the terminal that asked, not the pane the person is in", { skip }, () => {
  const { status, stdout, calls } = herdr().run("t2", "d.excalidraw");
  assert.equal(status, 0);
  assert.deepEqual(JSON.parse(stdout), { ok: true, pane: "new", space: "mine" });
  const [[name, args], rename, ...rest] = calls;
  assert.equal(name, "pane.split");
  assert.equal(args.pane, "p2");
  assert.ok(args.props.file.startsWith("/") && args.props.file.endsWith("/d.excalidraw"), "the path is absolute");
  assert.deepEqual([args.props.sidecar, args.props.beside], [true, "p2"]);
  assert.deepEqual(Object.keys(args.props), Object.keys(args.props).sort(), "sorted, as a restart gives them back: localStorage goes by that");
  assert.deepEqual([rename, rest], [["pane.rename", { pane: "new", name: "d.excalidraw" }], []], "focus never moved, so nothing to give back");
});

test("a split that takes the focus gives it back, unless asked to keep it", { skip }, () => {
  assert.deepEqual(herdr({ takes: true }).run("t1", "d.excalidraw").calls.at(-1), ["pane.focus", { pane: "p1" }]);
  assert.equal(herdr({ takes: true }).run("t1", "--focus", "d.excalidraw").calls.at(-1)[0], "pane.rename");
});

test("--tab opens in the caller's space, behind what is shown", { skip }, () => {
  const { calls } = herdr().run("t2", "--tab", "--name", "Wireframe", "d.excalidraw");
  assert.equal(calls.length, 1);
  const [name, { props, ...args }] = calls[0];
  assert.deepEqual([name, args], ["tab.new", { name: "Wireframe", space: "mine", mod: "excalidraw", focus: false }]);
});

test("a sub-agent, which has no pane, opens beside its parent", { skip }, () => {
  assert.equal(herdr().run("t9", "d.excalidraw").calls[0][1].pane, "p2");
});

test("with no pane to open beside it stops, and opens nothing elsewhere", { skip }, () => {
  for (const [id, says] of [[undefined, /HC_TERMINAL_ID/], ["t404", /t404 has no pane/]]) {
    const { status, stderr, calls } = herdr().run(id, "d.excalidraw");
    assert.equal(status, 1);
    assert.match(stderr, says);
    assert.deepEqual(calls, []);
  }
});

test("a failed split is an error; a failed name is a warning, as the drawing is open", { skip }, () => {
  assert.equal(herdr({ fails: "pane.split" }).run("t2", "d.excalidraw").status, 1);
  const named = herdr({ fails: "pane.rename" }).run("t2", "d.excalidraw");
  assert.equal(named.status, 0);
  assert.match(JSON.parse(named.stdout).warnings[0], /pane.rename/);
});

test("unknown options print the usage", { skip }, () => {
  const { status, stderr, calls } = herdr().run("t2", "--left", "d.excalidraw");
  assert.deepEqual([status, calls], [2, []]);
  assert.match(stderr, /cli\.mjs open/);
});
