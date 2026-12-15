<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected)" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" @click.stop="openAnimatic">▶ {{ beatLabel("animatic") }}</el-button>
        <el-button size="small" @click.stop="highlightUpstream">🔗 {{ beatLabel("lineageHighlight") }}</el-button>
      </div>
    </template>

    <div class="c2dBeatCard">
      <div class="badgeRow">
        <el-tag size="small" type="primary" :title="[beat.shotSize, beat.cameraMotion].filter(Boolean).join(' · ')">
          {{ enumLabel("shotSize", beat.shotSize) }} · {{ enumLabel("cameraMove", beat.cameraMotion) }}
        </el-tag>
        <el-tag size="small" type="info" :title="beat.controlLevel || 'L2'">{{ enumLabel("controlLevel", beat.controlLevel || "L2") }}</el-tag>
        <el-tag v-if="beat.cameraYawDeg" size="small" type="info">🧭 {{ beat.cameraYawDeg }}°</el-tag>
        <el-tag v-if="(beat.audioHandleSec ?? 0) > 0" size="small" type="success" title="本镜声音延后切入下一镜画面（L-Cut）">
          L-Cut 延后 {{ beat.audioHandleSec }}s
        </el-tag>
        <el-tag v-if="beat.onerTag" size="small" type="warning" :title="beat.onerTag">🔗 {{ enumLabel("transition", beat.onerTag) }}</el-tag>
        <el-tag v-if="beat.masterAudioSync" size="small" type="danger">🎵 {{ beatLabel("beatLock") }}</el-tag>
      </div>

      <div v-if="wb" class="wbRow">
        <el-tag v-if="wb.renderer" size="small" type="info" effect="plain">{{ rendererLabel(wb.renderer) }}</el-tag>
        <el-tag v-if="wb.camera?.newTerm" size="small" type="warning" effect="plain">{{ wbTerm("newTerm") }}</el-tag>
        <el-tooltip v-if="wbIssues.length" placement="top" :showArrow="false" :popperStyle="{ maxWidth: '300px', lineHeight: '1.6' }">
          <template #content>
            <div v-for="(issue, i) in wbIssues.slice(0, TIP_ISSUES)" :key="i">
              {{ severityLabel(issue.severity) }} · {{ issueName(issue.code) }}
            </div>
            <div v-if="wbIssues.length > TIP_ISSUES">{{ wbTerm("moreIssues").replace("{n}", String(wbIssues.length)) }}</div>
          </template>
          <span class="issueChips">
            <el-tag v-if="issueCounts.error" size="small" type="danger">{{ severityLabel("error") }} {{ issueCounts.error }}</el-tag>
            <el-tag v-if="issueCounts.warn" size="small" type="warning">{{ severityLabel("warn") }} {{ issueCounts.warn }}</el-tag>
          </span>
        </el-tooltip>
        <el-button class="wbDetailBtn nodrag nopan" size="small" text type="primary" @pointerdown.stop @click.stop="detailVisible = true">
          {{ wbTerm("details") }}
        </el-button>
      </div>

      <div v-if="wb && (cameraEdit || wb.callId)" class="cameraRow nodrag nopan" @pointerdown.stop>
        <template v-if="cameraEdit?.supported">
          <el-tooltip :disabled="!cameraTip" :content="cameraTip" placement="top" :showArrow="false">
            <el-tag size="small" :type="cameraStateTag" effect="plain">{{ cameraEditStateLabel(cameraEdit.state) }}</el-tag>
          </el-tooltip>
          <el-button size="small" text type="primary" :loading="boardOpening" :title="wbTerm('cameraBoardTip')" @click.stop="openBoard">{{ wbTerm("cameraDesk") }}</el-button>
          <el-button size="small" text :title="wbTerm('cameraDeskTip')" @click.stop="openDesk">{{ wbTerm("cameraDeskTitle") }}</el-button>
        </template>
        <el-tooltip v-else-if="cameraEdit" :content="cameraEditReasonLabel(cameraEdit.reason ?? '', wb.renderer)" placement="top" :showArrow="false">
          <el-tag size="small" type="info" effect="plain">{{ wbTerm("cameraEditUnavailable") }}</el-tag>
        </el-tooltip>
        <el-tooltip
          v-if="cameraEdit && !cameraEdit.supported && needsCameraPrepare(cameraEdit.reason)"
          :content="runReadOnly ? c2dReadOnlyTip : `${cameraEditReasonLabel(cameraEdit.reason ?? '')}。${wbTerm('cameraPrepareTip')}`"
          placement="top"
          :showArrow="false">
          <el-button size="small" text type="primary" :loading="preparing" :disabled="preparing || runReadOnly" @click.stop="prepareCameraEdit">
            {{ preparing ? wbTerm("cameraPrepareRunning") : wbTerm("cameraPrepare") }}
          </el-button>
        </el-tooltip>
        <template v-if="wb.callId">
          <el-tooltip :content="runReadOnly ? c2dReadOnlyTip : beatLabel('reviseTip')" placement="top" :showArrow="false">
            <el-button size="small" text type="warning" :disabled="runReadOnly" @click.stop="openRevise('ask')">{{ wbTerm("fixSegment") }}</el-button>
          </el-tooltip>
          <el-button size="small" text @click.stop="openRevise('records')">{{ beatLabel("revisions") }}</el-button>
        </template>
      </div>

      <div v-if="wb && sceneReview && (sceneReview.pending || reviewing)" class="cameraRow nodrag nopan" @pointerdown.stop>
        <el-tooltip :content="sceneReviewTip" placement="top" :showArrow="false" :popperStyle="{ maxWidth: '320px', lineHeight: '1.6' }">
          <el-tag size="small" type="warning" effect="plain" :title="sceneReview.sceneId">{{ sceneReviewStateLabel(sceneReview.state) }} · {{ sceneLabel(sceneReview.sceneId) }}</el-tag>
        </el-tooltip>
        <el-button
          v-if="sceneReview.canRequest"
          size="small"
          text
          type="warning"
          :loading="reviewing"
          :disabled="reviewing || runReadOnly"
          :title="runReadOnly ? c2dReadOnlyTip : ''"
          @click.stop="requestSceneReview">
          {{ reviewing ? wbTerm("sceneReviewRunning") : wbTerm("sceneReviewButton") }}
        </el-button>
      </div>

      <template v-if="media.kind === 'video'">
        <video ref="cardVideo" :src="media.url" controls preload="metadata" class="draftMedia nodrag nopan" @pointerdown.stop />
        <div v-if="mediaCaption" class="mediaCaption">{{ wbTerm("segment") }} · {{ mediaCaption }}</div>
      </template>
      <img v-else-if="media.kind === 'image'" :src="media.url" class="draftMedia" />
      <div v-else-if="media.reason || media.plateUrl" class="notRendered">
        <span v-if="media.reason">{{ notRenderedLabel(media.reason) }}</span>
        <template v-if="media.plateUrl">
          <img :src="media.plateUrl" :alt="wbTerm('plate')" class="draftMedia" />
          <span class="mediaCaption">{{ wbTerm("plate") }}</span>
        </template>
      </div>
      <div v-if="media.kind !== 'none' && wbNotice" class="wbHint">{{ notRenderedLabel(wbNotice) }}</div>

      <div v-if="beat.cameraPerspective || beat.secondaryMotion" class="goalText" :title="[beat.cameraPerspective, beat.secondaryMotion].filter(Boolean).join(' · ')">
        {{ [beat.cameraPerspective ? enumLabel("cameraAngle", beat.cameraPerspective) : "", beat.secondaryMotion ? enumLabel("cameraMove", beat.secondaryMotion) : ""].filter(Boolean).join(" · ") }}
      </div>
      <div v-if="beat.masterAudioBinding?.track_id" class="goalText" :title="beat.masterAudioBinding.track_id">{{ beatLabel("masterTrack") }} {{ beat.masterAudioBinding.audio_t0 }}–{{ beat.masterAudioBinding.audio_t1 }} 秒 {{ beat.masterAudioBinding.lyric_excerpt }}</div>
      <div v-if="beat.transitionFromPrev?.cut_motivation" class="goalText" :title="[beat.cutTransition, beat.transitionFromPrev.cut_motivation].filter(Boolean).join(' · ')">
        {{ [enumLabel("transition", beat.cutTransition), hasChinese(beat.transitionFromPrev.cut_motivation) ? beat.transitionFromPrev.cut_motivation : ""].filter(Boolean).join(" · ") }}
      </div>
      <div v-if="emotionalCarryover" class="goalText" :title="emotionalCarryover">
        <strong>{{ carryoverLabel[c2dLang] }}</strong> {{ emotionalCarryover }}
      </div>
      <div class="goalText">{{ beat.goal || beatLabel("goalPlaceholder") }}</div>
      <div v-if="beat.studioNote" class="noteText">📝 {{ beat.studioNote }}</div>

      <div class="footerRow">
        <span class="metaText" :title="[beat.shotId, beat.sceneId].filter(Boolean).join(' · ')">{{ sceneLabel(beat.sceneId) }} · {{ beat.durationSec }} 秒</span>
        <div class="footerBtns nodrag nopan" @pointerdown.stop>
          <el-button size="small" text @click.stop="highlightUpstream">🔗 {{ beatLabel("lineage") }}</el-button>
        </div>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="detailVisible" :title="`${wbTerm('details')} · ${shotLabel(beat.shotId)}`" width="720px" appendToBody @close="detailVideoEl?.pause()">
    <div v-if="wb" class="wbDetail">
      <div class="wbTags">
        <el-tag v-if="wb.renderer" size="small" type="info">{{ rendererLabel(wb.renderer) }}</el-tag>
        <el-tag v-if="wb.controlLevel" size="small" type="info" :title="wb.controlLevel">{{ enumLabel("controlLevel", wb.controlLevel) }}</el-tag>
        <el-tag v-if="wb.camera?.newTerm" size="small" type="warning">{{ wbTerm("newTerm") }}</el-tag>
        <el-tag v-if="issueCounts.error" size="small" type="danger">{{ severityLabel("error") }} {{ issueCounts.error }}</el-tag>
        <el-tag v-if="issueCounts.warn" size="small" type="warning">{{ severityLabel("warn") }} {{ issueCounts.warn }}</el-tag>
      </div>
      <div v-if="wbNotice" class="wbReason">{{ notRenderedLabel(wbNotice) }}</div>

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
              <el-tag size="small" :type="issue.severity === 'error' ? 'danger' : 'warning'">{{ severityLabel(issue.severity) }}</el-tag>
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

  <cameraDesk v-if="deskMounted && beat.projectId && beat.shotId" v-model="deskVisible" :projectId="beat.projectId" :shotId="beat.shotId" />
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
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch, watchEffect } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { IconCamera } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElImage, ElMessage, ElTag, ElTooltip } from "element-plus";
import { nodeSkeleton, useNode, type NodeHandle } from "@code2verse/nodes-scaffold/runtime";
import {
  c2dReadOnlyTip,
  emitC2dOpenPeerCard,
  emitC2dOpenTrumanMap,
  emitC2dRefresh,
  takeC2dPendingCameraDesk,
  takeC2dPendingRevise,
  toRelativeApiUrl,
  useC2dRunState,
  type C2dOpenReviseDetail,
} from "@code2verse/node-shared/c2dClient";
import c2dSpendConfirm from "@code2verse/node-shared/c2dSpendConfirm";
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
import cameraDesk from "./cameraDesk.vue";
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
  studioNote?: string;
  paramsReadOnly?: boolean;
};

