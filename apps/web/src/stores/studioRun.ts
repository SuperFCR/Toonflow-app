import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";
import { toRelativeApiUrl, type C2dRunTarget } from "@code2verse/node-shared/c2dClient";
import { callLabel } from "@code2verse/node-shared/c2dLabels";
import type { CutMarkClip } from "@code2verse/node-shared/c2dCutMarks";
import { t, translate } from "@code2verse/i18n/vue";
import http from "@/lib/http";
import { serverStamp, summaryLoader } from "./runActivity";
import { useDirectorThread } from "./directorThread";
import { useWorkspaceStore } from "./workspace";

export type ArtifactTabId = "canvas" | "previs" | "film" | "unfinished";
/** Lines on the story canvas: smart = structure lines plus faint references, lit by a clicked card; all; none. */
export type C2dEdgeMode = "smart" | "all" | "none";
/** What the 「3D 预演」 tab opens: a location's TrumanMap board (optionally on a shot) or one shot's camera desk. */
export type PrevisTarget = {
  projectId: string;
  mode: "board" | "desk";
  locationId?: string;
  sceneId?: string;
  shotId?: string;
  boardIssue?: string | null;
  nonce: number;
};
export type CenterSectionId = "chat" | "projects" | "assets";
export type DirectorRunMode = "auto" | "ask";
export type LaunchRunMode = DirectorRunMode | "default";
export type LaunchAskPolicy = "spend_and_repairs" | "every_stage";
export type LaunchSpendTier = "full" | "previs";
export type RunStopKind = "needs_clarification" | "awaiting_approval" | "input_invalid" | "tool_unconfigured" | "limit" | "step_failed";

export type ApprovalCost = {
  known_usd: number;
  unknown_items: unknown[];
};

export type ApprovalOption = Partial<ApprovalCost> & {
  id: string;
  label_zh?: string;
  estimated_usd?: number | null;
  action?: {
    name: "inspect" | "dispatch" | "recut" | "ask_user" | "deliver";
    args: Record<string, unknown>;
  };
};

export type PendingApprovalPayload = {
  approval_id: `appr_${string}`;
  kind: "clarification" | "before_spend" | "repair_proposal" | "stage";
  stage: string;
  title_zh: string;
  director_diagnosis_zh: string;
  estimate: ApprovalCost & { estimate_token: `est_${string}` };
  state_fingerprint: `sha256:${string}`;
  options: [ApprovalOption, ...ApprovalOption[]];
  can_grant_extra_take_for?: string[];
  allow_freeform_directive?: boolean;
};

export type ProductionBriefPayload = {
  goal_sha256: string;
  logline_and_tone: string;
  narrative_anchors: string[];
  ref_bindings?: Record<string, string>;
  hard_constraints: {
    target_duration_s?: number | null;
    duration_hardness?: string;
    dialogue_fidelity?: string;
  };
  director_notes_by_stage: Record<string, string>;
};

export type EpisodeSpinePayload = {
  arc_summary: string;
  climax_scene_id: string;
  climax_line_id: string;
  scene_beats: { scene_id: string; dramatic_task: string; emotional_level: number }[];
  motifs: string[];
};

export type RunSummaryPlan = {
  live: string | null;
  until: string | null;
  steps: string[];
  firstEvent: number;
};

export type RunSummaryStep = {
  name: string;
  name_zh: string;
  optional: boolean;
  outcome: string | null;
  outcome_zh: string | null;
  result: string | null;
  status: string | null;
  summary_zh: string | null;
  items: number;
  /** Why the director stopped refining this step: goal_met / plateau / budget_exhausted / user_choice / repeated_rollback. */
  convergence?: string | null;
  convergence_zh?: string | null;
};

export type RunSummarySentBack = {
  key: string;
  by: string | null;
  by_zh: string | null;
  to: string | null;
  to_zh: string | null;
  action: string | null;
  cause: string | null;
  ids: string[];
  did_zh: string | null;
  ok: boolean | null;
  take: string | null;
  msg_zh: string | null;
};

