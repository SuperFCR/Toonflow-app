<template>
  <el-select ref="selectRef" v-bind="$attrs">
    <template v-for="(_, slotName) in $slots" #[slotName]="slotProps">
      <slot :name="slotName" v-bind="slotProps ?? {}" />
    </template>
    <template v-if="empty && !$attrs.loading && !$slots.empty" #empty>
      <div class="emptyModelHint">
        <p>还没有配置模型，请到设置里添加。</p>
        <el-button v-if="openSettingsPanel" type="primary" size="small" @click="goSettings">打开模型设置</el-button>
      </div>
    </template>
  </el-select>
</template>

<script setup lang="ts">
import { inject, ref } from "vue";
import { ElButton, ElSelect } from "element-plus";

defineOptions({ inheritAttrs: false });
defineProps<{ empty: boolean }>();
defineSlots<InstanceType<typeof ElSelect>["$slots"]>();
const selectRef = ref<InstanceType<typeof ElSelect>>();
const openSettingsPanel = inject<((id: string) => void) | undefined>("openSettingsPanel", undefined);

function goSettings() {
  selectRef.value?.blur();
  openSettingsPanel?.("mediaModel");
}
</script>

<style scoped lang="scss">
.emptyModelHint {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 14px 12px;
  text-align: center;

  p {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: 13px;
    line-height: 1.6;
  }
}
</style>
