// Browser globals the Excalidraw packages read while loading, for Node (compare src/shim.js,
// which also supplies a timer queue Node does not need).
globalThis.self ??= globalThis;
globalThis.window ??= globalThis;
globalThis.document ??= { createElement: () => ({ src: "" }) };
globalThis.Path2D ??= class Path2D { constructor(d) { this.d = d; } };
