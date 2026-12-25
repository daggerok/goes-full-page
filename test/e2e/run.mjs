import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'test', '.out');
const EXT = join(OUT, 'ext');
const FIXTURES = join(ROOT, 'test', 'fixtures');
const args = process.argv.slice(2);
const headed = args.includes('--headed');
const withSites = args.includes('--sites');
const only = args.filter((a) => !a.startsWith('--'));
const dsf = (args.find((a) => a.startsWith('--scale=')) || '--scale=2').slice(8);

const SITES = [
  ['news', 'https://www.bbc.com/news'],
  ['github', 'https://github.com/nodejs/node'],
  ['wikipedia', 'https://en.wikipedia.org/wiki/History_of_the_Internet'],
  ['docs', 'https://developer.mozilla.org/en-US/docs/Web/CSS/position'],
  ['sticky-app', 'https://stackoverflow.com/questions/tagged/javascript'],
];

function buildTestExtension() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(EXT, { recursive: true });
  for (const f of readdirSync(ROOT)) {
    if (/\.(html|js|css)$/.test(f) || f === 'icons') cpSync(join(ROOT, f), join(EXT, f), { recursive: true });
  }
  for (const f of ['harness.html', 'harness.js', 'harness-sw.js']) cpSync(join(ROOT, 'test', 'e2e', f), join(EXT, f));
  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
  manifest.host_permissions = ['<all_urls>'];
  manifest.background = { service_worker: 'harness-sw.js' };
  writeFileSync(join(EXT, 'manifest.json'), JSON.stringify(manifest, null, 2));
}

