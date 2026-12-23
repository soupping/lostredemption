/* 策略仿真 v2：T2 破墙流胜率 | T3 弩手 AB | T4 下层缠斗逃逸 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.resolve(__dirname, '..', '..');

function uni() {
  const tgt = { canvas: {}, style: {} };
  return new Proxy(tgt, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      return typeof k === 'string' ? () => {} : undefined;
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}

const html = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
const files = ['game.js', 'upper.js', 'lower.js', 'tutorial.js', 'scenarios.js', 'save.js'];
const bundle = files.map(f => fs.readFileSync(path.join(ROOT, 'web', f), 'utf8')).join('\n;\n');

function newGame() {
  const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
  const { window } = dom;
  window.HTMLCanvasElement.prototype.getContext = function () { return uni(); };
  window.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 600, right: 1200, bottom: 600 });
  window.requestAnimationFrame = () => 1;
  window.cancelAnimationFrame = () => {};
  window.scrollTo = () => {};
  vm.runInContext(bundle + `
;\nwindow.__probe = { S, CONFIG, idx, room, inMap, DIRS, edgeOpen, bfsDist, roomCap, masterRoom, playerGroup,
  enemiesAt, onCellClick, doAction, endDay, armyTotal, playerPower, battle, resolveRoomBattles, resetGameState,
  enterAbyss, lowerBfs, lowerMove, lowerPlat, lowerConnected, nearestRebelDist, lowerAction, roomTier,
  restMaster: null };
window.__endRec = null;
window.__ogEnd = endGame;
endGame = function (t, x, w) { window.__endRec = { t, x, w }; window.__ogEnd(t, x, w); };`, dom.getInternalVMContext());
  return { window, P: window.__probe };
}

/* 每个样本都会创建完整 JSDOM 运行时。结束后主动关闭窗口，避免长矩阵把旧页面和画布桩
 * 一直留在堆里，导致数值模拟先耗尽内存、却来不及汇总结果。 */
function disposeGame(g) {
  if (g && g.window && typeof g.window.close === 'function') g.window.close();
}

const rnd = (n) => Math.floor(Math.random() * n);
const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const fastMode = process.env.SIM_FAST === '1';
const ROUTE_SAMPLES = fastMode ? 3 : 18;
const COMBAT_SAMPLES = fastMode ? 20 : 100;
const LOWER_SAMPLES = fastMode ? 20 : 150;

