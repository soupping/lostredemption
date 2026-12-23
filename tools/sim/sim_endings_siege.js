'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.resolve(__dirname, '..', '..');

function uni() {
  const tgt = { canvas: {}, style: {} };
  return new Proxy(tgt, { get(o, k) {
    if (k in o) return o[k];
    if (k === 'measureText') return () => ({ width: 10 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
    return typeof k === 'string' ? () => {} : undefined;
  }, set(o, k, v) { o[k] = v; return true; } });
}

const html = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
const files = ['game.js', 'upper.js', 'lower.js', 'tutorial.js', 'scenarios.js', 'save.js'];
const bundle = files.map(f => fs.readFileSync(path.join(ROOT, 'web', f), 'utf8')).join('\n;\n');

function newGame() {
  const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
  const { window } = dom;
  window.HTMLCanvasElement.prototype.getContext = () => uni();
  window.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 600 });
  window.requestAnimationFrame = undefined; // make bomb/siege effects resolve synchronously
  window.cancelAnimationFrame = () => {};
  window.setTimeout = () => 0;
  window.setInterval = () => 0;
  window.scrollTo = () => {};
  vm.runInContext(bundle + `\n;window.__probe={S,CONFIG,room,masterRoom,armyTotal,doAction,onCellClick,moveTo,resolveRoomBattles,battle,resetGameState,defeat,victory,edgeKey,edgeOpen,setEdge,roomCap,inMap,enterAbyss,lowerAction,lowerPlat,earthSiegeFromAbyss,siegeSurrender};`, dom.getInternalVMContext());
  window.__probe.resetGameState(0, true);
  return window.__probe;
}

function baseSetup(P, comp, garrison) {
  const S = P.S;
  S.over = false; S.layer = 'mid'; S.deadTotal = 0; S.commander = 'xuan';
  S.pendingCell = null; S.pendingEdge = null; S.siegeBombHits = 0; S.bombs = 1;
  S.player.sword = comp.sword || 0; S.player.shield = comp.shield || 0;
  S.player.dragoon = comp.dragoon || 0; S.player.bomber = comp.bomber || 0; S.player.xbow = comp.xbow || 0;
  S.player.atk = 0; S.player.def = 0;
  S.player.elite = { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 };
  const b = S.basePos;
  const adj = [[b.x - 1, b.y], [b.x + 1, b.y], [b.x, b.y - 1], [b.x, b.y + 1]]
    .find(([x, y]) => P.inMap(x, y) && !P.room(x, y).base);
  S.player.x = adj[0]; S.player.y = adj[1];
  S.garrison = garrison;
  S.goldWalls = {}; S.goldWalls[P.edgeKey(S.player.x, S.player.y, b.x, b.y)] = P.CONFIG.GOLD_WALL_HP;
  S.siegeRams = [P.CONFIG.SIEGE_RAM_DURABILITY];
  S.ap = 3;
  return b;
}

// Ending reachability smoke checks: direct, player-visible conditions for both wins and a standard defeat.
const retreat = newGame();
retreat.S.retreat = { x: retreat.S.player.x, y: retreat.S.player.y };
retreat.doAction('retreat');
console.log(`结局·全身而退: ${retreat.S.over && retreat.S.end && retreat.S.end.title || '触发'}`);

const siege = newGame();
const siegeBase = baseSetup(siege, { sword: 80, shield: 40, dragoon: 20, bomber: 10 }, 1);
siege.doAction('break-wall'); siege.onCellClick(siegeBase.x, siegeBase.y);
siege.doAction('break-wall'); siege.onCellClick(siegeBase.x, siegeBase.y);
siege.S.player.x = siege.S.basePos.x; siege.S.player.y = siege.S.basePos.y;
siege.resolveRoomBattles();
console.log(`结局·王国之子: ${siege.S.over && siege.S.garrison === 0 ? '可达' : '未触发'}`);

const defeat = newGame();
defeat.S.over = false; defeat.S.player.sword = 1; defeat.S.player.shield = 0;
defeat.S.player.dragoon = 0; defeat.S.player.bomber = 0; defeat.S.player.xbow = 0;
defeat.battle(1000, '测试追兵', 'shield', true);
console.log(`结局·天道难违: ${defeat.S.over ? '可达' : '未触发'}`);

const tyrant = newGame();
tyrant.S.deadTotal = 20; tyrant.enterAbyss();
tyrant.S.lower.army = 1; tyrant.S.lower.rage = 35;
const tp = tyrant.lowerPlat(tyrant.S.lower.plat);
tp.tribe = 100; tp.reward = 10; tyrant.S.treasures = [];
tyrant.lowerAction('conquer');
console.log(`结局·暴君末路: ${tyrant.S.over ? '可达' : '未触发'}`);

const echo = newGame();
echo.S.deadTotal = 20; echo.enterAbyss();
echo.S.lower.army = 1; echo.S.treasures = [];
const ep = echo.lowerPlat(echo.S.lower.plat);
ep.echo = true;
echo.lowerAction('trial');
console.log(`结局·回声噬主: ${echo.S.over ? '可达' : '未触发'}`);

