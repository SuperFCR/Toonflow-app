<template>
  <el-dialog
    v-model="visible"
    :title="title"
    width="560px"
    appendToBody
    :closeOnClickModal="false"
    :beforeClose="beforeClose"
    class="c2dSpendConfirm"
    @closed="onClosed">
    <div class="spendBody" @pointerdown.stop @mousedown.stop @wheel.stop>
      <p v-for="(line, i) in lines" :key="`l${i}`" class="lead">{{ line }}</p>
      <uiFold :open="Boolean(notice)"><div class="tint warn">{{ notice }}</div></uiFold>
      <div v-for="line in warningLines" :key="line" class="tint warn">{{ line }}</div>
      <div class="sheet">
        <transition name="uiSwap" mode="out-in" @beforeLeave="keepHeight" @enter="growHeight">
          <div v-if="loading" key="loading" class="waiting">
            <uiStateIcon state="running" /><span class="uiShimmer">正在估算费用（不花钱）…</span>
          </div>
          <div v-else-if="loadError && !fallbackLabel" key="error" class="stack">
            <div class="dangerText">费用暂时估不出来，先不能开始{{ hasChinese(loadError) ? `：${loadError}` : "，请稍后再试。" }}</div>
            <details v-if="!hasChinese(loadError)" class="techDetail">
              <summary>技术详情</summary>
              <div class="mutedText">{{ loadError }}</div>
            </details>
          </div>
          <div v-else-if="estimate" :key="estimateRes?.estimateToken" class="stack">
            <template v-if="ownStep">
              <div class="costRow">
                <strong class="amount">{{ ownStep.price }}</strong>
                <span class="mutedText extra">这次批准：{{ ownStep.label }}</span>
              </div>
              <div class="mutedText">后面全部做完：{{ formatCost(estimate.total) }}{{ ownStep.next ? `。${ownStep.next}` : "" }}</div>
            </template>
            <div v-else class="costRow">
              <strong class="amount">{{ amountParts[0] }}</strong>
              <uiPill :text="costClassLabel(estimate.costClass)" :tone="classTone" />
              <span v-if="amountParts[1]" class="mutedText extra">{{ amountParts[1] }}</span>
              <span v-if="estimate.total.approximate" class="mutedText">（近似估算）</span>
            </div>
            <div v-if="estimate.dirtyVideoCalls?.length && !ownStep" class="tint warn" role="alert">
              <strong>{{ impactMessage }}</strong>
              <div>{{ dirtyVideoLabels(estimate.dirtyVideoCalls) }}</div>
            </div>
            <div v-for="(blocker, i) in estimate.blockers ?? []" :key="`b${i}`" class="tint bad" :title="blocker.code">
              不能开始{{ blocker.call_id ? `（${dirtyVideoLabels([blocker.call_id])}）` : "" }}：{{ blockerText(blocker) }}
            </div>
            <ul v-if="estimate.notes_zh?.length" class="noteList">
              <li v-for="(line, i) in estimate.notes_zh" :key="`n${i}`">{{ line }}</li>
            </ul>
            <label v-if="asksBudget" class="budgetRow">
              <span>本次最多花 $</span>
              <el-input-number v-model="budgetUsd" :controls="false" :min="0.01" size="small" :placeholder="maxUnknown ? '必填' : '按估价上限'" />
              <span class="mutedText">到这个数就停（按步骤检查，可能略超；订阅和未知费用不计）</span>
            </label>
            <div class="detail">
              <button type="button" class="detailToggle" :class="{ open: detailOpen }" :aria-expanded="detailOpen" @click="detailOpen = !detailOpen">
                {{ detailOpen ? "收起明细" : "展开明细" }}<IconChevronDown :size="14" stroke="1.75" aria-hidden="true" />
              </button>
              <uiFold :open="detailOpen">
                <p v-if="ownStep && estimate.dirtyVideoCalls?.length" class="mutedText">{{ impactMessage }}{{ dirtyVideoLabels(estimate.dirtyVideoCalls) }}</p>
                <table v-if="estimate.stages?.length" class="stageTable">
                  <tbody>
                    <tr v-for="stage in estimate.stages" :key="stage.stage" :class="{ idle: !stage.will_run }">
                      <td>{{ stage.title_zh }}</td>
                      <td>{{ stage.reason_zh || (stage.will_run ? "要做" : "已是最新") }}</td>
                      <td class="num">{{ stage.will_run ? formatStageCost(stage) : "不用重做" }}</td>
                    </tr>
                  </tbody>
                </table>
                <ul v-if="parts.length" class="noteList">
                  <li v-for="(part, i) in parts" :key="`p${i}`">
                    {{ part.what_zh }}<template v-if="part.count"> × {{ part.count.min === part.count.max ? part.count.min : `${part.count.min}–${part.count.max}` }}</template>：{{ partCost(part) }}<span v-if="part.approximate">（近似）</span>
                  </li>
                </ul>
                <div class="mutedText">{{ formatEstimateSpent(estimate.spent) }} · {{ formatBudget(estimate.budget) }}</div>
              </uiFold>
            </div>
          </div>
          <div v-else-if="fallbackLabel" key="fallback" class="stack">
            <strong class="fallback">{{ fallbackLabel }}</strong>
            <div v-if="loadError" class="mutedText">（费用没估出来{{ hasChinese(loadError) ? `：${loadError}` : "" }}）</div>
          </div>
        </transition>
      </div>
      <uiFold :open="Boolean(busy && progressText)">
        <div class="waiting progress" role="status">
          <uiStateIcon state="running" /><span class="uiShimmer">{{ progressText }}</span><span class="waited">（已等 {{ waitedText }}）</span>
        </div>
      </uiFold>
    </div>
    <template #footer>
      <div class="spendFooter">
        <span v-if="!loading && (estimate || fallbackLabel)" class="footerEstimate">{{ ownStep ? "这次批准" : "预计" }}：{{ amountSummary }}</span>
        <div class="footerBtns">
          <transition name="uiSwap" mode="out-in">
            <el-button v-if="busy && progressText" key="hide" round @click="hideWhileBusy">后台运行</el-button>
            <el-button v-else key="cancel" round :disabled="busy" @click="cancel">取消</el-button>
          </transition>
          <el-button class="uiInkButton" :loading="busy" :disabled="!canConfirm" @click="confirm">{{ confirmText }}</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef } from "vue";
