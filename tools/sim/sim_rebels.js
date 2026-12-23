'use strict';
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
;window.__r={S,resetGameState,genLower,spawnRebel,rebelPhase,nearestRebelDist,lowerBfs,
  lowerConnected,isPlatformPolluted};`, dom.getInternalVMContext());
const P = window.__r;

function setup() {
  P.resetGameState();
  P.S.tunnelsUsed = 1;
  P.genLower();
  P.S.layer = 'lower';
  P.S.lower.rebels = [];
  P.S.lower.rebelSeq = 0;
  return P.S.lower;
}

const samples = 80;
let spawn3 = 0, spawn4 = 0, immediateLocks = 0;
let contactNights = 0, contactSamples = 0, pollutedSum = 0;
let cutStalls = 0, cutIsolates = 0;

for (let i = 0; i < samples; i++) {
  let L = setup();
  let rb = P.spawnRebel(8);
  if (!rb) throw new Error('generated lower map had no legal 3~4 hop rebel host');
  const startDist = P.lowerBfs(L.plat)[rb.plat];
  if (startDist === 3) spawn3++;
  else if (startDist === 4) spawn4++;
  else throw new Error(`illegal rebel spawn distance ${startDist}`);
  if (P.nearestRebelDist() <= 2) immediateLocks++;

  for (let night = 1; night <= 4; night++) {
    if (rb.intent.includes(L.plat)) {
      contactNights += night;
      contactSamples++;
      break;
    }
    P.rebelPhase();
    rb = L.rebels[0];
    if (!rb) break;
  }
  pollutedSum += L.platforms.filter(p => P.isPlatformPolluted(p, L)).length;

  L = setup();
  rb = P.spawnRebel(8);
  const beforePlat = rb.plat, beforeSize = rb.size;
  const first = rb.intent[0];
  const edge = L.edges.find(e => !e.broken
    && ((e.a === rb.plat && e.b === first) || (e.b === rb.plat && e.a === first)));
  if (!edge) throw new Error('rebel intent had no usable edge');
  edge.broken = true;
  P.rebelPhase();
  if (rb.isolated) {
    cutIsolates++;
    if (rb.size !== beforeSize - 2) throw new Error('isolated rebel did not decay by 2');
  } else {
    cutStalls++;
    if (rb.plat !== beforePlat || rb.size !== beforeSize) throw new Error('cut route did not stall movement and growth');
  }
}

if (immediateLocks !== 0) throw new Error(`rebel seed unexpectedly locked evacuation: ${immediateLocks}/${samples}`);
if (contactSamples !== samples) throw new Error(`ignored rebels failed to reach player within four nights: ${contactSamples}/${samples}`);
console.log(`叛军压力模拟 ${samples} 局`);
console.log(`生成距离：3跳 ${spawn3}，4跳 ${spawn4}；生成后立即封锁撤离 ${(immediateLocks / samples * 100).toFixed(1)}%`);
console.log(`完全无视：平均 ${(contactNights / contactSamples).toFixed(2)} 夜接战；接战前平均污染 ${(pollutedSum / samples).toFixed(2)} 座平台`);
console.log(`首夜切断预告路线：${cutStalls} 局改道停顿，${cutIsolates} 局直接隔离；两种情况均未获得成长`);
