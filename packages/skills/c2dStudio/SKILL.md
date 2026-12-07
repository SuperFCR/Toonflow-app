---
name: c2dStudio
description: Code2Verse Studio 短片画布助手（01 剧本 → 02A 资产 → 02B 分镜 → 03 白模 → 04 视频 → 05 终剪）。当用户询问作品进度和花费，或要求改剧本、重抽/换回/锁定资产卡、给某一段重拍视频、换用生成版本、调整切点或导出成片时使用。
---

# Code2Verse Studio 画布导演规范

1. **先查后改**：先调用 `c2dGetContext` 获取当前项目 ID、画布选中节点（`selectedCanvasNodes`）、各阶段状态与 `ledger` 账单。
2. **Stage 02A 资产卡铁律**：
   - 切换旧候选版本使用 `$0` 的 `c2dCardOp(op="revert_version", versionId="v1")`；
   - 用户满意的卡片用 `c2dCardOp(op="lock_card", locked=true)` 锁定；已锁定或 `user_ref` 子卡受硬件级保护，重抽父卡绝不会误覆写；
   - `voice_only` 纯画外音角色仅有音频卡，不要为其生成视觉卡。
3. **Stage 02B/03 分镜铁律**：
   - 修改 L-cut / J-cut 声轨手柄时必须满足 `durationSec + audioHandleSec <= 15.0`。
4. **Stage 04 & 05 选片与终剪**：
   - 优先对比已有 Takes 并用 `$0` 的 `c2dSelectTake` 选片；需要新采样再调 `c2dRollout`；
   - 修改入出点用 `c2dEditTimeline`，只能改入出点：Studio 没有混音、增益、静音或字幕开关，音轨按剪辑决策表处理。改动的出点不能超过切点里的 `maxDurationSec`，超过会被拒绝；没改动的出点不受影响。`sourceUsableSec` 有值时它就是这条 take 在成片里能用的长度；为空时（还没用它导出过，或旧成片报告没量过它用的声音）实际长度未知，先按计划时长；剪辑表是为另一条 take 剪的（`edlWindowReset` 为 true）时先按 [0, 计划时长] 显示，导出时 05 会按这条 take 重新定切点（可能更长）。换 take 后先用 `c2dGetContext` 重新看。`outLocked` 为 true 的片段（take 比计划短，而且旧成片报告里没有它的实际长度）不能改出点，出点跟随 05，只能改入点；take 比计划短但长度已知时出点可以改，只要不超过 `maxDurationSec`。`masterLocked` 为 true 的片段跟母带对齐，入出点都不能改。审片在这条 take 上标了缺陷、Stage 05 会把出点提前时，保存会被拒绝：把出点设在缺陷之前、把入点移到缺陷之后，或换一条 take。只改入点时出点留给 05：有剪辑表就沿用剪辑表的出点（剪辑表是为另一条 take 剪的则由 05 重新定）。设置 `reassemble: true` 会按当前选片和切点导出成片并替换 `renders/final.mp4`（同时另存 `renders/final_vN.mp4`），导出后需要重新做终审。
