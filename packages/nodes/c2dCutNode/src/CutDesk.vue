<template>
  <div class="cutDesk">
    <div class="deskTop">
      <div class="monitor">
        <video
          v-show="monitorSrc"
          ref="videoEl"
          :src="monitorSrc || undefined"
          preload="metadata"
          playsinline
          @loadedmetadata="onLoaded"
          @play="onPlay"
          @pause="onPause"
          @ended="onPause"
          @emptied="onPause"
          @seeked="syncPlayhead"
          @timeupdate="onTimeUpdate"
          @click="togglePlay" />
        <div v-if="!monitorSrc" class="monitorEmpty">{{ monitorEmptyText }}</div>
        <div v-if="monitorSrc" class="monitorTag">{{ monitorTagText }}</div>
      </div>

      <div class="inspector">
        <template v-if="selected && openedSel">
          <div class="insHead">
            <strong :title="selected.callId">{{ clipName(selected.callId, clips) }}</strong>
            <span class="clipMarks">
              <el-tag v-if="openedSel.appliedTransition" size="small" :type="['l_cut', 'j_cut'].includes(openedSel.appliedTransition.mode || '') ? 'success' : 'info'"
                :title="transitionTitle(openedSel, openedClips)">{{ transitionTagText(openedSel) }}</el-tag>
              <el-tag v-if="openedSel.audioHandleSec > 0" size="small" type="info" effect="plain"
                :title="planHandleTitle(openedSel, openedClips)">分镜计划：出点声音延后 {{ openedSel.audioHandleSec }} 秒</el-tag>
            </span>
          </div>
          <div class="insTags">
            <el-tag v-if="openedSel.flaggedForRegen" size="small" type="danger" :title="openedSel.regenReason || undefined">{{ regenText(openedSel) }}</el-tag>
            <el-tag v-if="desk.hasFilm && !openedSel.inFilm" size="small" type="info">不在当前成片里</el-tag>
            <el-tag v-if="!openedSel.videoRel && !openedSel.exportOffListFile" size="small" type="warning">还没有可用的生成版本</el-tag>
          </div>
          <small v-if="overlapNote(openedSel)" class="filmNote">{{ overlapNote(openedSel) }}</small>
          <small v-for="line in filmLines(openedSel, cut.edlFile)" :key="line" class="filmNote">{{ line }}</small>
          <small v-if="!openedSel.inFilm" class="filmNote">{{ trimSourceText(openedSel, cut.edlFile) }} {{ fmtSec(openedSel.inSec) }}–{{ fmtSec(openedSel.outSec) }} 秒</small>

          <div class="sourceBox">
            <div class="sourceBar" title="这一条生成版本的全长；点一下在上面看原片的这个位置" @click="onSourceBarClick">
              <div v-if="openedSel.filmTakeKept && openedSel.appliedInSec != null && openedSel.appliedOutSec != null" class="win applied"
                :style="winStyle(openedSel.appliedInSec, openedSel.appliedOutSec)">成片实际</div>
              <div class="win requested" :class="{ differs: requestDiffers }" :style="winStyle(selected.inSec, selected.outSec)">要求</div>
              <div v-for="(iv, i) in srcEdits?.sourceIntervals ?? []" :key="`kept${i}`" class="win kept" :style="winStyle(iv.inS, iv.outS)"
                :title="`成片保留原片 ${fmtSec(iv.inS)}–${fmtSec(iv.outS)} 秒${iv.hflip ? '（左右翻转）' : ''}`" />
              <div v-for="(sp, i) in srcSpeech" :key="`speech${i}`" class="win speech" :style="winStyle(sp.t0, sp.t1)" :title="sp.title" />
              <div v-for="(w, i) in srcEdits?.audioWindows ?? []" :key="`audio${i}`" class="win muted" :style="winStyle(w.inS, w.outS)"
                :title="`${w.mute ? '静音' : `音量 ${w.gainDb ?? 0} dB`} ${fmtSec(w.inS)}–${fmtSec(w.outS)} 秒`" />
              <span v-if="srcEdits?.tailFreezeSec" class="freezeTag" :title="`成片在这一段末尾把最后一帧定格 ${fmtSec(srcEdits.tailFreezeSec)} 秒`">定格 +{{ fmtSec(srcEdits.tailFreezeSec) }}s</span>
              <div v-if="sourceTime != null" class="srcHead" :style="{ left: `${pct(sourceTime)}%` }" />
            </div>
            <div class="sourceScale"><span>原片 0 秒</span><span v-if="srcLegend">{{ srcLegend }}</span><span>{{ fmtSec(sourceMax) }} 秒</span></div>
          </div>

          <div v-if="selected.takes?.length" class="takePickRow">
            <span>选用生成版本</span>
            <el-select
              :modelValue="selected.selectedTakeId || undefined"
              :placeholder="selected.exportOffListFile ? '成片在用列表外的片段（例如手工合并的片段）' : '请选择'"
              size="small"
              style="flex: 1"
              :disabled="busy || readOnly"
              @change="(tid: string) => emit('switchTake', selected!.callId, tid)">
              <el-option v-for="t in selected.takes" :key="t.takeId" :label="takeLabel(t.label) || takeLabel(t.takeId)" :value="t.takeId" />
            </el-select>
          </div>
          <div class="trimRow">
            <span>入点（秒）</span>
            <el-input-number v-model="selected.inSec" size="small" :min="0" :max="outMax" :step="0.2" :disabled="readOnly || !!selected.masterLocked || multiPiece" />
            <span>出点（秒）</span>
            <el-input-number v-model="selected.outSec" size="small" :min="0.4" :max="outMax" :step="0.2" :disabled="readOnly || !!selected.outLocked || !!selected.masterLocked || multiPiece" />
          </div>
          <small v-if="selected.masterLocked" class="filmNote">{{ MASTER_LOCKED_TEXT }}</small>
          <small v-else-if="multiPiece" class="filmNote">{{ multiPieceNote }}</small>
          <small v-else-if="selected.outLocked" class="filmNote">{{ OUT_LOCKED_TEXT }}</small>
          <small v-if="speechWarning" class="speechWarn" role="alert">{{ speechWarning }}</small>
          <div v-if="monitorMode === 'source' && monitorSrc" class="trimRow">
            <el-button size="small" :disabled="readOnly || !!selected.masterLocked || multiPiece" @click="markIn">用当前画面做入点</el-button>
            <el-button size="small" :disabled="readOnly || !!selected.outLocked || !!selected.masterLocked || multiPiece" @click="markOut">用当前画面做出点</el-button>
          </div>
          <small v-if="selected.edlWindowReset" class="filmNote">剪辑决策表是为另一条生成版本剪的：先按 {{ selected.edlTrimInSec }}–{{ selected.edlTrimOutSec }} 秒显示，导出时会按这一条重新定切点</small>
          <small v-else-if="selected.rationale" class="filmNote" :title="[selected.transitionIn?.type, selected.audioPolicy, selected.rationale].filter(Boolean).join(' · ')">
            剪辑决策表：{{ selected.edlTrimInSec }}–{{ selected.edlTrimOutSec }} 秒{{ selected.transitionIn?.type ? ` · ${enumLabel("transition", selected.transitionIn.type)}` : "" }}{{ selected.audioPolicy ? ` · ${enumLabel("audioPolicy", selected.audioPolicy)}` : "" }}{{ hasChinese(selected.rationale) ? `：${selected.rationale}` : "" }}
          </small>
          <div v-if="clipIssues.length" class="clipIssues" role="alert">
            <small v-for="(issue, idx) in clipIssues" :key="idx" :title="issueRaw(issue)">{{ issueText(issue, openedClips) }}</small>
          </div>
          <div class="insActions">
            <el-button v-if="filmUrl && selectedPlace && !selectedPlace.planned" size="small" type="primary" plain @click="playInFilm">播放成片片段</el-button>
            <el-button v-if="selectedSourceUrl" size="small" plain @click="showSource">查看原片</el-button>
            <el-button size="small" type="warning" plain title="针对本段选择返修方案（换版本、调机位、改切点或重拍）" @click="emit('revise', selected.callId)">返修本段</el-button>
            <el-button size="small" text title="定位上游视频、分镜、资产与剧本" @click="emit('locate', openedSel)">追踪上游</el-button>
          </div>
        </template>
        <template v-else>
          <div class="insHead"><strong>{{ desk.hasFilm ? `成片 ${fmtSec(cut.filmDurationSec)} 秒` : noPlacesText }}</strong></div>
          <small class="filmNote">按要求的切点累加 {{ fmtSec(requestedTotal) }} 秒{{ desk.hasFilm ? "（成片时长还包括自动对齐和声音交叠的微调）" : "" }}</small>
          <small v-if="edlNote" class="edlNote">{{ edlNote }}</small>
          <small class="filmNote">在时间轴上点一个片段，这里显示它的切点、生成版本和成片里的实际情况，也在这里改入出点；点空白处或拖标尺移动播放头。</small>
        </template>
      </div>
    </div>

    <div class="transport">
      <el-button size="small" :disabled="!monitorSrc" @click="togglePlay">{{ playing ? "❚❚ 暂停" : "▶ 播放" }}</el-button>
      <span class="timecode">{{ tc(playheadSec) }} / {{ tc(desk.totalSec) }}</span>
      <el-radio-group :modelValue="monitorMode" size="small" @change="(m: string | number | boolean | undefined) => setMode(m === 'film' ? 'film' : 'source')">
        <el-radio-button value="film" :disabled="!filmUrl">成片</el-radio-button>
        <el-radio-button value="source" :disabled="!selectedSourceUrl">片段原片</el-radio-button>
      </el-radio-group>
      <span class="spacer" />
      <small class="hint">Ctrl+滚轮缩放 · Shift+滚轮左右移动</small>
      <el-button-group>
        <el-button size="small" title="缩小" @click="zoom(1.5)">－</el-button>
        <el-button size="small" title="放大" @click="zoom(1 / 1.5)">＋</el-button>
        <el-button size="small" title="显示整条时间轴" @click="fit">全片</el-button>
      </el-button-group>
    </div>

    <div v-if="clips.length" class="timelineRow">
      <div class="trackHeads">
        <div class="headRuler">{{ desk.hasFilm ? "成片时间" : "计划时间" }}</div>
        <div v-for="k in desk.tracks" :key="k" class="trackHead" :class="k" :style="{ height: `${headHeight(k)}px` }" :title="trackTitle(k)">
          {{ trackLabel(k) }}
        </div>
      </div>
      <div class="timelineBox">
        <Timeline
          ref="chart"
          :groups="groups"
          :items="desk.items"
          :markers="markers"
          :activeItems="activeItems"
          :viewportMin="-1000"
          :viewportMax="totalMs + 3000"
          :maxViewportDuration="totalMs + 4000"
          :minViewportDuration="400"
          :initialViewportStart="-250"
          :initialViewportEnd="initialEnd"
          :minTimestampWidth="70"
          :renderTimestampLabel="rulerLabel"
          @click="onChartClick"
          @pointerdown="onChartDown"
          @pointermove="onChartMove"
          @pointerup="scrubbing = false"
          @changeViewport="(v: { start: number; end: number }) => (viewport = v)"
          @changeStacking="(s: Record<string, { laneCount: number }>) => (a1Lanes = Math.max(1, s.a1?.laneCount ?? 1))">
          <template #item="{ item }">
            <div class="itemBody" :title="item.title">
              <span v-if="item.headSec" class="spill head" :style="{ width: spillWidth(item, item.headSec) }" />
              <span v-if="item.tailSec" class="spill tail" :style="{ width: spillWidth(item, item.tailSec) }" />
              <span v-if="item.headBadge" class="itemBadge">{{ item.headBadge }}</span>
              <span class="itemLabel">{{ item.label }}</span>
              <span v-if="item.badge" class="itemBadge">{{ item.badge }}</span>
              <span v-if="item.tailBadge" class="itemBadge right">{{ item.tailBadge }}</span>
            </div>
          </template>
        </Timeline>
      </div>
    </div>
    <div v-else class="monitorEmpty small">还没有可剪的片段</div>

    <div class="legend">
      <span><i class="sw v1" />画面</span>
      <span><i class="sw a1" />声音</span>
      <span><i class="sw spill" />声音压在相邻画面下（声音延后切 / 声音提前进）</span>
      <span v-if="desk.hasFilm"><i class="sw req" />要求的切点（从该段起点画，便于比长度）</span>
      <span v-if="desk.hasFilm"><i class="sw req differs" />要求和成片实际不同</span>
      <span><i class="sw planned" />{{ desk.hasFilm ? "不在当前成片里（按计划排在片尾）" : `计划位置（${noPlacesText}）` }}</span>
      <span><i class="sw newTake" />下次导出换成另一条</span>
      <span v-if="markKinds.has('speech')"><i class="sw speech" />有人说话（切点别落在这里）</span>
      <span v-if="markKinds.has('jump')"><i class="sw jump" />跳帧（剪掉了中间一段原片）</span>
      <span v-if="markKinds.has('freeze')"><i class="sw freeze" />末尾定格</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { ElButton, ElButtonGroup, ElInputNumber, ElMessage, ElOption, ElRadioButton, ElRadioGroup, ElSelect, ElTag } from "element-plus";
