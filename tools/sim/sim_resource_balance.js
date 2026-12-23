'use strict';

/*
 * 局部资源对照：调用游戏真实脚本，但不声称模拟完整路线或真实玩家胜率。
 * 用法：node tools/sim/sim_resource_balance.js --seeds 48
 */
const fs = require('fs');
const { createGame, sourceSummary, hashText } = require('./balance_harness');

const countArg = process.argv.indexOf('--seeds');
const seedCount = countArg >= 0 ? Number(process.argv[countArg + 1]) : 48;
if (!Number.isInteger(seedCount) || seedCount < 1 || seedCount > 1000) {
  throw new Error('--seeds 需要 1–1000 之间的整数');
}

function extra(game) {
  game.window.eval(`window.__resourceProbe = {
    edgeKey, applyEdgeAction, buyShopItem, genUpper, genLower, upperAction, lowerAction,
    lowerCarryRate, lowerPlat, previewSoulBattle, resolveRoomBattles, ferryCost, skyDist, skyMove,
    garrisonFloor, siegeBombDamage, baseWallStat
  };`);
  return game.window.__resourceProbe;
}

function mean(xs) { return xs.reduce((a, b) => a + b, 0) / xs.length; }
function quantile(xs, q) {
  const sorted = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.floor((sorted.length - 1) * q)];
}
function summary(xs) {
  const valid = xs.filter(Number.isFinite);
  if (!valid.length) return { n: 0, mean: null, median: null, p90: null, max: null };
  return { n: valid.length, mean: +mean(valid).toFixed(3), median: quantile(valid, 0.5), p90: quantile(valid, 0.9), max: Math.max(...valid) };
}
function snap(S) {
  return { ap: S.ap, wood: S.wood, gold: S.gold, bombs: S.bombs,
    ramHits: S.siegeRams.reduce((n, x) => n + x, 0), garrison: S.garrison,
    army: S.player.sword + S.player.shield + S.player.dragoon + S.player.bomber + S.player.xbow,
    treasures: S.treasures.length };
}
function diff(a, b) {
  return Object.fromEntries(Object.keys(a).map(k => [k, b[k] - a[k]]));
}

function shortestOpenVisit(P, start, targets) {
  if (!targets.length) return 0;
  const points = [start, ...targets];
  const graph = points.map(p => {
    const d = P.bfsDist(p.x, p.y);
    return points.map(q => d[P.idx(q.x, q.y)] ?? Infinity);
  });
  const n = targets.length, memo = new Map();
  const visit = (last, mask) => {
    if (mask === (1 << n) - 1) return 0;
    const key = `${last}|${mask}`;
    if (memo.has(key)) return memo.get(key);
    let best = Infinity;
    for (let i = 0; i < n; i++) if (!(mask & (1 << i)))
      best = Math.min(best, graph[last][i + 1] + visit(i + 1, mask | (1 << i)));
    memo.set(key, best);
    return best;
  };
  return visit(0, 0);
}

function shortestOpenVisitAny(P, start, targets, need) {
  const points = [start, ...targets], distances = points.map(p => {
    const d = P.bfsDist(p.x, p.y);
    return points.map(q => d[P.idx(q.x, q.y)] ?? Infinity);
  });
  let best = Infinity;
  const explore = (last, mask, count, cost) => {
    if (count >= need) { best = Math.min(best, cost); return; }
    if (cost >= best) return;
    for (let i = 0; i < targets.length; i++) {
      if (mask & (1 << i)) continue;
      explore(i + 1, mask | (1 << i), count + 1, cost + distances[last][i + 1]);
    }
  };
  explore(0, 0, 0, 0);
  return best;
}

