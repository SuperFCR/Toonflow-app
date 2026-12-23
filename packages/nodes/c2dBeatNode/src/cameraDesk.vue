<template>
  <!-- A full-screen dialog (beat card, fix dialog), or a plain section inside the host page (Studio's 「3D 预演」 tab). -->
  <component :is="embedded ? 'section' : ElDialog" v-bind="embedded ? { class: 'c2dCameraDesk' } : dialogProps">
    <div ref="deskRoot" class="deskRoot" @pointerenter="pointerInside = true" @pointerleave="pointerInside = false">
      <div v-if="loadError" class="deskMessage error">{{ loadError }}</div>
      <div v-else-if="!desk" class="deskMessage"><uiStateIcon state="running" /><span class="uiShimmer">正在读取本镜白模…</span></div>
      <template v-else>
        <!-- 事实用次要色纯文字，只有编辑状态是标签。 -->
        <div class="bannerRow">
          <uiPill :text="cameraEditStateLabel(editState)" :tone="stateTone" />
          <span class="fact" :title="desk.controlLevel">{{ enumLabel("controlLevel", desk.controlLevel) }}</span>
          <span v-if="desk.callId" class="fact" :title="desk.callId">{{ callLabel(desk.callId) }}</span>
          <span v-if="record" class="fact">{{ cameraSourceLabel(record.source) }}</span>
          <transition name="uiSwap" mode="out-in">
            <span v-if="notice" :key="notice" class="noticeText">{{ notice }}</span>
          </transition>
          <span v-if="sceneDrift" class="warnText">这里的画面和正式白模可能略有出入</span>
        </div>
        <!-- 3D 舞台的尺寸不做动画（每次尺寸变化都会清空画布），这条提示直接出现。 -->
        <div v-if="editState === 'stale'" class="staleBanner">
          <span>{{ cameraEditStateLabel("stale") }}<template v-if="staleReason">：{{ cameraStaleReasonLabel(staleReason) }}</template></span>
          <el-button size="small" round :disabled="busy" @click="startFromAuto">以当前自动机位重新开始</el-button>
          <el-button v-if="mode !== 'fix'" size="small" round class="badButton" :disabled="busy || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="runApply('clear')">删除自定义运镜</el-button>
        </div>

        <div ref="stage" class="deskStage">
          <canvas ref="canvas" class="deskCanvas" />
          <div
            ref="overviewPane"
            class="overviewPane"
            :class="{ active: activePane === 'overview' }"
            @pointerdown="activePane = 'overview'"
            @pointerenter="activePane = 'overview'"
            @contextmenu.prevent
          >
            <div class="paneLabel">俯瞰：左键旋转，右键平移，滚轮缩放</div>
            <div class="gizmoSwitch" :style="{ '--gizmoIndex': gizmoMode === 'target' ? 1 : 0 }" @pointerdown.stop>
              <button type="button" :class="{ active: gizmoMode === 'camera' }" @click="setGizmo('camera')">拖机位（W）</button>
              <button type="button" :class="{ active: gizmoMode === 'target' }" @click="setGizmo('target')">拖注视点（E）</button>
            </div>
          </div>
          <div ref="viewfinderWrap" class="viewfinderWrap">
            <div
              ref="viewfinder"
              class="viewfinderPane"
              :class="{ active: activePane === 'viewfinder', dragging: !!dragKind }"
              :style="{ width: `${viewfinderSize.width}px`, height: `${viewfinderSize.height}px` }"
              @pointerenter="activePane = 'viewfinder'"
              @pointerdown="onViewfinderDown"
              @pointermove="onViewfinderMove"
              @pointerup="onViewfinderUp"
              @pointercancel="onViewfinderUp"
              @wheel="onViewfinderWheel"
              @contextmenu.prevent
            >
              <div class="readouts">
                <span>{{ formatSeconds(currentTime - desk.t0) }} / {{ formatSeconds(desk.t1 - desk.t0) }} 秒</span>
                <span v-if="currentPose">焦距 {{ focalMm }} mm</span>
                <span v-if="currentPose">机位高 {{ currentPose.position[1].toFixed(2) }} 米</span>
                <span v-if="currentPose && Math.abs(currentPose.roll) >= 0.05">横滚 {{ currentPose.roll.toFixed(1) }}°</span>
                <span v-if="onKeyframe" class="keyChip">关键帧</span>
              </div>
              <transition name="uiRise">
                <div v-if="unsavedPose" class="unsavedChip">机位已移动，按 K 把它记成这一刻的关键帧</div>
              </transition>
            </div>
          </div>
        </div>
        <div class="gestureHint">
          取景器：左键拖动摇镜/俯仰，右键拖动横移/升降，滚轮推拉，Alt+滚轮变焦，Q/E 横滚，WASD 飞行（R/F 升降，Shift 加速）。空格播放，←/→ 逐帧。
        </div>

        <div class="infoRow">
          <div class="infoBlock">
            <div class="infoTitle">{{ wbTerm("measured") }}<small v-if="previewLoading">（正在按关键帧算轨迹…）</small></div>
            <div class="measuredText" :title="shownMeasured.tip">{{ shownMeasured.text || "—" }}</div>
            <div v-if="shownAllowDraftVideo === false" class="dangerText">{{ wbTerm("draftVideoDropped") }}</div>
            <!-- Stage 03 V4 previs: how the padded tail of a short shot moves, and what the desk draws more simply. -->
            <div v-for="(note, i) in shownNotes" :key="`note${i}`" class="mutedText">{{ note }}</div>
            <div v-if="previewError" class="dangerText">{{ previewError }}</div>
            <div v-for="(err, i) in allKeyframeErrors" :key="`kerr${i}`" class="dangerText">{{ err }}</div>
          </div>
          <div class="infoBlock">
            <div class="infoTitle">{{ wbTerm("issues") }}（{{ isV4 ? "新增错误会拦截保存，不会自动改你的机位" : "只报告，不会自动改你的机位" }}）</div>
            <div v-if="!shownIssues.length" class="mutedText">{{ wbTerm("noIssues") }}</div>
            <div v-for="(issue, i) in shownIssues" :key="`iss${i}`" class="issueLine">
              <uiPill :text="severityLabel(issue.severity)" :tone="issue.severity === 'error' ? 'bad' : 'warn'" />
              <span :title="[issue.code, issue.entity].filter(Boolean).join(' · ')">{{ issueText(issue) }}</span>
            </div>
          </div>
        </div>

        <div class="timeline">
          <div class="transport">
            <el-button size="small" round class="playButton" @click="togglePlay">
              <transition name="uiSwap" mode="out-in"><span :key="String(playing)">{{ playing ? "暂停" : "播放" }}</span></transition>
            </el-button>
            <el-button size="small" round class="toggleButton" :class="{ on: looping }" @click="looping = !looping">循环</el-button>
            <span class="transportGap" aria-hidden="true" />
            <el-button size="small" round :disabled="!keyframes.length" @click="jumpKeyframe(-1)">上一个关键帧</el-button>
            <el-button size="small" round :disabled="!keyframes.length" @click="jumpKeyframe(1)">下一个关键帧</el-button>
            <el-button size="small" round class="keyButton" :disabled="busy" @click="setKeyframe">设关键帧（K）</el-button>
            <el-button size="small" round :disabled="busy || !onKeyframe" @click="deleteKeyframe">删除关键帧</el-button>
            <el-button size="small" round :disabled="busy" @click="startFromAuto">从自动机位开始</el-button>
            <span class="keyCount">关键帧 {{ keyframes.length }}/{{ deskLimits.maxKeyframes }}</span>
          </div>
          <div
            ref="track"
            class="track"
            @pointerdown="onTrackDown"
            @pointermove="onTrackMove"
            @pointerup="onTrackUp"
            @pointercancel="onTrackUp"
          >
            <div class="trackFill" :style="{ width: `${playheadPercent}%` }" />
            <span
              v-for="tick in ticks"
              :key="`tick${tick}`"
              class="tick"
              :style="{ left: `${percentOf(desk.t0 + tick)}%` }"
            >{{ tick }}s</span>
            <button
              v-for="(key, i) in keyframes"
              :key="`key${i}`"
              type="button"
              class="keyDiamond"
              :class="{ active: Math.abs(key.t - currentTime) <= tolerance }"
              :style="{ left: `${percentOf(key.t)}%` }"
              :title="`关键帧 ${formatSeconds(key.t - desk.t0)} 秒`"
              @pointerdown.stop
              @click="seekTime(key.t)"
            />
            <div class="playhead" :style="{ left: `${playheadPercent}%` }" />
          </div>
        </div>

        <div class="footerRow">
          <transition name="uiSwap" mode="out-in">
            <span :key="busyText || String(readOnly)" class="busyText" :class="{ uiShimmer: Boolean(busyText) }">{{ busyText || (readOnly ? c2dReadOnlyTip : "") }}</span>
          </transition>
          <el-button v-if="!embedded" round @click="requestClose">{{ mode === "fix" ? "取消" : "关闭" }}</el-button>
          <template v-if="mode === 'fix'">
            <el-button round class="uiInkButton" :disabled="!canUsePath" @click="handBack">下一步：确认影响</el-button>
          </template>
          <template v-else>
            <el-button round :disabled="busy || readOnly || !hasRecord" :title="readOnly ? c2dReadOnlyTip : ''" @click="runApply('clear')">{{ wbTerm("clearFree") }}</el-button>
            <el-button round class="uiInkButton" :loading="busy" :disabled="!canApply || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="runApply('save')">{{ wbTerm("applyFree") }}</el-button>
            <el-tooltip v-if="previsReady" content="承接预演继续：生成视频提示词、04 拍视频与 05 终剪（点击后先估价确认）" placement="top" :showArrow="false">
              <el-button round class="filmButton" :disabled="busy" @click="startFilm">继续拍片</el-button>
            </el-tooltip>
          </template>
        </div>
      </template>
    </div>
  </component>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { ElButton, ElDialog, ElMessage, ElMessageBox, ElTooltip } from "element-plus";
import { c2dReadOnlyTip, emitC2dOpenPeerCard, emitC2dOpenRunDialog, emitC2dRefresh, useC2dRunState } from "@code2verse/node-shared/c2dClient";
import {
  cameraEditStateLabel,
  cameraSourceLabel,
  cameraStaleReasonLabel,
  issueLabel,
  measuredOriginalTip,
  measuredShown,
  severityLabel,
  wbTerm,
  type CameraEditState,
} from "@code2verse/node-shared/c2dWhitebox";
import { callLabel, enumLabel, shotLabel } from "@code2verse/node-shared/c2dLabels";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import {
  applyDeskPath,
  getPrevisDesk,
  previewDeskPath,
  previsApplyErrorLabel,
  type CameraPatchRecord,
  type DeskCamera,
  type DeskInterpolation,
  type DeskKeyframe,
  type DeskKeyframeError,
  type DeskPreview,
  type PrevisDeskResponse,
} from "@code2verse/node-shared/c2dCameraEdit";
import { DeskScene, PORTED_FROM_SHA, configureRenderer } from "./deskScene";
import {
  checkKeyframes,
  clearDeskDraft,
  cameraBasis,
  deskLimits,
  flyCamera,
  focalFromFov,
  framingOfCamera,
  framingOfKeyframe,
  keyframeIndexAt,
  keyframeOf,
  loadDeskDraft,
  lookCamera,
  moveCamera,
  removeKeyframe,
  rollCamera,
  sameKeyframes,
  saveDeskDraft,
  seedKeyframesFrom,
  upsertKeyframe,
  zoomCamera,
  type Framing,
} from "./deskCamera";

const props = withDefaults(defineProps<{
  modelValue: boolean;
  projectId: string;
  shotId: string;
  /** interactive = edit and redo the previs here (free); fix = hand the path back to the fix dialog. */
  mode?: "interactive" | "fix";
  /**
   * Inside the host page (Studio's 「3D 预演」 tab) instead of a full-screen dialog: 3D starts on mount and stops on
   * unmount (remount it per shot), there is no close button (the host asks `confirmLeave` before it switches away), and
   * the keys only work while the pointer or the focus is in the desk. `update:modelValue` false then means the desk sent
   * the user elsewhere (the run dialog, a video card).
   */
  embedded?: boolean;
}>(), { mode: "interactive", embedded: false });

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  next: [path: { keyframes: DeskKeyframe[]; interpolation: DeskInterpolation }];
  applied: [];
}>();

