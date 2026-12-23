<template>
  <el-dialog v-model="run.scriptResultsVisible" title="剧本成果" class="scriptResultsDialog" width="min(920px, 94vw)" alignCenter appendToBody>
    <transition name="uiSwap" mode="out-in">
      <p v-if="error" class="failure" role="alert">{{ error }}</p>
      <section v-else-if="book" class="scriptResults">
        <header>
          <strong>{{ book.title }}</strong>
          <span v-if="book.targetSeconds">目标时长 {{ book.targetSeconds }} 秒</span>
          <uiPill v-if="book.pending" tone="warn" :text="translate('原文有更新，当前展示上次成稿')" />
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
        <transition name="uiSwap" mode="out-in">
          <div v-if="tab === 'script'" key="script" class="sheet reader">
            <nav v-if="sceneIds.length > 1" ref="sceneNav" aria-label="按场次跳转" :style="{ '--sceneIndex': sceneIndex }">
              <button
                v-for="(id, i) in sceneIds"
                :key="id"
                type="button"
                :class="{ current: i === sceneIndex }"
                :aria-current="i === sceneIndex || undefined"
                :title="sceneLabel(id)"
                @click="jump(id)">{{ sceneLabel(id) }}</button>
            </nav>
            <article ref="scriptBody" class="scrollArea" tabindex="0" @scroll.passive="followScroll" @scrollend="jumping = false">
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
          <article v-else-if="tab === 'source'" key="source" class="sheet scrollArea" tabindex="0">
            <p>{{ book.source }}</p>
          </article>
          <article v-else-if="tab === 'review'" key="review" class="sheet scrollArea" tabindex="0">
            <p v-if="book.review.status === 'passed'" class="positive"><uiStateIcon state="ok" />剧本核验已通过</p>
            <p v-if="!book.review.status && !book.review.assessment && !book.review.issues.length" class="hint">尚无核验记录</p>
            <div v-for="(issue, i) in book.review.issues" :key="i" class="entry">
              <uiPill :tone="issue.severity === 'blocker' ? 'bad' : 'warn'" :text="severity[issue.severity] || severity.minor" />
              <p>{{ issue.text }}</p>
              <p v-if="issue.suggestion" class="hint">{{ issue.suggestion }}</p>
            </div>
            <template v-if="book.review.assessment">
              <h3>整体评价</h3>
              <p>{{ book.review.assessment.replaceAll("**", "") }}</p>
            </template>
          </article>
          <article v-else :key="tab" class="sheet scrollArea" tabindex="0">
            <p v-if="tab === 'characters'" class="hint">{{ castSummary }}</p>
            <div v-for="item in entries" :key="item.id" class="entry">
              <strong>{{ tab === 'scenes' ? sceneLabel(item.id, item.name) : item.name }}</strong>
              <span v-if="item.presence" class="fact">{{ presence[item.presence] || item.presence }}</span>
              <span v-if="item.emotion != null" class="fact">情绪 {{ item.emotion }}/10</span>
              <p v-if="item.task">{{ item.task }}</p>
              <p v-if="item.description">{{ item.description }}</p>
              <p v-if="item.voice" class="hint">{{ item.voice }}</p>
            </div>
            <span v-if="!entries.length" class="hint">当前项目暂无这类设定。</span>
          </article>
        </transition>
      </section>
      <div v-else class="scriptResults" aria-busy="true">
        <div class="sheet waiting"><i v-for="n in 6" :key="n" class="uiSkeleton" /></div>
      </div>
    </transition>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, useTemplateRef, watch } from "vue";
import { t, translate } from "@code2verse/i18n/vue";
import { sceneLabel } from "@code2verse/node-shared/c2dLabels";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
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
  blocker: translate("必须改"), major: translate("重要"), minor: translate("轻微"),
}));
const castSummary = computed(() => Object.entries(presence.value)
  .map(([key, name]) => `${name} ${book.value?.characters.filter(c => c.presence === key).length}`).join(" · "));
const entries = computed(() => {
  if (tab.value === "characters" || tab.value === "scenes" || tab.value === "props") return book.value?.[tab.value] ?? [];
  return [];
});