function upperMinePath(U, E, startId, mineIds, need, blockedIds) {
  const mineBit = new Map(mineIds.map((id, i) => [id, 1 << i]));
  const n = U.islands.length, masks = 1 << mineIds.length;
  const dist = Array.from({ length: masks * n }, () => ({ ap: Infinity, jumps: Infinity }));
  const prev = new Array(masks * n).fill(-1);
  const seen = new Set();
  const firstMask = mineBit.get(startId) || 0;
  dist[firstMask * n + startId] = { ap: 0, jumps: 0 };
  while (true) {
    let at = -1;
    for (let i = 0; i < dist.length; i++) {
      if (seen.has(i) || !Number.isFinite(dist[i].ap)) continue;
      if (at < 0 || dist[i].ap < dist[at].ap
        || (dist[i].ap === dist[at].ap && dist[i].jumps < dist[at].jumps)) at = i;
    }
    if (at < 0) return { ap: Infinity, jumps: Infinity, path: [] };
    const mask = Math.floor(at / n), fromId = at % n, current = dist[at];
    if (mask.toString(2).replaceAll('0', '').length >= need) {
      const path = [];
      for (let i = at; i >= 0; i = prev[i]) path.push(i % n);
      return { ...current, path: path.reverse() };
    }
    seen.add(at);
    const from = U.islands[fromId];
    if (from.ferry !== 'alive') continue;
    for (const to of U.islands) {
      if (to.id === fromId || to.ferry !== 'alive' || (blockedIds && blockedIds.has(to.id))) continue;
      const cost = E.ferryCost(E.skyDist(from, to), from, to);
      if (cost === null) continue;
      const nextMask = mask | (mineBit.get(to.id) || 0), id = nextMask * n + to.id;
      const proposed = { ap: current.ap + cost, jumps: current.jumps + 1 };
      if (proposed.ap < dist[id].ap || (proposed.ap === dist[id].ap && proposed.jumps < dist[id].jumps)) {
        dist[id] = proposed; prev[id] = at;
      }
    }
  }
}

function findBaseSide(P, E) {
  const b = P.S.basePos;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = b.x + dx, y = b.y + dy;
    if (P.inMap(x, y) && P.S.goldWalls[E.edgeKey(b.x, b.y, x, y)]) return { x, y };
  }
  throw new Error('本种子找不到金墙相邻格');
}

function applyCityOption(game, E, type, scenario) {
  const P = game.probe, S = P.S, side = findBaseSide(P, E), b = S.basePos;
  S.layer = 'mid'; S.day = scenario.day; S.ap = 4;
  const shop = S.rooms.find(r => r.shop);
  if (!shop) throw new Error('地图没有商店');
  S.player.x = shop.x; S.player.y = shop.y;
  S.player.sword = scenario.sword; S.player.shield = scenario.shield;
  S.player.dragoon = scenario.dragoon || 0; S.player.bomber = scenario.bomber || 0;
  S.player.xbow = scenario.xbow || 0;
  S.player.atk = 0; S.player.def = 0;
  S.player.elite = { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 };
  S.garrison = scenario.garrison;
  S.arsenalActive = true; S.siegeArrowDisabled = false; S.siegeBombHits = 0;
  S.wood = 20; S.gold = 0;
  S.bombs = 0; S.siegeRams = [];
  shop.shopStock = { ram: 1, bomb: 2 };
  const before = snap(S);
  const card = game.window.document.createElement('div');
  card.innerHTML = '<span class="si-stock"></span><button>购买</button>';
  E.buyShopItem(shop, { key: type, name: type === 'bomb' ? '炸弹' : '攻城槌',
    price: type === 'bomb' ? 12 : 8, cur: 'wood' }, card);
  const afterBuy = snap(S);
  S.player.x = side.x; S.player.y = side.y;
  if (type === 'bomb') {
    S.pendingCell = 'bomb';
    P.onCellClick(b.x, b.y);
  } else {
    S.pendingEdge = 'break'; E.applyEdgeAction(b.x, b.y);
    S.pendingEdge = 'break'; E.applyEdgeAction(b.x, b.y);
  }
  const afterBreach = snap(S);
  const key = E.edgeKey(b.x, b.y, side.x, side.y);
  const breached = !S.goldWalls[key] && P.edgeOpen(b.x, b.y, side.x, side.y);
  // Both arms are teleported through the already opened wall: this isolates the
  // item effect. Travel, procurement, enemy movement and 1 AP to enter are omitted.
  S.player.x = b.x; S.player.y = b.y;
  P.resolveRoomBattles();
  return { breached, purchase: diff(before, afterBuy), breach: diff(afterBuy, afterBreach), cityWon: S.garrison === 0,
    casualties: afterBreach.army - P.armyTotal(), surviving: P.armyTotal(),
    endRecord: P.endRecord() };
}

function siegePaired(seed, scenarios) {
  const game = createGame(seed), E = extra(game), P = game.probe;
  try {
    return scenarios.map(s => {
      P.resetGameState(seed);
      const ram = applyCityOption(game, E, 'ram', s);
      P.resetGameState(seed);
      const bomb = applyCityOption(game, E, 'bomb', s);
      return { scenario: s, ram, bomb };
    });
  } finally { game.dispose(); }
}

