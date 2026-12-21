<template>
  <p v-if="!latest" class="pastRun">
    <span>第 {{ order }} 轮</span>
    <span v-if="untilName">做到 {{ untilName }}</span>
    <span>{{ entry?.delivered ? "已交片" : entry?.stopKind_zh || "已结束" }}</span>
    <time v-if="took">{{ took }}</time>
  </p>
  <section v-else class="stageMilestone" aria-label="本轮制作">
    <header>
      <strong>{{ running ? "本轮制作" : "最近一轮制作" }}</strong>
      <time v-if="running && run.runStartedAt">已运行 {{ elapsed(0) }}</time>
    </header>
    <ol v-if="steps.length" class="chain" aria-label="各步骤进度与结局">
      <li v-for="step in steps" :key="step.name" :class="stepTone(step)" :title="step.summary_zh ?? undefined">
        <i aria-hidden="true" />
        <span>{{ translate(step.name_zh) }}</span>
        <small>{{ stepOutcome(step) }}</small>
        <em v-if="sentBack.get(step.name)" class="sentBack">{{ sentBack.get(step.name) }}</em>
        <em v-if="step.convergence_zh" class="convergence">{{ step.convergence_zh }}</em>
      </li>
    </ol>
    <template v-if="running">
      <p v-if="!delayed && updateText" class="updateText">{{ updateText }}</p>
      <p v-if="run.assetProgress?.totalCards" class="assetStatus">
        <span>资产卡已就绪 {{ run.assetProgress.readyCards }} / {{ run.assetProgress.totalCards }}</span>
        <span>可用图片 {{ run.assetProgress.images }} 张 · 音频 {{ run.assetProgress.audio }} 条</span>
        <span v-if="run.assetProgress.blocked" class="warning">
          {{ run.assetProgress.quota ? "图片额度已耗尽，出图已暂停。" : "" }}{{ run.assetProgress.blocked }} 张视觉卡待处理
        </span>
      </p>
      <p v-if="delayed" class="warning">进度同步延迟，正在等待新的运行状态。</p>
      <template v-else>
        <p v-for="op in active" :key="op.id" class="current">
          <i aria-hidden="true" />
          <strong>{{ operationLabel(op) }}</strong>
          <span>{{ op.model }}</span>
          <time v-if="op.start != null">已等待 {{ elapsed(op.start) }}</time>
        </p>
        <p v-if="!active.length" class="current">
          <i aria-hidden="true" />
          <strong>{{ stageName() }}</strong>
          <span>等待下一条进度消息</span>
        </p>
      </template>
    </template>
    <div v-else-if="stopReason" class="stopBanner" role="alert">
      <strong>停下原因{{ summary?.stopKind_zh ? `（${summary.stopKind_zh}）` : "" }}：</strong>{{ stopReason }}
    </div>
    <footer v-if="showResult" class="result">
      <el-button v-if="hasFilm" size="small" type="success" plain @click="run.setActiveTab('film')">成片</el-button>
      <el-button v-if="unfinishedCount" size="small" type="warning" plain @click="run.setActiveTab('unfinished')">待办 {{ unfinishedCount }}</el-button>
      <el-button v-if="remindersCount" size="small" plain @click="run.setActiveTab('unfinished')">提醒 {{ remindersCount }}</el-button>
    </footer>
    <button v-if="lines.length" class="toggleLog" type="button" :aria-expanded="showLog" @click="showLog = !showLog">
      {{ showLog ? "收起制作记录" : "查看制作记录" }} · {{ lines.length }}
    </button>
    <ol v-if="showLog" class="log" aria-label="制作记录">
      <li v-for="line in lines" :key="line.id" :class="{ failed: line.failed }">
        <time>{{ line.time }}</time>
        <span>{{ line.text }}</span>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { t, translate } from "@code2verse/i18n/vue";
import { eventOffsets, serverStamp } from "@/stores/runActivity";
import { useStudioRunStore, type PastRunEntry, type RunSummaryStep } from "@/stores/studioRun";
import { activeOperations, duration, operationLabel, stageName, visibleSteps } from "@/components/agent/conversation/progressReply";

