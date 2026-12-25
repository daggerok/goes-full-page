addBands(document.body, 60, 100, 'late');
addEventListener('scroll', () => document.getElementById('head').classList.toggle('stuck', scrollY > 50));
