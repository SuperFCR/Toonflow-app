<template>
  <el-dialog v-model="run.scriptResultsVisible" title="剧本成果" width="min(920px, 94vw)" alignCenter appendToBody>
    <el-alert v-if="error" type="error" :title="error" :closable="false" />
    <section v-else-if="book" class="scriptResults">
      <header>
        <strong>{{ book.title }}</strong>
        <span v-if="book.targetSeconds">目标时长 {{ book.targetSeconds }} 秒</span>
        <el-tag v-if="book.pending" size="small" type="warning">原文有更新，当前展示上次成稿</el-tag>
      </header>
      <p v-if="book.summary" class="summary">{{ book.summary }}</p>
      <el-tabs v-model="tab">
        <el-tab-pane name="script" :label="t`成稿 · ${book.lines.length} 行`" />
        <el-tab-pane name="characters" :label="t`人物 · ${book.characters.length}`" />
        <el-tab-pane name="scenes" :label="t`场景 · ${book.scenes.length}`" />
        <el-tab-pane name="props" :label="t`道具 · ${book.props.length}`" />
        <el-tab-pane name="review" :label="t`核验意见 · ${book.review.issues.length}`" />
        <el-tab-pane v-if="book.source" name="source" label="原文" />
      </el-tabs>
      <div v-if="tab === 'script'" class="reader">
        <nav v-if="sceneIds.length > 1" aria-label="按场次跳转">
          <button v-for="id in sceneIds" :key="id" type="button" @click="jump(id)">{{ sceneLabel(id) }}</button>
        </nav>
        <article ref="scriptBody" class="scrollArea" tabindex="0">
          <template v-for="(line, i) in book.lines" :key="i">
            <h3 v-if="line.sceneId && line.sceneId !== book.lines[i - 1]?.sceneId" :data-scene="line.sceneId">
              {{ sceneLabel(line.sceneId) }}
            </h3>
            <p :class="{ spoken: line.speaker, setting: line.type === 'STAGE' }">
              <strong v-if="line.speaker">{{ line.speaker }}</strong>
              <em v-if="line.action">（{{ line.action }}）</em>{{ line.text }}
            </p>
          </template>
        </article>
      </div>
      <article v-else-if="tab === 'source'" class="scrollArea" tabindex="0">
        <p>{{ book.source }}</p>
      </article>
      <article v-else-if="tab === 'review'" class="scrollArea" tabindex="0">
        <p v-if="book.review.status === 'passed'" class="positive">剧本核验已通过</p>
        <p v-if="!book.review.status && !book.review.assessment && !book.review.issues.length">尚无核验记录</p>
        <div v-for="(issue, i) in book.review.issues" :key="i" class="entry">
          <el-tag :type="issue.severity === 'blocker' ? 'danger' : 'warning'" size="small">
            {{ severity[issue.severity] || issue.severity }}
          </el-tag>
          <p>{{ issue.text }}</p>
          <p v-if="issue.suggestion">{{ issue.suggestion }}</p>
        </div>
        <template v-if="book.review.assessment">
          <h3>整体评价</h3>
          <p>{{ book.review.assessment.replaceAll("**", "") }}</p>
        </template>
      </article>
      <article v-else :key="tab" class="scrollArea" tabindex="0">
        <p v-if="tab === 'characters'" class="hint">{{ castSummary }}</p>
        <div v-for="item in entries" :key="item.id" class="entry">
          <strong>{{ tab === 'scenes' ? sceneLabel(item.id, item.name) : item.name }}</strong>
          <el-tag v-if="item.presence" type="info" size="small">{{ presence[item.presence] || item.presence }}</el-tag>
          <el-tag v-if="item.emotion != null" size="small">情绪 {{ item.emotion }}/10</el-tag>
          <p v-if="item.task">{{ item.task }}</p>
          <p v-if="item.description">{{ item.description }}</p>
          <p v-if="item.voice" class="hint">{{ item.voice }}</p>
        </div>
        <span v-if="!entries.length">当前项目暂无这类设定。</span>
      </article>
    </section>
    <el-skeleton v-else animated :rows="5" />
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, useTemplateRef } from "vue";
import { t, translate } from "@code2verse/i18n/vue";
import { sceneLabel } from "@code2verse/node-shared/c2dLabels";
import { useStudioRunStore } from "@/stores/studioRun";
import http from "@/lib/http";

