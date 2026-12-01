<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true">
    <div class="c2dAudioCard nodrag nopan nowheel" @pointerdown.stop @dblclick.stop>
      <div class="tagBar">
        <el-tag v-if="card.category === 'master_track'" size="small" type="danger" effect="dark">🎵 Phase-0 歌唱母带</el-tag>
        <el-tag v-else-if="card.category === 'room_tone'" size="small" type="info">🔁 群组 Room Tone</el-tag>
        <el-tag v-else size="small" type="primary">🎙️ 角色声线</el-tag>
        <el-tag v-if="card.voiceOnly" size="small" type="warning" effect="dark">📞 voice_only 免图</el-tag>
        <el-tag v-if="card.singingVoiceConsistencyAlert && card.category === 'voice'" size="small" type="warning">
          🎵 演唱一致性提醒
        </el-tag>
        <el-tag v-if="card.locked" size="small" type="success">🔒 已锁</el-tag>
        <el-tag v-if="card.activeVersionId" size="small" type="info">{{ card.activeVersionId }}</el-tag>
      </div>

      <audio v-if="card.mediaUrl" ref="audioEl" :src="card.mediaUrl" controls preload="metadata" class="audioPlayer" />
      <div v-else class="emptyAudio">待生成或上传音频样本 (.wav / .mp3)</div>

      <div class="summaryLine">{{ card.summary || card.subtitle }}</div>

      <div v-if="card.lyricCues?.length" class="cuesBox">
        <div class="cuesHeader">歌词/器乐切轴窗口（点击跳转试听）</div>
        <div
          v-for="(cue, idx) in card.lyricCues.slice(0, 6)"
          :key="idx"
          class="cueRow"
          @click.stop="seekToCue(cue.audioT0)">
          <span class="cueTime">[{{ formatSec(cue.audioT0) }} - {{ formatSec(cue.audioT1) }}]</span>
          <span class="cueKind" :class="{ inst: cue.kind === 'instrumental' }">{{ cue.kind === "instrumental" ? "器乐" : "演唱" }}</span>
          <span class="cueLyric">{{ cue.lyric }}</span>
        </div>
      </div>

      <input ref="fileInputRef" type="file" accept="audio/*" class="hiddenFile" @change="onUploadAudio" />
      <div class="opsRow">
        <el-button size="small" :loading="busy" @click.stop="runAudioOp(card.mediaUrl ? 'reroll_one' : 'generate_one')">
          {{ card.mediaUrl ? "重抽声线" : "生成试听" }}
        </el-button>
        <el-button size="small" :loading="busy" @click.stop="fileInputRef?.click()">上传音频</el-button>
        <el-button size="small" @click.stop="openHistory">历史({{ card.versionCount ?? 0 }})</el-button>
        <el-button size="small" :type="card.locked ? 'success' : 'default'" @click.stop="toggleLock">
          {{ card.locked ? "解锁" : "锁定" }}
        </el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="historyVisible" :title="`音频版本历史 ($0 秒切) · ${card.title || card.cardId}`" width="520px" appendToBody>
    <div class="audioHistList">
      <div v-for="ver in historyVersions" :key="ver.versionId" class="audioHistRow">
        <span><strong>{{ ver.versionId }}</strong> ({{ ver.sourceType }})</span>
        <audio v-if="ver.mediaUrl" :src="ver.mediaUrl" controls preload="none" class="miniAudio" />
        <el-button size="small" type="primary" :disabled="ver.active" :loading="busy" @click="revertVersion(ver.versionId)">
          {{ ver.active ? "当前生效" : "切回" }}
        </el-button>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { IconMusic } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElMessage, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dGet, c2dPost, emitC2dRefresh, readFileAsDataUrl } from "@toonflow/node-shared/c2dClient";

type LyricCue = {
  lineId?: string;
  lyric?: string;
  audioT0?: number | null;
  audioT1?: number | null;
  kind?: string;
};

type AudioCardData = {
  projectId?: string;
  cardId?: string;
  category?: string;
  title?: string;
  subtitle?: string;
  summary?: string;
  mediaUrl?: string | null;
  voiceOnly?: boolean;
  singingVoiceConsistencyAlert?: boolean;
  locked?: boolean;
  versionCount?: number;
  activeVersionId?: string;
  lyricCues?: LyricCue[];
};

type HistoryItem = {
  versionId: string;
  mediaUrl?: string;
  sourceType?: string;
  active?: boolean;
};

