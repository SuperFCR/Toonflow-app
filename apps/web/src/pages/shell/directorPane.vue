<template>
  <div class="agentConversation directorPane">
    <projectHeader />
    <div ref="scroller" class="timeline" role="log" aria-label="总导演时间线" tabindex="0" @scroll="trackScroll">
      <div ref="content" class="timelineContent">
        <template v-for="item in items" :key="item.key">
          <stageMilestone v-if="item.kind === 'run'" :entry="item.entry" :latest="item.latest" :order="item.order" />
          <template v-else-if="item.kind === 'progress'">
            <p class="turn user"><strong>你</strong>{{ item.question }}</p>
            <p class="turn studio"><strong>进度问答</strong>{{ item.answer }}</p>
          </template>
          <p v-else class="turn" :class="item.role"><strong>{{ item.role === "user" ? "你" : item.role === "studio" ? "Studio" : "总导演" }}</strong>{{ item.text }}</p>
        </template>

        <p v-if="data?.notice" class="turn notice"><strong>总导演</strong>{{ locale === "en" && data.notice.english || data.notice.text }}</p>
        <div v-if="data?.notice?.imageCount && !director.question && !director.retrying && !action" class="quickReplies">
          <el-button type="primary" plain size="small" @click="director.send(translate('查看图片估价'), 'quote')">
            查看 {{ data.notice.imageCount }} 张图的估价
          </el-button>
          <el-button size="small" @click="director.send(translate('暂不重试'), 'defer')">暂不重试</el-button>
        </div>
        <directorProposal v-if="run.pendingApproval" :key="run.pendingApproval.approval_id" :approval="run.pendingApproval" />
        <template v-if="!director.question && action">
          <directorRetry v-if="action.kind === 'retry'" :key="data?.turnId ?? ''" :cards="action.cards" :signedQuotes="action.quotes" />
          <el-button v-else-if="action.approvalId === run.pendingApproval?.approval_id && !run.approvalStale"
            class="reviewButton" type="primary" size="small" :disabled="run.projectReadOnly" @click="reviewApproval">
            {{ action.kind === "directive" ? "查看修改指令和估价" : "查看所选方案和估价" }}
          </el-button>
        </template>
        <template v-if="director.question">
          <p class="turn user"><strong>你</strong>{{ director.question }}</p>
          <p v-if="!director.partial" class="turn muted" role="status">{{ director.status }}</p>
          <details v-if="director.thinking" class="thinking" :open="!director.partial">
            <summary>思考摘要</summary>
            <p>{{ director.thinking }}</p>
          </details>
          <p v-if="director.partial" class="turn director"><strong>总导演</strong>{{ director.partial }}</p>
        </template>
        <p v-else-if="director.error" class="turn alert" role="alert">{{ director.error }}</p>
        <p v-if="director.retryResult" class="turn" role="status">{{ director.retryResult }}</p>
      </div>
    </div>
    <messageInput c2d active :directory="workspaceStore.project?.directory" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { locale, translate } from "@code2verse/i18n/vue";
import messageInput from "@/components/agent/conversation/messageInput.vue";
import directorRetry from "@/components/agent/conversation/directorRetry.vue";
import { serverStamp } from "@/stores/runActivity";
import { useStudioRunStore, type PastRunEntry } from "@/stores/studioRun";
import { useWorkspaceStore } from "@/stores/workspace";
import directorProposal from "./directorProposal.vue";
import projectHeader from "./projectHeader.vue";
import stageMilestone from "./stageMilestone.vue";

type Item =
  | { kind: "run"; key: string; at: number; entry: PastRunEntry | null; latest: boolean; order: number }
  | { kind: "turn"; key: string; at: number; role: "user" | "director" | "studio"; text: string }
  | { kind: "progress"; key: string; at: number; question: string; answer: string };

const run = useStudioRunStore();
const workspaceStore = useWorkspaceStore();
const director = run.director;
const data = computed(() => director.data);
const action = computed(() => data.value?.action);

// One time axis: runs by their server start, turns by when this session first saw them (see studioRun), progress
// answers by when they were asked. Equal times keep the insertion order, so untimed runs and turns stay in front.
const items = computed(() => {
  const summary = run.runSummary?.projectId === run.activeProjectId ? run.runSummary : null;
  const runs = summary?.runs ?? [];
  const at = (value?: string | null) => serverStamp(value) || -Infinity;
  const list: Item[] = runs.slice(0, -1).map((entry, index) =>
    ({ kind: "run", key: `run-${index}`, at: at(entry.startedAt), entry, latest: false, order: index + 1 }));
  data.value?.turns.forEach((turn, index) =>
    list.push({ kind: "turn", key: `turn-${index}`, at: director.stamps[index] ?? -Infinity, ...turn }));
  if (summary && (runs.length || summary.state === "running" || summary.stoppedReason_zh || summary.steps.some(step => step.outcome || step.status))) {
    list.push({ kind: "run", key: "run-latest", at: at(runs.at(-1)?.startedAt), entry: runs.at(-1) ?? null, latest: true, order: runs.length });
  }
  run.progressLog.forEach((entry, index) => list.push({ kind: "progress", key: `progress-${index}`, ...entry }));
  return list.sort((a, b) => a.at === b.at ? 0 : a.at - b.at);
});

function reviewApproval() {
  const choice = action.value;
  if (!choice || choice.kind === "retry" || choice.approvalId !== run.pendingApproval?.approval_id || run.approvalStale) return;
  if (choice.kind === "directive") return run.respondToApproval({ directive: choice.directive });
  const option = run.pendingApproval.options.find(o => o.id === choice.optionId);
  if (option) run.respondToApproval({ option });
}

// Stay at the newest entry unless the reader scrolled up; any growth of the content or the viewport follows it.
const scroller = useTemplateRef("scroller");
const content = useTemplateRef("content");
const following = ref(true);
function trackScroll() {
  const el = scroller.value!;
  following.value = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
}
function followBottom() {
  const el = scroller.value;
  if (el && following.value) el.scrollTop = el.scrollHeight;
}
watch([scroller, content], ([outer, inner], _, cleanup) => {
  if (!outer || !inner) return;
  const observer = new ResizeObserver(followBottom);
  observer.observe(outer);
  observer.observe(inner);
  cleanup(() => observer.disconnect());
});
watch(() => director.question, value => { if (value) following.value = true; });
watch(() => run.progressLog.length, () => { following.value = true; });
</script>

<style scoped lang="scss">
.directorPane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;

  .timeline {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;

    .timelineContent {
      padding: 4px 16px 12px;
    }
  }

  .turn {
    margin: 12px 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: 14px;
    line-height: 1.75;

    strong {
      display: block;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }

    &.user {
      width: fit-content;
      max-width: 82%;
      margin-inline-start: auto;
      padding: 6px 14px;
      border-radius: 12px 12px 2px 12px;
      background: var(--el-fill-color);
    }

    &.studio {
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--el-fill-color-lighter);
      font-size: 13px;
    }

    &.notice {
      padding-inline-start: 12px;
      border-inline-start: 3px solid var(--el-color-warning);
    }

    &.muted { color: var(--el-text-color-secondary); }
    &.alert { color: var(--el-color-warning); }
  }

  .thinking {
    color: var(--el-text-color-secondary);
    font-size: 13px;

    p {
      margin: 6px 0 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  }

  .quickReplies {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    .el-button { margin: 0; }
  }

  .directorProposal, .directorRetry, .reviewButton {
    margin: 12px 0;
  }
}
</style>
