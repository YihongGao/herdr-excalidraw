// .excalidraw files: reading (with defaults for fields older files lack), writing, and undo history.
import { getNonDeletedElements, syncInvalidIndices, clearElementsForExport } from "@excalidraw/element";
import { DEFAULT_ELEMENT_PROPS, DEFAULT_FONT_FAMILY, DEFAULT_FONT_SIZE, ROUNDNESS, getLineHeight, randomInteger } from "@excalidraw/common";

const SOURCE = "herdr-excalidraw";

function legacyRoundness(el) {
  if (el.roundness !== undefined) return el.roundness;
  // Files before roundness had strokeSharpness: "round" | "sharp".
  if (el.strokeSharpness === "round") {
    return { type: el.type === "rectangle" || el.type === "diamond" ? ROUNDNESS.LEGACY : ROUNDNESS.PROPORTIONAL_RADIUS };
  }
  return null;
}

/** Fills in what Excalidraw's own restore would, for the fields this editor reads. */
export function normalizeElement(el) {
  const base = {
    ...DEFAULT_ELEMENT_PROPS,
    angle: 0,
    groupIds: [],
    frameId: null,
    boundElements: null,
    link: null,
    locked: false,
    isDeleted: false,
    version: 1,
    updated: Date.now(),
    index: null,
    ...el,
  };
  base.seed ??= randomInteger();
  base.versionNonce ??= randomInteger();
  base.roundness = legacyRoundness(el);
  delete base.strokeSharpness;
  base.width ??= 0;
  base.height ??= 0;
  if (base.type === "text") {
    base.fontSize ??= DEFAULT_FONT_SIZE;
    base.fontFamily ??= DEFAULT_FONT_FAMILY;
    base.textAlign ??= "left";
    base.verticalAlign ??= "top";
    base.lineHeight ??= getLineHeight(base.fontFamily);
    base.text ??= "";
    base.originalText ??= base.text;
    base.containerId ??= null;
    base.autoResize ??= true;
  }
  if (base.type === "arrow" || base.type === "line" || base.type === "freedraw") {
    base.points ??= [[0, 0]];
  }
  if (base.type === "arrow" || base.type === "line") {
    base.startBinding ??= null;
    base.endBinding ??= null;
    base.startArrowhead ??= null;
    base.endArrowhead ??= base.type === "arrow" ? "arrow" : null;
    if (base.type === "arrow") base.elbowed ??= false;
    if (base.type === "line") base.polygon ??= false;
  }
  if (base.type === "freedraw") {
    base.pressures ??= [];
    base.simulatePressure ??= true;
  }
  return base;
}

/** An empty drawing, for a file that does not exist yet. */
export const emptyDocument = () => ({ elements: [], appState: { viewBackgroundColor: "#ffffff" }, files: {}, source: SOURCE });

export function parseDocument(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || (data.type && data.type !== "excalidraw") || !Array.isArray(data.elements)) {
    throw new Error("not an Excalidraw file (expected type \"excalidraw\" with an elements array)");
  }
  return {
    elements: data.elements.filter((e) => e && typeof e === "object" && e.type && e.id).map(normalizeElement),
    // Kept whole so saving round-trips settings this editor doesn't use.
    appState: { viewBackgroundColor: "#ffffff", ...(data.appState ?? {}) },
    files: data.files ?? {},
    source: data.source ?? SOURCE,
  };
}

export function serializeDocument({ elements, appState, files, source }) {
  const live = clearElementsForExport(syncInvalidIndices(getNonDeletedElements(elements)));
  return JSON.stringify({ type: "excalidraw", version: 2, source, elements: live, appState, files }, null, 2) + "\n";
}

const clone = (elements) => elements.map((e) => ({ ...e }));

/** Snapshots of the element list; each committed change is one step. */
export class History {
  constructor(limit = 100) { this.limit = limit; this.undoStack = []; this.redoStack = []; }
  /** Call before a change, with the elements as they are. */
  record(elements) {
    this.undoStack.push(clone(elements));
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }
  /** Returns the elements to restore, or null. */
  undo(current) {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push(clone(current));
    return clone(prev);
  }
  redo(current) {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(clone(current));
    return clone(next);
  }
}

// ---- merging --------------------------------------------------------------------------

