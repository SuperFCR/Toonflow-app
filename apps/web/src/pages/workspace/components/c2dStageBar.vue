<template>
  <header class="c2dStageBar" role="region" aria-label="Code2Verse 阶段与项目控制栏">
    <div class="leftCluster">
      <span class="brandBadge">C2D</span>
      <el-select
        :modelValue="activeProjectId"
        placeholder="选择统一纳管项目"
        size="small"
        filterable
        class="projectSelect"
        @change="switchProject">
        <el-option
          v-for="item in visibleProjects"
          :key="item.projectId"
          :label="`${item.title} [${item.sourceBadge}]`"
          :value="item.projectId" />
      </el-select>
      <el-button size="small" type="primary" @click="createVisible = true">+ 剧本</el-button>
    </div>

    <div class="stagesCluster">
      <button
        v-for="st in stages"
        :key="st.id"
        type="button"
        class="stagePill"
        :class="[st.status, { active: activeStageId === st.id }]"
        title="点击聚焦定位到该阶段泳道（不会重跑覆盖产物）"
        @click="navigateStage(st.id)">
        <span class="dot" />
        <span>{{ compactStageLabel(st.id) }}</span>
      </button>

      <template v-if="canvasFilter.totalBeatsCount > 0">
        <el-select
          :modelValue="canvasFilter.sceneFilter"
          size="small"
          class="sceneSelect"
          @change="changeSceneFilter">
          <el-option :label="`全部 (${canvasFilter.totalBeatsCount}镜)`" value="ALL" />
          <el-option
            v-for="sc in canvasFilter.availableScenes"
            :key="sc"
            :label="`场次 ${sc}`"
            :value="sc" />
        </el-select>
        <div v-if="canvasFilter.totalPages > 1" class="pagerGroup">
          <el-button
            size="small"
            text
            :disabled="canvasFilter.shotPage <= 1 || busy"
            aria-label="上一页分镜"
            @click="changeShotPage(canvasFilter.shotPage - 1)">‹</el-button>
          <span class="pageText">{{ canvasFilter.shotPage }}/{{ canvasFilter.totalPages }}</span>
          <el-button
            size="small"
            text
            :disabled="canvasFilter.shotPage >= canvasFilter.totalPages || busy"
            aria-label="下一页分镜"
            @click="changeShotPage(canvasFilter.shotPage + 1)">›</el-button>
        </div>
        <el-button
          size="small"
          plain
          title="打开 Stage 02B/03 分镜 Animatic 连续播放器"
          @click="openAnimatic()">▶ 预演</el-button>
      </template>

      <el-button
        v-if="pausedAt02a"
        size="small"
        type="warning"
        :loading="busy"
        @click="release02aGate">✅ 放行02A</el-button>
    </div>

    <div class="rightCluster">
      <el-tag v-if="runningJobTitle" size="small" type="primary" effect="dark">
        ⏳ {{ runningJobTitle }} ({{ runningJobPct }}%)
      </el-tag>

      <div class="modeToggle" role="group" aria-label="运行计费模式">
        <button
          type="button"
          class="modeBtn"
          :class="{ active: execMode === 'dry' }"
          @click="changeExecMode('dry')">Offline Mode</button>
        <button
          type="button"
          class="modeBtn live"
          :class="{ active: execMode === 'live' }"
          @click="changeExecMode('live')">Live</button>
      </div>

      <el-dropdown trigger="click" @command="handleRunCommand">
        <el-button size="small" type="success" plain :loading="busy">⚡ 运行 ▾</el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="01">运行 Stage 01 剧本建档</el-dropdown-item>
            <el-dropdown-item command="02A">运行 Stage 02A 资产补齐</el-dropdown-item>
            <el-dropdown-item v-if="pausedAt02a" command="APPROVE_02A">✅ 放行 02A 门禁</el-dropdown-item>
            <el-dropdown-item command="02B">运行 Stage 02B 导演分镜</el-dropdown-item>
            <el-dropdown-item command="03">运行 Stage 03 空间与预演帧</el-dropdown-item>
            <el-dropdown-item command="04">运行 Stage 04 视频 Rollout</el-dropdown-item>
            <el-dropdown-item command="05">05 导出成片</el-dropdown-item>
            <el-dropdown-item divided command="ALL">运行全流程 (ALL)</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>

      <el-tooltip content="现金与订阅 API 列表等效价分列；订阅等效金额不是额外实付" placement="bottom" :showArrow="false">
        <span class="ledgerBadge">
          现金 ${{ ledger.cashUsd.toFixed(2) }} · 订阅等效 ${{ ledger.subscriptionEquivalentUsd.toFixed(2) }} · 演{{ ledger.dryPreviewCount }}
        </span>
      </el-tooltip>

      <el-button size="small" text title="重置为整齐多列泳道布局并全览适应" :loading="busy" @click="resetCanvasLayout">⟳ 重排</el-button>
      <el-button
        size="small"
        :type="agentVisible ? 'primary' : 'default'"
        plain
        @click="agentVisible = !agentVisible">🤖 助手</el-button>
    </div>
  </header>

  <el-dialog v-model="createVisible" title="新建 Code2Verse 剧本画布项目（支持三通道自动识别）" width="620px" appendToBody>
    <div class="createForm">
      <div class="formRow">
        <span>项目标题</span>
        <el-input v-model="newForm.title" placeholder="例如：雨夜追缉第一集" />
      </div>
      <div class="formRow">
        <span>画幅比例</span>
        <el-select v-model="newForm.aspectRatio" style="width: 140px">
          <el-option label="16:9 横屏电影" value="16:9" />
          <el-option label="9:16 竖屏短剧" value="9:16" />
        </el-select>
        <span>跑完 01 后停在 02A 审卡 (`--pause-at-02a`)</span>
        <el-switch v-model="newForm.pauseAt02a" />
      </div>
      <div class="uploadRow">
        <input ref="scriptFileRef" type="file" accept=".txt,.md,.json" class="hiddenInput" @change="loadScriptFile" />
        <el-button size="small" @click="scriptFileRef?.click()">📄 从本地上传剧本文件 (.txt / .md)</el-button>
      </div>
      <el-input
        v-model="newForm.scriptText"
        type="textarea"
        :rows="10"
        placeholder="直接粘贴一句话创意 (Ch1) / 小说章节 (Ch2) / 成品剧本 (Ch3，原台词 100% 逐字守恒，自动过滤 时间/地点/人物 抬头)" />
    </div>
    <template #footer>
      <el-button @click="createVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="submitCreate">创建项目并生成画布</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="animaticVisible" title="🎬 Stage 02B / 03 分镜 Animatic 连续播放器 ($0)" width="740px" appendToBody @closed="stopAnimaticTimer">
    <div v-if="currentAnimaticBeat" class="animaticBody">
      <div class="animaticStage">
        <video
          v-if="animaticMedia?.kind === 'video'"
          ref="animaticVideo"
          :src="animaticMedia.url"
          controls
          preload="metadata"
          class="animaticImg"
          @error="onAnimaticVideoError" />
        <img
          v-else-if="animaticMedia?.kind === 'image'"
          :src="animaticMedia.url"
          :alt="currentAnimaticBeat.shotId"
          class="animaticImg" />
        <img v-else-if="animaticPlateUrl" :src="animaticPlateUrl" :alt="wbTerm('plate')" class="animaticImg plate" />
        <div v-else class="animaticSlate">
          <div class="slateTop">
            <span class="badge">{{ currentAnimaticBeat.shotId }}</span>
            <span class="badge">{{ currentAnimaticBeat.sceneId }}</span>
            <span class="badge">{{ currentAnimaticBeat.shotSize }} · {{ currentAnimaticBeat.cameraMotion }}</span>
            <span class="badge">{{ currentAnimaticBeat.controlLevel }}</span>
            <span v-if="currentAnimaticBeat.cameraYawDeg" class="badge">Yaw {{ currentAnimaticBeat.cameraYawDeg }}°</span>
          </div>
          <p class="slateGoal">{{ currentAnimaticBeat.goal }}</p>
        </div>
        <div class="animaticHud">
          <div class="hudRow">
            <span>#{{ animaticIdx + 1 }}/{{ beats02b.length }} · {{ currentAnimaticBeat.shotId }}</span>
            <span>{{ currentAnimaticBeat.shotSize }} · {{ currentAnimaticBeat.cameraMotion }} · {{ currentAnimaticBeat.durationSec }}s</span>
            <span v-if="currentAnimaticBeat.audioHandleSec > 0" class="lcutChip">L-cut +{{ currentAnimaticBeat.audioHandleSec }}s</span>
          </div>
          <div v-if="animaticWb" class="hudRow">
            <span v-if="animaticWb.renderer">{{ rendererLabel(animaticWb.renderer) }}</span>
            <span v-if="animaticPrimitives" class="hudPrims" :title="animaticPrimitives">{{ animaticPrimitives }}</span>
            <span v-if="animaticIssues.error" class="hudError">{{ severityLabel("error") }} {{ animaticIssues.error }}</span>
            <span v-if="animaticIssues.warn" class="hudWarn">{{ severityLabel("warn") }} {{ animaticIssues.warn }}</span>
            <span v-if="animaticNotice" class="hudWarn">{{ notRenderedLabel(animaticNotice) }}</span>
          </div>
        </div>
      </div>
      <div class="animaticControls">
        <el-button size="small" :disabled="animaticIdx <= 0" @click="stepAnimatic(-1)">◀ 上一镜</el-button>
        <el-button size="small" type="primary" @click="toggleAnimaticPlay">{{ animaticPlaying ? "⏸ 暂停" : "▶ 连播" }}</el-button>
        <el-button size="small" :disabled="animaticIdx >= beats02b.length - 1" @click="stepAnimatic(1)">下一镜 ▶</el-button>
        <span class="animaticGoalInline">{{ currentAnimaticBeat.goal }}</span>
      </div>
      <div class="animaticStrip">
        <button
          v-for="(b, idx) in beats02b"
          :key="b.shotId"
          type="button"
          class="stripChip"
          :class="{ current: idx === animaticIdx }"
          @click="selectAnimaticIdx(idx)">
          <span>{{ b.shotId }}</span>
          <small>{{ b.durationSec }}s</small>
        </button>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, reactive, ref, useTemplateRef, watch } from "vue";
