import { C2dApiError, c2dGet, c2dRequest } from "./c2dClient";
import type { C2dCostClass, C2dCostRange } from "./c2dCost";
import type { BeatCameraEdit, CameraPatchSource, WhiteboxIssueSeverity } from "./c2dWhitebox";

export { C2dApiError };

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
  measuredTextZh?: string | null;
  issues: DeskIssue[];
  allowDraftVideo: boolean | null;
  /** What 03 holds against the shot (Chinese), and whether another camera can clear it. */
  reviewErrors?: { code: string; text: string; cameraCanFix: boolean }[];
  /** null on a Stage 03 V4 previs (no web renderer scene to drift from). */
  rendererSceneSha: string | null;
  /** "v4" for a Stage 03 V4 previs; missing on V3. */
  engine?: string;
  /** V4 only: what the desk draws more simply than 03 (Chinese), e.g. an arch as two posts and a lintel. */
  lossy?: string[];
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
  /** This shot's own hand-set camera record; null while it uses the automatic camera. Older sidecars send none. */
  recordSha?: string | null;
  /** The hand-set path that was replaced or removed last, to take it back. */
  previous?: { keyframes: DeskKeyframe[]; interpolation: DeskInterpolation; at: string | null } | null;
  cameraEdit: BeatCameraEdit | null;
};

/** One 03 location with all its shots, thinned for looking at (GET previsOverview); same coordinates as the desk. */
export type PrevisOverviewShot = {
  shotId: string;
  shotNo: number;
  label: string;
  sceneLabel: string | null;
  level: string;
  editable: boolean;
  /** Why its camera cannot be changed (Chinese). */
  reason: string | null;
  handSet: boolean;
  callId: string | null;
  t0: number;
  t1: number;
  cameras: DeskCamera[];
  frames: DeskFrame[];
};
export type PrevisOverview = {
  projectId: string;
  locationId: string;
  label: string;
  aspect: number | null;
  fps: number | null;
  engine: string | null;
  bounds: { min: Vec3; max: Vec3 } | null;
  locationData: DeskLocation | null;
  characters: Record<string, DeskCharacter & { name?: string }>;
  shots: PrevisOverviewShot[];
  unavailableReason: string | null;
};
export function getPrevisOverview(projectId: string, locationId: string, signal?: AbortSignal) {
  return c2dRequest<PrevisOverview>("previsOverview", { query: { projectId, locationId }, signal });
}

export type DeskKeyframeError = string | { index?: number; field?: string; message?: string; code?: string };
export type DeskPreview = {
  cameras: DeskCamera[];
  cutaway: DeskCutaway[];
  measuredText: string;
  measuredTextZh?: string | null;
  issues: DeskIssue[];
  allowDraftVideo: boolean | null;
  keyframeErrors: DeskKeyframeError[];
  /** V4 only: notes under the preview (Chinese), e.g. how the padded tail of a short shot moves. */
  notesZh?: string[];
  /** V4 only: seconds 03 adds after the shot so the video clip is long enough; null or missing: not padded. */
  paddedTailS?: number | null;
};

/** swap = use another usable take (free, re-exports the film); reedit = re-cut the whole film (LLM, may re-shoot). */
export type FixMode = "previs" | "camera" | "replan" | "reshoot" | "swap" | "reedit";
/** 「哪里不满意」 (D7 A4). */
export type FixCategory = "camera" | "people" | "quality" | "edit";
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
  shot_id: string | null;
  call_id?: string | null;
  /** free | llm | paid; fixRun needs confirmSpend unless it is "free". Older sidecars send none (treated as paid). */
  costClass?: C2dCostClass;
  exact: boolean;
  calls: FixImpactCall[];
  invocations: string[][];
  /**
   * min/max/unknown_calls: the video re-shoots only. `total` (D7 C4) adds opening images and model steps and is the
   * figure to show (A3): unknown parts stay unknown. Older sidecars send no `total`.
   */
  cost: {
    min_usd: number | null;
    max_usd: number | null;
    unknown_calls: string[];
    total?: { min_usd: number | null; max_usd: number | null; unknown_parts: number; label_zh?: string; approximate?: boolean };
  };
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
  warnings_zh?: string[];
  seam_gaps?: Record<string, unknown[]>;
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