defineOptions({
  inheritAttrs: false,
  icon: IconCamera,
  handles: [
    { id: "assetIn", type: "target", dataType: "*", label: "用到的素材" },
    { id: "beatOut", type: "source", dataType: "*", label: "交给视频卡" },
  ] satisfies NodeHandle[],
});

const { id: currentNodeId, node, nodeProps, outputs } = useNode({ label: "分镜卡" });
const flow = useVueFlow();
const beat = computed<BeatData>(() => (node.data as { c2d?: BeatData }).c2d ?? {});
const carryoverLabel = { zh: "情绪承接", en: "Emotional carryover" };
const emotionalCarryover = computed(() => beat.value.emotionalCarryover?.trim());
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
// Hand-set camera path (Stage 03 patch); the dialogs mount on first use so a page of cards stays light.
const cameraEdit = computed(() => wb.value?.cameraEdit ?? null);
const cameraStateTag = computed(() => ({ none: "info", pending: "warning", applied: "success", stale: "danger" } as const)[cameraEdit.value?.state ?? "none"]);
const cameraTip = computed(() => {
  const edit = cameraEdit.value;
  if (!edit) return "";
  if (edit.state === "stale") return edit.staleReason ? cameraStaleReasonLabel(edit.staleReason) : "";
  if (edit.state === "none") return "";
  const parts = [edit.source ? cameraSourceLabel(edit.source) : "", edit.keyframeCount ? beatLabel("keyframes", { n: edit.keyframeCount }) : "", edit.note];
  return parts.filter(Boolean).join(" · ");
});
const deskVisible = ref(false);
const deskMounted = ref(false);
const reviseVisible = ref(false);
const reviseMounted = ref(false);
const reviseSource = ref<"fix_dialog" | "cut_panel">("fix_dialog");
const reviseStartAt = ref<"ask" | "records">("ask");

