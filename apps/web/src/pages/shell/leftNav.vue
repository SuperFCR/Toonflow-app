<template>
  <aside
    id="studioLeftNav"
    class="leftNav"
    :class="{ collapsed: studioRunStore.leftCollapsed }"
    aria-label="主导航与项目列表">
    <div class="navHeader">
      <div class="brandBox">
        <el-image class="brandLogo" :src="logoUrl" fit="contain" alt="Code2Verse Studio" />
        <span class="brandTitle">Code2Verse Studio</span>
      </div>
      <button
        type="button"
        class="collapseToggle"
        :aria-label="studioRunStore.leftCollapsed ? '展开左栏' : '收起左栏'"
        :title="studioRunStore.leftCollapsed ? '展开左栏' : '收起左栏'"
        :aria-expanded="!studioRunStore.leftCollapsed"
        aria-controls="studioLeftNav"
        @click="studioRunStore.setLeftCollapsed(!studioRunStore.leftCollapsed)">
        <icon-layout-sidebar-left-expand v-if="studioRunStore.leftCollapsed" :size="18" aria-hidden="true" />
        <icon-layout-sidebar-left-collapse v-else :size="18" aria-hidden="true" />
      </button>
    </div>

    <div class="primaryActionRow">
      <button
        type="button"
        class="newProjectBtn"
        :class="{ active: !projectOpen && studioRunStore.centerSection === 'chat' }"
        title="新建项目"
        @click="goNewProject">
        <icon-plus :size="17" aria-hidden="true" />
        <span class="navItemText">新建项目</span>
      </button>
    </div>

    <div v-show="!studioRunStore.leftCollapsed" class="projectsSection">
      <div class="sectionTitleRow">
        <span class="sectionTitle">项目列表 ({{ allGroupCount }})</span>
        <button
          v-if="runningGroupCount > 0"
          type="button"
          class="runningFilterChip"
          :class="{ active: onlyRunning }"
          @click="onlyRunning = !onlyRunning">
          运行中 {{ runningGroupCount }}
        </button>
      </div>
      <el-input
        v-if="baseGroups.length > 3"
        v-model="searchQuery"
        size="small"
        clearable
        placeholder="搜索项目"
        class="projectSearch" />

      <div class="projectListScroll">
        <div
          v-for="group in workGroups"
          :key="group.key"
          class="projectGroup">
          <button
            type="button"
            class="projectRow"
            :class="{
              active: isGroupActive(group),
              loading: openingId === group.rep.projectId,
            }"
            :data-project-id="group.rep.projectId"
            :disabled="openingId !== ''"
            @click="openC2dProject(group.rep.projectId)">
            <div class="rowTop">
              <span class="rowTitle" :title="group.rep.projectId">{{ group.rep.title }}</span>
              <span v-if="group.runs.length > 1" class="runsCountBadge" :title="`共 ${group.runs.length} 条同源记录`">
                {{ group.runs.length }}
              </span>
            </div>
            <div v-if="runningRunOf(group)" class="rowRunBadge">
              {{ runLabel(runningRunOf(group)!) }}
            </div>
            <div class="rowSub">
              <span :class="statusToneClass(group.rep)">{{ statusText(group.rep) }}</span>
              <span>· {{ spendText(group.rep) }}</span>
            </div>
          </button>

          <div
            v-if="isGroupActive(group) && displayRunsOf(group.rep).length"
            class="pastRunsBox"
            aria-label="历次运行">
            <div class="pastRunsTitle">历次运行</div>
            <div
              v-for="(runRow, rIdx) in displayRunsOf(group.rep)"
              :key="`r-${rIdx}-${runRow.timeLabel}`"
              class="pastRunItem">
              <span class="pastRunTime">{{ runRow.timeLabel }}</span>
              <span class="pastRunOutcome" :class="runRow.tone">{{ runRow.outcomeLabel }}</span>
            </div>
          </div>
        </div>
        <div v-if="loaded && !workGroups.length" class="emptyProjects">暂无匹配项目</div>
      </div>
    </div>

    <nav class="secondaryNav" aria-label="辅助栏目">
      <button
        type="button"
        class="navItem"
        :class="{ active: studioRunStore.centerSection === 'projects' }"
        title="最近打开的本地目录"
        @click="selectSection('projects')">
        <icon-folder :size="18" aria-hidden="true" />
        <span class="navItemText">最近</span>
      </button>
      <button
        type="button"
        class="navItem"
        :class="{ active: studioRunStore.centerSection === 'assets' }"
        title="素材库"
        @click="selectSection('assets')">
        <icon-library-photo :size="18" aria-hidden="true" />
        <span class="navItemText">素材库</span>
      </button>
      <button
        type="button"
        class="navItem"
        title="设置"
        @click="emit('openSettings')">
        <icon-settings :size="18" aria-hidden="true" />
        <span class="navItemText">设置</span>
      </button>
    </nav>

    <div class="navFooter">
      <homeMoreMenu
        :collapsed="studioRunStore.leftCollapsed"
        @openSettings="emit('openSettings')" />
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import {
  IconFolder,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLibraryPhoto,
  IconPlus,
  IconSettings,
} from "@tabler/icons-vue";
import logoUrl from "@code2verse/assets/logo.svg";
import { translate } from "@code2verse/i18n/vue";
import { formatSpent } from "@code2verse/node-shared/c2dCost";
import http from "@/lib/http";
import { useStudioRunStore, type CenterSectionId, type DirectorRunMode, type PastRunEntry, type RunStopKind } from "@/stores/studioRun";
import { useWorkspaceStore } from "@/stores/workspace";
import homeMoreMenu from "@/pages/home/homeMoreMenu.vue";

