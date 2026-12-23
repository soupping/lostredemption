/* ---------------- 新手教程与帮助（事件驱动引导） ----------------
 * 新手教程 = 四章快速教程（scenarios.js 的 SCEN_QUICK，强制引导连播）；
 * 原九课保留为完整训练场，可从战场手册自由选修；
 * 本文件的气泡仅保留正片售后提醒：撤退点倒计时（第 15 天）、远程打击解锁，
 * 每个触发点只出现一次（localStorage 记忆），画面压暗 + 金色高亮圈。
 * 开场四句背景介绍已并入「开篇 · 三个世界」课时开头，不再独立播放。
 * 首页可选关闭新手引导（lr_tut_enabled=0）。教学演练入口在帮助页（局内），
 * 课程菜单里可随时回看/重练；重置只清空快速教程并立即重播。
 * 触发方式：tutorialEvent(id) 由游戏代码在关键动作处显式调用（先转发给课时推进）；
 * tutorialCheck() 挂在 render() 末尾，处理时间/状态型触发（第 15 天、远程解锁）。 */

const TUT_KEY = 'lr_tut_v1';
const TUT_ON_KEY = 'lr_tut_enabled';
var tutEnabled = true;   // var：拼接测试环境下 init 早于本文件执行，避免 TDZ
try { tutEnabled = (typeof localStorage === 'undefined' ? null : localStorage.getItem(TUT_ON_KEY)) !== '0'; } catch (e) {}
function tutSetEnabled(on) {
  tutEnabled = !!on;
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(TUT_ON_KEY, on ? '1' : '0'); } catch (e) {}
  const chk = typeof document !== 'undefined' && document.getElementById ? document.getElementById('chk-tut') : null;
  if (chk) chk.checked = !!on;
  if (!on && tutActive) {   // 关闭时立即收起正在播放的气泡
    tutActive = null; tutQueue.length = 0;
    const els = tutEls();
    if (els) els.ov.classList.add('hidden');
  }
}
const TUT = {
  retreat: [
    { t: '撤退密道已标出，第 22 天开放。禁卫会封锁出口，可以提前修路、扎营并向安全区机动。' },
    { t: '密道开放后，踏入周围三格警报区会让追兵改向撤退点封堵。营寨可引开附近普通追兵并拖住一天；斥候与堵截队不受诱导。' },
  ],
  'strike-unlock': [
    { t: '你有了远程兵种（龙骑士/投弹手）——「远程打击」已解锁：1 行动点打击 2 格内追兵，<b>不受还击</b>。远程兵种来自上层金岛招募，或下层部落兵带回（5:3:1:1 整编）。攻城时他们还能压制城头弩手，大幅减少登城伤亡。' },
  ],
  'omen-sight': [
    { t: '你可能先在视野外看见一簇<b>紫晶异彩</b>：它只说明附近有异常，不说明是宝物还是伏兵。靠近后才会确认「异象」。异象不是随机弹窗，而是你可以绕开的地图赌局：55% 出现<b>物资、溃兵或军图</b>，45% 是随天数成长的<b>精锐伏兵</b>。要不要踏进去，看你当前兵力。' },
  ],
  'scout-sight': [
    { t: '<b>斥候</b>四步内发现你，两步内报点使追兵次日加速。它会避开大军，也会把发现的营寨位置交给清剿队。' },
  ],
  'blocker-sight': [
    { t: '<b>堵截队</b>按你最近暴露的方向抢占路口，空守两夜后换位。可以佯动后转向，也可破墙绕行。营寨无法诱导它。' },
  ],
  'supply-sight': [
    { t: `<b>补给车队</b>不会追你，它正把援军送往王城。每波最强、载货最多的一支会标成橙旗<b>重载车队</b>，并对应一个橙色<b>辎道关口</b>：亲自赶到关口花 1 建设点即可截断，并固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材，但没有军需、炸弹或攻城槌。重载被截后，同批尚在途的普通车队停一夜；普通车仍须迎击，才算截获。` },
  ],
  'story-sight': [
    { t: '地图上被<b>金色微光与小菱星</b>围住的人、物、舟具或魂影，就是旧国回声。地图不会直接写出它的身份；抵达后点击实体，或使用行动栏里的“查看”（0 消耗）。你的选择会改变资源、军队、王城或结局回响。' },
  ],
  'xbcamp': [
    { t: '一座<b>弩手营</b>！全军每天可在任意弩手营征招一次：花 1 行动点 + 8 木，获得至多 3 名弩手，不消耗剑客。弩手被追兵撞上时战力 ×1.3；留守营寨后会把它变成<b>哨营</b>，每晚自动射击 2 格内一支敌军，破营前还会最后伏击。' },
  ],
  'base-sight': [
    { t: '你发现敌方大本营了！四面金墙没有门。普通金墙耐久2，铁壁金墙3。一锤减1，一弹减2。侧门、地脉与劝降可绕过金墙。' },
  ],
};

/* ---------------- 战场 Tip：按层常驻速览 + 条件提醒 ----------------
 * 面板先给当前层最必要的路线认知；条件 Tip 只解释“为什么此刻要留意”。
 * 完整数值仍留在战场手册，不遮地图、不阻断操作，并与教程开关相互独立。 */
