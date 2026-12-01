<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true">
    <div class="c2dRolloutCard nodrag nopan nowheel" @pointerdown.stop @dblclick.stop>
      <div class="topTags">
        <el-tag size="small" type="danger" effect="dark">{{ callData.callId }}</el-tag>
        <el-tag size="small" type="info">{{ callData.controlLevel || "L2" }} · {{ callData.durationSec }}s</el-tag>
        <el-tag size="small" :type="(callData.takesCount ?? 0) > 0 ? 'success' : 'warning'">
          {{ callData.takesCount ?? 0 }} Takes
        </el-tag>
      </div>

      <div v-if="callData.dirtyReason" class="dirtyBanner">
        {{ callData.dirtyReason }}
      </div>

      <video v-if="activeVideoUrl" :src="activeVideoUrl" controls preload="metadata" class="videoFrame" />
      <div v-else class="emptyVideo">尚无视频采样 · 点击下方 Rollout 生成候选 Take</div>

      <div v-if="callData.takes?.length" class="takePills">
        <el-button
          v-for="tk in callData.takes"
          :key="tk.takeId"
          size="small"
          :type="tk.takeId === activeTakeId ? 'primary' : 'default'"
          :loading="busy"
          @click.stop="chooseTake(tk.takeId)">
          {{ tk.label }}{{ tk.takeId === activeTakeId ? " ✓" : "" }}
        </el-button>
      </div>

      <div class="opsRow">
        <el-button size="small" type="primary" :loading="busy" @click.stop="openRolloutDialog">+ Rollout</el-button>
        <el-button size="small" :disabled="(callData.takes?.length ?? 0) < 1" @click.stop="compareVisible = true">
          并排对比
        </el-button>
        <el-button size="small" @click.stop="highlightLineage">🔗 血缘高亮</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="rolloutVisible" :title="`Stage 04 视频 Rollout 采样 · ${callData.callId}`" width="600px" appendToBody>
    <div class="rolloutForm">
      <div class="formRow">
        <span>追加采样 Take 数量 (1–3)</span>
        <el-input-number v-model="rolloutCount" :min="1" :max="3" />
      </div>
      <div class="slotEditor">
        <label>镜头 Prompt（支持 6 槽微调，默认 $0 预演模式不扣额度）</label>
        <el-input v-model="rolloutPrompt" type="textarea" :rows="7" />
      </div>
    </div>
    <template #footer>
      <el-button @click="rolloutVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="submitRollout">发起 Rollout ($0 预演)</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="compareVisible" :title="`多 Take 并排对比选片 · ${callData.callId}`" width="840px" appendToBody>
    <div class="compareGrid">
      <div v-for="tk in callData.takes" :key="tk.takeId" class="compareCell" :class="{ selectedCell: tk.takeId === activeTakeId }">
        <video v-if="tk.videoUrl" :src="tk.videoUrl" controls preload="metadata" class="compareVid" />
        <div class="compareFooter">
          <div>
            <strong>{{ tk.label }}</strong>
            <small> · {{ tk.model || "MiniMax-H3" }} · {{ tk.executionMode || "live" }}</small>
          </div>
          <el-button size="small" type="primary" :disabled="tk.takeId === activeTakeId" :loading="busy" @click="chooseTake(tk.takeId)">
            {{ tk.takeId === activeTakeId ? "当前选用 ✓" : "选为定稿" }}
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { IconMovie } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInput, ElInputNumber, ElMessage, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, emitC2dRefresh } from "@toonflow/node-shared/c2dClient";

type TakeItem = {
  takeId: string;
  label: string;
  videoRel?: string;
  videoUrl?: string;
  model?: string;
  executionMode?: string;
  selected?: boolean;
};

type RolloutData = {
  projectId?: string;
  callId?: string;
  durationSec?: number;
  controlLevel?: string;
  promptText?: string;
  takes?: TakeItem[];
  takesCount?: number;
  selectedTakeId?: string | null;
  selectedVideoUrl?: string | null;
  dirtyReason?: string | null;
  upstreamBeatNodeIds?: string[];
  upstreamCardIds?: string[];
};

defineOptions({
  inheritAttrs: false,
  icon: IconMovie,
  handles: [
    { id: "beatIn", type: "target", dataType: "*", label: "02B/03 分镜输入" },
    { id: "takeOut", type: "source", dataType: "*", label: "05 终剪输出" },
  ] satisfies NodeHandle[],
});

