<template>
  <label class="launchOption">
    运行方式
    <el-select :modelValue="run.launchRunMode" size="small" :class="{ wideSelect: run.launchRunMode === 'default' }" @update:modelValue="run.setLaunchRunMode">
      <el-option v-for="(label, mode) in run.runModeLabels" :key="mode" :value="mode" :label="label" />
    </el-select>
  </label>
  <label v-if="run.launchRunMode === 'ask'" class="launchOption">
    暂停时机
    <el-select :modelValue="run.launchAskPolicy" size="small" class="policySelect" @update:modelValue="run.setLaunchAskPolicy">
      <el-option v-for="(label, policy) in run.askPolicyLabels" :key="policy" :value="policy" :label="label" />
    </el-select>
  </label>
  <label class="launchOption">
    花钱档位
    <el-select :modelValue="run.launchSpendTier" size="small" class="tierSelect" @update:modelValue="run.setLaunchSpendTier">
      <el-option label="全流程出片（含视频）" value="full" />
      <el-option label="先出预演（只出图音）" value="previs" />
    </el-select>
  </label>
  <el-button v-if="openSettingsPanel" class="modelsButton" size="small" text @click="openSettingsPanel('productionModels')">
    <icon-adjustments-horizontal :size="15" stroke="1.75" aria-hidden="true" />
    制作模型
  </el-button>
</template>

<script setup lang="ts">
import { inject } from "vue";
import { IconAdjustmentsHorizontal } from "@tabler/icons-vue";
import { useStudioRunStore } from "@/stores/studioRun";

const run = useStudioRunStore();
const openSettingsPanel = inject<(id: string) => void>("openSettingsPanel");
</script>

<style scoped lang="scss">
// 安静的行内控件：标签用次要色，选择框平时无边框，悬停或聚焦时才浮出一层浅底。
.launchOption {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  color: var(--uiMuted);
  white-space: nowrap;

  .el-select { width: 104px; }
  .wideSelect { width: 176px; }
  .policySelect { width: 128px; }
  .tierSelect { width: 166px; }

  :deep(.el-select__wrapper) {
    min-height: 28px;
    padding: 0 6px 0 8px;
    border-radius: var(--uiRadiusPill);
    background: transparent;
    box-shadow: none;
    font-size: 12px;
    transition: background-color var(--uiFast), box-shadow var(--uiBase) var(--uiEase);

    &:hover,
    &.is-focused { background: var(--el-fill-color-light); }
    &.is-focused { box-shadow: 0 0 0 1px color-mix(in srgb, var(--uiLive) 45%, transparent) inset; }
  }

  :deep(.el-select__selected-item) {
    color: var(--uiInk);
    font-weight: 550;
  }

  :deep(.el-select__caret) { color: var(--uiFaint); }
}

.modelsButton.el-button {
  --el-button-text-color: var(--uiMuted);
  --el-button-hover-text-color: var(--uiInk);
  height: 28px;
  margin: 0;
  padding: 0 10px;
  border-radius: var(--uiRadiusPill);
  font-size: 12px;

  &:not(.is-disabled):hover { color: var(--uiInk); }
  :deep(span) { gap: 4px; }
}
</style>
