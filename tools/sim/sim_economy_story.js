'use strict';

// Exercises the real story callbacks and the native treasure selector in the game runtime.
const assert = require('assert');
const { createGame } = require('./balance_harness');
const game = createGame(7381);
const { window, probe } = game;
const S = probe.S;
const api = window.eval('({ events: STORY_EVENTS })');
const card = () => window.__tev;
function choose(index) {
  const button = window.document.querySelector(`#tev-btns button[data-i="${index}"]`);
  assert(button && !button.disabled);
  button.click();
}
function stage(id, layer = 'mid', finalTheme = null) {
  S.layer = layer;
  const at = layer === 'mid' ? { x: S.player.x, y: S.player.y } :
    layer === 'upper' ? { isl: S.upper.playerIsl } : { plat: S.lower.plat };
  S.story.pending = { id, layer, at, opened: false, finalTheme };
  assert.strictEqual(probe.storyOpenPending(), true);
  return card();
}
function paid(initialCard, index, resource, amount) {
  const callback = initialCard.buttons[index].cb;
  S[resource] = amount - 1;
  choose(index);
  assert.strictEqual(S[resource], amount - 1);
  assert(S.story.pending);
  assert(card().buttons[index].disabled);
  assert(card().buttons[index].t.includes('还缺'));
  S[resource] = amount;
  callback(); // stale card must not commit after a failed confirmation
  assert.strictEqual(S[resource], amount);
  choose(1 - index);
  assert.strictEqual(S.story.pending, null);
}
try {
  S.wood = 6; paid(stage('ledger'), 0, 'wood', 6);
  assert.strictEqual(window.eval('recruitLimit()'), probe.CONFIG.RECRUIT_NUM - 2);
  assert.strictEqual(window.eval('surrenderGarrisonLimit()'), 86);
  S.wood = 4; paid(stage('statue'), 1, 'wood', 4);
  S.ap = 1; paid(stage('wounded'), 0, 'ap', 1);
  S.ap = 1; paid(stage('final-debt', 'mid', 'debt'), 0, 'ap', 1);
  S.ap = 1; S.garrison = 3;
  const finalCard = stage('final-debt', 'mid', 'debt');
  assert(finalCard.buttons[0].t.includes('驻军-3'));
  S.garrison = 1; choose(0);
  assert.strictEqual(S.ap, 1); assert.strictEqual(S.garrison, 1);
  assert(card().buttons[0].t.includes('驻军-1'));
  choose(0);
  assert.strictEqual(S.ap, 0); assert.strictEqual(S.garrison, 0);


  const room = probe.masterRoom(probe.room(S.player.x, S.player.y));
  S.wood = 6; room.life = 147;
  let current = stage('ledger');
  assert(current.buttons[0].t.includes('房屋+3'));
  room.life = 149;
  choose(0);
  assert.strictEqual(S.wood, 6); assert.strictEqual(room.life, 149);
  assert(card().buttons[0].t.includes('房屋+1'));
  choose(0);
  assert.strictEqual(room.life, 150); assert.strictEqual(S.wood, 0);
  S.wood = 4;
  current = stage('statue');
  assert(current.buttons[1].t.includes('房屋+0'));
  choose(1); // No repair, but the player can deliberately choose the story outcome.
  assert.strictEqual(room.life, 150); assert.strictEqual(S.wood, 0);
  assert.strictEqual(S.story.flags.confession, true);

  probe.genUpper();
  S.gold = 4; S.upper.alert = 2; S.upper.freeFerryTrips = 0;
  paid(stage('blackSail', 'upper'), 0, 'gold', 4);
  S.gold = 5; S.upper.alert = 1;
  const island = S.upper.islands[0];
  island.ferry = 'dead'; island.regrow = 3;
  S.story.flags.lastSlainIsland = island.id;
  paid(stage('apprentice', 'upper'), 0, 'gold', 5);
  S.gold = 4; S.upper.alert = 2;
  paid(stage('safeport', 'upper'), 0, 'gold', 4);

  S.gold = 4; S.upper.alert = 0; S.upper.freeFerryTrips = 0;
  current = stage('blackSail', 'upper');
  assert(current.buttons[0].t.includes('警戒-0') && current.buttons[0].t.includes('引渡+1'));
  choose(0);
  assert.strictEqual(S.upper.freeFerryTrips, 1);
  assert.strictEqual(S.gold, 0);
  S.gold = 4; current = stage('blackSail', 'upper');
  assert(!current.buttons[0].disabled && current.buttons[0].t.includes('数值无变化'));
  choose(0); // The player may still pay for this story outcome.
  assert.strictEqual(S.gold, 0); assert.strictEqual(S.upper.freeFerryTrips, 1);
  S.gold = 4; S.upper.alert = 0; current = stage('safeport', 'upper');
  assert(!current.buttons[0].disabled && current.buttons[0].t.includes('警戒已为零'));
  choose(0);
  assert.strictEqual(S.gold, 0); assert.strictEqual(S.upper.alert, 0);
  S.gold = 4; current = stage('safeport', 'upper'); choose(1);
  assert.strictEqual(S.gold, 4);
  S.gold = 5; S.upper.alert = 0; island.ferry = 'dead'; island.regrow = 3;
  current = stage('apprentice', 'upper');
  assert(current.buttons[0].t.includes('警戒-0') && current.buttons[0].t.includes('恢复摆渡人'));
  choose(0);
  assert.strictEqual(island.ferry, 'alive');
  assert.strictEqual(S.gold, 0);

  probe.genLower();
  S.lower.army = 8; S.lower.returnBonus = 0.25; S.lower.rage = 3;
  current = stage('namedSoul', 'lower');
  assert(current.buttons[0].t.includes('怨气-3') && current.buttons[0].t.includes('带出+5%'));
  S.lower.rage = 2; choose(0);
  assert.strictEqual(S.lower.army, 8);
  assert(card().buttons[0].t.includes('怨气-2'));
  choose(0);
  assert.strictEqual(S.lower.army, 0); assert.strictEqual(S.lower.rage, 0); assert.strictEqual(S.lower.returnBonus, 0.3);
  S.lower.returnBonus = 0.25; S.lower.rage = 3;
  const purple = { name: '紫宝', quality: 'purple', desc: '紫色效果', key: 'p' };
  const white = { name: '白宝', quality: 'white', desc: '白色效果', key: 'w' };
  S.treasures = [purple, white];
  current = stage('burial', 'lower');
  assert(current.buttons[0].t.includes('带出+5%'));
  choose(0);
  let choices = window.document.querySelectorAll('.treasure-choice-item');
  assert.strictEqual(choices.length, 2);
  assert(choices[0].textContent.includes('白宝') && choices[0].textContent.includes('白色效果'));
  window.document.querySelector('.treasure-choice-cancel').click();
  assert.strictEqual(S.treasures.length, 2);
  assert(S.story.pending);
  choose(0);
  choices = window.document.querySelectorAll('.treasure-choice-item');
  choices[1].click();
  assert.strictEqual(S.treasures.length, 1);
  assert.strictEqual(S.treasures[0], white);
  assert.strictEqual(S.lower.returnBonus, 0.3);
  assert.strictEqual(S.story.pending, null);

  S.treasures = [white]; current = stage('burial', 'lower');
  choose(0);
  const stale = window.document.querySelector('.treasure-choice-item');
  S.treasures = [purple]; stale.click();
  assert.strictEqual(S.treasures[0], purple);
  assert(S.story.pending);
  S.treasures = [];
  api.events.burial.show();
  assert(card().buttons[0].disabled);
  card().buttons[0].cb();
  assert(S.story.pending);
  choose(1);
  assert.strictEqual(S.story.pending, null);
  console.log('Story economy regressions passed');
} finally {
  game.dispose();
}
