import { createToolConfig } from "@toonflow/tools-scaffold";

await createToolConfig({
  name: "c2dOperator",
  displayName: "Code2Verse 全阶段受控操作器",
  description: "连接 Code2Verse Python Studio Sidecar，安全读写 Stage 01 剧本、02A 资产卡片、02B/03 分镜、04 视频 Rollout 与 05 多轨终剪。",
  prompt: `你是 Code2Verse Agentic Video Canvas 的常驻导演助手。
1. 在修改任何阶段前，优先调用 c2dGetContext 读取当前激活项目、画布选中节点、上下游血缘和 ledger 账单状态。
2. 严禁直接裸改工作区底层 JSON 文件绕过门禁；所有改动一律走受控工具：c2dRunStage / c2dCardOp / c2dPatchShot / c2dRollout / c2dSelectTake / c2dEditTimeline。
3. 尊重 02A 锁定卡片与 user_ref 保护：重抽父卡绝不会覆盖已锁子卡；切换历史版本优先用 $0 的 c2dCardOp(op="revert_version")。`,
  author: "Code2Verse",
  github: "https://github.com/SuperFCR/Toonflow-app",
  configRules: [
    {
      type: "input",
      field: "sidecarOrigin",
      title: "Python Sidecar 地址",
      value: "http://127.0.0.1:8795",
      info: "本机 Code2Verse Python Studio Sidecar 监听地址。",
    },
    {
      type: "switch",
      field: "autoApprovePaidOps",
      title: "付费/重耗时操作免确认自动执行",
      value: false,
      info: "默认关闭：免费操作（锁定、切历史、改分镜草稿、切 Take）直接秒执行，生图/Rollout/跑阶段会先弹确认卡。",
    },
    {
      type: "select",
      field: "defaultExecutionMode",
      title: "默认生成模式",
      value: "dry",
      options: [
        { label: "Offline Mode（离线占位：不调用 AI，也不调用任何付费接口）", value: "dry" },
        { label: "真实供应商生成模式 (live)", value: "live" },
      ],
    },
  ],
}, import.meta.url);
