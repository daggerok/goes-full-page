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
  const ours = /(scroll-behavior: auto|scrollbar-width: none|scroll-snap-type: none|position: relative|visibility: hidden|opacity: 0|transition-property: none|animation-name: none|overflow(-x|-y)?: visible|height: auto) !important/g;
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

const bandEdges = () => {
  const rects = Array.from(document.querySelectorAll('.band'), (el) => el.getBoundingClientRect());
  return rects.length ? [...rects.map((r) => r.top - rects[0].top), rects[rects.length - 1].bottom - rects[0].top] : [];
};

window.runCapture = async ({ url, width = 1280, height = 900, startY = 0, settleMs = 500, zoom = 1 }) => {
  const win = await chrome.windows.create({ url, width, height, focused: true });
  const tabId = win.tabs[0].id;
  await waitComplete(tabId);
  if (zoom !== 1) {
    await chrome.tabs.setZoomSettings(tabId, { scope: 'per-tab' });
    await chrome.tabs.setZoom(tabId, zoom);
  }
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
  const edges = zoom === 1 ? [] : await inTab(tabId, bandEdges, []);
  await chrome.windows.remove(win.id);
  if (result) {
    const bitmaps = [];
    for (const p of result.parts) bitmaps.push(await createImageBitmap(p.blob));
    last = { result, bitmaps };
  }
  return {
    error,
    ms,
    edges,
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

window.runFlow = async ({ url, width = 1280, height = 900 }) => {
  const { captureToResult } = await import('./flow.js');
  const win = await chrome.windows.create({ url, width, height, focused: true });
  const tabId = win.tabs[0].id;
  await waitComplete(tabId);
  const tab = await chrome.tabs.get(tabId);
  const id = await captureToResult(tab, {});
  return { id, windowId: win.id };
};

const drive = /^#drive=(\d+)$/.exec(location.hash);
if (drive) {
  chrome.tabs.get(Number(drive[1])).then((tab) => capturePage(tab, {})).catch(() => {});
}

window.runCancel = async ({ url, mode, width = 1280, height = 900, startY = 300 }) => {
  const win = await chrome.windows.create({ url, width, height, focused: true });
  const tabId = win.tabs[0].id;
  await waitComplete(tabId);
  await new Promise((r) => setTimeout(r, 300));
  const before = await inTab(tabId, snapshot, [startY]);
  const tab = await chrome.tabs.get(tabId);
  let error = null;
  const pressEsc = () => inTab(tabId, () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), []);
  const preparing = async () => {
    while ((await inTab(tabId, () => window.scrollY, [])) < 2000) await new Promise((r) => setTimeout(r, 30));
  };
  if (mode === 'esc-early' || mode === 'close-early') {
    let done;
    if (mode === 'esc-early') {
      done = capturePage(tab, {}).then(() => null, (e) => String((e && e.message) || e));
      await preparing();
      await pressEsc();
    } else {
      const driver = await chrome.tabs.create({ url: chrome.runtime.getURL('harness.html#drive=' + tabId), active: false });
      await preparing();
      await chrome.tabs.remove(driver.id);
      done = Promise.resolve('closed');
    }
    error = await done;
    // the preparation used to go on for seconds after the cancel
    await new Promise((r) => setTimeout(r, 6000));
  } else if (mode === 'close') {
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
          if (mode === 'esc') pressEsc();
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
