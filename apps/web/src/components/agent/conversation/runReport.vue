<template>
  <section class="runReport" :class="{ compact, withDirector: run.director.active }" aria-label="制作播报">
    <header>
      <img :src="logoUrl" width="26" height="26" alt="" />
      <strong>{{ run.director.active ? "总导演" : "导演助手" }}</strong>
      <span>制作播报</span>
      <time v-if="running && run.runStartedAt">本轮已运行 {{ elapsed(0) }}</time>
    </header>
    <button v-if="!compact && run.scriptSummary?.linesCount" type="button" class="scriptLink" @click="run.scriptResultsVisible = true">
      <strong>{{ run.scriptSummary.scriptTitle || run.projectTitle }}</strong>
      <span>{{ run.scriptSummary.scenesCount }} 场 · {{ run.scriptSummary.linesCount }} 行 · {{ run.scriptSummary.dialogueCount }} 行对白</span>
      <span>查看剧本成果 →</span>
    </button>
    <p v-if="running && !delayed && updateText" class="updateText">{{ updateText }}</p>
    <div v-if="run.assetProgress?.totalCards && (!compact || running)" class="assetStatus">
      <span>资产卡已就绪 {{ run.assetProgress.readyCards }} / {{ run.assetProgress.totalCards }}</span>
      <span>可用图片 {{ run.assetProgress.images }} 张 · 音频 {{ run.assetProgress.audio }} 条</span>
      <span v-if="run.assetProgress.blocked" class="warning">
        {{ run.assetProgress.quota ? "图片额度已耗尽，出图已暂停。" : "" }}{{ run.assetProgress.blocked }} 张视觉卡待处理
      </span>
    </div>
    <button v-if="run.director.active && lines.length" class="toggleLog" type="button" :aria-expanded="showLog" @click="showLog = !showLog">
      {{ showLog ? "收起制作记录" : "查看制作记录" }} · {{ lines.length }}
    </button>
    <div v-show="!run.director.active || showLog" ref="history" class="history" role="log" aria-label="制作进展" @scroll="follow = atBottom()">
      <div v-for="line in lines" :key="line.id" class="line" :class="{ failed: line.failed }">
        <time>{{ line.time }}</time>
        <span>{{ line.text }}</span>
      </div>
    </div>
    <footer v-if="!run.pendingApproval">
      <template v-if="running">
        <div v-if="run.statusQuestion" class="progressReply" role="status">
          <strong>{{ run.statusQuestion }}</strong>
          <p>{{ progressReply }}</p>
        </div>
        <div v-if="delayed" class="warning">进度同步延迟，正在等待新的运行状态。</div>
        <template v-else>
          <div v-for="op in active" :key="op.id" class="current">
            <i aria-hidden="true" />
            <strong>{{ operationLabel(op) }}</strong>
            <span>{{ op.model }}</span>
            <time v-if="op.start != null">已等待 {{ elapsed(op.start) }}</time>
          </div>
          <div v-if="!active.length" class="current">
            <i aria-hidden="true" />
            <strong>{{ stageName }}</strong>
            <span>等待下一条进度消息</span>
          </div>
        </template>
      </template>
      <span v-else>{{ summary?.stoppedReason_zh || (summary?.delivered ? "已交片" : "本轮运行已结束") }}</span>
    </footer>
    <directorConversation v-if="run.director.active" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { markMessages, t, translate } from "@code2verse/i18n/vue";
import { eventOffsets } from "@/stores/runActivity";
import { progressReply as answerProgress } from "./progressReply";
import directorConversation from "./directorConversation.vue";
import logoUrl from "@code2verse/assets/logo.svg";
import { sceneLabel } from "@code2verse/node-shared/c2dLabels";
import { useStudioRunStore, type RunOperation } from "@/stores/studioRun";

defineProps<{ compact: boolean }>();
const run = useStudioRunStore();
const showLog = ref(false);
const summary = computed(() => run.runSummary);
const running = computed(() => summary.value?.state === "running");
// Run summaries carry the server's Chinese stage names, including custom labels.
markMessages(["收件", "剧本", "资产", "分镜", "预演", "预演 · 准备拍摄", "视频", "终剪", "交片"]);
const stageName = computed(() => summary.value?.current_zh.map(label => translate(label)).join(" / ") || translate(summary.value?.stage_zh || "正在制作"));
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

function duration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function elapsed(start: number) {
  return duration(run.serverClock + tick.value - run.runStartedAt - start);
}

function operationLabel(op: RunOperation) {
  const id = op.call;
  if (op.assetId && run.cardTitles[op.assetId]) return run.cardTitles[op.assetId]!;
  if (op.stage === "assets_v2_image") return translate("生成参考图");
  if (op.stage === "assets_v2_voice") return translate("设计角色声线");
  if (op.stage === "assets_v2_room_tone") return translate("制作环境底噪");
  if (op.stage.startsWith("02B.")) {
    const label = op.stage.endsWith("_entity") ? translate("分镜角色设计") :
      op.stage.endsWith("_scene") ? translate("分场设计") : translate("分镜设计");
    const subject = op.stage.endsWith("_scene") ? sceneLabel(id) : run.cardTitles[id];
    return subject ? `${label} · ${subject}` : label;
  }
  if (op.stage === "director") return translate("导演梳理创作要求");
  if (id.startsWith("probe_")) return t`检查 ${id.slice(6)} 是否可用`;
  if (/^ch\d_.*(writer|enrich)/.test(id)) return translate("撰写剧本初稿");
  if (id.startsWith("g1_canon")) return translate("核对原文与剧本");
  if (id.startsWith("general_script_verifier")) return translate("核验剧本整体质量");
  if (id.startsWith("v1_script_verifier")) return translate("核验剧情与台词");
  if (id.startsWith("ch_v1_script_repair")) return translate("根据核验意见修订剧本");
  if (id === "lead_global_blueprint") return translate("规划角色、场景和道具");
  const batch = /^fill_(char|scene|prop)_batch_(\d+)/.exec(id);
  if (batch) {
    const kind = batch[1] === "char" ? translate("完善角色设定") : batch[1] === "scene" ? translate("完善场景设定") : translate("完善道具设定");
    return t`${kind} · 第 ${Number(batch[2])} 批`;
  }
  if (id.startsWith("fill_style")) return translate("完善视觉风格");
  if (id.includes("world_verifier")) return translate("核验全片设定");
  return summary.value?.steps.find(step => step.name === op.stage)?.name_zh || translate("制作任务");
}

