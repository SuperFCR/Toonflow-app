<template>
  <button
    v-if="chips.length"
    type="button"
    class="c2dProvChip nodrag nopan"
    :title="`${chipText}（查看生成溯源）`"
    @pointerdown.stop
    @mousedown.stop
    @dblclick.stop
    @click.stop="visible = true">
    <template v-for="(c, i) in chips" :key="i">
      <span v-if="i" class="arrow">→</span>
      <span class="seg" :class="c.tone">{{ c.text }}</span>
    </template>
  </button>

  <el-dialog v-model="visible" :title="`生成溯源 · ${title || ''}`" width="680px" appendToBody class="c2dProvDialog">
    <div class="provBody" @pointerdown.stop @mousedown.stop @wheel.stop>
      <section>
        <h4>生成方式</h4>
        <div class="kv">
          <span>{{ made.label || "未记录" }}</span>
          <span v-if="modelName" :title="modelKeys">{{ modelName }}</span>
          <span v-if="typeof made.attempts === 'number' && made.kind === 'image_model' && !made.reused">共 {{ made.attempts }} 次</span>
          <span v-if="made.modeNote">{{ made.modeNote }}</span>
        </div>
        <p v-if="made.note && hasChinese(made.note)" class="muted">备注：{{ made.note }}</p>
        <p v-if="made.spokenLine" class="muted">试听台词：「{{ made.spokenLine }}」</p>
        <p v-if="made.kind === 'writeback'" class="muted" :title="writebackIds">
          取自{{ shotLabel(made.shotId, undefined, "zh") || "某一镜" }}视频尾帧，已截取 {{ made.publishedCount ?? 0 }} 次<span v-if="made.rejectedCount">，未通过 {{ made.rejectedCount }} 次</span>
        </p>
        <div v-if="made.film?.length" class="filmList">
          <div v-for="(f, i) in made.film" :key="i" class="muted">
            配乐 {{ Number(i) + 1 }}：{{ fmtSec(f.t0) }}–{{ fmtSec(f.t1) }}<span v-if="f.gainDb != null"> · {{ f.gainDb }} dB</span><span v-if="cueStatusText(f.status)"> · {{ cueStatusText(f.status) }}</span>
            <audio v-if="f.media?.mediaUrl" :src="f.media.mediaUrl" controls preload="none" />
          </div>
        </div>
        <p v-if="made.activeVersion?.studioTweak" class="muted">当前版本在 Studio 中修改提示词重新生成：{{ stripPromptTag(made.activeVersion.studioTweak) }}</p>
      </section>

      <section>
        <h4>提示词</h4>
        <div class="promptLabel" :class="{ warn: promptWarn }">{{ prompt.label || "提示词未记录" }}</div>
        <pre v-if="promptText" class="promptBox">{{ promptText }}</pre>
        <p v-else class="muted">{{ prompt.why || "未记录" }}</p>
        <div v-for="(r, i) in provenance?.related || []" :key="i" class="related">
          <button type="button" class="foldHead" :class="{ open: isOpen(`related${i}`) }" :aria-expanded="isOpen(`related${i}`)" @click="toggleFold(`related${i}`)">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>{{ r.label }}
          </button>
          <uiFold :open="isOpen(`related${i}`)"><pre class="promptBox">{{ r.text }}</pre></uiFold>
        </div>
      </section>

      <section>
        <h4>参考</h4>
        <div v-if="inputs.length" class="thumbs">
          <figure v-for="(m, i) in inputs" :key="i" :title="m.rel">
            <img v-if="m.mediaUrl && isImage(m.rel)" :src="m.mediaUrl" alt="" />
            <audio v-else-if="m.mediaUrl && isAudio(m.rel)" :src="m.mediaUrl" controls preload="none" />
            <video v-else-if="m.mediaUrl && isVideo(m.rel)" :src="m.mediaUrl" controls preload="none" />
            <div v-else class="missingFile">{{ m.missing ? "文件缺失" : "无预览" }}</div>
            <figcaption>{{ m.role }}</figcaption>
          </figure>
        </div>
        <p v-else class="muted">没有记录输入的参考文件</p>
      </section>

      <section>
        <h4>来源</h4>
        <div v-for="(u, i) in provenance?.upstream || []" :key="i" class="up">
          <button type="button" class="upHead" :title="u.stateId ? `在画布上定位（${u.stateId}）` : '在画布上定位'" @click="focusUpstream(u)">
            <span class="stageTag">{{ stageName(u.stage) }}</span>{{ u.label }}
          </button>
          <p v-if="u.detail" class="muted">{{ u.detail }}</p>
          <ul v-if="u.lines?.length">
            <li v-for="ln in u.lines" :key="ln.lineId" :title="[ln.lineId, ln.sceneId].filter(Boolean).join(' · ')">
              <span>{{ lineLabel(ln.lineId) }}</span><span v-if="ln.sceneId" class="muted sceneTag">{{ sceneLabel(ln.sceneId, null, "zh") }}</span>
              <span class="why">{{ ln.why }}</span> {{ ln.text }}
            </li>
          </ul>
          <p v-if="(u.linesTotal || 0) > (u.lines?.length || 0)" class="muted">还有 {{ (u.linesTotal || 0) - (u.lines?.length || 0) }} 行没列出</p>
        </div>
        <p v-if="!(provenance?.upstream || []).length" class="muted">未记录</p>
      </section>

      <section>
        <h4>审核</h4>
        <div v-for="(r, i) in provenance?.review || []" :key="i" class="reviewRow">
          <span v-if="r.attempt != null">第 {{ r.attempt + attemptBase }} 次</span>
          <span class="seg" :class="toneOf(r.status)">{{ r.statusLabel || reviewStatusText(r.status) }}</span>
          <span v-if="r.defects?.length">{{ r.defects.join("；") }}</span>
          <span v-if="r.detail" class="muted">{{ r.detail }}</span>
          <div v-if="r.repairClause" class="muted">修正要求：{{ r.repairClause }}</div>
          <div v-if="r.error" class="muted">出错：{{ errorText(r.error) }}</div>
          <div v-if="r.error && !hasChinese(r.error)" class="techDetail">
            <button type="button" class="foldHead" :class="{ open: isOpen(`review${i}`) }" :aria-expanded="isOpen(`review${i}`)" @click="toggleFold(`review${i}`)">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>技术详情
            </button>
            <uiFold :open="isOpen(`review${i}`)"><pre class="promptBox">{{ r.error }}</pre></uiFold>
          </div>
        </div>
        <p v-if="!(provenance?.review || []).length" class="muted">未审查或未记录</p>
        <p v-if="provenance?.earlierReviewRuns" class="muted">之前还跑过 {{ provenance.earlierReviewRuns }} 轮，没列出</p>
      </section>

      <section>
        <h4>费用</h4>
        <span>{{ provenance?.cost?.label || "未记录" }}</span>
        <span v-if="provenance?.cost?.calls" class="muted"> · {{ provenance.cost.calls }} 次调用</span>
      </section>

      <section v-if="(provenance?.missing || []).length" class="missing">
        <h4>未记录</h4>
        <ul><li v-for="(m, i) in provenance?.missing || []" :key="i">{{ m }}</li></ul>
      </section>

      <div class="sources">
        <button type="button" class="foldHead" :class="{ open: isOpen('sources') }" :aria-expanded="isOpen('sources')" @click="toggleFold('sources')">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>技术详情
        </button>
        <uiFold :open="isOpen('sources')"><ul>
          <li v-if="modelKeys" class="mono">{{ modelKeys }}</li>
          <li v-if="made.voiceId" class="mono">voice_id {{ made.voiceId }}</li>
          <li v-if="made.note && !hasChinese(made.note)" class="mono">{{ made.note }}</li>
          <li v-for="(s, i) in provenance?.sources || []" :key="i" class="mono">{{ s }}</li>
        </ul></uiFold>
      </div>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElDialog, ElMessage } from "element-plus";
