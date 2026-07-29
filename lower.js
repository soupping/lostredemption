'use strict';
/* =====================================================================
 * 下层「地底深渊」：平台 + 部落征服 + 怨气值 + 空间构筑
 * 依赖 game.js 的全局：CONFIG, S, UI, log, spend, gainTreasure,
 * TREASURE_POOL, moveEnemiesToward, resolveRoomBattles, buildActionPanel,
 * proj, poly, lerp2, drawSoldier, setView, T/OX/OY/VW/VH, defeat, render
 * ===================================================================== */

const ABYSS = {
  PLATFORMS: 30,
  MAX_DAY: 20,            // 每次最多停留天数（文档）
  OUTSIDE_DAYS: [1, 3, 7],// 第 1/2/3 次进入，外界流逝天数（文档）
  SOUL_CAP: 60,           // 怨魂军团上限（由累计战死转化）
  SOUL_MIN: 10,
  SOUL_POWER: 2.2,
  RAGE_KILL: 8,           // 征服一个部落的怨气增量
  RAGE_DECAY: 2,          // 每日无战斗的怨气衰减
  RAGE_PURIFY: 20,        // 同化净化的怨气减少量
  SPACE_RANGE: 4,         // 空间构筑的最大距离
  ENTER_RAGE: 50,         // 进入时怨气半满（文档）
};

const ABYSS_POOL = [
  { key: 'rage-down', name: '怨气缓和', quality: 'white', desc: '怨气 -25' },
  { key: 'wood',  name: '木料包',     quality: 'white', desc: '木材 +15' },
  { key: 'win-free',  name: '兵不血刃符', quality: 'blue', desc: '当前平台部落直接归顺（+10 部落兵）' },
  { key: 'reveal', name: '天照之眼', quality: 'blue', desc: '深渊结构尽收眼底：探索值 +2' },
  { key: 'freeze',name: '霜·冻',      quality: 'purple', desc: '时间暂停，敌军 2 天无法行动' },
];

function genLower() {
  // 玄璜·通衢 Lv3：入下层外界时间流逝减半
  let outside = ABYSS.OUTSIDE_DAYS[S.tunnelsUsed - 1] || 7;
  if (isCmdr('xuan') && S.skills.b >= 3) outside = Math.max(1, Math.floor(outside / 2));
  const L = S.lower = {
    platforms: [], edges: [], plat: 0,
    army: Math.max(ABYSS.SOUL_MIN, Math.min(ABYSS.SOUL_CAP, S.deadTotal)),
    initial: 0,
    rage: ABYSS.ENTER_RAGE,
    conquered: 0, day: 1, explorePts: 0, battledToday: false,
    outsideDays: outside, hoverPlat: null, atkDebuff: false, abandonUsed: false,
  };
  L.initial = L.army;

  // 30 个平台：簇状无向图（4 簇分层散布，簇内密连、簇间桥接）
  const centers = [];
  for (let i = 0; i < 4; i++) {
    // 横向均布 + 纵向分带，避免挤成横线或扎堆
    const cx0 = 2 + i * 3.6 + (Math.random() - 0.5) * 2;
    const band = 0.7 + i * 1.6 + Math.random() * 0.8;
    centers.push([cx0, Math.min(6.6, band)]);
  }
  const nodes = [];
  centers.forEach((c, ci) => {
    const n = ci === 0 ? 6 : 8;   // 6+8+8+8 = 30
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 1.5;
      nodes.push({ x: c[0] + Math.cos(a) * r * 1.5,
                   y: Math.min(6.9, Math.max(0.4, c[1] + Math.sin(a) * r)), c: ci });
    }
  });
  // 松弛推开：保证平台最小间距（防重叠，大平台需更大间距）
  for (let pass = 0; pass < 14; pass++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        let dx = nodes[j].x - nodes[i].x, dy = nodes[j].y - nodes[i].y;
        let d = Math.hypot(dx, dy);
        if (d < 1e-6) { nodes[j].x += 0.3; nodes[j].y += 0.2; dx = 0.3; dy = 0.2; d = 0.36; }
        if (d < 1.7) {
          const push = (1.7 - d) / 2 / d;
          nodes[i].x -= dx * push; nodes[i].y -= dy * push;
          nodes[j].x += dx * push; nodes[j].y += dy * push;
        }
      }
    }
    for (const n of nodes) n.y = Math.min(6.9, Math.max(0.4, n.y));
  }
  // 入口平台（id 0）= 最左节点
  let first = 0;
  for (let i = 1; i < nodes.length; i++) if (nodes[i].x < nodes[first].x) first = i;
  [nodes[0], nodes[first]] = [nodes[first], nodes[0]];
  for (let i = 0; i < nodes.length; i++)
    L.platforms.push({ id: i, x: nodes[i].x, y: nodes[i].y, tribe: 0, reward: 0, treasure: false, seen: i === 0, injected: false });

  const edgeSet = new Set();
  const addEdge = (a, b) => {
    if (a === b) return;
    const k = Math.min(a, b) + '|' + Math.max(a, b);
    if (edgeSet.has(k)) return;
    edgeSet.add(k);
    L.edges.push({ a: Math.min(a, b), b: Math.max(a, b), broken: Math.random() < 0.15 });
  };
  // 簇内：每节点连接簇内最近 2 个（密连）
  for (let i = 0; i < nodes.length; i++) {
    const same = nodes.map((q, j) => ({ q, j })).filter(o => o.q.c === nodes[i].c && o.j !== i)
      .sort((a, b) => platDist(nodes[i], a.q) - platDist(nodes[i], b.q));
    if (same[0]) addEdge(i, same[0].j);
    if (same[1]) addEdge(i, same[1].j);
  }
  const order = centers.map((c, i) => i).sort((a, b) => centers[a][0] - centers[b][0]);
  for (let k = 0; k < order.length - 1; k++) {
    const pairs = [];
    nodes.forEach((a, ai) => { if (a.c !== order[k]) return;
      nodes.forEach((b, bi) => { if (b.c !== order[k + 1]) return;
        pairs.push([platDist(a, b), ai, bi]); }); });
    pairs.sort((p, q) => p[0] - q[0]);
    if (pairs[0]) addEdge(pairs[0][1], pairs[0][2]);
    if (pairs[1]) addEdge(pairs[1][1], pairs[1][2]);
  }

  // 连通性兜底：非断裂图若不连通，反复用实边连接最近的两个连通分量
  for (;;) {
    const comp = new Array(nodes.length).fill(-1);
    let nc = 0;
    const adj = new Map();
    for (const e of L.edges) {
      if (e.broken) continue;
      (adj.get(e.a) || adj.set(e.a, []).get(e.a)).push(e.b);
      (adj.get(e.b) || adj.set(e.b, []).get(e.b)).push(e.a);
    }
    for (let i = 0; i < nodes.length; i++) {
      if (comp[i] >= 0) continue;
      const q = [i]; comp[i] = nc;
      while (q.length) {
        const c = q.shift();
        for (const n of adj.get(c) || []) if (comp[n] < 0) { comp[n] = nc; q.push(n); }
      }
      nc++;
    }
    if (nc <= 1) break;
    // 找分属不同分量的最近一对节点
    let best = null, bd = Infinity;
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        if (comp[i] === comp[j]) continue;
        const d = platDist(nodes[i], nodes[j]);
        if (d < bd) { bd = d; best = [i, j]; }
      }
    L.edges.push({ a: Math.min(best[0], best[1]), b: Math.max(best[0], best[1]), broken: false });
  }

  // 部落（约 8 个）与宝藏（5 个），不在起点
  const ids = L.platforms.slice(1).map(p => p.id);
  const pickPlat = () => ids.splice(Math.floor(Math.random() * ids.length), 1)[0];
  for (let i = 0; i < 8; i++) {
    const p = L.platforms[pickPlat()];
    p.tribe = 15 + Math.floor(Math.random() * 21); // 15~35
    p.reward = 8 + Math.floor(Math.random() * 7);  // 8~14
    p.tribeKind = Math.floor(Math.random() * 3);   // 部落类型：0 獠牙兽人 / 1 蛛群 / 2 石灵
  }
  for (let i = 0; i < 5; i++) L.platforms[pickPlat()].treasure = true;

  log(`怨魂军团集结完毕：${L.army} 人（由 ${S.deadTotal} 累计战死转化，上限 ${ABYSS.SOUL_CAP}）。`);
  log(`本次最多停留 ${ABYSS.MAX_DAY} 天；返回时地面将流逝 ${outside} 天。怨气初始 ${L.rage}%。`);
}

