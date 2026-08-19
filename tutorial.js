/* ---------------- 新手教程与帮助（事件驱动引导） ----------------
 * 每个触发点只出现一次（localStorage 记忆）；气泡 ≤2 行，画面压暗 + 金色高亮圈
 * （可锚定 UI 元素），点击继续，提示期间覆盖层拦截穿透点击。
 * 右上角「？」帮助页查阅全局规则 + 重置教程。
 * 首页可选关闭新手引导（lr_tut_enabled=0），帮助页重置会重新开启。
 * 触发方式：tutorialEvent(id) 由游戏代码在关键动作处显式调用；
 * tutorialCheck() 挂在 render() 末尾，处理时间/状态型触发（开局、第 22 天）。 */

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
  start: [
    { t: '你是出逃的太子，率残部退入中层「大地之殇」。目标二选一：撑到第 25 天从撤退点全身而退，或直取敌方大本营（驻军 90 起步、逐日增援）。' },
    { t: '三层是一个环：中层是主场，养兵躲避、决战突围；上层雇特异兵种，下层把你战死的兵聚成军团带回地面——损失下沉，力量上浮。' },
    { sel: '#st-ap', t: '每天只有 3 点行动点（●○）。移动、训练、招募、破墙样样都花——行动点是最贵的货币，花完就结束这一天。' },
    { sel: '#mapc', t: '点击相邻发亮的房间移动。记住核心规则：房间生命 = 容量 = 兵力上限（顶栏「兵力/容量」）。房子越破，能住的兵越少。' },
  ],
  move: [
    { sel: '#minimap', t: '追兵每天日终向你逼近一步（小地图红点）。别在一处恋战——走位就是最好的防御。' },
  ],
  train: [
    { t: '训练提升全军攻/防，但磨损房间 -8 生命：房越破，训练效果越差、容量越低。休息 +6 能修补，但永远补不回训练的损耗。' },
  ],
  recruit: [
    { t: '招募受容量限制（容量 = 75 × 生命% × 格数）。快住满了？破墙合并出大房间扩容——大房间是会战地形。' },
  ],
  cap: [
    { t: '这房间住不下你的军队！遣散减员、破墙合并扩容，或者换大房间。超编硬住：每天压损房间 + 士兵逃散（计入战死）。' },
  ],
  break: [
    { t: '破墙 = 融合：两房合一、容量大增，但也给追兵开了新路——朝哪破、何时破是核心决策。破墙 +10 木材（造墙的原料）。' },
  ],
  build: [
    { t: '造墙两用：点房间边缘的金色虚线 = 封门挡追兵；点大房间内的红色虚线缝 = 一分为二（两侧各 -10 生命，伤筋动骨）。' },
  ],
  dig: [
    { t: '挖到资源了！木材用来造墙、逛商店；炸弹能把整间房炸成永不可通行的焦土——房内敌军全部活埋（计入下层兵源）。' },
  ],
  shop: [
    { t: '商店现货交易不耗行动点：炸弹/宝藏/技能点（长线），点将令（10 兵晋精锐），火把/急行/拒马（战术救急），还能与失落币双向汇兑（4 币 = 12 木，12 木 = 3 币）。' },
  ],
  caught: [
    { t: '被追上了！克制环：刀盾→火油→长枪→游骑→刀盾，克制 ×1.5、被克 ×0.7。狭窄房间限制双方参战兵力，远程施展不开（×0.5）。' },
  ],
  upper: [
    { t: '上层·天空浮岛——特异兵种（龙骑士/投弹手）的唯一来源，失落币三层通用：金岛 3 币/人，普通岛有佣兵。' },
    { t: '引渡近程免费、远程 1~3 点；跃迁反冲会推远出发岛。红圈 = 追兵明日可达；摆渡人死了岛就锚定，谁也动不了。' },
  ],
  lower: [
    { t: '下层·深渊回响——你在中层战死的兵聚成这里的怨魂军团，练强了带回地面就是翻盘资本。你面对的是自己的倒影。' },
    { t: '怨气每日 +2 侵蚀：回地面时怨气越高，能带出的兵越少。向部落献宝议价或征服来获取兵源与补给。' },
  ],
  retreat: [
    { t: '三天后撤退点出现。不想硬拼大本营（驻军 90 起步、逐日增援）的话，现在就该规划退路、向安全区机动了。' },
  ],
  'strike-unlock': [
    { t: '你有了远程兵种（龙骑士/投弹手）——「远程打击」已解锁：1 行动点打击 2 格内追兵，<b>不受还击</b>。远程兵种来自上层金岛招募，或下层部落兵带回（5:3:1:1 整编）。' },
  ],
};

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
  tutorialCheck();   // 气泡全部播完：立即检查后续触发（如第一天上手指引）
}

