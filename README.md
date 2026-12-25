<p align="center"><img src="assets/icon.svg" alt="" width="96" height="96"></p>

# daggerok goes full page<br>my (and your) completely free<br>yet another GoFullPage clone

<p align="center" class="tagline">no account, no server, no tracking, no ads, no BS</p>

**Save a whole web page, top to bottom, as one PNG picture.** A free Chrome extension: click the button, wait a few
seconds while it scrolls through the page, and a new tab shows the result with a Download button. Everything happens
inside your browser.

**[Download goes-full-page zip file](https://github.com/daggerok/goes-full-page/releases/latest/download/goes-full-page.zip)**

## Contents

- [Install in 2 minutes](#install-in-2-minutes)
- [How to use it](#how-to-use-it)
- [Update](#update)
- [Good to know](#good-to-know)
- [Permissions and privacy](#permissions-and-privacy)
- [For developers](#for-developers)

## Install in 2 minutes

The extension is not in the Chrome Web Store, so you add it by hand. You need Chrome 140 or newer.

1. [Download the goes-full-page zip file](https://github.com/daggerok/goes-full-page/releases/latest/download/goes-full-page.zip)
   and unzip it (double-click it on a Mac). You get a folder named `goes-full-page`
2. Move that folder where it can stay, for example into Documents. Chrome reads the extension from this folder every
   time it starts, so do not delete it
3. In Chrome open `chrome://extensions` (copy it into the address bar)
4. Turn on **Developer mode**, the switch in the top right corner
5. Click **Load unpacked** and choose the `goes-full-page` folder (the one that holds `manifest.json`)
6. Click the puzzle icon in the toolbar and pin **daggerok goes full page**, so its button is always in sight

Chrome may show a "disable developer mode extensions" notice when it starts. That is normal for extensions added
this way, just dismiss it

## How to use it

1. Open the page you want to save and click the extension button, or press Alt+Shift+G
2. Keep the small window under the button open while the progress bar runs. **Stop** or Esc cancels, and the page is
   put back as it was
3. A new tab opens with the picture. Click **Download PNG**. The file is named after the site and the time, for
   example `example.com_2026-12-14_21-05-33.png`. A very long page comes as several files: `..._part-1-of-3.png`
4. Click **Download PDF** for the same capture as a PDF: A4 pages, the capture fitted to the page width and cut into as many
   pages as it needs. It is made in the tab, nothing is sent anywhere

The newest 10 captures stay in the extension's own storage, older ones are removed

## Update

1. [Download the zip file](https://github.com/daggerok/goes-full-page/releases/latest/download/goes-full-page.zip) again and unzip it
2. Replace the old `goes-full-page` folder with the new one (same place, same name)
3. Open `chrome://extensions` and click the reload arrow on the **daggerok goes full page** card

## Good to know

- The small window under the button must stay open during the capture: clicking somewhere else closes it and stops
  the capture (the page is put back as it was)
- Only the page itself is scrolled. A panel that scrolls on its own (chat list, code box, a web app with an inner
  scroll area) comes out as you see it on screen
- Fixed elements (headers, cookie banners) show only at the top of the picture; sticky elements show once, at their
  own place in the page
- Endless feeds: before the capture the page is scrolled through to load lazy content, up to 150 screens or 8
  seconds, then the capture takes what is loaded
- Very tall or wide pages are split into several PNG files, because a single image in Chrome has a size limit
- Chrome does not let extensions capture `chrome://` pages, the Chrome Web Store or PDFs in Chrome's viewer: the
  extension says so instead of capturing
- Files from your disk (`file://` pages) need one switch first: open `chrome://extensions`, click **Details** on the
  extension and turn on **Allow access to file URLs**
- About 0.6 seconds per screen: Chrome allows only 2 screen grabs per second
- In an incognito window the result opens in a new normal window, because extension pages cannot open in incognito

## Permissions and privacy

- `activeTab`: lets the extension read the tab you clicked it on, only after your click, only that tab
- `scripting`: runs the scrolling script in that tab during the capture
No access to all sites, no history, no tabs list, no network permissions

Nothing leaves your browser. The extension makes no network requests, has no analytics and loads no remote code.
Captures are kept in the extension's own browser storage until a newer capture pushes them out or you remove the
extension

## For developers

```bash
scripts/build.sh
```

Writes `dist/goes-full-page/` (the folder to load) and `dist/goes-full-page-v<version>.zip`, and prints the zip's
sha256. It needs only bash, zip and the usual command-line tools, no Node. The extension itself has no
dependencies and no build step; `package.json` holds only the test tools (`npm test`, `npm run test:e2e`)
