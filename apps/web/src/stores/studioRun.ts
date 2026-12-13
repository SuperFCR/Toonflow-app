import { defineStore } from "pinia";
import { ref } from "vue";
import { toRelativeApiUrl } from "@code2verse/node-shared/c2dClient";
import http from "@/lib/http";

export type ArtifactTabId = "canvas" | "film" | "unfinished";
export type CenterSectionId = "chat" | "projects" | "assets";
export type LaunchRunMode = "auto" | "default";
export type LaunchSpendTier = "full" | "previs";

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
  stopKind: string | null;
  stopKind_zh: string | null;
  delivered: boolean;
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
  runMode: "auto" | "default" | null;
  state: string | null;
  stage: string | null;
  stage_zh: string | null;
  stopKind: string | null;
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

export type CenterLaunchRequest = {
  seq: number;
  prompt?: string;
  fromStage?: "upstream_01" | null;
  targetOverride?: LaunchSpendTier | "continue" | null;
  onAccepted?: () => void;
};

type GraphFilmSource = {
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

function readStoredTab(fallback: ArtifactTabId): ArtifactTabId {
  try {
    const raw = localStorage.getItem(storageKey("activeTab"));
    if (raw === "canvas" || raw === "film" || raw === "unfinished") return raw;
  } catch {
    // storage disabled
  }
  return fallback;
}

function readStoredRunMode(fallback: LaunchRunMode): LaunchRunMode {
  try {
    const raw = localStorage.getItem(storageKey("launchRunMode"));
    if (raw === "auto" || raw === "default") return raw;
  } catch {
    // storage disabled
  }
  return fallback;
}

function readStoredSpendTier(fallback: LaunchSpendTier): LaunchSpendTier {
  try {
    const raw = localStorage.getItem(storageKey("launchSpendTier"));
    if (raw === "full" || raw === "previs") return raw;
  } catch {
    // storage disabled
  }
  return fallback;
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
  const activeTab = ref<ArtifactTabId>(readStoredTab("canvas"));
  const centerSection = ref<CenterSectionId>("chat");
  const runRecordCollapsed = ref(readStoredBool("runRecordCollapsed", false));
  const launchRunMode = ref<LaunchRunMode>(readStoredRunMode("auto"));
  const launchSpendTier = ref<LaunchSpendTier>(readStoredSpendTier("full"));

  const activeProjectId = ref("");
  const projectTitle = ref("");
  const finalMp4Url = ref<string | null>(null);
  const cleanMp4Url = ref<string | null>(null);
  const hasFinalMp4 = ref(false);
  const totalTimelineSec = ref<number | null>(null);
  const readyClipsCount = ref(0);
  const totalClipsCount = ref(0);
  const loadedFilmFor = ref("");

  const runSummary = ref<RunSummaryPayload | null>(null);
  const runEvents = ref<RunSummaryEvent[]>([]);
  const runCursor = ref(0);
  const runSummaryLoading = ref(false);
  const projectReadOnly = ref(false);
  const projectCallOrder = ref<string[]>([]);
  const launchRequest = ref<CenterLaunchRequest | null>(null);
  const pendingNewProjectLaunch = ref<{ projectId: string; runMode: LaunchRunMode; target: LaunchSpendTier } | null>(null);

  let summarySeq = 0;
  let launchSeq = 0;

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

  function setCenterSection(section: CenterSectionId) {
    centerSection.value = section;
  }

  function setRunRecordCollapsed(next: boolean) {
    runRecordCollapsed.value = next;
    writeStored("runRecordCollapsed", next ? "1" : "0");
  }

  function setLaunchRunMode(next: LaunchRunMode) {
    launchRunMode.value = next;
    writeStored("launchRunMode", next);
  }

  function setLaunchSpendTier(next: LaunchSpendTier) {
    launchSpendTier.value = next;
    writeStored("launchSpendTier", next);
  }

  function setProjectRuntimeMeta(projectId: string, meta: { readOnly?: boolean; callOrder?: string[] }) {
    if (activeProjectId.value && activeProjectId.value !== projectId) return;
    if (typeof meta.readOnly === "boolean") projectReadOnly.value = meta.readOnly;
    if (Array.isArray(meta.callOrder)) projectCallOrder.value = [...meta.callOrder];
  }

  function applyGraphFilm(projectId: string, graph?: GraphFilmSource | null) {
    if (!projectId) return;
    activeProjectId.value = projectId;
    if (!graph) return;
    if (graph.project?.title) projectTitle.value = graph.project.title;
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

  async function loadRunSummary(projectId: string, options?: { incremental?: boolean }) {
    const pid = projectId.trim();
    if (!pid) return null;
    const isSameProject = runSummary.value?.projectId === pid;
    const incremental = Boolean(options?.incremental && isSameProject);
    const after = incremental ? runCursor.value : 0;
    const seq = ++summarySeq;
    if (!incremental) runSummaryLoading.value = true;
    try {
      const data = await http<RunSummaryPayload>({
        method: "GET",
        url: "api/c2d/runSummary",
        params: { projectId: pid, after },
      });
      if (seq !== summarySeq || (activeProjectId.value && activeProjectId.value !== pid)) return null;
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
      return data;
    } catch {
      return null;
    } finally {
      if (seq === summarySeq) runSummaryLoading.value = false;
    }
  }

  function resetProjectFilm(projectId = "") {
    summarySeq++;
    activeProjectId.value = projectId;
    projectTitle.value = "";
    finalMp4Url.value = null;
    cleanMp4Url.value = null;
    hasFinalMp4.value = false;
    totalTimelineSec.value = null;
    readyClipsCount.value = 0;
    totalClipsCount.value = 0;
    loadedFilmFor.value = "";
    runSummary.value = null;
    runEvents.value = [];
    runCursor.value = 0;
    runSummaryLoading.value = false;
    projectReadOnly.value = false;
    projectCallOrder.value = [];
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

  function requestCenterLaunch(options?: {
    prompt?: string;
    fromStage?: "upstream_01" | null;
    targetOverride?: LaunchSpendTier | "continue" | null;
    onAccepted?: () => void;
  }) {
    launchRequest.value = {
      seq: ++launchSeq,
      prompt: options?.prompt,
      fromStage: options?.fromStage ?? null,
      targetOverride: options?.targetOverride ?? null,
      onAccepted: options?.onAccepted,
    };
  }

  function queueNewProjectLaunch(projectId: string, runMode: LaunchRunMode, target: LaunchSpendTier) {
    pendingNewProjectLaunch.value = { projectId, runMode, target };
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
    centerSection,
    runRecordCollapsed,
    launchRunMode,
    launchSpendTier,
    activeProjectId,
    projectTitle,
    finalMp4Url,
    cleanMp4Url,
    hasFinalMp4,
    totalTimelineSec,
    readyClipsCount,
    totalClipsCount,
    loadedFilmFor,
    runSummary,
    runEvents,
    runCursor,
    runSummaryLoading,
    projectReadOnly,
    projectCallOrder,
    launchRequest,
    pendingNewProjectLaunch,
    setLeftCollapsed,
    setRightCollapsed,
    setRightWidth,
    setActiveTab,
    setCenterSection,
    setRunRecordCollapsed,
    setLaunchRunMode,
    setLaunchSpendTier,
    setProjectRuntimeMeta,
    applyGraphFilm,
    applyFallbackFilmUrl,
    loadRunSummary,
    resetProjectFilm,
    locateOnCanvas,
    requestCenterLaunch,
    queueNewProjectLaunch,
    consumeNewProjectLaunch,
  };
});
