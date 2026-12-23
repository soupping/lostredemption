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

function game() {
  const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
  const { window } = dom;
  window.HTMLCanvasElement.prototype.getContext = () => ctxStub();
  window.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 600 });
  window.requestAnimationFrame = undefined;
  window.cancelAnimationFrame = () => {};
  window.setTimeout = () => 0;
  window.setInterval = () => 0;
vm.runInContext(bundle + `\n;window.__p={S,CONFIG,UI,SCEN_QUICK,SCEN_ADVANCED,TREASURE_POOL,SKY_POOL,ABYSS_POOL,SKY,UNIT_MARK,ENEMY_MARK,TRIBE_INFO,room,doAction,onCellClick,endDay,advanceMidWorldNight,updateRetreatTimeline,retreatMarker,gotoUpper,gotoMid,resetGameState,loadState,genUpper,genLower,exitAbyss,upperEndDay,upperAction,skyMove,skyIsl,resolveRoomBattles,resolveOmen,armyTotal,playerPower,previewBattle,previewBattleSequence,battleForecastHtml,previewSoulBattle,soulForecastHtml,tipLinesUpper,tipLinesLower,roomCap,ferryCost,skyDist,skyEnemyRange,skyAlertPower,skyBattleGold,slideIslandPosition,spaceTier,spaceBuildDo,spaceMoveDo,spaceMoveSnap,spaceFoldDo,foldLinkPassThrough,lowerPlat,lowerConnected,lowerBfs,lowerMove,lowerUniqueRoute,lowerAutoMove,lowerCarryRate,lowerRageForecast,lowerRebelTier,soulCap,spawnRebel,rebelPhase,nearestRebelDist,isPlatformPolluted,pollutePlatform,activeRebelCount,rebelPlanIntent,rebelIntentSegments,mergeRebelsAtPlatforms,normalizeLowerRebels,rememberLowerRoute,gainTreasure,useTreasure,shopOffers,situationCards,bfsDist,recordOffscreenStructureLoss,assaultCamp,siegeRamCount,siegeRamDurability,baseSightReport,baseWallStat,edgeKey,edgeOpen,setEdge,applyEdgeAction,markConstructedWall,buildActionPanel,render,actionContextVisible,actionUnavailableReason,runStatsReport,touchCombatPreviewAt,rangedStrike,anims,battle,keyMove,keyMoveGraph,confirmGraphSelection,cancelGraphSelection,registerSupplyDenial,surrenderGarrisonLimit,scenStart,scenNext,getScen:()=>scenActive,getScenGate:()=>scenGate,setScenGate:(g)=>{scenGate=g;},tutorialEvent,dailyWorldEvent,storyReset,storyStep,storyActionInfo,storyOpenPending,storyEpilogue,tipLayerSync,tipCheck,tipProgressLines,UCAM,doc:window.document,setRandom:(fn)=>{Math.random=fn;}};`, dom.getInternalVMContext());
  vm.runInContext('window.__p.setRandom = setGameRandomSource;', dom.getInternalVMContext());
  vm.runInContext('Object.assign(window.__p, { isSupplyStarving, surrenderReady, campaignRouteState, svEncode, svDecode, enemyPhase, scenDone, scenGo });', dom.getInternalVMContext());
  const P = window.__p;
  P.resetGameState(0, true);
  return P;
}

// 训练软上限只减半新增收益，跨层练高后回到中层也不能降低等级。
const trainingBoundary = game();
for (const [act, level, life, forge, expected] of [
  ['train-atk', 0, 100, 0, 1],
  ['train-atk', 9.5, 100, 0, 10.25],
  ['train-atk', 10, 100, 0, 10.5],
  ['train-atk', 12, 100, 0, 12.5],
  ['train-def', 12, 100, 0, 12.5],
  ['train-atk', 12, 100, 2, 12.75],
  ['train-atk', 12, 15, 0, 12.1],
]) {
  trainingBoundary.resetGameState(0);
  const ts = trainingBoundary.S, key = act === 'train-atk' ? 'atk' : 'def';
  ts.commander = 'yan'; ts.skills.a = forge; ts.player[key] = level;
  const tr = trainingBoundary.room(ts.player.x, ts.player.y);
  tr.life = life;
  trainingBoundary.doAction(act);
  if (Math.abs(ts.player[key] - expected) > 1e-9 || ts.ap !== 2
    || tr.life !== life - trainingBoundary.CONFIG.TRAIN_LIFE)
    throw new Error(`training soft-cap regression: ${act}, level=${level}, life=${life}`);
}
console.log('训练软上限：跨线/高等级/主帅加成/危房衰减仍提升，攻防均不降级');

// 1) 中层重返：敌军状态保持，不缩放、不补回、不误刷新补给队。
const m = game();
m.S.enemies = [
  { id: 1, x: m.S.spawn.x, y: m.S.spawn.y, size: 1, base: 30, guard: false, type: 'sword' },
  { id: 2, x: m.S.spawn.x, y: m.S.spawn.y, size: 12, base: 12, guard: false, role: 'supply', type: 'shield' },
];
m.S.layer = 'upper';
m.gotoMid('crack', 1);
const hunter = m.S.enemies.find(e => e.id === 1);
const supply = m.S.enemies.find(e => e.role === 'supply');
if (hunter.size !== 1 || supply.size !== 12 || m.S.enemies.length !== 2 || 'midEntries' in m.S)
  throw new Error('mid persistence regression');
console.log(`中层重返: 追兵=${hunter.size}（保持），补给队=${supply.size}（保持），敌军总数=${m.S.enemies.length}`);

// 1.1) 旧上层存档：自动补建巡天台；损坏存档载入失败时恢复当前局。
const legacyUpper = game();
legacyUpper.genUpper(); legacyUpper.S.layer = 'upper';
const legacyUpperSave = {
  ...legacyUpper.S,
  upper: { ...legacyUpper.S.upper, islands: legacyUpper.S.upper.islands.map(i => ({ ...i })) },
};
legacyUpperSave.upper.islands.forEach(i => { if (i.type === 'watchtower') i.type = 'normal'; delete i.watchDefeated; });
delete legacyUpperSave.upper.watchtowerId;
delete legacyUpperSave.upper.watchIntroShown;
delete legacyUpperSave.treasurePity;
legacyUpperSave.upper.enemies.push({ id: 1001, isl: 0, size: 9, base: 9, type: 'sword' });
if (!legacyUpper.loadState(legacyUpperSave)) throw new Error('legacy upper save failed to load');
const migratedWatch = legacyUpper.S.upper.islands.find(i => i.id === legacyUpper.S.upper.watchtowerId);
if (!migratedWatch || migratedWatch.type !== 'watchtower' || migratedWatch.watchDefeated !== false
  || legacyUpper.S.upper.watchIntroShown !== false || legacyUpper.S.saveVersion !== 3
  || legacyUpper.S.upper.enemies.find(e => e.id === 1001).role !== 'patrol'
  || legacyUpper.S.treasurePity.blue !== 0 || legacyUpper.S.treasurePity.purple !== 0)
  throw new Error('legacy watchtower migration regression');
const stableDay = legacyUpper.S.day;
const stableWatchId = legacyUpper.S.upper.watchtowerId;
const corruptSave = { ...legacyUpper.S, rooms: [null] };
if (legacyUpper.loadState(corruptSave) || legacyUpper.S.day !== stableDay
  || legacyUpper.S.upper.watchtowerId !== stableWatchId || !Array.isArray(legacyUpper.S.rooms)
  || legacyUpper.S.rooms.some(rm => !rm)) throw new Error('failed-load rollback regression');
console.log(`旧上层存档: 已补建巡天台 #${migratedWatch.id}；损坏存档失败后当前局保持完整`);

const legacyRetreat = game();
const legacyRetreatSave = { ...legacyRetreat.S, day: 15, retreat: null };
delete legacyRetreatSave.retreatPlan;
if (!legacyRetreat.loadState(legacyRetreatSave) || !legacyRetreat.S.retreatPlan || legacyRetreat.S.retreat)
  throw new Error('legacy day-15 retreat planning migration regression');
const legacyOpen = game();
const legacyOpenSave = { ...legacyOpen.S, day: 22, retreat: null };
delete legacyOpenSave.retreatPlan;
if (!legacyOpen.loadState(legacyOpenSave) || legacyOpen.S.retreatPlan || !legacyOpen.S.retreat)
  throw new Error('legacy day-22 retreat opening migration regression');
console.log('旧撤退存档: 第15天载入即标定，第22天载入即开放');

// 2) 上层清场巡逻：清空后日结补回一支远端小队（随机地图找不到远端点时允许 0）。
let patrolSuccess = 0;
for (let i = 0; i < 12; i++) {
  const u = game();
  u.genUpper();
  u.S.layer = 'upper';
  u.S.upper.enemies = [];
  u.upperEndDay();
  if (u.S.upper.enemies.length >= 1) patrolSuccess++;
}
if (patrolSuccess < 10) throw new Error(`upper patrol regression: ${patrolSuccess}/12`);
console.log(`上层巡逻: ${patrolSuccess}/12 局清场后补回巡逻队`);

// 3) 扎营：只扣建设点和木材，不扣 AP。
const c = game();
const r = c.room(c.S.player.x, c.S.player.y);
r.camp = false;
if (c.CONFIG.BUILD_POINTS_PER_DAY !== 1 || c.S.buildPts !== 1)
  throw new Error('daily build-point regression');
c.S.wood = c.CONFIG.CAMP_WOOD; c.S.ap = 3;
c.doAction('camp');
if (!r.camp || c.S.buildPts !== 0 || c.S.ap !== 3) throw new Error('camp cost regression');
console.log(`扎营: 建设点=${c.S.buildPts}，AP=${c.S.ap}，木材=${c.S.wood}`);

// 3.05) 弩手独立征招：花 AP 而非建设点，不消耗剑客，并且全军每日一次。
const xbowRecruit = game();
const xr = xbowRecruit.room(xbowRecruit.S.player.x, xbowRecruit.S.player.y);
xr.xbCamp = true;
xr.life = 120;
xbowRecruit.S.wood = xbowRecruit.CONFIG.XBOW_WOOD * 2;
xbowRecruit.S.ap = 3; xbowRecruit.S.buildPts = 1;
const swordBeforeXbow = xbowRecruit.S.player.sword;
xbowRecruit.doAction('recruit-xbow');
if (xbowRecruit.S.player.xbow !== xbowRecruit.CONFIG.XBOW_RECRUIT
  || xbowRecruit.S.player.sword !== swordBeforeXbow
  || xbowRecruit.S.ap !== 2 || xbowRecruit.S.buildPts !== 1
  || xbowRecruit.S.wood !== xbowRecruit.CONFIG.XBOW_WOOD)
  throw new Error('standalone xbow recruit cost regression');
xbowRecruit.doAction('recruit-xbow');
if (xbowRecruit.S.player.xbow !== xbowRecruit.CONFIG.XBOW_RECRUIT
  || xbowRecruit.S.ap !== 2 || xbowRecruit.S.wood !== xbowRecruit.CONFIG.XBOW_WOOD)
  throw new Error('daily xbow recruit limit regression');
xbowRecruit.S.enemies = [{ id: 9888, x: xr.x, y: xr.y, size: 5, base: 5, guard: false, type: 'sword' }];
if (xbowRecruit.UI.mid.can('strike')) throw new Error('xbow active ranged-strike regression');
console.log(`弩手征招: +${xbowRecruit.S.player.xbow}，AP -1，建设点不变；当日不可重复且未解锁主动远程打击`);

// 3.08) 上层远程兵动画分型：龙骑贯射与投弹散射均允许多发同时存在。
const rangedFx = game();
const rp = rangedFx.S.player;
const rtx = rp.x + (rp.x + 1 < rangedFx.CONFIG.W ? 1 : -1), rty = rp.y;
rp.dragoon = 2; rp.bomber = 2;
rangedFx.S.enemies = [
  { id: 9886, x: rtx, y: rty, size: 20, base: 20, guard: false, type: 'sword' },
  { id: 9887, x: rtx, y: rty, size: 20, base: 20, guard: false, type: 'shield' },
];
rangedFx.doc.defaultView.requestAnimationFrame = () => 0;
rangedFx.rangedStrike(rtx, rty);
const boltFx = rangedFx.anims.filter(a => a.kind === 'bolt');
const bombFx = rangedFx.anims.filter(a => a.kind === 'bomb');
if (boltFx.length !== 2 || bombFx.length !== 2 || bombFx.some(a => !a.volley)
  || new Set(bombFx.map(a => `${a.scatterX},${a.scatterY}`)).size !== 2)
  throw new Error('typed ranged animation regression');
console.log('远程动画: 龙骑双发冷色贯射；投弹双发暖色散射，互不覆盖');

// 3.1) 弩手留守后是实体远程哨营：每晚只向两格内一支敌军射击一次。
const sentry = game();
const sr = sentry.room(sentry.S.player.x, sentry.S.player.y);
sr.camp = true; sr.garrisonXbow = 3;
const st = sentry.S.rooms.find(rm => !rm.collapsed && !rm.base
  && Math.abs(rm.x - sr.x) + Math.abs(rm.y - sr.y) === 2);
if (!st) throw new Error('no sentry target room');
sentry.S.enemies = [{ id: 9890, x: st.x, y: st.y, size: 5, base: 5, guard: true, type: 'sword' }];
sentry.endDay();
const shot = sentry.S.enemies.find(e => e.id === 9890);
if (!shot || shot.size !== 2 || sr.garrisonXbow !== 3) throw new Error('sentry ranged-fire regression');
console.log(`哨营远射: 3名弩手每晚射程2，单次歼敌3，留守人数保持${sr.garrisonXbow}`);

// 4) 大本营增援封顶：由抵达的补给车队触发，且不会超过 150。
const g = game();
g.S.day = 12; g.S.garrison = 149;
const muster = g.S.rooms.find(rm => !rm.base && !rm.collapsed);
if (!muster) throw new Error('no muster room for supply cap regression');
g.S.enemies.push({ id: 9901, x: muster.x, y: muster.y, size: 10, base: 10, guard: false,
  type: 'sword', role: 'supply', muster: { x: muster.x, y: muster.y }, cargo: 5, stalled: 0 });
g.endDay();
if (g.S.garrison !== 150) throw new Error(`garrison cap regression: ${g.S.garrison}`);
console.log(`大本营封顶: ${g.S.garrison}`);

// 4.1) 辎道关口：必须消耗建设点，取消增援并固定缴获木材，护卫转为追兵。
// 木材结算不掷随机军需；0/2/3 候选值只改变这一笔固定数量。
function supplyGateFixture(woodValue) {
  const g = game();
  const p = g.S.player;
  const muster = g.S.rooms.find(rm => !rm.collapsed && !rm.base
    && (rm.x !== p.x || rm.y !== p.y));
  if (!muster) throw new Error('no muster room for supply gate regression');
  const cart = { id: 9911, x: muster.x, y: muster.y, size: 18, base: 18,
    guard: false, type: 'shield', role: 'supply', heavy: true, cargo: 8,
    muster: { x: muster.x, y: muster.y },
    gate: { x: p.x, y: p.y, routeStep: 3, toMuster: 0 } };
  g.S.enemies = [cart];
  if (Number.isFinite(woodValue)) g.CONFIG.SUPPLY_GATE_WOOD = woodValue;
  return { g, cart, p };
}
for (const gateWood of [0, 2, 3]) {
  const { g } = supplyGateFixture(gateWood);
  const wood = g.S.wood, bombs = g.S.bombs, rams = g.S.siegeRams.length;
  g.doAction('supply-blockade');
  if (g.S.buildPts !== 0 || g.S.supplyDenied !== 1 || g.S.wood !== wood + gateWood
    || g.S.bombs !== bombs || g.S.siegeRams.length !== rams
    || g.S.enemies.some(e => e.role === 'supply')
    || !g.S.enemies.some(e => e.role === 'escort' && e.size === 18))
    throw new Error(`supply gate wood regression: candidate ${gateWood}`);
}
console.log('辎道关口: 建设点-1，固定木材0/2/3精确入账，护卫转追兵');

// 普通车队、无建设点、关口失效、已解决的车队和重复点击都不能花费或结算木材。
{
  const { g, cart } = supplyGateFixture(3);
  delete cart.gate;
  const wood = g.S.wood, build = g.S.buildPts;
  g.doAction('supply-blockade');
  if (g.S.wood !== wood || g.S.buildPts !== build || g.S.supplyDenied !== 0
    || !g.S.enemies.includes(cart) || g.S.enemies.some(e => e.role === 'escort'))
    throw new Error('ordinary convoy incorrectly accepted a supply-gate reward');
}
{
  const { g, cart } = supplyGateFixture(3);
  g.S.buildPts = 0;
  const wood = g.S.wood;
  g.doAction('supply-blockade');
  if (g.S.wood !== wood || g.S.buildPts !== 0 || g.S.supplyDenied !== 0
    || !g.S.enemies.includes(cart) || g.S.enemies.some(e => e.role === 'escort'))
    throw new Error('supply-gate reward without a build point regression');
}
{
  const { g, cart } = supplyGateFixture(3);
  cart.supplyResolved = true;
  const wood = g.S.wood, build = g.S.buildPts;
  g.doAction('supply-blockade');
  if (g.S.wood !== wood || g.S.buildPts !== build || g.S.supplyDenied !== 0
    || !g.S.enemies.includes(cart) || g.S.enemies.some(e => e.role === 'escort'))
    throw new Error('resolved supply cart was settled again at a gate');
}
{
  const { g, cart } = supplyGateFixture(3);
  cart.gate.toMuster = 2;
  const wood = g.S.wood, build = g.S.buildPts;
  g.doAction('supply-blockade');
  if (g.S.wood !== wood || g.S.buildPts !== build || g.S.supplyDenied !== 0
    || !g.S.enemies.includes(cart) || g.S.enemies.some(e => e.role === 'escort'))
    throw new Error('expired supply gate still paid wood or spent a build point');
}
{
  const { g } = supplyGateFixture(3);
  g.doAction('supply-blockade');
  const wood = g.S.wood;
  g.S.buildPts = 1;
  g.doAction('supply-blockade');
  if (g.S.wood !== wood || g.S.buildPts !== 1 || g.S.supplyDenied !== 1
    || g.S.enemies.filter(e => e.role === 'escort').length !== 1)
    throw new Error('repeated supply-gate click consumed resources or re-awarded wood');
}
console.log('辎道关口: 普通车/无建设点/已失效/已解决/重复点击均不花费、不结算');

// 正面截车仍是 6 木材和原有随机军需；转成的护卫被击杀不再结算车队奖励。
{
  const g = game();
  const p = g.S.player;
  const cart = { id: 9921, x: p.x, y: p.y, size: 1, base: 1, guard: false,
    type: 'sword', role: 'supply', cargo: 5, muster: { x: p.x, y: p.y } };
  g.S.enemies = [cart];
  g.setRandom(() => 0.99);
  Object.assign(p, { sword: 200, shield: 100, dragoon: 0, bomber: 0, xbow: 0 });
  const wood = g.S.wood, bombs = g.S.bombs, rams = g.S.siegeRams.length;
  g.resolveRoomBattles();
  if (g.S.wood !== wood + g.CONFIG.SUPPLY_WOOD || g.S.supplyDenied !== 1
    || g.S.bombs !== bombs || g.S.siegeRams.length !== rams)
    throw new Error('frontal supply interception changed wood or random loot');
}
{
  const { g } = supplyGateFixture(3);
  g.doAction('supply-blockade');
  const wood = g.S.wood;
  const escort = g.S.enemies.find(e => e.role === 'escort');
  if (!escort) throw new Error('supply-gate escort was not created');
  escort.size = 1;
  g.S.enemies = [escort];
  Object.assign(g.S.player, { x: escort.x, y: escort.y, sword: 200, shield: 100,
    dragoon: 0, bomber: 0, xbow: 0 });
  g.setRandom(() => 0.99);
  g.resolveRoomBattles();
  if (g.S.enemies.some(e => e.role === 'escort') || g.S.wood !== wood
    || g.S.supplyDenied !== 1)
    throw new Error('killing the gate escort re-awarded the convoy or changed the count');
}
console.log('辎道关口: 正面截车仍6木+原军需；护卫死亡不再给车队奖励');

