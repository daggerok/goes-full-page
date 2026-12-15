const text = new TextEncoder();
const STRIP_ROWS = 256;
const num = (n) => String(Math.round(n * 100) / 100);

export async function decodePng(blob) {
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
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

// one page per part, sized in points as CSS pixels (pixels / scale), no margins
export async function buildPdf(parts, scale, decode = decodePng) {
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
  const kids = parts.map((_, i) => 3 + 3 * i + ' 0 R').join(' ');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [' + kids + '] /Count ' + parts.length + ' >>');

  for (let i = 0; i < parts.length; i++) {
    const page = 3 + 3 * i;
    const img = await decode(parts[i]);
    const w = num(img.width / scale);
    const h = num(img.height / scale);
    const data = await deflate(img.strips);
    const length = data.reduce((sum, c) => sum + c.length, 0);
    const content = 'q ' + w + ' 0 0 ' + h + ' 0 0 cm /Im0 Do Q';
    object(page, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h + '] ' +
      '/Resources << /XObject << /Im0 ' + (page + 2) + ' 0 R >> >> /Contents ' + (page + 1) + ' 0 R >>');
    object(page + 1, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
    offsets[page + 2] = size;
    emit((page + 2) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + img.width + ' /Height ' + img.height +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ' + length + ' >>\nstream\n');
    for (const c of data) emit(c);
    emit('\nendstream\nendobj\n');
  }

  const count = 3 + 3 * parts.length;
  const xref = size;
  let table = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
  for (let n = 1; n < count; n++) table += String(offsets[n]).padStart(10, '0') + ' 00000 n \n';
  emit(table + 'trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(chunks, { type: 'application/pdf' });
}