import http from "@/lib/http";
import { getC2dExecutionMode, onC2dExecutionModeChange, setC2dExecutionMode, type C2dExecutionMode } from "@toonflow/node-shared/c2dClient";
import {
  countIssues,
  formatPrimitives,
  notRenderedLabel,
  rendererLabel,
  resolveBeatMedia,
  severityLabel,
  wbTerm,
  whiteboxNotice,
  type BeatMediaFields,
} from "@toonflow/node-shared/c2dWhitebox";
import { useVideoSegment } from "@toonflow/node-shared/useVideoSegment";
import { useWorkspaceStore } from "@/stores/workspace";
import {
  ElButton,
  ElDialog,
  ElDropdown,
  ElDropdownItem,
  ElDropdownMenu,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTag,
  ElTooltip,
} from "element-plus";

type ProjectSummary = {
  projectId: string;
  title: string;
  sourceBadge: string;
  isEphemeral?: boolean;
};

type StageItem = {
  id: string;
  label: string;
  status: string;
};

type BeatSummary = BeatMediaFields & {
  shotId: string;
  sceneId: string;
  shotSize: string;
  cameraMotion: string;
  cameraYawDeg: number;
  durationSec: number;
  audioHandleSec: number;
  controlLevel: string;
  goal: string;
};

