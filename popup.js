import { CaptureError } from './capture.js';
import { captureToResult } from './flow.js';
import { restrictionOf } from './restricted.js';

const MESSAGES = {
  browser: 'Chrome keeps its own pages (settings, new tab, extensions) closed to extensions. Open a regular web page and click again.',
  store: 'Chrome does not let extensions capture its extension store. Open another page and click again.',
  file: 'To capture files from your disk, open chrome://extensions, click Details on this extension and turn on "Allow access to file URLs".',
  pdf: 'This tab shows a PDF in Chrome\'s viewer, which extensions cannot capture. Download or print the PDF instead.',
  blocked: 'Chrome did not let the extension into this page. Open a regular web page and click again.',
  cancelled: 'Stopped. The page is back the way it was.',
  'page-gone': 'The page closed or reloaded during the capture. Try again.',
  timeout: 'The page stopped answering. Reload it and try again.',
  canvas: 'This page is too big for Chrome to hold as an image on this computer.',
};

const $ = (id) => document.getElementById(id);
const controller = new AbortController();

$('cancel').addEventListener('click', () => controller.abort());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') controller.abort();
});

function problem(code, detail) {
  $('working').hidden = true;
  const box = $('problem');
  box.hidden = false;
  box.textContent = MESSAGES[code] || 'Something went wrong' + (detail ? ' (' + detail + ')' : '') +
    '. Reload the page and try again.';
}

function progress(done, total) {
  const pct = Math.round((done / total) * 100);
  $('fill').style.width = pct + '%';
  $('track').setAttribute('aria-valuenow', String(pct));
  $('status').textContent = 'Capturing ' + done + ' of ' + total;
}

async function main() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return problem('blocked');
  const reason = restrictionOf(tab.url || '');
  if (reason === 'file') {
    if (!(await chrome.extension.isAllowedFileSchemeAccess())) return problem('file');
  } else if (reason) {
    return problem(reason);
  }
  try {
    await captureToResult(tab, {
      signal: controller.signal,
      onProgress: progress,
      onSplit: (count) => {
        const note = $('split');
        note.hidden = false;
        note.textContent = 'This page is bigger than one image can be, so it will be saved as ' + count + ' parts.';
      },
      onSaving: () => {
        $('status').textContent = 'Saving';
      },
    });
    window.close();
  } catch (e) {
    console.error(e);
    if (e instanceof CaptureError) problem(e.code, e.message);
    else problem('other', String((e && e.message) || e));
  }
}

main();
