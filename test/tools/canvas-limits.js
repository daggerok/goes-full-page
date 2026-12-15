// Finds the largest OffscreenCanvas side and area this browser can draw into and read back
function works(w, h) {
  try {
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#123456';
    ctx.fillRect(w - 1, h - 1, 1, 1);
    const d = ctx.getImageData(w - 1, h - 1, 1, 1).data;
    return d[0] === 0x12 && d[1] === 0x34 && d[2] === 0x56 && d[3] === 255;
  } catch (e) {
    return false;
  }
}
function search(fn, lo, hi) {
  // lo works, hi fails
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (fn(mid)) lo = mid; else hi = mid;
  }
  return lo;
}
const side = search(h => works(1, h), 1, 1 << 20);
const w = 8192;
const areaH = search(h => works(w, h), 1, Math.ceil((1 << 30) / w));
const w2 = 4096;
const areaH2 = search(h => works(w2, h), 1, Math.ceil((1 << 30) / w2));
document.getElementById('out').textContent = JSON.stringify({
  ua: navigator.userAgent, maxSide: side, area8192: w * areaH, area4096: w2 * areaH2,
});
