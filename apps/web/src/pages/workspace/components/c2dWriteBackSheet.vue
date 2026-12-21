<template>
  <section class="writeBackSheet" :aria-label="stageBarLabel('writeBackTitle', { scene: sceneName })">
    <h3 class="sheetTitle">{{ stageBarLabel("writeBackTitle", { scene: sceneName }) }}</h3>
    <div class="sheetBody">
      <p class="introText">{{ introText }}</p>
      <p v-if="pull.stale" class="warnText">{{ stageBarLabel("writeBackStale") }}</p>

      <section v-for="row in displayRows" :key="row.shotId" class="shotRow" :class="{ blocked: !row.writable }">
        <div class="rowHead">
          <el-checkbox
            v-if="!allBlocked"
            :modelValue="picked[row.shotId] ?? false"
            :disabled="!row.writable || running || finished"
            @update:modelValue="(value: string | number | boolean) => (picked[row.shotId] = Boolean(value))">
            <b>{{ shotName(row.shotId) }}</b>
          </el-checkbox>
          <b v-else class="shotTitle">{{ shotName(row.shotId) }}</b>
          <el-tag
            v-if="row.level"
            size="small"
            :type="isPromptLevel(row.level) ? 'info' : 'primary'"
            effect="plain">
            {{ isPromptLevel(row.level) ? stageBarLabel("writeBackLevelRef", { level: row.level }) : row.level }}
          </el-tag>
          <el-tag v-if="row.mode" size="small" :type="row.mode === 'exact' ? 'success' : 'warning'" effect="plain">
            {{ stageBarLabel(row.mode === "exact" ? "writeBackExact" : "writeBackApprox") }}
          </el-tag>
          <span class="rowState" :class="state[row.shotId]?.kind">{{ stateText(row) }}</span>
          <el-tooltip v-if="row.record" :content="stageBarLabel('writeBackDeskTip')" placement="top" :showArrow="false">
            <el-button size="small" text type="primary" :disabled="running" @click="openDesk(row)">{{ stageBarLabel("writeBackDesk") }}</el-button>
          </el-tooltip>
        </div>
        <p v-if="row.blockedReason" class="dangerText">{{ row.blockedReason }}</p>
        <p v-if="row.mode" class="mutedText">{{ modeText(row) }}</p>
        <p v-if="row.retimed && row.boardWindow" class="warnText">
          {{ stageBarLabel("writeBackRetimed", { board: span(row.boardWindow), window: span(row.window) }) }}
        </p>
        <p v-for="(note, i) in row.notesZh" :key="`n${i}`" class="mutedText">{{ note }}</p>
        <p v-if="measured(row)" class="measuredText">
          <span class="mutedText">{{ stageBarLabel("writeBackMeasured") }}</span>{{ measured(row) }}
        </p>
        <p v-if="row.issues.length" class="mutedText">
          {{ stageBarLabel("writeBackIssues") }}{{ issueNames(row) }}
        </p>
      </section>

      <p v-if="skippedPromptSummary" class="skippedHint">{{ skippedPromptSummary }}</p>
      <p v-else-if="hasBlockedPromptRow" class="editableHint">
        {{ editableSceneShots.length
          ? stageBarLabel("writeBackEditableHint", { shots: editableSceneShots.join(stageBarLabel("listSep")) })
          : stageBarLabel("writeBackNoEditableInScene") }}
      </p>

      <p v-if="failure" class="dangerText">{{ failure }}</p>
      <p v-else-if="finished" class="doneText">{{ stageBarLabel("writeBackAllDone") }}</p>
    </div>
    <footer class="sheetFooter">
      <el-button v-if="!finished" size="small" text :disabled="running" @click="emit('reopenBoard')">{{ stageBarLabel("writeBackReopenBoard") }}</el-button>
      <div class="sheetFooterRight">
        <template v-if="finished || failure">
          <el-button size="small" type="primary" @click="emit('close')">{{ stageBarLabel("writeBackClose") }}</el-button>
        </template>
        <template v-else-if="allBlocked">
          <el-button size="small" type="primary" @click="emit('close')">{{ stageBarLabel("writeBackGotIt") }}</el-button>
        </template>
        <template v-else>
          <el-button size="small" :disabled="running" @click="emit('close')">{{ stageBarLabel("writeBackSkip") }}</el-button>
          <el-button size="small" type="primary" :loading="running" :disabled="!pickedRows.length" @click="writeBack">
            {{ stageBarLabel("writeBackApply") }}
          </el-button>
        </template>
      </div>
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
  gap: 8px;
  min-height: 0;
  padding: 10px 12px;
  border-top: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  font-size: 13px;

  p {
    margin: 0;
    line-height: 1.5;
  }

  .sheetTitle {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  .sheetBody {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;

    .introText {
      color: var(--el-text-color-regular);
    }

    .shotRow {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 10px 12px;
      border: 1px solid var(--el-border-color);
      border-radius: 8px;

      &.blocked {
        background: var(--el-fill-color-lighter);
      }

      .rowHead {
        display: flex;
        align-items: center;
        gap: 8px;

        .shotTitle {
          color: var(--el-text-color-primary);
          font-size: 14px;
        }

        .rowState {
          flex: 1;
          min-width: 0;
          color: var(--el-text-color-secondary);
          font-size: 12px;
          text-align: right;

          &.done {
            color: var(--el-color-success);
          }

          &.failed {
            color: var(--el-color-danger);
          }

          &.running {
            color: var(--el-color-primary);
          }
        }
      }

      .measuredText {
        word-break: break-word;
      }
    }

    .editableHint {
      padding: 8px 12px;
      border-radius: 8px;
      background: color-mix(in srgb, var(--el-color-primary) 10%, var(--el-fill-color-lighter));
      border: 1px solid color-mix(in srgb, var(--el-color-primary) 26%, var(--el-border-color));
      color: var(--el-text-color-regular);
      font-size: 12.5px;
    }

    .skippedHint {
      padding: 7px 10px;
      border-radius: 6px;
      background: var(--el-fill-color-lighter);
      color: var(--el-text-color-secondary);
      font-size: 12px;
    }

    // Text tones, in the rows and below them.
    .mutedText {
      color: var(--el-text-color-secondary);
    }

    .warnText {
      color: var(--el-color-warning);
    }

    .dangerText {
      color: var(--el-color-danger);
    }

    .doneText {
      color: var(--el-color-success);
    }
  }

  .sheetFooter {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    .sheetFooterRight {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-left: auto;

      .el-button + .el-button {
        margin-left: 0;
      }
    }
  }
}
</style>
