'use strict';
const assert = require('assert');
const { createGame } = require('./balance_harness');

function setup(classic = false) {
  const game = createGame(12345);
  if (classic) game.probe.resetGameState(12345, true);
  game.window.eval(`window.__core = { openShop, ABYSS_POOL, loadState, SKILL_POINT_CAP };
    window.__messages = []; const originalLog = log;
    log = function (message, ...args) { window.__messages.push(message); return originalLog(message, ...args); };`);
  const { probe: p, window: w } = game;
  const r = p.room(p.S.player.x, p.S.player.y);
  r.shop = true; r.shopSpecial = 'skill';
  r.shopStock = { ram: 1, bomb: 2, march: 1, skill: 1, treasure: 1, promote: 1 };
  p.S.wood = 100; p.S.gold = 20; p.S.ap = 3; p.S.skills = { a: 0, b: 0 }; p.S.skillPts = 0;
  return { game, p, w, r, S: p.S, core: w.__core };
}
function cards(w) { return [...w.document.querySelectorAll('#shop-items .shop-card')]; }
function namedCard(w, name) { return cards(w).find(c => c.querySelector('.si-name').textContent === name); }
function shop(x) { x.core.openShop(x.r); }
function skillButton(x) { return namedCard(x.w, '兵法心得').querySelector('button'); }
function state(x) { return [x.S.wood, x.S.gold, x.S.skillPts, x.r.shopStock.skill, x.S.ap]; }

