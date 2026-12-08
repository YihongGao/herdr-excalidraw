// Resize and rotate handles for the selection. Pure: no host modules, so node can test it.
// The math is @excalidraw/element's (transformElements and friends); this file picks what
// is transformed, finds the handle under a point and keeps the drag's starting state.
import {
  transformElements,
  getTransformHandles,
  getTransformHandlesFromCoords,
  getTransformHandleTypeFromCoords,
  resizeTest,
  getCursorForResizingElement,
  getResizeOffsetXY,
  getCommonBounds,
  getBoundTextElement,
  deepCopyElement,
} from "@excalidraw/element";

// Excalidraw asks the device whether sides can be dragged; here they always can.
const DEVICE = { viewport: { isMobile: false }, isTouchScreen: false };

const inside = (h, x, y) => x >= h[0] && x <= h[0] + h[2] && y >= h[1] && y <= h[1] + h[3];

/** The selected elements a handle drag moves: not locked, and labels follow their shape. */
export function transformTargets(ids, map) {
  const out = [];
  for (const id of ids) {
    const el = map.get(id);
    if (el && !el.locked && !(el.type === "text" && el.containerId)) out.push(el);
  }
  return out;
}

/**
 * Handle rectangles ([x, y, w, h], scene units) for a selection: on one element they follow
 * its rotation, on several they sit on the common bounds. `vz` keeps them one size on screen.
 * Empty when there is nothing to transform.
 */
export function handleRects(targets, map, vz) {
  if (!targets.length) return {};
  const zoom = { value: vz };
  if (targets.length === 1) return getTransformHandles(targets[0], zoom, map, "mouse", {});
  const [x1, y1, x2, y2] = getCommonBounds(targets);
  return getTransformHandlesFromCoords([x1, y1, x2, y2, (x1 + x2) / 2, (y1 + y2) / 2], 0, zoom, "mouse", {});
}

/** The handle (or draggable side) of the selection under scene point `p`, else null. */
export function handleAt(targets, map, p, vz) {
  if (!targets.length) return null;
  const rects = handleRects(targets, map, vz);
  if (rects.rotation && inside(rects.rotation, p.x, p.y)) return "rotation";
  for (const [type, r] of Object.entries(rects)) if (r && type !== "rotation" && inside(r, p.x, p.y)) return type;
  const zoom = { value: vz };
  const hit = targets.length === 1
    ? resizeTest(targets[0], map, { selectedElementIds: { [targets[0].id]: true } }, p.x, p.y, zoom, "mouse", DEVICE)
    : getTransformHandleTypeFromCoords(getCommonBounds(targets), p.x, p.y, zoom, "mouse", DEVICE);
  return hit || null;
}

/** Everything a drag has to change: the targets, their labels, and the arrows attached. */
export function liveIds(targets, map) {
  const ids = new Set();
  for (const el of targets) {
    ids.add(el.id);
    const text = getBoundTextElement(el, map);
    if (text) ids.add(text.id);
    for (const b of el.boundElements ?? []) if (b.type === "arrow") ids.add(b.id);
  }
  return ids;
}

/** The `transform` pointer state for a drag that starts at scene point `p` on `handle`. */
export function beginTransform(handle, targets, map, p) {
  const originals = new Map();
  for (const el of targets) {
    originals.set(el.id, deepCopyElement(el));
    const text = getBoundTextElement(el, map);
    if (text) originals.set(text.id, deepCopyElement(text));
  }
  const [x1, y1, x2, y2] = getCommonBounds(targets);
  return {
    mode: "transform",
    handle,
    originals,
    center: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
    // Where inside the handle the pointer grabbed, so the edge does not jump to the pointer.
    offset: getResizeOffsetXY(handle, targets, map, p.x, p.y),
    started: false,
  };
}

/**
 * Moves the transform to scene point `p`. Shift keeps the aspect ratio (and snaps rotation to
 * 15 degrees), Alt resizes from the center.
 */
export function applyTransform(ptr, scene, targets, p, { shift = false, alt = false } = {}) {
  return transformElements(ptr.originals, ptr.handle, targets, scene, shift, alt, shift, p.x - ptr.offset[0], p.y - ptr.offset[1], ptr.center.x, ptr.center.y);
}

/** Cursor name for hovering a handle: "ns" | "ew" | "nesw" | "nwse" resize, "grab", or null. */
export function cursorFor(handle, element) {
  if (!handle) return null;
  const css = getCursorForResizingElement({ element, transformHandleType: handle });
  return css === "grab" ? "grab" : css.replace(/-resize$/, "") || null;
}
