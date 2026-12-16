// Agent interface to .excalidraw files: `summary` lists a drawing compactly, `apply` edits it
// from a list of operations so nobody hand-writes element JSON, `open` shows it to the person. Bundled by build.mjs into
// mods/excalidraw/cli.mjs; it shares document.js with the editor so both write one format.
import "./node-shim.js";
import { readFile, writeFile, rename, rm, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  Scene, newElement, newArrowElement, newLinearElement, newTextElement, getBoundTextElement, redrawTextBoundingBox,
  bindOrUnbindLinearElement, updateBoundElements, fixBindingsAfterDeletion, getCommonBounds,
} from "@excalidraw/element";
import { FONT_FAMILY, ROUNDNESS, getLineHeight, DEFAULT_FONT_SIZE } from "@excalidraw/common";
import { emptyDocument, parseDocument, serializeDocument } from "./document.js";
import { installTextMetrics } from "./metrics.js";
import { open, openArgs } from "./open.js";

installTextMetrics();

const SHAPES = ["rectangle", "diamond", "ellipse"];
const CONTAINERS = [...SHAPES, "arrow"];
const STYLE = ["strokeColor", "backgroundColor", "fillStyle", "strokeWidth", "strokeStyle", "roughness", "opacity", "angle", "link", "locked", "roundness"];
const DEFAULT_SIZE = { rectangle: [160, 60], diamond: [160, 100], ellipse: [160, 80] };
const FONTS = { excalifont: FONT_FAMILY.Excalifont, nunito: FONT_FAMILY.Nunito, "lilita one": FONT_FAMILY["Lilita One"], "comic shanns": FONT_FAMILY["Comic Shanns"], virgil: FONT_FAMILY.Virgil, helvetica: FONT_FAMILY.Helvetica, cascadia: FONT_FAMILY.Cascadia };

const ALLOWED = {
  add: ["op", "type", "id", "x", "y", "width", "height", "label", "labelColor", "fontSize", "fontFamily", "textAlign", "text", "points", "x2", "y2", "startArrowhead", "endArrowhead", "group", "groupIds", ...STYLE],
  update: ["op", "id", "x", "y", "width", "height", "label", "labelColor", "fontSize", "fontFamily", "textAlign", "text", "points", "group", "groupIds", ...STYLE],
  delete: ["op", "id"],
  connect: ["op", "id", "from", "to", "label", "labelColor", "fontSize", "startArrowhead", "endArrowhead", "group", "groupIds", ...STYLE],
};

const fail = (message) => { throw new Error(message); };
const num = (v, name) => (Number.isFinite(v) ? v : fail(`${name} must be a number, got ${JSON.stringify(v)}`));
const roundness = (v, type) => {
  if (v === undefined) return type === "rectangle" || type === "diamond" ? { type: ROUNDNESS.ADAPTIVE_RADIUS } : type === "arrow" || type === "line" ? { type: ROUNDNESS.PROPORTIONAL_RADIUS } : null;
  if (v === "sharp" || v === null) return null;
  if (v === "round") return { type: type === "arrow" || type === "line" ? ROUNDNESS.PROPORTIONAL_RADIUS : ROUNDNESS.ADAPTIVE_RADIUS };
  return v;
};
const fontFamily = (v) => (v === undefined ? FONT_FAMILY.Excalifont : FONTS[String(v).toLowerCase()] ?? (Number.isInteger(v) ? v : fail(`unknown fontFamily ${JSON.stringify(v)}; use one of ${Object.keys(FONTS).join(", ")}`)));
const pick = (op, keys) => Object.fromEntries(keys.filter((k) => op[k] !== undefined).map((k) => [k, op[k]]));
const groups = (op) => (op.groupIds ?? (op.group === undefined ? undefined : [String(op.group)]));

/** Width and height of a linear element's points, which its constructor leaves at 0. */
const extent = (points) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
};

