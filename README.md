# 失落救赎 · LOST REDEMPTION

三层异世界网页游戏：中层养兵躲避追兵、上层雇佣特异兵种、下层回收战死之兵。
带**昵称登录 + 云存档**（昵称即账号，存档保留期内输入同一昵称即可找回）。

---

## 目录结构

```
├── web/                  # 游戏前端（纯静态：HTML/CSS/JS，无构建步骤）
│   ├── index.html        # 登录屏 + 开始界面 + 游戏本体
│   ├── game.js           # 中层与全局（渲染/战斗/状态）
│   ├── upper.js          # 上层天空之城
│   ├── lower.js          # 下层地底深渊
│   ├── tutorial.js       # 正片售后提醒气泡
│   ├── scenarios.js      # 教学演练（九课时）
│   └── save.js           # 昵称登录 + 云存档（自动存/续档/清档）
├── server/               # 后端（Node + Express + 内置 SQLite）
│   ├── server.js         # 静态托管 + API + 登录限速 + 保留期限清理
│   ├── db.js             # SQLite 存取（Node 内置 node:sqlite，零原生依赖）
│   ├── package.json      # 依赖仅 express
│   ├── Dockerfile        # 可选容器化
│   └── README.md         # 服务端速查
├── desktop/windows/       # Windows 桌面版（WPF + WebView2）
├── tools/
│   ├── sim/               # 回归、结局、叛军与数值模拟
│   └── assets/            # 图标等资源生成工具
├── docs/
│   ├── design/            # 当前设计文档
│   ├── reviews/           # 评审原件与文本摘录
│   └── qa/                # 文档视觉验收产物与历史快照
├── scripts/               # Windows 打包与 Steam 暂存脚本
├── steam/                 # Steamworks 模板与说明
├── release/               # 本地生成的发布物（不提交）
├── package.json           # 根目录开发、测试和打包命令
└── README.md              # 本文件：部署与启动总指南
```

---

## 环境要求

| 项目 | 要求 |
|---|---|
| Node.js | **≥ 22.5**（使用内置 `node:sqlite`），推荐 **Node 24 LTS** |
| 数据库 | 无需安装 —— 单文件 SQLite（`server/data/game.db`，自动创建） |
| 依赖 | 仅 `express`（纯 JS，安装无需编译工具） |

---

## 一、本地启动（浏览器版）

```bash
# 在项目根目录执行；首次只需安装服务端依赖
npm install --prefix server

# 启动网页游戏与云存档 API
npm run start:web
```

打开浏览器访问 **http://localhost:3000** 即可。

也可以进入 `server/` 后执行 `npm install`、`npm start`；两种方式效果相同。

> 直接双击 `web/index.html`（file:// 方式）也能打开游戏，但**没有云存档**——登录时会提示“无法连接服务器，已进入离线模式”。

---

## Windows 桌面版（.NET 8 + WebView2）

桌面版不启动 `server/`，可以完全离线游玩。它使用 Windows 的 WebView2 Runtime 显示同一套游戏前端，通过受限消息桥访问本机存档，不向页面开放任意系统文件权限。

本机档案保存在 `%LOCALAPPDATA%\\LostRedemption\\saves\\profiles.json`；它与网页端云档是两份独立存档。每个昵称仍可设置可选密码；设置时会展示一次恢复码，忘记密码后用恢复码才能主动重开该档。桌面版不会按天数自动删除本机档案；写入时会保留上一版 `profiles.json.bak`，损坏时优先从备份恢复。

```bash
# 根目录：首次构建会从 NuGet 下载 WebView2 SDK
dotnet restore desktop/windows/LostRedemption.Windows.csproj

# 开发运行
npm run desktop

# 生成 Windows x64 自包含发行目录
npm run pack:win
```

发行文件会输出到 `release/windows-x64/`，其中 `LostRedemption.exe` 为启动程序。必须整体分发该目录，不能单独复制 exe；它是 .NET 自包含程序，但运行机器仍需要 Microsoft Edge WebView2 Runtime（Windows 10/11 通常已安装）。运行时缺失时，程序会显示官方下载入口。

### Steam Windows x64 Depot

