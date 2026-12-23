<template>
  <el-dialog
    :modelValue="modelValue"
    :title="dialogTitle"
    class="c2dRunDialog"
    width="min(780px, calc(100vw - 24px))"
    appendToBody
    :closeOnClickModal="false"
    @update:modelValue="(value: boolean) => emit('update:modelValue', value)">
    <div class="runDialog">
      <p v-if="fromStage === 'upstream_01'" class="noticeText">剧本已保存。本次将从「剧本」开始重新生成，后续阶段将按新剧本重建；此前已产生的费用不会退回。</p>
      <p v-for="line in warnings" :key="line" class="noticeText warn">{{ line }}</p>
      <uiFold :open="Boolean(readOnly)">
        <p class="noticeText warn">项目正在运行（只读），停止后可发起新的运行。</p>
      </uiFold>
      <div class="cardGrid" :class="{ single: cards.length === 1 }" :style="{ '--activeCard': activeCard }">
        <section
          v-for="(card, index) in cards"
          :key="card.target"
          class="runCard"
          :class="{ active: index === activeCard }"
          @pointerenter="activeCard = index"
          @focusin="activeCard = index">
          <h4>{{ card.title }}</h4>
          <div class="descText">
            <p v-for="(line, i) in card.lines" :key="`d${i}`">{{ line }}</p>
          </div>

          <div class="cost">
            <transition name="uiSwap" mode="out-in">
              <div v-if="card.loading" key="loading" class="costLine">
                <uiStateIcon state="running" /><span class="uiShimmer">正在估算费用（不花钱）…</span>
              </div>
              <div v-else-if="card.error" key="error" class="costLine dangerText">费用暂时估不出来，先不能开始。请稍后点「重新估价」。</div>
              <div v-else-if="card.estimate" key="estimate" class="costLine">
                <strong>{{ costParts(card)[0] }}</strong>
                <uiPill :tone="classTone(card.estimate.estimate.costClass)" :text="costClassLabel(card.estimate.estimate.costClass)" />
                <span v-if="costParts(card)[1]" class="mutedText">{{ costParts(card)[1] }}</span>
                <span v-if="card.estimate.estimate.total.approximate" class="mutedText">（近似估算）</span>
              </div>
            </transition>
            <uiFold :open="!card.loading && Boolean(card.error)">
              <details class="techDetails">
                <summary>技术详情</summary>
                <span>{{ card.error }}</span>
              </details>
              <el-button size="small" round @click="loadCard(card)">重新估价</el-button>
            </uiFold>
            <uiFold :open="!card.loading && Boolean(card.estimate)">
              <template v-if="card.estimate">
                <button type="button" class="detailToggle" :class="{ open: card.detailOpen }" :aria-expanded="card.detailOpen" @click="card.detailOpen = !card.detailOpen">
                  {{ card.detailOpen ? "收起明细" : "展开明细" }}<icon-chevron-down :size="14" stroke="1.75" aria-hidden="true" />
                </button>
                <uiFold :open="card.detailOpen">
                  <table class="stageTable">
                    <tbody>
                      <tr v-for="stage in card.estimate.estimate.stages ?? []" :key="stage.stage" :class="{ idle: !stage.will_run }">
                        <td>{{ stageRowLabel(stage.stage, stage.title_zh) }}</td>
                        <td>{{ stage.reason_zh || (stage.will_run ? "要做" : "已是最新") }}</td>
                        <td class="num">{{ formatStageCost(stage) }}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p class="mutedText">{{ formatEstimateSpent(card.estimate.estimate.spent) }}</p>
                  <p class="mutedText">{{ formatBudget(card.estimate.estimate.budget) }}</p>
                </uiFold>
                <ul v-if="card.estimate.estimate.notes_zh?.length" class="noteList">
                  <li v-for="(line, i) in card.estimate.estimate.notes_zh" :key="`n${i}`">{{ line }}</li>
                </ul>
                <p
                  v-for="(blocker, i) in card.estimate.estimate.blockers ?? []"
                  :key="`b${i}`"
                  class="noticeText bad"
                  :title="[blocker.call_id, blocker.code].filter(Boolean).join(' · ')">
                  {{ blockerText(blocker) }}
                </p>
              </template>
            </uiFold>
          </div>

          <el-button
            round
            class="startBtn"
            :class="{ uiInkButton: index === activeCard }"
            :disabled="!canStart(card)"
            :title="readOnly ? c2dReadOnlyTip : ''"
            @click="start(card)">{{ card.button }}</el-button>
        </section>
      </div>
    </div>
    <template #footer>
      <div class="runFooter">
        <p>开始前确认一次费用，之后一直做到底，中途不再请你确认。想每一步都看一下，请把运行方式换成「交互确认」的「每阶段确认」。</p>
        <el-button round @click="emit('update:modelValue', false)">关闭</el-button>
      </div>
    </template>
  </el-dialog>

  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, reactive, ref, useTemplateRef, watch } from "vue";
