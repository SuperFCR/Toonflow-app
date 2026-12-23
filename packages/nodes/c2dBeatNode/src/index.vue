<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected)" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" @click.stop="openAnimatic"><icon-player-play class="playIcon" :size="14" aria-hidden="true" />{{ beatLabel("animatic") }}</el-button>
      </div>
    </template>

    <div class="c2dBeatCard">
      <div v-if="picture.url" class="picture" :class="{ loaded: loadedUrl === picture.url, failed: failedUrl === picture.url }">
        <i class="uiSkeleton placeholder" aria-hidden="true" />
        <video
          v-if="picture.kind !== 'image'"
          ref="cardVideo"
          :key="picture.url"
          :src="picture.url"
          :controls="picture.kind === 'previs'"
          :muted="picture.kind === 'take'"
          preload="metadata"
          class="frame nodrag nopan"
          @pointerdown.stop
          @loadedmetadata="loadedUrl = picture.url"
          @error="failedUrl = picture.url" />
        <img v-else :key="picture.url" :src="picture.url" alt="" class="frame" @load="loadedUrl = picture.url" @error="failedUrl = picture.url" />
        <span v-if="picture.note" class="pictureNote">{{ picture.note }}</span>
      </div>

      <p class="action" :class="{ tall: !picture.url }"><span v-if="beat.sameLine" class="repeat">（同一句 {{ beat.sameLine.index }}/{{ beat.sameLine.total }}）</span>{{ title }}</p>
      <p v-if="dialogueText" class="dialogue">{{ dialogueText }}</p>
      <p class="facts" :title="beat.shotId">{{ facts }}</p>
      <c2dAssetChips :cardIds="beat.shownCardIds ?? beat.upstreamCardIds" :projectId="beat.projectId" />

      <div class="bottom">
        <uiFold :open="Boolean(problem || hint)">
          <div v-if="problem" ref="problemRow" class="problem nodrag nopan" :class="problem.state" @pointerdown.stop>
            <uiStateIcon :state="problem.state" />
            <p>{{ problem.text }}</p>
            <el-button v-if="problem.keep" size="small" text :loading="keeping" :disabled="runReadOnly" @click.stop="keepAsIs">{{ todoActionLabels.keep }}</el-button>
            <el-button v-else-if="problem.review" size="small" text :loading="reviewing" :disabled="reviewing || runReadOnly" @click.stop="requestSceneReview">
              {{ reviewing ? wbTerm("sceneReviewRunning") : wbTerm("sceneReviewButton") }}
            </el-button>
          </div>
          <p v-else-if="hint" class="hint" :class="hint.tone">{{ hint.text }}</p>
        </uiFold>

        <footer class="footer nodrag nopan" @pointerdown.stop>
          <el-button
            v-if="mainAction"
            class="uiInkButton"
            size="small"
            :loading="mainAction.key === 'board' ? boardOpening : mainAction.key === 'prepare' && preparing"
            :disabled="runReadOnly && mainAction.writes"
            @click.stop="mainAction.run">
            {{ mainAction.key === "prepare" && preparing ? wbTerm("cameraPrepareRunning") : mainAction.label }}
          </el-button>
          <el-dropdown trigger="click" placement="bottom-end" :showArrow="false" @command="(run: () => void) => run()">
            <el-button size="small" text>更多<icon-chevron-down :size="14" aria-hidden="true" /></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="item in moreActions" :key="item.key" :command="item.run" :disabled="runReadOnly && item.writes">{{ item.label }}</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </footer>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="detailVisible" :title="`${wbTerm('details')} · ${shotLabel(beat.shotId, beat.shotNo)}`" width="720px" appendToBody @close="detailVideoEl?.pause()">
    <section class="wbDetail story">
      <p>{{ title }}</p>
      <p v-for="(line, i) in beat.dialogue" :key="i">{{ spoken(line) }}</p>
      <dl class="wbCamera">
        <template v-for="row in storyRows" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.text }}</dd>
        </template>
      </dl>
    </section>
    <div v-if="wb" class="wbDetail">
      <div v-if="wb.camera?.newTerm || wbIssues.length" class="wbTags">
        <uiPill v-if="wb.camera?.newTerm" tone="warn" :text="wbTerm('newTerm')" />
        <uiPill v-if="issueCounts.error" tone="bad" :text="`${severityLabel('error')} ${issueCounts.error}`" />
        <uiPill v-if="issueCounts.warn" tone="warn" :text="`${severityLabel('warn')} ${issueCounts.warn}`" />
      </div>
      <p v-if="wbNotice" class="wbReason"><uiStateIcon state="warn" />{{ notRenderedLabel(wbNotice) }}</p>

      <section v-if="wb.video" class="wbSection">
        <h4>{{ wbTerm("segment") }} <small :title="wb.video.callId || ''">{{ segmentCaption({ ...wb.video, callId: segment?.segmentLabel || callLabel(wb.video.callId) }) }}</small></h4>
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
              <template v-if="cameraEdit?.keyframeCount"> · {{ beatLabel("keyframes", { n: cameraEdit.keyframeCount }) }}</template>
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

  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef, watch, watchEffect } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { IconCamera, IconChevronDown, IconPlayerPlay } from "@tabler/icons-vue";
