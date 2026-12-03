<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" type="primary" @click.stop="openTimelineDrawer">🎞️ 多轨剪辑台</el-button>
        <el-button size="small" type="success" :loading="busy" @click.stop="triggerReassemble">🔄 重拼 MP4</el-button>
      </div>
    </template>

    <div class="c2dCutCard">
      <div class="qcBar">
        <el-tag size="small" :type="cut.qc?.ok === false ? 'danger' : cut.qc?.ok === true ? 'success' : 'warning'" effect="dark">
          {{ cut.qc?.ok === false ? "⚠ QC 未通过" : cut.qc?.ok === true ? "✓ QC 通过" : cut.hasFinalMp4 ? "成片待质检" : "⏳ 待重拼" }}
        </el-tag>
        <el-tag size="small" type="info">总片长 {{ cut.totalTimelineSec ?? 0 }}s</el-tag>
        <el-tag v-if="cut.qc?.lufs != null" size="small" type="success">{{ cut.qc.lufs }} LUFS</el-tag>
        <el-tag v-if="cut.qc?.avDeltaSec != null" size="small" type="info">ΔAV {{ cut.qc.avDeltaSec }}s</el-tag>
      </div>

      <div v-if="cut.qc?.issues?.length" class="qcIssues" role="alert">
        <div v-for="(issue, idx) in cut.qc.issues" :key="idx">{{ issueText(issue) }}</div>
      </div>
      <details v-if="cut.qc?.reworkRecommendations?.length" class="nodrag nopan"><summary>返修建议</summary><pre>{{ JSON.stringify(cut.qc.reworkRecommendations, null, 2) }}</pre></details>
      <a v-if="cut.qc?.contactSheetUrl" :href="cut.qc.contactSheetUrl" target="_blank" rel="noopener">查看终审接触表</a>
      <audio v-if="cut.qc?.audioCheckUrl" :src="cut.qc.audioCheckUrl" controls preload="none" />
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
        已就绪片段 {{ cut.readyClipsCount ?? 0 }} / {{ cut.totalClipsCount ?? 0 }} · 展开时间轴可精修或 FFmpeg 重拼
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
              :class="{ ready: Boolean(cl.videoRel), muted: cl.muted, lcut: (cl.audioHandleSec ?? 0) > 0 }"
              :style="{ flexGrow: Math.max(1, cl.durationSec || 2) }"
              :title="`${cl.callId} (${cl.durationSec ?? 4}s${cl.audioHandleSec ? ` · L-cut +${cl.audioHandleSec}s` : ''})`" />
          </div>
        </div>
        <div class="trackRowMini">
          <span class="trackTag a2">A2</span>
          <div class="trackBar a2">{{ cut.tracks?.roomToneUrl ? "Room Tone 连续底噪" : "无底噪轨" }}</div>
          <span class="trackTag s1">S1</span>
          <div class="trackBar s1">{{ cut.tracks?.subtitlesEnabled !== false ? "字幕开启" : "字幕关" }}</div>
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
        <el-button size="small" type="success" :loading="busy" @click.stop="triggerReassemble">重拼 MP4</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="drawerVisible" title="Stage 05 多轨剪辑时间轴与声场重拼工作台" width="960px" appendToBody>
    <div class="timelineWorkbench">
      <div class="trackSection">
        <div class="trackTitle">V1 视频主轨 + Take 切换 + A1 对白/L-J-cut 重叠手柄</div>
        <div class="clipsTrack nowheel">
          <div v-for="(cl, idx) in editableClips" :key="cl.callId" class="clipBlock">
            <div class="clipHead">
              <strong>#{{ idx + 1 }} {{ cl.callId }}</strong>
              <el-tag v-if="cl.audioHandleSec > 0" size="small" type="success">L-cut +{{ cl.audioHandleSec }}s</el-tag>
            </div>
            <el-button size="small" text @click="highlightClip(cl)">🔗 反查 Rollout / 分镜 / 资产 / 剧本</el-button>
            <small v-if="cl.rationale">EDL [{{ cl.edlTrimInSec }}–{{ cl.edlTrimOutSec }}s] · {{ cl.transitionIn?.type }} · {{ cl.audioPolicy }}<br />{{ cl.rationale }}</small>
            <el-tag v-if="cl.flaggedForRegen" size="small" type="danger">建议重生成</el-tag>
            <div v-if="cl.takes?.length" class="takePickRow">
              <span>选用 Take</span>
              <el-select
                :modelValue="cl.selectedTakeId || undefined"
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
          <small>重拼保留原生母带锁拍、音频手柄与字幕策略；切点可在上方调整。成片重拼后需重新终审。</small>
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
            <strong>💬 S1 字幕时间轴同步</strong>
            <el-switch v-model="tracksForm.subtitlesEnabled" activeText="开启" />
          </div>
          <small>重拼产出自动写入版本化 `renders/final_vN.mp4` 并保留历史可回退</small>
        </div>
      </div>
    </div>
    <template #footer>
      <el-button @click="drawerVisible = false">关闭</el-button>
      <el-button :loading="busy" @click="saveTimelineOnly">仅保存切点</el-button>
      <el-button type="primary" :loading="busy" @click="saveAndReassemble">🎬 保存并 FFmpeg 重拼成片</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch, watchEffect } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { IconScissors } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInputNumber, ElMessage, ElOption, ElSelect, ElSlider, ElSwitch, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, emitC2dRefresh } from "@toonflow/node-shared/c2dClient";

