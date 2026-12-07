<template>
  <el-dialog
    :modelValue="modelValue"
    :title="dialogTitle"
    width="780px"
    appendToBody
    :closeOnClickModal="false"
    @update:modelValue="(value: boolean) => emit('update:modelValue', value)">
    <div class="runDialog">
      <p v-if="fromStage === 'upstream_01'" class="noticeText">剧本已保存。这次从「01 剧本」开始重新生成，后面的阶段按新剧本重做；已经花掉的钱不会退。</p>
      <p v-if="readOnly" class="dangerText">作品正在运行（只读），停下后才能开始新的运行。</p>
      <div class="cardGrid" :class="{ single: cards.length === 1 }">
        <section v-for="card in cards" :key="card.target" class="runCard">
          <h4>{{ card.title }}</h4>
          <p v-for="(line, i) in card.lines" :key="`d${i}`" class="descText">{{ line }}</p>

          <div v-if="card.loading" class="mutedText">正在估算费用（不花钱）…</div>
          <template v-else-if="card.error">
            <div class="dangerText">费用暂时估不出来，先不能开始。请稍后点「重新估价」。</div>
            <details class="techDetails">
              <summary>技术详情</summary>
              <span>{{ card.error }}</span>
            </details>
            <el-button size="small" text type="primary" @click="loadCard(card)">重新估价</el-button>
          </template>
          <template v-else-if="card.estimate">
            <div class="costLine">
              <el-tag size="small" :type="classTag(card.estimate.estimate.costClass)" effect="plain">{{ costClassLabel(card.estimate.estimate.costClass) }}</el-tag>
              <strong>{{ cardCostText(card) }}</strong>
              <span v-if="card.estimate.estimate.total.approximate" class="mutedText">（近似估算）</span>
            </div>
            <button type="button" class="detailToggle" @click="card.detailOpen = !card.detailOpen">{{ card.detailOpen ? "收起明细" : "展开明细" }}</button>
            <div v-if="card.detailOpen" class="detailBox">
              <table class="stageTable">
                <tbody>
                  <tr v-for="stage in card.estimate.estimate.stages ?? []" :key="stage.stage" :class="{ idle: !stage.will_run }">
                    <td :title="stage.stage">{{ stageRowLabel(stage.stage, stage.title_zh) }}</td>
                    <td>{{ stage.reason_zh || (stage.will_run ? "要做" : "已是最新") }}</td>
                    <td class="num">{{ formatStageCost(stage) }}</td>
                  </tr>
                </tbody>
              </table>
              <div class="mutedText">{{ formatEstimateSpent(card.estimate.estimate.spent) }}</div>
              <div class="mutedText">{{ formatBudget(card.estimate.estimate.budget) }}</div>
            </div>
            <ul v-if="card.estimate.estimate.notes_zh?.length" class="noteList">
              <li v-for="(line, i) in card.estimate.estimate.notes_zh" :key="`n${i}`">{{ line }}</li>
            </ul>
            <div
              v-for="(blocker, i) in card.estimate.estimate.blockers ?? []"
              :key="`b${i}`"
              class="dangerText"
              :title="[blocker.call_id, blocker.code].filter(Boolean).join(' · ')">
              {{ blockerText(blocker) }}
            </div>
          </template>

          <el-button
            type="primary"
            class="startBtn"
            :disabled="!canStart(card)"
            :title="readOnly ? c2dReadOnlyTip : ''"
            @click="start(card)">{{ card.button }}</el-button>
        </section>
      </div>
      <p class="mutedText">点按钮后还会再确认一次，确认按钮上写着金额。没有「不再提醒」，也不会自动批准付费。</p>
    </div>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">关闭</el-button>
    </template>
  </el-dialog>

  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, reactive, useTemplateRef, watch } from "vue";
import { ElButton, ElDialog, ElMessage, ElTag } from "element-plus";
import { c2dPost, c2dReadOnlyTip, type C2dRunTarget } from "@toonflow/node-shared/c2dClient";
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
} from "@toonflow/node-shared/c2dCost";
import type { C2dJob } from "@toonflow/node-shared/c2dCameraEdit";
import c2dSpendConfirm from "@toonflow/node-shared/c2dSpendConfirm";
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
}>();

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  started: [job: C2dJob<unknown> | null, target: C2dRunTarget];
}>();

const spendConfirm = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spendConfirm");
const cards = reactive<RunCard[]>([]);
let loadSerial = 0;

const dialogTitle = computed(() => (props.target === "continue" ? "开始出片" : "出片"));