// 读档保留实际木材与已结算的关口；载入后不能再次领取同一笔。
{
  const { g } = supplyGateFixture();
  const savedBefore = g.svDecode(g.svEncode(g.S));
  if (!g.loadState(savedBefore)) throw new Error('supply-gate save before blockade failed to load');
  const wood = g.S.wood, gateWood = g.CONFIG.SUPPLY_GATE_WOOD;
  g.doAction('supply-blockade');
  if (g.S.wood !== wood + gateWood || g.S.supplyDenied !== 1)
    throw new Error('loaded supply gate did not settle exactly once');
}
{
  const { g } = supplyGateFixture(3);
  g.doAction('supply-blockade');
  const wood = g.S.wood;
  if (!g.loadState(g.svDecode(g.svEncode(g.S))))
    throw new Error('supply-gate save after blockade failed to load');
  if (g.S.wood !== wood || g.S.supplyDenied !== 1
    || !g.S.enemies.some(e => e.role === 'escort'))
    throw new Error('loaded supply-gate resources or count were not preserved');
  g.S.buildPts = 1;
  g.doAction('supply-blockade');
  if (g.S.wood !== wood || g.S.buildPts !== 1)
    throw new Error('loading a settled gate allowed a second wood reward');
}
console.log('辎道关口: 读档保留木材与计数，单次结算不重复');

// 4.2) 关口不是每支车队的免费按钮：每波仅一处，固定绑定最强重载车队且必须可赶上。
let supplyGateWaves = 0;
for (let i = 0; i < 24; i++) {
  const sg = game();
  sg.S.commander = 'xuan'; sg.S.day = 7; sg.S.enemies = [];
  sg.endDay();
  const carts = sg.S.enemies.filter(e => e.role === 'supply');
  const gates = sg.S.enemies.filter(e => e.role === 'supply' && e.gate);
  const heavy = sg.S.enemies.filter(e => e.role === 'supply' && e.heavy);
  if (gates.length > 1) throw new Error(`supply gate count regression: ${gates.length}`);
  if (heavy.length !== 1 || gates[0] !== heavy[0])
    throw new Error(`supply heavy-convoy binding regression: carts=${carts.length}, heavy=${heavy.length}, gates=${gates.length}`);
  if ((heavy[0].loading || 0) < 1) throw new Error('supply heavy-convoy loading window regression');
  if (gates.length === 1 && (gates[0].cargo !== Math.max(...carts.map(e => e.cargo))
    || gates[0].base !== Math.max(...carts.map(e => e.base))))
    throw new Error('supply gate was not assigned to strongest convoy');
  if (gates.length === 1) supplyGateWaves++;
}
if (supplyGateWaves !== 24) throw new Error(`supply gate availability regression: ${supplyGateWaves}/24`);
console.log(`辎道关口分布: ${supplyGateWaves}/24 局首波出现（固定绑定同波最强车队，每波恰好一处）`);

// 5) 封顶压力对照：只比较攻城结算，不模拟跑图，判断 150 是否把路线推成必死。
function siegeTrial(comp, garrison) {
  const P = game();
  const S = P.S;
  S.layer = 'mid'; S.commander = 'xuan'; S.garrison = garrison; S.goldWalls = {};
  S.player.x = S.basePos.x; S.player.y = S.basePos.y;
  Object.assign(S.player, { sword: comp.sword || 0, shield: comp.shield || 0,
    dragoon: comp.dragoon || 0, bomber: comp.bomber || 0, xbow: comp.xbow || 0, atk: 0, def: 0 });
  S.player.elite = { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 };
  S.over = false; S.deadTotal = 0; S.garrisonType = 'shield';
  P.resolveRoomBattles();
  return S.garrison === 0;
}
const siegeComps = [
  ['近战112人', { sword: 70, shield: 42 }],
  ['远程110人', { sword: 60, shield: 25, dragoon: 15, bomber: 10 }],
  ['弩手110人', { sword: 55, shield: 35, xbow: 20 }],
];
for (const garrison of [114, 150]) {
  const out = siegeComps.map(([name, comp]) => {
    let wins = 0;
    for (let i = 0; i < 30; i++) if (siegeTrial(comp, garrison)) wins++;
    return `${name} ${wins}/30`;
  });
  console.log(`攻城驻军${garrison}: ${out.join(' | ')}`);
}

// 6) 收服航线：安全港互联免费；三港立誓后巡天台内应不再检查灭口记录。
const a = game();
a.genUpper(); a.S.layer = 'upper';
const ports = a.S.upper.islands.slice(0, 3);
ports.forEach(i => { i.assimilated = true; i.ferry = 'alive'; });
a.S.upper.playerIsl = ports[0].id;
a.S.upper.watchtowerId = ports[0].id;
ports[0].type = 'watchtower'; ports[0].watchDefeated = false;
const safeFare = a.ferryCost(a.skyDist(ports[0], ports[1]), ports[0], ports[1]);
if (safeFare !== 0 || !a.UI.upper.can('infiltrate')) throw new Error('safe-port oath regression');
console.log('安全港: 港间免费；收服3名后巡天台内应可用');

// 6.01) 安全港：2 AP+3币；不产币；港间免费；敌军抵港只停一夜。
const portRules = game();
portRules.genUpper(); portRules.S.layer = 'upper'; portRules.S.gold = 3; portRules.S.ap = 2;
const portU = portRules.S.upper;
const homePort = portU.islands[portU.playerIsl];
homePort.ferry = 'alive'; homePort.assimilated = false;
portRules.UI.upper.action('assimilate');
if (!homePort.assimilated || portRules.S.gold !== 0 || portRules.S.ap !== 0)
  throw new Error('safe-port build cost regression');
const secondPort = portU.islands.find(i => i.id !== homePort.id);
secondPort.assimilated = true; secondPort.ferry = 'alive';
if (portRules.ferryCost(portRules.skyDist(homePort, secondPort), homePort, secondPort) !== 0)
  throw new Error('safe-port free network regression');
portU.enemies = [];
const goldBeforePortNight = portRules.S.gold;
portRules.upperEndDay();
if (portRules.S.gold !== goldBeforePortNight) throw new Error('safe-port generated obsolete tribute');

// 将三座测试岛排成追击链：安全港首夜拒载，次夜敌军强行离港。
const hold = game();
hold.genUpper(); hold.S.layer = 'upper';
const HU = hold.S.upper;
HU.islands.forEach((i, n) => { i.x = 20 + n; i.y = 20; i.type = 'normal'; i.assimilated = false; i.ferry = 'alive'; });
const hp0 = HU.islands[0], hp1 = HU.islands[1], hp2 = HU.islands[2];
Object.assign(hp0, { x: 0, y: 0, assimilated: true });
Object.assign(hp1, { x: 2.5, y: 0 });
Object.assign(hp2, { x: 5, y: 0 });
HU.playerIsl = hp2.id;
HU.enemies = [{ id: 9001, isl: hp0.id, size: 10, base: 10, type: 'sword' }];
hold.upperEndDay();
if (HU.enemies[0].isl !== hp0.id || HU.enemies[0].safeHeldIsl !== hp0.id)
  throw new Error('safe-port first-night hold regression');
hold.upperEndDay();
if (HU.enemies[0].isl !== hp1.id || HU.enemies[0].safeHeldIsl !== undefined)
  throw new Error('safe-port one-night-only hold regression');
console.log('安全港: 2 AP+3币；港间免费且不产币；追兵只滞留一夜');

// 5.25) 接替者是低价断航修复：3 币复航，不附送免费远航。
const replacement = game();
replacement.genUpper(); replacement.S.layer = 'upper'; replacement.S.gold = replacement.SKY.HIRE_COST;
const replacementIsl = replacement.skyIsl(replacement.S.upper.playerIsl);
replacementIsl.ferry = 'dead'; replacementIsl.regrow = 2;
const contractsBeforeHire = replacement.S.upper.freeFerryTrips;
replacement.upperAction('hire');
if (replacement.SKY.HIRE_COST !== 3 || replacement.S.gold !== 0 || replacementIsl.ferry !== 'alive'
  || replacementIsl.regrow !== 0 || replacement.S.upper.freeFerryTrips !== contractsBeforeHire)
  throw new Error('replacement ferryman price regression');
replacementIsl.ferry = 'dead'; replacement.S.gold = 2;
if (replacement.UI.upper.can('hire') || !replacement.actionUnavailableReason('hire', true).includes('缺 1 币'))
  throw new Error('replacement ferryman disabled reason regression');
console.log('雇佣接替者: 3币立即复航；不附送免费远航；余额不足时显示准确缺口');

const loot = game();
if ([loot.skyBattleGold({ base: 15 }), loot.skyBattleGold({ base: 16 }), loot.skyBattleGold({ base: 31 })].join(',') !== '3,5,7'
  || loot.skyBattleGold({ base: 31, role: 'patrol' }) !== 0)
  throw new Error('upper tiered battle loot regression');
loot.genUpper(); loot.S.layer = 'upper'; loot.S.gold = 0;
Object.assign(loot.S.player, { sword: 100, shield: 100, dragoon: 0, bomber: 0, xbow: 0 });
loot.battle(16, '测试初始追兵', 'sword', false, 1, false, 1, false, loot.skyBattleGold({ base: 16 }));
if (loot.S.gold !== 5) throw new Error('upper battle did not award tiered loot');
console.log('上层战利品: 初始追兵按编制3/5/7币；再生巡逻不产币');

const pureSideGate = game();
pureSideGate.S.layer = 'mid'; pureSideGate.S.garrison = 90;
const wallForecast = pureSideGate.baseWallStat();
pureSideGate.S.siegeSideGate = { key: 'test', dir: 'n' };
const sideGateForecast = pureSideGate.baseWallStat();
if (wallForecast.volley !== sideGateForecast.volley || wallForecast.xb !== sideGateForecast.xb)
  throw new Error('side gate incorrectly reduced arrow volley');
console.log(`巡天台侧门：侧门标记不免箭雨，剩余驻军正常产生箭雨 ${sideGateForecast.volley}`);

// 6.02) 达标后持续断粮，真实入城中断；累计资格保留，下一次截车恢复。
function starvationFixture() {
  const g = game();
  g.resetGameState(0);
  Object.assign(g.S, { commander: 'xuan', layer: 'mid', day: 2, garrison: 110, enemies: [], war: null });
  g.CONFIG.SUPPLY_DAYS = [];
  return g;
}
function interceptConvoy(g, heavy) {
  const s = g.S, p = s.player;
  const muster = s.rooms.find(rm => !rm.base && !rm.collapsed && (rm.x !== p.x || rm.y !== p.y));
  const cart = { id: 9919, x: p.x, y: p.y, size: 1, base: 1, guard: false,
    type: 'sword', role: 'supply', heavy, cargo: 5, muster: { x: muster.x, y: muster.y } };
  if (heavy) {
    cart.gate = { x: p.x, y: p.y, toMuster: 0 };
    s.buildPts = 1;
    s.enemies = [cart];
    g.doAction('supply-blockade');
  } else {
    Object.assign(p, { sword: 200, shield: 100, dragoon: 0, bomber: 0, xbow: 0 });
    s.enemies = [cart];
    g.resolveRoomBattles();
  }
  if (s.enemies.some(e => e.role === 'supply')) throw new Error('interception fixture failed');
  s.enemies = [];
}
function qualifyBlockade(g) {
  interceptConvoy(g, true);
  if (g.isSupplyStarving() || g.S.supplyStarveNights !== 0)
    throw new Error('one heavy convoy incorrectly qualified for starvation');
  interceptConvoy(g, false);
  if (!g.isSupplyStarving() || g.S.supplyDenied !== 2 || g.S.supplyHeavyDenied !== 1
    || g.S.supplyStarveNights !== 0)
    throw new Error('two interceptions including heavy did not activate starvation');
}
function starvationNight(g) {
  g.advanceMidWorldNight({ x: g.S.spawn.x, y: g.S.spawn.y });
}
function addArrivingConvoy(g) {
  const muster = g.S.rooms.find(rm => !rm.base && !rm.collapsed);
  g.S.enemies.push({ id: 9920, x: muster.x, y: muster.y, size: 8, base: 8,
    guard: false, type: 'shield', role: 'supply', cargo: 5,
    muster: { x: muster.x, y: muster.y } });
}
const starvation = starvationFixture();

// A real spawned wave, with a controlled open road and no unrelated opponents.
function delayWave() {
  const g = starvationFixture(), s = g.S;
  g.setRandom(() => 0.5);
  s.day = 7; g.CONFIG.SUPPLY_DAYS = [7];
  starvationNight(g);
  const carts = s.enemies.filter(e => e.role === 'supply');
  const normal = carts.find(e => !e.heavy), heavy = carts.find(e => e.heavy);
  if (carts.length !== 2 || !normal || !heavy || normal.waveId !== 0 || heavy.waveId !== 0)
    throw new Error('generated wave did not give both convoys the same wave identity');
  g.CONFIG.SUPPLY_DAYS = [];
  s.enemies = [normal, heavy]; s.day = 8;
  for (const r of s.rooms) {
    r.camp = false; r.garrisonXbow = 0;
  }
  for (let x = 0; x <= 4; x++) {
    Object.assign(g.room(x, 1), { collapsed: false, base: false, life: 120, mergedInto: null, area: 1 });
    if (x) g.setEdge(x - 1, 1, x, 1, true);
  }
  Object.assign(normal, { x: 0, y: 1, muster: { x: 4, y: 1 }, loading: 0 });
  Object.assign(heavy, { x: 0, y: 1, muster: { x: 4, y: 1 }, loading: 0,
    gate: { x: 2, y: 1, toMuster: 0 } });
  return { g, normal, heavy };
}
function captureHeavy(f, method) {
  const { g, heavy } = f, s = g.S;
  if (method === 'gate') {
    Object.assign(s.player, { x: 2, y: 1 }); s.buildPts = 1;
    const wood = s.wood;
    g.doAction('supply-blockade');
    if (s.wood !== wood + g.CONFIG.SUPPLY_GATE_WOOD)
      throw new Error('native heavy gate interception failed its wood reward');
    s.enemies = s.enemies.filter(e => e.role === 'supply');
  } else {
    Object.assign(s.player, { x: heavy.x, y: heavy.y, sword: 200, shield: 100,
      dragoon: 0, bomber: 0, xbow: 0 });
    // Keep the ordinary convoy out of the player's combat room.
    Object.assign(f.normal, { x: 1, y: 1 });
    heavy.size = 1;
    g.resolveRoomBattles();
  }
  if (s.enemies.includes(heavy) || s.supplyDenied !== 1 || s.supplyHeavyDenied !== 1)
    throw new Error(`native heavy ${method} interception failed`);
}
function cartSnapshot(g, cart) {
  return JSON.stringify({ x: cart.x, y: cart.y, cargo: cart.cargo, size: cart.size,
    denied: g.S.supplyDenied, heavy: g.S.supplyHeavyDenied, arrived: g.S.supplyArrived,
    wood: g.S.wood, bombs: g.S.bombs, garrison: g.S.garrison });
}
for (const method of ['gate', 'combat']) {
  const f = delayWave(), { g, normal } = f;
  captureHeavy(f, method);
  const before = cartSnapshot(g, normal);
  starvationNight(g);
  if (!g.S.enemies.includes(normal) || cartSnapshot(g, normal) !== before)
    throw new Error(`${method} heavy interception did not hold ordinary intact for one night`);
  starvationNight(g);
  if (g.S.enemies.includes(normal) && normal.x === JSON.parse(before).x && normal.y === JSON.parse(before).y)
    throw new Error(`${method} ordinary convoy did not resume after its single held night`);
}
// A global enemy freeze already stops convoys; their earned pause applies
// on the next ground movement rather than being spent during that freeze.
for (const field of ['freezeTurns', 'avoidTurns']) {
  const f = delayWave(), { g, normal } = f;
  captureHeavy(f, 'gate');
  g.S[field] = 1;
  const x = normal.x, y = normal.y;
  starvationNight(g);
  if (normal.x !== x || normal.y !== y || normal.heavyDelay !== 1)
    throw new Error(`${field} consumed the convoy's pending movement pause`);
  starvationNight(g);
  if (normal.x !== x || normal.y !== y || normal.heavyDelay)
    throw new Error(`${field} failed to apply the convoy's pause after the freeze`);
  starvationNight(g);
  if (g.S.enemies.includes(normal) && normal.x === x && normal.y === y)
    throw new Error(`${field} caused the convoy's pause to repeat`);
}

// Save/load must preserve a pending pause and must not reapply a consumed pause.
{
  const f = delayWave(), { g } = f;
  captureHeavy(f, 'gate');
  for (let phase = 0; phase < 2; phase++) {
    const saved = g.svDecode(g.svEncode(g.S));
    if (!g.loadState(saved)) throw new Error('pending convoy delay save failed to load');
    const normal = g.S.enemies.find(e => e.role === 'supply' && !e.heavy);
    const before = cartSnapshot(g, normal);
    starvationNight(g);
    const unchanged = g.S.enemies.includes(normal) && cartSnapshot(g, normal) === before;
    if (unchanged !== (phase === 0))
      throw new Error('saved convoy delay was lost or repeated');
  }
}

// An ordinary interception does not hold the heavy, and the held ordinary remains interceptable.
{
  const f = delayWave(), { g, normal, heavy } = f;
  Object.assign(g.S.player, { x: normal.x, y: normal.y, sword: 200, shield: 100,
    dragoon: 0, bomber: 0, xbow: 0 });
  Object.assign(heavy, { x: 3, y: 1 }); normal.size = 1;
  g.resolveRoomBattles();
  if (g.S.enemies.includes(normal) || heavy.heavyDelay || g.S.supplyDenied !== 1)
    throw new Error('ordinary combat interception incorrectly delayed heavy convoy');
  const x = heavy.x;
  starvationNight(g);
  if (g.S.enemies.includes(heavy) && heavy.x === x)
    throw new Error('heavy convoy failed to advance after ordinary interception');
}
{
  const f = delayWave(), { g, normal } = f;
  captureHeavy(f, 'gate');
  Object.assign(g.S.player, { x: normal.x, y: normal.y, sword: 200, shield: 100,
    dragoon: 0, bomber: 0, xbow: 0 });
  normal.size = 1; g.resolveRoomBattles();
  if (g.S.enemies.includes(normal) || g.S.supplyDenied !== 2)
    throw new Error('held ordinary convoy could not be actively intercepted');
}

// Legacy spawn IDs only match the precise ordinary/heavy pair, never another wave.
for (const kind of ['legacy', 'unrelated', 'different-wave', 'at-muster']) {
  const f = delayWave(), { g, normal, heavy } = f;
  if (kind === 'legacy' || kind === 'unrelated') {
    delete normal.waveId; delete heavy.waveId;
    if (kind === 'unrelated') normal.id += 10;
  } else if (kind === 'different-wave') normal.waveId++;
  else Object.assign(normal, { x: normal.muster.x, y: normal.muster.y });
  captureHeavy(f, 'gate');
  const before = cartSnapshot(g, normal);
  starvationNight(g);
  const held = g.S.enemies.includes(normal) && cartSnapshot(g, normal) === before;
  if (held !== (kind === 'legacy'))
    throw new Error(`same-wave or legacy convoy matching failed: ${kind}`);
  if (kind === 'at-muster' && g.S.supplyArrived !== 1)
    throw new Error('convoy already at muster did not retain arrival priority');
}

// A convoy removed by an earlier arrival, or no longer alive, is not delayed.
for (const kind of ['arrived', 'dead']) {
  const f = delayWave(), { g, normal } = f;
  if (kind === 'arrived') {
    Object.assign(normal, { x: normal.muster.x, y: normal.muster.y });
    g.enemyPhase({ playerPresent: false });
    if (g.S.enemies.includes(normal) || g.S.supplyArrived !== 1)
      throw new Error('arrival setup did not settle before heavy interception');
  } else normal.size = 0;
  captureHeavy(f, 'gate');
  if (normal.heavyDelay || normal.heavyDelayUsed)
    throw new Error(`heavy interception delayed an ${kind} convoy`);
}

// Sentry fire before movement uses the same interception and delay path.
{
  const f = delayWave(), { g, normal, heavy } = f;
  Object.assign(heavy, { x: 4, y: 3, size: 1 });
  Object.assign(g.room(4, 3), { collapsed: false, camp: true, garrisonXbow: 1, life: 120 });
  const before = cartSnapshot(g, normal), wood = g.S.wood;
  starvationNight(g);
  if (g.S.enemies.includes(heavy) || !g.S.enemies.includes(normal)
    || normal.x !== JSON.parse(before).x || normal.y !== JSON.parse(before).y
    || g.S.supplyDenied !== 1 || g.S.supplyHeavyDenied !== 1
    || g.S.wood !== wood + g.CONFIG.SUPPLY_WOOD)
    throw new Error('sentry heavy interception failed its reward or same-night hold');
}

