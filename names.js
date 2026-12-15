// File names for saved captures: <host>_<YYYY-MM-DD_HH-mm-ss>.png, parts get _part-N-of-M

const pad = (n) => String(n).padStart(2, '0');

export function stamp(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + '_' +
    pad(date.getHours()) + '-' + pad(date.getMinutes()) + '-' + pad(date.getSeconds());
}

export function hostOf(pageUrl) {
  let host = '';
  try {
    const u = new URL(pageUrl);
    host = u.hostname || u.protocol.replace(':', '');
  } catch (e) {
    host = '';
  }
  host = host.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '');
  return host || 'page';
}

export function captureFileName(pageUrl, date, { ext = 'png', part = 1, parts = 1 } = {}) {
  const suffix = parts > 1 ? '_part-' + part + '-of-' + parts : '';
  return hostOf(pageUrl) + '_' + stamp(date) + suffix + '.' + ext;
}
