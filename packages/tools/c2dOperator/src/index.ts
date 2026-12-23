import { basename } from "node:path";
import { z } from "zod";
import type { QuestionContext, ToolPlugin } from "@code2verse/tools-scaffold/runtime";

// D7: no global offline/live switch and no "auto-approve paid operations". Anything that may cost money is estimated
// first (POST estimate, read-only) and confirmed by the user through the question channel, with the amount in the
// confirm option. Changing a free asset version also needs approval if it invalidates filmed segments.
const configSchema = z.object({
  sidecarOrigin: z.string().trim().default("http://127.0.0.1:8795"),
});

/** A sidecar refusal with its envelope data (errorCode, estimate, estimateToken, blockers …). */
class SidecarError extends Error {
  readonly status: number;
  readonly data: unknown;
  constructor(message: string, status: number, data: unknown) {
    const code = (data as { errorCode?: string } | null)?.errorCode;
    const hint = code === "project_running" || (status === 423 && code !== "project_busy") ? "项目正在运行，只用 c2dGetContext 查询进度，解锁后重新估价。"
      : code === "estimate_changed" ? "重新获取估价并请用户确认，不能复用旧签名。"
      : code === "no_question_channel" || code === "confirm_spend_required" ? "请用户在 Studio 画布确认费用，停止自动重试。"
      : status === 409 ? "用 c2dGetContext 刷新项目状态，再按最新提案操作。" : "";
    super([code && `[${code}]`, message, hint].filter(Boolean).join(" "));
    this.status = status;
    this.data = data;
  }
  get errorCode(): string | null {
    const code = (this.data as { errorCode?: unknown } | null)?.errorCode;
    return typeof code === "string" ? code : null;
  }
}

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
    throw new SidecarError(payload?.message || `Studio 后端没有正常响应，请稍后重试（HTTP ${response.status}）`, payload?.code ?? response.status, payload?.data ?? null);
  }
  return payload.data;
}

function wrapToolOutput(details: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(details, null, 2) }],
    details,
  };
}

// ---- estimate + confirm (D7 A3 / C1) ----

type CostRange = { min_usd: number | null; max_usd: number | null; unknown_parts?: number | null; label_zh?: string | null };
type Estimate = {
  costClass?: "free" | "llm" | "paid";
  dirtyVideoCalls?: string[];
  affectedCalls?: string[];
  total: CostRange;
  blockers?: { call_id?: string; code: string; message_zh?: string }[];
  notes_zh?: string[];
};
type EstimateResponse = { estimate: Estimate; estimateToken: string };
type EstimateRequest = { kind: "run" | "rollout" | "cardOp"; target?: string; fromStage?: string; params?: Record<string, unknown> };

function usd(value: number) {
  if (value === 0) return "$0";
  return value < 0.01 ? "< $0.01" : `$${value.toFixed(2)}`;
}

/** Same rules as the Studio cards: unknown is never $0, 「免费」 only when certainly free. */
function costText(estimate: Estimate) {
  const total = estimate.total;
  if (total.label_zh) return total.label_zh;
  if (estimate.costClass === "free") return "免费";
  const unknown = total.unknown_parts ?? 0;
  if (total.min_usd == null || total.max_usd == null) return "费用未知";
  if (total.max_usd === 0 && !unknown) return "免费";
  const range = total.min_usd === total.max_usd ? `约 ${usd(total.min_usd)}` : `约 ${usd(total.min_usd)}–${usd(total.max_usd)}`;
  return unknown ? `${range}，另有 ${unknown} 项费用未知` : range;
}

// Readable names for the confirm questions (mirrors nodeShared c2dLabels callLabel / enumLabel, which this Node
// tool cannot import): a segment is never named by its call id, a video model never by its raw key.
function segmentName(callId: string) {
  const id = callId.trim();
  const shots = /^C_(B\d+_S\d+(?:__B\d+_S\d+)*)$/i.exec(id);
  if (shots) {
    const parts = shots[1].split("__").map(s => /^B(\d+)_S(\d+)$/i.exec(s)!).map(m => ({ beat: Number(m[1]), shot: Number(m[2]) }));
    if (parts.every(p => p.beat === parts[0].beat)) {
      const nums = parts.map(p => p.shot);
      const run = nums.length > 1 && nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
      return `第 ${parts[0].beat} 节拍第 ${run ? `${nums[0]}–${nums[nums.length - 1]}` : nums.join("、")} 镜`;
    }
    return parts.map(p => `第 ${p.beat} 节拍第 ${p.shot} 镜`).join("、");
  }
  const numbered = /^(?:C_?(?:[A-Z]+_?)?|SEG_?)(\d+)([a-z]?)$/i.exec(id);
  return numbered ? `第 ${Number(numbered[1])}${numbered[2].toLowerCase()} 段` : "这一段";
}

