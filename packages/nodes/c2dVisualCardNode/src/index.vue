<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true">
    <div class="c2dVisualCard nodrag nopan nowheel" @pointerdown.stop @dblclick.stop>
      <div class="metaHeader">
        <span class="subLabel">{{ card.subtitle || card.category }}</span>
        <div class="pillGroup">
          <el-tag v-if="card.locked" size="small" type="success" effect="dark">🔒 已锁</el-tag>
          <el-tag v-if="card.sourceType === 'user_ref'" size="small" type="primary">👤 用户覆盖</el-tag>
          <el-tag v-if="card.status === 'needs_attention'" size="small" type="danger" effect="dark">🚨 熔断待处理</el-tag>
          <el-tag v-if="card.beforeLine" size="small" type="warning">镜前态变</el-tag>
          <el-tag v-if="card.activeVersionId" size="small" type="info">{{ card.activeVersionId }}</el-tag>
        </div>
      </div>

      <div v-if="card.parentUpdatedNotice" class="noticeBar">
        ⚠️ {{ card.parentUpdatedNotice.message || "上游父卡已更新，本卡因锁定/用户覆盖受保护未自动重绘" }}
      </div>
      <div v-if="card.warnings?.length" class="warnBar">
        💡 提示：{{ card.warnings.join(" · ") }}
      </div>

      <div class="previewFrame" @click.stop="card.mediaUrl && (viewerVisible = true)">
        <img v-if="card.mediaUrl" :src="card.mediaUrl" :alt="card.title" class="cardImg" />
        <div v-else class="emptyBox">
          <span>待生成 ({{ card.aspect || "3:4" }})</span>
          <small>{{ card.model || "单集模型锁待定" }}</small>
        </div>
      </div>

      <div class="summaryText">{{ card.summary || "暂无描述" }}</div>

      <input ref="fileInputRef" type="file" accept="image/*" class="hiddenFile" @change="onUploadFile" />
      <div class="opsBar">
        <el-button size="small" :loading="busy" @click.stop="runCardOp(card.mediaUrl ? 'reroll_one' : 'generate_one')">
          {{ card.mediaUrl ? "重抽" : "生成" }}
        </el-button>
        <el-button size="small" @click.stop="openTweakDialog">改词重抽</el-button>
        <el-button size="small" :loading="busy" @click.stop="fileInputRef?.click()">上传</el-button>
        <el-button size="small" @click.stop="openHistory">历史({{ card.versionCount ?? 0 }})</el-button>
        <el-button size="small" :type="card.locked ? 'success' : 'default'" @click.stop="toggleLock">
          {{ card.locked ? "解锁" : "锁定" }}
        </el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-image-viewer v-if="viewerVisible && card.mediaUrl" :urlList="[card.mediaUrl]" teleported @close="viewerVisible = false" />

  <el-dialog v-model="tweakVisible" :title="`微调提示词并重抽 · ${card.title || card.cardId}`" width="520px" appendToBody>
    <div class="dialogBody">
      <el-input v-model="promptPatch" type="textarea" :rows="5" placeholder="输入补充外观/光影修改说明（默认走 $0 预演模式，不消耗付费额度）" />
    </div>
    <template #footer>
      <el-button @click="tweakVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="confirmTweakReroll">确认重抽候选</el-button>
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
import { computed, ref, watch } from "vue";
import { IconUserScan } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElImageViewer, ElInput, ElMessage, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dGet, c2dPost, emitC2dRefresh, readFileAsDataUrl } from "@toonflow/node-shared/c2dClient";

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
  promptText?: string;
  versionCount?: number;
  activeVersionId?: string;
  model?: string;
  warnings?: string[];
  parentUpdatedNotice?: { message?: string } | null;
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

const { node, nodeProps } = useNode({ label: "02A 视觉卡" });
const localCardOverride = ref<VisualCardData | null>(null);
watch(() => (node.data as { c2d?: VisualCardData }).c2d, () => {
  localCardOverride.value = null;
});
const card = computed<VisualCardData>(() => localCardOverride.value ?? ((node.data as { c2d?: VisualCardData }).c2d ?? {}));

const busy = ref(false);
const viewerVisible = ref(false);
const tweakVisible = ref(false);
const promptPatch = ref("");
const historyVisible = ref(false);
const historyVersions = ref<HistoryItem[]>([]);
const fileInputRef = ref<HTMLInputElement>();

async function runCardOp(op: "generate_one" | "reroll_one", extraPrompt?: string) {
  if (!card.value.projectId || !card.value.cardId) return;
  busy.value = true;
  try {
    const res = await c2dPost<{ card?: VisualCardData; circuitBroken?: boolean; error?: string }>("cardOp", {
      projectId: card.value.projectId,
      cardId: card.value.cardId,
      op,
      promptPatch: extraPrompt,
      executionMode: "dry",
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
    if (res.circuitBroken) ElMessage.warning(`单卡已熔断保护: ${res.error}`);
    else ElMessage.success(`${card.value.cardId} 已更新至 ${res.card?.activeVersionId || "新版"}`);
    emitC2dRefresh(card.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "操作失败");
  } finally {
    busy.value = false;
  }
}

function openTweakDialog() {
  promptPatch.value = "";
  tweakVisible.value = true;
}

async function confirmTweakReroll() {
  await runCardOp(card.value.mediaUrl ? "reroll_one" : "generate_one", promptPatch.value);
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
      executionMode: "dry",
    });
    if (res.card) localCardOverride.value = { ...card.value, ...res.card };
    emitC2dRefresh(card.value.projectId);
    return res;
  },
});
</script>

<style lang="scss" scoped>
.c2dVisualCard {
  width: 310px;
  display: flex;
  flex-direction: column;
  gap: 8px;

  .metaHeader {
    display: flex;
    flex-direction: column;
    gap: 4px;

    .subLabel {
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }

    .pillGroup {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
  }

  .noticeBar {
    padding: 5px 8px;
    border-radius: 5px;
    font-size: 11px;
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning-dark-2);
  }

  .warnBar {
    padding: 4px 8px;
    border-radius: 5px;
    font-size: 11px;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-secondary);
  }

  .previewFrame {
    width: 100%;
    height: 176px;
    border-radius: 6px;
    overflow: hidden;
    background: #808080;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: zoom-in;

    .cardImg {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .emptyBox {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      color: #f3f4f6;
      font-size: 12px;
    }
  }

  .summaryText {
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-regular);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .hiddenFile {
    display: none;
  }

  .opsBar {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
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
      object-fit: contain;
      background: #808080;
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
</style>