type ProjectRunState = {
  running: boolean;
  startedBy?: "cli" | "studio" | null;
  label_zh?: string | null;
  stage_zh?: string | null;
  startedAt?: string | null;
};

type DirectorProjectBrief = {
  runMode: DirectorRunMode;
  stopKind: RunStopKind | null;
  stopKind_zh: string | null;
  delivered: boolean;
  unfinishedCount: number;
  current_zh: string[];
  lastDone_zh: string | null;
  runs: PastRunEntry[];
};

type C2dProjectItem = {
  projectId: string;
  title: string;
  sourceBadge: string;
  isEphemeral?: boolean;
  shotsCount: number;
  callsTotal: number;
  callsReady: number;
  hasFinalMp4: boolean;
  status?: string;
  updatedAt?: string | null;
  lastActivityAt?: number | null;
  workKey?: string | null;
  knownUsd: number;
  cashUsd?: number;
  subscriptionCount?: number;
  unknownCount?: number;
  spend?: { knownUsd: number; unknownCount: number; subscriptionCount: number } | null;
  runState?: ProjectRunState | null;
  auto?: DirectorProjectBrief | null;
};

type WorkGroup = { key: string; rep: C2dProjectItem; runs: C2dProjectItem[] };

type SyncedProjectResponse = {
  projectId: string;
  workspaceDirectory: string;
  graph?: {
    project?: { title?: string | null; hasFinalMp4?: boolean | null } | null;
    finalCut05?: {
      finalMp4Url?: string | null;
      cleanMp4Url?: string | null;
      totalTimelineSec?: number | null;
      readyClipsCount?: number | null;
      totalClipsCount?: number | null;
    } | null;
  } | null;
};

const props = defineProps<{ projectOpen: boolean }>();
const emit = defineEmits<{
  openSettings: [];
  openSettingsPanel: [panelId: string];
}>();

const router = useRouter();
const workspaceStore = useWorkspaceStore();
const studioRunStore = useStudioRunStore();

const projects = ref<C2dProjectItem[]>([]);
const loaded = ref(false);
const openingId = ref("");
const searchQuery = ref("");
const onlyRunning = ref(false);

const activeProjectId = computed(() => {
  const dir = workspaceStore.project?.directory || "";
  return dir.split(/[\\/]/).filter(Boolean).at(-1) || studioRunStore.activeProjectId;
});

function groupByWork(list: C2dProjectItem[]): WorkGroup[] {
  const map = new Map<string, WorkGroup>();
  for (const item of list) {
    const key = item.workKey || item.projectId;
    const group = map.get(key);
    if (group) group.runs.push(item);
    else map.set(key, { key, rep: item, runs: [item] });
  }
  for (const group of map.values()) {
    const activeHit = group.runs.find(r => r.projectId === activeProjectId.value);
    group.rep = activeHit ?? group.runs.find(r => r.hasFinalMp4) ?? group.runs[0]!;
  }
  return [...map.values()];
}

