<template>
  <!-- A full-screen dialog (beat card, fix dialog), or a plain section inside the host page (Studio's 「3D 预演」 tab). -->
  <component :is="embedded ? 'section' : ElDialog" v-bind="embedded ? { class: 'c2dCameraDesk' } : dialogProps">
    <div ref="deskRoot" class="deskRoot" @pointerenter="pointerInside = true" @pointerleave="pointerInside = false">
      <div v-if="loadError" class="deskMessage">
        <p>{{ loadError }}</p>
        <div class="messageActions">
          <el-button size="small" round class="uiInkButton" @click="loadDesk">再试一次</el-button>
          <el-button size="small" round @click="emit('update:modelValue', false)">{{ embedded ? "回到场景总览" : "关闭" }}</el-button>
        </div>
      </div>
      <div v-else-if="!desk" class="deskMessage"><uiStateIcon state="running" /><span class="uiShimmer">正在布置这一镜的场景…</span></div>
      <template v-else>
        <div class="bannerRow">
          <strong class="shotTitle">{{ label || shotLabel(shotId) }}</strong>
          <uiPill v-if="dirty" text="草稿，还没写回" tone="warn" />
          <uiPill v-else :text="cameraEditStateLabel(editState)" :tone="stateTone" />
          <span v-if="lockedReason" class="warnText">{{ lockedReason }}</span>
          <transition name="uiSwap" mode="out-in">
            <span v-if="notice" :key="notice" class="noticeText">{{ notice }}</span>
          </transition>
          <span v-if="sceneDrift" class="warnText">这里的画面和正式预演可能略有出入</span>
          <span class="bannerActions">
            <el-button v-if="asideDraft" size="small" text round :disabled="busy" @click="takePath(asideDraft)">打开之前的草稿</el-button>
            <el-button v-if="dirty" size="small" text round :disabled="busy" @click="dropDraft">放弃草稿</el-button>
            <el-button v-else-if="deskData?.previous && !lockedReason" size="small" text round :disabled="busy" @click="takePath(deskData.previous)">换回上一版机位</el-button>
          </span>
        </div>
        <!-- 3D 舞台的尺寸不做动画（每次尺寸变化都会清空画布），这条提示直接出现。 -->
        <div v-if="editState === 'stale' && !dirty" class="staleBanner">
          <span>{{ cameraEditStateLabel("stale") }}<template v-if="staleReason">：{{ cameraStaleReasonLabel(staleReason) }}</template></span>
          <el-button size="small" round :disabled="busy" @click="startFromAuto">从现在的自动机位重新调</el-button>
          <el-button v-if="mode !== 'fix'" size="small" round class="badButton" :disabled="busy || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="runApply('clear')">改用自动机位</el-button>
        </div>
        <div v-if="refilm" class="refilmBar" role="status">
          <span>预演已更新。{{ refilm.names }}还是用旧机位拍的，下次继续出片会自动重拍，开拍前先估价。</span>
          <el-button size="small" round :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="openShooting(refilm.callId)">重拍这一段（先看估价）</el-button>
          <el-button size="small" text round @click="refilm = null">先不拍</el-button>
        </div>

        <div ref="stage" class="deskStage" :class="{ stacked }" :style="{ '--frameRatio': aspect }">
          <canvas ref="canvas" class="deskCanvas" />
          <div
            ref="overviewPane"
            class="overviewPane"
            :class="{ active: activePane === 'overview' }"
            @pointerdown="activePane = 'overview'"
            @pointerenter="activePane = 'overview'"
            @contextmenu.prevent
          >
            <div class="paneLabel">俯瞰</div>
            <div class="stageSwitch" :style="{ '--at': gizmoMode === 'target' ? 1 : 0 }" @pointerdown.stop>
              <button type="button" :class="{ active: gizmoMode === 'camera' }" title="在俯瞰里拖动机位（W）" @click="setGizmo('camera')">拖机位</button>
              <button type="button" :class="{ active: gizmoMode === 'target' }" title="在俯瞰里拖动看向的点（E）" @click="setGizmo('target')">拖看向</button>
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
                <template v-if="shownPose">
                  <span>焦距 {{ focalMm }} mm</span>
                  <span>高 {{ shownPose.position[1].toFixed(2) }} 米</span>
                  <span v-if="Math.abs(shownPose.roll) >= 0.05">倾斜 {{ shownPose.roll.toFixed(1) }}°</span>
                </template>
              </div>
              <transition name="uiRise">
                <div v-if="comparing" class="compareChip">改动前的机位</div>
              </transition>
            </div>
          </div>
        </div>

        <!-- Say it, or press it: both change the path at once, for free, and can be taken back. -->
        <div v-if="!lockedReason" class="moveDeck">
          <form class="sayBox" @submit.prevent="onSay">
            <icon-message-2 :size="15" stroke="1.75" aria-hidden="true" />
            <input v-model="said" type="text" maxlength="80" placeholder="说一句就改：再低一点，慢慢推近" aria-label="用一句话改机位" :disabled="busy" />
            <transition name="uiSwap" mode="out-in"><span v-if="heard" :key="heard" class="heard">{{ heard }}</span></transition>
          </form>
          <div class="moves" role="group" aria-label="常用改动">
            <button v-for="move in moves" :key="move.text" type="button" :class="{ compound: move.compound }" :disabled="busy" @click="onMove(move.edit)">{{ move.text }}</button>
            <el-dropdown class="moreMoves" trigger="click" placement="bottom-start" :showArrow="false" :disabled="busy" @command="(edit: CameraEdit) => onMove(edit)">
              <button type="button" :disabled="busy">更多<icon-chevron-down :size="14" aria-hidden="true" /></button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item v-for="move in moves.filter(item => item.compound)" :key="move.text" :command="move.edit">{{ move.text }}</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
          <div class="deckEnd">
            <div class="stageSwitch plain" :style="{ '--at': scope === 'moment' ? 1 : 0 }">
              <button type="button" :class="{ active: scope === 'whole' }" title="拖动或点按钮时，整个镜头一起变，原来的运动保留" @click="scope = 'whole'">整个镜头</button>
              <button type="button" :class="{ active: scope === 'moment' }" title="只改播放头所在的这一刻，前后自动过渡" @click="scope = 'moment'">只改这一刻</button>
            </div>
            <button type="button" class="iconAction" title="撤销（Ctrl+Z）" aria-label="撤销" :disabled="busy || !past.length" @click="undo"><icon-arrow-back-up :size="17" /></button>
            <button type="button" class="iconAction" title="重做（Ctrl+Shift+Z）" aria-label="重做" :disabled="busy || !future.length" @click="redo"><icon-arrow-forward-up :size="17" /></button>
            <button
              type="button"
              class="compareButton"
              title="按住看改动前"
              aria-label="按住看改动前"
              :disabled="!dirty"
              @pointerdown="comparing = true"
              @pointerup="comparing = false"
              @pointerleave="comparing = false"
              @pointercancel="comparing = false"
            ><icon-eye :size="17" aria-hidden="true" /><span>按住看改动前</span></button>
          </div>
        </div>

        <div class="timeline">
          <div class="transport">
            <button type="button" class="iconAction" :title="playing ? '暂停（空格）' : '播放（空格）'" :aria-label="playing ? '暂停' : '播放'" @click="togglePlay">
              <component :is="playing ? IconPlayerPauseFilled : IconPlayerPlayFilled" :size="16" />
            </button>
          </div>
          <div class="track" @pointerdown="onTrackDown" @pointermove="onTrackMove" @pointerup="onTrackUp" @pointercancel="onTrackUp">
            <div ref="marks" class="marks">
              <div class="trackFill" :style="{ width: `calc(${playheadPercent}% + 10px)` }" />
              <span
                v-for="tick in ticks"
                :key="`tick${tick.value}`"
                class="tick"
                :style="{ left: `${tick.at}%`, '--at': tick.at / 100 }"
              >{{ tick.value }}s</span>
              <button
                v-for="(key, i) in keyframes"
                :key="`key${i}`"
                type="button"
                class="keyDiamond"
                :class="{ active: Math.abs(key.t - currentTime) <= tolerance }"
                :style="{ left: `${percentOf(key.t)}%` }"
                :title="`机位点 ${formatSeconds(key.t - desk.t0)} 秒`"
                @pointerdown.stop
                @click="seekTime(key.t)"
              />
              <div class="playhead" :style="{ left: `${playheadPercent}%` }" />
            </div>
          </div>
          <div v-if="!lockedReason" class="transport">
            <button type="button" class="iconAction" title="在这一刻加一个机位点（K）" aria-label="加机位点" :disabled="busy || onKeyframe" @click="setKeyframe()"><icon-diamond :size="16" /></button>
            <button type="button" class="iconAction" title="删掉这个机位点" aria-label="删机位点" :disabled="busy || !onKeyframe || keyframes.length < 2" @click="deleteKeyframe"><icon-diamond-off :size="16" /></button>
          </div>
        </div>

        <!-- The measurement, then what is wrong; the notes only behind 详细数据. -->
        <div ref="info" class="infoRow">
          <div class="measuredText" :title="shownMeasured.tip">
            <span :class="{ uiShimmer: previewLoading }">{{ (measuredOpen ? shownMeasured.text : shownMeasured.text.split("。")[0]) || "机位没有数据" }}</span>
            <el-button v-if="shownMeasured.text.includes('。') || shownNotes.length || desk?.lossy?.length" size="small" text class="measuredMore" @click="measuredOpen = !measuredOpen">{{ measuredOpen ? "收起" : "详细数据" }}</el-button>
          </div>
          <div v-if="shownAllowDraftVideo === false" class="dangerText">{{ wbTerm("draftVideoDropped") }}</div>
          <div v-if="previewError" class="dangerText">{{ previewError }}</div>
          <div v-for="err in allKeyframeErrors" :key="err" class="dangerText">{{ err }}</div>
          <div v-for="held in desk?.reviewErrors" :key="held.code + held.text" class="issueLine">
            <uiPill :text="held.cameraCanFix ? '换机位能解决' : '换机位解决不了'" :tone="held.cameraCanFix ? 'warn' : 'bad'" />
            <span>{{ held.text }}</span>
          </div>
          <div v-for="(issue, i) in shownIssues" :key="`iss${i}`" class="issueLine">
            <uiPill :text="severityLabel(issue.severity)" :tone="issue.severity === 'error' ? 'bad' : 'warn'" />
            <span :title="[issue.code, issue.entity].filter(Boolean).join(' · ')">{{ issueText(issue) }}</span>
          </div>
          <template v-if="measuredOpen">
            <!-- Stage 03 V4 previs: how the padded tail of a short shot moves, and what the desk draws more simply. -->
            <div v-for="note in shownNotes" :key="note" class="mutedText">{{ note }}</div>
            <div v-if="desk?.lossy?.length" class="mutedText" :title="desk.lossy.map(line => line.replace(/^\w+：/, '')).join('\n')">布景有 {{ desk.lossy.length }} 处是简化画的</div>
          </template>
        </div>

        <div class="footerRow">
          <span class="gestureHint" :title="keysTip"><icon-keyboard :size="17" aria-hidden="true" /><span>画面里：左键转向，右键平移，滚轮推拉 · 更多按键</span></span>
          <transition name="uiSwap" mode="out-in">
            <span :key="busyText || String(readOnly)" class="busyText" :class="{ uiShimmer: Boolean(busyText) }">{{ busyText || (readOnly ? c2dReadOnlyTip : "") }}</span>
          </transition>
          <el-button v-if="!embedded" size="small" round @click="requestClose">{{ mode === "fix" ? "取消" : "关闭" }}</el-button>
          <el-button v-if="mode === 'fix'" size="small" round class="uiInkButton" :disabled="!canUsePath" @click="handBack">下一步：看影响和估价</el-button>
          <template v-else-if="!lockedReason">
            <el-button v-if="hasRecord && !dirty" size="small" text round :disabled="busy || readOnly" @click="runApply('clear')">{{ wbTerm("clearFree") }}</el-button>
            <el-button v-if="previsReady && !dirty" size="small" round :disabled="busy" @click="startFilm">继续拍片</el-button>
            <el-button size="small" round class="uiInkButton" :loading="busy" :disabled="!canApply || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="runApply('save')">写回预演（免费）</el-button>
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
import { ElButton, ElDialog, ElDropdown, ElDropdownItem, ElDropdownMenu, ElMessage } from "element-plus";
import { IconArrowBackUp, IconArrowForwardUp, IconChevronDown, IconDiamond, IconDiamondOff, IconEye, IconKeyboard, IconMessage2, IconPlayerPauseFilled, IconPlayerPlayFilled } from "@tabler/icons-vue";
import { c2dReadOnlyTip, emitC2dOpenRunDialog, emitC2dRefresh, useC2dRunState } from "@code2verse/node-shared/c2dClient";
import {
  cameraEditReasonLabel,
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
import { callLabel, shotLabel } from "@code2verse/node-shared/c2dLabels";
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
  type DeskPath,
  type DeskPreview,
  type PrevisDeskResponse,
} from "@code2verse/node-shared/c2dCameraEdit";
import { CameraMark, DeskScene, PORTED_FROM_SHA, configureRenderer } from "./deskScene";
import { readCameraNote, type CameraNote } from "./cameraWords";
import {
  carryFraming,
  checkKeyframes,
  clearDeskDraft,
  cameraBasis,
  deskLimits,
  editAmount,
  editPath,
  flyCamera,
  focalFromFov,
  framingOfCamera,
  framingOfKeyframe,
  keyframeIndexAt,
  keyframeOf,
  loadDeskDraft,
  lookCamera,
  mixFraming,
  moveCamera,
  removeKeyframe,
  rollCamera,
  sameKeyframes,
  saveDeskDraft,
  seedKeyframesFrom,
  upsertKeyframe,
  zoomCamera,
  type CameraEdit,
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
   * unmount (remount it per shot), there is no close button (the host calls `settle` before it switches away: a change not written back stays as a draft), and
   * the keys only work while the pointer or the focus is in the desk. `update:modelValue` false then means the desk sent
   * the user elsewhere (the run dialog, a video card).
   */
  embedded?: boolean;
  /** The shot's name as the page around the desk writes it. */
  label?: string;
}>(), { mode: "interactive", embedded: false, label: "" });

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  next: [path: { keyframes: DeskKeyframe[]; interpolation: DeskInterpolation }];
  applied: [];
  /** What the camera does now, in words: the director gets it when the user speaks about 「这个镜头」. */
  describe: [text: string];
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
// Pose moved by hand that is not (yet) a keyframe; it wins over the path until committed or the playhead moves.
const live = shallowRef<Framing | null>(null);
const preview = shallowRef<DeskPreview | null>(null);
// The path a change gives on every frame, worked out here until Python's smoothed one arrives.
const draftCameras = shallowRef<DeskCamera[] | null>(null);
// 整个镜头: a change moves every keyframe alike. 只改这一刻: it is a keyframe at the playhead.
const scope = ref<"whole" | "moment">("whole");
const comparing = ref(false);
const said = ref("");
const heard = ref("");
// A draft made on a camera that was replaced elsewhere: kept aside until the user takes it or starts another.
const asideDraft = shallowRef<DeskPath | null>(null);
const refilm = shallowRef<{ callId: string; names: string } | null>(null);
const previewLoading = ref(false);
const previewError = ref("");
const busy = ref(false);
const busyText = ref("");
const activePane = ref<"overview" | "viewfinder">("viewfinder");
const gizmoMode = ref<"camera" | "target">("camera");
const viewfinderSize = ref({ width: 0, height: 0 });
// The overview above the viewfinder instead of beside it (chooseLayout).
const stacked = ref(false);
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
const marksEl = useTemplateRef<HTMLDivElement>("marks");
const infoEl = useTemplateRef<HTMLDivElement>("info");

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

