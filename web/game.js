'use strict';
/* 调试开关：true 时裂缝/暗黑甬道按钮全层无条件可用。
 * 每次载入均默认关闭；仅当次按 Ctrl+Shift+D 切换，刷新后自动恢复正常规则。 */
let DEBUG_LAYERS = false;
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || !e.shiftKey || (e.key !== 'D' && e.key !== 'd')) return;
    DEBUG_LAYERS = !DEBUG_LAYERS;
    if (typeof log === 'function') log(`调试模式：${DEBUG_LAYERS ? '开' : '关'}（裂缝/甬道全层可用）`, 'day');
    if (typeof render === 'function') render();
  });
}

/* =====================================================================
 * 失落救赎 · 网页原型（三层版）
 * 本文件：共享核心 + 中层「大地之殇」+ 层间交接（裂缝/暗黑甬道）
 * 上层见 upper.js，下层见 lower.js。规则依据 docs/design/lost_redemption_v4_7.docx，
 * 未明确处采用简化规则（见各文件末注释）
 * ===================================================================== */

/* ---------------- 配置 ---------------- */
const SAVE_VERSION = 3;
const CONFIG = {
  W: 10, H: 8,                 // 中层 80 个木盒房间
  AP_PER_DAY: 3,
  BUILD_POINTS_PER_DAY: 1,    // 每日一次营造：营寨、弩手改练、隔断三选一
  INIT_SWORD: 20, INIT_SHIELD: 10,
  INIT_WOOD: 20,
  BASE_CAP: 75,
  LIFE_MAX: 150,
  REST_LIFE: 6,           // 休整恢复 < 训练扣损 8：休息是维修工具不是生活方式，任何训练流都在慢性失血
  TRAIN_LIFE: 8,
  RECRUIT_LIFE: 0.5,
  RECRUIT_NUM: 8,
  BREAK_WOOD: 6,             // 原生木墙仅首破回收；玩家新筑墙不产木材
  BREAK_LIFE: 20,
  BUILD_COST: 5,
  FORTIFY_DISCOUNT: 2,
  BLOOD_PERCENT: 5,
  RAID_PERCENT: 10,
  RESPAWN_DAYS: 4,
  REBUILD_LIFE: 60,           // 重建基准生命；每坍塌一次永久 -15（下限 30），反复耗房=地图永久贫瘠
  RETREAT_DAY: 22, RETREAT_WARN: 15,
  RELAY_WOOD: 8, RETURN_STEPS: 2,
  SWORD_ATK: 3, SHIELD_DEF: 2, DRAGOON_ATK: 4, BOMBER_ATK: 3.5,
  TRAIN_BONUS: 0.5,
  ENEMY_UNIT: 2.5,
  ENEMY_NEAR: 1.0,
  ENEMY_FAR: 0.5,
  OPENING_ENEMY_POWER_RATIO: 0.9, // 开局任一单队敌军的有效战力上限（相对初始我军）；保留约 10% 余量
  GARRISON: 2.5,            // 常备军，另有三批可外调禁卫
  ROYAL_DETACHMENT: 20, INTEL_DAYS: 2, SCOUT_SIGHT: 4, PATROL_SIGHT: 2,
  GARRISON_CAP: 150,
  GOLD_WALL_HP: 2,           // 金城墙每面两锤：第一锤裂缝、第二锤破口（炸弹一发直接破口）
  SIEGE_RAM_DURABILITY: 2,   // 一具攻城槌正好砸开一面金墙
  SIEGE_RAM_MAX: 2,          // 最多随军携带两具，避免把准备资源囤成万能解
  VOLLEY_RATE: 0.2,          // 城头箭雨：每名未被压制的守城弩手造成的战前伤亡（0.35→0.2：给攻城流留出多种解法）
  GARRISON_XBOW: 0.25,       // 驻军中弩手比例
  XBOW_CAP: 25,              // 守城弩手上限
  XBOW_ATK: 2.4,             // 弩手战力（环外兵种：不克人、不被克）；被接战 ×1.3，主动出击不受罚
  XBOW_CAMPS: 2,             // 弩手营数量
  XBOW_RECRUIT: 3,           // 弩手营每次独立征招人数（全军每日一次）
  CAMP_BUILD_POINTS: 1,      // 扎营建设点消耗；扎营不消耗行动点
  CAMP_WOOD: 4,              // 扎营木料（建设点化后 3→4：1 建设点只换木料门槛，防“全员避难所”顺手滥用）
  CAMP_LURE_R: 6,            // 营寨诱饵半径（裂缝旁 ×1.5）——仿真校准：6 格才够覆盖撤退窗口的封堵圈
  SENTRY_CAMPS_MAX: 2,       // 同时维持的哨营上限（每营至多 5 名弩手）
  CAMP_WATCH: 4,
  SENTRY_RANGE: 2,
  SHIELD_WALL_MIN: 5,
  RANGED_BONUS: 0.15,
  SHIELD_EXTRA_LOSS: 0.1,
  BOMBER_RAID_BONUS: 0.5,
  RECON_REDUCTION: 0.1,
  AIR_VOLLEY_REDUCTION: 0.2,
  SUPPLY_WAVES: [
    [{ guard: 16, cargo: 6 }, { guard: 22, cargo: 8 }],
    [{ guard: 20, cargo: 8 }, { guard: 26, cargo: 10 }],
    [{ guard: 24, cargo: 10 }, { guard: 30, cargo: 12 }],
    [{ guard: 28, cargo: 13 }, { guard: 34, cargo: 15 }],
  ],
  SUPPLY_DAYS: [7, 14, 21, 28],
  SUPPLY_WOOD: 6,             // 正面截获车队的缴获木材（两车队合计与旧版一轮相近）
  SUPPLY_GATE_WOOD: 3,        // 辎道关口固定木材；不掷随机军需，正面截车仍走 SUPPLY_WOOD 与原有概率
  SUPPLY_BOMB_CHANCE: 0.15,
  SUPPLY_RAM_CHANCE: 0.35,   // 截获车队时较容易缴获攻城槌
  SUPPLY_STEPS: 2,           // 补给队每日行程（驮队强行军）
  SUPPLY_GATE_MIN_PLAYER_DIST: 3, // 辎道关口至少三步外：不是顺手点一下就白拿的断供
  SUPPLY_GATE_MIN_ROUTE_STEPS: 2, // 关口离边境至少两步，车队与玩家都必须真正赶路
  SURRENDER_SUPPLY_NEED: 2, // 两支车队且至少一支重载，即可开始累计封锁夜数
  SURRENDER_BLOCKADE_NIGHTS: 3,
  STARVE_LOSS: 5,           // 断粮持续至实际补给抵达，每夜最多逃散五人
  STARVE_FLOOR: 60,         // 只限制断粮减员，不影响其他攻城伤害
  ARROW_GUARD_RATIO: 0.04,   // 抢占箭楼外哨，而非先和全部守城弩手硬拼
  ARROW_GUARD_MIN: 3,
  ARROW_GUARD_MAX: 5,
  EARTH_ASSAULT_COST: 20,
  EARTH_ASSAULT_BONUS: 0, // 王庭突袭额外战力；预报与实际战斗使用同一数值
  EARTH_FACILITY_COST: 10,
  ARSENAL_GUARD_RATIO: 0.25,  // 军械库局部守军比例
  ARSENAL_POWER_REDUCTION: 0.15,
  SIEGE_SKIRMISH_LOSS: 0.34,
  SCOUT_SIZE: 6,             // 斥候规模（脆——回头一拍就死，但你得花一天回头）
  BLOCKER_SIZE: 16,          // 堵截队规模
  BLOCKER_HOLD: 3,           // 堵截队逼近到此距离即驻守（动态路障）
  XBOW_WOOD: 8,              // 征招弩手所需弩机与军需
  VISION: 3,
  OMEN_RUMOR_RANGE: 6,       // 视野外异象只在可达 4~6 步内留下一缕紫晶异彩；不做全图寻宝标记
  FOG_DESATURATION: 0.34,     // 已探索、当前视野外的褪色程度
  FOG_NEAR_ALPHA: 0.36,       // 刚出视野时纸雾的浓度
  FOG_FADE_CELLS: 3,          // 从视野边缘向外几格后完全隐去地图
  BASE_ALARM: 4,
  SAFE_LIFE: 120,             // 安全房阈值：生命 >120（养房需休息约 4 天，与普通房拉开差距）
  SAFE_BREAK_LIFE: 80,        // 据点缓冲：激活后降至 <=80 才失效，避免一晚维护费立刻拆掉安全房
  SAFE_LIFE_COST: 10,
  SAFE_FREE_DAYS: 3,          // 安全房免费驻扎天数；此后每日行动点税 = 超出天数（递增），付不起即撤回
  HOUSE_CHARM_LIFE: 25,       // 镇宅符：为当前中层房间永久补充生命（仍受生命上限约束）
  DISBAND_NUM: 10,
  DISBAND_MAX: 3,
  RESOURCE_ROOMS: 6,           // 常规资源房：保留绕路动机，但不让宝箱淹没中层地图
  DEAD_END_RESOURCE_ROOMS: 2,  // 死胡同最多额外给两处资源，作为绕到底的补偿而非主线背景物
  SHOPS: 2,                    // 商店房数量（固定补给 + 每店一种特色货）
  // 层间交接
  CRACKS: 4,                   // 一次性上行裂缝（1~3级：携带40%/60%/80%；穿越后闭合，回中层免费）
  TUNNELS: 3,                  // 暗黑甬道数量
  ABYSS_SOUL_CAP: 60,          // 下层基础怨魂上限（共享给入渊结算与中层预览）
  ABYSS_GUIDE_MIN: 10,         // 下层最低接引兵力：只保证能用唤魂/注怨起步，不直接赠送首战胜利
};

/* ---------------- 全局状态 ---------------- */
const S = {
  saveVersion: SAVE_VERSION,
  layer: 'mid',              // 'mid' | 'upper' | 'lower'
  spawn: null,             // 随机出生点 {x,y}
  basePos: null,           // 敌方大本营 {x,y}（距出生点最远的房间）
  day: 1, ap: CONFIG.AP_PER_DAY,
  buildPts: CONFIG.BUILD_POINTS_PER_DAY, // 建设点：每日一次营造，不挤占战斗/机动
  wood: CONFIG.INIT_WOOD,
  gold: 8,               // 失落币（地上与云上通用：上层主产出，中层商店可汇兑木材）
  rooms: [],
  player: { x: 0, y: 0, sword: CONFIG.INIT_SWORD, shield: CONFIG.INIT_SHIELD,
            dragoon: 0, bomber: 0, xbow: 0, atk: 0, def: 0,
            elite: { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 } },   // 精锐（点将令）：战力 ×1.4 的在编老兵
  enemies: [],       // 中层敌军 {id,x,y,size,base,guard}
  garrison: 0,
  garrisonType: 'shield',
  arsenalActive: true,        // 大本营军械库：不改变人数，只决定守军战力/克制
  supplyDenied: 0,
  supplyHeavyDenied: 0,
  supplyArrived: 0,
  supplyArrivedDay: 0,
  supplyStarveActive: false,
  supplyStarveNights: 0,
  supplyNextWave: 0,
  siegeArrowDisabled: false,  // 预留给上层内应/局部突袭
  siegeUnderpass: false,      // 旧档兼容；地脉突袭现于下层当场结算
  siegeSideGate: null,        // 上层侧门密约：永久破口，开门时扰乱部分驻军；不增加我军倍率
  siegeFacilityUsed: { arrow: false, arsenal: false },
  siegeLastActionDay: 0,
  treasures: [],
  treasurePity: { blue: 0, purple: 0 },
  passive: { safeDelay: false },
  safeVisitedToday: [], // 当日进入过的整备据点主格 key；日结逐间收维护费，防反复进出套利
  safePrepUsedDay: 0,   // 整备据点每日一次训练/招募 -1 AP（全局共享）
  safeStreak: 0,
  xbowRecruitDay: 0,    // 弩手营每日共享一次征招；记录最近使用日
  safeShelterTonight: false,
  freezeTurns: 0,
  avoidTurns: 0,
  disbandUsed: 0,
  bombs: 1,            // 炸弹库存（中层资源，可摧毁 2 格内房间）
  siegeRams: [],       // 攻城槌耐久列表；每具 2 点耐久，每锤金墙消耗 1 点
  resourceDigs: 0,     // 已挖普通资源房次数；前三次内保底发现一具攻城槌
  ramDigRewarded: false,
  siegeBombHits: 0,    // 已对大本营造成有效杀伤的轰炸次数（守军会逐次适应，伤害递减）
  goldWalls: {},       // 大本营金城墙：edgeKey → 剩余耐久（2 完好 / 1 裂缝；0 拆毁即破口）
  baseSighted: false,  // 大本营是否已进入过视野（首见认知卡）
  noisePings: [],      // 动静标记：{x,y,day}——视野外重要工事损失、塌房与增援，小地图标记留 2 天
  omenSighted: false,  // 是否已见过异象房（首见认知卡）
  eventCount: 0,       // 旧档兼容：独立每日异闻已移除，机械结果并入异象房
  lastDailyEvent: null,// 旧档兼容字段
  trackedSituation: null, // 态势板由玩家主动追踪的类别；不会自动切换
  skyChart: false,        // 天照之眼：中层小地图永久标记未探索的资源房与商店
  scoutMark: false,    // 斥候报点：今夜有斥候尾随（≤2 格）→ 明日全体追兵急行军
  commander: null,     // 主帅：'yan' 赤烬 / 'bai' 白泽 / 'xuan' 玄璜（开始界面后选择）
  skills: { a: 0, b: 0 },  // 主帅专属两条技能线（各 0~3 级），含义随主帅不同
  skillPts: 0,
  freeMoves: 0,        // 疾风：今日剩余免费移动次数
  enddayArm: false,    // 超编驻扎确认：「结束这一天」二次点击待命
  freeStrike: 0,       // 疾风 Lv2：今日剩余免费远程打击次数
  duelUsed: false,     // 破军 Lv3：今日首战 +25% 是否已触发
  freeWarp: 0,         // 通衢 Lv3：今日剩余免费层间穿梭次数
  escapeUsed: false,   // 金蝉 Lv2：今日是否已脱战
  retreat: null,
  retreatPlan: null,
  retreatAlarm: false,
  pendingEdge: null, // 中层 'wall'|'break'
  pendingCell: null, // 中层 'bomb'；下层 'space-build'|'space-move'|'space-fold' 等
  spaceSel: null,    // 空间波动的选择暂存 {plat, edge}
  midKeyTarget: null, // 中层纯键盘遇敌预览 {x,y}；Enter 才进军
  selected: null,
  brokenEdges: new Set(),
  wallSalvage: {},        // 原生木墙 edgeKey → 尚可回收的木材；新筑墙恒为 0
  constructedWalls: new Set(),
  hover: null,
  over: false,
  // 跨层
  deadTotal: 0,      // 英魂池：可在下次入渊时召集的战亡者总数
  soulReserve: 0,    // 遣散储备：已计入英魂池，同时提高下一趟怨魂军团上限
  tunnelsUsed: 0,    // 暗黑甬道已用次数（最多 3）
  returnRoom: null,  // 进入下层前的中层房间
  upper: null,       // 上层状态（upper.js 生成）
  lower: null,       // 下层远征状态（lower.js 生成）
  // 玩法随机源：只供地图与后续结算使用。state 随存档保存，视觉渲染不读取它，
  // 避免帧率或动画是否播放改变下一次玩法掷骰。
  rng: null,
  explored: new Set(), // 已探索房间（小地图用）
  runStats: { actions: {}, battles: { win: 0, loss: 0 }, outcomes: {}, layerDays: {} },
  story: null,
};

const $ = (sel) => document.querySelector(sel);
const idx = (x, y) => y * CONFIG.W + x;
const room = (x, y) => S.rooms[idx(x, y)];
const inMap = (x, y) => x >= 0 && y >= 0 && x < CONFIG.W && y < CONFIG.H;
const DIRS = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const OPP = { n: 's', s: 'n', e: 'w', w: 'e' };
const edgeKey = (ax, ay, bx, by) => Math.min(idx(ax, ay), idx(bx, by)) + '|' + Math.max(idx(ax, ay), idx(bx, by));
const UNIT_TYPES = ['sword', 'shield', 'dragoon', 'bomber', 'xbow'];
const ENEMY_TYPES = ['sword', 'shield', 'dragoon', 'bomber'];   // 敌军兵种池（弩手是玩家专属改制兵种）
const UNIT_NAME = { sword: '剑客', shield: '盾兵', dragoon: '龙骑士', bomber: '投弹手', xbow: '弩手' };
const UNIT_MARK = { sword: '斩', shield: '卫', dragoon: '骑', bomber: '爆', xbow: '守' };
const ENEMY_MARK = { sword: '刀', shield: '枪', dragoon: '骑', bomber: '油' };
const RNG_VERSION = 1;
const RNG_FALLBACK_SEED = 0x6d2b79f5;
let gameRandomSource = null; // 回归测试可临时注入；正式对局始终为 null。

function rngUint32(value) {
  const n = Number(value);
  return Number.isFinite(n) ? (Math.floor(n) >>> 0) : null;
}
function freshRunSeed() {
  try {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const values = new Uint32Array(1);
      crypto.getRandomValues(values);
      return values[0];
    }
  } catch (e) { /* 旧 WebView / 测试 VM 回退到一次性宿主随机。 */ }
  return (Math.floor(Math.random() * 0x100000000) >>> 0) || RNG_FALLBACK_SEED;
}
function setRunSeed(seed) {
  const value = rngUint32(seed);
  const initial = value === null ? freshRunSeed() : value;
  S.rng = { version: RNG_VERSION, seed: initial, state: initial };
  return initial;
}
function setGameRandomSource(source) {
  gameRandomSource = typeof source === 'function' ? source : null;
}
function normalizeRunRng() {
  const rng = S.rng;
  const seed = rng && rngUint32(rng.seed);
  const state = rng && rngUint32(rng.state);
  if (!rng || rng.version !== RNG_VERSION || seed === null || state === null)
    return setRunSeed();
  rng.seed = seed;
  rng.state = state;
  return rng;
}
/* Mulberry32：只依赖明确的 32 位整数运算，Chrome/WebView2 与 Node 仿真保持一致。 */
function gameRandom() {
  if (gameRandomSource) {
    const value = Number(gameRandomSource());
    if (Number.isFinite(value)) return Math.max(0, Math.min(0.9999999999999999, value));
  }
  const rng = normalizeRunRng();
  let t = rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
}
function shuffledBag(values, randomFn) {
  const random = randomFn || gameRandom;
  const bag = values.slice();
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}
function takeBag(holder, key, values, randomFn) {
  if (!Array.isArray(holder[key]) || !holder[key].length) holder[key] = shuffledBag(values, randomFn || gameRandom);
  return holder[key].pop();
}

/* ---------------- 主帅（开始界面后三选一） ---------------- */
const COMMANDERS = {
  yan: {
    name: '赤烬', title: '百战神怒', color: '#b03a2e',
    specialty: '练兵强军，或主动交战收编敌军',
    passive: `血饷：会战胜利收编歼敌数的 ${CONFIG.BLOOD_PERCENT}%（至少 1 人），深渊胜利另加 1 怨气`,
    lines: {
      a: { name: '淬炼', desc: ['中层训练 +25%', '训练加成升至 50%', '全军战力 +10%'] },
      b: { name: '破军', desc: [`主动交战收编 ${CONFIG.RAID_PERCENT}%`, '克制倍率升至 1.75', '每日首战战力 +25%'] },
    },
  },
  bai: {
    name: '白泽', title: '影行之主', color: '#3f6fb5',
    specialty: '看清追兵，游击或脱身',
    passive: '先机：威胁尽收眼底——中层追兵全图可见，上/下层敌军位置在小地图标记',
    lines: {
      a: { name: '疾风', desc: ['每日免费移动 1 次', '每日免费远程打击 1 次（需远程兵）', '每日免费移动 2 次，可跨格远移'] },
      b: { name: '金蝉', desc: ['被追上时伤亡 −25%', '中层每日自动脱战 1 次（需退路）', '败退保留中层 20% 兵或深渊 10% 魂'] },
    },
  },
  xuan: {
    name: '玄璜', title: '乾坤之手', color: '#8a6d3b',
    specialty: '多收物资，筑防或跨层远征',
    passive: '积贮：拆墙、木料包、上层矿藏和追兵赏金、献宝换兵多得 20%（至少 +1）',
    lines: {
      a: { name: '营造', desc: [`营寨和隔断省 ${CONFIG.FORTIFY_DISCOUNT} 木`, '每日多 1 建设点', '每日多 1 行动点'] },
      b: { name: '通衢', desc: ['裂缝带兵率 +10 个百分点', '深渊筑路和徙台范围 +1 格', '每日免费穿梭 1 次，入渊外界耗时减半'] },
    },
  },
};
const isCmdr = id => S.commander === id;
const SKILL_LEVEL_MAX = 3;
const SKILL_POINT_CAP = 4;
function bloodRecruits(size, ambush) {
  if (!isCmdr('yan') || size <= 0) return 0;
  const percent = !ambush && S.skills.b >= 1 ? CONFIG.RAID_PERCENT : CONFIG.BLOOD_PERCENT;
  return Math.max(1, Math.floor(size * percent / 100));
}
function skillPointRoom() {
  const used = ((S.skills && S.skills.a) || 0) + ((S.skills && S.skills.b) || 0) + (S.skillPts || 0);
  return Math.max(0, SKILL_POINT_CAP - used);
}
/* 玄璜·积贮：资源进账 +20%（向下取整，至少 +1） */
function resBonus(n) { return n > 0 && isCmdr('xuan') ? Math.max(n + 1, Math.floor(n * 1.2)) : n; }

/* 攻城槌是常见军需，不占宝藏栏。它只约束常规金墙路线；木墙、炸弹、侧门和地脉不受影响。 */
function normalizeSiegeRams() {
  if (!Array.isArray(S.siegeRams)) S.siegeRams = [];
  S.siegeRams = S.siegeRams
    .map(v => Math.max(0, Math.min(CONFIG.SIEGE_RAM_DURABILITY, Math.floor(Number(v) || 0))))
    .filter(v => v > 0)
    .slice(0, CONFIG.SIEGE_RAM_MAX);
}
function siegeRamCount() { normalizeSiegeRams(); return S.siegeRams.length; }
function siegeRamDurability() { normalizeSiegeRams(); return S.siegeRams.reduce((sum, v) => sum + v, 0); }
function addSiegeRam() {
  normalizeSiegeRams();
  if (S.siegeRams.length >= CONFIG.SIEGE_RAM_MAX) return false;
  S.siegeRams.push(CONFIG.SIEGE_RAM_DURABILITY);
  if (typeof tutorialEvent === 'function') tutorialEvent('ram-found', true);
  return true;
}
function spendSiegeRamHit() {
  normalizeSiegeRams();
  if (!S.siegeRams.length) return false;
  let i = S.siegeRams.findIndex(v => v < CONFIG.SIEGE_RAM_DURABILITY);
  if (i < 0) i = 0;
  S.siegeRams[i]--;
  if (S.siegeRams[i] <= 0) S.siegeRams.splice(i, 1);
  recordRunStat('actions', 'ram-hit');
  return true;
}

/* ---------------- 日志 ---------------- */
var logCollapsed = true;
function syncLogPanel() {
  const panel = document.getElementById('log-panel');
  const toggle = document.getElementById('log-toggle');
  if (!panel || !toggle) return;
  panel.classList.toggle('collapsed', logCollapsed);
  toggle.setAttribute('aria-expanded', String(!logCollapsed));
  toggle.title = logCollapsed ? '展开日志' : '收起日志';
  const fold = toggle.querySelector('.log-fold');
  if (fold) fold.textContent = logCollapsed ? '▸' : '▾';
}
function setupLogPanel() {
  const toggle = document.getElementById('log-toggle');
  if (!toggle) return;
  if (!toggle.dataset.bound) {
    toggle.dataset.bound = '1';
    toggle.addEventListener('click', () => {
      logCollapsed = !logCollapsed;
      syncLogPanel();
      if (isMobileTouchLayout() && logCollapsed) mobilePanelTab('collapse');
    });
  }
  syncLogPanel();
}
function log(msg, cls = '') {
  const box = $('#log');
  const p = document.createElement('p');
  if (cls) p.className = cls;
  p.textContent = msg;
  box.prepend(p);
  while (box.children.length > 120) box.lastChild.remove();
  return p;
}

/* 异象房结算：主动踏入才揭晓的一次性地图赌局。
 * 原“每日异闻”的机械收益收进这里，避免日结再弹一套同质选择卡。 */
function revealOmenIntel(r) {
  const d = bfsDist(r.x, r.y);
  const target = S.rooms.filter(q => !q.collapsed && !S.explored.has(idx(q.x, q.y))
    && (q.resource || q.shop)).sort((a, b) => d[idx(a.x, a.y)] - d[idx(b.x, b.y)])[0];
  let revealed = 0;
  if (target) {
    for (const q of S.rooms) {
      if (Math.abs(q.x - target.x) + Math.abs(q.y - target.y) > 1 || S.explored.has(idx(q.x, q.y))) continue;
      S.explored.add(idx(q.x, q.y));
      revealed++;
    }
  }
  S.beaconDays = Math.max(S.beaconDays || 0, 1);
  return revealed;
}

function resolveOmen(r) {
  // 教学演练使用固定目标与固定节奏，异象房的随机奖惩留到正式对局。
  if (typeof scenActive !== 'undefined' && scenActive) {
    r.omen = false;
    return;
  }
  const p = S.player;
  r.omen = false;
  if (r.omenGood) {
    const kind = r.omenKind || ['salvage', 'strag', 'cache', 'intel'][Math.floor(gameRandom() * 4)];
    if (kind === 'salvage') {
      S.wood += 12;
      pushFx(r.x + 0.5, r.y + 0.5, 'coin', '+12木');
      log('异象揭晓：隐秘物资！木材 +12。', 'good');
    } else if (kind === 'strag') {
      const bonus = S.story && S.story.flags && S.story.flags.nextStragBonus || 0;
      const sw = 4 + Math.ceil(bonus / 2), sh = 2 + Math.floor(bonus / 2);
      p.sword += sw; p.shield += sh;
      if (S.story && S.story.flags) S.story.flags.nextStragBonus = 0;
      pushFx(r.x + 0.5, r.y + 0.5, 'recruit-sword', `+${sw + sh}兵`, 900);
      log(`异象揭晓：一队溃兵藏身在此，愿随你效命——剑客 +${sw}、盾兵 +${sh}。`, 'good');
      enforceCapacity();
    } else if (kind === 'cache') {
      S.bombs++;
      pushFx(r.x + 0.5, r.y + 0.5, 'coin', '+1炸弹');
      log('异象揭晓：旧军资箱中还封着一枚炸弹——炸弹 +1。', 'good');
    } else {
      const revealed = revealOmenIntel(r);
      pushFx(r.x + 0.5, r.y + 0.5, 'energy', '敌情显露', 900);
      log(`异象揭晓：残破军图显出追兵行迹${revealed ? `，并标明 ${revealed} 间资源点附近房间` : ''}——今日敌军全图可见。`, 'good');
    }
  } else {
    const size = 18 + Math.floor(S.day * 0.6);   // 精锐伏兵：第 10 天 24 / 第 20 天 30——真威胁
    const type = ENEMY_TYPES[Math.floor(gameRandom() * ENEMY_TYPES.length)];
    log(`异象揭晓：宝光之下是精锐伏兵（${TYPE_CN[type]} ×${size}）！`, 'bad');
    if (battle(size, '精锐伏兵', type, true) && !S.over) {
      S.wood += 8;
      log('伏兵已溃，缴获辎重：木材 +8。', 'good');
    }
  }
  if (typeof tutorialEvent === 'function') tutorialEvent('omen');
}

/* 动静：敌军造成的关键响动（视野外重要工事损失/蹂躏致塌/增援入境）。
 * 战场态势负责说明“发生了什么”，小地图青色菱形负责说明“发生在哪里”；
 * 日志保留历史。三者共用 noisePings，避免另起一套屏幕边缘提示。 */
var noiseSeq = 0, noiseTick = 0;
function noiseLabel(kind) {
  return ({ bridge: '隔断断裂', camp: '营寨失守', sentry: '哨营失守', collapse: '塌房声', horn: '增援号角' })[kind] || '动静';
}
function recordNoisePing(x, y, kind) {
  const ping = { id: ++noiseSeq, x, y, day: S.day, kind: kind || 'wall', label: noiseLabel(kind) };
  (S.noisePings = S.noisePings || []).push(ping);
  // 动静发生时刷新并短暂强调态势板；不替玩家自动开启追踪或移动镜头。
  if (S.layer === 'mid' && typeof scenGoalTick === 'function') scenGoalTick();
  if (S.layer === 'mid' && typeof document !== 'undefined' && document.getElementById) {
    const panel = document.getElementById('goal-panel');
    if (panel) {
      panel.classList.remove('noise-flash'); void panel.offsetWidth;
      panel.classList.add('noise-flash');
      setTimeout(() => { if (panel) panel.classList.remove('noise-flash'); }, 850);
    }
  }
  // 当日动静：低频重绘小地图，让菱形脉动（无动静时自动停）
  if (!noiseTick) {
    noiseTick = setInterval(() => {
      const fresh = (S.noisePings || []).some(np => S.day - np.day === 0);
      if (S.layer === 'mid' && !S.over && fresh) {
        if (!document.hidden) drawMinimap();
      } else { clearInterval(noiseTick); noiseTick = 0; }
    }, 350);
    if (noiseTick.unref) noiseTick.unref();
  }
  return ping;
}
function noise(x, y, msg, kind) {
  const dx = x - S.player.x, dy = y - S.player.y;
  const dir = ((dy < 0 ? '北' : dy > 0 ? '南' : '') + (dx < 0 ? '西' : dx > 0 ? '东' : '')) || '附近';
  recordNoisePing(x, y, kind);
  log(`【动静】${dir}方：${msg}`, 'day');
}
/* 玩家看得见的工事损失由地图直接表达；只有视野外的重要工事损失进入态势板。
 * 此处不写日志，避免同一件事同时挤占“动静”和战斗记录。 */
function recordOffscreenStructureLoss(x, y, kind) {
  // 离开中层时地面军团没有实际视野；即使损失发生在返程点附近，也必须留下动静，
  // 否则玩家返回后只会看到工事凭空消失。
  if (S.layer === 'mid') {
    const d = bfsDist(S.player.x, S.player.y)[idx(x, y)];
    if (Number.isFinite(d) && d <= CONFIG.VISION) return false;
  }
  recordNoisePing(x, y, kind);
  return true;
}
/* 小地图悬停明细：动静菱形上显示「第 X 天 · 方位 · 种类」（精确坐标=施工现场，公开情报） */
function noiseTipShow(text, mx, my) {
  let tip = document.getElementById('noise-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'noise-tip';
    document.body.appendChild(tip);
  }
  tip.textContent = text;
  tip.style.display = 'block';
  const w = tip.offsetWidth || 160;
  const winW = (typeof window !== 'undefined' && window.innerWidth) || 1200;
  tip.style.left = Math.min(mx + 14, winW - w - 8) + 'px';
  tip.style.top = (my + 12) + 'px';
}
function noiseTipHide() {
  const tip = document.getElementById('noise-tip');
  if (tip) tip.style.display = 'none';
}
function noiseHover(e) {
  if (typeof S === 'undefined' || S.layer !== 'mid' || !S.noisePings || !S.noisePings.length) { noiseTipHide(); return; }
  const el = document.getElementById && document.getElementById('minimap');
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (!r.width || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { noiseTipHide(); return; }
  const W = el.width || 210, H = el.height || 180;
  const cs = Math.min((W - 16) / CONFIG.W, (H - 16) / CONFIG.H);
  const offX = (W - cs * CONFIG.W) / 2, offY = (H - cs * CONFIG.H) / 2;
  const mx = offX + (e.clientX - r.left) * (W / r.width);
  const my = offY + (e.clientY - r.top) * (H / r.height);
  let best = null, bd = 9;
  for (const np of S.noisePings) {
    if (S.day - np.day > 2) continue;
    const d = Math.hypot(mx - (offX + (np.x + 0.5) * cs), my - (offY + (np.y + 0.5) * cs));
    if (d < bd) { bd = d; best = np; }
  }
  if (!best) { noiseTipHide(); return; }
  const dx = best.x - S.player.x, dy = best.y - S.player.y;
  const dir = ((dy < 0 ? '北' : dy > 0 ? '南' : '') + (dx < 0 ? '西' : dx > 0 ? '东' : '')) || '附近';
  noiseTipShow(`第 ${best.day} 天 · ${dir}方 · ${noiseLabel(best.kind)}`, e.clientX, e.clientY);
}

/* ---------------- 中层地图生成 ---------------- */
function setEdge(ax, ay, bx, by, open) {
  for (const [d, [dx, dy]] of Object.entries(DIRS)) {
    if (ax + dx === bx && ay + dy === by) {
      room(ax, ay).edges[d] = open;
      room(bx, by).edges[OPP[d]] = open;
      return;
    }
  }
}
function edgeOpen(ax, ay, bx, by) {
  for (const [d, [dx, dy]] of Object.entries(DIRS)) {
    if (ax + dx === bx && ay + dy === by) return room(ax, ay).edges[d];
  }
  return false;
}

/* 原生封闭木墙才有一次性残材；金城墙、外墙及玩家后来筑起的墙均不产出。 */
function initWallSalvage(fillMissing) {
  if (!S.wallSalvage || typeof S.wallSalvage !== 'object') S.wallSalvage = {};
  if (!(S.constructedWalls instanceof Set)) S.constructedWalls = new Set(S.constructedWalls || []);
  for (let y = 0; y < CONFIG.H; y++) for (let x = 0; x < CONFIG.W; x++) {
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inMap(nx, ny) || edgeOpen(x, y, nx, ny)) continue;
      const a = room(x, y), b = room(nx, ny), key = edgeKey(x, y, nx, ny);
      if (a.base || b.base || S.goldWalls[key] || S.constructedWalls.has(key)) continue;
      if (!fillMissing || S.wallSalvage[key] === undefined) S.wallSalvage[key] = CONFIG.BREAK_WOOD;
    }
  }
}
function wallSalvage(key) { return Math.max(0, Number((S.wallSalvage || {})[key]) || 0); }
function markConstructedWall(key) {
  if (!(S.constructedWalls instanceof Set)) S.constructedWalls = new Set(S.constructedWalls || []);
  S.constructedWalls.add(key);
  if (!S.wallSalvage || typeof S.wallSalvage !== 'object') S.wallSalvage = {};
  S.wallSalvage[key] = 0;
}

const TERRAIN = {
  ridge: { name: '破碎山脉', hint: '支路藏物资，狭道宜设防', extra: .04, counts: [[3,5],[0,1],[0,0]] },
  plain: { name: '辽阔平原', hint: '长廊连通，物资靠近路口', extra: .48, counts: [[6,8],[2,3],[0,1]] },
  basin: { name: '中央盆地', hint: '中央大厅富集物资，留意外围关口', extra: .14, counts: [[4,6],[1,2],[1,2]] },
  rift: { name: '裂谷天堑', hint: '两岸仅有两三条通道，桥头有补给', extra: .18, counts: [[4,6],[1,2],[0,1]] },
};
const FORTS = {
  iron: { name: '铁壁王城', hint: '常备军60人，金墙需三锤或一弹一锤', standing: -15 },
  legion: { name: '重兵王城', hint: '常备军90人，断粮每夜最多逃散8人', standing: 15 },
  forge: { name: '军械王城', hint: '箭雨增强，军械库完好时战力+10%，焚毁后−25%', standing: 0 },
};
function wallStrength() { return S.fort === 'iron' ? 3 : CONFIG.GOLD_WALL_HP; }
function hungerLoss() { return S.fort === 'legion' ? 8 : CONFIG.STARVE_LOSS; }
function arsenalLoss() { return S.fort === 'forge' ? .25 : CONFIG.ARSENAL_POWER_REDUCTION; }
function mapBrief() {
  const t = TERRAIN[S.terrain], f = FORTS[S.fort];
  return t && f ? `${t.name} · ${t.hint}｜${f.name} · ${f.hint}` : '普通地形 · 标准王城';
}
function basinCell(r) { return r.x >= 3 && r.x <= 6 && r.y >= 2 && r.y <= 5; }
function naturalRooms(allowed) {
  const ranges = TERRAIN[S.terrain].counts;
  for (let size = 4; size >= 2; size--) {
    const [min,max] = ranges[size - 2];
    let left = min + Math.floor(gameRandom() * (max - min + 1));
    if (!left) continue;
    const shapes = size === 4 ? [[[0,0],[1,0],[0,1],[1,1]]] : [Array.from({length:size}, (_,i)=>[i,0]), Array.from({length:size}, (_,i)=>[0,i])];
    if (size === 3 && S.terrain === 'rift') shapes.unshift([[0,0],[1,0],[0,1]], [[0,0],[1,0],[1,1]]);
    const starts = shuffledBag(S.rooms, gameRandom);
    if (S.terrain === 'basin') starts.sort((a,b)=>Number(basinCell(b))-Number(basinCell(a)));
    if (S.terrain === 'rift') starts.sort((a,b)=>Math.abs(a.x-4)-Math.abs(b.x-4));
    for (const origin of starts) {
      for (const shape of shuffledBag(shapes, gameRandom)) {
        const cells = shape.map(([i,j]) => inMap(origin.x+i,origin.y+j) && room(origin.x+i,origin.y+j));
        if (cells.some(c => !c || c.base || c.area > 1 || c.mergedInto || !gridGap(c,S.spawn)
          || (size > 2 && gridGap(c,S.basePos) <= 1) || !allowed(origin,c,true))) continue;
        for (const a of cells) for (const b of cells) if (gridGap(a,b) === 1) setEdge(a.x,a.y,b.x,b.y,true);
        origin.area = size;
        for (const c of cells) {
          c.life = [0,100,115,125,135][size];
          if (c !== origin) c.mergedInto = { x: origin.x, y: origin.y };
        }
        left--;
        break;
      }
      if (!left) break;
    }
  }
}
function genMap(classic = false) {
  if (!classic) {
    S.terrain = Object.keys(TERRAIN)[Math.floor(gameRandom() * 4)];
    S.fort = Object.keys(FORTS)[Math.floor(gameRandom() * 3)];
  }
  for (let y = 0; y < CONFIG.H; y++)
    for (let x = 0; x < CONFIG.W; x++)
      S.rooms.push({ x, y, life: 100, resource: false, collapsed: false, scorched: false, respawn: 0,
                     edgeBackup: null, mergedWith: null, area: 1, mergedInto: null,
                     safeActive: false, safeUseStreak: 0, safeLastUseDay: 0, crackUsed: false,
                     camp: false, base: false, crack: 0, tunnel: false,
                     partition: null,   // 中央隔断：'h'=挡敌军南北穿行 / 'v'=挡东西穿行
                     edges: { n: false, e: false, s: false, w: false } });

  // ★ 随机出生点：约 4/5 落在距边 ≥2 格的内圈（避免总在边缘开局），约 1/5 落在外圈（保留边缘开局的变数）；
  // 王城远离出生点；驻军包含按日程外调的禁卫。
  const mg = Math.min(2, Math.floor(Math.min(CONFIG.W, CONFIG.H) / 4));
  let sx, sy;
  if (gameRandom() < 0.2) {
    const ring = S.rooms.filter(r => r.x < mg || r.y < mg || r.x >= CONFIG.W - mg || r.y >= CONFIG.H - mg);
    const r0 = ring[Math.floor(gameRandom() * ring.length)];
    sx = r0.x; sy = r0.y;
  } else {
    sx = mg + Math.floor(gameRandom() * (CONFIG.W - mg * 2));
    sy = mg + Math.floor(gameRandom() * (CONFIG.H - mg * 2));
  }
  S.spawn = { x: sx, y: sy };
  S.player.x = sx; S.player.y = sy;
  let maxD = -1;
  for (const r of S.rooms) maxD = Math.max(maxD, Math.abs(r.x - sx) + Math.abs(r.y - sy));
  const farPool = S.rooms.filter(r => Math.abs(r.x - sx) + Math.abs(r.y - sy) === maxD);
  const br = farPool[Math.floor(gameRandom() * farPool.length)];
  S.basePos = { x: br.x, y: br.y };
  br.base = true;
  br.life = CONFIG.LIFE_MAX;   // 要塞本体坚固（容量 112，守军超编才吃拥挤惩罚）

  const bridges = S.terrain === 'rift' ? [1, 6, ...(gameRandom() < .5 ? [3] : [])] : [];
  const court = (a,b) => (a.x === b.x ? a.x === 4 : a.y === 4);
  const allowed = (a,b,merge = false) => {
    if (S.terrain === 'rift' && (a.x < 5) !== (b.x < 5)) return !merge && bridges.includes(a.y);
    if (S.terrain === 'basin' && basinCell(a) !== basinCell(b)) return !merge && court(a,b);
    return true;
  };
  const visited = new Set([idx(sx, sy)]);
  const stack = [[sx, sy]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const cand = Object.entries(DIRS)
      .map(([d, [dx, dy]]) => [cx + dx, cy + dy])
      .filter(([nx, ny]) => inMap(nx, ny) && !visited.has(idx(nx, ny))
        && (classic || (!room(nx, ny).base && allowed(room(cx,cy),room(nx,ny)))));
    if (!cand.length) { stack.pop(); continue; }
    const [nx, ny] = cand[Math.floor(gameRandom() * cand.length)];
    setEdge(cx, cy, nx, ny, true);
    visited.add(idx(nx, ny));
    stack.push([nx, ny]);
  }
  for (const a of S.rooms) for (const [dx,dy] of [[1,0],[0,1]]) {
    const x = a.x + dx, y = a.y + dy;
    if (!inMap(x,y) || edgeOpen(a.x,a.y,x,y)) continue;
    const b = room(x,y);
    if (!allowed(a,b) || (!classic && (a.base || b.base))) continue;
    const gate = (S.terrain === 'rift' && a.x === 4 && x === 5)
      || (S.terrain === 'basin' && basinCell(a) !== basinCell(b));
    if (gate || gameRandom() < (TERRAIN[S.terrain]?.extra ?? .10)) setEdge(a.x,a.y,x,y,true);
  }
  if (!classic) naturalRooms(allowed);
  for (const [d, [dx, dy]] of Object.entries(DIRS)) {
    const nx = br.x + dx, ny = br.y + dy;
    if (!inMap(nx, ny)) continue;   // 地图边界的边是天然外墙（仅渲染金色，不可破）
    setEdge(br.x, br.y, nx, ny, false);
    S.goldWalls[edgeKey(br.x, br.y, nx, ny)] = wallStrength();
  }
  initWallSalvage(false);

  // 特殊房间互不重叠。开局视野内保底出现资源与商店两类目标，
  // 其余目标优先分散到出生点不同方向，避免一条走廊塞满、另一侧只剩赶路。
  const taken = new Set([idx(sx, sy), idx(br.x, br.y)]);
  const sectorLoads = { n: 0, e: 0, s: 0, w: 0 };
  const sectorOf = (r) => {
    const dx = r.x - sx, dy = r.y - sy;
    return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'e' : 'w') : (dy >= 0 ? 's' : 'n');
  };
  const claim = (r) => {
    taken.add(idx(r.x, r.y));
    sectorLoads[sectorOf(r)]++;
    return r;
  };
  const pick = (pool) => {
    const candidates = (pool || S.rooms).filter(r => !taken.has(idx(r.x, r.y)));
    if (!candidates.length) return null;
    const minLoad = Math.min(...candidates.map(r => sectorLoads[sectorOf(r)]));
    const balanced = candidates.filter(r => sectorLoads[sectorOf(r)] === minLoad);
    return claim(balanced[Math.floor(gameRandom() * balanced.length)]);
  };
  const spawnPaths = bfsDist(sx, sy);
  const pickNear = (oppositeTo) => {
    const near = S.rooms.filter(r => !taken.has(idx(r.x, r.y))
      && spawnPaths[idx(r.x, r.y)] >= 1 && spawnPaths[idx(r.x, r.y)] <= CONFIG.VISION);
    if (!near.length) return pick();
    if (!oppositeTo) return claim(near[Math.floor(gameRandom() * near.length)]);
    const ax = oppositeTo.x - sx, ay = oppositeTo.y - sy;
    near.sort((a, b) => {
      const avx = a.x - sx, avy = a.y - sy, bvx = b.x - sx, bvy = b.y - sy;
      const adot = (avx * ax + avy * ay) / Math.max(1, Math.hypot(avx, avy) * Math.hypot(ax, ay));
      const bdot = (bvx * ax + bvy * ay) / Math.max(1, Math.hypot(bvx, bvy) * Math.hypot(ax, ay));
      return adot - bdot;
    });
    return claim(near[0]);
  };
  const shopSpecialBag = shuffledBag(['treasure', 'skill', 'promote'], gameRandom);
  const makeShop = (r) => {
    if (!r) return;
    r.shop = true;
    r.shopSpecial = shopSpecialBag.pop();   // 两店特色必不重复；固定军需仍完全相同
    r.shopStock = { ram: 1, bomb: 2, treasure: 1, skill: 1, promote: 1, march: 1 };
  };
  const firstResource = pickNear();
  if (firstResource) firstResource.resource = true;
  const firstShop = pickNear(firstResource);
  makeShop(firstShop);
  const hubs = S.rooms.filter(r => Object.values(r.edges).filter(Boolean).length >= 3);
  for (let i = 1; i < CONFIG.RESOURCE_ROOMS; i++) {
    let pool;
    if (S.terrain === 'plain') pool = hubs;
    if (S.terrain === 'basin' && i <= 4) pool = S.rooms.filter(basinCell);
    if (S.terrain === 'ridge') pool = S.rooms.filter(r => spawnPaths[idx(r.x,r.y)] >= 6 && !hubs.includes(r));
    if (S.terrain === 'rift') pool = S.rooms.filter(r => (r.x < 5) === (i % 2 === 1) && Math.abs(r.x-4.5) <= 1.5 && bridges.includes(r.y));
    (pick(pool) || pick()).resource = true;
  }
  for (let i = 0; i < CONFIG.XBOW_CAMPS; i++) { const r = pick(); r.xbCamp = true; }   // 弩手营：独立征招据守弩手
  for (let i = 0; i < 4; i++) {   // 异象房：远看见微光，内容是 55/45 的赌局
    const r = pick();
    r.omen = true;
    r.omenGood = gameRandom() < 0.55;
    r.omenKind = r.omenGood
      ? ['salvage', 'strag', 'cache', 'intel'][Math.floor(gameRandom() * 4)]
      : 'ambush';
  }
  for (let i = 1; i < CONFIG.SHOPS; i++) makeShop(S.terrain === 'plain' ? pick(hubs) || pick() : pick());
  // 层间入口：裂缝/甬道强制互相 ≥4 格分散（迷雾里不至于全挤在一个角落）
  const entrances = [];
  const pickSpread = (minD) => {
    for (let tries = 0; tries < 200; tries++) {
      const r = S.rooms[Math.floor(gameRandom() * S.rooms.length)];
      if (taken.has(idx(r.x, r.y))) continue;
      if (S.terrain === 'rift' && tries < 150 && (r.x < 5) !== (entrances.length % 2 === 0)) continue;
      if (entrances.every(e => Math.abs(e.x - r.x) + Math.abs(e.y - r.y) >= minD)) {
        claim(r); entrances.push(r); return r;
      }
    }
    return pick();   // 实在散不开就放弃分散约束
  };
  for (let i = 0; i < CONFIG.CRACKS; i++) pickSpread(4).crack = (i % 3) + 1;   // 级别 1~3 循环
  // （传送阵已移除：上行只走裂缝，单程收税；回中层免费）
  const pickFar = () => {
    for (;;) {
      const r = S.rooms[Math.floor(gameRandom() * S.rooms.length)];
      if (!taken.has(idx(r.x, r.y)) && Math.abs(r.x - sx) + Math.abs(r.y - sy) >= 3) {
        claim(r); return r;
      }
    }
  };
  for (let i = 0; i < CONFIG.TUNNELS; i++) pickSpread(4).tunnel = true;

  // ★★★ 死胡同策略：识别只有 1 扇门的房间，放置额外资源
  const deadEnds = S.rooms.filter(r => {
    if (taken.has(idx(r.x, r.y))) return false;
    return Object.values(r.edges).filter(Boolean).length === 1;
  });
  // 随机选少量死胡同放资源（如果够多的话）
  const deadPool = shuffledBag(deadEnds, gameRandom);
  for (let i = 0; i < Math.min(CONFIG.DEAD_END_RESOURCE_ROOMS, deadPool.length); i++) {
    deadPool[i].resource = true;
    deadPool[i].deadEnd = true;
    taken.add(idx(deadPool[i].x, deadPool[i].y));
  }

  // ★★★ 天然安全房：1~2 间生命 125~140 的偏远房（离出生点 ≥5、离大本营 ≥3），
  // 开局即有的战略据点——值不值得绕路抢占是开局的第一个决策
  const safePool = shuffledBag(S.rooms.filter(r => !taken.has(idx(r.x, r.y)) && !r.mergedInto && r.area === 1
    && Math.abs(r.x - sx) + Math.abs(r.y - sy) >= 5
    && Math.abs(r.x - br.x) + Math.abs(r.y - br.y) >= 3), gameRandom);
  for (let i = 0; i < Math.min(2, safePool.length); i++) {
    safePool[i].life = 125 + Math.floor(gameRandom() * 16);
    safePool[i].safeActive = true;
    taken.add(idx(safePool[i].x, safePool[i].y));
  }

  // ★★★ 标记捷径墙：相邻但路径距离 ≥ 5 的墙壁，打破可大幅缩短行军
  // 这些墙会在地图上以裂纹显示（在 drawMidMap 中处理）
  S.shortcutWalls = new Set();
  const baseDist = bfsDist(S.spawn.x, S.spawn.y);
  for (let y = 0; y < CONFIG.H; y++) {
    for (let x = 0; x < CONFIG.W; x++) {
      for (const [d, [dx, dy]] of Object.entries(DIRS)) {
        const nx = x + dx, ny = y + dy;
        if (!inMap(nx, ny)) continue;
        if (edgeOpen(x, y, nx, ny)) continue; // 已经有门，跳过
        const d1 = baseDist[idx(x, y)], d2 = baseDist[idx(nx, ny)];
        if (d1 === Infinity || d2 === Infinity) continue;
        if (Math.abs(d1 - d2) >= 5) {
          S.shortcutWalls.add(edgeKey(x, y, nx, ny));
        }
      }
    }
  }
  // 为捷径墙两端的房间添加标记
  for (const key of S.shortcutWalls) {
    const [a, b] = key.split('|').map(Number);
    const ra = S.rooms[a], rb = S.rooms[b];
    if (ra && rb) {
      ra.shortcut = true;
      rb.shortcut = true;
    }
  }
}

/* ---------------- 寻路 ---------------- */
function bfsDist(sx, sy) {
  const d = new Array(CONFIG.W * CONFIG.H).fill(Infinity);
  if (room(sx, sy).collapsed) return d;
  d[idx(sx, sy)] = 0;
  const q = [[sx, sy]];
  while (q.length) {
    const [cx, cy] = q.shift();
    for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
      const nx = cx + dx, ny = cy + dy;
      if (!inMap(nx, ny) || room(nx, ny).collapsed) continue;
      if (!room(cx, cy).edges[dir]) continue;
      if (d[idx(nx, ny)] !== Infinity) continue;
      d[idx(nx, ny)] = d[idx(cx, cy)] + 1;
      q.push([nx, ny]);
    }
  }
  return d;
}

/* 敌军寻路：状态含进入方向，隔断房间禁止沿被挡轴直线穿行
 * （纵隔墙挡东西穿行、横隔墙挡南北穿行；进入/原路返回/沿另一轴通行均允许） */
function bfsDistEnemy(sx, sy) {
  const d = new Array(CONFIG.W * CONFIG.H).fill(Infinity);
  if (room(sx, sy).collapsed) return d;
  d[idx(sx, sy)] = 0;
  const best = {}; // "x,y,entryDir" → 最短距离
  const q = [[sx, sy, null, 0]];
  while (q.length) {
    const [cx, cy, entry, dist] = q.shift();
    if (dist > d[idx(cx, cy)]) continue;
    for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
      const nx = cx + dx, ny = cy + dy;
      if (!inMap(nx, ny) || room(nx, ny).collapsed) continue;
      if (!room(cx, cy).edges[dir]) continue;
      const r = room(cx, cy);
      if (entry && r.partition) {
        const crossEW = (a, b) => (a === 'e' && b === 'w') || (a === 'w' && b === 'e');
        const crossNS = (a, b) => (a === 'n' && b === 's') || (a === 's' && b === 'n');
        if (r.partition === 'v' && crossEW(entry, dir)) continue;
        if (r.partition === 'h' && crossNS(entry, dir)) continue;
      }
      const nd = dist + 1;
      if (nd < d[idx(nx, ny)]) d[idx(nx, ny)] = nd;
      // 记录"进入侧"（= 来向的反方向）供隔断判定：沿被挡轴直行穿越 = 从 A 侧进 B 侧出；
      // 原路返回（同侧进出）与转向另一轴放行。此前误记为来向，导致直行穿越永不触发、隔断形同虚设
      const entrySide = OPP[dir];
      const k = nx + ',' + ny + ',' + entrySide;
      if (best[k] !== undefined && best[k] <= nd) continue;
      best[k] = nd;
      q.push([nx, ny, entrySide, nd]);
    }
  }
  return d;
}

/* ---------------- 房间状态档位（生命只影响数值与腐烂贴花，不改几何） ---------------- */
function roomTier(life) { return life > 80 ? 0 : life > 50 ? 1 : life > 20 ? 2 : 3; }
const TIER_NAME = ['完好', '磨损', '破损', '危房'];

/* ---------------- 兵种模型（SVG，用于侧栏面板） ---------------- */
function unitSVG(type) {
  if (type === 'sword')
    return `<svg viewBox="0 0 20 28" class="unit">` +
      `<path d="M4 7a6 6 0 0 1 12 0v1.5H4z" fill="#d9a441"/>` +
      `<circle cx="10" cy="9" r="4" fill="#f0c795"/>` +
      `<rect x="5.5" y="13" width="9" height="9" rx="2.5" fill="#3f6fb5"/>` +
      `<rect x="5.5" y="22" width="3.5" height="5" fill="#2c4f84"/><rect x="11" y="22" width="3.5" height="5" fill="#2c4f84"/>` +
      `<line x1="15.5" y1="14" x2="19" y2="4" stroke="#dfe6f2" stroke-width="1.8"/>` +
      `<line x1="15.5" y1="14" x2="17.5" y2="16" stroke="#8a6d3b" stroke-width="1.8"/></svg>`;
  if (type === 'shield')
    return `<svg viewBox="0 0 20 28" class="unit">` +
      `<path d="M4 7a6 6 0 0 1 12 0v1.5H4z" fill="#d9a441"/>` +
      `<circle cx="10" cy="9" r="4" fill="#f0c795"/>` +
      `<rect x="5.5" y="13" width="9" height="9" rx="2.5" fill="#3f6fb5"/>` +
      `<rect x="6" y="22" width="3.5" height="5" fill="#2c4f84"/><rect x="11" y="22" width="3.5" height="5" fill="#2c4f84"/>` +
      `<rect x="11.5" y="12" width="7" height="11" rx="3" fill="#8a97a8" stroke="#e3e9f2" stroke-width="1.2"/></svg>`;
  if (type === 'xbow') // 弩手：橄榄绿甲 + 弩
    return `<svg viewBox="0 0 20 28" class="unit">` +
      `<path d="M4 7a6 6 0 0 1 12 0v1.5H4z" fill="#d9a441"/>` +
      `<circle cx="10" cy="9" r="4" fill="#f0c795"/>` +
      `<rect x="5.5" y="13" width="9" height="9" rx="2.5" fill="#6a8a4a"/>` +
      `<rect x="5.5" y="22" width="3.5" height="5" fill="#43603c"/><rect x="11" y="22" width="3.5" height="5" fill="#43603c"/>` +
      `<line x1="13.5" y1="14.5" x2="19" y2="14.5" stroke="#5a4326" stroke-width="1.8"/>` +
      `<line x1="16.5" y1="11.5" x2="16.5" y2="17.5" stroke="#5a4326" stroke-width="1.5"/></svg>`;
  if (type === 'dragoon') // 龙骑士：蓝甲 + 翼 + 长枪
    return `<svg viewBox="0 0 22 28" class="unit">` +
      `<path d="M2 12 L7 7 L7 12z" fill="#9fc2e8"/><path d="M20 12 L15 7 L15 12z" fill="#9fc2e8"/>` +
      `<path d="M5 7a6 6 0 0 1 12 0v1.5H5z" fill="#d9a441"/>` +
      `<circle cx="11" cy="9" r="4" fill="#f0c795"/>` +
      `<rect x="6.5" y="13" width="9" height="9" rx="2.5" fill="#5a8fd0"/>` +
      `<rect x="6.5" y="22" width="3.5" height="5" fill="#2c4f84"/><rect x="12" y="22" width="3.5" height="5" fill="#2c4f84"/>` +
      `<line x1="16" y1="24" x2="20" y2="2" stroke="#c9d6e8" stroke-width="1.6"/></svg>`;
  if (type === 'bomber') // 投弹手：蓝甲 + 炸弹
    return `<svg viewBox="0 0 20 28" class="unit">` +
      `<path d="M4 7a6 6 0 0 1 12 0v1.5H4z" fill="#d9a441"/>` +
      `<circle cx="10" cy="9" r="4" fill="#f0c795"/>` +
      `<rect x="5.5" y="13" width="9" height="9" rx="2.5" fill="#4a7ab8"/>` +
      `<rect x="5.5" y="22" width="3.5" height="5" fill="#2c4f84"/><rect x="11" y="22" width="3.5" height="5" fill="#2c4f84"/>` +
      `<circle cx="16" cy="15" r="3.5" fill="#3a3a44"/>` +
      `<line x1="16" y1="11.5" x2="17.5" y2="9" stroke="#c9a227" stroke-width="1.2"/></svg>`;
  return `<svg viewBox="0 0 20 28" class="unit">` +
    `<path d="M4 7.5a6 6 0 0 1 12 0v1.5H4z" fill="#5a1f18"/>` +
    `<path d="M4 6 L1.5 2.5 L5 4z" fill="#5a1f18"/><path d="M16 6 L18.5 2.5 L15 4z" fill="#5a1f18"/>` +
    `<circle cx="10" cy="9.5" r="4" fill="#e0a080"/>` +
    `<rect x="5.5" y="13.5" width="9" height="9" rx="2.5" fill="#b03a2e"/>` +
    `<rect x="5.5" y="22.5" width="3.5" height="5" fill="#7e2a20"/><rect x="11" y="22.5" width="3.5" height="5" fill="#7e2a20"/>` +
    `<line x1="15" y1="24" x2="17.5" y2="3" stroke="#d98c7a" stroke-width="1.5"/>` +
    `<path d="M17.5 3 L16 6 L19 6z" fill="#c9c9c9"/></svg>`;
}

/* ---------------- 房间生命力系统 ---------------- */
/* 合并组（主动破墙融合）：全组共用主格的生命与面积。主格 mergedInto=null；
 * 被并格 mergedInto 指向主格坐标（链式跟随到根）。 */
function masterRoom(r) {
  let guard = 0;
  while (r.mergedInto && guard++ < 100) r = room(r.mergedInto.x, r.mergedInto.y);
  return r;
}
function safeRoomKey(r) {
  const m = masterRoom(r);
  return `${m.x},${m.y}`;
}
function isSafeRoom(r) {
  const m = masterRoom(r);
  return !m.base && !m.collapsed && !!m.safeActive && m.life > CONFIG.SAFE_BREAK_LIFE;
}
/* 据点预报不改变任何状态：给玩家看到本夜维护、是否会失效和下一日长驻税。 */
function safeMaintenanceForecast(r) {
  const m = masterRoom(r);
  if (!isSafeRoom(m)) return null;
  const charged = Array.isArray(S.safeVisitedToday) && S.safeVisitedToday.includes(safeRoomKey(m));
  const nextStreak = m.safeLastUseDay === S.day - 1 ? (m.safeUseStreak || 0) + 1 : 1;
  const half = !!(S.passive && S.passive.safeDelay);
  const base = half ? CONFIG.SAFE_LIFE_COST / 2 : CONFIG.SAFE_LIFE_COST;
  const maintenance = Math.round(base + 2 * (nextStreak - 1) * (half ? 0.5 : 1));
  const afterLife = Math.max(0, m.life - maintenance);
  const nextStay = (S.safeStreak || 0) + 1;
  const nextTax = Math.max(0, nextStay - CONFIG.SAFE_FREE_DAYS);
  return { charged, maintenance, afterLife, keepsShelter: afterLife > CONFIG.SAFE_BREAK_LIFE,
    nextStreak, nextStay, nextTax };
}

/* 本局记录只保存在当前存档，用于复盘平衡和发现低可见玩法；不上传玩家行为。 */
function recordRunStat(group, key) {
  if (!S.runStats || typeof S.runStats !== 'object') S.runStats = { actions: {}, battles: { win: 0, loss: 0 }, outcomes: {}, layerDays: {} };
  if (!S.runStats[group] || typeof S.runStats[group] !== 'object') S.runStats[group] = {};
  S.runStats[group][key] = (S.runStats[group][key] || 0) + 1;
}
const RUN_ACTION_NAMES = {
  'train-atk': '训练攻击', 'train-def': '训练防御', rest: '休整', camp: '扎营',
  'air-support': '空中支援',
  'relay-build': '升级接应营寨', relay: '营寨接应',
  'port-transport': '港间转运',
  'recruit-sword': '招募剑客', 'recruit-shield': '招募盾兵', 'recruit-xbow': '征招弩手',
  'hire-sword': '雇佣剑客', 'hire-shield': '雇佣盾兵', expand: '扩充特异兵', hire: '雇佣接替者',
  dig: '挖掘', 'shop-open': '进入商店', 'build-wall': '封门分房', 'build-part-h': '横隔断',
  'build-part-v': '纵隔断', 'break-wall': '破墙', 'use-bomb': '选择投弹', 'bomb-detonated': '引爆炸弹',
  'ram-hit': '槌击金墙', 'supply-blockade': '截断辎道', 'isle-push': '协令推岛', space: '空间构筑',
  strike: '远程打击', slay: '灭口断航', conquer: '征服部落', summon: '唤魂', tribute: '献宝议价',
  inject: '注怨入敌', trial: '回声试炼', abandon: '遣散怨魂', 'earth-siege': '地脉突袭',
  'siege-arrow': '夺取箭楼', 'siege-arsenal': '焚毁军械库', 'siege-surrender': '孤城劝降',
  'garrison-xbow': '留守哨营', 'withdraw-xbow': '撤回弩手', assimilate: '建设安全港',
  'use-crack': '穿越裂缝', 'use-tunnel': '进入甬道', retreat: '全身而退', exit: '返回地面',
  'claim-boon': '领取天恩', disband: '遣散换点', 'rebel-spawned': '叛军生成',
};
function runStatsSummary() {
  const stats = S.runStats || {};
  const acts = Object.entries(stats.actions || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const actText = acts.length ? acts.map(([k, n]) => `${RUN_ACTION_NAMES[k] || k} ${n}`).join('　') : '尚无行动记录';
  const battles = stats.battles || {};
  return `动作尝试：${actText}<br>战斗：胜 ${battles.win || 0} · 负 ${battles.loss || 0}`;
}
function runStatsReport() {
  const stats = S.runStats || {}, battles = stats.battles || {}, days = stats.layerDays || {};
  const actions = Object.entries(stats.actions || {}).sort((a, b) => b[1] - a[1]);
  const outcomes = Object.entries(stats.outcomes || {}).sort((a, b) => b[1] - a[1]);
  const layerName = { mid: '中层', upper: '上层', lower: '下层' };
  const lines = [
    '失落救赎 · 本局复盘',
    `地面第 ${S.day} 天 · 当前${layerName[S.layer] || S.layer}`,
    `各层日结：中层 ${days.mid || 0} · 上层 ${days.upper || 0} · 下层 ${days.lower || 0}`,
    `当前资源：木材 ${S.wood} · 炸弹 ${S.bombs} · 攻城槌可撞 ${siegeRamDurability()} 次 · 失落币 ${S.gold}`,
    `当前地面兵力 ${armyTotal()}${S.lower ? ` · 本趟怨魂 ${S.lower.army} · 部落兵 ${S.lower.conquered}` : ''}`,
    `战斗：胜 ${battles.win || 0} · 负 ${battles.loss || 0}`,
    `动作尝试：${actions.length ? actions.map(([k, n]) => `${RUN_ACTION_NAMES[k] || k}×${n}`).join('、') : '无'}`,
    `结局：${outcomes.length ? outcomes.map(([k, n]) => `${k}×${n}`).join('、') : '尚未结束'}`,
  ];
  return lines.join('\n');
}
function copyRunStats(button) {
  const report = runStatsReport();
  const done = (ok) => {
    if (!button) return;
    button.textContent = ok ? '已复制' : '复制失败';
    setTimeout(() => { if (button && button.isConnected) button.textContent = '复制本局复盘'; }, 1200);
  };
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(report).then(() => done(true)).catch(() => done(copyTextFallback(report)));
    return;
  }
  done(copyTextFallback(report));
}
function copyTextFallback(text) {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return false;
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', '');
  ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try { ok = !!document.execCommand && document.execCommand('copy'); } catch (e) {}
  ta.remove();
  return ok;
}
/* 据点采用 120/80 双阈值：>120 激活，<=80 失效；中间区间保留既有状态。 */
function updateSafeRoom(r, announce = false) {
  const m = masterRoom(r);
  const was = !!m.safeActive;
  if (m.base || m.collapsed || m.life <= CONFIG.SAFE_BREAK_LIFE) m.safeActive = false;
  else if (m.life > CONFIG.SAFE_LIFE) m.safeActive = true;
  if (announce && !was && m.safeActive)
    log(`房间 (${m.x},${m.y}) 已筑成整备据点：生命降至 ${CONFIG.SAFE_BREAK_LIFE} 前持续提供庇护。`, 'good');
  if (announce && was && !m.safeActive)
    log(`房间 (${m.x},${m.y}) 生命降至 ${m.life}，整备据点失效。`, 'bad');
  if (announce && was && !m.safeActive && S.layer === 'mid' && typeof sfx === 'function') sfx('danger');
  if (!was && m.safeActive && playerGroup().some(c => masterRoom(c) === m)) markSafeVisit(m);
  return isSafeRoom(m);
}
function markSafeVisit(r) {
  const m = masterRoom(r);
  if (!isSafeRoom(m)) return;
  if (!Array.isArray(S.safeVisitedToday)) S.safeVisitedToday = [];
  const key = safeRoomKey(m);
  if (!S.safeVisitedToday.includes(key)) S.safeVisitedToday.push(key);
}
function beginSafeDay() {
  S.safeVisitedToday = [];
  if (S.layer === 'mid') markSafeVisit(room(S.player.x, S.player.y));
}
/* 每日全局一次整备减免（-1 AP）；休息不在其中，行动仍照常磨损房间。 */
function spendSafePrep(r, normalCost) {
  if (isSafeRoom(r) && S.safePrepUsedDay !== S.day) {
    const discounted = Math.max(0, normalCost - 1);
    if (discounted > 0 && !spend(discounted)) return false;
    S.safePrepUsedDay = S.day;
    markSafeVisit(r);
    log(`整备据点：本日首次训练/招募减免 1 行动点（本次 ${discounted} 点）。`, 'good');
    return true;
  }
  return spend(normalCost);
}
function chargeSafeVisits(currentRoom) {
  const currentSafe = !!currentRoom && isSafeRoom(currentRoom);
  if (currentSafe) markSafeVisit(currentRoom);
  S.safeShelterTonight = currentSafe;   // 先锁定本夜庇护，再结算维护；不会因本次扣费当夜失守
  S.safeStreak = currentSafe ? (S.safeStreak || 0) + 1 : 0;
  const charged = new Set();
  for (const key of Array.isArray(S.safeVisitedToday) ? S.safeVisitedToday : []) {
    const [x, y] = key.split(',').map(Number);
    if (!inMap(x, y)) continue;
    const m = masterRoom(room(x, y));
    const mk = safeRoomKey(m);
    if (charged.has(mk) || m.collapsed || m.base) continue;
    charged.add(mk);
    m.safeUseStreak = m.safeLastUseDay === S.day - 1 ? (m.safeUseStreak || 0) + 1 : 1;
    m.safeLastUseDay = S.day;
    const half = S.passive && S.passive.safeDelay;
    const base = half ? CONFIG.SAFE_LIFE_COST / 2 : CONFIG.SAFE_LIFE_COST;
    const cost = Math.round(base + 2 * (m.safeUseStreak - 1) * (half ? 0.5 : 1));
    damageRoom(m, cost, '（整备据点维护）');
    log(`整备据点 (${m.x},${m.y}) 当日启用：生命 -${cost}（连续使用第 ${m.safeUseStreak} 天）${half ? '（旧档延时生效）' : ''}。`);
  }
}
/* 合并组全部格子（含主格） */
function groupCells(m) {
  return S.rooms.filter(c => !c.collapsed && masterRoom(c) === m);
}
/* 玩家所在合并组（废墟中无有效组格：自身一格即"组"，否则会困死在废墟里） */
function playerGroup() {
  const g = groupCells(masterRoom(room(S.player.x, S.player.y)));
  return g.length ? g : [room(S.player.x, S.player.y)];
}

/* 只沿当前合并房间实际敞开的边寻路；隔断廊桥按原规则不阻挡己方。 */
function playerRoomPath(matches) {
  const start = room(S.player.x, S.player.y);
  if (start.collapsed || start.base) return null;
  const master = masterRoom(start), queue = [start], previous = new Map([[start, null]]);
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    if (matches(cell)) {
      const path = [];
      for (let c = cell; c; c = previous.get(c)) path.push(c);
      return path.reverse();
    }
    for (const [dx, dy] of Object.values(DIRS)) {
      const x = cell.x + dx, y = cell.y + dy;
      if (!inMap(x, y) || !edgeOpen(cell.x, cell.y, x, y)) continue;
      const next = room(x, y);
      if (next.collapsed || next.base || masterRoom(next) !== master || previous.has(next)) continue;
      previous.set(next, cell); queue.push(next);
    }
  }
  return null;
}
/* 大房间立足点：取每个横条/竖条（行/列内的最大连续段）的中心作候选，
 * 站离全组几何平均点最近的那个（规则矩形 = 几何中心；L 形等异形 = 最近条带中心） */
function groupStandPoint(m) {
  const cells = groupCells(m);
  if (!cells.length) return { x: m.x + 0.5, y: m.y + 0.5 };   // 废墟等无格组：站本格中心
  const cx = cells.reduce((s, c) => s + c.x + 0.5, 0) / cells.length;
  const cy = cells.reduce((s, c) => s + c.y + 0.5, 0) / cells.length;
  if (cells.length === 1) return { x: cx, y: cy };
  const cands = [];
  const rows = {}, cols = {};
  for (const c of cells) { (rows[c.y] = rows[c.y] || []).push(c); (cols[c.x] = cols[c.x] || []).push(c); }
  const runCenters = (list, horiz) => {
    list.sort((a, b) => horiz ? a.x - b.x : a.y - b.y);
    let run = [list[0]];
    for (let i = 1; i <= list.length; i++) {
      const cont = i < list.length && (horiz ? list[i].x === list[i - 1].x + 1 : list[i].y === list[i - 1].y + 1);
      if (cont) { run.push(list[i]); continue; }
      cands.push(horiz
        ? { x: (run[0].x + run[run.length - 1].x + 1) / 2, y: run[0].y + 0.5 }
        : { x: run[0].x + 0.5, y: (run[0].y + run[run.length - 1].y + 1) / 2 });
      run = [list[i]];
    }
  };
  for (const l of Object.values(rows)) runCenters(l, true);
  for (const l of Object.values(cols)) runCenters(l, false);
  let best = cands[0], bd = Infinity;
  for (const c of cands) {
    const d = Math.hypot(c.x - cx, c.y - cy);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
function roomCap(r, life, area) {
  const m = masterRoom(r);
  // 可指定施工/训练后的生命和面积；预估与实际容量共用同一取整。
  return Math.max(0, Math.floor(CONFIG.BASE_CAP * (life === undefined ? m.life : life) / 100
    * (area === undefined ? (m.area || 1) : area)));
}
function armyTotal() { return S.player.sword + S.player.shield + S.player.dragoon + S.player.bomber + S.player.xbow; }

function damageRoom(r, amount, reason) {
  r = masterRoom(r);   // 合并组共担损伤（打到任何一格都记在主房头上）
  if (r.collapsed) return;
  const t0 = roomTier(r.life);
  r.life = Math.max(0, r.life - amount);
  if (r.safeActive) updateSafeRoom(r, true);
  const t1 = roomTier(r.life);
  if (t1 > t0 && r.life > 0)
    log(`房间 (${r.x},${r.y}) 状态恶化：「${TIER_NAME[t0]}」→「${TIER_NAME[t1]}」。`, 'bad');
  // 生命归零 = 坍塌（空地 4 天后重建，重建生命逐次衰减）；
  // 不分死因一律坍塌——炸弹焦土是全游戏唯一的不可逆毁坏（见 scorchRoom）。
  if (r.life <= 0) collapseRoom(r, reason);
}

function collapseRoom(r, reason = '') {
  r = masterRoom(r);
  if (r.collapsed) return;
  // 合并组整体坍塌（大房间同生共死）
  const cells = r.area > 1 ? groupCells(r) : [r];
  for (const c of cells) {
    c.edgeBackup = { ...c.edges };      // 坍塌前墙型快照，重建时恢复（防止地图逐渐紊乱）
    c.collapsed = true;
    c.life = 0;
    if (c.camp && c.garrisonXbow) { S.deadTotal += c.garrisonXbow; c.garrisonXbow = 0; }   // 房塌营毁，留守弩手殉职
    c.resource = false; c.camp = false; delete c.relay; c.deadEnd = false; c.shortcut = false;
    c.partition = null;
    c.safeActive = false; c.safeUseStreak = 0; c.safeLastUseDay = 0;
    c.mergedInto = null;
    c.area = 1;
    c.respawn = CONFIG.RESPAWN_DAYS;
    c.rebuilds = (c.rebuilds || 0) + 1;   // 坍塌计数：重建生命逐次衰减，反复耗房=这块地永久贫瘠
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (inMap(nx, ny)) {
        S.brokenEdges.delete(edgeKey(c.x, c.y, nx, ny));
        setEdge(c.x, c.y, nx, ny, false);
      }
    }
  }
  log(`房间 (${r.x},${r.y}) 生命力归零，坍塌了！${reason}${cells.length > 1 ? `（合并的 ${cells.length} 格一同坍塌）` : ''}（${CONFIG.RESPAWN_DAYS} 天后空地将重建）`, 'bad');
  if (S.layer === 'mid') for (const c of cells) pushFx(c.x + 0.5, c.y + 0.5, 'boom', '', 750);
  S.enemies = S.enemies.filter(e => {
    if (cells.some(c => c.x === e.x && c.y === e.y)) {
      S.deadTotal += e.size;          // 活埋的敌军计入累计战死（下层怨魂军团的兵源）
      log(`一支 ${e.size} 人的敌军被活埋在坍塌的房间里！（计入下层兵源）`, 'good');
      return false;
    }
    return true;
  });
  if (S.layer === 'mid' && cells.some(c => c.x === S.player.x && c.y === S.player.y)) {
    killArmy();
    defeat('天道难违', '房间坍塌，你的军队被尽数埋葬，只余主帅一人。');
  }
}

/* 炸弹焦土：整房（含合并组）永久焚毁——活埋房内所有单位，地块化为焦土，
 * 永不重建、永不可通行。与坍塌（会重建）不同：这是在地图上做减法的终极手段。 */
function scorchRoom(r, reason = '') {
  r = masterRoom(r);
  if (r.collapsed) return;
  const cells = r.area > 1 ? groupCells(r) : [r];
  for (const c of cells) {
    c.collapsed = true;      // 复用坍塌的禁行/绘制通路
    c.scorched = true;       // 但焦土永不重建
    c.life = 0;
    if (c.camp && c.garrisonXbow) { S.deadTotal += c.garrisonXbow; c.garrisonXbow = 0; }   // 房塌营毁，留守弩手殉职
    c.resource = false; c.camp = false; delete c.relay; c.deadEnd = false; c.shortcut = false;
    c.partition = null;
    c.safeActive = false; c.safeUseStreak = 0; c.safeLastUseDay = 0;
    c.mergedInto = null;
    c.area = 1;
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (inMap(nx, ny)) {
        S.brokenEdges.delete(edgeKey(c.x, c.y, nx, ny));
        setEdge(c.x, c.y, nx, ny, false);
      }
    }
  }
  log(`房间 (${r.x},${r.y}) 被炸成焦土！${reason}${cells.length > 1 ? `（合并的 ${cells.length} 格一同焚毁）` : ''}——此地永不可通行，永不重建。`, 'bad');
  if (S.layer === 'mid') for (const c of cells) pushFx(c.x + 0.5, c.y + 0.5, 'boom', '', 750);
  S.enemies = S.enemies.filter(e => {
    if (cells.some(c => c.x === e.x && c.y === e.y)) {
      S.deadTotal += e.size;          // 活埋的敌军计入累计战死（下层怨魂军团的兵源）
      log(`一支 ${e.size} 人的敌军被活埋在焦土之下！（计入下层兵源）`, 'good');
      return false;
    }
    return true;
  });
  if (S.layer === 'mid' && cells.some(c => c.x === S.player.x && c.y === S.player.y)) {
    killArmy();
    defeat('引火自焚', '你在自己脚下引爆了炸弹，军队与房间一同化为焦土。');
  }
}

/* 主动合并（破墙）：B 组整体并入 A 组，生命按面积加权平均（合并是继承不是治愈）。 */
function absorbRoom(A, B) {
  if (A === B || B.collapsed) return;
  const cells = groupCells(B);
  const tot = A.area + B.area;
  A.life = Math.min(CONFIG.LIFE_MAX,
    Math.round((A.life * A.area + B.life * B.area) / tot * 10) / 10);
  A.safeActive = (!!A.safeActive || !!B.safeActive) && A.life > CONFIG.SAFE_BREAK_LIFE;
  A.safeUseStreak = Math.max(A.safeUseStreak || 0, B.safeUseStreak || 0);
  A.safeLastUseDay = Math.max(A.safeLastUseDay || 0, B.safeLastUseDay || 0);
  A.area = tot;
  for (const c of cells) c.mergedInto = { x: A.x, y: A.y };
  log(`破墙融合：房间 (${B.x},${B.y}) 并入 (${A.x},${A.y})——大房间 ${A.area} 格，容量 ${roomCap(A)}；生命按面积加权平均 → ${A.life}。`, 'day');
}

/* 分房（合并组内部造墙）：沿格界把大房间一分为二。
 * 主格所在侧保留原主格，另一侧独立（生命密度不变）；墙须先在两格之间封好。 */
function splitRoom(A, wallCellB) {
  const inGroup = (c) => !c.collapsed && masterRoom(c) === A;
  // 从主格出发 BFS（只走组内开口）= 留下的一侧
  const stay = new Set([idx(A.x, A.y)]);
  const queue = [A];
  while (queue.length) {
    const c = queue.pop();
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (!inMap(nx, ny) || stay.has(idx(nx, ny)) || !c.edges[d]) continue;
      const nc = room(nx, ny);
      if (!inGroup(nc)) continue;
      stay.add(idx(nx, ny)); queue.push(nc);
    }
  }
  const others = groupCells(A).filter(c => !stay.has(idx(c.x, c.y)));
  if (!others.length) return false;
  const M2 = others.includes(wallCellB) ? wallCellB : others[0];
  M2.mergedInto = null;
  M2.area = others.length;
  M2.life = A.life;
  M2.safeActive = A.safeActive && A.life > CONFIG.SAFE_LIFE;
  M2.safeUseStreak = 0; M2.safeLastUseDay = 0;
  for (const c of others) if (c !== M2) c.mergedInto = { x: M2.x, y: M2.y };
  A.area = stay.size;
  log(`中间造墙：大房间一分为二——(${M2.x},${M2.y}) 侧独立（${M2.area} 格），生命密度不变（各 ${M2.life}）。`);
  return true;
}

function rebuildRooms() {
  // 只有坍塌的空地块会重建（恢复原墙型，生命随坍塌次数衰减）；
  // 废墟（暴力破坏）与焦土（炸弹）永不自动重建——废墟只能靠「清理重建」修复。
  for (const r of S.rooms) {
    if (!r.collapsed || r.scorched) continue;   // 焦土永不重建
    r.respawn--;
    if (r.respawn > 0) continue;
    r.collapsed = false;
    r.life = Math.max(30, CONFIG.REBUILD_LIFE - 15 * Math.max(0, (r.rebuilds || 0) - 1));   // 衰减：60 → 45 → 30（下限）
    r.safeActive = false; r.safeUseStreak = 0; r.safeLastUseDay = 0;
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = r.x + dx, ny = r.y + dy;
      if (!inMap(nx, ny)) continue;
      if (room(nx, ny).collapsed) continue;
      // 与永久废墟相邻的墙不再重建：废墟的开放性优先，
      // 两侧统一保持打开（否则墙的状态两侧不一致：看着没墙却走不了）
      setEdge(r.x, r.y, nx, ny, r.edgeBackup ? !!r.edgeBackup[d] : true);
    }
    r.edgeBackup = null;
    log(`空地块 (${r.x},${r.y}) 上建起了新房间（生命 ${r.life}${(r.rebuilds || 0) > 1 ? `，历经 ${r.rebuilds} 次坍塌，已大不如前` : ''}，原墙型恢复）。`);
  }
}

function normalizeElite() {
  const p = S.player;
  if (!p.elite) p.elite = {};
  for (const t of UNIT_TYPES) p.elite[t] = Math.max(0, Math.min(p[t] || 0, p.elite[t] || 0));
}
const NEUTRAL_MORALE = { people: 0, army: 0 };
function storyMorale() { return S.story?.morale || NEUTRAL_MORALE; }
function armyMorale() { return storyMorale().army; }
function popularSupport() { return storyMorale().people; }
function recruitLimit() { return CONFIG.RECRUIT_NUM + popularSupport(); }

function eliteLoss(before, elite, removed) {
  if (!elite || !removed) return 0;
  if (armyMorale() >= 3) return Math.max(0, elite - (before - removed));
  return Math.round(elite * removed / before);
}
function removePlayerUnits(t, count) {
  const p = S.player;
  normalizeElite();
  const before = Math.max(0, p[t] || 0);
  const removed = Math.min(before, Math.max(0, Math.floor(count || 0)));
  if (!removed) return { count: 0, elite: 0 };
  const eliteBefore = p.elite[t] || 0;
  const eliteLost = eliteLoss(before, eliteBefore, removed);
  p[t] = before - removed;
  p.elite[t] = eliteBefore - eliteLost;
  return { count: removed, elite: eliteLost };
}
function keepPlayerUnits(t, keep) {
  const p = S.player;
  normalizeElite();
  const before = Math.max(0, p[t] || 0);
  const kept = Math.min(before, Math.max(0, Math.floor(keep || 0)));
  const eliteBefore = p.elite[t] || 0;
  p[t] = kept;
  p.elite[t] = armyMorale() >= 3 ? Math.min(kept, eliteBefore)
    : before > 0 ? Math.min(kept, Math.round(eliteBefore * kept / before)) : 0;
  return before - kept;
}
function killArmy() {
  S.deadTotal += armyTotal();
  for (const t of UNIT_TYPES) S.player[t] = 0;
  S.player.elite = { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 };
}

/* 超编检查：immediate=true 时立即压损房间（分房/破墙合并等容量骤减的瞬间）；
 * 否则仅警告（日结统一扣）。压损可能触发合并/坍塌——危房养不下大军。 */
function enforceCapacity(immediate) {
  const r = room(S.player.x, S.player.y);
  const over = armyTotal() - roomCap(r);
  if (over <= 0) return;
  log(`房间拥挤（超编 ${over} 人）：每日将持续损耗房间生命，请转移或遣散。`, 'bad');
  if (immediate && !r.collapsed) {
    const dmg = Math.ceil(over / 3);
    const sp = groupStandPoint(masterRoom(r));
    pushFx(sp.x, sp.y, 'no-ap', `超编压损 -${dmg}`, 900);
    damageRoom(r, dmg, '（大军涌入压损）');
    log(`大军涌入狭小房间，房梁吱呀作响：房间生命 -${dmg}。`, 'bad');
  }
}

/* ---------------- 战斗 ---------------- */
/* 兵种克制环：剑客克投弹手、投弹手克盾兵、盾兵克龙骑士、龙骑士克剑客 */
const COUNTERS = { sword: 'bomber', bomber: 'shield', shield: 'dragoon', dragoon: 'sword' };
const TYPE_CN = { sword: '刀盾', shield: '长枪', dragoon: '游骑', bomber: '火油' };
function counterMult(atkType, defType) {
  if (COUNTERS[atkType] === defType) return 1.5;  // 克制
  if (COUNTERS[defType] === atkType) return 0.7;  // 被克
  return 1;
}
function unitHeadcount(p) {
  return UNIT_TYPES.reduce((sum, t) => sum + Math.max(0, p[t] || 0), 0);
}

function cloneBattleUnits(p) {
  const out = { atk: Math.max(0, p.atk || 0), def: Math.max(0, p.def || 0), elite: {} };
  for (const t of UNIT_TYPES) {
    out[t] = Math.max(0, p[t] || 0);
    out.elite[t] = Math.max(0, Math.min(out[t], p.elite && p.elite[t] || 0));
  }
  return out;
}

function shieldWall(p) {
  return p.shield >= CONFIG.SHIELD_WALL_MIN && !!(p.dragoon || p.bomber || p.xbow);
}
function situationEnemyVisible(e, distP) {
  if (!e || e.size <= 0) return false;
  return e.returning || S.beaconDays > 0 || isCmdr('bai') || distP[idx(e.x, e.y)] <= CONFIG.VISION
    || campInRange(e, CONFIG.CAMP_WATCH);
}
function campInRange(pos, range) {
  return S.rooms.some(c => c.camp && !c.collapsed && Math.abs(c.x - pos.x) + Math.abs(c.y - pos.y) <= range);
}
function unitPower(p, enemyType, cramped, ambush, camp = false, raid = false) {
  const wall = shieldWall(p);
  let sum = 0;
  for (const t of UNIT_TYPES) {
    const base = (t === 'sword' ? CONFIG.SWORD_ATK : t === 'shield' ? CONFIG.SHIELD_DEF
      : t === 'dragoon' ? CONFIG.DRAGOON_ATK : t === 'xbow' ? CONFIG.XBOW_ATK : CONFIG.BOMBER_ATK)
      + CONFIG.TRAIN_BONUS * (t === 'shield' ? p.def : p.atk);
    // 狭窄战场：远程兵种（龙骑士/投弹手）施展不开，战力 ×0.5
    const terrainK = (cramped && (t === 'dragoon' || t === 'bomber')) ? 0.5 : 1;
    let cntK = enemyType ? counterMult(t, enemyType) : 1;
    if (cntK === 1.5 && isCmdr('yan') && S.skills.b >= 2) cntK = 1.75;
    // 弩手·据守反击：防守更强，但主动出击不再额外受罚；可在弩手营卸装换回剑客。
    if (t === 'xbow') cntK *= ambush ? 1.3 : 1;
    if (wall && (t === 'dragoon' || t === 'bomber' || t === 'xbow')) cntK *= 1 + CONFIG.RANGED_BONUS;
    if (camp && t === 'xbow') cntK *= 1 + CONFIG.RANGED_BONUS;
    if (raid && t === 'bomber') cntK *= 1 + CONFIG.BOMBER_RAID_BONUS;
    sum += p[t] * base * cntK * terrainK;
    if (p.elite && p.elite[t] > 0)   // 精锐老兵：每名额外 +40% 基础战力
      sum += Math.min(p.elite[t], p[t]) * base * 0.4 * cntK * terrainK;
  }
  // 淬炼 Lv3：全军战力 +10%
  if (isCmdr('yan') && S.skills.a >= 3) sum *= 1.1;
  return sum;
}

function playerPower(enemyType, cramped, ambush) {
  return unitPower(S.player, enemyType, cramped, ambush,
    ambush && S.layer === 'mid' && S.player.xbow && campInRange(S.player, CONFIG.SENTRY_RANGE));
}

/* 与真实减员共用同一套逐兵种取整和盾兵承伤规则。
 * 评估器只修改副本，用来区分“有效战力”和“战后实际人数”。 */
function combatLossPlan(units, frac) {
  const after = cloneBattleUnits(units);
  const losses = {};
  for (const t of UNIT_TYPES) losses[t] = Math.min(after[t], Math.round(after[t] * frac));
  if (after.shield > 0) {
    let cap = after.shield - losses.shield;
    for (const t of ['sword', 'dragoon', 'bomber']) {
      if (cap <= 0) break;
      const mv = Math.min(losses[t], cap);
      losses[t] -= mv; losses.shield += mv; cap -= mv;
    }
  }
  if (shieldWall(units))
    losses.shield = Math.min(units.shield, Math.round(losses.shield * (1 + CONFIG.SHIELD_EXTRA_LOSS)));
  let lost = 0;
  for (const t of UNIT_TYPES) {
    const before = after[t], removed = Math.min(before, losses[t]);
    const eliteBefore = after.elite[t] || 0;
    const eliteLost = eliteLoss(before, eliteBefore, removed);
    after[t] = before - removed;
    after.elite[t] = eliteBefore - eliteLost;
    lost += removed;
  }
  return { after, losses, lost };
}

function loseFraction(frac) {
  const plan = combatLossPlan(S.player, frac);
  let lost = 0;
  for (const t of UNIT_TYPES) lost += removePlayerUnits(t, plan.losses[t]).count;
  S.deadTotal += lost;
  return lost;
}

/* 无副作用的单场评估。战力是当前情境下的有效值；afterHeadcount 是逐兵种伤亡
 * 和战后即时补员全部结算后的实际人数，两者从不互相冒充。 */
function previewBattle(enemySize, enemyType, opts) {
  opts = opts || {};
  const units = cloneBattleUnits(opts.units || S.player);
  const layer = opts.layer || S.layer;
  const site = opts.room || (layer === 'mid' ? room(S.player.x, S.player.y) : null);
  const dominant = UNIT_TYPES.reduce((a, b) => (units[a] >= units[b] ? a : b));
  let cramped = false, cap = 0, pf = 1, ef = 1;
  if (layer === 'mid' && site) {
    cap = Math.max(1, roomCap(site));
    pf = Math.min(1, cap / Math.max(1, unitHeadcount(units)));
    ef = opts.fort ? 1 : Math.min(1, cap / Math.max(1, enemySize));
    cramped = pf < 0.999 || ef < 0.999;
  }
  const camp = !!(opts.ambush && units.xbow && layer === 'mid' && campInRange(opts.room || S.player, CONFIG.SENTRY_RANGE));
  let pp = unitPower(units, enemyType, cramped, !!opts.ambush, camp) * (opts.playerK || 1);
  const duelReady = isCmdr('yan') && S.skills.b >= 3 && !(opts.duelUsed === undefined ? S.duelUsed : opts.duelUsed);
  if (duelReady) pp *= 1.25;
  const royalReady = !!(S.story && S.story.flags && S.story.flags.royalFirstBattle) && !opts.royalUsed;
  if (royalReady) pp *= 1.15;
  const noArsenalCounter = layer === 'mid' && site && site.base && !S.arsenalActive;
  const enemyCounter = opts.ignoreCounter ? 1 : (noArsenalCounter ? 1 : enemyType ? counterMult(enemyType, dominant) : 1);
  let dominantCounter = enemyType ? counterMult(dominant, enemyType) : 1;
  if (dominantCounter === 1.5 && isCmdr('yan') && S.skills.b >= 2) dominantCounter = 1.75;
  let ep = enemySize * CONFIG.ENEMY_UNIT * enemyCounter * (opts.siegeK || 1);
  if (cramped && (enemyType === 'dragoon' || enemyType === 'bomber')) ep *= 0.5;
  if (cramped) { pp *= pf; ep *= ef; }
  const won = pp >= ep;
  let casualties = won ? combatLossPlan(units, ep / (pp + ep) * 0.9
    * (isCmdr('bai') && S.skills.b >= 1 && opts.ambush ? 0.75 : 1)) : null;
  const bloodGain = won ? bloodRecruits(enemySize, opts.ambush) : 0;
  if (bloodGain) casualties.after.sword += bloodGain;
  return {
    won, playerPower: Math.round(pp), enemyPower: Math.round(ep),
    beforeHeadcount: unitHeadcount(units), enemyHeadcount: enemySize,
    casualties: casualties ? casualties.lost : null,
    afterHeadcount: casualties ? unitHeadcount(casualties.after) : 0,
    unitsAfter: casualties ? casualties.after : units,
    bloodGain, duelUsed: !!(opts.duelUsed || duelReady), royalUsed: !!(opts.royalUsed || royalReady), cramped, cap,
    factors: {
      layer, enemyType, dominant,
      wall: shieldWall(units), camp,
      dominantCounter, enemyCounter, noArsenalCounter, ignoreCounter: !!opts.ignoreCounter,
      cramped, cap, playerCapacityK: pf, enemyCapacityK: ef,
      playerRangedCount: cramped ? (units.dragoon || 0) + (units.bomber || 0) : 0,
      enemyRangedLimited: cramped && (enemyType === 'dragoon' || enemyType === 'bomber'),
      ambush: !!opts.ambush, xbowCounterattack: !!opts.ambush && (units.xbow || 0) > 0,
      playerK: opts.playerK || 1, siegeK: opts.siegeK || 1, fort: !!opts.fort,
      duelReady, royalReady,
      casualtyK: isCmdr('bai') && S.skills.b >= 1 && !!opts.ambush ? 0.75 : 1,
    },
  };
}

function previewBattleSequence(enemies, opts) {
  opts = opts || {};
  let units = cloneBattleUnits(opts.units || S.player);
  let duelUsed = opts.duelUsed === undefined ? S.duelUsed : opts.duelUsed;
  let royalUsed = !!opts.royalUsed;
  const start = unitHeadcount(units), rounds = [];
  const sizes = enemies.map(e => Math.max(0, e.size || 0));
  const enemyHeadcount = sizes.reduce((sum, size) => sum + size, 0);
  let casualties = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (!sizes[i]) continue;
    const e = enemies[i];
    const round = previewBattle(sizes[i], e.type, { ...opts, units, duelUsed, royalUsed });
    rounds.push(round);
    if (!round.won) return { won: false, beforeHeadcount: start, afterHeadcount: 0,
      casualties: null, rounds, enemyHeadcount };
    casualties += round.casualties;
    units = round.unitsAfter;
    duelUsed = round.duelUsed;
    royalUsed = round.royalUsed;
    const splash = Math.floor(units.bomber * 0.5);
    if (splash > 0) for (let j = i + 1; j < sizes.length; j++)
      sizes[j] = Math.max(0, sizes[j] - splash);
  }
  const after = unitHeadcount(units);
  return { won: true, beforeHeadcount: start, afterHeadcount: after,
    casualties, rounds, enemyHeadcount };
}

function forecastMultiplier(n) {
  return Number(n).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

/* 预览只解释实际参与计算的修正。每次最多保留两项，避免地图悬停变成长规则面板。 */
function battleForecastFactors(round) {
  if (!round || !round.factors) return '';
  const f = round.factors, items = [];
  const add = (text, impact) => items.push({ text, impact });
  if (f.ignoreCounter) add('敌军对主力的克制已绕过', 0.5);
  else if (f.noArsenalCounter) add('军械库已毁：守军克制失效', 0.5);
  else if (f.dominantCounter !== 1 || f.enemyCounter !== 1) {
    add(`主力${UNIT_NAME[f.dominant]}：对${TYPE_CN[f.enemyType]}×${forecastMultiplier(f.dominantCounter)}；敌军对主力×${forecastMultiplier(f.enemyCounter)}`,
      Math.max(Math.abs(f.dominantCounter - 1), Math.abs(f.enemyCounter - 1)));
  }
  if (f.cramped) {
    let text = `容量${f.cap}：我军×${forecastMultiplier(f.playerCapacityK)}，敌军×${forecastMultiplier(f.enemyCapacityK)}`;
    if (f.fort) text += '；守军依城防不受限';
    if (f.playerRangedCount) text += `；我方龙骑/投弹${f.playerRangedCount}人再×0.5`;
    else if (f.enemyRangedLimited) text += `；敌${TYPE_CN[f.enemyType]}再×0.5`;
    add(text, Math.max(1 - f.playerCapacityK, 1 - f.enemyCapacityK, f.playerRangedCount || f.enemyRangedLimited ? 0.5 : 0));
  }
  if (f.layer === 'upper' && f.siegeK !== 1) add(`天空警戒：敌军×${forecastMultiplier(f.siegeK)}`, Math.abs(f.siegeK - 1));
  else if (f.siegeK !== 1) add(`守军战力×${forecastMultiplier(f.siegeK)}`, Math.abs(f.siegeK - 1));
  if (f.playerK !== 1) add(`突袭加成：我军×${forecastMultiplier(f.playerK)}`, Math.abs(f.playerK - 1));
  if (f.duelReady) add('破军·决战：我军×1.25', 0.25);
  if (f.royalReady) add('印玺号令：我军×1.15', 0.15);
  if (f.xbowCounterattack) add('遭遇战：弩手反击已计入', 0.12);
  if (f.casualtyK !== 1 && round.won) add(`金蝉：预计伤亡×${forecastMultiplier(f.casualtyK)}`, 1 - f.casualtyK);
  items.sort((a, b) => b.impact - a.impact);
  const notes = items.slice(0, 2).map(x => x.text);
  if (f.wall) notes.push('盾墙：远程战力+15%，盾损+10%');
  if (f.camp) notes.push('营防：弩手战力+15%');
  return notes.length ? `<br><i class="dim">因素：${notes.join('；')}</i>` : '';
}

function battleForecastHtml(preview, enemyName) {
  if (!preview || !preview.rounds || !preview.rounds.length) return '';
  const multi = preview.rounds.length > 1;
  const powers = preview.rounds.map(r => r.enemyPower).join('/');
  const playerPowers = preview.rounds.map(r => r.playerPower).join('/');
  const first = preview.rounds[0];
  const failedAt = preview.rounds.findIndex(r => !r.won);
  const focus = failedAt >= 0 ? preview.rounds[failedAt] : first;
  const bloodGain = preview.rounds.reduce((sum, round) => sum + (round.bloodGain || 0), 0);
  const enemyUnit = multi ? `${preview.rounds.length}支共${preview.enemyHeadcount}人` : `${preview.enemyHeadcount}人`;
  const result = preview.won
    ? `${multi ? `预计连胜${preview.rounds.length}战` : '预计胜利'}｜阵亡约${preview.casualties}人${bloodGain ? `｜血饷+${bloodGain}` : ''}｜战后约${preview.afterHeadcount}人`
    : multi ? `预计第${failedAt + 1}战战败` : '预计战败';
  const playerPowerText = multi ? `逐战战力${playerPowers}` : `战力${first.playerPower}`;
  const enemyPowerText = multi ? `逐战战力${powers}` : `战力${powers}`;
  const factorPrefix = multi ? `第${(failedAt >= 0 ? failedAt : 0) + 1}战：` : '';
  const factors = battleForecastFactors(focus);
  return `<div class="combat-forecast"><b>我方 ${preview.beforeHeadcount}人 · ${playerPowerText}</b>`
    + `｜${enemyName || '敌军'} ${enemyUnit} · ${enemyPowerText}<br><span>${result}</span>`
    + (factors ? factors.replace('因素：', `因素：${factorPrefix}`) : '') + '</div>';
}

function battle(enemySize, label, enemyType, ambush, siegeK, fort, playerK, ignoreCounter, upperGold) {
  const p = S.player;
  const dominant = UNIT_TYPES.reduce((a, b) => (p[a] >= p[b] ? a : b));
  // 仅用于表现：先留下战前兵种构成，战斗结算本身仍走原路径。
  const beforeUnits = cloneBattleUnits(S.player);
  const beforeTotal = unitHeadcount(beforeUnits);
  const clashSite = S.layer === 'mid' ? { wx: p.x + 0.5, wy: p.y + 0.5 }
    : (S.layer === 'upper' && S.upper ? { wx: S.upper.islands[S.upper.playerIsl].x,
      wy: S.upper.islands[S.upper.playerIsl].y } : null);
  // 战斗地形化：狭窄房间限制双方实际参战的兵力比例，且远程兵种施展不开（×0.5）
  // 要塞战（fort）：守军依托城防全力应战不吃拥挤；攻城方挤在缺口里照常受限
  let cramped = false, cap = 0, pf = 1, ef = 1;
  if (S.layer === 'mid') {
    cap = Math.max(1, roomCap(room(S.player.x, S.player.y)));
    pf = Math.min(1, cap / Math.max(1, armyTotal()));
    ef = fort ? 1 : Math.min(1, cap / Math.max(1, enemySize));
    cramped = pf < 0.999 || ef < 0.999;
  }
  let pp = playerPower(enemyType, cramped, ambush) * (playerK || 1);
  // 弩手·据守反击：被接战时先手放箭（视觉先至，数值已计入 ×1.3）
  if (ambush && p.xbow > 0 && S.layer === 'mid') {
    pushAnim({ kind: 'volley-out', wx: p.x + 0.5, wy: p.y + 0.5, n: Math.min(8, p.xbow), dur: 600 });
    if (typeof sfx === 'function') { sfx('arrow-volley', 0, 0.46); sfx('arrow-hit', 320, 0.34); }
    startAnims();
  }
  // 破军 Lv3：每日首战，战力 +25%
  if (isCmdr('yan') && S.skills.b >= 3 && !S.duelUsed) {
    pp *= 1.25; S.duelUsed = true;
    log('【破军·决战】全军奋勇，本战战力 +25%！', 'good');
  }
  if (S.story && S.story.flags && S.story.flags.royalFirstBattle) {
    pp *= 1.15;
    S.story.flags.royalFirstBattle = false;
    log('【印玺号令】本战战力 +15%。', 'good');
  }
  const enemyCounter = ignoreCounter ? 1 : ((S.layer === 'mid' && room(S.player.x, S.player.y).base && !S.arsenalActive)
    ? 1 : (enemyType ? counterMult(enemyType, dominant) : 1));
  let ep = enemySize * CONFIG.ENEMY_UNIT * enemyCounter * (siegeK || 1);
  if (cramped && (enemyType === 'dragoon' || enemyType === 'bomber')) ep *= 0.5;
  let crampMsg = '';
  if (cramped) {
    pp *= pf; ep *= ef;
    crampMsg = fort ? '｜攻城缺口限制我军发挥' : `｜狭窄战场（容量${cap}）`;
  }
  log(`遭遇战｜我方 ${armyTotal()}人 · 战力${Math.round(pp)}｜${label} ${enemySize}人 · 战力${Math.round(ep)}${crampMsg}`);
  if (pp >= ep) {
    recordRunStat('battles', 'win');
    const ratio = ep / (pp + ep);
    // 金蝉 Lv1：被接战（敌军追上）时伤亡 -25%
    const casK = (isCmdr('bai') && S.skills.b >= 1 && ambush) ? 0.75 : 1;
    const lost = loseFraction(ratio * 0.9 * casK);
    if (typeof tutorialEvent === 'function') tutorialEvent('battle-win');
    const bloodGain = bloodRecruits(enemySize, ambush);
    if (bloodGain) {
      p.sword += bloodGain;
      if (S.layer === 'lower' && S.lower) S.lower.rage = Math.min(100, (S.lower.rage || 0) + 1);
    }
    log(`胜利｜歼灭 ${label}｜阵亡 ${lost}人${bloodGain ? `｜血饷收编 ${bloodGain}人` : ''}｜现有 ${armyTotal()}人。`, 'good');
    if (S.layer === 'upper' && upperGold > 0) {
      const g = resBonus(upperGold); S.gold += g;
      log(`缴获军资：失落币 +${g}（现 ${S.gold}）。`, 'good');
    }
    // 战斗演出：两军接战 → 碰撞与尘土 → 战果与伤亡数字。结算此时已完成。
    pushCombatClash({
      ...(clashSite || {}), layer: S.layer, el: enemySize, pl: lost, won: true,
      enemyType: enemyType || 'sword', types: battleDisplayTypes(beforeUnits),
      ambush: !!ambush, camp: !!(ambush && p.xbow),
    });
    return true;
  }
  recordRunStat('battles', 'loss');
  // 金蝉 Lv3：战败不再全歼——保留 20% 兵力撤入相邻房间
  if (isCmdr('bai') && S.skills.b >= 3) {
    const opts = [];
    for (const [, [dx, dy]] of Object.entries(DIRS)) {
      const nx = p.x + dx, ny = p.y + dy;
      if (S.layer === 'mid' && inMap(nx, ny) && !room(nx, ny).collapsed
        && edgeOpen(p.x, p.y, nx, ny)) opts.push([nx, ny]);
    }
    if (opts.length) {
      for (const t of UNIT_TYPES) keepPlayerUnits(t, Math.ceil(p[t] * 0.2));
      const afterTotal = armyTotal();
      const [nx, ny] = opts[Math.floor(gameRandom() * opts.length)];
      if (S.layer === 'mid') { p.x = nx; p.y = ny; S.selected = room(nx, ny); }
      log(`【金蝉·脱困】残部突围！保留 20% 兵力撤至 (${nx},${ny})。`, 'day');
      pushCombatClash({
        ...(S.layer === 'mid' ? { wx: nx + 0.5, wy: ny + 0.5 } : (clashSite || {})),
        layer: S.layer, el: 0, pl: Math.max(0, beforeTotal - afterTotal), won: false, escaped: true,
        enemyType: enemyType || 'sword', types: battleDisplayTypes(beforeUnits), ambush: !!ambush,
      });
      return false;
    }
  }
  pushCombatClash({
    ...(clashSite || {}), layer: S.layer, el: 0, pl: 0, won: false,
    enemyType: enemyType || 'sword', types: battleDisplayTypes(beforeUnits), ambush: !!ambush,
  });
  killArmy();
  defeat('天道难违', `你的军队被 ${label} 全歼，突围失败。`);
  return false;
}

function baseAdjacentToPlayer() {
  const p = S.player;
  return Math.abs(p.x - S.basePos.x) + Math.abs(p.y - S.basePos.y) === 1
    && edgeOpen(p.x, p.y, S.basePos.x, S.basePos.y);
}
/* 劝降只扩展免费组内站位；普通攻城仍要求军团实际站在破口旁。 */
function baseDiplomacyAccess() {
  return !!terminalPositionPath('siege-surrender');
}
function terminalPositionPath(act) {
  if (S.over || S.layer !== 'mid') return null;
  if (act === 'retreat') {
    if (!S.retreat || S.day < CONFIG.RETREAT_DAY) return null;
    return playerRoomPath(c => !!gateAt(c));
  }
  return playerRoomPath(c => !c.base
    && Math.abs(c.x - S.basePos.x) + Math.abs(c.y - S.basePos.y) === 1);
}
function surrenderReady() {
  return S.garrison > 0 && S.garrison <= surrenderGarrisonLimit()
    && (S.supplyDenied || 0) >= CONFIG.SURRENDER_SUPPLY_NEED && (S.supplyHeavyDenied || 0) >= 1
    && isSupplyStarving() && (S.supplyStarveNights || 0) >= CONFIG.SURRENDER_BLOCKADE_NIGHTS;
}
function positionForTerminal(act) {
  const path = terminalPositionPath(act);
  if (!path) return false;
  const target = path[path.length - 1];
  if (path.length === 1 && midCombatantsAt(target).length) { resolveRoomBattles(); return false; }
  if (path.length > 1 && !moveWithinPlayerRoom(path)) return false;
  return !S.over && S.layer === 'mid' && S.player.x === target.x && S.player.y === target.y;
}
function baseSiegeAccess() {
  const adjacent = Math.abs(S.player.x - S.basePos.x) + Math.abs(S.player.y - S.basePos.y) === 1;
  return adjacent && baseAdjacentToPlayer();
}

function atSideGate() {
  if (!S.siegeSideGate) return false;
  const adjacent = Math.abs(S.player.x - S.basePos.x) + Math.abs(S.player.y - S.basePos.y) === 1;
  const current = adjacent ? edgeKey(S.player.x, S.player.y, S.basePos.x, S.basePos.y) : S.siegeEntryGate;
  return current === S.siegeSideGate.key;
}

function siegeGuardSize(kind) {
  if (kind === 'arrow')
    return Math.max(CONFIG.ARROW_GUARD_MIN, Math.min(CONFIG.ARROW_GUARD_MAX, Math.ceil(S.garrison * CONFIG.ARROW_GUARD_RATIO)));
  return Math.max(10, Math.min(30, Math.ceil(S.garrison * CONFIG.ARSENAL_GUARD_RATIO)));
}

/* 局部攻城没有每日首战、血饷或金蝉减伤；直接复用此计划结算，不能套用普通 battle。 */
function previewSiegeSkirmish(size, opts) {
  opts = opts || {};
  const dominant = UNIT_TYPES.reduce((a, b) => (S.player[a] >= S.player[b] ? a : b));
  const pp = unitPower(S.player, 'shield', false, false, false, true) * (opts.playerK || 1);
  const ep = size * CONFIG.ENEMY_UNIT * (opts.ignoreCounter ? 1 : (S.arsenalActive ? counterMult('shield', dominant) : 1))
    * siegeDefenseK();
  const ratio = ep / Math.max(1, pp + ep), won = pp >= ep;
  const lossFraction = won ? ratio * 0.9 : Math.min(0.65, CONFIG.SIEGE_SKIRMISH_LOSS + ratio * 0.2);
  const plan = combatLossPlan(S.player, lossFraction);
  return { won, playerPower: Math.round(pp), enemyPower: Math.round(ep), lossFraction, raid: true,
    beforeHeadcount: armyTotal(), afterHeadcount: unitHeadcount(plan.after), casualties: plan.lost };
}

function terminalFailureText(layer) {
  if ((layer === 'mid' || layer === 'upper') && typeof genLower === 'function'
    && S.treasures.some(t => t.key === 'backtrack'))
    return '消耗回溯，重整残军并坠入深渊';
  return '全军覆没、本局结束';
}

function battleFailureText(layer) {
  layer = layer || S.layer;
  if (layer === 'mid' && isCmdr('bai') && S.skills.b >= 3) {
    const p = S.player;
    if (Object.values(DIRS).some(([dx, dy]) => inMap(p.x + dx, p.y + dy)
      && !room(p.x + dx, p.y + dy).collapsed && edgeOpen(p.x, p.y, p.x + dx, p.y + dy)))
      return '战败：金蝉保留各兵种20%（向上取整），撤入相邻房';
  }
  if (layer === 'lower') return '战败：正规军全歼、本局结束；下层宝藏护命、金蝉与回溯不保此战';
  return `战败：${terminalFailureText(layer)}${layer === 'upper' && isCmdr('bai') && S.skills.b >= 3 ? '；云上无相邻房，金蝉不能脱困' : ''}`;
}

function regularActionForecast(preview, label, failure) {
  const netLoss = preview.beforeHeadcount - preview.afterHeadcount;
  const result = preview.won
    ? `预计胜利 · ${netLoss < 0 ? `净增${-netLoss}` : `净损${netLoss}`}人 · 战后${preview.afterHeadcount}人`
    : '预计战败';
  return `<div class="action-forecast"><b>${label}</b> · 正规军${preview.beforeHeadcount}人`
    + ` · 战力${preview.playerPower} / 敌${preview.enemyPower}<br>${result}${S.layer === 'upper' ? '' : siegeNotes(preview.raid)}<br>${failure}</div>`;
}

function siegeDefenseK(vein = false) {
  return (S.arsenalActive ? (S.fort === 'forge' ? 1.10 : 1) : 1 - arsenalLoss())
    * (S.upper?.reconReady ? 1 - CONFIG.RECON_REDUCTION : 1)
    * (vein ? rebelSiegeK() : 1);
}
function siegeNotes(raid) {
  return (shieldWall(S.player) ? ' · 盾墙：远程+15%，盾损+10%' : '')
    + (raid && S.player.bomber ? ' · 投弹破城+50%' : '')
    + (S.upper?.reconReady ? ' · 侦察：敌军−10%' : '')
    + (!raid && S.layer === 'lower' && rebelSiegeK() > 1 ? ' · 地脉被夺：敌军+15%' : '');
}
function consumeRecon() {
  if (!S.upper?.reconReady) return;
  S.upper.reconReady = false;
  log('巡天台军图生效，本战守军战力降低 10%。', 'good');
}

function earthSiegeForecast(kind) {
  if (kind === 'assault') return previewBattle(S.garrison, S.garrisonType || 'shield', {
    layer: 'lower', playerK: 1 + CONFIG.EARTH_ASSAULT_BONUS, ignoreCounter: true,
    siegeK: siegeDefenseK(true),
  });
  return previewSiegeSkirmish(siegeGuardSize(kind), { playerK: 1.25, ignoreCounter: true });
}

/* 局部攻城：失败时撤回而非立即团灭；只有「总攻」仍使用 battle() 的终局规则。 */
function siegeSkirmish(size, label, opts) {
  opts = opts || {};
  const preview = previewSiegeSkirmish(size, opts);
  consumeRecon();
  if (preview.won) {
    const lost = loseFraction(preview.lossFraction);
    log(`局部攻城成功：${label}被夺下，阵亡 ${lost} 人。`, 'good');
    pushSiegeSkirmishCue(opts.kind || 'arrow', true, size, lost);
    return true;
  }
  const lost = loseFraction(preview.lossFraction);
  log(`局部攻城受挫：${label}守住阵地，你带着残部撤回，阵亡 ${lost} 人。`, 'bad');
  pushSiegeSkirmishCue(opts.kind || 'arrow', false, size, lost);
  return false;
}

function siegeOperation(kind) {
  if (S.over || S.layer !== 'mid') return;
  if (!baseSiegeAccess()) { log('必须站在大本营相邻房间，才能发动局部攻城。', 'bad'); return; }
  if (S.siegeLastActionDay === S.day) { log('今天已经进行过一次攻城行动，明日才能继续。', 'bad'); return; }
  const used = S.siegeFacilityUsed || (S.siegeFacilityUsed = { arrow: false, arsenal: false });
  if (kind === 'arrow' && (used.arrow || S.siegeArrowDisabled)) { log('箭楼已经失去作用。', 'bad'); return; }
  if (kind === 'arsenal' && (!S.arsenalActive || used.arsenal)) { log('军械库已经被摧毁。', 'bad'); return; }
  if (!spend(1)) return;
  const size = siegeGuardSize(kind);
  const label = kind === 'arrow' ? `箭楼外哨（${size} 人）` : '军械库守军';
  const won = siegeSkirmish(size, label, { kind });
  S.siegeLastActionDay = S.day;
  if (won) {
    if (kind === 'arrow') {
      used.arrow = true; S.siegeArrowDisabled = true;
      log('箭楼被夺：后续进入大营不再承受城头箭雨。', 'good');
    } else {
      used.arsenal = true; S.arsenalActive = false;
      log(`军械库被焚：守军战力降至基础值的${100-arsenalLoss()*100}%，不再获得阵型克制加成。`, 'good');
    }
  }
  render();
}

function surrenderGarrisonLimit() {
  return S.story?.flags?.amnesty ? 100 : 90 + 2 * popularSupport();
}

/* 围城线的终局：累计封锁、当前断粮与驻军达标即可；墙和设施不阻止城外劝降。 */
function siegeSurrender() {
  if (S.over || S.layer !== 'mid' || !baseDiplomacyAccess()) { log('必须抵达大本营城墙外，才能劝降。', 'bad'); return; }
  const missing = [];
  if ((S.supplyDenied || 0) < CONFIG.SURRENDER_SUPPLY_NEED) missing.push(`截断${CONFIG.SURRENDER_SUPPLY_NEED}支车队`);
  if ((S.supplyHeavyDenied || 0) < 1) missing.push('其中包含1支重载车队');
  if (!isSupplyStarving()) missing.push('恢复断粮');
  if ((S.supplyStarveNights || 0) < CONFIG.SURRENDER_BLOCKADE_NIGHTS)
    missing.push(`封锁累计${CONFIG.SURRENDER_BLOCKADE_NIGHTS}夜（现${S.supplyStarveNights || 0}夜）`);
  const garrisonLimit = surrenderGarrisonLimit();
  if (S.garrison <= 0 || S.garrison > garrisonLimit) missing.push(`驻军为1至${garrisonLimit}`);
  if (missing.length) { log(`劝降条件未齐：${missing.join(' / ')}。`, 'bad'); return; }
  if (S.ap < 1) { log('行动点不足。', 'bad'); noApFx(); return; }
  if (!positionForTerminal('siege-surrender') || !surrenderReady() || !spend(1)) return;
  if (typeof sfx === 'function') sfx('boon');
  victory('孤城请降', '补给断绝，孤城再无久守之力。守军封存军械、放下武器，城门从内开启。');
}

function earthSiegeCost(kind) {
  return kind === 'assault' ? CONFIG.EARTH_ASSAULT_COST : CONFIG.EARTH_FACILITY_COST;
}

function earthSiegeMinimumCost() {
  const used = S.siegeFacilityUsed || {};
  const facilityAvailable = (!S.siegeArrowDisabled && !used.arrow) || (S.arsenalActive && !used.arsenal);
  return facilityAvailable ? CONFIG.EARTH_FACILITY_COST : CONFIG.EARTH_ASSAULT_COST;
}

/* 地脉攻击从下层地脉平台直接结算：不需破金墙、不吃箭雨/兵种克制。 */
function earthSiegeFromAbyss(kind) {
  if (!['assault', 'arrow', 'arsenal'].includes(kind)) { log('未知的地脉突袭目标。', 'bad'); return; }
  const L = S.lower, cost = earthSiegeCost(kind);
  if (S.over || S.layer !== 'lower' || !L || L.underpassUsed || !L.veinLinked || L.veinNode !== L.plat
    || L.rage < 70 || L.conquered < cost) {
    log(`必须站在已接通的王城地脉平台，并满足高怨气与${cost}名部落兵条件。`, 'bad');
    return;
  }
  const used = S.siegeFacilityUsed || (S.siegeFacilityUsed = { arrow: false, arsenal: false });
  if (kind === 'arrow' && (used.arrow || S.siegeArrowDisabled)) { log('箭楼已经失去作用。', 'bad'); return; }
  if (kind === 'arsenal' && (used.arsenal || !S.arsenalActive)) { log('军械库已经被摧毁。', 'bad'); return; }
  L.conquered -= cost;
  L.rage = Math.min(100, L.rage + 5);
  L.underpassUsed = true;
  if (typeof sfx === 'function') sfx('soul');
  log('地脉锚定完成：王城投影正在展开……', 'good');
  showSiegeVision(kind === 'assault' ? 'earth-assault' : `earth-${kind}`, () => {
    if (kind === 'assault') {
      log(`地脉在王城腹地炸裂：绕过金墙，箭雨与军械克制均来不及生效${CONFIG.EARTH_ASSAULT_BONUS > 0 ? `；我军突袭战力 +${Math.round(CONFIG.EARTH_ASSAULT_BONUS * 100)}%` : ''}。`, 'good');
      const defense = siegeDefenseK(true);
      consumeRecon();
      if (battle(S.garrison, '地脉突袭·大本营驻军', S.garrisonType || 'shield', false,
        defense, false, 1 + CONFIG.EARTH_ASSAULT_BONUS, true)) {
        S.garrison = 0;
        victory('黄泉夺门', '你在地脉裂口中直取王庭，金墙与箭楼都未能阻住怨魂洪流。');
      }
    } else {
      const size = siegeGuardSize(kind);
      const label = kind === 'arrow' ? '地脉突袭·箭楼守军' : '地脉突袭·军械库守军';
      if (siegeSkirmish(size, label, { playerK: 1.25, ignoreCounter: true, kind })) {
        if (kind === 'arrow') { used.arrow = true; S.siegeArrowDisabled = true; log('地脉突袭得手：箭楼永久哑火。', 'good'); }
        else { used.arsenal = true; S.arsenalActive = false; log(`地脉突袭得手：军械库被焚，守军战力 -${arsenalLoss()*100}%。`, 'good'); }
      }
    }
    render();
  });
}

function enemiesAt(x, y) { return S.enemies.filter(e => e.x === x && e.y === y); }

function isSupplyStarving() { return S.supplyStarveActive === true; }

function hasRemainingSupply() {
  return S.supplyNextWave < CONFIG.SUPPLY_DAYS.length || S.enemies.some(e => e.role === 'supply');
}

function supplyStarvationText() {
  const progress = `封锁${Math.min(S.supplyStarveNights || 0, CONFIG.SURRENDER_BLOCKADE_NIGHTS)}/${CONFIG.SURRENDER_BLOCKADE_NIGHTS}夜`;
  if (isSupplyStarving()) return `${progress}（断粮中）`;
  if (!hasRemainingSupply()) return `${progress}（补给已结束，请改走攻城或撤离）`;
  if ((S.supplyDenied || 0) >= CONFIG.SURRENDER_SUPPLY_NEED && (S.supplyHeavyDenied || 0) >= 1)
    return `${progress}（暂停，已累计保留；再截一支恢复）`;
  return `${progress}（先截满 ${CONFIG.SURRENDER_SUPPLY_NEED} 支，含 1 支重载）`;
}

// 新车队使用真实波次；旧档只认同一次生成时的精确相邻编号，不按计划日期推测。
function sameSupplyWave(heavy, ordinary) {
  if (heavy.waveId !== undefined || ordinary.waveId !== undefined)
    return Number.isInteger(heavy.waveId) && heavy.waveId >= 0 && heavy.waveId === ordinary.waveId;
  return Number.isSafeInteger(heavy.id) && Number.isSafeInteger(ordinary.id)
    && ordinary.id >= 60 && (ordinary.id - 50) % 10 === 0 && heavy.id === ordinary.id + 1;
}

function registerSupplyDenial(e) {
  if (!e || e.role !== 'supply' || e.supplyDenialRegistered) return;
  e.supplyDenialRegistered = true;
  if (e.heavy) {
    let delayed = false;
    for (const other of S.enemies) {
      if (other.role !== 'supply' || other.heavy || other.size <= 0 || other.supplyResolved
        || other.heavyDelayUsed || (other.heavyDelay || 0) > 0 || !other.muster
        || (other.x === other.muster.x && other.y === other.muster.y)
        || !sameSupplyWave(e, other)) continue;
      other.heavyDelay = 1;
      other.heavyDelayUsed = true;
      delayed = true;
    }
    if (delayed) log('重载车队被截：同波仍在途中普通车队将在下一次地面行军时停顿一夜，护卫与增援不受损。', 'good');
  }
  S.supplyDenied = (S.supplyDenied || 0) + 1;
  if (e && e.heavy) S.supplyHeavyDenied = (S.supplyHeavyDenied || 0) + 1;
  if (!isSupplyStarving() && S.supplyDenied >= CONFIG.SURRENDER_SUPPLY_NEED
    && S.supplyHeavyDenied >= 1) {
    S.supplyStarveActive = true;
    log(`王城断粮：${supplyStarvationText()}；补给实际抵达前，每夜累计封锁，驻军最多逃散 ${hungerLoss()} 人、最低 ${CONFIG.STARVE_FLOOR} 人。`, 'good');
  }
}

/* 补给车队被歼灭时统一结算缴获物资（玩家、哨营、投弹溅射均可触发）。 */
function rewardSupplyIntercept(e, source) {
  if (e?.royal && !e.looted) {
    e.looted = true;
    if (addSiegeRam()) log('缴获禁卫军的完整攻城槌。', 'good');
    else { S.wood += 8; log('攻城槌已满，拆解禁卫军械获得 8 木。', 'good'); }
    return;
  }
  if (!e || e.role !== 'supply' || e.supplyResolved || e.supplyDenialRegistered) return;
  if (typeof sfx === 'function') sfx('supply');
  e.supplyResolved = true;
  registerSupplyDenial(e);
  S.wood += CONFIG.SUPPLY_WOOD;
  const bombTxt = gameRandom() < CONFIG.SUPPLY_BOMB_CHANCE ? (S.bombs++, '，还缴获一枚炸弹') : '';
  const ramTxt = gameRandom() < CONFIG.SUPPLY_RAM_CHANCE && addSiegeRam() ? '，还缴获一具完整攻城槌' : '';
  log(`${source || '缴获补给车队'}：木材 +${CONFIG.SUPPLY_WOOD}${bombTxt}${ramTxt}，${e.cargo} 人增援取消（已截 ${S.supplyDenied} 支）。`, 'good');
  if (typeof storyNotify === 'function') storyNotify('supply-intercept');
  if (typeof tutorialEvent === 'function') tutorialEvent('supply-raid');
}

/* 辎道关口不是让玩家替补给队枚举所有绕路：每波固定由最强重载车队公开一个
 * 可破坏的转运关口。优先至少离玩家三步、离边境两步；若特殊墙型导致来不及，
 * 重载车队会延长边境整备，保证机会可兑现但仍要求玩家投入赶路。 */
function supplyRouteCells(from, muster) {
  let d = bfsDistEnemy(muster.x, muster.y);
  let loose = false;
  // 普通门墙暂时封死时，车队工兵本来就会施工开路；关口规划因此改用忽略木墙的
  // 后备路线，避免最强车队因随机墙型失去整套工程选项。
  if (!Number.isFinite(d[idx(from.x, from.y)])) {
    loose = true;
    d = new Array(CONFIG.W * CONFIG.H).fill(Infinity);
    d[idx(muster.x, muster.y)] = 0;
    const q = [[muster.x, muster.y]];
    while (q.length) {
      const [cx, cy] = q.shift();
      for (const [, [dx, dy]] of Object.entries(DIRS)) {
        const nx = cx + dx, ny = cy + dy;
        if (!inMap(nx, ny) || room(nx, ny).collapsed || d[idx(nx, ny)] !== Infinity) continue;
        d[idx(nx, ny)] = d[idx(cx, cy)] + 1; q.push([nx, ny]);
      }
    }
  }
  if (!Number.isFinite(d[idx(from.x, from.y)])) return [];
  const out = [{ x: from.x, y: from.y }];
  let x = from.x, y = from.y, guard = CONFIG.W * CONFIG.H;
  while ((x !== muster.x || y !== muster.y) && guard-- > 0) {
    const here = d[idx(x, y)];
    let next = null;
    for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
      const nx = x + dx, ny = y + dy;
      if (!inMap(nx, ny) || room(nx, ny).collapsed || (!loose && !room(x, y).edges[dir])) continue;
      if (d[idx(nx, ny)] < here && (!next || d[idx(nx, ny)] < d[idx(next.x, next.y)])) next = { x: nx, y: ny };
    }
    if (!next) return [];
    out.push(next); x = next.x; y = next.y;
  }
  return out;
}
function chooseSupplyGate(from, muster, graceDays = 0) {
  const route = supplyRouteCells(from, muster);
  if (route.length < 3) return null;
  const playerD = bfsDist(S.player.x, S.player.y);
  const candidates = route.map((cell, routeStep) => {
    const pd = playerD[idx(cell.x, cell.y)];
    const cartDays = Math.ceil(routeStep / CONFIG.SUPPLY_STEPS);
    const playerDays = Number.isFinite(pd) ? Math.ceil(pd / CONFIG.AP_PER_DAY) : Infinity;
    return { cell, routeStep, pd, cartDays, playerDays };
  }).filter(x => x.routeStep >= 1 && x.routeStep <= route.length - 2 && Number.isFinite(x.pd));
  if (!candidates.length) return null;
  const ideal = candidates.filter(x => x.routeStep >= CONFIG.SUPPLY_GATE_MIN_ROUTE_STEPS
    && x.routeStep <= route.length - 3 && x.pd >= CONFIG.SUPPLY_GATE_MIN_PLAYER_DIST
    && x.playerDays <= x.cartDays + graceDays);
  // 极短/特殊拓扑下不取消整套机制：改由重载车队多整备几夜，确保关口真实可达。
  // 仍优先至少三步外、且选最远的一处，玩家必须投入赶路而不是出生点顺手按掉。
  const eligible = ideal.length ? ideal : candidates.filter(x => x.pd >= CONFIG.SUPPLY_GATE_MIN_PLAYER_DIST);
  const pool = eligible.length ? eligible : candidates;
  // 同时满足时选“最远但赶得上”的一处，保留一段真正的抢路成本。
  pool.sort((a, b) => b.pd - a.pd || b.routeStep - a.routeStep);
  const pick = pool[0];
  return { x: pick.cell.x, y: pick.cell.y, routeStep: pick.routeStep,
    toMuster: route.length - 1 - pick.routeStep,
    loadingDays: Math.max(graceDays, pick.playerDays - pick.cartDays) };
}
function chooseSupplyGateFallback(from, muster) {
  const playerD = bfsDist(S.player.x, S.player.y);
  const candidates = S.rooms.filter(r => !r.collapsed && !r.base
    && Number.isFinite(playerD[idx(r.x, r.y)]) && playerD[idx(r.x, r.y)] >= CONFIG.SUPPLY_GATE_MIN_PLAYER_DIST);
  if (!candidates.length) return null;
  // 后备站优先远离玩家，但避开王城本身；车队进入王城两步内即视为越过转运窗口。
  candidates.sort((a, b) => playerD[idx(b.x, b.y)] - playerD[idx(a.x, a.y)]
    || Math.abs(b.x - muster.x) + Math.abs(b.y - muster.y)
      - (Math.abs(a.x - muster.x) + Math.abs(a.y - muster.y)));
  const pick = candidates[0];
  const pd = playerD[idx(pick.x, pick.y)];
  const cartDist = Math.abs(from.x - muster.x) + Math.abs(from.y - muster.y);
  const cartDays = Math.ceil(Math.max(0, cartDist - 2) / CONFIG.SUPPLY_STEPS);
  return { x: pick.x, y: pick.y, routeStep: 1, toMuster: 2, fallback: true,
    loadingDays: Math.max(1, Math.ceil(pd / CONFIG.AP_PER_DAY) - cartDays) };
}
function supplyGateOpen(e) {
  if (!e || e.role !== 'supply' || !e.gate || e.size <= 0 || e.supplyResolved || e.supplyDenialRegistered) return false;
  const d = bfsDistEnemy(e.muster.x, e.muster.y);
  const current = d[idx(e.x, e.y)];
  // 车队已经越过关口就不再能从后方截断；遇到普通封门停滞时仍可赶去关口处理。
  return !Number.isFinite(current) || current >= (e.gate.toMuster || 0);
}
function supplyGateAt(x, y) {
  return S.enemies.find(e => e.role === 'supply' && e.gate && e.gate.x === x && e.gate.y === y
    && supplyGateOpen(e)) || null;
}
function supplyGateHere() {
  const group = playerGroup();
  return S.enemies.find(e => e.role === 'supply' && e.gate && supplyGateOpen(e)
    && group.some(c => c.x === e.gate.x && c.y === e.gate.y)) || null;
}
function blockadeSupplyGate() {
  const e = supplyGateHere();
  if (!e) { log('必须亲自赶到仍未被车队越过的辎道关口。', 'bad'); return false; }
  if (!spendBuild(1)) return false;
  if (typeof sfx === 'function') sfx('supply');
  registerSupplyDenial(e);
  e.supplyResolved = true;
  S.wood += CONFIG.SUPPLY_GATE_WOOD;
  S.enemies = S.enemies.filter(x => x !== e);
  S.enemies.push({ id: 7100 + S.day * 10 + e.id, x: e.x, y: e.y, size: e.size, base: e.size,
                   guard: false, type: e.type, role: 'escort' });
  pushFx(e.gate.x + 0.5, e.gate.y + 0.5, 'boom', '断供', 700);
  log(`你截断了辎道关口 (${e.gate.x},${e.gate.y})：${e.cargo} 人增援失去转运，木材 +${CONFIG.SUPPLY_GATE_WOOD}；护卫弃下辎重改为追兵（无军需；已截 ${S.supplyDenied} 支）。`, 'good');
  if (typeof storyNotify === 'function') storyNotify('supply-intercept');
  if (typeof tutorialEvent === 'function') tutorialEvent('supply-blockade');
  return true;
}

/* 投弹手·范围轰炸（真实机制）：战斗结束后对同处其余敌军溅射，每投弹手 0.5 伤害 */
function bomberSplash(list) {
  const p = S.player;
  const splash = Math.floor(p.bomber * 0.5);
  if (p.bomber <= 0 || splash <= 0) return;
  let hurt = 0, killed = 0;
  for (const e of list) {
    if (e.size <= 0) continue;
    const d = Math.min(e.size, splash);
    e.size -= d; S.deadTotal += d; hurt += d;
    if (e.size <= 0) killed++;
  }
  if (hurt) log(`投弹手范围轰炸：溅射波及 ${hurt} 人${killed ? `，全灭 ${killed} 支` : ''}。`, 'good');
}

function resolveRoomBattles() {
  const p = S.player;
  const r = room(p.x, p.y);
  if (r.base && S.garrison > 0) {
    // 城头箭雨：冲缺口时先挨一轮守城弩手齐射；你的远程兵（龙骑/投弹）1:1 压制弩手，弩手 2:1 对射
    const { xb, supp, volley } = baseWallStat();
    const sideGate = atSideGate();
    if (S.upper?.coverVolley && !S.siegeArrowDisabled && xb > supp) S.upper.coverVolley = false;
    if (volley > 0) {
      let n = volley;
      while (n-- > 0 && armyTotal() > 0) {   // 盾兵举盾扛箭（承伤优先），盾尽则大部队中弹
        const t = S.player.shield > 0 ? 'shield' : UNIT_TYPES.reduce((a, b) => (S.player[a] >= S.player[b] ? a : b));
        S.deadTotal += removePlayerUnits(t, 1).count;
      }
      log(`城头箭雨！守城弩手 ${xb} 人齐射（你的远程压制了 ${supp} 人${S.player.xbow >= 2 ? '，弩手对射有功' : ''}）——冲锋路上倒下 ${volley} 人。`, 'bad');
      pushAnim({ kind: 'volley', wx: p.x + 0.5, wy: p.y + 0.5, n: Math.min(12, Math.max(5, volley + 2)), dur: 850 });
      if (typeof sfx === 'function') { sfx('arrow-in', 0, 0.62); sfx('arrow-hit', 430, 0.38); }
      startAnims();
    } else if (xb > 0) {
      log(S.siegeArrowDisabled ? '箭楼已被夺取：城头没有箭雨落下。' : `你的远程火力完全压制了城头弩手（${supp}/${xb}）——无人敢探出城垛！`, 'good');
    }
    const siegeK = siegeDefenseK();
    consumeRecon();
    if (battle(S.garrison, `大本营驻军（长枪+弩手${S.arsenalActive ? '' : '·军械库已毁'}）`, S.garrisonType || 'shield', false, siegeK, true, 1)) {
      S.garrison = 0;
      victory(sideGate ? '云门复国' : '王国之子', sideGate
        ? '云上内应打开侧门并扰乱部分驻军；你绕过金墙，最终仍由正面交战夺下王庭。'
        : '你攻破了敌方大本营，夺回印玺，旧部纷纷来投——王国属于你的血脉！');
      return;
    }
    return;
  }
  // 大房间是一个整体：敌军进入组内任何一格即接战
  const grp = playerGroup();
  const engaged = S.enemies.filter(e => grp.some(c => c.x === e.x && c.y === e.y));
  for (const e of engaged) {
    if (S.over) return;
    if (e.size <= 0 || !S.enemies.includes(e)) continue;
    const label = e.role === 'supply' ? `补给队护卫（${TYPE_CN[e.type]}）`
      : e.guard ? `守卫（${TYPE_CN[e.type]}）` : `追兵 #${e.id}（${TYPE_CN[e.type]}）`;
    if (battle(e.size, label, e.type)) {
      S.enemies = S.enemies.filter(x => x !== e);
      if (e.royal) rewardSupplyIntercept(e);
      if (e.role === 'supply') {   // 劫粮：缴获物资，押运的援军永久取消
        rewardSupplyIntercept(e, '缴获补给车队');
        pushFx(p.x + 0.5, p.y + 0.5, 'coin', `+${CONFIG.SUPPLY_WOOD}木`);
      }
      bomberSplash(engaged.filter(other => other !== e && S.enemies.includes(other)));
      for (const other of engaged) if (other.size <= 0 && S.enemies.includes(other))
        rewardSupplyIntercept(other, '投弹手截断补给车队');
      S.enemies = S.enemies.filter(other => other.size > 0);
    }
    else return;
  }
}

/* ---------------- 玩家行动（共享 + 中层） ---------------- */
/* 行动点不足：在部队所在地弹出警示动画（三层通用），让玩家当场感知 */
function noApFx() {
  if (typeof sfx === 'function') sfx('error');
  let wx = null, wy = null;
  if (S.layer === 'mid') {
    const sp = groupStandPoint(masterRoom(room(S.player.x, S.player.y)));
    wx = sp.x; wy = sp.y;
  } else if (S.layer === 'lower' && S.lower && typeof lowerPlat === 'function') {
    const cp = lowerPlat(S.lower.plat); wx = cp.x; wy = cp.y;
  } else if (S.layer === 'upper' && S.upper && typeof skyIsl === 'function') {
    const isl = skyIsl(S.upper.playerIsl); wx = isl.x; wy = isl.y;
  }
  if (wx !== null) pushFx(wx, wy, 'no-ap', '行动点不足！', 900);
}
function spend(n) {
  if (S.over) return false;
  if (S.ap < n) { log('行动点不足。', 'bad'); noApFx(); return false; }
  S.ap -= n; return true;
}
/* 建设点：经营/营造动作的独立资源（每日 1 点，与行动点分账） */
function spendBuild(n) {
  if (S.over) return false;
  if ((S.buildPts || 0) < n) { log('建设点不足。', 'bad'); noApFx(); return false; }
  S.buildPts -= n; return true;
}

/* 统帅技能效果查询 */
function buildCost(base = CONFIG.BUILD_COST) {
  return isCmdr('xuan') && S.skills.a >= 1 ? Math.max(0, base - CONFIG.FORTIFY_DISCOUNT) : base;
}
function dailyBuildPoints() {
  return CONFIG.BUILD_POINTS_PER_DAY + (isCmdr('xuan') && S.skills.a >= 2 ? 1 : 0);
}
function refreshCommanderDay() {
  S.ap = CONFIG.AP_PER_DAY + (isCmdr('xuan') && S.skills.a >= 3 ? 1 : 0);
  S.freeMoves = isCmdr('bai') ? (S.skills.a >= 3 ? 2 : Math.min(S.skills.a, 1)) : 0;
  S.freeStrike = isCmdr('bai') && S.skills.a >= 2 ? 1 : 0;
  S.duelUsed = false;
  S.freeWarp = isCmdr('xuan') && S.skills.b >= 3 ? 1 : 0;
  S.escapeUsed = false;
}
function partitionBuildMode(mode) { return mode === 'partition-h' || mode === 'partition-v'; }
function dailyRefresh() {
  refreshCommanderDay();
  S.buildPts = dailyBuildPoints();
  S.disbandUsed = 0;
  if (S.day % 4 === 0) {
    if (skillPointRoom() > 0) {
      S.skillPts++;
      log('【统帅】历练已成，获得 1 技能点（可在军队面板分配）。', 'good');
    } else {
      S.ap++;
      log('【统帅】本局技能点已足，本次历练改为行动点 +1。', 'good');
    }
  }
}

function assignSkill(key) {
  if (!S.commander || S.over || S.skillPts <= 0 || (key !== 'a' && key !== 'b')
    || S.skills[key] >= SKILL_LEVEL_MAX || S.skills.a + S.skills.b >= SKILL_POINT_CAP) return;
  S.skillPts--; S.skills[key]++;
  const lineName = COMMANDERS[S.commander].lines[key].name;
  log(`统帅技能【${lineName}】升至 Lv.${S.skills[key]}。`, 'good');
  if (isCmdr('bai') && key === 'a') {
    if (S.skills.a === 2) S.freeStrike = 1;
    else S.freeMoves++;
  }
  if (isCmdr('xuan') && key === 'a' && S.skills.a === 2) S.buildPts++;
  if (isCmdr('xuan') && key === 'a' && S.skills.a === 3) S.ap++;
  if (isCmdr('xuan') && key === 'b' && S.skills.b === 3) S.freeWarp = 1;   // 通衢 Lv3
  render();
}

/* 行动按钮代表一次新的意图。切换到别的行动时，撤销尚未结算的地图选取，
 * 不能让空间构筑、推岛或灭口断航的旧状态悄悄留到下一次 Enter/点击。 */
function cancelSelectionForNewAction(act) {
  if (S.layer === 'mid') {
    S.midKeyTarget = null;
    if (S.pendingCell === 'relay' && act !== 'relay') S.pendingCell = null;
  }
  if (S.layer === 'upper' && S.upper) {
    const U = S.upper;
    if ((U.pushMode || U.pushSel !== null) && act !== 'isle-push') {
      U.pushMode = false; U.pushSel = null; U.pushDir = null;
      log('已取消协令推岛。');
    }
    if (U.slayDeparture !== null && U.slayDeparture !== undefined && act !== 'slay') {
      U.slayDeparture = null;
      log('已取消离岛灭口。');
    }
    if (U.keyTarget !== null && U.keyTarget !== undefined) U.keyTarget = null;
    return;
  }
  if (S.layer === 'lower' && S.lower) {
    const L = S.lower;
    if (S.pendingCell && S.pendingCell.startsWith('space-') && act !== 'space') {
      S.pendingCell = null; S.spaceSel = null;
      L.hoverPos = null; L.hoverBuild = null; L.hoverFold = null;
      log('已取消空间波动。');
    }
    if (L.keyTarget !== null && L.keyTarget !== undefined) L.keyTarget = null;
  }
}

function doAction(act) {
  if (S.over) return;
  if (typeof scenGateAction === 'function' && !scenGateAction(act)) return;   // 教学引导：只放行当前目标
  if ((act === 'retreat' || act === 'siege-surrender') && !UI.mid.can(act)) {
    log(actionUnavailableReason(act, !!terminalPositionPath(act)), 'bad'); render(); return;
  }
  recordRunStat('actions', act);
  cancelSelectionForNewAction(act);
  if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].action) {
    const layer = S.layer;
    UI[S.layer].action(act);
    if (typeof storyStep === 'function') storyStep(layer, 'action');
    render(); return;
  }
  midAction(act);
  if (typeof storyStep === 'function') storyStep('mid', 'action');
  render();
}

/* 训练效果结算：档位衰减 × 淬炼 ×（软上限 10，超出部分效果减半）。
 * 整备据点不再惩罚训练效率；它以房间生命和每日维护费限制产出。 */
function trainGain(r, cur, forgeK) {
  let effK = [1, 0.8, 0.5, 0.2][roomTier(masterRoom(r).life)] * forgeK;
  let note = '';
  const over = Math.max(0, cur + effK - 10) - Math.max(0, cur - 10); // 只减半本次跨过软上限的收益
  if (over > 0) { effK -= over / 2; note += '，已臻化境效果减半'; }
  return { effK, note };
}

function currentTrainGain(r, stat) {
  const forgeK = isCmdr('yan') ? 1 + 0.25 * Math.min(S.skills.a, 2) : 1;
  return trainGain(r, S.player[stat], forgeK);
}

function midRecruitPlan(r, limit) {
  const n = Math.min(limit, Math.max(0, roomCap(r) - armyTotal()));
  const lifeCost = n * CONFIG.RECRUIT_LIFE;
  const lifeAfter = Math.max(0, masterRoom(r).life - lifeCost);
  return { n, lifeCost, lifeAfter, capAfter: roomCap(r, lifeAfter), armyAfter: armyTotal() + n };
}

function midAction(act) {
  if ((act === 'retreat' || act === 'siege-surrender') && !UI.mid.can(act)) return;
  // 选点/选边模式进行中改选其他行动 = 放弃该模式（未生效不收费），继续执行新行动
  if (S.pendingCell === 'buildwall' && act !== 'build-wall') {
    S.pendingCell = null; S.splitFlow = null;
    log('已放弃建造墙壁。');
  }
  if (S.pendingEdge === 'break' && act !== 'break-wall') {
    S.pendingEdge = null;
    log('已放弃破坏墙壁。');
  }
  if (S.pendingCell === 'bomb' && act !== 'use-bomb') {
    S.pendingCell = null;
    log('已放弃使用炸弹。');
  }
  if (S.pendingCell === 'strike' && act !== 'strike') {
    S.pendingCell = null;
    log('已放弃远程打击。');
  }
  if (partitionBuildMode(S.pendingCell) && act !== 'build-part-h' && act !== 'build-part-v') {
    S.pendingCell = null;
    log('已放弃建造隔断。');
  }
  S.enddayArm = false;   // 超编确认待命期间改做其他行动 = 放弃当日结束确认
  const p = S.player;
  const r = room(p.x, p.y);
  switch (act) {
    case 'train-atk': {
      if (!spendSafePrep(r, 1)) break;
      // 训练效果随房间档位衰减：完好100% / 磨损80% / 破损50% / 危房20%；淬炼 +25%/50%
      const forgeK = isCmdr('yan') ? 1 + 0.25 * Math.min(S.skills.a, 2) : 1;
      const { effK, note } = currentTrainGain(r, 'atk');
      p.atk += effK;
      if (typeof sfx === 'function') sfx('train');
      damageRoom(r, CONFIG.TRAIN_LIFE, '（训练损耗）');
      pushFx(p.x + 0.5, p.y + 0.5, 'train-atk');
      log(`训练·攻击：剑／龙／投／弩每人战力 +${(CONFIG.TRAIN_BONUS * effK).toFixed(2)}（当前 Lv.${p.atk.toFixed(1)}`
        + `${forgeK > 1 ? '，【淬炼】' : ''}${note}），房间生命 -${CONFIG.TRAIN_LIFE}。`);
      if (typeof tutorialEvent === 'function') { tutorialEvent('train'); tutorialEvent('train-atk'); }
      break;
    }
    case 'train-def': {
      if (!spendSafePrep(r, 1)) break;
      const forgeK = isCmdr('yan') ? 1 + 0.25 * Math.min(S.skills.a, 2) : 1;
      const { effK, note } = currentTrainGain(r, 'def');
      p.def += effK;
      if (typeof sfx === 'function') sfx('train');
      damageRoom(r, CONFIG.TRAIN_LIFE, '（训练损耗）');
      pushFx(p.x + 0.5, p.y + 0.5, 'train-def');
      log(`训练·防御：盾兵每人战力 +${(CONFIG.TRAIN_BONUS * effK).toFixed(2)}（当前 Lv.${p.def.toFixed(1)}`
        + `${forgeK > 1 ? '，【淬炼】' : ''}${note}），房间生命 -${CONFIG.TRAIN_LIFE}。`);
      if (typeof tutorialEvent === 'function') { tutorialEvent('train'); tutorialEvent('train-def'); }
      break;
    }
    case 'rest': {
      if (!spend(1)) break;
      const mr = masterRoom(r);   // 合并组共享生命，休息修的是整组
      const t0 = roomTier(mr.life);
      const before = mr.life;
      mr.life = Math.min(CONFIG.LIFE_MAX, mr.life + CONFIG.REST_LIFE);
      updateSafeRoom(mr, true);
      const gained = mr.life - before;
      if (typeof sfx === 'function') sfx('rest');
      pushFx(p.x + 0.5, p.y + 0.5, 'heal', `+${gained}`);
      log(`休息：房间生命 +${gained}（现 ${mr.life}）。`);
      if (typeof tutorialEvent === 'function') tutorialEvent('rest');
      if (roomTier(mr.life) < t0) log(`房间修复至「${TIER_NAME[roomTier(mr.life)]}」。`);
      if (mr.life > CONFIG.SAFE_LIFE) {
        const squeeze = gained * 0.25;
        for (const [d, [dx, dy]] of Object.entries(DIRS)) {
          const nx = r.x + dx, ny = r.y + dy;
          if (inMap(nx, ny) && !room(nx, ny).collapsed && masterRoom(room(nx,ny)) !== mr) {
            damageRoom(room(nx, ny), squeeze, '（被相邻房间挤压）');
          }
        }
        log(`房间扩张挤压四周（各 -${squeeze.toFixed(1)} 生命）。`);
      }
      break;
    }
    case 'supply-blockade': {
      blockadeSupplyGate();
      break;
    }
    case 'recruit-sword': case 'recruit-shield': {
      const cap = roomCap(r);
      if (armyTotal() >= cap) {
        log('房间容量已满，无法招募。', 'bad');
        if (typeof tutorialEvent === 'function') tutorialEvent('cap');
        break;
      }
      if (!spendSafePrep(r, 2)) break;
      const { n } = midRecruitPlan(r, recruitLimit());
      if (act === 'recruit-sword') p.sword += n; else p.shield += n;
      if (typeof sfx === 'function') sfx('recruit');
      damageRoom(r, n * CONFIG.RECRUIT_LIFE, '（招募损耗）');
      pushFx(p.x + 0.5, p.y + 0.5, act === 'recruit-sword' ? 'recruit-sword' : 'recruit-shield', `+${n}`, 900);
      log(`招募 ${n} 名${act === 'recruit-sword' ? '剑客' : '盾兵'}，房间生命 -${(n * CONFIG.RECRUIT_LIFE).toFixed(1)}。`);
      if (typeof tutorialEvent === 'function') { tutorialEvent('recruit'); tutorialEvent(act); }
      break;
    }
    case 'dig': {
      const fc = playerGroup().find(c => c.resource);   // 大房间内设施通用
      if (!fc) { log('这里不是资源房，无宝可挖。', 'bad'); break; }
      fc.resource = false;
      if (S.war && S.day < 8 && Math.abs(fc.x - S.basePos.x) + Math.abs(fc.y - S.basePos.y) <= 3) {
        S.wood += 6;
        log('抢在戒严解除前取回城郊军需，木材 +6。', 'good');
      }
      pushFx(fc.x + 0.5, fc.y + 0.5, 'dig');
      gainTreasure(TREASURE_POOL);
      if (gameRandom() < 0.3) { S.bombs++; log('额外发现一枚炸弹（库存 +1）。', 'good'); }
      S.resourceDigs = (S.resourceDigs || 0) + 1;
      if (!S.ramDigRewarded) {
        const foundRam = S.resourceDigs >= 3 || gameRandom() < 0.35;
        if (foundRam) {
          S.ramDigRewarded = true;
          if (addSiegeRam()) log('在军资堆里找到一具完整攻城槌（每具耐久 2，铁壁金墙需三锤）。', 'good');
          else log('还发现了攻城槌，但随军已携带两具，只能留在原地。', 'day');
        }
      }
      if (typeof tutorialEvent === 'function') tutorialEvent('dig');
      break;
    }
    // ---- 商店房交易（即时，不耗 AP） ----
    case 'shop-open': {
      const fc = playerGroup().find(c => c.shop);
      if (!fc) { log('这里不是商店房。', 'bad'); break; }
      if (typeof tutorialEvent === 'function') tutorialEvent('shop');
      openShop(fc);
      break;
    }
    case 'shop-bomb': {
      if (!r.shop || r.shopStock.bomb <= 0) { log('本店炸弹已售罄。', 'bad'); break; }
      if (S.wood < 12) { log('木材不足（12 木）。', 'bad'); break; }
      S.wood -= 12; r.shopStock.bomb--; S.bombs++;
      if (typeof sfx === 'function') sfx('trade');
      pushFx(p.x + 0.5, p.y + 0.5, 'coin', '-12木');
      log('商店购入：炸弹 ×1（-12 木）。', 'good');
      break;
    }
    case 'shop-treasure': {
      if (!r.shop || r.shopStock.treasure <= 0) { log('本店宝藏已售罄。', 'bad'); break; }
      if (S.wood < 15) { log('木材不足（15 木）。', 'bad'); break; }
      S.wood -= 15; r.shopStock.treasure--;
      pushFx(p.x + 0.5, p.y + 0.5, 'coin', '-15木');
      gainTreasure(TREASURE_POOL);
      break;
    }
    case 'shop-skill': {
      if (!r.shop) { log('这里没有商店。', 'bad'); break; }
      shopOffers(r);
      if (r.shopSpecial !== 'skill' || r.shopStock.skill <= 0) { log('本店没有可售的兵法心得。', 'bad'); break; }
      if (skillPointRoom() <= 0) { log('本局技能点已足，无需再购买兵法心得。', 'bad'); break; }
      const price = SHOP_SPECIALS.skill.price;
      if (S.wood < price) { log(`木材不足（${price} 木）。`, 'bad'); break; }
      S.wood -= price; r.shopStock.skill--; S.skillPts++;
      if (typeof sfx === 'function') sfx('trade');
      pushFx(p.x + 0.5, p.y + 0.5, 'coin', '+1点');
      log(`商店购入：兵法心得，统帅技能点 +1（-${price} 木）。`, 'good');
      break;
    }
    case 'recruit-xbow': {
      const xc = playerGroup().find(c => c.xbCamp);
      if (!xc) { log('只有抵达弩手营才能征招弩手。', 'bad'); break; }
      if (S.xbowRecruitDay === S.day) { log('今日已经征招过弩手，明日营中才会有新兵报到。', 'bad'); break; }
      const cap = roomCap(masterRoom(r));
      if (armyTotal() >= cap) {
        log('房间容量已满，无法征招弩手。', 'bad');
        if (typeof tutorialEvent === 'function') tutorialEvent('cap');
        break;
      }
      if (S.wood < CONFIG.XBOW_WOOD) { log(`军需不足（征招需要 ${CONFIG.XBOW_WOOD} 木）。`, 'bad'); break; }
      if (!spend(1)) break;
      const { n } = midRecruitPlan(r, CONFIG.XBOW_RECRUIT);
      p.xbow += n;
      if (typeof sfx === 'function') sfx('recruit');
      S.wood -= CONFIG.XBOW_WOOD;
      S.xbowRecruitDay = S.day;
      damageRoom(xc, n * CONFIG.RECRUIT_LIFE, '（弩手征招）');
      pushFx(xc.x + 0.5, xc.y + 0.5, 'recruit-xbow', `+${n}`, 900);
      buildActionPanel();   // 面板重建：征招按钮置灰，「留守弩手」亮起
      log(`征招弩手：${n} 名弩手携弩入伍（1 行动点，-${CONFIG.XBOW_WOOD} 木）。本日征招名额已用；弩手被接战时战力 ×1.3。`, 'good');
      if (typeof tutorialEvent === 'function') tutorialEvent('xbow');
      break;
    }
    case 'garrison-xbow': {
      const cr = playerGroup().find(c => c.camp);
      if (!cr) { log('这里没有营寨——先结营扎寨。', 'bad'); break; }
      if (p.xbow <= 0) { log('没有弩手可留守（可前往弩手营征招）。', 'bad'); break; }
      if ((cr.garrisonXbow || 0) >= 5) { log('哨营已满（至多留守 5 名弩手）。', 'bad'); break; }
      const sentries = S.rooms.filter(c => c.camp && (c.garrisonXbow || 0) > 0);
      if (!(cr.garrisonXbow || 0) && sentries.length >= CONFIG.SENTRY_CAMPS_MAX) {
        log(`全军至多同时维持 ${CONFIG.SENTRY_CAMPS_MAX} 座哨营——先撤回或失去一座哨营的留守弩手。`, 'bad'); break;
      }
      const sentry = removePlayerUnits('xbow', 1);
      cr.garrisonXbow = (cr.garrisonXbow || 0) + 1;
      if (typeof sfx === 'function') sfx('recruit');
      cr.garrisonEliteXbow = (cr.garrisonEliteXbow || 0) + sentry.elite;
      pushFx(cr.x + 0.5, cr.y + 0.5, 'recruit-xbow', '+1', 700);
      log(`1 名弩手留守哨营（现 ${cr.garrisonXbow} 名）：每晚集中射击一支近敌；营破前会发动最后伏击。`);
      break;
    }
    case 'withdraw-xbow': {
      const cr = playerGroup().find(c => c.camp && (c.garrisonXbow || 0) > 0);
      if (!cr) { log('这里没有可撤回的哨营弩手。', 'bad'); break; }
      const n = cr.garrisonXbow;
      const elite = Math.min(n, cr.garrisonEliteXbow || 0);
      cr.garrisonXbow = 0; cr.garrisonEliteXbow = 0; p.xbow += n;
      if (typeof sfx === 'function') sfx('recruit');
      normalizeElite(); p.elite.xbow += elite;
      pushFx(cr.x + 0.5, cr.y + 0.5, 'recruit-xbow', `+${n}`, 800);
      log(`撤回哨营：${n} 名留守弩手归队，营寨保留。`, 'good');
      break;
    }
    case 'relay-build': {
      if (!UI.mid.can(act) || !spendBuild(1)) break;
      S.wood -= CONFIG.RELAY_WOOD;
      playerGroup().find(c => c.camp).relay = true;
      log('接应营寨已建成。第22天起可在此选择落点。', 'good');
      break;
    }
    case 'relay':
      if (S.pendingCell === 'relay') { S.pendingCell = null; ucamReset(); break; }
      if (!UI.mid.can(act)) break;
      relayPreview = relayPlan();
      if (!relayPreview) { log('撤离门三至五步内没有安全落点。', 'bad'); break; }
      S.pendingCell = 'relay'; ucamReset(); camKeepInView = false;
      break;
    case 'camp':
      if (r.camp) { log('此处已扎营。', 'bad'); break; }
      if (S.wood < buildCost(CONFIG.CAMP_WOOD)) { log(`木材不足（扎营需 ${buildCost(CONFIG.CAMP_WOOD)} 木）。`, 'bad'); break; }
      if (!spendBuild(CONFIG.CAMP_BUILD_POINTS)) break;
      S.wood -= buildCost(CONFIG.CAMP_WOOD);
      r.camp = true;
      if (typeof sfx === 'function') sfx('build');
      buildActionPanel();   // 面板重建：出现「留守弩手」
      pushFx(p.x + 0.5, p.y + 0.5, 'energy');
      log(`结营扎寨（${CONFIG.CAMP_BUILD_POINTS} 建设点 + ${buildCost(CONFIG.CAMP_WOOD)} 木）：半径 ${CONFIG.CAMP_LURE_R} 格内的普通追兵会改扑营寨，进寨还要先花一天破营；斥候和堵截队不受诱导。${S.player.xbow > 0 ? '可以留守弩手把营寨变成哨营。' : '若有弩手，可留守变成哨营。'}`);
      break;
    case 'disband': {
      if (armyTotal() <= roomCap(masterRoom(r))) { log('未超编，无需遣散——遣散换点是超编时的急救阀（把住不下的兵换成行动点）。', 'bad'); break; }
      if (S.disbandUsed >= CONFIG.DISBAND_MAX) { log('今日遣散换点已达上限（+3）。', 'bad'); break; }
      if (armyTotal() < CONFIG.DISBAND_NUM) { log(`兵力不足 ${CONFIG.DISBAND_NUM}，无法遣散。`, 'bad'); break; }
      let n = CONFIG.DISBAND_NUM;
      while (n-- > 0) {
        const t = UNIT_TYPES.reduce((a, b) => (S.player[a] >= S.player[b] ? a : b));
        const gone = removePlayerUnits(t, 1).count;
        S.deadTotal += gone; S.soulReserve += gone;   // 遣散者计入战死 = 下层兵源，并化作英魂预存
      }
      S.disbandUsed++; S.ap++;
      if (typeof sfx === 'function') sfx('dismiss');
      pushFx(p.x + 0.5, p.y + 0.5, 'dissipate', '行动点 +1', 1100);
      log(`遣散 ${CONFIG.DISBAND_NUM} 名士兵，行动点 +1：这批人计入英魂池，并使下一趟怨魂军团上限 +${CONFIG.DISBAND_NUM}（不会重复增加入场人数；今日已用 ${S.disbandUsed}/${CONFIG.DISBAND_MAX}）。`);
      break;
    }
    case 'build-wall': {
      if (S.pendingCell !== 'buildwall' && S.ap < 1) { log('行动点不足（封门/分房需 1 点）。', 'bad'); noApFx(); break; }
      S.pendingCell = S.pendingCell === 'buildwall' ? null : 'buildwall';
      S.pendingEdge = null; S.splitFlow = null;
      break;
    }
    case 'break-wall': {
      if (S.pendingEdge !== 'break' && S.ap < 1) { log('行动点不足（破墙需 1 点）。', 'bad'); noApFx(); break; }
      S.pendingEdge = S.pendingEdge === 'break' ? null : 'break';
      S.pendingCell = null; S.splitFlow = null;
      break;
    }
    case 'build-part-h': case 'build-part-v': {
      const m = masterRoom(r);
      const eligible = groupCells(m).filter(c => !c.partition && !c.collapsed && !c.base);
      if (!eligible.length) { log('这间大房间的每个小房间都已有隔断。', 'bad'); break; }
      if (S.wood < buildCost()) { log('木材不足。', 'bad'); break; }
      const mode = act === 'build-part-h' ? 'partition-h' : 'partition-v';
      if (m.area > 1) {
        S.pendingCell = S.pendingCell === mode ? null : mode;
        S.pendingEdge = null; S.splitFlow = null;
        if (S.pendingCell) log('建造隔断：请选择这间大房间中的一个小房间作为施工位置。', 'day');
        break;
      }
      if (!spendBuild(1)) break;
      S.wood -= buildCost();
      r.partition = mode === 'partition-h' ? 'h' : 'v';
      if (typeof sfx === 'function') sfx('build');
      log(`建造·隔断：在 (${r.x},${r.y}) 架起${r.partition === 'h' ? '横向' : '纵向'}廊桥，`
        + `敌军无法${r.partition === 'h' ? '南北' : '东西'}向穿行（我方不受影响）。`);
      break;
    }
    case 'use-bomb': {
      if (S.bombs <= 0) { log('没有炸弹了。', 'bad'); break; }
      if (S.pendingCell !== 'bomb' && S.ap < 1) { log('行动点不足（引爆炸弹需 1 点）。', 'bad'); noApFx(); break; }
      S.pendingCell = S.pendingCell === 'bomb' ? null : 'bomb';
      break;
    }
    case 'air-support':
      requestAirSupport();
      break;
    case 'strike': {
      if (p.dragoon <= 0 && p.bomber <= 0) { log('没有远程兵种（龙骑士/投弹手）。', 'bad'); break; }
      if (S.pendingCell !== 'strike' && S.ap < 1 && S.freeStrike <= 0) { log('行动点不足（远程打击需 1 点）。', 'bad'); noApFx(); break; }
      S.pendingCell = S.pendingCell === 'strike' ? null : 'strike';
      break;
    }
    case 'siege-arrow':
      siegeOperation('arrow');
      break;
    case 'siege-arsenal':
      siegeOperation('arsenal');
      break;
    case 'siege-surrender':
      siegeSurrender();
      break;
    case 'retreat':
      if (positionForTerminal('retreat')) {
        if (typeof sfx === 'function') sfx('boon');
        victory('全身而退', '你带着残部与印玺抵达撤退点，成功突围。留得青山在，不怕没柴烧。');
      }
      break;
    // ---- 层间交接 ----
    case 'use-crack': {
      const fc = playerGroup().find(c => c.crack > 0 && !c.crackUsed);
      if (!DEBUG_LAYERS && !fc) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      const level = (fc ? fc.crack : 0) || 3;
      if (fc) {
        fc.crackUsed = true;
        log(`中层裂缝 (${fc.x},${fc.y}) 在穿越后闭合——该入口本局不能再次上行。`, 'day');
      }
      gotoUpper('crack', level);
      break;
    }
    case 'use-tunnel': {
      const fc = playerGroup().find(c => c.tunnel);
      if (!DEBUG_LAYERS && !fc) break;
      if (S.freeWarp > 0) { S.freeWarp--; log('【通衢】免费穿梭。', 'good'); }
      else if (!spend(1)) break;
      enterAbyss();
      break;
    }
  }
}

/* ---------------- 建造墙壁·地图直选（封门 + 大房间分房） ---------------- */
/* 大房间内所有能干净二分的内部接缝：临时封闭后恰好分成两个连通块（全覆盖）才可选 */
function splitSeams(m) {
  const cells = groupCells(m);
  const inGroup = (c) => !c.collapsed && masterRoom(c) === m;
  const comp = (start) => {
    const seen = new Set([idx(start.x, start.y)]), q = [start], out = [];
    while (q.length) {
      const c = q.pop(); out.push(c);
      for (const [d, [dx, dy]] of Object.entries(DIRS)) {
        const nx = c.x + dx, ny = c.y + dy;
        if (!inMap(nx, ny) || seen.has(idx(nx, ny)) || !c.edges[d]) continue;
        const nc = room(nx, ny);
        if (!inGroup(nc)) continue;
        seen.add(idx(nx, ny)); q.push(nc);
      }
    }
    return out;
  };
  const out = [];
  for (const c of cells) {
    for (const d of ['e', 's']) {   // 每对相邻格只查一次
      const [dx, dy] = DIRS[d];
      const nx = c.x + dx, ny = c.y + dy;
      if (!inMap(nx, ny) || !c.edges[d]) continue;
      const nc = room(nx, ny);
      if (!inGroup(nc)) continue;
      setEdge(c.x, c.y, nx, ny, false);
      const sideA = comp(c), sideB = comp(nc);
      const rest = cells.filter(x => !sideA.includes(x) && !sideB.includes(x));
      setEdge(c.x, c.y, nx, ny, true);
      if (!rest.length) out.push({ a: c, b: nc, d, sideA, sideB });
    }
  }
  return out;
}

/* 分房执行：收费 → 落墙 → 拆分 → 军团走入所选一侧 → 走到后墙才升起 */
function execSplit(sideCell) {
  const F = S.splitFlow;
  const p = S.player;
  const m = masterRoom(room(p.x, p.y));
  const { a, b } = F.edge;
  if (!spend(1)) { S.pendingCell = null; S.splitFlow = null; render(); return; }
  const sp0 = groupStandPoint(m);
  setEdge(a.x, a.y, b.x, b.y, false);
  markConstructedWall(edgeKey(a.x, a.y, b.x, b.y));
  S.brokenEdges.delete(edgeKey(a.x, a.y, b.x, b.y));   // 重建被破过的边：清除废墟标记，否则画了废墟不画墙
  if (!splitRoom(m, sideCell)) setEdge(a.x, a.y, b.x, b.y, true);   // 劈不开就还原：组内不留幻影墙
  const nm = masterRoom(sideCell);
  p.x = sideCell.x; p.y = sideCell.y;
  S.selected = sideCell;
  const sp1 = groupStandPoint(nm);
  // 先走后墙：军团走到位的动画结束后，墙壁才升起（期间静态墙由 holdEdge 抑制；
  // 抑制随动画存亡——动画被新动画顶掉时抑制自动解除，不会永久不画）
  if (typeof requestAnimationFrame === 'function') {
    pushAnim({ kind: 'walk-player', fx: sp0.x, fy: sp0.y, x: sp1.x, y: sp1.y, dur: 400 });
    pushAnim({ kind: 'wall-build', wx: (a.x + b.x + 1) / 2, wy: (a.y + b.y + 1) / 2,
               x1: a.x, y1: a.y, x2: b.x, y2: b.y, dur: 620, delay: 400,
               holdEdge: edgeKey(a.x, a.y, b.x, b.y) });
  }
  startAnims();
  log(`建造墙壁：房间沿 (${a.x},${a.y})-(${b.x},${b.y}) 一分为二，你率军团驻入 (${sideCell.x},${sideCell.y}) 侧。`);
  if (typeof tutorialEvent === 'function') { tutorialEvent('build'); tutorialEvent('build-split'); }
  // 分房伤筋动骨：两侧结构各受创（生命 -10）——大房间不是免费的两个房，
  // 可能触发连锁的合并/坍塌（危房硬劈会直接塌，砸到算自己的）
  const side1 = masterRoom(room(a.x, a.y)), side2 = masterRoom(room(b.x, b.y));
  damageRoom(side1, 10, '（分房伤筋）');
  if (side2 !== side1) damageRoom(side2, 10, '（分房伤筋）');
  // 危房经不住动工：分房后 ≤20 命的侧直接坍塌（与破墙同一规则，关掉卡血窗口）
  for (const q of [side1, side2])
    if (!q.collapsed && !q.base && q.life > 0 && q.life <= 20) collapseRoom(q, '（危房经不住分房）');
  enforceCapacity(true);   // 分房容量骤减：超编立刻压损
  S.pendingCell = null; S.splitFlow = null;
  resolveRoomBattles();
  render();
}

/* 地图直选总入口：封门（点周界门洞接缝）/ 分房（点房内可二分接缝：
 * 军团站在缝上 → 选边进驻；不在缝上 → 直接落墙并移入新房间中心） */
function onBuildwallClick(mx, my, cell) {
  const p = S.player;
  const m = masterRoom(room(p.x, p.y));
  const grp = playerGroup();
  const F = S.splitFlow;
  if (F && F.stage === 'side') {
    // 按屏幕距离选最近的一侧（「进驻」徽标点击宽容——点在徽标任意处都算选中该侧）
    let best = null, bd = T * 0.5;
    for (const c of F.sideA.concat(F.sideB)) {
      const P = proj(c.x + 0.5, c.y + 0.5);
      const d = Math.hypot(mx - P[0], my - P[1]);
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) { log('请点击其中一侧进驻（或点其他行动按钮放弃建墙）。', 'bad'); render(); return; }
    execSplit(best);
    return;
  }
  // —— 入口 ——
  if (!cell) { S.pendingCell = null; render(); return; }
  // 收集可点接缝：周界门洞（封门）+ 房内可二分接缝（分房），按距离取最近者
  let best = null, bd = T * 0.28;
  for (const e of openPerimeterEdges(m)) {
    const [P1, P2] = edgeSeg(e.c, e.d);
    const d = segDistPt(mx, my, P1, P2);
    if (d < bd) { bd = d; best = { kind: 'seal', e }; }
  }
  if (m.area > 1) {
    for (const sm of splitSeams(m)) {
      const [P1, P2] = edgeSeg(sm.a, sm.d);
      const d = segDistPt(mx, my, P1, P2);
      if (d < bd) { bd = d; best = { kind: 'split', sm }; }
    }
  }
  if (best && typeof scenGateSeam === 'function' && !scenGateSeam(best.kind)) return;   // 教学引导：只放行目标缝型
  if (best && best.kind === 'seal') {
    const e = best.e;
    if (!spend(1)) { render(); return; }
    const key = edgeKey(e.c.x, e.c.y, e.nx, e.ny);
    S.brokenEdges.delete(key);
    markConstructedWall(key);
    setEdge(e.c.x, e.c.y, e.nx, e.ny, false);
    pushWallAnim(e.c.x, e.c.y, e.nx, e.ny, 'wall-build');
    const DIR_CN = { n: '北', s: '南', w: '西', e: '东' };
    log(`建造墙壁：封住了 (${e.c.x},${e.c.y}) ${DIR_CN[e.d]}侧的门洞。`);
    if (typeof tutorialEvent === 'function') { tutorialEvent('build'); tutorialEvent('build-seal'); }
    S.pendingCell = null;
    render(); return;
  }
  if (best && best.kind === 'split') {
    const sm = best.sm;
    S.splitFlow = { stage: 'side', edge: { a: sm.a, b: sm.b }, sideA: sm.sideA, sideB: sm.sideB };
    // 军团是否正站在这条接缝上（立足点落在墙线上）
    const sp = groupStandPoint(m);
    const onSeam = sm.d === 'e'
      ? Math.abs(sp.x - (Math.min(sm.a.x, sm.b.x) + 1)) < 0.06
      : Math.abs(sp.y - (Math.min(sm.a.y, sm.b.y) + 1)) < 0.06;
    if (onSeam) {
      log('军团正站在这条接缝上——点击你要进入的一侧（先走过去，走到后墙才升起）。', 'day');
      render(); return;
    }
    execSplit(room(p.x, p.y));   // 不在缝上：直接落墙，军团位移到（玩家所在侧的）新房间中心
    return;
  }
  if (grp.some(c => c.x === cell.x && c.y === cell.y)) {
    log(m.area > 1 ? '分房：点击房内红色虚线接缝（能干净二分的缝才可点）。' : '单格房间无法从中间造墙（可用隔断帘幕）。', 'bad');
  } else {
    log('封门：点周界金色虚线门洞；分房：点房内红色虚线接缝。', 'bad');
  }
  render();
}

/* 合并组周界上所有敞开的门洞（可封接缝）：{ c: 组内格, d: 方向, nx, ny: 门外格 } */
function openPerimeterEdges(m) {
  const out = [];
  for (const c of groupCells(m)) {
    for (const [d, [dx, dy]] of Object.entries(DIRS)) {
      const nx = c.x + dx, ny = c.y + dy;
      if (!inMap(nx, ny) || !c.edges[d]) continue;
      const nc = room(nx, ny);
      if (nc.collapsed || masterRoom(nc) === m) continue;
      out.push({ c, d, nx, ny });
    }
  }
  return out;
}
/* 接缝的屏幕线段（两端点） */
function edgeSeg(c, d) {
  if (d === 'n') return [proj(c.x, c.y), proj(c.x + 1, c.y)];
  if (d === 's') return [proj(c.x, c.y + 1), proj(c.x + 1, c.y + 1)];
  if (d === 'w') return [proj(c.x, c.y), proj(c.x, c.y + 1)];
  return [proj(c.x + 1, c.y), proj(c.x + 1, c.y + 1)];
}
function segDistPt(px, py, A, B) {
  const dx = B[0] - A[0], dy = B[1] - A[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - A[0]) * dx + (py - A[1]) * dy) / l2));
  return Math.hypot(px - (A[0] + t * dx), py - (A[1] + t * dy));
}

/* 分房流程的地图覆盖层（徽标/条带/落墙点/两侧着色），迷雾之后 crisp 绘制 */
function drawSplitFlow() {
  if (S.pendingCell !== 'buildwall') return;
  const p = S.player;
  const m = masterRoom(room(p.x, p.y));
  const F = S.splitFlow;
  const tint = (cells, fill) => {
    for (const c of cells) {
      const A = proj(c.x, c.y), B = proj(c.x + 1, c.y), C = proj(c.x + 1, c.y + 1), D = proj(c.x, c.y + 1);
      poly([A, B, C, D], fill);
    }
  };
  // 显示大房间内含小房间的边框（棕色虚线格界）：墙永远落在这些线上，让玩家看清落墙位置
  if (m.area > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(120,85,45,.55)'; ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    for (const c of playerGroup()) {
      for (const d of ['e', 's']) {   // 每对相邻格只画一次
        const [dx, dy] = DIRS[d];
        const nx = c.x + dx, ny = c.y + dy;
        if (!inMap(nx, ny)) continue;
        const nc = room(nx, ny);
        if (nc.collapsed || masterRoom(nc) !== m) continue;
        const P1 = d === 'e' ? proj(c.x + 1, c.y) : proj(c.x, c.y + 1);
        const P2 = d === 'e' ? proj(c.x + 1, c.y + 1) : proj(c.x + 1, c.y + 1);
        ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
      }
    }
    ctx.restore();
  }
  if (!F) {
    // 高亮的是接缝而不是地块：
    // 周界敞开门洞 = 金色虚线 + 「封」（点击直接建造）；房内可二分接缝 = 红色虚线 + 「墙」（点击分房）
    for (const e of openPerimeterEdges(m)) {
      const [P1, P2] = edgeSeg(e.c, e.d);
      ctx.strokeStyle = 'rgba(217,164,65,.9)'; ctx.lineWidth = 4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
      ctx.setLineDash([]);
      const mx = (P1[0] + P2[0]) / 2, my = (P1[1] + P2[1]) / 2;
      ctx.fillStyle = 'rgba(250,246,235,.95)';
      ctx.strokeStyle = '#b8862a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mx, my - 3, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8a6420'; ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('封', mx, my - 3);
      ctx.textBaseline = 'alphabetic';
    }
    if (m.area > 1) {
      for (const sm of splitSeams(m)) {
        const [P1, P2] = edgeSeg(sm.a, sm.d);
        ctx.strokeStyle = 'rgba(192,57,43,.9)'; ctx.lineWidth = 4;
        ctx.setLineDash([8, 5]);
        ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
        ctx.setLineDash([]);
        const mx = (P1[0] + P2[0]) / 2, my = (P1[1] + P2[1]) / 2;
        ctx.fillStyle = 'rgba(250,246,235,.95)';
        ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(mx, my - 3, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c0392b'; ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('墙', mx, my - 3);
        ctx.textBaseline = 'alphabetic';
      }
    }
    return;
  }
  if (F.stage === 'side') {
    // 先选落脚点：两侧着色 + 「进驻」徽标（点击侧军团先走过去，走到后墙才升起）
    const pulse = 0.7 + 0.3 * Math.sin(nowMs() / 300);
    const sideUI = (cells, fill, stroke) => {
      tint(cells, fill);
      const cx = cells.reduce((s, c) => s + c.x + 0.5, 0) / cells.length;
      const cy = cells.reduce((s, c) => s + c.y + 0.5, 0) / cells.length;
      const P = proj(cx, cy);
      ctx.fillStyle = `rgba(250,246,235,${0.85 * pulse + 0.15})`;
      ctx.strokeStyle = stroke; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(P[0], P[1], T * 0.3, T * 0.17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = stroke; ctx.font = `bold ${Math.round(T * 0.13)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('进驻', P[0], P[1]);
      ctx.textBaseline = 'alphabetic';
    };
    sideUI(F.sideA, 'rgba(90,170,90,.25)', '#3f8a3f');
    sideUI(F.sideB, 'rgba(90,140,200,.25)', '#3a6aa8');
    // 落墙位置：红色粗线（墙将在军团走过去之后从这里升起）
    const { a, b } = F.edge;
    let P1, P2;
    if (a.x !== b.x) { P1 = proj(a.x + 1, a.y); P2 = proj(a.x + 1, a.y + 1); }
    else { P1 = proj(a.x, a.y + 1); P2 = proj(a.x + 1, a.y + 1); }
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 5;
    ctx.setLineDash([10, 6]);
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
    ctx.setLineDash([]);
    const M = [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2];
    ctx.fillStyle = '#c0392b'; ctx.font = `bold ${Math.round(T * 0.12)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('墙', M[0], M[1] - 8);
  }
}

/* 大房间内建隔断：明确亮出每个可选小房间，避免默认落在军团原始格。 */
function drawPartitionBuildSelect() {
  if (!partitionBuildMode(S.pendingCell)) return;
  const m = masterRoom(room(S.player.x, S.player.y));
  if (m.area <= 1) return;
  const orient = S.pendingCell === 'partition-h' ? '横' : '纵';
  for (const c of groupCells(m)) {
    if (c.collapsed || c.base) continue;
    const A = proj(c.x, c.y), B = proj(c.x + 1, c.y), C = proj(c.x + 1, c.y + 1), D = proj(c.x, c.y + 1);
    const occupied = !!c.partition;
    poly([A, B, C, D], occupied ? 'rgba(100,100,100,.18)' : 'rgba(68,132,193,.25)');
    ctx.save();
    ctx.strokeStyle = occupied ? 'rgba(105,105,105,.7)' : 'rgba(55,117,178,.95)';
    ctx.lineWidth = 2.5; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(C[0], C[1]); ctx.lineTo(D[0], D[1]); ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);
    const P = proj(c.x + 0.5, c.y + 0.5);
    ctx.fillStyle = occupied ? '#777' : '#285d91';
    ctx.font = `bold ${Math.max(10, Math.round(T * 0.14))}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(occupied ? '已有' : `${orient}隔`, P[0], P[1]);
    ctx.restore();
  }
}

function applyEdgeAction(tx, ty) {  const p = S.player;
  const mode = S.pendingEdge;
  // 大房间内可从任意组格的边缘破墙/造墙
  const grp = playerGroup();
  const r = grp.find(c => Math.abs(tx - c.x) + Math.abs(ty - c.y) === 1) || room(p.x, p.y);
  const open = edgeOpen(r.x, r.y, tx, ty);
  if (mode === 'wall') {
    if (!open) { log('该方向已是墙壁。', 'bad'); return; }
    if (!spend(1)) return;
    const key = edgeKey(r.x, r.y, tx, ty);
    S.brokenEdges.delete(key);
    markConstructedWall(key);
    setEdge(r.x, r.y, tx, ty, false);
    // 合并组内部造墙 = 分房（大房间沿格界劈开）；组间造墙 = 封门
    const A = masterRoom(r), B = masterRoom(room(tx, ty));
    if (A === B && A.area > 1) {
      splitRoom(A, room(tx, ty));
      enforceCapacity();   // 分房后容量可能下降
    } else {
      log(`建造·墙：封住了通往 (${tx},${ty}) 的门。`);
    }
    pushWallAnim(r.x, r.y, tx, ty, 'wall-build');
    if (typeof sfx === 'function') sfx('build');
  } else if (mode === 'break') {
    if (open) { log('该方向是敞开的门，无需破坏。', 'bad'); return; }
    const gk = edgeKey(r.x, r.y, tx, ty);
    if (S.goldWalls[gk] && siegeRamDurability() <= 0) {
      log('金城墙无法用随军斧锤拆除：需要一具攻城槌。可在商店购买、资源房搜得或截获补给车队。', 'bad');
      return;
    }
    if (!spend(1)) return;   // 破墙 1 行动点
    if (S.goldWalls[gk]) {
      const hp = S.goldWalls[gk];
      spendSiegeRamHit();
      S.goldWalls[gk]--;
      animateRamStrike(r, tx, ty, gk, hp);
      if (S.goldWalls[gk] > 0) {
        log(`攻城槌重击金墙——墙面裂开一道大缝！裂痕会永久保留；再砸 ${S.goldWalls[gk]} 锤即可破口（槌具剩余总耐久 ${siegeRamDurability()}）。`);
      } else {
        delete S.goldWalls[gk];
        setEdge(r.x, r.y, tx, ty, true);
        S.brokenEdges.add(gk);
        log(`金城墙轰然塌出一个破口！攻城槌完成使命，通往大本营的路已打开（现存 ${siegeRamCount()} 具）。`, 'good');
        if (typeof tutorialEvent === 'function') tutorialEvent('gold-breach');
      }
      S.pendingEdge = null; render(); return;
    }
    setEdge(r.x, r.y, tx, ty, true);
    S.brokenEdges.add(gk);
    const rawWood = wallSalvage(gk);
    S.wallSalvage[gk] = 0;
    const wg = resBonus(rawWood);   // 玄璜·积贮：原生木墙残材 +20%
    S.wood += wg;
    pushWallAnim(r.x, r.y, tx, ty, 'wall-break');
    if (typeof sfx === 'function') sfx('break');
    // 主动合并：两房融合为大房间（吸收方=玩家所在房的主房），合并组共担破墙损伤
    // 危房经不住拆墙：双方生命都须 >20 才能合并——卡血到个位数再合并洗白的窗口不存在
    const A = masterRoom(r), B = masterRoom(room(tx, ty)), tgt = room(tx, ty);
    if (A !== B && !tgt.collapsed && !tgt.base && !A.collapsed && A.life > 20 && B.life > 20) {
      const sp0 = groupStandPoint(A);
      absorbRoom(A, B);
      damageRoom(A, CONFIG.BREAK_LIFE, '（破墙损毁）');
      // 合并后仍是危房（≤20）也保不住：拆墙震塌
      if (!A.collapsed && A.life > 0 && A.life <= 20) collapseRoom(A, '（危房经不住拆墙）');
      // 合并瞬间：军团自动走到大房间中央（立足点）
      const sp1 = groupStandPoint(A);
      if (Math.abs(sp1.x - sp0.x) + Math.abs(sp1.y - sp0.y) > 0.01) {
        pushAnim({ kind: 'walk-player', fx: sp0.x, fy: sp0.y, x: sp1.x, y: sp1.y, dur: 400 });
        startAnims();
      }
      log(`破墙而出！${wg ? `木材 +${wg}，` : '此墙没有可回收木材，'}合并后房间生命 -${CONFIG.BREAK_LIFE}。`);
    } else {
      damageRoom(r, CONFIG.BREAK_LIFE, '（破墙损毁）');
      damageRoom(tgt, CONFIG.BREAK_LIFE / 2, '（破墙波及）');
      // 危房（≤20 命）经不住拆墙：未塌到 0 的也直接坍塌
      for (const q of [masterRoom(r), masterRoom(tgt)])
        if (!q.collapsed && !q.base && q.life > 0 && q.life <= 20) collapseRoom(q, '（危房经不住拆墙）');
      log(`破墙而出！${wg ? `木材 +${wg}，` : '此墙没有可回收木材，'}本房间生命 -${CONFIG.BREAK_LIFE}。`);
    }
    enforceCapacity(true);   // 破墙合并后容量口径重算：超编立刻压损
    resolveRoomBattles();   // 破墙而入：并入的房间若有敌军立即接战
    if (typeof tutorialEvent === 'function') tutorialEvent('break');
  }
  S.pendingEdge = null;
  render();
}

/* 鼠标、键盘与终局共用免费组内走位，逐格结算，不能越墙或跳过入房事件。 */
function moveWithinPlayerRoom(path) {
  if (!path || S.over || S.layer !== 'mid') return false;
  if (path.length === 1) { S.selected = path[0]; return true; }
  for (let i = 1; i < path.length; i++)
    if (typeof scenGateCell === 'function' && !scenGateCell(path[i].x, path[i].y)) return false;
  const pendingStory = S.story && S.story.pending;
  for (let i = 1; i < path.length; i++) {
    const target = path[i], p = S.player, from = room(p.x, p.y);
    if (target.collapsed || target.base || masterRoom(target) !== masterRoom(from)
      || !edgeOpen(p.x, p.y, target.x, target.y)) return false;
    const hadBattle = midCombatantsAt(target).length > 0
      || (target.omen && !target.omenGood && !(typeof scenActive !== 'undefined' && scenActive));
    const fx = p.x, fy = p.y;
    p.x = target.x; p.y = target.y; S.selected = target;
    pushAnim({ kind: 'walk-player', fx, fy, x: target.x, y: target.y, dur: 220 });
    if (typeof sfx === 'function') sfx('move-mid');
    startAnims();
    finishMidMove(target.x, target.y);
    if (S.over || S.layer !== 'mid' || p.x !== target.x || p.y !== target.y
      || target.collapsed || hadBattle || (S.story && S.story.pending !== pendingStory)) return false;
  }
  return true;
}

function moveTo(x, y) {
  const p = S.player;
  const grp = playerGroup();
  // 组内移动免费，但与正常入房共用事件和战斗结算。
  if (grp.some(c => c.x === x && c.y === y)) {
    moveWithinPlayerRoom(playerRoomPath(c => c.x === x && c.y === y)); render(); return;
  }
  // 可从大房间任意一格的外缘走出去（1 行动点）
  // 目标格可能同时贴着组内多格——合并房是一个整体，只要任一格的门开着就能走
  const cands = grp.filter(c => Math.abs(x - c.x) + Math.abs(y - c.y) === 1);
  if (!cands.length) return;
  if (room(x, y).collapsed) { log('该房间已坍塌，无法进入。', 'bad'); return; }
  const fromCell = cands.find(c => edgeOpen(c.x, c.y, x, y));
  if (!fromCell) { log('此方向是墙壁，无法通行。', 'bad'); return; }
  // 容量闸门：房间太小挤不下全军
  const destM = masterRoom(room(x, y));
  if (armyTotal() > roomCap(destM)) {
    const dsp = groupStandPoint(destM);
    pushFx(dsp.x, dsp.y, 'no-ap', '容量不足！', 900);
    log(`房间太小：容量 ${roomCap(destM)} < 兵力 ${armyTotal()}，全军挤不进去——请遣散减员，或破墙合并出大房间。`, 'bad');
    if (typeof tutorialEvent === 'function') tutorialEvent('cap');
    render(); return;
  }
  if (S.freeMoves > 0) { S.freeMoves--; log('免费移动（不耗行动点）。'); }
  else if (!spend(1)) return;
  if (typeof sfx === 'function') sfx('move-mid');
  // 行走动画：从当前组立足点走到目标组的立足点
  const sp0 = groupStandPoint(masterRoom(fromCell));
  const sp1 = groupStandPoint(masterRoom(room(x, y)));
  pushAnim({ kind: 'walk-player', fx: sp0.x, fy: sp0.y, x: sp1.x, y: sp1.y, dur: 350 });
  startAnims();
  // 记录“来时房间”：从非安全房进入安全房时（安全房长驻税的撤回目标）
  if (isSafeRoom(room(x, y)) && !isSafeRoom(room(p.x, p.y)))
    S.safeFrom = { x: p.x, y: p.y };
  S.siegeEntryGate = room(x, y).base ? edgeKey(fromCell.x, fromCell.y, x, y) : null;
  p.x = x; p.y = y;
  S.selected = room(x, y);
  finishMidMove(x, y);
}

function finishMidMove(x, y) {
  callRoyalGuard();
  markSafeVisit(room(x, y));
  if (!room(x, y).visited) room(x, y).visited = true;
  if (room(x, y).xbCamp && typeof tutorialEvent === 'function') tutorialEvent('xbcamp-sentry');
  if (room(x, y).omen) resolveOmen(room(x, y));
  if (S.over || S.layer !== 'mid' || S.player.x !== x || S.player.y !== y) { render(); return; }
  // 我军穿过隔断帘幕：绿光闪烁
  if (room(x, y).partition) pushFx(x + 0.5, y + 0.5, 'part-green', '', 450);
  enforceCapacity();
  if (S.over || S.layer !== 'mid' || S.player.x !== x || S.player.y !== y) { render(); return; }
  log(`离开 → 房间 (${x},${y})。`);
  resolveRoomBattles();
  if (S.over || S.layer !== 'mid' || S.player.x !== x || S.player.y !== y) { render(); return; }
  if (typeof tutorialEvent === 'function') tutorialEvent('move');
  buildActionPanel();
  if (typeof storyStep === 'function') storyStep('mid', 'move');
  render();
}

/* 途中事件弹卡：金边卡片 + 图标 + 结果，点「继续」关闭（伏击在关卡后才开战）。
 * 无 DOM 环境（测试桩）降级为直接执行 onClose。 */
function showTravelEvent(icon, title, body, onClose, buttons) {
  // buttons: [{t, cls?, disabled?, cb}] 多按钮模式；无 DOM 时执行第一个可用选项
  if (typeof document === 'undefined' || !document.body || !document.createElement) {
    const first = buttons && buttons.find(b => !b.disabled);
    if (first) first.cb();
    else if (onClose) onClose();
    return;
  }
  mapTip(null);   // 弹卡前清掉悬停提示，避免两层叠加
  const old = document.getElementById('travel-event');
  if (old && old.remove) old.remove();
  const mask = document.createElement('div');
  mask.id = 'travel-event';
  const btns = buttons && buttons.length
    ? buttons.map((b, i) => `<button data-i="${i}"${b.cls ? ` class="${b.cls}"` : ''}${b.disabled ? ' disabled' : ''}>${b.t}</button>`).join('')
    : '<button data-i="-1">继续 ▸</button>';
  mask.innerHTML = `<div id="tev-box"><canvas width="90" height="64"></canvas><h3>${title}</h3><p>${body}</p><div id="tev-btns">${btns}</div></div>`;
  document.body.appendChild(mask);
  // 测试桩探针：桩 DOM 没有真按钮可点，通过 window.__tev 直接取回调
  if (typeof window !== 'undefined') window.__tev = { buttons: buttons || null, onClose: onClose || null };
  if (buttons && buttons.length)
    mask.querySelectorAll('#tev-btns button').forEach(b => {
      b.onclick = () => {
        if (buttons[+b.dataset.i].disabled) return;
        mask.remove();
        if (typeof window !== 'undefined') window.__tev = null;
        buttons[+b.dataset.i].cb();
      };
    });
  const cv = mask.querySelector('canvas');
  const c = cv && cv.getContext ? cv.getContext('2d') : null;
  if (c) {
    if (icon === 'strag' || icon === 'ambush') {
      const saveCtx = ctx;
      try {
        ctx = c;
        drawSoldier(32, 52, 1.5, icon === 'ambush' ? 'enemy' : 'sword');
        drawSoldier(58, 52, 1.5, icon === 'ambush' ? 'enemy' : 'shield');
      } finally { ctx = saveCtx; }
    } else drawShopItemIcon(cv, icon === 'cache' ? 'treasure' : 'skill');
  }
  if (!buttons || !buttons.length)   // 多按钮模式已在上面逐个绑定，别覆盖第一个按钮！
    mask.querySelector('button').onclick = () => {
      mask.remove();
      if (typeof window !== 'undefined') window.__tev = null;
      if (onClose) onClose();
    };
}

/* 跨层攻城镜像：不切换玩家所在层，只在当前画面叠出一扇中层王城小窗。 */
function showSiegeVision(kind, onDone) {
  if (typeof document === 'undefined' || !document.body || !document.createElement) { if (onDone) onDone(); return; }
  const old = document.getElementById('siege-vision');
  if (old && old.remove) old.remove();
  const labels = {
    'side-gate': ['巡天台密令抵达', '侧门机括转动，云上内应为大军撕开入口'],
    'sky-arrow': ['巡天台压制箭楼', '云上讯号落下，城头弩手被迫熄火'],
    'earth-assault': ['地脉突袭 · 王庭', '怨魂自城底裂隙涌入，直取大营腹地'],
    'earth-arrow': ['地脉突袭 · 箭楼', '地脉在箭楼下爆开，守城弩手失去阵地'],
    'earth-arsenal': ['地脉突袭 · 军械库', '裂隙贯入军械库，火势沿军资蔓延'],
  };
  const [title, text] = labels[kind] || ['王城战报', '远方的大营正在震动'];
  const mask = document.createElement('div');
  mask.id = 'siege-vision';
  mask.innerHTML = `<div id="siege-vision-box"><div class="sv-head"><span>◇ 中层王城投影</span><b>${title}</b></div>`
    + `<canvas width="640" height="300"></canvas><p>${text}</p><button>略过</button></div>`;
  document.body.appendChild(mask);
  const cv = mask.querySelector('canvas');
  const c = cv && cv.getContext ? cv.getContext('2d') : null;
  let ended = false, timer = null, raf = null;
  const finish = () => {
    if (ended) return;
    ended = true;
    if (timer) clearTimeout(timer);
    if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    if (mask.remove) mask.remove();
    if (onDone) onDone();
  };
  mask.querySelector('button').onclick = finish;
  const draw = (t) => {
    if (!c) return;
    const w = cv.width, h = cv.height, p = Math.max(0, Math.min(1, t / 1550));
    const ease = p * (2 - p);
    c.clearRect(0, 0, w, h);
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, kind.startsWith('sky') || kind === 'side-gate' ? '#9bb7d0' : '#30314d');
    sky.addColorStop(1, '#c5a36a'); c.fillStyle = sky; c.fillRect(0, 0, w, h);
    // 城外土坡与大营主楼
    c.fillStyle = '#6d5a43'; c.fillRect(0, 230, w, 70);
    c.fillStyle = '#4b392d'; c.fillRect(230, 92, 180, 138);
    c.fillStyle = '#8a6948'; c.fillRect(245, 110, 150, 120);
    c.fillStyle = '#e0bb67'; c.fillRect(280, 130, 80, 30);
    // 三段金城墙（中间门洞随动画改变）
    const wallY = 195, gap = kind === 'side-gate' ? 62 * ease : 0;
    c.fillStyle = '#b58a31'; c.fillRect(42, wallY, 220, 30); c.fillRect(378 + gap, wallY, 220 - gap, 30);
    c.fillStyle = '#e4c66f'; c.fillRect(42, wallY, 220, 5); c.fillRect(378 + gap, wallY, 220 - gap, 5);
    for (let x = 48; x < 595; x += 23) { c.fillStyle = '#8d6926'; c.fillRect(x, wallY + 7, 12, 8); }
    // 箭楼与军械库
    c.fillStyle = '#513a2d'; c.fillRect(110, 115, 42, 82); c.fillRect(104, 105, 54, 14);
    c.fillStyle = '#513a2d'; c.fillRect(474, 145, 58, 52); c.fillStyle = '#d9b15e'; c.fillText('军械', 484, 176);
    const isArrow = kind === 'sky-arrow' || kind === 'earth-arrow';
    const isArsenal = kind === 'earth-arsenal';
    const isEarth = kind.startsWith('earth');
    // 云上讯号 / 地脉裂隙
    if (kind === 'side-gate' || kind === 'sky-arrow') {
      c.strokeStyle = 'rgba(235,245,255,.9)'; c.lineWidth = 5; c.beginPath(); c.moveTo(500, 10); c.lineTo(330, 170); c.stroke();
    }
    if (isEarth) {
      c.strokeStyle = '#c978ef'; c.lineWidth = 4 + 5 * ease;
      c.beginPath(); c.moveTo(320, 300); c.lineTo(320 - 48 * ease, 230); c.lineTo(310 + 20 * ease, 190); c.stroke();
      c.beginPath(); c.moveTo(320, 250); c.lineTo(375, 218); c.stroke();
    }
    if (isArrow && p > .38) { c.fillStyle = `rgba(35,30,38,${.5 + .4 * ease})`; c.fillRect(104, 105, 54, 95); c.fillStyle = '#f49a45'; c.beginPath(); c.arc(130, 128, 13 + 12 * ease, 0, Math.PI * 2); c.fill(); }
    if (isArsenal && p > .35) { c.fillStyle = '#f06f3c'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(490 + i * 11, 152 - i * 8, 10 + 10 * ease, 0, Math.PI * 2); c.fill(); } }
    // 通过破口的军列
    if (kind === 'side-gate' || kind === 'earth-assault') {
      const n = Math.floor(5 * ease);
      for (let i = 0; i < n; i++) { const x = kind === 'side-gate' ? 610 - i * 35 - 110 * ease : 305 + i * 18 * ease; const y = 238 - i % 2 * 9; c.fillStyle = kind === 'side-gate' ? '#e7edf6' : '#c879e6'; c.beginPath(); c.arc(x, y, 8, 0, Math.PI * 2); c.fill(); c.fillRect(x - 3, y + 7, 6, 15); }
    }
    if (p < .92 && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(() => draw(nowMs() - start));
  };
  const start = nowMs();
  if (typeof sfx === 'function') {
    if (kind === 'side-gate') sfx('gate-open', 0, 0.55);
    else if (kind === 'sky-arrow') { sfx('arrow-in', 0, 0.48); sfx('facility-break', 620, 0.36); }
    else if (kind === 'earth-arrow') { sfx('soul-clash', 0, 0.5); sfx('facility-break', 620, 0.42); }
    else if (kind === 'earth-arsenal') { sfx('soul-clash', 0, 0.5); sfx('facility-break', 620, 0.45); }
    else { sfx('soul-clash', 0, 0.55); sfx('battle-clash', 620, 0.5); }
  }
  if (typeof requestAnimationFrame !== 'function') { finish(); return; } // 测试桩/极简环境直接结算
  draw(0);
  timer = setTimeout(finish, 1700);
}

/* 旧档/回归入口保留为空函数：独立“每日异闻”已经并入异象结果池。 */
function dailyWorldEvent() { return false; }

/* ---------------- 远程打击（龙骑士狙击 + 投弹手轰炸，2 格，1 AP，无还击） ---------------- */
function rangedStrike(x, y) {
  const p = S.player;
  const hits = [];
  if (p.dragoon > 0) {
    const e = enemiesAt(x, y).reduce((a, b) => (a.size >= b.size ? a : b));
    const d = Math.min(e.size, p.dragoon * 2);
    e.size -= d; S.deadTotal += d;
    hits.push(`龙骑士狙击 -${d}`);
    for (let i = 0; i < Math.min(3, p.dragoon); i++) {
      pushAnim({ kind: 'bolt', multi: true, fx: p.x + 0.5, fy: p.y + 0.5, tx: x + 0.5, ty: y + 0.5,
        lane: i - (Math.min(3, p.dragoon) - 1) / 2, dur: 360, delay: i * 65 });
      if (typeof sfx === 'function') sfx('bolt-shot', i * 65, 0.46);
    }
  }
  if (p.bomber > 0) {
    let total = 0;
    for (const e of enemiesAt(x, y)) {
      const d = Math.min(e.size, p.bomber);
      e.size -= d; S.deadTotal += d; total += d;
    }
    hits.push(`投弹手轰炸 -${total}`);
    const scatter = [[-0.12, 0.06], [0.12, -0.05], [0.02, 0.13]];
    for (let i = 0; i < Math.min(3, p.bomber); i++) {
      pushAnim({ kind: 'bomb', multi: true, volley: true, fx: p.x + 0.5, fy: p.y + 0.5,
        tx: x + 0.5, ty: y + 0.5, scatterX: scatter[i][0], scatterY: scatter[i][1],
        dur: 620, delay: i * 120 });
      // 投弹手飞行 0.6×620ms 落地；采样内的引线约 0.29 秒后起爆，提前 0.29 秒起播。
      if (typeof sfx === 'function') sfx('bomb-volley', 82 + i * 120, 0.5);
    }
  }
  for (const e of S.enemies) {
    if (e.x === x && e.y === y && e.size <= 0)
      rewardSupplyIntercept(e, '远程截断补给车队');
  }
  S.enemies = S.enemies.filter(e => e.size > 0);
  log(`远程打击 (${x},${y})：${hits.join('，')}（远程攻击，敌军无法还击）。`, 'good');
  startAnims();
}

/* ---------------- 宝藏 ---------------- */
/* 分层宝藏池：品质概率白 60% / 蓝 30% / 紫 10%。
 * 连续 3 次白色后，下次至少蓝色；连续 7 次未见紫色后，下次必为紫色。
 * 各层池都覆盖三种品质，少数永久/被动宝物拥有重复保护。 */
const TREASURE_POOL = [
  { key: 'ap',    name: '急急如律令', quality: 'white',  desc: '立即获得 3 行动点' },
  { key: 'wood',  name: '木料包',     quality: 'white',  desc: '木材 +15' },
  { key: 'safe',  name: '镇宅符',     quality: 'white',  desc: `当前中层房间生命永久 +${CONFIG.HOUSE_CHARM_LIFE}（上限 ${CONFIG.LIFE_MAX}）` },
  { key: 'avoid', name: '天道微光',   quality: 'blue',   desc: '1 天内敌军追击路径绕开你' },
  { key: 'backtrack', name: '回溯',   quality: 'purple', desc: '兵败时自动发动：带满编残军坠入地底深渊，免终局一次（被动，无需使用）' },
];
/* 宝藏图标（卡片用） */
const TREASURE_ICO = {
  ap: 'M14 2 4 14h7l-1 8 10-13h-7Z',
  wood: 'M4 12 15 4l5 1 2 5-11 9-6-1Z M4 12l5 1 2 6M9 13l11-8M7 15l1 1',
  freeze: 'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3',
  avoid: 'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',
  safe: 'M2 11 12 3l10 8M5 10v10h14V10M10 20v-6h4v6',
  backtrack: 'M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4M9 7h6',
  ferry: 'M2 16h20l-4 5H6ZM12 3v10H4ZM15 6v7h5Z',
  horn: 'M3 10h5l11-6v16L8 14H3ZM8 10v4l2 6H7l-2-6',
  'portal-lure': 'M4 4h5v10a3 3 0 0 0 6 0V4h5v10a8 8 0 0 1-16 0ZM4 8h5m6 0h5',
  reveal: 'M2 12Q12-2 22 12 12 26 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  oath: 'M12 2 4 5v6q0 6 8 11 8-5 8-11V5ZM8 11l3 3 5-6',
  'rage-down': 'M3 20 18 5M7 16Q4 4 21 3q0 15-14 13ZM12 11h5',
  'win-free': 'M5 22V3q4-2 8 0t7 0v10q-3 2-7 0t-8 0',
  'cloud-sail': 'M4 16a4 4 0 0 1 2-8 6 6 0 0 1 12 1 3.5 3.5 0 0 1 1 7H9M4 20h10',
  'soul-lantern': 'M8 5h8l4 5-4 7H8l-4-7ZM8 2h8M12 17v5M12 5v12',
  'home-flute': 'M3 18 18 3l3 3L6 21ZM12 12l.1.1M9 15l.1.1M15 9l.1.1',
};
function treasureIcon(key) {
  const path = TREASURE_ICO[key] || 'M12 2 3 12l9 10 9-10Z';
  return `<svg class="t-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
}

const TREASURE_UNIQUE = new Set(['backtrack', 'ferry', 'reveal']);
const TREASURE_CONVERT = { white: 3, blue: 6, purple: 10 };

function normalizeTreasurePity() {
  if (!S.treasurePity || typeof S.treasurePity !== 'object')
    S.treasurePity = { blue: 0, purple: 0 };
  S.treasurePity.blue = Math.max(0, Number.isFinite(S.treasurePity.blue) ? Math.floor(S.treasurePity.blue) : 0);
  S.treasurePity.purple = Math.max(0, Number.isFinite(S.treasurePity.purple) ? Math.floor(S.treasurePity.purple) : 0);
  return S.treasurePity;
}

function treasureQuality() {
  const pity = normalizeTreasurePity();
  let quality;
  if (pity.purple >= 7) quality = 'purple';
  else if (pity.blue >= 3) quality = gameRandom() < 0.25 ? 'purple' : 'blue';
  else {
    const roll = gameRandom();
    quality = roll < 0.1 ? 'purple' : roll < 0.4 ? 'blue' : 'white';
  }
  pity.blue = quality === 'white' ? pity.blue + 1 : 0;
  pity.purple = quality === 'purple' ? 0 : pity.purple + 1;
  return quality;
}

function treasureOwned(t) {
  if (!TREASURE_UNIQUE.has(t.key)) return false;
  if (S.treasures.some(o => o && o.key === t.key)) return true;
  if (t.key === 'ferry' && S.upper && S.upper.ferryBoost) return true;
  if (t.key === 'reveal' && S.skyChart) return true;
  return false;
}

function gainTreasure(pool) {
  const quality = treasureQuality();
  const candidates = pool.filter(t => t.quality === quality && !treasureOwned(t));
  if (!candidates.length) {
    if (typeof sfx === 'function') sfx('resource');
    const coins = TREASURE_CONVERT[quality];
    S.gold += coins;
    log(`${quality === 'purple' ? '紫色' : quality === 'blue' ? '蓝色' : '白色'}宝藏已收集或暂无可用物，折算为失落币 +${coins}。`, 'good');
    return null;
  }
  const t = candidates[Math.floor(gameRandom() * candidates.length)];
  if (typeof sfx === 'function') sfx('resource');
  S.treasures.push(t);
  log(`挖到宝藏【${t.name}】（${t.quality === 'purple' ? '紫' : t.quality === 'blue' ? '蓝' : '白'}）：${t.desc}`, 'good');
  return t;
}
function useTreasure(i) {
  if (S.over) return;
  const t = S.treasures[i];
  if (!t) return;
  switch (t.key) {
    case 'backtrack':
      log('【回溯】为被动宝物：兵败时自动发动，无需使用。', 'day');
      render();
      return; // 不消耗
    case 'ap': S.ap += 3; log('使用【急急如律令】，行动点 +3。', 'good'); break;
    case 'wood': { const wg = resBonus(15); S.wood += wg; log(`使用【木料包】，木材 +${wg}。`, 'good'); break; }
    case 'horn':
      if (S.layer === 'lower') { log('【援军号角】只能在中层或上层集结地面军队；宝物未消耗。', 'bad'); render(); return; }
      S.player.sword += 4; S.player.shield += 2;
      log('吹响【援军号角】：4 剑客 + 2 盾兵来投！', 'good');
      break;
    case 'freeze':
      if (S.layer !== 'mid') { log('【霜·冻】只能冻结中层追兵；宝物未消耗。', 'bad'); render(); return; }
      S.freezeTurns += 2; log('使用【霜·冻】，中层追兵将停顿 2 天。', 'good'); break;
    case 'avoid':
      if (S.layer !== 'mid') { log('【天道微光】只能扰乱中层追兵；宝物未消耗。', 'bad'); render(); return; }
      S.avoidTurns += 1; log('使用【天道微光】，明日中层追兵绕开你。', 'good'); break;
    case 'safe': {
      if (S.layer !== 'mid') {
        log('【镇宅符】只能贴在中层房间；宝物未消耗。', 'bad');
        render();
        return;
      }
      const mr = masterRoom(room(S.player.x, S.player.y));
      if (mr.collapsed) {
        log('废墟无法承受【镇宅符】；请先重建房间。宝物未消耗。', 'bad');
        render();
        return;
      }
      if (mr.life >= CONFIG.LIFE_MAX) {
        log('当前房间生命已经达到上限，【镇宅符】未消耗。', 'bad');
        render();
        return;
      }
      const before = mr.life;
      mr.life = Math.min(CONFIG.LIFE_MAX, mr.life + CONFIG.HOUSE_CHARM_LIFE);
      const wasSafe = isSafeRoom(mr);
      updateSafeRoom(mr, false);
      const becameSafe = !wasSafe && isSafeRoom(mr);
      if (isSafeRoom(mr)) markSafeVisit(mr);
      pushFx(S.player.x + 0.5, S.player.y + 0.5, 'heal', `+${mr.life - before}`);
      log(`贴下【镇宅符】：当前房间生命 ${before} → ${mr.life}${becameSafe ? '，已成为安全房' : ''}。`, 'good');
      break;
    }
    case 'ferry':
      if (!S.upper || S.layer !== 'upper') { log('【摆渡人亲和】只能在上层使用；宝物未消耗。', 'bad'); render(); return; }
      S.upper.ferryBoost = true; log('使用【摆渡人亲和】，此后引渡距离 +50%。', 'good'); break;
    case 'portal-lure':
      if (S.upper) { S.upper.lureTurns = 2; log('使用【裂缝吸引】，2 天内追兵被引向裂缝浮岛。', 'good'); }
      else { log('【裂缝吸引】只能在上层使用。', 'bad'); render(); return; }
      break;
    case 'reveal':
      S.skyChart = true;
      if (S.upper) S.upper.revealed = true;
      log('使用【天照之眼】：上层特殊岛永久标记，中层小地图也会标出未探索的资源房与商店。', 'good');
      break;
    case 'cloud-sail':
      if (!S.upper || S.layer !== 'upper') { log('【云隐帆】只能在上层使用；宝物未消耗。', 'bad'); render(); return; }
      S.upper.alert = Math.max(0, (S.upper.alert || 0) - 3);
      S.upper.freeFerryTrips = (S.upper.freeFerryTrips || 0) + 1;
      log('展开【云隐帆】：警戒 -3，下次引渡免费。', 'good');
      break;
    case 'oath':
      if (S.upper) { S.upper.freeFerryTrips = (S.upper.freeFerryTrips || 0) + 2; S.gold += 5; log('旧版【不沉之誓】化作航路契约：免费加速引渡 ×2、失落币 +5。', 'good'); }
      else { log('【不沉之誓】只能在上层立誓。', 'bad'); render(); return; }
      break;
    case 'rage-down':
      if (!S.lower) { log('旧版【怨气缓和】只能在下层使用；宝物未消耗。', 'bad'); render(); return; }
      S.lower.rage = Math.max(0, S.lower.rage - 25); log('使用【怨气缓和】，怨气 -25。', 'good');
      break;
    case 'win-free':
      if (S.lower && S.lower.platforms[S.lower.plat].tribe > 0) {
        S.lower.platforms[S.lower.plat].tribe = 0;
        S.lower.conquered += 10;
        log('使用【兵不血刃符】，当前平台部落直接归顺（+10 部落兵）。', 'good');
      } else { log('【兵不血刃符】只能在下层对当前平台的部落使用；宝物未消耗。', 'bad'); render(); return; }
      break;
    case 'soul-lantern': {
      if (!S.lower || S.layer !== 'lower') { log('【引魂灯】只能在下层使用；宝物未消耗。', 'bad'); render(); return; }
      const before = S.lower.army;
      S.lower.army = Math.min(soulCap(), S.lower.army + 10);
      if (S.lower.army === before) { log('怨魂军团已达本趟上限，【引魂灯】未消耗。', 'bad'); render(); return; }
      log(`点亮【引魂灯】：怨魂 +${S.lower.army - before}。`, 'good');
      break;
    }
    case 'home-flute': {
      if (!S.lower || S.layer !== 'lower') { log('【归乡骨笛】只能在下层使用；宝物未消耗。', 'bad'); render(); return; }
      const before = S.lower.returnBonus || 0;
      if (before >= 0.3) { log('本趟带出率加成已达上限，【归乡骨笛】未消耗。', 'bad'); render(); return; }
      S.lower.returnBonus = Math.min(0.3, before + 0.15);
      log(`吹响【归乡骨笛】：本趟带出率 +${Math.round((S.lower.returnBonus - before) * 100)}%（当前额外 +${Math.round(S.lower.returnBonus * 100)}%）。`, 'good');
      break;
    }
  }
  if (typeof sfx === 'function') sfx('boon');
  S.treasures.splice(i, 1);
  render();
}

function lowerCarryRate(L) {
  return Math.min(1, Math.max(0, 1 - (L.rage || 0) / 100 + Math.max(0, L.returnBonus || 0) + armyMorale() * 0.02));
}

/* ---------------- 层间交接 ---------------- */
function transferArmy(pct) {
  // 玄璜·通衢 Lv1：层间穿梭带兵比例 +10 个百分点
  if (isCmdr('xuan') && S.skills.b >= 1) pct = Math.min(1, pct + 0.1);
  // 裂缝：只能带走 pct 比例的兵力，其余失散
  let lost = 0;
  for (const t of UNIT_TYPES) {
    const keep = Math.floor(S.player[t] * pct);
    lost += keepPlayerUnits(t, keep);
  }
  S.deadTotal += lost;
  if (lost) log(`裂缝湍流撕扯了队伍，${lost} 名士兵失散（仅 ${Math.round(pct * 100)}% 通过）。`, 'bad');
}

function gotoUpper(via, level) {
  ucamReset();   // 换层回中
  if (typeof genUpper !== 'function') { log('上层模块未加载。', 'bad'); return; }
  if (!S.upper) genUpper();
  const U = S.upper;
  if (via === 'crack') transferArmy((level + 1) * 0.2);   // 上行单程税：1/2/3 级携带 40%/60%/80%
  U.entries++;
  U.alert = 0;   // 警戒只针对本次停留；多次上行由中层一次性裂缝数量限制
  refreshSkyEnemies();
  // 落点：裂缝落上层裂缝岛，传送阵落上层传送阵岛；必须是无敌军的岛（防止一落地就被围歼）
  const spots = U.islands.filter(i => i.crack > 0);
  let safe = spots.filter(i => skyEnemiesAt(i.id).length === 0);
  if (!safe.length) safe = U.islands.filter(i => skyEnemiesAt(i.id).length === 0);
  const pool = safe.length ? safe : spots;
  const dest = pool[Math.floor(gameRandom() * pool.length)] || U.islands[0];
  U.playerIsl = dest.id;
  S.layer = 'upper';
  S.midKeyTarget = null;
  if (typeof sfx === 'function') sfx('warp-upper');
  S.selected = null;
  if (typeof tipLayerSync === 'function') tipLayerSync();
  pushAnim({ kind: 'warp', mode: 'crack', dest: 'upper', dur: 1700 });
  const inLesson = typeof scenActive !== 'undefined' && scenActive && !scenActive.finished;
  startAnims();
  log('你穿越裂缝，升上了「天空之城」。', 'day');
  if (typeof tutorialEvent === 'function') tutorialEvent('upper');
  if (typeof tutorialEvent === 'function' && !inLesson) tutorialEvent('watchtower', true);
  if (typeof skyResolveBattles === 'function') skyResolveBattles(); // 落点有敌军立即接战
  buildActionPanel();
}

function gotoMid(via, level, dest) {
  ucamReset();   // 换层回中
  // 回中层不收税：凯旋而归，全兵力带回（失散只发生在上行）
  if (!dest) {
    const spots = S.rooms.filter(r => r.crack > 0 && !r.collapsed);
    let safe = spots.filter(r => enemiesAt(r.x, r.y).length === 0);
    if (!safe.length) safe = S.rooms.filter(r => !r.collapsed && enemiesAt(r.x, r.y).length === 0);
    const pool = safe.length ? safe : spots;
    dest = pool[Math.floor(gameRandom() * pool.length)] || room(S.spawn.x, S.spawn.y);
  }
  S.player.x = dest.x; S.player.y = dest.y;
  S.layer = 'mid';
  S.midKeyTarget = null;
  if (typeof sfx === 'function') sfx('warp-mid');
  S.selected = dest;
  markSafeVisit(dest);
  callRoyalGuard();
  pushAnim({ kind: 'warp', mode: 'crack', dest: 'mid', dur: 1700 });
  startAnims();
  log('你穿越裂缝，降回了「大地之殇」——凯旋不收税，全兵力带回。', 'day');
  resolveRoomBattles();
  buildActionPanel();
}

function enterAbyss() {
  ucamReset();   // 换层回中
  if (S.tunnelsUsed >= 3) { log('暗黑甬道已经彻底关闭（最多进入 3 次）。', 'bad'); return; }
  if (typeof genLower !== 'function') { log('下层模块未加载。', 'bad'); return; }
  S.returnRoom = { x: S.player.x, y: S.player.y };
  S.tunnelsUsed++;
  genLower();
  S.layer = 'lower';
  S.midKeyTarget = null;
  if (typeof sfx === 'function') sfx('warp-abyss');
  S.selected = null;
  if (typeof tipLayerSync === 'function') tipLayerSync();
  pushAnim({ kind: 'warp', mode: 'tunnel', dest: 'lower', dur: 1700 });
  startAnims();
  log(`你踏入暗黑甬道，坠入「地底深渊」。地面时间将流逝 ${S.lower.outsideDays} 天！`, 'day');
  if (typeof tutorialEvent === 'function') tutorialEvent('lower');
  if (typeof tutorialEvent === 'function') tutorialEvent('vein-rumor', true);
  buildActionPanel();
}

/* ---------------- 敌军 AI（中层） ---------------- */
function spawnEnemies() {
  const init = CONFIG.INIT_SWORD + CONFIG.INIT_SHIELD;
  const d = bfsDist(S.spawn.x, S.spawn.y);
  const dOf = (r) => d[idx(r.x, r.y)];
  // 路径距离远不等于物理距离远：迷宫可能把“隔壁墙后”算成四五步。
  // 出生安全圈按曼哈顿距离检查，避免玩家第一次破墙就撞上迷雾里的敌军。
  const outsideSpawnRing = (r) => Math.abs(r.x - S.spawn.x) + Math.abs(r.y - S.spawn.y) > 1;
  const at = (dist) => S.rooms.filter(r => dOf(r) === dist && !r.base && outsideSpawnRing(r));
  let typeBag = shuffledBag(ENEMY_TYPES, gameRandom);
  const rndType = () => {
    if (!typeBag.length) typeBag = shuffledBag(ENEMY_TYPES, gameRandom);
    return typeBag.pop();
  };
  // 开局隔着未探索墙也可能直接遭遇：按真实克制后的有效战力裁剪单队规模，
  // 保证任何一种首批敌军都低于初始我军 90%，而不是只按人数看起来安全。
  const openingRoom = room(S.spawn.x, S.spawn.y);
  const openingSafeSize = (type, wanted) => {
    for (let size = wanted; size > 0; size--) {
      const forecast = previewBattle(size, type, { layer: 'mid', room: openingRoom });
      if (forecast.won && forecast.enemyPower <= forecast.playerPower * CONFIG.OPENING_ENEMY_POWER_RATIO) return size;
    }
    return 1;
  };
  const notSpawn = (r) => !(r.x === S.spawn.x && r.y === S.spawn.y);
  // 近敌：距出生点 4~5 步（取不到放宽到 3~6；初期给玩家留出发育时间）
  let nearPool = at(4).concat(at(5));
  if (!nearPool.length) nearPool = at(3).concat(at(6));
  if (!nearPool.length)
    nearPool = S.rooms.filter(r => !r.base && notSpawn(r) && outsideSpawnRing(r)
      && dOf(r) >= 3 && dOf(r) !== Infinity);
  if (!nearPool.length)
    nearPool = S.rooms.filter(r => !r.base && notSpawn(r) && outsideSpawnRing(r)
      && dOf(r) >= 1 && dOf(r) !== Infinity);
  const near = nearPool[Math.floor(gameRandom() * nearPool.length)];
  const nearType = rndType();
  const ns = openingSafeSize(nearType, Math.round(init * CONFIG.ENEMY_NEAR));
  const used = new Set([idx(near.x, near.y)]);
  S.enemies.push({ id: 1, x: near.x, y: near.y, size: ns, base: ns, guard: false, type: nearType });
  // 远敌：距出生点 ≥6 步（不足则逐级放宽，但永不低于 3 步），不压出生点与大本营
  // 注意：--farMin 曾写在 filter 回调里，每个房间都递减一次，阈值当场崩坏导致全图乱刷（含出生格）
  let farMin = 6;
  let farPool = [];
  while (farPool.length < 4 && farMin >= 3) {
    farPool = S.rooms.filter(r => !r.base && notSpawn(r) && outsideSpawnRing(r)
      && !(r.x === near.x && r.y === near.y)
      && dOf(r) >= farMin && dOf(r) !== Infinity);
    farMin--;
  }
  const takeUnused = () => {
    const candidates = farPool.filter(r => !used.has(idx(r.x, r.y)));
    if (candidates.length) {
      const c = candidates[Math.floor(gameRandom() * candidates.length)];
      farPool.splice(farPool.indexOf(c), 1);
      return c;
    }
    const fallback = S.rooms.filter(r => !r.base && notSpawn(r) && outsideSpawnRing(r)
      && !used.has(idx(r.x, r.y)) && dOf(r) !== Infinity);
    return fallback[Math.floor(gameRandom() * fallback.length)];
  };
  for (let i = 0; i < 4; i++) {
    const c = takeUnused();
    if (!c) break;
    used.add(idx(c.x, c.y));
    const type = rndType();
    const wanted = i === 2 ? CONFIG.SCOUT_SIZE : i === 3 ? CONFIG.BLOCKER_SIZE : Math.round(init * CONFIG.ENEMY_FAR);
    const size = openingSafeSize(type, wanted);
    const role = i === 2 ? 'scout' : i === 3 ? 'blocker' : undefined;
    S.enemies.push({ id: i + 2, x: c.x, y: c.y, size, base: size, guard: false, type, role });
  }
  const standing = Math.round(init * CONFIG.GARRISON) + (FORTS[S.fort]?.standing || 0);
  S.war = { standing, report: { x: S.spawn.x, y: S.spawn.y, day: 1 }, posts: [] };
  S.garrison = standing + CONFIG.ROYAL_DETACHMENT * 3;
  S.garrisonType = 'shield'; // 大本营驻军为长枪守军
}
/* 炸弹消耗驻军的下限：随日期上浮（第 10 天后每天 +2）——靠弹药磨军的窗口有限，后期要真打 */
function garrisonFloor() { return 30 + 2 * Math.max(0, S.day - 10); }

/* 大本营守军逐次适应轰炸：10 / 6 / 4 / 2 / 1...；仅实际伤到驻军才累计。 */
function siegeBombDamage() {
  const seq = [10, 6, 4, 2];
  return seq[S.siegeBombHits || 0] || 1;
}

/* 炸弹只轰开朝向投掷者的那面金墙；该面已有破口时不会自动改炸另一面。 */
function siegeBombWallFrom(px, py, bx, by) {
  const dx = px - bx, dy = py - by;
  let wx = bx, wy = by;
  if (Math.abs(dx) >= Math.abs(dy)) wx += dx >= 0 ? 1 : -1;
  else wy += dy >= 0 ? 1 : -1;
  if (!inMap(wx, wy)) return null;
  return { key: edgeKey(bx, by, wx, wy), x: wx, y: wy };
}

/* 敌军破营前，留守弩手先发动最后一轮伏击；若全歼来敌，营寨与弩手均保住。 */
function assaultCamp(e, cr) {
  const g = cr.garrisonXbow || 0;
  if (g > 0) {
    const dmg = Math.min(e.size, g * 2);
    e.size -= dmg; S.deadTotal += dmg;
    if (S.layer === 'mid') {
      pushAnim({ kind: 'volley-out', wx: cr.x + 0.5, wy: cr.y + 0.5,
        tx: e.x + 0.5, ty: e.y + 0.5, n: Math.min(8, g), dur: 600 });
      if (typeof sfx === 'function') { sfx('arrow-volley', 0, 0.5); sfx('arrow-hit', 320, 0.34); }
      startAnims();
    }
    if (e.size <= 0 && e.royal) rewardSupplyIntercept(e);
    if (e.size <= 0) {
      log(`哨营 (${cr.x},${cr.y}) 破营伏击歼敌 ${dmg} 人，来敌覆灭——营寨与 ${g} 名弩手得以保全！`, 'good');
      return false;
    }
    log(`哨营 (${cr.x},${cr.y}) 破营伏击歼敌 ${dmg} 人，但未能阻止敌军冲入。`, 'good');
  }
  cr.camp = false;
  delete cr.relay;
  if (g > 0) {
    S.deadTotal += g; cr.garrisonXbow = 0;
    log(`敌军 #${e.id} 花了一天攻破营寨——留守的 ${g} 名弩手全员殉职（计入下层兵源）。`, 'bad');
  } else log(`敌军 #${e.id} 花了一天攻破你在 (${cr.x},${cr.y}) 的营寨。`, 'bad');
  if (S.layer === 'mid') {
    pushFx(cr.x + 0.5, cr.y + 0.5, 'camp-fall', '', 820);
    if (typeof sfx === 'function') sfx('break', g > 0 ? 180 : 0, 0.44);
  }
  recordOffscreenStructureLoss(cr.x, cr.y, g > 0 ? 'sentry' : 'camp');
  return true;
}

function requestAirSupport() {
  const u = S.upper;
  if (!u?.airSupport) return;
  const dist = bfsDist(S.player.x, S.player.y);
  const choices = S.enemies.filter(e => !e.guard && e.role !== 'supply' && e.pinnedDay !== S.day
    && situationEnemyVisible(e, dist)).map(e => ({
    t: `阻击 #${e.id} · ${TYPE_CN[e.type]} ${e.size}人 (${e.x},${e.y})`,
    cb() {
      if (S.over || S.layer !== 'mid' || S.upper !== u || !u.airSupport || !S.enemies.includes(e)) return;
      e.pinnedDay = S.day;
      u.airSupport = false;
      log(`空援封路，追兵 #${e.id} 今夜停步。`, 'good');
      render();
    },
  }));
  choices.push({
    t: S.siegeArrowDisabled ? '箭楼已停火' : '总攻时压制箭雨 20%',
    disabled: S.siegeArrowDisabled || u.coverVolley,
    cb() {
      if (S.over || S.layer !== 'mid' || S.upper !== u || !u.airSupport || S.siegeArrowDisabled) return;
      u.airSupport = false;
      u.coverVolley = true;
      log('空援已就位，登城时箭雨降低 20%。', 'good');
      render();
    },
  }, { t: '取消', cb() { render(); } });
  showTravelEvent('ambush', '空中支援', '阻击一支可见追兵一夜，或掩护登城。只能选一次。', null, choices);
}

function enemyStopped(e) {
  return e.pinnedDay === S.day || e.stoppedDay === S.day;
}
function nextEnemyRoom(e, d, occupied) {
  const here = d[idx(e.x, e.y)];
  if (!Number.isFinite(here) || !here) return null;
  let best = null, distance = here;
  for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
    if (!room(e.x, e.y).edges[dir]) continue;
    const nx = e.x + dx, ny = e.y + dy;
    if (!inMap(nx, ny) || room(nx, ny).collapsed) continue;
    const nd = d[idx(nx, ny)];
    if (nd < distance || (nd === distance && best && occupied?.has(best) && !occupied.has(room(nx, ny)))) {
      best = room(nx, ny); distance = nd;
    }
  }
  return best;
}

/* 敌军向目标移动一天（营寨拦截、守卫不动）；被墙堵死的最强一支破墙（每日至多一支） */
function enemyStep(e, d, occupied) {
  if (enemyStopped(e)) return 2;
  const next = nextEnemyRoom(e, d, occupied);
  if (!next) return false;
  if (S.safeShelterTonight && playerGroup().includes(next)) return 2;
  if (!e.returning && e.role === 'sweeper' && (next.camp || (S.day >= 15 && next.safeActive))) {
    investPost(e, next);
    return 2;
  }
  if (next.camp) {
    assaultCamp(e, next);
    e.stoppedDay = S.day;
    return 2;   // 2 = 被工事阻停（不可急行军）
  }
  e.x = next.x; e.y = next.y;
  occupied?.add(next);
  // 敌军进入隔断帘幕的房间：红光闪烁
  if (room(e.x, e.y).partition && S.layer === 'mid') pushFx(e.x + 0.5, e.y + 0.5, 'part-red', '', 450);
  return 1;   // 1 = 实际移动（可急行军）；2 = 被工事阻停；false = 未动
}
// 断路时先沿可走的通路靠近隔断。只能拆相邻工事，不能隔房施工。
function breachTarget(e, d) {
  if (Number.isFinite(d[idx(e.x, e.y)])) return null;
  for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
    const nx = e.x + dx, ny = e.y + dy;
    if (!inMap(nx, ny) || room(nx, ny).collapsed || room(e.x, e.y).edges[dir]) continue;
    if (!Number.isFinite(d[idx(nx, ny)]) || S.goldWalls[edgeKey(e.x, e.y, nx, ny)]) continue;
    return room(nx, ny);
  }
  return null;
}
const WAR_PHASES = [
  { day: 1, name: '王城戒严', hint: '城郊三格内挖宝多得6木；第8天禁卫出城' },
  { day: 8, name: '出城清剿', role: 'sweeper', hint: '清剿队调查营地，击败禁卫可缴获攻城槌' },
  { day: 15, name: '外围争夺', role: 'patrol', hint: '禁卫巡防辎道，堵截队抢占入口；上层可查军情，下层聚廊减1行动' },
  { day: 22, name: '王城孤立', role: 'blocker', hint: '禁卫封锁出口，孤军可归降；双门开放' },
  { day: 29, name: '战争末期', hint: '不再安排新批次补给；第32天起最近两队加速' },
];
function warPhase() { return WAR_PHASES.findLast(p => S.day >= p.day); }
function deployRoyalGuard() {
  const phase = warPhase();
  if (!S.war || S.day !== phase.day) return;
  log(phase.name + '：' + phase.hint, 'day');
  if (!phase.role) return;
  const size = Math.min(CONFIG.ROYAL_DETACHMENT, S.garrison - S.war.standing);
  if (size <= 0) return;
  const dist = bfsDist(S.spawn.x, S.spawn.y);
  const occupied = playerGroup();
  const pool = S.rooms.filter(r => !r.collapsed && !r.base && !r.camp && !occupied.includes(r)
    && gridGap(r, S.basePos) <= 2 && Number.isFinite(dist[idx(r.x, r.y)]));
  const distance = r => Math.abs(r.x - S.basePos.x) + Math.abs(r.y - S.basePos.y);
  const post = pool.sort((a, b) => distance(a) - distance(b))[0];
  if (!post) return;
  S.garrison -= size;
  S.enemies.push({ id: 10000 + S.day, x: post.x, y: post.y, size, base: size, type: 'shield', role: phase.role, royal: true });
  log(`王城外调 ${size} 名禁卫至 (${post.x},${post.y})，城内剩 ${S.garrison} 人。`, 'day');
}

function gridGap(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function updateFieldIntel(p, present) {
  const war = S.war;
  if (!war) return;
  const sight = present ? bfsDist(p.x, p.y) : null;
  let spotted = false;
  for (const e of S.enemies) {
    if (e.guard || e.role === 'supply' || enemyStopped(e) || !e.size) continue;
    const scout = e.role === 'scout';
    if (present && sight[idx(e.x, e.y)] <= (scout ? CONFIG.SCOUT_SIGHT : CONFIG.PATROL_SIGHT)) spotted = true;
    if (!scout && e.role !== 'sweeper') continue;
    for (const r of S.rooms) {
      if ((!r.camp && !r.safeActive) || r.collapsed || gridGap(e, r) > (scout ? 3 : 2)) continue;
      const id = idx(r.x, r.y);
      if (!war.posts.includes(id)) war.posts.push(id);
    }
  }
  if (spotted) {
    const last = war.report;
    war.report = { x: p.x, y: p.y, day: S.day, dx: Math.sign(p.x - last.x), dy: Math.sign(p.y - last.y) };
  }
}
function searchPoint(e, report) {
  const age = S.day - report.day;
  if (age < CONFIG.INTEL_DAYS && gridGap(e, report)) return report;
  const around = S.rooms.filter(r => !r.collapsed && !r.base && gridGap(r, report) <= 3 && gridGap(r, report) > 0);
  return around[(e.id + Math.floor(age / 2)) % around.length] || report;
}
function interceptionPost(e, report) {
  if (e.post && !S.rooms[e.post.id].collapsed && S.day < e.post.until) return S.rooms[e.post.id];
  const previous = e.post?.id;
  const from = bfsDist(report.x, report.y), own = bfsDistEnemy(e.x, e.y);
  let best, score = -Infinity;
  for (const r of S.rooms) {
    const id = idx(r.x, r.y), d = from[id];
    if (id === previous || r.base || r.collapsed || !d || d > 6 || !Number.isFinite(own[id])) continue;
    const exit = r.tunnel || (r.crack && !r.crackUsed);
    const forward = (r.x - report.x) * (report.dx || 0) + (r.y - report.y) * (report.dy || 0);
    const weight = (exit ? (S.day >= 15 ? 10 : 3) : 0) + Math.min(4, forward) + Object.values(r.edges).filter(Boolean).length
      - Math.abs(d - 3) - own[id] * 0.6;
    if (weight > score) { best = r; score = weight; }
  }
  if (best) e.post = { id: idx(best.x, best.y), until: S.day + own[idx(best.x, best.y)] + 2 };
  return best || report;
}
function sweepPost(e) {
  let post;
  for (const id of S.war.posts) {
    const r = S.rooms[id];
    if (r && !r.collapsed && (r.camp || (S.day >= 15 && r.safeActive)) && (!post || gridGap(e, r) < gridGap(e, post))) post = r;
  }
  return post;
}
function investPost(e, r) {
  const id = idx(r.x, r.y);
  if (e.invest !== id) {
    e.invest = id;
    log(`禁卫围住 (${r.x},${r.y})，下一夜攻打。可回防或撤出弩手。`, 'bad');
  } else {
    delete e.invest;
    if (r.camp) assaultCamp(e, r);
    else if (r.safeActive) {
      damageRoom(r, Math.max(0, masterRoom(r).life - CONFIG.SAFE_BREAK_LIFE), '（清剿整备据点）');
      log(`禁卫拆除了 (${r.x},${r.y}) 的据点防御。`, 'bad');
    }
  }
  e.stoppedDay = S.day;
}
function recruitStragglers() {
  if (!S.war || S.day < 22 || !isSupplyStarving()) return;
  const d = bfsDist(S.player.x, S.player.y);
  const unit = S.enemies.find(e => !e.guard && !e.role && e.size <= 10 && d[idx(e.x, e.y)] === 1
    && !S.enemies.some(other => other !== e && gridGap(e, other) <= 3));
  if (!unit || armyTotal() + unit.size > roomCap(room(S.player.x, S.player.y))) return;
  S.enemies = S.enemies.filter(e => e !== unit);
  S.player.sword += unit.size;
  log(`断粮孤军 #${unit.id} 放下武器，${unit.size} 人加入剑客。`, 'good');
}
function fieldOrder(e, goal, alarm) {
  if (!S.war || alarm) return goal;
  if (e.role === 'sweeper') {
    const post = sweepPost(e);
    if (post) return post;
  }
  if (e.role === 'patrol') {
    const cart = S.enemies.find(c => c.role === 'supply' && c.heavy);
    if (cart) return cart.gate && supplyGateOpen(cart) ? cart.gate : cart;
  }
  if (e.role === 'blocker') {
    if (S.retreat) return S.retreat;
    return interceptionPost(e, S.war.report);
  }
  return searchPoint(e, S.war.report);
}

function pursuitGoal(p, present) {
  if (present && S.retreat) {
    if (S.relayAlarm) return gateAt(S.relayAlarm) || S.retreat;
    return retreatGates().find(g => gridGap(g, p) <= 3) || p;
  }
  return p;
}
// 王城金墙不供野外部队通行，抵达任一城门外格即交接。
function returnRoad() {
  const roads = [];
  for (const [dx, dy] of Object.values(DIRS)) {
    const x = S.basePos.x + dx, y = S.basePos.y + dy;
    if (inMap(x, y) && !room(x, y).collapsed) roads.push(bfsDistEnemy(x, y));
  }
  const d = new Array(S.rooms.length).fill(Infinity);
  for (const road of roads) for (let i = 0; i < d.length; i++) d[i] = Math.min(d[i], road[i]);
  return d;
}
function callRoyalGuard() {
  if (S.layer !== 'mid' || !S.war || S.war.recalled || gridGap(S.player, S.basePos) > CONFIG.BASE_ALARM) return;
  const guards = S.enemies.filter(e => e.royal && e.size > 0);
  if (!guards.length) return;
  const d = returnRoad(), distance = e => d[idx(e.x, e.y)];
  guards.sort((a, b) => distance(a) - distance(b) || gridGap(a, S.basePos) - gridGap(b, S.basePos));
  const e = guards[0];
  S.war.recalled = true;
  e.returning = true;
  delete e.post; delete e.invest;
  const eta = Number.isFinite(distance(e)) ? '预计 ' + Math.max(1, Math.ceil(distance(e) / CONFIG.RETURN_STEPS)) + ' 夜抵达' : '归路被阻';
  log(`王城烽火：禁卫 #${e.id}（${e.size}人）回防，${eta}。`, 'bad');
}
function marchRoyalGuard(e) {
  const d = returnRoad();
  const steps = CONFIG.RETURN_STEPS - (e.slowDay === S.day ? 1 : 0);
  if (!Number.isFinite(d[idx(e.x, e.y)])) {
    const door = breachTarget(e, d);
    if (door) {
      const key = edgeKey(e.x, e.y, door.x, door.y);
      setEdge(e.x, e.y, door.x, door.y, true);
      S.brokenEdges.add(key); S.wallSalvage[key] = 0;
      damageRoom(room(e.x, e.y), CONFIG.BREAK_LIFE, '（禁卫回防破门）');
      log('回防禁卫耗费一夜破门。', 'bad');
    }
    return;
  }
  for (let i = 0; i < steps && d[idx(e.x, e.y)] > 0; i++) {
    if (enemyStep(e, d) !== 1) return;
    if (S.layer === 'mid' && playerGroup().includes(room(e.x, e.y))) return;
  }
  if (d[idx(e.x, e.y)] !== 0 || !e.size) return;
  const joined = Math.min(e.size, CONFIG.GARRISON_CAP - S.garrison);
  S.garrison += joined;
  S.enemies = S.enemies.filter(other => other !== e);
  log(`回防禁卫入城，驻军 +${joined}（现 ${S.garrison}/${CONFIG.GARRISON_CAP}）。`, 'bad');
}
function campRoutes() {
  return S.rooms.filter(c => c.camp && !c.collapsed).map(c => ({
    c, d: bfsDistEnemy(c.x, c.y),
    r: S.rooms.some(q => q.crack > 0 && Math.abs(q.x - c.x) + Math.abs(q.y - c.y) <= 3)
      ? Math.round(CONFIG.CAMP_LURE_R * 1.5) : CONFIG.CAMP_LURE_R,
  }));
}
function lureTarget(e, camps) {
  if (e.role === 'scout' || e.role === 'blocker' || e.royal) return null;
  let target = null, best = Infinity;
  for (const ci of camps) {
    const dist = ci.d[idx(e.x, e.y)];
    if (ci.c.camp && dist <= ci.r && dist < best) { target = ci; best = dist; }
  }
  return target;
}
function supplyBreach(e, d) {
  if (e.loading || e.heavyDelay || Number.isFinite(d[idx(e.x, e.y)])) return null;
  const loose = bfsDist(e.muster.x, e.muster.y);
  const next = nextEnemyRoom(e, loose);
  if (next) return { next, loose };
  const door = breachTarget(e, d);
  if (door) return { door };
  // 多重封门：选择靠近集结点的非金墙。
  const here = Math.abs(e.x - e.muster.x) + Math.abs(e.y - e.muster.y);
  for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
    const x = e.x + dx, y = e.y + dy;
    if (!inMap(x, y) || room(x, y).collapsed || room(e.x, e.y).edges[dir] || S.goldWalls[edgeKey(e.x, e.y, x, y)]) continue;
    if (Math.abs(x - e.muster.x) + Math.abs(y - e.muster.y) < here) return { door: room(x, y) };
  }
  return null;
}
function enemyIntent(e, goal, d, camps) {
  if (enemyStopped(e) || S.freezeTurns > 0 || S.avoidTurns > 0) return '停步';
  if (e.guard) return '守卫';
  if (e.role === 'supply') return e.loading || e.heavyDelay ? '整备' : '运粮';
  const dist = d[idx(e.x, e.y)];
  if (e.returning) return '回防王城';
  if (e.invest != null) return '围攻工事';
  if (e.role === 'sweeper') return sweepPost(e) ? '清剿工事' : '搜索营地';
  if (e.role === 'patrol') return '巡防辎道';
  if (e.role === 'blocker' && S.war && goal === S.player) return S.retreat ? '封锁密道' : '抢占路口';
  if (e.role === 'blocker' && dist <= CONFIG.BLOCKER_HOLD) return '驻守堵截';
  if (e.role === 'scout' && Number.isFinite(dist)) return dist <= 2 ? '报点' : '尾随';
  if (e.slowDay === S.day) return '受哨营压制，少走一步';
  const lure = lureTarget(e, camps);
  if (lure) return `扑营 (${lure.c.x},${lure.c.y})`;
  const door = breachTarget(e, d);
  if (door) return `拟破门至 (${door.x},${door.y})`;
  if (!Number.isFinite(dist)) {
    const next = nextEnemyRoom(e, bfsDist(goal.x, goal.y));
    return next?.partition ? '拟拆隔断' : next ? '逼近隔断' : '受阻';
  }
  if (goal === S.retreat || goal === S.altRetreat) return '封撤退点';
  if (S.war && S.day - S.war.report.day >= CONFIG.INTEL_DAYS && dist > CONFIG.PATROL_SIGHT) return '搜索旧位置';
  return '追击';
}
function campWarnings(enemyDist) {
  if (!S.rooms.some(c => c.camp) && !S.constructedWalls.size && !S.enemies.some(e => e.invest != null)) return '';
  const goal = pursuitGoal(S.player, true);
  const camps = goal === S.player ? campRoutes() : [];
  const d = goal === S.player ? enemyDist : bfsDistEnemy(goal.x, goal.y);
  const warnings = [];
  for (const e of S.enemies) {
    if (e.guard || e.size <= 0) continue;
    const watched = e.invest != null || campInRange(e, CONFIG.CAMP_WATCH);
    const supply = e.role === 'supply';
    const door = supply ? supplyBreach(e, bfsDistEnemy(e.muster.x, e.muster.y))?.door : breachTarget(e, d);
    if (!watched && !(door && S.constructedWalls.has(edgeKey(e.x, e.y, door.x, door.y)))) continue;
    const intent = supply && door && !S.freezeTurns && !S.avoidTurns ? '拟破门至 (' + door.x + ',' + door.y + ')' : enemyIntent(e, goal, d, camps);
    if (watched || intent.startsWith('拟破门')) warnings.push(`#${e.id} (${e.x},${e.y}) ${intent}`);
  }
  return warnings.join('；');
}
function moveHunters(goal, alarm) {
  const camps = alarm ? [] : campRoutes(), routes = new Map(), occupied = new Set();
  let worker, obstacle;
  for (const e of S.enemies) {
    if (e.guard || e.returning || e.role === 'supply' || enemyStopped(e) || !e.size) continue;
    const target = fieldOrder(e, goal, alarm);
    const { x: tx, y: ty } = target, key = idx(tx, ty);
    if (!routes.has(key)) routes.set(key, bfsDistEnemy(tx, ty));
    const d = routes.get(key), distance = d[idx(e.x, e.y)];
    if (e.invest != null && e.invest !== key) delete e.invest;
    if (!distance) {
      if (e.role === 'sweeper' && (target.camp || target.safeActive)) investPost(e, target);
      continue;
    }
    const slow = e.slowDay === S.day;
    if (e.role === 'scout' && Number.isFinite(distance)) {
      if (S.war && !alarm && distance === 1 && !slow && S.layer === 'mid' && armyTotal() > e.size * 2) {
        const here = room(e.x, e.y);
        const exit = Object.entries(DIRS).find(([dir, [dx, dy]]) => here.edges[dir]
          && d[idx(e.x + dx, e.y + dy)] === 2 && !room(e.x + dx, e.y + dy).camp);
        if (exit) { e.x += exit[1][0]; e.y += exit[1][1]; continue; }
      }
      for (let step = 0; step < (slow ? 1 : 2); step++) {
        if (d[idx(e.x, e.y)] <= 1 || enemyStep(e, d) !== 1) break;
      }
      continue;
    }
    if (!S.war && e.role === 'blocker' && distance <= CONFIG.BLOCKER_HOLD) continue;
    const lure = lureTarget(e, camps);
    const march = !lure && Number.isFinite(distance) && e.role !== 'blocker' && (distance > 7 || S.scoutMark);
    if (slow && !march) continue;
    if (lure) {
      if (lure.c.x === e.x && lure.c.y === e.y) {
        assaultCamp(e, lure.c);
        e.stoppedDay = S.day;
      } else enemyStep(e, lure.d);
      continue;
    }
    if (!Number.isFinite(distance)) {
      const door = breachTarget(e, d);
      let target = door;
      if (!door) {
        const loose = bfsDist(tx, ty);
        target = nextEnemyRoom(e, loose);
        if (!target) continue;
        if (!target.partition) { enemyStep(e, loose); continue; }
      }
      e.stoppedDay = S.day;
      if (!worker || worker.size < e.size) { worker = e; obstacle = { target, door }; }
      continue;
    }
    if (enemyStep(e, d, occupied) === 1 && march && !slow) enemyStep(e, d, occupied);
  }
  if (!worker) return;
  const { target, door } = obstacle;
  if (door) {
    const { x, y } = worker, key = edgeKey(x, y, door.x, door.y);
    setEdge(x, y, door.x, door.y, true);
    S.brokenEdges.add(key);
    S.wallSalvage[key] = 0;
    log(`追兵 #${worker.id} 用一夜破开 (${x},${y}) 通往 (${door.x},${door.y}) 的门。`, 'bad');
    damageRoom(room(x, y), CONFIG.BREAK_LIFE, '（敌军破墙）');
  } else {
    target.partition = null;
    if (S.layer === 'mid') pushFx(target.x + 0.5, target.y + 0.5, 'boom', '', 600);
    recordOffscreenStructureLoss(target.x, target.y, 'bridge');
    log(`追兵 #${worker.id} 用一夜拆除 (${target.x},${target.y}) 的隔断。`, 'bad');
  }
}

function enemyPhase(options) {
  options = options || {};
  const playerPresent = options.playerPresent !== false;
  const p = S.player;
  const pursuitTarget = options.pursuitTarget || p;

  if (S.freezeTurns > 0) {
    S.freezeTurns--;
    log(`【霜·冻】生效，敌军全员停顿（剩 ${S.freezeTurns} 天）。`);
    return;
  }
  if (playerPresent && S.safeShelterTonight && S.layer === 'mid')
    log('整备据点封锁入口：追兵仍在外部行军，但无法闯入你所在的房间。');
  if (S.avoidTurns > 0) {
    S.avoidTurns--;
    log('【天道微光】生效，敌军的追击绕开了你。');
    return;
  }

  // 撤离警报：玩家进入撤退点 3 格范围，全军改向撤退点封堵
  const goal = pursuitGoal(pursuitTarget, playerPresent);
  const { x: tx, y: ty } = goal;
  if (playerPresent) {
    const alarm = goal !== pursuitTarget;
    if (alarm && !S.retreatAlarm) log('撤离警报：追兵正向撤退点封堵！', 'bad');
    if (!alarm && S.retreatAlarm) log('你离开了撤退点范围，撤离警报解除。');
    S.retreatAlarm = alarm;
    S.relayAlarm = null;
    callRoyalGuard();
  }
  if (playerPresent) recruitStragglers();
  updateFieldIntel(pursuitTarget, playerPresent);
  moveHunters(goal, goal !== pursuitTarget);
  const returning = S.enemies.find(e => e.returning);
  if (returning && !enemyStopped(returning)) marchRoyalGuard(returning);

  // 哨营箭雨：每座哨营每晚集中射击一支最近的敌军；同一敌军不会被多座哨营叠射。
  const sentryTargets = new Set();
  const sentries = S.rooms.filter(c => c.camp && !c.collapsed && (c.garrisonXbow || 0) > 0)
    .sort((a, b) => (b.garrisonXbow || 0) - (a.garrisonXbow || 0));
  for (const c of sentries) {
    const foes = S.enemies.filter(e => e.size > 0 && !sentryTargets.has(e.id)
      && Math.abs(e.x - c.x) + Math.abs(e.y - c.y) <= CONFIG.SENTRY_RANGE)
      .sort((a, b) => (Math.abs(a.x - c.x) + Math.abs(a.y - c.y))
        - (Math.abs(b.x - c.x) + Math.abs(b.y - c.y)) || b.size - a.size);
    if (!foes.length) continue;
    const e = foes[0], dmg = Math.min(e.size, c.garrisonXbow);
    e.size -= dmg; S.deadTotal += dmg; sentryTargets.add(e.id);
    if (e.size > 0 && !e.guard) {
      if (e.role === 'supply' && e.slowDay === S.day) e.slowAgain = true;
      else e.slowDay = S.day + 1;
    }
    if (S.layer === 'mid') {
      pushAnim({ kind: 'volley-out', wx: c.x + 0.5, wy: c.y + 0.5,
        tx: e.x + 0.5, ty: e.y + 0.5, n: Math.min(8, c.garrisonXbow), dur: 600 });
      if (typeof sfx === 'function') { sfx('arrow-volley', 0, 0.45); sfx('arrow-hit', 320, 0.32); }
      startAnims();
    }
    log(`哨营 (${c.x},${c.y}) 集中射击敌军 #${e.id}：歼敌 ${dmg} 人${e.size && !e.guard ? '，明日少走一步' : ''}。`, 'good');
    if (e.size <= 0) rewardSupplyIntercept(e, '哨营截断补给车队');
  }
  S.enemies = S.enemies.filter(e => e.size > 0);

  // 补给队押运：每日向王城辎重点赶 2 步；普通封门只能拖它一夜，
  // 车队会强拆最近的绕行墙。只有公开的「辎道关口」工程才能直接取消整批增援。
  for (const e of [...S.enemies]) {
    if (e.role !== 'supply' || e.size <= 0 || !S.enemies.includes(e)) continue;
    const steps = CONFIG.SUPPLY_STEPS - (e.slowDay === S.day ? 1 : 0);
    if (e.slowAgain) { e.slowDay = S.day + 1; delete e.slowAgain; }
    if ((e.heavyDelay || 0) > 0 && !(e.x === e.muster.x && e.y === e.muster.y)) {
      e.heavyDelay = 0;
      log('同波重载车队被截，普通车队今夜停顿；护卫与增援仍在途中。', 'day');
      continue;
    }
    if ((e.loading || 0) > 0) {
      e.loading--;
      log(`重载车队 #${e.id} 正在边境加固辎重，今夜尚未启程。`, 'day');
      continue;
    }
    const dS = bfsDistEnemy(e.muster.x, e.muster.y);
    for (let st = 0; st < steps; st++) {
      if (e.x === e.muster.x && e.y === e.muster.y) break;
      if (dS[idx(e.x, e.y)] === Infinity) {
        const route = supplyBreach(e, dS);
        if (route?.next) {
          if (route.next.partition) {
            if (st === 0) {
              route.next.partition = null;
              recordOffscreenStructureLoss(route.next.x, route.next.y, 'bridge');
              log('补给工兵耗费一夜拆除了隔断。', 'bad');
            }
            break;
          }
          if (enemyStep(e, route.loose) !== 1) break;
          continue;
        }
        if (route?.door && st === 0) {
          const { x, y } = route.door;
          const breach = { x, y, key: edgeKey(e.x, e.y, x, y) };
          setEdge(e.x, e.y, breach.x, breach.y, true);
          S.brokenEdges.add(breach.key);
          if (S.wallSalvage) S.wallSalvage[breach.key] = 0;
          damageRoom(room(e.x, e.y), CONFIG.BREAK_LIFE, '（车队工兵破门）');
          log(`补给车队的工兵拆开了 (${e.x},${e.y}) 的封门，正在绕行辎道。`, 'bad');
        }
        break;
      }
      if (enemyStep(e, dS) !== 1) break;
    }
    if (e.size <= 0) {
      rewardSupplyIntercept(e, '哨营截断补给车队');
      S.enemies = S.enemies.filter(x => x !== e);
      continue;
    }
    if (e.x === e.muster.x && e.y === e.muster.y) {
      S.garrison = Math.min(CONFIG.GARRISON_CAP, S.garrison + e.cargo);
      S.supplyArrived = (S.supplyArrived || 0) + 1;
      S.supplyArrivedDay = S.day;
      if (isSupplyStarving()) log('王城断粮中止：新的补给已经进入大本营；再截一支车队可恢复断粮。', 'bad');
      S.supplyStarveActive = false;
      // 押运护卫卸货后离开王城，避免把同一批人重复计入驻军。
      S.enemies = S.enemies.filter(x => x !== e);
      log(`补给车队抵达王城辎重点：大本营增援 +${e.cargo}（现 ${S.garrison}/${CONFIG.GARRISON_CAP}）。`, 'bad');
    }
  }

  // 斥候报点：有斥候尾随至 2 格内 → 明日全体追兵急行军
  S.scoutMark = playerPresent && S.enemies.some(e => e.role === 'scout' && e.pinnedDay !== S.day
    && bfsDistEnemy(p.x, p.y)[idx(e.x, e.y)] <= 2);
  if (S.scoutMark) log('你瞥见斥候的灰影——它点亮烽火报信：明日追兵将全体加急！', 'bad');

  // 天罗地网（第 32 天起）：最近的两支追兵每日再行动一次
  if (S.day >= 32) {
    const nearest = S.enemies.filter(e => !e.guard && !e.returning && e.role !== 'supply')
      .sort((a, b) => (Math.abs(a.x - tx) + Math.abs(a.y - ty)) - (Math.abs(b.x - tx) + Math.abs(b.y - ty)));
    if (nearest.length) {
      for (const e of nearest.slice(0, 2)) {
        const target = fieldOrder(e, goal, goal !== pursuitTarget);
        const d = bfsDistEnemy(target.x, target.y);
        if (e.role === 'scout' && d[idx(e.x, e.y)] <= 1) continue;
        enemyStep(e, d);
      }
    }
  }

  if (!playerPresent || S.layer !== 'mid') return; // 玩家不在中层，不发生遭遇战
  // 大房间是一个整体：敌军进入组内任何一格即追上你（与 resolveRoomBattles 口径一致）
  const grpP = playerGroup();
  const caught = S.safeShelterTonight ? [] : S.enemies.filter(e => grpP.some(c => c.x === e.x && c.y === e.y));
  for (const e of caught) {
    if (S.over) return;
    if (e.size <= 0 || !S.enemies.includes(e)) continue;
    // 金蝉 Lv2：每日 1 次被追上时自动脱战——闪到相邻无敌军的开敞房间
    if (isCmdr('bai') && S.skills.b >= 2 && !S.escapeUsed) {
      const opts = [];
      for (const [, [dx, dy]] of Object.entries(DIRS)) {
        const nx = p.x + dx, ny = p.y + dy;
        if (inMap(nx, ny) && !room(nx, ny).collapsed && edgeOpen(p.x, p.y, nx, ny)
          && !enemiesAt(nx, ny).length) opts.push([nx, ny]);
      }
      if (opts.length) {
        S.escapeUsed = true;
        const [nx, ny] = opts[Math.floor(gameRandom() * opts.length)];
        p.x = nx; p.y = ny; S.selected = room(nx, ny);
        log(`【金蝉·脱战】敌军 #${e.id} 扑了个空——你已闪至 (${nx},${ny})！`, 'day');
        return;   // 今日脱战已用，其余追兵失去目标
      }
    }
    log(`敌军 #${e.id}（${TYPE_CN[e.type]}）追上了你！`, 'bad');
    if (typeof tutorialEvent === 'function') tutorialEvent('caught');
    if (!battle(e.size, `追兵 #${e.id}（${TYPE_CN[e.type]}）`, e.type, true)) return;
    S.enemies = S.enemies.filter(x => x !== e);
    if (e.role === 'supply' || e.royal) rewardSupplyIntercept(e, '缴获补给车队');
    bomberSplash(caught.filter(other => other !== e && S.enemies.includes(other)));
    for (const other of caught) if (other.size <= 0 && S.enemies.includes(other))
      rewardSupplyIntercept(other, '投弹手截断补给车队');
    S.enemies = S.enemies.filter(other => other.size > 0);
  }
}

/* ---------------- 回合 / 天数 ---------------- */
function retreatMarker() { return S.retreat || S.retreatPlan || null; }
function retreatGates() {
  const first = retreatMarker();
  return first ? (S.altRetreat ? [first, S.altRetreat] : [first]) : [];
}
function gateAt(r) { return retreatGates().find(g => !gridGap(g, r)); }
function nearestGate(p) {
  const first = retreatMarker();
  if (!first || !S.altRetreat) return first;
  const d = marchDistances(p);
  const a = d[idx(first.x, first.y)], b = d[idx(S.altRetreat.x, S.altRetreat.y)];
  return b < a || (a === b && gridGap(p, S.altRetreat) < gridGap(p, first)) ? S.altRetreat : first;
}
// 合并房内移动免费，不能把同一大房间的另一端当作三步外的落点。
function marchDistances(start) {
  const d = Array(S.rooms.length).fill(Infinity), queue = [room(start.x, start.y)];
  d[idx(start.x, start.y)] = 0;
  for (let i = 0; i < queue.length; i++) {
    const r = queue[i];
    for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
      const x = r.x + dx, y = r.y + dy;
      if (!r.edges[dir] || !inMap(x, y)) continue;
      const next = room(x, y);
      if (next.collapsed || next.base) continue;
      const cost = d[idx(r.x, r.y)] + (masterRoom(next) === masterRoom(r) ? 0 : 1);
      if (cost >= d[idx(x, y)]) continue;
      d[idx(x, y)] = cost;
      queue.push(next);
    }
  }
  return d;
}
function relayCamp() { return S.rooms.find(r => r.relay && r.camp && !r.collapsed); }
let relayPreview = null;
function relayPlan() {
  const gate = nearestGate(S.player);
  const d = marchDistances(gate), occupied = new Set(S.enemies.filter(e => e.size > 0).map(e => masterRoom(room(e.x, e.y))));
  const other = retreatGates().find(g => g !== gate);
  const alt = other && marchDistances(other);
  for (let steps = 3; steps <= 5; steps++) {
    const cells = S.rooms.filter((r, i) => d[i] === steps && (!alt || alt[i] >= 3)
      && !occupied.has(masterRoom(r)) && masterRoom(r) !== masterRoom(room(S.player.x, S.player.y)));
    if (cells.length) return { gate, steps, cells };
  }
  return null;
}
function useRelay(target) {
  const camp = relayCamp();
  if (!camp || !playerGroup().includes(camp) || !S.retreat || S.day < CONFIG.RETREAT_DAY || S.relayUsed) return;
  const plan = relayPlan();
  if (!plan || !plan.cells.includes(target) || !spend(1)) { log('落点不可用，未消耗接应。', 'bad'); return; }
  delete camp.relay;
  S.relayUsed = true;
  S.pendingCell = null;
  S.player.x = target.x; S.player.y = target.y; S.selected = target;
  S.relayAlarm = plan.gate;
  S.retreatAlarm = true;
  log(`接应成功，距撤离门 (${plan.gate.x},${plan.gate.y}) 还有 ${plan.steps} 步。撤离警报已触发。`, 'day');
  ucamReset();
  finishMidMove(target.x, target.y);
}
function chooseRetreatPoint(exclude) {
  const ds = bfsDist(S.spawn.x, S.spawn.y);
  const reachable = S.rooms.filter(rm => !rm.collapsed && !rm.base && Number.isFinite(ds[idx(rm.x, rm.y)])
    && (!exclude || masterRoom(rm) !== masterRoom(room(exclude.x, exclude.y))));
  // 常规地图走严格候选；极端墙型可能没有同时满足“离出生≥6、离王城≥4”的格子。
  // 撤退时间线不能因此失效，故逐级放宽距离但绝不落到塌房、王城或不可达格。
  const farFromBase = (rm) => !S.basePos
    || Math.abs(rm.x - S.basePos.x) + Math.abs(rm.y - S.basePos.y) >= 4;
  const preferred = reachable.filter(rm => farFromBase(rm) && ds[idx(rm.x, rm.y)] >= 6);
  const medium = reachable.filter(rm => farFromBase(rm) && ds[idx(rm.x, rm.y)] >= 4);
  const pool = preferred.length ? preferred : (medium.length ? medium : reachable);
  if (exclude && reachable.length) {
    const choices = reachable.filter(farFromBase);
    return (choices.length ? choices : reachable).reduce((a, b) => gridGap(a, exclude) >= gridGap(b, exclude) ? a : b);
  }
  return pool.length ? pool[Math.floor(gameRandom() * pool.length)] : null;
}

function updateRetreatTimeline() {
  if (S.day < CONFIG.RETREAT_WARN) return;
  const opened = S.day >= CONFIG.RETREAT_DAY;
  const usable = g => g && inMap(g.x, g.y) && !room(g.x, g.y).collapsed;
  const old = retreatMarker();
  const first = usable(old) ? old : chooseRetreatPoint(S.altRetreat) || chooseRetreatPoint();
  if (!first) return;
  const second = usable(S.altRetreat) && gridGap(first, S.altRetreat) ? S.altRetreat : chooseRetreatPoint(first);
  const changed = first !== old || second !== S.altRetreat || opened !== !!S.retreat;
  if (!changed) return;
  S.altRetreat = second ? { x: second.x, y: second.y } : null;
  S.retreat = opened ? { x: first.x, y: first.y } : null;
  S.retreatPlan = opened ? null : { x: first.x, y: first.y, opensDay: CONFIG.RETREAT_DAY };
  const places = retreatGates().map(g => `(${g.x},${g.y})`).join('、');
  log(`撤离门 ${places}${opened ? ' 已开放，靠近三格内会惊动追兵。' : ' 已标出，第 ' + CONFIG.RETREAT_DAY + ' 天开放。'}`, 'day');
}

function endDay(options) {
  options = options || {};
  if (S.pendingCell === 'relay') S.pendingCell = null;
  const worldOnly = options.worldOnly === true;
  if (S.over) return;
  if (!worldOnly) {
    if (typeof scenGateAction === 'function' && !scenGateAction('endday')) return;   // 教学引导闸门
    S.midKeyTarget = null;
    recordRunStat('layerDays', S.layer);
    if (typeof sfx === 'function') sfx('day');

    // 上/下层走各自的日结
    if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].endDay) {
      UI[S.layer].endDay();
      render();
      return;
    }
  }

  const p = S.player;
  const r = room(p.x, p.y);

  if (!worldOnly) {
    // 超编驻扎：第一次点「结束这一天」仅警示（按钮变红待命），再点才确认
    const ocNow = armyTotal() - roomCap(r);
    if (ocNow > 0 && !S.enddayArm) {
      S.enddayArm = true;
      const sp = groupStandPoint(masterRoom(r));
      pushFx(sp.x, sp.y, 'no-ap', `超编 ${ocNow} 人！`, 900);
      log(`超编 ${ocNow} 人驻扎——明日房间将压损生命 ${Math.ceil(ocNow / 3)}${roomTier(masterRoom(r).life) === 3 ? '，并有士兵连夜逃散' : ''}。再点一次「结束这一天」确认驻扎。`, 'bad');
      render();
      return;
    }
    S.enddayArm = false;

    // 当日只要进入过整备据点，日结就逐间收费；离开再回来不能逃维护费。
    chargeSafeVisits(r);

    // 天恩·信标：只在玩家亲自在中层度日时衰减。
    if (S.beaconDays > 0) {
      S.beaconDays--;
      if (!S.beaconDays) log('信标的狼烟熄灭了——追兵重新隐入迷雾。', 'day');
    }

    // 超载驻扎：玩家在中层过夜时，超编才会压损房间并导致逃散。
    const overCap = armyTotal() - roomCap(r);
    if (overCap > 0 && !r.collapsed) {
      const dmg = Math.ceil(overCap / 3);
      damageRoom(r, dmg, '（超载驻扎）');
      log(`驻军超编 ${overCap} 人，房间不堪重压，生命 -${dmg}。`, 'bad');
      const tier = roomTier(masterRoom(r).life);
      const desert = Math.ceil(overCap * (tier === 3 ? 0.5 : 0.25) * (1 - armyMorale() * 0.1));
      let n = desert;
      while (n-- > 0 && armyTotal() > 0) {
        const t = UNIT_TYPES.reduce((a, b) => (S.player[a] >= S.player[b] ? a : b));
        S.deadTotal += removePlayerUnits(t, 1).count;
      }
      log(`${tier === 3 ? '危房不堪重负' : '住不下的士兵风餐露宿'}，${desert} 名士兵连夜逃散（计入战死）。`, 'bad');
    }
  }

  const enemyPosBefore = {};
  for (const e of S.enemies) enemyPosBefore[e.id] = [e.x, e.y];
  // 教学课的“结束这一天”必须等敌军阶段完成后再推进：否则下一步生成的教学追兵
  // 会在同一轮被 enemyPhase 追到玩家脚下并自动接战，导致教学停在 3/4 却看不到目标。
  const deferScenarioEndday = !worldOnly && typeof scenActive !== 'undefined' && !!scenActive;
  if (!worldOnly && !deferScenarioEndday && typeof tutorialEvent === 'function') tutorialEvent('endday');
  enemyPhase(worldOnly ? { playerPresent: false, pursuitTarget: options.pursuitTarget || p } : null);
  if (!worldOnly && deferScenarioEndday && !S.over && typeof tutorialEvent === 'function') tutorialEvent('endday');
  S.safeShelterTonight = false;
  if (!worldOnly) {
    for (const e of S.enemies) {
      const b = enemyPosBefore[e.id];
      if (b && (b[0] !== e.x || b[1] !== e.y))
        pushAnim({ kind: 'walk-enemy', id: e.id, fx: b[0], fy: b[1], x: e.x, y: e.y, dur: 500 });
    }
    startAnims();
  }
  if (S.over) { if (!worldOnly) render(); return false; }

  // 蹂躏：追兵驻扎的房间每日磨损（敌占区逐渐破败）
  for (const e of S.enemies) {
    if (e.guard) continue;
    const er = room(e.x, e.y);
    if (!er.base && !er.collapsed) {
      damageRoom(er, 2, '（敌军蹂躏）');
      if (er.collapsed) noise(er.x, er.y, `轰鸣—— (${er.x},${er.y}) 的房屋被追兵蹂躏致塌`, 'collapse');
    }
  }

  // 原定第 7/14/21/28 天入境；旧波未清时保留下批，清空后每夜最多补发一批。
  const waveIdx = S.supplyNextWave;
  if (waveIdx < CONFIG.SUPPLY_DAYS.length && S.day >= CONFIG.SUPPLY_DAYS[waveIdx]
    && !S.enemies.some(e => e.role === 'supply')) {
    const baseAdj = S.rooms.filter(rm => !rm.collapsed && !rm.base
      && Math.abs(rm.x - S.basePos.x) + Math.abs(rm.y - S.basePos.y) === 1);
    const musterPool = baseAdj.length ? baseAdj : S.rooms.filter(rm => !rm.collapsed && !rm.base);
    const edgePool = S.rooms.filter(rm => !rm.collapsed && !rm.base
      && (rm.x === 0 || rm.y === 0 || rm.x === CONFIG.W - 1 || rm.y === CONFIG.H - 1));
    const used = new Set();
    const wave = CONFIG.SUPPLY_WAVES[waveIdx] || [];
    const waveTypes = shuffledBag(ENEMY_TYPES, gameRandom);   // 同批两路车队护卫不使用同一兵种
    let spawned = 0;
    wave.forEach((spec, wi) => {
      if (!musterPool.length) return;
      const heavy = wi === wave.length - 1;
      const candidates = edgePool.filter(rm => !used.has(rm.id || idx(rm.x, rm.y)));
      const muster = musterPool[(waveIdx + wi) % musterPool.length];
      // 重载车队固定从到集结点辎道最长的边境入场：既保证能布置一个公平的关口，
      // 也避免最强车队恰好刷在王城门口，让玩家来不及决策或顺手白拿。
      const from = heavy
        ? candidates.slice().sort((a, b) => supplyRouteCells(b, muster).length - supplyRouteCells(a, muster).length)[0]
          || edgePool[wi % Math.max(1, edgePool.length)] || musterPool[0]
        : candidates[0]
          || edgePool[wi % Math.max(1, edgePool.length)] || musterPool[0];
      if (!from || !muster) return;
      used.add(from.id || idx(from.x, from.y));
      const guard = spec.guard + Math.min(8, (S.supplyDenied || 0) * 2);
      // 每波只给高价值的第二支车队一处关口；选址优先够远且能赶上，
      // 让断供是地形与时机奖励，而不是两支车都能顺手按掉的免费按钮。
      // 重载车队入境后整备一夜；关口选址把这一天计入玩家的公平赶路窗口。
      const gate = heavy ? (chooseSupplyGate(from, muster, 1) || chooseSupplyGateFallback(from, muster)) : null;
      const loading = heavy ? Math.max(1, gate ? gate.loadingDays : 1) : 0;
      S.enemies.push({ id: 50 + S.day * 10 + wi, x: from.x, y: from.y, size: guard, base: guard,
                       guard: false, type: waveTypes.pop(),
                       role: 'supply', heavy, loading, waveId: waveIdx,
                       muster: { x: muster.x, y: muster.y }, cargo: spec.cargo, gate });
      spawned++;
      const side = from.x === 0 ? '西侧' : from.x === CONFIG.W - 1 ? '东侧' : from.y === 0 ? '北侧' : '南侧';
      const cartName = heavy ? '重载车队' : '普通车队';
      log(`【动静】${side}边境出现${cartName}：护卫 ${guard} 人，运送 ${spec.cargo} 人增援，正前往王城辎重点${heavy ? `；重载加固需 ${loading} 夜` : ''}。`, 'bad');
      noise(from.x, from.y, `${cartName}入境：护卫 ${guard}、增援 ${spec.cargo}`, 'horn');
      if (gate) log(`【辎道】这支重载车队对应橙色关口 (${gate.x},${gate.y})：赶到该房可花 1 建设点截断并固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材；错过车队经过后关口失效。`, 'day');
      else if (heavy) log('【辎道】重载车队的转运路线异常短促，本波没有可争夺的关口。', 'day');
    });
    if (spawned) {
      S.supplyNextWave = waveIdx + 1;
      if (!worldOnly && typeof tutorialEvent === 'function') tutorialEvent('supply-sight', true);
    }
  }
  const hunters = S.enemies.filter(e => !e.guard && !e.returning && e.role !== 'supply');
  if (S.day >= 14 && hunters.length) {
    const w = hunters.reduce((a, b) => (a.size <= b.size ? a : b));
    const cap = w.base * 3;   // 整补封顶 3 倍（防无限滚雪球）
    if (w.size >= cap) { log('追兵整补已达极限，无法再扩张。'); }
    else {
      w.size = Math.min(Math.round(w.size * 1.2), cap);
      log(`追兵完成整补：最弱的一支恢复至 ${w.size} 人（上限 ${cap}）。`, 'bad');
    }
  }

  // 断粮无固定期限；同夜实际入城的补给优先于任何截获，边境新车队不算抵达。
  if (S.supplyArrivedDay === S.day) {
    if (isSupplyStarving()) log('王城断粮中止：新的补给已经进入大本营；再截一支车队可恢复断粮。', 'bad');
    S.supplyStarveActive = false;
  } else if (isSupplyStarving()) {
    S.supplyStarveNights = (S.supplyStarveNights || 0) + 1;
    if (S.garrison > CONFIG.STARVE_FLOOR) {
      const before = S.garrison;
      S.garrison = Math.max(CONFIG.STARVE_FLOOR, S.garrison - hungerLoss());
      log(`王城断粮：驻军逃散 ${before - S.garrison} 人（现 ${S.garrison}）；${supplyStarvationText()}${S.garrison === CONFIG.STARVE_FLOOR ? '，已达断粮减员下限' : ''}。`, 'good');
    } else {
      log(`王城断粮：${supplyStarvationText()}；驻军不高于 ${CONFIG.STARVE_FLOOR} 人，断粮不再减员。`, 'good');
    }
  }

  rebuildRooms();

  S.day++;
  deployRoyalGuard();
  dailyRefresh();
  beginSafeDay();

  // 安全房长驻税：免费驻扎 SAFE_FREE_DAYS 天，此后每日行动点税递增（从次日 AP 预扣）；
  // 税额 ≥ 次日 AP（行动点耗尽）→ 强制撤回“来时房间”
  if (!worldOnly && !S.over && S.layer === 'mid' && isSafeRoom(room(p.x, p.y))) {
    const apTax = Math.max(0, (S.safeStreak || 0) - CONFIG.SAFE_FREE_DAYS);
    if (apTax > 0) {
      if (apTax < S.ap) {
        S.ap -= apTax;
        log(`安全房长驻：维持庇护消耗行动点 -${apTax}（连续驻扎第 ${S.safeStreak} 天，税额逐日递增）。`, 'bad');
      } else {
        const f = S.safeFrom && inMap(S.safeFrom.x, S.safeFrom.y) && !room(S.safeFrom.x, S.safeFrom.y).collapsed ? S.safeFrom : null;
        if (f) {
          p.x = f.x; p.y = f.y; S.selected = room(f.x, f.y);
          log(`行动点耗尽，无力维持长驻——军队撤回 (${f.x},${f.y})。安全房的庇护到头了。`, 'bad');
        } else {
          S.ap = 0;
          log(`行动点耗尽，无力维持长驻——但来时路已断，只能硬撑（本日行动点清零）。`, 'bad');
        }
        S.safeStreak = 0;
      }
    }
  }

  log(`—— 第 ${S.day} 天 ——`, 'day');

  updateRetreatTimeline();
  if (!worldOnly) {
    if (typeof storyStep === 'function') storyStep('mid', 'day');
    render();
  }
  return true;
}

/* 上层日结和下层离开共用中层世界时间线；离场期间不结算玩家驻扎或遭遇战。 */
function advanceMidWorldNight(pursuitTarget) {
  return endDay({ worldOnly: true, pursuitTarget });
}

/* ---------------- 胜负 ---------------- */
function victory(title, text) { endGame(title, text, true); }
function defeat(title, text) {
  // 持有【回溯】时：上/中层失败不终局——消耗回溯坠入下层，兵力重置为满编初始
  if (!S.over && (S.layer === 'mid' || S.layer === 'upper') && typeof genLower === 'function') {
    const i = S.treasures.findIndex(t => t.key === 'backtrack');
    if (i >= 0) {
      S.treasures.splice(i, 1);
      S.player.sword = CONFIG.INIT_SWORD; S.player.shield = CONFIG.INIT_SHIELD;
      S.player.dragoon = 0; S.player.bomber = 0;
      log(`【回溯】发动！${title}之际时空倒转——你带着满编残军坠入「地底深渊」。`, 'day');
      if (S.layer === 'upper') S.layer = 'mid';
      S.returnRoom = { x: S.player.x, y: S.player.y };
      genLower();
      S.layer = 'lower';
      S.selected = null;
      buildActionPanel();
      render();
      return;
    }
  }
  endGame(title, text, false);
}
function endGame(title, text, win) {
  if (S.over) return;
  recordRunStat('outcomes', win ? `胜利·${title}` : `失败·${title}`);
  S.over = true;
  $('#overlay-title').textContent = title;
  $('#overlay-title').style.color = win ? '#b3814d' : '#b04030';
  const echo = typeof storyEpilogue === 'function' ? storyEpilogue() : '';
  $('#overlay-text').textContent = text + (echo ? `\n\n${echo}` : '');
  const box = $('#overlay-box');
  if (box) {
    box.classList.remove('win', 'lose');
    void box.offsetWidth;
    box.classList.add(win ? 'win' : 'lose');
  }
  $('#overlay').classList.remove('hidden');
  if (typeof sfx === 'function') sfx(win ? 'ending-win' : 'ending-loss', 0, 0.42);
  if (typeof svClearSave === 'function') svClearSave();   // 终局清档：旧档作废，重新开始即新局
}

/* =====================================================================
 * Canvas 2.5D 渲染核心（斜轴投影，三层共用）
 * ===================================================================== */
const PROJ_DX = 0.15, PROJ_DY = 0.6;
// 小屏缩放时，前墙也要变矮，否则会把整支队伍挡住。
function wallHeight() { return Math.min(26, T * 0.17); }
const WALL_T = 0.14;
let cv = null, ctx = null;
let T = 100, OX = 0, OY = 0, VW = 1200, VH = 600;
const mapView = { x: 0, y: 0, w: VW, h: VH };
// 2D 画布在 4K/高 DPR 屏上会按像素数平方膨胀。上限保住文字与图形清晰度，也避免单帧分配百余 MB。
const CANVAS_PIXEL_BUDGET = 8_000_000;
let canvasRenderScale = 1;

/* ---------------- 动画框架（rAF 主循环） ----------------
 * anims 元素：
 *  {kind:'walk-player'|'walk-enemy', id?, fx, fy, x, y, start, dur} 单位移动
 *  {kind:'bolt', fx, fy, tx, ty, lane, start, dur}   龙骑士贯射（高速直线 + 命中火花）
 *  {kind:'bomb', fx, fy, tx, ty, volley?, start, dur} 投弹手炸弹（散布弧线 + 爆炸）
 */
const anims = [];
let animRunning = false;
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
function pushAnim(a) {
  if (typeof requestAnimationFrame !== 'function') return;   // 无 rAF 环境（测试桩）跳过动画
  // 常规同类动画仍顶掉旧帧；齐射显式标记 multi，允许多发并存。
  if (!a.multi) {
    for (let i = anims.length - 1; i >= 0; i--)
      if (anims[i].kind === a.kind && anims[i].id === a.id) anims.splice(i, 1);
  }
  a.start = nowMs() + (a.delay || 0);
  anims.push(a);
}
function startAnims() {
  if (animRunning || typeof requestAnimationFrame !== 'function') return;
  animRunning = true;
  requestAnimationFrame(animLoop);
}
function animLoop() {
  const now = nowMs();
  try {
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i];
      // 进度关键点触发（如炸弹落地瞬间引爆）
      if (a.onAt && !a.didAt && now - a.start >= a.dur * (a.at || 0.85)) { a.didAt = true; a.onAt(); }
      if (now - a.start >= a.dur) { anims.splice(i, 1); if (a.onDone) a.onDone(); }
    }
    drawMap();
  } catch (e) {
    // 单帧渲染异常不中断动画管线：否则 rAF 链断裂、animRunning 卡死，
    // 后续所有动画（含引渡/移动的镜头跟随）将永久失效
  }
  if (anims.length) requestAnimationFrame(animLoop);
  else animRunning = false;
}
/* 正在升起中的墙（分房先走后墙）：静态墙体暂不绘制，由升墙动画代劳
 * （不做独立抑制集——绘制时直接查动画列表，动画被顶掉/结束即自动恢复） */
/* 单位移动动画的坐标偏移（世界单位） */
function walkOffset(a) {
  const t = Math.min(1, Math.max(0, (nowMs() - a.start) / a.dur));
  const e = t * (2 - t);   // easeOut
  return [(a.fx - a.x) * (1 - e), (a.fy - a.y) * (1 - e)];
}
/* 通用行动反馈动画：style 决定样式
 * train/heal/recruit/dig/coin/boom/purify/dissipate/energy/shield */
function pushFx(wx, wy, style, text, dur) {
  pushAnim({ kind: 'fx', wx, wy, style, text, dur: dur || 600 });
  startAnims();
}
/* 墙体动画专用：wall-build 木板升起 / wall-break 碎裂坍塌（房间边中点，附带边两端格坐标） */
function pushWallAnim(x1, y1, x2, y2, kind, dur) {
  pushAnim({ kind, wx: (x1 + x2 + 1) / 2, wy: (y1 + y2 + 1) / 2, x1, y1, x2, y2, dur: dur || 620 });
  startAnims();
}
// 音轨首个撞击在 420 ms。这里仅延迟旧墙的绘制，结算、存档和通行仍即时。
const RAM_HIT_MS = 420;
function animateRamStrike(r, x, y, key, hp) {
  const breach = hp === 1;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animated = !reduced && typeof requestAnimationFrame === 'function';
  const notice = typeof ramPreviewStep === 'function' ? ramPreviewStep() : null;
  if (typeof sfx === 'function') sfx(breach ? 'ram-breach' : 'ram-crack');
  if (!animated) { notice?.(); return; }
  pushAnim({ kind: 'ram-strike', key, hp, breach, fx: r.x + .5, fy: r.y + .5,
    dx: x - r.x, dy: y - r.y, dur: breach ? 1500 : 1050, onDone: notice });
  startAnims();
}
function shownGoldHp(key) {
  const hp = S.goldWalls[key];
  for (const a of anims) {
    if (a.kind === 'ram-strike' && a.key === key && nowMs() - a.start < RAM_HIT_MS) return a.hp;
  }
  return hp;
}
function drawRamStrike(a, elapsed) {
  if (S.layer !== 'mid') return;
  const progress = Math.min(1, elapsed / RAM_HIT_MS);
  const impact = Math.max(0, elapsed - RAM_HIT_MS) / 1000;
  const sway = progress < .34 ? -.13 * Math.sin(progress / .34 * Math.PI / 2)
    : -.13 + .48 * ((progress - .34) / .66) ** 2;
  const front = sway - .15 * (1 - Math.exp(-impact * 9));
  const u = Math.max(.45, Math.min(1.6, T / 100));
  const cross = (long, side, height = 0) => {
    const q = proj(a.fx + a.dx * long - a.dy * side, a.fy + a.dy * long + a.dx * side);
    q[1] -= height * u;
    return q;
  };
  ctx.save();
  const fade = Math.max(0, 1 - Math.max(0, impact - .15) / (a.breach ? .62 : .48));
  if (fade > 0) {
    ctx.globalAlpha = fade;
    const rear = front - .57;
    const hull = (lo, hi, half, z, color) => poly([cross(lo,-half,z), cross(hi,-half,z),
      cross(hi,half,z), cross(lo,half,z)], color, '#37291d', u);
    hull(rear, front, .14, 1, 'rgba(69,46,28,.32)');
    for (const l of [front - .13, rear + .1]) {
      for (const side of [-.15,.15]) {
        const [x,y] = cross(l,side,5);
        ctx.fillStyle = '#36291f'; ctx.strokeStyle = '#99785b'; ctx.lineWidth = 1.6*u;
        ctx.beginPath(); ctx.ellipse(x,y,5*u,6*u,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
      }
    }
    poly([cross(rear,.12,5),cross(front,.12,5),cross(front,.12,17),cross(rear,.12,17)],
      '#61402c', '#37291d', u);
    hull(rear, front, .12, 17, '#b58150');
    poly([cross(rear,-.05,18),cross(front+.13,-.05,18),cross(front+.13,-.05,29),cross(rear,-.05,29)],
      '#583627', '#39271e', u);
    hull(rear, front+.13, .055, 29, '#ce9a62');
    hull(front+.037, front+.14, .07, 30, '#d9b478');
    poly([cross(front+.14,-.07,18),cross(front+.14,.07,18),cross(front+.14,.07,30),cross(front+.14,-.07,30)],
      '#82644b', '#4d3929', u);
    // 撞击瞬间的斜向火花，帮助把视线引向受击墙面。
    if (elapsed < RAM_HIT_MS + 130) {
      const k = Math.min(1, (elapsed - RAM_HIT_MS) / 130);
      ctx.strokeStyle = `rgba(255,239,190,${.85 * (1-k)})`;
      ctx.lineWidth = 2*u;
      for (let i = 0; i < 6; i++) {
        const p0 = cross(front + .02 + (i%2)*.05, -.22 + i*.088, 19);
        const p1 = cross(front - .12 - (i%3)*.05, -.3 + i*.12, 19 + 9 + i*3);
        ctx.beginPath(); ctx.moveTo(p0[0],p0[1]); ctx.lineTo(p1[0],p1[1]); ctx.stroke();
      }
    }
  }
  if (elapsed >= RAM_HIT_MS) {
    const [sx,sy] = cross(.5,0);
    const p = impact, q = Math.min(1, p / (a.breach ? 1.08 : .56));
    // 撞击闪光与扩散尘环
    ctx.globalAlpha = Math.max(0, 1 - p * 9);
    ctx.fillStyle = '#fff1bd';
    ctx.beginPath();
    ctx.ellipse(sx, sy - 17*u, (10 + p*120)*u, (8 + p*58)*u, 0, 0, Math.PI*2); ctx.fill();
    ctx.globalAlpha = Math.max(0, 1 - p * (a.breach ? 1.1 : 2.2));
    ctx.strokeStyle = '#f2cf74'; ctx.lineWidth = (a.breach ? 4 : 2.5)*u;
    ctx.beginPath();
    ctx.ellipse(sx, sy - 12*u, (5 + p*95)*u, (2 + p*42)*u, 0, 0, Math.PI*2); ctx.stroke();
    const colors = ['#8d602d','#b58336','#dfb55a','#f5da86','#6b4724'];
    // 大块金墙碎砖：沿法线翻飞并落地；裂纹只落少量碎屑。
    const big = a.breach ? 10 : 0;
    for (let i = 0; i < big; i++) {
      const side0 = ((i * 37) % 9 - 4) * .075;
      const vs = ((i * 13) % 7 - 3) * .12;
      const vf = .34 + ((i * 5) % 6) * .075;
      const z0 = 4 + ((i * 17) % 24);
      const vz = 38 + ((i * 11) % 5) * 11;
      const side = side0 + vs * p;
      const long = Math.max(.16, .5 - vf * p);
      const z = Math.max(0, z0 + vz * p - 175 * p * p);
      const [x,y] = cross(long, side, z);
      const sz = (6 + (i % 4) * 2.1) * u;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - q);
      ctx.translate(x, y); ctx.rotate((i%2 ? 1 : -1) * p * (2.4 + (i%3)*.7));
      ctx.fillStyle = colors[i % colors.length];
      ctx.strokeStyle = '#4b3218'; ctx.lineWidth = .7*u;
      ctx.beginPath();
      ctx.moveTo(-sz*.55, -sz*.34); ctx.lineTo(sz*.32, -sz*.5);
      ctx.lineTo(sz*.58, sz*.12); ctx.lineTo(sz*.12, sz*.48);
      ctx.lineTo(-sz*.48, sz*.28); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < (a.breach ? 22 : 8); i++) {
      const side = (((i * 7) % 19) - 9) / 23 + p * (((i % 5) - 2) * .2);
      const long = .5 - p * (.16 + (i % 4) * .11);
      const z = Math.max(0, 2 + p * (55 + (i%6)*12) - 150 * p * p);
      const [x,y] = cross(long, side, z);
      ctx.globalAlpha = Math.max(0, 1 - q*1.3);
      ctx.fillStyle = colors[i % colors.length];
      const sz = (1.8 + i % 4) * u;
      ctx.fillRect(x, y, sz, sz*.62);
    }
    ctx.fillStyle = '#d8b17a';
    for (let i = 0; i < (a.breach ? 11 : 5); i++) {
      const side = (i - 5) * .045;
      const long = .38 - p * (i%3) * .045;
      const [x,y] = cross(long, side, 8 + p*17);
      ctx.globalAlpha = .27 * Math.min(1,p*12) * Math.max(0,1-p*1.28);
      ctx.beginPath();
      ctx.ellipse(x,y,(7+p*42)*u,(5+p*22)*u,0,0,Math.PI*2); ctx.fill();
    }
    // 先锋剪影只作破口反馈，不移动主力或触发交战。
    if (a.breach && p > .27) for (let i = 0; i < 3; i++) {
      const march = Math.min(1, Math.max(0, (p-.27-i*.07)/.49));
      if (!march) continue;
      ctx.globalAlpha = Math.min(1,march*7) * Math.max(0,1 - Math.max(0,march-.78)*5);
      const [x,y] = cross(.55+march*.43,(i-1)*.1,Math.abs(Math.sin(march*18))*2.8);
      drawSoldier(x,y,.62*u, i === 1 ? 'shield' : 'sword');
    }
  }
  ctx.restore();
}
/* ---------------- 战斗表现队列 ----------------
 * 结算先行、演出回放。不同战斗按时间排队；音效与撞击帧对齐，不阻塞输入或存档。
 * 这里只读取战斗结果与战前快照，不修改任何伤害、兵力或行动点。 */
function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function battleDisplayTypes(units) {
  const out = UNIT_TYPES.filter(t => (units[t] || 0) > 0).slice(0, 5);
  for (const t of UNIT_TYPES) {
    if (out.length >= 6) break;
    if ((units[t] || 0) > 0) out.push(t);
  }
  return out.length ? out.slice(0, 6) : ['sword'];
}
function combatQueueDelay(dur) {
  if (typeof requestAnimationFrame !== 'function') return 0;
  const now = nowMs();
  let delay = 0;
  for (const a of anims) {
    if (!['clash', 'soulclash', 'siege-skirmish', 'volley', 'volley-out'].includes(a.kind)) continue;
    // 只把仍在播放或已经排队的战斗算进队列，避免历史动画拖慢下一次交锋。
    const end = a.start + a.dur + 70;
    if (end > now && end - now > delay) delay = end - now;
  }
  return Math.min(delay, 2200);
}
function pushCombatClash(opts) {
  const layer = opts.layer || S.layer;
  const won = !!opts.won;
  const dur = won ? 900 : 1040;
  const impactName = layer === 'lower' ? 'soul-clash' : 'battle-clash';
  const outcomeName = layer === 'lower' ? (won ? 'soul-win' : 'soul-loss')
    : won ? 'battle-win' : opts.escaped ? 'battle-retreat' : 'battle-loss';
  if (typeof requestAnimationFrame !== 'function' || prefersReducedMotion() || opts.wx === undefined) {
    if (typeof sfx === 'function') {
      sfx(impactName, 0, 0.52);
      sfx(outcomeName, 170, 0.5);
    }
    return;
  }
  const delay = combatQueueDelay(dur);
  pushAnim({ kind: 'clash', multi: true, ...opts, layer, won, dur, delay });
  const hit = delay + Math.round(dur * 0.36);
  if (typeof sfx === 'function') {
    sfx(impactName, hit, layer === 'lower' ? 0.58 : 0.55);
    sfx(outcomeName, hit + 210, 0.54);
  }
  startAnims();
}
function pushSoulClash(opts) {
  const won = !!opts.won;
  const dur = won ? 820 : 980;
  if (typeof requestAnimationFrame !== 'function' || prefersReducedMotion()) {
    if (typeof sfx === 'function') {
      sfx('soul-clash', 0, 0.56);
      sfx(won ? 'soul-win' : 'soul-loss', 190, 0.52);
    }
    return;
  }
  const delay = combatQueueDelay(dur);
  pushAnim({ kind: 'soulclash', multi: true, ...opts, won, layer: 'lower', dur, delay });
  const hit = delay + Math.round(dur * 0.45);
  if (typeof sfx === 'function') {
    sfx('soul-clash', hit, 0.56);
    sfx(won ? 'soul-win' : 'soul-loss', hit + 190, 0.52);
  }
  startAnims();
}
function pushSiegeSkirmishCue(kind, won, size, lost) {
  const dur = won ? 1060 : 950;
  if (S.layer !== 'mid' || !S.basePos || typeof requestAnimationFrame !== 'function' || prefersReducedMotion()) {
    if (typeof sfx === 'function') {
      sfx('siege-impact', 0, 0.55);
      if (won) sfx('facility-break', 150, 0.42);
      sfx(won ? 'battle-win' : 'battle-loss', 240, 0.5);
    }
    return;
  }
  const delay = combatQueueDelay(dur);
  pushAnim({ kind: 'siege-skirmish', multi: true, wx: S.basePos.x + 0.5, wy: S.basePos.y + 0.5,
    ax: S.player.x + 0.5, ay: S.player.y + 0.5, facility: kind, won: !!won, size,
    pl: lost || 0, types: battleDisplayTypes(S.player), dur, delay, layer: 'mid' });
  const hit = delay + Math.round(dur * 0.36);
  if (typeof sfx === 'function') {
    sfx('siege-impact', hit, 0.58);
    if (won) sfx('facility-break', hit + 90, 0.45);
    sfx(won ? 'battle-win' : 'battle-loss', hit + 250, 0.52);
  }
  startAnims();
}
function activeClashAtCell(x, y) {
  if (S.layer !== 'mid' || !inMap(x, y)) return false;
  const now = nowMs(), target = masterRoom(room(x, y));
  return anims.some(a => {
    if (a.layer !== 'mid' || a.wx === undefined) return false;
    if (now < a.start - 30 || now >= a.start + a.dur + 80) return false;
    const bx = Math.floor(a.wx), by = Math.floor(a.wy);
    if (!inMap(bx, by)) return false;
    if (a.kind === 'clash') return masterRoom(room(bx, by)) === target;
    if (a.kind === 'siege-skirmish') {
      if (masterRoom(room(bx, by)) === target) return true;
      if (a.ax === undefined || !inMap(Math.floor(a.ax), Math.floor(a.ay))) return false;
      return masterRoom(room(Math.floor(a.ax), Math.floor(a.ay))) === target;
    }
    return false;
  });
}
function drawCombatNumber(text, x, y, color, alpha, size) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `bold ${Math.round(size)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = 'rgba(255,250,236,.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}
function drawClash(a, t) {
  const [cx, cy] = proj(a.wx, a.wy);
  const unit = Math.max(0.72, Math.min(1.32, T / 100));
  const upper = a.layer === 'upper';
  const dust = upper ? '206,226,242' : '194,162,110';
  const flash = upper ? '232,244,255' : '255,232,164';
  const playerKinds = (a.types && a.types.length ? a.types : ['sword', 'shield', 'sword']).slice(0, 6);
  const enemyCount = Math.min(5, Math.max(3, Math.ceil((a.el || 18) / 7)));
  const enemyType = a.enemyType || 'sword';
  const enemyKinds = Array.from({ length: enemyCount }, () => 'enemy-' + enemyType);
  const chargeEnd = 0.36;
  const charging = t < chargeEnd;
  const p = charging ? t / chargeEnd : 1;
  const ec = 1 - Math.pow(1 - p, 3);
  const after = Math.max(0, (t - chargeEnd) / (1 - chargeEnd));
  // 地面投影与冲锋扬尘
  ctx.save();
  ctx.fillStyle = `rgba(${dust},${0.16 + (charging ? 0.06 : 0)})`;
  ctx.beginPath(); ctx.ellipse(cx, cy + T * 0.12, T * 0.84, T * 0.28, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? -1 : 1;
    const at = charging ? ec : 1;
    const px = cx + side * T * (0.92 - at * 0.58) - side * (i % 3) * T * 0.11;
    const py = cy + T * 0.13 + ((i % 3) - 1) * T * 0.13;
    const puff = charging ? Math.max(0, ec - i * 0.05) : Math.max(0, 1 - after * 1.7) * 0.6;
    if (puff <= 0) continue;
    ctx.fillStyle = `rgba(${dust},${0.26 * puff})`;
    ctx.beginPath(); ctx.ellipse(px - side * T * 0.08 * at, py, T * (0.08 + 0.07 * at), T * 0.035, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  const drawSide = (side) => {
    const kinds = side === 'player' ? playerKinds : enemyKinds;
    const dir = side === 'player' ? -1 : 1;
    kinds.forEach((kind, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      // 3 列 × 2 排：双方各自铺开，碰撞前不叠成一团；各兵种轮廓仍可辨认。
      const hitX = cx + dir * T * (0.31 + col * 0.145);
      const hitY = cy + (row ? T * 0.09 : -T * 0.08) + (col - 1) * T * 0.035;
      const startX = cx + dir * T * (0.98 + col * 0.06);
      const startY = hitY + (row ? T * 0.025 : -T * 0.025);
      let x = startX + (hitX - startX) * ec;
      let y = startY + (hitY - startY) * ec;
      let alpha = 1;
      if (!charging) {
        const k = after;
        const losing = side === 'player' ? !a.won : a.won;
        if (a.escaped && side === 'player') {
          x -= T * k * 0.72;
          y += (col - 1) * T * 0.18 * k;
          alpha = 1 - k * 0.82;
        } else if (losing) {
          x += dir * T * (0.12 + k * 0.58);
          y += Math.sin(k * 7 + i) * 2.4;
          alpha = 1 - Math.pow(k, 1.5) * 0.88;
        } else {
          x += dir * T * 0.045 * Math.sin(k * Math.PI);
        }
      }
      const bob = charging ? Math.abs(Math.sin(p * Math.PI * 2.4 + i * 0.73)) * 2.2 * unit : 0;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      drawSoldier(x, y - bob, Math.max(0.86, T / 95) * 1.02, kind);
      ctx.restore();
    });
  };
  // 敌方先画，己方压在前面，接触点更清楚。
  drawSide('enemy');
  drawSide('player');
  if (!charging) {
    const k = Math.min(1, (t - chargeEnd) / 0.58);
    ctx.save();
    const g = ctx.createRadialGradient(cx, cy - T * 0.12, 0, cx, cy - T * 0.12, T * (0.22 + k * 0.42));
    g.addColorStop(0, `rgba(255,252,230,${0.92 * (1 - k * 0.85)})`);
    g.addColorStop(0.35, `rgba(${flash},${0.64 * (1 - k)})`);
    g.addColorStop(1, `rgba(${flash},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy - T * 0.12, T * (0.28 + k * 0.6), T * (0.17 + k * 0.34), 0, 0, Math.PI * 2);
    ctx.fill();
    // 交叉斩击弧光
    ctx.strokeStyle = `rgba(255,247,205,${0.9 * (1 - k)})`;
    ctx.lineWidth = 2.1 * unit;
    for (let i = 0; i < 3; i++) {
      const ang = -1.16 + i * 0.86;
      ctx.beginPath();
      ctx.arc(cx, cy - T * 0.1, T * (0.14 + k * 0.24), ang, ang + 0.72);
      ctx.stroke();
    }
    // 地面尘环与飞溅火星
    ctx.strokeStyle = `rgba(${dust},${0.52 * (1 - k)})`;
    ctx.lineWidth = 2.4 * unit;
    ctx.beginPath();
    ctx.ellipse(cx, cy + T * 0.08, T * (0.16 + k * 0.82), T * (0.07 + k * 0.3), 0, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const ang = i * 0.55 + 0.25;
      const r = T * (0.08 + k * 0.62 * (0.35 + (i % 3) * 0.28));
      ctx.fillStyle = i % 2 ? `rgba(255,233,165,${0.9 * (1 - k)})` : `rgba(${dust},${0.8 * (1 - k)})`;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(ang) * r, cy - T * 0.1 + Math.sin(ang) * r * 0.55,
        Math.max(1, 2.2 * unit * (1 - k * 0.55)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (t > chargeEnd + 0.1) {
    const k = Math.min(1, (t - chargeEnd - 0.1) / 0.86);
    const alpha = Math.min(1, k * 6) * Math.max(0, 1 - Math.max(0, k - 0.78) * 4.5);
    const ty = cy - T * 0.34 - k * T * 0.34;
    if (a.el > 0) drawCombatNumber(`-${a.el}`, cx + T * 0.38, ty, '#b03a2e', alpha, 13 * unit);
    if (a.pl > 0) drawCombatNumber(`-${a.pl}`, cx - T * 0.38, ty - 4, '#2c4f84', alpha, 13 * unit);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.6 * unit;
    ctx.strokeStyle = a.won ? 'rgba(214,164,76,.72)' : a.escaped ? 'rgba(90,140,200,.66)' : 'rgba(160,48,36,.66)';
    ctx.beginPath();
    ctx.ellipse(cx + (a.won ? -T * 0.26 : T * 0.26), cy + T * 0.13, T * 0.2, T * 0.065, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
function drawSoulclash(a, t) {
  const [cx, cy] = proj(a.wx, a.wy);
  const unit = Math.max(0.75, Math.min(1.3, T / 100));
  const chargeEnd = 0.45;
  const k = t < chargeEnd ? t / chargeEnd : 1;
  const after = Math.max(0, (t - chargeEnd) / (1 - chargeEnd));
  ctx.save();
  // 怨气地盘：外圈随蓄势呼吸
  ctx.strokeStyle = `rgba(167,134,228,${0.3 + 0.22 * Math.sin(t * 16)})`;
  ctx.lineWidth = 2 * unit;
  ctx.beginPath(); ctx.ellipse(cx, cy + T * 0.05, T * (0.68 + 0.08 * k), T * 0.27, 0, 0, Math.PI * 2); ctx.stroke();
  if (t < chargeEnd) {
    for (let i = 0; i < 5; i++) {
      const ang = i * (Math.PI * 2 / 5) + k * 2.4;
      const r = T * (1.1 - k * 0.78);
      const gx = cx + Math.cos(ang) * r, gy = cy - T * 0.18 + Math.sin(ang) * r * 0.5;
      if (typeof drawWraith === 'function') drawWraith(gx, gy, T / 108, i * 2.1);
    }
    const jitter = Math.sin(t * 66) * 1.5;
    if (a.tk >= 0 && typeof drawTribe === 'function') {
      for (let i = 0; i < 3; i++) drawTribe(cx + jitter + (i - 1) * T * 0.16, cy - T * 0.08, T / 115, a.tk % 3);
    } else if (typeof drawWraith === 'function') {
      for (let i = 0; i < 3; i++) drawWraith(cx + jitter + (i - 1) * T * 0.14, cy - T * 0.08, T / 115, 9 + i);
    }
  } else {
    const p = Math.min(1, after / 0.62);
    // 青白魂爆与扩散魂环
    const g = ctx.createRadialGradient(cx, cy - T * 0.22, 0, cx, cy - T * 0.22, T * (0.2 + p * 0.55));
    g.addColorStop(0, `rgba(236,250,255,${0.86 * (1 - p * 0.85)})`);
    g.addColorStop(0.4, `rgba(150,210,250,${0.5 * (1 - p)})`);
    g.addColorStop(1, 'rgba(150,210,250,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx, cy - T * 0.22, T * (0.26 + p * 0.68), T * (0.17 + p * 0.38), 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(174,220,255,${0.86 * (1 - p)})`; ctx.lineWidth = 3 * unit;
    ctx.beginPath(); ctx.ellipse(cx, cy - T * 0.2, T * (0.12 + p * 0.76), T * (0.08 + p * 0.36), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(196,150,245,${0.6 * (1 - p)})`; ctx.lineWidth = 1.6 * unit;
    ctx.beginPath(); ctx.ellipse(cx, cy - T * 0.2, T * (0.06 + p * 0.5), T * (0.04 + p * 0.24), 0, 0, Math.PI * 2); ctx.stroke();
    // 被击败的部落/镜像随魂光消散；败退时己方魂影四散。
    if (!a.won) {
      ctx.globalAlpha = Math.max(0, 1 - after * 1.25);
      if (a.tk >= 0 && typeof drawTribe === 'function') {
        for (let i = 0; i < 3; i++) drawTribe(cx + (i - 1) * T * 0.16, cy - T * 0.08, T / 115, a.tk % 3);
      } else if (typeof drawWraith === 'function') {
        for (let i = 0; i < 3; i++) drawWraith(cx + (i - 1) * T * 0.14, cy - T * 0.08, T / 115, 9 + i);
      }
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < 9; i++) {
      const ang = i * 0.7 + 0.3;
      const r = T * (0.14 + p * 0.5 * (0.4 + (i % 3) * 0.25));
      const px = cx + Math.cos(ang) * r, py = cy - T * 0.2 - p * T * 0.28 + Math.sin(ang) * r * 0.4;
      ctx.fillStyle = i % 2 ? `rgba(196,230,255,${0.88 * (1 - p)})` : `rgba(188,148,240,${0.72 * (1 - p)})`;
      ctx.beginPath(); ctx.arc(px, py, Math.max(1, 2.1 * unit * (1 - p * 0.5)), 0, Math.PI * 2); ctx.fill();
    }
    // 收编魂火：向上飘散
    for (let i = 0; i < 5; i++) {
      const rise = Math.max(0, after - i * 0.05);
      if (rise <= 0) continue;
      ctx.globalAlpha = Math.max(0, 1 - rise);
      ctx.fillStyle = 'rgba(190,232,255,.86)';
      ctx.beginPath(); ctx.arc(cx + (i - 2) * T * 0.07 + Math.sin(rise * 8 + i) * 5, cy - T * 0.25 - rise * T * 0.42, 2 * unit, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (after > 0.12) {
    const p = Math.min(1, (after - 0.12) / 0.86);
    const alpha = Math.min(1, p * 6) * Math.max(0, 1 - Math.max(0, p - 0.75) * 4.5);
    const yy = cy - T * 0.36 - p * T * 0.34;
    if (a.el > 0) drawCombatNumber(`-${a.el}`, cx + T * 0.34, yy, '#d8f2ff', alpha, 13 * unit);
    if (a.pl > 0) drawCombatNumber(`-${a.pl}`, cx - T * 0.34, yy - 4, '#9fc2e8', alpha, 13 * unit);
  }
  ctx.restore();
}
function drawSiegeSkirmish(a, t) {
  const [bx, by] = proj(a.wx, a.wy);
  const [px, py] = proj(a.ax, a.ay);
  const vx = bx - px, vy = by - py, len = Math.hypot(vx, vy) || 1;
  const ux = vx / len, uy = vy / len, nx = -uy, ny = ux;
  const unit = Math.max(0.72, Math.min(1.25, T / 100));
  const chargeEnd = 0.36;
  const charging = t < chargeEnd;
  const k = charging ? t / chargeEnd : 1;
  const ec = 1 - Math.pow(1 - k, 3);
  const after = Math.max(0, (t - chargeEnd) / (1 - chargeEnd));
  const startD = len * 0.22;
  const hitD = Math.min(len * 0.82, Math.max(T * 0.46, len - T * 0.58));
  const pd = startD + (hitD - startD) * ec;
  const kinds = (a.types && a.types.length ? a.types : ['sword', 'shield']).slice(0, 4);
  const enemyCount = Math.min(4, Math.max(2, Math.ceil((a.size || 12) / 9)));
  const toScreen = (d, off, lift = 0) => [px + ux * d + nx * off, py + uy * d + ny * off - T * 0.1 - lift];
  // 地表暗影与冲锋尘土
  ctx.save();
  ctx.fillStyle = 'rgba(120,82,42,.14)';
  ctx.beginPath(); ctx.ellipse(px + ux * len * 0.55, py + uy * len * 0.55, T * 0.62, T * 0.22, Math.atan2(uy, ux), 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 4; i++) {
    const d = startD + (hitD - startD) * ec - T * (0.12 + i * 0.06);
    const [dx, dy] = toScreen(Math.max(0, d), (i - 1.5) * T * 0.07);
    ctx.fillStyle = `rgba(190,155,105,${charging ? 0.24 : Math.max(0, 0.22 * (1 - after * 1.5))})`;
    ctx.beginPath(); ctx.ellipse(dx, dy + T * 0.03, T * 0.09, T * 0.04, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // 守军先立，进攻方随冲锋压上
  for (let i = 0; i < enemyCount; i++) {
    const [ex, ey] = toScreen(hitD + T * 0.17 + Math.floor(i / 2) * T * 0.1, ((i % 2) - 0.5) * T * 0.2);
    let alpha = 1;
    if (!charging) alpha = a.won ? Math.max(0, 1 - after * 1.9) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    drawSoldier(ex, ey + (a.won ? after * T * 0.08 : 0), (T / 98) * 1.02, 'enemy-shield');
    ctx.restore();
  }
  kinds.forEach((kind, i) => {
    let d = pd, off = ((i % 2 ? 1 : -1) * (i + 1) * 0.075 * T), alpha = 1;
    if (!charging) {
      if (a.won) d += Math.sin(after * Math.PI) * T * 0.04;
      else { d -= T * after * 0.2; alpha = 1 - after * 0.35; }
    }
    if (i >= 2) d -= (i - 1) * T * 0.06;
    const [sx, sy] = toScreen(d, off);
    const bob = charging ? Math.abs(Math.sin(k * Math.PI * 2.4 + i * 0.8)) * 2.4 * unit : 0;
    ctx.save(); ctx.globalAlpha = Math.max(0, alpha);
    drawSoldier(sx, sy - bob, (T / 95) * 1.04, kind);
    ctx.restore();
  });
  if (!charging) {
    const kk = Math.min(1, (t - chargeEnd) / 0.52);
    const [ix, iy] = toScreen(hitD, 0, T * 0.04);
    ctx.save();
    const g = ctx.createRadialGradient(ix, iy, 0, ix, iy, T * (0.2 + kk * 0.42));
    g.addColorStop(0, `rgba(255,248,210,${0.9 * (1 - kk * 0.85)})`);
    g.addColorStop(0.4, `rgba(255,218,132,${0.58 * (1 - kk)})`);
    g.addColorStop(1, 'rgba(255,218,132,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(ix, iy, T * (0.25 + kk * 0.58), T * (0.16 + kk * 0.3), 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,236,176,${0.86 * (1 - kk)})`; ctx.lineWidth = 2.2 * unit;
    for (let i = 0; i < 3; i++) {
      const ang = -1.2 + i * 0.9;
      ctx.beginPath(); ctx.arc(ix, iy, T * (0.12 + kk * 0.24), ang, ang + 0.74); ctx.stroke();
    }
    ctx.beginPath(); ctx.ellipse(ix, iy + T * 0.1, T * (0.16 + kk * 0.76), T * (0.07 + kk * 0.25), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // 设施结果：箭楼折断，或军械库起火
    if (a.won) {
      const q = Math.min(1, after * 1.5);
      ctx.save();
      if (a.facility === 'arsenal') {
        // 军械库：先爆出一团橙黄火光，再升起三股浓烟
        ctx.fillStyle = `rgba(255,166,64,${0.28 * (1 - q * 0.45)})`;
        ctx.beginPath(); ctx.ellipse(bx, by - T * 0.13, T * (0.3 + q * 0.1), T * (0.22 + q * 0.06), 0, 0, Math.PI * 2); ctx.fill();
        for (let i = 0; i < 9; i++) {
          const fx = bx + (i % 3 - 1) * T * 0.11 + Math.sin(i * 1.7 + after * 6) * T * 0.045;
          const fy = by - T * 0.16 - q * T * (0.26 + (i % 4) * 0.045);
          const r = T * (0.1 - (i % 3) * 0.017);
          ctx.fillStyle = i % 2 ? `rgba(244,128,48,${0.88 * (1 - q * 0.4)})` : `rgba(255,221,120,${0.92 * (1 - q * 0.4)})`;
          ctx.beginPath(); ctx.moveTo(fx, fy - r * 1.7); ctx.quadraticCurveTo(fx + r, fy, fx, fy + r * 0.6);
          ctx.quadraticCurveTo(fx - r, fy, fx, fy - r * 1.7); ctx.fill();
        }
        ctx.fillStyle = `rgba(74,64,58,${0.42 * (1 - q * 0.35)})`;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(bx - T * 0.16 + i * T * 0.11, by - T * 0.34 - q * T * (0.2 + i * 0.035), T * (0.075 + (i % 2) * 0.018), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // 箭楼：木塔被推倒，断木与弓臂四散
        ctx.translate(bx + T * 0.08, by - T * 0.16);
        ctx.rotate(q * 0.72);
        ctx.globalAlpha = Math.max(0, 1 - q * 0.58);
        ctx.fillStyle = '#6e5540'; ctx.fillRect(-T * 0.055, -T * 0.36, T * 0.11, T * 0.4);
        ctx.fillStyle = '#8a6a45'; ctx.fillRect(-T * 0.08, -T * 0.4, T * 0.16, T * 0.06);
        ctx.strokeStyle = '#c9a25c'; ctx.lineWidth = 2 * unit;
        ctx.beginPath(); ctx.arc(0, -T * 0.27, T * 0.11, Math.PI * 0.08, Math.PI * 0.92); ctx.stroke();
        ctx.strokeStyle = '#4f3828'; ctx.lineWidth = 1.5 * unit;
        ctx.beginPath(); ctx.moveTo(-T * 0.12, -T * 0.22); ctx.lineTo(T * 0.08, -T * 0.35); ctx.stroke();
        ctx.fillStyle = `rgba(100,86,72,${0.32 * (1 - q * 0.4)})`;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath(); ctx.arc(-T * 0.12 + i * T * 0.12, -T * 0.2 - q * T * 0.12, T * 0.08, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
      // 地面扬尘 + 飞散木屑（所有设施通用）
      for (let i = 0; i < 6; i++) {
        const ang = i * 1.05 + after * 3;
        const rr = T * (0.12 + q * 0.24);
        ctx.fillStyle = `rgba(173,137,88,${0.55 * (1 - q)})`;
        ctx.beginPath();
        ctx.arc(bx + Math.cos(ang) * rr, by - T * 0.05 + Math.sin(ang) * rr * 0.55, T * 0.035 * (1 - q * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (after > 0.12) {
    const p = Math.min(1, (after - 0.12) / 0.86);
    const alpha = Math.min(1, p * 6) * Math.max(0, 1 - Math.max(0, p - 0.74) * 4.4);
    const text = a.won ? (a.facility === 'arsenal' ? '军械库焚毁' : '夺下箭楼') : '守军击退';
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `bold ${Math.round(12 * unit)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,250,236,.92)';
    const ty = by - T * 0.5 - p * T * 0.18;
    ctx.strokeText(text, bx, ty);
    ctx.fillStyle = a.won ? '#3e7a44' : '#a03a2e';
    ctx.fillText(text, bx, ty);
    ctx.restore();
    if (a.pl > 0) drawCombatNumber(`-${a.pl}`, px + ux * len * 0.35, py - T * 0.34 - p * T * 0.2, '#2c4f84', alpha, 12 * unit);
  }
}
function drawFx(a, t) {
  const [sx, sy] = proj(a.wx, a.wy);
  const k = t;
  if (a.style === 'train-atk') {
    // 攻击训练：交叉斩击 + 赤红剑光
    ctx.strokeStyle = `rgba(210,80,50,${1 - k})`; ctx.lineWidth = 3;
    const d = 5 + k * 16;
    ctx.beginPath(); ctx.moveTo(sx - d, sy - 10 - k * 8); ctx.lineTo(sx + d * 0.6, sy - 22 - k * 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx + d, sy - 10 - k * 8); ctx.lineTo(sx - d * 0.6, sy - 22 - k * 8); ctx.stroke();
    ctx.fillStyle = `rgba(255,180,120,${0.8 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 16, 2.5, 0, Math.PI * 2); ctx.fill();
  } else if (a.style === 'train-def') {
    // 防御训练：蓝盾弧光 + 内缩护环
    ctx.strokeStyle = `rgba(90,140,200,${1 - k})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 10, 16 - k * 8, Math.PI * 0.7, Math.PI * 2.3); ctx.stroke();
    ctx.strokeStyle = `rgba(160,200,240,${0.7 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 10, 8, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
    ctx.fillStyle = `rgba(160,200,240,${0.35 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 10, 5 + k * 4, 0, Math.PI * 2); ctx.fill();
  } else if (a.style === 'train') {
    ctx.strokeStyle = `rgba(63,111,181,${1 - k})`; ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const y = sy - 6 - k * 20 - i * 8;
      ctx.beginPath(); ctx.moveTo(sx - 6, y + 5); ctx.lineTo(sx, y - 2); ctx.lineTo(sx + 6, y + 5); ctx.stroke();
    }
  } else if (a.style === 'recruit' || a.style.startsWith('recruit-')) {
    // 招募强反馈：新兵从队伍中错峰跃出（回弹放大）+ 落地尘雾 + 集结光环 + 数量飘字
    const kind = /^recruit-(sword|shield|dragoon|bomber|xbow)$/.test(a.style) ? a.style.slice(8) : 'sword';
    const n = Math.min(6, parseInt((a.text || '+3').slice(1)) || 3);
    for (let i = 0; i < n; i++) {
      const pk = Math.min(1, Math.max(0, (k - i * 0.09) / 0.5));   // 单兵进度（错峰 0.09）
      if (pk <= 0) continue;
      const e = 1 + 2.4 * Math.pow(pk - 1, 3) + 1.4 * Math.pow(pk - 1, 2);   // easeOutBack
      if (e <= 0.02) continue;
      const ox = (i - (n - 1) / 2) * 7.5;
      ctx.globalAlpha = k > 0.8 ? 1 - (k - 0.8) * 1.75 : 1;   // 尾段轻微隐去（并入队伍）
      drawSoldier(sx + ox, sy - 2 - pk * 5, 0.62 * e, kind);
      ctx.globalAlpha = 1;
      if (pk > 0.55) {   // 落地尘雾
        const dk = (pk - 0.55) / 0.45;
        ctx.fillStyle = `rgba(190,170,130,${0.35 * (1 - dk)})`;
        ctx.beginPath(); ctx.ellipse(sx + ox, sy + 1, 3 + dk * 5, 1.4 + dk * 1.6, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.strokeStyle = `rgba(63,111,181,${0.55 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(sx, sy + 1, 10 + k * 18, 4.5 + k * 8, 0, 0, Math.PI * 2); ctx.stroke();
    if (a.text) {
      const pop = Math.sin(Math.min(1, k * 2) * Math.PI);
      ctx.font = `bold ${14 + Math.round(pop * 3)}px sans-serif`; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = `rgba(255,252,244,${0.9 * (1 - k)})`;
      ctx.strokeText(a.text, sx, sy - 28 - k * 16);
      ctx.fillStyle = `rgba(63,111,181,${0.95 * (1 - k * 0.6)})`;
      ctx.fillText(a.text, sx, sy - 28 - k * 16);
    }
  } else if (a.style === 'heal' || a.style === 'coin') {
    const col = a.style === 'heal' ? '94,168,95' : a.style === 'recruit' ? '63,111,181' : '217,169,65';
    ctx.fillStyle = `rgba(${col},${0.9 * (1 - k)})`;
    ctx.font = `bold ${13 + Math.round(k * 3)}px sans-serif`; ctx.textAlign = 'center';
    ctx.fillText(a.text || '+', sx, sy - 12 - k * 22);
    if (a.style !== 'recruit') {
      ctx.strokeStyle = `rgba(${col},${0.5 * (1 - k)})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy - 8, 6 + k * 14, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (a.style === 'dig') {
    for (let i = 0; i < 6; i++) {
      const ang = i * 1.047 + 0.4;
      ctx.fillStyle = `rgba(232,200,110,${0.9 * (1 - k)})`;
      ctx.beginPath(); ctx.arc(sx + Math.cos(ang) * (6 + k * 18), sy - 6 - k * 20 - i, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  } else if (a.style === 'boom') {
    ctx.fillStyle = `rgba(232,130,50,${0.55 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 6, 8 + k * T * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(192,57,43,${0.8 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 6, 5 + k * T * 0.38, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'purify') {
    ctx.strokeStyle = `rgba(120,200,220,${0.8 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 8, 5 + k * T * 0.45, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'dissipate') {
    // 遣散强反馈：士兵身影错峰虚化上升消散 + 幽蓝魂光飘散 + 可选飘字
    for (let i = 0; i < 4; i++) {
      const pk = Math.min(1, Math.max(0, (k - i * 0.13) / 0.62));
      if (pk <= 0) continue;
      ctx.globalAlpha = (0.25 + 0.55 * (1 - pk)) * (1 - pk * pk);
      const ox = (i - 1.5) * 8 + Math.sin(pk * 5 + i * 1.7) * 3;
      drawSoldier(sx + ox, sy - 2 - pk * 30, 0.6 * (1 - pk * 0.35), 'sword');
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < 5; i++) {   // 魂光
      const pk2 = Math.min(1, Math.max(0, (k - i * 0.08) / 0.8));
      if (pk2 <= 0) continue;
      ctx.fillStyle = `rgba(150,170,220,${0.7 * (1 - pk2)})`;
      ctx.beginPath();
      ctx.arc(sx - 12 + i * 6 + Math.sin(pk2 * 6 + i * 2) * 4, sy - 6 - pk2 * 42, 2.2 * (1 - pk2 * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    if (a.text) {
      ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = `rgba(252,248,238,${0.85 * (1 - k)})`;
      ctx.strokeText(a.text, sx, sy - 32 - k * 14);
      ctx.fillStyle = `rgba(110,100,150,${0.95 * (1 - k * 0.5)})`;
      ctx.fillText(a.text, sx, sy - 32 - k * 14);
    }
  } else if (a.style === 'rebel') {
    // 叛军降生：黑红魂焰拔地而起 + 「叛」字浮现（下层）
    const rise = 1 - Math.pow(1 - k, 2);   // 先快后慢
    for (let i = 0; i < 5; i++) {
      const ang = i * 1.256 + 0.5;
      const fl = Math.sin(Math.min(1, k * 1.6) * Math.PI);   // 焰舌起伏
      ctx.fillStyle = `rgba(${180 + i * 10},${40 + i * 6},35,${0.65 * (1 - k)})`;
      ctx.beginPath();
      ctx.ellipse(sx + Math.cos(ang) * (4 + rise * 10), sy - 6 - rise * (14 + i * 4) * (0.7 + 0.3 * fl),
        3.2 * (1 - k * 0.6), 6 * (1 - k * 0.6), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 内圈黑魂核
    ctx.fillStyle = `rgba(30,10,14,${0.7 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 8 - rise * 10, 5.5 * (1 - k * 0.5), 0, Math.PI * 2); ctx.fill();
    // 「叛」字浮现后定格上升
    if (a.text) {
      ctx.font = `bold ${13 + Math.round(rise * 4)}px sans-serif`; ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(255,110,90,${Math.min(1, k * 3) * (1 - k * 0.7)})`;
      ctx.shadowColor = 'rgba(200,40,30,.9)'; ctx.shadowBlur = 8;
      ctx.fillText(a.text, sx, sy - 18 - rise * 30);
      ctx.shadowBlur = 0;
    }
    // 地面血色冲击环
    ctx.strokeStyle = `rgba(200,50,40,${0.7 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(sx, sy, 4 + rise * T * 0.45, 2 + rise * T * 0.18, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'energy') {
    ctx.strokeStyle = `rgba(150,106,224,${0.85 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 8, 4 + k * T * 0.4, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx, sy - 8, 3 + k * T * 0.25, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'part-green' || a.style === 'part-red') {
    // 通行光效：我军过廊桥绿闪 / 敌军入房红闪（闪光落在桥面上）
    const col = a.style === 'part-green' ? '94,200,110' : '220,70,50';
    const by = sy - wallHeight() - T * 0.42;
    ctx.fillStyle = `rgba(${col},${0.4 * (1 - k)})`;
    ctx.beginPath(); ctx.ellipse(sx, by, 10 + k * T * 0.35, 6 + k * T * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(${col},${0.8 * (1 - k)})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(sx, by, 6 + k * T * 0.3, 4 + k * T * 0.16, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (a.style === 'no-ap') {
    // 行动点不足：红字在军团头顶急颤两下 → 上浮消散 + 地面警示环
    const shake = k < 0.35 ? Math.sin(k * 55) * 3.5 * (1 - k / 0.35) : 0;
    const yy = sy - 22 - Math.max(0, k - 0.25) * 34;
    // 地面红色警示环（先闪现后消散）
    ctx.strokeStyle = `rgba(214,58,42,${0.65 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(sx, sy, 9 + k * 20, 4.5 + k * 10, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.font = `bold ${14 - Math.round(k * 2)}px sans-serif`; ctx.textAlign = 'center';
    ctx.lineWidth = 3.5; ctx.strokeStyle = `rgba(252,244,224,${0.95 * (1 - k)})`;
    ctx.strokeText(a.text || '行动点不足！', sx + shake, yy);
    ctx.fillStyle = `rgba(214,58,42,${0.95 * (1 - k * 0.75)})`;
    ctx.fillText(a.text || '行动点不足！', sx + shake, yy);
  } else if (a.style === 'camp-fall') {
    // 营寨被攻破：木栅折断飞散 + 暗尘与火星（结算已立即完成，这里只做视觉追踪）
    const k = t;
    for (let i = 0; i < 7; i++) {
      const ang = -0.5 - i * 0.38, d = T * (0.06 + k * (0.34 + (i % 3) * 0.14));
      const px = sx + Math.cos(ang) * d, py = sy - T * 0.1 + Math.sin(ang) * d * 0.55 + k * k * T * 0.2;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - k * 1.1);
      ctx.translate(px, py); ctx.rotate(ang + k * (i % 2 ? 2.4 : -2));
      ctx.fillStyle = i % 2 ? '#8f6a40' : '#b58a55';
      ctx.fillRect(-6, -1.5, 12, 3);
      ctx.restore();
    }
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = `rgba(92,80,68,${0.34 * Math.min(1, k * 4) * (1 - k)})`;
      ctx.beginPath();
      ctx.arc(sx - T * 0.16 + i * T * 0.1 + Math.sin(k * 5 + i) * 4, sy - T * 0.2 - k * T * (0.16 + i * 0.05), T * (0.08 + i * 0.012), 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = `rgba(244,154,72,${0.8 * Math.max(0, 1 - k * 1.6)})`;
      ctx.beginPath();
      ctx.arc(sx + (i - 2) * T * 0.08, sy - T * 0.2 - k * T * (0.24 + (i % 2) * 0.1), T * 0.025, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (a.style === 'shield') {
    ctx.strokeStyle = `rgba(90,140,200,${0.9 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy - 8, 7 + k * 8, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
  }
}
function drawWallAnim(a, t) {
  const [sx, sy] = proj(a.wx, a.wy);
  if (a.kind === 'wall-bump') {
    // 撞墙反馈：墙面短促抖动 + 落尘（不耗状态，纯表现）
    let P1, P2;
    if (a.x1 !== undefined) {
      if (a.x1 === a.x2) { const my0 = Math.min(a.y1, a.y2) + 1; P1 = proj(a.x1, my0); P2 = proj(a.x1 + 1, my0); }
      else { const mx0 = Math.min(a.x1, a.x2) + 1; P1 = proj(mx0, a.y1); P2 = proj(mx0, a.y1 + 1); }
    } else { P1 = [sx - T * 0.3, sy]; P2 = [sx + T * 0.3, sy]; }
    const shake = Math.sin(t * 28) * 2.5 * (1 - t);
    ctx.save(); ctx.translate(0, shake);
    ctx.strokeStyle = `rgba(120,85,40,${0.7 * (1 - t)})`; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1] - 2); ctx.lineTo(P2[0], P2[1] - 2); ctx.stroke();
    ctx.restore();
    for (let i = 0; i < 3; i++) {
      const P = lerp2(P1, P2, 0.25 + i * 0.25);
      ctx.fillStyle = `rgba(190,170,130,${0.5 * (1 - t)})`;
      ctx.beginPath(); ctx.arc(P[0] + (i - 1) * 3, P[1] + t * 8, 1.5, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  if (a.kind === 'wall-build') {
    // 木板沿接缝分段升起（带回弹）+ 崩木屑 + 落板尘雾 + 合拢金闪
    let P1, P2;
    if (a.x1 !== undefined) {
      // 归一化：边永远取两端格中上/左那一条（封北门/西门时传入顺序是反的，不取 min 会画到对侧边）
      if (a.x1 === a.x2) { const my0 = Math.min(a.y1, a.y2) + 1; P1 = proj(a.x1, my0); P2 = proj(a.x1 + 1, my0); }
      else { const mx0 = Math.min(a.x1, a.x2) + 1; P1 = proj(mx0, a.y1); P2 = proj(mx0, a.y1 + 1); }
    } else { P1 = [sx - T * 0.3, sy]; P2 = [sx + T * 0.3, sy]; }
    const PL = 4;
    for (let i = 0; i < PL; i++) {
      const p = Math.min(1, Math.max(0, (t - i * 0.11) / 0.62));
      if (p <= 0) continue;
      const e = p >= 1 ? 1 : 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2);   // easeOutBack 回弹
      const h = wallHeight() * e;
      const Q1 = lerp2(P1, P2, i / PL), Q2 = lerp2(P1, P2, (i + 1) / PL);
      ctx.fillStyle = i % 2 ? '#a68458' : '#b8956a';
      ctx.beginPath();
      ctx.moveTo(Q1[0], Q1[1]); ctx.lineTo(Q2[0], Q2[1]);
      ctx.lineTo(Q2[0], Q2[1] - h); ctx.lineTo(Q1[0], Q1[1] - h);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(100,70,30,.4)'; ctx.lineWidth = 1; ctx.stroke();
      if (p >= 1) {   // 板顶亮檐
        ctx.fillStyle = '#d9c4a0';
        ctx.beginPath();
        ctx.moveTo(Q1[0], Q1[1] - h); ctx.lineTo(Q2[0], Q2[1] - h);
        ctx.lineTo(Q2[0], Q2[1] - h - 2.5); ctx.lineTo(Q1[0], Q1[1] - h - 2.5);
        ctx.closePath(); ctx.fill();
      } else if (p > 0.7) {   // 落板尘雾
        const dph = (p - 0.7) / 0.3;
        ctx.fillStyle = `rgba(205,185,145,${0.4 * (1 - dph)})`;
        ctx.beginPath();
        ctx.ellipse((Q1[0] + Q2[0]) / 2, (Q1[1] + Q2[1]) / 2, 5 + dph * 12, 2.5 + dph * 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 崩出的木屑：从墙线抛出，旋转着抛物线落下（升墙期内）
    let seed = Math.round(a.wx * 313 + a.wy * 577) || 7;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let j = 0; j < 9; j++) {
      const off = rnd(), dir = rnd() < 0.5 ? -1 : 1, spd = 14 + rnd() * 22, rot = rnd() * 3;
      const s0 = 0.06 + (j % 4) * 0.11, dC = 0.34;
      if (t < s0 || t > s0 + dC) continue;
      const ct = (t - s0) / dC;
      const B = lerp2(P1, P2, off);
      const cx = B[0] + dir * spd * ct * 1.6;
      const cy = B[1] - (26 * ct - 34 * ct * ct) * (0.7 + spd / 40);
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(rot + ct * 5 * dir);
      ctx.fillStyle = `rgba(${170 + (j % 3) * 15},${125 + (j % 3) * 10},70,${0.9 * (1 - ct * 0.6)})`;
      ctx.fillRect(-2.5, -1.2, 5, 2.4);
      ctx.restore();
    }
    // 合拢金闪（收尾）
    if (t > 0.86) {
      const fk = (t - 0.86) / 0.14;
      ctx.strokeStyle = `rgba(240,210,140,${0.7 * (1 - fk)})`; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]);
      ctx.stroke();
    }
  } else {
    // 碎裂：木屑飞散 + 尘雾（破墙专属）；金墙变体换金色碎块，破口更壮观
    const gold = a.kind === 'wall-gold-crack' || a.kind === 'wall-gold-breach';
    const n2 = a.kind === 'wall-gold-breach' ? 13 : 7;
    for (let i = 0; i < n2; i++) {
      const ang = -0.5 - i * 0.35;
      const d = t * (10 + i * 6);
      ctx.fillStyle = gold
        ? `rgba(${222 - i * 3},${184 - i * 4},${96 - i * 2},${0.92 * (1 - t)})`
        : `rgba(140,100,55,${0.9 * (1 - t)})`;
      const sz = gold ? 5 : 4;
      ctx.fillRect(sx + Math.cos(ang) * d - 2, sy - 4 - Math.sin(-ang) * d + t * t * 24, sz, 3);
    }
    if (a.kind === 'wall-gold-crack') {
      // 首锤：金色冲击环 + 墙面一颤的白闪
      ctx.strokeStyle = `rgba(240,214,130,${0.85 * (1 - t)})`; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(sx, sy - 6, 4 + t * 16, 2 + t * 7, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (a.kind === 'wall-gold-breach') {
      // 破口：双重冲击环 + 更浓的金尘
      ctx.strokeStyle = `rgba(240,214,130,${0.8 * (1 - t)})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(sx, sy - 6, 6 + t * 24, 3 + t * 10, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = `rgba(255,240,190,${0.5 * (1 - t)})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(sx, sy - 6, 3 + t * 14, 1.5 + t * 6, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = gold ? `rgba(222,196,130,${0.45 * (1 - t)})` : `rgba(190,170,140,${0.4 * (1 - t)})`;
    ctx.beginPath(); ctx.arc(sx, sy - 8, 8 + t * T * (gold ? 0.65 : 0.5), 0, Math.PI * 2); ctx.fill();
  }
}
/* 滑岛拖尾速度线（st=滑动进度 0~1，easeOutCubic 快推慢停） */
function drawSlideTrail(a, st) {
  const e = 1 - Math.pow(1 - st, 3);
  const ix = a.tx + (a.fx - a.tx) * (1 - e), iy = a.ty + (a.fy - a.ty) * (1 - e);
  const [cx, cy] = proj(ix, iy);
  const [cx2, cy2] = proj(ix + (a.tx - a.fx) * 0.1, iy + (a.ty - a.fy) * 0.1);
  const svx = cx2 - cx, svy = cy2 - cy, sl = Math.hypot(svx, svy) || 1;
  const fade = (1 - st) * 0.75;
  for (let i = 0; i < 3; i++) {
    const off = (i - 1) * 9, d0 = 22 + i * 7, d1 = 38 + i * 9;
    ctx.strokeStyle = `rgba(130,145,165,${fade * (0.85 - i * 0.2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - svx / sl * d0 - svy / sl * off, cy - svy / sl * d0 + svx / sl * off);
    ctx.lineTo(cx - svx / sl * d1 - svy / sl * off, cy - svy / sl * d1 + svx / sl * off);
    ctx.stroke();
  }
}
function drawAnims(now) {
  for (const a of anims) {
    const t = (now - a.start) / a.dur;
    if (t < 0 || t >= 1) continue;
    if (a.kind === 'warp') {
      // 层间转场（元气骑士式瞳孔转场）：目的层主色全遮盖驻留 + 层名，
      // 后段从中央瞳孔式展开，露出新层。遮盖节奏 0~45% 驻留、45%~100% 展开。
      const DEST = {
        upper: { tag: '上 层', name: '天空之城', bg: [191, 224, 244], text: '#2c4f84', accent: [255, 255, 255] },
        mid:   { tag: '中 层', name: '大地之殇', bg: [238, 224, 192], text: '#6a4a2a', accent: [166, 132, 88] },
        lower: { tag: '下 层', name: '地底深渊', bg: [22, 17, 36],  text: '#cfc4ec', accent: [150, 120, 220] },
      };
      const d = DEST[a.dest] || DEST.mid;
      const k = t;
      const [br, bg_, bb] = d.bg;
      const [ar, ag, ab] = d.accent;
      const FADE = 0.08, OPEN = 0.52;   // 节奏：快速压满 0~8% → 驻留至 52% → 瞳孔展开
      const opening = k >= OPEN;
      // 展开进度（easeOutCubic），未展开时为 0（全遮盖）
      const op = opening ? 1 - Math.pow(1 - (k - OPEN) / (1 - OPEN), 3) : 0;
      const maxR = Math.hypot(VW, VH) / 2;
      const irisR = op * maxR;
      // 遮盖透明度：从 55% 快速压满（目的地永不清晰呈现，消除"先见界面再见标题"的闪帧）
      const fx = Math.min(1, k / FADE);
      const coverA = (opening ? 1 : 0.55 + 0.45 * (fx * fx * (3 - 2 * fx))) * 0.97;
      ctx.fillStyle = `rgba(${br},${bg_},${bb},${coverA})`;
      ctx.beginPath();
      ctx.rect(0, 0, VW, VH);
      if (irisR > 0.5) ctx.arc(VW / 2, VH / 2, irisR, 0, Math.PI * 2, true);
      ctx.fill('evenodd');
      // 瞳孔边缘光晕
      if (opening && irisR > 0.5) {
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${0.7 * (1 - op)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(VW / 2, VH / 2, irisR, 0, Math.PI * 2); ctx.stroke();
      }
      // 旅行方式装饰（随遮盖淡入，展开时淡出）
      const decoA = Math.min(Math.min(1, k / 0.2), opening ? Math.max(0, 1 - op * 2.5) : 1);
      if (decoA > 0) {
        if (a.mode === 'crack') {
          // 裂缝：螺旋涡流
          for (let i = 0; i < 4; i++) {
            ctx.strokeStyle = `rgba(${ar},${ag},${ab},${decoA * (0.9 - i * 0.18)})`;
            ctx.lineWidth = 2.5;
            const r = 60 + i * 45;
            ctx.beginPath(); ctx.arc(VW / 2, VH / 2, r, i * 1.3 + k * 4, i * 1.3 + k * 4 + Math.PI * 1.4); ctx.stroke();
          }
        } else if (a.mode === 'tunnel') {
          // 暗黑甬道：坠落流萤
          for (let i = 0; i < 14; i++) {
            const ex = ((i * 397) % 100) / 100 * VW, ey = (((i * 613) % 100) / 100 + k * 0.8) * VH % VH;
            ctx.fillStyle = `rgba(${ar},${ag},${ab},${decoA * 0.6})`;
            ctx.beginPath(); ctx.arc(ex, ey, 1.5, 0, Math.PI * 2); ctx.fill();
          }
        } else {
          // surface：自深渊升起的光
          const g = ctx.createLinearGradient(0, VH, 0, 0);
          g.addColorStop(0, `rgba(255,246,220,${decoA * 0.9})`);
          g.addColorStop(1, 'rgba(255,246,220,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, VW, VH * 0.7);
        }
      }
      // 目的层名：遮盖压满后浮现，驻留段保持，展开后淡出
      const taIn = Math.max(0, Math.min(1, (k - FADE) / 0.14));
      const ta = opening ? Math.min(taIn, Math.max(0, 1 - op * 2.2)) : taIn;
      if (ta > 0) {
        ctx.save();
        ctx.globalAlpha = ta;
        ctx.textAlign = 'center';
        ctx.fillStyle = d.text;
        ctx.shadowColor = a.dest === 'lower' ? 'rgba(150,120,220,.6)' : 'rgba(255,255,255,.8)';
        ctx.shadowBlur = 12;
        ctx.font = '600 20px sans-serif';
        ctx.fillText(d.tag, VW / 2, VH / 2 - 40);
        ctx.font = 'bold 52px sans-serif';
        ctx.fillText(d.name, VW / 2, VH / 2 + 20);
        ctx.restore();
      }
      continue;
    }
    if (a.kind === 'fx') { drawFx(a, t); continue; }
    if (a.kind === 'unit-join') {
      // 特异兵入队：岛上仍保留实体跃入动画，屏幕顶部再给一次“兵种 + 数量变化”的明确确认。
      const fade = Math.min(1, t * 6) * (t > 0.82 ? (1 - t) / 0.18 : 1);
      const enter = 1 - Math.pow(1 - Math.min(1, t * 4), 3);
      const w2 = 292, h2 = 66;
      let x0 = VW / 2 - w2 / 2;
      // 顶栏覆盖画布上沿；横幅必须落到地图可视区，不能藏在顶栏后面。
      let bannerY = Math.max(118, VH * 0.22);
      if (isMobileTouchLayout()) {
        const drawer = document.getElementById('right-col');
        const drawerRect = drawer && drawer.getBoundingClientRect ? drawer.getBoundingClientRect() : null;
        const sideDrawer = drawerRect && drawerRect.left > VW * 0.52;
        if (sideDrawer) {
          // 手机横屏：行动抽屉占右侧，横幅居中放在左侧地图区域。
          x0 = Math.max(8, drawerRect.left / 2 - w2 / 2);
          bannerY = Math.max(88, VH * 0.24);
        } else if (drawerRect) {
          // 手机竖屏：教程和态势位于上方，行动抽屉位于下方，横幅夹在二者之间。
          const overlays = ['topbar', 'scen-panel', 'goal-panel'].map(id => document.getElementById(id))
            .filter(Boolean).map(el => el.getBoundingClientRect().bottom);
          const visibleTop = Math.max(112, ...overlays) + 8;
          const visibleBottom = drawer.classList.contains('mobile-collapsed') ? VH - 50 : drawerRect.top;
          bannerY = Math.max(visibleTop, visibleTop + (visibleBottom - visibleTop - h2) / 2);
          bannerY = Math.min(bannerY, Math.max(visibleTop, visibleBottom - h2 - 8));
        }
      }
      const y0 = bannerY - (1 - enter) * 22;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = 'rgba(250,246,226,.97)';
      ctx.strokeStyle = a.unitType === 'dragoon' ? '#b08b2f' : '#a66032';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(x0, y0, w2, h2, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = a.unitType === 'dragoon' ? 'rgba(217,164,65,.15)' : 'rgba(196,92,48,.13)';
      ctx.beginPath(); ctx.arc(x0 + 38, y0 + h2 / 2, 24, 0, Math.PI * 2); ctx.fill();
      drawSoldier(x0 + 38, y0 + 48, 0.82, a.unitType || 'dragoon');
      ctx.textAlign = 'left'; ctx.fillStyle = '#58421e';
      ctx.font = 'bold 15px sans-serif'; ctx.fillText(`${a.unitName || '特异兵'}加入军团`, x0 + 76, y0 + 27);
      ctx.font = '12px sans-serif'; ctx.fillStyle = '#7a6845';
      ctx.fillText(`该兵种人数　${a.before || 0} → ${a.after || 1}`, x0 + 76, y0 + 49);
      ctx.fillStyle = '#3d6f9f'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'right';
      ctx.fillText('+1', x0 + w2 - 20, y0 + 40);
      ctx.restore();
      continue;
    }
    if (a.kind === 'cross-birth') {
      // 交汇生成：四条通道自端点向新平台生长（前 55%）→ 新平台光晕中浮现（45% 起）
      const [gx, gy] = proj(a.x, a.y);
      const growT = Math.min(1, t / 0.55);
      for (const [ex, ey] of a.ends) {
        const [px, py] = proj(ex, ey);
        const mx = px + (gx - px) * growT, my = py + (gy - py) * growT;
        ctx.strokeStyle = `rgba(150,116,235,${0.9 - t * 0.3})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(mx, my); ctx.stroke();
        ctx.fillStyle = `rgba(200,180,255,${0.8 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(mx, my, 2.5, 0, Math.PI * 2); ctx.fill();
      }
      if (t > 0.45) {
        const bt = Math.min(1, (t - 0.45) / 0.55);
        const e = 1 - Math.pow(1 - bt, 3);
        // 光晕扩散
        ctx.strokeStyle = `rgba(180,150,255,${0.7 * (1 - bt)})`; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(gx, gy, T * (0.3 + bt * 0.5), T * (0.17 + bt * 0.28), 0, 0, Math.PI * 2); ctx.stroke();
        // 平台浮现（缓出放大）
        const rx = T * 0.55 * e, ry = T * 0.31 * e;
        ctx.fillStyle = `rgba(168,158,194,${0.9 * e})`;
        ctx.beginPath(); ctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(215,205,245,${0.6 * e})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(gx, gy, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      }
      continue;
    }
    if (a.kind === 'fold-birth') {
      // 裂渊聚廊：紫色潮线沿整条新路推开，怨壤逐段点亮；静态地形已落位，动画只强调变化过程。
      const chain = a.chain || [];
      const grow = Math.min(1, t / 0.72);
      const segs = Math.max(1, chain.length - 1);
      for (let i = 0; i < segs; i++) {
        const from = S.lower && S.lower.platforms[chain[i]], to = S.lower && S.lower.platforms[chain[i + 1]];
        if (!from || !to) continue;
        const local = Math.max(0, Math.min(1, grow * segs - i));
        if (!local) continue;
        const A = proj(from.x, from.y), B = proj(to.x, to.y);
        const ex = A[0] + (B[0] - A[0]) * local, ey = A[1] + (B[1] - A[1]) * local;
        ctx.strokeStyle = `rgba(210,126,255,${0.85 - t * 0.35})`; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.fillStyle = `rgba(243,204,255,${0.85 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(ex, ey, 3.2, 0, Math.PI * 2); ctx.fill();
      }
      for (const id of a.born || []) {
        const p = S.lower && S.lower.platforms[id]; if (!p) continue;
        const [x, y] = proj(p.x, p.y), pulse = 1 + Math.sin(t * 18 + id) * 0.12;
        ctx.strokeStyle = `rgba(224,156,255,${0.8 * (1 - t)})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(x, y, T * 0.55 * pulse, T * 0.27 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
      }
      continue;
    }
    if (a.kind === 'snap') {
      // 通道绷断：残线红光急闪 + 中点火花四溅（下层徙台拉断）
      const [x1, y1] = proj(a.x1, a.y1), [x2, y2] = proj(a.x2, a.y2);
      const flick = 0.5 + 0.5 * Math.sin(t * 42);
      ctx.strokeStyle = `rgba(230,80,60,${(1 - t) * (0.5 + 0.5 * flick)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);
      // 断口火花
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      let ss = 991;
      const srnd = () => (ss = (ss * 9301 + 49297) % 233280) / 233280;
      for (let i = 0; i < 7; i++) {
        const ang = srnd() * Math.PI * 2, spd = 12 + srnd() * 26;
        const dx = Math.cos(ang) * spd * t, dy = Math.sin(ang) * spd * t + 14 * t * t;
        ctx.fillStyle = `rgba(255,${140 + Math.round(srnd() * 60)},70,${0.9 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(mx + dx, my + dy, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      continue;
    }
    if (a.kind === 'isle-slide') {
      // 浮岛推移（反冲）：速度线拖尾，位移由 isleDrawOffset 做 easeOut 减速
      drawSlideTrail(a, t);
      continue;
    }
    if (a.kind === 'isle-push') {
      // 摆渡人协令：前 40% 玩家岛发令 → 光球传信 → 目标岛接收闪光，随后岛体滑出拖尾
      const [px_, py_] = proj(a.px, a.py);
      const [tx_, ty_] = proj(a.fx, a.fy);
      if (t < 0.4) {
        const ft = t / 0.4;
        // 虚线链路（呼吸闪烁）
        ctx.strokeStyle = `rgba(42,154,168,${0.35 + 0.3 * Math.sin(t * 40)})`;
        ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.moveTo(px_, py_); ctx.lineTo(tx_, ty_); ctx.stroke();
        ctx.setLineDash([]);
        // 玩家岛号令光环（扩散）
        ctx.strokeStyle = `rgba(42,154,168,${0.8 * (1 - ft)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(px_, py_, 10 + ft * 26, 0, Math.PI * 2); ctx.stroke();
        // 传信光球
        const bx = px_ + (tx_ - px_) * ft, by = py_ + (ty_ - py_) * ft;
        ctx.fillStyle = '#2a9aa8';
        ctx.shadowColor = '#2a9aa8'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(bx, by, 4, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      } else {
        if (t < 0.55) {
          // 接收闪光
          const ft = (t - 0.4) / 0.15;
          ctx.strokeStyle = `rgba(42,154,168,${0.9 * (1 - ft)})`;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(tx_, ty_, 8 + ft * 30, 0, Math.PI * 2); ctx.stroke();
        }
        drawSlideTrail(a, (t - 0.4) / 0.6);
      }
      continue;
    }
    if (a.kind === 'ram-strike') { drawRamStrike(a, t * a.dur); continue; }
    if (a.kind === 'wall-build' || a.kind === 'wall-break' || a.kind === 'wall-bump'
        || a.kind === 'wall-gold-crack' || a.kind === 'wall-gold-breach') { drawWallAnim(a, t); continue; }
    if (a.kind === 'ferry') {
      // 引渡·中段：木筏载军（4 名士卒 + 摆渡人），弧线飞渡
      const e = t * (2 - t);
      const bob = Math.sin(t * Math.PI) * T * 0.45;
      const [sx, sy] = proj(a.fx + (a.tx - a.fx) * e, a.fy + (a.ty - a.fy) * e);
      ctx.fillStyle = 'rgba(60,40,15,.15)';
      ctx.beginPath(); ctx.ellipse(sx, sy + 10, 16, 4, 0, 0, Math.PI * 2); ctx.fill();
      const ry = sy - bob;
      ctx.fillStyle = '#8a6a42';
      ctx.beginPath(); ctx.ellipse(sx, ry, 18, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a68458';
      ctx.beginPath(); ctx.ellipse(sx, ry - 1, 15, 3.4, 0, 0, Math.PI * 2); ctx.fill();
      drawSoldier(sx - 10, ry - 1, T / 115, 'sword');
      drawSoldier(sx - 4, ry - 1, T / 115, 'shield');
      drawSoldier(sx + 2, ry - 1, T / 115, 'sword');
      if (typeof drawFerryman === 'function') drawFerryman(sx + 10, ry - 1, T / 110);
    } else if (a.kind === 'slay') {
      // 屠戮：血色斩击 + 血雾
      const [sx, sy] = proj(a.wx, a.wy);
      const k = t;
      const r = 6 + k * T * 0.4;
      ctx.strokeStyle = `rgba(192,57,43,${0.95 * (1 - k)})`; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(sx - r, sy - r * 0.7 - 8); ctx.lineTo(sx + r, sy + r * 0.4 - 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + r * 0.7, sy - r - 8); ctx.lineTo(sx - r * 0.5, sy + r * 0.6 - 8); ctx.stroke();
      ctx.fillStyle = `rgba(176,40,32,${0.35 * (1 - k)})`;
      ctx.beginPath(); ctx.arc(sx, sy - 8, 8 + k * T * 0.35, 0, Math.PI * 2); ctx.fill();
    } else if (a.kind === 'volley' || a.kind === 'volley-out') {
      // 箭雨：volley=城头射向冲锋军团（攻城）；volley-out=我军弩手向外齐射（据守反击）
      const out = a.kind === 'volley-out';
      const [sx, sy] = proj(a.wx, a.wy);
      const [tx, ty] = out && a.tx !== undefined ? proj(a.tx, a.ty) : [sx + T * 0.54, sy - wallHeight() * 1.3];
      const n = a.n || 6;
      const unit = Math.max(0.72, Math.min(1.25, T / 100));
      const lift = wallHeight() * 1.3;
      ctx.save();
      for (let i = 0; i < n; i++) {
        const delay = i * 0.055;
        const k2 = (t - delay) / 0.44;
        if (k2 <= 0 || k2 >= 1) continue;
        let x0, y0, x1, y1;
        if (!out) {
          // 城头高处抛射到冲锋军团，落点略向两侧散开。
          x0 = sx + T * 0.54 + ((i % 3) - 1) * T * 0.11;
          y0 = sy - lift - (i % 4) * 7;
          x1 = sx + (i - (n - 1) / 2) * T * 0.085;
          y1 = sy - T * 0.08;
        } else {
          // 我军弩手向外齐射，箭束越过前沿落向敌阵。
          x0 = sx + (i - (n - 1) / 2) * T * 0.085;
          y0 = sy - T * 0.12;
          x1 = tx + ((i % 3) - 1) * T * 0.11;
          y1 = ty - (i % 4) * 7;
        }
        const arc = Math.sin(k2 * Math.PI) * T * (out ? 0.3 : 0.38);
        const cx = x0 + (x1 - x0) * k2;
        const cy = y0 + (y1 - y0) * k2 - arc;
        const pk = Math.max(0, k2 - 0.16);
        const px = x0 + (x1 - x0) * pk;
        const py = y0 + (y1 - y0) * pk - Math.sin(pk * Math.PI) * T * (out ? 0.3 : 0.38);
        const ang = Math.atan2(cy - py, cx - px);
        const fade = 0.95 - k2 * 0.2;
        ctx.strokeStyle = `rgba(86,63,34,${fade * 0.45})`; ctx.lineWidth = 2.4 * unit;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(cx, cy); ctx.stroke();
        ctx.save();
        ctx.translate(cx, cy); ctx.rotate(ang);
        ctx.strokeStyle = `rgba(76,54,28,${fade})`; ctx.lineWidth = 1.7 * unit;
        ctx.beginPath(); ctx.moveTo(-T * 0.12, 0); ctx.lineTo(T * 0.05, 0); ctx.stroke();
        ctx.fillStyle = `rgba(66,48,26,${fade})`;
        ctx.beginPath(); ctx.moveTo(T * 0.075, 0); ctx.lineTo(T * 0.02, -T * 0.022); ctx.lineTo(T * 0.02, T * 0.022); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = `rgba(196,160,98,${fade * 0.8})`; ctx.lineWidth = 1.2 * unit;
        ctx.beginPath(); ctx.moveTo(-T * 0.12, 0); ctx.lineTo(-T * 0.15, -T * 0.035);
        ctx.moveTo(-T * 0.12, 0); ctx.lineTo(-T * 0.15, T * 0.035); ctx.stroke();
        ctx.restore();
      }
      if (t > 0.5) {
        const k3 = Math.min(1, (t - 0.5) / 0.5);
        const ix = out ? tx : sx;
        const iy = out ? ty : sy - T * 0.06;
        ctx.globalAlpha = Math.max(0, 1 - k3);
        ctx.strokeStyle = out ? 'rgba(220,186,120,.8)' : 'rgba(190,54,40,.8)';
        ctx.lineWidth = 2 * unit;
        ctx.beginPath(); ctx.ellipse(ix, iy, T * (0.1 + k3 * 0.28), T * (0.045 + k3 * 0.12), 0, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = out ? 'rgba(210,178,116,.5)' : 'rgba(176,40,32,.45)';
        for (let i = 0; i < Math.min(4, Math.ceil(n / 3)); i++) {
          ctx.beginPath(); ctx.arc(ix + (i - 1.5) * T * 0.09, iy - 4 - k3 * T * 0.1,
            (2.5 + (i % 2)) * unit * (1 - k3 * 0.35), 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    } else if (a.kind === 'hire') {
      // 雇佣：金光降临 + 金屑升起
      const [sx, sy] = proj(a.wx, a.wy);
      const k = t;
      ctx.strokeStyle = `rgba(217,169,65,${0.8 * (1 - k)})`; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(sx, sy - 8, 6 + k * T * 0.5, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const ang = i * 1.256 + 0.6;
        const px = sx + Math.cos(ang) * (8 + k * 14), py = sy - 6 - k * 26 - i * 2;
        ctx.fillStyle = `rgba(232,200,110,${0.9 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(px, py, 1.8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (a.kind === 'clash') {
      if (!a.layer || a.layer === S.layer) drawClash(a, t);
    } else if (a.kind === 'siege-skirmish') {
      if (a.layer === S.layer) drawSiegeSkirmish(a, t);
    } else if (a.kind === 'boon-get') {
      // 天恩获得横幅：顶部弹卡（菱形图标 + 名称 + 所得），淡入驻留淡出
      const fade = Math.min(1, t * 5) * (t > 0.8 ? (1 - t) / 0.2 : 1);
      const w2 = 280, h2 = 54, x0 = VW / 2 - w2 / 2, y0 = VH * 0.10 - (1 - Math.min(1, t * 4)) * 16;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = 'rgba(255,250,235,.95)';
      ctx.fillRect(x0, y0, w2, h2);
      ctx.strokeStyle = a.color || '#c9a227'; ctx.lineWidth = 2.5;
      ctx.strokeRect(x0, y0, w2, h2);
      ctx.save(); ctx.translate(x0 + 28, y0 + h2 / 2); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = a.color || '#c9a227'; ctx.fillRect(-7, -7, 14, 14);
      ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = 1.5; ctx.strokeRect(-7, -7, 14, 14);
      ctx.restore();
      ctx.fillStyle = '#5a3a15'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`天恩 · ${a.name}`, x0 + 48, y0 + 23);
      ctx.font = '12px sans-serif'; ctx.fillStyle = '#7a6a45';
      ctx.fillText(a.text || '', x0 + 48, y0 + 41);
      ctx.restore();
    } else if (a.kind === 'thunder-cam') {
      // 轰雷画中画：小窗实况展示中层目标房遭雷击——木屋（透视地板 + 木墙，与中层地图同款
      // 配色/木纹）代替纯色背景；0~35% 劈落闪烁，35~60% 白闪，之后伤亡数字升起
      const w2 = 250, h2 = 160, x0 = VW / 2 - w2 / 2, y0 = VH * 0.14;
      const fade = Math.min(1, t * 5) * (t > 0.85 ? (1 - t) / 0.15 : 1);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = '#202838';
      ctx.fillRect(x0, y0, w2, h2);
      ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 2;
      ctx.strokeRect(x0, y0, w2, h2);
      ctx.fillStyle = '#e8dcba'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`中层 (${a.tx2},${a.ty2}) · 雷击落点`, x0 + w2 / 2, y0 + 16);
      // 中层木屋实况：透视木地板（前宽后窄）+ 后墙 + 右墙（复用 drawWall3D 的木墙画法）
      const FL = [x0 + 16, y0 + h2 - 15], FR = [x0 + w2 - 16, y0 + h2 - 15];
      const BL = [x0 + 60, y0 + h2 - 62], BR = [x0 + w2 - 60, y0 + h2 - 62];
      const fg = ctx.createLinearGradient(0, BL[1], 0, FL[1]);
      fg.addColorStop(0, '#f5ead0'); fg.addColorStop(1, '#e0d3b4');
      poly([FL, FR, BR, BL], fg);
      ctx.strokeStyle = 'rgba(160,120,70,.25)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(FL[0], FL[1]); ctx.lineTo(FR[0], FR[1]);
      ctx.lineTo(BR[0], BR[1]); ctx.lineTo(BL[0], BL[1]); ctx.closePath(); ctx.stroke();
      // 地板横向木纹
      ctx.strokeStyle = 'rgba(140,100,50,.18)'; ctx.lineWidth = 0.8;
      for (let i = 1; i < 6; i++) {
        const P1 = lerp2(FL, BL, i / 6), P2 = lerp2(FR, BR, i / 6);
        ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
      }
      // 前缘唇边（中层房间的南侧台阶）
      poly([FL, FR, [FR[0], FR[1] + 5], [FL[0], FL[1] + 5]], '#a68458');
      // 后墙与右墙（墙身 #b8956a / 内侧面 #a68458 / 顶面 #d9c4a0，与中层地图一致）
      drawWall3D(BL, BR, [0, 9]);
      drawWall3D(BR, FR, [-9, 0]);
      // 房内敌军（站在地板上，被雷劈的追兵）
      for (let i = 0; i < 4; i++) drawSoldier(x0 + w2 / 2 - 38 + i * 25, y0 + h2 - 34, 0.9, 'enemy');
      if (t < 0.55) {
        const flick = t < 0.35 ? 1 : (Math.sin(t * 90) > 0 ? 0.9 : 0.25);
        // 锯齿雷体：从窗顶劈向地板中央，先算路径，再画光晕 + 亮芯两层
        let bx2 = x0 + w2 / 2, by2 = y0 + 20, sd = 7;
        ctx.beginPath();
        ctx.moveTo(bx2, by2);
        while (by2 < y0 + h2 - 40) {
          sd = (sd * 9301 + 49297) % 233280;
          bx2 += (sd / 233280 - 0.5) * 36; by2 += 14;
          ctx.lineTo(bx2, by2);
        }
        ctx.strokeStyle = `rgba(250,240,160,${0.35 * flick})`; ctx.lineWidth = 8;
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,246,190,${flick})`; ctx.lineWidth = 4;
        ctx.stroke();
      }
      if (t >= 0.35 && t < 0.6) {
        ctx.fillStyle = `rgba(255,250,225,${0.75 * (1 - (t - 0.35) / 0.25)})`;
        ctx.fillRect(x0 + 2, y0 + 2, w2 - 4, h2 - 4);
      }
      if (t >= 0.5) {
        const k2 = (t - 0.5) / 0.5;
        ctx.font = `bold ${15 + Math.round(k2 * 3)}px sans-serif`;
        ctx.fillStyle = `rgba(220,70,50,${1 - k2 * 0.4})`;
        ctx.fillText(`-${a.dmg}`, x0 + w2 / 2, y0 + h2 - 46 - k2 * 20);
      }
      ctx.restore();
      // 雷击瞬间全屏冷白闪，随后只留画中画余震；不遮挡顶栏与操作按钮。
      if (t < 0.42) {
        const k2 = t < 0.16 ? 1 : Math.max(0, 1 - (t - 0.16) / 0.26);
        ctx.save();
        ctx.fillStyle = `rgba(255,250,224,${0.12 * k2 * (0.72 + 0.28 * Math.sin(t * 95))})`;
        ctx.fillRect(0, 0, VW, VH);
        ctx.restore();
      }
    } else if (a.kind === 'soulclash') {
      if (a.layer === 'lower' && S.layer === 'lower') drawSoulclash(a, t);
    } else if (a.kind === 'bolt') {
      // 龙骑士：短暂蓄光后高速贯射；平行弹道与十字命中火花强调“精准点杀”。
      const [p0x, p0y] = proj(a.fx, a.fy), [p1x, p1y] = proj(a.tx, a.ty);
      const dx = p1x - p0x, dy = p1y - p0y, len = Math.max(1, Math.hypot(dx, dy));
      const lane = a.lane || 0, ox = -dy / len * lane * 7, oy = dx / len * lane * 7;
      const x0 = p0x + ox, y0 = p0y - 10 + oy, x1 = p1x + ox, y1 = p1y - 10 + oy;
      if (t < 0.2) {
        const k = t / 0.2;
        ctx.strokeStyle = `rgba(120,204,255,${0.85 * (1 - k)})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x0, y0, 4 + k * 13, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = `rgba(230,249,255,${0.75 + 0.25 * Math.sin(k * Math.PI)})`;
        ctx.beginPath(); ctx.arc(x0, y0, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      const flight = Math.max(0, Math.min(1, (t - 0.1) / 0.58));
      if (flight > 0 && flight < 1) {
        const e = 1 - Math.pow(1 - flight, 3);
        const tail = Math.max(0, e - 0.32);
        const sx = x0 + dx * e, sy = y0 + dy * e;
        const bx = x0 + dx * tail, by = y0 + dy * tail;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(71,151,226,.28)'; ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(sx, sy); ctx.stroke();
        ctx.strokeStyle = 'rgba(181,229,255,.98)'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(sx, sy); ctx.stroke();
        const ux = dx / len, uy = dy / len, px = -uy, py = ux;
        ctx.fillStyle = '#f4fcff';
        ctx.beginPath(); ctx.moveTo(sx + ux * 8, sy + uy * 8);
        ctx.lineTo(sx - ux * 3 + px * 3.5, sy - uy * 3 + py * 3.5);
        ctx.lineTo(sx - ux * 3 - px * 3.5, sy - uy * 3 - py * 3.5); ctx.closePath(); ctx.fill();
      }
      if (t >= 0.63) {
        const k = Math.min(1, (t - 0.63) / 0.37), rr = 5 + k * 19;
        ctx.strokeStyle = `rgba(196,237,255,${0.9 * (1 - k)})`; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(x1, y1, rr, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${0.85 * (1 - k)})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x1 - rr, y1); ctx.lineTo(x1 + rr, y1);
        ctx.moveTo(x1, y1 - rr * 0.7); ctx.lineTo(x1, y1 + rr * 0.7); ctx.stroke();
      }
    } else if (a.kind === 'bomb') {
      const e = t;
      const tx = a.tx + (a.scatterX || 0), ty = a.ty + (a.scatterY || 0);
      const wx = a.fx + (tx - a.fx) * e, wy = a.fy + (ty - a.fy) * e;
      const [sx, sy] = proj(wx, wy);
      const BIG = !!a.big;
      const landAt = BIG ? 0.82 : 0.6;
      if (e < landAt) {
        // 飞行：抛物线 + 燃着的引线火花
        const h = Math.sin(e * Math.PI) * T * (BIG ? 1.0 : 0.7);
        const byy = sy - 6 - h;
        ctx.fillStyle = a.volley ? '#704131' : '#3a3a44';
        ctx.beginPath(); ctx.arc(sx, byy, BIG ? 6 : 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.beginPath(); ctx.arc(sx - 1.5, byy - 1.5, BIG ? 1.8 : 1.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(sx + 2, byy - 4); ctx.lineTo(sx + 4, byy - 7); ctx.stroke();
        const fl = 0.7 + 0.5 * Math.abs(Math.sin(e * 43));
        ctx.fillStyle = 'rgba(255,190,80,.95)';
        ctx.beginPath(); ctx.arc(sx + 4.5, byy - 8, (BIG ? 2.6 : 1.5) * fl, 0, Math.PI * 2); ctx.fill();
      } else {
        // 爆炸：火球 + 冲击环（大号加碎屑与浓烟）
        const k = (e - landAt) / (1 - landAt);
        ctx.fillStyle = `rgba(255,180,70,${(BIG ? 0.75 : 0.55) * (1 - k)})`;
        ctx.beginPath(); ctx.arc(sx, sy - 8, (BIG ? 14 : 8) + k * T * (BIG ? 0.7 : 0.45), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(192,57,43,${(BIG ? 0.8 : 0.7) * (1 - k)})`; ctx.lineWidth = BIG ? 3.5 : 2;
        ctx.beginPath(); ctx.arc(sx, sy - 8, (BIG ? 8 : 5) + k * T * (BIG ? 0.9 : 0.3), 0, Math.PI * 2); ctx.stroke();
        if (a.volley) {
          // 投弹手：多点散布、暖色破片与烟尘，和龙骑士的冷色直线贯射明确区分。
          for (let i = 0; i < 6; i++) {
            const ang = i * Math.PI / 3 + 0.25, r0 = 5 + k * T * 0.12, r1 = 9 + k * T * 0.38;
            ctx.strokeStyle = `rgba(238,112,48,${0.8 * (1 - k)})`; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(sx + Math.cos(ang) * r0, sy - 8 + Math.sin(ang) * r0 * 0.65);
            ctx.lineTo(sx + Math.cos(ang) * r1, sy - 8 + Math.sin(ang) * r1 * 0.65); ctx.stroke();
          }
          ctx.fillStyle = `rgba(92,82,78,${0.42 * (1 - k)})`;
          ctx.beginPath(); ctx.arc(sx - 5, sy - 13 - k * 13, 4 + k * 6, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(sx + 5, sy - 11 - k * 18, 3 + k * 5, 0, Math.PI * 2); ctx.fill();
        }
        if (BIG) {
          for (let i = 0; i < 8; i++) {
            const ang = i * 0.785 + 0.3;
            ctx.fillStyle = `rgba(90,60,30,${0.85 * (1 - k)})`;
            ctx.beginPath(); ctx.arc(sx + Math.cos(ang) * k * T * 0.55, sy - 8 - Math.sin(ang) * k * T * 0.38 - k * 14, 2.4 - k * 1.2, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = `rgba(120,110,100,${0.4 * (1 - k)})`;
          ctx.beginPath(); ctx.arc(sx - 7, sy - 14 - k * 20, 6 + k * 10, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(sx + 8, sy - 10 - k * 27, 5 + k * 9, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }
}

/* 用户视口（仅上/下层：无迷雾，允许查看远方）：拖拽平移 + 滚轮缩放（光标为心），双击回中。
 * 中层有战争迷雾，不提供。挂在 proj/unproj 上：绘制与命中测试自动一致。 */
const UCAM = { k: 1, ox: 0, oy: 0 };
function ucamReset() { UCAM.k = 1; UCAM.ox = 0; UCAM.oy = 0; }
// 下层地图尺寸远大于上层岛群；允许缩到全图总览，其他层仍保留较近的下限以免误触过小。
function ucamMinScale() { return S.layer === 'lower' ? 0.16 : 0.45; }
function proj(x, y) { return [OX + (x + y * PROJ_DX) * T, OY + y * PROJ_DY * T]; }
function lerp2(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

function fitCanvas() {
  if (!cv) return;
  const w = cv.clientWidth || 1200, h = cv.clientHeight || 600;
  const deviceScale = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  canvasRenderScale = Math.min(deviceScale, Math.sqrt(CANVAS_PIXEL_BUDGET / Math.max(1, w * h)));
  const pixelW = Math.max(1, Math.round(w * canvasRenderScale));
  const pixelH = Math.max(1, Math.round(h * canvasRenderScale));
  if (cv.width !== pixelW || cv.height !== pixelH) { cv.width = pixelW; cv.height = pixelH; }
  if (ctx && ctx.setTransform) ctx.setTransform(canvasRenderScale, 0, 0, canvasRenderScale, 0, 0);
  VW = w; VH = h;

  // 画布与指针仍使用全屏坐标。只在布局变化时测量 HUD 之间的取景区。
  const mobile = isMobileTouchLayout();
  const rail = $('#right-col'), atlas = $('#minimap');
  const right = rail.offsetLeft || VW;
  const bottom = mobile && !rail.offsetLeft ? rail.offsetTop : VH;
  mapView.x = mobile ? 0 : atlas.offsetLeft + atlas.offsetWidth;
  mapView.y = $('#topbar').offsetHeight + (mobile ? 100 : 0);
  mapView.w = right - mapView.x;
  mapView.h = bottom - mapView.y;
}

/* 依据世界范围设定视口（各层每次绘制前调用） */
function setView(minX, minY, worldW, worldH, topPad) {
  T = Math.min((VW - 60) / worldW, (VH - 60 - (topPad || 0)) / worldH);
  OX = (VW - worldW * T) / 2 - minX * T;
  OY = (VH - worldH * T) / 2 + (topPad || 0) / 2 - minY * T;
}

/* 平滑相机：各层相机函数只给目标值，实际值每帧指数趋近（跟随部队滑行，不跳变）。
 * 首次/显式 snap 时直接到位；未收敛且没有动画驱动渲染时，自驱动补齐剩余帧直至收敛 */
let camTx = null, camTy = null, camTt = null, camRAF = false;
let camCine = null, camCineUntil = 0;
/* 运镜锁定（如下层交汇生成）：把当前视角定住 durMs 毫秒，让玩家看清地图变化，到期自动滑回 */
function camCinematic(durMs) {
  camCine = { tOX: OX, tOY: OY, tT: T };
  camCineUntil = nowMs() + durMs;
}
/* 高级地标首次显现：转场结束后平滑聚焦，结束时沿用常规相机缓动回到玩家。 */
function queueLandmarkFocus(layer, wx, wy, id, delayMs, durMs) {
  if (typeof requestAnimationFrame !== 'function') return;
  ucamReset();
  // 地标运镜允许暂时把玩家移出画面；否则跳跃后的“确保玩家入镜”会抵消镜头聚焦。
  camKeepInView = false;
  pushAnim({ kind: 'landmark-focus', id, layer, wx, wy, delay: delayMs || 0, dur: durMs || 2200 });
  startAnims();
}
function activeLandmarkFocus(layer) {
  const now = nowMs();
  return anims.find(a => a.kind === 'landmark-focus' && a.layer === layer
    && now >= a.start && now < a.start + a.dur) || null;
}
/* 屏外地标方向信标：从军团当前位置出发，把目标投影钉在可用地图区域边缘。 */
function drawLandmarkArrow(wx, wy, label, color) {
  const [tx, ty] = proj(wx, wy);
  const bounds = { l: mapView.x + 20, r: mapView.x + mapView.w - 20,
    t: mapView.y + 20, b: mapView.y + mapView.h - 20 };
  if (!isMobileTouchLayout()) {
    const tip = $('#tip-panel');
    if (tip && !tip.classList.contains('collapsed')) bounds.t = Math.max(bounds.t, tip.getBoundingClientRect().bottom + 12);
    const treasure = $('#panel-bc').getBoundingClientRect();
    if (treasure.height) bounds.b = Math.min(bounds.b, treasure.top - 12);
  }
  if (tx >= bounds.l && tx <= bounds.r && ty >= bounds.t && ty <= bounds.b) return;
  // 不能从「可视区中心」推算方向：相机拉到边缘后，地标会被错误地钉在上边中段。
  // 以当前军团的投影位置为射线起点，屏外箭头才会落在目标实际所在的边/角。
  let anchor = null;
  if (S.layer === 'lower' && S.lower && typeof lowerPlat === 'function') {
    const p = lowerPlat(S.lower.plat); if (p) anchor = proj(p.x, p.y);
  } else if (S.layer === 'upper' && S.upper && typeof skyIsl === 'function') {
    const p = skyIsl(S.upper.playerIsl); if (p) anchor = proj(p.x, p.y);
  }
  const cx = anchor && anchor[0] >= bounds.l && anchor[0] <= bounds.r && anchor[1] >= bounds.t && anchor[1] <= bounds.b
    ? anchor[0] : (bounds.l + bounds.r) / 2;
  const cy = anchor && anchor[0] >= bounds.l && anchor[0] <= bounds.r && anchor[1] >= bounds.t && anchor[1] <= bounds.b
    ? anchor[1] : (bounds.t + bounds.b) / 2;
  const dx = tx - cx, dy = ty - cy;
  if (Math.abs(dx) + Math.abs(dy) < 1) return;
  const sx = dx ? (dx > 0 ? bounds.r - cx : bounds.l - cx) / dx : Infinity;
  const sy = dy ? (dy > 0 ? bounds.b - cy : bounds.t - cy) / dy : Infinity;
  const k = Math.max(0, Math.min(Math.abs(sx), Math.abs(sy)));
  const x = cx + dx * k, y = cy + dy * k;
  const ang = Math.atan2(dy, dx), pulse = 0.78 + 0.22 * Math.sin(nowMs() / 320);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 10 * pulse;
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-7, -7); ctx.lineTo(-3, 0); ctx.lineTo(-7, 7); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = Math.min(118, ctx.measureText(label).width + 16);
  const lx = Math.max(bounds.l + tw / 2, Math.min(bounds.r - tw / 2, x));
  const ly = Math.max(bounds.t + 12, Math.min(bounds.b - 12, y + (dy < 0 ? 20 : -20)));
  ctx.fillStyle = 'rgba(20,24,38,.76)'; ctx.beginPath(); ctx.roundRect(lx - tw / 2, ly - 10, tw, 20, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.shadowColor = color; ctx.shadowBlur = 5; ctx.fillText(label, lx, ly);
  ctx.restore();
}
function camSet(tOX, tOY, tT, snap) {
  if (camCine && nowMs() < camCineUntil) { tOX = camCine.tOX; tOY = camCine.tOY; tT = camCine.tT; }
  if (S.layer !== 'mid') {   // 用户视口（上/下层）：并入平滑相机目标，T 变化则一切 T 尺寸同步缩放
    tOX = tOX * UCAM.k + UCAM.ox; tOY = tOY * UCAM.k + UCAM.oy; tT = tT * UCAM.k;
    // 跳跃/瞬移后（camKeepInView）：目标相机下玩家必须落在视口内——修正平移把玩家拉回，缩放保留
    if (camKeepInView) {
      const p = S.layer === 'upper'
        ? (S.upper && typeof skyIsl === 'function' ? skyIsl(S.upper.playerIsl) : null)
        : (S.lower && typeof lowerPlat === 'function' ? lowerPlat(S.lower.plat) : null);
      if (p) {
        const left = mapView.x + 40, right = mapView.x + mapView.w - 40;
        const top = mapView.y + 40, bottom = mapView.y + mapView.h - 40;
        // 修正直接写回 UCAM 平移（永久生效）：目标相机下玩家必须落在视口内，缩放保留
        for (let pass = 0; pass < 2; pass++) {
          const sx = tOX + (p.x + p.y * PROJ_DX) * tT;
          const sy = tOY + p.y * PROJ_DY * tT;
          if (sx < left) { const d = left - sx; UCAM.ox += d; tOX += d; }
          else if (sx > right) { const d = sx - right; UCAM.ox -= d; tOX -= d; }
          if (sy < top) { const d = top - sy; UCAM.oy += d; tOY += d; }
          else if (sy > bottom) { const d = sy - bottom; UCAM.oy -= d; tOY -= d; }
        }
      }
    }
  }
  if (snap || camTt === null) { OX = tOX; OY = tOY; T = tT; }
  else {
    const k = 0.13;
    OX += (tOX - OX) * k; OY += (tOY - OY) * k; T += (tT - T) * k;
    if (Math.abs(tOX - OX) < 1) OX = tOX;
    if (Math.abs(tOY - OY) < 1) OY = tOY;
    if (Math.abs(tT - T) < 0.5) T = tT;
    // 相机已收敛且玩家在视口内 → 解除跳跃拉回（恢复自由平移）；未收敛则保持标记，下一帧继续修正
    if (camKeepInView && OX === tOX && OY === tOY) {
      const p = S.layer === 'upper'
        ? (S.upper && typeof skyIsl === 'function' ? skyIsl(S.upper.playerIsl) : null)
        : (S.lower && typeof lowerPlat === 'function' ? lowerPlat(S.lower.plat) : null);
      if (p) {
        const sxNow = OX + (p.x + p.y * PROJ_DX) * T;
        const syNow = OY + p.y * PROJ_DY * T;
        if (sxNow >= mapView.x + 40 && sxNow <= mapView.x + mapView.w - 40 &&
            syNow >= mapView.y + 40 && syNow <= mapView.y + mapView.h - 40) camKeepInView = false;
      }
    }
  }
  camTx = tOX; camTy = tOY; camTt = tT;
  if ((OX !== tOX || OY !== tOY || T !== tT) && typeof requestAnimationFrame === 'function' && !camRAF) {
    camRAF = true;
    const step = () => {
      if (OX === camTx && OY === camTy && T === camTt) { camRAF = false; return; }
      try { if (!animRunning) drawMap(); }   // 动画已驱动绘制；结束后相机仍继续收敛
      catch (e) { camRAF = false; return; }   // 单帧异常不冻结相机：复位标记，下次 camSet 可重启平滑
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

/* 跳跃/瞬移后把玩家拉回视野：用户拉远/平移时，跟随目标可能被带出屏幕——
 * 置位标记后，相机收敛期内每次 camSet 都校验目标相机下玩家的屏幕位置并修正平移；
 * 玩家入画即自动解除（尊重用户随后的自由平移） */
let camKeepInView = false;
function ucamKeepPlayerInView() { camKeepInView = true; }

/* 中层跟随相机：宽屏在地图边缘多展示内侧，窄屏优先保证相邻房间可点。 */
function setCamera() {
  const p = S.player;
  if (S.pendingCell === 'relay' && relayPreview) {
    const { gate, steps } = relayPreview;
    const scale = Math.min(mapView.w / (steps * 2 + 2), mapView.h / ((steps * 2 + 2) * PROJ_DY));
    camSet(mapView.x + mapView.w / 2 - (gate.x + .5 + (gate.y + .5) * PROJ_DX) * scale,
      mapView.y + mapView.h / 2 - (gate.y + .5) * PROJ_DY * scale, scale);
    return;
  }
  // 行军动画期间追踪部队的视觉位置（而非逻辑落点），相机与部队同节拍
  let ox = 0, oy = 0;
  const wa = anims.find(a => a.kind === 'walk-player');
  if (wa) [ox, oy] = walkOffset(wa);
  const px = p.x + ox, py = p.y + oy;
  const compact = mapView.w < 600 || mapView.h < 360;
  const ranged = S.pendingCell === 'strike' || S.pendingCell === 'bomb';
  const tT = compact ? Math.min(mapView.w / (ranged ? 5.2 : 4.2), mapView.h / (ranged ? 3.2 : 2))
    : Math.min(VW / 8.5, VH / 4.5, mapView.w / 5.2);
  const fx = (px + 0.5) / CONFIG.W, fy = (py + 0.5) / CONFIG.H;
  const cx = mapView.x + mapView.w * (compact ? 0.5 : 0.5 + (fx - 0.5) * 0.16);
  const cy = mapView.y + mapView.h * (compact ? 0.5 : 0.47 + (fy - 0.5) * 0.18);
  camSet(cx - (px + 0.5 + (py + 0.5) * PROJ_DX) * tT,
         cy - (py + 0.5) * PROJ_DY * tT + wallHeight() * 0.4, tT);
}

function poly(pts, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}

function drawWall3D(A, B, off) {
  const up = [0, -wallHeight()];
  const A2 = [A[0] + off[0], A[1] + off[1]], B2 = [B[0] + off[0], B[1] + off[1]];
  const Au = [A[0] + up[0], A[1] + up[1]], Bu = [B[0] + up[0], B[1] + up[1]];
  const A2u = [A2[0] + up[0], A2[1] + up[1]], B2u = [B2[0] + up[0], B2[1] + up[1]];
  poly([A, B, Bu, Au], '#b8956a');
  poly([A2, B2, B2u, A2u], '#a68458');
  ctx.strokeStyle = 'rgba(100,70,30,.30)'; ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const P1 = lerp2(A2, B2, i / 6), P2 = lerp2(A2u, B2u, i / 6);
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
  }
  poly([A, A2, A2u, Au], '#c9b080');
  poly([B, B2, B2u, Bu], '#c9b080');
  poly([Au, Bu, B2u, A2u], '#d9c4a0', 'rgba(120,80,40,.30)');
}

/* 金城墙：大本营专属——亮金、深铜护带与城垛，刻意与褐色木墙拉开材质差异。 */
function drawGoldWall(A, B, off, hp) {
  const GH = wallHeight() * 1.65;
  const up = [0, -GH];
  const A2 = [A[0] + off[0], A[1] + off[1]], B2 = [B[0] + off[0], B[1] + off[1]];
  const Au = [A[0] + up[0], A[1] + up[1]], Bu = [B[0] + up[0], B[1] + up[1]];
  const A2u = [A2[0] + up[0], A2[1] + up[1]], B2u = [B2[0] + up[0], B2[1] + up[1]];
  poly([A, B, Bu, Au], '#d99a1b', '#59350e', 1.3);     // 正面：饱和亮金
  poly([A2, B2, B2u, A2u], '#6d3b10', '#3e240b', 1.2); // 背面：深铜，不再近似木褐
  poly([A, A2, A2u, Au], '#f5c941', '#6b420e', 1.1);   // 侧头：金属高光
  poly([B, B2, B2u, Bu], '#f5c941', '#6b420e', 1.1);
  poly([Au, Bu, B2u, A2u], '#fff0a5', '#70450f', 1.2); // 顶面：近白金
  // 城垛：加高的镀金垛口，远看也能一眼分辨王城墙。
  for (let i = 0; i < 6; i += 2) {
    const P = lerp2(Au, Bu, i / 6), Q = lerp2(Au, Bu, (i + 0.9) / 6);
    poly([P, Q, [Q[0], Q[1] - 7], [P[0], P[1] - 7]], '#ffe47c', '#70450f', 1);
  }
  // 深铜护带与铆钉：金属城墙的规律结构，普通木墙只有竖向木板纹。
  ctx.strokeStyle = 'rgba(86,47,10,.82)'; ctx.lineWidth = 2;
  for (const fy of [0.25, 0.7]) {
    const P1 = lerp2(A, Au, fy), P2 = lerp2(B, Bu, fy);
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
  }
  ctx.fillStyle = '#fff3aa'; ctx.strokeStyle = '#7a480d'; ctx.lineWidth = 0.8;
  for (let i = 1; i < 6; i++) {
    const P = lerp2(lerp2(A, Au, 0.47), lerp2(B, Bu, 0.47), i / 6);
    ctx.beginPath(); ctx.arc(P[0], P[1], 1.45, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  if (hp < wallStrength()) {
    // 裂缝态：正面一道锯齿裂纹从上贯下
    ctx.strokeStyle = 'rgba(70,45,10,.75)'; ctx.lineWidth = 1.6;
    const M = lerp2(A, B, 0.5), Mt = lerp2(Au, Bu, 0.45);
    ctx.beginPath();
    ctx.moveTo(Mt[0], Mt[1]);
    ctx.lineTo(Mt[0] - 3, Mt[1] + (M[1] - Mt[1]) * 0.6);
    ctx.lineTo(Mt[0] + 3, Mt[1] + (M[1] - Mt[1]) * 0.8);
    ctx.lineTo(M[0] - 1, M[1]);
    ctx.stroke();
    // 崩落的金屑
    ctx.fillStyle = 'rgba(217,180,95,.8)';
    ctx.beginPath(); ctx.arc(M[0] - 4, M[1] - 2, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(M[0] + 3, M[1] - 1, 1.4, 0, Math.PI * 2); ctx.fill();
  }
}

/* 邻近格的雾会压到高于地面的城墙上；雾后重描金墙，保持公开地标完整可读。 */
function redrawBaseGoldWalls() {
  if (!S.basePos) return;
  const r = room(S.basePos.x, S.basePos.y);
  const x = r.x, y = r.y;
  const drawSide = (dir) => {
    let A, B, off, nx = x, ny = y;
    if (dir === 'n') {
      A = proj(x, y); B = proj(x + 1, y); ny--;
      off = [PROJ_DX * T * WALL_T, PROJ_DY * T * WALL_T];
    } else if (dir === 's') {
      A = proj(x, y + 1); B = proj(x + 1, y + 1); ny++;
      off = [-PROJ_DX * T * WALL_T, -PROJ_DY * T * WALL_T];
    } else if (dir === 'w') {
      A = proj(x, y); B = proj(x, y + 1); nx--;
      off = [WALL_T * T, 0];
    } else {
      A = proj(x + 1, y); B = proj(x + 1, y + 1); nx++;
      off = [-WALL_T * T, 0];
    }
    const key = edgeKey(x, y, nx, ny);
    const hp = shownGoldHp(key);
    if (hp) drawGoldWall(A, B, off, hp);
    else if (!inMap(nx, ny)) drawGoldWall(A, B, off, 2); // 地图边缘的天然金外墙
  };
  for (const dir of ['n', 'w', 's', 'e']) drawSide(dir);
}

function drawRubble(A, B, seed) {
  let s = seed * 7919 + 13;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const colors = ['#c9b080', '#b8956a', '#d4c498', '#a68458'];
  for (let i = 0; i < 6; i++) {
    const t = 0.3 + rnd() * 0.4;
    const P = lerp2(A, B, t);
    const w = (3 + rnd() * 6), h = (2 + rnd() * 4);
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.beginPath();
    ctx.moveTo(P[0] - w, P[1]);
    ctx.lineTo(P[0], P[1] - h);
    ctx.lineTo(P[0] + w, P[1]);
    ctx.closePath(); ctx.fill();
  }
  const p22 = lerp2(A, B, 0.22), p05 = lerp2(A, B, 0.05);
  poly([p05, p22, [p22[0], p22[1] - wallHeight() * 0.45], [p05[0], p05[1] - wallHeight() * 0.6]], '#a68458');
  const p78 = lerp2(A, B, 0.78), p95 = lerp2(A, B, 0.95);
  poly([p78, p95, [p95[0], p95[1] - wallHeight() * 0.55], [p78[0], p78[1] - wallHeight() * 0.4]], '#a68458');
}

/* 营寨：实体帐篷模型（帆布帐 + 开口 + 旗杆小旗） */
function drawCamp(cx, cy, sc) {
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(sc, sc);
  ctx.fillStyle = 'rgba(60,40,15,.25)';
  ctx.beginPath(); ctx.ellipse(0, 1.5, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
  // 帐篷侧面（后坡面）
  ctx.fillStyle = '#8a9455';
  ctx.beginPath(); ctx.moveTo(-13, 1); ctx.lineTo(3, -12); ctx.lineTo(13, 1); ctx.closePath(); ctx.fill();
  // 帐篷正面（主坡面）
  ctx.fillStyle = '#a8b46a';
  ctx.beginPath(); ctx.moveTo(-10, 1); ctx.lineTo(0, -14); ctx.lineTo(10, 1); ctx.closePath(); ctx.fill();
  // 中脊线
  ctx.strokeStyle = '#6a743f'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(3, -12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, 1); ctx.stroke();
  // 帐门（深色开口）
  ctx.fillStyle = '#4a3f2a';
  ctx.beginPath(); ctx.moveTo(-3.5, 1); ctx.lineTo(0, -6); ctx.lineTo(3.5, 1); ctx.closePath(); ctx.fill();
  // 门帘卷起一角
  ctx.fillStyle = '#a8b46a';
  ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(3.5, 1); ctx.lineTo(1.2, 1); ctx.closePath(); ctx.fill();
  // 旗杆 + 小旗
  ctx.strokeStyle = '#5a4526'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, -21); ctx.stroke();
  ctx.fillStyle = '#3f6fb5';
  ctx.beginPath(); ctx.moveTo(0, -21); ctx.lineTo(7, -19); ctx.lineTo(0, -17); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/* 设施图标（替代 emoji）：裂缝/传送阵/甬道/宝箱/密封/大本营/撤退旗 */
function drawIcon(x, y, sc, kind) {
  ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
  // 地面落影（所有设施统一，托出立体感）
  ctx.fillStyle = 'rgba(60,40,15,.25)';
  ctx.beginPath(); ctx.ellipse(0, 1.4, kind === 'base' ? 9 : 7, 2.2, 0, 0, Math.PI * 2); ctx.fill();
  if (kind === 'xbcamp') {
    // 弩手营：木靶架（圆靶）+ 斜靠的弩
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-3, -10); ctx.stroke();   // 靶架腿
    ctx.beginPath(); ctx.moveTo(1, 0); ctx.lineTo(-1, -10); ctx.stroke();
    ctx.fillStyle = '#e8d8b0'; ctx.beginPath(); ctx.arc(-2, -11, 4, 0, Math.PI * 2); ctx.fill();   // 靶面
    ctx.strokeStyle = '#a03024'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(-2, -11, 2.6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#a03024'; ctx.beginPath(); ctx.arc(-2, -11, 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5a4326'; ctx.lineWidth = 1.8;   // 弩：横臂 + 斜身
    ctx.beginPath(); ctx.moveTo(4, -13); ctx.lineTo(9, -8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3, -11); ctx.lineTo(8, -6); ctx.stroke();
    ctx.restore(); return;
  }
  if (kind === 'crack') {
    // 裂缝：悬浮天蓝旋涡 + 光晕（与上层「天空之城」同色系；紫色留给下层甬道）
    const glow = ctx.createRadialGradient(0, -4, 1, 0, -4, 9);
    glow.addColorStop(0, 'rgba(130,185,245,.7)'); glow.addColorStop(1, 'rgba(60,110,190,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -4, 9, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = `rgba(90,150,225,${0.95 - i * 0.22})`; ctx.lineWidth = 2 - i * 0.4;
      ctx.beginPath(); ctx.arc(0, -4, 3 + i * 2.6, i * 1.1, i * 1.1 + Math.PI * 1.5); ctx.stroke();
    }
    ctx.fillStyle = '#12203c'; ctx.beginPath(); ctx.arc(0, -4, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8dcf8'; ctx.beginPath(); ctx.arc(0, -4, 1.1, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'tunnel') {
    // 暗黑甬道：深渊洞口（径向渐变出纵深）+ 上升紫雾
    const g = ctx.createRadialGradient(0, -0.5, 0.5, 0, 0, 8);
    g.addColorStop(0, '#05030a'); g.addColorStop(0.65, '#1a1226'); g.addColorStop(1, '#3a2a5a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 4.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#9a5fc0'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 4.4, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,160,250,.5)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.ellipse(0, -0.6, 5.2, 2.8, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.fillStyle = 'rgba(150,110,220,.55)';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-2 + i * 2, -3.5 - i * 1.8, 0.9, 0, Math.PI * 2); ctx.fill(); }
  } else if (kind === 'chest') {
    // 宝箱：弧形箱盖 + 铜皮包边 + 锁孔 + 缝口宝光
    // 箱体
    ctx.fillStyle = '#6e3f1c';
    ctx.beginPath(); ctx.moveTo(-8, -1.5); ctx.lineTo(8, -1.5); ctx.lineTo(8, 5.5); ctx.lineTo(-8, 5.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a5426'; ctx.fillRect(-8, -1.5, 16, 1.6);          // 箱口沿
    // 弧形箱盖（外深内浅两层，出弧面感）
    ctx.fillStyle = '#a8743a';
    ctx.beginPath(); ctx.moveTo(-8, -1.5); ctx.quadraticCurveTo(-8, -8.8, 0, -8.8); ctx.quadraticCurveTo(8, -8.8, 8, -1.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c8924e';
    ctx.beginPath(); ctx.moveTo(-8, -1.5); ctx.quadraticCurveTo(-8, -6.6, 0, -6.6); ctx.quadraticCurveTo(8, -6.6, 8, -1.5); ctx.closePath(); ctx.fill();
    // 铜皮包边：中竖带 + 横箍 + 两侧包角
    ctx.fillStyle = '#d9a441';
    ctx.fillRect(-1.3, -8.8, 2.6, 14.3);
    ctx.fillRect(-8, 1.4, 16, 1.5);
    ctx.fillRect(-8, -1.5, 1.7, 7); ctx.fillRect(6.3, -1.5, 1.7, 7);
    // 锁孔
    ctx.fillStyle = '#5a3a10';
    ctx.beginPath(); ctx.arc(0, -0.5, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-0.6, -0.5, 1.2, 2.6);
    // 缝口宝光：箱里透出一线金
    ctx.fillStyle = 'rgba(255,220,120,.8)'; ctx.fillRect(-6.4, -1.9, 12.8, 0.8);
  } else if (kind === 'base') {
    // 大本营：双塔城堡（雉堞+城门）+ 红旗
    ctx.fillStyle = '#6e5540';
    ctx.fillRect(-7, -5, 4.5, 9); ctx.fillRect(2.5, -5, 4.5, 9);
    ctx.fillRect(-4.5, -2, 9, 6);
    ctx.fillStyle = '#8a7057';
    for (let i = 0; i < 2; i++) { ctx.fillRect(-7 + i * 2.5, -7, 1.6, 2); ctx.fillRect(2.5 + i * 2.5, -7, 1.6, 2); }
    ctx.fillRect(-4.5, -4, 9, 2);
    ctx.fillStyle = '#4a3524';
    ctx.beginPath(); ctx.arc(0, 4, 2.4, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#4a3524'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -12); ctx.stroke();
    ctx.fillStyle = '#b03a2e';
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(6, -10.3); ctx.lineTo(0, -8.6); ctx.closePath(); ctx.fill();
  } else if (kind === 'arsenal') {
    // 军械库：木架、长枪与金属盾牌；军械库被焚毁后不再绘制
    ctx.fillStyle = '#6e4a2b'; ctx.fillRect(-8, -7, 2, 13); ctx.fillRect(6, -7, 2, 13);
    ctx.strokeStyle = '#9a6b3a'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-8, -5); ctx.lineTo(8, -5); ctx.moveTo(-8, 1); ctx.lineTo(8, 1); ctx.stroke();
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-4, 4); ctx.lineTo(3, -11); ctx.moveTo(-1, 5); ctx.lineTo(6, -10); ctx.stroke();
    ctx.fillStyle = '#a8adb8'; ctx.beginPath(); ctx.arc(4, -2, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6c7180'; ctx.lineWidth = 0.8; ctx.stroke();
  } else if (kind === 'watchtower') {
    ctx.fillStyle = '#75604a'; ctx.fillRect(-6, -9, 12, 14);
    ctx.fillStyle = '#b58a47'; ctx.fillRect(-9, -11, 18, 3);
    ctx.fillStyle = '#5a4326'; ctx.fillRect(-3, -5, 6, 10);
    ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(0, -17); ctx.stroke();
    ctx.fillStyle = '#3f6fb5'; ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(7, -15); ctx.lineTo(0, -13); ctx.closePath(); ctx.fill();
  } else if (kind === 'retreat') {
    // 撤退旗：绿绸旗 + 旗座
    ctx.fillStyle = '#6a4a2f'; ctx.fillRect(-2, 0, 4, 2);
    ctx.strokeStyle = '#5a4526'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(0, -11); ctx.stroke();
    ctx.fillStyle = '#5da85f';
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(4.5, -10, 8, -7.6);
    ctx.quadraticCurveTo(4.5, -6.2, 0, -4.2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3e7a44'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.quadraticCurveTo(4.5, -10, 8, -7.6);
    ctx.quadraticCurveTo(4.5, -6.2, 0, -4.2); ctx.closePath(); ctx.stroke();
  } else if (kind === 'shop') {
    // 商店（元气骑士风柜台）：红白条纹大伞棚 + 梯形木柜台 + 台上三件货
    // 棚柱
    ctx.strokeStyle = '#6a4a2f'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-11, 6); ctx.lineTo(-11, -11); ctx.moveTo(11, 6); ctx.lineTo(11, -11); ctx.stroke();
    // 雨棚：条纹顶 + 波浪檐
    ctx.fillStyle = '#b03a2e'; ctx.fillRect(-12.5, -14.5, 25, 5.5);
    ctx.fillStyle = '#f0e6d0';
    for (let i = 0; i < 4; i++) ctx.fillRect(-12.5 + i * 6.4 + 3.2, -14.5, 3.2, 5.5);
    ctx.fillStyle = '#b03a2e';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(-10 + i * 5, -9, 2.5, 0, Math.PI); ctx.fill(); }
    ctx.fillStyle = '#f0e6d0';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-7.5 + i * 5, -9, 2.5, 0, Math.PI); ctx.fill(); }
    // 柜台：台面 + 梯形前板（带板缝）
    ctx.fillStyle = '#c9a06a'; ctx.fillRect(-10, -3, 20, 2.6);
    ctx.fillStyle = '#8a6a42';
    ctx.beginPath(); ctx.moveTo(-10, -0.4); ctx.lineTo(10, -0.4); ctx.lineTo(8.4, 6.5); ctx.lineTo(-8.4, 6.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e5232'; ctx.fillRect(-8.4, 5, 16.8, 1.5);
    ctx.strokeStyle = 'rgba(60,40,15,.45)'; ctx.lineWidth = 0.8;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 5.6, -0.4); ctx.lineTo(i * 4.7, 6.5); ctx.stroke(); }
    // 台上三件货：炸弹 / 药水 / 卷轴
    ctx.fillStyle = '#3a3a44'; ctx.beginPath(); ctx.arc(-6, -5.4, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-5, -7.4); ctx.quadraticCurveTo(-3.4, -9.4, -4.2, -10.4); ctx.stroke();
    ctx.fillStyle = '#b03a2e'; ctx.fillRect(-0.9, -8.2, 2.4, 4.6);
    ctx.fillStyle = '#e8728a'; ctx.fillRect(-0.9, -6.4, 2.4, 1.6);
    ctx.fillStyle = '#d8cba8'; ctx.fillRect(-0.5, -9.4, 1.4, 1.4);
    ctx.fillStyle = '#e8d8a8'; ctx.fillRect(4, -7.2, 4.6, 3.6);
    ctx.strokeStyle = '#a8763a'; ctx.lineWidth = 0.8; ctx.strokeRect(4, -7.2, 4.6, 3.6);
    ctx.fillStyle = '#a8763a'; ctx.fillRect(5.8, -7.2, 1, 3.6);
  }
  ctx.restore();
}

/* Canvas 立体士兵：颜色先区分阵营，武器轮廓再区分兵种；ay 为脚下位置。 */
function drawSoldier(ax, ay, sc, kind) {
  const enemy = kind === 'enemy' || kind.startsWith('enemy-');
  const type = enemy ? (kind.split('-')[1] || 'sword') : kind;
  const enemyBodies = { sword: '#b03a2e', shield: '#8f342c', dragoon: '#bd552f', bomber: '#8d3f55' };
  const C = enemy
    ? { helm: '#5a1f18', body: enemyBodies[type] || '#b03a2e', legs: '#6f251f', skin: '#d98f72' }
    : { helm: '#d9a441', body: '#3f6fb5', legs: '#2c4f84', skin: '#f0c795' };
  if (!enemy && type === 'dragoon') C.body = '#5a8fd0';
  if (!enemy && type === 'bomber') C.body = '#4a7ab8';
  if (!enemy && type === 'xbow') C.body = '#6a8a4a';
  ctx.save();
  ctx.translate(ax, ay); ctx.scale(sc, sc);
  ctx.fillStyle = 'rgba(60,40,15,.25)';
  ctx.beginPath(); ctx.ellipse(0, 0.5, 5, 1.8, 0, 0, Math.PI * 2); ctx.fill();
  if (type === 'dragoon') {
    ctx.fillStyle = enemy ? '#8d4939' : '#9fc2e8';
    ctx.beginPath(); ctx.moveTo(-4, -12); ctx.lineTo(-10, -17); ctx.lineTo(-5, -8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(4, -12); ctx.lineTo(10, -17); ctx.lineTo(5, -8); ctx.fill();
  }
  ctx.fillStyle = C.legs;
  ctx.fillRect(-3.5, -8, 3, 8); ctx.fillRect(0.5, -8, 3, 8);
  ctx.fillStyle = C.body;
  ctx.fillRect(-4.5, -17, 9, 10);
  ctx.fillStyle = C.skin;
  ctx.beginPath(); ctx.arc(0, -20, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.helm;
  ctx.beginPath(); ctx.arc(0, -21, 4, Math.PI, 0); ctx.fill();
  ctx.fillRect(-4, -21.5, 8, 1.8);
  if (enemy) {
    ctx.beginPath(); ctx.moveTo(-3.5, -22); ctx.lineTo(-6, -26); ctx.lineTo(-2, -23.5); ctx.fill();
    ctx.beginPath(); ctx.moveTo(3.5, -22); ctx.lineTo(6, -26); ctx.lineTo(2, -23.5); ctx.fill();
  }
  if (type === 'sword') {
    ctx.strokeStyle = enemy ? '#f0b0a0' : '#dfe6f2'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(5, -14); ctx.lineTo(8.5, -24); ctx.stroke();
    ctx.strokeStyle = enemy ? '#5a241f' : '#8a6d3b'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(5, -14); ctx.lineTo(7, -12); ctx.stroke();
  } else if (type === 'shield') {
    // 长枪兵保留大盾轮廓，同时以越过头顶的长枪强化“前排克骑”。
    ctx.fillStyle = enemy ? '#6f5d5b' : '#8a97a8';
    ctx.fillRect(2.5, -17, 6.5, 10);
    ctx.strokeStyle = enemy ? '#d9aaa0' : '#e3e9f2'; ctx.lineWidth = 1;
    ctx.strokeRect(2.5, -17, 6.5, 10);
    ctx.strokeStyle = enemy ? '#d98c7a' : '#c9d6e8'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-5, -2); ctx.lineTo(-7.5, -27); ctx.stroke();
    ctx.fillStyle = '#d7d7d0';
    ctx.beginPath(); ctx.moveTo(-7.5, -27); ctx.lineTo(-9, -23.5); ctx.lineTo(-6, -23.5); ctx.fill();
  } else if (type === 'dragoon') {
    ctx.strokeStyle = enemy ? '#f0b0a0' : '#c9d6e8'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(5.5, -1); ctx.lineTo(9, -27); ctx.stroke();
    ctx.fillStyle = '#d7d7d0';
    ctx.beginPath(); ctx.moveTo(9, -27); ctx.lineTo(7.2, -23.2); ctx.lineTo(10.5, -23.6); ctx.fill();
  } else if (type === 'bomber') {
    ctx.fillStyle = enemy ? '#2e2028' : '#3a3a44';
    ctx.beginPath(); ctx.arc(7, -14, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = enemy ? '#ef704d' : '#c9a227'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(7, -17.5); ctx.lineTo(8.5, -20); ctx.stroke();
  } else if (type === 'xbow') {
    // 弩：横臂 + 竖身，端在胸前
    ctx.strokeStyle = '#5a4326'; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.moveTo(3.5, -15); ctx.lineTo(9.5, -15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6.5, -17.5); ctx.lineTo(6.5, -12); ctx.stroke();
  }
  ctx.restore();
}

/* 主帅立绘：约 1.45 倍身高 + 脚下发光光环 + 披风 + 专属冠帽/兵器，与小兵明显区分 */
function drawCommander(ax, ay, sc, id) {
  const P = {
    yan:  { cape: '#7e241a', armor: '#b03a2e', dark: '#8e2b20', trim: '#e8b04a', head: '#6e1c14', ring: '#e8b04a' },
    bai:  { cape: '#dfe9f6', armor: '#8fb2e6', dark: '#5f85c2', trim: '#3f6fb5', head: '#f0f4fa', ring: '#3f6fb5' },
    xuan: { cape: '#5a6b4f', armor: '#ad8a4e', dark: '#7d6434', trim: '#e6cb7d', head: '#5a4526', ring: '#c9a227' },
  }[id];
  if (!P) return;
  ctx.save();
  ctx.translate(ax, ay); ctx.scale(sc, sc);
  // 阴影 + 脚下发光光环（身份标记）
  ctx.fillStyle = 'rgba(60,40,15,.28)';
  ctx.beginPath(); ctx.ellipse(0, 0.6, 7.5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = P.ring; ctx.lineWidth = 1.2;
  ctx.shadowColor = P.ring; ctx.shadowBlur = 4;
  ctx.beginPath(); ctx.ellipse(0, 0.6, 6.8, 2.4, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.shadowBlur = 0;
  // 披风（肩后展开，略宽于身体）
  ctx.fillStyle = P.cape;
  ctx.beginPath();
  ctx.moveTo(-4.5, -24); ctx.quadraticCurveTo(-7.5, -14, -6.2, -2);
  ctx.lineTo(6.2, -2); ctx.quadraticCurveTo(7.5, -14, 4.5, -24);
  ctx.closePath(); ctx.fill();
  if (id === 'xuan') {
    // 长袍曳地（无腿，文官轮廓）
    ctx.fillStyle = P.armor;
    ctx.beginPath(); ctx.moveTo(-5.5, -21); ctx.lineTo(5.5, -21);
    ctx.lineTo(7, 0); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = P.trim; ctx.fillRect(-5.9, -12.5, 11.8, 2);
  } else {
    ctx.fillStyle = P.dark;
    ctx.fillRect(-4, -9, 3.4, 9); ctx.fillRect(0.6, -9, 3.4, 9);
    ctx.fillStyle = P.armor; ctx.fillRect(-5.5, -21, 11, 13);
    ctx.fillStyle = P.trim; ctx.fillRect(-5.5, -11.5, 11, 2);
    // 肩甲
    ctx.fillStyle = P.dark;
    ctx.beginPath(); ctx.arc(-5.8, -20, 2.6, 0, Math.PI * 2); ctx.arc(5.8, -20, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // 头
  ctx.fillStyle = '#f0c795';
  ctx.beginPath(); ctx.arc(0, -25, 4, 0, Math.PI * 2); ctx.fill();
  if (id === 'yan') {
    // 赤缨战盔 + 长戟
    ctx.fillStyle = P.head;
    ctx.beginPath(); ctx.arc(0, -26, 4.6, Math.PI, 0); ctx.fill();
    ctx.fillRect(-4.6, -26.6, 9.2, 2);
    ctx.fillStyle = '#d94f3d';   // 冲天赤缨
    ctx.beginPath(); ctx.moveTo(-1.6, -30); ctx.quadraticCurveTo(0, -38, 1.6, -30); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(7.5, 0); ctx.lineTo(7.5, -34); ctx.stroke();
    ctx.fillStyle = '#dfe6f2';   // 戟刃 + 月牙枝
    ctx.beginPath(); ctx.moveTo(7.5, -36); ctx.lineTo(5.6, -31); ctx.lineTo(9.4, -31); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7.5, -31); ctx.lineTo(11, -28); ctx.lineTo(7.5, -27); ctx.closePath(); ctx.fill();
  } else if (id === 'bai') {
    // 银白轻盔 + 蓝翎后飘 + 双短刃
    ctx.fillStyle = P.head;
    ctx.beginPath(); ctx.arc(0, -26, 4.4, Math.PI, 0); ctx.fill();
    ctx.fillRect(-4.4, -26.4, 8.8, 1.8);
    ctx.fillStyle = P.trim; ctx.fillRect(-4.4, -26.4, 8.8, 1);   // 蓝盔带
    ctx.strokeStyle = P.trim; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.quadraticCurveTo(-6, -35, -9.5, -31.5); ctx.stroke();
    ctx.strokeStyle = '#b6c5da'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(-10.5, -18); ctx.stroke();   // 左刃
    ctx.beginPath(); ctx.moveTo(7, -8); ctx.lineTo(10.5, -18); ctx.stroke();    // 右刃
    ctx.strokeStyle = '#8a97a8'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(-8.2, -5.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -8); ctx.lineTo(8.2, -5.5); ctx.stroke();
  } else {
    // 高冠 + 右手羽扇
    ctx.fillStyle = P.head;
    ctx.fillRect(-3, -33.5, 6, 6);
    ctx.fillStyle = P.trim; ctx.fillRect(-3.6, -34.5, 7.2, 1.6);
    ctx.fillRect(-0.8, -37, 1.6, 3);   // 冠顶金饰
    ctx.fillStyle = '#f4eedd';
    for (const rot of [-.95, -.6, -.25]) {
      ctx.save(); ctx.translate(6.5, -12); ctx.rotate(rot);
      ctx.beginPath(); ctx.ellipse(0, -3.4, 1.9, 4.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(5.2, -10.5); ctx.lineTo(6.8, -12.5); ctx.stroke();
  }
  ctx.restore();
}

/* ---------------- 中层绘制 ---------------- */
function drawFloor(r, known) {
  const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
        C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);

  // 雾边会透出部分地板，未知房间从源头省略木纹、裂缝和数值。
  if (!known && !r.collapsed) {
    poly([A, B, C, D], '#e8dfcb', 'rgba(160,120,70,.22)', 1);
    return;
  }
  poly([A, B, C, D], '#e7dcc2');

  if (r.collapsed) {
    let s = idx(r.x, r.y) * 131 + 7;
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    if (r.scorched) {
      const M = lerp2(lerp2(A, B, 0.5), lerp2(D, C, 0.5), 0.5);
      const sc = T / 95;
      const cellPt = (u, v) => lerp2(lerp2(A, B, u), lerp2(D, C, u), v);
      ctx.save();

      // 焦土仍沿用中层的暖灰木石色，只把饱和度和明度压低；避免在浅色地图中变成突兀黑洞。
      const ash = ctx.createLinearGradient(A[0], A[1], C[0], C[1]);
      ash.addColorStop(0, '#8a735d'); ash.addColorStop(0.5, '#725c49'); ash.addColorStop(1, '#5d4b3e');
      poly([A, B, C, D], ash);

      // 四周留下炭化边缘，既衔接相邻木地板，也明确表示该格已经断路。
      ctx.strokeStyle = 'rgba(61,45,35,.64)'; ctx.lineWidth = Math.max(2, 3.2 * sc);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(C[0], C[1]);
      ctx.lineTo(D[0], D[1]); ctx.closePath(); ctx.stroke();
      ctx.strokeStyle = 'rgba(185,144,99,.18)'; ctx.lineWidth = Math.max(1, 1.1 * sc);
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(C[0], C[1]);
      ctx.lineTo(D[0], D[1]); ctx.closePath(); ctx.stroke();

      // 中央爆心用柔和的焦褐层次取代警示牌和红叉。
      const crater = ctx.createRadialGradient(M[0], M[1], T * 0.015, M[0], M[1], T * 0.24);
      crater.addColorStop(0, 'rgba(47,36,30,.92)');
      crater.addColorStop(0.48, 'rgba(67,49,39,.72)');
      crater.addColorStop(1, 'rgba(104,79,58,0)');
      ctx.fillStyle = crater;
      ctx.beginPath(); ctx.ellipse(M[0], M[1], T * 0.24, T * 0.105, 0, 0, Math.PI * 2); ctx.fill();

      // 低对比度烧灼斑与碎炭，保持每个房间稳定但略有不同的纹理。
      for (let i = 0; i < 9; i++) {
        const P = cellPt(0.1 + rnd() * 0.8, 0.12 + rnd() * 0.76);
        const rx = (2.5 + rnd() * 5.5) * sc, ry = (1.2 + rnd() * 2.5) * sc;
        ctx.fillStyle = ['rgba(54,42,34,.5)', 'rgba(92,67,50,.45)', 'rgba(126,99,74,.28)'][i % 3];
        ctx.beginPath(); ctx.ellipse(P[0], P[1], rx, ry, rnd() * 0.5, 0, Math.PI * 2); ctx.fill();
      }

      // 从爆心向外延伸的炭裂纹，形状本身传达“土地已死”，无需额外叉号。
      ctx.strokeStyle = 'rgba(42,32,27,.72)'; ctx.lineWidth = Math.max(0.8, 1.15 * sc);
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2 + (rnd() - 0.5) * 0.35;
        const len = 9 + rnd() * 13;
        const ex = M[0] + Math.cos(a) * len * sc;
        const ey = M[1] + Math.sin(a) * len * sc * 0.48;
        ctx.beginPath(); ctx.moveTo(M[0] + Math.cos(a) * 4 * sc, M[1] + Math.sin(a) * 2 * sc);
        ctx.quadraticCurveTo((M[0] + ex) / 2 + (rnd() - 0.5) * 4 * sc,
          (M[1] + ey) / 2 + (rnd() - 0.5) * 2 * sc, ex, ey); ctx.stroke();
        if (i % 2 === 0) {
          ctx.beginPath(); ctx.moveTo(ex, ey);
          ctx.lineTo(ex + Math.cos(a + 0.75) * 5 * sc, ey + Math.sin(a + 0.75) * 2.5 * sc); ctx.stroke();
        }
      }

      // 余热沿炭裂渗出，而不是悬浮的红色光点：它属于地表材质，不与设施标记竞争。
      const heatSeams = [[0.3, 0.47, 0.42, 0.49], [0.54, 0.58, 0.64, 0.55], [0.45, 0.35, 0.5, 0.4]];
      ctx.strokeStyle = 'rgba(151,91,59,.3)'; ctx.lineWidth = Math.max(0.65, 0.85 * sc);
      ctx.lineCap = 'round';
      for (const [u1, v1, u2, v2] of heatSeams) {
        const P1 = cellPt(u1 + (rnd() - 0.5) * 0.035, v1 + (rnd() - 0.5) * 0.035);
        const P2 = cellPt(u2 + (rnd() - 0.5) * 0.035, v2 + (rnd() - 0.5) * 0.035);
        ctx.beginPath(); ctx.moveTo(P1[0], P1[1]);
        ctx.quadraticCurveTo((P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2 - 1.2 * sc, P2[0], P2[1]); ctx.stroke();
      }
      // 浅灰灰渍让烧灼边缘渐变回周围地板，不留一块生硬的深色矩形。
      for (let i = 0; i < 4; i++) {
        const P = cellPt(0.16 + rnd() * 0.68, 0.16 + rnd() * 0.64);
        ctx.fillStyle = 'rgba(194,181,159,.08)';
        ctx.beginPath(); ctx.ellipse(P[0], P[1], (4 + rnd() * 5) * sc, (1 + rnd() * 1.8) * sc,
          rnd() * 0.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(112,103,94,.22)'; ctx.lineWidth = Math.max(1, 1.2 * sc);
      for (const dx of [-8, 7]) {
        ctx.beginPath(); ctx.moveTo(M[0] + dx * sc, M[1] - 2 * sc);
        ctx.bezierCurveTo(M[0] + (dx - 4) * sc, M[1] - 7 * sc,
          M[0] + (dx + 5) * sc, M[1] - 11 * sc, M[0] + dx * sc, M[1] - 16 * sc); ctx.stroke();
      }
      ctx.restore();
      return;
    }
    for (let i = 0; i < 8; i++) {
      const P = lerp2(lerp2(A, B, rnd()), lerp2(D, C, rnd()), rnd());
      ctx.fillStyle = ['#e7dcc2', '#eaddc5', '#f2e6cc'][i % 3];
      ctx.beginPath();
      ctx.moveTo(P[0] - 5, P[1]); ctx.lineTo(P[0], P[1] - 3 - rnd() * 4); ctx.lineTo(P[0] + 5, P[1]);
      ctx.closePath(); ctx.fill();
    }
    const M = lerp2(lerp2(A, B, 0.5), lerp2(D, C, 0.5), 0.5);
    // 重建进度改成施工环与刻度；准确天数在房间悬浮卡中显示。
    const rr = Math.max(8, T * 0.095), total = Math.max(1, CONFIG.RESPAWN_DAYS);
    ctx.save(); ctx.strokeStyle = 'rgba(138,106,47,.28)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(M[0], M[1], rr, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#a67b32'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(M[0], M[1], rr, -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * (1 - Math.min(1, r.respawn / total))); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(M[0] - rr * .55, M[1] + rr * .45); ctx.lineTo(M[0] + rr * .55, M[1] - rr * .45);
    ctx.moveTo(M[0] - rr * .2, M[1] - rr * .25); ctx.lineTo(M[0] + rr * .3, M[1] + rr * .25); ctx.stroke();
    ctx.restore();
    return;
  }

  // 满铺木地板（生命不再改变几何，改以腐烂档位贴花表现）
  // 合并组共用一条贯穿整房的竖向渐变（按格重置会在组内格缝处产生色差）
  const gm0 = masterRoom(r);
  let gTop = A[1], gBot = C[1];
  if (gm0.area > 1) {
    for (const c of groupCells(gm0)) {
      gTop = Math.min(gTop, proj(c.x, c.y)[1]);
      gBot = Math.max(gBot, proj(c.x, c.y + 1)[1]);
    }
  }
  const grad = ctx.createLinearGradient(0, gTop, 0, gBot);
  grad.addColorStop(0, '#f5ead0'); grad.addColorStop(0.5, '#efe3c8'); grad.addColorStop(1, '#e7dcc2');
  poly([A, B, C, D], grad);
  // 地板外轮廓按边描：与合并组同房的邻格之间不描缝（大房间地板连成一片）
  const gm = masterRoom(r);
  ctx.strokeStyle = 'rgba(160,120,70,.25)'; ctx.lineWidth = 1;
  for (const [P1, P2, nx, ny] of [[A, B, r.x, r.y - 1], [B, C, r.x + 1, r.y], [C, D, r.x, r.y + 1], [D, A, r.x - 1, r.y]]) {
    if (inMap(nx, ny)) {
      const nr = room(nx, ny);
      if (!nr.collapsed && masterRoom(nr) === gm) continue;
    }
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
  }
  // 木纹横向线条
  ctx.strokeStyle = 'rgba(140,100,50,.18)'; ctx.lineWidth = 0.8;
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    const P1 = lerp2(A, B, t), P2 = lerp2(D, C, t);
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
  }
  // 木纹纵向短节
  for (let i = 0; i < 4; i++) {
    const t1 = 0.15 + Math.random() * 0.7;
    const t2 = 0.3 + Math.random() * 0.4;
    const P = lerp2(lerp2(A, B, t2), lerp2(D, C, t2), t1);
    ctx.beginPath();
    ctx.moveTo(P[0] - 4, P[1]); ctx.lineTo(P[0] + 4, P[1]);
    ctx.stroke();
  }
  // 腐烂分档：磨损/破损/危房（单格房；大房间由 drawMidMap 主格统一画整组大裂缝）
  const m = masterRoom(r);
  const tier = roomTier(m.life);
  if (tier >= 1 && m === r && m.area === 1) drawRot(A, B, C, D, r, tier);
  ctx.strokeStyle = 'rgba(120,80,40,.15)'; ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const P1 = lerp2(A, B, i / 4), P2 = lerp2(D, C, i / 4);
    ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
  }
  // 南侧地面唇边：若南邻是本组房间（大房间内部），不画台阶，地板连成一片
  const southSameGroup = r.edges.s && inMap(r.x, r.y + 1) && masterRoom(room(r.x, r.y + 1)) === m;
  if (!southSameGroup) {
    poly([D, C, [C[0], C[1] + 6], [D[0], D[1] + 6]], '#a68458');
  }
  // 生命条 + 生命数字：大房间画在组内最南格的底边（落在整房底沿，不压中间格缝），单格房画自身
  const southMost = m.area > 1
    ? groupCells(m).reduce((a, b) => (b.y > a.y || (b.y === a.y && b.x < a.x) ? b : a))
    : r;
  if (r === southMost) {
    const bl = Math.hypot(C[0] - D[0], C[1] - D[1]) - 6;
    ctx.fillStyle = 'rgba(0,0,0,.2)';
    ctx.fillRect(D[0] + 3, D[1] + 1.5, bl, 3.5);
    ctx.fillStyle = isSafeRoom(m) ? '#4a9ae8' : m.life > 50 ? '#5da85f' : m.life > 20 ? '#c9a227' : '#c0392b';
    ctx.fillRect(D[0] + 3, D[1] + 1.5, bl * Math.min(1, m.life / CONFIG.LIFE_MAX), 3.5);
    ctx.textAlign = 'right'; ctx.font = 'bold 10px sans-serif';
    ctx.fillStyle = 'rgba(70,48,20,.6)';
    ctx.fillText(String(m.life), B[0] - 4, B[1] + 11);
  }
  // 坐标：大房间不逐格标（由 drawContents 在最北格统一标 ⛶N · x,y）
  if (m.area === 1) {
    ctx.fillStyle = 'rgba(70,48,20,.6)'; ctx.font = '9px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${r.x},${r.y}`, A[0] + 3, A[1] + 10);
  }
}

/* 线段裁剪到单位格（Liang–Barsky，世界坐标） */
function clipSegToCell(x1, y1, x2, y2, cx, cy) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const p = [-dx, dx, -dy, dy], q = [x1 - cx, cx + 1 - x1, y1 - cy, cy + 1 - y1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return null; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  if (t0 > t1) return null;
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
}

/* 大房间整组腐烂：裂缝是一整条跨房大裂缝（世界坐标生成，逐格裁剪投影）；
 * 单格房退回 per-cell 画法。由主格统一绘制一次。 */
function drawGroupRot(m, tier) {
  const cells = groupCells(m);
  if (cells.length === 1) {
    const A = proj(m.x, m.y), B = proj(m.x + 1, m.y), C = proj(m.x + 1, m.y + 1), D = proj(m.x, m.y + 1);
    drawRot(A, B, C, D, m, tier);
    return;
  }
  let s = idx(m.x, m.y) * 613 + 29;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const minX = Math.min(...cells.map(c => c.x)), maxX = Math.max(...cells.map(c => c.x)) + 1;
  const minY = Math.min(...cells.map(c => c.y)), maxY = Math.max(...cells.map(c => c.y)) + 1;
  const span = Math.hypot(maxX - minX, maxY - minY);
  const cracks = tier === 1 ? 1 : tier === 2 ? 2 : 3;
  ctx.strokeStyle = `rgba(90,50,30,${0.3 + tier * 0.1})`; ctx.lineWidth = 1 + tier * 0.15;
  const drawSeg = (x1, y1, x2, y2) => {
    for (const c of cells) {
      const seg = clipSegToCell(x1, y1, x2, y2, c.x, c.y);
      if (!seg) continue;
      const Q1 = proj(seg[0], seg[1]), Q2 = proj(seg[2], seg[3]);
      ctx.beginPath(); ctx.moveTo(Q1[0], Q1[1]); ctx.lineTo(Q2[0], Q2[1]); ctx.stroke();
    }
  };
  // 主裂缝必定贯穿全房：从最远对的一端起，贪心最近邻把路径**穿过每一格的中心**
  // （横条/竖条/L 形/T 形都不漏格），格心加抖动、两端各外探 0.35 格——从头裂到尾
  {
    let ca = cells[0], cb = cells[0], best = -1;
    for (const a of cells) for (const b of cells) {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > best) { best = d; ca = a; cb = b; }
    }
    const path = [ca];
    const rest = cells.filter(c => c !== ca);
    let cur = ca;
    while (rest.length) {
      let ni = 0, nd = 1e9;
      for (let i = 0; i < rest.length; i++) {
        const d = Math.hypot(rest[i].x - cur.x, rest[i].y - cur.y);
        if (d < nd) { nd = d; ni = i; }
      }
      cur = rest.splice(ni, 1)[0];
      path.push(cur);
    }
    const pts = path.map((c, i) => {
      let jx = 0, jy = 0;
      if (i > 0 && i < path.length - 1) { jx = (rnd() - 0.5) * 0.4; jy = (rnd() - 0.5) * 0.4; }
      return [c.x + 0.5 + jx, c.y + 0.5 + jy];
    });
    // 两端外探
    const ext = (P, Q, k) => {   // 从 Q 向 P 方向外探 k 格
      const L = Math.hypot(P[0] - Q[0], P[1] - Q[1]) || 1;
      return [P[0] + (P[0] - Q[0]) / L * k, P[1] + (P[1] - Q[1]) / L * k];
    };
    pts[0] = ext(pts[0], pts[1] || pts[0], 0.35);
    pts[pts.length - 1] = ext(pts[pts.length - 1], pts[pts.length - 2] || pts[pts.length - 1], 0.35);
    for (let i = 0; i + 1 < pts.length; i++)
      drawSeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
  }
  // 次生裂纹（破损档以上）：随机短枝，装饰用
  for (let i = 1; i < cracks; i++) {
    const ang = rnd() * Math.PI;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const mx = minX + rnd() * (maxX - minX), my = minY + rnd() * (maxY - minY);
    const jx = (rnd() - 0.5) * span * 0.3, jy = (rnd() - 0.5) * span * 0.3;
    const P0 = [mx - ux * span * 0.7 - jx * 0.5, my - uy * span * 0.7 - jy * 0.5];
    const P1 = [mx + jx * 0.5, my + jy * 0.5];
    const P2 = [mx + ux * span * 0.7 + jx * 0.5, my + uy * span * 0.7 + jy * 0.5];
    drawSeg(P0[0], P0[1], P1[0], P1[1]);
    drawSeg(P1[0], P1[1], P2[0], P2[1]);
  }
  // 腐烂斑：散布在外接域内，落在组内格子的才画
  const patches = (tier - 1) * cells.length;
  for (let i = 0; i < patches; i++) {
    const wx = minX + (0.15 + rnd() * 0.7) * (maxX - minX), wy = minY + (0.15 + rnd() * 0.7) * (maxY - minY);
    if (!cells.some(c => wx >= c.x && wx < c.x + 1 && wy >= c.y && wy < c.y + 1)) continue;
    const P = proj(wx, wy);
    const w = 6 + rnd() * 10, h = 3 + rnd() * 4;
    ctx.fillStyle = 'rgba(120,90,55,.5)';
    ctx.beginPath(); ctx.ellipse(P[0], P[1], w, h, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(90,65,40,.45)';
    ctx.beginPath(); ctx.ellipse(P[0], P[1], w * 0.55, h * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  }
}

/* 隔断·廊桥：高耸拱桥从房间顶部横跨而过——两端桥墩立在墙根，
 * 桥面悬于部队头顶（明显高度差），形如大司命一技能廊桥；
 * 桥下垂一层半透明纱帘到地面，给出"一分为二"的分割感。 */
function partitionGeom(A, B, C, D, orient) {
  // 桥轴两端：纵=北墙中点→南墙中点；横=西墙中点→东墙中点（向房内缩 5%，桥墩立墙根内侧）
  let P1 = orient === 'v' ? lerp2(A, B, 0.5) : lerp2(A, D, 0.5);
  let P2 = orient === 'v' ? lerp2(D, C, 0.5) : lerp2(B, C, 0.5);
  const M = [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2];
  P1 = lerp2(P1, M, 0.05); P2 = lerp2(P2, M, 0.05);

  const N = 16;
  // 抬升不对称：远端压到墙顶以下（桥没入墙体），近端抬起，拱顶叠加正弦拱
  const RF = wallHeight() * 0.7;                     // 远端抬升（低，扎进屋后墙里）
  const RN = wallHeight() + T * (orient === 'v' ? 0.08 : 0.14); // 近端抬升
  const ARCH = T * (orient === 'v' ? 0.22 : 0.44); // 拱顶附加（纵向端视压低，栈道式缓坡）
  const W2 = Math.max(7, T * (orient === 'v' ? 0.075 : 0.07)); // 桥面半宽（纵向略宽于横向即可，过宽会挡士兵）
  // 近大远小：按地面轴线的屏幕 y 线性收窄（纵向桥纵深感的来源；横向桥 y 恒定=等宽）
  const yFar = Math.min(P1[1], P2[1]), yNear = Math.max(P1[1], P2[1]);
  const ySpan = Math.max(1, yNear - yFar);
  const deep = ySpan > 10;                     // 有纵深（纵向桥）
  const cl = [], wAt = [], gnd = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const bx = P1[0] + (P2[0] - P1[0]) * t, by = P1[1] + (P2[1] - P1[1]) * t;
    const k = deep ? (by - yFar) / ySpan : 0.5;
    const rise = RF + (RN - RF) * k + ARCH * Math.sin(Math.PI * t);
    cl.push([bx, by - rise]);
    gnd.push([bx, by]);
    wAt.push(W2 * (0.58 + 0.52 * k));
  }
  // 轴向与法向（法向取朝向镜头一侧，y 分量为正）
  let nx = -(P2[1] - P1[1]), ny = P2[0] - P1[0];
  const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  if (ny < 0) { nx = -nx; ny = -ny; }
  const near = cl.map((p, i) => [p[0] + nx * wAt[i], p[1] + ny * wAt[i]]);
  const far  = cl.map((p, i) => [p[0] - nx * wAt[i], p[1] - ny * wAt[i]]);
  return { N, P1, P2, deep, yFar, cl, gnd, wAt, nx, ny, near, far, W2,
           postH: i => 9 * wAt[i] / W2 };
}

/* 纱帘：从桥面垂到地面的半透明帘幕。画在士兵之前（衬在兵后），
 * 只染出分割面，不遮挡部队；纵向桥端视时自然收成一条亮线。 */
function drawPartitionCurtain(A, B, C, D, orient) {
  const g = partitionGeom(A, B, C, D, orient);
  const { N, cl, gnd } = g;
  const top = cl.map(p => [p[0], p[1] + 7]);   // 帘顶贴在桥面下缘
  poly(top.concat(gnd.slice().reverse()), 'rgba(176,206,232,.24)');
  // 帘褶（竖直垂落）与下摆
  ctx.strokeStyle = 'rgba(140,175,210,.4)'; ctx.lineWidth = 1;
  for (let i = 1; i < N; i += 2) {
    ctx.beginPath(); ctx.moveTo(top[i][0], top[i][1]); ctx.lineTo(gnd[i][0], gnd[i][1]); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(140,175,210,.5)';
  ctx.beginPath(); ctx.moveTo(gnd[0][0], gnd[0][1]);
  for (let i = 1; i <= N; i++) ctx.lineTo(gnd[i][0], gnd[i][1]);
  ctx.stroke();
}

function drawPartition(A, B, C, D, orient) {
  const { N, P1, P2, deep, yFar, cl, wAt, nx, ny, near, far, W2, postH } = partitionGeom(A, B, C, D, orient);

  // 地面投影（衬托高度）
  ctx.strokeStyle = 'rgba(60,40,20,.14)'; ctx.lineWidth = W2 * 2 + 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();

  // 两端桥墩：从地面升到桥端（梯形石柱，宽度随远近收窄）；纵向桥远端没入墙体不画墩
  for (const [G, E, w] of [[P1, cl[0], wAt[0]], [P2, cl[N], wAt[N]]]) {
    if (deep) {
      if (G[1] === yFar) continue;             // 远端没入墙体
      // 近端三级踏步（代替桥墩，可读作"能走上去的桥"；收窄避免遮挡士兵）
      const steps = 3, sh = Math.max(4, (G[1] - E[1]) / steps);
      for (let s = 0; s < steps; s++) {
        const sw = w * (1.22 - s * 0.14);
        const top = G[1] - sh * (s + 1);
        ctx.fillStyle = s % 2 ? '#9a7a4e' : '#8f7350';
        ctx.fillRect(G[0] - sw, top, sw * 2, sh);
        ctx.fillStyle = '#c9a875';
        ctx.fillRect(G[0] - sw, top - 1.5, sw * 2, 2.5);
      }
      continue;
    }
    const bw = Math.max(3.5, w * 0.5), tw = Math.max(2.5, w * 0.34);
    poly([[G[0] - bw, G[1]], [G[0] + bw, G[1]], [E[0] + tw, E[1] + 3], [E[0] - tw, E[1] + 3]], '#8f7350');
    poly([[G[0] + bw * 0.35, G[1]], [G[0] + bw, G[1]], [E[0] + tw, E[1] + 3], [E[0] + tw * 0.35, E[1] + 3]], '#77593a');
    ctx.fillStyle = '#6a4a2a';
    ctx.fillRect(E[0] - tw - 1, E[1] + 1, tw * 2 + 2, 3);   // 墩帽
  }

  // 远侧栏杆（先画，被桥面压住底部；纵向桥远端尖梢留空，防"钩状"杂乱）
  const rail0 = deep ? 4 : 0;
  ctx.strokeStyle = '#7a5c36'; ctx.lineWidth = 2;
  for (let i = rail0; i <= N; i += 2) {
    ctx.beginPath(); ctx.moveTo(far[i][0], far[i][1]); ctx.lineTo(far[i][0], far[i][1] - postH(i)); ctx.stroke();
  }
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(far[rail0][0], far[rail0][1] - postH(rail0));
  for (let i = rail0 + 1; i <= N; i++) ctx.lineTo(far[i][0], far[i][1] - postH(i));
  ctx.stroke();

  // 桥面侧板（近侧边向下加厚）+ 桥面（梯形条带多边形，近宽远窄）
  const SIDE = 5;
  const sidePts = near.map((p, i) => [p[0], p[1] + SIDE * wAt[i] / W2]);
  poly(near.concat(sidePts.slice().reverse()), '#6a4a2a');
  poly(far.concat(near.slice().reverse()), '#b08a58', 'rgba(90,60,30,.5)');
  // 桥板接缝（横跨桥面，纵向桥上呈渐远横档）
  ctx.strokeStyle = 'rgba(90,60,30,.45)'; ctx.lineWidth = 1;
  for (let i = 1; i < N; i++) {
    ctx.beginPath();
    ctx.moveTo(far[i][0] + nx * 1.5, far[i][1] + ny * 1.5);
    ctx.lineTo(near[i][0] - nx * 1.5, near[i][1] - ny * 1.5);
    ctx.stroke();
  }

  // 近侧栏杆（后画，压在桥面前缘上）
  ctx.strokeStyle = '#7a5c36'; ctx.lineWidth = 2;
  for (let i = rail0; i <= N; i += 2) {
    ctx.beginPath(); ctx.moveTo(near[i][0], near[i][1]); ctx.lineTo(near[i][0], near[i][1] - postH(i)); ctx.stroke();
  }
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(near[rail0][0], near[rail0][1] - postH(rail0));
  for (let i = rail0 + 1; i <= N; i++) ctx.lineTo(near[i][0], near[i][1] - postH(i));
  ctx.stroke();

  // 桥沿纱帘下摆：一小截纱质帘边挂在桥面下（在士兵头顶之上，不触兵）
  ctx.strokeStyle = 'rgba(170,200,225,.5)'; ctx.lineWidth = 1.2;
  const hem = [];
  for (let i = 0; i <= N; i++) {
    const drop = 8 + 3 * Math.sin(i * 1.7);
    hem.push([cl[i][0], cl[i][1] + 5 + drop]);
    ctx.beginPath(); ctx.moveTo(cl[i][0], cl[i][1] + 5); ctx.lineTo(cl[i][0], cl[i][1] + 5 + drop); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(170,200,225,.4)';
  ctx.beginPath(); ctx.moveTo(hem[0][0], hem[0][1]);
  for (let i = 1; i <= N; i++) ctx.lineTo(hem[i][0], hem[i][1]);
  ctx.stroke();

  // 拱顶小旗（蓝色三角幡；纵向桥端视省略，避免顶端杂乱）
  if (!deep) {
    const mx = cl[N / 2][0], my = cl[N / 2][1] - postH(N / 2);
    ctx.strokeStyle = '#5a4526'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, my - 11); ctx.stroke();
    ctx.fillStyle = '#3f6fb5';
    ctx.beginPath(); ctx.moveTo(mx, my - 11); ctx.lineTo(mx + 7, my - 8.8); ctx.lineTo(mx, my - 6.6); ctx.closePath(); ctx.fill();
  }
}
function drawRot(A, B, C, D, r, tier) {
  let s = idx(r.x, r.y) * 613 + 29;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const cracks = tier === 1 ? 2 : tier === 2 ? 4 : 6;
  ctx.strokeStyle = `rgba(90,50,30,${0.3 + tier * 0.1})`; ctx.lineWidth = 1 + tier * 0.15;
  for (let i = 0; i < cracks; i++) {
    const t1 = 0.15 + rnd() * 0.7, t2 = 0.1 + rnd() * 0.8;
    ctx.beginPath();
    ctx.moveTo(lerp2(A, B, t1)[0], lerp2(A, B, t1)[1]);
    const mid = lerp2(lerp2(A, B, t1), lerp2(D, C, t2), 0.5);
    ctx.lineTo(mid[0] + (rnd() - 0.5) * 10, mid[1] + (rnd() - 0.5) * 6);
    ctx.lineTo(lerp2(D, C, t2)[0], lerp2(D, C, t2)[1]);
    ctx.stroke();
  }
  // 腐烂斑（露出地基的暗斑）
  const patches = tier - 1;
  for (let i = 0; i < patches; i++) {
    const P = lerp2(lerp2(A, B, 0.2 + rnd() * 0.6), lerp2(D, C, 0.2 + rnd() * 0.6), 0.3 + rnd() * 0.4);
    const w = 6 + rnd() * 10, h = 3 + rnd() * 4;
    ctx.fillStyle = 'rgba(120,90,55,.5)';
    ctx.beginPath(); ctx.ellipse(P[0], P[1], w, h, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(90,65,40,.45)';
    ctx.beginPath(); ctx.ellipse(P[0], P[1], w * 0.55, h * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawHighlight(r) {
  const p = S.player;
  const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
        C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
  const dist2 = Math.abs(r.x - p.x) + Math.abs(r.y - p.y) <= 2;
  // 大房间：高亮口径与点击移动一致——组内格不算"相邻房间"；相邻判定扩到任意组格，
  // 且相邻房间是合并组时整组染色（走进任何一格 = 进入整个大房间）
  const pm0 = masterRoom(room(p.x, p.y));
  const inGrp = masterRoom(r) === pm0;
  const grp0 = pm0.area > 1 ? groupCells(pm0) : [room(p.x, p.y)];
  const rm0 = masterRoom(r);
  const grpR = rm0.area > 1 ? groupCells(rm0) : [r];
  const adjGrp = !inGrp && grpR.some(gc => grp0.some(c => Math.abs(gc.x - c.x) + Math.abs(gc.y - c.y) === 1));
  const adjOpen = adjGrp && grpR.some(gc => grp0.some(c => Math.abs(gc.x - c.x) + Math.abs(gc.y - c.y) === 1 && edgeOpen(c.x, c.y, gc.x, gc.y)));
  // 选中或悬浮哨营时显示两格射界；只在查看营寨时出现，避免常驻范围圈污染路线判断。
  const focus = S.hover && inMap(S.hover.x, S.hover.y) ? room(S.hover.x, S.hover.y)
    : S.selected && inMap(S.selected.x, S.selected.y) ? room(S.selected.x, S.selected.y) : null;
  if (focus && focus.camp && (focus.garrisonXbow || 0) > 0 && !r.collapsed
    && Math.abs(r.x - focus.x) + Math.abs(r.y - focus.y) <= 2)
    poly([A, B, C, D], 'rgba(88,128,78,.13)');
  if (!S.over && S.pendingCell === 'strike' && dist2 && enemiesAt(r.x, r.y).length)
    poly([A, B, C, D], 'rgba(192,57,43,.22)');
  else if (!S.over && adjGrp && !r.collapsed && S.pendingEdge)
    poly([A, B, C, D], 'rgba(217,123,58,.28)');
  else if (!S.over && adjOpen && !r.collapsed)
    poly([A, B, C, D], 'rgba(90,140,200,.20)');
  if (S.hover && inMap(S.hover.x, S.hover.y)) {
    const hm = masterRoom(room(S.hover.x, S.hover.y));
    if (hm === masterRoom(r)) {
      poly([A, B, C, D], 'rgba(255,255,255,.18)');   // 悬停大房间 = 整块高亮
      // 整块外轮廓描边（主格统一描一次，单体房即全周描边）
      if (r === hm) {
        ctx.strokeStyle = 'rgba(255,250,235,.9)'; ctx.lineWidth = 2;
        for (const c of groupCells(hm)) {
          for (const [d, [dx, dy]] of Object.entries(DIRS)) {
            const nx = c.x + dx, ny = c.y + dy;
            if (inMap(nx, ny) && masterRoom(room(nx, ny)) === hm) continue;   // 组内边跳过
            const P1 = d === 'n' ? proj(c.x, c.y) : d === 'e' ? proj(c.x + 1, c.y)
                     : d === 's' ? proj(c.x, c.y + 1) : proj(c.x, c.y);
            const P2 = d === 'n' ? proj(c.x + 1, c.y) : d === 'e' ? proj(c.x + 1, c.y + 1)
                     : d === 's' ? proj(c.x + 1, c.y + 1) : proj(c.x, c.y + 1);
            ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
          }
        }
      }
    }
  }
  // 纯键盘遇敌时，以一层克制的红金框标出待确认房间；结果复用行动栏下方的提示行。
  if (S.layer === 'mid' && S.midKeyTarget && inMap(S.midKeyTarget.x, S.midKeyTarget.y)
    && masterRoom(room(S.midKeyTarget.x, S.midKeyTarget.y)) === masterRoom(r)) {
    poly([A, B, C, D], 'rgba(174,72,58,.24)', 'rgba(214,145,75,.92)');
  }
  if (r.x === p.x && r.y === p.y) {
    const m = masterRoom(r);
    if (m.area > 1) {
      // 大房间：金线描合并组外轮廓（组内共享边不描，两格连成一个整体）
      ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 2.5;
      for (const c of groupCells(m)) {
        for (const [d, [dx, dy]] of Object.entries(DIRS)) {
          const nx = c.x + dx, ny = c.y + dy;
          if (inMap(nx, ny) && masterRoom(room(nx, ny)) === m) continue;   // 组内边跳过
          const P1 = d === 'n' ? proj(c.x, c.y) : d === 'e' ? proj(c.x + 1, c.y)
                   : d === 's' ? proj(c.x, c.y + 1) : proj(c.x, c.y);
          const P2 = d === 'n' ? proj(c.x + 1, c.y) : d === 'e' ? proj(c.x + 1, c.y + 1)
                   : d === 's' ? proj(c.x + 1, c.y + 1) : proj(c.x, c.y + 1);
          ctx.beginPath(); ctx.moveTo(P1[0], P1[1]); ctx.lineTo(P2[0], P2[1]); ctx.stroke();
        }
      }
    } else {
      poly([A, B, C, D], null, '#d9a441', 2.5);
    }
  }
}

function drawContents(r, distP) {
  if (r.collapsed) return;
  const p = S.player;
  const m0 = masterRoom(r);
  // 设施图标（实体模型，替代 emoji）；大房间由主格统一画在房间中心（横跨整房，整体感）
  // 废墟房无地面设施，跳过图标段——但军队照常要画（废墟可通行、可驻军）
  const icons = [];
  if (m0.area > 1) {
    if (m0 === r) {
      for (const c of groupCells(m0)) {
        if (c.base) { icons.push('base'); if (S.arsenalActive) icons.push('arsenal'); }
        if (c.shop) icons.push('shop');
        if (c.resource) icons.push('chest');
        if (c.xbCamp) icons.push('xbcamp');
        if (c.crack) icons.push('crack');
        if (c.tunnel) icons.push('tunnel');
      }
    }
  } else {
    if (r.base) { icons.push('base'); if (S.arsenalActive) icons.push('arsenal'); }
    if (r.shop) icons.push('shop');
    if (r.resource) icons.push('chest');
    if (r.xbCamp) icons.push('xbcamp');
    if (r.crack) icons.push('crack');
    if (r.tunnel) icons.push('tunnel');
  }
  if (icons.length) {
    const M = m0.area > 1
      ? (() => { const sp = groupStandPoint(m0); return proj(sp.x, sp.y - 0.42); })()
      : proj(r.x + 0.5, r.y + 0.18);
    const isc = m0.area > 1 ? T / 62 * 1.3 : T / 62;
    icons.forEach((k, i) => {
      // 弩手营画在格子正中（靶架贴地更自然），其余设施图标仍在房间上缘
      const cy = k === 'xbcamp' ? (m0.area > 1 ? M[1] + T * 0.14 : proj(r.x + 0.5, r.y + 0.48)[1]) : M[1] + 4;
      drawIcon(M[0] + (i - (icons.length - 1) / 2) * T * 0.24, cy, isc, k);
    });
    if (r.base && S.garrison > 0) {
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#a03024';
      ctx.fillText(String(S.garrison), M[0], M[1] + 18);
    }
  }
  if (m0.area > 1 && m0 === r) {
    // 大房间标识：画在组内最北格的左上角（避开北墙遮挡与军团站位），⛶格数 + 主格坐标一枚标签
    const northMost = groupCells(m0).reduce((a, b) => (b.y < a.y || (b.y === a.y && b.x < a.x) ? b : a));
    const NA = proj(northMost.x, northMost.y);
    ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
    const label = `⛶${m0.area} · ${m0.x},${m0.y}`;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(245,234,208,.85)';   // 奶白描边衬底，压墙压地板都清晰
    ctx.strokeText(label, NA[0] + 4, NA[1] + 17);
    ctx.fillStyle = 'rgba(90,60,20,.85)';
    ctx.fillText(label, NA[0] + 4, NA[1] + 17);
  } else if (r.area > 1) {
    ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(90,60,20,.6)';
    const M2 = proj(r.x + 0.5, r.y + 0.06);
    ctx.fillText(`⛶${r.area}`, M2[0], M2[1] + 4);
  }
  if (r.omen) {
    // 异象微光：三两点金色浮光（种子固定，不闪）
    let sd = idx(r.x, r.y) * 31 + 7;
    const rnd2 = () => (sd = (sd * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < 3; i++) {
      const [gx, gy] = proj(r.x + 0.3 + rnd2() * 0.4, r.y + 0.2 + rnd2() * 0.35);
      ctx.fillStyle = 'rgba(240,214,130,.75)';
      ctx.beginPath(); ctx.arc(gx, gy - 4 - i * 5, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(240,214,130,.25)';
      ctx.beginPath(); ctx.arc(gx, gy - 4 - i * 5, 3.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (r.camp) {
    const [tx, ty] = proj(r.x + 0.8, r.y + 0.72);
    drawCamp(tx, ty, T / 85);
    const g = r.garrisonXbow || 0;
    if (g > 0) {   // 哨营：帐篷上插弩箭 + 留守人数
      ctx.strokeStyle = '#5a4326'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(tx + 8, ty - 16); ctx.lineTo(tx + 14, ty - 21); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tx + 9, ty - 13); ctx.lineTo(tx + 15, ty - 18); ctx.stroke();
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(245,238,220,.85)';
      ctx.strokeText('🏹' + g, tx + 12, ty - 12);
      ctx.fillStyle = '#43603c';
      ctx.fillText('🏹' + g, tx + 12, ty - 12);
    }
  }
  const pm = masterRoom(room(p.x, p.y));
  const psp = pm.area > 1 ? groupStandPoint(pm) : null;
  const groups = [];
  const hideTroops = activeClashAtCell(r.x, r.y);
  // 大房间军团改由 drawMergedPlayerArmy 按立足点深度独立绘制（避免被南侧格地板盖住）
  if (!hideTroops && r === pm && (pm.area || 1) === 1 && armyTotal() > 0) {   // 废墟格 area=0，按单格房画
    const total = armyTotal(), MAX = 12;
    const kinds = [];
    for (const t of UNIT_TYPES) {
      const n = total <= MAX ? p[t] : Math.round(MAX * p[t] / total);
      for (let i = 0; i < n; i++) kinds.push(t);
    }
    groups.push({ kinds, count: total, enemy: false, player: true });
  }
  for (const e of (hideTroops ? [] : enemiesAt(r.x, r.y))) {
    // 白泽·先机：追兵全图可见（不受视野限制）
    const visible = r.base || e.guard || situationEnemyVisible(e, distP);
    if (!visible) continue;
    const n = Math.min(10, Math.max(1, Math.ceil(e.size / 3)));
    groups.push({ kinds: new Array(n).fill('enemy-' + e.type), count: e.size, enemy: true, type: e.type, id: e.id,
                  supply: e.role === 'supply', heavySupply: e.role === 'supply' && (!!e.heavy || !!e.gate),
                  supplyGate: e.role === 'supply' && !!e.gate && supplyGateOpen(e),
                  role: e.role });
  }
  let gi = 0;
  for (const grp of groups) {
    // 移动动画：行军中的单位按插值偏移绘制
    let ox = 0, oy = 0;
    const wa = grp.player
      ? anims.find(a => a.kind === 'walk-player')
      : anims.find(a => a.kind === 'walk-enemy' && a.id === grp.id);
    if (wa) [ox, oy] = walkOffset(wa);
    // 玩家军团画在大房间立足点（单格房 = 格内编队点）
    const bx0 = grp.player && psp ? psp.x - 0.24 : r.x + 0.26;
    const by0 = grp.player && psp ? psp.y - 0.16 : r.y + 0.44;   // 编队南移，避免兵器尖越过北墙顶
    for (let i = 0; i < grp.kinds.length; i++) {
      const k = gi++;
      const col = k % 4, row = Math.floor(k / 4);
      const [ax, ay] = proj(bx0 + col * 0.16 + ox, by0 + row * 0.15 + oy);
      drawSoldier(ax, ay, T / 95, grp.kinds[i]);
    }
    const last = gi - 1;
    const [lx, ly] = proj(bx0 + (last % 4) * 0.16 + 0.12 + ox, by0 + Math.floor(last / 4) * 0.15 + oy);
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = grp.supplyGate ? '#b96525' : grp.enemy ? '#a03024' : '#2c4f84';
    const roleMark = grp.heavySupply ? '·重载' : grp.role === 'supply' ? '·车'
      : grp.role === 'scout' ? '·斥' : grp.role === 'blocker' ? '·堵' : grp.role === 'escort' ? '·护'
      : grp.role === 'sweeper' ? '·剿' : grp.role === 'patrol' ? '·巡' : '';
    const unitLabel = grp.enemy
      ? `${ENEMY_MARK[grp.type] || '敌'}·战${previewBattle(grp.count, grp.type, { layer: 'mid', room: masterRoom(r) }).enemyPower}${roleMark}`
      : String(grp.count);
    ctx.fillText(unitLabel, lx, ly);
    if (grp.supply) {
      // 辎重车：车厢 + 帆布顶 + 双轮（补给队的身份标记）
      const [cx2, cy2] = proj(r.x + 0.72, r.y + 0.62);
      ctx.fillStyle = '#8a6a42';
      ctx.fillRect(cx2 - 5, cy2 - 10, 10, 6);
      ctx.fillStyle = '#c9a86a';
      ctx.fillRect(cx2 - 5, cy2 - 12, 10, 3);
      ctx.fillStyle = '#3a2f1e';
      ctx.beginPath(); ctx.arc(cx2 - 3, cy2 - 2, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx2 + 3, cy2 - 2, 2.2, 0, Math.PI * 2); ctx.fill();
      if (grp.supplyGate) {   // 与橙色辎道关口同色的小旗：一眼认出哪支重载车队可被工程截断
        ctx.strokeStyle = '#7c4b25'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(cx2 + 5, cy2 - 10); ctx.lineTo(cx2 + 5, cy2 - 22); ctx.stroke();
        ctx.fillStyle = '#d98b3b';
        ctx.beginPath(); ctx.moveTo(cx2 + 5, cy2 - 22); ctx.lineTo(cx2 + 14, cy2 - 18); ctx.lineTo(cx2 + 5, cy2 - 14); ctx.closePath(); ctx.fill();
      }
    }
  }
  // 主帅立于阵前中央：最后绘制，保证同格有敌军时也不被盖住
  if (!hideTroops && S.commander && typeof drawCommander === 'function' && r === pm && (pm.area || 1) === 1 && armyTotal() > 0) {
    let ox = 0, oy = 0;
    const wa = anims.find(a => a.kind === 'walk-player');
    if (wa) [ox, oy] = walkOffset(wa);
    const [gx, gy] = psp
      ? proj(psp.x + ox, psp.y + 0.42 + oy)
      : proj(r.x + 0.5 + ox, r.y + 0.8 + oy);
    drawCommander(gx, gy, T / 95 * 1.15, S.commander);
  }
}

/* 敌情信标的标记画在迷雾之后：只改敌军情报，不把整张地图内容一并揭开。 */
function drawBeaconIntelMarkers(distP) {
  if (!S.beaconDays || S.layer !== 'mid') return;
  const pulse = 0.78 + 0.22 * Math.sin(nowMs() / 180);
  for (const e of S.enemies) {
    if (distP[idx(e.x, e.y)] <= CONFIG.VISION) continue;   // 近处已有实体敌军，不重复贴牌
    const P = proj(e.x + 0.5, e.y + 0.5);
    const rr = Math.max(8, T * 0.13) * pulse;
    ctx.save();
    ctx.fillStyle = 'rgba(163,47,40,.94)';
    ctx.strokeStyle = 'rgba(255,239,205,.95)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(P[0], P[1] - rr * 0.35, rr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff7df'; ctx.font = `bold ${Math.max(9, Math.round(T * 0.11))}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('敌', P[0], P[1] - rr * 0.35);
    ctx.fillStyle = 'rgba(91,31,25,.95)';
    ctx.fillRect(P[0] - rr * 1.25, P[1] + rr * 0.65, rr * 2.5, Math.max(12, T * 0.16));
    ctx.fillStyle = '#fff4dc'; ctx.font = `bold ${Math.max(9, Math.round(T * 0.105))}px sans-serif`;
    ctx.fillText(`${TYPE_CN[e.type]} ${e.size}`, P[0], P[1] + rr * 0.65 + Math.max(6, T * 0.08));
    ctx.restore();
  }
}

/* 大房间玩家军团：按立足点深度独立绘制（drawMidMap 以立足点 y 排序插入），
 * 避免被南侧格地板盖住下半编队 */
function drawMergedPlayerArmy(pm, psp) {
  if (activeClashAtCell(pm.x, pm.y)) return;
  const p = S.player;
  let ox = 0, oy = 0;
  const wa = anims.find(a => a.kind === 'walk-player');
  if (wa) [ox, oy] = walkOffset(wa);
  const total = armyTotal(), MAX = 12;
  const kinds = [];
  for (const t of UNIT_TYPES) {
    const n = total <= MAX ? p[t] : Math.round(MAX * p[t] / total);
    for (let i = 0; i < n; i++) kinds.push(t);
  }
  // 编队锚点：不贴组内北墙根（贴墙会让士兵头顶/枪尖越过北墙顶缘，像墙被吃掉一块）
  const northEdge = Math.min(...groupCells(pm).map(c => c.y));
  const bx0 = psp.x - 0.24, by0 = Math.max(psp.y - 0.16, northEdge + 0.45);
  kinds.forEach((k, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const [ax, ay] = proj(bx0 + col * 0.16 + ox, by0 + row * 0.15 + oy);
    drawSoldier(ax, ay, T / 95, k);
  });
  const last = kinds.length - 1;
  const [lx, ly] = proj(bx0 + (last % 4) * 0.16 + 0.12 + ox, by0 + Math.floor(last / 4) * 0.15 + oy);
  ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
  ctx.fillStyle = '#2c4f84';
  ctx.fillText(String(total), lx, ly);
  if (S.commander && typeof drawCommander === 'function') {
    // 主帅锚点不越出大房间南缘（否则会骑到南墙/房间描边上）
    const southEdge = Math.max(...groupCells(pm).map(c => c.y)) + 1;
    const cy = Math.min(psp.y + 0.42, southEdge - 0.14);
    const [gx, gy] = proj(psp.x + ox, cy + oy);
    drawCommander(gx, gy, T / 95 * 1.15, S.commander);
  }
}

/* 未探明异象的远方征兆：只在略超出视野、且当前能走到的房间出现。
 * 紫晶菱形和金色宝箱刻意区分；它不进小地图或态势板，靠近后才会确认它是异象。 */
function drawOmenRumors(distP) {
  const phase = nowMs() / 520;
  for (const r of S.rooms) {
    if (!r.omen || r.collapsed) continue;
    const d = distP[idx(r.x, r.y)];
    if (!Number.isFinite(d) || d <= CONFIG.VISION || d > CONFIG.OMEN_RUMOR_RANGE) continue;
    if (S.explored.has(idx(r.x, r.y))) continue;
    const [x, y] = proj(r.x + 0.5, r.y + 0.42);
    const cy = y - T * 0.12;
    const pulse = 0.5 + 0.5 * Math.sin(phase + idx(r.x, r.y) * 1.7);
    // 尺寸严格收在单个房间视觉范围内；低饱和紫灰与中层石木底色相融。
    const radius = T * (0.043 + pulse * 0.009);
    const glowRadius = T * 0.19;
    const glow = ctx.createRadialGradient(x, cy, 0, x, cy, glowRadius);
    glow.addColorStop(0, `rgba(212, 191, 222, ${0.36 + pulse * 0.12})`);
    glow.addColorStop(0.28, `rgba(157, 119, 182, ${0.19 + pulse * 0.1})`);
    glow.addColorStop(0.62, `rgba(114, 92, 139, ${0.07 + pulse * 0.05})`);
    glow.addColorStop(1, 'rgba(96, 79, 116, 0)');
    ctx.save();
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, cy, glowRadius, 0, Math.PI * 2); ctx.fill();

    // 主信标是空心菱形，而非一个容易被误认成宝箱反光的小黄点。
    ctx.beginPath();
    ctx.moveTo(x, cy - radius);
    ctx.lineTo(x + radius, cy);
    ctx.lineTo(x, cy + radius);
    ctx.lineTo(x - radius, cy);
    ctx.closePath();
    ctx.fillStyle = `rgba(117, 83, 151, ${0.42 + pulse * 0.14})`;
    ctx.fill();
    ctx.lineWidth = Math.max(1.25, T * 0.009);
    ctx.strokeStyle = `rgba(234, 222, 238, ${0.68 + pulse * 0.14})`;
    ctx.stroke();

    // 三粒碎光让它在雾中仍像一个可辨识的征兆，不透露房间内容。
    for (let i = 0; i < 3; i++) {
      const angle = -Math.PI / 2 + i * (Math.PI * 2 / 3) + idx(r.x, r.y) * 0.09;
      const orbit = T * (0.084 + i * 0.01 + pulse * 0.006);
      const mx = x + Math.cos(angle) * orbit;
      const my = cy + Math.sin(angle) * orbit;
      const mote = T * (0.014 + ((pulse + i * 0.27) % 1) * 0.006);
      ctx.beginPath();
      ctx.moveTo(mx, my - mote);
      ctx.lineTo(mx + mote, my);
      ctx.lineTo(mx, my + mote);
      ctx.lineTo(mx - mote, my);
      ctx.closePath();
      ctx.fillStyle = `rgba(225, 207, 232, ${0.56 + pulse * 0.16})`;
      ctx.fill();
    }
    ctx.restore();
  }
}

/* 辎道关口是明确的战略地标：橙铜方旗与重载车队同色；名称与规则留给悬浮卡。 */
function drawSupplyGateMarkers() {
  const phase = nowMs() / 420;
  for (const e of S.enemies) {
    if (!supplyGateOpen(e)) continue;
    const g = e.gate;
    const [x, y] = proj(g.x + 0.5, g.y + 0.42);
    const pulse = 0.5 + 0.5 * Math.sin(phase + e.id);
    const glowR = T * 0.18;
    const grad = ctx.createRadialGradient(x, y - T * 0.15, 0, x, y - T * 0.15, glowR);
    grad.addColorStop(0, `rgba(230, 158, 70, ${0.34 + pulse * 0.14})`);
    grad.addColorStop(0.55, `rgba(187, 104, 38, ${0.12 + pulse * 0.08})`);
    grad.addColorStop(1, 'rgba(160, 82, 31, 0)');
    ctx.save();
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y - T * 0.15, glowR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7c4b25'; ctx.lineWidth = Math.max(1.5, T * 0.012);
    ctx.beginPath(); ctx.moveTo(x, y + T * 0.09); ctx.lineTo(x, y - T * 0.12); ctx.stroke();
    ctx.fillStyle = '#d98b3b';
    ctx.beginPath(); ctx.moveTo(x, y - T * 0.13); ctx.lineTo(x + T * 0.085, y - T * 0.08); ctx.lineTo(x, y - T * 0.025); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,239,205,.9)'; ctx.lineWidth = Math.max(1, T * 0.008); ctx.stroke();
    // 地面双横杠模拟临时关卡，让方旗不依赖“辎道”文字也能看出这是可阻断节点。
    ctx.strokeStyle = '#a9632c'; ctx.lineWidth = Math.max(2, T * 0.018);
    ctx.beginPath(); ctx.moveTo(x - T * 0.11, y + T * 0.1); ctx.lineTo(x + T * 0.11, y + T * 0.1);
    ctx.moveTo(x - T * 0.08, y + T * 0.15); ctx.lineTo(x + T * 0.08, y + T * 0.15); ctx.stroke();
    ctx.restore();
  }
}

/* 撤退密道是第 15 天起的公开战略情报：无视迷雾显示位置，并以低饱和蓝色标出
 * 开放后会触发追兵警报的曼哈顿三格范围。 */
function drawRetreatIntelMarker(rt) {
  const active = !!S.retreat;
  ctx.save();
  for (const r of S.rooms) {
    if (r.collapsed || Math.abs(r.x - rt.x) + Math.abs(r.y - rt.y) > 3) continue;
    const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
          C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
    poly([A, B, C, D], active ? 'rgba(66,125,151,.075)' : 'rgba(89,119,158,.055)');
  }
  const border = [
    proj(rt.x + 0.5, rt.y - 3), proj(rt.x + 4, rt.y + 0.5),
    proj(rt.x + 0.5, rt.y + 4), proj(rt.x - 3, rt.y + 0.5),
  ];
  ctx.strokeStyle = active ? 'rgba(55,119,145,.78)' : 'rgba(83,105,146,.68)';
  ctx.lineWidth = Math.max(1.3, T * 0.012);
  if (ctx.setLineDash) ctx.setLineDash([Math.max(4, T * 0.05), Math.max(3, T * 0.035)]);
  ctx.beginPath(); ctx.moveTo(border[0][0], border[0][1]);
  for (let i = 1; i < border.length; i++) ctx.lineTo(border[i][0], border[i][1]);
  ctx.closePath(); ctx.stroke();
  if (ctx.setLineDash) ctx.setLineDash([]);
  const [cx, cy] = proj(rt.x + 0.5, rt.y + 0.5);
  drawIcon(cx, cy - T * 0.04, Math.max(0.85, T / 100), 'retreat');
  ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = active ? '#326f86' : '#52698e';
  ctx.fillText(active ? '撤退点·已开放' : `撤退密道·第${CONFIG.RETREAT_DAY}天开放`, cx, cy - T * 0.27);
  ctx.restore();
  drawLandmarkArrow(rt.x + 0.5, rt.y + 0.5,
    active ? '撤退点·已开放' : `撤退密道·第${CONFIG.RETREAT_DAY}天开放`, active ? '#438aa3' : '#657da5');
}

// 低分辨率遮罩随棋盘斜投影放大，相邻雾格连成一片，交界处由双线性采样柔化。
let fogMask;
function drawMidFog(distP) {
  const scale = 3;
  if (!fogMask) {
    const mask = document.createElement('canvas');
    // 四周多留一个采样点，外墙顶部和地板描边也要随距离隐去。
    mask.width = CONFIG.W * scale + 2;
    mask.height = CONFIG.H * scale + 2;
    fogMask = mask.getContext('2d');
  }
  const { width, height } = fogMask.canvas;
  fogMask.fillRect(0, 0, width, height);
  fogMask.beginPath();
  ctx.save();
  ctx.transform(T, 0, PROJ_DX * T, PROJ_DY * T, OX, OY);
  ctx.globalCompositeOperation = 'saturation';
  ctx.fillStyle = `rgba(128,128,128,${CONFIG.FOG_DESATURATION})`;
  let hasFog = false;
  for (const r of S.rooms) {
    const id = idx(r.x, r.y);
    const visible = distP[id] <= CONFIG.VISION;
    if (visible) S.explored.add(id);
    if (!visible && !r.collapsed && !r.base) {
      if (!S.explored.has(id)) {
        hasFog = true;
        continue;
      }
      ctx.fillRect(r.x, r.y, 1, 1);
    }
    // 向北多让出一个采样点，给伸出地板的棋子、店棚和后墙留空间。
    const x = r.x * scale + 1, y = r.y * scale;
    const left = r.x === 0 ? 0 : x;
    const right = r.x === CONFIG.W - 1 ? width : x + scale;
    const bottom = r.y === CONFIG.H - 1 ? height : y + scale + 1;
    fogMask.clearRect(left, y, right - left, bottom - y);
    if (visible) fogMask.rect(left, y, right - left, bottom - y);
  }
  if (hasFog) {
    // 只从当前视野边缘往雾里渐变。每次合并描边，拐角和相邻房间不会重复减雾。
    const steps = CONFIG.FOG_FADE_CELLS * scale;
    fogMask.save();
    fogMask.globalCompositeOperation = 'destination-out';
    fogMask.lineJoin = 'round';
    fogMask.globalAlpha = 1 - CONFIG.FOG_NEAR_ALPHA ** (1 / steps);
    for (let i = 1; i <= steps; i++) {
      fogMask.lineWidth = i * 2;
      fogMask.stroke();
    }
    fogMask.restore();

    ctx.globalCompositeOperation = 'destination-out';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(fogMask.canvas, -1 / scale, -1 / scale, width / scale, height / scale);
  }
  ctx.restore();
}

function ramShake() {
  for (const a of anims) {
    if (a.kind !== 'ram-strike') continue;
    const t = nowMs() - a.start - RAM_HIT_MS;
    if (t >= 0 && t < 180) return Math.sin(t * .095) * 5 * (1 - t / 180);
  }
  return 0;
}
function combatShake() {
  const now = nowMs();
  let amp = 0;
  for (const a of anims) {
    const p = (now - a.start) / a.dur;
    if (p < 0 || p > 1) continue;
    if (a.kind === 'clash' || a.kind === 'soulclash' || a.kind === 'siege-skirmish') {
      const at = a.kind === 'soulclash' ? 0.45 : 0.36;
      const k = (p - at) / 0.16;
      if (k > 0 && k < 1) amp = Math.max(amp, (a.won ? 3.4 : 5) * (1 - k));
    } else if (a.kind === 'bomb' && a.big) {
      const k = (p - 0.82) / 0.18;
      if (k > 0 && k < 1) amp = Math.max(amp, 6 * (1 - k));
    } else if ((a.kind === 'volley' || a.kind === 'volley-out') && p > 0.36 && p < 0.72) {
      amp = Math.max(amp, 1.1 * Math.sin((p - 0.36) / 0.36 * Math.PI));
    } else if (a.kind === 'thunder-cam') {
      const k = (p - 0.04) / 0.2;
      if (k > 0 && k < 1) amp = Math.max(amp, 4.6 * (1 - k));
    }
  }
  return amp ? Math.sin(now * 0.095) * amp : 0;
}
function drawMidMap() {
  setCamera();
  const p = S.player;
  const distP = bfsDist(p.x, p.y);
  const known = (r) => r.base || distP[idx(r.x, r.y)] <= CONFIG.VISION || S.explored.has(idx(r.x, r.y));   // 大本营始终可见（公开地标）

  // 地图外的远山由 #stage 铺底，移动时只重绘棋盘。
  const items = [];
  for (const r of S.rooms) {
    const floorKey = r.y * PROJ_DY * T;
    const midKey = (r.y + 0.5) * PROJ_DY * T;
    items.push({ key: floorKey, fn: () => drawFloor(r, known(r)) });
    items.push({ key: floorKey + 0.001 * T, fn: () => drawHighlight(r) });
    // 大房间整组腐烂：主格统一画"一整条跨房大裂缝"，插在最南成员格地板之后
    {
      const m = masterRoom(r);
      if (m === r && m.area > 1 && known(r) && roomTier(m.life) >= 1) {
        const maxY = Math.max(...groupCells(m).map(c => c.y));
        items.push({ key: (maxY + 0.01) * PROJ_DY * T, fn: () => drawGroupRot(m, roomTier(m.life)) });
      }
    }
    if (!r.edges.n) items.push({ key: floorKey + 0.02 * T, fn: () => {
      // 组内边永不画墙（状态异常时 edges 可能被误关，墙会浮在连续地板上）
      if (inMap(r.x, r.y - 1) && !room(r.x, r.y - 1).collapsed && masterRoom(room(r.x, r.y - 1)) === masterRoom(r)) return;
      const A = proj(r.x, r.y), B = proj(r.x + 1, r.y);
      const key = edgeKey(r.x, r.y, r.x, r.y - 1);
      if (anims.some(a2 => a2.holdEdge === key)) return;   // 升墙动画期间静态墙抑制（先走后墙）
      if (r.y > 0 && S.brokenEdges.has(key)) { drawRubble(A, B, idx(r.x, r.y)); return; }
      { const gw = shownGoldHp(key); if (gw) { drawGoldWall(A, B, [PROJ_DX * T * WALL_T, PROJ_DY * T * WALL_T], gw); return; } }
      if (r.base && r.y === 0) { drawGoldWall(A, B, [PROJ_DX * T * WALL_T, PROJ_DY * T * WALL_T], 2); return; }   // 北边界外墙
      // 大房间同侧连续墙：由最西格统一画成整段（消除格界接缝），其余格跳过
      const m = masterRoom(r);
      if (m.area > 1) {
        if (inMap(r.x - 1, r.y) && masterRoom(room(r.x - 1, r.y)) === m && !room(r.x - 1, r.y).edges.n) return;
        let len = 1;
        while (inMap(r.x + len, r.y) && masterRoom(room(r.x + len, r.y)) === m && !room(r.x + len, r.y).edges.n) len++;
        drawWall3D(A, proj(r.x + len, r.y), [PROJ_DX * T * WALL_T, PROJ_DY * T * WALL_T]);
        return;
      }
      drawWall3D(A, B, [PROJ_DX * T * WALL_T, PROJ_DY * T * WALL_T]);
    } });
    if (!r.edges.w) {
      // 整段长度在入队时预计算：key 以段落最南格排序——整段墙必须画在组内所有格地板之后，
      // 否则竖向合并房南段墙面会被后画的南侧格地板盖住（左/右边界尤其明显）
      const mw = masterRoom(r);
      let wLen = 1, wFirst = true;
      if (mw.area > 1) {
        if (inMap(r.x, r.y - 1) && masterRoom(room(r.x, r.y - 1)) === mw && !room(r.x, r.y - 1).edges.w) wFirst = false;
        else while (inMap(r.x, r.y + wLen) && masterRoom(room(r.x, r.y + wLen)) === mw && !room(r.x, r.y + wLen).edges.w) wLen++;
      }
      items.push({ key: (r.y + wLen - 0.5) * PROJ_DY * T - 0.02 * T, fn: () => {
        // 组内边永不画墙（同北墙守卫）
        if (inMap(r.x - 1, r.y) && !room(r.x - 1, r.y).collapsed && masterRoom(room(r.x - 1, r.y)) === masterRoom(r)) return;
        const A = proj(r.x, r.y), B = proj(r.x, r.y + 1);
        const key = edgeKey(r.x, r.y, r.x - 1, r.y);
        if (anims.some(a2 => a2.holdEdge === key)) return;   // 升墙动画期间静态墙抑制（先走后墙）
        if (r.x > 0 && S.brokenEdges.has(key)) { drawRubble(A, B, idx(r.x, r.y) + 3); return; }
        { const gw = shownGoldHp(key); if (gw) { drawGoldWall(A, B, [WALL_T * T, 0], gw); return; } }
        if (r.base && r.x === 0) { drawGoldWall(A, B, [WALL_T * T, 0], 2); return; }   // 西边界外墙
        // 大房间同侧连续墙：由最北格统一画成整段，其余格跳过
        if (mw.area > 1) {
          if (!wFirst) return;
          drawWall3D(A, proj(r.x, r.y + wLen), [WALL_T * T, 0]);
          return;
        }
        drawWall3D(A, B, [WALL_T * T, 0]);
      } });
    }
    // 纱帘：从桥面垂到地面的分割面，画在内容物之前（衬在兵后，分割而不遮挡）
    if (r.partition) items.push({ key: midKey - 0.01 * T, fn: () => {
      const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
            C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
      drawPartitionCurtain(A, B, C, D, r.partition);
    } });
    // 未探索房间不画内容物（标记/士兵），防止迷雾下透出剪影泄密
    items.push({ key: midKey + 0.001 * r.x, fn: () => { if (known(r)) drawContents(r, distP); } });
    // 中央隔断廊桥：高架横跨房间顶部，画在内容物之后，形成"桥上兵下"的高度差
    // （仅不可见房间走这里——随后会被迷雾柔化；可见房间在迷雾之后 crisp 重画）
    if (r.partition) items.push({ key: midKey + 0.45 * T, fn: () => {
      if (distP[idx(r.x, r.y)] <= CONFIG.VISION) return;
      const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
            C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
      drawPartition(A, B, C, D, r.partition);
    } });
    if (r.y === CONFIG.H - 1 && !r.edges.s) items.push({ key: (r.y + 1) * PROJ_DY * T + 0.02 * T, fn: () => {
      const A = proj(r.x, r.y + 1), B = proj(r.x + 1, r.y + 1);
      if (r.base) { drawGoldWall(A, B, [-PROJ_DX * T * WALL_T, -PROJ_DY * T * WALL_T], 2); return; }   // 南边界外墙
      // 边界墙同样整段化（横向合并房）
      const m = masterRoom(r);
      if (m.area > 1) {
        if (inMap(r.x - 1, r.y) && masterRoom(room(r.x - 1, r.y)) === m && !room(r.x - 1, r.y).edges.s) return;
        let len = 1;
        while (inMap(r.x + len, r.y) && masterRoom(room(r.x + len, r.y)) === m && !room(r.x + len, r.y).edges.s) len++;
        drawWall3D(A, proj(r.x + len, r.y + 1), [-PROJ_DX * T * WALL_T, -PROJ_DY * T * WALL_T]);
        return;
      }
      drawWall3D(A, B, [-PROJ_DX * T * WALL_T, -PROJ_DY * T * WALL_T]);
    } });
    if (r.x === CONFIG.W - 1 && !r.edges.e) {
      // 同西墙：key 以段落最南格排序，防止南段被后画地板盖住
      const me = masterRoom(r);
      let eLen = 1, eFirst = true;
      if (me.area > 1) {
        if (inMap(r.x, r.y - 1) && masterRoom(room(r.x, r.y - 1)) === me && !room(r.x, r.y - 1).edges.e) eFirst = false;
        else while (inMap(r.x, r.y + eLen) && masterRoom(room(r.x, r.y + eLen)) === me && !room(r.x, r.y + eLen).edges.e) eLen++;
      }
      items.push({ key: (r.y + eLen - 0.5) * PROJ_DY * T + 0.03 * T, fn: () => {
        const A = proj(r.x + 1, r.y), B = proj(r.x + 1, r.y + 1);
        if (r.base) { drawGoldWall(A, B, [-WALL_T * T, 0], 2); return; }   // 东边界外墙
        if (me.area > 1) {
          if (!eFirst) return;
          drawWall3D(A, proj(r.x + 1, r.y + eLen), [-WALL_T * T, 0]);
          return;
        }
        drawWall3D(A, B, [-WALL_T * T, 0]);
      } });
    }
  }
  // 大房间玩家军团：按立足点深度插入（避免被南侧格地板盖住下半编队）
  {
    const pm = masterRoom(room(p.x, p.y));
    if (pm.area > 1 && armyTotal() > 0 && known(pm)) {
      const psp = groupStandPoint(pm);
      items.push({ key: (psp.y + 0.4) * PROJ_DY * T, fn: () => drawMergedPlayerArmy(pm, psp) });
    }
  }
  items.sort((a, b) => a.key - b.key);
  for (const it of items) it.fn();

  drawMidFog(distP);

  // 雾层之后才画“紫晶异彩”，使它能被看见但仍没有房间内容或身份信息。
  drawOmenRumors(distP);
  drawSupplyGateMarkers();

  // 公开大本营与敌情信标都不能被雾层盖回去。
  redrawBaseGoldWalls();
  drawBeaconIntelMarkers(distP);
  for (const gate of retreatGates()) drawRetreatIntelMarker(gate);
  for (const e of S.enemies) if (e.returning) {
    const [x, y] = proj(e.x + 0.5, e.y + 0.5);
    ctx.save(); ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.strokeStyle = '#251d17'; ctx.lineWidth = 4; ctx.fillStyle = '#ffdc82';
    const text = '回防 ' + e.size + '人';
    ctx.strokeText(text, x, y - T * 0.28); ctx.fillText(text, x, y - T * 0.28); ctx.restore();
  }
  if (S.pendingCell === 'relay' && relayPreview) {
    for (const r of relayPreview.cells) {
      poly([proj(r.x,r.y),proj(r.x+1,r.y),proj(r.x+1,r.y+1),proj(r.x,r.y+1)], 'rgba(40,205,178,.48)', '#b5fff2', 2);
      const [x, y] = proj(r.x + 0.5, r.y + 0.5);
      ctx.save(); ctx.fillStyle = '#142e29'; ctx.textAlign = 'center'; ctx.font = 'bold 13px sans-serif';
      ctx.fillText(S.midKeyTarget === r ? '确认' : relayPreview.steps + '步', x, y); ctx.restore();
    }
  }

  // 建造墙壁·分房流程覆盖层（徽标/条带/落墙点/两侧着色），迷雾之后 crisp 绘制
  drawSplitFlow();
  drawPartitionBuildSelect();

  // 可见房间的隔断廊桥：在迷雾之后 crisp 重画，拱顶探入身后雾区也保持清晰
  for (const r of S.rooms) {
    if (!r.partition || r.collapsed) continue;
    if (distP[idx(r.x, r.y)] > CONFIG.VISION) continue;
    const A = proj(r.x, r.y), B = proj(r.x + 1, r.y),
          C = proj(r.x + 1, r.y + 1), D = proj(r.x, r.y + 1);
    drawPartition(A, B, C, D, r.partition);
  }

  // ★ 大本营狼烟：金城堡是公开地标——本体与驻军隔迷雾常显（drawContents 已画）。
  //   狼烟、金墙与小地图红框已经形成识别组合，不再在模型旁重复写名称。
  if (S.basePos && inMap(S.basePos.x, S.basePos.y)) {
    const br = room(S.basePos.x, S.basePos.y);
    if (!br.collapsed && distP[idx(br.x, br.y)] > CONFIG.VISION) {
      const [bx, by] = proj(br.x + 0.5, br.y + 0.18);
      // 狼烟：灰烟袅袅上升（随风微摆，循环动画）——大本营本体已由 drawContents 常显
      const ph0 = nowMs() / 900;
      ctx.fillStyle = 'rgba(120,112,105,.45)';
      for (let i = 0; i < 3; i++) {
        const ph = (ph0 + i * 0.7) % 2.1;
        ctx.beginPath();
        ctx.arc(bx + Math.sin(ph * 2.4 + i * 1.7) * 3 - ph * 2, by - 15 - ph * 9, 2 + ph * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/* 机会定位只叠加已知通路与目标环，不移动军团，也不标记未探索的中转点。 */
function drawOpportunityMinimapTrace(c, px, py) {
  if (typeof situationOpportunityTrace !== 'function') return;
  const trace = situationOpportunityTrace();
  if (!trace || trace.layer !== S.layer) return;
  const color = S.layer === 'lower' ? '#e5bd7b' : '#986421';
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (trace.reachable && trace.path.length > 1) {
    c.beginPath();
    trace.path.forEach((p, i) => {
      if (i) c.lineTo(px(p.x), py(p.y));
      else c.moveTo(px(p.x), py(p.y));
    });
    c.strokeStyle = '#fff8e8'; c.lineWidth = 3; c.stroke();
    c.strokeStyle = color; c.lineWidth = 1.5; c.stroke();
  }
  const x = px(trace.target.x), y = py(trace.target.y);
  c.setLineDash(trace.reachable ? [] : [3, 2]);
  c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2);
  c.strokeStyle = '#fff8e8'; c.lineWidth = 3.5; c.stroke();
  c.strokeStyle = color; c.lineWidth = 2; c.stroke();
  if (!trace.reachable) {
    c.setLineDash([]);
    c.beginPath(); c.moveTo(x - 3, y - 3); c.lineTo(x + 3, y + 3);
    c.moveTo(x - 3, y + 3); c.lineTo(x + 3, y - 3); c.stroke();
  }
  c.restore();
}

/* 左上角小地图：已探索布局 + 设施标记（不显示敌军），仅中层显示 */
function drawMinimap() {
  const el = $('#minimap');
  if (!el || !el.getContext) return;
  if (el.classList) el.classList.remove('hidden');
  const c = el.getContext('2d');
  if (!c || !c.fillRect) return;
  if (S.layer === 'upper' && S.upper) return drawSkyMinimap(el, c);
  if (S.layer === 'lower' && S.lower) return drawAbyssMinimap(el, c);
  if (S.layer !== 'mid') { if (el.classList) el.classList.add('hidden'); return; }
  const on = true;
  const W = el.width || 210, H = el.height || 180;
  c.clearRect(0, 0, W, H);
  const cs = Math.min((W - 16) / CONFIG.W, (H - 16) / CONFIG.H);
  const px = (x) => (W - cs * CONFIG.W) / 2 + x * cs;
  const py = (y) => (H - cs * CONFIG.H) / 2 + y * cs;
  const p = S.player;
  const distP = bfsDist(p.x, p.y);
  for (const r of S.rooms) {
    const id = idx(r.x, r.y);
    const vis = distP[id] <= CONFIG.VISION;
    const known = vis || S.explored.has(id);
    c.fillStyle = !known ? '#96afa9' : vis ? '#fff0cf' : '#a89a80';
    c.fillRect(px(r.x) + 0.5, py(r.y) + 0.5, cs - 1, cs - 1);
    if (known && r.scorched) {
      // 与主地图一致的暖褐焦土：暗色爆心 + 炭裂余热，不再使用突兀的黑块/红叉。
      c.fillStyle = '#715b49';
      c.fillRect(px(r.x) + 0.5, py(r.y) + 0.5, cs - 1, cs - 1);
      c.fillStyle = '#40322a';
      c.beginPath(); c.ellipse(px(r.x + 0.5), py(r.y + 0.5), cs * 0.25, cs * 0.13, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(154,91,57,.65)'; c.lineWidth = Math.max(0.7, cs * 0.035);
      c.beginPath(); c.moveTo(px(r.x + 0.38), py(r.y + 0.53)); c.lineTo(px(r.x + 0.62), py(r.y + 0.47)); c.stroke();
    }
    if (!known) {
      // 天恩·藏宝图：资源房/商店提前在迷雾区标空心点（只给方位，不露细节）
      if (S.skyChart && (r.resource || r.shop) && !r.collapsed) {
        c.strokeStyle = r.shop ? 'rgba(201,106,42,.9)' : 'rgba(201,162,39,.9)'; c.lineWidth = 1.2;
        c.beginPath(); c.arc(px(r.x + 0.5), py(r.y + 0.5), cs * 0.16, 0, Math.PI * 2); c.stroke();
      }
      continue;
    }
    c.strokeStyle = 'rgba(110,90,60,.75)'; c.lineWidth = 1.5;
    c.beginPath();
    if (!r.edges.n) { c.moveTo(px(r.x), py(r.y)); c.lineTo(px(r.x + 1), py(r.y)); }
    if (!r.edges.s) { c.moveTo(px(r.x), py(r.y + 1)); c.lineTo(px(r.x + 1), py(r.y + 1)); }
    if (!r.edges.w) { c.moveTo(px(r.x), py(r.y)); c.lineTo(px(r.x), py(r.y + 1)); }
    if (!r.edges.e) { c.moveTo(px(r.x + 1), py(r.y)); c.lineTo(px(r.x + 1), py(r.y + 1)); }
    c.stroke();
    const dot = (color) => {
      c.fillStyle = color;
      c.beginPath(); c.arc(px(r.x + 0.5), py(r.y + 0.5), cs * 0.18, 0, Math.PI * 2); c.fill();
    };
    const ring = () => {
      c.strokeStyle = 'rgba(255,251,232,.85)'; c.lineWidth = 1;
      c.beginPath(); c.arc(px(r.x + 0.5), py(r.y + 0.5), cs * 0.3, 0, Math.PI * 2); c.stroke();
    };
    if (r.base) dot('#a03024');
    else if (r.shop) dot('#c96a2a');
    else if (r.crack) { dot(r.crackUsed ? '#8a8d98' : '#3f6fb5'); ring(); } // 已闭合裂缝置灰
    else if (r.tunnel) { dot('#4a3f5f'); ring(); }
    else if (r.omen) { dot('#e0ad2e'); ring(); }
    else if (r.resource) dot('#c9a227');
  }
  // 大本营方位是公开情报：未探索也在小地图常显（外圈白环衬底，雾区里也醒目）
  if (S.basePos) {
    const bx = px(S.basePos.x + 0.5), by = py(S.basePos.y + 0.5);
    c.fillStyle = '#a03024';
    c.beginPath(); c.arc(bx, by, cs * 0.18, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,251,232,.9)'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(bx, by, cs * 0.3, 0, Math.PI * 2); c.stroke();
  }
  for (const rt of retreatGates()) {
    const rx = px(rt.x + 0.5), ry = py(rt.y + 0.5);
    c.save();
    c.strokeStyle = S.retreat ? 'rgba(64,132,155,.9)' : 'rgba(87,108,151,.82)';
    c.lineWidth = 1;
    if (c.setLineDash) c.setLineDash([3, 2]);
    c.beginPath();
    c.moveTo(px(rt.x + 0.5), py(rt.y - 3));
    c.lineTo(px(rt.x + 4), py(rt.y + 0.5));
    c.lineTo(px(rt.x + 0.5), py(rt.y + 4));
    c.lineTo(px(rt.x - 3), py(rt.y + 0.5));
    c.closePath(); c.stroke();
    if (c.setLineDash) c.setLineDash([]);
    c.fillStyle = S.retreat ? '#438aa3' : '#7082aa';
    c.beginPath(); c.arc(rx, ry, Math.max(2.5, cs * 0.2), 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#fff8e8'; c.lineWidth = 1.2;
    c.beginPath(); c.arc(rx, ry, Math.max(3.8, cs * 0.3), 0, Math.PI * 2); c.stroke();
    c.restore();
  }
  // 辎道关口属于公开行动情报：橙色方旗常驻，不依赖视野，也不泄露车队当前格。
  for (const e of S.enemies) {
    if (!supplyGateOpen(e)) continue;
    const g = e.gate, mx = px(g.x + 0.5), my = py(g.y + 0.5), rr = Math.max(2.5, cs * 0.22);
    c.fillStyle = '#d48638';
    c.beginPath(); c.moveTo(mx, my - rr); c.lineTo(mx + rr, my); c.lineTo(mx, my + rr); c.lineTo(mx - rr, my); c.closePath(); c.fill();
    c.strokeStyle = '#fff1cf'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(mx, my - rr); c.lineTo(mx + rr, my); c.lineTo(mx, my + rr); c.lineTo(mx - rr, my); c.closePath(); c.stroke();
  }
  // 可见敌军：重载车队用与其辎道关口一致的橙色，普通敌军保持红色。
  for (const e of S.enemies) {
    if (!situationEnemyVisible(e, distP)) continue;
    const heavy = e.role === 'supply' && (!!e.heavy || !!e.gate);
    const openGate = heavy && !!e.gate && supplyGateOpen(e);
    const ex = px(e.x + 0.72), ey = py(e.y + 0.72), er = Math.max(2, cs * 0.14);
    c.fillStyle = heavy ? '#d48638' : '#d03a2e';
    c.beginPath(); c.arc(ex, ey, er, 0, Math.PI * 2); c.fill();
    if (openGate || e.returning) {
      c.strokeStyle = e.returning ? '#ffd447' : '#fff1cf'; c.lineWidth = e.returning ? 2 : 1;
      c.beginPath(); c.arc(ex, ey, er * 1.55, 0, Math.PI * 2); c.stroke();
    }
  }
  // 动静标记：青色与红色敌军、蓝色玩家、金色主动追踪拉开色相差（留 2 天）。
  for (const np of (S.noisePings || [])) {
    if (S.day - np.day > 2) continue;
    const fresh = S.day - np.day === 0;
    const w = Date.now() / 170;
    const pulse = fresh ? 1 + 0.28 * Math.sin(w) : 1;
    const alpha = (0.85 - (S.day - np.day) * 0.3) * (fresh ? 0.8 + 0.2 * Math.cos(w) : 1);
    const mx = px(np.x + 0.5), my = py(np.y + 0.5), rr = cs * 0.3 * pulse;
    c.strokeStyle = `rgba(20,148,158,${alpha})`; c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(mx, my - rr); c.lineTo(mx + rr, my); c.lineTo(mx, my + rr); c.lineTo(mx - rr, my);
    c.closePath(); c.stroke();
  }
  c.fillStyle = '#2c4f84';
  c.beginPath(); c.arc(px(p.x + 0.5), py(p.y + 0.5), cs * 0.3, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#fffbe8'; c.lineWidth = 1.5;
  c.beginPath(); c.arc(px(p.x + 0.5), py(p.y + 0.5), cs * 0.3, 0, Math.PI * 2); c.stroke();
  drawOpportunityMinimapTrace(c, px, py);
}

/* 上层小地图：浮岛分布 + 设施 + 可见范围内敌军（不显示范围外敌军） */
function drawSkyMinimap(el, c) {
  const U = S.upper;
  const W = el.width || 210, H = el.height || 180;
  c.clearRect(0, 0, W, H);
  let maxX = 1, maxY = 1;
  for (const i of U.islands) { maxX = Math.max(maxX, i.x); maxY = Math.max(maxY, i.y); }
  const cs = Math.min((W - 20) / maxX, (H - 20) / maxY);
  const px = (x) => 10 + x * cs, py = (y) => 10 + y * cs;
  const from = U.islands[U.playerIsl];
  const sight = 9 * (U.ferryBoost ? 1.5 : 1);
  for (const isl of U.islands) {
    const x = px(isl.x), y = py(isl.y);
    const big = isl.type !== 'normal';
    c.fillStyle = big ? '#c9a227' : '#7a9a5c';
    c.beginPath(); c.arc(x, y, big ? 5 : 4, 0, Math.PI * 2); c.fill();
    if (isl.crack) { c.fillStyle = '#3f6fb5'; c.beginPath(); c.arc(x - 5, y - 5, 2, 0, Math.PI * 2); c.fill(); }
    if (isl.tunnel) { c.fillStyle = '#4a3f5f'; c.beginPath(); c.arc(x + 5, y + 4, 2, 0, Math.PI * 2); c.fill(); }
    if (isl.treasure) { c.fillStyle = '#d9a441'; c.beginPath(); c.arc(x + 5, y - 5, 2, 0, Math.PI * 2); c.fill(); }
    if (isl.ferry !== 'alive') {
      c.strokeStyle = '#a04030'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(x - 3, y - 3); c.lineTo(x + 3, y + 3);
      c.moveTo(x + 3, y - 3); c.lineTo(x - 3, y + 3); c.stroke();
    }
    if (Math.hypot(from.x - isl.x, from.y - isl.y) <= sight || isCmdr('bai')) {   // 白泽·先机：敌军全图标记
      for (const e of U.enemies.filter(e => e.isl === isl.id)) {
        c.fillStyle = '#b03a2e';
        c.beginPath(); c.arc(x, y + 7, 2.5, 0, Math.PI * 2); c.fill();
      }
    }
    if (isl.id === U.playerIsl) {
      // 当前所在岛：蓝芯 + 白圈 + 外环
      c.fillStyle = '#2c4f84';
      c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fffbe8'; c.lineWidth = 1.8;
      c.beginPath(); c.arc(x, y, 6.5, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(255,251,232,.4)';
      c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.stroke();
    }
  }
  drawOpportunityMinimapTrace(c, px, py);
}

/* 下层小地图：已探索平台与通道、部落/宝藏、当前位置（未探索只示轮廓） */
function drawAbyssMinimap(el, c) {
  const L = S.lower;
  const W = el.width || 210, H = el.height || 180;
  c.clearRect(0, 0, W, H);
  let maxX = 1, maxY = 1;
  for (const p of L.platforms) { maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  const cs = Math.min((W - 20) / maxX, (H - 20) / maxY);
  const px = (x) => 10 + x * cs, py = (y) => 10 + y * cs;
  for (const e of L.edges) {
    const a = L.platforms[e.a], b = L.platforms[e.b];
    if (!a.seen || !b.seen) continue;
    c.strokeStyle = e.broken ? 'rgba(150,110,180,.5)' : e.fold ? '#895aa7' : e.built ? 'rgba(150,116,235,.85)' : 'rgba(135,120,185,.6)';
    c.lineWidth = e.fold ? 2.1 : e.built ? 1.4 : 0.8;
    if (e.broken) c.setLineDash([3, 3]);
    c.beginPath(); c.moveTo(px(a.x), py(a.y)); c.lineTo(px(b.x), py(b.y)); c.stroke();
    c.setLineDash([]);
  }
  for (const p of L.platforms) {
    const x = px(p.x), y = py(p.y);
    c.fillStyle = p.rift ? '#df75b7' : (p.seen ? '#c2bcd6' : 'rgba(120,110,150,.55)');
    c.beginPath();
    if (p.rift) { c.moveTo(x, y - 4); c.lineTo(x + 4, y); c.lineTo(x, y + 4); c.lineTo(x - 4, y); c.closePath(); }
    else c.arc(x, y, 3.2, 0, Math.PI * 2);
    c.fill();
    if (typeof isPlatformPolluted === 'function' && isPlatformPolluted(p, L)) {
      c.strokeStyle = 'rgba(142,69,68,.92)'; c.lineWidth = 1.5;
      c.beginPath(); c.arc(x, y, 5.2, 0, Math.PI * 2); c.stroke();
    }
    if ((p.seen || isCmdr('bai')) && p.tribe > 0) { c.fillStyle = '#b03a2e'; c.beginPath(); c.arc(x + 4, y - 4, 2.2, 0, Math.PI * 2); c.fill(); }
    if (L.rebels.some(r => r.plat === p.id)) {   // 叛军：左下暗红叉标
      c.strokeStyle = '#ff5040'; c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(x - 6, y + 3); c.lineTo(x - 2, y + 7);
      c.moveTo(x - 2, y + 3); c.lineTo(x - 6, y + 7);
      c.stroke();
    }
    if (p.seen && p.treasure) { c.fillStyle = '#d9a441'; c.beginPath(); c.arc(x - 4, y - 4, 2, 0, Math.PI * 2); c.fill(); }
    if (p.id === L.plat) {
      // 当前平台：亮芯 + 双圈
      c.fillStyle = '#cfe4ff';
      c.beginPath(); c.arc(x, y, 3.4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#9fc2e8'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(x, y, 5.8, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = 'rgba(159,194,232,.45)';
      c.beginPath(); c.arc(x, y, 8, 0, Math.PI * 2); c.stroke();
    }
  }
  drawOpportunityMinimapTrace(c, px, py);
}

// 高频事件（mousemove）置脏合并：每帧最多重绘一次，无 rAF 的环境（测试桩）立即绘制
let drawQueued = false;
function queueDraw() {
  if (typeof requestAnimationFrame !== 'function') { drawMap(); return; }
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; drawMap(); });
}

// 窗口缩放、移动端地址栏伸缩会连续触发 resize；合并为一帧一次，避免重复分配 Canvas 缓冲。
let canvasLayoutQueued = false;
function queueCanvasLayout() {
  if (canvasLayoutQueued) return;
  canvasLayoutQueued = true;
  const refresh = () => {
    canvasLayoutQueued = false;
    fitCanvas();
    queueDraw();
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(refresh);
  else setTimeout(refresh, 0);
}

function drawMap() {
  drawMinimap();
  if (!ctx || !ctx.clearRect) return;
  ctx.clearRect(0, 0, VW, VH);
  const shake = ramShake() + combatShake();
  ctx.save();
  if (shake) ctx.translate(shake, -Math.abs(shake) * 0.35);
  if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].draw) UI[S.layer].draw();
  else drawMidMap();
  ctx.restore();
  if (typeof storyDrawMarker === 'function') storyDrawMarker();
  // 动画（含层间转场遮盖）随每次绘制生效——否则同步 render 会闪一帧无遮盖的地图
  if (anims.length) drawAnims(nowMs());
  // 教学指引画在独立透明层（guidec），由 scenarios.js 的 rAF 循环驱动，不占地图重绘
  if (typeof drawGoalArrow === 'function') drawGoalArrow();   // 实战态势板的主动追踪箭头
}

/* 屏幕坐标 → 中层房间（逆投影） */
function cellFromScreen(mx, my) {
  const y = (my - OY) / (PROJ_DY * T);
  const x = (mx - OX - y * PROJ_DX * T) / T;
  const cx = Math.floor(x), cy = Math.floor(y);
  return inMap(cx, cy) ? { x: cx, y: cy } : null;
}

/* 触屏没有 hover：长按可交战目标时复用现有地点卡和战斗预估。
 * 只要预览成功，本次抬手就不会执行移动，避免“想看结果却直接开战”。 */
function touchCombatPreviewAt(mx, my, clientX, clientY) {
  if (S.over || S.pendingCell || S.pendingEdge || mapTipBlocked()) return false;
  let lines = [];
  if (S.layer === 'mid') {
    const cell = cellFromScreen(mx, my);
    if (!cell) return false;
    const r = room(cell.x, cell.y);
    if (!midCombatantsAt(r).length || !canActivelyEnterMid(r)) return false;
    lines = tipLinesMid(cell);
  } else if (S.layer === 'upper' && S.upper && typeof skyIslandAtScreen === 'function') {
    const isl = skyIslandAtScreen(mx, my);
    if (!isl) return false;
    lines = tipLinesUpper(isl);
  } else if (S.layer === 'lower' && S.lower) {
    let best = null, bd = Infinity;
    for (const p of S.lower.platforms) {
      const [px, py] = proj(p.x, p.y);
      const d = Math.hypot(mx - px, my - py) / (T * 0.5);
      if (d < bd) { bd = d; best = p; }
    }
    if (!best || bd > 1.2) return false;
    lines = tipLinesLower(best);
  }
  if (!lines.some(line => String(line).includes('combat-forecast'))) return false;
  mapTip(['<b>长按战斗预览 · 松手不会行动</b>', ...lines].join('<br>'), clientX, clientY);
  return true;
}

function setupCanvas() {
  cv = $('#mapc');
  ctx = cv.getContext ? cv.getContext('2d') : null;
  fitCanvas();
  // 重新开局会复用同一张画布；事件和低频特效只应注册一次，否则每局都会叠加监听器。
  if (cv.dataset && cv.dataset.canvasBound === '1') return;
  if (cv.dataset) cv.dataset.canvasBound = '1';
  const actionPanel = $('#action-panel');
  if (actionPanel && actionPanel.addEventListener)
    actionPanel.addEventListener('mouseenter', clearMapHoverForPanel);
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', queueCanvasLayout);
    if (window.visualViewport && window.visualViewport.addEventListener)
      window.visualViewport.addEventListener('resize', queueCanvasLayout);
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('mousemove', (e) => { if (typeof noiseHover === 'function') noiseHover(e); });
    }
  }
  // 深渊余烬低频刷新；后台保留计时，但不重画。
  if (typeof setInterval === 'function') {
    const tick = setInterval(() => { if (S.layer === 'lower' && !S.over && !document.hidden) drawMap(); }, 600);
    if (tick.unref) tick.unref();
  }
  if (!cv.addEventListener) return;
  // 上/下层自由视口：拖拽平移（超过 5px 算拖拽，不算点击）、滚轮缩放、双击回中
  let ucamDown = null, ucamDragged = false, ucamSuppressClickUntil = 0;
  // 松开可能发生在画布外（甚至浏览器失焦），不能只依赖 canvas 的 mouseup。
  // 否则旧的起点会滞留，下一次鼠标划过画布仍会被当成拖拽平移。
  const ucamEndDrag = () => {
    if (ucamDragged) ucamSuppressClickUntil = Date.now() + 120;
    ucamDown = null;
    if (cv.style) cv.style.cursor = '';
    setTimeout(() => { ucamDragged = false; }, 0);   // 保留本次 click 的“刚拖过”拦截
  };
  cv.addEventListener('mousedown', (e) => {
    if (Date.now() - touchRecent < 400) return;   // 触摸事件后忽略浏览器合成的鼠标事件
    if (e.button !== 0 || S.layer === 'mid' || S.over) return;
    ucamDown = [e.offsetX, e.offsetY]; ucamDragged = false;
  });
  cv.addEventListener('mousemove', (e) => {
    if (Date.now() - touchRecent < 400) return;
    if (!ucamDown || S.layer === 'mid' || S.over) return;
    // window.mouseup 偶尔会在切出窗口/覆盖层时漏到画布；buttons 是第二道保险。
    if (e.buttons !== undefined && !(e.buttons & 1)) { ucamEndDrag(); return; }
    const dx = e.offsetX - ucamDown[0], dy = e.offsetY - ucamDown[1];
    if (!ucamDragged && Math.hypot(dx, dy) < 5) return;
    ucamDragged = true;
    UCAM.ox += dx; UCAM.oy += dy;
    ucamDown = [e.offsetX, e.offsetY];
    cv.style.cursor = 'grabbing';
    queueDraw();
  });
  cv.addEventListener('mouseup', (e) => {
    if (Date.now() - touchRecent < 400) return;
    if (e.button === 0) ucamEndDrag();
  });
  // 画布内外共用同一结束逻辑：拖到边缘外再松开也不会粘住镜头。
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('mouseup', (e) => { if (e.button === 0) ucamEndDrag(); });
    window.addEventListener('blur', ucamEndDrag);
  }
  cv.addEventListener('dblclick', () => {
    if (Date.now() - touchRecent < 400) return;
    if (S.layer === 'mid' || S.over) return;
    ucamReset(); drawMap();
  });
  cv.addEventListener('wheel', (e) => {
    if (Date.now() - touchRecent < 400) return;
    if (S.layer === 'mid' || S.over) return;
    if (e.preventDefault) e.preventDefault();
    const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nk = Math.min(2.2, Math.max(ucamMinScale(), UCAM.k * f));
    const f2 = nk / UCAM.k;
    // 以光标为中心缩放
    UCAM.ox = e.offsetX - (e.offsetX - UCAM.ox) * f2;
    UCAM.oy = e.offsetY - (e.offsetY - UCAM.oy) * f2;
    UCAM.k = nk;
    queueDraw();
  }, { passive: false });
  cv.addEventListener('click', (e) => {
    if (Date.now() - touchRecent < 400) return;
    if (S.over) return;
    if (ucamDragged || Date.now() < ucamSuppressClickUntil) return;   // 刚拖完地图，这击是平移不是选择
    if (typeof storyHitTest === 'function' && storyHitTest(e.offsetX, e.offsetY)) return;
    if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].click) { UI[S.layer].click(e.offsetX, e.offsetY); return; }
    const cell = cellFromScreen(e.offsetX, e.offsetY);
    if (S.layer === 'mid' && S.pendingCell === 'buildwall') { onBuildwallClick(e.offsetX, e.offsetY, cell); return; }
    if (cell) onCellClick(cell.x, cell.y);
  });
  cv.addEventListener('mousemove', (e) => {
    if (Date.now() - touchRecent < 400) return;
    // 下层移动平台选落点时：跟踪悬停位置，预览接驳（game.js 的 unproj 由 lower.js 提供）
    if (S.layer === 'lower' && S.lower && typeof unproj === 'function'
      && S.pendingCell === 'space-move' && S.spaceSel && S.spaceSel.plat !== null) {
      const [wx, wy] = unproj(e.offsetX, e.offsetY);
      // 徙台落点跟随鼠标；锁定后保持原预览，避免 Enter 的实际落点与画面脱节。
      // 八向只保留给键盘快捷选择，不把鼠标限制在少数预设点上。
      if (!S.spaceSel.pos) S.lower.hoverPos = [wx, wy];
      queueDraw();
      return;
    }
    // 下层裂渊聚廊：跟踪远方平台，预览牵引/生成后的实体道路。
    if (S.layer === 'lower' && S.lower && S.pendingCell === 'space-fold') {
      let best = null, bd = Infinity;
      for (const q of S.lower.platforms) {
        const [qx, qy] = proj(q.x, q.y);
        const d = Math.hypot(e.offsetX - qx, e.offsetY - qy);
        if (d < bd) { bd = d; best = q; }
      }
      const next = best && bd < T * 0.65 && best.id !== S.lower.plat ? best.id : null;
      if (next !== S.lower.hoverFold) { S.lower.hoverFold = next; queueDraw(); }
      return;
    }
    // 下层筑路选目标时：跟踪悬停平台，预览新通道与穿台补连
    if (S.layer === 'lower' && S.lower && S.pendingCell === 'space-build') {
      let best = null, bd = Infinity;
      for (const q of S.lower.platforms) {
        const [qx, qy] = proj(q.x, q.y);
        const d = Math.hypot(e.offsetX - qx, e.offsetY - qy);
        if (d < bd) { bd = d; best = q; }
      }
      const from = lowerPlat(S.lower.plat);
      const hb = (best && bd < T * 0.6 && best.id !== S.lower.plat
        && platDist(from, best) <= (typeof spaceRange === 'function' ? spaceRange() : ABYSS.SPACE_RANGE)
        && !lowerConnected(S.lower.plat, best.id)) ? best.id : null;
      if (hb !== S.lower.hoverBuild) { S.lower.hoverBuild = hb; queueDraw(); }
      return;
    }
    if (!S.over && !S.pendingCell && !S.pendingEdge && !mapTipBlocked()
      && typeof storyHoverInfo === 'function') {
      const storyTip = storyHoverInfo(e.offsetX, e.offsetY);
      if (storyTip) { mapTip(storyTip, e.clientX, e.clientY); return; }
    }
    if (S.layer === 'mid') {
      const cell = cellFromScreen(e.offsetX, e.offsetY);
      const changed = JSON.stringify(cell) !== JSON.stringify(S.hover);
      if (changed) { S.hover = cell; queueDraw(); }
      if (S.over || S.pendingCell || S.pendingEdge || !cell || mapTipBlocked()) { mapTip(null); return; }
      const lines = tipLinesMid(cell);
      mapTip(lines.length ? lines.join('<br>') : null, e.clientX, e.clientY);
      return;
    }
    // 上/下层：最近设施悬停提示（选择模式下不弹，免得挡预览）
    if (S.over || S.pendingCell || mapTipBlocked()) { mapTip(null); return; }
    if (S.layer === 'upper' && S.upper) {
      const best = typeof skyIslandAtScreen === 'function'
        ? skyIslandAtScreen(e.offsetX, e.offsetY) : null;
      const next = best ? best.id : null;
      if (S.upper.hoverIsl !== next) { S.upper.hoverIsl = next; queueDraw(); }
      mapTip(best ? tipLinesUpper(best).join('<br>') : null, e.clientX, e.clientY);
    } else if (S.layer === 'lower' && S.lower) {
      let best = null, bd = Infinity;
      for (const p of S.lower.platforms) {
        const [cx2, cy2] = proj(p.x, p.y);
        const d = Math.hypot(e.offsetX - cx2, e.offsetY - cy2) / (T * 0.5);
        if (d < bd) { bd = d; best = p; }
      }
      const next = best && bd <= 1.2 ? best.id : null;
      if (S.lower.hoverPlat !== next) { S.lower.hoverPlat = next; queueDraw(); }
      mapTip(best && bd <= 1.2 ? tipLinesLower(best).join('<br>') : null, e.clientX, e.clientY);
    }
  });
  /* ---- 触摸支持（手机/平板）：单指拖拽平移、双指捏合缩放、单击选格、双击回中 ----
   * 触摸事件没有 offsetX，统一用 getBoundingClientRect 换算；
   * preventDefault 阻止页面手势与浏览器合成的鼠标事件（鼠标处理器另有 touchRecent 闸门）。 */
  const evPos = (e) => {
    const r = cv.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return [t.clientX - r.left, t.clientY - r.top];
  };
  let touchRecent = 0, touchDown = null, touchPinch = null, touchMoved = false, lastTap = 0;
  let touchHoldTimer = null, touchOrigin = null, touchPreviewed = false;
  let touchLast = null;   // 中层滑动的轨迹末端
  const clearTouchHold = () => {
    if (touchHoldTimer !== null) clearTimeout(touchHoldTimer);
    touchHoldTimer = null;
  };
  cv.addEventListener('touchstart', (e) => {
    if (S.over) return;
    touchRecent = Date.now();
    if (e.cancelable) e.preventDefault();
    clearTouchHold();
    if (touchPreviewed) mapTip(null);
    touchPreviewed = false;
    touchMoved = false; touchLast = null;
    if (e.touches.length === 1) {
      touchDown = evPos(e);
      touchOrigin = touchDown.slice();
      touchPinch = null;
      const first = e.touches[0], cx = first.clientX, cy = first.clientY;
      touchHoldTimer = setTimeout(() => {
        touchHoldTimer = null;
        if (!touchMoved && touchDown && touchCombatPreviewAt(touchDown[0], touchDown[1], cx, cy))
          touchPreviewed = true;
      }, 480);
    } else if (e.touches.length >= 2) {   // 双指：记录捏合起点（以两指中点缩放）
      touchOrigin = null;
      const r = cv.getBoundingClientRect();
      const a = e.touches[0], b = e.touches[1];
      const p1 = [a.clientX - r.left, a.clientY - r.top];
      const p2 = [b.clientX - r.left, b.clientY - r.top];
      touchPinch = { dist: Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), k: UCAM.k,
                     mid: [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2] };
      touchDown = null;
    }
  }, { passive: false });
  cv.addEventListener('touchmove', (e) => {
    if (S.over) return;
    touchRecent = Date.now();
    if (e.cancelable) e.preventDefault();
    if (touchPreviewed) return;
    if (e.touches.length === 1 && touchOrigin) {
      const p = evPos(e);
      if (Math.hypot(p[0] - touchOrigin[0], p[1] - touchOrigin[1]) > 8) clearTouchHold();
    } else clearTouchHold();
    if (e.touches.length >= 2 && touchPinch) {   // 双指捏合缩放（上/下层）
      if (S.layer !== 'mid') {
        const r = cv.getBoundingClientRect();
        const a = e.touches[0], b = e.touches[1];
        const p1 = [a.clientX - r.left, a.clientY - r.top];
        const p2 = [b.clientX - r.left, b.clientY - r.top];
        const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        if (d > 0) {
          const nk = Math.min(2.2, Math.max(ucamMinScale(), touchPinch.k * (d / touchPinch.dist)));
          const f2 = nk / UCAM.k;
          const m = touchPinch.mid;
          UCAM.ox = m[0] - (m[0] - UCAM.ox) * f2;
          UCAM.oy = m[1] - (m[1] - UCAM.oy) * f2;
          UCAM.k = nk;
          touchPinch.dist = d;
        }
        touchMoved = true;
        queueDraw();
      }
      return;
    }
    if (e.touches.length === 1 && touchDown && S.layer === 'mid') {
      touchLast = evPos(e);   // 中层：记录轨迹，抬手时判定滑动方向
      return;
    }
    if (e.touches.length === 1 && touchDown) {   // 单指拖拽平移（上/下层）
      if (S.layer !== 'mid') {
        const p = evPos(e);
        const dx = p[0] - touchDown[0], dy = p[1] - touchDown[1];
        if (!touchMoved && Math.hypot(dx, dy) < 5) return;
        touchMoved = true;
        UCAM.ox += dx; UCAM.oy += dy;
        touchDown = p;
        queueDraw();
      }
    }
  }, { passive: false });
  cv.addEventListener('touchend', (e) => {
    if (e.cancelable) e.preventDefault();
    touchRecent = Date.now();
    clearTouchHold();
    const previewed = touchPreviewed;
    touchPreviewed = false; touchOrigin = null;
    const wasPinch = !!touchPinch, moved = touchMoved, down = touchDown;
    touchDown = null; touchPinch = null;
    if (e.touches.length === 1) {   // 双指抬一指：以剩余手指为起点续拖，不误触
      const r = cv.getBoundingClientRect();
      const t = e.touches[0];
      touchDown = [t.clientX - r.left, t.clientY - r.top];
      touchMoved = moved;
      return;
    }
    if (previewed || wasPinch || moved || S.over || !down) return;
    // 中层短滑 = 向该方向走一格（同键盘方向键）；位移不足才当点选
    if (S.layer === 'mid' && touchLast) {
      const sdx = touchLast[0] - down[0], sdy = touchLast[1] - down[1];
      if (Math.hypot(sdx, sdy) > 28) {
        const dir = Math.abs(sdx) > Math.abs(sdy) ? (sdx > 0 ? 'e' : 'w') : (sdy > 0 ? 's' : 'n');
        keyMove(dir, false);
        return;
      }
    }
    // 单击 = 与 click 相同的选择逻辑；上/下层双击 = 回中
    const now = Date.now();
    if (S.layer !== 'mid') {
      if (now - lastTap < 350) { lastTap = 0; ucamReset(); queueDraw(); return; }
      lastTap = now;
    }
    if (S.layer !== 'mid' && UI[S.layer] && UI[S.layer].click) { UI[S.layer].click(down[0], down[1]); return; }
    const cell = cellFromScreen(down[0], down[1]);
    if (S.layer === 'mid' && S.pendingCell === 'buildwall') { onBuildwallClick(down[0], down[1], cell); return; }
    if (cell) onCellClick(cell.x, cell.y);
  });
  cv.addEventListener('touchcancel', () => {
    clearTouchHold();
    touchDown = null; touchPinch = null; touchOrigin = null; touchPreviewed = false; touchMoved = false;
  });
}

/* ---------------- 悬停提示（#map-tip） ----------------
 * 地图图标越来越多，别让玩家猜——悬停显示图标功能说明。
 * 三层共用一个小卡片，跟随光标、靠边自动翻转。 */
/* 有模态卡（事件卡/教学卡/商店）打开时：悬停提示让位 */
function mapTipBlocked() {
  if (typeof document === 'undefined' || !document.getElementById) return false;
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) return true;   // 作用卡（明白了）期间同样让位
  if (document.getElementById('travel-event') || document.getElementById('scen-modal')) return true;
  const sm = document.getElementById('shop-modal');
  if (sm && sm.classList && !sm.classList.contains('hidden')) return true;
  return false;
}

function mapTip(html, cx, cy) {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  let el = document.getElementById('map-tip');
  if (!html) { if (el && el.remove) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'map-tip';
    document.body.appendChild(el);
  }
  if (el.innerHTML !== html) el.innerHTML = html;
  if (isMobileTouchLayout()) {
    el.classList.add('mobile-map-tip');
    el.style.left = '6px'; el.style.right = '6px';
    el.style.top = 'auto'; el.style.bottom = '';
    return;
  }
  el.classList.remove('mobile-map-tip');
  el.style.right = ''; el.style.bottom = '';
  const w = 235, h = el.offsetHeight || 90;
  let x = cx + 16, y = cy + 12;
  if (typeof window !== 'undefined' && window.innerWidth && x + w > window.innerWidth - 8) x = cx - w - 12;
  if (typeof window !== 'undefined' && window.innerHeight && y + h > window.innerHeight - 8) y = cy - h - 10;
  el.style.left = x + 'px'; el.style.top = y + 'px';
}

/* 侧栏不是地图的一部分：鼠标离开画布进入行动栏时，清掉上一座设施遗留的说明与描边。 */
function clearMapHoverForPanel() {
  let changed = false;
  if (S.hover) { S.hover = null; changed = true; }
  if (S.upper && S.upper.hoverIsl !== null) { S.upper.hoverIsl = null; changed = true; }
  if (S.lower && S.lower.hoverPlat !== null) { S.lower.hoverPlat = null; changed = true; }
  mapTip(null);
  if (changed) drawMap();
}

/* ---------------- 手机面板与触屏检查 ---------------- */
let mobilePanelCurrent = 'action';
let mobileLayoutBound = false;
function mobileLayoutNeeded() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(max-width: 640px), (max-height: 500px) and (max-width: 960px)').matches;
}
function isMobileTouchLayout() {
  return !!(typeof document !== 'undefined' && document.body
    && document.body.classList.contains('mobile-layout'));
}
function mobilePanelTab(name) {
  if (!isMobileTouchLayout()) return;
  const right = document.getElementById('right-col');
  const collapsed = name === 'collapse';
  if (collapsed !== right.classList.contains('mobile-collapsed')) queueCanvasLayout();
  if (name === 'log' && logCollapsed) { logCollapsed = false; syncLogPanel(); }
  if (!collapsed) mobilePanelCurrent = name;
  right.classList.toggle('mobile-collapsed', collapsed);
  const ids = { army: 'army-panel', room: 'room-panel', action: 'action-panel', log: 'log-panel' };
  for (const [key, id] of Object.entries(ids)) {
    const panel = document.getElementById(id);
    if (panel) panel.classList.toggle('mobile-active', !collapsed && key === mobilePanelCurrent);
  }
  for (const b of document.querySelectorAll('#mobile-panel-tabs button[data-mobile-panel]'))
    b.classList.toggle('active', !collapsed && b.dataset.mobilePanel === mobilePanelCurrent);
  if (collapsed) mapTip(null);
}
function syncMobileLayout() {
  if (typeof document === 'undefined' || !document.body) return;
  const mobile = mobileLayoutNeeded();
  document.body.classList.toggle('mobile-layout', mobile);
  const right = document.getElementById('right-col');
  const logPanel = document.getElementById('log-panel');
  const logHost = document.getElementById('panel-bl');
  const tips = document.getElementById('tip-panel');
  const tipHost = mobile ? document.getElementById('room-panel') : document.body;
  if (tips && tips.parentNode !== tipHost) tipHost.appendChild(tips);
  if (mobile && right && logPanel && logPanel.parentNode !== right) right.appendChild(logPanel);
  if (!mobile && logHost && logPanel && logPanel.parentNode !== logHost) logHost.appendChild(logPanel);
  if (right) right.classList.remove('mobile-collapsed');
  if (mobile) mobilePanelTab(mobilePanelCurrent);
  else {
    for (const p of document.querySelectorAll('#right-col > .panel')) p.classList.remove('mobile-active');
    for (const b of document.querySelectorAll('#mobile-panel-tabs button')) b.classList.remove('active');
  }
  mapTip(null);
  if (typeof fitCanvas === 'function') { fitCanvas(); drawMap(); }
}
function setupMobileLayout() {
  const tabs = document.getElementById('mobile-panel-tabs');
  if (tabs && !tabs.dataset.bound) {
    tabs.dataset.bound = '1';
    for (const b of tabs.querySelectorAll('button[data-mobile-panel]'))
      b.addEventListener('click', () => mobilePanelTab(b.dataset.mobilePanel));
  }
  syncMobileLayout();
  if (!mobileLayoutBound && typeof window !== 'undefined' && window.addEventListener) {
    mobileLayoutBound = true;
    window.addEventListener('resize', syncMobileLayout);
  }
}

function setupMobileDpad() {
  const pad = document.getElementById('mobile-dpad');
  if (!pad || pad.dataset.bound === '1') return;
  pad.dataset.bound = '1';
  for (const b of pad.querySelectorAll('button[data-move-dir]')) {
    b.addEventListener('click', () => {
      const dir = b.dataset.moveDir;
      if (!KEY_DIRV[dir] || !isMobileTouchLayout() || S.layer !== 'mid' || S.over) return;
      b.classList.remove('mobile-dir-pressed');
      void b.offsetWidth;
      b.classList.add('mobile-dir-pressed');
      keyMove(dir, false);
    });
    b.addEventListener('animationend', () => b.classList.remove('mobile-dir-pressed'));
  }
}

/* 大本营金城墙账本：完好面数 / 破口面数 / 守城弩手 / 预计箭雨（攻城决策的一眼情报） */
function baseWallStat() {
  let intact = 0, breached = 0;
  for (const [dx, dy] of [[0,-1],[0,1],[-1,0],[1,0]]) {
    const k = edgeKey(S.basePos.x, S.basePos.y, S.basePos.x + dx, S.basePos.y + dy);
    if (S.goldWalls[k]) intact++;
    else if (S.brokenEdges.has(k)) breached++;
  }
  const xb = Math.min(CONFIG.XBOW_CAP, Math.ceil(S.garrison * CONFIG.GARRISON_XBOW));
  const supp = Math.min(xb, S.player.dragoon + S.player.bomber + Math.floor(S.player.xbow / 2));   // 弩手 2:1 对射压制
  const volley = S.siegeArrowDisabled ? 0 : Math.round((xb - supp) * (S.fort === 'forge' ? .30 : CONFIG.VOLLEY_RATE)
    * (S.upper?.coverVolley ? 1 - CONFIG.AIR_VOLLEY_REDUCTION : 1));
  return { intact, breached, xb, supp, volley };
}
/* 只按驻军规模给路线风险分档，不冒充精确胜率；兵种、训练、箭雨和设施仍由玩家判断。 */
function siegeRiskBand() {
  if (S.garrison <= 90) return '兵力窗口：具备总攻可能，仍需核对箭雨与兵种克制';
  if (S.garrison < 120) return '风险较高：建议先截补给、拆设施或利用侧门';
  return '正面压力极高：优先削弱守军，或改走侧门、地脉、劝降';
}
function baseSightReport() {
  const st = baseWallStat();
  return `驻军 ${S.garrison}（守城弩手 ${st.xb}），金墙 ${st.intact} 面，箭楼${S.siegeArrowDisabled ? '已失效' : '完好'}、军械库${S.arsenalActive ? '完好' : '已毁'}；`
    + `车队已抵达 ${S.supplyArrived || 0} 支、已截 ${S.supplyDenied || 0}/${CONFIG.SURRENDER_SUPPLY_NEED} 支（重载 ${S.supplyHeavyDenied || 0}/1）`
    + `；${supplyStarvationText()}。${siegeRiskBand()}。`
    + `同一面金墙初始耐久 ${wallStrength()}，攻城槌每击减1，炸弹减2（现有 ${siegeRamCount()}/${CONFIG.SIEGE_RAM_MAX} 具、可撞 ${siegeRamDurability()} 次）；永久侧门和地脉突袭可以绕过这一步。`;
}
function baseTipLine() {
  const st = baseWallStat();
  const surrenderLimit = surrenderGarrisonLimit();
  const surrenderState = `劝降：截补给 ${S.supplyDenied || 0}/${CONFIG.SURRENDER_SUPPLY_NEED}`
    + ` · 重载 ${S.supplyHeavyDenied || 0}/1 · 驻军 ${S.garrison}/${surrenderLimit}`
    + ` · ${supplyStarvationText()}`;
  return `🏰 大本营：总攻夺城（驻军 ${S.garrison}，含弩手 ${st.xb}）· 金墙 ${st.intact} 面完好${st.breached ? ` / ${st.breached} 面破口` : ''}`
    + ` · ${siegeRiskBand()}`
    + siegeNotes(false) + (S.upper?.coverVolley ? ' · 空援压制箭雨−20%' : '')
    + ` · 攻城槌可撞 ${siegeRamDurability()} 次（整墙需${wallStrength()}次）`
    + ` · 登城箭雨约 ${st.volley} 人伤亡${S.siegeArrowDisabled ? '（箭楼已失效）' : `（你的远程 ${S.player.dragoon + S.player.bomber}${S.player.xbow ? ` + 弩手${S.player.xbow}（2:1）` : ''} 已压制 ${st.supp} 弩手）`}`
    + ` · 军械库 ${S.arsenalActive ? (S.fort === 'forge' ? '完好（战力+10%）' : '完好') : `已毁（战力−${arsenalLoss()*100}%）`}`
    + ` · 增援车队已截 ${S.supplyDenied || 0} 支、已抵达 ${S.supplyArrived || 0} 支`
    + ` · ${surrenderState}`
    + ` · ${S.siegeSideGate ? '侧门已永久开启：箭雨仍需承受' : '局部攻城需从破口进入'}`
    + ` · 下一枚有效轰炸预计削减驻军 ${Math.min(siegeBombDamage(), Math.max(0, S.garrison - garrisonFloor()))}`;
}

function midCombatantsAt(r) {
  const m = masterRoom(r);
  return S.enemies.filter(e => e.size > 0 && masterRoom(room(e.x, e.y)) === m);
}

function canActivelyEnterMid(r) {
  const p = S.player, dest = masterRoom(r), current = masterRoom(room(p.x, p.y));
  if (dest === current || dest.collapsed || armyTotal() > roomCap(dest)) return false;
  const cands = playerGroup().filter(c => Math.abs(r.x - c.x) + Math.abs(r.y - c.y) === 1);
  if (cands.some(c => edgeOpen(c.x, c.y, r.x, r.y))) return true;
  return Math.abs(r.x - p.x) + Math.abs(r.y - p.y) === 2
    && isCmdr('bai') && S.skills.a >= 3 && S.freeMoves > 0 && S.explored.has(idx(r.x, r.y));
}

function tipLinesMid(cell) {
  const r = room(cell.x, cell.y);
  const supplyGate = supplyGateAt(r.x, r.y);
  const distP = bfsDist(S.player.x, S.player.y);
  const known = distP[idx(r.x, r.y)] <= CONFIG.VISION || S.explored.has(idx(r.x, r.y))
    || r.collapsed;   // 坍塌/焦土地块不盖迷雾（画面直接可见），提示同等可见
  if (!known) {
    if (campInRange(r, CONFIG.CAMP_WATCH)) {
      const sightings = enemiesAt(r.x, r.y).map(e => `营寨报点：#${e.id} ${TYPE_CN[e.type]} ${e.size}人`);
      if (sightings.length) return sightings;
    }
    if (gateAt(r)) return ['<b>撤退密道（公开情报）</b>', S.retreat
      ? '撤退点已经开放；抵达此处可全身而退，靠近三格内会触发撤离警报。'
      : `位置已经标定，第 ${CONFIG.RETREAT_DAY} 天开放；开放后靠近三格内会触发撤离警报。`];
    // 辎道关口是公开的战略情报：只露出可截断的位置，不暴露车队本体与路径其余房间。
    if (supplyGate) return ['<b>辎道关口</b>', `橙色关标指向这里。车队尚未经过；赶到此房可消耗 1 建设点，取消 ${supplyGate.cargo} 人增援并固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材（没有军需、炸弹或攻城槌）。截断重载后，同波仍在途的普通车队停顿一夜，并未被截。`];
    // 雾区房间：仅“远方异彩”例外。它和画面同一距离口径，只说明异常存在，不确认异象身份或结果。
    const d = distP[idx(r.x, r.y)];
    if (r.omen && Number.isFinite(d) && d > CONFIG.VISION && d <= CONFIG.OMEN_RUMOR_RANGE) {
      return ['<b>远方异彩</b>', '紫晶般的光点在远处浮动。前方似有异常，但尚无法辨认；靠近后才能确认它是什么。'];
    }
    // 其余内容不剧透；大本营方位属公开情报除外
    return r.base ? [`<b>房间 (${r.x},${r.y})</b>`, baseTipLine()] : [];
  }
  const lines = [`<b>房间 (${r.x},${r.y})${masterRoom(r).area > 1 ? ` · 大房间⛶${masterRoom(r).area}` : ''}</b>`];
  if (r.base) lines.push(baseTipLine());
  if (supplyGate) lines.push(`🚧 辎道关口：对应地图上带橙旗的“重载车队”。站在这里可用 1 建设点截断 ${supplyGate.cargo} 人增援，并固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材；护卫会转为追兵，但没有军需、炸弹或攻城槌。同波仍在途的普通车队停顿一夜，并未被截。`);
  if (r.shop) lines.push('🏪 商店：木材购物 · 失落币汇兑（4 币 = 12 木）');
  if (r.resource) lines.push('💰 资源房：挖宝不耗行动点，得木材/宝藏');
  if (r.crack) lines.push(r.crackUsed
    ? `◌ ${r.crack} 级裂缝已闭合：不能再次上行，仍可能作为回归落点`
    : `🌀 ${r.crack} 级裂缝（一次性入口）：上行携带 ${(r.crack + 1) * 20}% 兵力（失散喂下层），穿越后闭合`);
  if (r.crack && !r.crackUsed) lines.push('上层招兵和安全港共用失落币；摆渡人遇难时可用 3 币雇接替者，可在商店提前汇兑。');
  if (r.tunnel) lines.push(`🕳️ 暗黑甬道：进入下层（全局限 ${3 - S.tunnelsUsed} 次）`);
  if (r.relay) lines.push('接应营寨 · 第22天可接应一次');
  { if (gateAt(r)) lines.push(S.retreat
    ? '🏳️ 撤退点已开放：在此撤退，全身而退；三格内会触发撤离警报'
    : `🏳️ 撤退密道已标定：第 ${CONFIG.RETREAT_DAY} 天开放；开放后三格内会触发撤离警报`); }
  if (r.xbCamp) lines.push(`🏹 弩手营：每日一次，消耗 1 行动点 + ${CONFIG.XBOW_WOOD} 木，独立征招至多 ${CONFIG.XBOW_RECRUIT} 名弩手；留守营寨后成为哨营，每晚自动射击 2 格内一支敌军`);
  if (r.omen) lines.push('✨ 异象：主动踏入才揭晓——可能是物资、溃兵、军图，也可能是精锐伏兵');
  if (r.camp) lines.push(`⛺ 营寨：普通追兵须先花一天破营；半径 ${CONFIG.CAMP_LURE_R} 格诱饵（斥候、堵截队免疫）`
    + ((r.garrisonXbow || 0) > 0 ? ` · 🏹哨营：留守弩手 ${r.garrisonXbow}/5（射程 2；每晚集中射击 ${r.garrisonXbow}，破营伏击 ${r.garrisonXbow * 2}）` : ''));
  if (isSafeRoom(r)) {
    const f = safeMaintenanceForecast(r);
    lines.push(`🛡️ 整备据点（激活 >${CONFIG.SAFE_LIFE}，失效 ≤${CONFIG.SAFE_BREAK_LIFE}）：当日首次训练/招募 -1 AP；进入即计维护费；追兵只能围在门外`);
    if (f) lines.push(`预报：${f.charged ? '今夜' : '今日启用后'}维护 -${f.maintenance}，生命 ${f.afterLife}${f.keepsShelter ? '，庇护保留' : '，庇护失效'}；明日长驻税 ${f.nextTax} AP`);
  }
  if (r.partition) lines.push(`🌉 隔断廊桥：敌军无法${r.partition === 'h' ? '南北' : '东西'}向穿行`);
  if (r.scorched) lines.push('🔥 焦土：永不重建、不可通行');
  else if (r.collapsed) lines.push(`💥 坍塌：${r.respawn} 天后自行重建`);
  if (r.x === S.player.x && r.y === S.player.y) lines.push('🤴 你的军队在此');
  for (const e of enemiesAt(r.x, r.y)) {
    const power = previewBattle(e.size, e.type, { layer: 'mid', room: masterRoom(r) }).enemyPower;
    lines.push((e.role === 'supply'
      ? e.heavy || e.gate
        ? e.gate
        ? supplyGateOpen(e)
          ? `🚩 重载车队（${TYPE_CN[e.type]}护卫 ×${e.size}）· 运送 ${e.cargo} 人增援：对应橙色辎道关口 (${e.gate.x},${e.gate.y})；可赶往关口断供（固定 +${CONFIG.SUPPLY_GATE_WOOD} 木），也可正面击破缴获（${CONFIG.SUPPLY_WOOD} 木+军需）`
          : `🚩 重载车队（${TYPE_CN[e.type]}护卫 ×${e.size}）· 运送 ${e.cargo} 人增援：已经越过辎道关口，只能迎击缴获或放行`
        : `🚩 重载车队（${TYPE_CN[e.type]}护卫 ×${e.size}）· 运送 ${e.cargo} 人增援：本波路线过短，没有可争夺的辎道关口`
        : `🐂 普通车队（${TYPE_CN[e.type]}护卫 ×${e.size}）· 运送 ${e.cargo} 人增援 → 王城辎重点 (${e.muster.x},${e.muster.y})：没有辎道关口，可迎击缴获或放行`
      : e.royal ? `禁卫·${{ sweeper: '清剿营地', patrol: '巡防辎道', blocker: '封锁出口' }[e.role]} ×${e.size}：击败可缴获攻城槌`
      : e.role === 'scout'
        ? `斥候（${TYPE_CN[e.type]} ×${e.size}）：四步内发现行踪，两步内报点让追兵次日加速。`
        : e.role === 'blocker'
          ? `堵截队（${TYPE_CN[e.type]} ×${e.size}）：根据最近情报抢占路口，空守两夜后换位；可佯动、破墙绕行。`
          : e.role === 'escort'
            ? `⚔️ 失粮护卫（${TYPE_CN[e.type]} ×${e.size}）：车队被封锁后弃车追击`
          : `⚔️ 追兵（${TYPE_CN[e.type]} ×${e.size}）${e.guard ? ' · 守卫' : ''}`)
      + ` · 战力 ${power}${e.role === 'supply' && (e.loading || 0) > 0 ? ` · 边境整备中，还需 ${e.loading} 夜` : ''}${e.role === 'supply' && (e.heavyDelay || 0) > 0 && (distP[idx(e.x, e.y)] <= CONFIG.VISION || r.base || e.guard || S.beaconDays > 0 || (isCmdr('bai') && !e.guard)) ? ' · 同波重载被截，下一次地面行军停顿一夜' : ''}`);
  }
  const activeFoes = midCombatantsAt(r);
  if (activeFoes.length && canActivelyEnterMid(r))
    lines.push(battleForecastHtml(previewBattleSequence(activeFoes, { layer: 'mid', room: masterRoom(r) }), '敌军'));
  // 只有实质内容的房间才弹（设施图标/敌军/玩家/废墟焦土）——空房间不打扰
  return lines.length > 1 ? lines : [];
}

function tipLinesUpper(isl) {
  const U = S.upper;
  const lines = [`<b>浮岛 #${isl.id}</b>`];
  if (isl.type === 'dragoon') lines.push(`🐉 龙骑士岛：3 失落币/人（配额 ${SKY.GOLD_STOCK.dragoon}，剩 ${isl.stock}）`);
  if (isl.type === 'bomber') lines.push(`💣 投弹手岛：3 失落币/人（配额 ${SKY.GOLD_STOCK.bomber}，剩 ${isl.stock}）`);
  if (isl.type === 'watchtower') lines.push(`🜁 巡天台：守卫 ${SKY.WATCHTOWER_GUARD}；建成3座安全港立誓后，可取得大营内应`);
  if (isl.type === 'normal') lines.push(`⚔️ 普通岛：雇佣剑客/盾兵（3 失落币/2人，共剩 ${isl.mercStock}）`);
  if (isl.treasure) lines.push('💰 矿藏岛：免费挖掘，得失落币 + 宝藏');
  if (isl.boon) lines.push(`🎁 天恩·${skyBoon(isl.boon).name}：${skyBoon(isl.boon).desc}（领取一次性生效）`);
  if (isl.crack) lines.push(`🌀 ${isl.crack} 级裂缝：回中层（免费全带）`);
  if (isl.tunnel) lines.push('🕳️ 暗黑甬道：进入下层');
  if (isl.assimilated) lines.push('🕊️ 安全港：与其他安全港免费互航；摆渡人免遭猎杀，敌军抵港滞留一夜');
  if (isl.id === U.watchtowerId && isl.watchDefeated) lines.push('✅ 巡天台已夺取：内应成果已生效');
  lines.push(isl.ferry === 'alive' ? '⛵ 摆渡人健在：可引渡' : '⚓ 摆渡人已死：岛锚定瘫痪');
  const skyFoes = skyEnemiesAt(isl.id);
  for (const e of skyFoes) {
    const power = previewBattle(e.size, e.type, { layer: 'upper', siegeK: skyAlertPower() }).enemyPower;
    const bounty = typeof skyBattleGold === 'function' ? skyBattleGold(e) : 0;
    lines.push(`⚔️ ${e.role === 'patrol' ? '再生巡逻' : '追兵'}（${TYPE_CN[e.type]} ×${e.size}）· 战力 ${power}`
      + (bounty > 0 ? ` · 战胜缴获 ${resBonus(bounty)} 失落币` : ' · 不掉落失落币'));
  }
  if (skyFoes.length && isl.id !== U.playerIsl) {
    const from = skyIsl(U.playerIsl), cost = ferryCost(skyDist(from, isl), from, isl);
    const canReach = from.ferry === 'alive' && (cost !== null || (isCmdr('bai') && S.skills.a >= 3 && S.freeMoves > 0));
    if (canReach) lines.push(battleForecastHtml(previewBattleSequence(skyFoes,
      { layer: 'upper', siegeK: skyAlertPower() }), '追兵'));
  }
  if (isl.id === U.playerIsl && isl.type === 'watchtower' && !isl.watchDefeated
    && U.islands.filter(i => i.assimilated).length >= 3) {
    const guard = [{ size: SKY.WATCHTOWER_GUARD, type: 'shield' }];
    lines.push(battleForecastHtml(previewBattleSequence(guard,
      { layer: 'upper', siegeK: skyAlertPower() }), '巡天台守卫'));
  }
  if (isl.id === U.playerIsl) lines.push('🤴 你的军队在此');
  return lines;
}

function tipLinesLower(p) {
  const L = S.lower;
  const lines = [`<b>平台 #${p.id}</b>`];
  const convergence = typeof rebelIntentSegments === 'function'
    ? rebelIntentSegments(L).filter(seg => seg.to === p.id && seg.count > 1)
      .sort((a, b) => b.size - a.size)[0]
    : null;
  if (convergence)
    lines.push(`⚠️ 明夜会合：${convergence.count} 支叛军将沿同一路段抵达，合计约 ${convergence.size} 魂`);
  if (p.tribe > 0) {
    const tNames = ['獠牙兽人', '蛛群', '石灵'];
    const tHints = ['凶狠：战力 +10%、奖励 +2', '以量取胜：规模 +20%、英魂归还更多', '御：战胜净损 -20%'];
    const preview = previewSoulBattle(p.tribe, !!p.injected, p.tribeKind);
    lines.push(`👹 ${tNames[p.tribeKind]}部落（${p.tribe}人 · 战力${preview.enemyPower}）：征服（2 AP）可得 ${p.reward} 部落兵 · ${tHints[p.tribeKind]}`);
    if (p.id === L.plat || lowerConnected(L.plat, p.id))
      lines.push(soulForecastHtml(preview, tNames[p.tribeKind]));
  }
  if (p.treasure) lines.push('💰 宝藏：免费挖掘');
  if (p.wisp) lines.push(`🔥 游荡魂火 ×${p.wisp}：到达即收编`);
  if (p.echo) {
    const preview = previewSoulBattle(ABYSS.ECHO_SIZE, false);
    lines.push(`🪞 回声试炼台：镜像 ${ABYSS.ECHO_SIZE}魂 · 战力${preview.enemyPower}；胜利后魂上限 +10、怨魂 +5`);
    if (p.id === L.plat || lowerConnected(L.plat, p.id))
      lines.push(soulForecastHtml(preview, '回声镜像'));
  }
  if (L.veinNode === p.id && L.rage >= 70)
    lines.push(`🜁 王城地脉：已接通；突袭王庭需${earthSiegeCost('assault')}部落兵，设施需${earthSiegeCost('arrow')}部落兵；本趟一次`);
  else if (L.royalVein === p.id && L.rage >= 70 && !L.veinLinked)
    lines.push('🜁 王城地脉投影：用高怨气裂渊聚廊直接选它为终点');
  if (typeof isPlatformPolluted === 'function' && isPlatformPolluted(p, L)) {
    const used = p.pollutionTriggeredDay === L.day;
    lines.push(`🩸 污染平台：不可休整；${used ? '今日踏入代价已经触发' : `今日首次踏入怨气 +${ABYSS.POLLUTION_RAGE}`}`
      + `；若无叛军续染，将在第 ${p.pollutedUntil + 1} 天恢复`);
  }
  const rbs = L.rebels.filter(r => r.plat === p.id);
  if (rbs.length) {
    const total = rbs.reduce((s2, r) => s2 + r.size, 0);
    const preview = previewSoulBattle(total, false);
    const stages = [...new Set(rbs.map(r => typeof REBEL_STAGE_NAME !== 'undefined'
      ? REBEL_STAGE_NAME[(typeof normalizeRebel === 'function' ? normalizeRebel(r) : r).stage] : '盘踞'))].join('/');
    const intents = rbs.map(r => typeof rebelIntentText === 'function' ? rebelIntentText(r) : '未知').join('；');
    lines.push(`😈 叛军 ${total}魂 · ${stages} · 战力${preview.enemyPower}：明夜 ${intents}；战胜可招安或镇压`);
    if (p.id === L.plat || lowerConnected(L.plat, p.id)) lines.push(soulForecastHtml(preview, '叛军'));
  }
  if (!p.tribe && !p.treasure && !p.wisp && !p.echo && !rbs.length)
    lines.push(p.rift ? '🟣 怨壤：聚廊升起，可停留、通行并作为下一次聚廊起点；不可休整'
      : (typeof isPlatformPolluted === 'function' && isPlatformPolluted(p, L)) ? '🩸 空台已污染：可通行或用于空间构筑，不可休整'
      : (p.rested ? '⬜ 空台（已休整过）' : '⬜ 空台：可休整（1 AP，怨气 -6）· 空间构筑材料'));
  if (p.id === L.plat) lines.push('🤴 怨魂军团在此');
  return lines;
}

function onCellClick(x, y) {
  if (S.over) return;
  if (S.pendingCell === 'relay') { S.midKeyTarget = null; useRelay(room(x, y)); render(); return; }
  if (typeof scenGateCell === 'function' && !scenGateCell(x, y)) return;   // 教学引导：只放行目标格
  // 鼠标/触屏接管输入时，不保留键盘预选；本次点击仍按既有规则直接行动。
  S.midKeyTarget = null;
  const p = S.player;
  if (partitionBuildMode(S.pendingCell)) {
    const target = room(x, y);
    const m = masterRoom(room(p.x, p.y));
    if (target.collapsed || target.base || masterRoom(target) !== m) {
      log('请选择当前大房间中的一个小房间建造隔断。', 'bad'); render(); return;
    }
    if (target.partition) {
      log('这个小房间已有隔断，请选择蓝色标记的位置。', 'bad'); render(); return;
    }
    if (S.wood < buildCost()) { log('木材不足。', 'bad'); render(); return; }
    if (!spendBuild(1)) { render(); return; }
    target.partition = S.pendingCell === 'partition-h' ? 'h' : 'v';
    S.wood -= buildCost();
    if (typeof sfx === 'function') sfx('build');
    S.pendingCell = null;
    log(`建造·隔断：在 (${target.x},${target.y}) 架起${target.partition === 'h' ? '横向' : '纵向'}廊桥，`
      + `敌军无法${target.partition === 'h' ? '南北' : '东西'}向穿行（我方不受影响）。`);
    render();
    return;
  }
  if (S.pendingCell === 'strike') {
    S.pendingCell = null;
    const dist = Math.abs(x - p.x) + Math.abs(y - p.y);
    if (dist > 2) { log('超出远程打击范围（2 格）。', 'bad'); render(); return; }
    if (!enemiesAt(x, y).length) { log('那里没有敌军。', 'bad'); render(); return; }
    if (S.freeStrike > 0) { S.freeStrike--; log('【疾风】免费远程打击。', 'good'); }
    else if (!spend(1)) { render(); return; }
    rangedStrike(x, y);
    render();
    return;
  }
  if (S.pendingCell === 'bomb') {
    S.pendingCell = null;
    const dist = Math.abs(x - p.x) + Math.abs(y - p.y);
    const t = room(x, y);
    if (dist > 2) { log('炸弹够不到那里（仅限 2 格以内）。', 'bad'); render(); return; }
    if (t.base) {
      // 围城流：炸弹可炸开实际命中的一面金墙；驻军逐次适应，杀伤递减。
      const floor = garrisonFloor();
      const wall = siegeBombWallFrom(p.x, p.y, x, y);
      const canBreach = !!(wall && S.goldWalls[wall.key]);
      const canHurt = S.garrison > floor;
      if (!canBreach && !canHurt) {
        log(`朝向你的金墙已有破口，守军也已到强弩之末（${floor}）——这枚炸弹没有可取得的战果。`, 'bad');
        render(); return;
      }
      if (!spend(1)) { render(); return; }
      S.bombs--;
      recordRunStat('actions', 'bomb-detonated');
      const detBase = () => {
        if (typeof sfx === 'function') sfx('bomb');
        const planned = siegeBombDamage();
        const before = S.garrison;
        if (canHurt) {
          S.garrison = Math.max(floor, S.garrison - planned);
          if (S.garrison < before) S.siegeBombHits = (S.siegeBombHits || 0) + 1;
        }
        const dealt = before - S.garrison;
        pushFx(x + 0.5, y + 0.5, 'boom', '', 750);
        if (canBreach && S.goldWalls[wall.key] > 2) {
          S.goldWalls[wall.key] -= 2;
          pushWallAnim(x, y, wall.x, wall.y, 'wall-gold-crack');
          log(`铁壁金墙还需一锤，驻军 −${dealt}。`, 'good');
        } else if (canBreach) {
          delete S.goldWalls[wall.key];
          setEdge(x, y, wall.x, wall.y, true);
          S.brokenEdges.add(wall.key);
          pushWallAnim(x, y, wall.x, wall.y, 'wall-gold-breach');
          log(`炸弹命中朝向你的金墙：城墙被炸塌出缺口，驻军 -${dealt}（现 ${S.garrison}）——可以直接杀进去了！`, 'good');
        } else {
          log(`炸弹从已有破口落入城中：驻军 -${dealt}（现 ${S.garrison}）。守军逐次分散隐蔽，后续轰炸杀伤将继续递减。`, 'good');
        }
        render();
      };
      if (typeof requestAnimationFrame === 'function') {
        if (typeof sfx === 'function') sfx('bomb-fuse', 0, 0.34);
        pushAnim({ kind: 'bomb', big: true, fx: p.x + 0.5, fy: p.y + 0.5, tx: x + 0.5, ty: y + 0.5,
                   dur: 850, at: 0.82, onAt: detBase });
        startAnims();
      } else detBase();
      render();
      return;
    }
    if (t.scorched) { log('那里已是焦土，寸草不生。', 'bad'); render(); return; }
    if (t.collapsed) { log('那里已是坍塌空地（不日将自行重建），不必浪费炸药。', 'bad'); render(); return; }
    if (!spend(1)) { render(); return; }
    S.bombs--;
    recordRunStat('actions', 'bomb-detonated');
    const detonate = () => {
      if (typeof sfx === 'function') sfx('bomb');
      pushFx(x + 0.5, y + 0.5, 'boom', '', 750);
      if (x === p.x && y === p.y) log('你在自己脚下引爆炸弹——这是焦土之策！', 'bad');
      scorchRoom(t, '（炸弹）');
      render();
    };
    if (typeof requestAnimationFrame === 'function') {
      // 丢炸弹：从我军阵地抛物线掷向目标房间，落地瞬间引爆
      if (typeof sfx === 'function') sfx('bomb-fuse', 0, 0.34);
      pushAnim({ kind: 'bomb', big: true, fx: p.x + 0.5, fy: p.y + 0.5, tx: x + 0.5, ty: y + 0.5,
                 dur: 850, at: 0.82, onAt: detonate });
      startAnims();
    } else detonate();   // 无动画环境（测试桩）直接结算
    render();            // 先刷新行动点/库存等 UI，房间在落地瞬间坍塌
    return;
  }
  const grp = playerGroup();
  const inGrp = grp.some(c => c.x === x && c.y === y);
  const adjacent = !inGrp && grp.some(c => Math.abs(x - c.x) + Math.abs(y - c.y) === 1);
  // 疾风 Lv3：免费移动可跨 2 格（缩地瞬移到已探索房间）
  const distC = Math.abs(x - p.x) + Math.abs(y - p.y);
  if (!inGrp && distC === 2 && isCmdr('bai') && S.skills.a >= 3 && S.freeMoves > 0
    && !room(x, y).collapsed && S.explored.has(idx(x, y))) {
    S.freeMoves--;
    const sp0 = groupStandPoint(masterRoom(room(p.x, p.y)));
    const sp1 = groupStandPoint(masterRoom(room(x, y)));
    pushAnim({ kind: 'walk-player', fx: sp0.x, fy: sp0.y, x: sp1.x, y: sp1.y, dur: 450 });
    startAnims();
    p.x = x; p.y = y; S.selected = room(x, y);
    log(`【疾风·缩地】缩地成寸，瞬移至 (${x},${y})。`, 'good');
    resolveRoomBattles();
    render();
    return;
  }
  if (S.pendingEdge && adjacent) { applyEdgeAction(x, y); return; }
  if (adjacent) { moveTo(x, y); return; }
  if (inGrp) {
    moveTo(x, y);
    return;
  }
  S.selected = room(x, y);
  render();
}

/* ---------------- 层 UI 注册表 ---------------- */
const UI = {};
UI.mid = {
  name: '中层 · 大地之殇',
  buttons: [
    ['train-atk', '训练·攻击 (1)'], ['train-def', '训练·防御 (1)'],
    ['rest', '休息 (1)'],
    ['recruit-sword', '招募剑客 (2)'], ['recruit-shield', '招募盾兵 (2)'],
    ['dig', '挖宝 (0)'],
    ['shop-open', '光顾商店 (0)'],
    ['build-wall', '封门 / 分房 (1)'],
    ['build-part-h', '横隔断'], ['build-part-v', '纵隔断'],
    ['break-wall', '破坏墙壁 (1)'], ['use-bomb', '使用炸弹 (1)'], ['supply-blockade', `截断辎道 (建1·+${CONFIG.SUPPLY_GATE_WOOD}木)`],
    ['strike', '远程打击 (1)'],
    ['air-support', '空中支援 (0)'],
    ['siege-arrow', '攻城·夺箭楼 (1)'], ['siege-arsenal', '攻城·焚军械库 (1)'], ['siege-surrender', '围城·劝降 (1)'],
    ['camp', '结营扎寨'], ['garrison-xbow', '留守弩手 (0)'], ['withdraw-xbow', '撤回留守弩手 (0)'],
    ['relay-build', '升级接应营寨 (建1+8木)'], ['relay', '营寨接应 (1)'],
    ['recruit-xbow', `征招弩手 (1+${CONFIG.XBOW_WOOD}木)`],
    ['disband', '遣散换点 (0)'],
    ['use-crack', '进入裂缝 (1)'],
    ['use-tunnel', '暗黑甬道 (1)'],
    ['retreat', '全身而退'],
  ],
  can(act) {
    const p = S.player, r = room(p.x, p.y), grp = playerGroup();
    switch (act) {
      case 'dig': return grp.some(c => c.resource);
      case 'shop-open': return grp.some(c => c.shop);
      case 'shop-bomb': return r.shop && r.shopStock.bomb > 0 && S.wood >= 12;
      case 'shop-treasure': return r.shop && r.shopStock.treasure > 0 && S.wood >= 15;
      case 'shop-skill': return !!(r.shop && (shopOffers(r), r.shopSpecial === 'skill') && r.shopStock.skill > 0 && skillPointRoom() > 0 && S.wood >= SHOP_SPECIALS.skill.price);
      case 'retreat': return !!terminalPositionPath('retreat');
      case 'use-crack': return DEBUG_LAYERS || grp.some(c => c.crack > 0 && !c.crackUsed);
      case 'use-tunnel': return (DEBUG_LAYERS || grp.some(c => c.tunnel)) && S.tunnelsUsed < 3;
      case 'build-part-h': case 'build-part-v': {
        // 大房间内由玩家选择具体小格施工；脚下已有隔断不应封死其他空格。
        const master = masterRoom(r);
        return groupCells(master).some(c => !c.partition && !c.collapsed && !c.base);
      }
      case 'use-bomb': return S.bombs > 0;
      case 'air-support': return !!S.upper?.airSupport;
      case 'supply-blockade': return !!supplyGateHere();
      case 'recruit-sword': case 'recruit-shield': return armyTotal() < roomCap(masterRoom(r));
      case 'camp': return !r.camp && S.wood >= buildCost(CONFIG.CAMP_WOOD);
      case 'relay-build': return !S.relayUsed && !relayCamp() && grp.some(c => c.camp) && S.wood >= CONFIG.RELAY_WOOD && S.buildPts >= 1;
      case 'relay': return !S.relayUsed && grp.includes(relayCamp()) && !!S.retreat && S.day >= CONFIG.RETREAT_DAY && S.ap >= 1;
      case 'garrison-xbow': {
        const cr = grp.find(c => c.camp);
        const sentries = S.rooms.filter(c => c.camp && (c.garrisonXbow || 0) > 0).length;
        return !!cr && p.xbow > 0 && (cr.garrisonXbow || 0) < 5
          && ((cr.garrisonXbow || 0) > 0 || sentries < CONFIG.SENTRY_CAMPS_MAX);
      }
      case 'withdraw-xbow': return grp.some(c => c.camp && (c.garrisonXbow || 0) > 0);
      // 遣散换点 = 超编急救阀：仅超编时可用（10 兵换 1 AP 账面必亏，不该当常规选项）
      case 'disband': return armyTotal() > roomCap(masterRoom(r));
      case 'recruit-xbow': return grp.some(c => c.xbCamp) && S.xbowRecruitDay !== S.day
        && armyTotal() < roomCap(masterRoom(r)) && S.wood >= CONFIG.XBOW_WOOD;
      case 'strike': return (p.dragoon > 0 || p.bomber > 0)
        && S.enemies.some(e => Math.abs(e.x - p.x) + Math.abs(e.y - p.y) <= 2);
      case 'siege-arrow': return baseSiegeAccess() && S.garrison > 0
        && !(S.siegeFacilityUsed && S.siegeFacilityUsed.arrow) && !S.siegeArrowDisabled;
      case 'siege-arsenal': return baseSiegeAccess() && S.garrison > 0 && S.arsenalActive
        && !(S.siegeFacilityUsed && S.siegeFacilityUsed.arsenal);
      case 'siege-surrender': return baseDiplomacyAccess() && surrenderReady() && S.ap >= 1;
      default: return true;
    }
  },
  objective() {
    const cracksLeft = S.rooms.filter(r => r.crack > 0 && !r.crackUsed).length;
    if (S.day < CONFIG.RETREAT_DAY) {
      const plan = S.retreatPlan
        ? `撤退密道已标定在 (${S.retreatPlan.x},${S.retreatPlan.y})，第 ${CONFIG.RETREAT_DAY} 天开放`
        : `第 ${CONFIG.RETREAT_WARN} 天标定撤退密道，第 ${CONFIG.RETREAT_DAY} 天开放`;
      return `目标：躲避追兵、壮大军力。${plan}，或攻打大本营 (${S.basePos.x},${S.basePos.y})（王国之子，驻军 ${S.garrison}）。补给车队已截 ${S.supplyDenied || 0} 支。🌀裂缝剩 ${cracksLeft} 处，🕳️甬道剩 ${3 - S.tunnelsUsed} 次。`;
    }
    return `目标：前往撤退点 (${S.retreat ? S.retreat.x + ',' + S.retreat.y : '?'}) 全身而退，或攻打大本营 (${S.basePos.x},${S.basePos.y})（驻军 ${S.garrison}）。补给车队已截 ${S.supplyDenied || 0} 支。`;
  },
  info() {
    const sel = S.selected || room(S.player.x, S.player.y);
    const m = masterRoom(sel);   // 合并组信息按主房展示
    const tags = [];
    if (sel.base) tags.push('大本营');
    if (sel.shop) {
      const sp = SHOP_SPECIALS[sel.shopSpecial];
      tags.push(`🏪商店（固定：攻城槌/炸弹/行军令/汇兑${sp ? `；特色：${sp.name}` : ''}）`);
    }
    if (sel.resource) tags.push('💰资源房');
    if (sel.shortcut) tags.push('破墙可开捷径');
    if (sel.camp) tags.push('营寨');
    if (sel.partition) tags.push(sel.partition === 'h' ? '隔断·横（挡敌军南北穿行）' : '隔断·纵（挡敌军东西穿行）');
    if (isSafeRoom(m)) tags.push(`整备据点${S.safePrepUsedDay === S.day ? '（今日已整备）' : '（整备减免可用）'}`);
    if (m.area > 1) tags.push(`⛶ 大房间（${m.area} 格，容量加成，适合会战）`);
    if (sel.collapsed && sel.scorched) tags.push('🔥焦土（永不重建，永不可通行）');
    else if (sel.collapsed) tags.push(`空地（${sel.respawn} 天后重建）`);
    if (!sel.collapsed && !sel.base && roomTier(m.life) === 3)
      tags.push('⚠️危房（低生命，可诱发坍塌/即将合并）');
    if (sel.crack) tags.push(`${sel.crack} 级裂缝${sel.crackUsed ? '（已闭合）' : '（一次性）'}`);
    if (sel.tunnel) tags.push('暗黑甬道');
    if (sel.relay) tags.push('接应营寨');
    { if (gateAt(sel))
      tags.push(S.retreat ? '撤退点（已开放）' : `撤退密道（第 ${CONFIG.RETREAT_DAY} 天开放）`); }
    // 门数：合并组统计全组外轮廓上的开口
    const doorCells = m.area > 1 ? groupCells(m) : [sel];
    const doorDirs = [];
    for (const c of doorCells)
      for (const [k, v] of Object.entries(c.edges))
        if (v) doorDirs.push({ n: '北', e: '东', s: '南', w: '西' }[k]);
    const doors = doorDirs.join('、') || '无';
    const doorCount = doorDirs.length;
    const areaTxt = sel.collapsed ? '—' : TIER_NAME[roomTier(m.life)];
    const safeForecast = isSafeRoom(m) ? safeMaintenanceForecast(m) : null;
    const safeLine = safeForecast
      ? `<br><span style="color:#3d7684">${safeForecast.charged ? '今夜维护' : '今日若启用则维护'} -${safeForecast.maintenance} → 生命 ${safeForecast.afterLife}`
        + `${safeForecast.keepsShelter ? '（庇护保留）' : '（将失去庇护）'} · 明日长驻税 ${safeForecast.nextTax} AP</span>`
      : '';
    return `坐标 (${sel.x},${sel.y})　${tags.length ? tags.join(' · ') : '<span class="dim">普通房间</span>'}<br>` +
      `生命 <b>${sel.collapsed ? 0 : m.life}</b> / ${CONFIG.LIFE_MAX}（${areaTxt}）　容量 <b>${roomCap(sel)}</b><br>` +
      `${doorCount ? `${doorCount} 道门 · ${doors}` : '无门'}${safeLine}${midConstructionForecastHtml()}`;
  },
};

/* ---------------- 中层商店弹窗（元气骑士风） ---------------- */
const SHOP_RAM_GOLD_PRICE = 3;
const SHOP_FIXED = [
  { key: 'ram', name: '攻城槌', price: 8, desc: '可撞击两次；普通金墙两锤，铁壁金墙三锤' },
  { key: 'bomb', name: '炸弹', price: 12, desc: '掷向 2 格内任意房间：整房化为焦土（永不重建、不可通行），房内敌军活埋' },
  { key: 'march', name: '急行军令', price: 8, desc: '今日余下 2 次移动不耗行动点——被追兵咬住时的救命索' },
  { key: 'exchange', name: '资源汇兑', desc: '失落币与木材双向兑换；商人收取差价' },
];
const SHOP_SPECIALS = {
  treasure: { key: 'treasure', name: '神秘宝藏', price: 15, desc: '商人也不知底细的货色——随机获得一件宝藏' },
  skill: { key: 'skill', name: '兵法心得', price: 20, desc: '一卷行军纪要：统帅技能点 +1' },
  promote: { key: 'promote', name: '点将令', price: 15, desc: '点拔 10 名同兵种（取人数最多者）为精锐：战力 ×1.4，不占容量' },
};
function shopOffers(r) {
  if (!r.shopSpecial || !SHOP_SPECIALS[r.shopSpecial])
    r.shopSpecial = ['treasure', 'skill', 'promote'][Math.floor(gameRandom() * 3)];
  if (!r.shopStock) r.shopStock = {};
  if (r.shopStock.ram === undefined) r.shopStock.ram = 1;
  if (r.shopStock.bomb === undefined) r.shopStock.bomb = 2;
  if (r.shopStock.march === undefined) r.shopStock.march = 1;
  if (r.shopStock[r.shopSpecial] === undefined) r.shopStock[r.shopSpecial] = 1;
  return [...SHOP_FIXED, SHOP_SPECIALS[r.shopSpecial]];
}
function drawShopItemIcon(cvEl, key) {
  const c = cvEl.getContext('2d');
  c.clearRect(0, 0, cvEl.width, cvEl.height);
  const px = cvEl.width / 2, py = cvEl.height / 2 + 6;
  // 木台座
  c.fillStyle = '#b08a58'; c.fillRect(px - 22, py + 8, 44, 6);
  c.fillStyle = '#8a6a42'; c.fillRect(px - 18, py + 14, 36, 4);
  c.fillStyle = 'rgba(60,40,15,.2)';
  c.beginPath(); c.ellipse(px, py + 8, 16, 3, 0, 0, Math.PI * 2); c.fill();
  if (key === 'ram') {
    // 攻城槌：粗木梁 + 铁撞头，和稀有宝藏保持视觉区分
    c.save(); c.translate(px, py - 2); c.rotate(-0.18);
    c.fillStyle = '#9a6537'; c.fillRect(-19, -5, 31, 10);
    c.fillStyle = '#d5aa68'; c.fillRect(-16, -3, 24, 3);
    c.fillStyle = '#52535b';
    c.beginPath(); c.moveTo(10, -9); c.lineTo(21, -5); c.lineTo(21, 5); c.lineTo(10, 9); c.closePath(); c.fill();
    c.strokeStyle = '#2f3038'; c.lineWidth = 1.5; c.stroke();
    c.strokeStyle = '#6f492b'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(-11, 5); c.lineTo(-15, 14); c.moveTo(4, 5); c.lineTo(8, 14); c.stroke();
    c.restore();
  } else if (key === 'bomb') {
    c.fillStyle = '#3a3a44';
    c.beginPath(); c.arc(px, py - 2, 11, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,.3)';
    c.beginPath(); c.arc(px - 3.5, py - 5.5, 3.4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#c9a227'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(px + 6, py - 10); c.quadraticCurveTo(px + 12, py - 16, px + 9, py - 20); c.stroke();
    c.fillStyle = '#ffbe50';
    c.beginPath(); c.arc(px + 9, py - 20, 3, 0, Math.PI * 2); c.fill();
  } else if (key === 'treasure') {
    c.fillStyle = '#6e3f1c'; c.fillRect(px - 13, py - 6, 26, 12);
    c.fillStyle = '#a8743a'; c.fillRect(px - 13, py - 13, 26, 8);
    c.fillStyle = '#c8924e'; c.fillRect(px - 13, py - 13, 26, 3);
    c.fillStyle = '#d9a441'; c.fillRect(px - 2.4, py - 13, 4.8, 19);
    c.fillStyle = '#8a6a20'; c.fillRect(px - 3.6, py - 5, 7.2, 5.4);
  } else if (key === 'promote') {
    // 点将令：鎏金虎符
    c.save(); c.translate(px, py - 4);
    c.fillStyle = '#c9a227';
    c.beginPath(); c.moveTo(0, -14); c.lineTo(11, 0); c.lineTo(0, 14); c.lineTo(-11, 0); c.closePath(); c.fill();
    c.strokeStyle = '#8a6a20'; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = '#8a6a20';
    c.beginPath(); c.arc(0, 0, 4, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#c9a227';
    c.beginPath(); c.arc(0, 0, 2, 0, Math.PI * 2); c.fill();
    c.restore();
  } else if (key === 'march') {
    // 急行军令：令旗
    c.save(); c.translate(px, py - 4);
    c.strokeStyle = '#5a4a30'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-8, 14); c.lineTo(-8, -14); c.stroke();
    c.fillStyle = '#b03a2e';
    c.beginPath(); c.moveTo(-8, -14); c.lineTo(10, -9); c.lineTo(-8, -4); c.closePath(); c.fill();
    c.fillStyle = '#ffd25e'; c.beginPath(); c.arc(-8, -14, 2.4, 0, Math.PI * 2); c.fill();
    c.restore();
  } else if (key === 'exchange' || key === 'woodpack') {
    // 资源汇兑：原木 + 失落币 + 双向箭头
    c.save(); c.translate(px, py);
    c.fillStyle = '#a8763a';
    c.fillRect(-15, 2, 15, 5); c.fillRect(-14, -4, 14, 5);
    c.fillStyle = '#d9b078';
    c.beginPath(); c.arc(-15, 4.5, 2.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#c9a227'; c.strokeStyle = '#8a6a20';
    c.beginPath(); c.ellipse(10, 2, 8, 4, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.strokeStyle = '#6e5a38'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-2, -7); c.lineTo(8, -7); c.lineTo(5, -10); c.moveTo(8, 8); c.lineTo(-2, 8); c.lineTo(1, 11); c.stroke();
    c.restore();
  } else if (key === 'sellwood') {
    // 木料收购：一摞失落币
    c.save(); c.translate(px, py);
    c.fillStyle = '#c9a227'; c.strokeStyle = '#8a6a20'; c.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      c.beginPath(); c.ellipse(0, 4 - i * 4.5, 10, 4.5, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    c.fillStyle = '#f2d98f';
    c.beginPath(); c.ellipse(0, 4 - 9, 7, 3, 0, 0, Math.PI * 2); c.fill();
    c.restore();
  } else {
    // 兵法心得：展开的竹简
    c.save(); c.translate(px, py - 4); c.rotate(-0.12);
    c.fillStyle = '#e8d8a8'; c.fillRect(-14, -8, 28, 18);
    c.strokeStyle = '#b08d5a'; c.lineWidth = 1;
    for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(i * 8, -8); c.lineTo(i * 8, 10); c.stroke(); }
    c.strokeStyle = '#7a5a30';
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-11, -3 + i * 5); c.lineTo(4, -3 + i * 5); c.stroke(); }
    c.fillStyle = '#a03024'; c.beginPath(); c.arc(8, 5, 3, 0, Math.PI * 2); c.fill();
    c.restore();
  }
}
function openShop(r) {
  const m = $('#shop-modal');
  if (!m || !m.classList) return;
  // 柜台：雨棚货摊 + 商人（摆渡人模型客串）
  const kcv = $('#shop-keeper-cv');
  if (kcv && kcv.getContext) {
    const c = kcv.getContext('2d');
    c.clearRect(0, 0, kcv.width, kcv.height);
    const g = c.createLinearGradient(0, 0, 0, kcv.height);
    g.addColorStop(0, '#eedcb2'); g.addColorStop(1, '#dfc896');
    c.fillStyle = g; c.fillRect(0, 0, kcv.width, kcv.height);
    const saveCtx = ctx;   // drawIcon/drawFerryman 画到全局 ctx，临时换目标
    try {
      ctx = c;
      drawIcon(85, 90, 4.2, 'shop');                       // 柜台货摊（新图标更高，收一点防裁切）
      if (typeof drawFerryman === 'function') drawFerryman(152, 86, 2.6);  // 商人
      else drawSoldier(152, 86, 2.6, 'sword');
    } finally { ctx = saveCtx; }
  }
  const wrap = $('#shop-items');
  wrap.innerHTML = '';
  for (const it of shopOffers(r)) {
    if (it.key === 'ram') {
      const stock = r.shopStock.ram;
      const atCap = siegeRamCount() >= CONFIG.SIEGE_RAM_MAX;
      const card = document.createElement('div');
      card.className = 'shop-card shop-ram' + (stock <= 0 ? ' soldout' : '');
      card.innerHTML = `<span class="si-stock">库存 ${stock}</span><canvas width="64" height="52"></canvas>` +
        `<div class="si-name">${it.name}</div><div class="si-desc">${it.desc}</div>` +
        `<div class="shop-dual-actions"><button data-cur="wood" ${stock <= 0 || atCap ? 'disabled' : ''}>🪵 ${it.price}</button>` +
        `<button data-cur="gold" ${stock <= 0 || atCap ? 'disabled' : ''}>🪙 ${SHOP_RAM_GOLD_PRICE}</button></div>`;
      drawShopItemIcon(card.querySelector('canvas'), 'ram');
      card.querySelector('[data-cur="wood"]').onclick = () => buyShopItem(r,
        { key: 'ram', name: '攻城槌', price: it.price, cur: 'wood' }, card);
      card.querySelector('[data-cur="gold"]').onclick = () => buyShopItem(r,
        { key: 'ram', name: '攻城槌', price: SHOP_RAM_GOLD_PRICE, cur: 'gold' }, card);
      wrap.appendChild(card);
      continue;
    }
    if (it.key === 'exchange') {
      const card = document.createElement('div');
      card.className = 'shop-card shop-exchange';
      card.innerHTML = `<span class="si-stock">不限量</span><canvas width="64" height="52"></canvas>` +
        `<div class="si-name">${it.name}</div><div class="si-desc">${it.desc}</div>` +
        `<div class="si-price">🪙4 → 🪵12　/　🪵12 → 🪙3</div><br>` +
        `<div class="shop-exchange-actions"><button data-way="wood">换木材</button><button data-way="gold">换失落币</button></div>`;
      drawShopItemIcon(card.querySelector('canvas'), 'exchange');
      card.querySelector('[data-way="wood"]').onclick = () => buyShopItem(r,
        { key: 'woodpack', name: '木料包', price: 4, cur: 'gold', unlim: true }, card);
      card.querySelector('[data-way="gold"]').onclick = () => buyShopItem(r,
        { key: 'sellwood', name: '木料收购', price: 12, gain: 'gold', unlim: true }, card);
      wrap.appendChild(card);
      continue;
    }
    const stock = it.unlim ? Infinity : r.shopStock[it.key];
    const price = it.price;
    const skillMaxed = it.key === 'skill' && skillPointRoom() <= 0;
    const card = document.createElement('div');
    card.className = 'shop-card' + (stock <= 0 || skillMaxed ? ' soldout' : '');
    card.innerHTML =
      `<span class="si-stock">${it.unlim ? '不限量' : `库存 ${stock}`}</span>` +
      `<canvas width="64" height="52"></canvas>` +
      `<div class="si-name">${it.name}</div>` +
      `<div class="si-desc">${skillMaxed ? '本局技能点已足' : it.desc}</div>` +
      `<div class="si-price">${it.cur === 'gold' ? '🪙' : '🪵'} ${price}${it.gain === 'gold' ? ' → 🪙 3' : ''}</div><br>` +
      `<button ${stock <= 0 || skillMaxed ? 'disabled' : ''}>${skillMaxed ? '已满' : '购 买'}</button>`;
    drawShopItemIcon(card.querySelector('canvas'), it.key);
    card.querySelector('button').addEventListener('click', () => buyShopItem(r, it, card));
    wrap.appendChild(card);
  }
  $('#shop-wood').textContent = `持有：🪵 ${S.wood}　🪙 ${S.gold}　🪓 攻城槌 ${siegeRamCount()}/${CONFIG.SIEGE_RAM_MAX}（耐久 ${siegeRamDurability()}）`;
  $('#btn-shop-close').onclick = () => { m.classList.add('hidden'); render(); };
  m.classList.remove('hidden');
}
function buyShopItem(r, it, card) {
  const price = it.price;
  if (!it.unlim && r.shopStock[it.key] <= 0) return;
  if (it.key === 'ram' && siegeRamCount() >= CONFIG.SIEGE_RAM_MAX) {
    log(`攻城槌最多携带 ${CONFIG.SIEGE_RAM_MAX} 具。`, 'bad');
    card.classList.remove('denied'); void card.offsetWidth;
    card.classList.add('denied');
    return;
  }
  if (it.key === 'skill' && skillPointRoom() <= 0) {
    log('本局技能点已足，兵法心得不会再出售。', 'bad');
    card.classList.remove('denied'); void card.offsetWidth;
    card.classList.add('denied');
    return;
  }
  if (it.cur === 'gold' ? S.gold < price : S.wood < price) {
    log(it.cur === 'gold' ? `失落币不足（${it.name} 需 ${price}）。` : `木材不足（${it.name} 需 ${price} 木）。`, 'bad');
    card.classList.remove('denied'); void card.offsetWidth;   // 重触抖动
    card.classList.add('denied');
    return;
  }
  if (it.key === 'promote') {   // 点将令：需至少 10 名可晋升的同兵种士兵
    const t = UNIT_TYPES.reduce((a, b) =>
      (S.player[a] - (S.player.elite[a] || 0)) >= (S.player[b] - (S.player.elite[b] || 0)) ? a : b);
    if (S.player[t] - (S.player.elite[t] || 0) < 10) {
      log('点将令需要至少 10 名可晋升的同兵种士兵。', 'bad');
      card.classList.remove('denied'); void card.offsetWidth;
      card.classList.add('denied');
      return;
    }
  }
  if (it.cur === 'gold') S.gold -= price; else S.wood -= price;
  if (!it.unlim) r.shopStock[it.key]--;
  // 发货
  if (it.key === 'woodpack') { S.wood += 12; log('汇兑木料包：木材 +12。', 'good'); }
  else if (it.key === 'sellwood') { S.gold += 3; log(`木料收购：失落币 +3（现 ${S.gold}）。`, 'good'); }
  else if (it.key === 'bomb') S.bombs++;
  else if (it.key === 'ram') addSiegeRam();
  else if (it.key === 'treasure') gainTreasure(TREASURE_POOL);
  else if (it.key === 'promote') {
    const t = UNIT_TYPES.reduce((a, b) =>
      (S.player[a] - (S.player.elite[a] || 0)) >= (S.player[b] - (S.player.elite[b] || 0)) ? a : b);
    S.player.elite[t] = (S.player.elite[t] || 0) + 10;
    log(`点将令：10 名${UNIT_NAME[t]}晋升为精锐老兵（战力 ×1.4，伤亡按比例折损）。`, 'good');
  } else if (it.key === 'march') {
    S.freeMoves += 2;
    log('急行军令：今日余下 2 次移动不耗行动点。', 'good');
  }
  else { S.skillPts++; log('兵法心得入手：统帅技能点 +1（可在军队面板分配）。', 'good'); }
  const paid = it.cur === 'gold' ? `${price} 失落币` : `${price} 木`;
  log(`商店交易：${it.name}${it.gain === 'gold' ? '（获得 3 失落币）' : ''}（-${paid}）。`, 'good');
  // 购买动画：卡片弹跳+金光、价签飘字、地图汇兑特效
  card.classList.remove('bought'); void card.offsetWidth;
  card.classList.add('bought');
  const fly = document.createElement('span');
  fly.className = 'shop-fly';
  fly.textContent = `-${it.cur === 'gold' ? '🪙' : '🪵'}${price}`;
  card.appendChild(fly);
  setTimeout(() => fly.remove(), 950);
  const woodEl = $('#shop-wood');
  woodEl.textContent = `持有：🪵 ${S.wood}　🪙 ${S.gold}　🪓 攻城槌 ${siegeRamCount()}/${CONFIG.SIEGE_RAM_MAX}（耐久 ${siegeRamDurability()}）`;
  woodEl.classList.remove('pulse'); void woodEl.offsetWidth; woodEl.classList.add('pulse');
  const p = S.player;
  pushFx(p.x + 0.5, p.y + 0.5, 'coin', `-${it.price}${it.cur === 'gold' ? '币' : '木'}`);
  // 库存刷新（不限量商品保持可购）
  if (it.unlim) {
    card.querySelector('.si-stock').textContent = '不限量';
  } else {
    card.querySelector('.si-stock').textContent = `库存 ${r.shopStock[it.key]}`;
    if (r.shopStock[it.key] <= 0) {
      card.classList.add('soldout');
      card.querySelectorAll('button').forEach(btn => { btn.disabled = true; });
    } else if (it.key === 'ram' && siegeRamCount() >= CONFIG.SIEGE_RAM_MAX) {
      card.querySelectorAll('button').forEach(btn => { btn.disabled = true; });
    }
  }
  render();
}

// 代价颜色表达资源类型，而不是动作类别：蓝色 = 行动点，赭金 = 建设点。
const BUILD_POINT_ACTIONS = new Set(['build-part-h', 'build-part-v', 'camp', 'relay-build', 'isle-push', 'supply-blockade']);
// 不消耗行动点的资源代价维持中性，避免把“3币”误读为“3 AP”。
const RESOURCE_ONLY_ACTIONS = new Set(['expand', 'hire-sword', 'hire-shield', 'hire', 'claim-boon', 'tribute', 'space', 'earth-siege']);

// 三层行动共用 14px 单色线稿；新增行动时在此补齐图标，名称和代价不靠图标替代。
const RECRUIT_ACTION_ICON = '<circle cx="8" cy="7" r="3"/><path d="M2 21v-2a6 6 0 0 1 12 0v2M19 9v6m-3-3h6"/>';
const DISBAND_ACTION_ICON = '<circle cx="8" cy="7" r="3"/><path d="M2 21v-2a6 6 0 0 1 12 0v2m2-9h6"/>';
const ACTION_ICONS = {
  'train-atk': '<path d="M18 3h3v3L10 17l-3-3ZM4 13l7 7M3 21l4-4"/>',
  'train-def': '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Zm0 5v8m-4-4h8"/>',
  'rest': '<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>',
  'recruit-sword': RECRUIT_ACTION_ICON,
  'recruit-shield': RECRUIT_ACTION_ICON,
  'recruit-xbow': RECRUIT_ACTION_ICON,
  'hire-sword': RECRUIT_ACTION_ICON,
  'hire-shield': RECRUIT_ACTION_ICON,
  'expand': RECRUIT_ACTION_ICON,
  'hire': RECRUIT_ACTION_ICON,
  'disband': DISBAND_ACTION_ICON,
  'abandon': DISBAND_ACTION_ICON,
  'dig': '<path d="M12 3v12M8 3h8M7 15h10v4a5 5 0 0 1-10 0Z"/>',
  'shop-open': '<path d="M4 10v11h16V10M3 10l2-7h14l2 7ZM9 21v-7h6v7"/>',
  'build-wall': '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 12h18M12 5v7m-5 0v7m10-7v7"/>',
  'build-part-h': '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 12h18"/>',
  'build-part-v': '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M12 3v18"/>',
  'break-wall': '<path d="m13 3 8 8-3 3-8-8Zm-2 6-7 7a2.1 2.1 0 0 0 3 3l7-7"/>',
  'use-bomb': '<circle cx="11" cy="14" r="7"/><path d="m16 9 1-2c1-3 4-3 4-1m0-5v2m-3-1 1 1"/>',
  'camp': '<path d="M3 20 12 4l9 16ZM9 20l3-7 3 7M12 4V2"/>',
  'garrison-xbow': '<path d="M12 21s7-7 7-12A7 7 0 0 0 5 9c0 5 7 12 7 12Z"/><circle cx="12" cy="9" r="2.5"/>',
  'withdraw-xbow': '<path d="m9 6-6 6 6 6M3 12h12a6 6 0 0 0 0-12"/>',
  'supply-blockade': '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8Zm0 9h8"/>',
  'strike': '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  'air-support': '<path d="M2 6l10 5 10-5-5 8-5 4-5-4Z M12 11v7"/>',
  'siege-arrow': '<path d="M5 3v5h14V3M10 3v5m4-5v5M7 8v13h10V8M3 21h18m-7 0v-6h-4v6"/>',
  'siege-arsenal': '<path d="M12 3c1 5 6 5 6 11a6 6 0 0 1-12 0c0-3 2-5 4-7 0 3 1 4 2 4 1-3 1-5 0-8Z"/>',
  'siege-surrender': '<path d="M5 21V3m0 1h13l-3 4 3 4H5"/>',
  'use-crack': '<ellipse cx="12" cy="12" rx="6" ry="9"/><path d="M3 12h6m6 0h6m-3-3 3 3-3 3"/>',
  'use-tunnel': '<path d="M4 21V11a8 8 0 0 1 16 0v10M8 21v-9a4 4 0 0 1 8 0v9"/>',
  'retreat': '<path d="M10 4H4v16h6m4-12 4 4-4 4M7 12h11"/>',
  'claim-boon': '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  'slay': '<path d="m12 3 4 5v8H8V8ZM5 16h14m-7 0v5"/>',
  'assimilate': '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M3 15c0 4 4 6 9 6s9-2 9-6m-18 0 3 2m15-2-3 2"/>',
  'infiltrate': '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  'isle-push': '<path d="m3 18 5-6 4 3 4-3 5 6ZM5 6h14m-4-4 4 4-4 4"/>',
  'conquer': '<path d="M6 21V3l12 5-12 5M3 21h6"/>',
  'summon': '<path d="M5 21V10a7 7 0 0 1 14 0v11l-3-2-2 2-2-2-2 2-2-2ZM9 10h.01M15 10h.01"/>',
  'tribute': '<path d="m12 3 9 7-9 11-9-11ZM3 10h18M8 3l4 18 4-18"/>',
  'inject': '<path d="m15 3 6 6M14 4 4 14l6 6 10-10M2 22l5-5m3-9 6 6"/>',
  'trial': '<path d="M6 3h12M6 21h12M7 3v4l10 10v4M17 3v4L7 17v4"/>',
  'space': '<path d="m12 3 9 5v8l-9 5-9-5V8ZM3 8l9 5 9-5m-9 5v8"/>',
  'earth-siege': '<path d="M3 7h18M3 18l5-4 4 3 4-3 5 4M12 3v10m-3-3 3 3 3-3"/>',
  'exit': '<path d="M4 20h16M12 17V3m-5 5 5-5 5 5"/>',
  'story-open': '<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14"/>',
};
/* 短收益直接在按钮上可见，完整条件留给 title/aria 和当前位置；不替玩家挑动作。 */
function roomActionEffect(r, text, lifeAfter, armyAfter, extra) {
  const m = masterRoom(r), cap = roomCap(r, lifeAfter);
  const over = Math.max(0, armyAfter - cap);
  const collapse = lifeAfter <= 0 && !m.collapsed;
  const danger = collapse ? `塌房·${terminalFailureText('mid').startsWith('消耗') ? '耗回溯' : '终局'}` : over ? `超编${over}` : '';
  return { text: `${text}${danger ? ` · ${danger}` : ''}`, warn: !!danger,
    title: `${text}；完成后生命${forecastMultiplier(lifeAfter)}、容量${cap}；${collapse ? '塌房前' : '完成后'}兵力${armyAfter}。`
      + `${over ? '超编驻扎将持续损房、损兵。' : ''}${collapse ? `房间坍塌：${terminalFailureText('mid')}；金蝉不能救塌房。` : ''}${extra || ''}` };
}

function midActionEffect(act) {
  const r = room(S.player.x, S.player.y), m = masterRoom(r), army = armyTotal();
  if (act === 'train-atk' || act === 'train-def') {
    const stat = act === 'train-atk' ? 'atk' : 'def', gain = currentTrainGain(r, stat).effK;
    return roomActionEffect(r, `${stat === 'atk' ? '攻击' : '盾防'}+${forecastMultiplier(CONFIG.TRAIN_BONUS * gain)} · 命−${forecastMultiplier(m.collapsed ? 0 : Math.min(m.life, CONFIG.TRAIN_LIFE))}`,
      m.collapsed ? m.life : Math.max(0, m.life - CONFIG.TRAIN_LIFE), army,
      `训练等级+${forecastMultiplier(gain)}；已计房档、淬炼与软上限。${stat === 'atk' ? '攻击只增加剑客、龙骑、投弹手与弩手的战力。' : '防御只增加盾兵战力，不是全军减伤。'}等级也对后续招募的对应兵种生效。`);
  }
  if (act === 'recruit-sword' || act === 'recruit-shield' || act === 'recruit-xbow') {
    const xbow = act === 'recruit-xbow';
    const plan = midRecruitPlan(r, xbow ? CONFIG.XBOW_RECRUIT : recruitLimit());
    const available = !xbow || (playerGroup().some(c => c.xbCamp) && S.xbowRecruitDay !== S.day);
    const n = available ? plan.n : 0;
    return roomActionEffect(r, `+${n}人 · 命−${forecastMultiplier(Math.min(m.life, n * CONFIG.RECRUIT_LIFE))}`,
      available ? plan.lifeAfter : m.life, army + n, '本次受当前剩余容量限制；招募损耗会再次降低容量。');
  }
  if (act === 'rest') {
    const gained = Math.min(CONFIG.REST_LIFE, CONFIG.LIFE_MAX - m.life);
    const grown = m.life + gained, squeeze = grown > CONFIG.SAFE_LIFE ? gained * 0.25 : 0;
    let ownSqueeze = 0, collapseNeighbor = false;
    const damaged = new Map();
    if (squeeze) for (const [dx, dy] of Object.values(DIRS)) {
      const nx = r.x + dx, ny = r.y + dy;
      if (!inMap(nx, ny) || room(nx, ny).collapsed) continue;
      const neighbor = masterRoom(room(nx, ny));
      damaged.set(neighbor, (damaged.get(neighbor) || 0) + squeeze);
    }
    for (const [neighbor, damage] of damaged) {
      if (neighbor === m) ownSqueeze += damage;
      else if (neighbor.life <= damage) collapseNeighbor = true;
    }
    const after = Math.max(0, grown - ownSqueeze);
    const effect = roomActionEffect(r, `生命+${forecastMultiplier(after - m.life)}${squeeze ? ` · 邻房−${forecastMultiplier(squeeze)}` : ''}`,
      after, army, `修复+${forecastMultiplier(gained)}。${ownSqueeze ? `合并组内相邻格也承受挤压，本房合计−${forecastMultiplier(ownSqueeze)}。` : ''}`);
    if (collapseNeighbor) { effect.text += ' · 邻房会塌'; effect.warn = true; }
    return effect;
  }
  if ((act === 'siege-arrow' || act === 'siege-arsenal') && UI.mid.can(act)) {
    const preview = previewSiegeSkirmish(siegeGuardSize(act === 'siege-arrow' ? 'arrow' : 'arsenal'));
    const text = `${preview.won ? '预计胜' : '受挫'} · 损${preview.casualties}人${siegeNotes(true)}`;
    return { text, title: `战力 ${preview.playerPower} / 敌 ${preview.enemyPower} · ${text}`, warn: !preview.won };
  }
  if (act === 'camp') return { text: `诱敌${CONFIG.CAMP_LURE_R}格 · 预警${CONFIG.CAMP_WATCH}格`,
    title: '仅普通追兵受诱导，入营还需一夜破营；斥候和堵截队不受影响。' };
  if (act === 'build-part-h' || act === 'build-part-v') return {
    text: `挡敌${act === 'build-part-h' ? '南北' : '东西'} · 生命不变`,
    title: '我军可自由穿行，房间容量不变；大房间内选择尚无隔断的小格施工。' };
  if (act === 'build-wall') {
    const splitting = (m.area || 1) > 1, danger = splitting && m.life <= 30;
    return { text: splitting ? `封门命不变 · 分房−10命/侧${danger ? ' · 分房会塌' : '、减容量'}` : '封住门洞 · 生命不变',
      warn: splitting, title: `封门不损生命；分房两侧各−10生命，施工后生命≤20的非大营房间会坍塌。超编立即压损房间，并影响后续驻扎。${danger ? `塌房：${terminalFailureText('mid')}；金蝉不保塌房。` : ''}` };
  }
  if (act === 'break-wall') return { text: `普通合房命−${CONFIG.BREAK_LIFE} · 金墙不损命`,
    title: `普通墙拆除后合并，生命先按面积平均再−${CONFIG.BREAK_LIFE}；无法合并时本房−${CONFIG.BREAK_LIFE}、邻房−${CONFIG.BREAK_LIFE / 2}。施工后生命≤20的非大营房间坍塌；金墙只扣攻城槌耐久，不扣生命。` };
  return null;
}

function splitSideForecast(m, cells) {
  const life = Math.max(0, m.life - 10), area = cells.length, army = armyTotal();
  const structuralCollapse = life <= 20 && !cells.some(c => c.base);
  const cap = structuralCollapse ? 0 : roomCap(m, life, area);
  const over = Math.max(0, army - cap);
  const pressure = structuralCollapse ? 0 : Math.ceil(over / 3);
  const after = Math.max(0, life - pressure), finalCap = structuralCollapse ? 0 : roomCap(m, after, area);
  return `${area}格侧：命${forecastMultiplier(after)}、容量${finalCap}`
    + `${structuralCollapse || after <= 0 ? '（会塌房）' : over ? `（超编${army - finalCap}，立即压损${pressure}命）` : ''}`;
}

function midConstructionForecastHtml() {
  if (S.pendingCell !== 'buildwall') return '';
  const m = masterRoom(room(S.player.x, S.player.y));
  if ((m.area || 1) <= 1) return '';
  const seams = S.splitFlow ? [{ ...S.splitFlow.edge,
    sideA: S.splitFlow.sideA, sideB: S.splitFlow.sideB }] : splitSeams(m);
  if (!seams.length) return '';
  return `<div class="action-forecast"><b>分房 · 1行动 · 两侧各−10命</b><br>`
    + seams.map(s => `接缝(${s.a.x},${s.a.y})—(${s.b.x},${s.b.y})：${splitSideForecast(m, s.sideA)}；${splitSideForecast(m, s.sideB)}`).join('<br>')
    + `<br>容量已计施工与入房压损；塌房：${terminalFailureText('mid')}，金蝉不保塌房。</div>`;
}

function syncActionEffect(b, act) {
  const effect = S.layer === 'mid' ? midActionEffect(act)
    : UI[S.layer].effect ? UI[S.layer].effect(act) : null;
  let el = b.querySelector('.ab-effect');
  if (!effect) { if (el) el.remove(); return ''; }
  if (!el) { el = document.createElement('span'); b.appendChild(el); }
  el.className = `ab-effect${effect.warn ? ' warn' : ''}`;
  el.textContent = effect.text;
  b.title = `${b.title.split('\n当前效果：')[0]}\n当前效果：${effect.title || effect.text}`;
  return effect.title || effect.text;
}

/* 行动条目：统一图标 + 名称 + 代价/结果（label 末尾括号内的内容单列）。 */
function setActionLabel(b, act, label) {
  b.dataset.actionLabel = label;
  b.title = label;   // 悬停显示完整说明
  const m = /^(.*?)\s*\((.+)\)\s*$/.exec(label);
  const costKind = !m ? '' : (BUILD_POINT_ACTIONS.has(act) ? 'build'
    : (m[2] === '0' || RESOURCE_ONLY_ACTIONS.has(act) ? 'resource' : 'ap'));
  const detail = m ? m[2].replace(/^(\d+)(?=[+·]|$)/, '$1行动') : '';
  const icon = ACTION_ICONS[act];
  b.innerHTML = `<svg class="ab-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">${icon}</svg>`
    + `<span class="ab-name">${m ? m[1] : label}</span>`
    + (m ? `<span class="ab-cost">${detail}</span>` : '');
  if (costKind) b.dataset.costKind = costKind;
  else delete b.dataset.costKind;
  b.classList.add('ab');
}

/* 故事实体只在军团与其同处时提供零消耗查看；随移动即时出现/消失。 */
function syncStoryActionButton() {
  const box = $('#actions');
  let b = box.querySelector('button[data-act="story-open"]');
  const info = typeof storyActionInfo === 'function' ? storyActionInfo() : null;
  if (!info) {
    if (b) b.remove();
    return;
  }
  if (!b) {
    b = document.createElement('button');
    b.dataset.act = 'story-open';
    b.className = 'story-action';
    b.addEventListener('click', () => {
      b.classList.remove('ab-fired'); void b.offsetWidth; b.classList.add('ab-fired');
      storyOpenPending();
    });
    box.prepend(b);
  }
  setActionLabel(b, 'story-open', info.label);
}

/* 行动面板只做轻量归类，不增加分页或折叠层级。
 * 全部行动始终保留在面板：地点/前置条件不符时置灰，避免把可用能力藏起来。 */
const ACTION_GROUPS = {
  mid: [
    ['日常整备', ['train-atk', 'train-def', 'rest', 'recruit-sword', 'recruit-shield', 'recruit-xbow']],
    ['路线改造', ['build-wall', 'build-part-h', 'build-part-v', 'break-wall', 'use-bomb', 'camp',
      'garrison-xbow', 'withdraw-xbow', 'relay-build', 'relay', 'supply-blockade']],
    ['地点互动', ['dig', 'shop-open', 'use-crack', 'use-tunnel', 'retreat']],
    ['临敌行动', ['strike', 'air-support', 'siege-arrow', 'siege-arsenal', 'siege-surrender', 'disband']],
  ],
  upper: [
    ['岛上经营', ['train-atk', 'train-def', 'expand', 'hire-sword', 'hire-shield', 'dig', 'claim-boon']],
    ['航线操作', ['slay', 'hire', 'assimilate', 'port-transport', 'isle-push']],
    ['战略目标与离开', ['infiltrate', 'use-crack', 'use-tunnel']],
  ],
  lower: [
    ['军团与怨气', ['conquer', 'summon', 'tribute', 'inject', 'rest', 'trial', 'abandon', 'dig']],
    ['路线改造', ['space']],
    ['远征结果', ['earth-siege', 'exit']],
  ],
};

function actionContextVisible(act) {
  if ((act === 'retreat' || act === 'siege-surrender') && S.layer !== 'mid') return false;
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished) {
    const gate = typeof scenGate !== 'undefined' ? scenGate : null;
    if (gate) {
      if (gate.act === act || (Array.isArray(gate.acts) && gate.acts.includes(act))) return true;
      // 部分地图教学用语义闸门描述下一步，而不是直接写 action id。
      // 这里必须和 scenarios.js 的 scenGuideDom 保持同一映射，否则金手指会指向一个被置灰的按钮。
      const gateActions = {
        break: ['break-wall'],
        seal: ['build-wall'],
        split: ['build-wall'],
        'space-op': ['space'],
      };
      return !!gateActions[gate.kind] && gateActions[gate.kind].includes(act);
    }
  }
  if (S.layer === 'mid') {
    const p = S.player, grp = playerGroup();
    if (act === 'dig') return grp.some(c => c.resource);
    if (act === 'shop-open') return grp.some(c => c.shop);
    if (act === 'recruit-xbow') return grp.some(c => c.xbCamp);
    if (act === 'garrison-xbow') return grp.some(c => c.camp);
    if (act === 'withdraw-xbow') return grp.some(c => c.camp && (c.garrisonXbow || 0) > 0);
    if (act === 'use-crack') return DEBUG_LAYERS || grp.some(c => c.crack > 0 && !c.crackUsed);
    if (act === 'use-tunnel') return (DEBUG_LAYERS || grp.some(c => c.tunnel)) && S.tunnelsUsed < 3;
    if (act === 'retreat') return !!terminalPositionPath('retreat');
    if (act === 'supply-blockade') return !!supplyGateHere();
    if (act === 'siege-surrender') return baseDiplomacyAccess();
    if (act === 'siege-arrow' || act === 'siege-arsenal') return baseSiegeAccess();
    if (act === 'disband') return armyTotal() > roomCap(room(p.x, p.y));
    return true;
  }
  if (S.layer === 'upper' && S.upper) {
    const isl = skyIsl(S.upper.playerIsl);
    if (act === 'expand') return isl.type === 'dragoon' || isl.type === 'bomber';
    if (act === 'hire-sword' || act === 'hire-shield') return isl.type === 'normal';
    if (act === 'dig') return !!isl.treasure;
    if (act === 'claim-boon') return !!isl.boon;
    if (act === 'port-transport') return UI.upper.can(act);
    if (act === 'infiltrate') return isl.id === S.upper.watchtowerId;
    if (act === 'use-crack') return DEBUG_LAYERS || isl.crack > 0;
    if (act === 'use-tunnel') return (DEBUG_LAYERS || isl.tunnel) && S.tunnelsUsed < 3;
    return true;
  }
  if (S.layer === 'lower' && S.lower) {
    const L = S.lower, p = lowerPlat(L.plat);
    if (act === 'conquer' || act === 'tribute' || act === 'inject') return p.tribe > 0;
    if (act === 'dig') return !!p.treasure;
    if (act === 'rest') return !p.rift && !p.tribe && !p.treasure;
    if (act === 'trial') return !!p.echo;
    if (act === 'earth-siege') return L.veinNode === L.plat
      || (L.rage >= 70 && L.royalVein === L.plat);
    if (act === 'abandon') return L.army > 10
      && (typeof skillPointRoom !== 'function' || skillPointRoom() > 0);
    return true;
  }
  return true;
}

/* 置灰按钮只给一条最先需要解决的条件；文字同时进 title/无障碍标签，
 * 条目第二行显示短原因，触屏也能直接看到。 */
function actionUnavailableReason(act, contextReady) {
  const context = {
    mid: { dig: '需要资源房', 'shop-open': '需要商店', 'recruit-xbow': '需要弩手营',
      'garrison-xbow': '需要营寨', 'withdraw-xbow': '营寨没有弩手', 'use-crack': '需要未用裂缝',
      'use-tunnel': '需要暗黑甬道', retreat: '需要与撤退点同处可通行大房间', 'supply-blockade': '需要辎道关口',
      'siege-arrow': '需要抵达王城墙外', 'siege-arsenal': '需要抵达王城墙外',
      'siege-surrender': '需要与王城墙外同处可通行大房间', disband: '仅超编时可用' },
    upper: { expand: '需要特异兵岛', 'hire-sword': '需要普通岛', 'hire-shield': '需要普通岛',
      dig: '需要矿藏岛', 'claim-boon': '需要天恩岛', infiltrate: '需要巡天台',
      'port-transport': '需在安全港且已有两港', 'use-crack': '需要裂缝岛', 'use-tunnel': '需要暗黑甬道' },
    lower: { conquer: '需要部落', tribute: '需要部落', inject: '需要部落', dig: '需要宝藏台',
      rest: '需要普通空台', trial: '需要回声试炼台', 'earth-siege': '需要抵达地脉',
      abandon: '至少保留10魂' },
  };
  if (act === 'relay-build') return S.relayUsed ? '接应已用' : relayCamp() ? '已有接应营寨' : !playerGroup().some(c => c.camp) ? '需要营寨' : !S.buildPts ? '缺建设点' : '需要8木';
  if (act === 'relay') return S.relayUsed ? '接应已用' : !playerGroup().includes(relayCamp()) ? '需在接应营寨' : !S.retreat ? '第22天开放' : '缺1行动点';
  if (act === 'air-support') return S.upper?.coverVolley ? '已掩护登城' : '需上层支援';
  if (act === 'siege-arrow' && S.siegeArrowDisabled) return '箭楼已停火';
  if (act === 'siege-arsenal' && !S.arsenalActive) return '军械库已毁';
  if (!contextReady) {
    if (S.layer === 'mid' && act === 'retreat' && S.retreatPlan)
      return `第 ${CONFIG.RETREAT_DAY} 天开放`;
    return (context[S.layer] && context[S.layer][act]) || '当前地点不可用';
  }
  if (S.layer === 'mid') {
    const r = room(S.player.x, S.player.y), cap = roomCap(masterRoom(r));
    if (act === 'use-bomb' && S.bombs <= 0) return '没有炸弹';
    if ((act === 'recruit-sword' || act === 'recruit-shield') && armyTotal() >= cap) return '兵力已达容量';
    if (act === 'camp') return r.camp ? '这里已有营寨' : `缺 ${Math.max(0, buildCost(CONFIG.CAMP_WOOD) - S.wood)} 木`;
    if (act === 'recruit-xbow') {
      if (S.xbowRecruitDay === S.day) return '今日已经征招';
      if (armyTotal() >= cap) return '兵力已达容量';
      if (S.wood < CONFIG.XBOW_WOOD) return `缺 ${CONFIG.XBOW_WOOD - S.wood} 木`;
    }
    if (act === 'garrison-xbow') return S.player.xbow <= 0 ? '没有随军弩手' : '哨营已达上限';
    if (act === 'strike') return S.player.dragoon + S.player.bomber <= 0 ? '需要龙骑或投弹手' : '两格内没有敌军';
    if (act === 'siege-arrow' || act === 'siege-arsenal') return '本次攻城已行动';
    if (act === 'siege-surrender') {
      if ((S.supplyDenied || 0) < CONFIG.SURRENDER_SUPPLY_NEED) return `还需截 ${CONFIG.SURRENDER_SUPPLY_NEED - (S.supplyDenied || 0)} 支补给`;
      if ((S.supplyHeavyDenied || 0) < 1) return '还需截重载车队';
      if (!isSupplyStarving()) return supplyStarvationText();
      if ((S.supplyStarveNights || 0) < CONFIG.SURRENDER_BLOCKADE_NIGHTS)
        return `${supplyStarvationText()}，还需 ${CONFIG.SURRENDER_BLOCKADE_NIGHTS - (S.supplyStarveNights || 0)} 夜`;
      if (S.garrison > surrenderGarrisonLimit())
        return `驻军需降至 ${surrenderGarrisonLimit()}；${supplyStarvationText()}`;
      if (S.garrison <= 0) return '城中已经没有驻军';
      if (S.ap < 1) return '需要 1 行动点';
    }
  } else if (S.layer === 'upper' && S.upper) {
    const isl = skyIsl(S.upper.playerIsl);
    if (act === 'expand') return isl.stock <= 0 ? '本岛兵源已空' : `缺 ${Math.max(0, 3 - S.gold)} 币`;
    if (act === 'hire-sword' || act === 'hire-shield') return isl.mercStock <= 0 ? '本岛兵源已空' : `缺 ${Math.max(0, 3 - S.gold)} 币`;
    if (act === 'slay') return isl.assimilated ? '安全港不可灭口' : '摆渡人已经死亡';
    if (act === 'hire') return isl.ferry === 'alive' ? '摆渡人仍健在' : `缺 ${Math.max(0, SKY.HIRE_COST - S.gold)} 币`;
    if (act === 'assimilate') {
      if (isl.ferry !== 'alive') return '摆渡人已经死亡';
      if (isl.assimilated) return '这里已是安全港';
      if (S.upper.islands.filter(i => i.assimilated).length >= SKY.ASSIMILATE_MAX) return '安全港已达上限';
      if (S.gold < 3) return `缺 ${3 - S.gold} 币`;
    }
    if (act === 'infiltrate') return S.upper.islands.filter(i => i.assimilated).length < 3 ? '需要3座安全港' : '巡天台已经完成';
    if (act === 'isle-push') return isl.ferry !== 'alive' ? '摆渡人已经死亡' : '缺 1 建设点';
  } else if (S.layer === 'lower' && S.lower) {
    const L = S.lower, p = lowerPlat(L.plat);
    if (act === 'summon') return L.rage >= 90 ? '怨气过高' : '怨魂已达上限';
    if (act === 'tribute') return !S.treasures.length ? '没有可献宝藏' : '本趟议价已用完';
    if (act === 'inject') return p.injected ? '该部落已被注怨' : L.rage < 20 ? '需要20怨气' : '本趟注怨已用完';
    if (act === 'rest') return typeof isPlatformPolluted === 'function' && isPlatformPolluted(p, L)
      ? '平台受叛军污染' : p.rested ? '本台已经休整' : '此处不可休整';
    if (act === 'space') return '本趟聚廊已用完';
    if (act === 'exit' && typeof nearestRebelDist === 'function' && nearestRebelDist() <= 2)
      return `叛军封锁：最近 ${nearestRebelDist()} 跃迁`;
    if (act === 'earth-siege') {
      if (L.underpassUsed) return '地脉突袭已使用';
      if (!L.veinLinked) return '尚未接通地脉';
      if (L.veinNode !== L.plat) return `前往平台 #${L.veinNode}`;
      const cost = earthSiegeMinimumCost();
      if (L.conquered < cost) return `还需 ${cost - L.conquered} 部落兵`;
    }
    if (act === 'abandon') return L.abandonUsed ? '本趟已经遣散' : '没有可用技能点';
  }
  return '条件尚未满足';
}

function syncActionVisibility() {
  const box = $('#actions');
  if (!box) return;
  for (const b of box.querySelectorAll('button[data-act]')) {
    b.hidden = false;
  }
  for (const h of box.querySelectorAll('.action-group-title')) {
    h.hidden = false;
  }
}

function buildActionPanel() {
  const box = $('#actions');
  box.innerHTML = '';
  const defs = new Map(UI[S.layer].buttons);
  const groups = ACTION_GROUPS[S.layer] || [['行动', [...defs.keys()]]];
  const used = new Set();
  const appendAction = (act, label, groupId) => {
    const b = document.createElement('button');
    b.dataset.act = act;
    b.dataset.actionGroup = groupId;
    setActionLabel(b, act, label);
    b.addEventListener('click', () => {
      b.classList.remove('ab-fired'); void b.offsetWidth; b.classList.add('ab-fired');   // 点击确认闪光
      doAction(act);
    });
    box.appendChild(b);
  };
  groups.forEach(([title, acts], gi) => {
    const groupId = `${S.layer}-${gi}`;
    const h = document.createElement('div');
    h.className = 'action-group-title'; h.dataset.actionGroup = groupId; h.textContent = title;
    box.appendChild(h);
    for (const act of acts) {
      if (!defs.has(act)) continue;
      used.add(act); appendAction(act, defs.get(act), groupId);
    }
  });
  const leftovers = [...defs].filter(([act]) => !used.has(act));
  if (leftovers.length) {
    const groupId = `${S.layer}-other`;
    const h = document.createElement('div');
    h.className = 'action-group-title'; h.dataset.actionGroup = groupId; h.textContent = '其他';
    box.appendChild(h);
    for (const [act, label] of leftovers) appendAction(act, label, groupId);
  }
  syncStoryActionButton();
  syncActionVisibility();
}

/* ---------------- 面板渲染 ---------------- */
/* 顶栏兵力动画：增减时数字滚动计数（480ms easeOut）+ 绿增红减弹跳脉冲，
 * 让兵力变化在左上角"被看见"。rAF 缺失环境（测试桩）直接落定。 */
let armyShown = null, armyAnimating = false, armyText = '';
/* 右侧军队卡片数字动画：增减的兵种数字变色弹跳（绿增红减、渐隐回原色）。
 * 卡片每次 render 整体重建，用快照对比定位变化的卡。 */
let unitShown = null;
function flashUnitChanges(box, counts) {
  const cards = box && box.querySelectorAll ? box.querySelectorAll('.ucard') : [];
  if (unitShown && unitShown.length === counts.length) {
    for (let i = 0; i < Math.min(cards.length, counts.length); i++) {
      if (counts[i] === unitShown[i]) continue;
      const num = cards[i].querySelector('.u-num');
      if (num && num.classList) {
        num.classList.remove('num-up', 'num-down'); void num.offsetWidth;   // 重触
        num.classList.add(counts[i] > unitShown[i] ? 'num-up' : 'num-down');
      }
    }
  }
  unitShown = counts.slice();
}
function setArmyText(el, num, prefix, suffix) {
  const txt = `${prefix}${num}${suffix}`;
  const changed = armyText !== txt;
  armyText = txt;
  if (typeof requestAnimationFrame !== 'function' || armyShown === null) {
    armyShown = num; el.textContent = txt; return;
  }
  if (armyAnimating) {
    armyShown = num;
    if (changed) el.textContent = txt;
    return;
  }
  if (armyShown === num) { el.textContent = txt; return; } // 数值未变：仅刷新容量等后缀
  const from = armyShown;
  armyShown = num;
  el.classList.remove('army-up', 'army-down');
  void el.offsetWidth;   // 重触 CSS 动画
  el.classList.add(num > from ? 'army-up' : 'army-down');
  armyAnimating = true;
  const t0 = nowMs(), dur = 480;
  const tick = () => {
    // 结算或切层已给出新人数/格式时，旧动画不能再覆盖最新结果。
    if (armyText !== txt) {
      armyAnimating = false; el.textContent = armyText;
      el.classList.remove('army-up', 'army-down');
      return;
    }
    const k = Math.min(1, (nowMs() - t0) / dur);
    const e = 1 - (1 - k) * (1 - k);
    el.textContent = `${prefix}${Math.round(from + (num - from) * e)}${suffix}`;
    if (k < 1) requestAnimationFrame(tick);
    else { armyAnimating = false; el.textContent = txt; el.classList.remove('army-up', 'army-down'); }
  };
  requestAnimationFrame(tick);
}

/* 日结只留一条定性提醒：损兵风险优先，正常情况不占空间，不暴露未知敌军。 */
function endDayNotice() {
  if (S.over || !S.commander) return '';
  if (S.layer === 'mid') {
    if (armyTotal() > roomCap(room(S.player.x, S.player.y))) return '超编驻扎，今夜会损兵';
    if (!S.retreat && S.day + 1 === CONFIG.RETREAT_DAY) return '明日撤退密道开放';
    if (!S.retreatPlan && !S.retreat && S.day + 1 === CONFIG.RETREAT_WARN) return '明日标定撤退密道';
  } else if (S.layer === 'upper' && S.upper) {
    const U = S.upper, cur = skyIsl(U.playerIsl);
    const sight = SKY.COST_DIST[2] * (U.ferryBoost ? 1.5 : 1);
    for (const e of U.enemies) {
      const from = skyIsl(e.isl);
      if (e.size > 0 && from.ferry === 'alive' && skyDist(cur, from) <= sight)
        return '附近有追兵，留意引渡';
    }
    if (!S.retreat && S.day + 1 === CONFIG.RETREAT_DAY) return '明日地面撤退密道开放';
    if (!S.retreatPlan && !S.retreat && S.day + 1 === CONFIG.RETREAT_WARN) return '明日地面标定撤退密道';
  } else if (S.layer === 'lower' && S.lower) {
    const L = S.lower;
    // 消散在基础侵蚀后、叛军额外侵蚀前结算，不能用最终怨气判断。
    if (L.army > 0 && L.rage + ABYSS.RAGE_ERODE < 10) return '怨气过低，今夜会消散';
    if (lowerRageForecast(L).risk.chance) return '今夜可能有怨魂倒戈';
    if (L.day >= ABYSS.MAX_DAY) return '深渊时限已到，将强制返回';
  }
  return '';
}

function render() {
  const p = S.player;
  if (document.body && document.body.dataset.layer !== S.layer) {
    document.body.dataset.layer = S.layer;
    // 入口通常在行动列表底部，切层后从新地图的第一组行动开始看。
    $('#actions').scrollTop = 0;
    $('#room-panel').scrollTop = 0;
    $('#army-panel').scrollTop = 0;
  }

  // 天数：下层显示深渊天数（外界时间冻结中）
  $('#st-day').textContent = S.layer === 'lower' && S.lower
    ? `深渊第 ${S.lower.day}/${typeof ABYSS !== 'undefined' ? ABYSS.MAX_DAY : 12} 天`
    : `第 ${S.day} 天`;
  $('#st-day').title = '';
  if (S.war && S.layer !== 'lower') {
    const phase = warPhase();
    $('#st-day').textContent += ' · ' + phase.name;
    $('#st-day').title = phase.hint;
  }
  const layerEl = $('#st-layer');
  if (layerEl) layerEl.textContent = UI[S.layer].name;
  const apPips = S.ap > CONFIG.AP_PER_DAY ? '' : '●'.repeat(S.ap) + '○'.repeat(CONFIG.AP_PER_DAY - S.ap);
  $('#st-ap').textContent = `行动点 ${S.ap} ${apPips}`;
  const bpEl = typeof document !== 'undefined' ? document.getElementById('st-bp') : null;
  if (bpEl) bpEl.textContent = `建设点 ${S.buildPts || 0} ` +
    '●'.repeat(Math.max(0, S.buildPts || 0)) +
    '○'.repeat(Math.max(0, dailyBuildPoints() - (S.buildPts || 0)));
  const carriedResEl = $('#st-wood');
  const lowerStowed = S.layer === 'lower' && !!S.lower;
  carriedResEl.classList.toggle('stowed', lowerStowed);
  carriedResEl.textContent = lowerStowed
    ? `带出后可用　木 ${S.wood}　弹 ${S.bombs}　槌 ${siegeRamCount()}/${CONFIG.SIEGE_RAM_MAX}　币 ${S.gold}`
    : `木材 ${S.wood}　炸弹 ${S.bombs}　攻城槌 ${siegeRamCount()}/${CONFIG.SIEGE_RAM_MAX}（耐久 ${siegeRamDurability()}）　失落币 ${S.gold}`;
  carriedResEl.title = lowerStowed
    ? '这些地上与云上的军需会随身保留，但深渊不直接消耗；返回后仍可使用。下层主要使用怨魂、怨气、部落兵与宝藏。'
    : '攻城槌：普通金墙两锤，铁壁金墙三锤。可从商店、资源房或补给车队取得。';
  const armyEl = $('#st-army');
  if (S.layer === 'lower' && S.lower) {
    armyEl.classList.remove('overcap');
    setArmyText(armyEl, S.lower.army, '怨魂 ', ` · 部落兵 ${S.lower.conquered}`);
  } else if (S.layer === 'mid') {
    // 容量入顶栏：兵力/容量常驻可见，超编变红闪烁（生命限制兵力的核心反馈）
    const capNow = roomCap(room(S.player.x, S.player.y));
    armyEl.classList.toggle('overcap', armyTotal() > capNow);
    setArmyText(armyEl, armyTotal(), '兵力 ', `/${capNow}`);
  } else {
    armyEl.classList.remove('overcap');
    setArmyText(armyEl, armyTotal(), '兵力 ', '');
  }
  const rageEl = $('#st-rage');
  if (rageEl) {
    rageEl.classList.remove('rage-watch', 'rage-danger', 'rage-critical');
    if (S.layer === 'lower' && S.lower) {
      const f = typeof lowerRageForecast === 'function' ? lowerRageForecast(S.lower) : null;
      rageEl.classList.remove('hidden');
      rageEl.textContent = f
        ? `怨气 ${Math.round(S.lower.rage)}% · 带出 ${f.rate}% · ${f.risk.chance ? `今夜叛变 ${Math.round(f.risk.chance * 100)}%` : '今夜安定'}`
        : `怨气 ${Math.round(S.lower.rage)}%`;
      rageEl.title = f ? `日结后怨气 ${Math.round(f.nightRage)}%；预计带出 ${f.takeout}/${S.lower.conquered} 名部落兵` : '';
      if (f && f.risk.chance >= 0.5) rageEl.classList.add('rage-critical');
      else if (f && f.risk.chance >= 0.1) rageEl.classList.add('rage-danger');
      else if (f && f.risk.chance > 0) rageEl.classList.add('rage-watch');
    }
    else if (S.layer === 'upper' && S.upper) {
      rageEl.classList.remove('hidden');
      rageEl.textContent = `警戒 ${S.upper.alert || 0} · 追兵 ×${typeof skyAlertPower === 'function' ? skyAlertPower().toFixed(2) : '1.00'}`;
      rageEl.title = typeof skyEnemyRange === 'function' ? `追兵每夜可引渡 ${skyEnemyRange().toFixed(2)} 格` : '';
    }
    else rageEl.classList.add('hidden');
  }
  $('#goal-label').textContent = S.layer === 'mid' ? `第 ${CONFIG.RETREAT_DAY} 天起撤离，或夺回王城`
    : S.layer === 'upper' ? '招募特异兵，及时撤离' : '征服部落，带兵返回地面';
  $('#objective').textContent = S.over ? '' : UI[S.layer].objective();

  drawMap();

  // 首次望见斥候/堵截队：认知卡（tutSeen 去重，只播一次）
  if (S.layer === 'mid' && !S.over && typeof tutorialEvent === 'function') {
    const dpV = bfsDist(S.player.x, S.player.y);
    for (const e of S.enemies) {
      if (dpV[idx(e.x, e.y)] > CONFIG.VISION) continue;
      if (e.role === 'scout') { tutorialEvent('scout-sight'); break; }
      if (e.role === 'blocker') { tutorialEvent('blocker-sight'); break; }
    }
  }

  // 首次望见异象房：弹赌局认知卡（一次性）
  if (!S.omenSighted && S.layer === 'mid' && !S.over) {
    const dp2 = bfsDist(S.player.x, S.player.y);
    if (S.rooms.some(r2 => r2.omen && dp2[idx(r2.x, r2.y)] <= CONFIG.VISION)) {
      S.omenSighted = true;
      if (typeof tutorialEvent === 'function') tutorialEvent('omen-sight');
    }
  }

  // 首次望见大本营：弹金城堡认知卡（一次性）
  if (!S.baseSighted && S.layer === 'mid' && S.basePos && !S.over) {
    const db2 = bfsDist(S.player.x, S.player.y);
    if (db2[idx(S.basePos.x, S.basePos.y)] <= CONFIG.VISION) {
      S.baseSighted = true;
      if (typeof tutorialEvent === 'function') tutorialEvent('base-sight');
    }
  }

  // 在路线选择前说明弩手营，而不是等玩家已经走进营地才补课。
  if (S.layer === 'mid' && !S.over && typeof tutorialEvent === 'function') {
    const dx = bfsDist(S.player.x, S.player.y);
    if (S.rooms.some(r2 => r2.xbCamp && dx[idx(r2.x, r2.y)] <= CONFIG.VISION)) tutorialEvent('xbcamp-sentry');
  }

  // 上层第一次看见特异兵岛时统一解释两种远程定位，避免连续弹出两张近义提示。
  if (S.layer === 'upper' && S.upper && !S.over && typeof tutorialEvent === 'function') {
    const here = skyIsl(S.upper.playerIsl);
    const sight = 9 * (S.upper.ferryBoost ? 1.5 : 1);
    if (S.upper.islands.some(i => (i.type === 'dragoon' || i.type === 'bomber')
      && Math.hypot(i.x - here.x, i.y - here.y) <= sight)) tutorialEvent('special-isles');
  }

  // 军队名册；下层改为怨魂军团
  if (S.layer === 'lower' && S.lower) {
    const lw = S.lower;
    const rageK = lw.rage >= 90 ? 1.5 : lw.rage >= 80 ? 1.35 : lw.rage >= 70 ? 1.2 : 1; // 与 soulBattle 一致
    $('#army-info').innerHTML =
      `<div class="unit-cards">` +
      `<div class="ucard unit-soul"><span class="unit-badge">魂</span>` +
      `<div class="u-name">深渊怨魂<b class="u-num">${lw.army}</b></div>` +
      `<div class="u-role">战力 = 数量 × ${ABYSS.SOUL_POWER}${rageK > 1 ? ` × 狂暴 ${rageK}` : ''}</div></div>` +
      `<div class="ucard unit-tribe${lw.conquered === 0 ? ' empty' : ''}"><span class="unit-badge">援</span>` +
      `<div class="u-name">部落援军<b class="u-num">${lw.conquered}</b></div>` +
      `<div class="u-role">离开时按带出率结算，再整编为地面兵种</div></div>` +
      `</div>` +
      `<div class="power-line">怨魂战力 <b>${Math.round(lw.army * ABYSS.SOUL_POWER * rageK)}</b>　` +
      `<span class="dim">怨气 ${Math.round(lw.rage)}%（≥70/80/90% 狂暴 ×1.2/×1.35/×1.5）</span></div>`;
  } else {
    const soulBaseCap = CONFIG.ABYSS_SOUL_CAP;
    const soulGuideMin = CONFIG.ABYSS_GUIDE_MIN;
    const soulReserve = S.soulReserve || 0;
    const nextSoulCap = soulBaseCap + soulReserve;
    const soulBoon = S.spiritBless ? 10 : 0;
    const nextSoulArmy = Math.max(soulGuideMin, Math.min(nextSoulCap, S.deadTotal)) + soulBoon;
    const roles = { sword: '近战 · 克投弹', shield: '前排 · 克龙骑', dragoon: '远程单体 · 克剑客', bomber: '远程范围 · 克盾兵',
      xbow: '据守 · 留营后每晚远射2格 · 被袭×1.3' };
    const uLv = { sword: `攻 Lv.${p.atk.toFixed(1)}`, shield: `防 Lv.${p.def.toFixed(1)}`, dragoon: '', bomber: '', xbow: `攻 Lv.${p.atk.toFixed(1)}` };
    $('#army-info').innerHTML =
      `<div class="unit-cards">` +
      UNIT_TYPES.map(t =>
        `<div class="ucard unit-${t}${p[t] === 0 ? ' empty' : ''}">` +
        `<span class="unit-badge">${UNIT_MARK[t]}</span>` +
        `<div class="u-ico">${unitSVG(t)}</div>` +
        `<div class="u-name">${UNIT_NAME[t]}<b class="u-num">${p[t]}</b></div>` +
        `<div class="u-role">${roles[t]}${uLv[t] ? ' · ' + uLv[t] : ''}</div>` +
        (p.elite && p.elite[t] > 0 && p[t] > 0
          ? `<div class="u-elite">精锐 ×${Math.min(p.elite[t], p[t])}</div>` : '') +
        `</div>`).join('') +
      `</div>` +
      `<div class="power-line">总战力 <b>${Math.round(playerPower())}</b>　` +
      `<span class="dim">入渊 ${nextSoulArmy} 魂（英魂池 ${S.deadTotal}/${nextSoulCap}` +
      `${soulReserve ? `，遣散储备 +${soulReserve}` : ''}${soulBoon ? `，天恩 +${soulBoon}` : ''}）</span></div>`;
  }

  if (S.story) {
    const people = popularSupport(), army = armyMorale();
    const detail = `每次招募至多${recruitLimit()}人，劝降上限${surrenderGarrisonLimit()}人；逃散率×${forecastMultiplier(1 - army * 0.1)}，带出率${army >= 0 ? '+' : ''}${army * 2}个百分点${army >= 3 ? '，优先保精锐' : ''}`;
    $('#army-info').insertAdjacentHTML('beforeend', `<div class="dim" title="${detail}">民心 ${people}　军心 ${army}<span class="sk-desc">${detail}</span></div>`);
  }
  if (S.commander) {
    const c = COMMANDERS[S.commander];
    const sk = S.skills;
    const spent = sk.a + sk.b;
    const canSpend = !S.over && S.skillPts > 0 && spent < SKILL_POINT_CAP;
    $('#army-info').insertAdjacentHTML('beforeend',
      `<div class="skill-block" data-commander="${S.commander}"><div class="sk-head"><b>主帅 · ${c.name}</b><span>${c.title}</span>` +
      `<b>${spent >= SKILL_POINT_CAP ? '已定型' : `可用 ${S.skillPts} · 已投 ${spent}/${SKILL_POINT_CAP}`}</b></div>` +
      `<div class="sk-desc dim">${c.passive}</div>` +
      ['a', 'b'].map(k => {
        const level = sk[k], line = c.lines[k], upgrade = canSpend && level < SKILL_LEVEL_MAX;
        const learned = line.desc.slice(0, level).join('；') || '未习得';
        const next = upgrade ? line.desc[level] : '';
        return `<div class="sk-row" title="${line.name}：${learned}"><span class="sk-name">${line.name}</span>` +
          `<span class="sk-pips">${'●'.repeat(level)}${'○'.repeat(SKILL_LEVEL_MAX - level)}</span>` +
          (upgrade ? `<button class="sk-add" data-skill="${k}" aria-label="升级${line.name}：${next}">+</button>` : '') +
          `<div class="sk-desc dim">${next ? `下级：${next}` : learned}</div></div>`;
      }).join('') +
      `</div>`);
    $('#army-info').querySelectorAll('.sk-add[data-skill]').forEach(button => {
      button.addEventListener('click', () => assignSkill(button.dataset.skill));
    });
  }

  // 兵种数字变化闪烁（放在所有 army-info 写入之后：技能面板插入会重建该处 DOM）
  if (S.layer === 'lower' && S.lower) flashUnitChanges($('#army-info'), [S.lower.army, S.lower.conquered]);
  else flashUnitChanges($('#army-info'), UNIT_TYPES.map(t => p[t]));

  $('#room-info').innerHTML = UI[S.layer].info();

  syncStoryActionButton();
  document.querySelectorAll('#actions button').forEach(b => {
    const act = b.dataset.act;
    if (b.dataset.actionLabel) setActionLabel(b, act, b.dataset.actionLabel);
    if (S.layer === 'mid' && ['train-atk', 'train-def', 'recruit-sword', 'recruit-shield'].includes(act)) {
      const freePrep = isSafeRoom(room(S.player.x, S.player.y)) && S.safePrepUsedDay !== S.day;
      const name = { 'train-atk': '训练·攻击', 'train-def': '训练·防御',
        'recruit-sword': '招募剑客', 'recruit-shield': '招募盾兵' }[act];
      const normal = act.startsWith('train') ? 1 : 2;
      setActionLabel(b, act, `${name} (${freePrep ? `${normal - 1}·整备减免` : normal})`);
    }
    if (S.layer === 'mid') {
      const p0 = S.player;
      const nearBase = Math.abs(p0.x - S.basePos.x) + Math.abs(p0.y - S.basePos.y) === 1;
      const nearGold = playerGroup().some(c => Object.values(DIRS).some(([dx, dy]) => {
        const nx = c.x + dx, ny = c.y + dy;
        return inMap(nx, ny) && !!S.goldWalls[edgeKey(c.x, c.y, nx, ny)];
      }));
      if (act === 'break-wall') setActionLabel(b, act, nearGold
        ? siegeRamDurability() > 0 ? '槌击金墙 (1·耐久-1)' : '金墙需攻城槌'
        : '破墙合房 (1)');
      if (act === 'use-bomb') setActionLabel(b, act, nearBase ? '轰击金墙 (1·耐久-2)' : '使用炸弹 (1)');
      if (act === 'siege-arrow') setActionLabel(b, act, '夺取箭楼 (1·关闭箭雨)');
      if (act === 'siege-arsenal') setActionLabel(b, act, `焚毁军械库 (1·守军战力-${arsenalLoss()*100}%)`);
      if (act === 'siege-surrender') {
        const limit = surrenderGarrisonLimit();
        setActionLabel(b, act, '孤城劝降 (1·结束本局)');
        b.dataset.ruleHelp = `在王城墙外或与城外相邻格同处可通行大房间时可用；自动免费走到城外，再消耗 1 行动点劝降。需截断 ${CONFIG.SURRENDER_SUPPLY_NEED} 支车队（含 1 支重载），当前仍在断粮、累计封锁至少 ${CONFIG.SURRENDER_BLOCKADE_NIGHTS} 夜，且驻军为 1 至 ${limit} 人，无固定日期限制。无需破墙或摧毁设施。仅完整地面世界日结累计：上层过夜计一次，下层当地过夜不计、真正离开时结算外界夜数。断粮每夜最多削减 ${hungerLoss()} 名驻军，最低 ${CONFIG.STARVE_FLOOR} 人；达到或低于下限仍累计封锁，不治疗，也不自动获胜。实际补给抵达立即暂停断粮，同夜抵达优先、该夜不累计；已累计夜数保留，此后再截一支车队即可恢复。当前：已截 ${S.supplyDenied || 0}/${CONFIG.SURRENDER_SUPPLY_NEED}，重载 ${S.supplyHeavyDenied || 0}/1，驻军 ${S.garrison}/${limit}；${supplyStarvationText()}。`;
        b.title = b.dataset.ruleHelp;
      }
      if (act === 'retreat') setActionLabel(b, act, S.retreat
        ? '全身而退 (结束本局)'
        : S.retreatPlan ? `全身而退 (第${CONFIG.RETREAT_DAY}天开放)` : '全身而退 (尚未标定)');
      if (act === 'retreat') {
        b.dataset.ruleHelp = '撤退点开放后，同处可通行大房间即可自动免费走到撤退点并结束本局；撤退不消耗行动点，0 行动点也可用。';
        b.title = b.dataset.ruleHelp;
      }
      if (act === 'supply-blockade') {
        const gate = supplyGateHere();
        setActionLabel(b, act, `截断辎道 (建1·+${CONFIG.SUPPLY_GATE_WOOD}木)`);
        b.dataset.ruleHelp = gate
          ? `辎道关口就在此处：消耗 1 建设点，立刻取消 ${gate.cargo} 人增援并固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材；没有炸弹或攻城槌。护卫会转为追兵。同波仍在途的普通车队停顿一夜，并未被截。`
          : `只有抵达橙色“辎道关口”且车队尚未经过时可用；每波固定一处，绑定橙旗重载车队。截断后固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材，护卫转为追兵；同波仍在途的普通车队停顿一夜，并未被截。`;
        b.title = b.dataset.ruleHelp;
      }
      if (act === 'garrison-xbow') {
        setActionLabel(b, act, '留守弩手 → 哨营 (0)');
        b.dataset.ruleHelp = '每次留守 1 名、每营至多 5 名。每晚射击 2 格内最近的一队敌军，使其次日少走一步；冲营时每名弩手再伏击 2 人。';
        b.title = b.dataset.ruleHelp;
      }
      if (act === 'withdraw-xbow') {
        b.dataset.ruleHelp = '免费撤回本房哨营中的全部弩手；撤回后营寨仍保留。';
        b.title = b.dataset.ruleHelp;
      }
      if (act === 'recruit-xbow') {
        setActionLabel(b, act, `征招弩手 (1+${CONFIG.XBOW_WOOD}木)`);
        b.dataset.ruleHelp = `仅限弩手营：每天全军共享一次，消耗 1 行动点与 ${CONFIG.XBOW_WOOD} 木，征招至多 ${CONFIG.XBOW_RECRUIT} 名；不消耗剑客。弩手没有主动远程打击，但被接战时战力 ×1.3。`;
        b.title = b.dataset.ruleHelp;
      }
    }
    if (act === 'inject' && S.layer === 'lower' && S.lower)
      setActionLabel(b, act, `注怨入敌 (${ABYSS.INJECT_AP}·怨-15·剩${ABYSS.INJECT_MAX - S.lower.injectUsed})`);
    if (S.layer === 'lower' && S.lower) {
      const L = S.lower, lp = lowerPlat(L.plat), f = lowerRageForecast(L);
      if (act === 'conquer') {
        const rageGain = typeof lowerConquerRageGain === 'function'
          ? lowerConquerRageGain() : ABYSS.RAGE_KILL;
        setActionLabel(b, act, `征服部落 (2·+${lp.reward || 0}兵·怨+${rageGain})`);
        if (rageGain > ABYSS.RAGE_KILL) {
          b.dataset.ruleHelp = `胜利后的净怨气变化为 +${rageGain}：征服 +${ABYSS.RAGE_KILL}，赤烬“血饷” +${rageGain - ABYSS.RAGE_KILL}。`;
          b.title = b.dataset.ruleHelp;
        }
      }
      if (act === 'summon') setActionLabel(b, act, `唤魂 (1·+${Math.min(ABYSS.SUMMON_N, Math.max(0, soulCap() - L.army))}魂·怨+${ABYSS.SUMMON_RAGE})`);
      if (act === 'tribute') setActionLabel(b, act, `献宝议价 (半数兵·剩${ABYSS.TRIBUTE_MAX - L.tributeUsed})`);
      if (act === 'rest') setActionLabel(b, act, `台地休整 (1·怨-${ABYSS.REST_RAGE})`);
      if (act === 'abandon') setActionLabel(b, act, '遣散怨魂 (0·怨+8)');
      if (act === 'exit') {
        const endSurfaceDay = S.day + L.outsideDays;
        const rebelDist = typeof nearestRebelDist === 'function' ? nearestRebelDist() : Infinity;
        setActionLabel(b, act, rebelDist <= 2
          ? `返回地面 (封锁·敌距${rebelDist})`
          : `返回地面 (预计带出${f.takeout}·地面${S.day}→${endSurfaceDay}天)`);
        const crossedSupply = CONFIG.SUPPLY_DAYS.filter(d => d >= S.day && d < endSurfaceDay);
        const milestones = [];
        if (crossedSupply.length) milestones.push(`第 ${crossedSupply.join('、')} 天补给波`);
        if (S.day < CONFIG.RETREAT_WARN && endSurfaceDay >= CONFIG.RETREAT_WARN) milestones.push('撤退密道标定');
        if (S.day < CONFIG.RETREAT_DAY && endSurfaceDay >= CONFIG.RETREAT_DAY) milestones.push('撤退点开放');
        b.dataset.ruleHelp = `返回后预计带出 ${f.takeout} 名部落兵；地面会从第 ${S.day} 天完整推进到第 ${endSurfaceDay} 天，追兵、补给、断粮、蹂躏和房间重建均逐夜结算。${milestones.length ? `期间经过：${milestones.join('、')}。` : ''}`;
        b.title = b.dataset.ruleHelp;
      }
    }
    if (act === 'space' && S.layer === 'lower' && S.lower) {
      const st = spaceTier(S.lower);
      setActionLabel(b, act, st.key === 'fold'
        ? `裂渊聚廊 (${st.ap}行动点·剩${ABYSS.FOLD_USES - S.lower.foldUsed}/${ABYSS.FOLD_USES})`
        : `${st.name} (${st.ap}行动点)`);
    }
    if (act === 'earth-siege' && S.layer === 'lower' && S.lower) {
      const L = S.lower;
      if (L.underpassUsed) setActionLabel(b, act, '地脉突袭 (已使用)');
      else if (!L.veinLinked) setActionLabel(b, act, '地脉突袭 (未接通)');
      else if (L.veinNode !== L.plat) setActionLabel(b, act, `地脉突袭 (前往#${L.veinNode})`);
      else {
        const cost = earthSiegeMinimumCost();
        setActionLabel(b, act, `地脉突袭 (部落兵${Math.min(L.conquered, cost)}/${cost})`);
      }
    }
    if (S.layer === 'upper' && S.upper) {
      const isl = skyIsl(S.upper.playerIsl);
      if (act === 'expand') setActionLabel(b, act, `扩充特异兵 (3币·剩${isl.type === 'dragoon' || isl.type === 'bomber' ? Math.max(0, isl.stock || 0) : 0})`);
      if (act === 'hire-sword' || act === 'hire-shield')
        setActionLabel(b, act, `${act === 'hire-sword' ? '雇佣剑客' : '雇佣盾兵'} (3币·剩${isl.type === 'normal' ? Math.max(0, isl.mercStock || 0) : 0})`);
      if (act === 'slay') setActionLabel(b, act, S.upper.slayDeparture === isl.id
        ? '取消灭口' : '灭口断航 (+1)');
      if (act === 'hire') setActionLabel(b, act, `雇佣接替者 (${SKY.HIRE_COST}币)`);
      if (act === 'assimilate') setActionLabel(b, act, '招安摆渡人，建设安全港 (2+3币)');
      if (act === 'isle-push') setActionLabel(b, act, S.upper.pushMode
        ? '取消推岛（选岛中）' : S.upper.pushSel !== null
          ? '取消推岛（定方向）' : '协令推岛 (建1·警+1)');
      if (act === 'slay') b.title = S.upper.slayDeparture === isl.id
        ? '取消已经准备好的离岛灭口' : '抵达下一座岛后灭口断航；额外消耗 1 行动点，出发岛锚定 3 天';
      if (act === 'hire') b.title = `雇佣接替者：仅当摆渡人死亡时可用；${SKY.HIRE_COST} 失落币，立即恢复本岛航线`;
      if (act === 'assimilate') b.title = '招安本岛摆渡人并建立安全港：2 行动点 + 3 失落币；港间永久免费、摆渡人免遭猎杀，敌军抵港滞留一夜';
      if (act === 'isle-push') b.title = '协令推岛：1 建设点、警戒 +1；推动目标岛并让岛上追兵停渡一夜';
      if (act === 'infiltrate') {
        const ports = S.upper.islands.filter(i => i.assimilated).length;
        const watch = skyIsl(S.upper.watchtowerId);
        if (watch && watch.watchDefeated) setActionLabel(b, act, '巡天台密约 (已完成)');
        else if (isl.id !== S.upper.watchtowerId) setActionLabel(b, act, `巡天台内应 (安全港${ports}/3)`);
        else setActionLabel(b, act, ports >= 3 ? '夺取巡天台 (2)' : `巡天台内应 (安全港${ports}/3)`);
      }
    }
    if (act === 'camp') setActionLabel(b, act, `结营扎寨 (建1+${buildCost(CONFIG.CAMP_WOOD)}木)`);
    if (act === 'build-part-h' || act === 'build-part-v')
      setActionLabel(b, act, `${act === 'build-part-h' ? '横' : '纵'}隔断 (建1+${buildCost()}木)`);
    if (act === 'strike') setActionLabel(b, act, `远程打击 (${S.freeStrike ? '免费' : '1'})`);
    if (act === 'use-crack' || act === 'use-tunnel') {
      const name = act === 'use-tunnel' ? '暗黑甬道' : S.layer === 'upper' ? '下潜裂缝' : '进入裂缝';
      setActionLabel(b, act, `${name} (${S.freeWarp ? '免费' : '1'})`);
    }
    const contextReady = act === 'story-open' || actionContextVisible(act);
    const ruleReady = act === 'story-open' || UI[S.layer].can(act);
    const unavailable = !contextReady || !ruleReady;
    b.disabled = S.over || unavailable;
    b.classList.toggle('unavailable', unavailable);
    if (unavailable) {
      const reason = actionUnavailableReason(act, contextReady);
      b.title = `${b.dataset.ruleHelp || b.dataset.actionLabel || b.title}\n${reason}`;
      b.setAttribute('aria-label', `${b.dataset.actionLabel || b.textContent}：${reason}`);
      const detail = b.querySelector('.ab-cost');
      if (detail) detail.textContent = reason;
    } else b.setAttribute('aria-label', b.dataset.actionLabel || b.textContent);
    const effectHelp = syncActionEffect(b, act);
    if (effectHelp) b.setAttribute('aria-label', `${b.getAttribute('aria-label')}；${effectHelp}`);
    b.classList.toggle('armed',
      (act === 'build-wall' && S.pendingEdge === 'wall') ||
      (act === 'break-wall' && S.pendingEdge === 'break') ||
      (act === 'build-wall' && S.pendingCell === 'buildwall') ||
      (act === 'build-part-h' && S.pendingCell === 'partition-h') ||
      (act === 'build-part-v' && S.pendingCell === 'partition-v') ||
      (act === 'use-bomb' && S.pendingCell === 'bomb') ||
      (act === 'strike' && S.pendingCell === 'strike') ||
      (act === 'relay' && S.pendingCell === 'relay') ||
      (act === 'slay' && S.layer === 'upper' && S.upper && S.upper.slayDeparture === S.upper.playerIsl) ||
      (act === 'isle-push' && S.layer === 'upper' && S.upper
        && (S.upper.pushMode || S.upper.pushSel !== null)) ||
      (act === 'space' && S.pendingCell && S.pendingCell.startsWith('space')));
  });
  syncActionVisibility();
  const hintEl = $('#edge-hint');
  const midKey = S.layer === 'mid' && S.midKeyTarget != null;
  const upperKey = S.layer === 'upper' && S.upper && S.upper.keyTarget != null;
  const lowerKey = S.layer === 'lower' && S.lower && S.lower.keyTarget != null;
  const pushMode = S.layer === 'upper' && S.upper && S.upper.pushMode;
  const pushPick = S.layer === 'upper' && S.upper && S.upper.pushSel != null;
  if (midKey) {
    const t = S.midKeyTarget;
    hintEl.textContent = `已选择房间 (${t.x},${t.y})${graphSelectionForecast('mid', t)}：Enter 确认进军，方向键改选，Esc 取消`;
  } else if (pushPick) {
    const dn = { 'pi-n':'北','pi-e':'东','pi-s':'南','pi-w':'西' }[S.upper.pushDir] || '北';
    hintEl.textContent = `推岛 #${S.upper.pushSel}：点击八向幽灵落点，或方向键选择（当前${dn}）后按 Enter；Esc 取消`;
  } else if (pushMode) {
    hintEl.textContent = '协令推岛已启动：青色双环标出的浮岛均可推动；点击目标岛，再选八向落点。Esc 或再点按钮取消';
  } else if (upperKey) {
    hintEl.textContent = `已选择浮岛 #${S.upper.keyTarget}${graphSelectionForecast('upper', S.upper.keyTarget)}：Enter 确认引渡，方向键改选，Esc 取消`;
  } else if (lowerKey && !S.pendingCell) {
    hintEl.textContent = `已选择平台 #${S.lower.keyTarget}${graphSelectionForecast('lower', S.lower.keyTarget)}：Enter 确认移动，方向键改选，Esc 取消`;
  } else if (S.pendingCell === 'relay') {
    hintEl.textContent = '接应：点选高亮房间，确认后扣1行动点并触发撤离警报。再点接应或 Esc 取消';
  } else if (S.pendingCell === 'strike') {
    const p = S.player;
    hintEl.textContent = `远程打击：点击 2 格内有敌军的房间（龙骑 ${p.dragoon}×2 狙击最强一支，投弹 ${p.bomber}×1 轰炸全体）。再点按钮取消`;
  } else if (S.pendingCell === 'bomb') {
    hintEl.textContent = `选择 2 格以内的目标房间引爆炸弹（剩 ${S.bombs} 枚；整房将化为永久焦土，永不重建、不可通行）。再点按钮取消`;
  } else if (S.pendingCell === 'space-move' && S.spaceSel && S.spaceSel.plat !== null) {
    hintEl.textContent = S.spaceSel.pos
      ? '徙台落点已锁定：再次点击该处或按 Enter 确认；Esc 或再点按钮取消'
      : '徙台：移动鼠标查看任意落点的接驳与绷断预览；单击锁定落点，Enter 确认';
  } else if (S.pendingCell && S.pendingCell.startsWith('space')) {
    hintEl.textContent = {
      'space-build': '波动·筑路：点平台预览，再点一次或按 Enter 确认（1 AP）；Esc 或再点按钮取消',
      'space-move': '波动·徙台：先选平台，再移动鼠标预览任意落点（2 AP）',
      'space-fold': `裂渊聚廊：点远方平台预览，再点一次或按 Enter 确认（${S.lower ? foldActionCost(S.lower) : 3} AP）`,
    }[S.pendingCell];
  } else if (S.pendingCell === 'buildwall') {
    const F = S.splitFlow;
    hintEl.textContent = !F
      ? '封门 / 分房（各 1 行动点）：点金色虚线门洞 = 封门；点房内红色虚线接缝 = 分房（军团在缝上则先选边进驻）。再点按钮取消'
      : '分房：点击你要进入的一侧（军团先走过去，走到后墙才升起）。再点按钮取消';
  } else if (partitionBuildMode(S.pendingCell)) {
    const orient = S.pendingCell === 'partition-h' ? '横向（挡敌军南北穿行）' : '纵向（挡敌军东西穿行）';
    hintEl.textContent = `建造${orient}隔断（1 建设点 + ${buildCost()} 木）：点击蓝色标记的具体小房间施工。再点同一按钮取消`;
  } else if (S.pendingEdge === 'break') {
    const cr = masterRoom(room(S.player.x, S.player.y));
    const after = Math.max(0, cr.life - CONFIG.BREAK_LIFE);
    const nearGold = Object.values(DIRS).some(([dx, dy]) =>
      S.goldWalls[edgeKey(S.player.x, S.player.y, S.player.x + dx, S.player.y + dy)]);
    hintEl.textContent = nearGold
      ? '普通金墙两锤，铁壁金墙三锤；裂痕不会复原。点相邻王城执行。'
      : `破墙预览（1 行动点）：两房融合为大房间，生命 -${CONFIG.BREAK_LIFE}（→「${TIER_NAME[roomTier(after)]}」），`
        + `原生木墙首破最多回收 ${CONFIG.BREAK_WOOD} 木；新筑墙不产木材。点相邻房间执行（再点按钮取消）`;
  } else {
    hintEl.textContent = '选择相邻目标，再点行动取消';
  }
  hintEl.classList.toggle('hidden', !S.pendingEdge && !S.pendingCell && !midKey && !upperKey && !lowerKey && !pushMode && !pushPick);
  const edBtn = $('#btn-endday');
  edBtn.disabled = S.over;
  // 超编确认待命：按钮变红，明示后果
  const armed = !S.over && S.enddayArm && S.layer === 'mid'
    && armyTotal() > roomCap(room(S.player.x, S.player.y));
  edBtn.classList.toggle('armed', armed);
  edBtn.querySelector('.endday-label').textContent = armed ? '超编驻扎 · 再点确认' : '结束这一天';
  const notice = endDayNotice(), noticeEl = $('#endday-notice');
  if (noticeEl.textContent !== notice) noticeEl.textContent = notice;
  noticeEl.hidden = !notice;
  if (notice) edBtn.setAttribute('aria-describedby', 'endday-notice');
  else edBtn.removeAttribute('aria-describedby');

  const tl = $('#treasure-list');
  if (!S.treasures.length) tl.textContent = '';
  else {
    // 宝藏卡片（元气骑士风：图标 + 稀有度色框，整卡点击使用）
    tl.innerHTML = '<div class="t-cards"></div>';
    const grid = tl.firstElementChild;
    S.treasures.forEach((t, i) => {
      const passive = t.key === 'backtrack';
      const div = document.createElement('div');
      div.className = `tcard q-${t.quality}${passive ? ' passive' : ''}`;
      div.innerHTML = treasureIcon(t.key) +
        `<div class="t-name">${t.name}</div>` +
        `<div class="t-desc">${t.desc}</div>` +
        (passive ? `<div class="t-tag">被动</div>` : `<div class="t-tag use">使用</div>`);
      if (!passive && !S.over) div.addEventListener('click', () => useTreasure(i));
      grid.appendChild(div);
    });
  }

  if (typeof tutorialCheck === 'function') tutorialCheck();   // 新手教程：状态/时间型触发
  if (typeof scheduleSave === 'function') scheduleSave();     // 云存档：状态变更防抖自动存
}

/* ---------------- 行囊（宝藏 + 资源一览） ----------------
 * 底部宝藏栏只管"用"，行囊页管"看"：全部宝藏大图鉴 + 三层资源总览。 */
function openInventory() {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  if (typeof mapTip === 'function') mapTip(null);
  const old = document.getElementById('inv-modal');
  if (old && old.remove) old.remove();
  const m = document.createElement('div');
  m.id = 'inv-modal';
  // 资源一览（按层显示）
  const res = [];
  res.push(`🪵 木材 <b>${S.wood}</b>`, `💣 炸弹 <b>${S.bombs}</b>`,
    `🪓 攻城槌 <b>${siegeRamCount()}/${CONFIG.SIEGE_RAM_MAX}</b>（总耐久 ${siegeRamDurability()}）`, `🪙 失落币 <b>${S.gold}</b>`,
    `📖 技能点 <b>${S.skillPts}</b>`);
  if (S.layer === 'lower' && S.lower)
    res.push(`👻 怨魂 <b>${S.lower.army}</b>`, `🏹 部落兵 <b>${S.lower.conquered}</b>`,
      `🚪 预计带出 <b>${Math.floor(S.lower.conquered * lowerCarryRate(S.lower))}</b>`);
  else
    res.push(`⚔️ 兵力 <b>${armyTotal()}</b>（剑${S.player.sword} 盾${S.player.shield} 龙${S.player.dragoon} 投${S.player.bomber} 弩${S.player.xbow}）`);
  const resHtml = res.map(r => `<span class="inv-res">${r}</span>`).join('');
  // 宝藏卡片
  const tHtml = S.treasures.length
    ? S.treasures.map((t, i) => {
        const passive = t.key === 'backtrack';
        const qn = t.quality === 'purple' ? '紫' : t.quality === 'blue' ? '蓝' : '白';
        // 格子图鉴：图标为主，稀有度色框；悬停看描述（title），可用件点击即用
        return `<div class="inv-cell q-${t.quality}${passive ? ' passive' : ''}" ` +
          `title="${t.name}（${qn}）：${t.desc}${passive ? '（被动）' : '（点击使用）'}" ` +
          (passive ? '' : `data-i="${i}"`) + `>` +
          treasureIcon(t.key) +
          `<div class="t-name">${t.name}</div>` +
          (passive ? `<div class="t-tag">被动</div>` : `<div class="t-use">使用</div>`) +
          `</div>`;
      }).join('')
    : '<p class="dim">可在资源房、矿藏岛或深渊宝藏台挖掘。</p>';
  const pity = normalizeTreasurePity();
  const carryNote = S.layer === 'lower' && S.lower
    ? '<div class="inv-carry-note">木材、炸弹、攻城槌和失落币回到地面后可用。</div>'
    : '';
  const stats = `<div class="inv-sec">本局记录</div><div class="inv-pity">${runStatsSummary()}</div>`;
  m.innerHTML = `<div id="inv-box"><h3>行囊</h3>` +
    `<div class="inv-sec">资源</div>${carryNote}<div class="inv-resrow">${resHtml}</div>` +
    `<div class="inv-sec">宝藏（${S.treasures.length}）</div>` +
    `<div class="inv-pity">品质概率：白60% · 蓝30% · 紫10%　保底：连续白 ${pity.blue}/3 · 未见紫 ${pity.purple}/7</div>` +
    `<div class="inv-grid">${tHtml}</div>${stats}` +
    `<div id="scen-btns"><button id="inv-copy-stats">复制本局复盘</button><button id="inv-close">关闭</button></div></div>`;
  document.body.appendChild(m);
  m.querySelector('#inv-copy-stats').onclick = (e) => copyRunStats(e.currentTarget);
  m.querySelector('#inv-close').onclick = () => m.remove();
  m.querySelectorAll('.inv-cell[data-i]').forEach(b => {
    b.onclick = () => {
      if (S.over) return;
      useTreasure(+b.dataset.i);
      m.remove();
      openInventory();   // 用完刷新行囊
    };
  });
}

/* 主帅选择：确认后写入 S.commander 并刷新技能面板 */
function showCommanderScreen() {
  const cs = $('#commander-screen');
  if (!cs || !cs.classList) return;
  $('#campaign-brief').textContent = mapBrief();
  const wrap = $('#commander-cards');
  wrap.innerHTML = '';
  let sel = null;
  const confirmBtn = $('#btn-commander-confirm');
  confirmBtn.disabled = true;
  const skillsBtn = $('#btn-commander-skills');
  function showSkills(expanded) {
    skillsBtn.setAttribute('aria-expanded', String(expanded));
    skillsBtn.textContent = expanded ? '收起技能' : '对比技能';
    wrap.classList.toggle('show-skills', expanded);
  }
  skillsBtn.onclick = () => showSkills(!wrap.classList.contains('show-skills'));
  showSkills(false);
  wrap.parentElement.scrollTop = 0;
  for (const [id, c] of Object.entries(COMMANDERS)) {
    const card = document.createElement('button');
    card.className = 'cmd-card';
    card.dataset.commander = id;
    card.setAttribute('aria-pressed', 'false');
    card.innerHTML =
      `<span class="cmd-portrait" aria-hidden="true"></span>` +
      `<span class="cmd-name">${c.name}</span><span class="cmd-title">${c.title}</span>` +
      `<span class="cmd-specialty">${c.specialty}</span>` +
      `<span class="cmd-skills"><span><b>被动</b>${c.passive}</span>` +
      Object.values(c.lines).map(line =>
        `<span><b>${line.name}</b>${line.desc.join(' → ')}</span>`
      ).join('') + `</span>`;
    card.addEventListener('click', () => {
      sel = id;
      for (const el of wrap.children) el.setAttribute('aria-pressed', String(el === card));
      confirmBtn.disabled = false;
    });
    wrap.appendChild(card);
  }
  confirmBtn.onclick = () => {
    if (!sel || S.commander) return;
    S.commander = sel;
    S.skillPts = 1;
    cs.classList.add('hidden');
    const c = COMMANDERS[sel];
    log(`主帅【${c.name} · ${c.title}】随行出征——${c.passive}`, 'day');
    buildActionPanel();
    render();
  };
  cs.classList.remove('hidden');
}

/* ---------------- 云端存档恢复 ----------------
 * save.js 解码后的 S 快照 → 原地重建状态（S 是 const，只能清空后填充） */
function loadState(saved) {
  let previousState = null;
  try {
    if (!saved || typeof saved !== 'object' || !Array.isArray(saved.rooms)) return false;
    previousState = typeof structuredClone === 'function'
      ? structuredClone(S)
      : JSON.parse(JSON.stringify(S, (k, v) => v instanceof Set ? { __set: Array.from(v) } : v),
        (k, v) => v && typeof v === 'object' && Array.isArray(v.__set) ? new Set(v.__set) : v);
    for (const k of Object.keys(S)) delete S[k];
    Object.assign(S, saved);
    S.saveVersion = SAVE_VERSION;
    // 旧档没有玩法随机状态：从此次载入起建立一条新序列。它无法倒推旧版已发生的掷骰，
    // 但之后每次存档/续档都保持同一序列。
    normalizeRunRng();
    normalizeTreasurePity();
    // 弹窗本身不进存档；若保存时故事卡正打开，载入后恢复为可再次查看的地图实体。
    if (typeof normalizeStoryState === 'function') normalizeStoryState(true);
    // 旧档兼容：新增字段补默认值（弩手/金城墙/疑兵等新系统）
    if (S.player) {
      if (S.player.xbow === undefined) S.player.xbow = 0;
      if (!S.player.elite) S.player.elite = { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 };
      if (S.player.elite && S.player.elite.xbow === undefined) S.player.elite.xbow = 0;
    }
    if (!S.skills) S.skills = { a: 0, b: 0 };
    // 保留旧档已学等级，超出新上限的未用点按满额历练折为行动点。
    const spent = S.skills.a + S.skills.b;
    const unspent = Math.min(Math.max(0, S.skillPts || 0), Math.max(0, 6 - spent));
    S.skillPts = Math.min(unspent, Math.max(0, SKILL_POINT_CAP - spent));
    S.ap += unspent - S.skillPts;
    if (!isCmdr('bai') || S.skills.a < 2) S.freeStrike = 0;
    delete S.midEntries;
    delete S.skillShopBought;
    if (S.retreatPlan === undefined) S.retreatPlan = null;
    delete S.playerBrokeWall;
    delete S.supplyWave;
    if (!S.goldWalls) S.goldWalls = {};
    normalizeSiegeRams();
    if (S.resourceDigs === undefined) S.resourceDigs = 0;
    if (S.ramDigRewarded === undefined) S.ramDigRewarded = false;
    if (S.arsenalActive === undefined) S.arsenalActive = true;
    if (S.supplyDenied === undefined) S.supplyDenied = 0;
    if (S.supplyHeavyDenied === undefined) S.supplyHeavyDenied = 0;
    if (S.supplyArrived === undefined) S.supplyArrived = 0;
    if (S.supplyArrivedDay === undefined) S.supplyArrivedDay = 0;
    if (!Number.isInteger(S.supplyStarveNights) || S.supplyStarveNights < 0) S.supplyStarveNights = 0;
    // 旧档不补算过去漏掉的波次；保存当日尚未结算的计划波次仍可正常入境。
    if (!Number.isInteger(S.supplyNextWave) || S.supplyNextWave < 0
      || S.supplyNextWave > CONFIG.SUPPLY_DAYS.length)
      S.supplyNextWave = CONFIG.SUPPLY_DAYS.filter(day => day < S.day).length;
    // 新档的显式布尔值优先（包括 false）；旧档只承接仍有效且已达标的断粮。
    if (typeof S.supplyStarveActive !== 'boolean')
      S.supplyStarveActive = (S.supplyStarveDays || 0) > 0
        && S.supplyDenied >= CONFIG.SURRENDER_SUPPLY_NEED && S.supplyHeavyDenied >= 1
        && S.supplyArrivedDay !== S.day;
    delete S.supplyStarveDays;
    delete S.supplyStarveTriggered;
    if (S.skyChart === undefined) S.skyChart = false;
    if (S.siegeArrowDisabled === undefined) S.siegeArrowDisabled = false;
    S.siegeUnderpass = false; // 旧版“回中层再使用”的通路不再保留
    if (S.siegeSideGate === undefined) S.siegeSideGate = null;
    if (S.siegeEntryGate === undefined) S.siegeEntryGate = null;
    if (!S.siegeFacilityUsed) S.siegeFacilityUsed = { arrow: false, arsenal: false };
    if (S.siegeLastActionDay === undefined) S.siegeLastActionDay = 0;
    if (S.baseSighted === undefined) S.baseSighted = false;
    S.buildPts = Math.min(dailyBuildPoints(),
      Math.max(0, Number.isFinite(S.buildPts) ? S.buildPts : dailyBuildPoints()));
    if (S.siegeBombHits === undefined) S.siegeBombHits = 0;
    if (S.eventCount === undefined) S.eventCount = 0;
    if (S.lastDailyEvent === undefined) S.lastDailyEvent = null;
    if (S.trackedSituation === undefined) S.trackedSituation = null;
    if (!S.passive) S.passive = { safeDelay: false };
    if (!Array.isArray(S.safeVisitedToday)) S.safeVisitedToday = [];
    if (S.safePrepUsedDay === undefined) S.safePrepUsedDay = 0;
    if (S.safeStreak === undefined) S.safeStreak = 0;
    if (S.xbowRecruitDay === undefined) S.xbowRecruitDay = 0;
    if (!S.runStats || typeof S.runStats !== 'object') S.runStats = { actions: {}, battles: { win: 0, loss: 0 }, outcomes: {}, layerDays: {} };
    if (!S.runStats.actions) S.runStats.actions = {};
    if (!S.runStats.battles) S.runStats.battles = { win: 0, loss: 0 };
    if (!S.runStats.outcomes) S.runStats.outcomes = {};
    if (!S.runStats.layerDays) S.runStats.layerDays = {};
    // 键盘战斗预览是瞬时 UI 状态，续档时必须重新选择，避免 Enter 误触旧目标。
    S.midKeyTarget = null;
    S.safeShelterTonight = false;
    for (const r of S.rooms) {
      delete r.portal;
      if (r.crackUsed === undefined) r.crackUsed = false;
      if (r.safeActive === undefined) r.safeActive = !r.base && !r.collapsed && r.life > CONFIG.SAFE_LIFE;
      if (r.safeUseStreak === undefined) r.safeUseStreak = 0;
      if (r.safeLastUseDay === undefined) r.safeLastUseDay = 0;
      if (r.caltrop !== undefined) delete r.caltrop;
      // 旧档迁移：密封房已并回普通资源房；若仍四面封死，补开一扇门保证可正常抵达。
      if (r.sealed !== undefined) {
        if (r.sealed && !r.collapsed && !Object.values(r.edges || {}).some(Boolean)) {
          const neighbors = Object.entries(DIRS).map(([d, [dx, dy]]) => ({ d, x: r.x + dx, y: r.y + dy }))
            .filter(n => inMap(n.x, n.y));
          const target = neighbors.find(n => !room(n.x, n.y).collapsed) || neighbors[0];
          if (target) setEdge(r.x, r.y, target.x, target.y, true);
        }
        delete r.sealed;
      }
      if (r.shop) {
        if (!['treasure', 'skill', 'promote'].includes(r.shopSpecial))
          r.shopSpecial = ['treasure', 'skill', 'promote'][(r.x + r.y) % 3];
        const old = r.shopStock || {};
        r.shopStock = {
          ram: old.ram === undefined ? 1 : old.ram,
          bomb: old.bomb === undefined ? 2 : old.bomb,
          march: old.march === undefined ? 1 : old.march,
          treasure: old.treasure === undefined ? 1 : old.treasure,
          skill: old.skill === undefined ? 1 : old.skill,
          promote: old.promote === undefined ? 1 : old.promote,
        };
      }
    }
    initWallSalvage(true);
    if (S.upper) {
      delete S.upper.enemySlow;
      for (const isl of S.upper.islands || []) delete isl.portal;
      // 旧档中的再生巡逻尚无 role 标记；其编号一直使用 1000+，补标后避免被误算为初始追兵战利品。
      for (const e of S.upper.enemies || []) {
        if (e.role === undefined && e.id >= 1000) e.role = 'patrol';
      }
      if (S.upper.alert === undefined) S.upper.alert = 0;
      delete S.upper.safeFreeAvailable;
      delete S.upper.tributeEarned;
      delete S.upper.tributeCapNotified;
      if (S.upper.freeFerryTrips === undefined)
        S.upper.freeFerryTrips = Math.max(0, S.upper.assimilate || 0);
      delete S.upper.assimilate;
      if (S.upper.oath) S.upper.freeFerryTrips = Math.max(S.upper.freeFerryTrips || 0, S.upper.oathFree || 2);
      delete S.upper.oath;
      delete S.upper.oathFree;
      if (typeof ensureUpperWatchtower === 'function') ensureUpperWatchtower(S.upper);
      if (typeof normalizeUpperTrainingRange === 'function') normalizeUpperTrainingRange(S.upper);
    }
    if (S.lower) {
      delete S.lower.veinRevealShown;
      if (S.lower.veinNode === undefined) S.lower.veinNode = S.lower.veinLinked ? S.lower.plat : null;
      if (S.lower.returnBonus === undefined) S.lower.returnBonus = 0;
      if (typeof normalizeLowerRebels === 'function') normalizeLowerRebels(S.lower);
    }
    // 旧档中的 safe 宝物沿用同一键值，载入时更新为现在的镇宅符名称与效果说明。
    if (Array.isArray(S.treasures)) {
      const houseCharm = TREASURE_POOL.find(t => t.key === 'safe');
      S.treasures = S.treasures.map(t => t && t.key === 'safe' ? { ...houseCharm } : t);
    }
    if (S.day >= CONFIG.RETREAT_WARN) updateRetreatTimeline();
    if (S.pendingCell === 'relay') S.pendingCell = null;
    // 恢复运行期环境（监听器/画布在 init 时已就位，无需重绑）
    if (S.player && S.rooms.length) S.selected = room(S.player.x, S.player.y);
    armyShown = null; unitShown = null;
    if (typeof buildActionPanel === 'function') buildActionPanel();
    if (typeof render === 'function') render();
    if (typeof log === 'function') {
      const ln = (typeof UI !== 'undefined' && UI[S.layer]) ? UI[S.layer].name : S.layer;
      log(`云端存档已载入：第 ${S.day} 天 · ${ln}。`, 'good');
    }
    return true;
  } catch (e) {
    if (previousState) {
      for (const k of Object.keys(S)) delete S[k];
      Object.assign(S, previousState);
      if (S.player && Array.isArray(S.rooms) && S.rooms.length)
        S.selected = room(S.player.x, S.player.y);
    }
    if (typeof log === 'function') log(`存档载入失败：${e && e.message || e}`, 'bad');
    return false;
  }
}

/* ---------------- 初始化 ---------------- */
/* 重开一局（教学页内换课/从首页再来）：重建整局状态与新地图。
 * 不重绑 DOM 监听、不重跑 init——只重置数据，切课零刷新、离线可用。 */
function resetGameState(seed, classic = false) {
  bumpArm = null;
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, {
    saveVersion: SAVE_VERSION,
    layer: 'mid', spawn: null, basePos: null, day: 1, ap: CONFIG.AP_PER_DAY,
    buildPts: CONFIG.BUILD_POINTS_PER_DAY,
    wood: CONFIG.INIT_WOOD, gold: 8, rooms: [],
    player: { x: 0, y: 0, sword: CONFIG.INIT_SWORD, shield: CONFIG.INIT_SHIELD, dragoon: 0, bomber: 0, xbow: 0, atk: 0, def: 0,
              elite: { sword: 0, shield: 0, dragoon: 0, bomber: 0, xbow: 0 } },
    enemies: [], garrison: 0, garrisonType: 'shield', arsenalActive: true,
    supplyDenied: 0, supplyHeavyDenied: 0, supplyArrived: 0, supplyArrivedDay: 0,
    supplyStarveActive: false, supplyStarveNights: 0, supplyNextWave: 0,
    siegeArrowDisabled: false, siegeUnderpass: false, siegeSideGate: null, siegeEntryGate: null,
    siegeFacilityUsed: { arrow: false, arsenal: false }, siegeLastActionDay: 0, treasures: [],
    treasurePity: { blue: 0, purple: 0 },
    passive: { safeDelay: false }, safeVisitedToday: [], safePrepUsedDay: 0, safeStreak: 0, xbowRecruitDay: 0, safeShelterTonight: false,
    freezeTurns: 0, avoidTurns: 0, disbandUsed: 0,
    bombs: 1, siegeRams: [], resourceDigs: 0, ramDigRewarded: false,
    siegeBombHits: 0, goldWalls: {}, baseSighted: false, noisePings: [], omenSighted: false,
    eventCount: 0, lastDailyEvent: null, trackedSituation: null, skyChart: false, scoutMark: false,
    runStats: { actions: {}, battles: { win: 0, loss: 0 }, outcomes: {}, layerDays: {} },
    commander: null, skills: { a: 0, b: 0 }, skillPts: 0,
    freeMoves: 0, enddayArm: false, freeStrike: 0, duelUsed: false, freeWarp: 0, escapeUsed: false,
    retreat: null, retreatPlan: null, retreatAlarm: false, pendingEdge: null, pendingCell: null, spaceSel: null, midKeyTarget: null,
    selected: null, brokenEdges: new Set(), wallSalvage: {}, constructedWalls: new Set(), hover: null, over: false,
    deadTotal: 0, soulReserve: 0, tunnelsUsed: 0, returnRoom: null,
    upper: null, lower: null, rng: null, explored: new Set(),
    story: null,
  });
  setRunSeed(seed);
  if (typeof document !== 'undefined' && document.body && document.body.dataset) document.body.dataset.layer = 'mid';
  genMap(classic);
  spawnEnemies();
  if (typeof ucamReset === 'function') ucamReset();   // 用户视角回正（上/下层）
  armyShown = null;
  unitShown = null;
  S.selected = room(S.spawn.x, S.spawn.y);
  room(S.spawn.x, S.spawn.y).visited = true;   // 出生房不触发途中事件
  if (typeof storyReset === 'function') storyReset();
  if (typeof buildActionPanel === 'function') buildActionPanel();
  if (typeof mapTip === 'function') mapTip(null);
}

/* ---------------- 键盘 / 滑动移动 ----------------
 * 方向键/WASD 或地图滑动：中层走格子（大房间内部免费走位；撞墙=晃动+提示，
 * 600ms 内同向再按=破墙；按住连走只走不破）。上/下层按"屏幕方向上最近的
 * 可交互目标"转发给该层点击逻辑（引渡/选岛等判定全复用）。空格=结束这一天，
 * Q=破墙模式、E=建墙模式（中层）。event.repeat（按住）不参与破墙。 */
const KEY_DIRS = {
  ArrowUp: 'n', KeyW: 'n', ArrowDown: 's', KeyS: 's',
  ArrowLeft: 'w', KeyA: 'w', ArrowRight: 'e', KeyD: 'e',
};
const KEY_DIRV = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
let bumpArm = null;            // { dir, t } 撞墙待命：600ms 内同向再按 = 破墙
const bumpLogAt = {};          // 各方向撞墙日志节流（2 秒）
let lastKeyMove = 0;           // 连走节流
const KEY_MOVE_GAP = 170;

function keyBumpLog(dir, msg) {
  const now = Date.now();
  if (bumpLogAt[dir] && now - bumpLogAt[dir] < 2000) return;
  bumpLogAt[dir] = now;
  log(msg);
}

function keyMove(dir, isRepeat) {
  if (S.over) return;
  if (S.layer === 'upper' || S.layer === 'lower') { keyMoveGraph(dir); return; }
  if (S.pendingCell === 'relay' && relayPreview) {
    const cells = relayPreview.cells;
    const [dx, dy] = KEY_DIRV[dir];
    const i = cells.indexOf(S.midKeyTarget);
    S.midKeyTarget = cells[i < 0 ? 0 : (i + dx + dy + cells.length) % cells.length];
    render(); return;
  }
  if (S.layer !== 'mid') return;
  const now = Date.now();
  if (now - lastKeyMove < KEY_MOVE_GAP) return;
  lastKeyMove = now;
  const p = S.player;
  const [dx, dy] = KEY_DIRV[dir];
  // 教学引导：与鼠标点击同一闸门（目标格之外的移动/破墙一律拦截）
  if (typeof scenGateCell === 'function' && scenActive && !scenActive.finished) {
    const tx0 = p.x + dx, ty0 = p.y + dy;
    if (!inMap(tx0, ty0) || !scenGateCell(tx0, ty0)) return;
  }
  // 破墙/建墙模式激活中：方向键直接作用于该方向的边（模式即意图，单击即执行）
  if (S.pendingEdge === 'break' || S.pendingEdge === 'wall') {
    S.midKeyTarget = null;
    const tx = p.x + dx, ty = p.y + dy;
    if (!inMap(tx, ty)) { keyBumpLog(dir, '那是地图的尽头。'); return; }
    applyEdgeAction(tx, ty);
    return;
  }
  const nx = p.x + dx, ny = p.y + dy;
  if (!inMap(nx, ny)) { keyBumpLog(dir, '那是地图的尽头——无路可走。'); return; }
  // 大房间内部免费走位，与鼠标和终局自动定位共用合法路径及入房结算。
  if (playerGroup().some(c => c.x === nx && c.y === ny)) {
    S.midKeyTarget = null;
    bumpArm = null;
    moveTo(nx, ny);
    return;
  }
  if (edgeOpen(p.x, p.y, nx, ny)) {
    bumpArm = null;
    const target = room(nx, ny);
    // 空房仍即时移动；只有主动踏入敌军房时先给一次可撤销的预测。
    if (midCombatantsAt(target).length && canActivelyEnterMid(target)) {
      S.midKeyTarget = { x: nx, y: ny };
      S.selected = target;
      buildActionPanel(); render();
      return;
    }
    S.midKeyTarget = null;
    moveTo(nx, ny);
    return;
  }
  S.midKeyTarget = null;
  // 撞墙：晃动 + 提示；600ms 内同向再按（非按住连发）= 破墙
  pushWallAnim(p.x, p.y, nx, ny, 'wall-bump', 240);
  if (typeof sfx === 'function') sfx('wall-bump', 0, 0.36);
  if (bumpArm && bumpArm.dir === dir && now - bumpArm.t < 600 && !isRepeat) {
    bumpArm = null;
    if (S.ap < 1) { log('行动点不足，无法破墙。', 'bad'); noApFx(); return; }
    S.pendingEdge = 'break';
    applyEdgeAction(nx, ny);   // 含金墙两锤/合并/危房坍塌等全部既有结算
    return;
  }
  bumpArm = { dir, t: now };
  keyBumpLog(dir, S.goldWalls[edgeKey(p.x, p.y, nx, ny)]
    ? '金城墙挡路——普通金墙两锤，铁壁金墙三锤。再按一次同方向键开始撞击。'
    : '此方向是墙壁——再按一次同方向键破墙（1 行动点）。');
}

/* 键盘选择与鼠标悬停共享同一预测，只在确认提示里给一行结论，不额外占地图空间。 */
function graphSelectionForecast(layer, id) {
  if (layer === 'mid' && id) {
    const target = inMap(id.x, id.y) ? room(id.x, id.y) : null;
    const foes = target ? midCombatantsAt(target) : [];
    if (!foes.length) return '';
    const seq = previewBattleSequence(foes, { layer: 'mid', room: masterRoom(target) });
    return seq.won
      ? ` · 预计${seq.rounds.length > 1 ? `连胜${seq.rounds.length}战` : '胜利'} · 阵亡约${seq.casualties} · 战后约${seq.afterHeadcount}人`
      : ` · 预计${seq.rounds.length > 1 ? `第${seq.rounds.length}战` : ''}战败`;
  }
  if (layer === 'upper' && S.upper) {
    const foes = skyEnemiesAt(id);
    if (!foes.length) return '';
    const seq = previewBattleSequence(foes, { layer: 'upper', siegeK: skyAlertPower() });
    return seq.won ? ` · 遇敌预计胜（连战 ${seq.rounds.length} 场）` : ` · 遇敌预计在第 ${seq.rounds.length} 场战败`;
  }
  if (layer === 'lower' && S.lower) {
    const p = lowerPlat(id);
    if (!p) return '';
    const rb = S.lower.rebels.filter(r => r.plat === id).reduce((sum, r) => sum + r.size, 0);
    if (rb) return previewSoulBattle(rb, false).won ? ' · 叛军预计可胜' : ' · 叛军预计战败';
    if (p.tribe > 0) return previewSoulBattle(p.tribe, !!p.injected, p.tribeKind).won ? ' · 部落预计可胜' : ' · 部落预计战败';
    if (p.echo) return previewSoulBattle(ABYSS.ECHO_SIZE, false).won ? ' · 试炼预计可胜' : ' · 试炼预计战败';
  }
  return '';
}

/* 上/下层：方向键 = 屏幕方向上最近的可交互岛/平台（±60° 容差，越正越近优先） */
function keyMoveGraph(dir) {
  const now = Date.now();
  if (now - lastKeyMove < KEY_MOVE_GAP) return;
  lastKeyMove = now;
  if (S.layer === 'upper' && S.upper && S.upper.pushSel !== null) {
    S.upper.pushDir = { n: 'pi-n', e: 'pi-e', s: 'pi-s', w: 'pi-w' }[dir];
    buildActionPanel(); render();
    return;
  }
  const [dx, dy] = KEY_DIRV[dir];
  let origin = null, cands = [];
  if (S.layer === 'upper' && S.upper) {
    origin = skyIsl(S.upper.playerIsl);
    cands = S.upper.islands.filter(i => i.id !== S.upper.playerIsl);
  } else if (S.layer === 'lower' && S.lower) {
    origin = lowerPlat(S.lower.plat);
    cands = S.lower.platforms.filter(q => q.id !== S.lower.plat);
    if (S.pendingCell === 'space-build') cands = cands.filter(q =>
      platDist(origin, q) <= spaceRange() && !lowerConnected(S.lower.plat, q.id));
    if (S.pendingCell === 'space-fold') cands = cands.filter(q => platDist(origin, q) >= ABYSS.FOLD_MIN_DIST);
    if (S.pendingCell === 'space-move' && S.spaceSel && S.spaceSel.plat === null)
      cands = [origin, ...cands.filter(q => platDist(origin, q) <= spaceRange())];
  }
  if (!origin || typeof proj !== 'function') return;
  const [ox, oy] = proj(origin.x, origin.y);
  let best = null, bestScore = Infinity;
  for (const c of cands) {
    const [cx, cy] = proj(c.x, c.y);
    const vx = cx - ox, vy = cy - oy;
    const len = Math.hypot(vx, vy);
    if (len < 1) continue;
    const dot = (vx * dx + vy * dy) / len;   // 屏幕 y 向下，与 KEY_DIRV 同向
    if (dot < 0.5) continue;
    const score = len / dot;
    if (score < bestScore) { bestScore = score; best = c; }
  }
  if (!best) { log('那个方向没有可去之处。'); return; }
  if (S.layer === 'upper') {
    S.upper.keyTarget = best.id;
    S.upper.hoverIsl = best.id;
  } else {
    S.lower.keyTarget = best.id;
    S.lower.hoverPlat = best.id;
    if (S.pendingCell === 'space-build') { S.lower.hoverBuild = best.id; S.spaceSel.edge = best.id; }
    if (S.pendingCell === 'space-fold') { S.lower.hoverFold = best.id; S.spaceSel.edge = best.id; }
  }
  buildActionPanel(); render();
}

function confirmGraphSelection() {
  if (S.layer === 'mid' && S.midKeyTarget) {
    const t = S.midKeyTarget;
    S.midKeyTarget = null;
    S.selected = room(S.player.x, S.player.y);
    if (!inMap(t.x, t.y)) { buildActionPanel(); render(); return false; }
    if (S.pendingCell === 'relay') onCellClick(t.x, t.y);
    else moveTo(t.x, t.y);
    return true;
  }
  if (S.layer === 'upper' && S.upper) {
    const U = S.upper;
    if (U.pushSel !== null && U.pushDir) { upperAction(U.pushDir); return true; }
    if (U.keyTarget !== null && U.keyTarget !== undefined) {
      const id = U.keyTarget; U.keyTarget = null; skyMove(id); return true;
    }
  }
  if (S.layer === 'lower' && S.lower) {
    const L = S.lower, pc = S.pendingCell;
    if (pc === 'space-build' && S.spaceSel && S.spaceSel.edge != null) { spaceBuildDo(S.spaceSel.edge); return true; }
    if (pc === 'space-fold' && S.spaceSel && S.spaceSel.edge != null) { spaceFoldDo(S.spaceSel.edge); return true; }
    if (pc === 'space-move' && S.spaceSel && S.spaceSel.plat !== null && S.spaceSel.pos) {
      spaceMoveDo(S.spaceSel.plat, S.spaceSel.pos[0], S.spaceSel.pos[1]); return true;
    }
    if (pc === 'space-move' && S.spaceSel && S.spaceSel.plat === null && L.keyTarget != null) {
      const q = lowerPlat(L.keyTarget), cur = lowerPlat(L.plat);
      if (q && (q.id === L.plat || platDist(cur, q) <= spaceRange())) {
        S.spaceSel.plat = q.id; L.hoverPos = spaceMoveSnap(q.id, 'n'); S.spaceSel.pos = null;
        log(`已选平台 #${q.id}；用方向键选择落点，Enter 确认。`); buildActionPanel(); render(); return true;
      }
    }
    if (L.keyTarget !== null && L.keyTarget !== undefined) {
      const id = L.keyTarget, q = lowerPlat(id); L.keyTarget = null;
      if (q) { const [x, y] = proj(q.x, q.y); abyssClick(x, y); return true; }
    }
  }
  return false;
}

function cancelGraphSelection() {
  let changed = false;
  if (S.pendingCell === 'relay') { S.pendingCell = null; ucamReset(); changed = true; }
  if (S.midKeyTarget) {
    changed = true;
    S.midKeyTarget = null;
    if (S.layer === 'mid') S.selected = room(S.player.x, S.player.y);
  }
  if (S.upper) {
    changed = changed || S.upper.keyTarget != null || S.upper.pushSel != null || S.upper.pushMode;
    S.upper.keyTarget = null; S.upper.pushSel = null; S.upper.pushDir = null; S.upper.pushMode = false;
  }
  if (S.lower) {
    changed = changed || S.lower.keyTarget != null || (S.pendingCell && S.pendingCell.startsWith('space'));
    S.lower.keyTarget = null; S.lower.hoverBuild = null; S.lower.hoverFold = null; S.lower.hoverPos = null;
    if (S.pendingCell && S.pendingCell.startsWith('space')) { S.pendingCell = null; S.spaceSel = null; }
  }
  if (changed) { buildActionPanel(); render(); }
  return changed;
}

function gameKeydown(e) {
  // 输入框打字、开始界面、各类弹窗打开时不劫持按键
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  const ss = typeof document !== 'undefined' && document.getElementById
    && document.getElementById('start-screen');
  if (ss && ss.classList && !ss.classList.contains('hidden') && !ss.classList.contains('fade')) return;
  const mission = document.getElementById('mission');
  if (mission && mission.matches(':popover-open')) return;
  for (const id of ['commander-screen', 'overlay', 'help-modal', 'shop-modal', 'inv-modal', 'travel-event']) {
    const m = document.getElementById && document.getElementById(id);
    if (m && m.classList && !m.classList.contains('hidden')) return;
  }
  const dir = KEY_DIRS[e.code];
  if (dir) {
    e.preventDefault();
    if (S.layer === 'lower' && S.pendingCell === 'space-move' && S.spaceSel && S.spaceSel.plat !== null) {
      S.lower.hoverPos = spaceMoveSnap(S.spaceSel.plat, dir);
      S.spaceSel.pos = S.lower.hoverPos;
      buildActionPanel(); render(); return;
    }
    keyMove(dir, !!e.repeat);
    return;
  }
  if (e.code === 'Enter' && (S.layer === 'mid' || S.layer === 'upper' || S.layer === 'lower')) {
    e.preventDefault(); confirmGraphSelection(); return;
  }
  if (e.code === 'Escape' && (S.layer === 'mid' || S.layer === 'upper' || S.layer === 'lower')) {
    e.preventDefault(); cancelGraphSelection(); return;
  }
  if (e.code === 'Space') { e.preventDefault(); if (!S.over) endDay(); return; }
  if (S.layer === 'mid' && (e.code === 'KeyQ' || e.code === 'KeyE')) {
    e.preventDefault();
    doAction(e.code === 'KeyQ' ? 'break-wall' : 'build-wall');
  }
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('keydown', gameKeydown);
}

/* 主页静态按钮统一用监听器绑定，页面无需保留 onclick 属性，从而可启用严格 script-src CSP。 */
function setupStaticUiButtons() {
  const bind = (id, action) => {
    const button = document.getElementById(id);
    if (!button || button.dataset.bound === '1') return;
    button.dataset.bound = '1';
    button.addEventListener('click', action);
  };
  bind('btn-skiptut', () => { if (typeof tutTopSkip === 'function') tutTopSkip(); });
  bind('army-detail', (e) => {
    const button = e.currentTarget;
    button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
  });
  bind('btn-inv', () => { if (typeof openInventory === 'function') openInventory(); });
  bind('btn-sound', () => { if (typeof toggleSfx === 'function') toggleSfx(); });
  bind('btn-help', () => { if (typeof openHelp === 'function') openHelp(); });
  bind('btn-restart', () => { if (typeof location !== 'undefined') location.reload(); });
}

function init() {
  setRunSeed();
  genMap();
  spawnEnemies();
  armyShown = null;   // 新开局：兵力动画基准重置
  unitShown = null;
  setupCanvas();
  setupMobileLayout();
  setupMobileDpad();
  setupLogPanel();
  setupStaticUiButtons();
  S.selected = room(S.spawn.x, S.spawn.y);
  room(S.spawn.x, S.spawn.y).visited = true;   // 出生房不触发途中事件
  buildActionPanel();
  $('#btn-endday').addEventListener('click', endDay);
  const startBtn = $('#btn-start');
  if (startBtn && startBtn.addEventListener) {
    startBtn.addEventListener('click', () => {
      const ss = $('#start-screen');
      showCommanderScreen();   // 先亮出主帅选择（z-index 低于开始界面），淡出时直接露出它而非游戏画面
      if (ss && ss.classList) ss.classList.add('fade');
      setTimeout(() => {
        if (ss && ss.classList) ss.classList.add('hidden');
      }, 500);
    });
  }
  log('—— 第 1 天 ——', 'day');
  log(`你（太子）率残部退入中层「大地之殇」，在 (${S.spawn.x},${S.spawn.y}) 落脚。敌方大本营位于 (${S.basePos.x},${S.basePos.y})，追兵已至。`);
  log('相邻移动消耗 1 行动点。裂缝上行，甬道下潜。');
  // 调试入口：#upper / #lower 直接进入对应层（等三层脚本全部加载完）
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('load', () => {
      if (location.hash === '#upper' || location.hash === '#lower') {
        const ss = $('#start-screen');
        if (ss && ss.classList) ss.classList.add('hidden');   // 调试入口跳过开始界面
        if (!S.commander) S.commander = 'yan';                // 调试默认主帅
      }
      if (location.hash === '#upper' && typeof genUpper === 'function') { S.ap = 99; gotoUpper('crack', 1); render(); }
      if (location.hash === '#lower' && typeof genLower === 'function') { S.deadTotal = 40; enterAbyss(); render(); }
    });
  }
  render();
}
init();

/* ---------------- 原型简化说明（中层） ----------------
 * 1. 战斗：兵种战力(剑客3/盾兵2/龙骑4/投弹3.5 + 训练加成) vs 敌军×2.5，伤亡按比例；
 *    克制环(剑→投→盾→骑→剑)克×1.5/被克×0.7；狭窄房间按容量比例限制双方参战兵力，
 *    且远程兵种（龙骑士/投弹手/远程敌军）在狭窄战场战力 ×0.5。
 * 2. 房间状态：生命只影响容量/参战比例等数值与腐烂贴花（完好/磨损/破损/危房四档），
 *    不改变几何；合并时生命按面积加权平均。
 * 3. 破墙=主动合并：两房融合为大房间（吸收方=玩家所在房），全组共用主房生命/容量
 *    （75×生命%×格数，大房间适合大会战）；合并组内部造墙=分房（沿格界劈开，生命密度不变）。
 *    生命过低被迫合并=永久废墟：被并方成为开放通道不再重建；
 *    坍塌的空地块 2 天后重建（生命 60，恢复原墙型）。合并组损伤共担、整体坍塌。
 * 4. 中央隔断（横/纵）定向阻挡敌军穿行，我方不受影响。
 * 5. 中层裂缝按级别可带 40%/60%/80% 兵力，上行后入口闭合；回中层不收税。
 * 6. 重回中层敌军刷新 ×1.2^n（上限 ×1.44）；上层改由单次停留警戒控制压力。
 * 7. 玩家在上层日结时同步推进地面世界；返回中层不重复补日。下层独立计日，返程结算本趟外界天数。
 * 8. 超载驻扎不立即遣散，改为每日按超编人数损耗房间生命（遣散换点保留为主动行动）。
 */
