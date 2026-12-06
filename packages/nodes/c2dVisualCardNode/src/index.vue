<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button v-if="shownMediaUrl" size="small" title="查看大图" @click.stop="viewerVisible = true">🔍</el-button>
        <el-button v-if="card.status !== 'deferred' && card.status !== 'disabled'" size="small" :loading="busy" @click.stop="handleDirectReroll">
          {{ card.mediaUrl ? "🎲 重抽" : "✨ 生成" }}
        </el-button>
        <el-button size="small" @click.stop="openTweakDialog">✏️ 改词</el-button>
        <el-button size="small" :loading="busy" @click.stop="fileInputRef?.click()">📤 上传</el-button>
        <el-button size="small" @click.stop="openHistory">🕘 {{ card.versionCount ?? 0 }}</el-button>
        <el-button size="small" :type="card.locked ? 'success' : 'default'" @click.stop="toggleLock">
          {{ card.locked ? "🔓 解锁" : "🔒 锁定" }}
        </el-button>
      </div>
    </template>

    <div class="c2dVisualCard">
      <div class="metaLine">
        <span class="subLabel">{{ card.subtitle || card.category }}</span>
        <span v-if="card.sourceType === 'user_ref'" class="miniPill userRef">覆盖</span>
        <span v-if="card.beforeLine" class="miniPill beforeLine">镜前</span>
      </div>

      <div v-if="card.parentUpdatedNotice" class="noticeBar">
        ⚠️ {{ card.parentUpdatedNotice.message || "父卡已更新，本卡受锁定/覆盖保护" }}
      </div>

      <div class="mediaViewport" :class="aspectClass">
        <img v-if="shownMediaUrl" :src="shownMediaUrl" :alt="card.title" class="cardImg" />
        <div v-else class="emptyGlass">
          <span class="emptyIcon">{{ categoryGlyph }}</span>
          <strong class="emptyState">{{ emptyStateText }}</strong>
          <small v-if="card.category !== 'style'" class="emptyModel">{{ card.model || "单集模型锁待定" }}</small>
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
          <span v-if="card.executionMode === 'dry_preview'" class="cornerBadge dryBadge">Offline 占位</span>
          <span v-if="card.locked" class="cornerBadge locked">🔒</span>
          <span v-if="card.activeVersionId" class="cornerBadge">{{ card.activeVersionId }}</span>
        </div>
      </div>

      <div v-if="card.status === 'needs_attention'" class="noticeBar" role="alert">
        {{ card.lastError || "资产未通过质检" }}
        <small v-if="card.gateSummary">L1: {{ card.gateSummary.l1_status }} · ArcFace {{ card.gateSummary.arcface_score ?? (card.gateSummary.arcfaceNote || "未记录") }}<template v-if="card.gateSummary.arcface_score != null && card.gateSummary.arcface_embedding_model"> · {{ card.gateSummary.arcface_embedding_model }}</template></small>
        <small v-if="card.gateSummary?.arcfaceNote && card.gateSummary.arcface_score != null">{{ card.gateSummary.arcfaceNote }}</small>
        <small v-if="card.gateSummary?.defects?.length">{{ card.gateSummary.defects.join(" · ") }}</small>
      </div>
      <div v-if="card.status === 'deferred' && card.writeback" class="noticeBar">
        04 已用镜头 {{ card.writeback.shotId || "?" }}（{{ card.writeback.producerCall || "?" }}）尾帧回写，图为回写结果
      </div>
      <div v-else-if="card.status === 'deferred'" class="noticeBar">等待镜后尾帧回写</div>
      <c2dProvenance :provenance="card.provenance" :basePrompt="card.basePrompt" :title="card.title || card.cardId" :note="card.gateSummary?.arcfaceNote" />
      <div class="summaryRow">
        <span class="summaryText" :title="card.summary">{{ card.summary || "暂无资产描述" }}</span>
        <el-button
          v-if="!card.mediaUrl && card.status !== 'deferred' && card.status !== 'disabled'"
          size="small"
          type="primary"
          plain
          class="quickGenBtn nodrag nopan"
          :loading="busy"
          @pointerdown.stop
          @click.stop="runCardOp('generate_one')">
          生成
        </el-button>
      </div>

      <input ref="fileInputRef" type="file" accept="image/*" class="hiddenFile nodrag nopan" @change="onUploadFile" />
    </div>
  </nodeSkeleton>

  <el-image-viewer v-if="viewerVisible && shownMediaUrl" :urlList="[shownMediaUrl]" teleported @close="viewerVisible = false" />

  <el-dialog v-model="tweakVisible" :title="`微调提示词并重抽 · ${card.title || card.cardId}`" width="580px" appendToBody>
    <div class="tweakDialogBody">
      <div class="modeBar">
        <span class="engineMeta">
          {{ card.provider || "image" }} · {{ card.model || "default" }}
        </span>
        <div class="inlineModeSwitch" role="group" aria-label="微调执行模式">
          <button
            type="button"
            class="miniModeBtn"
            :class="{ active: currentExecMode === 'dry' }"
            @click="switchExecMode('dry')">Offline Mode</button>
          <button
            type="button"
            class="miniModeBtn live"
            :class="{ active: currentExecMode === 'live' }"
            @click="switchExecMode('live')">⚡ Live 真实生图</button>
        </div>
      </div>

      <div class="promptSection">
        <div class="sectionLabel">{{ card.basePromptLabel || "底层基准英文 Prompt" }}</div>
        <div class="basePromptBox">{{ card.basePrompt || card.promptText || "（由 Stage 01 view_2a 自动组装英文生图提示词）" }}</div>
        <div class="liveNote">Live 重抽由 02A 流水线按当前剧本重新拼 prompt，再追加下面的微调；Offline 占位图只用上面这段文字。</div>
      </div>

      <div v-if="card.promptOverride" class="activeOverrideNote">
        <strong>当前已生效英文微调：</strong>{{ card.promptOverride }}
      </div>

      <div v-if="currentExecMode === 'dry' && card.mediaUrl && card.executionMode !== 'dry_preview'" class="dryWarnNote">
        ⚠️ 当前处于 <strong>Offline Mode</strong>：确认后会生成一张离线占位图，并<strong>替换当前生效版本</strong>（原 <code>{{ card.activeVersionId || "v1" }}</code> 保留在历史里可以切回），引用它的镜头会被标记待重拍；若要调用真实模型生图，请在上方切换为 <strong>⚡ Live 真实生图</strong>。
      </div>

      <div class="promptSection">
        <div class="sectionLabel">补充 / 微调指令（可选，留空即按原 Prompt 重抽）</div>
        <el-input
          v-model="promptPatch"
          type="textarea"
          :rows="4"
          placeholder="输入外观 / 光影 / 材质修改说明（支持中文或英文；Live 模式下自动将引号外中文译为英文追加到底层 Prompt，引号内台词/看板文字原样保留）" />
      </div>
    </div>
    <template #footer>
      <el-button @click="tweakVisible = false">取消</el-button>
      <el-button
        v-if="card.promptOverride || card.promptNote || promptPatch.trim()"
        :loading="busy"
        @click="confirmTweakReroll(true)">清空微调并重抽</el-button>
      <el-button type="primary" :loading="busy" @click="confirmTweakReroll(false)">
        {{ currentExecMode === "live" ? "⚡ 确认微调并 Live 重抽" : "确认微调并生成 Offline 占位图" }}
      </el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="dryGuardVisible" :title="`重抽模式确认 · ${card.title || card.cardId}`" width="460px" appendToBody>
    <div class="dryGuardBody">
      <p>
        当前画布顶栏处于 <strong>Offline Mode</strong>。直接重抽会生成一张离线占位图，并<strong>替换当前生效版本</strong>
        （原真实图片保留为 <code>{{ card.activeVersionId || "v1" }}</code>，可以切回）；引用它的镜头会被标记待重拍，切回原图也不会撤销这个标记。
      </p>
      <p class="subHint">
        若要调用真实生图模型（<code>{{ card.provider || "image" }} · {{ card.model || "default" }}</code>）重新绘制，请切换到 <strong>Live</strong> 模式。
      </p>
    </div>
    <template #footer>
      <el-button @click="dryGuardVisible = false">取消</el-button>
      <el-button :loading="busy" @click="confirmDryGuard('dry')">仅生成离线占位图（会替换当前版本）</el-button>
      <el-button type="primary" :loading="busy" @click="confirmDryGuard('live')">⚡ 切换 Live 真实重抽</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="historyVisible" :title="`候选版本历史 ($0 秒切) · ${card.title || card.cardId}`" width="620px" appendToBody>
    <div class="historyGrid">
      <div v-for="ver in historyVersions" :key="ver.versionId" class="historyItem" :class="{ activeVer: ver.active }">
        <img v-if="ver.mediaUrl" :src="ver.mediaUrl" class="histThumb" />
        <div class="histMeta">
          <strong>{{ ver.versionId }} ({{ ver.sourceType }})</strong>
          <small>{{ ver.model || "default" }}</small>
          <el-button size="small" type="primary" :disabled="ver.active" :loading="busy" @click="revertTo(ver.versionId)">
            {{ ver.active ? "当前生效" : "$0 切回此版" }}
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, watchEffect } from "vue";
import { IconUserScan } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElImageViewer, ElInput, ElMessage } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import {
  c2dGet,
  c2dPost,
  emitC2dRefresh,
  getC2dExecutionMode,
  onC2dExecutionModeChange,
  readFileAsDataUrl,
  setC2dExecutionMode,
  type C2dExecutionMode,
} from "@toonflow/node-shared/c2dClient";
import c2dProvenance, { type C2dProvenance } from "@toonflow/node-shared/c2dProvenance";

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
    { id: "scriptIn", type: "target", dataType: "*", label: "上游输入" },
    { id: "assetOut", type: "source", dataType: "*", label: "资产血缘输出" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps, outputs } = useNode({ label: "02A 视觉卡" });