const TIP_KEY = 'lr_tip_v2';
const LAYER_TIPS = {
  mid: ['中层 · 路线与攻城', [
    '每天 3 AP + 1 建设点；建设点用于营寨、隔断和截重载车队。',
    '普通追兵可用营寨拖住；斥候和堵截队要换路或处理。',
    '普通金墙耐久2，铁壁金墙3；一锤减1，一弹减2。',
  ]],
  upper: ['上层 · 云路与内应', [
    `训练航距最多 +${SKY.TRAIN_RANGE_CAP} 格，封顶仍练攻防并加警戒；日结也推进地面。`,
    '金岛雇龙骑、投弹；摆渡人决定引渡和安全港航线。',
    `3 座安全港后可夺巡天台：关箭楼，或开永久侧门并削减最多 ${SKY.SIDE_GATE_GARRISON_LOSS} 驻军。`,
  ]],
  lower: ['下层 · 深渊远征', [
    '首次踏足新平台免费；每趟最多 12 天，返回时地面会推进。',
    '征服或议价换部落兵；怨气越高，能带回的兵越少。',
    '空间构筑只花 AP：筑路 1、徙台 2、聚廊 3；聚廊永久免费。',
    `地脉设施牺牲 ${earthSiegeCost('arrow')} 部落兵，王庭 ${earthSiegeCost('assault')}；本趟仅一次。`,
  ]],
};
var TIPS = {
  retreat: ['撤退密道已标定', '第 22 天开放。进入周围三格会引来封堵；普通追兵可被营寨拖住，斥候和堵截队不受诱导。'],
  'strike-unlock': ['远程打击已解锁', '花 1 行动点攻击 2 格内追兵，且不受还击。龙骑和投弹也会在攻城时压制箭雨。'],
  'omen-sight': ['异象是主动路线赌局', '紫晶异彩只说明附近有异常；靠近才确认异象，踏入后才揭晓收益或伏兵。它可以绕开，不是随机弹窗。'],
  'scout-sight': ['斥候正在报信', '斥候距你 2 格内时，次日全体追兵多走一步。消灭它要花一天，也可以换路甩开。'],
  'blocker-sight': ['堵截队占住要道', '堵截队逼近后会停在三格外卡住通路，而且不会受营寨诱导。可正面击破、破墙绕行或主动改变路线。'],
  'supply-sight': ['补给车队正在进城', `重载车对应辎道关口，花 1 建设点可截断并固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材（无军需）；重载被截后，同批尚在途的普通车停一夜，仍须迎击。`],
  'supply-blockade': ['辎道已经截断', `重载增援不会进城，固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材但没有军需；护卫转成追兵。同批尚在途的普通车停一夜，并未被截获。`],
  'story-sight': ['金色菱星代表旧国回声', '金色微光中的人、物或魂影都是故事实体。抵达后点击它，或点行动栏“查看”；查看不耗行动点。'],
  xbcamp: ['弩手营是营寨火力来源', '每天全军花 1 AP + 8 木可征招至多 3 名弩手。把弩手留在营寨，就会变成射程 2 格的哨营。'],
  'xbcamp-sentry': ['发现弩手营：可建立远射哨营', '每天全军可征招一次弩手。留守营寨后，哨营每夜射击 2 格内一支敌军，破营前还会伏击。'],
  'special-isles': ['金岛提供两种主动远程兵', '龙骑士狙击 2 格内最强敌军；投弹手轰炸目标房内全部敌军。两者都不受还击，也能压制箭雨。每场胜利后，投弹手还会轰炸同处尚未交战的敌军：每 2 名投弹手歼敌 1 人；被轰炸直接消灭的上层追兵没有交战赏金。'],
  'tribe-0': ['獠牙兽人：高风险高回报', '这类部落战力更强，但征服后额外多给部落兵。先看战力预估，再决定征服、献宝议价或绕开。'],
  'tribe-1': ['蛛群：数量与英魂回收', '蛛群规模更大；战斗伤亡会回收更多英魂，适合兵力充足时持续作战。'],
  'tribe-2': ['石灵：更少的净损失', '石灵善守；战胜后会减免部分净损，适合想稳步收编部落兵时挑战。'],
  'base-sight': () => ['王城实况', typeof baseSightReport === 'function'
    ? baseSightReport()
    : '驻军只接收成功抵达的补给车队。常规破墙需要攻城槌；侧门、地脉和劝降可改变进城方式。'],
  'ram-found': ['金墙耐久', '普通金墙两锤，铁壁金墙三锤；第一次留下的裂痕不会复原。'],
  'supply-raid': ['车队已经被截断', '这批增援不会抵达王城；缴获归你，但失去辎重的残余护卫仍可能转成追兵。'],
  camp: ['营寨保的是撤退路线', '营寨会吸引附近普通追兵并拖住一天；斥候和堵截队不会上当。把它建在退路上。'],
  safehouse: ['整备据点开始运转', '生命高于 120 时激活：当天首次训练或招募少花 1 行动点，追兵当夜不能闯入。进入过据点，日结会扣维护生命。'],
  upper: () => ['上层与地面共用日历', `训练、推岛和日结都会提高警戒，让追兵更强、引渡更远。训练额外航距最多 +${SKY.TRAIN_RANGE_CAP} 格，封顶仍正常提升攻防并增加警戒。上层日结同时推进地面追兵、补给和撤退日期，返回不重复补日。离开上层清零警戒，每道中层裂缝只能上行一次。`],
  watchtower: () => ['远景发现·巡天台', `先建 3 座安全港，再击败 45 名守卫，可选择关闭箭楼，或打开一面永久侧门并削减最多 ${SKY.SIDE_GATE_GARRISON_LOSS} 名驻军（不低于驻军下限，不重复发奖）。侧门不免箭雨、不改变攻防倍率，仍需正规军夺城。信标会指示方向。`],
  assimilate: ['安全港航线建立', '花 2 AP + 3 失落币招安摆渡人：安全港之间免费，敌军抵港会被拒载一夜。'],
  'sky-alert': ['天空警戒升高', '本次上层停留越久，追兵越强、每夜能引渡越远。离开上层会清零；精确上限见战场手册。'],
  lower: ['下层只受行动点与十二天限制', '首次踏足新平台不耗行动点。空间构筑随怨气变化：筑路 1、徙台 2、裂渊聚廊 3 AP。'],
  'vein-rumor': ['深渊传闻·王城地脉', '怨气达到 70 后，王城地脉投影会显现。用裂渊聚廊连到它，可建立绕过金墙的突袭路线。'],
  rage35: ['空间波动·筑路', '现在可花 1 行动点修一条永久通道。它便宜稳定，但敌我都能走；怨气到 50 后会变成徙台。'],
  rage50: () => ['空间波动·徙台', `${S.lower && S.lower.rage < 50 ? '今夜后将转为“徙台”。' : '现在是“徙台”。'}花 2 行动点移动整座平台，军队、资源和污染会随台移动；近处接驳，过远旧路绷断。`],
  rage60: ['叛军风险已出现', '怨气达到 60 后，每夜都有倒戈风险。新叛军先萌芽一夜，再占据平台；与它保持连通会额外推高怨气。'],
  rage70: () => ['裂渊聚廊与王城地脉', `${S.lower && S.lower.rage < 70 ? '今夜后将转为“裂渊聚廊”，地脉也会显现。' : '现在可用“裂渊聚廊”，地脉也已显现。'}它能直连远台并永久免费，但盘踞叛军会沿连续聚廊一夜走两段。`],
  'vein-linked': () => ['王城地脉已经接通', `聚廊已扎入地脉。高怨气时前往入口平台：箭楼或军械库各需 ${earthSiegeCost('arrow')} 名部落兵，王庭需 ${earthSiegeCost('assault')} 名；本趟仅一次，取消不占机会。`],
  rebel: ['叛军路线已经公开', '虚线箭头是它下一夜的路线；多支叛军共路会合并显示。切断路线可让它停一夜，彻底隔离后会衰减；两跳内不能主动撤离。'],
  'rebel-pollution': ['平台遭到污染', '污染平台不能休整，首次进入会增加 3 怨气。污染随徙台移动；叛军不再续染后的下一夜才会消退。'],
  'earth-siege': () => ['地脉突袭条件已成', `站在已接通的地脉平台，怨气至少 70：设施牺牲 ${earthSiegeCost('arrow')} 名部落兵，王庭 ${earthSiegeCost('assault')} 名，确认后怨气 +5、本趟机会用尽；取消不扣资源。随行正规军参战，不是怨魂；绕过金墙、箭雨与敌军军械克制。兵不足时王庭灰显并显示缺口；设施均已处理则最低需 ${earthSiegeCost('assault')} 名。王庭失败终局，设施受挫扣除代价后残部撤回。`],
};

