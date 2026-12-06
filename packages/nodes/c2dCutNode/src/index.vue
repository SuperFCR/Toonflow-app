<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" type="primary" @click.stop="openTimelineDrawer">🎞️ 多轨剪辑台</el-button>
        <el-button size="small" type="success" :loading="busy" @click.stop="triggerReassemble()">📤 导出成片</el-button>
      </div>
    </template>

    <div class="c2dCutCard">
      <div class="qcBar">
        <el-tag size="small" :type="qcTagType" effect="dark">{{ qcTagText }}</el-tag>
        <el-tag v-if="cut.filmDurationSec != null" size="small" type="info" :title="lengthTitle">成片 {{ fmtSec(cut.filmDurationSec) }}s</el-tag>
        <el-tag v-else size="small" type="info" title="按切点累加，没算 05 的自动取窗和帧对齐">按切点累加 {{ cut.totalTimelineSec ?? 0 }}s</el-tag>
        <el-tag v-if="cut.qc?.lufs != null" size="small" type="success">{{ cut.qc.lufs }} LUFS</el-tag>
        <el-tag v-if="cut.qc?.avDeltaSec != null" size="small" type="info">ΔAV {{ cut.qc.avDeltaSec }}s</el-tag>
      </div>
      <div v-if="cut.qc?.checks?.length" class="qcChecks">
        <span v-for="ck in cut.qc.checks" :key="ck.key" :class="ck.status" :title="checkTitle(ck)">{{ ck.label }} {{ checkStatusText(ck) }}</span>
      </div>

      <div v-if="cut.qc?.issues?.length" class="qcIssues" role="alert">
        <div
          v-for="(issue, idx) in cut.qc.issues"
          :key="idx"
          class="nodrag nopan"
          :class="{ clamped: !qcExpanded }"
          :title="qcExpanded ? '点击收起' : '点击展开全文'"
          @click.stop="qcExpanded = !qcExpanded">
          <el-button v-if="issueClip(issue)" size="small" link type="primary" @click.stop="highlightClip(issueClip(issue)!)">定位 {{ issueClip(issue)!.callId }}</el-button>
          {{ issueText(issue) }}
        </div>
      </div>
      <details v-if="cut.qc?.reworkRecommendations?.length" class="nodrag nopan"><summary>返修建议</summary><pre>{{ JSON.stringify(cut.qc.reworkRecommendations, null, 2) }}</pre></details>
      <a v-if="cut.qc?.contactSheetUrl" :href="cut.qc.contactSheetUrl" target="_blank" rel="noopener">查看终审接触表</a>
      <div v-if="cut.qc?.audioCheckUrl" class="qcAudio">
        <span>终审时听的成片音频</span>
        <audio :src="cut.qc.audioCheckUrl" controls preload="none" />
      </div>
      <div v-if="cut.pendingPostAudioCues?.length" role="alert">待补配乐 {{ cut.pendingPostAudioCues.length }} 项</div>
      <details v-if="cut.postAudioCues?.length" class="nodrag nopan"><summary>后期配乐切轴</summary><pre>{{ JSON.stringify(cut.postAudioCues, null, 2) }}</pre></details>
      <el-button v-if="cut.cleanMp4Url" size="small" class="nodrag nopan" @click="previewClean = !previewClean">{{ previewClean ? "切回成片" : "干声对照" }}</el-button>
      <video
        v-if="previewMp4Url"
        :src="previewMp4Url"
        controls
        preload="metadata"
        class="finalVideo nodrag nopan"
        @pointerdown.stop />
      <div v-else class="emptyFinal">
        已选片段 {{ cut.readyClipsCount ?? 0 }} / {{ cut.totalClipsCount ?? 0 }}（其中离线占位 {{ selectedOfflineCount }} 段，未过审 {{ selectedUnreviewedCount }} 段）· 打开剪辑台可微调切点，再导出成片
      </div>

      <div class="multiTrackMini" aria-label="Stage 05 多轨工程时间轴缩略">
        <div class="trackRowMini">
          <span class="trackTag">V1</span>
          <div class="trackLane">
            <div
              v-for="cl in (cut.clips ?? [])"
              :key="cl.callId"
              class="clipTick nodrag nopan"
              role="button"
              tabindex="0"
              @click.stop="highlightClip(cl)"
              @keydown.enter="highlightClip(cl)"
              :class="{ ready: Boolean(cl.videoRel || cl.exportOffListFile), muted: cl.muted, lcut: tickMode(cl) === 'l_cut', jcut: tickMode(cl) === 'j_cut' }"
              :style="{ flexGrow: Math.max(1, tickLength(cl)) }"
              :title="tickTitle(cl)" />
          </div>
        </div>
        <div class="trackRowMini">
          <span class="trackTag a2">A2</span>
          <div class="trackBar a2">{{ cut.tracks?.roomToneUrl ? "Room Tone 连续底噪" : "无底噪轨" }}</div>
          <span class="trackTag s1">S1</span>
          <div class="trackBar s1">{{ subtitleStatusText }}</div>
        </div>
        <div v-if="cut.tracks?.masterTrackUrl || cut.tracks?.masterTrackTitle" class="trackRowMini">
          <span class="trackTag a3">A3</span>
          <div class="trackBar a3">🎵 {{ cut.tracks?.masterTrackTitle || "歌唱母带锁拍" }}</div>
        </div>
      </div>

      <div v-if="cut.versions?.length" class="verStrip nodrag nopan" @pointerdown.stop>
        <el-button
          v-for="ver in cut.versions"
          :key="ver.name"
          size="small"
          :type="isVerSelected(ver) ? 'primary' : 'default'"
          @click.stop="selectedVerUrl = ver.mediaUrl || null">
          {{ ver.label || ver.name }} ({{ ver.sizeMb }}MB)
        </el-button>
      </div>

      <div class="actionBar nodrag nopan" @pointerdown.stop>
        <el-button size="small" type="primary" plain @click.stop="openTimelineDrawer">🎞️ 剪辑台</el-button>
        <el-button size="small" type="success" :loading="busy" @click.stop="triggerReassemble()">导出成片</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="drawerVisible" title="Stage 05 剪辑时间轴 · 调整切点后导出成片" width="960px" appendToBody>
    <div class="timelineWorkbench">
      <div class="trackSection">
        <div class="trackTitle">V1 视频主轨 + Take 切换 + A1 对白/L-J-cut 重叠手柄</div>
        <small v-if="edlNote" class="edlNote">{{ edlNote }}</small>
        <div class="clipsTrack nowheel">
          <div v-for="(cl, idx) in editableClips" :key="cl.callId" class="clipBlock">
            <div class="clipHead">
              <strong>#{{ idx + 1 }} {{ cl.callId }}</strong>
              <span class="clipMarks">
                <el-tag v-if="cl.appliedTransition" size="small" :type="['l_cut', 'j_cut'].includes(cl.appliedTransition.mode || '') ? 'success' : 'info'"
                  :title="transitionTitle(cl)">{{ transitionTagText(cl) }}</el-tag>
                <el-tag v-if="cl.audioHandleSec > 0" size="small" type="info" effect="plain"
                  :title="planHandleTitle(cl)">02B 计划·出点声音手柄 +{{ cl.audioHandleSec }}s</el-tag>
              </span>
            </div>
            <small v-if="overlapNote(cl)" class="filmNote">{{ overlapNote(cl) }}</small>
            <small v-for="line in filmLines(cl)" :key="line" class="filmNote">{{ line }}</small>
            <el-button size="small" text @click="highlightClip(cl)">🔗 反查 Rollout / 分镜 / 资产 / 剧本</el-button>
            <small v-if="cl.rationale">EDL [{{ cl.edlTrimInSec }}–{{ cl.edlTrimOutSec }}s] · {{ cl.transitionIn?.type }} · {{ cl.audioPolicy }}<br />{{ cl.rationale }}</small>
            <el-tag v-if="cl.flaggedForRegen" size="small" type="danger">建议重生成</el-tag>
            <div v-if="cl.takes?.length" class="takePickRow">
              <span>选用 Take</span>
              <el-select
                :modelValue="cl.selectedTakeId || undefined"
                :placeholder="cl.exportOffListFile ? `成片在用列表外的片段 ${cl.exportOffListFile}` : '请选择'"
                size="small"
                style="flex: 1"
                @change="(tid: string) => switchClipTake(cl.callId, tid)">
                <el-option v-for="t in cl.takes" :key="t.takeId" :label="t.label" :value="t.takeId" />
              </el-select>
            </div>
            <div class="trimRow">
              <span>入点(s)</span>
              <el-input-number v-model="cl.inSec" size="small" :min="0" :max="14" :step="0.2" />
              <span>出点(s)</span>
              <el-input-number v-model="cl.outSec" size="small" :min="0.4" :max="cl.maxDurationSec || 15" :step="0.2" />
              <el-switch v-if="cut.assemblyMode !== 'native'" v-model="cl.muted" activeText="静音" />
            </div>
          </div>
        </div>
      </div>

      <div v-if="cut.assemblyMode === 'native'" class="audioTracksGrid">
        <div class="audioBusCard">
          <strong>原生 EDL 音轨策略</strong>
          <small>导出时沿用原生母带锁拍、音频手柄与字幕策略；切点可在上方调整。导出后需要重新终审。</small>
          <audio v-if="cut.tracks?.roomToneUrl" :src="cut.tracks.roomToneUrl" controls preload="none" class="busAudio" />
          <div v-for="track in cut.tracks?.masterTracks || []" :key="track.trackId"><span>{{ track.title }}</span><audio v-if="track.mediaUrl" :src="track.mediaUrl" controls preload="none" class="busAudio" /></div>
        </div>
      </div>
      <div v-else class="audioTracksGrid">
        <div class="audioBusCard">
          <strong>🎙️ A1 对白主轨增益 ({{ tracksForm.dialogueGainDb }} dB)</strong>
          <el-slider v-model="tracksForm.dialogueGainDb" :min="-24" :max="6" :step="1" />
        </div>
        <div class="audioBusCard">
          <div class="busHead">
            <strong>🔁 A2 群组循环 Room Tone ({{ tracksForm.roomToneGainDb }} dB)</strong>
            <el-switch v-model="tracksForm.roomToneMuted" activeText="静音" />
          </div>
          <el-slider v-model="tracksForm.roomToneGainDb" :min="-40" :max="0" :step="1" />
          <audio v-if="cut.tracks?.roomToneUrl" :src="cut.tracks.roomToneUrl" controls preload="none" class="busAudio" />
        </div>
        <div class="audioBusCard">
          <div class="busHead">
            <strong>🎵 A3 歌唱母带锁拍轨 ({{ tracksForm.masterAudioGainDb }} dB)</strong>
            <el-switch v-model="tracksForm.masterAudioMuted" activeText="静音" />
          </div>
          <el-slider v-model="tracksForm.masterAudioGainDb" :min="-36" :max="6" :step="1" />
          <div v-for="track in cut.tracks?.masterTracks || []" :key="track.trackId"><span>{{ track.title }}</span><audio v-if="track.mediaUrl" :src="track.mediaUrl" controls preload="none" class="busAudio" /></div>
        </div>
        <div class="audioBusCard">
          <div class="busHead">
            <strong>💬 S1 字幕：Offline Mode 不烧字幕</strong>
          </div>
          <small>每次导出都会另存一个编号版本 `renders/final_vN.mp4`，可在版本条里对比预览（暂不支持一键回退）</small>
        </div>
      </div>
    </div>
    <template #footer>
      <el-button @click="drawerVisible = false">关闭</el-button>
      <el-button :loading="busy" @click="saveTimelineOnly">仅保存切点</el-button>
      <el-button type="primary" :loading="busy" @click="saveAndReassemble">🎬 保存切点并导出成片</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch, watchEffect } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { IconScissors } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInputNumber, ElMessage, ElMessageBox, ElOption, ElSelect, ElSlider, ElSwitch, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, emitC2dRefresh } from "@toonflow/node-shared/c2dClient";

