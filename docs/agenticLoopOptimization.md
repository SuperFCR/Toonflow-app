# Video Agent 动态认知加速、上下文治理与交互闭环优化方案

> **状态**：设计定稿 v2（2026-12-16 对齐最新模型谱系、双仓基线与按需测试纪律，待分批执行）<br>
> **适用范围**：
> - **Studio 工作台仓**：`/home/fcr/projects/fcr_projs/Code2VerseStudio_wt_agentic`（基线分支 `feat/macro-micro-viewer` @ `7e8f3d6`：`apps/web`、`apps/server`、`packages/tools/c2dOperator`、`packages/i18n`）
> - **引擎运行时仓**：基于 `/home/fcr/projects/fcr_projs/Code2Verse_wt_agentic`（基线分支 `feat/agentic-loop` @ `80baa6be`）拉出的独立子工作树（`lib/c2d/`、`monitor/studio_sidecar/`、`scripts/`）

---

## 1. 背景与核心设计共识

### 1.1 系统定位：多尺度自治 Video Agent（而非静态流水线或桌面 CUA）

Code2Verse 的核心是**在物理与预算守恒世界里自主观察、试拍、审美博弈并动态改戏的 Video Agent**：

- 外层 `MacroDirector` 基于 `ProductionBrief`、`EpisodeSpine` 与血缘图 `entity_graph`，仅用 **5 个正交原语**（`inspect | dispatch | recut | ask_user | deliver`）在运行时自主决策是 `$0` 手术刀剪辑救片（削头/裁尾/挖坏窗/局部压混/水平翻转/末帧延展）、跨阶段回退改写分镜拍法（按戏剧任务销账），还是在 Plateau 前沿选版交付；
- 内层 `01 ~ 05` 各 `Micro Loop` 在 **4 条纯物理定律**（机器契约有效、纯数字单调预算、写时复制 `Best-So-Far` 快照回滚、配额归零 `$0` 安全垫）保护下，结合 `Decision / General` 双维独立判官与供应商动态能力表（`ProviderCapabilities`，自适应 8s / 15s / 30s / 45s+ 模型）迭代收敛；
- Studio 工作台提供左栏项目导航、中栏总导演/助手共创对话、右栏画布/成片/未完成清单的人机协同闭环。

因此，性能优化与精度对齐**不能**生搬硬套桌面 GUI 点击类 CUA（如 Freefall）的“入口正则截胡路由”，也**不能**退化成“按固定工序表绑死细碎模型”的静态流水线，而必须在**不破坏现有状态契约与单调收敛护栏**的前提下，从**会话级模型亲和、上下文前缀与视图投影、无状态洁净室快筛、主动视觉聚焦**与**流式低延迟传输**五个维度内联升级。

### 1.2 三条架构铁律

1. **单项目单供应商（One Project, One Provider）**
   - 顺应用户只选定一个提供方/主模型的交互直觉，兼容自定义 OpenAI-Compatible 网关仅开通少量模型 ID 的现实，**绝不暗箱跨厂商拼盘，也不臆测未注册的模型名**。
   - 立项/发车前执行**模态能力准入（Preflight）**：复用 `resolve_video_provider_capability` 与模型能力表，`02A ~ 05` 全流程视觉出片要求所选家族具备多模态能力；纯文本模型（如纯文本 `deepseek-reasoner`）明确提示仅支持 `01` 剧本创作与纯文本对话，避免运行中途报错。
2. **有状态会话锁死单模型，跨模型仅走无状态洁净室边界（Session Affinity & Clean-Room Split）**
   - **有状态多轮会话内绝不换模型**：总导演对话线程（`directorThread`）、通用聊天会话、以及单个阶段内连续读写文件的多轮 Craft Agent 全程锁死 `Primary` 主模型。彻底避免跨模型击穿 KV Prefix Cache、打断 Claude/OpenAI 加密 `thinking/reasoning` 签名链以及前后审美漂移。
   - **洁净室边界才允许降档**：仅在本来就不共享历史对话、天然无状态的独立单次调用处（定量 `Decision Verifier`、硬伤早淘汰快筛、运行期只读状态快答），使用同供应商显式可用的 `Fast` 模型（如 Gemini 下的 `gemini-4-hydrogen-low`、Codex 下的 `gpt-6-luna`、Claude 下的 `claude-haiku-5-5`；当配置锁定单模型或未配 `Fast` 模型时，保持同 `Primary` 模型仅下调 `effort="low"`）。
   - **洁净室 `effort` 红线**：单轮只读判官与快筛 **严禁** 传入会自动派生子代理或长跑死磕的高阶执行档位（如 Codex 的 `ultra` / `persistent`），洁净室推理档位严格限制在 `low | medium | high`（默认 `low`）。