const localCardOverride = ref<VisualCardData | null>(null);
watch(() => (node.data as { c2d?: VisualCardData }).c2d, () => {
  localCardOverride.value = null;
});
const card = computed<VisualCardData>(() => localCardOverride.value ?? ((node.data as { c2d?: VisualCardData }).c2d ?? {}));

const shownMediaUrl = computed(() => card.value.mediaUrl || card.value.writeback?.mediaUrl || "");
const emptyStateText = computed(() => {
  if (card.value.category === "style" && card.value.producer === "text_only") return "纯文字画风说明，没有生成过图片";
  const st = card.value.status;
  if (st === "deferred") return "等待镜后尾帧回写";
  if (st === "disabled") return "保留关闭";
  if (st === "needs_attention") return "需重抽或人工覆盖";
  return "待生成 / 上传参考";
});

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
const dryGuardVisible = ref(false);
const promptPatch = ref("");
const historyVisible = ref(false);
const historyVersions = ref<HistoryItem[]>([]);
const fileInputRef = ref<HTMLInputElement>();
const currentExecMode = ref<C2dExecutionMode>(getC2dExecutionMode());
const stopModeListen = onC2dExecutionModeChange((mode) => {
  currentExecMode.value = mode;
});
onBeforeUnmount(() => {
  stopModeListen();
});

