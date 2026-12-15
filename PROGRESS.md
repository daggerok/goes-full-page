# Progress

| Step | Date | Result | Open issues |
|------|------|--------|-------------|
| 1 | 2026-12-14 | git 2.56.1, gh 2.107.0 (daggerok active), zip 3.0, bash 3.2.57 at /bin/bash, Chrome 159.0.8154.59, Node 26.15.0, Bun 1.4.2 | question to the owner: on which URL did the old extension fail and what happened |
| 2 | 2026-12-14 | `gh api .../license` -> MIT; LICENSE read: MIT, Copyright (c) 2012,2013 Peter Coles | - |
| 3 | 2026-12-14 | https://github.com/daggerok/goes-full-page public, upstream history kept, `master` renamed to `main`, remote `upstream` kept | clone lives in the agentic workspace, not `~/code` (workspace rule) |
| 4 | 2026-12-14 | NOTES.md lists all 24 upstream files with a decision | - |
| 5 | 2026-12-14 | own icons (assets/icon.svg -> icons/icon16, 32, 48, 128.png), upstream icons, promo, psds, screenshots, CHANGES.md, archiver.sh, .gitattributes, store-linked issue template deleted; LICENSE second line; README Credits; CHANGELOG.md; version 1.0.0. Branding grep: only LICENSE and README Credits | api.js still has the Web Store URL check (functional, rewritten in step 6) |
| 6 | 2026-12-14 | MV3 manifest (activeTab, scripting, storage; no host permissions, no tabs; minimum Chrome 140), scripting.executeScript, port messaging, IndexedDB instead of the file system API, no service worker. Release manifest loaded in Chromium 153: 0 manifest errors, 0 install warnings, 0 runtime errors, 0 console errors on popup.html and result.html (test/e2e prod-build) | Chrome 159 itself checked in step 10 |
| 7 | 2026-12-14 | capture engine (capture.js, content.js, stitch.js): rate limit with retries, settle 2 frames + 150 ms, scale from the image, fixed and sticky handling, scrollbars hidden, restore on finish, Esc, Stop and popup close, parts by measured canvas limits (NOTES.md), columns for wide pages, restricted and PDF pages. e2e at scale 2, 1.5 and 1 pass | - |
| 8 | 2026-12-14 | result.html: preview, Download PNG via `<a download>`, name `<host>_<YYYY-MM-DD_HH-mm-ss>.png`, parts `_part-N-of-M`, error states; e2e flow saves a real PNG with that name | - |
| 9 | 2026-12-14 | test/fixtures (short, long, sticky + fixed, banner, lazy, wide, tall, smooth, PDF) and test/e2e/run.mjs: 20 of 20 pass incl. 5 real sites, scale 1.5 and 1 also pass; found and fixed: a fixed cookie banner with visible children repeated in every tile (now hidden with visibility, opacity, no transitions). Results in test/CHECKLIST.md | owner's failing URL not answered yet; the real toolbar click is checked in step 10 |