const VIDEO_MODEL_NAMES: [RegExp, string][] = [
  [/^(?:minimax_)?h3_highspeed/, "MiniMax H3 快速版"],
  [/^(?:minimax_)?h3(?:$|_)/, "MiniMax H3"],
  [/^(?:minimax|hailuo)/, "MiniMax"],
  [/^magi(?:_?2)?(?:$|_)/, "Sand AI MAGI-2"],
  [/^seedance/, "豆包 Seedance"],
  [/^(?:gflow_)?veo/, "Google Veo"],
  [/^(?:gflow|omni)/, "Google Flow"],
];
function videoModelName(model: string) {
  const key = model.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return VIDEO_MODEL_NAMES.find(([re]) => re.test(key))?.[1] ?? "其他视频服务";
}

function estimateChangedOf(err: unknown): EstimateResponse | null {
  if (!(err instanceof SidecarError) || err.errorCode !== "estimate_changed") return null;
  const data = err.data as Partial<EstimateResponse> | null;
  return data?.estimate && typeof data.estimateToken === "string" ? { estimate: data.estimate, estimateToken: data.estimateToken } : null;
}

type PaidOutcome<T> =
  | { ok: true; result: T; estimate: Estimate }
  | { ok: false; reason: "no_question_channel" | "blocked" | "declined"; estimate?: Estimate; message: string };

/**
 * Estimate → ask the user (the confirm option carries the amount) → run with confirmSpend and the estimateToken.
 * A 409 estimate_changed asks again with the new amount (once); nothing runs without an answer.
 */
async function confirmPaid<T>(options: {
  origin: string;
  question: QuestionContext | undefined;
  toolCallId: string;
  projectId: string;
  request: EstimateRequest;
  initial?: EstimateResponse;
  title: string;
  action: string;
  lines: string[];
  exec: (estimateToken: string) => Promise<T>;
  signal?: AbortSignal;
}): Promise<PaidOutcome<T>> {
  const { origin, question, toolCallId, projectId, request, title, action, lines, exec, signal } = options;
  if (!question) {
    return { ok: false, reason: "no_question_channel", message: `「${action}」需要用户确认。当前没有提问通道，已拒绝操作。请用户在 Studio 画布上查看影响并确认。` };
  }
  let current = options.initial ?? await callSidecar(origin, "estimate", { method: "POST", body: { projectId, ...request }, signal }) as EstimateResponse;
  for (let attempt = 0; attempt < 2; attempt++) {
    const estimate = current.estimate;
    if (estimate.blockers?.length) {
      const why = estimate.blockers.map(b => `${b.call_id ? `${segmentName(b.call_id)}：` : ""}${b.message_zh || "原因没有记录，请联系技术支持"}`).join("；");
      return { ok: false, reason: "blocked", estimate, message: `不能开始：${why}` };
    }
    const reverting = request.kind === "cardOp" && request.params?.op === "revert_version";
    const amount = reverting && estimate.costClass === "free" ? "免费（$0）" : costText(estimate);
    const segments = [...new Set(estimate.dirtyVideoCalls)].map(segmentName);
    const impact = segments.length ? `\n以下已拍视频将被标为待重拍，后续重拍可能产生费用。\n${segments.join("、")}` : "";
    const confirmOption = `确认${action}（${amount}）`;
    const notes = estimate.notes_zh?.length ? `\n说明：${estimate.notes_zh.join("；")}` : "";
    const changed = attempt > 0 ? "估价刚变了，下面是重新估的金额（还没有开始，也没有花钱）。\n" : "";
    const answer = await question.ask(toolCallId, {
      title,
      question: `${changed}${lines.join("\n")}\n预计费用：${amount}${impact}${notes}`,
      options: [confirmOption, "取消"],
    }, signal);
    if (answer.skipped || answer.answer !== confirmOption) {
      return { ok: false, reason: "declined", estimate, message: "用户没有确认，没有开始，也没有花钱。" };
    }
    try {
      return { ok: true, result: await exec(current.estimateToken), estimate };
    } catch (err) {
      const fresh = estimateChangedOf(err);
      if (!fresh) throw err;
      current = fresh;
    }
  }
  return { ok: false, reason: "declined", message: "估价连续变化，已停下，没有开始，也没有花钱。请稍后再试。" };
}

