'use strict';
/* =====================================================================
 * 上层「天空之城」：浮岛 + 摆渡人 + 新兵种（龙骑士/投弹手）
 * 依赖 game.js 的全局：CONFIG, S, UI, log, spend, battle, armyTotal,
 * gainTreasure, gotoMid, TREASURE_POOL, proj, poly, lerp2, drawSoldier,
 * setView, T/OX/OY/VW/VH, UNIT_TYPES, defeat
 * ===================================================================== */

const SKY = {
  ISLANDS: 24,   // 功能岛 17/24（金4+宝3+裂3+甬1+恩5+巡天台1），空岛 7 座作跳板
  FREE_DIST: 3,          // 该距离内引渡免费
  COST_DIST: [5, 7, 9],  // 1/2/3 行动点的距离分档
  TRAIN_RANGE_STEP: 0.25, // 攻防训练附带渡距；达到上限后仍完整升级攻防
  TRAIN_RANGE_CAP: 3,
  ENEMY_RANGE: 3.2,      // 敌军每日引渡距离（基础值；推送浮岛可有效甩尾）
  ALERT_RANGE_CAP: 4.1,  // 警戒引渡硬上限；多次规避不会把整张图都变成红圈
  ALERT_POWER_CAP: 1.45, // 警戒战力硬上限；增长为分段递减，不会翻倍
  RECOIL_RATE: 0.08,     // 普通引渡只保留轻微反冲；显著改路交给主动推岛
  RECOIL_MIN: 0.4,
  RECOIL_MAX: 0.8,
  PUSH_RANGE: 6,         // 摆渡人协令推岛的选岛范围
  PUSH_DIST: 3.0,        // 推岛距离（1 建设点，不占行动点）
  REGROW_DAYS: 2,        // 摆渡人重新培养天数
  GOLD_STOCK: { dragoon: 8, bomber: 6 },   // 金岛差异化：龙骑是远程突防主力（配额多），投弹范围轰炸更稀有
  PATROL_CAP: 2,         // 清场巡逻：敌军被歼后视野外补至该上限（上层不会零风险空转）
  PATROL_RATE: 0.3,      // 巡逻队规模 = 初始敌军 × 该比例
  WATCHTOWER_GUARD: 45,   // 巡天台守卫规模
  SIDE_GATE_GARRISON_LOSS: 5, // 侧门首次永久破口的驻军损失，受 garrisonFloor 限制
  ASSIMILATE_MAX: 3,      // 安全港上限：三港正好满足巡天台内应，防止封锁整张航路网
  HIRE_COST: 3,           // 接替者只修复断航；价格与普通雇兵对齐，避免事故税过重
};

function normalizeUpperTrainingRange(U) {
  if (!U) return 0;
  U.rangeBonus = Number.isFinite(U.rangeBonus)
    ? Math.max(0, Math.min(SKY.TRAIN_RANGE_CAP, U.rangeBonus)) : 0;
  return U.rangeBonus;
}

function upperTrainingRangeGain(U) {
  return Math.min(SKY.TRAIN_RANGE_STEP, SKY.TRAIN_RANGE_CAP - normalizeUpperTrainingRange(U));
}

/* 警戒只约束本次上层停留：每次重返清零，由训练和逗留重新累积。 */
function skyEnemyRange() {
  const U = S.upper;
  const a = Math.max(0, U.alert || 0);
  // 前 4 点每点 +0.10，随后 6 点每点 +0.06，再往后只 +0.02。
  const bonus = Math.min(a, 4) * 0.10 + Math.min(Math.max(0, a - 4), 6) * 0.06
    + Math.max(0, a - 10) * 0.02;
  return Math.min(SKY.ENEMY_RANGE + bonus, SKY.ALERT_RANGE_CAP);
}
function skyAlertPower() {
  const a = Math.max(0, S.upper.alert || 0);
  // 1~3 点较明显，之后递减：警戒 3/6/10/14 ≈ ×1.15/1.26/1.34/1.40。
  const bonus = Math.min(a, 3) * 0.05 + Math.min(Math.max(0, a - 3), 4) * 0.035
    + Math.max(0, a - 7) * 0.015;
  return Math.min(1 + bonus, SKY.ALERT_POWER_CAP);
}
function skyEnemyThreat(e) { return Math.max(1, Math.ceil(e.size * skyAlertPower())); }
function raiseSkyAlert(amount, reason) {
  const U = S.upper;
  U.alert = Math.max(0, (U.alert || 0) + amount);
  log(`天空警戒 +${amount}${reason ? `（${reason}）` : ''}：现 ${U.alert}；追兵战力 ×${skyAlertPower().toFixed(2)}，引渡 ${skyEnemyRange().toFixed(2)} 格。`, 'bad');
}

/* 推动浮岛（反冲/协令共用）：先求可用落点，供实际移动与方向预览复用。 */
function slideIslandPosition(isl, dx, dy, dist) {
  const U = S.upper;
  const L = Math.hypot(dx, dy) || 1;
  for (const step of [dist, dist * 0.66, dist * 0.33]) {
    const nx = Math.min(16.5, Math.max(0.5, isl.x + dx / L * step));
    const ny = Math.min(8.5, Math.max(0.5, isl.y + dy / L * step));
    if (U.islands.every(i => i.id === isl.id || Math.hypot(i.x - nx, i.y - ny) >= 1.2)) {
      return { x: nx, y: ny, moved: step };
    }
  }
  return null;
}
function slideIsland(isl, dx, dy, dist) {
  const pos = slideIslandPosition(isl, dx, dy, dist);
  if (!pos) return 0;
  isl.x = pos.x; isl.y = pos.y;
  return pos.moved;
}

const SKY_POOL = [
  { key: 'ferry', name: '摆渡人亲和', quality: 'white', desc: '引渡距离 +50%（本场永久）' },
  { key: 'ap',    name: '急急如律令', quality: 'white', desc: '立即获得 3 行动点' },
  { key: 'horn',  name: '援军号角',   quality: 'white', desc: '立即招募 4 剑客 + 2 盾兵' },
  { key: 'portal-lure', name: '裂缝吸引', quality: 'blue', desc: '2 天内追兵被引向裂缝浮岛' },
  { key: 'reveal', name: '天照之眼', quality: 'blue', desc: '永久标记上层特殊岛；中层小地图同时标出未探索的资源房与商店' },
  { key: 'cloud-sail', name: '云隐帆', quality: 'purple', desc: '警戒 -3，下次引渡免费' },
];

/* 天恩（一次性跨层支援，普通岛随机携带；icon 颜色即岛上菱形标记色） */
const SKY_BOONS = [
  { key: 'thunder',   name: '轰雷',     color: '#f0c020', desc: '落雷轰击中层最强追兵（-15 人）' },
  { key: 'beacon',    name: '信标',     color: '#4a9ae8', desc: '回中层后 2 天内追兵全图可见' },
  { key: 'supply',    name: '军资箱',   color: '#8a9a5a', desc: '+4 失落币、+8 木材' },
  { key: 'spirit',    name: '英灵祭奠', color: '#7ab8d9', desc: '下次入渊初始怨魂 +10' },
  { key: 'light',     name: '圣辉',     color: '#e8dc9a', desc: '下次入渊初始怨气 -15' },
];
const skyBoon = (k) => SKY_BOONS.find(b => b.key === k);
const PUSH_DIRS = {
  'pi-n': [0, -1], 'pi-ne': [Math.SQRT1_2, -Math.SQRT1_2], 'pi-e': [1, 0],
  'pi-se': [Math.SQRT1_2, Math.SQRT1_2], 'pi-s': [0, 1],
  'pi-sw': [-Math.SQRT1_2, Math.SQRT1_2], 'pi-w': [-1, 0],
  'pi-nw': [-Math.SQRT1_2, -Math.SQRT1_2],
};

function pushGhostAtScreen(mx, my) {
  const U = S.upper;
  if (!U || U.pushSel === null) return null;
  const target = skyIsl(U.pushSel);
  if (!target) return null;
  let best = null, bd = Infinity;
  for (const [act, [dx, dy]] of Object.entries(PUSH_DIRS)) {
    const [sx, sy] = proj(target.x + dx * SKY.PUSH_DIST, target.y + dy * SKY.PUSH_DIST);
    const d = Math.hypot(mx - sx, my - sy);
    if (d < bd) { bd = d; best = act; }
  }
  return bd <= Math.max(18, T * 0.28) ? best : null;
}

function pushTargetEligible(isl) {
  const U = S.upper;
  if (!U || !isl || isl.id === U.playerIsl || isl.type === 'watchtower') return false;
  if (isl.ferry !== 'alive' || (isl.bracedUntil || 0) >= S.day) return false;
  return skyDist(skyIsl(U.playerIsl), isl) <= SKY.PUSH_RANGE;
}

/* 旧档兼容：巡天台加入前的上层存档没有地标字段。
 * 优先复用已有巡天台；否则从普通空岛中选离玩家最远的一座，避免覆盖兵种岛和主要资源点。 */
function ensureUpperWatchtower(U) {
  if (!U || !Array.isArray(U.islands) || !U.islands.length) return null;
  let watch = U.islands.find(i => i && i.id === U.watchtowerId && i.type === 'watchtower')
    || U.islands.find(i => i && i.type === 'watchtower');
  if (!watch) {
    const origin = U.islands.find(i => i && i.id === U.playerIsl) || U.islands[0];
    const normal = U.islands.filter(i => i && i.id !== U.playerIsl && i.type === 'normal');
    const plain = normal.filter(i => !i.treasure && !i.crack && !i.tunnel && !i.boon);
    const pool = plain.length ? plain : normal.length ? normal : U.islands.filter(i => i && i.id !== U.playerIsl);
    watch = pool.slice().sort((a, b) => {
      const da = origin ? Math.hypot(a.x - origin.x, a.y - origin.y) : 0;
      const db = origin ? Math.hypot(b.x - origin.x, b.y - origin.y) : 0;
      return db - da || a.id - b.id;
    })[0] || U.islands[0];
    watch.type = 'watchtower';
  }
  U.watchtowerId = watch.id;
  watch.watchDefeated = !!watch.watchDefeated;
  if (U.watchIntroShown === undefined) U.watchIntroShown = false;
  return watch;
}