const props = defineProps<{ entry: PastRunEntry | null; latest: boolean; order: number }>();
const run = useStudioRunStore();
const summary = computed(() => run.runSummary);
const running = computed(() => props.latest && summary.value?.state === "running");
const steps = computed(() => visibleSteps(summary.value));
const active = computed(() => activeOperations());

// An earlier run: how far it went, how it ended and how long it took.
const untilName = computed(() => {
  const name = summary.value?.steps.find(step => step.name === props.entry?.until)?.name_zh;
  return name ? translate(name) : "";
});
const took = computed(() => {
  const ms = serverStamp(props.entry?.endedAt) - serverStamp(props.entry?.startedAt);
  return Number.isFinite(ms) ? duration(ms) : "";
});

const tick = ref(performance.now());
const lastSync = ref(tick.value);
watch(() => run.summaryUpdatedAt, () => { lastSync.value = performance.now(); });
const delayed = computed(() => tick.value - lastSync.value > 45000);
watch(running, (live, _, cleanup) => {
  if (!live) return;
  tick.value = performance.now();
  const timer = window.setInterval(() => { tick.value = performance.now(); }, 1000);
  cleanup(() => window.clearInterval(timer));
}, { immediate: true });

function elapsed(start: number) {
  return duration(run.serverClock + tick.value - run.runStartedAt - start);
}

const sentBack = computed(() => new Map((summary.value?.sentBack ?? []).flatMap(row =>
  row.by ? [[row.by, t`退回 ${row.to_zh || translate("上游")} 修过一次`] as const] : [])));

function stepTone(step: RunSummaryStep) {
  if (summary.value?.current.includes(step.name) || step.status === "running") return "isRunning";
  if (step.outcome === "degraded" || step.result === "degraded") return "isDegraded";
  if (step.outcome === "pass" || step.result === "passed") return "isPass";
  if (step.outcome || step.result === "failed") return "isStopped";
  return "isIdle";
}

function stepOutcome(step: RunSummaryStep) {
  if (step.outcome_zh) return step.outcome === "degraded" && step.items > 0 ? t`${step.outcome_zh}（${step.items} 项）` : step.outcome_zh;
  if (step.status === "running") return translate("进行中");
  if (step.status === "passed") return translate("通过");
  if (step.status === "skipped") return translate("已跳过");
  if (step.status === "failed") return translate("未通过");
  return translate("未执行");
}

const updateText = computed(() => {
  const calls = active.value.map(op => op.call);
  if (calls.includes("lead_global_blueprint")) return translate("剧本初稿已返回。正在梳理人物关系、场景和道具，供后续分镜使用。");
  if (calls.some(id => id.startsWith("fill_"))) return translate("正在按剧本逐项补齐角色、场景和道具的细节。");
  if (calls.some(id => id.includes("script_verifier"))) return translate("正在核对初稿中的情节、人物和台词，检查是否需要修订。");
  if (calls.some(id => id.includes("script_repair"))) return translate("正在按核验结果修订剧本，修订后会再次检查。");
  if (calls.some(id => id.includes("world_verifier"))) return translate("正在核对角色、场景和道具在全片中是否一致。");
  if (calls.some(id => id.includes("writer")) && summary.value?.stage === "upstream_01") {
    return translate("正在根据原文撰写初稿。初稿生成后会核对剧情和台词。");
  }
  return "";
});

const stopReason = computed(() => {
  const s = summary.value;
  if (!s || run.pendingApproval || !(s.stopKind || s.state === "stopped" || s.state === "failed")) return "";
  return s.stoppedReason_zh || "";
});
const unfinishedCount = computed(() => summary.value?.unfinished?.affecting?.length ?? 0);
const remindersCount = computed(() => summary.value?.unfinished?.reminders?.length ?? 0);
const hasFilm = computed(() => Boolean(run.hasFinalMp4 || summary.value?.delivery?.filmUrl));
const showResult = computed(() => !running.value && !run.pendingApproval && (hasFilm.value || unfinishedCount.value > 0 || remindersCount.value > 0));