Steam 的 Common Redistributables 不包含 WebView2。首次发布时，应将 Microsoft 的 **Evergreen Bootstrapper** 加入同一个 Windows x64 Depot，并通过 Steam InstallScript 静默安装；不要把体积超过 250 MB 的 Fixed Version Runtime 塞进游戏包。

```powershell
# 1. 从 Microsoft WebView2 下载页下载 Evergreen Bootstrapper
#    文件名必须为 MicrosoftEdgeWebView2Setup.exe
# 2. 构建后生成 Steam 暂存目录（APPID 使用实际 Steam AppID）
.\scripts\stage-steam-windows.ps1 -AppId YOUR_APP_ID -BootstrapperPath C:\Downloads\MicrosoftEdgeWebView2Setup.exe
```

脚本会生成 `steam/stage/windows-x64/`，并校验 Bootstrapper 的 Microsoft 数字签名、拒绝含有 `web/.git` 的发布目录、写入带真实 AppID 的 `installscript.vdf` 和 SHA-256 清单。随后使用 Steamworks SDK ContentBuilder 按 [`steam/windows/README.md`](steam/windows/README.md) 中的模板上传该目录。仓库不包含 Steam SDK、AppID、DepotID 或 Microsoft 安装程序。

发布前应使用一台没有 Node.js、.NET SDK 和项目源文件的 Windows 机器验证：WebView2 自动前置安装、断网启动、新建档、自动存档、立即关闭后的续档、设密码、清档、损坏档恢复和升级后的存档保留行为。桌面诊断日志位于 `%LOCALAPPDATA%\\LostRedemption\\logs\\desktop.log`，不记录昵称、密码、令牌或完整存档。

---

## 验证与维护工具

从项目根目录执行：

```bash
# 八套检查：固定种子地图/流程、规则、机会定位、结局、叛军、路线诊断与经济行为
npm test

# 前端脚本加载冒烟测试
npm run test:smoke

# 经济行为回归；商店和技能对照为固定条件，不代表整局胜率
npm run test:economy
node tools/sim/sim_economy_compare.js --seeds 32

# 整局路线诊断：正式动作、全图启发式；不是玩家胜率
node tools/sim/route_balance_probe.js --seeds 0,1,2,3 --policies sky-training,earth-assault,surrender

# 旧版探索性策略模拟（样本少，部分商店价格已变；不能作为平衡结论）
npm run sim:strategy

# 固定种子三层地图基线；超过 20 个 seed 时自动按批次隔离进程
node tools/sim/balance_runner.js --suite map-baseline --seed-set quick --verify-replay --strict
node tools/sim/balance_runner.js --suite map-baseline-lower-first --seed-set quick --verify-replay --strict

# 按当前图标规范重新生成 web/ 图标资源
npm run icons
```

