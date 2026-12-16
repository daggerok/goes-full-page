import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { A4, buildPdf, layoutPages, pngSize } from '../../pdf.js';

const sizes = [[40, 30], [40, 25], [40, 10]];
const rgbOf = (i, w, h) => Uint8Array.from({ length: w * h * 3 }, (_, k) => (k * 7 + i * 31) % 256);

const io = {
  size: async (part) => sizes[part],
  render: () => {
    let n = 0;
    return async (page) => {
    const index = n++;
    const rgb = rgbOf(index, page.width, page.height);
    async function* strips() {
      const rowBytes = page.width * 3;
      for (let y = 0; y < page.height; y += 8) yield rgb.subarray(y * rowBytes, Math.min(page.height, y + 8) * rowBytes);
    }
    return { width: page.width, height: page.height, strips: strips() };
    };
  },
};
let pages = [];

test('a4 layout fits the width and cuts the capture across parts', () => {
  pages = layoutPages(sizes, 2);
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[0].slices, [
    { part: 0, srcY: 0, dstY: 0, h: 30 },
    { part: 1, srcY: 0, dstY: 30, h: 25 },
    { part: 2, srcY: 0, dstY: 55, h: 2 },
  ]);
  assert.deepEqual(pages[1].slices, [{ part: 2, srcY: 2, dstY: 0, h: 8 }]);
  for (const p of pages) {
    assert.deepEqual([p.w, p.h], [A4.w, A4.h]);
    assert.ok(Math.abs(p.drawW - (A4.w - 36)) < 1e-9);
    assert.ok(p.y >= 18 - 1e-9 && p.y + p.drawH <= A4.h - 18 + 1e-9);
  }
  assert.ok(Math.abs(pages[0].y + pages[0].drawH - (A4.h - 18)) < 1e-9, 'content starts at the top margin');
});

test('image layout is one page per part, sized as css pixels', () => {
  const p = layoutPages(sizes, 2, { format: 'image' });
  assert.deepEqual(p.map((x) => [x.w, x.h]), [[20, 15], [20, 12.5], [20, 5]]);
  assert.deepEqual(p.map((x) => x.slices), [0, 1, 2].map((i) => [{ part: i, srcY: 0, dstY: 0, h: sizes[i][1] }]));
});

test('png size comes from the header', async () => {
  const head = new Uint8Array(24);
  new DataView(head.buffer).setUint32(16, 1280);
  new DataView(head.buffer).setUint32(20, 7777);
  assert.deepEqual(await pngSize(new Blob([head])), [1280, 7777]);
});

for (const format of ['a4', 'image']) {
  test(`${format} pdf parses and carries every pixel`, async () => {
    pages = layoutPages(sizes, 2, { format });
    const blob = await buildPdf([0, 1, 2], 2, { format }, io);
    assert.equal(blob.type, 'application/pdf');
    const buf = Buffer.from(await blob.arrayBuffer());
    const s = buf.toString('latin1');
    assert.ok(s.startsWith('%PDF-1.4\n'));
    assert.ok(s.endsWith('%%EOF\n'));

    const count = pages.length;
    const xrefAt = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(s)[1]);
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
    assert.deepEqual(boxes, pages.map((p) => [Math.round(p.w * 100) / 100, Math.round(p.h * 100) / 100]));

    const images = [...s.matchAll(/\/Width (\d+) \/Height (\d+) [^>]*\/Length (\d+) >>\nstream\n/g)];
    assert.equal(images.length, count);
    images.forEach((m, i) => {
      const start = m.index + m[0].length;
      const raw = inflateSync(buf.subarray(start, start + Number(m[3])));
      assert.deepEqual(new Uint8Array(raw), rgbOf(i, Number(m[1]), Number(m[2])));
    });
  });
}
