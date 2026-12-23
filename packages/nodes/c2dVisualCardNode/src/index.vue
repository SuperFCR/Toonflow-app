<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button v-if="shownMediaUrl" size="small" title="查看大图" @click.stop="viewerVisible = true">大图</el-button>
        <el-button
          v-if="card.status !== 'deferred' && card.status !== 'disabled'"
          size="small"
          class="uiInkButton"
          :loading="busy"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : generateTip"
          @click.stop="handleDirectReroll">
          <transition name="uiSwap" mode="out-in"><span :key="generateLabel">{{ generateLabel }}</span></transition>
        </el-button>
        <el-button size="small" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="openTweakDialog">改提示词</el-button>
        <el-button size="small" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="fileInputRef?.click()">上传替换</el-button>
        <el-button size="small" title="卡片版本" @click.stop="openHistory">版本&nbsp;<span class="count">{{ card.versionCount ?? 0 }}</span></el-button>
        <el-button size="small" :class="{ lockOn: card.locked }" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="toggleLock">
          <transition name="uiSwap" mode="out-in"><span :key="String(Boolean(card.locked))">{{ card.locked ? "解锁" : "锁定" }}</span></transition>
        </el-button>
      </div>
    </template>

    <div class="c2dVisualCard">
      <div class="metaLine">
        <span class="subLabel">{{ card.subtitle || (card.category ? enumLabel("cardCategory", card.category) : "") }}</span>
        <uiPill v-if="card.sourceType === 'user_ref'" text="手动上传" />
        <uiPill v-if="card.beforeLine" text="出场前造型" />
      </div>
      <div v-if="clusterBadge || card.adjacentScenes?.length || card.imageJob" class="tagRow">
        <span v-if="clusterBadge" class="miniChip" :title="card.visualClusterId || ''">{{ clusterBadge }}</span>
        <span v-for="adj in card.adjacentScenes" :key="adj.sceneId" class="miniChip" :title="adj.desc || adj.sceneId">
          相邻 · {{ sceneLabel(adj.sceneId) }}{{ adj.continuous ? " · 可连续穿行" : "" }}
        </span>
        <span v-if="card.imageJob" class="miniChip imageJob" :title="imageJobTip"><span class="uiShimmer">生图在途</span></span>
      </div>

      <transition name="uiRise">
        <div v-if="generating" class="liveLine" role="status">
          <uiStateIcon state="running" />
          <span class="uiShimmer">{{ GENERATING_TEXT }}</span>
        </div>
      </transition>

      <transition name="uiRise">
        <div v-if="card.parentUpdatedNotice" class="noticeLine warn">
          <IconAlertTriangle class="noticeIcon" aria-hidden="true" />
          <span>{{ card.parentUpdatedNotice.message || "上游参考图已更新；当前卡片已锁定或为手动上传图，未自动重绘" }}</span>
        </div>
      </transition>

      <div class="mediaViewport" :class="[aspectClass, { hasMedia: Boolean(shownMediaUrl) && imgLoaded }]">
        <transition name="imgSwap">
          <img
            v-if="shownMediaUrl"
            :key="shownMediaUrl"
            :src="shownMediaUrl"
            :alt="card.title"
            class="cardImg"
            :class="{ isLoaded: imgLoaded }"
            @load="imgLoaded = true"
            @error="imgLoaded = true" />
        </transition>
        <transition name="veil">
          <span v-if="shownMediaUrl ? !imgLoaded : generating" class="uiSkeleton loadingVeil" aria-hidden="true" />
        </transition>
        <transition name="uiRise">
          <div v-if="!shownMediaUrl" class="placeholder">
            <component :is="categoryIcon" class="emptyIcon" aria-hidden="true" />
            <strong class="emptyState">{{ emptyStateText }}</strong>
            <small v-if="card.category !== 'style'" class="emptyModel" :title="modelKeys || undefined">{{ card.model ? `出图模型：${modelName}` : "还没选定出图模型" }}</small>
          </div>
        </transition>
        <transition name="veil">
          <span v-if="shownMediaUrl && imgLoaded" class="scrim" aria-hidden="true" />
        </transition>

        <span class="cornerBadge topLeft mono">{{ card.aspect || "3:4" }}</span>
        <div class="cornerGroup topRight">
          <button
            v-if="shownMediaUrl"
            type="button"
            class="cornerBadge zoomBtn nodrag nopan"
            title="查看大图"
            aria-label="查看大图"
            @pointerdown.stop
            @click.stop="viewerVisible = true"><IconZoomIn aria-hidden="true" /></button>
          <span v-if="card.status === 'needs_attention'" class="cornerBadge danger"><IconAlertTriangle aria-hidden="true" /></span>
          <span v-if="card.executionMode === 'dry_preview'" class="cornerBadge dryBadge" :title="enumLabel('executionMode', 'dry_preview')">旧版示意</span>
          <transition name="uiSwap">
            <span v-if="card.locked" class="cornerBadge locked"><IconLock aria-hidden="true" /></span>
          </transition>
          <transition name="uiSwap" mode="out-in">
            <span v-if="card.activeVersionId" :key="card.activeVersionId" class="cornerBadge" :title="card.activeVersionId">{{ cardVersionLabel(card.activeVersionId) }}</span>
          </transition>
        </div>
      </div>

      <transition name="uiRise">
        <div v-if="card.status === 'needs_attention'" class="attention" role="alert">
          <span class="attentionHead" :title="card.lastError || undefined"><uiStateIcon state="bad" />{{ attentionText }}</span>
          <small v-if="card.gateSummary" :title="card.gateSummary.l1_status">自动审图：{{ reviewStatusText(card.gateSummary.l1_status) }}</small>
          <small v-if="card.gateSummary?.defects?.length">{{ card.gateSummary.defects.join(" · ") }}</small>
        </div>
      </transition>
      <div v-if="card.status === 'deferred' && card.writeback" class="noticeLine" :title="[card.writeback.shotId, card.writeback.producerCall].filter(Boolean).join(' · ')">
        <IconMovie class="noticeIcon" aria-hidden="true" />
        <span>这张图取自{{ shotLabel(card.writeback.shotId) || "某一镜" }}视频的最后一帧</span>
      </div>
      <div v-else-if="card.status === 'deferred'" class="noticeLine">
        <IconMovie class="noticeIcon" aria-hidden="true" />
        <span>等视频拍完后，从最后一帧取图</span>
      </div>
      <c2dProvenance :provenance="card.provenance" :basePrompt="card.basePrompt" :title="cardName" />
      <div class="summaryRow">
        <span class="summaryText" :class="{ isEmpty: !card.summary }" :title="card.summary">{{ card.summary || "暂无资产描述" }}</span>
        <el-button
          v-if="!card.mediaUrl && card.status !== 'deferred' && card.status !== 'disabled'"
          size="small"
          class="uiInkButton quickGenBtn nodrag nopan"
          :loading="busy"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : generateTip"
          @pointerdown.stop
          @click.stop="runCardOp('generate_one')">
          {{ generateLabel }}
        </el-button>
      </div>

      <input ref="fileInputRef" type="file" accept="image/*" class="hiddenFile nodrag nopan" @change="onUploadFile" />
    </div>
  </nodeSkeleton>

  <el-image-viewer v-if="viewerVisible && shownMediaUrl" :urlList="[shownMediaUrl]" teleported @close="viewerVisible = false" />

  <el-dialog v-model="tweakVisible" :title="`编辑提示词 · ${cardName}`" width="580px" appendToBody>
    <div class="tweakDialogBody">
      <div class="modeBar">
        <span class="engineMeta" :title="modelKeys">出图模型：{{ modelName }}</span>
        <span class="costHint">计费生成，提交前会先估价确认</span>
      </div>

      <div class="promptSection">
        <div class="sectionLabel">{{ card.basePromptLabel || "基础生成提示词（英文）" }}</div>
        <div class="basePromptBox">{{ card.basePrompt || card.promptText || "（暂无记录；生成时将按剧本自动编写英文提示词）" }}</div>
        <div class="liveNote">重新生成时将结合当前剧本与下方的修改说明。</div>
      </div>

      <div v-if="card.promptOverride" class="activeOverrideNote">
        <strong>当前生效的修改说明（英文）：</strong>{{ stripPromptTag(card.promptOverride) }}
      </div>

      <div class="promptSection">
        <div class="sectionLabel">修改说明（可选；留空则按原提示词生成）</div>
        <el-input
          v-model="promptPatch"
          type="textarea"
          :rows="4"
          placeholder="填写外观、光线、材质等调整要求（中英文均可；引号外中文自动翻译，引号内文字原样保留）" />
      </div>
    </div>
    <template #footer>
      <el-button @click="tweakVisible = false">取消</el-button>
      <el-button
        v-if="card.promptOverride || card.promptNote || promptPatch.trim()"
        :loading="busy"
        :disabled="readOnly"
        @click="confirmTweakReroll(true)">重置并生成</el-button>
      <el-button class="uiInkButton" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="confirmTweakReroll(false)">
        按说明生成
      </el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="historyVisible" :title="`卡片版本 · ${cardName}`" width="620px" appendToBody>
    <div class="historyGrid">
      <div v-for="ver in historyVersions" :key="ver.versionId" class="historyItem" :class="{ activeVer: ver.active }">
        <img v-if="ver.mediaUrl" :src="toRelativeApiUrl(ver.mediaUrl) ?? ver.mediaUrl" class="histThumb" />
        <div class="histMeta" :title="[ver.versionId, ver.sourceType, ver.model].filter(Boolean).join(' · ')">
          <strong>{{ cardVersionLabel(ver.versionId) }}<template v-if="ver.sourceType"> · {{ enumLabel("cardSource", ver.sourceType) }}</template></strong>
          <small v-if="ver.model && ver.sourceType !== 'user_ref'">{{ enumLabel("mediaModel", ver.model) }}</small>
          <el-button size="small" :disabled="ver.active || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" :loading="busy" @click="revertTo(ver.versionId)">
            {{ ver.active ? "当前使用" : "启用此版" }}
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch, watchEffect } from "vue";
import { IconAlertTriangle, IconBuildingArch, IconKey, IconLock, IconMovie, IconPalette, IconUser, IconUserScan, IconZoomIn } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElImageViewer, ElInput, ElMessage } from "element-plus";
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
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { cardVersionLabel, enumLabel, hasChinese, hasEnumLabel, sceneLabel, shotLabel } from "@code2verse/node-shared/c2dLabels";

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
  gateSummary?: { l1_status?: string; defects?: string[] };
  parentUpdatedNotice?: { message?: string } | null;
  basePromptSource?: string;
  basePromptLabel?: string;
  producer?: string;
  provenance?: C2dProvenance | null;
  writeback?: { producerCall?: string; shotId?: string; model?: string; provider?: string; mediaUrl?: string | null } | null;
  // 01 space sub-zones: a master scene and the sub-zones derived from it share one visual cluster.
  visualClusterId?: string | null;
  isClusterMaster?: boolean;
  // On the master only: how many space sub-zones (scene_child cards) its cluster has; lighting variants are not counted.
  clusterZoneCount?: number;
  adjacentScenes?: { sceneId: string; desc?: string; continuous?: boolean }[];
  // An image generation the provider still holds; resumable: the generate op fetches it without paying again.
  imageJob?: { status?: string; provider?: string; attempt?: number; resumable?: boolean } | null;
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

