<template>
  <aside
    v-if="projectOpen"
    class="artifactPane"
    :class="{ collapsed: studioRunStore.rightCollapsed, resizing: !!dragState, maximized }"
    :style="maximized ? undefined : paneStyle"
    aria-label="项目产物窗格"
    @keydown.esc="restoreOnEscape">
    <div
      v-if="!studioRunStore.rightCollapsed && !maximized"
      class="resizeHandle"
      role="separator"
      aria-orientation="vertical"
      aria-label="拖动调整右栏宽度"
      :aria-valuemin="minPaneWidth"
      :aria-valuemax="maxPaneWidth"
      :aria-valuenow="effectiveWidth"
      tabindex="0"
      @pointerdown="startResize"
      @pointermove="onResizeMove"
      @pointerup="stopResize"
      @pointercancel="stopResize"
      @lostpointercapture="stopResize"
      @keydown="onResizeKeydown" />

    <div v-if="studioRunStore.rightCollapsed" class="collapsedRail">
      <button
        type="button"
        class="railExpand"
        aria-label="展开产物栏"
        title="展开产物栏"
        @click="studioRunStore.setRightCollapsed(false)">
        <icon-layout-sidebar-right-expand :size="18" aria-hidden="true" />
      </button>
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="railTab"
        :class="{ active: shownTab === tab.id }"
        :title="`展开并查看${tab.label}`"
        @click="studioRunStore.setActiveTab(tab.id)">
        <component :is="tab.icon" :size="16" aria-hidden="true" />
        <span class="railText">{{ tab.label }}</span>
      </button>
    </div>

    <div class="paneBody" :class="{ hiddenOffscreen: studioRunStore.rightCollapsed }">
      <header class="paneHeader">
        <div class="tabBar" role="tablist" aria-label="产物视图标签页">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            role="tab"
            class="tabButton"
            :class="{ active: shownTab === tab.id }"
            :aria-selected="shownTab === tab.id"
            @click="studioRunStore.setActiveTab(tab.id)">
            <component :is="tab.icon" :size="15" aria-hidden="true" />
            <span>{{ tab.label }}</span>
            <span v-if="tab.id === 'film' && studioRunStore.hasFinalMp4" class="readyDot" title="已有成片" />
            <span v-if="tab.id === 'unfinished' && unfinishedCount > 0" class="countBadge" :title="`共有 ${unfinishedCount} 条待办`">
              {{ unfinishedCount }}
            </span>
          </button>
        </div>
        <div class="paneActions">
          <button
            v-if="maximized"
            type="button"
            class="paneAction"
            aria-label="还原右栏（Esc）"
            title="还原右栏（Esc）"
            @click="studioRunStore.setRightMaximized(false)">
            <icon-arrows-minimize :size="16" aria-hidden="true" />
            <span>还原</span>
          </button>
          <button
            v-else
            type="button"
            class="paneAction"
            aria-label="铺满全屏"
            title="铺满全屏"
            @click="studioRunStore.setRightMaximized(true)">
            <icon-arrows-maximize :size="16" aria-hidden="true" />
            <span>铺满</span>
          </button>
          <button
            type="button"
            class="paneAction"
            aria-label="收起右栏"
            title="收起右栏"
            @click="collapse">
            <icon-layout-sidebar-right-collapse :size="17" aria-hidden="true" />
            <span>收起</span>
          </button>
        </div>
      </header>

      <div class="paneContent">
        <div class="tabLayer" :class="{ inactiveTab: shownTab !== 'canvas' }">
          <slot name="canvas" />
        </div>
        <div class="tabLayer" :class="{ inactiveTab: shownTab !== 'previs' }">
          <previsTab />
        </div>
        <div class="tabLayer" :class="{ inactiveTab: shownTab !== 'film' }">
          <finalFilmTab />
        </div>
        <div class="tabLayer" :class="{ inactiveTab: shownTab !== 'unfinished' }">
          <unfinishedTab />
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, shallowRef } from "vue";
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconCube3dSphere,
  IconLayoutSidebarRightCollapse,
  IconLayoutSidebarRightExpand,
  IconListCheck,
  IconMovie,
  IconVector,
} from "@tabler/icons-vue";
import { useStudioRunStore, type ArtifactTabId } from "@/stores/studioRun";
import finalFilmTab from "./finalFilmTab.vue";
import previsTab from "./previsTab.vue";
import unfinishedTab from "./unfinishedTab.vue";

