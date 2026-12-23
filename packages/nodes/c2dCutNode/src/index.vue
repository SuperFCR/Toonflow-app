<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true">
    <div class="c2dCutCard">
      <transition name="uiSwap" mode="out-in">
        <video
          v-if="previewMp4Url"
          :key="previewMp4Url"
          :src="previewMp4Url"
          controls
          preload="metadata"
          class="finalVideo nodrag nopan"
          @pointerdown.stop />
        <div v-else class="emptyFinal">{{ cut.readyClipsCount ? "拍好的段落已经可以导出成片，先打开剪辑台微调切点也行" : "还没有拍好的段落，拍好后在这里看成片" }}</div>
      </transition>
      <div v-if="cut.cleanMp4Url || (cut.versions?.length ?? 0) > 1" class="playerBar nodrag nopan" @pointerdown.stop>
        <template v-if="(cut.versions?.length ?? 0) > 1">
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
        </template>
        <el-button v-if="cut.cleanMp4Url" size="small" round class="cleanToggle" :aria-pressed="previewClean" @click.stop="previewClean = !previewClean">
          <transition name="uiSwap" mode="out-in"><span :key="String(previewClean)">{{ previewClean ? "返回成片" : "对照无配乐版" }}</span></transition>
        </el-button>
      </div>

      <div class="verdict">
        <uiStateIcon :state="verdict.state" />
        <p><span v-for="part in verdict.parts" :key="part.text" :class="part.tone" :title="part.title">{{ part.text }}</span></p>
      </div>
      <p v-if="cut.filmVerdict?.text" class="filmVerdict">{{ cut.filmVerdict.text }}</p>
      <div v-if="cut.baselineUnknown" class="baselineBanner" role="alert">{{ baselineUnknownText }}</div>

      <div v-if="problems.length" class="problems nodrag nopan" @pointerdown.stop>
        <transition-group name="uiRow">
          <div v-for="row in shownProblems" :key="row.callId" class="uiRow">
            <div class="problemRow" :class="row.tone">
              <p :title="row.text"><b>{{ row.name }}</b>{{ row.text }}</p>
              <el-button size="small" text @click.stop="locate(row.callId)">定位</el-button>
              <el-button size="small" text class="fixButton" @click.stop="handleProblem(row)">{{ todoActionLabels[problemAction(row)] }}</el-button>
            </div>
          </div>
        </transition-group>
        <button v-if="problems.length > 3" type="button" class="foldToggle" :aria-expanded="allProblems" @click.stop="allProblems = !allProblems">
          {{ allProblems ? "收起" : `全部 ${problems.length} 条` }}
        </button>
      </div>

      <div v-if="cut.clips?.length" class="miniTimeline" aria-label="成片时间轴缩略">
        <button
          v-for="cl in cut.clips"
          :key="cl.callId"
          type="button"
          class="clipTick nodrag nopan"
          :class="[problemOf.get(cl.callId)?.tone, { ready: Boolean(cl.videoRel || cl.exportOffListFile) }]"
          :style="{ flexGrow: Math.max(1, tickLength(cl)) }"
          :title="tickTitle(cl)"
          :aria-label="`定位${clipNameOf(cl.callId)}`"
          @click.stop="locate(cl.callId)" />
      </div>

      <details v-if="cut.hasFinalMp4 || cut.postAudioCues?.length" class="nodrag nopan">
        <summary>质检详情</summary>
        <div class="qcDetails">
          <p v-for="text in filmFindings" :key="text">{{ text }}</p>
          <div v-if="cut.qc?.checks?.length" class="qcChecks">
            <span v-for="ck in cut.qc.checks" :key="ck.key" :class="ck.status" :title="checkTitle(ck)">{{ checkLabel(ck) }} {{ checkStatusText(ck) }}</span>
          </div>
          <p>
            <span v-if="cut.qc?.lufs != null" :class="{ warn: loudnessClipped }" :title="loudnessTitle">{{ loudnessClipped ? "声音可能爆音" : "响度正常" }} · </span>
            <span v-if="cut.qc?.avDeltaSec != null" :class="{ warn: !avSynced }" :title="`音画时长差 ${cut.qc.avDeltaSec} 秒`">{{ avSynced ? "音画同步" : "音画不同步" }} · </span>
            {{ cut.tracks?.roomToneUrl ? "有连续的环境底噪" : "没有环境底噪" }} · {{ subtitleStatusText }}<template v-if="cut.tracks?.masterTrackUrl || cut.tracks?.masterTrackTitle"> · 歌曲：{{ cut.tracks.masterTrackTitle || "画面跟着歌曲节拍" }}</template>
          </p>
          <div v-if="cut.postAudioCues?.length">
            后期配乐时间点
            <p v-for="(cue, idx) in cut.postAudioCues" :key="`cue-${idx}`" :title="postAudioCueTitle(cue)">{{ postAudioCueText(cue, idx) }}</p>
          </div>
          <div v-if="cut.qc?.audioCheckUrl" class="qcAudio">
            <span>终审时听的成片音频</span>
            <audio :src="cut.qc.audioCheckUrl" controls preload="none" />
          </div>
          <a v-if="cut.qc?.contactSheetUrl" :href="cut.qc.contactSheetUrl" target="_blank" rel="noopener">查看审片抽帧图</a>
          <details v-if="technicalLines.length">
            <summary>技术详情</summary>
            <p v-for="line in technicalLines" :key="line">{{ line }}</p>
          </details>
        </div>
      </details>

      <footer class="footer nodrag nopan" @pointerdown.stop>
        <el-button size="small" class="uiInkButton" :loading="busy" :disabled="Boolean(writeBlock)" :title="writeBlock" @click.stop="triggerReassemble()">导出成片</el-button>
        <transition name="uiSwap"><span v-if="unsaved.length" class="warn">{{ unsaved.length }} 段切点未保存</span></transition>
        <el-button size="small" text class="deskButton" @click.stop="openTimelineDrawer()">剪辑台</el-button>
      </footer>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="drawerVisible" class="cutDeskDialog" title="剪辑台 · 调整切点后导出成片" width="min(1320px, 96vw)" top="3vh" appendToBody destroyOnClose :closeOnClickModal="false" @close="noteKeptEdits">
    <div class="timelineWorkbench">
      <div v-if="readOnly" class="readOnlyBar">{{ c2dReadOnlyTip }}：现在只能看，不能改切点、换生成版本或导出</div>
      <div v-else-if="cut.baselineUnknown" class="readOnlyBar">
        {{ baselineUnknownText }}
        <details v-if="cut.baselineError"><summary>技术详情</summary>{{ cut.baselineError }}</details>
      </div>
      <CutDesk :cut="cut" :clips="editableClips" :unsaved="unsaved" :busy="busy" :readOnly="readOnly" :focus="deskFocus"
        @switchTake="switchClipTake" @locate="locate" @revise="openRevise" @restoreAuto="restoreAutoCut" />

      <div class="audioTracksGrid">
        <div class="audioBusCard">
          <strong>声音和字幕由自动剪辑处理</strong>
          <small>这里只改切点（在上方调整）{{ hasAudioWindows ? "；静音和降音量的位置在片段原片条上标出，只能看" : "，不调音量" }}。{{ noNewReviewText }}</small>
          <audio v-if="cut.tracks?.roomToneUrl" :src="toRelativeApiUrl(cut.tracks.roomToneUrl) ?? cut.tracks.roomToneUrl" controls preload="none" class="busAudio" />
          <div v-for="track in cut.tracks?.masterTracks || []" :key="track.trackId"><span>{{ track.title }}</span><audio v-if="track.mediaUrl" :src="toRelativeApiUrl(track.mediaUrl) ?? track.mediaUrl" controls preload="none" class="busAudio" /></div>
        </div>
      </div>
    </div>
    <template #footer>
      <transition name="uiSwap">
        <p v-if="unsaved.length" class="unsavedNote"><b>{{ unsaved.length }} 段切点未保存</b>{{ cut.hasFinalMp4 ? "只保存不导出的话，要再导出一次，才能退回上一次导出" : "" }}</p>
      </transition>
      <el-button text @click="drawerVisible = false">关闭</el-button>
      <el-button round :loading="busy" :disabled="Boolean(writeBlock) || !unsaved.length" :title="writeBlock" @click="saveTimelineOnly">仅保存切点</el-button>
      <el-button class="uiInkButton" :loading="busy" :disabled="Boolean(writeBlock)" :title="writeBlock" @click="saveAndReassemble">{{ unsaved.length ? "保存切点并导出成片" : "导出成片" }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchEffect } from "vue";