const { node, nodeProps, outputs } = useNode({ label: "资产卡" });
const localCardOverride = ref<VisualCardData | null>(null);
watch(() => (node.data as { c2d?: VisualCardData }).c2d, () => {
  localCardOverride.value = null;
});
const card = computed<VisualCardData>(() => localCardOverride.value ?? ((node.data as { c2d?: VisualCardData }).c2d ?? {}));

const shownMediaUrl = computed(() => toRelativeApiUrl(card.value.mediaUrl || card.value.writeback?.mediaUrl || null) || "");
// The picture fades in once it has loaded; a new address starts the shimmer again.
const imgLoaded = ref(false);
watch(shownMediaUrl, () => {
  imgLoaded.value = false;
});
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
const emptyStateText = computed(() => {
  if (card.value.category === "style" && card.value.producer === "text_only") return "纯文字画风说明，没有生成过图片";
  const st = card.value.status;
  if (st === "deferred") return "等视频拍完后，从最后一帧取图";
  if (st === "disabled") return "暂不使用";
  if (st === "needs_attention") return "需重新生成或上传参考图";
  return "待生成，或上传参考图";
});
const REVIEW_STATUS: Record<string, string> = {
  passed: "通过",
  rejected: "未通过",
  failed: "异常",
  skipped: "已跳过",
  skipped_user_ref: "上传图免审",
  planned: "待审",
};
const reviewStatusText = (status?: string) => (status && REVIEW_STATUS[status]) || "结果未记录";
const clusterBadge = computed(() => {
  const c = card.value;
  if (!c.visualClusterId) return "";
  if (c.isClusterMaster) return c.clusterZoneCount ? `母场景 · 含 ${c.clusterZoneCount} 个子区` : "";
  return c.category === "scene_child" ? "空间子区" : "";
});
// ACT: 「继续取回」 still goes through the paid estimate + confirm (the sidecar asks an estimate token for every generate
// op, and the estimate prices a new image, so a short budget can block it); the engine then polls the held task.
const resumeTip = "「继续取回」会先估价确认（估价按一次新生成计算，预算不够时会被拦下），确认后先尝试取回上次那张图";
const imageJobTip = computed(() => {
  const job = card.value.imageJob;
  if (!job) return "";
  const head = [job.provider ? enumLabel("mediaModel", job.provider) : "", job.attempt ? `第 ${job.attempt} 次` : ""].filter(Boolean).join(" · ");
  return `${head ? `${head}：` : ""}${job.resumable ? `生成服务那边还留着上次提交的生图任务；${resumeTip}` : "上次提交的生图还没有结果"}`;
});
const generateLabel = computed(() => (card.value.imageJob?.resumable ? "继续取回" : card.value.mediaUrl ? "重新生成 $" : "生成 $"));
const generateTip = computed(() => (card.value.imageJob?.resumable ? resumeTip : "计费生成：点击后先估价再确认"));
/** The override as written, without the pipeline's mode tag (EDIT_SELF: / REPLACE_T2I: / REPLACE:). */
const stripPromptTag = (text?: string) => String(text || "").replace(/^\s*(?:EDIT_SELF|REPLACE_T2I|REPLACE)\s*:\s*/i, "");

