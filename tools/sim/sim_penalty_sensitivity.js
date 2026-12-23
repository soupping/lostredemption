'use strict';

/*
 * 惩罚强度探针：使用网页游戏真实的日结、警戒、叛军与据点逻辑。
 * 场景是有意固定的局部反事实；结果不是整局策略胜率。
 */
const fs = require('fs');
const path = require('path');
const { createGame, sourceSummary } = require('./balance_harness');

const DEFAULT_N = 64;
const n = Number(process.argv[2] || DEFAULT_N);
if (!Number.isInteger(n) || n < 1 || n > 1000) throw new Error('样本数须为 1–1000');
const out = process.argv[3] ? path.resolve(process.argv[3]) : null;

function evaluate(game, code) {
  return game.window.eval(code);
}
function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
function count(values, test) { return values.filter(test).length; }
function prepareLower(game, seed, rage) {
  game.probe.resetGameState(seed);
  const S = game.probe.S;
  S.tunnelsUsed = 1;
  S.deadTotal = 60;
  game.probe.genLower();
  S.layer = 'lower';
  S.returnRoom = { x: S.spawn.x, y: S.spawn.y };
  S.lower.rage = rage;
  S.lower.army = 60;
  S.lower.initial = 60;
  S.lower.conquered = 40; // 固定 40 名部落兵，以比较同一奖赏被怨气折损多少。
  return S;
}

function lowerThresholds(game, seed) {
  return [58, 68, 78, 88].map((rage) => {
    const S = prepareLower(game, seed, rage);
    const before = {
      rage, army: S.lower.army,
      takeout: evaluate(game, 'Math.floor(S.lower.conquered * lowerCarryRate(S.lower))'),
    };
    evaluate(game, 'lowerEndDay()');
    const L = S.lower;
    const one = {
      ...before, afterRage: L.rage, afterArmy: L.army,
      rebels: L.rebels.length,
      nearest: evaluate(game, 'nearestRebelDist()'),
      exitBlocked: evaluate(game, 'nearestRebelDist() <= 2'),
      takeoutAfter: evaluate(game, 'Math.floor(S.lower.conquered * lowerCarryRate(S.lower))'),
      over: S.over,
    };
    if (!S.over) evaluate(game, 'lowerEndDay()');
    return { ...one, secondNight: {
      rage: L.rage, army: L.army, rebels: L.rebels.length,
      exitBlocked: evaluate(game, 'nearestRebelDist() <= 2'), over: S.over,
    } };
  });
}

function lowerRestRecovery(game, seed, rest) {
  const S = prepareLower(game, seed, 88);
  evaluate(game, 'lowerEndDay()');
  const before = { rage: S.lower.rage, ap: S.ap };
  if (rest && !S.over) evaluate(game, "lowerAction('rest')");
  const reduced = S.lower.rage < before.rage && S.ap === before.ap - 1;
  if (!S.over) evaluate(game, 'lowerEndDay()');
  return {
    rest, reduced, rage: S.lower.rage, army: S.lower.army,
    rebelN: S.lower.rebels.length,
    blocked: evaluate(game, 'nearestRebelDist() <= 2'), over: S.over,
  };
}

function upperAlert(game, seed) {
  game.probe.resetGameState(seed);
  game.probe.genUpper();
  const S = game.probe.S;
  const U = S.upper;
  const enemyStarts = U.enemies.map(e => e.isl);
  return [0, 3, 6, 10, 14].map((alert) => {
    U.alert = alert;
    const range = evaluate(game, 'skyEnemyRange()');
    const power = evaluate(game, 'skyAlertPower()');
    let moves = 0;
    for (const id of enemyStarts) {
      const from = U.islands[id];
      for (const to of U.islands)
        if (to.id !== id && U.islands[id].ferry === 'alive' && to.ferry === 'alive'
          && game.probe.skyDist(from, to) <= range) moves++;
    }
    return { alert, range, power, moves };
  });
}