// The ordinary moves first; a camp ambush later in the same supply loop
// must award the heavy interception immediately and hold the next night.
{
  const f = delayWave(), { g, normal, heavy } = f, s = g.S;
  for (let x = 1; x <= 4; x++) {
    Object.assign(g.room(x, 3), { collapsed: false, base: false, life: 120, mergedInto: null, area: 1 });
    if (x > 1) g.setEdge(x - 1, 3, x, 3, true);
  }
  Object.assign(heavy, { x: 1, y: 3, size: 2, loading: 0, muster: { x: 4, y: 3 } });
  Object.assign(g.room(3, 3), { camp: true, garrisonXbow: 1 });
  // The sentry fires on a stationary guard first; the ambush still defeats the cart.
  s.enemies.push({ id: 99100, x: 3, y: 3, size: 1, base: 1, guard: true, type: 'sword' });
  const wood = s.wood;
  starvationNight(g);
  if (s.enemies.includes(heavy) || s.supplyDenied !== 1 || s.supplyHeavyDenied !== 1
    || s.wood !== wood + g.CONFIG.SUPPLY_WOOD || normal.x === 0)
    throw new Error('moving heavy camp ambush failed immediate reward or ordinary movement');
  const before = cartSnapshot(g, normal);
  starvationNight(g);
  if (!s.enemies.includes(normal) || cartSnapshot(g, normal) !== before)
    throw new Error('post-movement camp interception did not hold the next world night');
  starvationNight(g);
  if (s.enemies.includes(normal) && normal.x === JSON.parse(before).x)
    throw new Error('camp-delayed ordinary did not resume movement');
}

// Upper nights advance the ground world; lower local nights do not, but return does.
{
  const f = delayWave(), { g, normal } = f;
  captureHeavy(f, 'gate');
  g.setRandom(null); g.genUpper(); g.S.layer = 'upper'; g.S.upper.enemies = [];
  const before = cartSnapshot(g, normal);
  g.upperEndDay();
  if (!g.S.enemies.includes(normal) || cartSnapshot(g, normal) !== before)
    throw new Error('upper night failed to consume the surface convoy delay');
  starvationNight(g);
  if (g.S.enemies.includes(normal) && normal.x === JSON.parse(before).x)
    throw new Error('upper night delay was applied twice');
}
{
  const f = delayWave(), { g, normal } = f;
  captureHeavy(f, 'gate');
  g.S.returnRoom = { x: g.S.spawn.x, y: g.S.spawn.y };
  g.setRandom(null); g.genLower(); g.S.layer = 'lower'; g.S.lower.outsideDays = 1; g.S.lower.rebels = [];
  const before = cartSnapshot(g, normal);
  g.endDay();
  if (cartSnapshot(g, normal) !== before || normal.heavyDelay !== 1)
    throw new Error('lower local night incorrectly consumed the ground convoy delay');
  g.exitAbyss(false);
  if (!g.S.enemies.includes(normal) || cartSnapshot(g, normal) !== before || normal.heavyDelay)
    throw new Error('actual lower return failed to consume one ground convoy delay');
}
qualifyBlockade(starvation);
for (let night = 0; night < 5; night++) starvationNight(starvation);
if (starvation.S.garrison !== 85 || !starvation.isSupplyStarving() || starvation.S.supplyStarveNights !== 5)
  throw new Error('five actual starvation nights did not accrue with nightly losses');
starvation.S.garrison = 61;
starvationNight(starvation);
if (starvation.S.garrison !== 60 || !starvation.isSupplyStarving() || starvation.S.over
  || starvation.S.supplyStarveNights !== 6)
  throw new Error('starvation floor boundary, night count or automatic ending regression');
for (const below of [60, 59, 0]) {
  const nights = starvation.S.supplyStarveNights;
  starvation.S.garrison = below;
  starvationNight(starvation);
  if (starvation.S.garrison !== below || !starvation.isSupplyStarving() || starvation.S.over
    || starvation.S.supplyStarveNights !== nights + 1 || (below === 0 && starvation.surrenderReady()))
    throw new Error(`starvation healed, stopped counting or ended at garrison ${below}`);
}
starvation.S.garrison = 100;
const earnedNights = starvation.S.supplyStarveNights;
addArrivingConvoy(starvation);
starvationNight(starvation);
if (starvation.S.garrison !== 105 || starvation.isSupplyStarving() || starvation.S.supplyArrived !== 1
  || starvation.S.supplyStarveNights !== earnedNights || starvation.surrenderReady())
  throw new Error('real arrival did not pause starvation before loss/count or lost earned nights');
starvationNight(starvation);
if (starvation.S.garrison !== 105 || starvation.isSupplyStarving()
  || starvation.S.supplyStarveNights !== earnedNights)
  throw new Error('interrupted starvation resumed or counted without a new interception');
for (const heavy of [false, true]) {
  const denied = starvation.S.supplyDenied, heavyDenied = starvation.S.supplyHeavyDenied;
  interceptConvoy(starvation, heavy);
  if (!starvation.isSupplyStarving() || starvation.S.supplyDenied !== denied + 1
    || starvation.S.supplyHeavyDenied !== heavyDenied + Number(heavy))
    throw new Error('qualified blockade did not resume on next ordinary/heavy interception');
  const nights = starvation.S.supplyStarveNights, before = starvation.S.garrison;
  starvationNight(starvation);
  if (starvation.S.supplyStarveNights !== nights + 1 || starvation.S.garrison !== before - 5)
    throw new Error('native ordinary/heavy interception did not resume cumulative nightly progress');
  addArrivingConvoy(starvation);
  const afterRecovery = starvation.S.garrison;
  starvationNight(starvation);
  if (starvation.isSupplyStarving() || starvation.S.garrison !== afterRecovery + 5
    || starvation.S.supplyStarveNights !== nights + 1)
    throw new Error('same-night arrival did not override renewed blockade');
}
addArrivingConvoy(starvation);
const arrivalFirstGarrison = starvation.S.garrison;
starvation.enemyPhase({ playerPresent: false });
interceptConvoy(starvation, false);
starvationNight(starvation);
if (starvation.isSupplyStarving() || starvation.S.garrison !== arrivalFirstGarrison + 5
  || starvation.S.supplyStarveNights !== earnedNights + 2)
  throw new Error('arrival earlier in the same night lost priority over later interception');
const missingHeavy = starvationFixture();
for (let n = 0; n < 2; n++) interceptConvoy(missingHeavy, false);
starvationNight(missingHeavy);
if (missingHeavy.isSupplyStarving() || missingHeavy.S.garrison !== 110 || missingHeavy.S.supplyStarveNights !== 0)
  throw new Error('two ordinary convoys incorrectly qualified for starvation');
const borderBlockade = starvationFixture();
qualifyBlockade(borderBlockade);
borderBlockade.S.day = 7;
borderBlockade.CONFIG.SUPPLY_DAYS = [7];
starvationNight(borderBlockade);
if (!borderBlockade.S.enemies.some(e => e.role === 'supply') || borderBlockade.S.supplyArrived
  || !borderBlockade.isSupplyStarving() || borderBlockade.S.garrison !== 105
  || borderBlockade.S.supplyStarveNights !== 1 || borderBlockade.S.supplyNextWave !== 1)
  throw new Error('border convoy spawn incorrectly paused starvation or failed to advance wave cursor');

const starvationSave = starvationFixture();
qualifyBlockade(starvationSave);
for (let n = 0; n < 3; n++) starvationNight(starvationSave);
const stableStarvationState = starvationSave.S;
for (const active of [true, false]) {
  if (!active) {
    addArrivingConvoy(starvationSave);
    starvationNight(starvationSave);
  }
  const saved = starvationSave.svDecode(starvationSave.svEncode(starvationSave.S));
  starvationSave.S.supplyStarveActive = !active;
  starvationSave.S.supplyStarveNights = 99;
  if (!starvationSave.loadState(saved) || starvationSave.S !== stableStarvationState
    || starvationSave.isSupplyStarving() !== active || starvationSave.S.supplyStarveNights !== 3
    || starvationSave.S.supplyNextWave !== saved.supplyNextWave
    || 'supplyStarveDays' in starvationSave.S || 'supplyStarveTriggered' in starvationSave.S)
    throw new Error('new starvation save roundtrip regression');
}
for (const [days, triggered, arrivedToday, denied, heavy, expected, explicitActive] of [
  [2, true, false, 2, 1, true],
  [1, false, false, 2, 1, true],
  [0, true, false, 2, 1, false],
  [0, true, true, 3, 1, false],
  [2, true, true, 2, 1, false],
  [2, true, false, 1, 1, false],
  [2, true, false, 2, 0, false],
  [2, true, false, 2, 1, false, false],
  [0, true, false, 2, 1, true, true],
]) {
  const saved = starvationSave.svDecode(starvationSave.svEncode(starvationSave.S));
  delete saved.supplyStarveActive;
  delete saved.supplyStarveNights;
  Object.assign(saved, { supplyStarveDays: days, supplyStarveTriggered: triggered,
    supplyDenied: denied, supplyHeavyDenied: heavy,
    supplyArrivedDay: arrivedToday ? saved.day : -1 });
  if (typeof explicitActive === 'boolean') saved.supplyStarveActive = explicitActive;
  if (!starvationSave.loadState(saved) || starvationSave.S !== stableStarvationState
    || starvationSave.isSupplyStarving() !== expected || starvationSave.S.supplyDenied !== denied
    || starvationSave.S.supplyHeavyDenied !== heavy || starvationSave.S.supplyStarveNights !== 0
    || starvationSave.surrenderReady()
    || 'supplyStarveDays' in starvationSave.S || 'supplyStarveTriggered' in starvationSave.S)
    throw new Error('legacy starvation migration invented nights or lost activity/qualification');
  if (!expected && denied >= 2 && heavy >= 1) {
    interceptConvoy(starvationSave, false);
    if (!starvationSave.isSupplyStarving() || starvationSave.S.supplyDenied !== denied + 1)
      throw new Error('interrupted legacy blockade lost qualification');
  }
}
const rollbackBefore = starvationSave.svEncode(starvationSave.S);
const invalidStarvationSave = starvationSave.svDecode(rollbackBefore);
Object.assign(invalidStarvationSave, { rooms: [null], supplyStarveNights: 99,
  supplyNextWave: 3, supplyStarveActive: false });
if (starvationSave.loadState(invalidStarvationSave) || starvationSave.S !== stableStarvationState
  || starvationSave.svEncode(starvationSave.S) !== rollbackBefore)
  throw new Error('failed-load rollback lost state identity or blockade fields');
console.log('断粮：两车含重载资格、五个实际世界夜、到货暂停保留、截车恢复、下限不增兵；新旧存档与回滚');

function surrenderFixture() {
  const g = starvationFixture(), s = g.S;
  qualifyBlockade(g);
  Object.assign(s.player, { sword: 20, shield: 10, dragoon: 0, bomber: 0, xbow: 0 });
  s.garrison = 90;
  for (let n = 0; n < 3; n++) {
    g.endDay();
    if (s.over || (n === 1 && g.surrenderReady()))
      throw new Error('blockade caused automatic victory or became ready before three nights');
  }
  const b = s.basePos;
  const adjacent = [[b.x - 1, b.y], [b.x + 1, b.y], [b.x, b.y - 1], [b.x, b.y + 1]]
    .find(([x, y]) => x >= 0 && y >= 0 && x < g.CONFIG.W && y < g.CONFIG.H
      && !g.room(x, y).collapsed);
  Object.assign(s.player, { x: adjacent[0], y: adjacent[1] });
  s.selected = g.room(adjacent[0], adjacent[1]);
  s.ap = 1;
  s.story.counts.mid = 99; s.story.counts.final = 1;
  return g;
}
for (const boundary of ['two-nights', 'paused', 'zero-ap', 'zero-garrison', 'high-garrison', 'invalid-location']) {
  const g = surrenderFixture(), s = g.S;
  if (boundary === 'two-nights') s.supplyStarveNights = 2;
  if (boundary === 'paused') s.supplyStarveActive = false;
  if (boundary === 'zero-ap') s.ap = 0;
  if (boundary === 'zero-garrison') s.garrison = 0;
  if (boundary === 'high-garrison') s.garrison = 91;
  if (boundary === 'invalid-location') Object.assign(s.player, { x: s.basePos.x, y: s.basePos.y });
  g.buildActionPanel(); g.render();
  const button = g.doc.querySelector('button[data-act="siege-surrender"]');
  if (g.UI.mid.can('siege-surrender') || (button && !button.disabled))
    throw new Error(`surrender unavailable UI boundary regression: ${boundary}`);
  const before = JSON.stringify({ player: s.player, ap: s.ap, garrison: s.garrison,
    nights: s.supplyStarveNights, active: s.supplyStarveActive, day: s.day });
  g.doAction('siege-surrender');
  if (s.over || JSON.stringify({ player: s.player, ap: s.ap, garrison: s.garrison,
    nights: s.supplyStarveNights, active: s.supplyStarveActive, day: s.day }) !== before)
    throw new Error(`invalid surrender spent resources or ended game: ${boundary}`);
}
for (const garrison of [1, 90, 100]) {
  const g = surrenderFixture(), s = g.S;
  s.garrison = garrison;
  if (garrison === 100) {
    s.story.flags.amnesty = true;
    if (g.surrenderGarrisonLimit() !== 100) throw new Error('story surrender fixture did not grant mercy');
  }
  g.buildActionPanel(); g.render();
  const button = g.doc.querySelector('button[data-act="siege-surrender"]');
  if (s.day >= 18 || s.supplyStarveNights !== 3 || !g.surrenderReady()
    || !g.UI.mid.can('siege-surrender') || !button || button.disabled)
    throw new Error('three-night native surrender was not ready before day 18 with exactly 1 AP');
  button.click();
  if (!s.over || s.ap !== 0 || s.garrison !== garrison)
    throw new Error('native surrender failed to end with exactly 1 AP and no garrison damage');
}
console.log('劝降：无固定日期，三夜且当前断粮、驻军1至上限、合法城外与恰好1AP；无效尝试不花费');

// 出发日期是名义日期：未清前批不能吞掉后批，也不能提前、重叠或重复出车。
const deferredSupply = game();
deferredSupply.resetGameState(0);
Object.assign(deferredSupply.S, { commander: 'xuan', layer: 'mid', day: 6, enemies: [] });
const supplyCarts = g => g.S.enemies.filter(e => e.role === 'supply');
function holdSupplyBatch(g) {
  for (const e of supplyCarts(g)) e.loading = 100;
}
function arriveSupplyBatch(g) {
  for (const e of supplyCarts(g)) Object.assign(e, { x: e.muster.x, y: e.muster.y, loading: 0 });
  starvationNight(g);
}
function assertSupplyBatch(g, index) {
  const carts = supplyCarts(g), specs = g.CONFIG.SUPPLY_WAVES[index];
  if (g.S.supplyNextWave !== index + 1 || carts.length !== specs.length
    || carts.some((e, i) => e.base !== specs[i].guard || e.size !== specs[i].guard
      || e.cargo !== specs[i].cargo || !!e.heavy !== (i === specs.length - 1)))
    throw new Error(`deferred wave lost original sizes, guards, cargo or cursor: ${index}`);
}
starvationNight(deferredSupply);
if (deferredSupply.S.supplyNextWave !== 0 || supplyCarts(deferredSupply).length)
  throw new Error('first supply wave departed before its nominal date');
starvationNight(deferredSupply);
assertSupplyBatch(deferredSupply, 0);
holdSupplyBatch(deferredSupply);
const firstBatchIds = supplyCarts(deferredSupply).map(e => e.id).join(',');
while (deferredSupply.S.day < 16) starvationNight(deferredSupply);
if (deferredSupply.S.supplyNextWave !== 1
  || supplyCarts(deferredSupply).map(e => e.id).join(',') !== firstBatchIds)
  throw new Error('uncleared first wave overlapped, duplicated or dropped due second wave');
const deferredSave = deferredSupply.svDecode(deferredSupply.svEncode(deferredSupply.S));
const deferredIdentity = deferredSupply.S;
deferredSupply.S.supplyNextWave = 4;
if (!deferredSupply.loadState(deferredSave) || deferredSupply.S !== deferredIdentity
  || deferredSupply.S.supplyNextWave !== 1
  || supplyCarts(deferredSupply).map(e => e.id).join(',') !== firstBatchIds)
  throw new Error('save/reload lost deferred-wave cursor or active batch');
arriveSupplyBatch(deferredSupply);
assertSupplyBatch(deferredSupply, 1);
holdSupplyBatch(deferredSupply);
const secondBatchIds = supplyCarts(deferredSupply).map(e => e.id).join(',');
deferredSupply.S.day = 29; // 第三、四批均已到期；前批未清仍不能出发。
starvationNight(deferredSupply);
if (deferredSupply.S.supplyNextWave !== 2
  || supplyCarts(deferredSupply).map(e => e.id).join(',') !== secondBatchIds)
  throw new Error('multiple overdue waves overlapped the uncleared batch');
for (const wave of [2, 3]) {
  arriveSupplyBatch(deferredSupply);
  assertSupplyBatch(deferredSupply, wave);
}
arriveSupplyBatch(deferredSupply);
for (let n = 0; n < 3; n++) starvationNight(deferredSupply);
if (deferredSupply.S.supplyNextWave !== 4 || supplyCarts(deferredSupply).length
  || deferredSupply.S.supplyArrived !== 8)
  throw new Error('finite four supply batches duplicated or failed to clear');

const scheduledSupply = game();
scheduledSupply.resetGameState(0);
Object.assign(scheduledSupply.S, { commander: 'xuan', enemies: [], day: 7 });
starvationNight(scheduledSupply);
assertSupplyBatch(scheduledSupply, 0);
arriveSupplyBatch(scheduledSupply);
if (scheduledSupply.S.supplyNextWave !== 1 || supplyCarts(scheduledSupply).length)
  throw new Error('second batch departed early on first-batch clearance');
while (scheduledSupply.S.day < 14) starvationNight(scheduledSupply);
if (scheduledSupply.S.supplyNextWave !== 1 || supplyCarts(scheduledSupply).length)
  throw new Error('second batch departed before day 14');
starvationNight(scheduledSupply);
assertSupplyBatch(scheduledSupply, 1);

for (const day of [7, 18, 29]) {
  const legacySupply = game();
  legacySupply.resetGameState(0);
  const saved = legacySupply.svDecode(legacySupply.svEncode(legacySupply.S));
  Object.assign(saved, { day, commander: 'xuan', enemies: [], supplyDenied: 3,
    supplyHeavyDenied: 1, supplyStarveActive: true, supplyStarveDays: 9 });
  delete saved.supplyNextWave;
  delete saved.supplyStarveNights;
  const expectedCursor = legacySupply.CONFIG.SUPPLY_DAYS.filter(d => d < day).length;
  if (!legacySupply.loadState(saved) || legacySupply.S.supplyNextWave !== expectedCursor
    || legacySupply.S.supplyStarveNights !== 0 || legacySupply.surrenderReady())
    throw new Error('old save invented starvation nights or replayed missed supply schedule');
  starvationNight(legacySupply);
  const dueToday = legacySupply.CONFIG.SUPPLY_DAYS[expectedCursor] === day;
  if (legacySupply.S.supplyNextWave !== expectedCursor + Number(dueToday)
    || supplyCarts(legacySupply).length !== (dueToday ? 2 : 0))
    throw new Error('old save retroactively flooded missed waves or skipped current nominal date');
}
console.log('补给波：原定日期不提前，阻塞批次延后保留，清空只发一批，四批有限；读档保留游标且旧档不追发');

