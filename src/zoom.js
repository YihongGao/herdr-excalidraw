// How far one input event zooms the canvas, as a factor on the view zoom.
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 30;
export const ZOOM_STEP = 1.2;

export const clampZoom = (vz) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, vz));

/** ⌘/Ctrl-scroll. GPUI's delta.y is positive when the content moves down, which zooms in, as in Excalidraw. */
export const wheelFactor = (deltaY) => Math.exp(deltaY * 0.01);

/** One step of a trackpad pinch; `delta` is the change in scale (0.1 is 10% larger). */
export const pinchFactor = (delta) => Math.max(0, 1 + delta);
