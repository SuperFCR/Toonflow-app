<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" text @click.stop="openTimelineDrawer()">剪辑台</el-button>
        <el-button size="small" text :loading="busy" :disabled="Boolean(writeBlock)" :title="writeBlock" @click.stop="triggerReassemble()">导出成片</el-button>
      </div>
    </template>

    <div class="c2dCutCard">
      <header class="summary">
        <uiPill :tone="qcTone" :text="qcPillText" />
        <span class="facts">
          <span v-if="cut.filmDurationSec != null" :title="lengthTitle">成片 <span class="num">{{ fmtSec(cut.filmDurationSec) }}</span> 秒</span>
          <span v-else title="按切点累加，没算自动对齐和声音交叠的微调">按切点累加 <span class="num">{{ cut.totalTimelineSec ?? 0 }}</span> 秒</span>
          <span v-if="cut.qc?.lufs != null" :class="{ warn: loudnessClipped }" :title="loudnessTitle">{{ loudnessClipped ? "音频削波" : "响度正常" }}</span>
          <span v-if="cut.qc?.avDeltaSec != null" :class="{ warn: !avSynced }" :title="`音画时长差 ${cut.qc.avDeltaSec} 秒`">{{ avSynced ? "音画同步 ✓" : "音画不同步" }}</span>
        </span>
      </header>
      <div v-if="cut.baselineUnknown" class="baselineBanner" role="alert">
        {{ BASELINE_UNKNOWN_TEXT }}
        <details v-if="cut.baselineError" class="nodrag nopan"><summary>技术详情</summary>{{ cut.baselineError }}</details>
      </div>
      <div v-if="cut.qc?.checks?.length" class="qcChecks">
        <span v-for="ck in cut.qc.checks" :key="ck.key" :class="ck.status" :title="checkTitle(ck)">{{ checkLabel(ck) }} {{ checkStatusText(ck) }}</span>
      </div>

      <div v-if="cut.qc?.issues?.length" class="qcIssues" role="alert">
        <div
          v-for="(issue, idx) in cut.qc.issues"
          :key="idx"
          class="nodrag nopan"
          :class="{ clamped: !qcExpanded }"
          :title="qcExpanded ? '点击收起' : '点击展开全文'"
          @click.stop="qcExpanded = !qcExpanded">
          <el-button v-if="issueClip(issue)" size="small" link type="primary" :title="issueClip(issue)!.callId" @click.stop="highlightClip(issueClip(issue)!)">定位{{ clipNameOf(issueClip(issue)!.callId) }}</el-button>
          <span :title="issueRaw(issue)">{{ issueText(issue) }}</span>
        </div>
      </div>
      <details v-if="cut.qc?.reworkRecommendations?.length" class="nodrag nopan">
        <summary>返修建议</summary>
        <div v-for="(rec, idx) in cut.qc.reworkRecommendations" :key="`rw-${idx}`" :title="reworkTitle(rec)">{{ reworkText(rec, cut.clips ?? []) }}</div>
      </details>
      <a v-if="cut.qc?.contactSheetUrl" :href="cut.qc.contactSheetUrl" target="_blank" rel="noopener">查看审片抽帧图</a>
      <div v-if="cut.qc?.audioCheckUrl" class="qcAudio">
        <span>终审时听的成片音频</span>
        <audio :src="cut.qc.audioCheckUrl" controls preload="none" />
      </div>
      <div v-if="cut.pendingPostAudioCues?.length" class="pendingCues" role="alert">待补配乐 <span class="num">{{ cut.pendingPostAudioCues.length }}</span> 项</div>
      <details v-if="cut.postAudioCues?.length" class="nodrag nopan">
        <summary>后期配乐时间点</summary>
        <div v-for="(cue, idx) in cut.postAudioCues" :key="`cue-${idx}`" :title="postAudioCueTitle(cue)">{{ postAudioCueText(cue, idx) }}</div>
      </details>
      <el-button v-if="cut.cleanMp4Url" size="small" round class="cleanToggle nodrag nopan" @click="previewClean = !previewClean">
        <transition name="uiSwap" mode="out-in"><span :key="String(previewClean)">{{ previewClean ? "返回成片" : "对照无配乐版" }}</span></transition>
      </el-button>
      <transition name="uiSwap" mode="out-in">
        <video
          v-if="previewMp4Url"
          :key="previewMp4Url"
          :src="previewMp4Url"
          controls
          preload="metadata"
          class="finalVideo nodrag nopan"
          @pointerdown.stop />
        <div v-else class="emptyFinal" :title="selectedHandoffCount ? reviewHandoffLabel('stage05', 'zh') : undefined">
          <span>已选片段 <span class="num">{{ cut.readyClipsCount ?? 0 }} / {{ cut.totalClipsCount ?? 0 }}</span>（{{ selectedOfflineCount ? `其中旧版示意内容 ${selectedOfflineCount} 段，` : "" }}未过审 {{ selectedUnreviewedCount }} 段{{ selectedHandoffCount ? `，交 05 场剪 ${selectedHandoffCount} 段` : "" }}）· 打开剪辑台可微调切点，再导出成片</span>
        </div>
      </transition>

      <div class="multiTrackMini" aria-label="成片时间轴缩略">
        <div class="trackRowMini">
          <span class="trackTag">画面</span>
          <div class="trackLane">
            <div
              v-for="cl in (cut.clips ?? [])"
              :key="cl.callId"
              class="clipTick nodrag nopan"
              role="button"
              tabindex="0"
              @click.stop="highlightClip(cl)"
              @keydown.enter="highlightClip(cl)"
              :class="{ ready: Boolean(cl.videoRel || cl.exportOffListFile), lcut: tickMode(cl) === 'l_cut', jcut: tickMode(cl) === 'j_cut', regen: cl.flaggedForRegen }"
              :style="{ flexGrow: Math.max(1, tickLength(cl)) }"
              :title="tickTitle(cl)" />
          </div>
        </div>
        <div class="trackRowMini">
          <span class="trackTag">环境声</span>
          <div class="trackBar">{{ cut.tracks?.roomToneUrl ? "连续的环境底噪" : "没有环境底噪" }}</div>
          <span class="trackTag">字幕</span>
          <div class="trackBar">{{ subtitleStatusText }}</div>
        </div>
        <div v-if="cut.tracks?.masterTrackUrl || cut.tracks?.masterTrackTitle" class="trackRowMini">
          <span class="trackTag">歌曲</span>
          <div class="trackBar">{{ cut.tracks?.masterTrackTitle || "歌曲母带（画面跟着歌曲节拍）" }}</div>
        </div>
      </div>

      <div v-if="cut.versions?.length" class="verStrip nodrag nopan" @pointerdown.stop>
        <el-button
          v-for="ver in cut.versions"
          :key="ver.name"
          size="small"
          round
          :class="{ current: isVerSelected(ver) }"
          :aria-pressed="isVerSelected(ver)"
          :title="ver.sizeMb != null ? `文件大小 ${ver.sizeMb} MB` : ''"
          @click.stop="selectedVerUrl = ver.mediaUrl || null">
          {{ versionLabel(ver) }}
        </el-button>
      </div>

      <div class="actionBar nodrag nopan" @pointerdown.stop>
        <el-button size="small" round @click.stop="openTimelineDrawer()">剪辑台</el-button>
        <el-button size="small" class="uiInkButton" :loading="busy" :disabled="Boolean(writeBlock)" :title="writeBlock" @click.stop="triggerReassemble()">导出成片</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="drawerVisible" class="cutDeskDialog" title="剪辑台 · 调整切点后导出成片" width="min(1320px, 96vw)" top="3vh" appendToBody destroyOnClose>
    <div class="timelineWorkbench">
      <div v-if="readOnly" class="readOnlyBar">{{ c2dReadOnlyTip }}：现在只能看，不能改切点、换生成版本或导出</div>
      <div v-else-if="cut.baselineUnknown" class="readOnlyBar">
        {{ BASELINE_UNKNOWN_TEXT }}
        <details v-if="cut.baselineError"><summary>技术详情</summary>{{ cut.baselineError }}</details>
      </div>
      <CutDesk :cut="cut" :clips="editableClips" :busy="busy" :readOnly="readOnly" :focus="deskFocus"
        @switchTake="switchClipTake" @locate="highlightClip" @revise="openRevise" />

      <div class="audioTracksGrid">
        <div class="audioBusCard">
          <strong>声音和字幕按剪辑决策表</strong>
          <small>导出时声音（跟歌曲节拍对齐、声音延后切或提前进{{ hasAudioWindows ? "、片段里的静音和降音量" : "" }}）和字幕都按剪辑决策表处理；这里只改切点（在上方调整）{{ hasAudioWindows ? "，静音和降音量的位置在片段原片条上标出，只能看" : "，不调音量" }}。导出后需要重新终审。</small>
          <audio v-if="cut.tracks?.roomToneUrl" :src="toRelativeApiUrl(cut.tracks.roomToneUrl) ?? cut.tracks.roomToneUrl" controls preload="none" class="busAudio" />
          <div v-for="track in cut.tracks?.masterTracks || []" :key="track.trackId"><span>{{ track.title }}</span><audio v-if="track.mediaUrl" :src="toRelativeApiUrl(track.mediaUrl) ?? track.mediaUrl" controls preload="none" class="busAudio" /></div>
        </div>
      </div>
    </div>
    <template #footer>
      <el-button text @click="drawerVisible = false">关闭</el-button>
      <el-button round :loading="busy" :disabled="Boolean(writeBlock)" :title="writeBlock" @click="saveTimelineOnly">仅保存切点</el-button>
      <el-button class="uiInkButton" :loading="busy" :disabled="Boolean(writeBlock)" :title="writeBlock" @click="saveAndReassemble">保存切点并导出成片</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from "vue";