3. **内联加速与防炸底线（Fail-Fast, Pass-Strict & Zero State Drift）**
   - 快路径只拥有**“提速权”和“早淘汰明显废片权”**，绝无“降低标准单独签字放行权”；
   - 不在 `MacroDirector` 外层另建截胡路由（防双脑冲突）；不在 `pendingApproval` 挂起期静默触发旁路写盘（保护 `state_fingerprint` 与 `estimateToken`）；不向 `c2dOperator` 平铺堆砌细碎新工具（维持现有 6 个正交工具）；不套外层自动付费循环（保护 8 轮单调预算）。

---

## 2. 融合架构全景

```mermaid
flowchart TB
    subgraph Studio["Code2Verse Studio 前台工作台 (Code2VerseStudio_wt_agentic)"]
        UI_R["右栏画布 / 成片 / 未完成清单<br/>选中节点锚点 (focusTargets)"]
        UI_C["中栏统一输入框与制作播报<br/>• 运行期：读 studioRunStore 真实诊断秒回<br/>• 对话期：NDJSON 流式进展 + 心跳超时 + AbortSignal 取消<br/>• 重试卡：受控并发预估价 + 串行换签单卡容错执行<br/>• 事件流：Single-Flight 合并 + 服务端单调相对时钟"]
        AGENT_S["通用画布助手 (agent/runtime + c2dOperator)<br/>• c2dGetContext 账单瘦身 + 补齐停因与未完成摘要<br/>• Goal 连续 3 轮同错/空转代码级熔断 + 5 段耗时埋点"]
        UI_R -- "结构化焦点 ID (不抢路由权)" --> UI_C
    end

    subgraph Engine["Code2Verse / c2d2v 引擎运行时 (内联优化 · 状态契约零变更)"]
        CTX["统一三明治上下文组装器 (Prefix Cache Affinity)<br/>[1. 静态 Skill/规则] -> [2. 静态 Brief + EpisodeSpine + FrozenScript] -> [3. 动态任务/邻镜/附图清单置尾]"]
        STATEFUL["有状态创作与导演会话 (锁死 Primary 模型)<br/>• MacroDirector (5 原语 + 全家族导演对话) / 多步 Craft Agent<br/>• Antigravity 可选官方编排器 (gemini-pro-orchestrator-neon 等)<br/>• agents 层受限 3-Tool (read / write / c2d_check) 沙箱 HTTP 微循环"]
        CLEANROOM["无状态洁净室核验与主动视觉聚焦 (同源 Fast 或同模型 effort=low + 硬件 JSON Schema)<br/>1. 分片宫格/返修早淘汰：只投否决票秒拒废片，不越权放行<br/>2. Primary 常规主审：保住原有放行标准底线<br/>3. 疑点窗 [t0, t1] 加密补帧：精确到 ~0.1s 喂给 05 clip_edits 免费修片"]
        CTX --> STATEFUL & CLEANROOM
    end

    UI_C & AGENT_S <-->|"estimateToken + state_fingerprint + revision"| Engine
```

---

## 3. 核心 Feature 变更对照总表（9 项 + 前置收编）

### 3.0 前置基线收编（`F0` · 执行任何批次前必做）

| 编号 | 事项 | 现状隐患 | 收编动作 |
| :--- | :--- | :--- | :--- |
| **F0** | **收编快照孤儿导演代码并同步 `origin/main` 300s 超时** | Studio `7e8f3d6` 依赖的后端导演对话与详情模块（`lib/c2d/director/{dialogue.py,config.py}`、`monitor/studio_sidecar/viewer_details.py`、`directorDialogue.py`、`viewerQuery.py` 及 6 份 `.patch`）仅存在于非 Git 快照目录 `agentic_studio/releases/viewer_03b245b_5eb743e6/` 中，未入 `feat/agentic-loop`；且 `directorDialogue.py` 写死了 `agent_family != "codex"` 直接退出 4。 | 1. 先将 `origin/main@a1d22773`（导演 300s 超时 + MAGI-2 POST 断连保护）合入引擎开发分支；<br/>2. 将快照中的导演对话、`viewer_details` 与桥接入口迁入引擎仓库受 Git 跟踪并补齐离线契约单测；<br/>3. 解开 `directorDialogue` 仅允许 `codex` 的硬限制，统一接入 `claude / codex / gemini / api` 四路家族。 |