// Siege route checks: ram-gated two-hit breach, bomb breach + diminishing garrison damage, and ranged suppression.
const hammer = newGame();
const hb = baseSetup(hammer, { sword: 40, shield: 20 }, 75);
const hp = hammer.S.player;
hammer.S.siegeRams = [];
const apBeforeRam = hammer.S.ap;
hammer.doAction('break-wall'); hammer.onCellClick(hb.x, hb.y);
const blockedWithoutRam = hammer.S.ap === apBeforeRam;
hammer.S.pendingEdge = null;
hammer.S.siegeRams = [hammer.CONFIG.SIEGE_RAM_DURABILITY];
hammer.doAction('break-wall'); hammer.onCellClick(hb.x, hb.y);
hammer.doAction('break-wall'); hammer.onCellClick(hb.x, hb.y);
const hKey = hammer.edgeKey(hp.x, hp.y, hb.x, hb.y);
console.log(`攻城·攻城槌: 无槌${blockedWithoutRam ? '无法施工且不扣AP' : '规则异常'}；两击后金墙=${hammer.S.goldWalls[hKey] || 0}，槌具=${hammer.S.siegeRams.length}`);

const bomb = newGame();
const bb = baseSetup(bomb, { sword: 50, shield: 30 }, 75);
bomb.S.bombs = 2;
bomb.doAction('use-bomb'); bomb.onCellClick(bb.x, bb.y);
const after1 = bomb.S.garrison;
bomb.doAction('use-bomb'); bomb.onCellClick(bb.x, bb.y);
console.log(`攻城·炸弹: 两枚后驻军=${bomb.S.garrison}（首枚后${after1}，递减序列生效），金墙=${Object.keys(bomb.S.goldWalls).length}`);

function volley(comp) {
  const P = newGame();
  const b = baseSetup(P, comp, 60);
  P.S.player.x = b.x; P.S.player.y = b.y;
  const before = P.armyTotal();
  P.resolveRoomBattles();
  return { lost: before - P.armyTotal(), garrison: P.S.garrison, over: P.S.over };
}
const noRanged = volley({ sword: 40, shield: 30 });
const ranged = volley({ sword: 30, shield: 20, dragoon: 15, bomber: 10 });
console.log(`攻城·远程压制: 无远程箭雨损失=${noRanged.lost}；龙骑+投弹损失=${ranged.lost}`);

// 局部攻城设施：破开一面金墙后，夺箭楼与军械库必须分日各进行一次。
const facilities = newGame();
const fb = baseSetup(facilities, { sword: 90, shield: 60 }, 75);
facilities.doAction('break-wall'); facilities.onCellClick(fb.x, fb.y);
facilities.doAction('break-wall'); facilities.onCellClick(fb.x, fb.y);
facilities.doAction('siege-arrow');
const arrowDisabled = facilities.S.siegeArrowDisabled;
facilities.S.ap = 3; facilities.S.day++;
facilities.doAction('siege-arsenal');
console.log(`攻城·局部设施: 箭楼=${arrowDisabled ? '失效' : '未夺取'}；军械库=${facilities.S.arsenalActive ? '完好' : '已毁'}`);

const gate = newGame();
const gb = baseSetup(gate, { sword: 90, shield: 60 }, 75);
const gdx = gate.S.player.x - gb.x, gdy = gate.S.player.y - gb.y;
const gdir = gdx < 0 ? 'w' : gdx > 0 ? 'e' : gdy < 0 ? 'n' : 's';
gate.S.siegeSideGate = { key: gate.edgeKey(gate.S.player.x, gate.S.player.y, gb.x, gb.y), dir: gdir };
gate.setEdge(gate.S.player.x, gate.S.player.y, gb.x, gb.y, true);
gate.S.brokenEdges.add(gate.S.siegeSideGate.key);
const permanentGate = gate.edgeOpen(gate.S.player.x, gate.S.player.y, gb.x, gb.y) && gate.S.siegeSideGate;
gate.S.ap = 3; gate.doAction('siege-arrow');
Object.assign(gate.S.player, { sword: 35, shield: 30, dragoon: 0, bomber: 0, xbow: 0 });
gate.S.day++; gate.S.ap = 3; gate.S.garrison = 1;
gate.moveTo(gb.x, gb.y);
console.log(`攻城·侧门: ${permanentGate && gate.S.siegeSideGate ? '永久开启' : '未开启'}；局部攻城后仍${gate.S.siegeSideGate ? '保留' : '消失'}；可由此总攻=${gate.S.over && gate.S.garrison === 0 ? '是' : '否'}`);

const underpass = newGame();
underpass.S.deadTotal = 20; underpass.enterAbyss();
underpass.S.lower.veinLinked = true; underpass.S.lower.veinNode = underpass.S.lower.plat;
underpass.S.lower.royalVein = underpass.S.lower.plat; underpass.S.lower.rage = 75; underpass.S.lower.conquered = 30;
underpass.S.garrison = 1;
Object.assign(underpass.S.player, { sword: 100, shield: 40, dragoon: 0, bomber: 0, xbow: 0 });
underpass.earthSiegeFromAbyss('assault');
console.log(`攻城·地脉: ${underpass.S.over && underpass.S.garrison === 0 ? '下层当场夺门' : '未触发'}；剩余部落兵=${underpass.S.lower.conquered}`);

const surrender = newGame();
const sb = baseSetup(surrender, { sword: 35, shield: 30 }, 90);
surrender.S.day = 13; surrender.S.ap = 1;
surrender.S.supplyDenied = surrender.CONFIG.SURRENDER_SUPPLY_NEED;
surrender.S.supplyHeavyDenied = 1; surrender.S.supplyStarveActive = true;
surrender.S.supplyStarveNights = surrender.CONFIG.SURRENDER_BLOCKADE_NIGHTS;
surrender.S.arsenalActive = true;
if (surrender.edgeOpen(surrender.S.player.x, surrender.S.player.y, sb.x, sb.y))
  throw new Error('surrender test requires an intact wall');
surrender.doAction('siege-surrender');
if (!surrender.S.over) throw new Error('surrender should work beside an intact wall and arsenal');
console.log(`结局·孤城请降: ${surrender.S.over ? '可达' : '未触发'}`);
