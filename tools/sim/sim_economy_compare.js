'use strict';

/* Controlled purchase and upper-combat comparisons using actual shop buttons.
 * These scenarios fix starting resources/positions; they are not whole-run win rates.
 * node tools/sim/sim_economy_compare.js --seeds 32
 */
const { createGame, sourceSummary } = require('./balance_harness');

const at = process.argv.indexOf('--seeds');
const count = at >= 0 ? Number(process.argv[at + 1]) : 32;
if (!Number.isInteger(count) || count < 1 || count > 1000)
  throw new Error('--seeds must be an integer from 1 to 1000');

function click(game, selector) {
  const el = game.window.document.querySelector(selector);
  if (!el || el.disabled) throw new Error(`unavailable shop button: ${selector}`);
  el.click();
}

function resources(P) {
  const s = P.S;
  return { gold: s.gold, wood: s.wood, ap: s.ap, rams: P.siegeRamCount(),
    durability: P.siegeRamDurability(), bombs: s.bombs, skillPoints: s.skillPts };
}

function shopScenario(seed, action) {
  const game = createGame(seed), P = game.probe, S = P.S;
  try {
    const shop = S.rooms.find(r => r.shop);
    if (!shop) throw new Error('generated map has no shop');
    Object.assign(S, { commander: 'yan', gold: 5, wood: 0, enemies: [] });
    Object.assign(S.player, { x: shop.x, y: shop.y }); S.selected = shop;
    S.story.counts.mid = 99; S.story.counts.final = 1;
    P.doAction('shop-open');
    const before = resources(P);
    if (action === 'exchange') click(game, '.shop-exchange [data-way="wood"]');
    click(game, action === 'direct' ? '.shop-ram [data-cur="gold"]' : '.shop-ram [data-cur="wood"]');
    return { seed, action, before, after: resources(P) };
  } finally { game.dispose(); }
}

function skillScenario(seed, commander, purchase) {
  const game = createGame(seed), P = game.probe, S = P.S;
  try {
    const shop = S.rooms.find(r => r.shop);
    Object.assign(S, { commander, wood: 20, gold: 8, enemies: [] });
    Object.assign(S.player, { x: shop.x, y: shop.y }); S.selected = shop;
    S.story.counts.mid = 99; S.story.counts.final = 1;
    P.CONFIG.SUPPLY_DAYS = [];
    shop.shopSpecial = 'skill';
    if (purchase) {
      P.doAction('shop-open');
      const cards = [...game.window.document.querySelectorAll('#shop-items .shop-card')];
      const card = cards.find(c => c.querySelector('.si-name').textContent === '兵法心得');
      if (!card || card.querySelector('button').disabled) throw new Error('skill book unavailable');
      card.querySelector('button').click();
      click(game, '#btn-shop-close');
    }
    let dawnAP = 0, availableFreeMoves = 0;
    for (let day = 1; day <= 12; day++) {
      game.window.eval('while (S.skillPts > 0 && S.skills.a < 3) assignSkill("a")');
      dawnAP += S.ap; availableFreeMoves += S.freeMoves;
      S.ap = 0; S.freeMoves = 0;
      if (day < 12) P.endDay({ worldOnly: true, pursuitTarget: S.spawn });
    }
    return { seed, commander, purchase, totalDawnAP: dawnAP, availableFreeMoves,
      skills: { ...S.skills }, remainingWood: S.wood };
  } finally { game.dispose(); }
}

function splashScenario(seed) {
  const game = createGame(seed), P = game.probe, S = P.S;
  try {
    S.commander = 'yan'; P.genUpper(); S.layer = 'upper'; S.gold = 8;
    Object.assign(S.player, { sword: 50, shield: 35, dragoon: 0, bomber: 4, xbow: 0, atk: 3, def: 3 });
    const isle = S.upper.playerIsl;
    S.upper.enemies = [
      { id: 901, isl: isle, size: 15, base: 15, type: 'sword' },
      { id: 902, isl: isle, size: 25, base: 25, type: 'shield' },
    ];
    game.window.eval(`window.__economyFights = []; const economyBattleOriginal = battle;
      battle = function (...args) { window.__economyFights.push(args[0]); return economyBattleOriginal(...args); };
      skyResolveBattles();`);
    return { seed, sizesAtBattle: [...game.window.__economyFights],
      remainingArmy: P.armyTotal(), gold: S.gold, deadTotal: S.deadTotal,
      enemiesRemaining: S.upper.enemies.length, over: S.over };
  } finally { game.dispose(); }
}

const rows = [];
for (let seed = 0; seed < count; seed++) {
  rows.push({ seed,
    ram: { direct: shopScenario(seed, 'direct'), exchange: shopScenario(seed, 'exchange') },
    skills: ['bai', 'xuan'].map(commander => ({ commander,
      without: skillScenario(seed, commander, false), with: skillScenario(seed, commander, true) })),
    upperSplash: splashScenario(seed) });
}
const game = createGame(0);
const meta = { scope: 'controlled transactions and same-seed battle states; not player win rates',
  seeds: count, source: sourceSummary(game.probe) };
game.dispose();
console.log(JSON.stringify({ meta, rows }, null, 2));
