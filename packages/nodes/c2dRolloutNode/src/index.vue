<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" type="primary" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="openRolloutDialog">+ 重拍一条</el-button>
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
        <summary>Prompt 质检{{ gatesPromptNote ? " · 不是当前这一版" : "" }}</summary>
        <div v-if="gatesPromptNote" class="takeNote">{{ gatesPromptNote }}</div>
        <pre>{{ JSON.stringify(callData.promptV2Gates, null, 2) }}</pre>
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
      <div v-else class="emptyVideo">还没有视频 · 点下方「重拍一条」生成（付费，先估价）</div>

      <div v-if="callData.takes?.length" class="takePills nodrag nopan" @pointerdown.stop>
        <el-button
          v-for="tk in callData.takes"
          :key="tk.takeId"
          size="small"
          :type="tk.takeId === activeTakeId ? 'primary' : 'default'"
          @click.stop="previewTake(tk.takeId)">
          {{ takePillText(tk) }}
        </el-button>
      </div>
      <div v-for="(line, idx) in exportNotes" :key="`export-${idx}`" class="takeNote">{{ line }}</div>
      <div v-if="activeTake?.independentReview" class="takeNote" :class="{ bad: activeTake.independentReview.status === 'rejected' }" :title="activeTake.independentReview.reason || ''">
        {{ independentReviewText(activeTake) }}
        <div v-if="activeTake.independentReview.reason" class="takeNoteReason">{{ activeTake.independentReview.reason }}</div>
      </div>

      <div class="opsRow nodrag nopan" @pointerdown.stop>
        <el-button size="small" type="primary" plain :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="openRolloutDialog">+ 重拍一条</el-button>
        <el-button v-if="previewTakeId && previewTakeId !== committedTakeId" size="small" type="primary" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="chooseTake(previewTakeId)">设为导出用版本</el-button>
        <el-button size="small" text @click.stop="highlightLineage">🔗 血缘</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="rolloutVisible" :title="`04 重拍这一段 · ${callData.callId}`" width="680px" appendToBody>
    <div class="rolloutForm">
      <div class="formRow">
        <el-select v-model="providerDraft" aria-label="视频底座" @change="onProviderChange">
          <el-option label="MiniMax-H3" value="minimax_h3" />
          <el-option label="Seedance 2.0" value="seedance" />
        </el-select>
        <el-input v-model="modelDraft" aria-label="视频模型" placeholder="模型 ID" />
      </div>
      <p>每次重拍 1 条，会调用视频接口并产生费用或消耗额度。每段能拍的条数有上限（默认 2 条），拍满后只能换用已有版本或改剪辑。点「估价并重拍」会先估价，确认按钮上写着金额，确认后才开始。</p>
      <p v-if="switchesWholeFilm" role="alert">注意：视频底座和模型是全片设置，不是这一段的设置。在这里换底座或模型会让全片改用新的底座/模型：其它段已有的生成版本会失效、需要重新付费生成，全片提示词也会重新编译（换底座时由大模型重写）。只想重拍这一段，请保持原底座和模型。</p>
      <div class="formRow">
        <span>当前模型 {{ callData.videoModel || callData.model || "MiniMax-H3" }}</span>
        <div class="rowRight">
          <el-button size="small" :type="promptMode === 'slots' ? 'primary' : 'default'" @click="promptMode = 'slots'">
            6 槽结构化
          </el-button>
          <el-button size="small" :type="promptMode === 'raw' ? 'primary' : 'default'" @click="switchToRaw">
            全文预览编辑
          </el-button>
        </div>
      </div>

      <p class="dialogNote">下面是这一段当前的提示词，不一定是已有 take 当时发出的那一版；每条 take 实际发出的 prompt 在「并排对比」里看。</p>
      <p v-if="promptMode === 'slots'" class="dialogNote">这里按旧的 6 槽格式拆开显示，和现在实际的提示词结构不完全对应；改了任何一槽，都会按这 6 槽的顺序重新拼成全文，原文的段落顺序可能会变。</p>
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
      <el-button type="primary" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="submitRollout">估价并重拍</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="compareVisible" :title="`多 Take 并排对比选片 · ${callData.callId}`" width="840px" appendToBody>
    <div class="compareGrid">
      <div v-for="tk in callData.takes" :key="tk.takeId" class="compareCell" :class="{ selectedCell: tk.takeId === committedTakeId }">
        <video v-if="tk.videoUrl" :src="tk.videoUrl" controls preload="metadata" class="compareVid" />
        <div class="compareFooter">
          <div>
            <strong>{{ tk.label }}</strong>
            <small> · {{ tk.model || callData.videoModel }}{{ tk.executionMode === "dry_preview" ? " · 旧的离线占位" : "" }}</small>
            <div>{{ takeStatusLabel(tk) }} · 用时 {{ tk.elapsedSec ?? "未知" }} 秒</div>
            <div v-if="tk.independentReview" :title="tk.independentReview.reason || ''">{{ independentReviewText(tk) }}</div>
            <details v-if="tk.sentPrompt" class="sentPrompt">
              <summary>{{ sentPromptTitle(tk) }}</summary>
              <pre>{{ tk.sentPrompt }}</pre>
            </details>
            <div v-else>当时发出的 prompt：未记录</div>
            <div v-if="tk.error" role="alert">{{ tk.error }}</div>
          </div>
          <el-button size="small" type="primary" :disabled="tk.takeId === committedTakeId || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" :loading="busy" @click="chooseTake(tk.takeId)">
            {{ tk.takeId === committedTakeId ? "当前导出用 ✓" : "设为导出用版本" }}
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch, watchEffect } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { IconMovie } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInput, ElMessage, ElMessageBox, ElOption, ElSelect, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, c2dReadOnlyTip, emitC2dRefresh, isProjectRunningError, useC2dRunState } from "@toonflow/node-shared/c2dClient";
import { getC2dEstimate, type C2dEstimateResponse } from "@toonflow/node-shared/c2dCost";
import c2dSpendConfirm from "@toonflow/node-shared/c2dSpendConfirm";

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
  selectedSource?: string | null;
  sentPrompt?: string | null;
  sentPromptSource?: string | null;
  independentReview?: {
    status?: string | null;
    disposition?: string | null;
    dispositionLabel?: string | null;
    reason?: string | null;
    evidenceFrames?: number | null;
  } | null;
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
  exportTakeId?: string | null;
  exportTakeSource?: string | null;
  exportOffListFile?: string | null;
  exportOffListUrl?: string | null;
  filmTakeId?: string | null;
  filmOffListFile?: string | null;
  exportChangesFilm?: boolean;
  // The current film's report cannot be read: which take an export would use is unknown.
  exportUnknown?: boolean;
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
// Clicking a take on the card only previews it; the take used for export changes only through
// "设为导出用版本" (it never touches the current film until the user exports again).
const localSelectedTake = ref<string | null>(null);
const previewTakeId = ref<string | null>(null);
watch(() => (node.data as { c2d?: RolloutData }).c2d, () => {
  localSelectedTake.value = null;
  previewTakeId.value = null;
});
const callData = computed<RolloutData>(() => ((node.data as { c2d?: RolloutData }).c2d ?? {}));
// "导出用" marks the take the export really uses (the current film's take, or a Studio pick saved after that
// film), not only 04's own pick. Older graphs without `exportTakeId` fall back to 04's pick.
const exportTakeId = computed(() => ("exportTakeId" in callData.value
  ? callData.value.exportTakeId ?? null
  : callData.value.selectedTakeId ?? null));
