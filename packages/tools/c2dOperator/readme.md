# Code2Verse 受控阶段工具包 (`c2dOperator`)

提供 6 个受控工具对接 Code2Verse Python Studio Sidecar。付费操作一律先估价，再通过提问让用户确认（确认选项上写着金额）；没有提问通道时拒绝付费操作。没有「自动批准付费操作」，也没有离线/真实模式开关。
- `c2dGetContext`：读取当前项目阶段、运行状态、画布选中节点、血缘与已花金额（只读，免费）
- `c2dRunStart`：出片：`full` 一键出片 / `previs` 先出预演 / `continue` 预演之后开始出片（可从 01 剧本重跑；付费，先确认）
- `c2dCardOp`：Stage 02A 卡片操作：`generate_one` / `reroll_one`（付费，先确认）；`revert_version` / `lock_card`（免费）
- `c2dRollout`：为一个 Stage 04 生成段再拍 1 条（每段最多 2 条；付费，先确认）
- `c2dSelectTake`：切换 Stage 04 生成段的生效版本（免费）
- `c2dEditTimeline`：调整 Stage 05 入出点，按需导出成片（免费，纯程序出片，不调用 AI，会替换当前成片）
