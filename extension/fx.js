// Pixel particles (confetti, fireworks, rocket exhaust) and 8-bit sounds.
(function () {
  const COLORS = ['#ffcc33', '#ff6fae', '#3fd0ff', '#7dff8a', '#ff5a3c', '#ffffff', '#b98cff'];
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // One particle layer per canvas: the goals page and the panel use #fx, the page pet makes its own.
  function makeFX(canvas) {
  const ctx = canvas.getContext('2d');
  let parts = [];
  let running = false;

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  function add(p) {
    parts.push(p);
    if (!running) { running = true; requestAnimationFrame(tick); }
  }

  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const next = [];
    for (const p of parts) {
      p.life++;
      if (p.delay > 0) { p.delay--; next.push(p); continue; }
      p.vy += p.g;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.x += p.vx;
      p.y += p.vy;
      if (p.life > p.max || p.y > canvas.height + 20) continue;
      const fade = p.life / p.max;
      if (fade > 0.75 && p.life % 2) { next.push(p); continue; } // blink out instead of alpha fade
      let w = p.size, h = p.size;
      if (p.kind === 'c') { // confetti flutters between wide and thin
        w = (Math.floor(p.life / 4) + p.seed) % 2 ? p.size : p.size / 2;
        h = p.size * 1.5 - w / 2;
      }
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x / 2) * 2, Math.round(p.y / 2) * 2, w, h);
      next.push(p);
    }
    parts = next;
    if (parts.length) requestAnimationFrame(tick);
    else { running = false; ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }

  // Burst of confetti from a point (button clicks).
  function confetti(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(-Math.PI, 0), s = rand(3, 11);
      add({ kind: 'c', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, g: 0.35, drag: 0.98,
        life: 0, max: rand(50, 90), color: pick(COLORS), size: pick([6, 8]), seed: i, delay: 0 });
    }
  }

  // Ribbons falling from the top of the screen (goal launches).
  function rain(n) {
    for (let i = 0; i < n; i++) {
      add({ kind: 'c', x: rand(0, canvas.width), y: rand(-200, -10), vx: rand(-1.5, 1.5), vy: rand(2, 5), g: 0.03, drag: 1,
        life: 0, max: rand(160, 260), color: pick(COLORS), size: pick([6, 8, 10]), seed: i, delay: Math.floor(rand(0, 50)) });
    }
  }

  function firework(x, y, size, delay) {
    const color = pick(COLORS), color2 = pick(COLORS);
    const n = Math.floor(18 * size + 10);
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n, s = rand(2.5, 5) * size;
      add({ kind: 's', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 0.06, drag: 0.96,
        life: 0, max: rand(40, 64), color: i % 2 ? color : color2, size: size > 1.2 ? 6 : 4, seed: i, delay: delay || 0 });
    }
  }

  function flame(x, y, power) {
    for (let i = 0; i < power; i++) {
      add({ kind: 's', x: x + rand(-6, 6) * power * 0.4, y, vx: rand(-1.2, 1.2), vy: rand(2, 6), g: 0.05, drag: 0.97,
        life: 0, max: rand(14, 30), color: pick(['#ffcc33', '#ff8a2a', '#ff5a3c', '#ffffff', '#9aa3c7']), size: pick([4, 6, 8]), seed: i, delay: 0 });
    }
  }

  return { confetti, rain, firework, flame };
  }

  // ---- sound -----------------------------------------------------------
  let audio = null;
  let muted = false;
  function tone(freq, start, dur, type, vol) {
    if (muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = type || 'square';
      o.frequency.value = freq;
      const t = audio.currentTime + start;
      g.gain.setValueAtTime(vol || 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + dur);
    } catch (e) { /* audio unavailable */ }
  }
  const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568];
  const Snd = {
    setMuted(m) { muted = m; },
    blip(step) { // pitch climbs with the combo
      const f = SCALE[Math.min(step, SCALE.length - 1)];
      tone(f, 0, 0.09); tone(f * 1.5, 0.07, 0.12);
    },
    launch() {
      for (let i = 0; i < 14; i++) tone(110 + i * 45, i * 0.05, 0.09, 'sawtooth', 0.04);
    },
    fanfare(big) {
      const notes = big ? [523, 659, 784, 1047, 784, 1047, 1319] : [659, 784, 1047];
      notes.forEach((f, i) => tone(f, i * 0.11, 0.2));
    },
    pop() { tone(180, 0, 0.12, 'triangle', 0.08); },
  };

  window.makeFX = makeFX;
  const own = document.getElementById('fx');
  if (own) window.FX = makeFX(own);
  window.Snd = Snd;
})();
