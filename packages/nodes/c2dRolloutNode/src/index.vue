<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" type="primary" :loading="busy" @click.stop="openRolloutDialog">+ Rollout</el-button>
        <el-button size="small" :disabled="(callData.takes?.length ?? 0) < 1" @click.stop="compareVisible = true">
          并排对比
        </el-button>
        <el-button size="small" @click.stop="highlightLineage">🔗 血缘高亮</el-button>
      </div>
    </template>

    <div class="c2dRolloutCard">
      <div class="topTags">
        <el-tag size="small" type="danger" effect="dark">{{ callData.callId }}</el-tag>
        <el-tag size="small" type="info">{{ callData.controlLevel || "L2" }} · {{ callData.durationSec }}s</el-tag>
        <el-tag size="small" :type="(callData.takesCount ?? 0) > 0 ? 'success' : 'warning'">
          {{ callData.takesCount ?? 0 }} Takes
        </el-tag>
      </div>

      <div class="topTags">
        <el-tag size="small">{{ callData.videoProvider || "未知底座" }} · {{ callData.videoModel || callData.model }}</el-tag>
        <el-tag v-if="callData.openingMode" size="small" type="info">{{ callData.openingMode }}{{ callData.openingMode === "direct_refs" ? " · 0 首帧图" : "" }}</el-tag>
        <el-tag v-if="callData.promptStatus === 'uncompiled_preview'" size="small" type="warning">意图预览 · 待编译</el-tag>
      </div>
      <details v-if="callData.referenceDetails?.length" class="nodrag nopan">
        <summary>参考素材 {{ callData.referenceDetails.length }}</summary>
        <div v-for="(reference, idx) in callData.referenceDetails" :key="idx">{{ reference.label || reference.role }} · {{ reference.subject }} · {{ reference.path }}</div>
      </details>
      <details v-if="callData.promptV2Gates" class="nodrag nopan">
        <summary>Prompt 质检</summary><pre>{{ JSON.stringify(callData.promptV2Gates, null, 2) }}</pre>
      </details>
      <div v-if="callData.dirtyReason" class="dirtyBanner">
        {{ callData.dirtyReason }}
      </div>

      <video
        v-if="activeVideoUrl"
        :src="activeVideoUrl"
        controls
        preload="metadata"
        class="videoFrame nodrag nopan"
        @pointerdown.stop />
      <div v-else class="emptyVideo">尚无视频采样 · 点击下方 Rollout 生成候选 Take</div>

      <div v-if="callData.takes?.length" class="takePills nodrag nopan" @pointerdown.stop>
        <el-button
          v-for="tk in callData.takes"
          :key="tk.takeId"
          size="small"
          :type="tk.takeId === activeTakeId ? 'primary' : 'default'"
          :loading="busy"
          @click.stop="chooseTake(tk.takeId)">
          {{ tk.label }} · {{ tk.accepted ? "PASS" : "废弃/未过审" }}{{ tk.takeId === activeTakeId ? " ✓" : "" }}
        </el-button>
      </div>

      <div class="opsRow nodrag nopan" @pointerdown.stop>
        <el-button size="small" type="primary" plain :loading="busy" @click.stop="openRolloutDialog">+ Rollout</el-button>
        <el-button size="small" text @click.stop="highlightLineage">🔗 血缘</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="rolloutVisible" :title="`Stage 04 视频 Rollout 采样 · ${callData.callId}`" width="680px" appendToBody>
    <div class="rolloutForm">
      <div class="formRow">
        <el-button :type="currentExecMode === 'dry' ? 'primary' : 'default'" @click="switchExecMode('dry')">预演 $0</el-button>
        <el-button :type="currentExecMode === 'live' ? 'danger' : 'default'" @click="switchExecMode('live')">Live 真实视频</el-button>
        <el-select v-model="providerDraft" aria-label="视频底座" @change="onProviderChange">
          <el-option label="MiniMax-H3" value="minimax_h3" />
          <el-option label="Seedance 2.0" value="seedance" />
        </el-select>
        <el-input v-model="modelDraft" aria-label="视频模型" placeholder="模型 ID" />
      </div>
      <p>{{ currentExecMode === "dry" ? "预演仅生成本地占位视频，不调用视频 API。" : "Live 会提交真实视频生成并产生供应商费用或消耗额度。" }}</p>
      <p v-if="providerDraft !== originalProvider">切换底座将重新编译参考素材与 Prompt；请核对模型和提示词。</p>
      <div class="formRow">
        <span>追加采样 Take 数量 (1–3) · 模型 {{ callData.model || "MiniMax-H3" }}</span>
        <div class="rowRight">
          <el-button size="small" :type="promptMode === 'slots' ? 'primary' : 'default'" @click="promptMode = 'slots'">
            6 槽结构化
          </el-button>
          <el-button size="small" :type="promptMode === 'raw' ? 'primary' : 'default'" @click="switchToRaw">
            全文预览编辑
          </el-button>
          <el-input-number v-model="rolloutCount" size="small" :min="1" :max="3" />
        </div>
      </div>

      <div v-if="promptMode === 'slots'" class="slotsGrid">
        <div v-for="meta in slotDefs" :key="meta.key" class="slotCard">
          <label>{{ meta.label }}</label>
          <el-input v-model="slotDraft[meta.key]" type="textarea" :rows="2" />
        </div>
      </div>

      <div v-else class="slotEditor">
        <label>完整 Prompt 文本</label>
        <el-input v-model="rolloutPrompt" type="textarea" :rows="9" />
      </div>
    </div>
    <template #footer>
      <el-button @click="rolloutVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="submitRollout">发起 Rollout</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="compareVisible" :title="`多 Take 并排对比选片 · ${callData.callId}`" width="840px" appendToBody>
    <div class="compareGrid">
      <div v-for="tk in callData.takes" :key="tk.takeId" class="compareCell" :class="{ selectedCell: tk.takeId === activeTakeId }">
        <video v-if="tk.videoUrl" :src="tk.videoUrl" controls preload="metadata" class="compareVid" />
        <div class="compareFooter">
          <div>
            <strong>{{ tk.label }}</strong>
            <small> · {{ tk.model || callData.videoModel }} · {{ tk.executionMode || "live" }}</small>
            <div>{{ tk.accepted ? "✓ PASS" : "⚠ 废弃或未过审" }} · {{ tk.reviewStatus || "未审查" }} · {{ tk.elapsedSec ?? "未知" }}s</div>
            <div v-if="tk.error" role="alert">{{ tk.error }}</div>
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
import { computed, onBeforeUnmount, reactive, ref, watch, watchEffect } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { IconMovie } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInput, ElInputNumber, ElMessage, ElOption, ElSelect, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, emitC2dRefresh, getC2dExecutionMode, onC2dExecutionModeChange, setC2dExecutionMode, type C2dExecutionMode } from "@toonflow/node-shared/c2dClient";