import { IconScissors } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElMessage, ElMessageBox } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@code2verse/nodes-scaffold/runtime";
import {
  c2dPost, c2dReadOnlyTip, emitC2dOpenRevise, emitC2dRefresh, isProjectRunningError, onC2dOpenPeerCard, toRelativeApiUrl, useC2dCanvasNav, useC2dRunState,
} from "@code2verse/node-shared/c2dClient";
import { takeLabel } from "@code2verse/node-shared/c2dLabels";
import { runTodoAction, todoActionLabels, type C2dTodoAction } from "@code2verse/node-shared/c2dTodo";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import CutDesk from "./CutDesk.vue";
import {
  checkFindings, checkLabel, checkStatusText, checkTitle, clipName, clock, fmtSec, postAudioCueText, postAudioCueTitle,
  problemRows, qcPendingText, rawFindings, tickLength, transitionText, versionLabel,
  type FinalCutData, type FinalVersion, type ProblemRow, type TimelineClip,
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
const nav = useC2dCanvasNav();
// 「第 N 段」 in film order; the raw call id only goes into tooltips.
const clipNameOf = (callId: string | null | undefined) => clipName(callId, cut.value.clips ?? []);
// What the card says when the current film's report cannot be read (the sidecar refuses save and export then).
const baselineUnknownText = "成片的记录读不出来，分不清现在用的是哪些切点；怕盖掉你的改动，先不能保存和导出";
const noNewReviewText = "导出后 AI 不会再审一遍，请自己从头看一遍。";

// One row per segment that needs something; the same rows colour the mini timeline.
const problems = computed(() => problemRows(cut.value));
const problemOf = computed(() => new Map(problems.value.map(row => [row.callId, row])));
const allProblems = ref(false);
const shownProblems = computed(() => (allProblems.value ? problems.value : problems.value.slice(0, 3)));
const findings = computed(() => checkFindings(cut.value));
const filmFindings = computed(() => findings.value.get("")?.text ?? []);
const technicalLines = computed(() => [...rawFindings(cut.value), cut.value.baselineError ?? ""].filter(Boolean));

// The row's button is the item's own main action; keeping it as it is belongs to 「待办」.
const problemAction = (row: ProblemRow): C2dTodoAction => row.item?.actions.find(a => !["keep", "continue", "locate"].includes(a)) ?? "fix";
function handleProblem(row: ProblemRow) {
  if (row.item && runTodoAction(cut.value.projectId ?? "", row.item, problemAction(row))) return;
  openRevise(row.callId);
}

type VerdictPart = { text: string; tone?: "bad" | "warn"; title?: string };
const verdict = computed(() => {
  const c = cut.value;
  const clips = c.clips ?? [];
  const parts: VerdictPart[] = [];
  const count = (n: number | undefined, text: (n: number) => string, tone: "bad" | "warn", title?: string) => {
    if (n) parts.push({ text: text(n), tone, title });
  };
  if (c.hasFinalMp4) {
    const known = c.filmDurationSec != null;
    parts.push({ text: `成片${known ? "" : "约"} ${clock(c.filmDurationSec ?? c.totalTimelineSec ?? 0)}`, title: known ? undefined : "按切点累加，没算自动对齐和声音交叠的微调" });
    count(c.missingClipsCount, n => `缺 ${n} 段`, "bad", c.missingSec ? `成片里有 ${fmtSec(c.missingSec)} 秒是补位画面` : undefined);
    count([...findings.value].filter(([id, row]) => id && row.failed).length, n => `${n} 段没过审`, "warn");
    count(clips.filter(cl => cl.exportChangesTake).length, n => `${n} 段换了版本，还没导出`, "warn");
  } else {
    parts.push({ text: "还没有成片" }, { text: `已拍 ${c.readyClipsCount ?? 0}/${c.totalClipsCount ?? 0} 段` });
    count(clips.filter(cl => cl.videoRel && cl.selectedExecutionMode === "dry_preview").length, n => `${n} 段是旧版示意内容`, "warn");
  }
  count(c.pendingPostAudioCues?.length, n => `待补配乐 ${n} 项`, "warn");
  const needsWork = parts.some(part => part.tone);
  if (c.hasFinalMp4 && !needsWork) {
    parts.push({
      text: c.qc?.status === "not_applicable" ? "旧版示意成片，没有质检" : c.qc?.ok === true ? "质检通过" : c.qc?.ok === false ? "质检没有通过" : qcPendingText(c.qc?.checks),
    });
  }
  const state = !c.hasFinalMp4 ? "idle" : parts.some(part => part.tone === "bad") || c.filmVerdict?.level === "bad" ? "bad"
    : c.qc?.ok === true && !needsWork && c.filmVerdict?.level !== "warn" ? "ok" : "warn";
  return { parts, state } as const;
});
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
function tickTitle(cl: TimelineClip) {
  const pos = !cl.inFilm ? `计划 ${fmtSec(cl.durationSec ?? 4)} 秒` : cl.filmStartSec != null ? `成片 ${fmtSec(cl.filmStartSec)}–${fmtSec(cl.filmEndSec)} 秒` : "";
  const join = cl.appliedTransition && cl.appliedTransition.mode !== "opening" ? `接上一段：${transitionText(cl)}` : "";
  return [clipNameOf(cl.callId), pos, join, problemOf.value.get(cl.callId)?.text].filter(Boolean).join(" · ");
}
// The story canvas pans to the segment's video card; the stage bar first opens a closed section that holds it.
function locate(callId: string) {
  drawerVisible.value = false;
  if (nav?.jumpTo(`c2d_rollout_${callId}`, { spotlight: true })) return;
  ElMessage.info(`正在打开${clipNameOf(callId)}所在的小节…`);
  window.dispatchEvent(new CustomEvent("c2dLocateTarget", { detail: { projectId: cut.value.projectId, callId } }));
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

const hasAudioWindows = computed(() => (cut.value.clips ?? []).some(c => c.clipEdits?.audioWindows.length));

// The subtitle track only reports what the film actually has; there is no switch (none was ever wired,
// and burning subtitles is decided by the final-cut settings, not by Studio).
const subtitleStatusText = computed(() => {
  if (cut.value.assemblyMode !== "native" || cut.value.qc?.previewOnly) return "旧版示意成片，没有字幕";
  if (!cut.value.hasFinalMp4) return "尚未导出";
  const on = cut.value.tracks?.subtitlesEnabled;
  return on === true ? "成片有字幕" : on === false ? "成片无字幕" : "字幕状态未知";
});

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
  : cut.value.baselineUnknown ? baselineUnknownText : "");
function opError(err: unknown, fallback: string) {
  return isProjectRunningError(err) ? c2dReadOnlyTip : err instanceof Error ? err.message : fallback;
}
// The desk edits a copy of the clips; `deskBase` is what that copy started from. The unsaved in/out points outlive
// the dialog: every new graph is merged under them, open or closed.
const editableClips = ref<TimelineClip[]>([]);
const deskBase = shallowRef(new Map<string, TimelineClip>());
// Which clip the desk should select (a new object each time, so asking twice for one clip still works).
const deskFocus = ref<{ callId: string } | null>(null);

const takeOf = (c: TimelineClip) => c.selectedTakeId ?? c.videoRel ?? c.exportOffListFile ?? null;
const movedFrom = (c: TimelineClip, base: TimelineClip | undefined) => !!base && (c.inSec !== base.inSec || c.outSec !== base.outSec);
const unsaved = computed(() => editableClips.value.filter(c => movedFrom(c, deskBase.value.get(c.callId))).map(c => c.callId));

// Take the clips as compiled now and keep, side by side, only the in/out points the user moved: an untouched side
// follows the new facts (a swap or an undo can move it; 05 may extend a cut on another take). In/out moved on a
// take the export no longer uses are dropped (a cut chosen on one take never carries over to another, as on the
// server). A moved out-point on a clip that is now outLocked (its take is short of the plan and its real length is
// unknown) is dropped too, and so are all edits on a clip now bound to the song master (masterLocked): they could
// neither be saved nor moved back. Returns what was dropped, in words.
function mergeDesk(clips: TimelineClip[]) {
  const mine = new Map(editableClips.value.map(c => [c.callId, c]));
  const dropped: string[] = [];
  const outDropped: string[] = [];
  const masterDropped: string[] = [];
  editableClips.value = clips.map((c) => {
    const edited = mine.get(c.callId);
    const base = deskBase.value.get(c.callId);
    if (!edited || !base || !movedFrom(edited, base)) return { ...c };
    if (takeOf(base) !== takeOf(c)) {
      dropped.push(c.callId);
      return { ...c };
    }
    if (c.masterLocked) {
      masterDropped.push(c.callId);
      return { ...c };
    }
    const outMoved = edited.outSec !== base.outSec;
    if (outMoved && c.outLocked) outDropped.push(c.callId);
    return { ...c, inSec: edited.inSec !== base.inSec ? edited.inSec : c.inSec, outSec: outMoved && !c.outLocked ? edited.outSec : c.outSec };
  });
  deskBase.value = new Map(clips.map(c => [c.callId, c]));
  return droppedNote(dropped, outDropped, masterDropped);
}

const clipNames = (ids: string[]) => ids.map(id => clipNameOf(id)).join("、");

function droppedNote(dropped: string[], outDropped: string[], masterDropped: string[]) {
  return [
    dropped.length ? `${clipNames(dropped)}换了生成版本，之前那一条上没保存的切点已放弃` : "",
    outDropped.length ? `${clipNames(outDropped)}用的那一条比计划短、实际长度未知，出点由自动剪辑决定，没保存的出点改动已放弃` : "",
    masterDropped.length ? `${clipNames(masterDropped)}现在跟歌曲对齐，不能改切点，没保存的切点改动已放弃` : "",
  ].filter(Boolean).join("；");
}

function openTimelineDrawer(callId?: string) {
  if (unsaved.value.length) ElMessage.info(`剪辑台保留了你还没保存的切点改动（${clipNames(unsaved.value)}）`);
  deskFocus.value = callId ? { callId } : null;
  drawerVisible.value = true;
}
function noteKeptEdits() {
  if (unsaved.value.length) ElMessage.info(`${unsaved.value.length} 段切点还没保存，再打开剪辑台时还在`);
}

watch(() => [cut.value.projectId, cut.value.clips] as const, ([projectId, clips], old) => {
  if (projectId !== old?.[0]) {
    editableClips.value = [];
    deskBase.value = new Map();
  }
  const note = clips ? mergeDesk(clips) : "";
  if (note) ElMessage.warning(note);
}, { immediate: true });

function warnUnload(ev: BeforeUnloadEvent) {
  ev.preventDefault();
}
watch(() => unsaved.value.length > 0, (on) => {
  if (on) window.addEventListener("beforeunload", warnUnload);
  else window.removeEventListener("beforeunload", warnUnload);
});

// Another card asks for the desk: on one segment (the revise dialog's trim, a scene note), or the whole desk.
let stopPeer = () => {};
onMounted(() => {
  stopPeer = onC2dOpenPeerCard("cutPanel", ({ projectId, callId }) => {
    if (projectId !== cut.value.projectId) return false;
    if (!drawerVisible.value) openTimelineDrawer(callId);
    else if (callId) deskFocus.value = { callId };
    return true;
  });
});
onBeforeUnmount(() => {
  stopPeer();
  window.removeEventListener("beforeunload", warnUnload);
});

// 「哪里不满意」 on a segment: the stage bar shows its repair dialog.
function openRevise(callId: string) {
  if (!cut.value.projectId) return;
  drawerVisible.value = false;
  emitC2dOpenRevise({ projectId: cut.value.projectId, callId, source: "cut_panel" });
}

async function switchClipTake(callId: string, takeId: string) {
  if (!cut.value.projectId || !takeId || readOnly.value) return;
  busy.value = true;
  try {
    await c2dPost("selectTake", { projectId: cut.value.projectId, callId, takeId });
    const row = editableClips.value.find(c => c.callId === callId);
    const base = deskBase.value.get(callId);
    // In/out chosen on the old take do not carry over; the refresh brings the new take's cut and limit.
    const reset = Boolean(row && movedFrom(row, base));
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

// Back to the automatic cut: the unsaved move is dropped, and a saved cut point is removed on the server.
async function restoreAutoCut(callId: string) {
  const row = editableClips.value.find(c => c.callId === callId);
  const base = deskBase.value.get(callId);
  if (!row || !base || !cut.value.projectId) return;
  const revert = () => Object.assign(row, { inSec: base.inSec, outSec: base.outSec });
  if (base.trimSource !== "studio") {
    revert();
    return;
  }
  if (writeBlock.value) return;
  busy.value = true;
  try {
    const res = await c2dPost<{ notice?: string }>("editTimeline", { projectId: cut.value.projectId, clips: [], restoreAuto: [callId] });
    revert();
    // A film that was itself cut by hand here keeps that cut: the sidecar says so.
    if (res?.notice) ElMessage.warning({ message: res.notice, duration: 8000 });
    else ElMessage.success(`${clipNameOf(callId)}恢复成自动切点，下次导出生效`);
    emitC2dRefresh(cut.value.projectId);
  } catch (err) {
    ElMessage.error(opError(err, "恢复自动切点失败"));
  } finally {
    busy.value = false;
  }
}

// A moved out-point is held to the graph's maxDurationSec, the same limit the save checks; an untouched one stays
// (it may sit above the limit when the EDL asks more than a short take has).
function validateClips(): boolean {
  for (const cl of editableClips.value) {
    if (!Number.isFinite(cl.inSec) || !Number.isFinite(cl.outSec) || cl.inSec < 0 || cl.outSec <= cl.inSec) {
      ElMessage.warning(`${clipNameOf(cl.callId)}：入点要早于出点，而且不能小于 0`);
      return false;
    }
    const base = deskBase.value.get(cl.callId);
    const outMoved = base?.outSec !== cl.outSec;
    if (movedFrom(cl, base) && cl.masterLocked) {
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

async function saveTimelineOnly(): Promise<string[] | null> {
  if (!cut.value.projectId || writeBlock.value) return null;
  if (!validateClips()) return null;
  // Only the clips the user moved are sent, and only their in/out: the others keep following the edit decision list,
  // so the speech-tail guard and automatic trims stay active (the sidecar refuses mute and gains).
  const clips = editableClips.value.filter(c => unsaved.value.includes(c.callId)).map(({ callId, inSec, outSec }) => ({ callId, inSec, outSec }));
  if (!clips.length) return [];
  busy.value = true;
  try {
    const res = await c2dPost<{ changedClips?: string[]; notice?: string }>("editTimeline", {
      projectId: cut.value.projectId,
      clips,
    });
    const changed = res?.changedClips ?? [];
    const saved = changed.length ? `已保存 ${changed.length} 段的切点` : "和现在的切点一样，没有要保存的";
    // Saved from here on, also before the refresh brings the new graph.
    const sent = new Map(clips.map(c => [c.callId, c]));
    deskBase.value = new Map([...deskBase.value].map(([id, c]) => [id, { ...c, ...sent.get(id) }]));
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
async function confirmReassemble(signal?: AbortSignal, saving = false): Promise<boolean> {
  if (signal?.aborted) return false;
  const left = saving ? 0 : unsaved.value.length;
  const message = `${left ? `有 ${left} 段切点还没保存，这次导出不会带上它们。` : ""}按现在选用的版本和切点重新拼一次，替换当前成片。不花钱，不用 AI，也不重新剪辑；配乐只用已经有的。${noNewReviewText}这次导出会记进「返修记录」，可以免费退回。`;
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
  if (writeBlock.value || !(await confirmReassemble(undefined, true))) return;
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
.c2dCutCard {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  overflow-wrap: anywhere;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 12px;
  line-height: 18px;
  color: var(--el-text-color-regular);

  p { margin: 0; }
  span.warn { color: var(--uiWarn); }
  span.bad { color: var(--uiBad); }

  :deep(.el-button + .el-button) { margin-inline-start: 0; }

  .finalVideo {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    background: var(--uiShell);
    border-radius: var(--uiRadiusCard);
    object-fit: contain;
  }

  .emptyFinal {
    aspect-ratio: 16 / 6;
    display: grid;
    place-items: center;
    padding: 12px 16px;
    border-radius: var(--uiRadiusCard);
    background: var(--uiShell);
    color: var(--uiMuted);
    text-align: center;
  }

  .playerBar {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    .cleanToggle { margin-inline-start: auto; }

    .current {
      border-color: color-mix(in srgb, var(--uiLive) 60%, transparent);
      background: color-mix(in srgb, var(--uiLive) 14%, transparent);
      color: var(--uiInk);
    }
  }

  .verdict {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 13px;
    font-weight: 600;
    line-height: 20px;
    color: var(--uiInk);

    .uiStateIcon { margin-block-start: 2px; }
    span + span::before { content: " · "; color: var(--uiFaint); }
  }

  .filmVerdict { margin-block-start: -6px; color: var(--uiMuted); }

  .baselineBanner {
    padding: 8px 10px;
    border-radius: var(--uiRadiusCard);
    background: color-mix(in srgb, var(--uiBad) 9%, transparent);
    color: var(--uiBad);
  }

  .problems { border-block: 1px solid var(--uiLine); }

  .uiRow + .uiRow { border-block-start: 1px solid var(--uiLine); }

  .problemRow {
    --rowTone: var(--uiWarn);

    display: flex;
    align-items: center;
    gap: 2px;
    padding-block: 6px;

    &.bad { --rowTone: var(--uiBad); }

    p {
      flex: 1;
      min-width: 0;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    b {
      margin-inline-end: 8px;
      font-weight: 600;
      color: var(--rowTone);
    }

    .el-button {
      height: 24px;
      padding: 0 8px;
      color: var(--uiMuted);

      &.fixButton { color: var(--uiInk); }
    }
  }

  .foldToggle {
    width: 100%;
    padding: 6px 0;
    border: 0;
    border-block-start: 1px solid var(--uiLine);
    background: none;
    color: var(--uiMuted);
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition: color var(--uiFast);

    &:hover { color: var(--uiInk); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }
  }

  // 迷你时间轴：整部片子放进一行，要处理的段落带颜色。
  .miniTimeline {
    display: flex;
    gap: 1px;

    .clipTick {
      --tickTone: color-mix(in srgb, var(--uiInk) 10%, transparent);

      flex: 1 1 0;
      min-width: 3px;
      height: 18px;
      padding: 0;
      border: 0;
      border-radius: 3px;
      background: var(--tickTone);
      cursor: pointer;
      transition: background-color var(--uiFast), transform var(--uiFast) var(--uiEase);

      &.ready { --tickTone: color-mix(in srgb, var(--uiLive) 34%, var(--uiCard)); }
      &.warn { --tickTone: var(--uiWarn); }
      &.bad { --tickTone: var(--uiBad); }
      &:hover { background: color-mix(in srgb, var(--tickTone) 70%, var(--uiInk)); transform: scaleY(1.2); }
      &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
    }
  }

  details {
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

  .qcDetails {
    display: grid;
    gap: 8px;
    padding-block-start: 4px;

    a {
      justify-self: start;
      color: var(--uiMuted);
      text-underline-offset: 3px;

      &:hover { color: var(--uiInk); }
    }
  }

  .qcChecks {
    display: grid;
    gap: 2px;
    color: var(--uiMuted);

    span {
      --checkTone: var(--uiFaint);

      display: flex;
      align-items: center;
      gap: 6px;

      &::before {
        content: "";
        flex: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--checkTone);
      }
    }

    .passed { --checkTone: var(--uiOk); }
    .warning, .needs_confirmation { --checkTone: var(--uiWarn); }
    .failed { --checkTone: var(--uiBad); color: var(--uiBad); }
  }

  .qcAudio {
    display: grid;
    gap: 4px;
    color: var(--uiMuted);

    audio { width: 100%; height: 32px; }
  }

  .footer {
    display: flex;
    align-items: center;
    gap: 10px;

    .deskButton { margin-inline-start: auto; }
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

  .el-dialog__footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;

    .el-button { border-radius: var(--uiRadiusPill); }
  }

  .unsavedNote {
    margin: 0 auto 0 0;
    font-size: 12px;
    color: var(--uiMuted);

    b {
      margin-inline-end: 8px;
      font-weight: 600;
      color: var(--uiWarn);
    }
  }
}

.dialog-fade-leave-active .el-dialog.cutDeskDialog {
  animation: cutDeskDialogOut var(--uiFast) ease-in forwards;
}

@keyframes cutDeskDialogOut {
  to { opacity: 0; transform: translateY(8px) scale(0.99); filter: blur(3px); }
}
</style>
