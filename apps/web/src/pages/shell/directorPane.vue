<template>
  <div class="agentConversation directorPane">
    <projectHeader />
    <div ref="scroller" class="timeline" role="log" aria-label="总导演时间线" tabindex="0" @scroll="trackScroll">
      <div ref="content" class="timelineContent">
        <transition-group name="uiRise" :css="armed">
          <div v-for="item in items" :key="item.key" class="entry">
            <div v-if="item.kind === 'past'" class="pastRuns">
              <button v-if="item.hidden.length" type="button" class="earlierToggle" :class="{ open: showEarlier }"
                :aria-expanded="showEarlier" @click="toggleEarlier">
                <icon-chevron-down :size="14" :stroke-width="1.75" aria-hidden="true" />
                <transition name="uiSwap" mode="out-in">
                  <span v-if="showEarlier" key="less">收起</span>
                  <span v-else key="more">更早的 {{ item.hidden.length }} 轮</span>
                </transition>
              </button>
              <uiFold :open="showEarlier">
                <stageMilestone v-for="past in item.hidden" :key="past.order" :entry="past.entry" :latest="false" :order="past.order" />
              </uiFold>
              <transition-group name="uiRow" tag="ol" class="shownRuns">
                <li v-for="past in item.shown" :key="past.order" class="uiRow">
                  <div><stageMilestone :entry="past.entry" :latest="false" :order="past.order" /></div>
                </li>
              </transition-group>
            </div>
            <stageMilestone v-else-if="item.kind === 'run'" :entry="item.entry" :latest="item.latest" :order="item.order" />
            <template v-else-if="item.kind === 'progress'">
              <div class="turn user"><strong class="author">你</strong><p class="text">{{ item.question }}</p></div>
              <div class="turn studio"><strong class="author">{{ item.by === "previs" ? "3D 预演" : "进度问答" }}</strong><p class="text">{{ item.answer }}</p></div>
            </template>
            <div v-else class="turn" :class="item.role">
              <strong class="author">{{ item.role === "user" ? "你" : item.role === "studio" ? "Studio" : "总导演" }}</strong>
              <template v-if="item.role === 'director'">
                <uiFold :open="!!item.live && !item.text">
                  <p class="status" role="status">
                    <transition name="uiSwap" mode="out-in"><span :key="director.status" class="uiShimmer">{{ director.status }}</span></transition>
                  </p>
                </uiFold>
                <uiFold :open="!!item.live && !!director.thinking">
                  <div class="thinking">
                    <button type="button" class="thinkingToggle" :class="{ open: thinkingOpen }" :aria-expanded="thinkingOpen"
                      @click="thinkingPinned = !thinkingOpen">
                      <icon-chevron-down :size="14" :stroke-width="1.75" aria-hidden="true" />思考摘要
                    </button>
                    <uiFold :open="thinkingOpen"><p class="thinkingText">{{ director.thinking }}</p></uiFold>
                  </div>
                </uiFold>
              </template>
              <p v-if="item.text" class="text">{{ item.text }}<transition name="uiSwap"><i v-if="item.live" class="caret" aria-hidden="true" /></transition></p>
            </div>
          </div>
        </transition-group>

        <transition name="uiRise" :css="armed">
          <div v-if="data?.notice" class="toned notice">
            <uiStateIcon state="warn" />
            <p><strong class="author">总导演</strong>{{ locale === "en" && data.notice.english || data.notice.text }}</p>
          </div>
        </transition>
        <transition name="uiRise" :css="armed">
          <div v-if="data?.notice?.imageCount && !director.question && !director.retrying && !action" class="quickReplies">
            <el-button class="uiInkButton" size="small" @click="director.send(translate('查看图片估价'), 'quote')">
              查看 {{ data.notice.imageCount }} 张图的估价
            </el-button>
            <el-button size="small" round @click="director.send(translate('暂不重试'), 'defer')">暂不重试</el-button>
          </div>
        </transition>
        <directorProposal v-if="run.pendingApproval" :key="run.pendingApproval.approval_id" :approval="run.pendingApproval" />
        <template v-if="!director.question && action">
          <directorRetry v-if="action.kind === 'retry'" :key="data?.turnId ?? ''" :cards="action.cards" :signedQuotes="action.quotes" />
          <transition v-else name="uiRise" :css="armed" appear>
            <el-button v-if="action.approvalId === run.pendingApproval?.approval_id && !run.approvalStale"
              class="reviewButton uiInkButton" size="small" :disabled="run.projectReadOnly" @click="reviewApproval">
              {{ action.kind === "directive" ? "查看修改指令和估价" : "查看所选方案和估价" }}
            </el-button>
          </transition>
        </template>
        <transition name="uiRise" :css="armed">
          <p v-if="!director.question && director.error" class="toned alert" role="alert">
            <uiStateIcon state="warn" /><span>{{ director.error }}</span>
          </p>
        </transition>
        <transition name="uiRise" :css="armed">
          <p v-if="director.retryResult" class="toned" role="status">{{ director.retryResult }}</p>
        </transition>
      </div>
    </div>
    <messageInput c2d active :directory="workspaceStore.project?.directory" />
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, useTemplateRef, watch } from "vue";
import { IconChevronDown } from "@tabler/icons-vue";
import { locale, translate } from "@code2verse/i18n/vue";
import type { FocusTarget } from "@code2verse/server/directorStream";
import uiFold from "@code2verse/node-shared/uiFold";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import messageInput from "@/components/agent/conversation/messageInput.vue";
import directorRetry from "@/components/agent/conversation/directorRetry.vue";
import { serverStamp } from "@/stores/runActivity";
import { useStudioRunStore, type PastRunEntry } from "@/stores/studioRun";
import { useWorkspaceStore } from "@/stores/workspace";
import directorProposal from "./directorProposal.vue";
import projectHeader from "./projectHeader.vue";
import stageMilestone from "./stageMilestone.vue";

