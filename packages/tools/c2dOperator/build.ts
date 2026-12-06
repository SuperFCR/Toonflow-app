import { createToolConfig } from "@toonflow/tools-scaffold";

await createToolConfig({
  name: "c2dOperator",
  displayName: "Code2Verse 全阶段受控操作器",
  description: "连接 Code2Verse Python Studio Sidecar，安全读写 Stage 01 剧本、02A 资产卡片、04 生成段与 05 终剪，并按 Studio 的两种跑法出片。",
  prompt: `你是 Code2Verse Agentic Video Canvas 的常驻导演助手。
1. 在修改任何阶段前，优先调用 c2dGetContext 读取当前激活项目、运行状态、画布选中节点、上下游血缘和已花金额。项目运行中时只读，不要尝试修改。
2. 严禁直接裸改工作区底层 JSON 文件绕过门禁；所有改动一律走受控工具：c2dRunStart / c2dCardOp / c2dRollout / c2dSelectTake / c2dEditTimeline。
3. 会花钱的操作（出片、生成或重抽 02A 卡、再拍一条）都会先估价，再由用户在提问里点带金额的确认选项；用户没确认就什么都不做。不要替用户确认，也不要反复追问。
4. 尊重 02A 锁定卡片与 user_ref 保护：重抽父卡绝不会覆盖已锁子卡；切换历史版本优先用免费的 c2dCardOp(op="revert_version")。`,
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
  ],
}, import.meta.url);
