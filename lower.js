'use strict';
/* =====================================================================
 * 下层「地底深渊」：平台 + 部落征服 + 怨气值 + 空间构筑
 * 依赖 game.js 的全局：CONFIG, S, UI, log, spend, gainTreasure,
 * TREASURE_POOL, moveEnemiesToward, resolveRoomBattles, buildActionPanel,
 * proj, poly, lerp2, drawSoldier, setView, T/OX/OY/VW/VH, defeat, render
 * ===================================================================== */

const ABYSS = {
  PLATFORMS: 40,
  W: 26, H: 12,           // 深渊可用范围（0.3~W, 0.3~H）；改方后通道方向丰富，交汇更易成立
  TRIBES: 11,             // 部落数（随平台数增加）
  TREASURES: 7,           // 宝藏数
  MAX_DAY: 12,            // 每次最多停留天数（硬上限，迫使规划路线、用空间构筑走近路）
  OUTSIDE_DAYS: [1, 3, 7],// 第 1/2/3 次进入，外界流逝天数（文档）
  SOUL_CAP: 60,           // 怨魂军团上限（由累计战死转化）
  SOUL_MIN: 10,
  SOUL_POWER: 2.2,
  GUIDE_MIN: 18,          // 深渊接引：入渊保底兵力（保证最弱部落 15 可征）
  SUMMON_N: 6,            // 唤魂一次召唤的怨魂数
  SUMMON_RAGE: 8,         // 唤魂一次的怨气代价
  RAGE_KILL: 8,           // 征服一个部落的怨气增量
  RAGE_ERODE: 2,          // 怨气侵蚀：滞留每日被动 +2（取代自然衰减；待得越久带出越少）
  RAGE_PURIFY: 20,        // 同化净化的怨气减少量
  REST_RAGE: 6,           // 台地休整：1 AP 降怨气（仅空平台、每台一次——逼你不断探索新台）
  SPACE_RANGE: 4,         // 空间构筑的最大距离
  ENTER_RAGE: 35,         // 进入时怨气（35：入渊即可用低档筑路，征服数次后自然升档）
  INJECT_AP: 2,           // 注怨入敌的行动点代价
  INJECT_MAX: 3,          // 每趟旅程注怨次数上限
  TRIBUTE_MAX: 2,         // 每趟旅程献宝议价次数上限（防垃圾宝无限换兵）
  MOVE_MAX: 3,            // 每趟旅程移动平台次数上限
  DOCK_RANGE: 2.2,        // 接驳：移动落点与其他平台小于此距离自动接新通道（世界坐标，y 轴视觉压缩 4 倍，别按画面估）
  SNAP_RANGE: 3.0,        // 拉断下限：移动后通道超过 max(原长×1.5, 3.0) 才绷断（增量式，原生长桥允许小挪）
  REBEL_MAX: 3,           // 场上叛军数量上限（防滚雪球）
  REBEL_GROW: 4,          // 叛军每存活一天吸收的游荡怨魂（放任不管会快速失控）
  REBEL_ERODE: 1,         // 每支叛军在场：每日额外怨气侵蚀（养虎为患具象化）
  WISPS: 7,               // 游荡魂火平台数（空平台的第三种身份：拾取）
  WISP_MIN: 2, WISP_MAX: 4,
  ECHOES: 2,              // 回声试炼平台数
  ECHO_SIZE: 30,          // 回声镜像规模
  ECHO_AP: 2,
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
    conquered: 0, day: 1, explorePts: 0,
    outsideDays: outside, hoverPlat: null, abandonUsed: false, injectUsed: 0, moveUsed: 0, tributeUsed: 0,
    rebels: [], rebelSeq: 0, capBonus: 0,
  };
  // 深渊接引（容错保底）：入渊兵力过少时，无主怨魂来投，保证最弱部落可征
  if (L.army < ABYSS.GUIDE_MIN) {
    L.army = ABYSS.GUIDE_MIN;
    log(`深渊接引：飘荡的无主怨魂被你的战旗吸引，军团补足至 ${ABYSS.GUIDE_MIN} 人。`, 'day');
  }
  if (S.spiritBless) { S.spiritBless = false; L.army += 10; log('【天恩·英灵祭奠】战死将士的英灵提前凝聚：初始怨魂 +10。', 'good'); }
  if (S.lightBless) { S.lightBless = false; L.rage = Math.max(0, L.rage - 15); log('【天恩·圣辉】圣辉涤荡：初始怨气 -15。', 'good'); }
  L.initial = L.army;

  // 40 个平台：簇状无向图（3×2 共 6 簇散布，簇内密连、簇间桥接；近方形版图，通道方向丰富）
  const centers = [];
  for (let gy = 0; gy < 2; gy++) for (let gx = 0; gx < 3; gx++) {
    centers.push([2.5 + gx * ((ABYSS.W - 5) / 2) + (Math.random() - 0.5) * 3,
                  Math.min(ABYSS.H - 0.5, 1.8 + gy * (ABYSS.H - 4.2) + (Math.random() - 0.5) * 2.5)]);
  }
  const nodes = [];
  centers.forEach((c, ci) => {
    const n = ci < 4 ? 7 : 6;   // 7×4+6×2 = 40
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 1.5;
      nodes.push({ x: Math.min(ABYSS.W - 0.1, Math.max(0.4, c[0] + Math.cos(a) * r * 1.2)),
                   y: Math.min(ABYSS.H - 0.1, Math.max(0.4, c[1] + Math.sin(a) * r * 1.2)), c: ci });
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
    for (const n of nodes) {
      n.x = Math.min(ABYSS.W - 0.1, Math.max(0.4, n.x));
      n.y = Math.min(ABYSS.H - 0.1, Math.max(0.4, n.y));
    }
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
  // 簇间桥接：每个簇与"最近的已在树上的簇"连 2 条（Prim 式，适配 2D 簇布局）
  for (let k = 1; k < centers.length; k++) {
    let parent = 0, pd = Infinity;
    for (let j = 0; j < k; j++) {
      const d = Math.hypot(centers[k][0] - centers[j][0], centers[k][1] - centers[j][1]);
      if (d < pd) { pd = d; parent = j; }
    }
    const pairs = [];
    nodes.forEach((a, ai) => { if (a.c !== k) return;
      nodes.forEach((b, bi) => { if (b.c !== parent) return;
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

  // 部落与宝藏（数量随平台规模）。部落每簇保底 1 个（任何路线都有肉吃），其余随机；均不在起点
  const setTribe = (p) => {
    p.tribe = 15 + Math.floor(Math.random() * 21); // 15~35
    p.reward = 8 + Math.floor(Math.random() * 7);  // 8~14
    p.tribeKind = Math.floor(Math.random() * 3);   // 部落类型：0 獠牙兽人 / 1 蛛群 / 2 石灵
  };
  const byCluster = new Map();
  for (const p of L.platforms) {
    if (p.id === 0) continue;
    const ci = nodes[p.id].c;
    if (!byCluster.has(ci)) byCluster.set(ci, []);
    byCluster.get(ci).push(p);
  }
  for (const ps of byCluster.values()) setTribe(ps.splice(Math.floor(Math.random() * ps.length), 1)[0]);
  const restPool = [];
  for (const ps of byCluster.values()) restPool.push(...ps);
  for (let i = byCluster.size; i < ABYSS.TRIBES && restPool.length; i++)
    setTribe(restPool.splice(Math.floor(Math.random() * restPool.length), 1)[0]);
  for (let i = 0; i < ABYSS.TREASURES && restPool.length; i++)
    restPool.splice(Math.floor(Math.random() * restPool.length), 1)[0].treasure = true;
  // 游荡魂火（空平台拾取点）与回声试炼台：都只落在无部落/无宝藏的空台上
  for (let i = 0; i < ABYSS.WISPS && restPool.length; i++) {
    const p = restPool.splice(Math.floor(Math.random() * restPool.length), 1)[0];
    p.wisp = ABYSS.WISP_MIN + Math.floor(Math.random() * (ABYSS.WISP_MAX - ABYSS.WISP_MIN + 1));
  }
  for (let i = 0; i < ABYSS.ECHOES && restPool.length; i++)
    restPool.splice(Math.floor(Math.random() * restPool.length), 1)[0].echo = true;

  log(`怨魂军团集结完毕：${L.army} 人（由 ${S.deadTotal} 累计战死转化，上限 ${ABYSS.SOUL_CAP}）。`);
  log(`本次最多停留 ${ABYSS.MAX_DAY} 天，滞留每日怨气 +${ABYSS.RAGE_ERODE}；返回时地面将流逝 ${outside} 天。怨气初始 ${L.rage}%。`);
}

function platDist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
/* 怨魂军团上限：回声试炼奖励可永久抬高（本趟旅程内） */
function soulCap() { return ABYSS.SOUL_CAP + (S.lower ? (S.lower.capBonus || 0) : 0); }
function lowerPlat(id) { return S.lower.platforms[id]; }
function lowerConnected(a, b) {
  return S.lower.edges.find(e => !e.broken &&
    ((e.a === a && e.b === b) || (e.a === b && e.b === a)));
}

/* 下层战斗：怨魂军团 vs 部落/叛军。战胜有伤亡，战死者英魂归还 40%（文档）
 * weak=注怨弱化（部落战力 ×0.6）；注怨期间怨魂战力 ×0.85
 * 狂暴：高怨气战力加成——≥70% ×1.2 / ≥80% ×1.35 / ≥90% ×1.5 */
function soulBattle(size, label, onWin, onLose, weak, tk) {
  const L = S.lower;
  const rageK = L.rage >= 90 ? 1.5 : L.rage >= 80 ? 1.35 : L.rage >= 70 ? 1.2 : 1;
  let pp = L.army * ABYSS.SOUL_POWER * rageK;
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
    pushAnim({ kind: 'soulclash', wx: cp.x, wy: cp.y, dur: 700, el: size, pl: net, tk: typeof tk === 'number' ? tk : -1 });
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
      const reward = p.reward;
      const weak = !!p.injected;
      p.injected = false;
      soulBattle(p.tribe, '本地部落', () => {
        L.conquered += reward;
        L.rage = Math.min(100, L.rage + ABYSS.RAGE_KILL);
        if (L.rebels.length) L.rebels.forEach(r => r.size++);   // 怨气波动滋养叛军
        log(`部落归顺：+${reward} 部落兵（待带出），怨气 +${ABYSS.RAGE_KILL}（现 ${Math.round(L.rage)}%）。`);
        p.tribe = 0;
        if (typeof tutorialEvent === 'function') tutorialEvent('conquer');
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
      }, weak, p.tribeKind);
      break;
    }
    case 'summon': {
      if (L.army >= soulCap()) { log('怨魂军团已达上限。', 'bad'); break; }
      if (L.rage >= 90) { log('怨气过盛（≥90%），无法引导更多怨魂——先净化或外注。', 'bad'); break; }
      if (!spend(1)) break;
      const n = Math.min(soulCap() - L.army, ABYSS.SUMMON_N);
      L.army += n;
      L.rage = Math.min(100, L.rage + ABYSS.SUMMON_RAGE);
      if (L.rebels.length) L.rebels.forEach(r => r.size++);   // 怨气波动滋养叛军
      pushFx(p.x, p.y, 'energy', `+${n}`);
      log(`唤魂：以 ${ABYSS.SUMMON_RAGE} 点怨气为引，${n} 名深渊游魂归附（军团 ${L.army}，怨气 ${Math.round(L.rage)}%）。`, 'day');
      break;
    }
    case 'inject': {
      if (!p.tribe) { log('本平台没有可注入怨气的部落。', 'bad'); break; }
      if (p.injected) { log('本部落已被注入怨气。', 'bad'); break; }
      if (L.injectUsed >= ABYSS.INJECT_MAX) { log(`本趟旅程的注怨次数已用尽（${ABYSS.INJECT_MAX} 次）。`, 'bad'); break; }
      if (L.rage < 20) { log('怨气不足 20，无法外注。', 'bad'); break; }
      if (!spend(ABYSS.INJECT_AP)) break;
      L.rage -= 15;
      L.injectUsed++;
      p.injected = true;
      pushFx(p.x, p.y, 'energy');
      log(`将 15 点怨气注入部落：其战力 ×0.6（征服时生效）。（本趟剩余注怨 ${ABYSS.INJECT_MAX - L.injectUsed} 次）`, 'day');
      break;
    }
    case 'tribute': {
      if (!p.tribe) { log('本平台没有可议价的部落。', 'bad'); break; }
      if (!S.treasures.length) { log('需要 1 件宝藏作为见面礼。', 'bad'); break; }
      if (L.tributeUsed >= ABYSS.TRIBUTE_MAX) { log(`本趟旅程的议价次数已用尽（${ABYSS.TRIBUTE_MAX} 次）——部落不再信任空手的承诺。`, 'bad'); break; }
      const t = S.treasures.shift();
      L.tributeUsed++;
      const gain = resBonus(Math.ceil(p.reward / 2));   // 玄璜·积贮：献宝换兵 +20%
      L.conquered += gain;
      p.tribe = 0;
      pushFx(p.x, p.y, 'coin', '+宝');
      log(`献宝议价：奉上【${t.name}】，部落让渡 ${gain} 兵（半数）——未动刀兵，怨气未增。（本趟剩余议价 ${ABYSS.TRIBUTE_MAX - L.tributeUsed} 次）`, 'good');
      if (typeof tutorialEvent === 'function') tutorialEvent('tribute');
      break;
    }
    case 'dig':
      if (!p.treasure) { log('本平台没有宝藏。', 'bad'); break; }
      if (!spend(2)) break;
      p.treasure = false;
      gainTreasure(ABYSS_POOL);
      break;
    case 'trial': {
      if (!p.echo) { log('本平台没有回声试炼。', 'bad'); break; }
      if (!spend(ABYSS.ECHO_AP)) break;
      soulBattle(ABYSS.ECHO_SIZE, '回声镜像（你自己的倒影）', () => {
        p.echo = false;
        L.capBonus = (L.capBonus || 0) + 10;
        L.rage = Math.max(0, L.rage - 10);
        log(`回声溃散，你战胜了昨天的自己：魂上限 +10（现 ${soulCap()}）、怨气 -10（现 ${Math.round(L.rage)}%）。`, 'good');
        pushFx(p.x, p.y, 'purify');
      }, () => {
        // 试炼失败：与部落战失败同规则（金蝉/宝藏护体/暴君末路）
        if (isCmdr('bai') && S.skills.b >= 3) {
          L.army = Math.max(1, Math.ceil(L.army * 0.1));
          log(`【金蝉·脱困】怨魂四散重聚——保留 10% 兵力（现 ${L.army}）。`, 'day');
        } else if (S.treasures.length) {
          L.army = L.initial;
          log('试炼失败！宝藏微光护住魂魄，军团被打回初始规模。', 'bad');
        } else {
          defeat('回声噬主', '你在回声试炼中败给了自己的倒影，怨魂军团被镜像吞噬殆尽。');
        }
      }, false);
      break;
    }
    case 'rest': {
      if (p.tribe || p.treasure) { log('只有空平台（无部落、无宝藏）才能休整——空台是深渊里的喘息之地。', 'bad'); break; }
      if (p.rested) { log('本平台的地气已被汲取过，换一座新台再休整。', 'bad'); break; }
      if (!spend(1)) break;
      p.rested = true;
      L.rage = Math.max(0, L.rage - ABYSS.REST_RAGE);
      pushFx(p.x, p.y, 'purify');
      log(`台地休整：怨魂静坐安息，怨气 -${ABYSS.REST_RAGE}（现 ${Math.round(L.rage)}%）。空台每台只能休整一次——想再降怨气，就去探索新台。`, 'good');
      break;
    }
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
      // 怨气三档：低=筑路 / 中=徙台 / 高=交汇（先查行动点，不足不进选择模式）
      const st0 = spaceTier(L);
      if (S.ap < st0.ap) { log(`行动点不足（波动·${st0.name} 需 ${st0.ap} 点）。`, 'bad'); noApFx(); break; }
      const tier = st0.key;
      S.pendingCell = 'space-' + tier;
      S.spaceSel = { plat: null, edge: null };
      if (typeof tutorialEvent === 'function') tutorialEvent('space');
      const hint = {
        build: '低档·筑路：点击 4 格内的目标平台，构筑新通道（1 AP）。',
        move: `中档·徙台：先点击 4 格内要移动的平台（可选自己，军团随之搬迁），再点击固定圆内的新位置；靠近不相连平台自动接驳，拉太长会绷断（2 AP，本趟剩 ${ABYSS.MOVE_MAX - L.moveUsed} 次）。`,
        cross: '高档·交汇：依次点击两条通道——延长线相交则生成十字新平台；平行或交点非法时自动在最近处搭桥（3 AP）。',
      }[tier];
      log(`空间波动就绪（怨气 ${Math.round(L.rage)}% · ${spaceTier(L).name}）：` + hint);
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
  if (!lowerConnected(L.plat, toId)) {
    // 区分"没有通道"与"通道断裂"，别再让玩家对着断线猜
    const edge = L.edges.find(e => (e.a === L.plat && e.b === toId) || (e.a === toId && e.b === L.plat));
    log(edge ? '这条通道已经断裂（暗红虚线 ✕），无法通行。' : '两个平台之间没有通道。', 'bad');
    return;
  }
  const mvEdge = L.edges.find(e => !e.broken
    && ((e.a === L.plat && e.b === toId) || (e.b === L.plat && e.a === toId)));
  if (mvEdge && mvEdge.free) log('穿台补连首段：免费通行。', 'good');
  else if (S.freeMoves > 0) { S.freeMoves--; log('【疾风】免费移动。', 'good'); }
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
  // 游荡魂火：到达即收编（不占行动点），超出军团上限的部分四散
  if (p.wisp) {
    const g = Math.min(p.wisp, Math.max(0, soulCap() - L.army));
    if (g > 0) {
      L.army += g;
      log(`游荡魂火归队：怨魂 +${g}${g < p.wisp ? `（军团已满，${p.wisp - g} 缕四散）` : ''}（现 ${L.army} 魂）。`, 'good');
      pushFx(p.x, p.y, 'energy', `+${g}`, 900);
    } else log('游荡魂火在你面前四散——军团已达上限，收不进来了。', 'bad');
    p.wisp = 0;
  }
  if (typeof tutorialEvent === 'function') tutorialEvent('lmove');
  // 撞上盘踞的叛军：立即开战
  const rb = L.rebels.find(r => r.plat === toId);
  if (rb && !S.over) {
    log(`你撞上了盘踞在此的叛军（×${rb.size}）！`, 'bad');
    rebelBattle(rb);
  }
  render();
}

/* 怨气三档：低=筑路 / 中=徙台 / 高=交汇 */
function spaceTier(L) {
  if (L.rage < 40) return { key: 'build', name: '筑路', ap: 1 };
  if (L.rage < 70) return { key: 'move', name: '徙台', ap: 2 };
  return { key: 'cross', name: '交汇', ap: 3 };
}

/* ---------------- 穿台接通 ----------------
 * 通道线穿过第三方平台 = 通道改道经过它：拆除原通道，换成 A→C→…→B 链——
 * 视觉上两条线在台点汇合（不留三线并行的乱象），被穿台就此接入网络。 */
function passThroughPts(ax, ay, bx, by, exA, exB) {
  const L = S.lower;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1) return [];
  const out = [];
  for (const q of L.platforms) {
    if (q.id === exA || q.id === exB) continue;
    const t = ((q.x - ax) * dx + (q.y - ay) * dy) / len2;
    if (t <= 0.05 || t >= 0.95) continue;
    const px = ax + t * dx - q.x, py = ay + t * dy - q.y;
    if (Math.hypot(px, py) < 0.55) out.push({ id: q.id, t });
  }
  return out.sort((p, q) => p.t - q.t).map(o => o.id);
}
function edgePassThrough(a, b) {
  const A = lowerPlat(a), B = lowerPlat(b);
  return passThroughPts(A.x, A.y, B.x, B.y, a, b);
}
function autoLinkPassThrough(a, b) {
  const L = S.lower;
  const pts = edgePassThrough(a, b);   // 已按沿线位置排序
  if (!pts.length) return [];
  // 拆原通道，换 A→C1→…→B 链（已有段不重复加）
  L.edges = L.edges.filter(e => !(e.a === Math.min(a, b) && e.b === Math.max(a, b)));
  const chain = [a, ...pts, b];
  for (let i = 0; i + 1 < chain.length; i++) {
    const x = chain[i], y = chain[i + 1];
    if (lowerConnected(x, y)) continue;
    L.edges.push({ a: Math.min(x, y), b: Math.max(x, y), broken: false, built: true });
  }
  // 穿台是地图造成的，不为难玩家：链式首段免费（A→C→…→B 全程仍只要 1 AP）
  const fe = L.edges.find(e => (e.a === Math.min(chain[0], chain[1]) && e.b === Math.max(chain[0], chain[1])));
  if (fe) fe.free = true;
  for (const cid of pts) pushFx(lowerPlat(cid).x, lowerPlat(cid).y, 'energy');
  return pts;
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
  const linked = autoLinkPassThrough(L.plat, toId);
  spaceDone(L, `构筑通道：平台 #${L.plat} ↔ #${toId} 新通道成形（1 AP）。`
    + (linked.length ? ` 通道穿台，顺势接通：${linked.map(c => '#' + c).join('、')}。` : ''));
  if (typeof tutorialEvent === 'function') tutorialEvent('space-build');
}

/* 中档：选择平台（可含自己所在的平台，军团随之搬迁）并在固定圆内任意改变位置；
 * 接驳：落点与原本不相连的平台距离 <DOCK_RANGE 时自动接新通道；
 * 拉断：移动后被拉伸超过 SNAP_RANGE 的原有通道绷断。每趟限 MOVE_MAX 次（2 AP） */
function spaceMoveDo(id, wx, wy) {
  const L = S.lower, plat = lowerPlat(id);
  if (L.moveUsed >= ABYSS.MOVE_MAX) { log(`本趟旅程的移动平台次数已用尽（${ABYSS.MOVE_MAX} 次）。`, 'bad'); return; }
  if (Math.hypot(wx - plat.x, wy - plat.y) > ABYSS.SPACE_RANGE) { log('新位置超出固定圆范围。', 'bad'); return; }
  wx = Math.min(ABYSS.W, Math.max(0.3, wx)); wy = Math.min(ABYSS.H, Math.max(0.3, wy));
  if (L.platforms.some(q => q.id !== id && Math.hypot(q.x - wx, q.y - wy) < 1.2)) { log('新位置与其他平台过近。', 'bad'); return; }
  if (!spend(2)) return;
  L.moveUsed++;
  const fx0 = plat.x, fy0 = plat.y;
  // 移动前记录各相连通道原长（拉断按增量判定：超过 max(原长×1.5, SNAP_RANGE) 才断）
  const preLen = new Map();
  for (const e of L.edges) {
    if (e.a !== id && e.b !== id) continue;
    const A = lowerPlat(e.a), B = lowerPlat(e.b);
    preLen.set(e, Math.hypot(A.x - B.x, A.y - B.y));
  }
  plat.x = wx; plat.y = wy;
  // 接驳：与原本不相连的平台靠得够近 → 自动接新通道
  const docked = [];
  for (const q of L.platforms) {
    if (q.id === id || lowerConnected(id, q.id)) continue;
    if (Math.hypot(q.x - wx, q.y - wy) < ABYSS.DOCK_RANGE) {
      docked.push(q.id);
      L.edges.push({ a: Math.min(id, q.id), b: Math.max(id, q.id), broken: false, built: true });
    }
  }
  // 拉断：移动后被过度拉伸的原有通道绷断（增量判定：与原长比，而非绝对长度）
  const snapped = [];
  L.edges = L.edges.filter(e => {
    if (e.a !== id && e.b !== id) return true;
    const A = lowerPlat(e.a), B = lowerPlat(e.b);
    const newLen = Math.hypot(A.x - B.x, A.y - B.y);
    if (newLen <= Math.max(ABYSS.SNAP_RANGE, (preLen.get(e) || 0) * 1.5)) return true;
    snapped.push({ other: e.a === id ? e.b : e.a, ox: B.x, oy: B.y, px: A.x, py: A.y });
    return false;
  });
  // 绷断动画：残线红光闪烁 + 火花（沿旧通道两端）
  for (const sn of snapped)
    pushAnim({ kind: 'snap', x1: sn.px, y1: sn.py, x2: sn.ox, y2: sn.oy, dur: 750 });
  // 穿台接通：移动后关联通道（含新接驳）穿过第三方平台的，顺势补连
  const linkedSet = new Set();
  for (const e of [...L.edges]) {
    if (e.broken || (e.a !== id && e.b !== id)) continue;
    for (const cid of autoLinkPassThrough(e.a, e.b)) linkedSet.add(cid);
  }
  let msg = `移动平台：#${id} 迁至新位置（2 AP，本趟剩余 ${ABYSS.MOVE_MAX - L.moveUsed} 次）。`;
  if (id === L.plat) msg += ' 军团随平台一并搬迁。';
  if (docked.length) msg += ` 接驳新通道：#${id} ↔ ${docked.map(q => '#' + q).join('、')}。`;
  if (linkedSet.size) msg += ` 通道穿台，顺势接通：${[...linkedSet].map(c => '#' + c).join('、')}。`;
  if (snapped.length) msg += ` 通道被拉断：${snapped.map(s => '#' + s.other).join('、')} 方向的连接绷断了。`;
  if (id === L.plat) pushAnim({ kind: 'walk-player', fx: fx0, fy: fy0, x: wx, y: wy, dur: 500 });
  spaceDone(L, msg);
  if (typeof tutorialEvent === 'function') tutorialEvent('space-move');
}

/* 两线段最近点对（Ericson 标准算法），搭桥兜底用 */
function segClosestPair(A, B, C, D) {
  const d1 = [B[0] - A[0], B[1] - A[1]], d2 = [D[0] - C[0], D[1] - C[1]], r = [A[0] - C[0], A[1] - C[1]];
  const a = d1[0] * d1[0] + d1[1] * d1[1], e = d2[0] * d2[0] + d2[1] * d2[1], f = d2[0] * r[0] + d2[1] * r[1];
  const c = d1[0] * r[0] + d1[1] * r[1], b = d1[0] * d2[0] + d1[1] * d2[1];
  const denom = a * e - b * b;
  let s = denom > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
  let t = e > 1e-9 ? (b * s + f) / e : 0;
  if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
  else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
  return [[A[0] + d1[0] * s, A[1] + d1[1] * s], [C[0] + d2[0] * t, C[1] + d2[1] * t]];
}

/* 交汇结果计算（无副作用）：{ x, y, bridge } 或 { error }。执行与预览共用 */
function crossOutcome(e1, e2) {
  const L = S.lower;
  const A1 = L.platforms[e1.a], B1 = L.platforms[e1.b];
  const A2 = L.platforms[e2.a], B2 = L.platforms[e2.b];
  let x, y, bridge = false;
  const den = (B1.x - A1.x) * (B2.y - A2.y) - (B1.y - A1.y) * (B2.x - A2.x);
  if (Math.abs(den) >= 1e-6) {
    const t = ((A2.x - A1.x) * (B2.y - A2.y) - (A2.y - A1.y) * (B2.x - A2.x)) / den;
    x = A1.x + t * (B1.x - A1.x); y = A1.y + t * (B1.y - A1.y);
    if (x < 0.3 || y < 0.3 || y > ABYSS.H || x > ABYSS.W
      || L.platforms.some(q => Math.hypot(q.x - x, q.y - y) < 1.25)) bridge = true;
  } else bridge = true;
  if (bridge) {
    const [P1, P2] = segClosestPair([A1.x, A1.y], [B1.x, B1.y], [A2.x, A2.y], [B2.x, B2.y]);
    const gap = Math.hypot(P2[0] - P1[0], P2[1] - P1[1]);
    if (gap > 5) return { error: '相距太远' };
    x = (P1[0] + P2[0]) / 2; y = (P1[1] + P2[1]) / 2;
    x = Math.min(ABYSS.W, Math.max(0.3, x)); y = Math.min(ABYSS.H, Math.max(0.3, y));
    if (L.platforms.some(q => Math.hypot(q.x - x, q.y - y) < 1.25)) return { error: '落点贴平台' };
  }
  return { x, y, bridge };
}

/* 高档：选择两条通道生成交叉节点平台（3 AP）。
 * 优先取延长线交点（X 形交叉）；平行/交点越界/交点贴平台时自动降级为「搭桥」：
 * 取两通道最近点对的中点建新台，两条通道改道接入——扁平地图上近水平通道居多，兜底保证可用。 */
function spaceCrossDo(e1, e2) {
  const L = S.lower;
  if (e1 === e2) { log('需要选择两条不同的通道。', 'bad'); return; }
  const oc = crossOutcome(e1, e2);
  if (oc.error) { log(oc.error === '相距太远' ? '两条通道相距太远，无法搭桥（需 5 格以内）。' : '搭桥点与现有平台过近，换一对通道。', 'bad'); return; }
  if (!spend(3)) return;
  const { x, y, bridge } = oc;
  const id = L.platforms.length;
  L.platforms.push({ id, x, y, tribe: 0, reward: 0, treasure: false, seen: true, injected: false });
  L.edges = L.edges.filter(e => e !== e1 && e !== e2);
  const add = (a, b) => L.edges.push({ a: Math.min(a, b), b: Math.max(a, b), broken: false, built: true });
  add(e1.a, id); add(e1.b, id); add(e2.a, id); add(e2.b, id);
  // 生成动画：四端通道向新平台生长 + 新平台光晕浮现（期间静态新平台/新边抑制显示）
  pushAnim({ kind: 'cross-birth', x, y, nid: id, dur: 900,
             ends: [e1.a, e1.b, e2.a, e2.b].map(pid => [L.platforms[pid].x, L.platforms[pid].y]) });
  // 穿台接通：四条新通道穿过第三方平台的，顺势补连
  const linkedSet = new Set();
  for (const [ea, eb] of [[e1.a, id], [e1.b, id], [e2.a, id], [e2.b, id]])
    for (const cid of autoLinkPassThrough(ea, eb)) linkedSet.add(cid);
  // 运镜：定住当前（选择阶段的全图）视角，让玩家看清通道汇聚生台，1.6s 后自动滑回玩家
  if (typeof camCinematic === 'function') camCinematic(1600);
  spaceDone(L, (linkedSet.size ? `通道穿台，顺势接通：${[...linkedSet].map(c => '#' + c).join('、')}。` : '') + (bridge
    ? `波动·交汇（搭桥）：两条通道在最近处改道，汇入新平台 #${id} 并四向接通（3 AP）。`
    : `波动·交汇：两条通道在交汇点汇聚，新平台 #${id} 成形并四向接通（3 AP）。`));
  if (typeof tutorialEvent === 'function') tutorialEvent('space-cross');
}

/* 屏幕坐标 → 世界坐标（逆投影） */
function unproj(mx, my) {
  // UCAM 已并入相机（camSet），此处无需逆变换——点击时的 OX/OY/T 即绘制时的有效值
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

/* ---------------- 叛军（怨气叛变的实体化） ----------------
 * 叛变怨魂不再当场结算，而是生成叛军单位盘踞在 1~2 步外的平台：
 * 每日成长 +REBEL_GROW 并向玩家逼近一段；唤魂/征服的怨气波动使其各 +1。
 * 追上玩家或玩家撞上它即开战；场上至多 REBEL_MAX 支（防滚雪球）。 */

/* 玩家平台的 BFS 距离表（沿未断裂通道） */
function lowerBfs(fromId) {
  const L = S.lower;
  const dist = { [fromId]: 0 };
  const q = [fromId];
  while (q.length) {
    const cur = q.shift();
    for (const e of L.edges) {
      if (e.broken) continue;
      const nb = e.a === cur ? e.b : e.b === cur ? e.a : null;
      if (nb === null || dist[nb] !== undefined) continue;
      dist[nb] = dist[cur] + 1; q.push(nb);
    }
  }
  return dist;
}

/* 叛军生成：随机落在距玩家 1~2 步的平台（取不到放宽到 3 步，再不行同平台） */
function spawnRebel(size) {
  const L = S.lower;
  const dist = lowerBfs(L.plat);
  const at = (d) => L.platforms.filter(p => dist[p.id] === d);
  let pool = at(1).concat(at(2));
  if (!pool.length) pool = at(3);
  if (!pool.length) pool = [lowerPlat(L.plat)];
  // 优先盘踞空平台（无部落/无宝藏）——让空台从"无信息"变成"有威胁"
  const empty = pool.filter(p => !p.tribe && !p.treasure);
  if (empty.length) pool = empty;
  const host = pool[Math.floor(Math.random() * pool.length)];
  const rb = { id: ++L.rebelSeq, plat: host.id, size };
  L.rebels.push(rb);
  pushFx(host.x, host.y, 'rebel', `叛 ${size}`, 1000);
  log(`怨气冲天，${size} 名怨魂倒戈！叛军在平台 #${host.id} 盘踞，正在吸收游荡怨魂壮大……`, 'bad');
  if (typeof tutorialEvent === 'function') tutorialEvent('rebel');
  return rb;
}

/* 叛军战斗（追上玩家或玩家撞上时）。胜=镇压（叛军抹除）；负=暴君末路 */
function rebelBattle(rb) {
  const L = S.lower;
  return soulBattle(rb.size, `叛军（倒戈怨魂 ×${rb.size}）`, () => {
    // 战胜后的抉择：招安（半数回队、怨气 +5）或 镇压（彻底消散、怨气 -5）
    showTravelEvent('ambush', '叛军溃败——如何处置？',
      `倒戈的 ${rb.size} 名怨魂跪伏在地，等待发落。<br>招安：半数归队（怨气 +5）　｜　镇压：魂核消散（怨气 -5）`,
      null, [
        { t: '招安（半数归队，怨气 +5）', cb: () => {
          L.rebels = L.rebels.filter(x => x !== rb);
          const g = Math.min(Math.ceil(rb.size / 2), Math.max(0, soulCap() - L.army));
          L.army += g; L.rage = Math.min(100, L.rage + 5);
          log(`招安：${g} 名倒戈者重回麾下（现 ${L.army} 魂），怨气 +5（现 ${Math.round(L.rage)}%）。`, 'good');
          if (typeof tutorialEvent === 'function') tutorialEvent('amnesty');
          render();
        } },
        { t: '镇压（怨气 -5）', cls: 'tev-alt', cb: () => {
          L.rebels = L.rebels.filter(x => x !== rb);
          L.rage = Math.max(0, L.rage - 5);
          log(`镇压：倒戈者的魂核彻底消散，怨气 -5（现 ${Math.round(L.rage)}%，叛军剩余 ${L.rebels.length} 支）。`, 'good');
          if (typeof tutorialEvent === 'function') tutorialEvent('amnesty');   // 教学认"处置"不认立场：招安/镇压都算结课
          render();
        } },
      ]);
  }, () => {
    defeat('暴君末路', '高涨的怨气引爆了叛变，你被自己倒戈的军队淹没在地底深渊。');
  });
}

/* 叛军阶段（每日）：成长 → 向玩家移动一段 → 追上即战 */
function rebelPhase() {
  const L = S.lower;
  if (!L.rebels.length) return;
  const dist = lowerBfs(L.plat);
  for (const rb of [...L.rebels]) {
    rb.size += ABYSS.REBEL_GROW;
    if (rb.plat === L.plat) {   // 已经咬着玩家：直接开战
      if (!rebelBattle(rb) || S.over) return;
      continue;
    }
    // 沿最短路向玩家逼近一段；被断桥所阻则原地徘徊
    const here = dist[rb.plat];
    if (here === undefined) continue;
    let next = null;
    for (const e of L.edges) {
      if (e.broken) continue;
      const nb = e.a === rb.plat ? e.b : e.b === rb.plat ? e.a : null;
      if (nb === null) continue;
      if (dist[nb] === here - 1) { next = nb; break; }
    }
    if (next === null) continue;
    rb.plat = next;
    // 逼近警告：明日将至，给玩家一天反应窗口
    if (dist[rb.plat] === 1)
      log(`⚠ 叛军已逼近到一步之外（平台 #${rb.plat}，×${rb.size}）——明日必有一战，或立刻绕行！`, 'bad');
    if (rb.plat === L.plat) {
      log(`叛军（×${rb.size}）追上了你！`, 'bad');
      if (!rebelBattle(rb) || S.over) return;
    }
  }
}

function lowerEndDay() {
  const L = S.lower;
  // 怨气侵蚀：滞留深渊每日被动 +2，且深渊中怨气不再自然衰减
  //（软压力：待得越久，可带出兵力越少；降怨气只能靠净化/注入敌军）
  L.rage = Math.min(100, L.rage + ABYSS.RAGE_ERODE);
  log(`深渊侵蚀着你的神志：怨气 +${ABYSS.RAGE_ERODE}（现 ${Math.round(L.rage)}%）。`, 'bad');
  if (L.rage < 10) {
    const loss = Math.ceil(L.army * 0.05);
    L.army -= loss;
    log(`怨气过低，怨魂开始消散：-${loss}（现 ${L.army}）。`, 'bad');
  }
  // 叛军在场每日额外侵蚀：每支 +1——叛军是你散出去的怨气，留着就是慢性失血
  if (L.rebels.length) {
    const extra = L.rebels.length * ABYSS.REBEL_ERODE;
    L.rage = Math.min(100, L.rage + extra);
    log(`叛军在外游荡，怨气共鸣：额外 +${extra}（现 ${Math.round(L.rage)}%）。`, 'bad');
  }
  // 叛军阶段：已有叛军成长并逼近（追上即战）
  rebelPhase();
  if (S.over) return;
  // 新叛变掷骰（实体化为叛军单位）：≥60%→5%/3%；≥70%→10%/3%；≥80%→20%/5%；≥90%→50%/10%
  // 场上已达 REBEL_MAX 支时，倒戈者并入现有叛军（不新增单位）
  const roll = L.rage >= 90 ? [0.5, 0.20] : L.rage >= 80 ? [0.2, 0.10]
             : L.rage >= 70 ? [0.1, 0.06] : L.rage >= 60 ? [0.05, 0.06] : null;
  if (roll && Math.random() < roll[0]) {
    const defect = Math.max(1, Math.floor(L.army * roll[1]));
    L.army -= defect;
    if (L.rebels.length >= ABYSS.REBEL_MAX) {
      const biggest = L.rebels.reduce((a, b) => (a.size >= b.size ? a : b));
      biggest.size += defect;
      log(`${defect} 名怨魂倒戈，汇入了平台 #${biggest.plat} 的叛军（×${biggest.size}）。`, 'bad');
    } else {
      spawnRebel(defect);
    }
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
  if (typeof ucamReset === 'function') ucamReset();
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
  if (typeof tutorialEvent === 'function') tutorialEvent('exit');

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
  pushAnim({ kind: 'warp', mode: 'surface', dest: 'mid', dur: 1700 });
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

/* 怨魂士兵：无腿飘浮的魂体——外层魂晕、半透明青白魂焰、兜帽黑洞脸、脉动发光双目、
 * 尾部飘带摆动、魂体呼吸明灭；浮动为两只异频慢波叠加（连续不僵硬） */
function drawWraith(ax, ay, sc, seed) {
  const t = nowMs();
  const bob = Math.sin(t / 520 + seed * 1.7) * 1.2;            // 慢速上下浮动（连续）
  const sway = Math.sin(t / 760 + seed * 2.3) * 0.7;           // 慢速左右漂移
  const breathe = 0.9 + 0.1 * Math.sin(t / 880 + seed * 3.1);  // 魂体呼吸明灭
  ctx.save();
  ctx.translate(ax + sway * sc, ay + bob * sc); ctx.scale(sc, sc);
  ctx.globalAlpha = breathe;
  // 外层魂晕
  const aura = ctx.createRadialGradient(0, -11, 1, 0, -11, 13);
  aura.addColorStop(0, 'rgba(150,210,250,.30)');
  aura.addColorStop(1, 'rgba(150,210,250,0)');
  ctx.fillStyle = aura;
  ctx.beginPath(); ctx.arc(0, -11, 13, 0, Math.PI * 2); ctx.fill();
  // 魂火（替代阴影）
  ctx.fillStyle = 'rgba(120,190,240,.22)';
  ctx.beginPath(); ctx.ellipse(0, 0.5, 6, 2, 0, 0, Math.PI * 2); ctx.fill();
  // 魂体：兜帽圆头向下渐细，尾部飘带随时间摆动
  const w1 = Math.sin(t / 300 + seed * 1.7) * 0.7;
  const w2 = Math.sin(t / 300 + seed * 1.7 + 1.2) * 0.7;
  const w3 = Math.sin(t / 300 + seed * 1.7 + 2.4) * 0.7;
  const body = ctx.createLinearGradient(0, -24, 0, 2);
  body.addColorStop(0, 'rgba(196,228,248,.92)');
  body.addColorStop(0.55, 'rgba(140,190,230,.72)');
  body.addColorStop(1, 'rgba(110,160,215,.22)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-5.5, -12);
  ctx.quadraticCurveTo(-6, -22, 0, -23.5);
  ctx.quadraticCurveTo(6, -22, 5.5, -12);
  ctx.quadraticCurveTo(5.2, -5, 3.5 + w1, 0);
  ctx.quadraticCurveTo(2.2 + w1 * 0.5, -3.5, 1.2 + w2, 0);
  ctx.quadraticCurveTo(0 + w2 * 0.5, -3.5, -1.2 + w3, 0);
  ctx.quadraticCurveTo(-2.2 + w3 * 0.5, -3.5, -3.5 + w2 * 0.5, 0);
  ctx.quadraticCurveTo(-5.2, -5, -5.5, -12);
  ctx.closePath(); ctx.fill();
  // 兜帽内阴影（脸部空洞）
  ctx.fillStyle = 'rgba(30,50,90,.55)';
  ctx.beginPath(); ctx.ellipse(0, -17, 3.4, 4, 0, 0, Math.PI * 2); ctx.fill();
  // 发光双目（脉动）
  const pulse = 0.75 + 0.25 * Math.sin(t / 430 + seed * 2.9);
  ctx.fillStyle = '#d8f4ff';
  ctx.shadowColor = '#9fdcff'; ctx.shadowBlur = 5 * pulse + 2;
  ctx.beginPath();
  ctx.arc(-1.4, -17.5, 0.85, 0, Math.PI * 2);
  ctx.arc(1.4, -17.5, 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* 叛军怨魂：倒戈者的暗红变体——黑红魂体、血色魂晕、倒竖怒目、头顶断戈 */
function drawRebelWraith(ax, ay, sc, seed) {
  const t = nowMs();
  const bob = Math.sin(t / 480 + seed * 1.9) * 1.4;            // 比怨魂更躁动
  const sway = Math.sin(t / 640 + seed * 2.7) * 0.9;
  const breathe = 0.85 + 0.15 * Math.sin(t / 700 + seed * 3.3);
  ctx.save();
  ctx.translate(ax + sway * sc, ay + bob * sc); ctx.scale(sc, sc);
  ctx.globalAlpha = breathe;
  // 血色魂晕
  const aura = ctx.createRadialGradient(0, -11, 1, 0, -11, 14);
  aura.addColorStop(0, 'rgba(220,60,50,.34)');
  aura.addColorStop(1, 'rgba(220,60,50,0)');
  ctx.fillStyle = aura;
  ctx.beginPath(); ctx.arc(0, -11, 14, 0, Math.PI * 2); ctx.fill();
  // 魂火（暗红）
  ctx.fillStyle = 'rgba(180,40,35,.28)';
  ctx.beginPath(); ctx.ellipse(0, 0.5, 6.5, 2.2, 0, 0, Math.PI * 2); ctx.fill();
  // 魂体：黑红渐变，尾部飘带更尖锐
  const w1 = Math.sin(t / 260 + seed * 1.9) * 0.9;
  const w2 = Math.sin(t / 260 + seed * 1.9 + 1.2) * 0.9;
  const w3 = Math.sin(t / 260 + seed * 1.9 + 2.4) * 0.9;
  const body = ctx.createLinearGradient(0, -24, 0, 2);
  body.addColorStop(0, 'rgba(60,20,26,.95)');
  body.addColorStop(0.55, 'rgba(120,30,32,.8)');
  body.addColorStop(1, 'rgba(160,50,45,.25)');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-5.5, -12);
  ctx.quadraticCurveTo(-6, -22, 0, -23.5);
  ctx.quadraticCurveTo(6, -22, 5.5, -12);
  ctx.quadraticCurveTo(5.2, -5, 3.5 + w1, 0.5);
  ctx.quadraticCurveTo(2.2 + w1 * 0.5, -3.5, 1.2 + w2, 0.5);
  ctx.quadraticCurveTo(0 + w2 * 0.5, -3.5, -1.2 + w3, 0.5);
  ctx.quadraticCurveTo(-2.2 + w3 * 0.5, -3.5, -3.5 + w2 * 0.5, 0.5);
  ctx.quadraticCurveTo(-5.2, -5, -5.5, -12);
  ctx.closePath(); ctx.fill();
  // 兜帽内阴影
  ctx.fillStyle = 'rgba(20,8,12,.7)';
  ctx.beginPath(); ctx.ellipse(0, -17, 3.4, 4, 0, 0, Math.PI * 2); ctx.fill();
  // 倒竖怒目（血光脉动）
  const pulse = 0.7 + 0.3 * Math.sin(t / 360 + seed * 2.9);
  ctx.strokeStyle = '#ff5a4a';
  ctx.shadowColor = '#ff3a2a'; ctx.shadowBlur = 5 * pulse + 2;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-2.5, -18.8); ctx.lineTo(-0.7, -17.4);   // 左目倒竖
  ctx.moveTo(2.5, -18.8); ctx.lineTo(0.7, -17.4);     // 右目倒竖
  ctx.stroke();
  ctx.shadowBlur = 0;
  // 头顶断戈（倒戈标志）
  ctx.strokeStyle = 'rgba(200,60,50,.85)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -23.5); ctx.lineTo(0, -27);
  ctx.moveTo(0, -27); ctx.lineTo(2.2, -25.4);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ---------------- 下层 2.5D 渲染 ---------------- */
function drawAbyssMap() {
  const L = S.lower;
  // 相机：覆盖当前平台 + 所有相连平台（相邻平台永远可点，缩放随需要自适应）
  const cur0 = lowerPlat(L.plat);
  let minX = cur0.x, maxX = cur0.x, minY = cur0.y, maxY = cur0.y;
  // 移动动画期间把出发平台也纳入取景，画面随部队平滑过渡
  const waCam = anims.find(a => a.kind === 'walk-player');
  if (waCam) {
    minX = Math.min(minX, waCam.fx); maxX = Math.max(maxX, waCam.fx);
    minY = Math.min(minY, waCam.fy); maxY = Math.max(maxY, waCam.fy);
  }
  for (const p of L.platforms) {
    if (!lowerConnected(L.plat, p.id)) continue;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  // 空间构筑选目标时临时拉远视野：构筑/移动纳入 4 格内平台，延长交叉纳入全图
  const pcCam = S.pendingCell;
  if (!S.over && pcCam && pcCam.startsWith('space')) {
    for (const p of L.platforms) {
      if (pcCam !== 'space-cross' && platDist(cur0, p) > ABYSS.SPACE_RANGE) continue;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  const needW = (maxX - minX) + 3.5, needH = (maxY - minY) * PROJ_DY + 2;
  const tT = Math.min(VW / 7.5, VH / 4.2, VW / needW, VH / needH);
  const ccx = (minX + maxX) / 2, ccy = (minY + maxY) / 2;
  camSet(VW * 0.44 - (ccx + ccy * PROJ_DX) * tT,
         VH * 0.42 - ccy * PROJ_DY * tT + 20, tT);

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
  const birth = anims.find(a => a.kind === 'cross-birth');   // 生成动画期间抑制新平台/新边的静态显示
  for (const e of L.edges) {
    if (birth && (e.a === birth.nid || e.b === birth.nid)) continue;
    const A = proj(L.platforms[e.a].x, L.platforms[e.a].y);
    const B = proj(L.platforms[e.b].x, L.platforms[e.b].y);
    if (e.broken) {
      // 断裂通道：暗红虚线 + 中点 ✕（与可通行通道一眼区分）
      ctx.strokeStyle = 'rgba(200,80,70,.5)'; ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.setLineDash([]);
      const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
      ctx.strokeStyle = 'rgba(220,100,85,.75)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mx - 5, my - 4); ctx.lineTo(mx + 5, my + 4);
      ctx.moveTo(mx + 5, my - 4); ctx.lineTo(mx - 5, my + 4);
      ctx.stroke();
    } else {
      ctx.strokeStyle = e.built ? '#8a6ae0' : '#5a4a78'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.strokeStyle = 'rgba(200,180,255,.25)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(A[0], A[1] - 2); ctx.lineTo(B[0], B[1] - 2); ctx.stroke();
    }
  }

  const cur = lowerPlat(L.plat);
  const bfsHome = L.rebels.length ? lowerBfs(L.plat) : null;   // 叛军临近平样本判定（每帧一次）
  const sorted = L.platforms.slice().sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    if (birth && p.id === birth.nid) continue;   // 生成动画期间由动画呈现
    const [cx, cy] = proj(p.x, p.y);
    // 纵深：远处（上方）平台更小更暗，近处更大更亮（平台加大以容纳部队）
    const depth = Math.min(1, Math.max(0, (p.y - 0.4) / (ABYSS.H - 1.4)));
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
      && ((S.spaceSel.plat === null && inRange) || S.spaceSel.plat === p.id)) {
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
    if (p.treasure) {
      // 宝箱（与中层同款立体箱）：弧盖 + 铜包边 + 锁孔 + 缝口宝光
      ctx.save(); ctx.translate(cx, my + 5); ctx.scale(T / 62, T / 62);
      ctx.fillStyle = '#6e3f1c';
      ctx.beginPath(); ctx.moveTo(-8, -1.5); ctx.lineTo(8, -1.5); ctx.lineTo(8, 5.5); ctx.lineTo(-8, 5.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8a5426'; ctx.fillRect(-8, -1.5, 16, 1.6);
      ctx.fillStyle = '#a8743a';
      ctx.beginPath(); ctx.moveTo(-8, -1.5); ctx.quadraticCurveTo(-8, -8.8, 0, -8.8); ctx.quadraticCurveTo(8, -8.8, 8, -1.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c8924e';
      ctx.beginPath(); ctx.moveTo(-8, -1.5); ctx.quadraticCurveTo(-8, -6.6, 0, -6.6); ctx.quadraticCurveTo(8, -6.6, 8, -1.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d9a441';
      ctx.fillRect(-1.3, -8.8, 2.6, 14.3);
      ctx.fillRect(-8, 1.4, 16, 1.5);
      ctx.fillRect(-8, -1.5, 1.7, 7); ctx.fillRect(6.3, -1.5, 1.7, 7);
      ctx.fillStyle = '#5a3a10';
      ctx.beginPath(); ctx.arc(0, -0.5, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-0.6, -0.5, 1.2, 2.6);
      ctx.fillStyle = 'rgba(255,220,120,.8)'; ctx.fillRect(-6.4, -1.9, 12.8, 0.8);
      ctx.restore();
      my += 14;
    }
    if (p.wisp) {
      // 游荡魂火：三簇青色小火苗（缓缓浮动）
      const ph = nowMs() / 700;
      for (let wi = 0; wi < 3; wi++) {
        const wx = cx + (wi - 1) * rx * 0.3, wy = cy - ry * 0.1 + Math.sin(ph + wi * 1.9) * 2.2;
        ctx.fillStyle = 'rgba(140,230,220,.25)';
        ctx.beginPath(); ctx.arc(wx, wy, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(190,250,240,.9)';
        ctx.beginPath(); ctx.arc(wx, wy, 2.2, 0, Math.PI * 2); ctx.fill();
      }
      my += 10;
    }
    if (p.echo) {
      // 回声试炼台：竖立的紫镜（镜面高光 + 底座）
      ctx.save(); ctx.translate(cx, cy - ry * 0.12);
      ctx.fillStyle = 'rgba(150,110,220,.3)';
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#9a7ad0'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 11, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(230,215,255,.85)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-2.5, -6); ctx.lineTo(2.5, 4); ctx.stroke();
      ctx.fillStyle = '#6a4f9a'; ctx.fillRect(-5, 11, 10, 3);
      ctx.restore();
      my += 10;
    }
    ctx.font = '9px sans-serif'; ctx.fillStyle = 'rgba(200,190,220,.5)';
    ctx.fillText(`#${p.id}`, cx, cy + ry * 0.8);

    // 叛军盘踞：暗红魂圈（临近玩家时急促闪烁）+ 叛军魂体编队 + 规模
    const rbs = L.rebels.filter(r => r.plat === p.id);
    if (rbs.length) {
      const tot = rbs.reduce((s, r) => s + r.size, 0);
      const distP = bfsHome ? bfsHome[p.id] : undefined;
      const near = distP !== undefined && distP <= 1;
      const pulse = near ? 0.5 + 0.5 * Math.sin(nowMs() / 160) : 0.75 + 0.25 * Math.sin(nowMs() / 500);
      ctx.strokeStyle = `rgba(200,50,40,${0.55 * pulse + 0.25})`;
      ctx.lineWidth = near ? 3 : 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 3, ry + 2, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      const nR = Math.min(6, Math.max(1, Math.ceil(tot / 3)));
      for (let i = 0; i < nR; i++)
        drawRebelWraith(cx - (nR - 1) * T * 0.09 + i * T * 0.18, cy + ry * 0.12, T / 100, i * 1.3 + p.id);
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
      ctx.fillStyle = '#ff7a64';
      ctx.shadowColor = 'rgba(200,40,30,.8)'; ctx.shadowBlur = 6;
      ctx.fillText(`叛 ${tot}`, cx + (nR - 1) * T * 0.09 + T * 0.12, cy + ry * 0.12);
      ctx.shadowBlur = 0;
    }

    // 怨魂军团（当前平台，含移动动画偏移）
    if (p.id === L.plat && L.army > 0) {
      let ox = 0, oy = 0;
      const wa = anims.find(a => a.kind === 'walk-player');
      if (wa) [ox, oy] = walkOffset(wa);
      const [bcx, bcy] = proj(p.x + ox, p.y + oy);
      // 魂光
      ctx.fillStyle = 'rgba(160,200,255,.12)';
      ctx.beginPath(); ctx.ellipse(bcx, bcy + ry * 0.2, rx * 0.7, ry * 0.6, 0, 0, Math.PI * 2); ctx.fill();
      // 游魂微粒：编队四周缓缓升起又消散的魂尘
      const mt = nowMs();
      for (let i = 0; i < 6; i++) {
        const ph = (mt / 2400 + i * 0.37) % 1;
        const mx = bcx + Math.sin(i * 2.4) * rx * 0.55 + Math.sin(mt / 900 + i) * 4;
        const my = bcy + ry * 0.1 - ph * T * 0.5;
        ctx.fillStyle = `rgba(160,210,250,${Math.max(0, 0.35 * (1 - ph) * ph * 4)})`;
        ctx.beginPath(); ctx.arc(mx, my, 1.3, 0, Math.PI * 2); ctx.fill();
      }
      const n = Math.min(12, L.army);
      // 编队居中于台面（不再偏右下溢出）
      for (let i = 0; i < n; i++) {
        const col = i % 5, row = Math.floor(i / 5);
        drawWraith(bcx - 0.32 * T + col * T * 0.16, bcy - 0.1 * T + row * T * 0.12, T / 95, i);
      }
      // 主帅立于阵前中央
      if (S.commander && typeof drawCommander === 'function')
        drawCommander(bcx - 0.32 * T + 2 * T * 0.16, bcy - 0.1 * T + T * 0.26, T / 95 * 1.15, S.commander);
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
    // 悬停落点预览：幽灵标记 + 可接驳平台亮绿圈（y 轴视觉压缩 4 倍，别让玩家按画面猜距离）
    if (L.hoverPos) {
      const [hx, hy] = L.hoverPos;
      const [hpx, hpy] = proj(hx, hy);
      const inCircle = Math.hypot(hx - sp.x, hy - sp.y) <= ABYSS.SPACE_RANGE;
      const tooClose = L.platforms.some(q => q.id !== sp.id && Math.hypot(q.x - hx, q.y - hy) < 1.2);
      const docks = inCircle && !tooClose
        ? L.platforms.filter(q => q.id !== sp.id && !lowerConnected(sp.id, q.id)
            && Math.hypot(q.x - hx, q.y - hy) < ABYSS.DOCK_RANGE)
        : [];
      ctx.fillStyle = !inCircle || tooClose ? 'rgba(220,70,50,.5)'
        : docks.length ? 'rgba(120,220,130,.55)' : 'rgba(217,123,58,.45)';
      ctx.beginPath(); ctx.ellipse(hpx, hpy, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
      for (const q of docks) {
        const [qx, qy] = proj(q.x, q.y);
        ctx.strokeStyle = 'rgba(120,220,130,.9)'; ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.ellipse(qx, qy, T * 0.62, T * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      // 穿台补连预览（绿虚线）：移动后关联通道与新接驳会穿过哪些台——落子前可见
      if (inCircle && !tooClose) {
        const seen = new Set();
        const drawLink = (oa, ob, idB) => {
          for (const cid of passThroughPts(oa.x, oa.y, ob.x, ob.y, sp.id, idB)) {
            if (seen.has(cid)) continue;
            seen.add(cid);
            const C = lowerPlat(cid), [cx2, cy2] = proj(C.x, C.y);
            const [x1, y1] = proj(oa.x, oa.y), [x2, y2] = proj(ob.x, ob.y);
            ctx.strokeStyle = 'rgba(120,220,130,.7)'; ctx.lineWidth = 1.8;
            ctx.setLineDash([4, 4]);
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(cx2, cy2); ctx.lineTo(x2, y2); ctx.stroke();
            ctx.setLineDash([]);
          }
        };
        for (const e2 of L.edges) {
          if (e2.broken || (e2.a !== sp.id && e2.b !== sp.id)) continue;
          const other = lowerPlat(e2.a === sp.id ? e2.b : e2.a);
          drawLink({ x: hx, y: hy }, other, other.id);
        }
        for (const q of docks) drawLink({ x: hx, y: hy }, q, q.id);
      }
    }
  }
  // 空间波动辅助：筑路悬停预览——主通道橙虚线 + 穿台补连绿虚线（落子前看到完整结果）
  if (S.pendingCell === 'space-build' && L.hoverBuild != null) {
    const A = lowerPlat(L.plat), B = lowerPlat(L.hoverBuild);
    const [ax, ay] = proj(A.x, A.y), [bx, by] = proj(B.x, B.y);
    const pts = edgePassThrough(L.plat, L.hoverBuild);
    if (!pts.length) {
      // 无穿台：直通通道（橙虚线）
      ctx.strokeStyle = 'rgba(217,123,58,.75)'; ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // 有穿台：通道将改道成链——按最终形态画 A→C→…→B（绿虚线）
      ctx.strokeStyle = 'rgba(120,220,130,.85)'; ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      for (const cid of pts) { const [cx2, cy2] = proj(lowerPlat(cid).x, lowerPlat(cid).y); ctx.lineTo(cx2, cy2); }
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // 空间波动辅助：移动平台的固定圆 / 已选通道高亮 / 交汇悬停预览
  if (S.pendingCell === 'space-cross') {
    const sel = S.spaceSel && S.spaceSel.edge;
    const hov = L.hoverEdge;
    // 已选第一条：金色实线
    if (sel) {
      const A = proj(L.platforms[sel.a].x, L.platforms[sel.a].y);
      const B = proj(L.platforms[sel.b].x, L.platforms[sel.b].y);
      ctx.strokeStyle = 'rgba(217,123,58,.9)'; ctx.lineWidth = 5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.setLineDash([]);
    }
    // 悬停另一条：细橙线高亮
    if (hov && hov !== sel) {
      const A = proj(L.platforms[hov.a].x, L.platforms[hov.a].y);
      const B = proj(L.platforms[hov.b].x, L.platforms[hov.b].y);
      ctx.strokeStyle = 'rgba(217,164,65,.55)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    }
    // 已选一条 + 悬停第二条 → 预览交汇结果（幽灵平台 + 四条幽灵通道 / 不可用标红叉）
    if (sel && hov && hov !== sel) {
      const oc = crossOutcome(sel, hov);
      if (oc.error) {
        const A = proj(L.platforms[hov.a].x, L.platforms[hov.a].y);
        const B = proj(L.platforms[hov.b].x, L.platforms[hov.b].y);
        const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
        ctx.strokeStyle = 'rgba(220,70,50,.9)'; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(mx - 8, my - 6); ctx.lineTo(mx + 8, my + 6);
        ctx.moveTo(mx + 8, my - 6); ctx.lineTo(mx - 8, my + 6);
        ctx.stroke();
        ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillStyle = '#ff7a64';
        ctx.fillText(oc.error, mx, my - 10);
      } else {
        const [gx, gy] = proj(oc.x, oc.y);
        // 四条幽灵通道（端点 → 新平台）
        for (const pid of [sel.a, sel.b, hov.a, hov.b]) {
          const q = L.platforms[pid];
          const [qx, qy] = proj(q.x, q.y);
          ctx.strokeStyle = 'rgba(150,220,140,.6)'; ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(gx, gy); ctx.stroke();
          ctx.setLineDash([]);
        }
        // 幽灵新平台（呼吸）
        const pulse = 0.7 + 0.3 * Math.sin(nowMs() / 280);
        ctx.fillStyle = `rgba(150,220,140,${0.3 * pulse})`;
        ctx.beginPath(); ctx.ellipse(gx, gy, T * 0.5, T * 0.28, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(150,220,140,${0.9 * pulse})`; ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.ellipse(gx, gy, T * 0.5, T * 0.28, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillStyle = '#9fe89f';
        ctx.fillText(oc.bridge ? '搭桥' : '交汇', gx, gy - T * 0.36);
      }
    }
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
      if (L.moveUsed >= ABYSS.MOVE_MAX) { log(`本趟旅程的移动平台次数已用尽（${ABYSS.MOVE_MAX} 次）。`, 'bad'); return; }
      if (best.id !== L.plat && platDist(cur, best) > ABYSS.SPACE_RANGE) { log('只能选择 4 格范围内的平台。', 'bad'); return; }
      S.spaceSel.plat = best.id;
      log(best.id === L.plat
        ? '已选当前平台（军团将随之搬迁），点击固定圆内的新位置（再点「空间构筑」取消）。'
        : `已选平台 #${best.id}，点击固定圆内的新位置（再点「空间构筑」取消）。`);
      render();
    }
    return;
  }
  if (best.id === L.plat) return;
  if (typeof scenGatePlat === 'function' && !scenGatePlat(best.id)) return;   // 教学引导：只放行目标平台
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
    ['conquer', '征服部落 (2)'], ['summon', '唤魂 (1)'], ['tribute', '献宝议价 (0+宝藏·限2)'], ['dig', '挖宝 (2)'],
    ['inject', `注怨入敌 (${ABYSS.INJECT_AP})`], ['rest', '台地休整 (1)'], ['trial', '回声试炼 (2)'],
    ['purify', '同化·净化 (1+宝藏)'],
    ['space', '空间构筑 (波动)'], ['abandon', '遣散怨魂 (0)'],
    ['exit', '返回地面 (0)'],
  ],
  can(act) {
    const L = S.lower;
    const p = lowerPlat(L.plat);
    switch (act) {
      case 'conquer': return p.tribe > 0;
      case 'summon': return L.army < soulCap() && L.rage < 90;
      case 'tribute': return p.tribe > 0 && S.treasures.length > 0 && L.tributeUsed < ABYSS.TRIBUTE_MAX;
      case 'dig': return p.treasure;
      case 'inject': return p.tribe > 0 && !p.injected && L.rage >= 20 && L.injectUsed < ABYSS.INJECT_MAX;
      case 'purify': return S.treasures.length > 0;
      case 'rest': return !p.tribe && !p.treasure && !p.rested;
      case 'trial': return !!p.echo;
      case 'space': return L.explorePts >= 3;
      case 'abandon': return !L.abandonUsed && L.army > 10;
      default: return true;
    }
  },
  objective() {
    const L = S.lower;
    return `下层：征服 👹部落 壮大收获（已征服 ${L.conquered}），怨气越低带出越多；滞留每日怨气 +${ABYSS.RAGE_ERODE}，${ABYSS.MAX_DAY} 天内主动返回，或被迫弹出。地面将流逝 ${L.outsideDays} 天！点击相连平台移动（1 点/段）。`;
  },
  info() {
    const L = S.lower;
    const p = lowerPlat(L.plat);
    const tags = [];
    if (p.tribe > 0) tags.push(`部落（${p.tribe}，征服可得 ${p.reward}）`);
    if (p.treasure) tags.push('宝藏');
    if (p.wisp) tags.push(`游荡魂火 ×${p.wisp}（到达即收编）`);
    if (p.echo) tags.push('回声试炼台（战胜镜像：魂上限 +10、怨气 -10）');
    return `平台 #${p.id}　${tags.length ? tags.join(' · ') : '<span class="dim">空平台</span>'}<br>` +
      `怨魂军团 <b>${L.army}</b>（初始 ${L.initial}）　探索值 ${L.explorePts}/3<br>` +
      `怨气 <b>${Math.round(L.rage)}%</b>　已征服部落兵 ${L.conquered}` +
      (L.rebels.length
        ? `<br><span style="color:#ff7a64">叛军 ${L.rebels.length} 支（${L.rebels.map(r => `#${r.plat}×${r.size}`).join('　')}）——每日壮大并逼近！</span>`
        : '');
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
