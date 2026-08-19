/* ---------------- 教学演练（强制引导的教学场景） ----------------
 * 结构：开篇讲三界认知 → 逐课强制引导体验各层操作 → 收官课亲历三层闭环。
 * 强制引导：每一步只放行当前目标（按钮金色脉冲描边 / 地图目标闪烁 + 👆），
 * 其余操作一律拦截并提示"先完成当前教学目标"。
 * 进度 localStorage 记忆；勾选首页引导后点「开始突围」自动连播，结课接正片。
 * 依赖：游戏动作处的 tutorialEvent(id) 钩子 + doAction/endDay/点击分发处的闸门钩子。 */

const SCEN_KEY = 'lr_scen_v2';   // 课程大纲变更即升版本：旧完成记录不跳过新课
const SCEN = [
  { id: 'world', name: '开篇 · 三个世界', layer: 'mid', steps: [],
    intro: '<b>中层 · 大地之殇</b>——你的主场：80 个木盒房间，养兵、躲避追兵、最终突围。<br><br>' +
      '<b>上层 · 天空之城</b>——浮岛与摆渡人：用失落币雇佣特异兵种（龙骑士 / 投弹手），推岛甩尾。<br><br>' +
      '<b>下层 · 地底深渊</b>——你战死的兵聚成怨魂军团：练强了带回地面，就是翻盘的资本。<br><br>' +
      '三层一个环：<b>损失下沉，力量上浮</b>。接下来逐课带你上手。' },
  { id: 'mid-1', name: '第一课 · 行军与追兵', layer: 'mid',
    intro: '在中层，一切从移动开始。跟着闪烁指引走：<b>移动一步</b>，<b>结束这一天</b>看追兵逼近——最后带你<b>迎击一支追兵</b>，学会交战。',
    setup() {},
    steps: [
      { t: '点击闪烁的相邻房间，移动一步', gate: { kind: 'move' }, ev: 'move' },
      { t: '认识左侧的「当前目标」面板', gate: { kind: 'info', sel: '#goal-panel' }, info: true,
        enter() { S.goalPanelDemo = true; if (typeof scenGoalTick === 'function') scenGoalTick(); },
        why: '左侧这个「<b>当前目标</b>」面板会随局势实时告诉你下一步该干嘛（有 ➤ 时地图上还有金色箭头指路）——教学毕业后它一直在，跟着它走就不会迷路。现在记住它的位置就好。' },
      { t: '点「结束这一天」，观察追兵逼近', gate: { kind: 'action', acts: ['endday'] }, ev: 'endday',
        enter() { S.goalPanelDemo = false; if (typeof scenGoalTick === 'function') scenGoalTick(); },
        why: '「结束这一天」：结算今日，追兵随即向你逼近一步。行动点用完就靠它。' },
      { t: '追兵就堵在闪烁的那一间——点它，迎上去正面打一仗！', gate: { kind: 'cell' }, ev: 'battle-win',
        why: '交战规则：你的战力（各兵种人数 × 战力）≥ 敌军（数量 ×2.5）即胜。赢也要付伤亡——兵力是你最贵的血条，别打没必要的仗。',
        enter() {
          S.ap = Math.max(S.ap, 2);
          const p = S.player;
          for (const [, [dx, dy]] of Object.entries(DIRS)) {
            const nx = p.x + dx, ny = p.y + dy;
            if (inMap(nx, ny) && !room(nx, ny).collapsed && edgeOpen(p.x, p.y, nx, ny)) {
              // 清掉其他追兵干扰，只留这支教学队（必胜：30 兵战力 80 vs 10×2.5=25）
              S.enemies = S.enemies.filter(e => e.guard);
              S.enemies.push({ id: 900, x: nx, y: ny, size: 10, base: 10, guard: false, type: 'sword' });
              scenActive.data.target = [nx, ny];   // 指引只闪这一格：看得见敌军、知道往哪打
              return;
            }
          }
          // 兜底：被墙围死则强开一扇门再放兵
          for (const [, [dx, dy]] of Object.entries(DIRS)) {
            const nx = p.x + dx, ny = p.y + dy;
            if (inMap(nx, ny) && !room(nx, ny).collapsed) {
              setEdge(p.x, p.y, nx, ny, true);
              S.enemies = S.enemies.filter(e => e.guard);
              S.enemies.push({ id: 900, x: nx, y: ny, size: 10, base: 10, guard: false, type: 'sword' });
              scenActive.data.target = [nx, ny];
              return;
            }
          }
        } },
    ],
    outro: '追兵每天日终逼近一步——走位是最好的防御；躲不过就打：战力够就上，阵亡会记入下层兵源（后面有课讲怎么把他们领回来）。' },
  { id: 'mid-2', name: '第二课 · 练兵与招兵', layer: 'mid',
    intro: '<b>训练</b>让兵更能打、<b>招募</b>让兵更多——都有代价：磨损房子、占用容量。照指引把四个按钮都点一遍。',
    setup() {},
    steps: [
      { t: '点「训练·攻击」——全军攻击提升', gate: { kind: 'action', acts: ['train-atk'] }, ev: 'train-atk',
        why: '训练·攻击：1 行动点，全军攻击提升。代价是磨损房间 -8 生命——房越破效果越差、容量越低。',
        enter() { S.ap = Math.max(S.ap, 2); } },
      { t: '点「训练·防御」——全军防御提升', gate: { kind: 'action', acts: ['train-def'] }, ev: 'train-def',
        why: '训练·防御：同样的代价换全军防御。攻防都要练——盾兵先承伤，防御等级能救命。',
        enter() { S.ap = Math.max(S.ap, 2); } },
      { t: '点「招募剑客」——兵力 +8', gate: { kind: 'action', acts: ['recruit-sword'] }, ev: 'recruit-sword',
        why: '招募剑客：2 行动点 +8 人，受房间容量限制（顶栏 兵力/容量）。近战主力，克投弹手。',
        enter() { S.ap = Math.max(S.ap, 2); } },
      { t: '点「招募盾兵」——前排 +8', gate: { kind: 'action', acts: ['recruit-shield'] }, ev: 'recruit-shield',
        why: '招募盾兵：2 行动点 +8 人。盾兵会先替其他兵种承伤——前排厚度就是容错率。',
        enter() { S.ap = Math.max(S.ap, 2); } },
      { t: '点「休息」修补房间——注意 +6 补不回今天的消耗', gate: { kind: 'action', acts: ['rest'] }, ev: 'rest',
        why: '休息：1 行动点，房间生命 +6。刻意补不回训练的 -8——休息是维修工具，不是生活方式。',
        enter() { S.ap = Math.max(S.ap, 2); } },
      { t: '点「结束这一天」', gate: { kind: 'action', acts: ['endday'] }, ev: 'endday' },
    ],
    outro: '练强、招满、修好房——但记住：房间生命 = 容量 = 训练效果，别把一间房当永远的家。' },
  { id: 'mid-3', name: '第三课 · 破墙扩容', layer: 'mid',
    intro: '这间破房<b>住不下你的军队了</b>（顶栏兵力变红）。先试着点相邻房间（会被拦下），再破墙合并解困。',
    setup() {
      S.player.sword = 40; S.player.shield = 10;
      const p = S.player, r = room(p.x, p.y);
      masterRoom(r).life = 50;   // 容量 37 < 50：当前房也住不下
      for (const [d, [dx, dy]] of Object.entries(DIRS)) {
        const nx = p.x + dx, ny = p.y + dy;
        if (inMap(nx, ny) && !room(nx, ny).collapsed) masterRoom(room(nx, ny)).life = 60;   // 容量 45 < 50：也拦
      }
    },
    steps: [
      { t: '试着点相邻的小房间——军队住不进去（容量不足）', gate: { kind: 'cell-any-adj' }, ev: 'cap' },
      { t: '点「破坏墙壁」，再点闪烁的邻房——两房合一，住下了', gate: { kind: 'break' }, ev: 'break',
        why: '破坏墙壁：1 行动点，两房融合为大房间（容量大增），还捡 10 木材——但也给追兵开了路。' },
    ],
    outro: '破墙 = 两房合一、容量大增，但也给追兵开了路——朝哪破是决策。' },
  { id: 'mid-4', name: '第四课 · 封门与分房', layer: 'mid',
    intro: '你正站在一间大房间里。点「建造墙壁」后：点<b>金色虚线</b>（房间边缘的门洞）= 封门挡追兵；点<b>红色虚线缝</b>（房间正中）= 一分为二。各试一次。',
    setup() {
      S.wood = Math.max(S.wood, 15);
      const p = S.player, a = room(p.x, p.y);
      const opts = Object.entries(DIRS)
        .map(([d, [dx, dy]]) => ({ nx: a.x + dx, ny: a.y + dy }))
        .filter(o => inMap(o.nx, o.ny) && !room(o.nx, o.ny).collapsed);
      const o1 = opts[0], b = room(o1.nx, o1.ny);
      setEdge(a.x, a.y, b.x, b.y, true);
      b.mergedInto = { x: a.x, y: a.y };
      a.area = 2; a.life = 80;
      const o2 = opts[1] || opts[0];
      setEdge(a.x, a.y, o2.nx, o2.ny, true);
    },
    steps: [
      { t: '点「建造墙壁」，点金色虚线——封住一个门洞', gate: { kind: 'seal' }, ev: 'build-seal',
        why: '建造墙壁：1 行动点 + 5 木材。点房间边缘的金色虚线 = 封门——追兵此路不通。' },
      { t: '再点「建造墙壁」，点红色虚线缝——把大房间一分为二', gate: { kind: 'split' }, ev: 'build-split',
        why: '点大房间正中的红色虚线缝 = 分房：一分为二，但两侧各 -10 生命、容量骤减。是手术，别乱隔。' },
    ],
    outro: '封门是防御，分房是手术——分房两侧各 -10 生命、容量骤减，别乱隔。' },
  { id: 'mid-5', name: '第五课 · 非常规手段（认知）', layer: 'mid',
    intro: '这一课不用动手——认识四个非常规按钮的作用和代价。金手指会逐个指给你看，点「明白了」继续。',
    setup() {},
    steps: [
      { t: '认识「使用炸弹」', gate: { kind: 'info', act: 'use-bomb' }, info: true,
        why: '炸弹：1 行动点把 2 格内一间房炸成<b>永久焦土</b>——房内敌军活埋，但地图永远少一块、谁也走不了。挖宝或商店获得。大本营炸不塌，但能炸掉 10 驻军（下限 30）——围城消耗用。' },
      { t: '认识「远程打击」', gate: { kind: 'info', act: 'strike' }, info: true,
        why: '远程打击：拥有龙骑士/投弹手后可用（上层金岛招募，或下层部落兵带回），1 行动点打击 2 格内的敌军，<b>不受还击</b>。没有远程兵种时按钮隐藏。' },
      { t: '认识「结营扎寨」', gate: { kind: 'info', act: 'camp' }, info: true,
        why: '结营扎寨：1 行动点在当前房扎营——追兵路过要先花一天破营。逃命时的减速带。' },
      { t: '认识「遣散换点」', gate: { kind: 'info', act: 'disband' }, info: true,
        why: '遣散换点：超编时的泄洪口——把住不下的兵换成行动点。只有超编时才能用，别当常规手段。' },
      { t: '认识「撤退」', gate: { kind: 'info', act: 'retreat' }, info: true,
        why: '撤退：第 25 天出现撤退点后，站上去点这里 = <b>全身而退</b>（普通结局）。另一条路是直取大本营。' },
    ],
    outro: '非常规手段都见过面了——用不用、什么时候用，是你的自由。' },
  { id: 'mid-6', name: '第六课 · 顶栏与信息', layer: 'mid',
    intro: '不动手的一课——认识顶栏每个信息位。金手指会逐个指给你看，点「明白了」继续。',
    setup() {},
    steps: [
      { t: '认识「天数」', gate: { kind: 'info', sel: '#st-day' }, info: true,
        why: '天数：中层最多拖到第 25 天——那天撤退点出现；第 32 天起追兵还会加速（天罗地网）。' },
      { t: '认识「行动点」', gate: { kind: 'info', sel: '#st-ap' }, info: true,
        why: '行动点（●○）：每天 3 点，做什么都花。这是你每天最稀缺的资源。' },
      { t: '认识「木材 · 炸弹 · 失落币」', gate: { kind: 'info', sel: '#st-wood' }, info: true,
        why: '木材造墙购物（破墙/挖宝获得，也能与失落币双向汇兑），炸弹来自挖宝或商店，失落币三层通用（上层主产出）。' },
      { t: '认识「兵力/容量」', gate: { kind: 'info', sel: '#st-army' }, info: true,
        why: '兵力/容量：X/Y——Y 是你所在房间能住的上限（75 × 生命% × 格数）。<b>变红 = 超编</b>，每晚逃散 + 压塌房间。' },
      { t: '认识「小地图」', gate: { kind: 'info', sel: '#minimap' }, info: true,
        why: '小地图：蓝点是你，红点是追兵，红框是大本营。走位前先瞟一眼追兵位置。' },
      { t: '认识「战场手册」', gate: { kind: 'info', sel: '#btn-help' }, info: true,
        why: '「？」战场手册：按所在层过滤的规则书——忘了就查，还能重置新手教程。' },
    ],
    outro: '信息位都认全了——兵力/容量和小地图，是你每天看得最多的两个。' },
  { id: 'upper-1', name: '第七课 · 引渡、推岛与摆渡人', layer: 'upper',
    intro: '上层·天空之城是<b>特异兵种（龙骑士/投弹手）的唯一来源</b>。跟着指引体验：引渡、推岛甩尾，以及上层的战略资源——<b>摆渡人</b>。',
    setup() { gotoUpper('crack', 3); S.player.sword = 20; S.player.shield = 10; S.player.dragoon = 0; S.player.bomber = 0; S.gold += 10;
      // 教学演示：保证近旁免费引渡圈内有一座天恩岛
      const U = S.upper, cur = skyIsl(U.playerIsl);
      const near = U.islands.filter(i => i.id !== U.playerIsl && i.ferry === 'alive' && !i.boon)
        .sort((a, b) => skyDist(cur, a) - skyDist(cur, b));
      if (near[0]) {
        near[0].boon = 'supply';
        const d = skyDist(cur, near[0]);
        if (d > SKY.FREE_DIST * 0.9) {
          const k = SKY.FREE_DIST * 0.8 / d;
          near[0].x = cur.x + (near[0].x - cur.x) * k;
          near[0].y = cur.y + (near[0].y - cur.y) * k;
        }
      }
    },
    steps: [
      { t: '点一座闪烁的浮岛——引渡过去（近程免费）', gate: { kind: 'ferry' }, ev: 'ferry',
        why: '引渡：岛与岛之间没有桥，全靠每座岛的<b>摆渡人</b>撑船摆渡——近程免费，远程 1~3 行动点。' },
      { t: '引渡到闪烁的天恩岛（菱形标记的那座）', gate: { kind: 'ferry-boon' }, ev: 'ferry',
        why: '天恩岛：少数浮岛藏有一次性「<b>天恩</b>」——跨层支援：轰雷劈中层追兵、藏宝图标记资源、英灵/圣辉助你下渊……' },
      { t: '点「领取天恩」——收下它', gate: { kind: 'action', acts: ['claim-boon'] }, ev: 'boon',
        why: '天恩领取即生效，一岛一次。其他岛屿也各藏机缘——<b>把鼠标悬停在岛上就能看到底细</b>，剩下的留给你自己探索。' },
      { t: '点「推送小岛」，再点闪烁的敌军小岛，选个方向把它推远——追兵随岛一起被带走', gate: { kind: 'action', acts: ['isle-push'] }, ev: 'push',
        why: '推送小岛：1 行动点，把 6 格内一座岛推远——岛动追兵也动，这是真实甩尾。' },
      { t: '点「屠戮摆渡人」——杀死本岛摆渡人：岛被锚定，追兵无法经此引渡（注意你也暂时离不开）', gate: { kind: 'action', acts: ['slay'] }, ev: 'slay',
        why: '屠戮摆渡人：1 行动点杀死本岛摆渡人。没人撑船，岛就<b>锚定瘫痪</b>——追兵无法经此引渡追杀你，但你自己的引渡也被堵死（2 天后才会重新培养出新摆渡人）。' },
      { t: '点「雇佣摆渡人」（5 失落币）——摆渡人立即回归，航线重开。摆渡人的死活 = 岛的生死', gate: { kind: 'action', acts: ['hire'] }, ev: 'hire',
        why: '雇佣摆渡人：5 失落币。<b>刚被杀死的摆渡人立即复活上岗</b>，不用干等 2 天——刚才的锚定就此解除；如果他健在，则换来下次引渡免费。摆渡人的死活 = 岛的生死。' },
      { t: '认识「扩充特异兵」', gate: { kind: 'info', act: 'expand' }, info: true,
        why: '扩充特异兵：金色岛专属，3 失落币/人——龙骑士/投弹手的唯一来源，每岛限 5 人。' },
      { t: '认识「收服摆渡人」', gate: { kind: 'info', act: 'assimilate' }, info: true,
        why: '收服摆渡人：5 失落币换 3 次免费引渡 + 敌军停滞 2 天；本岛摆渡人从此是你的人——不再被猎杀，每日进贡 2 币。被咬死时的脱身术 + 长线投资。' },
      { t: '认识顶栏「失落币」', gate: { kind: 'info', sel: '#st-wood' }, info: true,
        why: '顶栏「失落币」：三层统一货币——上层挣（矿藏/缴获/进贡），中层商店与木材双向汇兑（4 币 = 12 木，12 木 = 3 币），雇特异兵、摆渡人都靠它。' },
      { t: '认识顶栏「兵力」', gate: { kind: 'info', sel: '#st-army' }, info: true,
        why: '顶栏「兵力」：特异兵种是质变——龙骑士远程点杀、投弹手范围轰炸，金岛各招几个试试。' },
    ],
    outro: '推岛甩尾、杀摆渡人断路、雇摆渡人开路——上层每条航线都是筹码。' },
  { id: 'lower-1', name: '第八课 · 怨气与空间波动', layer: 'lower',
    intro: '下层·深渊：你战死的兵在这里聚成<b>怨魂军团</b>——征服部落壮大它，带回地面就是翻盘的资本。但深渊最多只停 <b>12 天</b>，而且<b>怨气越高，能带走的越少</b>。跟着指引走一遍就懂了。',
    setup() { enterAbyss(); S.lower.explorePts = 3; },
    steps: [
      { t: '点一个闪烁的相连平台——移动过去', gate: { kind: 'lmove' }, ev: 'lmove' },
      { t: '先看顶栏「怨气」', gate: { kind: 'info', sel: '#st-rage' }, info: true,
        why: '<b>怨气档位决定波动的形态</b>：<40 筑路、40~70 徙台、≥70 交汇。现在 35%——筑路档（教学局已调好）。' },
      { t: '怨气 <40 是筑路档：点「空间构筑」，再点闪烁的平台——修一条新通道', gate: { kind: 'space-op' }, ev: 'space-build',
        why: '波动·筑路（怨气 <40）：1 行动点，在两个平台间修一条新通道。',
        enter() { S.lower.rage = 35; S.lower.explorePts = 3; S.ap = Math.max(S.ap, 5); } },
      { t: '怨气 40~70 是徙台档：点「空间构筑」，先点你的平台，再点闪烁的落点——连台带军搬过去', gate: { kind: 'space-op' }, ev: 'space-move',
        why: '波动·徙台（怨气 40~70）：2 行动点，移动整座平台——你的平台会带军团一起搬。太近的台会自动接驳，太远的旧通道会绷断。',
        enter() { S.lower.rage = 50; S.lower.explorePts = 3; S.ap = Math.max(S.ap, 5); } },
      { t: '怨气 ≥70 是交汇档：点「空间构筑」，依次点两条闪烁的通道——交汇处生成新平台', gate: { kind: 'space-op' }, ev: 'space-cross',
        why: '波动·交汇（怨气 ≥70）：3 行动点，两条通道交汇处生成新平台并四向接通。',
        enter() {
          S.lower.rage = 75; S.lower.explorePts = 3; S.ap = Math.max(S.ap, 5);
          // 教学局兜底：前面拉断太多的话通道可能不足两条，补建一条保证可操作
          const L = S.lower;
          if (L.edges.filter(e => !e.broken).length >= 2) return;
          outer:
          for (const a of L.platforms) for (const b of L.platforms) {
            if (a.id >= b.id || lowerConnected(a.id, b.id)) continue;
            L.edges.push({ a: a.id, b: b.id, broken: false, built: true });
            break outer;
          }
        } },
      { t: '怨气顶到 90%——点「结束这一天」，看你的兵倒戈成叛军', gate: { kind: 'action', acts: ['endday'] }, ev: 'rebel',
        why: '怨气 ≥60% 起，每日都有怨魂倒戈成叛军（60/70/80/90% = 5%/10%/20%/50% 概率）——它们抢走你的兵、每日壮大、还会反过来围剿你。压怨气不只是为了多带兵走，也是为了不养虎为患。',
        enter() { S.lower.rage = 90; S.lower.army = Math.max(S.lower.army, 40); } },
      { t: '跟着闪烁指引走向叛军（可能要走多步）——撞上并战胜它，然后招安或镇压', gate: { kind: 'lmove' }, ev: 'amnesty',
        why: '叛军是你倒戈的怨魂。战胜后二选一：<b>招安</b>（半数归队、怨气 +5）或<b>镇压</b>（魂核消散、怨气 -5）——叛军每天还在壮大，什么时候动手是博弈。',
        enter() {
          const L = S.lower;
          // 上一步倒戈出来的叛军正好用；不清场
          L.army = Math.max(L.army, 40);   // 保证必胜（40×2.2 vs 10×2.5）
          L.rage = 45;
          if (L.rebels.length) return;   // 已有倒戈叛军，直接用
          // 概率落空则补一支：放在与当前平台相连的邻台上，保证一步能撞上
          const nb = L.edges.filter(e => !e.broken && (e.a === L.plat || e.b === L.plat))
            .map(e => (e.a === L.plat ? e.b : e.a))[0];
          const host = nb !== undefined ? nb : L.plat;
          L.rebels.push({ id: ++L.rebelSeq, plat: host, size: 10 });
        } },
      { t: '认识「唤魂」', gate: { kind: 'info', act: 'summon' }, info: true,
        why: '唤魂：1 行动点 +8 怨气，换 6 名怨魂归附——怨气换兵力的直接买卖。' },
      { t: '认识「注怨入敌」', gate: { kind: 'info', act: 'inject' }, info: true,
        why: '注怨入敌：把 15 点怨气注给部落，征服时它战力 ×0.6（每趟限 3 次）——先削弱再动手。' },
      { t: '认识「遣散怨魂」', gate: { kind: 'info', act: 'abandon' }, info: true,
        why: '遣散怨魂：弃 10 名怨魂，怨气 +8，换 1 统帅技能点（每趟限 1 次）。' },
      { t: '认识「台地休整」', gate: { kind: 'info', act: 'rest' }, info: true,
        why: '台地休整：1 行动点，怨气 -6——只在空平台（无部落、无宝藏）可用，每台一次。空台 = 深渊里的喘息之地 + 空间构筑的原材料，想多休整就得多探新台。' },
      { t: '认识顶栏「怨魂/部落兵」', gate: { kind: 'info', sel: '#st-army' }, info: true,
        why: '顶栏「怨魂/部落兵」：怨魂是你的军团（战力=数量×系数）；部落兵回地面按 5:3:1:1 整编成四兵种。' },
      { t: '认识顶栏「怨气」', gate: { kind: 'info', sel: '#st-rage' }, info: true,
        why: '顶栏「怨气%」：每日 +2 侵蚀。≥70 怨魂狂暴但也催生叛军；回地面时越低，带出的兵越多。' },
      { t: '认识顶栏「深渊天数」', gate: { kind: 'info', sel: '#st-day' }, info: true,
        why: '顶栏「深渊第 X/12 天」：深渊时间独立——出来时地面已流逝更多天，别贪。' },
    ],
    outro: '怨气档位 = 改造方式：低筑路、中徙台、高交汇。地图是你的武器——拉断通道也能挡住叛军。' },
  { id: 'loop', name: '第九课 · 闭环：损失下沉，力量上浮', layer: 'mid',
    intro: '昨天的遭遇战让你<b>折损了 12 名士兵</b>。他们没有消失——去深渊看看吧。这一课带你走完生死闭环：中层战死 → 下层成军 → 带回地面。',
    setup() {
      S.deadTotal = 12;
      S.enemies = [];   // 闭环课清场：防甬道旁刷追兵干扰教学动线
      S.player.sword = 20; S.player.shield = 10; S.player.dragoon = 0; S.player.bomber = 0;   // 标准开局兵力（防沿用前课的大军触发容量拦截）
      S.ap = 9;   // 教学局行动点放宽，专注体验闭环
      log('昨日的遭遇战让你折损了 12 名士兵——听说战死者会在深渊重聚。', 'bad');
      const t = S.rooms.find(r => r.tunnel && !r.collapsed);
      if (t) {
        for (const [, [dx, dy]] of Object.entries(DIRS)) {
          const nx = t.x + dx, ny = t.y + dy;
          if (inMap(nx, ny) && !room(nx, ny).collapsed) {
            S.player.x = nx; S.player.y = ny; S.selected = room(nx, ny);
            setEdge(nx, ny, t.x, t.y, true);
            scenActive.data = { target: [t.x, t.y] };
            break;
          }
        }
      }
      S.treasures.push({ key: 'ap', name: '急急如律令', quality: 'white', desc: '教学道具' });
    },
    steps: [
      { t: '走进暗黑甬道所在的房间（闪烁的那间）', gate: { kind: 'cell' }, ev: 'move' },
      { t: '点「进入暗黑甬道」——下层见', gate: { kind: 'action', acts: ['use-tunnel'] }, ev: 'lower' },
      { t: '你的 12 名战死士兵就在怨魂军团里。点闪烁的平台，去部落那里', gate: { kind: 'ltribe' }, ev: 'lmove' },
      { t: '点「献宝议价」——用一件宝藏换半数部落兵，不动刀兵', gate: { kind: 'action', acts: ['tribute'] }, ev: 'tribute' },
      { t: '点「返回地面」——部落兵将按比例整编入队', gate: { kind: 'action', acts: ['exit'] }, ev: 'exit' },
      { t: '闭环之外：上层的位置', gate: { kind: 'info' }, info: true,
        why: '上层不参与生死循环，但决定你的上限：<b>特异兵种（龙骑士/投弹手）只产于上层金岛</b>——大本营的 90 长枪驻军，光靠中层练的剑盾很难啃动。攒失落币、雇特异兵，再回来决战。' },
    ],
    outro: '战死的兵从深渊带回了特异兵种——这就是生死闭环。但甬道全局限 3 次、深渊内外时间不等价：下潜要挑时机。' },
];

