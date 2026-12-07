<template>
  <section class="c2dHomeHub" aria-label="我的作品">
    <div class="hubHeader">
      <div class="hubTitleGroup">
        <h3>我的作品</h3>
      </div>
      <div class="hubActions">
        <el-tooltip v-if="sampleAvailable" content="把随包附带的示例复制成一个新的本地项目再打开（原件不受影响）。复制免费；示例里的付费动作照样先估价、再确认。" placement="bottom" :showArrow="false">
          <el-button
            size="small"
            :type="projects.length ? 'default' : 'success'"
            :class="{ sampleHighlight: !projects.length }"
            :loading="sampleOpening"
            :disabled="openingId !== ''"
            @click="openSampleProject">
            🎞️ 打开示例项目
          </el-button>
        </el-tooltip>
        <el-button
          size="small"
          type="primary"
          :disabled="!workGroups.length"
          :loading="openingId !== ''"
          @click="openC2dProject(workGroups[0]!.rep.projectId)">
          🎬 继续最近的作品
        </el-button>
      </div>
    </div>
    <div v-if="!projects.length && loaded && sampleAvailable" class="sampleCallout">
      还没有任何项目。可以先「打开示例项目」看看一部真实跑完的短片：能看、调机位、返修、对比、退回。
    </div>

    <div class="hubToolbar">
      <el-input
        v-model="searchQuery"
        size="small"
        placeholder="搜索作品名称"
        clearable
        class="searchBox" />
      <div class="filterTabs" role="tablist" aria-label="项目筛选">
        <button
          type="button"
          class="filterPill"
          :class="{ active: filterTab === 'all' }"
          @click="filterTab = 'all'">
          全部 ({{ allGroupCount }})
        </button>
        <button
          type="button"
          class="filterPill"
          :class="{ active: filterTab === 'final' }"
          @click="filterTab = 'final'">
          🎬 已出成片
        </button>
        <button
          v-if="runningGroupCount > 0"
          type="button"
          class="filterPill runningPill"
          :class="{ active: filterTab === 'running' }"
          @click="filterTab = 'running'">
          运行中 ({{ runningGroupCount }})
        </button>
        <button
          v-if="ephemeralCount > 0"
          type="button"
          class="filterPill"
          :class="{ active: showEphemeral }"
          @click="showEphemeral = !showEphemeral">
          临时项目 ({{ ephemeralCount }})
        </button>
      </div>
    </div>

    <div v-if="workGroups.length" class="hubGrid">
      <div
        v-for="group in workGroups"
        :key="group.key"
        class="hubCard"
        :data-project-id="group.rep.projectId"
        @click="openC2dProject(group.rep.projectId)">
        <div class="cardTop">
          <strong class="cardTitle" :title="group.rep.projectId">{{ group.rep.title }}</strong>
        </div>
        <div v-if="runningRunOf(group)" class="runChipRow">
          <!-- The running run may be another run of this work than the one the card opens: the chip opens it. -->
          <button
            type="button"
            class="runChip"
            :title="runningRunOf(group) === group.rep ? undefined : '正在运行的是这部作品的另一次制作，点这里打开它'"
            @click.stop="openC2dProject(runningRunOf(group)!.projectId)">{{ runLabel(runningRunOf(group)!) }}</button>
        </div>
        <div class="cardStatus" :class="{ finalReady: group.rep.hasFinalMp4 }">{{ statusText(group.rep) }}</div>
        <div class="cardMeta">
          <span>{{ group.rep.shotsCount }} 个镜头</span>
          <span v-if="group.rep.lastActivityAt">· 最近活动 {{ activityText(group.rep.lastActivityAt) }}</span>
        </div>
        <div class="cardMeta">
          <span class="costText" :title="spendTitle(group.rep)">{{ spendText(group.rep) }}</span>
        </div>
        <template v-if="group.runs.length > 1">
          <button type="button" class="runsToggle" @click.stop="toggleGroup(group.key)">
            共 {{ group.runs.length }} 次制作 {{ expanded.has(group.key) ? "▴" : "▾" }}
          </button>
          <div v-if="expanded.has(group.key)" class="runList">
            <button
              v-for="run in group.runs"
              :key="run.projectId"
              type="button"
              class="runRow"
              :class="{ current: run.projectId === group.rep.projectId }"
              :title="run.projectId"
              @click.stop="openC2dProject(run.projectId)">
              <span v-if="isRunning(run)" class="runChip small">{{ runLabel(run) }}</span>
              {{ activityText(run.lastActivityAt) || "时间未知" }} · {{ statusText(run) }}<template v-if="run.title !== group.rep.title"> · {{ run.title }}</template>
            </button>
          </div>
        </template>
      </div>
    </div>
    <div v-else class="emptyHub">没有找到匹配的作品</div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElButton, ElInput, ElMessage, ElTooltip } from "element-plus";
