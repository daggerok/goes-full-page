// blocks turn green 300 ms after they come into view, images load lazily without a reserved size
const io = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) { setTimeout(() => e.target.classList.add('ready'), 300); io.unobserve(e.target); }
}));
for (let i = 0; i < 60; i++) {
  const s = document.createElement('div'); s.className = 'slot'; document.body.appendChild(s); io.observe(s);
  if (i % 10 === 5) { const img = document.createElement('img'); img.loading = 'lazy'; img.src = 'img/block.svg?' + i; img.alt = ''; document.body.appendChild(img); }
}
