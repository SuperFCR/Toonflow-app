<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected)" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" @click.stop="openAnimatic"><icon-player-play class="playIcon" :size="14" aria-hidden="true" />{{ beatLabel("animatic") }}</el-button>
      </div>
    </template>

    <div class="c2dBeatCard" :class="{ selected: node.selected, busy: boardOpening || preparing || reviewing }">
      <div class="mediaFrame" :class="frameClass">
        <i v-if="frameUrl" class="uiSkeleton placeholder" aria-hidden="true" />
        <video
          v-if="media.kind === 'video'"
          ref="cardVideo"
          :key="media.url"
          :src="media.url"
          controls
          preload="metadata"
          class="draftMedia nodrag nopan"
          @pointerdown.stop
          @loadedmetadata="loadedUrl = frameUrl"
          @error="failedUrl = frameUrl" />
        <img v-else-if="media.kind === 'image'" :key="media.url" :src="media.url" class="draftMedia" @load="loadedUrl = frameUrl" @error="failedUrl = frameUrl" />
        <img
          v-else-if="media.plateUrl"
          :key="media.plateUrl"
          :src="media.plateUrl"
          :alt="wbTerm('plate')"
          class="draftMedia plate"
          @load="loadedUrl = frameUrl"
          @error="failedUrl = frameUrl" />
        <div class="badges">
          <span class="badge lead" :title="[beat.shotSize, beat.cameraMotion].filter(Boolean).join(' · ')">
            {{ enumLabel("shotSize", beat.shotSize) }} · {{ enumLabel("cameraMove", beat.cameraMotion) }}
          </span>
          <span class="badge" :title="beat.controlLevel || 'L2'">{{ enumLabel("controlLevel", beat.controlLevel || "L2") }}</span>
          <span v-if="beat.cameraYawDeg" class="badge"><icon-compass :size="14" aria-hidden="true" /><span class="num">{{ beat.cameraYawDeg }}°</span></span>
          <span v-if="(beat.audioHandleSec ?? 0) > 0" class="badge" title="本镜声音延后切入下一镜画面（L-Cut）">
            L-Cut 延后 <span class="num">{{ beat.audioHandleSec }}s</span>
          </span>
          <span v-if="beat.onerTag" class="badge" :title="beat.onerTag"><icon-link :size="14" aria-hidden="true" />{{ enumLabel("transition", beat.onerTag) }}</span>
          <span v-if="beat.masterAudioSync" class="badge"><icon-music :size="14" aria-hidden="true" />{{ beatLabel("beatLock") }}</span>
        </div>
        <span v-if="isPlate" class="plateCaption">{{ wbTerm("plate") }}</span>
      </div>
      <div v-if="mediaCaption" class="mediaCaption">{{ wbTerm("segment") }} · {{ mediaCaption }}</div>

      <p ref="titleText" class="goalText" :class="{ open: textOpen, empty: !beat.goal }">{{ beat.goal || beatLabel("goalPlaceholder") }}</p>

      <div class="metaLine">
        <span :title="[beat.shotId, beat.sceneId].filter(Boolean).join(' · ')">{{ sceneLabel(beat.sceneId) }} · <span class="num">{{ beat.durationSec }}</span> 秒</span>
        <span v-if="wb?.renderer">{{ rendererLabel(wb.renderer) }}</span>
        <el-tooltip v-if="cameraEdit?.supported" :disabled="!cameraTip" :content="cameraTip" placement="top" :showArrow="false">
          <span class="cameraState" :class="cameraTone">{{ cameraEditStateLabel(cameraEdit.state) }}</span>
        </el-tooltip>
        <el-tooltip v-else-if="wb && cameraEdit" :content="cameraEditReasonLabel(cameraEdit.reason ?? '', wb.renderer)" placement="top" :showArrow="false">
          <span class="cameraState">{{ wbTerm("cameraEditUnavailable") }}</span>
        </el-tooltip>
        <button
          v-if="foldable"
          type="button"
          class="foldToggle nodrag nopan"
          :class="{ open: textOpen }"
          :aria-expanded="textOpen"
          @pointerdown.stop
          @click.stop="toggleText">
          {{ (textOpen ? lessLabel : moreLabel)[c2dLang] }}<icon-chevron-down :size="14" aria-hidden="true" />
        </button>
      </div>

      <uiFold :open="textOpen && detailLines.length > 0">
        <ul class="detailLines">
          <li v-for="line in detailLines" :key="line.key" :title="line.title">
            <strong v-if="line.label">{{ line.label }}</strong> {{ line.text }}
          </li>
        </ul>
      </uiFold>

      <p v-if="media.kind === 'none' && media.reason" class="toneLine">
        <uiStateIcon state="idle" />{{ notRenderedLabel(media.reason) }}
      </p>
      <p v-if="media.kind !== 'none' && wbNotice" class="toneLine warn"><uiStateIcon state="warn" />{{ notRenderedLabel(wbNotice) }}</p>
      <p v-if="wb && (wbIssues.length || wb.camera?.newTerm)" class="toneLine" :class="issueCounts.error ? 'bad' : 'warn'">
        <uiStateIcon :state="issueCounts.error ? 'bad' : 'warn'" />
        <el-tooltip v-if="wbIssues.length" placement="top" :showArrow="false" :popperStyle="{ maxWidth: '300px', lineHeight: '1.6' }">
          <template #content>
            <div v-for="(issue, i) in wbIssues.slice(0, TIP_ISSUES)" :key="i">
              {{ severityLabel(issue.severity) }} · {{ issueName(issue.code) }}
            </div>
            <div v-if="wbIssues.length > TIP_ISSUES">{{ wbTerm("moreIssues").replace("{n}", String(wbIssues.length)) }}</div>
          </template>
          <span class="issueCounts">
            <span v-if="issueCounts.error" class="bad">{{ severityLabel("error") }} <span class="num">{{ issueCounts.error }}</span></span>
            <span v-if="issueCounts.warn" class="warn">{{ severityLabel("warn") }} <span class="num">{{ issueCounts.warn }}</span></span>
          </span>
        </el-tooltip>
        <span v-if="wb.camera?.newTerm" class="warn">{{ wbTerm("newTerm") }}</span>
      </p>
      <div v-if="wb && sceneReview && (sceneReview.pending || reviewing)" class="toneLine warn nodrag nopan" @pointerdown.stop>
        <uiStateIcon :state="reviewing ? 'running' : 'warn'" />
        <el-tooltip :content="sceneReviewTip" placement="top" :showArrow="false" :popperStyle="{ maxWidth: '320px', lineHeight: '1.6' }">
          <span class="reviewState" :title="sceneReview.sceneId">{{ sceneReviewStateLabel(sceneReview.state) }} · {{ sceneLabel(sceneReview.sceneId) }}</span>
        </el-tooltip>
        <el-button
          v-if="sceneReview.canRequest"
          class="lineAction"
          size="small"
          text
          :loading="reviewing"
          :disabled="reviewing || runReadOnly"
          :title="runReadOnly ? c2dReadOnlyTip : ''"
          @click.stop="requestSceneReview">
          {{ reviewing ? wbTerm("sceneReviewRunning") : wbTerm("sceneReviewButton") }}
        </el-button>
      </div>

      <c2dAssetChips :cardIds="beat.upstreamCardIds" :projectId="beat.projectId" />

      <div v-if="wb" class="actions nodrag nopan" @pointerdown.stop>
        <el-button size="small" text @click.stop="detailVisible = true">{{ wbTerm("details") }}</el-button>
        <template v-if="cameraEdit?.supported">
          <el-button size="small" text :loading="boardOpening" :title="wbTerm('cameraBoardTip')" @click.stop="openBoard">{{ wbTerm("cameraDesk") }}</el-button>
          <el-button size="small" text :title="wbTerm('cameraDeskTip')" @click.stop="openDesk">{{ wbTerm("cameraDeskTitle") }}</el-button>
        </template>
        <el-tooltip
          v-if="cameraEdit && !cameraEdit.supported && needsCameraPrepare(cameraEdit.reason)"
          :content="runReadOnly ? c2dReadOnlyTip : `${cameraEditReasonLabel(cameraEdit.reason ?? '')}。${wbTerm('cameraPrepareTip')}`"
          placement="top"
          :showArrow="false">
          <el-button size="small" text :loading="preparing" :disabled="preparing || runReadOnly" @click.stop="prepareCameraEdit">
            {{ preparing ? wbTerm("cameraPrepareRunning") : wbTerm("cameraPrepare") }}
          </el-button>
        </el-tooltip>
        <template v-if="wb.callId">
          <el-tooltip :content="runReadOnly ? c2dReadOnlyTip : beatLabel('reviseTip')" placement="top" :showArrow="false">
            <el-button size="small" text :disabled="runReadOnly" @click.stop="openRevise('ask')">{{ wbTerm("fixSegment") }}</el-button>
          </el-tooltip>
          <el-button size="small" text @click.stop="openRevise('records')">{{ beatLabel("revisions") }}</el-button>
        </template>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="detailVisible" :title="`${wbTerm('details')} · ${shotLabel(beat.shotId)}`" width="720px" appendToBody @close="detailVideoEl?.pause()">
    <div v-if="wb" class="wbDetail">
      <div class="wbTags">
        <span v-if="wb.renderer">{{ rendererLabel(wb.renderer) }}</span>
        <span v-if="wb.controlLevel" :title="wb.controlLevel">{{ enumLabel("controlLevel", wb.controlLevel) }}</span>
        <uiPill v-if="wb.camera?.newTerm" tone="warn" :text="wbTerm('newTerm')" />
        <uiPill v-if="issueCounts.error" tone="bad" :text="`${severityLabel('error')} ${issueCounts.error}`" />
        <uiPill v-if="issueCounts.warn" tone="warn" :text="`${severityLabel('warn')} ${issueCounts.warn}`" />
      </div>
      <p v-if="wbNotice" class="wbReason"><uiStateIcon state="warn" />{{ notRenderedLabel(wbNotice) }}</p>

      <section v-if="wb.video" class="wbSection">
        <h4>{{ wbTerm("segment") }} <small :title="wb.video.callId || ''">{{ segmentCaption({ ...wb.video, callId: callLabel(wb.video.callId) }) }}</small></h4>
        <video ref="detailVideo" :src="toRelativeApiUrl(wb.video.url) ?? wb.video.url" controls preload="metadata" class="wbVideo" />
      </section>

      <section v-if="detailImages.length" class="wbImages">
        <figure v-for="img in detailImages" :key="img.key">
          <el-image :src="toRelativeApiUrl(img.url) ?? img.url" :previewSrcList="[toRelativeApiUrl(img.url) ?? img.url]" previewTeleported fit="contain" />
          <figcaption>{{ img.label }}</figcaption>
        </figure>
      </section>

      <section v-if="wb.camera" class="wbSection">
        <dl class="wbCamera">
          <dt>{{ wbTerm("cameraText") }}</dt>
          <dd :title="[wb.camera.sourceMove, wb.camera.sourceMotion].filter(Boolean).join(' · ')">
            {{ [wb.camera.sourceMove, wb.camera.sourceMotion].filter(Boolean).map(move => enumLabel("cameraMove", move)).join(" · ") || "—" }}
          </dd>
          <dt>{{ wbTerm("cameraPrimitives") }}</dt>
          <dd>{{ formatPrimitives(wb.camera.primitives) || "—" }}</dd>
          <template v-if="wb.camera.note">
            <dt>{{ wbTerm("note") }}</dt>
            <dd>{{ wb.camera.note }}</dd>
          </template>
          <template v-if="wb.camera.measuredText">
            <dt>{{ wbTerm("measured") }}</dt>
            <dd class="wbMeasured" :title="measuredOriginalTip(wb.camera.measuredText, wb.camera.measuredTextZh)">{{ measuredShown(wb.camera.measuredText, wb.camera.measuredTextZh) }}</dd>
          </template>
          <template v-if="wb.camera.cameraSource">
            <dt>{{ wbTerm("cameraSource") }}</dt>
            <dd>
              {{ cameraSourceLabel(wb.camera.cameraSource) }}<template v-if="cameraEdit?.source"> · {{ cameraSourceLabel(cameraEdit.source) }}</template>
              <template v-if="cameraEdit?.note">：{{ cameraEdit.note }}</template>
            </dd>
          </template>
        </dl>
      </section>

      <section v-if="wbIssues.length || geometryChecked" class="wbSection">
        <h4>{{ wbTerm("issues") }}</h4>
        <p v-if="!wbIssues.length" class="wbMuted">{{ wbTerm("noIssues") }}</p>
        <div v-for="group in issueGroups" :key="group.stage" class="wbIssueGroup">
          <div class="wbIssueStage">{{ issueStageLabel(group.stage) }}</div>
          <ul>
            <li v-for="(issue, i) in group.items" :key="i">
              <span class="severity" :class="issue.severity === 'error' ? 'bad' : 'warn'">{{ severityLabel(issue.severity) }}</span>
              <strong :title="issue.code">{{ issueName(issue.code) }}</strong>
              <details v-if="issue.detail || issue.entity" class="wbIssueDetail">
                <summary>技术细节</summary>
                <code>{{ issue.code }}</code>
                <span v-if="issue.entity" class="wbMuted"> · {{ issue.entity }}</span>
                <div v-if="issue.detail">{{ issue.detail }}</div>
              </details>
            </li>
          </ul>
        </div>
      </section>

      <section v-if="wb.autoCorrected?.length" class="wbSection">
        <h4>{{ wbTerm("autoCorrected") }}</h4>
        <ul>
          <li v-for="(fix, i) in wb.autoCorrected" :key="i" :title="fix.action">
            <span>{{ autoFixLabel(fix.action) }}</span>
            <span v-if="fix.factor != null">×{{ fix.factor }}</span>
          </li>
        </ul>
      </section>

      <section v-if="wb.godview?.url" class="wbSection">
        <h4>{{ wbTerm("godview") }} <small :title="wb.godview.location || ''">{{ sceneLabel(wb.godview.location) }}</small></h4>
        <el-image :src="toRelativeApiUrl(wb.godview.url) ?? wb.godview.url" :previewSrcList="[toRelativeApiUrl(wb.godview.url) ?? wb.godview.url]" previewTeleported fit="contain" class="wbGodview" />
      </section>
    </div>
  </el-dialog>

  <reviseDialog
    v-if="reviseMounted && beat.projectId && beat.shotId"
    v-model="reviseVisible"
    :projectId="beat.projectId"
    :shotId="beat.shotId"
    :callId="wb?.callId ?? null"
    :source="reviseSource"
    :startAt="reviseStartAt"
    @navigate="onReviseNavigate"
  />
  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch, watchEffect } from "vue";