import { useC2dCanvasNav } from "../c2dClient";
import uiFold from "./uiFold.vue";
import { enumLabel, hasChinese, hasEnumLabel, sceneLabel, shotLabel } from "../c2dLabels";

type Chip = { text: string; tone?: string };
type MediaRef = { role?: string; rel?: string; mediaUrl?: string; missing?: boolean };
type Upstream = {
  stage?: string; label?: string; detail?: string; stateId?: string; cardId?: string; entityId?: string;
  lines?: { lineId: string; sceneId?: string; why?: string; text?: string }[]; linesTotal?: number;
};
export type C2dProvenance = {
  chip?: Chip[];
  made?: Record<string, any>;
  prompt?: { source?: string; label?: string; text?: string | null; fromField?: string; why?: string };
  related?: { label: string; text: string }[];
  inputs?: MediaRef[];
  upstream?: Upstream[];
  review?: { attempt?: number | null; status?: string; statusLabel?: string; defects?: string[]; detail?: string; repairClause?: string; error?: string }[];
  earlierReviewRuns?: number;
  cost?: { label?: string; kind?: string; calls?: number };
  missing?: string[];
  sources?: string[];
};

const props = defineProps<{ provenance?: C2dProvenance | null; basePrompt?: string; title?: string }>();
const visible = ref(false);
const nav = useC2dCanvasNav();
// Prompts, raw errors and sources fold open by height; the dialog opens with all of them shut.
const openFolds = ref(new Set<string>());
const isOpen = (key: string) => openFolds.value.has(key);
function toggleFold(key: string) {
  if (!openFolds.value.delete(key)) openFolds.value.add(key);
}
watch(visible, (shown) => {
  if (shown) openFolds.value.clear();
});