export type UnfinishedRow = {
  source: string | null;
  level: string;
  rule: string | null;
  where_zh?: string | null;
  msg_zh: string | null;
  fixLayer: string | null;
  shot: string | null;
  callId: string | null;
  sceneId: string | null;
  assetId: string | null;
  faultType: string | null;
  needsConfirmation: boolean;
  fallback_zh: string | null;
  fixHint_zh: string | null;
};

export type PastRunEntry = {
  startedAt: string | null;
  endedAt: string | null;
  live: string | null;
  until: string | null;
  firstEvent: number | null;
  stopKind: RunStopKind | null;
  stopKind_zh: string | null;
  delivered: boolean;
};

export type RunLedgerEntry = {
  kind: string;
  operation_id?: string;
  timestamp?: number;
  stage?: string;
  call_id?: string;
  context?: { model?: string; asset_id?: string; group_id?: string; scene?: string };
  result?: {
    outcome?: { ok?: boolean; success?: boolean; error?: string };
    rc?: number;
    cost_invoices?: { result_status?: string; context?: { asset_id?: string } }[];
  };
};

export type AssetProgress = { totalCards: number; readyCards: number; images: number; audio: number; blocked: number; quota: boolean };
export type RunSpend = { knownUsd: number; unknownCount: number; subscriptionCount: number; cashUsd?: number; subscriptionEquivalentUsd?: number };

export type RunOperation = {
  id: string;
  stage: string;
  call: string;
  model?: string;
  /** Millisecond offsets from the server run start, never client wall-clock timestamps. */
  start?: number;
  end?: number;
  assetId?: string;
  /** 04 scene director group id or 05 editor scene (`film` for the whole-film editor). */
  scene?: string;
  flowTimeout?: boolean;
  billingError?: boolean;
  failed?: boolean;
};

export type RunSummaryEvent = {
  index: number;
  kind: string;
  ts: string | null;
  stage: string | null;
  stage_zh: string | null;
  text_zh: string | null;
};

export type RunSummaryPayload = {
  projectId: string;
  runMode: LaunchRunMode | null;
  pendingApproval: PendingApprovalPayload | null;
  approvalStale: boolean;
  productionBrief: ProductionBriefPayload | null;
  episodeSpine: EpisodeSpinePayload | null;
  state: string | null;
  stage: string | null;
  stage_zh: string | null;
  stopKind: RunStopKind | null;
  stopKind_zh: string | null;
  stoppedReason_zh: string | null;
  terminated: boolean;
  delivered: boolean;
  plan: RunSummaryPlan | null;
  steps: RunSummaryStep[];
  current: string[];
  current_zh: string[];
  sentBack: RunSummarySentBack[];
  delivery: {
    filmUrl: string | null;
    unfinished: number;
    reminders: number;
    summary: {
      total: number;
      byFixLayer: Record<string, number>;
      bySource: Record<string, number>;
    };
  };
  unfinished: {
    affecting: UnfinishedRow[];
    reminders: UnfinishedRow[];
  };
  runs: PastRunEntry[];
  events: RunSummaryEvent[];
  nextCursor: number;
};

export type CanvasLocateTarget = {
  projectId?: string;
  shot?: string | null;
  callId?: string | null;
  sceneId?: string | null;
  assetId?: string | null;
  source?: string | null;
  fixLayer?: string | null;
};

type ApprovalAction = { option: ApprovalOption } | { grantExtraTake: string } | { directive: string };
type ApprovalDecision = { approve: string } | { choose: string } | { grantExtraTake: string } | { directive: string };

export type CenterLaunchRequest = {
  projectId: string;
  runMode: LaunchRunMode;
  askPolicy: LaunchAskPolicy;
  target: C2dRunTarget;
  prompt?: string;
  fromStage?: "upstream_01";
  approval?: {
    id: string;
    stale: boolean;
    label: string;
    response: ApprovalDecision & { approvalEstimateToken: string };
  };
  onAccepted?: () => void;
};