function makeCard(target: C2dRunTarget): RunCard {
  const base = { target, loading: true, error: "", estimate: null, detailOpen: false };
  if (target === "full") {
    return {
      ...base,
      title: "一键出片",
      button: "一键出片",
      actionLabel: "一键出片",
      lines: [
        "从现在的进度一路做到成片，中途不停下等人确认。已经是最新的阶段直接跳过。",
        "拍摄条件变了的生成段会自动重拍；终审不通过的段在次数上限内自动重拍（每段最多 2 条）。",
        "本次花费上限：确认时的已知最高估价，超过就自动停下等你确认；算不出的部分无法封顶。",
      ],
    };
  }
  if (target === "previs") {
    return {
      ...base,
      title: "先出预演给我看",
      button: "先出预演给我看",
      actionLabel: "先出预演",
      lines: [
        "依次做 01 剧本、02A 资产（生成图片和声音，付费媒体）、02B 分镜、03 白模（含检查每镜开头画面），出完白模就停。",
        "不写 04 视频提示词，不出开端图，不拍视频。之后在分镜卡的「手控运镜」（3D 预演台）里调机位、套用都免费，再点「开始出片」。",
      ],
    };
  }
  return {
    ...base,
    title: "开始出片",
    button: "开始出片",
    actionLabel: "开始出片",
    lines: [
      "接着预演继续：写视频提示词、04 拍视频、05 终剪。你在 3D 预演台调好的机位会直接用上。",
      "本次花费上限：确认时的已知最高估价，超过就自动停下等你确认；算不出的部分无法封顶。",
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
  cards.splice(0, cards.length, ...targets.map(makeCard));
  for (const card of cards) void loadCard(card);
}, { immediate: true });

// Estimate rows by stage key (Code2Verse run_estimate STAGE_ROWS), named with the glossary stage names; a sub-step
// goes after a dot. The raw key stays in the cell's title.
const STAGE_ROW_LABELS: Record<string, string> = {
  "01": "01 剧本",
  "02A": "02A 资产（图片与声音）",
  "02B": "02B 分镜",
  "03": "03 白模 · 搭白模、检查每镜开头画面",
  "04C": "04 视频 · 写提示词、出开端图",
  "04": "04 视频 · 拍视频",
  "05": "05 终剪",
};

function stageRowLabel(stage: string, title: string) {
  return STAGE_ROW_LABELS[stage.toUpperCase()] ?? (hasChinese(title) ? title : "其他步骤");
}

function blockerText(blocker: C2dBlocker) {
  const where = blocker.call_id ? `（${callLabel(blocker.call_id, props.callOrder)}）` : "";
  return hasChinese(blocker.message_zh) ? `不能开始${where}：${blocker.message_zh}` : `不能开始${where}，请联系技术支持`;
}

function classTag(value: C2dCostClass) {
  return ({ free: "success", llm: "warning", paid: "danger" } as const)[value] ?? "danger";
}

function cardCostText(card: RunCard) {
  const estimate = card.estimate?.estimate;
  if (!estimate) return "";
  if (card.target === "full" && estimateNothingToRun(estimate)) return "各阶段都是最新的，无需花费";
  return formatCost(estimate.total);
}

function canStart(card: RunCard) {
  return !props.readOnly && !card.loading && Boolean(card.estimate) && !(card.estimate?.estimate.blockers?.length);
}

async function start(card: RunCard) {
  if (!canStart(card) || !card.estimate || !spendConfirm.value) return;
  try {
    const outcome = await spendConfirm.value.run({
      title: `确认${card.title}`,
      actionLabel: card.actionLabel,
      estimate: card.estimate,
      lines: card.lines,
      exec: estimateToken => c2dPost<{ ok: boolean; job?: C2dJob<unknown> }>("runStart", {
        projectId: props.projectId,
        target: card.target,
        ...(props.fromStage && card.target !== "continue" ? { fromStage: props.fromStage } : {}),
        confirmSpend: true,
        estimateToken,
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
  gap: 10px;
  font-size: 13px;

  .cardGrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;

    &.single {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .runCard {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border: 1px solid var(--el-border-color);
    border-radius: 8px;

    h4 {
      margin: 0;
      font-size: 14px;
    }

    .descText {
      margin: 0;
      font-size: 12px;
      line-height: 1.5;
      color: var(--el-text-color-regular);
    }

    .costLine {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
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
      gap: 4px;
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

    .noteList {
      margin: 0;
      padding-left: 18px;
      font-size: 12px;
    }

    .startBtn {
      margin-top: auto;
      align-self: flex-start;
    }
  }

  .noticeText {
    margin: 0;
    color: var(--el-color-primary);
  }

  .mutedText {
    margin: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .dangerText {
    margin: 0;
    color: var(--el-color-danger);
  }

  .techDetails {
    font-size: 12px;
    color: var(--el-text-color-secondary);

    summary {
      cursor: pointer;
    }

    span {
      word-break: break-all;
    }
  }
}
</style>
