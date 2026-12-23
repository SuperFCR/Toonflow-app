<template>
  <section class="writeBackSheet" :aria-label="title">
    <h3 class="sheetTitle">{{ title }}</h3>
    <div class="sheetBody">
      <p v-if="actionRows.length">
        <template v-if="allBlocked">下面几镜现在写不回预演，原因见各行。</template>
        <template v-else>布局板改了这几镜的机位。勾选的会逐镜写回预演，免费；时长不变，已拍的片子不会跟着变。</template>
      </p>
      <p v-if="pull.stale" class="warnText">{{ stageBarLabel("writeBackStale") }}</p>
      <p v-if="movedText" class="warnText">{{ movedText }}</p>

      <div v-if="actionRows.length" class="shotList">
        <section v-for="row in actionRows" :key="row.shotId" class="shotRow">
          <div ref="rowHeads" class="rowHead" :data-shot="row.shotId">
            <transition name="uiSwap">
              <uiStateIcon v-if="rowIcon(row)" class="rowIcon" :state="rowIcon(row)!" />
            </transition>
            <el-checkbox
              v-if="!allBlocked"
              :class="{ iconShown: rowIcon(row) }"
              :modelValue="picked[row.shotId] ?? false"
              :disabled="!row.writable || running || ended"
              @update:modelValue="(value: string | number | boolean) => (picked[row.shotId] = Boolean(value))">
              <b>{{ shotName(row.shotId) }}</b>
            </el-checkbox>
            <b v-else>{{ shotName(row.shotId) }}</b>
            <span v-if="figures[row.shotId]" class="figures">
              <span>{{ figures[row.shotId]!.at }}</span>
              <span v-for="item in figures[row.shotId]!.items" :key="item.name">
                {{ item.name }} <template v-if="item.from">{{ item.from }} → </template><i>{{ item.to }}</i>
              </span>
            </span>
            <span class="rowState" :class="state[row.shotId]?.kind">
              <transition name="uiSwap" mode="out-in">
                <span :key="state[row.shotId]?.text" :class="{ uiShimmer: state[row.shotId]?.kind === 'running' }">{{ state[row.shotId]?.text }}</span>
              </transition>
            </span>
            <el-tooltip v-if="row.record && state[row.shotId]?.kind !== 'done'" :content="stageBarLabel('writeBackDeskTip')" placement="top" :showArrow="false">
              <el-button size="small" text round :disabled="running" @click="openDesk(row)">{{ stageBarLabel("writeBackDesk") }}</el-button>
            </el-tooltip>
          </div>
          <p v-for="warning in state[row.shotId]?.warnings" :key="warning" class="warnText">{{ warning }}</p>
          <uiFold :open="state[row.shotId]?.kind !== 'done'">
            <p v-if="row.otherCamera" class="warnText">换成了新机位：{{ row.otherCamera }}</p>
            <p v-for="warning in row.warnings_zh" :key="warning" class="warnText">{{ warning }}</p>
            <p v-if="row.blockedReason" class="warnText">{{ row.blockedReason }}</p>
            <p v-if="row.withinTolerance === false" class="warnText">{{ roughText(row) }}</p>
            <p v-if="row.retimed && row.boardWindow" class="warnText">
              {{ stageBarLabel("writeBackRetimed", { board: span(row.boardWindow), window: span(row.window) }) }}
            </p>
            <p v-for="note in row.notesZh" :key="note">{{ note }}</p>
            <p v-if="measured(row)">
              {{ stageBarLabel("writeBackMeasured") }}<span class="measured">{{ opened[row.shotId] ? measured(row) : measured(row).split("。")[0] }}</span>
              <el-button v-if="measured(row).includes('。')" size="small" text @click="opened[row.shotId] = !opened[row.shotId]">{{ opened[row.shotId] ? "收起" : "详细数据" }}</el-button>
            </p>
            <p v-if="row.issues.length">{{ stageBarLabel("writeBackIssues") }}{{ issueNames(row) }}</p>
          </uiFold>
        </section>
      </div>

      <p v-if="promptText">{{ promptText }}</p>

      <uiFold :open="ended || !!failure">
        <p v-if="failure" class="dangerText">{{ failure }}</p>
        <template v-if="affected.length">
          <p>这几段还是用旧机位拍的，下次继续出片会自动重拍，开拍前先估价。也可以现在点开重拍。</p>
          <div class="segments">
            <el-button v-for="callId in affected" :key="callId" size="small" round @click="openSegment(callId)">{{ callName(callId) }}</el-button>
          </div>
        </template>
        <p v-else-if="canContinue">新机位会用在接下来的拍摄里。</p>
        <p v-else-if="finished" class="doneText">都写回了，预演里已经是新机位。</p>
      </uiFold>
    </div>
    <footer class="sheetFooter">
      <p v-if="progress" class="footerNote" role="status">
        已写回
        <span class="count"><uiNumber :value="progress.done" /> / {{ progress.total }}</span>
      </p>
      <p v-else-if="blockedText" class="footerNote warnText">{{ blockedText }}</p>
      <el-button v-if="!finished" size="small" text round :disabled="running" @click="emit('reopenBoard')">{{ stageBarLabel("writeBackReopenBoard") }}</el-button>
      <transition name="uiSwap" mode="out-in">
        <div v-if="ended || allBlocked" class="sheetActions">
          <el-button :class="{ uiInkButton: !canContinue }" size="small" :round="canContinue" @click="emit('close')">{{ stageBarLabel(ended ? "writeBackClose" : "writeBackGotIt") }}</el-button>
          <el-button v-if="canContinue" class="uiInkButton" size="small" @click="emitC2dOpenRunDialog({ projectId, target: 'continue' })">继续拍片</el-button>
        </div>
        <div v-else class="sheetActions">
          <el-button size="small" round :disabled="running" @click="emit('close')">{{ stageBarLabel("writeBackSkip") }}</el-button>
          <el-button class="uiInkButton" size="small" :loading="running" :disabled="!pickedRows.length || !!blockedText" @click="writeBack">
            {{ stageBarLabel("writeBackApply") }}
          </el-button>
        </div>
      </transition>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, useTemplateRef, watch } from "vue";
