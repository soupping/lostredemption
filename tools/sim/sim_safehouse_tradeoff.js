'use strict';

/*
 * 整备据点和普通驻扎的同预算对照。
 *
 * 此处刻意从一座已经激活、生命 124 的整备据点开始：这是它最有利、也最接近
 * 实战中发现预置据点后的情况。每项都按照 game.js 的 120/80 阈值、维护递增、
 * 三夜免费长驻与容量公式结算；不假设敌军缺席而把“庇护”换算成兵力。
 */
const RULE = {
  ap: 3,
  lifeMax: 150,
  safeLife: 120,
  safeBreak: 80,
  safeMaintenance: 10,
  safeFreeDays: 3,
  restLife: 6,
  trainLife: 8,
  recruitNum: 8,
  recruitLife: 0.5,
  baseCap: 75,
};

function cap(s) { return Math.max(0, Math.floor(RULE.baseCap * s.life / 100)); }
function tier(life) { return life > 80 ? 0 : life > 50 ? 1 : life > 20 ? 2 : 3; }
function syncSafe(s) {
  if (s.life <= RULE.safeBreak) s.active = false;
  else if (s.life > RULE.safeLife) s.active = true;
}
function rest(s) { s.life = Math.min(RULE.lifeMax, s.life + RULE.restLife); syncSafe(s); }
function train(s) { s.life -= RULE.trainLife; s.trains++; syncSafe(s); }
function recruit(s) {
  const n = Math.max(0, Math.min(RULE.recruitNum, cap(s) - s.army));
  if (!n) return 0;
  s.army += n;
  s.recruits += n;
  s.life -= n * RULE.recruitLife;
  syncSafe(s);
  return n;
}

function run(name, safe, policy, days = 6) {
  const s = {
    name, safe, active: safe, life: safe ? 124 : 100, army: 30,
    recruits: 0, trains: 0, deserters: 0, shelterNights: 0, safeStreak: 0,
    useStreak: 0, forcedOut: false, rows: [],
  };
  for (let day = 1; day <= days; day++) {
    const tax = safe && s.active ? Math.max(0, s.safeStreak - RULE.safeFreeDays) : 0;
    let ap = RULE.ap;
    if (tax >= ap) { s.forcedOut = true; break; }
    ap -= tax;
    const visitedSafe = safe && s.active;
    const beforeArmy = s.army;
    const beforeTrains = s.trains;
    const beforeLife = s.life;
    policy(s, () => ap, v => { ap = v; });

    const sheltered = safe && s.active;
    if (sheltered) s.shelterNights++;
    s.safeStreak = sheltered ? s.safeStreak + 1 : 0;
    let maintenance = 0;
    if (visitedSafe) {
      s.useStreak++;
      maintenance = RULE.safeMaintenance + 2 * (s.useStreak - 1);
      s.life = Math.max(0, s.life - maintenance);
      syncSafe(s);
    }
    // 游戏中的超编在据点维护之后结算：因此“还能招募”不代表当夜能完整带走。
    const overCap = Math.max(0, s.army - cap(s));
    let crowdDamage = 0, desert = 0;
    if (overCap > 0) {
      crowdDamage = Math.ceil(overCap / 3);
      s.life = Math.max(0, s.life - crowdDamage);
      syncSafe(s);
      desert = Math.min(s.army, Math.ceil(overCap * (tier(s.life) === 3 ? 0.5 : 0.25)));
      s.army -= desert;
      s.deserters += desert;
    }
    s.rows.push({ day, tax, spent: RULE.ap - ap, life: s.life, army: s.army,
      gained: s.army - beforeArmy, trained: s.trains - beforeTrains, maintenance,
      sheltered, started: beforeLife, overCap, crowdDamage, desert });
  }
  return s;
}

/* 先修房，保留招募所需行动点；在整备据点中当天首个训练/招募 -1 AP。 */
function recruitAndRest(s, ap, setAp) {
  const recruitCost = s.safe && s.active ? 1 : 2;
  let left = ap();
  while (left > recruitCost) { rest(s); left--; }
  if (left >= recruitCost && recruit(s) > 0) left -= recruitCost;
  setAp(left);
}
function trainRecruitAndRest(s, ap, setAp) {
  let left = ap();
  const trainCost = s.safe && s.active ? 0 : 1;
  if (left >= trainCost) { train(s); left -= trainCost; }
  const recruitCost = s.safe && s.active ? 2 : 2; // 整备减免已用于训练
  if (left >= recruitCost && recruit(s) > 0) left -= recruitCost;
  while (left > 0) { rest(s); left--; }
  setAp(left);
}

const plans = [
  run('整备：修房后招募', true, recruitAndRest),
  run('普通：修房后招募', false, recruitAndRest),
  run('整备：训练＋招募', true, trainRecruitAndRest),
  run('普通：训练＋招募', false, trainRecruitAndRest),
];

for (const s of plans) {
  const last = s.rows[s.rows.length - 1];
  const status = !s.safe ? '普通房，无庇护'
    : s.forcedOut ? '第 7 日将被长驻税赶出' : s.active ? '据点仍有效' : '据点已失效';
  console.log(`${s.name}：招募 +${s.recruits} 人、逃散 ${s.deserters} 人、净增 ${s.army - 30} 人、训练 ${s.trains} 次、` +
    `庇护 ${s.shelterNights} 夜、末日生命 ${last ? last.life.toFixed(1) : s.life.toFixed(1)}、` +
    `容量 ${last ? cap(last) : cap(s)}、${status}`);
  console.log('  ' + s.rows.map(r => `D${r.day}: ${r.gained >= 0 ? '+' : ''}${r.gained}兵/${r.trained ? '训' : '—'}，生${r.life.toFixed(1)}，` +
    `${r.sheltered ? '庇护' : '无庇护'}${r.maintenance ? `，维护-${r.maintenance}` : ''}${r.tax ? `，长驻税-${r.tax}AP` : ''}` +
    `${r.desert ? `，超编${r.overCap}→逃${r.desert}` : ''}`).join(' ｜ '));
}

const safeRecruit = plans[0], normalRecruit = plans[1];
if (safeRecruit.recruits !== 40 || safeRecruit.shelterNights !== 6 || safeRecruit.army !== 64)
  throw new Error(`整备招募基线漂移：+${safeRecruit.recruits} / ${safeRecruit.shelterNights} 夜`);
if (normalRecruit.army <= safeRecruit.army)
  throw new Error(`普通驻扎招募异常偏低：+${normalRecruit.recruits}`);