所有模拟脚本位于 `tools/sim/`，可以单独以 `node tools/sim/<文件名>.js` 运行。
完整数值评测步骤和当前证据见 [`docs/plans/balance-and-steam-release-plan.md`](docs/plans/balance-and-steam-release-plan.md)。地图基线只检查初始生成与可达性，不代表整局通关率。整局路线脚本的预算、结果字段与复现口径见 [`tools/sim/balance_runner.md`](tools/sim/balance_runner.md#整局路线诊断)。

### 开局选帅

选帅卡片列表独立滚动，标题和“确认出征”按钮不参与纵向压缩；手机竖屏和矮横屏可完整查看三位主帅，并在屏内确认出征。

### 行动面板

行动栏采用双列浅底按钮，用细边框、小圆角和少量间距分开每个操作，不使用类别印记、分类色条、阴影或消耗徽标；数值消耗直接标明“行动”，建设点沿用“建1”。行动分组与顺序不变，不可用行动仍列出并显示原因。只有按钮区域滚动，“结束这一天”保持可见；三层配色、选点状态、教学高亮和手机触控尺寸均保留。

所有行动按钮（含动态故事）统一使用 14px 单色 SVG 线稿，名称与代价左侧对齐；日结按钮使用同风格的时钟。训练攻防用剑与盾，横纵隔断用方向不同的分隔图形，同类招募共用人形加号。图标不带底框，随按钮文字着色或置灰，名称和代价完整保留；装饰图标不进入无障碍名称，也不拦截按钮点击。新增行动时需同步补齐 `web/game.js` 的 `ACTION_ICONS`。

配色保留层级识别：中层用暖纸色、赭金标题与松绿色日结按钮，上层用天蓝，下层用紫晶色；行动点与建设点分别用蓝、赭金文字。颜色集中在面板、资源和选中状态，不恢复彩色卡片或徽标；不可用条目保持中性，避免和可用行动争抢注意力。

日结按钮上方最多显示一条短提醒，不列百分比、兵数或结算账单；正常情况不占空间。中层提示超编损兵或撤退日期，上层提示视野内可引渡的追兵或同步的地面撤退日期，不预言必然接战；下层提示消散、倒戈风险或停留时限。损兵风险优先于日期，详细数据仍在原有状态与位置面板。提醒不新增确认弹窗；超编二次确认保留。

### 运行开销

- 动静脉冲只刷新小地图；下层动态仍每 600 毫秒刷新。页面隐藏时，两类视觉计时器跳过绘制，恢复后继续刷新。
- 动画特效统一在 `drawMap()` 中绘制一次；动画运行时，相机不再另画同一帧，动画结束后仍继续收敛。
- 教学透明层在无地图目标、说明卡遮挡或终局时停止逐帧刷新；渲染和弹窗关闭后按需恢复，跨层转场后仍显示指引。
- 只开关行囊不触发整局渲染或重复存档；使用宝物、训练等真实行动仍走原有自动保存队列。
- 战场手册只滚动正文，标题与底部按钮保持可见；长说明和矮横屏都不必滚到底才能关闭。


### 目标与行动决策

- 战场态势可选择撤离、工程破城、巡天台内应、地脉突袭或断粮请降，只显示该路线的当前进度和下一项条件；完整条件折叠收起。选择是查看偏好，不锁定玩法，也不替玩家自动追踪。定位只使用公开坐标、已探索资源或已显现地脉；小屏收起后仍留一行目标摘要。
- 手机实战态势板先展示威胁、动静和机会，终局条件在下方；标题固定，内容可滑动，有溢出时提示“上滑查看更多”，到底后提示“下滑回看”。展开高度仍不超过 144px，收起只留标题和目标摘要；桌面顺序与教学布局不变。切换屏幕大小不重建终局菜单，也不清空展开选择。
- 三层机会卡直接标明资源房、商店、招募岛、部落、宝藏台等实际类型，不堆坐标、步数和钱包。点击后小地图用金色实线标出已知通路并圈出目标；已知但不可达时保留虚圈叉号，不假称没有机会。中、下层不借未知地点绕路，上层只标当前可确定的直航。路径不保证安全或当前行动点足够；不自动行军、破墙或推荐终局路线。选中目标不会因别处变近而更换，耗尽或切层后取消追踪，不自动选下一个。
- 撤退和劝降可从同一可通行合房的任意位置发起：自动沿合法路线免费走到入口，再执行终局。撤退可在 0 AP 使用；劝降需满足截供、实际封锁和驻军条件，并消耗 1 AP，不再限制第 18 天。遇到沿途战斗或新故事会停下，不跳过事件；普通攻城不因此获得远端访问能力。
- 截满 2 支补给车队（含 1 支重载）后启动断粮；实际生效累计 3 个地面世界夜、当前仍断粮、驻军为 1–90（故事赦免时 1–100），即可到合法城外位置花 1 行动点劝降。每世界夜最多逃散 5 人，仅靠断粮最低 60；低于 60 不回涨，仍累计封锁夜数，不会自动获胜。补给真正入城才暂停断粮和计夜，保留已累计夜数；再截任意一支恢复，不需重新累计三夜。上层过夜同步，下层本地夜不计，返回时才逐夜结算地面。
- 补给原定第 7、14、21、28 天出发；前批仍在路上时保留待发批次，清空后按原顺序每夜最多发一批，不提前、不重叠，也不增加原有四批的数量、载货或正面击破掉落。截获重载后，同批尚在途的普通车队下次地面行军时停一夜；它仍须迎击才算截获，已到集结点的不受影响。若敌军因宝物全体停顿，普通车队的额外停行留待下次行军。新档保存封锁累计、待发游标和车队停行状态；旧车队只按同次生成的编号配对，旧档新增封锁夜数从 0 开始，仍有效的断粮保留，不推算历史夜数，也不追发存档日期之前已错过的旧批次。
- 截断辎道花 1 建设点，固定获得 3 木材，不掉炸弹或攻城槌；护卫仍转为追兵。正面击破车队仍有 6 木材和原军需概率。同一关口只结算一次，重复点击、读档或之后消灭护卫都不重复发车队奖励。
- 若四批补给全部处理完且断粮已经暂停，就没有后续车队可恢复封锁，当前无法请降；路线面板会提示改走工程破城、其他夺城入口或撤离，不让玩家继续空等。
- 训练、休息、招募与施工按钮显示当前实际收益或生命损耗，费用与不可用原因同时保留。中层训练跨过 Lv.10 后只减半本次超线的新增收益，不扣已有等级；普通训练 Lv.12 → 12.5，而不是降级。招募会提示损耗后的超编风险；上层雇佣尾数只有 1 人时仍收 3 币。
- 攻击训练只提高剑客、龙骑、投弹手与弩手的单兵战力；防御训练只提高盾兵战力，不是全军减伤。防御收益简标为“盾防”，按钮说明与训练日志注明受益兵种；等级也对之后招募的对应兵种生效。上层两种训练每次附加渡距最多 +0.25、累计封顶 +3；满额后攻防仍完整升级，预报显示“渡距已满”。旧档超额渡距按 +3 恢复，不扣攻防等级；安全港之间永久免费。
- 征服、回声试炼与巡天台按钮直接显示预计胜负和净损，战败时提示护命或终局；当前位置保留战力、战后人数、奖励和当前保险的详细预估。地脉目标选择先展示各目标预估：王庭牺牲 20 部落兵，箭楼或军械库各牺牲 10；确认后怨气 +5、本趟一次。兵不足的王庭仍可见但灰显并说明缺口；设施均已处理则最低门槛恢复 20。取消不扣兵、不加怨、不占机会。参战的是随行正规军，不是怨魂；设施受挫残部撤回，直取王庭战败正规军全歼，不能靠下层宝藏护命。
- 商店攻城槌可用 8 木或 3 币购买；兵法心得每家对应特色店限购一份、20 木，交易不耗行动点。免费航线和已可用的免费移动不会消耗航路契约；带出加成已满时归乡骨笛不会被消耗。
- 献宝议价和无碑葬坑会列出每件宝物的品质与效果，由玩家选择或取消；支付剧情会在选择时再次核对资源，并显示当前实际收益。重返上层不刷新岛上招募库存；上层招兵、安全港和摆渡人接替者共用失落币。
- 投弹手在每场战斗胜利后轰炸同处尚未交战的敌军；中层和上层连战预报按同一顺序计算。被溅射直接消灭的上层敌军不产生交战赏金。
- 地脉王庭总攻取消额外的 20% 突袭战力（`CONFIG.EARTH_ASSAULT_BONUS=0`），预报与实战共用该值；绕金墙、免箭雨和忽略敌军克制保留。设施突袭仍有原来的 25% 战力加成，献兵、怨气、一次使用限制和下层时间口径不变。
- 地面夺箭楼只与外哨小队交战（驻军的 4%，限制为 3～5 人），夺取后关闭全部箭雨；军械库守军和箭雨本身的伤害不变。费用仍为 1 行动点，每日只能进行一次局部攻城。
- 巡天台侧门首次打开时额外削减最多 5 驻军，不能低于当天的轰炸驻军下限；已经低于下限时不增兵。破口永久保留，不关闭箭楼、不提高我军倍率，仍需击败剩余驻军；旧侧门不因读档重复领奖。
- 顶栏兵力计数动画以最新结算为准：连续招募、战损或切层时，旧动画不得覆盖新人数、容量或怨魂数据。

### 跨层日历

上层每次正常日结也推进一夜地面世界：追兵、补给、断粮逃散、房屋重建，以及第 22 天标定／第 25 天开放的撤退密道都同步结算；离场期间不发生地面玩家驻扎伤亡或遭遇战。日期、行动与建设点、日技和已访问据点维护只刷新一次，回地面不重复补日。下层仍使用独立的深渊日历，返回时才逐夜结算本趟规定的地面时间。

下层带出人数先按携带率取整，再按剑／盾／龙／投顺序整编；各兵种的取整不得超过剩余总人数。显示带出 5 人时实际也只增加 5 人，不因分别四舍五入额外生成士兵。

---

## 二、部署到服务器（VPS）

### 1. 上传项目

把整个项目（`web/` + `server/`）上传到服务器，例如 `/srv/lost-redemption`：

```bash
# 本机
scp -r web server root@你的服务器IP:/srv/lost-redemption/
```

### 2. 安装 Node 24（若未安装）

```bash
# Ubuntu/Debian 示例
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt-get install -y nodejs
node -v    # 应为 v24.x
```

### 3. 安装依赖并启动

```bash
cd /srv/lost-redemption/server
npm install --omit=dev
npm start            # 前台试跑，确认输出“服务器已启动”
```

### 4. 用 PM2 常驻（推荐）

```bash
npm install -g pm2
cd /srv/lost-redemption/server
pm2 start server.js --name lost-redemption
pm2 save                       # 保存进程列表
pm2 startup                    # 开机自启（按提示执行输出的一条命令）
```

常用命令：`pm2 logs lost-redemption`（看日志）、`pm2 restart lost-redemption`（重启）、`pm2 stop lost-redemption`（停止）。

### 5. （可选）Nginx 反向代理 + HTTPS

游戏与 API 同源（都是 Node 服务），直接用 IP:3000 就能玩；要域名 + HTTPS 时套一层 Nginx：

> **重要**：下面的 `proxy_set_header X-Forwarded-For` 必须保留——服务端靠它识别真实客户端 IP 做登录限速（默认信任本机回环代理）。去掉后所有请求都显示为 127.0.0.1，限速会变成全站共享。

```nginx
server {
    listen 80;
    server_name game.example.com;

    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_comp_level 4;
    gzip_types text/css application/javascript text/javascript image/svg+xml;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

证书用 certbot 一键签发：

```bash
apt-get install -y certbot python3-certbot-nginx
certbot --nginx -d game.example.com
```

### 6. GitHub Actions 自动部署（当前线上）

推送到 `main` 后，`.github/workflows/ci.yml` 会先运行规则测试与冒烟测试；测试通过后执行 `scripts/deploy-server.sh`，通过 SSH 更新 `/var/www/lost_redemption` 下的 `web/` 与 `server/`，保留 `server/data/`，并把旧代码和数据库备份到 `/var/www/lost_redemption-backups/`。

仓库 **Settings → Secrets and variables → Actions** 至少需要：

| Secret | 说明 |
|---|---|
| `SERVER_HOST` | 服务器 IP 或主机名 |
| `SERVER_SSH_KEY` | 部署用 SSH 私钥全文（OpenSSH 格式） |
| `SERVER_USER` | 可选，默认 `root` |
| `SERVER_PORT` | 可选，默认 `22` |
| `SERVER_KNOWN_HOSTS` | 可选，固定的 `known_hosts` 内容；不设置时部署步骤用 `ssh-keyscan` 获取 |

本地也可以直接执行同一脚本：

```bash
SERVER_HOST=你的服务器IP SSH_KEY=~/.ssh/你的私钥 bash scripts/deploy-server.sh
```

### 7. （可选）Docker 部署

```bash
docker build -t lost-redemption -f server/Dockerfile .
docker run -d -p 3000:3000 -v lr-data:/app/server/data lost-redemption
```

---

## 三、环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `PORT` | `3000` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址。只想本机/反代访问可设 `127.0.0.1`（外部无法直连 3000，更安全） |
| `SAVE_TTL_DAYS` | `30` | 存档保留天数（按**最近存档时间**计算，活跃玩家永不清除） |
| `LOGIN_RATE_PER_MIN` | `10` | 登录/密码重置限速：同 IP 每分钟次数 |
| `TRUST_PROXY` | `loopback` | 反向代理信任。同机 Nginx 无需设置；Docker 等**非回环**代理场景设 `1`（信任第一跳） |
| `GAME_DATA_DIR` | `server/data` | 可选：SQLite 数据目录，可用于容器挂载、测试或多实例 |
| `HEALTH_DETAILS` | 未设置 | 设为 `1` 时 `/api/health` 返回玩家数、保留期与运行秒数；默认只返回 `{ok:true}` |

示例（保留 14 天 + 8080 端口 + 只监听本机）：

```bash
PORT=8080 SAVE_TTL_DAYS=14 HOST=127.0.0.1 npm start
```

---

## 四、API 一览

| 接口 | 方法 | 说明 |
|---|---|---|
| `/api/login` | POST | `{nickname, password?}` → 建号/找回。已设密码的账号须带 `password`，否则返回 `needPassword` |
| `/api/password` | POST | 头 `X-Token`，`{password}` → 设置/修改密码（4~16 位，scrypt 哈希存储） |
| `/api/password/reset` | POST | `{nickname, recoveryCode}` → 验证恢复码后重开：清空该昵称的存档与密码 |
| `/api/save` | GET | 头 `X-Token` → 读档 |
| `/api/save` | PUT | 头 `X-Token`，`{save:"json串"}` 存档；`{save:null}` 清档（终局自动清） |
| `/api/health` | GET | 健康检查：默认 `{ok:true}`；设 `HEALTH_DETAILS=1` 才附带运行详情 |

安全：登录限速（同 IP 每分钟 `LOGIN_RATE_PER_MIN` 次，默认 10）、昵称白名单（1~12 位中文/字母/数字/下划线）、请求体 ≤ 1MB、存档 ≤ 800KB、登录即换 token（旧 token 立即失效并仅散列落库）、密码 scrypt+盐哈希恒定时间比较、恢复码验证后才能弃档。

---

## 五、存档机制说明

- **登录**：只输昵称。首次输入自动建号，之后输入同一昵称即可找回存档。登录后主页右上角显示用户名。
- **可选密码（推荐）**：主页右上角点「设置密码」（4~16 位）后，他人输入你的昵称也无法读取存档；登录时多输一次密码即可。设置成功会展示一次恢复码，请复制或截图保存。**忘记密码 = 放弃该档**，但必须输入该恢复码；服务端不会保存可取回的原码。
- **未设密码**：存档仍是公开档——任何输入该昵称的人都能看到并覆盖，请尽快设置密码。
- **主页**：有存档时显示「读取存档」（附第 X 天 · 层名与保留天数）；点「新游戏」则开新局（新局存档会自动覆盖旧档）。
- **自动存档**：游戏内状态变更后约 1 秒自动上传；关闭页面前补存一次。教学课时中、未开局、终局后不存档。
- **终局清档**：胜利或失败后云端旧档自动作废，“重新开始”即全新一局。
- **保留期限**：服务端默认 30 天（`SAVE_TTL_DAYS` 可调），按最近存档时间计算；从未存档的账号按创建时间计算。服务端启动时 + 每 6 小时清理过期账号。主页和网页手册按本次登录返回的实际期限显示，不把云档与 Windows 本地档的保留期混用。

---

## 六、数据库说明

服务器用 Node **内置** `node:sqlite`，不需要安装任何数据库软件，数据全部存在一个文件里：

- **位置**：`server/data/game.db`（首次启动自动创建 `data/` 目录和库文件，不用手动初始化）
- **引擎**：SQLite，WAL 模式（同目录会有 `game.db-wal` / `game.db-shm` 两个伴生文件，备份时一起拷）
- **表结构**：单表 `players`，昵称即账号：

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | INTEGER | 自增主键 |
| `nickname` | TEXT UNIQUE | 昵称（账号名，1~12 位中英文/数字/下划线） |
| `created_at` | TEXT | 建号时间（ISO8601） |
| `last_seen` | TEXT | 最近登录时间 |
| `token` / `token_hash` | TEXT | 旧令牌兼容列 / 当前登录令牌 SHA-256 散列（登录即更换，旧令牌立即失效） |
| `save_json` | TEXT | 整局存档（游戏状态 JSON 串，上限 800KB） |
| `saved_at` | TEXT | 最近存档时间（保留期限按它计算） |
| `pass_hash` | TEXT | 密码哈希（scrypt，64 字节 hex） |
| `pass_salt` | TEXT | 该账号的随机盐（16 字节 hex） |
| `recovery_hash` | TEXT | 恢复码的 SHA-256 散列；原码只在设置密码时展示一次 |

密码和恢复码**永不存明文**、不可反推；忘记密码时输入恢复码可主动重开（清空存档与密码）。清理逻辑：有存档的账号按 `saved_at` 超期删除，从未存档的按 `created_at` 删除（默认保留 30 天，`SAVE_TTL_DAYS` 可调，启动时 + 每 6 小时执行一次）。

### 在服务器上查看数据库

```bash
# 安装 sqlite3 命令行客户端（Debian/Ubuntu；已有可跳过）
apt-get install -y sqlite3

cd /srv/lost-redemption/server/data
sqlite3 game.db ".schema players"                              # 表结构
sqlite3 game.db "SELECT id, nickname, saved_at FROM players;"  # 玩家与最近存档时间
sqlite3 game.db "SELECT COUNT(*) FROM players;"                # 玩家总数
sqlite3 game.db "SELECT nickname, length(save_json) AS kb FROM players;"  # 各档大小（字节）
```

> SQLite 支持并发读，服务运行时查询没问题；但**不要在运行中手工删行/改表**，以免破坏在线玩家数据——确需操作先停服，或用备份恢复。

---

## 七、备份与恢复

运行中的数据库请使用 SQLite 在线备份；只复制 `game.db` 或依次复制 WAL 文件可能漏掉存档。停服后也可以完整备份实际数据目录。

在线备份示例（在项目根目录执行，沿用 `GAME_DATA_DIR` 配置）：

```bash
cd server
install -d -m 700 /backup
node -e "const{DatabaseSync,backup}=require('node:sqlite');const d=new DatabaseSync(process.argv[1],{readOnly:true});backup(d,process.argv[2]).finally(()=>d.close());" "${GAME_DATA_DIR:-data}/game.db" "/backup/lr-$(date +%F-%H%M%S).db"
```

恢复前先停服并备份当前数据目录，再把在线备份文件作为新目录中的 `game.db`；不要混入旧库的 `-wal` / `-shm` 文件。最后重启服务。

---

## 八、安全说明

- **必须走 HTTPS**：密码、登录令牌、存档都经网络传输。上线务必用 Nginx + certbot（上文）走 443，并**不要对外暴露 3000 端口**——防火墙/安全组只放行 80/443，或设 `HOST=127.0.0.1` 只监听本机，否则玩家直连 3000 就是明文传输。
- **登录限速**：登录与「忘记密码」接口按同 IP 每分钟 `LOGIN_RATE_PER_MIN` 次（默认 10），防止爆破。前提是 Nginx 转发了 `X-Forwarded-For`（见上文配置）。
- **密码机制的边界**：设了密码后，别人输对昵称也无法登录、读不到也覆盖不了存档；「忘记密码 → 重开此档」还必须提供设置密码时展示的恢复码，因此知道昵称本身不能毁档。恢复码丢失后，服务端无法验证账号归属，只能使用新昵称开始。
- **令牌**：登录即签发新令牌并作废旧令牌（随机 UUID，存浏览器 localStorage，服务端仅存 SHA-256 散列）。前端禁止内联脚本，服务端和 Windows 版都使用同源 CSP；昵称和弹窗文案按纯文本写入 DOM，降低 XSS 读取令牌的风险。
- **密码存储**：scrypt + 每账号独立随机盐 + 恒定时间比较，服务端不落明文、无法反推。
- **响应头**：带 CSP、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: no-referrer`、COOP/CORP 和受限 Permissions-Policy；未设置 `NODE_ENV` 时自动按生产模式运行（错误响应不输出堆栈）。
- **数据库**：SQLite WAL 模式；所有 SQL 均为预编译参数绑定，无注入面。

---

## 九、常见问题

| 现象 | 处理 |
|---|---|
| 登录提示“无法连接服务器” | 服务未启动或端口不通；此时为离线模式（本局不存档） |
| 改了前端代码看不到效果 | 浏览器强制刷新（Ctrl+F5），或确认访问的是服务器端口而非 file:// |
| 端口被占用 | 换 `PORT` 环境变量，或 `lsof -i :3000` / `netstat -ano | findstr 3000` 查占用 |
| 教学演练/调试 hash 入口 | 带 `#scen=...` 等 hash 的地址自动跳过登录，直接进对应流程 |
| 存档“丢失” | 检查是否超过保留期限被清理；或是否换了昵称/浏览器（token 在 localStorage） |