import { ElMessage } from "element-plus";
import { t, translate } from "@code2verse/i18n/vue";
import {
  applyDeskPath,
  clearDeskDraft,
  getPrevisDesk,
  saveDeskDraft,
  type DeskKeyframe,
  type PrevisDesk,
  type Vec3,
} from "@code2verse/node-shared/c2dCameraEdit";
import { emitC2dOpenRunDialog, emitC2dRefresh, useC2dRunState } from "@code2verse/node-shared/c2dClient";
import type { TrumanMapPull, TrumanMapPullRow } from "@code2verse/node-shared/c2dTrumanMap";
import { issueLabel } from "@code2verse/node-shared/c2dWhitebox";
import uiFold from "@code2verse/node-shared/uiFold";
import { settle } from "@code2verse/node-shared/uiMotion";
import uiNumber from "@code2verse/node-shared/uiNumber";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { readableError, stageBarLabel } from "./c2dStageBarLabels";

// The write-back sheet (TrumanMap board -> 03), at the bottom of the 「3D 预演」 tab: shown when a closed board changed
// 03 shots (GET trumanMapPull). The ticked shots go one by one through the desk's own apply (applyDeskPath), stopping at
// the first failure. The desk button saves the board's path as a desk draft instead and asks the host to open the desk.
// While shots are being written back the host is told (`running`) so it keeps the tab as it is. The host mounts a fresh
// sheet per pull.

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

type RowState = { kind: "waiting" | "running" | "done" | "failed"; text: string; warnings?: string[] };

const listSep = stageBarLabel("listSep");
const title = computed(() => stageBarLabel("writeBackTitle", { scene: props.sceneName }));

// The camera of a prompt-controlled shot never reaches the video: such shots are only named, in one line.
const isPromptLevel = (row: TrumanMapPullRow) => row.level === "L1" || row.level === "L2";
const rows = computed(() => props.pull.rows.filter(row => row.changed));
const actionRows = computed(() => rows.value.filter(row => !isPromptLevel(row)));
const allBlocked = computed(() => actionRows.value.every(row => !row.writable));
const shotNames = (list: TrumanMapPullRow[]) => list.map(row => props.shotName(row.shotId)).join(listSep);
const promptText = computed(() => {
  const names = shotNames(rows.value.filter(isPromptLevel));
  if (!names) return "";
  const editable = actionRows.value.length ? "" : shotNames(props.pull.rows.filter(row => !isPromptLevel(row)));
  return t`${names}由文字控制镜头，调机位不影响视频，不用写回。` + (editable ? t`这一场能调机位的是${editable}。` : "");
});
const movedText = computed(() => {
  const people = props.pull.movedPeople ?? [];
  if (!people.length) return "";
  const names = (removed: boolean) => people.filter(person => Boolean(person.removed) === removed).map(person => person.name).join(listSep);
  const moved = names(false);
  const removed = names(true);
  const what = [moved && t`挪了${moved}`, removed && t`删了${removed}`].filter(Boolean).join("，");
  return t`你在布局板里${what}。人物站位只留在布局板里，不会进预演，也不会进视频。`;
});

