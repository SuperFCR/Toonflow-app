<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button
          v-if="card.status !== 'disabled' && card.status !== 'deferred'"
          size="small"
          :loading="busy"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : '计费生成：点击后先估价再确认'"
          @click.stop="handleDirectReroll">
          {{ card.mediaUrl ? "重新生成 $" : "生成试听 $" }}
        </el-button>
        <el-button
          v-if="card.category !== 'master_track' && card.category !== 'room_tone'"
          size="small"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : ''"
          @click.stop="openTweakDialog">改提示词</el-button>
        <el-button size="small" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="fileInputRef?.click()">上传替换</el-button>
        <el-button size="small" title="卡片版本" @click.stop="openHistory">版本 {{ card.versionCount ?? 0 }}</el-button>
        <el-button size="small" :type="card.locked ? 'success' : 'default'" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="toggleLock">
          {{ card.locked ? "解锁" : "锁定" }}
        </el-button>
      </div>
    </template>

    <div class="c2dAudioCard">
      <div class="tagBar">
        <el-tag v-if="card.category === 'master_track'" size="small" type="danger" effect="dark">🎵 {{ enumLabel("cardCategory", "master_track") }}</el-tag>
        <el-tag v-else-if="card.category === 'room_tone'" size="small" type="info">🔁 {{ enumLabel("cardCategory", "room_tone") }}</el-tag>
        <el-tag v-else-if="card.category === 'bgm'" size="small" type="info">🎼 {{ enumLabel("cardCategory", "bgm") }}</el-tag>
        <el-tag v-else size="small" type="primary">🎙️ 角色声线</el-tag>
        <el-tag v-if="card.voiceOnly" size="small" type="warning" effect="dark">📞 {{ enumLabel("audioMode", "voice_only") }}</el-tag>
        <el-tag
          v-if="card.singingVoiceConsistencyAlert && card.category === 'voice'"
          size="small"
          type="warning"
          title="该角色在歌曲母带中有演唱段落，重新生成声线时请注意与歌声保持一致">
          含演唱 · 保持声线一致
        </el-tag>
        <el-tag v-if="card.executionMode === 'dry_preview'" size="small" type="info" :title="enumLabel('executionMode', 'dry_preview')">旧版示意</el-tag>
        <el-tag v-if="card.locked" size="small" type="success">🔒</el-tag>
        <el-tag v-if="card.activeVersionId" size="small" type="info" :title="card.activeVersionId">{{ cardVersionLabel(card.activeVersionId) }}</el-tag>
      </div>

      <div v-if="generating" class="progressBar" role="status">⏳ {{ GENERATING_TEXT }}</div>

      <audio
        v-if="card.mediaUrl"
        ref="audioEl"
        :src="toRelativeApiUrl(card.mediaUrl) ?? card.mediaUrl"
        controls
        preload="metadata"
        class="audioPlayer nodrag nopan"
        @pointerdown.stop />
      <div v-else class="emptyAudio">
        <span>{{ card.status === 'disabled' ? '暂不使用，不参与生成' : card.status === 'deferred' ? '等视频拍完后再取' : '待生成，或上传音频样本（.wav / .mp3）' }}</span>
        <el-button
          v-if="card.status !== 'disabled' && card.status !== 'deferred'"
          size="small"
          type="primary"
          plain
          class="nodrag nopan"
          :loading="busy"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : '计费生成：点击后先估价再确认'"
          @pointerdown.stop
          @click.stop="runAudioOp('generate_one')">
          生成试听 $
        </el-button>
      </div>

      <div class="summaryLine">{{ card.summary || card.subtitle }}</div>
      <c2dProvenance :provenance="card.provenance" :basePrompt="card.basePrompt" :title="cardName" />

      <div v-if="card.lyricCues?.length" class="cuesBox nowheel">
        <div class="cuesHeader">歌词和器乐的时间点（点一下试听）</div>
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

  <el-dialog v-model="historyVisible" :title="`卡片版本 · ${cardName}`" width="520px" appendToBody>
    <div class="audioHistList">
      <div v-for="ver in historyVersions" :key="ver.versionId" class="audioHistRow">
        <span :title="[ver.versionId, ver.sourceType].filter(Boolean).join(' · ')"><strong>{{ cardVersionLabel(ver.versionId) }}</strong><template v-if="ver.sourceType"> · {{ enumLabel("cardSource", ver.sourceType) }}</template></span>
        <audio v-if="ver.mediaUrl" :src="toRelativeApiUrl(ver.mediaUrl) ?? ver.mediaUrl" controls preload="none" class="miniAudio" />
        <el-button size="small" type="primary" :disabled="ver.active || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" :loading="busy" @click="revertVersion(ver.versionId)">
          {{ ver.active ? "当前使用" : "启用此版" }}
        </el-button>
      </div>
    </div>
  </el-dialog>

  <el-dialog v-model="tweakVisible" :title="`${isBgmCard ? '编辑配乐提示词' : '编辑声线提示词'} · ${cardName}`" width="540px" appendToBody>
    <div class="audioTweakBody">
      <div class="modeBar">
        <span class="engineMeta" :title="modelKeys">生成模型：{{ modelName }}</span>
        <span class="costHint">计费生成，提交前会先估价确认</span>
      </div>
      <div class="sectionLabel">{{ card.basePromptLabel || (isBgmCard ? "基础配乐描述（英文）" : "基础声线描述（英文）") }}</div>
      <div class="basePromptBox">{{ card.basePrompt || card.promptText || (isBgmCard ? "（暂无记录；生成时将按剧本配乐设定自动编写）" : "（暂无记录；生成时将按剧本角色声线设定自动编写）") }}</div>
      <details v-if="card.provenance?.prompt?.source === 'voice_meta' && card.provenance.prompt.text" class="sentPrompt">
        <summary>上次实际发送的提示词</summary>
        <div class="basePromptBox">{{ card.provenance.prompt.text }}</div>
      </details>
      <div class="liveNote">{{ isBgmCard ? "重新生成配乐时将应用下方的修改说明。" : "重新生成声线时将应用下方的修改说明。" }}</div>
      <div v-if="card.promptOverride" class="activeOverrideNote">
        <strong>当前生效的修改说明（英文）：</strong>{{ stripPromptTag(card.promptOverride) }}
      </div>
      <el-input
        v-model="promptPatch"
        type="textarea"
        :rows="3"
        :placeholder="isBgmCard ? '填写配乐风格、情绪、配器等调整要求（中英文均可）' : '填写声线、语速、情绪等调整要求（中英文均可，将自动译为英文描述）'" />
    </div>
    <template #footer>
      <el-button @click="tweakVisible = false">取消</el-button>
      <el-button
        v-if="card.promptOverride || card.promptNote || promptPatch.trim()"
        :loading="busy"
        :disabled="readOnly"
        @click="confirmTweakReroll(true)">重置并生成</el-button>
      <el-button type="primary" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="confirmTweakReroll(false)">
        按说明生成
      </el-button>
    </template>
  </el-dialog>

  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch, watchEffect } from "vue";
