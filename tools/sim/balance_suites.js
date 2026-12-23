'use strict';

/*
 * G0 只提供地图基线 suite。后续完整路线 bot 可按相同契约注册：
 * run(game) -> { suite, seed, ok, failures, metrics, tags? }。
 */
const { hashText, stableStringify } = require('./balance_harness');

function finite(value) {
  return Number.isFinite(value) ? value : null;
}

function minDistance(distances, items, idOf) {
  const values = items.map((item) => distances[idOf(item)]).filter(Number.isFinite);
  return values.length ? Math.min(...values) : null;
}

function reachableSky(probe, islands) {
  const maxDistance = probe.SKY.COST_DIST[2];
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length) {
    const current = queue.shift();
    islands.forEach((island) => {
      if (seen.has(island.id)) return;
      if (probe.skyDist(islands[current], island) <= maxDistance) {
        seen.add(island.id);
        queue.push(island.id);
      }
    });
  }
  return seen.size;
}

function middleSignature(probe) {
  const S = probe.S;
  return {
    spawn: S.spawn,
    base: S.basePos,
    rooms: S.rooms.map((room) => ({
      x: room.x, y: room.y, base: !!room.base, resource: !!room.resource, shop: !!room.shop,
      crack: room.crack || 0, tunnel: !!room.tunnel, life: room.life, edges: room.edges,
    })),
    enemies: S.enemies.map((enemy) => ({
      x: enemy.x, y: enemy.y, size: enemy.size, type: enemy.type, role: enemy.role || 'hunt',
    })),
  };
}

function upperSignature(U) {
  return {
    islands: U.islands.map((island) => ({
      id: island.id, x: island.x, y: island.y, type: island.type, crack: island.crack || 0,
      tunnel: !!island.tunnel, treasure: !!island.treasure, boon: island.boon || null,
    })),
    enemies: U.enemies.map((enemy) => ({ id: enemy.id, isl: enemy.isl, size: enemy.size, type: enemy.type })),
  };
}

function lowerSignature(L) {
  return {
    platforms: L.platforms.map((platform) => ({
      id: platform.id, x: Number(platform.x.toFixed(6)), y: Number(platform.y.toFixed(6)),
      tribe: platform.tribe || 0, tribeKind: platform.tribeKind ?? null, treasure: !!platform.treasure,
    })),
    edges: L.edges.map((edge) => ({ a: edge.a, b: edge.b, broken: !!edge.broken })),
  };
}

