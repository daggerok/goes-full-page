// One capture from start to the result tab: used by the popup
import { capturePage } from './capture.js';
import { saveCapture } from './store.js';

export async function openResult(tab, id) {
  const url = chrome.runtime.getURL('result.html?id=' + encodeURIComponent(id));
  if (tab.incognito) {
    // extension pages cannot open in an incognito window
    return chrome.windows.create({ url, focused: true });
  }
  return chrome.tabs.create({ url, windowId: tab.windowId, index: tab.index + 1, openerTabId: tab.id });
}

export async function captureToResult(tab, { signal, onProgress, onSplit, onSaving = () => {} } = {}) {
  const startedAt = Date.now();
  const result = await capturePage(tab, { signal, onProgress, onSplit });
  onSaving();
  const id = crypto.randomUUID();
  await saveCapture({
    id,
    createdAt: startedAt,
    pageUrl: tab.url,
    pageTitle: result.title || tab.title || '',
    cssWidth: result.cssWidth,
    cssHeight: result.cssHeight,
    scale: result.scale,
    width: result.width,
    height: result.height,
    parts: result.parts.map((p) => p.blob),
    layout: result.parts.map(({ left, top, width, height }) => ({ left, top, width, height })),
    links: [],
  });
  await openResult(tab, id);
  return id;
}