var tipSeen = {};
try { tipSeen = JSON.parse((typeof localStorage !== 'undefined' ? localStorage.getItem(TIP_KEY) : null) || '{}'); } catch (e) { tipSeen = {}; }
var tipActive = null;
var tipLayer = null;
function tipSave() {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(TIP_KEY, JSON.stringify(tipSeen)); } catch (e) {}
}
function tipEls() {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return null;
  let el = document.getElementById('tip-panel');
  if (!el) {
    el = document.createElement('aside');
    el.id = 'tip-panel';
    el.classList.add('collapsed');
    el.innerHTML = '<button class="tip-toggle" type="button" aria-expanded="false">'
      + '<b>战场提示</b><span class="tip-layer"></span><span class="tip-fold">▾</span></button>'
      + '<div class="tip-body"><div class="tip-title"></div><div class="tip-text"></div><div class="tip-progress"></div></div>';
    el.querySelector('.tip-toggle').addEventListener('click', () => {
      const opening = el.classList.contains('collapsed');
      el.classList.toggle('collapsed', !opening);
      el.querySelector('.tip-toggle').setAttribute('aria-expanded', String(opening));
    });
    const host = isMobileTouchLayout() ? document.getElementById('room-panel') : document.body;
    host.appendChild(el);
  }
  return el;
}
function tipSetContent(el, cap, title, lines) {
  el.querySelector('.tip-layer').textContent = cap;
  el.querySelector('.tip-toggle b').textContent = tipActive ? title : '战场提示';
  el.classList.toggle('event-tip', !!tipActive);
  el.querySelector('.tip-title').textContent = title;
  el.querySelector('.tip-text').textContent = lines.map(line => `• ${line}`).join('\n');
  tipRefreshProgress(el);
}
function tipProgressLines() {
  if (typeof S === 'undefined') return [];
  if (S.layer === 'upper' && S.upper) {
    const U = S.upper, ports = U.islands.filter(i => i.assimilated).length;
    const watch = U.watchtowerId === null ? null : U.islands[U.watchtowerId];
    if (!watch) return [];
    if (watch.watchDefeated) return ['巡天台密约：已完成'];
    return [`巡天台：安全港 ${ports}/3 · 守卫 45 · ${ports >= 3 ? '可夺取' : '先立不沉之誓'}`];
  }
  if (S.layer === 'lower' && S.lower) {
    const L = S.lower;
    if (L.underpassUsed) return ['王城地脉：本趟突袭已经完成'];
    if (L.rage < 70) return [`王城地脉：怨气 ${Math.round(L.rage)}/70 后显现`];
    if (!L.veinLinked) return ['王城地脉：投影已显现 · 用裂渊聚廊直接选它为终点'];
    const minimumCost = earthSiegeMinimumCost(), assaultCost = earthSiegeCost('assault');
    const readiness = L.conquered < minimumCost ? `当前目标还差 ${minimumCost - L.conquered} 名部落兵`
      : L.conquered < assaultCost ? `设施可突袭，王庭还差 ${assaultCost - L.conquered} 人`
      : '王庭突袭已就绪';
    return [`地脉入口 #${L.veinNode} · 部落兵 ${L.conquered}（最低 ${minimumCost}） · ${L.veinNode === L.plat ? readiness : `前往入口平台；${readiness}`}`];
  }
  return [];
}
function tipRefreshProgress(el) {
  if (!el) return;
  const p = el.querySelector('.tip-progress');
  if (!p) return;
  const lines = tipProgressLines();
  p.textContent = lines.join('\n');
  p.classList.toggle('hidden', !lines.length);
}
/* 切层时更新对应速览；不替玩家展开面板。 */
function tipLayerSync() {
  if (typeof S === 'undefined' || !LAYER_TIPS[S.layer]) return;
  const el = tipEls();
  if (!el || tipLayer === S.layer) return;
  tipLayer = S.layer;
  tipActive = null;
  const [title, lines] = LAYER_TIPS[S.layer];
  const cap = (typeof UI !== 'undefined' && UI[S.layer]) ? UI[S.layer].name : title;
  tipSetContent(el, cap, title, lines);
  el.querySelector('.tip-toggle').setAttribute('aria-expanded', String(!el.classList.contains('collapsed')));
}
function tipShow(id) {
  const src = TIPS[id], data = typeof src === 'function' ? src() : src, el = tipEls();
  if (!data || !el) return;
  tipActive = id;
  const cap = (typeof S !== 'undefined' && typeof UI !== 'undefined' && UI[S.layer]) ? UI[S.layer].name : '条件提醒';
  tipSetContent(el, cap, data[0], [data[1]]);
}
function tipEvent(id, urgent) {
  if (!TIPS || !TIPS[id] || tipSeen[id]) return;
  if (typeof S === 'undefined' || S.over) return;
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished) return;
  if (!urgent && tipActive && !tipEls().classList.contains('collapsed')) return;
  tipSeen[id] = 1; tipSave();
  tipShow(id);
}
function tipCheck() {
  if (typeof S === 'undefined' || S.over || !S.commander) return;
  tipLayerSync();
  if (S.layer === 'mid') {
    const r = typeof room === 'function' ? masterRoom(room(S.player.x, S.player.y)) : null;
    if (r && typeof safeRoomActive === 'function' && safeRoomActive(r)) tipEvent('safehouse');
    if (r && r.camp) tipEvent('camp');
  } else if (S.layer === 'upper' && S.upper) {
    if ((S.upper.alert || 0) > 0) tipEvent('sky-alert');
    if (S.upper.islands.some(i => i.assimilated)) tipEvent('assimilate');
  } else if (S.layer === 'lower' && S.lower) {
    const L = S.lower;
    const inLesson = typeof scenActive !== 'undefined' && scenActive && !scenActive.finished;
    const forecast = typeof lowerRageForecast === 'function' ? lowerRageForecast(L) : null;
    const nightRage = forecast ? forecast.nightRage : L.rage;
    if (L.rage >= 70 || nightRage >= 70) {
      if (!L.veinRevealShown && !inLesson && L.royalVein !== null) {
        if (L.rage >= 70) {
          L.veinRevealShown = true;
          const vein = typeof lowerPlat === 'function' ? lowerPlat(L.royalVein) : null;
          if (vein && typeof queueLandmarkFocus === 'function') queueLandmarkFocus('lower', vein.x, vein.y, 'royal-vein', 0, 2400);
        }
        tipEvent('rage70', L.rage >= 70);
      } else tipEvent('rage70');
    } else {
      if (L.rage >= 35) tipEvent('rage35');
      if (L.rage >= 50 || nightRage >= 50) tipEvent('rage50');
      if (L.rage >= 60 || nightRage >= 60) tipEvent('rage60');
    }
    if (L.veinLinked && L.veinNode === L.plat && L.rage >= 70 && L.conquered >= earthSiegeMinimumCost() && !L.underpassUsed) tipEvent('earth-siege');
  }
  tipRefreshProgress(tipEls());
}

