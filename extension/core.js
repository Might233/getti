// Shared state, storage, goal model and strings. No DOM access: this file is loaded by
// the goals page, the toolbar popup and the background service worker.
(function (root) {
  const KEY = 'getti.v2';
  const OLD_KEY = 'getti.v1';
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

  // ---- dates -----------------------------------------------------------
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => { d = d || new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const parseDay = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
  const daysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
  // In December the plan is for next year: people write next year's goals before it starts.
  const defaultYear = (now) => (now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear());

  // ---- state -----------------------------------------------------------
  function fresh() {
    const lang = typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
    return {
      v: 2, year: defaultYear(new Date()), goals: [], days: {}, focus: { date: '', ids: [] },
      compass: { toward: '', refuse: '' }, archive: [], collapsed: [], lang, muted: false,
      remind: { on: false, hour: 20 }, lastOpen: '',
    };
  }

  function migrateV1(old) {
    const s = fresh();
    s.goals = (old.goals || []).map((g) => Object.assign({ createdAt: dayKey() }, g));
    Object.entries(old.log || {}).forEach(([k, n]) => {
      const [y, m, d] = k.split('-').map(Number);
      s.days[`${y}-${pad(m)}-${pad(d)}`] = { n, g: {} };
    });
    if (old.lang) s.lang = old.lang;
    s.muted = !!old.muted;
    return s;
  }

  function rawGet(key) {
    return new Promise((resolve) => {
      if (hasChrome) chrome.storage.local.get(key, (r) => resolve(r[key]));
      else { try { resolve(JSON.parse(localStorage.getItem(key))); } catch (e) { resolve(null); } }
    });
  }
  function load() {
    return rawGet(KEY).then((saved) => {
      if (saved && saved.goals) return Object.assign(fresh(), saved);
      return rawGet(OLD_KEY).then((old) => (old && old.goals ? migrateV1(old) : fresh()));
    });
  }
  let lastWrite = '';
  function save(s) {
    lastWrite = JSON.stringify(s);
    if (hasChrome) chrome.storage.local.set({ [KEY]: s });
    else { try { localStorage.setItem(KEY, lastWrite); } catch (e) { /* storage blocked */ } }
  }
  // Calls back when another page (popup, another tab) changed the saved state.
  function onExternalChange(cb) {
    if (hasChrome) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[KEY] || !changes[KEY].newValue) return;
        if (JSON.stringify(changes[KEY].newValue) === lastWrite) return;
        cb(Object.assign(fresh(), changes[KEY].newValue));
      });
    } else if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key !== KEY || !e.newValue || e.newValue === lastWrite) return;
        try { cb(Object.assign(fresh(), JSON.parse(e.newValue))); } catch (err) { /* ignore */ }
      });
    }
  }

  // ---- goal model ------------------------------------------------------
  const uid = () => Math.random().toString(36).slice(2, 9);
  const byId = (s, id) => s.goals.find((g) => g.id === id);
  const kidsOf = (s, id) => s.goals.filter((g) => g.parentId === id);
  const isLeaf = (s, g) => !s.goals.some((x) => x.parentId === g.id);

  // A goal with sub-goals is charged by them; a goal without is charged by its own clicks.
  function progress(s, g) {
    const kids = kidsOf(s, g.id);
    if (kids.length) return kids.reduce((sum, k) => sum + progress(s, k), 0) / kids.length;
    return Math.min(1, g.count / g.target);
  }
  function isDone(s, g) {
    const kids = kidsOf(s, g.id);
    return kids.length ? kids.every((k) => isDone(s, k)) : g.count >= g.target;
  }
  function descendants(s, id) {
    return kidsOf(s, id).flatMap((k) => [k, ...descendants(s, k.id)]);
  }
  function ancestors(s, g) {
    const out = [];
    for (let p = byId(s, g.parentId); p; p = byId(s, p.parentId)) out.push(p);
    return out;
  }
  const openLeaves = (s) => s.goals.filter((g) => isLeaf(s, g) && !isDone(s, g));

  // Keep doneAt in step with the derived done state.
  function syncDone(s) {
    const today = dayKey();
    s.goals.forEach((g) => {
      const done = isDone(s, g);
      if (done && !g.doneAt) g.doneAt = today;
      if (!done && g.doneAt) delete g.doneAt;
    });
  }

  const checked = (s, k) => !!(s.days[k] && s.days[k].n > 0);

  // One charge. Returns what changed so the UI can celebrate it.
  function charge(s, id) {
    const g = byId(s, id);
    if (!g || !isLeaf(s, g) || g.count >= g.target) return null;
    const before = new Set(s.goals.filter((x) => isDone(s, x)).map((x) => x.id));
    const k = dayKey();
    const firstToday = !checked(s, k);
    g.count++;
    g.lastAt = k;
    const day = s.days[k] || (s.days[k] = { n: 0, g: {} });
    day.n++;
    day.g[id] = (day.g[id] || 0) + 1;
    syncDone(s);
    const launched = s.goals.filter((x) => isDone(s, x) && !before.has(x.id)).sort((a, b) => b.level - a.level).map((x) => x.id);
    return { goal: g, launched, firstToday, streak: streak(s).cur };
  }

  function undo(s, id) {
    const g = byId(s, id);
    if (!g || g.count <= 0) return false;
    g.count--;
    const keys = Object.keys(s.days).filter((k) => s.days[k].g && s.days[k].g[id]).sort();
    const k = keys.pop();
    if (k) {
      const day = s.days[k];
      day.g[id]--;
      if (!day.g[id]) delete day.g[id];
      day.n = Math.max(0, day.n - 1);
      if (!day.n) delete s.days[k];
    }
    syncDone(s);
    return true;
  }

  function removeGoal(s, id) {
    const gone = new Set([id, ...descendants(s, id).map((k) => k.id)]);
    s.goals = s.goals.filter((x) => !gone.has(x.id));
    s.focus.ids = s.focus.ids.filter((x) => !gone.has(x));
    syncDone(s);
  }

  // Swap a goal with its previous / next sibling.
  function move(s, id, dir) {
    const g = byId(s, id);
    const sibs = s.goals.filter((x) => x.level === g.level && x.parentId === g.parentId);
    const other = sibs[sibs.indexOf(g) + dir];
    if (!other) return;
    const a = s.goals.indexOf(g), b = s.goals.indexOf(other);
    s.goals[a] = other;
    s.goals[b] = g;
  }

  // ---- streaks (forgiving: only two missed days in a row end a streak) --
  function streak(s) {
    const today = new Date();
    let d = checked(s, dayKey(today)) ? today : addDays(today, -1);
    let cur = 0, misses = 0;
    for (let i = 0; i < 1500 && misses < 2; i++, d = addDays(d, -1)) {
      if (checked(s, dayKey(d))) { cur++; misses = 0; } else misses++;
    }
    let best = 0, run = 0, prev = null;
    Object.keys(s.days).filter((k) => checked(s, k)).sort().forEach((k) => {
      const dt = parseDay(k);
      run = prev && daysBetween(prev, dt) <= 2 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = dt;
    });
    return { cur, best: Math.max(best, cur) };
  }

  // ---- today's focus ---------------------------------------------------
  // Unfinished focus goals carry over to the next day; finished ones drop off.
  function rollFocus(s) {
    const k = dayKey();
    if (s.focus.date === k) return false;
    s.focus = { date: k, ids: s.focus.ids.filter((id) => { const g = byId(s, id); return g && isLeaf(s, g) && !isDone(s, g); }) };
    return true;
  }

  // ---- pace & neglect --------------------------------------------------
  const yearEnd = (s) => new Date(s.year, 11, 31);
  function pace(s, g) {
    if (!isLeaf(s, g) || g.type !== 'count' || isDone(s, g) || !g.createdAt) return null;
    const today = new Date();
    const elapsed = Math.max(1, daysBetween(parseDay(g.createdAt), today) + 1);
    if (g.count < 2 || elapsed < 3) return null;
    const rate = g.count / elapsed;
    const eta = addDays(today, Math.ceil((g.target - g.count) / rate));
    const deadline = g.due ? parseDay(g.due) : yearEnd(s);
    const left = Math.max(1, daysBetween(today, deadline));
    return { eta, late: eta > deadline, perWeek: Math.ceil(((g.target - g.count) / left) * 7) };
  }
  function idleDays(s, g) {
    const ref = g.lastAt || g.createdAt;
    return ref ? daysBetween(parseDay(ref), new Date()) : 0;
  }
  const neglected = (s) => openLeaves(s).filter((g) => idleDays(s, g) >= 14).sort((a, b) => idleDays(s, b) - idleDays(s, a));

  // What Getti says when you come back. Never a reproach.
  function greeting(s, absent) {
    if (!s.goals.length) return tr(s, 'helloEmpty');
    if (absent >= 3) return tr(s, 'helloBack');
    if (checked(s, dayKey())) return tr(s, 'helloDone');
    const st = streak(s).cur;
    if (st >= 2) return tr(s, 'helloStreak', st);
    const idle = neglected(s)[0];
    if (idle) return tr(s, 'helloIdle', idle.title, idleDays(s, idle));
    return tr(s, 'hello');
  }

  // ---- year ------------------------------------------------------------
  // The map starts on Dec 1 of the year before while the plan year has not begun yet.
  function mapRange(s) {
    const now = new Date();
    const start = now < new Date(s.year, 0, 1) ? new Date(s.year - 1, 11, 1) : new Date(s.year, 0, 1);
    return { start, end: yearEnd(s) };
  }
  const needsRollover = (s) => new Date().getFullYear() > s.year;

  function yearStats(s) {
    const { start, end } = mapRange(s);
    const a = dayKey(start), b = dayKey(end);
    let total = 0, daysOn = 0;
    const perGoal = {};
    Object.keys(s.days).forEach((k) => {
      if (k < a || k > b || !checked(s, k)) return;
      total += s.days[k].n;
      daysOn++;
      Object.entries(s.days[k].g || {}).forEach(([id, n]) => { perGoal[id] = (perGoal[id] || 0) + n; });
    });
    const launched = s.goals.filter((g) => g.doneAt).sort((x, y) => x.level - y.level || (x.doneAt < y.doneAt ? -1 : 1));
    const top = Object.entries(perGoal).sort((x, y) => y[1] - x[1]).map(([id, n]) => ({ goal: byId(s, id), n })).filter((x) => x.goal)[0] || null;
    return { year: s.year, total, daysOn, best: streak(s).best, launched: launched.map((g) => ({ title: g.title, level: g.level, doneAt: g.doneAt })), top: top ? { title: top.goal.title, n: top.n } : null };
  }

  // Close the plan year: launched top-level goals move to the archive, the rest carry over.
  function archiveYear(s) {
    const stats = yearStats(s);
    // Only finished yearly goals (with everything under them) leave; the rest carries over.
    const doneTops = s.goals.filter((g) => g.level === 1 && isDone(s, g));
    const leaving = new Set(doneTops.flatMap((g) => [g.id, ...descendants(s, g.id).map((k) => k.id)]));
    const stars = s.goals.filter((g) => leaving.has(g.id) && g.doneAt)
      .sort((x, y) => x.level - y.level || (x.doneAt < y.doneAt ? -1 : 1))
      .map((g) => ({ title: g.title, level: g.level, doneAt: g.doneAt }));
    s.archive.push({ year: s.year, closedAt: dayKey(), total: stats.total, daysOn: stats.daysOn, best: stats.best, stars });
    doneTops.forEach((g) => removeGoal(s, g.id));
    s.year = Math.max(s.year + 1, defaultYear(new Date()));
    s.focus = { date: '', ids: [] };
  }

  // ---- strings ---------------------------------------------------------
  const T = {
    zh: {
      tagline: (y) => `${y} 充能计划`, today: '今日充能', streakL: '连续', days: '天', launched: '已发射',
      lv1: '一级目标', lv2: '二级目标', lv3: '三级目标',
      add1: '+ 添加年度目标', add2: '+ 二级目标', add3: '+ 三级目标',
      chargeOnce: '完成！', chargeCount: '充能 +1', done: '已发射', undo: '撤销一次',
      byKids: (d, n) => `子目标 ${d}/${n}`, edit: '编辑', del: '删除', up: '上移', down: '下移', pin: '加入今天', unpin: '移出今天',
      collapse: '收起', expand: '展开',
      delConfirm: (t, n) => (n ? `删除「${t}」和它下面的 ${n} 个子目标？` : `删除「${t}」？`),
      emptyTitle: (y) => `先定下你的 ${y}`,
      emptySteps: ['写下一个年度目标', '把它拆成能动手的小目标', '每做一次就来点一下，给火箭充能'],
      loadDemo: '载入示例看看', newGoal: (l) => `新建${['', '一级', '二级', '三级'][l]}目标`, editGoal: '编辑目标',
      fName: '目标', fParent: '连接到上级目标', fType: '怎样算完成', tOnce: '一次完成', tCount: '累计 X 次',
      fTarget: '需要完成的次数', fDue: '截止日期（可选）', cancel: '取消', save: '保存', close: '关闭',
      hintKids: '这个目标由它的子目标充能：子目标全部完成后自动发射。',
      hintLeaf: '之后给它添加子目标的话，会改为由子目标充能。',
      ban3: '三级目标达成！', ban2: '二级目标充能完毕！', ban1: '年度目标 发射成功！',
      cheers: ['汪！', '再来一格！', '燃料 +1', '就是这样！', '离发射更近了'],
      liftoff: '发射！', pet: '汪汪！',
      hello: '汪！今天给哪枚火箭充能？', helloEmpty: '先定一个年度目标吧',
      helloStreak: (n) => `已经连续 ${n} 天了，今天也来一格？`, helloBack: '你回来啦！我一直在这儿等你',
      helloIdle: (t, n) => `「${t}」${n} 天没充能了`, helloDone: '今天已经打卡，辛苦了！',
      tipSplit: '把它拆成两三个二级目标吧', tipPick: '挑一个放进「今天」，然后去做',
      todayTitle: '今天', checkedIn: '今日已打卡', notYet: '今天还没充能', pickOne: '+ 选一个今天要推进的目标',
      pickTitle: '今天推进哪一个？', pickEmpty: '没有可选的目标了。先在下面添加目标。', focusFull: '今天最多 3 个，先做完一个',
      dayBanner: '今日打卡', dayBannerSub: (n) => `连续 ${n} 天`, milestone: (n) => `连续 ${n} 天！`,
      mapTitle: (y) => `${y} 年地图`, dayOf: (n, t) => `第 ${n} 天 / ${t}`, prep: (n) => `预热期 · 离 1 月 1 日还有 ${n} 天`,
      bestL: '最长连续', daysOnL: '打卡天数', totalL: '充能次数', streakHint: '连续错过两天才会中断',
      cellTip: (d, n) => `${d}：充能 ${n} 次`,
      paceOk: (d) => `按现在的速度，约 ${d} 完成`, paceLate: (n) => `按现在的速度来不及，每周需要 ${n} 次`,
      idle: (n) => `${n} 天没动`, dueIn: (n) => `还剩 ${n} 天`, dueToday: '今天截止', overdue: (n) => `已过期 ${n} 天`,
      compassToward: '我走向', compassRefuse: '我拒绝', compassEmpty: '写下你的方向：你走向什么，拒绝什么（可选）',
      compassTitle: '我的方向', compassTowardPh: '一句话：我正在走向怎样的生活', compassRefusePh: '一句话：我拒绝让生活变成什么样',
      starsTitle: '星图', starsEmpty: '每发射一枚火箭，这里就多一颗星。', archiveLine: (a) => `${a.year}：充能 ${a.total} 次 · 打卡 ${a.daysOn} 天 · 发射 ${a.stars.length} 枚`,
      menu: '设置', setLang: '语言', setSound: '音效', on: '开', off: '关',
      setRemind: '每天提醒我充能', setRemindAt: '提醒时间', setRemindNote: '只在当天还没充能时提醒一次。',
      setBubble: '网页上的 Getti 小狗', setBubbleSites: (n) => `已在 ${n} 个网站隐藏`, setBubbleRestore: '全部恢复',
      setWalk: '小狗自己散步', setHideHere: '在当前网站隐藏小狗', hideBtn: '隐藏', fullPage: '大屏视图', openBtn: '打开',
      tabToday: '今天', tabGoals: '目标', tabYear: '一年', quickPh: '写下一个年度目标，回车添加', quickAdd: '添加',
      addSub: '+ 子目标', back: '‹ 返回', sure: '再点一次确认', petNudge: '今天还没充能，来一格？',
      petHideSite: '在这个网站隐藏', petHideAll: '所有网站都隐藏', petOpen: '打开 Getti',
      goalsEmpty: '还没有目标。在下面写下第一个年度目标。',
      exportData: '导出备份', importData: '导入备份', importOk: '导入成功', importBad: '这个文件不是 Getti 的备份',
      summary: '年度总结', newYear: (y) => `封存 ${y}，开始新的一年`,
      newYearConfirm: (y) => `封存 ${y}？已发射的年度目标会收进星图，没完成的会带到新的一年。`,
      rollTitle: (y) => `${y} 结束了`, rollBody: '看看这一年，然后开始新的一年。没完成的目标会带过去。',
      sumTitle: (y) => `我的 ${y}`, sumLaunched: '发射火箭', sumTop: '充能最多', savePng: '保存图片',
      notifTitle: 'Getti 在等你', notifBody: '今天还没给火箭充能，来一格？',
      openPage: '打开目标页', popupEmpty: '还没有目标。打开目标页写下第一个。', popupOther: '可以充能的目标',
      months: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
      weekdays: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
      fmtDate: (d) => `${d.getMonth() + 1}月${d.getDate()}日`,
    },
    en: {
      tagline: (y) => `${y} Charge Plan`, today: 'Charged today', streakL: 'Streak', days: 'days', launched: 'Launched',
      lv1: 'Level 1', lv2: 'Level 2', lv3: 'Level 3',
      add1: '+ Add a yearly goal', add2: '+ Level 2 goal', add3: '+ Level 3 goal',
      chargeOnce: 'Done!', chargeCount: 'Charge +1', done: 'Launched', undo: 'Undo one',
      byKids: (d, n) => `Sub-goals ${d}/${n}`, edit: 'Edit', del: 'Delete', up: 'Move up', down: 'Move down', pin: 'Add to today', unpin: 'Remove from today',
      collapse: 'Collapse', expand: 'Expand',
      delConfirm: (t, n) => (n ? `Delete "${t}" and its ${n} sub-goals?` : `Delete "${t}"?`),
      emptyTitle: (y) => `Set your ${y} first`,
      emptySteps: ['Write one yearly goal', 'Split it into small goals you can act on', 'Tap once each time you do it to fuel the rocket'],
      loadDemo: 'Load an example', newGoal: (l) => `New level ${l} goal`, editGoal: 'Edit goal',
      fName: 'Goal', fParent: 'Link to parent goal', fType: 'How it completes', tOnce: 'One time', tCount: 'X times in total',
      fTarget: 'Times needed', fDue: 'Deadline (optional)', cancel: 'Cancel', save: 'Save', close: 'Close',
      hintKids: 'This goal is charged by its sub-goals: it launches when all of them are complete.',
      hintLeaf: 'If you add sub-goals later, they will charge it instead.',
      ban3: 'Level 3 goal complete!', ban2: 'Level 2 goal fully charged!', ban1: 'YEARLY GOAL LAUNCHED!',
      cheers: ['Woof!', 'One more!', 'Fuel +1', "That's it!", 'Closer to launch'],
      liftoff: 'LIFTOFF!', pet: 'Woof woof!',
      hello: 'Woof! Which rocket gets fuel today?', helloEmpty: 'Start with one yearly goal',
      helloStreak: (n) => `${n} days in a row. One more today?`, helloBack: "You're back! I waited right here",
      helloIdle: (t, n) => `"${t}" has had no fuel for ${n} days`, helloDone: 'Checked in today. Nice work!',
      tipSplit: 'Split it into two or three level 2 goals', tipPick: 'Put one into Today, then go do it',
      todayTitle: 'Today', checkedIn: 'Checked in today', notYet: 'No fuel yet today', pickOne: '+ Pick a goal to move today',
      pickTitle: 'Which one moves today?', pickEmpty: 'Nothing left to pick. Add goals below first.', focusFull: 'Three at most today. Finish one first',
      dayBanner: 'Checked in', dayBannerSub: (n) => `${n}-day streak`, milestone: (n) => `${n}-day streak!`,
      mapTitle: (y) => `${y} map`, dayOf: (n, t) => `Day ${n} of ${t}`, prep: (n) => `Warm-up · ${n} days until Jan 1`,
      bestL: 'Best streak', daysOnL: 'Days checked in', totalL: 'Charges', streakHint: 'Only two missed days in a row end a streak',
      cellTip: (d, n) => `${d}: ${n} charges`,
      paceOk: (d) => `At this pace: done around ${d}`, paceLate: (n) => `Too slow at this pace: needs ${n} a week`,
      idle: (n) => `idle ${n} days`, dueIn: (n) => `${n} days left`, dueToday: 'Due today', overdue: (n) => `${n} days overdue`,
      compassToward: 'Toward', compassRefuse: 'Refuse', compassEmpty: 'Write your direction: what you move toward and what you refuse (optional)',
      compassTitle: 'My direction', compassTowardPh: 'One sentence: the life I am building toward', compassRefusePh: 'One sentence: what I refuse to let my life become',
      starsTitle: 'Star map', starsEmpty: 'Every rocket you launch adds a star here.', archiveLine: (a) => `${a.year}: ${a.total} charges · ${a.daysOn} days · ${a.stars.length} launched`,
      menu: 'Settings', setLang: 'Language', setSound: 'Sound', on: 'On', off: 'Off',
      setRemind: 'Remind me every day', setRemindAt: 'Reminder time', setRemindNote: 'One reminder, only on days with no charge yet.',
      setBubble: 'Getti the dog on web pages', setBubbleSites: (n) => `Hidden on ${n} site${n === 1 ? '' : 's'}`, setBubbleRestore: 'Show everywhere',
      setWalk: 'Getti strolls on his own', setHideHere: 'Hide Getti on this site', hideBtn: 'Hide', fullPage: 'Big-screen view', openBtn: 'Open',
      tabToday: 'Today', tabGoals: 'Goals', tabYear: 'Year', quickPh: 'Write a yearly goal, press Enter', quickAdd: 'Add',
      addSub: '+ Sub-goal', back: '‹ Back', sure: 'Tap again to confirm', petNudge: 'No fuel yet today. One charge?',
      petHideSite: 'Hide on this site', petHideAll: 'Hide on all sites', petOpen: 'Open Getti',
      goalsEmpty: 'No goals yet. Write your first yearly goal below.',
      exportData: 'Export backup', importData: 'Import backup', importOk: 'Imported', importBad: 'That file is not a Getti backup',
      summary: 'Year in review', newYear: (y) => `Close ${y} and start a new year`,
      newYearConfirm: (y) => `Close ${y}? Launched yearly goals move to the star map; unfinished ones carry over.`,
      rollTitle: (y) => `${y} is over`, rollBody: 'Look back at the year, then start the new one. Unfinished goals carry over.',
      sumTitle: (y) => `My ${y}`, sumLaunched: 'Rockets launched', sumTop: 'Most charged', savePng: 'Save image',
      notifTitle: 'Getti is waiting', notifBody: 'No fuel for your rockets yet today. One charge?',
      openPage: 'Open goals page', popupEmpty: 'No goals yet. Open the goals page to write the first one.', popupOther: 'Goals you can charge',
      months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      fmtDate: (d) => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]} ${d.getDate()}`,
    },
  };
  function tr(s, k, ...a) { const v = T[s.lang][k]; return typeof v === 'function' ? v(...a) : v; }

  const DEMO = {
    zh: [
      ['a', 1, null, '跑完一场半程马拉松', 'once', 1],
      ['b', 2, 'a', '养成跑步习惯', 'once', 1],
      ['c', 3, 'b', '累计跑步 30 次', 'count', 30, 12],
      ['d', 3, 'b', '买一双合脚的跑鞋', 'once', 1],
      ['e', 2, 'a', '完成 10 公里测试赛', 'once', 1],
      ['f', 3, 'e', '报名一场 10 公里比赛', 'once', 1],
      ['g', 3, 'e', '完成 5 次 8 公里长跑', 'count', 5, 3],
      ['h', 1, null, '读完 12 本书', 'count', 12, 2],
    ],
    en: [
      ['a', 1, null, 'Finish a half marathon', 'once', 1],
      ['b', 2, 'a', 'Build a running habit', 'once', 1],
      ['c', 3, 'b', 'Go for 30 runs', 'count', 30, 12],
      ['d', 3, 'b', 'Buy shoes that fit', 'once', 1],
      ['e', 2, 'a', 'Finish a 10K test race', 'once', 1],
      ['f', 3, 'e', 'Sign up for a 10K', 'once', 1],
      ['g', 3, 'e', 'Do five 8K long runs', 'count', 5, 3],
      ['h', 1, null, 'Read 12 books', 'count', 12, 2],
    ],
  };
  function loadDemo(s) {
    const k = dayKey();
    s.goals = DEMO[s.lang].map(([id, level, parentId, title, type, target, count]) =>
      ({ id, level, parentId, title, type, target, count: count || 0, createdAt: k }));
    s.focus = { date: k, ids: ['c', 'g'] };
  }

  root.Getti = {
    KEY, hasChrome, dayKey, parseDay, addDays, daysBetween, fresh, load, save, onExternalChange,
    uid, byId, kidsOf, isLeaf, progress, isDone, descendants, ancestors, openLeaves, syncDone, checked,
    charge, undo, removeGoal, move, streak, rollFocus, pace, idleDays, neglected,
    mapRange, needsRollover, yearStats, archiveYear, tr, loadDemo, greeting,
  };
})(typeof self !== 'undefined' ? self : this);