function alertBattleGrid(game) {
  game.probe.resetGameState(0);
  game.probe.genUpper();
  const S = game.probe.S;
  S.layer = 'upper';
  const formations = [
    { sword: 20, shield: 10, dragoon: 0, bomber: 0, xbow: 0 },
    { sword: 30, shield: 15, dragoon: 0, bomber: 0, xbow: 0 },
    { sword: 40, shield: 20, dragoon: 0, bomber: 0, xbow: 0 },
    { sword: 20, shield: 10, dragoon: 4, bomber: 0, xbow: 0 },
    { sword: 20, shield: 10, dragoon: 0, bomber: 4, xbow: 0 },
  ];
  const rows = [];
  for (const units of formations) for (const enemyType of ['sword', 'shield', 'dragoon', 'bomber'])
    for (let enemySize = 10; enemySize <= 50; enemySize += 2) {
      const wins = [0, 6, 14].map(alert => {
        S.upper.alert = alert;
        return game.probe.previewBattle(enemySize, enemyType,
          { layer: 'upper', units, siegeK: evaluate(game, 'skyAlertPower()'), ambush: true }).won;
      });
      rows.push(wins);
    }
  return {
    gridSize: rows.length,
    winsAlert0: count(rows, x => x[0]), winsAlert6: count(rows, x => x[1]),
    winsAlert14: count(rows, x => x[2]),
    flippedAt6: count(rows, x => x[0] && !x[1]),
    flippedAt14: count(rows, x => x[0] && !x[2]),
  };
}

function ferryRecovery(game, seed) {
  game.probe.resetGameState(seed);
  game.probe.genUpper();
  const S = game.probe.S;
  S.layer = 'upper';
  const U = S.upper;
  U.playerIsl = 0;
  U.enemies = [];
  U.islands[0].ferry = 'dead';
  U.islands[0].regrow = U.islands[0].regrow || game.probe.SKY.REGROW_DAYS;
  const startGold = 3;
  S.gold = startGold;
  evaluate(game, "upperAction('hire')");
  const immediate = { paid: startGold - S.gold, restored: U.islands[0].ferry === 'alive', ap: S.ap };
  game.probe.resetGameState(seed);
  game.probe.genUpper();
  const W = game.probe.S;
  W.layer = 'upper';
  W.upper.playerIsl = 0;
  W.upper.islands[0].ferry = 'dead';
  W.upper.islands[0].regrow = game.probe.SKY.REGROW_DAYS;
  let waited = 0;
  while (W.upper.islands[0].ferry !== 'alive' && waited < 4 && !W.over) {
    W.upper.enemies = []; // 隔离追兵战斗，只测恢复计时和地面时间口径。
    evaluate(game, 'upperEndDay()');
    waited++;
  }
  return { ...immediate, waitNights: waited, waitDay: W.day,
    waitRestored: W.upper.islands[0].ferry === 'alive' };
}

function passageComparison(game, seed, layer, day) {
  game.probe.resetGameState(seed);
  const S = game.probe.S;
  // 同一地面局面；移除初始猎兵以隔离世界日结。
  S.day = day;
  S.enemies = [];
  if (layer === 'upper') {
    game.probe.genUpper();
    S.layer = 'upper';
    S.upper.playerIsl = 0;
    S.upper.enemies = [];
    evaluate(game, 'upperEndDay()');
  } else if (layer === 'lower') {
    S.tunnelsUsed = 1;
    S.returnRoom = { x: S.spawn.x, y: S.spawn.y };
    game.probe.genLower();
    S.lower.outsideDays = 1;
    S.layer = 'lower';
    evaluate(game, 'exitAbyss(false)');
  } else {
    evaluate(game, 'advanceMidWorldNight({x:S.spawn.x,y:S.spawn.y})');
  }
  return {
    day: S.day, supply: S.enemies.filter(e => e.role === 'supply').length,
    garrison: S.garrison, retreatPlanned: !!S.retreatPlan,
    retreatOpen: !!S.retreat, over: S.over,
  };
}

function safeStay(game, seed) {
  game.probe.resetGameState(seed);
  const S = game.probe.S;
  const r = game.probe.room(S.player.x, S.player.y);
  S.enemies = [];
  r.life = 150;
  r.safeActive = true;
  S.safeFrom = { x: S.spawn.x, y: S.spawn.y };
  const rows = [];
  for (let day = 1; day <= 6 && !S.over; day++) {
    const apBefore = S.ap;
    game.probe.endDay();
    rows.push({ day, life: r.life, safeActive: r.safeActive, apNext: S.ap,
      apTax: Math.max(0, game.probe.CONFIG.AP_PER_DAY - S.ap), streak: S.safeStreak,
      fromAP: apBefore });
  }
  return rows;
}