import { Timeline, type TimelineGroup, type TimelineMarker } from "./vendor/vue-timeline-chart/vue-timeline-chart.js";
import "./vendor/vue-timeline-chart/style.css";
import {
  clipName, edlNoteFor, filmLines, fmtSec, issueRaw, issueText, overlapNote, planHandleTitle, transitionTagText, transitionTitle, trimSourceText,
  regenText, type FinalCutData, type QcIssue, type TimelineClip,
} from "./cutModel";
import { enumLabel, hasChinese, takeLabel } from "@code2verse/node-shared/c2dLabels";
import { cutsSpeech, sourceJumps } from "@code2verse/node-shared/c2dCutMarks";
import { buildDeskTracks, type DeskItem, type TrackKey } from "./deskTracks";

// `focus`: select this clip (a new object each time another card asks); `readOnly`: the project is running.
const props = defineProps<{ cut: FinalCutData; clips: TimelineClip[]; busy?: boolean; readOnly?: boolean; focus?: { callId: string } | null }>();
const emit = defineEmits<{ switchTake: [callId: string, takeId: string]; locate: [clip: TimelineClip]; revise: [callId: string] }>();

const openedClips = computed(() => props.cut.clips ?? []);
const desk = computed(() => buildDeskTracks(props.cut, openedClips.value, props.clips));
const totalMs = computed(() => Math.round(desk.value.totalSec * 1000));
// Set once: a changed initial viewport would reset the zoom on every edit. Long films open on their
// first 75s so clip names stay readable; "全片" shows everything.
const initialEnd = Math.round(Math.min(desk.value.totalSec, 75) * 1000) + 400;
const requestedTotal = computed(() => props.clips.reduce((s, c) => s + Math.max(0.2, c.outSec - c.inSec), 0));
// Mark kinds drawn on the timeline (speech / jump / freeze), for the legend.
const markKinds = computed(() => new Set(desk.value.items.filter(i => i.type !== "range").map(i => i.className)));
const edlNote = computed(() => edlNoteFor(props.cut));