class Editor {
  constructor(doc) {
    this.doc = doc;
    this.scene = new Scene([]);
    this.scene.replaceAllElements(doc.elements);
  }

  live(id, what = "id") {
    const el = this.scene.getElement(id);
    return el && !el.isDeleted ? el : fail(`${what} ${JSON.stringify(id)} not found`);
  }

  boundText(el) { return getBoundTextElement(el, this.scene.getNonDeletedElementsMap()); }

  /** Sets, changes or (empty) removes the bound text of a shape or arrow. */
  setLabel(container, label, extra = {}) {
    if (!CONTAINERS.includes(container.type)) fail(`${container.type} ${container.id} cannot hold a label`);
    const existing = this.boundText(container);
    if (label === null || label === "") {
      if (existing) this.remove([existing.id]);
      return null;
    }
    const text = String(label);
    if (existing) {
      this.scene.mutateElement(existing, { text, originalText: text, ...extra });
      redrawTextBoundingBox(existing, container, this.scene);
      return existing;
    }
    const family = extra.fontFamily ?? FONT_FAMILY.Excalifont;
    const t = newTextElement({
      text, x: container.x, y: container.y, fontSize: extra.fontSize ?? DEFAULT_FONT_SIZE, fontFamily: family, lineHeight: getLineHeight(family),
      strokeColor: extra.strokeColor ?? container.strokeColor, opacity: 100, roughness: container.roughness,
      textAlign: "center", verticalAlign: "middle", containerId: container.id,
    });
    this.scene.insertElement(t);
    this.scene.mutateElement(container, { boundElements: [...(container.boundElements ?? []), { type: "text", id: t.id }] });
    redrawTextBoundingBox(t, container, this.scene);
    return t;
  }

  textExtras(op) {
    const out = {};
    if (op.fontSize !== undefined) out.fontSize = num(op.fontSize, "fontSize");
    if (op.fontFamily !== undefined) out.fontFamily = fontFamily(op.fontFamily);
    if (op.textAlign !== undefined) out.textAlign = op.textAlign;
    if (op.labelColor !== undefined) out.strokeColor = op.labelColor;
    return out;
  }

  claimId(el, id) {
    if (id === undefined) return el;
    if (typeof id !== "string" || !id) fail("id must be a non-empty string");
    if (this.scene.getElement(id)) fail(`id ${JSON.stringify(id)} already exists`);
    return { ...el, id };
  }

  add(op) {
    const { type } = op;
    const style = { ...pick(op, STYLE.filter((k) => k !== "roundness")), roundness: roundness(op.roundness, type) };
    const gids = groups(op);
    const base = { x: num(op.x ?? 0, "x"), y: num(op.y ?? 0, "y"), ...style, ...(gids ? { groupIds: gids } : {}) };
    let el;
    if (SHAPES.includes(type)) {
      const [w, h] = DEFAULT_SIZE[type];
      el = newElement({ type, ...base, width: num(op.width ?? w, "width"), height: num(op.height ?? h, "height") });
    } else if (type === "text") {
      if (op.text === undefined) fail("text elements need \"text\"");
      const extra = this.textExtras(op);
      const family = extra.fontFamily ?? FONT_FAMILY.Excalifont;
      el = newTextElement({ ...base, roundness: null, text: String(op.text), fontSize: extra.fontSize ?? DEFAULT_FONT_SIZE, fontFamily: family, lineHeight: getLineHeight(family), textAlign: extra.textAlign ?? "left" });
    } else if (type === "arrow" || type === "line") {
      const points = op.points ?? [[0, 0], [num(op.x2 ?? base.x + 100, "x2") - base.x, num(op.y2 ?? base.y, "y2") - base.y]];
      if (!Array.isArray(points) || points.length < 2 || !points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) fail("points must be [[x,y], ...] relative to x,y, at least 2");
      el = type === "arrow"
        ? newArrowElement({ type, ...base, points, startArrowhead: op.startArrowhead ?? null, endArrowhead: op.endArrowhead === undefined ? "arrow" : op.endArrowhead })
        : newLinearElement({ type, ...base, points });
    } else fail(`unknown type ${JSON.stringify(type)}; use rectangle, diamond, ellipse, text, arrow, line (or connect for bound arrows)`);
    el = this.claimId(el, op.id);
    if (type === "arrow" || type === "line") el = { ...el, ...extent(el.points) };
    this.scene.insertElement(el);
    const label = op.label === undefined ? null : this.setLabel(el, op.label, this.textExtras(op));
    return { id: el.id, ...(label ? { labelId: label.id } : {}) };
  }