### 3.1 Studio 工作台侧（`F1 ~ F6`）

| 编号 | Feature | 现状（Before） | 升级后（After） |
| :--- | :--- | :--- | :--- |
| **F1** | **总导演双端流式对话与安全取消** | `POST /api/c2d/directorThread` 用 `execFile` 固定阻塞 110s 等整包 JSON，与引擎 300s 导演上限脱节；前端无取消按钮，关页面后台子进程仍占 `dialogue.lock` 易触发 `409`。 | **前后端联动**：Python 导演桥接输出 NDJSON 流（阶段状态心跳/思考摘要/回复增量/最终原子落盘 `revision + Proposal`），捕获 `SIGTERM` 优雅释放 `dialogue.lock`；BFF `spawn` 流式转发，前端接通停止按钮、`AbortController` 与空闲心跳超时（总上限对齐 300s）。 |
| **F2** | **画布选中节点 → 总导演指代联动** | `ask / auto` 总导演对话态拦截 `@mention` 且不传画布选中态，用户说“把这张重抽一下”总导演无法获知目标节点。 | 将右栏当前选中的卡片/分镜/生成段（或 `@mention` 标识）作为只读结构化 `focusTargets` 随消息透传总导演桥接端，支持自然指代，决策权仍在总导演。 |
| **F3** | **运行期（Running）真实进度诊断问答** | `progressOnly` 状态下无论用户问什么，均在 `runReport.vue` 渲染同一句静态死模板文案。 | 基于内存已有的 `runSummary`、`unfinished`、`runOperations`（含 402/超时/耗时）与账单数据，针对进度、报错、花费和剧本问题给出精准只读答疑。 |
| **F4** | **批量图片重试受控并发预估价与串行换签单卡容错** | `directorRetry.vue` 打开面板串行逐张请求估价；确认执行中任一图片未过质检直接 `throw` 腰斩后续独立卡片；用 `JSON.stringify` 全量比价易误触发中断。 | • **打开面板预估价**：受控并发（最多 3~4 路并发或后端批量只读估价，保护 8 核 16G 机器不打满 Sidecar）；<br/>• **点击确认执行**：因每张落盘都会改变 `state_fingerprint` 作废旧 `estimateToken`，**保持串行逐张 `重取 fresh token -> 校验数值上限 fresh.max_usd <= agreed.max_usd -> 执行 cardOp`**；单张未过审记入失败列表继续跑完其余已授权卡片，最后统一汇总明细。 |
| **F5** | **制作播报单调时间轴与请求防风暴** | SSE 每条事件立即触发 `loadRunSummary` 及级联 `director.refresh` 子进程 fork；播报时间轴混减浏览器时间、服务端时间串与 Unix 秒，跨端时钟漂移会乱序。 | `loadRunSummary` 增加 Single-Flight + Trailing 合并，`director.refresh` 增加防抖与关键状态跃迁过滤；播报统一采用服务端相对运行起点的单调偏移/序号排序。 |
| **F6** | **通用画布助手全局诊断视野与精准防空转** | `c2dGetContext` 原样序列化 25 条带巨型原始回复的 `ledger` 行挤占上下文，却缺失运行停因与未完成缺陷；`Goal` 循环全靠模型自觉调 `updateGoal` 停机。 | `c2dGetContext` 剃除账单原始大文本、补齐停因/待批提案/`unfinished` 前排缺陷与报错恢复指引；`Goal` **仅在连续 3 轮触发同一工具异常（相同 `SidecarError`/参数错误）或连续空回复无工具调用且无挂起用户提问**时自动熔断置 `blocked`（绝不误杀正常只读排查或付费确认等待），并补齐 5 段耗时埋点。 |

### 3.2 Video Agent 引擎侧（`F7 ~ F9`）

