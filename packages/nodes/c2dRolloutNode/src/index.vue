<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" type="primary" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="openRolloutDialog">{{ shootActionLabel }}</el-button>
        <el-button size="small" :disabled="(callData.takes?.length ?? 0) < 1" @click.stop="compareVisible = true">
          并排对比
        </el-button>
      </div>
    </template>

    <div class="c2dRolloutCard" :class="{ flagged: sceneEditShown }">
      <div class="topTags">
        <el-tag size="small" type="danger" effect="dark" :title="callData.callId">{{ segmentName }}</el-tag>
        <el-tag size="small" type="info" :title="`${enumLabel('controlLevel', callData.controlLevel || 'L2')}（${callData.controlLevel || 'L2'}）`">{{ callData.durationSec }} 秒</el-tag>
        <el-tag v-if="levelMismatch" size="small" type="warning" effect="plain" :title="levelMismatchTip">待同步新机位</el-tag>
        <el-tag size="small" :type="(callData.takesCount ?? 0) > 0 ? 'success' : 'warning'">
          已拍 {{ callData.takesCount ?? 0 }} 条
        </el-tag>
        <el-tag v-if="handoffLabel" size="small" type="success" effect="plain" :title="callData.reviewLabel || ''">{{ handoffLabel }}</el-tag>
      </div>

      <div class="topTags">
        <el-tag size="small" :title="[callData.videoProvider, callData.videoModel || callData.model].filter(Boolean).join(' / ')">视频模型：{{ currentModelLabel }}</el-tag>
        <el-tag v-if="callData.openingMode" size="small" type="info" :title="callData.openingMode">{{ enumLabel("openingMode", callData.openingMode) }}</el-tag>
        <el-tag v-if="callData.promptStatus === 'uncompiled_preview'" size="small" type="warning">提示词还没写（目前只有分镜意图）</el-tag>
      </div>
      <c2dAssetChips :cardIds="callData.upstreamCardIds" :projectId="callData.projectId" />
      <div v-if="refChips.length || voiceChips.length" class="refStrip nodrag nopan" @pointerdown.stop>
        <figure v-for="(chip, idx) in refChips" :key="`ref-${idx}`" class="refChip" :title="chip.title">
          <video v-if="chip.url && chip.isVideo" :src="chip.url" preload="metadata" muted class="refThumb" />
          <el-image v-else-if="chip.url" :src="chip.url" :previewSrcList="[chip.url]" previewTeleported fit="cover" class="refThumb" />
          <div v-else class="refThumb refMissing">无预览</div>
          <figcaption>{{ chip.text }}</figcaption>
        </figure>
        <div v-for="(voice, idx) in voiceChips" :key="`voice-${idx}`" class="voiceChip" :title="voice.title">
          <span>{{ voice.text }}</span>
          <audio v-if="voice.url" :src="voice.url" controls preload="none" />
        </div>
      </div>
      <details v-if="promptCheck" class="nodrag nopan">
        <summary>{{ promptCheck.summary }}{{ gatesPromptNote ? " · 不是当前这一版" : "" }}</summary>
        <div v-if="gatesPromptNote" class="takeNote">{{ gatesPromptNote }}</div>
        <div v-for="(line, idx) in promptCheck.lines" :key="`pc-${idx}`" :title="line.title">{{ line.text }}</div>
      </details>
      <details v-if="director" class="directorBox nodrag nopan" :title="director.groupId || ''">
        <summary>{{ directorSummary }}</summary>
        <p v-if="director.status === 'fallback'" class="takeNote">场导演这次没给出能用的稿，本段的提示词按单段流程写</p>
        <section v-if="director.sceneNotes">
          <label>全场调度</label>
          <p>{{ director.sceneNotes }}</p>
        </section>
        <section v-if="director.editorNote">
          <label>给剪辑的说明</label>
          <p>{{ director.editorNote }}</p>
        </section>
        <section v-if="director.reviewReply">
          <label>审稿答复</label>
          <p>{{ director.reviewReply }}</p>
        </section>
        <div v-if="director.images?.length" class="refStrip">
          <figure v-for="(img, idx) in director.images" :key="`dir-${idx}`" class="refChip" :title="img.name || ''">
            <el-image v-if="img.url" :src="toRelativeApiUrl(img.url) ?? img.url" :previewSrcList="[toRelativeApiUrl(img.url) ?? img.url]" previewTeleported fit="cover" class="refThumb" />
            <div v-else class="refThumb refMissing">{{ img.ok ? "无预览" : "没画成" }}</div>
            <figcaption>场导演补图 {{ idx + 1 }}</figcaption>
            <div v-if="img.draftUrls?.length" class="draftThumbs">
              <el-image
                v-for="(url, k) in img.draftUrls"
                :key="k"
                :src="toRelativeApiUrl(url) ?? url"
                :previewSrcList="img.draftUrls.map(u => toRelativeApiUrl(u) ?? u)"
                :initialIndex="k"
                previewTeleported
                fit="cover"
                title="用到的白模帧" />
            </div>
          </figure>
        </div>
      </details>
      <div v-if="callData.dirtyReason" class="dirtyBanner">
        {{ callData.dirtyReason }}
      </div>
      <div v-if="callData.cameraStale" class="dirtyBanner nodrag nopan" @pointerdown.stop>
        机位已更新：本段提示词{{ callData.takes?.length ? "与视频" : "" }}仍为旧机位。
        <el-button size="small" type="warning" link :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : '更新提示词（调用大模型）并生成新版本（计费，提交前先估价）'" @click.stop="recompileAndShoot">应用新机位{{ shootVerb === '重拍' ? '重拍' : '生成' }}</el-button>
      </div>
      <div v-if="sceneEditShown && sceneEdit" class="sceneEditBox nodrag nopan" :title="[sceneEdit.groupId, sceneEdit.status, sceneEdit.regenReason].filter(Boolean).join(' · ')" @pointerdown.stop>
        <div class="sceneEditHead">
          <strong>{{ sceneEdit.flaggedForRegen ? `05 场剪建议重拍${regenCause ? ` · ${regenCause}` : ""}` : "05 场剪反馈" }}</strong>
          <el-button
            size="small"
            type="warning"
            link
            :disabled="readOnly"
            :title="readOnly ? c2dReadOnlyTip : '打开这一段的返修：选重拍或别的修法（花钱的修法会先估价确认）'"
            @click.stop="openFix">局部重拍</el-button>
        </div>
        <div v-for="(note, idx) in sceneEdit.notes" :key="idx" :title="note.suggestedRepair || ''">{{ sceneNoteText(note) }}</div>
      </div>

      <video
        v-if="activeVideoUrl"
        :src="activeVideoUrl"
        controls
        preload="metadata"
        class="videoFrame nodrag nopan"
        @pointerdown.stop />
      <div v-else class="emptyVideo">暂无视频 · 点击下方「{{ shootActionLabel }}」（提交前先估价确认）</div>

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
        <el-button size="small" type="primary" plain :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="openRolloutDialog">{{ shootActionLabel }}</el-button>
        <el-button v-if="previewTakeId && previewTakeId !== committedTakeId" size="small" type="primary" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="chooseTake(previewTakeId)">选为正片</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="rolloutVisible" :title="`${shootActionLabel} · ${segmentName}`" width="680px" appendToBody>
    <div class="rolloutForm">
      <div class="formRow">
        <el-select v-model="providerDraft" aria-label="视频服务" @change="onProviderChange">
          <el-option label="MiniMax H3" value="minimax_h3" />
          <el-option label="Seedance 2.0" value="seedance" />
        </el-select>
        <el-input v-model="modelDraft" aria-label="视频模型" placeholder="模型名称" />
      </div>
      <p>每次生成 1 条视频将产生计费或消耗额度，每段默认上限 2 条；拍满后可切换已有版本或调整剪辑。提交前将先展示估价并由您确认。</p>
      <p v-if="callData.cameraStale" role="alert">提示：本镜机位已更新，在此直接生成仍沿用旧机位提示词。如需应用新机位，请关闭此窗口并点击卡片上的「应用新机位{{ shootVerb === '重拍' ? '重拍' : '生成' }}」。</p>
      <p v-if="switchesWholeFilm" role="alert">注意：视频服务和模型是全片设置，不是这一段的设置。在这里换视频服务或模型会让全片改用新的服务和模型：其它段已有的生成版本会失效、需要重新付费生成，全片的视频提示词也会重写（换视频服务时由大模型重写）。只想重拍这一段，请保持原来的视频服务和模型。</p>
      <div class="formRow">
        <span :title="callData.videoModel || callData.model || ''">当前模型：{{ currentModelLabel }}</span>
        <div v-if="slotsAvailable" class="rowRight">
          <el-button size="small" :type="promptMode === 'slots' ? 'primary' : 'default'" @click="promptMode = 'slots'">
            分项编辑
          </el-button>
          <el-button size="small" :type="promptMode === 'raw' ? 'primary' : 'default'" @click="switchToRaw">
            整段编辑
          </el-button>
        </div>
      </div>

      <p class="dialogNote">下面是这一段当前的提示词，不一定是已拍的生成版本当时发出的那一版；每条实际发出的提示词在「并排对比」里看。</p>
      <p v-if="promptMode === 'slots'" class="dialogNote">这里按旧的 6 项格式分项显示，和现在实际的提示词结构不完全对应；改了任何一项，都会按这 6 项的顺序重新拼成全文，原文的段落顺序可能会变。</p>
      <div v-if="promptMode === 'slots'" class="slotsGrid">
        <div v-for="meta in slotDefs" :key="meta.key" class="slotCard">
          <label>{{ meta.label }}</label>
          <el-input v-model="slotDraft[meta.key]" type="textarea" :rows="2" />
        </div>
      </div>

      <div v-else class="slotEditor">
        <label>整段自然提示词</label>
        <el-input v-model="rolloutPrompt" type="textarea" :rows="9" />
      </div>
    </div>
    <template #footer>
      <el-button @click="rolloutVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="submitRollout">{{ shootActionLabel }}</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="compareVisible" :title="`并排对比生成版本 · ${segmentName}`" width="840px" appendToBody>
    <div class="compareGrid">
      <div v-for="tk in callData.takes" :key="tk.takeId" class="compareCell" :class="{ selectedCell: tk.takeId === committedTakeId }">
        <video v-if="tk.videoUrl" :src="toRelativeApiUrl(tk.videoUrl) ?? tk.videoUrl" controls preload="metadata" class="compareVid" />
        <div class="compareFooter">
          <div>
            <strong :title="tk.takeId">{{ takeName(tk) }}</strong>
            <small :title="tk.model || callData.videoModel || ''"> · {{ enumLabel("videoProvider", tk.model || callData.videoModel) }}{{ tk.executionMode === "dry_preview" ? ` · ${enumLabel("executionMode", "dry_preview")}` : "" }}</small>
            <div>{{ takeStatusLabel(tk) }} · 用时 {{ tk.elapsedSec != null ? `${tk.elapsedSec} 秒` : "未知" }}</div>
            <div v-if="tk.independentReview" :title="tk.independentReview.reason || ''">{{ independentReviewText(tk) }}</div>
            <details v-if="tk.sentPrompt" class="sentPrompt">
              <summary>{{ sentPromptTitle(tk) }}</summary>
              <pre>{{ tk.sentPrompt }}</pre>
            </details>
            <div v-else>当时发出的提示词：未记录</div>
            <div v-if="tk.error" role="alert">{{ tk.error }}</div>
          </div>
          <el-button size="small" type="primary" :disabled="tk.takeId === committedTakeId || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" :loading="busy" @click="chooseTake(tk.takeId)">
            {{ tk.takeId === committedTakeId ? "已选用 ✓" : "选为正片" }}
          </el-button>
        </div>
      </div>
    </div>
  </el-dialog>
  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch, watchEffect } from "vue";
