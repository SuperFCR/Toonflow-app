<template>
  <header class="c2dStageBar" role="region" :aria-label="stageBarLabel('barAria')">
    <div class="leftCluster">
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
        <span>{{ stageName(st.id) }}</span>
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
    </div>

    <div class="rightCluster">
      <template v-if="readOnly">
        <el-tooltip :content="readOnlyTip" placement="bottom" :showArrow="false">
          <el-tag size="small" type="warning" effect="dark" class="runLockTag">
            🔒 {{ stageBarLabel("readOnly") }}<template v-if="runProgressText"> · {{ runProgressText }}</template>
          </el-tag>
        </el-tooltip>
        <el-button v-if="canStopRun" size="small" type="danger" plain :loading="stopping" @click="stopRun">{{ stageBarLabel("stop") }}</el-button>
      </template>
      <template v-else-if="run?.state === 'previs_ready'">
        <el-tooltip :content="stageBarLabel('previsReadyTip')" placement="bottom" :showArrow="false">
          <el-tag size="small" type="success" effect="plain">{{ stageBarLabel("previsReady") }}</el-tag>
        </el-tooltip>
        <el-button size="small" type="success" @click="openRunDialog({ target: 'continue' })">{{ stageBarLabel("startFilm") }}</el-button>
      </template>
      <el-tooltip
        v-else-if="(run?.state === 'stopped' || run?.state === 'failed') && run.stoppedReason_zh"
        :content="run.stoppedReason_zh"
        placement="bottom"
        :showArrow="false">
        <el-tag size="small" type="info" effect="plain">{{ stageBarLabel("runEnded", { state: stageBarLabel(run.state === "stopped" ? "runStopped" : "runFailed") }) }}</el-tag>
      </el-tooltip>
      <el-tooltip v-if="compileIssues.length" :content="compileIssuesTip" placement="bottom" :showArrow="false">
        <el-tag size="small" type="danger" effect="plain" class="runLockTag">
          {{ stageBarLabel("compileIssues", { n: compileIssues.length }) }}
        </el-tag>
      </el-tooltip>
      <template v-if="offlineData?.found">
        <el-tooltip :content="offlineTip" placement="bottom" :showArrow="false">
          <el-tag size="small" type="warning" effect="plain" class="runLockTag">⚠ {{ stageBarLabel("offlineFound") }}</el-tag>
        </el-tooltip>
        <el-button
          v-if="offlineData.cleanup?.available"
          size="small"
          type="warning"
          plain
          :disabled="readOnly"
          :loading="cleaningOffline"
          :title="readOnly ? readOnlyTip : offlineData.cleanup?.desc_zh || ''"
          @click="cleanOfflineData">{{ offlineData.cleanup?.label_zh || stageBarLabel("offlineCleanup") }}</el-button>
      </template>
      <el-tag v-if="runningJobTitle && !readOnly" size="small" type="primary" effect="dark">
        ⏳ {{ runningJobTitle }} ({{ runningJobPct }}%)
      </el-tag>

      <el-button
        size="small"
        type="success"
        plain
        :disabled="readOnly || !activeProjectId"
        :title="readOnly ? readOnlyTip : stageBarLabel('runButtonTip')"
        @click="openRunDialog({})">🎬 {{ stageBarLabel("runButton") }}</el-button>

      <el-tooltip :content="spendTip" placement="bottom" :showArrow="false">
        <span class="ledgerBadge">{{ spendLabel }}</span>
      </el-tooltip>

      <el-button size="small" text :title="stageBarLabel('relayoutTip')" :loading="busy" @click="resetCanvasLayout">⟳ {{ stageBarLabel("relayout") }}</el-button>
      <el-button
        size="small"
        :type="agentVisible ? 'primary' : 'default'"
        plain
        @click="agentVisible = !agentVisible">🤖 {{ stageBarLabel("assistant") }}</el-button>
    </div>
  </header>

  <el-dialog v-model="createVisible" title="新建作品" width="620px" appendToBody>
    <div class="createForm">
      <p class="createHint">这一步只保存原文和画幅，不生成任何东西、不花钱。建好后会打开出片对话框，由你选「一键出片」或「先出预演给我看」。</p>
      <div class="formRow">
        <span>作品名称</span>
        <el-input v-model="newForm.title" placeholder="例如：雨夜追缉第一集" :maxlength="120" showWordLimit />
      </div>
      <div class="formRow">
        <span>画幅比例</span>
        <el-select v-model="newForm.aspectRatio" style="width: 140px">
          <el-option label="16:9 横屏电影" value="16:9" />
          <el-option label="9:16 竖屏短剧" value="9:16" />
        </el-select>
      </div>
      <div class="uploadRow">
        <input ref="scriptFileRef" type="file" accept=".txt,.md,.json" class="hiddenInput" @change="loadScriptFile" />
        <el-button size="small" @click="scriptFileRef?.click()">📄 从本地上传剧本文件 (.txt / .md)</el-button>
      </div>
      <el-input
        v-model="newForm.scriptText"
        type="textarea"
        :rows="10"
        placeholder="可以粘贴一句话创意、小说章节或完整剧本。完整剧本的台词会一字不改；「时间／地点／人物」这类场景标题行会自动去掉。" />
    </div>
    <template #footer>
      <el-button @click="createVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="submitCreate">创建（免费，不会生成任何东西）</el-button>
    </template>
  </el-dialog>

  <c2dRunDialog
    v-if="runDialogMounted && activeProjectId"
    v-model="runDialogVisible"
    :projectId="activeProjectId"
    :target="runDialogTarget"
    :fromStage="runDialogFromStage"
    :readOnly="readOnly"
    :callOrder="callOrder"
    @started="onRunStarted" />

  <el-dialog v-model="animaticVisible" :title="stageBarLabel('animaticTitle')" width="740px" appendToBody @closed="stopAnimaticTimer">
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
          :alt="animaticShotLabel(currentAnimaticBeat)"
          class="animaticImg" />
        <img v-else-if="animaticPlateUrl" :src="animaticPlateUrl" :alt="wbTerm('plate')" class="animaticImg plate" />
        <div v-else class="animaticSlate">
          <div class="slateTop">
            <span class="badge" :title="currentAnimaticBeat.shotId">{{ animaticShotLabel(currentAnimaticBeat) }}</span>
            <span v-if="animaticFraming(currentAnimaticBeat)" class="badge" :title="[currentAnimaticBeat.shotSize, currentAnimaticBeat.cameraMotion].filter(Boolean).join(' · ')">{{ animaticFraming(currentAnimaticBeat) }}</span>
          </div>
          <p class="slateGoal">{{ currentAnimaticBeat.goal }}</p>
        </div>
        <div class="animaticHud">
          <div class="hudRow">
            <span :title="currentAnimaticBeat.shotId">{{ animaticShotLabel(currentAnimaticBeat) }} · {{ stageBarLabel("animaticPosition", { i: animaticIdx + 1, n: beats02b.length }) }}</span>
            <span>{{ [animaticFraming(currentAnimaticBeat), stageBarLabel("seconds", { n: currentAnimaticBeat.durationSec })].filter(Boolean).join(" · ") }}</span>
            <span
              v-if="currentAnimaticBeat.audioHandleSec > 0"
              class="lcutChip"
              :title="stageBarLabel('audioTrailTip', { n: currentAnimaticBeat.audioHandleSec })">{{ stageBarLabel("audioTrail", { n: currentAnimaticBeat.audioHandleSec }) }}</span>
          </div>
          <div v-if="animaticWb" class="hudRow">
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
          :title="b.shotId"
          @click="selectAnimaticIdx(idx)">
          <span>{{ animaticShotLabel(b) }}</span>
          <small>{{ stageBarLabel("seconds", { n: b.durationSec }) }}</small>
        </button>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, reactive, ref, useTemplateRef, watch } from "vue";