function platDist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function lowerPlat(id) { return S.lower.platforms[id]; }
function lowerConnected(a, b) {
  return S.lower.edges.find(e => !e.broken &&
    ((e.a === a && e.b === b) || (e.a === b && e.b === a)));
}

/* 下层战斗：怨魂军团 vs 部落/叛军。战胜有伤亡，战死者英魂归还 40%（文档）
 * weak=注怨弱化（部落战力 ×0.6）；注怨期间怨魂战力 ×0.85
 * 狂暴：高怨气战力加成——≥70% ×1.2 / ≥80% ×1.35 / ≥90% ×1.5 */
function soulBattle(size, label, onWin, onLose, weak) {
  const L = S.lower;
  const rageK = L.rage >= 90 ? 1.5 : L.rage >= 80 ? 1.35 : L.rage >= 70 ? 1.2 : 1;
  let pp = L.army * ABYSS.SOUL_POWER * rageK * (L.atkDebuff ? 0.85 : 1);
  if (isCmdr('yan') && S.skills.a >= 3) pp *= 1.1;   // 淬炼 Lv3：全军战力 +10%
  // 破军 Lv3：每日首战 +25%
  if (isCmdr('yan') && S.skills.b >= 3 && !S.duelUsed) {
    pp *= 1.25; S.duelUsed = true;
    log('【破军·决战】怨魂沸腾，本战战力 +25%！', 'good');
  }
  const ep = size * CONFIG.ENEMY_UNIT * (weak ? 0.6 : 1);
  log(`交战：${label}（${size}）战力 ${Math.round(pp)} vs ${Math.round(ep)}${weak ? '（注怨弱化）' : ''}${rageK > 1 ? `（狂暴 ×${rageK}）` : ''}`);
  if (pp >= ep) {
    const casualties = Math.round(L.army * (ep / (pp + ep)) * 0.9);
    const net = Math.ceil(casualties * 0.6);
    L.army = Math.max(0, L.army - net);
    log(`胜利！${label} 被击败。战死 ${casualties}，英魂归还 ${casualties - net}（净损 ${net}）。`, 'good');
    // 血饷：下层战斗胜利按歼敌 5% 补充怨魂，额外 +1 怨气
    if (isCmdr('yan') && size > 0) {
      const gain = Math.max(1, Math.floor(size * 0.05));
      L.army += gain;
      L.rage = Math.min(100, L.rage + 1);
      log(`【血饷】溃散怨魂来投，军团 +${gain}，怨气 +1。`, 'good');
    }
    const cp = lowerPlat(L.plat);
    pushAnim({ kind: 'clash', wx: cp.x, wy: cp.y, dur: 700, el: size, pl: net });
    startAnims();
    onWin();
    return true;
  }
  onLose();
  return false;
}

