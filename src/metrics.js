// There is no text measuring API in Herdr mods or in Node without a canvas. Excalidraw sizes
// text boxes with this: Excalifont averages ~0.55em per Latin glyph; CJK and Hangul take a
// full em. The CLI uses it so the files it writes match what the editor would measure.
// (src/main.js carries its own copy of the same numbers.)
import { setCustomTextMetricsProvider } from "@excalidraw/element";

const isWide = (c) => (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) ||
  (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1faff);

export const lineWidth = (text, size) => {
  let w = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    w += (isWide(c) ? 1 : c === 32 ? 0.3 : 0.55) * size;
  }
  return w;
};

export const installTextMetrics = () => setCustomTextMetricsProvider({ getLineWidth: (text, font) => lineWidth(text, parseFloat(font) || 20) });