// 目录里的浮标跟着正文走；点击跳转时先定住目标，滚动停下后再继续跟随。
const sceneNav = useTemplateRef("sceneNav");
const sceneIndex = ref(0);
const jumping = ref(false);
let jumpTimer = 0;
onScopeDispose(() => window.clearTimeout(jumpTimer));
watch(tab, () => { sceneIndex.value = 0; jumping.value = false; });
watch(sceneIndex, i => sceneNav.value?.children[i]?.scrollIntoView({ block: "nearest", inline: "nearest" }));

function followScroll() {
  const container = scriptBody.value;
  if (!container || jumping.value) return;
  const passed = [...container.querySelectorAll<HTMLElement>("[data-scene]")].filter(el => el.offsetTop <= container.scrollTop + 48);
  sceneIndex.value = Math.max(0, sceneIds.value.indexOf(passed.at(-1)?.dataset.scene ?? ""));
}

function jump(id: string) {
  const container = scriptBody.value;
  const heading = container?.querySelector<HTMLElement>(`[data-scene="${CSS.escape(id)}"]`);
  if (!container || !heading) return;
  const top = Math.max(0, Math.min(heading.offsetTop - 16, container.scrollHeight - container.clientHeight));
  jumping.value = Math.abs(top - container.scrollTop) > 1;
  // 没有 scrollend 的浏览器靠这个兜底恢复跟随。
  window.clearTimeout(jumpTimer);
  if (jumping.value) jumpTimer = window.setTimeout(() => { jumping.value = false; }, 900);
  sceneIndex.value = sceneIds.value.indexOf(id);
  container.scrollTop = top;
}

const controller = new AbortController();
onScopeDispose(() => controller.abort());
http<Results>({ method: "GET", url: "api/c2d/scriptResults", params: { projectId: run.activeProjectId }, signal: controller.signal })
  .then(result => { book.value = result; })
  .catch(err => { if (!controller.signal.aborted) error.value = err.message; });
</script>

<style scoped lang="scss">
.failure {
  margin: 0;
  padding: 10px 14px;
  border-radius: var(--uiRadiusCard);
  background: color-mix(in srgb, var(--uiBad) 9%, transparent);
  color: var(--uiInk);
  font-size: 13px;
}

