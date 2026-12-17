<template>
  <header class="c2dStageBar" role="region" :aria-label="stageBarLabel('barAria')">
    <div v-if="!embedded" class="leftCluster">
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
          :label="item.title"
          :value="item.projectId">
          <span class="projectOption">
            <span class="projectOptionTitle">{{ item.title }}</span>
            <span v-if="item.sourceBadge" class="projectOptionBadge">{{ item.sourceBadge }}</span>
          </span>
        </el-option>
      </el-select>
      <el-button size="small" type="primary" @click="createVisible = true">{{ stageBarLabel("newScript") }}</el-button>
    </div>

    <div class="stagesCluster">
      <div class="stagePillsGroup">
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
      </div>

      <template v-if="storyline">
        <span class="barDivider" aria-hidden="true" />
        <div class="pendingGroup" role="group" :aria-label="stageBarLabel('pendingAria')">
          <!-- Each chip opens its list: every item can be located on the canvas; a 「等你决定」 item that only needs a
               look can be accepted as it is (free), and an accepted one undone. -->
          <el-popover
            v-for="lv in pendingChips"
            :key="lv.level"
            trigger="click"
            placement="bottom-start"
            :width="420"
            :showArrow="false">
            <template #reference>
              <button type="button" class="pendingChip" :class="lv.level" :title="stageBarLabel('pendingOpen', { label: lv.label })">{{ lv.label }} {{ lv.count }} ▾</button>
            </template>
            <div class="pendingPopover">
              <p class="pendingHint">{{ stageBarLabel(lv.level === "accepted" ? "acceptedHint" : lv.level === "decide" ? "decideHint" : "pendingHint") }}</p>
              <div v-for="item in pendingItemsOf(lv.level)" :key="item.key || `${item.stage}:${item.id}`" class="pendingRow">
                <div class="pendingText">
                  <b>{{ pendingSubject(item) || stageName(item.stage) }}</b>
                  <span>{{ item.reason }}</span>
                </div>
                <div class="pendingActions">
                  <el-button size="small" text @click="locatePending(item)">{{ stageBarLabel("locate") }}</el-button>
                  <el-button
                    v-if="item.level === 'decide' && item.acceptable"
                    size="small"
                    type="primary"
                    plain
                    :loading="decidingKey === item.key"
                    :disabled="!!decidingKey"
                    @click="decidePending(item, 'accept')">{{ stageBarLabel("acceptAsIs") }}</el-button>
                  <el-button
                    v-if="item.level === 'accepted'"
                    size="small"
                    text
                    type="warning"
                    :loading="decidingKey === item.key"
                    :disabled="!!decidingKey"
                    @click="decidePending(item, 'undo')">{{ stageBarLabel("undoAccept") }}</el-button>
                </div>
              </div>
            </div>
          </el-popover>
          <span v-if="storyline.pending.counts.running" class="runningText">{{ stageBarLabel("running") }} {{ storyline.pending.counts.running }}</span>
          <span v-if="!pendingChips.length" class="noPending">{{ stageBarLabel("noPending") }}</span>
        </div>
      </template>
    </div>

    <!-- Right zone: canvas view tools + divider + run status, spend and actions. -->
    <div class="actionsZone">
      <div class="viewCluster">
        <el-button-group>
          <template v-if="storyline">
            <el-button size="small" :disabled="busy" :title="stageBarLabel('collapseAllTip')" @click="queueViewOp({ op: 'collapseAll' })">{{ stageBarLabel("collapseAll") }}</el-button>
            <el-button
              size="small"
              :disabled="busy || !storyline.expandAllAllowed"
              :title="storyline.expandAllAllowed ? stageBarLabel('expandAllTip') : stageBarLabel('expandAllTooMany')"
              @click="queueViewOp({ op: 'expandAll' })">{{ stageBarLabel("expandAll") }}</el-button>
          </template>
          <el-button size="small" :title="stageBarLabel('relayoutTip')" :loading="busy" @click="resetCanvasLayout">⟳ {{ stageBarLabel("relayout") }}</el-button>
        </el-button-group>
        <el-button
          v-if="beats02b.length"
          size="small"
          :title="stageBarLabel('animaticTip')"
          @click="openAnimatic()">▶ {{ stageBarLabel("animatic") }}</el-button>
      </div>

      <span class="barDivider" aria-hidden="true" />

      <div class="rightCluster">
      <template v-if="readOnly">
        <!-- A narrow hover card, not a screen-wide tooltip: what runs and for how long, the rule, an old failure in
             grey; the run's command only behind a copy button (never shown inline). -->
        <el-popover
          trigger="hover"
          placement="bottom"
          :width="360"
          :showArrow="false"
          @show="nowMs = Date.now()">
          <template #reference>
            <el-tag size="small" type="warning" effect="dark" class="runLockTag">🔒 {{ runTagText }}</el-tag>
          </template>
          <div class="runPopover">
            <p class="runNow">{{ runNowLine }}</p>
            <p class="runRule">{{ stageBarLabel("runRule") }}</p>
            <p v-if="runLastError" class="runError">{{ runLastError }}</p>
            <el-button v-if="runCommand" size="small" type="primary" text class="copyCommand" @click="copyRunCommand">{{ stageBarLabel("copyRunCommand") }}</el-button>
          </div>
        </el-popover>
        <el-button v-if="canStopRun" size="small" type="danger" plain :loading="stopping" @click="stopRun">{{ stageBarLabel("stop") }}</el-button>
      </template>
      <template v-else-if="run?.state === 'previs_ready'">
        <el-tooltip :content="stageBarLabel('previsReadyTip')" placement="bottom" :showArrow="false">
          <el-tag size="small" type="success" effect="plain">{{ stageBarLabel("previsReady") }}</el-tag>
        </el-tooltip>
        <el-button v-if="!embedded" size="small" type="success" @click="openRunDialog({ target: 'continue' })">{{ stageBarLabel("startFilm") }}</el-button>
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

      <el-tooltip :content="spendFullTip" placement="bottom" :showArrow="false">
        <span class="ledgerBadge">{{ spendShortLabel }}</span>
      </el-tooltip>

      <el-button
        v-if="!embedded"
        size="small"
        type="success"
        plain
        :disabled="readOnly || !activeProjectId"
        :title="readOnly ? readOnlyTip : stageBarLabel('runButtonTip')"
        @click="openRunDialog({})">{{ stageBarLabel("runButton") }}</el-button>
      <el-button
        v-if="!hideAssistantToggle"
        size="small"
        :type="agentVisible ? 'primary' : 'default'"
        plain
        @click="agentVisible = !agentVisible">{{ stageBarLabel("assistant") }}</el-button>
      </div>
    </div>
  </header>

  <el-dialog v-model="createVisible" title="新建项目" width="620px" appendToBody>
    <div class="createForm">
      <p class="createHint">仅保存剧本原文与画幅设置，不会触发生成或计费。创建后可选择「全流程出片」或「先出预演」。</p>
      <div class="formRow">
        <span>项目名称</span>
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
        <el-button size="small" @click="scriptFileRef?.click()">导入本地剧本 (.txt / .md)</el-button>
      </div>
      <el-input
        v-model="newForm.scriptText"
        type="textarea"
        :rows="10"
        placeholder="可粘贴创意梗概、小说章节或完整剧本。完整剧本的对白将原样保留，场景头行会自动清理。" />
    </div>
    <template #footer>
      <el-button @click="createVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="submitCreate">创建项目</el-button>
    </template>
  </el-dialog>

  <c2dRunDialog
    v-if="!embedded && runDialogMounted && activeProjectId"
    v-model="runDialogVisible"
    :projectId="activeProjectId"
    :target="runDialogTarget"
    :fromStage="runDialogFromStage"
    :readOnly="readOnly"
    :callOrder="callOrder"
    @started="onRunStarted" />

  <!-- 白模预演: upstream's TrumanMap project page on a board folder the sidecar seeded; never given a `request`. -->
  <trumanMapScene v-if="trumanMap" :directory="trumanMap.dir" :focus="trumanMap.focus" @close="closeTrumanMap" />
  <!-- After a board closed with changed 03 shots: pick which camera moves go back to 03 (free, one by one). -->
  <c2dWriteBackSheet
    v-if="writeBack"
    v-model="writeBackVisible"
    :projectId="writeBack.projectId"
    :pull="writeBack.pull"
    :sceneName="writeBack.sceneName"
    :shotName="(id: string) => shotLabel(id, beats02b)"
    :callName="(id: string) => callLabel(id, callOrder)"
    @openDesk="routeDesk"
    @reopenBoard="reopenFromWriteBack"
    @applied="onWriteBackApplied" />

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
import { computed, defineAsyncComponent, h, nextTick, onMounted, onScopeDispose, onUnmounted, reactive, ref, shallowRef, useTemplateRef, watch } from "vue";
import http from "@/lib/http";
import {
  C2dApiError,
  c2dGet,
  c2dPost,
  emitC2dOpenCameraDesk,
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
} from "@code2verse/node-shared/c2dClient";
import { formatSpent } from "@code2verse/node-shared/c2dCost";
import {
  countIssues,
  formatPrimitives,
  notRenderedLabel,
  resolveBeatMedia,
  severityLabel,
  wbTerm,
  whiteboxNotice,
  type BeatMediaFields,
} from "@code2verse/node-shared/c2dWhitebox";
import { useVideoSegment } from "@code2verse/node-shared/useVideoSegment";
import {
  callLabel,
  cameraMoveLabel,
  compileSectionLabel,
  errorMessage,
  hasChinese,
  sceneLabel,
  shotLabel,
  shotSizeLabel,
  stageBarLabel,
  stageName,
} from "./c2dStageBarLabels";
import c2dRunDialog from "./c2dRunDialog.vue";
import c2dWriteBackSheet from "./c2dWriteBackSheet.vue";
import { CAMERA_PREPARE_EVENT, getTrumanMapPull, type TrumanMapPull } from "@code2verse/node-shared/c2dTrumanMap";
import { preparePrevisSnapshot } from "@code2verse/node-shared/c2dCameraEdit";
import { installAiFence } from "./c2dAiFence";
import { useStudioRunStore, type RunLedgerEntry } from "@/stores/studioRun";
import { useWorkspaceStore } from "@/stores/workspace";
import { writeClipboardText } from "@/lib/clipboard";
import {
  ElButton,
  ElDialog,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPopover,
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

type PendingLevel = "blocked" | "decide" | "stale" | "accepted";
type PendingItem = {
  level: PendingLevel | "running";
  key?: string;
  fingerprint?: string;
  acceptable?: boolean;
  acceptedAt?: string | null;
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
// graph.project.run plus what newer sidecars add: `command` (only while a command-line run holds the project; for
// the copy button, never shown) and `lastError_zh` (the latest failure nothing has passed since, in plain words).
type RunInfo = C2dRunInfo & { command?: string | null; lastError_zh?: string | null };
// Who holds the project: a run from the command line, a run started in the Studio, or a Studio job (重抽, 返修 …).
type RunKind = "cli" | "studio" | "job";
// D7 E3: fake data the deleted Offline Mode wrote (graph.project.offlineData); cleanup is free and undoable.
type OfflineDataView = {
  found?: boolean;
  legacyProject?: boolean;
  banner_zh?: string | null;
  items?: { kind: string; label_zh: string; count: number }[];
  cleanup?: { available?: boolean; label_zh?: string; desc_zh?: string } | null;
};
type ProjectSummaryFields = {
  title?: string | null;
  hasFinalMp4?: boolean | null;
  runLock?: RunLockView | null;
  run?: RunInfo | null;
  spend?: C2dSpend | null;
  offlineData?: OfflineDataView | null;
};
type LedgerSummary = {
  recentEntries?: RunLedgerEntry[];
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
    code2verseCanvas?: { nodes?: unknown[]; edges?: unknown[] };
    // 兼容旧版 sidecar 返回的 toonflowCanvas 字段
    toonflowCanvas?: { nodes?: unknown[]; edges?: unknown[] };
  };
};

type GraphSummary = {
  project: ProjectSummaryFields;
  stages: StageItem[];
  ledger: LedgerSummary;
  /** The revision of what the canvas draws (newer sidecars): unchanged when only the run, spend or ledger moved. */
  contentRevision?: string;
  storyline?: StorylineSummary;
  beats02b?: BeatSummary[];
  calls04?: { callId: string; shotIds?: string[] }[];
  finalCut05?: {
    finalMp4Url?: string | null;
    cleanMp4Url?: string | null;
    totalTimelineSec?: number | null;
    readyClipsCount?: number;
    totalClipsCount?: number;
  } | null;
  compileIssues?: CompileIssue[];
};

/** A part of the project the sidecar could not read (malformed file): it is shown as missing, not as data. */
type CompileIssue = { section: string; error?: string; detail?: string };

const agentVisible = defineModel<boolean>("agentVisible", { default: false });

const props = defineProps<{
  activateCanvas?: (fileName: string) => Promise<void>;
  /** The canvas file open right now (the workspace's canvas host); "" while none is. */
  activeCanvasId?: () => string;
  applyExternalCanvas?: (payload?: { nodes?: unknown[]; edges?: unknown[]; resetPositions?: boolean }) => void;
  focusStage?: (stageId: string) => void;
  hideAssistantToggle?: boolean;
  embedded?: boolean;
}>();

const workspaceStore = useWorkspaceStore();
const studioRunStore = useStudioRunStore();
const projects = ref<ProjectSummary[]>([]);
const visibleProjects = computed(() => {
  const dir = workspaceStore.project?.directory || "";
  const tail = dir.split(/[\\/]/).filter(Boolean).at(-1) || "";
  const persist = projects.value.filter(p => !p.isEphemeral || p.projectId === tail);
  return persist.length ? persist : projects.value;
});
const stages = ref<StageItem[]>([
  { id: "01", label: "剧本", status: "pending" },
  { id: "02A", label: "资产", status: "pending" },
  { id: "02B", label: "分镜", status: "pending" },
  { id: "03", label: "空间", status: "pending" },
  { id: "04", label: "Rollout", status: "pending" },
  { id: "05", label: "终剪", status: "pending" },
]);
const activeStageId = ref("02A");
const ledger = reactive({ knownUsd: 0, cashUsd: 0, subscriptionEquivalentUsd: 0, subscriptionCount: 0, unknownCount: 0 });
const spend = ref<C2dSpend | null>(null);
const run = ref<RunInfo | null>(null);
const callShots = ref<Record<string, string[]>>({});
// Segment ids in film order (graph.calls04): 「第 N 段」 in toasts and in the 出片 dialog.
const callOrder = ref<string[]>([]);
// Older sidecars send no story line: the pending chips and collapse buttons stay hidden.
const storyline = ref<StorylineSummary | null>(null);
const pendingChips = computed(() => (["blocked", "decide", "stale", "accepted"] as const)
  .map(level => ({ level, label: stageBarLabel(level), count: storyline.value?.pending.counts[level] ?? 0 }))
  .filter(chip => chip.count > 0));
const decidingKey = ref("");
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
// The holder's entry name, command, pid and user@host (runLock.holder) are never shown; only who, stage and time.
const runningNow = computed(() => (run.value?.state === "running" ? run.value : null));
const runKind = computed<RunKind>(() => {
  const lock = runLock.value;
  // A Studio job or write (重抽一张卡 …) holds the lock as entry "studio:<jobType>": not a run of the pipeline,
  // although the run view says startedBy "studio" for it too. Nor is a queued Studio job other than 出片.
  if (lock?.holder?.entry?.startsWith("studio:")) return "job";
  if (!lock?.held && lock?.activeJob) return lock.activeJob.jobType === "studio_run" ? "studio" : "job";
  const current = runningNow.value;
  if (current?.startedBy === "cli") return "cli";
  if (current?.startedBy === "studio") return "studio";
  return lock?.ownedByStudio || lock?.startedBy === "studio" ? "studio" : "cli";
});
const runStage = computed(() => {
  const stage = runningNow.value?.stage_zh;
  return runKind.value !== "job" && hasChinese(stage) ? stage! : "";
});
// The sidecar's source of a Studio job (「Studio 里的改卡片任务」); an older sidecar's text with an entry or job name
// in it (「命令行 c2d_run」, 「Studio 后台任务：stage_fix」) is not shown.
function plainSource(lock: RunLockView | null) {
  const text = lock?.source_zh ?? "";
  return hasChinese(text) && !/[A-Za-z_]{2,}/.test(text.replace(/Studio/g, "")) ? text : "";
}
// A Studio job's own name: its title, else the sidecar's plain source.
const runJobName = computed(() => {
  const lock = runLock.value;
  if (lock?.activeJob?.title) return lock.activeJob.title;
  if (runningJobTitle.value) return runningJobTitle.value;
  return runKind.value === "job" ? plainSource(lock) : "";
});
// 「🔒 命令行运行中 · 02A 资产」 / 「🔒 Studio 运行中 · 04 视频」 / 「🔒 重拍第 3 段 40%」.
const runTagText = computed(() => {
  const kind = runKind.value;
  const who = stageBarLabel(kind === "cli" ? "runTagCli" : "runTagStudio");
  if (kind === "cli" || runStage.value) return [who, runStage.value].filter(Boolean).join(" · ");
  const job = runLock.value?.activeJob;
  if (job?.title) return `${job.title}${typeof job.progress === "number" ? ` ${job.progress}%` : ""}`;
  if (runningJobTitle.value) return `${runningJobTitle.value} ${runningJobPct.value}%`;
  return who;
});
// Hover card line 1: 「正在跑：02A 资产 · 已跑 12 分钟」 (minutes; hours from 60 minutes on).
const nowMs = ref(Date.now());
function elapsedText(iso: string | null | undefined) {
  const start = iso ? Date.parse(iso) : Number.NaN;
  if (!Number.isFinite(start)) return "";
  const minutes = Math.max(0, Math.floor((nowMs.value - start) / 60000));
  if (minutes < 1) return stageBarLabel("runElapsedUnderMinute");
  if (minutes < 60) return stageBarLabel("runElapsedMinutes", { n: minutes });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? stageBarLabel("runElapsedHours", { h, m }) : stageBarLabel("runElapsedHoursOnly", { h });
}
const runNowLine = computed(() => {
  const subject = runStage.value || (runKind.value === "cli" ? "" : runJobName.value);
  const elapsed = elapsedText(runningNow.value?.startedAt || runLock.value?.holder?.started_at);
  return [subject ? stageBarLabel("runNow", { stage: subject }) : stageBarLabel("runNowUnknown"), elapsed].filter(Boolean).join(" · ");
});
const runLastError = computed(() => (hasChinese(run.value?.lastError_zh) ? run.value!.lastError_zh! : ""));
const runCommand = computed(() => {
  const cmd = runningNow.value?.startedBy === "cli" ? runningNow.value.command : null;
  return typeof cmd === "string" ? cmd.trim() : "";
});
// Title of the buttons greyed while running (one sentence; the hover card has the rest).
const readOnlyTip = computed(() => {
  if (!readOnly.value) return "";
  const kind = runKind.value;
  const title = runLock.value?.activeJob?.title;
  const who = kind === "cli" ? stageBarLabel("whoCli")
    : kind === "studio" ? stageBarLabel("whoStudio")
      : title ? stageBarLabel("whoJob", { title }) : stageBarLabel("whoJobUntitled");
  const stage = runStage.value ? stageBarLabel("readOnlyStage", { stage: runStage.value }) : "";
  return stageBarLabel("readOnlyTip", { who, stage });
});
// The one-line notice when the project turns read-only.
function runStartedMessage() {
  const kind = runKind.value;
  if (kind === "cli") return stageBarLabel("runStartedCli");
  if (kind === "studio") return stageBarLabel("runStartedStudio");
  const lock = runLock.value;
  const what = lock?.activeJob?.title ? stageBarLabel("whoJob", { title: lock.activeJob.title })
    : plainSource(lock) || stageBarLabel("whoJobUntitled");
  return stageBarLabel("runStartedJob", { what });
}

// Plain-http pages and older browsers have no navigator.clipboard: copy through a selected, hidden text area.
function copyBySelection(text: string) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

async function copyRunCommand() {
  const text = runCommand.value;
  if (!text) return;
  const copied = await writeClipboardText(text).then(() => true, () => copyBySelection(text));
  if (copied) ElMessage.success(stageBarLabel("copied"));
  else ElMessage.warning(stageBarLabel("copyFailed"));
}
const spendData = computed(() => spend.value ?? {
  knownUsd: ledger.cashUsd,
  unknownCount: ledger.unknownCount,
  subscriptionCount: ledger.subscriptionCount,
});
const spendLabel = computed(() => formatSpent(spendData.value));
const spendShortLabel = computed(() => {
  const { knownUsd, unknownCount } = spendData.value;
  if (knownUsd > 0 && unknownCount > 0) return `$${knownUsd.toFixed(2)} · +${unknownCount} 未知`;
  if (knownUsd > 0) return `$${knownUsd.toFixed(2)}`;
  return spendLabel.value;
});
const spendTip = computed(() => stageBarLabel("spendTip", {
  cash: spendData.value.knownUsd.toFixed(2),
  subs: spendData.value.subscriptionCount,
}));
const spendFullTip = computed(() => `${spendLabel.value}（${spendTip.value}）`);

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
  if (item.unit === "scene") return sceneLabel(item.id);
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
// The lock state on screen belongs to this project; a change seen for the same project is a run starting or ending
// (after switching to a project that is already running, nothing "started").
let lockShownFor = "";

function applyRunLock(next: RunLockView | null, projectId: string) {
  const known = lockShownFor === projectId;
  const wasReadOnly = readOnly.value;
  runLock.value = next;
  lockShownFor = projectId;
  const nowReadOnly = readOnly.value;
  publishRunState(projectId);
  if (!known) return;
  if (wasReadOnly && !nowReadOnly) void refreshCurrentGraph(projectId, true);
  else if (!wasReadOnly && nowReadOnly) ElMessage.warning({ message: runStartedMessage(), grouping: true });
}

// While running, the run's stage and spend are read from the graph every ~15 s (the canvas itself is left alone).
async function refreshRunSummary(projectId: string) {
  try {
    const graph = await c2dGet<GraphSummary>("graph", { projectId });
    if (projectId !== activeProjectId.value) return;
    applyProjectFields(graph, projectId);
    if (Date.now() - studioRunStore.summaryUpdatedAt > 12000) {
      await studioRunStore.loadRunSummary(projectId, { incremental: true });
    }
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
  const known = lockShownFor === projectId;
  const wasReadOnly = readOnly.value;
  stages.value = graph.stages || stages.value;
  runLock.value = graph.project?.runLock ?? null;
  lockShownFor = projectId;
  run.value = graph.project?.run ?? null;
  studioRunStore.syncRunActivity(projectId, graph);
  spend.value = graph.project?.spend ?? null;
  ledger.knownUsd = graph.ledger?.knownUsd ?? 0;
  ledger.cashUsd = graph.ledger?.cashUsd ?? ledger.knownUsd;
  ledger.subscriptionEquivalentUsd = graph.ledger?.subscriptionEquivalentUsd ?? 0;
  ledger.subscriptionCount = graph.ledger?.subscriptionCount ?? 0;
  ledger.unknownCount = graph.ledger?.unknownCount ?? 0;
  publishRunState(projectId);
  // A run that started between two lock polls can first show up in a live canvas refresh.
  if (known && !wasReadOnly && readOnly.value) ElMessage.warning({ message: runStartedMessage(), grouping: true });
}

function applyGraphSummary(graph: SyncResponse["graph"], projectId: string) {
  compileIssues.value = Array.isArray(graph.compileIssues) ? graph.compileIssues : [];
  offlineData.value = graph.project?.offlineData ?? null;
  beats02b.value = graph.beats02b || [];
  storyline.value = graph.storyline ?? null;
  callShots.value = Object.fromEntries((graph.calls04 ?? []).map(call => [call.callId, call.shotIds ?? []]));
  callOrder.value = (graph.calls04 ?? []).map(call => call.callId);
  studioRunStore.applyGraphFilm(projectId, graph);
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

// The C2D canvas file (each sync answers its name). A refresh never switches away from, or puts C2D cards into,
// another canvas file the user opened.
let c2dCanvasFile = "c2dCanvas.json";
const canvasKey = (id: string) => id.replaceAll("\\", "/").toLowerCase();
function onOtherCanvas() {
  const id = props.activeCanvasId?.() ?? "";
  return Boolean(id) && canvasKey(id) !== canvasKey(c2dCanvasFile);
}

// The sidecar places every story-line card, so each sync resets positions (user nodes are left alone).
// `external` (an automatic refresh): a drag that began while the sync was on its way keeps its place, and another
// canvas file the user switched to meanwhile stays open; the answer is then `deferred` and the caller tries again
// once the user is idle on the C2D canvas.
async function syncAndApply(
  projectId: string,
  opts: { reloadCanvasFile?: boolean; resetLayout?: boolean; view?: StorylineView; external?: boolean } = {},
): Promise<SyncResponse & { deferred?: boolean }> {
  const startedAt = Date.now();
  const synced = await http<SyncResponse>({
    method: "POST",
    url: "/api/c2d/syncCanvas",
    data: { projectId, resetLayout: !!opts.resetLayout, fallback: true, ...(opts.view ? { view: opts.view } : {}) },
  });
  const pid = synced.projectId || projectId;
  applyGraphSummary(synced.graph, pid);
  if (synced.canvasFileName) c2dCanvasFile = synced.canvasFileName;
  if (synced.workspaceDirectory && workspaceStore.project?.directory !== synced.workspaceDirectory) {
    await workspaceStore.openProject(synced.workspaceDirectory);
  }
  if (opts.external && (lastUserInputAt > startedAt || onOtherCanvas())) return { ...synced, deferred: true };
  if (opts.reloadCanvasFile && props.activateCanvas) {
    // A refused switch (a file operation is going on) must not drop the C2D cards into the canvas that is open.
    const opened = await props.activateCanvas(synced.canvasFileName).then(() => true, () => false);
    if (!opened) return synced;
  }
  if (onOtherCanvas()) return synced;
  props.applyExternalCanvas?.({
    // 兼容旧版 sidecar 返回的 toonflowCanvas 字段
    ...(synced.graph.code2verseCanvas ?? synced.graph.toonflowCanvas ?? {}),
    resetPositions: true,
  });
  if (synced.revision) lastAppliedRevision = { projectId: pid, revision: synced.revision };
  lastAppliedContent = synced.graph.contentRevision ? { projectId: pid, revision: synced.graph.contentRevision } : null;
  return synced;
}

function refreshCurrentGraph(projectId: string, reloadCanvasFile = true) {
  if (!projectId) return Promise.resolve();
  return queueSync(async () => {
    if (projectId !== activeProjectId.value) return;
    await syncAndApply(projectId, { reloadCanvasFile });
  }, true);
}

// A run outside the Studio (a terminal, a script) changes the project's files; the sidecar's project watcher then
// sends graphChanged {reason: "externalChange", revision, contentRevision, summary} at most every ~5 s. The canvas
// follows it while read-only too, but never under the user's hand: a sync puts the script / 02A / 05 cards back where
// the saved canvas file has them, and a drag is only saved ~0.5 s after it stops, so the refresh waits until nobody
// has pressed a pointer button or a key for 3 s (and a drag that starts during the sync is not undone). One pending
// refresh covers a burst of events; a revision the canvas already shows (e.g. right after a Studio job's own
// refresh) is skipped, and when only the run, spend or ledger moved (same contentRevision) only the stage bar
// follows, from the event's summary, without a sync.
const EXTERNAL_IDLE_MS = 3000;
// Pressing (a drag, a click, typing) counts as busy; a mouse just moving over the canvas does not.
const USER_INPUT_EVENTS = ["pointerdown", "pointermove", "keydown"] as const;
type AppliedRevision = { projectId: string; revision: string } | null;
type ExternalChange = { projectId: string; revision: string | null; contentRevision: string | null; summary: GraphSummary | null };
let lastAppliedRevision: AppliedRevision = null;
let lastAppliedContent: AppliedRevision = null;
let lastUserInputAt = 0;
let externalRefreshTimer: ReturnType<typeof setTimeout> | null = null;
// The newest announced change; the pending timer refreshes for it.
let pendingExternal: ExternalChange | null = null;

function isShown(applied: AppliedRevision, projectId: string, revision: string | null) {
  return Boolean(revision && applied?.projectId === projectId && applied.revision === revision);
}

function noteUserInput(ev: Event) {
  if (ev.type === "pointermove" && !(ev as PointerEvent).buttons) return;
  lastUserInputAt = Date.now();
}

function clearExternalRefresh() {
  pendingExternal = null;
  if (externalRefreshTimer) {
    clearTimeout(externalRefreshTimer);
    externalRefreshTimer = null;
  }
}

function runExternalRefresh() {
  // A hidden tab, or another canvas file the user opened, catches up once the C2D canvas is in view again (one
  // refresh for everything that happened meanwhile).
  const wait = document.visibilityState === "hidden" || onOtherCanvas() ? 2000 : lastUserInputAt + EXTERNAL_IDLE_MS - Date.now();
  if (wait > 0) {
    externalRefreshTimer = setTimeout(runExternalRefresh, wait);
    return;
  }
  externalRefreshTimer = null;
  const want = pendingExternal;
  pendingExternal = null;
  if (!want) return;
  queueSync(async () => {
    // Checked when the refresh runs, not when it was scheduled: a sync in flight may have shown this revision.
    if (want.projectId !== activeProjectId.value || isShown(lastAppliedRevision, want.projectId, want.revision)) return;
    if (want.summary && isShown(lastAppliedContent, want.projectId, want.contentRevision)) {
      applyProjectFields(want.summary, want.projectId);
      if (want.revision) lastAppliedRevision = { projectId: want.projectId, revision: want.revision };
      return;
    }
    const synced = await syncAndApply(want.projectId, { reloadCanvasFile: true, external: true });
    if (synced.deferred && !pendingExternal) scheduleExternalRefresh(want);
  }).catch(() => undefined);
}

function scheduleExternalRefresh(change: ExternalChange) {
  pendingExternal = change;
  if (!externalRefreshTimer) externalRefreshTimer = setTimeout(runExternalRefresh, 0);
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

function pendingItemsOf(level: PendingLevel) {
  return (storyline.value?.pending.items ?? []).filter(it => it.level === level);
}

// A collapsed section is opened first, then the canvas moves to the item's cards.
async function locatePending(item: PendingItem) {
  if (!item.visible && item.sectionId) {
    await queueViewOp({ op: "reveal", sectionId: item.sectionId });
    await waitForCanvas();
  }
  if (item.nodeIds.length) props.focusStage?.(`ids:${item.nodeIds.join(",")}`);
  else props.focusStage?.(item.stage);
}

// Free: only records the decision (artifacts/studio_decisions.json). The sidecar refuses an item that changed since
// the list was drawn, and a new review or take brings the item back as 「等你决定」.
async function decidePending(item: PendingItem, action: "accept" | "undo") {
  const pid = activeProjectId.value;
  if (!pid || !item.key || decidingKey.value) return;
  decidingKey.value = item.key;
  try {
    await c2dPost("pendingDecision", { projectId: pid, key: item.key, fingerprint: item.fingerprint, action });
    ElMessage.success(stageBarLabel(action === "accept" ? "acceptDone" : "acceptUndone"));
    await refreshCurrentGraph(pid, true);
  } catch (err) {
    ElMessage.error(errorMessage(stageBarLabel(action === "accept" ? "acceptFailed" : "undoFailed"), err));
    await refreshCurrentGraph(pid, true);
  } finally {
    decidingKey.value = "";
  }
}

function handleStorylineView(ev: Event) {
  const detail = (ev as CustomEvent<{ projectId?: string; op?: StorylineView }>).detail;
  if (!detail?.op || (detail.projectId && detail.projectId !== activeProjectId.value)) return;
  void queueViewOp(detail.op);
}

async function handleLocateTarget(ev: Event) {
  const detail = (ev as CustomEvent<{
    projectId?: string;
    shot?: string | null;
    callId?: string | null;
    sceneId?: string | null;
    assetId?: string | null;
    source?: string | null;
    fixLayer?: string | null;
  }>).detail;
  if (!detail || (detail.projectId && detail.projectId !== activeProjectId.value)) return;

  const shotId = detail.shot?.trim() || "";
  const callId = detail.callId?.trim() || "";
  const sceneId = detail.sceneId?.trim() || "";
  const assetId = detail.assetId?.trim() || "";
  const frames = storyline.value?.frames ?? [];

  let matchedSection: StorylineSection | null = null;
  const candidateShotIds = new Set<string>();
  if (shotId) candidateShotIds.add(shotId);
  if (callId && callShots.value[callId]?.length) {
    for (const s of callShots.value[callId]!) candidateShotIds.add(s);
  }
  if (!shotId && !callId && sceneId) {
    for (const beat of beats02b.value) {
      if (beat.sceneId === sceneId && beat.shotId) candidateShotIds.add(beat.shotId);
    }
  }

  for (const frame of frames) {
    for (const sec of frame.sections ?? []) {
      const hitsCall = Boolean(callId && sec.callIds?.includes(callId));
      const hitsShot = Boolean(sec.shotIds?.some(s => candidateShotIds.has(s)));
      if (hitsCall || hitsShot) {
        matchedSection = sec;
        if (!frame.expanded || !sec.expanded) {
          await queueViewOp({ op: "reveal", sectionId: sec.sectionId });
          await waitForCanvas();
        }
        break;
      }
    }
    if (matchedSection) break;
  }

  const nodeIds: string[] = [];
  if (callId) nodeIds.push(`c2d_rollout_${callId}`);
  for (const s of candidateShotIds) nodeIds.push(`c2d_beat_${s}`);
  if (sceneId && !nodeIds.length) {
    nodeIds.push(`c2d_02a_SCENE_${sceneId}_master`);
  }
  if (assetId) {
    nodeIds.push(`c2d_02a_${assetId}`, `c2d_02a_CHAR_${assetId}_front`, `c2d_02a_PROP_${assetId}`, `c2d_02a_SCENE_${assetId}_master`);
  }

  if (nodeIds.length && props.focusStage?.(`ids:${nodeIds.join(",")}`)) return;
  const layer = detail.fixLayer || detail.source || "";
  if (layer.includes("final_cut") || layer.includes("deliver")) props.focusStage?.("05");
  else if (layer.includes("generation") || callId) props.focusStage?.("04");
  else if (layer.includes("storyboard") || layer.includes("shot_package") || layer.includes("sync_03") || shotId || sceneId) props.focusStage?.("02B");
  else if (layer.includes("assets") || assetId) props.focusStage?.("02A");
  else props.focusStage?.("01");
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

// The browser reconnects a dropped stream by itself, but not one the server refused (502 while the sidecar
// restarts): that one is opened again after a pause.
const EVENTS_RETRY_MS = 5000;
let eventsRetryTimer: ReturnType<typeof setTimeout> | null = null;

function clearEventsRetry() {
  if (eventsRetryTimer) {
    clearTimeout(eventsRetryTimer);
    eventsRetryTimer = null;
  }
}

function connectEvents(projectId: string, reconnect = false) {
  eventSource?.close();
  eventSource = null;
  clearEventsRetry();
  if (!reconnect) clearExternalRefresh();
  if (!projectId) return;
  const es = new EventSource(`api/c2d/events?projectId=${encodeURIComponent(projectId)}`);
  // Every `ready` after the first (an automatic or a manual reconnect) catches up: changes during the gap were
  // not announced, and the sidecar's watcher took a silent first look again.
  let connectedBefore = reconnect;
  es.onerror = () => {
    if (es.readyState !== EventSource.CLOSED || eventSource !== es) return;
    clearEventsRetry();
    eventsRetryTimer = setTimeout(() => {
      eventsRetryTimer = null;
      if (eventSource === es) connectEvents(projectId, true);
    }, EVENTS_RETRY_MS);
  };
  es.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data) as {
        type?: string;
        projectId?: string | null;
        reason?: string;
        revision?: string | null;
        contentRevision?: string | null;
        summary?: GraphSummary | null;
        job?: { title?: string; progress?: number; status?: string; error?: string; message?: string };
      };
      if (msg.type === "ready") {
        if (connectedBefore) scheduleExternalRefresh({ projectId, revision: null, contentRevision: null, summary: null });
        connectedBefore = true;
      } else if (msg.type === "jobUpdate" && msg.job) {
        runningJobTitle.value = msg.job.title || stageBarLabel("running");
        runningJobPct.value = msg.job.progress ?? 0;
        void studioRunStore.loadRunSummary(projectId, { incremental: true });
      } else if (msg.type === "jobDone") {
        runningJobTitle.value = "";
        void refreshCurrentGraph(projectId, true);
        void studioRunStore.loadRunSummary(projectId, { incremental: true });
      } else if (msg.type === "jobError" && msg.job) {
        runningJobTitle.value = "";
        void studioRunStore.loadRunSummary(projectId, { incremental: true });
        // A stop the user asked for is not a failure: the sidecar sends it as jobError with status "cancelled".
        if (msg.job.status === "cancelled") {
          ElMessage.info(hasChinese(msg.job.message) ? msg.job.message! : stageBarLabel("jobCancelled"));
        } else {
          ElMessage.error(errorMessage(stageBarLabel("jobFailed"), msg.job.error));
        }
      } else if (msg.type === "graphChanged") {
        void studioRunStore.loadRunSummary(projectId, { incremental: true });
        if (msg.reason === "externalChange") {
          scheduleExternalRefresh({
            projectId,
            revision: msg.revision ?? null,
            contentRevision: msg.contentRevision ?? null,
            summary: msg.summary ?? null,
          });
        } else {
          void refreshCurrentGraph(projectId, true);
        }
      } else if (msg.type === "projectsChanged" && msg.projectId === projectId) {
        // A run of this project started, ended or moved on (sent while a home page is open): check the lock now
        // instead of on the next 5 s tick.
        void pollRunLock();
        void studioRunStore.loadRunSummary(projectId, { incremental: true });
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

// ---- 白模预演: the free TrumanMap board of one 03 location (a story frame's button sends c2dOpenTrumanMap; a
// storyboard card's 「调机位」 sends it with shotId and the board opens on that shot) ----
// The sidecar seeds each version once from 03 (trumanMapPrepare); upstream's sceneProject.vue edits it on its own
// private canvas. While it is open the AI fence answers the editor's model calls in the page. When it closes,
// trumanMapPull lists the 03 shots whose camera move the board changed and the write-back sheet lets the user write
// them back (the desk's own free apply, shot by shot); nothing flows back unasked.
// Local copies of node-shared's C2dOpenTrumanMapDetail and TrumanMapPrepared (the fields used here): the web app's
// typecheck resolves @code2verse/node-shared from the runtime checkout.
type TrumanMapOpenDetail = { projectId?: string; locationId?: string; sceneId?: string; boardIssue?: string | null; shotId?: string };
type TrumanMapBoardCamera = { shotId: string; cameraId: string; boardShotIds?: string[]; window?: [number, number] | null };
type TrumanMapBoard = {
  dir: string;
  generation: number;
  created: boolean;
  stale: boolean;
  approximate: string[];
  cameras: TrumanMapBoardCamera[];
  dropped: { shotId: string; reason: string | null }[];
};
// sceneProject.vue's `focus`: the shot's camera, its first seeded camera shot, and the 03 window start on the board.
type TrumanMapFocus = { cameraId: string; shotId?: string; start?: number };
// Same name as TRUMANMAP_CHANGED_EVENT in @code2verse/node-shared/c2dTrumanMap: the story frames reload the board status.
const TRUMANMAP_CHANGED_EVENT = "c2dTrumanMapChanged";
const TRUMANMAP_NOTICE_KEY = "c2d.trumanMapNotice.v1";
const trumanMapScene = defineAsyncComponent(() => import("@/pages/home/pages/trumanMap/sceneProject.vue").catch((err: unknown) => {
  ElMessage.error(errorMessage(stageBarLabel("trumanMapLoadFailed"), err));
  closeTrumanMap();
  throw err;
}));
const trumanMap = shallowRef<{ projectId: string; dir: string; locationId: string; sceneId?: string; focus?: TrumanMapFocus } | null>(null);
const writeBack = shallowRef<{ projectId: string; locationId: string; sceneId?: string; pull: TrumanMapPull; sceneName: string } | null>(null);
const writeBackVisible = ref(false);
let trumanMapOpening = false;
let liftAiFence: (() => void) | null = null;

function dropAiFence() {
  liftAiFence?.();
  liftAiFence = null;
}

/** The one-time notice of what the board is (free, AI off, nothing flows back yet); false when the user cancels. */
async function trumanMapNoticeAccepted() {
  try {
    if (localStorage.getItem(TRUMANMAP_NOTICE_KEY)) return true;
  } catch {
    // no storage: the notice shows every time
  }
  const keys = ["trumanMapNoticeFree", "trumanMapNoticeAi", "trumanMapNoticeKept", "trumanMapNoticeVersions"] as const;
  const ok = await ElMessageBox.confirm(h("div", keys.map(key => h("p", stageBarLabel(key)))), stageBarLabel("trumanMapNoticeTitle"), {
    confirmButtonText: stageBarLabel("trumanMapNoticeOk"),
    cancelButtonText: stageBarLabel("cancel"),
    distinguishCancelAndClose: true,
  }).then(() => true, () => false);
  if (ok) {
    try {
      localStorage.setItem(TRUMANMAP_NOTICE_KEY, "1");
    } catch {
      // shown again next time
    }
  }
  return ok;
}

/**
 * A new version with cameras only placed approximately or shots left out says so before the editor opens (a toast
 * would sit under the fullscreen editor).
 */
async function noteTrumanMapSeed(board: TrumanMapBoard) {
  if (!board.approximate.length && !board.dropped.length) return;
  const shot = (id: string) => shotLabel(id, beats02b.value);
  const lines = [stageBarLabel("trumanMapCreated", { n: board.generation })];
  if (board.approximate.length) lines.push(stageBarLabel("trumanMapApprox", { list: board.approximate.map(shot).join(stageBarLabel("listSep")) }));
  for (const row of board.dropped) {
    lines.push(hasChinese(row.reason) ? stageBarLabel("trumanMapDropped", { shot: shot(row.shotId), reason: row.reason! }) : stageBarLabel("trumanMapDroppedBare", { shot: shot(row.shotId) }));
  }
  await ElMessageBox.alert(h("div", lines.map(line => h("p", line))), stageBarLabel("trumanMapNoticeTitle"), {
    confirmButtonText: stageBarLabel("trumanMapOpen"),
  }).catch(() => undefined);
}

/** Open the latest version; when 03 changed since (or it cannot be read) the user picks the old one or a new one. */
async function openTrumanMap(detail: TrumanMapOpenDetail) {
  const pid = activeProjectId.value;
  const locationId = detail.locationId;
  if (!pid || !locationId || (detail.projectId && detail.projectId !== pid) || trumanMap.value || trumanMapOpening) return;
  trumanMapOpening = true;
  try {
    if (!(await trumanMapNoticeAccepted())) return;
    const prepare = (newGeneration: boolean) => c2dPost<TrumanMapBoard>("trumanMapPrepare", newGeneration
      ? { projectId: pid, locationId, newGeneration: true }
      : { projectId: pid, locationId });
    let board = await prepare(false);
    const issue = board.created ? "" : detail.boardIssue || "";
    if (!board.created && (board.stale || issue)) {
      const scene = sceneLabel(detail.sceneId) || locationId;
      const choice = await ElMessageBox.confirm(
        issue || stageBarLabel("trumanMapStale", { n: board.generation }),
        stageBarLabel(issue ? "trumanMapBrokenTitle" : "trumanMapStaleTitle", { scene }),
        {
          confirmButtonText: stageBarLabel("trumanMapNew", { n: board.generation + 1 }),
          cancelButtonText: stageBarLabel(issue ? "cancel" : "trumanMapOpenOld"),
          distinguishCancelAndClose: true,
          type: "warning",
        },
      ).then(() => "new" as const, (action: unknown) => (action === "cancel" && !issue ? "old" as const : null));
      if (!choice) return;
      if (choice === "new") board = await prepare(true);
    }
    if (board.created) {
      window.dispatchEvent(new CustomEvent(TRUMANMAP_CHANGED_EVENT, { detail: { projectId: pid } }));
      await noteTrumanMapSeed(board);
    }
    const focus = detail.shotId ? await trumanMapFocus(board, detail.shotId) : undefined;
    if (pid !== activeProjectId.value) return;
    // The fence goes on before the editor mounts and comes off after it unmounted (watch below, onUnmounted).
    liftAiFence ??= installAiFence(window);
    trumanMap.value = { projectId: pid, dir: board.dir, locationId, sceneId: detail.sceneId, focus };
  } catch (err) {
    ElMessage.error(errorMessage(stageBarLabel("trumanMapOpenFailed"), err));
  } finally {
    trumanMapOpening = false;
  }
}

/**
 * Where the board opens for a storyboard card: the shot's seeded camera (prepare's manifest rows, not the camera
 * name), its first camera shot and the 03 window start. A shot this version left out says so first and the whole
 * board opens.
 */
async function trumanMapFocus(board: TrumanMapBoard, shotId: string): Promise<TrumanMapFocus | undefined> {
  const row = board.cameras.find(item => item.shotId === shotId);
  if (row) return { cameraId: row.cameraId, shotId: row.boardShotIds?.[0], start: row.window?.[0] };
  const dropped = board.dropped.find(item => item.shotId === shotId);
  const shot = shotLabel(shotId, beats02b.value);
  const text = dropped && hasChinese(dropped.reason)
    ? stageBarLabel("trumanMapNoShotWhy", { shot, n: board.generation, reason: dropped.reason! })
    : stageBarLabel("trumanMapNoShot", { shot, n: board.generation });
  await ElMessageBox.alert(text, stageBarLabel("trumanMapNoticeTitle"), { confirmButtonText: stageBarLabel("trumanMapOpen") }).catch(() => undefined);
  return undefined;
}

/** The editor's close (it saved the board first), or a failed load. */
function closeTrumanMap() {
  const host = trumanMap.value;
  trumanMap.value = null;
  if (!host) return;
  window.dispatchEvent(new CustomEvent(TRUMANMAP_CHANGED_EVENT, { detail: { projectId: host.projectId } }));
  void offerWriteBack(host);
}

/** The write-back sheet when the board changed 03 shots; otherwise confirm the board was saved. */
async function offerWriteBack(host: { projectId: string; locationId: string; sceneId?: string }) {
  const checking = ElMessage({ message: stageBarLabel("writeBackChecking"), duration: 0 });
  try {
    const pull = await getTrumanMapPull(host.projectId, host.locationId);
    if (host.projectId !== activeProjectId.value) return;
    if (!pull.rows.some(row => row.changed)) {
      ElMessage.success(stageBarLabel("trumanMapSaved"));
      return;
    }
    writeBack.value = {
      projectId: host.projectId,
      locationId: host.locationId,
      sceneId: host.sceneId,
      pull,
      sceneName: sceneLabel(host.sceneId) || host.locationId,
    };
    writeBackVisible.value = true;
  } catch (err) {
    ElMessage.error(errorMessage(stageBarLabel("writeBackPullFailed"), err));
  } finally {
    checking.close();
  }
}

function reopenFromWriteBack() {
  const current = writeBack.value;
  if (!current || current.projectId !== activeProjectId.value) return;
  void openTrumanMap({ projectId: current.projectId, locationId: current.locationId, sceneId: current.sceneId });
}

function onWriteBackApplied() {
  const pid = writeBack.value?.projectId;
  if (pid) {
    window.dispatchEvent(new CustomEvent(TRUMANMAP_CHANGED_EVENT, { detail: { projectId: pid } }));
    void refreshCurrentGraph(pid, true);
  }
}

// 「在 3D 运镜台（高级）里细看」: the sheet saved the draft; reveal and focus the shot's card, which opens its desk.
async function routeDesk(shotId: string) {
  const pid = writeBack.value?.projectId;
  if (!pid || pid !== activeProjectId.value) return;
  const section = (storyline.value?.frames ?? []).flatMap(f => f.sections).find(sec => sec.shotIds?.includes(shotId));
  if (section && !section.expanded) {
    await queueViewOp({ op: "reveal", sectionId: section.sectionId });
    await waitForCanvas();
  }
  props.focusStage?.(`ids:c2d_beat_${shotId}`);
  emitC2dOpenCameraDesk({ projectId: pid, shotId });
}

watch(trumanMap, (host) => {
  if (!host) dropAiFence();
}, { flush: "post" });

function handleOpenTrumanMapEvent(ev: Event) {
  void openTrumanMap((ev as CustomEvent<TrumanMapOpenDetail>).detail ?? {});
}

// 「准备调机位」 (free, no AI) from a story frame (CAMERA_PREPARE_EVENT): a Stage 03 V4 previs is snapshotted once
// (sidecar job stage03_v4_snapshot, no AI, no render) before its layout boards open and its cameras can be edited.
// A second click while it runs follows the same job (preparePrevisSnapshot looks for a running one first).
const cameraPreparingIds = new Set<string>();
async function prepareCameraEdit(projectId: string) {
  if (!projectId || projectId !== activeProjectId.value || cameraPreparingIds.has(projectId)) return;
  cameraPreparingIds.add(projectId);
  const running = ElMessage({ message: stageBarLabel("cameraPrepareRunning"), duration: 0 });
  try {
    const outcome = await preparePrevisSnapshot(projectId);
    if (projectId === activeProjectId.value) ElMessage.success(outcome.message);
  } catch (err) {
    if (projectId === activeProjectId.value) ElMessage.error(errorMessage(stageBarLabel("cameraPrepareFailed"), err));
  } finally {
    running.close();
    cameraPreparingIds.delete(projectId);
    window.dispatchEvent(new CustomEvent(TRUMANMAP_CHANGED_EVENT, { detail: { projectId } }));
    void refreshCurrentGraph(projectId, true);
  }
}

function handlePrepareCameraEditEvent(ev: Event) {
  const pid = (ev as CustomEvent<{ projectId?: string }>).detail?.projectId;
  if (pid) void prepareCameraEdit(pid);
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
    void studioRunStore.loadRunSummary(pid, { incremental: true });
    watchActiveJobsUntilSettled(pid);
  }
}

function handleOpenAnimaticEvent(ev: Event) {
  const shotId = (ev as CustomEvent<{ shotId?: string }>).detail?.shotId;
  openAnimatic(shotId);
}

watch([activeProjectId, readOnly, callOrder] as const, ([pid, ro, co]) => {
  if (pid) studioRunStore.setProjectRuntimeMeta(pid, { readOnly: ro, callOrder: co });
}, { immediate: true });

watch(activeProjectId, (pid) => {
  if (!pid) return;
  connectEvents(pid);
  void studioRunStore.loadRunSummary(pid);
  if (lastAppliedRevision?.projectId !== pid) {
    void refreshCurrentGraph(pid, true);
  }
});

onMounted(() => {
  window.addEventListener("c2dRefresh", handleCustomRefresh);
  window.addEventListener("c2dOpenAnimatic", handleOpenAnimaticEvent);
  window.addEventListener("c2dStorylineView", handleStorylineView);
  window.addEventListener("c2dLocateTarget", handleLocateTarget);
  if (!props.embedded) window.addEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
  window.addEventListener("c2dOpenRevise", handleOpenReviseEvent);
  window.addEventListener("c2dOpenTrumanMap", handleOpenTrumanMapEvent);
  window.addEventListener(CAMERA_PREPARE_EVENT, handlePrepareCameraEditEvent);
  // A failed load used to leave the picker silently empty; say that the work could not be read.
  void loadProjectList().catch(err => ElMessage.error(errorMessage(stageBarLabel("projectListFailed"), err)));
  runLockTimer = setInterval(() => {
    nowMs.value = Date.now();
    void pollRunLock();
  }, 5000);
  for (const type of USER_INPUT_EVENTS) window.addEventListener(type, noteUserInput, { capture: true, passive: true });
});

onScopeDispose(() => {
  window.removeEventListener("c2dRefresh", handleCustomRefresh);
  window.removeEventListener("c2dOpenAnimatic", handleOpenAnimaticEvent);
  window.removeEventListener("c2dStorylineView", handleStorylineView);
  window.removeEventListener("c2dLocateTarget", handleLocateTarget);
  window.removeEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
  window.removeEventListener("c2dOpenRevise", handleOpenReviseEvent);
  window.removeEventListener("c2dOpenTrumanMap", handleOpenTrumanMapEvent);
  window.removeEventListener(CAMERA_PREPARE_EVENT, handlePrepareCameraEditEvent);
  for (const type of USER_INPUT_EVENTS) window.removeEventListener(type, noteUserInput, { capture: true });
  clearExternalRefresh();
  clearEventsRetry();
  stopAnimaticTimer();
  eventSource?.close();
  eventSource = null;
  if (jobPollTimer) {
    clearInterval(jobPollTimer);
    jobPollTimer = null;
  }
  if (runLockTimer) {
    clearInterval(runLockTimer);
    runLockTimer = null;
  }
});

// After the editor itself (children unmount first): the fence never outlives the stage bar.
onUnmounted(dropAiFence);
</script>

<style lang="scss" scoped>
.c2dStageBar {
  position: absolute;
  top: 64px;
  left: 15px;
  // As wide as its content (no empty stretch on wide screens), never wider than the canvas container.
  max-width: calc(100% - 30px);
  z-index: 6;
  min-height: 38px;
  height: auto;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  flex-wrap: wrap;
  row-gap: 6px;
  column-gap: 8px;
  padding: 5px 10px;
  box-sizing: border-box;
  border-radius: 10px;
  background: color-mix(in srgb, var(--el-bg-color-overlay) 92%, transparent);
  backdrop-filter: blur(10px);
  border: 1px solid var(--el-border-color-light);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12);
  pointer-events: auto;

  // Three balanced zones: project picker (left), stage pills + pending (center), view tools + actions (right).
  .leftCluster,
  .stagesCluster,
  .stagePillsGroup,
  .actionsZone,
  .viewCluster,
  .rightCluster {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    min-width: 0;

    > .el-button + .el-button {
      margin-left: 0;
    }
  }

  .stagePillsGroup {
    gap: 5px;
  }

  .actionsZone {
    gap: 8px;
  }

  .barDivider {
    width: 1px;
    height: 16px;
    background: var(--el-border-color);
    opacity: 0.7;
    flex-shrink: 0;
    margin: 0 2px;
  }

  .projectSelect {
    width: 186px;
  }

  .pendingGroup {
    display: inline-flex;
    align-items: center;
    gap: 5px;

    .pendingChip {
      display: inline-flex;
      align-items: center;
      height: 24px;
      padding: 0 8px;
      border-radius: 999px;
      border: 1px solid currentColor;
      background: var(--el-fill-color-blank);
      font-size: 11px;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 120ms ease;

      &:hover {
        background: color-mix(in srgb, currentColor 12%, var(--el-fill-color-blank));
      }

      &.blocked {
        color: #e5484d;
      }

      &.decide {
        color: #d97706;
      }

      &.stale {
        color: #8e4ec6;
      }

      &.accepted {
        color: #16a34a;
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
    max-width: 240px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stagePill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    padding: 0 8px;
    border-radius: 999px;
    border: 1px solid var(--el-border-color);
    background: var(--el-fill-color-blank);
    color: var(--el-text-color-regular);
    font-size: 11px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;

    &:hover {
      border-color: var(--el-border-color-hover);
      color: var(--el-text-color-primary);
    }

    &.active {
      border-color: var(--el-color-primary);
      background: color-mix(in srgb, var(--el-color-primary) 12%, var(--el-fill-color-blank));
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
    display: inline-flex;
    align-items: center;
    height: 24px;
    font-size: 11px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid var(--el-border-color-lighter);
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);
    white-space: nowrap;
  }
}

.projectOption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;

  .projectOptionTitle {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .projectOptionBadge {
    flex-shrink: 0;
    padding: 0 5px;
    border-radius: 4px;
    background: var(--el-fill-color);
    color: var(--el-text-color-secondary);
    font-size: 11px;
    line-height: 18px;
  }
}

// The running tag's hover card (teleported to body; scoped styles still reach it).
.pendingPopover {
  max-height: 360px;
  overflow-y: auto;

  .pendingHint {
    margin: 0 0 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .pendingRow {
    padding: 6px 0;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .pendingText {
    font-size: 12px;
    line-height: 1.5;

    b {
      margin-right: 6px;
    }
  }

  .pendingActions {
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    margin-top: 2px;
  }
}

.runPopover {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  font-size: 12px;
  line-height: 1.55;
  white-space: normal;
  word-break: break-word;

  p {
    margin: 0;
  }

  .runNow {
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  .runRule {
    color: var(--el-text-color-regular);
  }

  .runError {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  .copyCommand {
    padding: 0;
    height: auto;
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
