import { c2dGet, type C2dEnvelope } from "./c2dClient";
import type { BeatCameraEdit, CameraPatchSource, WhiteboxIssueSeverity } from "./c2dWhitebox";

// Hand-set camera paths (Stage 03 patch) and the one-click fix flow, as served by the Code2Verse Studio sidecar.
// Coordinates are metres with Y up (the previs_solved frame); times are absolute episode seconds; fov is vertical degrees.

export type Vec3 = [number, number, number];
export type DeskInterpolation = "monotone_cubic" | "linear";

export type DeskKeyframe = { t: number; position: Vec3; target: Vec3; fov: number; roll: number };

/** A solved camera key (Y up). `focal_mm` and the rest are present on solver rows, not always on desk rows. */
export type DeskCamera = {
  t: number;
  pos: Vec3;
  look: Vec3;
  fov: number;
  roll?: number;
  focal_mm?: number;
  focus_distance?: number;
  aperture?: number;
};

export type DeskComponentPart = {
  shape: "box" | "rounded_box" | "cylinder" | "wedge" | string;
  size: Vec3;
  center: Vec3;
  /** Degrees, applied in ZYX order. */
  rotation: Vec3;
  gray?: number;
  role?: string;
};
export type DeskComponent = { kind: string; parts: DeskComponentPart[]; [field: string]: unknown };

/** Render-job frame without `cam`: `chars[].pos` is [x, z] with `elev` = y; component transforms stay Y up. */
export type DeskFrameChar = {
  pos: [number, number];
  elev?: number;
  rot_z: number;
  pose_a?: string;
  component?: DeskComponent;
  rgb?: number[];
  height_factor?: number;
};
export type DeskCutaway = { hidden: string[]; hidden_parts: Record<string, string[]> };
export type DeskFrame = DeskCutaway & {
  t: number;
  location?: string;
  shot?: string;
  chars: Record<string, DeskFrameChar>;
  component_transforms: Record<string, { position: Vec3; yaw: number; distance?: number }>;
  /** Job coordinates ([x, z, y]); the current solver sends none. */
  box_offsets?: Record<string, Vec3>;
  box_transforms?: Record<string, { pos: Vec3; rot_z: number }>;
};
export type DeskCharacter = { height: number; rgb?: number[]; radius?: number; pose_components?: Record<string, DeskComponent> };
export type DeskBox = { id: string; min: Vec3; max: Vec3; gray?: number };
export type DeskLocation = {
  type: string;
  size: { width_m?: number; height_m?: number; depth_m?: number };
  boxes: DeskBox[];
  components: { id: string; component: DeskComponent; position?: Vec3; yaw?: number }[];
};
export type DeskIssue = { code: string; severity: WhiteboxIssueSeverity | string; shot?: string; entity?: string | null; detail?: string };

export type PrevisDesk = {
  version: "previs.desk.v1";
  shotId: string;
  callId: string | null;
  controlLevel: string;
  location: string;
  width: number;
  height: number;
  fps: number;
  aspect: number;
  t0: number;
  t1: number;
  /** Core key times of this shot; frames, cameras and cutaways are aligned with it. */
  times: number[];
  characters: Record<string, DeskCharacter>;
  locationData: DeskLocation;
  frames: DeskFrame[];
  autoCameras: DeskCamera[];
  currentCameras: DeskCamera[];
  seedKeyframes: DeskKeyframe[];
  measuredText: string;
  issues: DeskIssue[];
  allowDraftVideo: boolean | null;
  rendererSceneSha: string;
};

export type CameraPatchRecord = {
  shot_id: string;
  source: CameraPatchSource;
  note: string;
  interpolation: DeskInterpolation;
  keyframes: DeskKeyframe[];
  base: { spec_sha256: string; world_sha256: string; t0: number; t1: number; t_min: number; t_max: number; fps: number; aspect: number };
  created_by: string;
  created_at: string;
  sha256: string;
};

export type PrevisDeskResponse = {
  desk: PrevisDesk;
  patch: CameraPatchRecord | null;
  patchFileSha: string;
  cameraEdit: BeatCameraEdit | null;
};

export type DeskKeyframeError = string | { index?: number; field?: string; message?: string; code?: string };
export type DeskPreview = {
  cameras: DeskCamera[];
  cutaway: DeskCutaway[];
  measuredText: string;
  issues: DeskIssue[];
  allowDraftVideo: boolean | null;
  keyframeErrors: DeskKeyframeError[];
};