const { id: currentNodeId, node, nodeProps } = useNode({ label: "04 视频 Rollout" });
const flow = useVueFlow();
const localSelectedTake = ref<string | null>(null);
watch(() => (node.data as { c2d?: RolloutData }).c2d, () => {
  localSelectedTake.value = null;
});
const callData = computed<RolloutData>(() => ((node.data as { c2d?: RolloutData }).c2d ?? {}));
const activeTakeId = computed(() => localSelectedTake.value ?? callData.value.selectedTakeId ?? null);
const activeVideoUrl = computed(() => {
  const hit = callData.value.takes?.find(t => t.takeId === activeTakeId.value);
  return hit?.videoUrl ?? callData.value.selectedVideoUrl ?? null;
});

const busy = ref(false);
const rolloutVisible = ref(false);
const compareVisible = ref(false);
const rolloutCount = ref(1);
const rolloutPrompt = ref("");

function openRolloutDialog() {
  rolloutCount.value = 1;
  rolloutPrompt.value = callData.value.promptText || "";
  rolloutVisible.value = true;
}

async function submitRollout() {
  if (!callData.value.projectId || !callData.value.callId) return;
  busy.value = true;
  try {
    await c2dPost("rollout", {
      projectId: callData.value.projectId,
      callId: callData.value.callId,
      promptOverride: rolloutPrompt.value,
      numTakes: rolloutCount.value,
      executionMode: "dry",
    });
    ElMessage.success(`已提交 ${callData.value.callId} Rollout 任务 (${rolloutCount.value} Take)`);
    rolloutVisible.value = false;
    emitC2dRefresh(callData.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "Rollout 提交失败");
  } finally {
    busy.value = false;
  }
}

async function chooseTake(takeId: string) {
  if (!callData.value.projectId || !callData.value.callId) return;
  busy.value = true;
  try {
    await c2dPost("selectTake", {
      projectId: callData.value.projectId,
      callId: callData.value.callId,
      takeId,
    });
    localSelectedTake.value = takeId;
    ElMessage.success(`已选定 ${takeId} 为生效版本并记录轨迹`);
    emitC2dRefresh(callData.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "选片失败");
  } finally {
    busy.value = false;
  }
}

function highlightLineage() {
  const targetIds = new Set<string>([
    currentNodeId,
    ...(callData.value.upstreamBeatNodeIds ?? []).map(b => `c2d_${b}`),
    ...(callData.value.upstreamCardIds ?? []).map(c => `c2d_02a_${c}`),
  ]);
  for (const n of flow.nodes.value) {
    n.selected = targetIds.has(n.id);
  }
  ElMessage.info(`已高亮 ${callData.value.callId} 关联的 ${targetIds.size - 1} 个上游资产与分镜节点`);
}

nodeTools.register({
  name: "rolloutOrSelectTake",
  description: "为此 Stage 04 镜头节点发起 Rollout 采样或切换生效 Take",
  parameters: z.strictObject({
    action: z.enum(["rollout", "selectTake"]),
    numTakes: z.number().int().min(1).max(3).optional(),
    promptOverride: z.string().optional(),
    takeId: z.string().optional(),
  }),
  async execute(args) {
    if (!callData.value.projectId || !callData.value.callId) throw new Error("缺少镜头上下文");
    if (args.action === "selectTake") {
      if (!args.takeId) throw new Error("selectTake 需要 takeId");
      const res = await c2dPost("selectTake", {
        projectId: callData.value.projectId,
        callId: callData.value.callId,
        takeId: args.takeId,
      });
      localSelectedTake.value = args.takeId;
      emitC2dRefresh(callData.value.projectId);
      return res;
    }
    const res = await c2dPost("rollout", {
      projectId: callData.value.projectId,
      callId: callData.value.callId,
      promptOverride: args.promptOverride,
      numTakes: args.numTakes ?? 1,
      executionMode: "dry",
    });
    emitC2dRefresh(callData.value.projectId);
    return res;
  },
});
</script>

<style lang="scss" scoped>
.c2dRolloutCard {
  width: 330px;
  display: flex;
  flex-direction: column;
  gap: 8px;

  .topTags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .dirtyBanner {
    padding: 5px 8px;
    border-radius: 5px;
    font-size: 11px;
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning-dark-2);
  }

  .videoFrame {
    width: 100%;
    height: 170px;
    background: #0f172a;
    border-radius: 6px;
    object-fit: contain;
  }

  .emptyVideo {
    height: 110px;
    border-radius: 6px;
    background: #0f172a;
    color: #94a3b8;
    font-size: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px;
    text-align: center;
  }

  .takePills {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .opsRow {
    display: flex;
    gap: 6px;
  }
}

.rolloutForm {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .formRow {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .slotEditor {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 13px;
  }
}

.compareGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;

  .compareCell {
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;

    &.selectedCell {
      border-color: var(--el-color-primary);
    }

    .compareVid {
      width: 100%;
      height: 190px;
      background: #0f172a;
      border-radius: 6px;
    }

    .compareFooter {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
    }
  }
}
</style>
