<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true">
    <div class="c2dAudioCard">
      <transition name="uiRise">
        <div v-if="card.status === 'needs_attention'" class="attention" role="alert" :title="card.lastError || undefined"><uiStateIcon state="bad" />{{ attentionText }}</div>
      </transition>

      <div class="tagBar">
        <span class="kind" :class="{ master: card.category === 'master_track' }">
          <component :is="kind.icon" class="kindIcon" aria-hidden="true" />{{ kind.label }}
        </span>
        <span v-if="card.voiceOnly" class="miniChip">{{ enumLabel("audioMode", "voice_only") }}</span>
        <uiPill
          v-if="card.singingVoiceConsistencyAlert && card.category === 'voice'"
          tone="warn"
          text="含演唱 · 保持声线一致"
          title="该角色在歌曲母带中有演唱段落，重新生成声线时请注意与歌声保持一致" />
        <uiPill v-if="card.executionMode === 'dry_preview'" tone="warn" text="旧版示意" :title="enumLabel('executionMode', 'dry_preview')" />
        <span class="tagEnd">
          <transition name="uiSwap">
            <IconLock v-if="card.locked" class="lockIcon" aria-hidden="true" />
          </transition>
          <transition name="uiSwap" mode="out-in">
            <span v-if="card.activeVersionId" :key="card.activeVersionId" :title="card.activeVersionId">{{ cardVersionLabel(card.activeVersionId) }}</span>
          </transition>
        </span>
      </div>

      <transition name="uiRise">
        <div v-if="generating" class="liveLine" role="status">
          <uiStateIcon state="running" />
          <span class="uiShimmer">{{ GENERATING_TEXT }}</span>
        </div>
      </transition>

      <div v-if="card.mediaUrl" class="player nodrag nopan" :class="{ isPlaying: playing }" @pointerdown.stop @dblclick.stop>
        <audio
          ref="audioEl"
          :src="toRelativeApiUrl(card.mediaUrl) ?? card.mediaUrl"
          preload="metadata"
          class="hiddenAudio"
          @play="playing = true"
          @pause="playing = false"
          @emptied="resetPlayer"
          @loadedmetadata="syncPlayer"
          @durationchange="syncPlayer"
          @timeupdate="syncPlayer"
          @seeked="syncPlayer"
          @volumechange="syncPlayer" />
        <button type="button" class="roundBtn" :title="playing ? '暂停' : '播放'" :aria-label="playing ? '暂停' : '播放'" @click.stop="togglePlay">
          <transition name="uiSwap" mode="out-in">
            <IconPlayerPauseFilled v-if="playing" key="pause" aria-hidden="true" />
            <IconPlayerPlayFilled v-else key="play" aria-hidden="true" />
          </transition>
        </button>
        <div
          ref="waveEl"
          class="wave"
          role="slider"
          tabindex="0"
          aria-label="播放进度"
          :aria-valuemin="0"
          :aria-valuemax="Math.round(duration)"
          :aria-valuenow="Math.round(currentTime)"
          :aria-valuetext="`${clock(currentTime)} / ${clock(duration)}`"
          @click.stop="seekAt"
          @keydown="onWaveKey">
          <span class="bars" aria-hidden="true"><i v-for="(h, i) in waveBars" :key="i" :style="{ '--h': h, '--i': i }" /></span>
          <span class="played" aria-hidden="true">
            <span class="bars"><i v-for="(h, i) in waveBars" :key="i" :style="{ '--h': h, '--i': i }" /></span>
          </span>
        </div>
        <span class="clock">{{ clock(currentTime) }} / {{ clock(duration) }}</span>
        <button type="button" class="roundBtn muteBtn" :title="muted ? '取消静音' : '静音'" :aria-label="muted ? '取消静音' : '静音'" @click.stop="toggleMute">
          <transition name="uiSwap" mode="out-in">
            <IconVolumeOff v-if="muted" key="off" aria-hidden="true" />
            <IconVolume v-else key="on" aria-hidden="true" />
          </transition>
        </button>
      </div>
      <div v-else class="emptyAudio">
        <transition name="veil">
          <span v-if="generating" class="uiSkeleton emptyVeil" aria-hidden="true" />
        </transition>
        <span class="emptyIcon" aria-hidden="true"><component :is="kind.icon" /></span>
        <span class="emptyText">{{ card.status === 'disabled' ? '暂不使用，不参与生成' : card.status === 'deferred' ? '等视频拍完后再取' : '待生成，或上传音频样本（.wav / .mp3）' }}</span>
      </div>

      <div class="summaryLine">{{ hasChinese(card.summary) ? card.summary : card.subtitle || card.summary }}</div>

      <div v-if="card.lyricCues?.length" class="cuesBox nowheel">
        <div class="cuesHeader">歌词和器乐的时间点（点一下试听）</div>
        <div
          v-for="(cue, idx) in card.lyricCues"
          :key="idx"
          class="cueRow nodrag nopan"
          :class="{ isCurrent: idx === currentCue }"
          @pointerdown.stop
          @click.stop="seekToCue(cue.audioT0)">
          <span class="cueTime">[{{ formatSec(cue.audioT0) }} - {{ formatSec(cue.audioT1) }}]</span>
          <span class="cueKind" :class="{ inst: cue.kind === 'instrumental' }">{{ cue.kind === "instrumental" ? "器乐" : "演唱" }}</span>
          <span class="cueLyric">{{ cue.lyric }}</span>
        </div>
      </div>

      <footer class="footer nodrag nopan" @pointerdown.stop>
        <el-button
          size="small"
          :class="{ uiInkButton: canGenerate }"
          :loading="busy"
          :disabled="readOnly"
          :title="readOnly ? c2dReadOnlyTip : mainAction.tip"
          @click.stop="mainAction.run">
          <transition name="uiSwap" mode="out-in"><span :key="mainAction.label">{{ mainAction.label }}</span></transition>
        </el-button>
        <el-dropdown trigger="click" placement="bottom-end" :showArrow="false" @command="(run: () => void) => run()">
          <el-button size="small" text>更多<icon-chevron-down :size="14" aria-hidden="true" /></el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-for="item in moreActions" :key="item.label" :command="item.run" :disabled="item.writes && (readOnly || busy)" :title="item.tip">{{ item.label }}</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </footer>

      <div ref="provenanceHost" class="provenanceHost"><c2dProvenance :provenance="card.provenance" :basePrompt="card.basePrompt" :title="cardName" /></div>
      <input ref="fileInputRef" type="file" accept="audio/*" class="hiddenFile nodrag nopan" @change="onUploadAudio" />
    </div>
  </nodeSkeleton>

  <el-dialog v-model="historyVisible" :title="`卡片版本 · ${cardName}`" width="520px" appendToBody>
    <div class="audioHistList">
      <div v-for="ver in historyVersions" :key="ver.versionId" class="audioHistRow" :class="{ activeVer: ver.active }">
        <span :title="[ver.versionId, ver.sourceType].filter(Boolean).join(' · ')"><strong>{{ cardVersionLabel(ver.versionId) }}</strong><template v-if="ver.sourceType"> · {{ enumLabel("cardSource", ver.sourceType) }}</template></span>
        <audio v-if="ver.mediaUrl" :src="toRelativeApiUrl(ver.mediaUrl) ?? ver.mediaUrl" controls preload="none" class="miniAudio" />
        <el-button size="small" :disabled="ver.active || readOnly" :title="readOnly ? c2dReadOnlyTip : ''" :loading="busy" @click="revertVersion(ver.versionId)">
          {{ ver.active ? "当前使用" : "启用此版" }}
        </el-button>
      </div>
    </div>
  </el-dialog>

  <el-dialog v-model="tweakVisible" :title="`改一改 · ${cardName}`" width="540px" appendToBody :closeOnClickModal="false" :beforeClose="closeTweak">
    <div class="audioTweakBody">
      <div class="modeBar">
        <span class="engineMeta" :title="modelKeys">生成模型：{{ modelName }}</span>
        <span class="costHint">计费生成，提交前会先估价确认</span>
      </div>
      <div class="sectionLabel">想怎么改（留空就按原来的描述生成）</div>
      <el-input
        v-model="promptPatch"
        type="textarea"
        :rows="3"
        :placeholder="isBgmCard ? '写清配乐的风格、情绪、乐器要怎么调整，中文英文都行' : '写清声线、语速、情绪要怎么调整，中文英文都行'" />
      <div v-if="card.promptOverride" class="activeOverrideNote">
        <strong>现在生效的修改说明（英文）：</strong>{{ stripPromptTag(card.promptOverride) }}
      </div>
      <div class="sectionLabel">{{ card.basePromptLabel || (isBgmCard ? "原来的配乐描述（英文）" : "原来的声线描述（英文）") }}</div>
      <div class="basePromptBox">{{ card.basePrompt || card.promptText || "还没有记录；生成时会按剧本自动写" }}</div>
      <details v-if="card.provenance?.prompt?.source === 'voice_meta' && card.provenance.prompt.text" class="sentPrompt">
        <summary>上次实际发送的提示词</summary>
        <div class="basePromptBox">{{ card.provenance.prompt.text }}</div>
      </details>
    </div>
    <template #footer>
      <el-button @click="closeTweak">取消</el-button>
      <el-button
        v-if="card.promptOverride || card.promptNote || promptPatch.trim()"
        :loading="busy"
        :disabled="readOnly"
        @click="confirmTweakReroll(true)">去掉说明，按原来的生成 $</el-button>
      <el-button class="uiInkButton" :loading="busy" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click="confirmTweakReroll(false)">
        按说明生成 $
      </el-button>
    </template>
  </el-dialog>

  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef, watch, watchEffect } from "vue";
