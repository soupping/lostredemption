'use strict';
/* =====================================================================
 * 上层「天空之城」：浮岛 + 摆渡人 + 新兵种（龙骑士/投弹手）
 * 依赖 game.js 的全局：CONFIG, S, UI, log, spend, battle, armyTotal,
 * gainTreasure, gotoMid, TREASURE_POOL, proj, poly, lerp2, drawSoldier,
 * setView, T/OX/OY/VW/VH, UNIT_TYPES, defeat
 * ===================================================================== */

const SKY = {
  ISLANDS: 24,   // 功能岛 16/24 ≈ 2/3（金4+宝3+裂3+甬1+恩5），空岛 8 座作跳板
  FREE_DIST: 3,          // 该距离内引渡免费
  COST_DIST: [5, 7, 9],  // 1/2/3 行动点的距离分档
  ENEMY_RANGE: 3.2,      // 敌军每日引渡距离（基础值；推送浮岛可有效甩尾）
  ENEMY_RANGE_GROW: 0.4, // 每次重返上层，敌军引渡距离 +0.4（追杀压力递增）
  ENEMY_RANGE_CAP: 4.8,  // 敌军引渡距离上限
  RECOIL_RATE: 0.3,      // 跃迁反冲 = 跃迁距离 × 0.3
  RECOIL_MIN: 0.6,       // 反冲下限
  RECOIL_MAX: 2.5,       // 反冲上限
  PUSH_RANGE: 6,         // 摆渡人协令推岛的选岛范围
  PUSH_DIST: 2.0,        // 推岛距离（1 行动点）
  REGROW_DAYS: 2,        // 摆渡人重新培养天数
  ASSIMILATE_WOOD: 5,
};

/* 敌军当日引渡距离：随重返上层次数递增（追杀压力曲线） */
function skyEnemyRange() {
  const U = S.upper;
  return Math.min(SKY.ENEMY_RANGE + SKY.ENEMY_RANGE_GROW * (U.entries - 1), SKY.ENEMY_RANGE_CAP);
}

/* 推动浮岛（反冲/协令共用）：受最小间距与边界限制，距离逐级退让，返回实际移动量 */
function slideIsland(isl, dx, dy, dist) {
  const U = S.upper;
  const L = Math.hypot(dx, dy) || 1;
  for (const step of [dist, dist * 0.66, dist * 0.33]) {
    const nx = Math.min(16.5, Math.max(0.5, isl.x + dx / L * step));
    const ny = Math.min(8.5, Math.max(0.5, isl.y + dy / L * step));
    if (U.islands.every(i => i.id === isl.id || Math.hypot(i.x - nx, i.y - ny) >= 1.2)) {
      isl.x = nx; isl.y = ny;
      return step;
    }
  }
  return 0;
}

const SKY_POOL = [
  { key: 'ferry', name: '摆渡人亲和', quality: 'white', desc: '引渡距离 +50%（本场永久）' },
  { key: 'ap',    name: '急急如律令', quality: 'white', desc: '立即获得 3 行动点' },
  { key: 'horn',  name: '援军号角',   quality: 'white', desc: '立即招募 4 剑客 + 2 盾兵' },
  { key: 'portal-lure', name: '裂缝吸引', quality: 'blue', desc: '2 天内追兵被引向裂缝浮岛' },
  { key: 'reveal', name: '天照之眼', quality: 'blue', desc: '永久标记金色特异岛与传送阵岛' },
  { key: 'oath', name: '不沉之誓', quality: 'purple', desc: '摆渡人永不被敌军杀害，每日首次引渡免费（本场永久）' },
];

/* 天恩（一次性跨层支援，普通岛随机携带；icon 颜色即岛上菱形标记色） */
const SKY_BOONS = [
  { key: 'thunder',   name: '轰雷',     color: '#f0c020', desc: '落雷轰击中层最强追兵（-15 人）' },
  { key: 'chart',     name: '藏宝图',   color: '#c9862a', desc: '中层资源房/商店永久标记上小地图' },
  { key: 'beacon',    name: '信标',     color: '#4a9ae8', desc: '回中层后 2 天内追兵全图可见' },
  { key: 'supply',    name: '军资箱',   color: '#8a9a5a', desc: '+4 失落币、+8 木材' },
  { key: 'spirit',    name: '英灵祭奠', color: '#7ab8d9', desc: '下次入渊初始怨魂 +10' },
  { key: 'light',     name: '圣辉',     color: '#e8dc9a', desc: '下次入渊初始怨气 -15' },
  { key: 'volunteer', name: '志愿军',   color: '#4a7adf', desc: '免费 2 剑客 + 1 盾兵' },
  { key: 'chest',     name: '神秘宝箱', color: '#b072c9', desc: '随机一件宝藏' },
];
const skyBoon = (k) => SKY_BOONS.find(b => b.key === k);