type Entry = {
  id: string; name: string; description?: string; voice?: string;
  presence?: string; task?: string; emotion?: number;
};
type Results = {
  title: string; source?: string; summary?: string; targetSeconds?: number; pending: boolean;
  lines: { sceneId: string; speaker?: string; action?: string; text: string; type: string }[];
  characters: Entry[]; scenes: Entry[]; props: Entry[];
  review: { status?: string; assessment?: string; issues: { severity: string; text: string; suggestion?: string }[] };
};

const run = useStudioRunStore();
const tab = ref("script");
const book = shallowRef<Results>();
const error = ref("");
const scriptBody = useTemplateRef("scriptBody");
const sceneIds = computed(() => [...new Set(book.value?.lines.map(line => line.sceneId).filter(Boolean))]);
const presence = computed<Record<string, string>>(() => ({
  on_screen: translate("出镜"), voice_only: translate("画外音"), mentioned: translate("仅提及"),
}));
const severity = computed<Record<string, string>>(() => ({
  blocker: translate("阻塞"), major: translate("重要"), minor: translate("轻微"),
}));
const castSummary = computed(() => Object.entries(presence.value)
  .map(([key, name]) => `${name} ${book.value?.characters.filter(c => c.presence === key).length}`).join(" · "));
const entries = computed(() => {
  if (tab.value === "characters" || tab.value === "scenes" || tab.value === "props") return book.value?.[tab.value] ?? [];
  return [];
});

function jump(id: string) {
  const container = scriptBody.value;
  const heading = container?.querySelector<HTMLElement>(`[data-scene="${CSS.escape(id)}"]`);
  if (container && heading) container.scrollTop = heading.offsetTop;
}

const controller = new AbortController();
onScopeDispose(() => controller.abort());
http<Results>({ method: "GET", url: "api/c2d/scriptResults", params: { projectId: run.activeProjectId }, signal: controller.signal })
  .then(result => { book.value = result; })
  .catch(err => { if (!controller.signal.aborted) error.value = err.message; });
</script>

<style scoped lang="scss">
.scriptResults {
  display: flex;
  flex-direction: column;
  height: min(70vh, 790px);
  color: var(--el-text-color-regular);
  header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    strong { color: var(--el-text-color-primary); font-size: 19px; }
    span { font-size: 13px; }
  }
  .summary { margin: 10px 0; line-height: 1.7; max-height: 14vh; overflow: auto; }
  .reader {
    display: flex;
    min-height: 0;
    gap: 20px;
    nav {
      display: flex;
      flex-direction: column;
      gap: 4px;
      overflow: auto;
      flex-shrink: 0;
      button {
        background: var(--el-fill-color-lighter);
        border-radius: 5px;
        border: none;
        color: inherit;
        cursor: pointer;
        padding: 8px 14px;
        font-size: 13px;
        &:hover { color: var(--el-color-primary); }
      }
    }
  }
  .scrollArea {
    position: relative;
    min-height: 0;
    flex: 1;
    overflow: auto;
    padding: 0 12px 16px 2px;
    overscroll-behavior: contain;
    line-height: 1.8;
    font-size: 15px;
    overflow-wrap: anywhere;
    user-select: text;
    h3 { font-size: 15px; color: var(--el-color-primary); margin: 16px 0 6px; }
    h3:first-child { margin-top: 0; }
    p { white-space: pre-line; margin: 4px 0 12px; }
    .setting, strong { color: var(--el-text-color-primary); }
    .spoken {
      margin-inline-start: 6%;
      padding-inline-start: 14px;
      border-inline-start: 2px solid var(--el-border-color-light);
      strong { display: block; }
      em { color: var(--el-text-color-secondary); font-size: 14px; }
    }
    .entry {
      padding: 10px 0;
      border-bottom: 1px solid var(--el-border-color-lighter);
      .el-tag { margin-inline-start: 8px; }
      p { margin-bottom: 2px; }
    }
    .hint { font-size: 13px; color: var(--el-text-color-secondary); }
    .positive { color: var(--el-color-success); }
  }
  @media (max-width: 580px) {
    .reader { flex-direction: column; nav { flex-direction: row; button { white-space: nowrap; } } }
  }
}
</style>