var tutSeen = {};
try { tutSeen = JSON.parse((typeof localStorage !== 'undefined' ? localStorage.getItem(TUT_KEY) : null) || '{}'); } catch (e) { tutSeen = {}; }
function tutSave() {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(TUT_KEY, JSON.stringify(tutSeen)); } catch (e) {}
}

var tutQueue = [];
var tutActive = null;   // { id, step }

/* 跳过引导：结束本次全部气泡（仅本局生效，不改首页选择），防止误点后被气泡缠身 */
function tutSkip() {
  tutActive = null; tutQueue.length = 0;
  tutEnabled = false;
  const els = tutEls();
  if (els) els.ov.classList.add('hidden');
  if (typeof log === 'function') log('已跳过引导。随时可在右上角 ? 重看教程。', 'day');
}

/* 覆盖层 DOM（延迟创建 + 模块级缓存；测试桩无 body 时安全跳过） */
var tutElsCache = null;
function tutEls() {
  if (tutElsCache) return tutElsCache;
  if (typeof document === 'undefined' || !document.body || !document.createElement) return null;
  const ov = document.createElement('div');
  ov.id = 'tut-overlay';
  ov.className = 'hidden';
  ov.innerHTML = '<div id="tut-spot"></div><div id="tut-box"><div id="tut-text"></div>' +
    '<div id="tut-foot"><span id="tut-step"></span><span id="tut-skip">跳过引导</span><span id="tut-hint">点击继续 ▸</span></div></div>';
  document.body.appendChild(ov);
  ov.addEventListener('click', tutNext);
  const skip = ov.querySelector('#tut-skip');
  if (skip && skip.addEventListener) skip.addEventListener('click', (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    tutSkip();
  });
  const q = (s) => ov.querySelector(s);
  tutElsCache = { ov, spot: q('#tut-spot'), box: q('#tut-box'), text: q('#tut-text'), step: q('#tut-step') };
  return tutElsCache;
}