const previewFits = computed(() => {
  const p = preview.value;
  return Boolean(p && keyframes.value.length && p.cameras.length === times.value.length);
});
/** Cameras on desk.times: Python's smoothing of the keyframes, or the current world's cameras when there are none. */
const pathCameras = computed<DeskCamera[]>(() => draftCameras.value ?? (previewFits.value ? preview.value!.cameras : desk.value?.currentCameras ?? []));

function poseAt(index: number): Framing | null {
  const at = keyframeIndexAt(keyframes.value, times.value[index] ?? Number.NaN, tolerance.value);
  // The smoothed path passes through every keyframe, so showing the key itself avoids a jump while Python recomputes.
  if (at >= 0) return framingOfKeyframe(keyframes.value[at]!);
  const camera = pathCameras.value[index];
  return camera ? framingOfCamera(camera) : null;
}
const isV4 = computed(() => desk.value?.engine === "v4");
const currentPose = computed(() => live.value ?? poseAt(frameIndex.value));
const originalPose = computed(() => {
  const camera = desk.value?.currentCameras[frameIndex.value];
  return camera ? framingOfCamera(camera) : null;
});
const shownPose = computed(() => (comparing.value ? originalPose.value : currentPose.value));
const lens = computed(() => ({ aspect: aspect.value, v4: isV4.value }));
const focalMm = computed(() => (shownPose.value ? Math.round(focalFromFov(shownPose.value.fov, aspect.value, isV4.value)) : 0));
/** Why a change here could never reach the video (a text-controlled shot …); the shot can still be looked at. */
const lockedReason = computed(() => {
  const edit = cameraEdit.value;
  return edit && !edit.supported ? cameraEditReasonLabel(edit.reason ?? "", isV4.value ? "web" : null) : "";
});