export type ScriptSummary = {
  scriptTitle?: string;
  linesCount: number;
  dialogueCount: number;
  scenesCount: number;
  scriptPending?: boolean;
};

/** A frozen answer to a progress question asked while the run was going; `at` is in the server's epoch milliseconds. */
export type ProgressAnswer = { at: number; question: string; answer: string };

/** A 05 clip as the 「成片与剪辑」 tab marks it on the film (speech bands, $0 clip edits; see node-shared c2dCutMarks). */
export type FilmClip = CutMarkClip & { callId: string; filmTakeKept?: boolean };
/** A shot in film order with its scene, so shot names match the storyboard cards (「第 4 场第 3 镜」). */
export type ShotRef = { shotId: string; sceneId?: string | null };

type GraphFilmSource = {
  stage01?: ScriptSummary;
  project?: {
    title?: string | null;
    hasFinalMp4?: boolean | null;
  } | null;
  finalCut05?: {
    finalMp4Url?: string | null;
    cleanMp4Url?: string | null;
    totalTimelineSec?: number | null;
    readyClipsCount?: number | null;
    totalClipsCount?: number | null;
    clips?: FilmClip[];
  } | null;
};

const minRightWidth = 420;
const defaultRightWidth = 760;

function storageKey(field: string): string {
  const pathScope = typeof window !== "undefined" ? (window.location.pathname || "/") : "/";
  return `code2verseStudio.agentic:${pathScope}:${field}`;
}

function readStoredBool(field: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(storageKey(field));
    if (raw === "1" || raw === "true") return true;
    if (raw === "0" || raw === "false") return false;
  } catch {
    // storage disabled
  }
  return fallback;
}

function readStoredNumber(field: string, fallback: number): number {
  try {
    const raw = Number(localStorage.getItem(storageKey(field)));
    if (Number.isFinite(raw) && raw >= minRightWidth) return Math.round(raw);
  } catch {
    // storage disabled
  }
  return fallback;
}

function readStoredChoice<T extends string>(field: string, choices: [T, ...T[]]): T {
  try {
    const raw = localStorage.getItem(storageKey(field));
    return choices.find(choice => choice === raw) ?? choices[0];
  } catch {
    return choices[0];
  }
}

function writeStored(field: string, value: string): void {
  try {
    localStorage.setItem(storageKey(field), value);
  } catch {
    // storage disabled
  }
}