function openDesk() {
  deskMounted.value = true;
  deskVisible.value = true;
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

// 「在 3D 运镜台（高级）里细看」 from the stage bar's write-back sheet: the desk opens on this shot and restores the draft.
function acceptDeskRequest() {
  if (cameraEdit.value?.supported && takeC2dPendingCameraDesk(beat.value.projectId, beat.value.shotId)) openDesk();
}

onMounted(() => {
  window.addEventListener("c2dOpenRevise", onOpenReviseEvent);
  window.addEventListener("c2dOpenCameraDesk", acceptDeskRequest);
  acceptRevise(takeC2dPendingRevise(beat.value.projectId, beat.value.shotId));
  acceptDeskRequest();
});
onBeforeUnmount(() => {
  window.removeEventListener("c2dOpenRevise", onOpenReviseEvent);
  window.removeEventListener("c2dOpenCameraDesk", acceptDeskRequest);
});

function focusNodes(ids: string[]) {
  const present = ids.filter(id => flow.findNode(id));
  for (const n of flow.nodes.value) n.selected = present.includes(n.id);
  if (present.length) void flow.fitView({ nodes: present, padding: 0.25, maxZoom: 0.95, duration: 260 });
  return present.length > 0;
}

function onReviseNavigate(target: ReviseNavigate) {
  const projectId = beat.value.projectId;
  if (!projectId) return;
  if (target.kind === "openCard") {
    const found = target.nodeId ? focusNodes([target.nodeId]) : false;
    if (found) ElMessage.info(target.message);
    else ElMessage.warning("画布上没找到这张资产卡，请在「02A 资产」区域里找它。");
    return;
  }
  if (!target.callId) return;
  if (target.kind === "openRollout") {
    focusNodes([`c2d_rollout_${target.callId}`]);
    emitC2dOpenPeerCard("rollout", { projectId, callId: target.callId });
  } else {
    focusNodes(["c2d_cut_05"]);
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

function highlightUpstream() {
  const wantedIds = new Set<string>([
    currentNodeId,
    "c2d_script_01",
    ...(beat.value.upstreamCardIds ?? []).map(c => `c2d_02a_${c}`),
  ]);
  const matchedIds: string[] = [];
  for (const n of flow.nodes.value) {
    const hit = wantedIds.has(n.id);
    n.selected = hit;
    if (hit) matchedIds.push(n.id);
  }
  if (matchedIds.length) {
    void flow.fitView({ nodes: matchedIds, padding: 0.2, maxZoom: 0.95, duration: 260 });
  }
  ElMessage.info(beatLabel("focusedSources", { shot: shotLabel(beat.value.shotId) || "这一镜", n: Math.max(0, matchedIds.length - 1) }));
}

</script>

<style lang="scss" scoped>
.c2dTopToolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--el-bg-color-overlay) 96%, transparent);
  border: 1px solid var(--el-border-color-light);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.c2dBeatCard {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: 7px;

  .badgeRow {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .draftMedia {
    width: 100%;
    max-height: 140px;
    object-fit: cover;
    border-radius: 6px;
    background: #0f172a;
  }

  .cameraRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }

    :deep(.el-button) {
      padding: 0 4px;
    }
  }

  .wbRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;

    .issueChips {
      display: inline-flex;
      gap: 4px;
    }

    .wbDetailBtn {
      margin-left: auto;
      padding: 0 4px;
    }
  }

  .mediaCaption {
    margin-top: -3px;
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  .wbHint {
    font-size: 11px;
    color: var(--el-color-warning-dark-2);
  }

  .notRendered {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px dashed var(--el-border-color);
    border-radius: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);

    .draftMedia {
      opacity: 0.75;
    }
  }

  .goalText {
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-regular);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .noteText {
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-color-warning-dark-2);
    white-space: pre-wrap;
  }

  .footerRow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;

    .metaText {
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }

    .footerBtns {
      display: flex;
      gap: 4px;
      align-items: center;

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }
    }
  }
}

