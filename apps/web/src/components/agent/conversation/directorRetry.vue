<template>
  <div class="directorRetry">
    <strong>{{ cards.length }} 张图 · {{ models }}</strong>
    <div>{{ cards.map(c => c.title.split(" · ")[0]).join("、") }}</div>
    <p v-if="director.retrying" role="status">{{ director.retrying }}</p>
    <p v-else-if="error" role="alert">{{ error }}</p>
    <template v-else-if="quotes.length">
      <strong class="price">{{ price }}</strong>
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
import { useStudioRunStore } from "@/stores/studioRun";
import { readDirectorThread, type RetryImage } from "@/stores/directorThread";

const props = defineProps<{ cards: RetryImage[] }>();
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
const price = computed(() => {
  const totals = quotes.value.map(q => q.estimate.total);
  return formatCost({
    min_usd: totals.reduce((n, row) => n + (row.min_usd ?? 0), 0),
    max_usd: totals.reduce((n, row) => n + (row.max_usd ?? 0), 0),
    unknown_parts: totals.reduce((n, row) => n + row.unknown_parts, 0),
  });
});

function params(card: RetryImage) {
  return { cardId: card.id, op: "generate_one" };
}

async function quote(card: RetryImage, signal?: AbortSignal) {
  const q = await getC2dEstimate({ projectId, kind: "cardOp", params: params(card) }, signal);
  const blocker = q.estimate.blockers?.[0];
  if (blocker) throw new Error(blocker.message_zh || translate("当前无法重试图片。"));
  if (!q.estimateToken || q.estimate.total.max_usd == null) throw new Error(translate("无法确定图片价格，暂不重试。"));
  return q;
}

watch([quotes, error], () => emit("resized"), { flush: "post" });
watch([() => JSON.stringify(props.cards), readOnly, revision], async (_, __, cleanup) => {
  if (director.retrying) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  quotes.value = [];
  error.value = "";
  try {
    const rows = [];
    for (const card of props.cards) rows.push(await quote(card, controller.signal));
    if (!controller.signal.aborted) quotes.value = rows;
  } catch (err) {
    if (!controller.signal.aborted) error.value = c2dErrorText(err, translate("估价失败，请稍后再试。"));
  }
}, { immediate: true });

let mounted = true;
onBeforeUnmount(() => { mounted = false; });
async function confirm() {
  if (director.retrying || readOnly.value || quotes.value.length !== props.cards.length) return;
  const cards = props.cards;
  const agreed = quotes.value;
  const changed = translate("项目、提案或价格发生变化，已停止后续重试。请重新确认。");
  let done = 0;
  director.retryResult = "";
  try {
    for (const card of cards) {
      if (!mounted || readOnly.value || run.activeProjectId !== projectId) throw new Error(changed);
      director.retrying = t`正在重试 ${done + 1}/${cards.length} · ${card.title}`;
      const live = await readDirectorThread(projectId);
      if (!live.enabled || live.turnId !== turnId || live.action?.kind !== "retry" ||
        !live.action.cards.some(c => c.id === card.id)) throw new Error(changed);
      // Each successful image changes the project fingerprint. Reprice the next one against the agreed breakdown.
      const fresh = await quote(card);
      const original = agreed[done]!;
      if (!mounted || readOnly.value || run.activeProjectId !== projectId || (!done && fresh.estimateToken !== original.estimateToken)
        || JSON.stringify(fresh.estimate.stages) !== JSON.stringify(original.estimate.stages)
        || JSON.stringify(fresh.estimate.total) !== JSON.stringify(original.estimate.total)) throw new Error(changed);
      const result = await c2dPost<{ ok: boolean; circuitBroken: boolean; card: { status: string } }>("cardOp", {
        projectId, ...params(card), confirmSpend: true, estimateToken: fresh.estimateToken,
      });
      if (!result.ok || result.circuitBroken || result.card.status !== "ready") {
        throw new Error(t`${card.title} 这次没有通过。已暂停，要继续尝试吗？`);
      }
      done++;
    }
    if (mounted) director.retryResult = t`已完成 ${done} 张图片，画布已更新。`;
  } catch (err) {
    if (mounted) error.value = t`已完成 ${done} 张。` + c2dErrorText(err, translate("重试中断，请核对画布后再决定是否继续。"));
  } finally {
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
