'use strict';
/* =====================================================================
 * 随机叙事牌组
 * - 不增加常驻面板：先在地图落下一个故事实体，玩家主动查看后再打开选择卡。
 * - 每局随机取两个主题；中层 2 幕、上/下层各 1 幕、跨层收束 1 幕。
 * - 选择只写入离散旗标，并直接作用于现有资源与规则，不设置善恶数值条。
 * ===================================================================== */

const STORY_THEMES = ['debt', 'community', 'authority'];
const STORY_LAYER_CAP = { mid: 2, upper: 1, lower: 1 };
const STORY_ENTITY_META = {
  ledger: ['旧国账簿', 'relic'], wounded: ['起义军伤兵', 'person'], letters: ['辎重家书', 'relic'],
  retainer: ['旧朝侍卫', 'person'], refugees: ['流民篝火', 'person'], statue: ['父王残像', 'relic'],
  blackSail: ['黑帆木筏', 'vessel'], apprentice: ['摆渡人学徒', 'person'], archive: ['云上禁档', 'relic'],
  courier: ['坠落传令兵', 'person'], safeport: ['废弃港灯', 'vessel'],
  namedSoul: ['有名怨魂', 'soul'], fatherShadow: ['父王回声', 'soul'], burial: ['无碑葬坑', 'soul'],
  rebelGeneral: ['起义将军残魂', 'soul'], namelessRoad: ['无名魂路', 'soul'],
  'final-debt': ['裂痕印玺', 'relic'], 'final-community': ['城外请愿', 'person'],
  'final-authority': ['王旗亡魂', 'soul'],
};