import { IconCamera, IconChevronDown, IconCompass, IconLink, IconMusic, IconPlayerPlay } from "@tabler/icons-vue";
import uiFold from "@code2verse/node-shared/uiFold";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { ElButton, ElDialog, ElImage, ElMessage, ElTooltip } from "element-plus";
import { nodeSkeleton, useNode, type NodeHandle } from "@code2verse/nodes-scaffold/runtime";
import {
  c2dReadOnlyTip,
  emitC2dOpenCameraDesk,
  emitC2dOpenPeerCard,
  emitC2dOpenTrumanMap,
  emitC2dRefresh,
  takeC2dPendingRevise,
  toRelativeApiUrl,
  useC2dCanvasNav,
  useC2dRunState,
  type C2dOpenReviseDetail,
} from "@code2verse/node-shared/c2dClient";
import c2dSpendConfirm from "@code2verse/node-shared/c2dSpendConfirm";
import c2dAssetChips from "@code2verse/node-shared/c2dAssetChips";
import {
  cameraEditReasonLabel,
  cameraEditStateLabel,
  cameraSourceLabel,
  cameraStaleReasonLabel,
  countIssues,
  formatPrimitives,
  geometryCheckRan,
  issueLabel,
  issueStageLabel,
  measuredOriginalTip,
  measuredShown,
  needsCameraPrepare,
  notRenderedLabel,
  rendererLabel,
  resolveBeatMedia,
  sceneReviewStateLabel,
  segmentCaption,
  severityLabel,
  wbTerm,
  whiteboxNotice,
  type BeatMediaFields,
} from "@code2verse/node-shared/c2dWhitebox";
import {
  activeSceneReviewJob,
  preparePrevisSnapshot,
  startSceneReview,
  waitC2dJob,
  type SceneReviewJobResult,
} from "@code2verse/node-shared/c2dCameraEdit";
import { c2dLang } from "@code2verse/node-shared/c2dLang";
import { callLabel, enumLabel, hasChinese, sceneLabel, shotLabel } from "@code2verse/node-shared/c2dLabels";
import { emitC2dTrumanMapChanged, loadTrumanMapStatus, readTrumanMapStatus, trumanMapLocationOfShot } from "@code2verse/node-shared/c2dTrumanMap";
import { useVideoSegment } from "@code2verse/node-shared/useVideoSegment";
import { beatLabel } from "./beatLabels";
import reviseDialog, { type ReviseNavigate } from "./reviseDialog.vue";

