<template>
  <header class="c2dStageBar" role="region" :aria-label="stageBarLabel('barAria')">
    <div class="leftCluster">
      <span class="brandBadge">C2D</span>
      <el-select
        :modelValue="activeProjectId"
        :placeholder="stageBarLabel('pickProject')"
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
      <el-button size="small" type="primary" @click="createVisible = true">{{ stageBarLabel("newScript") }}</el-button>
    </div>

    <div class="stagesCluster">
      <button
        v-for="st in stages"
        :key="st.id"
        type="button"
        class="stagePill"
        :class="[st.status, { active: activeStageId === st.id }]"
        :title="stageBarLabel('stageTip')"
        @click="navigateStage(st.id)">
        <span class="dot" />
        <span>{{ compactStageLabel(st.id) }}</span>
      </button>

      <template v-if="storyline">
        <div class="pendingGroup" role="group" :aria-label="stageBarLabel('pendingAria')">
          <button
            v-for="lv in pendingChips"
            :key="lv.level"
            type="button"
            class="pendingChip"
            :class="lv.level"
            :title="stageBarLabel('jumpNext', { label: lv.label })"
            @click="jumpToPending(lv.level)">{{ lv.label }} {{ lv.count }} ▸</button>
          <span v-if="storyline.pending.counts.running" class="runningText">{{ stageBarLabel("running") }} {{ storyline.pending.counts.running }}</span>
          <span v-if="!pendingChips.length" class="noPending">{{ stageBarLabel("noPending") }}</span>
        </div>
        <el-button size="small" text :disabled="busy" :title="stageBarLabel('collapseAllTip')" @click="queueViewOp({ op: 'collapseAll' })">{{ stageBarLabel("collapseAll") }}</el-button>
        <el-button
          size="small"
          text
          :disabled="busy || !storyline.expandAllAllowed"
          :title="storyline.expandAllAllowed ? stageBarLabel('expandAllTip') : stageBarLabel('expandAllTooMany')"
          @click="queueViewOp({ op: 'expandAll' })">{{ stageBarLabel("expandAll") }}</el-button>
      </template>
      <el-button
        v-if="beats02b.length"
        size="small"
        plain
        :title="stageBarLabel('animaticTip')"
        @click="openAnimatic()">▶ {{ stageBarLabel("animatic") }}</el-button>

      <el-button
        v-if="pausedAt02a"
        size="small"
        type="warning"
        :loading="busy"
        @click="release02aGate">✅ {{ stageBarLabel("release02a") }}</el-button>
    </div>

    <div class="rightCluster">
      <el-tooltip v-if="runLock?.readOnly" :content="runLockTip" placement="bottom" :showArrow="false">
        <el-tag size="small" type="warning" effect="dark" class="runLockTag">
          🔒 {{ runLock.label || "运行中·只读" }} · {{ runLock.holder?.entry || "命令行" }}
        </el-tag>
      </el-tooltip>
      <el-tooltip v-if="compileIssues.length" :content="compileIssuesTip" placement="bottom" :showArrow="false">
        <el-tag size="small" type="danger" effect="plain" class="runLockTag">
          {{ stageBarLabel("compileIssues", { n: compileIssues.length }) }}
        </el-tag>
      </el-tooltip>
      <el-tag v-if="runningJobTitle" size="small" type="primary" effect="dark">
        ⏳ {{ runningJobTitle }} ({{ runningJobPct }}%)
      </el-tag>

      <div class="modeToggle" role="group" :aria-label="stageBarLabel('modeAria')">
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
        <el-button
          size="small"
          type="success"
          plain
          :loading="busy"
          :disabled="!!runLock?.readOnly"
          :title="runLock?.readOnly ? runLockTip : ''">⚡ {{ stageBarLabel("run") }} ▾</el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="01">{{ stageBarLabel("run01") }}</el-dropdown-item>
            <el-dropdown-item command="02A">{{ stageBarLabel("run02A") }}</el-dropdown-item>
            <el-dropdown-item v-if="pausedAt02a" command="APPROVE_02A">✅ {{ stageBarLabel("approve02A") }}</el-dropdown-item>
            <el-dropdown-item command="02B">{{ stageBarLabel("run02B") }}</el-dropdown-item>
            <el-dropdown-item command="03">{{ stageBarLabel("run03") }}</el-dropdown-item>
            <el-dropdown-item command="04">{{ stageBarLabel("run04") }}</el-dropdown-item>
            <el-dropdown-item command="05">{{ stageBarLabel("run05") }}</el-dropdown-item>
            <el-dropdown-item divided command="ALL">{{ stageBarLabel("runAll") }}</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>

      <el-tooltip :content="stageBarLabel('ledgerTip')" placement="bottom" :showArrow="false">
        <span class="ledgerBadge">
          {{ stageBarLabel("cash") }} ${{ ledger.cashUsd.toFixed(2) }} · {{ stageBarLabel("subscriptionEquivalent") }} ${{ ledger.subscriptionEquivalentUsd.toFixed(2) }} · {{ stageBarLabel("dryPreviews") }}{{ ledger.dryPreviewCount }}
        </span>
      </el-tooltip>

      <el-button size="small" text :title="stageBarLabel('relayoutTip')" :loading="busy" @click="resetCanvasLayout">⟳ {{ stageBarLabel("relayout") }}</el-button>
      <el-button
        size="small"
        :type="agentVisible ? 'primary' : 'default'"
        plain
        @click="agentVisible = !agentVisible">🤖 {{ stageBarLabel("assistant") }}</el-button>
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
        <el-button size="small" :disabled="animaticIdx <= 0" @click="stepAnimatic(-1)">◀ {{ stageBarLabel("prevShot") }}</el-button>
        <el-button size="small" type="primary" @click="toggleAnimaticPlay">{{ animaticPlaying ? `⏸ ${stageBarLabel("pause")}` : `▶ ${stageBarLabel("play")}` }}</el-button>
        <el-button size="small" :disabled="animaticIdx >= beats02b.length - 1" @click="stepAnimatic(1)">{{ stageBarLabel("nextShot") }} ▶</el-button>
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
import { stageBarLabel } from "./c2dStageBarLabels";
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

