<template>
  <section class="unfinishedTab" aria-label="没修好的清单">
    <header class="tabHeader">
      <div class="headerText">
        <h3 class="headerTitle">没修好的清单（{{ affectingRows.length }} 条）</h3>
        <p class="headerDesc">全自动运行中未能完全修好、改用保底做法顶上的镜头或环节。点击任意一条即可切回画布并定位对应卡片。</p>
      </div>
    </header>

    <div v-if="!affectingRows.length && !reminderRows.length" class="emptyBox">
      <icon-circle-check v-if="isAutoProject" class="emptyIcon okIcon" :size="28" aria-hidden="true" />
      <icon-list-check v-else class="emptyIcon" :size="28" aria-hidden="true" />
      <strong class="emptyTitle">{{ isAutoProject ? "当前没有遗留的清单项" : "该项目还没有全自动清单记录" }}</strong>
      <p class="emptyDesc">
        {{ isAutoProject ? "本次全自动运行的各个环节均已通过，无需保底顶替。" : "使用「全自动」方式运行项目后，任何改用保底顶替的镜头都会列在这里。" }}
      </p>
    </div>

    <div v-else class="listScroll">
      <div v-if="affectingRows.length" class="groupBlock">
        <button
          v-for="(row, idx) in affectingRows"
          :key="`aff-${idx}-${row.callId || row.shot || row.sceneId || row.rule || idx}`"
          type="button"
          class="unfinishedRow"
          :data-locate-where="rowWhere(row)"
          @click="locateRow(row)">
          <div class="rowTop">
            <span class="whereBadge">{{ rowWhere(row) }}</span>
            <span class="fallbackBadge">保底：{{ row.fallback_zh || "保留当前可用结果" }}</span>
            <span class="rowActions">
              <span class="locateLink">在画布定位 →</span>
            </span>
          </div>
          <p class="reasonLine">{{ row.msg_zh || "这一处需要人工复核" }}</p>
        </button>
      </div>

      <div v-if="reminderRows.length" class="groupBlock reminderBlock">
        <div class="groupTitle">自动处理与参考件提醒（{{ reminderRows.length }} 条）</div>
        <button
          v-for="(row, idx) in reminderRows"
          :key="`rem-${idx}-${row.rule || idx}`"
          type="button"
          class="unfinishedRow reminderRow"
          @click="locateRow(row)">
          <div class="rowTop">
            <span class="whereBadge subtleBadge">{{ rowWhere(row) }}</span>
            <span v-if="row.fallback_zh" class="fallbackBadge">处理：{{ row.fallback_zh }}</span>
            <span class="rowActions">
              <span class="locateLink">在画布查看 →</span>
            </span>
          </div>
          <p class="reasonLine">{{ row.msg_zh || "已自动处理" }}</p>
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, inject } from "vue";
import { IconCircleCheck, IconListCheck } from "@tabler/icons-vue";
import { useStudioRunStore, type UnfinishedRow } from "@/stores/studioRun";

const studioRunStore = useStudioRunStore();
const activateCanvasPanel = inject<(() => Promise<boolean>) | undefined>("activateCanvasPanel", undefined);

const isAutoProject = computed(() => {
  const mode = studioRunStore.runSummary?.runMode;
  return mode === "auto" || mode === "ask";
});
const affectingRows = computed(() => studioRunStore.runSummary?.unfinished?.affecting ?? []);
const reminderRows = computed(() => studioRunStore.runSummary?.unfinished?.reminders ?? []);

function rowWhere(row: UnfinishedRow): string {
  if (row.where_zh) return row.where_zh;
  if (row.callId) {
    const idx = studioRunStore.projectCallOrder.indexOf(row.callId);
    if (idx >= 0) return `第 ${idx + 1} 段`;
  }
  if (row.sceneId) return `场景 ${row.sceneId}`;
  if (row.shot) return `镜头 ${row.shot}`;
  return "全片";
}

async function locateRow(row: UnfinishedRow) {
  studioRunStore.setActiveTab("canvas");
  await activateCanvasPanel?.().catch(() => false);
  studioRunStore.locateOnCanvas({
    projectId: studioRunStore.activeProjectId,
    shot: row.shot,
    callId: row.callId,
    sceneId: row.sceneId,
    assetId: row.assetId,
    source: row.source,
    fixLayer: row.fixLayer,
  });
}
</script>

<style scoped lang="scss">
.unfinishedTab {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--el-bg-color);

  .tabHeader {
    padding: 14px 18px 12px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    flex-shrink: 0;

    .headerTitle {
      margin: 0 0 4px;
      font-size: 15px;
      font-weight: 600;
      color: var(--el-text-color-primary);
    }

    .headerDesc {
      margin: 0;
      font-size: 12px;
      line-height: 1.55;
      color: var(--el-text-color-secondary);
    }
  }

  .emptyBox {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 28px 24px;
    text-align: center;

    .emptyIcon {
      color: var(--el-text-color-secondary);

      &.okIcon {
        color: #10b981;
      }
    }

    .emptyTitle {
      font-size: 15px;
      color: var(--el-text-color-primary);
    }

    .emptyDesc {
      margin: 0;
      max-width: 360px;
      font-size: 12px;
      line-height: 1.6;
      color: var(--el-text-color-secondary);
    }
  }

  .listScroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 14px 18px 24px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .groupBlock {
    display: flex;
    flex-direction: column;
    gap: 10px;

    .groupTitle {
      font-size: 12px;
      font-weight: 600;
      color: var(--el-text-color-secondary);
    }
  }

  .unfinishedRow {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 7px;
    width: 100%;
    padding: 11px 13px;
    border: 1px solid var(--el-border-color);
    border-radius: 10px;
    background: var(--el-bg-color-overlay);
    color: var(--el-text-color-primary);
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition: border-color 140ms ease, background-color 140ms ease;

    &:hover {
      border-color: var(--el-color-primary);
      background: color-mix(in srgb, var(--el-color-primary) 5%, var(--el-bg-color-overlay));
    }

    &.reminderRow {
      border-style: dashed;
    }

    .rowTop {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;

      .whereBadge {
        padding: 2px 8px;
        border-radius: 6px;
        background: color-mix(in srgb, #f59e0b 18%, transparent);
        color: #f59e0b;
        font-size: 12px;
        font-weight: 600;

        &.subtleBadge {
          background: var(--el-fill-color);
          color: var(--el-text-color-regular);
        }
      }

      .fallbackBadge {
        padding: 2px 8px;
        border-radius: 6px;
        background: var(--el-fill-color-light);
        color: var(--el-text-color-regular);
        font-size: 12px;
      }

      .rowActions {
        margin-left: auto;
        display: inline-flex;
        align-items: center;
        gap: 8px;

        .locateLink {
          font-size: 12px;
          font-weight: 500;
          color: var(--el-color-primary);
        }
      }
    }

    .reasonLine {
      margin: 0;
      font-size: 13px;
      line-height: 1.6;
      color: var(--el-text-color-primary);
      word-break: break-word;
    }
  }
}
</style>