const active = computed(() => {
  const stages = summary.value?.current ?? [];
  return run.runOperations.filter(op => {
    if (op.end != null) return false;
    if (op.stage.startsWith("assets_v2_")) return stages.includes("assets_02a");
    if (op.stage.startsWith("02B.")) return stages.includes("storyboard_02b");
    return op.stage === "director" || stages.includes(op.stage);
  });
});

const progressReply = computed(() => answerProgress(run.statusQuestion, {
  stage: stageName.value,
  active: active.value.map(op => ({ label: operationLabel(op), model: op.model, wait: op.start == null ? undefined : elapsed(op.start) })),
  operations: run.runOperations, assets: run.assetProgress, script: run.scriptSummary, spend: run.runSpend,
  unfinished: summary.value?.unfinished, focus: run.statusFocus,
}));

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

type ReportLine = { id: string; time: string; text: string; order: number; sequence: number; failed?: boolean };
const lines = computed(() => {
  const last = summary.value?.runs.at(-1);
  const first = last?.firstEvent ?? summary.value?.plan?.firstEvent ?? 0;
  const rows: ReportLine[] = eventOffsets(run.runEvents, first, last?.startedAt)
    .map(event => ({ ...event, time: duration(event.order) }));
  for (const [index, op] of run.runOperations.entries()) {
    if (op.end == null) continue;
    const order = op.end;
    const label = operationLabel(op);
    const took = op.start != null && op.end - op.start >= 1000 ? duration(op.end - op.start) : "";
    let text = took ? t`${label}，已返回（${took}）` : t`${label}，已返回`;
    if (op.failed) text = took ? t`${label}，本次调用失败（${took}）` : t`${label}，本次调用失败`;
    if (op.billingError) text = t`${label}，计费请求被拒绝（HTTP 402）`;
    if (op.flowTimeout) text = t`${label}，Flow 等待新建项目按钮超时`;
    rows.push({ id: op.id, order, sequence: run.runCursor + index, time: duration(order), text, failed: op.failed });
  }
  return rows.sort((a, b) => a.order - b.order || a.sequence - b.sequence).slice(-80);
});

const history = useTemplateRef("history");
const follow = ref(true);
function atBottom() {
  const el = history.value;
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 32;
}
watch([history, showLog, () => lines.value.at(-1)?.id], () => {
  if (follow.value && history.value) history.value.scrollTop = history.value.scrollHeight;
}, { flush: "post" });
</script>

<style scoped lang="scss">
.runReport {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  margin: 8px 16px 14px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-regular);

  &.compact { max-height: 32%; }
  &.withDirector {
    overflow-y: auto;
    &.compact { max-height: 55%; }
    .history, footer { max-height: 22%; }
    footer { margin-top: 4px; padding-top: 4px; }
    .toggleLog {
      align-self: flex-start;
      border: none;
      padding: 4px 0;
      font: inherit;
      background: transparent;
      color: var(--el-color-primary);
      cursor: pointer;
    }
  }
  header, .line, .current {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  header {
    align-items: center;
    padding: 6px 0 10px;
    color: var(--el-text-color-secondary);
    time { margin-inline-start: auto; }
  }
  strong { color: var(--el-text-color-primary); }
  time {
    flex: none;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    font-variant-numeric: tabular-nums;
  }
  .scriptLink {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-regular);
    margin: 0 0 10px;
    padding: 10px 12px;
    cursor: pointer;
    font: inherit;
    text-align: start;
    span:last-child { margin-inline-start: auto; color: var(--el-color-primary); }
    &:hover { border-color: var(--el-color-primary-light-5); }
  }
  .updateText {
    margin: 0 0 10px;
    font-size: 14px;
    line-height: 1.7;
    color: var(--el-text-color-primary);
  }
  .assetStatus {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 12px;
    margin-bottom: 8px;
    .warning { color: var(--el-color-warning); }
  }
  .progressReply {
    padding: 8px 10px;
    background: var(--el-fill-color-lighter);
    border-radius: 8px;
    overflow-wrap: anywhere;
    p { margin: 4px 0 0; white-space: pre-wrap; }
  }
  .history {
    overflow-y: auto;
    min-height: 0;
    .line {
      padding: 5px 0;
      overflow-wrap: anywhere;
      time { min-width: 42px; }
    }
    .failed { color: var(--el-color-warning); }
  }
  footer {
    margin-top: 10px;
    border-top: 1px solid var(--el-border-color-lighter);
    padding-top: 9px;
    overflow: auto;
    max-height: 35%;
    .warning { color: var(--el-color-warning); }
    .current {
      align-items: center;
      flex-wrap: wrap;
      padding: 3px 0;
      i { width: 7px; height: 7px; border-radius: 50%; background: var(--el-color-primary); }
      span { font-size: 12px; color: var(--el-text-color-secondary); overflow-wrap: anywhere; }
      time { margin-inline-start: auto; color: var(--el-color-primary); }
    }
  }
}
</style>