function paidOutput<T>(outcome: PaidOutcome<T>, extra: Record<string, unknown> = {}) {
  if (outcome.ok) return wrapToolOutput({ ...extra, started: true, costLabel: costText(outcome.estimate), result: outcome.result });
  return wrapToolOutput({
    ...extra,
    started: false,
    reason: outcome.reason,
    message: outcome.message,
    ...(outcome.estimate ? { costLabel: costText(outcome.estimate) } : {}),
  });
}

type Ledger = {
  knownUsd?: number; cashUsd?: number; subscriptionEquivalentUsd?: number; subscriptionCount?: number; unknownCount?: number;
  recentEntries?: {
    stage?: string; call_id?: string; kind?: string;
    result?: { rc?: number; ok?: boolean; outcome?: { success?: boolean; ok?: boolean; error?: string };
      cost_invoices?: { result_status?: string }[] };
  }[];
};

export function ledgerSummary(ledger: Ledger = {}) {
  const { knownUsd, cashUsd, subscriptionEquivalentUsd, subscriptionCount, unknownCount, recentEntries = [] } = ledger;
  const failures = recentEntries.flatMap(({ stage, call_id, result }) => {
    const outcome = result?.outcome;
    if (!result?.rc && result?.ok !== false && outcome?.ok !== false && outcome?.success !== false &&
      !result?.cost_invoices?.some(invoice => invoice.result_status === "failed")) return [];
    // Never forward a provider error body. Even the error field may include a whole raw reply.
    const error = outcome?.error ?? "";
    const reason = /\b402\b/.test(error) ? "HTTP 402" : /\b429\b/.test(error) ? "HTTP 429"
      : /timeout|timed out|new-project button/i.test(error) ? "timeout" : "failed";
    return [{ stage, callId: call_id, rc: result?.rc, reason }];
  });
  return { knownUsd, cashUsd, subscriptionEquivalentUsd, subscriptionCount, unknownCount, recentFailures: failures.slice(-5) };
}

type Summary = {
  state?: string; stoppedReason_zh?: string; activeJob?: { title_zh?: string } | null; notDone_zh?: string[];
  pendingApproval?: { approval_id: string; kind: string; stage: string; title_zh: string;
    director_diagnosis_zh?: string; options?: { id: string; label_zh?: string }[] };
};

function compactSummary({ state, stoppedReason_zh, activeJob, notDone_zh, pendingApproval: pending }: Summary) {
  return {
    state, stoppedReason_zh: stoppedReason_zh?.slice(0, 500) ?? null, runningNow_zh: activeJob?.title_zh ?? null, notDone_zh,
    pendingApproval: pending ? {
      approval_id: pending.approval_id, kind: pending.kind, stage: pending.stage, title_zh: pending.title_zh,
      director_diagnosis_zh: pending.director_diagnosis_zh?.slice(0, 400),
      options: pending.options?.map(({ id, label_zh }) => ({ id, label_zh })),
    } : null,
  };
}

type Graph = Record<string, unknown> & {
  storyline?: { todo?: {
    counts?: { must?: number; decide?: number; open?: number };
    items?: { class?: string; state?: string; title?: string; reason?: string; seconds?: number | null; callId?: string | null }[];
  } | null } | null;
  finalCut05?: { missingClipsCount?: number; missingSec?: number; filmDurationSec?: number | null; filmVerdict?: { text?: string } | null } | null;
};

/** The to-do list the user sees, with the same totals. It comes sorted: segments without a picture first. */
function todoSummary({ storyline, finalCut05: film }: Graph) {
  const { counts, items = [] } = storyline?.todo ?? {};
  return {
    open: counts?.open ?? 0, must: counts?.must ?? 0, decide: counts?.decide ?? 0,
    film: { missingSegments: film?.missingClipsCount ?? 0, missingSec: film?.missingSec ?? 0, durationSec: film?.filmDurationSec ?? null, verdict_zh: film?.filmVerdict?.text ?? null },
    items: items.filter(item => item.state === "open" && item.class !== "info").slice(0, 20)
      .map(({ class: level, title, reason, seconds, callId }) => ({ level, title, reason: reason?.slice(0, 240), seconds, callId })),
  };
}