const samples = { lower: [], lowerRecovery: [], upperAlert: [], ferry: [], passages: [], safeStay: null };
let provenance;
let battleGrid;
for (let seed = 0; seed < n; seed++) {
  const game = createGame(seed);
  try {
    if (!provenance) provenance = sourceSummary(game.probe);
    if (!battleGrid) battleGrid = alertBattleGrid(game);
    samples.lower.push(lowerThresholds(game, seed));
    samples.lowerRecovery.push({ noRest: lowerRestRecovery(game, seed, false),
      rest: lowerRestRecovery(game, seed, true) });
    samples.upperAlert.push(upperAlert(game, seed));
    samples.ferry.push(ferryRecovery(game, seed));
    samples.passages.push({ seed, dates: [7, 22, 25].map(day => ({
      day,
      upper: passageComparison(game, seed, 'upper', day),
      lower: passageComparison(game, seed, 'lower', day),
      world: passageComparison(game, seed, 'world', day),
    })) });
    if (seed === 0) samples.safeStay = safeStay(game, seed);
  } finally { game.dispose(); }
}

const lower = [58, 68, 78, 88].map((rage, i) => {
  const rows = samples.lower.map(one => one[i]);
  return { rageBefore: rage, rageAfter: mean(rows.map(x => x.afterRage)),
    defectionN: count(rows, x => x.afterArmy < x.army),
    rebelN: count(rows, x => x.rebels > 0),
    exitBlockedN: count(rows, x => x.exitBlocked),
    secondNightBlockedN: count(rows, x => x.secondNight.exitBlocked),
    secondNightOverN: count(rows, x => x.secondNight.over),
    secondNightArmyLostMean: mean(rows.map(x => x.army - x.secondNight.army)),
    armyLostMean: mean(rows.map(x => x.army - x.afterArmy)),
    takeoutBefore: rows[0].takeout,
    takeoutAfterMean: mean(rows.map(x => x.takeoutAfter)),
  };
});
const alert = [0, 3, 6, 10, 14].map((value, i) => {
  const rows = samples.upperAlert.map(one => one[i]);
  return { alert: value, range: rows[0].range, power: rows[0].power,
    reachableEnemyHopsMean: mean(rows.map(x => x.moves)),
  };
});
const result = {
  generatedAt: new Date().toISOString(), samples: n, seedRange: `0..${n - 1}`,
  sourceHash: provenance.sourceHash, rulesetHash: provenance.rulesetHash,
  lower, upperAlert: alert, alertBattleGrid: battleGrid,
  lowerRecovery: {
    restSucceededN: count(samples.lowerRecovery, x => x.rest.reduced),
    noRestSecondNightBlockedN: count(samples.lowerRecovery, x => x.noRest.blocked),
    restSecondNightBlockedN: count(samples.lowerRecovery, x => x.rest.blocked),
    noRestSecondNightArmyMean: mean(samples.lowerRecovery.map(x => x.noRest.army)),
    restSecondNightArmyMean: mean(samples.lowerRecovery.map(x => x.rest.army)),
    noRestSecondNightRebelsMean: mean(samples.lowerRecovery.map(x => x.noRest.rebelN)),
    restSecondNightRebelsMean: mean(samples.lowerRecovery.map(x => x.rest.rebelN)),
  },
  ferry: { restoredN: count(samples.ferry, x => x.restored),
    paidMean: mean(samples.ferry.map(x => x.paid)),
    waitRestoredN: count(samples.ferry, x => x.waitRestored),
    waitNightsMean: mean(samples.ferry.map(x => x.waitNights)) },
  passages: {
    day7: {
      upperSupplyN: count(samples.passages, x => x.dates[0].upper.supply > 0),
      lowerSupplyN: count(samples.passages, x => x.dates[0].lower.supply > 0),
      worldSupplyN: count(samples.passages, x => x.dates[0].world.supply > 0),
      upperAdvanceN: count(samples.passages, x => x.dates[0].upper.day === 8),
      lowerAdvanceN: count(samples.passages, x => x.dates[0].lower.day === 8),
      worldAdvanceN: count(samples.passages, x => x.dates[0].world.day === 8),
    },
    day22: {
      upperRetreatPlanN: count(samples.passages, x => x.dates[1].upper.retreatPlanned),
      lowerRetreatPlanN: count(samples.passages, x => x.dates[1].lower.retreatPlanned),
      worldRetreatPlanN: count(samples.passages, x => x.dates[1].world.retreatPlanned),
    },
    day25: {
      upperRetreatOpenN: count(samples.passages, x => x.dates[2].upper.retreatOpen),
      lowerRetreatOpenN: count(samples.passages, x => x.dates[2].lower.retreatOpen),
      worldRetreatOpenN: count(samples.passages, x => x.dates[2].world.retreatOpen),
    },
  },
  safeStay: samples.safeStay,
};
if (out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ ...result, raw: samples }, null, 2));
}
console.log(JSON.stringify(result, null, 2));
