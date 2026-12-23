# Steam Windows 首发准备清单

基线：Windows 桌面版 `0.1.1`；更新日期：2026-09-23。

这份清单只覆盖首个 **Windows x64** Steam 版本。它把两类工作分开：一类现在无需 Steam 账号即可完成，另一类只能在 Steamworks 后台获得 AppID、DepotID 和上传权限后执行。数值冻结、盲测和 Steam Playtest 的安排见 [数值平衡与 Steam 上线计划](balance-and-steam-release-plan.md)。

当前桌面版为 .NET 8/WPF 自包含程序，使用 WebView2 加载随包的 `web/`，本机档位于 `%LOCALAPPDATA%\LostRedemption\saves\profiles.json`。它不依赖 `server/`，可以离线游玩。首发不要宣称 Linux、SteamOS、Steam Deck、ARM64、手柄或 Steam Cloud 支持，除非本清单相应项目已验收。

## 0. 首发定义与责任边界

在开始做素材、上传 build 或开启 Coming Soon 前，先填完此表。每一项都应有一位负责人、日期和可复核的证据链接；空着的项不能用“以后再补”代替。

| 决策 | 首发默认值 | 放行前需要确认的内容 |
| --- | --- | --- |
| 产品名称 | `失落救赎 / LOST REDEMPTION` | Steam 重名与商标风险检查；产品名通过商店预审后不应再改。 |
| 发售形态 | 未决定 | 依据下面的 EA/1.0 决策门，而不是以“仍有 bug”作为理由。 |
| 平台 | Windows 10/11 x64 | 只创建 Windows x64 depot；不要在商店勾 macOS、Linux/SteamOS、Deck 或 ARM64。 |
| 输入 | 键盘 + 鼠标 | 当前无原生手柄/Gamepad/Steam Input 实现；不勾控制器支持。 |
| 游戏语言 | 简体中文界面 | 商店页仍准备简中与英文 fallback；不要标示未实现的游戏内语言。 |
| 网络与存档 | 单机、离线、本机档 | 说明 Steam 版本不接入网页 `server/` 的云档；Steam Cloud 由第 2 节决定。 |
| 支持渠道 | 未决定 | 确定一个长期可用的支持邮箱或工单页，以及如何收集 `%LOCALAPPDATA%\LostRedemption\logs\desktop.log`。 |
| 定价与发售日 | 未决定 | 确定基础价格、是否首发折扣、区域定价、Early Access/1.0 日期表达。 |

> 当前页面标题中仍出现“`三层原型`”。若选择正式 1.0，首发前应把产品内、商店页、宣传片中的“原型”统一为正式表述；若选择 Early Access，则必须准确说明当前版本包含什么、尚未完成什么。

## 1. Early Access 还是 1.0

Steam Early Access 适用于已经可玩、当前售价也合理、且玩家反馈会实质影响后续开发的版本；它不是筹资方式，也不是只做技术测试的入口。若核心机制、内容范围和发售后工作已基本确定，只剩平衡、兼容性和缺陷修复，则应使用内部 beta 或 Steam Playtest，之后直接发 1.0。

### 决策门

| 问题 | 选择 Early Access 的必要条件 | 倾向 1.0 的条件 |
| --- | --- | --- |
| 当前可玩性 | 从新档到至少一种终局的完整循环稳定可玩，现有内容值得当前价格。 | 同左。 |
| 后续开发 | 已有会改变内容、路线、重玩性或系统深度的实际工作，并愿意根据玩家反馈调整。 | 后续仅为平衡、修 bug、小型品质改进或没有可靠的大型计划。 |
| 对玩家的承诺 | 能写清当前内容、开发方向、反馈方式和保存兼容性风险，且不承诺无法保证的日期或功能。 | 能用现有 build、素材和文案准确描述首发体验。 |
| 测试目标 | 需要持续收集公开玩家对玩法和内容取向的反馈。 | 只需验证硬件、安装、数值和教程可用性。 |

### 待办与产物