var scenDone = {};   // var 而非 let：拼接测试环境下游戏初始化早于本文件执行，避免 TDZ
try { scenDone = JSON.parse((typeof localStorage !== 'undefined' ? localStorage.getItem(SCEN_KEY) : null) || '{}'); } catch (e) { scenDone = {}; }
function scenSave() {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(SCEN_KEY, JSON.stringify(scenDone)); } catch (e) {}
}

var scenActive = null;   // { def, data, done:[], stepIdx, finished }
var scenGate = null;     // 当前步骤的闸门（白名单）
var scenGuideTimer = 0;
var scenSelPrev = null;   // sel 模式上一个高亮的 DOM

/* ---------------- 闸门 ---------------- */
function scenGuidedStep() {
  if (!scenActive || scenActive.finished || !scenActive.def.steps.length) return null;
  return scenActive.def.steps[scenActive.stepIdx] || null;
}
function scenDeny() {
  const st = scenGuidedStep();
  if (st && typeof log === 'function') log('先完成当前教学目标：' + st.t.replace(/<[^>]+>/g, ''), 'bad');
}
function scenComputeGate(st) {
  const g = st.gate;
  if (g.kind === 'move') {
    const p = S.player, cells = [];
    for (const [, [dx, dy]] of Object.entries(DIRS)) {
      const nx = p.x + dx, ny = p.y + dy;
      if (!inMap(nx, ny)) continue;
      const r = room(nx, ny);
      if (r.collapsed || !edgeOpen(p.x, p.y, nx, ny)) continue;
      const m = masterRoom(r);
      if (!m.ruined && armyTotal() > roomCap(m)) continue;
      cells.push([nx, ny]);
    }
    if (!cells.length) {   // 兜底：被墙围死则强行开一扇门
      for (const [, [dx, dy]] of Object.entries(DIRS)) {
        const nx = p.x + dx, ny = p.y + dy;
        if (inMap(nx, ny) && !room(nx, ny).collapsed) { setEdge(p.x, p.y, nx, ny, true); cells.push([nx, ny]); break; }
      }
    }
    return { kind: 'move', cells };
  }
  if (g.kind === 'cell') return { kind: 'cell', cells: [scenActive.data.target] };
  if (g.kind === 'cell-any-adj') {
    const p = S.player, cells = [];
    for (const [, [dx, dy]] of Object.entries(DIRS)) {
      const nx = p.x + dx, ny = p.y + dy;
      if (inMap(nx, ny) && !room(nx, ny).collapsed && edgeOpen(p.x, p.y, nx, ny)) cells.push([nx, ny]);
    }
    return { kind: 'cell', cells };
  }
  if (g.kind === 'action') return { kind: 'action', acts: g.acts };
  if (g.kind === 'info') return { kind: 'info', act: g.act, sel: g.sel };
  if (g.kind === 'space-op') return { kind: 'space-op' };
  if (g.kind === 'break' || g.kind === 'seal' || g.kind === 'split') return { kind: g.kind };
  if (g.kind === 'ferry') {
    const U = S.upper, cur = skyIsl(U.playerIsl);
    const ids = U.islands.filter(i => i.id !== U.playerIsl && i.ferry === 'alive'
      && skyDist(cur, i) <= SKY.FREE_DIST).map(i => i.id);
    return { kind: 'ferry', ids };
  }
  if (g.kind === 'ferry-boon') {   // 近程免费圈内的天恩岛（复用 ferry 判定）
    const U = S.upper, cur = skyIsl(U.playerIsl);
    const ids = U.islands.filter(i => i.id !== U.playerIsl && i.boon && i.ferry === 'alive'
      && skyDist(cur, i) <= SKY.FREE_DIST).map(i => i.id);
    return { kind: 'ferry', ids };
  }
  if (g.kind === 'lmove') {
    const L = S.lower;
    const ids = L.edges.filter(e => !e.broken)
      .map(e => (e.a === L.plat ? e.b : e.b === L.plat ? e.a : null)).filter(x => x !== null);
    return { kind: 'lmove', ids };
  }
  if (g.kind === 'ltribe') {
    const L = S.lower;
    const cur = lowerPlat(L.plat);
    // 取最近的部落平台
    let tp = L.platforms.filter(pp => pp.tribe > 0)
      .sort((a, b) => platDist(cur, a) - platDist(cur, b))[0];
    if (!tp) {
      // 教学局兜底：本局没刷部落就指定一个（保证课程链路完整）
      tp = L.platforms.find(pp => pp.id !== L.plat);
      if (!tp) return { kind: 'lmove', ids: [] };
      tp.tribe = 10; tp.reward = 8;
    }
    // 目标太远就把部落平台挪到附近再接短通道——长距离硬接边会变成瞬移，观感穿帮
    if (platDist(cur, tp) > 3) {
      // 环形扫描找净空位（间隙不够就退而求其次取最宽处，平台密集时不至于无处可放）
      let spot = null, spotClear = -1;
      scan:
      for (const rr of [2.0, 2.4, 2.8, 3.2]) for (let k = 0; k < 24; k++) {
        const wx = cur.x + rr * Math.cos(k * Math.PI / 12), wy = cur.y + rr * Math.sin(k * Math.PI / 12);
        if (wx < 0.5 || wy < 0.5 || wx > ABYSS.W - 0.5 || wy > ABYSS.H - 0.5) continue;
        const clear = Math.min(9, ...L.platforms.filter(q => q.id !== tp.id).map(q => Math.hypot(q.x - wx, q.y - wy)));
        if (clear >= 1.25) { spot = [wx, wy]; break scan; }
        if (clear > spotClear) { spotClear = clear; spot = [wx, wy]; }
      }
      if (spot) {
        tp.x = spot[0]; tp.y = spot[1];
        // 旧通道里连向它的清掉（位置变了，原连接观感上已是废线）
        L.edges = L.edges.filter(e => e.a !== tp.id && e.b !== tp.id);
      }
    }
    if (!lowerConnected(L.plat, tp.id)) L.edges.push({ a: L.plat, b: tp.id, broken: false });
    return { kind: 'lmove', ids: [tp.id] };
  }
  return null;
}