// ---- schemas ----

const getContextSchema = z.object({
  projectId: z.string().max(128).optional().describe("可选项目 ID；省略时自动取当前打开的工作区项目"),
});

const runStartSchema = z.object({
  projectId: z.string().max(128).optional(),
  target: z.enum(["full", "previs", "continue"]).describe("full=一键出片（一路到成片）；previs=先出预演（01→03 白模，停下，不拍视频）；continue=预演之后开始出片（只配 runMode=default；auto 和 ask 停下后或预演后都用 full 接着做）"),
  fromStage: z.literal("upstream_01").optional().describe("从 01 剧本开始重跑（剧本改过之后）"),
  runMode: z.enum(["auto", "ask", "default"]).optional().describe("auto 全自动，ask 交互确认，default 一次跑完（不带导演）"),
  askPolicy: z.enum(["spend_and_repairs", "every_stage"]).optional().describe("交互确认时，在付费和返修前或每个阶段暂停"),
  onClarification: z.enum(["ask", "assume"]).optional().describe("缺少信息时向用户提问或按已有材料补全"),
  approve: z.string().startsWith("appr_").optional().describe("批准推荐方案，传 approval_id"),
  choose: z.string().regex(/^appr_[^:]+:.+$/).optional().describe("选择备选方案，传 approval_id:option_id"),
  grantExtraTake: z.string().min(1).optional().describe("交互确认时特批重拍一条，传获准的 call_id"),
  directive: z.string().trim().min(1).optional().describe("用户补充的剧情或导演指令"),
  approvalEstimateToken: z.string().startsWith("est_").optional().describe("续跑时传 pendingApproval.estimate.estimate_token"),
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
});

const rolloutSchema = z.object({
  projectId: z.string().max(128).optional(),
  callId: z.string().min(1).max(128),
  promptOverride: z.string().max(16000).optional(),
  videoProvider: z.string().max(64).optional(),
  model: z.string().max(128).optional(),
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
  })).optional(),
  // D7: no Studio mixer or subtitle switch (the sidecar refuses `tracks`); only in/out points are saved.
  reassemble: z.boolean().optional().describe("为 true 时保存后按当前选片和切点导出成片（免费，纯程序出片，会替换当前成片）"),
});

const runModeLabels = { auto: "全自动", ask: "交互确认", default: "一次跑完（不带导演）" } as const;
const runTitles = { full: "一键出片", previs: "先出预演", continue: "开始出片" } as const;

