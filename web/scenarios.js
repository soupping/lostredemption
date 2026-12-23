/* ---------------- 教学演练（强制引导的教学场景） ----------------
 * 默认结构：四章快速教程；原九课保留在完整训练场供玩家选修。
 * 强制引导：每一步只放行当前目标（按钮金色脉冲描边 / 地图目标闪烁 + 👆），
 * 其余操作一律拦截并提示"先完成当前教学目标"。
 * 进度 localStorage 记忆；勾选首页引导后点「开始突围」自动连播，结课接正片。
 * 依赖：游戏动作处的 tutorialEvent(id) 钩子 + doAction/endDay/点击分发处的闸门钩子。 */

const SCEN_KEY = 'lr_scen_v7';   // 课程大纲变更即升版本：旧完成记录不跳过新课
const SCEN_ADVANCED = [
  { id: 'world', name: '开篇 · 三个世界', layer: 'mid',
    intro: '',   // 空 = 无开场弹窗，进入即第一页（跳过入口在顶栏「跳过教学」）
    setup() {},
    steps: [
      { t: '开篇 · 你的处境与目标', gate: { kind: 'info' }, info: true,
        why: '<div class="scen-page-title">开篇 · 三个世界</div>' +
          '天下本来一统：上一代治理者前期励精图治、天下太平，而后却放纵享乐、不恤民情，民愤四起，起义推翻了王朝。你——太子，带着仅剩的兵马与忠诚部下流亡异国他乡。<br><br>' +
          '此地天象诡异，地形也会不断变化。敌军正在追赶你，你必须一边转移，一边重整残部。<br><br>' +
          '一局只有两大方向：<b>第 22 天后安全撤离</b>，或<b>夺回王城</b>。夺城又分三类办法：正面破墙、从上层打开侧门、从下层地脉突袭；截断补给还能迫使孤城投降。<br><br>' +
          '而这片异土不止中层——它共有三层：上、中、下。' },
      { t: '开篇 · 三个世界', gate: { kind: 'info' }, info: true,
        why: '三层是一个环：中层是主场，养兵躲避、决战突围；上层雇特异兵种，下层把英魂池中的战亡者聚成军团带回地面——<b>损失下沉，力量上浮</b>。<br><br>' +
          '<b>中层 · 大地之殇</b>——你的主场：在可破坏的房间之间行军、养兵、躲避追兵，最后撤离或攻城。<br><br>' +
          '<b>上层 · 天空之城</b>——用失落币招募龙骑士和投弹手，并通过摆渡人、安全港支援攻城。<br><br>' +
          '<b>下层 · 地底深渊</b>——战亡者先进入英魂池，入渊时再按池内人数和军团上限召集：练强了带回地面，就是翻盘的资本。' },
      { t: '开篇 · 行动点与建设点', gate: { kind: 'info' }, info: true,
        why: '每天有 3 点行动点（●●●）：移动、训练、招募、破墙等主要行动都会消耗。每天另有 1 点建设点（●），专用于扎营、建造隔断或截断重载车队辎道；弩手征招属于军事行动，使用行动点。两种点数次日都会刷新。' },
      { t: '开篇 · 操作方式', gate: { kind: 'info' }, info: true,
        why: '地图既能点，也能按键：电脑使用<b>方向键 / WASD</b>，手机使用地图上的<b>四向按钮</b>或短滑移动。中层撞墙后再点一次同方向按钮即可破墙；上、下层则会朝该方向最近的岛或平台行动。上、下层可以拖动画面查看远方；迷路时，<b>鼠标双击或手机双击地图</b>即可立刻回正视角。' },
      { t: '开篇 · 移动与房间', gate: { kind: 'info' }, info: true,
        why: '点相邻的亮房间移动。顶栏「兵力/容量」显示有多少人、能住多少人。房间越破，能住的人越少。' },
    ],
    outro: '接下来逐课带你上手。' },
  { id: 'mid-1', name: '第一课 · 行军与追兵', layer: 'mid',
    intro: '在中层，一切从移动开始。跟着闪烁指引走：<b>移动一步</b>，<b>结束这一天</b>看追兵逼近——最后带你<b>迎击一支追兵</b>，学会交战。',
    setup() {},
    steps: [
      { t: '前往闪烁的相邻房间（电脑用方向键/WASD，手机用四向按钮）', gate: { kind: 'move' }, ev: 'move' },
      { t: '认识左侧的「战场态势」面板', gate: { kind: 'info', sel: '#goal-panel' }, info: true,
        enter() { S.goalPanelDemo = true; if (typeof scenGoalTick === 'function') scenGoalTick(); },
        why: '左侧「<b>战场态势</b>」只列出威胁、动静与线索，不会替你下命令。视野外的营寨、哨营或隔断失守时，「动静」会和小地图青色菱形一起出现；普通木墙与视野内变化不重复播报。实战中点击任意一张卡可追踪，再点一次取消；只有你主动追踪时地图才出现金色箭头。' },
      { t: '点「结束这一天」，观察追兵逼近', gate: { kind: 'action', acts: ['endday'] }, ev: 'endday',
        enter() { S.goalPanelDemo = false; if (typeof scenGoalTick === 'function') scenGoalTick(); },
        why: '「结束这一天」会结算今日并补充下一天的行动点，追兵也会随即逼近。行动点用完，或你决定不再行动时，就在这里日结。' },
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
  { id: 'mid-2', name: '第二课 · 练兵与招兵', layer: 'mid',   // 弩手营在第三课课后一句带过（认知卡负责细讲）
    intro: '<b>训练</b>让兵更能打、<b>招募</b>让兵更多——都有代价：磨损房子、占用容量。照指引把四个按钮都点一遍。',
    setup() {},
    steps: [
      { t: '点「训练·攻击」——提升攻击兵种战力', gate: { kind: 'action', acts: ['train-atk'] }, ev: 'train-atk',
        why: '训练·攻击：1 行动点，提高剑客、龙骑、投弹手和弩手的单兵战力，不影响盾兵。代价是磨损房间 -8 生命——房越破效果越差、容量越低。',
        enter() { S.ap = Math.max(S.ap, 2); } },
      { t: '点「训练·防御」——提升盾兵战力', gate: { kind: 'action', acts: ['train-def'] }, ev: 'train-def',
        why: '训练·防御：同样的代价只增加盾兵战力，不是全军减伤。等级也对以后招募的盾兵生效；按兵种比例选择训练。',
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
    outro: '房间磨损会影响容量和训练效果。继续驻扎前，先看还住得下多少人。发现<b>弩手营</b>后，可以花行动点和木材征招弩手。' },
  { id: 'mid-3', name: '第三课 · 破墙扩容', layer: 'mid',
    intro: '这间破房<b>住不下你的军队了</b>（顶栏兵力变红）。直接打通标记的墙，把两间房合并扩容。',
    setup() {
      S.player.sword = 40; S.player.shield = 10;
      const p = S.player, r = room(p.x, p.y);
      masterRoom(r).life = 50;   // 容量 37 < 50：当前房也住不下
      const target = Object.values(DIRS).map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }))
        .find(q => inMap(q.x, q.y) && !room(q.x, q.y).collapsed && !room(q.x, q.y).base);
      if (target) {
        masterRoom(room(target.x, target.y)).life = 60;
        setEdge(p.x, p.y, target.x, target.y, false);
        scenActive.data.breakTarget = [target.x, target.y];
      }
      const capacityTarget = Object.values(DIRS).map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }))
        .find(q => (!target || q.x !== target.x || q.y !== target.y)
          && inMap(q.x, q.y) && !room(q.x, q.y).collapsed && !room(q.x, q.y).base);
      if (capacityTarget) {
        masterRoom(room(capacityTarget.x, capacityTarget.y)).life = 60;  // 容量 45 < 50
        setEdge(p.x, p.y, capacityTarget.x, capacityTarget.y, true);
        scenActive.data.capacityTarget = [capacityTarget.x, capacityTarget.y];
        scenActive.data.target = [capacityTarget.x, capacityTarget.y];
      }
    },
    steps: [
      { t: '红色门洞写着「容量不足」：门虽开着，50 人仍塞不进容量 45 的小房——点它查看拦截', gate: { kind: 'cell' }, ev: 'cap',
        why: '房间生命会按比例决定容量。门开着不代表整支军队住得下：目标小房容量 45，而你有 50 人，所以无法进入。要让整支军队通过，就需要把相邻小房破墙合并。' },
      { t: '50 人住不下：点「破墙合房」，再点「可破墙」标记', gate: { kind: 'break' }, ev: 'break',
        why: '房间只能住 37 人。花 1 行动点打通隔墙，两间房就能合用，追兵也能沿缺口进来。首次拆原生木墙最多回收 6 木。<br><b>快捷操作：</b>对着墙连按两次方向键。' },
    ],
    outro: '破墙 = 两房合一、容量大增，但也给追兵开了路——朝哪破是决策。' },
  { id: 'mid-4', name: '第四课 · 封门与分房', layer: 'mid',
    intro: '你正站在一间大房间里。点「建造墙壁」后：点<b>金色虚线</b>（房间边缘的门洞）= 封门挡追兵；点<b>红色虚线缝</b>（房间正中）= 一分为二。各试一次。',
    setup() {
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
        why: '封门：1 行动点，不耗木材。点房间边缘的金色虚线 = 封门——追兵此路不通。' },
      { t: '再点「建造墙壁」，点红色虚线缝——把大房间一分为二', gate: { kind: 'split' }, ev: 'build-split',
        why: '点大房间正中的红色虚线缝 = 分房：一分为二，但两侧各 -10 生命，容量也会明显下降。只在需要切断追兵路线时使用。' },
    ],
    outro: '封门用于挡路；分房会切断通路，但也会降低两侧生命与容量，只在确实需要改造路线时使用。' },
  { id: 'mid-5', name: '第五课 · 攻城与撤退（认知）', layer: 'mid',
    intro: '这一课不用动手——认识补给、攻城分支与撤退准备。金手指会逐个指给你看，点「明白了」继续。',
    setup() {},
    steps: [
      { t: '认识「补给车队与炸弹」', gate: { kind: 'info', sel: '#minimap' }, info: true,
        why: `大营不会凭空每日增兵：车队原定第 7/14/21/28 天出发；前批未处理完会延后，清空后每夜只出发一批。正面击破能缴获木材与军需。同波最强、载货最多的一支标成橙旗「重载车队」，小地图会公开同色「辎道关口」：在它经过前赶到关口，花 1 建设点断供，固定获得 ${CONFIG.SUPPLY_GATE_WOOD} 木材，没有军需掉落；护卫仍会转成追兵。重载被截后，同批尚在途的普通车队停一夜，仍须迎击。常规破金墙要用攻城槌撞同一面墙两次；炸弹花 1 行动点直接开口，后续驻军杀伤按 10/6/4/2/1……递减。` },
      { t: '认识「局部攻城与特殊路线」', gate: { kind: 'info', act: 'siege-arrow' }, info: true,
        why: `看到大营后先读驻军、箭楼、军械库和车队实况：驻军 ≤90 是可能的进攻窗口，91~119 风险较高，≥120 更应先削弱或换路线。金墙破口后可夺箭楼、焚军械库；上层永久侧门额外削减最多 ${SKY.SIDE_GATE_GARRISON_LOSS} 驻军，但不免箭雨、不改变攻防倍率。下层地脉牺牲部落兵：设施 ${earthSiegeCost('arrow')} 人、王庭 ${earthSiegeCost('assault')} 人，本趟仅一次。断粮劝降也能改变进城条件。分档只是路线提示，最终仍要看兵种与训练。` },
      { t: '认识「结营扎寨与哨营」', gate: { kind: 'info', act: 'camp' }, info: true,
        why: '结营扎寨：1 建设点 +4 木，不消耗行动点。营寨吸引方圆 6 格普通追兵并拖住一天，但斥候与堵截队不受诱导；留守弩手可变为哨营，全军最多维持两座、每座最多 5 人。' },
      { t: '认识「撤退与其他终局」', gate: { kind: 'info', act: 'retreat' }, info: true,
        why: '撤退：第 15 天先标定密道位置和三格警报区，第 22 天开放后，与密道同处可通行大房间时可点「全身而退」，军队会免费走到密道撤离。行军令可制造一次机动窗口，提前铺好的营寨负责牵走普通追兵。' },
    ],
    outro: '截补给、拆设施、总攻和撤退可以交叉准备——你决定兑现哪一条路线。' },
  { id: 'mid-6', name: '第六课 · 顶栏与信息', layer: 'mid',
    intro: '不动手的一课——认识顶栏每个信息位。金手指会逐个指给你看，点「明白了」继续。',
    setup() {},
    steps: [
      { t: '认识「天数与行动点」', gate: { kind: 'info', sel: '#st-day' }, info: true,
        why: '第 22 天撤退点出现，第 32 天起追兵加速；每天 3 点行动点用于移动、战斗等大多数行动，花完就结束这一天。' },
      { t: '认识「资源、兵力与地图」', gate: { kind: 'info', sel: '#st-army' }, info: true,
        why: '顶栏同时显示木材、炸弹、攻城槌数量/耐久、失落币与兵力/容量；容量变红代表超编。攻城槌可在商店购买、资源房保底发现或截获车队缴获，最多携带两具。小地图蓝点是你、红点是追兵、红框是大本营。' },
      { t: '认识「战场手册」', gate: { kind: 'info', sel: '#btn-help' }, info: true,
        why: '「？」战场手册按所在层过滤规则；忘了数值就查这里，教学演练也能从这里重开。' },
    ],
    outro: '信息位都认全了——兵力/容量和小地图，是你每天看得最多的两个。' },
  { id: 'upper-1', name: '第七课 · 引渡、推岛与摆渡人', layer: 'upper',
    intro: `上层·天空之城是<b>定向招募龙骑士和投弹手的主要地点</b>。跟着指引体验引渡、推远追兵所在的岛，以及经营摆渡人。注意顶栏<b>警戒</b>：训练、推岛与逗留都会让追兵更强、每夜引渡更远；前几级影响较大，之后递减并封顶。训练额外航距每次 +${SKY.TRAIN_RANGE_STEP} 格、累计最多 +${SKY.TRAIN_RANGE_CAP} 格；航距封顶后训练仍提升攻防并增加警戒。离开本次上层旅程后警戒清零，但每个中层裂缝只能上行一次。`,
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
      { t: '引渡到闪烁的天恩岛（带着彩色天恩标记的那座）', gate: { kind: 'ferry-boon' }, ev: 'ferry',
        why: '天恩岛：少数浮岛藏有一次性「<b>天恩</b>」。领取后会立刻提供一种跨层支援：轰雷、追兵信标、军资箱、英灵或圣辉。' },
      { t: '点「领取天恩」——收下它', gate: { kind: 'action', acts: ['claim-boon'] }, ev: 'boon',
        why: '天恩领取即生效，一岛一次。其他岛屿也各藏机缘——<b>把鼠标悬停在岛上就能看到底细</b>，剩下的留给你自己探索。' },
      { t: '点「推送小岛」，再点闪烁的敌军小岛，选个方向把它推远——追兵随岛一起被带走', gate: { kind: 'action', acts: ['isle-push'] }, ev: 'push',
        why: '协令推岛：每天最多用 1 建设点，把 6 格内一座岛推远，不占用三个行动点；警戒 +1。若岛上有追兵，它本夜无法引渡。' },
      { t: '点「离岛后灭口」——为下一次引渡准备切断身后航线', gate: { kind: 'action', acts: ['slay'] }, ev: 'slay',
        why: '离岛后灭口：先选择行动，再正常引渡；你抵达目标岛后，出发岛摆渡人死亡并锚定 3 天，追兵不能循着身后航线跟来。灭口额外消耗 1 行动点。已经建成安全港的岛不能灭口。' },
      { t: '再点一座闪烁的浮岛引渡——抵达后，身后摆渡人会被灭口', gate: { kind: 'ferry' }, ev: 'ferry' },
      { t: '认识「雇佣接替者」', gate: { kind: 'info', act: 'hire' }, info: true,
        why: `雇佣接替者：仅在当前摆渡人死亡时可用，花 ${SKY.HIRE_COST} 失落币立即恢复这座岛的航线。免费远航只来自回声、宝物等独立奖励。` },
      { t: '认识「扩充特异兵」', gate: { kind: 'info', act: 'expand' }, info: true,
        why: '扩充特异兵：金色岛专属，3 失落币/人——龙骑士岛配额 8 人、投弹手岛配额 6 人。' },
      { t: '认识「招安摆渡人，建设安全港」', gate: { kind: 'info', act: 'assimilate' }, info: true,
        why: `招安摆渡人：花 2 行动点和 3 失落币，把当前岛永久建成安全港。港与港之间永久免费，摆渡人免遭猎杀；敌军抵港会被拒载一夜。建成 3 座会立下「不沉之誓」，取得争夺巡天台内应的资格：关闭箭楼，或开永久侧门并一次削减最多 ${SKY.SIDE_GATE_GARRISON_LOSS} 名驻军（不低于驻军下限）。侧门不免箭雨、不改变攻防倍率，仍须正规军总攻。` },
      { t: '认识顶栏「失落币」', gate: { kind: 'info', sel: '#st-wood' }, info: true,
        why: '顶栏「失落币」：地上与云上通用——上层矿藏与击败初始追兵可获得，中层商店与木材双向汇兑（4 币 = 12 木，12 木 = 3 币）；建设安全港或雇特异兵都要在这份预算里取舍。进入下层后会原样保留，返回时继续使用。' },
      { t: '认识顶栏「兵力」', gate: { kind: 'info', sel: '#st-army' }, info: true,
        why: '顶栏「兵力」会分列各兵种人数。龙骑士擅长远程单体攻击，投弹手擅长范围攻击；两者都能在攻城时压制城头弩手。' },
    ],
    outro: `推远追兵岛可以争取一晚，离岛灭口可以暂时切断身后航线，招安摆渡人并建设安全港则能经营长期航线。训练攻防没有硬上限，但训练额外航距最多 +${SKY.TRAIN_RANGE_CAP} 格，封顶仍提升攻防、警戒 +1；警戒会逼你判断何时离开。` },
  { id: 'lower-1', name: '第八课 · 怨气与空间波动', layer: 'lower',
    intro: '下层·深渊：你战死的兵在这里聚成<b>怨魂军团</b>——征服部落壮大它，带回地面就是翻盘的资本。但深渊最多只停 <b>12 天</b>，而且<b>怨气越高，能带走的越少</b>。跟着指引走一遍就懂了。',
    setup() { enterAbyss(); },
    steps: [
      { t: '点一个闪烁的相连平台——移动过去', gate: { kind: 'lmove' }, ev: 'lmove' },
      { t: '先看顶栏「怨气」', gate: { kind: 'info', sel: '#st-rage' }, info: true,
        why: '<b>怨气档位决定波动的形态</b>：35~49 筑路、50~69 徙台、≥70 裂渊聚廊。现在 35%——筑路档（教学局已调好）。' },
      { t: '怨气 35~49 是筑路档：点「空间构筑」，再点闪烁的平台——修一条新通道', gate: { kind: 'space-op' }, ev: 'space-build',
        why: '波动·筑路（怨气 35~49）：1 行动点，在两个平台间修一条永久通道。便宜稳定，但敌我都能使用。',
        enter() { S.lower.rage = 35; S.ap = Math.max(S.ap, 5); } },
      { t: '怨气 50~69 是徙台档：点「空间构筑」，先点你的平台，再点闪烁的落点——连台带军搬过去', gate: { kind: 'space-op' }, ev: 'space-move',
        why: '波动·徙台（怨气 50~69）：2 行动点，移动整座平台——军团、资源、部落、叛军与污染都会随台搬动。太近的台会自动接驳，太远的旧通道会绷断。',
        enter() { S.lower.rage = 50; S.ap = Math.max(S.ap, 5); } },
      { t: '怨气 ≥70 时：点「空间构筑」，选一座远方平台；道路成形后军团会自动踏廊疾行抵达', gate: { kind: 'space-op' }, ev: 'space-fold',
        why: '波动·裂渊聚廊（怨气 ≥70）：3 行动点，直接选择远方平台。它会牵引空台、升起怨壤并立刻免费疾行；道路永久免行动点，但盘踞叛军也能沿连续聚廊一夜走两段。本趟可发动两次。',
        enter() { S.lower.rage = 75; S.ap = Math.max(S.ap, 5); } },
      { t: '怨气顶到 90%——点「结束这一天」，看你的兵倒戈成叛军', gate: { kind: 'action', acts: ['endday'] }, ev: 'rebel',
        why: '怨气 ≥60% 起，每日都有怨魂倒戈成叛军（60/70/80/90% = 5%/10%/20%/50% 概率）。叛军先在 3～4 跳外萌芽并公开路线，随后占据、盘踞并污染经过的平台；两跳内会封锁主动撤离。',
        enter() { S.lower.rage = 90; S.lower.army = Math.max(S.lower.army, 40); } },
      { t: '跟着闪烁指引走向叛军（可能要走多步）——撞上并战胜它，然后招安或镇压', gate: { kind: 'lmove' }, ev: 'amnesty',
        why: '叛军是你倒戈的怨魂。战胜后二选一：<b>招安</b>（半数归队、怨气 +5）或<b>镇压</b>（魂核消散、怨气 -5）。也可切断它公开的路线使其停顿，彻底隔离后会停止侵蚀并逐夜衰减。',
        enter() {
          const L = S.lower;
          // 上一步倒戈出来的叛军正好用；不清场
          L.army = Math.max(L.army, 40);   // 保证必胜（40×2.2 vs 10×2.5）
          L.rage = 45;
          if (L.rebels.length) return;   // 已有倒戈叛军，直接用
          // 概率落空则补一支：仍遵守正片的 3～4 跳萌芽规则，教学不再生成贴脸叛军。
          const dist = lowerBfs(L.plat);
          const hostPlat = L.platforms.find(p => dist[p.id] === 3)
            || L.platforms.find(p => dist[p.id] === 4);
          const host = hostPlat ? hostPlat.id : L.plat;
          const rb = { id: ++L.rebelSeq, plat: host, size: 10, stage: 'seed', intent: [], isolated: false, lastWarnDist: null };
          L.rebels.push(rb);
          pollutePlatform(host);
          rebelPlanIntent(rb);
        } },
      { t: '认识「怨气调度」', gate: { kind: 'info', act: 'summon' }, info: true,
        why: '四种调度工具按需取舍：唤魂（1 AP、怨气 +8 换 6 怨魂）、注怨入敌（15 怨气、每趟限 3 次）、遣散（10 怨魂换 1 技能点、怨气 +8）与空台休整（1 AP、怨气 -6、每台一次）。详细限制可随时查战场手册。' },
      { t: '认识「下层状态栏」', gate: { kind: 'info', sel: '#st-rage' }, info: true,
        why: '顶栏显示怨魂军团、已征服部落兵、怨气与深渊天数：怨魂按数量×系数作战，部落兵回地面按 5:3:1:1 整编；每日怨气 +2，最多停留 12 天，怨气越低带回越多。' },
    ],
    outro: '怨气档位 = 改造方式：低筑路、中徙台、高聚廊。地图是你的武器——路线既能缩短远征，也会为叛军留下道路。' },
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
      { t: '点「献宝议价」，选择要奉上的宝物——换半数部落兵，不动刀兵', gate: { kind: 'action', acts: ['tribute'] }, ev: 'tribute' },
      { t: '点「返回地面」——部落兵将按比例整编入队', gate: { kind: 'action', acts: ['exit'] }, ev: 'exit' },
      { t: '闭环之外：上层的位置', gate: { kind: 'info' }, info: true,
        why: '上层不参与生死循环，但决定你的上限：<b>特异兵种（龙骑士/投弹手）只产于上层金岛</b>。大本营被<b>金城墙</b>围死，城头还有弩手放箭——远程兵攻城时能 1:1 压制弩手、保住你的冲锋队；炸弹也能定向轰塌金墙并削减驻军，但守军会逐次适应、杀伤递减。' },
    ],
    outro: '战死的兵从深渊带回了特异兵种——这就是生死闭环。但甬道全局限 3 次、深渊内外时间不等价：下潜要挑时机。' },
];

