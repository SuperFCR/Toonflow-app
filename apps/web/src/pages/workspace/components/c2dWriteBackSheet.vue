<template>
  <section class="writeBackSheet" :aria-label="stageBarLabel('writeBackTitle', { scene: sceneName })">
    <h3 class="sheetTitle">{{ stageBarLabel("writeBackTitle", { scene: sceneName }) }}</h3>
    <div class="sheetBody">
      <p>{{ introText }}</p>
      <p v-if="pull.stale" class="warnText">{{ stageBarLabel("writeBackStale") }}</p>

      <div class="shotList">
        <section v-for="row in displayRows" :key="row.shotId" class="shotRow">
          <div class="rowHead">
            <transition name="uiSwap">
              <uiStateIcon v-if="rowIcon(row)" class="rowIcon" :state="rowIcon(row)!" />
            </transition>
            <el-checkbox
              v-if="!allBlocked"
              :class="{ iconShown: rowIcon(row) }"
              :modelValue="picked[row.shotId] ?? false"
              :disabled="!row.writable || running || finished"
              @update:modelValue="(value: string | number | boolean) => (picked[row.shotId] = Boolean(value))">
              <b>{{ shotName(row.shotId) }}</b>
            </el-checkbox>
            <b v-else>{{ shotName(row.shotId) }}</b>
            <span v-if="row.level" class="rowLevel">{{ isPromptLevel(row.level) ? stageBarLabel("writeBackLevelRef", { level: row.level }) : row.level }}</span>
            <span v-if="row.mode" class="rowMode" :class="row.mode">{{ stageBarLabel(row.mode === "exact" ? "writeBackExact" : "writeBackApprox") }}</span>
            <span class="rowState" :class="state[row.shotId]?.kind">
              <transition name="uiSwap" mode="out-in">
                <span :key="stateText(row)" :class="{ uiShimmer: state[row.shotId]?.kind === 'running' }">{{ stateText(row) }}</span>
              </transition>
            </span>
            <el-tooltip v-if="row.record" :content="stageBarLabel('writeBackDeskTip')" placement="top" :showArrow="false">
              <el-button size="small" text round :disabled="running" @click="openDesk(row)">{{ stageBarLabel("writeBackDesk") }}</el-button>
            </el-tooltip>
          </div>
          <p v-if="row.blockedReason" :class="{ warnText: !isPromptLevel(row.level) }">{{ row.blockedReason }}</p>
          <p v-if="row.mode">{{ modeText(row) }}</p>
          <p v-if="row.retimed && row.boardWindow" class="warnText">
            {{ stageBarLabel("writeBackRetimed", { board: span(row.boardWindow), window: span(row.window) }) }}
          </p>
          <p v-for="(note, i) in row.notesZh" :key="`n${i}`">{{ note }}</p>
          <p v-if="measured(row)">{{ stageBarLabel("writeBackMeasured") }}<span class="measured">{{ measured(row) }}</span></p>
          <p v-if="row.issues.length">{{ stageBarLabel("writeBackIssues") }}{{ issueNames(row) }}</p>
        </section>
      </div>

      <p v-if="skippedPromptSummary">{{ skippedPromptSummary }}</p>
      <p v-else-if="hasBlockedPromptRow">
        {{ editableSceneShots.length
          ? stageBarLabel("writeBackEditableHint", { shots: editableSceneShots.join(stageBarLabel("listSep")) })
          : stageBarLabel("writeBackNoEditableInScene") }}
      </p>

      <uiFold :open="finished || !!failure">
        <p :class="failure ? 'dangerText' : 'doneText'">{{ failure || stageBarLabel("writeBackAllDone") }}</p>
      </uiFold>
    </div>
    <footer class="sheetFooter">
      <el-button v-if="!finished" size="small" text round :disabled="running" @click="emit('reopenBoard')">{{ stageBarLabel("writeBackReopenBoard") }}</el-button>
      <transition name="uiSwap" mode="out-in">
        <div v-if="finished || failure || allBlocked" class="sheetActions">
          <el-button class="uiInkButton" size="small" @click="emit('close')">{{ stageBarLabel(finished || failure ? "writeBackClose" : "writeBackGotIt") }}</el-button>
        </div>
        <div v-else class="sheetActions">
          <el-button size="small" round :disabled="running" @click="emit('close')">{{ stageBarLabel("writeBackSkip") }}</el-button>
          <el-button class="uiInkButton" size="small" :loading="running" :disabled="!pickedRows.length" @click="writeBack">
            {{ stageBarLabel("writeBackApply") }}
          </el-button>
        </div>
      </transition>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  applyDeskPath,
  clearDeskDraft,
  previsApplyErrorLabel,
  saveDeskDraft,
} from "@code2verse/node-shared/c2dCameraEdit";
import { emitC2dRefresh } from "@code2verse/node-shared/c2dClient";
import type { TrumanMapPull, TrumanMapPullRow } from "@code2verse/node-shared/c2dTrumanMap";
import { issueLabel, wbTerm } from "@code2verse/node-shared/c2dWhitebox";
import uiFold from "@code2verse/node-shared/uiFold";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { readableError, stageBarLabel } from "./c2dStageBarLabels";

