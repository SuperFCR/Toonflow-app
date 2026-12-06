<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button
          v-if="card.status !== 'disabled' && card.status !== 'deferred'"
          size="small"
          :loading="busy"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : '付费媒体：先估价，确认按钮上写着金额'"
          @click.stop="handleDirectReroll">
          {{ card.mediaUrl ? (card.category === "voice" ? "🎲 重抽声线（付费）" : "🎲 重抽（付费）") : "✨ 生成试听（付费）" }}
        </el-button>
        <el-button
          v-if="card.category !== 'master_track' && card.category !== 'room_tone'"
          size="small"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : ''"
          @click.stop="openTweakDialog">✏️ 改词</el-button>
        <el-button size="small" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="fileInputRef?.click()">📤 上传音频（免费）</el-button>
        <el-button size="small" @click.stop="openHistory">🕘 {{ card.versionCount ?? 0 }}</el-button>
        <el-button size="small" :type="card.locked ? 'success' : 'default'" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="toggleLock">
          {{ card.locked ? "🔓 解锁（免费）" : "🔒 锁定（免费）" }}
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
        <el-tag v-if="card.executionMode === 'dry_preview'" size="small" type="info" title="旧离线预演项目留下的占位音频，不是真实生成">旧离线占位</el-tag>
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
        <span>{{ card.status === 'disabled' ? '保留关闭，不参与生成' : card.status === 'deferred' ? '等待镜后回写' : '待生成或上传音频样本 (.wav / .mp3)' }}</span>
        <el-button
          v-if="card.status !== 'disabled' && card.status !== 'deferred'"
          size="small"
          type="primary"
          plain
          class="nodrag nopan"
          :loading="busy"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : '付费媒体：先估价，确认按钮上写着金额'"
          @pointerdown.stop
          @click.stop="runAudioOp('generate_one')">
          生成试听（付费）
        </el-button>
      </div>

      <div class="summaryLine">{{ card.summary || card.subtitle }}</div>
      <c2dProvenance :provenance="card.provenance" :basePrompt="card.basePrompt" :title="card.title || card.cardId" />

      <div v-if="card.lyricCues?.length" class="cuesBox nowheel">
        <div class="cuesHeader">歌词/器乐切轴窗口（点击跳转试听）</div>
        <div
          v-for="(cue, idx) in card.lyricCues"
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

  <el-dialog v-model="historyVisible" :title="`音频版本历史（切换免费） · ${card.title || card.cardId}`" width="520px" appendToBody>
    <div class="audioHistList">
      <div v-for="ver in historyVersions" :key="ver.versionId" class="audioHistRow">
        <span><strong>{{ ver.versionId }}</strong> ({{ ver.sourceType }})</span>
        <audio v-if="ver.mediaUrl" :src="ver.mediaUrl" controls preload="none" class="miniAudio" />
        <el-button size="small" type="primary" :disabled="ver.active || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" :loading="busy" @click="revertVersion(ver.versionId)">
          {{ ver.active ? "当前生效" : "切回（免费）" }}
        </el-button>
      </div>
    </div>
  </el-dialog>

  <el-dialog v-model="tweakVisible" :title="`微调声线提示词并重抽 · ${card.title || card.cardId}`" width="540px" appendToBody>
    <div class="audioTweakBody">
      <div class="modeBar">
        <span class="engineMeta">{{ card.provider || "audio" }} · {{ card.model || "default" }}</span>
        <span class="costHint">重抽是付费媒体，先估价再确认</span>
      </div>
      <div class="sectionLabel">{{ card.basePromptLabel || "底层英文声纹指令" }}</div>
      <div class="basePromptBox">{{ card.basePrompt || card.promptText || "（由 Stage 01 声纹档案自动组装）" }}</div>
      <details v-if="card.provenance?.prompt?.source === 'voice_meta' && card.provenance.prompt.text" class="sentPrompt">
        <summary>当时实际发给声线模型的 prompt</summary>
        <div class="basePromptBox">{{ card.provenance.prompt.text }}</div>
      </details>
      <div class="liveNote">重抽交给 02A 流水线重新生成声线，并带上下面的微调。</div>
      <div v-if="card.promptOverride" class="activeOverrideNote">
        <strong>当前已生效英文微调：</strong>{{ card.promptOverride }}
      </div>
      <el-input
        v-model="promptPatch"
        type="textarea"
        :rows="3"
        placeholder="输入音色/语速/情绪修改说明（支持中文或英文；自动转为英文声线描述）" />
    </div>
    <template #footer>
      <el-button @click="tweakVisible = false">取消</el-button>
      <el-button
        v-if="card.promptOverride || card.promptNote || promptPatch.trim()"
        :loading="busy"
        :disabled="readOnly"
        @click="confirmTweakReroll(true)">清空微调并重抽（付费）</el-button>
      <el-button type="primary" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="confirmTweakReroll(false)">
        按微调重抽（付费，先估价）
      </el-button>
    </template>
  </el-dialog>

  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch, watchEffect } from "vue";