function serveFixtures() {
  const types = { '.pdf': 'application/pdf', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    try {
      const body = readFileSync(join(FIXTURES, path.replace(/\.\.+/g, '')));
      res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const bandColor = (i) => [(i * 53 + 17) % 256, (i * 97 + 41) % 256, (i * 29 + 90) % 256];
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

function expectedRuns(rowColor, cssHeight, scale) {
  const runs = [];
  const rows = Math.round(cssHeight * scale);
  for (let y = 0; y < rows; y++) {
    const c = rowColor(Math.floor(y / scale));
    const top = runs[runs.length - 1];
    if (top && same(top, c)) top[3]++;
    else runs.push([...c, 1]);
  }
  return runs;
}

function compareRuns(actual, expected) {
  const n = Math.max(actual.length, expected.length);
  for (let i = 0; i < n; i++) {
    const a = actual[i];
    const e = expected[i];
    if (!a || !e || !same(a, e) || a[3] !== e[3]) {
      return `run ${i}: got ${JSON.stringify(a)} expected ${JSON.stringify(e)}`;
    }
  }
  return null;
}

const bands = (h, count = Infinity) => (y) => (y < h * count ? bandColor(Math.floor(y / h)) : [255, 255, 255]);

// a header of 60 px in the flow, then bands: each must show exactly once
const headAndBands = (r, col) => compareRuns(col, expectedRuns((y) => (y < 60 ? [255, 0, 0] : bandColor(Math.floor((y - 60) / 100))), r.cssHeight, r.scale));

// the fixed footer stays where the first frame saw it
const headBandsAndFoot = (r, col) => compareRuns(col, expectedRuns((y) => {
  if (y < 60) return [255, 0, 0];
  const overlap = Math.abs(r.scale - Math.round(r.scale)) > 0.001 ? 2 : 0;
  if (y >= r.viewHeight - 40 && y < r.viewHeight - overlap) return [0, 0, 255];
  return bandColor(Math.floor((y - 60) / 100));
}, r.cssHeight, r.scale));

// Chrome lays out in 1/64 of a device pixel, so a zoomed band can be a bit under 100 CSS px: use the measured edges
const zoomed = (r, col) => {
  const count = r.edges.length - 1;
  if (count !== 180) return `${count} bands on the page, expected 180`;
  const odd = r.edges.findIndex((e, i) => Math.abs(e - i * 100) > i / 64 + 0.01);
  if (odd >= 0) return `band edge ${odd} at ${r.edges[odd]} CSS px`;
  const px = r.edges.map((e) => Math.round(Math.round(e * r.scale * 64) / 64));
  return compareRuns(col, px.slice(1).map((edge, i) => [...bandColor(i), edge - px[i]]));
};

const FIXTURE_CASES = {
  anchor: {
    window: [1280, 900],
    check: (r, col) => compareRuns(col, expectedRuns((y) => {
      if (y < 400) return bandColor(Math.floor(y / 100));
      if (y < 460) return y >= 410 && y < 450 ? [0, 255, 0] : [255, 0, 0];
      return bandColor(Math.floor((y - 460) / 100));
    }, r.cssHeight, r.scale)),
  },
  latefix: { window: [1280, 900], check: headAndBands },
  latesticky: { window: [1280, 900], check: headAndBands },
  snap: { window: [1280, 900], check: (r, col) => compareRuns(col, expectedRuns(bands(500), r.cssHeight, r.scale)) },
  clipx: {
    window: [1280, 900],
    check: (r, col) => (r.cssWidth !== r.viewWidth ? `cssWidth ${r.cssWidth}, expected ${r.viewWidth}` :
      compareRuns(col, expectedRuns(bands(100), r.cssHeight, r.scale))),
  },
  rtl: {
    window: [1280, 900],
    points: (r) => [100, 900, 1100, 1900].map((x) => [x * r.scale, 50 * r.scale]),
    check: (r, col, px) => {
      if (r.cssWidth !== 2000) return `cssWidth ${r.cssWidth}, expected 2000`;
      const want = [[0, 0, 255], [0, 0, 255], [255, 0, 0], [255, 0, 0]];
      const bad = px.findIndex((p, i) => !p || !same(p, want[i]));
      return bad < 0 ? null : `point ${bad}: got ${JSON.stringify(px[bad])} expected ${want[bad]}`;
    },
  },
  'zoom-110': { page: 'long', zoom: 1.1, window: [1280, 900], check: zoomed },
  'zoom-90': { page: 'long', zoom: 0.9, window: [1280, 900], check: zoomed },
  'doc.pdf': { window: [1280, 900], expectError: /^(pdf|blocked)/ },
  short: { window: [1280, 900], check: (r, col) => compareRuns(col, expectedRuns(bands(100, 5), r.cssHeight, r.scale)) },
  long: { window: [1280, 900], check: (r, col) => compareRuns(col, expectedRuns(bands(100), r.cssHeight, r.scale)) },
  smooth: { window: [1280, 900], check: (r, col) => compareRuns(col, expectedRuns(bands(100), r.cssHeight, r.scale)) },
  tall: {
    window: [600, 900],
    check: (r, col) => (r.parts.length < 2 ? `expected 2+ parts, got ${r.parts.length}` :
      compareRuns(col, expectedRuns(bands(100), r.cssHeight, r.scale))),
  },
  sticky: { window: [1280, 900], check: headBandsAndFoot },
  shadow: { window: [1280, 900], check: headBandsAndFoot },
  banner: {
    window: [1280, 900],
    check: (r, col) => {
      const green = col.filter((c) => same(c, [0, 255, 0]));
      const rows = green.reduce((s, c) => s + c[3], 0);
      return green.length === 1 && rows === 180 * r.scale ? null : `banner shows in ${green.length} places, ${rows} rows`;
    },
  },
  lazy: {
    window: [1280, 900],
    check: (r, col) => {
      const gray = col.filter((c) => same(c, [128, 128, 128]));
      if (gray.length) return `${gray.length} gray (not loaded) runs`;
      const orange = col.filter((c) => same(c, [255, 160, 0])).reduce((s, c) => s + c[3], 0);
      const want = 6 * 150 * r.scale;
      return orange === want ? null : `orange rows ${orange}, expected ${want}`;
    },
  },
  wide: {
    window: [1280, 900],
    points: (r) => {
      const pts = [];
      for (let row = 0; row < 30; row++) for (let c = 0; c < 15; c++) pts.push([(c * 200 + 100) * r.scale, (row * 100 + 50) * r.scale]);
      return pts;
    },
    check: (r, col, px) => {
      if (r.cssWidth !== 3000) return `cssWidth ${r.cssWidth}, expected 3000`;
      const bad = px.findIndex((p, i) => !p || !same(p, bandColor(i)));
      return bad < 0 ? null : `cell ${bad}: got ${JSON.stringify(px[bad])} expected ${bandColor(bad)}`;
    },
  },
};

async function checkFlow(page, context, base) {
  const name = 'flow';
  try {
    const resultPage = context.waitForEvent('page', { predicate: (p) => p.url().includes('/result.html?id='), timeout: 180000 });
    const { id } = await page.evaluate((o) => window.runFlow(o), { url: base + 'long.html' });
    const rp = await resultPage;
    if (!rp.url().endsWith(id)) return { name, ok: false, problem: 'result tab has another id: ' + rp.url() };
    await rp.waitForFunction(() => { const i = document.querySelector('img.shot'); return i && i.complete && i.naturalWidth > 0; });
    const info = await rp.evaluate(() => ({
      natural: document.querySelector('img.shot').naturalWidth + 'x' + document.querySelector('img.shot').naturalHeight,
      file: document.querySelector('#actions a.button').getAttribute('download'),
      error: !document.getElementById('error').hidden,
    }));
    await rp.screenshot({ path: join(OUT, 'result-page.png') });
    const [download] = await Promise.all([rp.waitForEvent('download'), rp.click('#actions a.button')]);
    const saved = join(OUT, 'download.png');
    await download.saveAs(saved);
    const head = readFileSync(saved).subarray(0, 8).toString('hex');
    const problem = info.error ? 'result page shows an error' :
      !/^127\.0\.0\.1_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.png$/.test(info.file) ? 'file name ' + info.file :
      download.suggestedFilename() !== info.file ? 'download name ' + download.suggestedFilename() :
      head !== '89504e470d0a1a0a' ? 'download is not a PNG' : null;
    return { name, ok: !problem, problem, image: info.natural, file: info.file };
  } catch (e) {
    return { name, ok: false, problem: String(e && e.message || e) };
  }
}

async function checkPartsFlow(page, context, base) {
  const name = 'flow-parts';
  try {
    const resultPage = context.waitForEvent('page', { predicate: (p) => p.url().includes('/result.html?id='), timeout: 180000 });
    await page.evaluate((o) => window.runFlow(o), { url: base + 'tall.html' });
    const rp = await resultPage;
    await rp.waitForFunction(() => document.querySelectorAll('img.shot').length > 1 &&
      Array.from(document.querySelectorAll('img.shot')).every((i) => i.complete && i.naturalWidth > 0));
    const info = await rp.evaluate(() => ({
      figures: document.querySelectorAll('figure').length,
      names: Array.from(document.querySelectorAll('figcaption a.button'), (a) => a.getAttribute('download')),
      header: document.querySelectorAll('#actions a').length,
    }));
    await rp.screenshot({ path: join(OUT, 'result-parts.png') });
    const n = info.names.length;
    const ok = n >= 2 && info.figures === n && info.header === 0 &&
      info.names.every((name, i) => new RegExp(`_part-${i + 1}-of-${n}\\.png$`).test(name));
    return { name, ok, problem: ok ? null : JSON.stringify(info), files: info.names };
  } catch (e) {
    return { name, ok: false, problem: String(e && e.message || e) };
  }
}

function pdfPages(buf) {
  const s = buf.toString('latin1');
  const boxes = [...s.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const images = [...s.matchAll(/\/Width (\d+) \/Height (\d+) [^>]*\/Length (\d+) >>\nstream\n/g)].map((m) => {
    const start = m.index + m[0].length;
    return { w: Number(m[1]), h: Number(m[2]), raw: inflateSync(buf.subarray(start, start + Number(m[3]))) };
  });
  return { head: s.slice(0, 5), tail: s.slice(-6), boxes, images };
}

const ROW_STEP = 997;

async function checkPdfFlow(page, context, base, fixture) {
  const name = 'pdf-' + fixture;
  try {
    const resultPage = context.waitForEvent('page', { predicate: (p) => p.url().includes('/result.html?id='), timeout: 180000 });
    await page.evaluate((o) => window.runFlow(o), { url: base + fixture + '.html' });
    const rp = await resultPage;
    await rp.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll('img.shot'));
      return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0);
    });
    const shots = await rp.evaluate(async (step) => {
      const imgs = Array.from(document.querySelectorAll('img.shot'));
      const total = imgs.reduce((sum, img) => sum + img.naturalHeight, 0);
      const rows = {};
      let top = 0;
      for (const img of imgs) {
        const canvas = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        for (let g = top; g < top + img.naturalHeight; g++) {
          if (g % step !== 0 && g !== total - 1) continue;
          const rgba = ctx.getImageData(0, g - top, canvas.width, 1).data;
          const rgb = [];
          for (let i = 0; i < rgba.length; i += 4) rgb.push(rgba[i], rgba[i + 1], rgba[i + 2]);
          rows[g] = rgb;
        }
        top += img.naturalHeight;
      }
      return { width: imgs[0].naturalWidth, total, rows };
    }, ROW_STEP);
    const [download] = await Promise.all([rp.waitForEvent('download', { timeout: 300000 }), rp.evaluate(() => document.getElementById('pdf').click())]);
    const saved = join(OUT, `download-${fixture}.pdf`);
    await download.saveAs(saved);
    const pdf = pdfPages(readFileSync(saved));
    const problems = [];
    if (!/^127\.0\.0\.1_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.pdf$/.test(download.suggestedFilename())) problems.push('file name ' + download.suggestedFilename());
    if (pdf.head !== '%PDF-' || pdf.tail !== '%%EOF\n') problems.push('not a PDF');
    if (pdf.images.length !== pdf.boxes.length) problems.push(`pages ${pdf.boxes.length}, images ${pdf.images.length}`);
    else {
      pdf.boxes.forEach((b, i) => {
        if (b[0] !== 595.28 || b[1] !== 841.89) problems.push(`page ${i + 1} box ${b}, expected A4`);
      });
      const height = pdf.images.reduce((sum, im) => sum + im.h, 0);
      if (pdf.images.some((im) => im.w !== shots.width)) problems.push('image width differs from the capture');
      if (height !== shots.total) problems.push(`rows ${height}, capture ${shots.total}`);
      const perPage = pdf.images[0].h;
      if (pdf.images.slice(0, -1).some((im) => im.h !== perPage)) problems.push('pages are not full except the last');
      for (const [g, want] of Object.entries(shots.rows)) {
        const page = Math.floor(Number(g) / perPage);
        const row = Number(g) - page * perPage;
        const im = pdf.images[page];
        const got = im && im.raw.subarray(row * im.w * 3, (row + 1) * im.w * 3);
        if (!got || got.length !== want.length || got.some((v, k) => v !== want[k])) {
          problems.push(`row ${g} differs from the capture`);
          break;
        }
      }
    }
    return { name, ok: !problems.length, problem: problems.join('; ') || null, pages: pdf.boxes.length };
  } catch (e) {
    return { name, ok: false, problem: String(e && e.message || e) };
  }
}

