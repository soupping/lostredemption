'use strict';
/* =====================================================================
 * 下层「地底深渊」：平台 + 部落征服 + 怨气值 + 空间构筑
 * 依赖 game.js 的全局：CONFIG, S, UI, log, spend, gainTreasure,
 * TREASURE_POOL, moveEnemiesToward, resolveRoomBattles, buildActionPanel,
 * proj, poly, lerp2, drawSoldier, setView, T/OX/OY/VW/VH, defeat, render
 * ===================================================================== */

const ABYSS = {
  PLATFORMS: 40,
  W: 26, H: 12,           // 深渊可用范围（0.3~W, 0.3~H）；方形版图利于远距聚廊产生方向选择
  TRIBES: 11,             // 部落数（随平台数增加）
  TREASURES: 7,           // 宝藏数
  MAX_DAY: 12,            // 每次最多停留天数（硬上限，迫使规划路线、用空间构筑走近路）
  OUTSIDE_DAYS: [1, 3, 5],// 第 1/2/3 次进入，外界流逝天数（3/7 改 3/5：7 天×1.2^n 刷新是双重惩罚，第三趟应值得赌）
  SOUL_CAP: CONFIG.ABYSS_SOUL_CAP, // 怨魂军团基础上限（英魂池按此上限召集）
  SOUL_MIN: 10,
  SOUL_POWER: 2.2,
  GUIDE_MIN: CONFIG.ABYSS_GUIDE_MIN, // 深渊接引：仅给 10 魂起步，首战要靠唤魂或注怨准备
  SUMMON_N: 6,            // 唤魂一次召唤的怨魂数
  SUMMON_RAGE: 8,         // 唤魂一次的怨气代价
  RAGE_KILL: 8,           // 征服一个部落的怨气增量
  RAGE_ERODE: 2,          // 怨气侵蚀：滞留每日被动 +2（取代自然衰减；待得越久带出越少）
  REST_RAGE: 6,           // 台地休整：1 AP 降怨气（仅空平台、每台一次——逼你不断探索新台）
  SPACE_RANGE: 4,         // 空间构筑的最大距离
  FOLD_USES: 2,           // 每趟深渊可发动两次裂渊聚廊
  FOLD_MIN_DIST: 5,       // 聚廊只服务远距跨越，近路仍交给筑路
  FOLD_SEGMENT: 3.1,      // 聚廊节点的理想间距（世界坐标）
  FOLD_MAX_NODES: 6,      // 单次最多牵引/生成的平台数，避免一条廊吞掉整张地图
  ENTER_RAGE: 35,         // 进入时怨气（35：入渊即可用低档筑路，征服数次后自然升档）
  INJECT_AP: 2,           // 注怨入敌的行动点代价
  INJECT_MAX: 3,          // 每趟旅程注怨次数上限
  TRIBUTE_MAX: 2,         // 每趟旅程献宝议价次数上限（防垃圾宝无限换兵）
  DOCK_RANGE: 2.2,        // 接驳：移动落点与其他平台小于此距离自动接新通道（世界坐标，y 轴视觉压缩 4 倍，别按画面估）
  SNAP_RANGE: 3.0,        // 拉断下限：移动后通道超过 max(原长×1.5, 3.0) 才绷断（增量式，原生长桥允许小挪）
  REBEL_MAX: 3,           // 场上叛军数量上限（防滚雪球）
  REBEL_OCCUPY_GROW: 2,   // 占据转盘踞当夜的小幅成长
  REBEL_GROW: 3,          // 盘踞后每夜成长；比旧版 +4 更慢，但会污染平台和封锁出口
  REBEL_RUSH: 2, REBEL_SIEGE: 0.15, REBEL_BLOCK_DAYS: 2,
  REBEL_ERODE: 1,         // 每支叛军在场：每日额外怨气侵蚀（养虎为患具象化）
  REBEL_ISOLATED_DECAY: 2,// 与玩家完全断路后每夜衰减
  POLLUTION_RAGE: 3,      // 每个平台每天首次踏入污染区的怨气代价
  WISPS: 7,               // 游荡魂火平台数（空平台的第三种身份：拾取）
  WISP_MIN: 2, WISP_MAX: 4,
  ECHOES: 2,              // 回声试炼平台数
  ECHO_SIZE: 30,          // 回声镜像规模
  ECHO_AP: 2,
};

const ABYSS_POOL = [
  { key: 'wood',  name: '木料包',     quality: 'white', desc: '木材 +15' },
  { key: 'soul-lantern', name: '引魂灯', quality: 'white', desc: '本趟怨魂 +10（不超过军团上限）' },
  { key: 'win-free',  name: '兵不血刃符', quality: 'blue', desc: '当前平台部落直接归顺（+10 部落兵）' },
  { key: 'home-flute', name: '归乡骨笛', quality: 'blue', desc: '本趟部落兵带出率 +15%（最多额外 +30%）' },
  { key: 'freeze',name: '霜·冻',      quality: 'purple', desc: '时间暂停，敌军 2 天无法行动' },
];

/* 怨气决策预报：统一给顶栏、位置卡和测试使用。叛变在日结侵蚀后掷骰，
 * 因此显示“今夜”而非只显示当前档位，避免 58% 看似安全却在 +2 后突然进入风险线。 */
function lowerRebelTier(rage, army) {
  const pair = rage >= 90 ? [0.50, 0.20] : rage >= 80 ? [0.20, 0.10]
    : rage >= 70 ? [0.10, 0.06] : rage >= 60 ? [0.05, 0.06] : [0, 0];
  return {
    chance: pair[0],
    defectRate: pair[1],
    defect: pair[0] ? Math.max(1, Math.floor((army || 0) * pair[1])) : 0,
  };
}
function lowerRageForecast(L) {
  const erosion = ABYSS.RAGE_ERODE + activeRebelCount(L) * ABYSS.REBEL_ERODE;
  const nightRage = Math.min(100, (L.rage || 0) + erosion);
  const risk = lowerRebelTier(nightRage, L.army);
  const rate = Math.round(lowerCarryRate(L) * 100);
  const takeout = Math.floor((L.conquered || 0) * lowerCarryRate(L));
  const next = [60, 70, 80, 90].find(v => v > nightRage) || null;
  return { erosion, nightRage, risk, rate, takeout, next };
}

/* 玄璜·通衢 Lv2：不再加探索值，改为直接扩大空间构筑范围。 */
function spaceRange() {
  return ABYSS.SPACE_RANGE + (isCmdr('xuan') && S.skills.b >= 2 ? 1 : 0);
}