  update(op) {
    const el = this.live(op.id);
    const bound = el.type === "text" ? null : this.boundText(el);
    const patch = pick(op, STYLE.filter((k) => k !== "roundness"));
    if (op.roundness !== undefined) patch.roundness = roundness(op.roundness, el.type);
    for (const k of ["x", "y", "width", "height"]) if (op[k] !== undefined) patch[k] = num(op[k], k);
    const gids = groups(op);
    if (gids) patch.groupIds = gids;
    if (op.points !== undefined) Object.assign(patch, { points: op.points }, extent(op.points));
    if (el.type === "text") {
      Object.assign(patch, this.textExtras(op));
      if (op.labelColor !== undefined) fail("labelColor applies to shapes; use strokeColor on a text element");
      if (op.text !== undefined) { patch.text = String(op.text); patch.originalText = String(op.text); }
      if (el.containerId) { delete patch.x; delete patch.y; }
    }
    if (Object.keys(patch).length) this.scene.mutateElement(el, patch);
    if (el.type === "text") {
      const container = el.containerId ? this.scene.getElement(el.containerId) : null;
      if (container) redrawTextBoundingBox(el, container, this.scene);
      else if (patch.text !== undefined || patch.fontSize !== undefined || patch.fontFamily !== undefined) this.refreshText(el);
    } else {
      if (op.label !== undefined) this.setLabel(el, op.label, this.textExtras(op));
      else if (bound) {
        if (op.fontSize !== undefined || op.fontFamily !== undefined || op.labelColor !== undefined || op.textAlign !== undefined) this.scene.mutateElement(bound, this.textExtras(op));
        redrawTextBoundingBox(bound, el, this.scene);
      }
      updateBoundElements(el, this.scene);
    }
    return { id: el.id };
  }

  /** Free text has no container; re-measure it for new text or font. */
  refreshText(el) {
    const family = el.fontFamily;
    const fresh = newTextElement({ text: el.text, x: el.x, y: el.y, fontSize: el.fontSize, fontFamily: family, lineHeight: getLineHeight(family), textAlign: el.textAlign });
    this.scene.mutateElement(el, { width: fresh.width, height: fresh.height, lineHeight: fresh.lineHeight });
  }

  remove(ids) {
    const all = new Set(ids);
    const map = this.scene.getNonDeletedElementsMap();
    for (const id of ids) { const t = this.boundText(map.get(id) ?? null); if (t) all.add(t.id); }
    const deleted = [];
    for (const id of all) {
      const el = map.get(id);
      if (!el) continue;
      if (el.type === "text" && el.containerId && !all.has(el.containerId)) {
        const c = map.get(el.containerId);
        if (c) this.scene.mutateElement(c, { boundElements: (c.boundElements ?? []).filter((b) => b.id !== el.id) });
      }
      this.scene.mutateElement(el, { isDeleted: true });
      deleted.push(el);
    }
    fixBindingsAfterDeletion(this.scene.getNonDeletedElements(), deleted);
    return [...all];
  }

  delete(op) {
    this.live(op.id);
    return { id: op.id, deleted: this.remove([op.id]) };
  }