const showLog = ref(false);
type LogLine = { id: string; time: string; text: string; order: number; sequence: number; failed?: boolean };
const lines = computed(() => {
  const last = summary.value?.runs.at(-1);
  const first = last?.firstEvent ?? summary.value?.plan?.firstEvent ?? 0;
  const rows: LogLine[] = eventOffsets(run.runEvents, first, last?.startedAt).map(event => ({ ...event, time: duration(event.order) }));
  for (const [index, op] of run.runOperations.entries()) {
    if (op.end == null) continue;
    const label = operationLabel(op);
    const took = op.start != null && op.end - op.start >= 1000 ? duration(op.end - op.start) : "";
    let text = took ? t`${label}，已返回（${took}）` : t`${label}，已返回`;
    if (op.failed) text = took ? t`${label}，本次调用失败（${took}）` : t`${label}，本次调用失败`;
    if (op.billingError) text = t`${label}，计费请求被拒绝（HTTP 402）`;
    if (op.flowTimeout) text = t`${label}，Flow 等待新建项目按钮超时`;
    rows.push({ id: op.id, order: op.end, sequence: run.runCursor + index, time: duration(op.end), text, failed: op.failed });
  }
  return rows.sort((a, b) => a.order - b.order || a.sequence - b.sequence).slice(-80);
});
</script>

<style scoped lang="scss">
.pastRun {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
  margin: 8px 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);

  span + span::before, time::before {
    content: "·";
    margin-inline-end: 6px;
  }
}

.stageMilestone {
  margin: 12px 0;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  background: var(--el-fill-color-extra-light);
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-regular);
  overflow-wrap: anywhere;

  header, .current, .log li {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  header {
    margin-bottom: 6px;

    strong { color: var(--el-text-color-primary); }
  }

  time {
    flex: none;
    margin-inline-start: auto;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    font-variant-numeric: tabular-nums;
  }

  p { margin: 6px 0 0; }

  .chain {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 6px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 12px;

    li {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 1px 8px;
      border-radius: 999px;
      background: var(--el-bg-color);

      i {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--el-text-color-placeholder);
      }

      small {
        font-size: 11px;
        color: var(--el-text-color-secondary);
      }

      em {
        padding: 0 5px;
        border-radius: 4px;
        font-size: 11px;
        font-style: normal;
      }

      .sentBack {
        background: color-mix(in srgb, #f59e0b 16%, transparent);
        color: #f59e0b;
      }

      .convergence {
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);
      }

      &.isPass {
        i { background: #10b981; }
        small { color: #10b981; }
      }

      &.isDegraded {
        i { background: #f59e0b; }
        small { color: #f59e0b; }
      }

      &.isRunning {
        background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
        i { background: var(--el-color-primary); }
        small { color: var(--el-color-primary); font-weight: 600; }
      }

      &.isStopped {
        i { background: var(--el-color-danger); }
        small { color: var(--el-color-danger); }
      }

      &.isIdle { opacity: 0.62; }
    }
  }

  .updateText {
    font-size: 14px;
    color: var(--el-text-color-primary);
  }

  .assetStatus {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
  }

  .warning { color: var(--el-color-warning); }

  .current {
    align-items: center;
    flex-wrap: wrap;

    i {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--el-color-primary);
    }

    strong { color: var(--el-text-color-primary); }
    span { font-size: 12px; color: var(--el-text-color-secondary); }
    time { color: var(--el-color-primary); }
  }

  .stopBanner {
    margin-top: 8px;
    padding: 7px 10px;
    border: 1px solid color-mix(in srgb, var(--el-color-danger) 38%, transparent);
    border-radius: 7px;
    background: color-mix(in srgb, var(--el-color-danger) 10%, transparent);
    font-size: 12px;
    color: var(--el-text-color-primary);

    strong { color: var(--el-color-danger); }
  }

  .result {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;

    .el-button { margin: 0; }
  }

  .toggleLog {
    margin-top: 6px;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--el-color-primary);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }

  .log {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    font-size: 12px;

    li {
      padding: 3px 0;

      time {
        min-width: 42px;
        margin-inline-start: 0;
      }
    }

    .failed { color: var(--el-color-warning); }
  }
}
</style>