/* 闸门检查（游戏代码调用；返回 false = 拦截） */
function scenGateAction(act) {
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) return false;   // 作用卡期间静默兜底（蒙层主拦截）
  const st = scenGuidedStep(); if (!st) return true;
  const g = scenGate; if (!g) return true;
  let allow = [];
  if (g.kind === 'action') allow = g.acts;
  else if (g.kind === 'space-op') allow = ['space'];
  else if (g.kind === 'seal' || g.kind === 'split') allow = ['build-wall'];
  else if (g.kind === 'break') allow = ['break-wall'];
  const ok = allow.includes(act)
    || ((allow.includes('push') || allow.includes('isle-push')) && act.startsWith('pi-'));
  if (!ok) scenDeny();
  return ok;
}
function scenGateCell(x, y) {
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) return false;   // 作用卡期间静默兜底（蒙层主拦截）
  const st = scenGuidedStep(); if (!st) return true;
  const g = scenGate; let ok = false;
  if (g.kind === 'move' || g.kind === 'cell') ok = g.cells.some(c => c[0] === x && c[1] === y);
  else if (g.kind === 'break' && S.pendingEdge === 'break') {
    const p = S.player;
    ok = Math.abs(x - p.x) + Math.abs(y - p.y) === 1 && inMap(x, y)
      && !room(x, y).collapsed && !room(x, y).base && !edgeOpen(p.x, p.y, x, y);
  }
  if (!ok) scenDeny();
  return ok;
}
function scenGateSeam(kind2) {
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) return false;   // 作用卡期间静默兜底（蒙层主拦截）
  const st = scenGuidedStep(); if (!st) return true;
  const g = scenGate;
  const ok = (g.kind === 'seal' && kind2 === 'seal') || (g.kind === 'split' && kind2 === 'split');
  if (!ok) scenDeny();
  return ok;
}
function scenGateIsl(id) {
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) return false;   // 作用卡期间静默兜底（蒙层主拦截）
  const st = scenGuidedStep(); if (!st) return true;
  const g = scenGate; let ok = false;
  if (g.kind === 'ferry') ok = g.ids.includes(id);
  else if (g.kind === 'action' && S.upper && S.upper.pushMode) {
    // 推岛模式：只放行合法可推目标（非本岛、摆渡人健在、6 格内）
    const U = S.upper, isl = skyIsl(id);
    ok = !!isl && id !== U.playerIsl && isl.ferry === 'alive'
      && skyDist(skyIsl(U.playerIsl), isl) <= SKY.PUSH_RANGE;
  }
  if (!ok) scenDeny();
  return ok;
}
/* 推岛教学推荐目标：优先有敌军驻扎的可推岛（推岛=推走追兵的跳板），其次最近的合法岛 */
function scenPushTarget() {
  const U = S.upper; if (!U) return null;
  const cur = skyIsl(U.playerIsl);
  const valid = U.islands.filter(i => i.id !== U.playerIsl && i.ferry === 'alive'
    && skyDist(cur, i) <= SKY.PUSH_RANGE);
  if (!valid.length) return null;
  const withEnemy = valid.filter(i => skyEnemiesAt(i.id).length > 0);
  const pool = withEnemy.length ? withEnemy : valid;
  return pool.reduce((a, b) => (skyDist(cur, a) <= skyDist(cur, b) ? a : b));
}

