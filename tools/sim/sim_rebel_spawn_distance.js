'use strict';

/* 叛军生成距离对照：不改游戏规则，只在同一批随机深渊地图上比较候选距离带。
 * 关注三件事：生成当刻能否撤离、放任一夜后是否被锁、从萌芽到接战有几夜。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.resolve(__dirname, '..', '..');

function ctxStub() {
  const target = { canvas: {}, style: {} };
  return new Proxy(target, { get(o, k) {
    if (k in o) return o[k];
    if (k === 'measureText') return () => ({ width: 10 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
    return typeof k === 'string' ? () => {} : undefined;
  }, set(o, k, v) { o[k] = v; return true; } });
}

const html = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
const files = ['game.js', 'upper.js', 'lower.js', 'story.js', 'tutorial.js', 'scenarios.js', 'save.js'];
const bundle = files.map(f => fs.readFileSync(path.join(ROOT, 'web', f), 'utf8')).join('\n;\n');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
const { window } = dom;
window.HTMLCanvasElement.prototype.getContext = () => ctxStub();
window.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 600 });
window.requestAnimationFrame = undefined;
window.cancelAnimationFrame = () => {};
window.setTimeout = () => 0;
window.setInterval = () => 0;
vm.runInContext(bundle + `
;window.__probe = { S, resetGameState, genLower, lowerBfs, lowerConnected, rebelPlanIntent, rebelPhase }`, dom.getInternalVMContext());
const P = window.__probe;

function setup() {
  P.resetGameState();
  P.S.tunnelsUsed = 1;
  P.genLower();
  P.S.layer = 'lower';
  P.S.lower.rebels = [];
  P.S.lower.rebelSeq = 0;
  return P.S.lower;
}

/* 与 spawnRebel 相同的排序口径；这里只替换允许的距离带。 */
function chooseHost(L, minDist, maxDist) {
  const dist = P.lowerBfs(L.plat);
  const pool = L.platforms.filter(p => p.id !== L.plat
    && !(p.id === L.royalVein && L.rage < 70 && !L.veinStoryRevealed)
    && dist[p.id] >= minDist && dist[p.id] <= maxDist);
  if (!pool.length) return null;
  const recent = new Map();
  for (const r of L.recentRoutes || []) {
    recent.set(r.a, (recent.get(r.a) || 0) + 1);
    recent.set(r.b, (recent.get(r.b) || 0) + 2);
  }
  pool.sort((a, b) => {
    const score = p => (recent.get(p.id) || 0) * 4 + (!p.tribe && !p.treasure ? 2 : 0)
      + (dist[p.id] === 2 ? 1 : 0);
    return score(b) - score(a) || a.id - b.id;
  });
  const shortlist = pool.slice(0, Math.min(3, pool.length));
  return shortlist[Math.floor(Math.random() * shortlist.length)];
}

function seedAt(L, host) {
  const rb = { id: ++L.rebelSeq, plat: host.id, size: 8, stage: 'seed', intent: [], isolated: false, lastWarnDist: null };
  L.rebels.push(rb);
  P.rebelPlanIntent(rb);
  return rb;
}

function runBand(name, minDist, maxDist, samples) {
  const stats = { maps: 0, byDist: new Map(), lockedNow: 0, lockedAfterNight: 0, contactNights: [], stalled: 0, isolated: 0 };
  for (let i = 0; i < samples; i++) {
    let L = setup();
    let host = chooseHost(L, minDist, maxDist);
    if (!host) continue;
    stats.maps++;
    let rb = seedAt(L, host);
    let dist = P.lowerBfs(L.plat)[rb.plat];
    stats.byDist.set(dist, (stats.byDist.get(dist) || 0) + 1);
    if (dist <= 2) stats.lockedNow++;

    // 放任时，记录萌芽至玩家平台的时间与第一夜后是否被锁。
    let firstNightDist = dist;
    for (let night = 1; night <= 6; night++) {
      P.rebelPhase();
      rb = L.rebels[0];
      if (!rb) break;
      dist = P.lowerBfs(L.plat)[rb.plat];
      if (night === 1) firstNightDist = dist;
      if (dist === 0) { stats.contactNights.push(night); break; }
    }
    if (firstNightDist <= 2) stats.lockedAfterNight++;

    // 重新开一张同规则地图，立即切断公开的首段路线。
    L = setup();
    host = chooseHost(L, minDist, maxDist);
    if (!host) continue;
    rb = seedAt(L, host);
    const first = rb.intent[0];
    const edge = L.edges.find(e => !e.broken
      && ((e.a === rb.plat && e.b === first) || (e.b === rb.plat && e.a === first)));
    if (!edge) throw new Error(`${name}: 预告路线没有可切断的首段`);
    edge.broken = true;
    P.rebelPhase();
    if (rb.isolated) stats.isolated++;
    else stats.stalled++;
  }
  const avgContact = stats.contactNights.length
    ? stats.contactNights.reduce((a, b) => a + b, 0) / stats.contactNights.length : 0;
  const distText = [...stats.byDist.entries()].sort((a, b) => a[0] - b[0])
    .map(([d, n]) => `${d}跳 ${n} (${(n / stats.maps * 100).toFixed(1)}%)`).join('，');
  console.log(`${name}（${stats.maps} 图）：${distText}`);
  console.log(`  萌芽当刻无法撤离 ${(stats.lockedNow / stats.maps * 100).toFixed(1)}%｜放任一夜后无法撤离 ${(stats.lockedAfterNight / stats.maps * 100).toFixed(1)}%｜平均 ${avgContact.toFixed(2)} 夜接战`);
  console.log(`  当夜切断首段：停顿 ${stats.stalled}｜直接隔离 ${stats.isolated}`);
}

const samples = 400;
console.log(`叛军生成距离对照 ${samples} 张随机地图`);
runBand('现行 2–3 跳', 2, 3, samples);
runBand('候选 3–4 跳', 3, 4, samples);