/* 快速演练只布置局面，移动、战损、整备与合房仍由正式规则结算。 */
function scenFork(size) {
  const x = Math.floor(CONFIG.W / 2), y = Math.floor(CONFIG.H / 2);
  Object.assign(S.player, { x, y });
  S.selected = room(x, y);
  const enemy = [x - 1, y], empty = [x + 1, y];
  S.enemies = [{ id: 900, x: enemy[0], y, size, base: size, guard: false, type: 'sword' }];
  for (const cell of [enemy, empty]) {
    setEdge(x, y, ...cell, true);
    room(...cell).life = 100;
  }
  scenActive.data.target = empty;
  scenActive.data.fork = [enemy, empty];
}

const SCEN_QUICK = [
  { id: 'quick-world', name: '1/4 · 摆脱追兵', layer: 'mid', mode: 'quick',
    setup() { scenFork(50); },
    steps: [
      { t: '避开左侧追兵，点右边的金圈', gate: { kind: 'cell' }, ev: 'move',
        why: '你带着 30 人，追兵有 50 人。先撤一步，保住兵力。也可以按方向键移动。' },
      { t: '点「结束这一天」，看追兵怎么走', gate: { kind: 'action', acts: ['endday'] }, ev: 'endday',
        why: '现在隔着一间房。过夜会恢复行动点，追兵也会沿门逼近。' },
    ],
    outro: '刚才留出的距离替你挡了一战。实战中，结束一天前先看「战场态势」里的追兵距离。下一局，挡路的只有 10 人。' },

  { id: 'quick-mid', name: '2/4 · 选路与扎营', layer: 'mid', mode: 'quick',
    setup() {
      scenFork(10);
      room(...scenActive.data.target).life = 65;
      scenActive.data.before = armyTotal();
    },
    steps: [
      { t: '选一间房：向左迎战，或向右避战', gate: { kind: 'fork' }, ev: 'move',
        why: '左边有 10 名敌兵，房间完好。右边无人，但房间破旧，能住的兵更少。' },
      { t: '选一次训练：攻击或防御', gate: { kind: 'action', acts: ['train-atk', 'train-def'] }, ev: ['train-atk', 'train-def'],
        why() {
          const loss = scenActive.data.before - armyTotal();
          return (loss ? `打下了好房间，净减 ${loss} 人。` : '绕开追兵，全员都在。')
            + '攻击能增强剑客，防御只增强盾兵。训练会磨损房间。';
        } },
      { t: '点「结束这一天」，准备招兵', gate: { kind: 'action', acts: ['endday'] }, ev: 'endday',
        why: '招兵要 2 点行动。余下的 1 点留不到明天，实战中可用来休息修房。' },
      { t: '招募剑客或盾兵', gate: { kind: 'action', acts: ['recruit-sword', 'recruit-shield'] }, ev: ['recruit-sword', 'recruit-shield'],
        why() { return `这间房能住 ${roomCap(room(S.player.x, S.player.y))} 人。剑客主攻，盾兵优先承伤。`; } },
      { t: '点红色门洞对面的房间，试着进军', gate: { kind: 'cell' }, ev: 'cap',
        why() { return `你有 ${armyTotal()} 人。门开着，可对面的房间只容得下 ${roomCap(room(...scenActive.data.target))} 人。`; },
        enter() {
          const { x, y } = S.player;
          const data = scenActive.data;
          data.capacityTarget = data.target = [x, y + 1];
          data.breakTarget = [x, y - 1];
          room(...data.target).life = 36;
          setEdge(x, y, ...data.target, true);
          setEdge(x, y, ...data.breakTarget, false);
        } },
      { t: '点「破墙合房」，再点「可破墙」', gate: { kind: 'break' }, ev: 'break',
        why: '小房间挤不下全军。打通另一侧的墙扩大驻地，记住追兵也能穿过缺口。' },
    ],
    outro: '招兵和训练都会消耗房间生命。继续驻扎前看看剩余容量，决定修房、扩建还是转移。' },

  { id: 'quick-upper', name: '3/4 · 天空援军', layer: 'upper', mode: 'quick',
    setup() {
      gotoUpper('crack', 3);
      S.player.sword = 20; S.player.shield = 10; S.player.dragoon = 0; S.player.bomber = 0;
      S.gold = Math.max(S.gold, 12); S.ap = Math.max(S.ap, 3);
      const U = S.upper, cur = skyIsl(U.playerIsl);
      const target = U.islands.filter(i => i.id !== U.playerIsl && i.type === 'normal' && !i.treasure && !i.tunnel && !i.crack)
        .sort((a, b) => skyDist(cur, a) - skyDist(cur, b))[0]
        || U.islands.find(i => i.id !== U.playerIsl && i.type === 'normal');
      if (target) {
        target.type = 'dragoon'; target.stock = 8;
        const d = skyDist(cur, target);
        if (d > SKY.FREE_DIST * 0.8) {
          const k = SKY.FREE_DIST * 0.7 / d;
          target.x = cur.x + (target.x - cur.x) * k;
          target.y = cur.y + (target.y - cur.y) * k;
        }
        scenActive.data.specialId = target.id;
      }
    },
    steps: [
      { t: '点金圈里的岛，搭船过去', gate: { kind: 'ferry-special' }, ev: 'ferry',
        why: '部队缺少远程兵。上层的金岛能招募他们，这段短航程免费。' },
      { t: '点「扩充特异兵」', gate: { kind: 'action', acts: ['expand'] }, ev: 'expand',
        why: '花 3 枚失落币换一名远程兵，回到中层后能隔空打击追兵。' },
      { t: '选一次训练，留意顶栏警戒', gate: { kind: 'action', acts: ['train-atk', 'train-def'] }, ev: ['train-atk', 'train-def'],
        why: '天空没有房间磨损，但训练会惊动追兵。' },
      { t: '招安摆渡人，建设安全港', gate: { kind: 'action', acts: ['assimilate'] }, ev: 'assimilate',
        why() { return `警戒升至 ${S.upper.alert}，追兵变强了。安全港能让敌人停航一夜，不能阻止交战。`; },
        enter() { S.ap = Math.max(S.ap, 2); } },
      { t: '点「下潜裂缝」，带援军回去', gate: { kind: 'action', acts: ['use-crack'] }, ev: 'upper-exit',
        why: '已有远程兵，再练兵会继续提高警戒。趁现在离开。',
        enter() { const isl = skyIsl(S.upper.playerIsl); if (isl) isl.crack = Math.max(1, isl.crack || 0); S.ap = Math.max(S.ap, 1); } },
    ],
    outro: '想补远程兵，可以从裂缝上天。下次如果战损太大，还有另一条找援军的路。' },

  { id: 'quick-loop', name: '4/4 · 带援军回家', layer: 'mid', mode: 'quick',
    setup() {
      S.deadTotal = 12; S.enemies = [];
      S.player.sword = 20; S.player.shield = 10; S.player.dragoon = 0; S.player.bomber = 0;
      S.ap = 9;
      const t = S.rooms.find(r => r.tunnel && !r.collapsed);
      if (t) for (const [, [dx, dy]] of Object.entries(DIRS)) {
        const nx = t.x + dx, ny = t.y + dy;
        if (!inMap(nx, ny) || room(nx, ny).collapsed) continue;
        S.player.x = nx; S.player.y = ny; S.selected = room(nx, ny);
        setEdge(nx, ny, t.x, t.y, true); scenActive.data.target = [t.x, t.y]; break;
      }
      // 被动宝物不会在抵达部落前被误点消耗。
      S.treasures.push(TREASURE_POOL.find(t => t.key === 'backtrack'));
    },
    steps: [
      { t: '走进金圈里的甬道房间', gate: { kind: 'cell' }, ev: 'move',
        why: '这一战有 12 人阵亡。他们留在英魂池里，可以在深渊再战。' },
      { t: '点「暗黑甬道」进入深渊', gate: { kind: 'action', acts: ['use-tunnel'] }, ev: 'lower',
        why: '入渊后指挥怨魂，设法把部落援军带回地面。' },
      { t: '点金圈里的部落平台', gate: { kind: 'ltribe' }, ev: 'lmove',
        why: '这次带来的怨魂少，先别硬打。' },
      { t: '点「献宝议价」，选一件宝物', gate: { kind: 'action', acts: ['tribute'] }, ev: 'tribute',
        why: '这次用「回溯」换援军，省下战损。实战中要权衡是否值得放弃护命机会。' },
      { t: '点「筑路」，再点金圈预览并确认', gate: { kind: 'space-op' }, ev: 'space-build',
        why: '趁怨气低，试着连接两座平台。新路也能被敌人使用。',
        enter() { S.lower.rage = 35; S.ap = Math.max(S.ap, 5); } },
      { t: '看预计带出人数，点「返回地面」', gate: { kind: 'action', acts: ['exit'] }, ev: 'exit',
        why() { return `已招到 ${S.lower.conquered} 名部落兵。怨气越高，能带走的越少，达到 60 还可能发生叛变。`; } },
    ],
    outro: '援军已整编入队。正式出征后，先找退路，再决定如何壮大军队。' },
];