import { ElButton, ElDialog, ElInputNumber } from "element-plus";
import { IconChevronDown } from "@tabler/icons-vue";
import {
  costClassLabel,
  estimateChangedOf,
  formatBudget,
  formatCost,
  formatEstimateSpent,
  formatStageCost,
  getC2dEstimate,
  type C2dEstimate,
  type C2dEstimatePart,
  type C2dEstimateRequest,
  type C2dEstimateResponse,
  type C2dBlocker,
  type CardSourceChange,
} from "../c2dCost";
import { dirtyVideoLabels, hasChinese } from "../c2dLabels";
import { c2dLang } from "../c2dLang";
import { c2dPost } from "../c2dClient";
import uiFold from "./uiFold.vue";
import uiPill from "./uiPill.vue";
import uiStateIcon from "./uiStateIcon.vue";

// D7 A3: the one confirm for anything that may cost money or call an LLM. The estimate comes first; the confirm
// button carries the amount; there is no "don't ask again". Use through the exposed `run`:
//   const spend = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spend");
//   const out = await spend.value!.run({ title, actionLabel, request, exec: token => c2dPost(..., { confirmSpend: true, estimateToken: token }) });
// A 409 estimate_changed from `exec` shows the new estimate and asks again; other errors close the dialog and are thrown.