import { IconScissors } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElMessage, ElMessageBox } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@code2verse/nodes-scaffold/runtime";
import {
  c2dPost, c2dReadOnlyTip, emitC2dOpenRevise, emitC2dRefresh, isProjectRunningError, toRelativeApiUrl, useC2dCanvasNav, useC2dRunState,
} from "@code2verse/node-shared/c2dClient";
import { reviewHandoffLabel, takeLabel } from "@code2verse/node-shared/c2dLabels";
import uiPill from "@code2verse/node-shared/uiPill";
import CutDesk from "./CutDesk.vue";
import {
  checkLabel, checkStatusText, checkTitle, clipName, fmtSec, issueClip as issueClipIn, issueRaw, issueText as issueTextIn,
  postAudioCueText, postAudioCueTitle, qcPendingText, regenText, reworkText, reworkTitle, transitionText, versionLabel,
  type FinalCutData, type FinalVersion, type QcIssue, type TimelineClip,
} from "./cutModel";

defineOptions({
  inheritAttrs: false,
  icon: IconScissors,
  handles: [
    { id: "takesIn", type: "target", dataType: "*", label: "来自视频卡" },
    { id: "cutOut", type: "source", dataType: "*", label: "成片" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps, outputs } = useNode({ label: "剪辑卡" });
const cut = computed<FinalCutData>(() => ((node.data as { c2d?: FinalCutData }).c2d ?? {}));
const selectedVerUrl = ref<string | null>(null);
const previewClean = ref(false);
// Final-review text can be a long paragraph; show 3 lines until clicked.
const qcExpanded = ref(false);
const nav = useC2dCanvasNav();
// Card rows: a QC issue that names a call gets a "定位 <call>" button.
const issueClip = (issue: QcIssue) => issueClipIn(issue, cut.value.clips ?? []);
const issueText = (issue: QcIssue) => issueTextIn(issue, cut.value.clips ?? []);
// 「第 N 段」 in film order; the raw call id only goes into tooltips.
const clipNameOf = (callId: string | null | undefined) => clipName(callId, cut.value.clips ?? []);
const lengthTitle = computed(() => {
  const req = cut.value.totalTimelineSec;
  return `成片报告里记录的时长。按切点累加是 ${req ?? "?"} 秒（没算自动对齐和声音交叠的微调）`;
});
// What the card says when the current film's report cannot be read (the sidecar refuses save and export then).
const BASELINE_UNKNOWN_TEXT = "成片报告读取失败，无法确认当前导出基线；为防止误覆盖切点，暂禁用保存与导出，请重新导出成片";
// Same limit as the film's technical check (画面和声音的长度差超过 0.1 秒算对不上).
const avSynced = computed(() => Math.abs(cut.value.qc?.avDeltaSec ?? 0) <= 0.1);
const loudnessClipped = computed(() => {
  const coded = (list: unknown[] | undefined) => (list ?? []).some(i => typeof i === "string" && i.startsWith("true_peak_clipping"));
  return coded(cut.value.qc?.issues) || (cut.value.qc?.checks ?? []).some(ck => coded(ck.issues));
});
const loudnessTitle = computed(() => {
  const peak = (cut.value.qc?.checks ?? []).find(ck => ck.truePeakDbfs != null)?.truePeakDbfs;
  return [`整体响度 ${cut.value.qc?.lufs} LUFS`, peak != null ? `真峰值 ${peak} dBFS` : ""].filter(Boolean).join(" · ");
});
// L/J marks: what the film did when there is a film, else 02B's plan.
const clipIndex = computed(() => new Map((cut.value.clips ?? []).map((c, i) => [c.callId, i])));
function neighbour(cl: TimelineClip, step: number) {
  const i = clipIndex.value.get(cl.callId);
  return i == null ? null : (cut.value.clips ?? [])[i + step] ?? null;
}
// Marks sit on the clip a join leads into, with or without a film.
function tickMode(cl: TimelineClip) {
  if (cl.inFilm) return cl.appliedTransition?.mode ?? null;
  return (neighbour(cl, -1)?.audioHandleSec ?? 0) > 0 ? "l_cut" : null;
}
function tickLength(cl: TimelineClip) {
  if (cl.filmStartSec != null && cl.filmEndSec != null) return cl.filmEndSec - cl.filmStartSec;
  return cl.durationSec || 2;
}
function tickTitle(cl: TimelineClip) {
  if (cl.inFilm) {
    const pos = cl.filmStartSec != null ? ` · 成片 ${fmtSec(cl.filmStartSec)}–${fmtSec(cl.filmEndSec)} 秒` : "";
    const join = cl.appliedTransition?.mode === "opening" ? "片头" : `接上一段：${transitionText(cl) || "?"}`;
    return `${clipNameOf(cl.callId)}${pos} · ${join}${cl.flaggedForRegen ? ` · ${regenText(cl)}` : ""}`;
  }
  const prev = neighbour(cl, -1);
  return `${clipNameOf(cl.callId)}（${cl.durationSec ?? 4} 秒${prev?.audioHandleSec ? ` · 计划从${clipNameOf(prev.callId)}接进来，声音延后 ${prev.audioHandleSec} 秒切` : ""}）${cl.flaggedForRegen ? ` · ${regenText(cl)}` : ""}`;
}
// The story canvas pans to the segment's video card and lights its upstream and downstream lines.
function highlightClip(clip: TimelineClip) {
  if (!nav?.jumpTo(`c2d_rollout_${clip.callId}`, { spotlight: true })) ElMessage.info(`画布上找不到${clipNameOf(clip.callId)}的视频卡`);
}
watch(() => cut.value.finalMp4Url, () => {
  selectedVerUrl.value = null;
});
const previewMp4Url = computed(() => toRelativeApiUrl((previewClean.value ? cut.value.cleanMp4Url : selectedVerUrl.value ?? cut.value.finalMp4Url) ?? null));

watchEffect(() => {
  const st = typeof node.style === "object" && node.style ? (node.style as Record<string, unknown>) : {};
  if (!st.width) node.style = { ...st, width: "376px" };
});

watchEffect(() => {
  const nextVal = JSON.stringify({
    projectId: cut.value.projectId,
    hasFinalMp4: cut.value.hasFinalMp4,
    readyClipsCount: cut.value.readyClipsCount ?? 0,
    totalTimelineSec: cut.value.totalTimelineSec ?? 0,
  });
  if (outputs.value.cutOut?.value !== nextVal) {
    outputs.value = { ...outputs.value, cutOut: { dataType: "STRING", value: nextVal } };
  }
});

// "Selected" is not "ready": say how many selected clips are offline placeholders or not passed review.
const selectedOfflineCount = computed(() => (cut.value.clips ?? []).filter(c => c.videoRel && c.selectedExecutionMode === "dry_preview").length);
// A take 04 handed to 05's scene editor is in its normal flow, not unreviewed.
const selectedHandoffCount = computed(() => (cut.value.clips ?? []).filter(c => c.videoRel && c.selectedExecutionMode !== "dry_preview"
  && c.selectedReviewHandoff === "stage05").length);
const selectedUnreviewedCount = computed(() => (cut.value.clips ?? []).filter(c => c.videoRel && c.selectedExecutionMode !== "dry_preview"
  && c.selectedReviewHandoff !== "stage05" && String(c.selectedReviewStatus || "").toLowerCase() !== "passed").length);
const hasAudioWindows = computed(() => (cut.value.clips ?? []).some(c => c.clipEdits?.audioWindows.length));

// The subtitle track only reports what the film actually has; there is no switch (none was ever wired,
// and burning subtitles is decided by the final-cut settings, not by Studio).
const subtitleStatusText = computed(() => {
  if (cut.value.assemblyMode !== "native" || cut.value.qc?.previewOnly) return "旧版示意成片，没有字幕";
  if (!cut.value.hasFinalMp4) return "尚未导出";
  const on = cut.value.tracks?.subtitlesEnabled;
  return on === true ? "成片有字幕" : on === false ? "成片无字幕" : "字幕状态未知";
});

// A dry stitch of placeholder takes has a film but no QC verdict: never show it as passed.
const qcTone = computed(() => {
  if (cut.value.qc?.status === "not_applicable") return "plain";
  if (cut.value.qc?.ok === false) return "bad";
  if (cut.value.qc?.ok === true) return "ok";
  return cut.value.hasFinalMp4 ? "warn" : "plain";
});
const qcTagText = computed(() => {
  if (cut.value.qc?.status === "not_applicable") return "旧版示意成片 · 没有质检";
  if (cut.value.qc?.ok === false) return "⚠ 质检未通过";
  if (cut.value.qc?.ok === true) return "✓ 质检通过";
  // No verdict: one line that never says 「待质检」 next to a check that passed.
  return cut.value.hasFinalMp4 ? qcPendingText(cut.value.qc?.checks) : "⏳ 尚未导出";
});
// The pill draws its own state mark, so the leading symbol of the text is left out there.
const qcPillText = computed(() => qcTagText.value.replace(/^[⚠✓⏳]\s*/u, ""));

function isVerSelected(ver: FinalVersion) {
  if (selectedVerUrl.value) return selectedVerUrl.value === ver.mediaUrl;
  return Boolean(ver.isCurrentFinal);
}

const drawerVisible = ref(false);
const busy = ref(false);
// D7: read-only while the project runs (the sidecar answers 423 project_running to every write).
const { readOnly } = useC2dRunState(() => cut.value.projectId);
// Why saving trims / exporting is off right now ("" = allowed): the run lock, or an unreadable film report.
const writeBlock = computed(() => readOnly.value ? c2dReadOnlyTip
  : cut.value.baselineUnknown ? BASELINE_UNKNOWN_TEXT : "");
function opError(err: unknown, fallback: string) {
  return isProjectRunningError(err) ? c2dReadOnlyTip : err instanceof Error ? err.message : fallback;
}
// The desk edits a copy of the clips; `deskBase` is what that copy started from.
const editableClips = ref<TimelineClip[]>([]);
let deskBase = new Map<string, TimelineClip>();
// Which clip the desk should select (a new object each time, so asking twice for one clip still works).
const deskFocus = ref<{ callId: string } | null>(null);
// 「哪里不满意」 closed the desk with unsaved in/out: the next opening keeps them instead of starting over.
let keepDeskEdits = false;

const takeOf = (c: TimelineClip) => c.selectedTakeId ?? c.videoRel ?? c.exportOffListFile ?? null;
const movedFrom = (c: TimelineClip, base: TimelineClip) => c.inSec !== base.inSec || c.outSec !== base.outSec;

// Take the clips as compiled now and keep, side by side, only the in/out points the user moved: an untouched side
// follows the new facts (a swap or an undo can move it; 05 may extend a cut on another take). In/out moved on a
// take the export no longer uses are dropped (a cut chosen on one take never carries over to another, as on the
// server). A moved out-point on a clip that is now outLocked (its take is short of the plan and its real length is
// unknown) is dropped too, and so are all edits on a clip now bound to the song master (masterLocked): they could
// neither be saved nor moved back. Returns which clips kept edits and which lost them.
function mergeDesk(clips: TimelineClip[]) {
  const mine = new Map(editableClips.value.map(c => [c.callId, c]));
  const kept: string[] = [];
  const dropped: string[] = [];
  const outDropped: string[] = [];
  const masterDropped: string[] = [];
  editableClips.value = clips.map((c) => {
    const edited = mine.get(c.callId);
    const base = deskBase.get(c.callId);
    if (!edited || !base || !movedFrom(edited, base)) return { ...c };
    if (takeOf(base) !== takeOf(c)) {
      dropped.push(c.callId);
      return { ...c };
    }
    if (c.masterLocked) {
      masterDropped.push(c.callId);
      return { ...c };
    }
    const inMoved = edited.inSec !== base.inSec;
    const outMoved = edited.outSec !== base.outSec;
    const keepOut = outMoved && !c.outLocked;
    if (outMoved && !keepOut) outDropped.push(c.callId);
    if (!inMoved && !keepOut) return { ...c };
    kept.push(c.callId);
    return { ...c, inSec: inMoved ? edited.inSec : c.inSec, outSec: keepOut ? edited.outSec : c.outSec };
  });
  deskBase = new Map(clips.map(c => [c.callId, c]));
  return { kept, dropped, outDropped, masterDropped };
}

const clipNames = (ids: string[]) => ids.map(id => clipNameOf(id)).join("、");

function droppedNote(dropped: string[], outDropped: string[] = [], masterDropped: string[] = []) {
  return [
    dropped.length ? `${clipNames(dropped)}换了生成版本，之前那一条上没保存的切点已放弃` : "",
    outDropped.length ? `${clipNames(outDropped)}用的那一条比计划短、实际长度未知，出点由自动剪辑决定，没保存的出点改动已放弃` : "",
    masterDropped.length ? `${clipNames(masterDropped)}现在跟歌曲对齐，不能改切点，没保存的切点改动已放弃` : "",
  ].filter(Boolean).join("；");
}

function openTimelineDrawer(callId?: string) {
  const clips = cut.value.clips ?? [];
  if (keepDeskEdits && editableClips.value.length) {
    const { kept, dropped, outDropped, masterDropped } = mergeDesk(clips);
    if (dropped.length || outDropped.length || masterDropped.length) {
      // A clip whose moved out was dropped can still keep its moved in-point: say which part survived.
      const inOnly = kept.filter(id => outDropped.includes(id));
      const whole = kept.filter(id => !outDropped.includes(id));
      ElMessage.warning([
        droppedNote(dropped, outDropped, masterDropped),
        inOnly.length ? `${clipNames(inOnly)}的入点改动保留着` : "",
        whole.length ? `${clipNames(whole)}的改动保留着` : "",
      ].filter(Boolean).join("；"));
    } else if (kept.length) ElMessage.info(`剪辑台保留了你还没保存的切点改动（${clipNames(kept)}）`);
  } else {
    editableClips.value = clips.map(c => ({ ...c }));
    deskBase = new Map(clips.map(c => [c.callId, c]));
  }
  keepDeskEdits = false;
  deskFocus.value = callId ? { callId } : null;
  drawerVisible.value = true;
}

// A swap, an undo or a finished export recompiles the graph while the desk is open.
watch(() => cut.value.clips, (clips) => {
  if (!drawerVisible.value) return;
  const { dropped, outDropped, masterDropped } = mergeDesk(clips ?? []);
  if (dropped.length || outDropped.length || masterDropped.length) {
    ElMessage.warning(droppedNote(dropped, outDropped, masterDropped));
  }
});

// Another card asks for the desk: on one segment (the revise dialog's trim, a scene note), or the whole desk.
function onOpenCutPanel(ev: Event) {
  const detail = (ev as CustomEvent<{ projectId?: string; callId?: string }>).detail;
  if (!detail || detail.projectId !== cut.value.projectId) return;
  if (!drawerVisible.value) openTimelineDrawer(detail.callId);
  else if (detail.callId) deskFocus.value = { callId: detail.callId };
}
onMounted(() => window.addEventListener("c2dOpenCutPanel", onOpenCutPanel));
onBeforeUnmount(() => window.removeEventListener("c2dOpenCutPanel", onOpenCutPanel));

// 「哪里不满意」 on a segment: the stage bar routes it to the segment's first shot card, which opens the dialog.
function openRevise(callId: string) {
  if (!cut.value.projectId) return;
  keepDeskEdits = changedClips().length > 0;
  drawerVisible.value = false;
  emitC2dOpenRevise({ projectId: cut.value.projectId, callId, source: "cut_panel" });
}

async function switchClipTake(callId: string, takeId: string) {
  if (!cut.value.projectId || !takeId || readOnly.value) return;
  busy.value = true;
  try {
    await c2dPost("selectTake", { projectId: cut.value.projectId, callId, takeId });
    const row = editableClips.value.find(c => c.callId === callId);
    const base = deskBase.get(callId);
    // In/out chosen on the old take do not carry over; the refresh brings the new take's cut and limit.
    const reset = !!(row && base && movedFrom(row, base));
    if (row && base) Object.assign(row, { inSec: base.inSec, outSec: base.outSec });
    if (row) row.selectedTakeId = takeId;
    const take = row?.takes?.find(t => t.takeId === takeId);
    const takeName = (take ? takeLabel(take.label) || takeLabel(take.takeId) : takeLabel(takeId)) || "另一条";
    ElMessage.success(`${clipNameOf(callId)}已换成${takeName}${reset ? "；之前那一条上没保存的切点已放弃" : ""}`);
    emitC2dRefresh(cut.value.projectId);
  } catch (err) {
    ElMessage.error(opError(err, "换生成版本失败"));
  } finally {
    busy.value = false;
  }
}

// A moved out-point is held to the graph's maxDurationSec, the same limit the save checks; an untouched one stays
// (it may sit above the limit when the EDL asks more than a short take has).
function validateClips(): boolean {
  const shown = new Map((cut.value.clips ?? []).map(c => [c.callId, c]));
  for (const cl of editableClips.value) {
    if (!Number.isFinite(cl.inSec) || !Number.isFinite(cl.outSec) || cl.inSec < 0 || cl.outSec <= cl.inSec) {
      ElMessage.warning(`${clipNameOf(cl.callId)}：入点要早于出点，而且不能小于 0`);
      return false;
    }
    const inMoved = shown.get(cl.callId)?.inSec !== cl.inSec;
    const outMoved = shown.get(cl.callId)?.outSec !== cl.outSec;
    if ((inMoved || outMoved) && cl.masterLocked) {
      ElMessage.warning(`${clipNameOf(cl.callId)}跟歌曲对齐，不能改切点`);
      return false;
    }
    if (outMoved && cl.outLocked) {
      ElMessage.warning(`${clipNameOf(cl.callId)}用的这一条比计划短，旧成片报告里没有它的实际长度，手动出点可能超过它；出点由自动剪辑决定，可以只改入点`);
      return false;
    }
    const maxS = cl.maxDurationSec || 15;
    if (outMoved && cl.outSec > maxS + 1e-6) {
      ElMessage.warning(cl.sourceUsableSec != null
        ? `${clipNameOf(cl.callId)}的出点最多到 ${maxS} 秒（这一条在成片里能用的长度）`
        : `${clipNameOf(cl.callId)}的出点暂时最多到 ${maxS} 秒（计划时长）：这一条的实际长度还不知道（没用它导出过，或声音来自另一个文件）`);
      return false;
    }
  }
  return true;
}

// Only clips the user actually moved are sent: untouched clips keep following the EDL
// (speech-tail guard and automatic trims stay active instead of being frozen as overrides).
// Only in/out are sent: the audio follows the edit decision plan (the sidecar refuses mute and gains).
function changedClips() {
  const shown = new Map((cut.value.clips ?? []).map(c => [c.callId, c]));
  return editableClips.value
    .filter((cl) => {
      const orig = shown.get(cl.callId);
      return !orig || orig.inSec !== cl.inSec || orig.outSec !== cl.outSec;
    })
    .map(cl => ({ callId: cl.callId, inSec: cl.inSec, outSec: cl.outSec }));
}

async function saveTimelineOnly(): Promise<string[] | null> {
  if (!cut.value.projectId || writeBlock.value) return null;
  if (!validateClips()) return null;
  const clips = changedClips();
  if (!clips.length) {
    // Nothing to send: a save would only rewrite the file and block undoing the last recorded export.
    ElMessage.info("切点没有改动；未改动的片段继续跟随剪辑决策表");
    return [];
  }
  busy.value = true;
  try {
    const res = await c2dPost<{ changedClips?: string[]; notice?: string }>("editTimeline", {
      projectId: cut.value.projectId,
      clips,
    });
    const changed = res?.changedClips ?? [];
    const saved = changed.length ? `已保存 ${changed.length} 个改动过的切点` : "切点没有改动；未改动的片段继续跟随剪辑决策表";
    // Stage 05 still adjusts a saved window at export (e.g. moves the in past a reviewed bad head): say so.
    if (res?.notice) ElMessage.warning({ message: `${saved}。${res.notice}`, duration: 8000 });
    else ElMessage.success(saved);
    emitC2dRefresh(cut.value.projectId);
    return changed;
  } catch (err) {
    ElMessage.error(opError(err, "保存切点失败"));
    return null;
  } finally {
    busy.value = false;
  }
}

// Re-assembly replaces renders/final.mp4, so it always asks first (UI button and assistant tool alike).
// When the assistant asks, the dialog is tied to the tool call: if the call is aborted or times out the
// dialog closes and a late click can no longer start a re-assembly.
async function confirmReassemble(signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return false;
  const message = "将按当前成片用到的生成版本和切点重新导出，并替换当前成片；只叠加你在成片之后改过的选片和切点。不调用大模型、不重新剪辑；配乐只复用已绑定的音频，不生成新配乐，也不消耗额度。导出后需要重新终审；这次导出会记进「返修记录」，可以免费退回。";
  let onAbort = () => {};
  const aborted = new Promise<false>(resolve => {
    onAbort = () => { ElMessageBox.close(); resolve(false); };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
  try {
    const answered = ElMessageBox.confirm(message, "确认导出成片（会替换当前成片）", {
      confirmButtonText: "导出",
      cancelButtonText: "取消",
      type: "warning",
      distinguishCancelAndClose: true,
    }).then(() => !signal?.aborted, () => false);
    return await Promise.race([answered, aborted]);
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

// Every export from this card is recorded as an "edit" revision (undo from the revision list). The export and
// its undo cover everything changed since the last export (earlier saved trims and take swaps too), so a segment
// is named only when it is the only one that differs from the current film.
function reassembleBody(changed: string[] = []) {
  const clips = cut.value.clips ?? [];
  const differs = new Set([
    ...clips.filter(c => c.trimSource === "studio" || c.exportChangesTake).map(c => c.callId),
    ...changed,
  ]);
  // No film yet, or segments the export adds to it: the export builds the film, not one segment.
  const wholeFilm = !cut.value.hasFinalMp4 || clips.some(c => (c.videoRel || c.exportOffListFile) && !c.inFilm);
  const one = !wholeFilm && differs.size === 1 ? [...differs][0] : null;
  return {
    projectId: cut.value.projectId,
    revision: { category: "edit", source: "cut_panel", ...(one ? { callId: one } : {}) },
  };
}

// `afterSave`: the trims were just saved; the save itself held the run lock for a moment, so a read-only flag seen
// meanwhile is not a reason to skip the confirmed export (the sidecar answers 423 if the project really runs).
async function triggerReassemble(skipConfirm = false, changed: string[] = [], afterSave = false) {
  if (!cut.value.projectId) return false;
  if (writeBlock.value && !afterSave) {
    ElMessage.warning(writeBlock.value);
    return false;
  }
  if (!skipConfirm && !(await confirmReassemble())) return false;
  busy.value = true;
  try {
    await c2dPost("reassemble", reassembleBody(changed));
    ElMessage.success("已开始导出成片");
    emitC2dRefresh(cut.value.projectId);
    return true;
  } catch (err) {
    ElMessage.error(opError(err, "导出成片失败"));
    return false;
  } finally {
    busy.value = false;
  }
}

async function saveAndReassemble() {
  if (writeBlock.value || !(await confirmReassemble())) return;
  const changed = await saveTimelineOnly();
  if (!changed) return;
  if (await triggerReassemble(true, changed, true)) drawerVisible.value = false;
}

nodeTools.register({
  name: "reassembleFinalCut",
  description: "按当前选片和切点导出成片（纯程序出片，不调用 AI、不重新剪辑；会替换当前成片，需用户在界面确认；记在修改记录里可撤销）",
  parameters: z.strictObject({}),
  async execute(_args, { signal } = {}) {
    if (!cut.value.projectId) throw new Error("缺少 projectId");
    if (writeBlock.value) throw new Error(writeBlock.value);
    if (!(await confirmReassemble(signal))) return { reassembled: false, reason: "用户取消了导出或请求已超时" };
    const res = await c2dPost("reassemble", reassembleBody());
    emitC2dRefresh(cut.value.projectId);
    return res;
  },
});
</script>

<style lang="scss" scoped>
.c2dTopToolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: var(--uiRadiusPill);
  background: var(--uiCard);
  border: 1px solid var(--uiLine);
  box-shadow: var(--uiShadowFloat);
  animation: cutToolbarIn var(--uiBase) var(--uiEase);

  :deep(.el-button) { border-radius: var(--uiRadiusPill); }

  :deep(.el-button + .el-button) { margin-inline-start: 0; }
}

@keyframes cutToolbarIn {
  from { opacity: 0; transform: translateY(4px); filter: blur(3px); }
}

.c2dCutCard {
  // 剪辑卡与剪辑台共用的轨道色：画面取主色，声音偏青，歌曲偏玫红，都只取淡色调。
  --cutPicture: var(--uiLive);
  --cutSound: color-mix(in srgb, var(--uiOk) 62%, var(--uiLive));
  --cutSong: color-mix(in srgb, var(--uiBad) 62%, var(--uiLive));

  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  overflow-wrap: anywhere;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
  line-height: 20px;
  color: var(--el-text-color-regular);

  .warn { color: var(--uiWarn); }

  .num {
    font-family: var(--uiMono);
    font-variant-numeric: tabular-nums;
    font-weight: 400;
    color: var(--uiInk);
  }

  .summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;

    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 12px;
      font-size: 12px;
      color: var(--uiMuted);

      span { transition: color var(--uiBase); }
    }
  }

  .baselineBanner {
    padding: 8px 10px;
    border-radius: var(--uiRadiusCard);
    font-size: 12px;
    line-height: 18px;
    background: color-mix(in srgb, var(--uiBad) 9%, transparent);
    color: var(--uiBad);
  }

  .qcChecks {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    font-size: 12px;
    color: var(--uiMuted);

    span {
      --checkTone: var(--uiFaint);

      display: inline-flex;
      align-items: center;
      gap: 6px;

      &::before {
        content: "";
        flex: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--checkTone);
        transition: background-color var(--uiSlow);
      }
    }

    .passed { --checkTone: var(--uiOk); }
    .warning, .needs_confirmation { --checkTone: var(--uiWarn); }
    .failed { --checkTone: var(--uiBad); color: var(--uiBad); }
  }

  .qcIssues {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-inline-start: 10px;
    border-inline-start: 2px solid color-mix(in srgb, var(--uiWarn) 55%, transparent);
    font-size: 12px;
    line-height: 18px;

    > div {
      cursor: pointer;
      transition: color var(--uiFast);

      &:hover { color: var(--uiInk); }

      &.clamped {
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
    }
  }

  details {
    font-size: 12px;
    line-height: 18px;
    color: var(--el-text-color-regular);

    summary {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 24px;
      cursor: pointer;
      list-style: none;
      color: var(--uiMuted);
      transition: color var(--uiFast);

      &::-webkit-details-marker { display: none; }

      &::before {
        content: "";
        width: 5px;
        height: 5px;
        border: solid currentColor;
        border-width: 0 1.5px 1.5px 0;
        transform: rotate(-45deg);
        transition: transform var(--uiBase) var(--uiEase);
      }

      &:hover { color: var(--uiInk); }
    }

    &[open] > summary::before { transform: rotate(45deg); }
    &[open] > :not(summary) { animation: cutDetailIn var(--uiBase) var(--uiEase); }
  }

  > a {
    align-self: flex-start;
    font-size: 12px;
    color: var(--uiMuted);
    text-decoration: underline;
    text-decoration-color: var(--uiLineStrong);
    text-underline-offset: 3px;
    transition: color var(--uiFast), text-decoration-color var(--uiFast);

    &:hover { color: var(--uiInk); text-decoration-color: currentColor; }
  }

  .qcAudio {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: var(--uiMuted);

    audio { width: 100%; height: 32px; }
  }

  .pendingCues { font-size: 12px; color: var(--uiWarn); }

  .cleanToggle { align-self: flex-start; }

  .finalVideo {
    display: block;
    width: 100%;
    height: 184px;
    background: var(--uiShell);
    border-radius: var(--uiRadiusCard);
    object-fit: contain;
    animation: cutDetailIn var(--uiSlow) var(--uiEase);
  }

  .emptyFinal {
    min-height: 96px;
    box-sizing: border-box;
    border-radius: var(--uiRadiusCard);
    background: var(--uiShell);
    color: var(--uiMuted);
    font-size: 12px;
    line-height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px 16px;
    text-align: center;
  }

  // 迷你时间轴：左列轨名，右列内容，所有行对齐。
  .multiTrackMini {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: center;
    gap: 6px 10px;
    font-size: 12px;

    .trackRowMini { display: contents; }

    .trackTag {
      font-size: 11px;
      font-weight: 550;
      color: var(--uiMuted);
    }

    .trackLane {
      min-width: 0;
      display: flex;
      gap: 2px;
      margin-block: -3px;
      padding-block: 3px;
      overflow-x: auto;
      scrollbar-width: none;

      .clipTick {
        --tickTone: color-mix(in srgb, var(--uiInk) 10%, transparent);

        flex-shrink: 0;
        min-width: 14px;
        height: 16px;
        border-radius: 4px;
        background: var(--tickTone);
        cursor: pointer;
        transition: background-color var(--uiFast), transform var(--uiFast) var(--uiEase);

        &:hover { --tickTone: color-mix(in srgb, var(--uiInk) 18%, transparent); }
        &:active { transform: scale(0.97); }
        &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }

        &.ready {
          --tickTone: color-mix(in srgb, var(--cutPicture) 34%, var(--uiCard));

          &:hover { --tickTone: color-mix(in srgb, var(--cutPicture) 58%, var(--uiCard)); }
        }

        // 接点标记：下沿细线，声音延后切偏青、声音提前进偏玫红；待重拍在上沿一条红线。
        &.lcut { box-shadow: inset 0 -2px var(--cutSound); }
        &.jcut { box-shadow: inset 0 -2px var(--cutSong); }
        &.regen { box-shadow: inset 0 2px var(--uiBad); }
        &.regen.lcut { box-shadow: inset 0 2px var(--uiBad), inset 0 -2px var(--cutSound); }
        &.regen.jcut { box-shadow: inset 0 2px var(--uiBad), inset 0 -2px var(--cutSong); }
      }
    }

    .trackBar {
      min-width: 0;
      padding: 0 8px;
      border-radius: 6px;
      background: color-mix(in srgb, var(--uiInk) 4%, transparent);
      color: var(--uiMuted);
      line-height: 22px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .verStrip {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    :deep(.el-button + .el-button) { margin-inline-start: 0; }

    .current {
      border-color: color-mix(in srgb, var(--uiLive) 60%, transparent);
      background: color-mix(in srgb, var(--uiLive) 14%, transparent);
      color: var(--uiInk);
    }
  }

  .actionBar {
    display: flex;
    gap: 8px;
    justify-content: space-between;
    padding-top: 2px;
  }
}

@keyframes cutDetailIn {
  from { opacity: 0; transform: translateY(4px); filter: blur(3px); }
}

.timelineWorkbench {
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 13px;
  line-height: 20px;
  color: var(--el-text-color-regular);

  .readOnlyBar {
    padding: 8px 12px;
    border-radius: var(--uiRadiusCard);
    font-size: 12px;
    line-height: 18px;
    background: color-mix(in srgb, var(--uiWarn) 10%, transparent);
    color: var(--uiWarn);

    details { margin-top: 4px; color: var(--el-text-color-regular); }
    summary { cursor: pointer; color: var(--uiMuted); }
  }

  .audioTracksGrid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
    gap: 12px;

    .audioBusCard {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 14px;
      border-radius: var(--uiRadiusCard);
      background: var(--uiShell);
      font-size: 12px;
      line-height: 18px;

      strong { font-size: 13px; font-weight: 600; color: var(--uiInk); }
      small { font-size: 12px; color: var(--uiMuted); }

      > div {
        display: flex;
        flex-direction: column;
        gap: 4px;
        color: var(--uiMuted);
      }

      .busAudio { width: 100%; height: 32px; }
    }
  }
}
</style>

<style lang="scss">
// 剪辑台对话框挂在 body 上：外壳圆角、标题层级与关闭时更短的收起。
.el-dialog.cutDeskDialog {
  --el-dialog-padding-primary: 20px;
  --el-dialog-bg-color: var(--uiPage);
  --el-dialog-border-radius: var(--uiRadiusShell);

  border: 1px solid var(--uiLine);
  box-shadow: var(--uiShadowFloat);

  .el-dialog__title {
    font-size: 14px;
    font-weight: 600;
    color: var(--uiInk);
  }

  .el-dialog__footer .el-button { border-radius: var(--uiRadiusPill); }
}

.dialog-fade-leave-active .el-dialog.cutDeskDialog {
  animation: cutDeskDialogOut var(--uiFast) ease-in forwards;
}

@keyframes cutDeskDialogOut {
  to { opacity: 0; transform: translateY(8px) scale(0.99); filter: blur(3px); }
}
</style>