const dirty = computed(() => !sameKeyframes(keyframes.value, baseline.value));
const localErrors = computed(() => (desk.value && keyframes.value.length ? checkKeyframes(keyframes.value, desk.value.times[0]!, desk.value.times.at(-1)!, isV4.value) : []));
const allKeyframeErrors = computed(() => [...localErrors.value, ...(preview.value?.keyframeErrors ?? []).map(formatKeyframeError)]);
const measuredOpen = ref(false);
const shownMeasured = computed(() => {
  const src = keyframes.value.length && preview.value ? preview.value : desk.value;
  const en = src?.measuredText ?? "";
  return { text: measuredShown(en, src?.measuredTextZh), tip: measuredOriginalTip(en, src?.measuredTextZh) };
});
const shownIssues = computed(() => (keyframes.value.length && preview.value ? preview.value.issues : desk.value?.issues) ?? []);
const shownNotes = computed(() => (keyframes.value.length && preview.value ? preview.value.notesZh : null) ?? []);
const shownAllowDraftVideo = computed(() => (keyframes.value.length && preview.value ? preview.value.allowDraftVideo : desk.value?.allowDraftVideo ?? null));
const pathUsable = computed(() => keyframes.value.length > 0 && !allKeyframeErrors.value.length && !previewLoading.value && !lockedReason.value);
const canApply = computed(() => !busy.value && pathUsable.value && (dirty.value || editState.value === "pending" || editState.value === "stale"));
const canUsePath = computed(() => !busy.value && pathUsable.value);
watch([shownMeasured, currentPose], ([measured, pose]) => {
  if (pose) emit("describe", [`机位高 ${pose.position[1].toFixed(2)} 米`, `焦距 ${focalMm.value} mm`, measured.text].filter(Boolean).join("；"));
});
// D7: the project is read-only while it runs; after a previs run the desk offers 继续拍片 too.
const { readOnly, run } = useC2dRunState(() => props.projectId);
const previsReady = computed(() => !readOnly.value && run.value?.state === "previs_ready");