| 编号 | Feature | 现状（Before） | 升级后（After） |
| :--- | :--- | :--- | :--- |
| **F7** | **最新模型谱系归位 + 单供应商模态准入 +「主创锁死 / 洁净室快检」双速调度** | • Codex 仍写死旧代 `gpt-5.4 / gpt-5.4-mini`（漏了 `gpt-6.3-astra` 与 `gpt-6-luna` 及 7 档 `effort`）；<br/>• Claude 仍停在 `4-6 / 4-5`（漏了 1M 窗口的 `opus-5-5 / sonnet-5-5 / haiku-5-5`）；<br/>• Gemini `agent_cli.py` `low` 档指向不可用的 `3.8-flash-low`，而 `agent_config.py` `hard_defect_lite` 仍指向 `gemini-4-neon-low` 继续消耗 Neon 配额，全计划通用的 `gemini-4-hydrogen` 完全闲置。 | • 全面升级三大家族最新模型表、价格表与各模型专属 `effort` 合法集（含 Carbon 无 `xhigh` 钳制、Claude 5.5 无 `off` 最低 `low` 保护、洁净室禁用 `ultra/persistent`）；<br/>• 立项 Preflight 校验多模态能力；<br/>• 有状态创作/导演会话锁死 `Primary`；无状态洁净室定量判官/快筛启用同源 `Fast`（`gemini-4-hydrogen-low` / `gpt-6-luna` / `claude-haiku-5-5`；锁单模型时同模型 `effort="low"`）。 |
| **F8** | **适配长视频包的「分片宫格早淘汰 + 疑点窗主动补帧」审片** | `clip_judge.py` 固定均匀抽帧全量送重型主审：既为明显废片浪费几十秒主审，又因 0.7s 采样间隔卡不准穿帮起止秒数而错失 Stage 05 `$0` 手术刀修片机会。 | • **分片宫格早淘汰（只否决、不放行）**：~2fps 带时间戳宫格按 **每张最多 12~16 格（约 6~8s/张）自动分张**（兼容 16s~45s 多镜长包不糊化），送 `Fast` 秒拒黑屏/静帧/严重畸变废片，未拒片一律进 `Primary` 主审；<br/>• **疑点窗 `[t0, t1]` 加密补帧（可独立开关）**：主审返回单次 `zoom_window: { t0, t1, roi? }`（`<= 1.5s`）按 8~10fps 抽高清帧定锤，将精确坏窗喂给 `05` `clip_edits.py` 做削头、裁尾、挖坏帧、局部静音/压混、无字 `hflip` 或末帧延展。 |
| **F9** | **三明治前缀缓存保序 + 硬件级 JSON Schema + `agents` 层沙箱 3-Tool 回退** | `AgyTransport` 把动态附图文件名拼在 Prompt 第 0 行直接击穿后续几十 KB 静态前缀缓存；超 80KB Prompt 切多文件多轮 `view_file` 自读；无本地 CLI 的多模态 API 无法跑多步阶段 Agent。 | • 严格锁死 `[1. 静态 Skill → 2. 静态 Brief/Spine/Script → 3. 动态任务与附图说明置尾]` 顺序；<br/>• 单轮结构化调用：订阅 CLI 统一走硬件级 `--json-schema` / `--output-schema`（Claude 加 `--bare --no-session-persistence`），`official_api` 走 Gemini REST / OpenAI HTTP Keep-Alive（**不在本轮从零手搓无需求的 Anthropic HTTP 客户端**）；<br/>• 在 `lib/c2d/agents/` 层（不污染底层 `llm/http_provider.py`）提供严格路径白名单 + `<= 6` 步上限的受限 3-Tool（`read / write / c2d_check`）HTTP 微循环。 |

### 3.3 明确不做的事项（已否决的反模式）

- **不做跨厂商双模型拼盘**（如纯文本 DeepSeek 强绑另一家视觉模型）：避免双套 API Key、双套账单与限流排障混乱。
- **不做同一会话中途跨模型切换**：避免跨模型 KV Cache 清零、Thinking 签名报错和导演风格前后打架。
- **不无中生有手搓整套 Anthropic `/v1/messages` 多模态 HTTP 客户端**：本机 Claude 走订阅 CLI（`claude -p --bare --json-schema` 已自带服务端前缀缓存），保持代码凝练。
- **不膨胀 `c2dOperator` 工具列表，不改内核物理契约**：`MacroDirector` 5 原语、4 条物理定律、`Best-So-Far` 快照、8 轮单调预算与 `estimateToken` 付费确认机制保持 100% 原样。

---