function genUpper() {
  const U = S.upper = {
    islands: [], enemies: [], playerIsl: 0, entries: 0, enemySeq: 3, alert: 0,
    ferryBoost: false, freeFerryTrips: 0, hoverIsl: null, inspectIsl: null,
    lureTurns: 0, revealed: false,
    rangeBonus: 0, pushFrom: null, pushMode: false, pushSel: null,
    slayDeparture: null,       // 已选“离岛后灭口”的出发岛 id；真正引渡时才额外扣 1 AP
    watchtowerId: null, watchIntroShown: false, patrolTypeBag: [],
  };
  // 24 座浮岛：保持最小间距，并保证初始 9 格引渡图连通。
  const connected = (ps) => {
    if (ps.length !== SKY.ISLANDS) return false;
    const seen = new Set([0]), q = [0];
    while (q.length) {
      const a = q.shift();
      for (let i = 0; i < ps.length; i++) {
        if (seen.has(i) || Math.hypot(ps[a][0] - ps[i][0], ps[a][1] - ps[i][1]) > SKY.COST_DIST[2]) continue;
        seen.add(i); q.push(i);
      }
    }
    return seen.size === ps.length;
  };
  let pts = [];
  for (let attempt = 0; attempt < 30 && !connected(pts); attempt++) {
    const candidate = [[1, 3.2]];
    let guard = 0;
    while (candidate.length < SKY.ISLANDS && guard++ < 8000) {
      const x = 0.5 + gameRandom() * 16, y = 0.5 + gameRandom() * 8;
      if (candidate.every(p => Math.hypot(p[0] - x, p[1] - y) > 1.6)) candidate.push([x, y]);
    }
    pts = candidate;
  }
  for (let i = 0; i < pts.length; i++)
    U.islands.push({ id: i, x: pts[i][0], y: pts[i][1], type: 'normal', treasure: false,
                     ferry: 'alive', regrow: 0, guard: 0, crack: 0, tunnel: false,
                     boon: null,              // 天恩（一次性跨层支援）：普通岛随机 5 座持有
                     stock: 0, mercStock: 8 });   // stock=特异兵配额（金岛置 6）；mercStock=雇佣兵配额（普通岛 8）

  // 功能岛先定入口，再围绕入口分配；随机只改变形状，不允许关键功能扎堆或孤立。
  const pool = U.islands.slice(1);
  const take = (score, filter) => {
    let cand = pool.filter(i => !filter || filter(i));
    if (!cand.length) cand = pool.slice();
    cand.sort((a, b) => score(b) - score(a) || a.id - b.id);
    const best = cand[0];
    pool.splice(pool.indexOf(best), 1);
    return best;
  };
  const minDist = (isl, list) => list.length ? Math.min(...list.map(x => skyDist(isl, x))) : 99;

  // 三座入口用最远点采样，避免三裂缝落在同一片云区。
  const cracks = [];
  const crackReady = i => U.islands.filter(j => j.id !== i.id && skyDist(i, j) <= SKY.COST_DIST[0]).length >= 3;
  const firstCracks = pool.filter(crackReady);
  const firstCrack = firstCracks[Math.floor(gameRandom() * firstCracks.length)] || pool[0];
  pool.splice(pool.indexOf(firstCrack), 1); cracks.push(firstCrack);
  while (cracks.length < 3) cracks.push(take(i => minDist(i, cracks), crackReady));
  cracks.forEach((c, i) => { c.crack = i + 1; });

  const goldLeft = { dragoon: 2, bomber: 2 };
  const gold = [], treasures = [], boons = [];
  const boonKeys = shuffledBag(SKY_BOONS.map(b => b.key), gameRandom);
  const goldType = () => {
    const choices = Object.keys(goldLeft).filter(k => goldLeft[k] > 0);
    const maxLeft = Math.max(...choices.map(k => goldLeft[k]));
    const best = choices.filter(k => goldLeft[k] === maxLeft);
    return best[Math.floor(gameRandom() * best.length)];
  };
  const setGold = (isl, type) => {
    isl.type = type; isl.stock = SKY.GOLD_STOCK[type]; goldLeft[type]--; gold.push(isl);
  };

  // 每个入口 5 格内各放一种不同类别的功能：金岛、天恩、宝藏随机对应三处入口。
  const nearKinds = shuffledBag(['gold', 'boon', 'treasure'], gameRandom);
  cracks.forEach((crack, ci) => {
    const near = take(i => -skyDist(i, crack), i => skyDist(i, crack) <= SKY.COST_DIST[0]);
    const kind = nearKinds[ci];
    if (kind === 'gold') setGold(near, goldType());
    else if (kind === 'boon') { near.boon = boonKeys.pop(); boons.push(near); }
    else { near.treasure = true; treasures.push(near); }
  });

  // 剩余金岛优先远离同类；总量固定为龙骑×2、投弹×2。
  while (goldLeft.dragoon + goldLeft.bomber > 0) {
    const type = goldType();
    const same = gold.filter(i => i.type === type);
    const gi = take(i => minDist(i, same) * 2 + minDist(i, gold));
    setGold(gi, type);
  }

  // 巡天台位于入口中远段；甬道保证附近至少有一座 5 格内跳板。
  const watch = take(i => -Math.abs(minDist(i, cracks) - 6));
  if (watch) { watch.type = 'watchtower'; U.watchtowerId = watch.id; }
  const tunnel = take(i => -Math.abs(minDist(i, cracks) - 4.5),
    i => U.islands.some(j => j.id !== i.id && skyDist(i, j) <= SKY.COST_DIST[0]));
  if (tunnel) tunnel.tunnel = true;

  while (treasures.length < 3) {
    const ti = take(i => minDist(i, treasures)); ti.treasure = true; treasures.push(ti);
  }
  while (boons.length < 5) {
    const bi = take(i => minDist(i, boons)); bi.boon = boonKeys.pop(); boons.push(bi);
  }

  // 每处入口各配一支 4~8 格外的敌军；规模随机落在 0.5/1.0/1.5 倍，兵种三种不重复。
  const init = CONFIG.INIT_SWORD + CONFIG.INIT_SHIELD;
  const sizes = shuffledBag([init * 0.5, init * 1.0, init * 1.5], gameRandom);
  const enemyTypes = shuffledBag(ENEMY_TYPES, gameRandom);
  const occupied = new Set();
  cracks.forEach((crack, i) => {
    let cand = U.islands.filter(x => x.id !== crack.id && !occupied.has(x.id)
      && skyDist(x, crack) >= 4 && skyDist(x, crack) <= 8);
    if (!cand.length) cand = U.islands.filter(x => x.id !== crack.id && !occupied.has(x.id));
    cand.sort((a, b) => Math.abs(skyDist(a, crack) - 5.5) - Math.abs(skyDist(b, crack) - 5.5));
    const isl = cand[0]; occupied.add(isl.id);
    const size = Math.round(sizes[i]);
    U.enemies.push({ id: i + 1, isl: isl.id, size, base: size, type: enemyTypes.pop() });
  });
}

function refreshSkyEnemies() {
  const U = S.upper;
  for (const e of U.enemies) e.size = Math.max(e.size, e.base);
  if (U.entries > 1) log('上层警戒已随重新潜入归零，但残存追兵补足了基础编制。', 'day');
}

/* 上层战利品按初始编制分级；再生巡逻只维持压力，不参与经济循环。 */
function skyBattleGold(e) {
  if (!e || e.role === 'patrol') return 0;
  const n = Math.max(0, e.base || e.size || 0);
  return n <= 15 ? 3 : n <= 30 ? 5 : 7;
}

const skyIsl = (id) => S.upper.islands[id];
const skyDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* 滑岛动画偏移：逻辑坐标已是新位置，绘制时在旧→新之间插值（easeOutCubic 快推慢停）；
 * isle-push 前 40% 是传信阶段，岛不动，之后滑出 */
function isleDrawOffset(isl) {
  for (const a of anims) {
    if (a.isl !== isl.id) continue;
    const t = (nowMs() - a.start) / a.dur;
    if (t < 0 || t >= 1) continue;
    let st = null;
    if (a.kind === 'isle-slide') st = t;
    else if (a.kind === 'isle-push') st = t < 0.4 ? 0 : (t - 0.4) / 0.6;
    if (st === null) continue;
    const e = 1 - Math.pow(1 - st, 3);
    return [(a.fx - a.tx) * (1 - e), (a.fy - a.ty) * (1 - e)];
  }
  return [0, 0];
}

/* 原生航线费用；安全港之间不受距离上限限制。 */
function nativeFerryCost(d, from, to) {
  const U = S.upper;
  if (from && to && from.assimilated && to.assimilated) return 0;
  const k = U.ferryBoost ? 1.5 : 1;
  const rb = normalizeUpperTrainingRange(U);   // 旧档训练渡距也不得突破上限
  let base = null;
  if (d <= SKY.FREE_DIST * k + rb) base = 0;
  else if (d <= SKY.COST_DIST[0] * k + rb) base = 1;
  else if (d <= SKY.COST_DIST[1] * k + rb) base = 2;
  else if (d <= SKY.COST_DIST[2] * k + rb) base = 3;
  if (base === null) return null;
  return base;
}

/* 预览与实际行动共用免费移动和航路契约的可达性。 */
function ferryCost(d, from, to) {
  const cost = nativeFerryCost(d, from, to);
  if (cost === 0) return 0;
  if (S.freeMoves > 0 && (cost !== null || (isCmdr('bai') && S.skills.a >= 3))) return 0;
  if (S.upper.freeFerryTrips > 0) return 0;
  return cost;
}

function skyEnemiesAt(islId) { return S.upper.enemies.filter(e => e.isl === islId); }

function skyResolveBattles(ambush = false) {
  const U = S.upper;
  for (const e of skyEnemiesAt(U.playerIsl)) {
    if (S.over) return false;
    if (e.size <= 0 || !U.enemies.includes(e)) continue;
    if (ambush) log(`敌军 #${e.id}（${TYPE_CN[e.type]}）追上了你！`, 'bad');
    if (!battle(e.size, `追兵 #${e.id}（${TYPE_CN[e.type]}，警戒 ×${skyAlertPower().toFixed(2)}）`,
      e.type, ambush, skyAlertPower(), false, 1, false, skyBattleGold(e))) return false;
    U.enemies = U.enemies.filter(x => x !== e);
    bomberSplash(skyEnemiesAt(U.playerIsl));
    U.enemies = U.enemies.filter(x => x.isl !== U.playerIsl || x.size > 0);
  }
  return !S.over;
}

function skyMove(toId) {
  const U = S.upper;
  if (S.over || toId === U.playerIsl) return;
  const from = skyIsl(U.playerIsl), to = skyIsl(toId);
  if (from.ferry !== 'alive') { log('本岛摆渡人已死，无法引渡（等待重新培养）。', 'bad'); return; }
  const nativeCost = nativeFerryCost(skyDist(from, to), from, to);
  const shrinkOK = isCmdr('bai') && S.skills.a >= 3 && S.freeMoves > 0;
  const useMove = nativeCost !== 0 && S.freeMoves > 0 && (nativeCost !== null || shrinkOK);
  const useTicket = nativeCost !== 0 && !useMove && U.freeFerryTrips > 0;
  if (nativeCost === null && !useMove && !useTicket) {
    log('距离太远，一日之内无法引渡。', 'bad'); return;
  }
  const cost = useMove || useTicket ? 0 : nativeCost;
  const slayAfter = U.slayDeparture === from.id;
  if (S.ap < cost + (slayAfter ? 1 : 0)) {
    log(`行动点不足（本次引渡${cost ? ` ${cost}` : '免费'}${slayAfter ? '，离岛灭口另需 1' : ''}）。`, 'bad');
    noApFx(); return;
  }
  if (cost > 0 && !spend(cost)) return;
  if (useMove) {
    S.freeMoves--;
    log(nativeCost === null ? '【疾风·缩地】无视距离，免费引渡。' : '【疾风】免费引渡。', 'good');
  } else if (useTicket) {
    U.freeFerryTrips--; log('【航路契约】本次引渡免费且加速。');
  } else if (from.assimilated && to.assimilated) log('【不沉航线】两座安全港之间免费引渡。', 'good');
  if (slayAfter) S.ap--;
  U.playerIsl = toId;
  U.keyTarget = null;
  if (typeof sfx === 'function') sfx('move-upper');
  if (typeof ucamKeepPlayerInView === 'function') ucamKeepPlayerInView();   // 拉远/平移时跳跃，玩家始终拉回视野
  U.pushFrom = from.id;   // 引渡动画：登筏起点
  // 跃迁反冲：只保留轻微位移；显著改路交给玩家主动使用协令推岛。
  const jumpD = skyDist(from, to);
  const recoil = Math.min(SKY.RECOIL_MAX, Math.max(SKY.RECOIL_MIN, jumpD * SKY.RECOIL_RATE));
  const rx0 = from.x, ry0 = from.y;
  const moved = slideIsland(from, from.x - to.x, from.y - to.y, recoil);
  if (moved > 0)
    pushAnim({ kind: 'isle-slide', isl: from.id, fx: rx0, fy: ry0, tx: from.x, ty: from.y, dur: 750 });
  // 引渡动画：登筏 → 载军飞渡 → 下筏（三段式）
  pushAnim({ kind: 'ferry', fx: from.x, fy: from.y, tx: to.x, ty: to.y, dur: 900 });
  startAnims();
  log(`引渡 → 浮岛 #${toId}（${cost} 行动点）。反冲将浮岛 #${from.id} 推离 ${moved > 0 ? moved.toFixed(1) : 0} 格。`);
  if (slayAfter) {
    from.ferry = 'dead'; from.regrow = 3; U.slayDeparture = null;
    pushAnim({ kind: 'slay', wx: from.x, wy: from.y, dur: 520 });
    if (typeof sfx === 'function') sfx('slay', 0, 0.46);
    startAnims();
    log(`离岛后灭口：浮岛 #${from.id} 的摆渡人已死，身后航线锚定 3 天——追兵无法循路跟来。`, 'good');
    if (typeof storyNotify === 'function') storyNotify('ferryman-slain', { island: from.id });
  }
  if (typeof tutorialEvent === 'function') tutorialEvent('ferry');
  skyResolveBattles();
  if (typeof storyStep === 'function') storyStep('upper', 'ferry');
  render();
}