const deskData = shallowRef<PrevisDeskResponse | null>(null);
const desk = computed(() => deskData.value?.desk ?? null);
const loadError = ref("");
const notice = ref("");
const keyframes = ref<DeskKeyframe[]>([]);
const interpolation = ref<DeskInterpolation>("monotone_cubic");
// Keyframes as loaded from the patch file; anything else is an unapplied draft.
const baseline = shallowRef<DeskKeyframe[]>([]);
const frameIndex = ref(0);
const playing = ref(false);
const looping = ref(true);
// Pose moved by hand that is not (yet) a keyframe; it wins over the path until committed or the playhead moves.
const live = shallowRef<Framing | null>(null);
const preview = shallowRef<DeskPreview | null>(null);
const previewLoading = ref(false);
const previewError = ref("");
const busy = ref(false);
const busyText = ref("");
const activePane = ref<"overview" | "viewfinder">("viewfinder");
const gizmoMode = ref<"camera" | "target">("camera");
const viewfinderSize = ref({ width: 0, height: 0 });
const dragKind = ref<"look" | "truck" | null>(null);
const dialogOpened = ref(false);
const pointerInside = ref(false);
const dialogProps = computed(() => ({
  modelValue: props.modelValue,
  class: "c2dCameraDeskDialog",
  title: `${wbTerm("cameraDeskTitle")} · ${shotLabel(props.shotId)}${props.mode === "fix" ? "（返修）" : ""}`,
  fullscreen: true,
  appendToBody: true,
  destroyOnClose: true,
  closeOnPressEscape: false,
  closeOnClickModal: false,
  beforeClose,
  "onUpdate:modelValue": (value: boolean) => emit("update:modelValue", value),
  onOpened,
  onClosed,
}));

const deskRootEl = useTemplateRef<HTMLDivElement>("deskRoot");
const stageEl = useTemplateRef<HTMLDivElement>("stage");
const canvasEl = useTemplateRef<HTMLCanvasElement>("canvas");
const overviewEl = useTemplateRef<HTMLDivElement>("overviewPane");
const viewfinderEl = useTemplateRef<HTMLDivElement>("viewfinder");
const viewfinderWrapEl = useTemplateRef<HTMLDivElement>("viewfinderWrap");
const trackEl = useTemplateRef<HTMLDivElement>("track");

// previsDesk sends this shot's own patch record, or null.
const record = computed<CameraPatchRecord | null>(() => {
  const patch = deskData.value?.patch;
  return patch && Array.isArray(patch.keyframes) ? patch : null;
});
const cameraEdit = computed(() => deskData.value?.cameraEdit ?? null);
const editState = computed<CameraEditState>(() => cameraEdit.value?.state ?? (record.value ? "pending" : "none"));
const staleReason = computed(() => cameraEdit.value?.staleReason ?? null);
const hasRecord = computed(() => Boolean(record.value) || editState.value !== "none");
const stateTone = computed(() => ({ none: "plain", pending: "warn", applied: "ok", stale: "bad" } as const)[editState.value]);
const sceneDrift = computed(() => Boolean(desk.value?.rendererSceneSha) && desk.value?.rendererSceneSha !== PORTED_FROM_SHA);

