<template>
  <section
    v-if="hasRecord"
    class="runRecordCard"
    :class="{ collapsed: studioRunStore.runRecordCollapsed }"
    aria-label="运行记录">
    <div class="recordHeader" @click="toggleCollapsed">
      <div class="headerLeft">
        <button
          type="button"
          class="chevronBtn"
          :aria-expanded="!studioRunStore.runRecordCollapsed"
          :aria-label="studioRunStore.runRecordCollapsed ? '展开运行记录' : '收起运行记录'">
          <icon-chevron-right v-if="studioRunStore.runRecordCollapsed" :size="15" aria-hidden="true" />
          <icon-chevron-down v-else :size="15" aria-hidden="true" />
        </button>
        <strong class="recordTitle">运行记录</strong>
        <span v-if="summary?.runMode && summary.runMode !== 'default'" class="modePill">{{ studioRunStore.runModeLabels[summary.runMode] }}</span>
        <span class="statusPill" :class="overallStatusTone">{{ overallStatusText }}</span>
      </div>

      <div class="headerActions" @click.stop>
        <button v-if="studioRunStore.scriptSummary?.linesCount" type="button" class="quickLink"
          @click="studioRunStore.scriptResultsVisible = true">剧本成果</button>
        <button
          v-if="hasFilm"
          type="button"
          class="quickLink filmLink"
          @click="studioRunStore.setActiveTab('film')">
          查看成片
        </button>
        <button
          v-if="unfinishedCount > 0"
          type="button"
          class="quickLink listLink"
          @click="studioRunStore.setActiveTab('unfinished')">
          清单 {{ unfinishedCount }} 条
        </button>
        <button type="button" class="collapseWord" @click="toggleCollapsed">
          {{ studioRunStore.runRecordCollapsed ? "展开" : "收起" }}
        </button>
      </div>
    </div>

    <div v-show="!studioRunStore.runRecordCollapsed" :key="pending?.approval_id" class="recordBody">
      <div v-if="!pending && stopReasonText" class="stopBanner" role="alert">
        <strong class="stopTitle">停下原因{{ summary?.stopKind_zh ? `（${summary.stopKind_zh}）` : "" }}：</strong>
        <span class="stopMsg">{{ stopReasonText }}</span>
      </div>

      <details v-if="brief || spine" class="directorNotes">
        <summary><strong>导演手记</strong> · {{ brief?.logline_and_tone || spine?.arc_summary }}</summary>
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
      </details>

      <ul v-if="visibleSteps.length" class="stepsList" aria-label="各步骤进度与结局">
        <li
          v-for="step in visibleSteps"
          :key="step.name"
          class="stepRow"
          :class="stepTone(step)">
          <span class="stepDot" aria-hidden="true" />
          <span class="stepName">{{ step.name_zh }}</span>
          <span v-if="sentBackNoteOf(step.name)" class="sentBackTag">{{ sentBackNoteOf(step.name) }}</span>
          <span class="stepOutcome">{{ stepOutcomeLabel(step) }}</span>
        </li>
      </ul>

      <div v-if="showResultFooter" class="resultFooter">
        <span class="resultLabel">结果：</span>
        <button
          v-if="hasFilm"
          type="button"
          class="resultJump"
          @click="studioRunStore.setActiveTab('film')">
          成片已就绪（点此在右栏播放）
        </button>
        <span v-else class="resultMuted">暂无成片</span>
        <span class="resultSep">·</span>
        <button
          v-if="unfinishedCount > 0"
          type="button"
          class="resultJump warnJump"
          @click="studioRunStore.setActiveTab('unfinished')">
          清单 {{ unfinishedCount }} 条（点此查看并定位）
        </button>
        <span v-else class="resultMuted">清单 0 条</span>
        <template v-if="remindersCount > 0">
          <span class="resultSep">·</span>
          <button
            type="button"
            class="resultJump"
            @click="studioRunStore.setActiveTab('unfinished')">
            提醒 {{ remindersCount }} 条
          </button>
        </template>
      </div>
    </div>
    <directorProposal v-if="pending" :key="pending.approval_id" :approval="pending" />
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { translate } from "@code2verse/i18n/vue";
import { sceneLabel } from "@code2verse/node-shared/c2dLabels";
import directorProposal from "./directorProposal.vue";
import { IconChevronDown, IconChevronRight } from "@tabler/icons-vue";
import { useStudioRunStore, type RunSummaryStep } from "@/stores/studioRun";

const studioRunStore = useStudioRunStore();

const summary = computed(() => studioRunStore.runSummary);
const pending = computed(() => studioRunStore.pendingApproval);
const brief = computed(() => summary.value?.productionBrief);
const spine = computed(() => summary.value?.episodeSpine);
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
const waitingLabel = computed(() => {
  if (summary.value?.stopKind === "needs_clarification") return translate("等待补充信息");
  if (summary.value?.stopKind === "awaiting_approval") return translate("等待确认方案");
  return "";
});
const unfinishedCount = computed(() => summary.value?.unfinished?.affecting?.length ?? 0);
const remindersCount = computed(() => summary.value?.unfinished?.reminders?.length ?? 0);
const hasFilm = computed(() => Boolean(studioRunStore.hasFinalMp4 || summary.value?.delivery?.filmUrl));

