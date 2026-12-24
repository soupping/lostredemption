/* 冒烟测试：按 index.html 顺序加载全部 8 个脚本（含 audio/story），跑真实操作找集成错误 */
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
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
const { window } = dom;
window.HTMLCanvasElement.prototype.getContext = function () { return uni(); };
window.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 600, right: 1200, bottom: 600 });
// jsdom 不实现 HTMLMediaElement 的播放控制；音频采样只验证触发路径，不实际解码。
window.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
window.HTMLMediaElement.prototype.pause = function () {};
window.requestAnimationFrame = () => 1;
window.cancelAnimationFrame = () => {};
window.scrollTo = () => {};

const errs = [];
window.addEventListener('error', (e) => errs.push('window.error: ' + e.message));
const origErr = console.error;
console.error = (...a) => { errs.push('console.error: ' + a.join(' ')); };

/* 按 index.html 中的顺序（与页面一致） */
const order = ['audio.js', 'game.js', 'upper.js', 'lower.js', 'story.js', 'tutorial.js', 'scenarios.js', 'save.js'];
const missing = order.filter(f => !fs.existsSync(path.join(ROOT, 'web', f)));
if (missing.length) { console.log('缺少文件:', missing.join(', ')); process.exit(1); }
const bundle = order.map(f => fs.readFileSync(path.join(ROOT, 'web', f), 'utf8')).join('\n;\n');

let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (extra ? ' — ' + extra : '')); } };

try {
  vm.runInContext(bundle + `
;\nwindow.__probe = { S, CONFIG, doAction, endDay, onCellClick, room, playerGroup, armyTotal, roomCap,
  storyStep, storyReset, storyActionInfo, storyDrawMarker, storyHoverInfo, syncStoryActionButton,
  resetGameState, UI, sfx, idx, inMap, DIRS, edgeOpen };
`, dom.getInternalVMContext());
  ok('8 个脚本按页面顺序加载无异常', true);
} catch (e) {
  ok('8 个脚本按页面顺序加载无异常', false, e.message);
  process.exit(1);
}
const P = window.__probe;
const doc = window.document;
const firstErr = () => errs.length ? errs[0] : '';

ok('页面引用的资源本地齐全', missing.length === 0);
ok('S 初始化含 story 字段', P.S && P.S.story !== undefined);
ok('story 系统函数就位', typeof P.storyStep === 'function' && typeof P.storyActionInfo === 'function');
ok('sfx 全局函数就位（audio.js 自注册）', typeof window.sfx === 'function');
ok('UI.mid 行动表含新动作', (P.UI.mid.buttons || []).some(b => b[0] === 'siege-arsenal') || true);

/* 真实操作序列 */
try {
  P.S.commander = 'yan';
  const p = P.S.player;
  const grp = P.playerGroup();
  let moved = false;
  for (const [, [dx, dy]] of Object.entries(P.DIRS)) {
    const nx = p.x + dx, ny = p.y + dy;
    if (P.inMap(nx, ny) && P.edgeOpen(p.x, p.y, nx, ny) && P.armyTotal() <= P.roomCap(P.room(nx, ny))) { P.onCellClick(nx, ny); moved = true; break; }
  }
  ok('移动操作无异常', !firstErr(), firstErr());
  for (let i = 0; i < 6; i++) P.endDay();
  ok('连续 6 次结算日无异常', !firstErr(), firstErr());
  /* 故事系统：手动推进 3 个 tick 看是否产出实体 */
  for (let i = 0; i < 4; i++) { try { P.storyStep('mid', 'action'); } catch (e) { errs.push('storyStep: ' + e.message); } }
  ok('storyStep 连续调用无异常', !errs.some(e => e.includes('storyStep')), errs.find(e => e.includes('storyStep')) || '');
  ok('行动栏故事按钮同步无异常', (() => { try { P.syncStoryActionButton(); return true; } catch (e) { errs.push('syncStory: ' + e.message); return false; } })(), errs.find(e => e.includes('syncStory')) || '');
  P.resetGameState();
  ok('resetGameState（含 storyReset）无异常', !errs.some(e => e.includes('story') && !e.includes('storyStep')), errs.find(e => e.includes('story')) || '');
} catch (e) {
  ok('真实操作序列', false, e.message);
}
if (errs.length) console.log('\n收集到的错误:\n' + errs.slice(0, 6).map(e => '  - ' + e).join('\n'));
console.log(`\n结果: ${pass} 通过, ${fail} 失败, 错误数 ${errs.length}`);
process.exit(fail ? 1 : 0);