type CanvasFilter = {
  sceneFilter: string;
  shotPage: number;
  shotPageSize: number;
  totalPages: number;
  visibleBeatsCount: number;
  totalBeatsCount: number;
  availableScenes: string[];
};

type SyncResponse = {
  projectId: string;
  workspaceDirectory: string;
  canvasFileName: string;
  revision: string;
  fellBackFrom?: string;
  graph: {
    project: { pausedAt02a: boolean };
    stages: StageItem[];
    ledger: { knownUsd: number; cashUsd?: number; subscriptionEquivalentUsd?: number; subscriptionCount: number; dryPreviewCount: number };
    canvasFilter?: CanvasFilter;
    beats02b?: BeatSummary[];
    toonflowCanvas?: { nodes?: unknown[]; edges?: unknown[] };
  };
};

const agentVisible = defineModel<boolean>("agentVisible", { default: false });

const props = defineProps<{
  activateCanvas?: (fileName: string) => Promise<void>;
  applyExternalCanvas?: (payload?: { nodes?: unknown[]; edges?: unknown[]; resetPositions?: boolean }) => void;
  focusStage?: (stageId: string) => void;
}>();

const workspaceStore = useWorkspaceStore();
const projects = ref<ProjectSummary[]>([]);
const visibleProjects = computed(() => {
  const dir = workspaceStore.project?.directory || "";
  const tail = dir.split(/[\\/]/).filter(Boolean).at(-1) || "";
  const persist = projects.value.filter(p => !p.isEphemeral || p.projectId === tail);
  return persist.length ? persist : projects.value;
});
const stages = ref<StageItem[]>([
  { id: "01", label: "01 剧本", status: "pending" },
  { id: "02A", label: "02A 资产", status: "pending" },
  { id: "02B", label: "02B 分镜", status: "pending" },
  { id: "03", label: "03 空间", status: "pending" },
  { id: "04", label: "04 Rollout", status: "pending" },
  { id: "05", label: "05 终剪", status: "pending" },
]);
const activeStageId = ref("02A");
const pausedAt02a = ref(false);
const ledger = reactive({ knownUsd: 0, cashUsd: 0, subscriptionEquivalentUsd: 0, subscriptionCount: 0, dryPreviewCount: 0 });
const canvasFilter = reactive<CanvasFilter>({
  sceneFilter: "ALL",
  shotPage: 1,
  shotPageSize: 30,
  totalPages: 1,
  visibleBeatsCount: 0,
  totalBeatsCount: 0,
  availableScenes: [],
});
const beats02b = ref<BeatSummary[]>([]);
const busy = ref(false);
const createVisible = ref(false);
const scriptFileRef = ref<HTMLInputElement>();
const runningJobTitle = ref("");
const runningJobPct = ref(0);
const execMode = ref<C2dExecutionMode>(getC2dExecutionMode());