## 4. 关键工程设计细则

### 4.1 三层上下文治理与跨厂商 Prefix Cache 保序规范

所有发往 LLM/VLM 的请求按以下三层严格定序，**前两层不得混入当前时间戳、`operation_id`、随机临时目录名、动态统计数字或动态附件文件名列表**：

1. **Layer 1（全局静态指令层）**：阶段 `SKILL.md` / 判官 Rubric / 工具定义；
2. **Layer 2（项目级静态定稿层）**：`ProductionBrief` + `EpisodeSpine` + 已冻结的 `script.frozen.json`（Gemini / OpenAI / Claude 均自动命中前缀缓存）；
3. **Layer 3（单次动态工作集，含动态媒体清单置尾）**：仅投放当前目标单元、`[Prev, Target, Next]` 邻镜、本轮未消解 `findings` 以及 **`AgyTransport` 的工作目录附图/附音频文件名说明**（从原 `transports.py` 第 0 行移至末尾），剥离无关场次历史日志与账单 `raw` 原始响应，使常规请求稳定处于 `< 30KB` 区间，从根源消除 CLI 分片自读。

### 4.2 主动视觉聚焦（Active Visual Zoom-in）与 `05` 免费修片衔接契约

在 `clip_judge.py` 现有 `review_hard_defect_lite`、`review_clip` 与 `review_tail_quality` 基础上按两道独立开关组织：

1. **开关 A（默认开启）：分片宫格早淘汰快筛**
   - 按 ~2fps 抽帧带秒数时间戳拼宫格，**每张宫格上限 12~16 帧（覆盖约 6~8s；15s/30s/45s 长包自动切为 2~6 张清晰宫格）**，送入同家族 `Fast` 槽位（`gemini-4-hydrogen-low` / `gpt-6-luna` / `claude-haiku-5-5` / 同模型 `effort="low"`）；
   - 仅当高置信命中严重物理崩坏（黑屏/静帧冻结/严重肢体畸变/完全错景）时直接返回 `rejected`；其余一律进入 `Primary` 主审，**快筛自身绝不产出 `accepted=True`**。
2. **开关 B（按需开启）：疑点时间窗 `[t0, t1]` 加密补帧定锤 → 喂给 `05` `clip_edits.py`**
   - 当 `Primary` 主审对两采样帧之间的瞬时动作/道具看不清，或需卡准瑕疵精确起止区间 `[t_bad_start, t_bad_end]` 以判断是否可通过 Stage 05 `$0` 修片解决（包括：**片头削帧、片尾裁切 + 末帧定格延展、中间坏窗剔除、子区间模型杂音静音/`-22dB` 压混、无文字区间水平翻转 `hflip`**，同时保护 `protected_speech` 对白不被截断）时，允许返回单次 `zoom_window: { t0, t1, roi? }`（窗口长度 `<= 1.5s`，每段最多触发 1 次）；
   - 本地 `ffmpeg -nostdin` 仅对该窗口按 8~10fps 抽取 6~8 张高清帧（可选按 `roi` 局部裁剪）回喂完成最终裁决与精确时间窗标注。

### 4.3 跨厂商同源模型与 `effort` 真实能力映射表（2026-12 本机核验版）