const visibleSteps = computed<RunSummaryStep[]>(() => {
  const list = summary.value?.steps ?? [];
  const currentSet = new Set(summary.value?.current ?? []);
  return list.filter(step => {
    if (!step.optional) return true;
    return Boolean(step.outcome || step.status || currentSet.has(step.name));
  });
});

const hasRecord = computed(() => {
  const s = summary.value;
  if (!s) return false;
  if (studioRunStore.scriptSummary?.linesCount) return true;
  if (s.runMode === "auto" || s.runMode === "ask" || pending.value || brief.value || spine.value) return true;
  return Boolean(
    s.state === "running" ||
    s.stoppedReason_zh ||
    visibleSteps.value.some(step => Boolean(step.outcome || step.status)),
  );
});

const stopReasonText = computed(() => {
  const s = summary.value;
  if (!s || s.state === "running") return "";
  if (s.stopKind || s.state === "stopped" || s.state === "failed") {
    return s.stoppedReason_zh || "";
  }
  return "";
});

const lastDoneStepZh = computed(() => {
  const done = visibleSteps.value.filter(s => s.result === "passed" || s.result === "degraded");
  return done.at(-1)?.name_zh || "";
});

const overallStatusTone = computed(() => {
  const s = summary.value;
  if (!s) return "neutral";
  if (s.state === "running") return "running";
  if (waitingLabel.value) return "waiting";
  if (s.delivered) return "ok";
  if (s.stopKind || s.state === "stopped" || s.state === "failed") return "stopped";
  if (lastDoneStepZh.value) return "ok";
  return "neutral";
});

const overallStatusText = computed(() => {
  const s = summary.value;
  if (!s) return "暂无运行";
  if (s.state === "running") {
    const where = s.current_zh?.join(" / ") || s.stage_zh || "";
    return where ? `正在跑：${where}` : "正在运行";
  }
  if (waitingLabel.value) return waitingLabel.value;
  if (s.delivered) {
    return unfinishedCount.value > 0 ? `已交片（清单 ${unfinishedCount.value} 条）` : "已交片";
  }
  if (s.stopKind_zh) return `已停下：${s.stopKind_zh}`;
  if (s.state === "stopped") return "已停下";
  if (s.state === "failed") return "上次未完成";
  if (lastDoneStepZh.value) return `已完成到 ${lastDoneStepZh.value}`;
  return "尚未运行";
});

const showResultFooter = computed(() => {
  const s = summary.value;
  if (!s || s.state === "running" || pending.value) return false;
  return Boolean(s.delivered || s.terminated || hasFilm.value || unfinishedCount.value > 0 || lastDoneStepZh.value);
});

const sentBackMap = computed(() => {
  const map = new Map<string, string>();
  for (const row of summary.value?.sentBack ?? []) {
    if (!row.by) continue;
    const target = row.to_zh || "上游";
    map.set(row.by, `退回 ${target} 修过一次`);
  }
  return map;
});

function sentBackNoteOf(stepName: string): string {
  return sentBackMap.value.get(stepName) || "";
}

function stepTone(step: RunSummaryStep): string {
  const currentSet = new Set(summary.value?.current ?? []);
  if (currentSet.has(step.name) || step.status === "running") return "isRunning";
  if (step.outcome === "degraded" || step.result === "degraded") return "isDegraded";
  if (step.outcome === "pass" || step.result === "passed") return "isPass";
  if (step.outcome || step.result === "failed") return "isStopped";
  return "isIdle";
}

function stepOutcomeLabel(step: RunSummaryStep): string {
  if (step.outcome_zh) {
    if (step.outcome === "degraded" && step.items > 0) {
      return `${step.outcome_zh}（${step.items} 项）`;
    }
    return step.outcome_zh;
  }
  if (step.status === "running") return "进行中";
  if (step.status === "passed") return "通过";
  if (step.status === "skipped") return "已跳过";
  if (step.status === "failed") return "未通过";
  return "未执行";
}

function toggleCollapsed() {
  studioRunStore.setRunRecordCollapsed(!studioRunStore.runRecordCollapsed);
}
</script>

