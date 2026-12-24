import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { C2dApiError, c2dErrorText, c2dPost, emitC2dRefresh, toRelativeApiUrl, type C2dRunTarget } from "@code2verse/node-shared/c2dClient";
import { callLabel, rememberFilmNumbers } from "@code2verse/node-shared/c2dLabels";
import type { CutMarkClip } from "@code2verse/node-shared/c2dCutMarks";
import type { C2dTodo } from "@code2verse/node-shared/c2dTodo";
import { cameraEditReasonLabel, type BeatWhitebox } from "@code2verse/node-shared/c2dWhitebox";
import { t, translate } from "@code2verse/i18n/vue";
import http from "@/lib/http";
import { approvalPrice, serverStamp, summaryLoader } from "./runActivity";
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
  shotId?: string;
  nonce: number;
};
/** What the 「3D 预演」 tab shows right now: the subject of 「这个镜头」 in the chat while the tab is in view. */
export type PrevisView = { mode: "overview" | "board" | "desk"; shotId?: string; locationId?: string; label: string; summary?: string };
/** Tries a chat message as a command to the 3D tab; not handled = the message goes on to the director. */
export type PrevisCommand = (text: string) => Promise<{ handled: boolean; reply?: string }>;
export type CenterSectionId = "chat" | "projects" | "assets";
export type DirectorRunMode = "auto" | "ask";
export type LaunchRunMode = DirectorRunMode | "default";
export type LaunchAskPolicy = "spend_and_repairs" | "every_stage";
export type LaunchSpendTier = "full" | "previs";
/** How a project was last run (runSummary.launch): the options its next run starts from. */
export type RunLaunch = { runMode: LaunchRunMode; askPolicy: LaunchAskPolicy | null; target: LaunchSpendTier; maxBudgetUsd: number | null };
/** Whole-film review in plain words. */
export type FilmVerdict = { level: "ok" | "warn" | "bad"; text: string };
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
  /** The stage the run reached (`until` is only its goal). */
  lastStage_zh: string | null;
  ended: "delivered" | "stopped" | "interrupted" | "running";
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
  /** The engine's own words behind it, shown folded. */
  stoppedDetail?: string | null;
  terminated: boolean;
  delivered: boolean;
  plan: RunSummaryPlan | null;
  steps: RunSummaryStep[];
  current: string[];
  current_zh: string[];
  sentBack: RunSummarySentBack[];
  /** How this project was last run; null when it never ran. */
  launch: RunLaunch | null;
  /** The job holding the project now; `state` is "running" only for a real run. */
  activeJob: { kind: "run" | "shoot" | "export" | "fix" | "card" | "other"; title_zh: string } | null;
  /** A stopped run: the last finished step, and the steps it did not reach. */
  lastDone_zh: string | null;
  notDone_zh: string[];
  delivery: {
    filmUrl: string | null;
    /** False while a segment is missing. */
    deliveryReady: boolean;
    missingCount: number;
    missingSec: number;
    filmSec: number | null;
    verdict: FilmVerdict | null;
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

/** `shown`: the directive as the confirmation prints it, when the text sent also carries ids. */
type ApprovalAction = { option: ApprovalOption } | { grantExtraTake: string } | { directive: string; shown?: string };
type ApprovalDecision = { approve: string } | { choose: string } | { grantExtraTake: string } | { directive: string };

export type CenterLaunchRequest = {
  projectId: string;
  runMode: LaunchRunMode;
  askPolicy: LaunchAskPolicy;
  target: C2dRunTarget;
  /** Goes on from where the project's last run ended: 「继续制作」 instead of 「开始制作」. */
  resume?: boolean;
  /** Chat text to become the script; refused for a project that has one. */
  prompt?: string;
  fromStage?: "upstream_01";
  approval?: {
    id: string;
    stale: boolean;
    label: string;
    /** What the approved step itself costs; null when the decision has no price of its own. */
    price: string | null;
    response: ApprovalDecision & { approvalEstimateToken: string };
  };
  onAccepted?: () => void;
};

export type ScriptSummary = {
  scriptTitle?: string;
  linesCount: number;
  dialogueCount: number;
  scenesCount: number;
  /** A saved script no run has used yet. */
  scriptPending?: boolean;
  /** The project has a source text or a screenplay. */
  hasScript?: boolean;
};

/** A frozen answer to a progress question asked while the run was going; `at` is in the server's epoch milliseconds. */
export type ProgressAnswer = { at: number; question: string; answer: string; by?: "previs" };

/** A 05 clip as the 「成片与剪辑」 tab marks it on the film (speech bands, $0 clip edits; see node-shared c2dCutMarks). */
export type FilmClip = CutMarkClip & { callId: string; filmTakeKept?: boolean; missing?: boolean };
/** A shot in film order with its scene, so shot names match the storyboard cards (「第 4 场第 3 镜」). */
export type ShotRef = {
  shotId: string;
  sceneId?: string | null;
  /** 1-based film order. */
  shotNo: number;
  /** What happens in it, in Chinese. */
  title: string;
  poster: string | null;
  callId: string | null;
  /** Whether a camera change in 3D reaches the video; if not, `cameraReason` says why. */
  cameraEditable: boolean;
  cameraReason: string | null;
};
/** Who holds the project, and whether the run can be stopped from here. */
export type RunLockInfo = { held: boolean; stoppable: boolean; holderZh: string | null };

type GraphFilmSource = {
  stage01?: ScriptSummary & { sourceText?: string };
  storyline?: { frames?: unknown; todo?: C2dTodo | null } | null;
  calls04?: { callId: string; segmentNo?: number | null }[] | null;
  beats02b?: {
    shotId: string; sceneId?: string | null; shotNo?: number | null; actionZh?: string | null;
    whitebox?: Pick<BeatWhitebox, "callId" | "renderer" | "still" | "plate" | "cameraEdit"> | null;
  }[] | null;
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
    missingClipsCount?: number | null;
    missingSec?: number | null;
    filmDurationSec?: number | null;
    filmVerdict?: FilmVerdict | null;
    clips?: FilmClip[];
  } | null;
};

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