/* 顶栏「跳过教学」：课程中=标记全课完成直奔正片；正片中=本局不再弹气泡 */
function tutTopSkip() {
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished
    && typeof scenSkipAll === 'function') { scenSkipAll(); return; }
  tutSkip();
}

/* 事件触发入口（游戏代码调用）。只出现一次；正在播放时排队。
 * 先转发给教学演练监听，再走教程逻辑（教学局内 tutEnabled=false 但场景仍收事件）。 */
function tutorialEvent(id) {
  if (typeof scenarioOnEvent === 'function') scenarioOnEvent(id);
  if (!tutEnabled) return;
  // 强制引导（演练课/第一天上手指引）进行中：不做事后解释气泡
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
  if (typeof scenGoalTick === 'function') scenGoalTick();   // 实战「当前目标」面板
  if (typeof S === 'undefined' || S.over) return;
  if (S.commander && S.day === 1 && S.layer === 'mid') tutorialEvent('start');
  if (S.day === 22 && S.layer === 'mid') tutorialEvent('retreat');
  // 首次拥有远程兵种：提示远程打击解锁（按钮此前是隐藏的）
  if (S.commander && (S.player.dragoon > 0 || S.player.bomber > 0)) tutorialEvent('strike-unlock');
}

function tutorialReset() {
  tutSeen = {}; tutSave();
  tutSetEnabled(true);   // 重置即重新开启引导
  if (typeof log === 'function') log('教程已重置：各引导提示将重新出现。', 'day');
}

