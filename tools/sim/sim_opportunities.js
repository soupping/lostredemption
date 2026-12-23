'use strict';

/*
 * 三层机会卡与 situationOpportunityTrace 行为回归。
 *
 * 只验证消费者可见边界：卡片文案的事实类型、已知目标是否保留、迷雾不泄露、
 * 路径与实际开放边一致、点击只改追踪、目标消耗/换层后不自动改选。
 * 这里复用 balance_harness 的真实浏览器脚本与 node:vm 运行时，不复制游戏规则。
 */
const assert = require('node:assert/strict');
const { createGame } = require('./balance_harness');

// 浏览器脚本来自独立的 VM；断言比较可序列化数据，不比较运行域原型。
function assertDataEqual(actual, expected, message) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message);
}

function fresh(seed = 20261029) {
  const game = createGame(seed);
  const S = game.probe.S;
  S.commander = 'yan';
  S.over = false;
  S.campaignRoute = 'retreat';
  S.trackedSituation = null;
  S.goalTarget = null;
  return game;
}

function blankRoom(x, y) {
  return {
    x, y, life: 100, resource: false, shop: false, omen: false, crack: 0, crackUsed: false,
    tunnel: false, collapsed: false, scorched: false, base: false, mergedInto: null, area: 1,
    visited: false, partition: null, safeActive: false, safeUseStreak: 0, safeLastUseDay: 0,
    edges: { n: false, e: false, s: false, w: false },
  };
}

function midMap(game) {
  const P = game.probe, S = P.S, W = P.CONFIG.W, H = P.CONFIG.H;
  S.rooms = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) S.rooms.push(blankRoom(x, y));
  S.basePos = { x: W - 1, y: H - 1 };
  S.rooms[P.idx(S.basePos.x, S.basePos.y)].base = true;
  S.player.x = 1; S.player.y = 1;
  Object.assign(S.player, { sword: 8, shield: 0, dragoon: 0, bomber: 0, xbow: 0, atk: 0, def: 0 });
  S.explored = new Set([P.idx(1, 1)]);
  S.enemies = [];
  S.noisePings = [];
  S.goldWalls = {};
  S.brokenEdges = new Set();
  S.constructedWalls = new Set();
  S.layer = 'mid';
  S.upper = null;
  S.lower = null;
  S.day = 1;
  S.ap = 3;
  S.buildPts = 1;
  S.wood = 5;
  S.gold = 8;
  S.freeMoves = 0;
  S.garrison = 0;
  S.bombs = 1;
  S.siegeRams = [];
  S.retreat = null;
  S.retreatPlan = null;
  S.safeVisitedToday = [];
  return S;
}

function link(game, ax, ay, bx, by) {
  game.window.setEdge(ax, ay, bx, by, true);
}
function corridor(game, y, fromX, toX) {
  for (let x = fromX; x < toX; x++) link(game, x, y, x + 1, y);
}
function reveal(game, ...coords) {
  const S = game.probe.S, P = game.probe;
  for (const [x, y] of coords) S.explored.add(P.idx(x, y));
}
function lock(S, target) {
  S.trackedSituation = 'opportunity';
  S.goalTarget = target;
}