import {
  IconChevronDown,
  IconLock,
  IconMicrophone,
  IconMusic,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconRepeat,
  IconVinyl,
  IconVolume,
  IconVolumeOff,
} from "@tabler/icons-vue";
import { ElButton, ElDialog, ElDropdown, ElDropdownItem, ElDropdownMenu, ElInput, ElMessage, ElMessageBox } from "element-plus";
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
import { cardVersionLabel, enumLabel, hasChinese, hasEnumLabel } from "@code2verse/node-shared/c2dLabels";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";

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
  lastError?: string | null;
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
// What kind of sound this card holds: a quiet icon and label at the head of the card.
const kind = computed(() => {
  const cat = card.value.category;
  if (cat === "master_track") return { icon: IconVinyl, label: enumLabel("cardCategory", "master_track") };
  if (cat === "room_tone") return { icon: IconRepeat, label: enumLabel("cardCategory", "room_tone") };
  if (cat === "bgm") return { icon: IconMusic, label: enumLabel("cardCategory", "bgm") };
  return { icon: IconMicrophone, label: "角色声线" };
});

const attentionText = computed(() => {
  const err = card.value.lastError;
  return err ? c2dErrorText(new Error(err), "上次生成出错了") : "没通过自动检查";
});
type CardAction = { label: string; run: () => void; writes?: boolean; tip?: string };
const canGenerate = computed(() => card.value.status !== "disabled" && card.value.status !== "deferred");
// The song master and a room tone have no description to change: there the main action is replacing the file.
const canTweak = computed(() => card.value.category !== "master_track" && card.value.category !== "room_tone");
const actions = computed(() => ({
  generate: { label: card.value.mediaUrl ? "重新生成 $" : "生成试听 $", run: handleDirectReroll, writes: true, tip: "计费生成：点击后先估价再确认" },
  tweak: { label: "改一改", run: openTweakDialog, writes: true, tip: "" },
  upload: { label: card.value.mediaUrl ? "上传替换" : "上传一段音频", run: () => fileInputRef.value?.click(), writes: true, tip: "" },
}));
const mainAction = computed<CardAction>(() => {
  const { generate, tweak, upload } = actions.value;
  return !canGenerate.value ? upload : !card.value.mediaUrl ? generate : canTweak.value ? tweak : upload;
});
const moreActions = computed(() => {
  const c = card.value;
  const { generate, tweak, upload } = actions.value;
  const list: CardAction[] = [canGenerate.value && generate, canGenerate.value && canTweak.value && tweak, upload].filter(item => item !== false).filter(item => item.label !== mainAction.value.label);
  if (c.versionCount) list.push({ label: `版本（${c.versionCount}）`, run: openHistory });
  list.push({ label: c.locked ? "解锁" : "锁定", run: toggleLock, writes: true, tip: c.locked ? "" : "锁定后，重新跑项目也不会改这段声音" });
  if (c.provenance?.chip?.length) list.push({ label: "来源", run: openProvenance });
  return list;
});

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
const provenanceHost = useTemplateRef<HTMLElement>("provenanceHost");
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