const playheadPercent = computed(() => percentOf(currentTime.value));
const ticks = computed(() => {
  const d = desk.value;
  if (!d) return [];
  const span = d.t1 - d.t0;
  const step = span > 20 ? 5 : span > 8 ? 2 : 1;
  return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => ({ value: i * step, at: percentOf(d.t0 + i * step) }));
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
  const where = typeof err.index === "number" ? `第 ${err.index + 1} 个机位点` : "机位点";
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

let ready: Promise<void> = Promise.resolve();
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
    notice.value = rec && !loadable.length ? `这一镜现在的机位来自${cameraSourceLabel(rec.source)}，改动会在它的基础上开始` : "";
    const draft = loadDeskDraft(props.projectId, props.shotId);
    asideDraft.value = null;
    if (draft && !sameKeyframes(draft.keyframes, loadable)) {
      if (draft.basePatchSha === (rec?.sha256 ?? null)) {
        next = draft.keyframes;
        nextInterpolation = draft.interpolation;
        notice.value = "接着上次的草稿";
      } else {
        asideDraft.value = draft;
        notice.value = "这一镜的机位在别处改过，现在显示新的；你之前的草稿还留着";
      }
    } else if (draft) clearDeskDraft(props.projectId, props.shotId);
    past.value = [];
    future.value = [];
    dropWheel();
    live.value = null;
    preview.value = null;
    draftCameras.value = null;
    frameIndex.value = Math.min(frameIndex.value, Math.max(0, res.desk.times.length - 1));
    keyframes.value = cloneKeyframes(next);
    interpolation.value = nextInterpolation;
    if (deskScene) {
      deskScene.setCharacters(res.desk.characters);
      rebuildAutoLine();
    }
    invalidate();
  } catch (err) {
    teardown3D(); // its canvas goes with the message; a retry builds a new one
    loadError.value = err instanceof Error ? err.message : `读取${wbTerm("cameraDesk")}数据失败`;
  }
}

watch([keyframes, interpolation], () => {
  if (!desk.value) return;
  if (dirty.value) saveDeskDraft(props.projectId, props.shotId, { keyframes: keyframes.value, interpolation: interpolation.value, basePatchSha: record.value?.sha256 ?? null });
  else if (!asideDraft.value) clearDeskDraft(props.projectId, props.shotId);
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
    if (!keyframes.value.length) draftCameras.value = null;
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
    if (res.cameras.length === times.value.length) draftCameras.value = null;
  } catch (err) {
    if (controller.signal.aborted) return;
    previewError.value = `轨迹预览失败：${err instanceof Error ? err.message : String(err)}`;
  } finally {
    if (previewAbort === controller) previewLoading.value = false;
  }
}

const previewDone = () => new Promise<void>((resolve) => {
  const stop = watch(previewLoading, () => { stop(); resolve(); });
});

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
  return seedKeyframesFrom(d.times, d.currentCameras);
}

// Every change of the path goes through here, so each one can be taken back. The view glides from where it was.
type PathState = DeskPath & { cameras: DeskCamera[] | null };
const past = shallowRef<PathState[]>([]);
const future = shallowRef<PathState[]>([]);
const pathState = (): PathState => ({ keyframes: keyframes.value, interpolation: interpolation.value, cameras: keyframes.value.length ? pathCameras.value : null });

function setPath(next: DeskPath & { cameras?: DeskCamera[] | null }) {
  const from = currentPose.value;
  live.value = null;
  draftCameras.value = next.cameras ?? null;
  interpolation.value = next.interpolation;
  keyframes.value = next.keyframes;
  if (from) startGlide(from);
}

function change(next: DeskKeyframe[], cameras: DeskCamera[] | null = null, curve: DeskInterpolation = "monotone_cubic") {
  past.value = [...past.value.slice(-39), pathState()];
  future.value = [];
  refilm.value = null;
  setPath({ keyframes: next, interpolation: curve, cameras });
}

function undo() {
  const last = past.value.at(-1);
  if (!last || busy.value) return false;
  dropWheel();
  future.value = [...future.value, pathState()];
  past.value = past.value.slice(0, -1);
  setPath(last);
  return true;
}

function redo() {
  const next = future.value.at(-1);
  if (!next || busy.value) return false;
  dropWheel();
  past.value = [...past.value, pathState()];
  future.value = future.value.slice(0, -1);
  setPath(next);
  return true;
}

function takePath(path: DeskPath) {
  asideDraft.value = null;
  dropWheel();
  change(cloneKeyframes(path.keyframes), null, path.interpolation);
}

function dropDraft() {
  asideDraft.value = null;
  dropWheel();
  change(cloneKeyframes(baseline.value), null, record.value?.interpolation);
}

function setKeyframe(pose = currentPose.value) {
  settleWheel();
  if (!desk.value || !pose || busy.value || lockedReason.value) return;
  const list = keyframes.value.length ? keyframes.value : seedKeyframes();
  const t = currentTime.value;
  if (keyframeIndexAt(list, t, tolerance.value) < 0 && list.length >= deskLimits.maxKeyframes) {
    ElMessage.warning(`机位点最多 ${deskLimits.maxKeyframes} 个`);
    return;
  }
  scope.value = "moment";
  change(upsertKeyframe(list, keyframeOf(t, pose), tolerance.value));
}

function deleteKeyframe() {
  if (!onKeyframe.value || busy.value || keyframes.value.length < 2) return;
  dropWheel();
  change(removeKeyframe(keyframes.value, currentTime.value, tolerance.value));
}

function startFromAuto() {
  const d = desk.value;
  if (!d || busy.value) return;
  dropWheel();
  change(seedKeyframesFrom(d.times, d.autoCameras), d.autoCameras);
}

const cameraOf = (t: number, pose: Framing): DeskCamera => ({ t, pos: pose.position, look: pose.target, fov: pose.fov, roll: pose.roll });

/** A finished gesture: the whole shot moves with it, or it becomes the keyframe of this moment. */
function commitEdit() {
  const pose = live.value;
  if (!pose || busy.value || dragKind.value || heldKeys.size || gizmoDragging || wheelPending) return;
  const from = poseAt(frameIndex.value);
  if (!from) return;
  if (scope.value === "moment") {
    setKeyframe(pose);
    return;
  }
  const list = keyframes.value.length ? keyframes.value : seedKeyframes();
  change(
    list.map(key => keyframeOf(key.t, carryFraming(framingOfKeyframe(key), from, pose, lens.value))),
    pathCameras.value.map((camera, i) => cameraOf(times.value[i]!, carryFraming(framingOfCamera(camera), from, pose, lens.value))),
  );
}