/* 空间波动的引导点位（按当前选择阶段给出推荐目标；只做推荐，点击自由） */
function scenEdgeMid(e) { const A = lowerPlat(e.a), B = lowerPlat(e.b); return [(A.x + B.x) / 2, (A.y + B.y) / 2]; }
/* 徙台落点推荐：优先落在某未连接平台的接驳圈（DOCK_RANGE）内——落点即自动生成新通道；
 * 同时避开过近判定（<1.2 被拒，取 1.6 左右）、不超固定圆、不越界。找不到就退为近旁空位。 */
function scenMoveSpot() {
  const L = S.lower, p = lowerPlat(S.spaceSel.plat);
  const ok = (wx, wy) => wx >= 0.5 && wy >= 0.5 && wx <= ABYSS.W - 0.5 && wy <= ABYSS.H - 0.5
    && Math.hypot(wx - p.x, wy - p.y) <= ABYSS.SPACE_RANGE - 0.05
    && !L.platforms.some(q => q.id !== p.id && Math.hypot(q.x - wx, q.y - wy) < 1.35);
  // 优先：未连接平台的接驳圈内（1.35~2.2）
  const cands = L.platforms.filter(q => q.id !== p.id && !lowerConnected(p.id, q.id));
  for (const q of cands) {
    for (let k = 0; k < 16; k++) {
      const ang = k * Math.PI / 8;
      const wx = q.x + 1.6 * Math.cos(ang), wy = q.y + 1.6 * Math.sin(ang);
      if (ok(wx, wy)) return [wx, wy];
    }
  }
  // 兜底：近旁空位
  for (const rr of [1.8, 2.4, 3.0, 3.6]) for (let k = 0; k < 12; k++) {
    const wx = p.x + rr * Math.cos(k * Math.PI / 6), wy = p.y + rr * Math.sin(k * Math.PI / 6);
    if (ok(wx, wy)) return [wx, wy];
  }
  return null;
}
function scenSpaceGuide() {
  const L = S.lower; if (!L || !S.pendingCell) return [];
  const cur = lowerPlat(L.plat);
  if (S.pendingCell === 'space-build') {
    const valids = L.platforms.filter(q => q.id !== L.plat && !lowerConnected(L.plat, q.id)
      && platDist(cur, q) <= ABYSS.SPACE_RANGE);
    if (!valids.length) return [];
    const t = valids.reduce((a, b) => (platDist(cur, a) <= platDist(cur, b) ? a : b));
    return [proj(t.x, t.y)];
  }
  if (S.pendingCell === 'space-move') {
    if (S.spaceSel && S.spaceSel.plat === null) return [proj(cur.x, cur.y)];   // 先选自己的平台（军团随迁最有体感）
    const sp = scenMoveSpot();
    return sp ? [proj(sp[0], sp[1])] : [];
  }
  if (S.pendingCell === 'space-cross') {
    const edges = L.edges.filter(e => !e.broken);
    if (edges.length < 2) return [];
    const e1 = S.spaceSel && S.spaceSel.edge;
    const byNear = edges.slice().sort((a, b) => {
      const ma = scenEdgeMid(a), mb = scenEdgeMid(b);
      return Math.hypot(ma[0] - cur.x, ma[1] - cur.y) - Math.hypot(mb[0] - cur.x, mb[1] - cur.y);
    });
    if (!e1) {
      // 第一条：优先指"有合法配对"的最近通道（用 crossOutcome 预判，照着点必成）
      const firsts = byNear.filter(e => edges.some(o => o !== e && !crossOutcome(e, o).error));
      const pick = firsts[0] || byNear[0];
      if (!pick) return [];
      const m = scenEdgeMid(pick);
      return [proj(m[0], m[1])];
    }
    // 第二条：与已选通道配对能成交的最近通道
    const valid = byNear.filter(e => e !== e1 && !crossOutcome(e1, e).error);
    const pick = valid[0];
    if (!pick) return [];
    const m = scenEdgeMid(pick);
    return [proj(m[0], m[1])];
  }
  return [];
}
function scenGatePlat(id) {
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) return false;   // 作用卡期间静默兜底（蒙层主拦截）
  const st = scenGuidedStep(); if (!st) return true;
  const g = scenGate; let ok = false;
  if (g.kind === 'lmove') ok = g.ids.includes(id);
  else if (g.kind === 'space-op') ok = true;   // 波动选台/选边自由点击，指引只做推荐
  if (!ok) scenDeny();
  return ok;
}