async function switchExecMode(mode: C2dExecutionMode): Promise<boolean> {
  const prev = currentExecMode.value;
  try {
    const confirmed = await setC2dExecutionMode(mode);
    currentExecMode.value = confirmed;
    return true;
  } catch (err) {
    currentExecMode.value = prev;
    ElMessage.error(err instanceof Error ? err.message : "切换运行模式失败");
    return false;
  }
}

async function runCardOp(
  op: "generate_one" | "reroll_one",
  extraPrompt?: string,
  clearPromptOverride = false,
  overrideMode?: C2dExecutionMode,
) {
  if (!card.value.projectId || !card.value.cardId) return;
  const effMode = overrideMode ?? currentExecMode.value;
  busy.value = true;
  try {
    const res = await c2dPost<{
      card?: VisualCardData;
      circuitBroken?: boolean;
      error?: string;
      translatedPromptOverride?: string;
    }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op,
      promptPatch: extraPrompt,
      clearPromptOverride: clearPromptOverride || undefined,
      executionMode: effMode,
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
    if (res.circuitBroken) {
      ElMessage.warning(`单卡已熔断保护: ${res.error || res.card?.lastError || "请尝试微调提示词或上传参考图"}`);
    } else if (res.translatedPromptOverride) {
      ElMessage.success(`${card.value.cardId} 已自动转译微调词并更新至 ${res.card?.activeVersionId || "新版"}`);
    } else {
      ElMessage.success(`${card.value.cardId} 已更新至 ${res.card?.activeVersionId || "新版"}`);
    }
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "操作失败");
  } finally {
    busy.value = false;
  }
}