- [ ] 写一页“产品事实表”：核心循环、单局时长范围、当前三层内容、胜败目标、输入方式、是否离线、存档行为和目标玩家。
- [ ] 选定 `Early Access` 或 `1.0`，在此文档顶部记录结论、日期和负责人。
- [ ] 若选 EA：准备 Steam Early Access 问卷草案，逐项写“当前已可玩内容”“仍在开发内容”“社区如何影响开发”“更新频率与沟通渠道”；所有对外渠道都保持一致。
- [ ] 若选 1.0：列出首发范围与不在首发范围内的功能；未实现的 Steam Cloud、成就、手柄和多语言不得写入商店卖点。
- [ ] 完成一次标题、标题画面、README、商店文案的名称校对。正式商店名在预审之后不要再改。

**放行证据：** 已审批的产品事实表和 EA/1.0 决策记录。

## 2. 本机档与 Steam Cloud 决策

当前 build 没有 Steamworks SDK、SteamID、成就、排行榜或 Steam API 调用。Steam 首发可以不接 SDK；它不会阻止 Windows build 从 Steam 启动。唯一需要在首发前明确处理的平台功能是存档同步。

### 选项

| 方案 | 代码改动 | 玩家体验 | 首发建议 |
| --- | --- | --- | --- |
| A. 不启用 Steam Cloud | 无 | 每台电脑独立本机档。 | 可接受，但商店和支持文案要明确。 |
| B. Steam Auto-Cloud | 无；在 Steamworks 后台配置 | 同一 Steam 账号的电脑间同步本机档。 | **推荐先用此方案做 beta 验证。** |
| C. Steamworks SDK + SteamID 分档 | 需要桌面端实现与迁移测试 | 可按 Steam 用户隔离档案，并为后续成就/Steam Input 铺路。 | 作为发售后迭代，除非首发明确要求同机多 Steam 用户隔离。 |

### Auto-Cloud 的候选配置

以下是待在 Steamworks 后台执行的候选配置，不把 AppID、账号、密钥或后台截图提交到仓库：

| 字段 | 首轮候选值 | 原因 |
| --- | --- | --- |
| Root | `WinAppDataLocal` | 游戏档实际位于本地 AppData。 |
| Subdirectory | `LostRedemption\saves` | 精确覆盖本机存档目录。 |
| Pattern | `profiles.json` | 先只同步当前主存档，避免同步浏览器缓存、日志和损坏档副本。 |
| Recursive | 否 | 主档不在子目录中。 |
| OS | Windows | 当前首发仅 Windows x64。 |

`profiles.json.bak` 是损坏恢复用的上一版。首轮先不把它放进同步规则；待两机冲突、主档损坏和恢复流程实测后，再决定是否把它加入。不得同步 `%LOCALAPPDATA%\LostRedemption\WebView2`、`logs` 或 `.corrupt-*`，这些文件会扩大冲突面且不是玩家进度。

### 存档决策检查

- [ ] 选择 A、B 或 C，并记录原因。
- [ ] 若选 B：在 Steamworks 配置候选路径，设置合理 Cloud quota，再上传 private beta。
- [ ] 在两台不同 Windows 电脑、同一 Steam 账号下测试：机器 A 新档/保存/退出 → Cloud 完成 → 机器 B 启动/读档；再反向覆盖。
- [ ] 制造两端离线并分别推进存档，再联网验证 Steam 的冲突提示和玩家可理解的恢复结果。
- [ ] 测试主档损坏后 `.bak` 恢复；确认恢复后的文件不会被旧的 Cloud 版本立刻覆盖。
- [ ] 记录“同一个 Windows 用户下切换两个 Steam 账号”的行为。当前 `profiles.json` 本来就容纳多个昵称档；若这不符合预期，改走方案 C，而不是在商店页回避说明。

**放行证据：** 一份两机测试记录；若不启用 Cloud，则一段准确的商店/FAQ 存档说明。

## 3. 无需 Steam 账号即可完成的仓库工作

