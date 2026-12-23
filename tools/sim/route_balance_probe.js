'use strict';

/* Full-information strategy diagnostics, not player win rates or optimal play.
 * All world changes use the shipped action interfaces; S is only configured
 * once for commander selection. Layer objectives and final wins are separate.
 */
const fs = require('fs');
const path = require('path');
const { createGame, hashText, sourceSummary, stableStringify } = require('./balance_harness');
const { createUpperPolicy } = require('./route_upper_policy');
const { createLowerPolicy } = require('./route_lower_policy');

const UPPER_POLICIES = ['sky-training', 'sky-side-gate', 'sky-arrow'];
const LOWER_POLICIES = ['earth-assault', 'earth-arsenal', 'earth-arrow'];
const BLOCKADE_COMBOS = ['blockade-sky-training', 'blockade-lower-wait'];
const SURRENDER_POLICIES = ['surrender', ...BLOCKADE_COMBOS];
const POLICIES = ['assault-bomb', 'assault-ram', 'assault-mixed', 'surrender', 'blockade-assault', ...BLOCKADE_COMBOS, 'retreat', ...UPPER_POLICIES, ...LOWER_POLICIES];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function argsFrom(argv) {
  const options = { seeds: [0, 1, 2, 3, 4, 5, 6, 7], policies: [...POLICIES], maxDays: 36, maxTicks: 600, out: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--seeds') options.seeds = argv[++i].split(',').map(Number);
    else if (argv[i] === '--policies') options.policies = argv[++i].split(',');
    else if (argv[i] === '--max-days') options.maxDays = Number(argv[++i]);
    else if (argv[i] === '--max-ticks') options.maxTicks = Number(argv[++i]);
    else if (argv[i] === '--earth-bonus') {
      const value = argv[++i];
      options.earthBonus = value === undefined || value.trim() === '' ? NaN : Number(value);
    }
    else if (argv[i] === '--out') options.out = argv[++i];
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  if (!options.seeds.length || options.seeds.some(n => !Number.isInteger(n) || n < 0 || n > 0xffffffff)) {
    throw new Error('--seeds must contain unsigned integers');
  }
  if (new Set(options.seeds).size !== options.seeds.length) throw new Error('duplicate seeds');
  if (!options.policies.length || options.policies.some(p => !POLICIES.includes(p))
    || new Set(options.policies).size !== options.policies.length) throw new Error('invalid or duplicate policies');
  validateBudget(options);
  validateEarthBonus(options.earthBonus);
  return options;
}

function validateBudget(options) {
  for (const key of ['maxDays', 'maxTicks']) {
    if (!Number.isSafeInteger(options[key]) || options[key] < 1) throw new Error(`${key} must be a positive integer`);
  }
}

function validateEarthBonus(value) {
  if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 0.2)) {
    throw new Error('earthBonus (--earth-bonus) must be a finite numeric fraction from 0 to 0.2');
  }
}

function createPolicyGame(seed, earthBonus) {
  const game = createGame(seed);
  if (earthBonus !== undefined) game.probe.CONFIG.EARTH_ASSAULT_BONUS = earthBonus;
  return game;
}

function snapshot(P) {
  const S = P.S, U = S.upper, L = S.lower;
  return {
    day: S.day, layer: S.layer, ap: S.ap, buildPts: S.buildPts,
    x: S.player.x, y: S.player.y, army: P.armyTotal(), atk: S.player.atk, def: S.player.def,
    life: S.layer === 'mid' ? P.masterRoom(P.room(S.player.x, S.player.y)).life : null,
    gold: S.gold, wood: S.wood, bombs: S.bombs, ramHits: P.siegeRamDurability(),
    treasures: S.treasures.length, digs: S.resourceDigs, denied: S.supplyDenied, heavyDenied: S.supplyHeavyDenied,
    arrived: S.supplyArrived, garrison: S.garrison, starving: P.isSupplyStarving(), over: S.over,
    starvationNights: S.supplyStarveNights || 0, nextSupplyWave: S.supplyNextWave ?? null,
    upperIsl: U ? U.playerIsl : null, range: U ? U.rangeBonus : null,
    ports: U ? U.islands.filter(i => i.assimilated).length : 0,
    watchDefeated: U ? !!U.islands.find(i => i.id === U.watchtowerId)?.watchDefeated : false,
    lowerPlat: L ? L.plat : null, lowerDay: L ? L.day : null, souls: L ? L.army : null,
    pendingOutsideDays: S.layer === 'lower' && L ? L.outsideDays : 0,
    rage: L ? L.rage : null, tribes: L ? L.conquered : null,
    veinLinked: L ? L.veinLinked : false, earthUsed: L ? L.underpassUsed : false,
    sideGate: S.siegeSideGate ? S.siegeSideGate.key : null,
    arrowDisabled: S.siegeArrowDisabled, arsenalActive: S.arsenalActive,
  };
}

function inGroup(P, x, y) { return P.playerGroup().some(c => c.x === x && c.y === y); }
function adjacentBase(P, x, y) { return Math.abs(x - P.S.basePos.x) + Math.abs(y - P.S.basePos.y) === 1; }