import http from "@/lib/http";
import {
  C2dApiError,
  c2dGet,
  c2dPost,
  emitC2dOpenRevise,
  emitC2dRunState,
  isC2dReadOnly,
  setC2dPendingRevise,
  type C2dOpenReviseDetail,
  type C2dOpenRunDialogDetail,
  type C2dRunInfo,
  type C2dRunLock,
  type C2dRunTarget,
  type C2dSpend,
} from "@toonflow/node-shared/c2dClient";
import { formatSpent } from "@toonflow/node-shared/c2dCost";
import {
  countIssues,
  formatPrimitives,
  notRenderedLabel,
  resolveBeatMedia,
  severityLabel,
  wbTerm,
  whiteboxNotice,
  type BeatMediaFields,
} from "@toonflow/node-shared/c2dWhitebox";
import { useVideoSegment } from "@toonflow/node-shared/useVideoSegment";
import {
  callLabel,
  cameraMoveLabel,
  compileSectionLabel,
  errorMessage,
  hasChinese,
  shotLabel,
  shotSizeLabel,
  stageBarLabel,
  stageName,
} from "./c2dStageBarLabels";
import c2dRunDialog from "./c2dRunDialog.vue";
import { useWorkspaceStore } from "@/stores/workspace";
import {
  ElButton,
  ElDialog,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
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
type StorylineSection = { sectionId: string; expanded: boolean; shotIds?: string[]; callIds?: string[] };
type StorylineSummary = {
  expandAllAllowed: boolean;
  pending: { counts: Record<PendingLevel | "running", number>; items: PendingItem[] };
  frames?: { frameId: string; expanded: boolean; sections: StorylineSection[] }[];
};

// D7: running = a live run-lock holder (Studio run, command-line c2d_run / c2d_generate, a Studio job) or a queued
// Studio job (runLock.activeJob). The sidecar answers 423 to every write then; the stage bar and every card are read-only.
type RunLockView = C2dRunLock;
// D7 E3: fake data the deleted Offline Mode wrote (graph.project.offlineData); cleanup is free and undoable.
type OfflineDataView = {
  found?: boolean;
  legacyProject?: boolean;
  banner_zh?: string | null;
  items?: { kind: string; label_zh: string; count: number }[];
  cleanup?: { available?: boolean; label_zh?: string; desc_zh?: string } | null;
};
type ProjectSummaryFields = {
  runLock?: RunLockView | null;
  run?: C2dRunInfo | null;
  spend?: C2dSpend | null;
  offlineData?: OfflineDataView | null;
};
type LedgerSummary = {
  knownUsd: number;
  cashUsd?: number;
  subscriptionEquivalentUsd?: number;
  subscriptionCount: number;
  unknownCount?: number;
};

type SyncResponse = {
  projectId: string;
  workspaceDirectory: string;
  canvasFileName: string;
  revision: string;
  fellBackFrom?: string;
  graph: GraphSummary & {
    toonflowCanvas?: { nodes?: unknown[]; edges?: unknown[] };
  };
};

type GraphSummary = {
  project: ProjectSummaryFields;
  stages: StageItem[];
  ledger: LedgerSummary;
  storyline?: StorylineSummary;
  beats02b?: BeatSummary[];
  calls04?: { callId: string; shotIds?: string[] }[];
  compileIssues?: CompileIssue[];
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
const ledger = reactive({ knownUsd: 0, cashUsd: 0, subscriptionEquivalentUsd: 0, subscriptionCount: 0, unknownCount: 0 });
const spend = ref<C2dSpend | null>(null);
const run = ref<C2dRunInfo | null>(null);
const callShots = ref<Record<string, string[]>>({});
// Segment ids in film order (graph.calls04): 「第 N 段」 in toasts and in the 出片 dialog.
const callOrder = ref<string[]>([]);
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
const offlineData = ref<OfflineDataView | null>(null);
const cleaningOffline = ref(false);
const offlineTip = computed(() => {
  const det = offlineData.value;
  if (!det?.found) return "";
  const items = (det.items ?? []).map(i => `${i.label_zh} ${i.count}`).join("；");
  return [det.banner_zh || stageBarLabel("offlineFound"), items, det.cleanup?.desc_zh].filter(Boolean).join("。");
});
// Section keys and exception names stay out of the text (they are in graph.compileIssues for support).
const compileIssuesTip = computed(() => stageBarLabel("compileIssuesTip", {
  n: compileIssues.value.length,
  list: [...new Set(compileIssues.value.map(i => compileSectionLabel(i.section)))].join("、"),
}));
const readOnly = computed(() => isC2dReadOnly(runLock.value));
const studioRunning = computed(() => run.value?.state === "running" && run.value.startedBy === "studio");
// 「停止」 only works on a run the Studio started (runStop answers 403 not_studio_run otherwise): the sidecar says so
// in runLock.stoppable while the lock is held; a queued 出片 job has no holder yet and is cancelled instead.
const canStopRun = computed(() => {
  const lock = runLock.value;
  if (!readOnly.value) return false;
  if (lock?.held) return typeof lock.stoppable === "boolean" ? lock.stoppable : studioRunning.value;
  return lock?.activeJob?.jobType === "studio_run" || studioRunning.value;
});
const stopping = ref(false);
const runProgressText = computed(() => {
  const current = run.value;
  if (current?.state === "running") {
    const who = current.startedBy === "studio" ? stageBarLabel("whoStudioShort") : current.startedBy === "cli" ? stageBarLabel("whoCliShort") : "";
    return [who, current.stage_zh].filter(Boolean).join(" · ");
  }
  const job = runLock.value?.activeJob;
  if (job?.title) return `${job.title}${typeof job.progress === "number" ? ` ${job.progress}%` : ""}`;
  if (runningJobTitle.value) return `${runningJobTitle.value} ${runningJobPct.value}%`;
  // The holder's entry name and lock text (runner name, pid, user@host) are not for people.
  const lock = runLock.value;
  if (!lock?.held) return "";
  return stageBarLabel(lock.ownedByStudio || lock.startedBy === "studio" ? "whoStudioShort" : "whoCliShort");
});
const readOnlyTip = computed(() => {
  const lock = runLock.value;
  if (!readOnly.value) return "";
  const current = run.value?.state === "running" ? run.value : null;
  // A Studio job holds the lock as entry "studio:<jobType>"; only its title (if any) is shown.
  const studioJob = Boolean(lock?.activeJob || lock?.holder?.entry?.startsWith("studio:"));
  const who = current?.startedBy === "studio" ? stageBarLabel("whoStudio")
    : current?.startedBy === "cli" ? stageBarLabel("whoCli")
      : lock?.activeJob?.title ? stageBarLabel("whoJob", { title: lock.activeJob.title })
        : studioJob ? stageBarLabel("whoJobUntitled")
          : lock?.ownedByStudio || lock?.startedBy === "studio" ? stageBarLabel("whoStudio")
            : stageBarLabel("whoCli");
  const stage = current?.stage_zh ? stageBarLabel("readOnlyStage", { stage: current.stage_zh }) : "";
  // A raw event kind (「master_final_cut」) is not shown; only a Chinese description is.
  const last = hasChinese(current?.lastEvent_zh) ? ` ${current?.lastEvent_zh}` : "";
  return `${stageBarLabel("readOnlyTip", { who, stage })}${last}`;
});
const spendLabel = computed(() => formatSpent(spend.value ?? { knownUsd: ledger.cashUsd, unknownCount: ledger.unknownCount, subscriptionCount: ledger.subscriptionCount }));
const spendTip = computed(() => stageBarLabel("spendTip", {
  cash: (spend.value?.knownUsd ?? ledger.cashUsd).toFixed(2),
  subs: spend.value?.subscriptionCount ?? ledger.subscriptionCount,
}));

const runDialogVisible = ref(false);
const runDialogMounted = ref(false);
const runDialogTarget = ref<C2dRunTarget | null>(null);
const runDialogFromStage = ref<"upstream_01" | null>(null);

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
let runLockTicks = 0;

/** 「第 4 场第 3 镜」 from the shots in film order; the raw shot id stays in a title attribute. */
function animaticShotLabel(beat: BeatSummary) {
  return shotLabel(beat.shotId, beats02b.value);
}

/** 「远景 · 后退跟拍」 (no dangling separator when a value is missing). */
function animaticFraming(beat: BeatSummary) {
  return [shotSizeLabel(beat.shotSize), cameraMoveLabel(beat.cameraMotion)].filter(Boolean).join(" · ");
}

/** What a pending item is about, in words: 「第 3 场第 1 镜」 / 「第 7 段」 / 「成片」 / 「02B 分镜」. */
function pendingSubject(item: PendingItem) {
  if (item.unit === "shot") return shotLabel(item.id, beats02b.value);
  if (item.unit === "call") return callLabel(item.id, callOrder.value);
  if (item.unit === "film") return stageBarLabel("pendingFilm");
  if (item.unit === "stage") return stageName(item.id || item.stage);
  return "";
}

function navigateStage(stageId: string) {
  activeStageId.value = stageId;
  props.focusStage?.(stageId);
}

/** Every card follows this (useC2dRunState): read-only greys their write buttons, previs_ready shows 开始出片. */
function publishRunState(projectId: string) {
  if (!projectId) return;
  emitC2dRunState({ projectId, readOnly: readOnly.value, runLock: runLock.value, run: run.value });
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
  const wasReadOnly = readOnly.value;
  runLock.value = next;
  const nowReadOnly = readOnly.value;
  publishRunState(projectId);
  if (wasReadOnly && !nowReadOnly) void refreshCurrentGraph(projectId, true);
  else if (!wasReadOnly && nowReadOnly) ElMessage.warning({ message: `${stageBarLabel("readOnly")}：${readOnlyTip.value}`, grouping: true });
}

// While running, the run's stage and spend are read from the graph every ~15 s (the canvas itself is left alone).
async function refreshRunSummary(projectId: string) {
  try {
    const graph = await c2dGet<GraphSummary>("graph", { projectId });
    if (projectId !== activeProjectId.value) return;
    applyProjectFields(graph, projectId);
  } catch {
    // keep the last known state
  }
}

async function pollRunLock() {
  const pid = activeProjectId.value;
  if (!pid || document.visibilityState === "hidden") return;
  try {
    const data = await http<{ runLock?: RunLockView | null }>({ method: "GET", url: "/api/c2d/jobs", params: { projectId: pid } });
    if (pid === activeProjectId.value && data.runLock !== undefined) applyRunLock(data.runLock, pid);
    if (pid === activeProjectId.value && readOnly.value && ++runLockTicks % 3 === 0) await refreshRunSummary(pid);
  } catch {
    // the next tick retries; the stage bar keeps the last known state
  }
}

function applyProjectFields(graph: GraphSummary, projectId: string) {
  stages.value = graph.stages || stages.value;
  runLock.value = graph.project?.runLock ?? null;
  run.value = graph.project?.run ?? null;
  spend.value = graph.project?.spend ?? null;
  ledger.knownUsd = graph.ledger?.knownUsd ?? 0;
  ledger.cashUsd = graph.ledger?.cashUsd ?? ledger.knownUsd;
  ledger.subscriptionEquivalentUsd = graph.ledger?.subscriptionEquivalentUsd ?? 0;
  ledger.subscriptionCount = graph.ledger?.subscriptionCount ?? 0;
  ledger.unknownCount = graph.ledger?.unknownCount ?? 0;
  publishRunState(projectId);
}

function applyGraphSummary(graph: SyncResponse["graph"], projectId: string) {
  compileIssues.value = Array.isArray(graph.compileIssues) ? graph.compileIssues : [];
  offlineData.value = graph.project?.offlineData ?? null;
  beats02b.value = graph.beats02b || [];
  storyline.value = graph.storyline ?? null;
  callShots.value = Object.fromEntries((graph.calls04 ?? []).map(call => [call.callId, call.shotIds ?? []]));
  callOrder.value = (graph.calls04 ?? []).map(call => call.callId);
  applyProjectFields(graph, projectId);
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
  applyGraphSummary(synced.graph, synced.projectId || projectId);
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
    ElMessage.error(errorMessage(stageBarLabel("projectSwitchFailed"), err));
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
    ElMessage.error(errorMessage(stageBarLabel("frameSwitchFailed"), err));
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
  const what = [pendingSubject(item), item.reason].filter(Boolean).join(" · ");
  ElMessage.info({ message: stageBarLabel("pendingToast", { label: stageBarLabel(level), i: index + 1, n: items.length, what }), grouping: true });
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
        job?: { title?: string; progress?: number; status?: string; error?: string; message?: string };
      };
      if (msg.type === "jobUpdate" && msg.job) {
        runningJobTitle.value = msg.job.title || stageBarLabel("running");
        runningJobPct.value = msg.job.progress ?? 0;
      } else if (msg.type === "jobDone") {
        runningJobTitle.value = "";
        void refreshCurrentGraph(projectId, true);
      } else if (msg.type === "jobError" && msg.job) {
        runningJobTitle.value = "";
        // A stop the user asked for is not a failure: the sidecar sends it as jobError with status "cancelled".
        if (msg.job.status === "cancelled") {
          ElMessage.info(hasChinese(msg.job.message) ? msg.job.message! : stageBarLabel("jobCancelled"));
        } else {
          ElMessage.error(errorMessage(stageBarLabel("jobFailed"), msg.job.error));
        }
      } else if (msg.type === "graphChanged") {
        void refreshCurrentGraph(projectId, true);
      }
    } catch {
      // ignore heartbeat parse
    }
  };
  eventSource = es;
}