// The write-back sheet (TrumanMap board -> 03), at the bottom of the 「3D 预演」 tab: shown when a closed board changed
// 03 shots (GET trumanMapPull). Ticked shots go one by one through the desk's own apply (applyDeskPath: fixImpact ->
// previsApply -> job), stopping at the first failure; 「在 3D 运镜台（高级）里细看」 saves the board's path as a desk draft
// instead and asks the host to open the desk. While a shot is being written back its buttons are off, and the host is
// told (`running`) so it keeps the tab as it is. The host mounts a fresh sheet per pull.

const props = defineProps<{
  projectId: string;
  pull: TrumanMapPull;
  sceneName: string;
  shotName: (shotId: string) => string;
  callName: (callId: string) => string;
}>();

const emit = defineEmits<{
  /** The draft is saved; the host opens the shot's desk. */
  openDesk: [shotId: string];
  /** User wants to jump straight back into the layout board to keep adjusting. */
  reopenBoard: [];
  /** At least one shot was written back (the host refreshes). */
  applied: [shotIds: string[]];
  /** Done, skipped or understood: the host removes the sheet. */
  close: [];
  /** Writing back started (true) or ended (false). */
  running: [running: boolean];
}>();

type RowState = { kind: "waiting" | "running" | "done" | "failed"; text: string };

const rows = computed(() => props.pull.rows.filter(row => row.changed));
const isPromptLevel = (level?: string | null) => level === "L1" || level === "L2";
const actionRows = computed(() => rows.value.filter(row => !isPromptLevel(row.level)));
const promptOnlyRows = computed(() => rows.value.filter(row => isPromptLevel(row.level)));
// When L3/L4 shots changed too, keep the list focused on them and collapse touched L1/L2 shots into one quiet footnote.
const displayRows = computed(() => (actionRows.value.length ? actionRows.value : rows.value));
const skippedPromptSummary = computed(() => {
  if (!actionRows.value.length || !promptOnlyRows.value.length) return "";
  return stageBarLabel("writeBackSkippedL12", {
    n: promptOnlyRows.value.length,
    shots: promptOnlyRows.value.map(row => props.shotName(row.shotId)).join(stageBarLabel("listSep")),
  });
});
const writableRows = computed(() => rows.value.filter(row => row.writable));
const allBlocked = computed(() => rows.value.length > 0 && writableRows.value.length === 0);
const hasBlockedPromptRow = computed(() => !actionRows.value.length && rows.value.some(row => !row.writable && isPromptLevel(row.level)));
const editableSceneShots = computed(() =>
  props.pull.rows
    .filter(row => row.level === "L3" || row.level === "L4")
    .map(row => props.shotName(row.shotId)),
);
const introText = computed(() => {
  if (!allBlocked.value) return stageBarLabel("writeBackIntro");
  if (!actionRows.value.length && rows.value.every(row => isPromptLevel(row.level))) return stageBarLabel("writeBackAllBlockedL12");
  return stageBarLabel("writeBackAllBlocked");
});
// Exact and approximate rows start ticked; a row that cannot be written back cannot be ticked.
const picked = reactive<Record<string, boolean>>(Object.fromEntries(rows.value.map(row => [row.shotId, row.writable])));
const state = reactive<Record<string, RowState>>({});
const running = ref(false);
watch(running, value => emit("running", value));
const finished = ref(false);
const failure = ref("");
// Removed mid-run (another project): the shot being written finishes, no further shot starts and nothing is asked.
let disposed = false;
onUnmounted(() => {
  disposed = true;
});

