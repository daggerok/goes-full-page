// Pure planning helpers for the capture: no browser APIs here, so they are easy to test

// Measured on Chrome 159 for macOS (see NOTES.md): a canvas side up to 65535 px and an area up
// to 268435456 px (2^28) still draw and read back. The capture probes the real canvas as well
// and halves the area until it works, so these are the upper bounds only
export const MAX_CANVAS_SIDE = 65535;
export const MAX_CANVAS_AREA = 268435456;

// Scroll positions that cover `full` with windows of `view`; neighbours overlap by `overlap`
export function planAxis(full, view, overlap = 0) {
  if (full <= view) return [0];
  const step = Math.max(1, view - overlap);
  const out = [];
  for (let p = 0; p + view < full; p += step) out.push(p);
  const last = full - view;
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

// Splits a width x height image into parts that each fit in one canvas, row by row
export function planParts(width, height, maxSide = MAX_CANVAS_SIDE, maxArea = MAX_CANVAS_AREA) {
  const colWidth = Math.min(width, maxSide);
  const rowHeight = Math.max(1, Math.min(height, maxSide, Math.floor(maxArea / colWidth)));
  const parts = [];
  let row = 0;
  for (let top = 0; top < height; top += rowHeight, row++) {
    let col = 0;
    for (let left = 0; left < width; left += colWidth, col++) {
      parts.push({
        index: parts.length,
        row,
        col,
        left,
        top,
        width: Math.min(colWidth, width - left),
        height: Math.min(rowHeight, height - top),
      });
    }
  }
  return parts;
}

// Parts that a tile drawn at (x, y) with size w x h touches
export function partsUnder(parts, x, y, w, h) {
  return parts.filter((p) => x < p.left + p.width && x + w > p.left && y < p.top + p.height && y + h > p.top);
}

// A non-integer scale (browser zoom, some displays) can leave a rounding gap between tiles,
// so tiles then overlap by a few CSS pixels
export function overlapFor(scale) {
  return Math.abs(scale - Math.round(scale)) > 0.001 ? 2 : 0;
}
