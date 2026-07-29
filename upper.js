'use strict';
/* =====================================================================
 * 上层「天空之城」：浮岛 + 摆渡人 + 新兵种（龙骑士/投弹手）
 * 依赖 game.js 的全局：CONFIG, S, UI, log, spend, battle, armyTotal,
 * gainTreasure, gotoMid, TREASURE_POOL, proj, poly, lerp2, drawSoldier,
 * setView, T/OX/OY/VW/VH, UNIT_TYPES, defeat
 * ===================================================================== */

const SKY = {
  ISLANDS: 20,
  FREE_DIST: 3,          // 该距离内引渡免费
  COST_DIST: [5, 7, 9],  // 1/2/3 行动点的距离分档
  ENEMY_RANGE: 4.5,      // 敌军每日引渡距离
  REGROW_DAYS: 2,        // 摆渡人重新培养天数
  RECRUIT_NUM: 5,        // 扩充一次获得的特异兵种数
  PROTECT_NUM: 5,        // 保护摆渡人留守兵力
  ASSIMILATE_WOOD: 5,
};

const SKY_POOL = [
  { key: 'ferry', name: '摆渡人亲和', quality: 'white', desc: '引渡距离 +50%（本场永久）' },
  { key: 'ap',    name: '急急如律令', quality: 'white', desc: '立即获得 3 行动点' },
  { key: 'horn',  name: '援军号角',   quality: 'white', desc: '立即招募 4 剑客 + 2 盾兵' },
  { key: 'portal-lure', name: '传送阵吸引', quality: 'blue', desc: '2 天内追兵被引向传送阵浮岛' },
  { key: 'reveal', name: '天照之眼', quality: 'blue', desc: '永久标记金色特异岛与传送阵岛' },
  { key: 'oath', name: '不沉之誓', quality: 'purple', desc: '摆渡人永不被敌军杀害，每日首次引渡免费（本场永久）' },
];

function genUpper() {
  const U = S.upper = {
    islands: [], enemies: [], playerIsl: 0, entries: 0,
    ferryBoost: false, assimilate: 0, enemySlow: 0, hoverIsl: null,
    lureTurns: 0, revealed: false, oath: false, oathFree: false,
    rangeBonus: 0, pushFrom: null,
  };
  // 20 座浮岛：随机散布，保持最小间距
  const pts = [[1, 3.2]];
  let guard = 0;
  while (pts.length < SKY.ISLANDS && guard++ < 4000) {
    const x = 0.5 + Math.random() * 13.5, y = 0.5 + Math.random() * 6.5;
    if (pts.every(p => Math.hypot(p[0] - x, p[1] - y) > 1.9)) pts.push([x, y]);
  }
  for (let i = 0; i < pts.length; i++)
    U.islands.push({ id: i, x: pts[i][0], y: pts[i][1], type: 'normal', treasure: false,
                     ferry: 'alive', regrow: 0, guard: 0, crack: 0, portal: false, tunnel: false });

  // 特异兵种岛（金色）：龙骑士 ×2、投弹手 ×2
  const others = U.islands.slice(1);
  const pickIsl = () => others.splice(Math.floor(Math.random() * others.length), 1)[0];
  pickIsl().type = 'dragoon'; pickIsl().type = 'dragoon';
  pickIsl().type = 'bomber'; pickIsl().type = 'bomber';
  for (let i = 0; i < 3; i++) pickIsl().treasure = true;
  for (let i = 0; i < 3; i++) pickIsl().crack = i + 1;   // 返回中层的裂缝（级别 1~3）
  pickIsl().portal = true;
  pickIsl().tunnel = true;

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
}

function refreshSkyEnemies() {
  const U = S.upper;
  const factor = Math.min(Math.pow(CONFIG.ENEMY_REFRESH, U.entries), CONFIG.ENEMY_REFRESH_CAP);
  for (const e of U.enemies) e.size = Math.max(e.size, Math.round(e.base * factor));
  if (U.entries > 1) log(`上层敌军完成了重新集结（强度 ×${factor.toFixed(2)}）。`, 'bad');
}