const times = computed(() => desk.value?.times ?? []);
const fps = computed(() => desk.value?.fps || 24);
const aspect = computed(() => (desk.value ? desk.value.width / desk.value.height : 16 / 9));
const tolerance = computed(() => 0.25 / fps.value);
const currentTime = computed(() => times.value[frameIndex.value] ?? desk.value?.t0 ?? 0);
const keyframeAtPlayhead = computed(() => keyframeIndexAt(keyframes.value, currentTime.value, tolerance.value));
const onKeyframe = computed(() => keyframeAtPlayhead.value >= 0);
const unsavedPose = computed(() => Boolean(live.value) && !onKeyframe.value);

const previewFits = computed(() => {
  const p = preview.value;
  return Boolean(p && keyframes.value.length && p.cameras.length === times.value.length);
});
/** Cameras on desk.times: Python's smoothing of the keyframes, or the current world's cameras when there are none. */
const pathCameras = computed<DeskCamera[]>(() => (previewFits.value ? preview.value!.cameras : desk.value?.currentCameras ?? []));

function poseAt(index: number): Framing | null {
  const at = keyframeIndexAt(keyframes.value, times.value[index] ?? Number.NaN, tolerance.value);
  // The smoothed path passes through every keyframe, so showing the key itself avoids a jump while Python recomputes.
  if (at >= 0) return framingOfKeyframe(keyframes.value[at]!);
  const camera = pathCameras.value[index];
  return camera ? framingOfCamera(camera) : null;
}
const isV4 = computed(() => desk.value?.engine === "v4");
const currentPose = computed(() => live.value ?? poseAt(frameIndex.value));
const focalMm = computed(() => (currentPose.value ? Math.round(focalFromFov(currentPose.value.fov, aspect.value, isV4.value)) : 0));

const dirty = computed(() => !sameKeyframes(keyframes.value, baseline.value));
const localErrors = computed(() => (desk.value && keyframes.value.length ? checkKeyframes(keyframes.value, desk.value.times[0]!, desk.value.times.at(-1)!, isV4.value) : []));
const allKeyframeErrors = computed(() => [...localErrors.value, ...(preview.value?.keyframeErrors ?? []).map(formatKeyframeError)]);
const shownMeasured = computed(() => {
  const src = keyframes.value.length && preview.value ? preview.value : desk.value;
  const en = src?.measuredText ?? "";
  return { text: measuredShown(en, src?.measuredTextZh), tip: measuredOriginalTip(en, src?.measuredTextZh) };
});
const shownIssues = computed(() => (keyframes.value.length && preview.value ? preview.value.issues : desk.value?.issues) ?? []);
const shownNotes = computed(() => [
  ...(keyframes.value.length && preview.value ? preview.value.notesZh ?? [] : []),
  ...(desk.value?.lossy?.length ? [`布局示意简化：${desk.value.lossy.join("；")}`] : []),
]);
const shownAllowDraftVideo = computed(() => (keyframes.value.length && preview.value ? preview.value.allowDraftVideo : desk.value?.allowDraftVideo ?? null));
const pathUsable = computed(() => keyframes.value.length > 0 && !allKeyframeErrors.value.length && !previewLoading.value && !unsavedPose.value);
const canApply = computed(() => !busy.value && pathUsable.value && (dirty.value || editState.value === "pending" || editState.value === "stale"));
const canUsePath = computed(() => !busy.value && pathUsable.value);
// D7: the project is read-only while it runs; after a previs run the desk offers 开始出片 too.
const { readOnly, run } = useC2dRunState(() => props.projectId);
const previsReady = computed(() => !readOnly.value && run.value?.state === "previs_ready");

const playheadPercent = computed(() => percentOf(currentTime.value));
const ticks = computed(() => {
  const d = desk.value;
  if (!d) return [];
  const span = d.t1 - d.t0;
  const step = span > 20 ? 5 : span > 8 ? 2 : 1;
  return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => i * step);
});

function percentOf(t: number) {
  const d = desk.value;
  if (!d || d.t1 <= d.t0) return 0;
  return Math.min(100, Math.max(0, ((t - d.t0) / (d.t1 - d.t0)) * 100));
}

function formatSeconds(value: number) {
  return Math.max(0, value).toFixed(2);
}

// Geometry issue names only; the raw code and entity stay in the tooltip.
function issueName(code: string) {
  const label = issueLabel(code);
  return label !== code ? label : "其他几何问题";
}

function issueText(issue: { code: string; detail?: string | null }) {
  const name = issueName(issue.code);
  const detail = (issue.detail || "").trim();
  // Show Chinese explanation (e.g. V4 padded-tail note) when it adds context beyond the code label.
  if (detail && /[\u4e00-\u9fff]/.test(detail) && detail !== name) return detail.includes(name) ? detail : `${name}：${detail}`;
  return name;
}

function formatKeyframeError(err: DeskKeyframeError) {
  if (typeof err === "string") return err;
  const where = typeof err.index === "number" ? `第 ${err.index + 1} 个关键帧` : "关键帧";
  return `${where}：${err.message || err.code || err.field || "不合法"}`;
}

function cloneKeyframes(list: readonly DeskKeyframe[]) {
  return list.map(key => ({ ...key, position: [...key.position], target: [...key.target] }) as DeskKeyframe);
}

function nearestIndex(t: number) {
  let best = 0;
  times.value.forEach((value, i) => {
    if (Math.abs(value - t) < Math.abs(times.value[best]! - t)) best = i;
  });
  return best;
}

// ---- Loading and the draft ----

async function loadDesk() {
  loadError.value = "";
  try {
    const res = await getPrevisDesk(props.projectId, props.shotId);
    deskData.value = res;
    const rec = record.value;
    // AI re-plan records pin every frame (up to 2000 keys); the desk edits at most 60, so those are shown, not loaded.
    const loadable = rec && rec.keyframes.length <= deskLimits.maxKeyframes ? rec.keyframes : [];
    baseline.value = cloneKeyframes(loadable);
    let next = loadable;
    let nextInterpolation: DeskInterpolation = rec?.interpolation ?? "monotone_cubic";
    notice.value = rec && !loadable.length
      ? `本镜现在的机位来自${cameraSourceLabel(rec.source)}（逐帧 ${rec.keyframes.length} 个关键帧），这里显示它的轨迹；改动会从当前机位每秒取一个关键帧开始`
      : "";
    const draft = loadDeskDraft(props.projectId, props.shotId);
    if (draft && draft.basePatchSha === (rec?.sha256 ?? null) && !sameKeyframes(draft.keyframes, loadable)) {
      next = draft.keyframes;
      nextInterpolation = draft.interpolation;
      notice.value = "已恢复未应用的草稿";
    } else if (draft) {
      clearDeskDraft(props.projectId, props.shotId);
      if (draft.basePatchSha !== (rec?.sha256 ?? null)) notice.value = "本机草稿对应的机位已被别处改过，草稿已丢弃";
    }
    dropWheel();
    live.value = null;
    preview.value = null;
    frameIndex.value = Math.min(frameIndex.value, Math.max(0, res.desk.times.length - 1));
    keyframes.value = cloneKeyframes(next);
    interpolation.value = nextInterpolation;
    if (deskScene) {
      deskScene.setCharacters(res.desk.characters);
      rebuildAutoLine();
    }
    invalidate();
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : `读取${wbTerm("cameraDesk")}数据失败`;
  }
}

watch([keyframes, interpolation], () => {
  if (!desk.value) return;
  if (dirty.value) saveDeskDraft(props.projectId, props.shotId, { keyframes: keyframes.value, interpolation: interpolation.value, basePatchSha: record.value?.sha256 ?? null });
  else clearDeskDraft(props.projectId, props.shotId);
  schedulePreview();
  rebuildKeyMarkers();
  invalidate();
});

let previewTimer: ReturnType<typeof setTimeout> | undefined;
let previewAbort: AbortController | null = null;