type PendingLevel = "blocked" | "decide" | "stale";
type PendingItem = {
  level: PendingLevel | "running";
  stage: string;
  unit: string;
  id: string;
  reason: string;
  sectionId: string | null;
  visible: boolean;
  nodeIds: string[];
};
type StorylineView = { op: string; [key: string]: unknown };
type StorylineSummary = {
  expandAllAllowed: boolean;
  pending: { counts: Record<PendingLevel | "running", number>; items: PendingItem[] };
};

// C14: a command-line runner (c2d_run / c2d_generate / final cut) holding the project; the sidecar answers 423
// to every write while readOnly is true. Runners the Studio started itself are held but not readOnly.
type RunLockView = {
  held: boolean;
  readOnly: boolean;
  label: string | null;
  text: string | null;
  ownedByStudio?: boolean;
  holder: { entry?: string; pid?: number; host?: string; user?: string; command?: string; started_at?: string; state?: string } | null;
};

type SyncResponse = {
  projectId: string;
  workspaceDirectory: string;
  canvasFileName: string;
  revision: string;
  fellBackFrom?: string;
  graph: {
    project: { pausedAt02a: boolean; runLock?: RunLockView | null };
    stages: StageItem[];
    ledger: { knownUsd: number; cashUsd?: number; subscriptionEquivalentUsd?: number; subscriptionCount: number; dryPreviewCount: number };
    storyline?: StorylineSummary;
    beats02b?: BeatSummary[];
    toonflowCanvas?: { nodes?: unknown[]; edges?: unknown[] };
    compileIssues?: CompileIssue[];
  };
};