const animaticVisible = ref(false);
const animaticIdx = ref(0);
const animaticPlaying = ref(false);
let animaticTimer: ReturnType<typeof setTimeout> | null = null;
const currentAnimaticBeat = computed(() => beats02b.value[animaticIdx.value] ?? null);
const animaticMedia = computed(() => (currentAnimaticBeat.value ? resolveBeatMedia(currentAnimaticBeat.value) : null));
const animaticPlateUrl = computed(() => (animaticMedia.value?.kind === "none" ? animaticMedia.value.plateUrl : null));
const animaticWb = computed(() => currentAnimaticBeat.value?.whitebox ?? null);
const animaticPrimitives = computed(() => formatPrimitives(animaticWb.value?.camera?.primitives));
const animaticIssues = computed(() => countIssues(animaticWb.value?.issues));
const animaticNotice = computed(() => whiteboxNotice(animaticWb.value));
const animaticVideoEl = useTemplateRef<HTMLVideoElement>("animaticVideo");
useVideoSegment(animaticVideoEl, () => (animaticMedia.value?.kind === "video" ? animaticMedia.value.segment : null), {
  onEnd: advanceAnimatic,
});

const newForm = reactive({
  title: "",
  aspectRatio: "16:9",
  pauseAt02a: true,
  scriptText: "",
});

const activeProjectId = computed(() => {
  const dir = workspaceStore.project?.directory || "";
  const tail = dir.split(/[\\/]/).filter(Boolean).at(-1) || "";
  return projects.value.some(p => p.projectId === tail) ? tail : (visibleProjects.value[0]?.projectId || "");
});

let eventSource: EventSource | null = null;
let jobPollTimer: ReturnType<typeof setInterval> | null = null;
let stopModeListen: (() => void) | null = null;

function compactStageLabel(id: string) {
  const names: Record<string, string> = {
    "01": "01 剧本",
    "02A": "02A 资产",
    "02B": "02B 分镜",
    "03": "03 空间",
    "04": "04 视频",
    "05": "05 终剪",
  };
  return names[id] || id;
}

function navigateStage(stageId: string) {
  activeStageId.value = stageId;
  props.focusStage?.(stageId);
}

async function changeExecMode(mode: C2dExecutionMode) {
  const prev = execMode.value;
  try {
    const confirmed = await setC2dExecutionMode(mode);
    execMode.value = confirmed;
  } catch (err) {
    execMode.value = prev;
    ElMessage.error(err instanceof Error ? err.message : "切换运行模式失败");
  }
}

function watchActiveJobsUntilSettled(projectId: string) {
  if (jobPollTimer || !projectId) return;
  let idleTicks = 0;
  jobPollTimer = setInterval(async () => {
    try {
      const data = await http<{ jobs: { jobId: string; status: string; title?: string; progress?: number; error?: string }[] }>({
        method: "GET",
        url: "/api/c2d/jobs",
        params: { projectId },
      });
      const active = (data.jobs || []).find(j => j.status === "queued" || j.status === "running");
      if (active) {
        idleTicks = 0;
        runningJobTitle.value = active.title || "运行中";
        runningJobPct.value = active.progress ?? 10;
      } else {
        idleTicks++;
        if (runningJobTitle.value || idleTicks === 1) {
          runningJobTitle.value = "";
          await refreshCurrentGraph(projectId, true);
        }
        if (idleTicks >= 2 && jobPollTimer) {
          clearInterval(jobPollTimer);
          jobPollTimer = null;
        }
      }
    } catch {
      if (jobPollTimer) {
        clearInterval(jobPollTimer);
        jobPollTimer = null;
      }
    }
  }, 550);
}