const committedTakeId = computed(() => localSelectedTake.value ?? exportTakeId.value);
const activeTakeId = computed(() => previewTakeId.value ?? committedTakeId.value);
const activeTake = computed(() => callData.value.takes?.find(t => t.takeId === activeTakeId.value) ?? null);

const PICK_SOURCE_LABELS: Record<string, string> = {
  studio_selection: "Studio 手选",
  generation_log: "生成日志",
  sampling_state: "采样记录",
  inferred_latest: "没有记录，按时间推测",
};
const takeLabel = (takeId?: string | null) => callData.value.takes?.find(t => t.takeId === takeId)?.label ?? takeId ?? "";
const exportNotes = computed<string[]>(() => {
  const d = callData.value;
  if (!("exportTakeId" in d) || localSelectedTake.value) return [];
  const notes: string[] = [];
  if (d.exportUnknown) {
    notes.push("成片报告读不出来，不知道导出会用哪一条；导出先停用，见 05 剪辑卡");
    return notes;
  }
  if (d.exportOffListFile) {
    notes.push(`导出用的是不在 take 列表里的片段 ${d.exportOffListFile}（例如手工合并的片段）`);
  }
  if (d.exportChangesFilm) {
    notes.push(`当前成片用的是 ${d.filmTakeId ? takeLabel(d.filmTakeId) : d.filmOffListFile || "另一条"}，下次导出会换成 ${takeLabel(d.exportTakeId)}`);
  }
  const pick = d.takes?.find(t => t.selected);
  if (d.exportTakeSource === "current_final_cut" && (d.exportTakeId || d.exportOffListFile)) {
    if (pick && pick.takeId !== d.exportTakeId) {
      notes.push(`04 自己选的是 ${pick.label}（${PICK_SOURCE_LABELS[pick.selectedSource || ""] || "来源未记录"}），导出沿用当前成片`);
    } else if (!pick) {
      notes.push("04 没有选定版本，导出沿用当前成片");
    }
  }
  return notes;
});

