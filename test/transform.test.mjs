// Drives src/transform.js on a real Scene: each handle kind, aspect lock, center resize,
// bound text, bound arrows, rotated and multiple selections. See helpers.mjs for how it loads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadModules } from "./helpers.mjs";

const m = await loadModules();
// The editor measures text with this estimate (src/main.js); the host has no text API.
m.setCustomTextMetricsProvider({ getLineWidth: (text, font) => text.length * 0.55 * (parseFloat(font) || 20) });

const near = (actual, expected, what, eps = 1e-6) => assert.ok(Math.abs(actual - expected) < eps, `${what}: got ${actual}, want ${expected}`);
const box = (el) => ({ x: el.x, y: el.y, width: el.width, height: el.height });
const expectBox = (el, want, eps = 1e-6) => { for (const k of Object.keys(want)) near(el[k], want[k], k, eps); };

function sceneWith(...elements) {
  const scene = new m.Scene([]);
  for (const el of elements) scene.insertElement(el);
  return scene;
}
const rect = (o = {}) => m.newElement({ type: "rectangle", x: 0, y: 0, width: 100, height: 50, ...o });

/** Presses `handle` at `from`, drags to `to` in a few steps, releases. Returns the targets. */
function drag(scene, ids, handle, from, to, mods = {}) {
  const map = scene.getNonDeletedElementsMap();
  const targets = m.transformTargets(ids, map);
  const ptr = m.beginTransform(handle, targets, map, from);
  for (const t of [0.25, 0.5, 1]) {
    m.applyTransform(ptr, scene, targets, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }, mods);
  }
  return targets;
}
/** A point of `el` given as fractions of its box, in scene coordinates (rotation applied). */
function world(el, fx, fy) {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const dx = el.x + el.width * fx - cx;
  const dy = el.y + el.height * fy - cy;
  return [cx + dx * Math.cos(el.angle) - dy * Math.sin(el.angle), cy + dx * Math.sin(el.angle) + dy * Math.cos(el.angle)];
}

test("each resize handle moves its own edges", () => {
  const cases = {
    se: [{ x: 100, y: 50 }, { x: 150, y: 90 }, { x: 0, y: 0, width: 150, height: 90 }],
    nw: [{ x: 0, y: 0 }, { x: 20, y: 10 }, { x: 20, y: 10, width: 80, height: 40 }],
    ne: [{ x: 100, y: 0 }, { x: 130, y: -20 }, { x: 0, y: -20, width: 130, height: 70 }],
    sw: [{ x: 0, y: 50 }, { x: -10, y: 80 }, { x: -10, y: 0, width: 110, height: 80 }],
    e: [{ x: 100, y: 25 }, { x: 130, y: 25 }, { x: 0, y: 0, width: 130, height: 50 }],
    w: [{ x: 0, y: 25 }, { x: 30, y: 25 }, { x: 30, y: 0, width: 70, height: 50 }],
    n: [{ x: 50, y: 0 }, { x: 50, y: -20 }, { x: 0, y: -20, width: 100, height: 70 }],
    s: [{ x: 50, y: 50 }, { x: 50, y: 90 }, { x: 0, y: 0, width: 100, height: 90 }],
  };
  for (const [handle, [from, to, want]] of Object.entries(cases)) {
    const r = rect();
    const scene = sceneWith(r);
    drag(scene, [r.id], handle, from, to);
    expectBox(scene.getElement(r.id), want);
  }
});

test("handles are found under the pointer, rotation first, sides draggable", () => {
  const r = rect();
  const scene = sceneWith(r);
  const map = scene.getNonDeletedElementsMap();
  const t = m.transformTargets([r.id], map);
  assert.equal(m.handleAt(t, map, { x: 104, y: 54 }, 1), "se");
  assert.equal(m.handleAt(t, map, { x: -4, y: -4 }, 1), "nw");
  assert.equal(m.handleAt(t, map, { x: 50, y: -20 }, 1), "rotation");
  assert.equal(m.handleAt(t, map, { x: 104, y: 25 }, 1), "e");
  assert.equal(m.handleAt(t, map, { x: 50, y: 25 }, 1), null, "inside the shape is not a handle");
  assert.equal(m.handleAt(t, map, { x: 300, y: 300 }, 1), null);
});

