'use strict';

/* 上层警戒曲线快速仿真。警戒在每次进入时从 0 开始；训练、推岛、日结各 +1。 */
const BASE_RANGE = 3.2;
const RANGE_CAP = 4.1;
const POWER_CAP = 1.45;

function rangeFor(alert) {
  const bonus = Math.min(alert, 4) * 0.10 + Math.min(Math.max(0, alert - 4), 6) * 0.06
    + Math.max(0, alert - 10) * 0.02;
  return Math.min(BASE_RANGE + bonus, RANGE_CAP);
}
function powerFor(alert) {
  const bonus = Math.min(alert, 3) * 0.05 + Math.min(Math.max(0, alert - 3), 4) * 0.035
    + Math.max(0, alert - 7) * 0.015;
  return Math.min(1 + bonus, POWER_CAP);
}
function state(days, trainsPerDay, pushesPerDay) {
  const alert = days * (trainsPerDay + pushesPerDay + 1);
  return {
    days,
    trainsPerDay,
    pushesPerDay,
    alert,
    power: powerFor(alert),
    range: rangeFor(alert),
  };
}

for (const [trains, pushes] of [[0, 0], [0, 1], [1, 1], [3, 1]]) {
  const rows = [];
  for (let day = 1; day <= 4; day++) {
    const s = state(day, trains, pushes);
    rows.push(`第${day}夜 警戒${s.alert}/战力×${s.power.toFixed(1)}/距离${s.range.toFixed(2)}`);
  }
  console.log(`每日训练${trains}/推岛${pushes}次：${rows.join(' | ')}`);
}

const normal = state(3, 0, 0);
const evasive = state(3, 0, 1);
const busy = state(4, 1, 1);
if (Math.abs(normal.power - 1.15) > 1e-9 || Math.abs(normal.range - 3.5) > 1e-9)
  throw new Error('正常逗留警戒曲线异常');
if (evasive.power >= 1.3 || evasive.range >= 3.8)
  throw new Error('连续推岛后的警戒增长过快');
if (busy.power >= 1.4 || busy.range > 4.1 || powerFor(99) !== POWER_CAP)
  throw new Error('高频操作的警戒封顶异常');
console.log(`平衡结论：三天每天推岛仍仅战力×${evasive.power.toFixed(2)}/距离${evasive.range.toFixed(2)}；极端警戒封顶×${POWER_CAP}。`);
