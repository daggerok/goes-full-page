import { MAX_CANVAS_AREA } from './stitch.js';

const text = new TextEncoder();
const STRIP_ROWS = 256;
const num = (n) => String(Math.round(n * 100) / 100);

export const A4 = { w: 595.28, h: 841.89 };

export async function pngSize(blob) {
  const head = new DataView(await blob.slice(0, 24).arrayBuffer());
  return [head.getUint32(16), head.getUint32(20)];
}

// where each page takes its pixels from; 'a4' fits the capture to the page width, 'image' is one page per part
export function layoutPages(sizes, scale, { format = 'a4', margin = 18 } = {}) {
  if (format === 'image') {
    return sizes.map(([w, h], i) => ({
      w: w / scale, h: h / scale, x: 0, y: 0, drawW: w / scale, drawH: h / scale,
      width: w, height: h, slices: [{ part: i, srcY: 0, dstY: 0, h }],
    }));
  }
  const width = sizes[0][0];
  const k = (A4.w - 2 * margin) / width;
  const perPage = Math.min(Math.floor((A4.h - 2 * margin) / k), Math.floor(MAX_CANVAS_AREA / width));
  const total = sizes.reduce((sum, s) => sum + s[1], 0);
  const pages = [];
  for (let from = 0; from < total; from += perPage) {
    const to = Math.min(total, from + perPage);
    const slices = [];
    let top = 0;
    sizes.forEach(([, h], part) => {
      const s = Math.max(from, top);
      const e = Math.min(to, top + h);
      if (e > s) slices.push({ part, srcY: s - top, dstY: s - from, h: e - s });
      top += h;
    });
    pages.push({
      w: A4.w, h: A4.h, x: margin, y: A4.h - margin - (to - from) * k, drawW: width * k, drawH: (to - from) * k,
      width, height: to - from, slices,
    });
  }
  return pages;
}

export function pageRenderer(parts) {
  let open = null;
  const bitmap = async (part) => {
    if (open && open.part === part) return open.bitmap;
    if (open) open.bitmap.close();
    open = { part, bitmap: await createImageBitmap(parts[part]) };
    return open.bitmap;
  };
  const render = async (page) => {
    const { width, height } = page;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    for (const s of page.slices) {
      const b = await bitmap(s.part);
      ctx.drawImage(b, 0, s.srcY, b.width, s.h, 0, s.dstY, width, s.h);
    }
    async function* strips() {
      for (let y = 0; y < height; y += STRIP_ROWS) {
        const rgba = ctx.getImageData(0, y, width, Math.min(STRIP_ROWS, height - y)).data;
        const rgb = new Uint8Array((rgba.length / 4) * 3);
        for (let i = 0, o = 0; i < rgba.length; i += 4, o += 3) {
          rgb[o] = rgba[i];
          rgb[o + 1] = rgba[i + 1];
          rgb[o + 2] = rgba[i + 2];
        }
        yield rgb;
        await new Promise((resolve) => setTimeout(resolve));
      }
    }
    return { width, height, strips: strips() };
  };
  render.done = () => open && open.bitmap.close();
  return render;
}

async function deflate(strips) {
  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const out = [];
  const reading = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      out.push(value);
    }
  })();
  try {
    for await (const strip of strips) await writer.write(strip);
    await writer.close();
  } catch (e) {
    await writer.abort(e).catch(() => {});
    throw e;
  }
  await reading;
  return out;
}

export async function buildPdf(parts, scale, options = {}, io = {}) {
  const measure = io.size || pngSize;
  const render = io.render ? io.render(parts) : pageRenderer(parts);
  const pages = layoutPages(await Promise.all(parts.map(measure)), scale, options);
  const chunks = [];
  const offsets = [];
  let size = 0;
  const emit = (chunk) => {
    const bytes = typeof chunk === 'string' ? text.encode(chunk) : chunk;
    chunks.push(bytes);
    size += bytes.length;
  };
  const object = (n, body) => {
    offsets[n] = size;
    emit(n + ' 0 obj\n' + body + '\nendobj\n');
  };

  emit('%PDF-1.4\n');
  emit(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const kids = pages.map((_, i) => 3 + 3 * i + ' 0 R').join(' ');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>');

  for (let i = 0; i < pages.length; i++) {
    const page = 3 + 3 * i;
    const p = pages[i];
    const img = await render(p);
    const data = await deflate(img.strips);
    const length = data.reduce((sum, c) => sum + c.length, 0);
    const content = 'q ' + num(p.drawW) + ' 0 0 ' + num(p.drawH) + ' ' + num(p.x) + ' ' + num(p.y) + ' cm /Im0 Do Q';
    object(page, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + num(p.w) + ' ' + num(p.h) + '] ' +
      '/Resources << /XObject << /Im0 ' + (page + 2) + ' 0 R >> >> /Contents ' + (page + 1) + ' 0 R >>');
    object(page + 1, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
    offsets[page + 2] = size;
    emit((page + 2) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + img.width + ' /Height ' + img.height +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ' + length + ' >>\nstream\n');
    for (const c of data) emit(c);
    emit('\nendstream\nendobj\n');
  }

  if (render.done) render.done();
  const count = 3 + 3 * pages.length;
  const xref = size;
  let table = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
  for (let n = 1; n < count; n++) table += String(offsets[n]).padStart(10, '0') + ' 00000 n \n';
  emit(table + 'trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(chunks, { type: 'application/pdf' });
}