function mapBaseline(game, order = 'upper-first') {
  const P = game.probe;
  const S = P.S;
  const midRngState = S.rng && S.rng.state;
  const dist = P.bfsDist(S.spawn.x, S.spawn.y);
  const roomIndex = (room) => P.idx(room.x, room.y);
  const nonBaseRooms = S.rooms.filter((room) => !room.base && !room.collapsed);
  const baseNeighbors = S.rooms.filter((room) => !room.base
    && Math.abs(room.x - S.basePos.x) + Math.abs(room.y - S.basePos.y) === 1);
  const spawnRoom = P.room(S.spawn.x, S.spawn.y);
  const resources = S.rooms.filter((room) => room.resource);
  const shops = S.rooms.filter((room) => room.shop);
  const cracks = S.rooms.filter((room) => room.crack > 0);
  const tunnels = S.rooms.filter((room) => room.tunnel);
  const middleReachable = nonBaseRooms.filter((room) => Number.isFinite(dist[roomIndex(room)])).length;

  if (order === 'lower-first') P.genLower();
  const lowerRngStateBeforeUpper = order === 'lower-first' ? S.rng && S.rng.state : null;
  P.genUpper();
  const U = S.upper;
  const upperRngState = S.rng && S.rng.state;
  const upperCracks = U.islands.filter((island) => island.crack > 0);
  const upperGold = U.islands.filter((island) => island.type === 'dragoon' || island.type === 'bomber');
  const upperTreasures = U.islands.filter((island) => island.treasure);
  const upperBoons = U.islands.filter((island) => island.boon);
  const upperReachable = reachableSky(P, U.islands);
  /* 每支初始追兵对应同编号的入口裂缝；不能把它与另外两处裂缝的距离混进压力带。 */
  const upperEnemyDistances = U.enemies.map((enemy) => {
    const entry = upperCracks.find((crack) => crack.crack === enemy.id);
    return entry ? P.skyDist(U.islands[enemy.isl], entry) : null;
  }).filter(Number.isFinite);

  if (order === 'upper-first') P.genLower();
  const L = S.lower;
  const lowerRngState = order === 'lower-first' ? lowerRngStateBeforeUpper : S.rng && S.rng.state;
  const lowerDist = P.lowerBfs(L.plat);
  const tribes = L.platforms.filter((platform) => platform.tribe > 0);
  const kindCounts = [0, 1, 2].map((kind) => tribes.filter((platform) => platform.tribeKind === kind).length);
  const nearestTribes = tribes.slice().sort((left, right) =>
    lowerDist[left.id] - lowerDist[right.id] || left.id - right.id).slice(0, 2);
  const lowerReachable = L.platforms.filter((platform) => Number.isFinite(lowerDist[platform.id])).length;
  const rebelHosts34 = L.platforms.filter((platform) => lowerDist[platform.id] >= 3 && lowerDist[platform.id] <= 4).length;

  const metrics = {
    middle: {
      rooms: S.rooms.length,
      reachableNonBaseRooms: middleReachable,
      initiallySealedNonBaseRooms: Math.max(0, S.rooms.length - 1 - middleReachable),
      openPathConnectedWithoutBreaking: middleReachable === S.rooms.length - 1,
      legalFirstMoves: Object.values(spawnRoom.edges).filter(Boolean).length,
      spawnToBaseApproachSteps: minDistance(dist, baseNeighbors, roomIndex),
      nearestResourceSteps: minDistance(dist, resources, roomIndex),
      nearestShopSteps: minDistance(dist, shops, roomIndex),
      resources: resources.length,
      shops: shops.length,
      cracks: cracks.length,
      tunnels: tunnels.length,
      enemies: S.enemies.length,
      enemiesOnSpawn: S.enemies.filter((enemy) => enemy.x === S.spawn.x && enemy.y === S.spawn.y).length,
      maxEnemySize: S.enemies.length ? Math.max(...S.enemies.map((enemy) => enemy.size)) : 0,
    },
    upper: {
      islands: U.islands.length,
      reachableIslands: upperReachable,
      cracks: upperCracks.length,
      goldIslands: upperGold.length,
      dragoonGoldIslands: U.islands.filter((island) => island.type === 'dragoon').length,
      bomberGoldIslands: U.islands.filter((island) => island.type === 'bomber').length,
      treasures: upperTreasures.length,
      boons: upperBoons.length,
      tunnels: U.islands.filter((island) => island.tunnel).length,
      watchtowers: U.islands.filter((island) => island.type === 'watchtower').length,
      enemies: U.enemies.length,
      enemyTypes: new Set(U.enemies.map((enemy) => enemy.type)).size,
      enemiesWithMatchingEntry: upperEnemyDistances.length,
      enemyEntryMinDistance: upperEnemyDistances.length ? Math.min(...upperEnemyDistances) : null,
      enemyEntryMaxDistance: upperEnemyDistances.length ? Math.max(...upperEnemyDistances) : null,
    },
    lower: {
      platforms: L.platforms.length,
      reachablePlatforms: lowerReachable,
      edges: L.edges.length,
      brokenEdges: L.edges.filter((edge) => edge.broken).length,
      tribes: tribes.length,
      tribeKind0: kindCounts[0],
      tribeKind1: kindCounts[1],
      tribeKind2: kindCounts[2],
      nearestTribeSteps: minDistance(lowerDist, tribes, (platform) => platform.id),
      nearestTwoTribeKindsDiffer: nearestTribes.length === 2 && nearestTribes[0].tribeKind !== nearestTribes[1].tribeKind,
      rebelHostsAt3To4Steps: rebelHosts34,
    },
  };

  const checks = {
    middleRoomCount: metrics.middle.rooms === P.CONFIG.W * P.CONFIG.H,
    middleObjectivesVisible: metrics.middle.nearestResourceSteps !== null
      && metrics.middle.nearestResourceSteps <= P.CONFIG.VISION
      && metrics.middle.nearestShopSteps !== null
      && metrics.middle.nearestShopSteps <= P.CONFIG.VISION,
    middleNoEnemyOnSpawn: metrics.middle.enemiesOnSpawn === 0,
    upperConnected: metrics.upper.reachableIslands === metrics.upper.islands,
    upperFeatures: metrics.upper.islands === P.SKY.ISLANDS && metrics.upper.cracks === 3
      && metrics.upper.goldIslands === 4 && metrics.upper.treasures === 3 && metrics.upper.boons === 5
      && metrics.upper.tunnels === 1 && metrics.upper.watchtowers === 1,
    upperEntryPressureBand: metrics.upper.enemiesWithMatchingEntry === metrics.upper.enemies
      && metrics.upper.enemyEntryMinDistance >= 4 && metrics.upper.enemyEntryMaxDistance <= 8,
    lowerConnected: metrics.lower.reachablePlatforms === metrics.lower.platforms,
    lowerTribeDistribution: metrics.lower.tribes === P.ABYSS.TRIBES
      && [metrics.lower.tribeKind0, metrics.lower.tribeKind1, metrics.lower.tribeKind2].join(',') === '4,4,3',
    lowerEarlyChoice: metrics.lower.nearestTwoTribeKindsDiffer,
    lowerRebelHostExists: metrics.lower.rebelHostsAt3To4Steps > 0,
  };
  const failures = Object.entries(checks).filter(([, passed]) => !passed).map(([name]) => name);
  const signature = hashText(stableStringify({
    middle: middleSignature(P), upper: upperSignature(U), lower: lowerSignature(L),
  }));

  return {
    suite: order === 'lower-first' ? 'map-baseline-lower-first' : 'map-baseline',
    seed: game.seed,
    ok: failures.length === 0,
    failures,
    signals: {
      /* 王城封门会让只通往城门的支路暂时没有“开门路径”；这些房间仍可破墙进入。
       * 这是平衡分布信号，不能在尚未定义目标比例时误报为地图死图。 */
      middleOpenPathConnectedWithoutBreaking: metrics.middle.openPathConnectedWithoutBreaking,
    },
    metrics,
    rng: {
      version: S.rng && S.rng.version,
      seed: S.rng && S.rng.seed,
      states: { afterMiddle: midRngState, afterUpper: upperRngState, afterLower: lowerRngState },
    },
    generationOrder: order,
    mapSignature: signature,
  };
}

const SUITES = {
  'map-baseline': {
    description: '三层真实地图生成与功能分布基线（先上层，后下层）。',
    run: mapBaseline,
  },
  'map-baseline-lower-first': {
    description: '三层真实地图生成与功能分布基线（先下层，后上层）。',
    run: (game) => mapBaseline(game, 'lower-first'),
  },
};

function getSuite(name) {
  const suite = SUITES[name];
  if (!suite) throw new Error(`未知 suite：${name}。可用：${Object.keys(SUITES).join(', ')}`);
  return suite;
}

module.exports = { SUITES, getSuite };