// Player state mirrored from the hidden <audio>. The clock and the current cue follow timeupdate; while it plays,
// a frame loop moves only the waveform's --p, so the playhead glides without re-rendering the card every frame.
const waveEl = ref<HTMLElement>();
const playing = ref(false);
const currentTime = ref(0);
const duration = ref(0);
const muted = ref(false);
let frame = 0;

function paintProgress() {
  const el = audioEl.value;
  const total = el && Number.isFinite(el.duration) ? el.duration : 0;
  waveEl.value?.style.setProperty("--p", String(el && total > 0 ? Math.min(1, el.currentTime / total) : 0));
}

function syncPlayer() {
  const el = audioEl.value;
  if (!el) return;
  currentTime.value = el.currentTime;
  duration.value = Number.isFinite(el.duration) ? el.duration : 0;
  muted.value = el.muted;
  paintProgress();
}

function resetPlayer() {
  playing.value = false;
  currentTime.value = 0;
  duration.value = 0;
  paintProgress();
}

function tick() {
  if (!audioEl.value) playing.value = false;
  paintProgress();
  frame = playing.value ? requestAnimationFrame(tick) : 0;
}

watch(playing, (on) => {
  cancelAnimationFrame(frame);
  frame = on ? requestAnimationFrame(tick) : 0;
});
onBeforeUnmount(() => cancelAnimationFrame(frame));