for (const s of SCEN_ADVANCED) s.mode = 'advanced';
const RAM_PREVIEW = {
  id: 'siege-preview', name: '攻城试演', mode: 'preview', layer: 'mid',
  setup() {
    const b = S.basePos;
    const y = b.y === 0 ? 1 : b.y - 1;
    Object.assign(S.player, { x: b.x, y });
    S.selected = room(b.x, y);
    S.enemies = [];
    S.siegeRams = [2];
    S.baseSighted = true;
    scenActive.data.breakTarget = [b.x, b.y];
    ucamReset();
  },
  steps: [
    { t: '第一锤：点「槌击金墙」，再点王城。打开音效可听到撞击。', gate: { kind: 'break' }, ev: 'preview-ram' },
    { t: '第二锤：再槌击同一面金墙，观察墙体垮塌。', gate: { kind: 'break' }, ev: 'preview-ram' },
  ],
  outro: '金墙已开口。实战中仍由你下令进城，演出不会消耗额外行动点。',
};
const SCEN = [...SCEN_QUICK, ...SCEN_ADVANCED, RAM_PREVIEW];
function ramPreviewStep() {
  if (scenActive?.def !== RAM_PREVIEW || scenActive.finished) return null;
  return () => {
    if (scenActive?.def !== RAM_PREVIEW || scenActive.finished) return;
    scenarioOnEvent('preview-ram');
    const p = S.player, b = S.basePos;
    if (!scenActive.finished && !S.goldWalls[edgeKey(p.x, p.y, b.x, b.y)] && scenActive.stepIdx < RAM_PREVIEW.steps.length)
      scenarioOnEvent('preview-ram');
  };
}
function scenCourseList(def) { return def && def.mode === 'advanced' ? SCEN_ADVANCED : SCEN_QUICK; }
function scenNext(def) {
  const list = scenCourseList(def), idx = list.indexOf(def);
  return list.find((s, i) => i > idx && !scenDone[s.id]) || null;
}

var scenDone = {};   // var 而非 let：拼接测试环境下游戏初始化早于本文件执行，避免 TDZ
try { scenDone = JSON.parse((typeof localStorage !== 'undefined' ? localStorage.getItem(SCEN_KEY) : null) || '{}'); } catch (e) { scenDone = {}; }
function scenSave() {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(SCEN_KEY, JSON.stringify(scenDone)); } catch (e) {}
}