// ---- selection ----
const selectedId = ref<string | null>(null);
const selected = computed(() => props.clips.find(c => c.callId === selectedId.value) ?? null);
const selectedIndex = computed(() => props.clips.findIndex(c => c.callId === selectedId.value));
// Film facts, the take list and the $0 edits as compiled (the edited copy only changes in/out).
const openedSel = computed(() => (selectedId.value ? openedClips.value.find(c => c.callId === selectedId.value) ?? selected.value : null));
const selectedPlace = computed(() => (selectedId.value ? desk.value.places.get(selectedId.value) ?? null : null));
const selectedSourceUrl = computed(() => openedSel.value?.videoUrl || null);
const activeItems = computed(() => (selectedId.value ? (["req", "v1", "a1", "a3"] as const).map(k => `${k}:${selectedId.value}`) : []));
const clipIssues = computed<QcIssue[]>(() => (props.cut.qc?.issues ?? []).filter(i => typeof i !== "string" && i.call_id === selectedId.value));
const requestDiffers = computed(() => {
  const o = openedSel.value;
  const s = selected.value;
  if (!o || !s || o.appliedInSec == null || o.appliedOutSec == null) return false;
  return Math.abs(o.appliedInSec - s.inSec) >= 0.02 || Math.abs(o.appliedOutSec - s.outSec) >= 0.02;
});

// ---- monitor ----
const videoEl = ref<HTMLVideoElement | null>(null);
const filmUrl = computed(() => props.cut.finalMp4Url || null);
const monitorMode = ref<"film" | "source">(filmUrl.value ? "film" : "source");
const monitorSrc = computed(() => (monitorMode.value === "film" ? filmUrl.value : selectedSourceUrl.value));
const playing = ref(false);
const videoTime = ref(0);
const sourceDuration = ref<number | null>(null);
let pendingSeek: number | null = null;
let autoPlay = false;