export type SpendConfirmOptions<T> = {
  title: string;
  /** What the button does, e.g. 「重新生成这张图」: the button reads 「确认重新生成这张图（约 $0.04）」. */
  actionLabel: string;
  /** Estimate to fetch first (C1), or `estimate` when the caller already has one. */
  request?: C2dEstimateRequest;
  estimate?: C2dEstimateResponse;
  /** Shown when no estimate can be had (LLM-only actions, e.g. 「调用大模型，费用未知」); then confirming is allowed. */
  fallbackLabel?: string;
  lines?: string[];
  /** What the user should not miss, tinted above the price (next to the estimate's own warnings). */
  warnings?: string[];
  /** The approved step's own price, shown first; the estimate then is what the rest of the film costs. */
  ownStep?: { label: string; price: string; next?: string };
  /** Offers 「本次最多花」 for this run: the number remembered for the project, or null. */
  budgetUsd?: number | null;
  /**
   * Shown while `exec` runs (e.g. 「正在出图，一般 1 到 3 分钟，可以先去看别的卡」), with the time waited so far. With it
   * the window may be closed while waiting: the request goes on and its answer still comes back to the caller.
   */
  progressText?: string;
  /** `maxBudgetUsd`: the field's number, null when it was left empty, undefined when it was not offered. */
  exec: (estimateToken: string | null, maxBudgetUsd?: number | null) => Promise<T>;
  signal?: AbortSignal;
};
export type SpendConfirmOutcome<T> = { ok: true; result: T } | { ok: false };

const visible = ref(false);
const title = ref("");
const actionLabel = ref("");
const lines = ref<string[]>([]);
const warnings = ref<string[]>([]);
const ownStep = shallowRef<SpendConfirmOptions<unknown>["ownStep"]>();
const offersBudget = ref(false);
const budgetUsd = ref<number | null>(null);
const fallbackLabel = ref("");
const estimateRes = shallowRef<C2dEstimateResponse | null>(null);
const loading = ref(false);
const loadError = ref("");
const notice = ref("");
const busy = ref(false);
const detailOpen = ref(false);
const progressText = ref("");
const waitedSec = ref(0);
let waitTimer: ReturnType<typeof setInterval> | null = null;
let settle: ((value: "confirm" | "cancel") => void) | null = null;
// Each run owns the window; an older request that ends late leaves a newer run's window alone.
let runSeq = 0;

const waitedText = computed(() => (waitedSec.value < 60
  ? `${waitedSec.value} 秒`
  : `${Math.floor(waitedSec.value / 60)} 分 ${waitedSec.value % 60} 秒`));

function startWaitClock() {
  stopWaitClock();
  waitedSec.value = 0;
  const started = Date.now();
  waitTimer = setInterval(() => {
    waitedSec.value = Math.floor((Date.now() - started) / 1000);
  }, 1000);
}

function stopWaitClock() {
  if (waitTimer) clearInterval(waitTimer);
  waitTimer = null;
}

onScopeDispose(() => {
  runSeq++;
  finish("cancel");
  stopWaitClock();
});

const estimate = computed<C2dEstimate | null>(() => estimateRes.value?.estimate ?? null);
const warningLines = computed(() => [...warnings.value, ...(estimate.value?.warnings_zh ?? [])]);
const asksBudget = computed(() => offersBudget.value && estimate.value?.costClass !== "free");
// Without a known maximum the estimate caps nothing, so the run needs the user's own number.
const maxUnknown = computed(() => !estimate.value?.total.max_usd);
const impactMessage = computed(() => {
  const en = c2dLang.value === "en";
  if (estimate.value?.kind === "saveScript") return en
    ? "Saving the script is free. Rerunning it will invalidate these filmed segments and require reshoots."
    : "保存剧本免费。按新剧本重跑时，以下已拍片段将过期，需要重拍。";
  return en
    ? "These filmed segments will be marked for reshooting. Reshoots may incur additional costs."
    : "以下已拍片段将标为待重拍，后续重拍可能产生费用。";
});
const parts = computed(() => (estimate.value?.stages ?? []).filter(stage => stage.will_run).flatMap(stage => stage.parts ?? []));
const classTone = computed(() => ({ free: "ok", llm: "plain", paid: "warn" } as const)[estimate.value?.costClass ?? "paid"] ?? "warn");
// The first clause is the figure; what stays unknown follows it in small print.
const amountParts = computed(() => {
  const text = formatCost(estimate.value?.total);
  const cut = text.indexOf("，");
  return cut < 0 ? [text] : [text.slice(0, cut), text.slice(cut + 1)];
});