import { IconMusic } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInput, ElMessage, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@code2verse/nodes-scaffold/runtime";
import {
  c2dErrorText,
  c2dGet,
  c2dPost,
  c2dReadOnlyTip,
  emitC2dRefresh,
  isProjectRunningError,
  readFileAsDataUrl,
  toRelativeApiUrl,
  useC2dRunState,
} from "@code2verse/node-shared/c2dClient";
import type { CardSourceChange } from "@code2verse/node-shared/c2dCost";
import c2dSpendConfirm from "@code2verse/node-shared/c2dSpendConfirm";
import c2dProvenance, { type C2dProvenance } from "@code2verse/node-shared/c2dProvenance";
import { cardVersionLabel, enumLabel, hasEnumLabel } from "@code2verse/node-shared/c2dLabels";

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
    { id: "scriptIn", type: "target", dataType: "*", label: "来自剧本" },
    { id: "assetOut", type: "source", dataType: "*", label: "交给用到它的卡" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps, outputs } = useNode({ label: "声音卡" });
const localCard = ref<AudioCardData | null>(null);
watch(() => (node.data as { c2d?: AudioCardData }).c2d, () => {
  localCard.value = null;
});
const card = computed<AudioCardData>(() => localCard.value ?? ((node.data as { c2d?: AudioCardData }).c2d ?? {}));
// The card's name in dialogs and toasts; the card id is never shown.
const cardName = computed(() => card.value.title || (card.value.category ? enumLabel("cardCategory", card.value.category) : "这张卡"));
const isBgmCard = computed(() => card.value.category === "bgm");
// Model display name (raw provider / model keys stay in the title).
const modelKeys = computed(() => [card.value.provider, card.value.model].filter(Boolean).join(" / "));
// "user_ref" only says the current audio was uploaded; it is not the model a re-roll uses.
const modelName = computed(() => {
  const keys = [card.value.model, card.value.provider].filter((v): v is string => Boolean(v) && v !== "user_ref");
  const known = keys.find(v => hasEnumLabel("mediaModel", v));
  return known || keys.length ? enumLabel("mediaModel", known ?? keys[0]) : "默认模型";
});
/** The override as written, without the pipeline's mode tag (EDIT_SELF: / REPLACE_T2I: / REPLACE:). */
const stripPromptTag = (text?: string) => String(text || "").replace(/^\s*(?:EDIT_SELF|REPLACE_T2I|REPLACE)\s*:\s*/i, "");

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
type AudioOpResult = {
  card?: AudioCardData;
  /** The new version, now the one in use (e.g. "v2"); also in card.activeVersionId. */
  activeVersionId?: string;
};