const monitorEmptyText = computed(() => {
  if (monitorMode.value === "film") return "还没有成片";
  if (!selected.value) return "点时间轴上的片段，在这里看它的原片";
  return "这段还没有可播放的生成版本";
});
// Why the timeline is in plan order: no film yet, or a film whose report has no per-clip positions
// (offline previews never have them).
const noPlacesText = computed(() => {
  if (!filmUrl.value) return "还没有成片";
  if (props.cut.qc?.previewOnly || props.cut.assemblyMode === "dry_preview") return "旧版示意成片，没有各段位置";
  return "成片报告里没有各段位置";
});
const monitorTagText = computed(() => {
  if (monitorMode.value === "film") return desk.value.hasFilm ? "成片" : "成片（时间轴是计划位置，可能对不上）";
  const pick = openedSel.value?.takes?.find(t => t.takeId === openedSel.value?.selectedTakeId);
  const take = pick ? takeLabel(pick.label) || takeLabel(pick.takeId) : "";
  return `原片 · ${clipName(selectedId.value, props.clips)}${take ? ` · ${take}` : ""}`;
});

// Desk timeline seconds under the playhead.
const playheadSec = computed(() => {
  if (monitorMode.value === "film") return videoTime.value;
  const p = selectedPlace.value;
  if (!p) return 0;
  return Math.min(p.end, Math.max(p.start, p.start + (videoTime.value - p.sourceIn)));
});
// Source second of the selected take under the playhead (null when the playhead is outside the clip).
const sourceTime = computed(() => {
  if (monitorMode.value === "source") return monitorSrc.value ? videoTime.value : null;
  const p = selectedPlace.value;
  if (!p || p.planned || videoTime.value < p.start || videoTime.value > p.end) return null;
  // The bar is the export take; while the film shows another take (swap not exported yet, or a missing file)
  // a head on it would claim a frame the film never used.
  if (!openedSel.value?.filmTakeKept) return null;
  return p.sourceIn + (videoTime.value - p.start);
});

function onLoaded() {
  const v = videoEl.value;
  if (!v) return;
  if (monitorMode.value === "source") sourceDuration.value = Number.isFinite(v.duration) ? v.duration : null;
  if (pendingSeek != null) {
    v.currentTime = Math.max(0, pendingSeek);
    pendingSeek = null;
  }
  videoTime.value = v.currentTime;
  if (autoPlay) void v.play().catch(() => {});
  autoPlay = false;
}

// Seek after a source change (applied once the new file has loaded) or right away.
async function seekVideo(sec: number, play = false) {
  const before = videoEl.value?.currentSrc;
  await nextTick();
  const v = videoEl.value;
  if (!v) return;
  if (v.readyState >= 1 && v.currentSrc === before) {
    v.currentTime = Math.max(0, sec);
    videoTime.value = v.currentTime;
    if (play) void v.play().catch(() => {});
  } else {
    pendingSeek = sec;
    autoPlay = play;
  }
}

let raf = 0;
function tick() {
  const v = videoEl.value;
  if (!v) return;
  videoTime.value = v.currentTime;
  followPlayhead();
  if (!v.paused) raf = requestAnimationFrame(tick);
}
function onPlay() {
  playing.value = true;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(tick);
}
function onPause() {
  playing.value = false;
  syncPlayhead();
}
function syncPlayhead() {
  if (videoEl.value) videoTime.value = videoEl.value.currentTime;
}
function onTimeUpdate() {
  if (!playing.value) syncPlayhead();
}
function togglePlay() {
  const v = videoEl.value;
  if (!v || !monitorSrc.value) return;
  if (v.paused) void v.play().catch(() => {});
  else v.pause();
}

// Every monitor switch goes through here so the seek that goes with it is not lost.
// Default: back to the film at the current playhead; a source starts at its in-point.
function setMode(mode: "film" | "source", sec?: number, play = false) {
  if (mode === monitorMode.value) {
    if (sec != null) void seekVideo(sec, play);
    return;
  }
  const fallback = mode === "film" ? playheadSec.value : selected.value?.inSec ?? 0;
  videoEl.value?.pause();
  monitorMode.value = mode;
  void seekVideo(sec ?? fallback, play);
}

function selectClip(callId: string, sourceSec?: number) {
  const changed = selectedId.value !== callId;
  selectedId.value = callId;
  if (changed) sourceDuration.value = null;
  if (monitorMode.value === "source") {
    videoEl.value?.pause();
    void seekVideo(sourceSec ?? selected.value?.inSec ?? 0);
  }
}