| 选定家族 / 协议 | 有状态主模型 (`Primary`) | 无状态洁净室快检 (`Fast`) | 各模型真实合法 `effort` 档位与硬边界 | 多步阶段工具执行方式 | 单轮只读判官执行方式 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **OpenAI / Codex** | **`gpt-6.3-astra`**（默认旗舰；可选 `gpt-6.2-sol` / `gpt-6.1-terra`；若 `codex_profile` 锁单模型则固定该模型） | **`gpt-6-luna`**（锁单模型时复用主模型 + `effort="low"`） | • `6.3-astra`：`low \| medium \| high \| xhigh \| max \| ultra \| persistent`<br/>• `6.2-* / 6.1-*`：无 `persistent`<br/>• `6-luna`：`low..max`（**无 `ultra/persistent`**）<br/>• **洁净室硬限**：仅允许 `low \| medium \| high`（严禁 `ultra/persistent`） | `codex exec`（带 `-c model_reasoning_effort=...`） | `codex exec -s read-only --ephemeral --output-schema` 或 OpenAI HTTP `json_schema` |
| **Claude** | **`claude-opus-5-5`**（默认，1M）或 **`claude-sonnet-5-5`**（1M）；重推理可选 `claude-fable-5-2`（1M） | **`claude-haiku-5-5`**（1M；未配时复用主模型 + `effort="low"`） | • CLI `--effort`：`low \| medium \| high \| xhigh \| max`<br/>• **5.5 主模型硬限**：`opus-5-5 / sonnet-5-5 / fable-5-2` **无 `off` 档**（最低为 `low`，严禁传 `off`） | `claude -p --effort <tier>`（精确限定 `allowedTools`） | `claude -p --bare --no-session-persistence --output-format json --json-schema` |
| **Gemini (`agy` / API)** | **`gemini-4-neon`**（`-medium / -high / -xhigh`）或 **`gemini-4-carbon`**（`-medium / -high`）；多步可选 `gemini-pro-orchestrator-neon` / `gemini-pro-orchestrator` / `gemini-pro-orchestrator-argon` | **`gemini-4-hydrogen`**（`-low` / `-medium`，替代废弃 `3.8-flash-low` 并分流 `neon-low`） | • CLI `--effort`：`none \| low \| medium \| high \| xhigh \| max`<br/>• **不对称硬限**：`neon` 与 `hydrogen` 最高 `-xhigh`，**`carbon` 最高仅 `-high`**（回退时 `xhigh -> high`）；三个 `gemini-pro-orchestrator*` **无后缀、不传 `--effort`**<br/>• `agy-guarded` 需同步放行 `gemini-4-{neon,hydrogen,carbon}*` | `agy-guarded`（文件工具 + `c2d_check.py` 沙箱） | 直连 Gemini REST HTTP Keep-Alive 或 `agy-guarded --output-format json --json-schema` |
| **自定义多模态 API (`official_api`)** | 用户显式配置的视觉模型 ID | 用户显式配置的同源轻量模型；未配则同模型 `reasoning_effort="low"` | 按目标 OpenAI-Compatible / Gemini 协议映射 `low \| medium \| high`；不支持 `reasoning_effort` 时自动剥离重试 | `lib/c2d/agents/` 内置沙箱 3-Tool（`read / write / c2d_check`，白名单路径 + `<=6` 步） | 直连 HTTP Keep-Alive（`json_schema` 自动降级 `json_object` 校验） |

---

## 5. 文件级 TODO 清单与分批执行计划

### 第 0 批：收编快照孤儿代码并对齐主干（引擎开发 Worktree · 前置必做）

- [ ] **TODO-E0：合入 `origin/main@a1d22773` + 收编 Studio 导演对话与详情查询后端**
  - 在引擎开发工作树中先合并 `origin/main@a1d22773`（`director/agent_loop.py` 300s 超时与 `magi2.py` POST 断连保护）。
  - 对照 `/home/fcr/projects/fcr_projs/agentic_studio/releases/viewer_03b245b_5eb743e6/` 中的 `versions.txt`、`lib/c2d/director/{dialogue.py,config.py,agent_loop.py}`、`monitor/studio_sidecar/viewer_details.py`、`directorDialogue.py` 与 `viewerQuery.py`，将其干净迁入引擎仓受 Git 管理（桥接脚本放入 `scripts/`），解除 `directorDialogue` 仅允许 `codex` 的硬限制，并补齐离线单测。

### 第 1 批：零风险瘦身、防并发风暴与耗时可观测性（Studio 仓 `feat/macro-micro-viewer`）

- [x] **TODO-S1：画布助手上下文瘦身、精准防空转熔断与 5 段时钟埋点**
  - `packages/tools/c2dOperator/src/index.ts`：`c2dGetContext` 移除 `graph.ledger.recentEntries` 中的大体积原始回复，仅保留花费汇总与最近失败摘要；并入只读 `runSummary` 的 `stoppedReason_zh`、`pendingApproval` 摘要与 `unfinished.affecting` 前排缺陷；为常见 `SidecarError` 补充可恢复的下一步工具提示（同时在 `VIDEO_MODEL_NAMES` 补齐 `magi_2` 展示名）。
  - `apps/server/src/agent/runtime/index.ts`、`apps/server/src/agent/runtime/goal.ts`：在 `goalStart` 循环中加入精准无进展检测（连续 2 轮触发**相同工具错误**或无工具空转时注入提醒，连续 3 轮自动置 `blocked` 并写明原因，不误伤正常只读检查与 `question.ask` 付费确认等待）；扩充 `TIMING_ENTRY` 记录 `{ contextBuildMs, ttftMs, decodeMs, toolExecMs, confirmWaitMs }`。