// Path scores penalize enemies; cost is a conservative AP estimate because
// breaking/merging a room can make later movement free. Re-plan after every step.
function route(P, goals) {
  const S = P.S, count = P.CONFIG.W * P.CONFIG.H;
  const d = Array(count).fill(Infinity), prev = Array(count).fill(null), seen = Array(count).fill(false);
  const danger = new Map();
  for (const c of P.playerGroup()) d[P.idx(c.x, c.y)] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < count; i++) if (!seen[i] && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0 || !Number.isFinite(d[u])) break;
    const ux = u % P.CONFIG.W, uy = Math.floor(u / P.CONFIG.W);
    if (goals.some(g => g.x === ux && g.y === uy)) {
      const steps = []; let v = u, cost = 0;
      while (prev[v]) { steps.push(prev[v]); cost += prev[v].breakWall ? 2 : 1; v = prev[v].from; }
      steps.reverse();
      return { steps, cost, score: d[u], goal: { x: ux, y: uy } };
    }
    seen[u] = true;
    for (const [dx, dy] of DIRS) {
      const nx = ux + dx, ny = uy + dy;
      if (!P.inMap(nx, ny)) continue;
      const nr = P.room(nx, ny), v = P.idx(nx, ny);
      if (nr.collapsed || nr.base || P.armyTotal() > P.roomCap(P.masterRoom(nr))) continue;
      const enemies = P.midCombatantsAt(nr);
      if (enemies.length && !danger.has(v)) danger.set(v, !P.previewBattleSequence(enemies, { layer: 'mid', room: nr }).won);
      if (danger.get(v)) continue;
      const open = P.edgeOpen(ux, uy, nx, ny), cost = open ? 1 : 2;
      const weight = cost + Math.min(8, enemies.reduce((sum, e) => sum + e.size, 0) / 5);
      if (d[u] + weight >= d[v]) continue;
      d[v] = d[u] + weight; prev[v] = { from: u, x: nx, y: ny, breakWall: !open };
    }
  }
  return null;
}

function chooseNear(P, predicate) {
  const choices = P.S.rooms.filter(r => !r.collapsed && !r.base && predicate(r));
  const candidates = choices.map(room => ({ room, path: route(P, [room]) })).filter(o => o.path);
  candidates.sort((a, b) => a.path.score - b.path.score || a.room.y - b.room.y || a.room.x - b.room.x);
  return candidates[0] || null;
}

function chooseSafeRoom(P) {
  const S = P.S, enemies = S.enemies.filter(e => e.role !== 'supply');
  const safety = r => Math.min(...enemies.map(e => Math.abs(e.x - r.x) + Math.abs(e.y - r.y)), 99);
  const rooms = S.rooms.filter(r => !r.collapsed && !r.base && P.masterRoom(r).life > 24 && P.armyTotal() <= P.roomCap(r));
  rooms.sort((a, b) => safety(b) - safety(a) || P.masterRoom(b).life - P.masterRoom(a).life);
  for (const room of rooms) {
    const path = route(P, [room]);
    if (path && path.cost <= Math.max(1, S.ap)) return { room, path };
  }
  return null;
}

function modalStep(game, policy) {
  const modal = game.window.document.querySelector('#travel-event');
  if (!modal) return false;
  const buttons = [...modal.querySelectorAll('#tev-btns button')].filter(b => !b.disabled);
  if (!buttons.length) throw new Error('travel event has no enabled choice');
  const title = modal.querySelector('h3').textContent;
  let button = buttons[0];
  if (title === '巡天台密约' && policy === 'sky-side-gate') button = buttons.find(b => b.textContent.includes('指定侧门'));
  if (title === '地脉突袭') {
    const label = { 'earth-assault': '直取王庭', 'earth-arrow': '突袭箭楼', 'earth-arsenal': '突袭军械库' }[policy];
    if (label) button = buttons.find(b => b.textContent.startsWith(label)) || buttons.find(b => b.textContent === '暂不突袭');
  }
  if (!button) throw new Error(`no enabled modal choice for ${policy}: ${title}`);
  button.click();
  return true;
}

function settleModals(game, policy) {
  let count = 0;
  while (count < 8 && modalStep(game, policy)) count++;
  if (game.window.document.querySelector('#travel-event')) throw new Error('travel event did not settle');
  return count;
}