function genUpper() {
  const U = S.upper = {
    islands: [], enemies: [], playerIsl: 0, entries: 0,
    ferryBoost: false, assimilate: 0, enemySlow: 0, hoverIsl: null,
    lureTurns: 0, revealed: false, oath: false, oathFree: false,
    rangeBonus: 0, pushFrom: null, pushMode: false, pushSel: null,
  };
  // 24 座浮岛：随机散布，保持最小间距
  const pts = [[1, 3.2]];
  let guard = 0;
  while (pts.length < SKY.ISLANDS && guard++ < 8000) {
    const x = 0.5 + Math.random() * 16, y = 0.5 + Math.random() * 8;
    if (pts.every(p => Math.hypot(p[0] - x, p[1] - y) > 1.6)) pts.push([x, y]);
  }
  for (let i = 0; i < pts.length; i++)
    U.islands.push({ id: i, x: pts[i][0], y: pts[i][1], type: 'normal', treasure: false,
                     ferry: 'alive', regrow: 0, guard: 0, crack: 0, portal: false, tunnel: false,
                     boon: null,              // 天恩（一次性跨层支援）：普通岛随机 5 座持有
                     stock: 0, mercStock: 8 });   // stock=特异兵配额（金岛置 6）；mercStock=雇佣兵配额（普通岛 8）

  // 特异兵种岛（金色）：龙骑士 ×2、投弹手 ×2（每岛 5 人配额）
  const others = U.islands.slice(1);
  const pickIsl = () => others.splice(Math.floor(Math.random() * others.length), 1)[0];
  pickIsl().type = 'dragoon'; pickIsl().type = 'dragoon';
  pickIsl().type = 'bomber'; pickIsl().type = 'bomber';
  for (const gi of U.islands.filter(i2 => i2.type !== 'normal')) gi.stock = 6;
  for (let i = 0; i < 3; i++) pickIsl().treasure = true;
  // 传送阵已移除：上层只留裂缝岛与甬道岛作为归途
  pickIsl().tunnel = true;

  // 天恩岛：普通岛中随机 5 座携带一次性「天恩」（跨层支援），其余留空作过路点
  const boonPool = SKY_BOONS.map(b => b.key).sort(() => Math.random() - 0.5).slice(0, 5);
  for (const bk of boonPool) { const bi = pickIsl(); if (bi) bi.boon = bk; }

  // 敌军：1 近（×1.0）2 远（×0.5 / ×1.5），文档配比 1:0.5:1.5
  const init = CONFIG.INIT_SWORD + CONFIG.INIT_SHIELD;
  const start = U.islands[0];
  const byDist = U.islands.slice(1).sort((a, b) =>
    Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y));
  const sizes = [init * 1.0, init * 0.5, init * 1.5];
  const picks = [byDist[2], byDist[Math.floor(byDist.length / 2)], byDist[byDist.length - 1]];
  picks.forEach((isl, i) => {
    U.enemies.push({ id: i + 1, isl: isl.id, size: Math.round(sizes[i]), base: Math.round(sizes[i]),
                     type: UNIT_TYPES[Math.floor(Math.random() * UNIT_TYPES.length)] });
  });

  // 裂缝（返回中层，级别 1~3）：与最近敌军保持 4~8 格——不会贴脸落点即死，又近到保持压迫感
  const dMinFoe = (i) => Math.min(...picks.map(e => Math.hypot(e.x - i.x, e.y - i.y)));
  const bandFit = (i) => { const dm = dMinFoe(i); return dm < 4 ? dm - 4 : dm > 8 ? 8 - dm : 0; };
  const cand = others.filter(i => !picks.includes(i));
  const inBand = cand.filter(i => bandFit(i) === 0);
  let chosen;
  if (inBand.length >= 3) {
    chosen = [];
    for (let i = 0; i < 3; i++) chosen.push(inBand.splice(Math.floor(Math.random() * inBand.length), 1)[0]);
  } else {
    chosen = cand.slice().sort((a, b) => bandFit(b) - bandFit(a)).slice(0, 3);
  }
  chosen.forEach((c, i) => { c.crack = i + 1; });
}

