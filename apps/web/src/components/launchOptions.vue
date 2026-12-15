<template>
  <label class="launchOption">
    运行方式
    <el-select :modelValue="run.launchRunMode" size="small" @update:modelValue="run.setLaunchRunMode">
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
  <el-button v-if="openSettingsPanel" size="small" text @click="openSettingsPanel('productionModels')">
    <icon-adjustments-horizontal :size="15" aria-hidden="true" />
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
.launchOption {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;

  .el-select { width: 114px; }
  .policySelect { width: 148px; }
  .tierSelect { width: 176px; }
}
</style>