// A real generation takes a while: say so on the card and in the confirm window while it runs.
const GENERATING_TEXT = "正在生成声音…";
const generating = ref(false);

/** 「第 2 版」 of the version the answer made, or "" when it has no readable version (no raw ids). */
function madeVersionLabel(res: AudioOpResult) {
  const id = res.activeVersionId || res.card?.activeVersionId || "";
  const label = id ? cardVersionLabel(id) : "";
  return label && label !== id ? label : "";
}

function opError(err: unknown, fallback: string) {
  return isProjectRunningError(err) ? c2dReadOnlyTip : c2dErrorText(err, fallback);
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
  if (!projectId || !cardId) throw new Error("找不到这张卡的信息，请刷新后再试");
  if (readOnly.value) throw new Error(c2dReadOnlyTip);
  if (!spendConfirm.value) throw new Error("确认窗口没有就绪，没有开始生成");
  const label = op === "generate_one" ? "生成试听" : "重新生成";
  const outcome = await spendConfirm.value.run({
    title: `${label} · ${cardName.value}`,
    actionLabel: label,
    request: { projectId, kind: "cardOp", params: { cardId, op } },
    lines: [
      `生成模型：${modelName.value}。将生成新卡片版本并自动启用，旧版本可在「版本」中切换。`,
      "引用本卡的生成段将标记为「条件已变·待人工确认」；后续运行「全流程出片」时会自动重拍。",
    ],
    signal,
    progressText: GENERATING_TEXT,
    exec: async (estimateToken) => {
      generating.value = true;
      try {
        return await c2dPost<AudioOpResult>("cardOp", { projectId, cardId, op, ...body, confirmSpend: true, estimateToken });
      } finally {
        generating.value = false;
      }
    },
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
    // 「已生成第 2 版并设为当前版本，旧版本在「卡片版本」里可以免费换回」 (a first take has no old version).
    const keep = op === "reroll_one" ? "，旧版本在「卡片版本」里可以免费换回" : "";
    ElMessage.success({ message: `「${cardName.value}」已生成${madeVersionLabel(res) || "新版本"}并设为当前版本${keep}`, duration: 5000 });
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

async function replaceSource(change: CardSourceChange, signal?: AbortSignal) {
  const { projectId, cardId, activeVersionId } = card.value;
  if (!projectId || !cardId || !spendConfirm.value) return null;
  const outcome = await spendConfirm.value.runChange<AudioOpResult>({ projectId, cardId, ...change },
    () => !readOnly.value && projectId === card.value.projectId && cardId === card.value.cardId && activeVersionId === card.value.activeVersionId,
    signal);
  if (!outcome.ok) return null;
  const res = outcome.result;
  if (res.card && projectId === card.value.projectId && cardId === card.value.cardId) localCardOverride(res.card);
  emitC2dRefresh(projectId);
  return res;
}

async function onUploadAudio(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || !card.value.projectId || !card.value.cardId || readOnly.value) return;
  busy.value = true;
  try {
    const source = card.value;
    const uploadBase64 = await readFileAsDataUrl(file);
    if (source !== card.value) return;
    const res = await replaceSource({ op: "upload_override", uploadBase64, uploadFilename: file.name });
    if (res) ElMessage.success("已用你上传的音频替换并锁定");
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
    ElMessage.error(opError(err, card.value.locked ? "解锁失败" : "锁定失败"));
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
    if (!await replaceSource({ op: "revert_version", versionId })) return;
    ElMessage.success(`已切换为${cardVersionLabel(versionId)}`);
    await openHistory();
  } catch (err) {
    ElMessage.error(opError(err, "换回这一版失败"));
  } finally {
    busy.value = false;
  }
}

nodeTools.register({
  name: "audioCardOp",
  description:
    "操作此音频/歌唱母带卡。generate_one / reroll_one 是付费媒体：界面上先弹估价，用户点带金额的确认按钮才会生成，"
    + "revert_version 切回历史版本前会估价，若影响已拍视频或需付费则要求确认。用户取消返回 started=false。lock_card 免费。项目运行中（只读）时全部拒绝。",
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
    if (!projectId || !cardId) throw new Error("找不到这张卡的信息，请刷新后再试");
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
    if (args.op === "revert_version") {
      if (!args.versionId) throw new Error("请指定要切换的历史版本");
      const res = await replaceSource({ op: "revert_version", versionId: args.versionId }, signal);
      return res ?? { started: false, message: "没有切换版本。" };
    }
    const res = await c2dPost<{ card?: AudioCardData }>("cardOp", {
      projectId,
      cardId,
      op: args.op,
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

  .progressBar {
    padding: 4px 7px;
    border-radius: 5px;
    font-size: 11px;
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary-dark-2);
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
