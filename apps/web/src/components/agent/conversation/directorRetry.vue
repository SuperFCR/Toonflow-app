<template>
  <transition name="uiRise" appear>
    <div class="directorRetry">
      <header>
        <span class="tile" aria-hidden="true"><icon-photo-ai :size="17" :stroke-width="1.75" /></span>
        <strong>{{ cards.length }} 张图 · {{ models }}</strong>
      </header>

      <div class="sheet">
        <transition-group name="uiRow" tag="ul" class="images">
          <li v-for="image in images" :key="image.id" class="uiRow">
            <div>
              <div class="line">
                <uiStateIcon :state="image.state" />
                <span class="name" :class="{ uiShimmer: image.state === 'running' }">{{ image.name }}</span>
                <span v-if="image.detail" class="detail">{{ image.detail }}</span>
                <transition v-if="cards.length > 1" name="uiSwap" mode="out-in">
                  <span v-if="image.price" :key="image.price" class="price">{{ image.price }}</span>
                  <i v-else-if="phase === 'loading'" class="uiSkeleton" aria-hidden="true" />
                </transition>
              </div>
            </div>
          </li>
        </transition-group>

        <uiFold :open="phase === 'loading'"><p class="note"><span class="uiShimmer">正在获取图片估价…</span></p></uiFold>
        <uiFold :open="phase === 'retrying'">
          <p class="note" role="status">
            <transition name="uiSwap" mode="out-in"><span :key="director.retrying" class="uiShimmer">{{ director.retrying }}{{ stopping ? "（做完就停）" : "" }}</span></transition>
          </p>
        </uiFold>
        <uiFold :open="phase === 'error'"><p class="alert" role="alert">{{ error }}</p></uiFold>
        <uiFold :open="phase === 'ready'">
          <p v-if="dirtyVideos" class="alert" role="alert">以下已拍视频将标为待重拍，后续重拍可能产生费用。{{ dirtyVideos }}</p>
          <p class="note">每张包含 1–2 次出图尝试，审图费用另计。只重试这些图，不启动视频制作。</p>
          <uiFold :open="readOnly"><p class="note warning">项目仍在运行，解除只读后请再确认。不会自动扣费。</p></uiFold>
        </uiFold>
      </div>

      <footer>
        <transition name="uiSwap" mode="out-in">
          <strong v-if="quotes.length && phase !== 'error'" :key="price" class="total">{{ price }}</strong>
          <i v-else-if="phase === 'loading'" class="uiSkeleton" aria-hidden="true" />
        </transition>
        <transition name="uiSwap">
          <div v-if="phase !== 'retrying'" class="actions">
            <el-button size="small" round @click="director.send(translate('暂不重试'), 'defer')">暂不重试</el-button>
            <transition name="uiSwap" mode="out-in">
              <el-button v-if="phase === 'error'" key="requote" class="uiInkButton" size="small" @click="revision++">重新估价</el-button>
              <el-button v-else-if="phase === 'ready' && !readOnly" key="confirm" class="uiInkButton" size="small" @click="confirm">确认费用并重试 {{ cards.length }} 张</el-button>
            </transition>
          </div>
          <div v-else-if="cards.length > 1" class="actions">
            <el-button size="small" round :disabled="stopping" @click="stopping = true">做完这张就停</el-button>
          </div>
        </transition>
      </footer>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { IconPhotoAi } from "@tabler/icons-vue";
import { t, translate } from "@code2verse/i18n/vue";
import { c2dErrorText, c2dGet, c2dPost, emitC2dRefresh, isC2dReadOnly, type C2dRunLock } from "@code2verse/node-shared/c2dClient";
import { formatCost, getC2dEstimate, type C2dEstimateResponse } from "@code2verse/node-shared/c2dCost";
import { dirtyVideoLabels } from "@code2verse/node-shared/c2dLabels";
import uiFold from "@code2verse/node-shared/uiFold";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { useStudioRunStore } from "@/stores/studioRun";
import { readDirectorThread, type RetryImage, type RetryQuote } from "@/stores/directorThread";
import { previewQuotes, retryImages, type ImageResult } from "./retryImages";

