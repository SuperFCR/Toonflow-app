# Code2Verse 受控阶段工具包 (`c2dOperator`)

提供 7 个受控工具对接 Code2Verse Python Studio Sidecar：
- `c2dGetContext`：读取当前项目阶段、画布选中节点、血缘与 `ledger.jsonl` 账单摘要（只读 $0）
- `c2dRunStage`：启动或重跑 Stage `01` / `02A` / `02B` / `03` / `04` / `05`（支持 `--pause-at-02a`）
- `c2dCardOp`：Stage 02A 卡片 5 原子操作（`generate_one` / `reroll_one` / `revert_version` / `lock_card`）
- `c2dPatchShot`：局部修改 Stage 02B/03 分镜参数与 L/J-cut 手柄
- `c2dRollout`：发起 Stage 04 镜头多 Take 采样
- `c2dSelectTake`：不可变切换 Stage 04 镜头生效 Take
- `c2dEditTimeline`：调整 Stage 05 入出点（音轨增益只在 Offline Mode 项目生效），按需导出成片（纯程序出片，不调用 AI，会替换当前成片）