/** A part of the project the sidecar could not read (malformed file): it is shown as missing, not as data. */
type CompileIssue = { section: string; error?: string; detail?: string };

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
// Older sidecars send no story line: the pending chips and collapse buttons stay hidden.
const storyline = ref<StorylineSummary | null>(null);
const pendingChips = computed(() => (["blocked", "decide", "stale"] as const)
  .map(level => ({ level, label: stageBarLabel(level), count: storyline.value?.pending.counts[level] ?? 0 }))
  .filter(chip => chip.count > 0));
const pendingCursor: Record<PendingLevel, number> = { blocked: 0, decide: 0, stale: 0 };
const beats02b = ref<BeatSummary[]>([]);
const busy = ref(false);
const createVisible = ref(false);
const scriptFileRef = ref<HTMLInputElement>();
const runningJobTitle = ref("");
const runningJobPct = ref(0);
const runLock = ref<RunLockView | null>(null);
const compileIssues = ref<CompileIssue[]>([]);
const compileIssuesTip = computed(() => stageBarLabel("compileIssuesTip", {
  list: compileIssues.value.map((i) => `${i.section}${i.error ? `（${i.error}）` : ""}`).join("；"),
}));
const runLockTip = computed(() => {
  const lock = runLock.value;
  if (!lock?.readOnly) return "";
  const command = lock.holder?.command ? `命令：${lock.holder.command}。` : "";
  return `命令行运行器 ${lock.text || ""} 正在运行这个项目，结束前 Studio 只能看、不能改。${command}`;
});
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
let runLockTimer: ReturnType<typeof setInterval> | null = null;
let stopModeListen: (() => void) | null = null;

const STAGE_LABEL_KEYS = { "01": "stage01", "02A": "stage02A", "02B": "stage02B", "03": "stage03", "04": "stage04", "05": "stage05" } as const;

function compactStageLabel(id: string) {
  const key = STAGE_LABEL_KEYS[id as keyof typeof STAGE_LABEL_KEYS];
  return key ? stageBarLabel(key) : id;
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
    ElMessage.error(err instanceof Error ? err.message : stageBarLabel("modeSwitchFailed"));
  }
}