function handleDirectReroll() {
  if (!card.value.mediaUrl) {
    void runCardOp("generate_one");
    return;
  }
  if (currentExecMode.value === "dry" && card.value.executionMode !== "dry_preview") {
    dryGuardVisible.value = true;
    return;
  }
  void runCardOp("reroll_one");
}

async function confirmDryGuard(targetMode: C2dExecutionMode) {
  if (targetMode === "live") {
    const ok = await switchExecMode("live");
    if (!ok) return;
  }
  dryGuardVisible.value = false;
  await runCardOp("reroll_one", undefined, false, targetMode);
}

function openTweakDialog() {
  promptPatch.value = card.value.promptNote || card.value.promptOverride || "";
  tweakVisible.value = true;
}

async function confirmTweakReroll(clearOverride = false) {
  const raw = clearOverride ? "" : promptPatch.value.trim();
  const shouldClear = clearOverride || (!raw && Boolean(card.value.promptOverride || card.value.promptNote));
  await runCardOp(
    card.value.mediaUrl ? "reroll_one" : "generate_one",
    raw || undefined,
    shouldClear,
  );
  tweakVisible.value = false;
}

async function onUploadFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || !card.value.projectId || !card.value.cardId) return;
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
    ElMessage.success("已上传覆盖并自动完成中性灰归一化与锁定");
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
    const res = await c2dPost<{ card?: VisualCardData; locked?: boolean }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op: "lock_card",
      locked: !card.value.locked,
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "锁定切换失败");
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
    ElMessage.error(err instanceof Error ? err.message : "读取历史失败");
  }
}

async function revertTo(versionId: string) {
  if (!card.value.projectId || !card.value.cardId) return;
  busy.value = true;
  try {
    const res = await c2dPost<{ card?: VisualCardData }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op: "revert_version",
      versionId,
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
    ElMessage.success(`已 $0 秒切回 ${versionId}`);
    await openHistory();
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "版本回退失败");
  } finally {
    busy.value = false;
  }
}

nodeTools.register({
  name: "cardOp",
  description: "对当前 02A 视觉资产卡执行单卡操作 (generate_one / reroll_one / revert_version / lock_card)",
  parameters: z.strictObject({
    op: z.enum(["generate_one", "reroll_one", "revert_version", "lock_card"]),
    promptPatch: z.string().optional(),
    versionId: z.string().optional(),
    locked: z.boolean().optional(),
  }),
  async execute(args) {
    if (!card.value.projectId || !card.value.cardId) throw new Error("缺少卡片上下文");
    const res = await c2dPost<{ card?: VisualCardData }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      ...args,
      executionMode: getC2dExecutionMode(),
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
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

    .inlineModeSwitch {
      display: inline-flex;
      border-radius: 6px;
      overflow: hidden;
      border: 1px solid var(--el-border-color);

      .miniModeBtn {
        border: 0;
        background: transparent;
        color: var(--el-text-color-regular);
        font-size: 11px;
        padding: 4px 10px;
        cursor: pointer;

        &.active {
          background: var(--el-color-primary);
          color: #fff;
          font-weight: 600;
        }

        &.live.active {
          background: var(--el-color-warning);
          color: #1e293b;
        }
      }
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

  .dryWarnNote {
    padding: 8px 10px;
    border-radius: 6px;
    font-size: 12px;
    line-height: 1.45;
    background: var(--el-color-warning-light-9);
    border: 1px solid var(--el-color-warning-light-5);
    color: var(--el-text-color-primary);
  }
}

.dryGuardBody {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  line-height: 1.55;

  p {
    margin: 0;
  }

  .subHint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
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
