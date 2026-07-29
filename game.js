'use strict';
/* 调试开关：true 时裂缝/传送阵/暗黑甬道按钮全层无条件可用（方便调试，发布前置 false） */
const DEBUG_LAYERS = true;

/* =====================================================================
 * 失落救赎 · 网页原型（三层版）
 * 本文件：共享核心 + 中层「大地之殇」+ 层间交接（裂缝/传送阵/暗黑甬道）
 * 上层见 upper.js，下层见 lower.js。规则依据 lost_redemption.docx，
 * 未明确处采用简化规则（见各文件末注释）
 * ===================================================================== */

/* ---------------- 配置 ---------------- */
const CONFIG = {
  W: 10, H: 8,                 // 中层 80 个木盒房间
  AP_PER_DAY: 3,
  INIT_SWORD: 20, INIT_SHIELD: 10,
  INIT_WOOD: 20,
  BASE_CAP: 60,
  LIFE_MAX: 150,
  REST_LIFE: 15,
  TRAIN_LIFE: 8,
  RECRUIT_LIFE: 0.5,
  RECRUIT_NUM: 8,
  BREAK_WOOD: 10,
  BREAK_LIFE: 20,
  BUILD_COST: 5,
  RESPAWN_DAYS: 2,
  REBUILD_LIFE: 60,
  RETREAT_DAY: 25,             // 撤退点开启日（35 天前后决胜的节奏）
  RETREAT_WARN: 22,            // 撤退点预告日
  SWORD_ATK: 3, SHIELD_DEF: 2, DRAGOON_ATK: 4, BOMBER_ATK: 3.5,
  TRAIN_BONUS: 0.5,
  ENEMY_UNIT: 2.5,
  ENEMY_NEAR: 1.0,
  ENEMY_FAR: 0.5,
  GARRISON: 3.0,
  VISION: 3,
  FOG_ALPHA: 0.22,            // 已探索区域的压暗程度（未探索区另用奶白薄雾）
  BASE_ALARM: 4,
  SAFE_LIFE_COST: 10,
  DISBAND_NUM: 10,
  DISBAND_MAX: 3,
  RESOURCE_ROOMS: 8,
  SHOPS: 2,                    // 商店房数量（炸弹/宝藏/技能点，用木材交易）
  MERGE_LIFE: 20,             // 房间生命低于此值将触发合并（墙壁崩塌）
  // 层间交接
  CRACKS: 3,                   // 裂缝数量（级别 1~3，可带 20%/40%/60% 兵力）
  PORTALS: 2,                  // 传送阵数量（可带全部兵力，有驻军把守）
  PORTAL_GUARD: 15,            // 传送阵驻军
  TUNNELS: 2,                  // 暗黑甬道数量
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
  gold: 8,               // 金币（上层货币）
  rooms: [],
  player: { x: 0, y: 0, sword: CONFIG.INIT_SWORD, shield: CONFIG.INIT_SHIELD,
            dragoon: 0, bomber: 0, atk: 0, def: 0 },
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
    passive: '积贮：全资源进账 +20%（破墙/挖宝木材、上层金币、下层献宝换兵）',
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
      S.rooms.push({ x, y, life: 100, resource: false, collapsed: false, ruined: false, respawn: 0,
                     edgeBackup: null, mergedWith: null, area: 1,
                     camp: false, base: false, crack: 0, portal: false, tunnel: false,
                     partition: null,   // 中央隔断：'h'=挡敌军南北穿行 / 'v'=挡东西穿行
                     scavenged: false,  // 废墟木屑是否已回收
                     edges: { n: false, e: false, s: false, w: false } });

  // ★ 随机出生点：任意房间皆可出生；大本营放在曼哈顿距离最远的房间
  const sx = Math.floor(Math.random() * CONFIG.W), sy = Math.floor(Math.random() * CONFIG.H);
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
    r.shopStock = { bomb: 1, treasure: 1, skill: 1 };
  }
  for (let i = 0; i < CONFIG.CRACKS; i++) pick().crack = i + 1;        // 级别 1~3
  for (let i = 0; i < CONFIG.PORTALS; i++) {
    const r = pick(); r.portal = true;
    S.enemies.push({ id: 90 + i, x: r.x, y: r.y, size: CONFIG.PORTAL_GUARD,
                     base: CONFIG.PORTAL_GUARD, guard: true,
                     type: UNIT_TYPES[Math.floor(Math.random() * UNIT_TYPES.length)] });
  }
  for (let i = 0; i < CONFIG.TUNNELS; i++) pick().tunnel = true;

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
function roomCap(r) {
  if (r.ruined) return 0;
  // 容量 = 基准 × 生命% × 格数（融合的大房间驻兵更多）
  return Math.max(0, Math.floor(CONFIG.BASE_CAP * r.life / 100 * (r.area || 1)));
}
function armyTotal() { return S.player.sword + S.player.shield + S.player.dragoon + S.player.bomber; }

function damageRoom(r, amount, reason) {
  if (r.collapsed || r.ruined) return;
  const t0 = roomTier(r.life);
  r.life = Math.max(0, r.life - amount);
  const t1 = roomTier(r.life);
  if (t1 > t0 && r.life > 0)
    log(`房间 (${r.x},${r.y}) 状态恶化：「${TIER_NAME[t0]}」→「${TIER_NAME[t1]}」。`, 'bad');
  if (r.life <= 0) collapseRoom(r, reason);
  else if (r.life <= CONFIG.MERGE_LIFE && !r.base) mergeRoom(r, reason);
}

function collapseRoom(r, reason = '') {
  if (r.collapsed) return;
  r.edgeBackup = { ...r.edges };      // 坍塌前墙型快照，重建时恢复（防止地图逐渐紊乱）
  r.collapsed = true;
  r.life = 0;
  r.resource = false; r.camp = false; r.sealed = false; r.deadEnd = false; r.shortcut = false;
  r.partition = null;
  r.respawn = CONFIG.RESPAWN_DAYS;
  for (const [d, [dx, dy]] of Object.entries(DIRS)) {
    const nx = r.x + dx, ny = r.y + dy;
    if (inMap(nx, ny)) {
      S.brokenEdges.delete(edgeKey(r.x, r.y, nx, ny));
      setEdge(r.x, r.y, nx, ny, false);
    }
  }
  log(`房间 (${r.x},${r.y}) 生命力归零，坍塌了！${reason}（${CONFIG.RESPAWN_DAYS} 天后空地将重建）`, 'bad');
  if (S.layer === 'mid') pushFx(r.x + 0.5, r.y + 0.5, 'boom', '', 750);
  S.enemies = S.enemies.filter(e => {
    if (e.x === r.x && e.y === r.y) {
      S.deadTotal += e.size;          // 活埋的敌军计入累计战死（下层怨魂军团的兵源）
      log(`一支 ${e.size} 人的敌军被活埋在坍塌的房间里！（计入下层兵源）`, 'good');
      return false;
    }
    return true;
  });
  if (S.layer === 'mid' && S.player.x === r.x && S.player.y === r.y) {
    killArmy();
    defeat('天道难违', '房间坍塌，你的军队被尽数埋葬，只余主帅一人。');
  }
}

/* 房间合并：生命过低时打破与邻房之间的墙壁，两房永久融合为大房间。
 * 废墟（被并方）永久成为开放通道、不再重建；吸收方格数 +1，
 * 容量 = 60 × 生命% × 格数（大房间可驻大军、适合大会战）。 */
