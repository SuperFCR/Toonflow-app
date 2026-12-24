<template>
  <header ref="header" class="projectHeader" :class="folds">
    <strong class="projectTitle" :title="title">{{ title }}</strong>
    <span v-if="summary?.runMode && summary.runMode !== 'default'" class="mode">{{ run.runModeLabels[summary.runMode] }}</span>
    <uiPill v-if="summary" class="status" :tone="status.tone" :text="status.text" :title="status.text" />
    <button v-if="openCount" type="button" class="todoLink" title="看看有哪些地方等你处理" @click="run.setActiveTab('unfinished')">
      待办 <uiNumber class="mono" :value="openCount" />
    </button>
    <el-button
      v-if="summary?.state === 'running' && (run.runLock.stoppable || run.stopping)"
      class="headerButton stop"
      text
      size="small"
      :icon="IconPlayerStop"
      :disabled="!run.canStop"
      aria-label="停止制作"
      title="停止制作：做完的步骤都保留"
      @click="run.stopRun"><span class="word">停止制作</span></el-button>
    <span v-if="directorModel" class="meta" :title="directorLabel">
      总导演 <span class="mono">{{ directorModel }}</span><span v-if="billing" class="billing">{{ billing }}</span>
    </span>
    <span v-if="run.runSpend" class="meta" :title="spendDetail">
      花费 <span class="mono">{{ formatUsdAmount(run.runSpend.knownUsd) }}</span><template v-if="run.runSpend.unknownCount"> · 另有 {{ run.runSpend.unknownCount }} 项待定</template>
    </span>
    <span class="gap" aria-hidden="true" />
    <el-popover v-if="brief || spine" trigger="click" placement="bottom-end" :width="420">
      <template #reference>
        <el-button class="headerButton" text size="small" :icon="IconNotebook" aria-label="导演手记" title="导演手记"><span class="word">导演手记</span></el-button>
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
    <el-button v-if="run.scriptSummary?.linesCount" class="headerButton" text size="small" :icon="IconFileText" aria-label="剧本成果" title="剧本成果"
      @click="run.scriptResultsVisible = true"><span class="word">剧本成果</span></el-button>
  </header>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch, watchEffect } from "vue";
import { IconFileText, IconNotebook, IconPlayerStop } from "@tabler/icons-vue";
import { t, translate } from "@code2verse/i18n/vue";
import { formatUsdAmount } from "@code2verse/node-shared/c2dCost";
import { sceneLabel } from "@code2verse/node-shared/c2dLabels";
import uiNumber from "@code2verse/node-shared/uiNumber";
import uiPill from "@code2verse/node-shared/uiPill";
import { useStudioRunStore } from "@/stores/studioRun";
import { projectStatus } from "@/components/agent/conversation/progressReply";

const run = useStudioRunStore();
// Loads once per project and again after a project reset clears it.
watchEffect(() => { void run.loadDirectorRoute(run.activeProjectId); });

const summary = computed(() => run.runSummary);
const brief = computed(() => summary.value?.productionBrief);
const spine = computed(() => summary.value?.episodeSpine);
const title = computed(() => run.projectTitle || run.activeProjectId);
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

const status = computed(projectStatus);
const openCount = computed(() => run.todo?.counts.open ?? 0);

// What gives way when the header is short, measured rather than guessed: the director model and the spend first (the
// spend is on the story bar too), then the run mode, 待办 and the stop word (the pane tab and the run card have them),
// then the button words. The title and the status are cut only when nothing else is left.
const foldSteps = ["foldMeta", "foldExtras", "foldWords"] as const;
const foldLevel = ref(0);
const folds = computed(() => foldSteps.slice(0, foldLevel.value));
const header = useTemplateRef<HTMLElement>("header");

function crowded(el: HTMLElement) {
  const cut = (node: Element | null) => !!node && node.scrollWidth > node.clientWidth + 1;
  return el.scrollWidth > el.clientWidth + 1 || cut(el.querySelector(".projectTitle")) || [...el.querySelectorAll(".meta")].some(cut);
}

async function fit() {
  const el = header.value;
  if (!el) return;
  for (let level = 0; level <= foldSteps.length; level++) {
    foldLevel.value = level;
    await nextTick();
    if (!crowded(el)) return;
  }
}

let frame = 0;
const refit = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => void fit()); };
const resize = new ResizeObserver(refit);
onMounted(() => { if (header.value) resize.observe(header.value); refit(); });
onBeforeUnmount(() => { resize.disconnect(); cancelAnimationFrame(frame); });
watch(() => [title.value, status.value.text, summary.value?.runMode, summary.value?.state, openCount.value, directorModel.value, billing.value,
  run.runSpend, run.runLock.stoppable, run.stopping, run.scriptSummary?.linesCount, !!(brief.value || spine.value)], refit, { flush: "post" });
</script>

<style scoped lang="scss">
.projectHeader {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 12px;
  height: 48px;
  padding: 0 16px;
  border-bottom: 1px solid var(--uiLine);
  color: var(--uiMuted);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;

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
    flex: none;
    overflow: hidden;
    color: var(--uiFaint);

    .billing { margin-inline-start: 6px; }
    .mono { color: var(--uiMuted); }
  }

  .mono {
    font-family: var(--uiMono);
    font-variant-numeric: tabular-nums;
  }

  .gap { flex: 1 0 0; margin-inline-start: -12px; }

  .todoLink {
    flex: none;
    height: 28px;
    margin-inline: -6px;
    padding: 0 6px;
    border: 0;
    border-radius: var(--ui-radius);
    background: none;
    color: var(--uiInk);
    font: inherit;
    font-weight: 550;
    cursor: pointer;
    transition: background-color var(--uiFast), color var(--uiFast);

    &:hover { background: var(--el-fill-color-light); color: var(--uiLive); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
  }

  .headerButton {
    flex: none;
    height: 28px;
    margin: 0;
    padding: 0 8px;
    color: var(--uiMuted);
    font-weight: 550;

    :deep(.el-icon) { font-size: 16px; }
    &:hover { color: var(--uiInk); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
    &.stop:hover { color: var(--uiBad); }
  }

  // Fold steps, set by fit() in order.
  &.foldMeta .meta { display: none; }

  &.foldExtras {
    .mode, .todoLink, .stop .word { display: none; }
    .stop :deep(.el-icon + span) { margin-inline-start: 0; }
  }

  &.foldWords .headerButton {
    .word { display: none; }
    :deep(.el-icon + span) { margin-inline-start: 0; }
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