const chips = computed(() => props.provenance?.chip ?? []);
const chipText = computed(() => chips.value.map(c => c.text).join(" → "));
const made = computed(() => props.provenance?.made ?? {});
const prompt = computed(() => props.provenance?.prompt ?? {});
const inputs = computed(() => props.provenance?.inputs ?? []);
const promptText = computed(() => {
  const p = prompt.value;
  if (p.text) return p.text;
  if (p.fromField === "basePrompt") return props.basePrompt || "";
  return "";
});
const promptWarn = computed(() => ["rebuilt", "fallback", "not_recorded", "style_text"].includes(String(prompt.value.source || "")));
// Raw provider / model keys go to 「技术详情」 (and the title); the dialog shows the model's display name.
const modelKeys = computed(() => [made.value.provider, made.value.model].filter(Boolean).join(" / "));
const modelName = computed(() => {
  const { provider, model, kind } = made.value;
  if (!provider && !model) return "";
  if (provider === "user_ref" || kind === "upload") return "";
  const known = [model, provider].find(v => hasEnumLabel("mediaModel", v));
  return enumLabel("mediaModel", known ?? (model || provider), "zh");
});
const writebackIds = computed(() => [made.value.shotId, made.value.producerCall].filter(Boolean).join(" · "));
// Some review ledgers count attempts from 0; people count from 1.
const attemptBase = computed(() => ((props.provenance?.review ?? []).some(r => r.attempt === 0) ? 1 : 0));

const STAGE_NAMES: Record<string, string> = { "01": "01 剧本", "02A": "02A 资产", "02B": "02B 分镜", "03": "03 白模", "04": "04 视频", "05": "05 终剪" };
const stageName = (stage?: string) => (stage && STAGE_NAMES[stage.toUpperCase()]) || stage || "";

/** Script line id L31 → 「剧本第 31 行」; other shapes stay in the row's title only. */
function lineLabel(lineId?: string) {
  const m = /^L(\d+)$/i.exec(String(lineId || "").trim());
  return m ? `剧本第 ${Number(m[1])} 行` : "";
}

const REVIEW_STATUS: Record<string, string> = { passed: "通过", rejected: "未通过", failed: "出错", warn: "有提醒" };
const reviewStatusText = (status?: string) => (status && REVIEW_STATUS[status]) || "结果未记录";

// 05 bgm cue status (editing_agent: bound / planned / autogen_disabled); other values are not shown.
const CUE_STATUS: Record<string, string> = { bound: "已放进成片", planned: "计划中，还没生成", autogen_disabled: "没有自动生成" };
const cueStatusText = (status?: string) => (status && CUE_STATUS[status]) || "";

/** The prompt override as written, without the pipeline's mode tag (EDIT_SELF: / REPLACE_T2I: / REPLACE:). */
const stripPromptTag = (text?: string) => String(text || "").replace(/^\s*(?:EDIT_SELF|REPLACE_T2I|REPLACE)\s*:\s*/i, "");

/** A plain reason for a raw (English) generation error; the raw text stays under 「技术详情」. */
function errorText(error: string) {
  if (hasChinese(error)) return error;
  if (/ssl|connection|connect|timed?\s*out|timeout|max retries|network|proxy|\beof\b|reset by peer|unreachable/i.test(error)) return "网络连接失败";
  if (/\b429\b|rate.?limit|quota|too many requests/i.test(error)) return "生成服务太忙或额度不够";
  if (/safety|policy|moderation|prohibited/i.test(error)) return "被生成服务的内容审核拦下";
  return "生成服务报错";
}

function toneOf(status?: string) {
  if (status === "passed") return "ok";
  if (status === "warn") return "warn";
  if (status === "rejected" || status === "failed") return "bad";
  return "none";
}
const ext = (rel?: string) => String(rel || "").split("?")[0].split(".").pop()?.toLowerCase() || "";
const isImage = (rel?: string) => ["png", "jpg", "jpeg", "webp", "gif"].includes(ext(rel));
const isAudio = (rel?: string) => ["wav", "mp3", "m4a", "flac", "ogg", "aac"].includes(ext(rel));
const isVideo = (rel?: string) => ["mp4", "mov", "webm"].includes(ext(rel));
const fmtSec = (v: unknown) => (typeof v === "number" ? `${v.toFixed(1)}s` : "?");

function focusUpstream(u: Upstream) {
  const target = u.cardId ? `c2d_02a_${u.cardId}` : u.stage === "01" ? "c2d_script_01" : "";
  if (!target || !nav?.jumpTo(target, { spotlight: true })) {
    ElMessage.info("这张来源卡不在当前画布页");
    return;
  }
  visible.value = false;
}
</script>

