import { test } from "node:test";
import assert from "node:assert/strict";
import { bundle } from "../testlib/bundle.mjs";

const { mergeElements, normalizeElement } = await bundle("src/document.js");

const el = (id, over = {}) => normalizeElement({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, version: 1, index: null, ...over });
const indexed = (els) => els.map((e, i) => ({ ...e, index: `a${i}` }));
const byId = (els) => Object.fromEntries(els.map((e) => [e.id, e]));
const merge = (b, l, r) => { const conflicts = []; const out = mergeElements(indexed(b), indexed(l), indexed(r), conflicts); return { out: byId(out), conflicts, list: out }; };

test("only local changed: local wins", () => {
  const b = el("a");
  const { out, conflicts } = merge([b], [{ ...b, x: 5, version: 2 }], [b]);
  assert.equal(out.a.x, 5);
  assert.deepEqual(conflicts, []);
});

test("only remote changed: remote wins", () => {
  const b = el("a");
  const { out, conflicts } = merge([b], [b], [{ ...b, y: 7, version: 2 }]);
  assert.equal(out.a.y, 7);
  assert.deepEqual(conflicts, []);
});

test("remote edit without a version bump still counts as changed", () => {
  const b = el("a");
  const { out } = merge([b], [b], [{ ...b, strokeColor: "#f00" }]);
  assert.equal(out.a.strokeColor, "#f00");
});

test("different elements changed on each side: both kept, no conflict", () => {
  const [a, b] = [el("a"), el("b")];
  const { out, conflicts } = merge([a, b], [{ ...a, x: 1, version: 2 }, b], [a, { ...b, y: 2, version: 2 }]);
  assert.equal(out.a.x, 1);
  assert.equal(out.b.y, 2);
  assert.deepEqual(conflicts, []);
});

test("both changed: higher version wins and the id is a conflict", () => {
  const b = el("a");
  const { out, conflicts } = merge([b], [{ ...b, x: 1, version: 5 }], [{ ...b, x: 2, version: 3 }]);
  assert.equal(out.a.x, 1);
  assert.deepEqual(conflicts, ["a"]);
});

test("both changed with equal versions: remote wins", () => {
  const b = el("a");
  const { out, conflicts } = merge([b], [{ ...b, x: 1, version: 2 }], [{ ...b, x: 2, version: 2 }]);
  assert.equal(out.a.x, 2);
  assert.deepEqual(conflicts, ["a"]);
});

test("both made the same change: no conflict", () => {
  const b = el("a");
  const { conflicts } = merge([b], [{ ...b, x: 4, version: 2 }], [{ ...b, x: 4, version: 3 }]);
  assert.deepEqual(conflicts, []);
});

test("added locally and added remotely are both kept", () => {
  const { out } = merge([], [el("l")], [el("r")]);
  assert.deepEqual(Object.keys(out).sort(), ["l", "r"]);
});

test("removed from the file and unchanged locally: removed", () => {
  const b = el("a");
  const { out } = merge([b], [b], []);
  assert.equal(out.a?.isDeleted, true);
});

test("removed from the file but changed locally: kept", () => {
  const b = el("a");
  const { out, conflicts } = merge([b], [{ ...b, x: 9, version: 2 }], []);
  assert.equal(out.a.isDeleted, false);
  assert.equal(out.a.x, 9);
  assert.deepEqual(conflicts, ["a"]);
});

test("deleted locally and unchanged remotely: stays deleted", () => {
  const b = el("a");
  const { out } = merge([b], [{ ...b, isDeleted: true, version: 2 }], [b]);
  assert.equal(out.a.isDeleted, true);
});

test("fractional indexes come out valid and ordered", () => {
  const list = mergeElements([], [el("l", { index: "a1" })], [el("r", { index: "a1" })]);
  assert.equal(list.length, 2);
  assert.ok(list.every((e) => typeof e.index === "string"));
  assert.ok(list[0].index < list[1].index);
});

test("a label added remotely to a shape the user moved stays bound", () => {
  const box = el("box");
  const text = el("t", { type: "text", containerId: "box", text: "hi", originalText: "hi" });
  const remoteBox = { ...box, boundElements: [{ type: "text", id: "t" }], version: 2 };
  const { out } = merge([box], [{ ...box, x: 50, version: 2 }], [remoteBox, text]);
  assert.ok(out.box.boundElements.some((b) => b.id === "t"));
  assert.equal(out.t.containerId, "box");
});

test("text whose container is gone is removed, and dangling references are dropped", () => {
  const box = el("box", { boundElements: [{ type: "text", id: "t" }, { type: "arrow", id: "ar" }] });
  const text = el("t", { type: "text", containerId: "box", text: "hi", originalText: "hi" });
  const arrow = el("ar", { type: "arrow", startBinding: { elementId: "box", focus: 0, gap: 4 } });
  const other = el("o", { boundElements: [{ type: "arrow", id: "gone" }] });
  const { out } = merge([box, text, arrow, other], [box, text, arrow, other], [arrow, other]);
  assert.equal(out.box.isDeleted, true);
  assert.equal(out.t.isDeleted, true);
  assert.equal(out.ar.startBinding, null);
  assert.deepEqual(out.o.boundElements, []);
});

test("an arrow bound to a shape is listed on the shape", () => {
  const box = el("box");
  const arrow = el("ar", { type: "arrow", endBinding: { elementId: "box", focus: 0, gap: 4 } });
  const { out } = merge([box], [box], [box, arrow]);
  assert.ok(out.box.boundElements.some((b) => b.id === "ar"));
});