function openRunDialog(detail: C2dOpenRunDialogDetail) {
  if (detail.projectId && detail.projectId !== activeProjectId.value) return;
  if (!activeProjectId.value) return;
  runDialogTarget.value = detail.target === "continue" ? "continue" : null;
  runDialogFromStage.value = detail.fromStage === "upstream_01" ? "upstream_01" : null;
  runDialogMounted.value = true;
  runDialogVisible.value = true;
}

function handleOpenRunDialogEvent(ev: Event) {
  openRunDialog((ev as CustomEvent<C2dOpenRunDialogDetail>).detail ?? {});
}

function onRunStarted() {
  const pid = activeProjectId.value;
  if (!pid) return;
  watchActiveJobsUntilSettled(pid);
  void pollRunLock();
  void refreshCurrentGraph(pid, true);
}

async function stopRun() {
  const pid = activeProjectId.value;
  if (!pid || stopping.value) return;
  const ok = await ElMessageBox.confirm(stageBarLabel("stopConfirm"), stageBarLabel("stopTitle"), {
    confirmButtonText: stageBarLabel("stopConfirmButton"),
    cancelButtonText: stageBarLabel("cancel"),
    type: "warning",
    distinguishCancelAndClose: true,
  }).then(() => true, () => false);
  if (!ok) return;
  stopping.value = true;
  try {
    const res = await c2dPost<{ ok?: boolean; message_zh?: string }>("runStop", { projectId: pid });
    ElMessage.info(res?.message_zh || stageBarLabel("stopSent"));
    await pollRunLock();
  } catch (err) {
    if (err instanceof C2dApiError && err.errorCode === "not_studio_run") ElMessage.warning(stageBarLabel("stopOnlyStudio"));
    else ElMessage.error(errorMessage(stageBarLabel("stopFailed"), err));
  } finally {
    stopping.value = false;
  }
}

