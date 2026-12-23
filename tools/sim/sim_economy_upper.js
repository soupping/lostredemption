'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..', '..');
const dom = new JSDOM(fs.readFileSync(path.join(root, 'web/index.html'), 'utf8'), {
  url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only',
});
const w = dom.window;
w.HTMLCanvasElement.prototype.getContext = () => new Proxy({ canvas: {}, style: {} }, {
  get(o, k) { return k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 }) :
    k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}; },
  set(o, k, v) { o[k] = v; return true; },
});
w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 600 });
w.requestAnimationFrame = undefined;
w.cancelAnimationFrame = () => {};
w.setTimeout = () => 0;
w.setInterval = () => 0;
const files = ['game.js', 'upper.js', 'lower.js', 'story.js', 'tutorial.js', 'scenarios.js', 'save.js'];
const bundle = files.map(f => fs.readFileSync(path.join(root, 'web', f), 'utf8')).join('\n;\n');
vm.runInContext(bundle + `\n;window.p = { S, SKY, UI, resetGameState, genUpper, gotoUpper, skyMove, skyResolveBattles, ferryCost, nativeFerryCost, upperAction, previewBattleSequence, armyTotal, skyAlertPower };`, dom.getInternalVMContext());
const p = w.p, s = p.S;
p.resetGameState();
p.genUpper();
s.layer = 'upper';
const u = s.upper;
const a = u.islands[0], b = u.islands[1];
function route(distance, options = {}) {
  Object.assign(a, { x: 0, y: 0, ferry: 'alive', assimilated: false });
  Object.assign(b, { x: distance, y: 0, ferry: 'alive', assimilated: false });
  Object.assign(u, { playerIsl: a.id, freeFerryTrips: 1, ferryBoost: false, rangeBonus: 0, slayDeparture: null, enemies: [] });
  Object.assign(s, { ap: 5, freeMoves: 0, commander: 'yan', over: false });
  s.skills.a = 0;
  if (options.a) Object.assign(a, options.a);
  if (options.b) Object.assign(b, options.b);
  if (options.u) Object.assign(u, options.u);
  if (options.s) Object.assign(s, options.s);
  if (options.skill !== undefined) s.skills.a = options.skill;
}
route(0.5); p.skyMove(b.id);
assert.strictEqual(u.freeFerryTrips, 1, 'short crossing preserves ticket');
route(100, { a: { assimilated: true }, b: { assimilated: true } }); p.skyMove(b.id);
assert.strictEqual(u.freeFerryTrips, 1, 'port route preserves ticket');
route(p.SKY.FREE_DIST * 1.4, { u: { ferryBoost: true, rangeBonus: 100 } }); p.skyMove(b.id);
assert.strictEqual(u.freeFerryTrips, 1, 'boosted and capped free crossing preserves ticket');
route(p.SKY.COST_DIST[0] - 0.01, { s: { freeMoves: 1 } });
assert.strictEqual(p.ferryCost(p.SKY.COST_DIST[0] - 0.01, a, b), 0);
p.skyMove(b.id); assert.strictEqual(s.freeMoves, 0); assert.strictEqual(u.freeFerryTrips, 1);
route(100, { s: { freeMoves: 1, commander: 'bai' }, skill: 3 }); p.skyMove(b.id);
assert.strictEqual(s.freeMoves, 0); assert.strictEqual(u.freeFerryTrips, 1);
route(p.SKY.COST_DIST[0] - 0.01); p.skyMove(b.id);
assert.strictEqual(u.freeFerryTrips, 0); assert.strictEqual(s.ap, 5);
route(100, { s: { freeMoves: 1 } }); p.skyMove(b.id);
assert.strictEqual(u.freeFerryTrips, 0); assert.strictEqual(s.freeMoves, 1);
route(100, { u: { freeFerryTrips: 0 } }); p.skyMove(b.id);
assert.strictEqual(u.playerIsl, a.id); assert.strictEqual(s.ap, 5);
route(p.SKY.COST_DIST[0] - 0.01, { u: { freeFerryTrips: 0 } });
const paid = p.nativeFerryCost(p.SKY.COST_DIST[0] - 0.01, a, b); p.skyMove(b.id);
assert.strictEqual(s.ap, 5 - paid);
route(100, { u: { slayDeparture: a.id }, s: { ap: 0 } }); p.skyMove(b.id);
assert.strictEqual(u.playerIsl, a.id); assert.strictEqual(u.freeFerryTrips, 1);
route(100, { s: { over: true } }); p.skyMove(b.id);
assert.strictEqual(u.playerIsl, a.id); assert.strictEqual(u.freeFerryTrips, 1);

