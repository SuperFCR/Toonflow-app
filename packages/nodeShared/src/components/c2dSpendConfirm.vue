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
      <div v-if="notice" class="warnText">{{ notice }}</div>
      <div v-if="loading" class="mutedText">正在估算费用（不花钱）…</div>
      <template v-else-if="loadError && !fallbackLabel">
        <div class="dangerText">费用暂时估不出来，先不能开始{{ hasChinese(loadError) ? `：${loadError}` : "，请稍后再试。" }}</div>
        <details v-if="!hasChinese(loadError)" class="techDetail">
          <summary>技术详情</summary>
          <div class="mutedText">{{ loadError }}</div>
        </details>
      </template>
      <template v-else-if="estimate">
        <div class="costRow">
          <el-tag size="small" :type="classTagType" effect="plain">{{ costClassLabel(estimate.costClass) }}</el-tag>
          <strong class="costText">{{ formatCost(estimate.total) }}</strong>
          <span v-if="estimate.total.approximate" class="mutedText">（近似估算）</span>
        </div>
        <div v-if="estimate.dirtyVideoCalls?.length" class="videoImpact" role="alert">
          <strong>{{ impactMessage }}</strong>
          <div>{{ dirtyVideoLabels(estimate.dirtyVideoCalls) }}</div>
        </div>
        <button type="button" class="detailToggle" @click="detailOpen = !detailOpen">{{ detailOpen ? "收起明细" : "展开明细" }}</button>
        <div v-if="detailOpen" class="detailBox">
          <table v-if="estimate.stages?.length" class="stageTable">
            <tbody>
              <tr v-for="stage in estimate.stages" :key="stage.stage" :class="{ idle: !stage.will_run }">
                <td>{{ stage.title_zh }}</td>
                <td>{{ stage.reason_zh || (stage.will_run ? "要做" : "已是最新") }}</td>
                <td class="num">{{ stage.will_run ? formatStageCost(stage) : "不用重做" }}</td>
              </tr>
            </tbody>
          </table>
          <ul v-if="parts.length" class="partList">
            <li v-for="(part, i) in parts" :key="`p${i}`">
              {{ part.what_zh }}<template v-if="part.count"> × {{ part.count.min === part.count.max ? part.count.min : `${part.count.min}–${part.count.max}` }}</template>：{{ partCost(part) }}<span v-if="part.approximate" class="mutedText">（近似）</span>
            </li>
          </ul>
          <div class="mutedText">{{ formatEstimateSpent(estimate.spent) }} · {{ formatBudget(estimate.budget) }}</div>
        </div>
        <ul v-if="estimate.notes_zh?.length" class="noteList">
          <li v-for="(line, i) in estimate.notes_zh" :key="`n${i}`">{{ line }}</li>
        </ul>
        <div v-for="(blocker, i) in estimate.blockers ?? []" :key="`b${i}`" class="dangerText" :title="blocker.code">
          不能开始{{ blocker.call_id ? `（${dirtyVideoLabels([blocker.call_id])}）` : "" }}：{{ blockerText(blocker) }}
        </div>
      </template>
      <template v-else-if="fallbackLabel">
        <div class="costRow"><strong class="costText">{{ fallbackLabel }}</strong></div>
        <div v-if="loadError" class="mutedText">（费用没估出来{{ hasChinese(loadError) ? `：${loadError}` : "" }}）</div>
      </template>
      <div v-if="busy && progressText" class="progressText" role="status">
        ⏳ {{ progressText }}<span class="mutedText">（已等 {{ waitedText }}）</span>
      </div>
    </div>
    <template #footer>
      <div class="spendFooter">
        <span v-if="!loading && (estimate || fallbackLabel)" class="footerEstimate">预计：{{ amountSummary }}</span>
        <div class="footerBtns">
          <el-button v-if="busy && progressText" @click="hideWhileBusy">后台运行</el-button>
          <el-button v-else :disabled="busy" @click="cancel">取消</el-button>
          <el-button type="primary" :loading="busy" :disabled="!canConfirm" @click="confirm">{{ confirmText }}</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef } from "vue";