type ClipTake = {
  takeId: string;
  label: string;
  selected?: boolean;
};

type AppliedTransition = {
  mode?: string | null;
  fromCallId?: string | null;
  label?: string | null;
  requestedOverlapSec?: number | null;
  actualOverlapSec?: number | null;
  motivation?: string | null;
};

type QcCheck = {
  key: string;
  label: string;
  status: "passed" | "warning" | "failed" | "needs_confirmation" | "not_run";
  source?: string | null;
  avDeltaSec?: number | null;
  truePeakDbfs?: number | null;
  issues?: unknown[];
  warnCount?: number;
  failCount?: number;
  framesChecked?: number | null;
  audioChecked?: boolean | null;
  flaggedChecks?: string[];
  matchesFilm?: boolean | null;
  summary?: string | null;
};

type TimelineClip = {
  upstreamRolloutNodeId?: string;
  upstreamBeatNodeIds?: string[];
  upstreamCardIds?: string[];
  edlTrimInSec?: number;
  edlTrimOutSec?: number;
  transitionIn?: { type?: string };
  audioPolicy?: string;
  rationale?: string;
  flaggedForRegen?: boolean;
  callId: string;
  selectedTakeId?: string | null;
  takes?: ClipTake[];
  inSec: number;
  outSec: number;
  maxDurationSec?: number;
  durationSec?: number;
  trimSource?: "studio" | "current_final_cut" | "edl" | "none";
  // The current film (from its report): applied trim while its take is kept, position, join to the previous segment.
  inFilm?: boolean;
  filmTakeKept?: boolean;
  // The film's take file is not in this project (re-export is refused until it is synced back).
  filmTakeUnresolved?: boolean;
  // The export will use a different take from the film (newer Studio pick).
  exportChangesTake?: boolean;
  appliedInSec?: number | null;
  appliedOutSec?: number | null;
  appliedReason?: string | null;
  appliedReasonLabel?: string | null;
  filmStartSec?: number | null;
  filmEndSec?: number | null;
  filmTimingSource?: "report" | "report_audio" | "estimated" | null;
  appliedTransition?: AppliedTransition | null;
  // 02B's planned audio handle: a plan, not what the film did.
  audioHandleSec: number;
  muted: boolean;
  videoRel?: string | null;
  exportOffListFile?: string | null;
  selectedExecutionMode?: string | null;
  selectedReviewStatus?: string | null;
};