  connect(op) {
    const from = this.live(op.from, "from");
    const to = this.live(op.to, "to");
    if (from.id === to.id) fail("from and to are the same element");
    const centre = (e) => ({ x: e.x + e.width / 2, y: e.y + e.height / 2 });
    const [a, b] = [centre(from), centre(to)];
    const style = { ...pick(op, STYLE.filter((k) => k !== "roundness")), roundness: roundness(op.roundness, "arrow") };
    const gids = groups(op);
    let arrow = newArrowElement({
      type: "arrow", x: a.x, y: a.y, ...style, ...(gids ? { groupIds: gids } : {}), points: [[0, 0], [b.x - a.x, b.y - a.y]],
      startArrowhead: op.startArrowhead ?? null, endArrowhead: op.endArrowhead === undefined ? "arrow" : op.endArrowhead,
    });
    arrow = this.claimId(arrow, op.id);
    this.scene.insertElement(arrow);
    bindOrUnbindLinearElement(arrow, from, to, this.scene);
    // The editor's usual small gap, so the ends sit just off the outlines.
    const gap = (bd) => bd && { ...bd, gap: 4 };
    this.scene.mutateElement(arrow, { startBinding: gap(arrow.startBinding), endBinding: gap(arrow.endBinding) });
    for (const shape of [from, to]) updateBoundElements(shape, this.scene);
    const label = op.label === undefined ? null : this.setLabel(arrow, op.label, this.textExtras(op));
    return { id: arrow.id, ...(label ? { labelId: label.id } : {}) };
  }

  run(ops) {
    return ops.map((op, i) => {
      try {
        if (!op || typeof op !== "object" || !ALLOWED[op.op]) fail(`"op" must be one of ${Object.keys(ALLOWED).join(", ")}`);
        const unknown = Object.keys(op).filter((k) => !ALLOWED[op.op].includes(k));
        if (unknown.length) fail(`unknown field${unknown.length > 1 ? "s" : ""} ${unknown.join(", ")} for ${op.op}; allowed: ${ALLOWED[op.op].join(", ")}`);
        return { op: op.op, ...this[op.op](op) };
      } catch (e) {
        throw new Error(`op ${i} (${JSON.stringify(op).slice(0, 120)}): ${e.message}`);
      }
    });
  }

  text() { return serializeDocument({ ...this.doc, elements: this.scene.getElementsIncludingDeleted() }); }
}

// ---- summary ----------------------------------------------------------------------

const r = (v) => Math.round(v * 10) / 10;

function summary(doc, file) {
  const scene = new Scene([]);
  scene.replaceAllElements(doc.elements);
  const map = scene.getNonDeletedElementsMap();
  const els = scene.getNonDeletedElements();
  const boundIds = new Set(els.filter((e) => e.type === "text" && e.containerId && map.has(e.containerId)).map((e) => e.id));
  const lines = [];
  if (els.length) {
    const [x1, y1, x2, y2] = getCommonBounds(els);
    lines.push(`${file}: ${els.length - boundIds.size} elements, bounds x ${r(x1)}..${r(x2)}, y ${r(y1)}..${r(y2)} (${r(x2 - x1)} x ${r(y2 - y1)}). px units, origin top-left, y grows down. background ${doc.appState.viewBackgroundColor}`);
  } else lines.push(`${file}: empty drawing`);
  for (const el of els) {
    if (boundIds.has(el.id)) continue;
    const parts = [el.id, el.type, `x=${r(el.x)} y=${r(el.y)} w=${r(el.width)} h=${r(el.height)}`];
    if (el.angle) parts.push(`angle=${r(el.angle)}`);
    if (el.type === "text") parts.push(`text=${JSON.stringify(el.text)}`, `fontSize=${el.fontSize}`);
    else {
      const label = getBoundTextElement(el, map);
      if (label) parts.push(`label=${JSON.stringify(label.text)}`);
    }
    parts.push(`stroke=${el.strokeColor}`);
    if (el.type !== "text") parts.push(`fill=${el.backgroundColor}`);
    if (el.type === "arrow" || el.type === "line") {
      const end = el.points[el.points.length - 1];
      parts.push(`end=(${r(el.x + end[0])},${r(el.y + end[1])})`);
      if (el.type === "arrow") parts.push(`from=${el.startBinding?.elementId ?? "-"}`, `to=${el.endBinding?.elementId ?? "-"}`);
    }
    if (el.groupIds?.length) parts.push(`group=${el.groupIds.join("+")}`);
    if (el.locked) parts.push("locked");
    lines.push(parts.join(" "));
  }
  return lines.join("\n");
}

