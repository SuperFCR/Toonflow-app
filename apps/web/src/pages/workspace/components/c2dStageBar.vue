<template>
  <header class="c2dStageBar" :class="{ compact }" role="region" :aria-label="stageBarLabel('barAria')">
    <div v-if="!embedded" class="cluster">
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
      <el-button text class="tool" :icon="IconPlus" @click="createVisible = true">{{ stageBarLabel("newScript") }}</el-button>
    </div>

    <div class="cluster">
      <!-- The film's progress as one line: a finished stage fills the link to the next; the selection slides between stages. -->
      <div ref="stageLine" class="stageLine">
        <span v-if="stageThumb" class="thumb" :style="stageThumb" aria-hidden="true" />
        <template v-for="(st, index) in stages" :key="st.id">
          <i v-if="index" class="link" :class="{ filled: stages[index - 1].status === 'done' }" aria-hidden="true" />
          <button
            type="button"
            class="stage"
            :class="[st.status, { active: activeStageId === st.id }]"
            :title="stageBarLabel('stageTip')"
            @click="navigateStage(st.id)">
            <uiStateIcon :state="stageIconStates[st.status] ?? 'idle'" />
            <span :class="{ uiShimmer: st.status === 'running' }">{{ stageName(st.id) }}</span>
          </button>
        </template>
      </div>

      <template v-if="storyline">
        <div class="cluster" role="group" :aria-label="stageBarLabel('pendingAria')">
          <!-- Each chip opens its list: every item can be located on the canvas; a 「等你决定」 item that only needs a
               look can be accepted as it is (free), and an accepted one undone. -->
          <transition-group name="uiRise">
            <span v-for="lv in pendingChips" :key="lv.level">
              <el-popover trigger="click" placement="bottom-start" width="min(420px, calc(100vw - 24px))" :showArrow="false" :popperStyle="popoverStyle">
                <template #reference>
                  <button type="button" class="chip" :class="lv.level" :title="stageBarLabel('pendingOpen', { label: lv.label })">
                    {{ lv.label }} <uiNumber :value="lv.count" /><IconChevronDown :size="14" aria-hidden="true" />
                  </button>
                </template>
                <div class="pendingPopover">
                  <p>{{ stageBarLabel(lv.level === "accepted" ? "acceptedHint" : lv.level === "decide" ? "decideHint" : "pendingHint") }}</p>
                  <transition-group name="uiRow" tag="ul">
                    <li v-for="item in pendingItemsOf(lv.level)" :key="item.key || `${item.stage}:${item.id}`" class="uiRow">
                      <div>
                        <div class="item">
                          <span class="what"><b>{{ pendingSubject(item) || stageName(item.stage) }}</b>{{ item.reason }}</span>
                          <el-button size="small" text @click="locatePending(item)">{{ stageBarLabel("locate") }}</el-button>
                          <el-button
                            v-if="item.level === 'decide' && item.acceptable"
                            size="small"
                            round
                            :loading="decidingKey === item.key"
                            :disabled="!!decidingKey"
                            @click="decidePending(item, 'accept')">{{ stageBarLabel("acceptAsIs") }}</el-button>
                          <el-button
                            v-if="item.level === 'accepted'"
                            size="small"
                            text
                            :loading="decidingKey === item.key"
                            :disabled="!!decidingKey"
                            @click="decidePending(item, 'undo')">{{ stageBarLabel("undoAccept") }}</el-button>
                        </div>
                      </div>
                    </li>
                  </transition-group>
                </div>
              </el-popover>
            </span>
            <span v-if="storyline.pending.counts.running" key="running" class="fact live">{{ stageBarLabel("running") }} <uiNumber :value="storyline.pending.counts.running" /></span>
            <span v-if="!pendingChips.length" key="none" class="fact">{{ stageBarLabel("noPending") }}</span>
          </transition-group>
        </div>
      </template>
    </div>

    <!-- Canvas view tools: icons for the layout, the line mode, the animatic. -->
    <div class="cluster">
      <template v-if="storyline">
        <el-button text class="tool" :icon="IconFold" :disabled="busy" :title="stageBarLabel('collapseAllTip')" :aria-label="stageBarLabel('collapseAll')" @click="queueViewOp({ op: 'collapseAll' })" />
        <el-button
          text
          class="tool"
          :icon="IconArrowsMaximize"
          :disabled="busy || !storyline.expandAllAllowed"
          :title="storyline.expandAllAllowed ? stageBarLabel('expandAllTip') : stageBarLabel('expandAllTooMany')"
          :aria-label="stageBarLabel('expandAll')"
          @click="queueViewOp({ op: 'expandAll' })" />
      </template>
      <el-button text class="tool" :icon="IconLayoutDistributeHorizontal" :title="stageBarLabel('relayoutTip')" :aria-label="stageBarLabel('relayout')" :loading="busy" @click="resetCanvasLayout" />
      <el-segmented
        :modelValue="studioRunStore.c2dEdgeMode"
        size="small"
        class="edgeSwitch"
        :options="edgeModeOptions"
        :title="stageBarLabel('edgeModeTip')"
        :aria-label="stageBarLabel('edgeModeTip')"
        @change="(mode: C2dEdgeMode) => studioRunStore.setC2dEdgeMode(mode)" />
      <el-button v-if="beats02b.length" text class="tool" :icon="IconPlayerPlay" :title="stageBarLabel('animaticTip')" :aria-label="stageBarLabel('animatic')" @click="openAnimatic()">
        <template v-if="!compact" #default>{{ stageBarLabel("animatic") }}</template>
      </el-button>
    </div>

    <!-- Run status, spend and actions. -->
    <div class="cluster run">
      <transition name="uiRise" mode="out-in">
        <div v-if="readOnly" key="running" class="cluster">
          <!-- A narrow hover card, not a screen-wide tooltip: what runs and for how long, the rule, an old failure in
               grey; the run's command only behind a copy button (never shown inline). -->
          <el-popover trigger="hover" placement="bottom" width="min(340px, calc(100vw - 24px))" :showArrow="false" :popperStyle="popoverStyle" @show="nowMs = Date.now()">
            <template #reference>
              <span class="runTag"><IconLock :size="14" aria-hidden="true" /><uiPill tone="live" :text="runTagText" /></span>
            </template>
            <div class="runPopover">
              <p class="runNow">{{ runNowLine }}</p>
              <p>{{ stageBarLabel("runRule") }}</p>
              <p v-if="runLastError">{{ runLastError }}</p>
              <el-button v-if="runCommand" size="small" round @click="copyRunCommand">{{ stageBarLabel("copyRunCommand") }}</el-button>
            </div>
          </el-popover>
          <el-button v-if="canStopRun" text class="tool stop" :icon="IconPlayerStop" :loading="stopping" @click="stopRun">{{ stageBarLabel("stop") }}</el-button>
        </div>
        <div v-else-if="run?.state === 'previs_ready'" key="previs" class="cluster">
          <el-tooltip :content="stageBarLabel('previsReadyTip')" placement="bottom" :showArrow="false">
            <uiPill tone="ok" :text="stageBarLabel('previsReady')" />
          </el-tooltip>
          <el-button v-if="!embedded" size="small" class="uiInkButton" @click="openRunDialog({ target: 'continue' })">{{ stageBarLabel("startFilm") }}</el-button>
        </div>
        <div v-else-if="(run?.state === 'stopped' || run?.state === 'failed') && run.stoppedReason_zh" key="ended" class="cluster">
          <el-tooltip :content="run.stoppedReason_zh" placement="bottom" :showArrow="false">
            <uiPill :tone="run.state === 'failed' ? 'bad' : 'plain'" :text="stageBarLabel('runEnded', { state: stageBarLabel(run.state === 'stopped' ? 'runStopped' : 'runFailed') })" />
          </el-tooltip>
        </div>
      </transition>
      <transition name="uiRise">
        <div v-if="compileIssues.length || offlineData?.found" class="cluster">
          <el-tooltip v-if="compileIssues.length" :content="compileIssuesTip" placement="bottom" :showArrow="false">
            <uiPill tone="bad" :text="stageBarLabel('compileIssues', { n: compileIssues.length })" />
          </el-tooltip>
          <template v-if="offlineData?.found">
            <el-tooltip :content="offlineTip" placement="bottom" :showArrow="false">
              <uiPill tone="warn" :text="stageBarLabel('offlineFound')" />
            </el-tooltip>
            <el-button
              v-if="offlineData.cleanup?.available"
              text
              class="tool"
              :disabled="readOnly"
              :loading="cleaningOffline"
              :title="readOnly ? readOnlyTip : offlineData.cleanup?.desc_zh || ''"
              @click="cleanOfflineData">{{ offlineData.cleanup?.label_zh || stageBarLabel("offlineCleanup") }}</el-button>
          </template>
        </div>
      </transition>
      <transition name="uiRise">
        <span v-if="runningJobTitle && !readOnly" class="fact live"><span class="uiShimmer">{{ runningJobTitle }}</span> <uiNumber :value="runningJobPct" :format="percent" /></span>
      </transition>

      <el-tooltip :content="spendFullTip" placement="bottom" :showArrow="false">
        <span class="spend">
          <transition name="uiSwap" mode="out-in"><span :key="spendShortLabel">{{ spendShortLabel }}</span></transition>
        </span>
      </el-tooltip>

      <el-button
        v-if="!embedded"
        size="small"
        round
        :class="{ uiInkButton: readOnly || run?.state !== 'previs_ready' }"
        :disabled="readOnly || !activeProjectId"
        :title="readOnly ? readOnlyTip : stageBarLabel('runButtonTip')"
        @click="openRunDialog({})">{{ stageBarLabel("runButton") }}</el-button>
      <el-button
        v-if="!hideAssistantToggle"
        text
        class="tool"
        :class="{ selected: agentVisible }"
        :icon="IconMessageCircle"
        @click="agentVisible = !agentVisible">{{ stageBarLabel("assistant") }}</el-button>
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
      <div>
        <input ref="scriptFileRef" type="file" accept=".txt,.md,.json" class="hiddenInput" @change="loadScriptFile" />
        <el-button :icon="IconUpload" round @click="scriptFileRef?.click()">导入本地剧本 (.txt / .md)</el-button>
      </div>
      <el-input
        v-model="newForm.scriptText"
        type="textarea"
        :rows="10"
        placeholder="可粘贴创意梗概、小说章节或完整剧本。完整剧本的对白将原样保留，场景头行会自动清理。" />
    </div>
    <template #footer>
      <el-button text round @click="createVisible = false">取消</el-button>
      <el-button class="uiInkButton" :loading="busy" @click="submitCreate">创建项目</el-button>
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
            <span :title="currentAnimaticBeat.shotId">{{ animaticShotLabel(currentAnimaticBeat) }}</span>
            <span v-if="animaticFraming(currentAnimaticBeat)" :title="[currentAnimaticBeat.shotSize, currentAnimaticBeat.cameraMotion].filter(Boolean).join(' · ')">{{ animaticFraming(currentAnimaticBeat) }}</span>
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
        <el-button text class="tool" :icon="IconPlayerSkipBack" :disabled="animaticIdx <= 0" :title="stageBarLabel('prevShot')" :aria-label="stageBarLabel('prevShot')" @click="stepAnimatic(-1)" />
        <el-button class="uiInkButton" :icon="animaticPlaying ? IconPlayerPauseFilled : IconPlayerPlayFilled" @click="toggleAnimaticPlay">{{ stageBarLabel(animaticPlaying ? "pause" : "play") }}</el-button>
        <el-button text class="tool" :icon="IconPlayerSkipForward" :disabled="animaticIdx >= beats02b.length - 1" :title="stageBarLabel('nextShot')" :aria-label="stageBarLabel('nextShot')" @click="stepAnimatic(1)" />
        <transition name="uiSwap" mode="out-in"><span :key="currentAnimaticBeat.shotId" class="goal">{{ currentAnimaticBeat.goal }}</span></transition>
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
import uiNumber from "@code2verse/node-shared/uiNumber";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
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
import { CAMERA_PREPARE_EVENT, emitC2dTrumanMapChanged } from "@code2verse/node-shared/c2dTrumanMap";
import { preparePrevisSnapshot } from "@code2verse/node-shared/c2dCameraEdit";
import { useStudioRunStore, type C2dEdgeMode, type RunLedgerEntry } from "@/stores/studioRun";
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
  ElSegmented,
  ElSelect,
  ElTooltip,
} from "element-plus";
import {
  IconChevronDown,
  IconFold,
  IconLayoutDistributeHorizontal,
  IconLock,
  IconMessageCircle,
  IconPlayerPauseFilled,
  IconPlayerPlay,
  IconPlayerPlayFilled,
  IconPlayerSkipBack,
  IconPlayerSkipForward,
  IconPlayerStop,
  IconPlus,
  IconUpload,
  IconArrowsMaximize,
} from "@tabler/icons-vue";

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
  /** True when the canvas moved to the cards (an `ids:` jump found one). */
  focusStage?: (stageId: string) => boolean | void;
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
const stageIconStates: Record<string, "running" | "ok" | "warn" | "bad"> = { done: "ok", running: "running", paused: "warn", warning: "warn", failed: "bad" };
// One selection mark for the whole stage line: it follows the active stage. `compact`: a narrow pane, the bar keeps to two rows.
const stageLine = useTemplateRef<HTMLElement>("stageLine");
const stageThumb = ref<{ width: string; transform: string }>();
const compact = ref(false);
const percent = (value: number) => `${Math.round(value)}%`;
const popoverStyle = { padding: "12px 14px", background: "var(--uiCard)", borderColor: "var(--uiLine)", borderRadius: "var(--uiRadiusCard)", boxShadow: "var(--uiShadowFloat)" };
function placeStageThumb() {
  const active = stageLine.value?.querySelector<HTMLElement>(".stage.active");
  stageThumb.value = active ? { width: `${active.offsetWidth}px`, transform: `translateX(${active.offsetLeft}px)` } : undefined;
}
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
const edgeModeOptions = computed(() => [
  { label: stageBarLabel("edgeSmart"), value: "smart" },
  { label: stageBarLabel("edgeAll"), value: "all" },
  { label: stageBarLabel("edgeNone"), value: "none" },
]);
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
// The 02A groups drawn collapsed (header only) in the canvas last applied, with the cards they hold (newer sidecars).
let collapsedAssetGroups: { frameId: string; cardIds: string[] }[] = [];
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
  // 兼容旧版 sidecar 返回的 toonflowCanvas 字段
  const canvas = synced.graph.code2verseCanvas ?? synced.graph.toonflowCanvas ?? {};
  collapsedAssetGroups = collapsedAssetGroupsOf(canvas.nodes);
  props.applyExternalCanvas?.({ ...canvas, resetPositions: true });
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