import { IconMusic } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInput, ElMessage, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import {
  c2dGet,
  c2dPost,
  c2dReadOnlyTip,
  emitC2dRefresh,
  isProjectRunningError,
  readFileAsDataUrl,
  useC2dRunState,
} from "@toonflow/node-shared/c2dClient";
import c2dSpendConfirm from "@toonflow/node-shared/c2dSpendConfirm";
import c2dProvenance, { type C2dProvenance } from "@toonflow/node-shared/c2dProvenance";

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
  basePrompt?: string;
  basePromptSource?: string;
  basePromptLabel?: string;
  provenance?: C2dProvenance | null;
  promptOverride?: string;
  promptNote?: string;
  promptText?: string;
  status?: string;
  mediaUrl?: string | null;
  voiceOnly?: boolean;
  singingVoiceConsistencyAlert?: boolean;
  locked?: boolean;
  provider?: string;
  model?: string;
  executionMode?: string;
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
const tweakVisible = ref(false);
const promptPatch = ref("");
// D7: read-only while the project runs; generating costs money, so it goes through the shared estimate + confirm.
const { readOnly } = useC2dRunState(() => card.value.projectId);
const spendConfirm = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spendConfirm");

type PaidOp = "generate_one" | "reroll_one";

function opError(err: unknown, fallback: string) {
  return isProjectRunningError(err) ? c2dReadOnlyTip : err instanceof Error ? err.message : fallback;
}

function formatSec(val?: number | null) {
  return typeof val === "number" && Number.isFinite(val) ? `${val.toFixed(1)}s` : "--";
}

function seekToCue(t0?: number | null) {
  if (!audioEl.value || typeof t0 !== "number") return;
  audioEl.value.currentTime = Math.max(0, t0);
  void audioEl.value.play().catch(() => undefined);
}

/** Estimate → confirm with the amount → cardOp with confirmSpend. Resolves null when the user did not confirm. */
async function confirmPaidAudioOp(op: PaidOp, body: Record<string, unknown>, signal?: AbortSignal) {
  const projectId = card.value.projectId;
  const cardId = card.value.cardId;
  if (!projectId || !cardId) throw new Error("缺少音频卡上下文");
  if (readOnly.value) throw new Error(c2dReadOnlyTip);
  if (!spendConfirm.value) throw new Error("确认窗口没有就绪，没有开始生成");
  const label = op === "generate_one" ? "生成试听" : card.value.category === "voice" ? "重抽声线" : "重抽这条音频";
  const outcome = await spendConfirm.value.run({
    title: `${label} · ${card.value.title || cardId}`,
    actionLabel: label,
    request: { projectId, kind: "cardOp", params: { cardId, op } },
    lines: [
      `${card.value.provider || "audio"} · ${card.value.model || "default"}：生成新版本并设为当前生效版本，旧版本留在历史里，可以免费切回。`,
      "引用这张卡的镜头会标为「条件已变」；之后点「一键出片」会自动重拍它们（付费，先估价确认）。",
    ],
    signal,
    exec: estimateToken => c2dPost<{ card?: AudioCardData }>("cardOp", { projectId, cardId, op, ...body, confirmSpend: true, estimateToken }),
  });
  return outcome.ok ? outcome.result : null;
}

async function runAudioOp(op: PaidOp, extraPrompt?: string, clearPromptOverride = false): Promise<boolean> {
  if (!card.value.projectId || !card.value.cardId || busy.value) return false;
  busy.value = true;
  try {
    const res = await confirmPaidAudioOp(op, {
      ...(extraPrompt ? { promptPatch: extraPrompt } : {}),
      ...(clearPromptOverride ? { clearPromptOverride: true } : {}),
    });
    if (!res) return false;
    if (res.card) localCard.value = { ...card.value, ...res.card };
    ElMessage.success(`音频卡已更新 (${res.card?.activeVersionId || "新版"})`);
    emitC2dRefresh(card.value.projectId);
    return true;
  } catch (err) {
    ElMessage.error(opError(err, "音频生成失败"));
    return false;
  } finally {
    busy.value = false;
  }
}

