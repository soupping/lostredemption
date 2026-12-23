'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createGame, hashText, sourceSummary, stableStringify } = require('./balance_harness');
const { runPolicy, summarize } = require('./route_balance_probe');

// Route completion, off-route wins and incomplete cashouts are different outcomes.
const rows = [
  { policy: 'earth-arsenal', won: true, routeWon: true, routeGoalCompleted: true, withinBudget: false, day: 13,
    winType: '王国之子', stopReason: 'ending', controller: { complete: true, phase: 'mid-cashout' }, milestones: { lowerEntered: 4 } },
  { policy: 'earth-arsenal', won: true, routeWon: false, routeGoalCompleted: false, withinBudget: true, day: 2,
    winType: '全身而退', stopReason: 'ending', controller: { complete: false, phase: 'mid-prepare' }, milestones: {} },
  { policy: 'earth-arsenal', won: false, routeWon: false, routeGoalCompleted: true, withinBudget: false, day: 37,
    winType: null, stopReason: 'day-limit', controller: { complete: true, phase: 'complete' }, milestones: { lowerEntered: 6 } },
  { policy: 'earth-arsenal', won: true, routeWon: true, routeGoalCompleted: true, withinBudget: true, day: 10,
    winType: '王国之子', stopReason: 'ending', controller: { complete: true, phase: 'mid-cashout' }, milestones: { lowerEntered: 3 } },
  { policy: 'retreat', won: true, routeWon: true, routeGoalCompleted: true, withinBudget: false, day: 25,
    winType: '全身而退', stopReason: 'ending', controller: null, milestones: {} },
];
const [summary, empty] = summarize(rows, ['earth-arsenal', 'sky-arrow']);
assert.equal(summary.cases, 4);
assert.equal(summary.anyWins, 3);
assert.equal(summary.routeWins, 2);
assert.equal(summary.budgetRouteWins, 1);
assert.equal(summary.routeGoalsCompleted, 3);
assert.equal(summary.enteredTargetLayer, 3);
assert.deepEqual(summary.winDays, { min: 10, median: 11.5, max: 13 });
assert.equal(summary.failures['mid-cashout/day-limit'], 1);
assert.equal(summary.failures['mid-prepare/ending'], 1);
assert.equal(empty.routeWins, 0);
assert.equal(empty.winDays, null);
console.log('路线诊断：异路线胜利、阶段完成未兑现、偶数中位数与空组独立统计');

// Combination summaries keep plain surrender, completed trips and budget wins apart.
const [combo] = summarize([
  { policy: 'blockade-lower-wait', won: true, routeWon: false, routeGoalCompleted: false, withinBudget: true, day: 18,
    winType: '孤城请降', stopReason: 'ending', controller: { complete: false, phase: 'approach-tunnel' }, milestones: {} },
  { policy: 'blockade-lower-wait', won: false, routeWon: false, routeGoalCompleted: true, withinBudget: false, day: 37,
    winType: null, stopReason: 'day-limit', controller: { complete: true, phase: 'complete' },
    milestones: { lowerEntered: 12, lowerReturned: 13 } },
  { policy: 'blockade-lower-wait', won: true, routeWon: true, routeGoalCompleted: true, withinBudget: false, day: 37,
    winType: '孤城请降', stopReason: 'ending', controller: { complete: true, phase: 'complete' },
    milestones: { lowerEntered: 12, lowerReturned: 13 } },
  { policy: 'blockade-lower-wait', won: true, routeWon: true, routeGoalCompleted: true, withinBudget: true, day: 20,
    winType: '孤城请降', stopReason: 'ending', controller: { complete: true, phase: 'complete' },
    milestones: { lowerEntered: 12, lowerReturned: 13 } },
], ['blockade-lower-wait']);
assert.equal(combo.anyWins, 3);
assert.equal(combo.routeWins, 2);
assert.equal(combo.budgetRouteWins, 1);
assert.equal(combo.routeGoalsCompleted, 3);
assert.equal(combo.enteredTargetLayer, 3);
assert.equal(combo.returnedFromTargetLayer, 3);
assert.equal(combo.failures['approach-tunnel/ending'], 1);
assert.equal(combo.failures['mid-cashout/day-limit'], 1);

