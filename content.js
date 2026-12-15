// Injected into the page for one capture. Prepares the page, scrolls it when asked and puts
// everything back when the capture ends, is cancelled with Esc or the popup goes away.
(() => {
  const PORT_NAME = 'goes-full-page';
  const SETTLE_MS = 150;
  const PRESCROLL_SETTLE_MS = 60;
  const PRESCROLL_MAX_STEPS = 150;
  const PRESCROLL_MAX_MS = 8000;
  const IMAGE_WAIT_MS = 2500;
  const FRAME_TIMEOUT_MS = 100;
  const BACKDROP_SHARE = 0.9;

  // A second injection into the same page replaces the first one
  try {
    if (typeof window.__goesFullPageCleanup === 'function') window.__goesFullPageCleanup();
  } catch (e) {
    // the old copy belonged to a reloaded extension, nothing to clean
  }

  let state = null;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // requestAnimationFrame stops in hidden tabs, so each frame also has a timeout
  const frame = () => new Promise((resolve) => {
    const timer = setTimeout(resolve, FRAME_TIMEOUT_MS);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      resolve();
    });
  });

  async function settle(ms) {
    await frame();
    await frame();
    await sleep(ms);
  }

  function scroller() {
    return document.scrollingElement || document.documentElement;
  }

  function jump(x, y) {
    window.scrollTo({ left: x, top: y, behavior: 'instant' });
  }

  function setStyle(el, prop, value) {
    state.saved.push([el, prop, el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]);
    el.style.setProperty(prop, value, 'important');
  }

  function eachElement(fn) {
    const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.currentNode; node; node = walker.nextNode()) fn(node);
  }

  function restore() {
    if (!state) return;
    const s = state;
    state = null;
    window.removeEventListener('keydown', onKey, true);
    for (let i = s.saved.length - 1; i >= 0; i--) {
      const [el, prop, value, priority] = s.saved[i];
      if (value) el.style.setProperty(prop, value, priority);
      else el.style.removeProperty(prop);
    }
    jump(s.x, s.y);
  }

  function onKey(event) {
    if (event.key !== 'Escape' || !state) return;
    const port = state.port;
    restore();
    try {
      port.postMessage({ event: 'cancelled' });
    } catch (e) {
      // popup already gone
    }
  }

  // The root element must be the one that scrolls; some pages scroll <body> instead
  function makeRootScroll() {
    const html = document.documentElement;
    const body = document.body;
    if (!body || scroller() !== html) return;
    const rootScrolls = html.scrollHeight > html.clientHeight + 1;
    const bodyScrolls = /(auto|scroll)/.test(getComputedStyle(body).overflowY) &&
      body.scrollHeight > body.clientHeight + 1;
    if (rootScrolls || !bodyScrolls) return;
    setStyle(html, 'overflow', 'visible');
    setStyle(html, 'height', 'auto');
    setStyle(body, 'overflow', 'visible');
    setStyle(body, 'height', 'auto');
  }

  // Sticky elements show once at their place in the page instead of in every tile
  function unstick() {
    eachElement((el) => {
      if (getComputedStyle(el).position === 'sticky') setStyle(el, 'position', 'static');
    });
  }

  // Fixed elements stay in the first tile only. Full-window backdrops stay everywhere
  function hideFixed() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let hidden = 0;
    eachElement((el) => {
      if (state.hidden.has(el)) return;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' || cs.visibility === 'hidden') return;
      const r = el.getBoundingClientRect();
      if (r.width >= vw * BACKDROP_SHARE && r.height >= vh * BACKDROP_SHARE) return;
      state.hidden.add(el);
      // transitions outrank !important and children may set their own visibility,
      // so transitions and animations stop and opacity hides the whole subtree
      setStyle(el, 'transition', 'none');
      setStyle(el, 'animation', 'none');
      setStyle(el, 'visibility', 'hidden');
      setStyle(el, 'opacity', '0');
      hidden++;
    });
    return hidden;
  }

  async function waitForImages(ms) {
    const pending = Array.from(document.images).filter((img) => !img.complete);
    if (!pending.length) return;
    const loaded = Promise.all(pending.map((img) => new Promise((resolve) => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
    })));
    await Promise.race([loaded, sleep(ms)]);
  }

  // Scroll once through the page so lazy images and late content load before the capture
  async function preScroll() {
    const started = performance.now();
    const vh = window.innerHeight;
    for (let i = 1; i <= PRESCROLL_MAX_STEPS; i++) {
      if (performance.now() - started > PRESCROLL_MAX_MS) break;
      const max = scroller().scrollHeight - vh;
      if (max <= 0) break;
      const y = Math.min(i * vh, max);
      jump(0, y);
      await settle(PRESCROLL_SETTLE_MS);
      if (y >= max) break;
    }
    jump(0, 0);
    await waitForImages(IMAGE_WAIT_MS);
  }

  function measure() {
    const se = scroller();
    const viewWidth = window.innerWidth;
    const viewHeight = window.innerHeight;
    let fullWidth = Math.max(viewWidth, se.scrollWidth);
    const fullHeight = Math.max(viewHeight, se.scrollHeight);
    // zoom can leave a one pixel difference
    if (fullWidth <= viewWidth + 1) fullWidth = viewWidth;
    return {
      fullWidth,
      fullHeight,
      viewWidth,
      viewHeight,
      devicePixelRatio: window.devicePixelRatio,
      contentType: document.contentType,
      title: document.title,
    };
  }

  async function prepare(port) {
    restore();
    state = { saved: [], hidden: new Set(), x: window.scrollX, y: window.scrollY, port };
    window.addEventListener('keydown', onKey, true);
    const html = document.documentElement;
    for (const el of [html, document.body]) {
      if (!el) continue;
      setStyle(el, 'scroll-behavior', 'auto');
      setStyle(el, 'scrollbar-width', 'none');
    }
    makeRootScroll();
    unstick();
    await preScroll();
    jump(0, 0);
    await settle(SETTLE_MS);
    return measure();
  }

  async function scrollToTile({ x, y, hideFixed: hide }) {
    if (!state) throw new Error('cancelled');
    jump(x, y);
    await settle(SETTLE_MS);
    if (hide && hideFixed() > 0) await settle(0);
    if (!state) throw new Error('cancelled');
    return { x: window.scrollX, y: window.scrollY };
  }

  function onConnect(port) {
    if (port.name !== PORT_NAME) return;
    port.onDisconnect.addListener(restore);
    port.onMessage.addListener(async (msg) => {
      try {
        let value;
        if (msg.type === 'prepare') value = await prepare(port);
        else if (msg.type === 'scrollTo') value = await scrollToTile(msg);
        else if (msg.type === 'finish') value = restore();
        else throw new Error('unknown request ' + msg.type);
        port.postMessage({ id: msg.id, ok: true, value });
      } catch (e) {
        port.postMessage({ id: msg.id, ok: false, error: String((e && e.message) || e) });
      }
    });
  }

  chrome.runtime.onConnect.addListener(onConnect);
  window.__goesFullPageCleanup = () => {
    restore();
    chrome.runtime.onConnect.removeListener(onConnect);
  };
})();
