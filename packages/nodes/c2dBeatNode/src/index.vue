<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" type="primary" @click.stop="openEdit">📝 {{ beatLabel("studioNote") }}</el-button>
        <el-button size="small" @click.stop="openAnimatic">▶ {{ beatLabel("animatic") }}</el-button>
        <el-button size="small" @click.stop="highlightUpstream">🔗 {{ beatLabel("lineageHighlight") }}</el-button>
      </div>
    </template>

    <div class="c2dBeatCard">
      <div class="badgeRow">
        <el-tag size="small" type="primary">{{ beat.shotSize }} · {{ beat.cameraMotion }}</el-tag>
        <el-tag size="small" type="info">{{ beat.controlLevel || "L2" }}</el-tag>
        <el-tag v-if="beat.cameraYawDeg" size="small" type="info">🧭 {{ beat.cameraYawDeg }}°</el-tag>
        <el-tag v-if="(beat.audioHandleSec ?? 0) > 0" size="small" type="success">
          L-cut +{{ beat.audioHandleSec }}s
        </el-tag>
        <el-tag v-if="beat.onerTag" size="small" type="warning">🔗 {{ beat.onerTag }}</el-tag>
        <el-tag v-if="beat.masterAudioSync" size="small" type="danger">🎵 {{ beatLabel("beatLock") }}</el-tag>
      </div>

      <div v-if="wb" class="wbRow">
        <el-tag v-if="wb.renderer" size="small" type="info" effect="plain">{{ rendererLabel(wb.renderer) }}</el-tag>
        <el-tag v-if="wb.camera?.newTerm" size="small" type="warning" effect="plain">{{ wbTerm("newTerm") }}</el-tag>
        <el-tooltip v-if="wbIssues.length" placement="top" :showArrow="false" :popperStyle="{ maxWidth: '300px', lineHeight: '1.6' }">
          <template #content>
            <div v-for="(issue, i) in wbIssues.slice(0, TIP_ISSUES)" :key="i">
              {{ severityLabel(issue.severity) }} · {{ issueLabel(issue.code) }}{{ issue.entity ? ` · ${issue.entity}` : "" }}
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

      <div v-if="wb && cameraEdit" class="cameraRow nodrag nopan" @pointerdown.stop>
        <template v-if="cameraEdit.supported">
          <el-tooltip :disabled="!cameraTip" :content="cameraTip" placement="top" :showArrow="false">
            <el-tag size="small" :type="cameraStateTag" effect="plain">{{ cameraEditStateLabel(cameraEdit.state) }}</el-tag>
          </el-tooltip>
          <el-button size="small" text type="primary" @click.stop="openDesk">{{ wbTerm("cameraDesk") }}</el-button>
          <el-button v-if="wb.callId" size="small" text type="warning" @click.stop="openFix">{{ wbTerm("fixSegment") }}</el-button>
        </template>
        <el-tooltip v-else :content="cameraEditReasonLabel(cameraEdit.reason ?? '', wb.renderer)" placement="top" :showArrow="false">
          <el-tag size="small" type="info" effect="plain">{{ wbTerm("cameraEditUnavailable") }}</el-tag>
        </el-tooltip>
      </div>

      <div v-if="wb && sceneReview && (sceneReview.pending || reviewing)" class="cameraRow nodrag nopan" @pointerdown.stop>
        <el-tooltip :content="sceneReviewTip" placement="top" :showArrow="false" :popperStyle="{ maxWidth: '320px', lineHeight: '1.6' }">
          <el-tag size="small" type="warning" effect="plain">{{ sceneReviewStateLabel(sceneReview.state) }} · {{ sceneReview.sceneId }}</el-tag>
        </el-tooltip>
        <el-button
          v-if="sceneReview.canRequest"
          size="small"
          text
          type="warning"
          :loading="reviewing"
          :disabled="reviewing"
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

      <div v-if="beat.cameraPerspective || beat.secondaryMotion" class="goalText">{{ beat.cameraPerspective }} · {{ beat.secondaryMotion }}</div>
      <div v-if="beat.masterAudioBinding?.track_id" class="goalText">{{ beatLabel("masterTrack") }} {{ beat.masterAudioBinding.track_id }} [{{ beat.masterAudioBinding.audio_t0 }}–{{ beat.masterAudioBinding.audio_t1 }}] {{ beat.masterAudioBinding.lyric_excerpt }}</div>
      <div v-if="beat.transitionFromPrev?.cut_motivation" class="goalText">{{ beat.cutTransition }} · {{ beat.transitionFromPrev.cut_motivation }}</div>
      <div class="goalText">{{ beat.goal || beatLabel("goalPlaceholder") }}</div>
      <div v-if="beat.studioNote" class="noteText">📝 {{ beat.studioNote }}</div>

      <div class="footerRow">
        <span class="metaText">{{ beat.sceneId }} · {{ beat.durationSec }}s</span>
        <div class="footerBtns nodrag nopan" @pointerdown.stop>
          <el-button size="small" text @click.stop="highlightUpstream">🔗 {{ beatLabel("lineage") }}</el-button>
          <el-button size="small" type="primary" plain @click.stop="openEdit">{{ beatLabel("note") }}</el-button>
        </div>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="editVisible" :title="`${beatLabel('studioNote')} · ${beat.shotId}`" width="500px" appendToBody>
    <div class="readOnlyHint">
      <template v-if="beat.paramsReadOnly">
        {{ beatLabel("readOnlyNative") }}
        <div v-if="cameraEdit && !cameraEdit.supported">{{ cameraEditReasonLabel(cameraEdit.reason ?? "", wb?.renderer) }}</div>
      </template>
      <template v-else>
        {{ beatLabel("offlineHint") }}
      </template>
    </div>
    <div class="formGrid">
      <label>{{ beatLabel("note") }}</label>
      <el-input v-model="form.note" type="textarea" :rows="3" maxlength="500" show-word-limit :placeholder="beatLabel('notePlaceholder')" />
      <label>{{ beatLabel("shotSize") }}</label>
      <el-select v-model="form.shotSize" :disabled="readOnly">
        <el-option v-for="s in ['wide', 'full', 'medium', 'ECU', 'CU', 'MCU', 'MS', 'MLS', 'WS', 'EWS', 'OTS', 'POV']" :key="s" :label="s" :value="s" />
      </el-select>
      <label>{{ beatLabel("cameraMove") }}</label>
      <el-input v-model="form.cameraMotion" :disabled="readOnly" />
      <label>{{ beatLabel("controlLevel") }}</label>
      <el-select v-model="form.controlLevel" :disabled="readOnly">
        <el-option v-for="lv in ['L1', 'L2', 'L3', 'L4']" :key="lv" :label="lv" :value="lv" />
      </el-select>
      <label>{{ beatLabel("cameraYaw") }}</label>
      <el-input-number v-model="form.cameraYawDeg" :min="-180" :max="180" :step="5" :disabled="readOnly" />
      <label>{{ beatLabel("duration") }}</label>
      <el-input-number v-model="form.durationSec" :min="0.5" :max="15" :step="0.5" :disabled="readOnly" />
      <label>{{ beatLabel("audioHandle") }}</label>
      <el-input-number v-model="form.audioHandleSec" :min="0" :max="5" :step="0.2" :disabled="readOnly" />
      <label>{{ beatLabel("goal") }}</label>
      <el-input v-model="form.goal" type="textarea" :rows="3" :disabled="readOnly" />
    </div>
    <template #footer>
      <el-button @click="editVisible = false">{{ beatLabel("cancel") }}</el-button>
      <el-button type="primary" :loading="busy" @click="savePatch">{{ readOnly ? beatLabel("saveNote") : beatLabel("save") }}</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="detailVisible" :title="`${wbTerm('details')} · ${beat.shotId}`" width="720px" appendToBody @close="detailVideoEl?.pause()">
    <div v-if="wb" class="wbDetail">
      <div class="wbTags">
        <el-tag v-if="wb.renderer" size="small" type="info">{{ rendererLabel(wb.renderer) }}</el-tag>
        <el-tag v-if="wb.controlLevel" size="small" type="info">{{ wb.controlLevel }}</el-tag>
        <el-tag v-if="wb.camera?.newTerm" size="small" type="warning">{{ wbTerm("newTerm") }}</el-tag>
        <el-tag v-if="issueCounts.error" size="small" type="danger">{{ severityLabel("error") }} {{ issueCounts.error }}</el-tag>
        <el-tag v-if="issueCounts.warn" size="small" type="warning">{{ severityLabel("warn") }} {{ issueCounts.warn }}</el-tag>
      </div>
      <div v-if="wbNotice" class="wbReason">{{ notRenderedLabel(wbNotice) }}</div>

      <section v-if="wb.video" class="wbSection">
        <h4>{{ wbTerm("segment") }} <small>{{ segmentCaption(wb.video) }}</small></h4>
        <video ref="detailVideo" :src="wb.video.url" controls preload="metadata" class="wbVideo" />
      </section>

      <section v-if="detailImages.length" class="wbImages">
        <figure v-for="img in detailImages" :key="img.key">
          <el-image :src="img.url" :previewSrcList="[img.url]" previewTeleported fit="contain" />
          <figcaption>{{ img.label }}</figcaption>
        </figure>
      </section>

      <section v-if="wb.camera" class="wbSection">
        <dl class="wbCamera">
          <dt>{{ wbTerm("cameraText") }}</dt>
          <dd>{{ [wb.camera.sourceMove, wb.camera.sourceMotion].filter(Boolean).join(" · ") || "—" }}</dd>
          <dt>{{ wbTerm("cameraPrimitives") }}</dt>
          <dd>{{ formatPrimitives(wb.camera.primitives) || "—" }}</dd>
          <template v-if="wb.camera.note">
            <dt>{{ wbTerm("note") }}</dt>
            <dd>{{ wb.camera.note }}</dd>
          </template>
          <template v-if="wb.camera.measuredText">
            <dt>{{ wbTerm("measured") }}</dt>
            <dd class="wbMeasured">{{ wb.camera.measuredText }}</dd>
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
              <strong>{{ issueLabel(issue.code) }}</strong>
              <code v-if="issueLabel(issue.code) !== issue.code">{{ issue.code }}</code>
              <span v-if="issue.entity" class="wbMuted">{{ issue.entity }}</span>
              <div v-if="issue.detail" class="wbIssueDetail">{{ issue.detail }}</div>
            </li>
          </ul>
        </div>
      </section>

      <section v-if="wb.autoCorrected?.length" class="wbSection">
        <h4>{{ wbTerm("autoCorrected") }}</h4>
        <ul>
          <li v-for="(fix, i) in wb.autoCorrected" :key="i">
            <code>{{ fix.action }}</code>
            <span v-if="fix.factor != null">×{{ fix.factor }}</span>
          </li>
        </ul>
      </section>

      <section v-if="wb.godview?.url" class="wbSection">
        <h4>{{ wbTerm("godview") }} <small>{{ wb.godview.location }}</small></h4>
        <el-image :src="wb.godview.url" :previewSrcList="[wb.godview.url]" previewTeleported fit="contain" class="wbGodview" />
      </section>
    </div>
  </el-dialog>

  <cameraDesk v-if="deskMounted && beat.projectId && beat.shotId" v-model="deskVisible" :projectId="beat.projectId" :shotId="beat.shotId" />
  <fixDialog
    v-if="fixMounted && beat.projectId && beat.shotId"
    v-model="fixVisible"
    :projectId="beat.projectId"
    :shotId="beat.shotId"
    :callId="wb?.callId ?? null"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, useTemplateRef, watch, watchEffect } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { IconCamera } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElImage, ElInput, ElInputNumber, ElMessage, ElMessageBox, ElOption, ElSelect, ElTag, ElTooltip } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, emitC2dRefresh } from "@toonflow/node-shared/c2dClient";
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
  notRenderedLabel,
  rendererLabel,
  resolveBeatMedia,
  sceneReviewStateLabel,
  segmentCaption,
  severityLabel,
  wbTerm,
  whiteboxNotice,
  type BeatMediaFields,
} from "@toonflow/node-shared/c2dWhitebox";
import { activeSceneReviewJob, startSceneReview, waitC2dJob, type SceneReviewJobResult } from "@toonflow/node-shared/c2dCameraEdit";
import { useVideoSegment } from "@toonflow/node-shared/useVideoSegment";
import { beatLabel } from "./beatLabels";
import cameraDesk from "./cameraDesk.vue";
import fixDialog from "./fixDialog.vue";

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