function applyGraphSummary(graph: SyncResponse["graph"]) {
  stages.value = graph.stages || stages.value;
  pausedAt02a.value = !!graph.project?.pausedAt02a;
  ledger.knownUsd = graph.ledger?.knownUsd ?? 0;
  ledger.cashUsd = graph.ledger?.cashUsd ?? ledger.knownUsd;
  ledger.subscriptionEquivalentUsd = graph.ledger?.subscriptionEquivalentUsd ?? 0;
  ledger.subscriptionCount = graph.ledger?.subscriptionCount ?? 0;
  ledger.dryPreviewCount = graph.ledger?.dryPreviewCount ?? 0;
  beats02b.value = graph.beats02b || [];
  if (graph.canvasFilter) {
    canvasFilter.sceneFilter = graph.canvasFilter.sceneFilter;
    canvasFilter.shotPage = graph.canvasFilter.shotPage;
    canvasFilter.shotPageSize = graph.canvasFilter.shotPageSize;
    canvasFilter.totalPages = graph.canvasFilter.totalPages;
    canvasFilter.visibleBeatsCount = graph.canvasFilter.visibleBeatsCount;
    canvasFilter.totalBeatsCount = graph.canvasFilter.totalBeatsCount;
    canvasFilter.availableScenes = graph.canvasFilter.availableScenes || [];
  }
}

async function loadProjectList() {
  const data = await http<{ projects: ProjectSummary[]; defaultProjectId?: string }>({
    method: "GET",
    url: "/api/c2d/projects",
  });
  projects.value = data.projects || [];
  const currentTail = (workspaceStore.project?.directory || "").split(/[\\/]/).filter(Boolean).at(-1) || "";
  const currentValid = Boolean(currentTail && projects.value.some(p => p.projectId === currentTail));
  if ((!workspaceStore.project || !currentValid) && data.defaultProjectId) {
    await switchProject(data.defaultProjectId);
  } else if (activeProjectId.value) {
    await refreshCurrentGraph(activeProjectId.value, false);
  }
}

async function refreshCurrentGraph(projectId: string, reloadCanvasFile = true, resetPositions = false) {
  if (!projectId) return;
  const synced = await http<SyncResponse>({
    method: "POST",
    url: "/api/c2d/syncCanvas",
    data: {
      projectId,
      sceneFilter: canvasFilter.sceneFilter,
      shotPage: canvasFilter.shotPage,
      shotPageSize: canvasFilter.shotPageSize,
      resetLayout: resetPositions,
      fallback: true,
    },
  });
  applyGraphSummary(synced.graph);
  if (synced.workspaceDirectory && workspaceStore.project?.directory !== synced.workspaceDirectory) {
    await workspaceStore.openProject(synced.workspaceDirectory);
  }
  if (reloadCanvasFile && props.activateCanvas) {
    await props.activateCanvas(synced.canvasFileName).catch(() => undefined);
  }
  props.applyExternalCanvas?.({
    ...(synced.graph.toonflowCanvas ?? {}),
    resetPositions,
  });
}

async function switchProject(projectId: string) {
  if (!projectId) return;
  busy.value = true;
  try {
    canvasFilter.sceneFilter = "ALL";
    canvasFilter.shotPage = 1;
    const synced = await http<SyncResponse>({
      method: "POST",
      url: "/api/c2d/syncCanvas",
      data: { projectId, fallback: true },
    });
    applyGraphSummary(synced.graph);
    await workspaceStore.openProject(synced.workspaceDirectory);
    if (props.activateCanvas) {
      await props.activateCanvas(synced.canvasFileName).catch(() => undefined);
    }
    props.applyExternalCanvas?.({
      ...(synced.graph.toonflowCanvas ?? {}),
      resetPositions: true,
    });
    connectEvents(synced.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "切换项目失败");
  } finally {
    busy.value = false;
  }
}

async function changeSceneFilter(scene: string) {
  const pid = activeProjectId.value;
  if (!pid) return;
  canvasFilter.sceneFilter = scene || "ALL";
  canvasFilter.shotPage = 1;
  busy.value = true;
  try {
    await refreshCurrentGraph(pid, false, true);
    props.focusStage?.("02B");
  } finally {
    busy.value = false;
  }
}

async function changeShotPage(page: number) {
  const pid = activeProjectId.value;
  if (!pid) return;
  canvasFilter.shotPage = Math.max(1, Math.min(page, canvasFilter.totalPages));
  busy.value = true;
  try {
    await refreshCurrentGraph(pid, false, true);
    props.focusStage?.("02B");
  } finally {
    busy.value = false;
  }
}

async function resetCanvasLayout() {
  const pid = activeProjectId.value;
  if (!pid) return;
  busy.value = true;
  try {
    await refreshCurrentGraph(pid, false, true);
    props.focusStage?.("ALL");
    ElMessage.success("画布已重置为紧凑多列泳道布局");
  } finally {
    busy.value = false;
  }
}

