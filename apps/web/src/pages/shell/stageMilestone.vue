<template>
  <p v-if="!latest" class="pastRun">
    <uiStateIcon :state="entry?.delivered ? 'ok' : entry?.stopKind ? 'bad' : 'idle'" />
    <span>第 {{ order }} 轮</span>
    <span v-if="untilName" class="quiet">做到 {{ untilName }}</span>
    <span class="quiet">{{ entry?.delivered ? "已交片" : entry?.stopKind_zh || "已结束" }}</span>
    <time v-if="took">{{ took }}</time>
  </p>
  <section v-else class="stageMilestone" aria-label="本轮制作">
    <header>
      <span class="tile" aria-hidden="true"><icon-sitemap :size="17" /></span>
      <span class="heading">
        <strong>{{ running ? "本轮制作" : "最近一轮制作" }}</strong>
        <small v-if="untilName">第 {{ order }} 轮 · 做到 {{ untilName }}</small>
      </span>
      <uiPill :tone="pill.tone" :text="pill.text" />
    </header>

    <ol v-if="steps.length" class="rail" aria-hidden="true">
      <li v-for="step in steps" :key="step.name" :class="stepState(step)" />
    </ol>

    <div class="sheet">
      <transition name="uiSwap" mode="out-in">
        <p v-if="running && delayed" key="delayed" class="lead warning">进度同步延迟，正在等待新的运行状态。</p>
        <p v-else-if="running && updateText" :key="updateText" class="lead">{{ updateText }}</p>
      </transition>
      <transition-group v-if="steps.length" name="uiRow" tag="ol" class="steps" aria-label="各步骤进度与结局">
        <li v-for="step in steps" :key="step.name" class="uiRow step" :class="stepState(step)">
          <div>
            <div class="line" :title="step.summary_zh ?? undefined">
              <uiStateIcon :state="stepState(step)" />
              <span class="name">{{ translate(step.name_zh) }}</span>
              <span v-if="sentBack.get(step.name)" class="note warning">{{ sentBack.get(step.name) }}</span>
              <span v-if="step.convergence_zh" class="note">{{ step.convergence_zh }}</span>
              <transition name="uiSwap" mode="out-in">
                <span :key="stepOutcome(step)" class="outcome">{{ stepOutcome(step) }}</span>
              </transition>
            </div>
            <transition-group name="uiRow" tag="ul" class="calls">
              <li v-for="op in branchOf(step).rows" :key="op.id" class="uiRow call" :class="rowState(op)">
                <div class="line">
                  <uiStateIcon :state="rowState(op)" />
                  <span class="name" :class="{ uiShimmer: op.end == null }">{{ operationLabel(op) }}</span>
                  <span v-if="op.model" class="model">{{ op.model }}</span>
                  <time v-if="op.start != null">{{ op.end == null ? elapsed(op.start) : duration(op.end - op.start) }}</time>
                </div>
              </li>
              <li v-if="branchOf(step).more" key="more" class="uiRow call more">
                <div class="line"><span class="name">另有 {{ branchOf(step).more }} 项同时进行</span></div>
              </li>
              <li v-if="isCurrent(step) && !delayed && !branchOf(step).rows.length" key="waiting" class="uiRow call running">
                <div class="line"><uiStateIcon state="running" /><i class="uiSkeleton" role="status" aria-label="等待下一条进度消息" /></div>
              </li>
            </transition-group>
          </div>
        </li>
      </transition-group>
      <uiFold :open="!running && !!stopReason">
        <p class="stopReason" role="alert">{{ stopReason }}</p>
      </uiFold>
      <uiFold :open="showLog">
        <ol class="log" aria-label="制作记录">
          <li v-for="line in lines" :key="line.id" :class="{ failed: line.failed }">
            <time>{{ line.time }}</time>
            <span>{{ line.text }}</span>
          </li>
        </ol>
      </uiFold>
    </div>

    <footer>
      <dl>
        <div v-if="running && run.runStartedAt || took"><dt>用时</dt><dd>{{ running ? elapsed(0) : took }}</dd></div>
        <div v-if="steps.length"><dt>步骤</dt><dd><uiNumber :value="doneCount" /> / {{ steps.length }}</dd></div>
        <div v-if="running && run.assetProgress?.totalCards" :title="assetDetail">
          <dt>资产卡</dt>
          <dd :class="{ warning: run.assetProgress.blocked }"><uiNumber :value="run.assetProgress.readyCards" /> / {{ run.assetProgress.totalCards }}</dd>
        </div>
      </dl>
      <button v-if="lines.length" class="logToggle" :class="{ open: showLog }" type="button" :aria-expanded="showLog" @click="showLog = !showLog">
        制作记录 {{ lines.length }}<icon-chevron-down :size="14" aria-hidden="true" />
      </button>
      <template v-if="showResult">
        <el-button v-if="unfinishedCount" size="small" round @click="run.setActiveTab('unfinished')">待办 {{ unfinishedCount }}</el-button>
        <el-button v-if="remindersCount" size="small" round @click="run.setActiveTab('unfinished')">提醒 {{ remindersCount }}</el-button>
        <el-button v-if="hasFilm" class="uiInkButton" size="small" @click="run.setActiveTab('film')">看成片</el-button>
      </template>
    </footer>
    <uiFold :open="running && !!run.assetProgress?.blocked">
      <p class="assetWarning">{{ assetDetail }}</p>
    </uiFold>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { IconChevronDown, IconSitemap } from "@tabler/icons-vue";