export type FixMode = "previs" | "camera" | "replan" | "reshoot";
export type FixRole = "edited" | "plate_sibling" | "tail_dependent" | "rereview";
export type FixAction = "rerender_previs" | "mark_condition_changed" | "reshoot" | "rereview";
export type FailureType = "action" | "character" | "camera" | "artifact" | "other";

export type FixImpactCall = {
  call_id: string;
  shot_ids: string[];
  role: FixRole;
  action: FixAction;
  reason_zh?: string;
  has_takes: boolean;
  selected_take: string | null;
  condition: { changed: boolean; reason: string | null };
  quota: { max: number; used: number; left: number };
  /** null = the provider cannot price it; never shown as 0. */
  cost_per_take_usd: number | null;
  opening_regen: boolean;
  levels: Record<string, string>;
};
export type FixBlocker = { call_id?: string; code: "quota_exhausted" | "budget_exceeded" | "busy" | string; message_zh?: string };
export type FixImpact = {
  version: "c2d.fix_impact.v1";
  mode: FixMode;
  shot_id: string;
  exact: boolean;
  calls: FixImpactCall[];
  invocations: string[][];
  cost: { min_usd: number; max_usd: number; unknown_calls: string[] };
  budget: { limit_usd: number | null; spent_usd: number | null; remaining_usd: number | null };
  blockers: FixBlocker[];
  llm_steps_zh: string[];
  paid_steps_zh: string[];
  notes_zh: string[];
};

/** `plan_apply` result and the `APPLY_RESULT` line of scripts/c2d_previs_apply.py (same fields). */
export type PrevisApplyResult = {
  ok?: boolean;
  llm_calls?: number;
  error_code?: string | null;
  message?: string;
  patch_file_sha?: string;
  changed_shots?: string[];
  restored_shots?: string[];
  stale_shots?: Record<string, string>;
  affected_calls?: string[];
  plate_renames?: Record<string, [string, string]>;
  issues?: Record<string, DeskIssue[]>;
  allow_draft_video?: Record<string, boolean>;
  side_effect_shots?: string[];
  rendered_units?: number;
  reused_units?: number;
  render_fake?: boolean;
  render_wall_s?: number;
  approximate?: boolean;
};

export type FixImpactResponse = {
  impact: FixImpact;
  previsPlan: PrevisApplyResult | null;
  impactToken: string;
  patchFileSha: string;
};

export type C2dJobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";
export type C2dJob<R = unknown> = {
  jobId: string;
  projectId: string;
  jobType: string;
  targetId: string;
  title: string;
  status: C2dJobStatus;
  progress: number;
  message: string;
  result: R | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
};

export type PrevisApplyJobResult = { ok: boolean; stage: "apply"; apply?: PrevisApplyResult | null; message?: string; errorCode?: string };

export type FixStepName = "apply" | "replan" | "reject" | "recompile" | "generate" | "export";
export type FixStoppedAt =
  | "needs_reconfirm"
  | "apply_failed"
  | "replan_failed"
  | "reject_failed"
  | "recompile_failed"
  | "generation_failed"
  | "export_failed";
export type FixRunJobResult = {
  ok: boolean;
  stoppedAt: FixStoppedAt | null;
  /** `llmCalls` is null when the step cannot count its LLM calls. */
  steps: { name: FixStepName | string; ok: boolean; llmCalls: number | null; message: string }[];
  reshotCalls: string[];
  /**
   * needs_reconfirm only: the impact the job recomputed, with its token, previs plan and patch file sha (together a
   * ready fixImpact response, see `reconfirmImpactOf`). null when that recompute failed; `message` then says so.
   */
  newImpact: FixImpact | null;
  newImpactToken?: string;
  newPrevisPlan?: PrevisApplyResult | null;
  patchFileSha?: string;
  finalVideo: string | null;
  message?: string;
};

/** The recomputed impact of a needs_reconfirm stop, shaped like a fixImpact response; null if the job has none. */
export function reconfirmImpactOf(result: FixRunJobResult | null | undefined): FixImpactResponse | null {
  if (result?.stoppedAt !== "needs_reconfirm" || !result.newImpact || !result.newImpactToken || !result.patchFileSha) return null;
  return {
    impact: result.newImpact,
    previsPlan: result.newPrevisPlan ?? null,
    impactToken: result.newImpactToken,
    patchFileSha: result.patchFileSha,
  };
}

// ---- Requests ----

