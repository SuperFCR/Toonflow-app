<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" :loading="busy" @click.stop="runAudioOp(card.mediaUrl ? 'reroll_one' : 'generate_one')">
          {{ card.mediaUrl ? "🎲 重抽声线" : "✨ 生成试听" }}
        </el-button>
        <el-button size="small" :loading="busy" @click.stop="fileInputRef?.click()">📤 上传音频</el-button>
        <el-button size="small" @click.stop="openHistory">🕘 {{ card.versionCount ?? 0 }}</el-button>
        <el-button size="small" :type="card.locked ? 'success' : 'default'" @click.stop="toggleLock">
          {{ card.locked ? "🔓 解锁" : "🔒 锁定" }}
        </el-button>
      </div>
    </template>

    <div class="c2dAudioCard">
      <div class="tagBar">
        <el-tag v-if="card.category === 'master_track'" size="small" type="danger" effect="dark">🎵 Phase-0 母带</el-tag>
        <el-tag v-else-if="card.category === 'room_tone'" size="small" type="info">🔁 Room Tone</el-tag>
        <el-tag v-else-if="card.category === 'bgm'" size="small" type="info">🎼 BGM</el-tag>
        <el-tag v-else size="small" type="primary">🎙️ 角色声线</el-tag>
        <el-tag v-if="card.voiceOnly" size="small" type="warning" effect="dark">📞 voice_only</el-tag>
        <el-tag v-if="card.singingVoiceConsistencyAlert && card.category === 'voice'" size="small" type="warning">
          🎵 一致性提醒
        </el-tag>
        <el-tag v-if="card.locked" size="small" type="success">🔒</el-tag>
        <el-tag v-if="card.activeVersionId" size="small" type="info">{{ card.activeVersionId }}</el-tag>
      </div>

      <audio
        v-if="card.mediaUrl"
        ref="audioEl"
        :src="card.mediaUrl"
        controls
        preload="metadata"
        class="audioPlayer nodrag nopan"
        @pointerdown.stop />
      <div v-else class="emptyAudio">
        <span>待生成或上传音频样本 (.wav / .mp3)</span>
        <el-button size="small" type="primary" plain class="nodrag nopan" :loading="busy" @pointerdown.stop @click.stop="runAudioOp('generate_one')">
          生成试听
        </el-button>
      </div>

      <div class="summaryLine">{{ card.summary || card.subtitle }}</div>

      <div v-if="card.lyricCues?.length" class="cuesBox nowheel">
        <div class="cuesHeader">歌词/器乐切轴窗口（点击跳转试听）</div>
        <div
          v-for="(cue, idx) in card.lyricCues.slice(0, 6)"
          :key="idx"
          class="cueRow nodrag nopan"
          @pointerdown.stop
          @click.stop="seekToCue(cue.audioT0)">
          <span class="cueTime">[{{ formatSec(cue.audioT0) }} - {{ formatSec(cue.audioT1) }}]</span>
          <span class="cueKind" :class="{ inst: cue.kind === 'instrumental' }">{{ cue.kind === "instrumental" ? "器乐" : "演唱" }}</span>
          <span class="cueLyric">{{ cue.lyric }}</span>
        </div>
      </div>

      <input ref="fileInputRef" type="file" accept="audio/*" class="hiddenFile nodrag nopan" @change="onUploadAudio" />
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
import { computed, ref, watch, watchEffect } from "vue";
import { IconMusic } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElMessage, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dGet, c2dPost, emitC2dRefresh, getC2dExecutionMode, readFileAsDataUrl } from "@toonflow/node-shared/c2dClient";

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
  status?: string;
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

const { node, nodeProps, outputs } = useNode({ label: "02A 音频母带卡" });
const localCard = ref<AudioCardData | null>(null);
watch(() => (node.data as { c2d?: AudioCardData }).c2d, () => {
  localCard.value = null;
});
const card = computed<AudioCardData>(() => localCard.value ?? ((node.data as { c2d?: AudioCardData }).c2d ?? {}));

watchEffect(() => {
  const st = typeof node.style === "object" && node.style ? (node.style as Record<string, unknown>) : {};
  if (!st.width) node.style = { ...st, width: "312px" };
});

watchEffect(() => {
  const nextVal = JSON.stringify({
    cardId: card.value.cardId,
    title: card.value.title,
    category: card.value.category,
    status: card.value.status,
    summary: card.value.summary,
  });
  if (outputs.value.assetOut?.value !== nextVal) {
    outputs.value = { ...outputs.value, assetOut: { dataType: "STRING", value: nextVal } };
  }
});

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
      executionMode: getC2dExecutionMode(),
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
    if (res.card) localCardOverride(res.card);
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "锁定操作失败");
  } finally {
    busy.value = false;
  }
}

function localCardOverride(next: AudioCardData) {
  localCard.value = { ...card.value, ...next };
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
    if (res.card) localCardOverride(res.card);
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
      executionMode: getC2dExecutionMode(),
    });
    if (res.card) localCardOverride(res.card);
    emitC2dRefresh(card.value.projectId);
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

.c2dAudioCard {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: 7px;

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
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px dashed rgba(148, 163, 184, 0.34);
    background: linear-gradient(145deg, rgba(15, 23, 42, 0.92), rgba(30, 41, 59, 0.84));
    font-size: 11px;
    color: #cbd5e1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .summaryLine {
    font-size: 11px;
    line-height: 1.4;
    color: var(--el-text-color-regular);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .cuesBox {
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 120px;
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
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
  }

  .hiddenFile {
    display: none;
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