function refreshSkyEnemies() {
  const U = S.upper;
  const factor = Math.min(Math.pow(CONFIG.ENEMY_REFRESH, U.entries), CONFIG.ENEMY_REFRESH_CAP);
  for (const e of U.enemies) e.size = Math.max(e.size, Math.round(e.base * factor));
  if (U.entries > 1) log(`上层敌军完成了重新集结（强度 ×${factor.toFixed(2)}）。`, 'bad');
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

/* 引渡费用：免费距离内 0 点，之后按距离 1~3 点；返回 null 表示不可达 */
function ferryCost(d) {
  const U = S.upper;
  if (U.oath && U.oathFree) return 0;   // 不沉之誓：每日首次引渡免费
  if (U.assimilate > 0) return 0;
  const k = U.ferryBoost ? 1.5 : 1;
  const rb = U.rangeBonus || 0;   // 训练附加的引渡距离
  if (d <= SKY.FREE_DIST * k + rb) return 0;
  if (d <= SKY.COST_DIST[0] * k + rb) return 1;
  if (d <= SKY.COST_DIST[1] * k + rb) return 2;
  if (d <= SKY.COST_DIST[2] * k + rb) return 3;
  return null;
}

function skyEnemiesAt(islId) { return S.upper.enemies.filter(e => e.isl === islId); }

function skyResolveBattles() {
  const U = S.upper;
  for (const e of skyEnemiesAt(U.playerIsl)) {
    if (S.over) return;
    if (battle(e.size, `追兵 #${e.id}（${TYPE_CN[e.type]}）`, e.type)) U.enemies = U.enemies.filter(x => x !== e);
    else return;
  }
  // 投弹手范围轰炸：对同岛其余敌军溅射
  bomberSplash(skyEnemiesAt(U.playerIsl));
  U.enemies = U.enemies.filter(e => e.size > 0);
}

function skyMove(toId) {
  const U = S.upper;
  if (toId === U.playerIsl) return;
  const from = skyIsl(U.playerIsl), to = skyIsl(toId);
  if (from.ferry !== 'alive') { log('本岛摆渡人已死，无法引渡（等待重新培养）。', 'bad'); return; }
  let cost = ferryCost(skyDist(from, to));
  // 疾风 Lv3·缩地：免费引渡无视距离
  const shrinkOK = isCmdr('bai') && S.skills.a >= 3 && S.freeMoves > 0;
  const shrunk = cost === null;
  if (shrunk) {
    if (!shrinkOK) { log('距离太远，一日之内无法引渡。', 'bad'); return; }
    cost = 0;
  }
  if (U.oath && U.oathFree) { U.oathFree = false; log('【不沉之誓】今日首次引渡免费。'); }
  if (U.assimilate > 0) { U.assimilate--; log('【同化】生效，本次引渡免费且加速。'); }
  else if (shrunk) { S.freeMoves--; log('【疾风·缩地】无视距离，免费引渡。', 'good'); }
  else if (cost > 0 && S.freeMoves > 0) { S.freeMoves--; log('【疾风】免费引渡。', 'good'); }
  else if (cost > 0 && !spend(cost)) return;
  U.playerIsl = toId;
  U.pushFrom = from.id;   // 引渡动画：登筏起点
  // 跃迁反冲：出发岛被蹬离，方向 = 跃迁的反方向，距离 = 跃迁距离 × 0.3（0.6~2.5）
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
  if (typeof tutorialEvent === 'function') tutorialEvent('ferry');
  skyResolveBattles();
  render();
}

function upperAction(act) {
  const U = S.upper;
  const p = S.player;
  const isl = skyIsl(U.playerIsl);
  switch (act) {
    case 'train-atk':
      if (!spend(1)) break;
      p.atk++;
      U.rangeBonus = (U.rangeBonus || 0) + 0.25;
      pushFx(isl.x, isl.y, 'train-atk');
      log(`训练·攻击：全军攻击 +${CONFIG.TRAIN_BONUS}（Lv.${p.atk}），摆渡人操练有素，引渡距离 +0.25。`);
      break;
    case 'train-def':
      if (!spend(1)) break;
      p.def++;
      U.rangeBonus = (U.rangeBonus || 0) + 0.25;
      pushFx(isl.x, isl.y, 'train-def');
      log(`训练·防御：全军防御 +${CONFIG.TRAIN_BONUS}（Lv.${p.def}），摆渡人操练有素，引渡距离 +0.25。`);
      break;
    case 'expand': {
      if (isl.type === 'normal') { log('本岛没有特异兵种可招募（金色岛屿才有）。', 'bad'); break; }
      if (isl.stock <= 0) { log('本岛的特异兵已招尽（重返上层后会重新集结）。', 'bad'); break; }
      if (S.gold < 3) { log('失落币不足（特异兵 3 币/人）。', 'bad'); break; }
      S.gold -= 3; isl.stock--;
      const t = isl.type;
      p[t]++;
      pushFx(isl.x, isl.y, 'recruit', '+1');
      log(`扩充：1 名${UNIT_NAME[t]}加入（-3 失落币，本岛剩 ${isl.stock} 人）。`, 'good');
      break;
    }
    case 'hire-sword': case 'hire-shield': {
      if (isl.type !== 'normal') { log('金色岛屿只出特异兵，没有雇佣兵。', 'bad'); break; }
      if (isl.mercStock <= 0) { log('本岛的雇佣兵已招完（重返上层后会重新聚拢）。', 'bad'); break; }
      if (S.gold < 2) { log('失落币不足（雇佣兵 2 币/人）。', 'bad'); break; }
      S.gold -= 2; isl.mercStock--;
      const t = act === 'hire-sword' ? 'sword' : 'shield';
      p[t]++;
      pushFx(isl.x, isl.y, 'recruit', '+1');
      log(`雇佣兵：1 名${UNIT_NAME[t]}加入（-2 失落币，本岛剩 ${isl.mercStock} 人）。`, 'good');
      break;
    }
    case 'dig':
      if (!isl.treasure) { log('本岛没有宝藏。', 'bad'); break; }
      if (!spend(2)) break;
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
          startAnims();
          log(`轰雷：落雷击穿云层，劈中层 (${tx2},${ty2}) 的最强追兵——${dmg} 人灰飞烟灭（计入下层兵源）。`, 'good');
          break;
        }
        case 'chart':
          S.skyChart = true;
          got = '中层资源房 / 商店已标记上小地图';
          pushFx(isl.x, isl.y, 'energy');
          log('藏宝图：羊皮卷标出中层所有资源房与商店——小地图已永久标记。', 'good');
          break;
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
        case 'volunteer':
          S.player.sword += 2; S.player.shield += 1;
          got = '剑客 +2　盾兵 +1';
          pushFx(isl.x, isl.y, 'recruit', '+3');
          log('志愿军：3 名云中义士慕名来投（剑客 +2、盾兵 +1）。', 'good');
          break;
        case 'chest':
          gainTreasure(SKY_POOL);
          got = `获得宝藏【${S.treasures[S.treasures.length - 1].name}】`;
          pushFx(isl.x, isl.y, 'dig');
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
      if (!spend(1)) break;
      isl.ferry = 'dead'; isl.regrow = SKY.REGROW_DAYS;
      pushAnim({ kind: 'slay', wx: isl.x, wy: isl.y, dur: 520 });
      startAnims();
      log(`你杀死了本岛的摆渡人，追兵无法经此引渡（${SKY.REGROW_DAYS} 天后重新培养）。注意：你也无法从本岛离开！`, 'bad');
      if (typeof tutorialEvent === 'function') tutorialEvent('slay');
      break;
    case 'hire': {
      // 雇佣摆渡人（文档）：只花钱不花时间——死者立即回归，健在者本次引渡免费
      if (S.gold < 5) { log('失落币不足（雇佣需 5）。', 'bad'); break; }
      S.gold -= 5;
      if (isl.ferry !== 'alive') {
        isl.ferry = 'alive'; isl.regrow = 0;
        pushAnim({ kind: 'hire', wx: isl.x, wy: isl.y, dur: 650 });
        startAnims();
        log('雇佣：你重金请来老练摆渡人接替，本岛摆渡人立即回归！', 'good');
      } else {
        U.assimilate++;
        pushAnim({ kind: 'hire', wx: isl.x, wy: isl.y, dur: 500 });
        startAnims();
        log('雇佣：摆渡人受雇于你，下一次引渡免费（不耗行动点）。', 'good');
      }
      if (typeof tutorialEvent === 'function') tutorialEvent('hire');
      break;
    }
    case 'assimilate':
      if (isl.assimilated) { log('本岛摆渡人已经是你的人了。', 'bad'); break; }
      if (S.gold < 5) { log('失落币不足（收服需 5）。', 'bad'); break; }
      if (!spend(2)) break;
      S.gold -= 5;
      U.assimilate = 3; U.enemySlow = 2;
      isl.assimilated = true;
      pushFx(isl.x, isl.y, 'energy');
      log('收服摆渡人：3 次免费引渡 + 敌军 2 天无法引渡；本岛摆渡人从此是你的人——不再被猎杀，每日进贡 2 失落币。', 'good');
      break;
    case 'use-crack':
      if (!DEBUG_LAYERS && !isl.crack) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      gotoMid('crack', isl.crack || 3);
      break;
    case 'use-tunnel':
      if (!DEBUG_LAYERS && !isl.tunnel) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      enterAbyss();
      break;
    // 摆渡人协令·推岛：1 行动点，把 6 格内一座摆渡人健在的浮岛向 8 方向之一推 2.0 格
    case 'isle-push':
      if (isl.ferry !== 'alive') { log('本岛摆渡人已死，无法协令推岛。', 'bad'); break; }
      if (S.ap < 1) { log('行动点不足（推岛需 1 点）。', 'bad'); noApFx(); break; }
      U.pushMode = true; U.pushSel = null;
      log('推岛：点击 6 格范围内一座摆渡人健在的浮岛（虚线青圈为可选目标）。', 'day');
      render();
      break;
    case 'pi-x':
      U.pushSel = null; U.pushMode = false;
      log('取消推岛。');
      buildActionPanel(); render();
      break;
    case 'pi-n': case 'pi-ne': case 'pi-e': case 'pi-se':
    case 'pi-s': case 'pi-sw': case 'pi-w': case 'pi-nw': {
      if (U.pushSel === null) break;
      const R2 = Math.SQRT1_2;
      const dirMap = { 'pi-n': [0, -1], 'pi-ne': [R2, -R2], 'pi-e': [1, 0], 'pi-se': [R2, R2],
                       'pi-s': [0, 1], 'pi-sw': [-R2, R2], 'pi-w': [-1, 0], 'pi-nw': [-R2, -R2] };
      const [dx, dy] = dirMap[act];
      const target = skyIsl(U.pushSel);
      const tx0 = target.x, ty0 = target.y;
      const moved = slideIsland(target, dx, dy, SKY.PUSH_DIST);
      if (!moved) { log('四周拥挤，浮岛推不动。', 'bad'); break; }
      if (!spend(1)) break;
      U.pushSel = null;
      // 协令动画：本岛摆渡人发令 → 光球传信 → 目标岛接收后滑出
      pushAnim({ kind: 'isle-push', isl: target.id, px: isl.x, py: isl.y,
                 fx: tx0, fy: ty0, tx: target.x, ty: target.y, dur: 1300 });
      startAnims();
      const dn = { 'pi-n': '北', 'pi-ne': '东北', 'pi-e': '东', 'pi-se': '东南',
                   'pi-s': '南', 'pi-sw': '西南', 'pi-w': '西', 'pi-nw': '西北' }[act];
      log(`摆渡人协令：浮岛 #${target.id} 向${dn}推移 ${moved.toFixed(1)} 格。`);
      if (typeof tutorialEvent === 'function') tutorialEvent('push');
      buildActionPanel(); render();
      break;
    }
  }
}