// 6.03) 同一合法合并房间的终局：一次行动免费走到实格，再执行原有撤退/劝降。
const terminalRoom = game();
function terminalFixture(act) {
  const g = terminalRoom;
  g.resetGameState(0);
  const s = g.S;
  s.commander = 'xuan'; s.layer = 'mid'; s.day = 25; s.ap = act === 'retreat' ? 0 : 1;
  s.enemies = []; s.garrison = 90; s.supplyDenied = 2; s.supplyHeavyDenied = 1;
  s.supplyStarveActive = true; s.supplyStarveNights = 3;
  s.basePos = { x: 4, y: 1 }; s.retreat = { x: 3, y: 1 };
  s.story.counts.mid = 99; s.story.counts.final = 1;
  for (const cell of s.rooms) {
    cell.base = false; cell.mergedInto = null; cell.area = 1;
  }
  for (let x = 1; x <= 3; x++) {
    const cell = g.room(x, 1);
    Object.assign(cell, { collapsed: false, scorched: false, life: 120, partition: null,
      omen: false, camp: false, xbCamp: false, visited: false,
      mergedInto: x === 1 ? null : { x: 1, y: 1 }, area: x === 1 ? 3 : 1 });
    if (x > 1) g.setEdge(x - 1, 1, x, 1, true);
  }
  g.room(4, 1).base = true;
  g.setEdge(3, 1, 4, 1, false); // 劝降无需破金墙；普通攻城不能扩展到大房间远端。
  Object.assign(s.player, { x: 1, y: 1, sword: 6, shield: 4, dragoon: 0, bomber: 0, xbow: 0 });
  s.selected = g.room(1, 1); s.freeMoves = 2;
  return g;
}
function terminalResources(g) {
  const s = g.S;
  return JSON.stringify({ player: s.player, ap: s.ap, day: s.day, wood: s.wood, bombs: s.bombs,
    freeMoves: s.freeMoves, buildPts: s.buildPts, garrison: s.garrison,
    supplyDenied: s.supplyDenied, supplyHeavyDenied: s.supplyHeavyDenied,
    supplyStarveActive: s.supplyStarveActive, supplyStarveNights: s.supplyStarveNights,
    supplyNextWave: s.supplyNextWave,
    pendingCell: s.pendingCell, pendingEdge: s.pendingEdge, selected: [s.selected.x, s.selected.y],
    visited: [1, 2, 3].map(x => g.room(x, 1).visited) });
}
for (const act of ['retreat', 'siege-surrender']) {
  const g = terminalFixture(act);
  if (act === 'siege-surrender') g.S.day = 12;
  g.buildActionPanel(); g.render();
  const button = g.doc.querySelector(`button[data-act="${act}"]`);
  if (!g.UI.mid.can(act) || !g.actionContextVisible(act) || !button || button.disabled)
    throw new Error(`same-room terminal UI readiness regression: ${act}`);
  if (g.UI.mid.can('siege-arrow') || g.UI.mid.can('siege-arsenal')
    || g.actionContextVisible('siege-arrow')) throw new Error('same-room terminal broadened ordinary siege');
  button.click();
  if (!g.S.over || g.S.player.x !== 3 || g.S.player.y !== 1 || g.S.ap !== 0
    || g.S.freeMoves !== 2 || !g.room(2, 1).visited || !g.room(3, 1).visited)
    throw new Error(`same-room terminal official positioning/cost regression: ${act}`);
}
for (const act of ['retreat', 'siege-surrender']) {
  for (const boundary of ['unmerged', 'wall', 'collapsed', 'split']) {
    const g = terminalFixture(act);
    if (boundary === 'unmerged') { g.room(3, 1).mergedInto = null; g.room(1, 1).area = 2; }
    if (boundary === 'wall') g.setEdge(2, 1, 3, 1, false);
    if (boundary === 'collapsed') g.room(2, 1).collapsed = true;
    if (boundary === 'split') {
      g.room(2, 1).mergedInto = null; g.room(2, 1).area = 2;
      g.room(3, 1).mergedInto = { x: 2, y: 1 }; g.room(1, 1).area = 1;
      g.setEdge(1, 1, 2, 1, false);
    }
    const before = terminalResources(g);
    if (g.UI.mid.can(act) || g.actionContextVisible(act))
      throw new Error(`terminal invalid-boundary availability regression: ${act}/${boundary}`);
    g.doAction(act);
    if (g.S.over || terminalResources(g) !== before)
      throw new Error(`terminal invalid-boundary mutation regression: ${act}/${boundary}`);
  }
}
for (const [field, value] of [
  ['supplyStarveNights', 2], ['supplyStarveActive', false], ['supplyDenied', 1],
  ['supplyHeavyDenied', 0], ['garrison', 91], ['garrison', 0], ['ap', 0],
]) {
  const g = terminalFixture('siege-surrender'); g.S[field] = value;
  g.S.pendingCell = 'bomb';
  const before = terminalResources(g);
  g.buildActionPanel(); g.render();
  const button = g.doc.querySelector('button[data-act="siege-surrender"]');
  if (g.UI.mid.can('siege-surrender') || !button || !button.disabled)
    throw new Error(`terminal missing-prerequisite button regression: ${field}=${value}`);
  g.doAction('siege-surrender');
  if (g.S.over || terminalResources(g) !== before)
    throw new Error(`terminal missing-prerequisite mutation regression: ${field}=${value}`);
}
for (const act of ['retreat', 'siege-surrender']) {
  for (const layer of ['upper', 'lower']) {
    const g = terminalFixture(act);
    if (layer === 'upper') g.genUpper(); else g.genLower();
    g.S.layer = layer;
    const before = terminalResources(g);
    if (g.UI.mid.can(act) || g.actionContextVisible(act)) throw new Error(`off-layer terminal availability: ${act}/${layer}`);
    g.doAction(act);
    if (g.S.over || terminalResources(g) !== before) throw new Error(`off-layer terminal mutation: ${act}/${layer}`);
  }
}
const unopenedTerminal = terminalFixture('retreat');
unopenedTerminal.S.day = 21;
const unopenedBefore = terminalResources(unopenedTerminal);
unopenedTerminal.doAction('retreat');
if (unopenedTerminal.S.over || terminalResources(unopenedTerminal) !== unopenedBefore)
  throw new Error('terminal retreat before opening mutated state');

// 廊桥只挡敌军，己方按原规则通行；鼠标、键盘和直接行动使用同一免费走位。
const bridgedTerminal = terminalFixture('retreat');
bridgedTerminal.room(2, 1).partition = 'v';
bridgedTerminal.doAction('retreat');
if (!bridgedTerminal.S.over || bridgedTerminal.S.player.x !== 3 || bridgedTerminal.S.ap !== 0)
  throw new Error('friendly partition bridge blocked terminal');
const clickedTerminal = terminalFixture('retreat');
clickedTerminal.S.commander = 'bai'; clickedTerminal.S.skills.a = 3;
clickedTerminal.S.explored.add(3 + clickedTerminal.CONFIG.W);
clickedTerminal.onCellClick(3, 1);
if (clickedTerminal.S.player.x !== 3 || clickedTerminal.S.ap !== 0 || clickedTerminal.S.freeMoves !== 2)
  throw new Error('same-room click positioning regression');
const keyedTerminal = terminalFixture('retreat');
keyedTerminal.keyMove('e', false);
if (keyedTerminal.S.player.x !== 2 || keyedTerminal.S.ap !== 0)
  throw new Error('same-room keyboard positioning regression');

// 自动走位沿途仍揭晓异象、结算房间战斗；战斗和新故事出现后本次不强行结束。
for (const act of ['retreat', 'siege-surrender']) {
  const g = terminalFixture(act), woodBefore = g.S.wood;
  Object.assign(g.room(2, 1), { omen: true, omenGood: true, omenKind: 'salvage' });
  g.doAction(act);
  if (!g.S.over || g.room(2, 1).omen || g.S.wood !== woodBefore + 12)
    throw new Error(`terminal skipped movement omen: ${act}`);
  terminalFixture(act);
  g.S.enemies = [{ id: 9931, x: 2, y: 1, size: 1, base: 1, guard: false, type: 'sword' }];
  const apBefore = g.S.ap;
  g.doAction(act);
  if (g.S.over || g.S.enemies.length || g.S.player.x !== 2 || g.S.ap !== apBefore)
    throw new Error(`terminal bypassed battle or forced victory: ${act}`);
  g.doAction(act);
  if (!g.S.over || g.S.player.x !== 3 || g.S.ap !== 0) throw new Error(`terminal cannot resume after battle: ${act}`);
  for (const backtrack of [false, true]) {
    terminalFixture(act);
    Object.assign(g.S.player, { sword: 1, shield: 0 });
    if (backtrack) g.S.treasures.push({ key: 'backtrack' });
    Object.assign(g.room(2, 1), { omen: true, omenGood: false });
    g.doAction(act);
    if (Object.keys(g.S.runStats.outcomes).some(key => key.startsWith('胜利·'))
      || (!backtrack && !g.S.over) || (backtrack && (g.S.over || g.S.layer !== 'lower')))
      throw new Error(`terminal forced victory after ambush defeat/layer change: ${act}/${backtrack}`);
  }
}
const storyTerminal = terminalFixture('retreat');
storyTerminal.doc.querySelector('#overlay').classList.add('hidden');
storyTerminal.doc.querySelector('#shop-modal').classList.add('hidden');
storyTerminal.S.story.counts = { mid: 1, upper: 1, lower: 1, final: 0 };
storyTerminal.S.story.pending = null; storyTerminal.S.story.ticks = 5; storyTerminal.S.story.lastTick = 0;
storyTerminal.doAction('retreat');
if (storyTerminal.S.over || storyTerminal.S.player.x !== 2 || !storyTerminal.S.story.pending)
  throw new Error('terminal forced victory over new movement story');
console.log('合并房终局：0AP撤退、1AP劝降自动合法站位；闭墙/分房/塌房/跨层/未齐条件不移动，桥可通行，沿途异象/战斗/故事不跳过');

// 6.1) 协令推岛：花建设点而非 AP；警戒为递减曲线；追兵停渡一夜且同岛次日不能再锁。
const push = game();
push.genUpper(); push.S.layer = 'upper'; push.S.ap = 3; push.S.buildPts = 1; push.S.day = 1;
const PU = push.S.upper;
const pv = { 'pi-n': [0, -1], 'pi-ne': [Math.SQRT1_2, -Math.SQRT1_2], 'pi-e': [1, 0],
  'pi-se': [Math.SQRT1_2, Math.SQRT1_2], 'pi-s': [0, 1], 'pi-sw': [-Math.SQRT1_2, Math.SQRT1_2],
  'pi-w': [-1, 0], 'pi-nw': [-Math.SQRT1_2, -Math.SQRT1_2] };
let pushTarget = null, pushDir = null;
for (const isl of PU.islands) {
  if (isl.id === PU.playerIsl || isl.type === 'watchtower' || push.skyDist(PU.islands[PU.playerIsl], isl) > 6) continue;
  const found = Object.entries(pv).find(([, v]) => push.slideIslandPosition(isl, v[0], v[1], 3));
  if (found) { pushTarget = isl; pushDir = found[0]; break; }
}
if (!pushTarget) throw new Error('no valid island for push regression');
PU.enemies = [{ id: 991, isl: pushTarget.id, size: 12, base: 12, type: 'sword' }];
PU.pushSel = pushTarget.id;
push.UI.upper.action(pushDir);
if (push.S.ap !== 3 || push.S.buildPts !== 0 || PU.alert !== 1
  || pushTarget.unstableDay !== 1 || pushTarget.bracedUntil !== 2)
  throw new Error('build-point push cost/status regression');
const enemyIslBeforeNight = PU.enemies[0].isl;
push.upperEndDay();
if (PU.enemies[0].isl !== enemyIslBeforeNight) throw new Error('pushed enemy did not skip night ferry');
const alertBeforeBrace = PU.alert;
push.S.buildPts = 1; PU.pushSel = pushTarget.id; push.UI.upper.action(pushDir);
if (push.S.buildPts !== 1 || PU.alert !== alertBeforeBrace) throw new Error('pushed island brace regression');
if (push.skyAlertPower() >= 1.2 || push.skyEnemyRange() >= 3.5)
  throw new Error('early sky alert curve too steep');
PU.pushMode = true; PU.pushSel = pushTarget.id; PU.pushDir = pushDir;
PU.slayDeparture = PU.playerIsl; PU.keyTarget = pushTarget.id;
push.doAction('train-atk');
if (PU.pushMode || PU.pushSel !== null || PU.pushDir !== null
  || PU.slayDeparture !== null || PU.keyTarget !== null)
  throw new Error('upper action-switch selection cancel regression');
console.log(`协令推岛: AP不变/建设点-1；追兵停渡一夜；警戒2=战力×${push.skyAlertPower().toFixed(2)}/引渡${push.skyEnemyRange().toFixed(2)}`);

// 7) 下层精简：状态不再生成探索值，空间构筑仅按 1/2/3 AP 三档收费。
const l = game();
l.S.tunnelsUsed = 1; l.genLower(); l.S.layer = 'lower';
const aps = [35, 50, 75].map(rage => { l.S.lower.rage = rage; return l.spaceTier(l.S.lower).ap; });
if ('explorePts' in l.S.lower || aps.join(',') !== '1,2,3') throw new Error('lower AP-only regression');
l.S.lower.rage = 49;
if (l.spaceTier(l.S.lower).key !== 'build') throw new Error('lower build threshold regression');
l.S.lower.rage = 50;
if (l.spaceTier(l.S.lower).key !== 'move') throw new Error('lower move threshold regression');
if (l.UI.lower.buttons.some(([key]) => key === 'purify')) throw new Error('obsolete rage-purify action regression');
const echo = l.S.lower.platforms[l.S.lower.plat];
echo.tribe = 0; echo.treasure = false; echo.echo = true;
l.S.lower.army = 60; l.S.lower.rage = 50; l.S.ap = 2;
l.doAction('trial');
if (l.S.lower.rage !== 50 || l.S.lower.capBonus !== 10 || echo.echo)
  throw new Error('echo reward regression');
const lowerCarried = l.doc.getElementById('st-wood');
if (!lowerCarried.classList.contains('stowed') || !lowerCarried.textContent.includes('带出后可用')
  || !lowerCarried.title.includes('深渊不直接消耗'))
  throw new Error('lower carried-resource presentation regression');
l.S.layer = 'mid'; l.render();
if (lowerCarried.classList.contains('stowed') || lowerCarried.textContent.includes('带出后可用'))
  throw new Error('carried-resource presentation leaked outside lower layer');
l.S.layer = 'lower'; l.render();
l.S.lower.rage = 35; l.S.ap = 3;
l.doAction('space');
if (l.S.pendingCell !== 'space-build' || !l.S.spaceSel)
  throw new Error('lower space selection start regression');
l.doAction('rest');
if (l.S.pendingCell !== null || l.S.spaceSel !== null)
  throw new Error('lower action-switch selection cancel regression');
console.log(`下层构筑: 无探索值；三档 AP=${aps.join('/')}`);
console.log('怨气精简: 献宝净化已移除；回声只增加魂上限与怨魂');
console.log('下层携行资源: 木材/军需/失落币降权显示，明确返回后可用');

// 7.2) 低英魂池不再直接送首战胜利：10 魂起步，最近部落可由两次唤魂或注怨+唤魂破局。
const bootstrapFast = game();
bootstrapFast.S.deadTotal = 0; bootstrapFast.S.tunnelsUsed = 1;
bootstrapFast.genLower(); bootstrapFast.S.layer = 'lower';
const fastL = bootstrapFast.S.lower;
const fastD = bootstrapFast.lowerBfs(0);
const fastStarter = fastL.platforms.filter(p => p.tribe > 0).sort((x, y) =>
  (fastD[x.id] ?? 999) - (fastD[y.id] ?? 999) || x.id - y.id)[0];
if (fastL.army !== bootstrapFast.CONFIG.ABYSS_GUIDE_MIN || fastL.army !== 10 || fastStarter.tribe > 18)
  throw new Error(`lower bootstrap floor regression: army=${fastL.army}; tribe=${fastStarter.tribe}`);
bootstrapFast.UI.lower.action('summon'); bootstrapFast.UI.lower.action('summon');
if (fastL.army !== 22 || !bootstrapFast.previewSoulBattle(fastStarter.tribe, false, fastStarter.tribeKind).won)
  throw new Error('lower two-summon bootstrap regression');

const bootstrapSafe = game();
bootstrapSafe.S.deadTotal = 0; bootstrapSafe.S.tunnelsUsed = 1;
bootstrapSafe.genLower(); bootstrapSafe.S.layer = 'lower';
const safeL = bootstrapSafe.S.lower;
const safeD = bootstrapSafe.lowerBfs(0);
const safeStarter = safeL.platforms.filter(p => p.tribe > 0).sort((x, y) =>
  (safeD[x.id] ?? 999) - (safeD[y.id] ?? 999) || x.id - y.id)[0];
safeL.plat = safeStarter.id;
bootstrapSafe.UI.lower.action('inject'); bootstrapSafe.UI.lower.action('summon');
if (safeL.army !== 16 || !safeStarter.injected
  || !bootstrapSafe.previewSoulBattle(safeStarter.tribe, true, safeStarter.tribeKind).won)
  throw new Error('lower inject-and-summon bootstrap regression');
console.log('下层起步: 10魂保底；最近部落支持双唤魂强攻或注怨+唤魂稳攻');

// 7.3) 下层战败自动消耗最低品质宝藏，不能用同一件宝藏反复护命。
const rescue = game();
rescue.S.deadTotal = 0; rescue.S.tunnelsUsed = 1; rescue.genLower(); rescue.S.layer = 'lower';
const rescueL = rescue.S.lower;
const rescuePlat = rescueL.platforms.find(p => p.tribe > 0);
rescueL.plat = rescuePlat.id; rescueL.army = 1; rescueL.initial = 10; rescue.S.ap = 3;
rescuePlat.tribe = 35; rescuePlat.tribeKind = 0; rescuePlat.reward = 8;
rescue.S.treasures = [
  { key: 'rare-test', name: '紫色测试宝藏', quality: 'purple' },
  { key: 'common-test', name: '白色测试宝藏', quality: 'white' },
];
rescue.UI.lower.action('conquer');
if (rescue.S.over || rescueL.army !== rescueL.initial || rescue.S.treasures.length !== 1
  || rescue.S.treasures[0].quality !== 'purple')
  throw new Error('lower rescue treasure consumption regression');
console.log('宝藏护命: 战败消耗最低品质宝藏，并将怨魂恢复到本趟初始规模');

// 7.001) 怨气显示按日结后的实际风险预报，并同时给出带出比例与预计倒戈人数。
l.S.lower.rage = 58; l.S.lower.army = 50; l.S.lower.conquered = 20; l.S.lower.rebels = [];
const rageForecast = l.lowerRageForecast(l.S.lower);
if (rageForecast.nightRage !== 60 || rageForecast.risk.chance !== 0.05
  || rageForecast.risk.defect !== 3 || rageForecast.rate !== 42 || rageForecast.takeout !== 8
  || !l.UI.lower.info().includes('叛变 5%'))
  throw new Error('lower rage decision forecast regression');
console.log(`怨气预报: 58%→今夜60%；带出${rageForecast.rate}%；叛变5%/约${rageForecast.risk.defect}魂`);

// 7.01) 高怨气聚廊：每趟最多两次，选定终点即形成永久通路并免费踏廊疾行。
const fold = game();
fold.S.tunnelsUsed = 1; fold.genLower(); fold.S.layer = 'lower';
const FL = fold.S.lower;
FL.rage = 75; fold.S.ap = 6;
for (const p2 of FL.platforms) { p2.tribe = 0; p2.treasure = false; p2.echo = false; p2.wisp = 0; p2.seen = true; }
const fp = FL.platforms.slice().filter(p2 => p2.id !== FL.plat)
  .sort((a2, b2) => Math.hypot(b2.x - FL.platforms[FL.plat].x, b2.y - FL.platforms[FL.plat].y)
    - Math.hypot(a2.x - FL.platforms[FL.plat].x, a2.y - FL.platforms[FL.plat].y))[0];
fold.spaceFoldDo(fp.id);
// 已探索的平台不触发探索里程碑，独立验证聚廊的 3 AP 费用。
if (FL.foldUsed !== 1 || fold.S.ap !== 3 || FL.plat !== fp.id || fold.S.pendingCell || FL.autoMoving)
  throw new Error('rift-fold formation regression');
if (!FL.edges.some(e => e.fold))
  throw new Error('rift-platform chain regression');
const returnEdge = FL.edges.find(e => e.fold && (e.a === FL.plat || e.b === FL.plat));
const returnNode = returnEdge.a === FL.plat ? returnEdge.b : returnEdge.a;
const apBeforeFoldReturn = fold.S.ap;
fold.lowerMove(returnNode);
if (fold.S.ap !== apBeforeFoldReturn)
  throw new Error('rift-fold permanent-free-route regression');
console.log(`裂渊聚廊: 本趟 ${FL.foldUsed}/2；怨壤=${FL.platforms.filter(p2 => p2.rift).length}；选定终点后免费疾行，灵脉路永久免 AP`);

// 7.015) 聚廊穿过已有平台时拆边为链：平台成为真实路线节点，分段仍保留永久免费属性。
const foldSplit = game();
foldSplit.S.tunnelsUsed = 1; foldSplit.genLower(); foldSplit.S.layer = 'lower';
const FS = foldSplit.S.lower;
FS.platforms = [
  { id: 0, x: 0, y: 0, seen: true }, { id: 1, x: 6, y: 0, seen: true }, { id: 2, x: 3, y: 0, seen: true },
];
FS.edges = [{ a: 0, b: 1, broken: false, built: true, fold: true }]; FS.plat = 0;
const foldPassed = foldSplit.foldLinkPassThrough(0, 1);
if (foldPassed.join(',') !== '2' || FS.edges.length !== 2 || FS.edges.some(e => !e.fold)
  || FS.edges.some(e => e.a === 0 && e.b === 1)) throw new Error('rift-fold pass-through regression');
console.log('裂渊聚廊穿台：直连拆为平台链，所有分段永久免费');

