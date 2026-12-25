function addHost(css) {
  const host = document.createElement('div');
  host.className = 'host';
  const bar = document.createElement('div');
  bar.style.cssText = css;
  host.attachShadow({ mode: 'open' }).appendChild(bar);
  document.body.appendChild(host);
}
addHost('position: sticky; top: 0; height: 60px; background: rgb(255,0,0)');
addBands(document.body, 120, 100, 'shadow');
addHost('position: fixed; left: 0; right: 0; bottom: 0; height: 40px; background: rgb(0,0,255)');