function upperRecruitCount(isl, act) {
  if (act === 'expand')
    return (isl.type === 'dragoon' || isl.type === 'bomber') && isl.stock > 0 ? 1 : 0;
  return isl.type === 'normal' ? Math.min(2, Math.max(0, isl.mercStock || 0)) : 0;
}

function upperActionEffect(act) {
  const U = S.upper, isl = skyIsl(U.playerIsl);
  if (act === 'train-atk' || act === 'train-def') {
    const gain = upperTrainingRangeGain(U);
    return {
      text: `${act === 'train-atk' ? '攻击' : '盾防'}+${CONFIG.TRAIN_BONUS} · ${gain > 0 ? `渡距+${gain}` : '渡距已满'} · 警+1`,
      title: `本次训练等级+1，${gain > 0 ? `引渡距离+${gain}（累计上限+${SKY.TRAIN_RANGE_CAP}）` : '渡距已满，攻防仍完整升级'}，警戒+1；上层无房间生命与攻防训练软上限。${act === 'train-atk' ? '攻击只增加剑客、龙骑、投弹手与弩手的战力。' : '防御只增加盾兵战力，不是全军减伤。'}等级也对后续招募的对应兵种生效。` };
  }
  if (act === 'expand' || act === 'hire-sword' || act === 'hire-shield') {
    const n = upperRecruitCount(isl, act);
    const type = act === 'expand' ? isl.type : act === 'hire-sword' ? 'sword' : 'shield';
    return { text: `+${n}${UNIT_NAME[type] || '特异兵'} · 警戒不变`,
      title: `3失落币，当前兵源可招${n}人；上层无房间容量限制。${n === 1 && act !== 'expand' ? '本岛仅余1人，仍花3币。' : ''}` };
  }
  if (act === 'infiltrate' && isl.id === U.watchtowerId && !isl.watchDefeated) {
    const preview = previewBattle(SKY.WATCHTOWER_GUARD, 'shield', { layer: 'upper', siegeK: skyAlertPower() });
    const netLoss = preview.beforeHeadcount - preview.afterHeadcount;
    const rescue = S.treasures.some(t => t.key === 'backtrack') ? '耗回溯入渊' : '本局结束';
    return {
      text: preview.won ? `预计胜 · 净${netLoss < 0 ? '增' : '损'}${Math.abs(netLoss)}人` : `预计败 · ${rescue}`,
      title: `战力${preview.playerPower} / 敌${preview.enemyPower}；${battleFailureText('upper')}`,
      warn: !preview.won,
    };
  }
  return null;
}

function upperWatchtowerForecastHtml() {
  const isl = skyIsl(S.upper.playerIsl);
  if (isl.id !== S.upper.watchtowerId || isl.watchDefeated) return '';
  const preview = previewBattle(SKY.WATCHTOWER_GUARD, 'shield', { layer: 'upper', siegeK: skyAlertPower() });
  return regularActionForecast(preview, '巡天台 · 2行动', battleFailureText('upper'));
}

function skyReturn(isl) {
  const U = S.upper;
  function land(dest) {
    if (S.over || S.layer !== 'upper' || U !== S.upper || U.playerIsl !== isl.id || dest?.collapsed) return;
    if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。'); }
    else if (!spend(1)) return;
    U.slayDeparture = null;
    gotoMid('crack', isl.crack || 3, dest);
    if (typeof tutorialEvent === 'function') tutorialEvent('upper-exit');
    render();
  }
  if (!U.islands.some(i => i.assimilated || i.watchDefeated)) return land();
  const choices = S.rooms.filter(r => !r.collapsed && (r.crack || r.tunnel) && S.explored.has(idx(r.x, r.y)))
    .map(r => ({ t: `${r.tunnel ? '甬道' : '裂缝'} (${r.x},${r.y})`, cb: () => land(r) }));
  choices.push({ t: '随机降落', cb: () => land() }, { t: '取消', cb: render });
  showTravelEvent('guide', '安全港引航', '选择已探索的落点。落地遇敌立即接战。' + (S.freeWarp ? '本次免费。' : '确认后消耗 1 行动。'), null, choices);
}

function portTransport(isl) {
  if (!UI.upper.can('port-transport')) return;
  const choices = [];
  const cargo = { dragoon: '龙骑士 1 人', bomber: '投弹手 1 人', gold: '失落币 2 枚' };
  if (isl.cargo) choices.push({ t: `取回${cargo[isl.cargo.type]}`, cb() {
    const item = isl.cargo;
    if (!item) return;
    if (item.type === 'gold') S.gold += 2;
    else {
      S.player[item.type]++;
      normalizeElite();
      S.player.elite[item.type] += item.elite;
    }
    delete isl.cargo;
    render();
  } });
  for (const port of S.upper.islands) {
    if (!port.assimilated || port === isl || port.cargo) continue;
    for (const [type, name] of Object.entries(cargo)) {
      const available = () => type === 'gold' ? S.gold >= 2 : S.player[type] && armyTotal() > 1;
      choices.push({ t: `送往 #${port.id} · ${name}`, disabled: !available(), cb() {
        if (port.cargo || !available()) return;
        if (type === 'gold') { S.gold -= 2; port.cargo = { type }; }
        else port.cargo = { type, elite: removePlayerUnits(type, 1).elite };
        log(`已将${name}送至安全港 #${port.id}，到港后可取回。`, 'good');
        render();
      } });
    }
  }
  choices.push({ t: '取消', cb: render });
  showTravelEvent('cache', '港间转运', '每港可寄存一批，途中不参战、不计驻扎人数。到目标港免费取回。', null, choices);
}