// A real run truncated before a cross-layer objective must not become a victory.
const cut = runPolicy(0, 'sky-side-gate', { maxDays: 36, maxTicks: 1 });
assert.equal(cut.stopReason, 'step-limit');
assert.equal(cut.terminal, false);
assert.equal(cut.routeWon, false);
assert.equal(cut.routeGoalCompleted, false);
assert.equal(cut.controller.complete, false);
assert.equal(cut.withinBudget, true);
console.log('真实路线截断：步骤预算耗尽不冒充完成或战败');

// Typos and invalid horizons must error, not silently produce losing samples.
assert.throws(() => runPolicy(0, 'sky-typo'), Error);
assert.throws(() => runPolicy(0, 'retreat', { maxDays: 0 }), Error);
assert.throws(() => runPolicy(0, 'retreat', { maxTicks: NaN }), Error);
console.log('诊断输入：未知路线和非法预算被拒绝，不混入路线失败率');

// Tuning errors are input errors, never unfinished/losing route records.
for (const earthBonus of [NaN, Infinity, -Infinity, -0.01, 0.2001, '0.1', null, true]) {
  assert.throws(() => runPolicy(0, 'retreat', { earthBonus }), Error);
}

// Provenance must distinguish tuning variants and remain isolated per game.
const native = createGame(0);
let shipped;
try { shipped = sourceSummary(native.probe); } finally { native.dispose(); }
const shippedBonus = shipped.ruleset.CONFIG.EARTH_ASSAULT_BONUS;
assert.equal(cut.earthBonus, shippedBonus);
assert.equal(cut.rulesetHash, shipped.rulesetHash);
const variantHashes = new Set();
for (const earthBonus of [0, 0.1, 0.2]) {
  const variant = runPolicy(0, 'sky-side-gate', { maxDays: 36, maxTicks: 1, earthBonus });
  const expectedRules = { ...shipped.ruleset, CONFIG: { ...shipped.ruleset.CONFIG, EARTH_ASSAULT_BONUS: earthBonus } };
  assert.equal(variant.earthBonus, earthBonus);
  assert.equal(variant.rulesetHash, hashText(stableStringify(expectedRules)));
  variantHashes.add(variant.rulesetHash);
}
assert.equal(variantHashes.size, 3);
const afterVariants = runPolicy(0, 'sky-side-gate', { maxDays: 36, maxTicks: 1 });
assert.equal(afterVariants.earthBonus, shippedBonus);
assert.equal(afterVariants.rulesetHash, shipped.rulesetHash);
const independent = createGame(0);
try {
  assert.equal(independent.probe.CONFIG.EARTH_ASSAULT_BONUS, shippedBonus);
  assert.equal(sourceSummary(independent.probe).rulesetHash, shipped.rulesetHash);
} finally { independent.dispose(); }
console.log('地脉对照：规则哈希区分三档参数，独立新局不泄漏配置');

// Exercise the public CLI rather than exporting its parser or mocking games.
function cli(extra) {
  return spawnSync(process.execPath, [path.join(__dirname, 'route_balance_probe.js'),
    '--seeds', '0', '--policies', 'sky-side-gate', '--max-ticks', '1', ...extra],
  { encoding: 'utf8' });
}
for (const value of ['NaN', '-0.01', '0.2001', '']) {
  const invalid = cli(['--earth-bonus', value]);
  assert.equal(invalid.status, 1, invalid.stderr);
  assert.equal(invalid.stdout, '');
}
const missing = cli(['--earth-bonus']);
assert.equal(missing.status, 1, missing.stderr);
for (const earthBonus of [undefined, 0, 0.1, 0.2]) {
  const result = cli(earthBonus === undefined ? [] : ['--earth-bonus', String(earthBonus)]);
  assert.equal(result.status, 0, result.stderr);
  const { meta } = JSON.parse(result.stdout.slice(result.stdout.indexOf('{')));
  const effectiveBonus = earthBonus === undefined ? shippedBonus : earthBonus;
  const expectedRules = { ...shipped.ruleset, CONFIG: { ...shipped.ruleset.CONFIG, EARTH_ASSAULT_BONUS: effectiveBonus } };
  assert.equal(meta.earthBonus, effectiveBonus);
  assert.equal(meta.profile.earthBonus, effectiveBonus);
  assert.equal(meta.rulesetHash, hashText(stableStringify(expectedRules)));
  assert.equal(meta.sourceHash, shipped.sourceHash);
}
console.log('诊断CLI：非法倍率在采样前报错，有效倍率和省略默认值均写入真实规则哈希与元数据');
