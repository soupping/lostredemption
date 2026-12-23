'use strict';

// The policy owns only this state. All world changes go through recorded actions.
function createLowerPolicy(game, policy, controls) {
  const P = game.probe;
  const S = P.S;
  const kind = { 'earth-assault': 'assault', 'earth-arsenal': 'arsenal', 'earth-arrow': 'arrow' }[policy];
  if (!kind) throw new Error(`Unknown lower policy: ${policy}`);
  const A = P.ABYSS;
  const state = {
    entered: false, complete: false, phase: 'mid-prepare', reason: null,
    attempts: 0, raidSucceeded: false, returning: false, returnReason: null,
    forecast: null, lowerDay: null, conquered: 0, rage: 0, souls: 0,
  };
  let trip = null;
  const marked = new Set();

  function result(status, reason) {
    state.reason = reason;
    return { status, reason };
  }
  function mark(key) {
    if (!marked.has(key)) {
      marked.add(key);
      controls.milestone(key);
    }
  }
  function targetSucceeded() {
    const used = S.siegeFacilityUsed || {};
    if (kind === 'arrow') return !!(used.arrow && S.siegeArrowDisabled);
    if (kind === 'arsenal') return !!(used.arsenal && !S.arsenalActive);
    // A defeated or cancelled assault is never a completed route.
    return !!(S.over && S.garrison === 0 && trip && trip.underpassUsed);
  }
  function observe() {
    state.forecast = P.earthSiegeForecast(kind);
    if (S.layer === 'lower' && S.lower) {
      const L = S.lower;
      if (trip !== L) {
        trip = L;
        state.attempts++;
        state.entered = true;
        state.returning = false;
        state.returnReason = null;
        mark('lowerEntered');
      }
      state.lowerDay = L.day;
      state.conquered = L.conquered;
      state.rage = L.rage;
      state.souls = L.army;
      if (L.conquered > 0) mark('firstConquest');
      if (L.conquered >= P.earthSiegeCost(kind)) mark('tribesReady');
      if (L.veinLinked) mark('veinLinked');
      if (L.underpassUsed) mark('earthRaid');
      if (L.underpassUsed && targetSucceeded()) state.raidSucceeded = true;
    } else if (state.entered && S.layer === 'mid') {
      mark('lowerReturned');
      if (state.raidSucceeded && targetSucceeded()) {
        state.complete = true;
        state.phase = 'mid-cashout';
      }
    }
    if (kind === 'assault' && targetSucceeded()) {
      state.raidSucceeded = true;
      state.complete = true;
      state.phase = 'earth-victory';
    }
  }
  function act(action, cost, reason, target) {
    if (S.ap < cost) return result('need-day', `${reason}；需要 ${cost} 行动点，当前 ${S.ap}`);
    const outcome = controls.run(action, target);
    observe();
    return result(state.complete ? 'route-ready' : outcome.committed ? 'progress' : 'rejected',
      state.complete ? (kind === 'assault' ? '真实地脉总攻胜利终局' : '地脉设施已摧毁并真实返回中层，继续地面攻城') : reason);
  }
  function moveMid(room, reason) {
    const moved = controls.moveMid([room]);
    if (moved.status === 'at-goal') return result('rejected', `${reason}；路线终点未提供可执行行动`);
    return result(moved.status, reason);
  }
  function treasure(key, reason) {
    const index = S.treasures.findIndex(t => t.key === key);
    return index < 0 ? null : act('use-treasure', 0, reason, { index });
  }

  function prepareMid() {
    state.phase = 'mid-prepare';
    if (S.tunnelsUsed >= 3) return result('no-route', state.returnReason || '三次真实甬道机会已用尽，目标尚未完成');
    const tunnelHere = P.playerGroup().some(r => r.tunnel);
    const tunnel = tunnelHere ? null : controls.near(r => r.tunnel);
    if (!tunnelHere && !tunnel) return result('no-route', '没有可达且未坍塌的真实暗黑甬道');
    const forecast = state.forecast;
    const army = P.armyTotal();
    // Regular troops, not souls, must be able to win the selected earth battle.
    if (forecast.won && forecast.playerPower >= forecast.enemyPower * 1.10) {
      state.phase = 'mid-tunnel';
      if (tunnelHere) return act('use-tunnel', 1, '使用真实暗黑甬道进入下层');
      return moveMid(tunnel.room, '正规军已满足地脉预报，向暗黑甬道行军');
    }
    const horn = treasure('horn', '合法使用援军号角补充地脉正规军');
    if (horn) return horn;
    const r = P.room(S.player.x, S.player.y);
    const master = P.masterRoom(r);
    const safeDiscount = master.safeActive && master.life > P.CONFIG.SAFE_BREAK_LIFE && S.safePrepUsedDay !== S.day ? 1 : 0;
    const recruitCount = Math.min(P.recruitLimit(), Math.max(0, P.roomCap(r) - army));
    const recruitFits = recruitCount > 0 && P.roomCap(r, master.life - recruitCount * P.CONFIG.RECRUIT_LIFE) >= army + recruitCount;
    if (army < 60 && recruitFits) {
      return act('recruit-sword', Math.max(0, 2 - safeDiscount), '合法招募剑客，保持正规军与招募后房间容量');
    }
    const trainFits = P.roomCap(r, master.life - P.CONFIG.TRAIN_LIFE) >= army && master.life > P.CONFIG.TRAIN_LIFE;
    if (trainFits) {
      const attackUnits = S.player.sword + S.player.dragoon + S.player.bomber + S.player.xbow;
      return act(attackUnits >= S.player.shield ? 'train-atk' : 'train-def', Math.max(0, 1 - safeDiscount),
        `训练正规军：地脉战力 ${forecast.playerPower}/${forecast.enemyPower}`);
    }
    const next = controls.near(q => {
      const m = P.masterRoom(q);
      return m !== master && m.life > 80 && P.roomCap(q, m.life - P.CONFIG.TRAIN_LIFE) >= army;
    });
    if (next) return moveMid(next.room, '转移到能承载正规军且可继续训练的真实房间');
    if (master.life < P.CONFIG.LIFE_MAX && !master.collapsed) {
      return act('rest', 1, '修复真实中层房间，避免超编并恢复训练空间');
    }
    const safe = controls.safeMid();
    if (safe && P.masterRoom(safe.room) !== master) return moveMid(safe.room, '转移保全正规军');
    return result('underpowered', `地脉正规军预报不足 ${forecast.playerPower}/${forecast.enemyPower}，无可用训练或招募容量`);
  }

  // A minimum-AP path with hop count as its tie-breaker. Unsafe rebel encounters
  // are excluded using the native forecast, including cumulative soul losses.
  function paths() {
    const L = S.lower;
    const best = new Map([[L.plat, { ids: [], cost: 0, score: 0, army: L.army, rage: L.rage }]]);
    const pending = new Set([L.plat]);
    while (pending.size) {
      let from = null;
      for (const id of pending) if (from === null || best.get(id).score < best.get(from).score) from = id;
      pending.delete(from);
      const current = best.get(from);
      for (const e of L.edges) {
        if (e.broken || (e.a !== from && e.b !== from)) continue;
        const to = e.a === from ? e.b : e.a;
        const p = P.lowerPlat(to);
        let army = current.army;
        let rage = current.rage;
        if ((p.pollutedUntil || 0) >= L.day && p.pollutionTriggeredDay !== L.day) rage = Math.min(100, rage + A.POLLUTION_RAGE);
        const rb = L.rebels.find(x => x.plat === to);
        if (rb) {
          const preview = P.previewSoulBattle(rb.size, false, undefined, { army, rage });
          if (!preview.won || preview.afterArmy < 8) continue;
          army = Math.min(P.soulCap(), preview.afterArmy + Math.ceil(rb.size / 2));
          rage = Math.min(100, rage + 6); // Yan victory and default DOM amnesty.
        }
        const cost = current.cost + (e.fold || e.free || !p.seen ? 0 : 1);
        const score = cost * 100 + current.ids.length + 1;
        if (best.has(to) && best.get(to).score <= score) continue;
        best.set(to, { ids: [...current.ids, to], cost, score, army, rage });
        pending.add(to);
      }
    }
    return best;
  }
  function candidates(predicate, routes = paths()) {
    return S.lower.platforms.filter(predicate).map(p => ({ p, path: routes.get(p.id) }))
      .filter(c => c.path).sort((a, b) => a.path.score - b.path.score || a.p.id - b.p.id);
  }
  function moveLower(path, reason) {
    if (!path.ids.length) return result('rejected', `${reason}；已在目标平台`);
    const id = path.ids[0];
    const p = P.lowerPlat(id);
    const edge = P.lowerConnected(S.lower.plat, id);
    const cost = edge && (edge.fold || edge.free) || !p.seen || S.freeMoves > 0 ? 0 : 1;
    return act('lower-move', cost, reason, { id });
  }
  function restable(p) {
    const L = S.lower;
    return !p.rift && !p.tribe && !p.treasure && !p.rested && (p.pollutedUntil || 0) < L.day;
  }
  function coolDown(reason) {
    const L = S.lower;
    const p = P.lowerPlat(L.plat);
    if (restable(p)) return act('rest', 1, reason);
    const rests = candidates(restable);
    if (rests.length) return moveLower(rests[0].path, `${reason}；寻找未休整、未污染的空台`);
    return null;
  }
  function leave(reason) {
    state.returning = true;
    state.returnReason = reason;
    state.phase = state.raidSucceeded ? 'lower-return' : 'lower-abort-return';
    const L = S.lower;
    const dist = P.lowerBfs(L.plat);
    const blocked = L.rebels.filter(r => dist[r.plat] !== undefined && dist[r.plat] <= 2);
    if (!blocked.length) return act('exit', 0, reason);
    const routes = paths();
    const refuges = candidates(p => {
      const d = P.lowerBfs(p.id);
      return L.rebels.every(r => d[r.plat] === undefined || d[r.plat] > 2);
    }, routes);
    if (refuges.length) return moveLower(refuges[0].path, `${reason}；真实移动避开叛军出口封锁`);
    const fights = blocked.map(rb => ({ rb, path: routes.get(rb.plat) })).filter(c => c.path && c.path.ids.length)
      .sort((a, b) => a.path.score - b.path.score);
    if (fights.length) return moveLower(fights[0].path, `${reason}；按怨魂预报击败封锁出口的叛军`);
    if (L.army < P.soulCap() && L.rage < 84) return act('summon', 1, '出口被叛军封锁，合法唤魂准备突围');
    const cool = coolDown('出口被封锁且无法安全作战，先休整降低高怨');
    if (cool) return cool;
    return result('underpowered', `${reason}；叛军封锁所有安全出口，怨魂预报不足以突围`);
  }

  function battlePlan(p) {
    const L = S.lower;
    const natural = P.previewSoulBattle(p.tribe, !!p.injected, p.tribeKind);
    if (natural.won) return { action: 'conquer', ap: 2, score: natural.netLoss / 10 };
    const free = S.treasures.some(t => t.key === 'win-free');
    if (free) return { action: 'win-free', ap: 0, score: 0 };
    const canInject = !p.injected && L.injectUsed < A.INJECT_MAX && L.rage >= 20;
    const plans = [];
    for (const inject of [false, true]) {
      if (inject && !canInject) continue;
      let army = L.army;
      let rage = L.rage - (inject ? 15 : 0);
      let summons = 0;
      let forecast = P.previewSoulBattle(p.tribe, !!p.injected || inject, p.tribeKind, { army, rage });
      while (!forecast.won && army < P.soulCap() && rage < 84) {
        army = Math.min(P.soulCap(), army + A.SUMMON_N);
        rage += A.SUMMON_RAGE;
        summons++;
        forecast = P.previewSoulBattle(p.tribe, !!p.injected || inject, p.tribeKind, { army, rage });
      }
      if (forecast.won) plans.push({ action: inject ? 'inject' : 'summon',
        ap: inject ? A.INJECT_AP : 1,
        score: (inject ? A.INJECT_AP : 0) + summons + forecast.netLoss / 10 + Math.max(0, rage - 78) / 3 });
    }
    plans.sort((a, b) => a.score - b.score);
    if (plans.length) return plans[0];
    if (L.tributeUsed < A.TRIBUTE_MAX && S.treasures.length) return { action: 'tribute', ap: 0, score: 8 };
    return null;
  }

  function lowerStep() {
    const L = S.lower;
    const p = P.lowerPlat(L.plat);
    if (state.returning) return leave(state.returnReason);
    if (L.underpassUsed) {
      return leave(state.raidSucceeded ? '设施地脉支援已实际生效，真实返回中层兑现'
        : '地脉机会已消耗但目标未成功，真实撤回后重新准备');
    }
    if (!state.forecast.won) return leave(`正规军地脉预报不足 ${state.forecast.playerPower}/${state.forecast.enemyPower}，回地面继续训练`);
    const needed = P.earthSiegeCost(kind);
    if (L.conquered >= needed && L.rage >= 70) {
      state.phase = 'lower-link';
      if (L.veinLinked) {
        if (L.plat !== L.veinNode) {
          const path = paths().get(L.veinNode);
          if (path) return moveLower(path, '沿真实地脉聚廊抵达突袭平台');
          return leave('地脉已连接但真实通路不可安全抵达');
        }
        state.phase = 'lower-earth-raid';
        return act('earth-siege', 0, `按真实DOM选择${kind}地脉目标，正规军预报 ${state.forecast.playerPower}/${state.forecast.enemyPower}`);
      }
      if (L.royalVein === null || L.royalVein === undefined) return leave('高怨已达标，但本局没有真实王城地脉平台');
      if (L.foldUsed >= A.FOLD_USES) return leave('真实聚廊次数已用尽，尚未连接地脉');
      const vein = P.lowerPlat(L.royalVein);
      if (Math.hypot(p.x - vein.x, p.y - vein.y) >= A.FOLD_MIN_DIST) {
        return act('lower-fold', P.spaceTier(L).ap, '高怨合法聚廊直连王城地脉', { id: vein.id });
      }
      const launch = candidates(q => Math.hypot(q.x - vein.x, q.y - vein.y) >= A.FOLD_MIN_DIST);
      if (launch.length) return moveLower(launch[0].path, '地脉过近，移动到符合真实聚廊最小距离的起点');
      return leave('没有安全可达且距地脉至少五格的聚廊起点');
    }
    if (L.day >= A.MAX_DAY && S.ap < 2) return leave('本趟深渊真实时限将到，目标条件未齐');
    if (L.rage >= 88) {
      state.phase = 'lower-rage-control';
      if (p.tribe && !p.injected && L.injectUsed < A.INJECT_MAX && L.rage >= 20 && L.conquered < needed) {
        return act('inject', A.INJECT_AP, '高怨外注真实部落，降低叛变压力并削弱敌军');
      }
      const cool = coolDown('高怨危险边界，真实空台休整降怨');
      if (cool) return cool;
      return leave('怨气接近九十且无可用休整/注怨，撤回避免叛军失控');
    }
    if (L.conquered >= needed) {
      state.phase = 'lower-rage-for-vein';
      if (L.army < P.soulCap()) return act('summon', 1, '部落兵已达标，以真实唤魂升到七十怨并准备地脉');
    } else state.phase = 'lower-tribes';
    if (p.treasure) return act('dig', 0, '挖取真实下层宝藏，用于引魂或献宝');
    if (L.army < P.soulCap()) {
      const lamp = treasure('soul-lantern', '合法引魂灯补充怨魂，避免额外唤魂怨气');
      if (lamp) return lamp;
    }
    if (p.tribe) {
      const plan = battlePlan(p);
      if (plan && (L.conquered < needed || (plan.action === 'conquer' && L.rage < 70))) {
        if (plan.action === 'win-free') return treasure('win-free', '真实兵不血刃符令当前部落归顺');
        return act(plan.action, plan.ap, `${plan.action === 'conquer' ? '真实征服部落' : plan.action === 'inject' ? '按战斗预报注怨削敌' : plan.action === 'tribute' ? '真实献宝议价获取部落兵' : '按战斗预报唤魂备战'}；部落兵 ${L.conquered}/${needed}`);
      }
    }
    // Echoes are fought only when their actual forecast returns more souls.
    const echoForecast = P.previewSoulBattle(A.ECHO_SIZE, false);
    const echoUseful = echoForecast.won && echoForecast.afterArmy + Math.min(5, Math.max(0, P.soulCap() + 10 - echoForecast.afterArmy)) > L.army;
    if (p.echo && echoUseful && L.conquered < needed) return act('trial', A.ECHO_AP, '按实际回声预报扩充怨魂上限并净增魂兵');
    const routes = paths();
    const tribes = candidates(q => q.tribe > 0 && q.id !== L.plat, routes).map(c => ({ ...c, plan: battlePlan(c.p) }))
      .filter(c => c.plan && (L.conquered < needed || c.plan.action === 'conquer'));
    tribes.sort((a, b) => (a.path.cost + a.path.ids.length / 5 + a.plan.score) - (b.path.cost + b.path.ids.length / 5 + b.plan.score));
    if (tribes.length) return moveLower(tribes[0].path, L.conquered < needed ? '前往实际预报可处理的部落获取目标所需兵力' : '怨魂已满，以真实征服升怨连接地脉');
    const supplies = candidates(q => q.id !== L.plat && (q.treasure || (q.wisp && L.army < P.soulCap()) || (q.echo && echoUseful)), routes);
    if (supplies.length) return moveLower(supplies[0].path, '真实探索宝藏、游荡魂火或可胜回声，补足下层准备');
    if (L.conquered >= needed && L.rage < 70) return result('need-day', '部落兵已齐且怨魂满编，等待真实深渊日结侵蚀升至七十怨');
    if (L.army < P.soulCap() && L.rage < 84) return act('summon', 1, '当前所有部落预报不足，合法唤魂提高战力后重新规划');
    const cool = coolDown('魂兵不足且唤魂接近高怨边界，真实休整后重新备战');
    if (cool) return cool;
    return leave(`无可安全处理的真实部落，当前部落兵 ${L.conquered}/${needed}`);
  }

  function step() {
    observe();
    if (state.complete) return result('route-ready', kind === 'assault' ? '真实地脉总攻胜利终局' : '设施目标已生效并真实返回中层，继续普通攻城');
    if (S.over) return result('rejected', '真实游戏已终局，地脉路线目标未完成');
    if (S.layer === 'mid') return prepareMid();
    if (S.layer === 'lower' && S.lower) return lowerStep();
    return result('no-route', `地脉策略不能从真实 ${S.layer} 层执行`);
  }
  return { step, state };
}

module.exports = { createLowerPolicy };