/** `filmedCalls`: the segments the change reaches that were already filmed with the camera it replaced. */
export type PrevisApplyJobResult = { ok: boolean; stage: "apply"; apply?: PrevisApplyResult | null; filmedCalls?: string[]; message?: string; errorCode?: string };

export type FixStepName = "apply" | "replan" | "reject" | "recompile" | "generate" | "export" | "swap" | "reedit";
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
  /** The revision record of this fix (C5): compare and undo read it. */
  revisionId?: string | null;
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

export function getPrevisDesk(projectId: string, shotId: string, signal?: AbortSignal) {
  return c2dRequest<PrevisDeskResponse>("previsDesk", { query: { projectId, shotId }, signal });
}

/** Python smooths the keyframes (the browser never does) and returns cameras and cutaways on `desk.times`. Writes nothing. */
export function previewDeskPath(projectId: string, shotId: string, keyframes: DeskKeyframe[], interpolation: DeskInterpolation, signal?: AbortSignal) {
  return c2dRequest<DeskPreview>("previsDeskPreview", { body: { projectId, shotId, keyframes, interpolation }, signal });
}

/** One of shotId / callId: reshoot, swap and reedit work with the segment alone (`callId`). */
export type FixImpactRequest = {
  projectId: string;
  shotId?: string;
  callId?: string;
  mode: FixMode;
  takeId?: string;
  category?: FixCategory;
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
  /** The camera record the change was made on: 409 camera_changed when the shot has another one by now. */
  baseRecordSha?: string | null;
};
/** Free and LLM-free: re-renders this shot's previs (job stage03_previs_apply). */
export function startPrevisApply(body: PrevisApplyRequest) {
  return c2dRequest<{ ok: boolean; job: C2dJob<PrevisApplyJobResult> }>("previsApply", { body });
}

export type FixRunRequest = {
  projectId: string;
  shotId?: string;
  callId?: string;
  mode: Exclude<FixMode, "previs">;
  impactToken: string;
  patchFileSha?: string;
  takeId?: string;
  category?: FixCategory;
  source?: "fix_dialog" | "cut_panel";
  keyframes?: DeskKeyframe[];
  interpolation?: DeskInterpolation;
  note?: string;
  reason?: string;
  failureType?: FailureType;
  /** Required (true) whenever the confirmed impact is not free; a free swap sends none. */
  confirmSpend?: boolean;
};
/** Runs the confirmed fix (job stage_fix): swap is free, the others may call an LLM or pay for re-shoots. */
export function startFixRun(body: FixRunRequest) {
  return c2dRequest<{ ok: boolean; job: C2dJob<FixRunJobResult> }>("fixRun", { body });
}

/** Whether an impact needs confirmSpend (anything but a free one; unknown counts as paid). */
export function impactNeedsSpend(impact: Pick<FixImpact, "costClass"> | null | undefined) {
  return impact?.costClass !== "free";
}

// ---- D7 C4: 「哪里不满意」 → fix options ----

export type FixOptionAction = "swap" | "camera" | "replan" | "reshoot" | "trim" | "reedit" | "rollout_prompt" | "switch_model" | "card_redo";
export type FixOptionNext =
  | { type: "fixImpact"; mode: Exclude<FixMode, "previs">; takeId?: string }
  | { type: "desk"; fixMode: "camera" | "replan"; shotId?: string | null }
  | { type: "openCutPanel"; callId: string }
  | { type: "openRollout"; callId: string }
  | { type: "openCard"; nodeId: string; cardId?: string };