function clock(sec: number) {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function togglePlay() {
  const el = audioEl.value;
  if (!el) return;
  if (el.paused) void el.play().catch(() => undefined);
  else el.pause();
}

function toggleMute() {
  if (audioEl.value) audioEl.value.muted = !audioEl.value.muted;
}

function seekTo(sec: number) {
  const el = audioEl.value;
  if (!el || !duration.value) return;
  el.currentTime = Math.min(duration.value, Math.max(0, sec));
  syncPlayer();
}

function seekAt(ev: MouseEvent) {
  const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
  if (rect.width > 0) seekTo(((ev.clientX - rect.left) / rect.width) * duration.value);
}

const waveKeySteps: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 };
function onWaveKey(ev: KeyboardEvent) {
  if (ev.key === " " || ev.key === "Enter") togglePlay();
  else if (ev.key in waveKeySteps) seekTo(currentTime.value + waveKeySteps[ev.key]);
  else if (ev.key === "Home") seekTo(0);
  else if (ev.key === "End") seekTo(duration.value);
  else return;
  ev.preventDefault();
  ev.stopPropagation();
}

// The cue under the playhead, once playback has started.
const currentCue = computed(() => {
  const t = currentTime.value;
  if (!playing.value && t <= 0) return -1;
  return (card.value.lyricCues || []).findIndex(c => typeof c.audioT0 === "number" && typeof c.audioT1 === "number" && t >= c.audioT0 && t < c.audioT1);
});

// A decorative waveform: a smooth bar pattern seeded from the file address (the audio itself is not decoded),
// so every take keeps its own recognisable shape.
const waveBars = computed(() => {
  const key = card.value.mediaUrl || card.value.cardId || "";
  let seed = 2166136261;
  for (let i = 0; i < key.length; i += 1) seed = Math.imul(seed ^ key.charCodeAt(i), 16777619) >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const raw = Array.from({ length: 44 }, rand);
  return raw.map((v, i) => {
    const near = (v * 2 + (raw[i - 1] ?? v) + (raw[i + 1] ?? v)) / 4;
    const envelope = Math.sin((Math.PI * (i + 0.5)) / raw.length) ** 0.4;
    return Number((0.2 + 0.8 * near * envelope).toFixed(2));
  });
});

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
      "用到这段声音的段会进「待办」；之后跑「全流程出片」时会自动重拍。",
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

// ACT: the shared provenance dialog opens only from its own chip, which stays out of sight here.
function openProvenance() {
  provenanceHost.value?.querySelector("button")?.click();
}