type ShotParams = {
  shotSize: string;
  cameraMotion: string;
  controlLevel: string;
  cameraYawDeg: number;
  durationSec: number;
  audioHandleSec: number;
  goal: string;
};

defineOptions({
  inheritAttrs: false,
  icon: IconCamera,
  handles: [
    { id: "assetIn", type: "target", dataType: "*", label: "02A 资产引用" },
    { id: "beatOut", type: "source", dataType: "*", label: "04 视频调用输入" },
  ] satisfies NodeHandle[],
});

const { id: currentNodeId, node, nodeProps, outputs } = useNode({ label: "02B 分镜卡" });
const flow = useVueFlow();
const localPatch = ref<Partial<BeatData>>({});
watch(() => (node.data as { c2d?: BeatData }).c2d, () => {
  localPatch.value = {};
});
const beat = computed<BeatData>(() => ({ ...((node.data as { c2d?: BeatData }).c2d ?? {}), ...localPatch.value }));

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
  return segmentCaption({ callId: m.callId, t0: m.segment?.t0 ?? 0, t1: m.segment?.t1 ?? 0, wholeFile: !m.segment, approx: m.approx });
});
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
const fixVisible = ref(false);
const fixMounted = ref(false);

function openDesk() {
  deskMounted.value = true;
  deskVisible.value = true;
}