// The sheet's height follows its new content instead of jumping.
let sheetHeight = 0;
function keepHeight(el: Element) {
  sheetHeight = (el.parentElement as HTMLElement).offsetHeight;
}
function growHeight(el: Element) {
  const sheet = el.parentElement as HTMLElement;
  if (!sheetHeight || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  sheet.animate([{ height: `${sheetHeight}px` }, { height: `${sheet.offsetHeight}px` }], { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
}

const canConfirm = computed(() => {
  if (busy.value || loading.value) return false;
  if (estimate.value) return !(estimate.value.blockers?.length) && !(asksBudget.value && maxUnknown.value && !budgetUsd.value);
  return Boolean(fallbackLabel.value);
});
const amountSummary = computed(() => ownStep.value?.price ?? (estimate.value ? formatCost(estimate.value.total, { short: true }) : fallbackLabel.value || "费用未知"));
const confirmText = computed(() => c2dLang.value === "en" && !hasChinese(actionLabel.value) ? `Confirm ${actionLabel.value}` : `确认${actionLabel.value}`);

// Reasons for blockers that come without a Chinese message; the code itself stays in the row's title.
const BLOCKER_TEXT: Record<string, string> = {
  quota_exhausted: "这一段的生成次数已经用完",
  budget_exceeded: "会超出项目预算",
  busy: "项目上还有任务在跑，请等它结束",
  project_busy: "项目上还有任务在跑，请等它结束",
  project_running: "项目正在运行，停下后才能开始",
  run_state_mismatch: "项目状态刚变了，请关掉这个窗口重新打开",
};

function blockerText(blocker: C2dBlocker) {
  return blocker.message_zh || BLOCKER_TEXT[blocker.code] || "原因没有记录，请联系技术支持";
}

function partCost(part: C2dEstimatePart) {
  if (part.unknown) return part.subscription ? formatCost({ min_usd: null, max_usd: null, subscription: part.subscription }) : "未知";
  return formatCost({ min_usd: part.min_usd, max_usd: part.max_usd, unknown_parts: 0 });
}

function waitChoice() {
  return new Promise<"confirm" | "cancel">((resolve) => {
    settle = resolve;
  });
}

function finish(choice: "confirm" | "cancel") {
  const resolve = settle;
  settle = null;
  resolve?.(choice);
}

function confirm() {
  if (canConfirm.value) finish("confirm");
}

function cancel() {
  visible.value = false;
  finish("cancel");
}

// While the action is being submitted the dialog stays: its answer (or a changed estimate) comes back here. With a
// progress text it may be closed meanwhile (hideWhileBusy); a changed estimate opens it again.
function beforeClose(done: () => void) {
  if (!busy.value || progressText.value) done();
}

function hideWhileBusy() {
  visible.value = false;
}

function onClosed() {
  if (!visible.value) finish("cancel");
}

function showEstimate(response: C2dEstimateResponse | null) {
  estimateRes.value = response;
  if (response && maxUnknown.value) budgetUsd.value ??= 15;
}

async function loadEstimate(seq: number, request: C2dEstimateRequest, signal?: AbortSignal) {
  loading.value = true;
  loadError.value = "";
  try {
    const response = await getC2dEstimate(request, signal);
    if (seq === runSeq) showEstimate(response);
  } catch (err) {
    if (seq !== runSeq) return;
    estimateRes.value = null;
    loadError.value = err instanceof Error ? err.message : String(err);
  } finally {
    if (seq === runSeq) loading.value = false;
  }
}

async function run<T>(options: SpendConfirmOptions<T>): Promise<SpendConfirmOutcome<T>> {
  if (options.signal?.aborted) return { ok: false };
  finish("cancel");
  const seq = ++runSeq;
  stopWaitClock();
  title.value = options.title;
  actionLabel.value = options.actionLabel;
  lines.value = options.lines ?? [];
  warnings.value = options.warnings ?? [];
  ownStep.value = options.ownStep;
  offersBudget.value = options.budgetUsd !== undefined;
  budgetUsd.value = options.budgetUsd ?? null;
  fallbackLabel.value = options.fallbackLabel ?? "";
  progressText.value = options.progressText ?? "";
  notice.value = "";
  detailOpen.value = false;
  busy.value = false;
  loading.value = false;
  showEstimate(options.estimate ?? null);
  loadError.value = "";
  visible.value = true;
  const onAbort = () => { if (seq === runSeq) cancel(); };
  options.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    if (!options.estimate && options.request) await loadEstimate(seq, options.request, options.signal);
    for (;;) {
      if (options.signal?.aborted || seq !== runSeq || !visible.value) return { ok: false };
      const choice = await waitChoice();
      if (choice !== "confirm" || options.signal?.aborted || seq !== runSeq) return { ok: false };
      busy.value = true;
      startWaitClock();
      try {
        const result = await options.exec(estimateRes.value?.estimateToken ?? null, asksBudget.value ? budgetUsd.value : undefined);
        if (seq === runSeq) visible.value = false;
        return { ok: true, result };
      } catch (err) {
        const fresh = estimateChangedOf(err);
        if (!fresh || seq !== runSeq) {
          if (seq === runSeq) visible.value = false;
          throw err;
        }
        showEstimate(fresh);
        notice.value = "估价刚变了，下面是重新估的金额，请再确认一次（还没有开始，也没有花钱）。";
        visible.value = true;
      } finally {
        if (seq === runSeq) {
          busy.value = false;
          stopWaitClock();
        }
      }
    }
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
  }
}

type SourceChange =
  | { projectId: string; scriptText: string; title?: string }
  | ({ projectId: string; cardId: string } & CardSourceChange);

// Source writes are silent only when the estimate proves they are free and leave filmed segments intact.
async function runChange<T>(change: SourceChange, stillCurrent: () => boolean, signal?: AbortSignal): Promise<SpendConfirmOutcome<T>> {
  if (visible.value || busy.value || !stillCurrent()) return { ok: false };
  const seq = ++runSeq;
  const { projectId } = change;
  const request: C2dEstimateRequest = "scriptText" in change
    ? { projectId, kind: "saveScript", params: { scriptText: change.scriptText } }
    : { projectId, kind: "cardOp", params: { cardId: change.cardId, op: change.op } };
  const res = await getC2dEstimate(request, signal);
  if (seq !== runSeq || signal?.aborted || !stillCurrent()) return { ok: false };
  const exec = (estimateToken: string | null) => {
    if (!stillCurrent()) throw new Error(c2dLang.value === "en" ? "Project or card changed." : "项目或卡片已变化，请重新确认。");
    const approval = estimateToken && request.kind === "cardOp" ? { confirmSpend: true, estimateToken } : {};
    return c2dPost<T>(request.kind, { ...change, ...approval }, signal);
  };
  const { costClass, dirtyVideoCalls, blockers } = res.estimate;
  if (costClass === "free" && !dirtyVideoCalls?.length && !blockers?.length) {
    return { ok: true, result: await exec(null) };
  }
  const en = c2dLang.value === "en";
  const actionLabel = "scriptText" in change ? (en ? "save script" : "保存剧本")
    : change.op === "revert_version" ? (en ? "switch version" : "切换版本") : (en ? "replace asset" : "替换素材");
  return run({ title: en ? "Review changes" : "确认修改影响", actionLabel, estimate: res, exec, signal });
}

defineExpose({ run, runChange });
</script>

<style lang="scss" scoped>
// 外壳里依次是：说明（外壳上）、估价内卡（金额、影响、明细）、等待进度；底部只有一个墨色主按钮。
.spendBody {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  line-height: 20px;
  color: var(--el-text-color-regular);

  .lead {
    margin: 0;
    padding-inline: 10px;
  }

  // 提示条只用一层色调底，不再加边框。
  .tint {
    --tintTone: var(--uiLive);

    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 12px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--tintTone) 9%, transparent);
    color: var(--uiInk);
    overflow-wrap: anywhere;

    strong { font-weight: 550; }
    div { color: var(--uiMuted); }

    &.warn { --tintTone: var(--uiWarn); }
    &.bad { --tintTone: var(--uiBad); }
  }

  // 高度动画按外框计算，内容在动画期间不外溢。
  .sheet {
    box-sizing: border-box;
    overflow: hidden;
    padding: 16px;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusCard);
    background: var(--uiCard);
    box-shadow: var(--uiShadow);
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .waiting {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    color: var(--uiMuted);

    &.progress {
      min-height: 0;
      padding: 4px 10px;
    }

    .waited {
      font-family: var(--uiMono);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--uiFaint);
    }
  }

  // 金额是整张卡的主角：大号等宽数字；类别标签与未知部分退到旁边。
  .costRow {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;

    .amount {
      font-family: var(--uiMono);
      font-size: 26px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: 32px;
      letter-spacing: -0.01em;
      color: var(--uiInk);
    }

    .uiPill { align-self: center; }
  }

  .fallback {
    font-size: 18px;
    font-weight: 600;
    line-height: 26px;
    color: var(--uiInk);
  }

  .budgetRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    color: var(--uiInk);

    .el-input-number { width: 96px; }
  }

  .detail {
    display: flex;
    flex-direction: column;
    padding-block-start: 10px;
    border-block-start: 1px solid var(--uiLine);
  }

  .detailToggle {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 4px;
    min-height: 28px;
    margin-inline-start: -8px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--ui-radius);
    background: none;
    color: var(--uiMuted);
    font: inherit;
    font-size: 12px;
    font-weight: 550;
    cursor: pointer;
    transition: background-color var(--uiFast), color var(--uiFast);

    svg { transition: transform var(--uiBase) var(--uiEase); }

    &:hover { background: var(--el-fill-color-light); color: var(--uiInk); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
    &.open svg { transform: rotate(180deg); }
  }

  // 明细不画格子：行之间一条细线，金额列右对齐等宽。
  .stageTable {
    width: 100%;
    margin-block-start: 4px;
    border-collapse: collapse;
    font-size: 12px;
    line-height: 18px;

    td {
      padding: 6px 0;
      padding-inline-end: 12px;
      border-block-end: 1px solid var(--uiLine);
      vertical-align: top;

      &:first-child { font-weight: 550; color: var(--uiInk); white-space: nowrap; }
      &:nth-child(2) { color: var(--uiMuted); }
    }

    tr:last-child td { border-block-end: 0; }

    .num {
      padding-inline-end: 0;
      font-family: var(--uiMono);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      text-align: end;
      color: var(--uiInk);
    }

    .idle td,
    .idle .num { color: var(--uiFaint); font-weight: 400; }
  }

  .noteList {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding-inline-start: 16px;
    font-size: 12px;
    line-height: 18px;
    color: var(--uiMuted);

    li::marker { color: var(--uiFaint); }
  }

  .detail .noteList,
  .detail p { margin-block: 8px; }

  .mutedText {
    font-size: 12px;
    line-height: 18px;
    color: var(--uiMuted);
  }

  .extra { align-self: center; }

  .techDetail summary {
    cursor: pointer;
    color: var(--uiMuted);
    font-size: 12px;
  }

  .dangerText { color: var(--uiBad); }
}
</style>

<style lang="scss">
// 对话框是外壳：浅一档的底色、外圆角与内卡同心，标题和底栏都落在外壳上。
.c2dSpendConfirm.el-dialog {
  --el-dialog-bg-color: var(--uiShell);
  --el-dialog-border-radius: var(--uiRadiusShell);
  --el-dialog-padding-primary: 8px;
  --el-dialog-box-shadow: var(--uiShadowFloat);

  max-width: calc(100vw - 24px);
  border: 1px solid var(--uiLine);

  .el-dialog__header {
    padding-block: 8px 10px;
    padding-inline: 10px 48px;
  }

  .el-dialog__headerbtn { width: 40px; height: 40px; }
  .el-dialog__title { font-size: 14px; font-weight: 600; line-height: 20px; color: var(--uiInk); }

  .spendFooter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
    padding-inline-start: 10px;

    .footerEstimate {
      font-family: var(--uiMono);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      line-height: 18px;
      text-align: start;
      color: var(--uiMuted);
    }

    .footerBtns {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-inline-start: auto;

      .el-button + .el-button { margin-inline-start: 0; }
    }
  }
}
</style>