async function checkProdBuild() {
  const name = 'prod-build';
  const dir = join(OUT, 'prod');
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(EXT)) {
    if (!f.startsWith('harness')) cpSync(join(EXT, f), join(dir, f), { recursive: true });
  }
  cpSync(join(ROOT, 'manifest.json'), join(dir, 'manifest.json'));
  const context = await chromium.launchPersistentContext(join(OUT, 'profile-prod'), {
    channel: 'chromium',
    headless: !headed,
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  });
  try {
    const page = await context.newPage();
    await page.goto('chrome://extensions');
    const info = await page.evaluate(async () => {
      const all = await chrome.developerPrivate.getExtensionsInfo();
      const me = all.find((e) => e.name === 'daggerok goes full page');
      return me && { id: me.id, version: me.version, manifestErrors: me.manifestErrors, runtimeErrors: me.runtimeErrors, installWarnings: me.installWarnings, permissions: me.permissions };
    });
    if (!info) return { name, ok: false, problem: 'extension not loaded' };
    const consoleErrors = [];
    for (const path of ['popup.html', 'result.html', 'result.html?id=missing']) {
      const p = await context.newPage();
      p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(path + ': ' + m.text()); });
      p.on('pageerror', (e) => consoleErrors.push(path + ': ' + e.message));
      await p.goto(`chrome-extension://${info.id}/${path}`);
      await p.waitForTimeout(800);
      await p.close();
    }
    const problems = [];
    if (info.manifestErrors.length) problems.push('manifest errors ' + JSON.stringify(info.manifestErrors));
    if (info.runtimeErrors.length) problems.push('runtime errors ' + JSON.stringify(info.runtimeErrors));
    if (info.installWarnings.length) problems.push('install warnings ' + JSON.stringify(info.installWarnings));
    // expected: Chrome refuses a popup page that captures itself
    const unexpected = consoleErrors.filter((m) => !m.startsWith('popup.html: CaptureError'));
    if (unexpected.length) problems.push('console ' + JSON.stringify(unexpected));
    return { name, ok: !problems.length, problem: problems.join('; ') || null, version: info.version, console: consoleErrors.length };
  } finally {
    await context.close();
  }
}