这些工作现在即可开始，不应等数值测试或 Steam Direct 完成。除素材源文件外，发布生成物、Steam SDK、Bootstrapper、AppID、DepotID、后台截图、密钥和玩家存档都不提交到 Git。

### 产品、合规与支持

- [ ] 建立产品事实表和首发范围；确认所有截图、音效、图标、字体、名称和文案拥有发行权。
- [ ] 为公开源码仓库决定许可证；它与商业 Windows 发布包的版权声明是两个独立决定。
- [ ] 准备第三方声明、版权年份、公司/个人发行者名和支持渠道。当前 Windows EXE 的 `LegalCopyright` 为空，代码签名也尚未配置；签名不是 Steam 审核硬门槛，但建议在公开发售前处理。
- [ ] 准备简短隐私说明：Steam 单机 build 保存哪些本机数据、不上传什么、网页版本与 Steam 本机档是否互通、如何删除本机档。若未来把 Steam build 接到网页服务端，再单独完成服务端隐私与数据保留说明。
- [ ] 决定 Steam 版是否隐藏网页备案外链。ICP备案/公安备案是网页部署信息，离线桌面版保留这些外链会把玩家带到与单机体验无关的网页。
- [ ] 制作客服处理模板：版本号、Steam build ID、Windows 版本、是否安装 WebView2、复现步骤、`desktop.log`、存档是否可复现。不要要求玩家发送密码、恢复码或完整存档到公开论坛。

### 商店文字与商店事实表

- [ ] 写简体中文长描述、短描述和关键特色，所有内容只描述首发实际可玩的内容。
- [ ] 写英文 fallback 的商店页面文本。游戏内目前只应标“简体中文 Interface”，而不是把英文商店文案误写成英文游戏支持。
- [ ] 选 5–10 个准确标签与类型，避免用未实装的 roguelike、多人、在线、手柄、Deck、云档、成就等标签换曝光。
- [ ] 记录最低/推荐系统要求的实测依据；首轮按 Windows 10/11 x64、WebView2 Runtime、键盘鼠标表述，等待低配实机数据后再写 CPU/RAM/GPU 数字。
- [ ] 制作支持 FAQ：首次启动、缺少 WebView2、离线存档位置、损坏档恢复、声音、窗口与输入、已知限制。

### Windows 构建可复现性

- [ ] 在干净工作区执行 `npm test`、`npm run test:smoke`、`npm run test:desktop`。
- [ ] 执行 `npm run pack:win`，保存版本号、生成日期、`release/windows-x64/` 文件数和 SHA-256 清单。
- [ ] 核验发布目录至少含 `LostRedemption.exe`、运行时文件和 `web/index.html`，且不含 `web/.git`、源数据库、Node 模块或测试档。
- [ ] 记录当前支持边界：`win-x64` 自包含 .NET 8 + Microsoft Edge WebView2 Evergreen Runtime；不把“整体复制 exe”写成可行分发方式。
- [ ] 先在非开发机验证整个 `release/windows-x64/` 目录可启动。此步骤不等于 Steam 安装脚本验证。

### 商店素材资产清单

素材源文件可暂存于受控的设计目录，导出物要保持可复现命名。所有基础胶囊只放游戏画面、作品名/Logo 和正式副标题；不要加入售价、折扣、获奖、评分、营销口号或其他平台图标。

