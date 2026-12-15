<template>
  <div ref="dialogue" class="directorConversation" role="log" aria-label="总导演对话" @scroll="trackScroll">
    <p v-for="(turn, index) in data?.turns" :key="index" :class="turn.role">
      <strong>{{ turn.role === "user" ? "你" : "总导演" }}</strong>{{ turn.text }}
    </p>
    <p v-if="data?.notice" class="notice"><strong>总导演</strong>{{ locale === "en" && data.notice.english || data.notice.text }}</p>
    <template v-if="director.question">
      <p class="user"><strong>你</strong>{{ director.question }}</p>
      <p class="muted">总导演正在查看项目记录…</p>
    </template>
    <p v-else-if="director.error" role="alert">{{ director.error }}</p>
    <template v-else-if="action">
      <directorRetry v-if="action.kind === 'retry'" :key="data?.turnId ?? ''" :cards="action.cards" />
      <el-button v-else-if="action.approvalId === run.pendingApproval?.approval_id && !run.approvalStale"
        type="primary" size="small" :disabled="run.projectReadOnly" @click="reviewApproval">
        {{ action.kind === "directive" ? "查看修改指令和估价" : "查看所选方案和估价" }}
      </el-button>
    </template>
    <p v-if="result" role="status">{{ result }}</p>
  </div>
</template>

<script setup lang="ts">
import { locale } from "@code2verse/i18n/vue";
import { computed, ref, useTemplateRef, watch } from "vue";
import { useStudioRunStore } from "@/stores/studioRun";
import directorRetry from "./directorRetry.vue";

const run = useStudioRunStore();
const director = run.director;
const data = computed(() => director.data);
const action = computed(() => data.value?.action);
const dialogue = useTemplateRef("dialogue");
const result = computed(() => director.retryResult);
const following = ref(true);

function reviewApproval() {
  const choice = action.value;
  if (!choice || choice.kind === "retry" || choice.approvalId !== run.pendingApproval?.approval_id || run.approvalStale) return;
  if (choice.kind === "directive") return run.respondToApproval({ directive: choice.directive });
  const option = run.pendingApproval.options.find(o => o.id === choice.optionId);
  if (option) run.respondToApproval({ option });
}

function trackScroll() {
  const el = dialogue.value!;
  following.value = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
}
watch([dialogue, () => data.value?.revision, () => director.question, () => director.error, () => director.retrying, result], () => {
  const el = dialogue.value;
  if (el && (following.value || director.question)) el.scrollTop = el.scrollHeight;
}, { flush: "post" });
</script>

<style scoped lang="scss">
.directorConversation {
  flex: 1;
  min-height: 80px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  p {
    margin: 12px 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.75;
    font-size: 14px;
  }
  strong { display: block; font-size: 12px; color: var(--el-text-color-secondary); }
  .user {
    width: fit-content;
    max-width: 82%;
    margin-inline-start: auto;
    background: var(--el-fill-color);
    padding: 6px 14px;
    border-radius: 12px 12px 2px 12px;
  }
  .notice { border-inline-start: 3px solid var(--el-color-warning); padding-inline-start: 12px; }
  .muted { color: var(--el-text-color-secondary); }
  [role="alert"] { color: var(--el-color-warning); }
}
</style>
