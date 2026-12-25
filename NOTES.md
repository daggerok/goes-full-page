# Notes

## Canvas limits (step 7.6)

Measured 2026-12-14 on Chrome 159.0.8154.59 (macOS, headless) with `test/tools/canvas-limits.html`: an
OffscreenCanvas is drawn into at its last pixel and read back, binary search over the size

- largest side: 65535 px (a 1 x 65535 canvas works, 1 x 65536 does not)
- largest area: 268435456 px = 2^28 (8192 x 32768 works; 4096 wide is capped by the side first)

`stitch.js` keeps both as `MAX_CANVAS_SIDE` and `MAX_CANVAS_AREA`. Before stitching, `capture.js` probes the
biggest planned part on the running browser and halves the area (up to 6 times) until it works, so a smaller
limit elsewhere still gives a result in more parts

## MV2 -> MV3 mapping (step 6)

| Manifest V2 design | This version |
|-----------------|--------------|
| `browser_action`, `_execute_browser_action` | `action`, `_execute_action` (own shortcut Alt+Shift+G) |
| `chrome.tabs.executeScript(page.js)` | `chrome.scripting.executeScript({target: {tabId}, files: ['content.js']})` |
| `chrome.runtime.sendMessage` per tile from the page | a port (`chrome.tabs.connect`) driven by the popup: prepare, scrollTo, finish; the page restores itself when the port closes |
| canvas in the popup DOM, `toDataURL`, base64 -> Blob | `OffscreenCanvas` per part, `convertToBlob`, finished rows are encoded and freed during the capture |
| `webkitRequestFileSystem`, `filesystem:` URLs, `chrome.i18n.getMessage('@@extension_id')` | Blobs in IndexedDB (`store.js`), shown with `URL.createObjectURL` on `result.html` |
| `unlimitedStorage` | not needed: only the newest 10 captures are kept |
| no background page | still none: the popup runs the capture, no service worker |

## Capture decisions (step 7)

- Rate: `chrome.tabs.MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND` (2 on Chrome 159) -> one grab per 580 ms, quota
  errors retried with doubling waits, 5 tries in all
- Before the capture the page is scrolled through once (up to 150 screens or 8 s) so lazy content loads, then
  images still loading get up to 2.5 s
- `position: sticky` elements are set to `static` for the whole capture: they show once, at their place in the
  page, and never repeat. `position: fixed` elements show in the first tile and are hidden (`visibility`) from
  the second tile on, found again before every tile because some pages fix a header only after scrolling.
  Fixed elements that cover 90% or more of the window are treated as backdrops and stay
- A page that scrolls `<body>` instead of the root gets the root scrolling for the capture
- With a fractional scale (browser zoom, 1.5x displays) tiles overlap by 2 CSS px against rounding gaps; the
  next tile then covers the last 2 CSS px of a fixed footer in the first tile
- Every style change goes through one list and is undone in reverse order on finish, Esc in the page, the
  Stop button, Esc in the popup or the popup closing (port disconnect)
