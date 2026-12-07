<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button v-if="shownMediaUrl" size="small" title="查看大图" @click.stop="viewerVisible = true">🔍</el-button>
        <el-button
          v-if="card.status !== 'deferred' && card.status !== 'disabled'"
          size="small"
          :loading="busy"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : '付费媒体：先估价，确认按钮上写着金额'"
          @click.stop="handleDirectReroll">
          {{ card.mediaUrl ? "🎲 重抽（付费）" : "✨ 生成（付费）" }}
        </el-button>
        <el-button size="small" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="openTweakDialog">✏️ 改提示词</el-button>
        <el-button size="small" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="fileInputRef?.click()">📤 上传（免费）</el-button>
        <el-button size="small" title="卡片版本（切换免费）" @click.stop="openHistory">🕘 {{ card.versionCount ?? 0 }}</el-button>
        <el-button size="small" :type="card.locked ? 'success' : 'default'" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="toggleLock">
          {{ card.locked ? "🔓 解锁（免费）" : "🔒 锁定（免费）" }}
        </el-button>
      </div>
    </template>

    <div class="c2dVisualCard">
      <div class="metaLine">
        <span class="subLabel">{{ card.subtitle || (card.category ? enumLabel("cardCategory", card.category) : "") }}</span>
        <span v-if="card.sourceType === 'user_ref'" class="miniPill userRef">你上传的</span>
        <span v-if="card.beforeLine" class="miniPill beforeLine">出场前造型</span>
      </div>

      <div v-if="generating" class="noticeBar progressBar" role="status">⏳ {{ GENERATING_TEXT }}</div>

      <div v-if="card.parentUpdatedNotice" class="noticeBar">
        ⚠️ {{ card.parentUpdatedNotice.message || "来源图已更新；这张卡已锁定或用的是你上传的图，没有跟着重画" }}
      </div>

      <div class="mediaViewport" :class="aspectClass">
        <img v-if="shownMediaUrl" :src="shownMediaUrl" :alt="card.title" class="cardImg" />
        <div v-else class="emptyGlass">
          <span class="emptyIcon">{{ categoryGlyph }}</span>
          <strong class="emptyState">{{ emptyStateText }}</strong>
          <small v-if="card.category !== 'style'" class="emptyModel" :title="modelKeys || undefined">{{ card.model ? `出图模型：${modelName}` : "还没选定出图模型" }}</small>
        </div>

        <span class="cornerBadge topLeft">{{ card.aspect || "3:4" }}</span>
        <div class="cornerGroup topRight">
          <button
            v-if="shownMediaUrl"
            type="button"
            class="cornerBadge zoomBtn nodrag nopan"
            title="查看大图"
            @pointerdown.stop
            @click.stop="viewerVisible = true">🔍</button>
          <span v-if="card.status === 'needs_attention'" class="cornerBadge danger">🚨</span>
          <span v-if="card.executionMode === 'dry_preview'" class="cornerBadge dryBadge" :title="enumLabel('executionMode', 'dry_preview')">旧版示意</span>
          <span v-if="card.locked" class="cornerBadge locked">🔒</span>
          <span v-if="card.activeVersionId" class="cornerBadge" :title="card.activeVersionId">{{ cardVersionLabel(card.activeVersionId) }}</span>
        </div>
      </div>

      <div v-if="card.status === 'needs_attention'" class="noticeBar" role="alert">
        <span :title="card.lastError || undefined">{{ attentionText }}</span>
        <small v-if="card.gateSummary" :title="gateTip">自动审图：{{ reviewStatusText(card.gateSummary.l1_status) }}<template v-if="card.gateSummary.arcface_score != null"> · 人脸相似度 {{ Number(card.gateSummary.arcface_score).toFixed(2) }}</template></small>
        <small v-if="card.gateSummary?.arcfaceNote">{{ faceNote }}</small>
        <small v-if="card.gateSummary?.defects?.length">{{ card.gateSummary.defects.join(" · ") }}</small>
      </div>
      <div v-if="card.status === 'deferred' && card.writeback" class="noticeBar" :title="[card.writeback.shotId, card.writeback.producerCall].filter(Boolean).join(' · ')">
        这张图取自{{ shotLabel(card.writeback.shotId) || "某一镜" }}视频的最后一帧
      </div>
      <div v-else-if="card.status === 'deferred'" class="noticeBar">等视频拍完后，从最后一帧取图</div>
      <c2dProvenance :provenance="card.provenance" :basePrompt="card.basePrompt" :title="cardName" :note="faceNote || undefined" />
      <div class="summaryRow">
        <span class="summaryText" :title="card.summary">{{ card.summary || "暂无资产描述" }}</span>
        <el-button
          v-if="!card.mediaUrl && card.status !== 'deferred' && card.status !== 'disabled'"
          size="small"
          type="primary"
          plain
          class="quickGenBtn nodrag nopan"
          :loading="busy"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : '付费媒体：先估价，确认按钮上写着金额'"
          @pointerdown.stop
          @click.stop="runCardOp('generate_one')">
          生成（付费）
        </el-button>
      </div>

      <input ref="fileInputRef" type="file" accept="image/*" class="hiddenFile nodrag nopan" @change="onUploadFile" />
    </div>
  </nodeSkeleton>

  <el-image-viewer v-if="viewerVisible && shownMediaUrl" :urlList="[shownMediaUrl]" teleported @close="viewerVisible = false" />

  <el-dialog v-model="tweakVisible" :title="`改提示词并重抽 · ${cardName}`" width="580px" appendToBody>
    <div class="tweakDialogBody">
      <div class="modeBar">
        <span class="engineMeta" :title="modelKeys">出图模型：{{ modelName }}</span>
        <span class="costHint">重抽是付费媒体，先估价再确认</span>
      </div>

      <div class="promptSection">
        <div class="sectionLabel">{{ card.basePromptLabel || "生成用的英文提示词（原文）" }}</div>
        <div class="basePromptBox">{{ card.basePrompt || card.promptText || "（还没有记录；重抽时会按 01 剧本自动写英文提示词）" }}</div>
        <div class="liveNote">重抽时会按当前剧本重新写提示词，再加上你下面写的修改说明。</div>
      </div>

      <div v-if="card.promptOverride" class="activeOverrideNote">
        <strong>目前在用的修改说明（英文）：</strong>{{ stripPromptTag(card.promptOverride) }}
      </div>

      <div class="promptSection">
        <div class="sectionLabel">修改说明（可选；留空就按原提示词重抽）</div>
        <el-input
          v-model="promptPatch"
          type="textarea"
          :rows="4"
          placeholder="写外观、光线、材质要怎么改（中文或英文都行；引号外的中文会自动翻成英文加进提示词，引号里的台词和招牌文字原样保留）" />
      </div>
    </div>
    <template #footer>
      <el-button @click="tweakVisible = false">取消</el-button>
      <el-button
        v-if="card.promptOverride || card.promptNote || promptPatch.trim()"
        :loading="busy"
        :disabled="readOnly"
        @click="confirmTweakReroll(true)">清空修改说明并重抽（付费）</el-button>
      <el-button type="primary" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="confirmTweakReroll(false)">
        按修改说明重抽（付费，先估价）
      </el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="historyVisible" :title="`卡片版本（切换免费） · ${cardName}`" width="620px" appendToBody>
    <div class="historyGrid">
      <div v-for="ver in historyVersions" :key="ver.versionId" class="historyItem" :class="{ activeVer: ver.active }">
        <img v-if="ver.mediaUrl" :src="ver.mediaUrl" class="histThumb" />
        <div class="histMeta" :title="[ver.versionId, ver.sourceType, ver.model].filter(Boolean).join(' · ')">
          <strong>{{ cardVersionLabel(ver.versionId) }}<template v-if="ver.sourceType"> · {{ enumLabel("cardSource", ver.sourceType) }}</template></strong>
          <small v-if="ver.model && ver.sourceType !== 'user_ref'">{{ enumLabel("mediaModel", ver.model) }}</small>
          <el-button size="small" type="primary" :disabled="ver.active || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" :loading="busy" @click="revertTo(ver.versionId)">
            {{ ver.active ? "正在用" : "换回这一版（免费）" }}
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch, watchEffect } from "vue";
import { IconUserScan } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElImageViewer, ElInput, ElMessage } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import {
  c2dErrorText,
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
import { cardVersionLabel, enumLabel, hasChinese, hasEnumLabel, shotLabel } from "@toonflow/node-shared/c2dLabels";

type VisualCardData = {
  projectId?: string;
  cardId?: string;
  category?: string;
  title?: string;
  subtitle?: string;
  aspect?: string;
  mediaUrl?: string | null;
  status?: string;
  sourceType?: string;
  locked?: boolean;
  beforeLine?: boolean;
  summary?: string;
  basePrompt?: string;
  promptOverride?: string;
  promptNote?: string;
  promptText?: string;
  versionCount?: number;
  activeVersionId?: string;
  provider?: string;
  model?: string;
  executionMode?: string;
  warnings?: string[];
  lastError?: string | null;
  gateSummary?: { l1_status?: string; arcface_score?: number; arcface_embedding_model?: string; defects?: string[]; arcfaceNote?: string };
  parentUpdatedNotice?: { message?: string } | null;
  basePromptSource?: string;
  basePromptLabel?: string;
  producer?: string;
  provenance?: C2dProvenance | null;
  writeback?: { producerCall?: string; shotId?: string; model?: string; provider?: string; mediaUrl?: string | null } | null;
};

type HistoryItem = {
  versionId: string;
  mediaUrl?: string;
  sourceType?: string;
  model?: string;
  active?: boolean;
};

defineOptions({
  inheritAttrs: false,
  icon: IconUserScan,
  handles: [
    { id: "scriptIn", type: "target", dataType: "*", label: "来自剧本" },
    { id: "assetOut", type: "source", dataType: "*", label: "交给用到它的卡" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps, outputs } = useNode({ label: "02A 资产卡" });
const localCardOverride = ref<VisualCardData | null>(null);
watch(() => (node.data as { c2d?: VisualCardData }).c2d, () => {
  localCardOverride.value = null;
});
const card = computed<VisualCardData>(() => localCardOverride.value ?? ((node.data as { c2d?: VisualCardData }).c2d ?? {}));

const shownMediaUrl = computed(() => card.value.mediaUrl || card.value.writeback?.mediaUrl || "");
// The card's name in dialogs and toasts; the card id is never shown.
const cardName = computed(() => card.value.title || (card.value.category ? enumLabel("cardCategory", card.value.category) : "这张卡"));
// Model display name (raw provider / model keys stay in the title).
const modelKeys = computed(() => [card.value.provider, card.value.model].filter(Boolean).join(" / "));
// "user_ref" only says the current image was uploaded; it is not the model a re-roll uses.
const modelName = computed(() => {
  const keys = [card.value.model, card.value.provider].filter((v): v is string => Boolean(v) && v !== "user_ref");
  const known = keys.find(v => hasEnumLabel("mediaModel", v));
  return known || keys.length ? enumLabel("mediaModel", known ?? keys[0]) : "默认模型";
});
// The needs-attention bar: a Chinese error as it is, a raw (English or machine-code) one in plain words; raw text in the title.
const attentionText = computed(() => {
  const err = card.value.lastError;
  return err ? c2dErrorText(new Error(err), "上次生成出错了") : "资产没通过质检";
});
// The sidecar's ArcFace note, worded like the rest of the card (人脸相似度).
const faceNote = computed(() => String(card.value.gateSummary?.arcfaceNote || "").replace(/ArcFace\s*分数/g, "人脸相似度"));
const emptyStateText = computed(() => {
  if (card.value.category === "style" && card.value.producer === "text_only") return "纯文字画风说明，没有生成过图片";
  const st = card.value.status;
  if (st === "deferred") return "等视频拍完后，从最后一帧取图";
  if (st === "disabled") return "暂不使用";
  if (st === "needs_attention") return "需要重抽，或上传你自己的图";
  return "待生成，或上传参考图";
});
// 自动审图 (L1) result; the raw status, score and embedding model stay in the tooltip.
const REVIEW_STATUS: Record<string, string> = {
  passed: "通过",
  rejected: "未通过",
  failed: "出错",
  skipped: "没做",
  skipped_user_ref: "你上传的图不审",
  planned: "还没做",
};
const reviewStatusText = (status?: string) => (status && REVIEW_STATUS[status]) || "结果未记录";
const gateTip = computed(() => {
  const g = card.value.gateSummary;
  return g ? [g.l1_status, g.arcface_score != null ? `ArcFace ${g.arcface_score}` : "", g.arcface_embedding_model].filter(Boolean).join(" · ") : "";
});
/** The override as written, without the pipeline's mode tag (EDIT_SELF: / REPLACE_T2I: / REPLACE:). */
const stripPromptTag = (text?: string) => String(text || "").replace(/^\s*(?:EDIT_SELF|REPLACE_T2I|REPLACE)\s*:\s*/i, "");

const aspectClass = computed(() => {
  const asp = String(card.value.aspect || "3:4").trim();
  if (asp === "9:16") return "ratio9x16";
  if (asp === "16:9") return "ratio16x9";
  if (asp === "1:1") return "ratio1x1";
  return "ratio3x4";
});

const categoryGlyph = computed(() => {
  const cat = card.value.category || "";
  if (cat.startsWith("scene")) return "🏛️";
  if (cat === "prop") return "🗝️";
  if (cat === "style") return "🎨";
  return "🧑";
});

watchEffect(() => {
  const st = typeof node.style === "object" && node.style ? (node.style as Record<string, unknown>) : {};
  if (!st.width) {
    const defW = card.value.aspect === "16:9" ? "320px" : "256px";
    node.style = { ...st, width: defW };
  }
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

const busy = ref(false);
const viewerVisible = ref(false);
const tweakVisible = ref(false);
const promptPatch = ref("");
const historyVisible = ref(false);
const historyVersions = ref<HistoryItem[]>([]);
const fileInputRef = ref<HTMLInputElement>();
// D7: read-only while the project runs; generating costs money, so it goes through the shared estimate + confirm.
const { readOnly } = useC2dRunState(() => card.value.projectId);
const spendConfirm = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spendConfirm");

type PaidOp = "generate_one" | "reroll_one";
type CardOpResult = {
  card?: VisualCardData;
  /** The new version, now the one in use (e.g. "v2"); also in card.activeVersionId. */
  activeVersionId?: string;
  circuitBroken?: boolean;
  error?: string;
  translatedPromptOverride?: string;
};

// A real image generation takes minutes: say so on the card and in the confirm window while it runs.
const GENERATING_TEXT = "正在出图，一般 1 到 3 分钟，可以先去看别的卡";
const generating = ref(false);

/** 「第 2 版」 of the version the answer made, or "" when it has no readable version (no raw ids). */
function madeVersionLabel(res: CardOpResult) {
  const id = res.activeVersionId || res.card?.activeVersionId || "";
  const label = id ? cardVersionLabel(id) : "";
  return label && label !== id ? label : "";
}

function opError(err: unknown, fallback: string) {
  return isProjectRunningError(err) ? c2dReadOnlyTip : c2dErrorText(err, fallback);
}

/** Estimate → confirm with the amount → cardOp with confirmSpend. Resolves null when the user did not confirm. */
async function confirmPaidCardOp(op: PaidOp, body: Record<string, unknown>, signal?: AbortSignal) {
  const projectId = card.value.projectId;
  const cardId = card.value.cardId;
  if (!projectId || !cardId) throw new Error("找不到这张卡的信息，请刷新后再试");
  if (readOnly.value) throw new Error(c2dReadOnlyTip);
  if (!spendConfirm.value) throw new Error("确认窗口没有就绪，没有开始生成");
  const label = op === "generate_one" ? "生成这张图" : "重抽这张图";
  const outcome = await spendConfirm.value.run({
    title: `${label} · ${cardName.value}`,
    actionLabel: label,
    request: { projectId, kind: "cardOp", params: { cardId, op } },
    lines: [
      `出图模型：${modelName.value}。会生成新的卡片版本，并设为正在用的版本；旧版本留在「卡片版本」里，可以免费换回。`,
      "用到这张卡的段会标为「条件已变·待人工确认」；之后点「一键出片」会自动重拍它们（付费，先估价确认）。",
    ],
    signal,
    progressText: GENERATING_TEXT,
    exec: async (estimateToken) => {
      generating.value = true;
      try {
        return await c2dPost<CardOpResult>("cardOp", { projectId, cardId, op, ...body, confirmSpend: true, estimateToken });
      } finally {
        generating.value = false;
      }
    },
  });
  return outcome.ok ? outcome.result : null;
}

async function runCardOp(op: PaidOp, extraPrompt?: string, clearPromptOverride = false): Promise<boolean> {
  if (!card.value.projectId || !card.value.cardId || busy.value) return false;
  busy.value = true;
  try {
    const res = await confirmPaidCardOp(op, {
      ...(extraPrompt ? { promptPatch: extraPrompt } : {}),
      ...(clearPromptOverride ? { clearPromptOverride: true } : {}),
    });
    if (!res) return false;
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
    if (res.circuitBroken) {
      const why = [res.error, res.card?.lastError].find(hasChinese) || "可以改提示词再试，或上传参考图";
      ElMessage.warning(`这张卡连续生成失败，已停止自动重试：${why}`);
    } else {
      // 「已生成第 2 版并设为当前版本，旧版本在「卡片版本」里可以免费换回」 (a first image has no old version).
      const version = madeVersionLabel(res) || "新版本";
      const keep = op === "reroll_one" ? "，旧版本在「卡片版本」里可以免费换回" : "";
      const translated = res.translatedPromptOverride ? "（你的修改说明已自动翻成英文）" : "";
      ElMessage.success({ message: `「${cardName.value}」已生成${version}并设为当前版本${keep}${translated}`, duration: 5000 });
    }
    emitC2dRefresh(card.value.projectId);
    return true;
  } catch (err) {
    ElMessage.error(opError(err, "操作失败"));
    return false;
  } finally {
    busy.value = false;
  }
}

function handleDirectReroll() {
  void runCardOp(card.value.mediaUrl ? "reroll_one" : "generate_one");
}

function openTweakDialog() {
  promptPatch.value = card.value.promptNote || card.value.promptOverride || "";
  tweakVisible.value = true;
}

async function confirmTweakReroll(clearOverride = false) {
  const raw = clearOverride ? "" : promptPatch.value.trim();
  const shouldClear = clearOverride || (!raw && Boolean(card.value.promptOverride || card.value.promptNote));
  const done = await runCardOp(
    card.value.mediaUrl ? "reroll_one" : "generate_one",
    raw || undefined,
    shouldClear,
  );
  if (done) tweakVisible.value = false;
}

async function onUploadFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || !card.value.projectId || !card.value.cardId || readOnly.value) return;
  busy.value = true;
  try {
    const b64 = await readFileAsDataUrl(file);
    const res = await c2dPost<{ card?: VisualCardData; warnings?: string[] }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op: "upload_override",
      uploadBase64: b64,
      uploadFilename: file.name,
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
    ElMessage.success("已用你上传的图替换并锁定");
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
    const res = await c2dPost<{ card?: VisualCardData; locked?: boolean }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op: "lock_card",
      locked: !card.value.locked,
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(opError(err, card.value.locked ? "解锁失败" : "锁定失败"));
  } finally {
    busy.value = false;
  }
}

async function openHistory() {
  if (!card.value.projectId || !card.value.cardId) return;
  historyVisible.value = true;
  try {
    const res = await c2dGet<{ versions: HistoryItem[] }>("cardHistory", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
    });
    historyVersions.value = res.versions || [];
  } catch (err) {
    ElMessage.error(c2dErrorText(err, "读取卡片版本失败"));
  }
}

async function revertTo(versionId: string) {
  if (!card.value.projectId || !card.value.cardId || readOnly.value) return;
  busy.value = true;
  try {
    const res = await c2dPost<{ card?: VisualCardData }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op: "revert_version",
      versionId,
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
    ElMessage.success(`已换回${cardVersionLabel(versionId)}（免费）`);
    await openHistory();
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(opError(err, "换回这一版失败"));
  } finally {
    busy.value = false;
  }
}

nodeTools.register({
  name: "cardOp",
  description:
    "对当前 02A 视觉资产卡执行单卡操作。generate_one / reroll_one 是付费媒体：界面上先弹估价，用户点带金额的确认按钮才会生成，"
    + "用户不确认就返回 started=false；revert_version（切回历史版本）和 lock_card（锁定/解锁）免费。项目运行中（只读）时全部拒绝。",
  parameters: z.strictObject({
    op: z.enum(["generate_one", "reroll_one", "revert_version", "lock_card"]),
    promptPatch: z.string().optional(),
    versionId: z.string().optional(),
    locked: z.boolean().optional(),
  }),
  async execute(args, { signal }) {
    const projectId = card.value.projectId;
    const cardId = card.value.cardId;
    if (!projectId || !cardId) throw new Error("找不到这张卡的信息，请刷新后再试");
    if (readOnly.value) throw new Error(c2dReadOnlyTip);
    if (args.op === "generate_one" || args.op === "reroll_one") {
      const res = await confirmPaidCardOp(args.op, args.promptPatch ? { promptPatch: args.promptPatch } : {}, signal);
      if (!res) return { started: false, message: "用户没有确认，没有生成，也没有花钱。" };
      if (res.card) localCardOverride.value = { ...card.value, ...res.card };
      emitC2dRefresh(projectId);
      return { started: true, ...res };
    }
    const res = await c2dPost<{ card?: VisualCardData }>("cardOp", {
      projectId,
      cardId,
      op: args.op,
      ...(args.versionId ? { versionId: args.versionId } : {}),
      ...(args.locked === undefined ? {} : { locked: args.locked }),
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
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

.c2dVisualCard {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: 6px;

  .metaLine {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;

    .subLabel {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }

    .miniPill {
      flex-shrink: 0;
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 4px;

      &.userRef {
        background: rgba(59, 130, 246, 0.16);
        color: #60a5fa;
      }

      &.beforeLine {
        background: rgba(245, 158, 11, 0.16);
        color: #fbbf24;
      }
    }
  }

  .noticeBar {
    padding: 4px 7px;
    border-radius: 5px;
    font-size: 11px;
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning-dark-2);

    &.progressBar {
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary-dark-2);
    }
  }

  .mediaViewport {
    position: relative;
    width: 100%;
    border-radius: 8px;
    overflow: hidden;
    background: #0f172a;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: grab;

    &.ratio16x9 {
      aspect-ratio: 16 / 9;
    }

    &.ratio3x4 {
      aspect-ratio: 3 / 4;
      max-height: 312px;
    }

    &.ratio9x16 {
      aspect-ratio: 9 / 16;
      max-height: 356px;
    }

    &.ratio1x1 {
      aspect-ratio: 1 / 1;
      max-height: 240px;
    }

    .cardImg {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .emptyGlass {
      width: 100%;
      height: 100%;
      box-sizing: border-box;
      border-radius: 8px;
      border: 1px dashed rgba(148, 163, 184, 0.34);
      background: linear-gradient(145deg, rgba(15, 23, 42, 0.94), rgba(30, 41, 59, 0.88));
      color: #cbd5e1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 12px;
      text-align: center;

      .emptyIcon {
        font-size: 20px;
        opacity: 0.9;
      }

      .emptyState {
        font-size: 12px;
        font-weight: 600;
        color: #e2e8f0;
      }

      .emptyModel {
        font-size: 10px;
        color: #94a3b8;
      }
    }

    .cornerBadge {
      padding: 1px 6px;
      border-radius: 4px;
      font-size: 10px;
      line-height: 1.4;
      background: rgba(15, 23, 42, 0.78);
      color: #e2e8f0;
      border: 1px solid rgba(148, 163, 184, 0.28);
      backdrop-filter: blur(4px);

      &.topLeft {
        position: absolute;
        top: 6px;
        left: 6px;
      }

      &.locked {
        background: rgba(16, 185, 129, 0.85);
        color: #052e16;
        border-color: transparent;
      }

      &.danger {
        background: rgba(239, 68, 68, 0.88);
        color: #fff;
        border-color: transparent;
      }

      &.dryBadge {
        background: rgba(56, 189, 248, 0.86);
        color: #082f49;
        border-color: transparent;
      }

      &.zoomBtn {
        cursor: pointer;
        opacity: 0;
        transition: opacity 120ms ease;
      }
    }

    &:hover .zoomBtn {
      opacity: 1;
    }

    .cornerGroup.topRight {
      position: absolute;
      top: 6px;
      right: 6px;
      display: flex;
      gap: 4px;
      align-items: center;
    }
  }

  .summaryRow {
    display: flex;
    align-items: flex-start;
    gap: 6px;

    .summaryText {
      flex: 1;
      min-width: 0;
      font-size: 11px;
      line-height: 1.4;
      color: var(--el-text-color-regular);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .quickGenBtn {
      flex-shrink: 0;
    }
  }

  .hiddenFile {
    display: none;
  }
}

.tweakDialogBody {
  display: flex;
  flex-direction: column;
  gap: 12px;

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

  .promptSection {
    display: flex;
    flex-direction: column;
    gap: 6px;

    .sectionLabel {
      font-size: 12px;
      font-weight: 600;
      color: var(--el-text-color-secondary);
    }

    .basePromptBox {
      max-height: 148px;
      overflow-y: auto;
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid var(--el-border-color-lighter);
      background: var(--el-fill-color-lighter);
      font-size: 12px;
      line-height: 1.5;
      color: var(--el-text-color-regular);
      white-space: pre-wrap;
      word-break: break-word;
    }
  }

  .activeOverrideNote {
    padding: 7px 10px;
    border-radius: 6px;
    font-size: 12px;
    line-height: 1.45;
    background: var(--el-color-primary-light-9);
    border: 1px solid var(--el-color-primary-light-7);
    color: var(--el-text-color-primary);
  }
}

.historyGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;

  .historyItem {
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
    padding: 8px;
    display: flex;
    gap: 10px;
    align-items: center;

    &.activeVer {
      border-color: var(--el-color-primary);
    }

    .histThumb {
      width: 72px;
      height: 72px;
      object-fit: cover;
      background: #0f172a;
      border-radius: 4px;
    }

    .histMeta {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
    }
  }
}
.liveNote {
  margin-top: 4px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