// ---- Said or pressed: the same small set of changes ----

// Compound moves fold into 「更多」 on a narrow desk.
const moves: { text: string; edit: CameraEdit; compound?: boolean }[] = [
  { text: "高一点", edit: { kind: "raise", sign: 1 } },
  { text: "低一点", edit: { kind: "raise", sign: -1 } },
  { text: "推近", edit: { kind: "closer", sign: 1 } },
  { text: "拉远", edit: { kind: "closer", sign: -1 } },
  { text: "左移", edit: { kind: "right", sign: -1 } },
  { text: "右移", edit: { kind: "right", sign: 1 } },
  { text: "慢慢推近", edit: { kind: "closer", sign: 1, gradual: true }, compound: true },
  { text: "慢慢拉远", edit: { kind: "closer", sign: -1, gradual: true }, compound: true },
  { text: "固定不动", edit: { kind: "still" }, compound: true },
];

const editNames: Record<CameraEdit["kind"], [string, string, string]> = {
  raise: ["升高", "降低", "米"], closer: ["推近", "拉远", "米"], right: ["右移", "左移", "米"], pan: ["右转", "左转", "度"], tilt: ["抬头", "低头", "度"],
  roll: ["向右倾", "向左倾", "度"], orbit: ["向右绕", "向左绕", "度"], zoom: ["焦距放长", "焦距缩短", "倍"], level: ["", "", ""], size: ["", "", ""], lens: ["", "", ""], still: ["", "", ""],
};

/** Changes the path and says what was done, in the words of the chat. */
function applyEdit(edit: CameraEdit): string {
  const pose = currentPose.value;
  const d = desk.value;
  if (!pose || !d) return "";
  const span = { t0: times.value[0]!, t1: times.value.at(-1)! };
  if (edit.kind === "still") {
    change([keyframeOf(span.t0, pose)], times.value.map(t => cameraOf(t, pose)));
    return "机位固定不动";
  }
  const amount = editAmount(edit, pose);
  if ((edit.kind === "raise" || edit.kind === "closer") && amount < 0.01) return edit.kind === "raise" ? "已经贴着地面，不能再低了" : "已经贴着人物，不能再近了";
  const shifted = <T extends { t: number }>(rows: readonly T[], read: (row: T) => Framing) => editPath(rows, read, edit, amount, span, lens.value);
  let list = keyframes.value.length ? keyframes.value : seedKeyframes();
  if (scope.value === "moment" && !edit.gradual) {
    setKeyframe(shifted([{ t: currentTime.value }], () => pose)[0]!.framing);
  } else {
    // A gradual change needs a keyframe at both ends to grow between.
    if (edit.gradual) list = [{ ...list[0]!, t: span.t0 }, ...list.filter(key => key.t > span.t0 + tolerance.value && key.t < span.t1 - tolerance.value), { ...list.at(-1)!, t: span.t1 }];
    const rows = pathCameras.value.map((camera, i) => ({ ...camera, t: times.value[i]! }));
    change(shifted(list, framingOfKeyframe).map(row => keyframeOf(row.t, row.framing)), shifted(rows, framingOfCamera).map(row => cameraOf(row.t, row.framing)));
  }
  if (edit.kind === "level") return amount > 0.5 ? "改成俯拍" : amount < -0.5 ? "改成仰拍" : "改成平视";
  if (edit.kind === "size") return "景别已改";
  if (edit.kind === "lens") return `焦距改成 ${Math.round(amount)} mm`;
  const [more, less, unit] = editNames[edit.kind];
  return `${edit.gradual ? "慢慢" : ""}${edit.sign === -1 ? less : more} ${Number(amount.toFixed(2))} ${unit}`;
}

function onMove(edit: CameraEdit) {
  settleWheel();
  if (busy.value) return;
  heard.value = applyEdit(edit);
  // A change that happens over the shot is shown by playing it.
  if (edit.gradual) playFromStart();
}

/** Carries out a note from the chat or the box below the picture; the answer says what happened, or why nothing did. */
async function runNote(note: CameraNote): Promise<string> {
  await ready;
  settleWheel();
  if (!desk.value) return loadError.value || "这一镜的场景没能打开";
  if (lockedReason.value) return `${lockedReason.value}，所以这里不能改它的机位`;
  if (busy.value) return "正在写回预演，等它做完再改";
  const done: string[] = [];
  for (const step of note.steps) {
    if (step.kind === "undo") done.push(undo() ? "已撤销上一步" : "没有可以撤销的改动");
    else if (step.kind === "redo") done.push(redo() ? "已重做" : "没有可以重做的改动");
    else if (step.kind === "reset") { dropDraft(); done.push("回到改动前的机位"); }
    else if (step.kind === "play") { playFromStart(); done.push("正在播放"); }
    else if (step.kind === "save") {
      if (readOnly.value) done.push(c2dReadOnlyTip);
      else if (allKeyframeErrors.value.length) done.push(`还不能写回：${allKeyframeErrors.value[0]}`);
      else if (!keyframes.value.length || !(dirty.value || editState.value === "pending" || editState.value === "stale")) done.push("没有要写回的改动");
      else { void runApply("save"); done.push("开始写回预演"); }
    } else done.push(applyEdit(step));
  }
  if (note.steps.some(step => "gradual" in step && step.gradual)) playFromStart();
  return done.filter(Boolean).join("，");
}

async function onSay() {
  const text = said.value.trim();
  if (!text) return;
  const note = readCameraNote(text);
  if (!note || note.shotNo) {
    heard.value = note ? "这里只改正在看的这一镜" : "没听懂，可以说：低一点、推近半米、慢慢拉远、固定不动";
    return;
  }
  said.value = "";
  const reply = await runNote(note);
  heard.value = note.unknown.length ? `${reply}；没听懂「${note.unknown.join("，")}」` : reply;
}