/* ---------------- 帮助页（按所在层过滤，只讲"怎么做"） ---------------- */
function helpHtml() {
  const secs = [];
  secs.push(
    `<h3>你要做什么</h3>
<p>躲开追兵、把兵养多养强。两条活路：<b>撑到第 25 天</b>从撤退点全身而退；或者一鼓作气<b>打下大本营</b>提前获胜。</p>
<h3>三层是一个环（主线）</h3>
<p><b>中层是主场</b>：养兵、躲追兵、最终突围。<b>上层·天空之城</b>：失落币雇佣特异兵种（龙骑士/投弹手）。<b>下层·深渊</b>：你战死的兵聚成怨魂军团，练强了带回地面。<b>损失下沉，力量上浮</b>——减员不可怕，可怕的是原地不动。</p>
<h3>行动点</h3>
<p>每天 3 点，干什么都要花。当天花完了（或不想动了）就点「结束这一天」——注意：<b>你一休息，追兵就逼近一步</b>。</p>
<h3>兵种相克</h3>
<p>刀盾 → 火油 → 长枪 → 游骑 → 刀盾，石头剪刀布。别单练一种兵：队伍里什么兵最多，对面专门克它。</p>`);
  if (S.layer === 'mid') secs.push(
    `<h3>房子就是家（中层核心）</h3>
<p>每间房都有生命，生命决定能住多少兵——看顶栏「兵力/容量」。<b>房子破了用休息修补；住不下了就破墙，把两间并成一间大房。</b></p>
<h3>怎么变强</h3>
<p><b>训练</b>让兵更能打（会磨损房子）、<b>招募</b>让兵更多（不能超容量）、<b>挖宝</b>拿木材和宝藏、<b>商店</b>花木材补短板。</p>
<h3>被追上了怎么办</h3>
<p>往小房间里钻——对面人多也施展不开，你还能占便宜。破墙跑路、扎营拖一天、隔断挡路，都是活命手段。</p>
<h3>破墙与造墙</h3>
<p>破墙 = 两房合一还能捡木材，但也会给追兵开路——朝哪边破想清楚。造墙可以<b>封门挡追兵</b>，或把大房间<b>隔成两小间</b>（伤房子，慎用）。</p>
<h3>炸弹与休息</h3>
<p>炸弹把一间房连人炸成<b>永久焦土</b>，谁也走不了、也修不了——地图永久少一块，想清楚再扔。房间生命耗尽就会<b>坍塌</b>：4 天后自动重建，但每塌一次重建生命 -15（下限 30），同一间房禁不起反复折腾——人在房里被埋就是兵败，别把一间房当永远的家。休息修房，但<b>修得没有耗得快</b>。</p>`);
  if (S.layer === 'upper') secs.push(
    `<h3>浮岛与摆渡人（上层核心）</h3>
<p>岛与岛之间靠摆渡人引渡：近程免费，远了花行动点。<b>摆渡人死了岛就锚定瘫痪</b>（谁也走不了，2 天后重新培养；花 5 失落币雇佣可立即复活）——关键岛的摆渡人值得派兵保护。</p>
<h3>怎么甩追兵</h3>
<p>跳岛会把你出发的岛反冲推远；花 1 点还能请摆渡人<b>推别的岛</b>——把岛推远，追兵明天就够不着你（红圈 = 追兵明天能到的岛）。</p>
<h3>失落币在这里最好用</h3>
<p>金色岛买特异兵种（龙骑士、投弹手），普通岛买佣兵。失落币三层通用——带回中层可以在商店与木材双向汇兑。下层深渊不认钱，只认怨气。</p>`);
  if (S.layer === 'lower') secs.push(
    `<h3>深渊规则（下层核心）</h3>
<p>这里最多待 12 天，出来时地面会过去更久。<b>你在中层战死的兵，会变成这里的怨魂</b>——自己的损失，自己要面对。</p>
<h3>怨气：不高不低最好</h3>
<p>怨气每天都在涨。太高了，回去时能带走的兵越少、自己人还会叛变；太低了怨魂会消散。<b>维持在中间段位最划算。</b></p>
<h3>怎么在这里捞好处</h3>
<p>打部落或者献宝议价，拿兵拿补给。空间波动可以改造地形：修路、挪平台、造新桥——<b>拉断通道也能挡住叛军</b>。</p>`);
  secs.push(
    `<h3>操作速查</h3>
<p>点相邻亮格 = 移动。破墙模式下点相邻暗格 = 破墙合并。造墙模式下点金色虚线 = 封门、点红色虚线缝 = 分房。右上角 <b>?</b> 随时回本页。</p>`);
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
      '<div id="help-foot"><button id="btn-tut-reset">重置新手教程</button>' +
      '<button id="btn-help-close">关闭</button></div></div>';
    document.body.appendChild(m);
    m.querySelector('#btn-help-close').addEventListener('click', () => m.classList.add('hidden'));
    m.querySelector('#btn-tut-reset').addEventListener('click', () => {
      tutorialReset();
      m.classList.add('hidden');
      tutorialEvent('start');   // 立即重播开局引导
    });
  }
  // 每次打开都按当前所在层重新生成（只讲这层用得上的）
  const layerName = (typeof UI !== 'undefined' && UI[S.layer]) ? UI[S.layer].name : '';
  m.querySelector('#help-title').textContent = `战场手册 · ${layerName}`;
  m.querySelector('#help-body').innerHTML = helpHtml();
  m.classList.remove('hidden');
}

/* 首页「需要新手引导」开关：载入时回填选择，变更即持久化。
 * 用户主动勾选 = 明确想看重播：清空已见记录，引导从头再来。 */
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('load', () => {
    const chk = document.getElementById && document.getElementById('chk-tut');
    if (!chk) return;
    chk.checked = tutEnabled;
    chk.addEventListener('change', () => {
      if (chk.checked) { tutSeen = {}; tutSave(); tutSetEnabled(true); }
      else tutSetEnabled(false);
    });
  });
}