function setupUpper(game) {
  const S = game.probe.S;
  S.layer = 'upper';
  S.lower = null;
  S.freeMoves = 0;
  S.upper = {
    islands: [
      { id: 0, x: 0, y: 0, type: 'normal', treasure: false, ferry: 'alive', regrow: 0, guard: 0,
        crack: 0, tunnel: false, boon: null, stock: 0, mercStock: 8, assimilated: false },
      { id: 1, x: 6, y: 0, type: 'dragoon', treasure: false, ferry: 'alive', regrow: 0, guard: 0,
        crack: 0, tunnel: false, boon: null, stock: 5, mercStock: 8, assimilated: false },
      { id: 2, x: 2, y: 0, type: 'normal', treasure: false, ferry: 'dead', regrow: 2, guard: 0,
        crack: 0, tunnel: false, boon: 'thunder', stock: 0, mercStock: 8, assimilated: false },
      { id: 3, x: 20, y: 0, type: 'normal', treasure: true, ferry: 'alive', regrow: 0, guard: 0,
        crack: 0, tunnel: false, boon: null, stock: 0, mercStock: 8, assimilated: false },
      { id: 4, x: 4, y: 0, type: 'watchtower', treasure: false, ferry: 'alive', regrow: 0, guard: 0,
        crack: 0, tunnel: false, boon: null, stock: 0, mercStock: 8, assimilated: false,
        watchDefeated: true },
    ],
    enemies: [], playerIsl: 0, entries: 0, enemySeq: 0, alert: 0, ferryBoost: false, freeFerryTrips: 0,
    hoverIsl: null, inspectIsl: null, lureTurns: 0, revealed: false, rangeBonus: 0,
    pushFrom: null, pushMode: false, pushSel: null, slayDeparture: null,
    watchtowerId: 4, watchIntroShown: false, patrolTypeBag: [],
  };
  S.trackedSituation = null;
  S.goalTarget = null;
  return S;
}

function setupLower(game) {
  const S = game.probe.S;
  S.layer = 'lower';
  S.upper = null;
  const platform = (id, x, y, extra = {}) => ({
    id, x, y, tribe: 0, reward: 0, treasure: false, echo: false, seen: false,
    injected: false, pollutedUntil: 0, pollutionTriggeredDay: 0, ...extra,
  });
  S.lower = {
    platforms: [
      platform(0, 0, 0, { seen: true }),
      platform(1, 3, 0, { seen: true, treasure: true }),
      platform(2, 1.5, 0),
      platform(3, 5, 0, { seen: true, echo: true }),
    ],
    edges: [
      { a: 0, b: 2, broken: false },
      { a: 2, b: 1, broken: false },
      { a: 0, b: 3, broken: false },
    ],
    plat: 0, day: 1, rage: 0, rebels: [], conquered: 0, capBonus: 0,
    army: 0, initial: 0, outsideDays: 1, recentRoutes: [],
    injectUsed: 0, tributeUsed: 0, underpassUsed: false,
  };
  S.trackedSituation = null;
  S.goalTarget = null;
  return S;
}

function assertPathAdjacentMid(path) {
  for (let i = 1; i < path.length; i++) {
    assert.equal(Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y), 1);
  }
  for (const p of path) {
    assert.equal(p.x % 1, 0.5, '中层路径必须使用格中心 x+0.5');
    assert.equal(p.y % 1, 0.5, '中层路径必须使用格中心 y+0.5');
  }
}

function testMidFogAndOpenness() {
  const game = fresh();
  try {
    const P = game.probe, S = P.S;
    midMap(game);
    corridor(game, 1, 1, 6);
    const target = P.room(6, 1);
    target.resource = true;
    lock(S, { layer: 'mid', x: 6, y: 1 });
    assert.equal(game.window.situationOpportunityTrace(), null, '未知目标本身不得被定位');
    assert.equal(game.window.situationCards().find(c => c.id === 'opportunity').target, null);
    reveal(game, [6, 1]);
    let trace = game.window.situationOpportunityTrace();
    assertDataEqual(trace.target, { x: 6.5, y: 1.5 });
    assert.equal(trace.reachable, false);
    assertDataEqual(trace.path, [], '未探索的中间节点不能出现在路径里');
    assert.equal(S.trackedSituation, 'opportunity', '已知但暂时无路仍应保留可定位目标');
    const blockedCard = game.window.situationCards().find(c => c.id === 'opportunity');
    assertDataEqual(blockedCard.target, { layer: 'mid', x: 6, y: 1 }, '不可达时卡片仍保留目标');
    assert.ok(blockedCard.text.includes('资源房'));
    assert.ok(blockedCard.text.includes('已知道路不通'));

    reveal(game, [5, 1]);
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true);
    assert.equal(trace.path.length, 6);
    assertDataEqual(trace.path[0], { x: 1.5, y: 1.5 });
    assertDataEqual(trace.path[trace.path.length - 1], { x: 6.5, y: 1.5 });
    assertPathAdjacentMid(trace.path);
    const dp = P.bfsDist(S.player.x, S.player.y);
    for (const pt of trace.path) {
      const x = pt.x - 0.5, y = pt.y - 0.5;
      const visible = Number.isFinite(dp[P.idx(x, y)]) && dp[P.idx(x, y)] <= P.CONFIG.VISION;
      assert.ok(S.explored.has(P.idx(x, y)) || visible || (x === 1 && y === 1),
        `路径不得经过未知节点 (${x},${y})`);
    }
    console.log('中层：迷雾中的中间节点不泄露；目标保留；已知节点开放后恢复真实路径；类型文案正确');
  } finally { game.dispose(); }
}

