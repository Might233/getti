// Pixel sprites: Getti the dog (built from circle blobs so the outline stays fluffy),
// the rocket (with a fuel level) and a star for launched goals.
(function () {
  const INK = '#15131f';
  const WHITE = '#ffffff';

  // ---- blob rasteriser -------------------------------------------------
  // layers: [{ c: [[cx, cy, r], ...] }], drawn in order; each layer gets a 1px outline.
  // Cell values: 0 empty, 1 fill, 2 outline, 3 ink detail.
  function buildBlob(w, h, layers, details) {
    const grid = new Uint8Array(w * h);
    for (const layer of layers) {
      const mask = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const px = x + 0.5, py = y + 0.5;
          for (const [cx, cy, r] of layer.c) {
            const dx = px - cx, dy = py - cy;
            if (dx * dx + dy * dy <= r * r) { mask[y * w + x] = 1; break; }
          }
        }
      }
      const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : mask[y * w + x]);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!mask[y * w + x]) continue;
          const edge = !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1);
          grid[y * w + x] = edge ? 2 : 1;
        }
      }
    }
    for (const [x, y, dw, dh] of details || []) {
      for (let j = 0; j < dh; j++) for (let i = 0; i < dw; i++) grid[(y + j) * w + x + i] = 3;
    }
    return { w, h, grid };
  }

  function drawBlob(ctx, sprite, scale) {
    const { w, h, grid } = sprite;
    ctx.clearRect(0, 0, w * scale, h * scale);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = grid[y * w + x];
        if (!v) continue;
        ctx.fillStyle = v === 1 ? WHITE : INK;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
  }

  // ---- Getti -----------------------------------------------------------
  const DOG_W = 34, DOG_H = 36;

  function dogFront(blink) {
    return buildBlob(DOG_W, DOG_H, [
      { c: [[17, 25, 6.6], [13, 28, 4.2], [21, 28, 4.2], [12.5, 32.5, 2.6], [21.5, 32.5, 2.6]] }, // body + feet
      { c: [[8.6, 23.6, 2.5], [6.8, 25.2, 2.1]] },   // left arm
      { c: [[25.4, 23.6, 2.5], [27.2, 25.2, 2.1]] }, // right arm
      { c: [[17, 12.5, 7.6], [11.5, 7.2, 3.1], [17, 6, 3.4], [22.5, 7.2, 3.1], [10.5, 14.5, 4.2], [23.5, 14.5, 4.2]] }, // head
      { c: [[5.6, 12.6, 3.3], [4.4, 16, 2.9], [6.6, 18.4, 2.5]] },    // left ear
      { c: [[28.4, 12.6, 3.3], [29.6, 16, 2.9], [27.4, 18.4, 2.5]] }, // right ear
    ], blink
      ? [[12, 13, 3, 1], [20, 13, 3, 1], [15, 15, 4, 2]]
      : [[13, 11, 2, 3], [20, 11, 2, 3], [15, 15, 4, 2]]);
  }

  // Side view, facing right. step: 0 or 1 (leg positions). Proportions follow the reference
  // side drawing: wide head, round body with the belly forward, low tail, big hanging ear.
  function dogSide(step) {
    const legs = step
      ? [[15.2, 32.6, 2.5], [18.2, 32.6, 2.5]]
      : [[12.6, 32.4, 2.5], [20.4, 32.4, 2.5]];
    return buildBlob(DOG_W, DOG_H, [
      { c: [[4.6, 25, 2.6], [3.6, 28, 2.4], [6, 29.2, 2]] },                           // tail
      { c: [[13, 24, 6.4], [19.6, 24, 6.8], [16.2, 26.4, 6], ...legs] },               // body + legs
      { c: [[16, 9.4, 7.4], [10.6, 10.4, 5], [21.4, 9.8, 5.4], [11, 5, 3], [16, 3.6, 3.2], [21, 4.6, 3], [25.4, 11.2, 3]] }, // head + snout
      { c: [[14, 8.8, 3.1], [13.4, 12.2, 3.5], [14.6, 15.6, 2.9]] },                   // ear
      { c: [[16.2, 22.2, 2.3], [16.2, 25, 2.5]] },                                     // arm
    ], [[22, 7, 2, 3], [27, 10, 2, 2]]);
  }

  const DOG = {
    w: DOG_W, h: DOG_H,
    front: dogFront(false),
    blink: dogFront(true),
    side: [dogSide(0), dogSide(1)],
  };

  // ---- rocket ----------------------------------------------------------
  // K ink, N nose/fins, W tank (fills with fuel from the bottom), G glass, E engine.
  const ROCKET = [
    '.....K.....',
    '....KNK....',
    '...KNNNK...',
    '..KNNNNNK..',
    '..KKKKKKK..',
    '..KWWWWWK..',
    '..KWKKKWK..',
    '..KWKGKWK..',
    '..KWKKKWK..',
    '..KWWWWWK..',
    '..KWWWWWK..',
    '..KWWWWWK..',
    '..KWWWWWK..',
    '.KKWWWWWKK.',
    'KNKWWWWWKNK',
    'KNKWWWWWKNK',
    'KNKKKKKKKNK',
    'KKK.KEK.KKK',
    '....KKK....',
  ];
  const TANK_TOP = 5, TANK_BOTTOM = 15; // rows that hold fuel
  const FUEL = { 1: '#ffcc33', 2: '#3fd0ff', 3: '#ff6fae' };
  const TRIM = { 1: '#ff5a3c', 2: '#ff5a3c', 3: '#ff5a3c' };

  // progress 0..1 fills the tank from the bottom.
  function drawRocket(ctx, scale, level, progress) {
    const rows = TANK_BOTTOM - TANK_TOP + 1;
    const filled = progress >= 1 ? rows : Math.floor(progress * rows + 1e-6);
    const fillFrom = TANK_BOTTOM - filled + 1;
    ctx.clearRect(0, 0, ROCKET[0].length * scale, ROCKET.length * scale);
    ROCKET.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.') continue;
        let color = INK;
        if (ch === 'N') color = progress >= 1 ? TRIM[level] : '#8a93b8';
        else if (ch === 'W') color = y >= fillFrom ? FUEL[level] : '#39405f';
        else if (ch === 'G') color = progress >= 1 ? '#bff3ff' : '#5a6a9a';
        else if (ch === 'E') color = '#8a93b8';
        ctx.fillStyle = color;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    });
  }

  const STAR = [
    '....K....',
    '...KYK...',
    '...KYK...',
    'KKKKYKKKK',
    'KYYYYYYYK',
    '.KYYYYYK.',
    '..KYYYK..',
    '.KYYKYYK.',
    '.KYK.KYK.',
    '.KK...KK.',
  ];
  function drawStar(ctx, scale, level) {
    ctx.clearRect(0, 0, STAR[0].length * scale, STAR.length * scale);
    STAR.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '.') continue;
        ctx.fillStyle = row[x] === 'K' ? INK : FUEL[level];
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    });
  }

  window.Sprites = {
    DOG, drawBlob,
    ROCKET_W: ROCKET[0].length, ROCKET_H: ROCKET.length, drawRocket,
    STAR_W: STAR[0].length, STAR_H: STAR.length, drawStar,
    FUEL,
  };
})();
