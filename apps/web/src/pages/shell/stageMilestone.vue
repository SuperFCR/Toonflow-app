<template>
  <p v-if="!latest" class="pastRun" :title="goal">
    <uiStateIcon :state="entry?.delivered ? 'ok' : ending?.tone === 'bad' ? 'bad' : 'idle'" />
    <span class="order">第 {{ order }} 轮</span>
    <span v-if="!entry?.delivered && entry?.lastStage_zh" class="quiet reached" :title="translate(entry.lastStage_zh)">停在{{ translate(entry.lastStage_zh) }}</span>
    <span class="quiet">{{ ending?.text }}</span>
    <time v-if="took">{{ took }}</time>
  </p>
  <section v-else class="stageMilestone" aria-label="本轮制作">
    <header>
      <span class="tile" aria-hidden="true"><icon-sitemap :size="17" /></span>
      <span class="heading">
        <strong>{{ running ? "本轮制作" : "最近一轮制作" }}</strong>
        <small v-if="goal">第 {{ order }} 轮 · {{ goal }}</small>
      </span>
      <uiPill :tone="pill.tone" :text="pill.text" />
    </header>

    <div class="sheet">
      <transition name="uiSwap" mode="out-in">
        <p v-if="running && delayed" key="delayed" class="lead warning">进度同步延迟，正在等待新的运行状态。</p>
        <p v-else-if="running && updateText" :key="updateText" class="lead">{{ updateText }}</p>
      </transition>
      <transition-group v-if="steps.length" name="uiRow" tag="ol" class="steps" aria-label="各步骤进度与结局">
        <li v-if="passedLead" key="passed" class="uiRow step ok lit">
          <div>
            <button type="button" class="line passedFold" aria-expanded="false" @click="passedOpen = true">
              <uiStateIcon state="ok" />
              <span class="name">{{ passedRange }}</span>
              <span class="outcome">{{ passedLead }} 步已做完<icon-chevron-down :size="13" aria-hidden="true" /></span>
            </button>
          </div>
        </li>
        <li v-for="step in listedSteps" :key="step.name" class="uiRow step" :class="[stepState(step), { lit: isDone(step) }]">
          <div>
            <i v-if="isCurrent(step)" class="signal" aria-hidden="true" />
            <div class="line">
              <uiStateIcon :state="stepState(step)" />
              <span class="label">
                <span class="name">{{ translate(step.name_zh) }}</span>
                <span v-if="noteText(step)" class="notes" :title="noteText(step)">
                  <span v-if="sentBack.get(step.name)" class="note warning">{{ sentBack.get(step.name) }}</span>
                  <span v-if="convergenceNote(step)" class="note">{{ convergenceNote(step) }}</span>
                </span>
              </span>
              <button v-if="openOf(step)" type="button" class="outcome stepTodo" title="打开待办" @click="run.setActiveTab('unfinished')">
                待办 <uiNumber :value="openOf(step)" /><icon-chevron-right :size="13" aria-hidden="true" />
              </button>
              <transition v-else name="uiSwap" mode="out-in">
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
      <uiFold :open="!!jobTitle">
        <p class="job" role="status"><uiStateIcon state="running" /><span class="uiShimmer">另外正在做：{{ jobTitle }}</span></p>
      </uiFold>
      <uiFold :open="!running && !!stopReason">
        <div class="stopReason" :class="status.tone" role="alert">
          {{ stopReason }}
          <details v-if="summary?.stoppedDetail"><summary>技术详情</summary>{{ summary.stoppedDetail }}</details>
        </div>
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
      <div class="actions">
        <el-button v-if="running && (run.runLock.stoppable || run.stopping)" size="small" round :icon="IconPlayerStop" :disabled="!run.canStop" @click="run.stopRun">
          {{ run.stopping ? "正在停…" : "停止制作" }}
        </el-button>
        <p v-else-if="running && run.runLock.held" class="elsewhere">这次运行是从命令行开始的，请在那里停</p>
        <template v-else-if="!running && !run.pendingApproval">
          <el-button v-if="openCount" size="small" round @click="run.setActiveTab('unfinished')">待办&nbsp;<uiNumber :value="openCount" /></el-button>
          <el-button v-if="hasFilm" :class="{ uiInkButton: !resumeLabel }" size="small" round @click="run.setActiveTab('film')">看成片</el-button>
          <el-button v-if="summary?.stopKind === 'tool_unconfigured'" :class="{ uiInkButton: needsSetup }" size="small" round @click="openSettingsPanel?.('productionModels')">检查制作模型</el-button>
          <el-button v-if="resumeLabel" :class="{ uiInkButton: !needsSetup }" size="small" round :disabled="run.projectReadOnly"
            :title="run.projectReadOnly ? '正在处理别的任务，做完再继续' : '先看估价，确认后才开始'" @click="run.requestCenterLaunch({ resume: true })">{{ resumeLabel }}</el-button>
        </template>
      </div>
    </footer>
    <uiFold :open="running && !!run.assetProgress?.blocked">
      <p class="assetWarning">{{ assetDetail }}</p>
    </uiFold>
  </section>
