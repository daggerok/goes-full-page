// A fixed cookie-style banner whose child keeps visibility: visible and which has transitions
addBands(document.body, 60, 100, 'banner');
const b = document.createElement('div');
b.id = 'banner';
b.innerHTML = '<div class="inner"></div>';
document.body.appendChild(b);
