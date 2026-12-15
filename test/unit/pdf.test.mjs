import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { buildPdf } from '../../pdf.js';

const sizes = [[40, 30], [40, 25], [20, 10]];
const rgbOf = (i, w, h) => Uint8Array.from({ length: w * h * 3 }, (_, k) => (k * 7 + i * 31) % 256);

const fakeDecode = async (part) => {
  const [w, h] = sizes[part];
  const rgb = rgbOf(part, w, h);
  async function* strips() {
    const rowBytes = w * 3;
    for (let y = 0; y < h; y += 8) yield rgb.subarray(y * rowBytes, Math.min(h, y + 8) * rowBytes);
  }
  return { width: w, height: h, strips: strips() };
};

async function pdfOf(count, scale) {
  const blob = await buildPdf(Array.from({ length: count }, (_, i) => i), scale, fakeDecode);
  assert.equal(blob.type, 'application/pdf');
  return Buffer.from(await blob.arrayBuffer());
}

for (const [count, scale] of [[1, 2], [3, 1.5]]) {
  test(`pdf with ${count} part(s) at scale ${scale} parses`, async () => {
    const buf = await pdfOf(count, scale);
    const s = buf.toString('latin1');
    assert.ok(s.startsWith('%PDF-1.4\n'));
    assert.ok(s.endsWith('%%EOF\n'));

    const xrefAt = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(s)[1]);
    assert.equal(s.slice(xrefAt, xrefAt + 5), 'xref\n');
    const total = 3 + 3 * count;
    assert.ok(s.slice(xrefAt).startsWith(`xref\n0 ${total}\n`));
    const entries = s.slice(xrefAt).split('\n').slice(2, 2 + total);
    entries.slice(1).forEach((line, k) => {
      const offset = Number(line.slice(0, 10));
      assert.ok(s.startsWith(`${k + 1} 0 obj\n`, offset), `object ${k + 1} at ${offset}`);
    });

    assert.equal(s.match(/\/Type \/Page /g).length, count);
    assert.match(s, new RegExp(`/Count ${count} `));
    const boxes = [...s.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
    assert.deepEqual(boxes, sizes.slice(0, count).map(([w, h]) => [Math.round((w / scale) * 100) / 100, Math.round((h / scale) * 100) / 100]));

    const images = [...s.matchAll(/\/Width (\d+) \/Height (\d+) [^>]*\/Length (\d+) >>\nstream\n/g)];
    assert.equal(images.length, count);
    images.forEach((m, i) => {
      const start = m.index + m[0].length;
      const raw = inflateSync(buf.subarray(start, start + Number(m[3])));
      assert.deepEqual(new Uint8Array(raw), rgbOf(i, Number(m[1]), Number(m[2])));
    });
  });
}