test("handles stay one size on screen at any view zoom", () => {
  const r = rect({ width: 1000, height: 1000 });
  const scene = sceneWith(r);
  const map = scene.getNonDeletedElementsMap();
  const t = m.transformTargets([r.id], map);
  assert.equal(m.handleRects(t, map, 1).se[2], 8);
  assert.equal(m.handleRects(t, map, 2).se[2], 4);
  assert.equal(m.handleRects(t, map, 0.5).se[2], 16);
});

test("a small element gets corner and rotation handles but no side handles", () => {
  const r = rect({ width: 20, height: 20 });
  const scene = sceneWith(r);
  const map = scene.getNonDeletedElementsMap();
  const rects = m.handleRects(m.transformTargets([r.id], map), map, 1);
  assert.deepEqual(Object.keys(rects).sort(), ["ne", "nw", "rotation", "se", "sw"]);
  // Zoomed in, the same element is big enough on screen for all eight.
  assert.equal(Object.keys(m.handleRects(m.transformTargets([r.id], map), map, 8)).length, 9);
});

test("shift keeps the aspect ratio, alt resizes from the center", () => {
  let r = rect();
  let scene = sceneWith(r);
  drag(scene, [r.id], "se", { x: 100, y: 50 }, { x: 200, y: 60 }, { shift: true });
  let el = scene.getElement(r.id);
  near(el.width / el.height, 2, "aspect");
  assert.ok(el.width > 100, "grew");
  expectBox(el, { x: 0, y: 0 });

  r = rect();
  scene = sceneWith(r);
  drag(scene, [r.id], "se", { x: 100, y: 50 }, { x: 150, y: 80 }, { alt: true });
  expectBox(scene.getElement(r.id), { x: -50, y: -30, width: 200, height: 110 });
  near(scene.getElement(r.id).x + scene.getElement(r.id).width / 2, 50, "center x");

  r = rect();
  scene = sceneWith(r);
  drag(scene, [r.id], "se", { x: 100, y: 50 }, { x: 150, y: 80 }, { alt: true, shift: true });
  el = scene.getElement(r.id);
  near(el.width / el.height, 2, "aspect from center");
  near(el.x + el.width / 2, 50, "center x");
  near(el.y + el.height / 2, 25, "center y");
});

test("the rotation handle turns the element about its center, shift snaps to 15 degrees", () => {
  let r = rect();
  let scene = sceneWith(r);
  drag(scene, [r.id], "rotation", { x: 50, y: -24 }, { x: 150, y: 25 });
  near(scene.getElement(r.id).angle, Math.PI / 2, "angle");
  expectBox(scene.getElement(r.id), { x: 0, y: 0, width: 100, height: 50 });

  r = rect();
  scene = sceneWith(r);
  // 20 degrees past straight up: unsnapped it would be 20, snapped it is 15.
  const a = (20 * Math.PI) / 180;
  drag(scene, [r.id], "rotation", { x: 50, y: -24 }, { x: 50 + 100 * Math.sin(a), y: 25 - 100 * Math.cos(a) }, { shift: true });
  near(scene.getElement(r.id).angle, (15 * Math.PI) / 180, "snapped angle");
  r = rect();
  scene = sceneWith(r);
  drag(scene, [r.id], "rotation", { x: 50, y: -24 }, { x: 50 + 100 * Math.sin(a), y: 25 - 100 * Math.cos(a) });
  near(scene.getElement(r.id).angle, a, "free angle");
});

test("a rotated element resizes along its own axes and keeps the opposite edge still", () => {
  const r = rect({ angle: Math.PI / 2 });
  const scene = sceneWith(r);
  const westBefore = world(r, 0, 0.5);
  const map = scene.getNonDeletedElementsMap();
  const t = m.transformTargets([r.id], map);
  // The east handle of a quarter-turned box is below its center.
  const east = world(r, 1, 0.5);
  near(east[0], 50, "east x");
  near(east[1], 75, "east y");
  assert.equal(m.handleAt(t, map, { x: east[0] + 4, y: east[1] + 4 }, 1), "e", "east handle follows rotation");
  drag(scene, [r.id], "e", { x: east[0], y: east[1] }, { x: 50, y: 105 });
  const el = scene.getElement(r.id);
  near(el.width, 130, "width grew along the box's own x axis");
  near(el.height, 50, "height unchanged");
  near(el.angle, Math.PI / 2, "angle unchanged");
  const westAfter = world(el, 0, 0.5);
  near(westAfter[0], westBefore[0], "west edge x fixed");
  near(westAfter[1], westBefore[1], "west edge y fixed");
});