import uiFold from "@code2verse/node-shared/uiFold";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { decideTodo, runTodoAction, todoActionLabels, type C2dTodoItem } from "@code2verse/node-shared/c2dTodo";
import { ElButton, ElDialog, ElDropdown, ElDropdownItem, ElDropdownMenu, ElImage, ElMessage } from "element-plus";
import { nodeSkeleton, useNode, type NodeHandle } from "@code2verse/nodes-scaffold/runtime";
import {
  c2dReadOnlyTip,
  emitC2dOpenCameraDesk,
  emitC2dOpenTrumanMap,
  emitC2dRefresh,
  emitC2dOpenRevise,
  toRelativeApiUrl,
  useC2dCanvasNav,
  useC2dRunState,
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
import { callLabel, enumLabel, hasChinese, rememberFilmNumbers, sceneLabel, shotLabel } from "@code2verse/node-shared/c2dLabels";
import { emitC2dTrumanMapChanged, loadTrumanMapStatus, readTrumanMapStatus, trumanMapLocationOfShot } from "@code2verse/node-shared/c2dTrumanMap";
import { useVideoSegment } from "@code2verse/node-shared/useVideoSegment";
import { beatLabel } from "./beatLabels";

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
  /** Place in the film, 1-based; missing on older sidecars, like the Chinese words below. */
  shotNo?: number;
  actionZh?: string;
  /** Set when neighbours share one script line, so their equal titles can be told apart. */
  sameLine?: { index: number; total: number } | null;
  dialogue?: { speaker: string; text: string }[];
  /** 02B's own instruction, in English. */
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
  /** The people, place and props in the picture, in the version this shot uses. */
  shownCardIds?: string[];
  todoItem?: C2dTodoItem | null;
};

