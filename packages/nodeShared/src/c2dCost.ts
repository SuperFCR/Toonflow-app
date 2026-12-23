import { C2dApiError, c2dRequest } from "./c2dClient";

// D7 A3: one way to write money in every c2d card. Unknown is never written as $0, subscription quota counts as
// unknown, 「免费」 only for what is certainly free, 「尚无费用记录」 when nothing was spent yet.

export type C2dCostClass = "free" | "llm" | "paid";

/** Reference credits of a subscription (Gemini CLI, Google Flow): the dollar cost stays unknown. */
export type C2dSubscription = { credits?: number | null; credits_min?: number | null; credits_max?: number | null; name_zh?: string | null } | null;

/**
 * A cost range: null min/max means it cannot be priced. `unknown_parts` counts the parts that could not be priced
 * (they are not counted as 0 in min/max).
 */
export type C2dCostRange = {
  min_usd: number | null;
  max_usd: number | null;
  unknown_parts?: number | null;
  complete?: boolean;
  approximate?: boolean;
  costClass?: C2dCostClass;
  subscription?: C2dSubscription;
  label_zh?: string | null;
};

export type C2dEstimatePart = {
  kind: "video" | "image" | "llm" | "tts" | "music" | "compute" | string;
  what_zh: string;
  count?: { min: number; max: number } | null;
  unit_usd?: number | null;
  min_usd: number | null;
  max_usd: number | null;
  unknown: boolean;
  approximate?: boolean;
  basis?: "provider_list_price" | "observed_ledger" | "subscription" | "unpriced" | "not_computable_yet" | string;
  subscription?: C2dSubscription;
  evidence?: string | null;
};

export type C2dEstimateStage = {
  stage: string;
  title_zh: string;
  will_run: boolean;
  reason_zh?: string | null;
  min_usd: number | null;
  max_usd: number | null;
  unknown_parts: number;
  parts?: C2dEstimatePart[];
};

export type C2dEstimateCall = {
  call_id: string;
  action: "keep" | "first_shoot" | "reshoot_changed" | "held_needs_confirmation" | "held_quota_exhausted" | string;
  takes?: { used: number; max: number; left: number } | null;
  per_take_usd?: number | null;
};

export type C2dBlocker = { call_id?: string; code: string; message_zh?: string };

export type C2dSpent = { known_usd: number; unknown_count: number; subscription_count?: number; label_zh?: string };

/** `c2d.run_estimate.v1` (C1). Read-only: estimating never calls a provider or an LLM. */
export type C2dEstimate = {
  version?: string;
  kind: "run" | "rollout" | "cardOp" | "sceneReview" | "saveScript" | string;
  target?: string | null;
  currency?: string;
  costClass: C2dCostClass;
  /** What does not stop the action but has to be said before it (Chinese). */
  warnings_zh?: string[];
  total: C2dCostRange & { unknown_parts: number };
  stages?: C2dEstimateStage[];
  calls?: C2dEstimateCall[];
  /** Already filmed segments that would need a reshoot. */
  dirtyVideoCalls?: string[];
  affectedCalls?: string[];
  spent?: C2dSpent | null;
  budget?: { limit_usd: number | null; remaining_usd: number | null; cost_unknown?: boolean } | null;
  blockers?: C2dBlocker[];
  notes_zh?: string[];
};

export type C2dEstimateRequest = {
  projectId: string;
  kind: "run" | "rollout" | "cardOp" | "sceneReview" | "saveScript";
  /** kind=run: full | previs | continue. */
  target?: string;
  fromStage?: string;
  /** rollout: the rollout body; cardOp: {cardId, op, model?}; sceneReview: {sceneId}; saveScript: {scriptText}. */
  params?: Record<string, unknown>;
};

export type CardSourceChange =
  | { op: "revert_version"; versionId: string }
  | { op: "upload_override"; uploadBase64: string; uploadFilename: string };

export type C2dEstimateResponse = { estimate: C2dEstimate; estimateToken: string };

export function getC2dEstimate(request: C2dEstimateRequest, signal?: AbortSignal) {
  return c2dRequest<C2dEstimateResponse>("estimate", { body: request, signal });
}

/** 409 estimate_changed: the action was refused because the estimate moved; show the new one and ask again. */
export function estimateChangedOf(err: unknown): C2dEstimateResponse | null {
  if (!(err instanceof C2dApiError) || err.errorCode !== "estimate_changed") return null;
  const data = err.data as Partial<C2dEstimateResponse> | null;
  return data?.estimate && typeof data.estimateToken === "string" ? { estimate: data.estimate, estimateToken: data.estimateToken } : null;
}

export const costClassLabels: Record<C2dCostClass, string> = {
  free: "免费",
  llm: "调用大模型",
  paid: "付费媒体",
};

export function costClassLabel(value: string | null | undefined) {
  return (value && costClassLabels[value as C2dCostClass]) || "费用类别未知";
}

