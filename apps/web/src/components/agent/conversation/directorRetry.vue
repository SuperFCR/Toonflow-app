<template>
  <div class="directorRetry">
    <strong>{{ cards.length }} 张图 · {{ models }}</strong>
    <div>{{ cards.map(c => c.title.split(" · ")[0]).join("、") }}</div>
    <p v-if="director.retrying" role="status">{{ director.retrying }}</p>
    <p v-else-if="error" role="alert">{{ error }}</p>
    <template v-else-if="quotes.length">
      <strong class="price">{{ price }}</strong>
      <p v-if="dirtyVideos" role="alert">以下已拍视频将标为待重拍，后续重拍可能产生费用。{{ dirtyVideos }}</p>
      <small>每张包含 1–2 次出图尝试，审图费用另计。只重试这些图，不启动视频制作。</small>
      <p v-if="readOnly">项目仍在运行，解除只读后请再确认。不会自动扣费。</p>
    </template>
    <p v-else>正在获取图片估价…</p>
    <div v-if="!director.retrying" class="actions">
      <el-button v-if="error" size="small" @click="revision++">重新估价</el-button>
      <el-button v-else-if="quotes.length && !readOnly" type="primary" size="small" @click="confirm">确认费用并重试 {{ cards.length }} 张</el-button>
      <el-button size="small" @click="director.send(translate('暂不重试'), 'defer')">暂不重试</el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { t, translate } from "@code2verse/i18n/vue";
import { c2dErrorText, c2dPost, emitC2dRefresh } from "@code2verse/node-shared/c2dClient";
import { formatCost, getC2dEstimate, type C2dEstimateResponse } from "@code2verse/node-shared/c2dCost";
import { dirtyVideoLabels } from "@code2verse/node-shared/c2dLabels";
import { useStudioRunStore } from "@/stores/studioRun";
import { readDirectorThread, type RetryImage, type RetryQuote } from "@/stores/directorThread";
import { previewQuotes, retryImages, type ImageResult } from "./retryImages";

const props = defineProps<{ cards: RetryImage[]; signedQuotes?: RetryQuote[] }>();
const emit = defineEmits<{ resized: [] }>();
const run = useStudioRunStore();
const director = run.director;
const projectId = run.activeProjectId;
const turnId = director.data?.turnId;
const readOnly = computed(() => run.projectReadOnly || run.runSummary?.state === "running");
const models = computed(() => [...new Set(props.cards.map(c => c.model).filter(Boolean))].join(" / "));
const revision = ref(0);
const quotes = shallowRef<C2dEstimateResponse[]>([]);
const error = ref("");
const dirtyVideos = computed(() => dirtyVideoLabels(quotes.value.flatMap(q => q.estimate.dirtyVideoCalls ?? [])));
const price = computed(() => {
  const totals = quotes.value.map(q => q.estimate.total);
  return formatCost({
    min_usd: totals.reduce((n, row) => n + (row.min_usd ?? 0), 0),
    max_usd: totals.reduce((n, row) => n + (row.max_usd ?? 0), 0),
    unknown_parts: totals.reduce((n, row) => n + row.unknown_parts, 0),
  });
});

function usableQuote(q: C2dEstimateResponse) {
  return typeof q?.estimateToken === "string" && q.estimateToken.trim().length > 0 &&
    !q.estimate?.blockers?.length && Number.isFinite(q.estimate?.total?.max_usd);
}

function params(card: RetryImage) {
  return { cardId: card.id, op: "generate_one" };
}

async function quote(card: RetryImage, signal?: AbortSignal) {
  const q = await getC2dEstimate({ projectId, kind: "cardOp", params: params(card) }, signal);
  const blocker = q.estimate.blockers?.[0];
  if (blocker) throw new Error(blocker.message_zh || translate("当前无法重试图片。"));
  if (!usableQuote(q)) throw new Error(translate("无法确定图片价格，暂不重试。"));
  return q;
}

watch([quotes, error], () => emit("resized"), { flush: "post" });
watch([() => props.cards.map(card => [card.id, card.model, card.version].join("/")).join("|"), readOnly, revision], async (_, previous, cleanup) => {
  if (director.retrying) return;
  const signed = props.signedQuotes;
  if (!previous.length && !readOnly.value && !revision.value && Array.isArray(signed) && signed.length === props.cards.length &&
    signed.every((row, index) => row?.id === props.cards[index]?.id && usableQuote(row.quote))) {
    quotes.value = signed.map(row => row.quote);
    return;
  }
  const controller = new AbortController();
  cleanup(() => controller.abort());
  quotes.value = [];
  error.value = "";
  try {
    const rows = await previewQuotes(props.cards, quote, controller.signal);
    if (!controller.signal.aborted) quotes.value = rows;
  } catch (err) {
    if (controller.signal.aborted) return;
    controller.abort();
    error.value = c2dErrorText(err, translate("估价失败，请稍后再试。"));
  }
}, { immediate: true });

let mounted = true;
onBeforeUnmount(() => { mounted = false; });
async function confirm() {
  if (director.retrying || readOnly.value || quotes.value.length !== props.cards.length) return;
  const cards = props.cards;
  const agreed = quotes.value;
  const approvalId = run.pendingApproval?.approval_id;
  const changed = translate("项目、提案、价格或受影响的已拍片段发生变化，已停止后续重试。请重新确认。");
  const progress = { done: 0, failedCards: [] as string[] };
  function ensureCurrent() {
    if (!mounted || readOnly.value || run.activeProjectId !== projectId || director.data?.turnId !== turnId ||
      run.pendingApproval?.approval_id !== approvalId) throw new Error(changed);
  }
  director.retryResult = "";
  try {
    await retryImages(cards, agreed, {
      progress, changed,
      async prepare(card, index) {
        ensureCurrent();
        director.retrying = t`正在重试 ${index + 1}/${cards.length} · ${card.title}`;
        const live = await readDirectorThread(projectId);
        if (!live.enabled || live.turnId !== turnId || live.action?.kind !== "retry" ||
          !live.action.cards.some(c => c.id === card.id && c.model === card.model && c.version === card.version)) throw new Error(changed);
        return quote(card);
      },
      async generate(card, estimateToken) {
        ensureCurrent();
        return c2dPost<ImageResult>("cardOp", { projectId, ...params(card), confirmSpend: true, estimateToken });
      },
    });
  } catch (err) {
    if (mounted) error.value = c2dErrorText(err, translate("重试中断，请核对画布后再决定是否继续。"));
  } finally {
    const { done, failedCards } = progress;
    if (mounted) director.retryResult = t`成功 ${done} 张，未过审 ${failedCards.length} 张。` +
      (failedCards.length ? t`未过审的图片为 ${failedCards.join("、")}。` : "");
    emitC2dRefresh(projectId);
    if (run.activeProjectId === projectId && director.data?.turnId === turnId) {
      director.retrying = "";
      void director.refresh();
    }
  }
}
</script>

<style scoped lang="scss">
.directorRetry {
  padding: 12px;
  background: var(--el-fill-color-lighter);
  border-radius: 10px;
  overflow-wrap: anywhere;
  small, strong { display: block; margin: 4px 0; }
  .actions { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 8px; }
  .actions .el-button { margin: 0; }
  .price { color: var(--el-color-primary); font-size: 14px; }
  small { color: var(--el-text-color-secondary); }
  p { margin: 6px 0 0; color: var(--el-color-warning); }
}
</style>