// ---- command line -----------------------------------------------------------------

const USAGE = `usage:
  node cli.mjs summary <file.excalidraw>
  node cli.mjs apply <file.excalidraw> <ops.json | ->     (ops: JSON array; - reads stdin)
  node cli.mjs open [--right|--down|--tab] [--name <name>] [--focus] <file.excalidraw>
      beside the terminal that runs this, or with --tab in its space; keeps the person's focus unless --focus

ops (coordinates in px, origin top-left, y grows down):
  {"op":"add","type":"rectangle|diamond|ellipse","id"?,"x","y","width"?,"height"?,"label"?,"strokeColor"?,"backgroundColor"?,"fillStyle"?,"roughness"?,...}
  {"op":"add","type":"text","x","y","text","fontSize"?}
  {"op":"add","type":"arrow|line","x","y","x2","y2" | "points":[[0,0],[dx,dy]]}
  {"op":"update","id","x"?,"y"?,"width"?,"height"?,"label"?,"text"?,"strokeColor"?,...}
  {"op":"delete","id"}
  {"op":"connect","from":"<id>","to":"<id>","label"?}      arrow bound to both shapes
Prints {"ok":true,"results":[...]} with the ids created; a failing op writes nothing.`;

async function readOps(source) {
  const text = source === "-" ? await new Promise((res, rej) => { let s = ""; process.stdin.setEncoding("utf8").on("data", (c) => (s += c)).on("end", () => res(s)).on("error", rej); }) : await readFile(source, "utf8");
  let ops = JSON.parse(text);
  if (ops && !Array.isArray(ops) && Array.isArray(ops.ops)) ops = ops.ops;
  if (!Array.isArray(ops)) ops = [ops];
  return ops;
}

async function load(file) {
  let text;
  try { text = await readFile(file, "utf8"); } catch (e) { if (e.code === "ENOENT") return emptyDocument(); throw e; }
  return parseDocument(text);
}

async function writeAtomic(file, text) {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try { await writeFile(tmp, text); await rename(tmp, file); } catch (e) { await rm(tmp, { force: true }); throw e; }
}

async function main([cmd, file, opsSource, ...more]) {
  const opening = cmd === "open" && openArgs([file, opsSource, ...more].filter((a) => a !== undefined));
  if (cmd === "summary" && file) {
    try { await readFile(file); } catch (e) { throw new Error(`can't read ${file}: ${e.message}`); }
    console.log(summary(await load(file), file));
  } else if (cmd === "apply" && file && opsSource) {
    const editor = new Editor(await load(file));
    const results = editor.run(await readOps(opsSource));
    await writeAtomic(resolve(file), editor.text());
    console.log(JSON.stringify({ ok: true, results }));
  } else if (opening) {
    console.log(JSON.stringify(await open(opening)));
  } else {
    console.error(USAGE);
    process.exitCode = cmd ? 2 : 0;
  }
}

// Scene throttles an assertion with a 60 s lodash timer that would keep Node alive; exit
// once stdout and stderr are flushed.
const exit = () => process.stderr.write("", () => process.stdout.write("", () => process.exit(process.exitCode ?? 0)));
main(process.argv.slice(2))
  .catch((e) => { console.error(process.env.CLI_DEBUG ? e.stack : `error: ${e.message}`); process.exitCode = 1; })
  .finally(exit);