function collapsedAssetGroupsOf(nodes: unknown[] = []) {
  return nodes.flatMap((node) => {
    const { id, data } = (node ?? {}) as { id?: string; data?: { c2d?: { frameId?: string; cardIds?: string[]; expanded?: boolean } } };
    const info = data?.c2d;
    return id?.startsWith("c2d_frame_02a_") && info?.frameId && info.expanded === false
      ? [{ frameId: info.frameId, cardIds: info.cardIds ?? [] }]
      : [];
  });
}

/** A 02A card (c2d_02a_<cardId>) in a collapsed group is not on the canvas: its group is opened first. */
async function openAssetGroupOf(nodeIds: string[]) {
  const cardIds = new Set(nodeIds.filter(id => id.startsWith("c2d_02a_")).map(id => id.slice("c2d_02a_".length)));
  const group = collapsedAssetGroups.find(g => g.cardIds.some(id => cardIds.has(id)));
  if (!group) return;
  await queueViewOp({ op: "toggleFrame", frameId: group.frameId, expanded: true });
  await waitForCanvas();
}

function pendingItemsOf(level: PendingLevel) {
  return (storyline.value?.pending.items ?? []).filter(it => it.level === level);
}

// A collapsed section or 02A group is opened first, then the canvas moves to the item's cards.
async function locatePending(item: PendingItem) {
  if (!item.visible && item.sectionId) {
    await queueViewOp({ op: "reveal", sectionId: item.sectionId });
    await waitForCanvas();
  }
  await openAssetGroupOf(item.nodeIds);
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

  await openAssetGroupOf(nodeIds);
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
    emitC2dTrumanMapChanged(projectId);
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

// The film-order shots go along (shotRefs): the 3D tab names shots as the storyboard cards do (「第 4 场第 3 镜」).
watch([activeProjectId, readOnly, callOrder, beats02b] as const, ([pid, ro, co, beats]) => {
  if (pid) studioRunStore.setProjectRuntimeMeta(pid, { readOnly: ro, callOrder: co, shotRefs: beats.map(b => ({ shotId: b.shotId, sceneId: b.sceneId })) });
}, { immediate: true });

watch(activeProjectId, (pid) => {
  if (!pid) return;
  connectEvents(pid);
  void studioRunStore.loadRunSummary(pid);
  if (lastAppliedRevision?.projectId !== pid) {
    void refreshCurrentGraph(pid, true);
  }
});

const barPane = () => stageLine.value?.closest(".c2dStageBar")?.parentElement;
const barResize = new ResizeObserver(() => {
  compact.value = (barPane()?.clientWidth ?? Infinity) < 900;
  placeStageThumb();
});
watch([activeStageId, compact], placeStageThumb, { flush: "post" });

onMounted(() => {
  for (const el of [stageLine.value, barPane()]) if (el) barResize.observe(el);
  window.addEventListener("c2dRefresh", handleCustomRefresh);
  window.addEventListener("c2dOpenAnimatic", handleOpenAnimaticEvent);
  window.addEventListener("c2dStorylineView", handleStorylineView);
  window.addEventListener("c2dLocateTarget", handleLocateTarget);
  if (!props.embedded) window.addEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
  window.addEventListener("c2dOpenRevise", handleOpenReviseEvent);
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
  barResize.disconnect();
  window.removeEventListener("c2dRefresh", handleCustomRefresh);
  window.removeEventListener("c2dOpenAnimatic", handleOpenAnimaticEvent);
  window.removeEventListener("c2dStorylineView", handleStorylineView);
  window.removeEventListener("c2dLocateTarget", handleLocateTarget);
  window.removeEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
  window.removeEventListener("c2dOpenRevise", handleOpenReviseEvent);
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
</script>

<style lang="scss" scoped>
.c2dStageBar {
  position: absolute;
  top: 64px;
  left: 15px;
  // As wide as its content (no empty stretch on wide screens), never wider than the canvas container.
  max-width: calc(100% - 30px);
  z-index: 6;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  padding: 5px 10px 5px 6px;
  box-sizing: border-box;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusCard);
  background: var(--uiCard);
  box-shadow: var(--uiShadowFloat);
  color: var(--el-text-color-regular);
  font-size: 12px;
  pointer-events: auto;

  button:focus-visible {
    outline: 2px solid var(--uiLive);
    outline-offset: -2px;
  }

  .cluster {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    min-width: 0;
  }

  // On a second row the status and spend keep to the far end.
  .run {
    margin-inline-start: auto;

    .el-button {
      flex: none;
      height: 28px;
      margin: 0;
    }
  }

  // The project name reads as a title: no field frame inside the bar until hovered.
  .projectSelect {
    width: 186px;

    :deep(.el-select__wrapper) {
      min-height: 28px;
      background: none;
      box-shadow: none;
      font-weight: 600;
      transition: background-color var(--uiFast);

      &:hover, &.is-focused { background: var(--el-fill-color-light); }
      &.is-focused { box-shadow: inset 0 0 0 1px var(--uiLive); }
    }

    :deep(.el-select__placeholder:not(.is-transparent)) { color: var(--uiInk); }
  }

  .stageLine {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;

    .thumb {
      position: absolute;
      inset-block: 0;
      left: 0;
      border-radius: var(--ui-radius);
      background: color-mix(in srgb, var(--uiLive) 13%, transparent);
      transition: transform var(--uiSlow) var(--uiEase), width var(--uiSlow) var(--uiEase);
    }

    .link {
      position: relative;
      flex: 0 1 16px;
      min-width: 4px;
      height: 1.5px;
      border-radius: 999px;
      background: var(--uiLineStrong);

      &::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        background: var(--uiOk);
        transform: scaleX(0);
        transform-origin: left;
        transition: transform var(--uiSlow) var(--uiEase);
      }

      &:dir(rtl)::after { transform-origin: right; }
      &.filled::after { transform: none; }
    }
  }

  .stage {
    position: relative;
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 7px;
    border: 0;
    border-radius: var(--ui-radius);
    background: none;
    color: var(--uiMuted);
    font: 550 12px/1 var(--uiFont);
    white-space: nowrap;
    cursor: pointer;
    transition: color var(--uiFast), background-color var(--uiFast), transform var(--uiFast) var(--uiEase);

    &:not(.active):hover { background: var(--el-fill-color-light); }
    &:active { transform: scale(0.97); }
    &:is(.done, .running, .paused, .warning, .failed) { color: var(--el-text-color-regular); }
    &.active { color: var(--uiInk); }

    .uiStateIcon { width: 14px; height: 14px; }
  }

  .chip {
    --chipTone: var(--uiMuted);

    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 7px 0 10px;
    border: 0;
    border-radius: var(--uiRadiusPill);
    background: color-mix(in srgb, var(--chipTone) 11%, transparent);
    color: var(--chipTone);
    font: 550 12px/1 var(--uiFont);
    white-space: nowrap;
    cursor: pointer;
    transition: background-color var(--uiFast), transform var(--uiFast) var(--uiEase);

    &:hover { background: color-mix(in srgb, var(--chipTone) 19%, transparent); }
    &:active { transform: scale(0.97); }

    &.blocked { --chipTone: var(--uiBad); }
    &.decide { --chipTone: var(--uiWarn); }
    &.accepted { --chipTone: var(--uiOk); }

    svg { transition: transform var(--uiBase) var(--uiEase); }
    &[aria-expanded="true"] svg { transform: rotate(180deg); }
  }

  .fact {
    padding-inline: 4px;
    white-space: nowrap;
    color: var(--uiMuted);

    &.live { color: var(--uiLive); }
  }

  .uiNumber,
  .spend { font-family: var(--uiMono); }

  // The line mode: a track with one sliding thumb.
  .edgeSwitch {
    --el-segmented-padding: 2px;
    --el-segmented-bg-color: var(--uiShell);
    --el-segmented-color: var(--uiMuted);
    --el-segmented-item-selected-bg-color: var(--uiCard);
    --el-segmented-item-selected-color: var(--uiInk);
    --el-segmented-item-hover-color: var(--uiInk);
    --el-segmented-item-hover-bg-color: transparent;
    --el-segmented-item-active-bg-color: transparent;

    min-height: 28px;
    border-radius: var(--ui-radius);
    box-shadow: inset 0 0 0 1px var(--uiLine);
    font-size: 12px;
    font-weight: 550;

    :deep(.el-segmented__item-selected) {
      box-shadow: 0 0 0 1px var(--uiLineStrong), var(--uiShadow);
      transition: transform var(--uiSlow) var(--uiEase), width var(--uiSlow) var(--uiEase);

      &.is-focus-visible::before { outline-color: var(--uiLive); }
    }
  }

  .runTag {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    height: 28px;
    color: var(--uiFaint);
    cursor: default;
  }

  .uiPill { max-width: 200px; }

  .spend {
    max-width: 190px;
    padding-inline: 4px;
    overflow: hidden;
    color: var(--uiMuted);
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  // Narrow pane: stages and pending on one row, tools and run on the next; long status texts give way (full on hover).
  &.compact {
    .projectSelect { width: 140px; }
    .link { flex-basis: 6px; }
    .stage { padding: 0 5px; }
    .uiPill { min-width: 56px; }

    .chip {
      padding-inline: 10px;

      svg { display: none; }
    }

    .run {
      flex: 1 1 300px;
      justify-content: flex-end;

      &, .cluster { flex-wrap: nowrap; }
    }
  }
}

// A quiet button: no frame until hovered (the bar and the animatic's controls).
.tool.el-button {
  --el-button-text-color: var(--uiMuted);
  --el-button-hover-text-color: var(--uiInk);
  --el-button-active-text-color: var(--uiInk);

  min-width: 28px;
  height: 28px;
  margin: 0;
  padding: 0 7px;
  font-size: 12px;
  font-weight: 550;

  :deep(.el-icon) { font-size: 16px; }
  :deep(.el-icon svg) { stroke-width: 1.75; }

  &.selected {
    background: color-mix(in srgb, var(--uiLive) 13%, transparent);
    color: var(--uiInk);
  }

  &.stop { --el-button-hover-text-color: var(--uiBad); }
}

.projectOption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;

  .projectOptionTitle {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .projectOptionBadge {
    flex-shrink: 0;
    color: var(--uiMuted);
    font-size: 12px;
  }
}

// Popover contents are teleported to body; scoped styles still reach them.
.pendingPopover {
  max-height: 360px;
  overflow-y: auto;
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;

  p {
    margin: 0 0 6px;
    font-size: 12px;
    line-height: 18px;
    color: var(--uiMuted);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 7px 0;
    border-top: 1px solid var(--uiLine);

    .el-button { flex: none; margin: 0; }
  }

  .what {
    flex: 1;
    min-width: 0;
    color: var(--el-text-color-regular);

    b {
      margin-inline-end: 8px;
      font-weight: 600;
      color: var(--uiInk);
    }
  }
}

.runPopover {
  display: grid;
  justify-items: start;
  gap: 6px;
  font-size: 12px;
  line-height: 18px;
  color: var(--uiMuted);
  overflow-wrap: anywhere;

  p { margin: 0; }

  .runNow {
    font-size: 13px;
    font-weight: 600;
    color: var(--uiInk);
  }
}

.createForm {
  display: grid;
  gap: 16px;

  .createHint {
    margin: 0;
    line-height: 20px;
    color: var(--uiMuted);
  }

  .formRow {
    display: flex;
    align-items: center;
    gap: 12px;

    > span:first-child {
      flex: none;
      font-weight: 550;
      color: var(--uiInk);
    }
  }

  .hiddenInput { display: none; }
}

.animaticBody {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;

  // A screen: dark in both themes, so are the texts on it.
  .animaticStage {
    position: relative;
    display: grid;
    place-items: center;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: var(--uiRadiusCard);
    background: #0c0d0e;
    color: #f3f4f6;
  }

  .animaticImg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;

    &.plate { opacity: 0.7; }
  }

  .animaticSlate {
    display: grid;
    gap: 12px;
    max-width: 90%;
    padding: 24px;

    .slateTop {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      font-size: 12px;
      opacity: 0.65;
    }

    .slateGoal {
      margin: 0;
      font-size: 14px;
      line-height: 22px;
    }
  }

  // Top edge, so it never covers the video controls.
  .animaticHud {
    position: absolute;
    inset: 10px 10px auto;
    display: grid;
    gap: 3px;
    padding: 6px 12px;
    border-radius: var(--ui-radius);
    background: rgb(12 13 14 / 72%);
    backdrop-filter: blur(8px);
    font-size: 12px;

    .hudRow {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .hudPrims {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      opacity: 0.75;
    }

    .hudError { color: color-mix(in srgb, var(--uiBad) 60%, #fff); }
    .hudWarn, .lcutChip { color: color-mix(in srgb, var(--uiWarn) 60%, #fff); }
    .lcutChip { margin-inline-start: auto; }
  }

  .animaticControls {
    display: flex;
    align-items: center;
    gap: 6px;

    .el-button { margin: 0; }

    .goal {
      min-width: 0;
      margin-inline-start: 6px;
      overflow: hidden;
      color: var(--uiMuted);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .animaticStrip {
    display: flex;
    gap: 4px;
    padding-bottom: 4px;
    overflow-x: auto;

    .stripChip {
      display: grid;
      flex: none;
      justify-items: center;
      gap: 2px;
      padding: 6px 10px;
      border: 0;
      border-radius: var(--ui-radius);
      background: none;
      color: var(--uiMuted);
      font: 550 12px/16px var(--uiFont);
      cursor: pointer;
      transition: color var(--uiBase), background-color var(--uiBase), transform var(--uiFast) var(--uiEase);

      &:hover { background: var(--el-fill-color-light); }
      &:active { transform: scale(0.97); }

      &:focus-visible {
        outline: 2px solid var(--uiLive);
        outline-offset: -2px;
      }

      &.current {
        background: color-mix(in srgb, var(--uiLive) 13%, transparent);
        color: var(--uiInk);
      }

      small {
        font: 11px/14px var(--uiMono);
        opacity: 0.75;
      }
    }
  }
}
</style>