type PastRun = { entry: PastRunEntry; order: number };
type Item =
  | { kind: "past"; key: string; at: number; hidden: PastRun[]; shown: PastRun[] }
  | { kind: "run"; key: string; at: number; entry: PastRunEntry | null; latest: boolean; order: number }
  | { kind: "turn"; key: string; at: number; role: "user" | "director" | "studio"; text: string; live?: boolean }
  | { kind: "progress"; key: string; at: number; question: string; answer: string; by?: "previs" };

const run = useStudioRunStore();
const workspaceStore = useWorkspaceStore();
const director = run.director;
const data = computed(() => director.data);
const action = computed(() => data.value?.action);

// One time axis: the latest run by its server start, turns by when this session first saw them (see studioRun),
// progress answers by when they were asked. Equal times keep the insertion order, so untimed turns stay in front.
// Earlier runs gather into one group just above the latest run: the last two shown, the rest folded away.
// The question in flight and its streamed reply take the keys their saved turns will get, so they settle in place.
const items = computed(() => {
  const summary = run.runSummary?.projectId === run.activeProjectId ? run.runSummary : null;
  const runs = summary?.runs ?? [];
  const at = (value?: string | null) => serverStamp(value) || -Infinity;
  const turns = data.value?.turns ?? [];
  const list: Item[] = turns.map((turn, index) =>
    ({ kind: "turn", key: `turn-${index}`, at: director.stamps[index] ?? -Infinity, ...turn }));
  if (summary && (runs.length || summary.state === "running" || summary.stoppedReason_zh || summary.steps.some(step => step.outcome || step.status))) {
    const latestAt = at(runs.at(-1)?.startedAt);
    const past = runs.slice(0, -1).map((entry, index) => ({ entry, order: index + 1 }));
    if (past.length) list.push({ kind: "past", key: `past-${run.activeProjectId}`, at: latestAt, hidden: past.slice(0, -2), shown: past.slice(-2) });
    list.push({ kind: "run", key: "run-latest", at: latestAt, entry: runs.at(-1) ?? null, latest: true, order: runs.length });
  }
  run.progressLog.forEach((entry, index) => list.push({ kind: "progress", key: `progress-${index}`, ...entry }));
  list.sort((a, b) => a.at === b.at ? 0 : a.at - b.at);
  if (director.question) {
    list.push({ kind: "turn", key: `turn-${turns.length}`, at: Infinity, role: "user", text: director.question });
    list.push({ kind: "turn", key: `turn-${turns.length + 1}`, at: Infinity, role: "director", text: director.partial, live: true });
  }
  return list;
});

// Rows already there when a project's history loads stay put; only rows that arrive afterwards rise in.
const armed = ref(false);
let armTimer: ReturnType<typeof setTimeout> | undefined;
watch(() => run.activeProjectId, () => {
  armed.value = false;
  clearTimeout(armTimer);
  armTimer = setTimeout(() => { armed.value = true; }, 1500);
}, { immediate: true });
watch(() => !!data.value && run.runSummary?.projectId === run.activeProjectId, loaded => {
  if (!loaded || armed.value) return;
  clearTimeout(armTimer);
  armTimer = setTimeout(() => { armed.value = true; }, 120);
}, { flush: "post", immediate: true });
onScopeDispose(() => clearTimeout(armTimer));

const showEarlier = ref(false);
watch(() => run.activeProjectId, () => { showEarlier.value = false; });
// Opening older runs reads upward from the toggle, so the view stops sticking to the bottom.
function toggleEarlier() {
  following.value = false;
  showEarlier.value = !showEarlier.value;
}

// The thinking summary stays open until the reply starts streaming, unless the reader toggled it.
const thinkingPinned = ref<boolean | null>(null);
const thinkingOpen = computed(() => thinkingPinned.value ?? !director.partial);
watch(() => director.question, () => { thinkingPinned.value = null; });