const savedPatch = () => card.value.promptNote || card.value.promptOverride || "";
function openTweakDialog() {
  promptPatch.value = savedPatch();
  tweakVisible.value = true;
}
// Closing asks first when something was typed and not sent.
async function closeTweak() {
  const typed = promptPatch.value.trim();
  if (typed && typed !== savedPatch().trim() && !await ElMessageBox.confirm("写好的修改说明还没提交，关掉就没了。", "放弃这次修改？", {
    confirmButtonText: "放弃", cancelButtonText: "继续写", type: "warning",
  }).then(() => true, () => false)) return;
  tweakVisible.value = false;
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
.c2dAudioCard {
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

  .tagBar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-height: 22px;

    .kind {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 550;
      color: var(--uiMuted);

      &.master {
        color: var(--uiInk);
      }

      .kindIcon {
        width: 15px;
        height: 15px;
        stroke-width: 1.75;
      }
    }

    .tagEnd {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-inline-start: auto;
      font-size: 11px;
      color: var(--uiMuted);

      .lockIcon {
        width: 14px;
        height: 14px;
        stroke-width: 1.75;
      }
    }
  }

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
  }

  .liveLine {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    line-height: 1.45;
  }

  .summaryLine {
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .attention {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-radius: var(--uiRadiusCard);
    background: color-mix(in srgb, var(--uiBad) 8%, transparent);
    color: var(--uiBad);
    font-size: 12px;
    font-weight: 550;
    line-height: 1.45;
  }

  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    .el-button svg { margin-inline-start: 2px; }
  }

  // Player: one round button, a waveform that fills with the primary colour as it plays, and the clock.
  .player {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px 6px 6px;
    border-radius: var(--uiRadiusCard);
    background: var(--el-fill-color-lighter);
    cursor: default;

    .roundBtn {
      flex: none;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: var(--uiCard);
      box-shadow: var(--uiShadow);
      color: var(--uiInk);
      cursor: pointer;
      transition: background-color var(--uiBase) var(--uiEase), color var(--uiBase) var(--uiEase), transform var(--uiFast) var(--uiEase);

      svg {
        width: 14px;
        height: 14px;
      }

      &:hover {
        transform: translateY(-1px);
      }

      &:active {
        transform: scale(0.97);
      }

      &:focus-visible {
        outline: 2px solid var(--uiLive);
        outline-offset: 2px;
      }

      &.muteBtn {
        width: 28px;
        height: 28px;
        background: none;
        box-shadow: none;
        color: var(--uiMuted);

        svg {
          width: 16px;
          height: 16px;
          stroke-width: 1.75;
        }

        &:hover {
          transform: none;
          color: var(--uiInk);
          background: var(--el-fill-color-light);
        }
      }
    }

    .wave {
      --p: 0;

      position: relative;
      flex: 1;
      min-width: 0;
      height: 28px;
      direction: ltr;
      border-radius: 4px;
      cursor: pointer;

      &:focus-visible {
        outline: 2px solid var(--uiLive);
        outline-offset: 2px;
      }

      .bars {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;

        i {
          flex: none;
          width: 2px;
          height: 100%;
          border-radius: 1px;
          background: var(--uiLineStrong);
          transform: scaleY(calc(var(--h) * 0.6));
          transition: transform var(--uiSlow) var(--uiEase) calc(var(--i) * 4ms), background-color var(--uiBase);
        }
      }

      // The played part: a clipped copy of the bars, revealed by two opposite translations (no layout work per frame).
      .played {
        position: absolute;
        inset: 0;
        overflow: hidden;
        transform: translateX(calc((var(--p) - 1) * 100%));

        .bars {
          transform: translateX(calc((1 - var(--p)) * 100%));

          i {
            background: var(--uiInk);
          }
        }
      }
    }

    .clock {
      flex: none;
      font-family: var(--uiMono);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      color: var(--uiMuted);
      transition: color var(--uiBase);
    }

    // Playing, the bars rise to their full height in a short wave from the start; paused, they settle back.
    &.isPlaying {
      .wave .bars i {
        transform: scaleY(var(--h));
      }

      .roundBtn:not(.muteBtn) {
        background: var(--uiLive);
        color: #fff;
      }

      .wave .played .bars i {
        background: var(--uiLive);
      }

      .clock {
        color: var(--uiInk);
      }
    }

    .hiddenAudio {
      display: none;
    }
  }

  .emptyAudio {
    position: relative;
    overflow: hidden;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 6px 6px 6px;
    border-radius: var(--uiRadiusCard);
    background: var(--el-fill-color-lighter);
    font-size: 12px;
    line-height: 1.45;
    color: var(--uiMuted);

    .emptyIcon {
      flex: none;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      color: var(--uiFaint);
      box-shadow: inset 0 0 0 1px var(--uiLine);

      svg {
        width: 16px;
        height: 16px;
        stroke-width: 1.5;
      }
    }

    .emptyText {
      flex: 1;
      min-width: 0;
    }

    .emptyVeil {
      position: absolute;
      inset: 0;
      display: block;
      height: auto;
      border-radius: 0;
      pointer-events: none;
    }
  }

  .veil-enter-active { transition: opacity var(--uiBase) var(--uiEase); }
  .veil-leave-active { transition: opacity var(--uiSlow) var(--uiEase); }
  .veil-enter-from,
  .veil-leave-to { opacity: 0; }

  .cuesBox {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 132px;
    overflow-y: auto;
    padding-top: 8px;
    border-top: 1px solid var(--uiLine);

    .cuesHeader {
      padding: 0 6px 4px;
      font-size: 12px;
      font-weight: 550;
      color: var(--uiMuted);
    }

    .cueRow {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 28px;
      padding: 0 6px;
      border-radius: var(--ui-radius);
      font-size: 12px;
      cursor: pointer;
      transition: background-color var(--uiFast), color var(--uiBase);

      &:hover {
        background: var(--el-fill-color-light);
      }

      &:active {
        background: var(--el-fill-color);
      }

      .cueTime {
        flex-shrink: 0;
        font-family: var(--uiMono);
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        color: var(--uiMuted);
        transition: color var(--uiBase);
      }

      .cueKind {
        flex-shrink: 0;
        font-size: 11px;
        font-weight: 550;
        color: var(--el-text-color-regular);

        &.inst {
          font-weight: 400;
          color: var(--uiFaint);
        }
      }

      .cueLyric {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      // The line under the playhead.
      &.isCurrent {
        background: color-mix(in srgb, var(--uiLive) 9%, transparent);
        color: var(--uiInk);

        .cueTime {
          color: var(--uiLive);
        }
      }
    }
  }

  .provenanceHost,
  .hiddenFile {
    display: none;
  }
}