<style scoped lang="scss">
// One quiet line: where the result came from, read left to right; the hover tint says it opens.
.c2dProvChip {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  box-sizing: border-box;
  width: 100%;
  min-height: 28px;
  margin: 0;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--ui-radius);
  background: transparent;
  color: var(--uiMuted);
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  text-align: start;
  cursor: pointer;
  transition: background-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);
  }

  &:active { transform: scale(0.97); }
  &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }

  .arrow {
    flex-shrink: 0;
    color: var(--uiFaint);
  }

  .seg {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  // The last segment is the short review verdict; keep it readable and let the longer ones shrink.
  .seg:last-child {
    flex-shrink: 0;
    max-width: 45%;
  }
}

.sceneTag {
  margin-inline-start: 4px;
}

.seg {
  transition: color var(--uiBase) var(--uiEase);

  &.ok { color: var(--uiOk); }
  &.warn { color: var(--uiWarn); }
  &.bad { color: var(--uiBad); }
}

// The dialog: sections divided by space and one hairline; facts muted, raw text on a quiet fill.
.provBody {
  max-height: 70vh;
  overflow-y: auto;
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.55;

  section {
    padding-block: 12px;
    border-block-end: 1px solid var(--uiLine);

    &:first-child { padding-block-start: 0; }
  }

  h4 {
    margin: 0 0 6px;
    color: var(--uiInk);
    font-size: 14px;
    font-weight: 600;
  }

  p { margin: 2px 0; }

  ul {
    margin: 2px 0;
    padding-inline-start: 18px;
  }

  .kv {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
  }

  .muted { color: var(--uiMuted); }

  .mono {
    font-family: var(--uiMono);
    font-size: 12px;
  }

  .promptLabel {
    color: var(--uiMuted);
    font-size: 12px;
    transition: color var(--uiBase);

    &.warn { color: var(--uiWarn); }
  }

  .promptBox {
    max-height: 220px;
    overflow: auto;
    margin: 6px 0 2px;
    padding: 8px 10px;
    border-radius: var(--ui-radius);
    background: var(--el-fill-color-light);
    font-family: var(--uiMono);
    font-size: 12px;
    line-height: 1.6;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .foldHead {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    margin-inline-start: -6px;
    padding: 0 8px 0 4px;
    border: 0;
    border-radius: var(--uiRadiusPill);
    background: transparent;
    color: var(--uiMuted);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    transition: background-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

    svg {
      flex: none;
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
      transition: transform var(--uiBase) var(--uiEase);
    }

    &:hover {
      background: var(--el-fill-color-light);
      color: var(--uiInk);
    }

    &:active { transform: scale(0.97); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }
    &.open svg { transform: rotate(90deg); }
  }

  .sources { padding-block-start: 8px; }

  .thumbs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    figure {
      width: 128px;
      margin: 0;
      color: var(--uiMuted);
      font-size: 12px;
      overflow-wrap: anywhere;
    }

    figcaption { margin-block-start: 4px; }

    img,
    video {
      display: block;
      width: 128px;
      height: 128px;
      border-radius: var(--ui-radius);
      background: var(--el-fill-color-light);
      object-fit: contain;
      animation: provThumbIn var(--uiSlow) var(--uiEase);
    }

    audio { width: 128px; }

    .missingFile {
      display: grid;
      place-items: center;
      width: 128px;
      height: 64px;
      border-radius: var(--ui-radius);
      background: var(--el-fill-color-lighter);
      color: var(--uiFaint);
    }
  }

  .up {
    margin-block-end: 8px;

    .upHead {
      display: inline-flex;
      align-items: baseline;
      gap: 8px;
      min-height: 28px;
      margin-inline-start: -6px;
      padding: 4px 8px 4px 6px;
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--uiInk);
      font: inherit;
      font-weight: 550;
      text-align: start;
      cursor: pointer;
      transition: background-color var(--uiFast), color var(--uiFast);

      &:hover { background: var(--el-fill-color-light); }
      &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }
    }

    .stageTag {
      color: var(--uiMuted);
      font-size: 12px;
      font-weight: 550;
    }

    .why {
      margin-inline: 4px;
      color: var(--uiMuted);
      font-size: 12px;
      font-weight: 550;
    }
  }

  .reviewRow {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    padding-block: 2px;

    > div { flex-basis: 100%; }
  }

  .missing li { color: var(--uiWarn); }
}

@keyframes provThumbIn {
  from { opacity: 0; filter: blur(4px); }
}

.filmList audio {
  display: block;
  height: 28px;
  margin-block-start: 4px;
}

</style>