const isRunning = (item: C2dProjectItem) => Boolean(item.runState?.running);
const runningRunOf = (group: WorkGroup) =>
  isRunning(group.rep) ? group.rep : group.runs.find(isRunning) ?? null;

function runLabel(item: C2dProjectItem): string {
  const stage = item.runState?.stage_zh || item.auto?.current_zh?.join(" / ") || "";
  if (typeof stage === "string" && /\p{Script=Han}/u.test(stage)) {
    return `正在跑：${stage}`;
  }
  const label = item.runState?.label_zh;
  return typeof label === "string" && /\p{Script=Han}/u.test(label) ? label : "正在运行";
}

const baseProjects = computed(() => projects.value.filter(p => !p.isEphemeral));
const baseGroups = computed(() => groupByWork(baseProjects.value));
const allGroupCount = computed(() => baseGroups.value.length);
const runningGroupCount = computed(() => baseGroups.value.filter(g => g.runs.some(isRunning)).length);

watch(runningGroupCount, count => {
  if (!count && onlyRunning.value) onlyRunning.value = false;
});

const workGroups = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  const filtered = baseProjects.value.filter(p =>
    !q || p.title.toLowerCase().includes(q) || p.projectId.toLowerCase().includes(q),
  );
  const groups = groupByWork(filtered);
  return onlyRunning.value ? groups.filter(g => g.runs.some(isRunning)) : groups;
});

const untilStageNames: Record<string, string> = {
  upstream_01: "剧本",
  assets_02a: "资产",
  storyboard_02b: "分镜",
  sync_03_01: "预演",
  shot_package: "预演",
  generation: "视频",
  final_cut: "终剪",
};

function isGroupActive(group: WorkGroup): boolean {
  return props.projectOpen && studioRunStore.centerSection === "chat" && activeProjectId.value === group.rep.projectId;
}

function waitingLabel(kind?: RunStopKind | null): string {
  if (kind === "needs_clarification") return translate("待补充信息");
  if (kind === "awaiting_approval") return translate("待确认方案");
  return "";
}

function statusToneClass(item: C2dProjectItem): string {
  if (isRunning(item)) return "toneRunning";
  if (waitingLabel(item.auto?.stopKind)) return "toneWaiting";
  if (item.auto?.stopKind_zh || item.status === "failed") return "toneStopped";
  return item.hasFinalMp4 ? "toneOk" : "toneMuted";
}

function statusText(item: C2dProjectItem): string {
  if (isRunning(item)) {
    const step = item.runState?.stage_zh || item.auto?.current_zh?.[0];
    return step ? `正在跑 ${step}` : "运行中";
  }
  const waiting = waitingLabel(item.auto?.stopKind);
  if (waiting) return waiting;
  if (item.auto?.stopKind_zh) {
    return `已停下：${item.auto.stopKind_zh}`;
  }
  if (item.auto?.delivered && item.hasFinalMp4) {
    return item.auto.unfinishedCount > 0 ? `已交片（清单 ${item.auto.unfinishedCount}）` : "已交片";
  }
  if (item.auto && !item.hasFinalMp4 && item.auto.lastDone_zh) {
    return `做到 ${item.auto.lastDone_zh}`;
  }
  const failed = item.status === "failed" && !isRunning(item) ? " · 上次失败" : "";
  if (item.hasFinalMp4) return `已出成片${failed}`;
  if (item.callsTotal > 0 && item.callsReady > 0) return `已拍 ${item.callsReady}/${item.callsTotal} 段${failed}`;
  if (item.shotsCount > 0) return `${item.shotsCount} 镜${failed}`;
  return `待出分镜${failed}`;
}