function editPose(update: (pose: Framing) => Framing) {
  const pose = currentPose.value;
  if (!pose || busy.value || lockedReason.value) return;
  playing.value = false;
  glide = null;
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

const keysTip = [
  "画面里：左键拖动转向，右键拖动平移，滚轮推拉，Alt+滚轮变焦，Q/E 倾斜，WASD 走动，R/F 升降，Shift 加速",
  "俯瞰里：左键旋转，右键平移，滚轮缩放，W 拖机位，E 拖看向的点",
  "空格播放，←/→ 逐帧，K 加机位点，Ctrl+Z 撤销，Ctrl+Shift+Z 重做",
].join("\n");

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
  if (isTyping(event.target) || event.altKey || event.isComposing) return;
  const consume = () => {
    event.preventDefault();
    event.stopPropagation();
  };
  if (event.ctrlKey || event.metaKey) {
    if (event.code !== "KeyZ" && event.code !== "KeyY") return;
    consume();
    if (event.code === "KeyY" || event.shiftKey) redo();
    else undo();
    return;
  }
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

function playFromStart() {
  playing.value = false;
  seek(0);
  togglePlay();
}

function stepPlayback(now: number) {
  if (!playing.value) return;
  const count = times.value.length;
  let index = playFrom + Math.floor((Math.max(0, now - playStart) / 1000) * fps.value);
  if (index >= count) {
    playFrom = 0;
    playStart = now;
    index = 0;
  }
  if (index !== frameIndex.value) frameIndex.value = index;
}

watch([frameIndex, live, shownPose, dirty], invalidate);

// ---- Timeline scrubbing ----

let trackPointer = -1;

function seekFromTrack(event: PointerEvent) {
  const rect = marksEl.value?.getBoundingClientRect();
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
let cameraMark: CameraMark | null = null;
let originalMark: CameraMark | null = null;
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

// After a change the picture travels from the old framing to the new one instead of jumping.
const glideMs = 520;
let glide: { from: Framing; began: number } | null = null;
function startGlide(from: Framing) {
  glide = matchMedia("(prefers-reduced-motion: reduce)").matches ? null : { from, began: performance.now() };
  invalidate();
}
function glidingPose(pose: Framing) {
  if (!glide || playing.value) return pose;
  const u = Math.min(1, (performance.now() - glide.began) / glideMs);
  const from = glide.from;
  if (u >= 1) glide = null;
  else needsRender = true;
  return mixFraming(from, pose, 1 - (1 - u) ** 4);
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

/** Stack the overview above the viewfinder as soon as that gives the bigger picture (the viewfinder takes 3/5 of the
 * stage either way): side by side leaves the height it cannot use to the info row, stacked uses all of it. Back side by
 * side only with an 8% gain, so it does not flip back and forth at the edge. `height` counts what the info row got
 * beyond its 62px, so it is the same in either layout. */
function chooseLayout(width: number, height: number) {
  const beside = Math.min(0.6 * width, height * aspect.value);
  const above = Math.min(width, 0.6 * height * aspect.value);
  stacked.value = stacked.value ? above * 1.08 > beside : above > beside;
}

function init3D() {
  const d = desk.value;
  const canvas = canvasEl.value;
  const stage = stageEl.value;
  const overviewPane = overviewEl.value;
  if (renderer || !d || !canvas || !stage || !overviewPane || !dialogOpened.value) return;
  // Transparent outside the two panes: the letterbox and the gap show the page behind, in either theme.
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  // Two panes with shadows on one canvas: a 2x HiDPI backbuffer drops frames while the camera moves.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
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
  cameraMark = new CameraMark(0x00e5ff);
  originalMark = new CameraMark(0xffffff, 0.4);
  overlay.add(cameraMark, originalMark);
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
    if (stage.clientWidth && stage.clientHeight) chooseLayout(stage.clientWidth, stage.clientHeight + Math.max(0, (infoEl.value?.clientHeight ?? 62) - 62));
    fitViewfinder();
    invalidate();
    void nextTick(() => {
      if (!needsRender) return;
      needsRender = false;
      renderNow();
    });
  });
  resizeObserver.observe(stage);
  if (infoEl.value) resizeObserver.observe(infoEl.value);
  if (viewfinderWrapEl.value) resizeObserver.observe(viewfinderWrapEl.value);
  frameRequest = requestAnimationFrame(loop);
}

function cutawayAt(index: number) {
  return previewFits.value ? preview.value!.cutaway[index] ?? null : null;
}

const deskPose = (pose: Framing) => ({ pos: pose.position, look: pose.target, fov: pose.fov, roll: pose.roll });

function syncOverlay(pose: Framing) {
  if (!shotCamera || !cameraMark || !originalMark || !cameraProxy || !targetProxy) return;
  const depth = (framing: Framing) => Math.min(4, Math.max(0.5, cameraBasis(framing).distance));
  cameraMark.place(deskPose(pose), aspect.value, depth(pose));
  const original = originalPose.value;
  originalMark.visible = Boolean(original) && dirty.value;
  if (original && originalMark.visible) originalMark.place(deskPose(original), aspect.value, depth(original));
  // While the whole shot is being dragged its path goes along; the exact one follows when the gesture ends.
  const from = live.value && scope.value === "whole" ? poseAt(frameIndex.value)?.position : null;
  const [x, y, z] = pose.position;
  if (from) pathLine?.position.set(x - from[0], y - from[1], z - from[2]);
  else pathLine?.position.set(0, 0, 0);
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
  // While the tab's enter animation scales the page, the rects are scaled too; the viewport is in the canvas's own pixels.
  const scale = canvasRect.width / (renderer.domElement.clientWidth || canvasRect.width) || 1;
  const width = rect.width / scale;
  const height = rect.height / scale;
  if (width < 2 || height < 2) return;
  const x = (rect.left - canvasRect.left) / scale;
  const y = (canvasRect.bottom - rect.bottom) / scale;
  renderer.setViewport(x, y, width, height);
  renderer.setScissor(x, y, width, height);
  if (fitAspect) {
    camera.aspect = width / height;
    // A tall 俯瞰 (a vertical film) keeps 50° across, or the set and the camera mark run off its sides.
    camera.fov = camera.aspect < 1 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(25)) / camera.aspect)) : 50;
    camera.updateProjectionMatrix();
  }
  renderer.render(deskScene.scene, camera);
}

