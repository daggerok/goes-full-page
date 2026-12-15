
// limits seen on desktop Chrome; the capture still probes the real canvas
export const MAX_CANVAS_SIDE = 65535;
export const MAX_CANVAS_AREA = 268435456;

export function planAxis(full, view, overlap = 0) {
  if (full <= view) return [0];
  const step = Math.max(1, view - overlap);
  const out = [];
  for (let p = 0; p + view < full; p += step) out.push(p);
  const last = full - view;
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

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

export function partsUnder(parts, x, y, w, h) {
  return parts.filter((p) => x < p.left + p.width && x + w > p.left && y < p.top + p.height && y + h > p.top);
}

// a fractional scale can leave a gap between tiles, so they overlap a little
export function overlapFor(scale) {
  return Math.abs(scale - Math.round(scale)) > 0.001 ? 2 : 0;
}