const aspectClass = computed(() => {
  const asp = String(card.value.aspect || "3:4").trim();
  if (asp === "9:16") return "ratio9x16";
  if (asp === "16:9") return "ratio16x9";
  if (asp === "1:1") return "ratio1x1";
  return "ratio3x4";
});

const categoryIcon = computed(() => {
  const cat = card.value.category || "";
  if (cat.startsWith("scene")) return IconBuildingArch;
  if (cat === "prop") return IconKey;
  if (cat === "style") return IconPalette;
  return IconUser;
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
  const label = op === "generate_one" ? "生成图片" : "重新生成";
  const outcome = await spendConfirm.value.run({
    title: `${label} · ${cardName.value}`,
    actionLabel: label,
    request: { projectId, kind: "cardOp", params: { cardId, op } },
    lines: [
      `出图模型：${modelName.value}。将生成新卡片版本并自动启用，旧版本可在「版本」中切换。`,
      "引用本卡的生成段将标记为「条件已变·待人工确认」；后续运行「全流程出片」时会自动重拍。",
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

async function replaceSource(change: CardSourceChange, signal?: AbortSignal) {
  const { projectId, cardId, activeVersionId } = card.value;
  if (!projectId || !cardId || !spendConfirm.value) return null;
  const outcome = await spendConfirm.value.runChange<CardOpResult>({ projectId, cardId, ...change },
    () => !readOnly.value && projectId === card.value.projectId && cardId === card.value.cardId && activeVersionId === card.value.activeVersionId,
    signal);
  if (!outcome.ok) return null;
  const res = outcome.result;
  if (res.card && projectId === card.value.projectId && cardId === card.value.cardId) localCardOverride.value = { ...card.value, ...res.card };
  emitC2dRefresh(projectId);
  return res;
}

async function onUploadFile(ev: Event) {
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
    if (res) ElMessage.success("已用你上传的图替换并锁定");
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
  name: "cardOp",
  description:
    "对当前视觉资产卡执行单卡操作。generate_one / reroll_one 是付费媒体：界面上先弹估价，用户点带金额的确认按钮才会生成，"
    + "revert_version 切回历史版本前会估价，若影响已拍视频或需付费则要求确认。用户取消返回 started=false。lock_card 免费。项目运行中（只读）时全部拒绝。",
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
    if (args.op === "revert_version") {
      if (!args.versionId) throw new Error("请指定要切换的历史版本");
      const res = await replaceSource({ op: "revert_version", versionId: args.versionId }, signal);
      return res ?? { started: false, message: "没有切换版本。" };
    }
    const res = await c2dPost<{ card?: VisualCardData }>("cardOp", {
      projectId,
      cardId,
      op: args.op,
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
  gap: 2px;
  padding: 4px;
  border-radius: var(--uiRadiusPill);
  background: var(--uiCard);
  border: 1px solid var(--uiLine);
  box-shadow: var(--uiShadowFloat);
  animation: toolbarIn var(--uiBase) var(--uiEase);

  :deep(.el-button) {
    height: 28px;
    padding-inline: 10px;
    border-radius: var(--uiRadiusPill);
    font-weight: 550;
  }

  :deep(.el-button:not(.uiInkButton)) {
    --el-button-bg-color: transparent;
    --el-button-border-color: transparent;
    --el-button-text-color: var(--el-text-color-regular);
    --el-button-hover-bg-color: var(--el-fill-color-light);
    --el-button-hover-border-color: transparent;
    --el-button-hover-text-color: var(--uiInk);
    --el-button-active-bg-color: var(--el-fill-color);
    --el-button-active-border-color: transparent;
    --el-button-disabled-bg-color: transparent;
    --el-button-disabled-border-color: transparent;
  }

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  :deep(.el-button.lockOn) {
    --el-button-text-color: var(--uiOk);
    --el-button-hover-text-color: var(--uiOk);
  }

  .count {
    font-family: var(--uiMono);
    font-variant-numeric: tabular-nums;
  }
}

@keyframes toolbarIn {
  from { opacity: 0; transform: translateY(4px) scale(0.98); filter: blur(3px); }
}

.c2dVisualCard {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  color: var(--el-text-color-regular);

  .metaLine {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    min-height: 22px;

    .subLabel {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 12px;
      color: var(--uiMuted);
    }

    .uiPill {
      flex-shrink: 0;
    }
  }

  .tagRow {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    min-width: 0;
  }

  // Facts about the card (cluster, neighbours): small, muted, no colour of their own.
  .miniChip {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 2px 8px;
    border-radius: var(--uiRadiusPill);
    background: var(--el-fill-color-light);
    color: var(--uiMuted);
    font-size: 11px;
    line-height: 16px;

    &.imageJob {
      background: color-mix(in srgb, var(--uiLive) 9%, transparent);
    }
  }

  .liveLine {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    line-height: 1.45;
  }

  .noticeLine {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--uiMuted);

    .noticeIcon {
      flex: none;
      width: 14px;
      height: 14px;
      margin-top: 2px;
      stroke-width: 1.75;
    }

    &.warn .noticeIcon {
      color: var(--uiWarn);
    }
  }

  .attention {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--uiBad) 8%, transparent);
    font-size: 12px;
    line-height: 1.45;

    .attentionHead {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--uiBad);
      font-weight: 550;
    }

    small {
      padding-inline-start: 22px;
      font-size: 11px;
      color: var(--uiMuted);
    }
  }

  .mediaViewport {
    position: relative;
    isolation: isolate;
    width: 100%;
    border-radius: var(--uiRadiusCard);
    overflow: hidden;
    background: var(--el-fill-color-lighter);
    box-shadow: inset 0 0 0 1px var(--uiLine);
    display: grid;
    place-items: center;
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

    // The picture settles in from a slight blur once it has loaded; until then the veil below shimmers.
    .cardImg {
      position: absolute;
      inset: 0;
      z-index: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      opacity: 0;
      transform: scale(1.015);
      filter: blur(8px);
      transition: opacity var(--uiSlow) var(--uiEase), transform 520ms var(--uiEase), filter var(--uiSlow) var(--uiEase);

      &.isLoaded {
        opacity: 1;
        transform: none;
        filter: none;
      }

      // A replaced picture fades out under the new one's veil.
      &.imgSwap-leave-active {
        transition: opacity var(--uiBase) var(--uiEase);
      }

      &.imgSwap-leave-to {
        opacity: 0;
      }
    }

    .loadingVeil {
      position: absolute;
      inset: 0;
      z-index: 1;
      display: block;
      height: auto;
      border-radius: 0;
      pointer-events: none;
    }

    .placeholder {
      position: relative;
      z-index: 2;
      box-sizing: border-box;
      max-width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 16px;
      text-align: center;

      .emptyIcon {
        width: 22px;
        height: 22px;
        margin-bottom: 4px;
        color: var(--uiFaint);
        stroke-width: 1.5;
      }

      .emptyState {
        font-size: 12px;
        font-weight: 550;
        color: var(--el-text-color-regular);
      }

      .emptyModel {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 11px;
        color: var(--uiFaint);
      }
    }

    .veil-enter-active { transition: opacity var(--uiBase) var(--uiEase); }
    .veil-leave-active { transition: opacity var(--uiSlow) var(--uiEase); }
    .veil-enter-from,
    .veil-leave-to { opacity: 0; }

    // Badges sit on one soft gradient across the top of the picture instead of each in its own dark box.
    .scrim {
      position: absolute;
      inset: 0 0 auto;
      z-index: 2;
      height: 64px;
      background: linear-gradient(to bottom, rgb(0 0 0 / 46%), rgb(0 0 0 / 14%) 55%, transparent);
      pointer-events: none;
    }

    .cornerBadge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 22px;
      min-width: 22px;
      box-sizing: border-box;
      padding: 0 6px;
      border-radius: var(--uiRadiusPill);
      font-size: 11px;
      font-weight: 550;
      line-height: 1;
      color: var(--uiMuted);
      transition: color var(--uiBase), background-color var(--uiBase), opacity var(--uiFast), transform var(--uiFast) var(--uiEase);

      svg {
        width: 14px;
        height: 14px;
        stroke-width: 1.75;
      }

      &.mono {
        font-family: var(--uiMono);
        font-variant-numeric: tabular-nums;
      }

      &.topLeft {
        position: absolute;
        z-index: 3;
        inset-block-start: 6px;
        inset-inline-start: 6px;
      }

      &.danger {
        padding: 0;
        background: var(--uiBad);
        color: #fff;
      }

      &.locked {
        padding: 0;
      }

      &.dryBadge {
        background: color-mix(in srgb, var(--uiWarn) 16%, transparent);
        color: var(--uiWarn);
      }

      &.zoomBtn {
        padding: 0;
        width: 26px;
        height: 26px;
        border: 0;
        cursor: pointer;
        background: rgb(0 0 0 / 32%);
        backdrop-filter: blur(6px);
        color: #fff;
        opacity: 0;
        transform: scale(0.92);

        &:hover {
          background: rgb(0 0 0 / 48%);
        }

        &:active {
          transform: scale(0.97);
        }

        &:focus-visible {
          opacity: 1;
          transform: none;
          outline: 2px solid var(--uiLive);
          outline-offset: 2px;
        }
      }
    }

    &:hover .zoomBtn {
      opacity: 1;
      transform: none;
    }

    // Over a picture the badges read white on the gradient.
    &.hasMedia .cornerBadge:not(.danger, .zoomBtn) {
      color: rgb(255 255 255 / 94%);
      text-shadow: 0 1px 2px rgb(0 0 0 / 35%);

      &.dryBadge {
        background: rgb(255 255 255 / 18%);
      }
    }

    .cornerGroup.topRight {
      position: absolute;
      z-index: 3;
      inset-block-start: 6px;
      inset-inline-end: 6px;
      display: flex;
      gap: 2px;
      align-items: center;
    }
  }

  // The provenance chain reads as one quiet line of muted text; it is still the button that opens the details.
  :deep(.c2dProvChip) {
    margin: 0;
    padding: 2px 0;
    border: 0;
    border-radius: 4px;
    background: none;
    color: var(--uiMuted);
    font-size: 11px;
    gap: 4px;
    transition: color var(--uiFast);

    .arrow {
      color: var(--uiFaint);
    }

    &:hover {
      color: var(--uiInk);
    }

    &:focus-visible {
      outline: 2px solid var(--uiLive);
      outline-offset: 2px;
    }
  }

  .summaryRow {
    display: flex;
    align-items: center;
    gap: 8px;

    .summaryText {
      flex: 1;
      min-width: 0;
      font-size: 12px;
      line-height: 1.5;
      color: var(--el-text-color-regular);
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;

      &.isEmpty {
        color: var(--uiFaint);
      }
    }

    .quickGenBtn {
      flex-shrink: 0;
      height: 28px;
      padding-inline: 12px;
    }
  }

  .hiddenFile {
    display: none;
  }
}

.tweakDialogBody {
  display: flex;
  flex-direction: column;
  gap: 16px;
  font-size: 13px;
  color: var(--el-text-color-regular);

  .modeBar {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 12px;
    font-size: 12px;

    .engineMeta {
      color: var(--uiMuted);
      font-family: var(--uiMono);
    }

    .costHint {
      color: var(--uiWarn);
    }
  }

  .promptSection {
    display: flex;
    flex-direction: column;
    gap: 6px;

    .sectionLabel {
      font-size: 12px;
      font-weight: 550;
      color: var(--uiMuted);
    }

    .basePromptBox {
      max-height: 148px;
      overflow-y: auto;
      padding: 10px 12px;
      border-radius: var(--uiRadiusCard);
      background: var(--el-fill-color-lighter);
      font-size: 12px;
      line-height: 1.6;
      color: var(--el-text-color-regular);
      white-space: pre-wrap;
      word-break: break-word;
    }
  }

  .activeOverrideNote {
    padding: 8px 12px;
    border-radius: var(--uiRadiusCard);
    font-size: 12px;
    line-height: 1.5;
    background: color-mix(in srgb, var(--uiLive) 8%, transparent);
    color: var(--el-text-color-regular);

    strong {
      font-weight: 550;
      color: var(--uiInk);
    }
  }
}

.historyGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;

  .historyItem {
    border-radius: var(--uiRadiusCard);
    padding: 8px;
    display: flex;
    gap: 12px;
    align-items: center;
    box-shadow: inset 0 0 0 1px var(--uiLine);
    animation: historyIn var(--uiSlow) var(--uiEase) backwards;
    transition: box-shadow var(--uiBase) var(--uiEase), background-color var(--uiBase) var(--uiEase);

    @for $i from 2 through 6 {
      &:nth-child(#{$i}) { animation-delay: #{($i - 1) * 30}ms; }
    }

    &:hover {
      background: var(--el-fill-color-lighter);
    }

    &.activeVer {
      box-shadow: inset 0 0 0 1.5px var(--uiLive);
      background: color-mix(in srgb, var(--uiLive) 6%, transparent);
    }

    .histThumb {
      flex: none;
      width: 72px;
      height: 72px;
      object-fit: cover;
      background: var(--el-fill-color-light);
      border-radius: var(--ui-radius);
    }

    .histMeta {
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      font-size: 12px;

      strong {
        font-weight: 600;
        color: var(--uiInk);
      }

      small {
        font-size: 11px;
        color: var(--uiMuted);
        font-family: var(--uiMono);
      }

      .el-button {
        margin-top: 4px;
        border-radius: var(--uiRadiusPill);
      }
    }
  }
}

@keyframes historyIn {
  from { opacity: 0; transform: translateY(6px); filter: blur(3px); }
}

.liveNote {
  color: var(--uiMuted);
  font-size: 12px;
}
</style>
