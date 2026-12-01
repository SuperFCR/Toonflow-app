<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true">
    <div class="c2dCutCard nodrag nopan nowheel" @pointerdown.stop @dblclick.stop>
      <div class="qcBar">
        <el-tag size="small" :type="cut.hasFinalMp4 ? 'success' : 'warning'" effect="dark">
          {{ cut.hasFinalMp4 ? "🎬 成片就绪" : "⏳ 待重拼" }}
        </el-tag>
        <el-tag size="small" type="info">总片长 {{ cut.totalTimelineSec ?? 0 }}s</el-tag>
        <el-tag v-if="cut.qc?.lufs != null" size="small" type="success">{{ cut.qc.lufs }} LUFS</el-tag>
        <el-tag v-if="cut.qc?.avDeltaSec != null" size="small" type="info">ΔAV {{ cut.qc.avDeltaSec }}s</el-tag>
      </div>

      <video v-if="previewMp4Url" :src="previewMp4Url" controls preload="metadata" class="finalVideo" />
      <div v-else class="emptyFinal">
        已就绪片段 {{ cut.readyClipsCount ?? 0 }} / {{ cut.totalClipsCount ?? 0 }} · 点击下方一键 FFmpeg 重拼成片
      </div>

      <div v-if="cut.versions?.length" class="verStrip">
        <el-button
          v-for="ver in cut.versions"
          :key="ver.name"
          size="small"
          :type="selectedVerUrl === ver.mediaUrl ? 'primary' : 'default'"
          @click.stop="selectedVerUrl = ver.mediaUrl || null">
          {{ ver.name }} ({{ ver.sizeMb }}MB)
        </el-button>
      </div>

      <div class="actionBar">
        <el-button size="small" type="primary" @click.stop="openTimelineDrawer">🎞️ 展开多轨剪辑台</el-button>
        <el-button size="small" type="success" :loading="busy" @click.stop="triggerReassemble">一键重拼 MP4</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="drawerVisible" title="Stage 05 多轨剪辑时间轴与声场重拼工作台" width="920px" appendToBody>
    <div class="timelineWorkbench">
      <div class="trackSection">
        <div class="trackTitle">V1 视频主轨 + A1 对白/L-J-cut 重叠手柄（可逐镜微调入出点 trim）</div>
        <div class="clipsTrack">
          <div v-for="(cl, idx) in editableClips" :key="cl.callId" class="clipBlock">
            <div class="clipHead">
              <strong>#{{ idx + 1 }} {{ cl.callId }}</strong>
              <el-tag v-if="cl.audioHandleSec > 0" size="small" type="success">L-cut +{{ cl.audioHandleSec }}s</el-tag>
            </div>
            <div class="trimRow">
              <span>入点(s)</span>
              <el-input-number v-model="cl.inSec" size="small" :min="0" :max="14" :step="0.2" />
              <span>出点(s)</span>
              <el-input-number v-model="cl.outSec" size="small" :min="0.4" :max="15" :step="0.2" />
              <el-switch v-model="cl.muted" activeText="静音" />
            </div>
          </div>
        </div>
      </div>

      <div class="audioTracksGrid">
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
          <audio v-if="cut.tracks?.masterTrackUrl" :src="cut.tracks.masterTrackUrl" controls preload="none" class="busAudio" />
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
import { computed, reactive, ref, watch } from "vue";
import { IconScissors } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInputNumber, ElMessage, ElSlider, ElSwitch, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, emitC2dRefresh } from "@toonflow/node-shared/c2dClient";

type TimelineClip = {
  callId: string;
  inSec: number;
  outSec: number;
  audioHandleSec: number;
  muted: boolean;
  videoRel?: string | null;
};

type FinalCutData = {
  projectId?: string;
  finalMp4Url?: string | null;
  hasFinalMp4?: boolean;
  totalTimelineSec?: number;
  readyClipsCount?: number;
  totalClipsCount?: number;
  versions?: { name: string; mediaUrl?: string; sizeMb?: number }[];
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
  };
  qc?: {
    ok?: boolean;
    lufs?: number | null;
    avDeltaSec?: number | null;
  };
};

defineOptions({
  inheritAttrs: false,
  icon: IconScissors,
  handles: [
    { id: "takesIn", type: "target", dataType: "*", label: "Stage 04 选定片段输入" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps } = useNode({ label: "05 多轨终剪交付" });
const cut = computed<FinalCutData>(() => ((node.data as { c2d?: FinalCutData }).c2d ?? {}));
const selectedVerUrl = ref<string | null>(null);
watch(() => cut.value.finalMp4Url, () => {
  selectedVerUrl.value = null;
});
const previewMp4Url = computed(() => selectedVerUrl.value ?? cut.value.finalMp4Url ?? null);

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

async function saveTimelineOnly() {
  if (!cut.value.projectId) return;
  busy.value = true;
  try {
    await c2dPost("editTimeline", {
      projectId: cut.value.projectId,
      clips: editableClips.value,
      tracks: { ...tracksForm },
    });
    ElMessage.success("Stage 05 多轨入出点与声场参数已保存");
    emitC2dRefresh(cut.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "保存时间轴失败");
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
  await saveTimelineOnly();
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
.c2dCutCard {
  width: 370px;
  display: flex;
  flex-direction: column;
  gap: 8px;

  .qcBar {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .finalVideo {
    width: 100%;
    height: 196px;
    background: #090d16;
    border-radius: 6px;
    object-fit: contain;
  }

  .emptyFinal {
    height: 120px;
    border-radius: 6px;
    background: #090d16;
    color: #94a3b8;
    font-size: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px;
    text-align: center;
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
        min-width: 240px;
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