const REVIEW_LABELS: Record<string, string> = { rejected: "被拒", unavailable: "审查不可用", passed: "通过" };
function independentReviewText(tk: TakeItem): string {
  const r = tk.independentReview;
  if (!r) return "";
  const parts = [`独立审片（${tk.label}）：${REVIEW_LABELS[r.status || ""] || r.status || "结论未记录"}`];
  if (r.dispositionLabel) parts.push(r.dispositionLabel);
  if (r.evidenceFrames) parts.push(`看了 ${r.evidenceFrames} 帧`);
  return parts.join(" · ");
}
const SENT_SOURCE_LABELS: Record<string, string> = {
  sampling_state: "采样记录",
  generation_log: "生成日志",
  attempt_snapshot: "这次尝试的记录",
  attempt_job: "这次尝试的记录",
};
function sentPromptTitle(tk: TakeItem): string {
  const n = tk.sentPrompt?.length ?? 0;
  if (tk.executionMode === "dry_preview") return `离线占位记下的文字（${n} 字符，没有发给视频模型）`;
  return `当时发出的 prompt（${n} 字符 · 来自${SENT_SOURCE_LABELS[tk.sentPromptSource || ""] || "未知记录"}）`;
}
// The QC record measures one version of the prompt; say so when it is not the current one.
const gatesPromptNote = computed(() => {
  const metrics = (callData.value.promptV2Gates as { metrics?: { chars?: unknown } } | undefined)?.metrics;
  const chars = metrics?.chars;
  const current = callData.value.promptText?.length ?? 0;
  if (typeof chars !== "number" || !current || chars === current) return "";
  return `下面的质检是对 ${chars} 字符的那一版提示词做的，当前提示词是 ${current} 字符，不是同一版`;
});

function previewTake(takeId: string) {
  previewTakeId.value = takeId === committedTakeId.value ? null : takeId;
}

// Status comes from where the take came from and what review said, never from a single "accepted" flag.
function takeStatusLabel(tk: TakeItem): string {
  if (tk.executionMode === "dry_preview") return "离线占位·未审查";
  const st = String(tk.reviewStatus || "").toLowerCase();
  if (st === "passed") return "已过审";
  if (st === "rejected" || st === "failed") return tk.takeId === committedTakeId.value ? "被拒·仍在导出用" : "被拒";
  if (st === "unavailable" || st === "needs_confirmation") return "审查不可用·待确认";
  return "未审查";
}
// "被拒·仍在导出用" already says it is the export take; do not add "· 导出用" a second time.
function takePillText(tk: TakeItem): string {
  const status = takeStatusLabel(tk);
  const exportMark = tk.takeId === committedTakeId.value && !status.includes("导出用") ? " · 导出用" : "";
  return `${tk.label} · ${status}${exportMark}`;
}
const activeVideoUrl = computed(() => {
  const hit = callData.value.takes?.find(t => t.takeId === activeTakeId.value);
  if (hit?.videoUrl) return hit.videoUrl;
  return callData.value.exportOffListUrl ?? callData.value.selectedVideoUrl ?? null;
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
    selectedTakeId: committedTakeId.value,
    model: callData.value.model,
  });
  if (outputs.value.takeOut?.value !== nextVal) {
    outputs.value = { ...outputs.value, takeOut: { dataType: "STRING", value: nextVal } };
  }
});