// Real multi-stack battles must agree with the same preview shown to players.
function enemy(id, size, isl = a.id) { return { id, size, base: size, isl, type: 'sword' }; }
function army() {
  Object.assign(s.player, { sword: 50, shield: 35, dragoon: 0, bomber: 4, xbow: 0, atk: 3, def: 3 });
  s.player.elite = { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 };
  Object.assign(s, { commander: 'yan', gold: 0, deadTotal: 0, treasures: [], over: false });
  s.skills = { a: 0, b: 0 }; u.alert = 0;
}
route(1); army();
u.enemies = [enemy(1, 15), enemy(2, 25), enemy(3, 7, b.id)];
let preview = p.previewBattleSequence(u.enemies.filter(e => e.isl === a.id), { layer: 'upper' });
assert(preview.won); assert.strictEqual(preview.rounds[1].enemyHeadcount, 23);
p.skyResolveBattles();
assert.strictEqual(p.armyTotal(), preview.afterHeadcount);
assert.deepStrictEqual(Array.from(u.enemies, e => e.id), [3]);
assert.strictEqual(s.gold, 8);
route(1); army();
u.enemies = [enemy(4, 15), enemy(5, 1), enemy(6, 7, b.id)];
preview = p.previewBattleSequence(u.enemies.filter(e => e.isl === a.id), { layer: 'upper' });
assert(preview.won); assert.strictEqual(preview.rounds.length, 1);
p.skyResolveBattles();
assert.strictEqual(p.armyTotal(), preview.afterHeadcount);
assert.deepStrictEqual(Array.from(u.enemies, e => e.id), [6]);
assert.strictEqual(s.gold, 3); // splash-only elimination does not duplicate battle bounty.
route(1); army(); s.commander = 'bai'; s.skills.b = 1;
u.enemies = [enemy(7, 15), enemy(8, 25)];
preview = p.previewBattleSequence(u.enemies, { layer: 'upper', ambush: true });
assert(preview.won);
p.skyResolveBattles(true);
assert.strictEqual(p.armyTotal(), preview.afterHeadcount);
assert.strictEqual(u.enemies.length, 0);
route(1); army(); Object.assign(s.player, { sword: 1, shield: 0, bomber: 4, atk: 0, def: 0 });
u.enemies = [enemy(9, 400), enemy(10, 5)];
assert.strictEqual(p.skyResolveBattles(), false);
assert(s.over);
assert.deepStrictEqual(Array.from(u.enemies, e => e.size), [400, 5]);
assert.strictEqual(s.gold, 0);
route(100, { a: { ferry: 'dead' } }); p.skyMove(b.id);
assert.strictEqual(u.playerIsl, a.id); assert.strictEqual(u.freeFerryTrips, 1);

// Entering the same generated upper world must not refill either kind of island stock.
const special = u.islands.find(i => i.type === 'dragoon' || i.type === 'bomber');
const normal = u.islands.find(i => i.type === 'normal');
special.stock = 0; normal.mercStock = 0; s.over = false;
s.layer = 'mid'; p.gotoUpper('crack', 1);
s.layer = 'mid'; p.gotoUpper('crack', 1);
assert.strictEqual(special.stock, 0); assert.strictEqual(normal.mercStock, 0);
u.playerIsl = special.id; s.gold = 100; p.upperAction('expand'); assert.strictEqual(s.gold, 100);
u.playerIsl = normal.id; p.upperAction('hire-sword'); assert.strictEqual(s.gold, 100);
console.log('Upper ferry, splash ordering, rewards, interruption and persistent stock regressions passed.');
