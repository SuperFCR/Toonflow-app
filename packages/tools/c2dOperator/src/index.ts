import { basename } from "node:path";
import { z } from "zod";
import type { ToolPlugin } from "@toonflow/tools-scaffold/runtime";

const configSchema = z.object({
  sidecarOrigin: z.string().trim().default("http://127.0.0.1:8795"),
  autoApprovePaidOps: z.boolean().default(false),
  defaultExecutionMode: z.enum(["dry", "live"]).default("dry"),
});

async function callSidecar(
  origin: string,
  route: string,
  options: { method?: "GET" | "POST"; query?: Record<string, string | undefined>; body?: unknown; signal?: AbortSignal } = {},
) {
  const base = (origin || "http://127.0.0.1:8795").replace(/\/+$/, "");
  const url = new URL(`${base}/api/c2d/${route}`);
  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, v);
  }
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });
  const payload = await response.json().catch(() => null) as { code?: number; data?: unknown; message?: string } | null;
  if (!payload || payload.code !== 200) {
    throw new Error(payload?.message || `Code2Verse Sidecar ${route} 调用失败 (HTTP ${response.status})`);
  }
  return payload.data;
}

function wrapToolOutput(details: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(details, null, 2) }],
    details,
  };
}

const getContextSchema = z.object({
  projectId: z.string().max(128).optional().describe("可选项目 ID；省略时自动取当前打开的工作区项目"),
});

const runStageSchema = z.object({
  projectId: z.string().max(128).optional(),
  stage: z.enum(["01", "02A", "02B", "03", "04", "05", "ALL", "APPROVE_02A"]),
  approve02a: z.boolean().optional().describe("为 true 时先解除 --pause-at-02a 暂停门禁再运行指定阶段"),
  pauseAt02a: z.boolean().optional(),
  scriptText: z.string().max(200000).optional(),
  executionMode: z.enum(["dry", "live"]).optional(),
  forceOverwrite: z.boolean().optional(),
});

const cardOpSchema = z.object({
  projectId: z.string().max(128).optional(),
  cardId: z.string().min(1).max(128).describe("02A 卡片 ID，例如 CHAR_char_mia_front 或 VOICE_char_mia"),
  op: z.enum(["generate_one", "reroll_one", "revert_version", "lock_card"]),
  promptPatch: z.string().max(4000).optional(),
  clearPromptOverride: z.boolean().optional(),
  summaryOverride: z.string().max(2000).optional(),
  versionId: z.string().max(64).optional(),
  locked: z.boolean().optional(),
  executionMode: z.enum(["dry", "live"]).optional(),
});

const patchShotSchema = z.object({
  projectId: z.string().max(128).optional(),
  shotId: z.string().min(1).max(128),
  patch: z.object({
    note: z.string().max(500).optional(),
    shotSize: z.string().optional(),
    cameraMotion: z.string().optional(),
    controlLevel: z.enum(["L1", "L2", "L3", "L4"]).optional(),
    durationSec: z.number().optional(),
    audioHandleSec: z.number().optional(),
    cameraYawDeg: z.number().min(-360).max(360).optional(),
    goal: z.string().optional(),
  }),
});

const rolloutSchema = z.object({
  projectId: z.string().max(128).optional(),
  callId: z.string().min(1).max(128),
  promptOverride: z.string().max(16000).optional(),
  numTakes: z.number().int().min(1).max(3).optional(),
  executionMode: z.enum(["dry", "live"]).optional(),
});

const selectTakeSchema = z.object({
  projectId: z.string().max(128).optional(),
  callId: z.string().min(1).max(128),
  takeId: z.string().min(1).max(128),
});

const editTimelineSchema = z.object({
  projectId: z.string().max(128).optional(),
  clips: z.array(z.object({
    callId: z.string(),
    inSec: z.number(),
    outSec: z.number(),
    muted: z.boolean().optional(),
  })).optional(),
  tracks: z.object({
    dialogueGainDb: z.number().optional(),
    roomToneGainDb: z.number().optional(),
    masterAudioGainDb: z.number().optional(),
    roomToneMuted: z.boolean().optional(),
    masterAudioMuted: z.boolean().optional(),
    subtitlesEnabled: z.boolean().optional(),
  }).optional(),
  reassemble: z.boolean().optional().describe("为 true 时保存后按当前选片和切点导出成片（纯程序出片，会替换当前成片）"),
});