function lowerAction(act) {
  const L = S.lower;
  const p = lowerPlat(L.plat);
  switch (act) {
    case 'conquer': {
      if (!p.tribe) { log('本平台没有部落。', 'bad'); break; }
      if (!spend(2)) break;
      L.battledToday = true;
      const reward = p.reward;
      const weak = !!p.injected;
      p.injected = false;
      soulBattle(p.tribe, '本地部落', () => {
        L.conquered += reward;
        L.rage = Math.min(100, L.rage + ABYSS.RAGE_KILL);
        log(`部落归顺：+${reward} 部落兵（待带出），怨气 +${ABYSS.RAGE_KILL}（现 ${Math.round(L.rage)}%）。`);
        p.tribe = 0;
      }, () => {
        // 部落战失败：金蝉 Lv3=保留 10% 怨魂；有宝藏护体=打回初始规模；裸奔=直接失败（暴君末路）
        if (isCmdr('bai') && S.skills.b >= 3) {
          L.army = Math.max(1, Math.ceil(L.army * 0.1));
          log(`【金蝉·脱困】怨魂四散重聚——保留 10% 兵力（现 ${L.army}）。`, 'day');
        } else if (S.treasures.length) {
          L.army = L.initial;
          log(`远征失败，以宝护住性命——怨魂军团被打回初始规模（${L.initial}）。`, 'bad');
        } else {
          defeat('暴君末路', '你妄图赤手索取部落之力，兵败地底，无人为你收尸。');
        }
      }, weak);
      break;
    }
    case 'inject': {
      if (!p.tribe) { log('本平台没有可注入怨气的部落。', 'bad'); break; }
      if (p.injected) { log('本部落已被注入怨气。', 'bad'); break; }
      if (L.rage < 20) { log('怨气不足 20，无法外注。', 'bad'); break; }
      if (!spend(1)) break;
      L.rage -= 15;
      p.injected = true;
      L.atkDebuff = true;
      pushFx(p.x, p.y, 'energy');
      log(`将 15 点怨气注入部落：其战力 ×0.6（征服时生效）；怨魂杀气被抽离，本次停留战力 ×0.85。`, 'day');
      break;
    }
    case 'tribute': {
      if (!p.tribe) { log('本平台没有可议价的部落。', 'bad'); break; }
      if (!S.treasures.length) { log('需要 1 件宝藏作为见面礼。', 'bad'); break; }
      const t = S.treasures.shift();
      const gain = resBonus(Math.ceil(p.reward / 2));   // 玄璜·积贮：献宝换兵 +20%
      L.conquered += gain;
      p.tribe = 0;
      pushFx(p.x, p.y, 'coin', '+宝');
      log(`献宝议价：奉上【${t.name}】，部落让渡 ${gain} 兵（半数）——未动刀兵，怨气未增。`, 'good');
      break;
    }
    case 'dig':
      if (!p.treasure) { log('本平台没有宝藏。', 'bad'); break; }
      if (!spend(2)) break;
      p.treasure = false;
      gainTreasure(ABYSS_POOL);
      break;
    case 'purify': {
      if (!S.treasures.length) { log('需要消耗 1 件宝藏进行同化净化。', 'bad'); break; }
      if (!spend(1)) break;
      const t = S.treasures.shift();
      L.rage = Math.max(0, L.rage - ABYSS.RAGE_PURIFY);
      pushFx(p.x, p.y, 'purify');
      log(`以【${t.name}】为祭同化怨气：怨气 -${ABYSS.RAGE_PURIFY}（现 ${Math.round(L.rage)}%）。`, 'good');
      break;
    }
    case 'space': {
      if (L.explorePts < 3) { log(`需要 3 点探索值触发空间波动（当前 ${L.explorePts}）。`, 'bad'); break; }
      if (S.pendingCell && S.pendingCell.startsWith('space')) {   // 再点取消
        S.pendingCell = null; S.spaceSel = null;
        break;
      }
      // 怨气三档：低=构筑通道 / 中=移动平台 / 高=延长交叉
      const tier = L.rage < 40 ? 'build' : L.rage < 70 ? 'move' : 'cross';
      S.pendingCell = 'space-' + tier;
      S.spaceSel = { plat: null, edge: null };
      const hint = {
        build: '低怨气·构筑通道：点击 4 格内的目标平台（1 AP）。',
        move: '中怨气·移动平台：先点击 4 格内要移动的平台，再点击固定圆内的新位置，相连通道随平台移动（2 AP）。',
        cross: '高怨气·延长交叉：依次点击两条不相交且不平行的通道，延长线交汇处将生成新平台（3 AP）。',
      }[tier];
      log('空间波动就绪：' + hint);
      break;
    }
    case 'abandon': {
      if (L.abandonUsed) { log('本次下层之旅已遣散过（限 1 次）。', 'bad'); break; }
      if (L.army <= 10) { log('怨魂不足 10，无法遣散。', 'bad'); break; }
      L.army -= 10;
      L.abandonUsed = true;
      L.rage = Math.min(100, L.rage + 8);
      S.skillPts++;
      pushFx(p.x, p.y, 'dissipate');
      log('你抛弃了 10 名怨魂：怨气 +8，统帅的冷酷沉淀为 1 技能点。', 'day');
      break;
    }
    case 'exit':
      exitAbyss(false);
      break;
  }
}

function lowerMove(toId) {
  const L = S.lower;
  if (toId === L.plat) return;
  if (!lowerConnected(L.plat, toId)) { log('没有可通行的通道（断裂通道不可通过）。', 'bad'); return; }
  if (S.freeMoves > 0) { S.freeMoves--; log('【疾风】免费移动。', 'good'); }
  else if (!spend(1)) return;
  const fromP = lowerPlat(L.plat), toP = lowerPlat(toId);
  pushAnim({ kind: 'walk-player', fx: fromP.x, fy: fromP.y, x: toP.x, y: toP.y, dur: 400 });
  startAnims();
  L.plat = toId;
  const p = lowerPlat(toId);
  if (!p.seen) {
    p.seen = true;
    // 玄璜·通衢 Lv2：探索值获取 +50%（每平台 50% 概率额外 +1）
    const eGain = (isCmdr('xuan') && S.skills.b >= 2 && Math.random() < 0.5) ? 2 : 1;
    L.explorePts += eGain;
    log(`探索新平台，探索值 +${eGain}（${L.explorePts}/3）。`);
    if (L.explorePts >= 3) log('空间波动已就绪：可用「空间构筑」连接新通道。', 'good');
  }
  log(`移动 → 平台 #${toId}。`);
  render();
}

/* ---------------- 空间构筑（怨气三档） ---------------- */
function spaceDone(L, msg) {
  L.explorePts -= 3;
  S.pendingCell = null; S.spaceSel = null;
  const cp = lowerPlat(L.plat);
  pushFx(cp.x, cp.y, 'energy');
  log(msg, 'good');
  render();
}

/* 低档：固定圆内选择平台构筑通道（1 AP） */
function spaceBuildDo(toId) {
  const L = S.lower;
  const from = lowerPlat(L.plat), to = lowerPlat(toId);
  if (toId === L.plat) return;
  if (platDist(from, to) > ABYSS.SPACE_RANGE) { log('超出空间构筑范围。', 'bad'); return; }
  if (lowerConnected(L.plat, toId)) { log('两平台间已有通道。', 'bad'); return; }
  if (!spend(1)) return;
  L.edges.push({ a: Math.min(L.plat, toId), b: Math.max(L.plat, toId), broken: false, built: true });
  spaceDone(L, `构筑通道：平台 #${L.plat} ↔ #${toId} 新通道成形（1 AP）。`);
}

/* 中档：选择平台并在固定圆内任意改变位置，相连通道随平台一起动（2 AP） */
function spaceMoveDo(id, wx, wy) {
  const L = S.lower, plat = lowerPlat(id);
  if (Math.hypot(wx - plat.x, wy - plat.y) > ABYSS.SPACE_RANGE) { log('新位置超出固定圆范围。', 'bad'); return; }
  wx = Math.min(60, Math.max(0.3, wx)); wy = Math.min(7, Math.max(0.3, wy));
  if (L.platforms.some(q => q.id !== id && Math.hypot(q.x - wx, q.y - wy) < 1.2)) { log('新位置与其他平台过近。', 'bad'); return; }
  if (!spend(2)) return;
  plat.x = wx; plat.y = wy;
  spaceDone(L, `移动平台：#${id} 迁至新位置，相连通道随之一并移动（2 AP）。`);
}

/* 高档：选择两条不相交且不平行的通道，自动延长交叉生成新节点平台（3 AP） */
function spaceCrossDo(e1, e2) {
  const L = S.lower;
  if (e1 === e2) { log('需要选择两条不同的通道。', 'bad'); return; }
  const A1 = L.platforms[e1.a], B1 = L.platforms[e1.b];
  const A2 = L.platforms[e2.a], B2 = L.platforms[e2.b];
  const den = (B1.x - A1.x) * (B2.y - A2.y) - (B1.y - A1.y) * (B2.x - A2.x);
  if (Math.abs(den) < 1e-6) { log('两条通道互相平行，无法交叉。', 'bad'); return; }
  const t = ((A2.x - A1.x) * (B2.y - A2.y) - (A2.y - A1.y) * (B2.x - A2.x)) / den;
  const x = A1.x + t * (B1.x - A1.x), y = A1.y + t * (B1.y - A1.y);
  if (x < 0.3 || y < 0.3 || y > 7 || x > 60) { log('延长线交点超出深渊范围。', 'bad'); return; }
  if (L.platforms.some(q => Math.hypot(q.x - x, q.y - y) < 0.8)) { log('交点与现有平台过近。', 'bad'); return; }
  if (!spend(3)) return;
  const id = L.platforms.length;
  L.platforms.push({ id, x, y, tribe: 0, reward: 0, treasure: false, seen: true, injected: false });
  L.edges = L.edges.filter(e => e !== e1 && e !== e2);
  const add = (a, b) => L.edges.push({ a: Math.min(a, b), b: Math.max(a, b), broken: false, built: true });
  add(e1.a, id); add(e1.b, id); add(e2.a, id); add(e2.b, id);
  spaceDone(L, `延长交叉：两条通道在交汇点汇聚，新平台 #${id} 成形并四向接通（3 AP）。`);
}