function storyShuffle(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(gameRandom() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function storyReset() {
  const themes = storyShuffle(STORY_THEMES).slice(0, 2);
  S.story = {
    version: 2,
    themes,
    deck: {},
    seen: {},
    flags: {},
    counts: { mid: 0, upper: 0, lower: 0, final: 0 },
    tone: { mercy: 0, truth: 0, command: 0 },
    ticks: 0,
    lastTick: -9,
    attempts: { mid: 0, upper: 0, lower: 0 },
    pending: null,
    lastStageDay: -9,
    lastResolvedDay: -9,
  };
  storyBuildDecks();
  return S.story;
}

function normalizeStoryState(resetOpened) {
  if (!S.story || typeof S.story !== 'object') return storyReset();
  const st = S.story;
  if (!Array.isArray(st.themes) || st.themes.length !== 2) st.themes = storyShuffle(STORY_THEMES).slice(0, 2);
  if (!st.deck) st.deck = {};
  if (!st.seen) st.seen = {};
  if (!st.flags) st.flags = {};
  if (!st.counts) st.counts = { mid: 0, upper: 0, lower: 0, final: 0 };
  for (const k of ['mid', 'upper', 'lower', 'final']) st.counts[k] = Math.max(0, st.counts[k] || 0);
  if (!st.tone) st.tone = { mercy: 0, truth: 0, command: 0 };
  for (const k of ['mercy', 'truth', 'command']) st.tone[k] = Math.max(0, st.tone[k] || 0);
  if (!st.attempts) st.attempts = { mid: 0, upper: 0, lower: 0 };
  if (st.pending && (!st.pending.id || !st.pending.layer || !st.pending.at)) st.pending = null;
  if (st.pending) st.pending.opened = resetOpened ? false : !!st.pending.opened;
  st.ticks = Math.max(0, st.ticks || 0);
  st.lastTick = Number.isFinite(st.lastTick) ? st.lastTick : -9;
  st.lastStageDay = Number.isFinite(st.lastStageDay) ? st.lastStageDay : -9;
  st.lastResolvedDay = Number.isFinite(st.lastResolvedDay) ? st.lastResolvedDay : -9;
  storyBuildDecks(true);
  return st;
}

function storyBuildDecks(preserve) {
  const st = S.story;
  if (!st) return;
  for (const layer of ['mid', 'upper', 'lower']) {
    if (preserve && Array.isArray(st.deck[layer]) && st.deck[layer].length) continue;
    const ids = Object.values(STORY_EVENTS).filter(e => e.layer === layer
      && e.themes.some(t => st.themes.includes(t))).map(e => e.id);
    st.deck[layer] = storyShuffle(ids);
  }
}

function storyTone(kind) {
  const st = normalizeStoryState();
  st.tone[kind] = (st.tone[kind] || 0) + 1;
}

const STORY_MORALE = {
  ledger: [[2, 0], [-2, 1]], wounded: [[1, 1], [-1, -1]], letters: [[2, 1], [-1, -1]],
  retainer: [[0, 2], [1, -1]], refugees: [[2, 1], [1, 0]], statue: [[-1, 1], [2, 0]],
  blackSail: [[1, 1], [-2, 1]], apprentice: [[2, 0], [-1, -1]], archive: [[2, 1], [-1, 0]],
  courier: [[0, 2], [0, -2]], safeport: [[2, 0], [-2, 1]], namedSoul: [[1, 2], [-1, -2]],
  fatherShadow: [[1, 1], [0, -2]], burial: [[2, 2], [-2, -2]], rebelGeneral: [[1, 0], [0, 2]],
  namelessRoad: [[1, 2], [0, -1]], 'final-debt': [[2, 0], [-1, 2]],
  'final-community': [[2, 1], [-2, 1]], 'final-authority': [[1, 2], [-2, 2]],
};

function storyOffer(icon, title, body, onClose, buttons) {
  const pending = S.story?.pending;
  const changes = STORY_MORALE[pending?.id];
  if (changes) buttons.forEach((button, i) => {
    const [people, army] = changes[i];
    const change = (name, value) => value ? ' · ' + name + (value > 0 ? '+' : '') + value : '';
    button.t += change('民心', people) + change('军心', army);
    const choose = button.cb;
    button.cb = () => {
      if (S.story.pending !== pending) return;
      pending.choice = i;
      choose();
    };
  });
  showTravelEvent(icon, title, body, onClose, buttons);
}

function storyFinish(text, tone, effect) {
  if (effect) effect();
  if (tone) storyTone(tone);
  const st = normalizeStoryState();
  const choice = st.pending;
  const delta = STORY_MORALE[choice?.id]?.[choice?.choice];
  if (delta) {
    const old = storyMorale();
    const cap = n => Math.min(5, Math.max(-5, n));
    st.morale = { people: cap(old.people + delta[0]), army: cap(old.army + delta[1]) };
  }
  st.pending = null;
  st.lastResolvedDay = S.day;
  log(`【旧国回声】${text}`, tone === 'command' ? 'day' : 'good');
  if (typeof buildActionPanel === 'function') buildActionPanel();
  render();
}

function storyLocation(layer) {
  if (layer === 'mid') return { x: S.player.x, y: S.player.y };
  if (layer === 'upper' && S.upper) return { isl: S.upper.playerIsl };
  if (layer === 'lower' && S.lower) return { plat: S.lower.plat };
  return null;
}

function storyAtCurrent() {
  const p = S.story && S.story.pending;
  if (!p || p.layer !== S.layer) return false;
  if (p.layer === 'mid') return playerGroup().some(r => r.x === p.at.x && r.y === p.at.y);
  if (p.layer === 'upper') return !!S.upper && S.upper.playerIsl === p.at.isl;
  return !!S.lower && S.lower.plat === p.at.plat;
}

function storyActionInfo() {
  const p = S.story && S.story.pending;
  if (!p || !storyAtCurrent()) return null;
  const meta = STORY_ENTITY_META[p.id] || ['旧国回声', 'relic'];
  return { id: p.id, label: `查看·${meta[0]} (0)` };
}

function storyOpenPending() {
  const st = normalizeStoryState();
  const p = st.pending;
  if (!p || !storyAtCurrent()) {
    log('故事线索不在当前位置。', 'bad');
    return false;
  }
  if (p.opened) return false;
  p.opened = true;
  if (p.finalTheme) STORY_FINALS[p.finalTheme]();
  else if (STORY_EVENTS[p.id]) STORY_EVENTS[p.id].show('entity');
  return true;
}

function storyMarkerPoint() {
  const p = S.story && S.story.pending;
  if (!p || p.layer !== S.layer) return null;
  if (p.layer === 'mid') return proj(p.at.x + 0.5, p.at.y + 0.5);
  if (p.layer === 'upper' && S.upper) {
    const isl = skyIsl(p.at.isl);
    return isl ? proj(isl.x, isl.y) : null;
  }
  if (p.layer === 'lower' && S.lower) {
    const plat = lowerPlat(p.at.plat);
    return plat ? proj(plat.x, plat.y) : null;
  }
  return null;
}

function storyMarkerNear(mx, my) {
  const point = storyMarkerPoint();
  if (!point) return false;
  const y = point[1] - Math.max(18, T * 0.25);
  return Math.hypot(mx - point[0], my - y) <= 32;
}

/* 地图只用实体造型表达“这里有一段旧国回声”，不在模型旁直写剧情名。
 * 具体身份留给悬浮/点按与零消耗行动按钮，避免玩家还没查看就被文字剧透。 */
function storyHoverInfo(mx, my) {
  const p = S.story && S.story.pending;
  if (!p || !storyMarkerNear(mx, my)) return null;
  const meta = STORY_ENTITY_META[p.id] || ['旧国回声', 'relic'];
  const name = storyAtCurrent() ? meta[0] : '旧国回声';
  return `<b>✦ ${name}</b><br>${storyAtCurrent()
    ? '点击实体，或使用行动栏中的“查看”（0 消耗）'
    : '金色微光中的故事实体；抵达所在地点后可查看'}`;
}

function storyDrawMarker() {
  if (!ctx || !S.story || !S.story.pending) return;
  const point = storyMarkerPoint();
  if (!point) return;
  const p = S.story.pending;
  const meta = STORY_ENTITY_META[p.id] || ['旧国回声', 'relic'];
  const x = point[0], y = point[1] - Math.max(18, T * 0.25);
  const pulse = 0.72 + 0.28 * Math.sin(nowMs() / 330);
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = p.layer === 'lower' ? '#b35fe0' : '#e2b34f';
  ctx.shadowBlur = 9 + pulse * 7;
  ctx.fillStyle = p.layer === 'lower' ? `rgba(179,95,224,${0.24 + pulse * 0.18})`
    : `rgba(226,179,79,${0.24 + pulse * 0.18})`;
  ctx.beginPath(); ctx.ellipse(0, 7, 17 + pulse * 3, 6 + pulse, 0, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 3;
  if (meta[1] === 'person') {
    const group = p.id === 'refugees' || p.id === 'final-community';
    const people = group ? [-6, 5] : [0];
    for (const px of people) {
      ctx.fillStyle = '#d5b36a'; ctx.beginPath(); ctx.arc(px, -10, group ? 3.7 : 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6a4d3a'; ctx.beginPath(); ctx.moveTo(px - 6, 7); ctx.lineTo(px - 3.5, -5); ctx.lineTo(px + 3.5, -5); ctx.lineTo(px + 6, 7); ctx.closePath(); ctx.fill();
    }
    if (p.id === 'wounded') {   // 包扎带：只表达状态，不写“伤兵”
      ctx.strokeStyle = '#eee3c9'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-4, -11); ctx.lineTo(4, -8); ctx.stroke();
    } else if (p.id === 'retainer') {   // 旧甲与长兵
      ctx.strokeStyle = '#856b4c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(8, -13); ctx.lineTo(8, 8); ctx.stroke();
      ctx.fillStyle = '#b79658'; ctx.beginPath(); ctx.moveTo(8, -16); ctx.lineTo(5, -10); ctx.lineTo(11, -10); ctx.closePath(); ctx.fill();
    } else if (p.id === 'courier') {   // 断旗与信袋
      ctx.strokeStyle = '#85563d'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(7, -13); ctx.lineTo(7, 6); ctx.stroke();
      ctx.fillStyle = '#b85642'; ctx.beginPath(); ctx.moveTo(7, -12); ctx.lineTo(13, -9); ctx.lineTo(7, -5); ctx.closePath(); ctx.fill();
    } else if (group) {   // 流民/请愿者以小篝火与人群辨认
      ctx.fillStyle = '#db843d'; ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(-3, 4); ctx.lineTo(1, 6); ctx.lineTo(4, 2); ctx.lineTo(5, 10); ctx.closePath(); ctx.fill();
    }
  } else if (meta[1] === 'vessel') {
    ctx.fillStyle = '#60432b'; ctx.beginPath(); ctx.moveTo(-12, 5); ctx.lineTo(12, 5); ctx.lineTo(7, 10); ctx.lineTo(-7, 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#493426'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 5); ctx.lineTo(0, -14); ctx.stroke();
    ctx.fillStyle = p.id === 'blackSail' ? '#292936' : '#d4b465';
    ctx.beginPath(); ctx.moveTo(1, -13); ctx.lineTo(11, 1); ctx.lineTo(1, 1); ctx.closePath(); ctx.fill();
  } else if (meta[1] === 'soul') {
    ctx.fillStyle = '#c48ce3'; ctx.beginPath(); ctx.moveTo(0, -16); ctx.bezierCurveTo(10, -6, 8, 6, 0, 9);
    ctx.bezierCurveTo(-9, 5, -8, -6, 0, -16); ctx.fill();
    ctx.fillStyle = '#f0d8ff'; ctx.beginPath(); ctx.arc(-2, -3, 1.5, 0, Math.PI * 2); ctx.arc(3, -3, 1.5, 0, Math.PI * 2); ctx.fill();
  } else if (p.id === 'statue') {
    ctx.fillStyle = '#918579'; ctx.beginPath(); ctx.arc(0, -9, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-8, 6); ctx.lineTo(-5, -3); ctx.lineTo(5, -3); ctx.lineTo(8, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#675f58'; ctx.fillRect(-10, 6, 20, 4);
  } else if (p.id === 'final-debt') {
    ctx.rotate(Math.PI / 4); ctx.fillStyle = '#b86a4a'; ctx.fillRect(-8, -8, 16, 16);
    ctx.strokeStyle = '#f0c87a'; ctx.lineWidth = 2; ctx.strokeRect(-8, -8, 16, 16); ctx.rotate(-Math.PI / 4);
  } else {   // 账簿、家书、禁档：书卷造型，不再靠标题解释
    ctx.fillStyle = '#7f4d2b'; ctx.fillRect(-11, -8, 22, 15);
    ctx.fillStyle = '#d8ad55'; ctx.fillRect(-11, -8, 22, 3);
    ctx.strokeStyle = '#5e371f'; ctx.lineWidth = 1.5; ctx.strokeRect(-11, -8, 22, 15);
    ctx.strokeStyle = '#e8cf96'; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, 5); ctx.stroke();
  }
  ctx.shadowBlur = 0;
  // 小菱星是统一的“可查看故事”交互语汇；具体身份只在悬浮/行动栏显示。
  ctx.translate(0, 18);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = storyAtCurrent() ? '#fff1b9' : '#e5b858';
  ctx.fillRect(-4, -4, 8, 8);
  ctx.strokeStyle = 'rgba(91,61,24,.8)'; ctx.lineWidth = 1; ctx.strokeRect(-4, -4, 8, 8);
  ctx.restore();
}

function storyHitTest(mx, my) {
  if (!storyAtCurrent()) return false;
  if (!storyMarkerNear(mx, my)) return false;
  storyOpenPending();
  return true;
}

function storyCurrentRoom() {
  return S.layer === 'mid' && S.rooms.length ? masterRoom(room(S.player.x, S.player.y)) : null;
}

function storyRevealResource() {
  if (!S.rooms.length) return 0;
  const d = bfsDist(S.player.x, S.player.y);
  const target = S.rooms.filter(r => !r.collapsed && (r.resource || r.shop)
    && !S.explored.has(idx(r.x, r.y)))
    .sort((a, b) => d[idx(a.x, a.y)] - d[idx(b.x, b.y)])[0];
  if (!target) return 0;
  let n = 0;
  for (const r of S.rooms) {
    if (Math.abs(r.x - target.x) + Math.abs(r.y - target.y) <= 1 && !S.explored.has(idx(r.x, r.y))) {
      S.explored.add(idx(r.x, r.y)); n++;
    }
  }
  return n;
}

function storyRaiseAlert(n, reason) {
  if (!S.upper) return;
  if (n > 0 && typeof raiseSkyAlert === 'function') raiseSkyAlert(n, reason);
  else S.upper.alert = Math.max(0, (S.upper.alert || 0) + n);
}

/* Recheck at commit: a story card can remain open while resources change. */
function storyCostChoice(label, resource, amount, reopen, effect, forecast) {
  const pending = S.story && S.story.pending;
  const shownForecast = forecast ? forecast() : null;
  let used = false;
  const reason = () => {
    const missing = Math.max(0, amount - (resource() || 0));
    return missing ? `还缺${missing}${label}` : '';
  };
  const unavailable = reason();
  return {
    disabled: !!unavailable,
    reason: unavailable,
    cb: () => {
      if (used || (pending && (!S.story || S.story.pending !== pending))) return;
      if (pending && !storyAtCurrent()) {
        used = true;
        pending.opened = false;
        log('故事线索不在当前位置，请返回后继续。', 'bad');
        return;
      }
      const problem = reason();
      if (problem || (forecast && forecast() !== shownForecast)) {
        used = true;
        log(problem || '情况已变化，请重新确认当前效果。', 'bad');
        reopen();
        return;
      }
      used = true;
      effect();
    },
  };
}

function storyCostButton(text, label, resource, amount, reopen, effect, forecast, cls) {
  const choice = storyCostChoice(label, resource, amount, reopen, effect, forecast);
  return { t: text + (choice.reason ? `（${choice.reason}）` : ''), cls, disabled: choice.disabled, cb: choice.cb };
}

function storyAlertReduction(n) {
  return Math.min(n, Math.max(0, S.upper.alert || 0));
}

const STORY_EVENTS = {
  ledger: {
    id: 'ledger', layer: 'mid', themes: ['debt'], minDay: 3,
    eligible: () => S.wood >= 6,
    show() {
      const r = storyCurrentRoom();
      const repair = () => Math.max(0, Math.min(15, CONFIG.LIFE_MAX - r.life));
      storyOffer('cache', '旧国账簿', '塌墙里压着父王晚年的征粮簿。最后一页写着这间屋欠下的木料，也写着一家人的名字。', null, [
        storyCostButton(`替他们补账（-6木，房屋+${repair()}）`, '木', () => S.wood, 6, () => STORY_EVENTS.ledger.show(), () => storyFinish('你补上欠额，把名字从账簿里划掉。', 'mercy', () => {
          S.wood -= 6; r.life = Math.min(CONFIG.LIFE_MAX, r.life + 15); updateSafeRoom(r, true);
        }), repair),
        { t: '照旧征收（+12木，房屋-15）', cls: 'secondary', cb: () => storyFinish('旧王朝的账仍然有效，只是如今由你收取。', 'command', () => {
          S.wood += 12; damageRoom(r, 15, '（补征旧账）');
        }) },
      ]);
    },
  },
  wounded: {
    id: 'wounded', layer: 'mid', themes: ['community'], minDay: 3,
    eligible: () => S.ap >= 1,
    show() {
      const r = storyCurrentRoom();
      storyOffer('strag', '起义军的伤兵', '门后藏着当年攻入王都的伤兵。他认得皇族纹章，却没有立刻拔刀。', null, [
        storyCostButton('留下听他讲完（-1 AP，敌情显露）', ' AP', () => S.ap, 1, () => STORY_EVENTS.wounded.show(), () => storyFinish('他指明追兵常走的旧军道，也说出了父王最后一次下令屠城的日子。', 'truth', () => {
          S.ap--; S.beaconDays = Math.max(S.beaconDays || 0, 1);
        })),
        { t: '催他随军（房屋-8，下次溃兵+3）', cls: 'secondary', cb: () => storyFinish('你没有追问旧恨，只让还能走的人跟上。', 'command', () => {
          damageRoom(r, 8, '（伤兵仓促撤离）'); S.story.flags.nextStragBonus = (S.story.flags.nextStragBonus || 0) + 3;
        }) },
      ]);
    },
  },
  letters: {
    id: 'letters', layer: 'mid', themes: ['debt', 'authority'], minDay: 7,
    eligible: () => (S.supplyDenied || 0) > 0,
    show() {
      storyOffer('cache', '辎重里的家书', '被截车队里没有军令，只有守城士卒托人带回乡里的家书。落款仍称你的父亲为“先王”。', null, [
        { t: '公开家书（驻军-4）', cb: () => storyFinish('家书沿军道传开，有人第一次承认王城里守着的也只是普通人。', 'truth', () => {
          S.garrison = Math.max(0, S.garrison - 4);
        }) },
        { t: '拆掉封蜡充作军资（+8木）', cls: 'secondary', cb: () => storyFinish('纸张被点作引火，车架拆成了军资。', 'command', () => { S.wood += 8; }) },
      ]);
    },
  },
  retainer: {
    id: 'retainer', layer: 'mid', themes: ['authority'], minDay: 5,
    eligible: () => S.garrison > 20,
    show() {
      storyOffer('strag', '父王的旧侍卫', '一个失去军籍的老人伏地行礼。他愿再披一次旧甲，但王城也会立刻认出你的旗号。', null, [
        { t: '让旧甲归队（剑+4 盾+2，驻军+3）', cb: () => storyFinish('他带着五名旧伴归队，王城烽火也随即亮起。', 'command', () => {
          S.player.sword += 4; S.player.shield += 2; S.garrison = Math.min(CONFIG.GARRISON_CAP, S.garrison + 3);
        }) },
        { t: '卖掉旧甲（+5币，标出资源）', cls: 'secondary', cb: () => storyFinish('老人没有再跪。他留下旧甲和一张避开王城巡逻的地图。', 'truth', () => {
          S.gold += 5; storyRevealResource();
        }) },
      ]);
    },
  },
  refugees: {
    id: 'refugees', layer: 'mid', themes: ['community'], minDay: 5,
    eligible: () => true,
    show() {
      const r = storyCurrentRoom();
      storyOffer('strag', '门槛外的流民', '一队流民想在你刚整顿的房间里过夜。他们不求军粮，只求追兵经过时别把门打开。', null, [
        { t: '腾出屋角（房屋-8，下次溃兵+3）', cb: () => storyFinish('天亮时，他们中能拿兵器的人留在了你的行军路上。', 'mercy', () => {
          damageRoom(r, 8, '（安置流民）'); S.story.flags.nextStragBonus = (S.story.flags.nextStragBonus || 0) + 3;
        }) },
        { t: '指一条生路（标出资源）', cls: 'secondary', cb: () => storyFinish('你没有留下他们，但给出的路线让双方都记住了附近的补给点。', 'truth', storyRevealResource) },
      ]);
    },
  },
  statue: {
    id: 'statue', layer: 'mid', themes: ['debt', 'authority'], minDay: 8,
    eligible: () => S.wood >= 4,
    show() {
      const r = storyCurrentRoom();
      const repair = () => Math.max(0, Math.min(10, CONFIG.LIFE_MAX - r.life));
      storyOffer('cache', '倒下的父王像', '铜像只剩半张脸：一半是你记得的父亲，一半被起义者凿得看不出人形。', null, [
        { t: '拆作军资（+8木）', cb: () => storyFinish('铜像彻底倒下，行军车上多了一批能用的铆钉。', 'command', () => { S.wood += 8; }) },
        storyCostButton(`扶正并刻下罪名（-4木，房屋+${repair()}）`, '木', () => S.wood, 4, () => STORY_EVENTS.statue.show(), () => storyFinish('你没有抹去父亲的名字，也没有替他的罪行辩护。', 'truth', () => {
          S.wood -= 4; r.life = Math.min(CONFIG.LIFE_MAX, r.life + 10); updateSafeRoom(r, true); S.story.flags.confession = true;
        }), repair, 'secondary'),
      ]);
    },
  },
  blackSail: {
    id: 'blackSail', layer: 'upper', themes: ['authority'], minDay: 5,
    eligible: () => S.gold >= 4,
    show() {
      const forecast = () => `${storyAlertReduction(2)},${Math.max(0, 1 - (S.upper.freeFerryTrips || 0))}`;
      const [alert, trips] = forecast().split(',');
      storyOffer('guide', '黑帆摆渡契', '一艘没有岛籍的黑帆筏靠过来。船主愿替皇族遮掉一段航迹，但他只认失落币。', null, [
        storyCostButton(`买下旧航迹（-4币，警戒-${alert}，免费引渡+${trips}${alert === '0' && trips === '0' ? '；数值无变化' : ''}）`, '币', () => S.gold, 4, () => STORY_EVENTS.blackSail.show(), () => storyFinish('黑帆绕行一夜，敌军失去了你的方向。', 'mercy', () => {
          S.gold -= 4; storyRaiseAlert(-2); S.upper.freeFerryTrips = Math.max(S.upper.freeFerryTrips || 0, 1);
        }), forecast),
        { t: '征用黑帆（两次免费引渡，警戒+2）', cls: 'secondary', cb: () => storyFinish('皇族纹章重新成为征用令，云层里的号角随之响起。', 'command', () => {
          S.upper.freeFerryTrips = (S.upper.freeFerryTrips || 0) + 2; storyRaiseAlert(2, '强征黑帆');
        }) },
      ]);
    },
  },
  apprentice: {
    id: 'apprentice', layer: 'upper', themes: ['community'], minDay: 4,
    eligible: () => !!S.story.flags.ferrymanSlain && S.gold >= 5,
    show() {
      const island = () => S.upper.islands.find(i => i.id === S.story.flags.lastSlainIsland);
      const forecast = () => {
        const isl = island();
        return `${storyAlertReduction(1)},${isl && (isl.ferry !== 'alive' || isl.regrow !== 0) ? 1 : 0}`;
      };
      const [alert, restore] = forecast().split(',');
      storyOffer('strag', '摆渡人的学徒', '被灭口的摆渡人留下一个学徒。他没有求你偿命，只问那座岛是否还需要一个掌篙的人。', null, [
        storyCostButton(`付钱让他回岛（-5币，警戒-${alert}，${restore === '1' ? '恢复摆渡人' : '摆渡人无变化'}）`, '币', () => S.gold, 5, () => STORY_EVENTS.apprentice.show(), () => storyFinish('学徒回到旧岛，重新点亮了不替追兵引渡的暗灯。', 'mercy', () => {
          S.gold -= 5; storyRaiseAlert(-1);
          const isl = island();
          if (isl) { isl.ferry = 'alive'; isl.regrow = 0; }
        }), forecast),
        { t: '让他随军掌篙（一次免费引渡，警戒+1）', cls: 'secondary', cb: () => storyFinish('他接过长篙，却始终没有再问师父的死。', 'command', () => {
          S.upper.freeFerryTrips = (S.upper.freeFerryTrips || 0) + 1; storyRaiseAlert(1, '强留学徒');
        }) },
      ]);
    },
  },
  archive: {
    id: 'archive', layer: 'upper', themes: ['debt', 'authority'], minDay: 7,
    eligible: () => true,
    show() {
      storyOffer('cache', '云上禁档', '巡天吏留下的卷宗证明：父王曾命天空之城封锁逃亡航线。守城士卒中也有人从未读过这份命令。', null, [
        { t: '抄送王城（驻军-4，警戒+1）', cb: () => storyFinish('卷宗从云层落入城内，几面守军旗在夜里消失。', 'truth', () => {
          S.garrison = Math.max(0, S.garrison - 4); storyRaiseAlert(1, '散发禁档');
        }) },
        { t: '卖给收藏家（+6币）', cls: 'secondary', cb: () => storyFinish('真相被锁进另一只箱子，换成了眼前能用的钱。', 'command', () => { S.gold += 6; }) },
      ]);
    },
  },
  courier: {
    id: 'courier', layer: 'upper', themes: ['community', 'authority'], minDay: 6,
    eligible: () => true,
    show() {
      storyOffer('strag', '坠落的传令兵', '敌军传令兵挂在断索上。他手里攥着追捕你的航图，也背着一袋还没发下去的军饷。', null, [
        { t: '改写航图（追兵受诱2天，警戒+1）', cb: () => storyFinish('假的皇族航迹被送回敌营，追兵转向裂缝浮岛。', 'truth', () => {
          S.upper.lureTurns = Math.max(S.upper.lureTurns || 0, 2); storyRaiseAlert(1, '伪造航图');
        }) },
        { t: '取走军饷（+8币）', cls: 'secondary', cb: () => storyFinish('军饷进了你的行囊，追兵仍沿原航线逼近。', 'command', () => { S.gold += 8; }) },
      ]);
    },
  },
  safeport: {
    id: 'safeport', layer: 'upper', themes: ['community'], minDay: 5,
    eligible: () => S.gold >= 4,
    show() {
      const forecast = () => String(storyAlertReduction(2));
      storyOffer('guide', '废弃安全港', '云雾里露出一座旧港。这里曾专门接走逃离王都的人，如今只剩一盏坏掉的港灯。', null, [
        storyCostButton(`修好港灯（-4币，警戒-${forecast()}${forecast() === '0' ? '；警戒已为零' : ''}）`, '币', () => S.gold, 4, () => STORY_EVENTS.safeport.show(), () => storyFinish('港灯只照向平民船，熟悉旧约的摆渡人替你藏起了行踪。', 'mercy', () => {
          S.gold -= 4; storyRaiseAlert(-2);
        }), forecast),
        { t: '拆下航标（两次免费引渡）', cls: 'secondary', cb: () => storyFinish('旧港彻底熄灭，航标成了你军中的捷径。', 'command', () => {
          S.upper.freeFerryTrips = (S.upper.freeFerryTrips || 0) + 2;
        }) },
      ]);
    },
  },
  namedSoul: {
    id: 'namedSoul', layer: 'lower', themes: ['debt', 'community'], minDay: 3,
    eligible: () => S.lower && S.lower.army >= 8,
    show() {
      const forecast = () => `${Math.min(15, Math.max(0, S.lower.rage))},${Math.round(Math.max(0, Math.min(0.1, 0.3 - (S.lower.returnBonus || 0))) * 100)}`;
      const [rage, bonus] = forecast().split(',');
      storyOffer('strag', '记得名字的怨魂', '一名怨魂还记得自己的名字，也记得是父王的征召令把他送进最后一场战斗。', null, [
        storyCostButton(`让八名同袍安息（-8魂，怨气-${rage}，带出+${bonus}%）`, '魂', () => S.lower.army, 8, () => STORY_EVENTS.namedSoul.show(), () => storyFinish('他们没有加入你的军团，却替后来者记住了回家的方向。', 'mercy', () => {
          S.lower.army -= 8; S.lower.rage = Math.max(0, S.lower.rage - 15); S.lower.returnBonus = Math.min(0.3, (S.lower.returnBonus || 0) + 0.1);
        }), forecast),
        { t: '以王旗拘魂（+10魂，怨气+12）', cls: 'secondary', cb: () => storyFinish('名字从他口中消失，十道魂影列入王旗之下。', 'command', () => {
          S.lower.army = Math.min(soulCap(), S.lower.army + 10); S.lower.rage = Math.min(100, S.lower.rage + 12);
        }) },
      ]);
    },
  },
  fatherShadow: {
    id: 'fatherShadow', layer: 'lower', themes: ['debt', 'authority'], minDay: 3,
    eligible: () => S.lower && lowerPlat(S.lower.plat).echo,
    show() {
      const p = lowerPlat(S.lower.plat);
      storyOffer('ambush', '父王的回声', '试炼镜里的人先是你的脸，随后变成父王。他问：若王国只能靠恐惧维持，你会不会做出同样的选择？', null, [
        { t: '听完他的证词（回声消散，怨气-8，魂上限+6）', cb: () => storyFinish('镜中人没有得到宽恕，但你终于听清了他害怕失去什么。', 'truth', () => {
          p.echo = false; S.lower.rage = Math.max(0, S.lower.rage - 8); S.lower.capBonus = (S.lower.capBonus || 0) + 6;
        }) },
        { t: '击碎镜像（回声消散，+8魂，怨气+10）', cls: 'secondary', cb: () => storyFinish('碎片里的每张脸都服从了王旗。', 'command', () => {
          p.echo = false; S.lower.army = Math.min(soulCap(), S.lower.army + 8); S.lower.rage = Math.min(100, S.lower.rage + 10);
        }) },
      ]);
    },
  },
  burial: {
    id: 'burial', layer: 'lower', themes: ['community'], minDay: 3,
    eligible: () => S.treasures.length > 0,
    show() {
      const pending = S.story && S.story.pending;
      const reopen = () => {
        if (!pending || (S.story && S.story.pending === pending)) STORY_EVENTS.burial.show();
      };
      const bonus = Math.round(Math.max(0, Math.min(0.15, 0.3 - (S.lower.returnBonus || 0))) * 100);
      const rage = Math.min(5, Math.max(0, S.lower.rage || 0));
      const forecast = () => `${Math.round(Math.max(0, Math.min(0.15, 0.3 - (S.lower.returnBonus || 0))) * 100)},${Math.min(5, Math.max(0, S.lower.rage || 0))}`;
      let selecting = false;
      let selectionDone = false;
      storyOffer('cache', '无碑葬坑', '这里埋着两边的尸骨：王军、起义军和来不及逃走的人混在一起，早已分不出阵营。', null, [
        storyCostButton(`留下一件宝物作碑（带出+${bonus}%，怨气-${rage}）`, '件宝物', () => S.treasures.length, 1, reopen, () => {
          if (selecting) return;
          selecting = true;
          chooseTreasureFor('选择作碑的宝物', `将消耗所选宝物；带出+${bonus}%，怨气-${rage}。`, (treasure, index) => {
            if (selectionDone) return;
            selectionDone = true;
            if (pending && (!S.story || S.story.pending !== pending)) return;
            if (pending && !storyAtCurrent()) {
              pending.opened = false;
              log('故事线索不在当前位置，请返回后继续。', 'bad');
              return;
            }
            if (!S.lower || S.treasures[index] !== treasure || forecast() !== `${bonus},${rage}`) {
              log('宝物或效果已变化，请重新选择。', 'bad');
              reopen();
              return;
            }
            S.treasures.splice(index, 1);
            storyFinish(`你留下【${treasure.name}】作碑，第一次没有按旗号区分死者。`, 'mercy', () => {
              S.lower.returnBonus = Math.min(0.3, (S.lower.returnBonus || 0) + 0.15); S.lower.rage = Math.max(0, S.lower.rage - 5);
            });
          }, () => {
            if (selectionDone) return;
            selectionDone = true;
            reopen();
          });
        }),
        { t: '唤醒能战者（+12魂，怨气+10）', cls: 'secondary', cb: () => storyFinish('葬坑里还能握住兵器的手全部伸向王旗。', 'command', () => {
          S.lower.army = Math.min(soulCap(), S.lower.army + 12); S.lower.rage = Math.min(100, S.lower.rage + 10);
        }) },
      ]);
    },
  },
  rebelGeneral: {
    id: 'rebelGeneral', layer: 'lower', themes: ['debt', 'authority'], minDay: 4,
    eligible: () => S.lower && S.lower.royalVein !== null,
    show() {
      storyOffer('strag', '起义将军的残魂', '他曾率军撞开王都外门，也亲眼看见胜利后的清算。如今他只问你要王城，还是要另一个王朝。', null, [
        { t: '交换王城地脉（怨气-8，提前标出地脉）', cb: () => storyFinish('他把地脉位置交给你，却拒绝再向任何王旗宣誓。', 'truth', () => {
          S.lower.rage = Math.max(0, S.lower.rage - 8); S.lower.veinStoryRevealed = true;
        }) },
        { t: '收编旧部（部落兵+8，怨气+8）', cls: 'secondary', cb: () => storyFinish('八名残魂重新列阵，只是这一次站在皇族一边。', 'command', () => {
          S.lower.conquered += 8; S.lower.rage = Math.min(100, S.lower.rage + 8);
        }) },
      ]);
    },
  },
  namelessRoad: {
    id: 'namelessRoad', layer: 'lower', themes: ['community'], minDay: 4,
    eligible: () => true,
    show() {
      storyOffer('guide', '没有名字的路', '一串魂火反复走向同一处断崖。没有人记得他们是谁，只记得当年王都关门时，回家的路在这里断了。', null, [
        { t: '陪他们走完一程（怨气-8）', cb: () => storyFinish('魂火在断崖边熄灭，深渊第一次安静下来。', 'mercy', () => {
          S.lower.rage = Math.max(0, S.lower.rage - 8);
        }) },
        { t: '记下断路（下次聚廊少1 AP）', cls: 'secondary', cb: () => storyFinish('你记住了断路的形状，下一次撕开深渊时会少走一步。', 'truth', () => {
          S.lower.storyFoldDiscount = true;
        }) },
      ]);
    },
  },
};

const STORY_FINALS = {
  debt: () => {
    const reduction = () => Math.min(8, Math.max(0, S.garrison));
    return storyOffer('cache', '印玺上的裂痕', '三层的证词彼此吻合：父王不是一夜成为暴君，王朝也不是一夜坍塌。你必须决定这枚印玺还代表什么。', null, [
      storyCostButton(`停军刻下旧罪（-1 AP，驻军-${reduction()}）`, ' AP', () => S.ap, 1, () => STORY_FINALS.debt(), () => storyFinish('裂痕被保留下来，传入王城的不是赦令，而是一份承认。', 'truth', () => {
        S.ap--; S.garrison = Math.max(0, S.garrison - 8); S.story.flags.endingTone = 'truth';
      }), reduction),
      { t: '重铸完整印玺（剑+6 盾+4，驻军+5）', cls: 'secondary', cb: () => storyFinish('完整的印玺召回旧部，也让王城把你当成真正的复辟者。', 'command', () => {
        S.player.sword += 6; S.player.shield += 4; S.garrison = Math.min(CONFIG.GARRISON_CAP, S.garrison + 5); S.story.flags.endingTone = 'command';
      }) },
    ]);
  },
  community: () => storyOffer('strag', '城外请愿', '流民、摆渡人和无名魂火的故事被写在同一张纸上。请愿者不求你替谁复仇，只求进城后别再按旧法清算。', null, [
    { t: '颁下宽赦（劝降驻军上限100）', cb: () => storyFinish('请愿书被盖上印玺，王城里开始有人讨论投降后的明天。', 'mercy', () => {
      S.story.flags.amnesty = true; S.story.flags.endingTone = 'mercy';
    }) },
    { t: '把请愿者编入军中（剑客+8）', cls: 'secondary', cb: () => storyFinish('请愿变成点名册。更多人能活到城门前，但旧法没有改变。', 'command', () => {
      S.player.sword += 8; S.story.flags.endingTone = 'command';
    }) },
  ]),
  authority: () => storyOffer('ambush', '印玺与亡魂', '王旗在夜里无风自振。那些被它召来的活人与亡魂都在等：你会分享这枚印玺的权力，还是再次用它号令一切？', null, [
    { t: '让众人共持印玺（下次入渊带出+10%）', cb: () => storyFinish('印玺被传过许多双手，皇族第一次不是唯一的持有者。', 'mercy', () => {
      S.story.flags.nextLowerCarryBonus = 0.1; S.story.flags.endingTone = 'mercy';
    }) },
    { t: '以印玺号令三军（下一战战力+15%）', cls: 'secondary', cb: () => storyFinish('活人与亡魂同时低头，下一场战斗会很快结束。', 'command', () => {
      S.story.flags.royalFirstBattle = true; S.story.flags.endingTone = 'command';
    }) },
  ]),
};

function storyCanShow() {
  if (S.over || !S.commander) return false;
  if (typeof scenActive !== 'undefined' && scenActive) return false;
  if (typeof document === 'undefined' || !document.body || !document.getElementById) return false;
  if (document.getElementById('travel-event') || document.getElementById('scen-modal')
    || document.getElementById('siege-vision')) return false;
  for (const id of ['overlay', 'help-modal', 'shop-modal']) {
    const el = document.getElementById(id);
    if (el && el.classList && !el.classList.contains('hidden')) return false;
  }
  return true;
}

function storyStep(layer, reason, force) {
  const st = normalizeStoryState();
  st.ticks++;
  if (st.pending) return false;   // 一次只保留一个可探索故事实体，避免连续弹牌
  if ((!force && !storyCanShow()) || !['mid', 'upper', 'lower'].includes(layer)) return false;
  if (S.layer !== layer) return false;
  if (!force && st.ticks - st.lastTick < 2) return false;
  const total = st.counts.mid + st.counts.upper + st.counts.lower;
  if (!st.counts.final && layer === 'mid' && S.day >= 14 && total >= 3) {
    const finalTheme = st.themes.find(t => (st.tone[t === 'community' ? 'mercy' : t === 'debt' ? 'truth' : 'command'] || 0) > 0)
      || st.themes[0];
    const id = `final-${finalTheme}`;
    const at = storyLocation(layer);
    if (!at) return false;
    st.counts.final = 1; st.lastTick = st.ticks; st.seen[id] = true;
    st.pending = { id, layer, at, finalTheme, opened: false };
    st.lastStageDay = S.day;
    log('【旧国回声】金色微光在当前位置凝成了一个故事实体；点击它，或用行动栏免费查看。', 'day');
    if (typeof tutorialEvent === 'function') tutorialEvent('story-sight');
    if (typeof buildActionPanel === 'function') buildActionPanel();
    render();
    return true;
  }
  if (st.counts[layer] >= STORY_LAYER_CAP[layer]) return false;
  const deck = st.deck[layer] || [];
  const event = deck.map(id => STORY_EVENTS[id]).find(e => e && !st.seen[e.id]
    && S.day >= (e.minDay || 1) && (!e.eligible || e.eligible()));
  if (!event) return false;
  st.attempts[layer] = (st.attempts[layer] || 0) + 1;
  if (!force && st.attempts[layer] < 3 && gameRandom() >= 0.42) return false;
  st.attempts[layer] = 0;
  st.seen[event.id] = true;
  st.counts[layer]++;
  st.lastTick = st.ticks;
  st.deck[layer] = deck.filter(id => id !== event.id);
  const at = storyLocation(layer);
  if (!at) return false;
  st.pending = { id: event.id, layer, at, opened: false };
  st.lastStageDay = S.day;
  log('【旧国回声】金色微光在当前位置凝成了一个故事实体；点击它，或用行动栏免费查看。', 'day');
  if (typeof tutorialEvent === 'function') tutorialEvent('story-sight');
  if (typeof buildActionPanel === 'function') buildActionPanel();
  render();
  return true;
}

function storyNotify(kind, data) {
  const st = normalizeStoryState();
  if (kind === 'ferryman-slain') {
    st.flags.ferrymanSlain = true;
    st.flags.lastSlainIsland = data && data.island;
  } else if (kind === 'supply-intercept') st.flags.supplyIntercepted = true;
}

function storySurrenderSupplyNeed() {
  return CONFIG.SURRENDER_SUPPLY_NEED;
}

function storyEpilogue() {
  const { people, army } = storyMorale();
  const towns = people >= 5 ? '城外各村自发拆了路障，接回逃散的人。' : people >= 3 ? '沿途村民为伤兵留了床铺。'
    : people <= -5 ? '征粮簿又传了一代，孩子们学会了听见马蹄就藏粮。' : people <= -3 ? '沿途的村庄关紧了门。' : '';
  const troops = army >= 5 ? '老兵挨家送还了阵亡者的铭牌。' : army >= 3 ? '归队者仍记得彼此的名字。'
    : army <= -5 ? '点名册上只剩军官，士兵早已各奔东西。' : army <= -3 ? '散兵把王旗遗在了渡口。' : '';
  return storyLegacy() + towns + troops;
}
function storyLegacy() {
  const st = S.story;
  if (!st || !st.tone) return '';
  const tone = st.flags && st.flags.endingTone
    || Object.keys(st.tone).sort((a, b) => st.tone[b] - st.tone[a])[0];
  if (tone === 'mercy') return '后来的人说，你带回来的不是旧王朝，而是一份不再按出身清算的约定。';
  if (tone === 'truth') return '后来的人仍争论你的功过，但父王的罪与王国的覆灭终于被写在同一页上。';
  if (tone === 'command') return '后来的人承认你重新夺回了王国，也始终记得那面王旗要求过怎样的服从。';
  return '';
}