test("bound text follows its container's resize and rotation", () => {
  const r = rect({ width: 200, height: 100 });
  const text = m.newTextElement({ text: "hi", x: 0, y: 0, fontSize: 20, fontFamily: 1, lineHeight: 1.25, containerId: r.id, textAlign: "center", verticalAlign: "middle" });
  const scene = sceneWith(r, text);
  scene.mutateElement(r, { boundElements: [{ type: "text", id: text.id }] });
  m.redrawTextBoundingBox(text, r, scene);
  const map = scene.getNonDeletedElementsMap();
  assert.deepEqual(m.transformTargets([r.id, text.id], map).map((e) => e.id), [r.id], "the label is not a target of its own");
  assert.deepEqual([...m.liveIds(m.transformTargets([r.id], map), map)].sort(), [r.id, text.id].sort());

  drag(scene, [r.id], "se", { x: 200, y: 100 }, { x: 400, y: 160 });
  const c = scene.getElement(r.id);
  const t = scene.getElement(text.id);
  expectBox(c, { x: 0, y: 0, width: 400, height: 160 });
  near(t.x + t.width / 2, c.x + c.width / 2, "text centered in x");
  near(t.y + t.height / 2, c.y + c.height / 2, "text centered in y");

  drag(scene, [r.id], "rotation", { x: 200, y: -24 }, { x: 600, y: 80 });
  near(scene.getElement(r.id).angle, Math.PI / 2, "container angle");
  near(scene.getElement(text.id).angle, Math.PI / 2, "text angle follows");
});

test("a text element resizes by font size", () => {
  const text = m.newTextElement({ text: "hello", x: 10, y: 10, fontSize: 20, fontFamily: 1, lineHeight: 1.25 });
  const scene = sceneWith(text);
  const { width, height } = text;
  drag(scene, [text.id], "se", { x: 10 + width, y: 10 + height }, { x: 10 + width * 2, y: 10 + height * 2 });
  const t = scene.getElement(text.id);
  assert.ok(t.fontSize > 35 && t.fontSize < 45, `font size doubled, got ${t.fontSize}`);
  near(t.width / t.height, width / height, "aspect", 0.05);
  expectBox(t, { x: 10, y: 10 }, 1e-6);
});

test("an arrow bound to a resized shape follows it", () => {
  const r = rect({ x: 0, y: 0, width: 100, height: 100 });
  const arrow = m.newArrowElement({ type: "arrow", x: 100, y: 50, width: 200, height: 0, points: [[0, 0], [200, 0]], endArrowhead: "arrow" });
  const scene = sceneWith(r, arrow);
  m.bindOrUnbindLinearElement(arrow, r, null, scene);
  assert.ok(arrow.startBinding, "bound");
  const start = () => { const a = scene.getElement(arrow.id); return a.x; };
  const before = start();
  drag(scene, [r.id], "e", { x: 100, y: 50 }, { x: 160, y: 50 });
  expectBox(scene.getElement(r.id), { width: 160 });
  assert.ok(start() > before + 50, `arrow start moved with the east edge: ${before} -> ${start()}`);
  assert.ok(m.liveIds(m.transformTargets([r.id], scene.getNonDeletedElementsMap()), scene.getNonDeletedElementsMap()).has(arrow.id));
});

test("an arrow gets the bounding-box handles and scales with them", () => {
  const arrow = m.newArrowElement({ type: "arrow", x: 0, y: 0, width: 100, height: 50, points: [[0, 0], [100, 50]], endArrowhead: "arrow" });
  const scene = sceneWith(arrow);
  const map = scene.getNonDeletedElementsMap();
  const rects = m.handleRects(m.transformTargets([arrow.id], map), map, 1);
  assert.ok(rects.se && rects.nw && rects.rotation, "corners and rotation");
  drag(scene, [arrow.id], "se", { x: 100, y: 50 }, { x: 200, y: 100 });
  const a = scene.getElement(arrow.id);
  expectBox(a, { width: 200, height: 100 });
  near(a.points[1][0], 200, "end x");
  near(a.points[1][1], 100, "end y");
});