/* ---------------- 步骤推进 ---------------- */
function scenStepStart() {
  const st = scenGuidedStep();
  if (!st) return;
  if (st.enter) st.enter();   // 步骤预置（调怨气/补 AP 等）
  scenGate = scenComputeGate(st);
  if (typeof render === 'function') render();   // 预置结果（如教学追兵）立刻上屏
  if (S.layer === 'lower') S.ap = Math.max(S.ap, 5);   // 下层步骤放宽 AP，专注体验
  if (typeof log === 'function') log('教学目标：' + st.t.replace(/<[^>]+>/g, ''), 'day');
  if (st.why) {   // 两拍式：先作用卡，后金手指（开场弹窗还在时暂缓，关闭后再亮）
    const modalOpen = typeof document !== 'undefined' && document.getElementById && document.getElementById('scen-modal');
    if (!modalOpen) scenWhyShow(st);
  }
  // 脉冲高亮：rAF 逐帧只重画透明引导层（不动地图本体，满帧率）
  if (!scenGuideTimer && typeof requestAnimationFrame === 'function') {
    scenGuideTimer = 1;
    const loop = () => {
      const gcv = typeof document !== 'undefined' && document.getElementById
        ? document.getElementById('guidec') : null;
      if (!scenGate || !gcv || !gcv.getContext) {
        if (gcv && gcv.getContext) { const g0 = gcv.getContext('2d'); g0.clearRect && g0.clearRect(0, 0, gcv.width, gcv.height); }
        scenGuideTimer = 0; return;
      }
      const cv0 = typeof cv !== 'undefined' ? cv : null;
      if (cv0 && (gcv.width !== cv0.width || gcv.height !== cv0.height)) { gcv.width = cv0.width; gcv.height = cv0.height; }
      const g = gcv.getContext('2d');
      const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, gcv.width, gcv.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);   // 与 fitCanvas 一致：proj 输出 CSS 像素，须按 DPR 缩放
      drawScenGuide(g);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  if (typeof render === 'function') render();   // 同步金手指/按钮描边（闸门激活后必须重渲染一次）
}

/* 步骤前进（事件完成 / 认知卡确认共用） */
function scenAdvanceStep() {
  const def = scenActive.def;
  const st = def.steps[scenActive.stepIdx];
  scenActive.done[scenActive.stepIdx] = true;
  if (typeof log === 'function') log(`✔ ${st.t.replace(/<[^>]+>/g, '')}`, 'good');
  scenActive.stepIdx++;
  if (scenActive.stepIdx < def.steps.length) { scenStepStart(); scenPanel(); return; }
  // 全部步骤完成
  scenActive.finished = true;
  scenGate = null;
  scenDone[def.id] = 1; scenSave();
  const next = SCEN.find(s => !scenDone[s.id]);
  if (next) {
    scenModal('课程完成', def.outro, [{ t: `下一课：${next.name}`, cb: () => scenGo(next.id) }, { t: '返回首页', cb: scenHome }]);
  } else {
    // 最后一课：毕业弹窗——宣告切换到实战自由探索
    scenModal('教学完成 · 开始突围',
      def.outro + '<br><br><b>教学全部完成！</b>两条活路：撑到第 25 天从撤退点全身而退，或直取大本营（驻军 90 起步、逐日增援）。<br>正式进入实战后，左侧的「当前目标」会一直给你方向——跟着它走就不会迷路。',
      [{ t: '开始突围（选主帅）', cb: () => scenGo('play') }, { t: '返回首页', cb: scenHome }]);
  }
}

function scenarioOnEvent(id) {
  if (!scenActive || scenActive.finished || !scenActive.def.steps.length) return;
  const st = scenActive.def.steps[scenActive.stepIdx];
  if (!st || st.info) return;   // 认知档步骤由作用卡确认推进，不等事件
  const evs = Array.isArray(st.ev) ? st.ev : [st.ev];
  if (!evs.includes(id)) return;
  scenAdvanceStep();
}

var scenWhyVisible = false;   // 作用卡显示状态（测试可断言）
/* 作用卡（两拍式第一拍）：先讲按钮是干嘛的，再看金手指指向哪。
 * 认知档（info）步骤：不强制执行，点「明白了」即过。 */
function scenWhyShow(st) {
  if (typeof document === 'undefined' || !document.body || !document.createElement) { if (st.info) scenAdvanceStep(); return; }
  scenWhyHide();
  if (typeof mapTip === 'function') mapTip(null);   // 作用卡弹出，悬停提示立刻让位
  // 蒙层：压暗并吃掉一切点击（点不动即反馈，无需日志提示）
  const dim = document.createElement('div');
  dim.id = 'scen-why-dim';
  document.body.appendChild(dim);
  const el = document.createElement('div');
  el.id = 'scen-why';
  el.innerHTML = `<div id="scen-why-text">${st.why}</div>` +
    `<button id="scen-why-ok">${st.info ? '明白了 ▸（无需执行）' : '明白了 ▸'}</button>`;
  document.body.appendChild(el);
  scenWhyVisible = true;
  el.querySelector('#scen-why-ok').addEventListener('click', () => {
    scenWhyHide();
    if (st.info && scenActive && !scenActive.finished) scenAdvanceStep();
    if (typeof render === 'function') render();   // 第二拍：蒙层撤掉后金手指亮起
  });
}
/* 开场弹窗关闭后的回调：亮出当前步骤的作用卡（如有） */
function scenIntroDone() {
  const st = scenGuidedStep();
  if (st && st.why) scenWhyShow(st);
}
function scenWhyHide() {
  if (typeof document !== 'undefined' && document.getElementById) {
    const old = document.getElementById('scen-why');
    if (old && old.remove) old.remove();
    const dim = document.getElementById('scen-why-dim');
    if (dim && dim.remove) dim.remove();
    const lift = document.querySelector && document.querySelector('.scen-lifted');
    if (lift && lift.classList) lift.classList.remove('scen-lifted');
  }
  scenWhyVisible = false;
}

function scenarioOnEvent(id) {
  if (!scenActive || scenActive.finished || !scenActive.def.steps.length) return;
  const def = scenActive.def;
  const st = def.steps[scenActive.stepIdx];
  if (!st) return;
  const evs = Array.isArray(st.ev) ? st.ev : [st.ev];
  if (!evs.includes(id)) return;
  scenActive.done[scenActive.stepIdx] = true;
  if (typeof log === 'function') log(`✔ ${st.t.replace(/<[^>]+>/g, '')}`, 'good');
  scenActive.stepIdx++;
  if (scenActive.stepIdx < def.steps.length) { scenStepStart(); scenPanel(); return; }
  // 全部步骤完成
  scenActive.finished = true;
  scenGate = null;
  // 正片上手指引：静默收尾，不弹结课窗（正片继续）
  if (def.guided) {
    scenActive = null;
    scenPanel();
    if (typeof tutSeen !== 'undefined') {
      tutSeen.guided = 1; tutSeen.move = 1; tutSeen.train = 1;   // 已引导过的不再做事后气泡
      if (typeof tutSave === 'function') tutSave();
    }
    if (typeof log === 'function') log('上手指引完成——接下来自由行动，各机制首次遇到时会有简短提示。', 'good');
    if (typeof render === 'function') render();
    return;
  }
  scenDone[def.id] = 1; scenSave();
  const next = SCEN.find(s => !scenDone[s.id]);
  const main = next
    ? { t: `下一课：${next.name}`, cb: () => scenGo(next.id) }
    : { t: '开始突围（正片）', cb: () => scenGo('play') };
  scenModal('课程完成', def.outro, [main, { t: '返回首页', cb: scenHome }]);
}

/* ---------------- 目标面板与按钮高亮 ---------------- */
function scenPanel() {
  if (typeof document === 'undefined' || !document.body) return;
  let el = document.getElementById('scen-panel');
  if (!scenActive || !scenActive.def.steps.length) { if (el && el.remove) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'scen-panel';
    document.body.appendChild(el);
  }
  // 单行进度条（替代原大清单面板——每步的作用卡+指引已说清要干什么，清单只是占地方）
  const cur = scenActive.def.steps[Math.min(scenActive.stepIdx, scenActive.def.steps.length - 1)];
  const total = scenActive.def.steps.length;
  const doneN = scenActive.done.filter(Boolean).length;
  el.innerHTML = `<b>${scenActive.def.name}</b><span class="scen-prog">${doneN}/${total}</span>` +
    (scenActive.finished ? '' : `<div class="scen-cur">➤ ${cur.t}</div>`);
}
/* 每个 render 同步按钮的金色脉冲描边 + 金手指（挂在 tutorialCheck 末尾） */
function scenGuideDom() {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  const st = scenGuidedStep();
  let acts = null;
  if (st && scenGate) {
    if (scenGate.kind === 'action') acts = scenGate.acts;
    else if (scenGate.kind === 'info') {
      if (scenGate.sel) acts = null;   // sel 模式：指向任意 DOM（顶栏等），不走按钮高亮
      else acts = [scenGate.act];   // 认知档：金手指指向按钮，但不可执行
    }
    else if (scenGate.kind === 'space-op') acts = ['space'];
    else if (scenGate.kind === 'seal' || scenGate.kind === 'split') acts = ['build-wall'];
    else if (scenGate.kind === 'break') acts = ['break-wall'];
  }
  // 已进入对应的选择模式后，按钮指引撤下、地图指引接管（行动结束=上一步引导消失）
  if (acts) {
    if (S.pendingCell === 'buildwall' || S.pendingEdge === 'break') acts = null;
    else if (S.pendingCell && S.pendingCell.startsWith && S.pendingCell.startsWith('space')) acts = null;
    else if (S.upper && S.upper.pushMode && acts.includes('isle-push')) acts = null;
  }
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) acts = null;   // 第一拍只留作用卡
  let target = null;
  for (const b of document.querySelectorAll('#actions button')) {
    const on = !!acts && acts.includes(b.dataset.act);
    if (b.classList) b.classList.toggle('scen-guided', on);
    if (on && !target) target = b;
  }
  // 顶栏「跳过教学」：勾选引导期间常驻可见（课程或正片气泡都能随时跳）
  const sk = document.getElementById && document.getElementById('btn-skiptut');
  if (sk && sk.classList) {
    const show = (typeof tutEnabled !== 'undefined' && tutEnabled) || (scenActive && !scenActive.finished);
    sk.classList.toggle('hidden', !show);
  }
  const ed = document.getElementById && document.getElementById('btn-endday');
  if (ed && ed.classList) {
    const on = !!acts && acts.includes('endday');
    ed.classList.toggle('scen-guided', on);
    if (on) target = ed;
  }
  // sel 目标（顶栏等）：高亮 + 金手指
  if (st && scenGate && scenGate.kind === 'info' && scenGate.sel && document.querySelector) {
    const el2 = document.querySelector(scenGate.sel);
    if (el2) {
      // 作用卡蒙层期间：把目标所在容器抬出暗幕（否则高亮与金手指都压在蒙版里）
      const lift = el2.closest ? (el2.closest('#topbar') || el2) : el2;
      if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible && lift.classList) lift.classList.add('scen-lifted');
      if (scenSelPrev && scenSelPrev.classList) scenSelPrev.classList.remove('scen-guided');
      if (el2.classList) el2.classList.add('scen-guided');
      scenSelPrev = el2;
      target = el2;
    }
  } else if (scenSelPrev && scenSelPrev.classList) { scenSelPrev.classList.remove('scen-guided'); scenSelPrev = null; }
  // 金手指：👇 指尖指向目标按钮中心（不拦截点击）
  let hand = document.getElementById && document.getElementById('scen-hand');
  if (target && target.getBoundingClientRect && document.body) {
    if (!hand || !hand.style) {
      hand = document.createElement('div');
      hand.id = 'scen-hand';
      hand.textContent = '👇';
      document.body.appendChild(hand);
    }
    const r = target.getBoundingClientRect();
    // 层间转场（「地底深渊」等层名标题）期间金手指暂缓，等标题散场再浮现
    const warpOn = typeof anims !== 'undefined' && anims.some(a => a.kind === 'warp');
    hand.style.display = warpOn ? 'none' : 'block';
    hand.style.left = (r.left + r.width / 2) + 'px';
    hand.style.top = (r.top - 32) + 'px';   // 指尖落在按钮上沿，不遮字迹
  } else if (hand && hand.style) hand.style.display = 'none';
}