const plugin: ToolPlugin = {
  validateConfig: raw => configSchema.parse(raw ?? {}),
  createTools({ cwd, config, question, canvas }) {
    const cfg = configSchema.parse(config ?? {});
    const resolvePid = (explicit?: string) => explicit?.trim() || (cwd ? basename(cwd) : "");

    async function resolveEffectiveMode(explicit?: "dry" | "live", signal?: AbortSignal): Promise<"dry" | "live"> {
      if (explicit === "dry" || explicit === "live") return explicit;
      try {
        const res = await callSidecar(cfg.sidecarOrigin, "mode", { signal }) as { executionMode?: string } | null;
        if (res?.executionMode === "live" || res?.executionMode === "dry") {
          return res.executionMode;
        }
      } catch {
        // ignore and fall back to configured default
      }
      return cfg.defaultExecutionMode;
    }

    async function confirmHeavyOp(toolCallId: string, title: string, summary: string, signal?: AbortSignal) {
      if (cfg.autoApprovePaidOps || !question) return true;
      const ans = await question.ask(toolCallId, {
        title,
        question: summary,
        options: ["确认执行", "取消操作"],
      }, signal) as { answer?: string; skipped?: boolean };
      return !ans.skipped && ans.answer === "确认执行";
    }

    return [
      {
        name: "c2dGetContext",
        label: "读取 Code2Verse 画布上下文与账单",
        description: "只读获取当前项目的 Stage 01-05 状态、画布选中节点、02A 资产摘要、02B 分镜、04 Takes、05 成片与 ledger.jsonl 账单。",
        promptSnippet: "读取当前 Code2Verse 项目全景状态、选中节点血缘和账本花费（只读 $0）。",
        parameters: z.toJSONSchema(getContextSchema, { io: "input", target: "draft-07" }),
        executionMode: "parallel",
        async execute(_id, params, signal) {
          const parsed = getContextSchema.parse(params ?? {});
          const projectId = resolvePid(parsed.projectId);
          const graph = await callSidecar(cfg.sidecarOrigin, "graph", {
            query: { projectId: projectId || undefined },
            signal,
          }) as Record<string, unknown>;

          let selectedNodes: unknown = [];
          if (canvas) {
            try {
              selectedNodes = await canvas.call({ name: "findCanvasNodes", args: { selectedOnly: true } }, signal);
            } catch {
              selectedNodes = [];
            }
          }
          return wrapToolOutput({
            project: graph.project,
            stages: graph.stages,
            ledger: graph.ledger,
            stage02aMeta: graph.stage02aMeta,
            selectedCanvasNodes: selectedNodes,
            cards02aSummary: Array.isArray(graph.cards02a)
              ? graph.cards02a.map((c: Record<string, unknown>) => ({
                  cardId: c.cardId,
                  title: c.title,
                  category: c.category,
                  status: c.status,
                  locked: c.locked,
                  activeVersionId: c.activeVersionId,
                }))
              : [],
            beats02bCount: Array.isArray(graph.beats02b) ? graph.beats02b.length : 0,
            calls04Summary: Array.isArray(graph.calls04)
              ? graph.calls04.map((c: Record<string, unknown>) => ({
                  callId: c.callId,
                  takesCount: c.takesCount,
                  selectedTakeId: c.selectedTakeId,
                  dirtyReason: c.dirtyReason,
                }))
              : [],
            finalCut05: graph.finalCut05,
          });
        },
      },
      {
        name: "c2dRunStage",
        label: "运行 Code2Verse 流水线阶段",
        description: "触发 Stage 01 / 02A / 02B / 03 / 04 / 05（遵守 --pause-at-02a 门禁与分级确认）。其中 05 只是按当前选片和切点导出成片：不调用 AI、不重新剪辑、不花钱，会替换当前成片。",
        promptSnippet: "按阶段触发 Code2Verse 流水线运行。",
        parameters: z.toJSONSchema(runStageSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(id, params, signal) {
          const req = runStageSchema.parse(params);
          const projectId = resolvePid(req.projectId);
          if (req.stage === "APPROVE_02A") {
            const approved = await callSidecar(cfg.sidecarOrigin, "approve02a", {
              method: "POST",
              body: { projectId },
              signal,
            });
            return wrapToolOutput(approved);
          }
          const mode = await resolveEffectiveMode(req.executionMode, signal);
          const ok = await confirmHeavyOp(
            id,
            `确认运行阶段 ${req.stage}`,
            `即将对项目 ${projectId} 运行阶段 ${req.stage}（模式：${mode}）。是否继续？`,
            signal,
          );
          if (!ok) return wrapToolOutput({ cancelled: true, message: "用户取消了阶段运行" });
          if (req.approve02a) {
            await callSidecar(cfg.sidecarOrigin, "approve02a", {
              method: "POST",
              body: { projectId },
              signal,
            });
          }
          const res = await callSidecar(cfg.sidecarOrigin, "runStage", {
            method: "POST",
            body: { ...req, projectId, executionMode: mode },
            signal,
          });
          return wrapToolOutput(res);
        },
      },
      {
        name: "c2dCardOp",
        label: "02A 资产单卡原子操作",
        description: "对 Stage 02A 视觉/音频/母带卡执行 generate_one / reroll_one / revert_version / lock_card（锁定与切回历史为 $0 免确认秒执行）。",
        promptSnippet: "执行 02A 卡片抽卡、重抽、$0 版本回退或锁定。",
        parameters: z.toJSONSchema(cardOpSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(id, params, signal) {
          const req = cardOpSchema.parse(params);
          const projectId = resolvePid(req.projectId);
          const mode = await resolveEffectiveMode(req.executionMode, signal);
          if (req.op === "generate_one" || req.op === "reroll_one") {
            const ok = await confirmHeavyOp(
              id,
              `确认 02A 单卡操作 (${req.op})`,
              `将对卡片 ${req.cardId} 执行 ${req.op}（模式：${mode}${req.promptPatch ? `，修改说明：${req.promptPatch}` : ""}）。`,
              signal,
            );
            if (!ok) return wrapToolOutput({ cancelled: true, cardId: req.cardId });
          }
          const res = await callSidecar(cfg.sidecarOrigin, "cardOp", {
            method: "POST",
            body: { ...req, projectId, executionMode: mode },
            signal,
          });
          return wrapToolOutput(res);
        },
      },
      {
        name: "c2dPatchShot",
        label: "Studio 分镜批注",
        description:
          "给指定分镜写 Studio 批注（note，不触发重拍）。只有 Offline 预览项目还能改景别、运镜、时长、L/J-cut 手柄 (audioHandleSec) 或控制级 (L1-L4)：改动只影响 Studio 预览，会校验 <=15s 上限，并把对应的预览调用标成待重拍。已跑过原生 Stage 03 的项目这些参数只读，后端返回 native_readonly_shot；要改机位，请让用户在该分镜的节拍卡上用「手控运镜」（免费重做预演，不调用大模型）或「修这一段」（付费重拍），本工具不改机位。",
        promptSnippet: "给分镜写批注；Offline 预览项目可调分镜参数（$0，只影响预览）。",
        parameters: z.toJSONSchema(patchShotSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(_id, params, signal) {
          const req = patchShotSchema.parse(params);
          const projectId = resolvePid(req.projectId);
          const res = await callSidecar(cfg.sidecarOrigin, "patchShot", {
            method: "POST",
            body: { ...req, projectId },
            signal,
          });
          return wrapToolOutput(res);
        },
      },
      {
        name: "c2dRollout",
        label: "发起 Stage 04 视频 Rollout 采样",
        description: "为指定 video call 微调提示词并采样 1-3 个候选 Take。",
        promptSnippet: "对 Stage 04 视频镜头发起多 Take Rollout 采样。",
        parameters: z.toJSONSchema(rolloutSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(id, params, signal) {
          const req = rolloutSchema.parse(params);
          const projectId = resolvePid(req.projectId);
          const mode = await resolveEffectiveMode(req.executionMode, signal);
          const ok = await confirmHeavyOp(
            id,
            `确认 Stage 04 Rollout (${req.callId})`,
            `将为镜头 ${req.callId} 采样 ${req.numTakes ?? 1} 个 Take（模式：${mode}）。`,
            signal,
          );
          if (!ok) return wrapToolOutput({ cancelled: true, callId: req.callId });
          const res = await callSidecar(cfg.sidecarOrigin, "rollout", {
            method: "POST",
            body: { ...req, projectId, executionMode: mode },
            signal,
          });
          return wrapToolOutput(res);
        },
      },
      {
        name: "c2dSelectTake",
        label: "切换 Stage 04 生效视频 Take",
        description: "记录指定生成段导出时使用的版本（不花钱，不改动当前成片；需要再导出成片才会生效；如果剪辑决策表钉住了版本，导出会被拒绝）。保留全部历史版本并记录修正轨迹。",
        promptSnippet: "选定 Stage 04 某个 Take 作为成片镜头（$0 即时生效）。",
        parameters: z.toJSONSchema(selectTakeSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(_id, params, signal) {
          const req = selectTakeSchema.parse(params);
          const projectId = resolvePid(req.projectId);
          const res = await callSidecar(cfg.sidecarOrigin, "selectTake", {
            method: "POST",
            body: { ...req, projectId },
            signal,
          });
          return wrapToolOutput(res);
        },
      },
      {
        name: "c2dEditTimeline",
        label: "调整 Stage 05 切点并导出成片",
        description: "修改镜头入出点，可选导出成片（纯程序按剪辑决策表出片，不调用 AI、不重新剪辑，会替换当前成片）。音轨增益只在 Offline Mode 项目生效。",
        promptSnippet: "调整 Stage 05 切点，必要时导出成片。",
        parameters: z.toJSONSchema(editTimelineSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(id, params, signal) {
          const req = editTimelineSchema.parse(params);
          const projectId = resolvePid(req.projectId);
          let editRes: unknown = null;
          if (req.clips || req.tracks) {
            editRes = await callSidecar(cfg.sidecarOrigin, "editTimeline", {
              method: "POST",
              body: { projectId, clips: req.clips, tracks: req.tracks },
              signal,
            });
          }
          let reassembleRes: unknown = null;
          if (req.reassemble) {
            const ok = await confirmHeavyOp(
              id,
              "确认导出 Stage 05 成片（会替换当前成片）",
              `将使用最新切点与音轨参数对项目 ${projectId} 执行 FFmpeg 成片拼接。`,
              signal,
            );
            if (!ok) return wrapToolOutput({ editRes, reassembleCancelled: true });
            reassembleRes = await callSidecar(cfg.sidecarOrigin, "reassemble", {
              method: "POST",
              body: { projectId },
              signal,
            });
          }
          return wrapToolOutput({ editRes, reassembleRes });
        },
      },
    ];
  },
};

export default plugin;