/* 屏幕坐标 → 世界坐标（逆投影） */
function unproj(mx, my) {
  const y = (my - OY) / (PROJ_DY * T);
  const x = (mx - OX) / T - y * PROJ_DX;
  return [x, y];
}
function pointSegDist(px, py, A, B) {
  const dx = B[0] - A[0], dy = B[1] - A[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - A[0]) * dx + (py - A[1]) * dy) / l2));
  return Math.hypot(px - (A[0] + t * dx), py - (A[1] + t * dy));
}
function nearestEdge(mx, my) {
  const L = S.lower;
  let best = null, bd = Infinity;
  for (const e of L.edges) {
    if (e.broken) continue;
    const A = proj(L.platforms[e.a].x, L.platforms[e.a].y);
    const B = proj(L.platforms[e.b].x, L.platforms[e.b].y);
    const d = pointSegDist(mx, my, A, B);
    if (d < bd) { bd = d; best = e; }
  }
  return bd <= 9 ? best : null;   // 9px 容差
}

function lowerEndDay() {
  const L = S.lower;
  // 怨气衰减与消散
  if (!L.battledToday) L.rage = Math.max(0, L.rage - ABYSS.RAGE_DECAY);
  L.battledToday = false;
  if (L.rage < 10) {
    const loss = Math.ceil(L.army * 0.05);
    L.army -= loss;
    log(`怨气过低，怨魂开始消散：-${loss}（现 ${L.army}）。`, 'bad');
  }
  // 叛变（文档阈值：≥90%→50%概率10%；≥80%→20%概率5%；≥70%→10%概率3%）
  const roll = L.rage >= 90 ? [0.5, 0.10] : L.rage >= 80 ? [0.2, 0.05] : L.rage >= 70 ? [0.1, 0.03] : null;
  if (roll && Math.random() < roll[0]) {
    const defect = Math.max(1, Math.floor(L.army * roll[1]));
    log(`怨气冲天，${defect} 名怨魂叛变！`, 'bad');
    L.army -= defect;
    soulBattle(defect, '叛变军团', () => {
      log('叛军被镇压（损失不予返还）。');
    }, () => {
      defeat('暴君末路', '高涨的怨气引爆了大规模叛变，你被自己的军队淹没在地底深渊。');
      return;
    });
    if (S.over) return;
  }
  L.day++;
  if (L.day > ABYSS.MAX_DAY) {
    log('时限已到，深渊将你挤回了地面！', 'bad');
    exitAbyss(true);
    return;
  }
  // 深渊日结：主帅日技刷新（无技能点——外界天数冻结）；筹策按深渊天数计
  const apBonus = !isCmdr('xuan') || S.skills.a === 0 ? 0
    : S.skills.a >= 2 ? 1 : (L.day % 2 === 0 ? 1 : 0);
  S.ap = CONFIG.AP_PER_DAY + apBonus;
  S.freeMoves = isCmdr('bai') ? S.skills.a : 0;
  S.freeStrike = (isCmdr('yan') && S.skills.b >= 2) ? 1 : 0;
  S.duelUsed = false;
  S.freeWarp = (isCmdr('xuan') && S.skills.b >= 3) ? 1 : 0;
  S.escapeUsed = false;
  log(`—— 深渊第 ${L.day}/${ABYSS.MAX_DAY} 天（外界第 ${S.day} 天冻结中）——`, 'day');
}

function exitAbyss(forced) {
  const L = S.lower;
  // 可带出兵力 = 征服部落兵 × (1 - 怨气/100)（文档：怨气满带出为 0）
  const takeout = Math.max(0, Math.floor(L.conquered * (1 - L.rage / 100)));
  if (takeout > 0) {
    // 部落兵按固定比 5:3:1:1 分配（剑/盾/龙/投）
    const sw = Math.round(takeout * 0.5), sh = Math.round(takeout * 0.3), dr = Math.round(takeout * 0.1);
    const bo = Math.max(0, takeout - sw - sh - dr);
    S.player.sword += sw; S.player.shield += sh; S.player.dragoon += dr; S.player.bomber += bo;
    log(`部落兵整编：剑客 +${sw}、盾兵 +${sh}、龙骑士 +${dr}、投弹手 +${bo}。`, 'good');
  }
  log(`离开深渊：征服 ${L.conquered} 部落兵，带出 ${takeout}（怨气 ${Math.round(L.rage)}%）。${forced ? '（强制）' : ''}`, takeout ? 'good' : 'bad');

  // 地面时间流逝：敌军向甬道出口围堵（文档：后几次进入敌人会追击你）
  S.day += L.outsideDays;
  log(`地面已过去 ${L.outsideDays} 天（现第 ${S.day} 天）。`, 'day');
  for (let i = 0; i < L.outsideDays; i++) moveEnemiesToward(S.returnRoom.x, S.returnRoom.y);

  S.player.x = S.returnRoom.x;
  S.player.y = S.returnRoom.y;
  S.selected = room(S.returnRoom.x, S.returnRoom.y);
  S.lower = null;
  S.layer = 'mid';
  S.ap = CONFIG.AP_PER_DAY;
  S.pendingEdge = null;
  S.pendingCell = null;
  S.spaceSel = null;
  pushAnim({ kind: 'warp', mode: 'surface', dest: 'mid', dur: 950 });
  startAnims();
  buildActionPanel();
  log('你回到了「大地之殇」。');
  resolveRoomBattles(); // 堵在出口的敌军会立即接战
}

