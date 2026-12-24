<template>
  <aside
    id="studioLeftNav"
    class="leftNav"
    :class="{ collapsed: studioRunStore.leftCollapsed }"
    aria-label="主导航与项目列表">
    <div class="navHeader">
      <div class="brandBox">
        <svg class="brandMark" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" /><path class="play" d="M9.5 8v8l6.5-4z" /></svg>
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
        <transition name="uiSwap" mode="out-in">
          <icon-layout-sidebar-left-expand v-if="studioRunStore.leftCollapsed" :size="18" aria-hidden="true" />
          <icon-layout-sidebar-left-collapse v-else :size="18" aria-hidden="true" />
        </transition>
      </button>
    </div>

    <div class="primaryActionRow">
      <button
        type="button"
        class="newProjectBtn"
        :class="{ active: !projectOpen && studioRunStore.centerSection === 'chat' }"
        title="新建项目"
        @click="goNewProject">
        <icon-plus :size="18" aria-hidden="true" />
        <span class="navItemText">新建项目</span>
      </button>
    </div>

    <transition name="navFade">
      <div v-show="!studioRunStore.leftCollapsed" class="projectsSection">
        <div class="sectionTitleRow">
          <span class="sectionTitle">项目列表 ({{ allGroupCount }})</span>
          <transition name="uiRise">
            <button
              v-if="runningGroupCount > 0"
              type="button"
              class="runningFilterChip"
              :class="{ active: onlyRunning }"
              :aria-pressed="onlyRunning"
              @click="onlyRunning = !onlyRunning">
              运行中 {{ runningGroupCount }}
            </button>
          </transition>
        </div>
        <el-input
          v-if="baseGroups.length > 3"
          v-model="searchQuery"
          size="small"
          clearable
          placeholder="搜索项目"
          class="projectSearch" />

        <transition-group name="uiRow" tag="ul" class="projectListScroll">
          <li
            v-for="group in workGroups"
            :key="group.key"
            class="uiRow projectGroup">
            <div>
              <button
                type="button"
                class="projectRow"
                :class="[toneClasses[statusOf(group.rep).tone], {
                  active: isGroupActive(group),
                  loading: openingId === group.rep.projectId,
                }]"
                :data-project-id="group.rep.projectId"
                :disabled="openingId !== ''"
                @click="openC2dProject(group.rep.projectId)">
                <span class="rowTop">
                  <span class="statusDot" aria-hidden="true" />
                  <span
                    class="rowTitle"
                    :class="{ uiShimmer: openingId === group.rep.projectId }"
                    :title="group.rep.projectId">{{ group.rep.title }}</span>
                  <span v-if="group.runs.length > 1" class="runsCountBadge" :title="`共 ${group.runs.length} 条同源记录`">
                    {{ group.runs.length }}
                  </span>
                </span>
                <uiFold :open="Boolean(runningRunOf(group)) && statusOf(group.rep).tone !== 'live'">
                  <span class="rowRunBadge uiShimmer">{{ runLabel(runningRunOf(group)!) }}</span>
                </uiFold>
                <span class="rowSub">
                  <transition name="uiSwap" mode="out-in">
                    <span :key="statusOf(group.rep).text" class="rowStatus" :class="{ uiShimmer: statusOf(group.rep).tone === 'live' }" :title="statusOf(group.rep).text">{{ statusOf(group.rep).text }}</span>
                  </transition>
                  <span class="rowCost" :title="spendText(group.rep)">{{ spendText(group.rep) }}</span>
                </span>
              </button>

              <uiFold :open="isGroupActive(group) && displayRunsOf(group.rep).length > 0">
                <div class="pastRunsBox" aria-label="历次运行">
                  <div class="pastRunsTitle">
                    历次运行
                    <button v-if="displayRunsOf(group.rep).length > 3" type="button" class="allRunsToggle" :aria-expanded="showAllRuns" @click="showAllRuns = !showAllRuns">
                      {{ showAllRuns ? "收起" : t`全部 ${displayRunsOf(group.rep).length} 次` }}
                    </button>
                  </div>
                  <div
                    v-for="(runRow, rIdx) in displayRunsOf(group.rep).slice(showAllRuns ? 0 : -3)"
                    :key="`r-${rIdx}-${runRow.timeLabel}`"
                    class="pastRunItem">
                    <span class="pastRunTime">{{ runRow.timeLabel }}</span>
                    <span class="pastRunOutcome" :class="toneClasses[runRow.tone]" :title="runRow.title">{{ runRow.text }}</span>
                  </div>
                </div>
              </uiFold>
            </div>
          </li>
          <li v-if="loaded && !workGroups.length" key="empty" class="uiRow">
            <div class="emptyProjects">暂无匹配项目</div>
          </li>
        </transition-group>
      </div>
    </transition>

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
import { t, translate } from "@code2verse/i18n/vue";
import { formatSpent } from "@code2verse/node-shared/c2dCost";
import uiFold from "@code2verse/node-shared/uiFold";
import http from "@/lib/http";
import { listenC2dEvents } from "@/lib/c2dEvents";
import { useStudioRunStore, type CenterSectionId, type DirectorRunMode, type PastRunEntry, type RunStopKind } from "@/stores/studioRun";
import { useWorkspaceStore } from "@/stores/workspace";
import { pastRunEnding, projectStatus, runGoal, stoppedText, waitingText, type StatusLine } from "@/components/agent/conversation/progressReply";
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
  /** Segments of the film without a real picture. */
  missingCount?: number;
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
// The chat lists every run too; here the newest three, unless asked for all.
const showAllRuns = ref(false);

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
  if (/\p{Script=Han}/u.test(stage)) return t`正在跑：${translate(stage)}`;
  // 「Studio 运行中 · 重拍」: a single job, named after the dot.
  const job = item.runState?.label_zh?.split(" · ")[1];
  return job ? t`正在做：${translate(job)}` : translate("正在运行");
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