</template>

<script setup lang="ts">
import { computed, inject, onScopeDispose, ref, watch } from "vue";
import { IconChevronDown, IconChevronRight, IconPlayerStop, IconSitemap } from "@tabler/icons-vue";
import { t, translate } from "@code2verse/i18n/vue";
import { openTodo } from "@code2verse/node-shared/c2dTodo";
import uiFold from "@code2verse/node-shared/uiFold";
import uiNumber from "@code2verse/node-shared/uiNumber";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { eventOffsets, serverStamp } from "@/stores/runActivity";
import { useStudioRunStore, type PastRunEntry, type RunOperation, type RunSummaryStep } from "@/stores/studioRun";
import { activeOperations, duration, operationLabel, pastRunEnding, projectStatus, runGoal, stepOfOperation, visibleSteps } from "@/components/agent/conversation/progressReply";

const props = defineProps<{ entry: PastRunEntry | null; latest: boolean; order: number }>();
const run = useStudioRunStore();
const openSettingsPanel = inject<(id: string) => void>("openSettingsPanel");
const summary = computed(() => run.runSummary);
const running = computed(() => props.latest && summary.value?.state === "running");
const steps = computed(() => visibleSteps(summary.value));
const active = computed(() => activeOperations());

const goal = computed(() => runGoal(props.entry?.until));
const ending = computed(() => props.entry && pastRunEnding(props.entry));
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
const convergenceNote = (step: RunSummaryStep) => step.convergence !== "goal_met" ? step.convergence_zh ?? "" : "";
const noteText = (step: RunSummaryStep) => [sentBack.value.get(step.name), convergenceNote(step)].filter(Boolean).join(" · ");

// Open to-dos sit at the step where they are dealt with (the item's stage), so the rows add up to the one total.
const todoSteps: Record<string, string> = { "02B": "storyboard_02b", "03": "shot_package", "04": "generation", "05": "final_cut" };
const openByStep = computed(() => {
  const counts = new Map<string, number>();
  for (const { stage } of openTodo(run.todo)) counts.set(todoSteps[stage]!, (counts.get(todoSteps[stage]!) ?? 0) + 1);
  return counts;
});
const openOf = (step: RunSummaryStep) => isCurrent(step) ? 0 : openByStep.value.get(step.name) ?? 0;
const isDegraded = (step: RunSummaryStep) => step.outcome === "degraded" || step.result === "degraded";
const isDone = (step: RunSummaryStep) => !isCurrent(step) && (isDegraded(step) || step.outcome === "pass" || step.result === "passed");
/** 交片 with stand-ins in the film is not a delivery yet. */
const lacksPicture = (step: RunSummaryStep) => step.name === "deliver" && isDone(step) && run.missingCount > 0;