async function main() {
  buildTestExtension();
  const server = await serveFixtures();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const context = await chromium.launchPersistentContext(join(OUT, 'profile'), {
    channel: 'chromium',
    headless: !headed,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, `--force-device-scale-factor=${dsf}`],
  });
  const results = [];
  try {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker');
    const extId = new URL(worker.url()).host;
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extId}/harness.html`);
    await page.waitForFunction(() => typeof window.runCapture === 'function');
    mkdirSync(join(OUT, 'thumbs'), { recursive: true });

    const cases = Object.entries(FIXTURE_CASES).filter(([name]) => !only.length || only.includes(name));
    const jobs = cases.map(([name, c]) => ({ name, url: base + (name.includes('.') ? name : (c.page || name) + '.html'), c }));
    if (withSites) for (const [name, url] of SITES) jobs.push({ name, url, c: { window: [1280, 900], site: true } });

    for (const { name, url, c } of jobs) {
      const [width, height] = c.window;
      const r = await page.evaluate((o) => window.runCapture(o), { url, width, height, startY: c.site ? 0 : 300, settleMs: c.site ? 4000 : 300, zoom: c.zoom });
      if (c.expectError) {
        const problem = c.expectError.test(r.error || '') ? null : `error ${r.error}, expected ${c.expectError}`;
        results.push({ name, ok: !problem, problem, error: r.error });
        console.log(JSON.stringify(results[results.length - 1]));
        continue;
      }
      let problem = r.error;
      if (!problem && !r.restored) problem = `page not restored: before ${JSON.stringify(r.before)} after ${JSON.stringify(r.after)} leftovers ${JSON.stringify(r.leftovers)}`;
      if (!problem && !c.site && r.pageChangedStyles) problem = 'inline styles differ after the capture';
      if (!problem && (r.width !== Math.round(r.cssWidth * r.scale) || r.height !== Math.round(r.cssHeight * r.scale))) problem = `size ${r.width}x${r.height}`;
      if (!problem && c.check) {
        const col = await page.evaluate((x) => window.column(x), Math.round(50 * r.scale));
        const px = c.points ? await page.evaluate((p) => window.pixels(p), c.points(r)) : null;
        problem = c.check(r, col, px);
      }
      if (!r.error) {
        const thumbs = await page.evaluate(() => window.thumbs(480));
        thumbs.forEach((b64, i) => writeFileSync(join(OUT, 'thumbs', `${name}-${i + 1}.png`), Buffer.from(b64, 'base64')));
      }
      const line = { name, ok: !problem, problem, ms: r.ms, scale: r.scale, css: `${r.cssWidth}x${r.cssHeight}`, px: `${r.width}x${r.height}`, parts: r.parts && r.parts.length, view: `${r.viewWidth}x${r.viewHeight}` };
      results.push(line);
      console.log(JSON.stringify(line));
    }
    // the -early ones cancel while the page is still being scrolled for preparation
    for (const mode of ['abort', 'esc', 'close', 'esc-early', 'close-early']) {
      const r = await page.evaluate((o) => window.runCancel(o), { url: base + (mode.endsWith('-early') ? 'tall.html' : 'sticky.html'), mode });
      const expectErr = mode.startsWith('close') ? 'closed' : 'cancelled';
      const problem = !r.restored || r.pageChangedStyles ? `not restored: ${JSON.stringify(r)}` : r.error !== expectErr ? `error ${r.error}, expected ${expectErr}` : null;
      results.push({ name: 'cancel-' + mode, ok: !problem, problem });
      console.log(JSON.stringify(results[results.length - 1]));
    }
    results.push(await checkFlow(page, context, base));
    console.log(JSON.stringify(results[results.length - 1]));
    results.push(await checkPartsFlow(page, context, base));
    console.log(JSON.stringify(results[results.length - 1]));
    for (const fixture of ['short', 'long', 'tall']) {
      if (only.length && !only.includes(fixture)) continue;
      results.push(await checkPdfFlow(page, context, base, fixture));
      console.log(JSON.stringify(results[results.length - 1]));
    }
  } finally {
    await context.close();
  }
  results.push(await checkProdBuild());
  console.log(JSON.stringify(results[results.length - 1]));
  server.close();
  writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok);
  console.log(failed.length ? `FAILED ${failed.length} of ${results.length}` : `PASSED ${results.length}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