function readStored(field: string): string | null {
  try {
    return localStorage.getItem(storageKey(field));
  } catch {
    return null;
  }
}

function readStoredChoice<T extends string>(field: string, choices: [T, ...T[]]): T {
  const raw = readStored(field);
  return choices.find(choice => choice === raw) ?? choices[0];
}

function writeStored(field: string, value: string): void {
  try {
    localStorage.setItem(storageKey(field), value);
  } catch {
    // storage disabled
  }
}

/** The plain text of an unsent message (per project) or of a new project, kept in this tab across a reload. */
export function readDraft(key: string): string {
  try {
    return sessionStorage.getItem(storageKey(`draft:${key}`)) ?? "";
  } catch {
    return "";
  }
}

export function saveDraft(key: string, text: string): void {
  try {
    if (text.trim()) sessionStorage.setItem(storageKey(`draft:${key}`), text);
    else sessionStorage.removeItem(storageKey(`draft:${key}`));
  } catch {
    // Storage full or blocked: the draft lives only in the input.
  }
}

/**
 * The artifact pane's share of the width beside the project list; null keeps the default split. Older versions saved
 * pixels: such a width becomes a share of the window it is first read in, once.
 */
function storedRightShare(navWidth: number): number | null {
  const share = Number(readStored("rightShare"));
  if (share > 0 && share < 1) return share;
  const pixels = Number(readStored("rightWidth"));
  if (!(pixels > 0) || typeof window === "undefined") return null;
  const moved = Math.min(0.9, pixels / Math.max(1, window.innerWidth - navWidth));
  writeStored("rightShare", String(moved));
  return moved;
}

/** The browser-wide launch options, for projects that never ran. */
function storedLaunchOptions() {
  // 「逐步手动」 was the old name of "default", which never paused: whoever picked it wanted the pauses. Moved once.
  if (readStored("launchMode") === null && readStored("launchRunMode") === "default") {
    writeStored("launchMode", "ask");
    writeStored("launchAskPolicy", "every_stage");
  }
  const oldMode = readStoredChoice<LaunchRunMode>("launchRunMode", ["auto", "ask"]);
  return {
    runMode: readStored("launchMode") === null ? oldMode : readStoredChoice<LaunchRunMode>("launchMode", ["auto", "ask", "default"]),
    askPolicy: readStoredChoice<LaunchAskPolicy>("launchAskPolicy", ["spend_and_repairs", "every_stage"]),
    target: readStoredChoice<LaunchSpendTier>("launchSpendTier", ["full", "previs"]),
  };
}
type LaunchOptions = ReturnType<typeof storedLaunchOptions>;