// 7.02) 唯一通路自动行军：保留普通移动消耗，不在有分岔时替玩家作决定。
const auto = game();
auto.S.tunnelsUsed = 1; auto.genLower(); auto.S.layer = 'lower';
const AL = auto.S.lower;
AL.platforms = [
  { id: 0, x: 1, y: 1, seen: true, tribe: 0, treasure: false, echo: false },
  { id: 1, x: 2, y: 1, seen: true, tribe: 0, treasure: false, echo: false },
  { id: 2, x: 3, y: 1, seen: true, tribe: 0, treasure: false, echo: false },
];
AL.edges = [{ a: 0, b: 1, broken: false }, { a: 1, b: 2, broken: false }]; AL.plat = 0; AL.rebels = [];
auto.S.ap = 3;
const autoPath = auto.lowerUniqueRoute(0, 2);
if (!autoPath || autoPath.join(',') !== '1,2') throw new Error('unique-route discovery regression');
auto.lowerAutoMove(autoPath.slice(), false);
if (AL.plat !== 2 || auto.S.ap !== 1 || AL.autoMoving) throw new Error('unique-route auto-move cost regression');
AL.platforms.push({ id: 3, x: 2, y: 2, seen: true, tribe: 0, treasure: false, echo: false });
AL.edges.push({ a: 0, b: 3, broken: false }, { a: 3, b: 2, broken: false });
if (auto.lowerUniqueRoute(0, 2) !== null) throw new Error('branched-route should not auto-move');
console.log('自动行军：唯一路线逐段结算；出现分岔时保持手动选择');

// 7.025) 叛军战略：3~4 跳萌芽、公开路线、断路停顿、隔离衰减、平台污染与两跳封锁。
const rebel = game();
rebel.S.tunnelsUsed = 1; rebel.genLower(); rebel.S.layer = 'lower';
const RL = rebel.S.lower;
RL.platforms = Array.from({ length: 5 }, (_, id) => ({
  id, x: id + 1, y: 1, seen: true, tribe: 0, treasure: false, echo: false, wisp: 0,
  rested: false, pollutedUntil: 0, pollutionTriggeredDay: 0,
}));
RL.edges = [0, 1, 2, 3].map(id => ({ a: id, b: id + 1, broken: false, fold: false }));
RL.plat = 0; RL.rebels = []; RL.rebelSeq = 0; RL.recentRoutes = [];
rebel.setRandom(() => 0);
const seeded = rebel.spawnRebel(6);
const seedDist = rebel.lowerBfs(RL.plat)[seeded.plat];
if (!seeded || seedDist < 3 || seedDist > 4 || seeded.stage !== 'seed' || seeded.intent.length !== 1
  || !rebel.isPlatformPolluted(RL.platforms[seeded.plat], RL))
  throw new Error('rebel seed placement regression');
rebel.UI.lower.draw();
const seedSize = seeded.size;
rebel.rebelPhase();
if (seeded.stage !== 'occupy' || seeded.size !== seedSize || rebel.lowerBfs(RL.plat)[seeded.plat] !== seedDist - 1)
  throw new Error('rebel seed warning-turn regression');

RL.rebels = [
  { id: 18, plat: 3, size: 9, stage: 'entrenched', intent: [2, 1], isolated: false, lastWarnDist: null },
  { id: 19, plat: 2, size: 6, stage: 'occupy', intent: [1], isolated: false, lastWarnDist: null },
];
const sharedSegment = rebel.rebelIntentSegments(RL).find(seg => seg.from === 2 && seg.to === 1);
if (!sharedSegment || sharedSegment.count !== 2 || sharedSegment.size !== 15
  || sharedSegment.stage !== 'entrenched')
  throw new Error('rebel shared-route aggregation regression');
RL.rebels[0].plat = 2;
rebel.mergeRebelsAtPlatforms();
if (RL.rebels.length !== 1 || RL.rebels[0].size !== 15 || RL.rebels[0].stage !== 'entrenched')
  throw new Error('rebel convergence merge regression');

RL.platforms.push({ id: 5, x: 4, y: 2, seen: true, tribe: 0, treasure: false, echo: false, wisp: 0,
  rested: false, pollutedUntil: 0, pollutionTriggeredDay: 0 });
RL.rebels = [{ id: 20, plat: 3, size: 8, stage: 'occupy', intent: [2], isolated: false, lastWarnDist: null }];
RL.edges = [
  { a: 0, b: 1, broken: false }, { a: 1, b: 2, broken: false }, { a: 2, b: 3, broken: true },
  { a: 2, b: 5, broken: false }, { a: 5, b: 3, broken: false },
];
const stalled = RL.rebels[0], stalledSize = stalled.size;
rebel.rebelPhase();
if (stalled.plat !== 3 || stalled.size !== stalledSize || stalled.intent.join(',') !== '5')
  throw new Error('rebel cut-route stall regression');

RL.edges = RL.edges.map(e => ({ ...e, broken: true }));
const isolatedSize = stalled.size;
rebel.rebelPhase();
if (!stalled.isolated || stalled.size !== isolatedSize - 2 || rebel.activeRebelCount(RL) !== 0
  || rebel.nearestRebelDist() !== Infinity || !rebel.UI.lower.can('exit'))
  throw new Error('rebel isolation regression');

RL.rebels = [];
RL.edges = [{ a: 0, b: 1, broken: false, fold: true }];
RL.plat = 0; RL.day = 4; rebel.S.ap = 3; RL.rage = 20;
rebel.pollutePlatform(1);
rebel.lowerMove(1);
const firstPollutionRage = RL.rage;
rebel.lowerMove(0); rebel.lowerMove(1);
const pollutedTip = rebel.tipLinesLower(RL.platforms[1]).join(' ');
if (firstPollutionRage !== 23 || RL.rage !== 23 || rebel.UI.lower.can('rest')
  || pollutedTip.includes('可休整（1 AP'))
  throw new Error('rebel platform pollution regression');

RL.plat = 0;
RL.platforms.push({ id: 6, x: 3, y: 1, seen: true, tribe: 0, treasure: false, echo: false, wisp: 0,
  rested: false, pollutedUntil: 0, pollutionTriggeredDay: 0 });
RL.edges = [{ a: 0, b: 1, broken: false }, { a: 1, b: 6, broken: false }];
RL.rebels = [{ id: 21, plat: 6, size: 7, stage: 'occupy', intent: [1], isolated: false, lastWarnDist: null }];
if (rebel.nearestRebelDist() !== 2 || rebel.UI.lower.can('exit'))
  throw new Error('rebel two-hop exit lock regression');
RL.edges[1].broken = true;
if (rebel.nearestRebelDist() !== Infinity || !rebel.UI.lower.can('exit'))
  throw new Error('rebel disconnected exit release regression');

const legacyRb = { id: 22, plat: 1, size: 5, nextPlat: 0 };
RL.rebels = [legacyRb];
delete RL.recentRoutes; delete RL.platforms[0].pollutedUntil;
rebel.normalizeLowerRebels(RL);
if (legacyRb.stage !== 'occupy' || legacyRb.intent.join(',') !== '0' || legacyRb.nextPlat !== undefined
  || !Array.isArray(RL.recentRoutes) || RL.platforms[0].pollutedUntil !== 0)
  throw new Error('legacy rebel migration regression');
console.log('叛军战略: 3~4跳萌芽；断预告路线停顿；隔离衰减；污染首入+3且禁休整；两跳封锁撤离');

// 7.0) 攻城试演：直接点在王城金墙上，两锤完成演出；不计入课程进度、不改消耗规则。
{
  const preview = game();
  preview.scenStart('siege-preview');
  const S = preview.S;
  if (!preview.getScen() || preview.getScen().def.id !== 'siege-preview'
    || preview.SCEN_QUICK.some(s => s.id === 'siege-preview')
    || preview.SCEN_ADVANCED.some(s => s.id === 'siege-preview')
    || S.enemies.length || S.ap !== 3) throw new Error('siege preview setup regression');
  const base = S.basePos;
  preview.doAction('break-wall');
  preview.onCellClick(base.x, base.y);
  if (preview.getScen().stepIdx !== 1 || S.ap !== 2 || Object.keys(S.goldWalls).length !== 2)
    throw new Error('siege preview first hit regression');
  preview.doAction('break-wall');
  preview.onCellClick(base.x, base.y);
  if (!preview.getScen().finished || S.goldWalls[preview.edgeKey(S.player.x, S.player.y, base.x, base.y)]
    || Object.keys(S.goldWalls).length !== 1 || preview.scenDone['siege-preview'])
    throw new Error('siege preview second hit regression');
  preview.scenGo('siege-preview');
  if (!preview.getScen() || preview.getScen().finished || preview.getScen().stepIdx !== 0)
    throw new Error('siege preview replay regression');
}

// 7.1) 教学演练期间：异象不结算；独立每日异闻入口已停用。
const lesson = game();
lesson.scenStart('mid-2');
if (lesson.S.enemies.some(e => ['scout', 'blocker', 'supply'].includes(e.role)))
  throw new Error('tutorial special-enemy suppression regression');
if (lesson.S.rooms.some(rm => rm.omen)) throw new Error('tutorial omen-map suppression regression');
lesson.S.day = 2;
lesson.setRandom(() => 0); // 强制命中概率，验证屏蔽而非概率落空
lesson.dailyWorldEvent();
if (lesson.doc.getElementById('travel-event')) throw new Error('tutorial daily-event suppression regression');
const lessonOmen = { x: lesson.S.player.x, y: lesson.S.player.y, omen: true, omenGood: false };
lesson.resolveOmen(lessonOmen);
if (lessonOmen.omen || lesson.doc.getElementById('travel-event')) throw new Error('tutorial omen suppression regression');
console.log('事件精简: 每日异闻已停用；教学异象不结算');

// 7.2) 默认教程为四章 23 步；完整九课只在训练场选修，两个轨道互不串课。
const quickTut = game();
const quickIds = Array.from(quickTut.SCEN_QUICK, s => s.id);
const quickStepCount = Array.from(quickTut.SCEN_QUICK, s => s.steps.length).reduce((a2, b2) => a2 + b2, 0);
if (quickIds.join(',') !== 'quick-world,quick-mid,quick-upper,quick-loop'
  || quickTut.SCEN_ADVANCED.length !== 10 || quickTut.scenNext(quickTut.SCEN_QUICK[0]).id !== 'quick-mid'
  || quickTut.scenNext(quickTut.SCEN_QUICK[3]) !== null)
  throw new Error('quick tutorial curriculum regression');
for (const course of [...quickTut.SCEN_QUICK, ...quickTut.SCEN_ADVANCED]) {
  if (!course.steps.length) throw new Error(`tutorial empty course regression: ${course.id}`);
  for (const [idx, step] of course.steps.entries()) {
    if (!step.t || !step.gate || !step.gate.kind)
      throw new Error(`tutorial missing guidance regression: ${course.id}/${idx}`);
    if (step.info && !step.why)
      throw new Error(`tutorial info copy regression: ${course.id}/${idx}`);
    if (!step.info && !step.ev)
      throw new Error(`tutorial event chain regression: ${course.id}/${idx}`);
  }
}
// 7.21) 语义教学闸门必须真正放行对应按钮，不能只画金手指却把按钮置灰。
const gateButtons = game();
gateButtons.scenStart('quick-mid');
gateButtons.setScenGate({ kind: 'break' });
gateButtons.buildActionPanel(); gateButtons.render();
const breakButton = gateButtons.doc.querySelector('#actions button[data-act="break-wall"]');
if (!breakButton || breakButton.disabled || !gateButtons.actionContextVisible('break-wall'))
  throw new Error('tutorial break button disabled regression');
gateButtons.genLower(); gateButtons.S.layer = 'lower';
gateButtons.setScenGate({ kind: 'space-op' });
gateButtons.buildActionPanel(); gateButtons.render();
const spaceButton = gateButtons.doc.querySelector('#actions button[data-act="space"]');
if (!spaceButton || spaceButton.disabled || !gateButtons.actionContextVisible('space'))
  throw new Error('tutorial space button disabled regression');
console.log('教学按钮: 破墙与空间构筑语义闸门均可实际点击');
const continuityTut = game();
continuityTut.scenStart('quick-world');
if (continuityTut.doc.querySelector('#scen-why, #scen-modal') || !continuityTut.doc.querySelector('.scen-hint'))
  throw new Error('quick start obscures escape route');
const escapeCell = continuityTut.getScenGate().cells[0];
continuityTut.onCellClick(...escapeCell);
continuityTut.endDay();
if (continuityTut.S.over || continuityTut.armyTotal() !== 30 || continuityTut.S.day !== 2)
  throw new Error('guided retreat failed to avoid combat');
const courseModal = continuityTut.doc.getElementById('scen-modal');
const continueBtn = courseModal && courseModal.querySelector('#scen-btns button');
if (!courseModal || !continueBtn || !continueBtn.textContent.startsWith('继续：'))
  throw new Error('tutorial course handoff regression');
continueBtn.click();
if (continuityTut.getScen().def.id !== 'quick-mid' || continuityTut.doc.querySelector('#scen-modal, #scen-why'))
  throw new Error('tutorial handoff should open directly on the fork');
for (const fight of [true, false]) {
  const branch = fight ? continuityTut : game();
  if (!fight) branch.scenStart('quick-mid');
  const choices = branch.getScenGate().cells;
  if (choices.length !== 2) throw new Error('missing tactical choice');
  branch.onCellClick(...choices[fight ? 0 : 1]);
  if ((branch.armyTotal() < 30) !== fight || branch.getScen().stepIdx !== 1)
    throw new Error('tutorial choice did not resolve real casualties');
  branch.doAction(fight ? 'train-atk' : 'train-def');
  branch.endDay();
  const before = branch.armyTotal();
  branch.doAction(fight ? 'recruit-sword' : 'recruit-shield');
  const recruited = branch.armyTotal();
  if (recruited <= before || recruited > before + branch.CONFIG.RECRUIT_NUM)
    throw new Error('tutorial recruitment replaced the chosen army');
  const data = branch.getScen().data;
  branch.onCellClick(...data.capacityTarget);
  if (branch.getScenGate().kind !== 'break' || branch.armyTotal() !== recruited)
    throw new Error('capacity lesson failed to preserve troops');
  const here = branch.room(branch.S.player.x, branch.S.player.y);
  const cap = branch.roomCap(here);
  branch.doAction('break-wall');
  branch.onCellClick(...data.breakTarget);
  if (!branch.getScen().finished || branch.roomCap(here) <= cap)
    throw new Error('tutorial could not expand after tactical choice');
}
quickTut.scenStart('quick-upper');
const quickUpperState = quickTut.getScen();
const quickUpperGate = quickTut.getScenGate();
if (!quickUpperState || quickTut.S.layer !== 'upper'
  || !quickUpperGate || quickUpperGate.kind !== 'ferry' || !quickUpperGate.ids.length)
  throw new Error('quick upper tutorial setup regression');
const lockedUpperTrain = quickTut.doc.querySelector('button[data-act="train-atk"]');
if (!lockedUpperTrain || !lockedUpperTrain.disabled || !lockedUpperTrain.classList.contains('scen-locked'))
  throw new Error('tutorial action lock visual regression');
quickTut.tutorialEvent('ferry');
quickTut.tutorialEvent('expand');
const alertBeforeTutTrain = quickTut.S.upper.alert;
quickTut.UI.upper.action('train-atk');
const alertTutorialStep = quickTut.getScen();
const alertTutorialGate = quickTut.getScenGate();
if (quickTut.S.upper.alert !== alertBeforeTutTrain + 1 || !alertTutorialStep || alertTutorialStep.stepIdx !== 3
  || !alertTutorialGate || !alertTutorialGate.acts.includes('assimilate') || quickTut.doc.querySelector('#scen-why'))
  throw new Error('upper tutorial alert handoff regression');
const capacityTut = game();
capacityTut.scenStart('mid-3');
const capacityState = capacityTut.getScen();
const capacityGate = capacityTut.getScenGate();
const capacityCell = capacityState && capacityState.data.capacityTarget;
if (!capacityState || capacityState.stepIdx !== 0 || !capacityGate || capacityGate.kind !== 'cell'
  || !capacityCell || !capacityTut.edgeOpen(capacityTut.S.player.x, capacityTut.S.player.y, capacityCell[0], capacityCell[1])
  || capacityTut.S.player.sword + capacityTut.S.player.shield !== 50)
  throw new Error('capacity tutorial setup regression');
capacityTut.onCellClick(capacityCell[0], capacityCell[1]);
if (capacityTut.getScen().stepIdx !== 1 || capacityTut.getScenGate().kind !== 'break')
  throw new Error('capacity tutorial handoff regression');
console.log(`快速教程: ${quickIds.length} 章 / ${quickStepCount} 步；课内与课间指引连续；容量门洞与实体破墙分步指引；完整训练场 ${quickTut.SCEN_ADVANCED.length} 课保留`);

// 7.3) 分层宝藏：三色池完整，蓝紫保底生效，新宝物作用于各自层且带出率统一。
const treasure = game();
if (treasure.TREASURE_POOL.length !== 5 || treasure.SKY_POOL.length !== 6 || treasure.ABYSS_POOL.length !== 5
  || ![treasure.TREASURE_POOL, treasure.SKY_POOL, treasure.ABYSS_POOL]
    .every(pool => ['white', 'blue', 'purple'].every(qn => pool.some(t => t.quality === qn))))
  throw new Error('layered treasure pool regression');
treasure.S.treasurePity = { blue: 3, purple: 0 };
treasure.setRandom(() => 0.99);
const blueDrop = treasure.gainTreasure(treasure.TREASURE_POOL);
if (!blueDrop || blueDrop.quality !== 'blue' || treasure.S.treasurePity.blue !== 0)
  throw new Error('blue treasure pity regression');
treasure.S.treasurePity = { blue: 0, purple: 7 };
const purpleDrop = treasure.gainTreasure(treasure.TREASURE_POOL);
if (!purpleDrop || purpleDrop.quality !== 'purple' || treasure.S.treasurePity.purple !== 0)
  throw new Error('purple treasure pity regression');
const goldBeforeDuplicate = treasure.S.gold;
treasure.S.treasurePity = { blue: 0, purple: 7 };
if (treasure.gainTreasure(treasure.TREASURE_POOL) !== null || treasure.S.gold !== goldBeforeDuplicate + 10)
  throw new Error('unique treasure duplicate protection regression');

const upperTreasure = game();
upperTreasure.genUpper(); upperTreasure.S.layer = 'upper'; upperTreasure.S.upper.alert = 5; upperTreasure.S.upper.freeFerryTrips = 0;
upperTreasure.S.treasures.push(upperTreasure.SKY_POOL.find(t => t.key === 'cloud-sail'));
upperTreasure.useTreasure(upperTreasure.S.treasures.length - 1);
if (upperTreasure.S.upper.alert !== 2 || upperTreasure.S.upper.freeFerryTrips !== 1)
  throw new Error('cloud sail effect regression');

const lowerTreasure = game();
lowerTreasure.S.tunnelsUsed = 1; lowerTreasure.genLower(); lowerTreasure.S.layer = 'lower';
lowerTreasure.S.lower.army = lowerTreasure.soulCap() - 15;
lowerTreasure.S.treasures.push(lowerTreasure.ABYSS_POOL.find(t => t.key === 'soul-lantern'));
lowerTreasure.useTreasure(lowerTreasure.S.treasures.length - 1);
if (lowerTreasure.S.lower.army !== lowerTreasure.soulCap() - 5)
  throw new Error('soul lantern effect regression');
lowerTreasure.S.lower.rage = 50;
lowerTreasure.S.treasures.push(lowerTreasure.ABYSS_POOL.find(t => t.key === 'home-flute'));
lowerTreasure.useTreasure(lowerTreasure.S.treasures.length - 1);
if (lowerTreasure.S.lower.returnBonus !== 0.15 || lowerTreasure.lowerCarryRate(lowerTreasure.S.lower) !== 0.65)
  throw new Error('home flute effect regression');
console.log('分层宝藏: 白60/蓝30/紫10；连续白3次蓝保底、7次未紫紫保底；三件新宝物效果通过');

// 7.4) 战力评估：人数、有效战力、伤亡与战后人数分列；评估无副作用且与真实结算一致。
const combat = game();
combat.S.commander = null;
const combatRoom = combat.room(combat.S.player.x, combat.S.player.y);
combat.S.enemies = [{ id: 771, x: combatRoom.x, y: combatRoom.y, size: 10, base: 10,
  guard: false, type: 'sword' }];
const armyBeforePreview = JSON.stringify(combat.S.player);
const duelBeforePreview = combat.S.duelUsed;
const combatPreview = combat.previewBattleSequence(combat.S.enemies,
  { layer: 'mid', room: combatRoom });
const combatHtml = combat.battleForecastHtml(combatPreview, '追兵');
if (!combatPreview.won || combatPreview.beforeHeadcount !== 30
  || combatPreview.afterHeadcount >= combatPreview.beforeHeadcount
  || combatPreview.rounds[0].playerPower <= 0 || combatPreview.rounds[0].enemyPower <= 0
  || JSON.stringify(combat.S.player) !== armyBeforePreview || combat.S.duelUsed !== duelBeforePreview
  || !combatHtml.includes('30人 · 战力') || !combatHtml.includes('阵亡约') || !combatHtml.includes('战后约'))
  throw new Error('mid combat forecast separation regression');