function genLower() {
  // 玄璜·通衢 Lv3：入下层外界时间流逝减半
  let outside = ABYSS.OUTSIDE_DAYS[S.tunnelsUsed - 1] || 5;
  if (isCmdr('xuan') && S.skills.b >= 3) outside = Math.max(1, Math.floor(outside / 2));
  // 遣散储备已计入英魂池，并单独提高本趟上限；同一批士兵不会重复增加入场人数。
  const reserve = S.soulReserve || 0;
  S.soulReserve = 0;
  const storyCarry = S.story && S.story.flags && S.story.flags.nextLowerCarryBonus || 0;
  if (storyCarry && S.story && S.story.flags) S.story.flags.nextLowerCarryBonus = 0;
  const L = S.lower = {
    platforms: [], edges: [], plat: 0,
    army: Math.max(ABYSS.SOUL_MIN, Math.min(ABYSS.SOUL_CAP + reserve, S.deadTotal)),
    initial: 0,
    rage: ABYSS.ENTER_RAGE,
    conquered: 0, returnBonus: storyCarry, day: 1, newSeen: 0, foldUsed: 0, autoMoving: false,
    outsideDays: outside, hoverPlat: null, inspectPlat: null, abandonUsed: false, injectUsed: 0, tributeUsed: 0,
    rebels: [], rebelSeq: 0, recentRoutes: [], capBonus: reserve,
    royalVein: null, veinLinked: false, veinNode: null, underpassUsed: false,
  };
  if (reserve > 0) log(`【遣散储备】这批英魂已包含在英魂池中，并使本趟怨魂军团上限 ${ABYSS.SOUL_CAP} → ${ABYSS.SOUL_CAP + reserve}；不会重复增加入场人数。`, 'good');
  if (storyCarry) log(`【共持印玺】本趟部落兵带出率额外 +${Math.round(storyCarry * 100)}%。`, 'good');
  // 深渊接引只保留启动兵力；它本身打不过部落，玩家需用唤魂/注怨完成破局。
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
    centers.push([2.5 + gx * ((ABYSS.W - 5) / 2) + (gameRandom() - 0.5) * 3,
                  Math.min(ABYSS.H - 0.5, 1.8 + gy * (ABYSS.H - 4.2) + (gameRandom() - 0.5) * 2.5)]);
  }
  const nodes = [];
  centers.forEach((c, ci) => {
    const n = ci < 4 ? 7 : 6;   // 7×4+6×2 = 40
    for (let i = 0; i < n; i++) {
      const a = gameRandom() * Math.PI * 2, r = 0.4 + gameRandom() * 1.5;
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
    L.platforms.push({ id: i, x: nodes[i].x, y: nodes[i].y, tribe: 0, reward: 0, treasure: false,
      seen: i === 0, injected: false, pollutedUntil: 0, pollutionTriggeredDay: 0 });

  const edgeSet = new Set();
  const addEdge = (a, b) => {
    if (a === b) return;
    const k = Math.min(a, b) + '|' + Math.max(a, b);
    if (edgeSet.has(k)) return;
    edgeSet.add(k);
    L.edges.push({ a: Math.min(a, b), b: Math.max(a, b), broken: gameRandom() < 0.15 });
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
  const tribeKinds = shuffledBag([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2], gameRandom);
  const tribePlats = [];
  const setTribe = (p) => {
    p.tribe = 15 + Math.floor(gameRandom() * 21); // 15~35
    p.tribeKind = tribeKinds.pop();                 // 固定总量：獠4 / 蛛4 / 石3，位置随机
    // 类型差异：獠牙=凶狠（规模+10%、奖励+2）、蛛群=以量取胜（规模+20%、英魂归还更多）、石灵=御（战胜净损-20%）
    if (p.tribeKind === 0) p.tribe = Math.round(p.tribe * 1.1);
    if (p.tribeKind === 1) p.tribe = Math.round(p.tribe * 1.2);
    p.reward = 8 + Math.floor(gameRandom() * 7);  // 8~14
    if (p.tribeKind === 0) p.reward += 2;
    tribePlats.push(p);
  };
  const byCluster = new Map();
  for (const p of L.platforms) {
    if (p.id === 0) continue;
    const ci = nodes[p.id].c;
    if (!byCluster.has(ci)) byCluster.set(ci, []);
    byCluster.get(ci).push(p);
  }
  for (const ps of byCluster.values()) setTribe(ps.splice(Math.floor(gameRandom() * ps.length), 1)[0]);
  const restPool = [];
  for (const ps of byCluster.values()) restPool.push(...ps);
  for (let i = byCluster.size; i < ABYSS.TRIBES && restPool.length; i++)
    setTribe(restPool.splice(Math.floor(gameRandom() * restPool.length), 1)[0]);

  // 离入口最近的两个部落至少为不同类型；只交换种类，不改变全图 4/4/3 配额。
  const entryDist = lowerBfs(0);
  tribePlats.sort((a, b) =>
    (entryDist[a.id] ?? 999) - (entryDist[b.id] ?? 999) || a.id - b.id);
  if (tribePlats.length >= 2 && tribePlats[0].tribeKind === tribePlats[1].tribeKind) {
    const swap = tribePlats.slice(2).find(p => p.tribeKind !== tribePlats[0].tribeKind);
    if (swap) {
      for (const key of ['tribeKind', 'tribe', 'reward'])
        [tribePlats[1][key], swap[key]] = [swap[key], tribePlats[1][key]];
    }
  }
  // 最近部落固定为该类型的最低规模：10 魂可通过“两次唤魂”快速强攻，
  // 或“一次注怨 + 一次唤魂”稳健取胜；不再需要无条件补到 18 魂。
  if (tribePlats.length) {
    const starter = tribePlats[0];
    const typeScale = starter.tribeKind === 0 ? 1.1 : starter.tribeKind === 1 ? 1.2 : 1;
    starter.tribe = Math.round(15 * typeScale);
  }
  for (let i = 0; i < ABYSS.TREASURES && restPool.length; i++)
    restPool.splice(Math.floor(gameRandom() * restPool.length), 1)[0].treasure = true;
  // 游荡魂火（空平台拾取点）与回声试炼台：都只落在无部落/无宝藏的空台上
  for (let i = 0; i < ABYSS.WISPS && restPool.length; i++) {
    const p = restPool.splice(Math.floor(gameRandom() * restPool.length), 1)[0];
    p.wisp = ABYSS.WISP_MIN + Math.floor(gameRandom() * (ABYSS.WISP_MAX - ABYSS.WISP_MIN + 1));
  }
  for (let i = 0; i < ABYSS.ECHOES && restPool.length; i++)
    restPool.splice(Math.floor(gameRandom() * restPool.length), 1)[0].echo = true;

  // 王城地脉是隐藏目标：只有怨气升至高档后，玩家才会看见它的投影。
  const veinPool = L.platforms.filter(p => p.id !== 0 && !p.tribe && !p.treasure && !p.echo);
  if (veinPool.length) L.royalVein = veinPool[Math.floor(gameRandom() * veinPool.length)].id;

  log(`怨魂军团集结完毕：${L.army} 人。英魂池共有 ${S.deadTotal} 人，按本趟上限 ${soulCap()} 召集${S.deadTotal < ABYSS.GUIDE_MIN ? `；不足 ${ABYSS.GUIDE_MIN} 的部分由深渊接引补足` : ''}。兵力不足时，可唤魂两次强攻，或先注怨再唤魂一次。`);
  log(`本次最多停留 ${ABYSS.MAX_DAY} 天，滞留每日怨气 +${ABYSS.RAGE_ERODE}；返回时地面将流逝 ${outside} 天。怨气初始 ${L.rage}%。`);
}

function platDist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
/* 赤烬的血饷会让每次下层胜利额外增加 1 怨气；显示和结算共用，避免净变化漂移。 */
function lowerVictoryRageGain() { return isCmdr('yan') ? 1 : 0; }
function lowerConquerRageGain() { return ABYSS.RAGE_KILL + lowerVictoryRageGain(); }
/* 怨魂军团上限：回声试炼奖励可永久抬高（本趟旅程内） */
function soulCap() { return ABYSS.SOUL_CAP + (S.lower ? (S.lower.capBonus || 0) : 0); }
function lowerPlat(id) { return S.lower.platforms[id]; }
function lowerConnected(a, b) {
  return S.lower.edges.find(e => !e.broken &&
    ((e.a === a && e.b === b) || (e.a === b && e.b === a)));
}

/* 下层战斗评估保持“怨魂数量 / 有效战力 / 净损 / 战后怨魂”四个量独立。
 * 英魂归还只影响净损，不会被误写成战力。 */
function previewSoulBattle(size, weak, tk, opts) {
  opts = opts || {};
  const L = S.lower;
  const army = opts.army === undefined ? L.army : opts.army;
  const rage = opts.rage === undefined ? L.rage : opts.rage;
  const tribeKind = typeof tk === 'number' && tk >= 0 ? tk : -1;
  const rageK = rage >= 90 ? 1.5 : rage >= 80 ? 1.35 : rage >= 70 ? 1.2 : 1;
  let pp = army * ABYSS.SOUL_POWER * rageK;
  const tempered = isCmdr('yan') && S.skills.a >= 3;
  if (tempered) pp *= 1.1;
  const duelReady = isCmdr('yan') && S.skills.b >= 3 && !(opts.duelUsed === undefined ? S.duelUsed : opts.duelUsed);
  if (duelReady) pp *= 1.25;
  const royalReady = !!(S.story && S.story.flags && S.story.flags.royalFirstBattle) && !opts.royalUsed;
  if (royalReady) pp *= 1.15;
  const weakK = weak ? 0.6 : 1;
  const tribePowerK = tribeKind === 0 ? 1.1 : 1;
  const returnRate = tribeKind === 1 ? 0.8 : 0.6;
  const stoneLossK = tribeKind === 2 ? 0.8 : 1;
  let ep = size * CONFIG.ENEMY_UNIT * weakK * tribePowerK;
  const won = pp >= ep;
  let casualties = null, netLoss = null, afterArmy = 0, bloodGain = 0;
  if (won) {
    casualties = Math.round(army * (ep / (pp + ep)) * 0.9);
    netLoss = Math.ceil(casualties * (1 - returnRate));
    if (tribeKind === 2) netLoss = Math.max(1, Math.round(netLoss * stoneLossK));
    bloodGain = bloodRecruits(size, false);
    afterArmy = Math.max(0, army - netLoss) + bloodGain;
  }
  return {
    won, beforeArmy: army, enemyHeadcount: size,
    playerPower: Math.round(pp), enemyPower: Math.round(ep),
    casualties, netLoss, afterArmy, bloodGain, duelUsed: !!(opts.duelUsed || duelReady), royalUsed: royalReady,
    factors: { rage, rageK, weakK, tribeKind, tribePowerK, returnRate, stoneLossK,
      tempered, duelReady, royalReady },
  };
}

/* 同中层预览一样，只亮出实际改变本场结果的两项最大修正。 */
function soulForecastFactors(preview) {
  const f = preview.factors;
  if (!f) return '';
  const items = [];
  const add = (text, impact) => items.push({ text, impact });
  if (f.weakK !== 1) add(`注怨：敌军×${forecastMultiplier(f.weakK)}`, 1 - f.weakK);
  if (f.rageK !== 1) add(`怨气${Math.round(f.rage)}%：我军×${forecastMultiplier(f.rageK)}`, f.rageK - 1);
  if (f.tribePowerK !== 1) add('獠牙兽人：敌军×1.1', 0.1);
  if (f.tempered) add('淬炼：我军×1.1', 0.1);
  if (f.duelReady) add('破军·决战：我军×1.25', 0.25);
  if (f.royalReady) add('印玺号令：我军×1.15', 0.15);
  if (preview.won && f.tribeKind === 1) add('蛛群：英魂归还80%，净损较低', 0.2);
  if (preview.won && f.tribeKind === 2) add('石灵：净损×0.8（至少1）', 0.2);
  if (!items.length) return '';
  items.sort((a, b) => b.impact - a.impact);
  return `<br><i class="dim">因素：${items.slice(0, 2).map(x => x.text).join('；')}</i>`;
}

function soulForecastHtml(preview, enemyName) {
  if (!preview) return '';
  const result = preview.won
    ? `预计胜利｜净损约${preview.netLoss}魂${preview.bloodGain ? `｜血饷+${preview.bloodGain}` : ''}｜战后约${preview.afterArmy}魂`
    : '预计战败';
  const bootstrap = !preview.won && preview.beforeArmy <= 22
    ? '<br><span class="dim">战力不足：可唤魂两次强攻，或先注怨再唤魂一次。</span>' : '';
  const factors = soulForecastFactors(preview);
  return `<div class="combat-forecast"><b>我方 ${preview.beforeArmy}魂 · 战力${preview.playerPower}</b>`
    + `｜${enemyName || '敌军'} ${preview.enemyHeadcount}人 · 战力${preview.enemyPower}<br><span>${result}</span>${factors}${bootstrap}</div>`;
}

/* 下层战斗：怨魂军团 vs 部落/叛军。战胜有伤亡，战死者英魂归还 40%（文档）
 * weak=注怨弱化（部落战力 ×0.6）
 * 狂暴：高怨气战力加成——≥70% ×1.2 / ≥80% ×1.35 / ≥90% ×1.5 */
function soulBattle(size, label, onWin, onLose, weak, tk) {
  const L = S.lower;
  const tribeKind = typeof tk === 'number' && tk >= 0 ? tk : -1;
  const kindName = tribeKind >= 0 ? TRIBE_INFO[tribeKind].name : '';
  const preview = previewSoulBattle(size, weak, tk);
  // 破军 Lv3：每日首战 +25%
  if (isCmdr('yan') && S.skills.b >= 3 && !S.duelUsed) {
    S.duelUsed = true;
    log('【破军·决战】怨魂沸腾，本战战力 +25%！', 'good');
  }
  if (S.story && S.story.flags && S.story.flags.royalFirstBattle) {
    S.story.flags.royalFirstBattle = false;
    log('【印玺号令】本战战力 +15%。', 'good');
  }
  log(`交战｜我方 ${L.army}魂 · 战力${preview.playerPower}｜${label}${kindName ? `（${kindName}）` : ''} ${size}人 · 战力${preview.enemyPower}`);
  const cp = lowerPlat(L.plat);
  if (preview.won) {
    if (typeof recordRunStat === 'function') recordRunStat('battles', 'win');
    L.army = Math.max(0, L.army - preview.netLoss);
    // 血饷已计入预报的战后魂数，怨气另算。
    const victoryRage = lowerVictoryRageGain();
    if (isCmdr('yan') && size > 0) {
      L.army += preview.bloodGain;
      L.rage = Math.min(100, L.rage + victoryRage);
    }
    log(`胜利｜击败 ${label}${kindName ? `（${kindName}）` : ''}｜净损 ${preview.netLoss}魂`
      + `${preview.bloodGain ? `｜血饷收编 ${preview.bloodGain}魂` : ''}`
      + `${victoryRage ? `｜血饷怨气 +${victoryRage}` : ''}｜现有 ${L.army}魂。`, 'good');
    if (typeof pushSoulClash === 'function') {
      pushSoulClash({ wx: cp.x, wy: cp.y, el: size, pl: preview.netLoss,
        tk: typeof tk === 'number' ? tk : -1, won: true });
    }
    onWin();
    return true;
  }
  if (typeof recordRunStat === 'function') recordRunStat('battles', 'loss');
  if (typeof pushSoulClash === 'function') {
    pushSoulClash({ wx: cp.x, wy: cp.y, el: 0, pl: 0,
      tk: typeof tk === 'number' ? tk : -1, won: false });
  }
  onLose();
  return false;
}

function lowerBattleFailureText() {
  const L = S.lower;
  if (isCmdr('bai') && S.skills.b >= 3)
    return `战败：金蝉保留${Math.max(1, Math.ceil(L.army * 0.1))}魂（10%向上取整），不耗宝藏`;
  const pick = lowerRescueTreasureIndex();
  if (pick >= 0)
    return `战败：消耗【${S.treasures[pick].name}】护命，重置为${L.initial}魂`;
  return '战败：无护命，本局结束';
}

function lowerActionForecast(act) {
  const L = S.lower, p = lowerPlat(L.plat);
  if (act === 'conquer' ? !p.tribe : !p.echo) return '';
  const trial = act === 'trial';
  const preview = previewSoulBattle(trial ? ABYSS.ECHO_SIZE : p.tribe,
    trial ? false : !!p.injected, trial ? undefined : p.tribeKind);
  const gain = trial && preview.won ? Math.min(5, Math.max(0, soulCap() + 10 - preview.afterArmy)) : 0;
  const after = preview.afterArmy + gain, netLoss = preview.beforeArmy - after;
  const result = preview.won
    ? `预计胜利 · ${netLoss < 0 ? `净增${-netLoss}` : `净损${netLoss}`}魂 · 战后${after}魂`
    : '预计战败';
  const reward = trial ? `魂上限+10${preview.won ? `、怨魂+${gain}` : '、怨魂至多+5'}`
    : `部落兵+${p.reward}（待带出）`;
  const rageGain = Math.min(100, L.rage + (trial ? lowerVictoryRageGain() : lowerConquerRageGain())) - L.rage;
  return { trial, preview, after, netLoss, result, reward, rageGain };
}

function lowerActionEffect(act) {
  if (act !== 'conquer' && act !== 'trial') return null;
  const forecast = lowerActionForecast(act);
  if (!forecast) return null;
  const { preview, netLoss, result, reward } = forecast;
  const rescue = isCmdr('bai') && S.skills.b >= 3 ? '金蝉保魂'
    : lowerRescueTreasureIndex() >= 0 ? '耗宝护命' : '本局结束';
  return {
    text: preview.won ? `预计胜 · 净${netLoss < 0 ? '增' : '损'}${Math.abs(netLoss)}魂` : `预计败 · ${rescue}`,
    title: `${result}；胜后${reward}；${lowerBattleFailureText()}`,
    warn: !preview.won,
  };
}

function lowerActionForecastHtml(act) {
  const forecast = lowerActionForecast(act);
  if (!forecast) return '';
  const { trial, preview, result, reward, rageGain } = forecast;
  return `<div class="action-forecast"><b>${trial ? '回声试炼' : '征服部落'}</b> · ${trial ? ABYSS.ECHO_AP : 2}行动`
    + ` · 战力${preview.playerPower} / 敌${preview.enemyPower}<br>${result} · 胜后${reward}${rageGain ? `、怨气+${rageGain}` : ''}<br>`
    + `${lowerBattleFailureText()}；回溯在深渊仅可作护命宝藏</div>`;
}

function earthSiegeChoiceText(kind, label) {
  const preview = earthSiegeForecast(kind);
  const cost = earthSiegeCost(kind);
  const missing = Math.max(0, cost - S.lower.conquered);
  const netLoss = preview.beforeHeadcount - preview.afterHeadcount;
  const result = preview.won
    ? `预计胜利 · ${netLoss < 0 ? `净增${-netLoss}` : `净损${netLoss}`}人 · 战后${preview.afterHeadcount}人`
    : kind === 'assault' ? '预计战败' : `预计受挫 · 损${preview.casualties}人 · 撤回${preview.afterHeadcount}人`;
  return `${label} · 牺牲${cost}部落兵${missing ? `（还差${missing}人，不可选择）` : ''}<span class="action-forecast">怨气+5 · 正规军${preview.beforeHeadcount}人 · 战力${preview.playerPower} / 敌${preview.enemyPower}`
    + `<br>${result}${siegeNotes(kind !== 'assault')}<br>${kind === 'assault' ? battleFailureText('lower') : '失败仍扣部落兵、增加怨气，本趟突袭用尽；残部撤回，不触发护命'}</span>`;
}

function lowerRescueTreasureIndex() {
  if (!S.treasures.length) return -1;
  const rank = { white: 0, blue: 1, purple: 2 };
  let pick = 0;
  for (let i = 1; i < S.treasures.length; i++) {
    const a = rank[S.treasures[i].quality] === undefined ? 3 : rank[S.treasures[i].quality];
    const b = rank[S.treasures[pick].quality] === undefined ? 3 : rank[S.treasures[pick].quality];
    if (a < b) pick = i;
  }
  return pick;
}

/* 宝藏护命是一次性保险：自动消耗最低品质，避免战败时再弹选择框，
 * 也不会因为取得一件宝藏就永久免除下层失败。 */
function consumeLowerRescueTreasure() {
  const pick = lowerRescueTreasureIndex();
  if (pick < 0) return null;
  const t = S.treasures.splice(pick, 1)[0];
  const p = lowerPlat(S.lower.plat);
  pushFx(p.x, p.y, 'dissipate', `-${t.name}`);
  return t;
}

/* 明确展示每件宝物的代价；调用方负责再次检查行动条件并移除所选物品。 */
function chooseTreasureFor(title, body, onSelect, onCancel) {
  if (typeof document === 'undefined' || !document.body || !document.createElement) {
    log('无法显示宝物选择，未消耗宝物。', 'bad');
    return;
  }
  if (document.getElementById('travel-event')) {
    if (onCancel) onCancel();
    return;
  }
  const previousFocus = document.activeElement;
  const mask = document.createElement('div');
  mask.id = 'travel-event';
  mask.className = 'treasure-choice';
  const box = document.createElement('div');
  box.id = 'tev-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'treasure-choice-title');
  box.setAttribute('aria-describedby', 'treasure-choice-body');
  const heading = document.createElement('h3');
  heading.id = 'treasure-choice-title';
  heading.textContent = title;
  const description = document.createElement('p');
  description.id = 'treasure-choice-body';
  description.textContent = body;
  const buttons = document.createElement('div');
  buttons.id = 'tev-btns';
  const rank = { white: 0, blue: 1, purple: 2 };
  const qualities = { white: '白色', blue: '蓝色', purple: '紫色' };
  const items = S.treasures.map((item, index) => ({ item, index }))
    .filter(entry => entry.item)
    .sort((a, b) => (rank[a.item.quality] ?? 3) - (rank[b.item.quality] ?? 3) || a.index - b.index);
  let closed = false;
  function dismiss(callback) {
    if (closed) return;
    closed = true;
    mask.remove();
    if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') previousFocus.focus();
    if (callback) callback();
  }
  items.forEach(({ item, index }) => {
    const name = item.name, quality = item.quality, desc = item.desc, key = item.key;
    const copies = S.treasures.filter(t => t === item).length;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'treasure-choice-item';
    button.dataset.index = index;
    button.textContent = `${name}（${qualities[quality] || quality || '未知品质'}）— ${desc || '暂无效果说明'}`;
    button.addEventListener('click', () => {
      const current = S.treasures[index] === item ? index : S.treasures.indexOf(item);
      if (current < 0 || S.treasures.filter(t => t === item).length !== copies ||
          item.name !== name || item.quality !== quality || item.desc !== desc || item.key !== key) {
        dismiss(onCancel);
        return;
      }
      dismiss(() => onSelect(item, current));
    });
    buttons.appendChild(button);
  });
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'tev-alt treasure-choice-cancel';
  cancel.textContent = '取消';
  cancel.addEventListener('click', () => dismiss(onCancel));
  buttons.appendChild(cancel);
  box.append(heading, description, buttons);
  mask.appendChild(box);
  mask.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      dismiss(onCancel);
    } else if (e.key === 'Tab') {
      const focusable = Array.from(buttons.querySelectorAll('button'));
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  if (typeof mapTip === 'function') mapTip(null);
  document.body.appendChild(mask);
  (buttons.querySelector('button') || cancel).focus();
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
          const t = consumeLowerRescueTreasure();
          L.army = L.initial;
          log(`远征失败：【${t.name}】破碎护住性命——怨魂军团被打回初始规模（${L.initial}）。`, 'bad');
        } else {
          defeat('暴君末路', '你妄图赤手索取部落之力，兵败地底，无人为你收尸。');
        }
      }, weak, p.tribeKind);
      break;
    }
    case 'summon': {
      if (L.army >= soulCap()) { log('怨魂军团已达上限。', 'bad'); break; }
      if (L.rage >= 90) { log('怨气过盛（≥90%），无法引导更多怨魂——先去空台休整，或向部落外注怨气。', 'bad'); break; }
      if (!spend(1)) break;
      const n = Math.min(soulCap() - L.army, ABYSS.SUMMON_N);
      L.army += n;
      if (typeof sfx === 'function') sfx('soul');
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
      if (typeof sfx === 'function') sfx('soul');
      pushFx(p.x, p.y, 'energy');
      log(`将 15 点怨气注入部落：其战力 ×0.6（征服时生效）。（本趟剩余注怨 ${ABYSS.INJECT_MAX - L.injectUsed} 次）`, 'day');
      break;
    }
    case 'tribute': {
      if (!p.tribe) { log('本平台没有可议价的部落。', 'bad'); break; }
      if (!S.treasures.length) { log('需要 1 件宝藏作为见面礼。', 'bad'); break; }
      if (L.tributeUsed >= ABYSS.TRIBUTE_MAX) { log(`本趟旅程的议价次数已用尽（${ABYSS.TRIBUTE_MAX} 次）——部落不再信任空手的承诺。`, 'bad'); break; }
      const plat = L.plat;
      chooseTreasureFor('献宝议价', `选择奉上的宝藏，换取 ${resBonus(Math.ceil(p.reward / 2))} 部落兵。消耗 0 行动点，不增加怨气；取消不消耗宝藏或议价次数。`, (t, index) => {
        if (S.over || S.layer !== 'lower' || S.lower !== L || L.plat !== plat ||
            L.platforms[plat] !== p || !p.tribe || L.tributeUsed >= ABYSS.TRIBUTE_MAX ||
            S.treasures[index] !== t) return;
        S.treasures.splice(index, 1);
        L.tributeUsed++;
        const gain = resBonus(Math.ceil(p.reward / 2));   // 玄璜·积贮：献宝换兵 +20%
        L.conquered += gain;
        p.tribe = 0;
        if (typeof sfx === 'function') sfx('trade');
        pushFx(p.x, p.y, 'coin', '+宝');
        log(`献宝议价：奉上【${t.name}】，部落让渡 ${gain} 兵（半数）——未动刀兵，怨气未增。（本趟剩余议价 ${ABYSS.TRIBUTE_MAX - L.tributeUsed} 次）`, 'good');
        if (typeof tutorialEvent === 'function') tutorialEvent('tribute');
        render();
      });
      break;
    }
    case 'dig':
      if (!p.treasure) { log('本平台没有宝藏。', 'bad'); break; }
      p.treasure = false;
      gainTreasure(ABYSS_POOL);
      break;
    case 'trial': {
      if (!p.echo) { log('本平台没有回声试炼。', 'bad'); break; }
      if (!spend(ABYSS.ECHO_AP)) break;
      soulBattle(ABYSS.ECHO_SIZE, '回声镜像（你自己的倒影）', () => {
        p.echo = false;
        L.capBonus = (L.capBonus || 0) + 10;
        const soulGain = Math.min(5, Math.max(0, soulCap() - L.army));
        L.army += soulGain;
        log(`回声溃散，你战胜了昨天的自己：魂上限 +10（现 ${soulCap()}）${soulGain ? `、怨魂 +${soulGain}` : ''}。`, 'good');
        pushFx(p.x, p.y, 'purify');
      }, () => {
        // 试炼失败：与部落战失败同规则（金蝉/宝藏护体/暴君末路）
        if (isCmdr('bai') && S.skills.b >= 3) {
          L.army = Math.max(1, Math.ceil(L.army * 0.1));
          log(`【金蝉·脱困】怨魂四散重聚——保留 10% 兵力（现 ${L.army}）。`, 'day');
        } else if (S.treasures.length) {
          const t = consumeLowerRescueTreasure();
          L.army = L.initial;
          log(`试炼失败！【${t.name}】破碎护住魂魄，军团被打回初始规模。`, 'bad');
        } else {
          defeat('回声噬主', '你在回声试炼中败给了自己的倒影，怨魂军团被镜像吞噬殆尽。');
        }
      }, false);
      break;
    }
    case 'rest': {
      if (p.rift) { log('怨壤尚未沉稳，无法从中休整。', 'bad'); break; }
      if (isPlatformPolluted(p, L)) { log('平台仍受叛军污染，魂潮无法安定；污染会在叛军离开后的下一夜消退。', 'bad'); break; }
      if (p.tribe || p.treasure) { log('只有空平台（无部落、无宝藏）才能休整——空台是深渊里的喘息之地。', 'bad'); break; }
      if (p.rested) { log('本平台的地气已被汲取过，换一座新台再休整。', 'bad'); break; }
      if (!spend(1)) break;
      p.rested = true;
      L.rage = Math.max(0, L.rage - ABYSS.REST_RAGE);
      if (typeof sfx === 'function') sfx('rest');
      pushFx(p.x, p.y, 'purify');
      log(`台地休整：怨魂静坐安息，怨气 -${ABYSS.REST_RAGE}（现 ${Math.round(L.rage)}%）。空台每台只能休整一次——想再降怨气，就去探索新台。`, 'good');
      break;
    }
    case 'space': {
      if (S.pendingCell && S.pendingCell.startsWith('space')) {   // 再点取消
        S.pendingCell = null; S.spaceSel = null;
        L.hoverPos = null; L.hoverBuild = null; L.hoverFold = null;
        break;
      }
      // 怨气三档：低=筑路 / 中=徙台 / 高=裂渊聚廊（先查行动点，不足不进选择模式）
      const st0 = spaceTier(L);
      if (st0.key === 'fold' && L.foldUsed >= ABYSS.FOLD_USES) {
        log(`本趟裂渊聚廊已用尽（${ABYSS.FOLD_USES} 次）。`, 'bad'); break;
      }
      if (S.ap < st0.ap) { log(`行动点不足（波动·${st0.name} 需 ${st0.ap} 点）。`, 'bad'); noApFx(); break; }
      const tier = st0.key;
      S.pendingCell = 'space-' + tier;
      S.spaceSel = { plat: null, edge: null, pos: null };
      L.hoverPos = null; L.hoverBuild = null; L.hoverFold = null;
      // 聚廊选点需要比较全图远台：重置此前的手动总览缩放/平移，再由全图紧凑取景接管。
      if (tier === 'fold' && typeof ucamReset === 'function') ucamReset();
      if (typeof tutorialEvent === 'function') tutorialEvent('space');
      const hint = {
        build: '低档·筑路：点选 4 格内的平台预览永久通道；敌我都能使用。再点一次或按 Enter 确认（1 AP）。',
        move: `中档·徙台：先选 ${spaceRange()} 格内的平台，移动鼠标预览任意落点；平台上的单位、资源和污染会一同移动，近路接驳、远路绷断。单击锁定，再次点击或按 Enter 确认（2 AP）。`,
        fold: `高档·裂渊聚廊：点选 ${ABYSS.FOLD_MIN_DIST} 格外的平台预览永久免行动点道路；盘踞叛军能沿连续聚廊走两段。再点一次或按 Enter 确认（${st0.ap} AP，本趟剩 ${ABYSS.FOLD_USES - L.foldUsed} 次）。`,
      }[tier];
      log(`空间波动就绪（怨气 ${Math.round(L.rage)}% · ${spaceTier(L).name}）：` + hint);
      break;
    }
    case 'earth-siege': {
      if (L.underpassUsed) { log('本趟地脉突袭已经使用过。', 'bad'); break; }
      if (!L.veinLinked || L.veinNode !== L.plat || L.rage < 70) { log('需要在高怨气下抵达已接通的王城地脉平台。', 'bad'); break; }
      const minimumCost = earthSiegeMinimumCost();
      if (L.conquered < minimumCost) { log(`当前可用目标至少需牺牲${minimumCost}名已归顺部落兵，还差${minimumCost - L.conquered}人。`, 'bad'); break; }
      const choices = [
        { t: earthSiegeChoiceText('assault', '直取王庭（胜利即终局）'), disabled: L.conquered < earthSiegeCost('assault'), cb: () => earthSiegeFromAbyss('assault') },
      ];
      if (!S.siegeArrowDisabled && !(S.siegeFacilityUsed && S.siegeFacilityUsed.arrow))
        choices.push({ t: earthSiegeChoiceText('arrow', '突袭箭楼（永久免箭雨）'), cb: () => earthSiegeFromAbyss('arrow') });
      if (S.arsenalActive && !(S.siegeFacilityUsed && S.siegeFacilityUsed.arsenal))
        choices.push({ t: earthSiegeChoiceText('arsenal', `突袭军械库（守军 -${arsenalLoss()*100}%）`), cb: () => earthSiegeFromAbyss('arsenal') });
      choices.push({ t: '暂不突袭', cb: () => render() });
      showTravelEvent('🜂', '地脉突袭', `箭楼或军械库各牺牲${earthSiegeCost('arrow')}名部落兵，王庭牺牲${earthSiegeCost('assault')}名；确认目标后怨气+5（最高100），本趟仅一次。${L.conquered < earthSiegeCost('assault') ? `当前可突袭设施，但王庭还差${earthSiegeCost('assault') - L.conquered}名部落兵。` : ''}取消不扣兵、不加怨，也不占机会。参战的是随行正规军，不是怨魂；绕过金墙与箭雨，敌军军械克制无效。以下为当前战力预估，不是胜率。`, null, choices);
      break;
    }
    case 'abandon': {
      if (L.abandonUsed) { log('本次下层之旅已遣散过（限 1 次）。', 'bad'); break; }
      if (typeof skillPointRoom === 'function' && skillPointRoom() <= 0) { log('本局技能点已足，无需再遣散怨魂换点。', 'bad'); break; }
      if (L.army <= 10) { log('怨魂不足 10，无法遣散。', 'bad'); break; }
      L.army -= 10;
      L.abandonUsed = true;
      L.rage = Math.min(100, L.rage + 8);
      S.skillPts++;
      if (typeof sfx === 'function') sfx('dismiss');
      pushFx(p.x, p.y, 'dissipate', '-10 魂', 1100);
      log('你抛弃了 10 名怨魂：怨气 +8，统帅的冷酷沉淀为 1 技能点。', 'day');
      break;
    }
    case 'exit': {
      const dMin = nearestRebelDist();
      if (dMin <= 2) {
        log(`叛军封锁出口（最近 ${dMin} 跃迁）——必须镇压它，或用徙台切断实际通路。`, 'bad');
        if (typeof pushFx === 'function') pushFx(lowerPlat(L.plat).x, lowerPlat(L.plat).y, 'no-ap', '叛军缠斗中！', 900);
        break;
      }
      exitAbyss(false);
      break;
    }
  }
}

