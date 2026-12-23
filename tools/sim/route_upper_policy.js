'use strict';

/* Whole-run policies: S is observational only; every world change goes through run. */
function createUpperPolicy(game, policy, controls) {
  if (!['sky-training', 'sky-side-gate', 'sky-arrow'].includes(policy)) {
    throw new Error(`unknown upper policy: ${policy}`);
  }
  const P = game.probe, S = P.S;
  const trainingOnly = policy === 'sky-training';
  const state = {
    entered: false, complete: false, phase: 'approach-crack', reason: null,
    entryDay: null, entryArmy: null, entryCrack: null, training: 0,
    ports: 0, watchDefeated: false, rewardObtained: false,
    returnReason: null, groundForecast: null, goal: null,
    navigationDay: null, movesToday: 0, visitedToday: [], shelterDay: null,
    escapeGoal: null,
  };
  const result = (status, reason) => {
    state.reason = reason || null;
    return reason ? { status, reason } : { status };
  };
  function action(name, target, achieved) {
    const change = controls.run(name, target);
    const committed = achieved ? achieved() : change.committed;
    return result(committed ? 'progress' : 'rejected', committed ? undefined : `action-rejected:${name}`);
  }
  function markArrival() {
    if (!state.entered && S.layer === 'upper') {
      state.entered = true;
      state.entryDay = S.day;
      state.entryArmy = P.armyTotal();
      state.phase = 'grow-upper';
      controls.milestone('upperEntered');
    }
  }
  function rewardReady() {
    return trainingOnly ? state.training > 0
      : state.watchDefeated && state.ports >= 3 && state.rewardObtained;
  }
  function observeUpper() {
    const U = S.upper;
    state.ports = U.islands.filter(i => i.assimilated).length;
    state.watchDefeated = !!P.skyIsl(U.watchtowerId)?.watchDefeated;
    state.rewardObtained = policy === 'sky-side-gate' ? !!S.siegeSideGate
      : policy === 'sky-arrow' ? !!S.siegeArrowDisabled : state.training > 0;
    if (state.ports >= 3) controls.milestone('portsReady');
    if (state.watchDefeated) controls.milestone('watchDefeated');
    if (!trainingOnly && state.rewardObtained) controls.milestone('upperReward');
    if (state.navigationDay !== S.day) {
      state.navigationDay = S.day;
      state.movesToday = 0;
      state.visitedToday = [U.playerIsl];
      state.shelterDay = null;
      state.escapeGoal = null;
    }
  }
  function approach() {
    const here = P.playerGroup().find(r => r.crack > 0 && !r.crackUsed);
    let candidate = state.entryCrack && P.room(state.entryCrack.x, state.entryCrack.y);
    if (!candidate || candidate.crackUsed || candidate.collapsed) {
      // Carry tax and actual wall/movement cost both count; no pre-generated upper map.
      const choices = [1, 2, 3].map(level => controls.near(r => r.crack === level && !r.crackUsed))
        .filter(Boolean);
      choices.sort((a, b) => (a.path.cost + (4 - a.room.crack) * 4)
        - (b.path.cost + (4 - b.room.crack) * 4));
      if (!choices.length) return result('no-route', 'no-reachable-unused-mid-crack');
      candidate = choices[0].room;
      state.entryCrack = { x: candidate.x, y: candidate.y, level: candidate.crack,
        plannedRouteCost: choices[0].path.cost, carryRate: (candidate.crack + 1) * 0.2 };
    }
    // A merged room can contain several cracks: doAction uses its first usable one.
    if (here && (here.x === candidate.x && here.y === candidate.y
      || P.playerGroup().some(r => r.x === candidate.x && r.y === candidate.y))) {
      if (S.ap < 1 && !(S.freeWarp > 0)) return result('need-day', 'entry-crack-needs-one-ap');
      state.entryCrack.actualLevel = here.crack;
      const out = action('use-crack', undefined, () => S.layer === 'upper');
      markArrival();
      return out;
    }
    const moved = controls.moveMid([candidate]);
    return result(moved.status === 'at-goal' ? 'rejected' : moved.status,
      moved.reason || (moved.status === 'at-goal' ? 'crack-not-in-current-player-group' : undefined));
  }
  function occupiedPreview(isl, ambush = false, tomorrow = false, plannedAlert = 0) {
    const enemies = tomorrow ? incoming(isl, plannedAlert) : P.skyEnemiesAt(isl.id);
    return P.previewBattleSequence(enemies, { layer: 'upper', ambush,
      siegeK: tomorrow ? Math.min(P.SKY.ALERT_POWER_CAP, P.skyAlertPower() + 0.05 * (1 + plannedAlert)) : P.skyAlertPower() });
  }
  function incoming(isl, plannedAlert = 0) {
    const U = S.upper;
    // Tomorrow's alert increases once before movement. +0.10 is a conservative
    // bound on that increment; use native current range rather than a second curve.
    const range = Math.min(P.SKY.ALERT_RANGE_CAP, P.skyEnemyRange() + 0.10 * (1 + plannedAlert));
    // Ignore lure benefits conservatively rather than predicting greedy path ties.
    return U.enemies.filter(e => {
      if (e.isl === isl.id) return true;
      const from = P.skyIsl(e.isl);
      if (from.ferry !== 'alive' && from.regrow > 1) return false;
      if (from.assimilated && e.safeHeldIsl !== from.id) return false;
      if (from.unstableDay === S.day) return false;
      return (isl.ferry === 'alive' || isl.regrow <= 1) && P.skyDist(from, isl) <= range;
    });
  }
  function acceptable(preview, retain = trainingOnly ? 0.9 : 0.8) {
    return preview.won && preview.afterHeadcount >= preview.beforeHeadcount * retain;
  }
  function nightSafe(isl, plannedAlert = 0) {
    return acceptable(occupiedPreview(isl, true, true, plannedAlert), trainingOnly ? 0.95 : 0.85);
  }
  function paths() {
    const U = S.upper, start = P.skyIsl(U.playerIsl);
    const distances = new Map([[start.id, 0]]), first = new Map(), aps = new Map([[start.id, 0]]);
    const settled = new Set();
    for (;;) {
      let from = null;
      for (const isl of U.islands) if (!settled.has(isl.id) && distances.has(isl.id)
        && (!from || distances.get(isl.id) < distances.get(from.id))) from = isl;
      if (!from) break;
      settled.add(from.id);
      if (from.ferry !== 'alive') continue;
      // A native contract makes every destination directly reachable. Do not
      // pretend its one use also makes subsequent legs free.
      if (U.freeFerryTrips > 0 && from.id !== start.id) continue;
      for (const to of U.islands) {
        if (to.id === from.id || settled.has(to.id)) continue;
        const cost = P.ferryCost(P.skyDist(from, to), from, to);
        if (cost === null || !acceptable(occupiedPreview(to))) continue;
        const deadPenalty = to.ferry === 'alive' || to.crack ? 0 : 3 + Math.max(0, to.regrow);
        const risk = incoming(to).length ? 2 : 0;
        // A strictly positive hop cost makes free routes acyclic, even before recoil.
        const weight = distances.get(from.id) + cost + 0.35 + deadPenalty + risk;
        if (weight >= (distances.get(to.id) ?? Infinity)) continue;
        distances.set(to.id, weight);
        first.set(to.id, from.id === start.id ? to.id : first.get(from.id));
        aps.set(to.id, aps.get(from.id) + cost);
      }
    }
    return U.islands.filter(i => distances.has(i.id))
      .map(isl => ({ isl, cost: distances.get(isl.id), ap: aps.get(isl.id), next: first.get(isl.id) }));
  }
  function travel(target, purpose) {
    const U = S.upper, here = P.skyIsl(U.playerIsl);
    if (here.id === target.id) return result('rejected', `already-at-${purpose}-target`);
    if (here.ferry !== 'alive') {
      if (S.gold >= P.SKY.HIRE_COST) return action('hire', undefined, () => here.ferry === 'alive');
      return rest(`departure-ferry-dead:regrow=${here.regrow};gold=${S.gold}`);
    }
    const route = paths().find(p => p.isl.id === target.id);
    if (!route || route.next === undefined) return result('no-route', `no-safe-upper-path:${purpose}:${target.id}`);
    const next = P.skyIsl(route.next);
    const cost = P.ferryCost(P.skyDist(here, next), here, next);
    const payable = cost > 0 && !(S.freeMoves > 0) ? cost : 0;
    if (S.ap < payable) return rest(`upper-travel-needs-${payable}-ap:${purpose}`);
    if (state.movesToday >= 16 || state.visitedToday.includes(next.id)) {
      return rest(`navigation-cycle-bound:${purpose}`);
    }
    const before = U.playerIsl;
    const out = action('sky-move', { id: next.id }, () => U.playerIsl !== before);
    if (U.playerIsl !== before) {
      state.movesToday++;
      state.visitedToday.push(U.playerIsl);
    }
    return out;
  }
  function rest(reason) {
    const U = S.upper, here = P.skyIsl(U.playerIsl);
    if (nightSafe(here)) {
      state.shelterDay = S.day;
      state.goal = null;
      return result('need-day', reason);
    }
    if (here.ferry !== 'alive') {
      if (S.gold >= P.SKY.HIRE_COST) return action('hire', undefined, () => here.ferry === 'alive');
      return result('underpowered', `${reason};escape-ferry-dead:regrow=${here.regrow};gold=${S.gold}`);
    }
    // Escape is not discretionary exploration: previously visited hubs remain
    // legal lifesaving destinations. Prefer a fully safe direct landing before
    // looking for a multi-hop route whose intermediate island may still be hot.
    const direct = U.islands.map(isl => ({
      isl, cost: P.ferryCost(P.skyDist(here, isl), here, isl),
    })).filter(p => p.isl.id !== here.id && p.cost !== null
      && (p.cost <= S.ap || S.freeMoves > 0)
      && acceptable(occupiedPreview(p.isl)) && nightSafe(p.isl));
    direct.sort((a, b) => a.cost - b.cost
      || Number(state.visitedToday.includes(a.isl.id)) - Number(state.visitedToday.includes(b.isl.id))
      || P.skyDist(here, a.isl) - P.skyDist(here, b.isl));
    let next;
    if (direct.length) {
      next = direct[0].isl;
      state.escapeGoal = next.id;
    } else {
      const options = paths().filter(p => p.next !== undefined && p.ap <= S.ap && nightSafe(p.isl));
      options.sort((a, b) => a.cost - b.cost);
      const chosen = options.find(p => p.isl.id === state.escapeGoal) || options[0];
      if (!chosen) return result('underpowered', `${reason};no-affordable-safe-night-island`);
      state.escapeGoal = chosen.isl.id;
      next = P.skyIsl(chosen.next);
    }
    const before = U.playerIsl;
    const out = action('sky-move', { id: next.id }, () => U.playerIsl !== before);
    if (U.playerIsl !== before) {
      state.movesToday++;
      state.visitedToday.push(U.playerIsl);
      if (nightSafe(next)) {
        state.shelterDay = S.day;
        state.escapeGoal = null;
        state.goal = null;
      }
    }
    return out;
  }
  function groundReady() {
    const volley = P.baseWallStat().volley;
    const preview = P.previewBattle(S.garrison, S.garrisonType || 'shield', {
      layer: 'mid', room: P.room(S.basePos.x, S.basePos.y), fort: true,
      siegeK: P.siegeDefenseK(),
    });
    // Native preview is pre-volley. This is explicitly a stop-profit safety
    // margin, not a duplicate casualty formula or a promised siege victory.
    state.groundForecast = { wonBeforeVolley: preview.won,
      playerPower: preview.playerPower, enemyPower: preview.enemyPower,
      afterHeadcountBeforeVolley: preview.afterHeadcount, volley,
      safetyMargin: 1.3 };
    return preview.won && preview.playerPower >= preview.enemyPower * 1.3
      && preview.afterHeadcount >= P.armyTotal() * 0.65 + volley;
  }
  function train() {
    if (S.ap < 1) return rest('training-needs-one-ap');
    if (!nightSafe(P.skyIsl(S.upper.playerIsl), 1)) return rest('training-alert-would-expose-night-position');
    const p = S.player;
    const attackUnits = p.sword + p.dragoon + p.bomber + p.xbow;
    // Balance marginal attack/defence contribution without copying unit combat power.
    const name = attackUnits / (1 + p.atk) >= p.shield / (1 + p.def) ? 'train-atk' : 'train-def';
    const before = name === 'train-atk' ? p.atk : p.def;
    const out = action(name, undefined, () => (name === 'train-atk' ? p.atk : p.def) > before);
    if ((name === 'train-atk' ? p.atk : p.def) > before) {
      state.training++;
      controls.milestone('upperFirstTrain');
      state.goal = null;
    }
    return out;
  }
  function usefulTreasure() {
    const index = S.treasures.findIndex(t => t.key === 'horn' || t.key === 'oath'
      || t.key === 'ferry' && !S.upper.ferryBoost
      || t.key === 'ap' && S.ap < 1
      || t.key === 'cloud-sail' && (S.upper.alert >= 3 || state.phase === 'return-upper'));
    return index < 0 ? null : action('use-treasure', { index });
  }
  function chooseGoal(predicate, bonus = () => 0) {
    const choices = paths().filter(p => predicate(p.isl));
    const locked = choices.find(p => p.isl.id === state.goal);
    if (locked) return locked.isl;
    choices.sort((a, b) => a.cost + bonus(a.isl) - b.cost - bonus(b.isl));
    return choices[0]?.isl || null;
  }
  function returnUpper() {
    state.phase = 'return-upper';
    const here = P.skyIsl(S.upper.playerIsl);
    if (here.crack > 0) {
      if (S.ap < 1 && !(S.freeWarp > 0)) return rest('return-crack-needs-one-ap');
      const out = action('use-crack', undefined, () => S.layer === 'mid');
      if (S.layer === 'mid') {
        controls.milestone('upperReturned');
        state.complete = rewardReady();
        state.phase = state.complete ? 'complete' : 'returned-without-objective';
        return result(state.complete ? 'route-ready' : 'underpowered', state.returnReason);
      }
      return out;
    }
    const target = chooseGoal(i => i.crack > 0);
    if (!target) return rest('no-safe-return-crack-path');
    return travel(target, 'return-crack');
  }
  function step() {
    if (state.complete) return result('route-ready', state.returnReason);
    if (S.over) return result('underpowered', 'game-ended-before-upper-return');
    markArrival();
    if (!state.entered) return approach();
    if (S.layer !== 'upper') {
      if (S.layer === 'mid') {
        controls.milestone('upperReturned');
        state.complete = rewardReady();
        state.phase = state.complete ? 'complete' : 'returned-without-objective';
        return result(state.complete ? 'route-ready' : 'underpowered', 'upper-world-left-before-objective');
      }
      state.phase = 'unexpected-layer';
      return result('underpowered', `upper-route-interrupted:${S.layer}`);
    }
    observeUpper();
    const U = S.upper, here = P.skyIsl(U.playerIsl);
    const ready = typeof controls.readyToReturn === 'function' ? controls.readyToReturn() : groundReady();
    const returnDeadline = Math.max(state.entryDay + 1, controls.budget.maxDays - 6);
    if (rewardReady() && (ready || !trainingOnly || S.day >= returnDeadline || S.day - state.entryDay >= 24)) {
      state.returnReason = ready ? 'native-ground-preview-safety-margin'
        : trainingOnly ? `growth-return-budget:${state.training}-trains/${S.day - state.entryDay}-days;deadline=${returnDeadline}`
          : 'three-ports-watch-victory-and-selected-support-obtained';
      return returnUpper();
    }
    if (state.shelterDay === S.day) {
      state.phase = 'hold-safe-upper-shelter';
      state.goal = null;
      // Training's own alert and the night alert are both forecast. Do not
      // reopen collection/recruitment errands after committing an escape.
      if (S.ap >= 1 && nightSafe(here, 1)) return train();
      return rest('shelter-held-until-real-day-end');
    }
    const treasure = usefulTreasure();
    if (treasure) return treasure;
    if (here.treasure) { state.goal = null; return action('dig', undefined, () => !here.treasure); }
    if (here.boon) { state.goal = null; return action('claim-boon', undefined, () => !here.boon); }
    if (!trainingOnly && state.watchDefeated && !state.rewardObtained) {
      state.phase = 'await-watch-reward';
      return result('rejected', 'watch-victory-observed-but-policy-specific-modal-reward-not-applied');
    }
    if (!trainingOnly && state.ports < 3) {
      state.phase = S.gold < 3 ? 'fund-ports' : 'build-ports';
      if (S.gold >= 3 && !here.assimilated && here.ferry === 'alive' && nightSafe(here)) {
        if (S.ap < 2) return rest('port-construction-needs-two-ap');
        const out = action('assimilate', undefined, () => !!here.assimilated);
        state.goal = null;
        observeUpper();
        return out;
      }
      const target = S.gold < 3 ? chooseGoal(i => i.treasure || i.boon,
        i => i.treasure ? -2 : 0)
        : chooseGoal(i => !i.assimilated && i.ferry === 'alive' && nightSafe(i),
          i => i.id === U.watchtowerId ? -3 : i.crack ? -2 : 0);
      if (target && target.id !== here.id) {
        state.goal = target.id;
        return travel(target, S.gold < 3 ? 'port-funding' : 'port-construction');
      }
      // Gold from actual initial-enemy victories is a finite last resort, never
      // patrol farming. Require the same native casualty-limited preview.
      if (S.gold < 3) {
        const foeIsland = chooseGoal(i => P.skyEnemiesAt(i.id).some(e => e.role !== 'patrol')
          && acceptable(occupiedPreview(i), 0.85));
        if (foeIsland && foeIsland.id !== here.id) return travel(foeIsland, 'battle-port-funding');
        if (!U.islands.some(i => i.treasure || i.boon) && !U.enemies.some(e => e.role !== 'patrol')) {
          return result('underpowered', 'three-ports-unfunded:no-map-income-or-initial-enemy-loot-remains');
        }
        state.phase = 'train-for-port-income';
        return train();
      }
      if (here.ferry !== 'alive' && S.gold >= P.SKY.HIRE_COST) {
        return action('hire', undefined, () => here.ferry === 'alive');
      }
      return rest('no-currently-safe-port-location');
    }
    if (!trainingOnly) {
      const watch = P.skyIsl(U.watchtowerId);
      const forecast = P.previewBattle(P.SKY.WATCHTOWER_GUARD, 'shield', {
        layer: 'upper', siegeK: P.skyAlertPower(),
      });
      state.watchForecast = { won: forecast.won, playerPower: forecast.playerPower,
        enemyPower: forecast.enemyPower, afterHeadcount: forecast.afterHeadcount };
      const watchReady = forecast.won && forecast.playerPower >= forecast.enemyPower * 1.25
        && forecast.afterHeadcount >= Math.max(16, forecast.beforeHeadcount * 0.65);
      if (watchReady) {
        state.phase = 'take-watchtower';
        if (here.id !== watch.id) return travel(watch, 'watchtower');
        if (S.ap < 2) return rest('watchtower-assault-needs-two-ap');
        const out = action('infiltrate', undefined, () => !!watch.watchDefeated);
        observeUpper();
        return out;
      }
      state.phase = 'train-for-watchtower';
    } else state.phase = 'avoid-and-train';
    const reserve = !trainingOnly ? (3 - state.ports) * 3 : 0;
    if (S.gold >= reserve + 3 + (here.ferry === 'alive' ? 0 : P.SKY.HIRE_COST)) {
      if (P.upperRecruitCount(here, 'expand') > 0 && S.player.dragoon + S.player.bomber < 4) {
        const before = P.armyTotal();
        return action('expand', undefined, () => P.armyTotal() > before);
      }
      if (here.type === 'normal' && P.upperRecruitCount(here, 'hire-sword') > 0
        && P.armyTotal() < Math.max(36, state.entryArmy + 6)) {
        const before = P.armyTotal();
        return action('hire-sword', undefined, () => P.armyTotal() > before);
      }
    }
    // Finite map income and special recruits are pursued before settling into
    // training; each target is a real, consumable map opportunity.
    if (state.training > 0 && state.training < 8 && S.gold < 6) {
      const supplies = chooseGoal(i => i.treasure || i.boon);
      if (supplies && supplies.id !== here.id) {
        state.phase = 'collect-upper-map-income';
        state.goal = supplies.id;
        return travel(supplies, 'upper-supplies');
      }
    }
    if (S.gold >= reserve + 3 && S.player.dragoon + S.player.bomber < 4) {
      const special = chooseGoal(i => P.upperRecruitCount(i, 'expand') > 0);
      if (special && special.id !== here.id) {
        state.phase = 'recruit-upper-special';
        state.goal = special.id;
        return travel(special, 'special-recruit');
      }
    }
    // Grow on safe ground. Threatened islands are vacated before spending the
    // day's last action, and night placement consults tomorrow's pursuit bound.
    if (!nightSafe(here)) return rest('active-pursuit-evasion-before-training');
    if (S.ap < 1) return rest('daily-upper-growth-actions-spent');
    return train();
  }
  return { step, state };
}

module.exports = { createUpperPolicy };