function connectEvents(projectId: string) {
  eventSource?.close();
  eventSource = null;
  if (!projectId) return;
  const es = new EventSource(`/api/c2d/events?projectId=${encodeURIComponent(projectId)}`);
  es.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data) as {
        type?: string;
        job?: { title?: string; progress?: number; status?: string; error?: string };
      };
      if (msg.type === "jobUpdate" && msg.job) {
        runningJobTitle.value = msg.job.title || "运行中";
        runningJobPct.value = msg.job.progress ?? 0;
      } else if (msg.type === "jobDone") {
        runningJobTitle.value = "";
        void refreshCurrentGraph(projectId, true);
      } else if (msg.type === "jobError" && msg.job) {
        runningJobTitle.value = "";
        ElMessage.error(msg.job.error || "后台任务失败");
      } else if (msg.type === "graphChanged") {
        void refreshCurrentGraph(projectId, true);
      }
    } catch {
      // ignore heartbeat parse
    }
  };
  eventSource = es;
}

async function handleRunCommand(cmd: string) {
  if (cmd === "APPROVE_02A") {
    await release02aGate();
    return;
  }
  await triggerStage(cmd);
}

async function triggerStage(stageId: string) {
  const pid = activeProjectId.value;
  if (!pid) return;
  const existingDone = stages.value.some(s => s.id === stageId && s.status === "done");
  const modeLabel = execMode.value === "live" ? "Live 真实生成（将计费）" : "Offline Mode（离线占位：不调用 AI，也不调用任何付费接口）";
  if (existingDone || execMode.value === "live" || stageId === "ALL") {
    // Stage 05 only re-exports the film from the current takes and cut points: no AI, no re-edit, no cost.
    const exportOnly = stageId === "05";
    const allNote = stageId === "ALL" ? "（其中第 05 步只按当前选片导出成片，不调用 AI、不计费。）" : "";
    const confirmed = await ElMessageBox.confirm(
      exportOnly
        ? "将按当前选片和切点导出成片，并替换当前成片；不调用 AI、不重新剪辑、不花钱。导出后需要重新做质检终审。"
        : existingDone
          ? `阶段 ${stageId} 已有生成产物（系统将在改写前自动备份到 .studio_backups/）。确定以【${modeLabel}】重跑阶段 ${stageId}？${allNote}`
          : `即将以【${modeLabel}】执行阶段 ${stageId}。是否确认继续？${allNote}`,
      exportOnly ? "确认导出成片" : `确认运行阶段 ${stageId}`,
      {
        type: execMode.value === "live" || existingDone ? "warning" : "info",
        confirmButtonText: "确认执行",
        cancelButtonText: "取消",
      },
    ).then(() => true, () => false);
    if (!confirmed) return;
  }

  busy.value = true;
  try {
    await http({
      method: "POST",
      url: "/api/c2d/runStage",
      data: {
        projectId: pid,
        stage: stageId,
        executionMode: execMode.value,
        forceOverwrite: existingDone,
      },
    });
    watchActiveJobsUntilSettled(pid);
    ElMessage.success(`已启动阶段 ${stageId} (${modeLabel})`);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "启动阶段失败");
  } finally {
    busy.value = false;
  }
}

async function release02aGate() {
  const pid = activeProjectId.value;
  if (!pid) return;
  busy.value = true;
  try {
    await http({
      method: "POST",
      url: "/api/c2d/approve02a",
      data: { projectId: pid },
    });
    pausedAt02a.value = false;
    ElMessage.success("02A 已放行，现在可以运行 02B / 03 / 04 / 05");
    await refreshCurrentGraph(pid, false);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "放行失败");
  } finally {
    busy.value = false;
  }
}

function clearAnimaticTimer() {
  if (animaticTimer) {
    clearTimeout(animaticTimer);
    animaticTimer = null;
  }
}

function stopAnimaticTimer() {
  animaticPlaying.value = false;
  clearAnimaticTimer();
  animaticVideoEl.value?.pause();
}

// Stills and slates have no end of their own, so they are held for about their duration.
function scheduleNextAnimatic() {
  clearAnimaticTimer();
  if (!animaticPlaying.value || !currentAnimaticBeat.value) return;
  const ms = Math.max(900, Math.min(4500, Math.round((currentAnimaticBeat.value.durationSec || 2.5) * 650)));
  animaticTimer = setTimeout(() => {
    animaticTimer = null;
    advanceAnimatic();
  }, ms);
}

