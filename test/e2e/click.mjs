// Real toolbar click in branded Google Chrome on the release build (no test permissions, no harness).
// Usage: node test/e2e/click.mjs [--ext=dist/goes-full-page] [--runs=1] [--fixture=long.html]
// Branded Chrome 137+ ignores --load-extension, so the build is loaded with CDP Extensions.loadUnpacked
// (needs --enable-unsafe-extension-debugging) and clicked with Extensions.triggerAction on the tab target,
// which grants activeTab like a person's click. Needs a display: on Linux run it under xvfb-run
import { readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'test', '.out');
const FIXTURES = join(ROOT, 'test', 'fixtures');
const arg = (name, def) => {
  const a = process.argv.slice(2).find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : def;
};
const EXT = resolve(arg('ext', join(ROOT, 'dist', 'goes-full-page')));
const RUNS = Number(arg('runs', '1'));
const FIXTURE = arg('fixture', 'long.html');
const START_Y = 300;
const NAME_RE = /^127\.0\.0\.1_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.png$/;

function serveFixtures() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = createServer((q, r) => {
    try {
      const body = readFileSync(join(FIXTURES, new URL(q.url, 'http://x').pathname));
      r.writeHead(200, { 'content-type': types[extname(q.url)] || 'text/plain' });
      r.end(body);
    } catch {
      r.writeHead(404);
      r.end();
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

async function targetsList(cdp) {
  const { targetInfos } = await cdp.send('Target.getTargets');
  return targetInfos.map((t) => t.type + ' ' + t.url.replace(/^chrome-extension:\/\/[a-z]+/, 'ext').slice(0, 80));
}

async function oneRun(n, base) {
  const profile = join(OUT, `chrome-click-${n}`);
  rmSync(profile, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: false,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging', '--no-first-run'],
    viewport: null,
  });
  const out = { run: n };
  try {
    // the Extensions domain lives on the browser target, not on a page target
    const browser = ctx.browser();
    if (!browser || !browser.newBrowserCDPSession) throw new Error('no browser CDP session from this Playwright context');
    const cdp = await browser.newBrowserCDPSession();
    out.chrome = (await cdp.send('Browser.getVersion')).product;
    let id;
    try {
      ({ id } = await cdp.send('Extensions.loadUnpacked', { path: EXT }));
    } catch (e) {
      const { arguments: cmd } = await cdp.send('Browser.getBrowserCommandLine').catch(() => ({ arguments: ['(not available)'] }));
      throw new Error(e.message + '; command line: ' + cmd.join(' '));
    }
    const page = await ctx.newPage();
    await page.goto(base + FIXTURE);
    await page.waitForTimeout(800);
    await page.evaluate((y) => window.scrollTo(0, y), START_Y);
    const before = await page.evaluate(() => ({
      dpr: window.devicePixelRatio,
      height: document.documentElement.scrollHeight,
      clientWidth: document.documentElement.clientWidth,
      innerWidth: window.innerWidth,
    }));
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    const tab = targetInfos.find((t) => t.url.startsWith(base));
    if (!tab) throw new Error('no tab target for the fixture page');
    await cdp.send('Extensions.triggerAction', { id, targetId: tab.targetId });
    // the result tab is found by polling CDP targets, not by Playwright's page event
    const deadline = Date.now() + 120000;
    let resultUrl = null;
    while (!resultUrl && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      const { targetInfos: all } = await cdp.send('Target.getTargets');
      resultUrl = all.find((t) => t.url.includes('/result.html?id='))?.url || null;
    }
    if (!resultUrl) throw new Error('no result tab in 120 s; targets: ' + (await targetsList(cdp)).join(' | '));
    let rp = ctx.pages().find((p) => p.url() === resultUrl);
    for (let i = 0; !rp && i < 20; i++) {
      await new Promise((r) => setTimeout(r, 250));
      rp = ctx.pages().find((p) => p.url() === resultUrl);
    }
    if (!rp) throw new Error('result tab exists in CDP but Playwright has no page for it: ' + resultUrl);
    await rp.waitForFunction(() => {
      const i = document.querySelector('img.shot');
      return i && i.complete && i.naturalWidth > 0;
    }, null, { timeout: 30000 });
    const res = await rp.evaluate(() => {
      const i = document.querySelector('img.shot');
      const a = document.querySelector('#actions a.button, figcaption a.button');
      return { width: i.naturalWidth, height: i.naturalHeight, file: a && a.getAttribute('download') };
    });
    const afterY = await page.evaluate(() => window.scrollY);
    Object.assign(out, { image: `${res.width}x${res.height}`, file: res.file, scrollY: afterY, dpr: before.dpr });
    const problems = [];
    if (res.height !== Math.round(before.height * before.dpr)) problems.push(`height ${res.height}, expected ${before.height} x ${before.dpr}`);
    const wMin = Math.round(before.clientWidth * before.dpr);
    const wMax = Math.round(before.innerWidth * before.dpr);
    if (res.width < wMin || res.width > wMax) problems.push(`width ${res.width}, expected ${wMin}..${wMax}`);
    if (!NAME_RE.test(res.file || '')) problems.push(`file name ${res.file}`);
    if (afterY !== START_Y) problems.push(`scroll ${afterY}, expected ${START_Y}`);
    out.ok = problems.length === 0;
    if (problems.length) out.problem = problems.join('; ');
  } catch (e) {
    out.ok = false;
    out.problem = e.message;
  } finally {
    await ctx.close();
    rmSync(profile, { recursive: true, force: true });
  }
  return out;
}

async function main() {
  const server = await serveFixtures();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const results = [];
  for (let n = 1; n <= RUNS; n++) {
    const r = await oneRun(n, base);
    results.push(r);
    console.log(JSON.stringify(r));
  }
  server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `FAILED ${failed} of ${results.length}` : `PASSED ${results.length}`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
