<template>
  <header class="projectHeader">
    <strong class="projectTitle" :title="title">{{ title }}</strong>
    <span v-if="summary?.runMode && summary.runMode !== 'default'" class="modePill">{{ run.runModeLabels[summary.runMode] }}</span>
    <span class="statusPill" :class="statusTone">{{ statusText }}</span>
    <span v-if="directorModel" class="meta" :title="directorLabel">{{ directorLabel }}</span>
    <span v-if="run.runSpend" class="meta spend" :title="spendDetail">
      花费 {{ formatUsdAmount(run.runSpend.knownUsd) }}<template v-if="run.runSpend.unknownCount"> · 另有 {{ run.runSpend.unknownCount }} 项待定</template>
    </span>
    <el-popover v-if="brief || spine" trigger="click" placement="bottom-end" :width="420">
      <template #reference>
        <el-button class="headerButton" text size="small">导演手记</el-button>
      </template>
      <div class="directorNotes">
        <p v-if="brief?.logline_and_tone || spine?.arc_summary"><strong>导演手记</strong> · {{ brief?.logline_and_tone || spine?.arc_summary }}</p>
        <div v-if="brief" class="constraints">
          <span v-if="brief.hard_constraints.target_duration_s">目标时长 {{ brief.hard_constraints.target_duration_s }} 秒</span>
          <span v-if="fidelity">{{ fidelity }}</span>
          <span v-if="brief.ref_bindings">已绑定 {{ Object.keys(brief.ref_bindings).length }} 个参考件</span>
        </div>
        <template v-if="spine">
          <p v-if="brief?.logline_and_tone"><strong>全片弧线</strong> · {{ spine.arc_summary }}</p>
          <p><strong>母题</strong> · {{ spine.motifs.join(" · ") }}</p>
          <p><strong>高潮场次</strong> · {{ sceneLabel(spine.climax_scene_id) }}</p>
          <ol class="sceneBeats">
            <li v-for="beat in spine.scene_beats" :key="beat.scene_id" :class="{ climax: beat.scene_id === spine.climax_scene_id }">
              <strong>{{ sceneLabel(beat.scene_id) }}</strong> · 情绪 {{ beat.emotional_level }}/10 · {{ beat.dramatic_task }}
            </li>
          </ol>
        </template>
        <p v-for="(anchor, index) in brief?.narrative_anchors" :key="index">{{ anchor }}</p>
        <p v-for="(note, stage) in brief?.director_notes_by_stage" :key="stage">
          <strong>{{ summary?.steps.find(step => step.name === stage)?.name_zh || stage }}</strong> · {{ note }}
        </p>
      </div>
    </el-popover>
    <el-button v-if="run.scriptSummary?.linesCount" class="headerButton" text size="small" @click="run.scriptResultsVisible = true">剧本成果</el-button>
  </header>
</template>

<script setup lang="ts">
import { computed, watchEffect } from "vue";
import { t, translate } from "@code2verse/i18n/vue";
import { formatUsdAmount } from "@code2verse/node-shared/c2dCost";
import { sceneLabel } from "@code2verse/node-shared/c2dLabels";
import { useStudioRunStore } from "@/stores/studioRun";
import { visibleSteps } from "@/components/agent/conversation/progressReply";

const run = useStudioRunStore();
// Loads once per project and again after a project reset clears it.
watchEffect(() => { void run.loadDirectorRoute(run.activeProjectId); });

const summary = computed(() => run.runSummary);
const brief = computed(() => summary.value?.productionBrief);
const spine = computed(() => summary.value?.episodeSpine);
const title = computed(() => run.scriptSummary?.scriptTitle || run.projectTitle || run.activeProjectId);
const directorModel = computed(() => run.director.data?.model || run.directorRoute?.model || "");
const directorLabel = computed(() => {
  const billing = run.billingModeLabels[run.directorRoute?.mode ?? ""];
  return billing ? t`总导演 · ${directorModel.value} · ${billing}` : t`总导演 · ${directorModel.value}`;
});
const spendDetail = computed(() => {
  const spend = run.runSpend;
  return [
    spend?.cashUsd != null ? t`现金支出 ${formatUsdAmount(spend.cashUsd)}` : "",
    spend?.subscriptionEquivalentUsd != null ? t`订阅调用按标价折合 ${formatUsdAmount(spend.subscriptionEquivalentUsd)}` : "",
  ].filter(Boolean).join("\n");
});
const fidelity = computed(() => {
  const mode = brief.value?.hard_constraints.dialogue_fidelity;
  if (!mode) return "";
  const labels: Record<string, string> = {
    verbatim_lock: translate("原词锁定"),
    lyric_locked: translate("歌词锁定"),
    preserve_core_lines: translate("保留核心台词"),
    free_rewrite: translate("自由改写"),
  };
  return labels[mode] ?? mode;
});