.audioTweakBody {
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
  color: var(--el-text-color-regular);

  .modeBar {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px 12px;
    margin-bottom: 6px;
    font-size: 12px;

    .engineMeta {
      color: var(--uiMuted);
      font-family: var(--uiMono);
    }

    .costHint {
      color: var(--uiWarn);
    }
  }

  .sectionLabel {
    font-size: 12px;
    font-weight: 550;
    color: var(--uiMuted);
  }

  .basePromptBox {
    max-height: 120px;
    overflow-y: auto;
    padding: 10px 12px;
    border-radius: var(--uiRadiusCard);
    background: var(--el-fill-color-lighter);
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
  }

  .activeOverrideNote {
    padding: 8px 12px;
    border-radius: var(--uiRadiusCard);
    font-size: 12px;
    line-height: 1.5;
    background: color-mix(in srgb, var(--uiLive) 8%, transparent);

    strong {
      font-weight: 550;
      color: var(--uiInk);
    }
  }

  .sentPrompt {
    summary {
      width: fit-content;
      cursor: pointer;
      color: var(--uiMuted);
      font-size: 12px;
      transition: color var(--uiFast);

      &:hover {
        color: var(--uiInk);
      }
    }

    .basePromptBox {
      margin-top: 6px;
    }

    &[open] .basePromptBox {
      animation: sentIn var(--uiBase) var(--uiEase);
    }
  }
}

@keyframes sentIn {
  from { opacity: 0; transform: translateY(-4px); filter: blur(3px); }
}

.audioHistList {
  display: flex;
  flex-direction: column;
  gap: 6px;

  .audioHistRow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
    padding: 6px 8px 6px 12px;
    border-radius: var(--uiRadiusCard);
    box-shadow: inset 0 0 0 1px var(--uiLine);
    font-size: 12px;
    animation: historyIn var(--uiSlow) var(--uiEase) backwards;
    transition: background-color var(--uiBase) var(--uiEase), box-shadow var(--uiBase) var(--uiEase);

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

    strong {
      font-weight: 600;
      color: var(--uiInk);
    }

    .miniAudio {
      height: 32px;
      width: 220px;
    }

    .el-button {
      border-radius: var(--uiRadiusPill);
    }
  }
}

@keyframes historyIn {
  from { opacity: 0; transform: translateY(6px); filter: blur(3px); }
}
</style>