import { t, translate } from "@code2verse/i18n/vue";
import uiFold from "@code2verse/node-shared/uiFold";
import uiNumber from "@code2verse/node-shared/uiNumber";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { eventOffsets, serverStamp } from "@/stores/runActivity";
import { useStudioRunStore, type PastRunEntry, type RunOperation, type RunSummaryStep } from "@/stores/studioRun";
import { activeOperations, duration, operationLabel, stepOfOperation, visibleSteps } from "@/components/agent/conversation/progressReply";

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

function stepState(step: RunSummaryStep) {
  if (isCurrent(step)) return "running";
  if (step.outcome === "degraded" || step.result === "degraded") return "warn";
  if (step.outcome === "pass" || step.result === "passed") return "ok";
  if (step.outcome || step.result === "failed") return "bad";
  return "idle";
}
function isCurrent(step: RunSummaryStep) {
  return running.value && (!!summary.value?.current.includes(step.name) || step.status === "running");
}

/** Rows under a running step: its last few returned calls, then every call still waiting. */
const waitingLimit = 5;
function branchOf(step: RunSummaryStep) {
  if (!isCurrent(step) || delayed.value) return { rows: [] as RunOperation[], more: 0 };
  const mine = (op: RunOperation) => (stepOfOperation(op) ?? summary.value?.current[0]) === step.name;
  const waiting = active.value.filter(mine);
  const returned = run.runOperations.filter(op => op.end != null && stepOfOperation(op) === step.name).slice(-3);
  return { rows: [...returned, ...waiting.slice(0, waitingLimit)], more: Math.max(0, waiting.length - waitingLimit) };
}
function rowState(op: RunOperation) {
  return op.end == null ? "running" : op.failed || op.billingError || op.flowTimeout ? "bad" : "ok";
}

const doneCount = computed(() => steps.value.filter(step => ["ok", "warn"].includes(stepState(step))).length);
const pill = computed(() => {
  const s = summary.value;
  if (running.value) return { tone: "live" as const, text: active.value.length ? t`${active.value.length} 项进行中` : translate("进行中") };
  if (run.pendingApproval) return { tone: "warn" as const, text: translate("等你拍板") };
  if (s?.delivered || props.entry?.delivered) return { tone: "ok" as const, text: translate("已交片") };
  if (stopReason.value) return { tone: "bad" as const, text: s?.stopKind_zh || translate("已停下") };
  return { tone: "plain" as const, text: translate("已结束") };
});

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
const assetDetail = computed(() => {
  const assets = run.assetProgress;
  if (!assets) return "";
  const ready = t`可用图片 ${assets.images} 张 · 音频 ${assets.audio} 条`;
  if (!assets.blocked) return ready;
  const blocked = t`${assets.blocked} 张视觉卡待处理`;
  return assets.quota ? `${translate("图片额度已耗尽，出图已暂停。")}${blocked}` : `${blocked} · ${ready}`;
});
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
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 5px 13px;
  font-size: 13px;
  color: var(--el-text-color-regular);

  .quiet { color: var(--uiMuted); }

  time {
    margin-inline-start: auto;
    font: 12px var(--uiMono);
    color: var(--uiFaint);
  }
}