// D7 E3: never automatic; the user presses 「清理（免费，可退回）」 and can undo it in 返修记录.
async function cleanOfflineData() {
  const pid = activeProjectId.value;
  const det = offlineData.value;
  if (!pid || !det?.found || cleaningOffline.value) return;
  const ok = await ElMessageBox.confirm(det.cleanup?.desc_zh || stageBarLabel("offlineCleanupConfirm"), det.banner_zh || stageBarLabel("offlineFound"), {
    confirmButtonText: det.cleanup?.label_zh || stageBarLabel("offlineCleanup"),
    cancelButtonText: stageBarLabel("cancel"),
    type: "warning",
    distinguishCancelAndClose: true,
  }).then(() => true, () => false);
  if (!ok) return;
  cleaningOffline.value = true;
  try {
    await c2dPost<{ ok?: boolean; job?: { jobId?: string } }>("offlineCleanup", { projectId: pid });
    ElMessage.info(stageBarLabel("offlineCleanupStarted"));
    watchActiveJobsUntilSettled(pid);
    await pollRunLock();
  } catch (err) {
    ElMessage.error(errorMessage(stageBarLabel("offlineCleanupFailed"), err));
  } finally {
    cleaningOffline.value = false;
  }
}

// The first shot of a segment: from calls04, else the first beat whose whitebox belongs to the call.
function firstShotOfCall(callId: string) {
  const fromCalls = callShots.value[callId]?.[0];
  if (fromCalls) return fromCalls;
  return beats02b.value.find(b => b.whitebox?.callId === callId)?.shotId ?? null;
}