import { IconMovie } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElImage, ElInput, ElMessage, ElMessageBox, ElOption, ElSelect, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@code2verse/nodes-scaffold/runtime";
import {
  c2dPost,
  c2dReadOnlyTip,
  emitC2dOpenRevise,
  emitC2dRefresh,
  isProjectRunningError,
  toRelativeApiUrl,
  useC2dRunState,
} from "@code2verse/node-shared/c2dClient";
import { getC2dEstimate, type C2dEstimateResponse } from "@code2verse/node-shared/c2dCost";
import c2dSpendConfirm from "@code2verse/node-shared/c2dSpendConfirm";
import c2dAssetChips from "@code2verse/node-shared/c2dAssetChips";
import {
  callLabel,
  enumLabel,
  hasChinese,
  regenCauseLabel,
  reviewHandoffLabel,
  sceneEditLayerLabel,
  shotLabel,
  takeLabel as c2dTakeLabel,
} from "@code2verse/node-shared/c2dLabels";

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
  // "stage05": passed 04's free pre-check and handed to the 05 scene editor for review (not 未审查).
  reviewHandoff?: string | null;
  reviewLabel?: string | null;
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

type SecWindow = [number, number];
// The 05 scene editor's note on this segment's take (source seconds of the take).
type SceneEditNote = {
  layer?: string;
  verdict?: string;
  notes?: string;
  sourceWindowS?: SecWindow | null;
  usableSourceWindowsS?: SecWindow[];
  suggestedRepair?: string | null;
};