type ClipTake = {
  takeId: string;
  label: string;
  selected?: boolean;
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
  audioHandleSec: number;
  muted: boolean;
  videoRel?: string | null;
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
    subtitlesEnabled?: boolean;
    roomToneUrl?: string | null;
    masterTrackUrl?: string | null;
    masterTrackTitle?: string | null;
    masterTracks?: { trackId: string; title?: string; mediaUrl?: string | null }[];
  };
  qc?: {
    ok?: boolean | null;
    issues?: (string | Record<string, unknown>)[];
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

const { node, nodeProps, outputs } = useNode({ label: "05 多轨终剪交付" });
const cut = computed<FinalCutData>(() => ((node.data as { c2d?: FinalCutData }).c2d ?? {}));
const selectedVerUrl = ref<string | null>(null);
const previewClean = ref(false);
const flow = useVueFlow();
function issueText(issue: string | Record<string, unknown>) {
  return typeof issue === "string" ? issue : String(issue.notes || issue.message || issue.reason || JSON.stringify(issue));
}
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
  subtitlesEnabled: true,
});

function openTimelineDrawer() {
  editableClips.value = (cut.value.clips ?? []).map(c => ({ ...c }));
  tracksForm.dialogueGainDb = cut.value.tracks?.dialogueGainDb ?? 0;
  tracksForm.roomToneGainDb = cut.value.tracks?.roomToneGainDb ?? -18;
  tracksForm.masterAudioGainDb = cut.value.tracks?.masterAudioGainDb ?? -3;
  tracksForm.roomToneMuted = cut.value.tracks?.roomToneMuted ?? false;
  tracksForm.masterAudioMuted = cut.value.tracks?.masterAudioMuted ?? false;
  tracksForm.subtitlesEnabled = cut.value.tracks?.subtitlesEnabled ?? true;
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

async function saveTimelineOnly() {
  if (!cut.value.projectId) return false;
  if (!validateClips()) return false;
  busy.value = true;
  try {
    await c2dPost("editTimeline", {
      projectId: cut.value.projectId,
      clips: editableClips.value.map(cl => cut.value.assemblyMode === "native" ? { ...cl, muted: false } : cl),
      ...(cut.value.assemblyMode === "native" ? {} : { tracks: { ...tracksForm } }),
    });
    ElMessage.success("Stage 05 多轨入出点与声场参数已保存");
    emitC2dRefresh(cut.value.projectId);
    return true;
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "保存时间轴失败");
    return false;
  } finally {
    busy.value = false;
  }
}

async function triggerReassemble() {
  if (!cut.value.projectId) return;
  busy.value = true;
  try {
    await c2dPost("reassemble", { projectId: cut.value.projectId });
    ElMessage.success("已触发 FFmpeg 多轨终剪重拼任务");
    emitC2dRefresh(cut.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "触发终剪失败");
  } finally {
    busy.value = false;
  }
}

async function saveAndReassemble() {
  const ok = await saveTimelineOnly();
  if (!ok) return;
  await triggerReassemble();
  drawerVisible.value = false;
}

nodeTools.register({
  name: "reassembleFinalCut",
  description: "可选更新 Stage 05 多轨音视频增益并触发 FFmpeg 成片重拼",
  parameters: z.strictObject({
    roomToneGainDb: z.number().optional(),
    dialogueGainDb: z.number().optional(),
    reassemble: z.boolean().optional(),
  }),
  async execute(args) {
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
          align-items: center;
          justify-content: space-between;
          font-size: 12px;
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