const picked = reactive<Record<string, boolean>>(Object.fromEntries(rows.value.map(row => [row.shotId, row.writable && row.suggested !== false])));
const pickedRows = computed(() => actionRows.value.filter(row => row.writable && row.record && picked[row.shotId]));
const state = reactive<Record<string, RowState>>({});
const progress = ref<{ done: number; total: number } | null>(null);
const running = computed(() => progress.value !== null);
watch(running, value => emit("running", value));
const ended = ref(false);
const failure = ref("");
const finished = computed(() => ended.value && !failure.value);
/** Segments already filmed with the old camera of a shot written back here. */
const affected = ref<string[]>([]);
const rowHeads = useTemplateRef<HTMLElement[]>("rowHeads");

const { state: runState, readOnly, run } = useC2dRunState(() => props.projectId);
const canContinue = computed(() => finished.value && run.value?.state === "previs_ready");
/** The live run state wins over the pull's own answer, which is as old as the sheet. */
const blockedText = computed(() => {
  if (running.value || ended.value || allBlocked.value || (runState.value && !readOnly.value)) return "";
  return props.pull.writeBlocked || (readOnly.value ? translate("正在制作，等这次制作结束才能写回") : "");
});

// Removed mid-run (another project): the shot being written finishes, no further shot starts and nothing is asked.
let disposed = false;
const reading = new AbortController();
onUnmounted(() => {
  disposed = true;
  reading.abort();
});

type Figure = { name: string; from?: string; to: string };
const figures = reactive<Record<string, { at: string; items: Figure[] }>>({});

/** How the board's camera differs from the current one, at the end of the shot (first or last key) that changed more. */
function cameraFigures(desk: PrevisDesk, keys: DeskKeyframe[]) {
  // Same lens figures as the camera desk: a V4 previs has a 24 mm high sensor, an older one a 36 mm long edge.
  const lens = (fov: number) => (desk.engine === "v4" ? 24 : 36 / Math.max(desk.aspect, 1)) / (2 * Math.tan(fov * Math.PI / 360));
  const aim = (from: Vec3, to: Vec3) => {
    const line = to.map((value, i) => value - from[i]!);
    const length = Math.hypot(...line) || 1;
    return line.map(value => value / length);
  };
  const compare = (key: DeskKeyframe, at: string) => {
    const now = desk.currentCameras.reduce((best, camera) => (Math.abs(camera.t - key.t) < Math.abs(best.t - key.t) ? camera : best));
    const moved = Math.hypot(...key.position.map((value, i) => value - now.pos[i]!));
    const was = aim(now.pos, now.look);
    const turned = Math.acos(Math.min(1, aim(key.position, key.target).reduce((sum, value, i) => sum + value * was[i]!, 0))) * 180 / Math.PI;
    const [oldLens, newLens] = [lens(now.fov), lens(key.fov)];
    const items: Figure[] = [];
    if (moved >= 0.05) items.push({ name: translate("移动"), to: `${moved.toFixed(1)} 米` });
    if (turned >= 1) items.push({ name: translate("转向"), to: `${turned.toFixed(0)}°` });
    if (Math.abs(key.position[1] - now.pos[1]) >= 0.05) items.push({ name: translate("机高"), from: now.pos[1].toFixed(1), to: `${key.position[1].toFixed(1)} 米` });
    if (Math.abs(newLens - oldLens) >= 1) items.push({ name: translate("焦距"), from: oldLens.toFixed(0), to: `${newLens.toFixed(0)} mm` });
    return { at, items, weight: moved + turned / 45 + Math.abs(newLens - oldLens) / 35 };
  };
  const [first, last] = [compare(keys[0]!, translate("开头")), compare(keys.at(-1)!, translate("结尾"))];
  return last.weight > first.weight ? last : first;
}

