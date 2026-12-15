// Capture engine: drives content.js tile by tile, grabs each visible tile and stitches them
import { MAX_CANVAS_AREA, MAX_CANVAS_SIDE, overlapFor, partsUnder, planAxis, planParts } from './stitch.js';

const PORT_NAME = 'goes-full-page';
const QUOTA = chrome.tabs.MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND || 2;
const CAPTURE_GAP_MS = Math.ceil(1000 / QUOTA) + 80;
const CAPTURE_TRIES = 5;
const PREPARE_TIMEOUT_MS = 30000;
const STEP_TIMEOUT_MS = 10000;
const PROBE_TRIES = 6;

export class CaptureError extends Error {
  constructor(code, detail) {
    super(detail ? code + ': ' + detail : code);
    this.code = code;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Request and answer over a port to content.js
function connect(tabId, onEvent) {
  const port = chrome.tabs.connect(tabId, { name: PORT_NAME });
  const pending = new Map();
  let seq = 0;
  let closed = null;
  port.onMessage.addListener((msg) => {
    if (msg.event) return onEvent(msg.event);
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.ok) p.resolve(msg.value);
    else p.reject(msg.error === 'cancelled' ? new CaptureError('cancelled') : new CaptureError('page', msg.error));
  });
  port.onDisconnect.addListener(() => {
    closed = new CaptureError('page-gone');
    for (const p of pending.values()) {
      clearTimeout(p.timer);
      p.reject(closed);
    }
    pending.clear();
  });
  const call = (type, args = {}, timeout = STEP_TIMEOUT_MS) => new Promise((resolve, reject) => {
    if (closed) return reject(closed);
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new CaptureError('timeout', type));
    }, timeout);
    pending.set(id, { resolve, reject, timer });
    port.postMessage({ id, type, ...args });
  });
  return { call, close: () => port.disconnect() };
}

function dataUrlToBlob(url) {
  const comma = url.indexOf(',');
  const mime = url.slice(5, url.indexOf(';'));
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// captureVisibleTab with the per-second quota respected and retries on a quota error
function grabber(windowId) {
  let last = -Infinity;
  return async function grab() {
    for (let attempt = 1; ; attempt++) {
      const wait = last + CAPTURE_GAP_MS - performance.now();
      if (wait > 0) await sleep(wait);
      last = performance.now();
      try {
        const url = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
        return await createImageBitmap(dataUrlToBlob(url));
      } catch (e) {
        const quota = /MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND|quota/i.test(String(e && e.message));
        if (!quota || attempt >= CAPTURE_TRIES) throw new CaptureError('grab', String((e && e.message) || e));
        await sleep(CAPTURE_GAP_MS * 2 ** attempt);
      }
    }
  };
}

// True when a canvas of this size can be drawn into and read back
export function canvasWorks(width, height) {
  try {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.fillStyle = '#123456';
    ctx.fillRect(width - 1, height - 1, 1, 1);
    const d = ctx.getImageData(width - 1, height - 1, 1, 1).data;
    canvas.width = 0;
    canvas.height = 0;
    return d[0] === 0x12 && d[1] === 0x34 && d[2] === 0x56 && d[3] === 255;
  } catch (e) {
    return false;
  }
}

// Plans parts with the measured limits, then halves the area until the biggest part works here
function fitParts(width, height) {
  let area = MAX_CANVAS_AREA;
  let side = MAX_CANVAS_SIDE;
  for (let i = 0; i < PROBE_TRIES; i++) {
    const parts = planParts(width, height, side, area);
    const big = parts[0];
    if (canvasWorks(big.width, big.height)) return parts;
    area = Math.floor(area / 2);
    side = Math.min(side, Math.floor(Math.sqrt(area) * 2));
  }
  throw new CaptureError('canvas', 'no canvas size works on this browser');
}

/**
 * Captures the whole page of `tab`.
 * onProgress(done, total) after each tile, onSplit(count) when the result needs several parts.
 * Resolves to { width, height, scale, cssWidth, cssHeight, title, parts: [{blob, left, top, width, height}] }
 */
export async function capturePage(tab, { onProgress = () => {}, onSplit = () => {}, signal } = {}) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  } catch (e) {
    throw new CaptureError('blocked', String((e && e.message) || e));
  }
  let cancelled = false;
  const link = connect(tab.id, (event) => {
    if (event === 'cancelled') cancelled = true;
  });
  const check = () => {
    if (cancelled || (signal && signal.aborted)) throw new CaptureError('cancelled');
  };
  const live = new Map();
  try {
    const page = await link.call('prepare', {}, PREPARE_TIMEOUT_MS);
    if (page.contentType === 'application/pdf') throw new CaptureError('pdf');
    check();
    const grab = grabber(tab.windowId);

    const first = await link.call('scrollTo', { x: 0, y: 0, hideFixed: false });
    check();
    const firstShot = await grab();
    const scale = firstShot.width / page.viewWidth;
    const overlap = overlapFor(scale);
    const xs = planAxis(page.fullWidth, page.viewWidth, overlap);
    const ys = planAxis(page.fullHeight, page.viewHeight, overlap);
    const tiles = [];
    for (const y of ys) for (const x of xs) tiles.push({ x, y });
    const width = Math.round(page.fullWidth * scale);
    const height = Math.round(page.fullHeight * scale);
    const parts = fitParts(width, height);
    if (parts.length > 1) onSplit(parts.length);
    const blobs = new Array(parts.length);

    const draw = (bitmap, pos) => {
      const dx = Math.round(pos.x * scale);
      const dy = Math.round(pos.y * scale);
      // rows above this tile are complete: encode and free them
      for (const [index, canvas] of live) {
        const p = parts[index];
        if (p.top + p.height <= dy) finish(index, canvas);
      }
      for (const p of partsUnder(parts, dx, dy, bitmap.width, bitmap.height)) {
        let canvas = live.get(p.index);
        if (!canvas) {
          if (blobs[p.index]) continue;
          canvas = new OffscreenCanvas(p.width, p.height);
          live.set(p.index, canvas);
        }
        canvas.getContext('2d').drawImage(bitmap, dx - p.left, dy - p.top);
      }
      bitmap.close();
    };
    const finish = (index, canvas) => {
      live.delete(index);
      blobs[index] = canvas.convertToBlob({ type: 'image/png' }).then((blob) => {
        canvas.width = 0;
        canvas.height = 0;
        return blob;
      });
    };

    draw(firstShot, first);
    onProgress(1, tiles.length);
    for (let i = 1; i < tiles.length; i++) {
      check();
      const pos = await link.call('scrollTo', { ...tiles[i], hideFixed: true });
      check();
      draw(await grab(), pos);
      onProgress(i + 1, tiles.length);
    }
    for (const [index, canvas] of live) finish(index, canvas);
    const done = await Promise.all(blobs);
    return {
      width,
      height,
      scale,
      cssWidth: page.fullWidth,
      cssHeight: page.fullHeight,
      viewWidth: page.viewWidth,
      viewHeight: page.viewHeight,
      title: page.title,
      parts: parts.map((p, i) => ({ blob: done[i], left: p.left, top: p.top, width: p.width, height: p.height })),
    };
  } finally {
    for (const canvas of live.values()) {
      canvas.width = 0;
      canvas.height = 0;
    }
    try {
      await link.call('finish', {}, 2000);
    } catch (e) {
      // the page restores itself when the port closes
    }
    link.close();
  }
}
