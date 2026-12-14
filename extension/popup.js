// The panel: set, track and charge goals without leaving the page you are on.
// Runs as the toolbar popup and, inside an iframe, next to the page pet.
(function () {
  const G = window.Getti, S = window.Sprites, FX = window.FX, Snd = window.Snd;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const framed = window.parent !== window;
  const tell = (msg) => { if (framed) window.parent.postMessage(Object.assign({ getti: true }, msg), '*'); };
  const PREF = 'getti.bubble';
  const PREF_DEFAULT = { on: true, off: [], walk: true };

  let state = G.fresh();
  let pref = Object.assign({}, PREF_DEFAULT);
  let tab = 'today';
  let sheet = null;   // { kind: 'goal' | 'pick' | 'compass' | 'poster', ... } replaces the tab while open
  let openRow = '';   // goal whose tools are showing
  let armed = '';     // destructive action waiting for its second tap
  const t = (k, ...a) => G.tr(state, k, ...a);
  const persist = () => { G.save(state); render(); };
  const savePref = () => { if (G.hasChrome) chrome.storage.local.set({ [PREF]: pref }); render(); };

  // ---- pieces ----------------------------------------------------------
  const ROCKET_SCALE = { 1: 2, 2: 2, 3: 1 };
  function rocketHtml(g) {
    const d = G.isDone(state, g), sc = d ? 2 : ROCKET_SCALE[g.level];
    const w = (d ? S.STAR_W : S.ROCKET_W) * sc, h = (d ? S.STAR_H : S.ROCKET_H) * sc;
    return `<span class="g-rocket"><canvas class="sprite" data-rocket="${g.id}" data-star="${d ? 1 : 0}" width="${w}" height="${h}"></canvas></span>`;
  }
  function gaugeHtml(g) {
    const p = G.progress(state, g), kids = G.kidsOf(state, g.id);
    let label;
    if (kids.length) label = t('byKids', kids.filter((k) => G.isDone(state, k)).length, kids.length);
    else label = g.type === 'count' ? `${g.count}/${g.target}` : (g.count ? '1/1' : '0/1');
    return `<div class="gauge lv${g.level}"><div class="gauge-fill" style="width:${(p * 100).toFixed(1)}%"></div></div>
      <div class="gauge-label"><span>${label}</span><span>${Math.floor(p * 100)}%</span></div>`;
  }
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
    if (!G.isLeaf(state, g)) return '<span></span>';
    if (G.isDone(state, g)) return `<div class="charge"><span class="tag-done">★</span></div>`;
    return `<div class="charge"><button class="btn charge-btn lv${g.level}" data-act="charge" data-id="${g.id}">${g.type === 'count' ? '+1' : t('chargeOnce')}</button></div>`;
  }
  function toolsHtml(g) {
    const leaf = G.isLeaf(state, g), isDone = G.isDone(state, g), pinned = state.focus.ids.includes(g.id);
    const chip = (act, label, cls) => `<button class="chip ${cls || ''}" data-act="${act}" data-id="${g.id}">${label}</button>`;
    const delKey = `del:${g.id}`;
    return `<div class="g-tools">
      ${leaf && !isDone ? chip('pin', pinned ? t('unpin') : t('pin'), pinned ? 'on' : '') : ''}
      ${g.level < 3 ? `<button class="chip" data-act="add" data-level="${g.level + 1}" data-parent="${g.id}">${t('addSub')}</button>` : ''}
      ${chip('edit', t('edit'))}
      ${leaf && g.count > 0 ? chip('undo', `↩ ${t('undo')}`) : ''}
      ${chip('up', '↑')}${chip('down', '↓')}
      ${chip('del', armed === delKey ? t('sure') : t('del'), `danger ${armed === delKey ? 'arm' : ''}`)}
    </div>`;
  }
  // One goal row. withPath shows where the goal sits (used outside the tree).
  function rowHtml(g, withPath) {
    const path = withPath ? G.ancestors(state, g).reverse().map((a) => esc(a.title)).join(' › ') : '';
    return `<div class="g-row lv${g.level} ${G.isDone(state, g) ? 'is-done' : ''}">
      ${rocketHtml(g)}
      <button class="g-main" data-act="row" data-id="${g.id}" aria-expanded="${openRow === g.id}">
        ${path ? `<div class="g-path">${path}</div>` : ''}
        <div class="g-title">${esc(g.title)}</div>${gaugeHtml(g)}${metaHtml(g)}</button>
      ${chargeHtml(g)}
    </div>${openRow === g.id ? toolsHtml(g) : ''}`;
  }
  function quickHtml() {
    return `<form class="p-quick" id="quick" autocomplete="off">
      <input id="qTitle" type="text" maxlength="60" placeholder="${t('quickPh')}" aria-label="${t('quickPh')}">
      <button class="btn small primary" type="submit">${t('quickAdd')}</button></form>`;
  }

  // ---- tabs ------------------------------------------------------------
  function todayHtml() {
    if (!state.goals.length) {
      return `<div class="p-empty"><h3>${t('emptyTitle', state.year)}</h3>
        <ol class="steps">${t('emptySteps').map((s, i) => `<li><b>${i + 1}</b>${s}</li>`).join('')}</ol>
        ${quickHtml()}
        <button class="btn small ghost" data-act="demo">${t('loadDemo')}</button></div>`;
    }
    const focus = state.focus.ids.map((id) => G.byId(state, id)).filter(Boolean);
    const out = [];
    if (G.needsRollover(state)) out.push(rollHtml());
    if (focus.length) out.push(`<div class="p-label">${t('todayTitle')} · ${t('fmtDate', new Date())} ${t('weekdays')[new Date().getDay()]}</div>`, ...focus.map((g) => rowHtml(g, true)));
    if (focus.length < 3) out.push(`<button class="btn add small" data-act="pick">${t('pickOne')}</button>`);
    if (!focus.length) {
      const open = G.openLeaves(state).sort((a, b) => ((b.lastAt || '') > (a.lastAt || '') ? 1 : -1)).slice(0, 4);
      if (open.length) out.push(`<div class="p-label">${t('popupOther')}</div>`, ...open.map((g) => rowHtml(g, true)));
    }
    const idle = G.neglected(state).find((g) => !state.focus.ids.includes(g.id));
    if (idle) out.push(`<p class="p-warn">${esc(t('helloIdle', idle.title, G.idleDays(state, idle)))}</p>`);
    return out.join('');
  }

  function treeHtml(g) {
    const kids = G.kidsOf(state, g.id), closed = state.collapsed.includes(g.id);
    const fold = kids.length ? `<button class="g-fold" data-act="fold" data-id="${g.id}" aria-label="${closed ? t('expand') : t('collapse')}">${closed ? `▸ ${t('expand')} (${kids.length})` : `▾ ${t('collapse')}`}</button>` : '';
    return `${rowHtml(g)}${fold}${kids.length && !closed ? `<div class="g-kids">${kids.map(treeHtml).join('')}</div>` : ''}`;
  }
  function goalsHtml() {
    const tops = state.goals.filter((g) => g.level === 1);
    return `${tops.length ? tops.map(treeHtml).join('') : `<p class="p-hint">${t('goalsEmpty')}</p>`}${quickHtml()}`;
  }

  function rollHtml() {
    return `<div class="p-card"><h3>${t('rollTitle', state.year)}</h3><p class="p-hint">${t('rollBody')}</p>
      <div class="p-actions"><button class="btn small ghost" data-act="summary">${t('summary')}</button>
      <button class="btn small primary ${armed === 'newyear' ? 'arm' : ''}" data-act="newyear">${armed === 'newyear' ? t('sure') : t('newYear', state.year)}</button></div></div>`;
  }
  function yearHtml() {
    const { start, end } = G.mapRange(state);
    const today = new Date(), todayKey = G.dayKey(today);
    const lead = (start.getDay() + 6) % 7; // weeks start on Monday
    const cells = [], months = [];
    for (let i = 0; i < lead; i++) cells.push('<i class="cell blank"></i>');
    const total = G.daysBetween(start, end) + 1;
    for (let i = 0; i < total; i++) {
      const d = G.addDays(start, i), k = G.dayKey(d);
      if (d.getDate() === 1) months.push({ col: Math.floor((i + lead) / 7), label: d.getMonth() + 1 });
      const n = state.days[k] ? state.days[k].n : 0;
      const lv = n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4;
      cells.push(`<i class="cell l${lv} ${k === todayKey ? 'now' : k > todayKey ? 'future' : ''}" title="${t('cellTip', t('fmtDate', d), n)}"></i>`);
    }
    const st = G.streak(state), ys = G.yearStats(state);
    const yearStart = new Date(state.year, 0, 1), len = G.daysBetween(yearStart, end) + 1;
    const sub = today < yearStart ? t('prep', G.daysBetween(today, yearStart)) : t('dayOf', Math.min(G.daysBetween(yearStart, today) + 1, len), len);
    const c = state.compass;
    const stars = state.goals.filter((g) => g.doneAt).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1));
    const chip = (s) => `<span class="star-chip"><canvas class="sprite" data-starlv="${s.level}" width="${S.STAR_W}" height="${S.STAR_H}"></canvas>
      <span>${esc(s.title)}</span><em>${t('fmtDate', G.parseDay(s.doneAt))}</em></span>`;
    const past = state.archive.slice().reverse().map((a) => `<div class="archive"><h3>${t('archiveLine', a)}</h3>
      <div class="star-list">${a.stars.map(chip).join('')}</div></div>`).join('');
    return `${G.needsRollover(state) ? rollHtml() : ''}
      <div class="y-stats">
        <div class="mstat big" title="${t('streakHint')}"><b>${st.cur}</b><span>${t('streakL')}</span></div>
        <div class="mstat"><b>${st.best}</b><span>${t('bestL')}</span></div>
        <div class="mstat"><b>${ys.daysOn}</b><span>${t('daysOnL')}</span></div>
        <div class="mstat"><b>${ys.total}</b><span>${t('totalL')}</span></div>
      </div>
      <div class="y-map"><div class="y-sub">${t('mapTitle', state.year)} · ${sub}</div>
        <div class="map-months">${months.map((m) => `<span style="left:${m.col * 5}px">${m.label}</span>`).join('')}</div>
        <div class="map-grid">${cells.join('')}</div></div>
      ${c.toward || c.refuse
        ? `<button class="compass-btn" data-act="compass">
          ${c.toward ? `<span><b class="to">${t('compassToward')}</b>${esc(c.toward)}</span>` : ''}
          ${c.refuse ? `<span><b class="no">${t('compassRefuse')}</b>${esc(c.refuse)}</span>` : ''}</button>`
        : `<button class="compass-btn unset" data-act="compass">${t('compassEmpty')}</button>`}
      <div class="p-label">${t('starsTitle')}</div>
      ${stars.length ? `<div class="star-list">${stars.map(chip).join('')}</div>` : `<p class="p-hint">${t('starsEmpty')}</p>`}${past}
      <button class="btn small" data-act="summary">${t('summary')}</button>`;
  }

  function setHtml() {
    const hours = Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${state.remind.hour === h ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('');
    const onOff = (v) => (v ? t('on') : t('off'));
    return `<div class="p-set">
      <div class="set-row"><span>${t('setLang')}</span><button class="btn small" data-act="lang">${state.lang === 'zh' ? 'English' : '中文'}</button></div>
      <div class="set-row"><span>${t('setSound')}</span><button class="btn small" data-act="sound">${onOff(!state.muted)}</button></div>
      ${G.hasChrome ? `<div class="set-row"><span>${t('setRemind')}</span><button class="btn small" data-act="remind">${onOff(state.remind.on)}</button></div>
      <div class="set-row"><span>${t('setRemindAt')}</span><select id="remindHour">${hours}</select></div>
      <p class="p-hint">${t('setRemindNote')}</p>
      <div class="set-row"><span>${t('setBubble')}</span><button class="btn small" data-act="pet">${onOff(pref.on)}</button></div>
      <div class="set-row"><span>${t('setWalk')}</span><button class="btn small" data-act="walk">${onOff(pref.walk !== false)}</button></div>
      ${framed ? `<div class="set-row"><span>${t('setHideHere')}</span><button class="btn small" data-act="hideHere">${t('hideBtn')}</button></div>` : ''}
      ${pref.off.length ? `<div class="set-row"><span>${t('setBubbleSites', pref.off.length)}</span><button class="btn small" data-act="petAll">${t('setBubbleRestore')}</button></div>` : ''}` : ''}
      <div class="set-group"><button class="btn small" data-act="export">${t('exportData')}</button>
        <button class="btn small" data-act="import">${t('importData')}</button>
        <button class="btn small" data-act="full">${t('fullPage')}</button></div>
      <div class="set-group"><button class="btn small ghost ${armed === 'newyear' ? 'arm' : ''}" data-act="newyear">${armed === 'newyear' ? t('sure') : t('newYear', state.year)}</button></div>
      ${armed === 'newyear' ? `<p class="p-hint">${t('newYearConfirm', state.year)}</p>` : ''}
    </div>`;
  }

  // ---- sheets ----------------------------------------------------------
  function goalSheet(ctx) {
    const g = ctx.id ? G.byId(state, ctx.id) : null;
    const level = g ? g.level : ctx.level;
    const hasKids = g ? !G.isLeaf(state, g) : false;
    const parents = state.goals.filter((x) => x.level === level - 1);
    const parentId = g ? g.parentId : ctx.parentId;
    const type = g ? g.type : 'once';
    return `<form class="p-form" id="goalForm" autocomplete="off">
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
      <div class="p-actions"><button type="button" class="btn small ghost" data-act="close">${t('cancel')}</button>
        <button type="submit" class="btn small primary">${t('save')}</button></div>
    </form>`;
  }
  function pickSheet() {
    const leaves = G.openLeaves(state).filter((g) => !state.focus.ids.includes(g.id));
    const rows = leaves.map((g) => {
      const path = G.ancestors(state, g).reverse().map((a) => esc(a.title)).join(' › ');
      return `<button class="pick-row" data-act="choose" data-id="${g.id}"><small>${path || t(`lv${g.level}`)}</small><span>${esc(g.title)}</span>
        <em>${g.type === 'count' ? `${g.count}/${g.target}` : ''}</em></button>`;
    }).join('');
    return `<div class="p-form"><h3>${t('pickTitle')}</h3><div class="pick-list">${rows || `<p class="hint">${t('pickEmpty')}</p>`}</div>
      <button class="btn small ghost p-back" data-act="close">${t('back')}</button></div>`;
  }
  function compassSheet() {
    return `<form class="p-form" id="compassForm" autocomplete="off"><h3>${t('compassTitle')}</h3>
      <label><span>${t('compassToward')}</span><input id="cToward" type="text" maxlength="80" placeholder="${t('compassTowardPh')}" value="${esc(state.compass.toward)}"></label>
      <label><span>${t('compassRefuse')}</span><input id="cRefuse" type="text" maxlength="80" placeholder="${t('compassRefusePh')}" value="${esc(state.compass.refuse)}"></label>
      <div class="p-actions"><button type="button" class="btn small ghost" data-act="close">${t('cancel')}</button>
        <button type="submit" class="btn small primary">${t('save')}</button></div></form>`;
  }
  function posterSheet() {
    return `<div class="p-form"><h3>${t('summary')}</h3><canvas id="poster" width="1080" height="1350"></canvas>
      <div class="p-actions"><button class="btn small ghost" data-act="close">${t('back')}</button>
      <button class="btn small primary" data-act="savepng">${t('savePng')}</button></div></div>`;
  }

  // ---- render ----------------------------------------------------------
  function render(focusFirst) {
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    const on = G.checked(state, G.dayKey());
    $('#pTitle').textContent = t('tagline', state.year);
    $('#pSub').textContent = on ? `✓ ${t('checkedIn')}` : t('notYet');
    $('#pSub').className = `p-sub ${on ? 'on' : ''}`;
    $('#pStreak').textContent = G.streak(state).cur;
    $('#pStreakL').textContent = `${t('streakL')} · ${t('days')}`;
    $('#pTabs').innerHTML = [['today', t('tabToday')], ['goals', t('tabGoals')], ['year', t('tabYear')], ['set', t('menu')]]
      .map(([k, label]) => `<button class="p-tab ${!sheet && tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${label}</button>`).join('');
    const keep = document.activeElement && document.activeElement.id === 'qTitle' ? document.activeElement.value : null;
    let html;
    if (sheet) html = { goal: goalSheet, pick: pickSheet, compass: compassSheet, poster: posterSheet }[sheet.kind](sheet);
    else html = { today: todayHtml, goals: goalsHtml, year: yearHtml, set: setHtml }[tab]();
    $('#view').innerHTML = html;
    $$('canvas[data-rocket]').forEach((c) => {
      const g = G.byId(state, c.dataset.rocket), ctx = c.getContext('2d');
      if (c.dataset.star === '1') S.drawStar(ctx, 2, g.level);
      else S.drawRocket(ctx, ROCKET_SCALE[g.level], g.level, G.progress(state, g));
    });
    $$('canvas[data-starlv]').forEach((c) => S.drawStar(c.getContext('2d'), 1, Number(c.dataset.starlv)));
    if (sheet && sheet.kind === 'poster') {
      const draw = () => { const c = $('#poster'); if (c) window.Poster.draw(c, state); };
      (document.fonts && document.fonts.load ? document.fonts.load('48px "Fusion Pixel"') : Promise.resolve()).then(draw, draw);
    }
    if (focusFirst) { const first = $('#view input, #view select'); if (first) first.focus(); }
    else if (keep !== null && $('#qTitle')) { $('#qTitle').value = keep; $('#qTitle').focus(); }
  }

  let noteTimer = 0;
  function note(text, ms) {
    const el = $('#pNote');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { el.hidden = true; }, ms || 2600);
  }
  // Getti talks through the page pet when there is one, through the note bar otherwise.
  function say(key) { if (framed) tell({ say: key }); else note(t(key), 4000); }

  // ---- actions ---------------------------------------------------------
  let combo = 0, comboAt = 0;
  function doCharge(id, btn) {
    const rect = btn.getBoundingClientRect();
    const res = G.charge(state, id);
    if (!res) return;
    G.save(state);
    render();
    const now = Date.now();
    combo = now - comboAt < 1800 ? combo + 1 : 0;
    comboAt = now;
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    Snd.blip(combo);
    const top = res.launched.length ? G.byId(state, res.launched[res.launched.length - 1]) : null;
    if (top) { Snd.launch(); setTimeout(() => Snd.fanfare(top.level === 1), 700); note(`${t(`ban${top.level}`)} ${top.title}`, 3600); }
    else if (res.firstToday) { Snd.fanfare(false); note(`✓ ${t('dayBanner')} · ${t('dayBannerSub', res.streak)}`); }
    if (framed) {
      // The page pet celebrates across the whole page.
      tell({ fx: 'charge', x, y, combo, level: res.goal.level, launched: res.launched, firstToday: res.firstToday, streak: res.streak });
    } else {
      FX.confetti(x, y, 22 + Math.min(combo, 6) * 4);
      if (top) { FX.rain(70); FX.firework(190, 90, 1.2); } else if (res.firstToday) FX.rain(40);
    }
  }

  function togglePin(id) {
    const ids = state.focus.ids, i = ids.indexOf(id);
    if (i >= 0) ids.splice(i, 1);
    else if (ids.length >= 3) { note(t('focusFull')); return; }
    else ids.push(id);
    state.focus.date = G.dayKey();
    persist();
  }

  function addGoal(fields) {
    const g = Object.assign({ id: G.uid(), count: 0, createdAt: G.dayKey() }, fields);
    state.goals.push(g);
    // A goal that gains its first sub-goal is now charged by it, so it leaves today's focus.
    state.focus.ids = state.focus.ids.filter((id) => id !== g.parentId);
    // Make sure the new goal is visible in the tree.
    state.collapsed = state.collapsed.filter((id) => id !== g.parentId);
    G.syncDone(state);
    if (g.level === 1 && state.goals.length === 1) say('tipSplit');
    else if (!state.focus.ids.length) say('tipPick');
    return g;
  }

  function submitGoal() {
    const title = $('#fTitle').value.trim();
    if (!title || !sheet) return;
    const typeEl = $('input[name="type"]:checked');
    const type = typeEl ? typeEl.value : 'once';
    const target = type === 'count' ? Math.max(2, Math.min(9999, parseInt($('#fTarget').value, 10) || 2)) : 1;
    const due = $('#fDue').value || '';
    const parentEl = $('#fParent');
    if (sheet.id) {
      const g = G.byId(state, sheet.id);
      g.title = title;
      if (parentEl) g.parentId = parentEl.value;
      if (typeEl) { g.type = type; g.target = target; g.count = Math.min(g.count, target); }
      if (due) g.due = due; else delete g.due;
      G.syncDone(state);
    } else {
      const fields = { level: sheet.level, parentId: parentEl ? parentEl.value : null, title, type, target };
      if (due) fields.due = due;
      openRow = addGoal(fields).id;
    }
    sheet = null;
    tab = 'goals';
    persist();
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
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
        persist();
        note(t('importOk'));
      } catch (e) { note(t('importBad'), 4000); }
    };
    reader.readAsText(file);
  }
  // Destructive actions take two taps: the first arms the button, the second runs it.
  function twice(key, run) {
    if (armed === key) { armed = ''; run(); } else { armed = key; render(); }
  }

  const actions = {
    tab: (b) => { tab = b.dataset.tab; sheet = null; openRow = ''; render(); window.scrollTo(0, 0); },
    row: (b) => { openRow = openRow === b.dataset.id ? '' : b.dataset.id; render(); },
    charge: (b) => doCharge(b.dataset.id, b),
    undo: (b) => { if (G.undo(state, b.dataset.id)) { Snd.pop(); persist(); } },
    pin: (b) => togglePin(b.dataset.id),
    edit: (b) => { sheet = { kind: 'goal', id: b.dataset.id }; render(true); },
    add: (b) => { sheet = { kind: 'goal', level: Number(b.dataset.level), parentId: b.dataset.parent || null }; render(true); },
    del: (b) => twice(`del:${b.dataset.id}`, () => { G.removeGoal(state, b.dataset.id); openRow = ''; persist(); }),
    up: (b) => { G.move(state, b.dataset.id, -1); persist(); },
    down: (b) => { G.move(state, b.dataset.id, 1); persist(); },
    fold: (b) => {
      const i = state.collapsed.indexOf(b.dataset.id);
      if (i >= 0) state.collapsed.splice(i, 1); else state.collapsed.push(b.dataset.id);
      persist();
    },
    demo: () => { G.loadDemo(state); persist(); },
    pick: () => { sheet = { kind: 'pick' }; render(); },
    choose: (b) => { sheet = null; togglePin(b.dataset.id); },
    compass: () => { sheet = { kind: 'compass' }; render(true); },
    summary: () => { sheet = { kind: 'poster' }; render(); },
    savepng: () => $('#poster').toBlob((blob) => download(blob, `getti-${state.year}.png`)),
    close: () => { sheet = null; render(); },
    lang: () => { state.lang = state.lang === 'zh' ? 'en' : 'zh'; persist(); },
    sound: () => { state.muted = !state.muted; Snd.setMuted(state.muted); persist(); },
    remind: () => { state.remind.on = !state.remind.on; persist(); },
    pet: () => { pref.on = !pref.on; savePref(); },
    walk: () => { pref.walk = pref.walk === false; savePref(); },
    petAll: () => { pref.off = []; savePref(); },
    hideHere: () => tell({ hide: 'site' }),
    export: () => download(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), `getti-backup-${G.dayKey()}.json`),
    import: () => $('#importFile').click(),
    full: () => {
      const url = G.hasChrome ? chrome.runtime.getURL('newtab.html') : 'newtab.html';
      if (G.hasChrome && chrome.tabs) chrome.tabs.create({ url }); else window.open(url);
    },
    newyear: () => twice('newyear', () => { G.archiveYear(state); persist(); }),
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !actions[b.dataset.act]) return;
    const wasArmed = armed;
    actions[b.dataset.act](b);
    // Any other action disarms a pending confirmation.
    if (wasArmed && armed === wasArmed) { armed = ''; render(); }
  });
  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'goalForm') submitGoal();
    else if (e.target.id === 'quick') {
      const title = $('#qTitle').value.trim();
      if (!title) return;
      addGoal({ level: 1, parentId: null, title, type: 'once', target: 1 });
      $('#qTitle').value = '';
      tab = 'goals';
      persist();
      $('#qTitle').focus();
    } else if (e.target.id === 'compassForm') {
      state.compass = { toward: $('#cToward').value.trim(), refuse: $('#cRefuse').value.trim() };
      sheet = null;
      persist();
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.name === 'type') $('#fTargetWrap').hidden = e.target.value !== 'count';
    else if (e.target.id === 'remindHour') { state.remind.hour = Number(e.target.value); G.save(state); }
    else if (e.target.id === 'importFile' && e.target.files[0]) { importData(e.target.files[0]); e.target.value = ''; }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (sheet) { sheet = null; render(); } else tell({ close: true });
  });

  // Inside the page pet the panel is an iframe: report our height so it can fit.
  if (framed) {
    document.body.classList.add('framed');
    new ResizeObserver(() => tell({ height: Math.ceil(document.body.getBoundingClientRect().height) })).observe(document.body);
  }
  if (G.hasChrome) {
    chrome.storage.local.get(PREF, (got) => { pref = Object.assign({}, PREF_DEFAULT, got[PREF]); if (tab === 'set') render(); });
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== 'local' || !ch[PREF]) return;
      pref = Object.assign({}, PREF_DEFAULT, ch[PREF].newValue);
      if (tab === 'set' && !sheet) render();
    });
  }

  G.onExternalChange((next) => {
    state = next;
    Snd.setMuted(state.muted);
    // Do not pull a form out from under the user.
    if (!sheet || sheet.kind === 'pick') render();
  });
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
    const rolled = G.rollFocus(state);
    if (rolled || state.lastOpen !== today) { state.lastOpen = today; G.save(state); }
    Snd.setMuted(state.muted);
    S.drawBlob($('#pDog').getContext('2d'), S.DOG.front, 1);
    render();
  });
})();