function upperAction(act) {
  const U = S.upper;
  const p = S.player;
  const isl = skyIsl(U.playerIsl);
  switch (act) {
    case 'train-atk': {
      if (!spend(1)) break;
      p.atk++;
      if (typeof sfx === 'function') sfx('train');
      const gain = upperTrainingRangeGain(U);
      U.rangeBonus += gain;
      raiseSkyAlert(1, '操练声暴露行踪');
      pushFx(isl.x, isl.y, 'train-atk');
      log(`训练·攻击：剑／龙／投／弩每人战力 +${CONFIG.TRAIN_BONUS}（Lv.${p.atk}），${gain > 0 ? `引渡距离 +${gain}${U.rangeBonus >= SKY.TRAIN_RANGE_CAP ? '，渡距已满' : ''}` : '渡距已满，攻击照常升级'}。`);
      if (typeof tutorialEvent === 'function') tutorialEvent('train-atk');
      break;
    }
    case 'train-def': {
      if (!spend(1)) break;
      p.def++;
      if (typeof sfx === 'function') sfx('train');
      const gain = upperTrainingRangeGain(U);
      U.rangeBonus += gain;
      raiseSkyAlert(1, '操练声暴露行踪');
      pushFx(isl.x, isl.y, 'train-def');
      log(`训练·防御：盾兵每人战力 +${CONFIG.TRAIN_BONUS}（Lv.${p.def}），${gain > 0 ? `引渡距离 +${gain}${U.rangeBonus >= SKY.TRAIN_RANGE_CAP ? '，渡距已满' : ''}` : '渡距已满，防御照常升级'}。`);
      if (typeof tutorialEvent === 'function') tutorialEvent('train-def');
      break;
    }
    case 'expand': {
      if (isl.type !== 'dragoon' && isl.type !== 'bomber') { log('本岛没有特异兵种可招募（金色岛屿才有）。', 'bad'); break; }
      if (!upperRecruitCount(isl, act)) { log('本岛的特异兵已招尽，重返上层也不会补充。', 'bad'); break; }
      if (S.gold < 3) { log('失落币不足（特异兵 3 币/人）。', 'bad'); break; }
      S.gold -= 3; isl.stock--;
      const t = isl.type;
      const before = p[t];
      p[t]++;
      if (typeof sfx === 'function') sfx('recruit');
      pushFx(isl.x, isl.y, 'recruit-' + t, '+1', 900);
      pushAnim({ kind: 'unit-join', id: t, unitType: t, unitName: UNIT_NAME[t],
                 before, after: p[t], dur: 1450 });
      startAnims();
      log(`扩充：1 名${UNIT_NAME[t]}加入（-3 失落币，本岛剩 ${isl.stock} 人）。`, 'good');
      // 先让玩家看清入队动画，再推进教程；否则下一步说明卡会立刻盖住反馈横幅。
      if (typeof tutorialEvent === 'function') {
        if (typeof setTimeout === 'function') {
          setTimeout(() => {
            if (S.upper === U && S.layer === 'upper' && !S.over) tutorialEvent('expand');
          }, 1500);
        } else tutorialEvent('expand');
      }
      break;
    }
    case 'hire-sword': case 'hire-shield': {
      if (isl.type !== 'normal') { log('金色岛屿只出特异兵，没有雇佣兵。', 'bad'); break; }
      if (isl.mercStock <= 0) { log('本岛的雇佣兵已招完，重返上层也不会补充。', 'bad'); break; }
      if (S.gold < 3) { log('失落币不足（普通雇佣兵 3 币/2人）。', 'bad'); break; }
      const n = upperRecruitCount(isl, act);
      S.gold -= 3; isl.mercStock -= n;
      const t = act === 'hire-sword' ? 'sword' : 'shield';
      p[t] += n;
      if (typeof sfx === 'function') sfx('recruit');
      pushFx(isl.x, isl.y, 'recruit-' + t, `+${n}`, 900);
      log(`雇佣兵：${n} 名${UNIT_NAME[t]}加入（-3 失落币，本岛剩 ${isl.mercStock} 人）。`, 'good');
      break;
    }
    case 'dig':
      if (!isl.treasure) { log('本岛没有宝藏。', 'bad'); break; }
      isl.treasure = false;
      pushFx(isl.x, isl.y, 'dig');
      const dg = resBonus(6);
      S.gold += dg;
      gainTreasure(SKY_POOL);
      log(`岛屿矿藏：失落币 +${dg}（现 ${S.gold}）。`, 'good');
      break;
    case 'claim-boon': {
      if (!isl.boon) { log('本岛没有天恩。', 'bad'); break; }
      const b = skyBoon(isl.boon);
      isl.boon = null;
      if (typeof sfx === 'function') sfx('boon');
      let got = null;   // 横幅上的"所得"文案（轰雷走画中画，不弹横幅）
      switch (b.key) {
        case 'thunder': {
          const foes = S.enemies.filter(e => !e.guard);
          if (!foes.length) { log('轰雷：中层此刻没有追兵，雷声空鸣。', 'day'); break; }
          const tgt = foes.reduce((a2, b2) => (a2.size >= b2.size ? a2 : b2));
          const dmg = Math.min(15, tgt.size);
          tgt.size -= dmg; S.deadTotal += dmg;
          const tx2 = tgt.x, ty2 = tgt.y;
          if (tgt.size <= 0) S.enemies = S.enemies.filter(e => e !== tgt);
          pushAnim({ kind: 'thunder-cam', wx: isl.x, wy: isl.y, dur: 1400, dmg, tx2, ty2 });
          if (typeof sfx === 'function') sfx('thunder', 0, 0.62);
          startAnims();
          log(`轰雷：落雷击穿云层，劈中层 (${tx2},${ty2}) 的最强追兵——${dmg} 人灰飞烟灭（计入下层兵源）。`, 'good');
          break;
        }
        case 'beacon':
          S.beaconDays = (S.beaconDays || 0) + 2;
          got = '回中层后 2 天内追兵全图可见';
          pushFx(isl.x, isl.y, 'energy');
          log('信标：烽火狼烟为你指引——回中层后 2 天内追兵全图可见。', 'good');
          break;
        case 'supply':
          S.gold += 4; S.wood += 8;
          got = '+4 失落币　+8 木材';
          pushFx(isl.x, isl.y, 'coin', '+4币');
          log('军资箱：失落币 +4、木材 +8。', 'good');
          break;
        case 'spirit':
          S.spiritBless = true;
          got = '下次入渊：初始怨魂 +10';
          pushFx(isl.x, isl.y, 'heal', '+10魂');
          log('英灵祭奠：向战死将士酹酒——下次入渊，初始怨魂 +10。', 'good');
          break;
        case 'light':
          S.lightBless = true;
          got = '下次入渊：初始怨气 -15';
          pushFx(isl.x, isl.y, 'heal', '-15怨');
          log('圣辉：天光涤荡心境——下次入渊，初始怨气 -15。', 'good');
          break;
      }
      if (got) {   // 获得横幅：告诉玩家拿到了什么（轰雷由画中画呈现）
        pushAnim({ kind: 'boon-get', dur: 1500, name: b.name, color: b.color, text: got });
        startAnims();
      }
      if (typeof tutorialEvent === 'function') tutorialEvent('boon');
      break;
    }
    case 'slay':
      if (isl.ferry !== 'alive') { log('本岛摆渡人已死。', 'bad'); break; }
      if (isl.assimilated) { log('这名摆渡人已经归顺，安全港不能灭口。', 'bad'); break; }
      U.slayDeparture = U.slayDeparture === isl.id ? null : isl.id;
      log(U.slayDeparture === isl.id
        ? '离岛灭口已就绪：选择目标岛引渡；抵达后出发岛摆渡人死亡，额外消耗 1 行动点。'
        : '已取消离岛灭口。', U.slayDeparture === isl.id ? 'day' : '');
      if (typeof tutorialEvent === 'function') tutorialEvent('slay');
      break;
    case 'hire': {
      // 临时雇用只处理断掉的航线。把复活和免费远航分开，避免一个按钮覆盖两种战略价值。
      if (isl.ferry === 'alive') { log('摆渡人健在，无需雇佣接替者。', 'bad'); break; }
      if (S.gold < SKY.HIRE_COST) { log(`失落币不足（雇佣需 ${SKY.HIRE_COST}）。`, 'bad'); break; }
      S.gold -= SKY.HIRE_COST;
      if (typeof sfx === 'function') sfx('trade');
      isl.ferry = 'alive'; isl.regrow = 0;
      pushAnim({ kind: 'hire', wx: isl.x, wy: isl.y, dur: 650 });
      startAnims();
      log(`雇佣接替者：支付 ${SKY.HIRE_COST} 失落币，本岛航线立即恢复！`, 'good');
      if (typeof tutorialEvent === 'function') tutorialEvent('hire');
      break;
    }
    case 'assimilate':
      if (isl.assimilated) { log('本岛已经建成安全港。', 'bad'); break; }
      if (U.islands.filter(i => i.assimilated).length >= SKY.ASSIMILATE_MAX) {
        log(`最多只能建设 ${SKY.ASSIMILATE_MAX} 座安全港——航线名额已满。`, 'bad'); break;
      }
      if (S.gold < 3) { log('失落币不足（建设安全港需 3）。', 'bad'); break; }
      if (!spend(2)) break;
      S.gold -= 3;
      if (U.slayDeparture === isl.id) U.slayDeparture = null;
      isl.assimilated = true;
      if (typeof sfx === 'function') sfx('boon');
      pushFx(isl.x, isl.y, 'energy');
      const ports = U.islands.filter(i => i.assimilated).length;
      log(`安全港建立：摆渡人归顺并免遭猎杀；安全港之间永久免费，敌军抵港会被拒载一夜。${ports >= SKY.ASSIMILATE_MAX ? '三港已立【不沉之誓】，巡天台内应条件达成。' : `安全港 ${ports}/${SKY.ASSIMILATE_MAX}。`}`, 'good');
      if (ports === 1) log('安全港引航：下潜时可指定已探索的裂缝或甬道。', 'good');
      if (ports === SKY.ASSIMILATE_MAX) {
        U.airSupport = true;
        log('三港集结：中层可用一次空中支援，阻击追兵或压制箭雨。', 'good');
      }
      if (typeof tutorialEvent === 'function') tutorialEvent('assimilate');
      break;
    case 'infiltrate': {
      if (isl.id !== U.watchtowerId || isl.watchDefeated) { log('这里不是可用的巡天台。', 'bad'); break; }
      const assimilated = U.islands.filter(i => i.assimilated).length;
      if (assimilated < 3) { log('需要先建成3座安全港，立下不沉之誓，才能取得巡天台内应。', 'bad'); break; }
      if (!spend(2)) break;
      if (!battle(SKY.WATCHTOWER_GUARD, '巡天台守卫（长枪）', 'shield', false, skyAlertPower(), false, 1, false, 0)) break;
      isl.watchDefeated = true;
      U.reconReady = true;
      log(`巡天台侦察：${baseSightReport()} 首次攻城时守军战力降低 10%。`, 'good');
      showTravelEvent('🜁', '巡天台密约', `选择一种对大营的内应：关闭箭楼，或永久打开一面侧门并一次削减最多 ${SKY.SIDE_GATE_GARRISON_LOSS} 驻军（不低于驻军下限）。侧门仍需承受箭雨并交战，不增加我军倍率。`, null, [
        { t: '箭楼内应', cb: () => { showSiegeVision('sky-arrow', () => { S.siegeArrowDisabled = true; log('云上内应传来密令：大营箭楼已被提前关闭。', 'good'); render(); }); } },
        { t: `指定侧门（永久破口·最多削军${SKY.SIDE_GATE_GARRISON_LOSS}）`, cb: () => {
          const dirs = Object.entries(DIRS).filter(([d, [dx, dy]]) => inMap(S.basePos.x + dx, S.basePos.y + dy));
          showTravelEvent('🚪', '选择侧门', `内应会立刻打开一面永久侧门，首次开门削减最多 ${SKY.SIDE_GATE_GARRISON_LOSS} 驻军（不低于驻军下限，已低于下限时不变）。仍需承受箭雨并与剩余守军交战，不增加我军倍率。`, null,
            dirs.map(([d, [dx, dy]]) => ({ t: ({n:'北门',e:'东门',s:'南门',w:'西门'})[d], cb: () => {
              showSiegeVision('side-gate', () => {
                const key = edgeKey(S.basePos.x, S.basePos.y, S.basePos.x + dx, S.basePos.y + dy);
                const loss = S.siegeSideGate ? 0
                  : Math.min(SKY.SIDE_GATE_GARRISON_LOSS, Math.max(0, S.garrison - garrisonFloor()));
                S.garrison -= loss;
                S.siegeSideGate = { key, dir: d };
                delete S.goldWalls[key];
                setEdge(S.basePos.x, S.basePos.y, S.basePos.x + dx, S.basePos.y + dy, true);
                S.brokenEdges.add(key);
                log(`云上内应：${({n:'北门',e:'东门',s:'南门',w:'西门'})[d]}已永久打开；驻军减少 ${loss} 人（现 ${S.garrison}），金墙不再阻路，仍需承受箭雨并与剩余守军交战，不增加我军倍率。`, 'good'); render();
              });
            }})));
        } },
      ]);
      break;
    }
    case 'port-transport':
      portTransport(isl);
      break;
    case 'use-crack':
      if (DEBUG_LAYERS || isl.crack) skyReturn(isl);
      break;
    case 'use-tunnel':
      if (!DEBUG_LAYERS && !isl.tunnel) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      U.slayDeparture = null;
      enterAbyss();
      break;
    // 摆渡人协令·推岛：花每日建设点改造航路，不挤占 3 点机动；代价是暴露行踪。
    case 'isle-push':
      if (U.pushMode || U.pushSel !== null) {
        U.pushMode = false; U.pushSel = null; U.pushDir = null;
        log('已取消协令推岛。');
        buildActionPanel(); render();
        break;
      }
      if (isl.ferry !== 'alive') { log('本岛摆渡人已死，无法协令推岛。', 'bad'); break; }
      if ((S.buildPts || 0) < 1) { log('建设点不足（协令推岛每日最多一次）。', 'bad'); noApFx(); break; }
      U.pushMode = true; U.pushSel = null; U.pushDir = null;
      U.hoverIsl = null;
      if (typeof mapTip === 'function') mapTip(null);
      log('协令推岛：选择 6 格内一座浮岛。消耗 1 建设点、警戒 +1；若岛上有追兵，其本夜无法引渡。', 'day');
      render();
      break;
    case 'pi-x':
      U.pushSel = null; U.pushMode = false; U.pushDir = null;
      log('取消推岛。');
      buildActionPanel(); render();
      break;
    case 'pi-n': case 'pi-ne': case 'pi-e': case 'pi-se':
    case 'pi-s': case 'pi-sw': case 'pi-w': case 'pi-nw': {
      if (U.pushSel === null) break;
      const [dx, dy] = PUSH_DIRS[act];
      const target = skyIsl(U.pushSel);
      if (!target || target.id === U.playerIsl || target.type === 'watchtower'
          || target.ferry !== 'alive' || (target.bracedUntil || 0) >= S.day) {
        U.pushSel = null; U.pushDir = null;
        log('目标岛正在锚定、稳固，或属于不可推动的巡天台。', 'bad');
        buildActionPanel(); render();
        break;
      }
      const tx0 = target.x, ty0 = target.y;
      if (!spendBuild(1)) break;
      const moved = slideIsland(target, dx, dy, SKY.PUSH_DIST);
      if (!moved) {
        S.buildPts++; U.pushSel = null; U.pushDir = null;
        log('四周拥挤，浮岛推不动；建设点未消耗。', 'bad');
        buildActionPanel(); render();
        break;
      }
      U.pushSel = null; U.pushDir = null;
      target.unstableDay = S.day;       // 岛上追兵本夜无法引渡
      if (typeof sfx === 'function') sfx('build');
      target.bracedUntil = S.day + 1;   // 同一岛次日稳固，避免无限锁死
      raiseSkyAlert(1, '摆渡协令暴露航迹');
      // 协令动画：本岛摆渡人发令 → 光球传信 → 目标岛接收后滑出
      pushAnim({ kind: 'isle-push', isl: target.id, px: isl.x, py: isl.y,
                 fx: tx0, fy: ty0, tx: target.x, ty: target.y, dur: 1300 });
      startAnims();
      const dn = { 'pi-n': '北', 'pi-ne': '东北', 'pi-e': '东', 'pi-se': '东南',
                   'pi-s': '南', 'pi-sw': '西南', 'pi-w': '西', 'pi-nw': '西北' }[act];
      const pinned = skyEnemiesAt(target.id).length;
      log(`摆渡人协令：浮岛 #${target.id} 向${dn}推移 ${moved.toFixed(1)} 格。${pinned ? `岛上 ${pinned} 支追兵立足未稳，本夜无法引渡。` : '航路距离已永久改变。'}`, 'good');
      if (typeof tutorialEvent === 'function') tutorialEvent('push');
      buildActionPanel(); render();
      break;
    }
  }
}