combat.resolveRoomBattles();
if (combat.armyTotal() !== combatPreview.afterHeadcount)
  throw new Error(`mid combat forecast mismatch: preview=${combatPreview.afterHeadcount}, actual=${combat.armyTotal()}`);

const soulCombat = game();
soulCombat.S.tunnelsUsed = 1; soulCombat.genLower(); soulCombat.S.layer = 'lower'; soulCombat.S.commander = null;
const soulRoom = soulCombat.S.lower.platforms[soulCombat.S.lower.plat];
soulRoom.tribe = 15; soulRoom.reward = 8; soulRoom.tribeKind = 2; soulRoom.injected = false;
soulCombat.S.lower.army = 50; soulCombat.S.ap = 3;
const soulPreview = soulCombat.previewSoulBattle(15, false, 2);
const soulHtml = soulCombat.soulForecastHtml(soulPreview, '石灵');
if (!soulPreview.won || !soulHtml.includes('50魂 · 战力') || !soulHtml.includes('净损约')
  || !soulHtml.includes('战后约')) throw new Error('lower combat forecast separation regression');
soulCombat.doAction('conquer');
if (soulCombat.S.lower.army !== soulPreview.afterArmy)
  throw new Error(`lower combat forecast mismatch: preview=${soulPreview.afterArmy}, actual=${soulCombat.S.lower.army}`);
console.log('战力评估: 人数/有效战力/预计伤亡/战后人数分列；中层与下层预估均和实际结算一致');

// 8) 商店与态势板：攻城槌为固定军需，另有原三项 + 一项特色；动静与小地图共用情报源。
const q = game();
q.S.commander = 'xuan';
const shop = q.S.rooms.find(rm => rm.shop);
const offers = q.shopOffers(shop).map(o => o.key);
q.S.noisePings = [{ id: 7, x: q.S.player.x, y: q.S.player.y, day: q.S.day, kind: 'sentry' }];
const cards = q.situationCards();
const openingDist = q.bfsDist(q.S.spawn.x, q.S.spawn.y);
const nearResource = q.S.rooms.some(rm => rm.resource && openingDist[rm.y * q.CONFIG.W + rm.x] <= q.CONFIG.VISION);
const nearShop = q.S.rooms.some(rm => rm.shop && openingDist[rm.y * q.CONFIG.W + rm.x] <= q.CONFIG.VISION);
const baseReport = q.baseSightReport();
if (offers.length !== 5 || offers.slice(0, 4).join(',') !== 'ram,bomb,march,exchange'
  || cards.map(c2 => c2.id).join(',') !== 'threat,noise,opportunity'
  || !cards.find(c2 => c2.id === 'noise').target || q.S.goalTarget || !nearResource || !nearShop
  || !baseReport.includes(`驻军 ${q.S.garrison}`) || !baseReport.includes('攻城槌'))
  throw new Error('shop or situation-board regression');
const playerRoom = q.S.rooms[q.S.player.y * q.CONFIG.W + q.S.player.x];
playerRoom.omen = true;
q.S.explored.add(playerRoom.y * q.CONFIG.W + playerRoom.x);
const omenCard = q.situationCards().find(c2 => c2.id === 'opportunity');
if (!omenCard.text.includes('异象') || !omenCard.target
  || omenCard.target.x !== playerRoom.x || omenCard.target.y !== playerRoom.y)
  throw new Error('omen situation linkage regression');

// 8.05) 动静只补足视野外重要工事损失；视野内变化与普通木墙不重复播报。
if ('SUPPLY_ESCORT' in q.CONFIG || 'GARRISON_REINF' in q.CONFIG)
  throw new Error('unused supply compatibility constants regression');
q.S.noisePings = [];
if (q.recordOffscreenStructureLoss(q.S.player.x, q.S.player.y, 'camp') || q.S.noisePings.length)
  throw new Error('visible structure noise regression');
const farStructure = q.S.rooms
  .map(rm => ({ rm, d: openingDist[rm.y * q.CONFIG.W + rm.x] }))
  .find(x => !x.rm.collapsed && (!Number.isFinite(x.d) || x.d > q.CONFIG.VISION));
if (!farStructure) throw new Error('offscreen structure fixture regression');
if (!q.recordOffscreenStructureLoss(farStructure.rm.x, farStructure.rm.y, 'sentry')
  || q.S.noisePings.length !== 1
  || !q.situationCards().find(c2 => c2.id === 'noise').text.includes('哨营失守'))
  throw new Error('offscreen sentry situation regression');
q.recordOffscreenStructureLoss(farStructure.rm.x, farStructure.rm.y, 'bridge');
if (!q.situationCards().find(c2 => c2.id === 'noise').text.includes('隔断断裂'))
  throw new Error('offscreen partition situation regression');
q.S.noisePings = [];
q.S.layer = 'lower';
if (!q.recordOffscreenStructureLoss(q.S.player.x, q.S.player.y, 'camp') || q.S.noisePings.length !== 1)
  throw new Error('cross-layer structure-loss situation regression');
q.S.layer = 'mid';
console.log('视野外工事动静: 营寨/哨营/隔断会标记；视野内变化不重复播报；旧补给常量已删除');
const qp = q.S.player;
q.S.enemies = [
  { id: 701, x: qp.x, y: qp.y, size: 12, base: 12, guard: false, type: 'sword' },
  { id: 702, x: qp.x, y: qp.y, size: 18, base: 18, guard: false, type: 'shield', role: 'supply', cargo: 8 },
];
const roleCards = q.situationCards();
if (!roleCards.find(c2 => c2.id === 'threat').text.includes('追兵')
  || roleCards.find(c2 => c2.id === 'threat').text.includes('补给车队')
  || !roleCards.find(c2 => c2.id === 'noise').text.includes('普通车队'))
  throw new Error('supply situation classification regression');
console.log(`商店: ${offers.join('/')}；开局资源/商店可见；态势板: ${cards.map(c2 => c2.title).join('/')}`);

// 8.005) 下层离开时，地面必须逐夜走同一条世界时间线；不结算玩家亲自在地面驻扎的惩罚。
const worldAway = game();
worldAway.S.layer = 'lower';
worldAway.S.day = 13;
worldAway.S.enemies = [];
worldAway.CONFIG.SUPPLY_DAYS = [];
worldAway.S.supplyDenied = 2; worldAway.S.supplyHeavyDenied = 1; worldAway.S.supplyStarveActive = true;
worldAway.S.supplyArrivedDay = -1;
worldAway.S.garrison = 80;
const rebuilding = worldAway.S.rooms.find(rm => !rm.base && !rm.scorched);
rebuilding.collapsed = true;
rebuilding.respawn = 2;
const awayArmyBefore = worldAway.armyTotal();
worldAway.S.player.sword += 200; // 明显超编；玩家不在地面时不能被当作驻扎逃兵处理。
const awayArmyOverCap = worldAway.armyTotal();
const awayDeadBefore = worldAway.S.deadTotal;
const awayTarget = { x: worldAway.S.spawn.x, y: worldAway.S.spawn.y };
worldAway.advanceMidWorldNight(awayTarget);
worldAway.advanceMidWorldNight(awayTarget);
if (worldAway.S.day !== 15 || rebuilding.collapsed || worldAway.S.garrison !== 70
  || !worldAway.S.supplyStarveActive || worldAway.armyTotal() !== awayArmyOverCap
  || worldAway.S.supplyStarveNights !== 2
  || worldAway.S.deadTotal !== awayDeadBefore || awayArmyBefore >= awayArmyOverCap)
  throw new Error('lower elapsed surface world settlement regression');

const worldSupply = game();
worldSupply.S.layer = 'lower';
worldSupply.S.day = 13;
worldSupply.S.enemies = [];
worldSupply.CONFIG.SUPPLY_DAYS = [14];
worldSupply.CONFIG.SUPPLY_WAVES = [[{ guard: 8, cargo: 5 }, { guard: 12, cargo: 8 }]];
const supplyTarget = { x: worldSupply.S.spawn.x, y: worldSupply.S.spawn.y };
for (let i = 0; i < 3; i++) worldSupply.advanceMidWorldNight(supplyTarget);
if (worldSupply.S.day !== 16
  || (!worldSupply.S.enemies.some(e => e.role === 'supply') && !(worldSupply.S.supplyArrived > 0)))
  throw new Error('lower elapsed surface supply-wave regression');

const lowerExit = game();
lowerExit.S.commander = 'yan';
lowerExit.S.day = 13;
lowerExit.S.returnRoom = { x: lowerExit.S.spawn.x, y: lowerExit.S.spawn.y };
lowerExit.S.enemies = [];
lowerExit.CONFIG.SUPPLY_DAYS = [];
qualifyBlockade(lowerExit);
lowerExit.S.garrison = 80;
starvationNight(lowerExit);
starvationNight(lowerExit);
lowerExit.genLower();
lowerExit.S.layer = 'lower';
lowerExit.S.lower.outsideDays = 3;
lowerExit.S.lower.rebels = [];
for (let localNight = 0; localNight < 2; localNight++) lowerExit.endDay();
if (lowerExit.S.day !== 15 || lowerExit.S.lower.day !== 3
  || lowerExit.S.supplyStarveNights !== 2 || lowerExit.S.garrison !== 70)
  throw new Error('lower local nights incorrectly advanced surface blockade progress');
lowerExit.exitAbyss(false);
if (lowerExit.S.day !== 18 || lowerExit.S.layer !== 'mid' || lowerExit.S.lower !== null
  || lowerExit.S.supplyStarveNights !== 5 || lowerExit.S.garrison !== 60
  || lowerExit.S.player.x !== lowerExit.S.returnRoom.x || lowerExit.S.player.y !== lowerExit.S.returnRoom.y)
  throw new Error('lower return did not settle exactly three actual surface blockade nights');

const retreatClock = game();
retreatClock.S.layer = 'lower';
retreatClock.S.day = 14;
retreatClock.S.enemies = [];
retreatClock.CONFIG.SUPPLY_DAYS = [];
const retreatTarget = { x: retreatClock.S.spawn.x, y: retreatClock.S.spawn.y };
retreatClock.advanceMidWorldNight(retreatTarget);
if (retreatClock.S.day !== 15 || !retreatClock.S.retreatPlan || retreatClock.S.retreat)
  throw new Error('retreat day-15 planning regression');
for (let i = 0; i < 7; i++) retreatClock.advanceMidWorldNight(retreatTarget);
if (retreatClock.S.day !== 22 || retreatClock.S.retreatPlan || !retreatClock.S.retreat)
  throw new Error('retreat day-22 opening regression');
console.log('跨层地面时间: 逐夜结算断粮/重建/补给；离场超编不逃兵；撤退点第15天标定、第22天开放');

// 上层一夜同时推进地面，不重复刷新日技、收维护费，也不隔空扣驻扎兵力。
const upperClock = game();
upperClock.resetGameState(0);
const uc = upperClock.S;
uc.commander = 'xuan'; uc.skills.a = 3; uc.day = 3; uc.ap = 0; uc.buildPts = 0;
uc.enemies = []; uc.garrison = 80; uc.supplyDenied = 2; uc.supplyHeavyDenied = 1; uc.supplyStarveActive = true;
upperClock.CONFIG.SUPPLY_DAYS = [];
const touchedSafe = upperClock.room(uc.player.x, uc.player.y);
touchedSafe.life = 140; touchedSafe.safeActive = true;
uc.safeVisitedToday = [`${touchedSafe.x},${touchedSafe.y}`];
const upperRebuild = uc.rooms.find(rm => !rm.base && rm !== touchedSafe);
upperRebuild.collapsed = true; upperRebuild.respawn = 1;
uc.player.sword += 200;
upperClock.genUpper(); uc.layer = 'upper'; uc.upper.enemies = [];
const ucArmy = upperClock.armyTotal(), ucDead = uc.deadTotal;
upperClock.endDay();
if (uc.day !== 4 || uc.layer !== 'upper' || uc.skillPts !== 1 || uc.ap !== 4
  || uc.buildPts !== 2 || touchedSafe.life !== 130 || touchedSafe.safeUseStreak !== 1
  || uc.garrison !== 75 || !uc.supplyStarveActive || uc.supplyStarveNights !== 1 || upperRebuild.collapsed
  || upperClock.armyTotal() !== ucArmy || uc.deadTotal !== ucDead || uc.upper.alert !== 1)
  throw new Error('upper world-clock single-night settlement regression');
uc.day = 14; uc.upper.enemies = [];
upperClock.upperEndDay();
if (uc.day !== 15 || uc.supplyStarveNights !== 2 || !uc.retreatPlan || uc.retreat)
  throw new Error('upper retreat planning milestone regression');
uc.day = 21; uc.upper.enemies = [];
upperClock.upperEndDay();
if (uc.day !== 22 || uc.supplyStarveNights !== 3 || uc.retreatPlan || !uc.retreat)
  throw new Error('upper retreat opening milestone regression');

const upperSupplyClock = game();
upperSupplyClock.resetGameState(0);
upperSupplyClock.S.day = 6; upperSupplyClock.S.enemies = [];
upperSupplyClock.genUpper(); upperSupplyClock.S.layer = 'upper';
for (let night = 0; night < 2; night++) {
  upperSupplyClock.S.upper.enemies = [];
  upperSupplyClock.upperEndDay();
}
const beforeUpperReturn = upperSupplyClock.S.enemies.map(e => [e.id, e.x, e.y, e.size]);
if (upperSupplyClock.S.day !== 8 || !upperSupplyClock.S.enemies.some(e => e.role === 'supply'))
  throw new Error('upper surface supply-wave regression');
upperSupplyClock.gotoMid('crack', 1);
if (upperSupplyClock.S.day !== 8 || upperSupplyClock.S.layer !== 'mid'
  || JSON.stringify(upperSupplyClock.S.enemies.map(e => [e.id, e.x, e.y, e.size])) !== JSON.stringify(beforeUpperReturn))
  throw new Error('upper return double-settlement regression');
console.log('上层世界日历：地面断粮/重建/补给/撤退同步，刷新与维护仅一次，返回不重复补日');

// 8.01) 行动可见性与条件切换：不可用行动仍可发现，雇佣接替者只在摆渡人死亡时生效。
const actionUi = game();
actionUi.S.commander = 'yan';
actionUi.buildActionPanel(); actionUi.render();
const midDig = actionUi.doc.querySelector('button[data-act="dig"]');
if (midDig.hidden || !midDig.disabled)
  throw new Error('unavailable mid action discoverability regression');
actionUi.genUpper(); actionUi.S.layer = 'upper';
actionUi.buildActionPanel(); actionUi.render();
let hireBtn = actionUi.doc.querySelector('button[data-act="hire"]');
if (hireBtn.hidden || !hireBtn.disabled)
  throw new Error('alive ferryman action availability regression');
actionUi.S.upper.islands[actionUi.S.upper.playerIsl].ferry = 'dead';
actionUi.render(); hireBtn = actionUi.doc.querySelector('button[data-act="hire"]');
if (hireBtn.hidden || hireBtn.disabled) throw new Error('dead ferryman action availability regression');
const hireIsland = actionUi.S.upper.islands[actionUi.S.upper.playerIsl];
actionUi.S.gold = 5;
const tripsBeforeHire = actionUi.S.upper.freeFerryTrips;
actionUi.upperAction('hire');
if (actionUi.S.gold !== 5 - actionUi.SKY.HIRE_COST || hireIsland.ferry !== 'alive' || hireIsland.regrow !== 0
  || actionUi.S.upper.freeFerryTrips !== tripsBeforeHire) throw new Error('hire successor effect regression');
actionUi.S.gold = 5;
actionUi.upperAction('hire');
if (actionUi.S.gold !== 5 || actionUi.S.upper.freeFerryTrips !== tripsBeforeHire)
  throw new Error('alive ferryman hire regression');
actionUi.S.runStats.actions = { 'train-atk': 2, 'ram-hit': 1 };
actionUi.S.runStats.battles = { win: 1, loss: 0 };
actionUi.S.runStats.layerDays = { mid: 2, upper: 1, lower: 1 };
const statsReport = actionUi.runStatsReport();
if (!statsReport.includes('训练攻击×2') || !statsReport.includes('各层日结：中层 2 · 上层 1 · 下层 1')
  || statsReport.includes('train-atk')) throw new Error('run stats report regression');
console.log('行动可见性与可用条件：不可用挖宝保持可见；雇佣接替者只在摆渡人死亡后可用并正确扣费');

// 8.02) 兵种视觉语义：我军五职、敌军四型和三个部落必须有稳定且不重复的短标。
const unitUi = game();
unitUi.S.player.dragoon = 2; unitUi.S.player.bomber = 2; unitUi.S.player.xbow = 2;
unitUi.render();
for (const type of ['sword', 'shield', 'dragoon', 'bomber', 'xbow']) {
  const card = unitUi.doc.querySelector(`.ucard.unit-${type}`);
  if (!card || !card.querySelector('.unit-badge') || card.querySelector('.unit-badge').textContent !== unitUi.UNIT_MARK[type])
    throw new Error(`player unit visual identity regression: ${type}`);
}
if (new Set(Object.values(unitUi.UNIT_MARK)).size !== 5 || new Set(Object.values(unitUi.ENEMY_MARK)).size !== 4)
  throw new Error('unit short-mark uniqueness regression');
if (unitUi.TRIBE_INFO.length !== 3 || new Set(Array.from(unitUi.TRIBE_INFO, t => t.mark)).size !== 3
  || unitUi.TRIBE_INFO.some(t => !t.name || !t.trait || !t.color))
  throw new Error('tribe visual metadata regression');
unitUi.genLower(); unitUi.S.layer = 'lower';
const tribePlat = unitUi.S.lower.platforms.find(p => p.tribe) || unitUi.S.lower.platforms[0];
tribePlat.tribe = Math.max(tribePlat.tribe || 0, 20); tribePlat.tribeKind = 1; tribePlat.reward = 8;
unitUi.S.lower.plat = tribePlat.id;
unitUi.render();
const lowerInfoText = unitUi.doc.getElementById('room-info').textContent;
if (!unitUi.doc.querySelector('.ucard.unit-soul') || !unitUi.doc.querySelector('.ucard.unit-tribe')
  || !lowerInfoText.includes('蛛群') || !lowerInfoText.includes('英魂返还80%'))
  throw new Error('tribe panel identity regression');
console.log('兵种视觉：我军五职/敌军四型短标唯一；三个部落实体、颜色与特性说明齐全');