function digAndMap(seed) {
  const game = createGame(seed), P = game.probe, E = extra(game), S = P.S;
  try {
    const distances = P.bfsDist(S.spawn.x, S.spawn.y);
    const resources = S.rooms.filter(r => r.resource);
    const shops = S.rooms.filter(r => r.shop);
    const dist = cells => Math.min(...cells.map(r => distances[P.idx(r.x, r.y)] ?? Infinity));
    const b = S.basePos;
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: b.x + dx, y: b.y + dy }))
      .filter(p => P.inMap(p.x, p.y) && S.goldWalls[E.edgeKey(b.x, b.y, p.x, p.y)]);
    const shopToCity = Math.min(...shops.flatMap(r => {
      const d = P.bfsDist(r.x, r.y);
      return sides.map(s => d[P.idx(s.x, s.y)] ?? Infinity);
    }));
    const sixResources = resources.slice(0, 6);
    const visitSixOpen = shortestOpenVisit(P, S.spawn, sixResources);
    const visitAnyThreeOpen = shortestOpenVisitAny(P, S.spawn, resources, 3);
    const rows = [];
    for (const r of sixResources) {
      S.player.x = r.x; S.player.y = r.y;
      const before = snap(S);
      P.doAction('dig');
      rows.push({ ...diff(before, snap(S)), item: S.treasures.length > before.treasures
        ? S.treasures[S.treasures.length - 1].key : null });
    }
    return { nearestResourceOpenSteps: dist(resources), nearestShopOpenSteps: dist(shops),
      shopToCityOpenSteps: shopToCity, visitSixOpenSteps: visitSixOpen,
      visitAnyThreeOpenSteps: visitAnyThreeOpen,
      digs: rows, thirdDigGuaranteedRam: S.ramDigRewarded,
      firstRamDig: rows.findIndex(x => x.ramHits > 0) + 1 };
  } finally { game.dispose(); }
}

function lowerPair(seed) {
  const game = createGame(seed), P = game.probe, E = extra(game), S = P.S;
  try {
    // Identical generated map for each arm, with battle supply deliberately held
    // at 30 souls. Movement to the first tribe is measured, not simulated.
    const trial = (mode) => {
      P.resetGameState(seed); S.tunnelsUsed = 1; S.deadTotal = 30;
      E.genLower(); S.layer = 'lower';
      const L = S.lower, dist = P.lowerBfs(0);
      const tribe = L.platforms.filter(p => p.tribe)
        .sort((a, b) => (dist[a.id] ?? 999) - (dist[b.id] ?? 999) || a.id - b.id)[0];
      L.plat = tribe.id; S.ap = 3;
      S.treasures = mode === 'tribute' ? [{ key: 'wood', name: '木料包', quality: 'white' }] : [];
      const before = { ap: S.ap, army: L.army, rage: L.rage, conquered: L.conquered,
        treasures: S.treasures.length };
      E.lowerAction(mode);
      // 献宝现在要求明确选择；旧版没有弹窗时仍按原生即时结算记录。
      const choice = game.window.document.querySelector('#travel-event.treasure-choice .treasure-choice-item');
      if (mode === 'tribute' && choice) choice.click();
      return { distance: dist[tribe.id], reward: tribe.reward,
        tribeSize: tribe.tribe, after: { ap: S.ap, army: L.army, rage: L.rage,
          conquered: L.conquered, treasures: S.treasures.length,
          carryRate: E.lowerCarryRate(L), potentialCarry: Math.floor(L.conquered * E.lowerCarryRate(L)) },
        before, over: S.over };
    };
    return { conquer: trial('conquer'), tribute: trial('tribute') };
  } finally { game.dispose(); }
}

