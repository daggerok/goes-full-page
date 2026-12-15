// Test build only. Opens a target window, runs the real capture engine on it and lets
// test/e2e/run.mjs read pixels and thumbnails of the stitched result
import { capturePage } from './capture.js';

let last = null;

function waitComplete(tabId) {
  return new Promise((resolve) => {
    const check = (id, info) => {
      if (id === tabId && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(check);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(check);
    chrome.tabs.get(tabId).then((t) => {
      if (t.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(check);
        resolve();
      }
    });
  });
}

function snapshot(y) {
  if (y !== null) window.scrollTo({ left: 0, top: y, behavior: 'instant' });
  // declarations the capture sets; any of them left behind is a restore bug
  const ours = /(scroll-behavior: auto|scrollbar-width: none|position: static|visibility: hidden|opacity: 0|transition: none|animation: none|overflow: visible|height: auto) !important/g;
  const marks = [];
  for (const e of document.querySelectorAll('*')) {
    const st = e.getAttribute('style') || '';
    for (const m of st.match(ours) || []) marks.push(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ' ' + m);
  }
  return {
    x: window.scrollX,
    y: window.scrollY,
    styles: Array.from(document.querySelectorAll('*'), (e) => e.getAttribute('style') || '').join('|'),
    marks,
  };
}

// restored = same scroll position and no capture declaration that was not there before
function compare(before, after) {
  const left = after.marks.filter((m) => !before.marks.includes(m));
  return {
    restored: before.x === after.x && before.y === after.y && left.length === 0,
    leftovers: left.slice(0, 5),
    pageChangedStyles: before.styles !== after.styles,
  };
}

async function inTab(tabId, func, args) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return r.result;
}

window.runCapture = async ({ url, width = 1280, height = 900, startY = 0, settleMs = 500 }) => {
  const win = await chrome.windows.create({ url, width, height, focused: true });
  const tabId = win.tabs[0].id;
  await waitComplete(tabId);
  await new Promise((r) => setTimeout(r, settleMs));
  const before = await inTab(tabId, snapshot, [startY]);
  const tab = await chrome.tabs.get(tabId);
  const started = performance.now();
  let error = null;
  let result = null;
  try {
    result = await capturePage(tab, {});
  } catch (e) {
    error = String((e && e.message) || e);
  }
  const ms = Math.round(performance.now() - started);
  await new Promise((r) => setTimeout(r, 300));
  const after = await inTab(tabId, snapshot, [null]);
  await chrome.windows.remove(win.id);
  if (result) {
    const bitmaps = [];
    for (const p of result.parts) bitmaps.push(await createImageBitmap(p.blob));
    last = { result, bitmaps };
  }
  return {
    error,
    ms,
    ...compare(before, after),
    before: { x: before.x, y: before.y },
    after: { x: after.x, y: after.y },
    width: result && result.width,
    height: result && result.height,
    scale: result && result.scale,
    cssWidth: result && result.cssWidth,
    cssHeight: result && result.cssHeight,
    viewWidth: result && result.viewWidth,
    viewHeight: result && result.viewHeight,
    parts: result && result.parts.map(({ left, top, width, height, blob }) => ({ left, top, width, height, bytes: blob.size })),
  };
};

// points in full-image device pixels -> [[r, g, b, a], ...]
window.pixels = (points) => {
  const c = new OffscreenCanvas(1, 1);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  return points.map(([x, y]) => {
    const i = last.result.parts.findIndex((p) => x >= p.left && x < p.left + p.width && y >= p.top && y < p.top + p.height);
    if (i < 0) return null;
    const p = last.result.parts[i];
    ctx.clearRect(0, 0, 1, 1);
    ctx.drawImage(last.bitmaps[i], x - p.left, y - p.top, 1, 1, 0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  });
};

// every row of column x -> colors, run-length encoded: [[r, g, b, count], ...]
window.column = (x) => {
  const runs = [];
  for (let i = 0; i < last.result.parts.length; i++) {
    const p = last.result.parts[i];
    if (x < p.left || x >= p.left + p.width) continue;
    const c = new OffscreenCanvas(1, p.height);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(last.bitmaps[i], x - p.left, 0, 1, p.height, 0, 0, 1, p.height);
    const d = ctx.getImageData(0, 0, 1, p.height).data;
    for (let y = 0; y < p.height; y++) {
      const r = d[y * 4], g = d[y * 4 + 1], b = d[y * 4 + 2];
      const top = runs[runs.length - 1];
      if (top && top[0] === r && top[1] === g && top[2] === b) top[3]++;
      else runs.push([r, g, b, 1]);
    }
  }
  return runs;
};

// downscaled PNG of each part, as data URLs
window.thumbs = async (maxWidth = 480) => {
  const out = [];
  for (const b of last.bitmaps) {
    const k = Math.min(1, maxWidth / b.width);
    const w = Math.max(1, Math.round(b.width * k));
    const h = Math.max(1, Math.round(b.height * k));
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d').drawImage(b, 0, 0, w, h);
    const blob = await c.convertToBlob({ type: 'image/png' });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    out.push(btoa(s));
  }
  return out;
};

// The popup's own flow (capture, save, open the result tab) on a target window
window.runFlow = async ({ url, width = 1280, height = 900 }) => {
  const { captureToResult } = await import('./flow.js');
  const win = await chrome.windows.create({ url, width, height, focused: true });
  const tabId = win.tabs[0].id;
  await waitComplete(tabId);
  const tab = await chrome.tabs.get(tabId);
  const id = await captureToResult(tab, {});
  return { id, windowId: win.id };
};

// Driver mode: harness.html#drive=<tabId> captures that tab until its own tab is closed
const drive = /^#drive=(\d+)$/.exec(location.hash);
if (drive) {
  chrome.tabs.get(Number(drive[1])).then((tab) => capturePage(tab, {})).catch(() => {});
}

// Stops a capture in the middle: 'abort' (Stop button), 'esc' (Esc in the page) or 'close' (popup closed)
window.runCancel = async ({ url, mode, width = 1280, height = 900, startY = 300 }) => {
  const win = await chrome.windows.create({ url, width, height, focused: true });
  const tabId = win.tabs[0].id;
  await waitComplete(tabId);
  await new Promise((r) => setTimeout(r, 300));
  const before = await inTab(tabId, snapshot, [startY]);
  const tab = await chrome.tabs.get(tabId);
  let error = null;
  if (mode === 'close') {
    const driver = await chrome.tabs.create({ url: chrome.runtime.getURL('harness.html#drive=' + tabId), active: false });
    await new Promise((r) => setTimeout(r, 3000));
    await chrome.tabs.remove(driver.id);
    error = 'closed';
  } else {
    const controller = new AbortController();
    try {
      await capturePage(tab, {
        signal: controller.signal,
        onProgress: (done) => {
          if (done < 2) return;
          if (mode === 'abort') controller.abort();
          if (mode === 'esc') {
            inTab(tabId, () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), []);
          }
        },
      });
    } catch (e) {
      error = String((e && e.message) || e);
    }
  }
  await new Promise((r) => setTimeout(r, 800));
  const after = await inTab(tabId, snapshot, [null]);
  await chrome.windows.remove(win.id);
  return { error, ...compare(before, after), before: { x: before.x, y: before.y }, after: { x: after.x, y: after.y } };
};