const busy = ref(false);
const rolloutVisible = ref(false);
const compareVisible = ref(false);
// D7: read-only while the project runs; a re-shoot costs money, so it goes through the shared estimate + confirm.
const { readOnly } = useC2dRunState(() => callData.value.projectId);
const spendConfirm = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spendConfirm");
function opError(err: unknown, fallback: string) {
  return isProjectRunningError(err) ? c2dReadOnlyTip : err instanceof Error ? err.message : fallback;
}
const providerDraft = ref("minimax_h3");
const modelDraft = ref("");
const originalProvider = computed(() => callData.value.videoProvider?.startsWith("seedance") ? "seedance" : callData.value.videoProvider || "minimax_h3");
// Provider/model are compiled for the whole film, so changing them here affects every call.
const switchesWholeFilm = computed(() => providerDraft.value !== originalProvider.value
  || (!!modelDraft.value && modelDraft.value !== (callData.value.videoModel || callData.value.model)));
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
  if (readOnly.value) {
    ElMessage.warning(c2dReadOnlyTip);
    return;
  }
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

// Ask before a re-shoot switches the whole film's provider/model; closing or Esc counts as cancel.
async function confirmWholeFilmSwitch(notes: string[]): Promise<boolean> {
  const detail = notes.find(line => line.includes("全片")) ?? "换模型或底座对全片生效：其余各段已有的版本作废，之后一键出片会按新模型重拍。";
  return ElMessageBox.confirm(
    `${detail} 确认后才会估这一段重拍的价钱，估价确认后才开始。`,
    "这会切换全片的视频底座/模型",
    {
      confirmButtonText: "确认切换全片",
      cancelButtonText: "取消",
      type: "warning",
      autofocus: false,
      closeOnClickModal: false,
      distinguishCancelAndClose: true,
    },
  ).then(() => true, () => false);
}

type RolloutRequest = { promptOverride?: string; promptSlots?: Record<PromptSlotKey, string>; videoProvider?: string; model?: string };

/**
 * Estimate → (whole-film switch confirm when the estimate asks for it) → confirm with the amount → rollout with
 * confirmSpend. The rollout body carries exactly the estimate's params (the sidecar re-estimates and compares).
 * Resolves null when the user did not confirm.
 */
async function confirmRollout(req: RolloutRequest, signal?: AbortSignal) {
  const projectId = callData.value.projectId;
  const callId = callData.value.callId;
  if (!projectId || !callId) throw new Error("缺少镜头上下文");
  if (readOnly.value) throw new Error(c2dReadOnlyTip);
  if (!spendConfirm.value) throw new Error("确认窗口没有就绪，没有开始重拍");
  const params: Record<string, unknown> = { callId, ...req };
  let estimate: C2dEstimateResponse = await getC2dEstimate({ projectId, kind: "rollout", params }, signal);
  if (estimate.estimate.blockers?.some(b => b.code === "whole_film_switch_unconfirmed")) {
    if (!(await confirmWholeFilmSwitch(estimate.estimate.notes_zh ?? [])) || signal?.aborted) {
      ElMessage.info("已取消，没有重拍，全片底座/模型保持不变");
      return null;
    }
    params.confirmWholeFilmSwitch = true;
    estimate = await getC2dEstimate({ projectId, kind: "rollout", params }, signal);
  }
  const outcome = await spendConfirm.value.run({
    title: `重拍 ${callId}`,
    actionLabel: "重拍这一段",
    estimate,
    lines: [`${callId} 重拍 1 条：生成后出现在这张卡的版本里，要点「设为导出用版本」再导出才会进成片。`],
    signal,
    exec: estimateToken => c2dPost("rollout", { projectId, ...params, confirmSpend: true, estimateToken }, signal),
  });
  return outcome.ok ? outcome.result : null;
}