- [x] **TODO-S2：SSE 请求合并、受控并发预估价 + 串行换签容错重试与单调播报时间轴**
  - `apps/web/src/stores/studioRun.ts`、`apps/web/src/stores/directorThread.ts`：`loadRunSummary` 增加 Single-Flight + Trailing 合并；`director.refresh` 增加防抖与关键状态变化过滤，消除高频事件引发的重复拉取与子进程 fork。
  - `apps/web/src/components/agent/conversation/directorRetry.vue`：打开面板初始预估价改为最多 3~4 路受控并发拉取；点击确认后**保持串行逐张重取 `fresh` 估价签（适配 `state_fingerprint` 推进）**，价格复核改为数值上限比对（`fresh.estimate.total.max_usd <= original.estimate.total.max_usd`）；单卡未过质检时记录失败并继续执行本批其余独立卡片，最后统一汇总成功/失败明细。
  - `apps/web/src/components/agent/conversation/runReport.vue`：统一按服务端相对运行起点的单调时间偏移与事件序号排序日志，消除跨端时钟漂移导致的乱序。

### 第 2 批：引擎最新模型谱系归位、三明治前缀缓存保序与沙箱 3-Tool 回退（引擎开发 Worktree）

- [ ] **TODO-E1：升级三大家族最新模型谱系、`Primary / Fast` 双槽位与立项多模态准入**
  - `lib/c2d/llm/tiers.py`、`lib/c2d/agents/agent_config.py`、`lib/c2d/agents/agent_cli.py`、`lib/c2d/llm/pricing.py`、`lib/c2d/llm/codex_profile.py`：
    * 更新默认档位与价格表：Codex 升级为 `gpt-6.3-astra`（`Primary`）/ `gpt-6-luna`（`Fast`）；Claude 升级为 `claude-opus-5-5` & `claude-sonnet-5-5`（`Primary`）/ `claude-haiku-5-5`（`Fast`）；Gemini `Fast` / `hard_defect_lite` 统一指向 `gemini-4-hydrogen-low`（替换废弃 `3.8-flash-low` 与占配额的 `neon-low`）；
    * 补齐各模型 `effort` 合法集校验与边界保护（`VALID_GEMINI_EFFORTS` 补 `none`；Neon → Carbon 回退将 `xhigh` 钳制为 `high`；`gemini-pro-orchestrator*` 禁后缀与 `--effort`；Claude 5.5 最低 `low` 禁 `off`；洁净室判官禁 `ultra / persistent`）；
    * 严格限定仅无状态洁净室判官/快筛读取 `Fast` 槽位；补齐立项多模态能力 Preflight 校验。
- [ ] **TODO-E2：三明治前缀缓存保序、CLI 硬件级 JSON Schema 与 `agents` 层受限 3-Tool HTTP 微循环**
  - `lib/c2d/llm/transports.py`、`lib/c2d/llm/http_provider.py`、`lib/c2d/agents/agent_cli.py`、`lib/c2d/director/agent_loop.py`：
    * 固定 `[1. 静态 Skill → 2. 静态 Brief/Spine/Script → 3. 局部动态输入 + 附图说明置尾]` 顺序（修复 `AgyTransport` 第 0 行动态附图头击穿前缀缓存问题），裁剪冗余局部输入以消除 `>80KB` 切临时文件多轮 `view_file` 自读；
    * 单轮结构化调用统一走硬件级 `--json-schema` / `--output-schema`（Claude CLI 启用 `--bare --no-session-persistence --json-schema`）或 Gemini/OpenAI HTTP Keep-Alive；
    * 在 `lib/c2d/agents/` 层新增独立、极简的受限 3-Tool（`read / write / c2d_check`）HTTP 微循环适配器（严格限定 `work_dir` 读写白名单、禁路径逃逸与密钥读取、原子写盘、最多 `6` 步），不污染底层单轮 `llm/http_provider.py`。

### 第 3 批：总导演双端流式共创、画布指代联动与运行期真问答（引擎桥接 + Studio 仓）