.scriptResults {
  display: flex;
  flex-direction: column;
  height: min(72vh, 790px);
  font-size: 13px;
  color: var(--el-text-color-regular);

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding-inline: 10px;

    strong { font-size: 18px; font-weight: 600; line-height: 26px; color: var(--uiInk); }
    > span { font-size: 12px; font-variant-numeric: tabular-nums; }
    > span:not(.uiPill) { color: var(--uiMuted); }
  }

  .summary {
    flex: none;
    max-height: 14vh;
    margin: 6px 0 0;
    padding-inline: 10px;
    overflow: auto;
    line-height: 1.7;
    color: var(--uiMuted);
  }

  // 选中的标签是一张滑动的浮标，沿用标签栏自带的选中条。
  .el-tabs {
    --el-tabs-header-height: 30px;

    flex: none;
    margin: 12px 0 8px;

    :deep(.el-tabs__header) { margin: 0; }
    :deep(.el-tabs__content), :deep(.el-tabs__nav-wrap::after) { display: none; }

    :deep(.el-tabs__item) {
      z-index: 1;
      padding: 0 12px !important;
      font-size: 13px;
      font-weight: 550;
      font-variant-numeric: tabular-nums;
      color: var(--uiMuted);
      transition: color var(--uiBase);

      &:hover, &.is-active { color: var(--uiInk); }
      &:focus-visible { border-radius: var(--uiRadiusPill); box-shadow: inset 0 0 0 2px var(--uiLive); }
    }

    :deep(.el-tabs__active-bar) {
      z-index: 0;
      height: 100%;
      background: none;
      transition: transform var(--uiSlow) var(--uiEase), width var(--uiSlow) var(--uiEase);

      &::before {
        content: "";
        position: absolute;
        inset: 0 -12px;
        border: 1px solid var(--uiLine);
        border-radius: var(--uiRadiusPill);
        background: var(--uiCard);
      }
    }
  }

  .sheet {
    flex: 1;
    min-height: 0;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusCard);
    background: var(--uiCard);
  }

  .waiting {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 24px 20px;

    .uiSkeleton:nth-child(3n + 1) { width: 34%; }
    .uiSkeleton:nth-child(3n + 2) { width: 88%; }
    .uiSkeleton:nth-child(3n) { width: 62%; }
  }

  .reader {
    display: flex;
    overflow: hidden;

    // 场次目录：一块底色随阅读位置在各行之间滑动。
    nav {
      position: relative;
      flex: none;
      width: 124px;
      padding: 12px 8px;
      overflow: auto;
      border-inline-end: 1px solid var(--uiLine);

      &::before {
        content: "";
        position: absolute;
        top: 12px;
        inset-inline-start: 8px;
        width: calc(100% - 16px);
        height: 32px;
        border-radius: var(--ui-radius);
        background: var(--el-fill-color);
        transform: translateY(calc(var(--sceneIndex) * 100%));
        transition: transform var(--uiSlow) var(--uiEase);
      }

      button {
        position: relative;
        display: block;
        width: 100%;
        height: 32px;
        padding: 0 10px;
        overflow: hidden;
        border: 0;
        border-radius: var(--ui-radius);
        background: none;
        color: var(--uiMuted);
        font: inherit;
        text-align: start;
        text-overflow: ellipsis;
        white-space: nowrap;
        cursor: pointer;
        transition: color var(--uiBase);

        &:hover, &.current { color: var(--uiInk); }
        &.current { font-weight: 550; }
        &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }
      }
    }
  }

  .scrollArea {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    padding: 16px 20px 24px;
    overflow: auto;
    overscroll-behavior: contain;
    scroll-behavior: smooth;
    font-size: 14px;
    line-height: 1.8;
    overflow-wrap: anywhere;
    user-select: text;

    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }

    h3 {
      margin: 28px 0 8px;
      font-size: 14px;
      font-weight: 600;
      color: var(--uiInk);

      &:first-child { margin-top: 0; }
    }

    p { margin: 4px 0 12px; white-space: pre-line; }
    strong { font-weight: 600; color: var(--uiInk); }
    .setting { color: var(--uiMuted); }

    .spoken {
      margin-inline-start: 6%;

      strong { display: block; font-size: 13px; }
      em { font-style: normal; color: var(--uiMuted); }
    }

    .entry {
      padding: 12px 0;

      + .entry { border-top: 1px solid var(--uiLine); }
      p { margin: 4px 0 0; }
    }

    .fact {
      margin-inline-start: 12px;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--uiMuted);
    }

    .hint { font-size: 13px; color: var(--uiMuted); }

    .positive {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--uiOk);
    }
  }

  @media (max-width: 580px) {
    .reader {
      flex-direction: column;

      nav {
        display: flex;
        width: auto;
        padding: 8px;
        border: 0;
        border-bottom: 1px solid var(--uiLine);

        &::before {
          top: 8px;
          width: 92px;
          transform: translateX(calc(var(--sceneIndex) * 100%));
        }

        &:dir(rtl)::before { transform: translateX(calc(var(--sceneIndex) * -100%)); }

        button { flex: none; width: 92px; text-align: center; }
      }
    }

    .scrollArea { padding-inline: 14px; }
  }
}
</style>

<style lang="scss">
.scriptResultsDialog.el-dialog {
  --el-dialog-bg-color: var(--uiShell);
  --el-dialog-border-radius: var(--uiRadiusShell);
  --el-dialog-padding-primary: 8px;
  --el-dialog-box-shadow: var(--uiShadowFloat);

  border: 1px solid var(--uiLine);

  .el-dialog__header { padding: 8px 48px 8px 10px; }
  .el-dialog__headerbtn { width: 40px; height: 40px; }
  .el-dialog__title { font-size: 12px; line-height: 20px; color: var(--uiMuted); }
}
</style>