const skyIsl = (id) => S.upper.islands[id];
const skyDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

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
  U.pushFrom = from.id;   // 惯性推送：可将刚离开的浮岛推开
  // 引渡动画：登筏 → 载军飞渡 → 下筏（三段式）
  pushAnim({ kind: 'ferry', fx: from.x, fy: from.y, tx: to.x, ty: to.y, dur: 900 });
  startAnims();
  log(`引渡 → 浮岛 #${toId}（${cost} 行动点）。可进行惯性推送，将浮岛 #${from.id} 推离追兵。`);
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
      if (S.gold < 4) { log('金币不足（扩充需 4 金）。', 'bad'); break; }
      if (!spend(2)) break;
      S.gold -= 4;
      const t = isl.type;
      p[t] += SKY.RECRUIT_NUM;
      pushFx(isl.x, isl.y, 'recruit', `+${SKY.RECRUIT_NUM}`);
      log(`扩充：招募 ${SKY.RECRUIT_NUM} 名${UNIT_NAME[t]}（-4 金）！`, 'good');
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
      log(`岛屿矿藏：金币 +${dg}（现 ${S.gold}）。`, 'good');
      break;
    case 'slay':
      if (isl.ferry !== 'alive') { log('本岛摆渡人已死。', 'bad'); break; }
      if (!spend(1)) break;
      isl.ferry = 'dead'; isl.regrow = SKY.REGROW_DAYS;
      pushAnim({ kind: 'slay', wx: isl.x, wy: isl.y, dur: 520 });
      startAnims();
      log(`你杀死了本岛的摆渡人，追兵无法经此引渡（${SKY.REGROW_DAYS} 天后重新培养）。注意：你也无法从本岛离开！`, 'bad');
      break;
    case 'hire': {
      // 雇佣摆渡人（文档）：只花钱不花时间——死者立即回归，健在者本次引渡免费
      if (S.gold < 8) { log('金币不足（雇佣需 8 金）。', 'bad'); break; }
      S.gold -= 8;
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
      break;
    }
    case 'protect': {
      if (armyTotal() < SKY.PROTECT_NUM) { log(`兵力不足 ${SKY.PROTECT_NUM}，无法留守。`, 'bad'); break; }
      if (!spend(2)) break;
      let n = SKY.PROTECT_NUM;
      while (n-- > 0) {
        const t = UNIT_TYPES.reduce((a, b) => (p[a] >= p[b] ? a : b));
        p[t]--;
      }
      isl.guard += SKY.PROTECT_NUM;
      pushFx(isl.x, isl.y, 'shield');
      log(`留下 ${SKY.PROTECT_NUM} 名士兵保护摆渡人，敌军无法杀害他。`);
      break;
    }
    case 'assimilate':
      if (S.gold < 5) { log('金币不足（同化需 5 金）。', 'bad'); break; }
      if (!spend(2)) break;
      S.gold -= 5;
      U.assimilate = 3; U.enemySlow = 2;
      pushFx(isl.x, isl.y, 'energy');
      log('同化摆渡人：你接下来 3 次引渡免费加速，敌军 2 天内无法引渡（-5 金）。', 'good');
      break;
    case 'use-crack':
      if (!DEBUG_LAYERS && !isl.crack) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      gotoMid('crack', isl.crack || 3);
      break;
    case 'use-portal':
      if (!DEBUG_LAYERS && !isl.portal) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      gotoMid('portal', 1);
      break;
    case 'use-tunnel':
      if (!DEBUG_LAYERS && !isl.tunnel) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      enterAbyss();
      break;
    // 惯性推送：把刚离开的浮岛向指定方向推开（免费，顺/逆追兵方向影响其引渡速度）
    case 'push-n': case 'push-e': case 'push-s': case 'push-w': {
      if (U.pushFrom === null) { log('现在没有可推送的浮岛（引渡后可推送一次）。', 'bad'); break; }
      const dirMap = { 'push-n': [0, -1], 'push-e': [1, 0], 'push-s': [0, 1], 'push-w': [-1, 0] };
      const [dx, dy] = dirMap[act];
      const target = skyIsl(U.pushFrom);
      let moved = 0;
      for (const step of [1.5, 1.0, 0.5]) {
        const nx = Math.min(14, Math.max(0.5, target.x + dx * step));
        const ny = Math.min(7, Math.max(0.5, target.y + dy * step));
        if (U.islands.every(i => i.id === target.id || Math.hypot(i.x - nx, i.y - ny) >= 1.2)) {
          target.x = nx; target.y = ny; moved = step; break;
        }
      }
      if (!moved) { log('四周拥挤，浮岛推不动。', 'bad'); break; }
      target.drift = { dx: dx * moved, dy: dy * moved };
      U.pushFrom = null;
      const dn = { 'push-n': '北', 'push-e': '东', 'push-s': '南', 'push-w': '西' }[act];
      log(`惯性推送：浮岛 #${target.id} 向${dn}漂移 ${moved} 格。追兵顺流加速、逆流减速！`);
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
    if (isl.guard > 0 && isl.ferry === 'alive') tribute += 2;
  }
  if (tribute > 0) {
    const tg = resBonus(tribute);
    S.gold += tg;
    log(`受保护的摆渡人小岛进贡：金币 +${tg}（现 ${S.gold}）。`, 'good');
  }
  // 敌军行动
  const posBefore = {};
  for (const e of U.enemies) posBefore[e.id] = e.isl;
  if (U.enemySlow > 0) {
    U.enemySlow--;
    log(`【同化】生效，敌军今日无法引渡（剩 ${U.enemySlow} 天）。`);
  } else {
    // 传送阵吸引：追兵改向传送阵浮岛
    let targetIsl = skyIsl(U.playerIsl);
    if (U.lureTurns > 0) {
      U.lureTurns--;
      const portalIsl = U.islands.find(i => i.portal);
      if (portalIsl) targetIsl = portalIsl;
      log(`【传送阵吸引】追兵被引向传送阵浮岛（剩 ${U.lureTurns} 天）。`);
    }
    for (const e of U.enemies) {
      const from = skyIsl(e.isl);
      if (e.isl === U.playerIsl && U.lureTurns <= 0) continue;
      if (from.ferry !== 'alive') continue; // 摆渡人被杀，困住
      // 敌军顺带扼杀通往特异兵种岛的摆渡人（文档；不沉之誓免疫）
      if (!U.oath && Math.random() < 0.25) {
        const special = U.islands.find(i => i.type !== 'normal' && i.ferry === 'alive' && i.guard === 0
          && skyDist(from, i) <= SKY.ENEMY_RANGE);
        if (special) {
          special.ferry = 'dead'; special.regrow = SKY.REGROW_DAYS;
          log(`敌军 #${e.id} 杀死了浮岛 #${special.id}（特异兵种岛）的摆渡人！`, 'bad');
        }
      }
      // 向目标引渡（惯性推送：漂移方向与追击方向顺/逆影响引渡速度）
      let range = SKY.ENEMY_RANGE;
      if (from.drift) {
        const gx = targetIsl.x - from.x, gy = targetIsl.y - from.y;
        const gl = Math.hypot(gx, gy) || 1, dl = Math.hypot(from.drift.dx, from.drift.dy) || 1;
        const dot = (gx * from.drift.dx + gy * from.drift.dy) / (gl * dl);
        if (dot > 0.3) range *= 1.5;        // 顺流加速
        else if (dot < -0.3) range *= 0.5;  // 逆流减速
      }
      let best = null, bd = skyDist(from, targetIsl);
      for (const isl of U.islands) {
        if (isl.id === e.isl || isl.ferry !== 'alive') continue;
        if (skyDist(from, isl) > range) continue;
        const d = skyDist(isl, targetIsl);
        if (d < bd) { bd = d; best = isl; }
      }
      if (best) e.isl = best.id;
    }
    for (const isl of U.islands) isl.drift = null;   // 漂移效果仅当日有效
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
  T = Math.min(VW / 7.5, VH / 4.2);
  OX = VW * 0.44 - (from.x + from.y * PROJ_DX) * T;
  OY = VH * 0.42 - from.y * PROJ_DY * T + 20;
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
  const sorted = U.islands.slice().sort((a, b) => a.y - b.y);
  for (const isl of sorted) {
    const sizeK = 0.88 + ((isl.id * 37 % 23) / 23) * 0.3;
    const [cx, cy] = proj(isl.x, isl.y);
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
    if (isl.id === U.playerIsl) {
      ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 4, ry + 3, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (!S.over && from.ferry === 'alive' && cost !== null && cost <= S.ap) {
      ctx.strokeStyle = 'rgba(90,140,200,.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 3, ry + 2, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (U.hoverIsl === isl.id) {
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }
    // 天照之眼：永久标记金色特异岛与传送阵岛
    if (U.revealed && (isl.type !== 'normal' || isl.portal)) {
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
    // 惯性推送：漂移指示箭头
    if (isl.drift) {
      const dl = Math.hypot(isl.drift.dx, isl.drift.dy) || 1;
      const ax = cx + isl.drift.dx / dl * rx * 1.4, ay = cy + isl.drift.dy / dl * rx * 1.4;
      ctx.strokeStyle = '#8a4fb0'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ax, ay); ctx.stroke();
      ctx.fillStyle = '#8a4fb0';
      ctx.beginPath(); ctx.arc(ax, ay, 3, 0, Math.PI * 2); ctx.fill();
    }

    // 摆渡人
    if (isl.ferry === 'alive') {
      drawFerryman(cx - rx * 0.58, cy + ry * 0.15, Math.max(0.9, T / 110));
    } else {
      ctx.font = '9px sans-serif'; ctx.fillStyle = '#a04030';
      ctx.fillText(`摆渡人培养中 ${isl.regrow}天`, cx, cy + ry * 0.5);
    }
    if (isl.guard > 0) {
      ctx.font = '9px sans-serif'; ctx.fillStyle = '#2c4f84';
      ctx.fillText(`守军${isl.guard}`, cx + rx * 0.5, cy);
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
      const [bcx, bcy] = proj(isl.x + ox, isl.y + oy);
      for (let i = 0; i < grp.kinds.length; i++) {
        const k = gi++;
        const col = k % 5, row = Math.floor(k / 5);
        drawSoldier(bcx - rx * 0.45 + col * T * 0.16, bcy + ry * 0.25 + row * T * 0.12, T / 95, grp.kinds[i]);
      }
      const last = gi - 1;
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
      ctx.fillStyle = grp.enemy ? '#a03024' : '#2c4f84';
      ctx.fillText(String(grp.count) + (grp.enemy && grp.type ? '·' + TYPE_CN[grp.type][0] : ''),
        bcx - rx * 0.45 + (last % 5) * T * 0.16 + T * 0.12,
        bcy + ry * 0.25 + Math.floor(last / 5) * T * 0.12);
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
  const raftX = cx - rx * 0.45 + 2 * T * 0.16, raftY = cy + ry * 0.25 + T * 0.05;
  ctx.save();
  if (mode === 'board') ctx.globalAlpha = 1 - e * 0.85;
  kinds.forEach((k, i) => {
    const col = i % 5, row = Math.floor(i / 5);
    let sx = cx - rx * 0.45 + col * T * 0.16, sy = cy + ry * 0.25 + row * T * 0.12;
    if (mode === 'board') { sx += (raftX - sx) * e; sy += (raftY - sy) * e; }
    else { sx = raftX + (sx - raftX) * e; sy = raftY + (sy - raftY) * e; }
    drawSoldier(sx, sy, T / 95, k);
  });
  ctx.restore();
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
  if (!best || bd > 1.3) return;
  if (best.id === U.playerIsl) { S.selected = null; render(); return; }
  skyMove(best.id);
}

/* ---------------- 注册上层 UI ---------------- */
UI.upper = {
  name: '上层 · 天空之城',
  buttons: [
    ['train-atk', '训练·攻击 (1)'], ['train-def', '训练·防御 (1)'],
    ['expand', '扩充兵种 (2+4金)'], ['dig', '挖宝 (2)'],
    ['slay', '屠戮摆渡人 (1)'], ['protect', '保护摆渡人 (2)'],
    ['hire', '雇佣摆渡人 (0+8金)'],
    ['assimilate', '同化摆渡人 (2+5金)'],
    ['push-n', '推送·北 (0)'], ['push-s', '推送·南 (0)'],
    ['push-e', '推送·东 (0)'], ['push-w', '推送·西 (0)'],
    ['use-crack', '下潜裂缝 (1)'], ['use-portal', '使用传送阵 (1)'],
    ['use-tunnel', '进入暗黑甬道 (1)'],
  ],
  can(act) {
    const isl = skyIsl(S.upper.playerIsl);
    switch (act) {
      case 'expand': return isl.type !== 'normal';
      case 'dig': return isl.treasure;
      case 'slay': return isl.ferry === 'alive';
      case 'push-n': case 'push-e': case 'push-s': case 'push-w': return S.upper.pushFrom !== null;
      case 'use-crack': return DEBUG_LAYERS || isl.crack > 0;
      case 'use-portal': return DEBUG_LAYERS || isl.portal;
      case 'use-tunnel': return (DEBUG_LAYERS || isl.tunnel) && S.tunnelsUsed < 3;
      default: return true;
    }
  },
  objective() {
    return '上层：在金色浮岛招募龙骑士/投弹手壮大军力，甩掉追兵后通过 🌀裂缝 或 ✨传送阵 返回中层，直取敌方大本营。点击光环浮岛引渡（近程免费，远程 1~3 点）。';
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
    return `浮岛 #${isl.id}　${tags.length ? tags.join(' · ') : '<span class="dim">普通浮岛</span>'}<br>` +
      `摆渡人：<b>${isl.ferry === 'alive' ? '健在' : `培养中（${isl.regrow} 天）`}</b>　留守守军 ${isl.guard}<br>` +
      `同化：免费引渡 ×${S.upper.assimilate}，敌军停滞 ${S.upper.enemySlow} 天`;
  },
  action: upperAction,
  endDay: upperEndDay,
  draw: drawSkyMap,
  click: skyClick,
};

/* ---------------- 上层简化说明 ----------------
 * 1. 惯性推送：引渡后可免费把刚离开的浮岛推开 0.5~1.5 格（受间距/边界限制）；
 *    追兵追击方向与漂移同向时引渡速度 ×1.5，反向 ×0.5，当日有效。
 * 2. 敌军每日引渡 4.5 格；会顺杀通往特异兵种岛的摆渡人（25% 概率/天，不沉之誓免疫）。
 * 3. 保护=留守 5 兵永久驻扎（不可回收）；同化=3 次免费引渡+敌军停滞 2 天。
 * 4. 视野简化为“引渡可达范围内的敌军可见”。
 * 5. 上层训练同时提升攻击/防御与引渡距离（+0.25/次，文档“训练士兵（速度）”）。
 */