- [ ] **TODO-S3：总导演双端 NDJSON 流式反馈、可取消锁回收、画布焦点透传与运行期真问答**
  - [ ] 引擎侧（`scripts/director_dialogue.py` / `lib/c2d/director/dialogue.py`）：支持 `--stream-ndjson` 输出阶段心跳、增量文本与最终原子 `revision + action` 事件，收到 `SIGTERM` / 管道断开时立即终止子调用并释放 `dialogue.lock`，避免残留 `409`；接收并向导演上下文注入只读 `focusTargets`。
  - [x] Studio 侧（`apps/server/src/routes/c2d/directorThread.ts`、`apps/web/src/stores/directorThread.ts`、`apps/web/src/components/agent/conversation/directorConversation.vue`）：改为 `spawn` 流式转发 NDJSON，以空闲心跳超时 + 300s 总上限替代原 110s 死超时，接通前端停止按钮与 `AbortController`。
  - [x] Studio 侧（`apps/web/src/components/agent/conversation/messageInput.vue`、`apps/web/src/components/agent/conversation/runReport.vue`）：提取右栏当前选中节点/`@mention` 作为只读 `focusTargets` 随导演消息透传；将运行期 `progressOnly` 升级为基于 `studioRunStore` 实时状态（当前工序、活跃模型、已产素材、402/超时诊断、已花金额）的精准只读答疑。

### 第 4 批：长包分片宫格早淘汰与疑点窗主动视觉聚焦（引擎开发 Worktree）

- [ ] **TODO-E3：分片宫格早淘汰 + `clip_judge` 疑点时间窗 `[t0, t1]` 加密补帧联动 `05` 修片**
  - `lib/c2d/generation/clip_judge.py` 及相关阶段核验入口：
    * 启用 `Fast` 槽位分片宫格早枪毙明显废片（~2fps、每张最多 12~16 格自动分张以适配 16s~45s 长包；仅投否决票，绝不单独放行）与返修轮旧 `blocker` 快速核查；
    * 实现可选的 `zoom_window: { t0, t1, roi? }`（`<= 1.5s`，每段最多 1 次）8~10fps 局部高清补帧裁决，将锁定的精确瑕疵时间窗透传给 Stage 05 `clip_edits.py` 评估 `$0` 手术刀修片（削头/裁尾/挖坏窗/局部压混/无字翻转/末帧延展）。

---

## 6. 执行与验证纪律（必守）

1. **双仓分支与红线隔离**：
   - **严禁触碰** 固定主运行区 `/home/fcr/projects/code2verse_proj/Code2Verse`、正在运行的 Studio 服务（`8795/8796`、`8797/8798`）及 `8766` 网关，不读取任何密钥文件，全程 `$0` 在线模型/媒体花费（纯离线单测与本地假服务/HTTP 验证），所有文件属主保持 `fcr:fcr`，`TMPDIR=/home/fcr/projects/fcr_projs/.agent_tmp`。
   - **Studio 工作台仓**：在 `/home/fcr/projects/fcr_projs/Code2VerseStudio_wt_agentic` 基于 **`feat/macro-micro-viewer` 分支（`7e8f3d6`）** 开发（不要切回落后的 `master`）；遵守小驼峰命名，**不在根上直接跑 `bun run build`（避开 Linux `bun --filter` 缺陷），一律按改动涉及的子包（`packages/tools/c2dOperator`、`packages/i18n`、`apps/server`、`apps/web`）逐目录串行执行 `i18n extract -> routes -> typecheck -> build` 及 `bun test --isolate`**。
   - **引擎运行时仓**：从 `/home/fcr/projects/fcr_projs/Code2Verse_wt_agentic`（`feat/agentic-loop` @ `80baa6be`）在 `/home/fcr/projects/fcr_projs/` 下拉独立子 worktree 开发；严守仓库最新 `AGENTS.md`，**严禁每个子任务无脑跑全量 `make test-fast` 或全量 `make replay-auto`**，每次仅按改动模块串行点名跑 **30~60 秒级按需小测试**（如 `make test-loop`、`make test-04`、`make test-studio`、`make test-contracts`、`make replay-mini`、`make check-docs`），跑前检查 `uptime && free -m`。
2. **代码品味与灰度开关**：
   - 聚焦凝练的顶层设计，不堆砌防御性冗余代码与魔法数字；
   - 引擎侧 `Fast` 洁净室分流与 `[t0, t1]` 视觉放大补帧均保留环境变量开关，关闭时 100% 退化为当前已验证的主模型单路径行为。