function advanceAnimatic() {
  if (!animaticPlaying.value) return;
  clearAnimaticTimer();
  if (animaticIdx.value < beats02b.value.length - 1) {
    animaticIdx.value += 1;
    void playCurrentAnimatic();
  } else {
    animaticPlaying.value = false;
  }
}

// A video advances when its segment ends (useVideoSegment onEnd); if it cannot start, fall back to the timer.
async function playCurrentAnimatic() {
  if (animaticMedia.value?.kind !== "video") {
    scheduleNextAnimatic();
    return;
  }
  const idx = animaticIdx.value;
  await nextTick();
  if (!animaticPlaying.value || animaticIdx.value !== idx) return;
  const el = animaticVideoEl.value;
  if (!el) {
    scheduleNextAnimatic();
    return;
  }
  el.play().catch(() => {
    if (animaticPlaying.value && animaticIdx.value === idx) scheduleNextAnimatic();
  });
}

function onAnimaticVideoError() {
  if (animaticPlaying.value) scheduleNextAnimatic();
}

function openAnimatic(shotId?: string) {
  if (!beats02b.value.length) return;
  stopAnimaticTimer();
  if (shotId) {
    const found = beats02b.value.findIndex(b => b.shotId === shotId);
    animaticIdx.value = found >= 0 ? found : 0;
  } else {
    animaticIdx.value = 0;
  }
  animaticVisible.value = true;
}

function toggleAnimaticPlay() {
  if (animaticPlaying.value) {
    stopAnimaticTimer();
  } else {
    if (animaticIdx.value >= beats02b.value.length - 1) animaticIdx.value = 0;
    animaticPlaying.value = true;
    void playCurrentAnimatic();
  }
}

function stepAnimatic(delta: number) {
  stopAnimaticTimer();
  animaticIdx.value = Math.max(0, Math.min(beats02b.value.length - 1, animaticIdx.value + delta));
}

function selectAnimaticIdx(idx: number) {
  stopAnimaticTimer();
  animaticIdx.value = idx;
}

async function loadScriptFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  newForm.scriptText = await file.text();
  if (!newForm.title) newForm.title = file.name.replace(/\.[^.]+$/, "");
}

async function submitCreate() {
  if (!newForm.scriptText.trim()) {
    ElMessage.warning("请先输入或上传剧本内容");
    return;
  }
  busy.value = true;
  try {
    const res = await http<{ projectId: string }>({
      method: "POST",
      url: "/api/c2d/createProject",
      data: {
        title: newForm.title || "新建短剧项目",
        scriptText: newForm.scriptText,
        aspectRatio: newForm.aspectRatio,
        pauseAt02a: newForm.pauseAt02a,
      },
    });
    createVisible.value = false;
    newForm.scriptText = "";
    await loadProjectList();
    await switchProject(res.projectId);
    ElMessage.success("新项目已创建并生成画布");
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "创建失败");
  } finally {
    busy.value = false;
  }
}

function handleCustomRefresh(ev: Event) {
  const pid = (ev as CustomEvent<{ projectId?: string }>).detail?.projectId || activeProjectId.value;
  if (pid) {
    void refreshCurrentGraph(pid, true);
    watchActiveJobsUntilSettled(pid);
  }
}

function handleOpenAnimaticEvent(ev: Event) {
  const shotId = (ev as CustomEvent<{ shotId?: string }>).detail?.shotId;
  openAnimatic(shotId);
}

watch(activeProjectId, (pid) => {
  if (pid) connectEvents(pid);
});

onMounted(() => {
  window.addEventListener("c2dRefresh", handleCustomRefresh);
  window.addEventListener("c2dOpenAnimatic", handleOpenAnimaticEvent);
  stopModeListen = onC2dExecutionModeChange((mode) => {
    execMode.value = mode;
  });
  void setC2dExecutionMode(execMode.value)
    .then((confirmed) => {
      execMode.value = confirmed;
    })
    .catch(() => {
      execMode.value = "dry";
    });
  void loadProjectList().catch(() => undefined);
});

onScopeDispose(() => {
  window.removeEventListener("c2dRefresh", handleCustomRefresh);
  window.removeEventListener("c2dOpenAnimatic", handleOpenAnimaticEvent);
  stopModeListen?.();
  stopAnimaticTimer();
  eventSource?.close();
  if (jobPollTimer) {
    clearInterval(jobPollTimer);
    jobPollTimer = null;
  }
});
</script>