function handleDirectReroll() {
  void runAudioOp(card.value.mediaUrl ? "reroll_one" : "generate_one");
}

function openTweakDialog() {
  promptPatch.value = card.value.promptNote || card.value.promptOverride || "";
  tweakVisible.value = true;
}

async function confirmTweakReroll(clearOverride = false) {
  const raw = clearOverride ? "" : promptPatch.value.trim();
  const shouldClear = clearOverride || (!raw && Boolean(card.value.promptOverride || card.value.promptNote));
  const done = await runAudioOp(
    card.value.mediaUrl ? "reroll_one" : "generate_one",
    raw || undefined,
    shouldClear,
  );
  if (done) tweakVisible.value = false;
}

async function onUploadAudio(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || !card.value.projectId || !card.value.cardId || readOnly.value) return;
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
    ElMessage.error(opError(err, "上传失败"));
  } finally {
    busy.value = false;
  }
}

async function toggleLock() {
  if (!card.value.projectId || !card.value.cardId || readOnly.value) return;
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
    ElMessage.error(opError(err, "锁定操作失败"));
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
  if (!card.value.projectId || !card.value.cardId || readOnly.value) return;
  busy.value = true;
  try {
    const res = await c2dPost<{ card?: AudioCardData }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op: "revert_version",
      versionId,
    });
    if (res.card) localCardOverride(res.card);
    ElMessage.success(`已切回 ${versionId}（免费）`);
    await openHistory();
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(opError(err, "版本回退失败"));
  } finally {
    busy.value = false;
  }
}

nodeTools.register({
  name: "audioCardOp",
  description:
    "操作此 02A 音频/歌唱母带卡。generate_one / reroll_one 是付费媒体：界面上先弹估价，用户点带金额的确认按钮才会生成，"
    + "用户不确认就返回 started=false；revert_version（切回历史版本）和 lock_card（锁定/解锁）免费。项目运行中（只读）时全部拒绝。",
  parameters: z.strictObject({
    op: z.enum(["generate_one", "reroll_one", "revert_version", "lock_card"]),
    promptPatch: z.string().optional(),
    clearPromptOverride: z.boolean().optional(),
    versionId: z.string().optional(),
    locked: z.boolean().optional(),
  }),
  async execute(args, { signal }) {
    const projectId = card.value.projectId;
    const cardId = card.value.cardId;
    if (!projectId || !cardId) throw new Error("缺少音频卡上下文");
    if (readOnly.value) throw new Error(c2dReadOnlyTip);
    if (args.op === "generate_one" || args.op === "reroll_one") {
      const res = await confirmPaidAudioOp(args.op, {
        ...(args.promptPatch ? { promptPatch: args.promptPatch } : {}),
        ...(args.clearPromptOverride ? { clearPromptOverride: true } : {}),
      }, signal);
      if (!res) return { started: false, message: "用户没有确认，没有生成，也没有花钱。" };
      if (res.card) localCardOverride(res.card);
      emitC2dRefresh(projectId);
      return { started: true, ...res };
    }
    const res = await c2dPost<{ card?: AudioCardData }>("cardOp", {
      projectId,
      cardId,
      op: args.op,
      ...(args.versionId ? { versionId: args.versionId } : {}),
      ...(args.locked === undefined ? {} : { locked: args.locked }),
    });
    if (res.card) localCardOverride(res.card);
    emitC2dRefresh(projectId);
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

.audioTweakBody {
  display: flex;
  flex-direction: column;
  gap: 10px;

  .modeBar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    .engineMeta {
      font-size: 12px;
      color: var(--el-text-color-secondary);
      font-family: monospace;
    }

    .costHint {
      font-size: 12px;
      color: var(--el-color-warning-dark-2);
    }
  }

  .sectionLabel {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
  }

  .basePromptBox {
    max-height: 120px;
    overflow-y: auto;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid var(--el-border-color-lighter);
    background: var(--el-fill-color-lighter);
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
  }

  .activeOverrideNote {
    padding: 6px 10px;
    border-radius: 6px;
    font-size: 12px;
    background: var(--el-color-primary-light-9);
    border: 1px solid var(--el-color-primary-light-7);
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
.sentPrompt {
  margin: 4px 0 8px;

  summary {
    cursor: pointer;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }
}
.liveNote {
  margin: 2px 0 8px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
