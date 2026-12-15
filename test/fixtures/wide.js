for (let r = 0; r < 30; r++) {
  const row = document.createElement('div'); row.className = 'row';
  for (let c = 0; c < 15; c++) {
    const cell = document.createElement('div'); cell.className = 'cell';
    cell.style.background = 'rgb(' + bandColor(r * 15 + c).join(',') + ')';
    row.appendChild(cell);
  }
  document.body.appendChild(row);
}