const pickedRows = computed(() => rows.value.filter(row => row.writable && row.record && picked[row.shotId]));

function seconds(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, "");
}

function span(range: [number, number]) {
  return `${seconds(range[0])}–${seconds(range[1])}`;
}

function modeText(row: TrumanMapPullRow) {
  const n = row.keyframeCount;
  if (row.mode === "exact") return stageBarLabel("writeBackExactText", { n });
  const cm = ((row.residual?.pos_m ?? 0) * 100).toFixed(1);
  const deg = Math.max(row.residual?.ang_deg ?? 0, row.residual?.roll_deg ?? 0).toFixed(1);
  return stageBarLabel(row.withinTolerance === false ? "writeBackApproxOff" : "writeBackApproxText", { n, cm, deg });
}

function measured(row: TrumanMapPullRow) {
  return row.measuredTextZh || row.measuredText;
}

function issueNames(row: TrumanMapPullRow) {
  return [...new Set(row.issues.map(issue => issueLabel(issue.code)))].join(stageBarLabel("listSep"));
}

function stateText(row: TrumanMapPullRow) {
  return state[row.shotId]?.text ?? "";
}

/** The row's mark once it has a state; none while its checkbox is still the thing to use. */
function rowIcon(row: TrumanMapPullRow) {
  const kind = state[row.shotId]?.kind;
  if (kind) return ({ waiting: "idle", running: "running", done: "ok", failed: "bad" } as const)[kind];
  if (row.writable) return null;
  return isPromptLevel(row.level) ? "idle" : "warn";
}

function confirmMarked(callIds: string[]) {
  if (disposed) return Promise.resolve(false);
  return ElMessageBox.confirm(wbTerm("markedCallsHint").replace("{calls}", callIds.map(id => props.callName(id)).join(stageBarLabel("listSep"))),
    stageBarLabel("writeBackMarkedTitle"), {
      confirmButtonText: stageBarLabel("writeBackMarkedOk"),
      cancelButtonText: stageBarLabel("cancel"),
      type: "warning",
      closeOnClickModal: false,
      distinguishCancelAndClose: true,
    }).then(() => true, () => false);
}

async function writeBack() {
  if (running.value || !pickedRows.value.length) return;
  running.value = true;
  failure.value = "";
  const queue = pickedRows.value;
  for (const row of queue) state[row.shotId] = { kind: "waiting", text: stageBarLabel("writeBackWaiting") };
  const applied: string[] = [];
  try {
    for (const row of queue) {
      if (disposed) break;
      const sid = row.shotId;
      state[sid] = { kind: "running", text: "" };
      try {
        const outcome = await applyDeskPath(props.projectId, sid, "save", row.record, {
          onProgress: (text) => { state[sid] = { kind: "running", text }; },
          confirmMarked,
          onImpactChanged: () => ElMessage.warning(previsApplyErrorLabel("impact_changed")),
        });
        if (outcome.status === "declined") {
          state[sid] = { kind: "failed", text: stageBarLabel("writeBackDeclined") };
          failure.value = stageBarLabel("writeBackFailed", { shot: props.shotName(sid), reason: stageBarLabel("writeBackDeclined") });
          break;
        }
        if (!outcome.ok) {
          // render_failed: the camera is saved, the blockout was not recorded.
          const reason = outcome.message || previsApplyErrorLabel(outcome.code);
          state[sid] = { kind: "failed", text: reason };
          failure.value = stageBarLabel("writeBackFailed", { shot: props.shotName(sid), reason });
          applied.push(sid);
          break;
        }
        clearDeskDraft(props.projectId, sid);
        applied.push(sid);
        const warnings = (outcome.result?.apply?.warnings_zh ?? []).filter(Boolean);
        state[sid] = {
          kind: "done",
          text: warnings.length ? `${stageBarLabel("writeBackDone")}（${warnings.join("；")}）` : stageBarLabel("writeBackDone"),
        };
        if (warnings.length) ElMessage.warning({ message: warnings.join("；"), duration: 7000 });
      } catch (err) {
        const reason = readableError(err);
        state[sid] = { kind: "failed", text: reason || "" };
        failure.value = reason
          ? stageBarLabel("writeBackFailed", { shot: props.shotName(sid), reason })
          : stageBarLabel("writeBackFailedBare", { shot: props.shotName(sid) });
        break;
      }
    }
    for (const row of queue) if (state[row.shotId]?.kind === "waiting") delete state[row.shotId];
    if (!failure.value) finished.value = true;
  } finally {
    running.value = false;
    if (applied.length) {
      emitC2dRefresh(props.projectId);
      emit("applied", applied);
    }
  }
}