function isMoney(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** "$1.20"; a positive amount below a cent is "< $0.01" (never "$0.00"); exactly 0 is "$0". */
export function formatUsdAmount(value: number) {
  if (value === 0) return "$0";
  if (value < 0.005) return "< $0.01";
  return `$${value.toFixed(2)}`;
}

function creditsText(sub: NonNullable<C2dSubscription>) {
  const lo = isMoney(sub.credits_min) ? sub.credits_min : isMoney(sub.credits) ? sub.credits : null;
  const hi = isMoney(sub.credits_max) ? sub.credits_max : lo;
  if (lo === null || hi === null) return "订阅额度";
  return lo === hi ? `订阅额度（约 ${lo} 积分）` : `订阅额度（约 ${lo}–${hi} 积分）`;
}

/**
 * A3 wording of a cost range:
 * - all priced: 「约 $a–$b」, 「约 $a」 when equal; nothing to pay: 「免费」;
 * - some unpriced: 「约 $a–$b，另有 N 项费用未知」 (`short`: 「另有 N 项未知」, for confirm buttons);
 * - nothing priced: 「未知」, or 「订阅额度（约 N 积分），美元费用未知」 for a subscription.
 */
export function formatCost(cost: C2dCostRange | null | undefined, options: { short?: boolean } = {}): string {
  const unknownWord = options.short ? "费用未知" : "未知";
  if (!cost) return unknownWord;
  if (cost.costClass === "free") return "免费";
  const unknown = Math.max(0, Math.round(Number(cost.unknown_parts ?? 0)) || 0);
  const sub = cost.subscription ?? null;
  const priced = isMoney(cost.min_usd) && isMoney(cost.max_usd);
  const lo = priced ? Math.min(cost.min_usd as number, cost.max_usd as number) : 0;
  const hi = priced ? Math.max(cost.min_usd as number, cost.max_usd as number) : 0;
  // Nothing priced, or only zero-dollar parts priced next to unknown ones: the money is unknown.
  if (!priced || (hi === 0 && (unknown > 0 || sub))) return sub ? `${creditsText(sub)}，美元费用未知` : unknownWord;
  if (hi === 0) return "免费";
  const range = formatUsdAmount(lo) === formatUsdAmount(hi) ? `约 ${formatUsdAmount(hi)}` : `约 ${formatUsdAmount(lo)}–${formatUsdAmount(hi)}`;
  const extras: string[] = [];
  if (unknown) extras.push(options.short ? `另有 ${unknown} 项未知` : `另有 ${unknown} 项费用未知`);
  if (sub) extras.push(`含${creditsText(sub)}，美元费用未知`);
  return extras.length ? `${range}，${extras.join("；")}` : range;
}

/** The cost of one estimate stage (its own min/max/unknown). */
export function formatStageCost(stage: Pick<C2dEstimateStage, "min_usd" | "max_usd" | "unknown_parts" | "will_run">) {
  if (!stage.will_run) return "不需要重跑";
  return formatCost({ min_usd: stage.min_usd, max_usd: stage.max_usd, unknown_parts: stage.unknown_parts });
}

/** An estimate in which no stage has to run at all. */
export function estimateNothingToRun(estimate: C2dEstimate | null | undefined) {
  const stages = estimate?.stages ?? [];
  return stages.length > 0 && stages.every(stage => !stage.will_run);
}

export type C2dSpendInput = {
  knownUsd?: number | null;
  unknownCount?: number | null;
  subscriptionCount?: number | null;
};

/**
 * Money already spent (badges, home page): 「已花 $x.xx」, plus 「另有 N 笔未知」 when some records have no amount;
 * 「尚无费用记录」 when there is no record at all (never 「$0.00」).
 */
export function formatSpent(spend: C2dSpendInput | null | undefined): string {
  if (!spend) return "尚无费用记录";
  const known = isMoney(spend.knownUsd) ? spend.knownUsd : 0;
  const unknown = Math.max(0, Math.round(Number(spend.unknownCount ?? 0)) || 0);
  const subs = Math.max(0, Math.round(Number(spend.subscriptionCount ?? 0)) || 0);
  if (known <= 0 && !unknown && !subs) return "尚无费用记录";
  if (known <= 0 && !unknown) return `只用了订阅额度（${subs} 笔），美元费用未知`;
  if (known <= 0) return `已花金额未知（${unknown} 笔）`;
  return unknown ? `已花 $${known.toFixed(2)}，另有 ${unknown} 笔未知` : `已花 $${known.toFixed(2)}`;
}

/** The spend line of an estimate (C1 `spent`). */
export function formatEstimateSpent(spent: C2dSpent | null | undefined) {
  if (!spent) return "尚无费用记录";
  return formatSpent({ knownUsd: spent.known_usd, unknownCount: spent.unknown_count, subscriptionCount: spent.subscription_count ?? 0 });
}

export function formatBudget(budget: C2dEstimate["budget"]) {
  if (!budget || budget.limit_usd == null) return "没有设项目预算";
  const remaining = isMoney(budget.remaining_usd) ? `剩 $${budget.remaining_usd.toFixed(2)}` : "剩余未知";
  return `项目预算 $${budget.limit_usd.toFixed(2)}，${remaining}${budget.cost_unknown ? "（有未知费用，实际剩余可能更少）" : ""}`;
}