/* 缠斗判定：最近一支叛军的跃迁距离（无叛军 = Infinity） */
function nearestRebelDist() {
  const L = S.lower;
  if (!L || !L.rebels.length) return Infinity;
  const dist = lowerBfs(L.plat);
  let m = Infinity;
  for (const rb of L.rebels) if (dist[rb.plat] !== undefined) m = Math.min(m, dist[rb.plat]);
  return m;
}

function lowerMove(toId, opts) {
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
  const firstVisit = !lowerPlat(toId).seen;
  if (opts && opts.forceFree) { /* 聚廊生成时的首次疾行，费用已包含在构筑中 */ }
  else if (mvEdge && mvEdge.fold) log('裂渊聚廊：灵脉路免费通行（免 AP）。', 'good');
  else if (mvEdge && mvEdge.free) log('穿台补连首段：免费通行。', 'good');
  else if (firstVisit) { /* 探路免票：首次踏足新平台不耗行动点（到达日志说明） */ }
  else if (S.freeMoves > 0) { S.freeMoves--; log('【疾风】免费移动。', 'good'); }
  else if (!spend(1)) return;
  const fromP = lowerPlat(L.plat), toP = lowerPlat(toId);
  const fromId = L.plat;
  const p = lowerPlat(toId);
  const interrupted = !!(p.tribe || p.treasure || p.echo || p.wisp || L.rebels.some(r => r.plat === toId));
  const done = () => {
    if (opts && typeof opts.onDone === 'function') opts.onDone({ interrupted });
  };
  pushAnim({ kind: 'walk-player', fx: fromP.x, fy: fromP.y, x: toP.x, y: toP.y, dur: 400, onDone: done });
  L.keyTarget = null;
  if (typeof sfx === 'function') sfx('move-lower');
  startAnims();
  L.plat = toId;
  rememberLowerRoute(fromId, toId, mvEdge && mvEdge.fold ? 'fold-travel' : 'move');
  if (typeof ucamKeepPlayerInView === 'function') ucamKeepPlayerInView();   // 拉远/平移时移动，玩家始终拉回视野
  if (!p.seen) {
    p.seen = true;
    L.newSeen = (L.newSeen || 0) + 1;
    // 探索里程碑：每踏足 5 座新平台 +1 行动点——走路本身有奔头，缓解赶路感
    if (L.newSeen % 5 === 0) {
      S.ap++;
      log(`探索里程碑：已踏足 ${L.newSeen} 座新平台，行动点 +1！`, 'good');
    }
    log('探索新平台：首次踏足免行动点。');
  }
  if (isPlatformPolluted(p, L) && p.pollutionTriggeredDay !== L.day) {
    p.pollutionTriggeredDay = L.day;
    L.rage = Math.min(100, L.rage + ABYSS.POLLUTION_RAGE);
    pushFx(p.x, p.y, 'rebel', `怨 +${ABYSS.POLLUTION_RAGE}`, 900);
    log(`踏入污染平台 #${p.id}：怨气 +${ABYSS.POLLUTION_RAGE}（现 ${Math.round(L.rage)}%）；同一平台今天不会重复触发。`, 'bad');
    if (typeof tutorialEvent === 'function') tutorialEvent('rebel-pollution');
  }
  log(`移动 → 平台 #${toId}。`);
  // 游荡魂火：到达即收编（不占行动点），超出军团上限的部分四散
  if (p.wisp) {
    const beforeWisp = p.wisp;
    const g = Math.min(beforeWisp, Math.max(0, soulCap() - L.army));
    if (g > 0) {
      L.army += g;
      p.wisp -= g;
      log(`游荡魂火归队：怨魂 +${g}${p.wisp ? `（仍有 ${p.wisp} 缕留在平台，腾出魂位后可再来收编）` : ''}（现 ${L.army} 魂）。`, 'good');
      pushFx(p.x, p.y, 'energy', `+${g}`, 900);
    } else log('军团已达上限，游荡魂火仍留在此处；腾出魂位后可以回来收编。', 'day');
  }
  if (typeof tutorialEvent === 'function') tutorialEvent('lmove');
  // 抵达后正要选择征服/议价/注怨：只讲眼前这一类部落，不在入渊时一次灌输三种。
  if (p.tribe > 0 && typeof tutorialEvent === 'function') tutorialEvent(`tribe-${p.tribeKind}`);
  // 撞上盘踞的叛军：立即开战
  const rb = L.rebels.find(r => r.plat === toId);
  if (rb && !S.over) {
    log(`你撞上了盘踞在此的叛军（×${rb.size}）！`, 'bad');
    rebelBattle(rb);
  }
  if (typeof storyStep === 'function') storyStep('lower', 'move');
  render();
  if (typeof requestAnimationFrame !== 'function') done();
  return true;
}

/* 唯一路线自动行军：只在最短通路唯一时启用，逐段沿用普通移动的 AP、首访与事件规则。 */
function lowerUniqueRoute(fromId, toId) {
  const L = S.lower;
  const q = [fromId], dist = { [fromId]: 0 }, ways = { [fromId]: 1 }, prev = {};
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi];
    for (const e of L.edges) {
      if (e.broken || (e.a !== cur && e.b !== cur)) continue;
      const nx = e.a === cur ? e.b : e.a;
      const nd = dist[cur] + 1;
      if (dist[nx] === undefined) {
        dist[nx] = nd; ways[nx] = ways[cur]; prev[nx] = cur; q.push(nx);
      } else if (dist[nx] === nd) ways[nx] = Math.min(2, ways[nx] + ways[cur]);
    }
  }
  if (dist[toId] === undefined || ways[toId] !== 1) return null;
  const path = [];
  for (let at = toId; at !== fromId; at = prev[at]) path.unshift(at);
  return path;
}

function lowerAutoMove(path, forceFree) {
  const L = S.lower;
  if (!path || !path.length) return;
  L.autoMoving = true;
  const step = () => {
    if (!L.autoMoving || S.over || !path.length) { L.autoMoving = false; render(); return; }
    const next = path.shift();
    const ok = lowerMove(next, { forceFree, onDone: ({ interrupted }) => {
      if (interrupted) {
        L.autoMoving = false;
        log('自动行军在此停下：这里有待处理的目标。', 'day');
        render();
      } else step();
    } });
    if (!ok) { L.autoMoving = false; render(); }
  };
  step();
}