import { formatSpent } from "@toonflow/node-shared/c2dCost";
import http from "@/lib/http";
import { useWorkspaceStore } from "@/stores/workspace";

/** Sidecar run state of a project (projects[].runState, also in the projectsChanged event). */
type ProjectRunState = {
  running: boolean;
  startedBy?: "cli" | "studio" | null;
  /** 「命令行运行中 · 02A 资产」 / 「Studio 运行中 · 04 视频」; null while idle. */
  label_zh?: string | null;
  stage_zh?: string | null;
  startedAt?: string | null;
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
  /** Newest of run summary, last ledger record, Studio writes (epoch seconds); the sidecar sorts by it. */
  lastActivityAt?: number | null;
  /** Runs made from the same source text share a key and fold into one work card. */
  workKey?: string | null;
  knownUsd: number;
  cashUsd?: number;
  subscriptionEquivalentUsd?: number;
  subscriptionCount?: number;
  unknownCount?: number;
  /** D7: same shape as graph.project.spend; older sidecars send only the totals above. */
  spend?: { knownUsd: number; unknownCount: number; subscriptionCount: number } | null;
  /** A run (terminal, script or Studio) holds the project now; older sidecars leave it out. */
  runState?: ProjectRunState | null;
};

const router = useRouter();
const workspaceStore = useWorkspaceStore();
const projects = ref<C2dProjectItem[]>([]);
const openingId = ref("");
const searchQuery = ref("");
const filterTab = ref<"all" | "final" | "running">("all");
const samples = ref<Array<{ id: string; available?: boolean }>>([]);
const expanded = ref(new Set<string>());
const showEphemeral = ref(false);
const loaded = ref(false);
const sampleOpening = ref(false);

const ephemeralCount = computed(() => projects.value.filter(p => p.isEphemeral).length);
const baseProjects = computed(() => (showEphemeral.value ? projects.value : projects.value.filter(p => !p.isEphemeral)));
const filteredProjects = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return baseProjects.value.filter(p => {
    if (filterTab.value === "final" && !p.hasFinalMp4) return false;
    if (q && !p.title.toLowerCase().includes(q) && !p.projectId.toLowerCase().includes(q)) return false;
    return true;
  });
});

type WorkGroup = { key: string; rep: C2dProjectItem; runs: C2dProjectItem[] };

// One card per work: runs of the same source text fold together. The sidecar already sorts newest first,
// so groups keep that order; the card shows the newest run with a film, else the newest run.
function groupByWork(list: C2dProjectItem[]): WorkGroup[] {
  const map = new Map<string, WorkGroup>();
  for (const p of list) {
    const key = p.workKey || p.projectId;
    const g = map.get(key);
    if (g) g.runs.push(p);
    else map.set(key, { key, rep: p, runs: [p] });
  }
  for (const g of map.values()) g.rep = g.runs.find(r => r.hasFinalMp4) ?? g.runs[0]!;
  return [...map.values()];
}

const isRunning = (p: C2dProjectItem) => Boolean(p.runState?.running);
/** The run of the work that is running now (the card's own run first), else null. */
const runningRunOf = (group: WorkGroup) => (isRunning(group.rep) ? group.rep : group.runs.find(isRunning) ?? null);
/** The sidecar's 「命令行运行中 · 02A 资产」; 「运行中」 when it sent no readable label. */
function runLabel(p: C2dProjectItem) {
  const label = p.runState?.label_zh;
  return typeof label === "string" && /\p{Script=Han}/u.test(label) ? label : "运行中";
}

// 「运行中」 keeps a whole work card when any of its runs is running.
const workGroups = computed(() => {
  const groups = groupByWork(filteredProjects.value);
  return filterTab.value === "running" ? groups.filter(g => g.runs.some(isRunning)) : groups;
});
const baseGroups = computed(() => groupByWork(baseProjects.value));
const allGroupCount = computed(() => baseGroups.value.length);
const runningGroupCount = computed(() => baseGroups.value.filter(g => g.runs.some(isRunning)).length);
// The pill hides when nothing runs any more; do not leave its (now empty) filter on.
watch(runningGroupCount, (n) => {
  if (!n && filterTab.value === "running") filterTab.value = "all";
});
const sampleAvailable = computed(() => samples.value.some(s => s.available));