function shortRunTime(raw?: string | null, epochSec?: number | null): string {
  if (raw) {
    const m = raw.match(/(\d{2}-\d{2})\s+(\d{2}:\d{2})/);
    if (m) return `${m[1]} ${m[2]}`;
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      const hh = String(d.getHours()).padStart(2, "0");
      const mi = String(d.getMinutes()).padStart(2, "0");
      return `${mm}-${dd} ${hh}:${mi}`;
    }
  }
  if (typeof epochSec === "number" && epochSec > 0) {
    const d = new Date(epochSec * 1000);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${mm}-${dd} ${hh}:${mi}`;
  }
  return "最近一次";
}

function formatPastRunOutcome(run: PastRunEntry, currentlyRunning: boolean): { outcomeLabel: string; tone: string } {
  if (!run.endedAt && currentlyRunning) {
    return { outcomeLabel: "进行中", tone: "toneRunning" };
  }
  const waiting = waitingLabel(run.stopKind);
  if (waiting) return { outcomeLabel: waiting, tone: "toneWaiting" };
  if (run.delivered) {
    return { outcomeLabel: "已交片", tone: "toneOk" };
  }
  if (run.stopKind_zh) {
    return { outcomeLabel: `已停下：${run.stopKind_zh}`, tone: "toneStopped" };
  }
  if (run.until && untilStageNames[run.until]) {
    return { outcomeLabel: `做到 ${untilStageNames[run.until]}`, tone: "toneOk" };
  }
  return { outcomeLabel: "已完成", tone: "toneOk" };
}

function displayRunsOf(item: C2dProjectItem): Array<{ timeLabel: string; outcomeLabel: string; tone: string }> {
  const activeSummaryRuns =
    item.projectId === studioRunStore.runSummary?.projectId ? studioRunStore.runSummary?.runs : undefined;
  const runs = activeSummaryRuns?.length ? activeSummaryRuns : (item.auto?.runs ?? []);
  const runningNow = isRunning(item);
  if (runs.length) {
    return runs.map((r, idx) => {
      const { outcomeLabel, tone } = formatPastRunOutcome(r, runningNow && idx === runs.length - 1);
      return {
        timeLabel: shortRunTime(r.startedAt || r.endedAt, item.lastActivityAt),
        outcomeLabel,
        tone,
      };
    });
  }
  return [
    {
      timeLabel: shortRunTime(item.updatedAt, item.lastActivityAt),
      outcomeLabel: statusText(item),
      tone: statusToneClass(item),
    },
  ];
}

function spendText(item: C2dProjectItem): string {
  return formatSpent(item.spend ?? {
    knownUsd: item.cashUsd ?? item.knownUsd,
    unknownCount: item.unknownCount ?? 0,
    subscriptionCount: item.subscriptionCount ?? 0,
  });
}

let loadSeq = 0;
async function loadProjects() {
  const seq = ++loadSeq;
  const res = await http<{ projects: C2dProjectItem[] }>({
    method: "GET",
    url: "api/c2d/projects",
  });
  if (seq !== loadSeq) return;
  projects.value = res.projects || [];
  studioRunStore.c2dProjectIds = projects.value.map(p => p.projectId);
  loaded.value = true;
}

async function goNewProject() {
  studioRunStore.setCenterSection("chat");
  if (router.currentRoute.value.path !== "/home") {
    await router.push("/home");
  }
}

function selectSection(section: CenterSectionId) {
  if (studioRunStore.centerSection === section && props.projectOpen) {
    studioRunStore.setCenterSection("chat");
    return;
  }
  studioRunStore.setCenterSection(section);
}

async function openC2dProject(projectId: string) {
  if (!projectId || openingId.value) return;
  const fromHome = !props.projectOpen;
  openingId.value = projectId;
  try {
    const synced = await http<SyncedProjectResponse>({
      method: "POST",
      url: "api/c2d/syncCanvas",
      data: { projectId, fallback: true },
    });
    studioRunStore.resetProjectFilm(synced.projectId || projectId);
    studioRunStore.applyGraphFilm(synced.projectId || projectId, synced.graph);
    void studioRunStore.loadRunSummary(synced.projectId || projectId);
    await workspaceStore.openProject(synced.workspaceDirectory);
    studioRunStore.setCenterSection("chat");
    if (fromHome) studioRunStore.setRightCollapsed(false);
    if (router.currentRoute.value.path !== "/workspace") {
      await router.push("/workspace");
    }
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "打开项目失败");
  } finally {
    openingId.value = "";
  }
}

defineExpose({ openC2dProject, reloadProjects: loadProjects });

let navEvents: EventSource | null = null;
let reloadTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers() {
  if (reloadTimer) clearTimeout(reloadTimer);
  if (retryTimer) clearTimeout(retryTimer);
  reloadTimer = null;
  retryTimer = null;
}

function scheduleReload() {
  if (reloadTimer) clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => {
    reloadTimer = null;
    void loadProjects().catch(() => undefined);
  }, 900);
}

function patchRunState(projectId: string, runState: ProjectRunState | null) {
  const index = projects.value.findIndex(p => p.projectId === projectId);
  if (index < 0) return;
  const copy = [...projects.value];
  copy[index] = { ...copy[index]!, runState };
  projects.value = copy;
}

function connectNavEvents(reconnect = false) {
  navEvents?.close();
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  let seenReady = reconnect;
  const source = new EventSource("api/c2d/events");
  source.onerror = () => {
    if (source.readyState !== EventSource.CLOSED || navEvents !== source) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (navEvents === source) connectNavEvents(true);
    }, 5000);
  };
  source.onmessage = ev => {
    try {
      const msg = JSON.parse(ev.data) as {
        type?: string;
        projectId?: string | null;
        runState?: ProjectRunState | null;
      };
      if (msg.type === "ready") {
        if (seenReady) scheduleReload();
        seenReady = true;
      } else if (msg.type === "projectsChanged") {
        if (msg.projectId && msg.runState !== undefined) patchRunState(msg.projectId, msg.runState);
        scheduleReload();
      } else if (msg.type === "projectCreated") {
        scheduleReload();
      }
    } catch {
      // ignore keepalive parse
    }
  };
  navEvents = source;
}

function onCustomRefresh() {
  scheduleReload();
}

onMounted(() => {
  void loadProjects().catch(() => undefined);
  connectNavEvents();
  window.addEventListener("c2dRefresh", onCustomRefresh);
});

onUnmounted(() => {
  navEvents?.close();
  navEvents = null;
  clearTimers();
  window.removeEventListener("c2dRefresh", onCustomRefresh);
});
</script>

<style scoped lang="scss">
.leftNav {
  --navWidth: 248px;
  display: flex;
  flex-direction: column;
  flex: 0 0 var(--navWidth);
  width: var(--navWidth);
  height: 100%;
  min-height: 0;
  padding: 14px 10px 12px;
  box-sizing: border-box;
  border-inline-end: 1px solid var(--el-border-color-lighter);
  background: color-mix(in srgb, var(--el-bg-color) 96%, var(--el-text-color-primary));
  transition: width 180ms ease, flex-basis 180ms ease;

  &.collapsed {
    --navWidth: 68px;

    .navHeader {
      justify-content: center;
      padding: 0 2px;

      .brandBox {
        display: none;
      }
    }

    .newProjectBtn,
    .navItem {
      justify-content: center;
      padding-inline: 0;

      .navItemText {
        display: none;
      }
    }
  }

  .navHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    height: 32px;
    margin-bottom: 12px;
    padding: 0 6px;
    flex-shrink: 0;

    .brandBox {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;

      .brandLogo {
        width: 24px;
        height: 24px;
        flex-shrink: 0;

        .dark & {
          filter: invert(1);
        }
      }

      .brandTitle {
        font-size: 15px;
        font-weight: 600;
        letter-spacing: -0.2px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    .collapseToggle {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      padding: 0;
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--el-text-color-secondary);
      cursor: pointer;
      flex-shrink: 0;

      &:hover {
        background: var(--el-fill-color);
        color: var(--el-text-color-primary);
      }
    }
  }

  .primaryActionRow {
    margin-bottom: 12px;
    flex-shrink: 0;

    .newProjectBtn {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      min-height: 38px;
      padding: 8px 12px;
      border: 1px solid var(--el-border-color);
      border-radius: var(--ui-radius);
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;

      &:hover {
        border-color: var(--el-color-primary-light-5);
        background: var(--el-fill-color-light);
      }

      &.active {
        border-color: var(--el-color-primary);
        background: color-mix(in srgb, var(--el-color-primary) 12%, var(--el-bg-color));
        color: var(--el-color-primary);
      }
    }
  }

  .projectsSection {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    gap: 8px;
    margin-bottom: 10px;

    .sectionTitleRow {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 6px;

      .sectionTitle {
        font-size: 11px;
        font-weight: 600;
        color: var(--el-text-color-secondary);
      }

      .runningFilterChip {
        padding: 1px 7px;
        border-radius: 999px;
        border: 1px solid var(--el-color-primary-light-5);
        background: transparent;
        color: var(--el-color-primary);
        font-size: 11px;
        cursor: pointer;

        &.active {
          background: var(--el-color-primary);
          color: #fff;
        }
      }
    }

    .projectSearch {
      flex-shrink: 0;
    }

    .projectListScroll {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding-right: 2px;
    }

    .projectRow {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 3px;
      width: 100%;
      padding: 8px 10px;
      border: 1px solid transparent;
      border-radius: 8px;
      background: transparent;
      color: var(--el-text-color-primary);
      font: inherit;
      text-align: start;
      cursor: pointer;

      &:hover:not(:disabled) {
        background: var(--el-fill-color-light);
      }

      &.active {
        border-color: var(--el-border-color);
        background: var(--el-fill-color-darker);
      }

      &:disabled {
        opacity: 0.7;
        cursor: wait;
      }

      .rowTop {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        min-width: 0;

        .rowTitle {
          font-size: 13px;
          font-weight: 500;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .runsCountBadge {
          flex-shrink: 0;
          padding: 0 6px;
          border-radius: 999px;
          background: var(--el-fill-color);
          color: var(--el-text-color-secondary);
          font-size: 11px;
        }
      }

      .rowRunBadge {
        align-self: flex-start;
        padding: 1px 6px;
        border-radius: 4px;
        background: color-mix(in srgb, var(--el-color-warning) 18%, transparent);
        color: var(--el-color-warning-dark-2, #d97706);
        font-size: 11px;
        font-weight: 500;
      }

      .rowSub {
        display: flex;
        align-items: center;
        gap: 4px;
        font-size: 11px;
        color: var(--el-text-color-secondary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;

        .toneOk {
          color: #10b981;
          font-weight: 500;
        }

        .toneWaiting {
          color: var(--el-color-warning-dark-2, #d97706);
          font-weight: 500;
        }

        .toneStopped {
          color: var(--el-color-danger);
          font-weight: 500;
        }
      }
    }

    .projectGroup {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .pastRunsBox {
      margin: 0 4px 4px 12px;
      padding: 6px 8px;
      border-inline-start: 2px solid var(--el-border-color);
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 11px;

      .pastRunsTitle {
        font-size: 10px;
        font-weight: 600;
        color: var(--el-text-color-secondary);
      }

      .pastRunItem {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;

        .pastRunTime {
          color: var(--el-text-color-secondary);
          white-space: nowrap;
        }

        .pastRunOutcome {
          text-align: end;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;

          &.toneOk {
            color: #10b981;
          }

          &.toneWaiting {
            color: var(--el-color-warning-dark-2, #d97706);
          }

          &.toneStopped {
            color: var(--el-color-danger);
          }

          &.toneRunning {
            color: var(--el-color-primary);
            font-weight: 500;
          }

          &.toneMuted {
            color: var(--el-text-color-regular);
          }
        }
      }
    }

    .emptyProjects {
      padding: 16px 8px;
      text-align: center;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }

  .secondaryNav {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding-top: 8px;
    border-top: 1px solid var(--el-border-color-lighter);
    flex-shrink: 0;

    .navItem {
      display: flex;
      align-items: center;
      gap: 9px;
      width: 100%;
      min-height: 36px;
      padding: 7px 10px;
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--el-text-color-regular);
      font: inherit;
      font-size: 13px;
      text-align: start;
      cursor: pointer;

      &:hover {
        background: var(--el-fill-color);
        color: var(--el-text-color-primary);
      }

      &.active {
        background: var(--el-fill-color-darker);
        color: var(--el-text-color-primary);
        font-weight: 500;
      }
    }
  }

  .navFooter {
    margin-top: auto;
    padding-top: 8px;
    flex-shrink: 0;
  }
}
</style>