/* 怨气三档：35 起可筑路 / 50 起转为徙台 / 70 起转为裂渊聚廊。 */
function spaceTier(L) {
  if (L.rage < 50) return { key: 'build', name: '筑路', ap: 1 };
  if (L.rage < 70) return { key: 'move', name: '徙台', ap: 2 };
  return { key: 'fold', name: '聚廊', ap: foldActionCost(L) };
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

/* 聚廊也必须落在经过的平台上：不让一条发光线穿台而过，改为可见、可走的免费分段。 */
function foldLinkPassThrough(a, b) {
  const L = S.lower;
  const pts = edgePassThrough(a, b);
  const chain = [a, ...pts, b];
  // 无论原边是否已经存在，都用聚廊边替换；经过的平台从此成为路线的真实节点。
  L.edges = L.edges.filter(e => !(e.a === Math.min(a, b) && e.b === Math.max(a, b)));
  for (let i = 0; i + 1 < chain.length; i++) {
    const x = Math.min(chain[i], chain[i + 1]), y = Math.max(chain[i], chain[i + 1]);
    const edge = L.edges.find(e => e.a === x && e.b === y);
    if (edge) { edge.broken = false; edge.built = true; edge.fold = true; delete edge.free; delete edge.reopenDay; }
    else L.edges.push({ a: x, b: y, broken: false, built: true, fold: true });
  }
  for (const id of pts) pushFx(lowerPlat(id).x, lowerPlat(id).y, 'energy');
  return pts;
}

/* ---------------- 空间构筑（怨气三档） ---------------- */
const SPACE_MOVE_DIRS = {
  n: [0, -1], ne: [Math.SQRT1_2, -Math.SQRT1_2], e: [1, 0], se: [Math.SQRT1_2, Math.SQRT1_2],
  s: [0, 1], sw: [-Math.SQRT1_2, Math.SQRT1_2], w: [-1, 0], nw: [-Math.SQRT1_2, -Math.SQRT1_2],
};

/* 键盘方向键的八向快捷落点；鼠标始终使用自由落点。 */
function spaceMoveSnap(id, dir) {
  const p = lowerPlat(id), v = SPACE_MOVE_DIRS[dir] || SPACE_MOVE_DIRS.n;
  const r = spaceRange() * 0.82;
  return [Math.min(ABYSS.W, Math.max(0.3, p.x + v[0] * r)),
    Math.min(ABYSS.H, Math.max(0.3, p.y + v[1] * r))];
}

function spaceDone(L, msg, sound = 'space') {
  if (typeof sfx === 'function') sfx(sound);
  S.pendingCell = null; S.spaceSel = null;
  L.hoverPos = null; L.hoverBuild = null; L.hoverFold = null;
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
  if (platDist(from, to) > spaceRange()) { log('超出空间构筑范围。', 'bad'); return; }
  if (lowerConnected(L.plat, toId)) { log('两平台间已有通道。', 'bad'); return; }
  if (!spend(1)) return;
  L.edges.push({ a: Math.min(L.plat, toId), b: Math.max(L.plat, toId), broken: false, built: true });
  rememberLowerRoute(L.plat, toId, 'build');
  const linked = autoLinkPassThrough(L.plat, toId);
  spaceDone(L, `构筑通道：平台 #${L.plat} ↔ #${toId} 新通道成形（1 AP）。`
    + (linked.length ? ` 通道穿台，顺势接通：${linked.map(c => '#' + c).join('、')}。` : ''), 'space-build');
  if (typeof tutorialEvent === 'function') tutorialEvent('space-build');
}

/* 中档：选择平台（可含自己所在的平台，军团随之搬迁）并在范围圆内选择任意位置；
 * 接驳：落点与原本不相连的平台距离 <DOCK_RANGE 时自动接新通道；
 * 拉断：移动后被拉伸超过 SNAP_RANGE 的原有通道绷断（2 AP）。 */
function spaceMoveDo(id, wx, wy) {
  const L = S.lower, plat = lowerPlat(id);
  if (Math.hypot(wx - plat.x, wy - plat.y) > spaceRange()) { log('新位置超出固定圆范围。', 'bad'); return; }
  wx = Math.min(ABYSS.W, Math.max(0.3, wx)); wy = Math.min(ABYSS.H, Math.max(0.3, wy));
  if (L.platforms.some(q => q.id !== id && Math.hypot(q.x - wx, q.y - wy) < 1.2)) { log('新位置与其他平台过近。', 'bad'); return; }
  if (!spend(2)) return;
  const fx0 = plat.x, fy0 = plat.y;
  // 移动前记录各相连通道原长（拉断按增量判定：超过 max(原长×1.5, SNAP_RANGE) 才断）
  const preLen = new Map();
  for (const e of L.edges) {
    if (e.a !== id && e.b !== id) continue;
    const A = lowerPlat(e.a), B = lowerPlat(e.b);
    preLen.set(e, Math.hypot(A.x - B.x, A.y - B.y));
  }
  plat.x = wx; plat.y = wy;
  if (id === L.plat && typeof ucamKeepPlayerInView === 'function') ucamKeepPlayerInView();   // 连台带军搬迁：玩家拉回视野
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
  if (snapped.length && typeof sfx === 'function') sfx('snap', 0, 0.48);
  for (const other of docked) rememberLowerRoute(id, other, 'move-platform');
  // 穿台接通：移动后关联通道（含新接驳）穿过第三方平台的，顺势补连
  const linkedSet = new Set();
  for (const e of [...L.edges]) {
    if (e.broken || (e.a !== id && e.b !== id)) continue;
    for (const cid of autoLinkPassThrough(e.a, e.b)) linkedSet.add(cid);
  }
  let msg = `移动平台：#${id} 迁至新位置（2 AP）。`;
  if (id === L.plat) msg += ' 军团随平台一并搬迁。';
  if (docked.length) msg += ` 接驳新通道：#${id} ↔ ${docked.map(q => '#' + q).join('、')}。`;
  if (linkedSet.size) msg += ` 通道穿台，顺势接通：${[...linkedSet].map(c => '#' + c).join('、')}。`;
  if (snapped.length) msg += ` 通道被拉断：${snapped.map(s => '#' + s.other).join('、')} 方向的连接绷断了。`;
  if (id === L.plat) pushAnim({ kind: 'walk-player', fx: fx0, fy: fy0, x: wx, y: wy, dur: 500 });
  spaceDone(L, msg, 'space-move');
  if (typeof tutorialEvent === 'function') tutorialEvent('space-move');
}

/* 高怨气·裂渊聚廊：选远方平台为终点，优先牵引无主旧台，不足处升起怨壤。 */
function foldSlots(from, to, count) {
  const dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d, ny = dx / d;
  const out = [];
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1), bend = (i % 2 ? 0.16 : -0.16);
    out.push({ x: from.x + dx * t + nx * bend, y: from.y + dy * t + ny * bend });
  }
  return out;
}

function foldOpenSlot(pos, ignored, placed) {
  const L = S.lower;
  const clear = (x, y) => x >= 0.45 && x <= ABYSS.W - 0.45 && y >= 0.45 && y <= ABYSS.H - 0.45
    && !L.platforms.some(q => !ignored.has(q.id) && Math.hypot(q.x - x, q.y - y) < 1.2)
    && !placed.some(q => Math.hypot(q.x - x, q.y - y) < 1.2);
  if (clear(pos.x, pos.y)) return pos;
  for (let r = 0.35; r <= 1.75; r += 0.35) for (let k = 0; k < 12; k++) {
    const x = pos.x + Math.cos(k * Math.PI / 6) * r, y = pos.y + Math.sin(k * Math.PI / 6) * r;
    if (clear(x, y)) return { x, y };
  }
  return pos;
}

function foldPlan(toId) {
  const L = S.lower, from = lowerPlat(L.plat), to = lowerPlat(toId);
  if (!to || toId === L.plat) return { error: '请选择另一座平台。' };
  const dist = platDist(from, to);
  if (dist < ABYSS.FOLD_MIN_DIST) return { error: `裂渊聚廊只可跨越 ${ABYSS.FOLD_MIN_DIST} 格以上的空隙。` };
  const count = Math.max(1, Math.min(ABYSS.FOLD_MAX_NODES, Math.ceil(dist / ABYSS.FOLD_SEGMENT) - 1));
  const slots = foldSlots(from, to, count), blocked = new Set([from.id, to.id, L.royalVein]);
  const candidates = L.platforms.filter(p => !blocked.has(p.id) && !p.rift && !p.tribe && !p.treasure
    && !p.echo && !L.rebels.some(r => r.plat === p.id));
  const picked = new Set(), assignments = [];
  for (let si = 0; si < slots.length; si++) {
    const slot = slots[si];
    // 每条聚廊至少撕开一处新怨壤：既保证视觉辨识，也让“改造深渊”不只是搬旧台。
    if (si === Math.floor(slots.length / 2)) { assignments.push({ id: null, slot, generated: true }); continue; }
    const best = candidates.filter(p => !picked.has(p.id)).sort((a, b) =>
      Math.hypot(a.x - slot.x, a.y - slot.y) - Math.hypot(b.x - slot.x, b.y - slot.y))[0];
    if (best && Math.hypot(best.x - slot.x, best.y - slot.y) <= 4.5) {
      picked.add(best.id); assignments.push({ id: best.id, slot, generated: false });
    } else assignments.push({ id: null, slot, generated: true });
  }
  const ignored = new Set([...picked, from.id, to.id]), placed = [];
  for (const item of assignments) { item.pos = foldOpenSlot(item.slot, ignored, placed); placed.push(item.pos); }
  return { from: from.id, to: to.id, assignments };
}