function schedulePreview() {
  clearTimeout(previewTimer);
  previewAbort?.abort();
  previewError.value = "";
  if (!keyframes.value.length || localErrors.value.length) {
    preview.value = null;
    previewLoading.value = false;
    return;
  }
  previewLoading.value = true;
  previewTimer = setTimeout(runPreview, 250);
}

async function runPreview() {
  const controller = new AbortController();
  previewAbort = controller;
  try {
    const res = await previewDeskPath(props.projectId, props.shotId, keyframes.value, interpolation.value, controller.signal);
    if (previewAbort !== controller) return;
    preview.value = res;
  } catch (err) {
    if (controller.signal.aborted) return;
    previewError.value = `轨迹预览失败：${err instanceof Error ? err.message : String(err)}`;
  } finally {
    if (previewAbort === controller) previewLoading.value = false;
  }
}

watch(pathCameras, () => {
  rebuildPathLine();
  invalidate();
});

// ---- Keyframe edits ----

function seek(index: number) {
  settleWheel();
  live.value = null;
  frameIndex.value = Math.min(Math.max(0, index), Math.max(0, times.value.length - 1));
}

function seekTime(t: number) {
  playing.value = false;
  seek(nearestIndex(t));
}

function seedKeyframes() {
  const d = desk.value!;
  if (record.value?.source === "ai_replan_note") {
    ElMessage.info("已按当前机位（AI 重规划的结果）每秒取一个关键帧，你可以逐个改");
    return seedKeyframesFrom(d.times, d.currentCameras);
  }
  ElMessage.info("已按自动机位每秒取一个关键帧，你可以逐个改");
  return cloneKeyframes(d.seedKeyframes);
}

function setKeyframe() {
  settleWheel();
  const d = desk.value;
  const pose = currentPose.value;
  if (!d || !pose || busy.value) return;
  let list = keyframes.value.length ? keyframes.value : seedKeyframes();
  const t = currentTime.value;
  if (keyframeIndexAt(list, t, tolerance.value) < 0 && list.length >= deskLimits.maxKeyframes) {
    ElMessage.warning(`关键帧最多 ${deskLimits.maxKeyframes} 个`);
    return;
  }
  list = upsertKeyframe(list, keyframeOf(t, pose), tolerance.value);
  live.value = null;
  interpolation.value = "monotone_cubic";
  keyframes.value = list;
}

function deleteKeyframe() {
  if (!onKeyframe.value || busy.value) return;
  dropWheel();
  live.value = null;
  keyframes.value = removeKeyframe(keyframes.value, currentTime.value, tolerance.value);
}

function startFromAuto() {
  const d = desk.value;
  if (!d || busy.value) return;
  dropWheel();
  live.value = null;
  interpolation.value = "monotone_cubic";
  keyframes.value = cloneKeyframes(d.seedKeyframes);
  ElMessage.info("已按自动机位每秒取一个关键帧，你可以逐个改");
}

function jumpKeyframe(direction: -1 | 1) {
  const t = currentTime.value;
  const tol = tolerance.value;
  const target = direction < 0
    ? [...keyframes.value].reverse().find(key => key.t < t - tol)
    : keyframes.value.find(key => key.t > t + tol);
  if (target) seekTime(target.t);
}

/** A finished gesture on a keyframe rewrites that keyframe; elsewhere the pose waits for K. */
function commitEdit() {
  const pose = live.value;
  if (!pose || busy.value || dragKind.value || heldKeys.size || gizmoDragging || wheelPending) return;
  const at = keyframeAtPlayhead.value;
  if (at < 0) return;
  live.value = null;
  interpolation.value = "monotone_cubic";
  keyframes.value = upsertKeyframe(keyframes.value, keyframeOf(keyframes.value[at]!.t, pose), tolerance.value);
}

function editPose(update: (pose: Framing) => Framing) {
  const pose = currentPose.value;
  if (!pose || busy.value) return;
  playing.value = false;
  live.value = update(pose);
  invalidate();
}

// ---- Viewfinder gestures (TrumanMap cameraViewfinder style) ----

let dragPointer = -1;
let dragX = 0;
let dragY = 0;
let wheelTimer: ReturnType<typeof setTimeout> | undefined;
let wheelPending = 0;
let wheelCommitDue = false;
let wheelZoom = false;
let lastWheelTime = 0;

function onViewfinderDown(event: PointerEvent) {
  activePane.value = "viewfinder";
  if (busy.value || (event.button !== 0 && event.button !== 2)) return;
  event.preventDefault();
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  playing.value = false;
  dragPointer = event.pointerId;
  dragX = event.clientX;
  dragY = event.clientY;
  dragKind.value = event.button === 2 ? "truck" : "look";
}

function onViewfinderMove(event: PointerEvent) {
  if (!dragKind.value || event.pointerId !== dragPointer) return;
  const dx = event.clientX - dragX;
  const dy = event.clientY - dragY;
  if (!dx && !dy) return;
  dragX = event.clientX;
  dragY = event.clientY;
  const height = viewfinderSize.value.height || 1;
  const kind = dragKind.value;
  editPose((pose) => {
    const fov = pose.fov * Math.PI / 180;
    // Dragging the full picture height turns by one vertical field of view, or slides the picture by its height at the target.
    if (kind === "look") return lookCamera(pose, (dx / height) * fov, (-dy / height) * fov);
    const span = 2 * Math.min(50, Math.max(0.5, cameraBasis(pose).distance)) * Math.tan(fov / 2);
    return moveCamera(pose, (-dx / height) * span, (dy / height) * span);
  });
}

function onViewfinderUp(event: PointerEvent) {
  if (!dragKind.value || event.pointerId !== dragPointer) return;
  const element = event.currentTarget as HTMLElement;
  if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
  dragKind.value = null;
  dragPointer = -1;
  commitEdit();
}

function onViewfinderWheel(event: WheelEvent) {
  event.preventDefault();
  event.stopPropagation();
  const scaleBy = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewfinderSize.value.height || 200 : 1;
  const delta = Math.min(240, Math.max(-240, event.deltaY * scaleBy));
  if (!delta || busy.value) return;
  if (wheelPending && event.altKey !== wheelZoom) applyWheel(wheelPending);
  wheelZoom = event.altKey;
  wheelPending += delta;
  playing.value = false;
  clearTimeout(wheelTimer);
}

function applyWheel(delta: number) {
  wheelPending -= delta;
  editPose(pose => (wheelZoom
    ? zoomCamera(pose, Math.exp(-delta * 0.0015), aspect.value, isV4.value)
    : moveCamera(pose, 0, 0, -delta * 0.0015 * Math.min(20, Math.max(1, cameraBasis(pose).distance)))));
}

/** A wheel notch is eased in over a few frames (same total move) instead of one jump; committed once it settles. */
function stepWheel(now: number) {
  if (!wheelPending) {
    lastWheelTime = now;
    return;
  }
  const ms = Math.min(50, Math.max(0, now - lastWheelTime));
  lastWheelTime = now;
  applyWheel(Math.abs(wheelPending) < 1 ? wheelPending : wheelPending * (1 - Math.exp(-ms / 45)));
  if (!wheelPending) {
    wheelCommitDue = true;
    wheelTimer = setTimeout(() => {
      wheelCommitDue = false;
      commitEdit();
    }, 160);
  }
}

/** Finish an eased wheel move on the frame it started on (committed there) before the playhead or play state changes. */
function settleWheel() {
  if (!wheelPending && !wheelCommitDue) return;
  if (busy.value) {
    dropWheel();
    return;
  }
  if (wheelPending) applyWheel(wheelPending);
  dropWheel();
  commitEdit();
}

/** Forget an eased wheel move whose keyframes or desk are being replaced. */
function dropWheel() {
  wheelPending = 0;
  wheelCommitDue = false;
  clearTimeout(wheelTimer);
}

// ---- Keys: captured on window while the desk is open, so the canvas host does not see them ----