function mergeRoom(r, reason) {
  if (r.ruined) return;
  // 找有墙壁相隔（无门）的相邻房间
  const candidates = [];
  for (const [d, [dx, dy]] of Object.entries(DIRS)) {
    const nx = r.x + dx, ny = r.y + dy;
    if (inMap(nx, ny) && !room(nx, ny).collapsed && !room(nx, ny).ruined && !r.edges[d]) {
      candidates.push(room(nx, ny));
    }
  }
  if (candidates.length === 0) {
    // 没有墙壁相隔的邻房（全是门），正常坍塌
    collapseRoom(r, reason);
    return;
  }
  const absorber = candidates[Math.floor(Math.random() * candidates.length)];
  r.mergedWith = { x: absorber.x, y: absorber.y };  // 记录归属（信息展示用）
  // ★ 打破两者之间的墙壁（永久通道）
  setEdge(r.x, r.y, absorber.x, absorber.y, true);
  // ★ 生命按面积加权平均：合并是继承不是治愈，烂房会拖累好房
  const totalArea = absorber.area + r.area;
  absorber.life = Math.min(CONFIG.LIFE_MAX,
    Math.round((absorber.life * absorber.area + r.life * r.area) / totalArea * 10) / 10);
  absorber.area = totalArea;
  r.area = 0;                            // 格数权重永久移交吸收方
  // 开放该房间所有墙壁（成为可穿行的废墟空间）
  for (const d of Object.keys(r.edges)) {
    const [dx, dy] = DIRS[d];
    const nx = r.x + dx, ny = r.y + dy;
    if (inMap(nx, ny) && !room(nx, ny).collapsed && (nx !== absorber.x || ny !== absorber.y)) {
      setEdge(r.x, r.y, nx, ny, true);
      S.brokenEdges.delete(edgeKey(r.x, r.y, nx, ny));
    }
  }
  r.ruined = true;
  r.life = 0;
  r.resource = false; r.camp = false;
  r.sealed = false; r.deadEnd = false; r.shortcut = false;
  r.partition = null;
  log(`房间 (${r.x},${r.y}) 生命过低（≤${CONFIG.MERGE_LIFE}），墙壁崩塌，与 (${absorber.x},${absorber.y}) 永久融合为大房间（${absorber.area} 格，容量 ${roomCap(absorber)}）！生命按面积加权平均 → ${absorber.life}。`, 'bad');
  // 如果玩家在里面，移入合并目标
  if (S.layer === 'mid' && S.player.x === r.x && S.player.y === r.y) {
    S.player.x = absorber.x; S.player.y = absorber.y;
    S.selected = absorber;
    log('房间墙壁崩塌，你的军队移入合并后的房间。', 'bad');
    enforceCapacity();
    resolveRoomBattles();
  }
}

function rebuildRooms() {
  // 只有坍塌的空地块会重建（恢复原墙型）；
  // 合并产生的废墟是永久融合，不再重建。
  for (const r of S.rooms) {
    if (!r.collapsed) continue;
    r.respawn--;
    if (r.respawn > 0) continue;
    r.collapsed = false;
    r.life = CONFIG.REBUILD_LIFE;
    r.scavenged = false;
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = r.x + dx, ny = r.y + dy;
      if (!inMap(nx, ny)) continue;
      if (room(nx, ny).collapsed) continue;
      // 与永久废墟相邻的墙不再重建：废墟的开放性优先，
      // 两侧统一保持打开（否则墙的状态两侧不一致：看着没墙却走不了）
      if (room(nx, ny).ruined) { setEdge(r.x, r.y, nx, ny, true); continue; }
      setEdge(r.x, r.y, nx, ny, r.edgeBackup ? !!r.edgeBackup[d] : true);
    }
    r.edgeBackup = null;
    log(`空地块 (${r.x},${r.y}) 上建起了新房间（生命 ${CONFIG.REBUILD_LIFE}，原墙型恢复）。`);
  }
}

function killArmy() {
  S.deadTotal += armyTotal();
  S.player.sword = 0; S.player.shield = 0; S.player.dragoon = 0; S.player.bomber = 0;
}

function enforceCapacity() {
  const r = room(S.player.x, S.player.y);
  const over = armyTotal() - roomCap(r);
  if (over > 0)
    log(`房间拥挤（超编 ${over} 人）：每日将持续损耗房间生命，请转移或遣散。`, 'bad');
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

function battle(enemySize, label, enemyType, ambush) {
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
  let ep = enemySize * CONFIG.ENEMY_UNIT * (enemyType ? counterMult(enemyType, dominant) : 1);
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
    // 血饷：任意层战斗胜利，按歼敌数 5% 补充兵力；下层额外 +1 怨气
    if (isCmdr('yan') && enemySize > 0) {
      const gain = Math.max(1, Math.floor(enemySize * 0.05));
      p.sword += gain;
      log(`【血饷】收编溃卒 ${gain} 人入伍。`, 'good');
      if (S.layer === 'lower' && S.lower) S.lower.rage = Math.min(100, (S.lower.rage || 0) + 1);
    }
    if (S.layer === 'upper') { const g = resBonus(8); S.gold += g; log(`缴获军资：金币 +${g}（现 ${S.gold}）。`, 'good'); }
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
    if (battle(S.garrison, '大本营驻军（长枪）', S.garrisonType || 'shield')) {
      S.garrison = 0;
      victory('王国之子', '你攻破了敌方大本营，夺回印玺，旧部纷纷来投——王国属于你的血脉！');
      return;
    }
    return;
  }
  for (const e of enemiesAt(p.x, p.y)) {
    if (S.over) return;
    const label = e.guard ? `传送阵守卫（${TYPE_CN[e.type]}）` : `追兵 #${e.id}（${TYPE_CN[e.type]}）`;
    if (battle(e.size, label, e.type)) S.enemies = S.enemies.filter(x => x !== e);
    else return;
  }
  // 投弹手范围轰炸：对同房间其余敌军溅射
  bomberSplash(enemiesAt(p.x, p.y));
  S.enemies = S.enemies.filter(e => e.size > 0);
}

/* ---------------- 玩家行动（共享 + 中层） ---------------- */
function spend(n) {
  if (S.over) return false;
  if (S.ap < n) { log('行动点不足。', 'bad'); return false; }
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
  if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].action) { UI[S.layer].action(act); render(); return; }
  midAction(act);
  render();
}