function upperEndDay() {
  const U = S.upper;
  // 当天若在中层经过整备据点后直接上天，仍在本次日结收取维护费，换层不能逃费。
  chargeSafeVisits(null);
  S.safeShelterTonight = false;
  raiseSkyAlert(1, '上层逗留');
  // 摆渡人重新培养；安全港只提供航线与保护，不再产出失落币。
  for (const isl of U.islands) {
    if (isl.ferry === 'dead' && --isl.regrow <= 0) {
      isl.ferry = 'alive';
      log(`浮岛 #${isl.id} 的摆渡人培养完成。`);
    }
  }
  // 敌军行动
  const posBefore = {};
  for (const e of U.enemies) posBefore[e.id] = e.isl;
  // 裂缝吸引：追兵改向裂缝浮岛
  let targetIsl = skyIsl(U.playerIsl);
  if (U.lureTurns > 0) {
    U.lureTurns--;
    const crackIsl = U.islands.find(i => i.crack > 0);
    if (crackIsl) targetIsl = crackIsl;
    log(`【裂缝吸引】追兵被引向裂缝浮岛（剩 ${U.lureTurns} 天）。`);
  }
  let refused = 0;
  for (const e of U.enemies) {
      const from = skyIsl(e.isl);
      if (e.isl === U.playerIsl && U.lureTurns <= 0) continue;
      if (from.ferry !== 'alive') continue; // 摆渡人被杀，困住
      // 每次抵达安全港只被拒载一夜；次夜可强行征舟，不会永久困在港中。
      if (from.assimilated && e.safeHeldIsl !== from.id) { e.safeHeldIsl = from.id; refused++; continue; }
      if (from.unstableDay === S.day) continue; // 被协令推动的岛摇晃一夜，追兵无法启程
      // 敌军顺带扼杀通往特异兵种岛的未收服摆渡人；安全港免疫。
      if (gameRandom() < 0.25) {
        const special = U.islands.find(i => i.type !== 'normal' && i.ferry === 'alive' && !i.assimilated
          && skyDist(from, i) <= skyEnemyRange());
        if (special) {
          special.ferry = 'dead'; special.regrow = SKY.REGROW_DAYS;
          log(`敌军 #${e.id} 杀死了浮岛 #${special.id}（特异兵种岛）的摆渡人！`, 'bad');
        }
      }
      // 向目标引渡（距离随本次停留的警戒递增；浮岛被反冲/协令推远可真实甩尾）
      const range = skyEnemyRange();
      let best = null, bd = skyDist(from, targetIsl);
      for (const isl of U.islands) {
        if (isl.id === e.isl || isl.ferry !== 'alive') continue;
        if (skyDist(from, isl) > range) continue;
        const d = skyDist(isl, targetIsl);
        if (d < bd) { bd = d; best = isl; }
      }
      if (best) { e.isl = best.id; delete e.safeHeldIsl; }
  }
  if (refused > 0) log(`安全港摆渡人拒载：${refused} 支敌军在归顺港口滞留一夜。`, 'good');
  // 敌军引渡动画
  for (const e of U.enemies) {
    const b = posBefore[e.id];
    if (b !== undefined && b !== e.isl) {
      const fi = skyIsl(b), ti = skyIsl(e.isl);
      pushAnim({ kind: 'walk-enemy', id: e.id, fx: fi.x, fy: fi.y, x: ti.x, y: ti.y, dur: 500 });
    }
  }
  startAnims();
  // 遭遇战按顺序结算；每场胜利后投弹手轰炸尚未交战的追兵。
  if (!skyResolveBattles(true)) return;
  // 清场巡逻：敌军被歼后，每日在视野外补一支小股巡逻队（补至 PATROL_CAP）——上层不会清场后零风险空转
  if (U.enemies.length < SKY.PATROL_CAP) {
    const from0 = skyIsl(U.playerIsl);
    const vision0 = SKY.COST_DIST[2] * (U.ferryBoost ? 1.5 : 1);
    const far = U.islands.filter(i => i.id !== U.playerIsl && skyDist(from0, i) > vision0 * 1.3);
    if (far.length) {
      const sp = far[Math.floor(gameRandom() * far.length)];
      const size = Math.max(4, Math.round((CONFIG.INIT_SWORD + CONFIG.INIT_SHIELD) * SKY.PATROL_RATE));
      U.enemies.push({ id: ++U.enemySeq, isl: sp.id, size, base: size,
        type: takeBag(U, 'patrolTypeBag', ENEMY_TYPES, gameRandom), role: 'patrol' });
      log(`一支敌军巡逻队出现在浮岛 #${sp.id} 附近——天空之城并非无人盯防。`, 'bad');
    }
  }
  // 天空与地面共用世界日历；日期、日技、补给和撤退里程碑只刷新一次。
  advanceMidWorldNight({ x: S.player.x, y: S.player.y });
  log(`—— 第 ${S.day} 天（天空之城）——`, 'day');
  if (typeof storyStep === 'function') storyStep('upper', 'day');
}

/* ---------------- 上层 2.5D 渲染 ---------------- */
function skyCamera() {
  const U = S.upper;
  const from = skyIsl(U.playerIsl);
  // 飞渡动画期间追踪木筏的视觉位置（与木筏同一缓动），相机与部队同节拍
  let wx = from.x, wy = from.y;
  const fa = anims.find(a => a.kind === 'ferry');
  if (fa) {
    const t = Math.min(1, Math.max(0, (nowMs() - fa.start) / fa.dur));
    const e = t * (2 - t);
    wx = fa.fx + (fa.tx - fa.fx) * e;
    wy = fa.fy + (fa.ty - fa.fy) * e;
  }
  const landmark = typeof activeLandmarkFocus === 'function' ? activeLandmarkFocus('upper') : null;
  if (landmark) { wx = landmark.wx; wy = landmark.wy; }
  const tT = Math.min(mapView.w / 6.8, mapView.h / 4.2) * (landmark ? 1.08 : 1);
  const centerY = mapView.y + mapView.h * 0.47 + tT * 0.12;
  camSet(mapView.x + mapView.w * 0.5 - (wx + wy * PROJ_DX) * tT,
         centerY - wy * PROJ_DY * tT, tT);
}

/* 不规则岛形轮廓（按岛 id 固定种子，14 边形扰动） */
function islandOutline(isl, cx, cy, rx, ry, yOff) {
  let s = isl.id * 137 + 11;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const pts = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const w = 0.82 + rnd() * 0.36;
    pts.push([cx + Math.cos(a) * rx * w, cy + yOff + Math.sin(a) * ry * w]);
  }
  return pts;
}

/* 巡天台专用十二芒基座：对称、硬朗，和普通浮岛的随机岩块轮廓形成明确区别。 */
function watchtowerOutline(cx, cy, rx, ry, yOff) {
  const pts = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const k = i % 2 ? 0.82 : 1.05;
    pts.push([cx + Math.cos(a) * rx * k, cy + (yOff || 0) + Math.sin(a) * ry * k]);
  }
  return pts;
}

function pointInSkyOutline(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    const cross = (yi > py) !== (yj > py)
      && px < (xj - xi) * (py - yi) / ((yj - yi) || 0.0001) + xi;
    if (cross) inside = !inside;
  }
  return inside;
}

/* 上层命中只认实际岛体（顶面或岩层），不把下方投影当成可悬停/可点击区域。 */
function skyIslandAtScreen(mx, my) {
  if (!S.upper) return null;
  const sorted = S.upper.islands.slice().sort((a, b) => b.y - a.y);
  for (const isl of sorted) {
    const isWatchtower = isl.type === 'watchtower';
    const sizeK = isWatchtower ? 1.28 : 0.88 + ((isl.id * 37 % 23) / 23) * 0.3;
    const [sxo, syo] = isleDrawOffset(isl);
    const [cx, cy] = proj(isl.x + sxo, isl.y + syo);
    const rx = T * 0.55 * sizeK, ry = T * 0.24 * sizeK, slab = T * 0.15 * sizeK;
    const top = isWatchtower ? watchtowerOutline(cx, cy, rx, ry, 0)
      : islandOutline(isl, cx, cy, rx, ry, 0);
    const bottom = isWatchtower ? watchtowerOutline(cx, cy, rx, ry, slab)
      : islandOutline(isl, cx, cy, rx, ry, slab);
    if (pointInSkyOutline(mx, my, top) || pointInSkyOutline(mx, my, bottom)) return isl;
  }
  return null;
}

