/* 弩手 AB v2：按正确路径 —— 被撞(2411, ambush=true) / 撞敌(1084) / 小房拥挤蹲坑 */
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
  window.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 600 });
  window.requestAnimationFrame = () => 1;
  window.cancelAnimationFrame = () => {};
  window.scrollTo = () => {};
  vm.runInContext(bundle + ';\nwindow.__probe = { S, room, masterRoom, roomCap, armyTotal, battle, resolveRoomBattles, idx, inMap, DIRS, edgeOpen };', dom.getInternalVMContext());
  return { window, P: window.__probe };
}
const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const rnd = (n) => Math.floor(Math.random() * n);

function setup(P, comp, lifePct) {
  const S = P.S, p = S.player;
  p.sword = comp.sword; p.shield = comp.shield; p.dragoon = comp.dragoon || 0; p.bomber = comp.bomber || 0; p.xbow = comp.xbow || 0;
  p.atk = 0; p.def = 0; p.elite = { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 };
  S.over = false; S.layer = 'mid'; S.deadTotal = 0; S.commander = 'yan';
  S.enemies = [];
  const r = P.masterRoom(P.room(p.x, p.y));
  r.life = lifePct;   // 100=大房（无拥挤）/ 50=小房（容量 37，拥挤）
  r.collapsed = false;
}

const comps = [
  ['A 剑30盾30', { sword: 30, shield: 30 }],
  ['B 剑25盾30弩5', { sword: 25, shield: 30, xbow: 5 }],
  ['C 剑20盾30弩10', { sword: 20, shield: 30, xbow: 10 }],
  ['D 剑20盾25弩20', { sword: 20, shield: 25, xbow: 20, dragoon: 0, bomber: 0 }],
];
const rpt = (P, comp, size, path, life) => {
  let wins = 0, l = [];
  for (let i = 0; i < 120; i++) {
    setup(P, comp, life);
    const t = ['sword', 'shield', 'dragoon', 'bomber'][rnd(4)];
    const before = P.armyTotal();
    let ok;
    if (path === 'caught') ok = P.battle(size, '追兵', t, true);          // 2411：被撞上
    else ok = P.battle(size, '追兵', t, false);                          // 1084：撞上敌
    if (ok) wins++;
    l.push(before - P.armyTotal());
  }
  return `胜 ${(wins / 120 * 100).toFixed(0)}% 均损 ${avg(l).toFixed(1)}`;
};

console.log('=== 场景1：被追兵撞上（×1.4 生效）——大房无拥挤 ===');
const g1 = newGame();
for (const size of [56, 60, 64]) {
  console.log(`  追兵${size}: ${comps.map(([n, c]) => `${n}=${rpt(g1.P, c, size, 'caught', 100)}`).join(' | ')}`);
}
console.log('=== 场景2：你主动撞上追兵（×0.9）——大房无拥挤 ===');
const g2 = newGame();
for (const size of [56, 60, 64]) {
  console.log(`  追兵${size}: ${comps.map(([n, c]) => `${n}=${rpt(g2.P, c, size, 'hit', 100)}`).join(' | ')}`);
}
console.log('=== 场景3：小房拥挤蹲坑（容量37：全军拥挤；龙/投远程减半，弩手不减） ===');
const g3 = newGame();
for (const size of [40, 44, 48]) {
  console.log(`  追兵${size}: ${comps.map(([n, c]) => `${n}=${rpt(g3.P, c, size, 'caught', 50)}`).join(' | ')}`);
}
console.log('=== 按敌人类型固定测试（80 样本/组合，消除克制随机） ===');
const TYPES = { sword: '刀盾', shield: '长枪', dragoon: '游骑', bomber: '火油' };
function rpt2(P, comp, size, path, life, type) {
  let wins = 0, l = [];
  for (let i = 0; i < 80; i++) {
    setup(P, comp, life);
    const before = P.armyTotal();
    const ok = path === 'caught' ? P.battle(size, '追兵', type, true) : P.battle(size, '追兵', type, false);
    if (ok) wins++;
    l.push(before - P.armyTotal());
  }
  return `${(wins / 80 * 100).toFixed(0)}%/${avg(l).toFixed(0)}`;
}
const fmt = (P, comps2, size, path, life, type) => comps2.map(([n, c]) => `${n}:${rpt2(P, c, size, path, life, type)}`).join(' ');
const g4 = newGame();
console.log('—— 被撞×1.4 · 追兵60 · 大房 ——');
for (const t of Object.keys(TYPES)) console.log(`  ${TYPES[t]}: ${fmt(g4.P, comps, 60, 'caught', 100, t)}`);
const g5 = newGame();
console.log('—— 撞敌×0.9 · 追兵58 · 大房 ——');
for (const t of Object.keys(TYPES)) console.log(`  ${TYPES[t]}: ${fmt(g5.P, comps, 58, 'hit', 100, t)}`);
const g6 = newGame();
console.log('—— 小房拥挤 · 追兵54 · 容量37 ——');
for (const t of Object.keys(TYPES)) console.log(`  ${TYPES[t]}: ${fmt(g6.P, comps, 54, 'caught', 50, t)}`);
