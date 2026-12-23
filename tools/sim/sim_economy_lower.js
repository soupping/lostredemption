'use strict';

const assert = require('assert');
const { createGame } = require('./balance_harness');

function fixture(items) {
  const game = createGame(731), { window, probe: P } = game, S = P.S;
  window.eval('window.__lowerEconomy = { lowerAction, chooseTreasureFor, resBonus };');
  S.tunnelsUsed = 1; S.deadTotal = 30;
  P.genLower(); S.layer = 'lower';
  const L = S.lower, p = L.platforms.find(platform => platform.tribe);
  L.plat = p.id; S.ap = 0; S.treasures = items;
  return { ...game, S, L, p, action: window.__lowerEconomy.lowerAction,
    expected: window.__lowerEconomy.resBonus(Math.ceil(p.reward / 2)) };
}
const purple = () => ({ key: 'freeze', name: '紫宝', quality: 'purple', desc: '暂停两天' });
const white = () => ({ key: 'wood', name: '白宝', quality: 'white', desc: '木材 +15' });
const buttons = g => Array.from(g.window.document.querySelectorAll('.treasure-choice-item'));
const snapshot = g => ({ treasures: g.S.treasures.slice(), tribe: g.p.tribe, army: g.L.army,
  ap: g.S.ap, rage: g.L.rage, limit: g.L.tributeUsed, conquered: g.L.conquered });

for (const chosen of ['white', 'purple']) {
  const high = purple(), low = white(), g = fixture([high, low]), before = snapshot(g);
  try {
    g.action('tribute');
    assert.deepStrictEqual(snapshot(g), before, 'opening does not spend');
    const choices = buttons(g);
    assert.strictEqual(choices.length, 2);
    assert.match(choices[0].textContent, /白宝.*白色.*木材 \+15/);
    assert.match(choices[1].textContent, /紫宝.*紫色.*暂停两天/);
    assert.strictEqual(g.window.document.activeElement, choices[0]);
    choices[chosen === 'white' ? 0 : 1].click();
    assert.strictEqual(g.S.treasures.length, 1);
    assert.strictEqual(g.S.treasures[0], chosen === 'white' ? high : low);
    assert.strictEqual(g.L.conquered, before.conquered + g.expected);
    assert.strictEqual(g.L.tributeUsed, before.limit + 1);
    assert.strictEqual(g.p.tribe, 0);
    assert.strictEqual(g.L.army, before.army);
    assert.strictEqual(g.L.rage, before.rage);
    assert.strictEqual(g.S.ap, before.ap);
  } finally { g.dispose(); }
}

for (const cancelWithEscape of [false, true]) {
  const g = fixture([white()]), before = snapshot(g);
  try {
    g.action('tribute');
    assert.strictEqual(buttons(g).length, 1, 'single item still needs confirmation');
    if (cancelWithEscape) buttons(g)[0].dispatchEvent(new g.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    else g.window.document.querySelector('.treasure-choice-cancel').click();
    assert.deepStrictEqual(snapshot(g), before);
    assert.strictEqual(g.window.document.querySelector('#travel-event'), null);
  } finally { g.dispose(); }
}

{
  const first = white(), second = white(), g = fixture([first, second]);
  try {
    g.action('tribute');
    buttons(g)[1].click();
    assert.strictEqual(g.S.treasures.length, 1);
    assert.strictEqual(g.S.treasures[0], first, 'identical names must not consume the other object');
  } finally { g.dispose(); }
}

{
  const item = white(), g = fixture([item, item]);
  try {
    g.action('tribute');
    g.S.treasures.splice(0, 1);
    const before = snapshot(g);
    buttons(g)[0].click();
    assert.deepStrictEqual(snapshot(g), before, 'removed shared-reference duplicate is stale');
  } finally { g.dispose(); }
}

{
  const high = purple(), low = white(), g = fixture([high, low]);
  try {
    g.action('tribute');
    g.S.treasures.reverse();
    buttons(g)[0].click();
    assert.strictEqual(g.S.treasures.length, 1);
    assert.strictEqual(g.S.treasures[0], high, 'selection follows the object after inventory reorder');
  } finally { g.dispose(); }
}

for (const stale of ['removed', 'mutated', 'platform', 'tribe', 'limit']) {
  const item = white(), g = fixture([item]);
  try {
    g.action('tribute');
    if (stale === 'removed') g.S.treasures.splice(0, 1);
    if (stale === 'mutated') item.desc = '已改变';
    if (stale === 'platform') g.L.plat = (g.L.plat + 1) % g.L.platforms.length;
    if (stale === 'tribe') g.p.tribe = 0;
    if (stale === 'limit') g.L.tributeUsed = g.probe.ABYSS.TRIBUTE_MAX;
    const before = snapshot(g);
    buttons(g)[0].click();
    assert.deepStrictEqual(snapshot(g), before, `stale ${stale} must not consume`);
  } finally { g.dispose(); }
}

for (const blocked of ['empty', 'limit', 'no tribe']) {
  const g = fixture(blocked === 'empty' ? [] : [white()]);
  try {
    if (blocked === 'limit') g.L.tributeUsed = g.probe.ABYSS.TRIBUTE_MAX;
    if (blocked === 'no tribe') g.p.tribe = 0;
    const before = snapshot(g);
    g.action('tribute');
    assert.deepStrictEqual(snapshot(g), before);
    assert.strictEqual(g.window.document.querySelector('#travel-event'), null);
  } finally { g.dispose(); }
}

{
  const item = { key: 'wood', name: '<img src=x>', quality: 'white', desc: '<b>literal</b>' };
  const g = fixture([item]);
  try {
    g.action('tribute');
    assert.strictEqual(buttons(g)[0].querySelector('img, b'), null);
    assert.match(buttons(g)[0].textContent, /<img src=x>.*<b>literal<\/b>/);
  } finally { g.dispose(); }
}
console.log('Lower tribute: explicit choice, cancellation, duplicates, stale state and costs verified');