// Fields that change without the element changing meaning. `index` is excluded because
// loading may renumber it; a real reorder bumps `version` anyway. `seed` is random for
// elements a file gave none, so two parses of one text disagree on it.
const VOLATILE = new Set(["version", "versionNonce", "updated", "index", "seed"]);
const sig = (el) => (!el || el.isDeleted ? "deleted" : JSON.stringify(el, (k, v) => (VOLATILE.has(k) ? undefined : v)));
// An element differs from the base when it appeared, vanished, or its version or content moved.
function changed(el, base) {
  const gone = !el || el.isDeleted;
  const baseGone = !base || base.isDeleted;
  if (gone || baseGone) return gone !== baseGone;
  return sig(el) !== sig(base) || el.version !== base.version;
}
const tombstone = (el) => (el.isDeleted ? el : { ...el, isDeleted: true, version: el.version + 1, versionNonce: randomInteger(), updated: Date.now() });
const touch = (el, patch) => ({ ...el, ...patch, version: el.version + 1, versionNonce: randomInteger(), updated: Date.now() });

/**
 * Three-way merge of element lists by id. `base` is what the editor last loaded or saved,
 * `local` the scene (deleted elements included), `remote` the file now. A side that changed
 * an element alone wins; if both changed it the higher `version` wins and a tie goes to
 * remote (those ids are pushed onto `conflicts`). Added elements are kept; an element the
 * file dropped goes unless it was changed locally.
 */
export function mergeElements(base, local, remote, conflicts = []) {
  const byId = (list) => new Map(list.map((e) => [e.id, e]));
  const [B, L, R] = [byId(base), byId(local), byId(remote)];
  const merged = new Map();
  for (const id of new Set([...L.keys(), ...R.keys()])) {
    const [b, l, r] = [B.get(id), L.get(id), R.get(id)];
    const lGone = !l || l.isDeleted;
    const rGone = !r || r.isDeleted;
    const lCh = changed(l, b);
    const rCh = changed(r, b);
    let pick;
    if (!lCh && !rCh) pick = l ?? r;
    else if (!rCh) pick = l;
    else if (!lCh) pick = rGone ? l && tombstone(l) : r;
    else if (sig(l) === sig(r)) pick = l ?? r;
    else {
      conflicts.push(id);
      if (rGone) pick = l ?? r;
      else if (!l) pick = r;
      else pick = l.version > r.version ? l : r;
    }
    if (pick && !(pick.isDeleted && !b)) merged.set(id, pick);
  }
  const ordered = [...merged.values()].map((e) => ({ ...e }));
  const sorted = ordered.every((e) => typeof e.index === "string") ? ordered.sort((a, c) => (a.index < c.index ? -1 : a.index > c.index ? 1 : 0)) : ordered;
  const result = repairBindings(sorted);
  syncInvalidIndices(result);
  return result;
}

/** Makes bound text, arrow bindings and `boundElements` agree after elements came from two sides. */
function repairBindings(elements) {
  const live = new Map(elements.filter((e) => !e.isDeleted).map((e) => [e.id, e]));
  const out = new Map(elements.map((e) => [e.id, e]));
  const patch = (id, fn) => { const cur = out.get(id); if (cur) out.set(id, fn(cur)); };
  for (const el of elements) {
    if (el.isDeleted) continue;
    if (el.type === "text" && el.containerId && !live.has(el.containerId)) {
      patch(el.id, (t) => tombstone(t));
    } else if (el.type === "text" && el.containerId) {
      const c = out.get(el.containerId);
      if (!(c.boundElements ?? []).some((b) => b.id === el.id)) patch(c.id, (x) => touch(x, { boundElements: [...(x.boundElements ?? []), { type: "text", id: el.id }] }));
    }
    if (el.type === "arrow" || el.type === "line") {
      for (const key of ["startBinding", "endBinding"]) {
        const b = el[key];
        if (!b) continue;
        if (!live.has(b.elementId)) patch(el.id, (a) => touch(a, { [key]: null }));
        else {
          const target = out.get(b.elementId);
          if (!(target.boundElements ?? []).some((x) => x.id === el.id)) patch(target.id, (x) => touch(x, { boundElements: [...(x.boundElements ?? []), { type: "arrow", id: el.id }] }));
        }
      }
    }
  }
  const final = [...out.values()];
  const alive = new Set(final.filter((e) => !e.isDeleted).map((e) => e.id));
  return final.map((e) => {
    const refs = e.boundElements;
    if (!refs?.some((b) => !alive.has(b.id))) return e;
    return touch(e, { boundElements: refs.filter((b) => alive.has(b.id)) });
  });
}