// What the shot card reads from its segment's video card (sidecar graph calls04), which sits in the same row.
type SegmentData = {
  segmentLabel?: string;
  shotIds?: string[];
  referenceDetails?: { role?: string; path?: string; url?: string | null }[];
  takesCount?: number;
  selectedVideoUrl?: string | null;
  blocked?: { hard: boolean } | null;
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
const flow = useVueFlow();
const segment = computed(() => (flow.findNode(`c2d_rollout_${wb.value?.callId}`)?.data as { c2d?: SegmentData } | undefined)?.c2d);
watchEffect(() => rememberFilmNumbers(beat.value.projectId, [[beat.value.shotId, beat.value.shotNo]]));

const title = computed(() => beat.value.actionZh || beat.value.goal || "");
const spoken = (line: { speaker: string; text: string }) => (line.speaker ? `${line.speaker}：${line.text}` : line.text);
// A shot that only speaks already has its line as the title.
const dialogueText = computed(() => (beat.value.dialogue ?? []).filter(line => !title.value.includes(line.text)).map(spoken).join(" "));
const facts = computed(() => {
  const b = beat.value;
  return [
    b.shotSize && enumLabel("shotSize", b.shotSize),
    b.cameraMotion && enumLabel("cameraMove", b.cameraMotion),
    b.durationSec && `${b.durationSec} 秒`,
    textControlled.value && enumLabel("controlLevel", b.controlLevel || "L2"),
  ].filter(Boolean).join(" · ");
});
const storyRows = computed(() => {
  const b = beat.value;
  const track = b.masterAudioBinding;
  const motivation = b.transitionFromPrev?.cut_motivation;
  const carryover = b.emotionalCarryover?.trim();
  return [
    { label: "场景", text: sceneLabel(b.sceneId) },
    {
      label: "机位",
      text: [
        b.cameraPerspective && enumLabel("cameraAngle", b.cameraPerspective),
        b.secondaryMotion && enumLabel("cameraMove", b.secondaryMotion),
        b.cameraYawDeg && `转 ${b.cameraYawDeg}°`,
        b.onerTag && enumLabel("transition", b.onerTag),
      ].filter(Boolean).join(" · "),
    },
    { label: "接上一镜", text: [b.cutTransition && enumLabel("transition", b.cutTransition), hasChinese(motivation) && motivation].filter(Boolean).join(" · ") },
    { label: "情绪承接", text: hasChinese(carryover) ? carryover : "" },
    {
      label: "声音",
      text: [
        (b.audioHandleSec ?? 0) > 0 && `本镜声音多留 ${b.audioHandleSec} 秒，压在下一镜画面上`,
        b.masterAudioSync && beatLabel("beatLock"),
        track?.track_id && `${beatLabel("masterTrack")} ${track.audio_t0 ?? ""}–${track.audio_t1 ?? ""} 秒 ${track.lyric_excerpt ?? ""}`,
      ].filter(Boolean).join(" · "),
    },
    { label: "分镜原文", text: b.goal !== title.value ? b.goal : "" },
  ].filter(row => row.text);
});
// D7: while the project runs every write button is grey (the stage bar publishes the run state).
const { readOnly: runReadOnly } = useC2dRunState(() => beat.value.projectId);
const spendConfirm = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spendConfirm");

const wb = computed(() => beat.value.whitebox ?? null);
const wbIssues = computed(() => wb.value?.issues ?? []);
const issueCounts = computed(() => countIssues(wbIssues.value));
const wbNotice = computed(() => whiteboxNotice(wb.value));
// An empty issue list proves nothing unless Stage 03 checked this shot (not before Stage 03, on Studio preview, or for Blender L1/L2).
const geometryChecked = computed(() => geometryCheckRan(wb.value));
const media = computed(() => resolveBeatMedia(beat.value));
// Without previs the card shows what the segment opens on, or its take, and says so. A segment of several shots only
// lends a keyframe drawn for this shot (their files start with the shot id): its take could open on another shot.
const openingRoles = ["keyframe", "first_frame", "start_frame_anchor", "opening"];
const picture = computed<{ kind: "previs" | "take" | "image"; url: string; note?: string }>(() => {
  const m = media.value;
  if (m.kind === "video") return { kind: "previs", url: m.url };
  if (m.kind === "image") return { kind: "image", url: m.url };
  const seg = segment.value;
  const alone = seg?.shotIds?.length === 1;
  const own = `${beat.value.shotId?.toLowerCase()}_`;
  const opening = seg?.referenceDetails?.find(r => r.url && openingRoles.includes(r.role ?? "") && (alone || r.path?.split("/").pop()?.toLowerCase().startsWith(own)));
  if (opening) return { kind: "image", url: toRelativeApiUrl(opening.url) ?? "", note: "关键帧 · 非预演" };
  if (alone && seg?.takesCount && seg.selectedVideoUrl) return { kind: "take", url: toRelativeApiUrl(seg.selectedVideoUrl) ?? "", note: "已拍画面 · 非预演" };
  return { kind: "image", url: m.plateUrl ?? "", note: wbTerm("plate") };
});
const loadedUrl = ref("");
const failedUrl = ref("");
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
// L1/L2: the video follows the prompt, so the shot offers 「改提示词」 where others offer 「调机位」.
const textControlled = computed(() => !cameraEdit.value?.supported && /^L[12]$/.test(beat.value.controlLevel || "L2"));
const hint = computed<{ text: string; tone?: "ok" | "warn" } | null>(() => {
  const edit = cameraEdit.value;
  if (edit?.supported && edit.state !== "none") {
    const why = edit.state === "stale" && edit.staleReason ? `（${cameraStaleReasonLabel(edit.staleReason)}）` : "";
    return { text: cameraEditStateLabel(edit.state) + why, tone: edit.state === "applied" ? "ok" : "warn" };
  }
  if (edit?.reason && !edit.supported && !textControlled.value && edit.reason !== "no_stage03") return { text: cameraEditReasonLabel(edit.reason, wb.value?.renderer) };
  if (wbNotice.value && wbNotice.value !== "l1_l2") return { text: notRenderedLabel(wbNotice.value), tone: wbNotice.value === "no_stage03" ? undefined : "warn" };
  return runReadOnly.value && node.selected ? { text: c2dReadOnlyTip } : null;
});

// The one problem line: what the to-do list says about this shot, else the scene's review that waits for the user.
const keptFingerprint = ref("");
watch(beat, () => { keptFingerprint.value = ""; }); // fresh data says itself what is kept
const todoItem = computed(() => {
  const item = beat.value.todoItem;
  return item?.state === "open" && item.class !== "info" && item.fingerprint !== keptFingerprint.value ? item : null;
});
const problem = computed<{ state: "bad" | "warn" | "running"; text: string; keep?: boolean; review?: boolean } | null>(() => {
  const item = todoItem.value;
  if (item) return { state: item.class === "must" ? "bad" : "warn", text: item.reason, keep: item.actions.includes("keep") };
  const review = sceneReview.value;
  if (!review || !(review.pending || reviewing.value)) return null;
  const why = !review.canRequest && review.unavailableReason ? `：${review.unavailableReason}` : "";
  return { state: reviewing.value ? "running" : "warn", text: `${sceneLabel(review.sceneId)}预演${sceneReviewStateLabel(review.state)}${why}`, review: review.canRequest || reviewing.value };
});
const problemRowEl = useTemplateRef<HTMLElement>("problemRow");
const keeping = ref(false);
async function keepAsIs() {
  const item = todoItem.value;
  const projectId = beat.value.projectId;
  if (!item || !projectId || keeping.value) return;
  keeping.value = true;
  try {
    await decideTodo(projectId, item, "accept", problemRowEl.value);
    keptFingerprint.value = item.fingerprint;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  } finally {
    keeping.value = false;
    emitC2dRefresh(projectId);
  }
}

// One main button: what the problem asks for, else what changes this kind of shot. The rest waits under 「更多」.
type CardAction = { key: string; label: string; run: () => void; writes?: boolean };
const changeActions = computed<CardAction[]>(() => {
  const list: CardAction[] = [];
  const item = todoItem.value;
  const asked = item?.actions.find(action => action !== "keep" && action !== "locate");
  if (item && asked) list.push({ key: asked, label: todoActionLabels[asked], run: () => runTodoAction(beat.value.projectId ?? "", item, asked) });
  if (cameraEdit.value?.supported) list.push({ key: "board", label: list.length ? "3D 布局" : wbTerm("cameraDesk"), run: () => void openBoard() });
  else if (!textControlled.value && needsCameraPrepare(cameraEdit.value?.reason)) list.push({ key: "prepare", label: wbTerm("cameraPrepare"), run: () => void prepareCameraEdit(), writes: true });
  if (wb.value?.callId) {
    if (textControlled.value && !segment.value?.blocked?.hard) list.push({ key: "prompt", label: wbTerm("editPrompt"), run: () => openPrompt(wb.value?.callId), writes: true });
    if (asked !== "fix") list.push({ key: "revise", label: wbTerm("fixSegment"), run: () => openRevise("ask"), writes: true });
  }
  return list;
});
const mainAction = computed(() => changeActions.value[0]);
const moreActions = computed<CardAction[]>(() => [
  ...changeActions.value.slice(1),
  { key: "details", label: wbTerm("details"), run: () => { detailVisible.value = true; } },
  ...(cameraEdit.value?.supported && mainAction.value?.key !== "desk" ? [{ key: "deskAdvanced", label: wbTerm("cameraDeskTitle"), run: openDesk }] : []),
  ...(wb.value?.callId ? [{ key: "records", label: beatLabel("revisions"), run: () => openRevise("records") }] : []),
]);

// 「3D 运镜台」: the right pane's 「3D 预演」 tab opens this shot's desk.
function openDesk() {
  const { projectId, shotId } = beat.value;
  if (projectId && shotId) emitC2dOpenCameraDesk({ projectId, shotId });
}

// 「调机位」: the scene's layout board (TrumanMap) opens on this shot. The 「3D 预演」 tab prepares the board exactly as
// for a story frame's button and offers the write-back sheet when it closes. The location comes
// from a fresh trumanMapStatus (shared with the story frames), read only on click so a page of cards stays light.
const boardOpening = ref(false);
async function openBoard() {
  const { projectId, shotId } = beat.value;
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
    emitC2dOpenTrumanMap({ projectId, locationId: location.locationId, shotId });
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

function openRevise(startAt: "ask" | "records") {
  const { projectId, shotId } = beat.value;
  const callId = wb.value?.callId;
  if (projectId && callId) emitC2dOpenRevise({ projectId, callId, shotId, startAt });
}

// The canvas pans to the card and lights its lines (c2dCanvas only; elsewhere nav is null and nothing moves).
const jumpTo = (nodeId: string) => nav?.jumpTo(nodeId, { spotlight: true }) ?? false;

// The prompt editor belongs to the segment's video card, which may be in a collapsed section: the stage bar opens it.
function openPrompt(callId: string | null | undefined) {
  window.dispatchEvent(new CustomEvent("c2dLocateTarget", { detail: { projectId: beat.value.projectId, callId, openRollout: true } }));
}

// B13: after a hand-set camera apply the scene is 「待复审」; the gate does not review it, the user asks here (LLM).
const sceneReview = computed(() => wb.value?.sceneReview ?? null);
const reviewing = ref(false);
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

// The node keeps the height the server gave its row: everything but the picture has its own height, the picture takes what is left.
.c2dBeatCard {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  min-width: 0;
  height: 100%;
  box-sizing: border-box;
  overflow-wrap: anywhere;
  color: var(--uiMuted);
  font-size: 12px;
  line-height: 18px;

  > * { flex: none; }

  p { margin: 0; }

  .picture {
    position: relative;
    flex: 0 1 auto;
    aspect-ratio: 16 / 9;
    min-height: 72px;
    max-height: 240px;
    overflow: hidden;
    border-radius: max(4px, calc(var(--uiRadiusCard) - 8px));
    background: var(--uiShell);

    .placeholder,
    .frame {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transition: opacity var(--uiSlow) var(--uiEase);
    }

    .placeholder { border-radius: 0; }

    .frame {
      object-fit: contain;
      opacity: 0;
    }

    .pictureNote {
      position: absolute;
      inset-block-start: 6px;
      inset-inline-start: 6px;
      padding: 0 6px;
      border-radius: var(--uiRadiusPill);
      background: rgb(0 0 0 / 56%);
      color: rgb(255 255 255 / 92%);
      font-size: 11px;
      pointer-events: none;
    }

    &.loaded {
      .placeholder { opacity: 0; animation-play-state: paused; }
      .frame { opacity: 1; }
    }

    &.failed .placeholder { animation: none; }
  }

  .action,
  .dialogue {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 1;
  }

  .action {
    color: var(--uiInk);
    font-size: 14px;
    font-weight: 600;
    line-height: 20px;
    -webkit-line-clamp: 2;

    &.tall { -webkit-line-clamp: 6; }

    .repeat {
      color: var(--uiFaint);
      font-weight: 400;
    }
  }

  .dialogue { color: var(--el-text-color-regular); }

  .facts {
    font-family: var(--uiMono);
    font-variant-numeric: tabular-nums;
  }

  .bottom { margin-block-start: auto; }

  .hint {
    padding-block-end: 6px;

    &.ok { color: var(--uiOk); }
    &.warn { color: var(--uiWarn); }
  }

  .problem {
    --problemTone: var(--uiWarn);

    display: flex;
    align-items: center;
    gap: 8px;
    margin-block-end: 6px;
    padding: 6px 8px;
    border-radius: var(--uiRadiusPill);
    background: color-mix(in srgb, var(--problemTone) 10%, transparent);
    color: var(--uiInk);

    &.bad { --problemTone: var(--uiBad); }
    &.running { --problemTone: var(--uiLive); }

    p {
      flex: 1;
      min-width: 0;
    }

    .el-button {
      height: 24px;
      padding: 0 8px;
    }
  }

  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    .el-dropdown { margin-inline-start: auto; }
    .el-button svg { margin-inline-start: 2px; }
  }
}

.wbDetail.story {
  gap: 6px;
  margin-block-end: 16px;
  padding-block-end: 16px;
  border-block-end: 1px solid var(--uiLine);

  p {
    margin: 0;

    &:first-child {
      color: var(--uiInk);
      font-size: 14px;
      font-weight: 600;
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
