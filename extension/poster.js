// Year-in-review poster, shared by the goals page and the panel.
(function () {
  const G = window.Getti, S = window.Sprites;
  function fit(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    while (text.length > 1 && ctx.measureText(`${text}…`).width > max) text = text.slice(0, -1);
    return `${text}…`;
  }
  function draw(c, state) {
    const t = (k, ...a) => G.tr(state, k, ...a);
    const ctx = c.getContext('2d'), W = c.width, H = c.height, ys = G.yearStats(state);
    const font = (px) => { ctx.font = `${px}px "Fusion Pixel", monospace`; };
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#17183a'); grad.addColorStop(1, '#2c2f66');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = ['#ffffff', '#8ea0ff', '#ffe9a8'][i % 3];
      ctx.globalAlpha = 0.3 + rnd() * 0.6;
      ctx.fillRect(Math.floor(rnd() * W / 6) * 6, Math.floor(rnd() * H / 6) * 6, 6, 6);
    }
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'top';
    font(96); ctx.fillStyle = '#15131f'; ctx.fillText('GETTI', 70, 76); ctx.fillStyle = '#ffcc33'; ctx.fillText('GETTI', 64, 70);
    font(60); ctx.fillStyle = '#f6f1e4'; ctx.fillText(t('sumTitle', ys.year), 64, 190);
    const dog = document.createElement('canvas'); dog.width = S.DOG.w * 6; dog.height = S.DOG.h * 6;
    S.drawBlob(dog.getContext('2d'), S.DOG.front, 6);
    ctx.drawImage(dog, W - dog.width - 60, 50);
    const boxes = [[ys.total, t('totalL')], [ys.daysOn, t('daysOnL')], [ys.best, t('bestL')], [ys.launched.length, t('sumLaunched')]];
    boxes.forEach(([n, label], i) => {
      const x = 64 + (i % 2) * 488, y = 300 + Math.floor(i / 2) * 210;
      ctx.fillStyle = '#15131f'; ctx.fillRect(x + 8, y + 8, 464, 186);
      ctx.fillStyle = '#262b55'; ctx.fillRect(x, y, 464, 186);
      ctx.strokeStyle = '#15131f'; ctx.lineWidth = 6; ctx.strokeRect(x, y, 464, 186);
      font(96); ctx.fillStyle = '#ffcc33'; ctx.fillText(String(n), x + 28, y + 22);
      font(36); ctx.fillStyle = '#a3abd6'; ctx.fillText(label, x + 28, y + 128);
    });
    let y = 740;
    if (ys.top) {
      font(36); ctx.fillStyle = '#a3abd6'; ctx.fillText(t('sumTop'), 64, y);
      const lx = 64 + ctx.measureText(t('sumTop')).width + 24;
      ctx.fillStyle = '#f6f1e4'; ctx.fillText(fit(ctx, `${ys.top.title} ×${ys.top.n}`, W - 64 - lx), lx, y);
      y += 64;
    }
    ys.launched.slice(0, 5).forEach((s) => {
      font(36); ctx.fillStyle = S.FUEL[s.level]; ctx.fillText('★', 64, y);
      ctx.fillStyle = '#f6f1e4'; ctx.fillText(fit(ctx, s.title, W - 190), 116, y);
      y += 54;
    });
    const { start, end } = G.mapRange(state), lead = (start.getDay() + 6) % 7, total = G.daysBetween(start, end) + 1;
    const cols = Math.ceil((total + lead) / 7), size = Math.min(16, Math.floor((W - 128) / cols) - 2), my = H - 96 - 7 * (size + 2);
    for (let i = 0; i < total; i++) {
      const k = G.dayKey(G.addDays(start, i)), n = state.days[k] ? state.days[k].n : 0;
      ctx.fillStyle = n === 0 ? '#1b1e3d' : n < 3 ? '#7a6520' : n < 6 ? '#b08d22' : n < 10 ? '#dcae28' : '#ffcc33';
      ctx.fillRect(64 + Math.floor((i + lead) / 7) * (size + 2), my + ((i + lead) % 7) * (size + 2), size, size);
    }
    font(30); ctx.fillStyle = '#a3abd6'; ctx.fillText(t('tagline', ys.year), 64, H - 70);
  }
  window.Poster = { draw };
})();