function testMidObstaclesCapacityAndMergedRoom() {
  const game = fresh();
  try {
    const P = game.probe, S = P.S;
    midMap(game);
    corridor(game, 1, 1, 3);
    reveal(game, [3, 1]);
    const mid = P.room(2, 1), target = P.room(3, 1);
    target.resource = true;
    lock(S, { layer: 'mid', x: 3, y: 1 });

    mid.collapsed = true;
    let trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, false);
    assertDataEqual(trace.path, []);
    mid.collapsed = false;
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true);
    assert.equal(trace.path.length, 3);

    game.window.setEdge(2, 1, 3, 1, false);
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, false, '封门后不能沿旧路线穿墙');
    assertDataEqual(trace.path, []);
    game.window.setEdge(2, 1, 3, 1, true);
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true, '开门后路线应立即恢复');

    mid.life = 10;
    S.player.sword = 40;
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, false, '军团装不下的中间房间不能穿过');
    assertDataEqual(trace.path, []);
    mid.life = 100;
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true);

    // 王城不可作为穿行节点。
    midMap(game);
    corridor(game, 1, 1, 3);
    reveal(game, [3, 1]);
    P.room(2, 1).base = true;
    P.room(3, 1).resource = true;
    lock(S, { layer: 'mid', x: 3, y: 1 });
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, false, '中层不得穿过王城');
    assertDataEqual(trace.path, []);

    // 合房内部免费通行，容量只按整组合并房计算。
    midMap(game);
    corridor(game, 1, 1, 2);
    reveal(game, [2, 1]);
    const a = P.room(1, 1), b = P.room(2, 1);
    b.resource = true;
    a.area = 2;
    b.mergedInto = { x: 1, y: 1 };
    S.player.sword = 150;   // 单格 112 装不下，合并房 224 装得下
    lock(S, { layer: 'mid', x: 2, y: 1 });
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true, '合房内部通行不应被单格容量误挡');
    assert.equal(trace.path.length, 2);
    console.log('中层：塌房/容量/王城阻断路径；合并房内部通行按整组容量判断');
  } finally { game.dispose(); }
}

function testLowerKnownOnly() {
  const game = fresh();
  try {
    const P = game.probe, S = P.S;
    midMap(game);
    setupLower(game);
    lock(S, { layer: 'lower', id: 1 });
    let trace = game.window.situationOpportunityTrace();
    assertDataEqual(trace.target, { x: 3, y: 0 });
    assert.equal(trace.reachable, false);
    assertDataEqual(trace.path, [], '不能借未见过平台绕路');
    let text = game.window.situationCards().find(c => c.id === 'opportunity').text;
    assert.ok(text.includes('宝藏台'));
    assert.ok(text.includes('已知道路不通'));

    S.lower.platforms[2].seen = true;
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true);
    assert.equal(trace.path.length, 3);
    assertDataEqual(trace.path, [{ x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 3, y: 0 }]);

    S.lower.edges[1].broken = true;
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, false, '断边后不能保留旧路线');
    assertDataEqual(trace.path, []);
    S.lower.edges[1].broken = false;
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true);

    console.log('下层：只走已见平台和未断通道；断边保留目标；类型文案正确');
  } finally { game.dispose(); }
}