const plugin: ToolPlugin = {
  validateConfig: raw => configSchema.parse(raw ?? {}),
  createTools({ cwd, config, question, canvas }) {
    const cfg = configSchema.parse(config ?? {});
    const resolvePid = (explicit?: string) => explicit?.trim() || (cwd ? basename(cwd) : "");

    return [
      {
        name: "c2dGetContext",
        label: "读取 Code2Verse 画布上下文与账单",
        description: "只读获取当前项目的 Stage 01-05 状态、运行状态（运行中时项目只读）、画布选中节点、待办（todo 与用户看到的待办一致：open 总数、must 成片里没有画面、decide 等用户决定）、02A 资产摘要、02B 分镜、04 Takes、05 成片与已花金额。",
        promptSnippet: "读取当前 Code2Verse 项目全景状态、选中节点血缘和已花金额（只读，免费）。",
        parameters: z.toJSONSchema(getContextSchema, { io: "input", target: "draft-07" }),
        executionMode: "parallel",
        async execute(_id, params, signal) {
          const parsed = getContextSchema.parse(params ?? {});
          const projectId = resolvePid(parsed.projectId);
          const query = { projectId: projectId || undefined };
          const timeout = AbortSignal.timeout(4000);
          const [graph, runSummary] = await Promise.all([
            callSidecar(cfg.sidecarOrigin, "graph", { query, signal }) as Promise<Graph>,
            callSidecar(cfg.sidecarOrigin, "runSummary", { query, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
              .then(data => compactSummary(data as Summary)).catch(() => {
                signal?.throwIfAborted();
                return null;
              }),
          ]);
          let selectedNodes: unknown = [];
          if (canvas) {
            try {
              selectedNodes = await canvas.call({ name: "findCanvasNodes", args: { selectedOnly: true } }, signal);
            } catch {
              signal?.throwIfAborted();
            }
          }
          return wrapToolOutput({
            project: graph.project,
            stages: graph.stages,
            ledger: ledgerSummary((graph.ledger ?? {}) as Ledger),
            runSummary,
            todo: todoSummary(graph),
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
        name: "c2dRunStart",
        label: "出片（一键出片 / 先出预演 / 开始出片）",
        description:
          "启动或续跑出片，先估价再由用户确认。回应提案时沿用原目标 full 或 previs，附带 approvalEstimateToken，按用户决定传 approve、choose、grantExtraTake 或 directive。"
          + "全自动项目补充剧情时沿用 auto，其他提案用 ask。没有提问通道或项目运行中时拒绝。",
        promptSnippet: "估价并经用户确认后启动出片（付费）。",
        parameters: z.toJSONSchema(runStartSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(id, params, signal) {
          const req = runStartSchema.parse(params);
          const projectId = resolvePid(req.projectId);
          const title = runTitles[req.target];
          const outcome = await confirmPaid({
            origin: cfg.sidecarOrigin,
            question,
            toolCallId: id,
            projectId,
            request: { kind: "run", target: req.target, fromStage: req.fromStage, params: { runMode: req.runMode ?? "default" } },
            title: `确认${title}`,
            action: title,
            lines: [
              `${runModeLabels[req.runMode ?? "default"]} · ${title}${req.fromStage ? "（从「01 剧本」开始重新生成）" : ""}。`,
              ...(req.approve ? ["批准导演推荐方案"] : []),
              ...(req.choose ? [`选择方案 ${req.choose.slice(req.choose.indexOf(":") + 1)}`] : []),
              ...(req.grantExtraTake ? [`特批${segmentName(req.grantExtraTake)}额外重拍一条`] : []),
              ...(req.directive ? [`导演指令「${req.directive}」`] : []),
              req.target === "previs"
                ? "依次做 01 剧本、02A 资产（生成图片和声音，付费媒体）、02B 分镜、03 白模，出完白模就停，不拍视频。"
                : "本次花费上限：确认时的已知最高估价，超过就自动停下；算不出的部分无法封顶。运行期间项目只读。",
            ],
            exec: estimateToken => callSidecar(cfg.sidecarOrigin, "runStart", {
              method: "POST",
              body: { ...req, projectId, confirmSpend: true, estimateToken },
              signal,
            }),
            signal,
          });
          return paidOutput(outcome, { projectId, target: req.target });
        },
      },
      {
        name: "c2dCardOp",
        label: "02A 资产单卡原子操作",
        description:
          "对 Stage 02A 视觉/音频/母带卡执行 generate_one / reroll_one（付费媒体：先估价，经提问让用户确认，没有提问通道时拒绝）"
          + "或 revert_version（切换版本前估价，涉及已拍视频或需付费时先由用户确认）和 lock_card（免费）。",
        promptSnippet: "资产卡生成和重抽需确认。切换历史版本若影响已拍视频也需确认，锁定免费。",
        parameters: z.toJSONSchema(cardOpSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(id, params, signal) {
          const req = cardOpSchema.parse(params);
          const projectId = resolvePid(req.projectId);
          const body = { ...req, projectId };
          if (req.op === "lock_card") {
            return wrapToolOutput(await callSidecar(cfg.sidecarOrigin, "cardOp", { method: "POST", body, signal }));
          }

          const request: EstimateRequest = { kind: "cardOp", params: { cardId: req.cardId, op: req.op } };
          const reverting = req.op === "revert_version";
          let initial: EstimateResponse | undefined;
          if (reverting) {
            initial = await callSidecar(cfg.sidecarOrigin, "estimate", { method: "POST", body: { projectId, ...request }, signal }) as EstimateResponse;
            const { costClass, dirtyVideoCalls, blockers } = initial.estimate;
            if (costClass === "free" && !dirtyVideoCalls?.length && !blockers?.length) {
              return wrapToolOutput(await callSidecar(cfg.sidecarOrigin, "cardOp", { method: "POST", body, signal }));
            }
          }
          const action = reverting ? "切换历史版本" : req.op === "generate_one" ? "生成这张卡" : "重抽这张卡";
          const outcome = await confirmPaid({
            origin: cfg.sidecarOrigin, question, toolCallId: id, projectId, request, initial,
            title: `确认${action}`,
            action,
            lines: reverting ? ["切换后将使用选中的历史版本。"] : [
              `${action}${req.promptPatch ? `，修改说明：${req.promptPatch}` : ""}。新的卡片版本会设为正在用的版本；旧版本留在「卡片版本」里，可以免费换回。`,
              "用到这张卡的段会标为「条件已变·待人工确认」，之后一键出片会自动重拍它们（付费，另行估价确认）。",
            ],
            exec: estimateToken => callSidecar(cfg.sidecarOrigin, "cardOp", {
              method: "POST", body: { ...body, confirmSpend: true, estimateToken }, signal,
            }),
            signal,
          });
          return paidOutput(outcome, { cardId: req.cardId, op: req.op });
        },
      },
      {
        name: "c2dRollout",
        label: "为一个生成段再拍一条（Stage 04）",
        description:
          "为指定生成段再拍 1 条生成版本（可改提示词、换模型）。每段最多拍 2 条，拍满后只能换用已有版本或改剪辑。"
          + "付费：先估价，经提问让用户确认；没有提问通道时拒绝。",
        promptSnippet: "为一个生成段再拍一条（付费，先确认；每段最多 2 条）。",
        parameters: z.toJSONSchema(rolloutSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(id, params, signal) {
          const req = rolloutSchema.parse(params);
          const { projectId: explicitPid, ...fields } = req;
          const projectId = resolvePid(explicitPid);
          const outcome = await confirmPaid({
            origin: cfg.sidecarOrigin,
            question,
            toolCallId: id,
            projectId,
            request: { kind: "rollout", params: fields },
            title: `确认再拍一条（${segmentName(req.callId)}）`,
            action: "再拍一条",
            lines: [`${segmentName(req.callId)}：再拍 1 条生成版本${req.model ? `（视频模型：${videoModelName(req.model)}）` : ""}${req.promptOverride ? "，使用改过的提示词" : ""}。每段最多拍 2 条。`],
            exec: estimateToken => callSidecar(cfg.sidecarOrigin, "rollout", {
              method: "POST",
              body: { ...fields, projectId, confirmSpend: true, estimateToken },
              signal,
            }),
            signal,
          });
          return paidOutput(outcome, { callId: req.callId });
        },
      },
      {
        name: "c2dSelectTake",
        label: "切换 Stage 04 生效视频 Take",
        description: "记录指定生成段导出时使用的版本（免费，不改动当前成片；需要再导出成片才会生效；如果剪辑决策表钉住了版本，导出会被拒绝）。保留全部历史版本并记录修正轨迹。",
        promptSnippet: "选定 Stage 04 某个 Take 作为成片镜头（免费）。",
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
        description: "修改镜头入出点，可选导出成片（免费：纯程序按剪辑决策表出片，不调用 AI、不重新剪辑，会替换当前成片；有提问通道时导出前先确认）。",
        promptSnippet: "调整 Stage 05 切点，必要时导出成片（免费）。",
        parameters: z.toJSONSchema(editTimelineSchema, { io: "input", target: "draft-07" }),
        executionMode: "sequential",
        async execute(id, params, signal) {
          // D7: no mixer / subtitle switch. Say so instead of silently dropping a stray `tracks`.
          if (params && typeof params === "object" && "tracks" in params) {
            throw new Error("Studio 没有混音、增益、静音或字幕开关，c2dEditTimeline 只能改入出点（clips）；音轨按剪辑决策表处理");
          }
          const req = editTimelineSchema.parse(params);
          if (!req.clips?.length && !req.reassemble) throw new Error("没有要改的切点：请传 clips，或 reassemble: true 导出成片");
          const projectId = resolvePid(req.projectId);
          let editRes: unknown = null;
          if (req.clips?.length) {
            editRes = await callSidecar(cfg.sidecarOrigin, "editTimeline", {
              method: "POST",
              body: { projectId, clips: req.clips },
              signal,
            });
          }
          let reassembleRes: unknown = null;
          if (req.reassemble) {
            // Free, but it replaces the current film: ask when a question channel exists.
            if (question) {
              const confirmOption = "确认导出成片（免费）";
              const answer = await question.ask(id, {
                title: "确认导出成片（会替换当前成片）",
                question: "按最新的切点导出成片：免费，不调用 AI，会替换当前成片。",
                options: [confirmOption, "取消"],
              }, signal);
              if (answer.skipped || answer.answer !== confirmOption) return wrapToolOutput({ editRes, reassembleCancelled: true });
            }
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