const flyCodes = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "KeyR", "KeyF"]);
const heldKeys = new Set<string>();
let fastFlight = false;
let lastKeyTime = 0;

// Typing, or a confirm box opened on top of the desk.
function isTyping(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  return Boolean(element && (element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName) || element.closest?.(".el-message-box")));
}

// Embedded, the canvas tab and the director chat share the page: only keys meant for the desk.
function deskHasKeys() {
  return !props.embedded || pointerInside.value || Boolean(deskRootEl.value?.contains(document.activeElement));
}

function onKeyDown(event: KeyboardEvent) {
  if (!dialogOpened.value || !desk.value || busy.value || !deskHasKeys()) return;
  if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  const consume = () => {
    event.preventDefault();
    event.stopPropagation();
  };
  fastFlight = event.shiftKey;
  if (event.code === "KeyK") {
    consume();
    if (!event.repeat) setKeyframe();
  } else if (event.code === "Space") {
    consume();
    if (!event.repeat) togglePlay();
  } else if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
    consume();
    playing.value = false;
    seek(frameIndex.value + (event.code === "ArrowLeft" ? -1 : 1));
  } else if (activePane.value === "overview") {
    if (event.code === "KeyW" || event.code === "KeyE") {
      consume();
      setGizmo(event.code === "KeyW" ? "camera" : "target");
    }
  } else if (flyCodes.has(event.code)) {
    consume();
    playing.value = false;
    heldKeys.add(event.code);
  }
}

function onKeyUp(event: KeyboardEvent) {
  fastFlight = event.shiftKey;
  if (!heldKeys.delete(event.code)) return;
  event.preventDefault();
  event.stopPropagation();
  if (!heldKeys.size) commitEdit();
}

function onWindowBlur() {
  if (!heldKeys.size) return;
  heldKeys.clear();
  commitEdit();
}

function stepKeys(now: number) {
  if (!heldKeys.size) {
    lastKeyTime = 0;
    return;
  }
  const seconds = lastKeyTime ? Math.min(0.05, (now - lastKeyTime) / 1000) : 0;
  lastKeyTime = now;
  if (!seconds) return;
  const axis = (positive: string, negative: string) => (heldKeys.has(positive) ? 1 : 0) - (heldKeys.has(negative) ? 1 : 0);
  const step = 1.5 * (fastFlight ? 3 : 1) * seconds;
  const forward = axis("KeyW", "KeyS"), right = axis("KeyD", "KeyA"), lift = axis("KeyR", "KeyF"), roll = axis("KeyE", "KeyQ");
  editPose((pose) => {
    let next = forward || right || lift ? flyCamera(pose, forward * step, right * step, lift * step) : pose;
    if (roll) next = rollCamera(next, roll * 40 * seconds);
    return next;
  });
}

// ---- Playback ----

let playStart = 0;
let playFrom = 0;

function togglePlay() {
  settleWheel();
  if (playing.value) {
    playing.value = false;
    return;
  }
  if (frameIndex.value >= times.value.length - 1) seek(0);
  live.value = null;
  playFrom = frameIndex.value;
  playStart = performance.now();
  playing.value = true;
}

function stepPlayback(now: number) {
  if (!playing.value) return;
  const count = times.value.length;
  let index = playFrom + Math.floor(((now - playStart) / 1000) * fps.value);
  if (index >= count) {
    if (looping.value) {
      playFrom = 0;
      playStart = now;
      index = 0;
    } else {
      index = count - 1;
      playing.value = false;
    }
  }
  if (index !== frameIndex.value) frameIndex.value = index;
}

watch([frameIndex, live, currentPose], invalidate);

// ---- Timeline scrubbing ----

let trackPointer = -1;

function seekFromTrack(event: PointerEvent) {
  const rect = trackEl.value?.getBoundingClientRect();
  const d = desk.value;
  if (!rect || !d || rect.width <= 0) return;
  const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  seekTime(d.t0 + fraction * (d.t1 - d.t0));
}

function onTrackDown(event: PointerEvent) {
  if (event.button !== 0) return;
  trackPointer = event.pointerId;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  seekFromTrack(event);
}

function onTrackMove(event: PointerEvent) {
  if (event.pointerId === trackPointer) seekFromTrack(event);
}

function onTrackUp(event: PointerEvent) {
  if (event.pointerId !== trackPointer) return;
  trackPointer = -1;
  const element = event.currentTarget as HTMLElement;
  if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
}

// ---- three.js: one renderer, scissored into the overview (left) and the viewfinder (right) ----

let renderer: THREE.WebGLRenderer | null = null;
let deskScene: DeskScene | null = null;
let shotCamera: THREE.PerspectiveCamera | null = null;
let overviewCamera: THREE.PerspectiveCamera | null = null;
let orbit: OrbitControls | null = null;
let gizmo: TransformControls | null = null;
let gizmoDragging = false;
let overlay: THREE.Group | null = null;
let frustumCamera: THREE.PerspectiveCamera | null = null;
let frustumHelper: THREE.CameraHelper | null = null;
let pathLine: THREE.Line | null = null;
let autoLine: THREE.Line | null = null;
let keyMarkers: THREE.Group | null = null;
let cameraProxy: THREE.Mesh | null = null;
let targetProxy: THREE.Mesh | null = null;
let resizeObserver: ResizeObserver | null = null;
let frameRequest = 0;
let needsRender = true;
const markerGeometry = new THREE.SphereGeometry(0.06, 12, 8);
const keyMaterial = new THREE.MeshBasicMaterial({ color: 0xffc107 });
const activeKeyMaterial = new THREE.MeshBasicMaterial({ color: 0xff5722 });

function invalidate() {
  needsRender = true;
}

function lineThrough(cameras: readonly DeskCamera[], color: number, opacity: number) {
  const geometry = new THREE.BufferGeometry().setFromPoints(cameras.map(c => new THREE.Vector3(c.pos[0], c.pos[1], c.pos[2])));
  return new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
}

function disposeObject(object: THREE.Object3D | null) {
  if (!object) return;
  object.removeFromParent();
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && mesh.geometry !== markerGeometry) mesh.geometry.dispose();
    const material = mesh.material as THREE.Material | undefined;
    if (material && material !== keyMaterial && material !== activeKeyMaterial) material.dispose();
  });
}

function rebuildPathLine() {
  if (!overlay) return;
  disposeObject(pathLine);
  pathLine = lineThrough(pathCameras.value, 0x00e5ff, 1);
  overlay.add(pathLine);
}

function rebuildAutoLine() {
  if (!overlay || !desk.value) return;
  disposeObject(autoLine);
  autoLine = lineThrough(desk.value.autoCameras, 0xffffff, 0.45);
  overlay.add(autoLine);
}

function rebuildKeyMarkers() {
  if (!overlay) return;
  if (!keyMarkers) {
    keyMarkers = new THREE.Group();
    overlay.add(keyMarkers);
  }
  keyMarkers.clear();
  for (const key of keyframes.value) {
    const marker = new THREE.Mesh(markerGeometry, keyMaterial);
    marker.position.set(key.position[0], key.position[1], key.position[2]);
    marker.userData.t = key.t;
    keyMarkers.add(marker);
  }
}

function setGizmo(target: "camera" | "target") {
  gizmoMode.value = target;
  if (gizmo && cameraProxy && targetProxy) gizmo.attach(target === "camera" ? cameraProxy : targetProxy);
  invalidate();
}

function onGizmoMove() {
  const proxy = gizmoMode.value === "camera" ? cameraProxy : targetProxy;
  if (!proxy) return;
  const point = proxy.position.toArray() as [number, number, number];
  editPose(pose => (gizmoMode.value === "camera" ? { ...pose, position: point } : { ...pose, target: point }));
}