function openFix() {
  fixMounted.value = true;
  fixVisible.value = true;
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

async function requestSceneReview() {
  const review = sceneReview.value;
  const projectId = beat.value.projectId;
  if (!review || !projectId || reviewing.value) return;
  try {
    await ElMessageBox.confirm(wbTerm("sceneReviewConfirm").replace("{scene}", review.sceneId), wbTerm("sceneReviewButton"), {
      confirmButtonText: "调用大模型复查",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  try {
    const { job } = await startSceneReview(projectId, review.sceneId);
    void followSceneReview(projectId, job.jobId);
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

const editVisible = ref(false);
const busy = ref(false);
const readOnly = computed(() => Boolean(beat.value.paramsReadOnly));
const form = reactive<ShotParams & { note: string }>({
  shotSize: "MS",
  cameraMotion: "static",
  controlLevel: "L2",
  cameraYawDeg: 0,
  durationSec: 4.0,
  audioHandleSec: 0.0,
  goal: "",
  note: "",
});
let opened: ShotParams & { note: string } = { ...form };

function openEdit() {
  form.shotSize = beat.value.shotSize || "MS";
  form.cameraMotion = beat.value.cameraMotion || "static";
  form.controlLevel = beat.value.controlLevel || "L2";
  form.cameraYawDeg = beat.value.cameraYawDeg ?? 0;
  form.durationSec = beat.value.durationSec ?? 4.0;
  form.audioHandleSec = beat.value.audioHandleSec ?? 0.0;
  form.goal = beat.value.goal || "";
  form.note = beat.value.studioNote || "";
  opened = { ...form };
  editVisible.value = true;
}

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
  ElMessage.info(beatLabel("focusedSources", { shot: beat.value.shotId ?? "", n: Math.max(0, matchedIds.length - 1) }));
}

async function savePatch() {
  if (!beat.value.projectId || !beat.value.shotId) return;
  // Send only what changed: native projects accept just the note, and unchanged values are no edit.
  const keys = (Object.keys(form) as (keyof typeof form)[]).filter(k => form[k] !== opened[k] && (k === "note" || !readOnly.value));
  if (!keys.length) {
    editVisible.value = false;
    return;
  }
  const patch = Object.fromEntries(keys.map(k => [k, form[k]]));
  busy.value = true;
  try {
    const res = await c2dPost<{ affectedCalls?: string[] }>("patchShot", {
      projectId: beat.value.projectId,
      shotId: beat.value.shotId,
      patch,
    });
    const { note, ...params } = patch as Partial<ShotParams> & { note?: string };
    localPatch.value = { ...localPatch.value, ...params, ...(note === undefined ? {} : { studioNote: note }) };
    const marked = res?.affectedCalls?.length ?? 0;
    ElMessage.success(marked ? beatLabel("savedMarked", { shot: beat.value.shotId, n: marked }) : beatLabel("saved", { shot: beat.value.shotId }));
    editVisible.value = false;
    emitC2dRefresh(beat.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : beatLabel("saveFailed"));
  } finally {
    busy.value = false;
  }
}

nodeTools.register({
  name: "patchBeat",
  description:
    "给此分镜写 Studio 批注（note，不触发重拍）。仅在 Offline 预览项目（paramsReadOnly=false）里还能改景别、运镜、机位 Yaw、时长、L-cut 手柄或控制级，改动只影响预览并把对应预览调用标成待重拍；原生项目这些参数只读，后端会拒绝。",
  parameters: z.strictObject({
    note: z.string().max(500).optional(),
    shotSize: z.string().optional(),
    cameraMotion: z.string().optional(),
    controlLevel: z.enum(["L1", "L2", "L3", "L4"]).optional(),
    cameraYawDeg: z.number().min(-360).max(360).optional(),
    durationSec: z.number().optional(),
    audioHandleSec: z.number().optional(),
    goal: z.string().optional(),
  }),
  async execute(patch) {
    if (!beat.value.projectId || !beat.value.shotId) throw new Error("缺少分镜上下文");
    const res = await c2dPost("patchShot", {
      projectId: beat.value.projectId,
      shotId: beat.value.shotId,
      patch,
    });
    const { note, ...params } = patch;
    localPatch.value = { ...localPatch.value, ...params, ...(note === undefined ? {} : { studioNote: note }) };
    emitC2dRefresh(beat.value.projectId);
    return res;
  },
});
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

.readOnlyHint {
  margin-bottom: 12px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.formGrid {
  display: grid;
  grid-template-columns: 165px 1fr;
  gap: 10px;
  align-items: center;
  font-size: 13px;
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