export type FixOption = {
  action: FixOptionAction | string;
  title_zh: string;
  desc_zh?: string | null;
  costClass: C2dCostClass;
  cost: C2dCostRange;
  llmSteps: string[];
  paidSteps: string[];
  available: boolean;
  unavailable_zh?: string | null;
  /** Why the option is off as a code (e.g. v4_replan, v4_snapshot_missing); null when available, missing on older sidecars. */
  unavailable_code?: string | null;
  next: FixOptionNext;
};
export type FixTake = { takeId: string; videoUrl?: string | null; status_zh?: string | null };
export type FixSegment = {
  callId: string;
  shotIds: string[];
  filmRange: { t0: number; t1: number } | null;
  takes: { used: number; max: number; left: number };
  currentTakeId: string | null;
  otherUsableTakes: FixTake[];
};
export type FixOptionsResponse = {
  segment: FixSegment;
  category: FixCategory;
  category_zh: string;
  recommended: FixOption | null;
  more: FixOption[];
  notes_zh: string[];
};
/** Read-only: the fixed list of ways to fix this kind of problem, cheapest first (C4). */
export function getFixOptions(body: { projectId: string; callId: string; shotId?: string; category: FixCategory }, signal?: AbortSignal) {
  return c2dRequest<FixOptionsResponse>("fixOptions", { body, signal });
}

// ---- D7 C5: revision records, compare and undo ----

export type RevisionStatus = "running" | "done" | "failed" | "undone";
export type RevisionCompareSide = {
  kind: "film_segment" | string;
  url: string | null;
  t0?: number | null;
  t1?: number | null;
  takeId?: string | null;
  takeVideoUrl?: string | null;
};
export type RevisionUndoBlock = string | { rel?: string; path_zh?: string; revisionId?: string; reason_zh?: string };
export type RevisionRow = {
  id: string;
  createdAt: string;
  category_zh: string;
  action_zh: string;
  callIds: string[];
  status: RevisionStatus | string;
  cost?: {
    estimate?: { min_usd: number | null; max_usd: number | null; unknown_parts?: number | null } | null;
    spentKnownUsd?: number | null;
    spentUnknownCount?: number | null;
  } | null;
  undo: { possible: boolean; blockedBy: RevisionUndoBlock[]; undoneAt: string | null };
  compare: { before: RevisionCompareSide | null; after: RevisionCompareSide | null } | null;
};
export function getRevisions(projectId: string, callId?: string, signal?: AbortSignal) {
  return c2dRequest<{ revisions: RevisionRow[] }>("revisions", { query: { projectId, callId }, signal });
}

export type RevisionUndoJobResult = { ok: boolean; revisionId?: string; message?: string; finalVideo?: string | null };
/** Free and LLM-free (job revision_undo). 409 undo_conflict carries `conflicts` and `newerRevisions`. */
export function startRevisionUndo(projectId: string, revisionId: string) {
  return c2dRequest<{ ok: boolean; job: C2dJob<RevisionUndoJobResult> }>("revisionUndo", { body: { projectId, revisionId } });
}

export type UndoConflict = { conflicts: { rel: string; path_zh?: string }[]; newerRevisions: (string | { id: string })[] };
export function undoConflictOf(err: unknown): UndoConflict | null {
  if (!(err instanceof C2dApiError) || err.errorCode !== "undo_conflict") return null;
  const data = err.data as Partial<UndoConflict> | null;
  return { conflicts: Array.isArray(data?.conflicts) ? data.conflicts : [], newerRevisions: Array.isArray(data?.newerRevisions) ? data.newerRevisions : [] };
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
        throw new Error("找不到这个任务，Studio 后端可能刚重启过；进度会显示在顶部阶段栏右侧");
      }
    } catch (err) {
      if (signal?.aborted || ++misses >= 5) throw err;
    }
    await sleep(intervalMs, signal);
  }
}

// ---- 「准备调机位」: a Stage 03 V4 previs needs one free snapshot before its cameras can be edited ----