import { ElButton, ElDialog, ElTag } from "element-plus";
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
  /**
   * Shown while `exec` runs (e.g. 「正在出图，一般 1 到 3 分钟，可以先去看别的卡」), with the time waited so far. With it
   * the window may be closed while waiting: the request goes on and its answer still comes back to the caller.
   */
  progressText?: string;
  exec: (estimateToken: string | null) => Promise<T>;
  signal?: AbortSignal;
};
export type SpendConfirmOutcome<T> = { ok: true; result: T } | { ok: false };

const visible = ref(false);
const title = ref("");
const actionLabel = ref("");
const lines = ref<string[]>([]);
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
const classTagType = computed(() => ({ free: "success", llm: "warning", paid: "danger" } as const)[estimate.value?.costClass ?? "paid"] ?? "danger");
const canConfirm = computed(() => {
  if (busy.value || loading.value) return false;
  if (estimate.value) return !(estimate.value.blockers?.length);
  return Boolean(fallbackLabel.value);
});
const amountSummary = computed(() => (estimate.value ? formatCost(estimate.value.total, { short: true }) : fallbackLabel.value || "费用未知"));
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

async function loadEstimate(seq: number, request: C2dEstimateRequest, signal?: AbortSignal) {
  loading.value = true;
  loadError.value = "";
  try {
    const response = await getC2dEstimate(request, signal);
    if (seq === runSeq) estimateRes.value = response;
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
  fallbackLabel.value = options.fallbackLabel ?? "";
  progressText.value = options.progressText ?? "";
  notice.value = "";
  detailOpen.value = false;
  busy.value = false;
  loading.value = false;
  estimateRes.value = options.estimate ?? null;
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
        const result = await options.exec(estimateRes.value?.estimateToken ?? null);
        if (seq === runSeq) visible.value = false;
        return { ok: true, result };
      } catch (err) {
        const fresh = estimateChangedOf(err);
        if (!fresh || seq !== runSeq) {
          if (seq === runSeq) visible.value = false;
          throw err;
        }
        estimateRes.value = fresh;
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
.spendBody {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;

  .lead {
    margin: 0;
    line-height: 1.5;
    color: var(--el-text-color-regular);
  }

  .videoImpact {
    padding: 10px 12px;
    border-inline-start: 3px solid var(--el-color-warning);
    background: var(--el-color-warning-light-9);
    color: var(--el-text-color-primary);
    line-height: 1.65;
    overflow-wrap: anywhere;
  }

  .costRow {
    display: flex;
    align-items: center;
    gap: 8px;

    .costText {
      font-size: 15px;
    }
  }

  .detailToggle {
    align-self: flex-start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--el-color-primary);
    font-size: 12px;
    cursor: pointer;
  }

  .detailBox {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: 6px;
    background: var(--el-fill-color-lighter);
  }

  .stageTable {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;

    td {
      padding: 3px 4px;
      border-bottom: 1px solid var(--el-border-color-lighter);
      vertical-align: top;
    }

    .num {
      white-space: nowrap;
      text-align: right;
    }

    .idle {
      color: var(--el-text-color-secondary);
    }
  }

  .partList,
  .noteList {
    margin: 0;
    padding-left: 18px;
    font-size: 12px;
  }

  .mutedText {
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  .techDetail summary {
    cursor: pointer;
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  .warnText {
    color: var(--el-color-warning-dark-2);
  }

  .progressText {
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--el-color-primary-light-9);
    color: var(--el-text-color-primary);
    line-height: 1.5;
  }

  .dangerText {
    color: var(--el-color-danger);
  }
}

.spendFooter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;

  .footerEstimate {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
    text-align: left;
  }

  .footerBtns {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }
}
</style>
