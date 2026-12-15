# Notes

## Upstream inventory (step 4)

Upstream: https://github.com/mrcoles/full-page-screen-capture-chrome-extension at `d1b6bbb`
(2026-08-11, branch `master`, MIT). The task brief said "last pushed Jan 2023": the GitHub API shows
`pushed_at 2026-08-12`, the newest commit only changes the loader

| File | What it does | Manifest V2 APIs used | Decision |
|------|--------------|-----------------------|----------|
| manifest.json | MV2 manifest, browser action popup, Alt+Shift+P command, permissions activeTab, storage, unlimitedStorage | `browser_action`, `_execute_browser_action` | rewrite (MV3) |
| popup.html | popup with progress bar, split warning, invalid URL and error messages; inline `<style>` | none | rewrite (own text, external CSS) |
| popup.js | finds the active tab, builds a file name, calls `CaptureAPI.captureToFiles`, opens result tabs (incognito -> new window) | `chrome.tabs.query`, `chrome.tabs.create`, `chrome.windows.create` | rewrite |
| api.js | injects page.js, receives scroll messages, `captureVisibleTab` per step, stitches on canvases (splits by max size), base64 -> Blob, writes files to the sandboxed file system and opens `filesystem:` URLs | `chrome.tabs.executeScript`, `chrome.tabs.captureVisibleTab`, `chrome.runtime.onMessage`, `chrome.i18n.getMessage('@@extension_id')`, `webkitRequestFileSystem`, `filesystem:` URLs | rewrite (split into capture logic in the popup and a result page; IndexedDB instead of the file system API) |
| page.js | content script: measures the page, plans scroll positions, hides scrollbars, scrolls and asks the popup to capture each step, restores scroll | `chrome.runtime.onMessage`, `chrome.runtime.sendMessage` | rewrite (fixed and sticky handling, columns, Esc cancel, finally restore) |
| README.md | upstream readme with Web Store links and blog link | - | rewrite (own text, Credits line) |
| CHANGES.md | upstream store description and change log | - | delete (replaced by CHANGELOG.md) |
| LICENSE | MIT, Peter Coles 2012-2013 | - | keep, add a line for the owner's changes |
| archiver.sh | `git archive` into a zip with the upstream name | - | delete (replaced by scripts/build.sh) |
| icon*.png, icon*-999.png | upstream icons | - | delete (own icons in assets/ and icons/) |
| loader.gif | progress bar animation | - | delete |
| promo-440-280.png | store promo image | - | delete |
| psds/*.psd | icon and promo sources | - | delete |
| screenshots/*.png | store screenshots | - | delete |

## Canvas limits (step 7.6)

Filled in after the measurement on this machine
