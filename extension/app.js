// Getti goals page: today's focus, the year map, the three-level goal tree and the star map.
(function () {
  const G = window.Getti, S = window.Sprites, FX = window.FX, Snd = window.Snd;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  let state = G.fresh();
  const t = (k, ...a) => G.tr(state, k, ...a);
  const pending = new Set();      // goals that just completed and are waiting for their launch animation
  const expandedDone = new Set(); // finished level 2 cards the user re-opened this session
  const done = (g) => G.isDone(state, g) && !pending.has(g.id);
  const ROCKET_SCALE = { 1: 6, 2: 4, 3: 2 };
  const persist = () => { G.save(state); render(); };

  // ---- small pieces ----------------------------------------------------
  function rocketHtml(g) {
    const d = done(g), sc = ROCKET_SCALE[g.level];
    const w = (d ? S.STAR_W : S.ROCKET_W) * sc, h = (d ? S.STAR_H : S.ROCKET_H) * sc;
    return `<span class="slot slot${g.level}"><canvas class="sprite" data-rocket="${g.id}" data-star="${d ? 1 : 0}" width="${w}" height="${h}"></canvas></span>`;
  }

  function gaugeHtml(g) {
    const p = G.progress(state, g), kids = G.kidsOf(state, g.id);
    let label;
    if (kids.length) label = t('byKids', kids.filter((k) => G.isDone(state, k)).length, kids.length);
    else label = g.type === 'count' ? `${g.count}/${g.target}` : (g.count ? '1/1' : '0/1');
    return `<div class="gauge lv${g.level}"><div class="gauge-fill" style="width:${(p * 100).toFixed(1)}%"></div></div>
      <div class="gauge-label"><span>${label}</span><span>${Math.floor(p * 100)}%</span></div>`;
  }

  // Deadline, idle time and pace: the "are you getting closer" feedback.
  function metaHtml(g) {
    if (G.isDone(state, g)) return '';
    const tags = [];
    if (g.due) {
      const n = G.daysBetween(new Date(), G.parseDay(g.due));
      tags.push(n > 0 ? `<span class="tag">${t('dueIn', n)}</span>` : n === 0 ? `<span class="tag warn">${t('dueToday')}</span>` : `<span class="tag warn">${t('overdue', -n)}</span>`);
    }
    if (G.isLeaf(state, g)) {
      const idle = G.idleDays(state, g);
      if (idle >= 14) tags.push(`<span class="tag dim">${t('idle', idle)}</span>`);
      const p = G.pace(state, g);
      if (p) tags.push(p.late ? `<span class="tag warn">${t('paceLate', p.perWeek)}</span>` : `<span class="tag">${t('paceOk', t('fmtDate', p.eta))}</span>`);
    }
    return tags.length ? `<div class="meta">${tags.join('')}</div>` : '';
  }

  function chargeHtml(g) {
    if (!G.isLeaf(state, g)) return '';
    const undo = `<button class="btn tiny ghost" data-act="undo" data-id="${g.id}" title="${t('undo')}" aria-label="${t('undo')}">↩</button>`;
    if (G.isDone(state, g)) return `<div class="charge"><span class="tag-done">★ ${t('done')}</span>${undo}</div>`;
    return `<div class="charge"><button class="btn charge-btn lv${g.level}" data-act="charge" data-id="${g.id}">${g.type === 'count' ? t('chargeCount') : t('chargeOnce')}</button>${g.count > 0 ? undo : ''}</div>`;
  }

  function toolsHtml(g) {
    const pinned = state.focus.ids.includes(g.id);
    const pin = G.isLeaf(state, g) && !G.isDone(state, g)
      ? `<button class="chip ${pinned ? 'on' : ''}" data-act="pin" data-id="${g.id}" title="${pinned ? t('unpin') : t('pin')}">${t('todayTitle')}</button>` : '';
    return `<span class="row-tools">${pin}
      <button class="icon-btn" data-act="up" data-id="${g.id}" title="${t('up')}" aria-label="${t('up')}">↑</button>
      <button class="icon-btn" data-act="down" data-id="${g.id}" title="${t('down')}" aria-label="${t('down')}">↓</button>
      <button class="icon-btn" data-act="edit" data-id="${g.id}" title="${t('edit')}" aria-label="${t('edit')}">✎</button>
      <button class="icon-btn" data-act="del" data-id="${g.id}" title="${t('del')}" aria-label="${t('del')}">✕</button></span>`;
  }

  // ---- goal tree -------------------------------------------------------
  function l3Html(g) {
    return `<li class="l3 ${done(g) ? 'is-done' : ''}" data-goal="${g.id}">
      ${rocketHtml(g)}
      <div class="l3-main"><div class="l3-title"><span>${esc(g.title)}</span>${toolsHtml(g)}</div>${gaugeHtml(g)}${metaHtml(g)}</div>
      ${chargeHtml(g)}
    </li>`;
  }

  function l2Html(g) {
    const kids = G.kidsOf(state, g.id);
    const compact = done(g) && kids.length && !expandedDone.has(g.id);
    const body = compact
      ? `<button class="btn add tiny" data-act="reopen" data-id="${g.id}">${t('expand')} (${kids.length})</button>`
      : `<ul class="l3-list">${kids.map(l3Html).join('')}</ul>
         <button class="btn add tiny" data-act="add" data-level="3" data-parent="${g.id}">${t('add3')}</button>`;
    return `<article class="card l2 ${done(g) ? 'is-done' : ''}" data-goal="${g.id}">
      <div class="l2-head">
        ${rocketHtml(g)}
        <div class="l2-main"><div class="lv-tag lv2">${t('lv2')}</div>
          <h3><span>${esc(g.title)}</span>${toolsHtml(g)}</h3>${gaugeHtml(g)}${metaHtml(g)}</div>
        ${chargeHtml(g)}
      </div>
      ${body}
    </article>`;
  }

  function l1Html(g) {
    const kids = G.kidsOf(state, g.id);
    const closed = state.collapsed.includes(g.id);
    return `<section class="site ${done(g) ? 'is-done' : ''}" data-goal="${g.id}">
      <div class="site-head">
        <div class="pad">${rocketHtml(g)}<div class="pad-base"></div></div>
        <div class="site-main"><div class="lv-tag lv1">${t('lv1')}</div>
          <h2><span>${esc(g.title)}</span>${toolsHtml(g)}</h2>${gaugeHtml(g)}${metaHtml(g)}${chargeHtml(g)}</div>
        ${kids.length ? `<button class="btn tiny ghost fold" data-act="fold" data-id="${g.id}" title="${closed ? t('expand') : t('collapse')}" aria-label="${closed ? t('expand') : t('collapse')}">${closed ? '+' : '−'}</button>` : ''}
      </div>
      ${closed ? '' : `<div class="l2-grid">${kids.map(l2Html).join('')}
        <button class="btn add" data-act="add" data-level="2" data-parent="${g.id}">${t('add2')}</button></div>`}
    </section>`;
  }

  function renderGoals() {
    const tops = state.goals.filter((g) => g.level === 1);
    const root = $('#sites');
    if (!tops.length) {
      root.innerHTML = `<div class="empty card"><h2>${t('emptyTitle', state.year)}</h2>
        <ol class="steps">${t('emptySteps').map((s, i) => `<li><b>${i + 1}</b>${s}</li>`).join('')}</ol>
        <div class="empty-actions"><button class="btn primary" data-act="add" data-level="1">${t('add1')}</button>
        <button class="btn ghost" data-act="demo">${t('loadDemo')}</button></div></div>`;
    } else {
      root.innerHTML = tops.map(l1Html).join('') + `<button class="btn add big" data-act="add" data-level="1">${t('add1')}</button>`;
    }
  }

  // ---- today -----------------------------------------------------------
  function renderToday() {
    const el = $('#today');
    if (!state.goals.length) { el.hidden = true; return; }
    el.hidden = false;
    const now = new Date(), on = G.checked(state, G.dayKey());
    const items = state.focus.ids.map((id) => G.byId(state, id)).filter(Boolean).map((g) => {
      const path = G.ancestors(state, g).reverse().map((a) => esc(a.title)).join(' › ');
      return `<div class="focus-item ${G.isDone(state, g) ? 'is-done' : ''}">
        <div class="focus-path">${path || t(`lv${g.level}`)}</div>
        <div class="focus-title">${esc(g.title)}</div>
        ${gaugeHtml(g)}
        <div class="focus-actions">${chargeHtml(g)}<button class="icon-btn" data-act="pin" data-id="${g.id}" title="${t('unpin')}" aria-label="${t('unpin')}">✕</button></div>
      </div>`;
    });
    if (items.length < 3) items.push(`<button class="btn add focus-add" data-act="pick">${t('pickOne')}</button>`);
    el.innerHTML = `<div class="today-head"><h2>${t('todayTitle')} · ${t('fmtDate', now)} ${t('weekdays')[now.getDay()]}</h2>
      <span class="checkin ${on ? 'on' : ''}">${on ? `✓ ${t('checkedIn')}` : t('notYet')}</span></div>
      <div class="focus-grid">${items.join('')}</div>`;
  }

  // ---- year map --------------------------------------------------------
  function renderMap() {
    const el = $('#yearmap');
    if (!state.goals.length) { el.hidden = true; return; }
    el.hidden = false;
    const { start, end } = G.mapRange(state);
    const today = new Date(), todayKey = G.dayKey(today);
    const lead = (start.getDay() + 6) % 7; // weeks start on Monday
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<i class="cell blank"></i>');
    const months = [];
    const total = G.daysBetween(start, end) + 1;
    for (let i = 0; i < total; i++) {
      const d = G.addDays(start, i), k = G.dayKey(d);
      if (d.getDate() === 1) months.push({ col: Math.floor((i + lead) / 7), label: t('months')[d.getMonth()] });
      const n = state.days[k] ? state.days[k].n : 0;
      const lv = n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4;
      const cls = k === todayKey ? 'now' : k > todayKey ? 'future' : '';
      cells.push(`<i class="cell l${lv} ${cls}" title="${t('cellTip', t('fmtDate', d), n)}"></i>`);
    }
    const st = G.streak(state), ys = G.yearStats(state);
    const yearStart = new Date(state.year, 0, 1);
    const sub = today < yearStart
      ? t('prep', G.daysBetween(today, yearStart))
      : t('dayOf', Math.min(G.daysBetween(yearStart, today) + 1, G.daysBetween(yearStart, end) + 1), G.daysBetween(yearStart, end) + 1);
    el.innerHTML = `<div class="map-head"><h2>${t('mapTitle', state.year)}</h2><span class="map-sub">${sub}</span></div>
      <div class="map-body">
        <div class="map-scroll"><div class="map-months">${months.map((m) => `<span style="left:${m.col * 14}px">${m.label}</span>`).join('')}</div>
          <div class="map-grid">${cells.join('')}</div></div>
        <div class="map-stats">
          <div class="mstat big" title="${t('streakHint')}"><b>${st.cur}</b><span>${t('streakL')} · ${t('days')}</span></div>
          <div class="mstat"><b>${st.best}</b><span>${t('bestL')}</span></div>
          <div class="mstat"><b>${ys.daysOn}</b><span>${t('daysOnL')}</span></div>
          <div class="mstat"><b>${ys.total}</b><span>${t('totalL')}</span></div>
        </div>
      </div>`;
  }

  // ---- compass, rollover, stars ----------------------------------------
  function renderCompass() {
    const c = state.compass, el = $('#compass');
    el.innerHTML = c.toward || c.refuse
      ? `<button class="compass-btn" data-act="compass">
          ${c.toward ? `<span><b class="to">${t('compassToward')}</b>${esc(c.toward)}</span>` : ''}
          ${c.refuse ? `<span><b class="no">${t('compassRefuse')}</b>${esc(c.refuse)}</span>` : ''}</button>`
      : `<button class="compass-btn unset" data-act="compass">${t('compassEmpty')}</button>`;
  }

  function renderRollover() {
    const el = $('#rollover');
    el.hidden = !G.needsRollover(state);
    if (el.hidden) return;
    el.innerHTML = `<h2>${t('rollTitle', state.year)}</h2><p>${t('rollBody')}</p>
      <div class="empty-actions"><button class="btn ghost" data-act="summary">${t('summary')}</button>
      <button class="btn primary" data-act="newyear">${t('newYear', state.year)}</button></div>`;
  }

  function renderStars() {
    const el = $('#stars');
    const stars = state.goals.filter((g) => g.doneAt && !pending.has(g.id)).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1));
    if (!state.goals.length && !state.archive.length) { el.hidden = true; return; }
    el.hidden = false;
    const chip = (s) => `<span class="star-chip"><canvas class="sprite" data-starlv="${s.level}" width="${S.STAR_W * 2}" height="${S.STAR_H * 2}"></canvas>
      <span>${esc(s.title)}</span><em>${t('fmtDate', G.parseDay(s.doneAt))}</em></span>`;
    const past = state.archive.slice().reverse().map((a) => `<div class="archive"><h3>${t('archiveLine', a)}</h3>
      <div class="star-list">${a.stars.map(chip).join('')}</div></div>`).join('');
    el.innerHTML = `<h2>${t('starsTitle')}</h2>
      ${stars.length ? `<div class="star-list">${stars.map(chip).join('')}</div>` : `<p class="muted">${t('starsEmpty')}</p>`}${past}`;
  }

  // ---- render ----------------------------------------------------------
  function render() {
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    $('#tagline').textContent = t('tagline', state.year);
    $('#lblToday').textContent = t('today');
    $('#lblStreak').textContent = t('streakL');
    $('#lblLaunched').textContent = t('launched');
    $('#btnMenu').textContent = t('menu');
    $('#statToday').textContent = state.days[G.dayKey()] ? state.days[G.dayKey()].n : 0;
    $('#statStreak').textContent = G.streak(state).cur;
    $('#statLaunched').textContent = state.goals.filter(done).length + state.archive.reduce((n, a) => n + a.stars.length, 0);
    renderCompass();
    renderRollover();
    renderToday();
    renderMap();
    renderGoals();
    renderStars();
    $$('canvas[data-rocket]').forEach((c) => {
      const g = G.byId(state, c.dataset.rocket), ctx = c.getContext('2d'), sc = ROCKET_SCALE[g.level];
      if (c.dataset.star === '1') S.drawStar(ctx, sc, g.level);
      else S.drawRocket(ctx, sc, g.level, pending.has(g.id) ? 1 : G.progress(state, g));
    });
    $$('canvas[data-starlv]').forEach((c) => S.drawStar(c.getContext('2d'), 2, Number(c.dataset.starlv)));
  }

  // ---- feedback --------------------------------------------------------
  function floatText(x, y, text, cls) {
    const el = document.createElement('div');
    el.className = `float ${cls || ''}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    $('#floaters').appendChild(el);
    el.addEventListener('animationend', () => el.remove());
  }

  let combo = 0, comboAt = 0;
  function clickFeedback(rect, g) {
    const now = Date.now();
    combo = now - comboAt < 1800 ? combo + 1 : 0;
    comboAt = now;
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    FX.confetti(x, y, 26 + Math.min(combo, 6) * 6);
    FX.firework(x + (Math.random() - 0.5) * 240, Math.max(60, y - 140 - Math.random() * 120), 0.8, 6);
    Snd.blip(combo);
    floatText(x, y - 24, g.type === 'count' ? `+1  ${g.count}/${g.target}` : '+1', `lv${g.level}`);
    if (combo >= 2) floatText(x, y - 64, `COMBO ×${combo + 1}`, 'combo');
    [g, ...G.ancestors(state, g)].forEach((a) => {
      const c = $(`canvas[data-rocket="${a.id}"]`);
      if (c) { c.classList.remove('pulse'); void c.offsetWidth; c.classList.add('pulse'); }
    });
    Dog.cheer(pick(t('cheers')));
  }

  function showBanner(line1, line2, ms) {
    const b = $('#banner');
    $('.banner-line1', b).textContent = line1;
    $('.banner-line2', b).textContent = line2;
    b.hidden = false;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    return wait(ms).then(() => { b.hidden = true; });
  }

  // Fly the goal's rocket off the top of the screen, then celebrate.
  function launch(id) {
    const g = G.byId(state, id);
    if (!g) { pending.delete(id); render(); return Promise.resolve(); }
    const src = $(`canvas[data-rocket="${id}"]`);
    const scale = { 1: 10, 2: 7, 3: 5 }[g.level];
    const fly = document.createElement('canvas');
    fly.className = 'sprite fly';
    fly.width = S.ROCKET_W * scale;
    fly.height = S.ROCKET_H * scale;
    S.drawRocket(fly.getContext('2d'), scale, g.level, 1);
    // Start from the goal's own rocket when it is on screen, otherwise from the bottom of the window.
    let x0 = window.innerWidth / 2 - fly.width / 2, y = window.innerHeight - fly.height - 50;
    const r = src ? src.getBoundingClientRect() : null;
    if (r && r.width && r.bottom > 0) {
      x0 = r.left + r.width / 2 - fly.width / 2;
      y = Math.min(r.bottom, window.innerHeight) - fly.height;
      src.style.visibility = 'hidden';
    }
    fly.style.left = `${x0}px`;
    fly.style.top = `${y}px`;
    document.body.appendChild(fly);
    Snd.launch();
    Dog.cheer(t('liftoff'), true);
    if (g.level === 1) document.body.classList.add('shake');

    return new Promise((resolve) => {
      let frame = 0, v = 0;
      const power = g.level === 1 ? 5 : g.level === 2 ? 3 : 2;
      (function step() {
        frame++;
        let dx = 0;
        if (frame < 34) dx = (frame % 2 ? 1 : -1) * 3; // ignition shake
        else { v += 0.9; y -= v; }
        fly.style.top = `${y}px`;
        fly.style.left = `${x0 + dx}px`;
        FX.flame(x0 + fly.width / 2, y + fly.height - 4, power);
        if (y + fly.height > -40) requestAnimationFrame(step);
        else { fly.remove(); resolve(); }
      })();
    }).then(() => {
      document.body.classList.remove('shake');
      const n = { 1: 14, 2: 7, 3: 3 }[g.level];
      for (let i = 0; i < n; i++) {
        FX.firework(60 + Math.random() * (window.innerWidth - 120), 60 + Math.random() * window.innerHeight * 0.5,
          g.level === 1 ? 1.6 : g.level === 2 ? 1.3 : 1, i * 7);
      }
      FX.rain({ 1: 220, 2: 110, 3: 50 }[g.level]);
      Snd.fanfare(g.level === 1);
      pending.delete(id);
      render();
      return showBanner(t(`ban${g.level}`), g.title, { 1: 2600, 2: 1700, 3: 1100 }[g.level]);
    });
  }

  // First charge of the day: the daily check-in.
  function dayCelebrate(n) {
    const big = [7, 30, 50, 100, 200, 300, 365].includes(n);
    FX.rain(big ? 240 : 60);
    Snd.fanfare(big);
    const cell = $('.cell.now');
    if (cell) cell.classList.add('pulse');
    return showBanner(big ? t('milestone', n) : `✓ ${t('dayBanner')}`, big ? t('dayBanner') : t('dayBannerSub', n), big ? 2400 : 1300);
  }

  let chain = Promise.resolve();

  // ---- actions ---------------------------------------------------------
  function doCharge(id, btn) {
    const rect = btn.getBoundingClientRect();
    const res = G.charge(state, id);
    if (!res) return;
    res.launched.forEach((x) => pending.add(x));
    G.save(state);
    render();
    clickFeedback(rect, res.goal);
    res.launched.forEach((x) => { chain = chain.then(() => launch(x)); });
    if (res.firstToday) chain = chain.then(() => dayCelebrate(res.streak));
  }

  function togglePin(id) {
    const ids = state.focus.ids, i = ids.indexOf(id);
    if (i >= 0) ids.splice(i, 1);
    else if (ids.length >= 3) { Dog.say(t('focusFull')); return; }
    else ids.push(id);
    state.focus.date = G.dayKey();
    persist();
  }

  // ---- dialogs ---------------------------------------------------------
  let editing = null; // { id } when editing a goal, { level, parentId } when adding one
  function openDialog(html) {
    $('#dialog').innerHTML = html;
    $('#modal').hidden = false;
    const first = $('#dialog input, #dialog select, #dialog button');
    if (first) first.focus();
  }
  function closeDialog() { $('#modal').hidden = true; $('#dialog').innerHTML = ''; editing = null; }

  function openGoalForm(ctx) {
    const g = ctx.id ? G.byId(state, ctx.id) : null;
    const level = g ? g.level : ctx.level;
    const hasKids = g ? !G.isLeaf(state, g) : false;
    const parents = state.goals.filter((x) => x.level === level - 1);
    const parentId = g ? g.parentId : ctx.parentId;
    const type = g ? g.type : 'once';
    openDialog(`<form id="goalForm" autocomplete="off">
      <h3>${g ? t('editGoal') : t('newGoal', level)}</h3>
      <label><span>${t('fName')}</span><input id="fTitle" type="text" maxlength="60" required value="${g ? esc(g.title) : ''}"></label>
      ${level > 1 ? `<label><span>${t('fParent')}</span><select id="fParent">${parents.map((p) => `<option value="${p.id}" ${p.id === parentId ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</select></label>` : ''}
      ${hasKids ? '' : `<div class="field"><span class="label">${t('fType')}</span>
        <div class="seg">
          <label><input type="radio" name="type" value="once" ${type === 'once' ? 'checked' : ''}><span>${t('tOnce')}</span></label>
          <label><input type="radio" name="type" value="count" ${type === 'count' ? 'checked' : ''}><span>${t('tCount')}</span></label>
        </div>
        <label id="fTargetWrap" ${type === 'count' ? '' : 'hidden'}><span>${t('fTarget')}</span>
          <input id="fTarget" type="number" min="2" max="9999" value="${g && g.type === 'count' ? g.target : 10}"></label></div>`}
      <label><span>${t('fDue')}</span><input id="fDue" type="date" value="${g && g.due ? g.due : ''}"></label>
      <p class="hint">${hasKids ? t('hintKids') : level < 3 ? t('hintLeaf') : ''}</p>
      <div class="dialog-actions"><button type="button" class="btn ghost" data-act="close">${t('cancel')}</button>
        <button type="submit" class="btn primary">${t('save')}</button></div>
    </form>`);
    editing = ctx;
  }

  function submitGoalForm() {
    const title = $('#fTitle').value.trim();
    if (!title || !editing) return;
    const typeEl = $('input[name="type"]:checked');
    const type = typeEl ? typeEl.value : 'once';
    const target = type === 'count' ? Math.max(2, Math.min(9999, parseInt($('#fTarget').value, 10) || 2)) : 1;
    const due = $('#fDue').value || '';
    const parentEl = $('#fParent');
    let hint = '';
    if (editing.id) {
      const g = G.byId(state, editing.id);
      g.title = title;
      if (parentEl) g.parentId = parentEl.value;
      if (typeEl) { g.type = type; g.target = target; g.count = Math.min(g.count, target); }
      if (due) g.due = due; else delete g.due;
    } else {
      const g = { id: G.uid(), level: editing.level, parentId: parentEl ? parentEl.value : null, title, type, target, count: 0, createdAt: G.dayKey() };
      if (due) g.due = due;
      state.goals.push(g);
      // A goal that gains its first sub-goal is now charged by it, so it leaves today's focus.
      state.focus.ids = state.focus.ids.filter((id) => id !== g.parentId);
      if (g.level === 1 && state.goals.length === 1) hint = t('tipSplit');
      else if (!state.focus.ids.length) hint = t('tipPick');
    }
    G.syncDone(state);
    closeDialog();
    persist();
    if (hint) Dog.say(hint, 4000);
  }

  function openPicker() {
    const leaves = G.openLeaves(state).filter((g) => !state.focus.ids.includes(g.id));
    const rows = leaves.map((g) => {
      const path = G.ancestors(state, g).reverse().map((a) => esc(a.title)).join(' › ');
      return `<button class="pick-row" data-act="choose" data-id="${g.id}"><small>${path || t(`lv${g.level}`)}</small><span>${esc(g.title)}</span>
        <em>${g.type === 'count' ? `${g.count}/${g.target}` : ''}</em></button>`;
    }).join('');
    openDialog(`<h3>${t('pickTitle')}</h3><div class="pick-list">${rows || `<p class="hint">${t('pickEmpty')}</p>`}</div>
      <div class="dialog-actions"><button class="btn ghost" data-act="close">${t('close')}</button></div>`);
  }

  function openCompass() {
    openDialog(`<form id="compassForm" autocomplete="off"><h3>${t('compassTitle')}</h3>
      <label><span>${t('compassToward')}</span><input id="cToward" type="text" maxlength="80" placeholder="${t('compassTowardPh')}" value="${esc(state.compass.toward)}"></label>
      <label><span>${t('compassRefuse')}</span><input id="cRefuse" type="text" maxlength="80" placeholder="${t('compassRefusePh')}" value="${esc(state.compass.refuse)}"></label>
      <div class="dialog-actions"><button type="button" class="btn ghost" data-act="close">${t('cancel')}</button>
        <button type="submit" class="btn primary">${t('save')}</button></div></form>`);
  }

  // Page-bubble preferences live under their own key so they never race with goal saves.
  const BUBBLE = 'getti.bubble';
  let bubble = { on: true, off: [] };
  function saveBubble() { chrome.storage.local.set({ [BUBBLE]: bubble }); openMenu(); }
  if (G.hasChrome) {
    chrome.storage.local.get(BUBBLE).then((got) => { bubble = Object.assign(bubble, got[BUBBLE]); });
    chrome.storage.onChanged.addListener((ch) => { if (ch[BUBBLE]) bubble = Object.assign({ on: true, off: [] }, ch[BUBBLE].newValue); });
  }

  function openMenu() {
    const hours = Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${state.remind.hour === h ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('');
    openDialog(`<h3>${t('menu')}</h3>
      <div class="set-row"><span>${t('setLang')}</span><button class="btn small" data-act="lang">${state.lang === 'zh' ? 'English' : '中文'}</button></div>
      <div class="set-row"><span>${t('setSound')}</span><button class="btn small" data-act="sound">${state.muted ? t('off') : t('on')}</button></div>
      ${G.hasChrome ? `<div class="set-row"><span>${t('setRemind')}</span><button class="btn small" data-act="remind">${state.remind.on ? t('on') : t('off')}</button></div>
      <div class="set-row"><span>${t('setRemindAt')}</span><select id="remindHour">${hours}</select></div>
      <p class="hint">${t('setRemindNote')}</p>
      <div class="set-row"><span>${t('setBubble')}</span><button class="btn small" data-act="bubble">${bubble.on ? t('on') : t('off')}</button></div>
      ${bubble.off.length ? `<div class="set-row"><span>${t('setBubbleSites', bubble.off.length)}</span><button class="btn small" data-act="bubbleAll">${t('setBubbleRestore')}</button></div>` : ''}` : ''}
      <div class="set-group"><button class="btn small" data-act="summary">${t('summary')}</button>
        <button class="btn small" data-act="export">${t('exportData')}</button>
        <button class="btn small" data-act="import">${t('importData')}</button></div>
      <div class="set-group"><button class="btn small ghost" data-act="newyear">${t('newYear', state.year)}</button></div>
      <div class="dialog-actions"><button class="btn ghost" data-act="close">${t('close')}</button></div>`);
  }

  function exportData() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    a.download = `getti-backup-${G.dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function importData(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!data || !Array.isArray(data.goals) || typeof data.days !== 'object') throw new Error('shape');
        state = Object.assign(G.fresh(), data);
        closeDialog();
        persist();
        Dog.say(t('importOk'));
      } catch (e) { Dog.say(t('importBad'), 4000); }
    };
    reader.readAsText(file);
  }

  // ---- year in review poster -------------------------------------------
  const drawPoster = (c) => window.Poster.draw(c, state);
  function openSummary() {
    openDialog(`<h3>${t('summary')}</h3><canvas id="poster" width="1080" height="1350"></canvas>
      <div class="dialog-actions"><button class="btn ghost" data-act="close">${t('close')}</button>
      <button class="btn primary" data-act="savepng">${t('savePng')}</button></div>`);
    const draw = () => { const c = $('#poster'); if (c) drawPoster(c); };
    (document.fonts && document.fonts.load ? document.fonts.load('48px "Fusion Pixel"') : Promise.resolve()).then(draw, draw);
  }
  function savePoster() {
    $('#poster').toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `getti-${state.year}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  }

  // ---- Getti the dog ---------------------------------------------------
  const Dog = (function () {
    const el = $('#dog'), cv = $('#dogCanvas'), ctx = cv.getContext('2d'), bubble = $('#bubble');
    const SC = 3, W = S.DOG.w * SC;
    let x = 80, dir = 1, mode = 'sit', until = 0, frame = 0, tickN = 0, bubbleTimer = 0;

    function draw() {
      const sprite = mode === 'walk' ? S.DOG.side[frame % 2] : (tickN % 22 === 0 ? S.DOG.blink : S.DOG.front);
      S.drawBlob(ctx, sprite, SC);
      cv.style.transform = mode === 'walk' && dir < 0 ? 'scaleX(-1)' : '';
      el.style.left = `${Math.round(x)}px`;
    }
    function tick() {
      tickN++;
      const now = Date.now();
      if (now > until) {
        if (mode === 'walk') { mode = 'sit'; until = now + 2500 + Math.random() * 4000; }
        else { mode = 'walk'; dir = Math.random() < 0.5 ? -1 : 1; until = now + 2000 + Math.random() * 4000; }
      }
      if (mode === 'walk') {
        frame++;
        x += dir * 6;
        const max = window.innerWidth - W - 16;
        if (x < 16) { x = 16; dir = 1; }
        if (x > max) { x = max; dir = -1; }
      }
      draw();
    }
    function say(text, ms) {
      bubble.textContent = text;
      bubble.classList.toggle('flip', x > window.innerWidth - 420);
      bubble.hidden = false;
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(() => { bubble.hidden = true; }, ms || 2600);
    }
    function cheer(text, big) {
      mode = 'sit';
      until = Date.now() + 1400;
      el.classList.remove('jump', 'jump-big'); void el.offsetWidth;
      el.classList.add(big ? 'jump-big' : 'jump');
      say(text, 1500);
      draw();
    }
    cv.addEventListener('click', () => { Snd.blip(3); cheer(t('pet')); });
    setInterval(tick, 170);
    draw();
    return { say, cheer };
  })();

  const greet = (absent) => G.greeting(state, absent);

  // ---- background stars ------------------------------------------------
  function drawSky() {
    const c = $('#bg'), px = 4;
    c.width = Math.ceil(window.innerWidth / px);
    c.height = Math.ceil(window.innerHeight / px);
    const ctx = c.getContext('2d');
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 150; i++) {
      ctx.fillStyle = ['#ffffff', '#8ea0ff', '#ffe9a8', '#5b659c'][Math.floor(rnd() * 4)];
      ctx.globalAlpha = 0.35 + rnd() * 0.65;
      ctx.fillRect(Math.floor(rnd() * c.width), Math.floor(rnd() * c.height), 1, 1);
    }
  }

  // ---- wiring ----------------------------------------------------------
  const actions = {
    charge: (b) => doCharge(b.dataset.id, b),
    undo: (b) => { if (G.undo(state, b.dataset.id)) { Snd.pop(); persist(); } },
    edit: (b) => openGoalForm({ id: b.dataset.id }),
    add: (b) => openGoalForm({ level: Number(b.dataset.level), parentId: b.dataset.parent || null }),
    del: (b) => {
      const g = G.byId(state, b.dataset.id), n = G.descendants(state, g.id).length;
      if (window.confirm(t('delConfirm', g.title, n))) { G.removeGoal(state, g.id); persist(); }
    },
    up: (b) => { G.move(state, b.dataset.id, -1); persist(); },
    down: (b) => { G.move(state, b.dataset.id, 1); persist(); },
    fold: (b) => {
      const i = state.collapsed.indexOf(b.dataset.id);
      if (i >= 0) state.collapsed.splice(i, 1); else state.collapsed.push(b.dataset.id);
      persist();
    },
    reopen: (b) => { expandedDone.add(b.dataset.id); render(); },
    demo: () => { G.loadDemo(state); persist(); Dog.say(t('hello')); },
    pin: (b) => togglePin(b.dataset.id),
    pick: () => openPicker(),
    choose: (b) => { const id = b.dataset.id; closeDialog(); togglePin(id); },
    compass: () => openCompass(),
    menu: () => openMenu(),
    close: () => closeDialog(),
    lang: () => { state.lang = state.lang === 'zh' ? 'en' : 'zh'; persist(); openMenu(); },
    sound: () => { state.muted = !state.muted; Snd.setMuted(state.muted); persist(); openMenu(); },
    remind: () => { state.remind.on = !state.remind.on; persist(); openMenu(); },
    bubble: () => { bubble.on = !bubble.on; saveBubble(); },
    bubbleAll: () => { bubble.off = []; saveBubble(); },
    export: () => exportData(),
    import: () => $('#importFile').click(),
    summary: () => openSummary(),
    savepng: () => savePoster(),
    newyear: () => {
      if (!window.confirm(t('newYearConfirm', state.year))) return;
      G.archiveYear(state);
      closeDialog();
      persist();
    },
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b && actions[b.dataset.act]) actions[b.dataset.act](b);
    else if (e.target.id === 'modal') closeDialog();
  });
  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'goalForm') submitGoalForm();
    else if (e.target.id === 'compassForm') {
      state.compass = { toward: $('#cToward').value.trim(), refuse: $('#cRefuse').value.trim() };
      closeDialog();
      persist();
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.name === 'type') $('#fTargetWrap').hidden = e.target.value !== 'count';
    else if (e.target.id === 'remindHour') { state.remind.hour = Number(e.target.value); G.save(state); }
    else if (e.target.id === 'importFile' && e.target.files[0]) { importData(e.target.files[0]); e.target.value = ''; }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeDialog(); });
  window.addEventListener('resize', drawSky);

  G.onExternalChange((next) => { state = next; Snd.setMuted(state.muted); render(); });
  // A tab left open past midnight moves on to the new day.
  let shownDay = G.dayKey();
  setInterval(() => {
    if (G.dayKey() === shownDay) return;
    shownDay = G.dayKey();
    G.rollFocus(state);
    persist();
  }, 60000);

  G.load().then((s) => {
    state = s;
    const today = G.dayKey();
    const absent = state.lastOpen ? G.daysBetween(G.parseDay(state.lastOpen), new Date()) : 0;
    const rolled = G.rollFocus(state);
    if (rolled || state.lastOpen !== today) { state.lastOpen = today; G.save(state); }
    Snd.setMuted(state.muted);
    S.drawBlob($('#brandDog').getContext('2d'), S.DOG.front, 2);
    drawSky();
    render();
    setTimeout(() => Dog.say(greet(absent), 4500), 600);
  });
})();