// What this dialog changes compared with the current call: only those fields go to the estimate and the rollout.
function rolloutRequest(): RolloutRequest {
  const d = callData.value;
  const req: RolloutRequest = {};
  if (promptMode.value === "slots") {
    if (slotDefs.some(def => slotDraft[def.key] !== (d.promptSlots?.[def.key] || ""))) req.promptSlots = { ...slotDraft };
  } else if (rolloutPrompt.value !== (d.promptText || "")) {
    req.promptOverride = rolloutPrompt.value;
  }
  const providerChanged = providerDraft.value !== originalProvider.value;
  if (providerChanged) req.videoProvider = providerDraft.value;
  if (modelDraft.value && (providerChanged || modelDraft.value !== (d.videoModel || d.model))) req.model = modelDraft.value;
  return req;
}

async function submitRollout() {
  if (!callData.value.projectId || !callData.value.callId || busy.value) return;
  busy.value = true;
  try {
    const res = await confirmRollout(rolloutRequest());
    if (!res) return;
    ElMessage.success(`已提交：${callData.value.callId} 重拍 1 条`);
    rolloutVisible.value = false;
    emitC2dRefresh(callData.value.projectId);
  } catch (err) {
    ElMessage.error(opError(err, "重拍提交失败"));
  } finally {
    busy.value = false;
  }
}

async function chooseTake(takeId: string) {
  if (!callData.value.projectId || !callData.value.callId || readOnly.value) return;
  busy.value = true;
  try {
    await c2dPost("selectTake", {
      projectId: callData.value.projectId,
      callId: callData.value.callId,
      takeId,
    });
    localSelectedTake.value = takeId;
    previewTakeId.value = null;
    ElMessage.success(`已把 ${takeId} 记为导出用版本；需要点「导出成片」才会替换成片`);
    emitC2dRefresh(callData.value.projectId);
  } catch (err) {
    ElMessage.error(opError(err, "选片失败"));
  } finally {
    busy.value = false;
  }
}

function onOpenRollout(ev: Event) {
  const detail = (ev as CustomEvent<{ projectId?: string; callId?: string }>).detail;
  if (!detail || detail.projectId !== callData.value.projectId || detail.callId !== callData.value.callId) return;
  openRolloutDialog();
}
onMounted(() => window.addEventListener("c2dOpenRollout", onOpenRollout));
onBeforeUnmount(() => window.removeEventListener("c2dOpenRollout", onOpenRollout));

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
  description: "为此 Stage 04 镜头节点重拍 1 条（付费：先估价，用户在弹窗里确认金额后才开始）或切换导出用 Take",
  parameters: z.strictObject({
    action: z.enum(["rollout", "selectTake"]),
    promptOverride: z.string().optional(),
    takeId: z.string().optional(),
  }),
  // The confirm dialog belongs to this tool call: when the call times out or is aborted it closes, so a late click
  // can no longer start a paid re-shoot the assistant was told did not happen.
  async execute(args, { signal } = {}) {
    if (!callData.value.projectId || !callData.value.callId) throw new Error("缺少镜头上下文");
    if (readOnly.value) throw new Error(c2dReadOnlyTip);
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
    const res = await confirmRollout(args.promptOverride !== undefined ? { promptOverride: args.promptOverride } : {}, signal);
    if (!res) return { ok: false, message: "用户没有确认费用，没有重拍" };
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

  .takeNote {
    font-size: 11px;
    line-height: 1.45;
    color: var(--el-text-color-secondary);

    &.bad {
      color: var(--el-color-danger);
    }

    .takeNoteReason {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      color: var(--el-text-color-secondary);
    }
  }
}

.rolloutForm .dialogNote {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.compareFooter > div {
  flex: 1;
  min-width: 0;
}

.compareFooter .sentPrompt pre {
  max-height: 220px;
  overflow: auto;
  white-space: pre-wrap;
  font-size: 11px;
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