type BeatData = BeatMediaFields & {
  cameraPerspective?: string;
  secondaryMotion?: string;
  cutTransition?: string;
  masterAudioBinding?: { track_id?: string; audio_t0?: number; audio_t1?: number; lyric_excerpt?: string };
  transitionFromPrev?: { cut_motivation?: string };
  propStateVersions?: Record<string, string>;
  projectId?: string;
  shotId?: string;
  sceneId?: string;
  goal?: string;
  emotionalCarryover?: string | null;
  shotSize?: string;
  cameraMotion?: string;
  cameraYawDeg?: number;
  durationSec?: number;
  audioHandleSec?: number;
  controlLevel?: string;
  onerTag?: string;
  masterAudioSync?: boolean;
  upstreamCardIds?: string[];
};

defineOptions({
  inheritAttrs: false,
  icon: IconCamera,
  handles: [
    { id: "assetIn", type: "target", dataType: "*", label: "用到的素材" },
    { id: "beatOut", type: "source", dataType: "*", label: "交给视频卡" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps, outputs } = useNode({ label: "分镜卡" });
const nav = useC2dCanvasNav();
const beat = computed<BeatData>(() => (node.data as { c2d?: BeatData }).c2d ?? {});
const carryoverLabel = { zh: "情绪承接", en: "Emotional carryover" };
const moreLabel = { zh: "展开", en: "More" };
const lessLabel = { zh: "收起", en: "Less" };
const emotionalCarryover = computed(() => beat.value.emotionalCarryover?.trim());

// The shot's secondary notes fold under the goal; each keeps its raw values in the title.
const detailLines = computed(() => {
  const b = beat.value;
  const lines: { key: string; text: string; title: string; label?: string }[] = [];
  if (b.cameraPerspective || b.secondaryMotion) {
    lines.push({
      key: "camera",
      title: [b.cameraPerspective, b.secondaryMotion].filter(Boolean).join(" · "),
      text: [b.cameraPerspective ? enumLabel("cameraAngle", b.cameraPerspective) : "", b.secondaryMotion ? enumLabel("cameraMove", b.secondaryMotion) : ""].filter(Boolean).join(" · "),
    });
  }
  const track = b.masterAudioBinding;
  if (track?.track_id) {
    lines.push({ key: "track", title: track.track_id, text: `${beatLabel("masterTrack")} ${track.audio_t0 ?? ""}–${track.audio_t1 ?? ""} 秒 ${track.lyric_excerpt ?? ""}` });
  }
  const motivation = b.transitionFromPrev?.cut_motivation;
  if (motivation) {
    lines.push({
      key: "cut",
      title: [b.cutTransition, motivation].filter(Boolean).join(" · "),
      text: [enumLabel("transition", b.cutTransition), hasChinese(motivation) ? motivation : ""].filter(Boolean).join(" · "),
    });
  }
  if (emotionalCarryover.value) {
    lines.push({ key: "carryover", title: emotionalCarryover.value, label: carryoverLabel[c2dLang.value], text: emotionalCarryover.value });
  }
  return lines;
});

// The goal is clamped to two lines; 「展开」 lifts the clamp (its height glides) and opens the notes below it.
const textOpen = ref(false);
const titleClamped = ref(false);
const titleEl = useTemplateRef<HTMLElement>("titleText");
const foldable = computed(() => detailLines.value.length > 0 || titleClamped.value || textOpen.value);
function measureTitle() {
  const el = titleEl.value;
  if (el && !textOpen.value) titleClamped.value = el.scrollHeight - el.clientHeight > 1;
}
let titleObserver: ResizeObserver | null = null;
onMounted(() => {
  measureTitle();
  if (titleEl.value && typeof ResizeObserver !== "undefined") {
    titleObserver = new ResizeObserver(measureTitle);
    titleObserver.observe(titleEl.value);
  }
});
onBeforeUnmount(() => titleObserver?.disconnect());
watch(() => beat.value.goal, () => void nextTick(measureTitle));
async function toggleText() {
  const el = titleEl.value;
  const from = el?.offsetHeight ?? 0;
  textOpen.value = !textOpen.value;
  await nextTick();
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const to = el.offsetHeight;
  if (from !== to) el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
}
// D7: while the project runs every write button is grey (the stage bar publishes the run state).
const { readOnly: runReadOnly } = useC2dRunState(() => beat.value.projectId);
const spendConfirm = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spendConfirm");

const TIP_ISSUES = 8;
const wb = computed(() => beat.value.whitebox ?? null);
const wbIssues = computed(() => wb.value?.issues ?? []);
const issueCounts = computed(() => countIssues(wbIssues.value));
const wbNotice = computed(() => whiteboxNotice(wb.value));
// An empty issue list proves nothing unless Stage 03 checked this shot (not before Stage 03, on Studio preview, or for Blender L1/L2).
const geometryChecked = computed(() => geometryCheckRan(wb.value));
const media = computed(() => resolveBeatMedia(beat.value));
// The picture (or the plate of an unrendered shot) fades in over a shimmering placeholder once it has loaded.
const isPlate = computed(() => media.value.kind === "none" && !!media.value.plateUrl);
const frameUrl = computed(() => {
  const m = media.value;
  return (m.kind === "none" ? m.plateUrl : m.url) || "";
});
const loadedUrl = ref("");
const failedUrl = ref("");
const frameClass = computed(() => {
  const url = frameUrl.value;
  if (!url) return "bare";
  return { framed: true, loaded: loadedUrl.value === url, failed: failedUrl.value === url && loadedUrl.value !== url };
});
const mediaCaption = computed(() => {
  const m = media.value;
  if (m.kind !== "video" || (!m.segment && !m.callId)) return "";
  return segmentCaption({ callId: callLabel(m.callId), t0: m.segment?.t0 ?? 0, t1: m.segment?.t1 ?? 0, wholeFile: !m.segment, approx: m.approx });
});
// Geometry issue names only; an unknown code is not shown raw (it stays under 技术细节 and in the tooltip).
function issueName(code: string) {
  const label = issueLabel(code);
  return label !== code ? label : "其他几何问题";
}
// Whitebox auto-corrections: web rows say increase_camera_distance; Blender rows carry a rule name.
const AUTO_FIX_LABELS: Record<string, string> = { increase_camera_distance: "机位拉远" };
function autoFixLabel(action: string) {
  if (AUTO_FIX_LABELS[action]) return AUTO_FIX_LABELS[action];
  const label = issueLabel(action);
  return label !== action ? label : "其他自动修正";
}
const cardVideoEl = useTemplateRef<HTMLVideoElement>("cardVideo");
useVideoSegment(cardVideoEl, () => (media.value.kind === "video" ? media.value.segment : null));

const detailVisible = ref(false);
const detailVideoEl = useTemplateRef<HTMLVideoElement>("detailVideo");
useVideoSegment(detailVideoEl, () => {
  const v = wb.value?.video;
  return v && !v.wholeFile ? { t0: v.t0, t1: v.t1 } : null;
}, { loop: true });
const detailImages = computed(() => {
  const w = wb.value;
  if (!w) return [];
  return (["still", "stillEnd", "plate"] as const).flatMap((key) => {
    const url = w[key]?.url;
    return url ? [{ key, label: wbTerm(key), url }] : [];
  });
});
// Hand-set camera path (Stage 03 patch); the revise dialog mounts on first use so a page of cards stays light.
const cameraEdit = computed(() => wb.value?.cameraEdit ?? null);
const cameraTone = computed(() => ({ none: "", pending: "warn", applied: "ok", stale: "bad" } as const)[cameraEdit.value?.state ?? "none"]);
const cameraTip = computed(() => {
  const edit = cameraEdit.value;
  if (!edit) return "";
  if (edit.state === "stale") return edit.staleReason ? cameraStaleReasonLabel(edit.staleReason) : "";
  if (edit.state === "none") return "";
  const parts = [edit.source ? cameraSourceLabel(edit.source) : "", edit.keyframeCount ? beatLabel("keyframes", { n: edit.keyframeCount }) : "", edit.note];
  return parts.filter(Boolean).join(" · ");
});
const reviseVisible = ref(false);
const reviseMounted = ref(false);
const reviseSource = ref<"fix_dialog" | "cut_panel">("fix_dialog");
const reviseStartAt = ref<"ask" | "records">("ask");

// 「3D 运镜台」: the right pane's 「3D 预演」 tab opens this shot's desk.
function openDesk() {
  const { projectId, shotId } = beat.value;
  if (projectId && shotId) emitC2dOpenCameraDesk({ projectId, shotId });
}

// 「调机位」: the scene's layout board (TrumanMap) opens on this shot. The stage bar prepares the board exactly as for a
// story frame's button (notice, version choice) and offers the write-back sheet when it closes. The location comes
// from a fresh trumanMapStatus (shared with the story frames), read only on click so a page of cards stays light.
const boardOpening = ref(false);
async function openBoard() {
  const { projectId, shotId, sceneId } = beat.value;
  if (!projectId || !shotId || boardOpening.value) return;
  boardOpening.value = true;
  try {
    await loadTrumanMapStatus(projectId);
    const entry = readTrumanMapStatus(projectId);
    const location = trumanMapLocationOfShot(entry, shotId);
    if (!location) {
      ElMessage.warning(entry?.error || entry?.status?.unavailableReason || wbTerm("cameraBoardMissing"));
      return;
    }
    emitC2dOpenTrumanMap({ projectId, locationId: location.locationId, sceneId: sceneId || location.sceneIds[0], boardIssue: location.boardIssue, shotId });
  } finally {
    boardOpening.value = false;
  }
}

// 「准备调机位」 (free, no AI): a Stage 03 V4 previs is snapshotted once (sidecar job stage03_v4_snapshot) before
// its cameras can be edited. Every card of the project shares the job (a second click follows the running one); when
// it ends the canvas and the layout board status reload, so the cards show 「调机位」.
const preparing = ref(false);
let prepareAbort: AbortController | null = null;
async function prepareCameraEdit() {
  const projectId = beat.value.projectId;
  if (!projectId || preparing.value || runReadOnly.value) return;
  const abort = new AbortController();
  prepareAbort = abort;
  preparing.value = true;
  try {
    const outcome = await preparePrevisSnapshot(projectId, { signal: abort.signal });
    ElMessage.success(outcome.message);
  } catch (err) {
    if (!abort.signal.aborted) ElMessage.error(err instanceof Error && err.message ? err.message : wbTerm("cameraPrepareFailed"));
  } finally {
    if (prepareAbort === abort) {
      preparing.value = false;
      prepareAbort = null;
    }
    if (!abort.signal.aborted) {
      emitC2dRefresh(projectId);
      emitC2dTrumanMapChanged(projectId);
    }
  }
}
onBeforeUnmount(() => prepareAbort?.abort());

function openRevise(startAt: "ask" | "records", source: "fix_dialog" | "cut_panel" = "fix_dialog") {
  reviseSource.value = source;
  reviseStartAt.value = startAt;
  reviseMounted.value = true;
  reviseVisible.value = true;
}

// 「哪里不满意」 from the cut panel: the stage bar moves the canvas here and names this shot (routedShotId).
function acceptRevise(detail: C2dOpenReviseDetail | null | undefined) {
  if (!detail || detail.projectId !== beat.value.projectId || detail.routedShotId !== beat.value.shotId) return;
  if (wb.value?.callId && detail.callId !== wb.value.callId) return;
  openRevise("ask", detail.source === "cut_panel" ? "cut_panel" : "fix_dialog");
}

function onOpenReviseEvent(ev: Event) {
  const detail = (ev as CustomEvent<C2dOpenReviseDetail>).detail;
  if (!detail?.routedShotId || detail.projectId !== beat.value.projectId || detail.routedShotId !== beat.value.shotId) return;
  // Taken once, so a second card of the same shot (or a late mount) does not open it again.
  acceptRevise(takeC2dPendingRevise(beat.value.projectId, beat.value.shotId));
}

onMounted(() => {
  window.addEventListener("c2dOpenRevise", onOpenReviseEvent);
  acceptRevise(takeC2dPendingRevise(beat.value.projectId, beat.value.shotId));
});
onBeforeUnmount(() => window.removeEventListener("c2dOpenRevise", onOpenReviseEvent));

// The canvas pans to the card and lights its lines (c2dCanvas only; elsewhere nav is null and nothing moves).
const jumpTo = (nodeId: string) => nav?.jumpTo(nodeId, { spotlight: true }) ?? false;

function onReviseNavigate(target: ReviseNavigate) {
  const projectId = beat.value.projectId;
  if (!projectId) return;
  if (target.kind === "openCard") {
    if (target.nodeId && jumpTo(target.nodeId)) ElMessage.info(target.message);
    else ElMessage.warning("画布上没找到这张资产卡，请在「资产」区域里找它。");
    return;
  }
  if (!target.callId) return;
  if (target.kind === "openRollout") {
    jumpTo(`c2d_rollout_${target.callId}`);
    emitC2dOpenPeerCard("rollout", { projectId, callId: target.callId });
  } else {
    jumpTo("c2d_cut_05");
    emitC2dOpenPeerCard("cutPanel", { projectId, callId: target.callId });
  }
  ElMessage.info(target.message);
}

// B13: after a hand-set camera apply the scene is 「待复审」; the gate does not review it, the user asks here (LLM).
const sceneReview = computed(() => wb.value?.sceneReview ?? null);
const reviewing = ref(false);
const sceneReviewTip = computed(() => {
  const review = sceneReview.value;
  if (!review) return "";
  const last = review.lastVerdict
    ? `上次结论：${sceneReviewStateLabel(review.lastVerdict)}${review.lastReason ? `（${review.lastReason}）` : ""}`
    : "还没有审查结论";
  return [review.message, last].filter(Boolean).join(" ");
});
let reviewAbort: AbortController | null = null;

async function followSceneReview(projectId: string, jobId: string) {
  reviewAbort?.abort();
  const abort = new AbortController();
  reviewAbort = abort;
  reviewing.value = true;
  try {
    const job = await waitC2dJob<SceneReviewJobResult>(projectId, jobId, undefined, { signal: abort.signal });
    const result = job.result;
    if (job.status === "succeeded" && result?.ok) ElMessage.success(result.message);
    else ElMessage.warning(result?.message || job.error || "复查没有完成，本场仍是待复审");
    emitC2dRefresh(projectId);
  } catch (err) {
    if (!abort.signal.aborted) ElMessage.error(err instanceof Error ? err.message : String(err));
  } finally {
    if (reviewAbort === abort) reviewing.value = false;
  }
}

// Calls the LLM: the shared spend confirm shows the estimate (or 「调用大模型，费用未知」) before it starts.
async function requestSceneReview() {
  const review = sceneReview.value;
  const projectId = beat.value.projectId;
  if (!review || !projectId || reviewing.value || runReadOnly.value || !spendConfirm.value) return;
  try {
    const outcome = await spendConfirm.value.run({
      title: wbTerm("sceneReviewButton"),
      actionLabel: "AI 复查本场",
      request: { projectId, kind: "sceneReview", params: { sceneId: review.sceneId } },
      fallbackLabel: "调用大模型，费用未知",
      lines: [wbTerm("sceneReviewConfirm").replace("{scene}", sceneLabel(review.sceneId))],
      exec: () => startSceneReview(projectId, review.sceneId),
    });
    if (outcome.ok) void followSceneReview(projectId, outcome.result.job.jobId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  }
}

// A review started from another card of the same scene (or before a reload) shows here as 复查中 too.
watch(
  () => [beat.value.projectId, sceneReview.value?.sceneId, sceneReview.value?.pending] as const,
  async ([projectId, sceneId, pending]) => {
    if (!projectId || !sceneId || !pending || reviewing.value) return;
    try {
      const job = await activeSceneReviewJob(projectId, sceneId);
      if (job) void followSceneReview(projectId, job.jobId);
    } catch {
      // the button stays; a click gets the sidecar's busy answer
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => reviewAbort?.abort());

const issueGroups = computed(() => {
  const stages = [...new Set(["pre", "post", "review", ...wbIssues.value.map(i => i.stage)])];
  return stages.map(stage => ({ stage, items: wbIssues.value.filter(i => i.stage === stage) })).filter(g => g.items.length);
});

watchEffect(() => {
  const st = typeof node.style === "object" && node.style ? (node.style as Record<string, unknown>) : {};
  if (!st.width) node.style = { ...st, width: "320px" };
});

watchEffect(() => {
  const nextVal = JSON.stringify({
    shotId: beat.value.shotId,
    sceneId: beat.value.sceneId,
    shotSize: beat.value.shotSize,
    cameraMotion: beat.value.cameraMotion,
    cameraYawDeg: beat.value.cameraYawDeg ?? 0,
    durationSec: beat.value.durationSec,
    controlLevel: beat.value.controlLevel,
    goal: beat.value.goal,
  });
  if (outputs.value.beatOut?.value !== nextVal) {
    outputs.value = { ...outputs.value, beatOut: { dataType: "STRING", value: nextVal } };
  }
});

function openAnimatic() {
  window.dispatchEvent(new CustomEvent("c2dOpenAnimatic", { detail: { shotId: beat.value.shotId } }));
}
</script>

<style lang="scss" scoped>
.c2dTopToolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusPill);
  background: color-mix(in srgb, var(--uiCard) 92%, transparent);
  box-shadow: var(--uiShadowFloat);
  backdrop-filter: blur(12px);
  animation: beatToolbarIn var(--uiBase) var(--uiEase);

  :deep(.el-button) {
    border-radius: var(--uiRadiusPill);
  }

  :deep(.el-button + .el-button) {
    margin-inline-start: 0;
  }
}

@keyframes beatToolbarIn {
  from { opacity: 0; transform: translateY(4px); filter: blur(3px); }
}

.playIcon {
  margin-inline-end: 4px;
}

// Media first, then one title and one meta line; notes fold, warnings are toned lines, actions fade in on attention.
// The node keeps the server's height: the card body scrolls (nodeSkeleton), nothing here widens it.
.c2dBeatCard {
  --mediaRadius: max(4px, calc(var(--uiRadiusCard) - 8px));

  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-wrap: anywhere;
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.5;

  .num {
    font-family: var(--uiMono);
    font-variant-numeric: tabular-nums;
  }

  .mediaFrame {
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      min-width: 0;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      max-width: 100%;
      height: 22px;
      padding: 0 8px;
      overflow: hidden;
      border-radius: var(--uiRadiusPill);
      background: var(--el-fill-color-light);
      color: var(--uiMuted);
      font-size: 12px;
      font-weight: 550;
      line-height: 1;
      text-overflow: ellipsis;
      white-space: nowrap;
      transition: background-color var(--uiBase) var(--uiEase), color var(--uiBase) var(--uiEase);

      &.lead { color: var(--uiInk); }

      svg { flex: none; }
    }

    &.framed {
      position: relative;
      overflow: hidden;
      aspect-ratio: 16 / 9;
      max-height: 240px;
      border-radius: var(--mediaRadius);
      background: var(--el-fill-color-light);
      isolation: isolate;

      .placeholder,
      .draftMedia {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      }

      .placeholder {
        border-radius: 0;
        transition: opacity var(--uiSlow) var(--uiEase);
      }

      .draftMedia {
        display: block;
        object-fit: cover;
        opacity: 0;
        transform: scale(1.015);
        filter: blur(6px);
        transition: opacity var(--uiSlow) var(--uiEase), transform var(--uiSlow) var(--uiEase), filter var(--uiSlow) var(--uiEase);
      }

      .badges {
        position: absolute;
        z-index: 1;
        inset-block-start: 0;
        inset-inline: 0;
        padding: 8px 8px 24px;
        pointer-events: none;

        // The scrim fades in with the picture; before that the badges sit on the placeholder.
        &::before {
          content: "";
          position: absolute;
          z-index: -1;
          inset: 0;
          background: linear-gradient(to bottom, rgb(0 0 0 / 48%), rgb(0 0 0 / 0));
          opacity: 0;
          transition: opacity var(--uiSlow) var(--uiEase);
        }

        .badge {
          pointer-events: auto;
          background: color-mix(in srgb, var(--uiCard) 72%, transparent);
        }
      }

      .plateCaption {
        position: absolute;
        inset-block-end: 8px;
        inset-inline-start: 8px;
        padding: 2px 8px;
        border-radius: var(--uiRadiusPill);
        background: rgb(0 0 0 / 42%);
        color: rgb(255 255 255 / 90%);
        font-size: 12px;
        line-height: 18px;
        opacity: 0;
        transition: opacity var(--uiSlow) var(--uiEase);
      }

      &.loaded {
        .placeholder { opacity: 0; animation-play-state: paused; }
        .draftMedia { opacity: 1; transform: none; filter: none; }
        .draftMedia.plate { opacity: 0.75; }
        .plateCaption { opacity: 1; }
        .badges::before { opacity: 1; }

        .badges .badge {
          background: rgb(255 255 255 / 16%);
          color: rgb(255 255 255 / 84%);
          backdrop-filter: blur(8px);

          &.lead { color: #fff; }
        }
      }

      &.failed .placeholder { animation: none; }
    }
  }

  .mediaCaption {
    margin-block-start: -4px;
    overflow: hidden;
    color: var(--uiMuted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .goalText {
    display: -webkit-box;
    margin: 0;
    overflow: hidden;
    color: var(--uiInk);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.45;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    transition: color var(--uiBase);

    &.open { -webkit-line-clamp: unset; }

    &.empty {
      color: var(--uiFaint);
      font-weight: 400;
    }
  }

  .metaLine {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 12px;
    min-width: 0;
    margin-block-start: -4px;
    color: var(--uiMuted);
    font-size: 12px;
    line-height: 20px;

    > span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .cameraState {
      transition: color var(--uiBase) var(--uiEase);

      &.ok { color: var(--uiOk); }
      &.warn { color: var(--uiWarn); }
      &.bad { color: var(--uiBad); }
    }

    .foldToggle {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      min-height: 28px;
      margin-block: -4px;
      margin-inline: auto -6px;
      padding-inline: 8px 6px;
      border: 0;
      border-radius: var(--uiRadiusPill);
      background: transparent;
      color: var(--uiMuted);
      font: inherit;
      cursor: pointer;
      transition: background-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

      svg { transition: transform var(--uiBase) var(--uiEase); }

      &:hover {
        background: var(--el-fill-color-light);
        color: var(--uiInk);
      }

      &:active { transform: scale(0.97); }
      &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }
      &.open svg { transform: rotate(180deg); }
    }
  }

  // The fold's own row takes the gap back and gives it inside, so the gap opens with the height.
  > :deep(.uiRow) { margin-block-start: -8px; }

  .detailLines {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 8px 0 0;
    list-style: none;

    li {
      padding-inline-start: 10px;
      border-inline-start: 2px solid var(--uiLine);
    }

    strong {
      color: var(--uiInk);
      font-weight: 550;
    }
  }

  .toneLine {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 8px;
    min-width: 0;
    margin: 0;
    color: var(--uiMuted);
    font-size: 12px;
    line-height: 20px;
    transition: color var(--uiBase) var(--uiEase);

    .uiStateIcon { margin-inline-end: -2px; }

    &.warn,
    .warn { color: var(--uiWarn); }

    &.bad,
    .bad { color: var(--uiBad); }

    .issueCounts {
      display: inline-flex;
      gap: 8px;
    }

    .lineAction { margin-inline-start: auto; }
  }

  .toneLine,
  .actions {
    :deep(.el-button) {
      --el-button-text-color: var(--uiMuted);
      --el-button-hover-text-color: var(--uiInk);

      height: 28px;
      padding: 0 10px;
      border-radius: var(--uiRadiusPill);
      font-weight: 550;
    }

    :deep(.el-button + .el-button) { margin-inline-start: 0; }
  }

  .toneLine.warn :deep(.el-button) { --el-button-text-color: var(--uiWarn); }

  // Actions keep their place and stay focusable; hover, focus, selection or a running action brings them in.
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    margin-inline: -6px;
    opacity: 0;
    transform: translateY(2px);
    transition: opacity var(--uiFast) var(--uiEase), transform var(--uiFast) var(--uiEase);
  }

  &:hover,
  &:focus-within,
  &.selected,
  &.busy {
    .actions {
      opacity: 1;
      transform: none;
      transition-duration: var(--uiBase);
    }
  }

  @media (hover: none) {
    .actions {
      opacity: 1;
      transform: none;
    }
  }
}

// The detail dialog: sections separated by space and one hairline; facts muted, states toned.
.wbDetail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.55;

  .wbTags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    color: var(--uiMuted);
    font-size: 12px;
  }

  .wbReason {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    color: var(--uiWarn);
  }

  .wbSection + .wbSection,
  .wbImages + .wbSection {
    padding-block-start: 16px;
    border-block-start: 1px solid var(--uiLine);
  }

  h4 {
    margin: 0 0 8px;
    color: var(--uiInk);
    font-size: 14px;
    font-weight: 600;

    small {
      margin-inline-start: 8px;
      color: var(--uiMuted);
      font-size: 12px;
      font-weight: 400;
      font-variant-numeric: tabular-nums;
    }
  }

  .wbVideo,
  .wbGodview {
    display: block;
    width: 100%;
    border-radius: var(--uiRadiusCard);
    background: var(--el-fill-color-darker);
  }

  .wbVideo { max-height: 360px; }
  .wbGodview { height: 360px; }

  .wbImages {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;

    figure { margin: 0; }

    .el-image {
      width: 100%;
      aspect-ratio: 16 / 9;
      border-radius: var(--uiRadiusCard);
      background: var(--el-fill-color-light);
    }

    figcaption {
      margin-block-start: 4px;
      color: var(--uiMuted);
      font-size: 12px;
      text-align: center;
    }
  }

  .wbCamera {
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 6px 12px;
    margin: 0;

    dt { color: var(--uiMuted); }

    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .wbMeasured { font-size: 12px; }
  }

  .wbMuted {
    margin: 0;
    color: var(--uiMuted);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
  }

  strong {
    color: var(--uiInk);
    font-weight: 550;
  }

  .severity {
    font-size: 12px;
    font-weight: 550;

    &.warn { color: var(--uiWarn); }
    &.bad { color: var(--uiBad); }
  }

  code {
    color: var(--uiMuted);
    font-family: var(--uiMono);
    font-size: 11px;
  }

  .wbIssueGroup + .wbIssueGroup { margin-block-start: 12px; }

  .wbIssueStage {
    margin-block-end: 4px;
    color: var(--uiMuted);
    font-size: 12px;
    font-weight: 550;
  }

  .wbIssueDetail {
    flex-basis: 100%;
    font-size: 12px;

    summary {
      width: fit-content;
      color: var(--uiMuted);
      cursor: pointer;
      transition: color var(--uiFast);

      &:hover { color: var(--uiInk); }
    }
  }
}
</style>