function tutShow() {
  if (!tutActive) return;
  const els = tutEls();
  if (!els) return;   // 无 DOM 环境：仅推进状态，不渲染
  const steps = TUT[tutActive.id];
  const st = steps[tutActive.step];
  const { ov, spot, text, step } = els;
  text.textContent = st.t;
  step.textContent = steps.length > 1 ? `${tutActive.step + 1} / ${steps.length}` : '';
  // 高亮圈：锚定元素则挖洞聚焦，否则全屏压暗
  let anchored = false;
  if (st.sel && document.querySelector) {
    const el = document.querySelector(st.sel);
    if (el && el.getBoundingClientRect) {
      const r = el.getBoundingClientRect();
      if (r && r.width) {
        spot.style.display = 'block';
        spot.style.left = (r.left - 8) + 'px';
        spot.style.top = (r.top - 8) + 'px';
        spot.style.width = (r.width + 16) + 'px';
        spot.style.height = (r.height + 16) + 'px';
        anchored = true;
      }
    }
  }
  if (!anchored) spot.style.display = 'none';
  ov.classList.remove('hidden');
}

function tutNext() {
  if (!tutActive) return;
  tutActive.step++;
  if (tutActive.step < TUT[tutActive.id].length) { tutShow(); return; }
  // 本触发点播完：标记已见，关闭覆盖层，播队列下一条
  tutSeen[tutActive.id] = 1; tutSave();
  tutActive = null;
  const els = tutEls();
  if (els) els.ov.classList.add('hidden');
  if (tutQueue.length) { tutActive = { id: tutQueue.shift(), step: 0 }; tutShow(); return; }
  tutorialCheck();   // 气泡全部播完：立即检查后续触发
}

/* 顶栏「跳过教学」：课程中=标记全课完成直奔正片；正片中=本局不再弹气泡 */
function tutTopSkip() {
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished
    && typeof scenSkipAll === 'function') { scenSkipAll(); return; }
  tutSkip();
}

/* 事件触发入口（游戏代码调用）。只出现一次；正在播放时排队。
 * 先转发给教学演练监听，再走教程逻辑（教学局内 tutEnabled=false 但场景仍收事件）。 */
function tutorialEvent(id, urgent) {
  if (typeof scenarioOnEvent === 'function') scenarioOnEvent(id);
  tipEvent(id, urgent);
  if (TIPS && TIPS[id]) return;   // 已由非模态 Tip 解释，避免紧接着再弹同内容的遮罩气泡
  if (!tutEnabled) return;
  // 强制引导（演练课）进行中：不做事后解释气泡
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished) return;
  if (!TUT[id] || tutSeen[id]) return;
  if (typeof S !== 'undefined' && S.over) return;
  if (tutActive) { if (tutActive.id !== id && !tutQueue.includes(id)) tutQueue.push(id); return; }
  tutActive = { id, step: 0 };
  tutShow();
}

/* 状态/时间型触发：挂在 render() 末尾 */
function tutorialCheck() {
  if (typeof scenGuideDom === 'function') scenGuideDom();   // 教学引导的按钮高亮同步
  if (typeof scenGoalTick === 'function') scenGoalTick();   // 实战态势板
  if (typeof S === 'undefined' || S.over) return;
  tipCheck();
  if ((S.retreatPlan || S.retreat) && S.layer === 'mid') tutorialEvent('retreat');
  // 首次拥有远程兵种：提示远程打击解锁（按钮此前是隐藏的）
  if (S.commander && (S.player.dragoon > 0 || S.player.bomber > 0)) tutorialEvent('strike-unlock');
}

function tutorialReset() {
  tutSeen = {}; tutSave();
  // 默认新手教程 = 四章快速路线；完整训练场的选修记录不随之清空。
  if (typeof SCEN !== 'undefined' && typeof scenDone !== 'undefined' && typeof scenSave === 'function') {
    const list = typeof SCEN_QUICK !== 'undefined' ? SCEN_QUICK : SCEN;
    for (const s of list) scenDone[s.id] = 0;
    scenSave();
  }
  tutSetEnabled(true);   // 重置即重新开启引导
  if (typeof log === 'function') log('快速教程已重置：下次「开始突围」将从第一章重新开始。', 'day');
}