function playInFilm() {
  const p = selectedPlace.value;
  if (p) setMode("film", p.start, true);
}
function showSource() {
  setMode("source", selected.value?.inSec ?? 0);
}
const round2 = (v: number) => Math.round(v * 100) / 100;
// The limit for a moved out-point: the graph's maxDurationSec, the number the save checks (the take's known usable
// length, else the plan). The browser's media length is not used: it can run past what stage 05 accepts.
const outLimit = computed(() => selected.value?.maxDurationSec || 15);
// The fields never go below the value already there: an untouched out may sit above the limit (the EDL asks more
// than a short take has) and Element Plus would otherwise clamp it into a change.
const outMax = computed(() => Math.max(outLimit.value, openedSel.value?.outSec ?? 0, selected.value?.outSec ?? 0));
// A swapped take loads a new source: its length is measured again (the source bar's scale only).
watch(selectedSourceUrl, () => { sourceDuration.value = null; });
function markIn() {
  if (!selected.value || !videoEl.value) return;
  if (selected.value.masterLocked) {
    ElMessage.warning(MASTER_LOCKED_TEXT);
    return;
  }
  const t = round2(videoEl.value.currentTime);
  if (t >= selected.value.outSec) {
    ElMessage.warning(selected.value.outLocked
      ? `入点要在出点 ${fmtSec(selected.value.outSec)} 秒之前（这一条比计划短、实际长度未知，出点由自动剪辑决定，不能后移）`
      : `入点要在出点 ${fmtSec(selected.value.outSec)} 秒之前；先把出点往后移`);
    return;
  }
  selected.value.inSec = t;
}
// The take is short of the plan and the old film report does not say how long it really is: an explicit out could
// lie past its end, so only the in-point moves.
const OUT_LOCKED_TEXT = "这一条比计划短，旧成片报告里没有它的实际长度：出点由自动剪辑决定，可以改入点";
// Stage 05 drops saved cuts of calls bound to the song master.
const MASTER_LOCKED_TEXT = "这一段跟歌曲对齐，不能改切点";
function markOut() {
  if (!selected.value || !videoEl.value) return;
  if (selected.value.masterLocked) {
    ElMessage.warning(MASTER_LOCKED_TEXT);
    return;
  }
  if (selected.value.outLocked) {
    ElMessage.warning(OUT_LOCKED_TEXT);
    return;
  }
  const t = round2(videoEl.value.currentTime);
  if (t <= selected.value.inSec) {
    ElMessage.warning(`出点要在入点 ${fmtSec(selected.value.inSec)} 秒之后；先把入点往前移`);
    return;
  }
  const lim = outLimit.value;
  if (t > lim) {
    ElMessage.info(selected.value.sourceUsableSec != null
      ? `这一条在成片里最多能用到 ${fmtSec(lim)} 秒，出点设在 ${fmtSec(lim)} 秒`
      : `出点暂时最多到 ${fmtSec(lim)} 秒（计划时长）：这一条的实际长度还不知道（没用它导出过，或声音来自另一个文件）`);
    selected.value.outSec = lim;
    return;
  }
  selected.value.outSec = t;
}

// ---- source bar ----
const sourceMax = computed(() => Math.max(
  0.4,
  selected.value?.maxDurationSec ?? 0,
  selected.value?.outSec ?? 0,
  openedSel.value?.appliedOutSec ?? 0,
  monitorMode.value === "source" ? sourceDuration.value ?? 0 : 0,
));
const pct = (v: number) => Math.min(100, Math.max(0, (v / sourceMax.value) * 100));
function winStyle(a: number, b: number) {
  return { left: `${pct(a)}%`, width: `${Math.max(0.5, pct(b) - pct(a))}%` };
}
// Marks on the source bar, in take seconds of the export take. The $0 edits are read-only: the save takes in/out only.
const srcEdits = computed(() => openedSel.value?.clipEdits ?? null);
const srcSpeech = computed(() => {
  const sp = openedSel.value?.speech;
  if (!sp) return [];
  if (sp.voiceSpans.length) return sp.voiceSpans.map(s => ({ ...s, title: `有人说话 ${fmtSec(s.t0)}–${fmtSec(s.t1)} 秒` }));
  return sp.windows.map(w => ({ ...w, title: `${w.text ? `「${w.text}」` : "台词"} ${fmtSec(w.t0)}–${fmtSec(w.t1)} 秒` }));
});
const srcLegend = computed(() => [
  srcSpeech.value.length ? "黄色：有人说话" : "",
  srcEdits.value?.sourceIntervals.length ? "顶部青线：成片保留的原片" : "",
  srcEdits.value?.audioWindows.length ? "红色斜纹：静音或降音量" : "",
].filter(Boolean).join(" · "));
// Several source pieces: one in/out pair cannot say which piece it trims.
const multiPiece = computed(() => (srcEdits.value?.sourceIntervals.length ?? 0) > 1);
// Touching pieces (a flipped window between plain ones) cut nothing away; only a gap between pieces removes take time.
const multiPieceNote = computed(() => {
  const pieces = srcEdits.value?.sourceIntervals ?? [];
  const how = openedSel.value && sourceJumps(openedSel.value).length
    ? "原片拼成（中间剪掉了一部分）"
    : `相连的原片拼成${pieces.some(iv => iv.hflip) ? "（有的截做了左右翻转）" : ""}，没有剪掉内容`;
  return `这一段由 ${pieces.length} 截${how}，一组入点出点说不清是哪一截的，这里不能改`;
});
// An in or out inside speech may cut a line: a warning only, 05's guard decides at export.
const speechWarning = computed(() => {
  const s = selected.value;
  const o = openedSel.value;
  if (!s || !o || multiPiece.value) return "";
  const hits = ([["入点", s.inSec], ["出点", s.outSec]] as const).flatMap(([side, t]) => {
    const span = cutsSpeech(o, t);
    return span ? [`${side} ${fmtSec(t)} 秒落在台词里（${fmtSec(span.t0)}–${fmtSec(span.t1)} 秒）`] : [];
  });
  return hits.length ? `${hits.join("，")}，可能切掉半句话；只是提醒，导出时自动剪辑还会再检查` : "";
});
function onSourceBarClick(ev: MouseEvent) {
  if (!selectedSourceUrl.value) return;
  const box = (ev.currentTarget as HTMLElement).getBoundingClientRect();
  setMode("source", ((ev.clientX - box.left) / box.width) * sourceMax.value);
}

// ---- timeline ----
type ChartApi = { setViewport: (start?: number, end?: number) => void };
const chart = ref<ChartApi | null>(null);
const viewport = ref({ start: -250, end: initialEnd });
const a1Lanes = ref(1);
const scrubbing = ref(false);