const props = defineProps<{ cards: RetryImage[]; signedQuotes?: RetryQuote[] }>();
const run = useStudioRunStore();
const director = run.director;
const projectId = run.activeProjectId;
const turnId = director.data?.turnId;
const readOnly = computed(() => run.projectReadOnly || run.runSummary?.state === "running");
const models = computed(() => [...new Set(props.cards.map(c => c.model).filter(Boolean))].join(" / "));
const revision = ref(0);
const quotes = shallowRef<C2dEstimateResponse[]>([]);
const error = ref("");
const phase = computed(() => director.retrying ? "retrying" : error.value ? "error" : quotes.value.length ? "ready" : "loading");
/** The user ends the batch after the image now being made. */
const stopping = ref(false);
/** Each image's own state in the batch; an image with no entry has not been reached. */
const states = ref<Record<string, "running" | "ok" | "warn" | "bad">>({});
const images = computed(() => props.cards.map((card, index) => {
  const [name, ...rest] = card.title.split(" · ");
  const cost = quotes.value[index]?.estimate.total;
  return { id: card.id, name, detail: rest.join(" · "), state: states.value[card.id] ?? "idle" as const, price: cost ? formatCost(cost, { short: true }) : "" };
}));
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

watch([() => props.cards.map(card => [card.id, card.model, card.version].join("/")).join("|"), readOnly, revision], async (_, previous, cleanup) => {
  if (director.retrying) return;
  states.value = {};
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
  const approvalId = run.runSummary?.pendingApproval?.approval_id;
  const changed = translate("项目、提案、价格或受影响的已拍片段发生变化，已停止后续重试。请重新确认。");
  const progress = { done: 0, failedCards: [] as string[] };
  // The batch's own images hold the project too, so the polled read-only state says nothing here; `prepare` reads the
  // lock itself between images, and the sidecar refuses a write that meets another job.
  function ensureCurrent() {
    if (!mounted || run.activeProjectId !== projectId || director.data?.turnId !== turnId ||
      run.runSummary?.pendingApproval?.approval_id !== approvalId) throw new Error(changed);
  }
  let failures = 0;
  function settle() {
    const card = cards.find(item => states.value[item.id] === "running");
    if (!card) return;
    states.value[card.id] = progress.failedCards.length > failures ? "bad" : "ok";
    failures = progress.failedCards.length;
  }
  director.retryResult = "";
  stopping.value = false;
  states.value = {};
  try {
    await retryImages(cards, agreed, {
      progress, changed, stopped: () => stopping.value,
      async prepare(card, index) {
        settle();
        ensureCurrent();
        states.value[card.id] = "running";
        director.retrying = t`正在重试 ${index + 1}/${cards.length} · ${card.title}`;
        const { runLock } = await c2dGet<{ runLock?: C2dRunLock | null }>("jobs", { projectId });
        if (isC2dReadOnly(runLock)) throw new Error(changed);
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
    settle();
  } catch (err) {
    const open = cards.find(card => states.value[card.id] === "running");
    if (open) states.value[open.id] = "warn";
    if (mounted) error.value = c2dErrorText(err, translate("重试中断，请核对画布后再决定是否继续。"));
  } finally {
    const { done, failedCards } = progress;
    const left = cards.length - done - failedCards.length;
    if (mounted) director.retryResult = t`成功 ${done} 张，未过审 ${failedCards.length} 张。` +
      (failedCards.length ? t`未过审的图片为 ${failedCards.join("、")}。` : "") +
      (stopping.value && left ? t`按你的要求停下，还有 ${left} 张没有做。` : "");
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
  padding: 8px;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusShell);
  background: var(--uiShell);
  box-shadow: var(--uiShadow);
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;

  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 6px 12px 4px;

    .tile {
      display: grid;
      flex: none;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: var(--ui-radius-large);
      background: var(--uiInk);
      color: var(--uiOnInk);
    }

    strong { min-width: 0; font-size: 14px; font-weight: 600; color: var(--uiInk); }
  }

  .sheet {
    padding: 8px 14px 12px;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusCard);
    background: var(--uiCard);
  }

  .images {
    max-height: 320px;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .line {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 30px;

    .name { min-width: 0; font-weight: 550; }
    .name:not(.uiShimmer) { color: var(--uiInk); }

    .detail {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-size: 12px;
      color: var(--uiMuted);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .price {
      flex: none;
      margin-inline-start: auto;
      font: 12px var(--uiMono);
      font-variant-numeric: tabular-nums;
      color: var(--uiMuted);
    }

    .uiSkeleton { width: 48px; margin-inline-start: auto; }
  }

  .note {
    margin: 8px 0 0;
    font-size: 12px;
    color: var(--uiMuted);

    &.warning { color: var(--uiWarn); }
  }

  .alert {
    margin: 8px 0 0;
    padding: 9px 12px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--uiWarn) 10%, transparent);
    color: var(--uiInk);
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    min-height: 38px;
    padding: 10px 4px 4px 8px;

    .total {
      min-width: 0;
      font: 600 13px/24px var(--uiMono);
      font-variant-numeric: tabular-nums;
      color: var(--uiInk);
    }

    .uiSkeleton { width: 72px; }

    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 6px;
      margin-inline-start: auto;
    }

    .el-button { margin: 0; }
  }
}
</style>