type FinalVersion = {
  name: string;
  label?: string;
  isCurrentFinal?: boolean;
  mediaUrl?: string;
  sizeMb?: number;
};

type FinalCutData = {
  projectId?: string;
  assemblyMode?: "native" | "dry_preview";
  finalMp4Url?: string | null;
  cleanMp4Url?: string | null;
  postAudioCues?: Record<string, unknown>[];
  pendingPostAudioCues?: Record<string, unknown>[];
  edlSummary?: Record<string, unknown>;
  hasFinalMp4?: boolean;
  totalTimelineSec?: number;
  filmDurationSec?: number | null;
  edlFile?: string | null;
  readyClipsCount?: number;
  totalClipsCount?: number;
  versions?: FinalVersion[];
  clips?: TimelineClip[];
  tracks?: {
    dialogueGainDb?: number;
    roomToneGainDb?: number;
    masterAudioGainDb?: number;
    roomToneMuted?: boolean;
    masterAudioMuted?: boolean;
    subtitlesEnabled?: boolean | null;
    subtitlesSource?: string;
    roomToneUrl?: string | null;
    masterTrackUrl?: string | null;
    masterTrackTitle?: string | null;
    masterTracks?: { trackId: string; title?: string; mediaUrl?: string | null }[];
  };
  qc?: {
    ok?: boolean | null;
    status?: "passed" | "failed" | "unknown" | "not_applicable";
    label?: string;
    previewOnly?: boolean;
    issues?: (string | Record<string, unknown>)[];
    checks?: QcCheck[];
    reworkRecommendations?: Record<string, unknown>[];
    contactSheetUrl?: string | null;
    audioCheckUrl?: string | null;
    lufs?: number | null;
    avDeltaSec?: number | null;
  };
};