const TRACK_LABELS: Record<TrackKey, string> = { req: "要求的切点", v1: "画面", a1: "声音", a3: "歌曲母带" };
function trackLabel(k: TrackKey) {
  return k === "v1" && !desk.value.hasFilm ? "画面（计划）" : TRACK_LABELS[k];
}
function trackTitle(k: TrackKey) {
  if (k === "req") return "下次导出要求的切点，从每段在成片里的起点画，方便和画面长度对比；橙色表示和成片实际不同";
  if (k === "v1") return desk.value.hasFilm ? "成片里每段画面的位置（来自成片报告）" : `${noPlacesText.value}：按要求的切点依次排开`;
  if (k === "a1") return desk.value.hasFilm ? "每段的声音；声音延后切时上一段的声音拖进下一段画面，声音提前进时下一段的声音提前进来" : "每段的声音；斜纹是分镜计划的声音延后";
  const t = props.cut.tracks?.masterTracks?.map(m => m.title).filter(Boolean).join("、");
  return `跟歌曲对齐的片段${t ? `（${t}）` : ""}；没有片段跟歌曲对齐时这一轨是空的`;
}
// Fixed heights so the header column lines up with the chart rows (see the CSS variables below).
const ROW = { req: 18, v1: 30, a1: 22, a3: 18 } as const;
const PAD = 1 + 3 + 3;
function headHeight(k: TrackKey) {
  if (k === "a1") return PAD + a1Lanes.value * ROW.a1 + (a1Lanes.value - 1) * 2;
  return PAD + ROW[k];
}
const groups = computed<TimelineGroup[]>(() => desk.value.tracks.map((k): TimelineGroup => {
  const css: Record<string, string> = { "--group-items-height": `${ROW[k]}px` };
  if (k !== "a1") return { id: k, label: TRACK_LABELS[k], cssVariables: css };
  // Overlapping sound (L/J) goes to a second lane.
  return { id: k, label: TRACK_LABELS[k], cssVariables: { ...css, "--item-stack-height": `${ROW.a1}px` }, stacking: { enabled: true, maxLanes: 2 } };
}));
const markers = computed<TimelineMarker[]>(() => {
  const at = Math.round(playheadSec.value * 1000);
  const css = { "--item-background": "#f43f5e", "--item-marker-width": "2px" };
  return [
    { id: "playhead", type: "marker", start: at, className: "playhead", cssVariables: css },
    { id: "playhead-ruler", type: "marker", group: "_timestamps", start: at, className: "playhead", cssVariables: css },
  ];
});