// 「哪里不满意」 from the cut panel: reveal and focus the segment's first shot card, then hand the request to it.
async function routeRevise(detail: C2dOpenReviseDetail) {
  const pid = activeProjectId.value;
  if (!pid) return;
  const shotId = firstShotOfCall(detail.callId);
  if (!shotId) {
    ElMessage.warning(stageBarLabel("reviseNoShot", { call: callLabel(detail.callId, callOrder.value) }));
    return;
  }
  const routed: C2dOpenReviseDetail = { ...detail, projectId: pid, routedShotId: shotId };
  setC2dPendingRevise(routed);
  const section = (storyline.value?.frames ?? []).flatMap(f => f.sections).find(sec => sec.shotIds?.includes(shotId));
  if (section && !section.expanded) {
    await queueViewOp({ op: "reveal", sectionId: section.sectionId });
    await waitForCanvas();
  }
  props.focusStage?.(`ids:c2d_beat_${shotId}`);
  emitC2dOpenRevise(routed);
}

function handleOpenReviseEvent(ev: Event) {
  const detail = (ev as CustomEvent<C2dOpenReviseDetail>).detail;
  if (!detail?.callId || detail.routedShotId) return;
  if (detail.projectId && detail.projectId !== activeProjectId.value) return;
  void routeRevise(detail);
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
      },
    });
    createVisible.value = false;
    newForm.scriptText = "";
    await loadProjectList();
    await switchProject(res.projectId);
    ElMessage.success("作品已创建（还没有生成任何东西），请选择出片方式");
    openRunDialog({ projectId: res.projectId });
  } catch (err) {
    ElMessage.error(errorMessage("创建失败", err));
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
  window.addEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
  window.addEventListener("c2dOpenRevise", handleOpenReviseEvent);
  // A failed load used to leave the picker silently empty; say that the work could not be read.
  void loadProjectList().catch(err => ElMessage.error(errorMessage(stageBarLabel("projectListFailed"), err)));
  runLockTimer = setInterval(() => void pollRunLock(), 5000);
});

onScopeDispose(() => {
  window.removeEventListener("c2dRefresh", handleCustomRefresh);
  window.removeEventListener("c2dOpenAnimatic", handleOpenAnimaticEvent);
  window.removeEventListener("c2dStorylineView", handleStorylineView);
  window.removeEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
  window.removeEventListener("c2dOpenRevise", handleOpenReviseEvent);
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

  .createHint {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
  }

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