function upperPorts(seed) {
  const game = createGame(seed), P = game.probe, E = extra(game), S = P.S;
  try {
    E.genUpper(); S.layer = 'upper'; S.ap = 3; S.gold = 0;
    const U = S.upper, normals = U.islands.filter(i => i.type === 'normal' && i.ferry === 'alive');
    const watch = U.islands.find(i => i.id === U.watchtowerId);
    const mines = U.islands.filter(i => i.treasure);
    const start = U.islands.find(i => i.crack > 0) || U.islands[0];
    const minePathTwo = upperMinePath(U, E, start.id, mines.map(i => i.id), 2);
    const minePathThree = upperMinePath(U, E, start.id, mines.map(i => i.id), 3);
    const blocked = new Set(U.enemies.map(e => e.isl));
    const mineSafePathTwo = upperMinePath(U, E, start.id, mines.map(i => i.id), 2, blocked);
    U.playerIsl = start.id;
    let actualJumps = 0, blockedByRecoil = false;
    if (U.islands[start.id].treasure) E.upperAction('dig');
    for (const toId of mineSafePathTwo.path.slice(1)) {
      const beforeId = U.playerIsl;
      E.skyMove(toId);
      if (U.playerIsl === beforeId) { blockedByRecoil = true; break; }
      actualJumps++;
      if (U.islands[toId].treasure) E.upperAction('dig');
    }
    const actualTwo = { apSpent: 3 - S.ap, jumps: actualJumps, gold: S.gold,
      minesDug: mines.filter(i => !i.treasure).length, blockedByRecoil, army: P.armyTotal() };
    // A second arm uses the real mid-layer crack action. Ground travel to the
    // crack is still excluded, but the 1 AP crossing, army retention and random
    // safe landing are now included.
    P.resetGameState(seed);
    const midCrack = S.rooms.find(r => r.crack > 0 && !r.crackUsed);
    if (!midCrack) throw new Error('本种子找不到未使用的中层裂缝');
    S.player.x = midCrack.x; S.player.y = midCrack.y; S.ap = 3;
    P.doAction('use-crack');
    if (S.layer !== 'upper') throw new Error('中层裂缝未能入上层');
    const entryUpper = S.upper;
    const entryStart = entryUpper.playerIsl;
    const entryMines = entryUpper.islands.filter(i => i.treasure);
    const entryBlocked = new Set(entryUpper.enemies.map(e => e.isl));
    const entryPath = upperMinePath(entryUpper, E, entryStart,
      entryMines.map(i => i.id), 2, entryBlocked);
    let entryJumps = 0, entryBlockedByRecoil = false;
    if (entryUpper.islands[entryStart].treasure) E.upperAction('dig');
    for (const toId of entryPath.path.slice(1)) {
      const beforeId = entryUpper.playerIsl;
      E.skyMove(toId);
      if (entryUpper.playerIsl === beforeId) { entryBlockedByRecoil = true; break; }
      entryJumps++;
      if (entryUpper.islands[toId].treasure) E.upperAction('dig');
    }
    const actualEntryTwo = { crackLevel: midCrack.crack, landing: entryStart,
      apSpentIncludingCrack: 3 - S.ap, jumps: entryJumps, gold: S.gold,
      minesDug: entryMines.filter(i => !i.treasure).length,
      blockedByRecoilOrAP: entryBlockedByRecoil,
      armyAfterCrack: P.armyTotal(), path: entryPath.path };
    // Reset so the isolated mine yield and port transaction below use the same
    // pristine generated map as the static path, rather than the recoiled one.
    P.resetGameState(seed); E.genUpper(); S.layer = 'upper'; S.ap = 10; S.gold = 0;
    const U2 = S.upper;
    const mines2 = U2.islands.filter(i => i.treasure);
    const mineBefore = snap(S);
    for (const isl of mines2) { U2.playerIsl = isl.id; E.upperAction('dig'); }
    const mineDelta = diff(mineBefore, snap(S));
    // Three geographically closest normal islands to the entry point: a
    // repeatable investment illustration, not an optimized or enemy-safe route.
    const start2 = U2.islands[start.id];
    U2.playerIsl = start2.id;
    const chosen = U2.islands.filter(i => i.type === 'normal' && i.id !== start2.id)
      .sort((a, b) => E.skyDist(start2, a) - E.skyDist(start2, b)).slice(0, 3);
    S.gold = 20;
    const before = { ap: S.ap, gold: S.gold, ports: 0 };
    for (const isl of chosen) { U2.playerIsl = isl.id; E.upperAction('assimilate'); }
    return { start: start.id, selected: chosen.map(i => i.id),
      threeBuilt: chosen.every(i => i.assimilated),
      apSpent: before.ap - S.ap, goldSpent: before.gold - S.gold,
      mineCount: mines.length, mineDelta,
      minePathTwo, minePathThree, mineSafePathTwo, actualTwo, actualEntryTwo,
      watchGuard: P.SKY.WATCHTOWER_GUARD,
      watchDistanceFromLast: E.skyDist(chosen[chosen.length - 1], watch),
      freePortPair: E.ferryCost(E.skyDist(chosen[0], chosen[1]), chosen[0], chosen[1]) };
  } finally { game.dispose(); }
}