// 8.03) 三层分布保底：批量随机局仍保留方向差异，但不出现核心功能缺失或同类扎堆。
const distGen = game();
for (let seedRun = 0; seedRun < 40; seedRun++) {
  distGen.resetGameState();
  const shops = distGen.S.rooms.filter(r => r.shop);
  if (shops.length !== distGen.CONFIG.SHOPS || new Set(shops.map(r => r.shopSpecial)).size !== shops.length)
    throw new Error(`middle shop distribution regression: run ${seedRun}`);
  const initialTypes = new Set(distGen.S.enemies.map(e => e.type));
  if (distGen.S.enemies.length !== 5 || initialTypes.size < 4)
    throw new Error(`middle enemy type bag regression: run ${seedRun}`);
  if (distGen.S.enemies.some(e => Math.abs(e.x - distGen.S.spawn.x) + Math.abs(e.y - distGen.S.spawn.y) <= 1))
    throw new Error(`middle spawn blind-wall safety regression: run ${seedRun}`);
  if (new Set(distGen.S.enemies.map(e => `${e.x},${e.y}`)).size !== distGen.S.enemies.length)
    throw new Error(`middle opening enemy overlap regression: run ${seedRun}`);
  const openingRoom = distGen.room(distGen.S.spawn.x, distGen.S.spawn.y);
  for (const enemy of distGen.S.enemies) {
    const forecast = distGen.previewBattle(enemy.size, enemy.type, { layer: 'mid', room: openingRoom });
    if (!forecast.won || forecast.enemyPower > forecast.playerPower * distGen.CONFIG.OPENING_ENEMY_POWER_RATIO)
      throw new Error(`middle opening enemy power regression: run ${seedRun}; ${enemy.type} ${enemy.size}`);
  }

  distGen.genUpper();
  const U2 = distGen.S.upper;
  const cracks2 = U2.islands.filter(i => i.crack > 0);
  const isFunctional = i => i.type !== 'normal' || i.treasure || i.tunnel || i.boon;
  if (U2.islands.length !== 24 || cracks2.length !== 3
    || U2.islands.filter(i => i.type === 'dragoon').length !== 2
    || U2.islands.filter(i => i.type === 'bomber').length !== 2
    || U2.islands.filter(i => i.type === 'watchtower').length !== 1
    || U2.islands.filter(i => i.treasure).length !== 3
    || U2.islands.filter(i => i.boon).length !== 5
    || U2.islands.filter(i => i.tunnel).length !== 1)
    throw new Error(`upper feature count regression: run ${seedRun}`);
  if (cracks2.some(c => !U2.islands.some(i => i.id !== c.id && isFunctional(i) && distGen.skyDist(c, i) <= 5)))
    throw new Error(`upper entry choice regression: run ${seedRun}`);
  const seenSky = new Set([U2.islands[0].id]), skyQ = [U2.islands[0]];
  while (skyQ.length) {
    const cur = skyQ.shift();
    for (const i of U2.islands) if (!seenSky.has(i.id) && distGen.skyDist(cur, i) <= 9) {
      seenSky.add(i.id); skyQ.push(i);
    }
  }
  if (seenSky.size !== U2.islands.length || new Set(U2.enemies.map(e => e.type)).size !== 3)
    throw new Error(`upper route/enemy distribution regression: run ${seedRun}`);
  for (const e of U2.enemies) {
    const c = cracks2.find(x => x.crack === e.id);
    const d = c && distGen.skyDist(c, U2.islands[e.isl]);
    if (!c || d < 4 || d > 8) throw new Error(`upper entry pressure band regression: run ${seedRun}`);
  }

  distGen.genLower();
  const L2 = distGen.S.lower;
  const tribes2 = L2.platforms.filter(p => p.tribe > 0);
  const kindCounts = [0, 1, 2].map(k => tribes2.filter(p => p.tribeKind === k).length);
  const entryD = distGen.lowerBfs(0);
  const nearestTribes = tribes2.slice().sort((a, b) =>
    (entryD[a.id] ?? 999) - (entryD[b.id] ?? 999) || a.id - b.id).slice(0, 2);
  if (tribes2.length !== 11 || kindCounts.join(',') !== '4,4,3'
    || nearestTribes.length < 2 || nearestTribes[0].tribeKind === nearestTribes[1].tribeKind)
    throw new Error(`lower tribe distribution regression: run ${seedRun}; total=${tribes2.length}; kinds=${kindCounts.join(',')}; near=${nearestTribes.map(p => `${p.id}:${p.tribeKind}:${entryD[p.id]}`).join('/')}`);
}
console.log('三层分布：40局随机回归通过；中层出生墙后无敌军、单队战力≤初始我军90%、不重叠；兵种/商店、上层入口航线、下层4/4/3均有保底');

// 8.04) 隐藏敌军不会把破墙变成额外确认：一次操作照常扣点、拆墙并交战。
const wallDirect = game();
const wallPlayer = wallDirect.S.player;
const wallTestDirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const wallTarget = wallTestDirs.map(([dx, dy]) => ({ x: wallPlayer.x + dx, y: wallPlayer.y + dy }))
  .find(c => c.x >= 0 && c.y >= 0 && c.x < wallDirect.CONFIG.W && c.y < wallDirect.CONFIG.H
    && !wallDirect.room(c.x, c.y).base && !wallDirect.room(c.x, c.y).collapsed);
if (!wallTarget) throw new Error('hidden wall direct target missing');
for (const [dx, dy] of wallTestDirs) {
  const nx = wallTarget.x + dx, ny = wallTarget.y + dy;
  if (nx >= 0 && ny >= 0 && nx < wallDirect.CONFIG.W && ny < wallDirect.CONFIG.H)
    wallDirect.setEdge(wallTarget.x, wallTarget.y, nx, ny, false);
}
wallDirect.setEdge(wallPlayer.x, wallPlayer.y, wallTarget.x, wallTarget.y, false);
wallDirect.S.enemies = [{ id: 8891, x: wallTarget.x, y: wallTarget.y, size: 8, base: 8, guard: false, type: 'sword' }];
wallDirect.S.pendingEdge = 'break'; wallDirect.S.ap = 3;
wallDirect.applyEdgeAction(wallTarget.x, wallTarget.y);
if (wallDirect.S.ap !== 2 || !wallDirect.edgeOpen(wallPlayer.x, wallPlayer.y, wallTarget.x, wallTarget.y))
  throw new Error('hidden wall immediate break regression');
console.log('破墙直战：隐藏敌军也会正常一次破墙并立刻交战');

// 8.1) 金墙必须消耗槌具：无槌不扣 AP；一具两耐久恰好打开一面。资源房第三次保底一具。
const ram = game();
const base = ram.S.rooms.find(rm => rm.base);
const ra = ram.S.rooms.find(rm => !rm.base && Math.abs(rm.x - base.x) + Math.abs(rm.y - base.y) === 1);
ram.S.player.x = ra.x; ram.S.player.y = ra.y; ram.S.enemies = []; ram.S.ap = 3;
const ramKey = ram.edgeKey(ra.x, ra.y, base.x, base.y);
ram.S.goldWalls = { [ramKey]: ram.CONFIG.GOLD_WALL_HP };
ram.setEdge(ra.x, ra.y, base.x, base.y, false);
ram.S.siegeRams = []; ram.S.pendingEdge = 'break'; ram.applyEdgeAction(base.x, base.y);
if (ram.S.ap !== 3 || ram.S.goldWalls[ramKey] !== 2) throw new Error('ram requirement regression');
ram.S.siegeRams = [2];
for (let hit = 0; hit < 2; hit++) { ram.S.pendingEdge = 'break'; ram.applyEdgeAction(base.x, base.y); }
if (ram.S.goldWalls[ramKey] || !ram.edgeOpen(ra.x, ra.y, base.x, base.y)
  || ram.siegeRamCount() !== 0 || ram.S.ap !== 1) throw new Error('ram durability regression');
const digRam = game();
digRam.setRandom(() => 0.99);
for (const rr of digRam.S.rooms.filter(rm => rm.resource).slice(0, 3)) {
  digRam.S.player.x = rr.x; digRam.S.player.y = rr.y; digRam.S.ap = 2; digRam.doAction('dig');
}
if (digRam.siegeRamCount() !== 1 || digRam.S.resourceDigs !== 3) throw new Error('ram dig guarantee regression');
console.log('攻城槌: 无槌不扣AP；一具两击破金墙；第三次资源房保底');

// 9) 密封房移除：新地图不再生成独立密封标记，原有两份奖励并入普通资源房。
const treasureMap = game();
const sealedRooms = treasureMap.S.rooms.filter(rm => rm.sealed).length;
const ordinaryResources = treasureMap.S.rooms.filter(rm => rm.resource && !rm.deadEnd).length;
if (sealedRooms !== 0 || ordinaryResources !== treasureMap.CONFIG.RESOURCE_ROOMS)
  throw new Error(`sealed-room removal regression: sealed=${sealedRooms}, resources=${ordinaryResources}`);

const legacyMap = game();
const legacyRoom = legacyMap.S.rooms.find(rm => rm.resource && !rm.collapsed);
legacyRoom.sealed = true;
Object.keys(legacyRoom.edges).forEach(d => { legacyRoom.edges[d] = false; });
const legacySave = { ...legacyMap.S, rooms: legacyMap.S.rooms.map(rm => ({ ...rm, edges: { ...rm.edges } })) };
if (!legacyMap.loadState(legacySave)) throw new Error('legacy sealed-room save failed to load');
const migratedRoom = legacyMap.S.rooms.find(rm => rm.x === legacyRoom.x && rm.y === legacyRoom.y);
if ('sealed' in migratedRoom || !Object.values(migratedRoom.edges).some(Boolean) || !migratedRoom.resource)
  throw new Error('legacy sealed-room migration regression');
console.log(`资源房: 普通=${ordinaryResources}，密封房=${sealedRooms}；旧档密封房已开门`);

// 10) 封门/分房只耗 AP；原生木墙只在首破提供残材，玩家新筑墙不能刷木。
const walls = game();
const wp = walls.S.player;
const openDir = Object.entries(walls.room(wp.x, wp.y).edges).find(([, open]) => open);
if (!openDir) throw new Error('no adjacent open edge for wall regression');
const vectors = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const [dx, dy] = vectors[openDir[0]], wx = wp.x + dx, wy = wp.y + dy;
const builtKey = walls.edgeKey(wp.x, wp.y, wx, wy);
walls.S.ap = 2; walls.S.buildPts = 0; walls.S.wood = 0; walls.S.pendingEdge = 'wall';
walls.applyEdgeAction(wx, wy);
if (walls.S.ap !== 1 || walls.S.buildPts !== 0 || walls.S.wood !== 0 || walls.edgeOpen(wp.x, wp.y, wx, wy))
  throw new Error('wall AP-only regression');
walls.S.ap = 1; walls.S.pendingEdge = 'break'; walls.applyEdgeAction(wx, wy);
if (walls.S.wood !== 0 || walls.S.wallSalvage[builtKey] !== 0) throw new Error('constructed wall salvage regression');
const natural = walls.S.rooms.flatMap(rm => [[1, 0], [0, 1]].map(([nx, ny]) => ({ rm, x: rm.x + nx, y: rm.y + ny })))
  .find(o => o.x < walls.CONFIG.W && o.y < walls.CONFIG.H && !o.rm.base && !walls.room(o.x, o.y).base
    && !walls.edgeOpen(o.rm.x, o.rm.y, o.x, o.y)
    && walls.S.wallSalvage[walls.edgeKey(o.rm.x, o.rm.y, o.x, o.y)] === walls.CONFIG.BREAK_WOOD);
if (!natural) throw new Error('no natural wall salvage candidate');
walls.S.enemies = []; walls.S.player.x = natural.rm.x; walls.S.player.y = natural.rm.y;
walls.S.ap = 1; walls.S.wood = 0; walls.S.pendingEdge = 'break';
walls.applyEdgeAction(natural.x, natural.y);
if (walls.S.wood !== walls.CONFIG.BREAK_WOOD) throw new Error('natural wall first salvage regression');
walls.setEdge(natural.rm.x, natural.rm.y, natural.x, natural.y, false);
walls.S.ap = 1; walls.S.pendingEdge = 'break'; walls.applyEdgeAction(natural.x, natural.y);
if (walls.S.wood !== walls.CONFIG.BREAK_WOOD) throw new Error('natural wall repeated salvage regression');
console.log('墙体：封门/分房只耗 AP；新筑墙不产木，原生木墙只在首破回收');

// 11) 大房间隔断：先选具体小房间，确认前不消耗建设点或木材。
const partitions = game();
const pp = partitions.S.player;
const pa = partitions.room(pp.x, pp.y);
const pb = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  .map(([dx2, dy2]) => ({ x: pp.x + dx2, y: pp.y + dy2 }))
  .find(q2 => q2.x >= 0 && q2.y >= 0 && q2.x < partitions.CONFIG.W && q2.y < partitions.CONFIG.H
    && !partitions.room(q2.x, q2.y).base && !partitions.room(q2.x, q2.y).collapsed);
if (!pb) throw new Error('no cell for partition-target regression');
const pt = partitions.room(pb.x, pb.y);
partitions.setEdge(pa.x, pa.y, pt.x, pt.y, true);
pt.mergedInto = { x: pa.x, y: pa.y }; pa.area = 2;
partitions.S.wood = partitions.CONFIG.BUILD_COST; partitions.S.buildPts = 1;
partitions.doAction('build-part-h');
if (partitions.S.pendingCell !== 'partition-h' || partitions.S.wood !== partitions.CONFIG.BUILD_COST || partitions.S.buildPts !== 1)
  throw new Error('partition target-select regression');
partitions.onCellClick(pt.x, pt.y);
if (pt.partition !== 'h' || pa.partition || partitions.S.pendingCell || partitions.S.wood !== 0 || partitions.S.buildPts !== 0)
  throw new Error('partition target-build regression');
// 角色脚下已有隔断时，仍可为同一大房间内的另一小格施工。
pt.partition = null; pa.partition = 'h';
partitions.S.wood = partitions.CONFIG.BUILD_COST; partitions.S.buildPts = 1;
if (!partitions.UI.mid.can('build-part-v')) throw new Error('partition other-cell availability regression');
partitions.doAction('build-part-v');
if (partitions.S.pendingCell !== 'partition-v') throw new Error('partition other-cell select regression');
partitions.onCellClick(pa.x, pa.y);
if (partitions.S.pendingCell !== 'partition-v'
  || partitions.S.wood !== partitions.CONFIG.BUILD_COST || partitions.S.buildPts !== 1)
  throw new Error('partition occupied-cell no-cost regression');
partitions.onCellClick(pt.x, pt.y);
if (pt.partition !== 'v' || partitions.S.pendingCell || partitions.S.wood !== 0 || partitions.S.buildPts !== 0)
  throw new Error('partition other-cell build regression');
console.log('隔断：大房间先选小房间；脚下已有隔断不影响其他格施工');

// 12) 异象军图：不再弹每日异闻，主动踏入后开启当日敌情并揭示资源方向。
const intel = game();
intel.S.day = 2;
intel.S.enemies = [{ id: 8801, x: 0, y: 0, size: 17, base: 17, guard: false, type: 'sword' }];
const intelOmen = { x: intel.S.player.x, y: intel.S.player.y, omen: true, omenGood: true, omenKind: 'intel' };
intel.resolveOmen(intelOmen);
if (intel.S.beaconDays !== 1 || intelOmen.omen || intel.doc.getElementById('travel-event'))
  throw new Error('omen intel reveal regression');
console.log('异象军图：主动触发；当日敌军全图标记；无每日弹窗');

// 13) 战场 Tip：默认收起；切层更新内容但不强行改变玩家展开状态。
const tipUi = game();
tipUi.S.commander = 'yan';
tipUi.tipLayerSync();
const tipPanel = tipUi.doc.getElementById('tip-panel');
if (!tipPanel || !tipPanel.classList.contains('collapsed') || !tipPanel.textContent.includes('中层 · 路线与攻城'))
  throw new Error('mid battlefield-tip regression');
tipPanel.querySelector('.tip-toggle').click();
if (tipPanel.classList.contains('collapsed')) throw new Error('battlefield-tip open regression');
tipUi.S.tunnelsUsed = 1; tipUi.genLower(); tipUi.S.layer = 'lower';
tipUi.tipLayerSync();
if (tipPanel.classList.contains('collapsed') || !tipPanel.textContent.includes('下层 · 深渊远征'))
  throw new Error('lower battlefield-tip regression');
tipPanel.querySelector('.tip-toggle').click();
if (!tipPanel.classList.contains('collapsed')) throw new Error('battlefield-tip collapse regression');
tipUi.S.layer = 'upper';
tipUi.tipLayerSync();
if (!tipPanel.classList.contains('collapsed') || !tipPanel.textContent.includes('上层 · 云路与内应'))
  throw new Error('upper battlefield-tip regression');
console.log('战场 Tip：默认收起，右上可展开，切层自动更新对应速览');

// 14) 上/下层视口：在画布外松开鼠标后，旧拖拽状态不得带动下一次悬停。
const drag = game();
drag.S.layer = 'lower';
const dragCanvas = drag.doc.getElementById('mapc');
const mouse = (type, x, y, buttons) => new drag.doc.defaultView.MouseEvent(type, {
  bubbles: true, button: 0, buttons, clientX: x, clientY: y,
});
dragCanvas.dispatchEvent(mouse('mousedown', 100, 100, 1));
drag.doc.defaultView.dispatchEvent(mouse('mouseup', 180, 100, 0)); // 模拟画布外松开
const beforeDrag = { ox: drag.UCAM.ox, oy: drag.UCAM.oy };
dragCanvas.dispatchEvent(mouse('mousemove', 240, 100, 0));
if (drag.UCAM.ox !== beforeDrag.ox || drag.UCAM.oy !== beforeDrag.oy)
  throw new Error('camera drag-release regression');
console.log('视口拖拽：画布外松开后不会粘住平移');

// 15) 高级攻城地标：巡天台与地脉都有持续条件追踪，地脉在 70 怨气时显现。
const landmarks = game();
landmarks.S.commander = 'yan';
landmarks.genUpper(); landmarks.S.layer = 'upper'; landmarks.tipLayerSync();
const tower = landmarks.S.upper.islands[landmarks.S.upper.watchtowerId];
if (!tower || tower.type !== 'watchtower' || !landmarks.tipProgressLines()[0].includes('安全港 0/3'))
  throw new Error('watchtower landmark guidance regression');
landmarks.genLower(); landmarks.S.layer = 'lower'; landmarks.S.lower.rage = 69; landmarks.tipLayerSync();
if (!landmarks.tipProgressLines()[0].includes('69/70')) throw new Error('vein threshold guidance regression');
landmarks.S.lower.rage = 70; landmarks.tipCheck();
if (!landmarks.S.lower.veinRevealShown || !landmarks.tipProgressLines()[0].includes('投影已显现'))
  throw new Error('vein reveal guidance regression');
console.log('攻城地标：巡天台条件追踪；地脉 70 怨气显现并持续指引裂渊聚廊');

// 16) 随机故事牌组：每局两主题、卡片选择落到现有资源，旗标能修改既有规则与战力预估。
const story = game();
story.S.commander = 'xuan';
story.S.day = 3;
story.S.wood = 20;
story.S.story.themes = ['debt', 'community'];
story.S.story.deck.mid = ['ledger'];
story.S.story.seen = {};
story.S.story.counts = { mid: 0, upper: 0, lower: 0, final: 0 };
const storyRoom = story.room(story.S.player.x, story.S.player.y);
const lifeBeforeStory = storyRoom.life;
if (!story.storyStep('mid', 'test', true)) throw new Error('story entity did not stage');
if (!story.S.story.pending || story.S.story.pending.id !== 'ledger'
  || !story.storyActionInfo() || !story.storyActionInfo().label.includes('旧国账簿'))
  throw new Error('story entity/action regression');
const eventCountBeforeStory = story.S.eventCount || 0;
story.setRandom(() => 0);
story.dailyWorldEvent();
if ((story.S.eventCount || 0) !== eventCountBeforeStory || story.doc.getElementById('travel-event'))
  throw new Error('pending story did not suppress daily event');
if (!story.storyOpenPending()) throw new Error('story entity did not open');
if (story.storyOpenPending()) throw new Error('opened story entity reopened before resolution');
const storyButtons = story.doc.querySelectorAll('#tev-btns button');
if (storyButtons.length !== 2 || !story.doc.getElementById('travel-event').textContent.includes('旧国账簿'))
  throw new Error('story card content regression');
storyButtons[0].onclick();
if (story.S.wood !== 14 || storyRoom.life !== Math.min(story.CONFIG.LIFE_MAX, lifeBeforeStory + 15)
  || story.S.story.tone.mercy !== 1 || story.S.story.pending || !story.storyEpilogue())
  throw new Error('story choice effect regression');
story.S.story.flags.amnesty = true;
if (story.surrenderGarrisonLimit() !== 100) throw new Error('story amnesty garrison cap regression');
story.S.story.flags.royalFirstBattle = false;
const normalPower = story.previewBattle(10, 'sword').playerPower;
story.S.story.flags.royalFirstBattle = true;
const sealPower = story.previewBattle(10, 'sword').playerPower;
if (sealPower <= normalPower || Math.abs(sealPower / normalPower - 1.15) > 0.03)
  throw new Error('story seal battle preview regression');
console.log(`随机故事：双主题牌组；选择写入资源与结局回响；宽赦将劝降驻军上限提至${story.surrenderGarrisonLimit()}；印玺战力 ${normalPower}→${sealPower}`);

// 17) 本轮交互收口：炸弹调价、下层悬停预估、上下层 Enter 确认与空间离散落点。
const interaction = game();
const bombOffer = interaction.shopOffers(interaction.room(interaction.S.player.x, interaction.S.player.y))
  .find(o => o.key === 'bomb');
if (!bombOffer || bombOffer.price !== 12) throw new Error('bomb price regression');

interaction.genUpper(); interaction.S.layer = 'upper'; interaction.S.ap = 9;
const IU = interaction.S.upper, fromIsl = interaction.skyIsl(IU.playerIsl);
const targetIsl = IU.islands.find(i => i.id !== IU.playerIsl && i.type !== 'watchtower');
fromIsl.x = 5; fromIsl.y = 5; fromIsl.ferry = 'alive';
IU.enemies = []; // 本用例验证方向键确认，避免随机浮岛敌军导致上层战败后无法筑路。
targetIsl.x = 6; targetIsl.y = 5; targetIsl.ferry = 'alive';
for (const q of IU.islands) if (q !== fromIsl && q !== targetIsl) { q.x = -20 - q.id; q.y = -20; }
const beforeIsl = IU.playerIsl;
interaction.keyMoveGraph('e');
if (IU.playerIsl !== beforeIsl || IU.keyTarget !== targetIsl.id)
  throw new Error('upper keyboard select-before-confirm regression');
interaction.confirmGraphSelection();
if (IU.playerIsl !== targetIsl.id) throw new Error('upper Enter confirm regression');