type RolloutData = {
  videoProvider?: string;
  videoModel?: string;
  openingMode?: string;
  generationMode?: string;
  promptStatus?: string;
  // In the order the video provider gets them.
  referenceDetails?: { label?: string; role?: string; subject?: string; path?: string; url?: string | null }[];
  // native: a line cut from an accepted take of another segment (原声复用), with where it came from.
  voiceRefs?: {
    speaker?: string;
    name?: string;
    provider?: string;
    durationSec?: number | null;
    url?: string | null;
    native?: boolean;
    origin?: { callId?: string; inS?: number; outS?: number } | null;
  }[];
  // 04 scene director of this segment's group, with the group G12 review.
  sceneDirector?: {
    groupId?: string;
    status?: string;
    sceneNotes?: string;
    editorNote?: string;
    reviewReply?: string;
    images?: { name?: string; ok?: boolean; url?: string | null; draftUrls?: string[] }[];
    reviewRounds?: number;
    changed?: boolean;
    kept?: boolean;
  } | null;
  sceneEdit?: { groupId?: string; status?: string; notes?: SceneEditNote[]; flaggedForRegen?: boolean; regenReason?: string | null } | null;
  reviewHandoff?: string | null;
  reviewLabel?: string | null;
  promptV2Gates?: Record<string, unknown>;
  projectId?: string;
  callId?: string;
  shotIds?: string[];
  durationSec?: number;
  controlLevel?: string;
  model?: string;
  promptText?: string;
  // Only for a prompt that really has the old six-slot headers; null for natural prompts.
  promptSlots?: Partial<Record<PromptSlotKey, string>> | null;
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
  // A camera desk apply is newer than this call's compiled prompt (sidecar graph calls04).
  cameraStale?: boolean;
  // Highest whitebox level of this call's shots (sidecar graph calls04); differs from controlLevel when the levels
  // moved after the call was compiled.
  whiteboxControlLevel?: string | null;
  upstreamCardIds?: string[];
};

