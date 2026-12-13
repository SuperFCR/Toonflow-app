<template>
  <section class="unfinishedTab" aria-label="没修好的清单">
    <div class="placeholderCard">
      <icon-list-check class="placeholderIcon" :size="28" aria-hidden="true" />
      <h3 class="placeholderTitle">没修好的清单</h3>
      <p class="placeholderDesc">全自动运行留下的待处理项会在下一阶段接入这里展示，点击条目可直接在画布中定位对应镜头。</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { IconListCheck } from "@tabler/icons-vue";
</script>

<style scoped lang="scss">
.unfinishedTab {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 24px;
  box-sizing: border-box;
  background: var(--el-bg-color);

  .placeholderCard {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 380px;
    padding: 28px 24px;
    border-radius: 12px;
    border: 1px dashed var(--el-border-color);
    background: var(--el-fill-color-lighter);
    text-align: center;
    gap: 10px;

    .placeholderIcon {
      color: var(--el-text-color-secondary);
    }

    .placeholderTitle {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--el-text-color-primary);
    }

    .placeholderDesc {
      margin: 0;
      font-size: 13px;
      line-height: 1.65;
      color: var(--el-text-color-secondary);
    }
  }
}
</style>