/** A sidecar refusal with its envelope data kept (errorCode, impact, activeJob …). */
export class C2dApiError extends Error {
  readonly status: number;
  readonly data: unknown;
  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
  get errorCode(): string | null {
    const code = (this.data as { errorCode?: unknown } | null)?.errorCode;
    return typeof code === "string" ? code : null;
  }
}

async function c2dRequest<T>(routeName: string, init: { query?: Record<string, string>; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const query = new URLSearchParams(init.query ?? {}).toString();
  const response = await fetch(`/api/c2d/${routeName}${query ? `?${query}` : ""}`, {
    method: init.body === undefined ? "GET" : "POST",
    headers: init.body === undefined
      ? { "x-toonflow-workspace": "1" }
      : { "Content-Type": "application/json", "x-toonflow-workspace": "1" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  const payload = await response.json().catch(() => null) as C2dEnvelope<T> | null;
  if (!payload || payload.code !== 200) {
    throw new C2dApiError(payload?.message || `请求 /api/c2d/${routeName} 失败 (HTTP ${response.status})`, payload?.code ?? response.status, payload?.data ?? null);
  }
  return payload.data;
}

export function getPrevisDesk(projectId: string, shotId: string, signal?: AbortSignal) {
  return c2dRequest<PrevisDeskResponse>("previsDesk", { query: { projectId, shotId }, signal });
}

/** Python smooths the keyframes (the browser never does) and returns cameras and cutaways on `desk.times`. Writes nothing. */
export function previewDeskPath(projectId: string, shotId: string, keyframes: DeskKeyframe[], interpolation: DeskInterpolation, signal?: AbortSignal) {
  return c2dRequest<DeskPreview>("previsDeskPreview", { body: { projectId, shotId, keyframes, interpolation }, signal });
}

export type FixImpactRequest = {
  projectId: string;
  shotId: string;
  mode: FixMode;
  keyframes?: DeskKeyframe[];
  interpolation?: DeskInterpolation;
  clear?: boolean;
  note?: string;
};
export function getFixImpact(body: FixImpactRequest, signal?: AbortSignal) {
  return c2dRequest<FixImpactResponse>("fixImpact", { body, signal });
}

export type PrevisApplyRequest = {
  projectId: string;
  shotId: string;
  action: "save" | "clear";
  keyframes?: DeskKeyframe[];
  interpolation?: DeskInterpolation;
  patchFileSha: string;
  impactToken: string;
};
/** Free and LLM-free: re-renders this shot's previs (job stage03_previs_apply). 409 impact_changed carries the new impact. */
export function startPrevisApply(body: PrevisApplyRequest) {
  return c2dRequest<{ ok: boolean; job: C2dJob<PrevisApplyJobResult> }>("previsApply", { body });
}

export type FixRunRequest = {
  projectId: string;
  shotId: string;
  mode: Exclude<FixMode, "previs">;
  impactToken: string;
  patchFileSha?: string;
  keyframes?: DeskKeyframe[];
  interpolation?: DeskInterpolation;
  note?: string;
  reason?: string;
  failureType?: FailureType;
};
/** Paid: re-shoots the confirmed segments and re-exports the film (job stage_fix). */
export function startFixRun(body: FixRunRequest) {
  return c2dRequest<{ ok: boolean; job: C2dJob<FixRunJobResult> }>("fixRun", {
    body: { ...body, executionMode: "live", confirmSpend: true },
  });
}

// ---- B13: review of one scene on request ----

export const SCENE_REVIEW_JOB_TYPE = "stage03_scene_review";
export type SceneReviewResult = {
  ok: boolean;
  scene_id: string;
  llm_calls: number | null;
  status?: "passed" | "blocked" | "unavailable" | null;
  reason?: string | null;
  reused?: boolean;
  was_pending?: boolean;
  error_code?: string | null;
  message: string;
};
export type SceneReviewJobResult = {
  ok: boolean;
  stage: "scene_review";
  sceneId: string;
  review: SceneReviewResult | null;
  message: string;
  errorCode: string | null;
  llmCalls: number | null;
};
/** Calls the LLM (job stage03_scene_review); the body always confirms that. 409 project_busy / 423 project_running. */
export function startSceneReview(projectId: string, sceneId: string) {
  return c2dRequest<{ ok: boolean; job: C2dJob<SceneReviewJobResult>; message?: string }>("sceneReview", {
    body: { projectId, sceneId, confirmLlm: true },
  });
}

const finishedStatuses = new Set<C2dJobStatus>(["succeeded", "failed", "cancelled"]);

/** The queued or running scene review job of this scene, if any (e.g. started from another card). */
export async function activeSceneReviewJob(projectId: string, sceneId: string, signal?: AbortSignal) {
  const { jobs } = await c2dGet<{ jobs: C2dJob<SceneReviewJobResult>[] }>("jobs", { projectId }, signal);
  return jobs.find(job => job.jobType === SCENE_REVIEW_JOB_TYPE && job.targetId === sceneId && !finishedStatuses.has(job.status)) ?? null;
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Polls `jobs` every 2 s until the job ends; a few failed polls in a row (sidecar restarting) are tolerated. */
export async function waitC2dJob<R = unknown>(
  projectId: string,
  jobId: string,
  onProgress?: (job: C2dJob<R>) => void,
  options: { signal?: AbortSignal; intervalMs?: number } = {},
): Promise<C2dJob<R>> {
  const { signal, intervalMs = 2000 } = options;
  let misses = 0;
  for (;;) {
    signal?.throwIfAborted();
    try {
      const { jobs } = await c2dGet<{ jobs: C2dJob<R>[] }>("jobs", { projectId }, signal);
      const job = jobs.find(row => row.jobId === jobId);
      if (job) {
        misses = 0;
        onProgress?.(job);
        if (finishedStatuses.has(job.status)) return job;
      } else if (++misses >= 5) {
        throw new Error(`找不到作业 ${jobId}，侧车可能已重启；请到作业列表查看`);
      }
    } catch (err) {
      if (signal?.aborted || ++misses >= 5) throw err;
    }
    await sleep(intervalMs, signal);
  }
}

// ---- Labels (plain Chinese; the fix dialog and the desk use them) ----

export const fixModeLabels: Record<FixMode, string> = {
  previs: "只重做预演",
  camera: "手调机位后重拍",
  replan: "一句话让 AI 重新规划本镜",
  reshoot: "直接重拍本段",
};

export const fixRoleLabels: Record<FixRole, string> = {
  edited: "本镜所在段",
  plate_sibling: "同机位组的底图跟着变",
  tail_dependent: "开端图接上一段的尾帧",
  rereview: "下一段要重新审片（衔接）",
};

export const fixActionLabels: Record<FixAction, string> = {
  rerender_previs: "只重录白模（免费）",
  mark_condition_changed: "标为『条件已变·待确认』（不重拍、不花钱）",
  reshoot: "重拍（付费）",
  rereview: "重新审片（调用大模型，不花视频钱）",
};

export const failureTypeLabels: Record<FailureType, string> = {
  action: "动作",
  character: "人物",
  camera: "镜头",
  artifact: "画面瑕疵",
  other: "其他",
};

export const fixStepLabels: Record<FixStepName, string> = {
  apply: "重做预演",
  replan: "AI 重新规划",
  reject: "记下不满意",
  recompile: "重新编译",
  generate: "重拍",
  export: "导出成片",
};

export const fixStoppedAtLabels: Record<FixStoppedAt, string> = {
  needs_reconfirm: "影响范围变大了，需要你再确认一次",
  apply_failed: "重做预演失败",
  replan_failed: "AI 重新规划失败，没有改动任何文件",
  reject_failed: "记录人工否决失败，未重拍",
  recompile_failed: "重新编译失败",
  generation_failed: "重拍失败",
  export_failed: "导出成片失败",
};

export const previsApplyErrorLabels: Record<string, string> = {
  invalid_record: "关键帧不合法，没有写入任何文件",
  level_not_rendered: "本镜为 L1/L2，白模不参与视频生成，改机位没有效果",
  needs_replan: "03 的输入已变，要先完整重跑 03（可能调用大模型），这里不会替你跑",
  not_web: "本项目不是网页白模，手控运镜暂不支持",
  no_world: "还没有 03 白模",
  side_effect_other_shots: "这样改会连带改动其他镜头的几何检查结果，已拒绝",
  stage03_busy: "03 正被别的任务占用，请稍后再试",
  render_busy: "录制浏览器正被占用，请稍后再试",
  busy: "项目正忙，请稍后再试",
  patch_changed: "手控补丁刚被别处改过，请重新打开预演台",
  render_failed: "方案已保存，白模录制失败，可重试",
  impact_changed: "影响范围刚变了，请再确认一次",
  project_busy: "项目上还有任务在跑，请等它结束",
};

export function previsApplyErrorLabel(code: string | null | undefined, fallback = "重做预演失败") {
  return (code && previsApplyErrorLabels[code]) || fallback;
}

/** "$0.42"; null stays unknown. */
export function formatUsd(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? `$${value.toFixed(2)}` : "费用未知";
}
