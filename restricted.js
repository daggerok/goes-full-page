// Pages Chrome does not let extensions script or capture

const STORE_HOSTS = ['chromewebstore.google.com'];

// null when the page can be captured, else a reason code shown by the popup
export function restrictionOf(url) {
  let u;
  try {
    u = new URL(url);
  } catch (e) {
    return 'browser';
  }
  if (u.protocol === 'http:' || u.protocol === 'https:') {
    if (STORE_HOSTS.includes(u.hostname)) return 'store';
    if (u.hostname === 'chrome.google.com' && u.pathname.startsWith('/webstore')) return 'store';
    return null;
  }
  if (u.protocol === 'file:') return 'file';
  return 'browser';
}