type TakeItem = {
  takeId: string;
  label: string;
  videoRel?: string;
  videoUrl?: string;
  model?: string;
  executionMode?: string;
  selected?: boolean;
  accepted?: boolean;
  reviewStatus?: string;
  elapsedSec?: number | null;
  error?: string | null;
};

type PromptSlotKey = "style" | "sceneLight" | "castProps" | "blocking" | "shotAction" | "audioAvoid";

type RolloutData = {
  videoProvider?: string;
  videoModel?: string;
  openingMode?: string;
  generationMode?: string;
  promptStatus?: string;
  referenceDetails?: { label?: string; role?: string; subject?: string; path?: string }[];
  promptV2Gates?: Record<string, unknown>;
  projectId?: string;
  callId?: string;
  shotIds?: string[];
  durationSec?: number;
  controlLevel?: string;
  model?: string;
  promptText?: string;
  promptSlots?: Partial<Record<PromptSlotKey, string>>;
  takes?: TakeItem[];
  takesCount?: number;
  selectedTakeId?: string | null;
  selectedVideoUrl?: string | null;
  dirtyReason?: string | null;
  upstreamBeatNodeIds?: string[];
  upstreamCardIds?: string[];
};

const slotDefs: { key: PromptSlotKey; label: string }[] = [
  { key: "style", label: "STYLE 视觉胶片基调" },
  { key: "sceneLight", label: "SCENE & LIGHT 场景光影" },
  { key: "castProps", label: "CAST & PROPS 角色道具" },
  { key: "blocking", label: "BLOCKING 空间站位" },
  { key: "shotAction", label: "SHOT & ACTION 运镜动作" },
  { key: "audioAvoid", label: "AUDIO & AVOID 音轨禁令" },
];

defineOptions({
  inheritAttrs: false,
  icon: IconMovie,
  handles: [
    { id: "beatIn", type: "target", dataType: "*", label: "02B/03 分镜输入" },
    { id: "takeOut", type: "source", dataType: "*", label: "05 终剪输出" },
  ] satisfies NodeHandle[],
});

const { id: currentNodeId, node, nodeProps, outputs } = useNode({ label: "04 视频 Rollout" });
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

watchEffect(() => {
  const st = typeof node.style === "object" && node.style ? (node.style as Record<string, unknown>) : {};
  if (!st.width) node.style = { ...st, width: "336px" };
});

watchEffect(() => {
  const nextVal = JSON.stringify({
    callId: callData.value.callId,
    shotIds: callData.value.shotIds,
    takesCount: callData.value.takesCount ?? 0,
    selectedTakeId: activeTakeId.value,
    model: callData.value.model,
  });
  if (outputs.value.takeOut?.value !== nextVal) {
    outputs.value = { ...outputs.value, takeOut: { dataType: "STRING", value: nextVal } };
  }
});