defineOptions({
  inheritAttrs: false,
  icon: IconMusic,
  handles: [
    { id: "scriptIn", type: "target", dataType: "*", label: "剧本输入" },
    { id: "assetOut", type: "source", dataType: "*", label: "声轨血缘输出" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps } = useNode({ label: "02A 音频母带卡" });
const localCard = ref<AudioCardData | null>(null);
watch(() => (node.data as { c2d?: AudioCardData }).c2d, () => {
  localCard.value = null;
});
const card = computed<AudioCardData>(() => localCard.value ?? ((node.data as { c2d?: AudioCardData }).c2d ?? {}));

const audioEl = ref<HTMLAudioElement>();
const fileInputRef = ref<HTMLInputElement>();
const busy = ref(false);
const historyVisible = ref(false);
const historyVersions = ref<HistoryItem[]>([]);

function formatSec(val?: number | null) {
  return typeof val === "number" && Number.isFinite(val) ? `${val.toFixed(1)}s` : "--";
}

function seekToCue(t0?: number | null) {
  if (!audioEl.value || typeof t0 !== "number") return;
  audioEl.value.currentTime = Math.max(0, t0);
  void audioEl.value.play().catch(() => undefined);
}

async function runAudioOp(op: "generate_one" | "reroll_one") {
  if (!card.value.projectId || !card.value.cardId) return;
  busy.value = true;
  try {
    const res = await c2dPost<{ card?: AudioCardData }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op,
      executionMode: "dry",
    });
    if (res.card) localCard.value = { ...card.value, ...res.card };
    ElMessage.success(`音频卡已更新 (${res.card?.activeVersionId || "新版"})`);
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "音频生成失败");
  } finally {
    busy.value = false;
  }
}

async function onUploadAudio(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || !card.value.projectId || !card.value.cardId) return;
  busy.value = true;
  try {
    const b64 = await readFileAsDataUrl(file);
    const res = await c2dPost<{ card?: AudioCardData }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op: "upload_override",
      uploadBase64: b64,
      uploadFilename: file.name,
    });
    if (res.card) localCard.value = { ...card.value, ...res.card };
    ElMessage.success("音频上传覆盖成功并已锁定");
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "上传失败");
  } finally {
    busy.value = false;
  }
}

async function toggleLock() {
  if (!card.value.projectId || !card.value.cardId) return;
  busy.value = true;
  try {
    const res = await c2dPost<{ card?: AudioCardData }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op: "lock_card",
      locked: !card.value.locked,
    });
    if (res.card) localCard.value = { ...card.value, ...res.card };
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "锁定操作失败");
  } finally {
    busy.value = false;
  }
}

async function openHistory() {
  if (!card.value.projectId || !card.value.cardId) return;
  historyVisible.value = true;
  const res = await c2dGet<{ versions: HistoryItem[] }>("cardHistory", {
    projectId: card.value.projectId,
    cardId: card.value.cardId,
  });
  historyVersions.value = res.versions || [];
}

async function revertVersion(versionId: string) {
  if (!card.value.projectId || !card.value.cardId) return;
  busy.value = true;
  try {
    const res = await c2dPost<{ card?: AudioCardData }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op: "revert_version",
      versionId,
    });
    if (res.card) localCard.value = { ...card.value, ...res.card };
    await openHistory();
    emitC2dRefresh(card.value.projectId);
  } finally {
    busy.value = false;
  }
}

nodeTools.register({
  name: "audioCardOp",
  description: "操作此 02A 音频/歌唱母带卡 (generate_one / reroll_one / revert_version / lock_card)",
  parameters: z.strictObject({
    op: z.enum(["generate_one", "reroll_one", "revert_version", "lock_card"]),
    versionId: z.string().optional(),
    locked: z.boolean().optional(),
  }),
  async execute(args) {
    if (!card.value.projectId || !card.value.cardId) throw new Error("缺少音频卡上下文");
    const res = await c2dPost<{ card?: AudioCardData }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      ...args,
      executionMode: "dry",
    });
    if (res.card) localCard.value = { ...card.value, ...res.card };
    emitC2dRefresh(card.value.projectId);
    return res;
  },
});
</script>

<style lang="scss" scoped>
.c2dAudioCard {
  width: 320px;
  display: flex;
  flex-direction: column;
  gap: 8px;

  .tagBar {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .audioPlayer {
    width: 100%;
    height: 36px;
  }

  .emptyAudio {
    padding: 10px;
    border-radius: 6px;
    background: var(--el-fill-color-light);
    font-size: 12px;
    text-align: center;
    color: var(--el-text-color-secondary);
  }

  .summaryLine {
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-regular);
  }

  .cuesBox {
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 128px;
    overflow-y: auto;

    .cuesHeader {
      font-size: 11px;
      font-weight: 600;
      color: var(--el-text-color-secondary);
    }

    .cueRow {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      padding: 3px 5px;
      border-radius: 4px;
      cursor: pointer;
      background: var(--el-fill-color-lighter);

      &:hover {
        background: var(--el-color-primary-light-9);
      }

      .cueTime {
        font-family: monospace;
        color: var(--el-color-primary);
        flex-shrink: 0;
      }

      .cueKind {
        padding: 0 4px;
        border-radius: 3px;
        background: var(--el-color-danger-light-9);
        color: var(--el-color-danger);
        flex-shrink: 0;

        &.inst {
          background: var(--el-fill-color);
          color: var(--el-text-color-secondary);
        }
      }

      .cueLyric {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
  }

  .hiddenFile {
    display: none;
  }

  .opsRow {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }
}

.audioHistList {
  display: flex;
  flex-direction: column;
  gap: 10px;

  .audioHistRow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px;
    border: 1px solid var(--el-border-color);
    border-radius: 6px;

    .miniAudio {
      height: 32px;
      width: 220px;
    }
  }
}
</style>
