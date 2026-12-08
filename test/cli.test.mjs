import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bundle, bundleTo } from "../testlib/bundle.mjs";

const { parseDocument, Scene, getBoundTextElement } = await bundle("testlib/entry.js");
const cli = await bundleTo("src/cli.js");
const dir = mkdtempSync(join(tmpdir(), "excalidraw-cli-"));
const file = join(dir, "d.excalidraw");

const run = (...args) => spawnSync("node", [cli, ...args], { encoding: "utf8" });
const apply = (ops) => {
  const r = spawnSync("node", [cli, "apply", file, "-"], { input: JSON.stringify(ops), encoding: "utf8" });
  return { ...r, json: r.status === 0 ? JSON.parse(r.stdout) : null };
};
const load = () => parseDocument(readFileSync(file, "utf8"));

test("apply creates a new file with valid, consistent elements", () => {
  const r = apply([
    { op: "add", type: "rectangle", id: "login", x: 100, y: 100, width: 240, height: 120, label: "Login form", backgroundColor: "#a5d8ff" },
    { op: "add", type: "ellipse", id: "api", x: 500, y: 120, label: "API" },
    { op: "add", type: "text", x: 100, y: 50, text: "Sign-in flow", fontSize: 28 },
    { op: "connect", from: "login", to: "api", label: "POST /login" },
    { op: "add", type: "line", x: 100, y: 300, x2: 400, y2: 300 },
  ]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.results.length, 5);
  const doc = load();
  const scene = new Scene([]);
  scene.replaceAllElements(doc.elements);
  const map = scene.getNonDeletedElementsMap();
  assert.equal(doc.elements.length, 8);
  for (const el of doc.elements) {
    if (el.type === "text" && el.containerId) {
      assert.ok(map.get(el.containerId).boundElements.some((b) => b.id === el.id), "container lists its label");
      assert.equal(getBoundTextElement(map.get(el.containerId), map).id, el.id);
    }
    if (el.type === "arrow") {
      for (const key of ["startBinding", "endBinding"]) assert.ok(map.get(el[key].elementId).boundElements.some((b) => b.id === el.id), "shape lists the arrow");
    }
  }
  assert.ok(doc.elements.every((e) => typeof e.index === "string" && e.version >= 1 && Number.isInteger(e.seed)));
  const line = doc.elements.find((e) => e.type === "line");
  assert.equal(line.width, 300);
});

test("summary lists elements, labels, connections and bounds", () => {
  const out = run("summary", file).stdout;
  assert.match(out, /8 elements|5 elements/);
  assert.match(out, /^login rectangle x=100 y=100 w=240 h=120 label="Login form"/m);
  assert.match(out, /arrow .*label="POST \/login".* from=login to=api/);
  assert.match(out, /bounds x /);
  assert.doesNotMatch(out, /containerId/);
});

test("update moves a shape with its label and arrow, and bumps version", () => {
  const before = load().elements.find((e) => e.id === "login");
  assert.equal(apply([{ op: "update", id: "login", x: 140, label: "Sign in" }]).status, 0);
  const doc = load();
  const after = doc.elements.find((e) => e.id === "login");
  assert.equal(after.x, 140);
  assert.ok(after.version > before.version);
  assert.match(run("summary", file).stdout, /label="Sign in"/);
  const arrow = doc.elements.find((e) => e.type === "arrow");
  assert.ok(arrow.x >= 140 + 240);
});

test("delete removes the label and unbinds arrows", () => {
  const r = apply([{ op: "delete", id: "api" }]);
  assert.equal(r.json.results[0].deleted.length, 2);
  const arrow = load().elements.find((e) => e.type === "arrow");
  assert.equal(arrow.endBinding, null);
  assert.doesNotMatch(run("summary", file).stdout, /label="API"/);
});

test("a failing op writes nothing and says which op failed", () => {
  const before = readFileSync(file, "utf8");
  const r = apply([{ op: "add", type: "rectangle", x: 0, y: 0 }, { op: "update", id: "nope", x: 1 }]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /op 1 .*"nope" not found/);
  assert.equal(readFileSync(file, "utf8"), before);
  const bad = apply([{ op: "add", type: "rectangle", x: 0, y: 0, colour: "red" }]);
  assert.match(bad.stderr, /unknown field colour/);
});
