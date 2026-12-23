'use strict';

/* 固定种子动态回归：同种子、同一跨层行动序列必须得到相同的夜结算结果。 */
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
;window.__seedRun = { S, resetGameState, genUpper, upperEndDay, enterAbyss, lowerEndDay }`, dom.getInternalVMContext());
const P = window.__seedRun;

function dynamicDigest(seed) {
  P.resetGameState(seed);
  P.genUpper();
  P.S.layer = 'upper';
  P.S.upper.enemies = []; // 强制触发一支再生巡逻（落点与兵种袋均为动态随机）。
  P.upperEndDay();

  P.S.layer = 'mid';
  P.S.deadTotal = 20;
  P.enterAbyss();
  P.S.lower.rage = 90; // 强制进入有 50% 倒戈判定的档位；命中时还会随机选择叛军宿主。
  P.lowerEndDay();

  const S = P.S, U = S.upper, L = S.lower;
  return JSON.stringify({
    rng: S.rng,
    day: S.day,
    story: S.story,
    upper: {
      alert: U.alert,
      enemies: U.enemies.map(e => ({ id: e.id, isl: e.isl, size: e.size, type: e.type, role: e.role })),
      ferries: U.islands.map(i => ({ id: i.id, ferry: i.ferry, regrow: i.regrow })),
    },
    lower: {
      day: L.day, rage: L.rage, army: L.army,
      rebels: L.rebels.map(r => ({ id: r.id, plat: r.plat, size: r.size, stage: r.stage, intent: r.intent })),
      polluted: L.platforms.filter(p => p.pollutedUntil > 0).map(p => p.id),
    },
  });
}

const seed = 0x51deca11;
const first = dynamicDigest(seed);
const second = dynamicDigest(seed);
if (first !== second) throw new Error('同种子、同一跨层行动序列的动态结算不一致');
if (first === dynamicDigest(seed + 1)) throw new Error('相邻种子意外得到相同动态结算摘要');
console.log(`固定种子动态回归通过：seed=${seed}；上层再生巡逻与下层倒戈/叛军结算稳定。`);