/* 巡天台主体：云石高台、观星环与直冲云霄的信标光柱。 */
function drawWatchtowerLandmark(cx, cy, sc, ready, done) {
  const pulse = 0.72 + 0.28 * Math.sin(nowMs() / 360);
  const accent = done ? '#77c995' : ready ? '#57b9e8' : '#d5a848';
  ctx.save();
  ctx.translate(cx, cy + 3); ctx.scale(sc, sc);
  // 信标光柱放在建筑之后；条件达成时明显增强。
  const beam = ctx.createLinearGradient(0, -68, 0, -12);
  beam.addColorStop(0, 'rgba(120,210,255,0)');
  beam.addColorStop(1, ready || done ? `rgba(100,205,245,${0.24 * pulse})` : `rgba(225,185,90,${0.12 * pulse})`);
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.moveTo(-6, -16); ctx.lineTo(-14, -72); ctx.lineTo(14, -72); ctx.lineTo(6, -16); ctx.closePath(); ctx.fill();
  // 三层云石台座。
  ctx.fillStyle = '#60798c'; ctx.fillRect(-22, -3, 44, 6);
  ctx.fillStyle = '#d9e6e8'; ctx.fillRect(-18, -8, 36, 6);
  ctx.fillStyle = '#f2f4e9'; ctx.fillRect(-14, -13, 28, 6);
  // 向上收束的塔身。
  const body = ctx.createLinearGradient(-10, 0, 12, 0);
  body.addColorStop(0, '#7895a9'); body.addColorStop(0.5, '#e8f0ef'); body.addColorStop(1, '#6c879b');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.moveTo(-10, -13); ctx.lineTo(-6, -47); ctx.lineTo(6, -47); ctx.lineTo(10, -13); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#48687f'; ctx.lineWidth = 1.4; ctx.stroke();
  // 观星环和指针。
  ctx.strokeStyle = accent; ctx.shadowColor = accent; ctx.shadowBlur = ready || done ? 10 * pulse : 5;
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.ellipse(0, -47, 13, 5.5, -0.25, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, -47, 5.5, 13, 0.38, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -59); ctx.lineTo(0, -68); ctx.stroke();
  ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(0, -47, 3.2 + pulse, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.restore();
}

/* 摆渡人：斗笠 + 棕袍 + 竹篙 + 小木筏 */
function drawFerryman(fx, fy, sc) {
  ctx.save(); ctx.translate(fx, fy); ctx.scale(sc, sc);
  ctx.fillStyle = 'rgba(60,40,15,.2)';
  ctx.beginPath(); ctx.ellipse(0, 2.5, 9, 2.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a6a42';
  ctx.beginPath(); ctx.ellipse(0, 0.5, 9, 2.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a68458';
  ctx.beginPath(); ctx.ellipse(0, -0.2, 7.5, 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a5a35';
  ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.lineTo(-2, -10); ctx.lineTo(2, -10); ctx.lineTo(3.5, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8b080';
  ctx.beginPath(); ctx.arc(0, -9.4, 2.2, 0, Math.PI); ctx.fill();
  ctx.fillStyle = '#d9b96a';
  ctx.beginPath(); ctx.moveTo(-5.5, -9.5); ctx.lineTo(0, -15); ctx.lineTo(5.5, -9.5); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(-5.5, -9.5); ctx.lineTo(5.5, -9.5); ctx.stroke();
  ctx.strokeStyle = '#5a4526'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(4.5, 0.5); ctx.lineTo(7, -17); ctx.stroke();
  ctx.restore();
}

/* 天恩岛图标：按功能区分（替代统一菱形标记），配色沿用各天恩的 color；
 * 底部统一彩色光晕托底，图标旁附天恩名（9px，与岛上其余标记同字号） */
function drawBoonIcon(x, y, sc, key) {
  const b = skyBoon(key);
  if (!b) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
  // 彩色光晕托底（天恩的专属色，远处一眼可辨）
  const glow = ctx.createRadialGradient(0, -2, 1, 0, -2, 10);
  glow.addColorStop(0, b.color + '77'); glow.addColorStop(1, b.color + '00');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.ellipse(0, -1, 10, 7.5, 0, 0, Math.PI * 2); ctx.fill();
  // 地面落影（与其余设施图标一致）
  ctx.fillStyle = 'rgba(60,40,15,.25)';
  ctx.beginPath(); ctx.ellipse(0, 1.4, 7, 2.2, 0, 0, Math.PI * 2); ctx.fill();
  if (key === 'thunder') {
    // 轰雷：金紫闪电（黄色闪电 + 深描边）
    ctx.fillStyle = '#f7d94a';
    ctx.strokeStyle = 'rgba(120,90,10,.75)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(1.6, -9); ctx.lineTo(-3.4, 0.4); ctx.lineTo(0.2, 0.4); ctx.lineTo(-1.6, 8.4);
    ctx.lineTo(3.6, -1.2); ctx.lineTo(-0.2, -1.2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (key === 'beacon') {
    // 信标：高塔 + 灯室 + 扩散信号弧（追兵全图可见 = 侦测）
    ctx.fillStyle = '#5a7f9a';
    ctx.fillRect(-1.4, -7.5, 2.8, 9);
    ctx.fillRect(-2.8, -9.2, 5.6, 2.2);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(-1.9, -8.3, 3.8, 1.7);
    ctx.strokeStyle = 'rgba(90,150,210,.85)'; ctx.lineWidth = 1.2;
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath(); ctx.arc(0, -7, 4.6 + i * 3.2, -Math.PI * 0.92, -Math.PI * 0.08); ctx.stroke();
    }
  } else if (key === 'supply') {
    // 军资箱：木板条箱 + 顶盖金币（+币 +木材）
    ctx.fillStyle = '#8a6a3a';
    ctx.fillRect(-6, -2.6, 12, 8);
    ctx.fillStyle = '#a6844f';
    ctx.fillRect(-6, -2.6, 12, 2);
    ctx.fillStyle = '#6e4f26';
    ctx.fillRect(-1.2, -2.6, 2.4, 8);
    ctx.fillStyle = '#d9a441';
    ctx.strokeStyle = '#a8762a'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(0, -5.2, 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8a6a2f';
    ctx.fillRect(-0.7, -6.3, 1.4, 2.2);
  } else if (key === 'spirit') {
    // 英灵祭奠：青白魂火（入渊怨魂 +10）
    ctx.fillStyle = 'rgba(160,215,250,.9)';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.quadraticCurveTo(5.5, -6, 5.5, -2);
    ctx.lineTo(5.5, 4);
    ctx.quadraticCurveTo(4.2, 2.2, 2.9, 4);
    ctx.quadraticCurveTo(1.6, 2.2, 0, 4);
    ctx.quadraticCurveTo(-1.6, 2.2, -2.9, 4);
    ctx.quadraticCurveTo(-4.2, 2.2, -5.5, 4);
    ctx.lineTo(-5.5, -2);
    ctx.quadraticCurveTo(-5.5, -6, 0, -8);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a5a7a';
    ctx.beginPath(); ctx.arc(-1.8, -2.6, 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1.8, -2.6, 0.9, 0, Math.PI * 2); ctx.fill();
  } else if (key === 'light') {
    // 圣辉：四射光芒星（净化怨气）
    ctx.fillStyle = '#f7efc0';
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const r1 = i % 2 === 0 ? 8.6 : 4.4;
      const px = Math.cos(a) * r1, py = Math.sin(a) * r1 * 0.9;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fffbe8';
    ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawSkyMap() {
  const U = S.upper;
  skyCamera();

  const from = skyIsl(U.playerIsl);
  // 视野内敌军的可达岛集合与连线（红圈 + 红色虚线：标明哪支追兵明日能到哪座岛）
  const threat = new Set();
  const threatLines = [];
  {
    const eRange = skyEnemyRange();
    const vision = SKY.COST_DIST[2] * (U.ferryBoost ? 1.5 : 1);
    for (const e of U.enemies) {
      const ei = skyIsl(e.isl);
      if (skyDist(from, ei) > vision) continue;      // 视野外不警示
      if (ei.ferry !== 'alive') continue;            // 岛已锚定，跳不走
      for (const j of U.islands) {
        if (j.id === e.isl || j.ferry !== 'alive') continue;
        if (skyDist(ei, j) <= eRange) { threat.add(j.id); threatLines.push([ei, j]); }
      }
    }
  }
  // 红色虚线连线（画在岛体之下，端点被岛遮住）
  ctx.strokeStyle = 'rgba(200,60,50,.4)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  for (const [ei, j] of threatLines) {
    const [eox, eoy] = isleDrawOffset(ei);
    const [jox, joy] = isleDrawOffset(j);
    const [x1, y1] = proj(ei.x + eox, ei.y + eoy);
    const [x2, y2] = proj(j.x + jox, j.y + joy);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  ctx.setLineDash([]);
  const sorted = U.islands.slice().sort((a, b) => a.y - b.y);
  for (const isl of sorted) {
    const isWatchtower = isl.type === 'watchtower';
    const sizeK = isWatchtower ? 1.28 : 0.88 + ((isl.id * 37 % 23) / 23) * 0.3;
    const [sxo, syo] = isleDrawOffset(isl);
    const [cx, cy] = proj(isl.x + sxo, isl.y + syo);
    const rx = T * 0.55 * sizeK, ry = T * 0.24 * sizeK;
    const slab = T * 0.15 * sizeK;
    // 浮岛投影
    ctx.fillStyle = 'rgba(90,120,150,.18)';
    ctx.beginPath(); ctx.ellipse(cx, cy + T * 0.5, rx * 0.85, ry * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    // 不规则岛体：侧面岩层 + 底面 + 顶面草皮
    const topPts = isWatchtower ? watchtowerOutline(cx, cy, rx, ry, 0) : islandOutline(isl, cx, cy, rx, ry, 0);
    const botPts = isWatchtower ? watchtowerOutline(cx, cy, rx, ry, slab) : islandOutline(isl, cx, cy, rx, ry, slab);
    const frontN = isWatchtower ? 7 : 8;
    poly(topPts.slice(0, frontN).concat(botPts.slice(0, frontN).reverse()),
      isWatchtower ? '#536d82' : isl.type !== 'normal' ? '#a8873f' : '#8a7a5f');
    poly(botPts, isWatchtower ? '#40586b' : isl.type !== 'normal' ? '#8a6c2f' : '#6e6048');
    const g2 = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
    if (isWatchtower) { g2.addColorStop(0, '#edf7f7'); g2.addColorStop(0.55, '#a9cbd8'); g2.addColorStop(1, '#6d93aa'); }
    else if (isl.type !== 'normal') { g2.addColorStop(0, '#e8cc7a'); g2.addColorStop(1, '#c9a227'); }
    else { g2.addColorStop(0, '#a9c48a'); g2.addColorStop(1, '#7a9a5c'); }
    poly(topPts, g2, isWatchtower ? 'rgba(55,105,135,.85)' : 'rgba(90,70,30,.4)');
    // 小树点缀（普通岛 0~2 棵，种子固定）
    if (isl.type === 'normal') {
      let s2 = isl.id * 91 + 5;
      const rnd2 = () => (s2 = (s2 * 9301 + 49297) % 233280) / 233280;
      const nT = (isl.id * 7) % 3;
      for (let i = 0; i < nT; i++) {
        const tx = cx + (rnd2() - 0.5) * rx * 0.9, ty = cy + (rnd2() - 0.35) * ry * 0.6;
        ctx.fillStyle = '#6a4a2f';
        ctx.fillRect(tx - 1, ty - 3, 2, 4);
        ctx.fillStyle = '#4a7a3f';
        ctx.beginPath(); ctx.moveTo(tx - 4.5, ty - 2); ctx.lineTo(tx, ty - 9); ctx.lineTo(tx + 4.5, ty - 2); ctx.closePath(); ctx.fill();
      }
    }

    // 可达/当前高亮
    const d = skyDist(from, isl);
    const cost = ferryCost(d, from, isl);
    // 沿岛缘贴边描线（与顶面同一轮廓、线骑在边缘上，内外各占一半）
    const edgeStroke = (color, lw, dash) => {
      // 巡天台使用对称的十二芒基座；描边也必须复用同一轮廓，不能套普通岛的随机外形。
      const ep = isWatchtower ? watchtowerOutline(cx, cy, rx, ry, 0) : islandOutline(isl, cx, cy, rx, ry, 0);
      ctx.strokeStyle = color; ctx.lineWidth = lw;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      ep.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      ctx.closePath(); ctx.stroke();
      if (dash) ctx.setLineDash([]);
    };
    if (isl.id === U.playerIsl) {
      // 金圈 = 当前所在岛（紧贴岛缘）
      edgeStroke('#d9a441', 3);
    } else if (!S.over && from.ferry === 'alive' && cost !== null && cost + (U.slayDeparture === from.id ? 1 : 0) <= S.ap) {
      // 蓝圈 = 当前行动点可引渡到达的浮岛
      edgeStroke('rgba(90,140,200,.75)', 3);
    }
    // 追兵可达警示（红圈，紧贴岛缘）
    if (threat.has(isl.id)) edgeStroke('rgba(200,60,50,.85)', 3.5);
    // 推岛模式：用高对比双环、柔光与短标明确框出所有合法目标。
    if (U.pushMode && pushTargetEligible(isl)) {
      ctx.save();
      ctx.shadowColor = 'rgba(77,232,232,.95)'; ctx.shadowBlur = 16;
      edgeStroke('rgba(64,205,211,.55)', 8);
      ctx.shadowBlur = 4;
      edgeStroke('#b8ffff', 2.6, [7, 4]);
      ctx.shadowBlur = 0;
      const tag = `可推 · ${d.toFixed(1)}格`;
      ctx.font = `bold ${Math.max(10, T * .13)}px sans-serif`;
      const tw = ctx.measureText(tag).width + 12, th = 19;
      ctx.fillStyle = 'rgba(12,66,76,.9)';
      ctx.fillRect(cx - tw / 2, cy - ry - 25, tw, th);
      ctx.strokeStyle = '#83e8ec'; ctx.lineWidth = 1.3;
      ctx.strokeRect(cx - tw / 2, cy - ry - 25, tw, th);
      ctx.fillStyle = '#d9ffff'; ctx.textAlign = 'center';
      ctx.fillText(tag, cx, cy - ry - 11);
      ctx.restore();
    }
    if (U.pushMode && isl.id === U.playerIsl) {
      ctx.save(); ctx.font = `bold ${Math.max(10, T * .13)}px sans-serif`; ctx.textAlign = 'center';
      ctx.fillStyle = '#f6d978'; ctx.fillText('协令发出', cx, cy - ry - 11); ctx.restore();
    }
    if (U.pushSel === isl.id) {
      edgeStroke('#2a9aa8', 3.5);
      // 直接把八个落点画在地图上：鼠标点落点，键盘选方向后按 Enter。
      for (const [act, [dx, dy]] of Object.entries(PUSH_DIRS)) {
        const [gx, gy] = proj(isl.x + dx * SKY.PUSH_DIST, isl.y + dy * SKY.PUSH_DIST);
        const chosen = U.pushDir === act;
        ctx.save();
        ctx.fillStyle = chosen ? 'rgba(245,205,92,.28)' : 'rgba(42,154,168,.16)';
        ctx.strokeStyle = chosen ? '#f0c95a' : 'rgba(66,190,201,.88)';
        ctx.lineWidth = chosen ? 3 : 2;
        ctx.setLineDash(chosen ? [] : [5, 4]);
        ctx.beginPath(); ctx.ellipse(gx, gy, Math.max(14, T * .23), Math.max(8, T * .11), 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = `bold ${Math.max(12, T * .17)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.fillStyle = chosen ? '#f6d978' : '#71cad1';
        ctx.fillText({ 'pi-n':'↑','pi-ne':'↗','pi-e':'→','pi-se':'↘','pi-s':'↓','pi-sw':'↙','pi-w':'←','pi-nw':'↖' }[act], gx, gy + 5);
        ctx.restore();
      }
    }
    if (U.keyTarget === isl.id) edgeStroke('#f0c95a', 3, [7, 4]);
    if (U.hoverIsl === isl.id) {
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (isWatchtower) edgeStroke(U.islands.filter(i => i.assimilated).length >= 3
      ? 'rgba(80,190,225,.95)' : 'rgba(215,168,65,.9)', 2.5, [7, 4]);
    // 天照之眼：永久标记金色特异岛与传送阵岛
    if (U.revealed && (isl.type !== 'normal' || isl.crack > 0)) {
      ctx.strokeStyle = 'rgba(138,79,176,.85)'; ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 7, ry + 6, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }

    // 标记（实体模型，替代 emoji）
    ctx.textAlign = 'center';
    let my = cy - ry * 0.45;
    if (isWatchtower) {
      const ports = U.islands.filter(i => i.assimilated).length;
      drawWatchtowerLandmark(cx, cy - ry * 0.02, Math.max(0.72, T / 82), ports >= 3, !!isl.watchDefeated);
      // 三枚港灯直接表达内应进度；完成后改为绿色对勾，名称与规则留给悬浮卡。
      const pipY = cy - ry - 35 * Math.max(0.72, T / 82);
      ctx.save(); ctx.shadowColor = isl.watchDefeated ? '#72c994' : '#70cae8'; ctx.shadowBlur = 5;
      if (isl.watchDefeated) {
        ctx.strokeStyle = '#4b9b6b'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(cx - 7, pipY); ctx.lineTo(cx - 1, pipY + 6); ctx.lineTo(cx + 9, pipY - 7); ctx.stroke();
      } else {
        for (let pi = 0; pi < 3; pi++) {
          ctx.fillStyle = pi < ports ? '#62bad8' : 'rgba(118,89,29,.22)';
          ctx.strokeStyle = pi < ports ? '#e7fbff' : 'rgba(118,89,29,.7)'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(cx + (pi - 1) * 12, pipY, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
      ctx.restore();
      my += 18;
    } else if (isl.type !== 'normal') {
      // 金岛用兵种模型与专属色环区分，不再把兵种名称贴在实体旁。
      ctx.save();
      ctx.fillStyle = isl.type === 'dragoon' ? 'rgba(70,143,190,.18)' : 'rgba(190,91,53,.18)';
      ctx.strokeStyle = isl.type === 'dragoon' ? '#4b91bd' : '#bd6242'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, my + 6, Math.max(9, T * 0.12), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
      drawSoldier(cx, my + 9, T / 86, isl.type);
      my += 14;
    }
    if (isl.boon) {
      // 天恩岛只画功能图标；具体名称和效果在悬浮卡与领取按钮中出现。
      drawBoonIcon(cx, my + 4, T / 62, isl.boon);
      my += 15;
    }
    if (isl.treasure) { drawIcon(cx, my + 4, T / 62, 'chest'); my += 19; }
    if (isl.crack) {
      drawIcon(cx, my + 4, T / 62, 'crack');
      ctx.font = 'bold 10px sans-serif'; ctx.fillStyle = '#8a4fb0';
      ctx.fillText(`${isl.crack}`, cx + T * 0.1, my + 7);
      my += 19;
    }
    if (isl.tunnel) { drawIcon(cx, my + 4, T / 62, 'tunnel'); my += 19; }
    ctx.font = '9px sans-serif'; ctx.fillStyle = 'rgba(70,60,30,.6)';
    ctx.fillText(`#${isl.id}`, cx, cy + ry * 0.75);

    // 摆渡人
    if (isl.ferry === 'alive') {
      drawFerryman(cx - rx * 0.58, cy + ry * 0.15, Math.max(0.9, T / 110));
    } else {
      // 断桨 + 环形恢复刻度；剩余天数留给悬浮卡，不在岛面写完整句子。
      const fx = cx - rx * 0.58, fy = cy + ry * 0.15, rr = Math.max(8, T * 0.09);
      ctx.save(); ctx.strokeStyle = 'rgba(125,64,48,.36)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(fx, fy, rr, 0, Math.PI * 2); ctx.stroke();
      const progress = 1 - Math.min(1, Math.max(0, isl.regrow) / Math.max(3, SKY.REGROW_DAYS));
      ctx.strokeStyle = '#a96852'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(fx, fy, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fx - 5, fy - 5); ctx.lineTo(fx + 5, fy + 5);
      ctx.moveTo(fx + 5, fy - 5); ctx.lineTo(fx - 5, fy + 5); ctx.stroke();
      ctx.restore();
    }
    if (isl.assimilated) {
      // 绿色锚徽 + 双环航标：与普通摆渡岛区分，名称和收益由悬浮说明承载。
      const ax = cx + rx * 0.52, ay = cy - ry * 0.02, ar = Math.max(7, T * 0.075);
      ctx.save(); ctx.strokeStyle = '#3d8b4f'; ctx.fillStyle = 'rgba(83,154,96,.14)'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(ax, ay, ar + 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(ax, ay - ar * 0.38, ar * 0.25, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ax, ay - ar * 0.12); ctx.lineTo(ax, ay + ar * 0.58);
      ctx.moveTo(ax - ar * 0.65, ay + ar * 0.18); ctx.quadraticCurveTo(ax, ay + ar, ax + ar * 0.65, ay + ar * 0.18); ctx.stroke();
      ctx.restore();
    }

    // 士兵（含移动动画偏移；引渡途中军队在筏上，遭遇战期间交给战斗演出）
    const ferryA = anims.find(a => a.kind === 'ferry');
    const clashNow = anims.some(a => a.kind === 'clash' && a.layer === 'upper'
      && nowMs() >= a.start - 30 && nowMs() < a.start + a.dur + 80
      && Math.abs(a.wx - isl.x) < 0.6 && Math.abs(a.wy - isl.y) < 0.6);
    const groups = [];
    if (isl.id === U.playerIsl && armyTotal() > 0 && !ferryA && !clashNow) {
      const total = armyTotal(), MAX = 12, kinds = [];
      for (const t of UNIT_TYPES) {
        const n = total <= MAX ? S.player[t] : Math.round(MAX * S.player[t] / total);
        for (let i = 0; i < n; i++) kinds.push(t);
      }
      groups.push({ kinds, count: total, enemy: false, player: true });
    }
    // 视野：只显示引渡距离内的敌军（文档：可见以玩家为中心 50% 地图）
    for (const e of (clashNow ? [] : skyEnemiesAt(isl.id))) {
      if (skyDist(from, isl) > SKY.COST_DIST[2] * (U.ferryBoost ? 1.5 : 1)) continue;
      groups.push({ kinds: new Array(Math.min(10, Math.max(1, Math.ceil(e.size / 3)))).fill('enemy-' + e.type),
                    count: e.size, enemy: true, id: e.id, type: e.type });
    }
    let gi = 0;
    for (const grp of groups) {
      let ox = 0, oy = 0;
      const wa = grp.player
        ? anims.find(a => a.kind === 'walk-player')
        : anims.find(a => a.kind === 'walk-enemy' && a.id === grp.id);
      if (wa) [ox, oy] = walkOffset(wa);
      const [bcx, bcy] = proj(isl.x + ox + sxo, isl.y + oy + syo);
      // 编队按岛宽自适应：5 列居中于岛心，列距 0.19rx（含兵宽总宽约 0.9rx），
      // 行高压缩、整体上移——任何岛型都不出岛沿
      const spread = Math.min(T * 0.14, rx * 0.19);
      const x0 = bcx - 2 * spread;
      const sy = bcy - ry * 0.02;
      for (let i = 0; i < grp.kinds.length; i++) {
        const k = gi++;
        const col = k % 5, row = Math.floor(k / 5);
        drawSoldier(x0 + col * spread, sy + row * T * 0.11, T / 100, grp.kinds[i]);
      }
      const last = gi - 1;
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
      ctx.fillStyle = grp.enemy ? '#a03024' : '#2c4f84';
      const unitLabel = grp.enemy
        ? `${ENEMY_MARK[grp.type] || '敌'}·战${previewBattle(grp.count, grp.type, { layer: 'upper', siegeK: skyAlertPower() }).enemyPower}`
        : String(grp.count);
      ctx.fillText(unitLabel,
        x0 + (last % 5) * spread + T * 0.11,
        sy + Math.floor(last / 5) * T * 0.11);
    }
    // 主帅立于阵前中央：最后绘制，保证同岛有敌军时也不被盖住
    if (isl.id === U.playerIsl && armyTotal() > 0 && !ferryA && !clashNow && S.commander && typeof drawCommander === 'function') {
      let ox = 0, oy = 0;
      const wa = anims.find(a => a.kind === 'walk-player');
      if (wa) [ox, oy] = walkOffset(wa);
      const [bcx, bcy] = proj(isl.x + ox + sxo, isl.y + oy + syo);
      drawCommander(bcx, bcy + ry * 0.2 + T * 0.14, T / 95 * 1.1, S.commander);
    }
    // 引渡三段式：登筏收拢（旧岛）/ 下筏散开（新岛）
    if (ferryA && armyTotal() > 0) {
      const ft = (nowMs() - ferryA.start) / ferryA.dur;
      if (ft >= 0 && ft < 0.25 && isl.id === U.pushFrom)
        drawFerryGroup(cx, cy, rx, ry, 'board', ft / 0.25);
      else if (ft >= 0.78 && isl.id === U.playerIsl)
        drawFerryGroup(cx, cy, rx, ry, 'land', Math.min(1, (ft - 0.78) / 0.22));
    }
  }
  const watch = skyIsl(U.watchtowerId);
  if (watch && typeof drawLandmarkArrow === 'function'
      && !(typeof activeLandmarkFocus === 'function' && activeLandmarkFocus('upper'))) {
    const ports = U.islands.filter(i => i.assimilated).length;
    drawLandmarkArrow(watch.x, watch.y, watch.watchDefeated ? '巡天台·已完成' : ports >= 3 ? '巡天台·可夺取' : `巡天台 ${ports}/3`,
      watch.watchDefeated ? '#77c995' : ports >= 3 ? '#57b9e8' : '#d5a848');
  }
  // 摆渡人协助状态
  if (U.freeFerryTrips > 0) {
    ctx.font = '12px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#5a4a80';
    ctx.fillText(`航路契约：免费引渡 ×${U.freeFerryTrips}`, 12, VH - 12);
  }
}

/* 引渡三段式辅助：登筏收拢（board）/ 下筏散开（land） */
function drawFerryGroup(cx, cy, rx, ry, mode, e) {
  const kinds = [];
  const total = armyTotal(), MAX = 12;
  for (const t of UNIT_TYPES) {
    const n = total <= MAX ? S.player[t] : Math.round(MAX * S.player[t] / total);
    for (let i = 0; i < n; i++) kinds.push(t);
  }
  const spread = Math.min(T * 0.16, rx * 0.26);
  const raftX = cx, raftY = cy + ry * 0.25 + T * 0.05;
  ctx.save();
  if (mode === 'board') ctx.globalAlpha = 1 - e * 0.85;
  kinds.forEach((k, i) => {
    const col = i % 5, row = Math.floor(i / 5);
    let sx = cx - 2 * spread + col * spread, sy = cy + ry * 0.25 + row * T * 0.12;
    if (mode === 'board') { sx += (raftX - sx) * e; sy += (raftY - sy) * e; }
    else { sx = raftX + (sx - raftX) * e; sy = raftY + (sy - raftY) * e; }
    drawSoldier(sx, sy, T / 95, k);
  });
  ctx.restore();
}

function skyClick(mx, my) {
  const U = S.upper;
  // 目标岛选定后，八个幽灵落点直接承担方向确认，不再打开额外罗盘弹窗。
  if (U.pushSel !== null) {
    const dir = pushGhostAtScreen(mx, my);
    if (dir) { U.pushDir = dir; upperAction(dir); return; }
  }
  const best = skyIslandAtScreen(mx, my);
  if (!best) {
    U.inspectIsl = null; U.hoverIsl = null;
    if (typeof mapTip === 'function') mapTip(null);
    if (U.pushMode || U.pushSel !== null) {
      U.pushMode = false; U.pushSel = null; U.pushDir = null;
      log('取消推岛。'); buildActionPanel(); render();
    }
    return;
  }
  if (U.pushSel !== null) {
    log('请点击青色幽灵落点；也可按方向键选择，Enter 确认，Esc 取消。');
    return;
  }
  if (typeof scenGateIsl === 'function' && !scenGateIsl(best.id)) { render(); return; }   // 教学引导：只放行目标岛
  // 推岛模式：不能推脚下岛、巡天台、锚定岛或刚被推过而正在稳固的岛。
  if (U.pushMode) {
    U.hoverIsl = null;
    if (typeof mapTip === 'function') mapTip(null);
    if (best.id === U.playerIsl) { log('不能推自己脚下的浮岛。', 'bad'); render(); return; }
    if (best.type === 'watchtower') { log('巡天台被王城锁链锚定，无法推动。', 'bad'); render(); return; }
    if (best.ferry !== 'alive') { log(`浮岛 #${best.id} 的摆渡人已死，岛已锚定，推不动。`, 'bad'); render(); return; }
    if ((best.bracedUntil || 0) >= S.day) { log(`浮岛 #${best.id} 正在稳固，明日之后才能再次推动。`, 'bad'); render(); return; }
    if (!pushTargetEligible(best)) { log('超出摆渡人协令范围（6 格）。', 'bad'); render(); return; }
    U.pushMode = false;
    U.pushSel = best.id; U.pushDir = 'pi-n';
    log(`已选定浮岛 #${best.id}：点击地图上的八向落点，或用方向键选择后按 Enter。`);
    buildActionPanel(); render();
    return;
  }
  U.keyTarget = null;
  if (best.id === U.playerIsl) {
    U.inspectIsl = null; U.hoverIsl = null;
    if (typeof mapTip === 'function') mapTip(null);
    S.selected = null; render(); return;
  }
  if (typeof isMobileTouchLayout === 'function' && isMobileTouchLayout()) {
    if (U.inspectIsl !== best.id) {
      U.inspectIsl = best.id; U.hoverIsl = best.id;
      render();
      if (typeof mapTip === 'function')
        mapTip(tipLinesUpper(best).concat('<b>再次点击这座岛：确认引渡</b>').join('<br>'), mx, my);
      return;
    }
    U.inspectIsl = null; U.hoverIsl = null;
    if (typeof mapTip === 'function') mapTip(null);
  }
  skyMove(best.id);
}

/* ---------------- 注册上层 UI ---------------- */
UI.upper = {
  name: '上层 · 天空之城',
  buttons: [
    ['train-atk', '训练·攻击 (1)'], ['train-def', '训练·防御 (1)'],
    ['expand', '扩充特异兵 (3币)'], ['dig', '挖宝 (0)'], ['claim-boon', '领取天恩 (0)'],
    ['hire-sword', '雇佣剑客 (3币)'], ['hire-shield', '雇佣盾兵 (3币)'],
    ['slay', '离岛后灭口 (+1)'],
    ['hire', `雇佣接替者 (${SKY.HIRE_COST}币)`],
    ['assimilate', '招安摆渡人，建设安全港 (2+3币)'],
    ['port-transport', '港间转运 (0)'],
    ['infiltrate', '巡天台内应 (2)'],
    ['isle-push', '协令推岛 (建1·警戒+1)'],
    ['use-crack', '下潜裂缝 (1)'],
    ['use-tunnel', '暗黑甬道 (1)'],
  ],
  can(act) {
    const isl = skyIsl(S.upper.playerIsl);
    switch (act) {
      case 'expand': case 'hire-sword': case 'hire-shield': return upperRecruitCount(isl, act) > 0 && S.gold >= 3;
      case 'dig': return isl.treasure;
      case 'claim-boon': return !!isl.boon;
      case 'slay': return isl.ferry === 'alive' && !isl.assimilated;
      case 'hire': return isl.ferry !== 'alive' && S.gold >= SKY.HIRE_COST;
      case 'assimilate': return isl.ferry === 'alive' && !isl.assimilated
        && S.gold >= 3 && S.upper.islands.filter(i => i.assimilated).length < SKY.ASSIMILATE_MAX;
      case 'infiltrate': return isl.id === S.upper.watchtowerId && !isl.watchDefeated
        && S.upper.islands.filter(i => i.assimilated).length >= 3;
      case 'isle-push': return S.upper.pushMode || S.upper.pushSel !== null
        || (isl.ferry === 'alive' && (S.buildPts || 0) >= 1);
      case 'port-transport': return isl.assimilated && S.upper.islands.some(i => i.assimilated && i !== isl);
      case 'use-crack': return DEBUG_LAYERS || isl.crack > 0;
      case 'use-tunnel': return (DEBUG_LAYERS || isl.tunnel) && S.tunnelsUsed < 3;
      default: return true;
    }
  },
  objective() {
    const gain = upperTrainingRangeGain(S.upper);
    return `上层：搜集特异兵并及时撤离。日结同时推进地面追兵、补给和撤退日期；回地面不重复补日。安全港之间可免费通航，敌军抵港会滞留一夜。攻防训练照常完整升级，${gain > 0 ? `下次渡距+${gain}（累计上限+${SKY.TRAIN_RANGE_CAP}）` : '渡距已满'}。警戒 ${S.upper.alert || 0}（训练、逗留、推岛会增加）使追兵战力升至 ×${skyAlertPower().toFixed(2)}、引渡 ${skyEnemyRange().toFixed(2)} 格；增长递减且封顶 ×${SKY.ALERT_POWER_CAP.toFixed(2)}。协令推岛耗建设点、不耗行动点，可令岛上追兵停渡一夜。红圈 = 追兵明日可达。`;
  },
  info() {
    const U = S.upper, isl = skyIsl(U.playerIsl);
    const range = normalizeUpperTrainingRange(S.upper), gain = upperTrainingRangeGain(S.upper);
    const tags = [];
    if (isl.type === 'dragoon') tags.push('龙骑士招募岛');
    if (isl.type === 'bomber') tags.push('投弹手招募岛');
    if (isl.type === 'watchtower') tags.push(`巡天台守卫（${SKY.WATCHTOWER_GUARD}）`);
    if (isl.cargo) tags.push('有寄存物资，可用港间转运取回');
    if (U.reconReady) tags.push(`王城驻军 ${S.garrison} · 首战敌军−10%`);
    if (S.war && S.day >= 15 && S.day < 22) tags.push(baseSightReport());
    if (isl.treasure) tags.push('宝藏');
    if (isl.crack) tags.push(`${isl.crack} 级裂缝`);
    if (isl.tunnel) tags.push('暗黑甬道');
    if (isl.boon) tags.push(`🎁 天恩·${skyBoon(isl.boon).name}`);
    return `浮岛 #${isl.id}　${tags.length ? tags.join(' · ') : '<span class="dim">普通浮岛</span>'}<br>` +
      `摆渡人：<b>${isl.ferry === 'alive' ? '健在' : `培养中（${isl.regrow} 天）`}</b>${isl.assimilated ? '　<b style="color:#3d8b4f">安全港（免猎杀 · 港间免费）</b>' : ''}<br>` +
      `立即恢复航线需 3 币；失落币与招募、安全港共用。<br>` +
      `警戒 <b>${S.upper.alert || 0}</b> · 追兵战力 ×${skyAlertPower().toFixed(2)} · 引渡 ${skyEnemyRange().toFixed(2)} 格<br>` +
      `训练渡距 <b>+${range}/${SKY.TRAIN_RANGE_CAP}</b> · ${gain > 0 ? `下次训练渡距+${gain}` : '渡距已满，攻防仍完整升级'}<br>` +
      `${S.upper.freeFerryTrips > 0 ? `航路契约 ×${S.upper.freeFerryTrips}` : '航路契约：无'}${S.upper.slayDeparture === isl.id ? '　<b style="color:#b03a2e">离岛灭口已就绪</b>' : ''}` +
      (S.siegeArrowDisabled ? '<br><span style="color:#3d8b4f">大营箭楼：已被内应关闭</span>' : '') +
      (S.siegeSideGate ? `<br><span style="color:#3d8b4f">大营侧门：永久开启（首次最多削军${SKY.SIDE_GATE_GARRISON_LOSS}，受驻军下限约束；仍需承受箭雨并交战，不增加我军倍率）</span>` : '') +
      upperWatchtowerForecastHtml();
  },
  action: upperAction,
  effect: upperActionEffect,
  endDay: upperEndDay,
  draw: drawSkyMap,
  click: skyClick,
};

/* ---------------- 上层简化说明 ----------------
 * 1. 跃迁反冲：引渡后出发岛只轻微反冲（跃迁距离 ×0.08，0.4~0.8 格）。
 * 2. 协令推岛：每日 1 建设点，把 6 格内一座摆渡人健在的浮岛向 8 方向之一推 3 格；
 *    摆渡人已死的岛 = 锚定岛，推不动、敌军也无法借它引渡（与离岛灭口机制咬合）。
 * 3. 警戒在单次停留内累积：训练/日结/推岛各 +1；战力和引渡距离分段递减增长，分别封顶 ×1.45 / 4.1 格；
 *    重返上层清零警戒，多次进入由中层四个一次性裂缝限制。敌军会顺杀通往特异兵种岛的摆渡人
 *    （25% 概率/天，已经建成安全港的岛免疫）。视野内敌军可达的浮岛以红圈警示。
 * 4. 离岛灭口=额外 1 AP 切断身后航线；安全港=2 AP+3 币，港间免费、摆渡人免猎杀，敌军抵港滞留一夜。
 * 5. 视野简化为“引渡可达范围内的敌军可见”。
 * 6. 上层训练完整提升攻击/防御、警戒 +1；渡距每次最多 +0.25、累计上限 +3，满额后不再增长渡距。
 *    从零训练 12 次到渡距上限，普通远距引渡仍需行动点或不可达，港间免费航线不变。
 * 7. 每次上层日结也完整推进地面一夜；返回地面不再次补算上层停留天数。
 * 8. 巡天台侧门永久破口，首次额外削减最多 5 驻军且不低于 garrisonFloor；已低于下限不增兵。
 *    侧门不免箭雨、不增加我军倍率，仍需与剩余驻军交战。
 */