function stepState(step: RunSummaryStep) {
  if (isCurrent(step)) return "running";
  if (!isDone(step) && (step.outcome || step.result === "failed")) return "bad";
  if (openOf(step) || lacksPicture(step)) return "warn";
  return isDone(step) ? "ok" : "idle";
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

const doneCount = computed(() => steps.value.filter(isDone).length);

// A finished round in a short window opens with one row for its run of clean steps, so the director's replies stay in
// view; a tall window lists every step.
const tallQuery = window.matchMedia("(min-height: 900px)");
const tall = ref(tallQuery.matches);
const onTallChange = (event: MediaQueryListEvent) => { tall.value = event.matches; };
tallQuery.addEventListener("change", onTallChange);
onScopeDispose(() => tallQuery.removeEventListener("change", onTallChange));
const passedOpen = ref(false);
const passedLead = computed(() => {
  if (running.value || tall.value || passedOpen.value) return 0;
  const lead = steps.value.findIndex(step => stepState(step) !== "ok" || noteText(step));
  const count = lead < 0 ? steps.value.length : lead;
  return count > 1 ? count : 0;
});
const passedRange = computed(() => {
  const [first, last] = [steps.value[0], steps.value[passedLead.value - 1]];
  return first && last ? `${translate(first.name_zh)} → ${translate(last.name_zh)}` : "";
});
const listedSteps = computed(() => steps.value.slice(passedLead.value));

const status = computed(projectStatus);
const pill = computed(() => running.value && active.value.length ? { tone: "live" as const, text: t`${active.value.length} 项进行中` } : status.value);

function stepOutcome(step: RunSummaryStep) {
  if (lacksPicture(step)) return t`成片缺 ${run.missingCount} 段`;
  // The engine passed it with notes; what of them still needs a person is in the to-do list.
  if (isDone(step) && isDegraded(step)) return translate("已做完");
  if (step.outcome_zh) return step.outcome_zh;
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

const stopped = computed(() => ["stopped", "failed"].includes(summary.value?.state ?? ""));
const stopReason = computed(() => {
  const s = summary.value;
  if (!s || run.pendingApproval || !(s.stopKind || stopped.value)) return "";
  if (!s.terminated || s.stopKind) return s.stoppedReason_zh || "";
  const [first, second, ...more] = s.notDone_zh.map(name => translate(name));
  if (!first) return translate("制作被中途停下了。");
  const rest = [first, second].filter(Boolean).join("、");
  return more.length ? t`制作被中途停下了，${rest}等 ${more.length + 2} 步还没做完。` : t`制作被中途停下了，${rest}还没做完。`;
});
/** A single re-shoot, export or repair holds the project too, but it is not this round running again. */
const jobTitle = computed(() => {
  const job = summary.value?.activeJob;
  return props.latest && !running.value && job && job.kind !== "run" ? job.title_zh : "";
});
const openCount = computed(() => run.todo?.counts.open ?? 0);
const hasFilm = computed(() => Boolean(run.hasFinalMp4 || summary.value?.delivery?.filmUrl));

// The one way on from a stopped run or a finished previs. The store picks the goal: the film, or the previs when that broke off.
const resumeLabel = computed(() => {
  const s = summary.value;
  if (!s?.runMode) return "";
  if (stopped.value) {
    if (s.stopKind === "limit") return translate("提高上限并继续");
    return s.notDone_zh[0] ? t`从「${translate(s.notDone_zh[0])}」继续` : translate("继续制作");
  }
  const previsDone = s.state === "previs_ready" || (s.state === "done" && s.launch?.target === "previs" && !hasFilm.value);
  return previsDone ? translate("继续拍片") : "";
});
/** Only the check at the very start means a missing setting; a later tool fault is usually worth another try. */
const needsSetup = computed(() => summary.value?.stopKind === "tool_unconfigured" && !steps.value.some(isDone));
const assetDetail = computed(() => {
  const assets = run.assetProgress;
  if (!assets) return "";
  const ready = t`可用图片 ${assets.images} 张 · 音频 ${assets.audio} 条`;
  if (!assets.blocked) return ready;
  const blocked = t`${assets.blocked} 张视觉卡待处理`;
  return assets.quota ? `${translate("图片额度已耗尽，出图已暂停。")}${blocked}` : `${blocked} · ${ready}`;
});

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
    if (op.billingError) text = t`${label}，付费服务拒绝了请求，多半是余额不足`;
    if (op.flowTimeout) text = t`${label}，视频网页没有响应，等到超时`;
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

  .order { flex: none; }
  .quiet { flex: none; color: var(--uiMuted); }

  .reached {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  time {
    margin-inline-start: auto;
    padding-inline-start: 8px;
    font: 12px var(--uiMono);
    color: var(--uiFaint);
  }
}

.stageMilestone {
  --stepLine: clamp(24px, 3.8dvh, 30px);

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
    min-height: var(--stepLine);

    // 名字与型号过长时截断；结果与时长不换行。
    .name, .model {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .name { flex: 0 1 auto; }

    time {
      flex: none;
      margin-inline-start: auto;
      font: 12px var(--uiMono);
      font-variant-numeric: tabular-nums;
      color: var(--uiMuted);
    }
  }

  // 一条信号线贯穿所有步骤：做完的一段亮起，信号沿进行中的那一段往下走；每一步的连接线按自己的状态着色，
  // 进行中的步骤再从图标下方分出支线。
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
      transition: background-color var(--uiSlow);
    }

    &.lit::before { background: color-mix(in srgb, var(--uiOk) 55%, transparent); }
    &:last-child::before, &:last-child .signal { bottom: auto; height: 7px; }

    .signal {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 3px;
      width: 1.5px;
      overflow: hidden;
      background: color-mix(in srgb, var(--uiLive) 30%, transparent);

      &::after {
        content: "";
        position: absolute;
        inset-inline: 0;
        height: 45%;
        background: var(--uiLive);
        animation: signalTravel 1.6s cubic-bezier(0.5, 0, 0.5, 1) infinite;
      }
    }

    &::after {
      content: "";
      position: absolute;
      top: 0;
      inset-inline-start: 3px;
      width: 15px;
      height: calc(var(--stepLine) / 2);
      border: solid var(--lineTone);
      border-width: 0 0 1.5px 1.5px;
      border-end-start-radius: 8px;
      transition: border-color var(--uiSlow);
    }

    // 名字和备注同在一格：放得下就并排，放不下备注整段换到名字下面，不截断；图标和结果对齐第一行。
    > div > .line {
      align-items: flex-start;

      > .uiStateIcon { margin-block: calc((var(--stepLine) - 16px) / 2); }

      .label {
        display: flex;
        flex: 1 1 auto;
        flex-wrap: wrap;
        align-items: center;
        column-gap: 9px;
        min-width: 0;
      }

      .name { font-weight: 550; color: var(--uiInk); line-height: var(--stepLine); }
      .notes { display: flex; flex-wrap: wrap; gap: 0 9px; min-width: 0; }
      .note { font-size: 12px; color: var(--uiMuted); &.warning { color: var(--uiWarn); } }
      .outcome {
        order: 1;
        flex: none;
        margin-inline-start: auto;
        white-space: nowrap;
        font-size: 12px;
        line-height: var(--stepLine);
        color: var(--uiMuted);
      }

      .stepTodo {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        height: 24px;
        margin-block: calc((var(--stepLine) - 24px) / 2);
        margin-inline-end: -4px;
        padding: 0 4px;
        border: 0;
        border-radius: var(--uiRadiusPill);
        background: none;
        font: inherit;
        font-size: 12px;
        font-weight: 550;
        cursor: pointer;
        transition: background-color var(--uiFast);

        &:hover { background: color-mix(in srgb, var(--uiWarn) 12%, transparent); }
        &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
      }
    }

    > div > .passedFold {
      width: 100%;
      padding: 0;
      border: 0;
      border-radius: var(--ui-radius);
      background: none;
      font: inherit;
      text-align: start;
      cursor: pointer;

      .outcome { display: inline-flex; align-items: center; gap: 3px; }
      .outcome svg { color: var(--uiMuted); transition: color var(--uiFast); }
      &:hover .outcome svg { color: var(--uiInk); }
      &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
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

  .job {
    display: flex;
    align-items: center;
    gap: 9px;
    margin: 8px 0 0;
    padding-top: 8px;
    border-top: 1px solid var(--uiLine);
  }

  .stopReason {
    margin: 10px 0 0;
    padding: 9px 12px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--uiWarn) 10%, transparent);
    color: var(--uiInk);

    &.bad { background: color-mix(in srgb, var(--uiBad) 9%, transparent); }

    details { margin-top: 4px; color: var(--uiMuted); font-size: 12px; }
    summary { width: fit-content; cursor: pointer; }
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

    // 按钮成一组：一行放不下时整组换到统计下面，制作记录留在统计那一行的末尾。
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-inline-start: auto;

      &:empty { display: none; }
    }

    .el-button { margin: 0; }
    .elsewhere { margin: 0; font-size: 12px; color: var(--uiMuted); }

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

@keyframes signalTravel {
  from { transform: translateY(-100%); }
  to { transform: translateY(230%); }
}
</style>