export const PREVIS_SNAPSHOT_JOB_TYPE = "stage03_v4_snapshot";
/** The `SNAPSHOT_RESULT` line of Code2Verse scripts/c2d_v4_snapshot.py. */
export type PrevisSnapshotResult = {
  ok?: boolean;
  code?: string | null;
  message?: string;
  llm_calls?: number;
  shots?: number;
  editable_shots?: string[];
  mismatched_shots?: Record<string, string>;
  blocking_reasons?: string[];
  missing_units?: string[];
};
export type PrevisSnapshotJobResult = {
  ok: boolean;
  stage: "snapshot";
  snapshot?: PrevisSnapshotResult | null;
  message?: string;
  errorCode?: string | null;
  exitCode?: number;
  detail?: string;
};

/** Free and LLM-free (job stage03_v4_snapshot). 400 not_v4, 403 overlay, 409 project_busy / stage03_busy. */
export function startPrevisSnapshot(projectId: string) {
  return c2dRequest<{ ok: boolean; job: C2dJob<PrevisSnapshotJobResult>; message?: string }>("previsSnapshot", { body: { projectId } });
}

/** The queued or running 「准备调机位」 job of this project, if any (started from another card or before a reload). */
export async function activePrevisSnapshotJob(projectId: string, signal?: AbortSignal) {
  const { jobs } = await c2dGet<{ jobs: C2dJob<PrevisSnapshotJobResult>[] }>("jobs", { projectId }, signal);
  return jobs.find(job => job.jobType === PREVIS_SNAPSHOT_JOB_TYPE && !finishedStatuses.has(job.status)) ?? null;
}

export type PrevisSnapshotOutcome = { editable: number; shots: number; message: string };

/**
 * 「准备调机位」 (free, no AI): starts the snapshot job (or follows the one already running) and waits for it.
 * Resolves with the sidecar's Chinese message; a refused start, a failed job or a job that could not prepare throws
 * with the sidecar's message. The caller refreshes the canvas and the layout board status.
 */
export async function preparePrevisSnapshot(
  projectId: string,
  hooks: { onProgress?: (text: string) => void; signal?: AbortSignal; intervalMs?: number } = {},
): Promise<PrevisSnapshotOutcome> {
  const running = await activePrevisSnapshotJob(projectId, hooks.signal).catch(() => null);
  const jobId = running?.jobId ?? (await startPrevisSnapshot(projectId)).job.jobId;
  const done = await waitC2dJob<PrevisSnapshotJobResult>(projectId, jobId, (job) => {
    if (job.message) hooks.onProgress?.(job.message);
  }, { signal: hooks.signal, intervalMs: hooks.intervalMs });
  const result = done.result;
  if (done.status !== "succeeded" || !result?.ok) {
    throw new Error(result?.message || done.error || done.message || "准备调机位没做成（没有调用 AI）");
  }
  const snap = result.snapshot ?? {};
  const editable = snap.editable_shots?.length ?? 0;
  return { editable, shots: snap.shots ?? editable, message: result.message || snap.message || `已准备好调机位：${editable} 个镜头可以调` };
}

// ---- The desk's apply, shared with the stage bar's write-back sheet (TrumanMap board -> 03) ----

export type DeskPath = { keyframes: DeskKeyframe[]; interpolation: DeskInterpolation };

export type DeskApplyHooks = {
  /** Plain-Chinese progress: the step, then the job's own messages. */
  onProgress?: (text: string) => void;
  /** The shot's camera record as the user saw it (null = automatic); left out, a newer one is replaced unasked. */
  baseRecordSha?: string | null;
  /** Aborts the wait only; the job keeps running in the sidecar. */
  signal?: AbortSignal;
  /** Job poll interval (tests). */
  intervalMs?: number;
};

/** `ok` false only for render_failed: the cameras are saved, their previs picture was not recorded. */
export type DeskApplyOutcome = { ok: boolean; result: PrevisApplyJobResult | null; code: string | null };

