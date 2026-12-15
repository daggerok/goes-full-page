# Test checklist

How it runs: `node test/e2e/run.mjs [--sites] [--scale=2]` builds a test copy of the extension in `test/.out/ext`
(the release files plus `<all_urls>` and a harness page, which only the test copy has), loads it into Playwright's
Chromium, opens each page in its own window, runs the real capture engine and checks the stitched image. A
second launch loads the release manifest unchanged and reads its errors and warnings from chrome://extensions

What each column means:

- Full height: image size equals the page size times the scale
- No repeat: the fixed or sticky header shows exactly once
- No seams: every row of a sampled column has the expected color (fixtures, pixel exact), or no visible seam (sites,
  looked at in `test/.out/thumbs`)
- Sharp: captured at device scale 2, image is twice the CSS size
- Restored: same scroll position after the capture and no capture style left behind; on fixtures every inline
  style is back exactly
- Download: the `flow` checks run the popup's own code (capture, IndexedDB, result tab) and click Download

## Run of 2026-12-14 (Chromium 153.0.8010.12 from Playwright 1.63.0, macOS, scale 2)

| Case | Full height | No repeat | No seams | Sharp | Restored | Download | Result |
|------|-------------|-----------|----------|-------|----------|----------|--------|
| short (1 screen) | 1280x720 -> 2560x1440 | - | pixel exact | yes | yes | flow | pass |
| long (25 screens) | 1280x18000 -> 2560x36000 | - | pixel exact | yes | yes | flow: 2560x36000 PNG saved as `127.0.0.1_<date>.png` | pass |
| sticky header + fixed footer | 1280x12060 | header 60 px once, footer 40 px once | pixel exact | yes | yes | flow | pass |
| fixed banner with visible children and transitions | 1280x6000 | banner once (8 times before the fix of this step) | pixel exact | yes | yes | flow | pass |
| lazy content (IntersectionObserver, `loading=lazy` images) | 1280x6900 | - | no unloaded block, all 6 images | yes | yes | flow | pass |
| wider than the viewport (3000 px) | 3000x3000 -> 6000x6000, 3 columns | - | all 450 cells exact | yes | yes | flow | pass |
| taller than one canvas | 1280x40000 -> 2560x80000, 2 parts | - | pixel exact across the part border | yes | yes | flow-parts: two links `_part-1-of-2.png`, `_part-2-of-2.png` | pass |
| smooth-scrolling CSS | 1280x12000 | - | pixel exact | yes | yes | flow | pass |
| PDF in Chrome's viewer | - | - | - | - | - | - | pass: refused with the PDF message |
| Stop button mid-capture | - | - | - | - | yes, exact | - | pass |
| Esc in the page mid-capture | - | - | - | - | yes, exact | - | pass |
| popup closed mid-capture | - | - | - | - | yes, exact | - | pass |
| release manifest | 0 manifest errors, 0 install warnings, 0 runtime errors, 0 console errors on popup.html and result.html | | | | | | pass |

Also run at `--scale=1.5` (long, sticky, wide, lazy, short: pass; tiles overlap 2 CSS px, see NOTES.md) and
`--scale=1` (long, sticky, wide: pass)

## Real sites, same run

| Site | Kind | Size | No repeat | Seams | Restored | Result |
|------|------|------|-----------|-------|----------|--------|
| https://www.bbc.com/news | news | 1280x6239 | top bar once | none seen | yes | pass |
| https://github.com/nodejs/node | GitHub | 1280x11442 | header once | none seen | yes | pass |
| https://en.wikipedia.org/wiki/History_of_the_Internet | long article | 1280x53032 -> 2 parts | header once, sticky contents at its place | none seen | yes | pass |
| https://developer.mozilla.org/en-US/docs/Web/CSS/position | docs | 1280x19813 | header once, sticky sidebar at its place | none seen | yes | pass |
| https://stackoverflow.com/questions/tagged/javascript | web app, fixed top bar | 1280x2924 | top bar once, cookie banner once | none seen | yes | pass |

The download step does not depend on the page, so the sites use the same `flow` check as the fixtures

## Real toolbar click in Google Chrome 159 (macOS)

`test/e2e/click.mjs` loads the release build into a fresh profile of branded Chrome with CDP `Extensions.loadUnpacked`
and presses the toolbar button with `Extensions.triggerAction` on the tab target (the activeTab path of a real click).
It finds the result tab by polling CDP targets and checks the image size, the file name and the restored scroll

- 2026-12-14: 33 runs on `long.html`, 30 gave the result tab (2400x36000, right name, scroll back at 300). The 3 misses
  were all in the first series, which waited for Playwright's `page` event; the 27 runs after it that polled CDP
  targets all passed (13, 4 and 10 in a row)

## In GitHub Actions

`.github/workflows/test.yml` runs on every pull request and by hand (workflow_dispatch): the fixtures at scale 2, 1.5
and 1, the real sites, and the toolbar click 10 times in Google Chrome on Linux (under xvfb) on the unzipped release
zip

Since PR 1 the `tall` fixture is `round(700 / devicePixelRatio)` bands of 100 CSS px, about 70000 device px at every
scale, so it is split into exactly 2 parts at scale 2, 1.5 and 1 (40000 CSS px gave one part below scale 2, which is
right for the engine, the 65535 side limit was not reached)

## Owner's failing URL

Asked in step 1, not answered yet: it is added here once the owner names it

## Needs a person

- The real click on the toolbar button (it grants `activeTab`; automation cannot press it). The owner checks it at
  STOP A on Chrome 159