function fitViewfinder() {
  const wrap = viewfinderWrapEl.value;
  if (!wrap) return;
  const width = wrap.clientWidth - 8;
  const height = wrap.clientHeight - 8;
  if (width <= 0 || height <= 0) return;
  const ratio = aspect.value;
  viewfinderSize.value = width / height > ratio
    ? { width: Math.floor(height * ratio), height: Math.floor(height) }
    : { width: Math.floor(width), height: Math.floor(width / ratio) };
}

function init3D() {
  const d = desk.value;
  const canvas = canvasEl.value;
  const stage = stageEl.value;
  const overviewPane = overviewEl.value;
  if (renderer || !d || !canvas || !stage || !overviewPane || !dialogOpened.value) return;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  // Two panes with shadows on one canvas: a 2x HiDPI backbuffer drops frames while the camera moves.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x1d1f23);
  configureRenderer(renderer);
  deskScene = new DeskScene(d.locationData, d.characters);
  const scene = deskScene.scene;

  shotCamera = new THREE.PerspectiveCamera(40, aspect.value, 0.05, 5000);
  overviewCamera = new THREE.PerspectiveCamera(50, 1, 0.05, 5000);
  const span = Math.max(Number(d.locationData.size?.width_m) || 10, Number(d.locationData.size?.depth_m) || 10, 4);
  const focus = d.currentCameras[0]?.look ?? [0, 0, 0];
  overviewCamera.position.set(focus[0] + span * 0.25, span * 1.1, focus[2] + span * 0.9);
  orbit = new OrbitControls(overviewCamera, overviewPane);
  orbit.target.set(focus[0], 0, focus[2]);
  orbit.update();
  orbit.addEventListener("change", invalidate);

  overlay = new THREE.Group();
  scene.add(overlay);
  frustumCamera = new THREE.PerspectiveCamera(40, aspect.value, 0.05, 1);
  frustumHelper = new THREE.CameraHelper(frustumCamera);
  overlay.add(frustumHelper);
  cameraProxy = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.2), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
  targetProxy = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff1744 }));
  overlay.add(cameraProxy, targetProxy);
  rebuildAutoLine();
  rebuildPathLine();
  rebuildKeyMarkers();

  gizmo = new TransformControls(overviewCamera, overviewPane);
  gizmo.setSize(0.7);
  gizmo.addEventListener("dragging-changed", (event) => {
    gizmoDragging = Boolean(event.value);
    if (orbit) orbit.enabled = !gizmoDragging;
    if (!gizmoDragging) commitEdit();
  });
  gizmo.addEventListener("objectChange", onGizmoMove);
  gizmo.addEventListener("change", invalidate);
  scene.add(gizmo.getHelper());
  setGizmo(gizmoMode.value);

  resizeObserver = new ResizeObserver(() => {
    if (!renderer) return;
    // Resizing the canvas clears it: only when the size really changed, and drawn again before the browser paints
    // (after Vue applies the new viewfinder size), not one blank frame later.
    const size = renderer.getSize(new THREE.Vector2());
    if (stage.clientWidth && stage.clientHeight && (size.x !== stage.clientWidth || size.y !== stage.clientHeight)) {
      renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    }
    fitViewfinder();
    invalidate();
    void nextTick(() => {
      if (!needsRender) return;
      needsRender = false;
      renderNow();
    });
  });
  resizeObserver.observe(stage);
  if (viewfinderWrapEl.value) resizeObserver.observe(viewfinderWrapEl.value);
  frameRequest = requestAnimationFrame(loop);
}

function cutawayAt(index: number) {
  return previewFits.value ? preview.value!.cutaway[index] ?? null : null;
}

function syncOverlay(pose: Framing) {
  if (!shotCamera || !frustumCamera || !frustumHelper || !cameraProxy || !targetProxy) return;
  frustumCamera.position.copy(shotCamera.position);
  frustumCamera.quaternion.copy(shotCamera.quaternion);
  frustumCamera.fov = shotCamera.fov;
  frustumCamera.far = Math.min(4, Math.max(0.5, cameraBasis(pose).distance));
  frustumCamera.updateProjectionMatrix();
  frustumCamera.updateMatrixWorld();
  frustumHelper.update();
  if (!(gizmoDragging && gizmoMode.value === "camera")) cameraProxy.position.set(...pose.position);
  cameraProxy.quaternion.copy(shotCamera.quaternion);
  if (!(gizmoDragging && gizmoMode.value === "target")) targetProxy.position.set(...pose.target);
  for (const marker of keyMarkers?.children ?? []) {
    (marker as THREE.Mesh).material = Math.abs(marker.userData.t - currentTime.value) <= tolerance.value ? activeKeyMaterial : keyMaterial;
  }
}

function drawPane(element: HTMLElement | null, camera: THREE.PerspectiveCamera, canvasRect: DOMRect, fitAspect: boolean) {
  if (!renderer || !deskScene || !element) return;
  const rect = element.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const x = rect.left - canvasRect.left;
  const y = canvasRect.bottom - rect.bottom;
  renderer.setViewport(x, y, rect.width, rect.height);
  renderer.setScissor(x, y, rect.width, rect.height);
  if (fitAspect) {
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
  }
  renderer.render(deskScene.scene, camera);
}

function renderNow() {
  const d = desk.value;
  if (!renderer || !deskScene || !shotCamera || !overviewCamera || !overlay || !gizmo || !d?.frames.length) return;
  const index = Math.min(frameIndex.value, d.frames.length - 1);
  deskScene.applyFrame(d.frames[index]!, cutawayAt(index));
  const pose = currentPose.value;
  if (pose) {
    shotCamera.aspect = aspect.value;
    deskScene.applyCamera(shotCamera, { pos: pose.position, look: pose.target, fov: pose.fov, roll: pose.roll });
    syncOverlay(pose);
  }
  const canvasRect = renderer.domElement.getBoundingClientRect();
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  drawPane(overviewEl.value, overviewCamera, canvasRect, true);
  // The viewfinder shows only what the official render would: no path, frustum or gizmo.
  const helper = gizmo.getHelper();
  const helperVisible = helper.visible;
  overlay.visible = false;
  helper.visible = false;
  drawPane(viewfinderEl.value, shotCamera, canvasRect, false);
  overlay.visible = true;
  helper.visible = helperVisible;
  renderer.setScissorTest(false);
}

function loop(now: number) {
  frameRequest = requestAnimationFrame(loop);
  stepPlayback(now);
  stepKeys(now);
  stepWheel(now);
  if (!needsRender) return;
  needsRender = false;
  renderNow();
}

function teardown3D() {
  cancelAnimationFrame(frameRequest);
  frameRequest = 0;
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (gizmo) {
    gizmo.detach();
    gizmo.getHelper().removeFromParent();
    gizmo.dispose();
  }
  gizmo = null;
  orbit?.dispose();
  orbit = null;
  disposeObject(overlay);
  frustumHelper?.dispose();
  overlay = pathLine = autoLine = keyMarkers = null;
  cameraProxy = targetProxy = null;
  frustumHelper = null;
  frustumCamera = shotCamera = overviewCamera = null;
  deskScene?.dispose();
  deskScene = null;
  if (renderer) {
    renderer.dispose();
    renderer.forceContextLoss();
  }
  renderer = null;
  gizmoDragging = false;
}

watch(desk, async () => {
  await nextTick();
  init3D();
  fitViewfinder();
});

// ---- Dialog lifecycle ----

watch(() => props.modelValue, (open) => {
  if (!open) return;
  deskData.value = null;
  loadError.value = "";
  notice.value = "";
  frameIndex.value = 0;
  playing.value = false;
  live.value = null;
  void loadDesk();
}, { immediate: true });

function onOpened() {
  dialogOpened.value = true;
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("blur", onWindowBlur);
  void nextTick(() => {
    init3D();
    fitViewfinder();
  });
}

function stopListening() {
  window.removeEventListener("keydown", onKeyDown, true);
  window.removeEventListener("keyup", onKeyUp, true);
  window.removeEventListener("blur", onWindowBlur);
  heldKeys.clear();
}