function perform(game, action, target, tally, policy) {
  const P = game.probe, S = P.S, before = snapshot(P);
  if (action === 'move') {
    if (S.pendingCell || S.pendingEdge) game.window.document.dispatchEvent(new game.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    P.onCellClick(target.x, target.y);
  }
  else if (action === 'break' || action === 'break-gold') {
    if (S.pendingEdge !== 'break') P.doAction('break-wall');
    const cell = action === 'break-gold' ? S.basePos : target;
    P.onCellClick(cell.x, cell.y);
  } else if (action === 'bomb-base') { P.doAction('use-bomb'); P.onCellClick(S.basePos.x, S.basePos.y); }
  else if (action === 'sky-move') P.skyMove(target.id);
  else if (action === 'lower-move') P.lowerMove(target.id);
  else if (action === 'lower-fold') {
    if (S.layer !== 'lower' || P.spaceTier(S.lower).key !== 'fold') throw new Error('policy attempted fold outside high-rage tier');
    P.doAction('space'); P.spaceFoldDo(target.id);
  } else if (action === 'use-treasure') P.useTreasure(target.index);
  else if (action === 'end-day') { P.endDay(); if (S.enddayArm) P.endDay(); }
  else {
    if (!action.startsWith('shop-') && !P.UI[S.layer].buttons.some(b => b[0] === action)) throw new Error(`unknown policy action: ${S.layer}/${action}`);
    P.doAction(action);
  }
  const modals = settleModals(game, policy), after = snapshot(P);
  const committed = stableStringify(before) !== stableStringify(after);
  tally.lastAction = { action, target: target || null, before, after, modals };
  if (S.over && S.layer === 'upper') tally.lastAction.upperEnemies = S.upper.enemies.map(e => ({ id: e.id, isl: e.isl, size: e.size, type: e.type }));
  tally.actionCalls++;
  const ledger = committed ? tally.committed : tally.rejected;
  ledger[action] = (ledger[action] || 0) + 1;
  if (action !== 'end-day') tally.costs.netAPSpent += Math.max(0, before.ap - after.ap);
  else tally.costs.unusedAPAtNight += before.ap;
  tally.costs.goldSpent += Math.max(0, before.gold - after.gold);
  tally.costs.woodSpent += Math.max(0, before.wood - after.wood);
  tally.costs.netRegularLoss += Math.max(0, before.army - after.army);
  if (before.layer === 'lower' && after.layer === 'lower') tally.costs.netSoulLoss += Math.max(0, before.souls - after.souls);
  tally.costs.worldNights += Math.max(0, after.day - before.day);
  if (before.layer === 'upper') tally.costs.upperWorldNights += Math.max(0, after.day - before.day);
  if (before.layer === 'lower') {
    tally.costs.lowerLocalNights += Math.max(0, after.lowerDay - before.lowerDay);
    if (after.layer === 'mid') tally.costs.lowerSettledOutsideNights += Math.max(0, after.day - before.day);
  }
  return { committed, before, after, modals };
}

function moveOne(game, goals, tally, policy) {
  const P = game.probe, pathNow = route(P, goals);
  if (!pathNow) return { status: 'no-route', reason: 'no-capacity-and-combat-safe-mid-path' };
  if (!pathNow.steps.length) {
    const cell = goals.find(r => inGroup(P, r.x, r.y) && (r.x !== P.S.player.x || r.y !== P.S.player.y));
    if (!cell) return { status: 'at-goal' };
    const change = perform(game, 'move', cell, tally, policy);
    return { status: change.committed ? 'progress' : 'rejected', result: change };
  }
  if (P.S.ap <= 0) return { status: 'need-day' };
  const next = pathNow.steps[0], change = perform(game, next.breakWall ? 'break' : 'move', next, tally, policy);
  return { status: change.committed ? 'progress' : 'rejected', next, result: change };
}

function acted(change, reason) { return { status: change.committed ? 'progress' : 'rejected', reason }; }

function improveArmy(game, tally, policy, targetArmy = 66) {
  const P = game.probe, S = P.S, r = P.room(S.player.x, S.player.y), m = P.masterRoom(r), army = P.armyTotal();
  const n = Math.min(P.recruitLimit(), Math.max(0, P.roomCap(r) - army));
  if (army < targetArmy && S.ap >= 2 && n > 0 && P.roomCap(r, m.life - n * P.CONFIG.RECRUIT_LIFE) >= army + n) {
    return acted(perform(game, 'recruit-sword', null, tally, policy), 'recruit-to-siege-strength');
  }
  if (S.ap >= 1 && m.life > P.CONFIG.TRAIN_LIFE && P.roomCap(r, m.life - P.CONFIG.TRAIN_LIFE) >= army) {
    const attack = S.player.sword + S.player.dragoon + S.player.bomber + S.player.xbow;
    return acted(perform(game, attack >= S.player.shield ? 'train-atk' : 'train-def', null, tally, policy), 'train-current-regular-composition');
  }
  const room = chooseNear(P, q => P.masterRoom(q) !== m && P.masterRoom(q).life > 80
    && P.roomCap(q, P.masterRoom(q).life - P.CONFIG.TRAIN_LIFE) >= army);
  if (room) return moveOne(game, [room.room], tally, policy);
  if (S.ap >= 1 && m.life < P.CONFIG.LIFE_MAX && !m.collapsed) return acted(perform(game, 'rest', null, tally, policy), 'repair-for-army-capacity');
  return { status: 'underpowered', reason: 'no-affordable-capacity-safe-army-growth' };
}

function blockadeQualified(P) {
  return P.S.supplyDenied >= P.CONFIG.SURRENDER_SUPPLY_NEED && P.S.supplyHeavyDenied >= 1;
}

function surrenderStep(game, tally, policy, milestone) {
  const P = game.probe, S = P.S;
  if (blockadeQualified(P)) {
    milestone('supplyCondition');
    const goals = S.rooms.filter(r => !r.base && !r.collapsed && adjacentBase(P, r.x, r.y));
    const ready = P.surrenderReady();
    if (ready) {
      if (P.UI.mid.can('siege-surrender')) return acted(perform(game, 'siege-surrender', null, tally, policy));
      if (goals.some(r => inGroup(P, r.x, r.y)) && S.ap < 1) return { status: 'need-day', reason: 'surrender-needs-one-ap' };
      return moveOne(game, goals, tally, policy);
    }
    if (P.isSupplyStarving()) {
      const safe = chooseSafeRoom(P);
      if (safe && safe.path.steps.length) return moveOne(game, [safe.room], tally, policy);
      if (S.ap > 0 && (P.armyTotal() < 46 || S.player.atk + S.player.def < 4)) return improveArmy(game, tally, policy, 46);
      return { status: 'need-day', reason: 'waiting-native-surrender-readiness-under-active-starvation' };
    }
  }
  const candidates = [];
  for (const e of S.enemies.filter(e => e.role === 'supply')) {
    if (e.heavy && P.supplyGateOpen(e) && S.buildPts > 0) {
      const pathNow = route(P, [e.gate]);
      if (pathNow) candidates.push({ enemy: e, goal: e.gate, path: pathNow, gate: true,
        score: pathNow.score - (S.supplyHeavyDenied < 1 ? 8 : 2) });
    }
    const preview = P.previewBattleSequence(P.midCombatantsAt(P.room(e.x, e.y)), { layer: 'mid', room: P.room(e.x, e.y) });
    const pathNow = preview.won && preview.afterHeadcount >= P.armyTotal() * 0.65 ? route(P, [e]) : null;
    if (pathNow) candidates.push({ enemy: e, goal: e, path: pathNow, gate: false,
      score: pathNow.score + (e.heavy && S.supplyHeavyDenied < 1 ? -4 : 0) });
  }
  candidates.sort((a, b) => a.score - b.score || a.enemy.id - b.enemy.id);
  const target = candidates[0];
  if (target) {
    if (target.gate && inGroup(P, target.goal.x, target.goal.y)) {
      const before = S.supplyDenied;
      const change = perform(game, 'supply-blockade', null, tally, policy);
      if (S.supplyDenied > before) { milestone('firstBlockade'); const offer = tally.gateOffers.find(o => o.id === target.enemy.id); if (offer) offer.intercepted = true; }
      return acted(change);
    }
    const before = S.supplyDenied;
    const step = moveOne(game, [target.goal], tally, policy);
    if (S.supplyDenied > before) milestone(target.enemy.heavy ? 'heavyCombatIntercept' : 'ordinaryIntercept');
    if (step.status !== 'at-goal') return step;
  }
  const safe = chooseSafeRoom(P);
  if (safe && safe.path.steps.length) return moveOne(game, [safe.room], tally, policy);
  if (S.ap > 0 && (P.armyTotal() < 46 || S.player.atk + S.player.def < 4)) return improveArmy(game, tally, policy, 46);
  return { status: 'need-day', reason: 'no-currently-reachable-affordable-supply-intercept' };
}

function assaultStep(game, policy, tally, milestone, flags) {
  const P = game.probe, S = P.S;
  const sideOnly = policy === 'sky-side-gate';
  const goals = S.rooms.filter(r => !r.base && !r.collapsed && adjacentBase(P, r.x, r.y)
    && (!sideOnly || S.siegeSideGate && P.edgeKey(r.x, r.y, S.basePos.x, S.basePos.y) === S.siegeSideGate.key));
  const wantsBombs = policy !== 'assault-ram';
  const wantsRam = policy === 'assault-ram' || policy === 'assault-mixed';
  const shop = wantsBombs && !sideOnly && S.bombs < (policy === 'assault-mixed' ? 2 : 3) && S.wood >= 12 && S.day < 12
    ? chooseNear(P, r => r.shop && r.shopStock && r.shopStock.bomb > 0) : null;
  if (shop && shop.path.cost <= 9) {
    if (shop.path.steps.length || S.player.x !== shop.room.x || S.player.y !== shop.room.y) return moveOne(game, [shop.room], tally, policy);
    return acted(perform(game, 'shop-bomb', null, tally, policy));
  }
  const wallCost = Math.min(...Object.values(S.goldWalls));
  if (wantsRam && !sideOnly && !P.baseSiegeAccess() && P.siegeRamDurability() < wallCost && S.wood >= 8 && wallCost === 3) {
    const smith = chooseNear(P, r => r.shop && r.shopStock?.ram > 0);
    if (smith && smith.path.cost <= 9) {
      if (smith.path.steps.length || !inGroup(P, smith.room.x, smith.room.y)) return moveOne(game, [smith.room], tally, policy);
      return acted(perform(game, 'shop-ram', null, tally, policy));
    }
  }
  if (wantsRam && !tally.goldHitTrace.length && P.siegeRamDurability() < wallCost && S.resourceDigs < 3 && S.day < 12) {
    const resource = chooseNear(P, r => r.resource);
    if (resource && resource.path.cost <= 8) {
      if (resource.path.steps.length || !inGroup(P, resource.room.x, resource.room.y)) return moveOne(game, [resource.room], tally, policy);
      return acted(perform(game, 'dig', null, tally, policy));
    }
  }
  if (!goals.some(r => inGroup(P, r.x, r.y))) return moveOne(game, goals, tally, policy);
  milestone('baseApproach');
  const edgeCells = goals.filter(r => inGroup(P, r.x, r.y));
  const entry = edgeCells.find(r => P.edgeOpen(r.x, r.y, S.basePos.x, S.basePos.y)) || edgeCells[0];
  if (S.player.x !== entry.x || S.player.y !== entry.y) return acted(perform(game, 'move', entry, tally, policy));
  if (S.ap < 1) return { status: 'need-day' };
  if (!P.baseSiegeAccess()) {
    if (wantsBombs && S.bombs > 0) return acted(perform(game, 'bomb-base', null, tally, policy));
    if (P.siegeRamDurability() > 0) {
      const wallsBefore = { ...S.goldWalls }, change = perform(game, 'break-gold', null, tally, policy);
      tally.goldHitTrace.push({ day: S.day, player: [S.player.x, S.player.y], before: wallsBefore, after: { ...S.goldWalls } });
      return acted(change);
    }
    return { status: 'no-entry-tool' };
  }
  milestone('breach');
  if (wantsBombs && S.bombs > 0 && !flags.bombIneffective) {
    const change = perform(game, 'bomb-base', null, tally, policy);
    if (change.after.bombs === change.before.bombs) flags.bombIneffective = true;
    return acted(change);
  }
  const forecast = P.previewBattle(S.garrison, S.garrisonType || 'shield', {
    layer: 'mid', room: P.room(S.basePos.x, S.basePos.y), fort: true,
    siegeK: P.siegeDefenseK(),
  });
  if (!tally.firstMainBattleForecast) tally.firstMainBattleForecast = {
    won: forecast.won, playerPower: forecast.playerPower, enemyPower: forecast.enemyPower,
    army: P.armyTotal(), arrowDisabled: S.siegeArrowDisabled,
  };
  if (forecast.won && forecast.playerPower >= forecast.enemyPower * (S.siegeArrowDisabled ? 1 : 1.1)) {
    return acted(perform(game, 'move', S.basePos, tally, policy));
  }
  if (!S.siegeArrowDisabled && S.siegeLastActionDay !== S.day && P.armyTotal() >= 45) return acted(perform(game, 'siege-arrow', null, tally, policy));
  if (S.arsenalActive && S.siegeLastActionDay !== S.day && P.armyTotal() >= 45) return acted(perform(game, 'siege-arsenal', null, tally, policy));
  return improveArmy(game, tally, policy);
}

function createBlockadePolicy(game, policy, controls, intercept) {
  const P = game.probe, S = P.S;
  const sky = policy === 'blockade-sky-training';
  const upper = sky ? createUpperPolicy(game, 'sky-training', {
    ...controls, readyToReturn: () => P.surrenderReady() || !P.isSupplyStarving(),
  }) : null;
  const state = {
    entered: false, complete: false, phase: 'intercept-supplies', reason: null,
    qualifiedDay: null, entryDay: null, returnDay: null, attempts: 0,
    localNights: 0, pendingOutsideDays: 0, settledOutsideDays: 0,
    layerController: upper ? upper.state : null,
  };
  let trip = null;
  const result = (status, reason) => {
    state.reason = reason || null;
    return { status, ...(reason ? { reason } : {}) };
  };
  function observeReturn() {
    if (!trip || state.returnDay !== null || S.layer !== 'mid') return;
    state.localNights = Math.max(0, trip.day - 1);
    state.settledOutsideDays = S.day - state.entryDay;
    state.returnDay = S.day;
    controls.milestone('lowerReturned');
    state.complete = state.settledOutsideDays > 0 && state.settledOutsideDays >= state.pendingOutsideDays;
    state.phase = state.complete ? 'complete' : 'returned-without-outside-settlement';
  }
  function step() {
    if (state.complete) return result('route-ready');
    if (state.qualifiedDay === null) {
      if (!blockadeQualified(P)) return intercept();
      state.qualifiedDay = S.day;
      controls.milestone('blockadeQualified');
    }
    if (sky) {
      const out = upper.step();
      state.entered = upper.state.entered;
      state.entryDay = upper.state.entryDay;
      state.attempts = state.entered ? 1 : 0;
      state.complete = upper.state.complete && upper.state.training > 0 && S.layer === 'mid';
      state.returnDay = state.complete ? S.day : null;
      state.phase = upper.state.phase;
      state.reason = out.reason || null;
      return out;
    }
    observeReturn();
    if (state.complete) return result('route-ready');
    if (state.entered && S.layer === 'mid') {
      return result('underpowered', 'lower-trip-returned-without-native-outside-settlement');
    }
    if (!state.entered) {
      state.phase = 'approach-tunnel';
      if (S.tunnelsUsed >= 3) return result('no-route', 'no-native-abyss-entry-remaining');
      if (!P.playerGroup().some(r => r.tunnel)) {
        const tunnel = controls.near(r => r.tunnel);
        if (!tunnel) return result('no-route', 'no-capacity-and-combat-safe-path-to-real-abyss-tunnel');
        const moved = controls.moveMid([tunnel.room]);
        return result(moved.status === 'at-goal' ? 'rejected' : moved.status, moved.reason);
      }
      if (S.ap < 1 && !(S.freeWarp > 0)) return result('need-day', 'abyss-entry-needs-one-ap');
      const change = controls.run('use-tunnel');
      if (S.layer !== 'lower') return result('rejected', 'native-abyss-entry-rejected');
      trip = S.lower;
      state.entered = true;
      state.attempts = 1;
      state.entryDay = S.day;
      state.pendingOutsideDays = trip.outsideDays;
      controls.milestone('lowerEntered');
      state.phase = 'lower-return';
      return result(change.committed ? 'progress' : 'rejected');
    }
    if (S.layer !== 'lower') return result('underpowered', `lower-wait-interrupted:${S.layer}`);
    state.localNights = Math.max(0, trip.day - 1);
    if (state.localNights > 0) controls.milestone('lowerLocalNight');
    state.phase = 'lower-return';
    if (!P.UI.lower.can('exit')) return result('need-day',
      S.ap < 1 ? 'lower-exit-needs-one-ap' : 'native-lower-exit-unavailable');
    const change = controls.run('exit');
    observeReturn();
    return result(state.complete ? 'route-ready' : change.committed ? 'progress' : 'rejected',
      state.complete ? 'real-lower-return-settled-native-outside-nights' : 'native-lower-exit-not-completed');
  }
  return { step, state, observe: observeReturn };
}

function expectedEnding(policy) {
  return policy === 'retreat' ? '全身而退' : SURRENDER_POLICIES.includes(policy) ? '孤城请降'
    : policy === 'earth-assault' ? '黄泉夺门' : policy === 'sky-side-gate' ? '云门复国' : '王国之子';
}

function routeWon(policy, end, controller) {
  if (!end || !end.win) return false;
  if (controller && !controller.state.complete) return false;
  return end.title === expectedEnding(policy);
}

function runPolicy(seed, policy, budget = {}) {
  if (!POLICIES.includes(policy)) throw new Error(`unknown policy: ${policy}`);
  const options = { maxDays: 36, maxTicks: 600, ...budget };
  validateBudget(options);
  validateEarthBonus(options.earthBonus);
  const game = createPolicyGame(seed, options.earthBonus), P = game.probe, S = P.S;
  S.commander = 'yan';
  const tally = { actionCalls: 0, committed: {}, rejected: {}, milestones: {}, milestoneDetails: {}, gateOffers: [], goldHitTrace: [], trace: [],
    costs: { netAPSpent: 0, unusedAPAtNight: 0, goldSpent: 0, woodSpent: 0, netRegularLoss: 0, netSoulLoss: 0,
      worldNights: 0, upperWorldNights: 0, lowerLocalNights: 0, lowerSettledOutsideNights: 0 } };
  const milestone = key => {
    if (tally.milestones[key] !== undefined) return;
    tally.milestones[key] = S.day; tally.milestoneDetails[key] = snapshot(P);
  };
  const observeBlockade = () => {
    if (blockadeQualified(P)) { milestone('blockadeQualified'); milestone('supplyCondition'); }
    if (P.isSupplyStarving()) milestone('starvationActive');
    const nights = S.supplyStarveNights || 0;
    if (nights >= 1) milestone('firstStarvationNight');
    if (P.CONFIG.SURRENDER_BLOCKADE_NIGHTS && nights >= P.CONFIG.SURRENDER_BLOCKADE_NIGHTS) milestone('starvationNightsReady');
    if (P.surrenderReady()) milestone('nativeSurrenderReady');
  };
  const controls = { run: (action, target) => perform(game, action, target, tally, policy),
    moveMid: goals => moveOne(game, goals, tally, policy), near: predicate => chooseNear(P, predicate),
    milestone, safeMid: () => chooseSafeRoom(P), budget: options };
  const controller = UPPER_POLICIES.includes(policy) ? createUpperPolicy(game, policy, controls)
    : LOWER_POLICIES.includes(policy) ? createLowerPolicy(game, policy, controls)
      : BLOCKADE_COMBOS.includes(policy) ? createBlockadePolicy(game, policy, controls,
        () => surrenderStep(game, tally, policy, milestone)) : null;
  const initial = snapshot(P), flags = { bombIneffective: false };
  let stalls = 0, ticks = 0, lastStep = null;
  try {
    for (; ticks < options.maxTicks && !S.over && S.day <= options.maxDays; ticks++) {
      settleModals(game, policy);
      observeBlockade();
      if (S.layer === 'mid' && (SURRENDER_POLICIES.includes(policy) || policy === 'blockade-assault')) for (const e of S.enemies.filter(e => e.role === 'supply' && e.gate && e.heavy)) {
        if (tally.gateOffers.some(o => o.id === e.id)) continue;
        const pathNow = route(P, [e.gate]);
        tally.gateOffers.push({ id: e.id, day: S.day, x: e.gate.x, y: e.gate.y, loading: e.loading || 0,
          routeCost: pathNow ? pathNow.cost : null, routeScore: pathNow ? pathNow.score : null, army: P.armyTotal(), intercepted: false });
      }
      let step = null;
      const assaulting = policy.startsWith('assault') || controller && controller.state.complete && !SURRENDER_POLICIES.includes(policy);
      const prepared = P.armyTotal() >= (assaulting ? 66 : 46) || S.day >= (assaulting ? 10 : 4);
      if (S.layer === 'lower' && policy !== 'blockade-lower-wait' && (!LOWER_POLICIES.includes(policy) || controller.state.complete)) {
        step = acted(controls.run('exit'), 'real-backtrack-return-to-mid');
      } else if (S.layer === 'mid' && !prepared && (!controller || !controller.state.entered)
        && S.ap >= 2 && P.armyTotal() < P.roomCap(P.room(S.player.x, S.player.y))) {
        const action = assaulting || S.player.sword <= S.player.shield ? 'recruit-sword' : 'recruit-shield';
        const change = controls.run(action);
        if (change.after.army > change.before.army) milestone('firstRecruit');
        step = acted(change);
      } else if (controller && !controller.state.complete) step = controller.step();
      else if (SURRENDER_POLICIES.includes(policy) || policy === 'blockade-assault' && !blockadeQualified(P)) {
        step = surrenderStep(game, tally, policy, milestone);
      }
      else if (policy === 'retreat') {
        if (S.retreatPlan) milestone('retreatMarked');
        if (S.retreat) milestone('retreatOpen');
        const target = S.retreat || S.retreatPlan;
        if (target && S.day >= 22) {
          step = inGroup(P, target.x, target.y) && S.retreat ? acted(controls.run('retreat')) : controls.moveMid([target]);
        } else {
          const safe = controls.safeMid();
          step = safe && safe.path.steps.length ? controls.moveMid([safe.room]) : { status: 'need-day', reason: 'hold-safest-reachable-room' };
        }
      } else {
        if (policy === 'assault-mixed' && S.buildPts > 0 && S.enemies.some(e => e.role === 'supply' && e.gate && inGroup(P, e.gate.x, e.gate.y))) {
          step = acted(controls.run('supply-blockade'));
        } else step = assaultStep(game, policy, tally, milestone, flags);
      }
      lastStep = step;
      if (step.status !== 'progress' && step.status !== 'route-ready' && !S.over) {
        if (!['need-day', 'at-goal'].includes(step.status)) tally.rejected[`step:${step.status}`] = (tally.rejected[`step:${step.status}`] || 0) + 1;
        const beforeDay = S.day, beforeLowerDay = S.lower && S.lower.day;
        controls.run('end-day');
        if (!S.over && S.day === beforeDay && (S.lower && S.lower.day) === beforeLowerDay) stalls++; else stalls = 0;
      }
      if (controller && controller.observe) controller.observe();
      observeBlockade();
      if (ticks % 10 === 0 || S.over) tally.trace.push({ tick: ticks, ...snapshot(P), phase: controller ? controller.state.complete ? 'mid-cashout' : controller.state.phase : policy, step: step.status, reason: step.reason || null });
      if (stalls >= 3) break;
    }
    const end = P.endRecord(), base = S.basePos;
    const forecast = P.previewBattle(S.garrison, S.garrisonType || 'shield', { layer: 'mid', room: P.room(base.x, base.y), fort: true,
      siegeK: P.siegeDefenseK() });
    return { seed, policy, expectedEnding: expectedEnding(policy), earthBonus: P.CONFIG.EARTH_ASSAULT_BONUS, rulesetHash: sourceSummary(P).rulesetHash,
      end, terminal: !!S.over, won: !!(end && end.win), routeWon: routeWon(policy, end, controller),
      routeGoalCompleted: controller ? controller.state.complete : routeWon(policy, end, null),
      withinBudget: S.day <= options.maxDays && ticks <= options.maxTicks,
      winType: end ? end.title : null, day: S.day, layer: S.layer, ticks, initial, final: snapshot(P), budget: options,
      stopReason: S.over ? 'ending' : stalls >= 3 ? 'stalled' : S.day > options.maxDays ? 'day-limit' : 'step-limit',
      controller: controller ? controller.state : null,
      diagnostics: { lastStep, reachedBase: !!tally.milestones.baseApproach,
        baseEdgeOpen: P.playerGroup().some(c => adjacentBase(P, c.x, c.y) && P.edgeOpen(c.x, c.y, base.x, base.y)),
        finalSiegeForecast: { won: forecast.won, playerPower: forecast.playerPower, enemyPower: forecast.enemyPower, cramped: forecast.cramped } },
      army: P.armyTotal(), wood: S.wood, bombs: S.bombs, ramHits: P.siegeRamDurability(),
      supplyDenied: S.supplyDenied, supplyHeavyDenied: S.supplyHeavyDenied, supplyArrived: S.supplyArrived,
      supplyStarveNights: S.supplyStarveNights || 0, supplyNextWave: S.supplyNextWave ?? null,
      garrison: S.garrison, rngState: S.rng && S.rng.state, ...tally };
  } finally { game.dispose(); }
}

function summarize(records, policies) {
  return policies.map(policy => {
    const rows = records.filter(r => r.policy === policy), wins = rows.filter(r => r.routeWon);
    const days = wins.map(r => r.day).sort((a, b) => a - b), failures = {}, endings = {};
    for (const row of rows) {
      const ending = row.winType || 'unfinished'; endings[ending] = (endings[ending] || 0) + 1;
      if (!row.routeWon) {
        const phase = row.controller ? row.controller.complete ? 'mid-cashout' : row.controller.phase : row.policy;
        const reason = `${phase}/${row.stopReason}`; failures[reason] = (failures[reason] || 0) + 1;
      }
    }
    return { policy, cases: rows.length, routeWins: wins.length, anyWins: rows.filter(r => r.won).length,
      budgetRouteWins: rows.filter(r => r.routeWon && r.withinBudget).length,
      enteredTargetLayer: rows.filter(r => r.milestones.upperEntered !== undefined || r.milestones.lowerEntered !== undefined).length,
      returnedFromTargetLayer: rows.filter(r => r.milestones.upperReturned !== undefined || r.milestones.lowerReturned !== undefined).length,
      routeGoalsCompleted: rows.filter(r => r.routeGoalCompleted).length,
      ordinaryInterceptCases: rows.filter(r => r.supplyDenied > r.supplyHeavyDenied).length,
      winDays: days.length ? { min: days[0], median: (days[Math.floor((days.length - 1) / 2)] + days[Math.floor(days.length / 2)]) / 2, max: days[days.length - 1] } : null,
      endings, failures };
  });
}

function main() {
  const options = argsFrom(process.argv.slice(2)), buildGame = createPolicyGame(options.seeds[0], options.earthBonus);
  const build = sourceSummary(buildGame.probe);
  const profile = { commander: 'yan', startingArmy: buildGame.probe.armyTotal(), initialSkills: { ...buildGame.probe.S.skills },
    earthBonus: buildGame.probe.CONFIG.EARTH_ASSAULT_BONUS, storyChoices: 'first enabled unless route target' };
  buildGame.dispose();
  const probeFiles = ['route_balance_probe.js', 'route_upper_policy.js', 'route_lower_policy.js', 'balance_harness.js'];
  const probeSources = probeFiles.map(file => ({ file, hash: hashText(fs.readFileSync(path.join(__dirname, file))) }));
  const records = [];
  for (const seed of options.seeds) for (const policy of options.policies) {
    const record = runPolicy(seed, policy, { maxDays: options.maxDays, maxTicks: options.maxTicks,
      ...(options.earthBonus === undefined ? {} : { earthBonus: options.earthBonus }) }); records.push(record);
    console.log(`${seed}\t${policy}\t${record.winType || 'unfinished'}\tD${record.day}\troute=${record.routeWon}\t${record.stopReason}`);
  }
  const meta = { date: new Date().toISOString(), nodeVersion: process.version, seeds: options.seeds, policies: options.policies, profile,
    budget: { maxDays: options.maxDays, maxTicks: options.maxTicks }, earthBonus: profile.earthBonus,
    expectedEndings: Object.fromEntries(options.policies.map(policy => [policy, expectedEnding(policy)])),
    combinationGoals: {
      'blockade-sky-training': 'Native supply qualification, existing sky-training controller entry/training/return, then 孤城请降.',
      'blockade-lower-wait': 'Native supply qualification, one real tunnel entry and at least one lower local night, native exit with outside nights settled, then 孤城请降.',
    },
    sourceHash: build.sourceHash, rulesetHash: build.rulesetHash,
    probeHash: hashText(stableStringify(probeSources)), probeSources,
    caveat: '全图信息启发式 bot，真实初始局与真实动作；完成率不是玩家胜率或路线理论上限。中层路径cost为保守AP估计，score含避敌权重；costs为净支出，日结不计入netAPSpent。day为真实世界日期；下层lowerDay与pendingOutsideDays另列，地脉终局不会自动返回补日。劝降资格由当前前端原生surrenderReady决定；组合路线必须真实进入、完成目标并返回才计routeGoalCompleted，随后以孤城请降终局才计routeWon。starvationNights为原生累计夜数，旧前端未提供时记0，不推算。' };
  const result = { meta, summary: summarize(records, options.policies), records };
  console.log(JSON.stringify({ meta, summary: result.summary }, null, 2));
  if (options.out) {
    const output = path.resolve(options.out); fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(result, null, 2)); console.log(output);
  }
}

if (require.main === module) main();
module.exports = { route, runPolicy, summarize, POLICIES };