/**
 * Free, LLM-free and undoable, so nothing is asked first: previsApply -> wait for the job, whose `filmedCalls` are the
 * segments still showing the old camera. A refusal (a busy project, a camera changed elsewhere …) and a failed job
 * throw with the sidecar's Chinese message.
 */
export async function applyDeskPath(projectId: string, shotId: string, action: "save" | "clear", path: DeskPath | null, hooks: DeskApplyHooks = {}): Promise<DeskApplyOutcome> {
  if (action === "save" && !path) throw new Error("没有要应用的机位关键帧");
  hooks.onProgress?.(action === "save" ? "正在应用新机位并更新预演…" : "正在恢复自动机位…");
  const started = await startPrevisApply({ projectId, shotId, action, ...(action === "save" && path ? { keyframes: path.keyframes, interpolation: path.interpolation } : {}),
    ...(hooks.baseRecordSha !== undefined && { baseRecordSha: hooks.baseRecordSha }) });
  const done = await waitC2dJob<PrevisApplyJobResult>(projectId, started.job.jobId, (job) => {
    if (job.message) hooks.onProgress?.(job.message);
  }, { signal: hooks.signal, intervalMs: hooks.intervalMs });
  if (done.status !== "succeeded") throw new Error(done.error || done.message || "重做预演失败");
  const result = done.result;
  const code = result?.apply?.error_code ?? result?.errorCode ?? null;
  if (!result?.ok && code !== "render_failed") throw new Error(result?.message || previsApplyErrorLabel(code));
  return { ok: Boolean(result?.ok), result, code };
}

// ---- Unapplied desk draft, kept in this browser (the desk restores it; the write-back sheet saves one) ----

export type DeskDraft = { keyframes: DeskKeyframe[]; interpolation: DeskInterpolation; basePatchSha: string | null; savedAt: string };

export function deskDraftKey(projectId: string, shotId: string) {
  return `c2dDesk:${projectId}:${shotId}`;
}

export function loadDeskDraft(projectId: string, shotId: string): DeskDraft | null {
  try {
    const raw = window.localStorage.getItem(deskDraftKey(projectId, shotId));
    const draft = raw ? JSON.parse(raw) as DeskDraft : null;
    return draft && Array.isArray(draft.keyframes) ? draft : null;
  } catch {
    return null;
  }
}

/** `basePatchSha`: the shot's desk record the draft was made against (the desk drops a draft made against another). */
export function saveDeskDraft(projectId: string, shotId: string, draft: Omit<DeskDraft, "savedAt">) {
  try {
    window.localStorage.setItem(deskDraftKey(projectId, shotId), JSON.stringify({ ...draft, savedAt: new Date().toISOString() }));
  } catch {
    // Storage full or blocked: the draft only lives in memory then.
  }
}

export function clearDeskDraft(projectId: string, shotId: string) {
  try {
    window.localStorage.removeItem(deskDraftKey(projectId, shotId));
  } catch {
    // ignore storage errors
  }
}

// ---- Labels (plain Chinese; the fix dialog and the desk use them) ----

export const fixModeLabels: Record<FixMode, string> = {
  previs: "仅更新预演",
  camera: "调机位后重拍",
  replan: "AI 重规划本镜",
  reshoot: "直接重拍本段",
  swap: "切换已有版本",
  reedit: "整片重新剪辑",
};

export const fixCategoryLabels: Record<FixCategory, string> = {
  camera: "运镜",
  people: "人物与动作",
  quality: "画面质量",
  edit: "剪辑与节奏",
};

export const fixRoleLabels: Record<FixRole, string> = {
  edited: "本镜所在段",
  plate_sibling: "同机位空场底图同步更新",
  tail_dependent: "首帧衔接上一段尾帧",
  rereview: "下一段需重新审片（衔接）",
};