<style scoped lang="scss">
.runRecordCard {
  flex-shrink: 0;
  border-bottom: 1px solid var(--el-border-color-light);
  border-radius: inherit;
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
  background: color-mix(in srgb, var(--el-bg-color-overlay) 95%, var(--el-fill-color-lighter));
  overflow: hidden;

  .recordHeader {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    cursor: pointer;
    user-select: none;

    &:hover {
      background: var(--el-fill-color-lighter);
    }
  }

  .headerLeft {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex-wrap: wrap;

    .chevronBtn {
      display: grid;
      place-items: center;
      width: 20px;
      height: 20px;
      padding: 0;
      border: 0;
      border-radius: 4px;
      background: transparent;
      color: var(--el-text-color-secondary);
      cursor: pointer;
    }

    .recordTitle {
      font-size: 13px;
      font-weight: 600;
      color: var(--el-text-color-primary);
    }

    .modePill {
      padding: 1px 6px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--el-color-primary) 16%, transparent);
      color: var(--el-color-primary);
      font-size: 11px;
      font-weight: 500;
    }

    .statusPill {
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 500;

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
  }

  .headerActions {
    display: flex;
    max-width: 100%;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;

    .quickLink {
      padding: 2px 8px;
      border-radius: 6px;
      border: 1px solid var(--el-border-color);
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      font: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;

      &:hover {
        border-color: var(--el-color-primary);
        color: var(--el-color-primary);
      }

      &.filmLink {
        border-color: color-mix(in srgb, #10b981 45%, var(--el-border-color));
        color: #10b981;
      }

      &.listLink {
        border-color: color-mix(in srgb, #f59e0b 45%, var(--el-border-color));
        color: #f59e0b;
      }
    }

    .collapseWord {
      padding: 2px 4px;
      border: 0;
      background: transparent;
      color: var(--el-text-color-secondary);
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
  }

  .recordBody {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 12px 10px;
    border-top: 1px solid var(--el-border-color-lighter);
    max-height: min(25vh, 300px);
    overflow-y: auto;

    .directorNotes {
      font-size: 12px;
      line-height: 1.6;
      color: var(--el-text-color-regular);
      overflow-wrap: anywhere;

      summary {
        cursor: pointer;
        color: var(--el-text-color-primary);
      }

      &:not([open]) summary {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      p, .constraints, .sceneBeats { margin: 5px 0 0 14px; }

      .constraints {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        span {
          background: var(--el-fill-color-light);
          padding: 1px 6px;
          border-radius: 4px;
        }
      }

      .sceneBeats {
        list-style: none;
        padding: 0;
        li {
          border-inline-start: 2px solid var(--el-border-color);
          padding: 2px 8px;
          &.climax {
            border-color: var(--el-color-primary);
            background: var(--el-color-primary-light-9);
          }
        }
      }
    }
  }

  .stopBanner {
    padding: 7px 10px;
    border-radius: 7px;
    border: 1px solid color-mix(in srgb, var(--el-color-danger) 38%, transparent);
    background: color-mix(in srgb, var(--el-color-danger) 10%, transparent);
    font-size: 12px;
    line-height: 1.55;
    color: var(--el-text-color-primary);

    .stopTitle {
      color: var(--el-color-danger);
    }

    .stopMsg {
      word-break: break-word;
    }
  }

  .stepsList {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 4px;

    .stepRow {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 3px 6px;
      border-radius: 5px;
      font-size: 12px;

      .stepDot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        flex-shrink: 0;
        background: var(--el-text-color-placeholder);
      }

      .stepName {
        font-weight: 500;
        color: var(--el-text-color-primary);
      }

      .sentBackTag {
        padding: 0 6px;
        border-radius: 4px;
        background: color-mix(in srgb, #f59e0b 16%, transparent);
        color: #f59e0b;
        font-size: 11px;
      }

      .stepOutcome {
        margin-left: auto;
        color: var(--el-text-color-secondary);
        white-space: nowrap;
      }

      &.isPass {
        .stepDot {
          background: #10b981;
        }

        .stepOutcome {
          color: #10b981;
        }
      }

      &.isDegraded {
        .stepDot {
          background: #f59e0b;
        }

        .stepOutcome {
          color: #f59e0b;
          font-weight: 500;
        }
      }

      &.isRunning {
        background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);

        .stepDot {
          background: var(--el-color-primary);
        }

        .stepOutcome {
          color: var(--el-color-primary);
          font-weight: 600;
        }
      }

      &.isStopped {
        background: color-mix(in srgb, var(--el-color-danger) 8%, transparent);

        .stepDot {
          background: var(--el-color-danger);
        }

        .stepOutcome {
          color: var(--el-color-danger);
          font-weight: 500;
        }
      }

      &.isIdle {
        opacity: 0.62;
      }
    }
  }

  .resultFooter {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    padding-top: 6px;
    border-top: 1px dashed var(--el-border-color-lighter);
    font-size: 12px;

    .resultLabel,
    .resultMuted,
    .resultSep {
      color: var(--el-text-color-secondary);
    }

    .resultJump {
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--el-color-primary);
      font: inherit;
      font-weight: 500;
      cursor: pointer;

      &:hover {
        text-decoration: underline;
      }

      &.warnJump {
        color: #f59e0b;
      }
    }
  }
}
</style>
