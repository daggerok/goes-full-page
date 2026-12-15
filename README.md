# daggerok goes full page (one of the GoFullPage fork...)

A free Chrome extension that saves the whole page, top to bottom, as one PNG. Click the toolbar button (or press
Alt+Shift+G), wait while it scrolls through the page, and a new tab shows the picture with a Download button.
Everything happens inside your browser: no account, no server, no tracking

## Contents

- [Install](#install)
- [Update](#update)
- [Use](#use)
- [Build](#build)
- [Permissions](#permissions)
- [Privacy](#privacy)
- [Known limitations](#known-limitations)
- [Credits](#credits)
- [License](#license)

## Install

Needs Chrome 140 or newer

1. Open https://github.com/daggerok/goes-full-page/releases and download `goes-full-page-vX.Y.Z.zip` of the newest
   release
2. Unzip it. You get a folder named `goes-full-page`. Move it to a place where it can stay (for example your
   Documents folder): Chrome loads the extension from this folder every time it starts
3. Open `chrome://extensions` in Chrome
4. Turn on **Developer mode** (switch in the top right corner)
5. Click **Load unpacked** and choose the `goes-full-page` folder from step 2 (the folder that holds
   `manifest.json`)
6. Click the puzzle icon in the toolbar and pin **daggerok goes full page**, so its button is always visible

## Update

1. Download the zip of the newer release and unzip it
2. Replace the old `goes-full-page` folder with the new one (same place, same name)
3. Open `chrome://extensions` and click the reload arrow on the **daggerok goes full page** card

## Use

1. Open the page you want to save and click the extension button (or press Alt+Shift+G)
2. Keep the small window under the button open while the progress bar runs. Press **Stop** or Esc to cancel
3. A new tab opens with the picture. Click **Download PNG**. The file is named after the site and the time, for
   example `example.com_2026-12-14_21-05-33.png`

The newest 10 captures are kept in the extension's own storage, older ones are removed

## Build

```bash
scripts/build.sh
```

Writes `dist/goes-full-page/` (the folder to load) and `dist/goes-full-page-v<version>.zip`, and prints the zip's
sha256. It needs only bash, zip and the usual command-line tools, no Node. The extension itself has no
dependencies and no build step; `package.json` holds only the test tools (`npm test`, `npm run test:e2e`)

## Permissions

- `activeTab`: lets the extension read the tab you clicked it on, only after your click, only that tab
- `scripting`: runs the scrolling script in that tab during the capture
- `storage`: keeps settings (none yet)

No access to all sites, no history, no tabs list, no network permissions

## Privacy

Nothing leaves your browser. The extension makes no network requests, has no analytics and loads no remote code.
Captures are kept in the extension's own browser storage until a newer capture pushes them out or you remove the
extension

## Known limitations

- The small window under the button must stay open during the capture: clicking somewhere else closes it and stops
  the capture (the page is put back as it was)
- Only the page itself is scrolled. A panel that scrolls on its own (chat list, code box, a web app with an inner
  scroll area) comes out as you see it on screen
- Fixed elements (headers, cookie banners) show only at the top of the picture; sticky elements show once, at their
  own place in the page
- Endless feeds: before the capture the page is scrolled through to load lazy content, up to 150 screens or 8
  seconds, then the capture takes what is loaded
- Very tall or wide pages are split into several PNG files, because a single image in Chrome has a size limit
- Chrome does not let extensions capture `chrome://` pages, the Chrome Web Store, PDFs in Chrome's viewer, or
  `file://` pages: the extension says so instead of capturing
- About 0.6 seconds per screen: Chrome allows only 2 screen grabs per second
- In an incognito window the result opens in a new normal window, because extension pages cannot open in incognito

## Credits

Based on https://github.com/mrcoles/full-page-screen-capture-chrome-extension by Peter Coles, MIT license

## License

MIT, see LICENSE