function exchangeProof() {
  const game = createGame(0), P = game.probe, E = extra(game), S = P.S;
  try {
    const r = S.rooms.find(q => q.shop);
    r.shopStock = { ram: 1, bomb: 2 };
    S.gold = 4; S.wood = 12;
    const card = game.window.document.createElement('div');
    card.innerHTML = '<span class="si-stock"></span>';
    game.window.document.querySelector('#shop-wood').textContent = '';
    const before = snap(S);
    E.buyShopItem(r, { key: 'woodpack', name: '木料包', price: 4, cur: 'gold', unlim: true }, card);
    const afterBuy = snap(S);
    E.buyShopItem(r, { key: 'sellwood', name: '木料收购', price: 12, gain: 'gold', unlim: true }, card);
    const afterRoundTrip = snap(S);
    return { buyWood: diff(before, afterBuy), roundTrip: diff(before, afterRoundTrip) };
  } finally { game.dispose(); }
}

function main() {
  const scenarios = [
    { day: 8, garrison: 75, sword: 65, shield: 5 },
    { day: 8, garrison: 75, sword: 55, shield: 5, dragoon: 10 },
    { day: 15, garrison: 95, sword: 70, shield: 5 },
    { day: 15, garrison: 95, sword: 55, shield: 5, dragoon: 15 },
    { day: 22, garrison: 115, sword: 75, shield: 0 },
    { day: 22, garrison: 115, sword: 60, shield: 0, dragoon: 15 },
  ];
  const dig = [], lower = [], upper = [], siege = [];
  for (let seed = 0; seed < seedCount; seed++) {
    dig.push(digAndMap(seed));
    lower.push(lowerPair(seed));
    upper.push(upperPorts(seed));
    // Siege outcomes depend on seed through room geometry and any generated
    // game setup; reporting all paired rows keeps this visible.
    if (seed < Math.min(seedCount, 12)) siege.push(...siegePaired(seed, scenarios));
  }
  const game = createGame(0);
  let source;
  try { source = sourceSummary(game.probe); } finally { game.dispose(); }
  const digs = dig.flatMap(row => row.digs);
  const result = {
    scope: 'isolated resource transactions, generated starting maps and controlled battle states; no full-run win rates',
    seedCount, seeds: `0..${seedCount - 1}`,
    sourceHash: source.sourceHash, rulesetHash: source.rulesetHash,
    testScriptHash: hashText(fs.readFileSync(__filename, 'utf8')),
    exchange: exchangeProof(),
    mapAccess: { nearestResourceOpenSteps: summary(dig.map(x => x.nearestResourceOpenSteps)),
      nearestShopOpenSteps: summary(dig.map(x => x.nearestShopOpenSteps)),
      shopToCityOpenSteps: summary(dig.map(x => x.shopToCityOpenSteps)),
      shopToCityOpenUnreachable: dig.filter(x => !Number.isFinite(x.shopToCityOpenSteps)).length,
      visitSixOpenSteps: summary(dig.map(x => x.visitSixOpenSteps)),
      visitSixOpenUnreachable: dig.filter(x => !Number.isFinite(x.visitSixOpenSteps)).length,
      visitAnyThreeOpenSteps: summary(dig.map(x => x.visitAnyThreeOpenSteps)),
      visitAnyThreeOpenUnreachable: dig.filter(x => !Number.isFinite(x.visitAnyThreeOpenSteps)).length },
    digs: { n: digs.length, bombChance: digs.filter(x => x.bombs > 0).length / digs.length,
      ramByThird: dig.filter(x => x.thirdDigGuaranteedRam).length / dig.length,
      firstRamDigCounts: Object.fromEntries([1, 2, 3].map(n => [n, dig.filter(x => x.firstRamDig === n).length])),
      gainedWood: summary(digs.map(x => x.wood)), gainedGold: summary(digs.map(x => x.gold)),
      treasureCount: summary(digs.map(x => x.treasures)),
      itemCounts: Object.fromEntries([...new Set(digs.map(x => x.item))].sort()
        .map(key => [key === null ? 'convertedToGold' : key, digs.filter(x => x.item === key).length])) },
    upperPorts: { n: upper.length, built: upper.filter(x => x.threeBuilt).length,
      apSpent: summary(upper.map(x => x.apSpent)), goldSpent: summary(upper.map(x => x.goldSpent)),
      minedGold: summary(upper.map(x => x.mineDelta.gold)),
      mineCount: summary(upper.map(x => x.mineCount)),
      mineTwoStaticAP: summary(upper.map(x => x.minePathTwo.ap)),
      mineTwoStaticJumps: summary(upper.map(x => x.minePathTwo.jumps)),
      mineThreeStaticAP: summary(upper.map(x => x.minePathThree.ap)),
      mineThreeStaticJumps: summary(upper.map(x => x.minePathThree.jumps)),
      mineTwoAvoidEnemyStaticAP: summary(upper.map(x => x.mineSafePathTwo.ap)),
      mineTwoAvoidEnemyStaticJumps: summary(upper.map(x => x.mineSafePathTwo.jumps)),
      mineTwoActualReached: upper.filter(x => x.actualTwo.minesDug >= 2).length,
      mineTwoActualGold: summary(upper.map(x => x.actualTwo.gold)),
      mineTwoActualAP: summary(upper.map(x => x.actualTwo.apSpent)),
      mineTwoActualAPCounts: Object.fromEntries([0, 1, 2, 3].map(ap => [ap, upper.filter(x => x.actualTwo.apSpent === ap).length])),
      mineTwoActualJumps: summary(upper.map(x => x.actualTwo.jumps)),
      mineTwoActualBlockedByRecoil: upper.filter(x => x.actualTwo.blockedByRecoil).length,
      mineTwoAfterActualCrackReached: upper.filter(x => x.actualEntryTwo.minesDug >= 2).length,
      mineTwoAfterActualCrackGold: summary(upper.map(x => x.actualEntryTwo.gold)),
      mineTwoAfterActualCrackAP: summary(upper.map(x => x.actualEntryTwo.apSpentIncludingCrack)),
      mineTwoAfterActualCrackArmy: summary(upper.map(x => x.actualEntryTwo.armyAfterCrack)),
      mineTwoAfterActualCrackBlocked: upper.filter(x => x.actualEntryTwo.blockedByRecoilOrAP).length,
      pairFree: upper.filter(x => x.freePortPair === 0).length,
      watchDistanceFromLast: summary(upper.map(x => x.watchDistanceFromLast)) },
    lowerFirstTribe: { n: lower.length,
      distance: summary(lower.map(x => x.conquer.distance)),
      reward: summary(lower.map(x => x.conquer.reward)),
      conquest: { success: lower.filter(x => x.conquer.after.conquered > 0).length,
        potentialCarry: summary(lower.map(x => x.conquer.after.potentialCarry)),
        rageAfter: summary(lower.map(x => x.conquer.after.rage)),
        soulAfter: summary(lower.map(x => x.conquer.after.army)) },
      tribute: { success: lower.filter(x => x.tribute.after.conquered > 0).length,
        potentialCarry: summary(lower.map(x => x.tribute.after.potentialCarry)),
        rageAfter: summary(lower.map(x => x.tribute.after.rage)) } },
    siege: scenarios.map(s => {
      const rows = siege.filter(x => JSON.stringify(x.scenario) === JSON.stringify(s));
      return { scenario: s, n: rows.length,
        ramBreach: rows.filter(x => x.ram.breached).length,
        bombBreach: rows.filter(x => x.bomb.breached).length,
        ramWin: rows.filter(x => x.ram.cityWon).length,
        bombWin: rows.filter(x => x.bomb.cityWon).length,
        ramPurchaseDelta: rows[0] && rows[0].ram.purchase,
        bombPurchaseDelta: rows[0] && rows[0].bomb.purchase,
        ramBreachDelta: rows[0] && rows[0].ram.breach,
        bombBreachDelta: rows[0] && rows[0].bomb.breach,
        ramCasualties: summary(rows.map(x => x.ram.casualties)),
        bombCasualties: summary(rows.map(x => x.bomb.casualties)) };
    }),
    raw: {
      seeds: dig.map((d, seed) => ({ seed,
        map: { resourceSteps: d.nearestResourceOpenSteps, shopSteps: d.nearestShopOpenSteps,
          shopCitySteps: d.shopToCityOpenSteps, anyThreeResourceSteps: d.visitAnyThreeOpenSteps,
          sixResourceSteps: d.visitSixOpenSteps },
        digs: d.digs, firstRamDig: d.firstRamDig,
        upper: { firstCrackSafePath: upper[seed].mineSafePathTwo.path,
          firstCrackActual: upper[seed].actualTwo,
          realCrackActual: upper[seed].actualEntryTwo },
        lower: { firstTribeDistance: lower[seed].conquer.distance,
          conquer: lower[seed].conquer.after, tribute: lower[seed].tribute.after } })),
      siege: siege.map(x => ({ scenario: x.scenario, ram: x.ram, bomb: x.bomb })),
    },
  };
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

main();