test("two elements resize and rotate together on their common bounds", () => {
  const make = () => {
    const a = rect({ x: 0, y: 0, width: 100, height: 50 });
    const b = rect({ x: 200, y: 100, width: 100, height: 50 });
    return [a, b, sceneWith(a, b)];
  };
  let [a, b, scene] = make();
  const map = scene.getNonDeletedElementsMap();
  const t = m.transformTargets([a.id, b.id], map);
  assert.equal(m.handleAt(t, map, { x: 304, y: 154 }, 1), "se", "handles sit on the common bounds");
  drag(scene, [a.id, b.id], "se", { x: 300, y: 150 }, { x: 600, y: 300 });
  expectBox(scene.getElement(a.id), { x: 0, y: 0, width: 200, height: 100 });
  expectBox(scene.getElement(b.id), { x: 400, y: 200, width: 200, height: 100 });

  [a, b, scene] = make();
  drag(scene, [a.id, b.id], "se", { x: 300, y: 150 }, { x: 600, y: 200 }, { shift: true });
  const [ea, eb] = [scene.getElement(a.id), scene.getElement(b.id)];
  near(ea.width / ea.height, 2, "a aspect");
  near((eb.x + eb.width - ea.x) / (eb.y + eb.height - ea.y), 2, "group aspect");

  [a, b, scene] = make();
  drag(scene, [a.id, b.id], "w", { x: 0, y: 75 }, { x: 100, y: 75 });
  // The common width 300 shrinks to 200, so everything scales by 2/3 about the east edge.
  expectBox(scene.getElement(a.id), { x: 100, width: 200 / 3 });
  expectBox(scene.getElement(b.id), { x: 100 + 200 * (2 / 3), width: 200 / 3 });

  [a, b, scene] = make();
  drag(scene, [a.id, b.id], "rotation", { x: 150, y: -24 }, { x: 450, y: 75 });
  for (const id of [a.id, b.id]) near(scene.getElement(id).angle, Math.PI / 2, "angle");
  // A's center, (50, 25), is (-100, -50) from the selection's center (150, 75); a quarter turn puts it at (200, -25).
  const ca = world(scene.getElement(a.id), 0.5, 0.5);
  near(ca[0], 200, "a center x");
  near(ca[1], -25, "a center y");
});

test("locked and unknown ids are not transformed", () => {
  const r = rect({ locked: true });
  const scene = sceneWith(r);
  const map = scene.getNonDeletedElementsMap();
  assert.deepEqual(m.transformTargets([r.id, "nope"], map), []);
  assert.equal(m.handleAt([], map, { x: 0, y: 0 }, 1), null);
});

test("cursors: diagonal, side and rotation handles", () => {
  const r = rect();
  assert.equal(m.cursorFor("se", r), "nwse");
  assert.equal(m.cursorFor("ne", r), "nesw");
  assert.equal(m.cursorFor("n", r), "ns");
  assert.equal(m.cursorFor("e", r), "ew");
  assert.equal(m.cursorFor("rotation", r), "grab");
  assert.equal(m.cursorFor("e", { ...r, angle: Math.PI / 2 }), "ns", "a quarter turn swaps east-west for north-south");
  assert.equal(m.cursorFor(null, r), null);
});

test("the drag works on a copy: originals keep the state at pointer down", () => {
  const r = rect();
  const scene = sceneWith(r);
  const map = scene.getNonDeletedElementsMap();
  const t = m.transformTargets([r.id], map);
  const ptr = m.beginTransform("se", t, map, { x: 100, y: 50 });
  m.applyTransform(ptr, scene, t, { x: 300, y: 300 });
  assert.equal(ptr.mode, "transform");
  assert.equal(ptr.started, false);
  expectBox(ptr.originals.get(r.id), box(rect()), 1e-6);
  expectBox(scene.getElement(r.id), { width: 300, height: 300 });
});