const unfinishedCount = computed(() => summary.value?.unfinished?.affecting?.length ?? 0);
const waitingLabel = computed(() => {
  if (summary.value?.stopKind === "needs_clarification") return translate("等待补充信息");
  if (summary.value?.stopKind === "awaiting_approval") return translate("等待确认方案");
  return "";
});
const lastDoneStep = computed(() =>
  visibleSteps(summary.value).filter(step => step.result === "passed" || step.result === "degraded").at(-1)?.name_zh || "");

const statusTone = computed(() => {
  const s = summary.value;
  if (!s) return "neutral";
  if (s.state === "running") return "running";
  if (waitingLabel.value) return "waiting";
  if (s.delivered) return "ok";
  if (s.stopKind || s.state === "stopped" || s.state === "failed") return "stopped";
  return lastDoneStep.value ? "ok" : "neutral";
});

const statusText = computed(() => {
  const s = summary.value;
  if (!s) return translate("暂无运行");
  if (s.state === "running") {
    const where = s.current_zh.map(label => translate(label)).join(" / ") || (s.stage_zh ? translate(s.stage_zh) : "");
    return where ? t`正在跑：${where}` : translate("正在运行");
  }
  if (waitingLabel.value) return waitingLabel.value;
  if (s.delivered) return unfinishedCount.value ? t`已交片（待办 ${unfinishedCount.value} 条）` : translate("已交片");
  if (s.stopKind_zh) return t`已停下：${s.stopKind_zh}`;
  if (s.state === "stopped") return translate("已停下");
  if (s.state === "failed") return translate("上次未完成");
  return lastDoneStep.value ? t`已完成到 ${translate(lastDoneStep.value)}` : translate("尚未运行");
});
</script>

<style scoped lang="scss">
.projectHeader {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;

  .projectTitle {
    flex: 0 1 auto;
    min-width: 48px;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 13px;
    font-weight: 600;
  }

  .modePill {
    flex: none;
    padding: 1px 6px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--el-color-primary) 16%, transparent);
    color: var(--el-color-primary);
    font-size: 11px;
  }

  .statusPill {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 11px;

    &.ok {
      background: color-mix(in srgb, #10b981 18%, transparent);
      color: #10b981;
    }

    &.running {
      background: color-mix(in srgb, var(--el-color-primary) 20%, transparent);
      color: var(--el-color-primary);
    }

    &.waiting {
      background: var(--el-color-warning-light-9);
      color: var(--el-color-warning-dark-2);
    }

    &.stopped {
      background: color-mix(in srgb, var(--el-color-danger) 18%, transparent);
      color: var(--el-color-danger);
    }

    &.neutral {
      background: var(--el-fill-color);
      color: var(--el-text-color-secondary);
    }
  }

  .meta {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--el-text-color-secondary);

    &.spend {
      font-variant-numeric: tabular-nums;
    }
  }

  .headerButton {
    flex: none;
    margin: 0;
    padding: 0 4px;

    &:first-of-type {
      margin-inline-start: auto;
    }
  }
}

.directorNotes {
  max-height: 60vh;
  overflow-y: auto;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-regular);
  overflow-wrap: anywhere;

  p, .constraints, .sceneBeats {
    margin: 5px 0 0;
  }

  .constraints {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    span {
      padding: 1px 6px;
      border-radius: 4px;
      background: var(--el-fill-color-light);
    }
  }

  .sceneBeats {
    padding: 0;
    list-style: none;

    li {
      padding: 2px 8px;
      border-inline-start: 2px solid var(--el-border-color);

      &.climax {
        border-color: var(--el-color-primary);
        background: var(--el-color-primary-light-9);
      }
    }
  }
}
</style>