| 资产 | 交付规格 | 建议文件名 | 验收 |
| --- | --- | --- | --- |
| Header Capsule | 920 × 430 | `steam-header-920x430.png` | Logo 在缩小后可读，画面与正式游戏一致。 |
| Small Capsule | 462 × 174 | `steam-small-462x174.png` | 小尺寸仍能识别标题与类型气质。 |
| Main Capsule | 1232 × 706 | `steam-main-1232x706.png` | 主画面、标题和构图符合 Steam 安全区模板。 |
| Vertical Capsule | 748 × 896 | `steam-vertical-748x896.png` | 可用于纵向商店位，不用横图硬裁。 |
| 商店截图 | 至少 5 张，1920 × 1080 或更高，16:9 | `steam-shot-01.png` … | 纯真实玩法画面；不放文案、奖项、概念图或伪 UI。 |
| 第一个玩法预告片 | 1920 × 1080，16:9，H.264 + AAC，实际 HUD 可见 | `steam-gameplay-trailer-zh.mp4` | 前 10 秒让人看见三层策略循环，不依赖声音才能理解。 |
| Shortcut Icon | 256 × 256，PNG 或 ICO | `steam-shortcut-256.png` | 清晰、可读、和应用图标一致。 |
| Community/App Icon | 184 × 184，JPG | `steam-community-184.jpg` | 小尺寸不糊成色块。 |
| Library Capsule | 600 × 900 | `steam-library-capsule-600x900.png` | 必须含游戏 Logo；不含额外文案。 |
| Library Hero | 3840 × 1240，PNG | `steam-library-hero-3840x1240.png` | 仅美术，不放文字。 |
| Library Logo | 透明 PNG，最大宽 1280 或高 720 | `steam-library-logo.png` | 仅标题标识/标记，可叠在 Hero 上。 |
| Library Header | 920 × 430 | `steam-library-header-920x430.png` | 与商店主视觉一致。 |
| 发布公告封面 | 800 × 450 | `steam-release-event-800x450.png` | 发布日公告、补丁说明可复用。 |

- [ ] 在 Steam 官方模板上校对安全区、字体授权和透明背景。
- [ ] 每张截图至少展示一种真实决策：中层行军/战斗、上层引渡、下层空间或叛军处理、资源/后果、结局或高压局面；不要用教程遮罩占满全部画面。
- [ ] 第一条 trailer 分类为 Gameplay；音频关闭时仍能理解游戏是什么。
- [ ] 所有素材名称、Logo 和截图中的内容与最终 build 一致。商店审核会核验它们与实际功能是否相符。

## 4. 必须等待 Steamworks 后台的工作

这些信息是发行机密或平台配置，不能从仓库伪造。取得账号后，在受控密码管理器保存，不写入 VDF 模板、Git history、README 或截图。

| 后台依赖 | 需要的权限/输入 | 仓库侧对应物 | 完成证据 |
| --- | --- | --- | --- |
| Partner、身份、税务、银行与 Steam Direct fee | 发行主体信息、收款与税务资料 | 无 | App 已创建，首发等待期开始。 |
| AppID、DepotID、package | `Publish app changes`、`Manage pricing and discounts` 等适当权限 | `steam/windows/*_TEMPLATE.vdf` | Windows x64 depot 已加入可销售 package。 |
| Steamworks SDK / ContentBuilder | 有上传权限的 Steamworks 账号 | 模板与 `scripts/stage-steam-windows.ps1` | private beta build ID 与 ContentBuilder 日志。 |
| Launch option | 选择 `LostRedemption.exe`、Windows x64 | 发布目录 | Steam Client 点击“开始”可进入游戏。 |
| WebView2 前置安装 | 官方 `MicrosoftEdgeWebView2Setup.exe` | `installscript.vdf.template`、stage 脚本 | Steam 上传后的 InstallScript 在干净机真正执行。 |
| Steam Auto-Cloud（若选 B） | Cloud 启用、quota、路径规则 | 本文第 2 节候选值 | 两机同步与冲突测试记录。 |
| 商店信息、价格、内容调查 | 定价、区域、类型、分级与成人内容问卷 | 产品事实表与素材包 | 商店页通过预审。 |
| Playtest / beta branch | 测试者名单或公开 Playtest 计划、branch 密码 | QA 测试矩阵 | 测试 build 已安装并有反馈闭环。 |

### SteamPipe 实际上传步骤

完成上述后台创建后才执行：

1. [ ] 在根目录运行 `npm run pack:win`。
2. [ ] 从 Microsoft 下载官方 Evergreen Bootstrapper，命名为 `MicrosoftEdgeWebView2Setup.exe`，保持在仓库外；stage 脚本会验证其 Microsoft 签名。
3. [ ] 运行：

   ```powershell
   .\scripts\stage-steam-windows.ps1 -AppId <真实 AppID> -BootstrapperPath <Bootstrapper 的绝对路径>
   ```

