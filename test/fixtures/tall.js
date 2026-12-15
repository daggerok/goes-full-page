// About 70000 device px at any scale: more than one canvas side (65535), less than two, so always 2 parts
addBands(document.body, Math.round(700 / (window.devicePixelRatio || 1)), 100, 'tall');