function rulerLabel(ts: number, scale: { unit: string; step: number }) {
  if (ts < 0) return "";
  const s = ts / 1000;
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  const fine = scale.unit === "seconds" && scale.step < 1;
  return `${m}:${(fine ? rest.toFixed(1) : String(Math.round(rest))).padStart(fine ? 4 : 2, "0")}`;
}
function tc(sec: number) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, "0")}`;
}
function spillWidth(item: DeskItem, sec: number) {
  return `${Math.min(100, ((sec * 1000) / Math.max(1, item.end - item.start)) * 100)}%`;
}

function clipAt(sec: number) {
  for (const cl of props.clips) {
    const p = desk.value.places.get(cl.callId);
    if (p && sec >= p.start && sec < p.end) return cl;
  }
  return null;
}
function seekTimeline(sec: number) {
  if (monitorMode.value === "film") {
    if (!filmUrl.value) return;
    const dur = videoEl.value?.duration;
    void seekVideo(Math.min(Number.isFinite(dur) ? dur! : desk.value.totalSec, Math.max(0, sec)));
    return;
  }
  // Source monitor: show the clip under that time, at the matching source second.
  const cl = clipAt(sec) ?? selected.value;
  const src = cl ? sourceAt(cl.callId, sec) : undefined;
  if (!cl || src == null) return;
  if (cl.callId !== selectedId.value) selectClip(cl.callId, src);
  else void seekVideo(src);
}
type ChartEvent = { time: number; event: MouseEvent | PointerEvent; item: DeskItem | TimelineMarker | null; group: TimelineGroup | null };
// Source second of a clip at a desk time, clamped to the clip.
function sourceAt(callId: string, sec: number) {
  const p = desk.value.places.get(callId);
  return p ? p.sourceIn + Math.min(p.end, Math.max(p.start, sec)) - p.start : undefined;
}
function onChartClick({ time, item }: ChartEvent) {
  const sec = time / 1000;
  if (item && item.type === "range") {
    // A sound tail can lie under the next picture: the clicked item decides the clip, not the time.
    if (monitorMode.value === "source") return selectClip(item.callId, sourceAt(item.callId, sec));
    if (item.callId !== selectedId.value) selectClip(item.callId);
  }
  seekTimeline(sec);
}
function onChartDown({ time, item, event }: ChartEvent) {
  if (item || event.button !== 0) return;
  scrubbing.value = true;
  seekTimeline(time / 1000);
}
function onChartMove({ time, event }: ChartEvent) {
  if (!scrubbing.value) return;
  if (!((event as PointerEvent).buttons & 1)) {
    scrubbing.value = false;
    return;
  }
  seekTimeline(time / 1000);
}

function zoom(factor: number) {
  const { start, end } = viewport.value;
  const span = end - start;
  const ph = playheadSec.value * 1000;
  const centre = ph >= start && ph <= end ? ph : (start + end) / 2;
  const s = centre - (centre - start) * factor;
  chart.value?.setViewport(s, s + span * factor);
}
function fit() {
  chart.value?.setViewport(-250, totalMs.value + 400);
}
// While playing, page the view forward when the playhead nears the right edge.
// Page the view along with the playhead at the same zoom; once the film's end is in view, stop paging.
function followPlayhead() {
  const { start, end } = viewport.value;
  const span = end - start;
  const ph = playheadSec.value * 1000;
  if (ph < start || (ph > end - span * 0.04 && end < totalMs.value)) {
    const s = Math.min(ph - span * 0.1, totalMs.value + 3000 - span);
    chart.value?.setViewport(s, s + span);
  }
}

// Without a film the monitor shows sources: start on the first clip.
if (!filmUrl.value && props.clips[0] && !props.focus) selectClip(props.clips[0].callId);
// Another card (the revise dialog) asks for one segment: select it, show it in the film when it is there,
// and scroll the timeline to it (once the chart exists: on opening, the desk mounts after this runs).
let revealCallId: string | null = null;
function revealClip() {
  const p = revealCallId ? desk.value.places.get(revealCallId) : null;
  if (!p || !chart.value) return;
  revealCallId = null;
  const { start, end } = viewport.value;
  const s = p.start * 1000;
  const e = p.end * 1000;
  if (s < start || e > end) {
    const span = Math.max(end - start, e - s + 2000);
    chart.value.setViewport(s - span * 0.15, s + span * 0.85);
  }
}
watch(() => props.focus, (focus) => {
  if (!focus || !props.clips.some(c => c.callId === focus.callId)) return;
  selectClip(focus.callId);
  const p = desk.value.places.get(focus.callId);
  if (filmUrl.value && p && !p.planned) setMode("film", p.start);
  revealCallId = focus.callId;
  void nextTick(revealClip);
}, { immediate: true });
watch(chart, revealClip);

onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  videoEl.value?.pause();
});
</script>

<style lang="scss" scoped>
.cutDesk {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.deskTop {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(320px, 1fr);
  gap: 10px;
  height: 330px;
}

.monitor {
  position: relative;
  min-width: 0;
  border-radius: 6px;
  background: #05070c;
  overflow: hidden;

  video {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
    cursor: pointer;
  }

  .monitorTag {
    position: absolute;
    left: 8px;
    top: 6px;
    padding: 1px 6px;
    border-radius: 3px;
    font-size: 11px;
    color: #e2e8f0;
    background: rgba(15, 23, 42, 0.72);
    pointer-events: none;
  }
}

.monitorEmpty {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #94a3b8;
  font-size: 12px;

  &.small {
    height: 60px;
    border: 1px dashed var(--el-border-color);
    border-radius: 6px;
  }
}

.inspector {
  min-width: 0;
  overflow-y: auto;
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;

  .insHead {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;

    strong {
      min-width: 0;
      word-break: break-all;
    }

    .clipMarks {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-left: auto;
    }
  }

  .insTags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    &:empty {
      display: none;
    }
  }

  .filmNote {
    font-size: 11px;
    color: var(--el-text-color-secondary);
  }

  .speechWarn {
    font-size: 11px;
    color: var(--el-color-warning);
  }

  .edlNote {
    font-size: 11px;
    color: var(--el-color-warning);
  }

  .clipIssues {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: var(--el-color-warning);
  }

  .takePickRow,
  .trimRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 11px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .insActions {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }
}

.sourceBox {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sourceBar {
  position: relative;
  height: 34px;
  border-radius: 4px;
  background: repeating-linear-gradient(90deg, #1e293b 0 9px, #233046 9px 10px);
  cursor: pointer;
  overflow: hidden;

  .win {
    position: absolute;
    box-sizing: border-box;
    font-size: 10px;
    line-height: 14px;
    padding: 0 4px;
    white-space: nowrap;
    overflow: hidden;
    border-radius: 3px;
  }

  .applied {
    top: 2px;
    height: 15px;
    background: #2563eb;
    color: #fff;
  }

  .requested {
    bottom: 2px;
    height: 15px;
    border: 1px dashed #94a3b8;
    color: #cbd5e1;

    &.differs {
      border-color: #f59e0b;
      color: #fbbf24;
    }
  }

  // Marks paint over the windows, see-through; a click still seeks the source.
  .kept {
    top: 0;
    height: 3px;
    padding: 0;
    border-radius: 0;
    background: #22d3ee;
  }

  .speech {
    top: 0;
    bottom: 0;
    padding: 0;
    border-radius: 0;
    background: rgba(253, 224, 71, 0.22);
    box-shadow: inset 1px 0 rgba(253, 224, 71, 0.6), inset -1px 0 rgba(253, 224, 71, 0.6);
  }

  .muted {
    top: 0;
    bottom: 0;
    padding: 0;
    border-radius: 0;
    background: repeating-linear-gradient(135deg, rgba(244, 63, 94, 0.5) 0 3px, transparent 3px 7px);
  }

  .freezeTag {
    position: absolute;
    right: 2px;
    top: 50%;
    transform: translateY(-50%);
    padding: 0 4px;
    border-radius: 3px;
    font-size: 10px;
    line-height: 14px;
    background: rgba(15, 23, 42, 0.85);
    color: #fde047;
  }

  .srcHead {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    margin-left: -1px;
    background: #f43f5e;
  }
}

.sourceScale {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 10px;
  color: var(--el-text-color-secondary);
}

.transport {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  border-radius: 6px;
  background: var(--el-fill-color-light);

  .timecode {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    min-width: 116px;
  }

  .spacer {
    flex: 1;
  }

  .hint {
    color: var(--el-text-color-secondary);
  }
}

.timelineRow {
  display: flex;
  border-radius: 6px;
  overflow: hidden;
  background: #0f1420;
  color: #cbd5e1;
  border: 1px solid #1f2937;
}

.trackHeads {
  flex: 0 0 96px;
  border-right: 1px solid #1f2937;
  font-size: 11px;

  .headRuler {
    height: 22px;
    line-height: 22px;
    padding: 0 6px;
    color: #64748b;
    background: rgba(148, 163, 184, 0.06);
  }

  .trackHead {
    box-sizing: border-box;
    border-top: 1px solid rgba(148, 163, 184, 0.15);
    padding: 3px 6px;
    display: flex;
    align-items: center;
    font-weight: 600;
    color: #e2e8f0;
    cursor: help;

    &.req {
      color: #94a3b8;
      font-weight: 400;
    }

    &.v1 {
      box-shadow: inset 3px 0 #3b82f6;
    }

    &.a1 {
      box-shadow: inset 3px 0 #10b981;
    }

    &.a3 {
      box-shadow: inset 3px 0 #f43f5e;
    }
  }
}

.timelineBox {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  --group-padding-top: 3px;
  --group-padding-bottom: 3px;
  --item-stack-gap: 2px;
  --timestamp-padding-block: 3px;
  --timestamp-line-height: 16px;
  --item-range-border-radius: 3px;
  --group-border-top: 1px solid rgba(148, 163, 184, 0.15);
  --gridline-border-left: 1px solid rgba(148, 163, 184, 0.12);

  :deep(.group-label) {
    display: none;
  }

  :deep(.timestamps) {
    cursor: ew-resize;
  }

  // Ungrouped markers (the playhead) sit above the tracks and let clicks through.
  :deep(.markers) {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }

  :deep(.marker.playhead) {
    contain: none;
    pointer-events: none;
  }

  :deep(.timestamps .marker.playhead)::after {
    content: "";
    position: absolute;
    left: 50%;
    bottom: 0;
    transform: translateX(-50%);
    border: 6px solid transparent;
    border-top: 8px solid #f43f5e;
    border-bottom: 0;
  }

  :deep(.item) {
    opacity: 1;
    color: #fff;
  }

  :deep(.item.v1) {
    background: #2563eb;
  }

  :deep(.item.a1) {
    background: #047857;
  }

  :deep(.item.a3) {
    background: #be123c;
  }

  :deep(.item.req) {
    background: rgba(148, 163, 184, 0.08);
    outline: 1px dashed #64748b;
    outline-offset: -1px;
    color: #94a3b8;
  }

  :deep(.item.req.differs) {
    outline-color: #f59e0b;
    color: #fbbf24;
  }

  :deep(.item.planned) {
    background: #334155;
    outline: 1px dashed #94a3b8;
    outline-offset: -1px;
  }

  :deep(.item.noTake) {
    background: #475569;
    color: #cbd5e1;
  }

  :deep(.item.newTake) {
    box-shadow: inset 0 -3px #f59e0b;
  }

  :deep(.item.missingTake) {
    box-shadow: inset 0 -3px #ef4444;
  }

  :deep(.item.regen) {
    box-shadow: inset 0 3px #ef4444;
  }

  :deep(.item:hover) {
    filter: brightness(1.15);
  }

  :deep(.item.active) {
    outline: 2px solid #fde047;
    outline-offset: -2px;
  }

  // Background marks paint above the clips: see-through, and clicks reach the clip below.
  :deep(.background.speech) {
    background: rgba(253, 224, 71, 0.2);
    box-shadow: inset 1px 0 rgba(253, 224, 71, 0.55), inset -1px 0 rgba(253, 224, 71, 0.55);
    pointer-events: none;
  }

  :deep(.background.freeze) {
    background: repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.35) 0 2px, transparent 2px 5px);
    pointer-events: none;
  }

  :deep(.item.point.jump) {
    --item-point-size: 9px;
    background: #fde047;
    border-radius: 1px;
    transform: translate(-50%, -50%) rotate(45deg);
  }
}

.itemBody {
  position: relative;
  height: 100%;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 4px;
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;

  .itemLabel {
    position: relative;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .spill {
    position: absolute;
    top: 0;
    bottom: 0;
    background: repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.28) 0 4px, transparent 4px 8px);

    &.head {
      left: 0;
      border-right: 1px solid rgba(255, 255, 255, 0.6);
    }

    &.tail {
      right: 0;
      border-left: 1px solid rgba(255, 255, 255, 0.6);
    }
  }

  .itemBadge {
    position: relative;
    flex-shrink: 0;
    padding: 0 4px;
    border-radius: 8px;
    font-size: 10px;
    line-height: 14px;
    background: rgba(15, 23, 42, 0.7);

    &.right {
      margin-left: auto;
    }
  }
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  font-size: 11px;
  color: var(--el-text-color-secondary);

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .sw {
    display: inline-block;
    width: 18px;
    height: 10px;
    border-radius: 2px;

    &.v1 {
      background: #2563eb;
    }

    &.a1 {
      background: #047857;
    }

    &.spill {
      background: #047857 repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.35) 0 3px, transparent 3px 6px);
    }

    &.req {
      outline: 1px dashed #64748b;
      outline-offset: -1px;
    }

    &.req.differs {
      outline-color: #f59e0b;
    }

    &.planned {
      background: #334155;
      outline: 1px dashed #94a3b8;
      outline-offset: -1px;
    }

    &.newTake {
      background: #2563eb;
      box-shadow: inset 0 -3px #f59e0b;
    }

    &.speech {
      background: rgba(253, 224, 71, 0.35);
      box-shadow: inset 1px 0 #fde047, inset -1px 0 #fde047;
    }

    &.jump {
      width: 8px;
      height: 8px;
      margin: 0 5px;
      border-radius: 1px;
      background: #fde047;
      transform: rotate(45deg);
    }

    &.freeze {
      background: #2563eb repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.45) 0 2px, transparent 2px 5px);
    }
  }
}
</style>