function renderNow() {
  const d = desk.value;
  if (!renderer || !deskScene || !shotCamera || !overviewCamera || !overlay || !gizmo || !d?.frames.length) return;
  const index = Math.min(frameIndex.value, d.frames.length - 1);
  // The frame's own cutaway belongs to the original camera; the preview's to the changed one.
  deskScene.applyFrame(d.frames[index]!, comparing.value ? null : cutawayAt(index));
  const pose = shownPose.value && (comparing.value ? shownPose.value : glidingPose(shownPose.value));
  if (pose) {
    shotCamera.aspect = aspect.value;
    deskScene.applyCamera(shotCamera, deskPose(pose));
    syncOverlay(pose);
  }
  const canvasRect = renderer.domElement.getBoundingClientRect();
  renderer.setScissorTest(false);
  // Each pane's background pass leaves its own colour as the clear colour; clear the rest to transparent.
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.setScissorTest(true);
  deskScene.asPlan(true);
  drawPane(overviewEl.value, overviewCamera, canvasRect, true);
  deskScene.asPlan(false);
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
  overlay = pathLine = autoLine = keyMarkers = null;
  cameraProxy = targetProxy = null;
  cameraMark = originalMark = null;
  shotCamera = overviewCamera = null;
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
  refilm.value = null;
  heard.value = "";
  ready = loadDesk();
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

function beforeClose(done: () => void) {
  settleWheel();
  if (busy.value) ElMessage.info("写回预演还在后台进行，关掉这里不会停");
  else if (dirty.value) ElMessage.info("改动留作草稿，下次打开这一镜会接着改");
  done();
}

function requestClose() {
  beforeClose(() => emit("update:modelValue", false));
}

defineExpose({ settle: () => beforeClose(() => undefined), runNote });

// Filming goes on with the written-back cameras only; the button is not offered while a draft waits.
function startFilm() {
  settleWheel();
  if (busy.value || !previsReady.value) return;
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

/** The segment's shooting dialog (its own estimate comes first); the stage bar opens it from any tab. */
function openShooting(callId: string) {
  window.dispatchEvent(new CustomEvent("c2dLocateTarget", { detail: { projectId: props.projectId, callId, openRollout: true } }));
}

async function runApply(action: "save" | "clear") {
  settleWheel();
  if (!desk.value || busy.value) return;
  if (action === "save") {
    if (previewLoading.value) await previewDone();
    if (!canApply.value) {
      if (allKeyframeErrors.value.length) ElMessage.warning(allKeyframeErrors.value[0]!);
      return;
    }
  }
  busy.value = true;
  waitAbort = new AbortController();
  const path = action === "save" ? { keyframes: cloneKeyframes(keyframes.value), interpolation: interpolation.value } : null;
  try {
    const { ok, result, code } = await applyDeskPath(props.projectId, props.shotId, action, path, {
      onProgress: (text) => { busyText.value = text; },
      baseRecordSha: deskData.value?.recordSha,
      signal: waitAbort.signal,
    });
    clearDeskDraft(props.projectId, props.shotId);
    busyText.value = "正在读取新画面…";
    await loadDesk();
    const filmed = result?.filmedCalls ?? [];
    if (!ok) ElMessage.warning(result?.message || previsApplyErrorLabel(code));
    else ElMessage.success(action === "clear" ? "已换回自动机位，预演也更新了" : filmed.length ? "已写回预演" : "已写回预演，接下来的拍摄会用新机位");
    const warnings = (result?.apply?.warnings_zh ?? []).filter(Boolean);
    if (ok && warnings.length) ElMessage.warning({ message: warnings.join("；"), duration: 7000 });
    emitC2dRefresh(props.projectId);
    emit("applied");
    if (ok) refilm.value = filmed.length ? { callId: filmed[0]!, names: filmed.map(id => callLabel(id)).join("、") } : null;
  } catch (err) {
    if (waitAbort?.signal.aborted) ElMessage.info("写回还在后台进行，做完画布会自动更新");
    else ElMessage.error(err instanceof Error ? err.message : "没能写回预演");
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
  padding: 8px 10px 0;
  box-sizing: border-box;
  container-type: inline-size;
}

// Fills the pane, and grows past it on a short one (the host scrolls it; the footer stays in view).
.deskRoot {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 100%;
  font-size: 12px;
  line-height: 18px;
  color: var(--el-text-color-regular);

  .deskMessage {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 40px;
    color: var(--uiMuted);
    font-size: 13px;

    p { flex: 1 0 100%; margin: 0; text-align: center; }
    .messageActions { display: flex; gap: 8px; }
    .el-button { margin: 0; }
  }

  .bannerRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    min-height: 26px;

    .shotTitle { color: var(--uiInk); font-size: 13px; font-weight: 600; }
    .bannerActions { display: flex; gap: 2px; margin-inline-start: auto; }
    .el-button { margin: 0; }
    .noticeText { color: var(--uiLive); }
    .warnText { color: var(--uiWarn); }
  }

  .staleBanner,
  .refilmBar {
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

  .refilmBar { background: color-mix(in srgb, var(--uiLive) 10%, transparent); }

  // 两块面板只画边框与浮层，画面由下面的 3D 画布按面板位置绘制；面板的尺寸与间距不能变。
  // Side by side it is no taller than the viewfinder at its full 3/5 width (fitViewfinder's 8px included), and the info
  // row takes the rest; the large grow factor gives the stage the free height first.
  .deskStage {
    --sideHeight: calc(((100cqi - 6px) * 0.6 - 8px) / var(--frameRatio) + 8px);

    position: relative;
    flex: 1000 1 0px;
    min-height: min(240px, var(--sideHeight));
    max-height: var(--sideHeight);
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
    gap: 6px;

    &.stacked {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(120px, 2fr) minmax(0, 3fr);
      min-height: clamp(220px, 45vh, 420px);
      max-height: none;

      .overviewPane { margin-block: 0; }
    }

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
    .stageSwitch {
      background: color-mix(in srgb, var(--uiInk) 68%, transparent);
      color: var(--uiOnInk);
    }

    // Square, and its edges on the viewfinder's outline (the frame sits 4px inside its cell, the outline 1px outside it).
    .overviewPane {
      position: relative;
      z-index: 1;
      margin-block: 3px;
      border: 1px solid var(--uiLine);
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

      .stageSwitch {
        position: absolute;
        top: 6px;
        inset-inline-end: 8px;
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
        container-type: inline-size;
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
        }

        .compareChip {
          position: absolute;
          top: 6px;
          inset-inline: 0;
          width: max-content;
          max-width: calc(100% - 12px);
          margin-inline: auto;
          padding: 2px 10px;
          border-radius: var(--uiRadiusPill);
          background: var(--uiInk);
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

  // 两项等宽，一块滑块在两项之间滑动。
  .stageSwitch {
    position: relative;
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
      transform: translateX(calc(var(--at, 0) * 100%));
      transition: transform var(--uiSlow) var(--uiEase);
    }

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

    &.plain {
      background: var(--uiShell);
      color: var(--uiMuted);

      &::before { background: var(--uiCard); box-shadow: 0 0 0 1px var(--uiLineStrong); }
      button.active { color: var(--uiInk); }
    }
  }

  .moveDeck {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;

    .sayBox {
      display: flex;
      flex: 1 1 240px;
      max-width: 560px;
      align-items: center;
      gap: 8px;
      height: 34px;
      padding-inline: 12px;
      border: 1px solid var(--uiLineStrong);
      border-radius: var(--uiRadiusPill);
      background: var(--uiCard);
      color: var(--uiFaint);
      transition: border-color var(--uiFast), box-shadow var(--uiBase);

      &:focus-within {
        border-color: var(--uiLive);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--uiLive) 14%, transparent);
        color: var(--uiLive);
      }

      input {
        flex: 1;
        min-width: 90px;
        border: 0;
        outline: 0;
        background: none;
        color: var(--uiInk);
        font: inherit;
        font-size: 13px;

        &::placeholder { color: var(--uiFaint); }
      }

      .heard { max-width: 60%; overflow: hidden; color: var(--uiLive); text-overflow: ellipsis; white-space: nowrap; }
    }

    .moves {
      display: flex;
      flex-wrap: wrap;
      gap: 2px;

      button { padding: 0 9px; }

      .moreMoves {
        display: none;

        button { display: inline-flex; align-items: center; gap: 2px; }
      }
    }

    .deckEnd { display: flex; align-items: center; gap: 4px; }

    .compareButton svg { display: none; }

    .moves button,
    .compareButton {
      height: 28px;
      border: 0;
      border-radius: var(--ui-radius);
      background: none;
      color: var(--el-text-color-regular);
      font: inherit;
      cursor: pointer;
      user-select: none;
      transition: background-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

      &:hover:not(:disabled) { background: color-mix(in srgb, var(--uiLive) 12%, transparent); color: var(--uiLive); }
      &:active:not(:disabled) { transform: scale(0.96); }
      &:disabled { opacity: 0.4; cursor: default; }
      &:focus-visible { outline: 2px solid var(--uiLive); }
    }
  }

  .iconAction {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: var(--ui-radius);
    background: none;
    color: var(--uiInk);
    cursor: pointer;
    transition: background-color var(--uiFast), transform var(--uiFast) var(--uiEase);

    &:hover:not(:disabled) { background: color-mix(in srgb, var(--uiInk) 8%, transparent); }
    &:active:not(:disabled) { transform: scale(0.94); }
    &:disabled { opacity: 0.35; cursor: default; }
    &:focus-visible { outline: 2px solid var(--uiLive); }
  }

  // Its height never follows its text: a line that comes or goes must not resize the 3D stage above (a resize clears
  // the canvas). 62px, plus what the stage leaves. While more lines wait below, the bottom edge fades (a scroll-driven
  // animation: no overflow, no timeline, no fade).
  .infoRow {
    display: flex;
    flex: 1 0 62px;
    flex-direction: column;
    gap: 2px;
    overflow-y: auto;
    animation: moreBelow linear both;
    animation-timeline: scroll(self);

    .measuredText { color: var(--uiInk); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; }
    .measuredMore { --el-button-size: 20px; margin-left: 4px; padding: 0 6px; color: var(--uiMuted); vertical-align: baseline; }
    .issueLine { display: flex; align-items: center; gap: 8px; }
  }

  .dangerText { color: var(--uiBad); }
  .mutedText { color: var(--uiMuted); }

  .timeline {
    display: flex;
    align-items: center;
    gap: 6px;

    .transport { display: flex; flex: none; }

    // 轨道：已播部分染主色，播放头与当前关键帧用主色，其余关键帧用墨色描边。
    .track {
      position: relative;
      flex: 1;
      height: 34px;
      overflow: hidden;
      border-radius: var(--ui-radius);
      background: var(--el-fill-color-light);
      cursor: pointer;
      touch-action: none;

      // 0 and the end sit 10px inside the track, so the diamonds there stay whole; the fill still starts at the edge.
      .marks {
        position: absolute;
        inset: 0 10px;
        pointer-events: none;

        .trackFill {
          position: absolute;
          top: 0;
          bottom: 0;
          left: -10px;
          background: color-mix(in srgb, var(--uiLive) 14%, transparent);
        }

        // The first label starts at its mark and the last ends at it, so neither is cut by the track's edge.
        .tick {
          position: absolute;
          bottom: 1px;
          transform: translateX(calc(var(--at) * -100%));
          font-family: var(--uiMono);
          font-size: 11px;
          font-variant-numeric: tabular-nums;
          color: var(--uiMuted);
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
          pointer-events: auto;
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
        }
      }
    }
  }

  .badButton {
    --el-button-text-color: var(--uiBad);
    --el-button-hover-text-color: var(--uiBad);
    --el-button-hover-border-color: color-mix(in srgb, var(--uiBad) 50%, transparent);
    --el-button-hover-bg-color: color-mix(in srgb, var(--uiBad) 8%, transparent);
  }

  .footerRow {
    position: sticky;
    bottom: 0;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding-block: 8px;
    border-block-start: 1px solid var(--uiLine);
    background: var(--el-dialog-bg-color, var(--uiPage));

    .gestureHint {
      display: flex;
      align-items: center;
      color: var(--uiFaint);
      cursor: help;

      svg { display: none; }
    }

    .busyText { margin-inline: auto; color: var(--uiMuted); }

    .el-button + .el-button { margin-inline-start: 0; }
  }

  // All nine moves share the note box's row from 1080px. Below 1000px they get a row of their own under it; in between,
  // and where even their own row is too short, the compound ones fold into 「更多」.
  @container (width < 1000px) {
    .moveDeck .moves { order: 1; flex: 1 0 100%; }
  }

  @container (1000px <= width < 1080px) or (width <= 540px) {
    .moveDeck .moves {
      .compound { display: none; }
      .moreMoves { display: inline-flex; }
    }
  }

  // Narrower still: the compare button and the key hint keep only their icons (the words stay in the tooltip), and the
  // deck packs tighter so the note box and the scope switch still share a row.
  @container (max-width: 700px) {
    .moveDeck {
      column-gap: 8px;

      .deckEnd .stageSwitch button { padding-inline: 8px; }
    }

    .moveDeck .compareButton {
      display: grid;
      place-items: center;
      width: 30px;
      padding: 0;

      svg { display: block; }
      span { display: none; }
    }

    .footerRow .gestureHint {
      svg { display: block; }
      span { display: none; }
    }
  }
}

@keyframes moreBelow {
  from, 95% { mask-image: linear-gradient(#000 calc(100% - 14px), transparent); }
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
    container-type: inline-size;
  }
}
</style>
