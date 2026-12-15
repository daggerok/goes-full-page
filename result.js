import { captureFileName } from './names.js';
import { buildPdf } from './pdf.js';
import { loadCapture } from './store.js';

const $ = (id) => document.getElementById(id);

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const child of children) node.append(child);
  return node;
}

function showError(text) {
  $('title').textContent = 'No capture to show';
  const box = $('error');
  box.hidden = false;
  box.textContent = text;
}

function downloadLink(blob, name, label) {
  return el('a', { className: 'button', href: URL.createObjectURL(blob), download: name, textContent: label });
}

function pdfButton(rec, name) {
  const label = 'Download PDF';
  const button = el('button', { type: 'button', id: 'pdf', className: 'button', textContent: label });
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Making the PDF...';
    try {
      const url = URL.createObjectURL(await buildPdf(rec.parts, rec.scale));
      const link = el('a', { href: url, download: name });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      button.textContent = label;
    } catch (e) {
      button.textContent = 'PDF failed: ' + String((e && e.message) || e);
    }
    button.disabled = false;
  });
  return button;
}

async function main() {
  const id = new URLSearchParams(location.search).get('id');
  if (!id) return showError('This page opens after a capture. Click the extension button on a web page to make one.');
  let rec;
  try {
    rec = await loadCapture(id);
  } catch (e) {
    return showError('The capture could not be read: ' + String((e && e.message) || e));
  }
  if (!rec) return showError('This capture is no longer stored. Only the newest 10 captures are kept.');
  if (!rec.parts.length || rec.parts.some((b) => !b)) return showError('This capture is incomplete. Try capturing the page again.');

  const when = new Date(rec.createdAt);
  const count = rec.parts.length;
  document.title = 'Capture: ' + (rec.pageTitle || rec.pageUrl);
  $('title').textContent = rec.pageTitle || rec.pageUrl;
  $('meta').append(
    el('a', { href: rec.pageUrl, textContent: rec.pageUrl, rel: 'noreferrer' }),
    ' - ' + rec.width + ' x ' + rec.height + ' px' + (count > 1 ? ', ' + count + ' parts' : '') +
    ' - ' + when.toLocaleString(),
  );

  rec.parts.forEach((blob, i) => {
    const name = captureFileName(rec.pageUrl, when, { part: i + 1, parts: count });
    const part = rec.layout[i];
    const img = el('img', {
      className: 'shot',
      src: URL.createObjectURL(blob),
      alt: 'Capture of ' + (rec.pageTitle || rec.pageUrl) + (count > 1 ? ', part ' + (i + 1) : ''),
      tabIndex: 0,
      width: Math.round(part.width / rec.scale),
    });
    const toggle = () => img.classList.toggle('actual');
    img.addEventListener('click', toggle);
    img.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    });
    const caption = el('figcaption', {}, [
      el('span', { textContent: (count > 1 ? 'Part ' + (i + 1) + ' of ' + count + ' - ' : '') + part.width + ' x ' + part.height + ' px' }),
    ]);
    if (count > 1) caption.append(downloadLink(blob, name, 'Download part ' + (i + 1)));
    $('parts').append(el('figure', {}, [caption, img]));
  });
  if (count === 1) {
    $('actions').append(downloadLink(rec.parts[0], captureFileName(rec.pageUrl, when), 'Download PNG'));
  }
  $('actions').append(pdfButton(rec, captureFileName(rec.pageUrl, when, { ext: 'pdf' })));
}

main();