.stageMilestone {
  margin: 12px 0;
  padding: 8px;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusShell);
  background: var(--uiShell);
  box-shadow: var(--uiShadow);
  font-size: 13px;
  line-height: 20px;
  color: var(--el-text-color-regular);
  overflow-wrap: anywhere;

  .warning { color: var(--uiWarn); }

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
      border-radius: var(--ui-radius);
      background: var(--uiInk);
      color: var(--uiOnInk);
    }

    .heading {
      display: grid;
      flex: 1;
      min-width: 0;
      line-height: 18px;

      strong { font-size: 14px; font-weight: 600; color: var(--uiInk); }
      small { font-size: 12px; color: var(--uiMuted); }
    }
  }

  // 分段进度轨：一段一步，进行中的那段有扫光。
  .rail {
    display: flex;
    gap: 3px;
    margin: 0 0 8px;
    padding: 0 2px;
    list-style: none;

    li {
      position: relative;
      flex: 1;
      height: 3px;
      overflow: hidden;
      border-radius: 1px;
      background: var(--uiLineStrong);
      transition: background-color var(--uiSlow);

      &.ok { background: var(--uiOk); }
      &.warn { background: var(--uiWarn); }
      &.bad { background: var(--uiBad); }
      &.running {
        background: color-mix(in srgb, var(--uiLive) 34%, transparent);

        &::after {
          content: "";
          position: absolute;
          inset-block: 0;
          width: 45%;
          background: var(--uiLive);
          animation: railSweep 1.5s cubic-bezier(0.5, 0, 0.5, 1) infinite;
        }
      }
    }
  }

  .sheet {
    padding: 10px 14px;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusCard);
    background: var(--uiCard);
  }

  .lead {
    margin: 0 0 10px;
    color: var(--uiMuted);
  }

  .steps, .calls, .log {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .line {
    position: relative;
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 30px;

    // 窄栏里先截断备注，再截断名字；结果与时长不换行。
    .name, .note, .model {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .name { flex: 0 1 auto; }
    .note { flex: 0 100 auto; }

    time {
      flex: none;
      margin-inline-start: auto;
      font: 12px var(--uiMono);
      font-variant-numeric: tabular-nums;
      color: var(--uiMuted);
    }
  }

  // 主干贯穿所有步骤；每一步的连接线按自己的状态着色，进行中的步骤再从图标下方分出支线。
  .step {
    --lineTone: var(--uiLine);

    position: relative;
    padding-inline-start: 25px;

    &.running { --lineTone: color-mix(in srgb, var(--uiLive) 70%, transparent); }
    &.ok { --lineTone: color-mix(in srgb, var(--uiOk) 55%, transparent); }
    &.warn { --lineTone: color-mix(in srgb, var(--uiWarn) 55%, transparent); }
    &.bad { --lineTone: color-mix(in srgb, var(--uiBad) 60%, transparent); }

    &::before {
      content: "";
      position: absolute;
      inset-block: 0;
      inset-inline-start: 3px;
      width: 1.5px;
      background: var(--uiLine);
    }

    &:last-child::before { bottom: auto; height: 7px; }

    &::after {
      content: "";
      position: absolute;
      top: 0;
      inset-inline-start: 3px;
      width: 15px;
      height: 15px;
      border: solid var(--lineTone);
      border-width: 0 0 1.5px 1.5px;
      border-end-start-radius: 8px;
      transition: border-color var(--uiSlow);
    }

    > div > .line {
      .name { font-weight: 550; color: var(--uiInk); }
      .note { font-size: 12px; color: var(--uiMuted); &.warning { color: var(--uiWarn); } }
      .outcome {
        order: 1;
        flex: none;
        margin-inline-start: auto;
        white-space: nowrap;
        font-size: 12px;
        color: var(--uiMuted);
      }
    }

    &.idle > div > .line .name { font-weight: 400; color: var(--uiMuted); }
    &.idle .outcome { color: var(--uiFaint); }
    &.running > div > .line .outcome { color: var(--uiLive); }
    &.ok > div > .line .outcome { color: var(--uiOk); }
    &.warn > div > .line .outcome { color: var(--uiWarn); }
    &.bad > div > .line .outcome { color: var(--uiBad); }
  }

  .call {
    position: relative;
    padding-inline-start: 25px;

    &::before, &::after {
      content: "";
      position: absolute;
      inset-inline-start: 7px;
      border-color: var(--lineTone);
      border-style: solid;
      transition: border-color var(--uiSlow);
    }

    &::before { inset-block: 0; border-width: 0 0 0 1.5px; }
    &:last-child::before { bottom: auto; height: 7px; }

    &::after {
      top: 0;
      width: 11px;
      height: 14px;
      border-width: 0 0 1.5px 1.5px;
      border-end-start-radius: 7px;
    }

    .line { min-height: 28px; }
    .name { color: var(--uiMuted); }
    .model {
      flex: 0 50 auto;
      font: 11px var(--uiMono);
      color: var(--uiFaint);
    }

    &.bad .name { color: var(--uiBad); }
    .uiSkeleton { width: min(180px, 50%); }
  }

  .stopReason {
    margin: 10px 0 0;
    padding: 9px 12px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--uiBad) 9%, transparent);
    color: var(--uiInk);
  }

  .log {
    max-height: 320px;
    margin-top: 10px;
    padding-top: 8px;
    overflow-y: auto;
    border-top: 1px solid var(--uiLine);
    font-size: 12px;

    li {
      display: flex;
      gap: 12px;
      padding: 3px 0;
      color: var(--uiMuted);
    }

    time {
      flex: none;
      min-width: 52px;
      font: 12px/20px var(--uiMono);
      color: var(--uiFaint);
    }

    .failed span { color: var(--uiWarn); }
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 10px 4px 4px 8px;

    dl {
      display: flex;
      flex: 1;
      margin: 0;

      div {
        padding-inline: 14px;
        border-inline-start: 1px solid var(--uiLine);

        &:first-child { padding-inline-start: 0; border: 0; }
      }

      dt { font-size: 12px; line-height: 16px; color: var(--uiMuted); }
      dd {
        margin: 0;
        font: 600 15px/20px var(--uiMono);
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        color: var(--uiInk);
        white-space: nowrap;

        &.warning { color: var(--uiWarn); }
      }
    }

    .el-button { margin: 0; }

    .logToggle {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 4px 8px;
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
      &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
    }
  }

  .assetWarning {
    margin: 0;
    padding: 4px 8px 6px;
    font-size: 12px;
    color: var(--uiWarn);
  }
}

@keyframes railSweep {
  from { transform: translateX(-100%); }
  to { transform: translateX(230%); }
}
</style>