/* ============ T2：破墙流 bot（含容量/坍塌安全；可选扎营/隔断建设流） ============ */
function botRush(P, Pwin, diag, opts) {
  opts = opts || {};
  const S = P.S;
  const base = S.basePos;
  S.commander = 'yan';
  let guard = 0, noProgress = 0;
  while (!S.over && S.day <= 28 && guard++ < 4000) {
    const p = S.player;
    const grpP = P.playerGroup();
    // a0.5) 建设流：每日仅 1 建设点；优先扎营，之后日期再补当前房隔断（挡南北）
    if (opts.camp) {
      const rc = P.room(S.player.x, S.player.y);
      if (S.day <= 1 && !rc.camp && S.buildPts >= 1 && S.wood >= P.CONFIG.CAMP_WOOD) { P.doAction('camp'); continue; }
      if (!rc.partition && S.buildPts >= 1 && S.wood >= 5) { P.doAction('build-part-h'); continue; }
    }
    // a0) 经济循环：在商店房买炸弹；在资源房挖宝（博炸弹/木材/弹药）
    if (S.ap >= 2) {
      const shopCell = grpP.find(c => c.shop);
      if (shopCell) {
        if (!shopCell.shopStock) P.doAction('shop-open');
        if (S.wood >= 12 && shopCell.shopStock && shopCell.shopStock.bomb > 0) { P.doAction('shop-bomb'); continue; }
      }
      const resCell = grpP.find(c => c.resource);
      if (resCell && S.ap >= 2) { P.doAction('dig'); continue; }
    }
    // a) 歇房：本房生命过低先休整（防破墙/招募磨塌）
    const mr = P.masterRoom(P.room(p.x, p.y));
    if (mr.life < 45 && S.ap >= 1) { P.doAction('rest'); continue; }
    // b) 招募（前 6 天）
    if (S.day <= 6 && S.ap >= 2) {
      const cap = P.roomCap(P.room(p.x, p.y));
      if (P.armyTotal() < Math.min(cap, 56) && !P.enemiesAt(p.x, p.y).length) {
        P.doAction(p.sword <= p.shield ? 'recruit-sword' : 'recruit-shield');
        continue;
      }
    }
    const d = (() => {   // 弹药经济期：目标改为最近的还在卖弹的商店（买够 5 弹再转攻城）
      if (opts.buyBombs && S.bombs < 5 && S.day <= 10) {
        let bShop = null, bD = 1e9;
        const dd0 = null;
        for (const sh of S.rooms) {
          if (!sh.shop) continue;
          const arr = P.bfsDist(sh.x, sh.y);
          const dv = arr[P.idx(p.x, p.y)];
          if (dv !== undefined && dv < bD) { bD = dv; bShop = sh; }
        }
        if (bShop) return P.bfsDist(bShop.x, bShop.y);
      }
      return P.bfsDist(base.x, base.y);
    })();
    const curD = d[P.idx(p.x, p.y)];
    if (p.x === base.x && p.y === base.y) { P.endDay(); continue; }
    const grp = P.playerGroup();
    // c) 移动：候选按分数排序逐个尝试（容量不足则跳过）
    const cands = [];
    for (const c of grp) for (const [, [dx, dy]] of Object.entries(P.DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (!P.inMap(nx, ny) || P.room(nx, ny).collapsed) continue;
      if (!P.edgeOpen(c.x, c.y, nx, ny)) continue;
      const nd = d[P.idx(nx, ny)];
      if (!isFinite(nd)) continue;
      const ep = P.enemiesAt(nx, ny).reduce((a, e2) => a + e2.size, 0) * 0.6;
      cands.push({ nx, ny, nd, sc: nd + ep });
    }
    cands.sort((a, b) => a.sc - b.sc);
    let moved = false;
    for (const cnd of cands) {
      if (cnd.nd >= curD) break;   // 只朝前进方向
      if (S.ap <= 0) break;
      const cap = P.roomCap(masterOf(P, cnd.nx, cnd.ny));
      if (P.armyTotal() > cap) continue;          // 容量不够：跳过
      const before = P.armyTotal();
      P.onCellClick(cnd.nx, cnd.ny);
      if (P.armyTotal() !== before || S.player.x !== p.x || S.player.y !== p.y) { moved = true; break; }
    }
    if (moved) { continue; }
    // d) 破墙：目标生命足够（防自毁），按获益排序
    let wall = null;
    for (const c of grp) for (const [, [dx, dy]] of Object.entries(P.DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (!P.inMap(nx, ny) || P.room(nx, ny).collapsed) continue;
      if (P.edgeOpen(c.x, c.y, nx, ny)) continue;
      const tgt = P.masterRoom(P.room(nx, ny));
      if (tgt.base) { /* 金墙可破：目标房不塌 */ } else if (tgt.life <= 25) continue;   // 破完就塌：不破
      const nd = d[P.idx(nx, ny)];
      const man = Math.abs(nx - base.x) + Math.abs(ny - base.y);
      const sc = (isFinite(nd) ? nd : 70) - man * 0.6;
      if (!wall || sc < wall.sc) wall = { nx, ny, sc };
    }
    if (wall && S.ap > 0 && mr.life > 25) {
      // 登城序幕：贴脸大本营且还有炸弹 → 先轰驻军到 30 下限（炸弹经济：6 弹≈90→30）
      if (P.room(wall.nx, wall.ny).base && S.bombs > 0 && S.garrison > 34 && S.pendingCell !== 'bomb') {
        P.doAction('use-bomb');
        P.onCellClick(wall.nx, wall.ny);
        continue;
      }
      // 金墙且手上有炸弹：炸弹一发=破口+驻军-10（省 1 AP）
      if (S.bombs > 0 && P.room(wall.nx, wall.ny).base) {
        if (S.pendingCell !== 'bomb') P.doAction('use-bomb');
        P.onCellClick(wall.nx, wall.ny);
        if (S.pendingCell === 'bomb') P.doAction('use-bomb');
        continue;
      }
      if (S.pendingEdge !== 'break') P.doAction('break-wall');
      P.onCellClick(wall.nx, wall.ny);
      if (S.pendingEdge === 'break') { P.doAction('break-wall'); }   // 点击未生效（如被拒）→ 取消模式，别卡住
      continue;
    }
    // e) 无任何进展：结束当天（防空转）
    noProgress++;
    P.endDay();
    continue;
  }
  if (diag) console.log(`  [诊断] day=${S.day} pos=(${S.player.x},${S.player.y}) 距城=${Math.abs(S.player.x - base.x) + Math.abs(S.player.y - base.y)} 兵=${P.armyTotal()} 驻军=${S.garrison} over=${S.over} end=${JSON.stringify(Pwin.__endRec)} 死=${S.deadTotal}`);
  return { day: S.day, over: S.over, end: Pwin.__endRec || null, army: P.armyTotal(), garrison: S.garrison, wood: S.wood, dead: S.deadTotal, guard };
}
function masterOf(P, x, y) { return P.masterRoom(P.room(x, y)); }

/* ============ T3：弩手 AB（真实 resolveRoomBattles / battle 路径） ============ */
function abBattle(P, comp, scenario, enemySize, ambushPath) {
  const S = P.S, p = S.player;
  p.sword = comp.sword; p.shield = comp.shield; p.dragoon = comp.dragoon || 0; p.bomber = comp.bomber || 0; p.xbow = comp.xbow || 0;
  p.atk = 0; p.def = 0; p.elite = { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 };
  S.over = false; S.layer = 'mid'; S.deadTotal = 0; S.commander = 'yan';
  S.enemies = [];
  if (scenario === 'fort') {
    const b = S.basePos;
    p.x = b.x; p.y = b.y;
    S.garrison = enemySize;
    const before = P.armyTotal();
    P.resolveRoomBattles();
    // 注意：胜利时 victory() 会置 S.over=true —— 以 garrison==0 判胜负（先于 over 检查）
    return { win: S.garrison === 0, lost: before - P.armyTotal(), gar: S.garrison };
  }
  p.x = S.spawn.x; p.y = S.spawn.y;
  S.enemies = [{ id: 999, x: p.x, y: p.y, size: enemySize, role: 'hunt', type: ['sword', 'shield', 'dragoon', 'bomber'][rnd(4)] }];
  const before = P.armyTotal();
  if (ambushPath) {
    const ok = P.battle(S.enemies[0].size, '追兵', S.enemies[0].type, true);
    return { win: ok, lost: before - P.armyTotal(), gar: 0 };
  }
  P.resolveRoomBattles();
  return { win: !S.enemies.length && !S.over, lost: before - P.armyTotal(), gar: 0 };
}

/* ============ T4：下层缠斗（玩家停留数日 → 叛军逼近 → 尝试撤离） ============ */
function lowerTrap(P, dbg) {
  const S = P.S;
  S.layer = 'mid';
  S.deadTotal = 40; S.soulReserve = 0;
  P.enterAbyss();
  const L = S.lower;
  if (!L || !L.edges || !L.platforms) {
    if (dbg) console.log(`  [T4 诊断] enterAbyss 后 L=${L ? '存在' : 'null'} edges=${L && L.edges ? L.edges.length : '无'} tunnelsUsed=${S.tunnelsUsed}`);
    return { exits: 0, days: 12, blockedDays: 0, fled: 0, rebels: 0, over: true };
  }
  const far = L.platforms.filter(q => { const dq = P.lowerBfs(L.plat); return dq[q.id] !== undefined && dq[q.id] >= 3; });
  L.rebels = [{ plat: (far.length ? far[rnd(far.length)].id : L.platforms[L.platforms.length - 1].id), size: 12, seq: 1 }];
  L.rage = 70;
  const stayDays = 3 + rnd(4);   // 玩家在渊停留（忙经营军团）3~6 天
  let days = 0, exits = 0, blockedDays = 0, fled = 0, fought = 0;
  while (days < 12 && !S.over) {
    days++;
    S.ap = 3;
    const wantExit = days > stayDays;
    // players' 回合
    const dMin0 = P.nearestRebelDist();
    if (wantExit || dMin0 <= 2) {
      // 尝试撤离；被缠则拉远一步（最多 2 次）
      for (let k = 0; k < 2 && !exits && !S.over; k++) {
        if (P.nearestRebelDist() > 2) {
          P.lowerAction('exit');
          if (S.layer !== 'lower') { exits = 1; break; }
          continue;
        }
        blockedDays++;
        let b2 = null, b2D = -1;
        for (const q of L.platforms) {
          if (q.id === L.plat || !P.lowerConnected(L.plat, q.id)) continue;
          const dq = Math.min(...L.rebels.map(rb => { const a = P.lowerBfs(q.id); return a[rb.plat] !== undefined ? a[rb.plat] : 1e9; }), 1e9);
          if (dq > b2D) { b2D = dq; b2 = q.id; }
        }
        if (b2 !== null && S.ap >= 1) { P.lowerMove(b2); S.ap--; if (P.nearestRebelDist() <= 2) fled++; }
        else break;
      }
    } else {
      // 还没想走，做一次随机"经营"移动（模拟征伐）
      const opts = L.platforms.filter(q => q.id !== L.plat && P.lowerConnected(L.plat, q.id));
      if (opts.length && S.ap >= 1 && Math.random() < 0.7) { P.lowerMove(opts[rnd(opts.length)].id); S.ap--; }
    }
    if (exits || S.over) break;   // 已撤离/战败：S.lower 已被清空，立即结束
    // 叛军回合：逼近 + 每日新生成（70 档 20%）
    for (const rb of L.rebels) {
      const dd = P.lowerBfs(rb.plat);
      if (dd[L.plat] === undefined) continue;
      let stepId = null, stepD = Infinity;
      for (const q of L.platforms) {
        if (q.id === rb.plat || !P.lowerConnected(rb.plat, q.id)) continue;
        const dq = dd[q.id];
        if (dq !== undefined && dq < dd[rb.plat] && dq < stepD) { stepD = dq; stepId = q.id; }
      }
      if (stepId !== null) rb.plat = stepId;
      rb.size++;
    }
    if (Math.random() < 0.2 && L.rebels.length < 3) {
      const pool = L.platforms.filter(q => { const dq = P.lowerBfs(q.id); return dq[L.plat] !== undefined && dq[L.plat] >= 3; });
      if (pool.length) L.rebels.push({ plat: pool[rnd(pool.length)].id, size: 8, seq: 99 });
    }
  }
  return { exits, days, blockedDays, fled, rebels: L.rebels.length, over: S.over };
}

/* ============ 运行 ============ */
/* 矩阵：速攻流 vs 弹药经济流（VOLLEY 0.2 + 店弹×2 已生效） */
const matrix = [
  ['速攻流(锤+弹) · 木4', { camp: false, wood: 4, buyBombs: false }],
  ['弹药经济流 · 木4', { camp: false, wood: 4, buyBombs: true }],
];
for (const [name, cfg] of matrix) {
  const N = ROUTE_SAMPLES;
  let w = 0, d = 0, st = 0, dead = 0, neDays = [], neArmy = [], deadList = [], garArr = [];
  for (let i = 0; i < N; i++) {
    const g = newGame();
    g.P.CONFIG.CAMP_WOOD = cfg.wood;
    const r = botRush(g.P, g.window, false, { camp: cfg.camp, buyBombs: cfg.buyBombs });
    if (r.end && r.end.w && r.end.t === '王国之子') w++;
    else if (r.end && !r.end.w) { d++; deadList.push(r.dead); garArr.push(r.garrison); }
    else { st++; neDays.push(r.day); neArmy.push(r.army); garArr.push(r.garrison); }
    dead += r.dead;
    disposeGame(g);
  }
  console.log(`${name}：攻城胜 ${w}/${N} | 败北 ${d}（均死 ${avg(deadList).toFixed(0)}）| 未结局 ${st}（day 均 ${avg(neDays).toFixed(1)}，兵均 ${avg(neArmy).toFixed(0)}）| 驻军均 ${avg(garArr).toFixed(0)}`);
}

console.log(`\nT3 多解法可行性（VOLLEY 0.2 生效，各 ${COMBAT_SAMPLES} 样本）：`);
const comps = [
  ['M1 剑盾60', { sword: 30, shield: 30 }],
  ['M3 龙投压15', { sword: 20, shield: 15, dragoon: 15 }],
  ['M4 弩手15', { sword: 20, shield: 25, xbow: 15 }],
  ['M5 混编', { sword: 20, shield: 20, dragoon: 10, xbow: 10 }],
];
for (const [sname, esize] of [['驻军30', 30], ['驻军45', 45], ['驻军60', 60], ['驻军75', 75]]) {
  const stats = comps.map(([name, comp]) => {
    const g = newGame();
    let wins = 0, l = [], gar = [];
    for (let i = 0; i < COMBAT_SAMPLES; i++) {
      const r = abBattle(g.P, comp, 'fort', esize, false);
      if (r.win) wins++;
      l.push(r.lost); gar.push(r.gar);
      g.window.__endRec = null;
    }
    const result = `${name}:胜 ${(wins / COMBAT_SAMPLES * 100).toFixed(0)}% 均损 ${avg(l).toFixed(1)}`;
    disposeGame(g);
    return result;
  });
  console.log(`  [${sname}] ${stats.join(' | ')}`);
}
const stats2 = comps.map(([name, comp]) => {
  const g = newGame();
  let wins = 0, l = [];
  for (let i = 0; i < COMBAT_SAMPLES; i++) {
    const r = abBattle(g.P, comp, 'defend', 30, false);
    if (r.win) wins++;
    l.push(r.lost);
    g.window.__endRec = null;
  }
  const result = `${name}: 胜 ${(wins / COMBAT_SAMPLES * 100).toFixed(0)}% 均损 ${avg(l).toFixed(1)}`;
  disposeGame(g);
  return result;
});
console.log(`  [被接战·追兵30] ${stats2.join(' | ')}`);
// 50/50 校准点：追兵 58（胜率临界，观察弩手边际效应）
const stats3 = comps.map(([name, comp]) => {
  const g = newGame();
  let wins = 0, l = [];
  for (let i = 0; i < COMBAT_SAMPLES; i++) {
    const r = abBattle(g.P, comp, 'defend', 58, false);
    if (r.win) wins++;
    l.push(r.lost);
    g.window.__endRec = null;
  }
  const result = `${name}: 胜 ${(wins / COMBAT_SAMPLES * 100).toFixed(0)}% 均损 ${avg(l).toFixed(1)}`;
  disposeGame(g);
  return result;
});
console.log(`  [被接战·追兵58(临界)] ${stats3.join(' | ')}`);

console.log('\nT4 下层缠斗（停留 3~6 天后撤离；叛军每日逼近/20% 生成）：');
const T4_N = LOWER_SAMPLES;
let esc = 0, trapped = 0, blockedSum = 0, fledSum = 0, daySum = 0;
for (let i = 0; i < T4_N; i++) {
  const g = newGame();
  const r = lowerTrap(g.P);
  if (r.exits) { esc++; daySum += r.days; }
  else trapped++;
  blockedSum += r.blockedDays; fledSum += r.fled;
  disposeGame(g);
}
console.log(`  12 天内撤出 ${(100 * esc / T4_N).toFixed(0)}%（${esc}/${T4_N}）| 困至期限 ${trapped}（${(100 * trapped / T4_N).toFixed(0)}%）`);
console.log(`  平均被缠天数 ${(blockedSum / T4_N).toFixed(2)}，被迫拉远次数/局 ${(fledSum / T4_N).toFixed(2)}，成功局平均在渊 ${(daySum / Math.max(1, esc)).toFixed(1)} 天`);