function upperEndDay() {
  const U = S.upper;
  U.oathFree = U.oath;   // 不沉之誓：每日首次引渡免费
  // 摆渡人重新培养 + 保护中的小岛进贡
  let tribute = 0;
  for (const isl of U.islands) {
    if (isl.ferry === 'dead' && --isl.regrow <= 0) {
      isl.ferry = 'alive';
      log(`浮岛 #${isl.id} 的摆渡人培养完成。`);
    }
    if (isl.assimilated && isl.ferry === 'alive') tribute += 2;
  }
  if (tribute > 0) {
    const tg = resBonus(tribute);
    S.gold += tg;
    log(`收服的摆渡人小岛进贡：失落币 +${tg}（现 ${S.gold}）。`, 'good');
  }
  // 敌军行动
  const posBefore = {};
  for (const e of U.enemies) posBefore[e.id] = e.isl;
  if (U.enemySlow > 0) {
    U.enemySlow--;
    log(`【收服】生效，敌军今日无法引渡（剩 ${U.enemySlow} 天）。`);
  } else {
    // 裂缝吸引：追兵改向裂缝浮岛
    let targetIsl = skyIsl(U.playerIsl);
    if (U.lureTurns > 0) {
      U.lureTurns--;
      const crackIsl = U.islands.find(i => i.crack > 0);
      if (crackIsl) targetIsl = crackIsl;
      log(`【裂缝吸引】追兵被引向裂缝浮岛（剩 ${U.lureTurns} 天）。`);
    }
    for (const e of U.enemies) {
      const from = skyIsl(e.isl);
      if (e.isl === U.playerIsl && U.lureTurns <= 0) continue;
      if (from.ferry !== 'alive') continue; // 摆渡人被杀，困住
      // 敌军顺带扼杀通往特异兵种岛的摆渡人（文档；不沉之誓免疫）
      if (!U.oath && Math.random() < 0.25) {
        const special = U.islands.find(i => i.type !== 'normal' && i.ferry === 'alive' && !i.assimilated
          && skyDist(from, i) <= skyEnemyRange());
        if (special) {
          special.ferry = 'dead'; special.regrow = SKY.REGROW_DAYS;
          log(`敌军 #${e.id} 杀死了浮岛 #${special.id}（特异兵种岛）的摆渡人！`, 'bad');
        }
      }
      // 向目标引渡（距离随重返上层递增；浮岛被反冲/协令推远可真实甩尾）
      const range = skyEnemyRange();
      let best = null, bd = skyDist(from, targetIsl);
      for (const isl of U.islands) {
        if (isl.id === e.isl || isl.ferry !== 'alive') continue;
        if (skyDist(from, isl) > range) continue;
        const d = skyDist(isl, targetIsl);
        if (d < bd) { bd = d; best = isl; }
      }
      if (best) e.isl = best.id;
    }
  }
  // 敌军引渡动画
  for (const e of U.enemies) {
    const b = posBefore[e.id];
    if (b !== undefined && b !== e.isl) {
      const fi = skyIsl(b), ti = skyIsl(e.isl);
      pushAnim({ kind: 'walk-enemy', id: e.id, fx: fi.x, fy: fi.y, x: ti.x, y: ti.y, dur: 500 });
    }
  }
  startAnims();
  // 遭遇战
  for (const e of skyEnemiesAt(U.playerIsl)) {
    if (S.over) return;
    log(`敌军 #${e.id}（${TYPE_CN[e.type]}）追上了你！`, 'bad');
    if (battle(e.size, `追兵 #${e.id}（${TYPE_CN[e.type]}）`, e.type, true)) U.enemies = U.enemies.filter(x => x !== e);
    else return;
  }
  bomberSplash(skyEnemiesAt(U.playerIsl));
  U.enemies = U.enemies.filter(e => e.size > 0);
  S.day++;
  dailyRefresh();
  log(`—— 第 ${S.day} 天（天空之城）——`, 'day');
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
  const tT = Math.min(VW / 7.5, VH / 4.2);
  camSet(VW * 0.44 - (wx + wy * PROJ_DX) * tT,
         VH * 0.42 - wy * PROJ_DY * tT + 20, tT);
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

function drawSkyMap() {
  const U = S.upper;
  skyCamera();

  // 天空背景
  const sky = ctx.createLinearGradient(0, 0, 0, VH);
  sky.addColorStop(0, '#bfe0f4'); sky.addColorStop(0.7, '#e8f4fb'); sky.addColorStop(1, '#f7fbfd');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, VW, VH);
  // 云（近大远小两层）
  let cs = 42;
  const crnd = () => (cs = (cs * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 9; i++) {
    const cx = crnd() * VW, cy = crnd() * VH * 0.9, r = (i < 4 ? 34 : 18) + crnd() * 26;
    ctx.fillStyle = i < 4 ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + r * 0.6, cy + 4, r * 0.6, r * 0.26, 0, 0, Math.PI * 2); ctx.fill();
  }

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
    const sizeK = 0.88 + ((isl.id * 37 % 23) / 23) * 0.3;
    const [sxo, syo] = isleDrawOffset(isl);
    const [cx, cy] = proj(isl.x + sxo, isl.y + syo);
    const rx = T * 0.55 * sizeK, ry = T * 0.24 * sizeK;
    const slab = T * 0.15 * sizeK;
    // 浮岛投影
    ctx.fillStyle = 'rgba(90,120,150,.18)';
    ctx.beginPath(); ctx.ellipse(cx, cy + T * 0.5, rx * 0.85, ry * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    // 不规则岛体：侧面岩层 + 底面 + 顶面草皮
    const topPts = islandOutline(isl, cx, cy, rx, ry, 0);
    const botPts = islandOutline(isl, cx, cy, rx, ry, slab);
    poly(topPts.slice(0, 8).concat(botPts.slice(0, 8).reverse()),
      isl.type !== 'normal' ? '#a8873f' : '#8a7a5f');
    poly(botPts, isl.type !== 'normal' ? '#8a6c2f' : '#6e6048');
    const g2 = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
    if (isl.type !== 'normal') { g2.addColorStop(0, '#e8cc7a'); g2.addColorStop(1, '#c9a227'); }
    else { g2.addColorStop(0, '#a9c48a'); g2.addColorStop(1, '#7a9a5c'); }
    poly(topPts, g2, 'rgba(90,70,30,.4)');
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
    const cost = ferryCost(d);
    // 沿岛缘贴边描线（与顶面同一轮廓、线骑在边缘上，内外各占一半）
    const edgeStroke = (color, lw, dash) => {
      const ep = islandOutline(isl, cx, cy, rx, ry, 0);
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
    } else if (!S.over && from.ferry === 'alive' && cost !== null && cost <= S.ap) {
      // 蓝圈 = 当前行动点可引渡到达的浮岛
      edgeStroke('rgba(90,140,200,.75)', 3);
    }
    // 追兵可达警示（红圈，紧贴岛缘）
    if (threat.has(isl.id)) edgeStroke('rgba(200,60,50,.85)', 3.5);
    // 推岛模式：可选目标青色虚线；已选目标亮青线（均紧贴岛缘）
    if (U.pushMode && isl.id !== U.playerIsl && isl.ferry === 'alive' && d <= SKY.PUSH_RANGE)
      edgeStroke('rgba(60,160,170,.85)', 2.5, [5, 4]);
    if (U.pushSel === isl.id) edgeStroke('#2a9aa8', 3.5);
    if (U.hoverIsl === isl.id) {
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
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
    if (isl.type !== 'normal') {
      drawSoldier(cx - T * 0.1, my + 8, T / 95, isl.type);
      ctx.font = 'bold 10px sans-serif'; ctx.fillStyle = '#7a5a10';
      ctx.fillText(isl.type === 'dragoon' ? '龙骑士' : '投弹手', cx + T * 0.12, my + 5);
      my += 14;
    }
    if (isl.boon) {
      const bc = skyBoon(isl.boon).color;
      ctx.save(); ctx.translate(cx, my + 4); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = bc; ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.strokeStyle = 'rgba(255,251,232,.9)'; ctx.lineWidth = 1.4;
      ctx.strokeRect(-4.5, -4.5, 9, 9);
      ctx.restore();
      my += 15;
    }
    if (isl.treasure) { drawIcon(cx, my + 4, T / 62, 'chest'); my += 19; }
    if (isl.crack) {
      drawIcon(cx, my + 4, T / 62, 'crack');
      ctx.font = 'bold 10px sans-serif'; ctx.fillStyle = '#8a4fb0';
      ctx.fillText(`${isl.crack}`, cx + T * 0.1, my + 7);
      my += 19;
    }
    if (isl.portal) { drawIcon(cx, my + 4, T / 62, 'portal'); my += 19; }
    if (isl.tunnel) { drawIcon(cx, my + 4, T / 62, 'tunnel'); my += 19; }
    ctx.font = '9px sans-serif'; ctx.fillStyle = 'rgba(70,60,30,.6)';
    ctx.fillText(`#${isl.id}`, cx, cy + ry * 0.75);

    // 摆渡人
    if (isl.ferry === 'alive') {
      drawFerryman(cx - rx * 0.58, cy + ry * 0.15, Math.max(0.9, T / 110));
    } else {
      ctx.font = '9px sans-serif'; ctx.fillStyle = '#a04030';
      ctx.fillText(`摆渡人培养中 ${isl.regrow}天`, cx, cy + ry * 0.5);
    }
    if (isl.assimilated) {
      ctx.font = '9px sans-serif'; ctx.fillStyle = '#3d8b4f';
      ctx.fillText('已收服', cx + rx * 0.5, cy);
    }

    // 士兵（含移动动画偏移；引渡途中军队在筏上，不画岛上队列）
    const ferryA = anims.find(a => a.kind === 'ferry');
    const groups = [];
    if (isl.id === U.playerIsl && armyTotal() > 0 && !ferryA) {
      const total = armyTotal(), MAX = 12, kinds = [];
      for (const t of UNIT_TYPES) {
        const n = total <= MAX ? S.player[t] : Math.round(MAX * S.player[t] / total);
        for (let i = 0; i < n; i++) kinds.push(t);
      }
      groups.push({ kinds, count: total, enemy: false, player: true });
    }
    // 视野：只显示引渡距离内的敌军（文档：可见以玩家为中心 50% 地图）
    for (const e of skyEnemiesAt(isl.id)) {
      if (skyDist(from, isl) > SKY.COST_DIST[2] * (U.ferryBoost ? 1.5 : 1)) continue;
      groups.push({ kinds: new Array(Math.min(10, Math.max(1, Math.ceil(e.size / 3)))).fill('enemy'),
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
      ctx.fillText(String(grp.count) + (grp.enemy && grp.type ? '·' + TYPE_CN[grp.type][0] : ''),
        x0 + (last % 5) * spread + T * 0.11,
        sy + Math.floor(last / 5) * T * 0.11);
    }
    // 主帅立于阵前中央：最后绘制，保证同岛有敌军时也不被盖住
    if (isl.id === U.playerIsl && armyTotal() > 0 && !ferryA && S.commander && typeof drawCommander === 'function') {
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
  // 同化状态
  if (U.assimilate > 0 || U.enemySlow > 0) {
    ctx.font = '12px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#5a4a80';
    ctx.fillText(`同化中：免费引渡 ×${U.assimilate}　敌军停滞 ${U.enemySlow} 天`, 12, VH - 12);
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

/* 推岛方向弹窗：选定目标岛后弹出罗盘，不占行动面板 */
function showPushModal() {
  const m = $('#push-modal');
  if (!m || !m.classList) return;
  if (!m.dataset.bound) {
    m.dataset.bound = '1';
    m.querySelectorAll('button[data-dir]').forEach(b => b.addEventListener('click', () => {
      hidePushModal();
      upperAction(b.dataset.dir);
    }));
    const c = $('#btn-push-cancel');
    if (c && c.addEventListener) c.addEventListener('click', () => { hidePushModal(); upperAction('pi-x'); });
  }
  m.classList.remove('hidden');
}
function hidePushModal() {
  const m = $('#push-modal');
  if (m && m.classList) m.classList.add('hidden');
}

function skyClick(mx, my) {
  const U = S.upper;
  // 找最近浮岛
  let best = null, bd = Infinity;
  for (const isl of U.islands) {
    const [cx, cy] = proj(isl.x, isl.y);
    const d = Math.hypot(mx - cx, my - cy) / (T * 0.55);
    if (d < bd) { bd = d; best = isl; }
  }
  if (!best || bd > 1.3) {
    if (U.pushMode) { U.pushMode = false; log('取消推岛。'); render(); }
    return;
  }
  if (typeof scenGateIsl === 'function' && !scenGateIsl(best.id)) { render(); return; }   // 教学引导：只放行目标岛
  // 推岛模式：选定要推的浮岛（不能推脚下之岛；目标岛摆渡人需健在；6 格内）
  if (U.pushMode) {
    U.pushMode = false;
    if (best.id === U.playerIsl) { log('不能推自己脚下的浮岛。', 'bad'); render(); return; }
    if (best.ferry !== 'alive') { log(`浮岛 #${best.id} 的摆渡人已死，岛已锚定，推不动。`, 'bad'); render(); return; }
    if (skyDist(skyIsl(U.playerIsl), best) > SKY.PUSH_RANGE) { log('超出摆渡人协令范围（6 格）。', 'bad'); render(); return; }
    U.pushSel = best.id;
    log(`已选定浮岛 #${best.id}，在弹窗罗盘选择推送方向。`);
    showPushModal();
    buildActionPanel(); render();
    return;
  }
  if (best.id === U.playerIsl) { S.selected = null; render(); return; }
  skyMove(best.id);
}

/* ---------------- 注册上层 UI ---------------- */
UI.upper = {
  name: '上层 · 天空之城',
  buttons: [
    ['train-atk', '训练·攻击 (1)'], ['train-def', '训练·防御 (1)'],
    ['expand', '扩充特异兵 (3币)'], ['dig', '挖宝 (2)'], ['claim-boon', '领取天恩 (0)'],
    ['hire-sword', '雇佣剑客 (2币)'], ['hire-shield', '雇佣盾兵 (2币)'],
    ['slay', '屠戮摆渡人 (1)'],
    ['hire', '雇佣摆渡人 (0+5币)'],
    ['assimilate', '收服摆渡人 (2+5币)'],
    ['isle-push', '推送小岛 (1)'],
    ['use-crack', '下潜裂缝 (1)'],
    ['use-tunnel', '进入暗黑甬道 (1)'],
  ],
  can(act) {
    const isl = skyIsl(S.upper.playerIsl);
    switch (act) {
      case 'expand': return isl.type !== 'normal' && isl.stock > 0 && S.gold >= 3;
      case 'hire-sword': case 'hire-shield': return isl.type === 'normal' && isl.mercStock > 0 && S.gold >= 2;
      case 'dig': return isl.treasure;
      case 'claim-boon': return !!isl.boon;
      case 'slay': return isl.ferry === 'alive';
      case 'assimilate': return isl.ferry === 'alive' && !isl.assimilated;
      case 'isle-push': return isl.ferry === 'alive' && S.ap >= 1 && !S.upper.pushMode && S.upper.pushSel === null;
      case 'use-crack': return DEBUG_LAYERS || isl.crack > 0;
      case 'use-tunnel': return (DEBUG_LAYERS || isl.tunnel) && S.tunnelsUsed < 3;
      default: return true;
    }
  },
  objective() {
    return '上层：在金色浮岛招募龙骑士/投弹手壮大军力，甩掉追兵后通过 🌀裂缝 或 ✨传送阵 返回中层，直取敌方大本营。点击蓝圈浮岛引渡（近程免费，远程 1~3 点）；跃迁会反冲推离出发岛，也可花 1 点协令摆渡人推移他岛。红圈 = 追兵明日可达。';
  },
  info() {
    const isl = skyIsl(S.upper.playerIsl);
    const tags = [];
    if (isl.type === 'dragoon') tags.push('龙骑士招募岛');
    if (isl.type === 'bomber') tags.push('投弹手招募岛');
    if (isl.treasure) tags.push('宝藏');
    if (isl.crack) tags.push(`${isl.crack} 级裂缝`);
    if (isl.portal) tags.push('传送阵');
    if (isl.tunnel) tags.push('暗黑甬道');
    if (isl.boon) tags.push(`🎁 天恩·${skyBoon(isl.boon).name}`);
    return `浮岛 #${isl.id}　${tags.length ? tags.join(' · ') : '<span class="dim">普通浮岛</span>'}<br>` +
      `摆渡人：<b>${isl.ferry === 'alive' ? '健在' : `培养中（${isl.regrow} 天）`}</b>${isl.assimilated ? '　<b style="color:#3d8b4f">已收服（免猎杀 · 每日进贡 2 币）</b>' : ''}<br>` +
      `同化：免费引渡 ×${S.upper.assimilate}，敌军停滞 ${S.upper.enemySlow} 天`;
  },
  action: upperAction,
  endDay: upperEndDay,
  draw: drawSkyMap,
  click: skyClick,
};

/* ---------------- 上层简化说明 ----------------
 * 1. 跃迁反冲：引渡后出发岛自动向反方向推移（跃迁距离 ×0.3，0.6~2.5 格，受间距/边界限制）。
 * 2. 推岛：1 行动点，本岛摆渡人协令，把 6 格内一座摆渡人健在的浮岛向 8 方向之一推 2.0 格；
 *    摆渡人已死的岛 = 锚定岛，推不动、敌军也无法借它引渡（与屠戮摆渡人机制咬合）。
 * 3. 敌军每日引渡 3.2 格，每次重返上层 +0.4（上限 4.8）；会顺杀通往特异兵种岛的摆渡人
 *    （25% 概率/天，不沉之誓免疫）。视野内敌军可达的浮岛以红圈警示。
 * 4. 保护=留守 5 兵永久驻扎（不可回收）；同化=3 次免费引渡+敌军停滞 2 天。
 * 5. 视野简化为“引渡可达范围内的敌军可见”。
 * 6. 上层训练同时提升攻击/防御与引渡距离（+0.25/次，文档“训练士兵（速度）”）。
 */
