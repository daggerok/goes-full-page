(() => {
  const PORT_NAME = 'goes-full-page';
  const SETTLE_MS = 150;
  const PRESCROLL_SETTLE_MS = 60;
  const PRESCROLL_MAX_STEPS = 150;
  const PRESCROLL_MAX_MS = 8000;
  const IMAGE_WAIT_MS = 2500;
  const FRAME_TIMEOUT_MS = 100;
  const BACKDROP_SHARE = 0.9;

  try {
    if (typeof window.__goesFullPageCleanup === 'function') window.__goesFullPageCleanup();
  } catch (e) {
  }

  let state = null;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // requestAnimationFrame never fires in hidden tabs, so a timer backs it up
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

  function eachElement(fn, root = document.documentElement) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let node = root.nodeType === 1 ? root : walker.nextNode(); node; node = walker.nextNode()) {
      fn(node);
      if (node.shadowRoot) eachElement(fn, node.shadowRoot);
    }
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
    }
  }

  // some pages scroll <body>, not the root element
  function makeRootScroll() {
    const html = document.documentElement;
    const body = document.body;
    if (!body || scroller() !== html) return;
    const rootScrolls = html.scrollHeight > html.clientHeight + 1;
    const bodyScrolls = /(auto|scroll)/.test(getComputedStyle(body).overflowY) &&
      body.scrollHeight > body.clientHeight + 1;
    if (rootScrolls || !bodyScrolls) return;
    for (const p of ['overflow-x', 'overflow-y']) setStyle(html, p, 'visible');
    setStyle(html, 'height', 'auto');
    for (const p of ['overflow-x', 'overflow-y']) setStyle(body, p, 'visible');
    setStyle(body, 'height', 'auto');
  }

  function backInFlow(el) {
    setStyle(el, 'position', 'relative');
    for (const p of ['top', 'right', 'bottom', 'left']) setStyle(el, p, 'auto');
  }

  function unstick() {
    eachElement((el) => {
      if (el.style && getComputedStyle(el).position === 'sticky') backInFlow(el);
    });
  }

  function hideFixed() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let hidden = 0;
    eachElement((el) => {
      if (!el.style || state.hidden.has(el)) return;
      const cs = getComputedStyle(el);
      if (cs.position === 'sticky' || (cs.position === 'fixed' && state.flow.has(el))) {
        backInFlow(el);
        hidden++;
        return;
      }
      if (cs.position !== 'fixed' || cs.visibility === 'hidden') return;
      const r = el.getBoundingClientRect();
      if (r.width >= vw * BACKDROP_SHARE && r.height >= vh * BACKDROP_SHARE) return;
      state.hidden.add(el);
      // transitions beat !important, so freeze them and hide the whole subtree by opacity
      setStyle(el, 'transition-property', 'none');
      setStyle(el, 'animation-name', 'none');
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

  function mustOwn(own) {
    if (state !== own) throw new Error('cancelled');
  }

  async function preScroll(own) {
    const started = performance.now();
    const vh = window.innerHeight;
    for (let i = 1; i <= PRESCROLL_MAX_STEPS; i++) {
      if (performance.now() - started > PRESCROLL_MAX_MS) break;
      const max = scroller().scrollHeight - vh;
      if (max <= 0) break;
      const y = Math.min(i * vh, max);
      jump(0, y);
      await settle(PRESCROLL_SETTLE_MS);
      mustOwn(own);
      if (y >= max) break;
    }
    jump(0, 0);
    await waitForImages(IMAGE_WAIT_MS);
  }

  function clipsX() {
    const of = (el) => (el ? getComputedStyle(el).overflowX : 'visible');
    const html = of(document.documentElement);
    return /hidden|clip/.test(html === 'visible' ? of(document.body) : html);
  }

  function measure() {
    const se = scroller();
    const viewWidth = window.innerWidth;
    const viewHeight = window.innerHeight;
    // innerWidth is rounded, a zoomed page is a fraction of a pixel wider or narrower
    const vv = window.visualViewport;
    const exact = vv ? vv.width * vv.scale : viewWidth;
    const exactWidth = Math.abs(exact - viewWidth) <= 1 ? exact : viewWidth;
    let fullWidth = Math.max(viewWidth, se.scrollWidth);
    const fullHeight = Math.max(viewHeight, se.scrollHeight);
    // zoom can leave a 1px difference
    if (fullWidth <= viewWidth + 1 || clipsX()) fullWidth = viewWidth;
    jump(-fullWidth, 0);
    state.minX = window.scrollX;
    return {
      fullWidth,
      fullHeight,
      viewWidth,
      exactWidth,
      viewHeight,
      devicePixelRatio: window.devicePixelRatio,
      contentType: document.contentType,
      title: document.title,
    };
  }

  async function prepare(port) {
    restore();
    state = { saved: [], hidden: new Set(), flow: new WeakSet(), minX: 0, x: window.scrollX, y: window.scrollY, port };
    window.addEventListener('keydown', onKey, true);
    const html = document.documentElement;
    for (const el of [html, document.body]) {
      if (!el) continue;
      setStyle(el, 'scroll-behavior', 'auto');
      setStyle(el, 'scrollbar-width', 'none');
      setStyle(el, 'scroll-snap-type', 'none');
    }
    makeRootScroll();
    unstick();
    const own = state;
    await preScroll(own);
    mustOwn(own);
    jump(0, 0);
    await settle(SETTLE_MS);
    mustOwn(own);
    eachElement((el) => {
      if (/^(static|relative)$/.test(getComputedStyle(el).position)) state.flow.add(el);
    });
    return measure();
  }

  async function scrollToTile({ x, y, hideFixed: hide }) {
    if (!state) throw new Error('cancelled');
    jump(x + state.minX, y);
    await settle(SETTLE_MS);
    if (!state) throw new Error('cancelled');
    if (hide && hideFixed() > 0) await settle(0);
    if (!state) throw new Error('cancelled');
    return { x: window.scrollX - state.minX, y: window.scrollY };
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