<style lang="scss" scoped>
.c2dStageBar {
  position: fixed;
  top: 70px;
  left: 15px;
  right: calc(var(--agentWidth, 0px) + 15px);
  z-index: 6;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 10px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--el-bg-color-overlay) 92%, transparent);
  backdrop-filter: blur(10px);
  border: 1px solid var(--el-border-color-light);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.08);
  pointer-events: auto;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  .leftCluster,
  .stagesCluster,
  .rightCluster {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
    flex-shrink: 0;
  }

  .brandBadge {
    font-size: 11px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 6px;
    background: linear-gradient(135deg, #0ea5e9, #6366f1);
    color: #fff;
    letter-spacing: 0.4px;
  }

  .projectSelect {
    width: 196px;
  }

  .sceneSelect {
    width: 112px;
  }

  .pagerGroup {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 0 4px;
    border-radius: 6px;
    background: var(--el-fill-color-light);

    .pageText {
      font-size: 11px;
      color: var(--el-text-color-secondary);
      white-space: nowrap;
    }
  }

  .stagePill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1px solid var(--el-border-color);
    background: var(--el-fill-color-blank);
    color: var(--el-text-color-regular);
    font-size: 11px;
    white-space: nowrap;
    cursor: pointer;

    &.active {
      border-color: var(--el-color-primary);
      color: var(--el-color-primary);
      font-weight: 600;
    }

    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #94a3b8;
    }

    &.done .dot {
      background: #10b981;
    }

    &.paused {
      border-color: #f59e0b;

      .dot {
        background: #f59e0b;
      }
    }

    &.running {
      border-color: #3b82f6;

      .dot {
        background: #3b82f6;
      }
    }

    &.warning {
      color: var(--el-color-warning);
      border-color: var(--el-color-warning);
    }

    &.failed {
      border-color: #ef4444;

      .dot {
        background: #ef4444;
      }
    }
  }

  .modeToggle {
    display: inline-flex;
    border: 1px solid var(--el-border-color);
    border-radius: 6px;
    overflow: hidden;

    .modeBtn {
      border: 0;
      padding: 2px 7px;
      font-size: 11px;
      background: var(--el-fill-color-blank);
      color: var(--el-text-color-secondary);
      cursor: pointer;
      white-space: nowrap;

      &.active {
        background: #0ea5e9;
        color: #fff;
        font-weight: 600;
      }

      &.live.active {
        background: #f59e0b;
        color: #0f172a;
      }
    }
  }

  .ledgerBadge {
    font-size: 11px;
    padding: 2px 7px;
    border-radius: 6px;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);
    white-space: nowrap;
  }
}

.createForm {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .formRow {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
  }

  .uploadRow {
    display: flex;
    align-items: center;

    .hiddenInput {
      display: none;
    }
  }
}

.animaticBody {
  display: flex;
  flex-direction: column;
  gap: 10px;

  .animaticStage {
    position: relative;
    border-radius: 10px;
    overflow: hidden;
    background: #0f172a;
    aspect-ratio: 16 / 9;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .animaticImg {
    width: 100%;
    height: 100%;
    object-fit: contain;

    &.plate {
      opacity: 0.7;
    }
  }

  .animaticSlate {
    padding: 24px;
    color: #e2e8f0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 90%;

    .slateTop {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .badge {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(56, 189, 248, 0.16);
      border: 1px solid rgba(56, 189, 248, 0.35);
      color: #7dd3fc;
    }

    .slateGoal {
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
    }
  }

  // Top edge, so it never covers the video controls.
  .animaticHud {
    position: absolute;
    left: 10px;
    right: 10px;
    top: 10px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 5px 10px;
    border-radius: 6px;
    background: rgba(15, 23, 42, 0.82);
    color: #f8fafc;
    font-size: 12px;

    .hudRow {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      white-space: nowrap;
    }

    .hudPrims {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      color: #cbd5e1;
    }

    .hudError {
      color: #fca5a5;
    }

    .hudWarn {
      color: #fcd34d;
    }

    .lcutChip {
      margin-left: auto;
      padding: 1px 6px;
      border-radius: 4px;
      background: rgba(245, 158, 11, 0.25);
      color: #fcd34d;
    }
  }

  .animaticControls {
    display: flex;
    align-items: center;
    gap: 8px;

    .animaticGoalInline {
      font-size: 12px;
      color: var(--el-text-color-secondary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .animaticStrip {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding-bottom: 4px;

    .stripChip {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid var(--el-border-color);
      background: var(--el-fill-color-blank);
      font-size: 11px;
      cursor: pointer;

      &.current {
        border-color: var(--el-color-primary);
        background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
        color: var(--el-color-primary);
      }

      small {
        font-size: 10px;
        opacity: 0.75;
      }
    }
  }
}
</style>