4. [ ] 将实际 AppID、DepotID、stage 路径、ContentBuilder 输出路径填入从模板复制出的**本机私有** VDF；不要提交包含真实后台标识或目录信息的版本。
5. [ ] 在 Depot VDF 中保留 `InstallScript "installscript.vdf"`，并确认 `installscript.vdf` 位于暂存目录根部。
6. [ ] 用 ContentBuilder/steamcmd 上传到 private beta，不直接推 Default branch。
7. [ ] 在 Steamworks 后台将 beta build 分给测试者；保存 build ID、VDF 版本、SHA-256 和上传日志。

## 5. Windows + WebView2 干净机验收

只有从 Steam 客户端安装到干净机，才能验证 Steam 签名后的 InstallScript；直接运行 `release/` 或 `steam/stage/` 都不能替代此项。

### 测试环境

- [ ] Windows 10 x64 和 Windows 11 x64 各至少一台或可还原 VM；普通用户账户，不以管理员身份运行游戏。
- [ ] 起始快照不含 Node.js、.NET SDK、项目源代码和已安装的 Microsoft Edge WebView2 Runtime。
- [ ] Steam 客户端已登录拥有 private beta 的测试账号；准备可断网的网络控制。
- [ ] 至少一个 Steam Library 路径包含中文或空格，验证路径处理。
- [ ] 为每一轮记录 Windows 版本、WebView2 是否预装、Steam build ID、AppID（仅保存在私有测试记录）、测试者和结果。

### 必过用例

| 编号 | 操作 | 通过条件 | 证据 |
| --- | --- | --- | --- |
| W1 | 无 WebView2 的干净机联网安装 Steam beta 后首次启动。 | Steam 安装脚本以当前用户静默完成 Runtime 前置；游戏进入标题画面，无崩溃弹窗。 | Steam 下载记录、启动录像、`desktop.log`。 |
| W2 | 已有 WebView2 Runtime 的机器安装并启动两次。 | 两次均正常；前置程序不会造成启动循环或明显等待。 | 两次启动时间与日志。 |
| W3 | W1 成功后断网启动。 | 不访问网页服务端也能进入、开局、游玩和读写本机档。 | 断网录像与本机档时间戳。 |
| W4 | Steam 执行“验证文件完整性”。 | Steam 修复被改动的游戏文件，之后仍可启动。 | Steam 验证结果。 |
| W5 | 卸载、重新安装、再启动。 | 不破坏 Steam 客户端、运行时或其他应用；游戏可重新启动。 | 重装记录。 |
| W6 | 新档、自动存档、刚存档即退出、重启续档。 | 续档为最后一次行动后的状态，不出现旧自动档覆盖新档。 | 步骤表与存档对比。 |
| W7 | 设置密码、保存恢复码、用错误/正确恢复码重开。 | 密码保护、错误拒绝、正确重开都按说明工作。 | 脱敏记录；不保存真实密码/恢复码。 |
| W8 | 损坏 `profiles.json` 后启动。 | 尽可能由 `.bak` 恢复；不能造成启动死循环或静默清空而不提示。 | 备份恢复记录。 |
| W9 | 720p、1080p、4K/DPI、Alt+Tab、窗口最小化恢复。 | 地图、侧栏、输入和音频不失焦、不越界、不严重掉帧。 | 截图/录像和缺陷单。 |
| W10 | 键盘、鼠标、触屏（若可测）、Steam Overlay。 | 已承诺的输入正常；Overlay 不阻断游戏。 | 测试表。 |

### WebView2 失败分支

- [ ] 若 W1 失败，先保存 Bootstrapper exit code、Steam install log、`desktop.log` 和网络条件；不要凭本地直接运行成功就宣布通过。
- [ ] 若安装器仅因离线失败，区分“首次安装需要联网”与“已安装 Runtime 后离线不能玩”。前者是 Evergreen Bootstrapper 的已知部署限制；后者是首发阻断。
- [ ] 若目标网络长期无法下载 Evergreen Runtime，再评估 Fixed Version Runtime 或独立安装方案的体积、更新和合规成本，不在未测前把它塞入 depot。