const busy = ref(false);
const rolloutVisible = ref(false);
const compareVisible = ref(false);
const rolloutCount = ref(1);
const currentExecMode = ref<C2dExecutionMode>(getC2dExecutionMode());
const stopModeListener = onC2dExecutionModeChange(mode => { currentExecMode.value = mode; });
onBeforeUnmount(stopModeListener);
const providerDraft = ref("minimax_h3");
const modelDraft = ref("");
const originalProvider = computed(() => callData.value.videoProvider?.startsWith("seedance") ? "seedance" : callData.value.videoProvider || "minimax_h3");
async function switchExecMode(mode: C2dExecutionMode) {
  try { currentExecMode.value = await setC2dExecutionMode(mode); }
  catch (err) { ElMessage.error(err instanceof Error ? err.message : "切换模式失败"); }
}
function onProviderChange() {
  modelDraft.value = providerDraft.value === "seedance" ? "doubao-seedance-2-0-260128" : "MiniMax-H3";
}
const promptMode = ref<"slots" | "raw">("slots");
const rolloutPrompt = ref("");
const slotDraft = reactive<Record<PromptSlotKey, string>>({
  style: "",
  sceneLight: "",
  castProps: "",
  blocking: "",
  shotAction: "",
  audioAvoid: "",
});

function openRolloutDialog() {
  rolloutCount.value = 1;
  providerDraft.value = originalProvider.value;
  modelDraft.value = callData.value.videoModel || callData.value.model || "";
  const slots = callData.value.promptSlots ?? {};
  for (const def of slotDefs) {
    slotDraft[def.key] = String(slots[def.key] || "");
  }
  const hasSlots = slotDefs.some(def => slotDraft[def.key].trim().length > 0);
  rolloutPrompt.value = callData.value.promptText || "";
  promptMode.value = (hasSlots || !rolloutPrompt.value.trim()) ? "slots" : "raw";
  rolloutVisible.value = true;
}

function switchToRaw() {
  if (promptMode.value === "slots") {
    const joined = slotDefs.map(d => slotDraft[d.key].trim()).filter(Boolean).join("\n\n");
    if (joined) rolloutPrompt.value = joined;
    promptMode.value = "raw";
  }
}

async function submitRollout() {
  if (!callData.value.projectId || !callData.value.callId) return;
  busy.value = true;
  try {
    await c2dPost("rollout", {
      projectId: callData.value.projectId,
      callId: callData.value.callId,
      ...(promptMode.value === "slots"
        ? (slotDefs.some(d => slotDraft[d.key] !== (callData.value.promptSlots?.[d.key] || "")) ? { promptSlots: { ...slotDraft } } : {})
        : (rolloutPrompt.value !== (callData.value.promptText || "") ? { promptOverride: rolloutPrompt.value } : {})),
      videoProvider: providerDraft.value,
      ...(modelDraft.value && (modelDraft.value !== (callData.value.videoModel || callData.value.model) || providerDraft.value !== originalProvider.value) ? { model: modelDraft.value } : {}),
      numTakes: rolloutCount.value,
      executionMode: currentExecMode.value,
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
    "c2d_script_01",
    ...(callData.value.upstreamBeatNodeIds ?? []).map(b => `c2d_${b}`),
    ...(callData.value.upstreamCardIds ?? []).map(c => `c2d_02a_${c}`),
  ]);
  const matchedIds: string[] = [];
  for (const n of flow.nodes.value) {
    const hit = targetIds.has(n.id);
    n.selected = hit;
    if (hit) matchedIds.push(n.id);
  }
  if (matchedIds.length) {
    void flow.fitView({ nodes: matchedIds, padding: 0.18, maxZoom: 0.92, duration: 260 });
  }
  const missing = [...targetIds].filter(id => !matchedIds.includes(id)).length;
  ElMessage.info(`已聚焦 ${callData.value.callId} 的 ${matchedIds.length} 个关联节点${missing ? `；${missing} 个节点在其他页或场景，请切换顶栏分页查看` : ""}`);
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
      executionMode: currentExecMode.value,
    });
    emitC2dRefresh(callData.value.projectId);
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

.c2dRolloutCard {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: 7px;

  .topTags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .dirtyBanner {
    padding: 4px 7px;
    border-radius: 5px;
    font-size: 11px;
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning-dark-2);
  }

  .videoFrame {
    width: 100%;
    height: 168px;
    background: #0f172a;
    border-radius: 6px;
    object-fit: contain;
  }

  .emptyVideo {
    height: 108px;
    border-radius: 6px;
    border: 1px dashed rgba(148, 163, 184, 0.34);
    background: linear-gradient(145deg, rgba(15, 23, 42, 0.94), rgba(30, 41, 59, 0.86));
    color: #94a3b8;
    font-size: 11px;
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
    justify-content: space-between;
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
    font-size: 12px;

    .rowRight {
      display: flex;
      align-items: center;
      gap: 6px;
    }
  }

  .slotsGrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;

    .slotCard {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }
  }

  .slotEditor {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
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