function midAction(act) {
  const p = S.player;
  const r = room(p.x, p.y);
  switch (act) {
    case 'train-atk': {
      if (!spend(1)) break;
      // 训练效果随房间档位衰减：完好100% / 磨损80% / 破损50% / 危房20%
      // 淬炼 Lv1/Lv2：训练效果 +25% / +50%
      const forgeK = isCmdr('yan') ? 1 + 0.25 * Math.min(S.skills.a, 2) : 1;
      const effK = [1, 0.8, 0.5, 0.2][roomTier(r.life)] * forgeK;
      p.atk += effK;
      damageRoom(r, CONFIG.TRAIN_LIFE, '（训练损耗）');
      pushFx(p.x + 0.5, p.y + 0.5, 'train-atk');
      log(`训练·攻击：全军攻击 +${(CONFIG.TRAIN_BONUS * effK).toFixed(2)}（当前 Lv.${p.atk.toFixed(1)}`
        + `${forgeK > 1 ? '，【淬炼】' : ''}${effK < 1 ? `，「${TIER_NAME[roomTier(r.life)]}」房效果 ${Math.round(effK * 100)}%` : ''}），房间生命 -${CONFIG.TRAIN_LIFE}。`);
      break;
    }
    case 'train-def': {
      if (!spend(1)) break;
      const forgeK = isCmdr('yan') ? 1 + 0.25 * Math.min(S.skills.a, 2) : 1;
      const effK = [1, 0.8, 0.5, 0.2][roomTier(r.life)] * forgeK;
      p.def += effK;
      damageRoom(r, CONFIG.TRAIN_LIFE, '（训练损耗）');
      pushFx(p.x + 0.5, p.y + 0.5, 'train-def');
      log(`训练·防御：全军防御 +${(CONFIG.TRAIN_BONUS * effK).toFixed(2)}（当前 Lv.${p.def.toFixed(1)}`
        + `${forgeK > 1 ? '，【淬炼】' : ''}${effK < 1 ? `，「${TIER_NAME[roomTier(r.life)]}」房效果 ${Math.round(effK * 100)}%` : ''}），房间生命 -${CONFIG.TRAIN_LIFE}。`);
      break;
    }
    case 'rest': {
      if (!spend(1)) break;
      const t0 = roomTier(r.life);
      const before = r.life;
      r.life = Math.min(CONFIG.LIFE_MAX, r.life + CONFIG.REST_LIFE);
      const gained = r.life - before;
      pushFx(p.x + 0.5, p.y + 0.5, 'heal', `+${gained}`);
      log(`休息：房间生命 +${gained}（现 ${r.life}）。`);
      if (roomTier(r.life) < t0) log(`房间修复至「${TIER_NAME[roomTier(r.life)]}」。`);
      if (r.life > 100) {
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
      if (armyTotal() >= cap) { log('房间容量已满，无法招募。', 'bad'); break; }
      if (!spend(2)) break;
      const n = Math.min(CONFIG.RECRUIT_NUM, cap - armyTotal());
      if (act === 'recruit-sword') p.sword += n; else p.shield += n;
      damageRoom(r, n * CONFIG.RECRUIT_LIFE, '（招募损耗）');
      pushFx(p.x + 0.5, p.y + 0.5, 'recruit', `+${n}`);
      log(`招募 ${n} 名${act === 'recruit-sword' ? '剑客' : '盾兵'}，房间生命 -${(n * CONFIG.RECRUIT_LIFE).toFixed(1)}。`);
      break;
    }
    case 'dig':
      if (!r.resource) { log('这里不是资源房，无宝可挖。', 'bad'); break; }
      if (!spend(2)) break;
      r.resource = false;
      pushFx(p.x + 0.5, p.y + 0.5, 'dig');
      gainTreasure(TREASURE_POOL);
      if (Math.random() < 0.3) { S.bombs++; log('额外发现一枚炸弹（库存 +1）。', 'good'); }
      break;
    // ---- 商店房交易（即时，不耗 AP） ----
    case 'shop-open': {
      if (!r.shop) { log('这里不是商店房。', 'bad'); break; }
      openShop(r);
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
      if (!r.shop || r.shopStock.skill <= 0) { log('本店兵法心得已售罄。', 'bad'); break; }
      if (S.wood < 20) { log('木材不足（20 木）。', 'bad'); break; }
      S.wood -= 20; r.shopStock.skill--; S.skillPts++;
      pushFx(p.x + 0.5, p.y + 0.5, 'coin', '+1点');
      log('商店购入：兵法心得，统帅技能点 +1（-20 木）。', 'good');
      break;
    }
    case 'camp':
      if (r.camp) { log('此处已扎营。', 'bad'); break; }
      if (!spend(2)) break;
      r.camp = true;
      pushFx(p.x + 0.5, p.y + 0.5, 'energy');
      log('结营扎寨：敌军进入本房间前需先花一天破营。');
      break;
    case 'disband': {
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
    case 'build-wall': case 'break-wall': {
      const mode = act === 'build-wall' ? 'wall' : 'break';
      S.pendingEdge = S.pendingEdge === mode ? null : mode;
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
      S.pendingCell = S.pendingCell === 'bomb' ? null : 'bomb';
      break;
    }
    case 'strike': {
      if (p.dragoon <= 0 && p.bomber <= 0) { log('没有远程兵种（龙骑士/投弹手）。', 'bad'); break; }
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
      if (!DEBUG_LAYERS && !r.crack) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      gotoUpper('crack', r.crack || 3);
      break;
    }
    case 'use-portal': {
      if (!DEBUG_LAYERS && !r.portal) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      gotoUpper('portal', 1);
      break;
    }
    case 'use-tunnel': {
      if (!DEBUG_LAYERS && !r.tunnel) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      enterAbyss();
      break;
    }
  }
}

function applyEdgeAction(tx, ty) {
  const p = S.player;
  const mode = S.pendingEdge;
  const r = room(p.x, p.y);
  const open = edgeOpen(p.x, p.y, tx, ty);
  if (mode === 'wall') {
    if (!open) { log('该方向已是墙壁。', 'bad'); return; }
    if (S.wood < buildCost()) { log('木材不足。', 'bad'); return; }
    if (!spend(1)) return;
    S.wood -= buildCost();
    S.brokenEdges.delete(edgeKey(p.x, p.y, tx, ty));
    setEdge(p.x, p.y, tx, ty, false);
    pushWallAnim(p.x, p.y, tx, ty, 'wall-build');
    log(`建造·墙：封住了通往 (${tx},${ty}) 的门。`);
  } else if (mode === 'break') {
    if (open) { log('该方向是敞开的门，无需破坏。', 'bad'); return; }
    if (!spend(1)) return;   // 破墙 1 行动点
    setEdge(p.x, p.y, tx, ty, true);
    S.brokenEdges.add(edgeKey(p.x, p.y, tx, ty));
    const wg = resBonus(CONFIG.BREAK_WOOD);   // 玄璜·积贮：破墙木材 +20%
    S.wood += wg;
    damageRoom(r, CONFIG.BREAK_LIFE, '（破墙损毁）');
    damageRoom(room(tx, ty), CONFIG.BREAK_LIFE / 2, '（破墙波及）');
    pushWallAnim(p.x, p.y, tx, ty, 'wall-break');
    log(`破墙而出！木材 +${wg}，本房间生命 -${CONFIG.BREAK_LIFE}。`);
    enforceCapacity();
  }
  S.pendingEdge = null;
  render();
}

function moveTo(x, y) {
  const p = S.player;
  if (Math.abs(x - p.x) + Math.abs(y - p.y) !== 1) return;
  if (room(x, y).collapsed) { log('该房间已坍塌，无法进入。', 'bad'); return; }
  if (!edgeOpen(p.x, p.y, x, y)) { log('此方向是墙壁，无法通行。', 'bad'); return; }
  if (S.freeMoves > 0) { S.freeMoves--; log('【疾风】免费移动。'); }
  else if (!spend(1)) return;
  pushAnim({ kind: 'walk-player', fx: p.x, fy: p.y, x, y, dur: 350 });
  startAnims();
  p.x = x; p.y = y;
  S.selected = room(x, y);
  if (room(x, y).ruined) {
    log(`穿过了废墟 (${x},${y})——此地已无墙壁，敌军亦可通行。`, 'bad');
    if (!room(x, y).scavenged) {
      room(x, y).scavenged = true;
      const wg = resBonus(5);
      S.wood += wg;
      log(`从废墟中回收了可用木料：木材 +${wg}。`, 'good');
    }
  }
  // 我军穿过隔断帘幕：绿光闪烁
  if (room(x, y).partition) pushFx(x + 0.5, y + 0.5, 'part-green', '', 450);
  enforceCapacity();
  log(`离开 → 房间 (${x},${y})。`);
  resolveRoomBattles();
  render();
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
 * 上层（6）：摆渡人亲和·白 / 急急如律令·白 / 传送阵吸引·蓝 / 天照之眼·蓝 / 不沉之誓·紫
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
      if (S.upper) { S.upper.lureTurns = 2; log('使用【传送阵吸引】，2 天内追兵被引向传送阵浮岛。', 'good'); }
      else { log('【传送阵吸引】只能在上层使用。', 'bad'); render(); return; }
      break;
    case 'reveal':
      if (S.upper) { S.upper.revealed = true; log('使用【天照之眼】，金色特异岛与传送阵岛永久标记。', 'good'); }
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
  if (typeof genUpper !== 'function') { log('上层模块未加载。', 'bad'); return; }
  if (!S.upper) genUpper();
  const U = S.upper;
  if (via === 'crack') transferArmy(level * 0.2);
  U.entries++;
  refreshSkyEnemies();
  // 落点：裂缝落上层裂缝岛，传送阵落上层传送阵岛
  const spots = U.islands.filter(i => (via === 'crack' ? i.crack > 0 : i.portal));
  const dest = spots[Math.floor(Math.random() * spots.length)] || U.islands[0];
  U.playerIsl = dest.id;
  S.layer = 'upper';
  S.selected = null;
  pushAnim({ kind: 'warp', mode: via === 'crack' ? 'crack' : 'portal', dest: 'upper', dur: 950 });
  startAnims();
  log(`你穿越${via === 'crack' ? '裂缝' : '传送阵'}，升上了「天空之城」。`, 'day');
  if (typeof skyResolveBattles === 'function') skyResolveBattles(); // 落点有敌军立即接战
  buildActionPanel();
}

function gotoMid(via, level) {
  if (via === 'crack') transferArmy(level * 0.2);
  S.midEntries++;
  refreshMidEnemies();
  const spots = S.rooms.filter(r => (via === 'crack' ? r.crack > 0 : r.portal) && !r.collapsed);
  const dest = spots[Math.floor(Math.random() * spots.length)] || room(S.spawn.x, S.spawn.y);
  S.player.x = dest.x; S.player.y = dest.y;
  S.layer = 'mid';
  S.selected = dest;
  pushAnim({ kind: 'warp', mode: via === 'crack' ? 'crack' : 'portal', dest: 'mid', dur: 950 });
  startAnims();
  log(`你穿越${via === 'crack' ? '裂缝' : '传送阵'}，降回了「大地之殇」。`, 'day');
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
  if (S.tunnelsUsed >= 3) { log('暗黑甬道已经彻底关闭（最多进入 3 次）。', 'bad'); return; }
  if (typeof genLower !== 'function') { log('下层模块未加载。', 'bad'); return; }
  S.returnRoom = { x: S.player.x, y: S.player.y };
  S.tunnelsUsed++;
  genLower();
  S.layer = 'lower';
  S.selected = null;
  pushAnim({ kind: 'warp', mode: 'tunnel', dest: 'lower', dur: 1000 });
  startAnims();
  log(`你踏入暗黑甬道，坠入「地底深渊」。地面时间将流逝 ${S.lower.outsideDays} 天！`, 'day');
  buildActionPanel();
}

/* ---------------- 敌军 AI（中层） ---------------- */
function spawnEnemies() {
  const init = CONFIG.INIT_SWORD + CONFIG.INIT_SHIELD;
  const d = bfsDist(S.spawn.x, S.spawn.y);
  const at = (dist) => S.rooms.filter(r => d[idx(r.x, r.y)] === dist && !r.base);
  const rndType = () => UNIT_TYPES[Math.floor(Math.random() * UNIT_TYPES.length)];
  // 近敌：距出生点 3~4 步（取不到就放宽到 2~5，再不行任意可达房）
  let nearPool = at(3).concat(at(4));
  if (!nearPool.length) nearPool = at(2).concat(at(5));
  if (!nearPool.length)
    nearPool = S.rooms.filter(r => !r.base && d[idx(r.x, r.y)] >= 1 && d[idx(r.x, r.y)] !== Infinity);
  const near = nearPool[Math.floor(Math.random() * nearPool.length)];
  const ns = Math.round(init * CONFIG.ENEMY_NEAR);
  S.enemies.push({ id: 1, x: near.x, y: near.y, size: ns, base: ns, guard: false, type: rndType() });
  // 远敌：距出生点 ≥6 步（不足则逐级放宽），不压出生点与大本营
  let farMin = 6;
  let farPool = [];
  while (farPool.length < 4 && farMin > 2)
    farPool = S.rooms.filter(r => !r.base && !(r.x === near.x && r.y === near.y)
      && d[idx(r.x, r.y)] >= --farMin && d[idx(r.x, r.y)] !== Infinity);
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
    return true;
  }
  e.x = best[0]; e.y = best[1];
  // 敌军进入隔断帘幕的房间：红光闪烁
  if (room(e.x, e.y).partition) pushFx(e.x + 0.5, e.y + 0.5, 'part-red', '', 450);
  return true;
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
    enemyStep(e, tx, ty, d);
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
    r: S.rooms.some(q => q.portal && Math.abs(q.x - c.x) + Math.abs(q.y - c.y) <= 3) ? 7 : 5,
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
    enemyStep(e, tx, ty, mainD);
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
  if (pr.life > 100 && S.layer === 'mid') {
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
  for (const e of enemiesAt(p.x, p.y)) {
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
    if (battle(e.size, `追兵 #${e.id}（${TYPE_CN[e.type]}）`, e.type, true)) S.enemies = S.enemies.filter(x => x !== e);
    else return;
  }
  bomberSplash(enemiesAt(p.x, p.y));
  S.enemies = S.enemies.filter(e => e.size > 0);
}

/* ---------------- 回合 / 天数 ---------------- */
function endDay() {
  if (S.over) return;

  // 上/下层走各自的日结
  if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].endDay) {
    UI[S.layer].endDay();
    render();
    return;
  }

  const p = S.player;
  const r = room(p.x, p.y);

  if (r.life > 100) {
    // 安全房：单一成本（每日消耗房间生命），敌军徘徊不前
    const cost = S.passive.safeDelay ? CONFIG.SAFE_LIFE_COST / 2 : CONFIG.SAFE_LIFE_COST;
    damageRoom(r, cost, '（安全房消耗）');
    log(`安全房庇护：房间生命 -${cost}${S.passive.safeDelay ? '（延时生效）' : ''}。`);
  }

  // 超载驻扎：超编驻军每日压损房间（兵力反向消耗地图）
  const overCap = armyTotal() - roomCap(r);
  if (overCap > 0 && !r.ruined && !r.collapsed) {
    const dmg = Math.ceil(overCap / 5);
    damageRoom(r, dmg, '（超载驻扎）');
    log(`驻军超编 ${overCap} 人，房间不堪重压，生命 -${dmg}。`, 'bad');
    // 危房养不起超编军队：每日强制逃散超编部分的 25%（计入战死）
    if (roomTier(r.life) === 3) {
      const desert = Math.ceil(overCap * 0.25);
      let n = desert;
      while (n-- > 0 && armyTotal() > 0) {
        const t = UNIT_TYPES.reduce((a, b) => (S.player[a] >= S.player[b] ? a : b));
        S.player[t]--; S.deadTotal++;
      }
      log(`危房不堪重负，${desert} 名士兵连夜逃散（计入战死）。`, 'bad');
    }
  }

  const enemyPosBefore = {};
  for (const e of S.enemies) enemyPosBefore[e.id] = [e.x, e.y];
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
    if (!er.base && !er.collapsed && !er.ruined) damageRoom(er, 2, '（敌军蹂躏）');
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
    w.size = Math.round(w.size * 1.2);
    log(`追兵完成整补：最弱的一支恢复至 ${w.size} 人。`, 'bad');
  }

  rebuildRooms();

  S.day++;
  dailyRefresh();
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
    if (now - a.start >= a.dur) anims.splice(i, 1);
  }
  drawMap();
  drawAnims(now);
  if (anims.length) requestAnimationFrame(animLoop);
  else animRunning = false;
}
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
/* 墙体动画专用：wall-build 木板升起 / wall-break 碎裂坍塌（房间边中点） */
function pushWallAnim(x1, y1, x2, y2, kind) {
  pushAnim({ kind, wx: (x1 + x2 + 1) / 2, wy: (y1 + y2 + 1) / 2, dur: 620 });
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
  } else if (a.style === 'shield') {
    ctx.strokeStyle = `rgba(90,140,200,${0.9 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 8, 7 + k * 8, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
  }
}
function drawWallAnim(a, t) {
  const [sx, sy] = proj(a.wx, a.wy);
  if (a.kind === 'wall-build') {
    // 木板从地面逐段升起
    const h = WALL_H * Math.min(1, t * 1.3);
    ctx.fillStyle = '#a68458';
    ctx.fillRect(sx - T * 0.28, sy - h, T * 0.56, h);
    ctx.strokeStyle = 'rgba(100,70,30,.5)'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(sx - T * 0.28 + i * T * 0.14, sy - h); ctx.lineTo(sx - T * 0.28 + i * T * 0.14, sy); ctx.stroke();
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
function drawAnims(now) {
  for (const a of anims) {
    const t = (now - a.start) / a.dur;
    if (t < 0 || t >= 1) continue;
    if (a.kind === 'warp') {
      // 层间转场：颜色=目的地层主色，效果=旅行方式，中央标注目的层名
      const DEST = {
        upper: { tag: '上 层', name: '天空之城', bg: [191, 224, 244], text: '#2c4f84', accent: [255, 255, 255] },
        mid:   { tag: '中 层', name: '大地之殇', bg: [238, 224, 192], text: '#6a4a2a', accent: [166, 132, 88] },
        lower: { tag: '下 层', name: '地底深渊', bg: [22, 17, 36],  text: '#cfc4ec', accent: [150, 120, 220] },
      };
      const d = DEST[a.dest] || DEST.mid;
      const k = t;
      const cover = k < 0.5 ? k * 2 : (1 - k) * 2;   // 0→1→0 遮盖曲线
      const [br, bg_, bb] = d.bg;
      ctx.fillStyle = `rgba(${br},${bg_},${bb},${cover * 0.94})`;
      ctx.fillRect(0, 0, VW, VH);
      const [ar, ag, ab] = d.accent;
      if (a.mode === 'crack') {
        // 裂缝：螺旋涡流
        for (let i = 0; i < 4; i++) {
          ctx.strokeStyle = `rgba(${ar},${ag},${ab},${cover * (0.9 - i * 0.18)})`;
          ctx.lineWidth = 2.5;
          const r = (1 - cover * 0.85) * (60 + i * 45);
          ctx.beginPath(); ctx.arc(VW / 2, VH / 2, r, i * 1.3 + k * 4, i * 1.3 + k * 4 + Math.PI * 1.4); ctx.stroke();
        }
      } else if (a.mode === 'portal') {
        // 传送阵：金光扩散环
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = `rgba(217,169,65,${cover * (0.8 - i * 0.2)})`;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(VW / 2, VH / 2, 40 + k * (200 + i * 120), 0, Math.PI * 2); ctx.stroke();
        }
      } else if (a.mode === 'tunnel') {
        // 暗黑甬道：坠落流萤
        for (let i = 0; i < 14; i++) {
          const ex = ((i * 397) % 100) / 100 * VW, ey = (((i * 613) % 100) / 100 + k * 0.8) * VH % VH;
          ctx.fillStyle = `rgba(${ar},${ag},${ab},${cover * 0.6})`;
          ctx.beginPath(); ctx.arc(ex, ey, 1.5, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // surface：自深渊升起的光
        const g = ctx.createLinearGradient(0, VH, 0, 0);
        g.addColorStop(0, `rgba(255,246,220,${cover * 0.9})`);
        g.addColorStop(1, 'rgba(255,246,220,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, VW, VH * (0.3 + cover * 0.7));
      }
      // 目的层名标注（遮盖过半时浮现，随遮盖消退）
      const ta = Math.max(0, Math.min(1, (cover - 0.45) / 0.5));
      if (ta > 0) {
        ctx.save();
        ctx.globalAlpha = ta;
        ctx.textAlign = 'center';
        ctx.fillStyle = d.text;
        ctx.shadowColor = a.dest === 'lower' ? 'rgba(150,120,220,.6)' : 'rgba(255,255,255,.8)';
        ctx.shadowBlur = 12;
        ctx.font = '600 17px sans-serif';
        ctx.fillText(d.tag, VW / 2, VH / 2 - 34);
        ctx.font = 'bold 44px sans-serif';
        ctx.fillText(d.name, VW / 2, VH / 2 + 16);
        ctx.restore();
      }
      continue;
    }
    if (a.kind === 'fx') { drawFx(a, t); continue; }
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

/* 中层跟随相机：固定缩放，以玩家为视觉中心（元气骑士式，不夹边）。
 * 视觉中心随玩家在地图中的位置动态偏移：身处角落时更多展示地图内侧，
 * 并整体偏左上避开右侧/底部面板的遮挡区 */
function setCamera() {
  const p = S.player;
  T = Math.min(VW / 9, VH / 4.5);
  const fx = (p.x + 0.5) / CONFIG.W, fy = (p.y + 0.5) / CONFIG.H;
  const cx = VW * (0.44 + (fx - 0.5) * 0.32);
  const cy = VH * (0.42 + (fy - 0.5) * 0.28);
  OX = cx - (p.x + 0.5 + (p.y + 0.5) * PROJ_DX) * T;
  OY = cy - (p.y + 0.5) * PROJ_DY * T + WALL_H * 0.4;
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

/* 设施图标（替代 emoji）：裂缝/传送阵/甬道/宝箱/密封/大本营/撤退旗/死胡同牌 */
function drawIcon(x, y, sc, kind) {
  ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
  // 地面落影（所有设施统一，托出立体感）
  ctx.fillStyle = 'rgba(60,40,15,.25)';
  ctx.beginPath(); ctx.ellipse(0, 1.4, kind === 'base' ? 9 : 7, 2.2, 0, 0, Math.PI * 2); ctx.fill();
  if (kind === 'crack') {
    // 裂缝：悬浮紫色旋涡 + 光晕
    const glow = ctx.createRadialGradient(0, -4, 1, 0, -4, 9);
    glow.addColorStop(0, 'rgba(190,140,240,.7)'); glow.addColorStop(1, 'rgba(120,70,180,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -4, 9, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = `rgba(150,90,200,${0.95 - i * 0.22})`; ctx.lineWidth = 2 - i * 0.4;
      ctx.beginPath(); ctx.arc(0, -4, 3 + i * 2.6, i * 1.1, i * 1.1 + Math.PI * 1.5); ctx.stroke();
    }
    ctx.fillStyle = '#2a1a44'; ctx.beginPath(); ctx.arc(0, -4, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9a0f0'; ctx.beginPath(); ctx.arc(0, -4, 1.1, 0, Math.PI * 2); ctx.fill();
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
    // 宝箱：正面/箱盖分色 + 金箍锁扣（密封房挂锁）
    ctx.fillStyle = '#6e3f1c'; ctx.fillRect(-6, -3, 12, 6);
    ctx.fillStyle = '#8a5426'; ctx.fillRect(-6, -3, 12, 1.2);
    ctx.fillStyle = '#a8743a'; ctx.fillRect(-6, -6.5, 12, 4);
    ctx.fillStyle = '#c8924e'; ctx.fillRect(-6, -6.5, 12, 1.4);
    ctx.fillStyle = '#d9a441'; ctx.fillRect(-1.1, -6.5, 2.2, 9.5);
    ctx.fillStyle = '#8a6a20'; ctx.fillRect(-1.7, -2.8, 3.4, 2.8);
    if (kind === 'sealed') {
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(0, -8.2, 2.2, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#e8dcc0'; ctx.fillRect(-2, -8.4, 4, 3.6);
      ctx.fillStyle = '#6e3f1c'; ctx.beginPath(); ctx.arc(0, -7, 0.7, 0, Math.PI * 2); ctx.fill();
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
    // 商店：条纹雨棚货摊 + 棚柱
    ctx.strokeStyle = '#6a4a2f'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-6.5, 3); ctx.lineTo(-6.5, -8); ctx.moveTo(6.5, 3); ctx.lineTo(6.5, -8); ctx.stroke();
    ctx.fillStyle = '#8a6a42'; ctx.fillRect(-6, -1, 12, 4.5);
    ctx.fillStyle = '#6e5232'; ctx.fillRect(-6, 2.2, 12, 1.3);
    ctx.fillStyle = '#b03a2e';
    ctx.beginPath();
    ctx.moveTo(-8, -3); ctx.lineTo(-6.5, -8.5); ctx.lineTo(6.5, -8.5); ctx.lineTo(8, -3);
    for (let i = 0; i < 4; i++) ctx.lineTo(6.5 - i * 4.4 - 2.2, -3), ctx.lineTo(6.5 - i * 4.4 - 2.2, -8.5), ctx.lineTo(6.5 - i * 4.4 - 4.4, -8.5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f0e6d0';
    for (let i = 0; i < 3; i++) ctx.fillRect(-6.5 + i * 4.4 + 2.2, -8.5, 2.2, 5.5);
    ctx.fillStyle = '#d9a441';
    ctx.fillRect(-3.4, 0, 2.6, 3); ctx.fillRect(1, 0, 2.6, 3);
  } else if (kind === 'sign') {
    // 死胡同：木牌 + 红叉警示
    ctx.strokeStyle = '#5a4526'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, -5); ctx.stroke();
    ctx.fillStyle = '#a88458'; ctx.fillRect(-5, -10.5, 10, 5.5);
    ctx.fillStyle = '#c09a68'; ctx.fillRect(-5, -10.5, 10, 1.6);
    ctx.strokeStyle = '#6a4a2f'; ctx.lineWidth = 0.9;
    ctx.strokeRect(-5, -10.5, 10, 5.5);
    ctx.strokeStyle = '#b03a2e'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-2.4, -9.4); ctx.lineTo(2.4, -6.2);
    ctx.moveTo(2.4, -9.4); ctx.lineTo(-2.4, -6.2); ctx.stroke();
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

/* ---------------- 中层绘制 ---------------- */
function drawFloor(r) {
  const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
        C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);

  if (r.ruined) {
    // 废墟：统一浅木色地面 + 裂纹
    poly([A, B, C, D], (r.x + r.y) % 2 ? '#eaddc5' : '#e7dcc2');
    let s = idx(r.x, r.y) * 313 + 17;
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    ctx.strokeStyle = 'rgba(120,80,40,.35)'; ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const t1 = 0.1 + rnd() * 0.8, t2 = 0.1 + rnd() * 0.8;
      ctx.beginPath();
      ctx.moveTo(lerp2(A, B, t1)[0], lerp2(A, B, t1)[1]);
      ctx.lineTo(lerp2(D, C, t2)[0], lerp2(D, C, t2)[1]);
      ctx.stroke();
    }
    // 木屑碎块
    for (let i = 0; i < 5; i++) {
      const P = lerp2(lerp2(A, B, rnd()), lerp2(D, C, rnd()), rnd());
      ctx.fillStyle = ['#e7dcc2', '#eaddc5', '#f2e6cc'][i % 3];
      ctx.beginPath();
      ctx.moveTo(P[0] - 3, P[1]); ctx.lineTo(P[0], P[1] - 2 - rnd() * 3); ctx.lineTo(P[0] + 3, P[1]);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(100,70,40,.7)'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
    const M = lerp2(lerp2(A, B, 0.5), lerp2(D, C, 0.5), 0.5);
    ctx.fillText('废墟（可通行）', M[0], M[1]);
    return;
  }

  poly([A, B, C, D], '#e7dcc2');

  if (r.collapsed) {
    let s = idx(r.x, r.y) * 131 + 7;
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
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
  const grad = ctx.createLinearGradient(0, A[1], 0, C[1]);
  grad.addColorStop(0, '#f5ead0'); grad.addColorStop(0.5, '#efe3c8'); grad.addColorStop(1, '#e7dcc2');
  poly([A, B, C, D], grad, 'rgba(160,120,70,.25)');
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
  // 腐烂分档：磨损/破损/危房
  const tier = roomTier(r.life);
  if (tier >= 1) drawRot(A, B, C, D, r, tier);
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
  poly([D, C, [C[0], C[1] + 6], [D[0], D[1] + 6]], '#a68458');
  const bl = Math.hypot(C[0] - D[0], C[1] - D[1]) - 6;
  ctx.fillStyle = 'rgba(0,0,0,.2)';
  ctx.fillRect(D[0] + 3, D[1] + 1.5, bl, 3.5);
  ctx.fillStyle = r.life > 100 ? '#4a9ae8' : r.life > 50 ? '#5da85f' : r.life > 20 ? '#c9a227' : '#c0392b';
  ctx.fillRect(D[0] + 3, D[1] + 1.5, bl * Math.min(1, r.life / CONFIG.LIFE_MAX), 3.5);
  ctx.fillStyle = 'rgba(70,48,20,.6)'; ctx.font = '9px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(`${r.x},${r.y}`, A[0] + 3, A[1] + 10);
  ctx.textAlign = 'right'; ctx.font = 'bold 10px sans-serif';
  ctx.fillText(String(r.life), B[0] - 4, B[1] + 11);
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
  const adjacent = Math.abs(r.x - p.x) + Math.abs(r.y - p.y) === 1;
  const dist2 = Math.abs(r.x - p.x) + Math.abs(r.y - p.y) <= 2;
  if (!S.over && S.pendingCell === 'strike' && dist2 && enemiesAt(r.x, r.y).length)
    poly([A, B, C, D], 'rgba(192,57,43,.22)');
  else if (!S.over && adjacent && !r.collapsed && S.pendingEdge)
    poly([A, B, C, D], 'rgba(217,123,58,.28)');
  else if (!S.over && adjacent && !r.collapsed && edgeOpen(p.x, p.y, r.x, r.y))
    poly([A, B, C, D], 'rgba(90,140,200,.20)');
  if (S.hover && S.hover.x === r.x && S.hover.y === r.y)
    poly([A, B, C, D], 'rgba(255,255,255,.18)');
  if (r.x === p.x && r.y === p.y)
    poly([A, B, C, D], null, '#d9a441', 2.5);
}

function drawContents(r, distP) {
  if (r.collapsed || r.ruined) return;
  const p = S.player;
  // 设施图标（实体模型，替代 emoji）
  const icons = [];
  if (r.base) icons.push('base');
  if (r.shop) icons.push('shop');
  if (r.sealed) icons.push('sealed'); else if (r.resource) icons.push('chest');
  if (r.crack) icons.push('crack');
  if (r.portal) icons.push('portal');
  if (r.tunnel) icons.push('tunnel');
  if (S.retreat && S.retreat.x === r.x && S.retreat.y === r.y) icons.push('retreat');
  if (r.deadEnd && !r.sealed && !r.base) icons.push('sign');
  if (icons.length) {
    const M = proj(r.x + 0.5, r.y + 0.18);
    icons.forEach((k, i) =>
      drawIcon(M[0] + (i - (icons.length - 1) / 2) * T * 0.2, M[1] + 4, T / 62, k));
    if (r.base && S.garrison > 0) {
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#a03024';
      ctx.fillText(String(S.garrison), M[0], M[1] + 18);
    }
  }
  if (r.area > 1) {
    ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(90,60,20,.6)';
    const M2 = proj(r.x + 0.5, r.y + 0.06);
    ctx.fillText(`⛶${r.area}`, M2[0], M2[1] + 4);
  }
  if (r.camp) {
    const [tx, ty] = proj(r.x + 0.8, r.y + 0.72);
    drawCamp(tx, ty, T / 85);
  }
  const groups = [];
  if (r.x === p.x && r.y === p.y && armyTotal() > 0) {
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
    const visible = distP[idx(e.x, e.y)] <= CONFIG.VISION || r.base || e.guard || (isCmdr('bai') && !e.guard);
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
    for (let i = 0; i < grp.kinds.length; i++) {
      const k = gi++;
      const col = k % 4, row = Math.floor(k / 4);
      const [ax, ay] = proj(r.x + 0.26 + col * 0.16 + ox, r.y + 0.34 + row * 0.15 + oy);
      drawSoldier(ax, ay, T / 95, grp.kinds[i]);
    }
    const last = gi - 1;
    const [lx, ly] = proj(r.x + 0.26 + (last % 4) * 0.16 + 0.12 + ox, r.y + 0.34 + Math.floor(last / 4) * 0.15 + oy);
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = grp.enemy ? '#a03024' : '#2c4f84';
    ctx.fillText(String(grp.count) + (grp.enemy && grp.type ? '·' + TYPE_CN[grp.type][0] : ''), lx, ly);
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
    if (!r.edges.n) items.push({ key: floorKey + 0.02 * T, fn: () => {
      const A = proj(r.x, r.y), B = proj(r.x + 1, r.y);
      const key = edgeKey(r.x, r.y, r.x, r.y - 1);
      if (r.y > 0 && S.brokenEdges.has(key)) drawRubble(A, B, idx(r.x, r.y));
      else drawWall3D(A, B, [PROJ_DX * T * WALL_T, PROJ_DY * T * WALL_T]);
    } });
    if (!r.edges.w) items.push({ key: midKey - 0.02 * T, fn: () => {
      const A = proj(r.x, r.y), B = proj(r.x, r.y + 1);
      const key = edgeKey(r.x, r.y, r.x - 1, r.y);
      if (r.x > 0 && S.brokenEdges.has(key)) drawRubble(A, B, idx(r.x, r.y) + 3);
      else drawWall3D(A, B, [WALL_T * T, 0]);
    } });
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
      drawWall3D(A, B, [-PROJ_DX * T * WALL_T, -PROJ_DY * T * WALL_T]);
    } });
    if (r.x === CONFIG.W - 1 && !r.edges.e) items.push({ key: midKey + 0.03 * T, fn: () => {
      const A = proj(r.x + 1, r.y), B = proj(r.x + 1, r.y + 1);
      drawWall3D(A, B, [-WALL_T * T, 0]);
    } });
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

  // 可见房间的隔断廊桥：在迷雾之后 crisp 重画，拱顶探入身后雾区也保持清晰
  for (const r of S.rooms) {
    if (!r.partition || r.collapsed || r.ruined) continue;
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
    if (!known) continue;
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
    if (r.base) dot('#a03024');
    else if (r.shop) dot('#c96a2a');
    else if (r.portal) dot('#e8a33d');
    else if (r.crack) dot('#3f6fb5');
    else if (r.tunnel) dot('#4a3f5f');
    else if (r.resource) dot('#c9a227');
    if (S.retreat && S.retreat.x === r.x && S.retreat.y === r.y) dot('#6f97b0');
  }
  // 可见敌军：红点（严格视野内才显示；白泽·先机：追兵全图标记）
  for (const e of S.enemies) {
    if (distP[idx(e.x, e.y)] > CONFIG.VISION && !(isCmdr('bai') && !e.guard)) continue;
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

function drawMap() {
  drawMinimap();
  if (!ctx || !ctx.clearRect) return;
  ctx.clearRect(0, 0, VW, VH);
  if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].draw) { UI[S.layer].draw(); return; }
  drawMidMap();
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
  cv.addEventListener('click', (e) => {
    if (S.over) return;
    if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].click) { UI[S.layer].click(e.offsetX, e.offsetY); return; }
    const cell = cellFromScreen(e.offsetX, e.offsetY);
    if (cell) onCellClick(cell.x, cell.y);
  });
  cv.addEventListener('mousemove', (e) => {
    if (S.layer !== 'mid') return;
    const cell = cellFromScreen(e.offsetX, e.offsetY);
    const changed = JSON.stringify(cell) !== JSON.stringify(S.hover);
    if (changed) { S.hover = cell; drawMap(); }
  });
}

function onCellClick(x, y) {
  if (S.over) return;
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
    if (t.base) { log('大本营有王国之子坐镇，炸弹无法奏效。', 'bad'); render(); return; }
    if (t.collapsed || t.ruined) { log('那里已经是废墟了。', 'bad'); render(); return; }
    if (!spend(1)) { render(); return; }
    S.bombs--;
    const detonate = () => {
      pushFx(x + 0.5, y + 0.5, 'boom', '', 750);
      if (x === p.x && y === p.y) log('你在自己脚下引爆炸弹——这是焦土之策！', 'bad');
      collapseRoom(t, '（炸弹）');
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
  const adjacent = Math.abs(x - p.x) + Math.abs(y - p.y) === 1;
  // 疾风 Lv3：免费移动可跨 2 格（缩地瞬移到已探索房间）
  const distC = Math.abs(x - p.x) + Math.abs(y - p.y);
  if (distC === 2 && isCmdr('bai') && S.skills.a >= 3 && S.freeMoves > 0
    && !room(x, y).collapsed && S.explored.has(idx(x, y))) {
    S.freeMoves--;
    pushAnim({ kind: 'walk-player', fx: p.x, fy: p.y, x, y, dur: 450 });
    startAnims();
    p.x = x; p.y = y; S.selected = room(x, y);
    log(`【疾风·缩地】缩地成寸，瞬移至 (${x},${y})。`, 'good');
    resolveRoomBattles();
    render();
    return;
  }
  if (S.pendingEdge && adjacent) { applyEdgeAction(x, y); return; }
  if (adjacent) { moveTo(x, y); return; }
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
    ['build-wall', '建造·墙 (1+5木)'],
    ['build-part-h', '建造·隔断·横 (1+5木)'], ['build-part-v', '建造·隔断·纵 (1+5木)'],
    ['break-wall', '破坏墙壁 (1)'], ['use-bomb', '使用炸弹 (1)'],
    ['strike', '远程打击 (1)'],
    ['camp', '结营扎寨 (2)'],
    ['disband', '遣散换点 (0)'],
    ['use-crack', '进入裂缝 (1)'], ['use-portal', '使用传送阵 (1)'],
    ['use-tunnel', '进入暗黑甬道 (1)'],
    ['retreat', '撤退 · 全身而退'],
  ],
  can(act) {
    const p = S.player, r = room(p.x, p.y);
    switch (act) {
      case 'dig': return r.resource;
      case 'shop-open': return !!r.shop;
      case 'shop-bomb': return r.shop && r.shopStock.bomb > 0 && S.wood >= 8;
      case 'shop-treasure': return r.shop && r.shopStock.treasure > 0 && S.wood >= 15;
      case 'shop-skill': return r.shop && r.shopStock.skill > 0 && S.wood >= 20;
      case 'retreat': return S.retreat && p.x === S.retreat.x && p.y === S.retreat.y;
      case 'use-crack': return DEBUG_LAYERS || r.crack > 0;
      case 'use-portal': return DEBUG_LAYERS || r.portal;
      case 'use-tunnel': return (DEBUG_LAYERS || r.tunnel) && S.tunnelsUsed < 3;
      case 'build-part-h': case 'build-part-v':
        return !r.partition && !r.collapsed && !r.ruined && !r.base;
      case 'use-bomb': return S.bombs > 0;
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
    const tags = [];
    if (sel.base) tags.push('大本营');
    if (sel.shop) tags.push(`🏪商店（炸弹 8木/宝藏 15木/技能点 20木）`);
    if (sel.resource && !sel.sealed) tags.push('💰资源房');
    if (sel.sealed) tags.push('🔒密封宝藏房（破墙进入）');
    if (sel.deadEnd) tags.push('📍死胡同（单向通路）');
    if (sel.shortcut) tags.push('⚡捷径邻接（破墙大幅缩短行军）');
    if (sel.camp) tags.push('营寨');
    if (sel.partition) tags.push(sel.partition === 'h' ? '隔断·横（挡敌军南北穿行）' : '隔断·纵（挡敌军东西穿行）');
    if (sel.life > 100) tags.push('安全房');
    if (sel.ruined) tags.push('🏚️废墟（永久融合通道，可通行，无容量）');
    if (sel.area > 1) tags.push(`⛶ 大房间（${sel.area} 格，容量加成，适合会战）`);
    if (sel.collapsed) tags.push(`空地（${sel.respawn} 天后重建）`);
    if (!sel.collapsed && !sel.ruined && !sel.base && roomTier(sel.life) === 3)
      tags.push('⚠️危房（低生命，可诱发坍塌/即将合并）');
    if (sel.crack) tags.push(`${sel.crack} 级裂缝`);
    if (sel.portal) tags.push('传送阵');
    if (sel.tunnel) tags.push('暗黑甬道');
    if (S.retreat && S.retreat.x === sel.x && S.retreat.y === sel.y) tags.push('撤退点');
    const doors = Object.entries(sel.edges).filter(([, v]) => v).map(([k]) => ({ n: '北', e: '东', s: '南', w: '西' }[k])).join('、') || '无';
    const doorCount = Object.values(sel.edges).filter(Boolean).length;
    const areaTxt = (sel.collapsed || sel.ruined) ? '—' : TIER_NAME[roomTier(sel.life)];
    let hint = '';
    if (sel.sealed) hint = '<br><span style="color:#c9a227;">⚠ 密封房：必须从邻室破墙进入！内有宝藏。</span>';
    else if (sel.deadEnd) hint = '<br><span style="color:#8a6a2f;">💡 死胡同：唯一进出口，利于防守但无退路。</span>';
    else if (sel.shortcut) hint = '<br><span style="color:#d9a441;">⚡ 捷径：相邻墙壁打破可大幅缩短行军。</span>';
    return `坐标 (${sel.x},${sel.y})　${tags.length ? tags.join(' · ') : '<span class="dim">普通房间</span>'}<br>` +
      `生命力 <b>${sel.collapsed ? 0 : sel.life}</b> / ${CONFIG.LIFE_MAX}　状态 ${areaTxt}　容量 ${roomCap(sel)}　门数 ${doorCount}<br>` +
      `门：${doors}${hint}`;
  },
};

/* ---------------- 中层商店弹窗（元气骑士风） ---------------- */
const SHOP_ITEMS = [
  { key: 'bomb', name: '炸弹', price: 8, desc: '掷向 2 格内任意房间：整房坍塌，房内敌军活埋' },
  { key: 'treasure', name: '神秘宝藏', price: 15, desc: '商人也不知底细的货色——随机获得一件宝藏' },
  { key: 'skill', name: '兵法心得', price: 20, desc: '一卷行军纪要：统帅技能点 +1' },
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
      drawIcon(85, 96, 5.5, 'shop');                       // 雨棚货摊
      if (typeof drawFerryman === 'function') drawFerryman(152, 86, 2.6);  // 商人
      else drawSoldier(152, 86, 2.6, 'sword');
    } finally { ctx = saveCtx; }
  }
  const wrap = $('#shop-items');
  wrap.innerHTML = '';
  for (const it of SHOP_ITEMS) {
    const stock = r.shopStock[it.key];
    const card = document.createElement('div');
    card.className = 'shop-card' + (stock <= 0 ? ' soldout' : '');
    card.innerHTML =
      `<span class="si-stock">库存 ${stock}</span>` +
      `<canvas width="64" height="52"></canvas>` +
      `<div class="si-name">${it.name}</div>` +
      `<div class="si-desc">${it.desc}</div>` +
      `<div class="si-price">🪵 ${it.price}</div><br>` +
      `<button ${stock <= 0 ? 'disabled' : ''}>购 买</button>`;
    drawShopItemIcon(card.querySelector('canvas'), it.key);
    card.querySelector('button').addEventListener('click', () => buyShopItem(r, it, card));
    wrap.appendChild(card);
  }
  $('#shop-wood').textContent = `持有木材：🪵 ${S.wood}`;
  $('#btn-shop-close').onclick = () => { m.classList.add('hidden'); render(); };
  m.classList.remove('hidden');
}
function buyShopItem(r, it, card) {
  if (r.shopStock[it.key] <= 0) return;
  if (S.wood < it.price) {
    log(`木材不足（${it.name} 需 ${it.price} 木）。`, 'bad');
    card.classList.remove('denied'); void card.offsetWidth;   // 重触抖动
    card.classList.add('denied');
    return;
  }
  S.wood -= it.price; r.shopStock[it.key]--;
  // 发货
  if (it.key === 'bomb') S.bombs++;
  else if (it.key === 'treasure') gainTreasure(TREASURE_POOL);
  else { S.skillPts++; log('兵法心得入手：统帅技能点 +1（可在军队面板分配）。', 'good'); }
  log(`商店购入：${it.name} ×1（-${it.price} 木）。`, 'good');
  // 购买动画：卡片弹跳+金光、价签飘字、地图金币特效
  card.classList.remove('bought'); void card.offsetWidth;
  card.classList.add('bought');
  const fly = document.createElement('span');
  fly.className = 'shop-fly';
  fly.textContent = `-🪵${it.price}`;
  card.appendChild(fly);
  setTimeout(() => fly.remove(), 950);
  const woodEl = $('#shop-wood');
  woodEl.textContent = `持有木材：🪵 ${S.wood}`;
  woodEl.classList.remove('pulse'); void woodEl.offsetWidth; woodEl.classList.add('pulse');
  const p = S.player;
  pushFx(p.x + 0.5, p.y + 0.5, 'coin', `-${it.price}木`);
  // 库存刷新
  card.querySelector('.si-stock').textContent = `库存 ${r.shopStock[it.key]}`;
  if (r.shopStock[it.key] <= 0) {
    card.classList.add('soldout');
    card.querySelector('button').disabled = true;
  }
  render();
}

function buildActionPanel() {
  const box = $('#actions');
  box.innerHTML = '';
  for (const [act, label] of UI[S.layer].buttons) {
    const b = document.createElement('button');
    b.dataset.act = act;
    b.textContent = label;
    b.addEventListener('click', () => doAction(act));
    box.appendChild(b);
  }
}

/* ---------------- 面板渲染 ---------------- */
function render() {
  const p = S.player;
  if (document.body) document.body.dataset.layer = S.layer;   // 层主题（下层暗色 UI）

  // 天数：下层显示深渊天数（外界时间冻结中）
  $('#st-day').textContent = S.layer === 'lower' && S.lower
    ? `深渊第 ${S.lower.day}/20 天`
    : `第 ${S.day} 天`;
  const layerEl = $('#st-layer');
  if (layerEl) layerEl.textContent = UI[S.layer].name;
  $('#st-ap').textContent = '行动点 ' + '●'.repeat(S.ap) + '○'.repeat(Math.max(0, CONFIG.AP_PER_DAY - S.ap));
  $('#st-wood').textContent = `木材 ${S.wood} · 炸弹 ${S.bombs} · 金币 ${S.gold}`;
  $('#st-army').textContent = `兵力 ${armyTotal()}`;
  const rageEl = $('#st-rage');
  if (rageEl) {
    if (S.layer === 'lower' && S.lower) { rageEl.classList.remove('hidden'); rageEl.textContent = `怨气 ${Math.round(S.lower.rage)}%`; }
    else rageEl.classList.add('hidden');
  }
  $('#objective').textContent = S.over ? '' : UI[S.layer].objective();

  drawMap();

  // 军队卡片（元气骑士风：图标卡 + 角色定位）
  const roles = { sword: '近战 · 克投弹', shield: '前排 · 克龙骑', dragoon: '远程单体 · 克剑客', bomber: '远程范围 · 克盾兵' };
  const uLv = { sword: `攻 Lv.${p.atk.toFixed(1)}`, shield: `防 Lv.${p.def.toFixed(1)}`, dragoon: '', bomber: '' };
  $('#army-info').innerHTML =
    `<div class="unit-cards">` +
    UNIT_TYPES.map(t =>
      `<div class="ucard${p[t] === 0 ? ' empty' : ''}">` +
      `<div class="u-ico">${unitSVG(t)}</div>` +
      `<div class="u-name">${UNIT_NAME[t]}<b class="u-num">${p[t]}</b></div>` +
      `<div class="u-role">${roles[t]}${uLv[t] ? ' · ' + uLv[t] : ''}</div>` +
      `</div>`).join('') +
    `</div>` +
    `<div class="power-line">总战力 <b>${Math.round(playerPower())}</b>　` +
    `<span class="dim">累计战死 ${S.deadTotal}（下层兵源）</span></div>`;

  // 主帅面板：被动 + 两条专属技能线（每 4 天 1 点，点击 + 分配）
  if (S.commander) {
    const c = COMMANDERS[S.commander];
    const sk = S.skills;
    $('#army-info').innerHTML +=
      `<div class="skill-block"><b>主帅 · ${c.name}（${c.title}）</b>` +
      `<div class="sk-desc dim" style="margin:2px 0 6px">${c.passive}</div>` +
      `<b>统帅技能</b>（可用点数 ${S.skillPts}）` +
      ['a', 'b'].map(k =>
        `<div class="sk-row"><span class="sk-name">${c.lines[k].name}</span>` +
        `<span class="sk-pips">${'●'.repeat(sk[k])}${'○'.repeat(3 - sk[k])}</span>` +
        (S.skillPts > 0 && sk[k] < 3 ? `<button class="sk-add" onclick="assignSkill('${k}')">+</button>` : '<span></span>') +
        `<div class="sk-desc dim">${sk[k] > 0 ? c.lines[k].desc[sk[k] - 1] : c.lines[k].desc[0] + '（未习得）'}</div></div>`).join('') +
      `</div>`;
  }

  $('#room-info').innerHTML = UI[S.layer].info();

  document.querySelectorAll('#actions button').forEach(b => {
    const act = b.dataset.act;
    b.disabled = S.over || !UI[S.layer].can(act);
    b.classList.toggle('armed',
      (act === 'build-wall' && S.pendingEdge === 'wall') ||
      (act === 'break-wall' && S.pendingEdge === 'break') ||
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
      'space-build': '空间构筑：点击 4 格内的目标平台（1 AP）。再点按钮取消',
      'space-move': '移动平台：先点 4 格内的平台，再点固定圆内的新位置（2 AP）。再点按钮取消',
      'space-cross': '延长交叉：依次点击两条不相交且不平行的通道（3 AP）。再点按钮取消',
    }[S.pendingCell];
  } else if (S.pendingEdge === 'break') {
    const cr = room(S.player.x, S.player.y);
    const after = Math.max(0, cr.life - CONFIG.BREAK_LIFE);
    hintEl.textContent = `破墙预览（1 行动点）：本房生命 -${CONFIG.BREAK_LIFE}（→「${TIER_NAME[roomTier(after)]}」），`
      + `邻房 -${CONFIG.BREAK_LIFE / 2}，木材 +${CONFIG.BREAK_WOOD}。点相邻房间执行（再点按钮取消）`;
  } else {
    hintEl.textContent = '请点选一个相邻目标（再点按钮取消）';
  }
  hintEl.classList.toggle('hidden', !S.pendingEdge && !S.pendingCell);
  $('#btn-endday').disabled = S.over;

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
  setupCanvas();
  S.selected = room(S.spawn.x, S.spawn.y);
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
 * 3. 合并=永久融合：废墟永不重建成为开放通道，吸收方格数+1、容量=60×生命%×格数
 *    （大房间适合大会战）；坍塌的空地块 2 天后重建（生命 60，恢复原墙型）。
 * 4. 中央隔断（横/纵）定向阻挡敌军穿行，我方不受影响。
 * 5. 裂缝按级别可带 20%/40%/60% 兵力，其余失散；传送阵带全部但有驻军。
 * 6. 重回本层敌军刷新 ×1.2^n（上限 ×1.44），被歼灭的追兵重新出生。
 * 7. 玩家在上层时，中层时间冻结（文档只规定了下层时外界流逝）。
 * 8. 超载驻扎不立即遣散，改为每日按超编人数损耗房间生命（遣散换点保留为主动行动）。
 */
