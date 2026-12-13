<template>
  <div class="homeMoreMenu" :class="{ collapsed }">
    <el-dropdown class="moreDropdown" trigger="click" placement="top-start" popperClass="homeMoreDropdownMenu" @command="handleCommand">
      <button class="moreTrigger" type="button" aria-label="更多" title="更多" aria-haspopup="menu">
        <icon-dots class="moreIcon" :size="18" aria-hidden="true" />
        <span class="moreLabel">更多</span>
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item class="moreMenuItem" :icon="IconSettings" command="settings">设置</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup lang="ts">
import { IconSettings } from "@tabler/icons-vue";

defineProps<{ collapsed: boolean }>();
const emit = defineEmits<{ openSettings: [] }>();

function handleCommand(command: string) {
  if (command === "settings") emit("openSettings");
}
</script>

<style lang="scss" scoped>
.homeMoreMenu {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;

  .moreDropdown { flex: 1; min-width: 0; }

  .moreTrigger {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
    min-height: 48px;
    padding: 8px;
    border: 0;
    border-radius: var(--ui-radius);
    background: transparent;
    color: var(--el-text-color-primary);
    font: inherit;
    font-size: 13px;
    text-align: start;
    cursor: pointer;

    .moreIcon { flex-shrink: 0; color: var(--el-text-color-secondary); }
    .moreLabel { color: var(--el-text-color-regular); font-size: 14px; }
    &:hover { background: var(--el-fill-color-light); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
  }

  &.collapsed {
    flex-direction: column;

    .moreDropdown { width: 100%; }
    .moreTrigger {
      justify-content: center;
      min-height: 42px;
      padding: 0;
      .moreLabel { display: none; }
    }
  }

  @media (max-width: 900px) {
    flex-direction: column;

    .moreDropdown { width: 100%; }
    .moreTrigger {
      justify-content: center;
      min-height: 42px;
      padding: 0;
      .moreLabel { display: none; }
    }
  }
}
</style>

<style lang="scss">
.homeMoreDropdownMenu {
  min-width: 216px;
  max-width: calc(100vw - 24px);

  .el-dropdown-menu { padding: 6px; }

  .moreMenuItem {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 42px;
    padding: 8px 12px;
    border-radius: var(--ui-radius);
    font-size: 14px;

    > .el-icon { margin-right: 0; }
  }
}
</style>