/* 地图目标：缓慢闪烁金圈 + 指向手（drawMap 末尾调用，各层通用 proj） */
function scenGatePoints() {
  if (!scenGate || typeof proj !== 'function') return [];
  const g = scenGate;
  try {
    if (g.kind === 'move' || g.kind === 'cell') {
      // 多目标只指一个推荐格（优先离追兵最远），避免圈重叠糊屏；闸门仍放行全部白名单
      let bestC = g.cells[0], bd = -1;
      for (const c of g.cells) {
        const d = S.enemies.length
          ? Math.min(...S.enemies.map(e => Math.abs(e.x - c[0]) + Math.abs(e.y - c[1]))) : 99;
        if (d > bd) { bd = d; bestC = c; }
      }
      return [proj(bestC[0] + 0.5, bestC[1] + 0.5)];
    }
    if (g.kind === 'break') {
      if (S.pendingEdge !== 'break') return [];
      // 指邻房中心：破墙的点击目标就是邻房，指墙中点在斜投影下像指自己房间
      const p = S.player;
      for (const [, [dx, dy]] of Object.entries(DIRS)) {
        const nx = p.x + dx, ny = p.y + dy;
        if (!inMap(nx, ny) || room(nx, ny).collapsed || room(nx, ny).base || edgeOpen(p.x, p.y, nx, ny)) continue;
        return [proj(nx + 0.5, ny + 0.5)];
      }
      return [];
    }
    if (g.kind === 'seal' || g.kind === 'split') {
      if (S.pendingCell !== 'buildwall') return [];
      const m = masterRoom(room(S.player.x, S.player.y));
      const segs = g.kind === 'seal'
        ? openPerimeterEdges(m).map(e => edgeSeg(e.c, e.d))
        : splitSeams(m).map(sm => edgeSeg(sm.a, sm.d));
      return segs.slice(0, 1).map(([P1, P2]) => [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2]);
    }
    if (g.kind === 'ferry') return g.ids.slice(0, 1).map(id => proj(skyIsl(id).x, skyIsl(id).y));
    if (g.kind === 'lmove') {
      // 招安步：叛军可能隔着一两步——指引指向"通往叛军的下一跳"，而不是任意邻台
      const st = scenGuidedStep();
      if (st && st.ev === 'amnesty' && S.lower && S.lower.rebels.length) {
        const rb = S.lower.rebels[0], cur = S.lower.plat;
        const distT = lowerBfs(rb.plat);
        if (distT[cur] !== undefined && distT[cur] > 0) {
          for (const e of S.lower.edges) {
            if (e.broken) continue;
            const nb = e.a === cur ? e.b : e.b === cur ? e.a : null;
            if (nb !== null && distT[nb] === distT[cur] - 1)
              return [proj(lowerPlat(nb).x, lowerPlat(nb).y)];
          }
        }
        return [proj(lowerPlat(rb.plat).x, lowerPlat(rb.plat).y)];
      }
      return g.ids.slice(0, 1).map(id => proj(lowerPlat(id).x, lowerPlat(id).y));
    }
    if (g.kind === 'action' && g.acts.includes('isle-push') && S.upper && S.upper.pushMode) {
      const t = scenPushTarget();   // 推岛模式：指引闪烁在推荐的敌军岛上
      return t ? [proj(t.x, t.y)] : [];
    }
    if (g.kind === 'space-op') return scenSpaceGuide();
  } catch (e) { return []; }
  return [];
}
function drawScenGuide(g) {
  if (!scenGate || !g || !g.beginPath) return;
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) return;   // 第一拍（作用卡）不画地图指引
  // 说明弹窗打开时不画指引（弹窗/顶栏遮挡下只剩半只手，观感错乱）
  if (typeof document !== 'undefined' && document.getElementById && document.getElementById('scen-modal')) return;
  const pts = scenGatePoints();
  if (!pts.length) return;
  const t = nowMs() / 1000;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
  const bob = Math.sin(t * 2.6 - 0.9) * T * 0.045;   // 手比圈慢半拍，浮动更活
  // 缝型目标（封门/分房）：小圈贴线 + 指尖精确落点，避免大圈套住房间误读
  const compact = scenGate.kind === 'seal' || scenGate.kind === 'split';
  for (const [sx, sy] of pts) {
    const r = T * (compact ? 0.15 + 0.03 * pulse : 0.34 + 0.05 * pulse);
    g.strokeStyle = `rgba(217,164,65,${0.5 + 0.5 * pulse})`;
    g.lineWidth = 3 + pulse * 1.5;
    g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.stroke();
    // 指尖朝下的手：指尖精确落在目标点（👇 指尖约在 glyph 中心下 85% 处）
    const fs = Math.round(T * (compact ? 0.24 : 0.3));
    g.font = `${fs}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('👇', sx, sy - fs * 0.85 + (compact ? 0 : T * 0.03) + bob);
    g.textBaseline = 'alphabetic';
  }
}

/* ---------------- 弹窗 / 启动 / 菜单 ---------------- */
function scenModal(title, html, buttons) {
  if (typeof mapTip === 'function') mapTip(null);   // 教学卡打开，悬停提示让位
  if (typeof document === 'undefined' || !document.body) { if (buttons[0]) buttons[0].cb(); return; }
  scenModalClose();
  const m = document.createElement('div');
  m.id = 'scen-modal';
  m.innerHTML = `<div id="scen-box"><h3>${title}</h3><p>${html}</p><div id="scen-btns"></div></div>`;
  document.body.appendChild(m);
  const wrap = m.querySelector('#scen-btns');
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.textContent = b.t;
    if (b.cls) btn.className = b.cls;
    btn.addEventListener('click', () => { scenModalClose(); b.cb(); });
    wrap.appendChild(btn);
  }
}
function scenModalClose() {
  const old = typeof document !== 'undefined' && document.getElementById ? document.getElementById('scen-modal') : null;
  if (old && old.remove) old.remove();
}

function scenStart(id) {
  const def = SCEN.find(s => s.id === id);
  if (!def || typeof S === 'undefined') return;
  const ss = document.getElementById && document.getElementById('start-screen');
  if (ss && ss.remove) ss.remove();
  const cs = document.getElementById && document.getElementById('commander-screen');
  if (cs && cs.remove) cs.remove();
  S.commander = 'yan';
  if (def.layer === 'mid') S.layer = 'mid';   // 中层课确保回到中层（连开教学局时可能挂在上/下层）
  tutEnabled = false;   // 教学局屏蔽常规气泡（仅本局变量，不写存储）
  scenActive = { def, data: {}, done: def.steps.map(() => false), stepIdx: 0, finished: false };
  if (def.setup) def.setup();
  buildActionPanel();
  render();
  scenPanel();
  if (!def.steps.length) {
    // 纯讲解篇：看完直接进入下一课
    scenModal(def.name, def.intro, [{
      t: '开始第一课', cb: () => {
        scenDone[def.id] = 1; scenSave();
        const next = SCEN.find(s => !scenDone[s.id]);
        if (next) scenGo(next.id); else scenGo('play');
      } }, { t: '跳过教学，直奔正片 ▸', cls: 'scen-skip', cb: scenSkipAll }]);
    return;
  }
  // 开场弹窗关闭后再亮出第一步的作用卡（大小提示不同屏）
  scenModal(def.name, def.intro, [{ t: '开始演练', cb: scenIntroDone },
    { t: '跳过教学，直奔正片 ▸', cls: 'scen-skip', cb: scenSkipAll }]);
  scenStepStart();
  log(`【教学演练】${def.name}——跟随闪烁指引完成目标。`, 'day');
}

/* 跳过全部教学：标记全课完成（下次不再自动连播），直奔选帅正片 */
function scenSkipAll() {
  for (const s of SCEN) scenDone[s.id] = 1;
  scenSave();
  scenGo('play');
}
function scenGo(id) {
  if (id === 'play' && typeof tutSeen !== 'undefined' && typeof TUT !== 'undefined') {
    // 毕业/跳过进入正片：事件气泡不再重播（课程已全覆盖）——
    // 只保留两个正片新信息：撤退日提醒、远程兵种解锁
    for (const k of Object.keys(TUT)) if (k !== 'retreat' && k !== 'strike-unlock') tutSeen[k] = 1;
    if (typeof tutSave === 'function') tutSave();
  }
  if (typeof location !== 'undefined') { location.hash = id === 'play' ? 'play' : 'scen=' + id; location.reload(); }
}
function scenHome() {
  if (typeof location !== 'undefined') { location.hash = ''; location.reload(); }
}
function scenMenu() {
  if (typeof location !== 'undefined' && location.hash !== '') { scenHome(); return; }
  scenOpenMenu();
}
function scenOpenMenu() {
  if (typeof document === 'undefined' || !document.body) return;
  scenModalClose();
  const m = document.createElement('div');
  m.id = 'scen-modal';
  const rows = SCEN.map(s =>
    `<div class="scen-row"><span>${scenDone[s.id] ? '☑' : '☐'} ${s.name}</span>` +
    `<button data-id="${s.id}">${scenDone[s.id] ? '再练一次' : '进入'}</button></div>`).join('');
  m.innerHTML = `<div id="scen-box"><h3>教学演练</h3>${rows}` +
    `<div id="scen-btns"><button data-close="1">返回</button></div></div>`;
  document.body.appendChild(m);
  m.querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', () => scenGo(b.dataset.id)));
  m.querySelector('button[data-close]').addEventListener('click', scenModalClose);
}

/* 入口：hash 自动启动；勾选引导后点「开始突围」→ 先连播未完成的课，再进正片 */
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('load', () => {
    const h = (typeof location !== 'undefined' && location.hash) || '';
    const mch = h.match(/^#?scen=(.+)$/);
    if (mch) { scenStart(mch[1]); return; }
    if (h === '#scen-menu') { scenOpenMenu(); return; }
    if (h === '#play') {
      const ss = document.getElementById && document.getElementById('start-screen');
      if (ss && ss.remove) ss.remove();
      if (typeof showCommanderScreen === 'function') showCommanderScreen();
      return;
    }
    const bs = document.getElementById && document.getElementById('btn-start');
    if (bs) bs.addEventListener('click', () => {
      const next = SCEN.find(s => !scenDone[s.id]);
      if (tutEnabled && next) scenGo(next.id);   // 勾选引导：先上课，结课自动接正片
    });
  });
}

/* ---------------- 实战「当前目标」面板 + 地图箭头 ----------------
 * 教学毕业后的实战护航：永远回答"我现在该干嘛"，防止玩家在地图上乱转。
 * 仅在勾选新手引导时显示；教学局/上/下层不显示。 */
function scenGoal() {
  if (typeof S === 'undefined' || S.over || !S.commander || S.layer !== 'mid') return null;
  const p = S.player, army = armyTotal();
  // 撤退阶段
  if (S.retreat) return { t: '前往撤退点，全身而退！', target: [S.retreat.x, S.retreat.y] };
  if (S.day >= 22) return { t: '撤退点即将出现——开始向安全区机动' };
  // 追兵贴近（按可通行路径距离判定，而非直线——封门堵路后威胁解除，目标随之更新）
  const dE = bfsDistEnemy(p.x, p.y);
  if (S.enemies.some(e => !e.guard && dE[idx(e.x, e.y)] <= 2))
    return { t: '追兵贴近！转移、封门或扎营拖住它' };
  // 超编
  if (army > roomCap(room(p.x, p.y))) return { t: '超编！转移到大房间或遣散，否则天天逃散压塌' };
  // 兵力不足
  if (army < 50) return { t: '壮大军队：训练与招募（目标兵力 50+）' };
  // 住房紧张
  if (army > roomCap(masterRoom(room(p.x, p.y))) * 0.8)
    return { t: '住房紧张：破墙合并，造一间大房间安顿大军' };
  // 破墙启蒙：从没破过墙就优先教破墙——放在探索/找资源房之前，
  // 否则玩家跟着探索箭头撞上密封房/捷径墙时还不知道墙可以拆
  if (!S.playerBrokeWall && S.day < 15)
    return { t: '试试「破坏墙壁」：点按钮再点相邻房间——两房合一、容量大增，还捡 10 木材' };
  // 木材见底 → 指最近的已知资源房
  if (S.wood < 10) {
    let best = null, bd = 1e9;
    for (const r of S.rooms) {
      if (!r.resource || r.collapsed || !S.explored.has(idx(r.x, r.y))) continue;
      const d = Math.abs(r.x - p.x) + Math.abs(r.y - p.y);
      if (d < bd) { bd = d; best = r; }
    }
    return best
      ? { t: '木材见底：去资源房挖宝（箭头所指）', target: [best.x, best.y] }
      : { t: '木材见底：探索地图，找资源房挖宝' };
  }
  // 战机已至（第 15 天后或兵力 80+）：给出进攻方向——大本营方位常显，箭头指路
  if (S.day >= 15 || army >= 80)
    return { t: `战机已至：直取大本营 (${S.basePos.x},${S.basePos.y})（驻军 ${S.garrison}），或稳守等撤退点`, target: [S.basePos.x, S.basePos.y] };
  // 探索期：还有未探索房间 → 指最近一个（只给方向，不剧透房间内容）
  {
    const distE = bfsDist(p.x, p.y);
    let eb = null, ed = Infinity;
    for (const r of S.rooms) {
      if (r.collapsed || S.explored.has(idx(r.x, r.y))) continue;
      const d = distE[idx(r.x, r.y)];
      if (d < ed) { ed = d; eb = r; }
    }
    if (eb && ed !== Infinity)
      return { t: '探索未知区域：找资源房、裂缝与甬道（箭头所指方向）', target: [eb.x, eb.y] };
  }
  return { t: '一切就绪——按你的打法来（大本营或撤退点）' };
}

var goalShown = '';   // var：拼接测试环境下 init 早于本段执行，避免 TDZ
function scenGoalTick() {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  const show = typeof tutEnabled !== 'undefined' && tutEnabled
    && (!(typeof scenActive !== 'undefined' && scenActive) || S.goalPanelDemo);   // 教学步演示时强制可见
  let el = document.getElementById('goal-panel');
  if (!show) { if (el && el.remove) el.remove(); goalShown = ''; return; }
  const g = scenGoal();
  if (!g) { if (el && el.remove) el.remove(); goalShown = ''; return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'goal-panel';
    document.body.appendChild(el);
  }
  if (g.t !== goalShown) {   // 文案变了才重写（箭头目标存在时加标记）
    goalShown = g.t;
    el.innerHTML = `<b>当前目标</b><div>${g.t}${g.target ? ' <span class="goal-arr">➤</span>' : ''}</div>`;
  }
  S.goalTarget = g.target || null;   // 供地图箭头读取
}

/* 地图金色箭头：在军团上方指向目标方向（中层，drawMap 末尾调用） */
function drawGoalArrow() {
  if (typeof S === 'undefined' || S.layer !== 'mid' || !S.goalTarget) return;
  if (typeof tutEnabled === 'undefined' || !tutEnabled) return;
  if (typeof scenActive !== 'undefined' && scenActive) return;
  if (typeof ctx === 'undefined' || !ctx || !ctx.beginPath) return;
  const t = S.goalTarget;
  const psp = groupStandPoint(masterRoom(room(S.player.x, S.player.y)));
  const [sx, sy] = proj(psp.x, psp.y);
  const dx = t[0] - S.player.x, dy = t[1] - S.player.y;
  if (!dx && !dy) return;
  const ang = Math.atan2(dy * PROJ_DY + dx * 0, dx + dy * PROJ_DX);   // 投影系下的指向角
  const bob = Math.sin(nowMs() / 300) * 3;
  const cx = sx + Math.cos(ang) * (T * 0.62 + bob), cy = sy - T * 0.55 + Math.sin(ang) * (T * 0.3 + bob * 0.5);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  ctx.fillStyle = 'rgba(217,164,65,.95)';
  ctx.strokeStyle = 'rgba(120,85,20,.7)'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(12, 0); ctx.lineTo(-8, -8); ctx.lineTo(-3, 0); ctx.lineTo(-8, 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