function testUpperRoutes() {
  const game = fresh();
  try {
    const P = game.probe, S = P.S;
    midMap(game);
    setupUpper(game);
    lock(S, { layer: 'upper', id: 2 });
    let trace = game.window.situationOpportunityTrace();
    assertDataEqual(trace.target, { x: 2, y: 0 });
    assert.equal(trace.reachable, true, '目的地摆渡人死亡不应阻断我方出发航线');
    assertDataEqual(trace.path, [{ x: 0, y: 0 }, { x: 2, y: 0 }]);

    S.upper.islands[0].ferry = 'dead';
    lock(S, { layer: 'upper', id: 1 });
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, false, '出发岛摆渡人不在时航线受限');
    assertDataEqual(trace.path, []);
    assertDataEqual(trace.target, { x: 6, y: 0 });

    S.upper.islands[0].ferry = 'alive';
    lock(S, { layer: 'upper', id: 3 });
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, false, '超出当前航程同样只保留目标');
    assertDataEqual(trace.path, []);

    S.upper.freeFerryTrips = 1;
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true, '航路契约应让远岛直航可达');
    assert.equal(trace.path.length, 2, '只画当前一次直航，不推测跳岛');
    assertDataEqual(trace.path, [{ x: 0, y: 0 }, { x: 20, y: 0 }]);
    S.upper.freeFerryTrips = 0;

    S.freeMoves = 1;
    lock(S, { layer: 'upper', id: 1 });
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true, '免费移动应让本程免费但仍有航路');
    S.freeMoves = 0;

    S.ap = 0;
    lock(S, { layer: 'upper', id: 1 });
    trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true, '路线只表示通路，不因当前 AP 不足而消失');
    S.ap = 3;

    lock(S, { layer: 'upper', id: 4 });
    assert.equal(game.window.situationOpportunityTrace(), null, '已完成巡天台不再算未完成收益');

    S.upper.islands[1].stock = 0;
    lock(S, { layer: 'upper', id: 1 });
    assert.equal(game.window.situationOpportunityTrace(), null, '特异兵配额耗尽的目标不再有效');
    console.log('上层：出发摆渡人/航程/契约/免费移动/死亡目的地语义正确；只画直接航线；耗尽目标失效');
  } finally { game.dispose(); }
}

function testClickAndStickyTarget() {
  const game = fresh();
  try {
    const P = game.probe, S = P.S;
    midMap(game);
    corridor(game, 1, 1, 5);
    reveal(game, [2, 1], [3, 1], [5, 1]);
    P.room(3, 1).resource = true;
    P.room(5, 1).shop = true;
    game.window.scenGoalTick();
    const button = game.window.document.querySelector('#goal-panel [data-sit="opportunity"]');
    assert.ok(button, '态势板应生成机会卡');
    const before = {
      ap: S.ap, wood: S.wood, gold: S.gold, day: S.day, freeMoves: S.freeMoves,
      player: JSON.stringify(S.player), rng: JSON.stringify(S.rng),
    };
    button.dispatchEvent(new game.window.MouseEvent('click', { bubbles: true }));
    assert.equal(S.trackedSituation, 'opportunity');
    assertDataEqual(S.goalTarget, { layer: 'mid', x: 3, y: 1 });
    assertDataEqual({
      ap: S.ap, wood: S.wood, gold: S.gold, day: S.day, freeMoves: S.freeMoves,
      player: JSON.parse(JSON.stringify(S.player)), rng: JSON.parse(JSON.stringify(S.rng)),
    }, { ...before, player: JSON.parse(before.player), rng: JSON.parse(before.rng) });

    game.window.document.querySelector('#goal-panel [data-sit="opportunity"]')
      .dispatchEvent(new game.window.MouseEvent('click', { bubbles: true }));
    assert.equal(S.trackedSituation, null, '再次点击应取消追踪');
    assert.equal(S.goalTarget, null);
    game.window.document.querySelector('#goal-panel [data-sit="opportunity"]')
      .dispatchEvent(new game.window.MouseEvent('click', { bubbles: true }));
    assert.equal(S.trackedSituation, 'opportunity');
    assertDataEqual(S.goalTarget, { layer: 'mid', x: 3, y: 1 });

    let trace = game.window.situationOpportunityTrace();
    assert.equal(trace.reachable, true);
    assertDataEqual(trace.target, { x: 3.5, y: 1.5 });

    // 更近的机会出现，也不偷换玩家选定的目标。
    P.room(2, 1).resource = true;
    game.window.scenGoalTick();
    assertDataEqual(S.goalTarget, { layer: 'mid', x: 3, y: 1 }, '主动选定后不得因别的点变近而换目标');
    trace = game.window.situationOpportunityTrace();
    assertDataEqual(trace.target, { x: 3.5, y: 1.5 });

    // 目标被消耗：清追踪，但绝不自动改选另一个。
    P.room(3, 1).resource = false;
    game.window.scenGoalTick();
    assert.equal(S.trackedSituation, null, '目标消耗后应清除机会追踪');
    assert.equal(S.goalTarget, null);
    assert.equal(game.window.situationOpportunityTrace(), null);
    const untracked = game.window.situationCards().find(c => c.id === 'opportunity');
    assertDataEqual(untracked.target, { layer: 'mid', x: 2, y: 1 }, '卡片可显示新机会，但玩家未主动追踪');
    game.window.scenGoalTick();
    assert.equal(S.trackedSituation, null, '刷新不得自动补选另一个目标');

    // 切层清追踪。
    P.room(3, 1).resource = true;
    setupUpper(game);
    S.trackedSituation = 'opportunity';
    S.goalTarget = { layer: 'mid', x: 3, y: 1 };   // 上一层留下的机会目标
    game.window.scenGoalTick();
    assert.equal(S.trackedSituation, null, '切层后应清除机会追踪');
    assert.equal(S.goalTarget, null);
    assert.equal(game.window.situationOpportunityTrace(), null);
    console.log('点击只改追踪；目标更近不换；消耗/切层清追踪不自动改选');
  } finally { game.dispose(); }
}