interaction.genLower(); interaction.S.layer = 'lower'; interaction.S.ap = 9;
const IL = interaction.S.lower, lowerFrom = interaction.lowerPlat(IL.plat);
let lowerTarget = IL.platforms.find(q => q.id !== IL.plat && interaction.lowerConnected(IL.plat, q.id));
if (!lowerTarget) throw new Error('lower connected target missing');
lowerTarget.tribe = 10; lowerTarget.reward = 5; lowerTarget.tribeKind = 0;
if (!interaction.tipLinesLower(lowerTarget).join('').includes('预计'))
  throw new Error('lower reachable hover forecast regression');
const snaps = ['n','ne','e','se','s','sw','w','nw'].map(d => interaction.spaceMoveSnap(IL.plat, d).join(','));
if (new Set(snaps).size !== 8) throw new Error('space move snap regression');

let buildTarget = IL.platforms.find(q => q.id !== IL.plat && !interaction.lowerConnected(IL.plat, q.id)
  && !IL.edges.some(e => (e.a === IL.plat && e.b === q.id) || (e.b === IL.plat && e.a === q.id)));
if (!buildTarget) throw new Error('lower build target missing');
for (const q of IL.platforms) if (q !== lowerFrom && q !== buildTarget) { q.x = -30 - q.id; q.y = -30; }
buildTarget.x = lowerFrom.x + 2; buildTarget.y = lowerFrom.y;
interaction.S.pendingCell = 'space-build'; interaction.S.spaceSel = { plat: null, edge: buildTarget.id, pos: null };
interaction.confirmGraphSelection();
if (interaction.lowerBfs(IL.plat)[buildTarget.id] === undefined || interaction.S.pendingCell)
  throw new Error('space build Enter confirm regression');
console.log('交互收口: 炸弹12木；可达下层战斗悬停预估；上层方向键仅选择、Enter确认；徙台鼠标自由落点与键盘八向快捷、筑路确认通过');

const midKeyboard = game();
const mk = midKeyboard.S, mp = mk.player;
const mdir = mp.x < midKeyboard.CONFIG.W - 1 ? 'e' : 'w';
const mx = mp.x + (mdir === 'e' ? 1 : -1), my = mp.y;
const mr = midKeyboard.room(mx, my);
mr.collapsed = false; mr.life = 100; mr.base = false;
midKeyboard.setEdge(mp.x, mp.y, mx, my, true);
mk.enemies = [{ id: 9901, x: mx, y: my, size: 1, type: 'sword', guard: false }];
mk.ap = 3;
const beforeMidAp = mk.ap;
midKeyboard.keyMove(mdir, false);
if (mp.x === mx || !mk.midKeyTarget || mk.ap !== beforeMidAp)
  throw new Error('middle keyboard combat must preview before moving');
const midHint = midKeyboard.doc.getElementById('edge-hint').textContent;
if (!midHint.includes('预计') || !midHint.includes('Enter 确认进军'))
  throw new Error('middle keyboard combat forecast hint regression');
midKeyboard.confirmGraphSelection();
if (mp.x !== mx || mp.y !== my || mk.midKeyTarget || mk.ap !== beforeMidAp - 1)
  throw new Error('middle keyboard Enter combat confirm regression');
console.log('纯键盘战斗: 中层遇敌先预览胜负与伤亡，Enter 后才消耗行动点并进军');

// 终局定位只能使用公开目标或已经探索的情报，不能借摘要定位隐藏资源/地脉。
const campaignPrivacy = game();
campaignPrivacy.resetGameState(0);
const cp = campaignPrivacy.S;
cp.commander = 'yan'; cp.campaignRoute = 'engineering'; cp.bombs = 0; cp.siegeRams = [];
cp.rooms.forEach(rm => { rm.resource = false; rm.shop = false; });
cp.explored.clear();
const hiddenResource = cp.rooms.find(rm => !rm.base && !rm.collapsed);
hiddenResource.resource = true;
const campaignState = () => campaignPrivacy.doc.defaultView.eval('campaignRouteState(situationCards())');
if (campaignState().target) throw new Error('campaign route leaked unexplored resource');
cp.explored.add(campaignPrivacy.doc.defaultView.eval(`idx(${hiddenResource.x},${hiddenResource.y})`));
const resourceTarget = campaignState().target;
if (!resourceTarget || resourceTarget.x !== hiddenResource.x || resourceTarget.y !== hiddenResource.y)
  throw new Error('campaign route failed to locate explored resource');
campaignPrivacy.genLower(); cp.layer = 'lower'; cp.campaignRoute = 'earth';
cp.lower.rage = 69; cp.lower.veinStoryRevealed = false;
if (campaignState().target) throw new Error('campaign route leaked hidden royal vein');
cp.lower.rage = 70;
const veinTarget = campaignState().target;
if (!veinTarget || veinTarget.layer !== 'lower' || veinTarget.id !== cp.lower.royalVein)
  throw new Error('campaign route failed to locate revealed royal vein');
console.log('终局情报边界：隐藏资源/未显现地脉不能定位，已探索/已显现目标可以定位');

// 回声补魂受新增上限限制；已有超额怨魂不倒扣，也不能继续领取补魂。
for (const army of [60, 90]) {
  const trialForecast = game();
  trialForecast.resetGameState(0);
  trialForecast.S.commander = 'yan';
  trialForecast.genLower(); trialForecast.S.layer = 'lower'; trialForecast.S.ap = 3;
  const L = trialForecast.S.lower;
  L.army = army; L.rage = 50;
  L.platforms[L.plat].echo = true;
  L.platforms[L.plat].tribe = 0;
  const beforeCap = trialForecast.doc.defaultView.eval('soulCap()');
  const forecast = trialForecast.doc.defaultView.eval("lowerActionForecast('trial')");
  if (!forecast.preview.won) throw new Error('trial forecast fixture must win');
  trialForecast.doAction('trial');
  if (L.army !== forecast.after || trialForecast.doc.defaultView.eval('soulCap()') !== beforeCap + 10)
    throw new Error(`trial post-reward forecast mismatch: army=${army}, predicted=${forecast.after}, actual=${L.army}`);
}
console.log('回声奖励预估：新增上限后的补魂与已有超额怨魂均匹配实际结算');

// 带出预报和实际整编必须守恒，尤其是各兵种同时四舍五入的小批次。
const carryConservation = game();
for (const takeout of [0, 1, 5, 10, 15, 25]) {
  carryConservation.resetGameState(0);
  const S = carryConservation.S;
  S.commander = 'yan'; S.enemies = [];
  carryConservation.doc.defaultView.eval('enterAbyss()');
  S.lower.conquered = takeout * 2; S.lower.rage = 50;
  const before = { sword: S.player.sword, shield: S.player.shield, dragoon: S.player.dragoon, bomber: S.player.bomber };
  carryConservation.exitAbyss();
  const gained = Object.keys(before).map(type => S.player[type] - before[type]);
  if (gained.some(n => !Number.isInteger(n) || n < 0) || gained.reduce((sum, n) => sum + n, 0) !== takeout)
    throw new Error(`lower carry must conserve soldiers: expected=${takeout}, gained=${gained}`);
}
console.log('深渊带出守恒：零人、单人、小批次取整与完整比例均不额外生兵');

// 训练只封顶附加航程；到顶后攻防仍成长，普通远航不能替代安全港。
const boundedRange = game();
boundedRange.resetGameState(0);
boundedRange.genUpper(); boundedRange.S.layer = 'upper';
boundedRange.S.ap = 24;
const rangeStart = { atk: boundedRange.S.player.atk, def: boundedRange.S.player.def };
for (let i = 0; i < 24; i++) boundedRange.doAction(i % 2 ? 'train-def' : 'train-atk');
if (boundedRange.S.upper.rangeBonus !== 3 || boundedRange.S.ap !== 0
  || boundedRange.S.player.atk !== rangeStart.atk + 12 || boundedRange.S.player.def !== rangeStart.def + 12
  || boundedRange.ferryCost(6) !== 0 || boundedRange.ferryCost(6.1) !== 1
  || boundedRange.ferryCost(12) !== 3 || boundedRange.ferryCost(12.1) !== null
  || boundedRange.ferryCost(20, { assimilated: true }, { assimilated: true }) !== 0)
  throw new Error('training range cap lost progression or safe-port advantage');
boundedRange.S.upper.rangeBonus = 2.9; boundedRange.S.ap = 1;
boundedRange.doAction('train-def');
if (boundedRange.S.upper.rangeBonus !== 3) throw new Error('training range crossed cap at fractional boundary');
const oldRangeSave = { ...boundedRange.S, upper: { ...boundedRange.S.upper, rangeBonus: 22.75 } };
const savedAttack = boundedRange.S.player.atk;
if (!boundedRange.loadState(oldRangeSave) || boundedRange.S.upper.rangeBonus !== 3
  || boundedRange.S.player.atk !== savedAttack || boundedRange.ferryCost(6.1) !== 1)
  throw new Error('old upper save kept unlimited free travel or lost attack levels');
console.log('训练航程：封顶、跨线、攻防继续成长、远航付费与旧档恢复通过');

// 夺箭楼应比直接承受箭雨少损兵；首次夺取生效，不能重复扣费或交战。
for (const garrison of [75, 150]) {
  const arrowRaid = game(), S = arrowRaid.S;
  arrowRaid.resetGameState(0);
  S.commander = 'xuan'; S.garrison = garrison; S.enemies = []; S.goldWalls = {};
  Object.assign(S.player, { sword: 40, shield: 20, dragoon: 0, bomber: 0, xbow: 0, atk: 0, def: 0 });
  const adj = Object.values(arrowRaid.doc.defaultView.eval('DIRS'))
    .map(([dx, dy]) => [S.basePos.x + dx, S.basePos.y + dy])
    .find(([x, y]) => x >= 0 && x < arrowRaid.CONFIG.W && y >= 0 && y < arrowRaid.CONFIG.H);
  [S.player.x, S.player.y] = adj;
  arrowRaid.setEdge(adj[0], adj[1], S.basePos.x, S.basePos.y, true);
  const volley = arrowRaid.baseWallStat().volley, before = arrowRaid.armyTotal();
  arrowRaid.doAction('siege-arrow');
  const loss = before - arrowRaid.armyTotal();
  if (!S.siegeArrowDisabled || S.ap !== 2 || loss >= volley || arrowRaid.baseWallStat().volley !== 0)
    throw new Error(`arrow tower still costs more than arrow rain: garrison=${garrison}, loss=${loss}, volley=${volley}`);
  arrowRaid.doAction('siege-arrow');
  if (S.ap !== 2 || arrowRaid.armyTotal() !== before - loss) throw new Error('arrow tower repeated raid charged again');
  console.log(`箭楼对照：驻军${garrison}，夺楼损${loss}人 < 箭雨${volley}人`);
}

// 通过巡天台真实抉择开门，验证削军下限与永久破口；不能因旧侧门重复削军。
for (const garrison of [75, 32, 20]) {
  const gateReward = game(), S = gateReward.S;
  gateReward.resetGameState(0);
  gateReward.genUpper(); S.layer = 'upper'; S.garrison = garrison; S.ap = 3;
  Object.assign(S.player, { sword: 300, shield: 100 });
  const U = S.upper, watch = U.islands.find(i => i.id === U.watchtowerId);
  U.playerIsl = watch.id;
  U.islands.slice(0, 3).forEach(i => { i.assimilated = true; });
  gateReward.upperAction('infiltrate');
  gateReward.doc.querySelectorAll('#tev-btns button')[1].click();
  gateReward.doc.querySelector('#tev-btns button').click();
  const expected = garrison - Math.min(5, Math.max(0, garrison - 30));
  if (S.garrison !== expected || !S.siegeSideGate || S.goldWalls[S.siegeSideGate.key]
    || !S.brokenEdges.has(S.siegeSideGate.key) || S.siegeArrowDisabled)
    throw new Error(`side gate reward boundary failed: initial=${garrison}, after=${S.garrison}`);
  const gateSave = { ...S, upper: { ...U } };
  if (!gateReward.loadState(gateSave) || S.garrison !== expected) throw new Error('side gate reward repeated on load');
  S.ap = 3;
  gateReward.upperAction('infiltrate');
  if (S.garrison !== expected || S.ap !== 3) throw new Error('completed watchtower rewarded again');
}
console.log('巡天台侧门奖励：真实开门削军、驻军下限、永久破口、旧档不重复奖励通过');

// 分目标代价：设施最低10，王庭最低20；失败前置和取消不占突袭机会。
function earthCostFixture(conquered) {
  const P = game(), S = P.S;
  P.resetGameState(0);
  P.genLower(); S.layer = 'lower'; S.commander = 'xuan';
  Object.assign(S.player, { sword: 100, shield: 40 });
  Object.assign(S.lower, { rage: 70, conquered, veinLinked: true, veinNode: S.lower.plat });
  return P;
}
const facilityShort = earthCostFixture(9);
facilityShort.doc.defaultView.eval("earthSiegeFromAbyss('arsenal')");
if (facilityShort.UI.lower.can('earth-siege') || facilityShort.S.lower.conquered !== 9
  || facilityShort.S.lower.underpassUsed || facilityShort.S.lower.rage !== 70)
  throw new Error('insufficient facility sacrifice changed state');
const earthChoice = earthCostFixture(10);
earthChoice.doAction('earth-siege');
const earthChoiceButtons = earthChoice.doc.querySelectorAll('#tev-btns button');
if (!earthChoiceButtons[0].disabled || earthChoiceButtons[1].disabled)
  throw new Error('earth siege did not distinguish affordable facility from unaffordable assault');
earthChoiceButtons[0].click();
if (!earthChoice.doc.querySelector('#travel-event') || earthChoice.S.lower.underpassUsed)
  throw new Error('disabled earth assault accepted');
earthChoiceButtons[earthChoiceButtons.length - 1].click();
if (earthChoice.doc.querySelector('#travel-event') || earthChoice.S.lower.conquered !== 10
  || earthChoice.S.lower.rage !== 70 || earthChoice.S.lower.underpassUsed)
  throw new Error('cancelled earth siege charged resources');
earthChoice.doc.defaultView.eval("earthSiegeFromAbyss('arsenal')");
if (earthChoice.S.lower.conquered !== 0 || earthChoice.S.lower.rage !== 75
  || !earthChoice.S.lower.underpassUsed || earthChoice.S.arsenalActive || earthChoice.S.over)
  throw new Error('earth facility did not pay 10 and preserve nonterminal outcome');
earthChoice.S.lower.conquered = 30;
earthChoice.doc.defaultView.eval("earthSiegeFromAbyss('arrow')");
if (earthChoice.S.lower.conquered !== 30 || earthChoice.S.siegeArrowDisabled)
  throw new Error('earth facility allowed a second raid this expedition');
const assaultShort = earthCostFixture(19);
assaultShort.doc.defaultView.eval("earthSiegeFromAbyss('assault')");
if (assaultShort.S.lower.conquered !== 19 || assaultShort.S.lower.underpassUsed || assaultShort.S.lower.rage !== 70)
  throw new Error('earth assault accepted fewer than 20');
assaultShort.S.siegeArrowDisabled = true; assaultShort.S.arsenalActive = false;
if (assaultShort.UI.lower.can('earth-siege')) throw new Error('finished facilities left false affordable raid');
assaultShort.S.lower.conquered = 20; assaultShort.S.garrison = 1;
assaultShort.doc.defaultView.eval("earthSiegeFromAbyss('assault')");
if (assaultShort.S.lower.conquered !== 0 || !assaultShort.S.over || assaultShort.S.garrison !== 0)
  throw new Error('earth assault full sacrifice no longer reaches ending');
console.log('地脉分价：设施10／王庭20、缺口灰显、取消免费、设施非终局与本趟一次通过');
const raidGuide = earthCostFixture(26);
const raidState = () => raidGuide.doc.defaultView.eval('campaignRouteState(situationCards())');
raidGuide.S.campaignRoute = 'earth';
Object.assign(raidGuide.S.player, { sword: 30, shield: 0 });
raidGuide.S.garrison = 75;
if (!raidState().next.includes('预计战败') || raidState().next.includes('直取王庭'))
  throw new Error('earth guidance recommended a losing attack');
raidGuide.S.garrison = 1;
if (!raidState().next.includes('预计胜利')) throw new Error('earth guidance missed a winning attack');
raidGuide.doc.defaultView.eval("earthSiegeFromAbyss('arrow')");
Object.assign(raidGuide.S, { layer: 'mid', lower: null, tunnelsUsed: 1 });
const returned = raidState();
if (!returned.current.includes('箭楼') || !returned.next.includes('地面总攻') || returned.target.layer !== 'mid')
  throw new Error('earth guidance lost tower progress on return');

// 同一支边界兵力下，调整加成必须同时改变预报与实际王庭胜负。
for (const bonus of [0, 0.1, 0.2]) {
  const g = earthCostFixture(20), s = g.S;
  g.CONFIG.EARTH_ASSAULT_BONUS = bonus;
  s.commander = 'yan'; s.skills = { a: 0, b: 0 }; s.garrison = 75;
  Object.assign(s.player, { sword: 60, shield: 0, dragoon: 0, bomber: 0, xbow: 0, atk: 0, def: 0 });
  const forecast = g.doc.defaultView.eval("earthSiegeForecast('assault')");
  if (forecast.won !== (bonus > 0)) throw new Error(`earth bonus boundary forecast: ${bonus}`);
  g.doc.defaultView.eval("earthSiegeFromAbyss('assault')");
  if (!s.over || (s.garrison === 0) !== forecast.won || (g.armyTotal() > 0) !== forecast.won
    || s.lower.conquered !== 0 || !s.lower.underpassUsed)
    throw new Error(`earth bonus forecast/battle divergence: ${bonus}`);
}
console.log('地脉加成边界：同军力在0与10%/20%下胜负变化，预报和真实战斗一致，献兵不变');

// 降低设施代价不改变败战后果：设施残部撤回，王庭全歼终局，代价均不退。
const failedFacility = earthCostFixture(10);
failedFacility.S.garrison = 150;
Object.assign(failedFacility.S.player, { sword: 6, shield: 4 });
failedFacility.doc.defaultView.eval("earthSiegeFromAbyss('arsenal')");
if (failedFacility.S.over || !failedFacility.S.arsenalActive || failedFacility.armyTotal() <= 0
  || failedFacility.armyTotal() >= 10 || failedFacility.S.lower.conquered !== 0
  || failedFacility.S.lower.rage !== 75 || !failedFacility.S.lower.underpassUsed)
  throw new Error('failed earth facility changed retreat or sacrifice semantics');
const failedAssault = earthCostFixture(20);
failedAssault.S.garrison = 150;
Object.assign(failedAssault.S.player, { sword: 6, shield: 4 });
failedAssault.doc.defaultView.eval("earthSiegeFromAbyss('assault')");
if (!failedAssault.S.over || failedAssault.armyTotal() !== 0 || failedAssault.S.lower.conquered !== 0
  || failedAssault.S.lower.rage !== 75 || !failedAssault.S.lower.underpassUsed)
  throw new Error('failed earth assault stopped being terminal or refunded sacrifice');
console.log('地脉失败代价：设施撤回／王庭终局，牺牲与怨气均不退');

// 连续招募与切层可以发生在同一帧；旧计数动画不得写回中间人数或旧容量。
const armyCounter = game(), counterFrames = [];
armyCounter.resetGameState(0);
armyCounter.S.commander = 'yan'; armyCounter.S.ap = 4;
armyCounter.room(armyCounter.S.player.x, armyCounter.S.player.y).life = 150;
armyCounter.render();
armyCounter.doc.defaultView.requestAnimationFrame = fn => { counterFrames.push(fn); return counterFrames.length; };
armyCounter.doAction('recruit-sword');
armyCounter.doAction('recruit-shield');
for (const frame of counterFrames.splice(0)) frame();
const counterValues = () => armyCounter.doc.querySelector('#st-army').textContent.match(/\d+/g).map(Number);
const settledCounter = counterValues();
if (settledCounter[0] !== armyCounter.armyTotal()
  || settledCounter[1] !== armyCounter.roomCap(armyCounter.room(armyCounter.S.player.x, armyCounter.S.player.y)))
  throw new Error('overlapping recruitment animation left old army or capacity in HUD');
armyCounter.S.ap = 3;
armyCounter.doAction('recruit-sword');
armyCounter.room(armyCounter.S.player.x, armyCounter.S.player.y).tunnel = true;
armyCounter.doAction('use-tunnel');
for (const frame of counterFrames.splice(0)) frame();
const lowerCounter = counterValues();
if (lowerCounter[0] !== armyCounter.S.lower.army || lowerCounter[1] !== armyCounter.S.lower.conquered)
  throw new Error('old middle-layer army animation overwrote lower-layer soul counter');
console.log('兵力计数：连续招募与切层后显示最新人数、容量及怨魂数据');