var scenActive = null;   // { def, data, done:[], stepIdx, finished }
var scenGate = null;     // 当前步骤的闸门（白名单）
var scenGuideTimer = 0;
var scenSelPrev = null;   // sel 模式上一个高亮的 DOM
var scenSelExtraPrev = null;   // sel 模式上一并高亮的兄弟面板（当前目标讲解时的进度提示框）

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
  if (g.kind === 'fork') return { kind: 'cell', cells: scenActive.data.fork, showAll: true };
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
  if (g.kind === 'ferry-special') {
    const U = S.upper, cur = skyIsl(U.playerIsl);
    const ids = U.islands.filter(i => i.id !== U.playerIsl && ['dragoon', 'bomber'].includes(i.type)
      && i.ferry === 'alive' && skyDist(cur, i) <= SKY.FREE_DIST).map(i => i.id);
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
  else if (g.kind === 'break') {
    const p = S.player;
    const target = scenBreakTarget();
    ok = (!target || (x === target[0] && y === target[1]))
      && Math.abs(x - p.x) + Math.abs(y - p.y) === 1 && inMap(x, y)
      && scenCanBreak(p, x, y);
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
  if (S.pendingCell === 'space-fold') {
    const valid = L.platforms.filter(p => p.id !== L.plat && platDist(cur, p) >= ABYSS.FOLD_MIN_DIST);
    const pick = valid.sort((a, b) => platDist(cur, b) - platDist(cur, a))[0];
    return pick ? [proj(pick.x, pick.y)] : [];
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
function scenGuideStart() {
  if (scenGuideTimer || typeof requestAnimationFrame !== 'function' || !scenGate || S.over) return;
  scenGuideTimer = 1;
  const loop = () => {
    const gcv = typeof document !== 'undefined' && document.getElementById
      ? document.getElementById('guidec') : null;
    if (!scenGate || S.over || !gcv || !gcv.getContext) {
      if (gcv && gcv.getContext) { const g0 = gcv.getContext('2d'); g0.clearRect && g0.clearRect(0, 0, gcv.width, gcv.height); }
      scenGuideTimer = 0; return;
    }
    const cv0 = typeof cv !== 'undefined' ? cv : null;
    if (cv0 && (gcv.width !== cv0.width || gcv.height !== cv0.height)) { gcv.width = cv0.width; gcv.height = cv0.height; }
    const g = gcv.getContext('2d');
    const dpr = typeof canvasRenderScale === 'number' ? canvasRenderScale
      : Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, gcv.width, gcv.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const drawn = drawScenGuide(g);
    // 无地图目标或被说明卡遮挡时停帧；转场后继续显示目标，其他状态由 render 恢复。
    if (drawn || (typeof anims !== 'undefined' && anims.some(a => a.kind === 'warp')))
      requestAnimationFrame(loop);
    else scenGuideTimer = 0;
  };
  requestAnimationFrame(loop);
}

function scenStepStart() {
  const st = scenGuidedStep();
  if (!st) return;
  if (st.enter) st.enter();   // 步骤预置（调怨气/补 AP 等）
  scenGate = scenComputeGate(st);
  if (typeof render === 'function') render();   // 预置结果（如教学追兵）立刻上屏
  if (S.layer === 'lower') S.ap = Math.max(S.ap, 5);   // 下层步骤放宽 AP，专注体验
  if (typeof log === 'function') log('教学目标：' + st.t.replace(/<[^>]+>/g, ''), 'day');
  if (st.why && scenActive.def.mode !== 'quick') {
    const modalOpen = typeof document !== 'undefined' && document.getElementById && document.getElementById('scen-modal');
    if (!modalOpen) scenWhyShow(st);
  }
  scenGuideStart();
  if (typeof render === 'function') render();   // 同步金手指/按钮描边（闸门激活后必须重渲染一次）
}

/* 步骤前进（事件完成 / 认知卡确认共用） */
function scenAdvanceStep() {
  const def = scenActive.def;
  const st = def.steps[scenActive.stepIdx];
  // 无论由说明卡还是动作事件推进，先清理上一拍的教学层。
  if (typeof scenWhyHide === 'function') scenWhyHide();
  scenActive.done[scenActive.stepIdx] = true;
  if (typeof log === 'function') log(`✔ ${st.t.replace(/<[^>]+>/g, '')}`, 'good');
  scenActive.stepIdx++;
  if (scenActive.stepIdx < def.steps.length) { scenStepStart(); scenPanel(); return; }
  // 全部步骤完成
  scenActive.finished = true;
  scenGate = null;
  scenPanel();   // 结课弹窗背后的进度立即显示为完成，避免停在上一数字
  if (def === RAM_PREVIEW) {
    scenModal('攻城试演 · 已破口', def.outro,
      [{ t: '再试一次', cb: () => scenGo(def.id) }, { t: '返回首页', cb: scenHome }]);
    return;
  }
  scenDone[def.id] = 1; scenSave();
  // 只向前续课：找当前课之后第一个未完成的课——否则 world 若未标记（重置/中途退出等），
  // 任何一课结课都会跳回开篇，形成「开篇→第一课→开篇」的循环
  const next = scenNext(def);
  if (next) {
    if (typeof scenModalClose === 'function') scenModalClose();
    scenModal('课程完成', def.outro,
      [{ t: `继续：${next.name}`, cb: () => scenGo(next.id) }, { t: '返回首页', cb: scenHome }]);
  } else {
    // 最后一课：毕业弹窗——宣告切换到实战自由探索
    scenModal('教学完成 · 开始突围',
      def.outro + '<br><br>从第 22 天起可以撤离，也可以提前夺回王城。在「战场态势」里切换目标，查看下一步。',
      [{ t: '开始突围（选主帅）', cb: () => scenGo('play') }, { t: '返回首页', cb: scenHome }]);
  }
}

function scenarioOnEvent(id) {
  if (!scenActive || scenActive.finished || !scenActive.def.steps.length) return;
  // 作用卡必须先由玩家确认；避免动作事件与下一课结课弹窗同时出现。
  if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) return;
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
    '<button id="scen-why-ok">明白了</button>';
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
  if (st && st.why) {
    scenWhyShow(st);
    // 作用卡弹出后必须重渲染一次：把被讲解的目标容器抬出暗幕 + 同步金手指
    // （scenStepStart 的首次渲染在开场弹窗还开着时进行，尚未抬升）
    if (typeof render === 'function') render();
  }
}
function scenWhyHide() {
  if (typeof document !== 'undefined' && document.getElementById) {
    const old = document.getElementById('scen-why');
    if (old && old.remove) old.remove();
    const dim = document.getElementById('scen-why-dim');
    if (dim && dim.remove) dim.remove();
    const spot = document.getElementById('scen-why-spot');
    if (spot && spot.remove) spot.remove();
  }
  scenWhyVisible = false;
}

/* 作用卡蒙层挖洞：把被讲解目标那一块的蒙版直接去掉（透明中心 + 扩散阴影充当其余暗幕），
 * 同时把蒙层本体透明化，避免洞外区域被「蒙层 + 阴影」双重压暗。
 * extra：需要与目标一起露出的相邻面板（如「当前目标」讲解时同位的进度提示框），
 * 挖洞范围取二者并集，避免另一块半亮半暗。 */
function scenSpotShow(el, extra) {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  if (!el || !el.getBoundingClientRect) { scenSpotHide(); return; }
  let r = el.getBoundingClientRect();
  if (!r || !r.width) return;
  let L = r.left, T = r.top, R = r.left + r.width, B = r.top + r.height;
  if (extra && extra.getBoundingClientRect) {
    const r2 = extra.getBoundingClientRect();
    if (r2 && r2.width) {
      L = Math.min(L, r2.left); T = Math.min(T, r2.top);
      R = Math.max(R, r2.left + r2.width); B = Math.max(B, r2.top + r2.height);
    }
  }
  let spot = document.getElementById('scen-why-spot');
  if (!spot) {
    spot = document.createElement('div');
    spot.id = 'scen-why-spot';
    document.body.appendChild(spot);
  }
  spot.style.display = 'block';
  spot.style.left = (L - 10) + 'px';
  spot.style.top = (T - 10) + 'px';
  spot.style.width = (R - L + 20) + 'px';
  spot.style.height = (B - T + 20) + 'px';
  const dim = document.getElementById('scen-why-dim');
  if (dim) dim.style.background = 'transparent';
}
function scenSpotHide() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const spot = document.getElementById('scen-why-spot');
  if (spot && spot.remove) spot.remove();
  const dim = document.getElementById('scen-why-dim');
  if (dim) dim.style.background = '';   // 复原：无挖洞点时仍由蒙层本体压暗
}

/* ---------------- 目标面板与按钮高亮 ---------------- */
function scenPanel() {
  if (typeof document === 'undefined' || !document.body) return;
  let el = document.getElementById('scen-panel');
  if (!scenActive || !scenActive.def.steps.length) {
    if (el && el.remove) el.remove();
    // 从教学返回正片时，清理态势栏的教学内联定位，恢复实战布局。
    if (typeof scenPlaceGoalPanel === 'function') scenPlaceGoalPanel();
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'scen-panel';
    document.body.appendChild(el);
  }
  const { def, stepIdx, finished } = scenActive;
  const cur = def.steps[stepIdx];
  const quick = def.mode === 'quick';
  el.classList.toggle('scen-quick', quick);
  el.setAttribute('aria-live', 'polite');
  const hint = quick && cur ? (typeof cur.why === 'function' ? cur.why() : cur.why) : '';
  el.innerHTML = `<b>${def.name}</b><span class="scen-prog">${finished ? '完成' : `${stepIdx + 1}/${def.steps.length}`}</span>` +
    (cur ? `<div class="scen-cur">${cur.t}</div>` : '') +
    (hint ? `<div class="scen-hint">${hint}</div>` : '');
  el.scrollTop = 0;
  // 教学期间态势栏与进度提示同步排版，始终落在提示框下方。
  if (typeof scenGoalTick === 'function') scenGoalTick();
}
/* 每个 render 同步按钮的金色脉冲描边 + 金手指（挂在 tutorialCheck 末尾） */
function scenGuideDom() {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  scenGuideStart();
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
    // 教学闸门原本会拦截非目标行动，但可点击外观会让玩家误以为按钮失效。
    // 明确置灰，避免上层首步“训练·攻击”等无关按钮看起来点了没反应。
    const lock = !!(scenActive && !scenActive.finished && st) && !on;
    if (lock && !b.disabled) {
      b.dataset.scenLocked = '1';
      b.dataset.scenTitle = b.title || '';
      b.disabled = true;
      b.title = '教学中：先完成当前目标';
    } else if (!lock && b.dataset.scenLocked === '1') {
      b.disabled = false;
      b.title = b.dataset.scenTitle || '';
      delete b.dataset.scenLocked;
      delete b.dataset.scenTitle;
    }
    if (b.classList) b.classList.toggle('scen-locked', lock);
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
  // sel 目标（顶栏等）：挖洞去蒙 + 高亮 + 金手指
  if (st && scenGate && scenGate.kind === 'info' && scenGate.sel && document.querySelector) {
    const el2 = document.querySelector(scenGate.sel);
    if (el2) {
      // 讲解「当前目标」面板时：左侧同位的教学进度提示框（scen-panel）一并高亮，
      // 挖洞范围取二者并集，避免提示框半亮半暗地叠在目标旁边
      const extra = scenGate.sel === '#goal-panel' ? document.getElementById('scen-panel') : null;
      if (scenSelExtraPrev && scenSelExtraPrev.classList) scenSelExtraPrev.classList.remove('scen-guided');
      scenSelExtraPrev = extra;
      // 作用卡蒙层期间：给目标那一块直接挖洞去蒙（完全无压暗），其余区域保持暗幕；
      // 各层介绍顶栏（天数/行动点/木材/兵力/怨气/失落币等）统一走这里
      if (typeof scenWhyVisible !== 'undefined' && scenWhyVisible) scenSpotShow(el2, extra);
      else scenSpotHide();
      if (scenSelPrev && scenSelPrev.classList) scenSelPrev.classList.remove('scen-guided');
      if (el2.classList) el2.classList.add('scen-guided');
      if (extra && extra.classList) extra.classList.add('scen-guided');
      scenSelPrev = el2;
      target = el2;
    }
  } else {
    scenSpotHide();
    if (scenSelPrev && scenSelPrev.classList) { scenSelPrev.classList.remove('scen-guided'); scenSelPrev = null; }
    if (scenSelExtraPrev && scenSelExtraPrev.classList) { scenSelExtraPrev.classList.remove('scen-guided'); scenSelExtraPrev = null; }
  }
  // 金手指：👇 指尖指向目标按钮中心（不拦截点击）
  let hand = document.getElementById && document.getElementById('scen-hand');
  if (target && target.getBoundingClientRect && document.body) {
    if (!hand || !hand.style) {
      hand = document.createElement('div');
      hand.id = 'scen-hand';
      hand.textContent = '👇';
      document.body.appendChild(hand);
    }
    // 教学动作可能在独立滚动的行动栏下方。
    if ((target.dataset.act || target.id === 'btn-endday') && target.scrollIntoView) {
      if (isMobileTouchLayout() && !document.getElementById('action-panel').classList.contains('mobile-active'))
        mobilePanelTab('action');
      target.scrollIntoView({ block: 'nearest' });
    }
    const r = target.getBoundingClientRect();
    // 层间转场（「地底深渊」等层名标题）期间金手指暂缓，等标题散场再浮现
    const warpOn = typeof anims !== 'undefined' && anims.some(a => a.kind === 'warp');
    hand.style.display = warpOn ? 'none' : 'block';
    // 目标贴近视口顶沿（顶栏信息位等）：上方放不下整只手，改放到目标下方并换成上指，
    // 避免半截手被顶边裁掉、看起来像陷在蒙版里
    if (r.top < 48) {
      hand.textContent = '👆';
      hand.style.left = (r.left + r.width / 2) + 'px';
      hand.style.top = (r.bottom + 4) + 'px';   // 指尖落在目标下沿，不遮字迹
    } else {
      hand.textContent = '👇';
      hand.style.left = (r.left + r.width / 2) + 'px';
      hand.style.top = (r.top - 32) + 'px';   // 指尖落在按钮上沿，不遮字迹
    }
  } else if (hand && hand.style) hand.style.display = 'none';
}

/* 课程可以锁定一面墙，保证文字、金圈和实体墙永远指向同一处。 */
function scenCanBreak(p, x, y) {
  if (!inMap(x, y) || room(x, y).collapsed || edgeOpen(p.x, p.y, x, y)) return false;
  return scenActive?.def === RAM_PREVIEW ? !!S.goldWalls[edgeKey(p.x, p.y, x, y)] : !room(x, y).base;
}
function scenBreakTarget() {
  const p = S.player;
  const saved = scenActive && scenActive.data && scenActive.data.breakTarget;
  if (saved && Math.abs(saved[0] - p.x) + Math.abs(saved[1] - p.y) === 1
      && scenCanBreak(p, saved[0], saved[1])) return saved;
  for (const [, [dx, dy]] of Object.entries(DIRS)) {
    const nx = p.x + dx, ny = p.y + dy;
    if (scenCanBreak(p, nx, ny)) return [nx, ny];
  }
  return null;
}

function scenCapacityTarget() {
  if (!scenGate || scenGate.kind !== 'cell') return null;
  const p = S.player;
  const saved = scenActive && scenActive.data && scenActive.data.capacityTarget;
  if (saved && Math.abs(saved[0] - p.x) + Math.abs(saved[1] - p.y) === 1
      && inMap(saved[0], saved[1]) && !room(saved[0], saved[1]).collapsed
      && edgeOpen(p.x, p.y, saved[0], saved[1])) return saved;
  return null;
}

/* 容量课标出“门开着但军队塞不下”的门洞，避免误读为墙体或输入失效。 */
function drawScenCapacityDoor(g, pulse) {
  const target = scenCapacityTarget();
  if (!target) return;
  const p = S.player;
  const [sx, sy] = proj((p.x + target[0] + 1) / 2, (p.y + target[1] + 1) / 2);
  const label = '容量不足';
  const size = Math.max(11, Math.round(T * 0.12));
  g.save();
  g.strokeStyle = `rgba(193,55,43,${0.72 + pulse * 0.28})`;
  g.lineWidth = 3 + pulse * 2;
  g.shadowColor = 'rgba(203,55,43,.8)'; g.shadowBlur = 8;
  g.beginPath(); g.arc(sx, sy, T * 0.18, 0, Math.PI * 2); g.stroke();
  g.beginPath();
  g.moveTo(sx - T * 0.10, sy - T * 0.10); g.lineTo(sx + T * 0.10, sy + T * 0.10);
  g.moveTo(sx + T * 0.10, sy - T * 0.10); g.lineTo(sx - T * 0.10, sy + T * 0.10); g.stroke();
  g.shadowBlur = 0;
  g.font = `bold ${size}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const tw = g.measureText(label).width + 16, th = Math.max(20, T * 0.18);
  g.fillStyle = 'rgba(87,35,31,.94)'; g.fillRect(sx - tw / 2, sy - T * 0.31 - th / 2, tw, th);
  g.strokeStyle = '#d86151'; g.lineWidth = 1.5; g.strokeRect(sx - tw / 2, sy - T * 0.31 - th / 2, tw, th);
  g.fillStyle = '#ffe3da'; g.fillText(label, sx, sy - T * 0.31);
  g.restore();
}

/* 破墙教学的目标墙。点击仍落在邻房中心，但墙体需要在军团与地板之上重描，
 * 否则北墙等背向墙会被大编队遮住，看起来只是一条普通房间边。 */
function scenBreakWall() {
  if (!scenGate || scenGate.kind !== 'break' || S.pendingEdge !== 'break') return null;
  const p = S.player;
  const target = scenBreakTarget();
  if (!target) return null;
  for (const [d, [dx, dy]] of Object.entries(DIRS)) {
    const nx = p.x + dx, ny = p.y + dy;
    if (nx !== target[0] || ny !== target[1]) continue;
    let A, B, off;
    if (d === 'n') {
      A = proj(p.x, p.y); B = proj(p.x + 1, p.y);
      off = [PROJ_DX * T * WALL_T, PROJ_DY * T * WALL_T];
    } else if (d === 's') {
      A = proj(p.x, p.y + 1); B = proj(p.x + 1, p.y + 1);
      off = [-PROJ_DX * T * WALL_T, -PROJ_DY * T * WALL_T];
    } else if (d === 'w') {
      A = proj(p.x, p.y); B = proj(p.x, p.y + 1);
      off = [WALL_T * T, 0];
    } else {
      A = proj(p.x + 1, p.y); B = proj(p.x + 1, p.y + 1);
      off = [-WALL_T * T, 0];
    }
    return { A, B, off, cell: [nx, ny] };
  }
  return null;
}

function drawScenBreakWall(g, pulse) {
  const w = scenBreakWall();
  if (!w || typeof drawWall3D !== 'function') return;
  g.save();
  const gold = scenActive?.def === RAM_PREVIEW;
  if (!gold) drawWall3D(w.A, w.B, w.off);   // 金墙已由中层地图重描
  const h = wallHeight() * (gold ? 1.65 : 1);
  const Au = [w.A[0], w.A[1] - h], Bu = [w.B[0], w.B[1] - h];
  g.strokeStyle = `rgba(244,174,48,${0.72 + pulse * 0.28})`;
  g.lineWidth = 4 + pulse * 2;
  g.shadowColor = 'rgba(255,190,55,.9)'; g.shadowBlur = 10 + pulse * 6;
  g.beginPath();
  g.moveTo(w.A[0], w.A[1]); g.lineTo(w.B[0], w.B[1]);
  g.lineTo(Bu[0], Bu[1]); g.lineTo(Au[0], Au[1]); g.closePath(); g.stroke();
  g.shadowBlur = 0;
  const mx = (Au[0] + Bu[0]) / 2, my = (Au[1] + Bu[1]) / 2 - 11;
  const label = '可破墙';
  g.font = `bold ${Math.max(11, Math.round(T * 0.115))}px sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const tw = g.measureText(label).width + 18, th = Math.max(20, T * 0.19);
  g.fillStyle = 'rgba(75,43,20,.94)';
  g.strokeStyle = '#f4ae30'; g.lineWidth = 2;
  g.beginPath(); g.roundRect(mx - tw / 2, my - th / 2, tw, th, 7); g.fill(); g.stroke();
  g.fillStyle = '#fff3c4'; g.fillText(label, mx, my + 1);
  g.restore();
}

/* 地图目标：缓慢闪烁金圈 + 指向手（drawMap 末尾调用，各层通用 proj） */
function scenGatePoints() {
  if (!scenGate || typeof proj !== 'function') return [];
  const g = scenGate;
  try {
    if (g.kind === 'move' || g.kind === 'cell') {
      if (g.showAll) return g.cells.map(([x, y]) => proj(x + 0.5, y + 0.5));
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
      const target = scenBreakTarget();
      return target ? [proj(target[0] + 0.5, target[1] + 0.5)] : [];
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
  // 层间转场（「地底深渊」等层名标题）期间暂缓：金圈与金手指画在转场画面之上，
  // 会压在标题上——等标题散场（转场动画结束）再浮现，与 DOM 金手指的暂缓逻辑一致
  if (typeof anims !== 'undefined' && anims.some(a => a.kind === 'warp')) return;
  const pts = scenGatePoints();
  if (!pts.length) return;
  const t = nowMs() / 1000;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
  const bob = Math.sin(t * 2.6 - 0.9) * T * 0.045;   // 手比圈慢半拍，浮动更活
  if (scenCapacityTarget()) drawScenCapacityDoor(g, pulse);
  if (scenGate.kind === 'break') drawScenBreakWall(g, pulse);
  // 缝型目标（封门/分房）：小圈贴线 + 指尖精确落点，避免大圈套住房间误读
  const compact = scenGate.kind === 'seal' || scenGate.kind === 'split';
  for (const [sx, sy] of pts) {
    const r = T * (compact ? 0.15 + 0.03 * pulse : 0.34 + 0.05 * pulse);
    g.strokeStyle = `rgba(217,164,65,${0.5 + 0.5 * pulse})`;
    g.lineWidth = 3 + pulse * 1.5;
    g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.stroke();
    if (scenActive.def.mode === 'quick') {
      const y = sy - r - 10 + bob;
      g.fillStyle = '#96521f';
      g.beginPath(); g.moveTo(sx - 7, y - 6); g.lineTo(sx + 7, y - 6); g.lineTo(sx, y + 2); g.fill();
      continue;
    }
    // 指尖朝下的手：指尖精确落在目标点（👇 指尖约在 glyph 中心下 85% 处）
    const fs = Math.round(T * (compact ? 0.24 : 0.3));
    g.font = `${fs}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('👇', sx, sy - fs * 0.85 + (compact ? 0 : T * 0.03) + bob);
    g.textBaseline = 'alphabetic';
  }
  return true;
}

/* ---------------- 弹窗 / 启动 / 菜单 ---------------- */
function scenModal(title, html, buttons) {
  if (typeof mapTip === 'function') mapTip(null);   // 教学卡打开，悬停提示让位
  if (typeof scenWhyHide === 'function') scenWhyHide(); // 结课/开课弹窗不能与作用卡叠加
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
  scenGuideStart();
}

function scenStart(id) {
  const def = SCEN.find(s => s.id === id);
  if (!def || typeof S === 'undefined') return;
  resetGameState(def === RAM_PREVIEW ? 12345 : undefined, true);
  // 从手册启动演练时，确保旧手册不会停留在教学蒙层背后。
  const help = document.getElementById && document.getElementById('help-modal');
  if (help && help.classList) help.classList.add('hidden');
  // 进入教学时清理可能已经打开的故事选择卡，避免盖住教学步骤。
  const travel = document.getElementById && document.getElementById('travel-event');
  if (travel && travel.remove) travel.remove();
  if (typeof window !== 'undefined') window.__tev = null;
  const ss = document.getElementById && document.getElementById('start-screen');
  if (ss && ss.classList) ss.classList.add('hidden');
  const cs = document.getElementById && document.getElementById('commander-screen');
  if (cs && cs.classList) cs.classList.add('hidden');
  S.commander = 'yan';
  if (def.layer === 'mid') S.layer = 'mid';   // 中层课确保回到中层（连开教学局时可能挂在上/下层）
  tutEnabled = false;   // 教学局屏蔽常规气泡（仅本局变量，不写存储）
  scenActive = { def, data: {}, done: def.steps.map(() => false), stepIdx: 0, finished: false };
  if (S.war) { S.garrison = S.war.standing; S.war = null; }
  // 教学只保留当前课程需要的普通追兵；斥候、堵截队和补给队等额外机制留到正片。
  if (def.layer === 'mid') {
    S.enemies = S.enemies.filter(e => !['scout', 'blocker', 'supply'].includes(e.role));
    // 异象房是正式对局的主动赌局，教学期间不显示也不结算。
    for (const r of S.rooms) if (r.omen) r.omen = false;
  }
  if (def.setup) def.setup();
  buildActionPanel();
  render();
  scenPanel();
  if (!def.steps.length) {
    // 纯讲解篇：看完直接进入下一课（无未完成课时则进正片；按钮文案随之变化）
    const next0 = scenNext(def);
    scenModal(def.name, def.intro, [{
      t: next0 ? '开始下一章' : '开始突围 ▸',
      cb: () => {
        scenDone[def.id] = 1; scenSave();
        const next = scenNext(def);
        if (next) scenGo(next.id); else scenGo('play');
      } }, { t: '跳过教学，直奔正片 ▸', cls: 'scen-skip', cb: scenSkipAll }]);
    return;
  }
  // 开场弹窗：intro 为空的课（开篇）不弹，直接亮出第一步讲解（跳过入口在顶栏）
  if (def.intro) {
    scenModal(def.name, def.intro, [{ t: '开始演练', cb: scenIntroDone },
      { t: '跳过教学，直奔正片 ▸', cls: 'scen-skip', cb: scenSkipAll }]);
  }
  scenStepStart();
  log(`【教学演练】${def.name}——跟随闪烁指引完成目标。`, 'day');
}

/* 跳过全部教学：标记全课完成（下次不再自动连播），直奔选帅正片 */
function scenSkipAll() {
  for (const s of scenCourseList(scenActive && scenActive.def)) scenDone[s.id] = 1;
  scenSave();
  scenGo('play');
}
/* 跳转（页内切换，不再整页 reload）：离线/file:// 下 reload 不可靠，会把课程连播切断；
 * hash 用 replaceState 同步（不重载、不产生历史记录），刷新页面仍能续在当课。 */
function scenGo(id) {
  if (typeof scenWhyHide === 'function') scenWhyHide();
  if (id === 'play' && typeof tutSeen !== 'undefined' && typeof TUT !== 'undefined') {
    // 毕业/跳过进入正片：事件气泡不再重播（课程已全覆盖）——
    // 只保留两个正片新信息：撤退日提醒、远程兵种解锁
    for (const k of Object.keys(TUT)) if (k !== 'retreat' && k !== 'strike-unlock') tutSeen[k] = 1;
    if (typeof tutSave === 'function') tutSave();
  }
  if (typeof scenModalClose === 'function') scenModalClose();
  if (id === 'play') {
    scenActive = null; scenGate = null;
    if (typeof scenWhyHide === 'function') scenWhyHide();
    if (typeof scenPanel === 'function') scenPanel();
    if (typeof resetGameState === 'function') resetGameState();   // 毕业进正片 = 全新一局
    if (typeof showCommanderScreen === 'function') showCommanderScreen();
    try { if (typeof history !== 'undefined' && history.replaceState) history.replaceState(null, '', '#play'); } catch (e) {}
    return;
  }
  const def = SCEN.find(s => s.id === id);
  if (!def) return;
  scenStart(id);
  try { if (typeof history !== 'undefined' && history.replaceState) history.replaceState(null, '', '#scen=' + id); } catch (e) {}
}
function scenHome() {
  try { if (typeof history !== 'undefined' && history.replaceState) history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  if (typeof scenModalClose === 'function') scenModalClose();
  scenActive = null; scenGate = null;
  if (typeof scenWhyHide === 'function') scenWhyHide();
  if (typeof scenPanel === 'function') scenPanel();
  if (typeof resetGameState === 'function') resetGameState();
  const ss = document.getElementById && document.getElementById('start-screen');
  if (ss && ss.classList) ss.classList.remove('hidden');
  const cs = document.getElementById && document.getElementById('commander-screen');
  if (cs && cs.classList) cs.classList.add('hidden');
}
function scenMenu() {
  if (typeof location !== 'undefined' && location.hash !== '') { scenHome(); return; }
  scenOpenMenu();
}
function scenOpenMenu() {
  if (typeof document === 'undefined' || !document.body) return;
  const help = document.getElementById && document.getElementById('help-modal');
  if (help && help.classList) help.classList.add('hidden');
  scenModalClose();
  const m = document.createElement('div');
  m.id = 'scen-modal';
  const rowsFor = (list) => list.map(s =>
    `<div class="scen-row"><span>${scenDone[s.id] ? '☑' : '☐'} ${s.name}</span>` +
    `<button data-id="${s.id}">${scenDone[s.id] ? '再练一次' : '进入'}</button></div>`).join('');
  m.innerHTML = `<div id="scen-box"><h3>教学演练</h3>` +
    `<div class="scen-group-title">快速教程 · 默认连播（约 10 分钟）</div>${rowsFor(SCEN_QUICK)}` +
    `<div class="scen-group-title">完整训练场 · 自由选修</div>${rowsFor(SCEN_ADVANCED)}` +
    `<div class="scen-group-title">画面试演</div>${rowsFor([RAM_PREVIEW])}` +
    `<div id="scen-btns"><button data-reset="1">重置快速教程</button>` +
    `<button data-close="1">返回</button></div></div>`;
  document.body.appendChild(m);
  m.querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', () => scenGo(b.dataset.id)));
  // 重置 = 清空课时进度并立即重播（强制结束当前局）——替代原帮助页「重置新手教程」按钮
  const rst = m.querySelector('button[data-reset]');
  if (rst) rst.addEventListener('click', () => {
    scenModal('重新开始快速教程', '将清空四章快速教程进度，<b>结束当前这一局</b>，从摆脱追兵重新开始。确定吗？', [
      { t: '确定，重新开始', cb: () => { if (typeof tutorialReset === 'function') tutorialReset(); scenGo('quick-world'); } },
      { t: '取消', cb: () => scenOpenMenu() },
    ]);
  });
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
      // 勾选引导：默认只连播四章快速教程；完整训练场从手册中自由进入。
      if (tutEnabled) scenGo('quick-world');
    });
  });
}

/* ---------------- 实战态势板 + 地图追踪箭头 ----------------
 * 只陈述威胁、动静与线索；终局摘要展示玩家主动选定的条件，不替玩家下达路线命令。玩家主动追踪后才显示箭头，
 * 同一张卡会随战局更新，但系统不会自动改追踪类别。 */
function situationNearest(list, from, distanceFn) {
  let best = null, bd = Infinity;
  for (const o of list) {
    const d = distanceFn ? distanceFn(o) : Math.hypot(o.x - from.x, o.y - from.y);
    if (!Number.isFinite(d)) continue;
    if (d < bd) { best = o; bd = d; }
  }
  return best ? { item: best, dist: bd } : null;
}

function situationDirection(x, y) {
  const dx = x - S.player.x, dy = y - S.player.y;
  return ((dy < 0 ? '北' : dy > 0 ? '南' : '') + (dx < 0 ? '西' : dx > 0 ? '东' : '')) || '附近';
}

/* ---------------- 机会卡：已知目标与可通行路线 ----------------
 * situationCards 与 situationOpportunityTrace 共用同一套派生：
 * 只经过玩家已知的节点和当前实际开放的边；迷雾、未来跳岛与反冲都不进入路线。
 * 路线只表示“路通”，不判断敌军安全，也不要求当前 AP 足够。 */
function situationMidRoomUseful(r) {
  return !!(r && !r.collapsed && (r.omen || r.resource || r.shop
    || (r.crack && !r.crackUsed) || r.tunnel));
}
function situationLowerPlatformUseful(p) {
  return !!(p && (p.tribe > 0 || p.treasure || p.echo));
}
function situationUpperIslandUseful(i) {
  if (!i) return false;
  if ((i.type === 'dragoon' || i.type === 'bomber') && (i.stock || 0) > 0) return true;
  if (i.type === 'watchtower' && !i.watchDefeated) return true;
  return !!(i.treasure || i.boon || i.crack || i.tunnel);
}
function situationMidRoomKnown(r, distP) {
  if (!r || r.collapsed) return false;
  if (r.x === S.player.x && r.y === S.player.y) return true;
  if (S.explored && S.explored.has(idx(r.x, r.y))) return true;
  const d = (distP || bfsDist(S.player.x, S.player.y))[idx(r.x, r.y)];
  return Number.isFinite(d) && d <= CONFIG.VISION;
}
function situationMidRoomLabel(r) {
  const parts = [];
  if (r.resource) parts.push('资源房');
  if (r.shop) parts.push('商店');
  if (r.crack && !r.crackUsed) parts.push('可用裂缝');
  if (r.tunnel) parts.push('甬道');
  if (r.omen) parts.push('异象');
  return parts.join('、') || '机会';
}
function situationLowerPlatformLabel(p) {
  const parts = [];
  if (p.tribe > 0) {
    const info = typeof TRIBE_INFO !== 'undefined' ? TRIBE_INFO[p.tribeKind] : null;
    parts.push(info ? `部落·${info.name}` : '部落');
  }
  if (p.treasure) parts.push('宝藏台');
  if (p.echo) parts.push('回声台');
  return parts.join('、') || '机会';
}
function situationUpperIslandLabel(i) {
  const parts = [];
  if (i.type === 'dragoon') parts.push('龙骑士招募岛');
  if (i.type === 'bomber') parts.push('投弹手招募岛');
  if (i.type === 'watchtower') parts.push('巡天台');
  if (i.treasure) parts.push('矿藏');
  if (i.boon) {
    const b = typeof skyBoon === 'function' ? skyBoon(i.boon) : null;
    parts.push(b ? `天恩·${b.name}` : '天恩');
  }
  if (i.crack) parts.push(`${i.crack} 级裂缝`);
  if (i.tunnel) parts.push('甬道');
  return parts.join('、') || '机会';
}

/* 玩家主动锁定的机会目标；只存在现有 S.goalTarget，不新增存档字段。 */
function situationOpportunityLock() {
  if (typeof S === 'undefined' || S.trackedSituation !== 'opportunity') return null;
  const lock = S.goalTarget;
  return lock && lock.layer === S.layer ? lock : null;
}

/* 中层：格中心坐标；合并房内部免费通行，只有进入另一合房才检查容量。 */
function situationMidOpportunity(locked) {
  if (typeof S === 'undefined' || !Array.isArray(S.rooms) || !S.rooms.length) return null;
  const p = S.player, W = CONFIG.W, H = CONFIG.H;
  const start = room(p.x, p.y);
  if (!start) return null;
  const distP = bfsDist(p.x, p.y);
  const total = armyTotal();
  const dist = new Array(W * H).fill(Infinity);
  const prev = new Map();
  const sk = idx(p.x, p.y);
  dist[sk] = 0;
  prev.set(sk, null);
  const q = [start];
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi], baseD = dist[idx(cur.x, cur.y)];
    for (const [dx, dy] of Object.values(DIRS)) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inMap(nx, ny) || !edgeOpen(cur.x, cur.y, nx, ny)) continue;
      if (S.goldWalls && S.goldWalls[edgeKey(cur.x, cur.y, nx, ny)]) continue;
      const next = room(nx, ny);
      if (!next || next.collapsed || next.base) continue;
      if (!situationMidRoomKnown(next, distP)) continue;
      if (masterRoom(cur) !== masterRoom(next) && total > roomCap(masterRoom(next))) continue;
      const nk = idx(nx, ny);
      if (dist[nk] !== Infinity) continue;
      dist[nk] = baseD + 1;
      prev.set(nk, idx(cur.x, cur.y));
      q.push(next);
    }
  }
  const pathTo = (r) => {
    const path = [];
    let cur = idx(r.x, r.y), guard = 0;
    while (cur !== null && cur !== undefined && guard++ <= W * H) {
      path.push({ x: (cur % W) + 0.5, y: Math.floor(cur / W) + 0.5 });
      cur = prev.has(cur) ? prev.get(cur) : null;
    }
    return path.reverse();
  };
  const build = (r) => {
    const reachable = dist[idx(r.x, r.y)] !== Infinity;
    return {
      layer: 'mid',
      target: { layer: 'mid', x: r.x, y: r.y },
      worldTarget: { x: r.x + 0.5, y: r.y + 0.5 },
      label: situationMidRoomLabel(r),
      path: reachable ? pathTo(r) : [],
      reachable,
      status: reachable ? 'ok' : total > roomCap(masterRoom(r)) ? 'capacity' : 'blocked',
    };
  };
  if (locked) {
    if (!Number.isInteger(locked.x) || !Number.isInteger(locked.y) || !inMap(locked.x, locked.y)) return null;
    const r = room(locked.x, locked.y);
    if (!situationMidRoomUseful(r) || !situationMidRoomKnown(r, distP)) return null;
    return build(r);
  }
  const list = S.rooms.filter(r => situationMidRoomUseful(r) && situationMidRoomKnown(r, distP)).map(build);
  const open = list.filter(s => s.reachable)
    .sort((a, b) => dist[idx(a.target.x, a.target.y)] - dist[idx(b.target.x, b.target.y)]
      || a.target.y - b.target.y || a.target.x - b.target.x);
  if (open.length) return open[0];
  return list.slice().sort((a, b) =>
    Math.abs(a.target.x - p.x) + Math.abs(a.target.y - p.y)
    - Math.abs(b.target.x - p.x) - Math.abs(b.target.y - p.y))[0] || null;
}

/* 下层：只沿已见平台与未断裂通道寻路；目标本身也必须已经见过。 */
function situationLowerOpportunity(locked) {
  const L = S.lower;
  if (!L || !Array.isArray(L.platforms) || !Array.isArray(L.edges)) return null;
  const cur = lowerPlat(L.plat);
  if (!cur) return null;
  const known = (p) => !!p && (p.id === L.plat || p.seen);
  const dist = {}, prev = {};
  dist[cur.id] = 0;
  prev[cur.id] = null;
  const q = [cur.id];
  for (let qi = 0; qi < q.length; qi++) {
    const id = q[qi], pl = lowerPlat(id);
    if (!pl) continue;
    for (const e of L.edges) {
      if (!e || e.broken) continue;
      const nb = e.a === id ? e.b : e.b === id ? e.a : null;
      if (nb === null) continue;
      const np = lowerPlat(nb);
      if (!known(np) || dist[nb] !== undefined) continue;
      dist[nb] = dist[id] + 1;
      prev[nb] = id;
      q.push(nb);
    }
  }
  const pathTo = (id) => {
    const path = [];
    let curId = id, guard = 0;
    while (curId !== null && curId !== undefined && guard++ <= L.platforms.length + 1) {
      const pl = lowerPlat(curId);
      if (!pl) break;
      path.push({ x: pl.x, y: pl.y });
      curId = Object.prototype.hasOwnProperty.call(prev, curId) ? prev[curId] : null;
    }
    return path.reverse();
  };
  const build = (p) => {
    const reachable = dist[p.id] !== undefined;
    return {
      layer: 'lower',
      target: { layer: 'lower', id: p.id },
      worldTarget: { x: p.x, y: p.y },
      label: situationLowerPlatformLabel(p),
      path: reachable ? pathTo(p.id) : [],
      reachable,
      status: reachable ? 'ok' : 'blocked',
    };
  };
  if (locked) {
    if (!Number.isInteger(locked.id)) return null;
    const p = L.platforms[locked.id];
    if (!p || !p.seen || !situationLowerPlatformUseful(p)) return null;
    return build(p);
  }
  const list = L.platforms.filter(p => p.seen && situationLowerPlatformUseful(p)).map(build);
  const open = list.filter(s => s.reachable)
    .sort((a, b) => dist[a.target.id] - dist[b.target.id] || a.target.id - b.target.id);
  if (open.length) return open[0];
  return list.slice().sort((a, b) =>
    Math.hypot(a.worldTarget.x - cur.x, a.worldTarget.y - cur.y)
    - Math.hypot(b.worldTarget.x - cur.x, b.worldTarget.y - cur.y))[0] || null;
}

/* 上层：全图位置公开，但只画当前能确定的单程直航；不把中途岛或未来推岛算成航线。 */
function situationUpperOpportunity(locked) {
  const U = S.upper;
  if (!U || !Array.isArray(U.islands)) return null;
  const cur = skyIsl(U.playerIsl);
  const build = (i) => {
    const here = !!(cur && cur.id === i.id);
    let reachable = false, path = [], status = 'blocked';
    if (here) {
      reachable = true;
      path = [{ x: i.x, y: i.y }];
      status = 'ok';
    } else if (cur && cur.ferry === 'alive') {
      const cost = ferryCost(skyDist(cur, i), cur, i);
      if (cost === null) status = 'range';
      else {
        reachable = true;
        path = [{ x: cur.x, y: cur.y }, { x: i.x, y: i.y }];
        status = 'ok';
      }
    } else if (cur) status = 'ferry';
    return {
      layer: 'upper',
      target: { layer: 'upper', id: i.id },
      worldTarget: { x: i.x, y: i.y },
      label: situationUpperIslandLabel(i),
      path,
      reachable,
      status,
    };
  };
  if (locked) {
    const i = U.islands.find(x => x && x.id === locked.id);
    if (!i || !situationUpperIslandUseful(i)) return null;
    return build(i);
  }
  const list = U.islands.filter(i => i && i.id !== U.playerIsl && situationUpperIslandUseful(i)).map(build);
  const distFromCur = (i) => cur ? skyDist(cur, i) : 0;
  const open = list.filter(s => s.reachable).sort((a, b) => {
    const ia = skyIsl(a.target.id), ib = skyIsl(b.target.id);
    const ca = cur ? ferryCost(distFromCur(ia), cur, ia) : null;
    const cb = cur ? ferryCost(distFromCur(ib), cur, ib) : null;
    return (ca === null ? Infinity : ca) - (cb === null ? Infinity : cb)
      || distFromCur(ia) - distFromCur(ib) || a.target.id - b.target.id;
  });
  if (open.length) return open[0];
  return list.slice().sort((a, b) => distFromCur(skyIsl(a.target.id)) - distFromCur(skyIsl(b.target.id))
    || a.target.id - b.target.id)[0] || null;
}

/* 三层统一入口：无锁定时选最优先机会（可到优先，其次最近的已发现目标）。 */
function situationOpportunitySelection(lockedTarget) {
  if (typeof S === 'undefined' || S.over || !S.commander) return null;
  if (S.layer === 'upper' && S.upper) return situationUpperOpportunity(lockedTarget);
  if (S.layer === 'lower' && S.lower) return situationLowerOpportunity(lockedTarget);
  return situationMidOpportunity(lockedTarget);
}
function situationOpportunityText(sel) {
  if (!sel) return '暂未发现可定位机会';
  if (sel.reachable) return `${sel.label}｜${S.layer === 'upper' ? '直航可达' : '已知通路可达'}`;
  if (S.layer === 'upper') {
    return `${sel.label}｜航线受限（${sel.status === 'ferry' ? '本岛摆渡人不在' : '超出当前航程'}）`;
  }
  if (sel.status === 'capacity') return `${sel.label}｜已知道路不通（房间容量不足）`;
  return `${sel.label}｜已知道路不通`;
}

/* 小地图消费接口：只在玩家手动追踪机会且目标仍有效时返回世界坐标路线。
 * 每次调用都按当前状态重算，避免慢一帧或保留已消耗目标。 */
function situationOpportunityTrace() {
  if (typeof S === 'undefined' || S.over || !S.commander) return null;
  if (S.trackedSituation !== 'opportunity') return null;
  if (typeof scenActive !== 'undefined' && scenActive && !scenActive.finished) return null;
  const lock = S.goalTarget;
  if (!lock || lock.layer !== S.layer) return null;
  const sel = situationOpportunitySelection(lock);
  if (!sel) return null;
  return {
    layer: S.layer,
    target: sel.worldTarget,
    path: sel.path,
    reachable: !!sel.reachable,
  };
}

/* 动静保留两天：态势板与小地图菱形严格读取同一批情报。 */
function situationRecentNoise() {
  return (S.noisePings || []).filter(np => S.day - np.day <= 2)
    .sort((a, b) => b.day - a.day || b.id - a.id);
}


/* 终局摘要只展示玩家选定的路线；选择不约束行动，也不替玩家推荐路线。 */
const CAMPAIGN_ROUTES = [
  ['retreat', '撤离'], ['engineering', '工程破城'], ['sky', '巡天台内应'],
  ['earth', '地脉突袭'], ['surrender', '断粮请降'],
];
function campaignRoute() {
  return CAMPAIGN_ROUTES.some(([id]) => id === S.campaignRoute) ? S.campaignRoute : 'retreat';
}
function campaignKnownRoomTarget(predicate) {
  const known = S.rooms.filter(r => !r.collapsed && S.explored.has(idx(r.x, r.y)) && predicate(r));
  const nearest = situationNearest(known, S.player);
  return nearest ? { layer: 'mid', x: nearest.item.x, y: nearest.item.y } : null;
}
function campaignRouteState(cards) {
  const route = campaignRoute(), name = CAMPAIGN_ROUTES.find(([id]) => id === route)[1];
  const base = { layer: 'mid', x: S.basePos.x, y: S.basePos.y };
  const army = armyTotal(), wall = baseWallStat();
  const U = S.upper, L = S.lower;
  const islands = U && Array.isArray(U.islands) ? U.islands : [];
  const ports = islands.filter(i => i.assimilated).length;
  const watch = islands.find(i => i.id === U.watchtowerId);
  let current, next, details, target = null;
  if (route === 'retreat') {
    const marker = nearestGate(S.player);
    const exits = retreatGates().map(g => `(${g.x},${g.y})`).join('、');
    current = S.retreat ? '撤退点已开放' : `第 ${S.day} 天｜距开放 ${Math.max(0, CONFIG.RETREAT_DAY - S.day)} 天`;
    if (!marker) next = `第 ${CONFIG.RETREAT_WARN} 天公开密道位置`;
    else {
      target = { layer: 'mid', x: marker.x, y: marker.y };
      next = !S.retreat ? `等第 ${CONFIG.RETREAT_DAY} 天开放｜密道 (${marker.x},${marker.y})`
        : S.layer !== 'mid' ? `返回地面，前往 (${marker.x},${marker.y})`
        : UI.mid.can('retreat') ? '在此选择「全身而退」'
        : `前往撤退点 (${marker.x},${marker.y})`;
    }
    details = `第 ${CONFIG.RETREAT_WARN} 天标定双门${exits}，第 ${CONFIG.RETREAT_DAY} 天开放。接应营寨可传至近门三步外，触发警报，仍可攻城。与任意出口同处可通行大房间，点「全身而退」免费离开。`;
  } else if (route === 'engineering') {
    current = `${wall.breached ? '已有破口' : '尚无破口'}｜正规军 ${army}，驻军 ${S.garrison}`;
    if (!wall.breached) {
      next = S.bombs > 0 || siegeRamDurability() > 0 ? '到王城外，用炸弹或攻城槌打开金墙'
        : '取得炸弹或攻城槌，打开一面金墙';
      target = S.bombs > 0 || siegeRamDurability() > 0 ? base
        : campaignKnownRoomTarget(r => r.resource || r.shop);
    } else {
      next = S.layer === 'mid' ? '从破口进入王城，正规军总攻' : '返回地面，从破口发动正规军总攻';
      target = base;
    }
    details = '王城坐标公开。工程破城需打开至少一面金墙，再由正规军击败驻军；普通金墙耐久2，铁壁金墙耐久3，一锤减1，一弹减2。箭楼与军械库可以先削弱，但不是额外胜利条件。'
      + `现有炸弹 ${S.bombs || 0} 枚，攻城槌可撞 ${siegeRamDurability()} 次；总攻仍需承受未关闭的箭雨与驻军。`;
  } else if (route === 'sky') {
    current = `安全港 ${ports}/3｜${watch && watch.watchDefeated ? '内应已取得' : '内应未取得'}`;
    if (ports < 3) {
      next = U ? `在上层建安全港，还差 ${3 - ports} 座` : '进入上层，建成三座安全港';
      const cur = S.layer === 'upper' && U ? islands.find(i => i.id === U.playerIsl) : null;
      target = cur && !cur.assimilated && cur.ferry === 'alive' ? { layer: 'upper', id: cur.id }
        : S.layer === 'mid' ? campaignKnownRoomTarget(r => r.crack && !r.crackUsed) : null;
    } else if (watch && !watch.watchDefeated) {
      next = S.layer === 'upper' && U.playerIsl === watch.id ? '击败巡天台守卫，取得内应' : '抵达巡天台，击败守卫取得内应';
      target = { layer: 'upper', id: watch.id };
    } else {
      const gateDir = S.siegeSideGate && DIRS[S.siegeSideGate.dir];
      next = S.siegeSideGate ? '从侧门进入王城，仍需正规军总攻'
        : wall.breached ? '箭楼内应不代替总攻：从破口进城'
        : '箭楼内应不代替破城：仍需打开金墙';
      target = gateDir ? { layer: 'mid', x: S.basePos.x + gateDir[0], y: S.basePos.y + gateDir[1] } : base;
    }
    details = `上层建成三座安全港后，抵达巡天台并用 2 行动点击败守卫，选择关闭箭楼，或打开一面永久侧门并一次性削减最多 ${SKY.SIDE_GATE_GARRISON_LOSS} 名驻军（不低于驻军下限；已低于下限不会增兵）。侧门不关闭箭楼、不改变攻防倍率；两种内应都仍需正规军总攻夺城。安全港建设每座 2 行动点、3 失落币，摆渡人须存活。`;
  } else if (route === 'earth') {
    const veinKnown = L && (L.rage >= 70 || L.veinStoryRevealed);
    const veinId = L && (L.veinLinked ? L.veinNode : L.royalVein);
    const vein = veinKnown && L.platforms.find(p => p.id === veinId);
    const veinTarget = vein ? { layer: 'lower', id: vein.id } : null;
    const minimumCost = earthSiegeMinimumCost(), assaultCost = earthSiegeCost('assault');
    current = L ? L.underpassUsed ? `本趟已使用｜正规军 ${army}`
      : `怨气 ${L.rage}/70｜${L.veinLinked ? '地脉已接通' : '地脉未接通'}｜部落兵 ${L.conquered}（当前最低 ${minimumCost}，王庭 ${assaultCost}）`
      : `正规军 ${army}｜甬道剩 ${3 - S.tunnelsUsed} 次`;
    if (!L) {
      const disabled = [];
      if (S.siegeArrowDisabled) disabled.push('箭楼已停火');
      if (!S.arsenalActive) disabled.push('军械库已毁');
      if (disabled.length) current = `${disabled.join('、')}｜${current}`;
      if (disabled.length || S.tunnelsUsed >= 3) {
        next = wall.breached ? '从王城破口发动地面总攻' : '用炸弹或攻城槌破墙，再发动地面总攻';
        target = base;
      } else {
        next = '进入下层，准备地脉突袭';
        target = campaignKnownRoomTarget(r => r.tunnel);
      }
    } else if (L.underpassUsed) {
      next = '本趟不可重复；若只破设施，仍需地面总攻';
      target = base;
    } else if (L.rage < 70) next = '怨气达到 70，地脉才可接通与突袭';
    else if (!L.veinLinked) {
      next = '用裂渊聚廊接通已显现的王城地脉';
      target = veinTarget;
    } else if (L.conquered < minimumCost) {
      next = `当前可用目标需 ${minimumCost} 名部落兵，还差 ${minimumCost - L.conquered} 人${minimumCost === assaultCost ? '；设施均已处理' : ''}`;
      const tribe = situationNearest(L.platforms.filter(p => p.seen && p.tribe > 0), lowerPlat(L.plat));
      target = tribe ? { layer: 'lower', id: tribe.item.id } : null;
    } else {
      let available = `可突袭设施，王庭还差 ${assaultCost - L.conquered} 名部落兵`;
      if (L.conquered >= assaultCost) {
        const forecast = earthSiegeForecast('assault');
        const powers = `王庭战力：我 ${forecast.playerPower} / 敌 ${forecast.enemyPower}`;
        available = forecast.won ? `${powers}，预计胜利，可直取王庭`
          : `${powers}，预计战败，${minimumCost < assaultCost ? '可查看设施战况' : '建议先回地面整军'}`;
      }
      next = L.plat !== L.veinNode ? `前往已接通的地脉平台；${available}` : available;
      target = veinTarget;
    }
    details = `须站在下层已接通的王城地脉平台，怨气至少 70；箭楼或军械库各牺牲 ${earthSiegeCost('arrow')} 名已归顺部落兵，王庭 ${assaultCost} 名，确认后怨气 +5（最高 100）。有 ${earthSiegeCost('arrow')} 至 ${assaultCost - 1} 名且尚有可用设施时，可突袭设施，但王庭灰显并说明缺口；设施均已处理则最低需 ${assaultCost} 名。取消不扣兵、不加怨、不占机会。本趟只能使用一次，攻击设施也用掉机会；设施受挫不退代价，残部撤回，不触发护命，王庭失败直接终局。所有目标均由实际正规军（当前 ${army} 人）作战，不是本趟怨魂军团；直取王庭${CONFIG.EARTH_ASSAULT_BONUS > 0 ? `突袭战力 +${Math.round(CONFIG.EARTH_ASSAULT_BONUS * 100)}%，` : ''}绕过金墙、箭雨和兵种克制，仍需击败驻军。未显现的地脉不显示位置。`;
  } else {
    const limit = surrenderGarrisonLimit(), denied = S.supplyDenied || 0, heavy = S.supplyHeavyDenied || 0;
    const qualified = denied >= CONFIG.SURRENDER_SUPPLY_NEED && heavy >= 1;
    const nights = S.supplyStarveNights || 0;
    const supply = cards.find(c => c.id === 'noise' && /^(重载|普通)车队/.test(c.text));
    const supplyTarget = supply ? supply.target : null;
    current = `${qualified ? supplyStarvationText() : `截车 ${denied}/${CONFIG.SURRENDER_SUPPLY_NEED}（重载 ${heavy}/1）`}`
      + `｜驻军 ${S.garrison}（需 1–${limit}）`;
    if (!qualified) {
      next = heavy < 1 ? `截断 ${CONFIG.SURRENDER_SUPPLY_NEED} 支车队，须含 1 支重载`
        : `继续截车，还差 ${CONFIG.SURRENDER_SUPPLY_NEED - denied} 支`;
      if (!hasRemainingSupply()) next = '已无后续车队，改走攻城或撤离';
      target = supplyTarget;
    } else if (!isSupplyStarving()) {
      next = hasRemainingSupply() ? '再截任意一支车队，恢复断粮；已累计夜数保留'
        : '已无后续车队，改走攻城或撤离';
      target = supplyTarget;
    } else if (nights < CONFIG.SURRENDER_BLOCKADE_NIGHTS) {
      next = `阻止补给入城，还需 ${CONFIG.SURRENDER_BLOCKADE_NIGHTS - nights} 个地面世界夜`
        + (S.layer === 'lower' ? '；下层本地夜不计，返回时结算' : '');
      target = supplyTarget;
    } else if (!surrenderReady()) {
      next = S.garrison <= 0 ? '驻军已空，不能劝降；另选夺城入口'
        : `维持断粮，驻军还需减少 ${S.garrison - limit}`;
      target = S.garrison <= 0 ? base : supplyTarget;
    } else {
      next = S.layer !== 'mid' || !baseDiplomacyAccess() ? '到中层王城城墙外，选择「孤城劝降」'
        : S.ap < 1 ? '需 1 行动点，选择「孤城劝降」' : '条件已齐，选择「孤城劝降」';
      target = base;
    }
    details = `累计截断至少 ${CONFIG.SURRENDER_SUPPLY_NEED} 支车队（至少一支重载；现 ${denied} 支、重载 ${heavy} 支）后取得封锁资格。断粮实际生效累计 ${CONFIG.SURRENDER_BLOCKADE_NIGHTS} 个地面世界夜，且当前仍断粮、驻军为 1–${limit}${limit === 100 ? '（故事赦免已生效；通常为 90）' : '（故事赦免时上限为 100）'}，即可劝降，无固定日期。断粮每世界夜最多减 ${hungerLoss()} 驻军，最低 ${CONFIG.STARVE_FLOOR}；已低于下限不增兵，仍累计夜数，不会自动获胜。补给真正入城才暂停断粮和计夜，保留已累计夜数；再截任意一车恢复。上层过夜计一次；下层本地夜不计，真实返回时按外界流逝夜数结算。在中层与城外相邻格同处可通行大房间，花 1 行动点劝降；先免费走到城外，无需破墙。补给名义出发日为第 7、14、21、28 天，上一批仍在途中则延后，清空后每次只出发一批。`;
  }
  return { id: 'campaign', route, name, current, next, details, target };
}
function campaignProgressHtml(state) {
  const c = state || campaignRouteState(situationCards());
  return `<div class="campaign-current">${c.current}</div>`
    + (c.target ? `<button type="button" class="campaign-next${S.trackedSituation === c.id ? ' tracked' : ''}" data-sit="${c.id}">下一项：${c.next}<span class="sit-track">${S.trackedSituation === c.id ? '取消' : '定位'}</span></button>`
      : `<div class="campaign-next">下一项：${c.next}</div>`);
}

function situationCards() {
  if (typeof S === 'undefined' || S.over || !S.commander) return [];
  if (S.layer === 'upper' && S.upper) {
    const U = S.upper, cur = skyIsl(U.playerIsl);
    const sight = SKY.COST_DIST[2] * (U.ferryBoost ? 1.5 : 1);
    const knownEnemies = U.enemies.filter(e => isCmdr('bai') || skyDist(cur, skyIsl(e.isl)) <= sight);
    const foe = situationNearest(knownEnemies.map(e => {
      const i = skyIsl(e.isl); return { x: i.x, y: i.y, id: i.id, size: skyEnemyThreat(e) };
    }), cur);
    const lock = situationOpportunityLock();
    const lockedOpp = lock ? situationOpportunitySelection(lock) : null;
    const opp = lockedOpp || situationOpportunitySelection();
    return [
      { id: 'threat', kind: 'threat', title: '威胁', text: foe
        ? `追兵约 ${Math.ceil(foe.dist)} 格｜规模 ${foe.item.size}｜警戒 ${U.alert || 0}`
        : `视野内无追兵｜警戒 ${U.alert || 0}`,
        target: foe ? { layer: 'upper', id: foe.item.id } : null },
      { id: 'opportunity', kind: 'opportunity', title: '机会', text: situationOpportunityText(opp),
        target: opp ? opp.target : null, opportunityLocked: !!lockedOpp },
    ];
  }
  if (S.layer === 'lower' && S.lower) {
    const L = S.lower, cur = lowerPlat(L.plat);
    const hopDist = lowerBfs(L.plat);
    const rebelInfo = (L.rebels || []).map(e => {
      normalizeRebel(e);
      const p = lowerPlat(e.plat);
      return { x: p.x, y: p.y, id: p.id, size: e.size, stage: e.stage, intent: rebelIntentText(e), isolated: e.isolated };
    });
    const rebels = situationNearest(rebelInfo, cur, e => hopDist[e.id]);
    const missions = L.rebels.filter(r => r.mission && !r.isolated).map(r => '#' + r.plat + '→' + rebelIntentText(r));
    for (const e of L.edges) if (e.reopenDay) missions.push('#' + e.a + '至#' + e.b + ' 第' + e.reopenDay + '天恢复');
    const isolatedRebel = !rebels ? rebelInfo.find(e => e.isolated || hopDist[e.id] === undefined) : null;
    const polluted = L.platforms.filter(p => isPlatformPolluted(p, L)).length;
    const convergence = typeof rebelIntentSegments === 'function'
      ? rebelIntentSegments(L).filter(seg => seg.count > 1).sort((a, b) => b.size - a.size)[0]
      : null;
    const lock = situationOpportunityLock();
    const lockedOpp = lock ? situationOpportunitySelection(lock) : null;
    const opp = lockedOpp || situationOpportunitySelection();
    return [
      { id: 'threat', kind: 'threat', title: '威胁', text: missions.length ? missions.join('；') : rebels
        ? `叛军 ${rebels.item.size}｜${REBEL_STAGE_NAME[rebels.item.stage]}｜距 ${rebels.dist} 跃迁${rebels.item.isolated ? '｜已隔离' : `｜明夜→${rebels.item.intent}`}${convergence ? `｜#${convergence.to} 会合 ${convergence.count} 支/约 ${convergence.size} 魂` : ''}${polluted ? `｜污染 ${polluted}` : ''}`
        : isolatedRebel
          ? `叛军 ${isolatedRebel.size}｜已隔离${polluted ? `｜污染 ${polluted}` : '｜持续衰减'}`
          : `怨气 ${L.rage}｜无叛军${polluted ? `｜污染 ${polluted}` : ''}｜剩 ${Math.max(0, ABYSS.MAX_DAY - L.day + 1)} 天`,
        target: rebels ? { layer: 'lower', id: rebels.item.id }
          : isolatedRebel ? { layer: 'lower', id: isolatedRebel.id } : null },
      { id: 'opportunity', kind: 'opportunity', title: '机会', text: situationOpportunityText(opp),
        target: opp ? opp.target : null, opportunityLocked: !!lockedOpp },
    ];
  }

  const p = S.player;
  const active = S.enemies.filter(e => !e.guard);
  const hunters = active.filter(e => e.role !== 'supply');
  const distP = bfsDist(p.x, p.y);
  const enemyDist = bfsDistEnemy(p.x, p.y);
  const visibleHunters = hunters.filter(e => situationEnemyVisible(e, distP));
  const visibleSupply = active.filter(e => e.role === 'supply' && situationEnemyVisible(e, distP));
  const foeReachable = situationNearest(visibleHunters, p, e => enemyDist[idx(e.x, e.y)]);
  const blockedFoe = !foeReachable
    ? situationNearest(visibleHunters, p)?.item : null;
  const foe = foeReachable ? foeReachable.item : blockedFoe;
  const supplyNearest = situationNearest(visibleSupply, p, e => distP[idx(e.x, e.y)]);
  const supply = supplyNearest && supplyNearest.item;
  const gates = active.filter(e => e.role === 'supply' && typeof supplyGateOpen === 'function' && supplyGateOpen(e))
    .map(e => ({ e, x: e.gate.x, y: e.gate.y }));
  const gateNearest = situationNearest(gates, p, g => distP[idx(g.x, g.y)]);
  const gate = gateNearest && gateNearest.item;
  const lock = situationOpportunityLock();
  const lockedOpp = lock ? situationOpportunitySelection(lock) : null;
  const opp = lockedOpp || situationOpportunitySelection();
  const recentNoise = situationRecentNoise();
  const latestNoise = recentNoise[0];
  const foeType = foe ? (TYPE_CN[foe.type] || '敌军') : '';
  const foePower = foe
    ? previewBattle(foe.size, foe.type, { layer: 'mid', room: masterRoom(room(foe.x, foe.y)) }).enemyPower
    : 0;
  const gatePower = gate
    ? previewBattle(gate.e.size, gate.e.type, { layer: 'mid', room: masterRoom(room(gate.e.x, gate.e.y)) }).enemyPower
    : 0;
  const threatText = foe
    ? `${foe.role === 'scout' ? '斥候' : foe.role === 'blocker' ? '堵截队' : '追兵'}·${foeType}｜${foe.size} 人·战力 ${foePower}｜(${foe.x},${foe.y})`
      + (foeReachable
        ? `｜距 ${foeReachable.dist} 步`
        : '｜当前断路；今夜可能施工')
    : hunters.length
      ? '视野内无追兵｜远处未知'
      : '暂无追兵';
  const warnings = campWarnings(enemyDist);
  const noiseText = gate
    ? `重载车队｜护卫 ${gate.e.size}·战力 ${gatePower}｜载货 ${gate.e.cargo}${(gate.e.loading || 0) > 0 ? `｜整备 ${gate.e.loading} 夜` : ''}｜关口 (${gate.x},${gate.y})`
    : supply
      ? `${supply.heavy || supply.gate ? '重载' : '普通'}车队｜(${supply.x},${supply.y})｜护卫 ${supply.size}｜载货 ${supply.cargo || 0}${supply.heavyDelay ? '｜下次地面行军停一夜' : ''}`
    : latestNoise
      ? `第 ${latestNoise.day} 天·${situationDirection(latestNoise.x, latestNoise.y)}｜${noiseLabel(latestNoise.kind)}${recentNoise.length > 1 ? `｜另有 ${recentNoise.length - 1} 处` : ''}`
      : '近两日无动静';
  const supplyQualified = (S.supplyDenied || 0) >= CONFIG.SURRENDER_SUPPLY_NEED && (S.supplyHeavyDenied || 0) >= 1;
  const supplyText = supplyQualified ? supplyStarvationText()
    : `断供 ${S.supplyDenied || 0}/${CONFIG.SURRENDER_SUPPLY_NEED}（重载 ${S.supplyHeavyDenied || 0}/1）`;
  return [
    { id: 'threat', kind: 'threat', title: '威胁', text: threatText + (warnings ? `｜今夜：${warnings}` : ''),
      target: foe ? { layer: 'mid', x: foe.x, y: foe.y } : null },
    { id: 'noise', kind: 'noise', title: '动静', text: `${noiseText}｜${supplyText}`,
      target: gate ? { layer: 'mid', x: gate.x, y: gate.y }
        : supply ? { layer: 'mid', x: supply.x, y: supply.y }
        : latestNoise ? { layer: 'mid', x: latestNoise.x, y: latestNoise.y } : null },
    { id: 'opportunity', kind: 'opportunity', title: '机会', text: situationOpportunityText(opp),
      target: opp ? opp.target : null, opportunityLocked: !!lockedOpp },
  ];
}

var goalShown = '';
/* 战场态势是可收起的短情报板；同一局内记住玩家的展开选择。 */
var goalCollapsed = false;
var scenGoalResizeBound = false;
function scenGoalScrollHint(el) {
  const collapsed = el.classList.contains('collapsed');
  const overflow = !collapsed && !el.classList.contains('scen-tutorial')
    && document.body.classList.contains('mobile-layout') && el.scrollHeight > el.clientHeight + 1;
  el.classList.toggle('has-overflow', overflow);
  const text = overflow
    ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 ? '上滑查看更多' : '下滑回看'
    : '';
  const hint = el.querySelector('.sit-hint');
  if (hint.textContent !== text) hint.textContent = text;
}
function scenPlaceGoalPanel() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  if (!scenGoalResizeBound && typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', scenPlaceGoalPanel);
    scenGoalResizeBound = true;
  }
  const goal = document.getElementById('goal-panel');
  if (!goal) return;
  const inLesson = typeof scenActive !== 'undefined' && scenActive && !scenActive.finished;
  goal.classList.toggle('scen-tutorial', !!inLesson);
  // 小屏先读附近威胁；移动原节点，保留终局菜单、展开状态和键盘阅读顺序。
  const route = goal.querySelector('.campaign-route-panel'), cards = goal.querySelector('.sit-content');
  const compact = !inLesson && document.body.classList.contains('mobile-layout');
  if (compact && route.nextElementSibling === cards) goal.insertBefore(cards, route);
  else if (!compact && cards.nextElementSibling === route) goal.appendChild(cards);
  scenGoalScrollHint(goal);
  if (!inLesson) {
    // 清掉教学期间的内联定位，恢复实战态势板原本的右上/移动端布局。
    goal.style.top = '';
    goal.style.left = '';
    return;
  }
  const prompt = document.getElementById('scen-panel');
  if (!prompt || !prompt.getBoundingClientRect) return;
  const r = prompt.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const gap = 8;
  const vw = (typeof window !== 'undefined' && window.innerWidth) || 1200;
  const vh = (typeof window !== 'undefined' && window.innerHeight) || 800;
  const gh = goal.offsetHeight || 180;
  const maxTop = Math.max(8, vh - gh - 8);
  goal.style.left = isMobileTouchLayout() ? '' : `${Math.round(Math.max(8, Math.min(r.left, vw - goal.offsetWidth - 8)))}px`;
  goal.style.top = `${Math.round(Math.min(r.bottom + gap, maxTop))}px`;
}
function scenGoalTick() {
  if (typeof document === 'undefined' || !document.body || !document.createElement) return;
  let el = document.getElementById('goal-panel');
  if (!S.commander || S.over) {
    if (el && el.remove) el.remove();
    S.goalTarget = null; goalShown = ''; return;
  }
  const cards = situationCards();
  if (!cards.length) { if (el && el.remove) el.remove(); S.goalTarget = null; return; }
  const inLesson = typeof scenActive !== 'undefined' && scenActive && !scenActive.finished;
  const campaign = inLesson ? null : campaignRouteState(cards);
  // 教学正在介绍态势板时保持展开，避免高亮只落在一条窄标题上。
  if (S.goalPanelDemo) goalCollapsed = false;
  if (!el) {
    el = document.createElement('div');
    el.id = 'goal-panel';
    // select 和 details 的节点只建立一次；战局刷新不打断原生菜单、焦点或展开状态。
    el.innerHTML = '<button class="sit-toggle" type="button" data-sit-toggle aria-expanded="true">'
      + '<b>战场态势</b><span class="sit-hint"></span><span class="sit-fold">▾</span></button>'
      + '<section class="campaign-route-panel"><label class="campaign-controls">终局条件 '
      + '<select data-campaign-route aria-label="查看终局条件">'
      + CAMPAIGN_ROUTES.map(([id, name]) => `<option value="${id}">${name}</option>`).join('')
      + '</select></label><div class="campaign-progress"></div>'
      + '<details class="campaign-details"><summary>完整条件</summary><div class="campaign-rules"></div></details>'
      + '<button type="button" class="campaign-brief"></button></section><div class="sit-content"></div>';
    goalShown = '';
    el.addEventListener('scroll', () => scenGoalScrollHint(el), { passive: true });
    el.querySelector('.campaign-details').addEventListener('toggle', () => scenGoalScrollHint(el));
    el.addEventListener('keydown', (e) => {
      // 原生 select 的方向键只切换选项，不能冒泡为地图行军。
      if (e.target && e.target.matches && e.target.matches('[data-campaign-route]')) e.stopPropagation();
    });
    el.addEventListener('change', (e) => {
      if (!e.target || !e.target.matches || !e.target.matches('[data-campaign-route]')) return;
      S.campaignRoute = e.target.value;
      // 更换展示路线不替玩家自动追踪新目标。
      if (S.trackedSituation === 'campaign') S.trackedSituation = null;
      goalShown = '';
      scenGoalTick();
      if (typeof drawMap === 'function') drawMap();
    });
    el.addEventListener('click', (e) => {
      const toggle = e.target && e.target.closest ? e.target.closest('[data-sit-toggle]') : null;
      if (toggle) {
        goalCollapsed = !goalCollapsed;
        scenGoalTick();
        return;
      }
      const hit = e.target && e.target.closest ? e.target.closest('[data-sit]') : null;
      if (!hit) return;
      const id = hit.getAttribute('data-sit');
      if (S.trackedSituation === id) {
        S.trackedSituation = null;
        S.goalTarget = null;
      } else {
        S.trackedSituation = id;
        if (id === 'opportunity') {
          // 选定即锁定这一个机会；之后即使别处变近也不改选。
          const sel = situationOpportunitySelection();
          S.goalTarget = sel ? sel.target : null;
          if (!S.goalTarget) S.trackedSituation = null;
        } else {
          S.goalTarget = null;   // 状态卡目标由下一次刷新沿用原有规则
        }
      }
      goalShown = '';
      scenGoalTick();
      if (typeof drawMap === 'function') drawMap();
    });
    document.body.appendChild(el);
  }
  // 原态势与终局摘要共用唯一追踪状态；情报失效便清除，不保留雾区坐标。
  const tracked = S.trackedSituation === 'campaign' ? campaign : cards.find(c => c.id === S.trackedSituation);
  // 机会目标被消耗、消失、失去已知资格或换层：只清追踪，不自动改选另一个。
  if (S.trackedSituation === 'opportunity' && (!tracked || !tracked.opportunityLocked)) S.trackedSituation = null;
  if (S.trackedSituation && (!tracked || !tracked.target)) S.trackedSituation = null;
  S.goalTarget = S.trackedSituation && tracked ? tracked.target : null;
  const routePanel = el.querySelector('.campaign-route-panel');
  routePanel.hidden = !campaign;
  const select = el.querySelector('[data-campaign-route]');
  if (select.value !== campaignRoute()) select.value = campaignRoute();
  const progress = campaign ? campaignProgressHtml(campaign) : '';
  const sig = S.layer + '|' + S.trackedSituation + '|' + progress
    + '|' + JSON.stringify(campaign) + '|' + JSON.stringify(cards);
  if (sig !== goalShown) {
    goalShown = sig;
    el.querySelector('.campaign-progress').innerHTML = progress;
    el.querySelector('.campaign-rules').textContent = campaign ? campaign.details : '';
    const brief = el.querySelector('.campaign-brief');
    brief.textContent = campaign ? `${campaign.name}：${campaign.next}` : '';
    brief.title = brief.textContent;
    brief.disabled = !campaign || !campaign.target;
    if (campaign && campaign.target) brief.setAttribute('data-sit', campaign.id);
    else brief.removeAttribute('data-sit');
    brief.classList.toggle('tracked', S.trackedSituation === 'campaign');
    el.querySelector('.sit-content').innerHTML = cards.map(c => {
      const on = S.trackedSituation === c.id;
      const track = on ? '取消' : c.target ? '定位' : '';
      return `<button type="button" class="sit-card sit-${c.kind}${on ? ' tracked' : ''}${track ? '' : ' no-track'}" data-sit="${c.id}">`
        + `<span class="sit-title">${c.title}</span><span class="sit-text">${c.text}</span>`
        + (track ? `<span class="sit-track">${track}</span>` : '') + '</button>';
    }).join('');
  }
  el.classList.toggle('collapsed', goalCollapsed);
  const toggle = el.querySelector('[data-sit-toggle]');
  toggle.setAttribute('aria-expanded', String(!goalCollapsed));
  toggle.querySelector('.sit-fold').textContent = goalCollapsed ? '▸' : '▾';
  scenPlaceGoalPanel();
}

/* 地图金色箭头：三层通用，只响应玩家在态势板里的主动追踪。 */
function drawGoalArrow() {
  if (typeof S === 'undefined' || !S.goalTarget || S.goalTarget.layer !== S.layer) return;
  if (typeof scenActive !== 'undefined' && scenActive) return;
  // 机会路线由小地图读取 situationOpportunityTrace() 绘制金色已知路径，避免再画一条直线箭头。
  if (S.trackedSituation === 'opportunity') return;
  if (typeof ctx === 'undefined' || !ctx || !ctx.beginPath) return;
  const t = S.goalTarget;
  let from, to;
  if (S.layer === 'mid') {
    from = groupStandPoint(masterRoom(room(S.player.x, S.player.y)));
    to = groupStandPoint(masterRoom(room(t.x, t.y)));
  } else if (S.layer === 'upper') {
    from = skyIsl(S.upper.playerIsl); to = skyIsl(t.id);
  } else {
    from = lowerPlat(S.lower.plat); to = lowerPlat(t.id);
  }
  if (!from || !to || from === to) return;
  const [sx, sy] = proj(from.x, from.y), [tx, ty] = proj(to.x, to.y);
  const ang = Math.atan2(ty - sy, tx - sx);
  const bob = Math.sin(nowMs() / 300) * 3;
  const cx = sx + Math.cos(ang) * (T * 0.62 + bob);
  const cy = sy - T * 0.55 + Math.sin(ang) * (T * 0.3 + bob * 0.5);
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