export const useStudioRunStore = defineStore("studioRun", () => {
  const leftCollapsed = ref(readStoredBool("leftCollapsed", false));
  const rightCollapsed = ref(readStoredBool("rightCollapsed", false));
  const rightWidth = ref(readStoredNumber("rightWidth", defaultRightWidth));
  const activeTab = ref<ArtifactTabId>(readStoredChoice("activeTab", ["canvas", "previs", "film", "unfinished"]));
  const rightMaximized = ref(false);
  const previsTarget = shallowRef<PrevisTarget | null>(null);
  const c2dEdgeMode = ref<C2dEdgeMode>(readStoredChoice("c2dEdgeMode", ["smart", "all", "none"]));
  const centerSection = ref<CenterSectionId>("chat");
  const runModeLabels = computed(() => ({
    auto: translate("全自动"),
    ask: translate("交互确认"),
    default: translate("逐步手动"),
  }));
  const billingModeLabels = computed<Record<string, string>>(() => ({
    subscription: translate("订阅额度"), cli: translate("命令行 · 计费待核实"),
    api: translate("API 按量"), local: translate("本地处理"), auto: translate("自动选择"),
    offline: translate("离线回放"), unknown: translate("未记录"),
  }));
  const askPolicyLabels = computed(() => ({
    spend_and_repairs: translate("付费与返修前"),
    every_stage: translate("每阶段确认"),
  }));
  const launchRunMode = ref<LaunchRunMode>(readStoredChoice("launchRunMode", ["auto", "ask", "default"]));
  const launchAskPolicy = ref<LaunchAskPolicy>(readStoredChoice("launchAskPolicy", ["spend_and_repairs", "every_stage"]));
  const launchSpendTier = ref<LaunchSpendTier>(readStoredChoice("launchSpendTier", ["full", "previs"]));

  const activeProjectId = ref("");
  /** Every C2D project id leftNav listed on its last load. */
  const c2dProjectIds = shallowRef<string[]>([]);
  const workspaceStore = useWorkspaceStore();
  /** The open workspace folder is a short-film project: a listed one, or the one this store already follows. */
  const c2dFolder = computed(() => {
    const tail = workspaceStore.project?.directory.split(/[\\/]/).filter(Boolean).at(-1) ?? "";
    return !!tail && (c2dProjectIds.value.includes(tail) || tail === activeProjectId.value);
  });
  const projectTitle = ref("");
  const finalMp4Url = ref<string | null>(null);
  const cleanMp4Url = ref<string | null>(null);
  const hasFinalMp4 = ref(false);
  const totalTimelineSec = ref<number | null>(null);
  const readyClipsCount = ref(0);
  const totalClipsCount = ref(0);
  const filmClips = shallowRef<FilmClip[]>([]);
  const loadedFilmFor = ref("");

  const scriptSummary = shallowRef<ScriptSummary>();
  const scriptResultsVisible = ref(false);
  const runSummary = ref<RunSummaryPayload | null>(null);
  const runEvents = ref<RunSummaryEvent[]>([]);
  const runCursor = ref(0);
  const runStartedAt = ref(0);
  const assetProgress = shallowRef<AssetProgress>();
  const progressLog = shallowRef<ProgressAnswer[]>([]);
  const failedCardIds = ref("");
  const runSpend = shallowRef<RunSpend>();
  const serverClock = ref(0);
  function syncClock(epochMs: number) {
    if (Number.isFinite(epochMs)) serverClock.value = Math.max(serverClock.value, epochMs - performance.now());
  }
  function serverNow() {
    return serverClock.value ? serverClock.value + performance.now() : Date.now();
  }
  const director = useDirectorThread(
    () => {
      const s = runSummary.value;
      return s?.projectId === activeProjectId.value && (s.runMode === "ask" || s.runMode === "auto") ? s.projectId : "";
    },
    () => [runSummary.value?.state, runSummary.value?.pendingApproval?.approval_id, runSummary.value?.approvalStale,
      runSummary.value?.stopKind, failedCardIds.value].join("|"),
    // ACT: turns carry no time. Those already in the thread when it loads sort just before the latest run, after the
    // earlier ones; a turn that arrives later in this session takes the current server time. Run starts carry the
    // server's UTC offset, so serverStamp(startedAt) and serverNow() are both epoch milliseconds.
    history => history ? serverStamp(runSummary.value?.runs.at(-1)?.startedAt) - 1 || -Infinity : serverNow(),
  );
  /** The director's route from the production model plan, fetched once per project for the header label. */
  const directorRoute = shallowRef<{ projectId: string; model: string | null; mode: string }>();
  const cardTitles = shallowRef<Record<string, string>>({});
  const runOperations = shallowRef<RunOperation[]>([]);
  const summaryUpdatedAt = ref(0);
  const runSummaryLoading = ref(false);
  const projectReadOnly = ref(false);
  const projectCallOrder = ref<string[]>([]);
  const shotRefs = shallowRef<ShotRef[]>([]);
  const pendingApproval = computed(() => {
    const summary = runSummary.value;
    if (summary?.projectId !== activeProjectId.value || summary.state === "running") return null;
    return summary.pendingApproval;
  });
  const approvalStale = computed(() => !!pendingApproval.value && !!runSummary.value?.approvalStale);
  const canSendDirective = computed(() => !!pendingApproval.value && !approvalStale.value && pendingApproval.value.allow_freeform_directive !== false);
  const launchRequest = shallowRef<CenterLaunchRequest | null>(null);
  const pendingNewProjectLaunch = shallowRef<CenterLaunchRequest | null>(null);

  const { request: loadRunSummary, cancel: cancelSummary } = summaryLoader(fetchRunSummary);

  function setLeftCollapsed(next: boolean) {
    leftCollapsed.value = next;
    writeStored("leftCollapsed", next ? "1" : "0");
  }

  function setRightCollapsed(next: boolean) {
    rightCollapsed.value = next;
    writeStored("rightCollapsed", next ? "1" : "0");
  }

  function setRightWidth(next: number) {
    const clamped = Math.max(minRightWidth, Math.round(next));
    rightWidth.value = clamped;
    writeStored("rightWidth", String(clamped));
  }

  function setActiveTab(tab: ArtifactTabId) {
    activeTab.value = tab;
    writeStored("activeTab", tab);
    if (rightCollapsed.value) setRightCollapsed(false);
  }

  function setRightMaximized(next: boolean) {
    rightMaximized.value = next;
    if (next && rightCollapsed.value) setRightCollapsed(false);
  }

  function setC2dEdgeMode(next: C2dEdgeMode) {
    c2dEdgeMode.value = next;
    writeStored("c2dEdgeMode", next);
  }

  /** Open the 「3D 预演」 tab on a board or a shot's desk (nonce makes a repeated request for the same shot count). */
  function openPrevis(target: Omit<PrevisTarget, "nonce">) {
    previsTarget.value = { ...target, nonce: (previsTarget.value?.nonce ?? 0) + 1 };
    setActiveTab("previs");
  }

  function setCenterSection(section: CenterSectionId) {
    centerSection.value = section;
  }

  function setLaunchRunMode(next: LaunchRunMode) {
    launchRunMode.value = next;
    writeStored("launchRunMode", next);
  }

  function setLaunchAskPolicy(next: LaunchAskPolicy) {
    launchAskPolicy.value = next;
    writeStored("launchAskPolicy", next);
  }

  function setLaunchSpendTier(next: LaunchSpendTier) {
    launchSpendTier.value = next;
    writeStored("launchSpendTier", next);
  }

  function setProjectRuntimeMeta(projectId: string, meta: { readOnly?: boolean; callOrder?: string[]; shotRefs?: ShotRef[] }) {
    if (activeProjectId.value && activeProjectId.value !== projectId) return;
    if (typeof meta.readOnly === "boolean") projectReadOnly.value = meta.readOnly;
    if (Array.isArray(meta.callOrder)) projectCallOrder.value = [...meta.callOrder];
    if (Array.isArray(meta.shotRefs)) shotRefs.value = meta.shotRefs.map(({ shotId, sceneId }) => ({ shotId, sceneId }));
  }

  function applyGraphFilm(projectId: string, graph?: GraphFilmSource | null) {
    if (!projectId) return;
    activeProjectId.value = projectId;
    if (!graph) return;
    if (graph.project?.title) projectTitle.value = graph.project.title;
    if (graph.stage01) {
      const { scriptTitle, linesCount, dialogueCount, scenesCount, scriptPending } = graph.stage01;
      scriptSummary.value = { scriptTitle, linesCount, dialogueCount, scenesCount, scriptPending };
    }
    const cut = graph.finalCut05;
    if (cut !== undefined) {
      const nextFinal = toRelativeApiUrl(cut?.finalMp4Url ?? null);
      const nextClean = toRelativeApiUrl(cut?.cleanMp4Url ?? null);
      finalMp4Url.value = nextFinal;
      cleanMp4Url.value = nextClean;
      hasFinalMp4.value = Boolean(nextFinal || graph.project?.hasFinalMp4);
      totalTimelineSec.value = typeof cut?.totalTimelineSec === "number" ? cut.totalTimelineSec : null;
      readyClipsCount.value = typeof cut?.readyClipsCount === "number" ? cut.readyClipsCount : 0;
      totalClipsCount.value = typeof cut?.totalClipsCount === "number" ? cut.totalClipsCount : 0;
      filmClips.value = cut?.clips ?? [];
      loadedFilmFor.value = projectId;
    } else if (typeof graph.project?.hasFinalMp4 === "boolean") {
      hasFinalMp4.value = graph.project.hasFinalMp4;
    }
  }

  function applyFallbackFilmUrl(projectId: string, url: string | null) {
    if (!projectId || (activeProjectId.value && activeProjectId.value !== projectId)) return;
    activeProjectId.value = projectId;
    const rel = toRelativeApiUrl(url);
    if (rel && !finalMp4Url.value) {
      finalMp4Url.value = rel;
      hasFinalMp4.value = true;
    }
    loadedFilmFor.value = projectId;
  }

  // Keep only display metadata. The graph contains the last 25 ledger rows, including large raw replies.
  function syncRunActivity(projectId: string, graph: {
    project?: { run?: { startedAt?: string | null } | null; spend?: RunSpend | null };
    ledger?: Partial<RunSpend> & { recentEntries?: RunLedgerEntry[] };
    stage02aMeta?: { totalCards: number; readyCards: number };
    cards02a?: {
      cardId: string; title: string; entityId?: string; nodeType: string; status: string;
      mediaUrl?: string; gateSummary?: { defects?: string[] };
    }[];
  }) {
    if (projectId !== activeProjectId.value) return;
    const ledger = graph.ledger;
    const spend = graph.project?.spend;
    const knownUsd = spend?.knownUsd ?? ledger?.knownUsd;
    if (knownUsd != null) runSpend.value = {
      knownUsd,
      cashUsd: ledger?.cashUsd,
      subscriptionEquivalentUsd: ledger?.subscriptionEquivalentUsd,
      subscriptionCount: spend?.subscriptionCount ?? ledger?.subscriptionCount ?? 0,
      unknownCount: spend?.unknownCount ?? ledger?.unknownCount ?? 0,
    };
    if (graph.cards02a) {
      const failed = new Set<string>();
      const titles: Record<string, string> = {};
      const counts = { images: 0, audio: 0, blocked: 0, quota: false };
      for (const card of graph.cards02a) {
        titles[card.cardId] = card.title;
        if (card.entityId && card.title) titles[card.entityId] ??= card.title.split(" · ")[0]!;
        const image = card.nodeType === "c2dVisualCardNode";
        if (card.status === "ready" && card.mediaUrl) counts[image ? "images" : "audio"]++;
        if (card.status === "needs_attention") failed.add(card.cardId);
        if (image && card.status === "needs_attention") {
          counts.blocked++;
          if (card.gateSummary?.defects?.includes("quota_exhausted")) counts.quota = true;
        }
      }
      failedCardIds.value = [...failed].sort().join("\n");
      cardTitles.value = titles;
      if (graph.stage02aMeta) assetProgress.value = { ...graph.stage02aMeta, ...counts };
    }
    const startedAt = graph.project?.run?.startedAt;
    const entries = graph.ledger?.recentEntries;
    if (!startedAt) return;
    const start = serverStamp(startedAt);
    if (!Number.isFinite(start)) return;
    syncClock(start);
    if (start !== runStartedAt.value) {
      runStartedAt.value = start;
      runOperations.value = [];
    }
    if (!entries?.length) return;
    const ops = new Map(runOperations.value.map(op => [op.id, op]));
    for (const entry of entries) {
      const id = entry.operation_id;
      if (!id || !entry.timestamp || !entry.stage) continue;
      const time = Math.round(entry.timestamp * 1000);
      if (time < start) continue;
      syncClock(time);
      const op = ops.get(id) ?? { id, stage: entry.stage, call: entry.call_id ?? "" };
      if (entry.kind === "operation_reserved" && op.start == null) {
        ops.set(id, { ...op, start: time - start, model: entry.context?.model, assetId: entry.context?.asset_id,
          scene: entry.context?.group_id ?? entry.context?.scene });
      }
      if (op.end == null && (entry.kind === "operation_result" || entry.kind === "cli_result")) {
        const outcome = entry.result?.outcome;
        const invoice = entry.result?.cost_invoices?.[0];
        const failed = outcome?.ok === false || outcome?.success === false || !!entry.result?.rc || invoice?.result_status === "failed";
        const flowTimeout = outcome?.error?.includes("new-project button");
        const billingError = /\b402\b/.test(outcome?.error ?? "");
        ops.set(id, { ...op, end: Math.max(op.start ?? 0, time - start), failed, flowTimeout, billingError, assetId: op.assetId ?? invoice?.context?.asset_id });
      }
    }
    runOperations.value = [...ops.values()].slice(-80);
  }

  async function loadDirectorRoute(projectId: string) {
    if (!projectId || directorRoute.value?.projectId === projectId) return;
    directorRoute.value = { projectId, model: null, mode: "" };
    try {
      const data = await http<{ plan: { role: string; model: string | null; mode: string }[] }>({
        method: "GET", url: "api/c2d/productionModels", params: { projectId },
      });
      const row = data.plan.find(item => item.role === "director");
      if (row && directorRoute.value?.projectId === projectId) {
        directorRoute.value = { projectId, model: row.model && row.model !== "unknown" ? row.model : null, mode: row.mode };
      }
    } catch {
      // ACT: one try per project; the header then shows the model the director thread reports, if any.
    }
  }

  async function fetchRunSummary(pid: string, incremental: boolean, signal: AbortSignal) {
    incremental = incremental && runSummary.value?.projectId === pid;
    const after = incremental ? runCursor.value : 0;
    let serverTime = NaN;
    if (!incremental) runSummaryLoading.value = true;
    try {
      const data = await http<RunSummaryPayload>({
        method: "GET",
        url: "api/c2d/runSummary",
        params: { projectId: pid, after }, signal,
        onServerTime: time => { serverTime = time; },
      });
      if (signal.aborted || (activeProjectId.value && activeProjectId.value !== pid)) return null;
      syncClock(serverTime);
      activeProjectId.value = pid;
      if (data.delivery?.filmUrl) {
        const relFilm = toRelativeApiUrl(data.delivery.filmUrl);
        data.delivery.filmUrl = relFilm;
        if (relFilm && !finalMp4Url.value) {
          finalMp4Url.value = relFilm;
          hasFinalMp4.value = true;
        }
      }
      if (!incremental) {
        runEvents.value = data.events || [];
      } else if (data.events?.length) {
        const existing = new Set(runEvents.value.map(ev => ev.index));
        const merged = [...runEvents.value];
        for (const ev of data.events) {
          if (!existing.has(ev.index)) merged.push(ev);
        }
        runEvents.value = merged;
      }
      runCursor.value = typeof data.nextCursor === "number" ? data.nextCursor : runEvents.value.length;
      runSummary.value = data;
      summaryUpdatedAt.value = Date.now();
      return data;
    } catch {
      return null;
    } finally {
      if (!signal.aborted) runSummaryLoading.value = false;
    }
  }

  function resetProjectFilm(projectId = "") {
    cancelSummary();
    progressLog.value = [];
    directorRoute.value = undefined;
    failedCardIds.value = "";
    runSpend.value = undefined;
    serverClock.value = 0;
    activeProjectId.value = projectId;
    projectTitle.value = "";
    finalMp4Url.value = null;
    cleanMp4Url.value = null;
    hasFinalMp4.value = false;
    totalTimelineSec.value = null;
    readyClipsCount.value = 0;
    totalClipsCount.value = 0;
    filmClips.value = [];
    loadedFilmFor.value = "";
    launchRequest.value = null;
    scriptSummary.value = undefined;
    scriptResultsVisible.value = false;
    runSummary.value = null;
    runEvents.value = [];
    runOperations.value = [];
    runStartedAt.value = 0;
    assetProgress.value = undefined;
    cardTitles.value = {};
    summaryUpdatedAt.value = 0;
    runCursor.value = 0;
    runSummaryLoading.value = false;
    projectReadOnly.value = false;
    projectCallOrder.value = [];
    shotRefs.value = [];
    previsTarget.value = null;
  }

  function locateOnCanvas(target: CanvasLocateTarget) {
    setActiveTab("canvas");
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("c2dLocateTarget", {
          detail: {
            projectId: target.projectId || activeProjectId.value,
            ...target,
          },
        }),
      );
    }
  }

  function launchDefaults(projectId: string) {
    return { projectId, runMode: launchRunMode.value, askPolicy: launchAskPolicy.value, target: launchSpendTier.value };
  }

  function requestCenterLaunch(options: Partial<CenterLaunchRequest> = {}) {
    launchRequest.value = { ...launchDefaults(activeProjectId.value), ...options };
  }

  function respondToApproval(action: ApprovalAction, onAccepted?: () => void) {
    const pending = pendingApproval.value;
    const summary = runSummary.value;
    if (!pending || !summary || projectReadOnly.value) return;
    const id = pending.approval_id;
    const stale = approvalStale.value;
    if (stale && (!("option" in action) || action.option.id !== pending.options[0].id)) return;
    let decision: ApprovalDecision;
    let label: string;
    if ("option" in action) {
      const option = action.option;
      decision = option.id === pending.options[0].id ? { approve: id } : { choose: `${id}:${option.id}` };
      label = stale ? translate("按最新画布继续") : option.label_zh || option.id;
    } else if ("grantExtraTake" in action) {
      decision = action;
      label = t`特批 ${callLabel(action.grantExtraTake, projectCallOrder.value)} 重拍 +1 条`;
    } else {
      const directive = action.directive.trim();
      if (!canSendDirective.value || !directive) return;
      decision = { directive };
      label = directive;
    }
    requestCenterLaunch({
      projectId: summary.projectId,
      runMode: pending.kind === "clarification" && summary.runMode === "auto" ? "auto" : "ask",
      target: summary.plan?.until === "shot_package" ? "previs" : "full",
      approval: { id, stale, label, response: { ...decision, approvalEstimateToken: pending.estimate.estimate_token } },
      onAccepted,
    });
  }

  function queueNewProjectLaunch(projectId: string) {
    pendingNewProjectLaunch.value = launchDefaults(projectId);
  }

  function consumeNewProjectLaunch(projectId: string) {
    const cur = pendingNewProjectLaunch.value;
    if (!cur || cur.projectId !== projectId) return null;
    pendingNewProjectLaunch.value = null;
    return cur;
  }

  return {
    leftCollapsed,
    rightCollapsed,
    rightWidth,
    activeTab,
    rightMaximized,
    previsTarget,
    c2dEdgeMode,
    centerSection,
    runModeLabels,
    billingModeLabels,
    askPolicyLabels,
    launchRunMode,
    launchAskPolicy,
    launchSpendTier,
    activeProjectId,
    c2dProjectIds,
    c2dFolder,
    projectTitle,
    finalMp4Url,
    cleanMp4Url,
    hasFinalMp4,
    totalTimelineSec,
    readyClipsCount,
    totalClipsCount,
    filmClips,
    loadedFilmFor,
    scriptSummary,
    scriptResultsVisible,
    runSummary,
    runEvents,
    runOperations,
    runStartedAt,
    runSpend,
    serverClock,
    serverNow,
    assetProgress,
    progressLog,
    director,
    directorRoute,
    loadDirectorRoute,
    cardTitles,
    summaryUpdatedAt,
    syncRunActivity,
    runCursor,
    runSummaryLoading,
    projectReadOnly,
    projectCallOrder,
    shotRefs,
    pendingApproval,
    approvalStale,
    canSendDirective,
    launchRequest,
    pendingNewProjectLaunch,
    setLeftCollapsed,
    setRightCollapsed,
    setRightWidth,
    setActiveTab,
    setRightMaximized,
    setC2dEdgeMode,
    openPrevis,
    setCenterSection,
    setLaunchRunMode,
    setLaunchAskPolicy,
    setLaunchSpendTier,
    setProjectRuntimeMeta,
    applyGraphFilm,
    applyFallbackFilmUrl,
    loadRunSummary,
    resetProjectFilm,
    locateOnCanvas,
    requestCenterLaunch,
    respondToApproval,
    queueNewProjectLaunch,
    consumeNewProjectLaunch,
  };
});