function testTraceNullBoundaries() {
  const game = fresh();
  try {
    const P = game.probe, S = P.S;
    midMap(game);
    corridor(game, 1, 1, 3);
    reveal(game, [3, 1]);
    P.room(3, 1).resource = true;

    S.trackedSituation = null;
    S.goalTarget = null;
    assert.equal(game.window.situationOpportunityTrace(), null, '未手动追踪时应返回 null');

    lock(S, { layer: 'mid', x: 3, y: 1 });

    game.window.scenActive = { def: { steps: [] }, finished: false };
    assert.equal(game.window.situationOpportunityTrace(), null, '教学中应返回 null');
    game.window.scenActive = null;

    S.over = true;
    assert.equal(game.window.situationOpportunityTrace(), null, 'S.over 应返回 null');
    S.over = false;

    lock(S, { layer: 'upper', id: 0 });
    assert.equal(game.window.situationOpportunityTrace(), null, '锁定目标层不同应返回 null');

    lock(S, { layer: 'mid', x: 3, y: 1 });
    P.room(3, 1).resource = false;
    assert.equal(game.window.situationOpportunityTrace(), null, '目标无效应返回 null');
    console.log('trace 边界：未追踪/教学/终局/跨层/目标无效均返回 null');
  } finally { game.dispose(); }
}

function testNoFabricatedTarget() {
  const game = fresh();
  try {
    const P = game.probe, S = P.S;
    midMap(game);
    corridor(game, 1, 1, 3);
    reveal(game, [3, 1]);
    P.room(3, 1).resource = true;
    lock(S, { layer: 'mid', x: 3, y: 1 });
    P.room(3, 1).collapsed = true;
    const trace = game.window.situationOpportunityTrace();
    assert.equal(trace, null, '坍塌消耗的目标无效时不得编造路线');
    assert.equal(S.trackedSituation, 'opportunity', '纯查询不改写玩家追踪状态');
    console.log('目标无效时 trace 为 null，且查询本身不改追踪状态');
  } finally { game.dispose(); }
}

for (const test of [
  testMidFogAndOpenness,
  testMidObstaclesCapacityAndMergedRoom,
  testLowerKnownOnly,
  testUpperRoutes,
  testClickAndStickyTarget,
  testTraceNullBoundaries,
  testNoFabricatedTarget,
]) {
  test();
}
console.log('sim_opportunities: 全部通过');