function openDesk(row: TrumanMapPullRow) {
  if (!row.record || running.value) return;
  saveDeskDraft(props.projectId, row.shotId, { keyframes: row.record.keyframes, interpolation: row.record.interpolation, basePatchSha: row.basePatchSha });
  ElMessage.info(stageBarLabel("writeBackDeskOpened", { shot: props.shotName(row.shotId) }));
  emit("openDesk", row.shotId);
}
</script>

<style lang="scss" scoped>
.writeBackSheet {
  display: flex;
  flex-direction: column;
  margin: 0 12px 12px;
  padding: 8px;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusShell);
  background: var(--uiShell);
  box-shadow: var(--uiShadow);
  font-size: 12px;
  line-height: 18px;
  color: var(--uiMuted);

  p { margin: 0; }

  .warnText { color: var(--uiWarn); }
  .dangerText { color: var(--uiBad); }
  .doneText { color: var(--uiOk); }

  .el-button {
    --el-button-size: 28px;

    flex: none;
    margin: 0;
  }

  .sheetTitle {
    flex: none;
    margin: 0;
    padding: 4px 8px 6px;
    font-size: 14px;
    font-weight: 600;
    line-height: 20px;
    color: var(--uiInk);
  }

  .sheetBody {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    overflow-y: auto;

    > :not(.shotList) {
      flex: none;
      padding-inline: 8px;
    }

    .shotList {
      flex: none;
      padding-inline: 14px;
      border: 1px solid var(--uiLine);
      border-radius: var(--uiRadiusCard);
      background: var(--uiCard);
    }

    // 图标和勾选框占同一格，正文与镜头名左对齐。
    .shotRow {
      padding-block: 8px;
      padding-inline-start: 24px;

      + .shotRow { border-top: 1px solid var(--uiLine); }

      > p { overflow-wrap: anywhere; }
      .measured { font-variant-numeric: tabular-nums; color: var(--el-text-color-regular); }

      .rowHead {
        position: relative;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0 10px;
        min-height: 28px;

        b {
          font-size: 13px;
          font-weight: 550;
          color: var(--uiInk);
        }

        .rowIcon {
          position: absolute;
          top: 6px;
          inset-inline-start: -25px;
        }

        .el-checkbox {
          height: 28px;
          margin-inline: -24px 0;

          :deep(.el-checkbox__input) { transition: opacity var(--uiFast); }
          :deep(.el-checkbox__label) { padding-inline-start: 10px; }
          &.iconShown :deep(.el-checkbox__input) { opacity: 0; }
        }

        .rowLevel { font-family: var(--uiMono); }
        .rowMode.approx { color: var(--uiWarn); }

        .rowState {
          flex: 1;
          min-width: 0;
          text-align: end;
          transition: color var(--uiBase);

          &.done { color: var(--uiOk); }
          &.failed { color: var(--uiBad); }
        }
      }
    }
  }

  .sheetFooter {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 8px 0 0;

    .sheetActions {
      display: flex;
      gap: 6px;
      margin-inline-start: auto;
    }
  }
}
</style>