import { ElButton, ElDialog, ElMessage } from "element-plus";
import { IconChevronDown } from "@tabler/icons-vue";
import { c2dPost, c2dReadOnlyTip, type C2dRunTarget } from "@code2verse/node-shared/c2dClient";
import {
  costClassLabel,
  estimateNothingToRun,
  formatBudget,
  formatCost,
  formatEstimateSpent,
  formatStageCost,
  getC2dEstimate,
  type C2dBlocker,
  type C2dCostClass,
  type C2dEstimateResponse,
} from "@code2verse/node-shared/c2dCost";
import type { C2dJob } from "@code2verse/node-shared/c2dCameraEdit";
import c2dSpendConfirm from "@code2verse/node-shared/c2dSpendConfirm";
import uiFold from "@code2verse/node-shared/uiFold";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { callLabel, errorMessage, hasChinese } from "./c2dStageBarLabels";

// D7 A1: the only two ways to run (一键出片 / 先出预演给我看), or 开始出片 after a previs. Both call
// scripts/c2d_run.py through runStart; each card shows its estimate, and the confirm button carries the amount.

type RunCard = {
  target: C2dRunTarget;
  title: string;
  button: string;
  actionLabel: string;
  lines: string[];
  loading: boolean;
  error: string;
  estimate: C2dEstimateResponse | null;
  detailOpen: boolean;
};

const props = defineProps<{
  modelValue: boolean;
  projectId: string;
  /** "continue" = 开始出片 after a previs (one card); anything else shows both ways. */
  target?: C2dRunTarget | null;
  fromStage?: "upstream_01" | null;
  readOnly?: boolean;
  /** Segment ids in film order (graph.calls04), for 「第 N 段」 in blocker lines. */
  callOrder?: readonly string[];
  /** What this launch changes against the project's last run. */
  warnings?: string[];
  /** The spending limit remembered for the project. */
  budgetUsd?: number | null;
  /** Asked before a card that films; false = do not start. */
  beforeFilming?: () => Promise<boolean>;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  started: [job: C2dJob<unknown> | null, target: C2dRunTarget];
}>();

const spendConfirm = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spendConfirm");
const cards = reactive<RunCard[]>([]);
/** The card under the pointer or focus: the selection ring slides to it and its button turns ink. */
const activeCard = ref(0);
let loadSerial = 0;

const dialogTitle = computed(() => (props.target === "continue" ? "继续拍片" : "开始制作"));

function makeCard(target: C2dRunTarget): RunCard {
  const base = { target, loading: true, error: "", estimate: null, detailOpen: false };
  if (target === "full") {
    return {
      ...base,
      title: "全流程出片",
      button: "全流程出片",
      actionLabel: "全流程出片",
      lines: [
        "从当前进度直达终剪成片，已达最新状态的阶段将自动跳过。",
        "拍摄条件已变的生成段会自动重拍；终审未通过的段将在次数上限内自动重拍（每段最多 2 条）。",
        "花到上限就停下：上限是确认时你填的数，没填就按已知的最高估价；未知费用不计入。",
      ],
    };
  }
  if (target === "previs") {
    return {
      ...base,
      title: "先出预演",
      button: "先出预演",
      actionLabel: "先出预演",
      lines: [
        "依次完成剧本、资产（图片与音频，计费）、分镜、预演（含首帧构图检查），并在预演完成后暂停。",
        "暂不生成视频提示词、开端图及视频。可点分镜卡的「调机位」在场景布局板里调整机位并写回预演，再接着拍片。",
      ],
    };
  }
  return {
    ...base,
    title: "继续拍片",
    button: "继续拍片",
    actionLabel: "继续拍片",
    lines: [
      "承接当前预演继续执行：生成视频提示词、视频拍摄与终剪；已写回预演的机位将自动生效。",
      "花到上限就停下：上限是确认时你填的数，没填就按已知的最高估价；未知费用不计入。",
    ],
  };
}