function onClosed() {
  dialogOpened.value = false;
  stopListening();
  teardown3D();
  clearTimeout(previewTimer);
  dropWheel();
  previewAbort?.abort();
  waitAbort?.abort();
  playing.value = false;
}

onMounted(() => {
  if (props.embedded) onOpened();
});

onBeforeUnmount(() => {
  onClosed();
  markerGeometry.dispose();
  keyMaterial.dispose();
  activeKeyMaterial.dispose();
});

async function beforeClose(done: () => void) {
  settleWheel();
  const reasons: string[] = [];
  if (busy.value) reasons.push("重做预演还在后台进行，关掉窗口不会停止它，进度会显示在顶部阶段栏右侧。");
  if (dirty.value || unsavedPose.value) reasons.push("有未应用的草稿：关键帧留在本机浏览器里，下次打开本镜会提示恢复（未按 K 记下的机位会丢失）。");
  if (reasons.length) {
    const ok = await ElMessageBox.confirm(reasons.join("\n"), `关闭${wbTerm("cameraDesk")}`, {
      confirmButtonText: "关闭",
      cancelButtonText: "继续编辑",
      type: "warning",
      closeOnClickModal: false,
      distinguishCancelAndClose: true,
    }).then(() => true, () => false);
    if (!ok) return;
  }
  done();
}

function requestClose() {
  void beforeClose(() => emit("update:modelValue", false));
}

/** Embedded: the host switches to another shot or to the board only when this says yes (same check as closing). */
async function confirmLeave() {
  let leave = false;
  await beforeClose(() => { leave = true; });
  return leave;
}

defineExpose({ confirmLeave });

// 开始出片 goes on with the applied cameras only: a draft that was never applied stays in this browser.
async function startFilm() {
  settleWheel();
  if (busy.value || !previsReady.value) return;
  if (dirty.value || unsavedPose.value) {
    const ok = await ElMessageBox.confirm(
      "还有没套用的机位草稿。开始出片只用已经套用的机位；草稿留在本机浏览器里，不会进入这次出片。要用它，请先点「按新轨迹重做预演」。",
      "开始出片",
      { confirmButtonText: "仍然开始出片", cancelButtonText: "回去套用", type: "warning", closeOnClickModal: false, distinguishCancelAndClose: true },
    ).then(() => true, () => false);
    if (!ok) return;
  }
  emitC2dOpenRunDialog({ projectId: props.projectId, target: "continue" });
  emit("update:modelValue", false);
}

function handBack() {
  settleWheel();
  if (!canUsePath.value) return;
  emit("next", { keyframes: cloneKeyframes(keyframes.value), interpolation: interpolation.value });
}

// ---- Interactive apply: free, no LLM (scripts/c2d_previs_apply.py under C2D_FORBID_LLM) ----

let waitAbort: AbortController | null = null;

// The apply only re-records the white model: the 04 prompt and the takes stay on the old camera until a recompile.
async function offerReshoot(callId: string, calls: string[]) {
  const go = await ElMessageBox.confirm(
    `${calls.join("、")}的视频提示词和已拍的片子还是旧机位。要用新机位，需要在 04 视频卡上「按新机位重新编译并重拍」：先重写提示词（调用大模型），再拍 1 条（付费，确认前会先估价）。`,
    "白模已按新机位重做",
    { confirmButtonText: "去 04 视频卡", cancelButtonText: "稍后", type: "info", distinguishCancelAndClose: true },
  ).then(() => true, () => false);
  if (!go) return;
  emit("update:modelValue", false);
  emitC2dOpenPeerCard("rollout", { projectId: props.projectId, callId });
}

function confirmMarked(callIds: string[]) {
  return ElMessageBox.confirm(wbTerm("markedCallsHint").replace("{calls}", callIds.map(id => callLabel(id)).join("、")), "这些段会标为『条件已变·待人工确认』", {
    confirmButtonText: "继续更新预演",
    cancelButtonText: "取消",
    type: "warning",
    closeOnClickModal: false,
    distinguishCancelAndClose: true,
  }).then(() => true, () => false);
}

async function runApply(action: "save" | "clear") {
  settleWheel();
  if (!desk.value || busy.value) return;
  if (action === "save" && !canApply.value) return;
  busy.value = true;
  waitAbort = new AbortController();
  const path = action === "save" ? { keyframes: cloneKeyframes(keyframes.value), interpolation: interpolation.value } : null;
  try {
    const outcome = await applyDeskPath(props.projectId, props.shotId, action, path, {
      onProgress: (text) => { busyText.value = text; },
      confirmMarked,
      onImpactChanged: () => ElMessage.warning(previsApplyErrorLabel("impact_changed")),
      signal: waitAbort.signal,
    });
    if (outcome.status === "declined") return;
    const { result, code } = outcome;
    const calls = (result?.apply?.affected_calls ?? []).map(id => callLabel(id));
    const llmCalls = result?.apply?.llm_calls ?? 0;
    const llmText = llmCalls > 0 ? `调用大模型 ${llmCalls} 次` : "免费";
    if (!outcome.ok) ElMessage.warning(result?.message || previsApplyErrorLabel(code));
    else if (action === "save") ElMessage.success(`预演已按新轨迹重做${calls.length ? `，重录 ${calls.join("、")} 的白模` : ""}（${llmText}）`);
    else ElMessage.success(`已回到自动机位${calls.length ? `，重录 ${calls.join("、")}` : ""}（${llmText}）`);
    const warnings = (result?.apply?.warnings_zh ?? []).filter(Boolean);
    if (outcome.ok && warnings.length) ElMessage.warning({ message: warnings.join("；"), duration: 7000 });
    clearDeskDraft(props.projectId, props.shotId);
    emitC2dRefresh(props.projectId);
    emit("applied");
    await loadDesk();
    const firstCall = outcome.ok ? result?.apply?.affected_calls?.[0] : undefined;
    if (firstCall) void offerReshoot(firstCall, calls);
  } catch (err) {
    if (waitAbort?.signal.aborted) ElMessage.info("重做预演仍在后台进行，进度会显示在顶部阶段栏右侧");
    else ElMessage.error(err instanceof Error ? err.message : "重做预演失败");
  } finally {
    busy.value = false;
    busyText.value = "";
    waitAbort = null;
    // A gesture that ended during the apply (commitEdit waits while busy); a no-op after loadDesk reset live,
    // and nothing once the dialog has closed (closing aborts the apply).
    if (dialogOpened.value) commitEdit();
  }
}
</script>

<style lang="scss" scoped>
.c2dCameraDesk {
  height: 100%;
  min-height: 0;
  padding: 8px 10px;
  box-sizing: border-box;
  container-type: inline-size;

  // A narrow right pane: the overview above the viewfinder instead of beside it.
  @container (max-width: 640px) {
    .deskRoot .deskStage {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
      min-height: 420px;
    }
  }
}

