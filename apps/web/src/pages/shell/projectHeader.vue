<template>
  <header class="projectHeader">
    <strong class="projectTitle" :title="title">{{ title }}</strong>
    <span v-if="summary?.runMode && summary.runMode !== 'default'" class="mode">{{ run.runModeLabels[summary.runMode] }}</span>
    <uiPill class="status" :tone="statusTone" :text="statusText" :title="statusText" />
    <span v-if="directorModel" class="meta" :title="directorLabel">
      总导演 <span class="mono">{{ directorModel }}</span><span v-if="billing" class="billing">{{ billing }}</span>
    </span>
    <span v-if="run.runSpend" class="meta" :title="spendDetail">
      花费 <span class="mono">{{ formatUsdAmount(run.runSpend.knownUsd) }}</span><template v-if="run.runSpend.unknownCount"> · 另有 {{ run.runSpend.unknownCount }} 项待定</template>
    </span>
    <el-popover v-if="brief || spine" trigger="click" placement="bottom-end" :width="420">
      <template #reference>
        <el-button class="headerButton" text size="small">导演手记</el-button>
      </template>
      <div class="directorNotes">
        <h4>导演手记</h4>
        <section v-if="brief || spine?.arc_summary" class="lead">
          <p v-if="brief?.logline_and_tone || spine?.arc_summary" class="logline">{{ brief?.logline_and_tone || spine?.arc_summary }}</p>
          <p v-if="brief" class="constraints">
            <span v-if="brief.hard_constraints.target_duration_s">目标时长 {{ brief.hard_constraints.target_duration_s }} 秒</span>
            <span v-if="fidelity">{{ fidelity }}</span>
            <span v-if="brief.ref_bindings">已绑定 {{ Object.keys(brief.ref_bindings).length }} 个参考件</span>
          </p>
        </section>
        <section v-if="spine">
          <dl class="facts">
            <template v-if="brief?.logline_and_tone">
              <dt>全片弧线</dt>
              <dd>{{ spine.arc_summary }}</dd>
            </template>
            <dt>母题</dt>
            <dd class="motifs"><span v-for="(motif, index) in spine.motifs" :key="index">{{ motif }}</span></dd>
            <dt>高潮场次</dt>
            <dd>{{ sceneLabel(spine.climax_scene_id) }}</dd>
          </dl>
          <ol class="sceneBeats">
            <li v-for="beat in spine.scene_beats" :key="beat.scene_id" :class="{ climax: beat.scene_id === spine.climax_scene_id }">
              <strong>{{ sceneLabel(beat.scene_id) }}</strong>
              <span class="level">情绪 {{ beat.emotional_level }}/10</span>
              <span class="task">{{ beat.dramatic_task }}</span>
            </li>
          </ol>
        </section>
        <section v-if="brief?.narrative_anchors?.length">
          <ul class="anchors">
            <li v-for="(anchor, index) in brief?.narrative_anchors" :key="index">{{ anchor }}</li>
          </ul>
        </section>
        <section v-if="brief?.director_notes_by_stage && Object.keys(brief.director_notes_by_stage).length">
          <dl class="facts">
            <template v-for="(note, stage) in brief?.director_notes_by_stage" :key="stage">
              <dt>{{ summary?.steps.find(step => step.name === stage)?.name_zh || stage }}</dt>
              <dd>{{ note }}</dd>
            </template>
          </dl>
        </section>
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
import uiPill from "@code2verse/node-shared/uiPill";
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
const billing = computed(() => run.billingModeLabels[run.directorRoute?.mode ?? ""] ?? "");
const directorLabel = computed(() =>
  billing.value ? t`总导演 · ${directorModel.value} · ${billing.value}` : t`总导演 · ${directorModel.value}`);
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
  if (!s) return "plain";
  if (s.state === "running") return "live";
  if (waitingLabel.value) return "warn";
  if (s.delivered) return "ok";
  if (s.stopKind || s.state === "stopped" || s.state === "failed") return "bad";
  return lastDoneStep.value ? "ok" : "plain";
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
  gap: 12px;
  height: 44px;
  padding: 0 16px;
  border-bottom: 1px solid var(--uiLine);
  color: var(--uiMuted);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  container-type: inline-size;

  .projectTitle {
    flex: 0 1 auto;
    min-width: 72px;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--uiInk);
    font-size: 14px;
    font-weight: 600;
  }

  .mode {
    flex: none;
    font-weight: 550;
  }

  .status {
    flex: none;
    max-width: 45%;
  }

  .meta {
    flex: 0 40 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--uiFaint);

    .billing { margin-inline-start: 6px; }

    .mono {
      color: var(--uiMuted);
      font-family: var(--uiMono);
      font-variant-numeric: tabular-nums;
    }
  }

  .headerButton {
    flex: none;
    height: 28px;
    margin: 0;
    padding: 0 8px;
    color: var(--uiMuted);
    font-weight: 550;

    &:hover { color: var(--uiInk); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }

    &:first-of-type {
      margin-inline-start: auto;
    }
  }

  // 窄栏先让出模型与花费（花费在故事板工具条上也有），再让出运行方式，标题和状态始终完整可读。
  @container (max-width: 620px) {
    .meta { display: none; }
  }

  @container (max-width: 470px) {
    .status { flex: 0 1 auto; min-width: 64px; }
    .mode { display: none; }
  }
}

.directorNotes {
  max-height: 60vh;
  margin: -4px;
  padding: 4px;
  overflow-y: auto;
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.6;
  overflow-wrap: anywhere;
  scrollbar-gutter: stable;

  h4 {
    margin: 0 0 8px;
    color: var(--uiInk);
    font-size: 14px;
    font-weight: 600;
  }

  section + section {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--uiLine);
  }

  .lead {
    .logline {
      margin: 0;
      color: var(--uiInk);
    }

    .constraints {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      margin: 6px 0 0;
      color: var(--uiMuted);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
    }
  }

  .facts {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: 6px 16px;
    margin: 0;

    dt {
      color: var(--uiMuted);
      font-size: 12px;
      font-weight: 550;
      line-height: 20.8px;
    }

    dd { margin: 0; }

    .motifs {
      display: flex;
      flex-wrap: wrap;
      gap: 0 12px;
    }
  }

  .sceneBeats {
    display: grid;
    gap: 2px;
    margin: 12px 0 0;
    padding: 0;
    list-style: none;

    li {
      display: grid;
      grid-template-columns: max-content max-content minmax(0, 1fr);
      gap: 0 12px;
      align-items: baseline;
      padding: 4px 8px;
      border-radius: var(--ui-radius);

      strong {
        color: var(--uiInk);
        font-weight: 550;
      }

      .level {
        color: var(--uiMuted);
        font-family: var(--uiMono);
        font-size: 12px;
        font-variant-numeric: tabular-nums;
      }

      &.climax {
        background: color-mix(in srgb, var(--uiLive) 9%, transparent);

        strong, .level { color: var(--uiLive); }
      }
    }
  }

  .anchors {
    display: grid;
    gap: 6px;
    margin: 0;
    padding-inline-start: 16px;

    li::marker { color: var(--uiFaint); }
  }
}
</style>