function toggleGroup(key: string) {
  const next = new Set(expanded.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expanded.value = next;
}

function statusText(p: C2dProjectItem) {
  // A run going on now says so in its own chip; the last run's failure is old news then.
  const failed = p.status === "failed" && !isRunning(p) ? " · 上次运行失败" : "";
  if (p.hasFinalMp4) return "已出成片" + failed;
  if (p.callsTotal > 0 && p.callsReady > 0) return `视频已拍 ${p.callsReady}/${p.callsTotal} 段` + failed;
  if (p.shotsCount > 0) return "分镜已出，还没拍视频" + failed;
  return "还没有分镜" + failed;
}

function activityText(ts?: number | null) {
  if (!ts) return "";
  const d = new Date(ts * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// The list reloads on events and on returning to the tab; an older answer never replaces a newer one.
let loadSeq = 0;

async function loadProjects() {
  const seq = ++loadSeq;
  const res = await http<{ projects: C2dProjectItem[]; samples?: Array<{ id: string; available?: boolean }> }>({
    method: "GET",
    url: "/api/c2d/projects",
  });
  if (seq !== loadSeq) return;
  projects.value = res.projects || [];
  samples.value = res.samples || [];
  loaded.value = true;
}

// D7 A3: 「已花 $x.xx」 plus 「另有 N 笔未知」; 「尚无费用记录」 instead of $0.00.
function spendText(proj: C2dProjectItem) {
  return formatSpent(proj.spend ?? {
    knownUsd: proj.cashUsd ?? proj.knownUsd,
    unknownCount: proj.unknownCount ?? 0,
    subscriptionCount: proj.subscriptionCount ?? 0,
  });
}

function spendTitle(proj: C2dProjectItem) {
  const subs = proj.spend?.subscriptionCount ?? proj.subscriptionCount ?? 0;
  return subs ? `另有订阅额度 ${subs} 笔，美元费用未知（不是额外实付）` : "";
}

// D7 C6: the bundled sample is copied into a new local project (sample_<name>_<time>) and opened.
async function openSampleProject() {
  if (sampleOpening.value) return;
  sampleOpening.value = true;
  try {
    const res = await http<{ projectId: string; title?: string }>({
      method: "POST",
      url: "/api/c2d/openSample",
      data: {},
      timeout: 180000,
    });
    ElMessage.success(`已复制示例「${res.title || res.projectId}」为新项目，原件不受影响`);
    await loadProjects().catch(() => undefined);
    await openC2dProject(res.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "打开示例项目失败");
  } finally {
    sampleOpening.value = false;
  }
}

async function openC2dProject(projectId: string) {
  if (!projectId || openingId.value) return;
  openingId.value = projectId;
  try {
    const synced = await http<{ workspaceDirectory: string }>({
      method: "POST",
      url: "/api/c2d/syncCanvas",
      data: { projectId, fallback: true },
    });
    await workspaceStore.openProject(synced.workspaceDirectory);
    await router.push("/workspace");
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "打开项目画布失败");
  } finally {
    openingId.value = "";
  }
}

// Live list: a run started from a terminal or a script, or ended, shows up without a manual refresh. The sidecar sends
// projectsChanged (a project's run state changed, or one was added or removed) and projectCreated to a stream without
// projectId; the list reloads 1 s after the last of them. Coming back to the tab reloads too (at most every 10 s).
let homeEvents: EventSource | null = null;
let reloadTimer: ReturnType<typeof setTimeout> | null = null;
let lastReturnReload = 0;
// The browser reconnects a dropped stream by itself, but not one the server refused (502 while the sidecar
// restarts): that one is opened again after 5 s.
let eventsRetryTimer: ReturnType<typeof setTimeout> | null = null;

function clearEventsRetry() {
  if (eventsRetryTimer) clearTimeout(eventsRetryTimer);
  eventsRetryTimer = null;
}

function scheduleReload() {
  if (reloadTimer) clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => {
    reloadTimer = null;
    void loadProjects().catch(() => undefined);
  }, 1000);
}

// The chip follows the event at once; the reload that follows brings the rest of the card.
function patchRunState(projectId: string, runState: ProjectRunState | null) {
  const i = projects.value.findIndex(p => p.projectId === projectId);
  if (i < 0) return;
  const next = [...projects.value];
  next[i] = { ...next[i]!, runState };
  projects.value = next;
}

function connectHomeEvents(reconnect = false) {
  homeEvents?.close();
  clearEventsRetry();
  // After a reconnect of our own the first `ready` catches up too.
  let connectedBefore = reconnect;
  const es = new EventSource("/api/c2d/events");
  es.onerror = () => {
    if (es.readyState !== EventSource.CLOSED || homeEvents !== es) return;
    clearEventsRetry();
    eventsRetryTimer = setTimeout(() => {
      eventsRetryTimer = null;
      if (homeEvents === es) connectHomeEvents(true);
    }, 5000);
  };
  es.onmessage = (ev) => {
    let msg: { type?: string; projectId?: string | null; reason?: string; runState?: ProjectRunState | null };
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.type === "ready") {
      // The browser reconnects a dropped stream by itself; what changed during the gap was not announced.
      if (connectedBefore) scheduleReload();
      connectedBefore = true;
    } else if (msg.type === "projectsChanged" || msg.type === "projectCreated") {
      if (msg.type === "projectsChanged" && msg.reason === "runState" && msg.projectId) patchRunState(msg.projectId, msg.runState ?? null);
      scheduleReload();
    }
  };
  homeEvents = es;
}