function foldActionCost(L) {
  return 3 - (L.storyFoldDiscount ? 1 : 0) - (S.war && S.day >= 15 && S.day < 22 ? 1 : 0);
}
function spaceFoldDo(toId) {
  const L = S.lower;
  if (L.foldUsed >= ABYSS.FOLD_USES) { log(`本趟裂渊聚廊已用尽（${ABYSS.FOLD_USES} 次）。`, 'bad'); return; }
  const plan = foldPlan(toId);
  if (plan.error) { log(plan.error, 'bad'); return; }
  const foldCost = foldActionCost(L);
  if (!spend(foldCost)) return;
  if (L.storyFoldDiscount) {
    L.storyFoldDiscount = false;
    log('【没有名字的路】本次裂渊聚廊行动点 -1。', 'good');
  }
  const moved = [], born = [], oldPos = [];
  for (const item of plan.assignments) {
    if (!item.generated) {
      const p = lowerPlat(item.id);
      oldPos.push({ id: p.id, x: p.x, y: p.y }); p.x = item.pos.x; p.y = item.pos.y; moved.push(p.id);
    } else {
      const id = L.platforms.length;
      L.platforms.push({ id, x: item.pos.x, y: item.pos.y, tribe: 0, reward: 0, treasure: false,
        seen: true, injected: false, rift: true, rested: false, pollutedUntil: 0, pollutionTriggeredDay: 0 });
      item.id = id; born.push(id);
    }
  }
  const movedSet = new Set(moved);
  L.edges = L.edges.filter(e => !movedSet.has(e.a) && !movedSet.has(e.b));
  const rawChain = [plan.from, ...plan.assignments.map(a => a.id), plan.to];
  rememberLowerRoute(plan.from, plan.to, 'fold');
  const chain = [rawChain[0]], through = [];
  for (let i = 0; i + 1 < rawChain.length; i++) {
    const pts = foldLinkPassThrough(rawChain[i], rawChain[i + 1]);
    through.push(...pts); chain.push(...pts, rawChain[i + 1]);
  }
  L.foldUsed++;
  if (L.royalVein === toId) {
    L.veinLinked = true; L.veinNode = toId;
    log('地脉聚廊扎入王城地脉：抵达终点后即可发动地脉突袭。', 'good');
    if (typeof tutorialEvent === 'function') tutorialEvent('vein-linked', true);
  }
  S.pendingCell = null; S.spaceSel = null;
  const arrive = () => {
    if (typeof sfx === 'function') sfx('space-fold');
    log(`裂渊聚廊成形：牵引 ${moved.length} 座旧台、升起 ${born.length} 座怨壤${through.length ? `；穿台接入 #${through.join('、')}` : ''}；踏廊疾行 → 平台 #${toId}（免费）。聚廊上的灵脉路将永久免 AP。`, 'good');
    lowerAutoMove(chain.slice(1), true);
    if (typeof tutorialEvent === 'function') tutorialEvent('space-fold');
  };
  pushAnim({ kind: 'fold-birth', chain, born, moved: oldPos, dur: 1000, onDone: arrive }); startAnims();
  // 回归测试环境不提供动画帧；无需等待视觉动画，直接完成同一笔行动。
  if (typeof requestAnimationFrame !== 'function') arrive();
  render();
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
 * 叛军是可预判的路线压力：萌芽给一整天反应，随后占据、盘踞并污染经过的平台。
 * 每支叛军锁定下一夜路线；徙台拉断该路线会令其停顿一夜，彻底隔离则持续衰减。 */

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

const REBEL_STAGE_NAME = { seed: '萌芽', occupy: '占据', entrenched: '盘踞' };
const REBEL_STAGE_RANK = { seed: 0, occupy: 1, entrenched: 2 };

function normalizeRebel(rb) {
  if (!REBEL_STAGE_NAME[rb.stage]) rb.stage = 'occupy';   // 旧档/教学叛军给一天占据预告
  if (!Array.isArray(rb.intent)) rb.intent = rb.nextPlat === undefined || rb.nextPlat === null ? [] : [rb.nextPlat];
  delete rb.nextPlat;
  if (rb.isolated === undefined) rb.isolated = false;
  if (rb.lastWarnDist === undefined) rb.lastWarnDist = null;
  return rb;
}

function normalizeLowerRebels(L) {
  if (!L) return;
  if (!Array.isArray(L.recentRoutes)) L.recentRoutes = [];
  for (const p of L.platforms || []) {
    if (p.pollutedUntil === undefined) p.pollutedUntil = 0;
    if (p.pollutionTriggeredDay === undefined) p.pollutionTriggeredDay = 0;
  }
  for (const rb of L.rebels || []) normalizeRebel(rb);
  for (const rb of L.rebels || []) if (!rb.intent.length && !rb.mission) rebelPlanIntent(rb);
}

function isPlatformPolluted(p, L) {
  L = L || S.lower;
  return !!(p && L && (p.pollutedUntil || 0) >= L.day);
}

function pollutePlatform(id) {
  const L = S.lower, p = lowerPlat(id);
  if (!p) return;
  // 每夜经过或占据都会续一日；离开后仍残留一个完整白天，再于下一夜消退。
  p.pollutedUntil = Math.max(p.pollutedUntil || 0, L.day + 1);
}

function rememberLowerRoute(a, b, kind) {
  const L = S.lower;
  if (!L || a === null || a === undefined || b === null || b === undefined || a === b) return;
  if (!Array.isArray(L.recentRoutes)) L.recentRoutes = [];
  L.recentRoutes.unshift({ a, b, kind: kind || 'move', day: L.day });
  L.recentRoutes = L.recentRoutes.slice(0, 4);
}

function activeRebelCount(L) {
  if (!L || !(L.rebels || []).length) return 0;
  const dist = lowerBfs(L.plat);
  return L.rebels.filter(rb => {
    normalizeRebel(rb);
    return rb.stage !== 'seed' && dist[rb.plat] !== undefined;
  }).length;
}

function rebelStepOptions(fromId, dist, foldOnly) {
  const L = S.lower;
  const here = dist[fromId];
  if (here === undefined || here <= 0) return [];
  const out = [];
  for (const e of L.edges) {
    if (e.broken || (foldOnly && !e.fold)) continue;
    const nb = e.a === fromId ? e.b : e.b === fromId ? e.a : null;
    if (nb !== null && dist[nb] === here - 1) out.push({ id: nb, edge: e });
  }
  return out.sort((a, b) => a.id - b.id);
}

function rebelSiegeK() {
  const L = S.lower;
  return L?.veinLinked && L.rage >= 70 && L.rebels.some(rb => rb.holdsVein && !rb.isolated
    && rb.target === L.veinNode && lowerConnected(rb.plat, L.veinNode))
    ? 1 + ABYSS.REBEL_SIEGE : 1;
}

function rebelObjective(rb) {
  const L = S.lower;
  if (rb.isolated || L.rage < 60 || rb.plat === L.plat) return null;
  const first = L.rebels.find(r => !r.isolated);
  const contest = L.rage >= 70 && L.veinLinked && !L.underpassUsed;
  if (contest && rb === first && rb.plat !== L.veinNode) {
    const dist = lowerBfs(L.veinNode);
    if (dist[rb.plat] !== undefined) return { kind: 'vein', target: L.veinNode, dist };
  }
  if (rb !== L.rebels.find(r => !r.isolated && (!contest || r !== first))) return null;
  const reach = lowerBfs(rb.plat);
  let edge, nearest = Infinity;
  for (const e of L.edges) {
    if (!e.built || e.broken || e.sabotaged || reach[e.a] === undefined) continue;
    const distance = Math.min(reach[e.a], reach[e.b]);
    if (distance < nearest) { nearest = distance; edge = e; }
  }
  if (!edge) return null;
  const target = reach[edge.a] <= reach[edge.b] ? edge.a : edge.b;
  return { kind: 'road', target, far: target === edge.a ? edge.b : edge.a, dist: lowerBfs(target) };
}

function rebelWarning(rb) {
  if (rb.isolated) return '';
  if (rb.mission === 'vein') return (rb.holdsVein ? '地脉受制' : '争夺地脉 #' + rb.target) + '：王庭战力+15%，切断末段或镇压';
  if (rb.mission === 'road') return '破路 #' + rb.target + '至#' + rb.far + '：抵达后断两天，拦截或切路';
  return '';
}

/* 下一夜路线固定到日结：盘踞叛军只有在连续聚廊段上才预告并前进第二段。 */
function rebelPlanIntent(rb) {
  normalizeRebel(rb);
  const job = rebelObjective(rb);
  rb.mission = job?.kind;
  rb.target = job?.target;
  rb.far = job?.far;
  if (rb.mission !== 'vein' || !lowerConnected(rb.plat, rb.target)) rb.holdsVein = false;
  rb.rush = S.lower.rage >= 80;
  const dist = job ? job.dist : lowerBfs(S.lower.plat);
  const first = rebelStepOptions(rb.plat, dist, false)[0];
  rb.intent = first ? [first.id] : [];
  if (first && rb.stage === 'entrenched' && first.edge.fold) {
    const second = rebelStepOptions(first.id, dist, true)[0];
    if (second) rb.intent.push(second.id);
  }
  // 守住地脉入口的前一跳，玩家仍能进场发起突袭。
  if (rb.mission === 'vein' && rb.intent.at(-1) === rb.target) rb.intent.pop();
  return rb.intent;
}

function rebelIntentText(rb) {
  normalizeRebel(rb);
  const path = rb.intent.length ? rb.intent.map(id => '#' + id).join('→') : rb.mission ? '原地行动' : '暂无可达路线';
  const warning = rebelWarning(rb);
  return path + (warning ? ' · ' + warning : '') + (rb.rush ? ' · 成长加快' : '');
}

/* 合并同向预告段：同一通道只画一支箭，数量与总规模用于表现即将会合的压力。 */
function rebelIntentSegments(L) {
  const segments = new Map();
  for (const raw of L.rebels || []) {
    const rb = normalizeRebel(raw);
    if (rb.isolated || !rb.intent.length) continue;
    let from = rb.plat;
    for (const to of rb.intent) {
      const key = `${from}>${to}`;
      let seg = segments.get(key);
      if (!seg) {
        seg = { from, to, count: 0, size: 0, stage: rb.stage, rebels: [] };
        segments.set(key, seg);
      }
      seg.count++;
      seg.size += rb.size;
      seg.rebels.push(rb.id);
      if (REBEL_STAGE_RANK[rb.stage] > REBEL_STAGE_RANK[seg.stage]) seg.stage = rb.stage;
      from = to;
    }
  }
  return [...segments.values()];
}

/* 叛军生成：只落在距玩家 3~4 跳的平台，并优先盯住玩家最近使用或新造路线的远端。
 * 两跳内会封锁撤离，因此萌芽当刻必须留给玩家“立刻离开”或“留下处理”的真实选择。 */
function spawnRebel(size) {
  const L = S.lower;
  const dist = lowerBfs(L.plat);
  const occupied = new Set((L.rebels || []).map(r => r.plat));
  const allowed = p => p.id !== L.plat && !occupied.has(p.id)
    && !(p.id === L.royalVein && L.rage < 70 && !L.veinStoryRevealed);
  const pool = L.platforms.filter(p => allowed(p) && (dist[p.id] === 3 || dist[p.id] === 4));
  if (!pool.length) {
    // 极端存档中没有合法宿主：倒戈失败，兵力归队，绝不为了生成单位而贴脸。
    L.army += size;
    log('怨潮没有找到可盘踞的平台，倒戈的怨魂重新归队。', 'day');
    return null;
  }
  const recent = new Map();
  for (const r of L.recentRoutes || []) {
    recent.set(r.a, (recent.get(r.a) || 0) + 1);
    recent.set(r.b, (recent.get(r.b) || 0) + 2);
  }
  pool.sort((a, b) => {
    const score = p => (recent.get(p.id) || 0) * 4 + (!p.tribe && !p.treasure ? 2 : 0);
    return score(b) - score(a) || a.id - b.id;
  });
  const shortlist = pool.slice(0, Math.min(3, pool.length));
  const host = shortlist[Math.floor(gameRandom() * shortlist.length)];
  const rb = { id: ++L.rebelSeq, plat: host.id, size, stage: 'seed', intent: [], isolated: false, lastWarnDist: null };
  L.rebels.push(rb);
  pollutePlatform(host.id);
  rebelPlanIntent(rb);
  if (typeof recordRunStat === 'function') recordRunStat('actions', 'rebel-spawned');
  pushFx(host.x, host.y, 'rebel', `叛 ${size}`, 1000);
  log(`怨气冲天，${size} 名怨魂在平台 #${host.id} 萌芽！它明夜将向 ${rebelIntentText(rb)} 推进；你有一整天镇压或断路。`, 'bad');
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

function mergeRebelsAtPlatforms() {
  const L = S.lower, byPlat = new Map(), merged = [], mergedCounts = new Map();
  for (const raw of L.rebels) {
    const rb = normalizeRebel(raw), keep = byPlat.get(rb.plat);
    if (!keep) { byPlat.set(rb.plat, rb); merged.push(rb); continue; }
    keep.size += rb.size;
    if (REBEL_STAGE_RANK[rb.stage] > REBEL_STAGE_RANK[keep.stage]) keep.stage = rb.stage;
    keep.lastWarnDist = null;
    mergedCounts.set(rb.plat, (mergedCounts.get(rb.plat) || 1) + 1);
  }
  L.rebels = merged;
  for (const rb of L.rebels) rebelPlanIntent(rb);
  for (const [plat, count] of mergedCounts) {
    const rb = byPlat.get(plat);
    log(`${count} 支叛军在平台 #${plat} 会合，合并为 ${REBEL_STAGE_NAME[rb.stage]}叛军（×${rb.size}）。`, 'bad');
  }
}

function rebelWarn(rb, dist) {
  if (![1, 2, 3].includes(dist) || rb.lastWarnDist === dist) return;
  rb.lastWarnDist = dist;
  if (dist === 3) {
    log(`⚠ 叛军 #${rb.id} 已到 3 跃迁外：再靠近一步就会封锁返回地面的出口。`, 'bad');
  } else if (dist === 2) {
    if (typeof sfx === 'function') sfx('danger');
    log(`⚠ 叛军 #${rb.id} 已进入 2 跃迁封锁圈：出口被缠住，必须镇压或断路！`, 'bad');
  } else {
    if (typeof sfx === 'function') sfx('danger');
    log(`⚠ 叛军 #${rb.id} 只剩 1 跃迁，明夜可能直接接战！`, 'bad');
  }
}

/* 叛军阶段（每日）：执行昨日公开的路线；断路停顿、隔离衰减，随后公开下一夜路线。 */
function rebelPhase() {
  const L = S.lower;
  if (!L.rebels.length) return;
  for (const rb of [...L.rebels]) {
    normalizeRebel(rb);
    const dist = lowerBfs(L.plat);
    pollutePlatform(rb.plat);
    if (rb.plat === L.plat) {   // 已经咬着玩家：直接开战
      if (!rebelBattle(rb) || S.over) return;
      continue;
    }

    if (dist[rb.plat] === undefined) {
      rb.size = Math.max(0, rb.size - ABYSS.REBEL_ISOLATED_DECAY);
      rb.intent = [];
      if (!rb.isolated) log(`叛军 #${rb.id} 与你彻底断路：停止侵蚀，每夜衰减 ${ABYSS.REBEL_ISOLATED_DECAY} 魂。`, 'good');
      rb.isolated = true;
      if (rb.size <= 0) {
        L.rebels = L.rebels.filter(x => x !== rb);
        log(`被隔离的叛军 #${rb.id} 已自行消散。`, 'good');
      }
      continue;
    }

    if (rb.isolated) {
      rb.isolated = false;
      rb.stage = 'occupy';
      rebelPlanIntent(rb);
      log(`叛军 #${rb.id} 重新接通路线，恢复为占据状态；明夜将向 ${rebelIntentText(rb)} 推进。`, 'bad');
      rebelWarn(rb, dist[rb.plat]);
      continue;
    }

    if (!rb.intent.length && !rb.mission) { rebelPlanIntent(rb); continue; }
    const planned = rb.intent.slice();
    let at = rb.plat, cut = false;
    for (const next of planned) {
      if (!lowerConnected(at, next)) { cut = true; break; }
      at = next;
    }
    if (cut) {
      rb.intent = [];
      rebelPlanIntent(rb);
      log(`你切断了叛军 #${rb.id} 的预告路线：它今夜停止移动和成长，改向 ${rebelIntentText(rb)}。`, 'good');
      continue;
    }

    const beforeStage = rb.stage;
    if (rb.rush && L.rage >= 80 && beforeStage !== 'seed') rb.size += ABYSS.REBEL_RUSH;
    if (beforeStage === 'occupy') rb.size += ABYSS.REBEL_OCCUPY_GROW;
    else if (beforeStage === 'entrenched') rb.size += ABYSS.REBEL_GROW;
    for (const next of planned) {
      rb.plat = next;
      pollutePlatform(next);
      if (rb.plat === L.plat) break;
    }
    if (rb.mission === 'road' && L.rage >= 60 && rb.plat === rb.target && rb.plat !== L.plat) {
      const edge = lowerConnected(rb.target, rb.far);
      if (edge?.built) {
        edge.broken = edge.sabotaged = true;
        edge.reopenDay = L.day + ABYSS.REBEL_BLOCK_DAYS + 1;
        log('叛军截断 #' + rb.target + '至#' + rb.far + '，深渊第 ' + edge.reopenDay + ' 天恢复。', 'bad');
      }
    }
    if (rb.mission === 'vein' && L.rage >= 70 && rb.target === L.veinNode && lowerConnected(rb.plat, rb.target)) rb.holdsVein = true;
    if (beforeStage === 'seed') rb.stage = 'occupy';
    else if (beforeStage === 'occupy') rb.stage = 'entrenched';

    if (rb.stage !== beforeStage) {
      const growth = beforeStage === 'occupy' ? `，规模 +${ABYSS.REBEL_OCCUPY_GROW}` : '';
      log(`叛军 #${rb.id} 由${REBEL_STAGE_NAME[beforeStage]}转为${REBEL_STAGE_NAME[rb.stage]}${growth}，抵达平台 #${rb.plat}。`, 'bad');
    }
    if (rb.plat !== L.plat) {
      rebelPlanIntent(rb);
      const nowDist = lowerBfs(L.plat)[rb.plat];
      rebelWarn(rb, nowDist);
    }
  }

  mergeRebelsAtPlatforms();
  const attackers = L.rebels.filter(rb => rb.plat === L.plat);
  for (const rb of attackers) {
    log(`叛军 #${rb.id}（×${rb.size}）沿预告路线追上了你！`, 'bad');
    if (!rebelBattle(rb) || S.over) return;
  }
}

function lowerEndDay() {
  const L = S.lower;
  // 怨气侵蚀：滞留深渊每日被动 +2，且深渊中怨气不再自然衰减
  //（软压力：待得越久，可带出兵力越少；主要靠空台休整或注入敌军主动调节）
  L.rage = Math.min(100, L.rage + ABYSS.RAGE_ERODE);
  log(`深渊侵蚀着你的神志：怨气 +${ABYSS.RAGE_ERODE}（现 ${Math.round(L.rage)}%）。`, 'bad');
  if (L.rage < 10) {
    const loss = Math.ceil(L.army * 0.05);
    L.army -= loss;
    log(`怨气过低，怨魂开始消散：-${loss}（现 ${L.army}）。`, 'bad');
  }
  // 叛军在场每日额外侵蚀：每支 +1——叛军是你散出去的怨气，留着就是慢性失血
  const activeRebels = activeRebelCount(L);
  if (activeRebels) {
    const extra = activeRebels * ABYSS.REBEL_ERODE;
    L.rage = Math.min(100, L.rage + extra);
    log(`${activeRebels} 支已占据/盘踞且仍可达的叛军引发共鸣：额外 +${extra} 怨气（现 ${Math.round(L.rage)}%）。`, 'bad');
  }
  // 叛军阶段：已有叛军成长并逼近（追上即战）
  rebelPhase();
  if (S.over) return;
  // 新叛变掷骰（实体化为叛军单位）：≥60%→5%/3%；≥70%→10%/3%；≥80%→20%/5%；≥90%→50%/10%
  // 场上已达 REBEL_MAX 支时，倒戈者并入现有叛军（不新增单位）
  const roll = L.rage >= 90 ? [0.5, 0.20] : L.rage >= 80 ? [0.2, 0.10]
             : L.rage >= 70 ? [0.1, 0.06] : L.rage >= 60 ? [0.05, 0.06] : null;
  if (roll && gameRandom() < roll[0]) {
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
  for (const edge of L.edges) {
    if (!edge.reopenDay || edge.reopenDay > L.day) continue;
    edge.broken = false;
    delete edge.reopenDay;
    log('通道 #' + edge.a + '至#' + edge.b + ' 已恢复。', 'good');
  }
  if (L.day > ABYSS.MAX_DAY) {
    log('时限已到，深渊将你挤回了地面！', 'bad');
    exitAbyss(true);
    return;
  }
  // 深渊日结只刷新日技，不发放地面历练点。
  refreshCommanderDay();
  log(`—— 深渊第 ${L.day}/${ABYSS.MAX_DAY} 天（外界第 ${S.day} 天冻结中）——`, 'day');
  if (typeof storyStep === 'function') storyStep('lower', 'day');
}

function exitAbyss(forced) {
  if (typeof ucamReset === 'function') ucamReset();
  const L = S.lower;
  // 可带出兵力 = 征服部落兵 × (1 - 怨气/100)（文档：怨气满带出为 0）
  const takeout = Math.floor(L.conquered * lowerCarryRate(L));
  if (takeout > 0) {
    // 按 5:3:1:1 取整；后续兵种不能超过剩余人数，避免小批次凭空多带兵。
    const sw = Math.round(takeout * 0.5);
    const sh = Math.min(takeout - sw, Math.round(takeout * 0.3));
    const dr = Math.min(takeout - sw - sh, Math.round(takeout * 0.1));
    const bo = takeout - sw - sh - dr;
    S.player.sword += sw; S.player.shield += sh; S.player.dragoon += dr; S.player.bomber += bo;
    log(`部落兵整编：剑客 +${sw}、盾兵 +${sh}、龙骑士 +${dr}、投弹手 +${bo}。`, 'good');
  }
  log(`离开深渊：征服 ${L.conquered} 部落兵，带出 ${takeout}（怨气 ${Math.round(L.rage)}%）。${forced ? '（强制）' : ''}`, takeout ? 'good' : 'bad');
  if (typeof tutorialEvent === 'function') tutorialEvent('exit');

  // 地面时间流逝统一走中层完整世界日结：追兵、补给、断粮、蹂躏、重建和撤离时间线
  // 都逐夜推进；玩家不在地面，因此不结算超编驻扎、安全房长驻税或中层遭遇战。
  const fromDay = S.day;
  const intended = { x: S.returnRoom.x, y: S.returnRoom.y };
  const validReturn = (q) => q && inMap(q.x, q.y) && !room(q.x, q.y).collapsed && !room(q.x, q.y).base;
  const nearestReturn = (origin) => {
    if (validReturn(origin)) return { x: origin.x, y: origin.y };
    let pool = S.rooms.filter(r => r.tunnel && !r.collapsed && !r.base);
    if (!pool.length) pool = S.rooms.filter(r => !r.collapsed && !r.base);
    pool.sort((a, b) => (Math.abs(a.x - origin.x) + Math.abs(a.y - origin.y))
      - (Math.abs(b.x - origin.x) + Math.abs(b.y - origin.y)));
    return pool.length ? { x: pool[0].x, y: pool[0].y } : { x: S.spawn.x, y: S.spawn.y };
  };
  if (typeof chargeSafeVisits === 'function') chargeSafeVisits(null);
  S.safeShelterTonight = false;
  S.safeStreak = 0;
  let pursuitTarget = nearestReturn(intended);
  for (let i = 0; i < L.outsideDays; i++) {
    pursuitTarget = nearestReturn(pursuitTarget);
    advanceMidWorldNight(pursuitTarget);
  }
  const actualReturn = nearestReturn(pursuitTarget);
  log(`地面完整推进 ${L.outsideDays} 天：第 ${fromDay} 天 → 第 ${S.day} 天。`, 'day');
  if (actualReturn.x !== intended.x || actualReturn.y !== intended.y)
    log(`原甬道出口 (${intended.x},${intended.y}) 已经坍塌，改从 (${actualReturn.x},${actualReturn.y}) 返回。`, 'bad');

  S.returnRoom = actualReturn;
  S.player.x = actualReturn.x;
  S.player.y = actualReturn.y;
  S.selected = room(actualReturn.x, actualReturn.y);
  S.lower = null;
  S.layer = 'mid';
  if (typeof sfx === 'function') sfx('warp-mid');
  S.pendingEdge = null;
  S.pendingCell = null;
  S.spaceSel = null;
  pushAnim({ kind: 'warp', mode: 'surface', dest: 'mid', dur: 1700 });
  startAnims();
  buildActionPanel();
  log('你回到了「大地之殇」。');
  callRoyalGuard();
  resolveRoomBattles(); // 堵在出口的敌军会立即接战
}

/* 部落模型：名称、地图短标和核心特性共用一份资料，避免说明与数值脱节。 */
const TRIBE_INFO = [
  { key: 'tusk', name: '獠牙兽人', mark: '獠', trait: '强攻 · 战力×1.1 · 奖励+2', color: '#b84a34' },
  { key: 'spider', name: '蛛群', mark: '蛛', trait: '群袭 · 规模×1.2 · 英魂返还80%', color: '#76509a' },
  { key: 'stone', name: '石灵', mark: '岩', trait: '坚守 · 战胜后净损-20%', color: '#68766a' },
];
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

/* 游荡魂火：停驻在台面上的无主魂焰，而非普通发光点。
 * 锚点由当前平台的投影中心和椭圆半径计算，平移、缩放、相机跟随时都会一同移动。 */
function drawWanderingSoulfire(cx, cy, rx, ry, count, seed) {
  const t = nowMs();
  const sc = Math.max(0.7, Math.min(1.32, T / 92));
  // 略靠前侧，既在台面内，也不和平台编号、部落模型重叠。
  const ax = cx - rx * 0.2, ay = cy + ry * 0.13;
  const n = Math.min(3, Math.max(1, Math.ceil(count / 2)));
  ctx.save();
  ctx.translate(ax, ay);
  ctx.scale(sc, sc);

  // 魂火贴台的冷光倒影，先画以免压住火焰。
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 18);
  glow.addColorStop(0, 'rgba(124,242,232,.34)');
  glow.addColorStop(0.42, 'rgba(73,174,215,.15)');
  glow.addColorStop(1, 'rgba(73,174,215,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.ellipse(0, 1.5, 18, 5, 0, 0, Math.PI * 2); ctx.fill();

  for (let i = 0; i < n; i++) {
    const phase = t / 660 + seed * 0.91 + i * 1.83;
    const x = (i - (n - 1) / 2) * 8 + Math.sin(phase * 0.76) * 1.35;
    const y = Math.sin(phase) * 1.6 - i * 0.55;
    const h = 13 + (i % 2) * 2.3;
    // 外焰：上窜的泪滴轮廓，青蓝而非单一圆形光点。
    const flame = ctx.createLinearGradient(0, -h, 0, 3);
    flame.addColorStop(0, 'rgba(189,255,244,.28)');
    flame.addColorStop(0.52, 'rgba(89,215,218,.88)');
    flame.addColorStop(1, 'rgba(45,112,170,.92)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(x, -h);
    ctx.quadraticCurveTo(x + 7.2, -h * 0.42, x + 5.4, -2.5);
    ctx.quadraticCurveTo(x + 4.2, 3.3, x, 3.9);
    ctx.quadraticCurveTo(x - 5.3, 2.8, x - 4.8, -2.7);
    ctx.quadraticCurveTo(x - 6.5, -h * 0.45, x, -h);
    ctx.fill();
    // 魂核：让它更像被束缚的意识，而不只是火把。
    ctx.fillStyle = '#e0fff5';
    ctx.shadowColor = '#9df7ec'; ctx.shadowBlur = 7;
    ctx.beginPath(); ctx.arc(x, -2.5, 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    // 逸散火星，强化“游荡”的不稳定感。
    ctx.fillStyle = 'rgba(181,255,242,.72)';
    ctx.beginPath(); ctx.arc(x + Math.sin(phase * 1.2) * 5.5, -h - 2.5, 1.1, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // 数量常驻但克制，不抢占台面主体；详细用途仍由悬停说明承担。
  ctx.save();
  ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#d0fff4'; ctx.shadowColor = 'rgba(36,115,150,.9)'; ctx.shadowBlur = 4;
  ctx.fillText(`×${count}`, ax, ay + 13 * sc);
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

/* 王城地脉平台：破碎的八方岩盘。只有怨气达到 70 后才显露，低怨气时仍伪装为普通台地。 */
function veinPlatformOutline(cx, cy, rx, ry, yOff) {
  const teeth = [1.06, 0.82, 0.97, 0.76, 1.08, 0.84, 0.95, 0.78, 1.04, 0.8, 0.98, 0.75, 1.07, 0.83, 0.96, 0.79];
  return teeth.map((k, i) => {
    const a = i / teeth.length * Math.PI * 2;
    return [cx + Math.cos(a) * rx * k, cy + (yOff || 0) + Math.sin(a) * ry * k];
  });
}

function drawVeinCracks(cx, cy, rx, ry, linked) {
  const pulse = 0.68 + 0.32 * Math.sin(nowMs() / 300);
  const color = linked ? '#e6a8ff' : '#c271ed';
  ctx.save();
  ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = (linked ? 13 : 8) * pulse;
  ctx.lineWidth = linked ? 2.6 : 1.9;
  const branches = [
    [[-0.55, 0.05], [-0.2, -0.13], [0.02, 0.04], [0.45, -0.12], [0.66, 0.02]],
    [[0.02, 0.04], [-0.1, 0.45]], [[0.21, -0.02], [0.34, 0.42]],
    [[-0.2, -0.13], [-0.38, -0.46]], [[0.45, -0.12], [0.55, -0.43]],
  ];
  for (const pts of branches) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(cx + x * rx, cy + y * ry) : ctx.moveTo(cx + x * rx, cy + y * ry));
    ctx.stroke();
  }
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(cx, cy, rx * 0.13 * pulse, ry * 0.16 * pulse, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* 世界距离 2.2 的地脉感应圈；用投影多边形保持与实际接通判定一致。 */
function drawVeinSenseRing(vein) {
  if (!vein) return;
  ctx.save();
  ctx.fillStyle = 'rgba(182,100,232,.07)'; ctx.strokeStyle = 'rgba(216,145,250,.72)';
  ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = i / 48 * Math.PI * 2;
    const P = proj(vein.x + Math.cos(a) * 2.2, vein.y + Math.sin(a) * 2.2);
    i ? ctx.lineTo(P[0], P[1]) : ctx.moveTo(P[0], P[1]);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
  const [cx, cy] = proj(vein.x, vein.y);
  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#dfa9f4';
  ctx.fillText('地脉感应范围', cx, cy - 2.2 * PROJ_DY * T - 7);
  ctx.restore();
}

/* 怨壤：人工从裂渊扯出的碎岩。它是小而不稳的紫红残片，不与王城地脉的环坛混淆。 */
function riftOutline(cx, cy, rx, ry, down) {
  const pts = [[-0.98, 0.04], [-0.58, -0.72], [0.13, -0.96], [0.92, -0.36],
    [0.74, 0.56], [0.2, 0.92], [-0.7, 0.62]];
  return pts.map(([x, y]) => [cx + x * rx, cy + y * ry + (down || 0)]);
}

function drawRiftCracks(cx, cy, rx, ry) {
  const t = nowMs() / 700;
  ctx.save(); ctx.strokeStyle = 'rgba(245,121,202,.88)'; ctx.shadowColor = '#c947a1'; ctx.shadowBlur = 6;
  ctx.lineWidth = 1.55;
  ctx.beginPath(); ctx.moveTo(cx - rx * .58, cy + ry * .10); ctx.lineTo(cx - rx * .12, cy - ry * .08);
  ctx.lineTo(cx + rx * .16, cy + ry * .17 + Math.sin(t) * .6); ctx.lineTo(cx + rx * .58, cy - ry * .02); ctx.stroke();
  ctx.fillStyle = 'rgba(255,164,221,.75)'; ctx.beginPath(); ctx.arc(cx + rx * .16, cy + ry * .17, 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* 空间构筑的确认不该只留在侧栏日志里。提示贴在实际目标旁，既能看见本次消耗，
 * 也能明确当前是“预览”还是“下一步就会落子”；它只在选点时绘制，不占用常驻 UI。 */
function abyssChipPath(x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') { ctx.roundRect(x, y, w, h, r); return; }
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function drawAbyssActionChip(ax, ay, title, detail, color) {
  const h = 38, pad = 10;
  ctx.save();
  ctx.font = 'bold 11px sans-serif';
  const contentW = Math.max(ctx.measureText(title).width, ctx.measureText(detail).width) + pad * 2;
  const w = Math.min(Math.max(148, contentW), Math.max(148, VW - 16));
  const x = Math.max(8, Math.min(VW - w - 8, ax - w / 2));
  let y = ay - T * 0.38 - h - 11, pointsDown = true;
  if (y < 8) { y = Math.min(VH - h - 8, ay + T * 0.3 + 10); pointsDown = false; }
  const px = Math.max(x + 13, Math.min(x + w - 13, ax));

  // 小箭头先画在卡片后面，使提示仍然明确指向实际会改变的目标。
  ctx.fillStyle = 'rgba(27,20,43,.94)'; ctx.strokeStyle = color; ctx.lineWidth = 1.25;
  ctx.beginPath();
  if (pointsDown) {
    ctx.moveTo(px - 5, y + h - 1); ctx.lineTo(px, y + h + 6); ctx.lineTo(px + 5, y + h - 1);
  } else {
    ctx.moveTo(px - 5, y + 1); ctx.lineTo(px, y - 6); ctx.lineTo(px + 5, y + 1);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.shadowColor = 'rgba(8,5,16,.78)'; ctx.shadowBlur = 8;
  abyssChipPath(x, y, w, h, 8); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbf5ff'; ctx.fillText(title, x + w / 2, y + 12);
  ctx.font = '10px sans-serif'; ctx.fillStyle = color; ctx.fillText(detail, x + w / 2, y + 27);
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
  // 空间构筑选目标时临时拉远视野：构筑/移动纳入 4 格内平台，裂渊聚廊纳入全图。
  const pcCam = S.pendingCell;
  if (!S.over && pcCam && pcCam.startsWith('space')) {
    for (const p of L.platforms) {
      if (pcCam !== 'space-fold' && platDist(cur0, p) > spaceRange()) continue;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  // 聚廊只在选终点时短暂展示全图；留出平台边缘和标签的最小余量，避免整个地图缩得像小地图。
  const fitFold = pcCam === 'space-fold';
  const needW = (maxX - minX) + (fitFold ? 2.0 : 3.5);
  const needH = (maxY - minY) * PROJ_DY + (fitFold ? 1.15 : 2);
  let tT = Math.min(VW / 7.5, VH / 4.2, mapView.w / needW, mapView.h / needH);
  let ccx = (minX + maxX) / 2, ccy = (minY + maxY) / 2;
  const landmark = typeof activeLandmarkFocus === 'function' ? activeLandmarkFocus('lower') : null;
  if (landmark) { ccx = landmark.wx; ccy = landmark.wy; tT = Math.min(VW / 7.5, VH / 4.2) * 1.08; }
  const centerY = mapView.y + mapView.h * 0.5;
  camSet(mapView.x + mapView.w * 0.5 - (ccx + ccy * PROJ_DX) * tT,
         centerY - ccy * PROJ_DY * tT, tT);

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
  const birth = anims.find(a => a.kind === 'cross-birth');   // 旧存档兼容：交汇动画期间抑制静态显示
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
      if (e.fold) {
        // 聚廊是永久捷径：以低饱和深紫微光标出路径，不再覆盖平台或放置文字。
        ctx.save();
        ctx.strokeStyle = 'rgba(126,74,158,.26)'; ctx.shadowColor = '#70458c'; ctx.shadowBlur = 7; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
        ctx.strokeStyle = '#895aa7'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
        ctx.strokeStyle = 'rgba(208,180,224,.58)'; ctx.lineWidth = 1; ctx.setLineDash([7, 6]);
        ctx.beginPath(); ctx.moveTo(A[0], A[1] - 1.2); ctx.lineTo(B[0], B[1] - 1.2); ctx.stroke(); ctx.setLineDash([]);
        ctx.restore();
      } else {
        ctx.strokeStyle = e.built ? '#8a6ae0' : '#5a4a78'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
        ctx.strokeStyle = 'rgba(200,180,255,.25)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(A[0], A[1] - 2); ctx.lineTo(B[0], B[1] - 2); ctx.stroke();
      }
    }
  }

  // 共用同一段路线时合并为一支更粗的箭头；×N 表示同夜会沿该段汇流的叛军数。
  for (const seg of rebelIntentSegments(L)) {
    const fp = lowerPlat(seg.from), tp = lowerPlat(seg.to);
    if (!fp || !tp) continue;
    const A = proj(fp.x, fp.y), B = proj(tp.x, tp.y);
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len, uy = dy / len;
    const ax = B[0] - ux * 25, ay = B[1] - uy * 14;
    ctx.save();
    ctx.strokeStyle = seg.stage === 'seed' ? 'rgba(156,104,99,.56)' :
      seg.stage === 'entrenched' ? 'rgba(182,80,75,.8)' : 'rgba(170,91,84,.68)';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = (seg.stage === 'entrenched' ? 2.5 : 1.8) + Math.min(2, (seg.count - 1) * .9);
    ctx.setLineDash([7, 6]);
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - ux * 9 - uy * 5, ay - uy * 9 + ux * 5);
    ctx.lineTo(ax - ux * 9 + uy * 5, ay - uy * 9 - ux * 5);
    ctx.closePath(); ctx.fill();
    if (seg.count > 1) {
      const lx = (A[0] + B[0]) / 2 - uy * 9, ly = (A[1] + B[1]) / 2 + ux * 9;
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(27,17,31,.88)';
      ctx.strokeText(`会合×${seg.count}`, lx, ly);
      ctx.fillStyle = '#e6a092'; ctx.fillText(`会合×${seg.count}`, lx, ly);
    }
    ctx.restore();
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
    const isVein = L.royalVein === p.id && (L.rage >= 70 || L.veinStoryRevealed);
    const isRift = !!p.rift;
    // 台体侧面
    if (isVein) {
      const vt = veinPlatformOutline(cx, cy, rx * 1.08, ry * 1.12, 0);
      const vb = veinPlatformOutline(cx, cy, rx * 1.08, ry * 1.12, T * 0.16 * dk);
      poly(vt.slice(0, 9).concat(vb.slice(0, 9).reverse()), '#2c173b');
      poly(vb, '#1d122a');
    } else if (isRift) {
      const rt = riftOutline(cx, cy, rx * 0.78, ry * 0.82, 0);
      const rb = riftOutline(cx, cy, rx * 0.78, ry * 0.82, T * 0.12 * dk);
      poly(rt.concat(rb.slice().reverse()), '#30162f');
      poly(rb, '#1d101f');
    } else {
      ctx.beginPath();
      ctx.ellipse(cx, cy + T * 0.13 * dk, rx, ry, 0, 0, Math.PI);
      ctx.lineTo(cx - rx, cy);
      ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fillStyle = '#4a4058'; ctx.fill();
    }
    // 台面（岩石，提亮 + 顶部轮廓光）
    const g = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
    if (isVein) {
      g.addColorStop(0, L.veinLinked ? '#784f88' : '#5c356f'); g.addColorStop(1, '#26172f');
      poly(veinPlatformOutline(cx, cy, rx * 1.08, ry * 1.12, 0), g, 'rgba(226,165,250,.82)');
      drawVeinCracks(cx, cy, rx, ry, L.veinLinked);
      ctx.strokeStyle = L.veinLinked ? 'rgba(230,170,250,.95)' : 'rgba(210,130,240,.75)';
      ctx.lineWidth = L.veinLinked ? 3 : 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.ellipse(cx, cy, rx * 1.08 + 8, ry * 1.12 + 6, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      // 裂环表示投影，对勾表示已接通；战略名称仍由屏外箭头与悬浮卡提供。
      const sy = cy - ry * 1.12 - 12;
      ctx.save(); ctx.shadowColor = '#8c44b1'; ctx.shadowBlur = 6;
      if (L.veinLinked) {
        ctx.strokeStyle = '#e7c5f7'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(cx - 6, sy); ctx.lineTo(cx - 1, sy + 5); ctx.lineTo(cx + 8, sy - 6); ctx.stroke();
      } else {
        ctx.strokeStyle = '#d69af0'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.arc(cx, sy, 8, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#edc4ff';
        for (let si = 0; si < 3; si++) {
          const sa = si / 3 * Math.PI * 2 - Math.PI / 2;
          ctx.beginPath(); ctx.arc(cx + Math.cos(sa) * 8, sy + Math.sin(sa) * 8, 1.8, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    } else if (isRift) {
      const rg = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
      rg.addColorStop(0, '#703050'); rg.addColorStop(.55, '#48203f'); rg.addColorStop(1, '#29152b');
      poly(riftOutline(cx, cy, rx * .78, ry * .82, 0), rg, 'rgba(242,120,199,.72)');
      drawRiftCracks(cx, cy, rx * .73, ry * .74);
    } else {
      g.addColorStop(0, '#a89ec2'); g.addColorStop(1, '#6e6684');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(215,205,245,.55)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    }
    // 远景压暗（纵深氛围，减轻）
    if (depth < 0.85 && !isVein && !isRift) {
      ctx.fillStyle = `rgba(18,14,30,${(0.85 - depth) * 0.28})`;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    }

    // 污染落在平台本体：暗褐污痕与裂纹随平台移动，色彩克制以免抢过交互高亮。
    if (isPlatformPolluted(p, L)) {
      ctx.save();
      ctx.fillStyle = 'rgba(79,42,48,.27)';
      ctx.beginPath(); ctx.ellipse(cx, cy, rx * .9, ry * .82, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(166,91,82,.6)'; ctx.lineWidth = 1.4;
      for (let ci = 0; ci < 4; ci++) {
        const seed = ((p.id + 3) * (ci + 5) * 37) % 100 / 100;
        const sx = cx + (seed - .5) * rx * 1.15;
        const sy = cy + (((seed * 7) % 1) - .5) * ry * .82;
        const dir = ci % 2 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + dir * rx * .13, sy + ry * .13);
        ctx.lineTo(sx + dir * rx * .24, sy + ry * .02);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(139,73,69,.58)'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 1, ry + 1, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // 高亮：当前 / 可达 / 空间波动目标
    const pc = S.pendingCell;
    const inRange = platDist(cur, p) <= spaceRange();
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
    } else if (!S.over && pc === 'space-fold' && p.id !== L.plat && platDist(cur, p) >= ABYSS.FOLD_MIN_DIST) {
      ctx.strokeStyle = 'rgba(210,139,255,.72)'; ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.ellipse(cx, cy, rx + 4, ry + 3, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    } else if (!S.over && !pc && lowerConnected(L.plat, p.id) && S.ap >= 1) {
      ctx.strokeStyle = 'rgba(140,120,220,.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 3, ry + 2, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (L.keyTarget === p.id) {
      ctx.strokeStyle = '#f0c95a'; ctx.lineWidth = 3; ctx.setLineDash([7, 4]);
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 7, ry + 5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }

    // 标记
    ctx.textAlign = 'center';
    let my = cy - ry * 0.5;
    const soulClashNow = p.id === L.plat && anims.some(a => a.kind === 'soulclash'
      && nowMs() >= a.start - 30 && nowMs() < a.start + a.dur + 80
      && Math.abs(a.wx - p.x) < 0.5 && Math.abs(a.wy - p.y) < 0.5);
    if (p.tribe > 0 && !soulClashNow) {
      // 部落实体模型（按类型与数量：≤15 一个 / ≤25 两个 / >25 三个）
      const tribeMeta = TRIBE_INFO[p.tribeKind] || TRIBE_INFO[0];
      const nT = p.tribe > 25 ? 3 : p.tribe > 15 ? 2 : 1;
      const spread = rx * 0.24;
      for (let ti = 0; ti < nT; ti++)
        drawTribe(cx + (ti - (nT - 1) / 2) * spread - rx * 0.06, cy + ry * 0.15, T / 115, p.tribeKind);
      // 固定短标：即使模型缩得很小，也能立即看出獠/蛛/岩与规模。
      const labelX = cx + (nT - 1) / 2 * spread + rx * 0.12;
      const labelY = cy + ry * 0.15;
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(22,14,28,.9)';
      ctx.strokeText(`${tribeMeta.mark} ${p.tribe}`, labelX, labelY);
      ctx.fillStyle = tribeMeta.color;
      ctx.fillText(`${tribeMeta.mark} ${p.tribe}`, labelX, labelY);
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
      drawWanderingSoulfire(cx, cy, rx, ry, p.wisp, p.id);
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
    // 怨壤已有独占的紫红碎岩轮廓与裂纹，不再在实体上重复贴名称。
    ctx.font = '9px sans-serif'; ctx.fillStyle = 'rgba(200,190,220,.5)';
    ctx.fillText(`#${p.id}`, cx, cy + ry * 0.8);

    if (L.rebels.some(rb => rb.mission && !rb.isolated && rb.target === p.id)) {
      ctx.save(); ctx.strokeStyle = '#ef6459'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 6, ry + 5, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    // 叛军阶段：萌芽较淡，占据清晰，盘踞最强；两跳封锁圈内加快脉冲。
    const rbs = L.rebels.filter(r => r.plat === p.id);
    if (rbs.length) {
      rbs.forEach(normalizeRebel);
      const tot = rbs.reduce((s, r) => s + r.size, 0);
      const strongest = rbs.reduce((a, b) => REBEL_STAGE_RANK[a.stage] >= REBEL_STAGE_RANK[b.stage] ? a : b);
      const distP = bfsHome ? bfsHome[p.id] : undefined;
      const locked = distP !== undefined && distP <= 2;
      const pulse = locked ? 0.5 + 0.5 * Math.sin(nowMs() / 160) : 0.75 + 0.25 * Math.sin(nowMs() / 500);
      const baseAlpha = strongest.stage === 'seed' ? .38 : strongest.stage === 'entrenched' ? .72 : .56;
      ctx.strokeStyle = `rgba(181,70,61,${baseAlpha * pulse + .18})`;
      ctx.lineWidth = strongest.stage === 'entrenched' ? 3 : locked ? 2.5 : 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.ellipse(cx, cy, rx + 3, ry + 2, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      const nR = Math.min(6, Math.max(1, Math.ceil(tot / 3)));
      ctx.save();
      ctx.globalAlpha = strongest.stage === 'seed' ? .58 : strongest.stage === 'occupy' ? .82 : 1;
      for (let i = 0; i < nR; i++)
        drawRebelWraith(cx - (nR - 1) * T * 0.09 + i * T * 0.18, cy + ry * 0.12, T / 100, i * 1.3 + p.id);
      ctx.restore();
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
      ctx.fillStyle = strongest.stage === 'seed' ? '#d7aaa1' : strongest.stage === 'entrenched' ? '#ff806d' : '#e79784';
      ctx.shadowColor = 'rgba(160,54,48,.65)'; ctx.shadowBlur = strongest.stage === 'entrenched' ? 6 : 3;
      ctx.fillText(`${REBEL_STAGE_NAME[strongest.stage]} ${tot}`, cx + (nR - 1) * T * 0.09 + T * 0.12, cy + ry * 0.12);
      ctx.shadowBlur = 0;
    }

    // 怨魂军团（当前平台，含移动动画偏移）；魂战期间由演出接管阵型。
    if (p.id === L.plat && L.army > 0 && !soulClashNow) {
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

  const vein = L.royalVein !== null ? lowerPlat(L.royalVein) : null;
  if (vein && L.rage >= 70 && typeof drawLandmarkArrow === 'function'
      && !(typeof activeLandmarkFocus === 'function' && activeLandmarkFocus('lower'))) {
    drawLandmarkArrow(vein.x, vein.y, L.veinLinked ? `地脉入口 #${L.veinNode}` : '王城地脉投影',
      L.veinLinked ? '#e6a8ff' : '#bf72e4');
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
  const veinMarkX = bx + bw * 0.7;
  ctx.strokeStyle = '#e5b3f7'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(veinMarkX, by - 2); ctx.lineTo(veinMarkX, by + 11); ctx.stroke();
  ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#e5b3f7';
  ctx.fillText('70·地脉', veinMarkX, by + 18);
  // 天数与战果（右下）
  ctx.textAlign = 'right'; ctx.fillStyle = '#c9b8e8'; ctx.font = '11px sans-serif';
  ctx.fillText(`深渊第 ${L.day}/${ABYSS.MAX_DAY} 天　怨魂 ${L.army}　已征服 ${L.conquered}`, VW - 14, VH - 12);

  // 空间波动辅助：移动平台的范围圆 / 已选通道高亮
  if (S.pendingCell === 'space-move' && S.spaceSel && S.spaceSel.plat !== null) {
    const sp = lowerPlat(S.spaceSel.plat);
    const [scx, scy] = proj(sp.x, sp.y);
    ctx.strokeStyle = 'rgba(217,123,58,.5)'; ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.ellipse(scx, scy, spaceRange() * T, spaceRange() * PROJ_DY * T, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // 悬停落点预览：显示整座幽灵平台，以及移动后真正保留/接驳/绷断的道路。
    // y 轴在画面中被压缩，必须按世界坐标判定，不能让玩家靠屏幕距离猜规则。
    if (L.hoverPos) {
      const [rawX, rawY] = L.hoverPos;
      const hx = Math.min(ABYSS.W, Math.max(0.3, rawX));
      const hy = Math.min(ABYSS.H, Math.max(0.3, rawY));
      const [hpx, hpy] = proj(hx, hy);
      const inCircle = Math.hypot(rawX - sp.x, rawY - sp.y) <= spaceRange();
      const tooClose = L.platforms.some(q => q.id !== sp.id && Math.hypot(q.x - hx, q.y - hy) < 1.2);
      const docks = inCircle && !tooClose
        ? L.platforms.filter(q => q.id !== sp.id && !lowerConnected(sp.id, q.id)
            && Math.hypot(q.x - hx, q.y - hy) < ABYSS.DOCK_RANGE)
        : [];

      if (inCircle && !tooClose) {
        const kept = [], snapped = [];
        for (const e2 of L.edges) {
          if (e2.broken || (e2.a !== sp.id && e2.b !== sp.id)) continue;
          const other = lowerPlat(e2.a === sp.id ? e2.b : e2.a);
          const oldLen = Math.hypot(sp.x - other.x, sp.y - other.y);
          const newLen = Math.hypot(hx - other.x, hy - other.y);
          (newLen <= Math.max(ABYSS.SNAP_RANGE, oldLen * 1.5) ? kept : snapped).push(other);
        }

        // 最终道路按真实的穿台规则画成落点→经过平台→终点的链，而不是一根穿台直线。
        const drawRoad = (other, color, dash) => {
          const chain = [{ x: hx, y: hy },
            ...passThroughPts(hx, hy, other.x, other.y, sp.id, other.id).map(id => lowerPlat(id)),
            other];
          ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.setLineDash(dash);
          ctx.beginPath();
          chain.forEach((q, i) => {
            const [x, y] = proj(q.x, q.y);
            if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          });
          ctx.stroke(); ctx.setLineDash([]);
        };

        for (const q of kept) drawRoad(q, 'rgba(205,165,244,.88)', [7, 5]);
        for (const q of docks) drawRoad(q, 'rgba(105,225,165,.92)', [5, 4]);

        // 会被拉断的旧通道用红色残线和叉号预警。
        for (const q of snapped) {
          const [qx, qy] = proj(q.x, q.y);
          ctx.strokeStyle = 'rgba(232,82,72,.78)'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
          ctx.beginPath(); ctx.moveTo(hpx, hpy); ctx.lineTo(qx, qy); ctx.stroke(); ctx.setLineDash([]);
          const mx = (hpx + qx) / 2, my = (hpy + qy) / 2;
          ctx.lineWidth = 2.5; ctx.beginPath();
          ctx.moveTo(mx - 5, my - 5); ctx.lineTo(mx + 5, my + 5);
          ctx.moveTo(mx + 5, my - 5); ctx.lineTo(mx - 5, my + 5); ctx.stroke();
        }

        // 可自动接驳的平台加绿圈，和对应绿色预览道路形成一一对应。
        for (const q of docks) {
          const [qx, qy] = proj(q.x, q.y);
          ctx.strokeStyle = 'rgba(105,225,165,.94)'; ctx.lineWidth = 2.5;
          ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.ellipse(qx, qy, T * 0.62, T * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }

        // 幽灵平台按目标位置的纵深缩放，大小与真正落下后的平台一致。
        const depth = Math.min(1, Math.max(0, (hy - 0.4) / (ABYSS.H - 1.4)));
        const dk = 0.8 + 0.3 * depth, grx = T * 0.66 * dk, gry = T * 0.27 * dk;
        ctx.fillStyle = docks.length ? 'rgba(91,190,145,.24)' : 'rgba(186,126,221,.25)';
        ctx.beginPath(); ctx.ellipse(hpx, hpy + T * 0.1 * dk, grx, gry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = docks.length ? 'rgba(129,224,177,.3)' : 'rgba(220,177,244,.3)';
        ctx.beginPath(); ctx.ellipse(hpx, hpy, grx, gry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = docks.length ? 'rgba(121,235,177,.95)' : 'rgba(225,180,250,.92)';
        ctx.lineWidth = 2.5; ctx.setLineDash([7, 5]);
        ctx.beginPath(); ctx.ellipse(hpx, hpy, grx + 3, gry + 2, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#f0d7ff';
        const parts = ['落点预览'];
        if (docks.length) parts.push(`接驳 ${docks.length}`);
        if (snapped.length) parts.push(`绷断 ${snapped.length}`);
        ctx.fillText(parts.join(' · '), hpx, hpy - gry - 10);
        drawAbyssActionChip(hpx, hpy, `徙台 #${sp.id} → 此处`,
          `${spaceTier(L).ap} AP · ${S.spaceSel.pos ? '再点或 Enter 确认' : '单击锁定落点'}`,
          docks.length ? '#8de6b2' : '#e5b7f5');
      } else {
        // 无效位置只显示红色幽灵轮廓及原因，不预演不存在的道路。
        ctx.strokeStyle = 'rgba(235,80,70,.9)'; ctx.lineWidth = 2.5; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.ellipse(hpx, hpy, T * 0.58, T * 0.24, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ff9b91';
        ctx.fillText(!inCircle ? '超出徙台范围' : '落点与平台重叠', hpx, hpy - T * 0.34);
      }
    }
  }
  // 空间波动辅助：筑路悬停预览——主通道橙虚线 + 穿台补连绿虚线（落子前看到完整结果）
  const selectedBuild = S.spaceSel && S.spaceSel.edge != null ? S.spaceSel.edge : null;
  const previewBuild = selectedBuild !== null ? selectedBuild : L.hoverBuild;
  if (S.pendingCell === 'space-build' && previewBuild != null) {
    const A = lowerPlat(L.plat), B = lowerPlat(previewBuild);
    const canBuild = A && B && B.id !== L.plat && platDist(A, B) <= spaceRange() && !lowerConnected(L.plat, B.id);
    if (canBuild) {
      const [ax, ay] = proj(A.x, A.y), [bx, by] = proj(B.x, B.y);
      const pts = edgePassThrough(L.plat, B.id);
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
      drawAbyssActionChip(bx, by, `筑路 → #${B.id}`,
        `1 AP · ${selectedBuild === B.id ? '再点或 Enter 确认' : '单击预览'}`, '#e7a55f');
    }
  }
  // 高档·裂渊聚廊：一个远方目标即可预览整条道路；选定后形成并自动踏廊疾行。
  const selectedFold = S.spaceSel && S.spaceSel.edge != null ? S.spaceSel.edge : null;
  const previewFold = selectedFold !== null ? selectedFold : L.hoverFold;
  if (S.pendingCell === 'space-fold' && previewFold != null) {
    const plan = foldPlan(previewFold);
    if (!plan.error) {
      const all = [lowerPlat(plan.from), ...plan.assignments.map(a => a.pos), lowerPlat(plan.to)];
      ctx.strokeStyle = 'rgba(204,128,248,.8)'; ctx.lineWidth = 3; ctx.setLineDash([8, 5]);
      ctx.beginPath();
      all.forEach((q, i) => { const P = proj(q.x, q.y); i ? ctx.lineTo(P[0], P[1]) : ctx.moveTo(P[0], P[1]); });
      ctx.stroke(); ctx.setLineDash([]);
      for (let i = 1; i + 1 < all.length; i++) {
        const [x, y] = proj(all[i].x, all[i].y);
        ctx.fillStyle = plan.assignments[i - 1].generated ? 'rgba(167,91,224,.38)' : 'rgba(196,184,225,.32)';
        ctx.beginPath(); ctx.ellipse(x, y, T * 0.48, T * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      }
      const end = lowerPlat(plan.to), [ex, ey] = proj(end.x, end.y);
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#efc9ff';
      ctx.fillText(end.id === L.royalVein ? '地脉聚廊' : '裂渊聚廊', ex, ey - T * 0.42);
      drawAbyssActionChip(ex, ey, `${end.id === L.royalVein ? '地脉聚廊' : '裂渊聚廊'} → #${end.id}`,
        `${spaceTier(L).ap} AP · ${selectedFold === end.id ? '再点或 Enter 确认' : '单击预览'}`, '#e6b3ff');
    }
  }
}

function abyssClick(mx, my) {
  const L = S.lower;
  const pc = S.pendingCell;
  if (L.autoMoving) return;
  // 找最近平台
  let best = null, bd = Infinity;
  for (const p of L.platforms) {
    const [cx, cy] = proj(p.x, p.y);
    const d = Math.hypot(mx - cx, my - cy) / (T * 0.5);
    if (d < bd) { bd = d; best = p; }
  }
  // 中档·徙台：第二步在范围圆内自由定落点；再次点击同一位置才执行。
  if (pc === 'space-move' && S.spaceSel.plat !== null) {
    const [wx, wy] = unproj(mx, my);
    if (S.spaceSel.pos && Math.hypot(S.spaceSel.pos[0] - wx, S.spaceSel.pos[1] - wy) < 0.08)
      spaceMoveDo(S.spaceSel.plat, wx, wy);
    else {
      L.hoverPos = [wx, wy]; S.spaceSel.pos = [wx, wy];
      log('落点已预览：再次点击该落点，或按 Enter 确认徙台。');
      buildActionPanel(); render();
    }
    return;
  }
  if (!best || bd > 1.3) {
    if (!pc && typeof isMobileTouchLayout === 'function' && isMobileTouchLayout()) {
      L.inspectPlat = null; L.hoverPlat = null;
      if (typeof mapTip === 'function') mapTip(null);
    }
    return;
  }
  if (pc === 'space-fold') {
    if (best.id !== L.plat) {
      if (S.spaceSel.edge === best.id) spaceFoldDo(best.id);
      else { S.spaceSel.edge = best.id; L.hoverFold = best.id; log(`已预览通往平台 #${best.id} 的聚廊；再次点击或按 Enter 确认。`); buildActionPanel(); render(); }
    }
    return;
  }
  if (pc === 'space-build') {
    if (best.id !== L.plat) {
      if (S.spaceSel.edge === best.id) spaceBuildDo(best.id);
      else { S.spaceSel.edge = best.id; L.hoverBuild = best.id; log(`已预览通往平台 #${best.id} 的新通道；再次点击或按 Enter 确认。`); buildActionPanel(); render(); }
    }
    return;
  }
  if (pc === 'space-move') {
    if (S.spaceSel.plat === null) {
      const cur = lowerPlat(L.plat);
      if (best.id !== L.plat && platDist(cur, best) > spaceRange()) { log(`只能选择 ${spaceRange()} 格范围内的平台。`, 'bad'); return; }
      S.spaceSel.plat = best.id;
      L.hoverPos = null;
      S.spaceSel.pos = null;
      log(best.id === L.plat
        ? '已选当前平台（军团将随之搬迁）：移动鼠标预览落点，单击锁定，再次点击或按 Enter 确认。'
        : `已选平台 #${best.id}：移动鼠标预览落点，单击锁定，再次点击或按 Enter 确认。`);
      render();
    }
    return;
  }
  if (best.id === L.plat) {
    L.inspectPlat = null; L.hoverPlat = null;
    if (typeof mapTip === 'function') mapTip(null);
    return;
  }
  if (typeof scenGatePlat === 'function' && !scenGatePlat(best.id)) return;   // 教学引导：只放行目标平台
  if (!pc && typeof isMobileTouchLayout === 'function' && isMobileTouchLayout()) {
    if (L.inspectPlat !== best.id) {
      L.inspectPlat = best.id; L.hoverPlat = best.id;
      render();
      if (typeof mapTip === 'function')
        mapTip(tipLinesLower(best).concat('<b>再次点击这座台地：确认移动</b>').join('<br>'), mx, my);
      return;
    }
    L.inspectPlat = null; L.hoverPlat = null;
    if (typeof mapTip === 'function') mapTip(null);
  }
  // 疾风 Lv3·缩地：免费瞬移至任意已探索平台（无视通道）
  if (!lowerConnected(L.plat, best.id) && isCmdr('bai') && S.skills.a >= 3
    && S.freeMoves > 0 && best.seen) {
    S.freeMoves--;
    const fromP = lowerPlat(L.plat);
    pushAnim({ kind: 'walk-player', fx: fromP.x, fy: fromP.y, x: best.x, y: best.y, dur: 450 });
    startAnims();
    L.plat = best.id;
    if (typeof ucamKeepPlayerInView === 'function') ucamKeepPlayerInView();
    log(`【疾风·缩地】踏碎虚空，瞬移至平台 #${best.id}。`, 'good');
    render();
    return;
  }
  if (lowerConnected(L.plat, best.id)) { lowerMove(best.id); return; }
  const route = lowerUniqueRoute(L.plat, best.id);
  if (route && route.length > 1) {
    log(`唯一通路已确认：自动行军 ${route.length} 段（逐段按正常规则结算）。`, 'day');
    lowerAutoMove(route, false);
    return;
  }
  lowerMove(best.id);
}

/* ---------------- 注册下层 UI ---------------- */
UI.lower = {
  name: '下层 · 地底深渊',
  buttons: [
    ['conquer', '征服部落 (2)'], ['summon', '唤魂 (1)'], ['tribute', '献宝议价 (宝藏·限2)'], ['dig', '挖宝 (0)'],
    ['inject', `注怨入敌 (${ABYSS.INJECT_AP})`], ['rest', '台地休整 (1)'], ['trial', '回声试炼 (2)'],
    ['space', '空间构筑 (波动)'], ['earth-siege', `地脉突袭 (设施${earthSiegeCost('arrow')}/王庭${earthSiegeCost('assault')})`], ['abandon', '遣散怨魂 (0)'],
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
      case 'rest': return !p.rift && !p.tribe && !p.treasure && !p.rested && !isPlatformPolluted(p, L);
      case 'trial': return !!p.echo;
      case 'space': return L.rage < 70 || L.foldUsed < ABYSS.FOLD_USES;
      case 'earth-siege': return L.veinLinked && L.veinNode === L.plat && L.rage >= 70 && L.conquered >= earthSiegeMinimumCost() && !L.underpassUsed;
      case 'abandon': return !L.abandonUsed && L.army > 10
        && (typeof skillPointRoom !== 'function' || skillPointRoom() > 0);
      case 'exit': return nearestRebelDist() > 2;
      default: return true;
    }
  },
  objective() {
    const L = S.lower;
    const f = lowerRageForecast(L);
    return `下层：征服部落兵后带回地面；当前带出率 ${f.rate}%。唤魂/征服提高怨气，空台休整/注怨降低怨气。高怨气可用裂渊聚廊直抵王城地脉（${L.foldUsed}/${ABYSS.FOLD_USES}），牺牲部落兵突袭设施${earthSiegeCost('arrow')}人、王庭${earthSiegeCost('assault')}人，本趟一次；高怨会降低带出并提高叛变风险。最多停留 ${ABYSS.MAX_DAY} 天，返回后地面流逝 ${L.outsideDays} 天。`;
  },
  info() {
    const L = S.lower;
    const p = lowerPlat(L.plat);
    const f = lowerRageForecast(L);
    const minimumCost = earthSiegeMinimumCost(), assaultCost = earthSiegeCost('assault');
    const siegeReady = L.conquered < minimumCost ? `当前可用目标至少需${minimumCost}部落兵，还差${minimumCost - L.conquered}人`
      : L.conquered < assaultCost ? `可突袭设施（牺牲${minimumCost}人）；王庭还差${assaultCost - L.conquered}人`
      : `可选择王庭（牺牲${assaultCost}人）${minimumCost < assaultCost ? `或设施（牺牲${minimumCost}人）` : '；设施均已处理'}`;
    const tags = [];
    if (p.tribe > 0) {
      const tm = TRIBE_INFO[p.tribeKind] || TRIBE_INFO[0];
      tags.push(`<span class="tribe-tag tribe-${tm.key}">${tm.mark} ${tm.name}</span> ${p.tribe}人 · ${tm.trait} · 征服可得 ${p.reward}`);
    }
    if (p.treasure) tags.push('宝藏');
    if (p.wisp) tags.push(`游荡魂火 ×${p.wisp}（到达即收编）`);
    if (p.echo) tags.push('回声试炼台（战胜镜像：魂上限 +10、怨魂至多 +5）');
    if (p.rift) tags.push('怨壤平台（可通行、不可休整）');
    return `平台 #${p.id}　${tags.length ? tags.join(' · ') : '<span class="dim">空平台</span>'}<br>` +
      `怨魂军团 <b>${L.army}</b>（初始 ${L.initial}）　部落兵 <b>${L.conquered}</b> → 预计带出 <b>${f.takeout}</b>（${f.rate}%）<br>` +
      `怨气 <b>${Math.round(L.rage)}%</b> → 今夜 <b>${Math.round(f.nightRage)}%</b>（侵蚀 +${f.erosion}）　` +
      (f.risk.chance
        ? `<span style="color:#ff7a64">叛变 ${Math.round(f.risk.chance * 100)}%，约 ${f.risk.defect} 魂倒戈</span>`
        : `<span style="color:#7ebc9a">无叛变风险${f.next ? `，距 ${f.next}% 风险线 ${Math.ceil(f.next - f.nightRage)} 点` : ''}</span>`) +
      (L.royalVein !== null && (L.rage >= 70 || L.veinStoryRevealed) ? `<br><span style="color:#d59aee">王城地脉 ${L.underpassUsed ? '本趟突袭已用尽' : L.veinLinked ? (L.veinNode === L.plat ? `已接通：${L.rage < 70 ? '怨气需达到70%；' : ''}${siegeReady}` : `已接通：前往地脉平台 #${L.veinNode}；${siegeReady}`) : (L.rage >= 70 ? '投影显现：用裂渊聚廊直抵此处' : '位置已知：怨气达到70%后可用聚廊接通')}</span>` : '') +
      (L.rebels.length
        ? `<br><span style="color:#df8f7e">叛军 ${L.rebels.length} 支（${L.rebels.map(r => {
          normalizeRebel(r);
          return `#${r.plat} ${REBEL_STAGE_NAME[r.stage]}×${r.size}${r.isolated ? '·已隔离' : `→${rebelIntentText(r)}`}`;
        }).join('　')}）</span>`
        : '') +
      (L.platforms.some(q => isPlatformPolluted(q, L))
        ? `<br><span style="color:#bd7e72">受污染平台 ${L.platforms.filter(q => isPlatformPolluted(q, L)).length} 座：不可休整，首次进入会增加 ${ABYSS.POLLUTION_RAGE} 怨气</span>`
        : '') +
      (p.tribe ? lowerActionForecastHtml('conquer') : '') +
      (p.echo ? lowerActionForecastHtml('trial') : '');
  },
  action: lowerAction,
  effect: lowerActionEffect,
  endDay: lowerEndDay,
  draw: drawAbyssMap,
  click: abyssClick,
};

/* ---------------- 下层简化说明 ----------------
 * 1. 进入军团 = 累计战死数（10~60），蓝色怨魂模型；战胜伤亡的 40% 英魂归还。
 * 2. 空间波动不再另收探索值。怨气三档：35~49=范围内构筑通道(1 AP)；
 *    50~69=移动整座平台、内容与污染随行(2 AP)；≥70=牵引远台并形成永久免费聚廊(3 AP，每趟2次)。
 * 3. 部落战失败 = 有宝藏重置初始 / 无宝藏直接「暴君末路」。
 * 4. 狂暴：怨气 ≥70/80/90% 战力 ×1.2/×1.35/×1.5；叛变按文档阈值每日掷骰。
 * 5. 遣散怨魂：弃 10 怨魂 → 怨气 +8、统帅技能点 +1（每次下层限 1 次）。
 * 6. 返回时按外界流逝天数驱赶中层敌军围堵甬道出口。
 * 7. 叛军按萌芽→占据→盘踞推进并污染平台；两跳内封锁主动撤离，断其预告路线可使其停顿。
 */
