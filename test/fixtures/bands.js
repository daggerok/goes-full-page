// Shared by the fixtures and test/e2e/run.mjs: band i has a known solid color
window.bandColor = function bandColor(i) {
  return [(i * 53 + 17) % 256, (i * 97 + 41) % 256, (i * 29 + 90) % 256];
};
window.addBands = function addBands(parent, count, height, label) {
  for (let i = 0; i < count; i++) {
    const c = window.bandColor(i);
    const div = document.createElement('div');
    div.className = 'band';
    div.style.height = height + 'px';
    div.style.background = 'rgb(' + c.join(',') + ')';
    div.textContent = (label || 'band') + ' ' + i;
    parent.appendChild(div);
  }
};