/* 部落模型：0 獠牙兽人 / 1 蛛群 / 2 石灵 */
function drawTribe(x, y, sc, kind) {
  ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
  ctx.fillStyle = 'rgba(10,6,16,.35)';
  ctx.beginPath(); ctx.ellipse(0, 1, 8, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  if (kind === 0) {
    // 獠牙兽人：暗红壮汉 + 白獠牙 + 肩刺
    ctx.fillStyle = '#7e2a20';
    ctx.fillRect(-4.5, -12, 9, 12);
    ctx.fillStyle = '#a03a2c';
    ctx.fillRect(-5.5, -16, 11, 5);
    ctx.fillStyle = '#e0a080';
    ctx.beginPath(); ctx.arc(0, -19, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a1f18';
    ctx.beginPath(); ctx.arc(0, -20, 4.4, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#f0ead0';
    ctx.beginPath(); ctx.moveTo(-3, -17); ctx.lineTo(-2.2, -14.5); ctx.lineTo(-1.2, -17); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(3, -17); ctx.lineTo(2.2, -14.5); ctx.lineTo(1.2, -17); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-5.5, -16); ctx.lineTo(-8.5, -19); ctx.lineTo(-5, -13); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(5.5, -16); ctx.lineTo(8.5, -19); ctx.lineTo(5, -13); ctx.closePath(); ctx.fill();
  } else if (kind === 1) {
    // 蛛群：暗紫圆腹 + 八条腿 + 亮眼
    ctx.fillStyle = '#3a2a4a';
    ctx.beginPath(); ctx.arc(0, -7, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -13, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2a1f38'; ctx.lineWidth = 1.4;
    for (const [sx, sy, ex, ey] of [[-4, -8, -9, -14], [-5, -6, -10, -8], [-4, -4, -9, -2], [4, -8, 9, -14], [5, -6, 10, -8], [4, -4, 9, -2]]) {
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    }
    ctx.fillStyle = '#e04a3a';
    ctx.beginPath(); ctx.arc(-1.3, -13.5, 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1.3, -13.5, 0.9, 0, Math.PI * 2); ctx.fill();
  } else {
    // 石灵：层叠岩块 + 苔纹 + 独眼
    ctx.fillStyle = '#6a625a';
    ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-4, -7); ctx.lineTo(4, -7); ctx.lineTo(5, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7a7268';
    ctx.beginPath(); ctx.moveTo(-3.5, -7); ctx.lineTo(-2.5, -13); ctx.lineTo(2.5, -13); ctx.lineTo(3.5, -7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a8278';
    ctx.beginPath(); ctx.arc(0, -15.5, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a7a3f';
    ctx.fillRect(-4.5, -4, 2.5, 1.5);
    ctx.fillStyle = '#c9e8f0';
    ctx.beginPath(); ctx.arc(0, -15.5, 1.1, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/* ---------------- 下层 2.5D 渲染 ---------------- */
function drawAbyssMap() {
  const L = S.lower;
  // 相机：覆盖当前平台 + 所有相连平台（相邻平台永远可点，缩放随需要自适应）
  const cur0 = lowerPlat(L.plat);
  let minX = cur0.x, maxX = cur0.x, minY = cur0.y, maxY = cur0.y;
  for (const p of L.platforms) {
    if (!lowerConnected(L.plat, p.id)) continue;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const needW = (maxX - minX) + 3.5, needH = (maxY - minY) * PROJ_DY + 2;
  T = Math.min(VW / 7.5, VH / 4.2, VW / needW, VH / needH);
  const ccx = (minX + maxX) / 2, ccy = (minY + maxY) / 2;
  OX = VW * 0.44 - (ccx + ccy * PROJ_DX) * T;
  OY = VH * 0.42 - ccy * PROJ_DY * T + 20;

  // 深渊背景：死亡细胞式青紫深渊（渐变 → 雾带 → 锁链 → 亡国废墟 → 光源 → 荧光 → 浮尘 → 余烬 → 暗角）
  const bg = ctx.createLinearGradient(0, 0, VW * 0.25, VH);
  bg.addColorStop(0, '#261c42'); bg.addColorStop(0.55, '#1a1429'); bg.addColorStop(1, '#0b0e1e');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, VW, VH);
  // 横向雾带（三层视差，缓速漂移）
  for (const band of [{ y: 0.22, p: 0.05, a: 0.05 }, { y: 0.52, p: 0.1, a: 0.07 }, { y: 0.82, p: 0.16, a: 0.09 }]) {
    const off = (OX * band.p) % (VW * 1.4);
    for (let i = -1; i < 4; i++) {
      const bx = i * VW * 0.5 - off + VW * 0.2;
      const g = ctx.createRadialGradient(bx, VH * band.y, 0, bx, VH * band.y, VW * 0.42);
      g.addColorStop(0, `rgba(96,76,150,${band.a})`);
      g.addColorStop(1, 'rgba(96,76,150,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(bx, VH * band.y, VW * 0.42, VH * 0.1, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 洞顶垂下的锁链（死亡细胞标志元素，带链节与断口）
  {
    let cs2 = 2077;
    const crnd2 = () => (cs2 = (cs2 * 9301 + 49297) % 233280) / 233280;
    const coff = (OX * 0.18) % 260;
    for (let x = -260; x < VW + 260; x += 260) {
      const bx = x - coff + crnd2() * 60;
      const links = 6 + Math.floor(crnd2() * 14);
      const sway = (crnd2() - 0.5) * 14;
      for (let i = 0; i < links; i++) {
        const ly = i * 9, lx = bx + sway * (i / links);
        ctx.fillStyle = i === links - 1 && crnd2() < 0.5 ? 'rgba(90,70,130,.55)' : 'rgba(50,40,75,.8)';
        ctx.beginPath(); ctx.ellipse(lx, ly, 2.2, 3.4, 0, 0, Math.PI * 2); ctx.fill();
      }
      // 链尾配重/钩
      ctx.fillStyle = 'rgba(60,48,88,.7)';
      ctx.fillRect(bx + sway - 2, links * 9, 4, 7);
    }
  }
  // 底部怨气雾（堕落之地的腐败瘴气）
  {
    let ms = 555;
    const mrnd = () => (ms = (ms * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 9; i++) {
      const x = mrnd() * VW, y = VH * (0.6 + mrnd() * 0.38), r = 120 + mrnd() * 200;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const hue = mrnd() < 0.6 ? '110,50,140' : '140,40,80';
      g.addColorStop(0, `rgba(${hue},.13)`); g.addColorStop(1, `rgba(${hue},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 亡国废墟剪影（断柱/拱门/残碑，双层视差，高度错落）
  for (const layer of [
    { par: 0.12, c: '#1c1530', sp: 260, seed: 4242, yBase: 0.8, yVar: 0.28, scale: 1.35 },
    { par: 0.3, c: '#120c20', sp: 200, seed: 8888, yBase: 0.9, yVar: 0.18, scale: 0.95 },
  ]) {
    let s = layer.seed;
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    const off = (OX * layer.par) % layer.sp;
    for (let x = -layer.sp; x < VW + layer.sp; x += layer.sp) {
      const kind = rnd(), w = (20 + rnd() * 18) * layer.scale, h = (90 + rnd() * 130) * layer.scale;
      const bx = x - off, by = VH * (layer.yBase + rnd() * layer.yVar) - (OY * layer.par * 0.3 % 60);
      ctx.fillStyle = layer.c;
      // 轮廓光（生物荧光的边缘反光，让废墟读出结构）
      ctx.strokeStyle = `rgba(135,105,210,${0.14 + layer.par * 0.25})`;
      ctx.lineWidth = 1.2;
      if (kind < 0.42) {
        // 断柱（柱身 + 柱头，顶端参差）
        ctx.fillRect(bx, by - h * 0.7, w, h * 0.7);
        ctx.fillRect(bx - w * 0.25, by - h * 0.7 - w * 0.5, w * 1.5, w * 0.5);
        ctx.beginPath();
        ctx.moveTo(bx, by - h * 0.7);
        ctx.lineTo(bx + w * 0.4, by - h * 0.7 - w * 0.5);
        ctx.lineTo(bx + w * 0.6, by - h * 0.7);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(bx - w * 0.25, by - h * 0.7 - w * 0.5);
        ctx.lineTo(bx + w * 1.25, by - h * 0.7 - w * 0.5);
        ctx.stroke();
      } else if (kind < 0.78) {
        // 残拱门（双柱 + 断拱）
        const gap = w * 1.8;
        ctx.fillRect(bx, by - h * 0.75, w, h * 0.75);
        ctx.fillRect(bx + gap, by - h * 0.65, w, h * 0.65);
        ctx.beginPath();
        ctx.moveTo(bx + w * 0.5, by - h * 0.75);
        ctx.quadraticCurveTo(bx + gap / 2 + w / 2, by - h * 1.15, bx + gap + w * 0.5, by - h * 0.65);
        ctx.lineTo(bx + gap + w * 0.5, by - h * 0.52);
        ctx.quadraticCurveTo(bx + gap / 2 + w / 2, by - h * 0.95, bx + w * 0.5, by - h * 0.62);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(bx + w * 0.5, by - h * 0.75);
        ctx.quadraticCurveTo(bx + gap / 2 + w / 2, by - h * 1.15, bx + gap + w * 0.5, by - h * 0.65);
        ctx.stroke();
      } else {
        // 残碑/断剑
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + w * 0.3, by - h * 0.9);
        ctx.lineTo(bx + w * 0.5, by - h * 0.9);
        ctx.lineTo(bx + w * 0.7, by - h * 0.55);
        ctx.lineTo(bx + w * 0.6, by);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(bx + w * 0.3, by - h * 0.9);
        ctx.lineTo(bx + w * 0.5, by - h * 0.9);
        ctx.stroke();
      }
    }
  }
  // 光源点：火盆暖光 + 青晶冷光（世界坐标，随相机移动）
  {
    let ls = 31415;
    const lrnd = () => (ls = (ls * 9301 + 49297) % 233280) / 233280;
    const spots = [];
    for (let i = 0; i < 5; i++) {
      const p = L.platforms[Math.floor(lrnd() * L.platforms.length)];
      spots.push({ x: p.x + (lrnd() - 0.5) * 0.8, y: p.y - 0.35, warm: true });
    }
    for (let i = 0; i < 4; i++)
      spots.push({ x: lrnd() * 14, y: 0.5 + lrnd() * 6, warm: false });
    for (const s of spots) {
      const [sx, sy] = proj(s.x, s.y);
      const r = s.warm ? 70 : 55;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      if (s.warm) {
        g.addColorStop(0, 'rgba(255,160,70,.22)');
        g.addColorStop(0.4, 'rgba(220,110,50,.10)');
        g.addColorStop(1, 'rgba(220,110,50,0)');
      } else {
        g.addColorStop(0, 'rgba(90,210,210,.18)');
        g.addColorStop(0.4, 'rgba(60,160,190,.08)');
        g.addColorStop(1, 'rgba(60,160,190,0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
      // 光核
      ctx.fillStyle = s.warm ? 'rgba(255,200,120,.85)' : 'rgba(160,240,240,.7)';
      ctx.beginPath(); ctx.arc(sx, sy, s.warm ? 2.4 : 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  let vs = 777;
  const vrnd = () => (vs = (vs * 9301 + 49297) % 233280) / 233280;
  const parX = (OX % 400) * 0.15, parY = (OY % 300) * 0.1;
  for (let i = 0; i < 6; i++) {
    const x0 = vrnd() * VW, y0 = vrnd() * VH, len = 60 + vrnd() * 140, ang = vrnd() * Math.PI;
    const hue = vrnd() < 0.5 ? '120,90,200' : '70,170,190';
    ctx.strokeStyle = `rgba(${hue},${0.05 + vrnd() * 0.06})`; ctx.lineWidth = 1.5 + vrnd() * 2;
    ctx.beginPath();
    ctx.moveTo(x0 - parX, y0 - parY);
    ctx.quadraticCurveTo(x0 + Math.cos(ang) * len * 0.5 - parX, y0 + Math.sin(ang) * len * 0.5 - parY + (vrnd() - 0.5) * 40,
      x0 + Math.cos(ang) * len - parX, y0 + Math.sin(ang) * len - parY);
    ctx.stroke();
  }
  // 顶部钟乳石剪影（远景更亮一层、近景更暗一层）
  for (const layer of [{ c: '#1a1426', h: 0.5, sp: 110 }, { c: '#0d0a15', h: 0.85, sp: 75 }]) {
    let ss = 31 + layer.sp;
    const srnd = () => (ss = (ss * 9301 + 49297) % 233280) / 233280;
    for (let x = -layer.sp; x < VW + layer.sp; x += layer.sp) {
      const w = 26 + srnd() * 40, h = (30 + srnd() * 70) * layer.h;
      const ox = x - (OX % layer.sp) * layer.h;
      ctx.fillStyle = layer.c;
      ctx.beginPath(); ctx.moveTo(ox, 0); ctx.lineTo(ox + w / 2, h); ctx.lineTo(ox + w, 0); ctx.closePath(); ctx.fill();
    }
  }
  // 底部石笋剪影
  {
    let ss = 53;
    const srnd = () => (ss = (ss * 9301 + 49297) % 233280) / 233280;
    for (let x = -90; x < VW + 90; x += 90) {
      const w = 30 + srnd() * 50, h = 24 + srnd() * 46;
      const ox = x - (OX % 90) * 0.6;
      ctx.fillStyle = '#0e0b17';
      ctx.beginPath(); ctx.moveTo(ox, VH); ctx.lineTo(ox + w / 2, VH - h); ctx.lineTo(ox + w, VH); ctx.closePath(); ctx.fill();
    }
  }
  // 浮尘（细尘）+ 发光孢子（带光晕）
  let ds = 99;
  const drnd = () => (ds = (ds * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(160,140,200,${0.05 + drnd() * 0.12})`;
    ctx.beginPath(); ctx.arc(drnd() * VW, drnd() * VH, 1 + drnd() * 2, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 10; i++) {
    const x = drnd() * VW, y = drnd() * VH, r = 2 + drnd() * 2.5;
    const hue = drnd() < 0.5 ? '140,120,230' : '90,200,210';
    ctx.fillStyle = `rgba(${hue},.10)`;
    ctx.beginPath(); ctx.arc(x, y, r * 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${hue},.5)`;
    ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, Math.PI * 2); ctx.fill();
  }
  // 怨气余烬（暗红微粒缓缓上升，随时间飘动）
  {
    const t = nowMs() / 1000;
    for (let i = 0; i < 40; i++) {
      const sd = ((i * 2654435761) % 1000) / 1000;
      const sd2 = ((i * 1597334677) % 1000) / 1000;
      const x = ((sd * 1.3 + t * 0.012 * (0.5 + sd2)) % 1.3 - 0.15) * VW;
      const y = VH - ((sd2 + t * 0.03 * (0.5 + sd)) % 1.15) * VH;
      const a = 0.15 + 0.25 * Math.abs(Math.sin(t * 1.5 + i * 1.7));
      ctx.fillStyle = `rgba(220,90,60,${a * 0.5})`;
      ctx.beginPath(); ctx.arc(x, y, 1.2 + sd * 1.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 四角暗角
  const vg = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.42, VW / 2, VH / 2, Math.max(VW, VH) * 0.75);
  vg.addColorStop(0, 'rgba(8,5,14,0)'); vg.addColorStop(1, 'rgba(8,5,14,.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);

  // 通道（先画，压在平台下）
  for (const e of L.edges) {
    const A = proj(L.platforms[e.a].x, L.platforms[e.a].y);
    const B = proj(L.platforms[e.b].x, L.platforms[e.b].y);
    if (e.broken) {
      ctx.strokeStyle = 'rgba(120,90,150,.35)'; ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = e.built ? '#8a6ae0' : '#5a4a78'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.strokeStyle = 'rgba(200,180,255,.25)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(A[0], A[1] - 2); ctx.lineTo(B[0], B[1] - 2); ctx.stroke();
    }
  }

  const cur = lowerPlat(L.plat);
  const sorted = L.platforms.slice().sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    const [cx, cy] = proj(p.x, p.y);
    // 纵深：远处（上方）平台更小更暗，近处更大更亮（平台加大以容纳部队）
    const depth = Math.min(1, Math.max(0, (p.y - 0.4) / 6.2));
    const dk = 0.8 + 0.3 * depth;
    const rx = T * 0.66 * dk, ry = T * 0.27 * dk;
    // 台体侧面
    ctx.beginPath();
    ctx.ellipse(cx, cy + T * 0.13 * dk, rx, ry, 0, 0, Math.PI);
    ctx.lineTo(cx - rx, cy);
    ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fillStyle = '#4a4058'; ctx.fill();
    // 台面（岩石，提亮 + 顶部轮廓光）
    const g = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
    g.addColorStop(0, '#a89ec2'); g.addColorStop(1, '#6e6684');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(215,205,245,.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    // 远景压暗（纵深氛围，减轻）
    if (depth < 0.85) {
      ctx.fillStyle = `rgba(18,14,30,${(0.85 - depth) * 0.28})`;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }

    // 高亮：当前 / 可达 / 空间波动目标
    const pc = S.pendingCell;
    const inRange = platDist(cur, p) <= ABYSS.SPACE_RANGE;
    if (p.id === L.plat) {
      ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 4, ry + 3, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (!S.over && pc === 'space-build' && inRange && !lowerConnected(L.plat, p.id)) {
      ctx.strokeStyle = 'rgba(217,123,58,.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 3, ry + 2, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (!S.over && pc === 'space-move'
      && ((S.spaceSel.plat === null && p.id !== L.plat && inRange) || S.spaceSel.plat === p.id)) {
      ctx.strokeStyle = 'rgba(217,123,58,.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 3, ry + 2, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (!S.over && !pc && lowerConnected(L.plat, p.id) && S.ap >= 1) {
      ctx.strokeStyle = 'rgba(140,120,220,.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 3, ry + 2, 0, 0, Math.PI * 2); ctx.stroke();
    }

    // 标记
    ctx.textAlign = 'center';
    let my = cy - ry * 0.5;
    if (p.tribe > 0) {
      // 部落实体模型（按类型与数量：≤15 一个 / ≤25 两个 / >25 三个）
      const nT = p.tribe > 25 ? 3 : p.tribe > 15 ? 2 : 1;
      const spread = rx * 0.24;
      for (let ti = 0; ti < nT; ti++)
        drawTribe(cx + (ti - (nT - 1) / 2) * spread - rx * 0.06, cy + ry * 0.15, T / 115, p.tribeKind);
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#e8a0a0';
      ctx.fillText(`${p.tribe}`, cx + (nT - 1) / 2 * spread + rx * 0.14, cy + ry * 0.15);
      my += 13;
    }
    if (p.treasure) { ctx.font = '12px serif'; ctx.fillText('💰', cx, my + 4); my += 12; }
    ctx.font = '9px sans-serif'; ctx.fillStyle = 'rgba(200,190,220,.5)';
    ctx.fillText(`#${p.id}`, cx, cy + ry * 0.8);

    // 怨魂军团（当前平台，含移动动画偏移）
    if (p.id === L.plat && L.army > 0) {
      let ox = 0, oy = 0;
      const wa = anims.find(a => a.kind === 'walk-player');
      if (wa) [ox, oy] = walkOffset(wa);
      const [bcx, bcy] = proj(p.x + ox, p.y + oy);
      // 魂光
      ctx.fillStyle = 'rgba(160,200,255,.12)';
      ctx.beginPath(); ctx.ellipse(bcx, bcy + ry * 0.2, rx * 0.7, ry * 0.6, 0, 0, Math.PI * 2); ctx.fill();
      const n = Math.min(12, L.army);
      // 编队居中于台面（不再偏右下溢出）
      for (let i = 0; i < n; i++) {
        const col = i % 5, row = Math.floor(i / 5);
        drawSoldier(bcx - 0.32 * T + col * T * 0.16, bcy - 0.1 * T + row * T * 0.12, T / 95, 'sword');
      }
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#9fc2e8';
      const last = n - 1;
      ctx.fillText(String(L.army), bcx - 0.32 * T + (last % 5) * T * 0.16 + T * 0.12, bcy - 0.1 * T + Math.floor(last / 5) * T * 0.12);
    }
  }

  // 怨气条（左下）
  const bw = 180, bx = 14, by = VH - 34;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(bx - 4, by - 16, bw + 8, 34);
  ctx.font = '11px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#c9b8e8';
  ctx.fillText(`怨气 ${Math.round(L.rage)}%（带出比例 ${Math.max(0, 100 - Math.round(L.rage))}%）`, bx, by - 4);
  const rg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  rg.addColorStop(0, '#5a8fd0'); rg.addColorStop(0.6, '#c9a227'); rg.addColorStop(1, '#c0392b');
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(bx, by, bw, 8);
  ctx.fillStyle = rg; ctx.fillRect(bx, by, bw * Math.min(1, L.rage / 100), 8);
  // 天数与战果（右下）
  ctx.textAlign = 'right'; ctx.fillStyle = '#c9b8e8'; ctx.font = '11px sans-serif';
  ctx.fillText(`深渊第 ${L.day}/${ABYSS.MAX_DAY} 天　怨魂 ${L.army}　已征服 ${L.conquered}`, VW - 14, VH - 12);

  // 空间波动辅助：移动平台的固定圆 / 已选通道高亮
  if (S.pendingCell === 'space-move' && S.spaceSel && S.spaceSel.plat !== null) {
    const sp = lowerPlat(S.spaceSel.plat);
    const [scx, scy] = proj(sp.x, sp.y);
    ctx.strokeStyle = 'rgba(217,123,58,.5)'; ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.ellipse(scx, scy, ABYSS.SPACE_RANGE * T, ABYSS.SPACE_RANGE * PROJ_DY * T, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (S.pendingCell === 'space-cross' && S.spaceSel && S.spaceSel.edge) {
    const e = S.spaceSel.edge;
    const A = proj(L.platforms[e.a].x, L.platforms[e.a].y);
    const B = proj(L.platforms[e.b].x, L.platforms[e.b].y);
    ctx.strokeStyle = 'rgba(217,123,58,.9)'; ctx.lineWidth = 5;
    ctx.setLineDash([8, 5]);
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function abyssClick(mx, my) {
  const L = S.lower;
  const pc = S.pendingCell;
  // 高档·延长交叉：点选通道
  if (pc === 'space-cross') {
    const e = nearestEdge(mx, my);
    if (!e) return;
    if (!S.spaceSel.edge) {
      S.spaceSel.edge = e;
      log(`已选第一条通道（#${e.a} ↔ #${e.b}），再点击第二条不相交且不平行的通道。`);
      render();
    } else {
      spaceCrossDo(S.spaceSel.edge, e);
    }
    return;
  }
  // 找最近平台
  let best = null, bd = Infinity;
  for (const p of L.platforms) {
    const [cx, cy] = proj(p.x, p.y);
    const d = Math.hypot(mx - cx, my - cy) / (T * 0.5);
    if (d < bd) { bd = d; best = p; }
  }
  // 中档·移动平台：第二击落在空白处 = 新位置
  if (pc === 'space-move' && S.spaceSel.plat !== null && (!best || bd > 1.3)) {
    const [wx, wy] = unproj(mx, my);
    spaceMoveDo(S.spaceSel.plat, wx, wy);
    return;
  }
  if (!best || bd > 1.3) return;
  if (pc === 'space-build') {
    if (best.id !== L.plat) spaceBuildDo(best.id);
    return;
  }
  if (pc === 'space-move') {
    if (S.spaceSel.plat === null) {
      const cur = lowerPlat(L.plat);
      if (best.id === L.plat) { log('不能移动当前所在平台。', 'bad'); return; }
      if (platDist(cur, best) > ABYSS.SPACE_RANGE) { log('只能选择 4 格范围内的平台。', 'bad'); return; }
      S.spaceSel.plat = best.id;
      log(`已选平台 #${best.id}，点击固定圆内的新位置（再点「空间构筑」取消）。`);
      render();
    }
    return;
  }
  if (best.id === L.plat) return;
  // 疾风 Lv3·缩地：免费瞬移至任意已探索平台（无视通道）
  if (!lowerConnected(L.plat, best.id) && isCmdr('bai') && S.skills.a >= 3
    && S.freeMoves > 0 && best.seen) {
    S.freeMoves--;
    const fromP = lowerPlat(L.plat);
    pushAnim({ kind: 'walk-player', fx: fromP.x, fy: fromP.y, x: best.x, y: best.y, dur: 450 });
    startAnims();
    L.plat = best.id;
    log(`【疾风·缩地】踏碎虚空，瞬移至平台 #${best.id}。`, 'good');
    render();
    return;
  }
  lowerMove(best.id);
}

/* ---------------- 注册下层 UI ---------------- */
UI.lower = {
  name: '下层 · 地底深渊',
  buttons: [
    ['conquer', '征服部落 (2)'], ['tribute', '献宝议价 (0+宝藏)'], ['dig', '挖宝 (2)'],
    ['inject', '注怨入敌 (1)'],
    ['purify', '同化·净化 (1+宝藏)'],
    ['space', '空间构筑 (波动)'], ['abandon', '遣散怨魂 (0)'],
    ['exit', '返回地面 (0)'],
  ],
  can(act) {
    const L = S.lower;
    const p = lowerPlat(L.plat);
    switch (act) {
      case 'conquer': return p.tribe > 0;
      case 'tribute': return p.tribe > 0 && S.treasures.length > 0;
      case 'dig': return p.treasure;
      case 'inject': return p.tribe > 0 && !p.injected && L.rage >= 20;
      case 'purify': return S.treasures.length > 0;
      case 'space': return L.explorePts >= 3;
      case 'abandon': return !L.abandonUsed && L.army > 10;
      default: return true;
    }
  },
  objective() {
    const L = S.lower;
    return `下层：征服 👹部落 壮大收获（已征服 ${L.conquered}），怨气越低带出越多；${ABYSS.MAX_DAY} 天内主动返回，或被迫弹出。地面将流逝 ${L.outsideDays} 天！点击相连平台移动（1 点/段）。`;
  },
  info() {
    const L = S.lower;
    const p = lowerPlat(L.plat);
    const tags = [];
    if (p.tribe > 0) tags.push(`部落（${p.tribe}，征服可得 ${p.reward}）`);
    if (p.treasure) tags.push('宝藏');
    return `平台 #${p.id}　${tags.length ? tags.join(' · ') : '<span class="dim">空平台</span>'}<br>` +
      `怨魂军团 <b>${L.army}</b>（初始 ${L.initial}）　探索值 ${L.explorePts}/3<br>` +
      `怨气 <b>${Math.round(L.rage)}%</b>　已征服部落兵 ${L.conquered}`;
  },
  action: lowerAction,
  endDay: lowerEndDay,
  draw: drawAbyssMap,
  click: abyssClick,
};

/* ---------------- 下层简化说明 ----------------
 * 1. 进入军团 = 累计战死数（10~60），蓝色怨魂模型；战胜伤亡的 40% 英魂归还。
 * 2. 空间波动（3 探索值一次）怨气三档：低=4 格内构筑通道(1 AP)；
 *    中=4 格内移动平台位置、通道随动(2 AP)；高=选两条通道延长交叉成新节点(3 AP)。
 * 3. 部落战失败 = 有宝藏重置初始 / 无宝藏直接「暴君末路」。
 * 4. 狂暴：怨气 ≥70/80/90% 战力 ×1.2/×1.35/×1.5；叛变按文档阈值每日掷骰。
 * 5. 遣散怨魂：弃 10 怨魂 → 怨气 +8、统帅技能点 +1（每次下层限 1 次）。
 * 6. 返回时按外界流逝天数驱赶中层敌军围堵甬道出口。
 */