defineProps<{ projectOpen: boolean }>();

const studioRunStore = useStudioRunStore();
const unfinishedCount = computed(() => studioRunStore.runSummary?.unfinished?.affecting?.length ?? 0);
const minPaneWidth = 420;
const viewport = reactive({
  width: typeof window !== "undefined" ? window.innerWidth : 1600,
});

// The 3D tab (and the 故事板 name) only for a C2D project folder; an ordinary workspace keeps 画布 and, when the tab
// saved last was 3D, shows the canvas.
const tabs = computed<{ id: ArtifactTabId; label: string; icon: typeof IconVector }[]>(() => [
  { id: "canvas", label: studioRunStore.c2dFolder ? "故事板" : "画布", icon: IconVector },
  ...(studioRunStore.c2dFolder ? [{ id: "previs" as const, label: "3D 预演", icon: IconCube3dSphere }] : []),
  { id: "film", label: "成片与剪辑", icon: IconMovie },
  { id: "unfinished", label: "待办", icon: IconListCheck },
]);
const shownTab = computed<ArtifactTabId>(() => (studioRunStore.activeTab === "previs" && !studioRunStore.c2dFolder ? "canvas" : studioRunStore.activeTab));

// Maximized: the pane covers the whole shell (fixed overlay, no resize handle) until 还原 or Esc; never saved.
const maximized = computed(() => studioRunStore.rightMaximized && !studioRunStore.rightCollapsed);

function collapse() {
  studioRunStore.setRightMaximized(false);
  studioRunStore.setRightCollapsed(true);
}

// Esc from inside the pane (the board and the desk keep their own keys; a field or an open picker keeps its Esc).
function restoreOnEscape(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null;
  if (!maximized.value || event.defaultPrevented || target?.closest("input,textarea,select,[contenteditable]")) return;
  studioRunStore.setRightMaximized(false);
}

const maxPaneWidth = computed(() => {
  const leftReserve = studioRunStore.leftCollapsed ? 68 : 248;
  const centerMin = 380;
  return Math.max(minPaneWidth, viewport.width - leftReserve - centerMin);
});

const effectiveWidth = computed(() =>
  Math.min(maxPaneWidth.value, Math.max(minPaneWidth, studioRunStore.rightWidth)),
);

const paneStyle = computed(() =>
  studioRunStore.rightCollapsed
    ? { width: "40px", flexBasis: "40px" }
    : { width: `${effectiveWidth.value}px`, flexBasis: `${effectiveWidth.value}px` },
);

const dragState = shallowRef<{ pointerId: number; startX: number; startWidth: number; element: HTMLElement }>();

function startResize(event: PointerEvent) {
  if (event.button !== 0 || dragState.value) return;
  event.preventDefault();
  const element = event.currentTarget as HTMLElement;
  element.setPointerCapture(event.pointerId);
  dragState.value = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startWidth: effectiveWidth.value,
    element,
  };
}

function onResizeMove(event: PointerEvent) {
  const current = dragState.value;
  if (!current || current.pointerId !== event.pointerId) return;
  const next = Math.min(maxPaneWidth.value, Math.max(minPaneWidth, current.startWidth + (current.startX - event.clientX)));
  studioRunStore.setRightWidth(next);
}

function stopResize(event?: PointerEvent) {
  const current = dragState.value;
  if (event && current?.pointerId !== event.pointerId) return;
  dragState.value = undefined;
  if (current?.element.hasPointerCapture(current.pointerId)) {
    current.element.releasePointerCapture(current.pointerId);
  }
}