function reloadOnReturn() {
  if (document.visibilityState === "hidden") return;
  const now = Date.now();
  if (now - lastReturnReload < 10000) return;
  lastReturnReload = now;
  void loadProjects().catch(() => undefined);
}

onMounted(() => {
  lastReturnReload = Date.now();
  void loadProjects().catch(() => undefined);
  connectHomeEvents();
  window.addEventListener("focus", reloadOnReturn);
  document.addEventListener("visibilitychange", reloadOnReturn);
});

onUnmounted(() => {
  homeEvents?.close();
  homeEvents = null;
  clearEventsRetry();
  if (reloadTimer) clearTimeout(reloadTimer);
  reloadTimer = null;
  window.removeEventListener("focus", reloadOnReturn);
  document.removeEventListener("visibilitychange", reloadOnReturn);
});
</script>

<style lang="scss" scoped>
.c2dHomeHub {
  margin-bottom: 20px;
  padding: 18px 20px;
  border-radius: 14px;
  border: 1px solid var(--el-border-color-light);
  background: var(--el-bg-color-overlay);
  display: flex;
  flex-direction: column;
  gap: 14px;

  .hubHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;

    .hubTitleGroup {
      display: flex;
      align-items: center;
      gap: 10px;

      h3 {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
      }
    }

    .hubActions {
      display: flex;
      align-items: center;
      gap: 8px;

      .sampleHighlight {
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--el-color-success) 30%, transparent);
      }
    }
  }

  .sampleCallout {
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px dashed var(--el-color-success);
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .hubToolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;

    .searchBox {
      width: 260px;
    }

    .filterTabs {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;

      .filterPill {
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--el-border-color);
        background: var(--el-fill-color-blank);
        color: var(--el-text-color-regular);
        font-size: 12px;
        cursor: pointer;

        &.active {
          border-color: var(--el-color-primary);
          background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
          color: var(--el-color-primary);
          font-weight: 600;
        }

        &.runningPill {
          border-color: var(--el-color-warning);
          color: var(--el-color-warning-dark-2);

          &.active {
            background: color-mix(in srgb, var(--el-color-warning) 14%, transparent);
          }
        }
      }
    }
  }

  // Orange 「命令行运行中 · 02A 资产」 chip: on the work card and on its run rows.
  .runChipRow {
    display: flex;
    min-width: 0;
  }

  .runChip {
    display: inline-block;
    max-width: 100%;
    padding: 1px 7px;
    border: 0;
    border-radius: 999px;
    background: var(--el-color-warning);
    color: #fff;
    font-size: 11px;
    line-height: 1.6;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: middle;
    cursor: pointer;

    &.small {
      margin-right: 4px;
      padding: 0 5px;
      font-size: 10px;
    }
  }

  .hubGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 10px;

    .hubCard {
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid var(--el-border-color-lighter);
      background: var(--el-fill-color-lighter);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 5px;
      transition: border-color 0.15s ease, transform 0.12s ease;

      &:hover {
        border-color: var(--el-color-primary);
        transform: translateY(-1px);
      }

      .cardTop {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        font-size: 13px;

        .cardTitle {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }

      .cardStatus {
        font-size: 12px;
        color: var(--el-text-color-regular);

        &.finalReady {
          color: var(--el-color-success);
          font-weight: 600;
        }
      }

      .runsToggle {
        align-self: flex-start;
        padding: 0;
        border: none;
        background: none;
        font-size: 11px;
        color: var(--el-color-primary);
        cursor: pointer;
      }

      .runList {
        display: flex;
        flex-direction: column;
        gap: 2px;

        .runRow {
          text-align: left;
          padding: 3px 6px;
          border: none;
          border-radius: 4px;
          background: var(--el-fill-color-blank);
          font-size: 11px;
          color: var(--el-text-color-regular);
          cursor: pointer;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;

          &:hover { color: var(--el-color-primary); }
          &.current { font-weight: 600; }
        }
      }

      .cardMeta {
        font-size: 11px;
        color: var(--el-text-color-secondary);
        display: flex;
        flex-wrap: wrap;
        gap: 4px;

        .costText {
          color: var(--el-color-warning);
        }
      }
    }
  }

  .emptyHub {
    padding: 24px;
    text-align: center;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }
}
</style>
