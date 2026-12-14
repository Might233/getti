const assert = require('assert');
const { Getti: G } = require(process.argv[2]);
const today = new Date(), k = (n) => G.dayKey(G.addDays(today, n));
let s = G.fresh(); s.lang = 'zh';
G.loadDemo(s);
// progress / parent charging
const a = G.byId(s, 'a'), g = G.byId(s, 'g'), f = G.byId(s, 'f');
assert.strictEqual(G.isLeaf(s, a), false);
assert.strictEqual(G.charge(s, 'a'), null, 'parents cannot be charged directly');
let r = G.charge(s, 'g'); assert.deepStrictEqual(r.launched, []); assert.strictEqual(r.firstToday, true); assert.strictEqual(r.streak, 1);
r = G.charge(s, 'g'); assert.deepStrictEqual(r.launched, ['g']); assert.strictEqual(r.firstToday, false);
r = G.charge(s, 'f'); assert.deepStrictEqual(r.launched, ['f', 'e'], 'level 3 then level 2');
assert.ok(G.byId(s, 'e').doneAt); assert.strictEqual(s.days[k(0)].n, 3);
assert.strictEqual(G.charge(s, 'f'), null, 'finished goals take no more charges');
// undo reverts done state and the day log
assert.ok(G.undo(s, 'f')); assert.ok(!G.byId(s, 'e').doneAt && !f.doneAt); assert.strictEqual(s.days[k(0)].n, 2);
G.undo(s, 'g'); G.undo(s, 'g'); assert.ok(!s.days[k(0)], 'empty day removed'); assert.strictEqual(g.count, 3);
// streak: one missed day is forgiven, two end it
s.days = {}; [-1, -2, -4, -5, -8].forEach((n) => { s.days[k(n)] = { n: 1, g: {} }; });
assert.strictEqual(G.streak(s).cur, 4, 'gap of one day forgiven, gap of two ends'); assert.strictEqual(G.streak(s).best, 4);
s.days = {}; s.days[k(-2)] = { n: 1, g: {} }; assert.strictEqual(G.streak(s).cur, 1, 'one missed day keeps the streak alive');
s.days = {}; s.days[k(-3)] = { n: 1, g: {} }; assert.strictEqual(G.streak(s).cur, 0, 'two missed days end it');
s.days = {}; s.days[k(-1)] = { n: 2, g: {} }; s.days[k(0)] = { n: 1, g: {} }; assert.strictEqual(G.streak(s).cur, 2);
// focus rolls over, dropping finished goals
s.focus = { date: k(-1), ids: ['c', 'd', 'zzz'] }; G.byId(s, 'd').count = 1;
assert.strictEqual(G.rollFocus(s), true); assert.deepStrictEqual(s.focus.ids, ['c']); assert.strictEqual(G.rollFocus(s), false);
// pace
const c = G.byId(s, 'c'); c.createdAt = k(-30); c.count = 15; let p = G.pace(s, c); assert.ok(p && !p.late, 'on pace');
c.due = k(5); p = G.pace(s, c); assert.ok(p.late && p.perWeek >= 15, 'late against a near deadline');
// neglect
c.lastAt = k(-20); assert.strictEqual(G.neglected(s)[0].id, 'c');
// move
G.move(s, 'e', -1); assert.deepStrictEqual(G.kidsOf(s, 'a').map((x) => x.id), ['e', 'b']);
// remove with descendants
G.removeGoal(s, 'b'); assert.ok(!G.byId(s, 'c') && !G.byId(s, 'd')); assert.deepStrictEqual(s.focus.ids, []);
// archive: finished yearly goals leave, unfinished stay
const h = G.byId(s, 'h'); h.count = 12; G.syncDone(s); const y = s.year;
G.archiveYear(s); assert.ok(!G.byId(s, 'h') && G.byId(s, 'a')); assert.strictEqual(s.archive[0].year, y); assert.strictEqual(s.archive[0].stars[0].title, h.title); assert.ok(s.year > y || s.year === new Date().getFullYear());
// strings exist in both languages
['zh', 'en'].forEach((l) => { s.lang = l; assert.ok(G.tr(s, 'tagline', 2027) && G.tr(s, 'helloIdle', 'x', 3)); });
const zh = Object.keys(require(process.argv[2]).Getti.tr ? {} : {});
console.log('core tests passed');