defineOptions({
  inheritAttrs: false,
  icon: IconScissors,
  handles: [
    { id: "takesIn", type: "target", dataType: "*", label: "Stage 04 选定片段输入" },
    { id: "cutOut", type: "source", dataType: "*", label: "终剪成片输出" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps, outputs } = useNode({ label: "05 剪辑导出" });
const cut = computed<FinalCutData>(() => ((node.data as { c2d?: FinalCutData }).c2d ?? {}));
const selectedVerUrl = ref<string | null>(null);
const previewClean = ref(false);
// Final-review text can be a long paragraph; show 3 lines until clicked.
const qcExpanded = ref(false);
const flow = useVueFlow();
const DIMENSION_LABELS: Record<string, string> = {
  character_count_blocking: "人物数量与站位",
  scene_wall_plausibility: "场景是否合理",
  facial_acting_eyeline: "表演与视线",
  edit_rhythm_audio_continuity: "剪辑节奏与声音连贯",
};
const VERDICT_LABELS: Record<string, string> = { warn: "提醒", warning: "提醒", fail: "未通过", failed: "未通过" };
function issueText(issue: string | Record<string, unknown>) {
  if (typeof issue === "string") return issue;
  const body = String(issue.notes || issue.message || issue.reason || JSON.stringify(issue));
  const dim = issue.dimension ? DIMENSION_LABELS[String(issue.dimension)] || String(issue.dimension) : "";
  const verdict = VERDICT_LABELS[String(issue.verdict || "").toLowerCase()] || "";
  // A call row gets a "定位 <call>" button; name the call in the text only when no clip matches it.
  const who = issue.call_id ? (issueClip(issue) ? "" : String(issue.call_id)) : dim;
  const head = [who, verdict].filter(Boolean).join(" · ");
  return head ? `${head}：${body}` : body;
}
function issueClip(issue: string | Record<string, unknown>) {
  if (typeof issue === "string" || !issue.call_id) return null;
  return (cut.value.clips ?? []).find(c => c.callId === issue.call_id) ?? null;
}

const fmtSec = (v: number | null | undefined) => (v == null ? "?" : String(Math.round(v * 100) / 100));
const lengthTitle = computed(() => {
  const req = cut.value.totalTimelineSec;
  return `05 记录的成片时长。按切点累加是 ${req ?? "?"}s（没算 05 的自动取窗和帧对齐）`;
});
const CHECK_STATUS_TEXT: Record<QcCheck["status"], string> = {
  passed: "通过", warning: "有提醒", failed: "未通过", needs_confirmation: "待人工确认", not_run: "未运行",
};
const VERIFY_CHECK_LABELS: Record<string, string> = { visual_integrity: "画面完整", continuity: "跨镜一致", audio_edit: "声音剪辑" };
function checkStatusText(ck: QcCheck) {
  const base = CHECK_STATUS_TEXT[ck.status] || ck.status;
  if (ck.key === "final_cut_verify" && ck.status !== "not_run" && ck.matchesFilm === false) return `${base}（核的是旧成片）`;
  return base;
}
function checkTitle(ck: QcCheck) {
  const parts = [ck.source ? `来源 ${ck.source}` : "没有找到报告"];
  if (ck.avDeltaSec != null) parts.push(`音画差 ${ck.avDeltaSec}s`);
  if (ck.truePeakDbfs != null) parts.push(`真峰值 ${ck.truePeakDbfs} dBFS`);
  if (ck.issues?.length) parts.push(`问题 ${ck.issues.length} 条`);
  if (ck.warnCount) parts.push(`提醒 ${ck.warnCount} 条`);
  if (ck.failCount) parts.push(`未通过 ${ck.failCount} 条`);
  if (ck.framesChecked != null) parts.push(`看了 ${ck.framesChecked} 帧`);
  if (ck.audioChecked) parts.push("听了声音");
  if (ck.flaggedChecks?.length) parts.push(`有问题的项：${ck.flaggedChecks.map(k => VERIFY_CHECK_LABELS[k] || k).join("、")}`);
  if (ck.status === "needs_confirmation") parts.push(ck.key === "g6_physical" ? "有测量没拿到结果，需要人工确认" : "判官没有给出可用结论，需要人工确认");
  if (ck.matchesFilm === true) parts.push("核的就是当前成片");
  if (ck.matchesFilm == null && ck.key === "final_cut_verify" && ck.status !== "not_run") parts.push("无法确认核的是不是当前成片");
  if (ck.summary) parts.push(ck.summary);
  return parts.join(" · ");
}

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
function transitionText(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  if (!tr) return "";
  const ov = tr.actualOverlapSec ?? 0;
  return ["l_cut", "j_cut"].includes(tr.mode || "") && ov > 0 ? `${tr.label} +${fmtSec(ov)}s` : tr.label || tr.mode || "";
}
function transitionTagText(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  if (!tr) return "";
  return tr.mode === "opening" ? "成片：片头" : `成片·接上一段：${transitionText(cl)}`;
}
function transitionTitle(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  if (!tr) return "";
  const from = tr.fromCallId ? `从 ${tr.fromCallId} 接进来` : "";
  return [from, tr.motivation ? `剪辑动机：${tr.motivation}` : ""].filter(Boolean).join(" · ");
}
// 02B's handle extends this clip's sound past its out-point, so it shows up on the join into the next clip.
function planHandleTitle(cl: TimelineClip) {
  const next = neighbour(cl, 1);
  const plan = next ? `计划：接 ${next.callId} 时声音延后 ${cl.audioHandleSec}s 切（L-cut）` : "计划：最后一段，后面没有可接的片段";
  if (!cl.inFilm) return plan;
  // The join out of this clip in the film is the one whose previous clip is this clip (the film's order may differ).
  const joined = (cut.value.clips ?? []).find(c => c.appliedTransition?.fromCallId === cl.callId);
  if (joined) return `${plan}；成片里接 ${joined.callId} 时实际是：${transitionText(joined) || "?"}`;
  if (next?.appliedTransition && !next.appliedTransition.fromCallId) return `${plan}；成片里接 ${next.callId} 时实际是：${transitionText(next) || "?"}`;
  return `${plan}；成片里这段后面接的片段不在当前计划里`;
}
function tickTitle(cl: TimelineClip) {
  if (cl.inFilm) {
    const pos = cl.filmStartSec != null ? ` · 成片 ${fmtSec(cl.filmStartSec)}–${fmtSec(cl.filmEndSec)}s` : "";
    const join = cl.appliedTransition?.mode === "opening" ? "片头" : `接上一段：${transitionText(cl) || "?"}`;
    return `${cl.callId}${pos} · ${join}`;
  }
  const prev = neighbour(cl, -1);
  return `${cl.callId} (${cl.durationSec ?? 4}s${prev?.audioHandleSec ? ` · 计划从 ${prev.callId} L-cut +${prev.audioHandleSec}s 接进来` : ""})`;
}
function overlapNote(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  const req = tr?.requestedOverlapSec ?? 0;
  const act = tr?.actualOverlapSec ?? 0;
  if (!tr || tr.mode === "opening" || req <= 0 || Math.abs(req - act) < 0.01) return "";
  return `接上一段时要求声音重叠 ${fmtSec(req)}s，成片实际 ${fmtSec(act)}s${act <= 0 ? "，落成了硬切" : ""}`;
}
const TRIM_SOURCE_TEXT: Record<string, string> = {
  studio: "你保存的切点", current_final_cut: "成片手动指定", edl: "剪辑表要求",
};
// Without an EDL row the in/out shown are the planned length; stage 05 picks its own window from it.
function trimSourceText(cl: TimelineClip) {
  if (cl.trimSource === "none") {
    if (cut.value.edlFile === "edit_decision_plan.json") return "剪辑表里没有这段，按计划时长";
    if (cut.value.edlFile === "edit_plan.json") return "旧剪辑表不读，按计划时长";
    return "没有剪辑表，按计划时长";
  }
  return TRIM_SOURCE_TEXT[cl.trimSource || "edl"] || "要求";
}
const TIMING_TEXT: Record<string, string> = {
  report: "按报告", report_audio: "按报告换算", estimated: "推算：按实际切点累加，未做帧对齐",
};
function filmLines(edited: TimelineClip) {
  // Compare with the values the desk was opened with, not the ones being edited.
  const cl = (cut.value.clips ?? []).find(c => c.callId === edited.callId) ?? edited;
  if (!cl.inFilm) return [];
  const lines: string[] = [];
  const req = `${trimSourceText(cl)} ${fmtSec(cl.inSec)}–${fmtSec(cl.outSec)}s`;
  const applied = cl.appliedInSec != null && cl.appliedOutSec != null
    ? `成片实际 ${fmtSec(cl.appliedInSec)}–${fmtSec(cl.appliedOutSec)}s${cl.appliedReasonLabel ? `（${cl.appliedReasonLabel}）` : ""}`
    : "";
  // Stage 05 locks these to the song master before it reads any saved cut.
  const masterLocked = cl.appliedReason === "master_audio_sync_locked";
  if (cl.filmTakeUnresolved) {
    lines.push("成片用的 take 文件不在本项目里，同步回来之前不能重新导出");
    if (applied) lines.push(applied);
  } else if (cl.exportChangesTake) {
    const picked = cl.takes?.find(t => t.takeId === cl.selectedTakeId)?.label;
    lines.push(`成片里这段用的是另一条 take，下次导出换成${picked ? `「${picked}」` : "新选的 take"}`);
  } else if (applied) {
    const same = Math.abs((cl.appliedInSec ?? 0) - cl.inSec) < 0.02 && Math.abs((cl.appliedOutSec ?? 0) - cl.outSec) < 0.02;
    if (same) lines.push(applied);
    else if (cl.trimSource === "studio" && !masterLocked) lines.push(`${applied}；下次导出改用你保存的 ${fmtSec(cl.inSec)}–${fmtSec(cl.outSec)}s`);
    else lines.push(`${req} → ${applied}`);
  }
  if (masterLocked) lines.push("这段跟歌曲母带锁定，改切点导出时不会生效");
  if (cl.filmStartSec != null) {
    lines.push(`在成片 ${fmtSec(cl.filmStartSec)}–${fmtSec(cl.filmEndSec)}s（${TIMING_TEXT[cl.filmTimingSource || ""] || "来源未知"}）`);
  }
  return lines;
}
const edlNote = computed(() => {
  if (cut.value.assemblyMode !== "native") return "";
  const tail = cut.value.filmDurationSec != null ? "；下面的「成片实际」是这版成片真正用的切点" : "";
  const auto = "切点由 05 从计划时长出发自动决定（留气口、切在静音处或保住台词尾音）";
  if (cut.value.edlFile === "edit_plan.json") return `剪辑表是旧文件名 edit_plan.json，重新导出不会读它，${auto}${tail}`;
  if (!cut.value.edlFile) return `这个项目没有剪辑决策表，${auto}${tail}`;
  return "";
});
function highlightClip(clip: TimelineClip) {
  const wanted = new Set(["c2d_script_01", `c2d_${clip.upstreamRolloutNodeId || `rollout_${clip.callId}`}`,
    ...(clip.upstreamBeatNodeIds || []).map(id => `c2d_${id}`), ...(clip.upstreamCardIds || []).map(id => `c2d_02a_${id}`)]);
  const matched: string[] = [];
  for (const n of flow.nodes.value) {
    n.selected = wanted.has(n.id);
    if (n.selected) matched.push(n.id);
  }
  if (matched.length) void flow.fitView({ nodes: matched, padding: 0.18, maxZoom: 0.92, duration: 260 });
  const missing = [...wanted].filter(id => !matched.includes(id)).length;
  ElMessage.info(`已追溯 ${clip.callId}${missing ? `；${missing} 个关联节点在其他页或场景，请切换顶栏分页查看` : ""}`);
}
watch(() => cut.value.finalMp4Url, () => {
  selectedVerUrl.value = null;
});
const previewMp4Url = computed(() => previewClean.value ? cut.value.cleanMp4Url : selectedVerUrl.value ?? cut.value.finalMp4Url ?? null);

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
const selectedUnreviewedCount = computed(() => (cut.value.clips ?? []).filter(c => c.videoRel && c.selectedExecutionMode !== "dry_preview"
  && String(c.selectedReviewStatus || "").toLowerCase() !== "passed").length);

// The subtitle track only reports what the film actually has; there is no switch (none was ever wired,
// and burning subtitles is decided by the final-cut settings, not by Studio).
const subtitleStatusText = computed(() => {
  if (cut.value.assemblyMode !== "native" || cut.value.qc?.previewOnly) return "Offline Mode 不烧字幕";
  if (!cut.value.hasFinalMp4) return "尚未导出";
  const on = cut.value.tracks?.subtitlesEnabled;
  return on === true ? "成片有字幕" : on === false ? "成片无字幕" : "字幕状态未知";
});

// A dry stitch of placeholder takes has a film but no QC verdict: never show it as passed.
const qcTagType = computed(() => {
  if (cut.value.qc?.status === "not_applicable") return "info";
  return cut.value.qc?.ok === false ? "danger" : cut.value.qc?.ok === true ? "success" : "warning";
});
const qcTagText = computed(() => {
  if (cut.value.qc?.status === "not_applicable") return cut.value.qc.label || "Offline Mode · QC 不适用";
  if (cut.value.qc?.ok === false) return "⚠ QC 未通过";
  if (cut.value.qc?.ok === true) return "✓ QC 通过";
  return cut.value.hasFinalMp4 ? "成片待质检" : "⏳ 尚未导出";
});

function isVerSelected(ver: FinalVersion) {
  if (selectedVerUrl.value) return selectedVerUrl.value === ver.mediaUrl;
  return Boolean(ver.isCurrentFinal);
}

const drawerVisible = ref(false);
const busy = ref(false);
const editableClips = ref<TimelineClip[]>([]);
const tracksForm = reactive({
  dialogueGainDb: 0,
  roomToneGainDb: -18,
  masterAudioGainDb: -3,
  roomToneMuted: false,
  masterAudioMuted: false,
});

function openTimelineDrawer() {
  editableClips.value = (cut.value.clips ?? []).map(c => ({ ...c }));
  tracksForm.dialogueGainDb = cut.value.tracks?.dialogueGainDb ?? 0;
  tracksForm.roomToneGainDb = cut.value.tracks?.roomToneGainDb ?? -18;
  tracksForm.masterAudioGainDb = cut.value.tracks?.masterAudioGainDb ?? -3;
  tracksForm.roomToneMuted = cut.value.tracks?.roomToneMuted ?? false;
  tracksForm.masterAudioMuted = cut.value.tracks?.masterAudioMuted ?? false;
  drawerVisible.value = true;
}

async function switchClipTake(callId: string, takeId: string) {
  if (!cut.value.projectId || !takeId) return;
  busy.value = true;
  try {
    await c2dPost("selectTake", { projectId: cut.value.projectId, callId, takeId });
    const row = editableClips.value.find(c => c.callId === callId);
    if (row) row.selectedTakeId = takeId;
    ElMessage.success(`镜头 ${callId} 已切换至 ${takeId}`);
    emitC2dRefresh(cut.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "切换 Take 失败");
  } finally {
    busy.value = false;
  }
}

function validateClips(): boolean {
  for (const cl of editableClips.value) {
    const maxS = cl.maxDurationSec || 15;
    if (cl.inSec < 0 || cl.outSec <= cl.inSec || cl.outSec > maxS + 0.01) {
      ElMessage.warning(`镜头 ${cl.callId} 入出点须满足 0 <= 入点 < 出点 <= ${maxS}s`);
      return false;
    }
  }
  return true;
}

// Only clips the user actually moved are sent: untouched clips keep following the EDL
// (speech-tail guard and automatic trims stay active instead of being frozen as overrides).
function changedClips(): TimelineClip[] {
  const shown = new Map((cut.value.clips ?? []).map(c => [c.callId, c]));
  // A native cut has no per-clip mute (the EDL audio policy applies), so compare against the value
  // that will be sent; the server also clears leftover preview mutes on save.
  const native = cut.value.assemblyMode === "native";
  return editableClips.value.filter(cl => {
    const orig = shown.get(cl.callId);
    const wantMuted = native ? false : Boolean(cl.muted);
    return !orig || orig.inSec !== cl.inSec || orig.outSec !== cl.outSec || Boolean(orig.muted) !== wantMuted;
  });
}

async function saveTimelineOnly() {
  if (!cut.value.projectId) return false;
  if (!validateClips()) return false;
  busy.value = true;
  try {
    const native = cut.value.assemblyMode === "native";
    const res = await c2dPost<{ changedClips?: string[] }>("editTimeline", {
      projectId: cut.value.projectId,
      clips: changedClips().map(cl => native ? { ...cl, muted: false } : cl),
      ...(native ? {} : { tracks: { ...tracksForm } }),
    });
    const n = res?.changedClips?.length ?? 0;
    ElMessage.success(n ? `已保存 ${n} 个改动过的切点` : "切点没有改动；未改动的片段继续跟随剪辑决策表");
    emitC2dRefresh(cut.value.projectId);
    return true;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "保存时间轴失败");
    return false;
  } finally {
    busy.value = false;
  }
}

// Re-assembly replaces renders/final.mp4, so it always asks first (UI button and assistant tool alike).
// When the assistant asks, the dialog is tied to the tool call: if the call is aborted or times out the
// dialog closes and a late click can no longer start a re-assembly.
async function confirmReassemble(signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return false;
  const message = cut.value.assemblyMode === "native"
    ? "将按当前成片用到的 take 和切点重新导出，并替换当前成片；只叠加你在成片之后改过的选片和切点。不调用 AI、不重新剪辑；配乐只复用已绑定的音频，不生成新配乐，也不消耗额度。导出后需要重新终审。"
    : "将用 Offline Mode 的占位片段导出一版预览，并替换当前预览。预览没有 QC 结论，不能当作成片交付。";
  let onAbort = () => {};
  const aborted = new Promise<false>(resolve => {
    onAbort = () => { ElMessageBox.close(); resolve(false); };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
  try {
    const answered = ElMessageBox.confirm(message, cut.value.assemblyMode === "native" ? "确认导出成片（会替换当前成片）" : "确认导出预览", {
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

async function triggerReassemble(skipConfirm = false) {
  if (!cut.value.projectId) return false;
  if (!skipConfirm && !(await confirmReassemble())) return false;
  busy.value = true;
  try {
    await c2dPost("reassemble", { projectId: cut.value.projectId });
    ElMessage.success("已开始导出成片");
    emitC2dRefresh(cut.value.projectId);
    return true;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "触发终剪失败");
    return false;
  } finally {
    busy.value = false;
  }
}

async function saveAndReassemble() {
  if (!(await confirmReassemble())) return;
  const ok = await saveTimelineOnly();
  if (!ok) return;
  if (await triggerReassemble(true)) drawerVisible.value = false;
}

nodeTools.register({
  name: "reassembleFinalCut",
  description: "可选更新 Stage 05 音轨增益，并按当前选片和切点导出成片（纯程序出片，不调用 AI、不重新剪辑；会替换当前成片，需用户在界面确认）",
  parameters: z.strictObject({
    roomToneGainDb: z.number().optional(),
    dialogueGainDb: z.number().optional(),
    reassemble: z.boolean().optional(),
  }),
  async execute(args, { signal } = {}) {
    if (!cut.value.projectId) throw new Error("缺少 projectId");
    if (args.roomToneGainDb !== undefined || args.dialogueGainDb !== undefined) {
      await c2dPost("editTimeline", {
        projectId: cut.value.projectId,
        tracks: {
          ...(args.roomToneGainDb !== undefined ? { roomToneGainDb: args.roomToneGainDb } : {}),
          ...(args.dialogueGainDb !== undefined ? { dialogueGainDb: args.dialogueGainDb } : {}),
        },
      });
    }
    if (args.reassemble !== false) {
      if (!(await confirmReassemble(signal))) return { reassembled: false, reason: "用户取消了导出或请求已超时" };
      const res = await c2dPost("reassemble", { projectId: cut.value.projectId });
      emitC2dRefresh(cut.value.projectId);
      return res;
    }
    emitC2dRefresh(cut.value.projectId);
    return { saved: true };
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

.c2dCutCard {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: 7px;

  .qcBar {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .qcChecks {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    font-size: 11px;
    color: var(--el-text-color-secondary);

    .passed {
      color: var(--el-color-success);
    }

    .warning {
      color: var(--el-color-warning);
    }

    .failed {
      color: var(--el-color-danger);
    }

    .needs_confirmation {
      color: var(--el-color-warning);
    }
  }

  .qcIssues > div {
    cursor: pointer;

    &.clamped {
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
  }

  .qcAudio {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 11px;
    color: var(--el-text-color-secondary);

    audio {
      width: 100%;
    }
  }

  .finalVideo {
    width: 100%;
    height: 184px;
    background: #090d16;
    border-radius: 6px;
    object-fit: contain;
  }

  .emptyFinal {
    height: 100px;
    border-radius: 6px;
    border: 1px dashed rgba(148, 163, 184, 0.34);
    background: linear-gradient(145deg, rgba(9, 13, 22, 0.94), rgba(30, 41, 59, 0.85));
    color: #94a3b8;
    font-size: 11px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 10px;
    text-align: center;
  }

  .multiTrackMini {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px;
    border-radius: 6px;
    background: rgba(15, 23, 42, 0.55);
    border: 1px solid rgba(148, 163, 184, 0.2);

    .trackRowMini {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;

      .trackTag {
        width: 22px;
        text-align: center;
        border-radius: 3px;
        background: rgba(56, 189, 248, 0.22);
        color: #7dd3fc;
        font-weight: 600;
        flex-shrink: 0;

        &.a2 {
          background: rgba(16, 185, 129, 0.22);
          color: #6ee7b7;
        }

        &.a3 {
          background: rgba(244, 63, 94, 0.22);
          color: #fda4af;
        }

        &.s1 {
          background: rgba(168, 85, 247, 0.22);
          color: #d8b4fe;
        }
      }

      .trackLane {
        flex: 1;
        min-width: 0;
        height: 18px;
        overflow-x: auto;
        display: flex;
        gap: 2px;

        .clipTick {
          flex-shrink: 0;
          min-width: 14px;
          cursor: pointer;
          height: 12px;
          border-radius: 2px;
          background: rgba(100, 116, 139, 0.45);
          border-bottom: 2px solid transparent;

          &.ready {
            background: rgba(56, 189, 248, 0.72);
          }

          &.lcut {
            border-bottom-color: #f59e0b;
          }

          &.jcut {
            border-bottom-color: #a855f7;
          }

          &.muted {
            opacity: 0.4;
          }
        }
      }

      .trackBar {
        flex: 1;
        min-width: 0;
        padding: 1px 6px;
        border-radius: 3px;
        background: rgba(148, 163, 184, 0.16);
        color: #cbd5e1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;

        &.a2 {
          background: rgba(16, 185, 129, 0.14);
        }

        &.a3 {
          background: rgba(244, 63, 94, 0.14);
        }

        &.s1 {
          background: rgba(168, 85, 247, 0.14);
        }
      }
    }
  }

  .verStrip {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .actionBar {
    display: flex;
    gap: 8px;
    justify-content: space-between;
  }
}

.timelineWorkbench {
  display: flex;
  flex-direction: column;
  gap: 16px;

  .trackSection {
    display: flex;
    flex-direction: column;
    gap: 8px;

    .trackTitle {
      font-size: 13px;
      font-weight: 600;
    }

    .edlNote {
      font-size: 12px;
      color: var(--el-color-warning);
    }

    .clipsTrack {
      display: flex;
      gap: 10px;
      overflow-x: auto;
      padding-bottom: 6px;

      .clipBlock {
        min-width: 260px;
        border: 1px solid var(--el-border-color);
        border-radius: 8px;
        padding: 8px;
        background: var(--el-fill-color-lighter);
        display: flex;
        flex-direction: column;
        gap: 8px;

        .clipHead {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 4px 6px;
          font-size: 12px;

          strong {
            min-width: 0;
            word-break: break-all;
          }

          // Long call ids push the marks onto their own line instead of past the block edge.
          .clipMarks {
            display: flex;
            flex-wrap: wrap;
            justify-content: flex-end;
            gap: 4px;
            margin-left: auto;
            max-width: 100%;
          }
        }

        .filmNote {
          font-size: 11px;
          color: var(--el-text-color-secondary);
        }

        .takePickRow {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
        }

        .trimRow {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
          font-size: 11px;
        }
      }
    }
  }

  .audioTracksGrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;

    .audioBusCard {
      border: 1px solid var(--el-border-color-light);
      border-radius: 8px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 12px;

      .busHead {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .busAudio {
        width: 100%;
        height: 32px;
      }
    }
  }
}
</style>