async function loadCard(card: RunCard) {
  const serial = loadSerial;
  card.loading = true;
  card.error = "";
  try {
    const res = await getC2dEstimate({
      projectId: props.projectId,
      kind: "run",
      target: card.target,
      ...(props.fromStage && card.target !== "continue" ? { fromStage: props.fromStage } : {}),
    });
    if (serial !== loadSerial) return;
    card.estimate = res;
  } catch (err) {
    if (serial !== loadSerial) return;
    card.estimate = null;
    card.error = err instanceof Error ? err.message : String(err);
  } finally {
    if (serial === loadSerial) card.loading = false;
  }
}

watch(() => [props.modelValue, props.projectId, props.target, props.fromStage] as const, ([open]) => {
  if (!open || !props.projectId) return;
  loadSerial++;
  const targets: C2dRunTarget[] = props.target === "continue" ? ["continue"] : ["full", "previs"];
  activeCard.value = Math.max(0, targets.indexOf(props.target ?? "full"));
  cards.splice(0, cards.length, ...targets.map(makeCard));
  for (const card of cards) void loadCard(card);
}, { immediate: true });

// Estimate rows by stage key (Code2Verse run_estimate STAGE_ROWS), named with the glossary stage names; a sub-step
// goes after a dot. The raw key stays in the cell's title.
const STAGE_ROW_LABELS: Record<string, string> = {
  "01": "剧本",
  "02A": "资产（图片与声音）",
  "02B": "分镜",
  "03": "预演 · 场景预演与首帧检查",
  "04C": "视频 · 写提示词、出开端图",
  "04": "视频 · 拍视频",
  "05": "终剪",
};

function stageRowLabel(stage: string, title: string) {
  return STAGE_ROW_LABELS[stage.toUpperCase()] ?? (hasChinese(title) ? title : "其他步骤");
}

function blockerText(blocker: C2dBlocker) {
  const where = blocker.call_id ? `（${callLabel(blocker.call_id, props.callOrder)}）` : "";
  return hasChinese(blocker.message_zh) ? `不能开始${where}：${blocker.message_zh}` : `不能开始${where}，请联系技术支持`;
}

function classTone(value: C2dCostClass) {
  return ({ free: "ok", llm: "plain", paid: "warn" } as const)[value] ?? "warn";
}

function cardCostText(card: RunCard) {
  const estimate = card.estimate?.estimate;
  if (!estimate) return "";
  if (card.target === "full" && estimateNothingToRun(estimate)) return "各阶段都是最新的，无需花费";
  return formatCost(estimate.total);
}

/** The amount, and what follows its first comma (unknown parts, subscription) as a quieter remark. */
function costParts(card: RunCard) {
  const [amount = "", ...rest] = cardCostText(card).split("，");
  return [amount, rest.join("，")] as const;
}

function canStart(card: RunCard) {
  return !props.readOnly && !card.loading && Boolean(card.estimate) && !(card.estimate?.estimate.blockers?.length);
}

async function start(card: RunCard) {
  if (!canStart(card) || !card.estimate || !spendConfirm.value) return;
  if (card.target !== "previs" && !props.fromStage && props.beforeFilming && !await props.beforeFilming()) {
    emit("update:modelValue", false);
    return;
  }
  try {
    const outcome = await spendConfirm.value.run({
      title: `确认${card.title}`,
      actionLabel: card.actionLabel,
      estimate: card.estimate,
      lines: card.lines,
      warnings: props.warnings,
      budgetUsd: props.budgetUsd ?? null,
      exec: (estimateToken, maxBudgetUsd) => c2dPost<{ ok: boolean; job?: C2dJob<unknown> }>("runStart", {
        projectId: props.projectId,
        target: card.target,
        ...(props.fromStage && card.target !== "continue" ? { fromStage: props.fromStage } : {}),
        confirmSpend: true,
        estimateToken,
        ...(maxBudgetUsd !== undefined && { maxBudgetUsd }),
      }),
    });
    if (!outcome.ok) return;
    ElMessage.success(`已开始${card.title}。运行期间作品只读，阶段栏可以看到进度，也可以停止。`);
    emit("started", outcome.result.job ?? null, card.target);
    emit("update:modelValue", false);
  } catch (err) {
    ElMessage.error(errorMessage("启动失败", err));
    void loadCard(card);
  }
}
</script>