export const useStudioRunStore = defineStore("studioRun", () => {
  const leftCollapsed = ref(readStoredBool("leftCollapsed", false));
  const rightCollapsed = ref(readStoredBool("rightCollapsed", false));
  const rightShare = ref(storedRightShare(leftCollapsed.value ? 60 : 248));
  const activeTab = ref<ArtifactTabId>(readStoredChoice("activeTab", ["canvas", "previs", "film", "unfinished"]));
  const rightMaximized = ref(false);
  const previsTarget = shallowRef<PrevisTarget | null>(null);
  const c2dEdgeMode = ref<C2dEdgeMode>(readStoredChoice("c2dEdgeMode", ["smart", "all", "none"]));
  const centerSection = ref<CenterSectionId>("chat");
  const runModeLabels = computed(() => ({
    auto: translate("全自动"),
    ask: translate("交互确认"),
    default: translate("一次跑完（不带导演）"),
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
  /** The title of the project being opened, from the click until its page is there. */
  const openingTitle = ref("");
  const finalMp4Url = ref<string | null>(null);
  const cleanMp4Url = ref<string | null>(null);
  const hasFinalMp4 = ref(false);
  const totalTimelineSec = ref<number | null>(null);
  const readyClipsCount = ref(0);
  const totalClipsCount = ref(0);
  /** The film as the graph's 05 panel describes it; until it is loaded the run summary answers. */
  const filmFacts = shallowRef<GraphFilmSource["finalCut05"]>(null);
  const filmClips = shallowRef<FilmClip[]>([]);
  /** The one to-do list of the project (graph.storyline.todo); every count on the page reads its `counts.open`. */
  const todo = shallowRef<C2dTodo | null>(null);
  const loadedFilmFor = ref("");
  /** The graph the page read last: the stage bar starts from it instead of waiting for its own. */
  const readGraph = shallowRef<{ projectId: string; graph: GraphFilmSource } | null>(null);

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
    // The director reads the run record, so it answers once a project has run at all, in any mode.
    () => {
      const s = runSummary.value;
      return s?.projectId === activeProjectId.value && s.runMode ? s.projectId : "";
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
  const freeLock: RunLockInfo = { held: false, stoppable: false, holderZh: null };
  const runLock = shallowRef<RunLockInfo>(freeLock);
  const stopping = ref(false);
  const canStop = computed(() => runLock.value.stoppable && !stopping.value);
  const projectCallOrder = ref<string[]>([]);
  const shotRefs = shallowRef<ShotRef[]>([]);
  const shownPrevis = shallowRef<PrevisView | null>(null);
  /** Null unless the 3D tab is really in view. */
  const previsView = computed(() => activeTab.value === "previs" && !rightCollapsed.value ? shownPrevis.value : null);
  const previsCommand = shallowRef<PrevisCommand | null>(null);
  const ownSummary = computed(() => runSummary.value?.projectId === activeProjectId.value ? runSummary.value : null);
  /** No script and no run yet: only then may chat text become the script. Undefined while that is not known. */
  const needsScript = computed(() => {
    if (!ownSummary.value || !scriptSummary.value) return undefined;
    return !ownSummary.value.runMode && !scriptSummary.value.hasScript;
  });
  const missingCount = computed(() => filmFacts.value?.missingClipsCount ?? ownSummary.value?.delivery?.missingCount ?? 0);
  const missingSec = computed(() => filmFacts.value?.missingSec ?? ownSummary.value?.delivery?.missingSec ?? 0);
  const filmDurationSec = computed(() => filmFacts.value?.filmDurationSec ?? ownSummary.value?.delivery?.filmSec ?? null);
  const filmVerdict = computed(() => filmFacts.value?.filmVerdict ?? ownSummary.value?.delivery?.verdict ?? null);

  // Launch options: what was picked by hand since the project opened, else how the project itself last ran, else (it
  // never ran, or a new project is being written) this browser's last choice. Only the last case is remembered.
  const newProjectOpen = ref(false);
  const browserLaunch = shallowRef<LaunchOptions>(storedLaunchOptions());
  const pickedLaunch = shallowRef<Partial<LaunchOptions>>({});
  const ownLaunch = computed<Partial<LaunchOptions> | null>(() => {
    const s = newProjectOpen.value ? null : ownSummary.value;
    if (!s?.runMode) return null;
    const wasPrevis = (s.launch?.target ?? (["previs", "shot_package"].includes(s.plan?.until ?? "") ? "previs" : "full")) === "previs";
    // After a finished previs the next run films; only one that broke off is finished first.
    const target = wasPrevis && ["stopped", "failed"].includes(s.state ?? "") ? "previs" : "full";
    return { runMode: s.launch?.runMode ?? s.runMode, target, ...(s.launch?.askPolicy && { askPolicy: s.launch.askPolicy }) };
  });
  const launchOptions = computed<LaunchOptions>(() => ({ ...browserLaunch.value, ...ownLaunch.value, ...pickedLaunch.value }));
  const launchRunMode = computed(() => launchOptions.value.runMode);
  const launchAskPolicy = computed(() => launchOptions.value.askPolicy);
  const launchSpendTier = computed(() => launchOptions.value.target);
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

  function setRightShare(next: number) {
    rightShare.value = Math.round(next * 1e4) / 1e4;
    writeStored("rightShare", String(rightShare.value));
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

  function pickLaunch(pick: Partial<LaunchOptions>) {
    pickedLaunch.value = { ...pickedLaunch.value, ...pick };
    if (ownLaunch.value) return;
    browserLaunch.value = { ...browserLaunch.value, ...pick };
    writeStored("launchMode", browserLaunch.value.runMode);
    writeStored("launchAskPolicy", browserLaunch.value.askPolicy);
    writeStored("launchSpendTier", browserLaunch.value.target);
  }
  const setLaunchRunMode = (runMode: LaunchRunMode) => pickLaunch({ runMode });
  const setLaunchAskPolicy = (askPolicy: LaunchAskPolicy) => pickLaunch({ askPolicy });
  const setLaunchSpendTier = (target: LaunchSpendTier) => pickLaunch({ target });

  /** The new-project page is open: the launch options belong to the project being written, not to the last one open. */
  function setNewProjectOpen(open: boolean) {
    newProjectOpen.value = open;
    pickedLaunch.value = {};
  }

  function setProjectRuntimeMeta(projectId: string, meta: { readOnly: boolean; runLock: RunLockInfo }) {
    if (activeProjectId.value && activeProjectId.value !== projectId) return;
    projectReadOnly.value = meta.readOnly;
    runLock.value = meta.runLock;
  }

  /** Published by the 3D tab; null when it shows nothing. */
  function setPrevisView(view: PrevisView | null) {
    shownPrevis.value = view;
  }

  /** Ask first, then end the run Studio started; steps already done are kept. */
  async function stopRun() {
    const projectId = activeProjectId.value;
    if (!projectId || stopping.value) return;
    const ok = await ElMessageBox.confirm(
      translate("现在就停。已经交给视频服务的片段仍会计费，结果可能拿不回来；做完的步骤都保留，之后可以接着做。"),
      translate("停止制作"),
      { confirmButtonText: translate("立即停止"), cancelButtonText: translate("继续制作"), type: "warning" },
    ).then(() => true, () => false);
    if (!ok || projectId !== activeProjectId.value) return;
    stopping.value = true;
    try {
      const res = await c2dPost<{ message_zh?: string }>("runStop", { projectId });
      ElMessage.info(res?.message_zh || translate("正在停止，停下后就能修改。"));
    } catch (err) {
      if (err instanceof C2dApiError && err.errorCode === "not_studio_run") ElMessage.warning(translate("这次运行是从命令行开始的，请在那里停。"));
      else ElMessage.error(c2dErrorText(err, translate("没能停下来，请稍后再试。")));
    } finally {
      stopping.value = false;
      if (projectId === activeProjectId.value) {
        emitC2dRefresh(projectId);
        void loadRunSummary(projectId, { incremental: true });
      }
    }
  }

  function applyGraphFilm(projectId: string, graph?: GraphFilmSource | null) {
    if (!projectId) return;
    activeProjectId.value = projectId;
    if (!graph) return;
    readGraph.value = { projectId, graph };
    if (graph.project?.title) projectTitle.value = graph.project.title;
    if (graph.stage01) {
      const { scriptTitle, linesCount, dialogueCount, scenesCount, scriptPending, sourceText } = graph.stage01;
      scriptSummary.value = { scriptTitle, linesCount, dialogueCount, scenesCount, scriptPending, hasScript: !!(sourceText?.trim() || linesCount) };
    }
    if (graph.storyline) todo.value = graph.storyline.todo ?? null;
    // Dialogs and messages that only have an id then name the segment or shot as the cards do.
    rememberFilmNumbers(projectId, [...(graph.calls04 ?? []).map(call => [call.callId, call.segmentNo] as const), ...(graph.beats02b ?? []).map(beat => [beat.shotId, beat.shotNo] as const)]);
    if (graph.calls04) projectCallOrder.value = graph.calls04.map(call => call.callId);
    if (graph.beats02b) shotRefs.value = graph.beats02b.map(({ whitebox, ...beat }, index) => ({
      shotId: beat.shotId, sceneId: beat.sceneId, shotNo: beat.shotNo ?? index + 1, title: beat.actionZh ?? "",
      poster: toRelativeApiUrl(whitebox?.still?.url ?? whitebox?.plate?.url ?? null),
      callId: whitebox?.callId ?? null,
      cameraEditable: !!whitebox?.cameraEdit?.supported,
      cameraReason: whitebox?.cameraEdit?.reason ? cameraEditReasonLabel(whitebox.cameraEdit.reason, whitebox.renderer) : null,
    }));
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
      filmFacts.value = cut;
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
    // The stage bar may have read this project first; what it published stays true.
    if (projectId !== activeProjectId.value) {
      projectReadOnly.value = false;
      runLock.value = freeLock;
    }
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
    filmFacts.value = null;
    filmClips.value = [];
    todo.value = null;
    loadedFilmFor.value = "";
    launchRequest.value = null;
    pickedLaunch.value = {};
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
    projectCallOrder.value = [];
    shotRefs.value = [];
    previsTarget.value = null;
    shownPrevis.value = null;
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
    return { projectId, ...launchOptions.value };
  }

  function requestCenterLaunch(options: Partial<CenterLaunchRequest> = {}) {
    // Before the run record is read, the project's own mode is unknown: never offer another one in its place.
    if (activeProjectId.value && !ownSummary.value && !options.runMode) {
      ElMessage.info(translate("正在读取项目记录，请稍后再试。"));
      void loadRunSummary(activeProjectId.value);
      return;
    }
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
    let price: string | null = null;
    if ("option" in action) {
      const option = action.option;
      decision = option.id === pending.options[0].id ? { approve: id } : { choose: `${id}:${option.id}` };
      label = stale ? translate("按最新画布继续") : option.label_zh || translate("按推荐方案继续");
      if (!stale && pending.kind !== "clarification") price = approvalPrice(pending, option);
    } else if ("grantExtraTake" in action) {
      decision = action;
      label = t`特批 ${callLabel(action.grantExtraTake, projectCallOrder.value)} 重拍 +1 条`;
    } else {
      const directive = action.directive.trim();
      if (!canSendDirective.value || !directive) return;
      decision = { directive };
      label = action.shown?.trim() || directive;
    }
    requestCenterLaunch({
      projectId: summary.projectId,
      runMode: pending.kind === "clarification" && summary.runMode === "auto" ? "auto" : "ask",
      target: summary.plan?.until === "shot_package" ? "previs" : "full",
      approval: { id, stale, label, price, response: { ...decision, approvalEstimateToken: pending.estimate.estimate_token } },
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
    rightShare,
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
    openingTitle,
    finalMp4Url,
    cleanMp4Url,
    hasFinalMp4,
    totalTimelineSec,
    readyClipsCount,
    totalClipsCount,
    filmClips,
    todo,
    missingCount,
    missingSec,
    filmDurationSec,
    filmVerdict,
    loadedFilmFor,
    scriptSummary,
    needsScript,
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
    runLock,
    canStop,
    stopping,
    stopRun,
    projectCallOrder,
    shotRefs,
    previsView,
    setPrevisView,
    previsCommand,
    pendingApproval,
    approvalStale,
    canSendDirective,
    launchRequest,
    pendingNewProjectLaunch,
    setLeftCollapsed,
    setRightCollapsed,
    setRightShare,
    setActiveTab,
    setRightMaximized,
    setC2dEdgeMode,
    openPrevis,
    setCenterSection,
    setLaunchRunMode,
    setLaunchAskPolicy,
    setLaunchSpendTier,
    setNewProjectOpen,
    launchDefaults,
    setProjectRuntimeMeta,
    applyGraphFilm,
    readGraph,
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