export const fixActionLabels: Record<FixAction, string> = {
  rerender_previs: "仅更新预演",
  mark_condition_changed: "标记为待确认（不重拍）",
  reshoot: "重拍",
  rereview: "AI 重新审片",
};

export const failureTypeLabels: Record<FailureType, string> = {
  action: "动作异常",
  character: "人物不一致",
  camera: "镜头问题",
  artifact: "画面瑕疵",
  other: "其他",
};

export const fixStepLabels: Record<FixStepName, string> = {
  apply: "更新预演",
  replan: "AI 重规划",
  reject: "记录驳回原因",
  recompile: "更新视频提示词",
  generate: "重拍",
  export: "导出成片",
  swap: "切换生成版本",
  reedit: "重新剪辑",
};

export const fixStoppedAtLabels: Record<FixStoppedAt, string> = {
  needs_reconfirm: "影响范围已扩大，请重新确认",
  apply_failed: "更新预演失败",
  replan_failed: "AI 重规划失败，未改动文件",
  reject_failed: "记录驳回原因失败，未重拍",
  recompile_failed: "更新视频提示词失败",
  generation_failed: "重拍失败",
  export_failed: "导出成片失败",
};

export const previsApplyErrorLabels: Record<string, string> = {
  invalid_record: "关键帧参数不合法，未写入文件",
  level_not_rendered: "本镜由文字提示词控制，预演机位不参与视频生成，调整机位无效",
  needs_replan: "3D 预演输入已变更，需先重新运行 3D 预演（可能调用大模型）",
  not_web: "当前项目的预演由旧版生成，暂不支持调机位",
  no_world: "尚未生成 3D 预演",
  side_effect_other_shots: "此修改会影响其他镜头的几何校验结果，已拒绝",
  stage03_busy: "3D 预演正被其他任务占用，请稍后再试",
  render_busy: "预演渲染正忙，请稍后再试",
  busy: "项目正忙，请稍后再试",
  // Shown by the desk and by the layout board's write-back sheet (both apply through applyDeskPath).
  camera_changed: "这一镜的机位刚在别处改过，这次没有写入；重新打开这一镜再试，你的改动会留作草稿",
  patch_changed: "机位在打开后被别处改过，这次没有写入；请关掉重新打开后再试",
  render_failed: "机位已保存，预演渲染失败，可重试",
  project_busy: "项目有任务正在运行，请等待结束",
  // Stage 03 V4 previs (Code2Verse v4_camera_apply; c2d_previs_apply.py exit codes 9-15). The sidecar's own message
  // goes first wherever one is shown (`result.message || previsApplyErrorLabel(code)`): camera_gate_failed names the
  // failed check there, so its label here is only the fallback.
  v4_snapshot_missing: "这个项目的 03 是 V4 预演，调机位前要先准备一次（免费，不调用 AI）",
  v4_snapshot_stale: "03 已重新生成，需要重新准备调机位",
  snapshot_mismatch: "这一镜和已交付的 03 结果对不上，暂不能调机位，重跑 03 后可调",
  v4_snapshot_mismatch: "这一镜和已交付的 03 结果对不上，暂不能调机位，重跑 03 后可调",
  camera_gate_failed: "新机位没通过 3D 预演的硬检查，没有写入任何文件",
  fov_out_of_range: "视角超出 03 支持的范围",
  v4_oner_span: "这一镜属于一镜到底段，暂不支持调机位",
  v4_unit_not_cached: "03 交付时这一段没通过审查、AI 方案没有存下来，要重出这一段的 03 才能调机位",
  replan_failed: "AI 重规划失败，未改动文件",
  v4_replan: "V4 预演项目暂不支持单镜重排，请改用调机位或重跑 03",
};

export function previsApplyErrorLabel(code: string | null | undefined, fallback = "更新预演失败") {
  return (code && previsApplyErrorLabels[code]) || fallback;
}

/** "$0.42"; null stays unknown. */
export function formatUsd(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? `$${value.toFixed(2)}` : "费用未知";
}