<style lang="scss" scoped>
.runDialog {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  line-height: 20px;
  color: var(--el-text-color-regular);

  p { margin: 0; }

  .mutedText {
    font-size: 12px;
    line-height: 18px;
    color: var(--uiMuted);
  }

  .dangerText { color: var(--uiBad); }

  .noticeText {
    --noticeTone: var(--uiLive);

    padding: 8px 12px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--noticeTone) 9%, transparent);
    color: var(--uiInk);

    &.warn { --noticeTone: var(--uiWarn); }
    &.bad { --noticeTone: var(--uiBad); }
  }

  // 两张卡共用四行：标题、说明、费用、按钮各自对齐；选中框在两卡之间滑动。
  .cardGrid {
    position: relative;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: auto auto 1fr auto;
    column-gap: 8px;

    &::before {
      content: "";
      position: absolute;
      z-index: 1;
      inset-block: 0;
      inset-inline-start: 0;
      width: calc(50% - 4px);
      border: 1.5px solid var(--uiLive);
      border-radius: var(--uiRadiusCard);
      pointer-events: none;
      transform: translateX(calc(var(--activeCard) * (100% + 8px)));
      transition: transform var(--uiSlow) var(--uiEase);
    }

    &:dir(rtl)::before { transform: translateX(calc(var(--activeCard) * (-100% - 8px))); }

    &.single {
      grid-template-columns: minmax(0, 1fr);

      &::before { display: none; }
    }
  }

  .runCard {
    display: grid;
    grid-row: span 4;
    grid-template-rows: subgrid;
    padding: 16px;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusCard);
    background: var(--uiCard);

    h4 {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--uiInk);
    }

    .descText {
      padding-block: 6px 14px;
      font-size: 12px;
      line-height: 19px;
      color: var(--uiMuted);

      p + p { margin-top: 6px; }
    }

    .cost {
      min-width: 0;
      padding-top: 12px;
      border-top: 1px solid var(--uiLine);

      .el-button { margin-top: 8px; }
    }

    .costLine {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 2px 8px;
      min-height: 28px;

      strong {
        font: 600 16px/24px var(--uiMono);
        font-variant-numeric: tabular-nums;
        color: var(--uiInk);
      }
    }

    .detailToggle {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      height: 28px;
      margin-inline-start: -8px;
      padding: 0 8px;
      border: 0;
      border-radius: var(--uiRadiusPill);
      background: transparent;
      color: var(--uiMuted);
      font: inherit;
      font-size: 12px;
      cursor: pointer;
      transition: background-color var(--uiFast), color var(--uiFast);

      svg { transition: transform var(--uiBase) var(--uiEase); }
      &.open svg { transform: rotate(180deg); }
      &:hover { background: var(--el-fill-color); color: var(--uiInk); }
      &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }
    }

    .stageTable {
      width: 100%;
      margin-block: 4px 8px;
      border-collapse: collapse;
      font-size: 12px;
      line-height: 18px;

      td {
        padding: 6px 0;
        padding-inline-end: 12px;
        border-bottom: 1px solid var(--uiLine);
        vertical-align: top;
        color: var(--uiMuted);

        &:first-child { color: var(--uiInk); }
      }

      .num {
        padding-inline-end: 0;
        font-family: var(--uiMono);
        font-variant-numeric: tabular-nums;
        text-align: end;
        white-space: nowrap;
        color: var(--uiInk);
      }

      .idle td { color: var(--uiFaint); }
    }

    .noteList {
      margin: 6px 0 0;
      padding-inline-start: 16px;
      font-size: 12px;
      line-height: 18px;
      color: var(--uiMuted);
    }

    .noticeText { margin-top: 8px; font-size: 12px; line-height: 18px; }

    .techDetails {
      font-size: 12px;
      color: var(--uiMuted);

      summary { cursor: pointer; }
      span { word-break: break-all; }
    }

    .startBtn { margin-top: 16px; }
  }

  // 窄屏上下排列：滑动框让位给卡片自己的描边。
  @media (max-width: 640px) {
    .cardGrid {
      display: flex;
      flex-direction: column;
      gap: 8px;

      &::before { display: none; }
    }

    .runCard {
      display: flex;
      flex-direction: column;
      transition: border-color var(--uiBase);

      &.active { border-color: var(--uiLive); }
    }
  }
}
</style>

<style lang="scss">
.c2dRunDialog.el-dialog {
  --el-dialog-bg-color: var(--uiShell);
  --el-dialog-border-radius: var(--uiRadiusShell);
  --el-dialog-padding-primary: 8px;
  --el-dialog-box-shadow: var(--uiShadowFloat);

  border: 1px solid var(--uiLine);

  .el-dialog__header { padding: 8px 48px 10px 10px; }
  .el-dialog__headerbtn { width: 40px; height: 40px; }
  .el-dialog__title { font-size: 14px; font-weight: 600; line-height: 20px; color: var(--uiInk); }

  .runFooter {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-inline-start: 10px;

    p {
      margin: 0;
      font-size: 12px;
      line-height: 18px;
      text-align: start;
      color: var(--uiMuted);
    }
  }
}
</style>