{
  const x = setup(); shop(x);
  const ram = namedCard(x.w, '攻城槌');
  const gold = ram.querySelector('[data-cur="gold"]');
  assert.match(gold.textContent, /3/); assert.match(ram.querySelector('[data-cur="wood"]').textContent, /8/);
  x.S.gold = 3; gold.click();
  assert.strictEqual(x.S.gold, 0); assert.strictEqual(x.p.siegeRamCount(), 1);
  assert.strictEqual(x.r.shopStock.ram, 0); assert.strictEqual(x.S.ap, 3);
  gold.click(); assert.strictEqual(x.p.siegeRamCount(), 1);
  x.game.dispose();
}
{
  const x = setup(); x.S.gold = 4; x.S.wood = 0; shop(x);
  namedCard(x.w, '资源汇兑').querySelector('[data-way="wood"]').click();
  namedCard(x.w, '攻城槌').querySelector('[data-cur="wood"]').click();
  assert.strictEqual(x.S.gold, 0); assert.strictEqual(x.S.wood, 4);
  assert.strictEqual(x.p.siegeRamCount(), 1); assert.strictEqual(x.S.ap, 3);
  x.game.dispose();
}
{
  const x = setup(); x.S.gold = 2; shop(x);
  namedCard(x.w, '攻城槌').querySelector('[data-cur="gold"]').click();
  assert.strictEqual(x.S.gold, 2); assert.strictEqual(x.r.shopStock.ram, 1); assert.strictEqual(x.p.siegeRamCount(), 0);
  x.S.siegeRams = [2, 2]; x.S.gold = 10;
  namedCard(x.w, '攻城槌').querySelector('[data-cur="gold"]').click();
  assert.strictEqual(x.S.gold, 10); assert.strictEqual(x.r.shopStock.ram, 1);
  shop(x); assert(namedCard(x.w, '攻城槌').querySelector('[data-cur="gold"]').disabled);
  x.game.dispose();
}
{
  const x = setup(); shop(x); skillButton(x).click();
  assert.deepStrictEqual(state(x), [80, 20, 1, 0, 3]);
  assert.strictEqual(x.p.UI.mid.can('shop-skill'), false);
  x.p.doAction('shop-skill'); assert.deepStrictEqual(state(x), [80, 20, 1, 0, 3]);
  x.game.dispose();
}
{
  const x = setup(); shop(x); const stale = skillButton(x);
  assert.strictEqual(x.p.UI.mid.can('shop-skill'), true);
  x.p.doAction('shop-skill'); assert.deepStrictEqual(state(x), [80, 20, 1, 0, 3]);
  stale.click(); assert.deepStrictEqual(state(x), [80, 20, 1, 0, 3]);
  shop(x); assert(skillButton(x).disabled);
  const other = x.S.rooms.find(r => r !== x.r && !r.collapsed);
  other.shop = true; other.shopSpecial = 'skill'; other.shopStock = { ram: 1, bomb: 2, march: 1, skill: 1 };
  x.S.player.x = other.x; x.S.player.y = other.y;
  assert.strictEqual(x.p.UI.mid.can('shop-skill'), true);
  x.p.doAction('shop-skill'); assert.strictEqual(other.shopStock.skill, 0); assert.strictEqual(x.S.wood, 60); assert.strictEqual(x.S.skillPts, 2);
  other.shopSpecial = 'promote'; other.shopStock.skill = 1;
  assert.strictEqual(x.p.UI.mid.can('shop-skill'), false);
  x.p.doAction('shop-skill'); assert.strictEqual(other.shopStock.skill, 1); assert.strictEqual(x.S.wood, 60);
  x.game.dispose();
}
{
  const x = setup(); x.S.wood = 19; shop(x);
  assert.strictEqual(x.p.UI.mid.can('shop-skill'), false);
  skillButton(x).click(); x.p.doAction('shop-skill'); assert.deepStrictEqual(state(x), [19, 20, 0, 1, 3]);
  x.S.wood = 100; x.S.skillPts = x.core.SKILL_POINT_CAP;
  shop(x); assert(skillButton(x).disabled); assert.strictEqual(x.p.UI.mid.can('shop-skill'), false);
  x.p.doAction('shop-skill'); assert.deepStrictEqual(state(x), [100, 20, x.core.SKILL_POINT_CAP, 1, 3]);
  x.game.dispose();
}
{
  const x = setup(); x.p.genLower(); x.S.layer = 'lower';
  const flute = x.core.ABYSS_POOL.find(t => t.key === 'home-flute');
  x.S.treasures = [flute]; x.S.lower.returnBonus = 0.3;
  x.p.useTreasure(0); assert.strictEqual(x.S.treasures.length, 1); assert.strictEqual(x.S.lower.returnBonus, 0.3);
  x.S.lower.returnBonus = 0.25; x.p.useTreasure(0);
  assert.strictEqual(x.S.treasures.length, 0); assert.strictEqual(x.S.lower.returnBonus, 0.3);
  assert.match(x.w.__messages.at(-1), /带出率 \+5%/);
  x.game.dispose();
}
{
  const x = setup(); x.S.wood = 12;
  x.p.doAction('shop-bomb');
  assert.strictEqual(x.S.wood, 0); assert.strictEqual(x.r.shopStock.bomb, 1);
  assert.strictEqual(x.S.ap, 3);
  x.game.dispose();
}
{
  const x = setup();
  const saved = { ...x.S, skillShopBought: 4 };
  assert.strictEqual(x.core.loadState(saved), true);
  assert.strictEqual('skillShopBought' in x.S, false);
  x.game.dispose();
}
{
  const x = setup(), p = x.S.player;
  x.S.commander = 'yan'; x.S.layer = 'mid'; x.r.life = 150;
  Object.assign(p, { sword: 50, shield: 35, dragoon: 0, bomber: 4, xbow: 0, atk: 3, def: 3 });
  x.S.enemies = [
    { id: 101, x: p.x, y: p.y, size: 15, base: 15, type: 'sword', guard: true },
    { id: 102, x: p.x, y: p.y, size: 25, base: 25, type: 'shield', guard: true },
  ];
  const preview = x.p.previewBattleSequence(x.S.enemies, { layer: 'mid', room: x.r });
  assert(preview.won); assert.strictEqual(preview.rounds[1].enemyHeadcount, 23);
  x.p.resolveRoomBattles();
  assert.strictEqual(x.p.armyTotal(), preview.afterHeadcount);
  assert.strictEqual(x.S.enemies.length, 0);
  x.game.dispose();
}
{
  const x = setup(), p = x.S.player;
  x.S.commander = 'yan'; x.S.layer = 'mid'; x.r.life = 150;
  Object.assign(p, { sword: 50, shield: 35, dragoon: 0, bomber: 4, xbow: 0, atk: 3, def: 3 });
  x.S.enemies = [
    { id: 103, x: p.x, y: p.y, size: 15, base: 15, type: 'sword', guard: true },
    { id: 104, x: p.x, y: p.y, size: 1, base: 1, type: 'shield', role: 'supply', heavy: true, cargo: 8 },
  ];
  const before = x.S.wood, preview = x.p.previewBattleSequence(x.S.enemies, { layer: 'mid', room: x.r });
  assert.strictEqual(preview.rounds.length, 1);
  x.p.resolveRoomBattles();
  assert.strictEqual(x.p.armyTotal(), preview.afterHeadcount);
  assert.strictEqual(x.S.supplyDenied, 1); assert.strictEqual(x.S.supplyHeavyDenied, 1);
  assert.strictEqual(x.S.wood, before + x.p.CONFIG.SUPPLY_WOOD);
  assert.strictEqual(x.S.enemies.length, 0);
  x.game.dispose();
}
{
  const x = setup(), p = x.S.player;
  x.S.commander = 'bai'; x.S.skills.b = 1; x.S.layer = 'mid'; x.r.life = 150;
  Object.assign(p, { sword: 50, shield: 35, dragoon: 0, bomber: 4, xbow: 0, atk: 3, def: 3 });
  x.S.enemies = [
    { id: 105, x: p.x, y: p.y, size: 15, base: 15, type: 'sword', guard: true },
    { id: 106, x: p.x, y: p.y, size: 25, base: 25, type: 'shield', guard: true },
  ];
  const preview = x.p.previewBattleSequence(x.S.enemies, { layer: 'mid', room: x.r, ambush: true });
  assert(preview.won); assert.strictEqual(preview.rounds[1].enemyHeadcount, 23);
  x.w.eval('enemyPhase()');
  assert.strictEqual(x.p.armyTotal(), preview.afterHeadcount);
  assert.strictEqual(x.S.enemies.length, 0);
  x.game.dispose();
}
{
  const x = setup(true), { S, w } = x;
  S.day = 32;
  const e = { id: 44, size: 30, type: 'sword', x: 0, y: 0 };
  S.enemies = [e];
  Object.assign(S.player, { x: 3, y: 0 });
  S.war.report = { x: 3, y: 0, day: S.day };
  S.basePos = { x: x.p.CONFIG.W - 1, y: x.p.CONFIG.H - 1 };
  w.eval(`for (const r of S.rooms) for (const dir in r.edges) r.edges[dir] = false;
    setEdge(1,0,2,0,true); setEdge(2,0,3,0,true);
    markConstructedWall(edgeKey(0,0,1,0));`);
  assert.match(w.eval('campWarnings(bfsDistEnemy(3,0))'), /破门/);
  w.eval('enemyPhase()');
  assert.strictEqual(e.x, 0);
  assert(w.eval('edgeOpen(0,0,1,0)'));
  S.day++;
  x.p.room(1, 0).partition = 'v';
  w.eval('enemyPhase()');
  assert.strictEqual(e.x, 0);
  assert.strictEqual(x.p.room(1, 0).partition, null);
  S.day++;
  x.p.room(2, 0).camp = true;
  w.eval('genUpper()');
  S.upper.airSupport = true;
  w.eval('requestAirSupport()');
  w.__tev.buttons[0].cb();
  w.eval('enemyPhase()');
  assert.strictEqual(e.x, 0);
  assert(!S.upper.airSupport);
  x.game.dispose();
}
{
  const x = setup(), { S, w } = x;
  x.p.genLower(); S.layer = 'lower';
  const L = S.lower;
  L.edges = [{ a: 0, b: 1, built: true }, { a: 1, b: 2 }, { a: 2, b: 3 }];
  L.plat = 0; L.rage = 60;
  const rb = { id: 1, plat: 2, size: 8, stage: 'occupy' };
  L.rebels = [rb];
  w.eval('rebelPlanIntent(S.lower.rebels[0])');
  assert(!L.edges[0].broken);
  w.eval('rebelPhase()');
  assert(L.edges[0].broken);
  assert.strictEqual(w.eval('lowerBfs(0)[1]'), undefined);
  L.rebels = []; L.rage = 30;
  w.eval('lowerEndDay(); lowerEndDay()');
  assert(L.edges[0].broken);
  w.eval('lowerEndDay()');
  assert.strictEqual(w.eval('lowerBfs(0)[1]'), 1);
  Object.assign(L, { veinNode: 0, veinLinked: true, rage: 80, rebels: [rb] });
  Object.assign(rb, { plat: 2, isolated: false });
  w.eval('rebelPlanIntent(S.lower.rebels[0])');
  const before = w.eval('earthSiegeForecast("assault").enemyPower');
  w.eval('rebelPhase()');
  assert(w.eval('earthSiegeForecast("assault").enemyPower') > before);
  L.edges[0].broken = true;
  assert.strictEqual(w.eval('earthSiegeForecast("assault").enemyPower'), before);
  x.game.dispose();
}
{
  const x = setup(), { S, w } = x;
  w.eval('genUpper()'); S.layer = 'upper';
  const [a, b] = S.upper.islands;
  a.assimilated = b.assimilated = true;
  S.upper.playerIsl = a.id;
  const gold = S.gold;
  w.eval('upperAction("port-transport")');
  w.__tev.buttons.find(btn => btn.t.includes('失落币')).cb();
  assert.strictEqual(S.gold, gold - 2);
  S.upper.playerIsl = b.id;
  w.eval('upperAction("port-transport")');
  w.__tev.buttons[0].cb();
  assert.strictEqual(S.gold, gold);
  const ap = S.ap;
  b.crack = 1; x.r.tunnel = true;
  w.eval('S.explored.add(idx(S.player.x, S.player.y)); upperAction("use-crack")');
  w.__tev.buttons.at(-1).cb();
  assert.strictEqual(S.ap, ap);
  assert.strictEqual(S.layer, 'upper');
  w.eval('upperAction("use-crack")');
  w.__tev.buttons.find(btn => btn.t.includes('甬道 (' + x.r.x + ',' + x.r.y + ')')).cb();
  assert.strictEqual(S.layer, 'mid');
  assert.strictEqual(S.ap, ap - 1);
  x.game.dispose();
}
{
  const x = setup(), { S, w } = x;
  Object.assign(S.player, { sword: 0, shield: 20, dragoon: 0, bomber: 10, xbow: 10 });
  const raid = w.eval('previewSiegeSkirmish(30).playerPower');
  const field = w.eval('unitPower(S.player, "shield", false, false)');
  assert(raid > field);
  const ambush = w.eval('playerPower("shield", false, true)');
  x.r.camp = true;
  assert(w.eval('playerPower("shield", false, true)') > ambush);
  assert.strictEqual(w.eval('playerPower("shield", false, false)'), field);
  w.eval('loseFraction(0.3)');
  assert.strictEqual(S.player.shield, 10);
  assert.strictEqual(S.player.bomber, 10);
  assert.strictEqual(S.player.xbow, 7);
  x.game.dispose();
}
{
  const x = setup(), { S, w } = x;
  S.enemies = []; S.supplyNextWave = x.p.CONFIG.SUPPLY_DAYS.length;
  const total = S.garrison;
  for (const [day, role] of [[8, 'sweeper'], [15, 'patrol'], [22, 'blocker']]) {
    S.day = day - 1;
    w.eval('advanceMidWorldNight(S.spawn)');
    const e = S.enemies.at(-1);
    assert.strictEqual(e.role, role);
    assert.strictEqual(e.size, 20);
    assert.strictEqual(S.garrison, total - 20 * (day - 1) / 7);
    S.enemies = [];
  }
  assert.strictEqual(S.garrison, S.war.standing);
  S.day = 28; w.eval('advanceMidWorldNight(S.spawn)');
  assert.strictEqual(S.enemies.length, 0);
  x.game.dispose();
}
{
  const x = setup(true), { S, w } = x;
  S.day = 10;
  Object.assign(S.player, { x: 5, y: 0 });
  S.basePos = { x: 9, y: 7 };
  w.eval('for(let i=0;i<5;i++) setEdge(i,0,i+1,0,true)');
  const e = { id: 40, x: 0, y: 0, type: 'shield', role: 'sweeper', royal: true, size: 20 };
  S.enemies = [e];
  const camp = x.p.room(1, 0); camp.camp = true;
  w.eval('enemyPhase()');
  assert(camp.camp && e.invest != null);
  assert(x.core.loadState({...S}));
  S.day++; w.eval('enemyPhase()');
  assert(!x.p.room(1, 0).camp);
  S.enemies = [{ id: 11, role: 'scout', size: 6, x: 2, y: 0 }];
  w.eval('updateFieldIntel(S.player,true)');
  assert.strictEqual(S.war.report.x, 5);
  S.enemies = []; S.day += 2; S.player.x = 4;
  w.eval('updateFieldIntel(S.player,true)');
  assert.strictEqual(S.war.report.x, 5);
  assert(w.eval('gridGap(searchPoint({id:1}, S.war.report), S.war.report) > 0'));
  x.game.dispose();
}
{
  const x = setup(), { S, w } = x;
  S.enemies = []; S.commander = 'yan'; S.layer = 'mid';
  S.day = 15; w.eval('updateRetreatTimeline()');
  assert(S.retreatPlan && S.altRetreat && !S.retreat);
  const first = S.retreatPlan, other = S.altRetreat;
  S.day = 22; w.eval('updateRetreatTimeline()');
  assert.strictEqual(S.retreat.x, first.x); assert.strictEqual(S.altRetreat.y, other.y);
  S.basePos = { x: 9, y: 7 };
  S.retreat = { x: 9, y: 0 }; S.altRetreat = { x: 0, y: 0 };
  Object.assign(S.player, { x: 0, y: 1 });
  w.eval(`for (const r of S.rooms) {
    r.base = false; r.collapsed = false; r.mergedInto = null; r.omen = false;
    for (const dir in r.edges) r.edges[dir] = false;
  }
  for (let i=0;i<9;i++) setEdge(i,0,i+1,0,true);
  setEdge(0,0,0,1,true);`);
  const camp = x.p.room(0, 1);
  camp.camp = true; camp.garrisonXbow = 2;
  S.buildPts = 1;
  w.eval('doAction("relay-build")');
  assert(camp.relay); assert.strictEqual(S.wood, 92); assert.strictEqual(S.buildPts, 0);
  S.day = 21; assert(!w.eval('UI.mid.can("relay")'));
  S.day = 22;
  w.eval('doAction("relay"); doAction("relay")');
  assert.strictEqual(S.ap, 3); assert(camp.relay && !S.pendingCell);
  for (const at of [3,4,5]) {
    assert.strictEqual(w.eval('relayPlan().steps'), at);
    S.enemies.push({id: at, size: 10, type: 'sword', x: at, y: 0});
  }
  assert.strictEqual(w.eval('relayPlan()'), null);
  S.enemies = [];
  w.eval('doAction("relay"); onCellClick(3,0)');
  assert.strictEqual(S.player.x, 3); assert.strictEqual(S.ap, 2);
  assert(S.relayUsed && camp.camp && !camp.relay && S.retreatAlarm);
  assert.strictEqual(camp.garrisonXbow, 2);
  assert(!w.eval('UI.mid.can("relay-build")'));
  S.player.x = 0; assert(w.eval('UI.mid.can("retreat")'));
  x.game.dispose();
}
{
  const x = setup(true), { S, w } = x;
  S.layer = 'mid'; S.basePos = { x: 7, y: 0 }; S.garrison = 75;
  Object.assign(S.player, { x: 7, y: 4 });
  w.eval('for(let x=0;x<6;x++)setEdge(x,0,x+1,0,true)');
  const guard = {id: 71, royal: true, x: 2, y: 0, size: 17, type: 'shield', role: 'sweeper'};
  const far = {...guard, x: 0, id: 72}; S.enemies = [far, guard];
  w.eval('callRoyalGuard()');
  assert(guard.returning && !far.returning);
  w.eval('marchRoyalGuard(S.enemies[1])');
  assert.strictEqual(guard.x, 4); assert.strictEqual(S.garrison, 75);
  x.p.room(5,0).camp = true; x.p.room(5,0).garrisonXbow = 2;
  S.day++; w.eval('marchRoyalGuard(S.enemies[1])');
  assert.strictEqual(guard.size, 13); assert.strictEqual(guard.x, 4);
  S.day++; w.eval('marchRoyalGuard(S.enemies[1]); callRoyalGuard()');
  assert.strictEqual(S.garrison, 88); assert.deepStrictEqual(S.enemies.map(e=>e.id).join(','),'72');
  assert(!far.returning);
  x.game.dispose();
}
console.log('Core economy regressions passed');
