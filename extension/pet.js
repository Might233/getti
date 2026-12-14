// Getti the page pet: rests at the bottom edge of every page with half his head showing, comes out
// for a stroll now and then, opens the goal panel on click and celebrates charges.
(() => {
  if (window.top !== window || window.__gettiPet) return;
  window.__gettiPet = true;
  const G = self.Getti, S = self.Sprites;
  const PREF = 'getti.bubble', SAID = 'getti.petSaid';
  const DEFAULT = { on: true, px: 0.94, py: 1, off: [], walk: true };
  const SC = 2, W = S.DOG.w * SC, H = S.DOG.h * SC, PANEL_W = 380;
  const PEEK = H - 34; // how far he sinks below the edge while resting: eyes and nose stay above it
  const host = location.hostname;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let pref = Object.assign({}, DEFAULT);
  let state = null, lastN = 0;
  let root = null, shadow = null, pet = null, body = null, cv = null, bubble = null, panel = null, frame = null, menu = null;
  let fxCanvas = null, fx = null;
  let pos = { x: 0, y: 0 };
  let mode = 'peek', plan = '', dir = 1, step = 0, tickN = 0, until = 0, nextWalk = 0, sayUntil = 0, drawn = '', hover = false, dragging = false;
  let timer = 0, sayTimer = 0, lastFx = 0;

  const alive = () => { try { return Boolean(chrome.runtime.id); } catch (e) { return false; } };
  const t = (k, ...a) => G.tr(state, k, ...a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const vw = () => document.documentElement.clientWidth || window.innerWidth;
  const vh = () => window.innerHeight;
  const todayN = () => (state && state.days[G.dayKey()] ? state.days[G.dayKey()].n : 0);
  const visible = () => pref.on && !pref.off.includes(host);
  const isOpen = () => Boolean(panel && panel.classList.contains('open'));
  const onFloor = () => pref.py >= 0.999;
  const savePref = () => { if (alive()) chrome.storage.local.set({ [PREF]: pref }); };

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .pet { position: fixed; left: 0; top: 0; z-index: 2147483647; width: ${W}px; height: ${H}px; pointer-events: none; }
    .body { position: absolute; inset: 0; pointer-events: auto; cursor: grab; touch-action: none;
      user-select: none; -webkit-user-select: none; transition: transform .4s steps(8); }
    .pet.peek .body { transform: translateY(${PEEK}px); }
    .pet.drag .body { cursor: grabbing; transition: none; }
    @media (prefers-reduced-motion: reduce) { .body { transition: none; } }
    .pet canvas { display: block; width: ${W}px; height: ${H}px; image-rendering: pixelated;
      filter: drop-shadow(2px 3px 0 rgba(21, 19, 31, .28)); }
    .pet.flip canvas { transform: scaleX(-1); }
    .pet.hop canvas { animation: hop .45s steps(5); }
    .pet.hop-big canvas { animation: hopbig .9s steps(10); }
    .dot { position: absolute; right: 6px; top: -4px; width: 14px; height: 14px; background: #ffcc33;
      border: 3px solid #15131f; display: none; }
    .pet.todo .dot { display: block; animation: blink 1.2s steps(2) infinite; }
    .say { position: absolute; bottom: ${H + 4}px; left: 6px; width: max-content; max-width: 230px; padding: 4px 9px;
      background: #fff; color: #15131f; border: 3px solid #15131f; box-shadow: 3px 3px 0 rgba(21, 19, 31, .5);
      font: 14px/1.4 "PingFang SC", "Microsoft YaHei", ui-monospace, Menlo, monospace; overflow-wrap: anywhere;
      pointer-events: none; display: none; }
    .say.on { display: block; }
    .say.right { left: auto; right: 6px; }
    .say.big { background: #ffcc33; font-size: 16px; }
    .panel { position: fixed; z-index: 2147483647; background: #1b2049; border: 3px solid #15131f;
      box-shadow: 6px 6px 0 rgba(21, 19, 31, .5); display: none; }
    .panel.open { display: block; }
    .panel iframe { display: block; width: 100%; height: 260px; border: 0; }
    .menu { position: fixed; z-index: 2147483647; background: #f6f1e4; border: 3px solid #15131f;
      box-shadow: 4px 4px 0 rgba(21, 19, 31, .5); display: none; flex-direction: column; padding: 2px; }
    .menu.open { display: flex; }
    .menu button { all: unset; font: 14px/1.4 "PingFang SC", "Microsoft YaHei", ui-monospace, Menlo, monospace;
      color: #15131f; padding: 4px 10px; cursor: pointer; white-space: nowrap; }
    .menu button:hover, .menu button:focus-visible { background: #ffcc33; }
    .fx { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; }
    .fly { position: fixed; z-index: 2147483647; pointer-events: none; image-rendering: pixelated; }
    @keyframes blink { 50% { background: #ff6fae; } }
    @keyframes hop { 40% { transform: translateY(-14px); } }
    @keyframes hopbig { 25%, 75% { transform: translateY(-30px); } 50% { transform: translateY(-6px); } }
    .pet.flip.hop canvas, .pet.flip.hop-big canvas { animation: none; }
    @media print { .pet, .panel, .menu, .fx, .fly { display: none !important; } }
  `;

  // ---- position --------------------------------------------------------
  function home() {
    pos = { x: pref.px * Math.max(0, vw() - W), y: pref.py * Math.max(0, vh() - H) };
  }
  function place() {
    if (!pet) return;
    pos.x = clamp(pos.x, 0, Math.max(0, vw() - W));
    pos.y = onFloor() ? Math.max(0, vh() - H) : clamp(pos.y, 0, Math.max(0, vh() - H));
    pet.style.transform = `translate(${Math.round(pos.x)}px, ${Math.round(pos.y)}px)`;
    bubble.classList.toggle('right', pos.x > vw() / 2);
    if (isOpen()) placePanel();
  }
  function placePanel() {
    const w = Math.min(PANEL_W, vw() - 16);
    const h = (frame ? frame.offsetHeight : 260) + 6;
    panel.style.width = `${w}px`;
    const left = pos.x + W / 2 > vw() / 2 ? pos.x - w - 8 : pos.x + W + 8;
    panel.style.left = `${clamp(left, 8, Math.max(8, vw() - w - 8))}px`;
    panel.style.top = `${clamp(pos.y + H - h, 8, Math.max(8, vh() - h - 8))}px`;
  }

  // ---- drawing & idle life ----------------------------------------------
  function draw() {
    const sprite = mode === 'walk' ? S.DOG.side[step % 2] : (tickN % 24 === 0 ? S.DOG.blink : S.DOG.front);
    const key = `${mode}${mode === 'walk' ? step % 2 : tickN % 24 === 0}`;
    if (key !== drawn) { S.drawBlob(cv.getContext('2d'), sprite, SC); drawn = key; }
    pet.classList.toggle('flip', mode === 'walk' && dir < 0);
    pet.classList.toggle('peek', mode === 'peek');
  }
  // Come fully out and stay for at least ms.
  function wake(ms) {
    const now = Date.now();
    if (mode !== 'sit') { mode = 'sit'; plan = ''; }
    until = Math.max(until, now + (ms || 1200));
  }
  // peek (resting, half a head) -> sit (out) -> walk -> sit -> peek
  function tick() {
    if (!pet || document.hidden) return;
    tickN++;
    const now = Date.now();
    // Things that keep him out: you are dealing with him, he is talking, or he was put somewhere off the edge.
    const hold = hover || dragging || isOpen() || menu.classList.contains('open') || now < sayUntil || !onFloor();
    const stroll = pref.walk !== false && onFloor() && !calm.matches;
    if (mode === 'walk') {
      if (hold || !stroll || now > until) { mode = 'sit'; until = now + 1500 + Math.random() * 2500; }
      else {
        step++;
        pos.x += dir * 4;
        const max = vw() - W;
        if (pos.x <= 0 || pos.x >= max) dir = -dir;
        place();
      }
    } else if (mode === 'sit') {
      if (hold) until = Math.max(until, now + 900);
      else if (now > until) {
        if (plan === 'walk' && stroll) {
          plan = '';
          mode = 'walk';
          dir = pos.x > vw() / 2 ? (Math.random() < 0.7 ? -1 : 1) : (Math.random() < 0.7 ? 1 : -1);
          until = now + 2000 + Math.random() * 3000;
        } else { mode = 'peek'; nextWalk = now + 40000 + Math.random() * 70000; }
      }
    } else if (hold) wake(900);
    else if (stroll && now > nextWalk) { mode = 'sit'; plan = 'walk'; until = now + 900; }
    draw();
  }

  function say(text, ms, big) {
    if (!pet || !text) return;
    bubble.textContent = text;
    bubble.classList.toggle('big', Boolean(big));
    bubble.classList.add('on');
    sayUntil = Date.now() + (ms || 2800);
    wake(ms || 2800);
    draw();
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => { if (bubble) bubble.classList.remove('on'); }, ms || 2800);
  }
  function hop(big) {
    if (!pet) return;
    wake(big ? 2200 : 1500);
    draw();
    pet.classList.remove('hop', 'hop-big');
    void pet.offsetWidth;
    pet.classList.add(big ? 'hop-big' : 'hop');
  }

  function refresh() {
    if (!pet) return;
    pet.classList.toggle('todo', Boolean(state && state.goals.length && !G.checked(state, G.dayKey())));
    const n = todayN();
    // A charge made somewhere else (another tab, the toolbar popup): a small hop is enough.
    if (n > lastN && Date.now() - lastFx > 1500) hop(false);
    lastN = n;
  }

  // ---- celebrations ----------------------------------------------------
  function ensureFx() {
    if (!fxCanvas) {
      fxCanvas = document.createElement('canvas');
      fxCanvas.className = 'fx';
      fx = self.makeFX(fxCanvas);
    }
    if (fxCanvas.parentNode !== shadow) shadow.appendChild(fxCanvas);
    return fx;
  }
  // Fly a rocket from Getti off the top of the page.
  function launch(level) {
    return new Promise((resolve) => {
      if (!pet || calm.matches) { resolve(); return; }
      const scale = { 1: 8, 2: 6, 3: 4 }[level] || 4;
      const fly = document.createElement('canvas');
      fly.className = 'fly';
      fly.width = S.ROCKET_W * scale;
      fly.height = S.ROCKET_H * scale;
      S.drawRocket(fly.getContext('2d'), scale, level, 1);
      const x0 = clamp(pos.x + W / 2 - fly.width / 2, 4, vw() - fly.width - 4);
      let y = Math.min(pos.y, vh() - fly.height - 8), frameN = 0, v = 0;
      fly.style.left = `${x0}px`;
      fly.style.top = `${y}px`;
      shadow.appendChild(fly);
      const power = level === 1 ? 5 : level === 2 ? 3 : 2;
      (function stepFly() {
        frameN++;
        let dx = 0;
        if (frameN < 26) dx = (frameN % 2 ? 1 : -1) * 3; // ignition shake
        else { v += 0.9; y -= v; }
        fly.style.top = `${y}px`;
        fly.style.left = `${x0 + dx}px`;
        fx.flame(x0 + fly.width / 2, y + fly.height - 4, power);
        if (y + fly.height > -40 && fly.isConnected) requestAnimationFrame(stepFly);
        else { fly.remove(); resolve(); }
      })();
    });
  }
  let chain = Promise.resolve();
  function celebrate(m) {
    if (!pet || !frame) return;
    lastFx = Date.now();
    const f = ensureFx(), r = frame.getBoundingClientRect();
    const x = r.left + (Number(m.x) || 0), y = r.top + (Number(m.y) || 0);
    const combo = clamp(Number(m.combo) || 0, 0, 6);
    f.confetti(x, y, 26 + combo * 6);
    f.firework(clamp(x + (Math.random() - 0.5) * 260, 40, vw() - 40), Math.max(60, y - 150 - Math.random() * 120), 0.8, 6);
    hop(false);
    say(combo >= 2 ? `COMBO ×${combo + 1}` : pick(t('cheers')), 1500);
    const ids = Array.isArray(m.launched) ? m.launched.slice(0, 3) : [];
    ids.forEach((id) => {
      chain = chain.then(() => {
        const g = state && G.byId(state, id);
        const level = g ? g.level : 3;
        hop(true);
        say(t('liftoff'), 1400, true);
        return launch(level).then(() => {
          if (!pet) return;
          const n = { 1: 12, 2: 6, 3: 3 }[level];
          for (let i = 0; i < n; i++) f.firework(60 + Math.random() * (vw() - 120), 60 + Math.random() * vh() * 0.5, level === 1 ? 1.6 : level === 2 ? 1.3 : 1, i * 7);
          f.rain({ 1: 200, 2: 100, 3: 45 }[level]);
          hop(true);
          say(`${t(`ban${level}`)}${g ? ` ${g.title}` : ''}`, { 1: 4200, 2: 3200, 3: 2400 }[level], true);
          return new Promise((res) => setTimeout(res, 900));
        });
      });
    });
    if (m.firstToday) {
      chain = chain.then(() => {
        if (!pet) return;
        const n = Number(m.streak) || 1, big = [7, 30, 50, 100, 200, 300, 365].includes(n);
        f.rain(big ? 220 : 60);
        hop(big);
        say(big ? t('milestone', n) : `✓ ${t('dayBanner')} · ${t('dayBannerSub', n)}`, 3200, true);
      });
    }
  }

  // ---- open / close ----------------------------------------------------
  function setOpen(open) {
    if (!pet) return;
    if (open && !frame) {
      frame = document.createElement('iframe');
      frame.src = chrome.runtime.getURL('popup.html?frame=1');
      frame.title = 'Getti';
      panel.appendChild(frame);
    }
    if (open) { wake(); bubble.classList.remove('on'); sayUntil = 0; menu.classList.remove('open'); }
    panel.classList.toggle('open', open);
    place();
  }
  function hideOn(scope) {
    if (scope === 'all') pref.on = false;
    else if (!pref.off.includes(host)) pref.off.push(host);
    savePref();
    destroy();
  }

  function build() {
    if (root) return;
    root = document.createElement('getti-pet');
    shadow = root.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    pet = document.createElement('div');
    pet.className = 'pet';
    pet.innerHTML = `<div class="body" role="button" tabindex="0" aria-label="Getti"><canvas width="${W}" height="${H}"></canvas><span class="dot"></span></div><div class="say" role="status"></div>`;
    body = pet.querySelector('.body');
    cv = pet.querySelector('canvas');
    bubble = pet.querySelector('.say');
    panel = document.createElement('div');
    panel.className = 'panel';
    menu = document.createElement('div');
    menu.className = 'menu';
    shadow.append(style, panel, pet, menu); // the pet and its speech stay above the panel
    drawn = '';

    // Drag anywhere to move, click to open, right-click for the small menu.
    let sx = 0, sy = 0, ox = 0, oy = 0, moved = false, down = false;
    body.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      down = true; moved = false; sx = e.clientX; sy = e.clientY; ox = pos.x; oy = pos.y;
      body.setPointerCapture(e.pointerId);
    });
    body.addEventListener('pointermove', (e) => {
      if (!down) return;
      if (!moved && Math.hypot(e.clientX - sx, e.clientY - sy) < 5) return;
      moved = true; dragging = true;
      pet.classList.add('drag');
      wake();
      pref.py = 0; // free placement while dragging
      pos.x = ox + e.clientX - sx;
      pos.y = oy + e.clientY - sy;
      place();
      draw();
    });
    const drop = () => {
      if (!down) return false;
      down = false; dragging = false;
      pet.classList.remove('drag');
      if (!moved) return true;
      const maxX = Math.max(1, vw() - W), maxY = Math.max(1, vh() - H);
      pref.px = clamp(pos.x / maxX, 0, 1);
      // Dropped near the bottom edge: Getti stands on it.
      pref.py = pos.y > maxY - 28 ? 1 : clamp(pos.y / maxY, 0, 1);
      place();
      savePref();
      return false;
    };
    body.addEventListener('pointerup', () => { if (drop()) setOpen(!isOpen()); });
    body.addEventListener('pointercancel', () => { moved = true; drop(); });
    body.addEventListener('pointerenter', () => { hover = true; wake(900); draw(); });
    body.addEventListener('pointerleave', () => { hover = false; });
    body.addEventListener('focus', () => { wake(4000); draw(); });
    body.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(!isOpen()); } });
    body.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      menu.innerHTML = '';
      [['petOpen', () => setOpen(true)], ['petHideSite', () => hideOn('site')], ['petHideAll', () => hideOn('all')]].forEach(([key, run]) => {
        const b = document.createElement('button');
        b.textContent = t(key);
        b.addEventListener('click', () => { menu.classList.remove('open'); run(); });
        menu.appendChild(b);
      });
      menu.classList.add('open');
      menu.style.left = `${clamp(e.clientX, 8, vw() - menu.offsetWidth - 8)}px`;
      menu.style.top = `${clamp(e.clientY - menu.offsetHeight, 8, vh() - menu.offsetHeight - 8)}px`;
    });

    document.documentElement.appendChild(root);
    home();
    mode = onFloor() ? 'peek' : 'sit';
    nextWalk = Date.now() + 20000 + Math.random() * 40000;
    place();
    draw();
    refresh();
    clearInterval(timer);
    timer = setInterval(tick, 200);
  }

  function destroy() {
    clearInterval(timer);
    clearTimeout(sayTimer);
    if (root) root.remove();
    root = shadow = pet = body = cv = bubble = panel = frame = menu = null;
  }

  function sync() {
    if (visible() && !document.fullscreenElement) { build(); home(); place(); refresh(); } else destroy();
  }

  // Say hello when you arrive, at most once every few hours across all tabs. Never a reproach.
  async function greet() {
    if (!pet || document.hidden || !alive()) return;
    const got = await chrome.storage.local.get(SAID);
    const said = got[SAID] || {}, now = Date.now(), today = G.dayKey();
    const gap = now - (said.at || 0);
    let text = '';
    if (!state.goals.length) { if (gap > 6 * 36e5) text = t('helloEmpty'); }
    else if (!G.checked(state, today)) {
      if (said.day !== today) {
        const absent = state.lastOpen ? G.daysBetween(G.parseDay(state.lastOpen), new Date()) : 0;
        text = G.greeting(state, absent);
      } else if (gap > 3 * 36e5) text = t('petNudge');
    }
    if (!text || !pet || isOpen()) return;
    chrome.storage.local.set({ [SAID]: { at: now, day: today } });
    say(text, 5000);
  }

  // Close on outside click or Escape; the click target is the page, not our shadow host.
  document.addEventListener('pointerdown', (e) => {
    if (!root || e.target === root) return;
    setOpen(false);
    menu.classList.remove('open');
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root) { setOpen(false); menu.classList.remove('open'); } }, true);
  document.addEventListener('fullscreenchange', sync);
  window.addEventListener('resize', () => { if (pet) { home(); place(); } });
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!frame || e.source !== frame.contentWindow || !m || m.getti !== true) return;
    if (m.height) {
      frame.style.height = `${clamp(Number(m.height) || 260, 120, Math.min(600, vh() - 22))}px`;
      placePanel();
    } else if (m.fx === 'charge') celebrate(m);
    else if (m.say && typeof m.say === 'string') { const text = G.tr(state, m.say); if (typeof text === 'string') say(text, 4500); }
    else if (m.hide) hideOn(m.hide === 'all' ? 'all' : 'site');
    else if (m.close) setOpen(false);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[G.KEY] && changes[G.KEY].newValue) { state = Object.assign(G.fresh(), changes[G.KEY].newValue); refresh(); }
    if (changes[PREF]) {
      const next = Object.assign({}, DEFAULT, changes[PREF].newValue);
      const moved = next.px !== pref.px || next.py !== pref.py;
      const wasVisible = visible();
      pref = next;
      if (visible() !== wasVisible || !root) sync();
      else if (moved && !dragging) { home(); place(); }
    }
  });
  // The reminder notification opens the panel on the page you are looking at.
  chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (!msg || msg.getti !== 'open' || !pet) return;
    setOpen(true);
    respond({ ok: true });
  });

  (async () => {
    try {
      const got = await chrome.storage.local.get([PREF, G.KEY]);
      pref = Object.assign({}, DEFAULT, got[PREF]);
      state = Object.assign(G.fresh(), got[G.KEY]);
      lastN = todayN();
      sync();
      setTimeout(() => { greet().catch(() => {}); }, 1500);
    } catch (e) { if (alive()) console.warn('[Getti] pet failed', e); }
  })();
})();