function watchActiveJobsUntilSettled(projectId: string) {
  if (jobPollTimer || !projectId) return;
  let idleTicks = 0;
  jobPollTimer = setInterval(async () => {
    try {
      const data = await http<{ jobs: { jobId: string; status: string; title?: string; progress?: number; error?: string }[]; runLock?: RunLockView | null }>({
        method: "GET",
        url: "/api/c2d/jobs",
        params: { projectId },
      });
      if (data.runLock !== undefined) applyRunLock(data.runLock, projectId);
      const active = (data.jobs || []).find(j => j.status === "queued" || j.status === "running");
      if (active) {
        idleTicks = 0;
        runningJobTitle.value = active.title || stageBarLabel("running");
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

// A runner can start or stop outside the Studio: poll the cheap jobs endpoint, refresh the graph when it stops.
function applyRunLock(next: RunLockView | null, projectId: string) {
  const was = runLock.value;
  runLock.value = next;
  const stopped = !!was?.readOnly && !next?.readOnly;
  const started = !was?.readOnly && !!next?.readOnly;
  if (stopped) void refreshCurrentGraph(projectId, true);
  else if (started) ElMessage.warning({ message: `项目${next?.label || "运行中·只读"}：${next?.text || ""}`, grouping: true });
}

async function pollRunLock() {
  const pid = activeProjectId.value;
  if (!pid || document.visibilityState === "hidden") return;
  try {
    const data = await http<{ runLock?: RunLockView | null }>({ method: "GET", url: "/api/c2d/jobs", params: { projectId: pid } });
    if (pid === activeProjectId.value && data.runLock !== undefined) applyRunLock(data.runLock, pid);
  } catch {
    // the next tick retries; the stage bar keeps the last known state
  }
}

function applyGraphSummary(graph: SyncResponse["graph"]) {
  stages.value = graph.stages || stages.value;
  pausedAt02a.value = !!graph.project?.pausedAt02a;
  runLock.value = graph.project?.runLock ?? null;
  compileIssues.value = Array.isArray(graph.compileIssues) ? graph.compileIssues : [];
  ledger.knownUsd = graph.ledger?.knownUsd ?? 0;
  ledger.cashUsd = graph.ledger?.cashUsd ?? ledger.knownUsd;
  ledger.subscriptionEquivalentUsd = graph.ledger?.subscriptionEquivalentUsd ?? 0;
  ledger.subscriptionCount = graph.ledger?.subscriptionCount ?? 0;
  ledger.dryPreviewCount = graph.ledger?.dryPreviewCount ?? 0;
  beats02b.value = graph.beats02b || [];
  storyline.value = graph.storyline ?? null;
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

// Every sync goes through one queue so an older response never lands after a newer one (a collapse undone by a
// slow job refresh). A plain refresh that is already waiting covers any further plain refresh.
let syncChain: Promise<void> = Promise.resolve();
let plainRefreshQueued = false;

function queueSync(task: () => Promise<void>, plain = false): Promise<void> {
  if (plain) {
    if (plainRefreshQueued) return syncChain;
    plainRefreshQueued = true;
  }
  const run = syncChain.catch(() => undefined).then(() => {
    if (plain) plainRefreshQueued = false;
    return task();
  });
  syncChain = run.catch(() => undefined);
  return run;
}

// The sidecar places every story-line card, so each sync resets positions (user nodes are left alone).
async function syncAndApply(projectId: string, opts: { reloadCanvasFile?: boolean; resetLayout?: boolean; view?: StorylineView } = {}) {
  const synced = await http<SyncResponse>({
    method: "POST",
    url: "/api/c2d/syncCanvas",
    data: { projectId, resetLayout: !!opts.resetLayout, fallback: true, ...(opts.view ? { view: opts.view } : {}) },
  });
  applyGraphSummary(synced.graph);
  if (synced.workspaceDirectory && workspaceStore.project?.directory !== synced.workspaceDirectory) {
    await workspaceStore.openProject(synced.workspaceDirectory);
  }
  if (opts.reloadCanvasFile && props.activateCanvas) {
    await props.activateCanvas(synced.canvasFileName).catch(() => undefined);
  }
  props.applyExternalCanvas?.({
    ...(synced.graph.toonflowCanvas ?? {}),
    resetPositions: true,
  });
  return synced;
}

function refreshCurrentGraph(projectId: string, reloadCanvasFile = true) {
  if (!projectId) return Promise.resolve();
  return queueSync(async () => {
    if (projectId !== activeProjectId.value) return;
    await syncAndApply(projectId, { reloadCanvasFile });
  }, true);
}

async function switchProject(projectId: string) {
  if (!projectId) return;
  busy.value = true;
  try {
    await queueSync(async () => {
      const synced = await syncAndApply(projectId, { reloadCanvasFile: true });
      connectEvents(synced.projectId);
    });
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : stageBarLabel("projectSwitchFailed"));
  } finally {
    busy.value = false;
  }
}

function queueViewOp(view: StorylineView) {
  const pid = activeProjectId.value;
  if (!pid) return Promise.resolve();
  return queueSync(async () => {
    await syncAndApply(pid, { view });
  }).catch((err) => {
    ElMessage.error(err instanceof Error ? err.message : stageBarLabel("frameSwitchFailed"));
  });
}

function waitForCanvas() {
  return nextTick().then(() => new Promise<void>(resolve => setTimeout(resolve, 160)));
}

// Each click goes to the next item of that level; a collapsed section is opened first.
async function jumpToPending(level: PendingLevel) {
  const items = (storyline.value?.pending.items ?? []).filter(it => it.level === level);
  if (!items.length) return;
  const index = pendingCursor[level] % items.length;
  pendingCursor[level] = index + 1;
  const item = items[index];
  if (!item.visible && item.sectionId) {
    await queueViewOp({ op: "reveal", sectionId: item.sectionId });
    await waitForCanvas();
  }
  if (item.nodeIds.length) props.focusStage?.(`ids:${item.nodeIds.join(",")}`);
  else props.focusStage?.(item.stage);
  ElMessage.info({ message: `${stageBarLabel(level)} ${index + 1}/${items.length} · ${item.stage} ${item.id} · ${item.reason}`, grouping: true });
}

function handleStorylineView(ev: Event) {
  const detail = (ev as CustomEvent<{ projectId?: string; op?: StorylineView }>).detail;
  if (!detail?.op || (detail.projectId && detail.projectId !== activeProjectId.value)) return;
  void queueViewOp(detail.op);
}

async function resetCanvasLayout() {
  const pid = activeProjectId.value;
  if (!pid) return;
  busy.value = true;
  try {
    await queueSync(() => syncAndApply(pid, { resetLayout: true }).then(() => undefined));
    await waitForCanvas();
    props.focusStage?.("ALL");
    ElMessage.success(stageBarLabel("relaidOut"));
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
        runningJobTitle.value = msg.job.title || stageBarLabel("running");
        runningJobPct.value = msg.job.progress ?? 0;
      } else if (msg.type === "jobDone") {
        runningJobTitle.value = "";
        void refreshCurrentGraph(projectId, true);
      } else if (msg.type === "jobError" && msg.job) {
        runningJobTitle.value = "";
        ElMessage.error(msg.job.error || stageBarLabel("jobFailed"));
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
  const modeLabel = execMode.value === "live" ? stageBarLabel("modeLive") : stageBarLabel("modeOffline");
  if (existingDone || execMode.value === "live" || stageId === "ALL") {
    // Stage 05 only re-exports the film from the current takes and cut points: no AI, no re-edit, no cost.
    const exportOnly = stageId === "05";
    const allNote = stageId === "ALL" ? stageBarLabel("allNote") : "";
    const confirmed = await ElMessageBox.confirm(
      exportOnly
        ? stageBarLabel("exportConfirm")
        : stageBarLabel(existingDone ? "rerunConfirm" : "runConfirm", { stage: stageId, mode: modeLabel, note: allNote }),
      exportOnly ? stageBarLabel("exportTitle") : stageBarLabel("runTitle", { stage: stageId }),
      {
        type: execMode.value === "live" || existingDone ? "warning" : "info",
        confirmButtonText: stageBarLabel("confirmRun"),
        cancelButtonText: stageBarLabel("cancel"),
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
    ElMessage.success(stageBarLabel("started", { stage: stageId, mode: modeLabel }));
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : stageBarLabel("startFailed"));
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
    ElMessage.success(stageBarLabel("released02a"));
    await refreshCurrentGraph(pid, false);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : stageBarLabel("releaseFailed"));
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
  window.addEventListener("c2dStorylineView", handleStorylineView);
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
  runLockTimer = setInterval(() => void pollRunLock(), 5000);
});

onScopeDispose(() => {
  window.removeEventListener("c2dRefresh", handleCustomRefresh);
  window.removeEventListener("c2dOpenAnimatic", handleOpenAnimaticEvent);
  window.removeEventListener("c2dStorylineView", handleStorylineView);
  stopModeListen?.();
  stopAnimaticTimer();
  eventSource?.close();
  if (jobPollTimer) {
    clearInterval(jobPollTimer);
    jobPollTimer = null;
  }
  if (runLockTimer) {
    clearInterval(runLockTimer);
    runLockTimer = null;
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

  .pendingGroup {
    display: inline-flex;
    align-items: center;
    gap: 4px;

    .pendingChip {
      padding: 2px 7px;
      border-radius: 999px;
      border: 1px solid currentColor;
      background: var(--el-fill-color-blank);
      font-size: 11px;
      white-space: nowrap;
      cursor: pointer;

      &.blocked {
        color: #e5484d;
      }

      &.decide {
        color: #d97706;
      }

      &.stale {
        color: #8e4ec6;
      }
    }

    .runningText,
    .noPending {
      font-size: 11px;
      white-space: nowrap;
      color: var(--el-text-color-secondary);
    }

    .runningText {
      color: #3b82f6;
    }
  }

  .runLockTag {
    max-width: 260px;
    overflow: hidden;
    text-overflow: ellipsis;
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
