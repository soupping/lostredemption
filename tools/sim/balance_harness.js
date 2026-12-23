'use strict';

/*
 * 平衡测试共用运行时。
 *
 * 这里刻意复用浏览器版的真实脚本，而不复制 CONFIG、战斗或地图公式。新的
 * balance suite 应通过 createGame(seed) 取得 probe，再调用真实函数；这样数值
 * 改动会自动进入测试，也不会像旧的影子模型一样悄悄漂移。
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');
const WEB_FILES = [
  'game.js', 'upper.js', 'lower.js', 'story.js', 'tutorial.js', 'scenarios.js', 'save.js',
];

function canvasContextStub() {
  const target = { canvas: {}, style: {} };
  return new Proxy(target, {
    get(object, key) {
      if (key in object) return object[key];
      if (key === 'measureText') return () => ({ width: 10 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      return typeof key === 'string' ? () => {} : undefined;
    },
    set(object, key, value) {
      object[key] = value;
      return true;
    },
  });
}

function readWebSource() {
  return WEB_FILES.map((file) => {
    const fullPath = path.join(ROOT, 'web', file);
    return { file: `web/${file}`, text: fs.readFileSync(fullPath, 'utf8') };
  });
}

const HTML = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
const WEB_SOURCE = readWebSource();
const BUNDLE = WEB_SOURCE.map((source) => source.text).join('\n;\n');

/*
 * 供未来策略 bot 使用的独立随机源。它绝不挂到 window.Math.random：游戏逻辑
 * 必须走 game.js 的可存档 gameRandom()/resetGameState(seed)，否则同一 seed 的
 * 地图和回放会被宿主随机源污染。
 */
function createBotRandom(seed) {
  let state = Number(seed) >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function hashText(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function jsonClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function prepareWindow(window) {
  window.HTMLCanvasElement.prototype.getContext = () => canvasContextStub();
  window.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({
    left: 0, top: 0, width: 1200, height: 600, right: 1200, bottom: 600,
  });
  window.requestAnimationFrame = undefined;
  window.cancelAnimationFrame = () => {};
  window.setTimeout = () => 0;
  window.setInterval = () => 0;
  window.clearTimeout = () => {};
  window.clearInterval = () => {};
  window.scrollTo = () => {};
}

function createGame(seed) {
  const dom = new JSDOM(HTML, {
    url: 'http://localhost/',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  });
  const { window } = dom;
  prepareWindow(window);
  vm.runInContext(`${BUNDLE}\n;
  window.__balanceEndRecord = null;
  const __balanceOriginalEndGame = endGame;
  endGame = function (title, text, win) {
    window.__balanceEndRecord = { title, text, win: !!win };
    return __balanceOriginalEndGame(title, text, win);
  };
  window.__balanceProbe={
    S, CONFIG, SKY, ABYSS, idx, room, inMap, DIRS, edgeOpen, bfsDist, roomCap, masterRoom,
    playerGroup, enemiesAt, onCellClick, doAction, endDay, armyTotal, resolveRoomBattles,
    resetGameState, genUpper, genLower, skyDist, lowerBfs, lowerConnected, previewBattle, recruitLimit, siegeDefenseK,
    UI, skyIsl, skyEnemiesAt, skyEnemyRange, skyAlertPower, skyMove, ferryCost,
    upperRecruitCount, lowerPlat, lowerMove, previewSoulBattle, soulCap, spaceTier,
    spaceFoldDo, earthSiegeForecast, earthSiegeCost, earthSiegeMinimumCost,
    baseWallStat, playerPower, previewBattleSequence, useTreasure, edgeKey, surrenderGarrisonLimit, surrenderReady,
    midCombatantsAt, supplyGateOpen, isSupplyStarving,
    storyActionInfo, storyOpenPending, siegeRamCount, siegeRamDurability, baseSiegeAccess,
    gameRandom, endRecord: () => window.__balanceEndRecord
  };`, dom.getInternalVMContext(), { filename: 'balance-game-bundle.js' });

  const probe = window.__balanceProbe;
  resetToSeed(probe, seed);
  return {
    seed: Number(seed) >>> 0,
    window,
    probe,
    dispose() { window.close(); },
  };
}

function resetToSeed(probe, seed) {
  probe.resetGameState(Number(seed) >>> 0);
  return probe;
}

function sourceSummary(probe) {
  const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const files = [
    { file: 'web/index.html', sha256: hashText(HTML) },
    ...WEB_SOURCE.map(({ file, text }) => ({ file, sha256: hashText(text) })),
  ];
  const ruleset = {
    CONFIG: jsonClone(probe.CONFIG),
    SKY: jsonClone(probe.SKY),
    ABYSS: jsonClone(probe.ABYSS),
  };
  return {
    project: { name: packageJson.name, version: packageJson.version },
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    sourceFiles: files,
    sourceHash: hashText(files.map((file) => `${file.file}:${file.sha256}`).join('\n')),
    ruleset,
    rulesetHash: hashText(stableStringify(ruleset)),
    rng: probe.S && probe.S.rng ? { version: probe.S.rng.version, seed: probe.S.rng.seed } : null,
  };
}

module.exports = {
  ROOT,
  WEB_FILES,
  createBotRandom,
  createGame,
  hashText,
  jsonClone,
  resetToSeed,
  sourceSummary,
  stableStringify,
};