## 6. 商店审核与正式发布顺序

Steam 后台要求先完成并提交 Store Presence，再提交游戏 build 审核。Store 和 build 审核常见为 3–5 个工作日；预留至少 7 个工作日处理反馈。Steam Direct fee 付费后有 30 天等待期，Coming Soon 页面至少公开 2 周。因此应立即开始行政和商店资产工作，但只在数值 RC 与干净机验收通过后准备正式发售。

1. [ ] 完成 Steam Direct、身份/税务/银行与 App 创建；记录 30 天等待期起算日。
2. [ ] 完成产品事实表、EA/1.0 决策、中文与英文 fallback 商店文案、内容调查、价格与系统要求。
3. [ ] 上传所有必需商店/库素材、真实截图和 trailer；在 Store Beta Mode 审阅。
4. [ ] 提交 Store Presence 审核；只在审核通过后公开 Coming Soon。
5. [ ] 同时或随后建立 Windows depot/package/launch option，上传 near-final private beta，完成第 5 节测试。
6. [ ] Store Presence 通过后，再提交 game build 审核。商店文字、截图和 trailer 只能承诺 build 当前存在的内容。
7. [ ] Coming Soon 公开满至少两周、30 天等待期结束、Store/build 审核均通过、RC 闸门通过后，才由有发布权限的负责人手动 `Release App`。
8. [ ] 发售后更新一律先上密码保护 beta branch，做第 5 节的相关回归后再推 Default branch。

## 7. 首发 Go / No-Go 表

在发布日前召开一次 30 分钟放行会。任何“否”都应对应负责人、修复版本和复验日期；不要用“上线后再看”跳过首发阻断。

| 闸门 | 是/否 | 证据 |
| --- | --- | --- |
| 数值、回归、盲测的 RC 门已通过，P0/P1 缺陷为零。 |  |  |
| 正式名称、EA/1.0、首发范围、平台、输入、语言和存档声明已锁定且相互一致。 |  |  |
| 商店页面、内容调查、价格、系统要求、支持渠道和版权/素材权属已完成。 |  |  |
| 必需胶囊、库资产、真实截图和首个玩法 trailer 已通过内部审阅。 |  |  |
| Windows x64 depot、package、launch option、InstallScript 和 WebView2 前置安装已在 Steam private beta 通过 W1–W10。 |  |  |
| Auto-Cloud 决策已完成；若启用，双机同步/冲突测试通过。 |  |  |
| Steam Store 与 game build 审核均已通过；Coming Soon 及 30 天等待期条件满足。 |  |  |
| 发售公告、已知问题、客服轮值、D+1/D+7 监控和 beta 回滚路径已准备。 |  |  |

## 官方资料

- [Steam Direct：费用、入驻与首发等待期](https://partner.steamgames.com/steamdirect)
- [发布流程：审核顺序与 Coming Soon](https://partner.steamgames.com/doc/store/releasing)
- [审核标准](https://partner.steamgames.com/doc/store/review_process)
- [SteamPipe builds 与 beta branches](https://partner.steamgames.com/doc/store/application/builds)
- [InstallScripts](https://partner.steamgames.com/doc/sdk/installscripts)
- [Steam Cloud / Auto-Cloud](https://partner.steamgames.com/doc/features/cloud)
- [商店与库素材规格](https://partner.steamgames.com/doc/store/assets)
- [图形素材规则](https://partner.steamgames.com/doc/store/assets/rules)
- [Trailer 规格与首个玩法预告片建议](https://partner.steamgames.com/doc/store/trailer)
- [Early Access 的适用条件](https://partner.steamgames.com/doc/store/earlyaccess)
- [Steam Input 与控制器支持](https://partner.steamgames.com/doc/features/steam_controller/getting_started_for_devs)