function isGroupActive(group: WorkGroup): boolean {
  return props.projectOpen && studioRunStore.centerSection === "chat" && activeProjectId.value === group.rep.projectId;
}

const toneClasses: Record<StatusLine["tone"], string> = {
  live: "toneRunning", warn: "toneWaiting", bad: "toneStopped", ok: "toneOk", plain: "toneMuted",
};

/** The open project prints the line of its own header; the others say what the list knows. */
function statusOf(item: C2dProjectItem): StatusLine {
  if (item.projectId === studioRunStore.runSummary?.projectId) {
    const own = projectStatus();
    if (own.tone !== "plain") return own;
  }
  if (isRunning(item)) return { tone: "live", text: runLabel(item) };
  const auto = item.auto;
  const waiting = waitingText(auto?.stopKind);
  if (waiting) return { tone: "warn", text: waiting };
  if (auto?.stopKind_zh) return { tone: auto.stopKind === "limit" ? "warn" : "bad", text: stoppedText(auto.stopKind_zh) };
  if (auto?.runs.at(-1)?.ended === "interrupted") return { tone: "warn", text: stoppedText() };
  if (item.missingCount) return { tone: "warn", text: t`成片缺 ${item.missingCount} 段` };
  if (item.hasFinalMp4) return { tone: "ok", text: auto?.delivered ? translate("已交片") : translate("已出成片") };
  if (item.status === "failed") return { tone: "bad", text: translate("上次没做成") };
  if (auto?.lastDone_zh) return { tone: "ok", text: t`已完成到 ${translate(auto.lastDone_zh)}` };
  if (item.callsTotal > 0 && item.callsReady > 0) return { tone: "plain", text: t`已拍 ${item.callsReady}/${item.callsTotal} 段` };
  return { tone: "plain", text: item.shotsCount > 0 ? t`${item.shotsCount} 镜` : translate("待出分镜") };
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

/** Earlier runs say how they ended; the newest one is the project's state now. */
function displayRunsOf(item: C2dProjectItem): Array<StatusLine & { timeLabel: string; title?: string }> {
  const own = item.projectId === studioRunStore.runSummary?.projectId;
  const runs = (own ? studioRunStore.runSummary?.runs : item.auto?.runs) ?? [];
  if (!runs.length) return [{ timeLabel: shortRunTime(item.updatedAt, item.lastActivityAt), ...statusOf(item) }];
  return runs.map((run, index) => ({
    timeLabel: shortRunTime(run.startedAt || run.endedAt, item.lastActivityAt),
    title: [own && runGoal(run.until), !run.delivered && run.lastStage_zh && t`停在${translate(run.lastStage_zh)}`].filter(Boolean).join(" · ") || undefined,
    ...(index === runs.length - 1 ? statusOf(item) : pastRunEnding(run)),
  }));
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
  openingId.value = projectId;
  if (!props.projectOpen) studioRunStore.setRightCollapsed(false);
  studioRunStore.openingTitle = projects.value.find(item => item.projectId === projectId)?.title ?? translate("新项目");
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
    if (router.currentRoute.value.path !== "/workspace") {
      await router.push("/workspace");
    }
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "打开项目失败");
  } finally {
    openingId.value = "";
    studioRunStore.openingTitle = "";
  }
}