const slotDefs: { key: PromptSlotKey; label: string }[] = [
  { key: "style", label: "画风与质感" },
  { key: "sceneLight", label: "场景与光线" },
  { key: "castProps", label: "人物与道具" },
  { key: "blocking", label: "走位" },
  { key: "shotAction", label: "镜头与动作" },
  { key: "audioAvoid", label: "声音与禁止事项" },
];

defineOptions({
  inheritAttrs: false,
  icon: IconMovie,
  handles: [
    { id: "beatIn", type: "target", dataType: "*", label: "来自分镜卡" },
    { id: "assetIn", type: "target", dataType: "*", label: "用到的素材" },
    { id: "takeOut", type: "source", dataType: "*", label: "交给剪辑卡" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps, outputs } = useNode({ label: "视频卡" });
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
const compiledLevel = computed(() => callData.value.controlLevel || "L2");
// Only for a compiled call: an uncompiled preview has no 「已编译」 level to compare.
const levelMismatch = computed(() => {
  const wbLevel = callData.value.whiteboxControlLevel;
  return Boolean(wbLevel) && wbLevel !== compiledLevel.value && callData.value.promptStatus !== "uncompiled_preview";
});
const levelMismatchTip = computed(() => {
  const compiled = `${enumLabel("controlLevel", compiledLevel.value)}（${compiledLevel.value}）`;
  const wbLevel = callData.value.whiteboxControlLevel || "";
  const whitebox = `${enumLabel("controlLevel", wbLevel)}（${wbLevel}）`;
  const made = (callData.value.takes?.length ?? 0) > 0 || (callData.value.takesCount ?? 0) > 0 ? "提示词和已拍的片子" : "提示词";
  return `这一段上次编译时记下的级别是 ${compiled}；白模卡按现在的设定是 ${whitebox}。两边不一致，说明这一段现在的${made}不是按白模的级别做的。`;
});
// 「拍」 before the first take, 「重拍」 after (glossary: 补拍 / 重拍).
const shootVerb = computed(() => ((callData.value.takes?.length ?? 0) > 0 || (callData.value.takesCount ?? 0) > 0 ? "重拍" : "拍"));
const shootActionLabel = computed(() => (shootVerb.value === "重拍" ? "重拍" : "生成版本"));
// The segment by its shots (「第 1 节拍第 1 镜」); never the raw call id, which stays in the tooltip.
const segmentName = computed(() => {
  const id = callData.value.callId;
  const label = callLabel(id);
  if (label && label !== id) return label;
  const shots = (callData.value.shotIds ?? []).map(shot => shotLabel(shot)).filter(Boolean);
  return shots.length ? shots.join("、") : "这一段";
});
// The recorded model names the service; the provider key alone can be a default (not what made the video).
const currentModelLabel = computed(() => enumLabel("videoProvider", callData.value.videoModel || callData.value.model));

const REF_ROLE_LABELS: Record<string, string> = {
  character: "角色",
  character_ref: "角色",
  character_state_variant: "角色状态变化",
  scene: "场景",
  location_ref: "场景",
  location_state_variant: "场景状态变化",
  scene_angle: "场景另一角度",
  prop: "道具",
  prop_ref: "道具",
  style: "画风参考",
  shot_anchor: "镜头参考帧",
  opening: "开端图",
  start_frame_anchor: "开端图",
  first_frame: "首帧",
  last_frame: "尾帧",
  continuity_frame: "上一段最后一帧",
  draft_video: "白模视频",
};
const sec = (v?: number | null) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(1) : "?");
const secSpan = ([a, b]: SecWindow) => `${sec(a)}–${sec(b)}s`;
// What goes to the provider, in send order: the reference images (「图 2 · 场景」), then the voices. File paths and
// English roles stay in the tooltip.
const refChips = computed(() => (callData.value.referenceDetails ?? []).map((reference, idx) => {
  const m = /^reference\s+(image|video)\s+(\d+)$/i.exec(reference.label?.trim() ?? "");
  const isVideo = m ? m[1].toLowerCase() === "video" : reference.role === "draft_video";
  return {
    url: toRelativeApiUrl(reference.url),
    isVideo,
    text: `${isVideo ? "视频" : "图"} ${m?.[2] ?? idx + 1} · ${REF_ROLE_LABELS[reference.role ?? ""] ?? "参考素材"}`,
    title: [reference.label, reference.role, reference.subject, reference.path].filter(Boolean).join(" · "),
  };
}));
const voiceChips = computed(() => (callData.value.voiceRefs ?? []).map((voice) => {
  const who = voice.name || voice.speaker || "";
  const origin = voice.origin?.callId ? `来自${callLabel(voice.origin.callId)} ${sec(voice.origin.inS)}–${sec(voice.origin.outS)}s` : who;
  return {
    url: toRelativeApiUrl(voice.url),
    text: [voice.native ? "原声复用" : "声线", voice.native ? origin : who].filter(Boolean).join(" · "),
    title: [who, voice.provider, voice.durationSec != null ? `${sec(voice.durationSec)} 秒` : ""].filter(Boolean).join(" · "),
  };
}));

const director = computed(() => callData.value.sceneDirector ?? null);
const directorSummary = computed(() => {
  const d = director.value;
  if (!d) return "";
  const rounds = d.reviewRounds ? ` · 联审 ${d.reviewRounds} 轮` : "";
  const outcome = d.changed ? " · 按审稿改了本段" : d.kept ? " · 本段保留原稿" : "";
  return `本场导演统筹${rounds}${outcome}`;
});

// 05 scene editor: what editing could not fix in this segment's take, and whether it asks for a re-shoot.
const sceneEdit = computed(() => callData.value.sceneEdit ?? null);
const sceneEditShown = computed(() => Boolean(sceneEdit.value && (sceneEdit.value.flaggedForRegen || sceneEdit.value.notes?.length)));
// The same cause the cut desk names (regenText): the scene editor's layer, the editor's Chinese words, else none.
const regenCause = computed(() => regenCauseLabel(sceneEdit.value?.regenReason));
function sceneNoteText(note: SceneEditNote) {
  const usable = note.usableSourceWindowsS?.length ? `（可用 ${note.usableSourceWindowsS.map(secSpan).join("、")}）` : "";
  const head = [note.sourceWindowS ? `源片 ${secSpan(note.sourceWindowS)}` : "", note.layer ? sceneEditLayerLabel(note.layer) : "", note.notes].filter(Boolean).join(" · ");
  return head + usable;
}
// 「局部重拍」: the stage bar routes it to the segment's first shot card, which opens its revise dialog.
function openFix() {
  const { projectId, callId } = callData.value;
  if (projectId && callId && !readOnly.value) emitC2dOpenRevise({ projectId, callId, source: "fix_segment" });
}

type PromptGateFinding = { gate?: string; result?: string; detail?: string };
const GATE_RESULT_LABELS: Record<string, string> = { fail: "没通过", failed: "没通过", warn: "提醒", warning: "提醒" };
// The prompt checks in one line (「提示词检查：通过」 / 「有 1 条提醒」); hidden when there is no result. The check codes
// and the English details stay in the tooltip.
const promptCheck = computed(() => {
  const gates = callData.value.promptV2Gates as { gate_summary?: Record<string, unknown>; gate_findings?: PromptGateFinding[] } | undefined;
  const results = gates?.gate_summary && typeof gates.gate_summary === "object"
    ? Object.values(gates.gate_summary).map(v => String(v).toLowerCase())
    : [];
  if (!results.length) return null;
  const failed = results.filter(v => GATE_RESULT_LABELS[v] === "没通过").length;
  const warned = results.filter(v => GATE_RESULT_LABELS[v] === "提醒").length;
  const summary = failed ? `提示词检查：有 ${failed} 项没通过` : warned ? `提示词检查：有 ${warned} 条提醒` : "提示词检查：通过";
  const lines = (Array.isArray(gates?.gate_findings) ? gates!.gate_findings : []).map((f, i) => {
    const kind = GATE_RESULT_LABELS[String(f.result || "").toLowerCase()] || "说明";
    return {
      text: `第 ${i + 1} 条${kind}${hasChinese(f.detail) ? `：${f.detail}` : ""}`,
      title: [f.gate, f.result, f.detail].filter(Boolean).join(" · "),
    };
  });
  return { summary, lines };
});

const PICK_SOURCE_LABELS: Record<string, string> = {
  studio_selection: "Studio 手选",
  generation_log: "生成日志",
  sampling_state: "采样记录",
  inferred_latest: "没有记录，按时间推测",
};
// 「第 N 条」 from the take's own label (Take #N) or its id (take_N).
const takeName = (tk: TakeItem) => c2dTakeLabel(tk.label) || c2dTakeLabel(tk.takeId);
const takeLabel = (takeId?: string | null) => {
  const tk = callData.value.takes?.find(t => t.takeId === takeId);
  return tk ? takeName(tk) : c2dTakeLabel(takeId);
};
const exportNotes = computed<string[]>(() => {
  const d = callData.value;
  if (!("exportTakeId" in d) || localSelectedTake.value) return [];
  const notes: string[] = [];
  if (d.exportUnknown) {
    notes.push("成片报告读取失败，无法确认当前导出基线，请前往剪辑卡查看");
    return notes;
  }
  if (d.exportOffListFile) {
    notes.push("正片选用的片段不在生成版本列表内（如手动合并的片段）");
  }
  if (d.exportChangesFilm) {
    notes.push(`当前成片用的是${d.filmTakeId ? takeLabel(d.filmTakeId) : d.filmOffListFile ? "列表外的片段" : "另一条"}，下次导出会换成${takeLabel(d.exportTakeId) || "另一条"}`);
  }
  const pick = d.takes?.find(t => t.selected);
  if (d.exportTakeSource === "current_final_cut" && (d.exportTakeId || d.exportOffListFile)) {
    if (pick && pick.takeId !== d.exportTakeId) {
      notes.push(`视频自己选的是${takeName(pick)}（${PICK_SOURCE_LABELS[pick.selectedSource || ""] || "来源未记录"}），导出沿用当前成片`);
    } else if (!pick) {
      notes.push("视频没有选定生成版本，导出沿用当前成片");
    }
  }
  return notes;
});

const REVIEW_LABELS: Record<string, string> = { rejected: "被拒", unavailable: "审查不可用", passed: "通过" };
function independentReviewText(tk: TakeItem): string {
  const r = tk.independentReview;
  if (!r) return "";
  const parts = [`独立审片（${takeName(tk)}）：${REVIEW_LABELS[r.status || ""] || "结论未记录"}`];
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
  if (tk.executionMode === "dry_preview") return `旧版示意内容记下的文字（${n} 字，没有发给视频模型）`;
  return `当时发出的提示词（${n} 字 · 来自${SENT_SOURCE_LABELS[tk.sentPromptSource || ""] || "未知记录"}）`;
}
// The QC record measures one version of the prompt; say so when it is not the current one.
const gatesPromptNote = computed(() => {
  const metrics = (callData.value.promptV2Gates as { metrics?: { chars?: unknown } } | undefined)?.metrics;
  const chars = metrics?.chars;
  const current = callData.value.promptText?.length ?? 0;
  if (typeof chars !== "number" || !current || chars === current) return "";
  return `这个检查是对 ${chars} 字的那一版提示词做的，当前提示词是 ${current} 字，不是同一版`;
});

function previewTake(takeId: string) {
  previewTakeId.value = takeId === committedTakeId.value ? null : takeId;
}

// Status comes from where the take came from and what review said, never from a single "accepted" flag.
function takeStatusLabel(tk: TakeItem): string {
  if (tk.executionMode === "dry_preview") return "旧版示意内容·未审查";
  const handoff = reviewHandoffLabel(tk.reviewHandoff);
  if (handoff) return handoff;
  const st = String(tk.reviewStatus || "").toLowerCase();
  if (st === "passed") return "已过审";
  if (st === "rejected" || st === "failed") return tk.takeId === committedTakeId.value ? "未通过·当前正片" : "未通过";
  if (st === "unavailable" || st === "needs_confirmation") return "审查不可用·待确认";
  return "未审查";
}
// "被拒·仍在导出用" already says it is the export take; do not add "· 导出用" a second time.
function takePillText(tk: TakeItem): string {
  const status = takeStatusLabel(tk);
  const exportMark = tk.takeId === committedTakeId.value && !status.includes("当前正片") ? " · 当前正片" : "";
  return `${takeName(tk)} · ${status}${exportMark}`;
}
const handoffLabel = computed(() => reviewHandoffLabel(callData.value.reviewHandoff));
const activeVideoUrl = computed(() => {
  const hit = callData.value.takes?.find(t => t.takeId === activeTakeId.value);
  if (hit?.videoUrl) return toRelativeApiUrl(hit.videoUrl);
  return toRelativeApiUrl(callData.value.exportOffListUrl ?? callData.value.selectedVideoUrl ?? null);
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
const promptMode = ref<"slots" | "raw">("raw");
const rolloutPrompt = ref("");
const slotDraft = reactive<Record<PromptSlotKey, string>>({
  style: "",
  sceneLight: "",
  castProps: "",
  blocking: "",
  shotAction: "",
  audioAvoid: "",
});

// The six-slot editor only for a prompt that really has the old slot headers (the sidecar sends null otherwise).
const slotsAvailable = computed(() => Object.values(callData.value.promptSlots ?? {}).some(v => String(v || "").trim()));
const slotsEdited = () => slotDefs.some(def => slotDraft[def.key] !== (callData.value.promptSlots?.[def.key] || ""));

// Always opens on the whole natural prompt.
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
  rolloutPrompt.value = callData.value.promptText || "";
  promptMode.value = "raw";
  rolloutVisible.value = true;
}

// Only edited slots replace the prompt: joining them reorders the text, so looking at the slots changes nothing.
function switchToRaw() {
  if (promptMode.value !== "slots") return;
  const joined = slotsEdited() ? slotDefs.map(d => slotDraft[d.key].trim()).filter(Boolean).join("\n\n") : "";
  if (joined) rolloutPrompt.value = joined;
  promptMode.value = "raw";
}

// Ask before a re-shoot switches the whole film's provider/model; closing or Esc counts as cancel.
async function confirmWholeFilmSwitch(notes: string[]): Promise<boolean> {
  const detail = notes.find(line => line.includes("全片")) ?? "换视频模型或服务对全片生效：其余各段已有的生成版本作废，之后一键出片会按新模型重拍。";
  return ElMessageBox.confirm(
    `${detail} 确认后才会估这一段重拍的价钱，估价确认后才开始。`,
    "这会切换全片的视频服务和模型",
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

type RolloutRequest = {
  promptOverride?: string;
  promptSlots?: Record<PromptSlotKey, string>;
  videoProvider?: string;
  model?: string;
  // 「按新机位重新编译并重拍」: the sidecar rewrites this call's prompt (LLM) before the take.
  recompile?: boolean;
};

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
      ElMessage.info("已取消，没有重拍，全片的视频服务和模型保持不变");
      return null;
    }
    params.confirmWholeFilmSwitch = true;
    estimate = await getC2dEstimate({ projectId, kind: "rollout", params }, signal);
  }
  const outcome = await spendConfirm.value.run({
    title: req.recompile ? `按新机位重新编译并${shootVerb.value}${segmentName.value}` : `${shootVerb.value}${segmentName.value}`,
    actionLabel: req.recompile ? (shootVerb.value === "重拍" ? "应用新机位重拍" : "应用新机位生成") : shootActionLabel.value,
    estimate,
    lines: [
      ...(req.recompile ? ["将先按新机位更新本段视频提示词（调用大模型），若失败将暂停且不触发视频生成。"] : []),
      `${segmentName.value}将生成 1 条新版本并自动选为正片（旧版本保留可随时切换）；点击「导出成片」后写入成片。`,
    ],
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
    if (slotsEdited()) req.promptSlots = { ...slotDraft };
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
    ElMessage.success(`已提交：${segmentName.value}${shootVerb.value} 1 条`);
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
    ElMessage.success(`已将${takeLabel(takeId)}选为正片；点击「导出成片」后更新成片`);
    emitC2dRefresh(callData.value.projectId);
  } catch (err) {
    ElMessage.error(opError(err, "选片失败"));
  } finally {
    busy.value = false;
  }
}

// From the camera desk or a fix option: a camera-stale call goes straight to the recompile estimate.
function onOpenRollout(ev: Event) {
  const detail = (ev as CustomEvent<{ projectId?: string; callId?: string }>).detail;
  if (!detail || detail.projectId !== callData.value.projectId || detail.callId !== callData.value.callId) return;
  if (callData.value.cameraStale && !readOnly.value) void recompileAndShoot();
  else openRolloutDialog();
}

async function recompileAndShoot() {
  if (!callData.value.projectId || !callData.value.callId || busy.value) return;
  busy.value = true;
  try {
    const res = await confirmRollout({ recompile: true });
    if (!res) return;
    ElMessage.success(`已提交：先按新机位重写${segmentName.value}的提示词，再${shootVerb.value} 1 条`);
    emitC2dRefresh(callData.value.projectId);
  } catch (err) {
    ElMessage.error(opError(err, "按新机位重拍提交失败"));
  } finally {
    busy.value = false;
  }
}
onMounted(() => window.addEventListener("c2dOpenRollout", onOpenRollout));
onBeforeUnmount(() => window.removeEventListener("c2dOpenRollout", onOpenRollout));

nodeTools.register({
  name: "rolloutOrSelectTake",
  description: "为此镜头节点重拍 1 条（付费：先估价，用户在弹窗里确认金额后才开始）或切换导出用 Take",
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

  // 05 scene editor flagged this segment.
  &.flagged {
    padding: 4px;
    border-radius: 6px;
    box-shadow: inset 0 0 0 2px var(--el-color-warning);
  }

  .topTags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .refStrip {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;

    .refChip {
      width: 72px;
      margin: 0;
      font-size: 10px;
      line-height: 1.3;
      color: var(--el-text-color-secondary);

      .refThumb {
        display: block;
        width: 72px;
        height: 48px;
        border-radius: 4px;
        background: #0f172a;
        object-fit: cover;
      }

      .refMissing {
        display: grid;
        place-items: center;
        color: #94a3b8;
      }

      figcaption {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .draftThumbs {
        display: flex;
        flex-wrap: wrap;
        gap: 2px;
        margin-top: 2px;

        .el-image {
          width: 22px;
          height: 22px;
          border-radius: 2px;
        }
      }
    }

    .voiceChip {
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-width: 100%;
      font-size: 10px;
      color: var(--el-text-color-secondary);

      audio {
        width: 150px;
        height: 24px;
      }
    }
  }

  .directorBox {
    font-size: 11px;
    line-height: 1.45;

    section {
      margin-top: 4px;

      label {
        color: var(--el-text-color-secondary);
      }

      p {
        margin: 0;
        white-space: pre-wrap;
      }
    }

    .refStrip {
      margin-top: 4px;
    }
  }

  .sceneEditBox {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px 7px;
    border-radius: 5px;
    font-size: 11px;
    line-height: 1.45;
    background: var(--el-color-warning-light-9);
    color: var(--el-color-warning-dark-2);

    .sceneEditHead {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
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
