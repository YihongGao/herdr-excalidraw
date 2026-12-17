import test from "node:test";
import assert from "node:assert/strict";
import { MAX_ZOOM, MIN_ZOOM, clampZoom, pinchFactor, wheelFactor } from "../src/zoom.js";

test("spreading the fingers zooms in, closing them zooms out", () => {
  assert.equal(pinchFactor(0.1), 1.1);
  assert.equal(pinchFactor(-0.1), 0.9);
  assert.equal(pinchFactor(0), 1);
});

test("a pinch step of -100% or more stops at the minimum zoom", () => {
  assert.equal(clampZoom(1 * pinchFactor(-1)), MIN_ZOOM);
  assert.equal(clampZoom(1 * pinchFactor(-3)), MIN_ZOOM);
});

test("cmd-scroll zooms in when the content moves down, and the way back undoes it", () => {
  assert.ok(wheelFactor(20) > 1);
  assert.ok(wheelFactor(-20) < 1);
  assert.ok(Math.abs(wheelFactor(20) * wheelFactor(-20) - 1) < 1e-12);
});

test("zoom stays between 10% and 3000%", () => {
  assert.equal(clampZoom(0.01), MIN_ZOOM);
  assert.equal(clampZoom(100), MAX_ZOOM);
  assert.equal(clampZoom(2), 2);
});
