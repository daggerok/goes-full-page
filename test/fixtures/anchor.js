addBands(document.body, 4, 100, 'anchor');
const s = document.createElement('div'); s.id = 'stick';
const c = document.createElement('div'); c.id = 'child';
s.appendChild(c); document.body.appendChild(s);
addBands(document.body, 30, 100, 'anchor');