onMounted(() => {
  for (const { shotId, record } of actionRows.value) {
    if (!record?.keyframes.length) continue;
    getPrevisDesk(props.projectId, shotId, reading.signal).then(({ desk }) => {
      if (!desk.currentCameras.length) return;
      const change = cameraFigures(desk, record.keyframes);
      if (change.items.length) figures[shotId] = change;
    }).catch(() => { /* The figures are extra: the row works without them. */ });
  }
});

function span(range: [number, number]) {
  return range.map(value => String(Number(value.toFixed(2)))).join("–");
}

function roughText(row: TrumanMapPullRow) {
  return stageBarLabel("writeBackApproxOff", {
    n: row.keyframeCount,
    cm: ((row.residual?.pos_m ?? 0) * 100).toFixed(1),
    deg: Math.max(row.residual?.ang_deg ?? 0, row.residual?.roll_deg ?? 0).toFixed(1),
  });
}

// The figures run to a dozen sentences: one is shown, the rest on request.
const opened = reactive<Record<string, boolean>>({});
const measured = (row: TrumanMapPullRow) => row.measuredTextZh || row.measuredText;

function issueNames(row: TrumanMapPullRow) {
  return [...new Set(row.issues.map(issue => issueLabel(issue.code)))].join(listSep);
}

/** The row's mark once it has a state; none while its checkbox is still the thing to use. */
function rowIcon(row: TrumanMapPullRow) {
  const kind = state[row.shotId]?.kind;
  if (kind) return ({ waiting: "idle", running: "running", done: "ok", failed: "bad" } as const)[kind];
  return row.writable ? null : "warn";
}

function openSegment(callId: string) {
  window.dispatchEvent(new CustomEvent("c2dLocateTarget", { detail: { projectId: props.projectId, callId, openRollout: true } }));
}

async function writeBack() {
  const queue = pickedRows.value;
  if (running.value || blockedText.value || !queue.length) return;
  failure.value = "";
  progress.value = { done: 0, total: queue.length };
  const applied: string[] = [];
  let current = queue[0]!.shotId;
  const fail = (reason: string | null) => {
    const shot = props.shotName(current);
    if (state[current]) state[current] = { kind: "failed", text: translate("没有写回") };
    failure.value = reason ? stageBarLabel("writeBackFailed", { shot, reason }) : stageBarLabel("writeBackFailedBare", { shot });
  };
  try {
    for (const row of queue) state[row.shotId] = { kind: "waiting", text: stageBarLabel("writeBackWaiting") };
    for (const row of queue) {
      if (disposed) break;
      const sid = current = row.shotId;
      state[sid] = { kind: "running", text: "" };
      const outcome = await applyDeskPath(props.projectId, sid, "save", row.record, {
        baseRecordSha: row.basePatchSha,
        onProgress: (text) => { state[sid] = { kind: "running", text }; },
      });
      applied.push(sid);
      affected.value = [...new Set([...affected.value, ...(outcome.result?.filmedCalls ?? [])])];
      if (!outcome.ok) {
        // render_failed: the camera is saved, its previs picture could not be drawn.
        state[sid] = { kind: "failed", text: translate("画面没更新") };
        failure.value = t`${props.shotName(sid)}的机位已写回，但预演画面没重画出来。后面的镜头没有动。`;
        break;
      }
      clearDeskDraft(props.projectId, sid);
      progress.value.done++;
      state[sid] = { kind: "done", text: translate("已写回"), warnings: (outcome.result?.apply?.warnings_zh ?? []).filter(Boolean) };
      void settle(rowHeads.value?.find(el => el.dataset.shot === sid));
    }
  } catch (err) {
    fail(readableError(err));
  } finally {
    for (const row of queue) if (state[row.shotId]?.kind === "waiting") delete state[row.shotId];
    progress.value = null;
    ended.value = true;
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

      p { overflow-wrap: anywhere; }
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

        .figures {
          display: flex;
          flex-wrap: wrap;
          gap: 0 10px;
          font-family: var(--uiMono);
          font-variant-numeric: tabular-nums;

          i {
            font-style: normal;
            color: var(--uiInk);
          }
        }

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

  .segments {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding-block: 6px 2px;
  }

  .sheetFooter {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 8px 0 0;

    .footerNote {
      flex-basis: 100%;
      padding-inline: 8px;
    }

    .count {
      margin-inline-start: 6px;
      font-family: var(--uiMono);
      color: var(--uiInk);
    }

    .sheetActions {
      display: flex;
      gap: 6px;
      margin-inline-start: auto;
    }
  }
}
</style>