/* ---------------- 帮助页（按所在层过滤，只讲"怎么做"） ---------------- */
function helpHtml() {
  const secs = [];
  const account = typeof svApi !== 'undefined' ? svApi : null;
  const retention = account && !account.offline && Number.isFinite(account.ttlDays)
    ? `${account.desktop ? '本地存档' : '云存档'}保留 ${account.ttlDays} 天，按最近存档时间计算。`
    : '存档保留期以登录后的主页显示为准。';
  secs.push(
    `<h3>这一局怎样结束</h3>
<p>完成一项即可：<b>第 22 天从撤退点离开</b>，或<b>夺回王城</b>。先留好撤离通路，再看当前资源适合怎样进城；计划随时可以换。</p>
<h3>撤离与夺城</h3>
<div class="help-plan">
  <div class="help-plan-card"><b>撤退保全</b><span>第 22 天抵达撤退点。</span><em>兵力不足时的稳妥终局；营寨只争取脱身时间。</em></div>
  <div class="help-plan-card"><b>工程破城</b><span>金墙耐久 ${wallStrength()}。</span><em>一锤减1，一弹减2并削减驻军。</em></div>
  <div class="help-plan-card"><b>巡天台内应</b><span>3 座安全港后夺巡天台。</span><em>关闭箭楼，或开永久侧门并削减最多 ${SKY.SIDE_GATE_GARRISON_LOSS} 驻军；侧门不免箭雨。</em></div>
  <div class="help-plan-card"><b>地脉突袭</b><span>怨气 70、接通地脉；设施 ${earthSiegeCost('arrow')} / 王庭 ${earthSiegeCost('assault')} 名部落兵。</span><em>正规军绕过金墙，直接打王庭、箭楼或军械库；本趟一次。</em></div>
  <div class="help-plan-card"><b>断粮劝降</b><span>截 ${CONFIG.SURRENDER_SUPPLY_NEED} 支车队含 1 支重载，实际断粮累计 ${CONFIG.SURRENDER_BLOCKADE_NIGHTS} 个世界夜，当前驻军上限 ${surrenderGarrisonLimit()}。</span><em>当前须仍断粮；到货暂停但保留夜数，再截一车恢复。到中层城墙外花 1 AP，无固定日期。</em></div>
</div>
<p class="help-plan-note"><b>怎么选：</b>撤退与夺城是两个终局；后四项是不同的夺城入口。看见机会再投入，随时可以换路。</p>
<h3>用小地图找机会</h3>
<p>点战场态势里的机会卡，小地图会圈出目标。金色实线是已知通路，虚圈叉号表示尚不可达；上层只标直达航线。定位不会自动移动，也不保证沿途安全或行动点足够。</p>
<h3>三层怎么互相供给</h3>
<p><b>中层</b>养兵、躲追兵、最终突围。<b>上层</b>用失落币招特殊兵。<b>下层</b>把阵亡者转为怨魂，再带部落兵回到中层。</p>
<h3>今天能做几件事</h3>
<p>每天基础 <b>3 行动点</b>用于移动、战斗、破墙和征招；另有 <b>1 建设点</b>，用于营寨、隔断或截断重载车队。行动点和建设点通常不结转；玄璜「营造」满级每日多 1 行动点。结束当天后，追兵会推进。</p>
<h3>兵种相克</h3>
<p>刀盾 → 火油 → 长枪 → 游骑 → 刀盾。别单练一种兵：队伍里什么兵最多，对面专门克它。</p>
<p><b>盾墙</b>：至少 5 名盾兵掩护远程时，龙骑、投弹手和弩手战力提高 15%，盾兵伤亡增加 10%。投弹手进攻箭楼、军械库时自身战力另加 50%。</p>
<p><b>弩手</b>不参与相克；被接战时战力 ×1.3，营寨两格内防守再加 15%。</p>
<h3>民心与军心</h3>
<p>每点民心使剑客、盾兵每次多招 1 人，劝降上限提高 2 人。每点军心让超编逃散率比基础值低 10%，深渊带出率提高 2 个百分点。负值反向生效。军心达到 3 后，减员优先保留精锐。</p>`);
  if (S.layer === 'mid') secs.push(
    `<h3>先保房子，再养军队</h3>
<p>房间生命决定容量。住不下就破普通墙合房；房子受损就休息修补。训练会磨损房子：攻击提高剑客、龙骑、投弹手与弩手战力，防御只提高盾兵战力，不是全军减伤。招募受容量限制，挖宝不耗行动点。</p>
<h3>追兵来了怎么办</h3>
<p>普通追兵会分路追击，也会被营寨引开。斥候四步、其余追兵两步内能发现你。连续两天失去接触，追兵改搜旧位置。堵截队预测路口，空守两夜就换位。清剿队只调查已发现的工事，先围一夜再攻打。</p>
<h3>战场与王城</h3>
<p>${mapBrief()}。天然合房共用生命，双格115、三格125、四格135，休整后才能激活据点。合房内部移动不耗行动点。</p>
<h3>战争日程</h3>
<p>第15天公布两座撤离门，第22天开放。花1建设点和8木把一座营寨升级为接应营寨。在营内花1行动点传送到最近撤离门三步外，没有安全落点时依次找四步、五步。落地触发警报，仍可攻城。取消不扣费，使用后保留营寨和弩手，全局仅一次。</p>
<p>进入王城四格范围会召回最近的一支外调禁卫，每局一次。回防部队每夜行进两步，抵达城门后余兵并入驻军。可用营寨、封门或正面拦截拖住它。</p>
<p>本局王城有${S.war?.standing ?? 75}名常备军和60名禁卫。第8、15、22天每次最多外调20人，驻军不足时少派或停派。被击败的禁卫掉落攻城槌。断粮后第22天起，邻格孤立且不超过10人的普通追兵，若容量足够可在夜间自动收编。</p>
${WAR_PHASES.map(p => `<p>第${p.day}天 · ${p.name}：${p.hint}。</p>`).join('')}
<h3>先看重要动静</h3>
<p>视野外的营寨、哨营或隔断被破，蹂躏塌房与增援入境，都会出现在战场态势和小地图青色标记中。异象是可绕开的战斗赌局；金色菱星是抵达后可免费查看的故事实体。</p>
<details class="help-more"><summary>展开攻城、补给与工事细则</summary>
<p><b>攻城槌</b>来自资源房、商店或车队，最多带两具；每次撞金墙花 1 AP 和 1 耐久，本局整墙需${wallStrength()}次。炸弹直接把一间房变为永久焦土。破口后每天可发动一次局部攻城；箭楼会造成登城箭雨，军械库会提供守军战力。</p>
<p><b>营寨</b>侦察 4 格内的敌军，在战场态势预报今夜动向。留守弩手建成哨营，每晚射击 2 格内一队敌军，让它次日少走一步。冲营时每名留守弩手再伏击 2 人。追兵断路后要靠近隔断或封门，花一夜拆除，不能当夜穿过。</p>
<p><b>补给</b>名义出发日为第 7、14、21、28 天；上一批车队仍在途中时延后，清空后每次只出发一批，不重叠也不丢批次。橙旗重载车队有同色辎道关口；赶到关口花 1 建设点可断供，并固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材（没有军需、炸弹或攻城槌）。重载被截后，同批尚在途的普通车队下次地面行军时停一夜；车队不会自动被截获，已入城的不受影响。驻军只从成功入城的车队获得增援。</p>
<p><b>断粮劝降</b>累计截断至少 ${CONFIG.SURRENDER_SUPPLY_NEED} 支车队（含 1 支重载）后取得封锁资格；实际断粮累计 ${CONFIG.SURRENDER_BLOCKADE_NIGHTS} 个地面世界夜、当前仍断粮、驻军为 1–${surrenderGarrisonLimit()}（已计民心与赦免）即可劝降，无固定日期。断粮每世界夜减最多 ${hungerLoss()} 驻军，最低 ${CONFIG.STARVE_FLOOR}；已低于下限不增兵，仍累计夜数，不会自动获胜。只有补给真正入城才暂停断粮与计夜，已赚夜数保留；边境出现车队不算入城，再截任意一支即可恢复。上层过夜只计一次；下层本地夜不计，真实返回时按外界流逝夜数结算。条件齐备后到中层城墙外花 1 AP 劝降，无需破墙。</p></details>`);
  if (S.layer === 'upper') secs.push(
    `<h3>引渡与警戒</h3>
<p>一座安全港就能指定已探索的下潜落点。两港可转运一名特种兵或两枚失落币，抵港取回。三港提供一次空援：让一支可见追兵停一夜，或将登城箭雨削弱 20%。夺取巡天台后，首次攻城的敌方战力降低 10%，局部进攻也会消耗这次机会。</p>
<p>近岛引渡免费，远岛消耗行动点。跳岛会推远出发岛；花 1 建设点可推别的岛，红圈表示追兵明夜能抵达的岛。</p>
<p>训练、推岛和结束当天都会增加<b>警戒</b>，让追兵更强、引渡更远；离开上层就清零。每道中层裂缝只能上行一次。训练额外航距每次 +${SKY.TRAIN_RANGE_STEP} 格，最多累计 +${SKY.TRAIN_RANGE_CAP} 格；接近封顶时只增加剩余额度。封顶后训练仍正常提升攻防、警戒 +1，不再增加航距；其他免费远航奖励另计。</p>
<p>上层与地面共用世界日历：每次日结，地面追兵、补给、断粮和撤退节点也推进一夜；返回地面不再补算停留天数。</p>
<h3>安全港是长期投资</h3>
<p>花 2 AP + 3 失落币招安摆渡人：安全港之间永久免费，敌军到港会被拒载一夜。建成 3 座后可挑战巡天台，选择关箭楼，或开永久侧门并一次性削减最多 ${SKY.SIDE_GATE_GARRISON_LOSS} 名驻军（不低于驻军下限；已低于下限不会增兵）。侧门是永久金墙破口，不免箭雨、不改变攻防倍率，仍需正规军战胜驻军。</p>
<details class="help-more"><summary>展开摆渡人和雇佣细则</summary>
<p>摆渡人被追兵猎杀后 2 天恢复；离岛灭口后锚定 3 天。花 3 失落币可立即雇佣接替者。金岛能雇龙骑士、投弹手，普通岛有佣兵；失落币也能带回中层兑换木材。</p></details>`);
  if (S.layer === 'lower') secs.push(
    `<h3>进入前：时间和兵力</h3>
<p>每趟最多 12 天。地面流逝天数在入渊时确定，显示在顶栏，返回时才逐夜结算；深渊本地过夜不逐天推进地面。中、上层阵亡者会进入英魂池，入渊后成为怨魂。首次踏足新平台免费，每探索 5 座平台多 1 AP。</p>
<h3>怨气决定空间手段</h3>
<p>怨气 60 起，叛军会破坏自建通道两天；70 起另派一队争夺已接通的地脉，控制入口后王庭战力提高 15%；80 起成长阶段每夜多增 2 魂。红圈标目标，虚线标下夜进路。切路、镇压或降低怨气都能阻止它们。</p>
<p>怨气每天上涨；低于 10 会损失 5% 怨魂，60 起会有叛变风险。<b>筑路</b>花 1 AP，永久但敌我共用；<b>徙台</b>花 2 AP，资源和污染随台；<b>裂渊聚廊</b>花 3 AP，每趟两次，直连远台后永久免费。</p>
<h3>叛军是路线压力</h3>
<p>虚线箭头显示下一夜路线。切断预告路线可让叛军停一夜；彻底隔离后会衰减。两跳内不能主动撤离。污染平台不能休整，首次进入会增加 3 怨气。</p>
<details class="help-more"><summary>展开部落、降怨与地脉细则</summary>
<p>征服或献宝议价能获得部落兵：獠牙兽人收益高，蛛群回收英魂多，石灵净损低。献宝时先查看并选择奉上的具体宝物，取消不消耗；空台休整和注怨入敌可降低怨气。</p>
<p>怨气 70 后，裂渊聚廊可连接王城地脉。站在已接通的入口平台：箭楼或军械库各牺牲 ${earthSiegeCost('arrow')} 名部落兵，王庭牺牲 ${earthSiegeCost('assault')} 名；确认目标后怨气 +5（最高 100），由随行<b>正规军</b>作战，不是怨魂军团，绕过金墙、箭雨与敌军军械克制。至少 ${earthSiegeCost('arrow')} 名且尚有可用设施时可选择设施；不足 ${earthSiegeCost('assault')} 名的王庭选项灰显并说明缺口。设施均已处理后，最低门槛恢复为 ${earthSiegeCost('assault')} 名。</p>
<p>突袭设施时战力 +25%；王庭总攻${CONFIG.EARTH_ASSAULT_BONUS > 0 ? `额外战力 +${Math.round(CONFIG.EARTH_ASSAULT_BONUS * 100)}%` : '没有额外战力加成'}。</p>
<p>本趟只能一次，攻击设施也用掉机会；取消不扣兵、不加怨、不占机会。受挫不退代价：设施失败仅残部撤回，不触发护命；王庭失败直接终局，下层宝藏护命、金蝉与回溯都不保此战。</p>
<p>征服和回声试炼会先显示战力与净损预估。战败时，白泽金蝉满级保留 10% 怨魂；否则自动消耗最低品质宝藏，重置初始怨魂；没有保险则本局结束。回溯在深渊只按普通宝藏护命，不另发动时空回溯。</p></details>`);
  secs.push(
    `<h3>操作速查</h3>
<p><b>键盘</b>：方向键 / WASD 移动，Space 结束当天；中层 Q 破墙、E 造墙；上、下层方向键选岛或平台，Enter 确认，Esc 取消。</p>
<p><b>地图</b>：点相邻亮格移动。手机可用四向按钮或短滑；双击地图回正视角。右上角 <b>?</b> 随时回本页。</p>
<h3>账号与存档</h3>
<p>${retention}正常对局自动保存，教学和“离线进入”不保存。网页云档与 Windows 本地档独立。</p>
<p>建议设置密码并保管恢复码。使用恢复码重开会清空该账号的存档和密码。</p>`);
  return secs.join('');
}

