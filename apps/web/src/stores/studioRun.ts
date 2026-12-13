import { defineStore } from "pinia";
import { ref } from "vue";
import { toRelativeApiUrl } from "@toonflow/node-shared/c2dClient";

export type ArtifactTabId = "canvas" | "film" | "unfinished";
export type CenterSectionId = "chat" | "projects" | "assets";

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

  const activeProjectId = ref("");
  const projectTitle = ref("");
  const finalMp4Url = ref<string | null>(null);
  const cleanMp4Url = ref<string | null>(null);
  const hasFinalMp4 = ref(false);
  const totalTimelineSec = ref<number | null>(null);
  const readyClipsCount = ref(0);
  const totalClipsCount = ref(0);
  const loadedFilmFor = ref("");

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

  function resetProjectFilm(projectId = "") {
    activeProjectId.value = projectId;
    projectTitle.value = "";
    finalMp4Url.value = null;
    cleanMp4Url.value = null;
    hasFinalMp4.value = false;
    totalTimelineSec.value = null;
    readyClipsCount.value = 0;
    totalClipsCount.value = 0;
    loadedFilmFor.value = "";
  }

  return {
    leftCollapsed,
    rightCollapsed,
    rightWidth,
    activeTab,
    centerSection,
    activeProjectId,
    projectTitle,
    finalMp4Url,
    cleanMp4Url,
    hasFinalMp4,
    totalTimelineSec,
    readyClipsCount,
    totalClipsCount,
    loadedFilmFor,
    setLeftCollapsed,
    setRightCollapsed,
    setRightWidth,
    setActiveTab,
    setCenterSection,
    applyGraphFilm,
    applyFallbackFilmUrl,
    resetProjectFilm,
  };
});