.wbDetail {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 13px;

  .wbTags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .wbReason {
    color: var(--el-color-warning-dark-2);
  }

  h4 {
    margin: 0 0 6px;
    font-size: 13px;

    small {
      margin-left: 6px;
      font-weight: normal;
      color: var(--el-text-color-secondary);
    }
  }

  .wbVideo,
  .wbGodview {
    display: block;
    width: 100%;
    border-radius: 6px;
    background: #0f172a;
  }

  .wbVideo {
    max-height: 360px;
  }

  .wbGodview {
    height: 360px;
  }

  .wbImages {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;

    figure {
      margin: 0;
    }

    .el-image {
      width: 100%;
      aspect-ratio: 16 / 9;
      border-radius: 6px;
      background: #0f172a;
    }

    figcaption {
      margin-top: 2px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
      text-align: center;
    }
  }

  .wbCamera {
    display: grid;
    grid-template-columns: 90px 1fr;
    gap: 6px 10px;
    margin: 0;

    dt {
      color: var(--el-text-color-secondary);
    }

    dd {
      margin: 0;
      word-break: break-word;
    }

    .wbMeasured {
      font-size: 12px;
      color: var(--el-text-color-regular);
    }
  }

  .wbMuted {
    margin: 0;
    color: var(--el-text-color-secondary);
  }

  ul {
    margin: 0;
    padding-left: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  code {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  .wbIssueGroup + .wbIssueGroup {
    margin-top: 8px;
  }

  .wbIssueStage {
    margin-bottom: 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
  }

  .wbIssueDetail {
    flex-basis: 100%;
    font-size: 12px;
    color: var(--el-text-color-regular);
  }
}
</style>