function openHelp() {
  if (typeof document === 'undefined' || !document.body) return;
  let m = document.getElementById('help-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'help-modal';
    m.className = 'hidden';
    m.innerHTML = '<div id="help-box"><h2 id="help-title">战场手册</h2><div id="help-body"></div>' +
      '<div id="help-foot"><button id="btn-scen-menu">教学演练</button>' +
      '<button id="btn-help-close">关闭</button></div></div>';
    document.body.appendChild(m);
    m.querySelector('#btn-help-close').addEventListener('click', () => m.classList.add('hidden'));
    // 教学演练入口（局内）：课程列表随时回看/重练，重置进度也在菜单里（重练会重新开局）
    m.querySelector('#btn-scen-menu').addEventListener('click', () => {
      // 课程菜单与演练都由独立蒙层承载；先收起手册，避免它留在教学背后，
      // 让玩家误以为还需要手动点「关闭」才能开始上课。
      m.classList.add('hidden');
      if (typeof scenMenu === 'function') scenMenu();
    });
  }
  // 每次打开都按当前所在层重新生成（只讲这层用得上的）
  const layerName = (typeof UI !== 'undefined' && UI[S.layer]) ? UI[S.layer].name : '';
  m.querySelector('#help-title').textContent = `战场手册 · ${layerName}`;
  m.querySelector('#help-body').innerHTML = helpHtml();
  m.classList.remove('hidden');
}

/* 首页「需要新手引导」开关：载入时回填选择，变更即持久化。
 * 用户主动勾选 = 明确想重播四章快速教程。 */
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('load', () => {
    const chk = document.getElementById && document.getElementById('chk-tut');
    if (!chk) return;
    chk.checked = tutEnabled;
    chk.addEventListener('change', () => {
      if (chk.checked) {
        tutSeen = {}; tutSave();
        if (typeof SCEN !== 'undefined' && typeof scenDone !== 'undefined' && typeof scenSave === 'function') {
          const list = typeof SCEN_QUICK !== 'undefined' ? SCEN_QUICK : SCEN;
          for (const s of list) scenDone[s.id] = 0;
          scenSave();
        }
        tutSetEnabled(true);
      }
      else tutSetEnabled(false);
    });
  });
}