.deskRoot {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: 100%;
  min-height: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--el-text-color-regular);

  .deskMessage {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 40px;
    color: var(--uiMuted);
    font-size: 13px;

    &.error { color: var(--uiBad); }
  }

  .bannerRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 14px;
    min-height: 24px;

    .fact { color: var(--uiMuted); }
    .noticeText { color: var(--uiLive); }
    .warnText { color: var(--uiWarn); }
  }

  .staleBanner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding-block: 6px;
    padding-inline: 12px 6px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--uiBad) 9%, transparent);
    color: var(--uiInk);

    > span { margin-inline-end: auto; }

    .el-button + .el-button { margin-inline-start: 0; }
  }

  // 两块面板只画边框与浮层，画面由下面的 3D 画布按面板位置绘制；面板的尺寸与间距不能变。
  .deskStage {
    position: relative;
    flex: 1;
    min-height: 240px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 6px;

    .deskCanvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }

    // 浮在画面上的小标签：墨色半透明底，主题切换时与画面始终有对比。
    .paneLabel,
    .readouts span,
    .gizmoSwitch {
      background: color-mix(in srgb, var(--uiInk) 68%, transparent);
      color: var(--uiOnInk);
    }

    .overviewPane {
      position: relative;
      z-index: 1;
      border: 1px solid var(--uiLine);
      border-radius: var(--ui-radius);
      cursor: grab;
      transition: border-color var(--uiBase) var(--uiEase);

      &.active { border-color: color-mix(in srgb, var(--uiLive) 70%, transparent); }

      .paneLabel {
        position: absolute;
        top: 6px;
        inset-inline-start: 8px;
        padding: 1px 8px;
        border-radius: var(--uiRadiusPill);
        pointer-events: none;
      }

      // 两项等宽，一块主色滑块在两项之间滑动。
      .gizmoSwitch {
        position: absolute;
        top: 6px;
        inset-inline-end: 8px;
        display: grid;
        grid-auto-columns: minmax(0, 1fr);
        grid-auto-flow: column;
        padding: 2px;
        border-radius: var(--uiRadiusPill);

        &::before {
          content: "";
          position: absolute;
          inset-block: 2px;
          inset-inline-start: 2px;
          width: calc(50% - 2px);
          border-radius: var(--uiRadiusPill);
          background: var(--uiLive);
          transform: translateX(calc(var(--gizmoIndex, 0) * 100%));
          transition: transform var(--uiSlow) var(--uiEase);
        }

        &:dir(rtl)::before { transform: translateX(calc(var(--gizmoIndex, 0) * -100%)); }

        button {
          position: relative;
          min-height: 24px;
          padding: 0 10px;
          border: 0;
          border-radius: var(--uiRadiusPill);
          background: transparent;
          color: inherit;
          font: inherit;
          font-weight: 550;
          white-space: nowrap;
          opacity: 0.72;
          cursor: pointer;
          transition: opacity var(--uiFast), color var(--uiBase);

          &:hover { opacity: 1; }
          &.active { opacity: 1; color: var(--el-color-white); }
          &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 2px; }
        }
      }
    }

    .viewfinderWrap {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 0;
      min-height: 0;

      .viewfinderPane {
        position: relative;
        outline: 1px solid var(--uiLineStrong);
        cursor: crosshair;
        touch-action: none;
        transition: outline-color var(--uiBase) var(--uiEase);

        &.active { outline: 2px solid var(--uiLive); }
        &.dragging { cursor: grabbing; }

        .readouts {
          position: absolute;
          inset-inline-start: 6px;
          bottom: 6px;
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
          pointer-events: none;

          span {
            padding: 1px 8px;
            border-radius: var(--uiRadiusPill);
            font-family: var(--uiMono);
            font-variant-numeric: tabular-nums;
          }

          .keyChip {
            background: var(--uiLive);
            color: var(--el-color-white);
            font-family: inherit;
            font-weight: 550;
          }
        }

        .unsavedChip {
          position: absolute;
          top: 6px;
          inset-inline: 0;
          width: max-content;
          max-width: calc(100% - 12px);
          margin-inline: auto;
          padding: 2px 10px;
          border-radius: var(--uiRadiusPill);
          background: var(--uiWarn);
          color: var(--uiOnInk);
          font-weight: 550;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          pointer-events: none;
        }
      }
    }
  }

  .gestureHint { color: var(--uiFaint); }

  // 测得的运镜与问题：两列，各自一行小标题，标题之下不再加框。
  .infoRow {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: 16px;
    // A fixed basis: text that comes and goes here must not resize the 3D stage above (a resize clears the canvas);
    // it may still shrink on a short window so the timeline and buttons stay visible.
    flex: 0 1 110px;
    min-height: 0;
    overflow-y: auto;
    padding-block-start: 8px;
    border-block-start: 1px solid var(--uiLine);

    .infoBlock {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .infoTitle {
      margin-block-end: 2px;
      font-weight: 550;
      color: var(--uiMuted);

      small {
        font-size: 12px;
        font-weight: 400;
        color: var(--uiFaint);
      }
    }

    .measuredText {
      font-size: 13px;
      line-height: 20px;
      color: var(--uiInk);
      word-break: break-word;
    }

    .issueLine {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-block-start: 2px;
    }
  }

  .dangerText { color: var(--uiBad); }
  .mutedText { color: var(--uiMuted); }

  .timeline {
    display: flex;
    flex-direction: column;
    gap: 8px;

    .transport {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;

      .el-button + .el-button { margin-inline-start: 0; }

      .transportGap {
        width: 1px;
        height: 16px;
        margin-inline: 4px;
        background: var(--uiLine);
      }

      .keyCount {
        margin-inline-start: auto;
        font-family: var(--uiMono);
        font-variant-numeric: tabular-nums;
        color: var(--uiMuted);
      }
    }

    // 轨道：已播部分染主色，播放头与当前关键帧用主色，其余关键帧用墨色描边。
    .track {
      position: relative;
      height: 34px;
      overflow: hidden;
      border-radius: var(--ui-radius);
      background: var(--el-fill-color-light);
      cursor: pointer;
      touch-action: none;

      .trackFill {
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        background: color-mix(in srgb, var(--uiLive) 14%, transparent);
        pointer-events: none;
      }

      .tick {
        position: absolute;
        bottom: 1px;
        transform: translateX(-50%);
        font-family: var(--uiMono);
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        color: var(--uiFaint);
        pointer-events: none;
      }

      .keyDiamond {
        position: absolute;
        top: 6px;
        width: 11px;
        height: 11px;
        margin-left: -5.5px;
        padding: 0;
        border: 1.5px solid var(--uiInk);
        border-radius: 2px;
        background: var(--uiCard);
        transform: rotate(45deg);
        cursor: pointer;
        transition: transform var(--uiFast) var(--uiEase), background-color var(--uiBase), border-color var(--uiBase);

        &:hover { transform: rotate(45deg) scale(1.15); }

        &.active {
          border-color: var(--uiLive);
          background: var(--uiLive);
          transform: rotate(45deg) scale(1.2);
        }

        &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 2px; }
      }

      .playhead {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 2px;
        margin-left: -1px;
        border-radius: 999px;
        background: var(--uiLive);
        pointer-events: none;
      }
    }
  }

  // 次要按钮：开着的开关和设关键帧用主色字，删除用错误色字；每个界面只有一个墨色主按钮。
  .toggleButton.on,
  .keyButton {
    --el-button-text-color: var(--uiLive);
    --el-button-border-color: color-mix(in srgb, var(--uiLive) 40%, transparent);
    --el-button-hover-text-color: var(--uiLive);
    --el-button-hover-border-color: var(--uiLive);
    --el-button-hover-bg-color: color-mix(in srgb, var(--uiLive) 8%, transparent);
  }

  .toggleButton.on { --el-button-bg-color: color-mix(in srgb, var(--uiLive) 10%, transparent); }

  .badButton {
    --el-button-text-color: var(--uiBad);
    --el-button-hover-text-color: var(--uiBad);
    --el-button-hover-border-color: color-mix(in srgb, var(--uiBad) 50%, transparent);
    --el-button-hover-bg-color: color-mix(in srgb, var(--uiBad) 8%, transparent);
  }

  .footerRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding-block-start: 8px;
    border-block-start: 1px solid var(--uiLine);

    .busyText {
      margin-inline-end: auto;
      color: var(--uiMuted);
    }

    .el-button + .el-button { margin-inline-start: 0; }
  }
}
</style>

<style lang="scss">
// The dialog is teleported to <body>; its body must fill the full-screen height for the 3D stage.
.c2dCameraDeskDialog {
  --el-dialog-bg-color: var(--uiShell);

  display: flex;
  flex-direction: column;

  .el-dialog__title { font-size: 14px; font-weight: 600; line-height: 20px; color: var(--uiInk); }

  .el-dialog__body {
    flex: 1;
    min-height: 0;
  }
}
</style>
