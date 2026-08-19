'use strict';
/* 调试开关：true 时裂缝/暗黑甬道按钮全层无条件可用（方便调试，发布前置 false） */
const DEBUG_LAYERS = true;

/* =====================================================================
 * 失落救赎 · 网页原型（三层版）
 * 本文件：共享核心 + 中层「大地之殇」+ 层间交接（裂缝/暗黑甬道）
 * 上层见 upper.js，下层见 lower.js。规则依据 lost_redemption.docx，
 * 未明确处采用简化规则（见各文件末注释）
 * ===================================================================== */

/* ---------------- 配置 ---------------- */
const CONFIG = {
  W: 10, H: 8,                 // 中层 80 个木盒房间
  AP_PER_DAY: 3,
  INIT_SWORD: 20, INIT_SHIELD: 10,
  INIT_WOOD: 20,
  BASE_CAP: 75,
  LIFE_MAX: 150,
  REST_LIFE: 6,           // 休整恢复 < 训练扣损 8：休息是维修工具不是生活方式，任何训练流都在慢性失血
  TRAIN_LIFE: 8,
  RECRUIT_LIFE: 0.5,
  RECRUIT_NUM: 8,
  BREAK_WOOD: 10,
  BREAK_LIFE: 20,
  BUILD_COST: 5,
  RESPAWN_DAYS: 4,
  REBUILD_LIFE: 60,           // 重建基准生命；每坍塌一次永久 -15（下限 30），反复耗房=地图永久贫瘠
  RETREAT_DAY: 25,             // 撤退点开启日（35 天前后决胜的节奏）
  RETREAT_WARN: 22,            // 撤退点预告日
  SWORD_ATK: 3, SHIELD_DEF: 2, DRAGOON_ATK: 4, BOMBER_ATK: 3.5,
  TRAIN_BONUS: 0.5,
  ENEMY_UNIT: 2.5,
  ENEMY_NEAR: 1.0,
  ENEMY_FAR: 0.5,
  GARRISON: 3.0,
  GARRISON_REINF: 4,         // 大本营第 10 天起每日增援（种田流有保质期，攻城宜早）
  VISION: 3,
  FOG_ALPHA: 0.22,            // 已探索区域的压暗程度（未探索区另用奶白薄雾）
  BASE_ALARM: 4,
  SAFE_LIFE: 120,             // 安全房阈值：生命 >120（养房需休息约 4 天，与普通房拉开差距）
  SAFE_LIFE_COST: 10,
  SAFE_FREE_DAYS: 3,          // 安全房免费驻扎天数；此后每日行动点税 = 超出天数（递增），付不起即撤回
  DISBAND_NUM: 10,
  DISBAND_MAX: 3,
  RESOURCE_ROOMS: 8,
  SHOPS: 2,                    // 商店房数量（炸弹/宝藏/技能点，用木材交易）
  // 层间交接
  CRACKS: 4,                   // 裂缝数量（级别 1~3 循环：上行携带 40%/60%/80% 兵力，失散喂下层；回中层免费）
  TUNNELS: 3,                  // 暗黑甬道数量
  ENEMY_REFRESH: 1.2,          // 每次重回本层敌军刷新倍率
  ENEMY_REFRESH_CAP: 1.44,     // 刷新上限（相对初始）
};

/* ---------------- 全局状态 ---------------- */
const S = {
  layer: 'mid',              // 'mid' | 'upper' | 'lower'
  spawn: null,             // 随机出生点 {x,y}
  basePos: null,           // 敌方大本营 {x,y}（距出生点最远的房间）
  day: 1, ap: CONFIG.AP_PER_DAY,
  wood: CONFIG.INIT_WOOD,
  gold: 8,               // 失落币（三层统一货币：上层主产出，中层商店可汇兑木材）
  rooms: [],
  player: { x: 0, y: 0, sword: CONFIG.INIT_SWORD, shield: CONFIG.INIT_SHIELD,
            dragoon: 0, bomber: 0, atk: 0, def: 0,
            elite: { sword: 0, shield: 0, dragoon: 0, bomber: 0 } },   // 精锐（点将令）：战力 ×1.4 的在编老兵
  enemies: [],       // 中层敌军 {id,x,y,size,base,guard}
  garrison: 0,
  garrisonType: 'shield',
  treasures: [],
  passive: { safeDelay: false },
  freezeTurns: 0,
  avoidTurns: 0,
  disbandUsed: 0,
  bombs: 1,            // 炸弹库存（中层资源，可摧毁 2 格内房间）
  commander: null,     // 主帅：'yan' 赤烬 / 'bai' 白泽 / 'xuan' 玄璜（开始界面后选择）
  skills: { a: 0, b: 0 },  // 主帅专属两条技能线（各 0~3 级），含义随主帅不同
  skillPts: 0,
  freeMoves: 0,        // 疾风：今日剩余免费移动次数
  enddayArm: false,    // 超编驻扎确认：「结束这一天」二次点击待命
  freeStrike: 0,       // 破军 Lv2：今日剩余免费远程打击次数
  duelUsed: false,     // 破军 Lv3：今日首战 +25% 是否已触发
  freeWarp: 0,         // 通衢 Lv3：今日剩余免费层间穿梭次数
  escapeUsed: false,   // 金蝉 Lv2：今日是否已脱战
  retreat: null,
  retreatAlarm: false,
  pendingEdge: null, // 中层 'wall'|'break'
  pendingCell: null, // 中层 'bomb'；下层 'space-build'|'space-move'|'space-cross'
  spaceSel: null,    // 空间波动的选择暂存 {plat, edge}
  selected: null,
  brokenEdges: new Set(),
  hover: null,
  over: false,
  // 跨层
  midEntries: 0,     // 重回中层次数（敌军刷新用）
  deadTotal: 0,      // 累计战死（下层兵源）
  tunnelsUsed: 0,    // 暗黑甬道已用次数（最多 3）
  returnRoom: null,  // 进入下层前的中层房间
  upper: null,       // 上层状态（upper.js 生成）
  lower: null,       // 下层远征状态（lower.js 生成）
  explored: new Set(), // 已探索房间（小地图用）
};

const $ = (sel) => document.querySelector(sel);
const idx = (x, y) => y * CONFIG.W + x;
const room = (x, y) => S.rooms[idx(x, y)];
const inMap = (x, y) => x >= 0 && y >= 0 && x < CONFIG.W && y < CONFIG.H;
const DIRS = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const OPP = { n: 's', s: 'n', e: 'w', w: 'e' };
const edgeKey = (ax, ay, bx, by) => Math.min(idx(ax, ay), idx(bx, by)) + '|' + Math.max(idx(ax, ay), idx(bx, by));
const UNIT_TYPES = ['sword', 'shield', 'dragoon', 'bomber'];
const UNIT_NAME = { sword: '剑客', shield: '盾兵', dragoon: '龙骑士', bomber: '投弹手' };

/* ---------------- 主帅（开始界面后三选一） ---------------- */
const COMMANDERS = {
  yan: {
    name: '赤烬', title: '百战神怒', color: '#b03a2e',
    passive: '血饷：任意层战斗胜利，按歼敌数 5% 补充兵力；下层额外 +1 怨气',
    lines: {
      a: { name: '淬炼', desc: ['训练效果 +25%', '训练效果 +50%', '训练效果 +50%，全军战力 +10%'] },
      b: { name: '破军', desc: ['克制加成 ×1.75', '每日 1 次免费远程打击', '每日首战战力 +25%'] },
    },
  },
  bai: {
    name: '白泽', title: '影行之主', color: '#3f6fb5',
    passive: '先机：威胁尽收眼底——中层追兵全图可见，上/下层敌军位置在小地图标记',
    lines: {
      a: { name: '疾风', desc: ['每日 1 次免费移动', '每日 2 次免费移动', '免费移动可跨 2 格（上层任意相连岛/下层任意已探索平台）'] },
      b: { name: '金蝉', desc: ['被接战时伤亡 -25%', '每日 1 次被追上时自动脱战，闪到相邻房间', '战败保留 20% 兵力突围（下层 10%）'] },
    },
  },
  xuan: {
    name: '玄璜', title: '乾坤之手', color: '#8a6d3b',
    passive: '积贮：全资源进账 +20%（破墙/挖宝木材、上层失落币、下层献宝换兵）',
    lines: {
      a: { name: '筹策', desc: ['每 2 天 +1 行动点', '每日 +1 行动点', '每日 +1，当日未用的 1 点可结转'] },
      b: { name: '通衢', desc: ['层间穿梭带兵 +10%', '下层探索值获取 +50%', '每日 1 次免费穿梭；入下层时间流逝减半'] },
    },
  },
};
const isCmdr = id => S.commander === id;
/* 玄璜·积贮：资源进账 +20%（向下取整，至少 +1） */
function resBonus(n) { return n > 0 && isCmdr('xuan') ? Math.max(n + 1, Math.floor(n * 1.2)) : n; }

/* ---------------- 日志 ---------------- */
function log(msg, cls = '') {
  const box = $('#log');
  const p = document.createElement('p');
  if (cls) p.className = cls;
  p.textContent = msg;
  box.prepend(p);
  while (box.children.length > 120) box.lastChild.remove();
}

/* ---------------- 中层地图生成 ---------------- */
function setEdge(ax, ay, bx, by, open) {
  for (const [d, [dx, dy]] of Object.entries(DIRS)) {
    if (ax + dx === bx && ay + dy === by) {
      room(ax, ay).edges[d] = open;
      room(bx, by).edges[OPP[d]] = open;
      return;
    }
  }
}
function edgeOpen(ax, ay, bx, by) {
  for (const [d, [dx, dy]] of Object.entries(DIRS)) {
    if (ax + dx === bx && ay + dy === by) return room(ax, ay).edges[d];
  }
  return false;
}

function genMap() {
  for (let y = 0; y < CONFIG.H; y++)
    for (let x = 0; x < CONFIG.W; x++)
      S.rooms.push({ x, y, life: 100, resource: false, collapsed: false, scorched: false, respawn: 0,
                     edgeBackup: null, mergedWith: null, area: 1, mergedInto: null,
                     camp: false, base: false, crack: 0, portal: false, tunnel: false,
                     partition: null,   // 中央隔断：'h'=挡敌军南北穿行 / 'v'=挡东西穿行
                     edges: { n: false, e: false, s: false, w: false } });

  // ★ 随机出生点：约 4/5 落在距边 ≥2 格的内圈（避免总在边缘开局），约 1/5 落在外圈（保留边缘开局的变数）；
  // 大本营固定在距出生点曼哈顿最远的房间，驻军 90 起步、逐日增援（长枪）。
  const mg = Math.min(2, Math.floor(Math.min(CONFIG.W, CONFIG.H) / 4));
  let sx, sy;
  if (Math.random() < 0.2) {
    const ring = S.rooms.filter(r => r.x < mg || r.y < mg || r.x >= CONFIG.W - mg || r.y >= CONFIG.H - mg);
    const r0 = ring[Math.floor(Math.random() * ring.length)];
    sx = r0.x; sy = r0.y;
  } else {
    sx = mg + Math.floor(Math.random() * (CONFIG.W - mg * 2));
    sy = mg + Math.floor(Math.random() * (CONFIG.H - mg * 2));
  }
  S.spawn = { x: sx, y: sy };
  S.player.x = sx; S.player.y = sy;
  let maxD = -1;
  for (const r of S.rooms) maxD = Math.max(maxD, Math.abs(r.x - sx) + Math.abs(r.y - sy));
  const farPool = S.rooms.filter(r => Math.abs(r.x - sx) + Math.abs(r.y - sy) === maxD);
  const br = farPool[Math.floor(Math.random() * farPool.length)];
  S.basePos = { x: br.x, y: br.y };
  br.base = true;

  const visited = new Set([idx(sx, sy)]);
  const stack = [[sx, sy]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const cand = Object.entries(DIRS)
      .map(([d, [dx, dy]]) => [cx + dx, cy + dy])
      .filter(([nx, ny]) => inMap(nx, ny) && !visited.has(idx(nx, ny)));
    if (!cand.length) { stack.pop(); continue; }
    const [nx, ny] = cand[Math.floor(Math.random() * cand.length)];
    setEdge(cx, cy, nx, ny, true);
    visited.add(idx(nx, ny));
    stack.push([nx, ny]);
  }
  // ★ 降低额外连接率（30%→10%），使墙壁更具阻断意义
  for (let y = 0; y < CONFIG.H; y++)
    for (let x = 0; x < CONFIG.W; x++) {
      if (x + 1 < CONFIG.W && !edgeOpen(x, y, x + 1, y) && Math.random() < 0.10) setEdge(x, y, x + 1, y, true);
      if (y + 1 < CONFIG.H && !edgeOpen(x, y, x, y + 1) && Math.random() < 0.10) setEdge(x, y, x, y + 1, true);
    }

  // 随机特殊房间（互不重叠，避开出生点与大本营）
  const taken = new Set([idx(sx, sy), idx(br.x, br.y)]);
  const pick = () => {
    for (;;) {
      const r = S.rooms[Math.floor(Math.random() * S.rooms.length)];
      if (!taken.has(idx(r.x, r.y))) { taken.add(idx(r.x, r.y)); return r; }
    }
  };
  for (let i = 0; i < CONFIG.RESOURCE_ROOMS; i++) { const r = pick(); r.resource = true; }
  for (let i = 0; i < CONFIG.SHOPS; i++) {
    const r = pick();
    r.shop = true;
    r.shopStock = { bomb: 1, treasure: 1, skill: 1, promote: 1, torch: 2, march: 1, caltrop: 2 };
  }
  // 层间入口：裂缝/甬道强制互相 ≥4 格分散（迷雾里不至于全挤在一个角落）
  const entrances = [];
  const pickSpread = (minD) => {
    for (let tries = 0; tries < 200; tries++) {
      const r = S.rooms[Math.floor(Math.random() * S.rooms.length)];
      if (taken.has(idx(r.x, r.y))) continue;
      if (entrances.every(e => Math.abs(e.x - r.x) + Math.abs(e.y - r.y) >= minD)) {
        taken.add(idx(r.x, r.y)); entrances.push(r); return r;
      }
    }
    return pick();   // 实在散不开就放弃分散约束
  };
  for (let i = 0; i < CONFIG.CRACKS; i++) pickSpread(4).crack = (i % 3) + 1;   // 级别 1~3 循环
  // （传送阵已移除：上行只走裂缝，单程收税；回中层免费）
  const pickFar = () => {
    for (;;) {
      const r = S.rooms[Math.floor(Math.random() * S.rooms.length)];
      if (!taken.has(idx(r.x, r.y)) && Math.abs(r.x - sx) + Math.abs(r.y - sy) >= 3) {
        taken.add(idx(r.x, r.y)); return r;
      }
    }
  };
  for (let i = 0; i < CONFIG.TUNNELS; i++) pickSpread(4).tunnel = true;

  // ★★★ 死胡同策略：识别只有 1 扇门的房间，放置额外资源
  const deadEnds = S.rooms.filter(r => {
    if (taken.has(idx(r.x, r.y))) return false;
    return Object.values(r.edges).filter(Boolean).length === 1;
  });
  // 随机选 3 个死胡同放资源（如果够多的话）
  const deadPool = deadEnds.sort(() => Math.random() - 0.5);
  for (let i = 0; i < Math.min(3, deadPool.length); i++) {
    deadPool[i].resource = true;
    deadPool[i].deadEnd = true;
    taken.add(idx(deadPool[i].x, deadPool[i].y));
  }

  // ★★★ 密封宝藏房：1~2 个房间完全无门，必须破墙才能进入
  const sealedCandidates = S.rooms.filter(r => {
    if (taken.has(idx(r.x, r.y))) return false;
    // 必须至少有 1 个相邻的、有门的房间（以便破墙进入）
    return Object.entries(DIRS).some(([, [dx, dy]]) => {
      const nx = r.x + dx, ny = r.y + dy;
      if (!inMap(nx, ny)) return false;
      const nb = room(nx, ny);
      return !nb.collapsed && Object.values(nb.edges).some(Boolean);
    });
  });
  const sealedPool = sealedCandidates.sort(() => Math.random() - 0.5);
  let sealedCount = 0;
  for (const r of sealedPool) {
    if (sealedCount >= 2) break;
    // 试封闭：若切断主图连通性（除已密封房外，出生点无法到达所有房间）则回滚
    const wasOpen = Object.keys(r.edges).filter(d => {
      const [dx, dy] = DIRS[d];
      return inMap(r.x + dx, r.y + dy) && r.edges[d];
    });
    for (const d of wasOpen) {
      const [dx, dy] = DIRS[d];
      setEdge(r.x, r.y, r.x + dx, r.y + dy, false);
    }
    const reach = bfsDist(sx, sy);
    const reachable = S.rooms.filter(q => reach[idx(q.x, q.y)] !== Infinity).length;
    if (reachable < S.rooms.length - sealedCount - 1) {
      for (const d of wasOpen) {
        const [dx, dy] = DIRS[d];
        setEdge(r.x, r.y, r.x + dx, r.y + dy, true);
      }
      continue;
    }
    r.resource = true;
    r.sealed = true;
    sealedCount++;
    taken.add(idx(r.x, r.y));
  }

  // ★★★ 天然安全房：1~2 间生命 125~140 的偏远房（离出生点 ≥5、离大本营 ≥3），
  // 开局即有的战略据点——值不值得绕路抢占是开局的第一个决策
  const safePool = S.rooms.filter(r => !taken.has(idx(r.x, r.y))
    && Math.abs(r.x - sx) + Math.abs(r.y - sy) >= 5
    && Math.abs(r.x - br.x) + Math.abs(r.y - br.y) >= 3)
    .sort(() => Math.random() - 0.5);
  for (let i = 0; i < Math.min(2, safePool.length); i++) {
    safePool[i].life = 125 + Math.floor(Math.random() * 16);
    taken.add(idx(safePool[i].x, safePool[i].y));
  }

  // ★★★ 标记捷径墙：相邻但路径距离 ≥ 5 的墙壁，打破可大幅缩短行军
  // 这些墙会在地图上以裂纹显示（在 drawMidMap 中处理）
  S.shortcutWalls = new Set();
  const baseDist = bfsDist(S.spawn.x, S.spawn.y);
  for (let y = 0; y < CONFIG.H; y++) {
    for (let x = 0; x < CONFIG.W; x++) {
      for (const [d, [dx, dy]] of Object.entries(DIRS)) {
        const nx = x + dx, ny = y + dy;
        if (!inMap(nx, ny)) continue;
        if (edgeOpen(x, y, nx, ny)) continue; // 已经有门，跳过
        const d1 = baseDist[idx(x, y)], d2 = baseDist[idx(nx, ny)];
        if (d1 === Infinity || d2 === Infinity) continue;
        if (Math.abs(d1 - d2) >= 5) {
          S.shortcutWalls.add(edgeKey(x, y, nx, ny));
        }
      }
    }
  }
  // 为捷径墙两端的房间添加标记
  for (const key of S.shortcutWalls) {
    const [a, b] = key.split('|').map(Number);
    const ra = S.rooms[a], rb = S.rooms[b];
    if (ra && rb) {
      ra.shortcut = true;
      rb.shortcut = true;
    }
  }
}

/* ---------------- 寻路 ---------------- */
function bfsDist(sx, sy) {
  const d = new Array(CONFIG.W * CONFIG.H).fill(Infinity);
  if (room(sx, sy).collapsed) return d;
  d[idx(sx, sy)] = 0;
  const q = [[sx, sy]];
  while (q.length) {
    const [cx, cy] = q.shift();
    for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
      const nx = cx + dx, ny = cy + dy;
      if (!inMap(nx, ny) || room(nx, ny).collapsed) continue;
      if (!room(cx, cy).edges[dir]) continue;
      if (d[idx(nx, ny)] !== Infinity) continue;
      d[idx(nx, ny)] = d[idx(cx, cy)] + 1;
      q.push([nx, ny]);
    }
  }
  return d;
}

/* 敌军寻路：状态含进入方向，隔断房间禁止沿被挡轴直线穿行
 * （纵隔墙挡东西穿行、横隔墙挡南北穿行；进入/原路返回/沿另一轴通行均允许） */
function bfsDistEnemy(sx, sy) {
  const d = new Array(CONFIG.W * CONFIG.H).fill(Infinity);
  if (room(sx, sy).collapsed) return d;
  d[idx(sx, sy)] = 0;
  const best = {}; // "x,y,entryDir" → 最短距离
  const q = [[sx, sy, null, 0]];
  while (q.length) {
    const [cx, cy, entry, dist] = q.shift();
    if (dist > d[idx(cx, cy)]) continue;
    for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
      const nx = cx + dx, ny = cy + dy;
      if (!inMap(nx, ny) || room(nx, ny).collapsed) continue;
      if (!room(cx, cy).edges[dir]) continue;
      const r = room(cx, cy);
      if (entry && r.partition) {
        const crossEW = (a, b) => (a === 'e' && b === 'w') || (a === 'w' && b === 'e');
        const crossNS = (a, b) => (a === 'n' && b === 's') || (a === 's' && b === 'n');
        if (r.partition === 'v' && crossEW(entry, dir)) continue;
        if (r.partition === 'h' && crossNS(entry, dir)) continue;
      }
      const nd = dist + 1;
      if (nd < d[idx(nx, ny)]) d[idx(nx, ny)] = nd;
      const k = nx + ',' + ny + ',' + dir;
      if (best[k] !== undefined && best[k] <= nd) continue;
      best[k] = nd;
      q.push([nx, ny, dir, nd]);
    }
  }
  return d;
}

/* ---------------- 房间状态档位（生命只影响数值与腐烂贴花，不改几何） ---------------- */
function roomTier(life) { return life > 80 ? 0 : life > 50 ? 1 : life > 20 ? 2 : 3; }
const TIER_NAME = ['完好', '磨损', '破损', '危房'];

/* ---------------- 兵种模型（SVG，用于侧栏面板） ---------------- */
function unitSVG(type) {
  if (type === 'sword')
    return `<svg viewBox="0 0 20 28" class="unit">` +
      `<path d="M4 7a6 6 0 0 1 12 0v1.5H4z" fill="#d9a441"/>` +
      `<circle cx="10" cy="9" r="4" fill="#f0c795"/>` +
      `<rect x="5.5" y="13" width="9" height="9" rx="2.5" fill="#3f6fb5"/>` +
      `<rect x="5.5" y="22" width="3.5" height="5" fill="#2c4f84"/><rect x="11" y="22" width="3.5" height="5" fill="#2c4f84"/>` +
      `<line x1="15.5" y1="14" x2="19" y2="4" stroke="#dfe6f2" stroke-width="1.8"/>` +
      `<line x1="15.5" y1="14" x2="17.5" y2="16" stroke="#8a6d3b" stroke-width="1.8"/></svg>`;
  if (type === 'shield')
    return `<svg viewBox="0 0 20 28" class="unit">` +
      `<path d="M4 7a6 6 0 0 1 12 0v1.5H4z" fill="#d9a441"/>` +
      `<circle cx="10" cy="9" r="4" fill="#f0c795"/>` +
      `<rect x="5.5" y="13" width="9" height="9" rx="2.5" fill="#3f6fb5"/>` +
      `<rect x="6" y="22" width="3.5" height="5" fill="#2c4f84"/><rect x="11" y="22" width="3.5" height="5" fill="#2c4f84"/>` +
      `<rect x="11.5" y="12" width="7" height="11" rx="3" fill="#8a97a8" stroke="#e3e9f2" stroke-width="1.2"/></svg>`;
  if (type === 'dragoon') // 龙骑士：蓝甲 + 翼 + 长枪
    return `<svg viewBox="0 0 22 28" class="unit">` +
      `<path d="M2 12 L7 7 L7 12z" fill="#9fc2e8"/><path d="M20 12 L15 7 L15 12z" fill="#9fc2e8"/>` +
      `<path d="M5 7a6 6 0 0 1 12 0v1.5H5z" fill="#d9a441"/>` +
      `<circle cx="11" cy="9" r="4" fill="#f0c795"/>` +
      `<rect x="6.5" y="13" width="9" height="9" rx="2.5" fill="#5a8fd0"/>` +
      `<rect x="6.5" y="22" width="3.5" height="5" fill="#2c4f84"/><rect x="12" y="22" width="3.5" height="5" fill="#2c4f84"/>` +
      `<line x1="16" y1="24" x2="20" y2="2" stroke="#c9d6e8" stroke-width="1.6"/></svg>`;
  if (type === 'bomber') // 投弹手：蓝甲 + 炸弹
    return `<svg viewBox="0 0 20 28" class="unit">` +
      `<path d="M4 7a6 6 0 0 1 12 0v1.5H4z" fill="#d9a441"/>` +
      `<circle cx="10" cy="9" r="4" fill="#f0c795"/>` +
      `<rect x="5.5" y="13" width="9" height="9" rx="2.5" fill="#4a7ab8"/>` +
      `<rect x="5.5" y="22" width="3.5" height="5" fill="#2c4f84"/><rect x="11" y="22" width="3.5" height="5" fill="#2c4f84"/>` +
      `<circle cx="16" cy="15" r="3.5" fill="#3a3a44"/>` +
      `<line x1="16" y1="11.5" x2="17.5" y2="9" stroke="#c9a227" stroke-width="1.2"/></svg>`;
  return `<svg viewBox="0 0 20 28" class="unit">` +
    `<path d="M4 7.5a6 6 0 0 1 12 0v1.5H4z" fill="#5a1f18"/>` +
    `<path d="M4 6 L1.5 2.5 L5 4z" fill="#5a1f18"/><path d="M16 6 L18.5 2.5 L15 4z" fill="#5a1f18"/>` +
    `<circle cx="10" cy="9.5" r="4" fill="#e0a080"/>` +
    `<rect x="5.5" y="13.5" width="9" height="9" rx="2.5" fill="#b03a2e"/>` +
    `<rect x="5.5" y="22.5" width="3.5" height="5" fill="#7e2a20"/><rect x="11" y="22.5" width="3.5" height="5" fill="#7e2a20"/>` +
    `<line x1="15" y1="24" x2="17.5" y2="3" stroke="#d98c7a" stroke-width="1.5"/>` +
    `<path d="M17.5 3 L16 6 L19 6z" fill="#c9c9c9"/></svg>`;
}

/* ---------------- 房间生命力系统 ---------------- */
/* 合并组（主动破墙融合）：全组共用主格的生命与面积。主格 mergedInto=null；
 * 被并格 mergedInto 指向主格坐标（链式跟随到根）。 */
function masterRoom(r) {
  let guard = 0;
  while (r.mergedInto && guard++ < 100) r = room(r.mergedInto.x, r.mergedInto.y);
  return r;
}
/* 合并组全部格子（含主格） */
function groupCells(m) {
  return S.rooms.filter(c => !c.collapsed && masterRoom(c) === m);
}
/* 玩家所在合并组（废墟中无有效组格：自身一格即"组"，否则会困死在废墟里） */
function playerGroup() {
  const g = groupCells(masterRoom(room(S.player.x, S.player.y)));
  return g.length ? g : [room(S.player.x, S.player.y)];
}
/* 大房间立足点：取每个横条/竖条（行/列内的最大连续段）的中心作候选，
 * 站离全组几何平均点最近的那个（规则矩形 = 几何中心；L 形等异形 = 最近条带中心） */
function groupStandPoint(m) {
  const cells = groupCells(m);
  if (!cells.length) return { x: m.x + 0.5, y: m.y + 0.5 };   // 废墟等无格组：站本格中心
  const cx = cells.reduce((s, c) => s + c.x + 0.5, 0) / cells.length;
  const cy = cells.reduce((s, c) => s + c.y + 0.5, 0) / cells.length;
  if (cells.length === 1) return { x: cx, y: cy };
  const cands = [];
  const rows = {}, cols = {};
  for (const c of cells) { (rows[c.y] = rows[c.y] || []).push(c); (cols[c.x] = cols[c.x] || []).push(c); }
  const runCenters = (list, horiz) => {
    list.sort((a, b) => horiz ? a.x - b.x : a.y - b.y);
    let run = [list[0]];
    for (let i = 1; i <= list.length; i++) {
      const cont = i < list.length && (horiz ? list[i].x === list[i - 1].x + 1 : list[i].y === list[i - 1].y + 1);
      if (cont) { run.push(list[i]); continue; }
      cands.push(horiz
        ? { x: (run[0].x + run[run.length - 1].x + 1) / 2, y: run[0].y + 0.5 }
        : { x: run[0].x + 0.5, y: (run[0].y + run[run.length - 1].y + 1) / 2 });
      run = [list[i]];
    }
  };
  for (const l of Object.values(rows)) runCenters(l, true);
  for (const l of Object.values(cols)) runCenters(l, false);
  let best = cands[0], bd = Infinity;
  for (const c of cands) {
    const d = Math.hypot(c.x - cx, c.y - cy);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function roomCap(r) {
  const m = masterRoom(r);
  // 容量 = 基准 × 生命% × 格数（融合的大房间驻兵更多）
  return Math.max(0, Math.floor(CONFIG.BASE_CAP * m.life / 100 * (m.area || 1)));
}
function armyTotal() { return S.player.sword + S.player.shield + S.player.dragoon + S.player.bomber; }

function damageRoom(r, amount, reason) {
  r = masterRoom(r);   // 合并组共担损伤（打到任何一格都记在主房头上）
  if (r.collapsed) return;
  const t0 = roomTier(r.life);
  r.life = Math.max(0, r.life - amount);
  const t1 = roomTier(r.life);
  if (t1 > t0 && r.life > 0)
    log(`房间 (${r.x},${r.y}) 状态恶化：「${TIER_NAME[t0]}」→「${TIER_NAME[t1]}」。`, 'bad');
  // 生命归零 = 坍塌（空地 4 天后重建，重建生命逐次衰减）；
  // 不分死因一律坍塌——炸弹焦土是全游戏唯一的不可逆毁坏（见 scorchRoom）。
  if (r.life <= 0) collapseRoom(r, reason);
}

function collapseRoom(r, reason = '') {
  r = masterRoom(r);
  if (r.collapsed) return;
  // 合并组整体坍塌（大房间同生共死）
  const cells = r.area > 1 ? groupCells(r) : [r];
  for (const c of cells) {
    c.edgeBackup = { ...c.edges };      // 坍塌前墙型快照，重建时恢复（防止地图逐渐紊乱）
    c.collapsed = true;
    c.life = 0;
    c.resource = false; c.camp = false; c.caltrop = false; c.sealed = false; c.deadEnd = false; c.shortcut = false;
    c.partition = null;
    c.mergedInto = null;
    c.area = 1;
    c.respawn = CONFIG.RESPAWN_DAYS;
    c.rebuilds = (c.rebuilds || 0) + 1;   // 坍塌计数：重建生命逐次衰减，反复耗房=这块地永久贫瘠
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (inMap(nx, ny)) {
        S.brokenEdges.delete(edgeKey(c.x, c.y, nx, ny));
        setEdge(c.x, c.y, nx, ny, false);
      }
    }
  }
  log(`房间 (${r.x},${r.y}) 生命力归零，坍塌了！${reason}${cells.length > 1 ? `（合并的 ${cells.length} 格一同坍塌）` : ''}（${CONFIG.RESPAWN_DAYS} 天后空地将重建）`, 'bad');
  if (S.layer === 'mid') for (const c of cells) pushFx(c.x + 0.5, c.y + 0.5, 'boom', '', 750);
  S.enemies = S.enemies.filter(e => {
    if (cells.some(c => c.x === e.x && c.y === e.y)) {
      S.deadTotal += e.size;          // 活埋的敌军计入累计战死（下层怨魂军团的兵源）
      log(`一支 ${e.size} 人的敌军被活埋在坍塌的房间里！（计入下层兵源）`, 'good');
      return false;
    }
    return true;
  });
  if (S.layer === 'mid' && cells.some(c => c.x === S.player.x && c.y === S.player.y)) {
    killArmy();
    defeat('天道难违', '房间坍塌，你的军队被尽数埋葬，只余主帅一人。');
  }
}

/* 炸弹焦土：整房（含合并组）永久焚毁——活埋房内所有单位，地块化为焦土，
 * 永不重建、永不可通行。与坍塌（会重建）不同：这是在地图上做减法的终极手段。 */
function scorchRoom(r, reason = '') {
  r = masterRoom(r);
  if (r.collapsed) return;
  const cells = r.area > 1 ? groupCells(r) : [r];
  for (const c of cells) {
    c.collapsed = true;      // 复用坍塌的禁行/绘制通路
    c.scorched = true;       // 但焦土永不重建
    c.life = 0;
    c.resource = false; c.camp = false; c.caltrop = false; c.sealed = false; c.deadEnd = false; c.shortcut = false;
    c.partition = null;
    c.mergedInto = null;
    c.area = 1;
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (inMap(nx, ny)) {
        S.brokenEdges.delete(edgeKey(c.x, c.y, nx, ny));
        setEdge(c.x, c.y, nx, ny, false);
      }
    }
  }
  log(`房间 (${r.x},${r.y}) 被炸成焦土！${reason}${cells.length > 1 ? `（合并的 ${cells.length} 格一同焚毁）` : ''}——此地永不可通行，永不重建。`, 'bad');
  if (S.layer === 'mid') for (const c of cells) pushFx(c.x + 0.5, c.y + 0.5, 'boom', '', 750);
  S.enemies = S.enemies.filter(e => {
    if (cells.some(c => c.x === e.x && c.y === e.y)) {
      S.deadTotal += e.size;          // 活埋的敌军计入累计战死（下层怨魂军团的兵源）
      log(`一支 ${e.size} 人的敌军被活埋在焦土之下！（计入下层兵源）`, 'good');
      return false;
    }
    return true;
  });
  if (S.layer === 'mid' && cells.some(c => c.x === S.player.x && c.y === S.player.y)) {
    killArmy();
    defeat('引火自焚', '你在自己脚下引爆了炸弹，军队与房间一同化为焦土。');
  }
}

/* 主动合并（破墙）：B 组整体并入 A 组，生命按面积加权平均（合并是继承不是治愈）。 */
function absorbRoom(A, B) {
  if (A === B || B.collapsed) return;
  const cells = groupCells(B);
  const tot = A.area + B.area;
  A.life = Math.min(CONFIG.LIFE_MAX,
    Math.round((A.life * A.area + B.life * B.area) / tot * 10) / 10);
  A.area = tot;
  for (const c of cells) c.mergedInto = { x: A.x, y: A.y };
  log(`破墙融合：房间 (${B.x},${B.y}) 并入 (${A.x},${A.y})——大房间 ${A.area} 格，容量 ${roomCap(A)}；生命按面积加权平均 → ${A.life}。`, 'day');
}

/* 分房（合并组内部造墙）：沿格界把大房间一分为二。
 * 主格所在侧保留原主格，另一侧独立（生命密度不变）；墙须先在两格之间封好。 */
function splitRoom(A, wallCellB) {
  const inGroup = (c) => !c.collapsed && masterRoom(c) === A;
  // 从主格出发 BFS（只走组内开口）= 留下的一侧
  const stay = new Set([idx(A.x, A.y)]);
  const queue = [A];
  while (queue.length) {
    const c = queue.pop();
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (!inMap(nx, ny) || stay.has(idx(nx, ny)) || !c.edges[d]) continue;
      const nc = room(nx, ny);
      if (!inGroup(nc)) continue;
      stay.add(idx(nx, ny)); queue.push(nc);
    }
  }
  const others = groupCells(A).filter(c => !stay.has(idx(c.x, c.y)));
  if (!others.length) return false;
  const M2 = others.includes(wallCellB) ? wallCellB : others[0];
  M2.mergedInto = null;
  M2.area = others.length;
  M2.life = A.life;
  for (const c of others) if (c !== M2) c.mergedInto = { x: M2.x, y: M2.y };
  A.area = stay.size;
  log(`中间造墙：大房间一分为二——(${M2.x},${M2.y}) 侧独立（${M2.area} 格），生命密度不变（各 ${M2.life}）。`);
  return true;
}

function rebuildRooms() {
  // 只有坍塌的空地块会重建（恢复原墙型，生命随坍塌次数衰减）；
  // 废墟（暴力破坏）与焦土（炸弹）永不自动重建——废墟只能靠「清理重建」修复。
  for (const r of S.rooms) {
    if (!r.collapsed || r.scorched) continue;   // 焦土永不重建
    r.respawn--;
    if (r.respawn > 0) continue;
    r.collapsed = false;
    r.life = Math.max(30, CONFIG.REBUILD_LIFE - 15 * Math.max(0, (r.rebuilds || 0) - 1));   // 衰减：60 → 45 → 30（下限）
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = r.x + dx, ny = r.y + dy;
      if (!inMap(nx, ny)) continue;
      if (room(nx, ny).collapsed) continue;
      // 与永久废墟相邻的墙不再重建：废墟的开放性优先，
      // 两侧统一保持打开（否则墙的状态两侧不一致：看着没墙却走不了）
      setEdge(r.x, r.y, nx, ny, r.edgeBackup ? !!r.edgeBackup[d] : true);
    }
    r.edgeBackup = null;
    log(`空地块 (${r.x},${r.y}) 上建起了新房间（生命 ${r.life}${(r.rebuilds || 0) > 1 ? `，历经 ${r.rebuilds} 次坍塌，已大不如前` : ''}，原墙型恢复）。`);
  }
}

function killArmy() {
  S.deadTotal += armyTotal();
  S.player.sword = 0; S.player.shield = 0; S.player.dragoon = 0; S.player.bomber = 0;
  S.player.elite = { sword: 0, shield: 0, dragoon: 0, bomber: 0 };
}

/* 超编检查：immediate=true 时立即压损房间（分房/破墙合并等容量骤减的瞬间）；
 * 否则仅警告（日结统一扣）。压损可能触发合并/坍塌——危房养不下大军。 */
function enforceCapacity(immediate) {
  const r = room(S.player.x, S.player.y);
  const over = armyTotal() - roomCap(r);
  if (over <= 0) return;
  log(`房间拥挤（超编 ${over} 人）：每日将持续损耗房间生命，请转移或遣散。`, 'bad');
  if (immediate && !r.collapsed) {
    const dmg = Math.ceil(over / 3);
    const sp = groupStandPoint(masterRoom(r));
    pushFx(sp.x, sp.y, 'no-ap', `超编压损 -${dmg}`, 900);
    damageRoom(r, dmg, '（大军涌入压损）');
    log(`大军涌入狭小房间，房梁吱呀作响：房间生命 -${dmg}。`, 'bad');
  }
}

/* ---------------- 战斗 ---------------- */
/* 兵种克制环：剑客克投弹手、投弹手克盾兵、盾兵克龙骑士、龙骑士克剑客 */
const COUNTERS = { sword: 'bomber', bomber: 'shield', shield: 'dragoon', dragoon: 'sword' };
const TYPE_CN = { sword: '刀盾', shield: '长枪', dragoon: '游骑', bomber: '火油' };
function counterMult(atkType, defType) {
  if (COUNTERS[atkType] === defType) return 1.5;  // 克制
  if (COUNTERS[defType] === atkType) return 0.7;  // 被克
  return 1;
}
function playerPower(enemyType, cramped) {
  const p = S.player;
  let sum = 0;
  for (const t of UNIT_TYPES) {
    const base = (t === 'sword' ? CONFIG.SWORD_ATK : t === 'shield' ? CONFIG.SHIELD_DEF
      : t === 'dragoon' ? CONFIG.DRAGOON_ATK : CONFIG.BOMBER_ATK)
      + CONFIG.TRAIN_BONUS * (t === 'shield' ? p.def : p.atk);
    // 狭窄战场：远程兵种（龙骑士/投弹手）施展不开，战力 ×0.5
    const terrainK = (cramped && (t === 'dragoon' || t === 'bomber')) ? 0.5 : 1;
    // 破军 Lv1：我方克制加成 ×1.5→×1.75
    let cntK = enemyType ? counterMult(t, enemyType) : 1;
    if (cntK === 1.5 && isCmdr('yan') && S.skills.b >= 1) cntK = 1.75;
    sum += p[t] * base * cntK * terrainK;
    if (p.elite && p.elite[t] > 0)   // 精锐老兵：每名额外 +40% 基础战力
      sum += Math.min(p.elite[t], p[t]) * base * 0.4 * cntK * terrainK;
  }
  // 淬炼 Lv3：全军战力 +10%
  if (isCmdr('yan') && S.skills.a >= 3) sum *= 1.1;
  return sum;
}

function loseFraction(frac) {
  const p = S.player;
  const losses = {};
  let lost = 0;
  for (const t of UNIT_TYPES) losses[t] = Math.min(p[t], Math.round(p[t] * frac));
  // 盾兵先承伤：从其他兵种的伤亡转移给盾兵（转移量不超过其现存盾兵数）
  if (p.shield > 0) {
    let cap = p.shield - losses.shield;
    for (const t of ['sword', 'dragoon', 'bomber']) {
      if (cap <= 0) break;
      const mv = Math.min(losses[t], cap);
      losses[t] -= mv; losses.shield += mv; cap -= mv;
    }
  }
  for (const t of UNIT_TYPES) { p[t] -= losses[t]; lost += losses[t]; }
  S.deadTotal += lost;
  return lost;
}

function battle(enemySize, label, enemyType, ambush, siegeK) {
  const p = S.player;
  const dominant = UNIT_TYPES.reduce((a, b) => (p[a] >= p[b] ? a : b));
  // 战斗地形化：狭窄房间限制双方实际参战的兵力比例，且远程兵种施展不开（×0.5）
  let cramped = false, cap = 0, pf = 1, ef = 1;
  if (S.layer === 'mid') {
    cap = Math.max(1, roomCap(room(S.player.x, S.player.y)));
    pf = Math.min(1, cap / Math.max(1, armyTotal()));
    ef = Math.min(1, cap / Math.max(1, enemySize));
    cramped = pf < 0.999 || ef < 0.999;
  }
  let pp = playerPower(enemyType, cramped);
  // 破军 Lv3：每日首战，战力 +25%
  if (isCmdr('yan') && S.skills.b >= 3 && !S.duelUsed) {
    pp *= 1.25; S.duelUsed = true;
    log('【破军·决战】全军奋勇，本战战力 +25%！', 'good');
  }
  let ep = enemySize * CONFIG.ENEMY_UNIT * (enemyType ? counterMult(enemyType, dominant) : 1) * (siegeK || 1);
  if (cramped && (enemyType === 'dragoon' || enemyType === 'bomber')) ep *= 0.5;
  let crampMsg = '';
  if (cramped) {
    pp *= pf; ep *= ef;
    crampMsg = `（狭窄战场·容量 ${cap}：我军发挥 ${Math.round(pf * 100)}%，敌军发挥 ${Math.round(ef * 100)}%，远程 ×0.5）`;
  }
  log(`遭遇战：${label}（敌军 ${enemySize}）战力 ${Math.round(pp)} vs ${Math.round(ep)}${crampMsg}`);
  if (pp >= ep) {
    const ratio = ep / (pp + ep);
    // 金蝉 Lv1：被接战（敌军追上）时伤亡 -25%
    const casK = (isCmdr('bai') && S.skills.b >= 1 && ambush) ? 0.75 : 1;
    const lost = loseFraction(ratio * 0.9 * casK);
    log(`胜利！歼灭 ${label}。阵亡 ${lost} 人。`, 'good');
    if (typeof tutorialEvent === 'function') tutorialEvent('battle-win');
    // 血饷：任意层战斗胜利，按歼敌数 5% 补充兵力；下层额外 +1 怨气
    if (isCmdr('yan') && enemySize > 0) {
      const gain = Math.max(1, Math.floor(enemySize * 0.05));
      p.sword += gain;
      log(`【血饷】收编溃卒 ${gain} 人入伍。`, 'good');
      if (S.layer === 'lower' && S.lower) S.lower.rage = Math.min(100, (S.lower.rage || 0) + 1);
    }
    if (S.layer === 'upper') { const g = resBonus(8); S.gold += g; log(`缴获军资：失落币 +${g}（现 ${S.gold}）。`, 'good'); }
    // 战斗动画：两军对冲 → 碰撞闪光+震屏 → 伤亡数字
    if (S.layer === 'mid') {
      pushAnim({ kind: 'clash', wx: p.x + 0.5, wy: p.y + 0.5, dur: 700, el: enemySize, pl: lost });
    } else if (S.layer === 'upper' && S.upper) {
      const isl = S.upper.islands[S.upper.playerIsl];
      pushAnim({ kind: 'clash', wx: isl.x, wy: isl.y, dur: 700, el: enemySize, pl: lost });
    }
    startAnims();
    return true;
  }
  // 金蝉 Lv3：战败不再全歼——保留 20% 兵力撤入相邻房间
  if (isCmdr('bai') && S.skills.b >= 3) {
    const opts = [];
    for (const [, [dx, dy]] of Object.entries(DIRS)) {
      const nx = p.x + dx, ny = p.y + dy;
      if (S.layer === 'mid' && inMap(nx, ny) && !room(nx, ny).collapsed
        && edgeOpen(p.x, p.y, nx, ny)) opts.push([nx, ny]);
    }
    if (opts.length) {
      for (const t of UNIT_TYPES) p[t] = Math.ceil(p[t] * 0.2);
      const [nx, ny] = opts[Math.floor(Math.random() * opts.length)];
      if (S.layer === 'mid') { p.x = nx; p.y = ny; S.selected = room(nx, ny); }
      log(`【金蝉·脱困】残部突围！保留 20% 兵力撤至 (${nx},${ny})。`, 'day');
      return false;
    }
  }
  killArmy();
  defeat('天道难违', `你的军队被 ${label} 全歼，突围失败。`);
  return false;
}

function enemiesAt(x, y) { return S.enemies.filter(e => e.x === x && e.y === y); }

/* 投弹手·范围轰炸（真实机制）：战斗结束后对同处其余敌军溅射，每投弹手 0.5 伤害 */
function bomberSplash(list) {
  const p = S.player;
  const splash = Math.floor(p.bomber * 0.5);
  if (p.bomber <= 0 || splash <= 0) return;
  let hurt = 0, killed = 0;
  for (const e of list) {
    if (e.size <= 0) continue;
    const d = Math.min(e.size, splash);
    e.size -= d; S.deadTotal += d; hurt += d;
    if (e.size <= 0) killed++;
  }
  if (hurt) log(`投弹手范围轰炸：溅射波及 ${hurt} 人${killed ? `，全灭 ${killed} 支` : ''}。`, 'good');
}

function resolveRoomBattles() {
  const p = S.player;
  const r = room(p.x, p.y);
  if (r.base && S.garrison > 0) {
    // 城墙庇护：远程压制不足（龙骑+投弹 <15）时守军战力 ×1.5——攻城先备远程或炸弹消耗
    const ranged = S.player.dragoon + S.player.bomber;
    const siegeK = ranged >= 15 ? 1 : 1.5;
    if (siegeK > 1) log(`大本营城墙高耸：远程压制不足（龙骑+投弹 ${ranged}/15），守军据险而守，战力 ×1.5！`, 'bad');
    else log(`远程火力压制城墙（龙骑+投弹 ${ranged}/15），守军失去城防庇护。`, 'good');
    if (battle(S.garrison, '大本营驻军（长枪）', S.garrisonType || 'shield', false, siegeK)) {
      S.garrison = 0;
      victory('王国之子', '你攻破了敌方大本营，夺回印玺，旧部纷纷来投——王国属于你的血脉！');
      return;
    }
    return;
  }
  // 大房间是一个整体：敌军进入组内任何一格即接战
  const grp = playerGroup();
  const engaged = S.enemies.filter(e => grp.some(c => c.x === e.x && c.y === e.y));
  for (const e of engaged) {
    if (S.over) return;
    const label = e.guard ? `守卫（${TYPE_CN[e.type]}）` : `追兵 #${e.id}（${TYPE_CN[e.type]}）`;
    if (battle(e.size, label, e.type)) S.enemies = S.enemies.filter(x => x !== e);
    else return;
  }
  // 投弹手范围轰炸：对同房间其余敌军溅射
  bomberSplash(enemiesAt(p.x, p.y));
  S.enemies = S.enemies.filter(e => e.size > 0);
}

/* ---------------- 玩家行动（共享 + 中层） ---------------- */
/* 行动点不足：在部队所在地弹出警示动画（三层通用），让玩家当场感知 */
function noApFx() {
  let wx = null, wy = null;
  if (S.layer === 'mid') {
    const sp = groupStandPoint(masterRoom(room(S.player.x, S.player.y)));
    wx = sp.x; wy = sp.y;
  } else if (S.layer === 'lower' && S.lower && typeof lowerPlat === 'function') {
    const cp = lowerPlat(S.lower.plat); wx = cp.x; wy = cp.y;
  } else if (S.layer === 'upper' && S.upper && typeof skyIsl === 'function') {
    const isl = skyIsl(S.upper.playerIsl); wx = isl.x; wy = isl.y;
  }
  if (wx !== null) pushFx(wx, wy, 'no-ap', '行动点不足！', 900);
}
function spend(n) {
  if (S.over) return false;
  if (S.ap < n) { log('行动点不足。', 'bad'); noApFx(); return false; }
  S.ap -= n; return true;
}

/* 统帅技能效果查询 */
function buildCost() { return CONFIG.BUILD_COST; }
/* 跨层共享的每日刷新：行动点（筹策）、主帅日技次数、技能点 */
function dailyRefresh() {
  // 玄璜·筹策：Lv1 每 2 天 +1 / Lv2 每日 +1 / Lv3 每日 +1 且当日未用的 1 点结转
  const carry = (isCmdr('xuan') && S.skills.a >= 3) ? Math.min(S.ap, 1) : 0;
  const apBonus = !isCmdr('xuan') || S.skills.a === 0 ? 0
    : S.skills.a >= 2 ? 1 : (S.day % 2 === 0 ? 1 : 0);
  S.ap = CONFIG.AP_PER_DAY + apBonus + carry;
  if (apBonus) log('【筹策】运筹帷幄，本日行动点 +1。', 'good');
  if (carry) log('【筹策·三】昨日结余的 1 行动点结转今日。', 'good');
  S.disbandUsed = 0;
  S.freeMoves = isCmdr('bai') ? S.skills.a : 0;              // 疾风：每日免费移动次数刷新
  S.freeStrike = (isCmdr('yan') && S.skills.b >= 2) ? 1 : 0; // 破军 Lv2：免费远程打击
  S.duelUsed = false;                                        // 破军 Lv3：每日首战刷新
  S.freeWarp = (isCmdr('xuan') && S.skills.b >= 3) ? 1 : 0;  // 通衢 Lv3：免费穿梭
  S.escapeUsed = false;                                      // 金蝉 Lv2：每日脱战刷新
  if (S.day % 4 === 0) {
    S.skillPts++;
    log('【统帅】历练已成，获得 1 技能点（可在军队面板分配）。', 'good');
  }
}

function assignSkill(key) {
  if (!S.commander || S.skillPts <= 0 || S.skills[key] >= 3) return;
  S.skillPts--; S.skills[key]++;
  const lineName = COMMANDERS[S.commander].lines[key].name;
  log(`统帅技能【${lineName}】升至 Lv.${S.skills[key]}。`, 'good');
  if (isCmdr('bai') && key === 'a') S.freeMoves += 1;        // 疾风：即刻补 1 次免费移动
  if (isCmdr('yan') && key === 'b' && S.skills.b === 2) S.freeStrike = 1;  // 破军 Lv2
  if (isCmdr('xuan') && key === 'b' && S.skills.b === 3) S.freeWarp = 1;   // 通衢 Lv3
  render();
}

function doAction(act) {
  if (S.over) return;
  if (typeof scenGateAction === 'function' && !scenGateAction(act)) return;   // 教学引导：只放行当前目标
  if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].action) { UI[S.layer].action(act); render(); return; }
  midAction(act);
  render();
}

/* 训练效果结算：档位衰减 × 淬炼 ×（安全房减半）×（软上限 10，超出部分效果减半） */
function trainGain(r, cur, forgeK) {
  let effK = [1, 0.8, 0.5, 0.2][roomTier(masterRoom(r).life)] * forgeK;
  let note = '';
  if (masterRoom(r).life > CONFIG.SAFE_LIFE) { effK *= 0.5; note = '，安全房安逸减半'; }
  const over = Math.max(0, cur + effK - 10);   // 软上限 10：超出部分效果减半
  if (over > 0) { effK -= over / 2; note += '，已臻化境效果减半'; }
  return { effK, note };
}

function midAction(act) {
  // 选点/选边模式进行中改选其他行动 = 放弃该模式（未生效不收费），继续执行新行动
  if (S.pendingCell === 'buildwall' && act !== 'build-wall') {
    S.pendingCell = null; S.splitFlow = null;
    log('已放弃建造墙壁。');
  }
  if (S.pendingEdge === 'break' && act !== 'break-wall') {
    S.pendingEdge = null;
    log('已放弃破坏墙壁。');
  }
  if (S.pendingCell === 'bomb' && act !== 'use-bomb') {
    S.pendingCell = null;
    log('已放弃使用炸弹。');
  }
  if (S.pendingCell === 'strike' && act !== 'strike') {
    S.pendingCell = null;
    log('已放弃远程打击。');
  }
  S.enddayArm = false;   // 超编确认待命期间改做其他行动 = 放弃当日结束确认
  const p = S.player;
  const r = room(p.x, p.y);
  switch (act) {
    case 'train-atk': {
      if (!spend(1)) break;
      // 训练效果随房间档位衰减：完好100% / 磨损80% / 破损50% / 危房20%；淬炼 +25%/50%
      const forgeK = isCmdr('yan') ? 1 + 0.25 * Math.min(S.skills.a, 2) : 1;
      const { effK, note } = trainGain(r, p.atk, forgeK);
      p.atk += effK;
      damageRoom(r, CONFIG.TRAIN_LIFE, '（训练损耗）');
      pushFx(p.x + 0.5, p.y + 0.5, 'train-atk');
      log(`训练·攻击：全军攻击 +${(CONFIG.TRAIN_BONUS * effK).toFixed(2)}（当前 Lv.${p.atk.toFixed(1)}`
        + `${forgeK > 1 ? '，【淬炼】' : ''}${note}），房间生命 -${CONFIG.TRAIN_LIFE}。`);
      if (typeof tutorialEvent === 'function') { tutorialEvent('train'); tutorialEvent('train-atk'); }
      break;
    }
    case 'train-def': {
      if (!spend(1)) break;
      const forgeK = isCmdr('yan') ? 1 + 0.25 * Math.min(S.skills.a, 2) : 1;
      const { effK, note } = trainGain(r, p.def, forgeK);
      p.def += effK;
      damageRoom(r, CONFIG.TRAIN_LIFE, '（训练损耗）');
      pushFx(p.x + 0.5, p.y + 0.5, 'train-def');
      log(`训练·防御：全军防御 +${(CONFIG.TRAIN_BONUS * effK).toFixed(2)}（当前 Lv.${p.def.toFixed(1)}`
        + `${forgeK > 1 ? '，【淬炼】' : ''}${note}），房间生命 -${CONFIG.TRAIN_LIFE}。`);
      if (typeof tutorialEvent === 'function') { tutorialEvent('train'); tutorialEvent('train-def'); }
      break;
    }
    case 'rest': {
      if (!spend(1)) break;
      const mr = masterRoom(r);   // 合并组共享生命，休息修的是整组
      const t0 = roomTier(mr.life);
      const before = mr.life;
      mr.life = Math.min(CONFIG.LIFE_MAX, mr.life + CONFIG.REST_LIFE);
      const gained = mr.life - before;
      pushFx(p.x + 0.5, p.y + 0.5, 'heal', `+${gained}`);
      log(`休息：房间生命 +${gained}（现 ${mr.life}）。`);
      if (typeof tutorialEvent === 'function') tutorialEvent('rest');
      if (roomTier(mr.life) < t0) log(`房间修复至「${TIER_NAME[roomTier(mr.life)]}」。`);
      if (mr.life > CONFIG.SAFE_LIFE) {
        const squeeze = gained * 0.25;
        for (const [d, [dx, dy]] of Object.entries(DIRS)) {
          const nx = r.x + dx, ny = r.y + dy;
          if (inMap(nx, ny) && !room(nx, ny).collapsed) {
            damageRoom(room(nx, ny), squeeze, '（被相邻房间挤压）');
          }
        }
        log(`房间扩张挤压四周（各 -${squeeze.toFixed(1)} 生命）。`);
      }
      break;
    }
    case 'recruit-sword': case 'recruit-shield': {
      const cap = roomCap(r);
      if (armyTotal() >= cap) {
        log('房间容量已满，无法招募。', 'bad');
        if (typeof tutorialEvent === 'function') tutorialEvent('cap');
        break;
      }
      if (!spend(2)) break;
      const n = Math.min(CONFIG.RECRUIT_NUM, cap - armyTotal());
      if (act === 'recruit-sword') p.sword += n; else p.shield += n;
      damageRoom(r, n * CONFIG.RECRUIT_LIFE, '（招募损耗）');
      pushFx(p.x + 0.5, p.y + 0.5, 'recruit', `+${n}`);
      log(`招募 ${n} 名${act === 'recruit-sword' ? '剑客' : '盾兵'}，房间生命 -${(n * CONFIG.RECRUIT_LIFE).toFixed(1)}。`);
      if (typeof tutorialEvent === 'function') { tutorialEvent('recruit'); tutorialEvent(act); }
      break;
    }
    case 'dig': {
      const fc = playerGroup().find(c => c.resource);   // 大房间内设施通用
      if (!fc) { log('这里不是资源房，无宝可挖。', 'bad'); break; }
      if (!spend(2)) break;
      fc.resource = false;
      pushFx(fc.x + 0.5, fc.y + 0.5, 'dig');
      gainTreasure(TREASURE_POOL);
      if (Math.random() < 0.3) { S.bombs++; log('额外发现一枚炸弹（库存 +1）。', 'good'); }
      if (typeof tutorialEvent === 'function') tutorialEvent('dig');
      break;
    }
    // ---- 商店房交易（即时，不耗 AP） ----
    case 'shop-open': {
      const fc = playerGroup().find(c => c.shop);
      if (!fc) { log('这里不是商店房。', 'bad'); break; }
      if (typeof tutorialEvent === 'function') tutorialEvent('shop');
      openShop(fc);
      break;
    }
    case 'shop-bomb': {
      if (!r.shop || r.shopStock.bomb <= 0) { log('本店炸弹已售罄。', 'bad'); break; }
      if (S.wood < 8) { log('木材不足（8 木）。', 'bad'); break; }
      S.wood -= 8; r.shopStock.bomb--; S.bombs++;
      pushFx(p.x + 0.5, p.y + 0.5, 'coin', '-8木');
      log('商店购入：炸弹 ×1（-8 木）。', 'good');
      break;
    }
    case 'shop-treasure': {
      if (!r.shop || r.shopStock.treasure <= 0) { log('本店宝藏已售罄。', 'bad'); break; }
      if (S.wood < 15) { log('木材不足（15 木）。', 'bad'); break; }
      S.wood -= 15; r.shopStock.treasure--;
      pushFx(p.x + 0.5, p.y + 0.5, 'coin', '-15木');
      gainTreasure(TREASURE_POOL);
      break;
    }
    case 'shop-skill': {
      if (!r.shop) { log('这里没有商店。', 'bad'); break; }
      const price = 20 + 5 * (S.skillShopBought || 0);   // 兵法心得不限量，价格递增 20/25/30…
      if (S.wood < price) { log(`木材不足（${price} 木）。`, 'bad'); break; }
      S.wood -= price; S.skillShopBought = (S.skillShopBought || 0) + 1; S.skillPts++;
      pushFx(p.x + 0.5, p.y + 0.5, 'coin', '+1点');
      log(`商店购入：兵法心得，统帅技能点 +1（-${price} 木，下一份 ${price + 5} 木）。`, 'good');
      break;
    }
    case 'camp':
      if (r.camp) { log('此处已扎营。', 'bad'); break; }
      if (!spend(1)) break;
      r.camp = true;
      pushFx(p.x + 0.5, p.y + 0.5, 'energy');
      log('结营扎寨：敌军进入本房间前需先花一天破营。');
      break;
    case 'disband': {
      if (armyTotal() <= roomCap(masterRoom(r))) { log('未超编，无需遣散——遣散换点是超编时的急救阀（把住不下的兵换成行动点）。', 'bad'); break; }
      if (S.disbandUsed >= CONFIG.DISBAND_MAX) { log('今日遣散换点已达上限（+3）。', 'bad'); break; }
      if (armyTotal() < CONFIG.DISBAND_NUM) { log(`兵力不足 ${CONFIG.DISBAND_NUM}，无法遣散。`, 'bad'); break; }
      let n = CONFIG.DISBAND_NUM;
      while (n-- > 0) {
        const t = UNIT_TYPES.reduce((a, b) => (S.player[a] >= S.player[b] ? a : b));
        S.player[t]--; S.deadTotal++;
      }
      S.disbandUsed++; S.ap++;
      pushFx(p.x + 0.5, p.y + 0.5, 'dissipate');
      log(`遣散 ${CONFIG.DISBAND_NUM} 名士兵，行动点 +1（今日已用 ${S.disbandUsed}/${CONFIG.DISBAND_MAX}）。`);
      break;
    }
    case 'build-wall': {
      if (S.ap < 1) { log('行动点不足（建造需 1 点）。', 'bad'); noApFx(); break; }
      if (S.wood < buildCost()) { log('木材不足。', 'bad'); break; }
      S.pendingCell = S.pendingCell === 'buildwall' ? null : 'buildwall';
      S.pendingEdge = null; S.splitFlow = null;
      break;
    }
    case 'break-wall': {
      if (S.pendingEdge !== 'break' && S.ap < 1) { log('行动点不足（破墙需 1 点）。', 'bad'); noApFx(); break; }
      S.pendingEdge = S.pendingEdge === 'break' ? null : 'break';
      S.pendingCell = null; S.splitFlow = null;
      break;
    }
    case 'build-part-h': case 'build-part-v': {
      if (r.partition) { log('本房间已有隔断。', 'bad'); break; }
      if (S.wood < buildCost()) { log('木材不足。', 'bad'); break; }
      if (!spend(1)) break;
      S.wood -= buildCost();
      r.partition = act === 'build-part-h' ? 'h' : 'v';
      log(`建造·隔断：一座${r.partition === 'h' ? '横向' : '纵向'}廊桥从房间顶部横跨而过，`
        + `敌军无法${r.partition === 'h' ? '南北' : '东西'}向穿行（我方不受影响）。`);
      break;
    }
    case 'use-bomb': {
      if (S.bombs <= 0) { log('没有炸弹了。', 'bad'); break; }
      if (S.pendingCell !== 'bomb' && S.ap < 1) { log('行动点不足（引爆炸弹需 1 点）。', 'bad'); noApFx(); break; }
      S.pendingCell = S.pendingCell === 'bomb' ? null : 'bomb';
      break;
    }
    case 'strike': {
      if (p.dragoon <= 0 && p.bomber <= 0) { log('没有远程兵种（龙骑士/投弹手）。', 'bad'); break; }
      if (S.pendingCell !== 'strike' && S.ap < 1 && S.freeStrike <= 0) { log('行动点不足（远程打击需 1 点）。', 'bad'); noApFx(); break; }
      S.pendingCell = S.pendingCell === 'strike' ? null : 'strike';
      break;
    }
    case 'retreat':
      if (S.retreat && p.x === S.retreat.x && p.y === S.retreat.y) {
        victory('全身而退', '你带着残部与印玺抵达撤退点，成功突围。留得青山在，不怕没柴烧。');
      }
      break;
    // ---- 层间交接 ----
    case 'use-crack': {
      const fc = playerGroup().find(c => c.crack > 0);
      if (!DEBUG_LAYERS && !fc) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      gotoUpper('crack', (fc ? fc.crack : 0) || 3);
      break;
    }
    case 'use-tunnel': {
      const fc = playerGroup().find(c => c.tunnel);
      if (!DEBUG_LAYERS && !fc) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      enterAbyss();
      break;
    }
  }
}

/* ---------------- 建造墙壁·地图直选（封门 + 大房间分房） ---------------- */
/* 大房间内所有能干净二分的内部接缝：临时封闭后恰好分成两个连通块（全覆盖）才可选 */
function splitSeams(m) {
  const cells = groupCells(m);
  const inGroup = (c) => !c.collapsed && masterRoom(c) === m;
  const comp = (start) => {
    const seen = new Set([idx(start.x, start.y)]), q = [start], out = [];
    while (q.length) {
      const c = q.pop(); out.push(c);
      for (const [d, [dx, dy]] of Object.entries(DIRS)) {
        const nx = c.x + dx, ny = c.y + dy;
        if (!inMap(nx, ny) || seen.has(idx(nx, ny)) || !c.edges[d]) continue;
        const nc = room(nx, ny);
        if (!inGroup(nc)) continue;
        seen.add(idx(nx, ny)); q.push(nc);
      }
    }
    return out;
  };
  const out = [];
  for (const c of cells) {
    for (const d of ['e', 's']) {   // 每对相邻格只查一次
      const [dx, dy] = DIRS[d];
      const nx = c.x + dx, ny = c.y + dy;
      if (!inMap(nx, ny) || !c.edges[d]) continue;
      const nc = room(nx, ny);
      if (!inGroup(nc)) continue;
      setEdge(c.x, c.y, nx, ny, false);
      const sideA = comp(c), sideB = comp(nc);
      const rest = cells.filter(x => !sideA.includes(x) && !sideB.includes(x));
      setEdge(c.x, c.y, nx, ny, true);
      if (!rest.length) out.push({ a: c, b: nc, d, sideA, sideB });
    }
  }
  return out;
}

/* 分房执行：收费 → 落墙 → 拆分 → 军团走入所选一侧 → 走到后墙才升起 */
function execSplit(sideCell) {
  const F = S.splitFlow;
  const p = S.player;
  const m = masterRoom(room(p.x, p.y));
  const { a, b } = F.edge;
  if (!spend(1)) { S.pendingCell = null; S.splitFlow = null; render(); return; }
  S.wood -= buildCost();
  const sp0 = groupStandPoint(m);
  setEdge(a.x, a.y, b.x, b.y, false);
  S.brokenEdges.delete(edgeKey(a.x, a.y, b.x, b.y));   // 重建被破过的边：清除废墟标记，否则画了废墟不画墙
  if (!splitRoom(m, sideCell)) setEdge(a.x, a.y, b.x, b.y, true);   // 劈不开就还原：组内不留幻影墙
  const nm = masterRoom(sideCell);
  p.x = sideCell.x; p.y = sideCell.y;
  S.selected = sideCell;
  const sp1 = groupStandPoint(nm);
  // 先走后墙：军团走到位的动画结束后，墙壁才升起（期间静态墙由 holdEdge 抑制；
  // 抑制随动画存亡——动画被新动画顶掉时抑制自动解除，不会永久不画）
  if (typeof requestAnimationFrame === 'function') {
    pushAnim({ kind: 'walk-player', fx: sp0.x, fy: sp0.y, x: sp1.x, y: sp1.y, dur: 400 });
    pushAnim({ kind: 'wall-build', wx: (a.x + b.x + 1) / 2, wy: (a.y + b.y + 1) / 2,
               x1: a.x, y1: a.y, x2: b.x, y2: b.y, dur: 620, delay: 400,
               holdEdge: edgeKey(a.x, a.y, b.x, b.y) });
  }
  startAnims();
  log(`建造墙壁：房间沿 (${a.x},${a.y})-(${b.x},${b.y}) 一分为二，你率军团驻入 (${sideCell.x},${sideCell.y}) 侧。`);
  if (typeof tutorialEvent === 'function') { tutorialEvent('build'); tutorialEvent('build-split'); }
  // 分房伤筋动骨：两侧结构各受创（生命 -10）——大房间不是免费的两个房，
  // 可能触发连锁的合并/坍塌（危房硬劈会直接塌，砸到算自己的）
  const side1 = masterRoom(room(a.x, a.y)), side2 = masterRoom(room(b.x, b.y));
  damageRoom(side1, 10, '（分房伤筋）');
  if (side2 !== side1) damageRoom(side2, 10, '（分房伤筋）');
  // 危房经不住动工：分房后 ≤20 命的侧直接坍塌（与破墙同一规则，关掉卡血窗口）
  for (const q of [side1, side2])
    if (!q.collapsed && !q.base && q.life > 0 && q.life <= 20) collapseRoom(q, '（危房经不住分房）');
  enforceCapacity(true);   // 分房容量骤减：超编立刻压损
  S.pendingCell = null; S.splitFlow = null;
  resolveRoomBattles();
  render();
}

/* 地图直选总入口：封门（点周界门洞接缝）/ 分房（点房内可二分接缝：
 * 军团站在缝上 → 选边进驻；不在缝上 → 直接落墙并移入新房间中心） */
function onBuildwallClick(mx, my, cell) {
  const p = S.player;
  const m = masterRoom(room(p.x, p.y));
  const grp = playerGroup();
  const F = S.splitFlow;
  if (F && F.stage === 'side') {
    // 按屏幕距离选最近的一侧（「进驻」徽标点击宽容——点在徽标任意处都算选中该侧）
    let best = null, bd = T * 0.5;
    for (const c of F.sideA.concat(F.sideB)) {
      const P = proj(c.x + 0.5, c.y + 0.5);
      const d = Math.hypot(mx - P[0], my - P[1]);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) { log('请点击其中一侧进驻（或点其他行动按钮放弃建墙）。', 'bad'); render(); return; }
    execSplit(best);
    return;
  }
  // —— 入口 ——
  if (!cell) { S.pendingCell = null; render(); return; }
  // 收集可点接缝：周界门洞（封门）+ 房内可二分接缝（分房），按距离取最近者
  let best = null, bd = T * 0.28;
  for (const e of openPerimeterEdges(m)) {
    const [P1, P2] = edgeSeg(e.c, e.d);
    const d = segDistPt(mx, my, P1, P2);
    if (d < bd) { bd = d; best = { kind: 'seal', e }; }
  }
  if (m.area > 1) {
    for (const sm of splitSeams(m)) {
      const [P1, P2] = edgeSeg(sm.a, sm.d);
      const d = segDistPt(mx, my, P1, P2);
      if (d < bd) { bd = d; best = { kind: 'split', sm }; }
    }
  }
  if (best && typeof scenGateSeam === 'function' && !scenGateSeam(best.kind)) return;   // 教学引导：只放行目标缝型
  if (best && best.kind === 'seal') {
    const e = best.e;
    if (!spend(1)) { render(); return; }
    S.wood -= buildCost();
    S.brokenEdges.delete(edgeKey(e.c.x, e.c.y, e.nx, e.ny));
    setEdge(e.c.x, e.c.y, e.nx, e.ny, false);
    pushWallAnim(e.c.x, e.c.y, e.nx, e.ny, 'wall-build');
    const DIR_CN = { n: '北', s: '南', w: '西', e: '东' };
    log(`建造墙壁：封住了 (${e.c.x},${e.c.y}) ${DIR_CN[e.d]}侧的门洞。`);
    if (typeof tutorialEvent === 'function') { tutorialEvent('build'); tutorialEvent('build-seal'); }
    S.pendingCell = null;
    render(); return;
  }
  if (best && best.kind === 'split') {
    const sm = best.sm;
    S.splitFlow = { stage: 'side', edge: { a: sm.a, b: sm.b }, sideA: sm.sideA, sideB: sm.sideB };
    // 军团是否正站在这条接缝上（立足点落在墙线上）
    const sp = groupStandPoint(m);
    const onSeam = sm.d === 'e'
      ? Math.abs(sp.x - (Math.min(sm.a.x, sm.b.x) + 1)) < 0.06
      : Math.abs(sp.y - (Math.min(sm.a.y, sm.b.y) + 1)) < 0.06;
    if (onSeam) {
      log('军团正站在这条接缝上——点击你要进入的一侧（先走过去，走到后墙才升起）。', 'day');
      render(); return;
    }
    execSplit(room(p.x, p.y));   // 不在缝上：直接落墙，军团位移到（玩家所在侧的）新房间中心
    return;
  }
  if (grp.some(c => c.x === cell.x && c.y === cell.y)) {
    log(m.area > 1 ? '分房：点击房内红色虚线接缝（能干净二分的缝才可点）。' : '单格房间无法从中间造墙（可用隔断帘幕）。', 'bad');
  } else {
    log('封门：点周界金色虚线门洞；分房：点房内红色虚线接缝。', 'bad');
  }
  render();
}

/* 合并组周界上所有敞开的门洞（可封接缝）：{ c: 组内格, d: 方向, nx, ny: 门外格 } */
function openPerimeterEdges(m) {
  const out = [];
  for (const c of groupCells(m)) {
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (!inMap(nx, ny) || !c.edges[d]) continue;
      const nc = room(nx, ny);
      if (nc.collapsed || masterRoom(nc) === m) continue;
      out.push({ c, d, nx, ny });
    }
  }
  return out;
}
/* 接缝的屏幕线段（两端点） */
function edgeSeg(c, d) {
  if (d === 'n') return [proj(c.x, c.y), proj(c.x + 1, c.y)];
  if (d === 's') return [proj(c.x, c.y + 1), proj(c.x + 1, c.y + 1)];
  if (d === 'w') return [proj(c.x, c.y), proj(c.x, c.y + 1)];
  return [proj(c.x + 1, c.y), proj(c.x + 1, c.y + 1)];
}
function segDistPt(px, py, A, B) {
  const dx = B[0] - A[0], dy = B[1] - A[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - A[0]) * dx + (py - A[1]) * dy) / l2));
  return Math.hypot(px - (A[0] + t * dx), py - (A[1] + t * dy));
}

/* 分房流程的地图覆盖层（徽标/条带/落墙点/两侧着色），迷雾之后 crisp 绘制 */
function drawSplitFlow() {
  if (S.pendingCell !== 'buildwall') return;
  const p = S.player;
  const m = masterRoom(room(p.x, p.y));
  const F = S.splitFlow;
  const tint = (cells, fill) => {
    for (const c of cells) {
      const A = proj(c.x, c.y), B = proj(c.x + 1, c.y), C = proj(c.x + 1, c.y + 1), D = proj(c.x, c.y + 1);
      poly([A, B, C, D], fill);
    }
  };
  // 显示大房间内含小房间的边框（棕色虚线格界）：墙永远落在这些线上，让玩家看清落墙位置
  if (m.area > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(120,85,45,.55)'; ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    for (const c of playerGroup()) {
      for (const d of ['e', 's']) {   // 每对相邻格只画一次
        const [dx, dy] = DIRS[d];
        const nx = c.x + dx, ny = c.y + dy;
        if (!inMap(nx, ny)) continue;
        const nc = room(nx, ny);
        if (nc.collapsed || masterRoom(nc) !== m) continue;
        const P1 = d === 'e' ? proj(c.x + 1, c.y) : proj(c.x, c.y + 1);
        const P2 = d === 'e' ? proj(c.x + 1, c.y + 1) : proj(c.x + 1, c.y + 1);
        ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
      }
    }
    ctx.restore();
  }
  if (!F) {
    // 高亮的是接缝而不是地块：
    // 周界敞开门洞 = 金色虚线 + 「封」（点击直接建造）；房内可二分接缝 = 红色虚线 + 「墙」（点击分房）
    for (const e of openPerimeterEdges(m)) {
      const [P1, P2] = edgeSeg(e.c, e.d);
      ctx.strokeStyle = 'rgba(217,164,65,.9)'; ctx.lineWidth = 4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
      ctx.setLineDash([]);
      const mx = (P1[0] + P2[0]) / 2, my = (P1[1] + P2[1]) / 2;
      ctx.fillStyle = 'rgba(250,246,235,.95)';
      ctx.strokeStyle = '#b8862a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mx, my - 3, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8a6420'; ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('封', mx, my - 3);
      ctx.textBaseline = 'alphabetic';
    }
    if (m.area > 1) {
      for (const sm of splitSeams(m)) {
        const [P1, P2] = edgeSeg(sm.a, sm.d);
        ctx.strokeStyle = 'rgba(192,57,43,.9)'; ctx.lineWidth = 4;
        ctx.setLineDash([8, 5]);
        ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
        ctx.setLineDash([]);
        const mx = (P1[0] + P2[0]) / 2, my = (P1[1] + P2[1]) / 2;
        ctx.fillStyle = 'rgba(250,246,235,.95)';
        ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(mx, my - 3, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c0392b'; ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('墙', mx, my - 3);
        ctx.textBaseline = 'alphabetic';
      }
    }
    return;
  }
  if (F.stage === 'side') {
    // 先选落脚点：两侧着色 + 「进驻」徽标（点击侧军团先走过去，走到后墙才升起）
    const pulse = 0.7 + 0.3 * Math.sin(nowMs() / 300);
    const sideUI = (cells, fill, stroke) => {
      tint(cells, fill);
      const cx = cells.reduce((s, c) => s + c.x + 0.5, 0) / cells.length;
      const cy = cells.reduce((s, c) => s + c.y + 0.5, 0) / cells.length;
      const P = proj(cx, cy);
      ctx.fillStyle = `rgba(250,246,235,${0.85 * pulse + 0.15})`;
      ctx.strokeStyle = stroke; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(P[0], P[1], T * 0.3, T * 0.17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = stroke; ctx.font = `bold ${Math.round(T * 0.13)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('进驻', P[0], P[1]);
      ctx.textBaseline = 'alphabetic';
    };
    sideUI(F.sideA, 'rgba(90,170,90,.25)', '#3f8a3f');
    sideUI(F.sideB, 'rgba(90,140,200,.25)', '#3a6aa8');
    // 落墙位置：红色粗线（墙将在军团走过去之后从这里升起）
    const { a, b } = F.edge;
    let P1, P2;
    if (a.x !== b.x) { P1 = proj(a.x + 1, a.y); P2 = proj(a.x + 1, a.y + 1); }
    else { P1 = proj(a.x, a.y + 1); P2 = proj(a.x + 1, a.y + 1); }
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 5;
    ctx.setLineDash([10, 6]);
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
    ctx.setLineDash([]);
    const M = [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2];
    ctx.fillStyle = '#c0392b'; ctx.font = `bold ${Math.round(T * 0.12)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('墙', M[0], M[1] - 8);
  }
}

function applyEdgeAction(tx, ty) {  const p = S.player;
  const mode = S.pendingEdge;
  // 大房间内可从任意组格的边缘破墙/造墙
  const grp = playerGroup();
  const r = grp.find(c => Math.abs(tx - c.x) + Math.abs(ty - c.y) === 1) || room(p.x, p.y);
  const open = edgeOpen(r.x, r.y, tx, ty);
  if (mode === 'wall') {
    if (!open) { log('该方向已是墙壁。', 'bad'); return; }
    if (S.wood < buildCost()) { log('木材不足。', 'bad'); return; }
    if (!spend(1)) return;
    S.wood -= buildCost();
    S.brokenEdges.delete(edgeKey(r.x, r.y, tx, ty));
    setEdge(r.x, r.y, tx, ty, false);
    // 合并组内部造墙 = 分房（大房间沿格界劈开）；组间造墙 = 封门
    const A = masterRoom(r), B = masterRoom(room(tx, ty));
    if (A === B && A.area > 1) {
      splitRoom(A, room(tx, ty));
      enforceCapacity();   // 分房后容量可能下降
    } else {
      log(`建造·墙：封住了通往 (${tx},${ty}) 的门。`);
    }
    pushWallAnim(r.x, r.y, tx, ty, 'wall-build');
  } else if (mode === 'break') {
    if (open) { log('该方向是敞开的门，无需破坏。', 'bad'); return; }
    if (!spend(1)) return;   // 破墙 1 行动点
    setEdge(r.x, r.y, tx, ty, true);
    S.brokenEdges.add(edgeKey(r.x, r.y, tx, ty));
    S.playerBrokeWall = true;   // 玩家破墙记录（「当前目标」破墙启蒙步用）
    const wg = resBonus(CONFIG.BREAK_WOOD);   // 玄璜·积贮：破墙木材 +20%
    S.wood += wg;
    pushWallAnim(r.x, r.y, tx, ty, 'wall-break');
    // 主动合并：两房融合为大房间（吸收方=玩家所在房的主房），合并组共担破墙损伤
    // 危房经不住拆墙：双方生命都须 >20 才能合并——卡血到个位数再合并洗白的窗口不存在
    const A = masterRoom(r), B = masterRoom(room(tx, ty)), tgt = room(tx, ty);
    if (A !== B && !tgt.collapsed && !tgt.base && !A.collapsed && A.life > 20 && B.life > 20) {
      const sp0 = groupStandPoint(A);
      absorbRoom(A, B);
      damageRoom(A, CONFIG.BREAK_LIFE, '（破墙损毁）');
      // 合并后仍是危房（≤20）也保不住：拆墙震塌
      if (!A.collapsed && A.life > 0 && A.life <= 20) collapseRoom(A, '（危房经不住拆墙）');
      // 合并瞬间：军团自动走到大房间中央（立足点）
      const sp1 = groupStandPoint(A);
      if (Math.abs(sp1.x - sp0.x) + Math.abs(sp1.y - sp0.y) > 0.01) {
        pushAnim({ kind: 'walk-player', fx: sp0.x, fy: sp0.y, x: sp1.x, y: sp1.y, dur: 400 });
        startAnims();
      }
      log(`破墙而出！木材 +${wg}，合并后房间生命 -${CONFIG.BREAK_LIFE}。`);
    } else {
      damageRoom(r, CONFIG.BREAK_LIFE, '（破墙损毁）');
      damageRoom(tgt, CONFIG.BREAK_LIFE / 2, '（破墙波及）');
      // 危房（≤20 命）经不住拆墙：未塌到 0 的也直接坍塌
      for (const q of [masterRoom(r), masterRoom(tgt)])
        if (!q.collapsed && !q.base && q.life > 0 && q.life <= 20) collapseRoom(q, '（危房经不住拆墙）');
      log(`破墙而出！木材 +${wg}，本房间生命 -${CONFIG.BREAK_LIFE}。`);
    }
    enforceCapacity(true);   // 破墙合并后容量口径重算：超编立刻压损
    resolveRoomBattles();   // 破墙而入：并入的房间若有敌军立即接战
    if (typeof tutorialEvent === 'function') tutorialEvent('break');
  }
  S.pendingEdge = null;
  render();
}

function moveTo(x, y) {
  const p = S.player;
  const grp = playerGroup();
  // 大房间是一个整体：组内没有"走动"，点同组格子无效果
  if (grp.some(c => c.x === x && c.y === y)) { log('你们已在这个大房间里。'); return; }
  // 可从大房间任意一格的外缘走出去（1 行动点）
  // 目标格可能同时贴着组内多格——合并房是一个整体，只要任一格的门开着就能走
  const cands = grp.filter(c => Math.abs(x - c.x) + Math.abs(y - c.y) === 1);
  if (!cands.length) return;
  if (room(x, y).collapsed) { log('该房间已坍塌，无法进入。', 'bad'); return; }
  const fromCell = cands.find(c => edgeOpen(c.x, c.y, x, y));
  if (!fromCell) { log('此方向是墙壁，无法通行。', 'bad'); return; }
  // 容量闸门：房间太小挤不下全军
  const destM = masterRoom(room(x, y));
  if (armyTotal() > roomCap(destM)) {
    const dsp = groupStandPoint(destM);
    pushFx(dsp.x, dsp.y, 'no-ap', '容量不足！', 900);
    log(`房间太小：容量 ${roomCap(destM)} < 兵力 ${armyTotal()}，全军挤不进去——请遣散减员，或破墙合并出大房间。`, 'bad');
    if (typeof tutorialEvent === 'function') tutorialEvent('cap');
    render(); return;
  }
  if (S.freeMoves > 0) { S.freeMoves--; log('免费移动（不耗行动点）。'); }
  else if (!spend(1)) return;
  // 行走动画：从当前组立足点走到目标组的立足点
  const sp0 = groupStandPoint(masterRoom(fromCell));
  const sp1 = groupStandPoint(masterRoom(room(x, y)));
  pushAnim({ kind: 'walk-player', fx: sp0.x, fy: sp0.y, x: sp1.x, y: sp1.y, dur: 350 });
  startAnims();
  // 记录“来时房间”：从非安全房进入安全房时（安全房长驻税的撤回目标）
  if (masterRoom(room(x, y)).life > CONFIG.SAFE_LIFE && masterRoom(room(p.x, p.y)).life <= CONFIG.SAFE_LIFE)
    S.safeFrom = { x: p.x, y: p.y };
  p.x = x; p.y = y;
  S.selected = room(x, y);
  // 途中事件：首次踏入的房间（设施房除外）小概率遭遇
  if (!room(x, y).visited) { room(x, y).visited = true; travelEvent(room(x, y)); }
  // 我军穿过隔断帘幕：绿光闪烁
  if (room(x, y).partition) pushFx(x + 0.5, y + 0.5, 'part-green', '', 450);
  enforceCapacity();
  log(`离开 → 房间 (${x},${y})。`);
  resolveRoomBattles();
  if (typeof tutorialEvent === 'function') tutorialEvent('move');
  render();
}

/* 途中事件弹卡：金边卡片 + 图标 + 结果，点「继续」关闭（伏击在关卡后才开战）。
 * 无 DOM 环境（测试桩）降级为直接执行 onClose。 */
function showTravelEvent(icon, title, body, onClose, buttons) {
  // buttons: [{t, cls?, cb}] 多按钮模式（抉择卡）；无 DOM 环境（测试桩）默认执行第一个按钮
  if (typeof document === 'undefined' || !document.body || !document.createElement) {
    if (buttons && buttons.length) buttons[0].cb();
    else if (onClose) onClose();
    return;
  }
  mapTip(null);   // 弹卡前清掉悬停提示，避免两层叠加
  const old = document.getElementById('travel-event');
  if (old && old.remove) old.remove();
  const mask = document.createElement('div');
  mask.id = 'travel-event';
  const btns = buttons && buttons.length
    ? buttons.map((b, i) => `<button data-i="${i}"${b.cls ? ` class="${b.cls}"` : ''}>${b.t}</button>`).join('')
    : '<button data-i="-1">继续 ▸</button>';
  mask.innerHTML = `<div id="tev-box"><canvas width="90" height="64"></canvas><h3>${title}</h3><p>${body}</p><div id="tev-btns">${btns}</div></div>`;
  document.body.appendChild(mask);
  // 测试桩探针：桩 DOM 没有真按钮可点，通过 window.__tev 直接取回调
  if (typeof window !== 'undefined') window.__tev = { buttons: buttons || null, onClose: onClose || null };
  if (buttons && buttons.length)
    mask.querySelectorAll('#tev-btns button').forEach(b => {
      b.onclick = () => {
        mask.remove();
        if (typeof window !== 'undefined') window.__tev = null;
        buttons[+b.dataset.i].cb();
      };
    });
  const cv = mask.querySelector('canvas');
  const c = cv && cv.getContext ? cv.getContext('2d') : null;
  if (c) {
    if (icon === 'strag' || icon === 'ambush') {
      const saveCtx = ctx;
      try {
        ctx = c;
        drawSoldier(32, 52, 1.5, icon === 'ambush' ? 'enemy' : 'sword');
        drawSoldier(58, 52, 1.5, icon === 'ambush' ? 'enemy' : 'shield');
      } finally { ctx = saveCtx; }
    } else drawShopItemIcon(cv, icon === 'cache' ? 'treasure' : 'torch');
  }
  if (!buttons || !buttons.length)   // 多按钮模式已在上面逐个绑定，别覆盖第一个按钮！
    mask.querySelector('button').onclick = () => {
      mask.remove();
      if (typeof window !== 'undefined') window.__tev = null;
      if (onClose) onClose();
    };
}

/* ---------------- 途中事件 ----------------
 * 首次踏入的房间小概率触发遭遇（设施房除外），每类至多 2 次、每局至多 5 次——
 * 让"跑图的日子"也有决策与惊喜，而不是移动→结束当天的空转 */
function travelEvent(r) {
  if (S.over || (S.eventCount || 0) >= 5) return;
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished) return;   // 教学课期间不插队
  if (r.base || r.shop || r.crack || r.portal || r.tunnel || r.collapsed) return;
  const pool = [];
  if ((S.evStrag || 0) < 2) pool.push('strag');
  if ((S.evAmbush || 0) < 2) pool.push('ambush');
  if ((S.evCache || 0) < 2) pool.push('cache');
  if ((S.evGuide || 0) < 2) pool.push('guide');
  if (!pool.length || Math.random() >= 0.14) return;
  const kind = pool[Math.floor(Math.random() * pool.length)];
  S.eventCount = (S.eventCount || 0) + 1;
  if (kind === 'strag') {
    S.evStrag = (S.evStrag || 0) + 1;
    const sw = 2 + Math.floor(Math.random() * 3), sh = 1 + Math.floor(Math.random() * 2);
    S.player.sword += sw; S.player.shield += sh;
    log(`途中遭遇：一伙溃散的残兵认出你的印玺，投奔麾下——剑客 +${sw}、盾兵 +${sh}。`, 'good');
    pushFx(r.x + 0.5, r.y + 0.5, 'energy', `+${sw + sh}`, 900);
    showTravelEvent('strag', '溃兵收编', `一伙溃散的残兵认出你的印玺，跪地请降。<br><b>剑客 +${sw}、盾兵 +${sh}</b>`);
  } else if (kind === 'ambush') {
    S.evAmbush = (S.evAmbush || 0) + 1;
    const size = 8 + Math.floor(Math.random() * 7);
    const type = UNIT_TYPES[Math.floor(Math.random() * UNIT_TYPES.length)];
    log('途中遭遇：伏兵四起！', 'bad');
    showTravelEvent('ambush', '伏兵四起！', `一支 <b>${size} 人</b>的伏兵从暗处杀出——无处可避，迎战！<br>（${TYPE_CN[type]}兵种，注意克制环）`,
      () => { battle(size, '伏兵', type, true); render(); });
  } else if (kind === 'cache') {
    S.evCache = (S.evCache || 0) + 1;
    let body;
    if (Math.random() < 0.5) {
      const w = 10 + Math.floor(Math.random() * 5);
      S.wood += w;
      body = `发现一处隐秘物资堆——<b>木材 +${w}</b>`;
      log(`途中遭遇：发现一处隐秘物资堆——木材 +${w}。`, 'good');
    } else {
      S.bombs++;
      body = '捡到一枚前人遗落的<b>炸弹</b>！';
      log('途中遭遇：捡到一枚前人遗落的炸弹！', 'good');
    }
    pushFx(r.x + 0.5, r.y + 0.5, 'coin', '', 700);
    showTravelEvent('cache', '隐秘物资', body);
  } else {
    S.evGuide = (S.evGuide || 0) + 1;
    const d = bfsDist(r.x, r.y);
    let n = 0;
    for (const q of S.rooms)
      if (d[idx(q.x, q.y)] <= 2 && !S.explored.has(idx(q.x, q.y))) { S.explored.add(idx(q.x, q.y)); n++; }
    log(`途中遭遇：一位避战的老者为你指点周遭地形——${n} 个房间的迷雾散去。`, 'good');
    showTravelEvent('guide', '老者指路', `一位避战的老者展开羊皮卷，为你指点周遭地形。<br><b>${n} 个房间</b>的迷雾散去`);
  }
}

/* ---------------- 远程打击（龙骑士狙击 + 投弹手轰炸，2 格，1 AP，无还击） ---------------- */
function rangedStrike(x, y) {
  const p = S.player;
  const hits = [];
  if (p.dragoon > 0) {
    const e = enemiesAt(x, y).reduce((a, b) => (a.size >= b.size ? a : b));
    const d = Math.min(e.size, p.dragoon * 2);
    e.size -= d; S.deadTotal += d;
    hits.push(`龙骑士狙击 -${d}`);
    pushAnim({ kind: 'bolt', fx: p.x + 0.5, fy: p.y + 0.5, tx: x + 0.5, ty: y + 0.5, dur: 320 });
  }
  if (p.bomber > 0) {
    let total = 0;
    for (const e of enemiesAt(x, y)) {
      const d = Math.min(e.size, p.bomber);
      e.size -= d; S.deadTotal += d; total += d;
    }
    hits.push(`投弹手轰炸 -${total}`);
    for (let i = 0; i < Math.min(3, p.bomber); i++)
      pushAnim({ kind: 'bomb', fx: p.x + 0.5, fy: p.y + 0.5, tx: x + 0.5, ty: y + 0.5, dur: 520, delay: i * 130 });
  }
  S.enemies = S.enemies.filter(e => e.size > 0);
  log(`远程打击 (${x},${y})：${hits.join('，')}（远程攻击，敌军无法还击）。`, 'good');
  startAnims();
}

/* ---------------- 宝藏 ---------------- */
/* 分层宝藏池（全 16 个：白 8 / 蓝 5 / 紫 3）
 * 中层（5）：急急如律令·白 / 木料包·白 / 安全房延时·白 / 天道微光·蓝 / 回溯·紫
 * 上层（6）：摆渡人亲和·白 / 急急如律令·白 / 裂缝吸引·蓝 / 天照之眼·蓝 / 不沉之誓·紫
 * 下层（5）：怨气缓和·白 / 木料包·白 / 兵不血刃符·蓝 / 天照之眼·蓝 / 霜·冻·紫 */
const TREASURE_POOL = [
  { key: 'ap',    name: '急急如律令', quality: 'white',  desc: '立即获得 3 行动点' },
  { key: 'wood',  name: '木料包',     quality: 'white',  desc: '木材 +15' },
  { key: 'safe',  name: '安全房延时', quality: 'white',  desc: '安全房生命消耗减半（本场永久）' },
  { key: 'avoid', name: '天道微光',   quality: 'blue',   desc: '1 天内敌军追击路径绕开你' },
  { key: 'backtrack', name: '回溯',   quality: 'purple', desc: '兵败时自动发动：带满编残军坠入地底深渊，免终局一次（被动，无需使用）' },
];
/* 宝藏图标（卡片用） */
const TREASURE_ICO = {
  ap: '⚡', wood: '🪵', freeze: '❄️', avoid: '🌟', safe: '🏠',
  backtrack: '⏳', ferry: '⛵', horn: '📯', 'portal-lure': '🧲', reveal: '👁️',
  oath: '🛡️', 'rage-down': '🕊️', 'win-free': '🏳️',
};
function gainTreasure(pool) {
  const t = pool[Math.floor(Math.random() * pool.length)];
  S.treasures.push(t);
  log(`挖到宝藏【${t.name}】（${t.quality === 'purple' ? '紫' : t.quality === 'blue' ? '蓝' : '白'}）：${t.desc}`, 'good');
}
function useTreasure(i) {
  if (S.over) return;
  const t = S.treasures[i];
  switch (t.key) {
    case 'backtrack':
      log('【回溯】为被动宝物：兵败时自动发动，无需使用。', 'day');
      render();
      return; // 不消耗
    case 'ap': S.ap += 3; log('使用【急急如律令】，行动点 +3。', 'good'); break;
    case 'wood': { const wg = resBonus(15); S.wood += wg; log(`使用【木料包】，木材 +${wg}。`, 'good'); break; }
    case 'horn':
      S.player.sword += 4; S.player.shield += 2;
      log('吹响【援军号角】：4 剑客 + 2 盾兵来投！', 'good');
      break;
    case 'freeze': S.freezeTurns += 2; log('使用【霜·冻】，敌军将停顿 2 天。', 'good'); break;
    case 'avoid': S.avoidTurns += 1; log('使用【天道微光】，明日敌军绕开你。', 'good'); break;
    case 'safe': S.passive.safeDelay = true; log('使用【安全房延时】，此后安全房消耗减半。', 'good'); break;
    case 'ferry': if (S.upper) { S.upper.ferryBoost = true; log('使用【摆渡人亲和】，此后引渡距离 +50%。', 'good'); } break;
    case 'portal-lure':
      if (S.upper) { S.upper.lureTurns = 2; log('使用【裂缝吸引】，2 天内追兵被引向裂缝浮岛。', 'good'); }
      else { log('【裂缝吸引】只能在上层使用。', 'bad'); render(); return; }
      break;
    case 'reveal':
      if (S.upper) { S.upper.revealed = true; log('使用【天照之眼】，金色特异岛与裂缝岛永久标记。', 'good'); }
      else if (S.lower) { S.lower.explorePts += 2; log('使用【天照之眼】，深渊结构尽收眼底：探索值 +2。', 'good'); }
      break;
    case 'oath':
      if (S.upper) { S.upper.oath = true; log('立下【不沉之誓】：摆渡人永不被敌军杀害，每日首次引渡免费。', 'good'); }
      else { log('【不沉之誓】只能在上层立誓。', 'bad'); render(); return; }
      break;
    case 'rage-down':
      if (S.lower) { S.lower.rage = Math.max(0, S.lower.rage - 25); log('使用【怨气缓和】，怨气 -25。', 'good'); }
      break;
    case 'win-free':
      if (S.lower && S.lower.platforms[S.lower.plat].tribe > 0) {
        S.lower.platforms[S.lower.plat].tribe = 0;
        S.lower.conquered += 10;
        log('使用【兵不血刃符】，当前平台部落直接归顺（+10 部落兵）。', 'good');
      } else log('【兵不血刃符】只能在下层对部落使用。', 'bad');
      break;
  }
  S.treasures.splice(i, 1);
  render();
}

/* ---------------- 层间交接 ---------------- */
function transferArmy(pct) {
  // 玄璜·通衢 Lv1：层间穿梭带兵比例 +10 个百分点
  if (isCmdr('xuan') && S.skills.b >= 1) pct = Math.min(1, pct + 0.1);
  // 裂缝：只能带走 pct 比例的兵力，其余失散
  let lost = 0;
  for (const t of UNIT_TYPES) {
    const keep = Math.floor(S.player[t] * pct);
    lost += S.player[t] - keep;
    S.player[t] = keep;
  }
  S.deadTotal += lost;
  if (lost) log(`裂缝湍流撕扯了队伍，${lost} 名士兵失散（仅 ${Math.round(pct * 100)}% 通过）。`, 'bad');
}

function gotoUpper(via, level) {
  ucamReset();   // 换层回中
  if (typeof genUpper !== 'function') { log('上层模块未加载。', 'bad'); return; }
  if (!S.upper) genUpper();
  const U = S.upper;
  if (via === 'crack') transferArmy((level + 1) * 0.2);   // 上行单程税：1/2/3 级携带 40%/60%/80%
  U.entries++;
  refreshSkyEnemies();
  // 落点：裂缝落上层裂缝岛，传送阵落上层传送阵岛；必须是无敌军的岛（防止一落地就被围歼）
  const spots = U.islands.filter(i => i.crack > 0);
  let safe = spots.filter(i => skyEnemiesAt(i.id).length === 0);
  if (!safe.length) safe = U.islands.filter(i => skyEnemiesAt(i.id).length === 0);
  const pool = safe.length ? safe : spots;
  const dest = pool[Math.floor(Math.random() * pool.length)] || U.islands[0];
  U.playerIsl = dest.id;
  S.layer = 'upper';
  S.selected = null;
  pushAnim({ kind: 'warp', mode: 'crack', dest: 'upper', dur: 1700 });
  startAnims();
  log('你穿越裂缝，升上了「天空之城」。', 'day');
  if (typeof tutorialEvent === 'function') tutorialEvent('upper');
  if (typeof skyResolveBattles === 'function') skyResolveBattles(); // 落点有敌军立即接战
  buildActionPanel();
}

function gotoMid(via, level) {
  ucamReset();   // 换层回中
  // 回中层不收税：凯旋而归，全兵力带回（失散只发生在上行）
  S.midEntries++;
  refreshMidEnemies();
  const spots = S.rooms.filter(r => r.crack > 0 && !r.collapsed);
  let safe = spots.filter(r => enemiesAt(r.x, r.y).length === 0);
  if (!safe.length) safe = S.rooms.filter(r => !r.collapsed && enemiesAt(r.x, r.y).length === 0);
  const pool = safe.length ? safe : spots;
  const dest = pool[Math.floor(Math.random() * pool.length)] || room(S.spawn.x, S.spawn.y);
  S.player.x = dest.x; S.player.y = dest.y;
  S.layer = 'mid';
  S.selected = dest;
  pushAnim({ kind: 'warp', mode: 'crack', dest: 'mid', dur: 1700 });
  startAnims();
  log('你穿越裂缝，降回了「大地之殇」——凯旋不收税，全兵力带回。', 'day');
  resolveRoomBattles();
  buildActionPanel();
}

function refreshMidEnemies() {
  // 重回本层：敌军刷新为 1.2^n 倍，不超过初始上限（文档）
  const factor = Math.min(Math.pow(CONFIG.ENEMY_REFRESH, S.midEntries), CONFIG.ENEMY_REFRESH_CAP);
  for (const e of S.enemies) e.size = Math.max(e.size, Math.round(e.base * factor));
  // 被歼灭的非守卫敌军重新出生
  const guards = S.enemies.filter(e => e.guard);
  const hunters = S.enemies.filter(e => !e.guard);
  const want = 5;
  if (hunters.length < want) {
    const init = CONFIG.INIT_SWORD + CONFIG.INIT_SHIELD;
    const d = bfsDist(S.player.x, S.player.y);
    const pool = S.rooms.filter(r => !r.collapsed && !r.base && d[idx(r.x, r.y)] >= 4 && d[idx(r.x, r.y)] !== Infinity);
    for (let i = hunters.length; i < want && pool.length; i++) {
      const r = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      const size = Math.round(init * (i === 0 ? CONFIG.ENEMY_NEAR : CONFIG.ENEMY_FAR) * factor);
      S.enemies.push({ id: 10 + S.midEntries * 10 + i, x: r.x, y: r.y, size, base: size, guard: false,
                       type: UNIT_TYPES[Math.floor(Math.random() * UNIT_TYPES.length)] });
    }
  }
  log(`敌军完成了重新集结（强度 ×${factor.toFixed(2)}）。`, 'bad');
}

function enterAbyss() {
  ucamReset();   // 换层回中
  if (S.tunnelsUsed >= 3) { log('暗黑甬道已经彻底关闭（最多进入 3 次）。', 'bad'); return; }
  if (typeof genLower !== 'function') { log('下层模块未加载。', 'bad'); return; }
  S.returnRoom = { x: S.player.x, y: S.player.y };
  S.tunnelsUsed++;
  genLower();
  S.layer = 'lower';
  S.selected = null;
  pushAnim({ kind: 'warp', mode: 'tunnel', dest: 'lower', dur: 1700 });
  startAnims();
  log(`你踏入暗黑甬道，坠入「地底深渊」。地面时间将流逝 ${S.lower.outsideDays} 天！`, 'day');
  if (typeof tutorialEvent === 'function') tutorialEvent('lower');
  buildActionPanel();
}

/* ---------------- 敌军 AI（中层） ---------------- */
function spawnEnemies() {
  const init = CONFIG.INIT_SWORD + CONFIG.INIT_SHIELD;
  const d = bfsDist(S.spawn.x, S.spawn.y);
  const dOf = (r) => d[idx(r.x, r.y)];
  const at = (dist) => S.rooms.filter(r => dOf(r) === dist && !r.base);
  const rndType = () => UNIT_TYPES[Math.floor(Math.random() * UNIT_TYPES.length)];
  const notSpawn = (r) => !(r.x === S.spawn.x && r.y === S.spawn.y);
  // 近敌：距出生点 4~5 步（取不到放宽到 3~6；初期给玩家留出发育时间）
  let nearPool = at(4).concat(at(5));
  if (!nearPool.length) nearPool = at(3).concat(at(6));
  if (!nearPool.length)
    nearPool = S.rooms.filter(r => !r.base && notSpawn(r) && dOf(r) >= 3 && dOf(r) !== Infinity);
  if (!nearPool.length)
    nearPool = S.rooms.filter(r => !r.base && notSpawn(r) && dOf(r) >= 1 && dOf(r) !== Infinity);
  const near = nearPool[Math.floor(Math.random() * nearPool.length)];
  const ns = Math.round(init * CONFIG.ENEMY_NEAR);
  S.enemies.push({ id: 1, x: near.x, y: near.y, size: ns, base: ns, guard: false, type: rndType() });
  // 远敌：距出生点 ≥6 步（不足则逐级放宽，但永不低于 3 步），不压出生点与大本营
  // 注意：--farMin 曾写在 filter 回调里，每个房间都递减一次，阈值当场崩坏导致全图乱刷（含出生格）
  let farMin = 6;
  let farPool = [];
  while (farPool.length < 4 && farMin >= 3) {
    farPool = S.rooms.filter(r => !r.base && notSpawn(r) && !(r.x === near.x && r.y === near.y)
      && dOf(r) >= farMin && dOf(r) !== Infinity);
    farMin--;
  }
  for (let i = 0; i < 4; i++) {
    const c = farPool.splice(Math.floor(Math.random() * farPool.length), 1)[0] || near;
    const fs = Math.round(init * CONFIG.ENEMY_FAR);
    S.enemies.push({ id: i + 2, x: c.x, y: c.y, size: fs, base: fs, guard: false, type: rndType() });
  }
  S.garrison = Math.round(init * CONFIG.GARRISON);
  S.garrisonType = 'shield'; // 大本营驻军为长枪守军
}

/* 敌军向目标移动一天（营寨拦截、守卫不动）；被墙堵死的最强一支破墙（每日至多一支） */
function enemyStep(e, tx, ty, d) {
  const here = d[idx(e.x, e.y)];
  if (here === Infinity || here === 0) return false;
  let best = null;
  for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
    const nx = e.x + dx, ny = e.y + dy;
    if (!inMap(nx, ny) || room(nx, ny).collapsed) continue;
    if (!room(e.x, e.y).edges[dir]) continue;
    if (d[idx(nx, ny)] < here && (best === null || d[idx(nx, ny)] < d[idx(best[0], best[1])])) best = [nx, ny];
  }
  if (!best) return false;
  if (room(best[0], best[1]).camp) {
    room(best[0], best[1]).camp = false;
    log(`敌军 #${e.id} 花了一天攻破你在 (${best[0]},${best[1]}) 的营寨。`, 'bad');
    return 2;   // 2 = 被工事阻停（不可急行军）
  }
  if (room(best[0], best[1]).caltrop) {   // 拒马桩：一次性路障，挡下一支追兵一天
    room(best[0], best[1]).caltrop = false;
    log(`敌军 #${e.id} 被 (${best[0]},${best[1]}) 的拒马桩挡下——拆除耗去一整天。`, 'bad');
    return 2;
  }
  e.x = best[0]; e.y = best[1];
  // 敌军进入隔断帘幕的房间：红光闪烁
  if (room(e.x, e.y).partition) pushFx(e.x + 0.5, e.y + 0.5, 'part-red', '', 450);
  return 1;   // 1 = 实际移动（可急行军）；2 = 被工事阻停；false = 未动
}
/* 破门：被墙壁堵死的最强一支，花整天破开一堵能缩短路径的墙（每日至多一支） */
function enemyBreakWall(blocked, d) {
  if (!blocked.length) return;
  const e = blocked.reduce((a, b) => (a.size >= b.size ? a : b));
  for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
    const nx = e.x + dx, ny = e.y + dy;
    if (!inMap(nx, ny) || room(nx, ny).collapsed) continue;
    if (room(e.x, e.y).edges[dir]) continue;
    if (d[idx(nx, ny)] === Infinity) continue;
    setEdge(e.x, e.y, nx, ny, true);
    S.brokenEdges.add(edgeKey(e.x, e.y, nx, ny));
    damageRoom(room(e.x, e.y), CONFIG.BREAK_LIFE, '（敌军破墙）');
    log(`追兵 #${e.id} 破墙而出！房间 (${e.x},${e.y}) 生命 -${CONFIG.BREAK_LIFE}。`, 'bad');
    break;
  }
}

function moveEnemiesToward(tx, ty, alarm) {
  const d = bfsDistEnemy(tx, ty);
  const blocked = [];
  for (const e of S.enemies) {
    if (e.guard) continue;
    if (e.x === tx && e.y === ty) continue;
    if (d[idx(e.x, e.y)] === Infinity) { blocked.push(e); continue; }
    // 急行军：距离 >6 的追兵每日走两步——种田拖延不再等于甩脱追兵
    if (enemyStep(e, tx, ty, d) === 1 && d[idx(e.x, e.y)] > 6) enemyStep(e, tx, ty, d);
  }
  enemyBreakWall(blocked, d);
}

/* 营寨双功能：诱饵（半径 5 内追兵改扑营寨；传送阵 3 格内的营寨半径 ×1.5→7）
 * + 路障（追兵进营寨房需先花一天破营）。警报（回防/撤离）优先于诱饵。 */
function moveEnemiesSmart(tx, ty) {
  const camps = S.rooms.filter(r => r.camp && !r.collapsed);
  if (!camps.length) { moveEnemiesToward(tx, ty); return; }
  const campInfo = camps.map(c => ({
    c, d: bfsDistEnemy(c.x, c.y),
    r: S.rooms.some(q => q.crack > 0 && Math.abs(q.x - c.x) + Math.abs(q.y - c.y) <= 3) ? 7 : 5,
  }));
  const mainD = bfsDistEnemy(tx, ty);
  const blocked = [];
  for (const e of S.enemies) {
    if (e.guard) continue;
    if (e.x === tx && e.y === ty) continue;
    const onCamp = campInfo.find(ci => ci.c.x === e.x && ci.c.y === e.y);
    if (onCamp) {
      onCamp.c.camp = false;
      log(`敌军 #${e.id} 花了一天攻破你在 (${e.x},${e.y}) 的营寨。`, 'bad');
      continue;
    }
    let tgt = null;
    for (const ci of campInfo) {
      const dist = ci.d[idx(e.x, e.y)];
      if (dist !== Infinity && dist <= ci.r && (!tgt || dist < tgt.dist)) tgt = { c: ci.c, d: ci.d, dist };
    }
    if (tgt) { enemyStep(e, tgt.c.x, tgt.c.y, tgt.d); continue; }
    if (mainD[idx(e.x, e.y)] === Infinity) { blocked.push(e); continue; }
    // 急行军：未被营寨引开且距离 >6 的追兵每日再走一步
    if (enemyStep(e, tx, ty, mainD) === 1 && mainD[idx(e.x, e.y)] > 6) enemyStep(e, tx, ty, mainD);
  }
  enemyBreakWall(blocked, mainD);
}

function enemyPhase() {
  const p = S.player;
  const pr = room(p.x, p.y);

  if (S.freezeTurns > 0) {
    S.freezeTurns--;
    log(`【霜·冻】生效，敌军全员停顿（剩 ${S.freezeTurns} 天）。`);
    return;
  }
  if (masterRoom(pr).life > CONFIG.SAFE_LIFE && S.layer === 'mid') {
    log('你身处安全房，敌军徘徊不前。');
    return;
  }
  if (S.avoidTurns > 0) {
    S.avoidTurns--;
    log('【天道微光】生效，敌军的追击绕开了你。');
    return;
  }

  // 撤离警报：玩家进入撤退点 3 格范围，全军改向撤退点封堵
  let tx = p.x, ty = p.y, alarm = false;
  if (S.retreat) {
    const rd = Math.abs(p.x - S.retreat.x) + Math.abs(p.y - S.retreat.y);
    if (rd <= 3) {
      alarm = true; tx = S.retreat.x; ty = S.retreat.y;
      if (!S.retreatAlarm) {
        S.retreatAlarm = true;
        log('【撤离警报】追兵察觉了你的撤退意图，全体向撤退点封堵！', 'bad');
      }
    } else if (S.retreatAlarm) {
      S.retreatAlarm = false;
      log('你离开了撤退点范围，撤离警报解除。');
    }
  }
  if (!alarm) {
    const dBase = bfsDist(S.basePos.x, S.basePos.y);
    if (dBase[idx(p.x, p.y)] <= CONFIG.BASE_ALARM) {
      alarm = true; tx = S.basePos.x; ty = S.basePos.y;
      log('你逼近了大本营，所有敌军开始回防！', 'bad');
    }
  }
  // 警报优先于营寨诱饵；平时营寨可引开追兵
  if (alarm) moveEnemiesToward(tx, ty, alarm);
  else moveEnemiesSmart(tx, ty);

  // 天罗地网（第 32 天起）：最近的两支追兵每日再行动一次
  if (S.day >= 32) {
    const nearest = S.enemies.filter(e => !e.guard)
      .sort((a, b) => (Math.abs(a.x - p.x) + Math.abs(a.y - p.y)) - (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)));
    if (nearest.length) {
      const d = bfsDistEnemy(tx, ty);
      for (const e of nearest.slice(0, 2)) enemyStep(e, tx, ty, d);
    }
  }

  if (S.layer !== 'mid') return; // 玩家不在中层，不发生遭遇战
  // 大房间是一个整体：敌军进入组内任何一格即追上你（与 resolveRoomBattles 口径一致）
  const grpP = playerGroup();
  const caught = S.enemies.filter(e => grpP.some(c => c.x === e.x && c.y === e.y));
  for (const e of caught) {
    if (S.over) return;
    // 金蝉 Lv2：每日 1 次被追上时自动脱战——闪到相邻无敌军的开敞房间
    if (isCmdr('bai') && S.skills.b >= 2 && !S.escapeUsed) {
      const opts = [];
      for (const [, [dx, dy]] of Object.entries(DIRS)) {
        const nx = p.x + dx, ny = p.y + dy;
        if (inMap(nx, ny) && !room(nx, ny).collapsed && edgeOpen(p.x, p.y, nx, ny)
          && !enemiesAt(nx, ny).length) opts.push([nx, ny]);
      }
      if (opts.length) {
        S.escapeUsed = true;
        const [nx, ny] = opts[Math.floor(Math.random() * opts.length)];
        p.x = nx; p.y = ny; S.selected = room(nx, ny);
        log(`【金蝉·脱战】敌军 #${e.id} 扑了个空——你已闪至 (${nx},${ny})！`, 'day');
        return;   // 今日脱战已用，其余追兵失去目标
      }
    }
    log(`敌军 #${e.id}（${TYPE_CN[e.type]}）追上了你！`, 'bad');
    if (typeof tutorialEvent === 'function') tutorialEvent('caught');
    if (battle(e.size, `追兵 #${e.id}（${TYPE_CN[e.type]}）`, e.type, true)) S.enemies = S.enemies.filter(x => x !== e);
    else return;
  }
  bomberSplash(enemiesAt(p.x, p.y));
  S.enemies = S.enemies.filter(e => e.size > 0);
}

/* ---------------- 回合 / 天数 ---------------- */
function endDay() {
  if (S.over) return;
  if (typeof scenGateAction === 'function' && !scenGateAction('endday')) return;   // 教学引导闸门

  // 上/下层走各自的日结
  if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].endDay) {
    UI[S.layer].endDay();
    render();
    return;
  }

  const p = S.player;
  const r = room(p.x, p.y);

  // 超编驻扎：第一次点「结束这一天」仅警示（按钮变红待命），再点才确认
  const ocNow = armyTotal() - roomCap(r);
  if (ocNow > 0 && !S.enddayArm) {
    S.enddayArm = true;
    const sp = groupStandPoint(masterRoom(r));
    pushFx(sp.x, sp.y, 'no-ap', `超编 ${ocNow} 人！`, 900);
    log(`超编 ${ocNow} 人驻扎——明日房间将压损生命 ${Math.ceil(ocNow / 3)}${roomTier(masterRoom(r).life) === 3 ? '，并有士兵连夜逃散' : ''}。再点一次「结束这一天」确认驻扎。`, 'bad');
    render();
    return;
  }
  S.enddayArm = false;

  if (masterRoom(r).life > CONFIG.SAFE_LIFE) {
    // 安全房：单一成本（每日消耗房间生命），敌军徘徊不前
    // 连续驻扎日耗递增（+2/天）：舒适区待久了会坐吃山空；安全房延时减半
    S.safeStreak = (S.safeStreak || 0) + 1;
    const base = (S.passive.safeDelay ? CONFIG.SAFE_LIFE_COST / 2 : CONFIG.SAFE_LIFE_COST);
    const cost = Math.round(base + 2 * (S.safeStreak - 1) * (S.passive.safeDelay ? 0.5 : 1));
    damageRoom(r, cost, '（安全房消耗）');
    log(`安全房庇护：房间生命 -${cost}（连续驻扎第 ${S.safeStreak} 天，日耗递增）${S.passive.safeDelay ? '（延时生效）' : ''}。`);
  } else S.safeStreak = 0;

  // 天恩·信标：回中层后逐日衰减
  if (S.beaconDays > 0) {
    S.beaconDays--;
    if (!S.beaconDays) log('信标的狼烟熄灭了——追兵重新隐入迷雾。', 'day');
  }

  // 超载驻扎：超编驻军每日压损房间（兵力反向消耗地图）
  const overCap = armyTotal() - roomCap(r);
  if (overCap > 0 && !r.collapsed) {
    const dmg = Math.ceil(overCap / 3);
    damageRoom(r, dmg, '（超载驻扎）');
    log(`驻军超编 ${overCap} 人，房间不堪重压，生命 -${dmg}。`, 'bad');
    // 超编逃散（全档位）：住不下的人风餐露宿、逐日溃散——每日逃散超编的 1/4，
    // 危房档加倍到 1/2（计入战死）。惩罚直接打在兵上，但留一天转移/遣散的窗口。
    const tier = roomTier(masterRoom(r).life);
    const desert = Math.ceil(overCap * (tier === 3 ? 0.5 : 0.25));
    let n = desert;
    while (n-- > 0 && armyTotal() > 0) {
      const t = UNIT_TYPES.reduce((a, b) => (S.player[a] >= S.player[b] ? a : b));
      S.player[t]--; S.deadTotal++;
    }
    log(`${tier === 3 ? '危房不堪重负' : '住不下的士兵风餐露宿'}，${desert} 名士兵连夜逃散（计入战死）。`, 'bad');
  }

  const enemyPosBefore = {};
  for (const e of S.enemies) enemyPosBefore[e.id] = [e.x, e.y];
  if (typeof tutorialEvent === 'function') tutorialEvent('endday');
  enemyPhase();
  for (const e of S.enemies) {
    const b = enemyPosBefore[e.id];
    if (b && (b[0] !== e.x || b[1] !== e.y))
      pushAnim({ kind: 'walk-enemy', id: e.id, fx: b[0], fy: b[1], x: e.x, y: e.y, dur: 500 });
  }
  startAnims();
  if (S.over) { render(); return; }

  // 蹂躏：追兵驻扎的房间每日磨损（敌占区逐渐破败）
  for (const e of S.enemies) {
    if (e.guard) continue;
    const er = room(e.x, e.y);
    if (!er.base && !er.collapsed) damageRoom(er, 2, '（敌军蹂躏）');
  }

  // 追杀曲线：第 7/14/21/28 天增援（上限 8 支）；第 14 天起最弱追兵每日整补
  const hunters = S.enemies.filter(e => !e.guard);
  if ([7, 14, 21, 28].includes(S.day) && hunters.length < 8) {
    const init = CONFIG.INIT_SWORD + CONFIG.INIT_SHIELD;
    const size = Math.round(init * (1 + 0.1 * S.day / 5));
    const dp = bfsDist(p.x, p.y);
    const pool = S.rooms.filter(rm => !rm.collapsed && !rm.base
      && dp[idx(rm.x, rm.y)] >= 4 && dp[idx(rm.x, rm.y)] !== Infinity);
    if (pool.length) {
      const spot = pool[Math.floor(Math.random() * pool.length)];
      S.enemies.push({ id: 50 + S.day, x: spot.x, y: spot.y, size, base: size, guard: false,
                       type: UNIT_TYPES[Math.floor(Math.random() * UNIT_TYPES.length)] });
      log(`【追兵增援】异国援军抵达：一支 ${size} 人的追兵入局（现 ${hunters.length + 1} 支）。`, 'bad');
    }
  }
  if (S.day >= 14 && hunters.length) {
    const w = hunters.reduce((a, b) => (a.size <= b.size ? a : b));
    const cap = w.base * 3;   // 整补封顶 3 倍（防无限滚雪球）
    if (w.size >= cap) { log('追兵整补已达极限，无法再扩张。'); }
    else {
      w.size = Math.min(Math.round(w.size * 1.2), cap);
      log(`追兵完成整补：最弱的一支恢复至 ${w.size} 人（上限 ${cap}）。`, 'bad');
    }
  }

  // 大本营增援：第 10 天起驻军逐日扩充——拖得越久攻城越难
  if (S.day >= 10 && S.garrison > 0) {
    S.garrison += CONFIG.GARRISON_REINF;
    if (S.day % 5 === 0) log(`斥候来报：大本营不断增兵（驻军 ${S.garrison}）——攻城宜早不宜迟。`, 'bad');
  }

  rebuildRooms();

  S.day++;
  dailyRefresh();

  // 安全房长驻税：免费驻扎 SAFE_FREE_DAYS 天，此后每日行动点税递增（从次日 AP 预扣）；
  // 税额 ≥ 次日 AP（行动点耗尽）→ 强制撤回“来时房间”
  if (!S.over && S.layer === 'mid' && masterRoom(room(p.x, p.y)).life > CONFIG.SAFE_LIFE) {
    const apTax = Math.max(0, (S.safeStreak || 0) - CONFIG.SAFE_FREE_DAYS);
    if (apTax > 0) {
      if (apTax < S.ap) {
        S.ap -= apTax;
        log(`安全房长驻：维持庇护消耗行动点 -${apTax}（连续驻扎第 ${S.safeStreak} 天，税额逐日递增）。`, 'bad');
      } else {
        const f = S.safeFrom && inMap(S.safeFrom.x, S.safeFrom.y) && !room(S.safeFrom.x, S.safeFrom.y).collapsed ? S.safeFrom : null;
        if (f) {
          p.x = f.x; p.y = f.y; S.selected = room(f.x, f.y);
          log(`行动点耗尽，无力维持长驻——军队撤回 (${f.x},${f.y})。安全房的庇护到头了。`, 'bad');
        } else {
          S.ap = 0;
          log(`行动点耗尽，无力维持长驻——但来时路已断，只能硬撑（本日行动点清零）。`, 'bad');
        }
        S.safeStreak = 0;
      }
    }
  }

  log(`—— 第 ${S.day} 天 ——`, 'day');

  if (S.day === CONFIG.RETREAT_WARN && !S.retreat)
    log('斥候来报：发现一条可供全军撤退的密道，数日后将可通行……', 'day');

  if (S.day >= CONFIG.RETREAT_DAY && !S.retreat) {
    // 撤退点：距大本营 ≥4 格、距出生点 ≥6 格的房间中随机
    const db = bfsDist(S.basePos.x, S.basePos.y);
    const ds = bfsDist(S.spawn.x, S.spawn.y);
    const pool = S.rooms.filter(rm => !rm.collapsed && !rm.base
      && db[idx(rm.x, rm.y)] >= 4 && db[idx(rm.x, rm.y)] !== Infinity
      && ds[idx(rm.x, rm.y)] >= 6 && ds[idx(rm.x, rm.y)] !== Infinity);
    const best = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    if (best) {
      S.retreat = { x: best.x, y: best.y };
      log(`撤退点已出现在 (${best.x},${best.y})！抵达后可选择「撤退」触发全身而退。注意：接近至 3 格内将惊动追兵！`, 'good');
    }
  }
  render();
}

/* ---------------- 胜负 ---------------- */
function victory(title, text) { endGame(title, text, true); }
function defeat(title, text) {
  // 持有【回溯】时：上/中层失败不终局——消耗回溯坠入下层，兵力重置为满编初始
  if (!S.over && (S.layer === 'mid' || S.layer === 'upper') && typeof genLower === 'function') {
    const i = S.treasures.findIndex(t => t.key === 'backtrack');
    if (i >= 0) {
      S.treasures.splice(i, 1);
      S.player.sword = CONFIG.INIT_SWORD; S.player.shield = CONFIG.INIT_SHIELD;
      S.player.dragoon = 0; S.player.bomber = 0;
      log(`【回溯】发动！${title}之际时空倒转——你带着满编残军坠入「地底深渊」。`, 'day');
      if (S.layer === 'upper') S.layer = 'mid';
      S.returnRoom = { x: S.player.x, y: S.player.y };
      genLower();
      S.layer = 'lower';
      S.selected = null;
      buildActionPanel();
      render();
      return;
    }
  }
  endGame(title, text, false);
}
function endGame(title, text, win) {
  if (S.over) return;
  S.over = true;
  $('#overlay-title').textContent = title;
  $('#overlay-title').style.color = win ? '#b3814d' : '#b04030';
  $('#overlay-text').textContent = text;
  $('#overlay').classList.remove('hidden');
}

/* =====================================================================
 * Canvas 2.5D 渲染核心（斜轴投影，三层共用）
 * ===================================================================== */
const PROJ_DX = 0.15, PROJ_DY = 0.6;
const WALL_H = 26;
const WALL_T = 0.14;
let cv = null, ctx = null;
let T = 100, OX = 0, OY = 0, VW = 1200, VH = 600;

/* ---------------- 动画框架（rAF 主循环） ----------------
 * anims 元素：
 *  {kind:'walk-player'|'walk-enemy', id?, fx, fy, x, y, start, dur} 单位移动
 *  {kind:'bolt', fx, fy, tx, ty, start, dur}   龙骑士箭矢（直线）
 *  {kind:'bomb', fx, fy, tx, ty, start, dur}   投弹手炸弹（弧线+爆炸）
 */
const anims = [];
let animRunning = false;
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
function pushAnim(a) {
  if (typeof requestAnimationFrame !== 'function') return;   // 无 rAF 环境（测试桩）跳过动画
  for (let i = anims.length - 1; i >= 0; i--)               // 同目标旧动画顶掉
    if (anims[i].kind === a.kind && anims[i].id === a.id) anims.splice(i, 1);
  a.start = nowMs() + (a.delay || 0);
  anims.push(a);
}
function startAnims() {
  if (animRunning || typeof requestAnimationFrame !== 'function') return;
  animRunning = true;
  requestAnimationFrame(animLoop);
}
function animLoop() {
  const now = nowMs();
  for (let i = anims.length - 1; i >= 0; i--) {
    const a = anims[i];
    // 进度关键点触发（如炸弹落地瞬间引爆）
    if (a.onAt && !a.didAt && now - a.start >= a.dur * (a.at || 0.85)) { a.didAt = true; a.onAt(); }
    if (now - a.start >= a.dur) { anims.splice(i, 1); if (a.onDone) a.onDone(); }
  }
  drawMap();
  drawAnims(now);
  if (anims.length) requestAnimationFrame(animLoop);
  else animRunning = false;
}
/* 正在升起中的墙（分房先走后墙）：静态墙体暂不绘制，由升墙动画代劳
 * （不做独立抑制集——绘制时直接查动画列表，动画被顶掉/结束即自动恢复） */
/* 单位移动动画的坐标偏移（世界单位） */
function walkOffset(a) {
  const t = Math.min(1, Math.max(0, (nowMs() - a.start) / a.dur));
  const e = t * (2 - t);   // easeOut
  return [(a.fx - a.x) * (1 - e), (a.fy - a.y) * (1 - e)];
}
/* 通用行动反馈动画：style 决定样式
 * train/heal/recruit/dig/coin/boom/purify/dissipate/energy/shield */
function pushFx(wx, wy, style, text, dur) {
  pushAnim({ kind: 'fx', wx, wy, style, text, dur: dur || 600 });
  startAnims();
}
/* 墙体动画专用：wall-build 木板升起 / wall-break 碎裂坍塌（房间边中点，附带边两端格坐标） */
function pushWallAnim(x1, y1, x2, y2, kind) {
  pushAnim({ kind, wx: (x1 + x2 + 1) / 2, wy: (y1 + y2 + 1) / 2, x1, y1, x2, y2, dur: 620 });
  startAnims();
}
function drawFx(a, t) {
  const [sx, sy] = proj(a.wx, a.wy);
  const k = t;
  if (a.style === 'train-atk') {
    // 攻击训练：交叉斩击 + 赤红剑光
    ctx.strokeStyle = `rgba(210,80,50,${1 - k})`; ctx.lineWidth = 3;
    const d = 5 + k * 16;
    ctx.beginPath(); ctx.moveTo(sx - d, sy - 10 - k * 8); ctx.lineTo(sx + d * 0.6, sy - 22 - k * 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + d, sy - 10 - k * 8); ctx.lineTo(sx - d * 0.6, sy - 22 - k * 8); ctx.stroke();
    ctx.fillStyle = `rgba(255,180,120,${0.8 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 16, 2.5, 0, Math.PI * 2); ctx.fill();
  } else if (a.style === 'train-def') {
    // 防御训练：蓝盾弧光 + 内缩护环
    ctx.strokeStyle = `rgba(90,140,200,${1 - k})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 10, 16 - k * 8, Math.PI * 0.7, Math.PI * 2.3); ctx.stroke();
    ctx.strokeStyle = `rgba(160,200,240,${0.7 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 10, 8, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
    ctx.fillStyle = `rgba(160,200,240,${0.35 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 10, 5 + k * 4, 0, Math.PI * 2); ctx.fill();
  } else if (a.style === 'train') {
    ctx.strokeStyle = `rgba(63,111,181,${1 - k})`; ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const y = sy - 6 - k * 20 - i * 8;
      ctx.beginPath(); ctx.moveTo(sx - 6, y + 5); ctx.lineTo(sx, y - 2); ctx.lineTo(sx + 6, y + 5); ctx.stroke();
    }
  } else if (a.style === 'heal' || a.style === 'recruit' || a.style === 'coin') {
    const col = a.style === 'heal' ? '94,168,95' : a.style === 'recruit' ? '63,111,181' : '217,169,65';
    ctx.fillStyle = `rgba(${col},${0.9 * (1 - k)})`;
    ctx.font = `bold ${13 + Math.round(k * 3)}px sans-serif`; ctx.textAlign = 'center';
    ctx.fillText(a.text || '+', sx, sy - 12 - k * 22);
    if (a.style !== 'recruit') {
      ctx.strokeStyle = `rgba(${col},${0.5 * (1 - k)})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy - 8, 6 + k * 14, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (a.style === 'dig') {
    for (let i = 0; i < 6; i++) {
      const ang = i * 1.047 + 0.4;
      ctx.fillStyle = `rgba(232,200,110,${0.9 * (1 - k)})`;
      ctx.beginPath(); ctx.arc(sx + Math.cos(ang) * (6 + k * 18), sy - 6 - k * 20 - i, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  } else if (a.style === 'boom') {
    ctx.fillStyle = `rgba(232,130,50,${0.55 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 6, 8 + k * T * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(192,57,43,${0.8 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 6, 5 + k * T * 0.38, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'purify') {
    ctx.strokeStyle = `rgba(120,200,220,${0.8 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 8, 5 + k * T * 0.45, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'dissipate') {
    ctx.fillStyle = `rgba(150,140,170,${0.6 * (1 - k)})`;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.arc(sx - 9 + i * 6, sy - 8 - k * 24 - i * 3, 2.5 - k, 0, Math.PI * 2); ctx.fill();
    }
  } else if (a.style === 'rebel') {
    // 叛军降生：黑红魂焰拔地而起 + 「叛」字浮现（下层）
    const rise = 1 - Math.pow(1 - k, 2);   // 先快后慢
    for (let i = 0; i < 5; i++) {
      const ang = i * 1.256 + 0.5;
      const fl = Math.sin(Math.min(1, k * 1.6) * Math.PI);   // 焰舌起伏
      ctx.fillStyle = `rgba(${180 + i * 10},${40 + i * 6},35,${0.65 * (1 - k)})`;
      ctx.beginPath();
      ctx.ellipse(sx + Math.cos(ang) * (4 + rise * 10), sy - 6 - rise * (14 + i * 4) * (0.7 + 0.3 * fl),
        3.2 * (1 - k * 0.6), 6 * (1 - k * 0.6), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 内圈黑魂核
    ctx.fillStyle = `rgba(30,10,14,${0.7 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 8 - rise * 10, 5.5 * (1 - k * 0.5), 0, Math.PI * 2); ctx.fill();
    // 「叛」字浮现后定格上升
    if (a.text) {
      ctx.font = `bold ${13 + Math.round(rise * 4)}px sans-serif`; ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(255,110,90,${Math.min(1, k * 3) * (1 - k * 0.7)})`;
      ctx.shadowColor = 'rgba(200,40,30,.9)'; ctx.shadowBlur = 8;
      ctx.fillText(a.text, sx, sy - 18 - rise * 30);
      ctx.shadowBlur = 0;
    }
    // 地面血色冲击环
    ctx.strokeStyle = `rgba(200,50,40,${0.7 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(sx, sy, 4 + rise * T * 0.45, 2 + rise * T * 0.18, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'energy') {
    ctx.strokeStyle = `rgba(150,106,224,${0.85 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 8, 4 + k * T * 0.4, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx, sy - 8, 3 + k * T * 0.25, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'part-green' || a.style === 'part-red') {
    // 通行光效：我军过廊桥绿闪 / 敌军入房红闪（闪光落在桥面上）
    const col = a.style === 'part-green' ? '94,200,110' : '220,70,50';
    const by = sy - WALL_H - T * 0.42;
    ctx.fillStyle = `rgba(${col},${0.4 * (1 - k)})`;
    ctx.beginPath(); ctx.ellipse(sx, by, 10 + k * T * 0.35, 6 + k * T * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(${col},${0.8 * (1 - k)})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(sx, by, 6 + k * T * 0.3, 4 + k * T * 0.16, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'no-ap') {
    // 行动点不足：红字在军团头顶急颤两下 → 上浮消散 + 地面警示环
    const shake = k < 0.35 ? Math.sin(k * 55) * 3.5 * (1 - k / 0.35) : 0;
    const yy = sy - 22 - Math.max(0, k - 0.25) * 34;
    // 地面红色警示环（先闪现后消散）
    ctx.strokeStyle = `rgba(214,58,42,${0.65 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(sx, sy, 9 + k * 20, 4.5 + k * 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.font = `bold ${14 - Math.round(k * 2)}px sans-serif`; ctx.textAlign = 'center';
    ctx.lineWidth = 3.5; ctx.strokeStyle = `rgba(252,244,224,${0.95 * (1 - k)})`;
    ctx.strokeText(a.text || '行动点不足！', sx + shake, yy);
    ctx.fillStyle = `rgba(214,58,42,${0.95 * (1 - k * 0.75)})`;
    ctx.fillText(a.text || '行动点不足！', sx + shake, yy);
  } else if (a.style === 'shield') {
    ctx.strokeStyle = `rgba(90,140,200,${0.9 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 8, 7 + k * 8, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
  }
}
function drawWallAnim(a, t) {
  const [sx, sy] = proj(a.wx, a.wy);
  if (a.kind === 'wall-build') {
    // 木板沿接缝分段升起（带回弹）+ 崩木屑 + 落板尘雾 + 合拢金闪
    let P1, P2;
    if (a.x1 !== undefined) {
      // 归一化：边永远取两端格中上/左那一条（封北门/西门时传入顺序是反的，不取 min 会画到对侧边）
      if (a.x1 === a.x2) { const my0 = Math.min(a.y1, a.y2) + 1; P1 = proj(a.x1, my0); P2 = proj(a.x1 + 1, my0); }
      else { const mx0 = Math.min(a.x1, a.x2) + 1; P1 = proj(mx0, a.y1); P2 = proj(mx0, a.y1 + 1); }
    } else { P1 = [sx - T * 0.3, sy]; P2 = [sx + T * 0.3, sy]; }
    const PL = 4;
    for (let i = 0; i < PL; i++) {
      const p = Math.min(1, Math.max(0, (t - i * 0.11) / 0.62));
      if (p <= 0) continue;
      const e = p >= 1 ? 1 : 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2);   // easeOutBack 回弹
      const h = WALL_H * e;
      const Q1 = lerp2(P1, P2, i / PL), Q2 = lerp2(P1, P2, (i + 1) / PL);
      ctx.fillStyle = i % 2 ? '#a68458' : '#b8956a';
      ctx.beginPath();
      ctx.moveTo(Q1[0], Q1[1]); ctx.lineTo(Q2[0], Q2[1]);
      ctx.lineTo(Q2[0], Q2[1] - h); ctx.lineTo(Q1[0], Q1[1] - h);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(100,70,30,.4)'; ctx.lineWidth = 1; ctx.stroke();
      if (p >= 1) {   // 板顶亮檐
        ctx.fillStyle = '#d9c4a0';
        ctx.beginPath();
        ctx.moveTo(Q1[0], Q1[1] - h); ctx.lineTo(Q2[0], Q2[1] - h);
        ctx.lineTo(Q2[0], Q2[1] - h - 2.5); ctx.lineTo(Q1[0], Q1[1] - h - 2.5);
        ctx.closePath(); ctx.fill();
      } else if (p > 0.7) {   // 落板尘雾
        const dph = (p - 0.7) / 0.3;
        ctx.fillStyle = `rgba(205,185,145,${0.4 * (1 - dph)})`;
        ctx.beginPath();
        ctx.ellipse((Q1[0] + Q2[0]) / 2, (Q1[1] + Q2[1]) / 2, 5 + dph * 12, 2.5 + dph * 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 崩出的木屑：从墙线抛出，旋转着抛物线落下（升墙期内）
    let seed = Math.round(a.wx * 313 + a.wy * 577) || 7;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let j = 0; j < 9; j++) {
      const off = rnd(), dir = rnd() < 0.5 ? -1 : 1, spd = 14 + rnd() * 22, rot = rnd() * 3;
      const s0 = 0.06 + (j % 4) * 0.11, dC = 0.34;
      if (t < s0 || t > s0 + dC) continue;
      const ct = (t - s0) / dC;
      const B = lerp2(P1, P2, off);
      const cx = B[0] + dir * spd * ct * 1.6;
      const cy = B[1] - (26 * ct - 34 * ct * ct) * (0.7 + spd / 40);
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(rot + ct * 5 * dir);
      ctx.fillStyle = `rgba(${170 + (j % 3) * 15},${125 + (j % 3) * 10},70,${0.9 * (1 - ct * 0.6)})`;
      ctx.fillRect(-2.5, -1.2, 5, 2.4);
      ctx.restore();
    }
    // 合拢金闪（收尾）
    if (t > 0.86) {
      const fk = (t - 0.86) / 0.14;
      ctx.strokeStyle = `rgba(240,210,140,${0.7 * (1 - fk)})`; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]);
      ctx.stroke();
    }
  } else {
    // 碎裂：木屑飞散 + 尘雾（破墙专属）
    for (let i = 0; i < 7; i++) {
      const ang = -0.5 - i * 0.35;
      const d = t * (10 + i * 6);
      ctx.fillStyle = `rgba(140,100,55,${0.9 * (1 - t)})`;
      ctx.fillRect(sx + Math.cos(ang) * d - 2, sy - 4 - Math.sin(-ang) * d + t * t * 24, 4, 3);
    }
    ctx.fillStyle = `rgba(190,170,140,${0.4 * (1 - t)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 8, 8 + t * T * 0.5, 0, Math.PI * 2); ctx.fill();
  }
}
/* 滑岛拖尾速度线（st=滑动进度 0~1，easeOutCubic 快推慢停） */
function drawSlideTrail(a, st) {
  const e = 1 - Math.pow(1 - st, 3);
  const ix = a.tx + (a.fx - a.tx) * (1 - e), iy = a.ty + (a.fy - a.ty) * (1 - e);
  const [cx, cy] = proj(ix, iy);
  const [cx2, cy2] = proj(ix + (a.tx - a.fx) * 0.1, iy + (a.ty - a.fy) * 0.1);
  const svx = cx2 - cx, svy = cy2 - cy, sl = Math.hypot(svx, svy) || 1;
  const fade = (1 - st) * 0.75;
  for (let i = 0; i < 3; i++) {
    const off = (i - 1) * 9, d0 = 22 + i * 7, d1 = 38 + i * 9;
    ctx.strokeStyle = `rgba(130,145,165,${fade * (0.85 - i * 0.2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - svx / sl * d0 - svy / sl * off, cy - svy / sl * d0 + svx / sl * off);
    ctx.lineTo(cx - svx / sl * d1 - svy / sl * off, cy - svy / sl * d1 + svx / sl * off);
    ctx.stroke();
  }
}
function drawAnims(now) {
  for (const a of anims) {
    const t = (now - a.start) / a.dur;
    if (t < 0 || t >= 1) continue;
    if (a.kind === 'warp') {
      // 层间转场（元气骑士式瞳孔转场）：目的层主色全遮盖驻留 + 层名，
      // 后段从中央瞳孔式展开，露出新层。遮盖节奏 0~45% 驻留、45%~100% 展开。
      const DEST = {
        upper: { tag: '上 层', name: '天空之城', bg: [191, 224, 244], text: '#2c4f84', accent: [255, 255, 255] },
        mid:   { tag: '中 层', name: '大地之殇', bg: [238, 224, 192], text: '#6a4a2a', accent: [166, 132, 88] },
        lower: { tag: '下 层', name: '地底深渊', bg: [22, 17, 36],  text: '#cfc4ec', accent: [150, 120, 220] },
      };
      const d = DEST[a.dest] || DEST.mid;
      const k = t;
      const [br, bg_, bb] = d.bg;
      const [ar, ag, ab] = d.accent;
      const FADE = 0.08, OPEN = 0.52;   // 节奏：快速压满 0~8% → 驻留至 52% → 瞳孔展开
      const opening = k >= OPEN;
      // 展开进度（easeOutCubic），未展开时为 0（全遮盖）
      const op = opening ? 1 - Math.pow(1 - (k - OPEN) / (1 - OPEN), 3) : 0;
      const maxR = Math.hypot(VW, VH) / 2;
      const irisR = op * maxR;
      // 遮盖透明度：从 55% 快速压满（目的地永不清晰呈现，消除"先见界面再见标题"的闪帧）
      const fx = Math.min(1, k / FADE);
      const coverA = (opening ? 1 : 0.55 + 0.45 * (fx * fx * (3 - 2 * fx))) * 0.97;
      ctx.fillStyle = `rgba(${br},${bg_},${bb},${coverA})`;
      ctx.beginPath();
      ctx.rect(0, 0, VW, VH);
      if (irisR > 0.5) ctx.arc(VW / 2, VH / 2, irisR, 0, Math.PI * 2, true);
      ctx.fill('evenodd');
      // 瞳孔边缘光晕
      if (opening && irisR > 0.5) {
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${0.7 * (1 - op)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(VW / 2, VH / 2, irisR, 0, Math.PI * 2); ctx.stroke();
      }
      // 旅行方式装饰（随遮盖淡入，展开时淡出）
      const decoA = Math.min(Math.min(1, k / 0.2), opening ? Math.max(0, 1 - op * 2.5) : 1);
      if (decoA > 0) {
        if (a.mode === 'crack') {
          // 裂缝：螺旋涡流
          for (let i = 0; i < 4; i++) {
            ctx.strokeStyle = `rgba(${ar},${ag},${ab},${decoA * (0.9 - i * 0.18)})`;
            ctx.lineWidth = 2.5;
            const r = 60 + i * 45;
            ctx.beginPath(); ctx.arc(VW / 2, VH / 2, r, i * 1.3 + k * 4, i * 1.3 + k * 4 + Math.PI * 1.4); ctx.stroke();
          }
        } else if (a.mode === 'portal') {
          // 传送阵：金光扩散环
          for (let i = 0; i < 3; i++) {
            ctx.strokeStyle = `rgba(217,169,65,${decoA * (0.8 - i * 0.2)})`;
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(VW / 2, VH / 2, 40 + k * (200 + i * 120), 0, Math.PI * 2); ctx.stroke();
          }
        } else if (a.mode === 'tunnel') {
          // 暗黑甬道：坠落流萤
          for (let i = 0; i < 14; i++) {
            const ex = ((i * 397) % 100) / 100 * VW, ey = (((i * 613) % 100) / 100 + k * 0.8) * VH % VH;
            ctx.fillStyle = `rgba(${ar},${ag},${ab},${decoA * 0.6})`;
            ctx.beginPath(); ctx.arc(ex, ey, 1.5, 0, Math.PI * 2); ctx.fill();
          }
        } else {
          // surface：自深渊升起的光
          const g = ctx.createLinearGradient(0, VH, 0, 0);
          g.addColorStop(0, `rgba(255,246,220,${decoA * 0.9})`);
          g.addColorStop(1, 'rgba(255,246,220,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, VW, VH * 0.7);
        }
      }
      // 目的层名：遮盖压满后浮现，驻留段保持，展开后淡出
      const taIn = Math.max(0, Math.min(1, (k - FADE) / 0.14));
      const ta = opening ? Math.min(taIn, Math.max(0, 1 - op * 2.2)) : taIn;
      if (ta > 0) {
        ctx.save();
        ctx.globalAlpha = ta;
        ctx.textAlign = 'center';
        ctx.fillStyle = d.text;
        ctx.shadowColor = a.dest === 'lower' ? 'rgba(150,120,220,.6)' : 'rgba(255,255,255,.8)';
        ctx.shadowBlur = 12;
        ctx.font = '600 20px sans-serif';
        ctx.fillText(d.tag, VW / 2, VH / 2 - 40);
        ctx.font = 'bold 52px sans-serif';
        ctx.fillText(d.name, VW / 2, VH / 2 + 20);
        ctx.restore();
      }
      continue;
    }
    if (a.kind === 'fx') { drawFx(a, t); continue; }
    if (a.kind === 'cross-birth') {
      // 交汇生成：四条通道自端点向新平台生长（前 55%）→ 新平台光晕中浮现（45% 起）
      const [gx, gy] = proj(a.x, a.y);
      const growT = Math.min(1, t / 0.55);
      for (const [ex, ey] of a.ends) {
        const [px, py] = proj(ex, ey);
        const mx = px + (gx - px) * growT, my = py + (gy - py) * growT;
        ctx.strokeStyle = `rgba(150,116,235,${0.9 - t * 0.3})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(mx, my); ctx.stroke();
        ctx.fillStyle = `rgba(200,180,255,${0.8 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(mx, my, 2.5, 0, Math.PI * 2); ctx.fill();
      }
      if (t > 0.45) {
        const bt = Math.min(1, (t - 0.45) / 0.55);
        const e = 1 - Math.pow(1 - bt, 3);
        // 光晕扩散
        ctx.strokeStyle = `rgba(180,150,255,${0.7 * (1 - bt)})`; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(gx, gy, T * (0.3 + bt * 0.5), T * (0.17 + bt * 0.28), 0, 0, Math.PI * 2); ctx.stroke();
        // 平台浮现（缓出放大）
        const rx = T * 0.55 * e, ry = T * 0.31 * e;
        ctx.fillStyle = `rgba(168,158,194,${0.9 * e})`;
        ctx.beginPath(); ctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(215,205,245,${0.6 * e})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(gx, gy, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      }
      continue;
    }
    if (a.kind === 'snap') {
      // 通道绷断：残线红光急闪 + 中点火花四溅（下层徙台拉断）
      const [x1, y1] = proj(a.x1, a.y1), [x2, y2] = proj(a.x2, a.y2);
      const flick = 0.5 + 0.5 * Math.sin(t * 42);
      ctx.strokeStyle = `rgba(230,80,60,${(1 - t) * (0.5 + 0.5 * flick)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);
      // 断口火花
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      let ss = 991;
      const srnd = () => (ss = (ss * 9301 + 49297) % 233280) / 233280;
      for (let i = 0; i < 7; i++) {
        const ang = srnd() * Math.PI * 2, spd = 12 + srnd() * 26;
        const dx = Math.cos(ang) * spd * t, dy = Math.sin(ang) * spd * t + 14 * t * t;
        ctx.fillStyle = `rgba(255,${140 + Math.round(srnd() * 60)},70,${0.9 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(mx + dx, my + dy, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      continue;
    }
    if (a.kind === 'isle-slide') {
      // 浮岛推移（反冲）：速度线拖尾，位移由 isleDrawOffset 做 easeOut 减速
      drawSlideTrail(a, t);
      continue;
    }
    if (a.kind === 'isle-push') {
      // 摆渡人协令：前 40% 玩家岛发令 → 光球传信 → 目标岛接收闪光，随后岛体滑出拖尾
      const [px_, py_] = proj(a.px, a.py);
      const [tx_, ty_] = proj(a.fx, a.fy);
      if (t < 0.4) {
        const ft = t / 0.4;
        // 虚线链路（呼吸闪烁）
        ctx.strokeStyle = `rgba(42,154,168,${0.35 + 0.3 * Math.sin(t * 40)})`;
        ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.moveTo(px_, py_); ctx.lineTo(tx_, ty_); ctx.stroke();
        ctx.setLineDash([]);
        // 玩家岛号令光环（扩散）
        ctx.strokeStyle = `rgba(42,154,168,${0.8 * (1 - ft)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(px_, py_, 10 + ft * 26, 0, Math.PI * 2); ctx.stroke();
        // 传信光球
        const bx = px_ + (tx_ - px_) * ft, by = py_ + (ty_ - py_) * ft;
        ctx.fillStyle = '#2a9aa8';
        ctx.shadowColor = '#2a9aa8'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(bx, by, 4, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      } else {
        if (t < 0.55) {
          // 接收闪光
          const ft = (t - 0.4) / 0.15;
          ctx.strokeStyle = `rgba(42,154,168,${0.9 * (1 - ft)})`;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(tx_, ty_, 8 + ft * 30, 0, Math.PI * 2); ctx.stroke();
        }
        drawSlideTrail(a, (t - 0.4) / 0.6);
      }
      continue;
    }
    if (a.kind === 'wall-build' || a.kind === 'wall-break') { drawWallAnim(a, t); continue; }
    if (a.kind === 'ferry') {
      // 引渡·中段：木筏载军（4 名士卒 + 摆渡人），弧线飞渡
      const e = t * (2 - t);
      const bob = Math.sin(t * Math.PI) * T * 0.45;
      const [sx, sy] = proj(a.fx + (a.tx - a.fx) * e, a.fy + (a.ty - a.fy) * e);
      ctx.fillStyle = 'rgba(60,40,15,.15)';
      ctx.beginPath(); ctx.ellipse(sx, sy + 10, 16, 4, 0, 0, Math.PI * 2); ctx.fill();
      const ry = sy - bob;
      ctx.fillStyle = '#8a6a42';
      ctx.beginPath(); ctx.ellipse(sx, ry, 18, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a68458';
      ctx.beginPath(); ctx.ellipse(sx, ry - 1, 15, 3.4, 0, 0, Math.PI * 2); ctx.fill();
      drawSoldier(sx - 10, ry - 1, T / 115, 'sword');
      drawSoldier(sx - 4, ry - 1, T / 115, 'shield');
      drawSoldier(sx + 2, ry - 1, T / 115, 'sword');
      if (typeof drawFerryman === 'function') drawFerryman(sx + 10, ry - 1, T / 110);
    } else if (a.kind === 'slay') {
      // 屠戮：血色斩击 + 血雾
      const [sx, sy] = proj(a.wx, a.wy);
      const k = t;
      const r = 6 + k * T * 0.4;
      ctx.strokeStyle = `rgba(192,57,43,${0.95 * (1 - k)})`; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(sx - r, sy - r * 0.7 - 8); ctx.lineTo(sx + r, sy + r * 0.4 - 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + r * 0.7, sy - r - 8); ctx.lineTo(sx - r * 0.5, sy + r * 0.6 - 8); ctx.stroke();
      ctx.fillStyle = `rgba(176,40,32,${0.35 * (1 - k)})`;
      ctx.beginPath(); ctx.arc(sx, sy - 8, 8 + k * T * 0.35, 0, Math.PI * 2); ctx.fill();
    } else if (a.kind === 'hire') {
      // 雇佣：金光降临 + 金屑升起
      const [sx, sy] = proj(a.wx, a.wy);
      const k = t;
      ctx.strokeStyle = `rgba(217,169,65,${0.8 * (1 - k)})`; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(sx, sy - 8, 6 + k * T * 0.5, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const ang = i * 1.256 + 0.6;
        const px = sx + Math.cos(ang) * (8 + k * 14), py = sy - 6 - k * 26 - i * 2;
        ctx.fillStyle = `rgba(232,200,110,${0.9 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(px, py, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (a.kind === 'clash') {
      const [cx, cy] = proj(a.wx, a.wy);
      if (t < 0.45) {
        // 对冲：蓝军自左、红军自右冲向房间中央
        const e = t / 0.45;
        const spread = T * 0.8 * (1 - e);
        for (let i = 0; i < 3; i++) {
          drawSoldier(cx - spread - i * T * 0.12, cy + i * T * 0.05, T / 95, 'sword');
          drawSoldier(cx + spread + i * T * 0.12, cy + i * T * 0.05, T / 95, 'enemy');
        }
        // 速度线
        ctx.strokeStyle = 'rgba(63,111,181,.5)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx - spread - T * 0.3, cy - 6); ctx.lineTo(cx - spread - T * 0.1, cy - 6); ctx.stroke();
        ctx.strokeStyle = 'rgba(176,58,46,.5)';
        ctx.beginPath(); ctx.moveTo(cx + spread + T * 0.1, cy - 6); ctx.lineTo(cx + spread + T * 0.3, cy - 6); ctx.stroke();
      } else {
        const k = (t - 0.45) / 0.55;
        // 碰撞闪光环
        ctx.strokeStyle = `rgba(255,220,130,${0.9 * (1 - k)})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(cx, cy - 10, 6 + k * T * 0.6, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = `rgba(255,240,190,${0.5 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(cx, cy - 10, 4 + k * T * 0.35, 0, Math.PI * 2); ctx.fill();
        // 伤亡数字飘出
        ctx.font = `bold ${13 + Math.round(k * 2)}px sans-serif`; ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(176,58,46,${1 - k})`;
        ctx.fillText(`-${a.el}`, cx + T * 0.3, cy - 14 - k * 18);
        if (a.pl > 0) {
          ctx.fillStyle = `rgba(44,79,132,${1 - k})`;
          ctx.fillText(`-${a.pl}`, cx - T * 0.3, cy - 14 - k * 14);
        }
      }
    } else if (a.kind === 'boon-get') {
      // 天恩获得横幅：顶部弹卡（菱形图标 + 名称 + 所得），淡入驻留淡出
      const fade = Math.min(1, t * 5) * (t > 0.8 ? (1 - t) / 0.2 : 1);
      const w2 = 280, h2 = 54, x0 = VW / 2 - w2 / 2, y0 = VH * 0.10 - (1 - Math.min(1, t * 4)) * 16;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = 'rgba(255,250,235,.95)';
      ctx.fillRect(x0, y0, w2, h2);
      ctx.strokeStyle = a.color || '#c9a227'; ctx.lineWidth = 2.5;
      ctx.strokeRect(x0, y0, w2, h2);
      ctx.save(); ctx.translate(x0 + 28, y0 + h2 / 2); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = a.color || '#c9a227'; ctx.fillRect(-7, -7, 14, 14);
      ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = 1.5; ctx.strokeRect(-7, -7, 14, 14);
      ctx.restore();
      ctx.fillStyle = '#5a3a15'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`天恩 · ${a.name}`, x0 + 48, y0 + 23);
      ctx.font = '12px sans-serif'; ctx.fillStyle = '#7a6a45';
      ctx.fillText(a.text || '', x0 + 48, y0 + 41);
      ctx.restore();
    } else if (a.kind === 'thunder-cam') {
      // 轰雷画中画：小窗展示中层目标房遭雷击（0~35% 劈落闪烁，35~60% 白闪，之后伤亡数字升起）
      const w2 = 250, h2 = 160, x0 = VW / 2 - w2 / 2, y0 = VH * 0.14;
      const fade = Math.min(1, t * 5) * (t > 0.85 ? (1 - t) / 0.15 : 1);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = '#202838';
      ctx.fillRect(x0, y0, w2, h2);
      ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 2;
      ctx.strokeRect(x0, y0, w2, h2);
      ctx.fillStyle = '#c9b98f';
      ctx.fillRect(x0 + 20, y0 + h2 - 55, w2 - 40, 40);
      ctx.fillStyle = '#e8dcba'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`中层 (${a.tx2},${a.ty2}) · 雷击落点`, x0 + w2 / 2, y0 + 16);
      for (let i = 0; i < 4; i++) drawSoldier(x0 + w2 / 2 - 36 + i * 24, y0 + h2 - 22, 0.9, 'enemy');
      if (t < 0.55) {
        const flick = t < 0.35 ? 1 : (Math.sin(t * 90) > 0 ? 0.9 : 0.25);
        // 锯齿雷体：先算路径，再画光晕 + 亮芯两层
        let bx2 = x0 + w2 / 2, by2 = y0 + 20, sd = 7;
        ctx.beginPath();
        ctx.moveTo(bx2, by2);
        while (by2 < y0 + h2 - 58) {
          sd = (sd * 9301 + 49297) % 233280;
          bx2 += (sd / 233280 - 0.5) * 36; by2 += 14;
          ctx.lineTo(bx2, by2);
        }
        ctx.strokeStyle = `rgba(250,240,160,${0.35 * flick})`; ctx.lineWidth = 8;
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,246,190,${flick})`; ctx.lineWidth = 4;
        ctx.stroke();
      }
      if (t >= 0.35 && t < 0.6) {
        ctx.fillStyle = `rgba(255,250,225,${0.75 * (1 - (t - 0.35) / 0.25)})`;
        ctx.fillRect(x0 + 2, y0 + 2, w2 - 4, h2 - 4);
      }
      if (t >= 0.5) {
        const k2 = (t - 0.5) / 0.5;
        ctx.font = `bold ${15 + Math.round(k2 * 3)}px sans-serif`;
        ctx.fillStyle = `rgba(220,70,50,${1 - k2 * 0.4})`;
        ctx.fillText(`-${a.dmg}`, x0 + w2 / 2, y0 + h2 - 62 - k2 * 20);
      }
      ctx.restore();
    } else if (a.kind === 'soulclash') {
      // 下层魂战：怨魂自四周旋进围拢（而非两军对冲），爆散为青白魂爆 + 收编魂火上浮
      // （平台上站满己方魂军，所有特效整体上移、放大，避免被魂军人群淹没）
      const [cx, cy] = proj(a.wx, a.wy);
      if (t < 0.5) {
        const e = t / 0.5;
        const R = T * 1.0 * (1 - e) + T * 0.15;
        for (let i = 0; i < 4; i++) {
          const ang = i * (Math.PI / 2) + e * 2.2;   // 边围拢边旋进
          const gx = cx + Math.cos(ang) * R, gy = cy - 18 + Math.sin(ang) * R * 0.5;
          if (typeof drawWraith === 'function') drawWraith(gx, gy, T / 105, i * 2.1);
        }
        // 被围的目标原地颤动
        const jx = Math.sin(t * 60) * 1.5;
        if (a.tk >= 0 && typeof drawTribe === 'function') {
          for (let i = 0; i < 3; i++) drawTribe(cx + jx + (i - 1) * T * 0.16, cy - 8, T / 115, a.tk % 3);
        } else if (typeof drawWraith === 'function') {
          for (let i = 0; i < 3; i++) drawWraith(cx + jx + (i - 1) * T * 0.14, cy - 8, T / 115, 9 + i);
        }
      } else {
        const k = (t - 0.5) / 0.5;
        // 青白魂爆（区别于中层的金色碰撞闪光）
        ctx.strokeStyle = `rgba(150,210,250,${0.9 * (1 - k)})`; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.arc(cx, cy - 24, 8 + k * T * 0.75, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = `rgba(210,236,255,${0.5 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(cx, cy - 24, 5 + k * T * 0.45, 0, Math.PI * 2); ctx.fill();
        // 收编的魂火升起
        for (let i = 0; i < 5; i++) {
          const ang = i * 1.256 + 0.4;
          const px = cx + Math.cos(ang) * (10 + k * 14), py = cy - 26 - k * 34 - i * 2;
          ctx.fillStyle = `rgba(170,220,250,${0.9 * (1 - k)})`;
          ctx.beginPath(); ctx.arc(px, py, 2, 0, Math.PI * 2); ctx.fill();
        }
        // 伤亡数字：部落暗红 / 魂军青蓝
        ctx.font = `bold ${13 + Math.round(k * 2)}px sans-serif`; ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(200,70,50,${1 - k})`;
        ctx.fillText(`-${a.el}`, cx + T * 0.3, cy - 34 - k * 18);
        if (a.pl > 0) {
          ctx.fillStyle = `rgba(120,190,240,${1 - k})`;
          ctx.fillText(`-${a.pl}`, cx - T * 0.3, cy - 34 - k * 14);
        }
      }
    } else if (a.kind === 'bolt') {
      const e = t * (2 - t);
      const [sx, sy] = proj(a.fx + (a.tx - a.fx) * e, a.fy + (a.ty - a.fy) * e);
      const [bx, by] = proj(a.fx + (a.tx - a.fx) * Math.max(0, e - 0.12), a.fy + (a.ty - a.fy) * Math.max(0, e - 0.12));
      ctx.strokeStyle = 'rgba(159,208,255,.9)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(bx, by - 8); ctx.lineTo(sx, sy - 8); ctx.stroke();
      ctx.fillStyle = '#e8f4ff';
      ctx.beginPath(); ctx.arc(sx, sy - 8, 3, 0, Math.PI * 2); ctx.fill();
    } else if (a.kind === 'bomb') {
      const e = t;
      const wx = a.fx + (a.tx - a.fx) * e, wy = a.fy + (a.ty - a.fy) * e;
      const [sx, sy] = proj(wx, wy);
      const BIG = !!a.big;
      const landAt = BIG ? 0.82 : 0.85;
      if (e < landAt) {
        // 飞行：抛物线 + 燃着的引线火花
        const h = Math.sin(e * Math.PI) * T * (BIG ? 1.0 : 0.7);
        const byy = sy - 6 - h;
        ctx.fillStyle = '#3a3a44';
        ctx.beginPath(); ctx.arc(sx, byy, BIG ? 6 : 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.beginPath(); ctx.arc(sx - 1.5, byy - 1.5, BIG ? 1.8 : 1.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(sx + 2, byy - 4); ctx.lineTo(sx + 4, byy - 7); ctx.stroke();
        const fl = 0.7 + 0.5 * Math.abs(Math.sin(e * 43));
        ctx.fillStyle = 'rgba(255,190,80,.95)';
        ctx.beginPath(); ctx.arc(sx + 4.5, byy - 8, (BIG ? 2.6 : 1.5) * fl, 0, Math.PI * 2); ctx.fill();
      } else {
        // 爆炸：火球 + 冲击环（大号加碎屑与浓烟）
        const k = (e - landAt) / (1 - landAt);
        ctx.fillStyle = `rgba(255,180,70,${(BIG ? 0.75 : 0.55) * (1 - k)})`;
        ctx.beginPath(); ctx.arc(sx, sy - 8, (BIG ? 14 : 8) + k * T * (BIG ? 0.7 : 0.45), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(192,57,43,${(BIG ? 0.8 : 0.7) * (1 - k)})`; ctx.lineWidth = BIG ? 3.5 : 2;
        ctx.beginPath(); ctx.arc(sx, sy - 8, (BIG ? 8 : 5) + k * T * (BIG ? 0.9 : 0.3), 0, Math.PI * 2); ctx.stroke();
        if (BIG) {
          for (let i = 0; i < 8; i++) {
            const ang = i * 0.785 + 0.3;
            ctx.fillStyle = `rgba(90,60,30,${0.85 * (1 - k)})`;
            ctx.beginPath(); ctx.arc(sx + Math.cos(ang) * k * T * 0.55, sy - 8 - Math.sin(ang) * k * T * 0.38 - k * 14, 2.4 - k * 1.2, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = `rgba(120,110,100,${0.4 * (1 - k)})`;
          ctx.beginPath(); ctx.arc(sx - 7, sy - 14 - k * 20, 6 + k * 10, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(sx + 8, sy - 10 - k * 27, 5 + k * 9, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }
}

/* 用户视口（仅上/下层：无迷雾，允许查看远方）：拖拽平移 + 滚轮缩放（光标为心），双击回中。
 * 中层有战争迷雾，不提供。挂在 proj/unproj 上：绘制与命中测试自动一致。 */
const UCAM = { k: 1, ox: 0, oy: 0 };
function ucamReset() { UCAM.k = 1; UCAM.ox = 0; UCAM.oy = 0; }
function proj(x, y) { return [OX + (x + y * PROJ_DX) * T, OY + y * PROJ_DY * T]; }
function lerp2(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

function fitCanvas() {
  if (!cv) return;
  const w = cv.clientWidth || 1200, h = cv.clientHeight || 600;
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  cv.width = w * dpr; cv.height = h * dpr;
  if (ctx && ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  VW = w; VH = h;
}

/* 依据世界范围设定视口（各层每次绘制前调用） */
function setView(minX, minY, worldW, worldH, topPad) {
  T = Math.min((VW - 60) / worldW, (VH - 60 - (topPad || 0)) / worldH);
  OX = (VW - worldW * T) / 2 - minX * T;
  OY = (VH - worldH * T) / 2 + (topPad || 0) / 2 - minY * T;
}

/* 平滑相机：各层相机函数只给目标值，实际值每帧指数趋近（跟随部队滑行，不跳变）。
 * 首次/显式 snap 时直接到位；未收敛且没有动画驱动渲染时，自驱动补齐剩余帧直至收敛 */
let camTx = null, camTy = null, camTt = null, camRAF = false;
let camCine = null, camCineUntil = 0;
/* 运镜锁定（如下层交汇生成）：把当前视角定住 durMs 毫秒，让玩家看清地图变化，到期自动滑回 */
function camCinematic(durMs) {
  camCine = { tOX: OX, tOY: OY, tT: T };
  camCineUntil = nowMs() + durMs;
}
function camSet(tOX, tOY, tT, snap) {
  if (camCine && nowMs() < camCineUntil) { tOX = camCine.tOX; tOY = camCine.tOY; tT = camCine.tT; }
  if (S.layer !== 'mid') {   // 用户视口（上/下层）：并入平滑相机目标，T 变化则一切 T 尺寸同步缩放
    tOX = tOX * UCAM.k + UCAM.ox; tOY = tOY * UCAM.k + UCAM.oy; tT = tT * UCAM.k;
  }
  if (snap || camTt === null) { OX = tOX; OY = tOY; T = tT; }
  else {
    const k = 0.13;
    OX += (tOX - OX) * k; OY += (tOY - OY) * k; T += (tT - T) * k;
    if (Math.abs(tOX - OX) < 1) OX = tOX;
    if (Math.abs(tOY - OY) < 1) OY = tOY;
    if (Math.abs(tT - T) < 0.5) T = tT;
  }
  camTx = tOX; camTy = tOY; camTt = tT;
  if ((OX !== tOX || OY !== tOY || T !== tT) && typeof requestAnimationFrame === 'function' && !camRAF) {
    camRAF = true;
    const step = () => {
      if (OX === camTx && OY === camTy && T === camTt) { camRAF = false; return; }
      drawMap();   // 相机平滑期间只有画布内容变化，侧栏/顶栏 DOM 不必每帧重建
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

/* 中层跟随相机：固定缩放，以玩家为视觉中心（元气骑士式，不夹边）。
 * 视觉中心随玩家在地图中的位置动态偏移：身处角落时更多展示地图内侧，
 * 并整体偏左上避开右侧/底部面板的遮挡区 */
function setCamera() {
  const p = S.player;
  // 行军动画期间追踪部队的视觉位置（而非逻辑落点），相机与部队同节拍
  let ox = 0, oy = 0;
  const wa = anims.find(a => a.kind === 'walk-player');
  if (wa) [ox, oy] = walkOffset(wa);
  const px = p.x + ox, py = p.y + oy;
  const tT = Math.min(VW / 9, VH / 4.5);
  const fx = (px + 0.5) / CONFIG.W, fy = (py + 0.5) / CONFIG.H;
  const cx = VW * (0.44 + (fx - 0.5) * 0.32);
  const cy = VH * (0.42 + (fy - 0.5) * 0.28);
  camSet(cx - (px + 0.5 + (py + 0.5) * PROJ_DX) * tT,
         cy - (py + 0.5) * PROJ_DY * tT + WALL_H * 0.4, tT);
}

function poly(pts, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}

function drawWall3D(A, B, off) {
  const up = [0, -WALL_H];
  const A2 = [A[0] + off[0], A[1] + off[1]], B2 = [B[0] + off[0], B[1] + off[1]];
  const Au = [A[0] + up[0], A[1] + up[1]], Bu = [B[0] + up[0], B[1] + up[1]];
  const A2u = [A2[0] + up[0], A2[1] + up[1]], B2u = [B2[0] + up[0], B2[1] + up[1]];
  poly([A, B, Bu, Au], '#b8956a');
  poly([A2, B2, B2u, A2u], '#a68458');
  ctx.strokeStyle = 'rgba(100,70,30,.30)'; ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const P1 = lerp2(A2, B2, i / 6), P2 = lerp2(A2u, B2u, i / 6);
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
  }
  poly([A, A2, A2u, Au], '#c9b080');
  poly([B, B2, B2u, Bu], '#c9b080');
  poly([Au, Bu, B2u, A2u], '#d9c4a0', 'rgba(120,80,40,.30)');
}

function drawRubble(A, B, seed) {
  let s = seed * 7919 + 13;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const colors = ['#c9b080', '#b8956a', '#d4c498', '#a68458'];
  for (let i = 0; i < 6; i++) {
    const t = 0.3 + rnd() * 0.4;
    const P = lerp2(A, B, t);
    const w = (3 + rnd() * 6), h = (2 + rnd() * 4);
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.beginPath();
    ctx.moveTo(P[0] - w, P[1]);
    ctx.lineTo(P[0], P[1] - h);
    ctx.lineTo(P[0] + w, P[1]);
    ctx.closePath(); ctx.fill();
  }
  const p22 = lerp2(A, B, 0.22), p05 = lerp2(A, B, 0.05);
  poly([p05, p22, [p22[0], p22[1] - WALL_H * 0.45], [p05[0], p05[1] - WALL_H * 0.6]], '#a68458');
  const p78 = lerp2(A, B, 0.78), p95 = lerp2(A, B, 0.95);
  poly([p78, p95, [p95[0], p95[1] - WALL_H * 0.55], [p78[0], p78[1] - WALL_H * 0.4]], '#a68458');
}

/* 营寨：实体帐篷模型（帆布帐 + 开口 + 旗杆小旗） */
function drawCamp(cx, cy, sc) {
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(sc, sc);
  ctx.fillStyle = 'rgba(60,40,15,.25)';
  ctx.beginPath(); ctx.ellipse(0, 1.5, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
  // 帐篷侧面（后坡面）
  ctx.fillStyle = '#8a9455';
  ctx.beginPath(); ctx.moveTo(-13, 1); ctx.lineTo(3, -12); ctx.lineTo(13, 1); ctx.closePath(); ctx.fill();
  // 帐篷正面（主坡面）
  ctx.fillStyle = '#a8b46a';
  ctx.beginPath(); ctx.moveTo(-10, 1); ctx.lineTo(0, -14); ctx.lineTo(10, 1); ctx.closePath(); ctx.fill();
  // 中脊线
  ctx.strokeStyle = '#6a743f'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(3, -12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, 1); ctx.stroke();
  // 帐门（深色开口）
  ctx.fillStyle = '#4a3f2a';
  ctx.beginPath(); ctx.moveTo(-3.5, 1); ctx.lineTo(0, -6); ctx.lineTo(3.5, 1); ctx.closePath(); ctx.fill();
  // 门帘卷起一角
  ctx.fillStyle = '#a8b46a';
  ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(3.5, 1); ctx.lineTo(1.2, 1); ctx.closePath(); ctx.fill();
  // 旗杆 + 小旗
  ctx.strokeStyle = '#5a4526'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, -21); ctx.stroke();
  ctx.fillStyle = '#3f6fb5';
  ctx.beginPath(); ctx.moveTo(0, -21); ctx.lineTo(7, -19); ctx.lineTo(0, -17); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/* 设施图标（替代 emoji）：裂缝/传送阵/甬道/宝箱/密封/大本营/撤退旗 */
function drawIcon(x, y, sc, kind) {
  ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
  // 地面落影（所有设施统一，托出立体感）
  ctx.fillStyle = 'rgba(60,40,15,.25)';
  ctx.beginPath(); ctx.ellipse(0, 1.4, kind === 'base' ? 9 : 7, 2.2, 0, 0, Math.PI * 2); ctx.fill();
  if (kind === 'crack') {
    // 裂缝：悬浮天蓝旋涡 + 光晕（与上层「天空之城」同色系；紫色留给下层甬道）
    const glow = ctx.createRadialGradient(0, -4, 1, 0, -4, 9);
    glow.addColorStop(0, 'rgba(130,185,245,.7)'); glow.addColorStop(1, 'rgba(60,110,190,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -4, 9, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = `rgba(90,150,225,${0.95 - i * 0.22})`; ctx.lineWidth = 2 - i * 0.4;
      ctx.beginPath(); ctx.arc(0, -4, 3 + i * 2.6, i * 1.1, i * 1.1 + Math.PI * 1.5); ctx.stroke();
    }
    ctx.fillStyle = '#12203c'; ctx.beginPath(); ctx.arc(0, -4, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8dcf8'; ctx.beginPath(); ctx.arc(0, -4, 1.1, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'portal') {
    // 传送阵：立石环 + 金环 + 星核
    ctx.fillStyle = '#8a8f9a';
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 - Math.PI / 2;
      ctx.fillRect(Math.cos(a) * 7 - 1.2, Math.sin(a) * 4 - 6.5, 2.4, 5.5);
      ctx.fillStyle = '#a8adb8';
      ctx.fillRect(Math.cos(a) * 7 - 1.2, Math.sin(a) * 4 - 6.5, 2.4, 1.4);
      ctx.fillStyle = '#8a8f9a';
    }
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, -1, 8, 4.5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(1.6, -3.4); ctx.lineTo(5, -2); ctx.lineTo(1.6, -0.6);
    ctx.lineTo(0, 3); ctx.lineTo(-1.6, -0.6); ctx.lineTo(-5, -2); ctx.lineTo(-1.6, -3.4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 0.8; ctx.stroke();
  } else if (kind === 'tunnel') {
    // 暗黑甬道：深渊洞口（径向渐变出纵深）+ 上升紫雾
    const g = ctx.createRadialGradient(0, -0.5, 0.5, 0, 0, 8);
    g.addColorStop(0, '#05030a'); g.addColorStop(0.65, '#1a1226'); g.addColorStop(1, '#3a2a5a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 4.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#9a5fc0'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 4.4, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,160,250,.5)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.ellipse(0, -0.6, 5.2, 2.8, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.fillStyle = 'rgba(150,110,220,.55)';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-2 + i * 2, -3.5 - i * 1.8, 0.9, 0, Math.PI * 2); ctx.fill(); }
  } else if (kind === 'chest' || kind === 'sealed') {
    // 宝箱：弧形箱盖 + 铜皮包边 + 锁孔 + 缝口宝光（密封房挂锁）
    // 箱体
    ctx.fillStyle = '#6e3f1c';
    ctx.beginPath(); ctx.moveTo(-8, -1.5); ctx.lineTo(8, -1.5); ctx.lineTo(8, 5.5); ctx.lineTo(-8, 5.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a5426'; ctx.fillRect(-8, -1.5, 16, 1.6);          // 箱口沿
    // 弧形箱盖（外深内浅两层，出弧面感）
    ctx.fillStyle = '#a8743a';
    ctx.beginPath(); ctx.moveTo(-8, -1.5); ctx.quadraticCurveTo(-8, -8.8, 0, -8.8); ctx.quadraticCurveTo(8, -8.8, 8, -1.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c8924e';
    ctx.beginPath(); ctx.moveTo(-8, -1.5); ctx.quadraticCurveTo(-8, -6.6, 0, -6.6); ctx.quadraticCurveTo(8, -6.6, 8, -1.5); ctx.closePath(); ctx.fill();
    // 铜皮包边：中竖带 + 横箍 + 两侧包角
    ctx.fillStyle = '#d9a441';
    ctx.fillRect(-1.3, -8.8, 2.6, 14.3);
    ctx.fillRect(-8, 1.4, 16, 1.5);
    ctx.fillRect(-8, -1.5, 1.7, 7); ctx.fillRect(6.3, -1.5, 1.7, 7);
    // 锁孔
    ctx.fillStyle = '#5a3a10';
    ctx.beginPath(); ctx.arc(0, -0.5, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-0.6, -0.5, 1.2, 2.6);
    // 缝口宝光：箱里透出一线金
    ctx.fillStyle = 'rgba(255,220,120,.8)'; ctx.fillRect(-6.4, -1.9, 12.8, 0.8);
    if (kind === 'sealed') {
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(0, -9.6, 2.2, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#e8dcc0'; ctx.fillRect(-2, -9.8, 4, 3.6);
      ctx.fillStyle = '#6e3f1c'; ctx.beginPath(); ctx.arc(0, -8.4, 0.7, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'base') {
    // 大本营：双塔城堡（雉堞+城门）+ 红旗
    ctx.fillStyle = '#6e5540';
    ctx.fillRect(-7, -5, 4.5, 9); ctx.fillRect(2.5, -5, 4.5, 9);
    ctx.fillRect(-4.5, -2, 9, 6);
    ctx.fillStyle = '#8a7057';
    for (let i = 0; i < 2; i++) { ctx.fillRect(-7 + i * 2.5, -7, 1.6, 2); ctx.fillRect(2.5 + i * 2.5, -7, 1.6, 2); }
    ctx.fillRect(-4.5, -4, 9, 2);
    ctx.fillStyle = '#4a3524';
    ctx.beginPath(); ctx.arc(0, 4, 2.4, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#4a3524'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -12); ctx.stroke();
    ctx.fillStyle = '#b03a2e';
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(6, -10.3); ctx.lineTo(0, -8.6); ctx.closePath(); ctx.fill();
  } else if (kind === 'retreat') {
    // 撤退旗：绿绸旗 + 旗座
    ctx.fillStyle = '#6a4a2f'; ctx.fillRect(-2, 0, 4, 2);
    ctx.strokeStyle = '#5a4526'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(0, -11); ctx.stroke();
    ctx.fillStyle = '#5da85f';
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(4.5, -10, 8, -7.6);
    ctx.quadraticCurveTo(4.5, -6.2, 0, -4.2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3e7a44'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(4.5, -10, 8, -7.6);
    ctx.quadraticCurveTo(4.5, -6.2, 0, -4.2); ctx.closePath(); ctx.stroke();
  } else if (kind === 'shop') {
    // 商店（元气骑士风柜台）：红白条纹大伞棚 + 梯形木柜台 + 台上三件货
    // 棚柱
    ctx.strokeStyle = '#6a4a2f'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-11, 6); ctx.lineTo(-11, -11); ctx.moveTo(11, 6); ctx.lineTo(11, -11); ctx.stroke();
    // 雨棚：条纹顶 + 波浪檐
    ctx.fillStyle = '#b03a2e'; ctx.fillRect(-12.5, -14.5, 25, 5.5);
    ctx.fillStyle = '#f0e6d0';
    for (let i = 0; i < 4; i++) ctx.fillRect(-12.5 + i * 6.4 + 3.2, -14.5, 3.2, 5.5);
    ctx.fillStyle = '#b03a2e';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(-10 + i * 5, -9, 2.5, 0, Math.PI); ctx.fill(); }
    ctx.fillStyle = '#f0e6d0';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-7.5 + i * 5, -9, 2.5, 0, Math.PI); ctx.fill(); }
    // 柜台：台面 + 梯形前板（带板缝）
    ctx.fillStyle = '#c9a06a'; ctx.fillRect(-10, -3, 20, 2.6);
    ctx.fillStyle = '#8a6a42';
    ctx.beginPath(); ctx.moveTo(-10, -0.4); ctx.lineTo(10, -0.4); ctx.lineTo(8.4, 6.5); ctx.lineTo(-8.4, 6.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e5232'; ctx.fillRect(-8.4, 5, 16.8, 1.5);
    ctx.strokeStyle = 'rgba(60,40,15,.45)'; ctx.lineWidth = 0.8;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 5.6, -0.4); ctx.lineTo(i * 4.7, 6.5); ctx.stroke(); }
    // 台上三件货：炸弹 / 药水 / 卷轴
    ctx.fillStyle = '#3a3a44'; ctx.beginPath(); ctx.arc(-6, -5.4, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-5, -7.4); ctx.quadraticCurveTo(-3.4, -9.4, -4.2, -10.4); ctx.stroke();
    ctx.fillStyle = '#b03a2e'; ctx.fillRect(-0.9, -8.2, 2.4, 4.6);
    ctx.fillStyle = '#e8728a'; ctx.fillRect(-0.9, -6.4, 2.4, 1.6);
    ctx.fillStyle = '#d8cba8'; ctx.fillRect(-0.5, -9.4, 1.4, 1.4);
    ctx.fillStyle = '#e8d8a8'; ctx.fillRect(4, -7.2, 4.6, 3.6);
    ctx.strokeStyle = '#a8763a'; ctx.lineWidth = 0.8; ctx.strokeRect(4, -7.2, 4.6, 3.6);
    ctx.fillStyle = '#a8763a'; ctx.fillRect(5.8, -7.2, 1, 3.6);
  }
  ctx.restore();
}

/* Canvas 立体士兵（蓝=我军 红=敌军），ay 为脚下位置 */
function drawSoldier(ax, ay, sc, kind) {
  const C = kind === 'enemy'
    ? { helm: '#5a1f18', body: '#b03a2e', legs: '#7e2a20', skin: '#e0a080' }
    : { helm: '#d9a441', body: '#3f6fb5', legs: '#2c4f84', skin: '#f0c795' };
  if (kind === 'dragoon') C.body = '#5a8fd0';
  if (kind === 'bomber') C.body = '#4a7ab8';
  ctx.save();
  ctx.translate(ax, ay); ctx.scale(sc, sc);
  ctx.fillStyle = 'rgba(60,40,15,.25)';
  ctx.beginPath(); ctx.ellipse(0, 0.5, 5, 1.8, 0, 0, Math.PI * 2); ctx.fill();
  if (kind === 'dragoon') {
    ctx.fillStyle = '#9fc2e8';
    ctx.beginPath(); ctx.moveTo(-4, -12); ctx.lineTo(-10, -17); ctx.lineTo(-5, -8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(4, -12); ctx.lineTo(10, -17); ctx.lineTo(5, -8); ctx.fill();
  }
  ctx.fillStyle = C.legs;
  ctx.fillRect(-3.5, -8, 3, 8); ctx.fillRect(0.5, -8, 3, 8);
  ctx.fillStyle = C.body;
  ctx.fillRect(-4.5, -17, 9, 10);
  ctx.fillStyle = C.skin;
  ctx.beginPath(); ctx.arc(0, -20, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.helm;
  ctx.beginPath(); ctx.arc(0, -21, 4, Math.PI, 0); ctx.fill();
  ctx.fillRect(-4, -21.5, 8, 1.8);
  if (kind === 'enemy') {
    ctx.beginPath(); ctx.moveTo(-3.5, -22); ctx.lineTo(-6, -26); ctx.lineTo(-2, -23.5); ctx.fill();
    ctx.beginPath(); ctx.moveTo(3.5, -22); ctx.lineTo(6, -26); ctx.lineTo(2, -23.5); ctx.fill();
    ctx.strokeStyle = '#d98c7a'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(5.5, -1); ctx.lineTo(8, -27); ctx.stroke();
    ctx.fillStyle = '#c9c9c9';
    ctx.beginPath(); ctx.moveTo(8, -27); ctx.lineTo(6.6, -24); ctx.lineTo(9.4, -24); ctx.fill();
  } else if (kind === 'sword') {
    ctx.strokeStyle = '#dfe6f2'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(5, -14); ctx.lineTo(8.5, -24); ctx.stroke();
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(5, -14); ctx.lineTo(7, -12); ctx.stroke();
  } else if (kind === 'shield') {
    ctx.fillStyle = '#8a97a8';
    ctx.fillRect(2.5, -17, 6.5, 10);
    ctx.strokeStyle = '#e3e9f2'; ctx.lineWidth = 1;
    ctx.strokeRect(2.5, -17, 6.5, 10);
  } else if (kind === 'dragoon') {
    ctx.strokeStyle = '#c9d6e8'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(5.5, -1); ctx.lineTo(9, -27); ctx.stroke();
  } else if (kind === 'bomber') {
    ctx.fillStyle = '#3a3a44';
    ctx.beginPath(); ctx.arc(7, -14, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(7, -17.5); ctx.lineTo(8.5, -20); ctx.stroke();
  }
  ctx.restore();
}

/* 主帅立绘：约 1.45 倍身高 + 脚下发光光环 + 披风 + 专属冠帽/兵器，与小兵明显区分 */
function drawCommander(ax, ay, sc, id) {
  const P = {
    yan:  { cape: '#7e241a', armor: '#b03a2e', dark: '#8e2b20', trim: '#e8b04a', head: '#6e1c14', ring: '#e8b04a' },
    bai:  { cape: '#dfe9f6', armor: '#8fb2e6', dark: '#5f85c2', trim: '#3f6fb5', head: '#f0f4fa', ring: '#3f6fb5' },
    xuan: { cape: '#5a6b4f', armor: '#ad8a4e', dark: '#7d6434', trim: '#e6cb7d', head: '#5a4526', ring: '#c9a227' },
  }[id];
  if (!P) return;
  ctx.save();
  ctx.translate(ax, ay); ctx.scale(sc, sc);
  // 阴影 + 脚下发光光环（身份标记）
  ctx.fillStyle = 'rgba(60,40,15,.28)';
  ctx.beginPath(); ctx.ellipse(0, 0.6, 7.5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = P.ring; ctx.lineWidth = 1.2;
  ctx.shadowColor = P.ring; ctx.shadowBlur = 4;
  ctx.beginPath(); ctx.ellipse(0, 0.6, 6.8, 2.4, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.shadowBlur = 0;
  // 披风（肩后展开，略宽于身体）
  ctx.fillStyle = P.cape;
  ctx.beginPath();
  ctx.moveTo(-4.5, -24); ctx.quadraticCurveTo(-7.5, -14, -6.2, -2);
  ctx.lineTo(6.2, -2); ctx.quadraticCurveTo(7.5, -14, 4.5, -24);
  ctx.closePath(); ctx.fill();
  if (id === 'xuan') {
    // 长袍曳地（无腿，文官轮廓）
    ctx.fillStyle = P.armor;
    ctx.beginPath(); ctx.moveTo(-5.5, -21); ctx.lineTo(5.5, -21);
    ctx.lineTo(7, 0); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = P.trim; ctx.fillRect(-5.9, -12.5, 11.8, 2);
  } else {
    ctx.fillStyle = P.dark;
    ctx.fillRect(-4, -9, 3.4, 9); ctx.fillRect(0.6, -9, 3.4, 9);
    ctx.fillStyle = P.armor; ctx.fillRect(-5.5, -21, 11, 13);
    ctx.fillStyle = P.trim; ctx.fillRect(-5.5, -11.5, 11, 2);
    // 肩甲
    ctx.fillStyle = P.dark;
    ctx.beginPath(); ctx.arc(-5.8, -20, 2.6, 0, Math.PI * 2); ctx.arc(5.8, -20, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // 头
  ctx.fillStyle = '#f0c795';
  ctx.beginPath(); ctx.arc(0, -25, 4, 0, Math.PI * 2); ctx.fill();
  if (id === 'yan') {
    // 赤缨战盔 + 长戟
    ctx.fillStyle = P.head;
    ctx.beginPath(); ctx.arc(0, -26, 4.6, Math.PI, 0); ctx.fill();
    ctx.fillRect(-4.6, -26.6, 9.2, 2);
    ctx.fillStyle = '#d94f3d';   // 冲天赤缨
    ctx.beginPath(); ctx.moveTo(-1.6, -30); ctx.quadraticCurveTo(0, -38, 1.6, -30); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(7.5, 0); ctx.lineTo(7.5, -34); ctx.stroke();
    ctx.fillStyle = '#dfe6f2';   // 戟刃 + 月牙枝
    ctx.beginPath(); ctx.moveTo(7.5, -36); ctx.lineTo(5.6, -31); ctx.lineTo(9.4, -31); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7.5, -31); ctx.lineTo(11, -28); ctx.lineTo(7.5, -27); ctx.closePath(); ctx.fill();
  } else if (id === 'bai') {
    // 银白轻盔 + 蓝翎后飘 + 双短刃
    ctx.fillStyle = P.head;
    ctx.beginPath(); ctx.arc(0, -26, 4.4, Math.PI, 0); ctx.fill();
    ctx.fillRect(-4.4, -26.4, 8.8, 1.8);
    ctx.fillStyle = P.trim; ctx.fillRect(-4.4, -26.4, 8.8, 1);   // 蓝盔带
    ctx.strokeStyle = P.trim; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.quadraticCurveTo(-6, -35, -9.5, -31.5); ctx.stroke();
    ctx.strokeStyle = '#b6c5da'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(-10.5, -18); ctx.stroke();   // 左刃
    ctx.beginPath(); ctx.moveTo(7, -8); ctx.lineTo(10.5, -18); ctx.stroke();    // 右刃
    ctx.strokeStyle = '#8a97a8'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(-8.2, -5.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -8); ctx.lineTo(8.2, -5.5); ctx.stroke();
  } else {
    // 高冠 + 右手羽扇
    ctx.fillStyle = P.head;
    ctx.fillRect(-3, -33.5, 6, 6);
    ctx.fillStyle = P.trim; ctx.fillRect(-3.6, -34.5, 7.2, 1.6);
    ctx.fillRect(-0.8, -37, 1.6, 3);   // 冠顶金饰
    ctx.fillStyle = '#f4eedd';
    for (const rot of [-.95, -.6, -.25]) {
      ctx.save(); ctx.translate(6.5, -12); ctx.rotate(rot);
      ctx.beginPath(); ctx.ellipse(0, -3.4, 1.9, 4.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(5.2, -10.5); ctx.lineTo(6.8, -12.5); ctx.stroke();
  }
  ctx.restore();
}

/* ---------------- 中层绘制 ---------------- */
function drawFloor(r) {
  const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
        C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);

  poly([A, B, C, D], '#e7dcc2');

  if (r.collapsed) {
    let s = idx(r.x, r.y) * 131 + 7;
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    if (r.scorched) {
      // 焦土：灰烬地块 + 中央烧焦警示牌（红叉 = 此路不通），无文字即传达"踏不上去"
      poly([A, B, C, D], '#453a2e');
      // 烧焦斑块
      for (let i = 0; i < 7; i++) {
        const P = lerp2(lerp2(A, B, rnd()), lerp2(D, C, rnd()), rnd());
        ctx.fillStyle = ['#382d23', '#2f261d', '#52443a'][i % 3];
        ctx.beginPath();
        ctx.moveTo(P[0] - 7, P[1]); ctx.lineTo(P[0], P[1] - 4 - rnd() * 5); ctx.lineTo(P[0] + 7, P[1]);
        ctx.closePath(); ctx.fill();
      }
      // 灰烬碎屑
      ctx.fillStyle = 'rgba(210,200,185,.4)';
      for (let i = 0; i < 6; i++) {
        const P = lerp2(lerp2(A, B, rnd()), lerp2(D, C, rnd()), rnd());
        ctx.fillRect(P[0], P[1], 1.6, 1.6);
      }
      // 烧焦警示牌：炭黑木牌 + 暗红叉（与焦土同色系，唯一的强调色）
      const M = lerp2(lerp2(A, B, 0.5), lerp2(D, C, 0.5), 0.5);
      const sc = T / 95;
      ctx.strokeStyle = '#171210'; ctx.lineWidth = 1.8 * sc;
      ctx.beginPath(); ctx.moveTo(M[0], M[1] + 7 * sc); ctx.lineTo(M[0], M[1] - 4 * sc); ctx.stroke();
      ctx.fillStyle = '#221a14';
      ctx.fillRect(M[0] - 9 * sc, M[1] - 13 * sc, 18 * sc, 10 * sc);
      ctx.strokeStyle = '#4a3826'; ctx.lineWidth = 1 * sc;
      ctx.strokeRect(M[0] - 9 * sc, M[1] - 13 * sc, 18 * sc, 10 * sc);
      ctx.strokeStyle = 'rgba(198,62,42,.9)'; ctx.lineWidth = 2 * sc;
      ctx.beginPath();
      ctx.moveTo(M[0] - 4.5 * sc, M[1] - 11 * sc); ctx.lineTo(M[0] + 4.5 * sc, M[1] - 5 * sc);
      ctx.moveTo(M[0] + 4.5 * sc, M[1] - 11 * sc); ctx.lineTo(M[0] - 4.5 * sc, M[1] - 5 * sc);
      ctx.stroke();
      return;
    }
    for (let i = 0; i < 8; i++) {
      const P = lerp2(lerp2(A, B, rnd()), lerp2(D, C, rnd()), rnd());
      ctx.fillStyle = ['#e7dcc2', '#eaddc5', '#f2e6cc'][i % 3];
      ctx.beginPath();
      ctx.moveTo(P[0] - 5, P[1]); ctx.lineTo(P[0], P[1] - 3 - rnd() * 4); ctx.lineTo(P[0] + 5, P[1]);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#8a6a2f'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
    const M = lerp2(lerp2(A, B, 0.5), lerp2(D, C, 0.5), 0.5);
    ctx.fillText(`重建倒计时 ${r.respawn} 天`, M[0], M[1]);
    return;
  }

  // 满铺木地板（生命不再改变几何，改以腐烂档位贴花表现）
  // 合并组共用一条贯穿整房的竖向渐变（按格重置会在组内格缝处产生色差）
  const gm0 = masterRoom(r);
  let gTop = A[1], gBot = C[1];
  if (gm0.area > 1) {
    for (const c of groupCells(gm0)) {
      gTop = Math.min(gTop, proj(c.x, c.y)[1]);
      gBot = Math.max(gBot, proj(c.x, c.y + 1)[1]);
    }
  }
  const grad = ctx.createLinearGradient(0, gTop, 0, gBot);
  grad.addColorStop(0, '#f5ead0'); grad.addColorStop(0.5, '#efe3c8'); grad.addColorStop(1, '#e7dcc2');
  poly([A, B, C, D], grad);
  // 地板外轮廓按边描：与合并组同房的邻格之间不描缝（大房间地板连成一片）
  const gm = masterRoom(r);
  ctx.strokeStyle = 'rgba(160,120,70,.25)'; ctx.lineWidth = 1;
  for (const [P1, P2, nx, ny] of [[A, B, r.x, r.y - 1], [B, C, r.x + 1, r.y], [C, D, r.x, r.y + 1], [D, A, r.x - 1, r.y]]) {
    if (inMap(nx, ny)) {
      const nr = room(nx, ny);
      if (!nr.collapsed && masterRoom(nr) === gm) continue;
    }
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
  }
  // 木纹横向线条
  ctx.strokeStyle = 'rgba(140,100,50,.18)'; ctx.lineWidth = 0.8;
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    const P1 = lerp2(A, B, t), P2 = lerp2(D, C, t);
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
  }
  // 木纹纵向短节
  for (let i = 0; i < 4; i++) {
    const t1 = 0.15 + Math.random() * 0.7;
    const t2 = 0.3 + Math.random() * 0.4;
    const P = lerp2(lerp2(A, B, t2), lerp2(D, C, t2), t1);
    ctx.beginPath();
    ctx.moveTo(P[0] - 4, P[1]); ctx.lineTo(P[0] + 4, P[1]);
    ctx.stroke();
  }
  // 腐烂分档：磨损/破损/危房（单格房；大房间由 drawMidMap 主格统一画整组大裂缝）
  const m = masterRoom(r);
  const tier = roomTier(m.life);
  if (tier >= 1 && m === r && m.area === 1) drawRot(A, B, C, D, r, tier);
  // 密封房：地面金色裂纹
  if (r.sealed && !r.collapsed) {
    ctx.strokeStyle = 'rgba(217,169,65,.5)'; ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    for (let i = 0; i < 2; i++) {
      const t1 = 0.25 + i * 0.4;
      ctx.beginPath();
      ctx.moveTo(lerp2(A, B, t1)[0], lerp2(A, B, t1)[1]);
      ctx.lineTo(lerp2(D, C, t1 + 0.15)[0], lerp2(D, C, t1 + 0.15)[1]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = 'rgba(120,80,40,.15)'; ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const P1 = lerp2(A, B, i / 4), P2 = lerp2(D, C, i / 4);
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
  }
  // 南侧地面唇边：若南邻是本组房间（大房间内部），不画台阶，地板连成一片
  const southSameGroup = r.edges.s && inMap(r.x, r.y + 1) && masterRoom(room(r.x, r.y + 1)) === m;
  if (!southSameGroup) {
    poly([D, C, [C[0], C[1] + 6], [D[0], D[1] + 6]], '#a68458');
  }
  // 生命条 + 生命数字：大房间画在组内最南格的底边（落在整房底沿，不压中间格缝），单格房画自身
  const southMost = m.area > 1
    ? groupCells(m).reduce((a, b) => (b.y > a.y || (b.y === a.y && b.x < a.x) ? b : a))
    : r;
  if (r === southMost) {
    const bl = Math.hypot(C[0] - D[0], C[1] - D[1]) - 6;
    ctx.fillStyle = 'rgba(0,0,0,.2)';
    ctx.fillRect(D[0] + 3, D[1] + 1.5, bl, 3.5);
    ctx.fillStyle = m.life > CONFIG.SAFE_LIFE ? '#4a9ae8' : m.life > 50 ? '#5da85f' : m.life > 20 ? '#c9a227' : '#c0392b';
    ctx.fillRect(D[0] + 3, D[1] + 1.5, bl * Math.min(1, m.life / CONFIG.LIFE_MAX), 3.5);
    ctx.textAlign = 'right'; ctx.font = 'bold 10px sans-serif';
    ctx.fillStyle = 'rgba(70,48,20,.6)';
    ctx.fillText(String(m.life), B[0] - 4, B[1] + 11);
  }
  // 坐标：大房间不逐格标（由 drawContents 在最北格统一标 ⛶N · x,y）
  if (m.area === 1) {
    ctx.fillStyle = 'rgba(70,48,20,.6)'; ctx.font = '9px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${r.x},${r.y}`, A[0] + 3, A[1] + 10);
  }
}

/* 线段裁剪到单位格（Liang–Barsky，世界坐标） */
function clipSegToCell(x1, y1, x2, y2, cx, cy) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const p = [-dx, dx, -dy, dy], q = [x1 - cx, cx + 1 - x1, y1 - cy, cy + 1 - y1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return null; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  if (t0 > t1) return null;
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
}

/* 大房间整组腐烂：裂缝是一整条跨房大裂缝（世界坐标生成，逐格裁剪投影）；
 * 单格房退回 per-cell 画法。由主格统一绘制一次。 */
function drawGroupRot(m, tier) {
  const cells = groupCells(m);
  if (cells.length === 1) {
    const A = proj(m.x, m.y), B = proj(m.x + 1, m.y), C = proj(m.x + 1, m.y + 1), D = proj(m.x, m.y + 1);
    drawRot(A, B, C, D, m, tier);
    return;
  }
  let s = idx(m.x, m.y) * 613 + 29;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const minX = Math.min(...cells.map(c => c.x)), maxX = Math.max(...cells.map(c => c.x)) + 1;
  const minY = Math.min(...cells.map(c => c.y)), maxY = Math.max(...cells.map(c => c.y)) + 1;
  const span = Math.hypot(maxX - minX, maxY - minY);
  const cracks = tier === 1 ? 1 : tier === 2 ? 2 : 3;
  ctx.strokeStyle = `rgba(90,50,30,${0.3 + tier * 0.1})`; ctx.lineWidth = 1 + tier * 0.15;
  const drawSeg = (x1, y1, x2, y2) => {
    for (const c of cells) {
      const seg = clipSegToCell(x1, y1, x2, y2, c.x, c.y);
      if (!seg) continue;
      const Q1 = proj(seg[0], seg[1]), Q2 = proj(seg[2], seg[3]);
      ctx.beginPath(); ctx.moveTo(Q1[0], Q1[1]); ctx.lineTo(Q2[0], Q2[1]); ctx.stroke();
    }
  };
  // 主裂缝必定贯穿全房：从最远对的一端起，贪心最近邻把路径**穿过每一格的中心**
  // （横条/竖条/L 形/T 形都不漏格），格心加抖动、两端各外探 0.35 格——从头裂到尾
  {
    let ca = cells[0], cb = cells[0], best = -1;
    for (const a of cells) for (const b of cells) {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > best) { best = d; ca = a; cb = b; }
    }
    const path = [ca];
    const rest = cells.filter(c => c !== ca);
    let cur = ca;
    while (rest.length) {
      let ni = 0, nd = 1e9;
      for (let i = 0; i < rest.length; i++) {
        const d = Math.hypot(rest[i].x - cur.x, rest[i].y - cur.y);
        if (d < nd) { nd = d; ni = i; }
      }
      cur = rest.splice(ni, 1)[0];
      path.push(cur);
    }
    const pts = path.map((c, i) => {
      let jx = 0, jy = 0;
      if (i > 0 && i < path.length - 1) { jx = (rnd() - 0.5) * 0.4; jy = (rnd() - 0.5) * 0.4; }
      return [c.x + 0.5 + jx, c.y + 0.5 + jy];
    });
    // 两端外探
    const ext = (P, Q, k) => {   // 从 Q 向 P 方向外探 k 格
      const L = Math.hypot(P[0] - Q[0], P[1] - Q[1]) || 1;
      return [P[0] + (P[0] - Q[0]) / L * k, P[1] + (P[1] - Q[1]) / L * k];
    };
    pts[0] = ext(pts[0], pts[1] || pts[0], 0.35);
    pts[pts.length - 1] = ext(pts[pts.length - 1], pts[pts.length - 2] || pts[pts.length - 1], 0.35);
    for (let i = 0; i + 1 < pts.length; i++)
      drawSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
  }
  // 次生裂纹（破损档以上）：随机短枝，装饰用
  for (let i = 1; i < cracks; i++) {
    const ang = rnd() * Math.PI;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const mx = minX + rnd() * (maxX - minX), my = minY + rnd() * (maxY - minY);
    const jx = (rnd() - 0.5) * span * 0.3, jy = (rnd() - 0.5) * span * 0.3;
    const P0 = [mx - ux * span * 0.7 - jx * 0.5, my - uy * span * 0.7 - jy * 0.5];
    const P1 = [mx + jx * 0.5, my + jy * 0.5];
    const P2 = [mx + ux * span * 0.7 + jx * 0.5, my + uy * span * 0.7 + jy * 0.5];
    drawSeg(P0[0], P0[1], P1[0], P1[1]);
    drawSeg(P1[0], P1[1], P2[0], P2[1]);
  }
  // 腐烂斑：散布在外接域内，落在组内格子的才画
  const patches = (tier - 1) * cells.length;
  for (let i = 0; i < patches; i++) {
    const wx = minX + (0.15 + rnd() * 0.7) * (maxX - minX), wy = minY + (0.15 + rnd() * 0.7) * (maxY - minY);
    if (!cells.some(c => wx >= c.x && wx < c.x + 1 && wy >= c.y && wy < c.y + 1)) continue;
    const P = proj(wx, wy);
    const w = 6 + rnd() * 10, h = 3 + rnd() * 4;
    ctx.fillStyle = 'rgba(120,90,55,.5)';
    ctx.beginPath(); ctx.ellipse(P[0], P[1], w, h, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(90,65,40,.45)';
    ctx.beginPath(); ctx.ellipse(P[0], P[1], w * 0.55, h * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  }
}

/* 隔断·廊桥：高耸拱桥从房间顶部横跨而过——两端桥墩立在墙根，
 * 桥面悬于部队头顶（明显高度差），形如大司命一技能廊桥；
 * 桥下垂一层半透明纱帘到地面，给出"一分为二"的分割感。 */
function partitionGeom(A, B, C, D, orient) {
  // 桥轴两端：纵=北墙中点→南墙中点；横=西墙中点→东墙中点（向房内缩 5%，桥墩立墙根内侧）
  let P1 = orient === 'v' ? lerp2(A, B, 0.5) : lerp2(A, D, 0.5);
  let P2 = orient === 'v' ? lerp2(D, C, 0.5) : lerp2(B, C, 0.5);
  const M = [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2];
  P1 = lerp2(P1, M, 0.05); P2 = lerp2(P2, M, 0.05);

  const N = 16;
  // 抬升不对称：远端压到墙顶以下（桥没入墙体），近端抬起，拱顶叠加正弦拱
  const RF = WALL_H * 0.7;                     // 远端抬升（低，扎进屋后墙里）
  const RN = WALL_H + T * (orient === 'v' ? 0.08 : 0.14); // 近端抬升
  const ARCH = T * (orient === 'v' ? 0.22 : 0.44); // 拱顶附加（纵向端视压低，栈道式缓坡）
  const W2 = Math.max(7, T * (orient === 'v' ? 0.075 : 0.07)); // 桥面半宽（纵向略宽于横向即可，过宽会挡士兵）
  // 近大远小：按地面轴线的屏幕 y 线性收窄（纵向桥纵深感的来源；横向桥 y 恒定=等宽）
  const yFar = Math.min(P1[1], P2[1]), yNear = Math.max(P1[1], P2[1]);
  const ySpan = Math.max(1, yNear - yFar);
  const deep = ySpan > 10;                     // 有纵深（纵向桥）
  const cl = [], wAt = [], gnd = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const bx = P1[0] + (P2[0] - P1[0]) * t, by = P1[1] + (P2[1] - P1[1]) * t;
    const k = deep ? (by - yFar) / ySpan : 0.5;
    const rise = RF + (RN - RF) * k + ARCH * Math.sin(Math.PI * t);
    cl.push([bx, by - rise]);
    gnd.push([bx, by]);
    wAt.push(W2 * (0.58 + 0.52 * k));
  }
  // 轴向与法向（法向取朝向镜头一侧，y 分量为正）
  let nx = -(P2[1] - P1[1]), ny = P2[0] - P1[0];
  const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  if (ny < 0) { nx = -nx; ny = -ny; }
  const near = cl.map((p, i) => [p[0] + nx * wAt[i], p[1] + ny * wAt[i]]);
  const far  = cl.map((p, i) => [p[0] - nx * wAt[i], p[1] - ny * wAt[i]]);
  return { N, P1, P2, deep, yFar, cl, gnd, wAt, nx, ny, near, far, W2,
           postH: i => 9 * wAt[i] / W2 };
}

/* 纱帘：从桥面垂到地面的半透明帘幕。画在士兵之前（衬在兵后），
 * 只染出分割面，不遮挡部队；纵向桥端视时自然收成一条亮线。 */
function drawPartitionCurtain(A, B, C, D, orient) {
  const g = partitionGeom(A, B, C, D, orient);
  const { N, cl, gnd } = g;
  const top = cl.map(p => [p[0], p[1] + 7]);   // 帘顶贴在桥面下缘
  poly(top.concat(gnd.slice().reverse()), 'rgba(176,206,232,.24)');
  // 帘褶（竖直垂落）与下摆
  ctx.strokeStyle = 'rgba(140,175,210,.4)'; ctx.lineWidth = 1;
  for (let i = 1; i < N; i += 2) {
    ctx.beginPath(); ctx.moveTo(top[i][0], top[i][1]); ctx.lineTo(gnd[i][0], gnd[i][1]); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(140,175,210,.5)';
  ctx.beginPath(); ctx.moveTo(gnd[0][0], gnd[0][1]);
  for (let i = 1; i <= N; i++) ctx.lineTo(gnd[i][0], gnd[i][1]);
  ctx.stroke();
}

function drawPartition(A, B, C, D, orient) {
  const { N, P1, P2, deep, yFar, cl, wAt, nx, ny, near, far, W2, postH } = partitionGeom(A, B, C, D, orient);

  // 地面投影（衬托高度）
  ctx.strokeStyle = 'rgba(60,40,20,.14)'; ctx.lineWidth = W2 * 2 + 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();

  // 两端桥墩：从地面升到桥端（梯形石柱，宽度随远近收窄）；纵向桥远端没入墙体不画墩
  for (const [G, E, w] of [[P1, cl[0], wAt[0]], [P2, cl[N], wAt[N]]]) {
    if (deep) {
      if (G[1] === yFar) continue;             // 远端没入墙体
      // 近端三级踏步（代替桥墩，可读作"能走上去的桥"；收窄避免遮挡士兵）
      const steps = 3, sh = Math.max(4, (G[1] - E[1]) / steps);
      for (let s = 0; s < steps; s++) {
        const sw = w * (1.22 - s * 0.14);
        const top = G[1] - sh * (s + 1);
        ctx.fillStyle = s % 2 ? '#9a7a4e' : '#8f7350';
        ctx.fillRect(G[0] - sw, top, sw * 2, sh);
        ctx.fillStyle = '#c9a875';
        ctx.fillRect(G[0] - sw, top - 1.5, sw * 2, 2.5);
      }
      continue;
    }
    const bw = Math.max(3.5, w * 0.5), tw = Math.max(2.5, w * 0.34);
    poly([[G[0] - bw, G[1]], [G[0] + bw, G[1]], [E[0] + tw, E[1] + 3], [E[0] - tw, E[1] + 3]], '#8f7350');
    poly([[G[0] + bw * 0.35, G[1]], [G[0] + bw, G[1]], [E[0] + tw, E[1] + 3], [E[0] + tw * 0.35, E[1] + 3]], '#77593a');
    ctx.fillStyle = '#6a4a2a';
    ctx.fillRect(E[0] - tw - 1, E[1] + 1, tw * 2 + 2, 3);   // 墩帽
  }

  // 远侧栏杆（先画，被桥面压住底部；纵向桥远端尖梢留空，防"钩状"杂乱）
  const rail0 = deep ? 4 : 0;
  ctx.strokeStyle = '#7a5c36'; ctx.lineWidth = 2;
  for (let i = rail0; i <= N; i += 2) {
    ctx.beginPath(); ctx.moveTo(far[i][0], far[i][1]); ctx.lineTo(far[i][0], far[i][1] - postH(i)); ctx.stroke();
  }
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(far[rail0][0], far[rail0][1] - postH(rail0));
  for (let i = rail0 + 1; i <= N; i++) ctx.lineTo(far[i][0], far[i][1] - postH(i));
  ctx.stroke();

  // 桥面侧板（近侧边向下加厚）+ 桥面（梯形条带多边形，近宽远窄）
  const SIDE = 5;
  const sidePts = near.map((p, i) => [p[0], p[1] + SIDE * wAt[i] / W2]);
  poly(near.concat(sidePts.slice().reverse()), '#6a4a2a');
  poly(far.concat(near.slice().reverse()), '#b08a58', 'rgba(90,60,30,.5)');
  // 桥板接缝（横跨桥面，纵向桥上呈渐远横档）
  ctx.strokeStyle = 'rgba(90,60,30,.45)'; ctx.lineWidth = 1;
  for (let i = 1; i < N; i++) {
    ctx.beginPath();
    ctx.moveTo(far[i][0] + nx * 1.5, far[i][1] + ny * 1.5);
    ctx.lineTo(near[i][0] - nx * 1.5, near[i][1] - ny * 1.5);
    ctx.stroke();
  }

  // 近侧栏杆（后画，压在桥面前缘上）
  ctx.strokeStyle = '#7a5c36'; ctx.lineWidth = 2;
  for (let i = rail0; i <= N; i += 2) {
    ctx.beginPath(); ctx.moveTo(near[i][0], near[i][1]); ctx.lineTo(near[i][0], near[i][1] - postH(i)); ctx.stroke();
  }
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(near[rail0][0], near[rail0][1] - postH(rail0));
  for (let i = rail0 + 1; i <= N; i++) ctx.lineTo(near[i][0], near[i][1] - postH(i));
  ctx.stroke();

  // 桥沿纱帘下摆：一小截纱质帘边挂在桥面下（在士兵头顶之上，不触兵）
  ctx.strokeStyle = 'rgba(170,200,225,.5)'; ctx.lineWidth = 1.2;
  const hem = [];
  for (let i = 0; i <= N; i++) {
    const drop = 8 + 3 * Math.sin(i * 1.7);
    hem.push([cl[i][0], cl[i][1] + 5 + drop]);
    ctx.beginPath(); ctx.moveTo(cl[i][0], cl[i][1] + 5); ctx.lineTo(cl[i][0], cl[i][1] + 5 + drop); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(170,200,225,.4)';
  ctx.beginPath(); ctx.moveTo(hem[0][0], hem[0][1]);
  for (let i = 1; i <= N; i++) ctx.lineTo(hem[i][0], hem[i][1]);
  ctx.stroke();

  // 拱顶小旗（蓝色三角幡；纵向桥端视省略，避免顶端杂乱）
  if (!deep) {
    const mx = cl[N / 2][0], my = cl[N / 2][1] - postH(N / 2);
    ctx.strokeStyle = '#5a4526'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, my - 11); ctx.stroke();
    ctx.fillStyle = '#3f6fb5';
    ctx.beginPath(); ctx.moveTo(mx, my - 11); ctx.lineTo(mx + 7, my - 8.8); ctx.lineTo(mx, my - 6.6); ctx.closePath(); ctx.fill();
  }
}
function drawRot(A, B, C, D, r, tier) {
  let s = idx(r.x, r.y) * 613 + 29;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const cracks = tier === 1 ? 2 : tier === 2 ? 4 : 6;
  ctx.strokeStyle = `rgba(90,50,30,${0.3 + tier * 0.1})`; ctx.lineWidth = 1 + tier * 0.15;
  for (let i = 0; i < cracks; i++) {
    const t1 = 0.15 + rnd() * 0.7, t2 = 0.1 + rnd() * 0.8;
    ctx.beginPath();
    ctx.moveTo(lerp2(A, B, t1)[0], lerp2(A, B, t1)[1]);
    const mid = lerp2(lerp2(A, B, t1), lerp2(D, C, t2), 0.5);
    ctx.lineTo(mid[0] + (rnd() - 0.5) * 10, mid[1] + (rnd() - 0.5) * 6);
    ctx.lineTo(lerp2(D, C, t2)[0], lerp2(D, C, t2)[1]);
    ctx.stroke();
  }
  // 腐烂斑（露出地基的暗斑）
  const patches = tier - 1;
  for (let i = 0; i < patches; i++) {
    const P = lerp2(lerp2(A, B, 0.2 + rnd() * 0.6), lerp2(D, C, 0.2 + rnd() * 0.6), 0.3 + rnd() * 0.4);
    const w = 6 + rnd() * 10, h = 3 + rnd() * 4;
    ctx.fillStyle = 'rgba(120,90,55,.5)';
    ctx.beginPath(); ctx.ellipse(P[0], P[1], w, h, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(90,65,40,.45)';
    ctx.beginPath(); ctx.ellipse(P[0], P[1], w * 0.55, h * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawHighlight(r) {
  const p = S.player;
  const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
        C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
  const dist2 = Math.abs(r.x - p.x) + Math.abs(r.y - p.y) <= 2;
  // 大房间：高亮口径与点击移动一致——组内格不算"相邻房间"；相邻判定扩到任意组格，
  // 且相邻房间是合并组时整组染色（走进任何一格 = 进入整个大房间）
  const pm0 = masterRoom(room(p.x, p.y));
  const inGrp = masterRoom(r) === pm0;
  const grp0 = pm0.area > 1 ? groupCells(pm0) : [room(p.x, p.y)];
  const rm0 = masterRoom(r);
  const grpR = rm0.area > 1 ? groupCells(rm0) : [r];
  const adjGrp = !inGrp && grpR.some(gc => grp0.some(c => Math.abs(gc.x - c.x) + Math.abs(gc.y - c.y) === 1));
  const adjOpen = adjGrp && grpR.some(gc => grp0.some(c => Math.abs(gc.x - c.x) + Math.abs(gc.y - c.y) === 1 && edgeOpen(c.x, c.y, gc.x, gc.y)));
  if (!S.over && S.pendingCell === 'strike' && dist2 && enemiesAt(r.x, r.y).length)
    poly([A, B, C, D], 'rgba(192,57,43,.22)');
  else if (!S.over && adjGrp && !r.collapsed && S.pendingEdge)
    poly([A, B, C, D], 'rgba(217,123,58,.28)');
  else if (!S.over && adjOpen && !r.collapsed)
    poly([A, B, C, D], 'rgba(90,140,200,.20)');
  if (S.hover && inMap(S.hover.x, S.hover.y)) {
    const hm = masterRoom(room(S.hover.x, S.hover.y));
    if (hm === masterRoom(r)) {
      poly([A, B, C, D], 'rgba(255,255,255,.18)');   // 悬停大房间 = 整块高亮
      // 整块外轮廓描边（主格统一描一次，单体房即全周描边）
      if (r === hm) {
        ctx.strokeStyle = 'rgba(255,250,235,.9)'; ctx.lineWidth = 2;
        for (const c of groupCells(hm)) {
          for (const [d, [dx, dy]] of Object.entries(DIRS)) {
            const nx = c.x + dx, ny = c.y + dy;
            if (inMap(nx, ny) && masterRoom(room(nx, ny)) === hm) continue;   // 组内边跳过
            const P1 = d === 'n' ? proj(c.x, c.y) : d === 'e' ? proj(c.x + 1, c.y)
                     : d === 's' ? proj(c.x, c.y + 1) : proj(c.x, c.y);
            const P2 = d === 'n' ? proj(c.x + 1, c.y) : d === 'e' ? proj(c.x + 1, c.y + 1)
                     : d === 's' ? proj(c.x + 1, c.y + 1) : proj(c.x, c.y + 1);
            ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
          }
        }
      }
    }
  }
  if (r.x === p.x && r.y === p.y) {
    const m = masterRoom(r);
    if (m.area > 1) {
      // 大房间：金线描合并组外轮廓（组内共享边不描，两格连成一个整体）
      ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 2.5;
      for (const c of groupCells(m)) {
        for (const [d, [dx, dy]] of Object.entries(DIRS)) {
          const nx = c.x + dx, ny = c.y + dy;
          if (inMap(nx, ny) && masterRoom(room(nx, ny)) === m) continue;   // 组内边跳过
          const P1 = d === 'n' ? proj(c.x, c.y) : d === 'e' ? proj(c.x + 1, c.y)
                   : d === 's' ? proj(c.x, c.y + 1) : proj(c.x, c.y);
          const P2 = d === 'n' ? proj(c.x + 1, c.y) : d === 'e' ? proj(c.x + 1, c.y + 1)
                   : d === 's' ? proj(c.x + 1, c.y + 1) : proj(c.x, c.y + 1);
          ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
        }
      }
    } else {
      poly([A, B, C, D], null, '#d9a441', 2.5);
    }
  }
}

function drawContents(r, distP) {
  if (r.collapsed) return;
  const p = S.player;
  const m0 = masterRoom(r);
  // 设施图标（实体模型，替代 emoji）；大房间由主格统一画在房间中心（横跨整房，整体感）
  // 废墟房无地面设施，跳过图标段——但军队照常要画（废墟可通行、可驻军）
  const icons = [];
  if (m0.area > 1) {
    if (m0 === r) {
      for (const c of groupCells(m0)) {
        if (c.base) icons.push('base');
        if (c.shop) icons.push('shop');
        if (c.sealed) icons.push('sealed'); else if (c.resource) icons.push('chest');
        if (c.crack) icons.push('crack');
        if (c.portal) icons.push('portal');
        if (c.tunnel) icons.push('tunnel');
        if (S.retreat && S.retreat.x === c.x && S.retreat.y === c.y) icons.push('retreat');
      }
    }
  } else {
    if (r.base) icons.push('base');
    if (r.shop) icons.push('shop');
    if (r.sealed) icons.push('sealed'); else if (r.resource) icons.push('chest');
    if (r.crack) icons.push('crack');
    if (r.portal) icons.push('portal');
    if (r.tunnel) icons.push('tunnel');
    if (S.retreat && S.retreat.x === r.x && S.retreat.y === r.y) icons.push('retreat');
  }
  if (icons.length) {
    const M = m0.area > 1
      ? (() => { const sp = groupStandPoint(m0); return proj(sp.x, sp.y - 0.42); })()
      : proj(r.x + 0.5, r.y + 0.18);
    const isc = m0.area > 1 ? T / 62 * 1.3 : T / 62;
    icons.forEach((k, i) =>
      drawIcon(M[0] + (i - (icons.length - 1) / 2) * T * 0.24, M[1] + 4, isc, k));
    if (r.base && S.garrison > 0) {
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#a03024';
      ctx.fillText(String(S.garrison), M[0], M[1] + 18);
    }
  }
  if (m0.area > 1 && m0 === r) {
    // 大房间标识：画在组内最北格的左上角（避开北墙遮挡与军团站位），⛶格数 + 主格坐标一枚标签
    const northMost = groupCells(m0).reduce((a, b) => (b.y < a.y || (b.y === a.y && b.x < a.x) ? b : a));
    const NA = proj(northMost.x, northMost.y);
    ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
    const label = `⛶${m0.area} · ${m0.x},${m0.y}`;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(245,234,208,.85)';   // 奶白描边衬底，压墙压地板都清晰
    ctx.strokeText(label, NA[0] + 4, NA[1] + 17);
    ctx.fillStyle = 'rgba(90,60,20,.85)';
    ctx.fillText(label, NA[0] + 4, NA[1] + 17);
  } else if (r.area > 1) {
    ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(90,60,20,.6)';
    const M2 = proj(r.x + 0.5, r.y + 0.06);
    ctx.fillText(`⛶${r.area}`, M2[0], M2[1] + 4);
  }
  if (r.camp) {
    const [tx, ty] = proj(r.x + 0.8, r.y + 0.72);
    drawCamp(tx, ty, T / 85);
  }
  if (r.caltrop) {
    const [tx, ty] = proj(r.x + 0.2, r.y + 0.72);
    ctx.save(); ctx.translate(tx, ty); ctx.scale(T / 85, T / 85);
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7, 5); ctx.lineTo(7, -5); ctx.moveTo(7, 5); ctx.lineTo(-7, -5); ctx.moveTo(0, 6); ctx.lineTo(0, -7);
    ctx.stroke();
    ctx.restore();
  }
  const pm = masterRoom(room(p.x, p.y));
  const psp = pm.area > 1 ? groupStandPoint(pm) : null;
  const groups = [];
  // 大房间军团改由 drawMergedPlayerArmy 按立足点深度独立绘制（避免被南侧格地板盖住）
  if (r === pm && (pm.area || 1) === 1 && armyTotal() > 0) {   // 废墟格 area=0，按单格房画
    const total = armyTotal(), MAX = 12;
    const kinds = [];
    for (const t of UNIT_TYPES) {
      const n = total <= MAX ? p[t] : Math.round(MAX * p[t] / total);
      for (let i = 0; i < n; i++) kinds.push(t);
    }
    groups.push({ kinds, count: total, enemy: false, player: true });
  }
  for (const e of enemiesAt(r.x, r.y)) {
    // 白泽·先机：追兵全图可见（不受视野限制）
    const visible = distP[idx(e.x, e.y)] <= CONFIG.VISION || r.base || e.guard || S.beaconDays > 0 || (isCmdr('bai') && !e.guard);
    if (!visible) continue;
    const n = Math.min(10, Math.max(1, Math.ceil(e.size / 3)));
    groups.push({ kinds: new Array(n).fill('enemy'), count: e.size, enemy: true, type: e.type, id: e.id });
  }
  let gi = 0;
  for (const grp of groups) {
    // 移动动画：行军中的单位按插值偏移绘制
    let ox = 0, oy = 0;
    const wa = grp.player
      ? anims.find(a => a.kind === 'walk-player')
      : anims.find(a => a.kind === 'walk-enemy' && a.id === grp.id);
    if (wa) [ox, oy] = walkOffset(wa);
    // 玩家军团画在大房间立足点（单格房 = 格内编队点）
    const bx0 = grp.player && psp ? psp.x - 0.24 : r.x + 0.26;
    const by0 = grp.player && psp ? psp.y - 0.16 : r.y + 0.44;   // 编队南移，避免兵器尖越过北墙顶
    for (let i = 0; i < grp.kinds.length; i++) {
      const k = gi++;
      const col = k % 4, row = Math.floor(k / 4);
      const [ax, ay] = proj(bx0 + col * 0.16 + ox, by0 + row * 0.15 + oy);
      drawSoldier(ax, ay, T / 95, grp.kinds[i]);
    }
    const last = gi - 1;
    const [lx, ly] = proj(bx0 + (last % 4) * 0.16 + 0.12 + ox, by0 + Math.floor(last / 4) * 0.15 + oy);
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = grp.enemy ? '#a03024' : '#2c4f84';
    ctx.fillText(String(grp.count) + (grp.enemy && grp.type ? '·' + TYPE_CN[grp.type][0] : ''), lx, ly);
  }
  // 主帅立于阵前中央：最后绘制，保证同格有敌军时也不被盖住
  if (S.commander && typeof drawCommander === 'function' && r === pm && (pm.area || 1) === 1 && armyTotal() > 0) {
    let ox = 0, oy = 0;
    const wa = anims.find(a => a.kind === 'walk-player');
    if (wa) [ox, oy] = walkOffset(wa);
    const [gx, gy] = psp
      ? proj(psp.x + ox, psp.y + 0.42 + oy)
      : proj(r.x + 0.5 + ox, r.y + 0.8 + oy);
    drawCommander(gx, gy, T / 95 * 1.15, S.commander);
  }
}

/* 大房间玩家军团：按立足点深度独立绘制（drawMidMap 以立足点 y 排序插入），
 * 避免被南侧格地板盖住下半编队 */
function drawMergedPlayerArmy(pm, psp) {
  const p = S.player;
  let ox = 0, oy = 0;
  const wa = anims.find(a => a.kind === 'walk-player');
  if (wa) [ox, oy] = walkOffset(wa);
  const total = armyTotal(), MAX = 12;
  const kinds = [];
  for (const t of UNIT_TYPES) {
    const n = total <= MAX ? p[t] : Math.round(MAX * p[t] / total);
    for (let i = 0; i < n; i++) kinds.push(t);
  }
  // 编队锚点：不贴组内北墙根（贴墙会让士兵头顶/枪尖越过北墙顶缘，像墙被吃掉一块）
  const northEdge = Math.min(...groupCells(pm).map(c => c.y));
  const bx0 = psp.x - 0.24, by0 = Math.max(psp.y - 0.16, northEdge + 0.45);
  kinds.forEach((k, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const [ax, ay] = proj(bx0 + col * 0.16 + ox, by0 + row * 0.15 + oy);
    drawSoldier(ax, ay, T / 95, k);
  });
  const last = kinds.length - 1;
  const [lx, ly] = proj(bx0 + (last % 4) * 0.16 + 0.12 + ox, by0 + Math.floor(last / 4) * 0.15 + oy);
  ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
  ctx.fillStyle = '#2c4f84';
  ctx.fillText(String(total), lx, ly);
  if (S.commander && typeof drawCommander === 'function') {
    // 主帅锚点不越出大房间南缘（否则会骑到南墙/房间描边上）
    const southEdge = Math.max(...groupCells(pm).map(c => c.y)) + 1;
    const cy = Math.min(psp.y + 0.42, southEdge - 0.14);
    const [gx, gy] = proj(psp.x + ox, cy + oy);
    drawCommander(gx, gy, T / 95 * 1.15, S.commander);
  }
}

function drawMidMap() {
  setCamera();
  // 战斗震屏：碰撞阶段给相机加抖动
  const clash = anims.find(a => a.kind === 'clash');
  if (clash) {
    const ct = (nowMs() - clash.start) / clash.dur;
    if (ct > 0.4 && ct < 0.85) {
      OX += (Math.random() - 0.5) * 6;
      OY += (Math.random() - 0.5) * 4;
    }
  }
  // 炸弹爆点震屏（落地到爆烟散尽）
  const bb = anims.find(a => a.kind === 'bomb' && a.big);
  if (bb) {
    const bt = (nowMs() - bb.start) / bb.dur;
    if (bt > 0.82 && bt < 1) {
      OX += (Math.random() - 0.5) * 7;
      OY += (Math.random() - 0.5) * 5;
    }
  }
  const p = S.player;
  const distP = bfsDist(p.x, p.y);
  const known = (r) => distP[idx(r.x, r.y)] <= CONFIG.VISION || S.explored.has(idx(r.x, r.y));

  // 淡色星空背景：地图外区域（相机不夹边，与雾区柔和衔接）
  if (ctx.createLinearGradient) {
    const bg = ctx.createLinearGradient(0, 0, 0, VH);
    bg.addColorStop(0, '#eaeef8'); bg.addColorStop(0.55, '#dee4f3'); bg.addColorStop(1, '#ccd4e9');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, VW, VH);
    let s = 20260726;
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 150; i++) {
      const x = rnd() * VW, y = rnd() * VH, r = 0.5 + rnd() * 1.3;
      ctx.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.55})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // 少量亮星带十字星芒
    for (let i = 0; i < 10; i++) {
      const x = rnd() * VW, y = rnd() * VH, r = 2.5 + rnd() * 2;
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
      ctx.stroke();
    }
  }

  const items = [];
  for (const r of S.rooms) {
    const floorKey = r.y * PROJ_DY * T;
    const midKey = (r.y + 0.5) * PROJ_DY * T;
    items.push({ key: floorKey, fn: () => drawFloor(r) });
    items.push({ key: floorKey + 0.001 * T, fn: () => drawHighlight(r) });
    // 大房间整组腐烂：主格统一画"一整条跨房大裂缝"，插在最南成员格地板之后
    {
      const m = masterRoom(r);
      if (m === r && m.area > 1 && roomTier(m.life) >= 1) {
        const maxY = Math.max(...groupCells(m).map(c => c.y));
        items.push({ key: (maxY + 0.01) * PROJ_DY * T, fn: () => drawGroupRot(m, roomTier(m.life)) });
      }
    }
    if (!r.edges.n) items.push({ key: floorKey + 0.02 * T, fn: () => {
      // 组内边永不画墙（状态异常时 edges 可能被误关，墙会浮在连续地板上）
      if (inMap(r.x, r.y - 1) && !room(r.x, r.y - 1).collapsed && masterRoom(room(r.x, r.y - 1)) === masterRoom(r)) return;
      const A = proj(r.x, r.y), B = proj(r.x + 1, r.y);
      const key = edgeKey(r.x, r.y, r.x, r.y - 1);
      if (anims.some(a2 => a2.holdEdge === key)) return;   // 升墙动画期间静态墙抑制（先走后墙）
      if (r.y > 0 && S.brokenEdges.has(key)) { drawRubble(A, B, idx(r.x, r.y)); return; }
      // 大房间同侧连续墙：由最西格统一画成整段（消除格界接缝），其余格跳过
      const m = masterRoom(r);
      if (m.area > 1) {
        if (inMap(r.x - 1, r.y) && masterRoom(room(r.x - 1, r.y)) === m && !room(r.x - 1, r.y).edges.n) return;
        let len = 1;
        while (inMap(r.x + len, r.y) && masterRoom(room(r.x + len, r.y)) === m && !room(r.x + len, r.y).edges.n) len++;
        drawWall3D(A, proj(r.x + len, r.y), [PROJ_DX * T * WALL_T, PROJ_DY * T * WALL_T]);
        return;
      }
      drawWall3D(A, B, [PROJ_DX * T * WALL_T, PROJ_DY * T * WALL_T]);
    } });
    if (!r.edges.w) {
      // 整段长度在入队时预计算：key 以段落最南格排序——整段墙必须画在组内所有格地板之后，
      // 否则竖向合并房南段墙面会被后画的南侧格地板盖住（左/右边界尤其明显）
      const mw = masterRoom(r);
      let wLen = 1, wFirst = true;
      if (mw.area > 1) {
        if (inMap(r.x, r.y - 1) && masterRoom(room(r.x, r.y - 1)) === mw && !room(r.x, r.y - 1).edges.w) wFirst = false;
        else while (inMap(r.x, r.y + wLen) && masterRoom(room(r.x, r.y + wLen)) === mw && !room(r.x, r.y + wLen).edges.w) wLen++;
      }
      items.push({ key: (r.y + wLen - 0.5) * PROJ_DY * T - 0.02 * T, fn: () => {
        // 组内边永不画墙（同北墙守卫）
        if (inMap(r.x - 1, r.y) && !room(r.x - 1, r.y).collapsed && masterRoom(room(r.x - 1, r.y)) === masterRoom(r)) return;
        const A = proj(r.x, r.y), B = proj(r.x, r.y + 1);
        const key = edgeKey(r.x, r.y, r.x - 1, r.y);
        if (anims.some(a2 => a2.holdEdge === key)) return;   // 升墙动画期间静态墙抑制（先走后墙）
        if (r.x > 0 && S.brokenEdges.has(key)) { drawRubble(A, B, idx(r.x, r.y) + 3); return; }
        // 大房间同侧连续墙：由最北格统一画成整段，其余格跳过
        if (mw.area > 1) {
          if (!wFirst) return;
          drawWall3D(A, proj(r.x, r.y + wLen), [WALL_T * T, 0]);
          return;
        }
        drawWall3D(A, B, [WALL_T * T, 0]);
      } });
    }
    // 纱帘：从桥面垂到地面的分割面，画在内容物之前（衬在兵后，分割而不遮挡）
    if (r.partition) items.push({ key: midKey - 0.01 * T, fn: () => {
      const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
            C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
      drawPartitionCurtain(A, B, C, D, r.partition);
    } });
    // 未探索房间不画内容物（标记/士兵），防止迷雾下透出剪影泄密
    items.push({ key: midKey + 0.001 * r.x, fn: () => { if (known(r)) drawContents(r, distP); } });
    // 中央隔断廊桥：高架横跨房间顶部，画在内容物之后，形成"桥上兵下"的高度差
    // （仅不可见房间走这里——随后会被迷雾柔化；可见房间在迷雾之后 crisp 重画）
    if (r.partition) items.push({ key: midKey + 0.45 * T, fn: () => {
      if (distP[idx(r.x, r.y)] <= CONFIG.VISION) return;
      const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
            C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
      drawPartition(A, B, C, D, r.partition);
    } });
    if (r.y === CONFIG.H - 1 && !r.edges.s) items.push({ key: (r.y + 1) * PROJ_DY * T + 0.02 * T, fn: () => {
      const A = proj(r.x, r.y + 1), B = proj(r.x + 1, r.y + 1);
      // 边界墙同样整段化（横向合并房）
      const m = masterRoom(r);
      if (m.area > 1) {
        if (inMap(r.x - 1, r.y) && masterRoom(room(r.x - 1, r.y)) === m && !room(r.x - 1, r.y).edges.s) return;
        let len = 1;
        while (inMap(r.x + len, r.y) && masterRoom(room(r.x + len, r.y)) === m && !room(r.x + len, r.y).edges.s) len++;
        drawWall3D(A, proj(r.x + len, r.y + 1), [-PROJ_DX * T * WALL_T, -PROJ_DY * T * WALL_T]);
        return;
      }
      drawWall3D(A, B, [-PROJ_DX * T * WALL_T, -PROJ_DY * T * WALL_T]);
    } });
    if (r.x === CONFIG.W - 1 && !r.edges.e) {
      // 同西墙：key 以段落最南格排序，防止南段被后画地板盖住
      const me = masterRoom(r);
      let eLen = 1, eFirst = true;
      if (me.area > 1) {
        if (inMap(r.x, r.y - 1) && masterRoom(room(r.x, r.y - 1)) === me && !room(r.x, r.y - 1).edges.e) eFirst = false;
        else while (inMap(r.x, r.y + eLen) && masterRoom(room(r.x, r.y + eLen)) === me && !room(r.x, r.y + eLen).edges.e) eLen++;
      }
      items.push({ key: (r.y + eLen - 0.5) * PROJ_DY * T + 0.03 * T, fn: () => {
        const A = proj(r.x + 1, r.y), B = proj(r.x + 1, r.y + 1);
        if (me.area > 1) {
          if (!eFirst) return;
          drawWall3D(A, proj(r.x + 1, r.y + eLen), [-WALL_T * T, 0]);
          return;
        }
        drawWall3D(A, B, [-WALL_T * T, 0]);
      } });
    }
  }
  // 大房间玩家军团：按立足点深度插入（避免被南侧格地板盖住下半编队）
  {
    const pm = masterRoom(room(p.x, p.y));
    if (pm.area > 1 && armyTotal() > 0 && known(pm)) {
      const psp = groupStandPoint(pm);
      items.push({ key: (psp.y + 0.4) * PROJ_DY * T, fn: () => drawMergedPlayerArmy(pm, psp) });
    }
  }
  items.sort((a, b) => a.key - b.key);
  for (const it of items) it.fn();

  // ★ 三级战争迷雾：可见=清晰 / 已探索=轻压暗 / 未探索=奶白薄雾（朦胧）
  for (const r of S.rooms) {
    if (distP[idx(r.x, r.y)] <= CONFIG.VISION) S.explored.add(idx(r.x, r.y));
  }
  for (const r of S.rooms) {
    if (r.collapsed) continue;
    const id = idx(r.x, r.y);
    if (distP[id] <= CONFIG.VISION) continue;
    const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
          C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
    poly([A, B, C, D], S.explored.has(id)
      ? `rgba(94,84,70,${CONFIG.FOG_ALPHA})`
      : 'rgba(228,230,242,.62)');
  }

  // 建造墙壁·分房流程覆盖层（徽标/条带/落墙点/两侧着色），迷雾之后 crisp 绘制
  drawSplitFlow();

  // 可见房间的隔断廊桥：在迷雾之后 crisp 重画，拱顶探入身后雾区也保持清晰
  for (const r of S.rooms) {
    if (!r.partition || r.collapsed) continue;
    if (distP[idx(r.x, r.y)] > CONFIG.VISION) continue;
    const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
          C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
    drawPartition(A, B, C, D, r.partition);
  }

  // 视野边缘柔光晕影，让亮区到雾区的过渡更朦胧
  if (ctx.createRadialGradient) {
    const [cxp, cyp] = proj(p.x + 0.5, p.y + 0.5);
    const vg = ctx.createRadialGradient(cxp, cyp, T * 1.7, cxp, cyp, T * 3.2);
    vg.addColorStop(0, 'rgba(228,230,242,0)');
    vg.addColorStop(1, 'rgba(228,230,242,.3)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
  }

  // ★ 大本营狼烟：方位是公开情报（开局日志已通报坐标）——隔迷雾始终可见，
  //   只给"在哪里"，不露驻军/房间细节；可见时由 drawContents 画实体，不重复
  if (S.basePos && inMap(S.basePos.x, S.basePos.y)) {
    const br = room(S.basePos.x, S.basePos.y);
    if (!br.collapsed && distP[idx(br.x, br.y)] > CONFIG.VISION) {
      const [bx, by] = proj(br.x + 0.5, br.y + 0.18);
      ctx.save();
      ctx.globalAlpha = 0.85;
      drawIcon(bx, by - 2, T / 62, 'base');
      ctx.restore();
      // 狼烟：灰烟袅袅上升（随风微摆，循环动画）
      const ph0 = nowMs() / 900;
      ctx.fillStyle = 'rgba(120,112,105,.45)';
      for (let i = 0; i < 3; i++) {
        const ph = (ph0 + i * 0.7) % 2.1;
        ctx.beginPath();
        ctx.arc(bx + Math.sin(ph * 2.4 + i * 1.7) * 3 - ph * 2, by - 15 - ph * 9, 2 + ph * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(240,230,215,.8)';
      ctx.strokeText('大本营', bx, by + 16);
      ctx.fillStyle = '#7a2a20';
      ctx.fillText('大本营', bx, by + 16);
    }
  }
}

/* 左上角小地图：已探索布局 + 设施标记（不显示敌军），仅中层显示 */
function drawMinimap() {
  const el = $('#minimap');
  if (!el || !el.getContext) return;
  if (el.classList) el.classList.remove('hidden');
  const c = el.getContext('2d');
  if (!c || !c.fillRect) return;
  if (S.layer === 'upper' && S.upper) return drawSkyMinimap(el, c);
  if (S.layer === 'lower' && S.lower) return drawAbyssMinimap(el, c);
  if (S.layer !== 'mid') { if (el.classList) el.classList.add('hidden'); return; }
  const on = true;
  const W = el.width || 210, H = el.height || 180;
  c.clearRect(0, 0, W, H);
  const cs = Math.min((W - 16) / CONFIG.W, (H - 16) / CONFIG.H);
  const px = (x) => (W - cs * CONFIG.W) / 2 + x * cs;
  const py = (y) => (H - cs * CONFIG.H) / 2 + y * cs;
  const p = S.player;
  const distP = bfsDist(p.x, p.y);
  for (const r of S.rooms) {
    const id = idx(r.x, r.y);
    const vis = distP[id] <= CONFIG.VISION;
    const known = vis || S.explored.has(id);
    c.fillStyle = !known ? '#c6cbde' : vis ? '#f8eed6' : '#a89a80';
    c.fillRect(px(r.x) + 0.5, py(r.y) + 0.5, cs - 1, cs - 1);
    if (!known) {
      // 天恩·藏宝图：资源房/商店提前在迷雾区标空心点（只给方位，不露细节）
      if (S.skyChart && (r.resource || r.shop) && !r.collapsed) {
        c.strokeStyle = r.shop ? 'rgba(201,106,42,.9)' : 'rgba(201,162,39,.9)'; c.lineWidth = 1.2;
        c.beginPath(); c.arc(px(r.x + 0.5), py(r.y + 0.5), cs * 0.16, 0, Math.PI * 2); c.stroke();
      }
      continue;
    }
    c.strokeStyle = 'rgba(110,90,60,.75)'; c.lineWidth = 1.5;
    c.beginPath();
    if (!r.edges.n) { c.moveTo(px(r.x), py(r.y)); c.lineTo(px(r.x + 1), py(r.y)); }
    if (!r.edges.s) { c.moveTo(px(r.x), py(r.y + 1)); c.lineTo(px(r.x + 1), py(r.y + 1)); }
    if (!r.edges.w) { c.moveTo(px(r.x), py(r.y)); c.lineTo(px(r.x), py(r.y + 1)); }
    if (!r.edges.e) { c.moveTo(px(r.x + 1), py(r.y)); c.lineTo(px(r.x + 1), py(r.y + 1)); }
    c.stroke();
    const dot = (color) => {
      c.fillStyle = color;
      c.beginPath(); c.arc(px(r.x + 0.5), py(r.y + 0.5), cs * 0.18, 0, Math.PI * 2); c.fill();
    };
    const ring = () => {
      c.strokeStyle = 'rgba(255,251,232,.85)'; c.lineWidth = 1;
      c.beginPath(); c.arc(px(r.x + 0.5), py(r.y + 0.5), cs * 0.3, 0, Math.PI * 2); c.stroke();
    };
    if (r.base) dot('#a03024');
    else if (r.shop) dot('#c96a2a');
    else if (r.portal) dot('#e8a33d');
    else if (r.crack) { dot('#3f6fb5'); ring(); }      // 层间入口加白环：已探索就常显醒目
    else if (r.tunnel) { dot('#4a3f5f'); ring(); }
    else if (r.resource) dot('#c9a227');
    if (S.retreat && S.retreat.x === r.x && S.retreat.y === r.y) dot('#6f97b0');
  }
  // 大本营方位是公开情报：未探索也在小地图常显（外圈白环衬底，雾区里也醒目）
  if (S.basePos) {
    const bx = px(S.basePos.x + 0.5), by = py(S.basePos.y + 0.5);
    c.fillStyle = '#a03024';
    c.beginPath(); c.arc(bx, by, cs * 0.18, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,251,232,.9)'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(bx, by, cs * 0.3, 0, Math.PI * 2); c.stroke();
  }
  // 可见敌军：红点（严格视野内才显示；白泽·先机：追兵全图标记）
  for (const e of S.enemies) {
    if (distP[idx(e.x, e.y)] > CONFIG.VISION && !(S.beaconDays > 0) && !(isCmdr('bai') && !e.guard)) continue;
    c.fillStyle = '#d03a2e';
    c.beginPath(); c.arc(px(e.x + 0.72), py(e.y + 0.72), Math.max(2, cs * 0.14), 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = '#2c4f84';
  c.beginPath(); c.arc(px(p.x + 0.5), py(p.y + 0.5), cs * 0.3, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#fffbe8'; c.lineWidth = 1.5;
  c.beginPath(); c.arc(px(p.x + 0.5), py(p.y + 0.5), cs * 0.3, 0, Math.PI * 2); c.stroke();
}

/* 上层小地图：浮岛分布 + 设施 + 可见范围内敌军（不显示范围外敌军） */
function drawSkyMinimap(el, c) {
  const U = S.upper;
  const W = el.width || 210, H = el.height || 180;
  c.clearRect(0, 0, W, H);
  let maxX = 1, maxY = 1;
  for (const i of U.islands) { maxX = Math.max(maxX, i.x); maxY = Math.max(maxY, i.y); }
  const cs = Math.min((W - 20) / maxX, (H - 20) / maxY);
  const px = (x) => 10 + x * cs, py = (y) => 10 + y * cs;
  const from = U.islands[U.playerIsl];
  const sight = 9 * (U.ferryBoost ? 1.5 : 1);
  for (const isl of U.islands) {
    const x = px(isl.x), y = py(isl.y);
    const big = isl.type !== 'normal';
    c.fillStyle = big ? '#c9a227' : isl.portal ? '#e8a33d' : '#7a9a5c';
    c.beginPath(); c.arc(x, y, big ? 5 : 4, 0, Math.PI * 2); c.fill();
    if (isl.crack) { c.fillStyle = '#3f6fb5'; c.beginPath(); c.arc(x - 5, y - 5, 2, 0, Math.PI * 2); c.fill(); }
    if (isl.tunnel) { c.fillStyle = '#4a3f5f'; c.beginPath(); c.arc(x + 5, y + 4, 2, 0, Math.PI * 2); c.fill(); }
    if (isl.treasure) { c.fillStyle = '#d9a441'; c.beginPath(); c.arc(x + 5, y - 5, 2, 0, Math.PI * 2); c.fill(); }
    if (isl.ferry !== 'alive') {
      c.strokeStyle = '#a04030'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(x - 3, y - 3); c.lineTo(x + 3, y + 3);
      c.moveTo(x + 3, y - 3); c.lineTo(x - 3, y + 3); c.stroke();
    }
    if (Math.hypot(from.x - isl.x, from.y - isl.y) <= sight || isCmdr('bai')) {   // 白泽·先机：敌军全图标记
      for (const e of U.enemies.filter(e => e.isl === isl.id)) {
        c.fillStyle = '#b03a2e';
        c.beginPath(); c.arc(x, y + 7, 2.5, 0, Math.PI * 2); c.fill();
      }
    }
    if (isl.id === U.playerIsl) {
      // 当前所在岛：蓝芯 + 白圈 + 外环
      c.fillStyle = '#2c4f84';
      c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fffbe8'; c.lineWidth = 1.8;
      c.beginPath(); c.arc(x, y, 6.5, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(255,251,232,.4)';
      c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.stroke();
    }
  }
}

/* 下层小地图：已探索平台与通道、部落/宝藏、当前位置（未探索只示轮廓） */
function drawAbyssMinimap(el, c) {
  const L = S.lower;
  const W = el.width || 210, H = el.height || 180;
  c.clearRect(0, 0, W, H);
  let maxX = 1, maxY = 1;
  for (const p of L.platforms) { maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  const cs = Math.min((W - 20) / maxX, (H - 20) / maxY);
  const px = (x) => 10 + x * cs, py = (y) => 10 + y * cs;
  for (const e of L.edges) {
    const a = L.platforms[e.a], b = L.platforms[e.b];
    if (!a.seen || !b.seen) continue;
    c.strokeStyle = e.broken ? 'rgba(150,110,180,.5)' : e.built ? 'rgba(150,116,235,.85)' : 'rgba(135,120,185,.6)';
    c.lineWidth = e.built ? 1.4 : 0.8;
    if (e.broken) c.setLineDash([3, 3]);
    c.beginPath(); c.moveTo(px(a.x), py(a.y)); c.lineTo(px(b.x), py(b.y)); c.stroke();
    c.setLineDash([]);
  }
  for (const p of L.platforms) {
    const x = px(p.x), y = py(p.y);
    c.fillStyle = p.seen ? '#c2bcd6' : 'rgba(120,110,150,.55)';
    c.beginPath(); c.arc(x, y, 3.2, 0, Math.PI * 2); c.fill();
    if ((p.seen || isCmdr('bai')) && p.tribe > 0) { c.fillStyle = '#b03a2e'; c.beginPath(); c.arc(x + 4, y - 4, 2.2, 0, Math.PI * 2); c.fill(); }
    if (L.rebels.some(r => r.plat === p.id)) {   // 叛军：左下暗红叉标
      c.strokeStyle = '#ff5040'; c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(x - 6, y + 3); c.lineTo(x - 2, y + 7);
      c.moveTo(x - 2, y + 3); c.lineTo(x - 6, y + 7);
      c.stroke();
    }
    if (p.seen && p.treasure) { c.fillStyle = '#d9a441'; c.beginPath(); c.arc(x - 4, y - 4, 2, 0, Math.PI * 2); c.fill(); }
    if (p.id === L.plat) {
      // 当前平台：亮芯 + 双圈
      c.fillStyle = '#cfe4ff';
      c.beginPath(); c.arc(x, y, 3.4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#9fc2e8'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(x, y, 5.8, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(159,194,232,.45)';
      c.beginPath(); c.arc(x, y, 8, 0, Math.PI * 2); c.stroke();
    }
  }
}

// 高频事件（mousemove）置脏合并：每帧最多重绘一次，无 rAF 的环境（测试桩）立即绘制
let drawQueued = false;
function queueDraw() {
  if (typeof requestAnimationFrame !== 'function') { drawMap(); return; }
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; drawMap(); });
}

function drawMap() {
  drawMinimap();
  if (!ctx || !ctx.clearRect) return;
  ctx.clearRect(0, 0, VW, VH);
  if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].draw) UI[S.layer].draw();
  else drawMidMap();
  // 动画（含层间转场遮盖）随每次绘制生效——否则同步 render 会闪一帧无遮盖的地图
  if (anims.length) drawAnims(nowMs());
  // 教学指引画在独立透明层（guidec），由 scenarios.js 的 rAF 循环驱动，不占地图重绘
  if (typeof drawGoalArrow === 'function') drawGoalArrow();   // 实战「当前目标」地图箭头
}

/* 屏幕坐标 → 中层房间（逆投影） */
function cellFromScreen(mx, my) {
  const y = (my - OY) / (PROJ_DY * T);
  const x = (mx - OX - y * PROJ_DX * T) / T;
  const cx = Math.floor(x), cy = Math.floor(y);
  return inMap(cx, cy) ? { x: cx, y: cy } : null;
}

function setupCanvas() {
  cv = $('#mapc');
  ctx = cv.getContext ? cv.getContext('2d') : null;
  fitCanvas();
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', () => { fitCanvas(); drawMap(); });
  }
  // 深渊余烬缓动：低频重绘（仅下层，空转开销可忽略）
  if (typeof setInterval === 'function') {
    const tick = setInterval(() => { if (S.layer === 'lower' && !S.over) drawMap(); }, 600);
    if (tick.unref) tick.unref();
  }
  if (!cv.addEventListener) return;
  // 上/下层自由视口：拖拽平移（超过 5px 算拖拽，不算点击）、滚轮缩放、双击回中
  let ucamDown = null, ucamDragged = false;
  cv.addEventListener('mousedown', (e) => {
    if (S.layer === 'mid' || S.over) return;
    ucamDown = [e.offsetX, e.offsetY]; ucamDragged = false;
  });
  cv.addEventListener('mousemove', (e) => {
    if (!ucamDown || S.layer === 'mid' || S.over) return;
    const dx = e.offsetX - ucamDown[0], dy = e.offsetY - ucamDown[1];
    if (!ucamDragged && Math.hypot(dx, dy) < 5) return;
    ucamDragged = true;
    UCAM.ox += dx; UCAM.oy += dy;
    ucamDown = [e.offsetX, e.offsetY];
    cv.style.cursor = 'grabbing';
    drawMap();
  });
  cv.addEventListener('mouseup', () => {
    ucamDown = null;
    if (cv.style) cv.style.cursor = '';
    setTimeout(() => { ucamDragged = false; }, 0);   // click 在 mouseup 后触发，先拦再放行
  });
  cv.addEventListener('dblclick', () => {
    if (S.layer === 'mid' || S.over) return;
    ucamReset(); drawMap();
  });
  cv.addEventListener('wheel', (e) => {
    if (S.layer === 'mid' || S.over) return;
    if (e.preventDefault) e.preventDefault();
    const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nk = Math.min(2.2, Math.max(0.45, UCAM.k * f));
    const f2 = nk / UCAM.k;
    // 以光标为中心缩放
    UCAM.ox = e.offsetX - (e.offsetX - UCAM.ox) * f2;
    UCAM.oy = e.offsetY - (e.offsetY - UCAM.oy) * f2;
    UCAM.k = nk;
    drawMap();
  }, { passive: false });
  cv.addEventListener('click', (e) => {
    if (S.over) return;
    if (ucamDragged) return;   // 刚拖完地图，这击是平移不是选择
    if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].click) { UI[S.layer].click(e.offsetX, e.offsetY); return; }
    const cell = cellFromScreen(e.offsetX, e.offsetY);
    if (S.layer === 'mid' && S.pendingCell === 'buildwall') { onBuildwallClick(e.offsetX, e.offsetY, cell); return; }
    if (cell) onCellClick(cell.x, cell.y);
  });
  cv.addEventListener('mousemove', (e) => {
    // 下层移动平台选落点时：跟踪悬停位置，预览接驳（game.js 的 unproj 由 lower.js 提供）
    if (S.layer === 'lower' && S.lower && typeof unproj === 'function'
      && S.pendingCell === 'space-move' && S.spaceSel && S.spaceSel.plat !== null) {
      S.lower.hoverPos = unproj(e.offsetX, e.offsetY);
      queueDraw();
      return;
    }
    // 下层交汇选通道时：跟踪悬停通道，预览交汇结果
    if (S.layer === 'lower' && S.lower && typeof nearestEdge === 'function'
      && S.pendingCell === 'space-cross') {
      S.lower.hoverEdge = nearestEdge(e.offsetX, e.offsetY);
      queueDraw();
      return;
    }
    // 下层筑路选目标时：跟踪悬停平台，预览新通道与穿台补连
    if (S.layer === 'lower' && S.lower && S.pendingCell === 'space-build') {
      let best = null, bd = Infinity;
      for (const q of S.lower.platforms) {
        const [qx, qy] = proj(q.x, q.y);
        const d = Math.hypot(e.offsetX - qx, e.offsetY - qy);
        if (d < bd) { bd = d; best = q; }
      }
      const from = lowerPlat(S.lower.plat);
      const hb = (best && bd < T * 0.6 && best.id !== S.lower.plat
        && platDist(from, best) <= ABYSS.SPACE_RANGE
        && !lowerConnected(S.lower.plat, best.id)) ? best.id : null;
      if (hb !== S.lower.hoverBuild) { S.lower.hoverBuild = hb; queueDraw(); }
      return;
    }
    if (S.layer === 'mid') {
      const cell = cellFromScreen(e.offsetX, e.offsetY);
      const changed = JSON.stringify(cell) !== JSON.stringify(S.hover);
      if (changed) { S.hover = cell; drawMap(); }
      if (S.over || S.pendingCell || S.pendingEdge || !cell || mapTipBlocked()) { mapTip(null); return; }
      const lines = tipLinesMid(cell);
      mapTip(lines.length ? lines.join('<br>') : null, e.clientX, e.clientY);
      return;
    }
    // 上/下层：最近设施悬停提示（选择模式下不弹，免得挡预览）
    if (S.over || S.pendingCell || mapTipBlocked()) { mapTip(null); return; }
    if (S.layer === 'upper' && S.upper) {
      let best = null, bd = Infinity;
      for (const isl of S.upper.islands) {
        const [cx2, cy2] = proj(isl.x, isl.y);
        const d = Math.hypot(e.offsetX - cx2, e.offsetY - cy2) / (T * 0.55);
        if (d < bd) { bd = d; best = isl; }
      }
      S.upper.hoverIsl = best && bd <= 1.3 ? best.id : null;
      mapTip(best && bd <= 1.3 ? tipLinesUpper(best).join('<br>') : null, e.clientX, e.clientY);
    } else if (S.layer === 'lower' && S.lower) {
      let best = null, bd = Infinity;
      for (const p of S.lower.platforms) {
        const [cx2, cy2] = proj(p.x, p.y);
        const d = Math.hypot(e.offsetX - cx2, e.offsetY - cy2) / (T * 0.5);
        if (d < bd) { bd = d; best = p; }
      }
      S.lower.hoverPlat = best && bd <= 1.2 ? best.id : null;
      mapTip(best && bd <= 1.2 ? tipLinesLower(best).join('<br>') : null, e.clientX, e.clientY);
    }
  });
}

/* ---------------- 悬停提示（#map-tip） ----------------
 * 地图图标越来越多，别让玩家猜——悬停显示图标功能说明。
 * 三层共用一个小卡片，跟随光标、靠边自动翻转。 */
/* 有模态卡（事件卡/教学卡/商店）打开时：悬停提示让位 */
function mapTipBlocked() {
  if (typeof document === 'undefined' || !document.getElementById) return false;
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) return true;   // 作用卡（明白了）期间同样让位
  if (document.getElementById('travel-event') || document.getElementById('scen-modal')) return true;
  const sm = document.getElementById('shop-modal');
  if (sm && sm.classList && !sm.classList.contains('hidden')) return true;
  return false;
}

function mapTip(html, cx, cy) {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  let el = document.getElementById('map-tip');
  if (!html) { if (el && el.remove) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'map-tip';
    document.body.appendChild(el);
  }
  if (el.innerHTML !== html) el.innerHTML = html;
  const w = 235, h = el.offsetHeight || 90;
  let x = cx + 16, y = cy + 12;
  if (typeof window !== 'undefined' && window.innerWidth && x + w > window.innerWidth - 8) x = cx - w - 12;
  if (typeof window !== 'undefined' && window.innerHeight && y + h > window.innerHeight - 8) y = cy - h - 10;
  el.style.left = x + 'px'; el.style.top = y + 'px';
}

function tipLinesMid(cell) {
  const r = room(cell.x, cell.y);
  const distP = bfsDist(S.player.x, S.player.y);
  const known = distP[idx(r.x, r.y)] <= CONFIG.VISION || S.explored.has(idx(r.x, r.y))
    || r.collapsed;   // 坍塌/焦土地块不盖迷雾（画面直接可见），提示同等可见
  if (!known) {
    // 雾区房间：内容物不剧透（与地图渲染同一规则）；大本营方位属公开情报除外
    return r.base ? [`<b>房间 (${r.x},${r.y})</b>`, `🏰 大本营：攻破即真结局（驻军 ${S.garrison}）`] : [];
  }
  const lines = [`<b>房间 (${r.x},${r.y})${masterRoom(r).area > 1 ? ` · 大房间⛶${masterRoom(r).area}` : ''}</b>`];
  if (r.base) lines.push(`🏰 大本营：攻破即真结局（驻军 ${S.garrison}）`);
  if (r.shop) lines.push('🏪 商店：木材购物 · 失落币汇兑（4 币 = 12 木）');
  if (r.sealed) lines.push('🔒 密封宝藏房：破墙才能进入拿宝藏');
  else if (r.resource) lines.push('💰 资源房：挖宝（2 AP）得木材/宝藏');
  if (r.crack) lines.push(`🌀 ${r.crack} 级裂缝：上行携带 ${(r.crack + 1) * 20}% 兵力（失散喂下层），回中层免费`);
  if (r.tunnel) lines.push(`🕳️ 暗黑甬道：进入下层（全局限 ${3 - S.tunnelsUsed} 次）`);
  if (S.retreat && S.retreat.x === r.x && S.retreat.y === r.y) lines.push('🏳️ 撤退点：在此撤退，全身而退');
  if (r.camp) lines.push('⛺ 营寨：追兵须先花一天破营；半径 5 格诱饵');
  if (r.caltrop) lines.push('✖️ 拒马桩：挡下一支追兵一天（一次性）');
  if (masterRoom(r).life > CONFIG.SAFE_LIFE)
    lines.push(`🛡️ 安全房（生命 >${CONFIG.SAFE_LIFE}）：追兵徘徊不前；驻扎日耗递增，连续 ${CONFIG.SAFE_FREE_DAYS} 天后每日另收行动点税`);
  if (r.partition) lines.push(`🌉 隔断廊桥：敌军无法${r.partition === 'h' ? '南北' : '东西'}向穿行`);
  if (r.scorched) lines.push('🔥 焦土：永不重建、不可通行');
  else if (r.collapsed) lines.push('💥 坍塌：不日将自行重建');
  if (r.x === S.player.x && r.y === S.player.y) lines.push('🤴 你的军队在此');
  for (const e of enemiesAt(r.x, r.y))
    lines.push(`⚔️ 追兵（${TYPE_CN[e.type]} ×${e.size}）${e.guard ? ' · 守卫' : ''}`);
  // 只有实质内容的房间才弹（设施图标/敌军/玩家/废墟焦土）——空房间不打扰
  return lines.length > 1 ? lines : [];
}

function tipLinesUpper(isl) {
  const U = S.upper;
  const lines = [`<b>浮岛 #${isl.id}</b>`];
  if (isl.type === 'dragoon') lines.push(`🐉 龙骑士岛：3 失落币/人（剩 ${isl.stock}）`);
  if (isl.type === 'bomber') lines.push(`💣 投弹手岛：3 失落币/人（剩 ${isl.stock}）`);
  if (isl.type === 'normal') lines.push(`⚔️ 普通岛：雇佣剑客/盾兵（2 失落币/人，各剩 ${isl.mercStock}）`);
  if (isl.treasure) lines.push('💰 矿藏岛：挖掘（2 AP）得失落币 + 宝藏');
  if (isl.boon) lines.push(`🎁 天恩·${skyBoon(isl.boon).name}：${skyBoon(isl.boon).desc}（领取一次性生效）`);
  if (isl.crack) lines.push(`🌀 ${isl.crack} 级裂缝：回中层（免费全带）`);
  if (isl.tunnel) lines.push('🕳️ 暗黑甬道：进入下层');
  lines.push(isl.ferry === 'alive' ? '⛵ 摆渡人健在：可引渡' : '⚓ 摆渡人已死：岛锚定瘫痪');
  for (const e of skyEnemiesAt(isl.id)) lines.push(`⚔️ 追兵（${TYPE_CN[e.type]} ×${e.size}）`);
  if (isl.id === U.playerIsl) lines.push('🤴 你的军队在此');
  return lines;
}

function tipLinesLower(p) {
  const L = S.lower;
  const lines = [`<b>平台 #${p.id}</b>`];
  if (p.tribe > 0) lines.push(`👹 部落（${p.tribe}）：征服（2 AP）可得 ${p.reward} 部落兵`);
  if (p.treasure) lines.push('💰 宝藏：挖掘（2 AP）');
  if (p.wisp) lines.push(`🔥 游荡魂火 ×${p.wisp}：到达即收编`);
  if (p.echo) lines.push('🪞 回声试炼台：战胜镜像（30 魂）→ 魂上限 +10、怨气 -10');
  const rbs = L.rebels.filter(r => r.plat === p.id);
  if (rbs.length) lines.push(`😈 叛军 ×${rbs.reduce((s2, r) => s2 + r.size, 0)}：每日壮大，战胜可招安（+50%）或镇压（怨气 -5）`);
  if (!p.tribe && !p.treasure && !p.wisp && !p.echo && !rbs.length)
    lines.push(p.rested ? '⬜ 空台（已休整过）' : '⬜ 空台：可休整（1 AP，怨气 -6）· 空间构筑材料');
  if (p.id === L.plat) lines.push('🤴 怨魂军团在此');
  return lines;
}

function onCellClick(x, y) {
  if (S.over) return;
  if (typeof scenGateCell === 'function' && !scenGateCell(x, y)) return;   // 教学引导：只放行目标格
  const p = S.player;
  if (S.pendingCell === 'strike') {
    S.pendingCell = null;
    const dist = Math.abs(x - p.x) + Math.abs(y - p.y);
    if (dist > 2) { log('超出远程打击范围（2 格）。', 'bad'); render(); return; }
    if (!enemiesAt(x, y).length) { log('那里没有敌军。', 'bad'); render(); return; }
    if (S.freeStrike > 0) { S.freeStrike--; log('【破军】免费远程打击。', 'good'); }
    else if (!spend(1)) { render(); return; }
    rangedStrike(x, y);
    render();
    return;
  }
  if (S.pendingCell === 'bomb') {
    S.pendingCell = null;
    const dist = Math.abs(x - p.x) + Math.abs(y - p.y);
    const t = room(x, y);
    if (dist > 2) { log('炸弹够不到那里（仅限 2 格以内）。', 'bad'); render(); return; }
    if (t.base) {
      // 围城流：炸弹炸不动城墙，但能消耗驻军——下限 30，总攻终究要人来打
      if (S.garrison <= 30) { log('大本营守军已到强弩之末（30），再炸也炸不出更低的了——剩下的路要真刀真枪打进去。', 'bad'); render(); return; }
      if (!spend(1)) { render(); return; }
      S.bombs--;
      const detBase = () => {
        S.garrison = Math.max(30, S.garrison - 10);
        pushFx(x + 0.5, y + 0.5, 'boom', '', 750);
        log(`炸弹在大本营城头炸开：驻军 -10（现 ${S.garrison}）。围城消耗战的号角吹响了。`, 'good');
        render();
      };
      if (typeof requestAnimationFrame === 'function') {
        pushAnim({ kind: 'bomb', big: true, fx: p.x + 0.5, fy: p.y + 0.5, tx: x + 0.5, ty: y + 0.5,
                   dur: 850, at: 0.82, onAt: detBase });
        startAnims();
      } else detBase();
      render();
      return;
    }
    if (t.scorched) { log('那里已是焦土，寸草不生。', 'bad'); render(); return; }
    if (t.collapsed) { log('那里已是坍塌空地（不日将自行重建），不必浪费炸药。', 'bad'); render(); return; }
    if (!spend(1)) { render(); return; }
    S.bombs--;
    const detonate = () => {
      pushFx(x + 0.5, y + 0.5, 'boom', '', 750);
      if (x === p.x && y === p.y) log('你在自己脚下引爆炸弹——这是焦土之策！', 'bad');
      scorchRoom(t, '（炸弹）');
      render();
    };
    if (typeof requestAnimationFrame === 'function') {
      // 丢炸弹：从我军阵地抛物线掷向目标房间，落地瞬间引爆
      pushAnim({ kind: 'bomb', big: true, fx: p.x + 0.5, fy: p.y + 0.5, tx: x + 0.5, ty: y + 0.5,
                 dur: 850, at: 0.82, onAt: detonate });
      startAnims();
    } else detonate();   // 无动画环境（测试桩）直接结算
    render();            // 先刷新行动点/库存等 UI，房间在落地瞬间坍塌
    return;
  }
  const grp = playerGroup();
  const inGrp = grp.some(c => c.x === x && c.y === y);
  const adjacent = !inGrp && grp.some(c => Math.abs(x - c.x) + Math.abs(y - c.y) === 1);
  // 疾风 Lv3：免费移动可跨 2 格（缩地瞬移到已探索房间）
  const distC = Math.abs(x - p.x) + Math.abs(y - p.y);
  if (distC === 2 && isCmdr('bai') && S.skills.a >= 3 && S.freeMoves > 0
    && !room(x, y).collapsed && S.explored.has(idx(x, y))) {
    S.freeMoves--;
    const sp0 = groupStandPoint(masterRoom(room(p.x, p.y)));
    const sp1 = groupStandPoint(masterRoom(room(x, y)));
    pushAnim({ kind: 'walk-player', fx: sp0.x, fy: sp0.y, x: sp1.x, y: sp1.y, dur: 450 });
    startAnims();
    p.x = x; p.y = y; S.selected = room(x, y);
    log(`【疾风·缩地】缩地成寸，瞬移至 (${x},${y})。`, 'good');
    resolveRoomBattles();
    render();
    return;
  }
  if (S.pendingEdge && adjacent) { applyEdgeAction(x, y); return; }
  if (adjacent) { moveTo(x, y); return; }
  if (inGrp) { log('你们已在这个大房间里。'); render(); return; }
  S.selected = room(x, y);
  render();
}

/* ---------------- 层 UI 注册表 ---------------- */
const UI = {};
UI.mid = {
  name: '中层 · 大地之殇',
  buttons: [
    ['train-atk', '训练·攻击 (1)'], ['train-def', '训练·防御 (1)'],
    ['rest', '休息 (1)'],
    ['recruit-sword', '招募剑客 (2)'], ['recruit-shield', '招募盾兵 (2)'],
    ['dig', '挖宝 (2)'],
    ['shop-open', '光顾商店 (0)'],
    ['build-wall', '建造墙壁 (1+5木)'],
    ['build-part-h', '建造·隔断·横 (1+5木)'], ['build-part-v', '建造·隔断·纵 (1+5木)'],
    ['break-wall', '破坏墙壁 (1)'], ['use-bomb', '使用炸弹 (1)'],
    ['strike', '远程打击 (1)'],
    ['camp', '结营扎寨 (1)'],
    ['disband', '遣散换点 (0)'],
    ['use-crack', '进入裂缝 (1)'],
    ['use-tunnel', '进入暗黑甬道 (1)'],
    ['retreat', '撤退 · 全身而退'],
  ],
  can(act) {
    const p = S.player, r = room(p.x, p.y), grp = playerGroup();
    switch (act) {
      case 'dig': return grp.some(c => c.resource);
      case 'shop-open': return grp.some(c => c.shop);
      case 'shop-bomb': return r.shop && r.shopStock.bomb > 0 && S.wood >= 8;
      case 'shop-treasure': return r.shop && r.shopStock.treasure > 0 && S.wood >= 15;
      case 'shop-skill': return r.shop && S.wood >= 20 + 5 * (S.skillShopBought || 0);
      case 'retreat': return S.retreat && p.x === S.retreat.x && p.y === S.retreat.y;
      case 'use-crack': return DEBUG_LAYERS || grp.some(c => c.crack > 0);
      case 'use-tunnel': return (DEBUG_LAYERS || grp.some(c => c.tunnel)) && S.tunnelsUsed < 3;
      case 'build-part-h': case 'build-part-v':
        return !r.partition && !r.collapsed && !r.base;
      case 'use-bomb': return S.bombs > 0;
      // 遣散换点 = 超编急救阀：仅超编时可用（10 兵换 1 AP 账面必亏，不该当常规选项）
      case 'disband': return armyTotal() > roomCap(masterRoom(r));
      case 'strike': return (p.dragoon > 0 || p.bomber > 0)
        && S.enemies.some(e => Math.abs(e.x - p.x) + Math.abs(e.y - p.y) <= 2);
      default: return true;
    }
  },
  objective() {
    if (S.day < CONFIG.RETREAT_DAY)
      return `目标：躲避追兵、壮大军力。第 ${CONFIG.RETREAT_DAY} 天将出现撤退点（全身而退），或直取大本营 (${S.basePos.x},${S.basePos.y})（王国之子，驻军 ${S.garrison}）。🌀裂缝可通往上层，🕳️甬道通往下层（剩 ${3 - S.tunnelsUsed} 次）。`;
    return `目标：前往撤退点 (${S.retreat ? S.retreat.x + ',' + S.retreat.y : '?'}) 全身而退，或攻打大本营 (${S.basePos.x},${S.basePos.y})（王国之子，驻军 ${S.garrison}）。`;
  },
  info() {
    const sel = S.selected || room(S.player.x, S.player.y);
    const m = masterRoom(sel);   // 合并组信息按主房展示
    const tags = [];
    if (sel.base) tags.push('大本营');
    if (sel.shop) tags.push(`🏪商店（木购：炸弹 8/宝藏 15/技能点 20；汇兑：4 失落币 = 12 木）`);
    if (sel.resource && !sel.sealed) tags.push('💰资源房');
    if (sel.sealed) tags.push('🔒密封宝藏房（破墙进入）');
    if (sel.shortcut) tags.push('⚡捷径邻接（破墙大幅缩短行军）');
    if (sel.camp) tags.push('营寨');
    if (sel.caltrop) tags.push('拒马桩');
    if (sel.partition) tags.push(sel.partition === 'h' ? '隔断·横（挡敌军南北穿行）' : '隔断·纵（挡敌军东西穿行）');
    if (m.life > CONFIG.SAFE_LIFE) tags.push('安全房');
    if (m.area > 1) tags.push(`⛶ 大房间（${m.area} 格，容量加成，适合会战）`);
    if (sel.collapsed && sel.scorched) tags.push('🔥焦土（永不重建，永不可通行）');
    else if (sel.collapsed) tags.push(`空地（${sel.respawn} 天后重建）`);
    if (!sel.collapsed && !sel.base && roomTier(m.life) === 3)
      tags.push('⚠️危房（低生命，可诱发坍塌/即将合并）');
    if (sel.crack) tags.push(`${sel.crack} 级裂缝`);
    if (sel.portal) tags.push('传送阵');
    if (sel.tunnel) tags.push('暗黑甬道');
    if (S.retreat && S.retreat.x === sel.x && S.retreat.y === sel.y) tags.push('撤退点');
    // 门数：合并组统计全组外轮廓上的开口
    const doorCells = m.area > 1 ? groupCells(m) : [sel];
    const doorDirs = [];
    for (const c of doorCells)
      for (const [k, v] of Object.entries(c.edges))
        if (v) doorDirs.push({ n: '北', e: '东', s: '南', w: '西' }[k]);
    const doors = doorDirs.join('、') || '无';
    const doorCount = doorDirs.length;
    const areaTxt = sel.collapsed ? '—' : TIER_NAME[roomTier(m.life)];
    let hint = '';
    if (sel.sealed) hint = '<br><span style="color:#c9a227;">⚠ 密封房：必须从邻室破墙进入！内有宝藏。</span>';
    else if (sel.shortcut) hint = '<br><span style="color:#d9a441;">⚡ 捷径：相邻墙壁打破可大幅缩短行军。</span>';
    return `坐标 (${sel.x},${sel.y})　${tags.length ? tags.join(' · ') : '<span class="dim">普通房间</span>'}<br>` +
      `生命力 <b>${sel.collapsed ? 0 : m.life}</b> / ${CONFIG.LIFE_MAX}　状态 ${areaTxt}　容量 ${roomCap(sel)}　门数 ${doorCount}<br>` +
      `门：${doors}${hint}`;
  },
};

/* ---------------- 中层商店弹窗（元气骑士风） ---------------- */
const SHOP_ITEMS = [
  { key: 'bomb', name: '炸弹', price: 8, desc: '掷向 2 格内任意房间：整房化为焦土（永不重建、不可通行），房内敌军活埋' },
  { key: 'treasure', name: '神秘宝藏', price: 15, desc: '商人也不知底细的货色——随机获得一件宝藏' },
  { key: 'skill', name: '兵法心得', price: 20, desc: '一卷行军纪要：统帅技能点 +1' },
  { key: 'promote', name: '点将令', price: 15, desc: '点拔 10 名同兵种（取人数最多者）为精锐：战力 ×1.4，不占容量' },
  { key: 'torch', name: '火把·侦察', price: 6, desc: '照亮四周：以你为中心半径 2 格的迷雾立刻散去' },
  { key: 'march', name: '急行军令', price: 8, desc: '今日余下 2 次移动不耗行动点——被追兵咬住时的救命索' },
  { key: 'caltrop', name: '拒马桩', price: 5, desc: '立在你所在的房间：下一支进犯的追兵被挡下一天（一次性）' },
  { key: 'woodpack', name: '木料包', price: 4, cur: 'gold', unlim: true, desc: '汇兑：4 失落币换 12 木材——上层挣的钱，中层也能花' },
  { key: 'sellwood', name: '木料收购', price: 12, gain: 'gold', unlim: true, desc: '收购：12 木材换 3 失落币——囤木的出路（商人赚差价）' },
];
function drawShopItemIcon(cvEl, key) {
  const c = cvEl.getContext('2d');
  c.clearRect(0, 0, cvEl.width, cvEl.height);
  const px = cvEl.width / 2, py = cvEl.height / 2 + 6;
  // 木台座
  c.fillStyle = '#b08a58'; c.fillRect(px - 22, py + 8, 44, 6);
  c.fillStyle = '#8a6a42'; c.fillRect(px - 18, py + 14, 36, 4);
  c.fillStyle = 'rgba(60,40,15,.2)';
  c.beginPath(); c.ellipse(px, py + 8, 16, 3, 0, 0, Math.PI * 2); c.fill();
  if (key === 'bomb') {
    c.fillStyle = '#3a3a44';
    c.beginPath(); c.arc(px, py - 2, 11, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,.3)';
    c.beginPath(); c.arc(px - 3.5, py - 5.5, 3.4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#c9a227'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(px + 6, py - 10); c.quadraticCurveTo(px + 12, py - 16, px + 9, py - 20); c.stroke();
    c.fillStyle = '#ffbe50';
    c.beginPath(); c.arc(px + 9, py - 20, 3, 0, Math.PI * 2); c.fill();
  } else if (key === 'treasure') {
    c.fillStyle = '#6e3f1c'; c.fillRect(px - 13, py - 6, 26, 12);
    c.fillStyle = '#a8743a'; c.fillRect(px - 13, py - 13, 26, 8);
    c.fillStyle = '#c8924e'; c.fillRect(px - 13, py - 13, 26, 3);
    c.fillStyle = '#d9a441'; c.fillRect(px - 2.4, py - 13, 4.8, 19);
    c.fillStyle = '#8a6a20'; c.fillRect(px - 3.6, py - 5, 7.2, 5.4);
  } else if (key === 'promote') {
    // 点将令：鎏金虎符
    c.save(); c.translate(px, py - 4);
    c.fillStyle = '#c9a227';
    c.beginPath(); c.moveTo(0, -14); c.lineTo(11, 0); c.lineTo(0, 14); c.lineTo(-11, 0); c.closePath(); c.fill();
    c.strokeStyle = '#8a6a20'; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = '#8a6a20';
    c.beginPath(); c.arc(0, 0, 4, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#c9a227';
    c.beginPath(); c.arc(0, 0, 2, 0, Math.PI * 2); c.fill();
    c.restore();
  } else if (key === 'torch') {
    // 火把
    c.save(); c.translate(px, py - 2); c.rotate(0.35);
    c.fillStyle = '#7a5a34'; c.fillRect(-2.5, -2, 5, 16);
    c.fillStyle = '#e8722a';
    c.beginPath(); c.moveTo(0, -18); c.quadraticCurveTo(8, -8, 4, -2); c.quadraticCurveTo(0, 2, -4, -2); c.quadraticCurveTo(-8, -8, 0, -18); c.fill();
    c.fillStyle = '#ffd25e';
    c.beginPath(); c.moveTo(0, -12); c.quadraticCurveTo(4, -6, 2, -2); c.quadraticCurveTo(0, 0, -2, -2); c.quadraticCurveTo(-4, -6, 0, -12); c.fill();
    c.restore();
  } else if (key === 'march') {
    // 急行军令：令旗
    c.save(); c.translate(px, py - 4);
    c.strokeStyle = '#5a4a30'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-8, 14); c.lineTo(-8, -14); c.stroke();
    c.fillStyle = '#b03a2e';
    c.beginPath(); c.moveTo(-8, -14); c.lineTo(10, -9); c.lineTo(-8, -4); c.closePath(); c.fill();
    c.fillStyle = '#ffd25e'; c.beginPath(); c.arc(-8, -14, 2.4, 0, Math.PI * 2); c.fill();
    c.restore();
  } else if (key === 'caltrop') {
    // 拒马桩：交叉木刺
    c.save(); c.translate(px, py);
    c.strokeStyle = '#7a5a34'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-12, 8); c.lineTo(12, -8); c.moveTo(12, 8); c.lineTo(-12, -8); c.moveTo(0, 10); c.lineTo(0, -10);
    c.stroke();
    c.restore();
  } else if (key === 'woodpack') {
    // 木料包：三根原木
    c.save(); c.translate(px, py);
    c.fillStyle = '#a8763a';
    c.fillRect(-14, -4, 28, 6); c.fillRect(-12, -10, 24, 6); c.fillRect(-10, 2, 20, 6);
    c.fillStyle = '#d9b078';
    c.beginPath(); c.arc(-14, -1, 3, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(-12, -7, 3, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(-10, 5, 3, 0, Math.PI * 2); c.fill();
    c.restore();
  } else if (key === 'sellwood') {
    // 木料收购：一摞失落币
    c.save(); c.translate(px, py);
    c.fillStyle = '#c9a227'; c.strokeStyle = '#8a6a20'; c.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      c.beginPath(); c.ellipse(0, 4 - i * 4.5, 10, 4.5, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    c.fillStyle = '#f2d98f';
    c.beginPath(); c.ellipse(0, 4 - 9, 7, 3, 0, 0, Math.PI * 2); c.fill();
    c.restore();
  } else {
    // 兵法心得：展开的竹简
    c.save(); c.translate(px, py - 4); c.rotate(-0.12);
    c.fillStyle = '#e8d8a8'; c.fillRect(-14, -8, 28, 18);
    c.strokeStyle = '#b08d5a'; c.lineWidth = 1;
    for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(i * 8, -8); c.lineTo(i * 8, 10); c.stroke(); }
    c.strokeStyle = '#7a5a30';
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-11, -3 + i * 5); c.lineTo(4, -3 + i * 5); c.stroke(); }
    c.fillStyle = '#a03024'; c.beginPath(); c.arc(8, 5, 3, 0, Math.PI * 2); c.fill();
    c.restore();
  }
}
function openShop(r) {
  const m = $('#shop-modal');
  if (!m || !m.classList) return;
  // 柜台：雨棚货摊 + 商人（摆渡人模型客串）
  const kcv = $('#shop-keeper-cv');
  if (kcv && kcv.getContext) {
    const c = kcv.getContext('2d');
    c.clearRect(0, 0, kcv.width, kcv.height);
    const g = c.createLinearGradient(0, 0, 0, kcv.height);
    g.addColorStop(0, '#eedcb2'); g.addColorStop(1, '#dfc896');
    c.fillStyle = g; c.fillRect(0, 0, kcv.width, kcv.height);
    const saveCtx = ctx;   // drawIcon/drawFerryman 画到全局 ctx，临时换目标
    try {
      ctx = c;
      drawIcon(85, 90, 4.2, 'shop');                       // 柜台货摊（新图标更高，收一点防裁切）
      if (typeof drawFerryman === 'function') drawFerryman(152, 86, 2.6);  // 商人
      else drawSoldier(152, 86, 2.6, 'sword');
    } finally { ctx = saveCtx; }
  }
  const wrap = $('#shop-items');
  wrap.innerHTML = '';
  for (const it of SHOP_ITEMS) {
    const isSkill = it.key === 'skill';
    const stock = (isSkill || it.unlim) ? Infinity : r.shopStock[it.key];
    const price = isSkill ? 20 + 5 * (S.skillShopBought || 0) : it.price;
    const card = document.createElement('div');
    card.className = 'shop-card' + (stock <= 0 ? ' soldout' : '');
    card.innerHTML =
      `<span class="si-stock">${isSkill ? '不限量·越买越贵' : it.unlim ? '不限量' : `库存 ${stock}`}</span>` +
      `<canvas width="64" height="52"></canvas>` +
      `<div class="si-name">${it.name}</div>` +
      `<div class="si-desc">${it.desc}</div>` +
      `<div class="si-price">${it.cur === 'gold' ? '🪙' : '🪵'} ${price}${it.gain === 'gold' ? ' → 🪙 3' : ''}</div><br>` +
      `<button ${stock <= 0 ? 'disabled' : ''}>购 买</button>`;
    drawShopItemIcon(card.querySelector('canvas'), it.key);
    card.querySelector('button').addEventListener('click', () => buyShopItem(r, it, card));
    wrap.appendChild(card);
  }
  $('#shop-wood').textContent = `持有：🪵 ${S.wood}　🪙 ${S.gold}`;
  $('#btn-shop-close').onclick = () => { m.classList.add('hidden'); render(); };
  m.classList.remove('hidden');
}
function buyShopItem(r, it, card) {
  const isSkill = it.key === 'skill';
  const price = isSkill ? 20 + 5 * (S.skillShopBought || 0) : it.price;
  if (!isSkill && !it.unlim && r.shopStock[it.key] <= 0) return;
  if (it.cur === 'gold' ? S.gold < price : S.wood < price) {
    log(it.cur === 'gold' ? `失落币不足（${it.name} 需 ${price}）。` : `木材不足（${it.name} 需 ${price} 木）。`, 'bad');
    card.classList.remove('denied'); void card.offsetWidth;   // 重触抖动
    card.classList.add('denied');
    return;
  }
  if (it.key === 'promote') {   // 点将令：需至少 10 名可晋升的同兵种士兵
    const t = UNIT_TYPES.reduce((a, b) =>
      (S.player[a] - (S.player.elite[a] || 0)) >= (S.player[b] - (S.player.elite[b] || 0)) ? a : b);
    if (S.player[t] - (S.player.elite[t] || 0) < 10) {
      log('点将令需要至少 10 名可晋升的同兵种士兵。', 'bad');
      card.classList.remove('denied'); void card.offsetWidth;
      card.classList.add('denied');
      return;
    }
  }
  if (it.cur === 'gold') S.gold -= price; else S.wood -= price;
  if (isSkill) S.skillShopBought = (S.skillShopBought || 0) + 1;
  else if (!it.unlim) r.shopStock[it.key]--;
  // 发货
  if (it.key === 'woodpack') { S.wood += 12; log('汇兑木料包：木材 +12。', 'good'); }
  else if (it.key === 'sellwood') { S.gold += 3; log(`木料收购：失落币 +3（现 ${S.gold}）。`, 'good'); }
  else if (it.key === 'bomb') S.bombs++;
  else if (it.key === 'treasure') gainTreasure(TREASURE_POOL);
  else if (it.key === 'promote') {
    const t = UNIT_TYPES.reduce((a, b) =>
      (S.player[a] - (S.player.elite[a] || 0)) >= (S.player[b] - (S.player.elite[b] || 0)) ? a : b);
    S.player.elite[t] = (S.player.elite[t] || 0) + 10;
    log(`点将令：10 名${UNIT_NAME[t]}晋升为精锐老兵（战力 ×1.4，伤亡按比例折损）。`, 'good');
  } else if (it.key === 'torch') {
    const d = bfsDist(S.player.x, S.player.y);
    let n = 0;
    for (const q of S.rooms)
      if (d[idx(q.x, q.y)] <= 2 && !S.explored.has(idx(q.x, q.y))) { S.explored.add(idx(q.x, q.y)); n++; }
    log(`火把举起，迷雾退散：照亮了周围 ${n} 个房间。`, 'good');
  } else if (it.key === 'march') {
    S.freeMoves += 2;
    log('急行军令：今日余下 2 次移动不耗行动点。', 'good');
  } else if (it.key === 'caltrop') {
    const pr = room(S.player.x, S.player.y);
    pr.caltrop = true;
    log(`拒马桩立在 (${pr.x},${pr.y})：下一支进犯的追兵将被挡下一天。`, 'good');
  }
  else { S.skillPts++; log('兵法心得入手：统帅技能点 +1（可在军队面板分配）。', 'good'); }
  log(`商店购入：${it.name} ×1（-${price} 木）${isSkill ? `，下一份 ${price + 5} 木` : ''}。`, 'good');
  // 购买动画：卡片弹跳+金光、价签飘字、地图汇兑特效
  card.classList.remove('bought'); void card.offsetWidth;
  card.classList.add('bought');
  const fly = document.createElement('span');
  fly.className = 'shop-fly';
  fly.textContent = `-🪵${price}`;
  card.appendChild(fly);
  setTimeout(() => fly.remove(), 950);
  const woodEl = $('#shop-wood');
  woodEl.textContent = `持有：🪵 ${S.wood}　🪙 ${S.gold}`;
  woodEl.classList.remove('pulse'); void woodEl.offsetWidth; woodEl.classList.add('pulse');
  const p = S.player;
  pushFx(p.x + 0.5, p.y + 0.5, 'coin', `-${it.price}木`);
  // 库存刷新（不限量商品保持可购）
  if (it.unlim) {
    card.querySelector('.si-stock').textContent = '不限量';
  } else {
    card.querySelector('.si-stock').textContent = `库存 ${r.shopStock[it.key]}`;
    if (r.shopStock[it.key] <= 0) {
      card.classList.add('soldout');
      card.querySelector('button').disabled = true;
    }
  }
  render();
}

function buildActionPanel() {
  const box = $('#actions');
  box.innerHTML = '';
  for (const [act, label] of UI[S.layer].buttons) {
    // 远程打击：没有远程兵种（龙骑士/投弹手）时直接隐藏——不灰着吊胃口；
    // 首次获得远程兵种会弹气泡指路（上层金岛/下层带回），面板随层切换重建
    if (act === 'strike' && S.player.dragoon <= 0 && S.player.bomber <= 0
        && !(typeof scenActive !== 'undefined' && scenActive && !scenActive.finished)) continue;   // 教学局例外：认知步要点它
    const b = document.createElement('button');
    b.dataset.act = act;
    b.textContent = label;
    b.addEventListener('click', () => doAction(act));
    box.appendChild(b);
  }
}

/* ---------------- 面板渲染 ---------------- */
/* 顶栏兵力动画：增减时数字滚动计数（480ms easeOut）+ 绿增红减弹跳脉冲，
 * 让兵力变化在左上角"被看见"。rAF 缺失环境（测试桩）直接落定。 */
let armyShown = null, armyAnimating = false;
/* 右侧军队卡片数字动画：增减的兵种数字变色弹跳（绿增红减、渐隐回原色）。
 * 卡片每次 render 整体重建，用快照对比定位变化的卡。 */
let unitShown = null;
function flashUnitChanges(box, counts) {
  const cards = box && box.querySelectorAll ? box.querySelectorAll('.ucard') : [];
  if (unitShown && unitShown.length === counts.length) {
    for (let i = 0; i < Math.min(cards.length, counts.length); i++) {
      if (counts[i] === unitShown[i]) continue;
      const num = cards[i].querySelector('.u-num');
      if (num && num.classList) {
        num.classList.remove('num-up', 'num-down'); void num.offsetWidth;   // 重触
        num.classList.add(counts[i] > unitShown[i] ? 'num-up' : 'num-down');
      }
    }
  }
  unitShown = counts.slice();
}
function setArmyText(el, num, prefix, suffix) {
  const txt = `${prefix}${num}${suffix}`;
  if (typeof requestAnimationFrame !== 'function' || armyShown === null) {
    armyShown = num; el.textContent = txt; return;
  }
  if (armyAnimating) { armyShown = num; return; }        // 动画中只更新基准，落定后 render 会补新动画
  if (armyShown === num) { el.textContent = txt; return; } // 数值未变：仅刷新容量等后缀
  const from = armyShown;
  armyShown = num;
  el.classList.remove('army-up', 'army-down');
  void el.offsetWidth;   // 重触 CSS 动画
  el.classList.add(num > from ? 'army-up' : 'army-down');
  armyAnimating = true;
  const t0 = nowMs(), dur = 480;
  const tick = () => {
    const k = Math.min(1, (nowMs() - t0) / dur);
    const e = 1 - (1 - k) * (1 - k);
    el.textContent = `${prefix}${Math.round(from + (num - from) * e)}${suffix}`;
    if (k < 1) requestAnimationFrame(tick);
    else { armyAnimating = false; el.textContent = txt; el.classList.remove('army-up', 'army-down'); }
  };
  requestAnimationFrame(tick);
}

function render() {
  const p = S.player;
  if (document.body) document.body.dataset.layer = S.layer;   // 层主题（下层暗色 UI）

  // 天数：下层显示深渊天数（外界时间冻结中）
  $('#st-day').textContent = S.layer === 'lower' && S.lower
    ? `深渊第 ${S.lower.day}/${typeof ABYSS !== 'undefined' ? ABYSS.MAX_DAY : 12} 天`
    : `第 ${S.day} 天`;
  const layerEl = $('#st-layer');
  if (layerEl) layerEl.textContent = UI[S.layer].name;
  $('#st-ap').textContent = `行动点 ${S.ap} ` + '●'.repeat(S.ap) + '○'.repeat(Math.max(0, CONFIG.AP_PER_DAY - S.ap));
  $('#st-wood').textContent = `木材 ${S.wood} · 炸弹 ${S.bombs} · 失落币 ${S.gold}`;
  const armyEl = $('#st-army');
  if (S.layer === 'lower' && S.lower) {
    armyEl.classList.remove('overcap');
    setArmyText(armyEl, S.lower.army, '怨魂 ', ` · 部落兵 ${S.lower.conquered}`);
  } else if (S.layer === 'mid') {
    // 容量入顶栏：兵力/容量常驻可见，超编变红闪烁（生命限制兵力的核心反馈）
    const capNow = roomCap(room(S.player.x, S.player.y));
    armyEl.classList.toggle('overcap', armyTotal() > capNow);
    setArmyText(armyEl, armyTotal(), '兵力 ', `/${capNow}`);
  } else {
    armyEl.classList.remove('overcap');
    setArmyText(armyEl, armyTotal(), '兵力 ', '');
  }
  const rageEl = $('#st-rage');
  if (rageEl) {
    if (S.layer === 'lower' && S.lower) { rageEl.classList.remove('hidden'); rageEl.textContent = `怨气 ${Math.round(S.lower.rage)}%`; }
    else rageEl.classList.add('hidden');
  }
  $('#objective').textContent = S.over ? '' : UI[S.layer].objective();

  drawMap();

  // 军队卡片（元气骑士风：图标卡 + 角色定位）；下层改为怨魂军团
  if (S.layer === 'lower' && S.lower) {
    const lw = S.lower;
    const rageK = lw.rage >= 90 ? 1.5 : lw.rage >= 80 ? 1.35 : lw.rage >= 70 ? 1.2 : 1; // 与 soulBattle 一致
    $('#army-info').innerHTML =
      `<div class="unit-cards">` +
      `<div class="ucard"><div class="u-ico">👻</div>` +
      `<div class="u-name">深渊怨魂<b class="u-num">${lw.army}</b></div>` +
      `<div class="u-role">唯一兵种 · 战力 = 数量 × ${ABYSS.SOUL_POWER}${rageK > 1 ? ` × 狂暴 ${rageK}` : ''}</div></div>` +
      `<div class="ucard${lw.conquered === 0 ? ' empty' : ''}"><div class="u-ico">🏹</div>` +
      `<div class="u-name">征服部落兵<b class="u-num">${lw.conquered}</b></div>` +
      `<div class="u-role">返回地面时按比例转为四兵种</div></div>` +
      `</div>` +
      `<div class="power-line">怨魂战力 <b>${Math.round(lw.army * ABYSS.SOUL_POWER * rageK)}</b>　` +
      `<span class="dim">怨气 ${Math.round(lw.rage)}%（≥70/80/90% 狂暴 ×1.2/×1.35/×1.5）</span></div>`;
  } else {
    const roles = { sword: '近战 · 克投弹', shield: '前排 · 克龙骑', dragoon: '远程单体 · 克剑客', bomber: '远程范围 · 克盾兵' };
    const uLv = { sword: `攻 Lv.${p.atk.toFixed(1)}`, shield: `防 Lv.${p.def.toFixed(1)}`, dragoon: '', bomber: '' };
    $('#army-info').innerHTML =
      `<div class="unit-cards">` +
      UNIT_TYPES.map(t =>
        `<div class="ucard${p[t] === 0 ? ' empty' : ''}">` +
        `<div class="u-ico">${unitSVG(t)}</div>` +
        `<div class="u-name">${UNIT_NAME[t]}<b class="u-num">${p[t]}</b></div>` +
        `<div class="u-role">${roles[t]}${uLv[t] ? ' · ' + uLv[t] : ''}</div>` +
        (p.elite && p.elite[t] > 0 && p[t] > 0
          ? `<div class="u-role" style="color:#a8742a;font-weight:bold">★精锐 ×${Math.min(p.elite[t], p[t])}</div>` : '') +
        `</div>`).join('') +
      `</div>` +
      `<div class="power-line">总战力 <b>${Math.round(playerPower())}</b>　` +
      `<span class="dim">累计战死 ${S.deadTotal}（下层兵源）</span></div>`;
  }

  // 主帅面板：被动 + 两条专属技能线（每 4 天 1 点，点击 + 分配）
  if (S.commander) {
    const c = COMMANDERS[S.commander];
    const sk = S.skills;
    $('#army-info').insertAdjacentHTML('beforeend',
      `<div class="skill-block"><b>主帅 · ${c.name}（${c.title}）</b>` +
      `<div class="sk-desc dim" style="margin:2px 0 6px">${c.passive}</div>` +
      `<b>统帅技能</b>（可用点数 ${S.skillPts}）` +
      ['a', 'b'].map(k =>
        `<div class="sk-row"><span class="sk-name">${c.lines[k].name}</span>` +
        `<span class="sk-pips">${'●'.repeat(sk[k])}${'○'.repeat(3 - sk[k])}</span>` +
        (S.skillPts > 0 && sk[k] < 3 ? `<button class="sk-add" onclick="assignSkill('${k}')">+</button>` : '<span></span>') +
        `<div class="sk-desc dim">${sk[k] > 0 ? c.lines[k].desc[sk[k] - 1] : c.lines[k].desc[0] + '（未习得）'}</div></div>`).join('') +
      `</div>`);
  }

  // 兵种数字变化闪烁（放在所有 army-info 写入之后：技能面板插入会重建该处 DOM）
  if (S.layer === 'lower' && S.lower) flashUnitChanges($('#army-info'), [S.lower.army, S.lower.conquered]);
  else flashUnitChanges($('#army-info'), UNIT_TYPES.map(t => p[t]));

  $('#room-info').innerHTML = UI[S.layer].info();

  document.querySelectorAll('#actions button').forEach(b => {
    const act = b.dataset.act;
    if (act === 'inject' && S.layer === 'lower' && S.lower)
      b.textContent = `注怨入敌 (${ABYSS.INJECT_AP})·剩${ABYSS.INJECT_MAX - S.lower.injectUsed}`;
    if (act === 'space' && S.layer === 'lower' && S.lower) {
      const st = spaceTier(S.lower);
      b.textContent = `波动·${st.name} (${st.ap})`;
    }
    if (S.layer === 'upper' && S.upper) {
      const isl = skyIsl(S.upper.playerIsl);
      if (act === 'expand' && isl.type !== 'normal') b.textContent = `扩充特异兵 (3币)·剩${isl.stock}`;
      if ((act === 'hire-sword' || act === 'hire-shield') && isl.type === 'normal')
        b.textContent = `${act === 'hire-sword' ? '雇佣剑客' : '雇佣盾兵'} (2币)·剩${isl.mercStock}`;
    }
    b.disabled = S.over || !UI[S.layer].can(act);
    b.classList.toggle('armed',
      (act === 'build-wall' && S.pendingEdge === 'wall') ||
      (act === 'break-wall' && S.pendingEdge === 'break') ||
      (act === 'build-wall' && S.pendingCell === 'buildwall') ||
      (act === 'use-bomb' && S.pendingCell === 'bomb') ||
      (act === 'strike' && S.pendingCell === 'strike') ||
      (act === 'space' && S.pendingCell && S.pendingCell.startsWith('space')));
  });
  const hintEl = $('#edge-hint');
  if (S.pendingCell === 'strike') {
    const p = S.player;
    hintEl.textContent = `远程打击：点击 2 格内有敌军的房间（龙骑 ${p.dragoon}×2 狙击最强一支，投弹 ${p.bomber}×1 轰炸全体）。再点按钮取消`;
  } else if (S.pendingCell === 'bomb') {
    hintEl.textContent = `选择 2 格以内的目标房间引爆炸弹（剩 ${S.bombs} 枚；房内敌军将被活埋，2 天后重建）。再点按钮取消`;
  } else if (S.pendingCell && S.pendingCell.startsWith('space')) {
    hintEl.textContent = {
      'space-build': '波动·筑路：点击 4 格内的目标平台（1 AP）。再点按钮取消',
      'space-move': `波动·徙台：先点 4 格内的平台（可选自己），再点固定圆内的新位置；靠近不相连平台自动接驳，拉太长会绷断（2 AP${S.lower ? `，本趟剩 ${ABYSS.MOVE_MAX - S.lower.moveUsed} 次` : ''}）。再点按钮取消`,
      'space-cross': '波动·交汇：依次点击两条通道，相交则生成十字平台，否则自动搭桥（3 AP）。再点按钮取消',
    }[S.pendingCell];
  } else if (S.pendingCell === 'buildwall') {
    const F = S.splitFlow;
    hintEl.textContent = !F
      ? '建造墙壁：点金色虚线门洞 = 封门；点房内红色虚线接缝 = 分房（军团在缝上则先选边进驻）。再点按钮取消'
      : '分房：点击你要进入的一侧（军团先走过去，走到后墙才升起）。再点按钮取消';
  } else if (S.pendingEdge === 'break') {
    const cr = masterRoom(room(S.player.x, S.player.y));
    const after = Math.max(0, cr.life - CONFIG.BREAK_LIFE);
    hintEl.textContent = `破墙预览（1 行动点）：两房融合为大房间，生命 -${CONFIG.BREAK_LIFE}（→「${TIER_NAME[roomTier(after)]}」），`
      + `木材 +${CONFIG.BREAK_WOOD}。点相邻房间执行（再点按钮取消）`;
  } else {
    hintEl.textContent = '请点选一个相邻目标（再点按钮取消）';
  }
  hintEl.classList.toggle('hidden', !S.pendingEdge && !S.pendingCell);
  const edBtn = $('#btn-endday');
  edBtn.disabled = S.over;
  // 超编确认待命：按钮变红，明示后果
  const armed = !S.over && S.enddayArm && S.layer === 'mid'
    && armyTotal() > roomCap(room(S.player.x, S.player.y));
  edBtn.classList.toggle('armed', armed);
  edBtn.textContent = armed ? '⚠ 超编驻扎 · 再点确认' : '结束这一天 ▸';

  const tl = $('#treasure-list');
  if (!S.treasures.length) tl.innerHTML = '<p class="dim">（暂无，去资源房/宝藏点挖掘）</p>';
  else {
    // 宝藏卡片（元气骑士风：图标 + 稀有度色框，整卡点击使用）
    tl.innerHTML = '<div class="t-cards"></div>';
    const grid = tl.firstElementChild;
    S.treasures.forEach((t, i) => {
      const passive = t.key === 'backtrack';
      const div = document.createElement('div');
      div.className = `tcard q-${t.quality}${passive ? ' passive' : ''}`;
      div.innerHTML = `<div class="t-ico">${TREASURE_ICO[t.key] || '🎁'}</div>` +
        `<div class="t-name">${t.name}</div>` +
        `<div class="t-desc">${t.desc}</div>` +
        (passive ? `<div class="t-tag">被动</div>` : `<div class="t-tag use">使用</div>`);
      if (!passive && !S.over) div.addEventListener('click', () => useTreasure(i));
      grid.appendChild(div);
    });
  }

  if (typeof tutorialCheck === 'function') tutorialCheck();   // 新手教程：状态/时间型触发
}

/* ---------------- 行囊（宝藏 + 资源一览） ----------------
 * 底部宝藏栏只管"用"，行囊页管"看"：全部宝藏大图鉴 + 三层资源总览。 */
function openInventory() {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  if (typeof mapTip === 'function') mapTip(null);
  const old = document.getElementById('inv-modal');
  if (old && old.remove) old.remove();
  const m = document.createElement('div');
  m.id = 'inv-modal';
  // 资源一览（按层显示）
  const res = [];
  res.push(`🪵 木材 <b>${S.wood}</b>`, `💣 炸弹 <b>${S.bombs}</b>`, `🪙 失落币 <b>${S.gold}</b>`,
    `📖 技能点 <b>${S.skillPts}</b>`);
  if (S.layer === 'lower' && S.lower)
    res.push(`👻 怨魂 <b>${S.lower.army}</b>`, `🏹 部落兵 <b>${S.lower.conquered}</b>`, `🔮 探索值 <b>${S.lower.explorePts}/3</b>`);
  else
    res.push(`⚔️ 兵力 <b>${armyTotal()}</b>（剑${S.player.sword} 盾${S.player.shield} 龙${S.player.dragoon} 投${S.player.bomber}）`);
  const resHtml = res.map(r => `<span class="inv-res">${r}</span>`).join('');
  // 宝藏卡片
  const tHtml = S.treasures.length
    ? S.treasures.map((t, i) => {
        const passive = t.key === 'backtrack';
        const qn = t.quality === 'purple' ? '紫' : t.quality === 'blue' ? '蓝' : '白';
        // 格子图鉴：图标为主，稀有度色框；悬停看描述（title），可用件点击即用
        return `<div class="inv-cell q-${t.quality}${passive ? ' passive' : ''}" ` +
          `title="${t.name}（${qn}）：${t.desc}${passive ? '（被动）' : '（点击使用）'}" ` +
          (passive ? '' : `data-i="${i}"`) + `>` +
          `<div class="t-ico">${TREASURE_ICO[t.key] || '🎁'}</div>` +
          `<div class="t-name">${t.name}</div>` +
          (passive ? `<div class="t-tag">被动</div>` : `<div class="t-use">使用</div>`) +
          `</div>`;
      }).join('')
    : '<p class="dim" style="width:100%">（暂无宝藏——中层资源房/上层矿藏岛/下层宝藏台可挖）</p>';
  m.innerHTML = `<div id="inv-box"><h3>行囊</h3>` +
    `<div class="inv-sec">资源</div><div class="inv-resrow">${resHtml}</div>` +
    `<div class="inv-sec">宝藏（${S.treasures.length}）</div><div class="inv-grid">${tHtml}</div>` +
    `<div id="scen-btns"><button id="inv-close">关闭</button></div></div>`;
  document.body.appendChild(m);
  m.querySelector('#inv-close').onclick = () => { m.remove(); render(); };
  m.querySelectorAll('.inv-cell[data-i]').forEach(b => {
    b.onclick = () => {
      if (S.over) return;
      useTreasure(+b.dataset.i);
      m.remove();
      openInventory();   // 用完刷新行囊
    };
  });
}

/* ---------------- 进入界面（三层主题背景 + 中英标题） ---------------- */
function drawStartScreen() {
  const c = document.querySelector ? $('#startc') : null;
  if (!c || !c.getContext) return;
  const x = c.getContext('2d');
  if (!x || !x.fillRect) return;
  const w = c.width = (typeof window !== 'undefined' ? window.innerWidth : 1600);
  const h = c.height = (typeof window !== 'undefined' ? window.innerHeight : 900);
  let s = 20260727;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;

  // 上：天空之城（渐隐融入中段，无硬边）
  const sky = x.createLinearGradient(0, 0, 0, h * 0.5);
  sky.addColorStop(0, '#a8d4f0'); sky.addColorStop(0.65, '#d8e8f0'); sky.addColorStop(1, '#e9dcc0');
  x.fillStyle = sky; x.fillRect(0, 0, w, h * 0.5);
  for (let i = 0; i < 6; i++) {   // 云
    const cx = rnd() * w, cy = rnd() * h * 0.3, r = 20 + rnd() * 26;
    x.fillStyle = 'rgba(255,255,255,.8)';
    x.beginPath(); x.ellipse(cx, cy, r, r * 0.36, 0, 0, Math.PI * 2); x.fill();
  }
  for (let i = 0; i < 5; i++) {   // 浮岛
    const cx = rnd() * w, cy = h * 0.08 + rnd() * h * 0.24, rx = 30 + rnd() * 34, ry = rx * 0.42;
    x.fillStyle = 'rgba(90,120,150,.15)';
    x.beginPath(); x.ellipse(cx, cy + rx * 0.9, rx * 0.8, ry * 0.5, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#8a7a5f';
    x.beginPath(); x.ellipse(cx, cy + ry * 0.5, rx, ry * 0.7, 0, 0, Math.PI); x.fill();
    x.fillStyle = i === 2 ? '#c9a227' : '#7a9a5c';
    x.beginPath(); x.ellipse(cx, cy, rx, ry * 0.72, 0, 0, Math.PI * 2); x.fill();
  }

  // 中：大地之殇（羊皮纸向暮紫过渡）
  const mid = x.createLinearGradient(0, h * 0.3, 0, h * 0.75);
  mid.addColorStop(0, 'rgba(233,220,192,0)');
  mid.addColorStop(0.2, '#ead9b6');
  mid.addColorStop(0.7, '#dfc4ae');
  mid.addColorStop(1, 'rgba(120,96,140,0)');
  x.fillStyle = mid; x.fillRect(0, h * 0.3, w, h * 0.45);
  x.strokeStyle = 'rgba(130,90,45,.5)'; x.lineWidth = 2.2;
  for (let i = 0; i < 12; i++) {  // 木盒房间
    const rx = rnd() * w, ry = h * 0.36 + rnd() * h * 0.26, rw = 50 + rnd() * 60, rh = rw * 0.55;
    x.fillStyle = `rgba(248,238,212,${0.65 + rnd() * 0.3})`;
    x.fillRect(rx, ry, rw, rh);
    x.strokeRect(rx, ry, rw, rh);
    if (rnd() < 0.4) {  // 断口
      x.fillStyle = '#dfc4ae';
      x.fillRect(rx + rw * 0.3, ry - 2, rw * 0.3, 4);
    }
  }

  // 下：地底深渊（暮紫渐深，不做死黑）
  const ab = x.createLinearGradient(0, h * 0.55, 0, h);
  ab.addColorStop(0, 'rgba(74,58,106,0)');
  ab.addColorStop(0.3, '#4a3a6a');
  ab.addColorStop(1, '#221a3c');
  x.fillStyle = ab; x.fillRect(0, h * 0.55, w, h * 0.45);
  for (let i = 0; i < 7; i++) {   // 平台
    const cx = rnd() * w, cy = h * 0.72 + rnd() * h * 0.22, rx = 26 + rnd() * 30, ry = rx * 0.4;
    x.fillStyle = '#5a5070';
    x.beginPath(); x.ellipse(cx, cy + ry * 0.4, rx, ry * 0.6, 0, 0, Math.PI); x.fill();
    x.fillStyle = '#8a82a4';
    x.beginPath(); x.ellipse(cx, cy, rx, ry * 0.55, 0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(215,205,245,.45)'; x.lineWidth = 1;
    x.beginPath(); x.ellipse(cx, cy, rx, ry * 0.55, 0, Math.PI, 0); x.stroke();
  }
  for (let i = 0; i < 30; i++) {  // 荧光孢子与余烬
    const cx = rnd() * w, cy = h * 0.66 + rnd() * h * 0.34;
    x.fillStyle = rnd() < 0.6 ? `rgba(150,120,230,${0.2 + rnd() * 0.4})` : `rgba(220,90,60,${0.2 + rnd() * 0.4})`;
    x.beginPath(); x.arc(cx, cy, 1 + rnd() * 2, 0, Math.PI * 2); x.fill();
  }
  // 全页暖紫罩色，统一三段色调（轻罩，保住三段身份）
  const wash = x.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, 'rgba(220,200,160,.05)');
  wash.addColorStop(0.55, 'rgba(180,150,170,.03)');
  wash.addColorStop(1, 'rgba(90,70,130,.06)');
  x.fillStyle = wash;
  x.fillRect(0, 0, w, h);
  // 中央聚光，托住标题
  const glow = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, h * 0.42);
  glow.addColorStop(0, 'rgba(255,246,220,.45)');
  glow.addColorStop(1, 'rgba(255,246,220,0)');
  x.fillStyle = glow;
  x.fillRect(0, 0, w, h);
}

/* 主帅选择界面：三卡片，确认后写入 S.commander 并刷新技能面板 */
function showCommanderScreen() {
  const cs = $('#commander-screen');
  if (!cs || !cs.classList) return;
  const wrap = $('#commander-cards');
  wrap.innerHTML = '';
  let sel = null;
  const confirmBtn = $('#btn-commander-confirm');
  for (const [id, c] of Object.entries(COMMANDERS)) {
    const card = document.createElement('div');
    card.className = 'cmd-card';
    card.style.setProperty('--cc', c.color);
    card.innerHTML =
      `<div class="cmd-name">${c.name}</div><div class="cmd-title">${c.title}</div>` +
      `<div class="cmd-passive"><b>被动</b>　${c.passive}</div>` +
      `<div class="cmd-line"><b>◆ ${c.lines.a.name}</b>　${c.lines.a.desc.join(' → ')}</div>` +
      `<div class="cmd-line"><b>◆ ${c.lines.b.name}</b>　${c.lines.b.desc.join(' → ')}</div>`;
    card.addEventListener('click', () => {
      sel = id;
      wrap.querySelectorAll('.cmd-card').forEach(el => el.classList.remove('sel'));
      card.classList.add('sel');
      confirmBtn.disabled = false;
    });
    wrap.appendChild(card);
  }
  confirmBtn.onclick = () => {
    if (!sel) return;
    S.commander = sel;
    cs.classList.add('hidden');
    const c = COMMANDERS[sel];
    log(`主帅【${c.name} · ${c.title}】随行出征——${c.passive}`, 'day');
    buildActionPanel();
    render();
  };
  cs.classList.remove('hidden');
}

/* ---------------- 初始化 ---------------- */
function init() {
  genMap();
  spawnEnemies();
  armyShown = null;   // 新开局：兵力动画基准重置
  unitShown = null;
  setupCanvas();
  S.selected = room(S.spawn.x, S.spawn.y);
  room(S.spawn.x, S.spawn.y).visited = true;   // 出生房不触发途中事件
  buildActionPanel();
  $('#btn-endday').addEventListener('click', endDay);
  const startBtn = $('#btn-start');
  if (startBtn && startBtn.addEventListener) {
    startBtn.addEventListener('click', () => {
      const ss = $('#start-screen');
      showCommanderScreen();   // 先亮出主帅选择（z-index 低于开始界面），淡出时直接露出它而非游戏画面
      if (ss && ss.classList) ss.classList.add('fade');
      setTimeout(() => {
        if (ss && ss.classList) ss.classList.add('hidden');
      }, 500);
    });
  }
  drawStartScreen();
  log('—— 第 1 天 ——', 'day');
  log(`你（太子）率残部退入中层「大地之殇」，在 (${S.spawn.x},${S.spawn.y}) 落脚。敌方大本营位于 (${S.basePos.x},${S.basePos.y})，追兵已至。`);
  log('点击相邻房间移动（1 行动点）；🌀裂缝通往上层，🕳️暗黑甬道通往下层。');
  // 调试入口：#upper / #lower 直接进入对应层（等三层脚本全部加载完）
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('load', () => {
      if (location.hash === '#upper' || location.hash === '#lower') {
        const ss = $('#start-screen');
        if (ss && ss.classList) ss.classList.add('hidden');   // 调试入口跳过开始界面
        if (!S.commander) S.commander = 'yan';                // 调试默认主帅
      }
      if (location.hash === '#upper' && typeof genUpper === 'function') { S.ap = 99; gotoUpper('portal', 1); render(); }
      if (location.hash === '#lower' && typeof genLower === 'function') { S.deadTotal = 40; enterAbyss(); render(); }
    });
  }
  render();
}
init();

/* ---------------- 原型简化说明（中层） ----------------
 * 1. 战斗：兵种战力(剑客3/盾兵2/龙骑4/投弹3.5 + 训练加成) vs 敌军×2.5，伤亡按比例；
 *    克制环(剑→投→盾→骑→剑)克×1.5/被克×0.7；狭窄房间按容量比例限制双方参战兵力，
 *    且远程兵种（龙骑士/投弹手/远程敌军）在狭窄战场战力 ×0.5。
 * 2. 房间状态：生命只影响容量/参战比例等数值与腐烂贴花（完好/磨损/破损/危房四档），
 *    不改变几何；合并时生命按面积加权平均。
 * 3. 破墙=主动合并：两房融合为大房间（吸收方=玩家所在房），全组共用主房生命/容量
 *    （75×生命%×格数，大房间适合大会战）；合并组内部造墙=分房（沿格界劈开，生命密度不变）。
 *    生命过低被迫合并=永久废墟：被并方成为开放通道不再重建；
 *    坍塌的空地块 2 天后重建（生命 60，恢复原墙型）。合并组损伤共担、整体坍塌。
 * 4. 中央隔断（横/纵）定向阻挡敌军穿行，我方不受影响。
 * 5. 裂缝按级别可带 20%/40%/60% 兵力，其余失散；传送阵带全部但有驻军。
 * 6. 重回本层敌军刷新 ×1.2^n（上限 ×1.44），被歼灭的追兵重新出生。
 * 7. 玩家在上层时，中层时间冻结（文档只规定了下层时外界流逝）。
 * 8. 超载驻扎不立即遣散，改为每日按超编人数损耗房间生命（遣散换点保留为主动行动）。
 */