function reviewApproval() {
  const choice = action.value;
  if (!choice || choice.kind === "retry" || choice.approvalId !== run.pendingApproval?.approval_id || run.approvalStale) return;
  if (choice.kind === "directive") {
    // The message's subject (「这个镜头」) goes along with its words: with the id for the crew, by name for the reader.
    const targets = director.focus?.turnId === data.value?.turnId ? director.focus?.targets ?? [] : [];
    const about = (name: (item: FocusTarget) => string) => targets.length ? `关于${targets.map(name).join("、")}：${choice.directive}` : choice.directive;
    return run.respondToApproval({
      directive: about(item => item.title ? `${item.title}（${item.id}）` : item.id),
      shown: about(item => item.title ?? "所选内容"),
    });
  }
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
    // 两侧都留出 6px 滚动条位，时间线与下方输入框同一中线。
    scrollbar-gutter: stable both-edges;

    &:focus-visible {
      outline: 2px solid var(--uiLive);
      outline-offset: -2px;
    }

    // 宽栏里时间线和输入框收在同一条居中的列里，行首的名字和行尾的结果不至于隔得太远；页头仍占满整栏。
    .timelineContent {
      max-inline-size: 880px;
      margin-inline: auto;
      padding: 8px 16px 16px;
      color: var(--el-text-color-regular);
      font-size: 13px;
      line-height: 20px;
    }
  }

  .pastRuns {
    margin: 12px 0 0;

    .earlierToggle {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 28px;
      padding: 0 14px;
      border: 0;
      border-radius: var(--uiRadiusPill);
      background: none;
      color: var(--uiMuted);
      font: inherit;
      font-size: 12px;
      font-weight: 550;
      cursor: pointer;
      transition: background-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

      svg { transition: transform var(--uiBase) var(--uiEase); }

      &:hover {
        background: color-mix(in srgb, var(--uiInk) 5%, transparent);
        color: var(--uiInk);
      }

      &:active { transform: scale(0.97); }
      &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 0; }
      &.open svg { transform: rotate(180deg); }
    }

    .shownRuns {
      margin: 0;
      padding: 0;
      list-style: none;
    }
  }

  .turn {
    margin: 16px 0;

    .author {
      display: block;
      margin-bottom: 2px;
      color: var(--uiMuted);
      font-size: 12px;
      font-weight: 550;
      line-height: 18px;
    }

    .text {
      margin: 0;
      font-size: 14px;
      line-height: 24px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    &.user {
      position: relative;
      width: fit-content;
      max-width: min(82%, 560px);
      margin-inline-start: auto;
      padding: 8px 14px;
      border-radius: var(--uiRadiusShell);
      border-end-end-radius: var(--ui-radius);
      background: color-mix(in srgb, var(--uiInk) 6%, transparent);

      .author {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }

      .text { color: var(--uiInk); }
    }

    &.studio {
      .author { color: var(--uiFaint); }
      .text { font-size: 13px; line-height: 22px; }
    }

    .status {
      margin: 0;
      font-size: 13px;
      line-height: 24px;
    }

    .thinking {
      padding-bottom: 4px;

      .thinkingToggle {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 28px;
        margin-inline-start: -8px;
        padding: 0 8px;
        border: 0;
        border-radius: var(--uiRadiusPill);
        background: none;
        color: var(--uiMuted);
        font: inherit;
        font-size: 12px;
        font-weight: 550;
        cursor: pointer;
        transition: background-color var(--uiFast), color var(--uiFast);

        svg { transition: transform var(--uiBase) var(--uiEase); }

        &:hover {
          background: color-mix(in srgb, var(--uiInk) 5%, transparent);
          color: var(--uiInk);
        }

        &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 0; }
        &.open svg { transform: rotate(180deg); }
      }

      .thinkingText {
        margin: 2px 0 4px;
        padding-inline-start: 12px;
        border-inline-start: 1px solid var(--uiLineStrong);
        color: var(--uiMuted);
        font-size: 12px;
        line-height: 20px;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
    }

    .caret {
      position: relative;
      display: inline-block;
      width: 0;
      height: 1em;
      vertical-align: -0.15em;

      &::after {
        content: "";
        position: absolute;
        inset-block: 0;
        inset-inline-start: 3px;
        width: 2px;
        border-radius: 1px;
        background: var(--uiLive);
        animation: caretPulse 1.1s ease-in-out infinite;
      }
    }
  }

  .toned {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin: 12px 0;
    color: var(--uiMuted);
    white-space: pre-wrap;
    overflow-wrap: anywhere;

    .uiStateIcon { margin-top: 2px; }

    p { margin: 0; }

    &.notice {
      color: var(--el-text-color-regular);

      .author {
        display: block;
        color: var(--uiWarn);
        font-size: 12px;
        font-weight: 550;
        line-height: 18px;
      }
    }

    &.alert { color: var(--uiWarn); }
  }

  .quickReplies {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 12px 0;
    padding-inline-start: 24px;

    .el-button { margin: 0; }
  }

  .directorProposal, .directorRetry, .reviewButton {
    margin: 12px 0;
  }

  // 与时间线内容同边：每侧 6px 滚动条位 + 16px 内边距，最宽 848px。
  .messageInput {
    inline-size: min(100% - 44px, 848px);
    margin-inline: auto;
  }
}

@keyframes caretPulse { 50% { opacity: 0.25; } }
</style>