defineExpose({ openC2dProject, reloadProjects: loadProjects });

let reloadTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleReload() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => void loadProjects().catch(() => undefined), 900);
}

function patchRunState(projectId: string, runState: ProjectRunState | null) {
  const index = projects.value.findIndex(p => p.projectId === projectId);
  if (index < 0) return;
  const copy = [...projects.value];
  copy[index] = { ...copy[index]!, runState };
  projects.value = copy;
}

const stopListening = listenC2dEvents({
  onGap: scheduleReload,
  onMessage(msg) {
    if (msg.type === "projectsChanged" && msg.projectId && msg.runState !== undefined) patchRunState(msg.projectId, msg.runState as ProjectRunState | null);
    if (msg.type === "projectsChanged" || msg.type === "projectCreated") scheduleReload();
  },
});

function onCustomRefresh() {
  scheduleReload();
}

onMounted(() => {
  void loadProjects().catch(() => undefined);
  window.addEventListener("c2dRefresh", onCustomRefresh);
});

onUnmounted(() => {
  stopListening();
  clearTimeout(reloadTimer);
  window.removeEventListener("c2dRefresh", onCustomRefresh);
});
</script>

<style scoped lang="scss">
.leftNav {
  // 收起后图标正好落在窄栏中线：栏内边距 10px + 按钮内边距 11px + 图标 18px 的一半 = 30px。
  --navOpenWidth: clamp(248px, 14vw, 300px);
  --navWidth: var(--navOpenWidth);
  --navPad: 10px;
  --itemPad: 11px;
  --rowTint: color-mix(in srgb, var(--uiInk) 5%, transparent);
  display: flex;
  flex-direction: column;
  flex: 0 0 var(--navWidth);
  width: var(--navWidth);
  height: 100%;
  min-height: 0;
  padding: 14px var(--navPad) 10px;
  box-sizing: border-box;
  overflow: hidden;
  border-inline-end: 1px solid var(--uiLine);
  background: var(--uiShell);
  color: var(--el-text-color-regular);
  font-size: 13px;
  transition: width var(--uiSlow) var(--uiEase), flex-basis var(--uiSlow) var(--uiEase);

  button {
    font: inherit;
    -webkit-tap-highlight-color: transparent;

    &:focus-visible {
      outline: 2px solid var(--uiLive);
      outline-offset: 1px;
    }
  }

  .navItemText {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: clip;
    transition: opacity var(--uiBase) var(--uiEase) 90ms;
  }

  &.collapsed {
    --navWidth: 60px;

    .navHeader {
      padding-inline: 6px;

      .brandBox {
        opacity: 0;
        transition-delay: 0ms;
      }
    }

    .navItemText {
      opacity: 0;
      transition-duration: var(--uiFast);
      transition-delay: 0ms;
    }
  }

  // 品牌区随栏宽收窄而裁切、淡出，折叠按钮跟着栏的边缘滑到中线。
  .navHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 32px;
    margin-bottom: 14px;
    padding-inline: 6px 2px;
    flex-shrink: 0;
    transition: padding var(--uiSlow) var(--uiEase);

    .brandBox {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      overflow: hidden;
      transition: opacity var(--uiBase) var(--uiEase) 90ms;

      .brandMark {
        flex: none;
        width: 20px;
        height: 20px;
        fill: none;
        stroke: var(--uiInk);
        stroke-width: 2;

        .play { fill: var(--uiLive); stroke: none; }
      }

      .brandTitle {
        color: var(--uiInk);
        font-size: 14px;
        font-weight: 600;
        letter-spacing: -0.01em;
        white-space: nowrap;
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
      color: var(--uiMuted);
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

      &:hover {
        background: var(--rowTint);
        color: var(--uiInk);
      }

      &:active {
        transform: scale(0.97);
      }

      svg {
        stroke-width: 1.75;
      }
    }
  }

  // 导航按钮共用一种安静的行：无边框，悬停浅染底色，选中换成内卡底色并带一圈细线。
  .newProjectBtn,
  .navItem {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 32px;
    padding: 6px var(--itemPad);
    overflow: hidden;
    border: 0;
    border-radius: var(--ui-radius);
    background: transparent;
    color: var(--el-text-color-regular);
    font-size: 13px;
    text-align: start;
    cursor: pointer;
    transition:
      background-color var(--uiFast) var(--uiEase),
      box-shadow var(--uiFast) var(--uiEase),
      color var(--uiFast),
      transform var(--uiFast) var(--uiEase);

    svg {
      flex: none;
      stroke-width: 1.75;
    }

    &:hover {
      background: var(--rowTint);
      color: var(--uiInk);
    }

    &:active {
      transform: scale(0.97);
    }

    &.active {
      background: var(--uiCard);
      box-shadow: 0 0 0 1px var(--uiLine), 0 1px 2px var(--uiLine);
      color: var(--uiInk);
      font-weight: 550;
    }
  }

  .primaryActionRow {
    margin-bottom: 14px;
    flex-shrink: 0;

    .newProjectBtn {
      color: var(--uiInk);
      font-weight: 550;
    }
  }

  // 收起时项目区先淡出，展开时等栏宽大半展开后再浮现。
  .navFade-enter-active { transition: opacity var(--uiBase) var(--uiEase) 120ms, filter var(--uiBase) var(--uiEase) 120ms; }
  .navFade-leave-active { transition: opacity var(--uiFast), filter var(--uiFast); }
  .navFade-enter-from,
  .navFade-leave-to { opacity: 0; filter: blur(3px); }

  .projectsSection {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    // 收放过程中保持展开宽度，被外层裁切而不是逐帧重排。
    min-width: calc(var(--navOpenWidth) - 2 * var(--navPad));
    gap: 8px;
    margin-bottom: 8px;

    .sectionTitleRow {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 22px;
      padding-inline: var(--itemPad) 4px;

      .sectionTitle {
        color: var(--uiMuted);
        font-size: 12px;
        font-weight: 550;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }

      .runningFilterChip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 22px;
        padding: 0 9px;
        border: 0;
        border-radius: var(--uiRadiusPill);
        background: transparent;
        color: var(--uiMuted);
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        cursor: pointer;
        transition:
          background-color var(--uiFast) var(--uiEase),
          color var(--uiFast),
          transform var(--uiFast) var(--uiEase);

        // 运行中是真实进行的工作，圆点可以持续呼吸。
        &::before {
          content: "";
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: var(--uiLive);
          animation: navPulse 1.6s ease-in-out infinite;
        }

        &:hover {
          background: var(--rowTint);
          color: var(--uiInk);
        }

        &:active {
          transform: scale(0.97);
        }

        &.active {
          background: color-mix(in srgb, var(--uiLive) 12%, transparent);
          color: var(--uiLive);
          font-weight: 550;
        }
      }
    }

    .projectSearch {
      flex-shrink: 0;

      :deep(.el-input__wrapper) {
        border-radius: var(--ui-radius);
        background: color-mix(in srgb, var(--uiCard) 70%, transparent);
        box-shadow: 0 0 0 1px var(--uiLine) inset;
        transition: background-color var(--uiFast), box-shadow var(--uiFast);

        &:hover {
          box-shadow: 0 0 0 1px var(--uiLineStrong) inset;
        }

        &.is-focus {
          background: var(--uiCard);
          box-shadow: 0 0 0 1px var(--uiLive) inset;
        }
      }
    }

    .projectListScroll {
      flex: 1;
      min-height: 0;
      margin: 0;
      padding: 0;
      padding-inline-end: 2px;
      overflow-y: auto;
      list-style: none;
      scrollbar-width: thin;
      scrollbar-color: var(--uiLine) transparent;
    }

    // 行内只有一处颜色：标题前的状态圆点。文字靠墨色与灰度分层，花费用等宽数字靠行尾。
    .projectRow {
      --dotTone: var(--uiFaint);
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 2px;
      width: 100%;
      // 间距放在按钮外边距上，行收拢到 0 高度时不会残留一截内边距。
      margin-block: 1px;
      padding: 7px var(--itemPad) 8px;
      border: 0;
      border-radius: var(--uiRadiusCard);
      background: transparent;
      color: var(--el-text-color-regular);
      text-align: start;
      cursor: pointer;
      transition:
        background-color var(--uiBase) var(--uiEase),
        box-shadow var(--uiBase) var(--uiEase),
        opacity var(--uiBase),
        transform var(--uiFast) var(--uiEase);

      &:hover:not(:disabled) {
        background: var(--rowTint);
      }

      &:active:not(:disabled) {
        transform: scale(0.985);
      }

      // 列表是滚动容器，焦点环向内收，免得被裁掉。
      &:focus-visible {
        outline-offset: -2px;
      }

      &.active {
        background: var(--uiCard);
        box-shadow: 0 0 0 1px var(--uiLine), var(--uiShadow);

        .rowTop .rowTitle {
          font-weight: 600;
        }
      }

      &:disabled {
        cursor: wait;

        &:not(.loading) {
          opacity: 0.55;
        }
      }

      &.toneRunning { --dotTone: var(--uiLive); }
      &.toneWaiting { --dotTone: var(--uiWarn); }
      &.toneStopped { --dotTone: var(--uiBad); }
      &.toneOk { --dotTone: var(--uiOk); }

      // 墨色放在 rowTop 上让标题继承，打开中的标题加 uiShimmer 时才能改成扫光。
      .rowTop {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        color: var(--uiInk);

        .statusDot {
          flex: none;
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: var(--dotTone);
          transition: background-color var(--uiSlow) var(--uiEase);
        }

        .rowTitle {
          flex: 1 1 auto;
          min-width: 0;
          overflow: hidden;
          font-size: 13px;
          font-weight: 550;
          line-height: 20px;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .runsCountBadge {
          flex: none;
          color: var(--uiFaint);
          font-family: var(--uiMono);
          font-size: 11px;
          font-variant-numeric: tabular-nums;
        }
      }

      &.toneRunning .rowTop .statusDot {
        animation: navPulse 1.6s ease-in-out infinite;
      }

      .rowRunBadge,
      .rowSub {
        padding-inline-start: 14px;
        font-size: 12px;
        line-height: 18px;
      }

      .rowRunBadge {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .rowSub {
        display: flex;
        align-items: baseline;
        gap: 8px;
        min-width: 0;
        color: var(--uiMuted);

        .rowStatus {
          flex: 0 1 auto;
          min-width: 3em;
          max-width: 64%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .rowCost {
          flex: 1 1 0;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          color: var(--uiFaint);
          font-family: var(--uiMono);
          font-size: 11px;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
      }
    }

    // 历次运行挂在选中行下面：一条细线串起时间列，结果靠行尾并按色调着色。
    .pastRunsBox {
      display: grid;
      grid-template-columns: max-content minmax(0, 1fr);
      column-gap: 12px;
      row-gap: 2px;
      margin-block: 4px 6px;
      margin-inline: calc(var(--itemPad) + 2px) 4px;
      padding-block: 2px;
      padding-inline: 11px 0;
      border-inline-start: 1px solid var(--uiLine);
      font-size: 12px;
      line-height: 20px;

      .pastRunsTitle {
        grid-column: 1 / -1;
        display: flex;
        justify-content: space-between;
        color: var(--uiFaint);
        font-size: 11px;
        font-weight: 550;

        .allRunsToggle {
          padding: 0 4px;
          border: 0;
          border-radius: var(--ui-radius);
          background: none;
          color: var(--uiMuted);
          font-size: 11px;
          cursor: pointer;
          transition: color var(--uiFast);

          &:hover { color: var(--uiInk); }
        }
      }

      .pastRunItem {
        display: contents;

        .pastRunTime {
          color: var(--uiMuted);
          font-family: var(--uiMono);
          font-size: 11px;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }

        .pastRunOutcome {
          min-width: 0;
          overflow: hidden;
          color: var(--uiMuted);
          text-align: end;
          text-overflow: ellipsis;
          white-space: nowrap;
          transition: color var(--uiSlow) var(--uiEase);

          &.toneOk { color: var(--uiOk); }
          &.toneWaiting { color: var(--uiWarn); }
          &.toneStopped { color: var(--uiBad); }
          &.toneRunning { color: var(--uiLive); font-weight: 550; }
          &.toneMuted { color: var(--uiMuted); }
        }
      }
    }

    .emptyProjects {
      padding: 20px 8px;
      color: var(--uiFaint);
      font-size: 12px;
      text-align: center;
    }
  }

  // 底部链接收成紧凑的一组：一条细线隔开，行高 32px，文字退为次要灰。
  .secondaryNav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px solid var(--uiLine);
    flex-shrink: 0;

    .navItem {
      color: var(--uiMuted);

      &:hover,
      &.active {
        color: var(--uiInk);
      }
    }
  }

  .navFooter {
    padding-top: 2px;
    flex-shrink: 0;

    :deep(.homeMoreMenu .moreTrigger) { min-height: 32px; }
  }

  // 矮窗口里底部三项并成一行图标（悬停看名字），把高度让给项目列表；「更多」里只有设置，这一行已经有了。
  @media (max-height: 760px) {
    &:not(.collapsed) {
      .secondaryNav {
        flex-direction: row;

        .navItem { flex: 1; justify-content: center; }
        .navItemText { display: none; }
      }

      .navFooter { display: none; }
    }
  }
}

@keyframes navPulse {
  50% { opacity: 0.35; }
}
</style>