function onResizeKeydown(event: KeyboardEvent) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const delta = event.key === "ArrowLeft" ? 24 : -24;
  const next = Math.min(maxPaneWidth.value, Math.max(minPaneWidth, effectiveWidth.value + delta));
  studioRunStore.setRightWidth(next);
}

function onWindowResize() {
  stopResize();
  viewport.width = window.innerWidth;
}

window.addEventListener("resize", onWindowResize);
onBeforeUnmount(() => {
  stopResize();
  window.removeEventListener("resize", onWindowResize);
});
</script>

<style scoped lang="scss">
.artifactPane {
  position: relative;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  height: 100%;
  min-height: 0;
  border-inline-start: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);

  &.resizing {
    user-select: none;
  }

  &.maximized {
    position: fixed;
    inset: 0;
    z-index: 100;
    border-inline-start: 0;
  }

  .resizeHandle {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -3px;
    width: 6px;
    z-index: 12;
    cursor: ew-resize;
    touch-action: none;

    &:hover,
    &:focus-visible {
      background: var(--el-color-primary-light-5);
    }
  }

  .collapsedRail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 40px;
    height: 100%;
    padding: 10px 4px;
    box-sizing: border-box;
    background: color-mix(in srgb, var(--el-bg-color) 96%, var(--el-text-color-primary));

    .railExpand {
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      padding: 0;
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--el-text-color-regular);
      cursor: pointer;

      &:hover {
        background: var(--el-fill-color);
        color: var(--el-text-color-primary);
      }
    }

    .railTab {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      width: 32px;
      padding: 8px 2px;
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--el-text-color-secondary);
      font: inherit;
      font-size: 11px;
      cursor: pointer;

      .railText {
        writing-mode: vertical-rl;
        letter-spacing: 2px;
      }

      &:hover,
      &.active {
        background: var(--el-fill-color);
        color: var(--el-text-color-primary);
      }
    }
  }

  .paneBody {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;

    &.hiddenOffscreen {
      position: fixed;
      top: 0;
      left: -9999px;
      width: 640px;
      height: 600px;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
    }
  }

  .paneHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    height: 42px;
    padding: 0 10px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    background: color-mix(in srgb, var(--el-bg-color-overlay) 92%, var(--el-fill-color-lighter));
    flex-shrink: 0;
    container-type: inline-size;

    // Four tabs and two actions in a narrow pane: the action words go first, then the tab icons.
    @container (max-width: 600px) {
      .paneActions .paneAction span {
        display: none;
      }
    }

    @container (max-width: 500px) {
      .tabBar .tabButton {
        padding: 0 8px;

        > svg {
          display: none;
        }
      }
    }

    .tabBar {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
    }

    .tabButton {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 30px;
      padding: 0 11px;
      border: 1px solid transparent;
      border-radius: 7px;
      background: transparent;
      color: var(--el-text-color-secondary);
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;

      &:hover {
        background: var(--el-fill-color-light);
        color: var(--el-text-color-primary);
      }

      &.active {
        border-color: var(--el-border-color);
        background: var(--el-bg-color);
        color: var(--el-text-color-primary);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
      }

      .readyDot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #10b981;
      }

      .countBadge {
        padding: 0 5px;
        border-radius: 999px;
        background: color-mix(in srgb, #f59e0b 20%, transparent);
        color: #f59e0b;
        font-size: 11px;
        font-weight: 600;
        line-height: 16px;
      }
    }

    .paneActions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;

      .paneAction {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 28px;
        padding: 0 8px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--el-text-color-secondary);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        white-space: nowrap;

        &:hover {
          background: var(--el-fill-color);
          color: var(--el-text-color-primary);
        }
      }
    }
  }

  .paneContent {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;

    .tabLayer {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;

      &.inactiveTab {
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
      }
    }
  }
}
</style>
