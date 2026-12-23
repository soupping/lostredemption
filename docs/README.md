# 文档索引

- `design/`：当前规则与设计文档。
- `reviews/`：评审原件及其文本摘录，便于检索和比对。
  - 当前处理结果见 [游戏问题与修改建议](reviews/route-experience-review-2026-10-14.md)；[两车、五夜与补给顺延对照](reviews/blockade-five-night-comparison-2026-10-16.json)保留本轮数据。[持续断粮早期对照](reviews/continuous-blockade-comparison-2026-10-16.json)、[此前地脉验证](reviews/earth-assault-bonus-comparison-2026-10-14.json)和 `reviews/route-experience-evidence-2026-10-14.json` 保留为历史记录，不混作当前版本结果。
- `qa/`：文档渲染后的视觉验收资料。`v4.7-final/` 是最终检查快照，`archive/` 保留空的旧验收目录和临时目录名，避免丢失历史上下文。
- `plans/`：可执行的测试、平衡和发布计划。当前首发计划见 `plans/balance-and-steam-release-plan.md`，Steam 后台、素材和干净机验收清单见 `plans/steam-first-release-checklist.md`，盲测与 Playtest 的单场记录表见 `plans/playtest-session-template.md`。

这些文件不参与网页、服务端或 Windows 发布包的构建。游戏源码位于 `web/`，服务端位于 `server/`，数值模拟位于 `tools/sim/`。
