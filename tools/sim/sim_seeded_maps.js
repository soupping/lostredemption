'use strict';

/* 固定种子地图回归：验证三层生成只消耗保存型玩法 RNG，而非宿主/渲染随机。 */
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
;window.__seedProbe = { S, resetGameState, genUpper, genLower, loadState,
  snapshot: () => JSON.parse(JSON.stringify(S, (k, v) => v instanceof Set ? { __set: Array.from(v) } : v),
    (k, v) => v && Array.isArray(v.__set) ? new Set(v.__set) : v) }`, dom.getInternalVMContext());
const P = window.__seedProbe;

function mapDigest(seed) {
  P.resetGameState(seed);
  P.genUpper();
  P.genLower();
  const S = P.S, U = S.upper, L = S.lower;
  return JSON.stringify({
    rng: S.rng,
    mid: {
      terrain: S.terrain, fort: S.fort, spawn: S.spawn, base: S.basePos,
      enemies: S.enemies.map(e => ({ id: e.id, x: e.x, y: e.y, size: e.size, type: e.type, role: e.role })),
      rooms: S.rooms.map(r => ({ x: r.x, y: r.y, life: r.life, base: r.base, resource: r.resource,
        area: r.area, mergedInto: r.mergedInto,
        shop: r.shop, shopSpecial: r.shopSpecial, omen: r.omen, omenGood: r.omenGood, omenKind: r.omenKind,
        crack: r.crack, tunnel: r.tunnel, xbCamp: r.xbCamp, deadEnd: r.deadEnd, edges: r.edges })),
    },
    upper: {
      islands: U.islands.map(i => ({ id: i.id, x: i.x, y: i.y, type: i.type, stock: i.stock,
        treasure: i.treasure, boon: i.boon, crack: i.crack, tunnel: i.tunnel })),
      enemies: U.enemies.map(e => ({ id: e.id, isl: e.isl, size: e.size, type: e.type })),
    },
    lower: {
      platforms: L.platforms.map(p => ({ id: p.id, x: p.x, y: p.y, tribe: p.tribe, tribeKind: p.tribeKind,
        reward: p.reward, treasure: p.treasure, wisp: p.wisp, echo: p.echo })),
      edges: L.edges.map(e => ({ a: e.a, b: e.b, broken: e.broken })), royalVein: L.royalVein,
    },
  });
}

const combinations = new Set();
for (let i = 0; i < 96; i++) {
  P.resetGameState(i);
  const { rooms, terrain, fort, spawn, basePos } = P.S;
  combinations.add(terrain + '/' + fort);
  const reachable = window.eval('bfsDist(S.spawn.x,S.spawn.y)');
  if (rooms.length !== 80 || reachable.filter(Number.isFinite).length !== 79) throw Error('断路 seed=' + i);
  if (terrain === 'rift') {
    const bridges = rooms.filter(r => r.x === 4 && r.edges.e).length;
    if (bridges < 2 || bridges > 3) throw Error('裂谷通道数量异常');
  }
  for (const m of rooms.filter(r => r.area > 1)) {
    const cells = rooms.filter(r => r === m || (r.mergedInto?.x === m.x && r.mergedInto.y === m.y));
    if (cells.length !== m.area || m.safeActive || m.life !== [0,100,115,125,135][m.area]
      || cells.some(c => c.base || (c.x === spawn.x && c.y === spawn.y)
        || (m.area > 2 && Math.abs(c.x-basePos.x)+Math.abs(c.y-basePos.y) <= 1))) throw Error('天然合房异常 seed=' + i);
  }
  if (P.S.garrison !== { iron:120, legion:150, forge:135 }[fort]) throw Error('王城初始驻军异常');
}
if (combinations.size !== 12) throw Error('随机组合缺失：' + [...combinations]);
const seed = 0x1a2b3c4d;
const first = mapDigest(seed);
const second = mapDigest(seed);
if (first !== second) throw new Error('同一固定种子生成的三层地图不一致');
const third = mapDigest(seed + 1);
if (first === third) throw new Error('相邻种子意外生成了相同的三层地图摘要');

P.resetGameState(seed);
P.genUpper();
const saved = P.snapshot();
const savedRng = JSON.stringify(saved.rng);
P.resetGameState(7);
if (!P.loadState(saved) || JSON.stringify(P.S.rng) !== savedRng)
  throw new Error('载入新存档后没有保留玩法 RNG 状态');
const legacy = P.snapshot();
delete legacy.rng;
if (!P.loadState(legacy) || !P.S.rng || P.S.rng.version !== 1 || !Number.isInteger(P.S.rng.state))
  throw new Error('旧存档未获得可保存的玩法 RNG 状态');

console.log(`固定种子地图回归通过：seed=${seed}；三层摘要稳定，续档 RNG 状态保持，旧档已迁移。`);
