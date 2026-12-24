<template>
  <aside
    v-if="projectOpen || studioRunStore.openingTitle"
    class="artifactPane"
    :class="{ collapsed: studioRunStore.rightCollapsed, resizing: !!dragState, maximized: maximized && !besideChat, besideChat }"
    :style="maximized && !besideChat ? undefined : paneStyle"
    aria-label="项目产物窗格"
    :tabindex="shownTab === 'film' || shownTab === 'unfinished' ? -1 : undefined"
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
        <div ref="tabBarRef" class="tabBar" role="tablist" aria-label="产物视图标签页">
          <span class="tabIndicator" :class="{ ready: indicator.ready }" :style="indicatorStyle" aria-hidden="true" />
          <button
            v-for="tab in tabs"
            :key="tab.id"
            :data-tab-id="tab.id"
            type="button"
            role="tab"
            class="tabButton"
            :class="{ active: shownTab === tab.id }"
            :aria-selected="shownTab === tab.id"
            @click="studioRunStore.setActiveTab(tab.id)">
            <component :is="tab.icon" :size="15" aria-hidden="true" />
            <span>{{ tab.label }}</span>
            <span v-if="tab.id === 'film' && studioRunStore.hasFinalMp4" class="readyDot" :class="{ lacking: studioRunStore.missingCount }"
              :title="studioRunStore.missingCount ? t`成片缺 ${studioRunStore.missingCount} 段` : '已有成片'" />
            <span v-if="tab.id === 'unfinished' && openCount" class="countNum" :class="{ must: studioRunStore.todo?.counts.must }" :title="t`${openCount} 件待办`">
              <uiNumber :value="openCount" />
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
            @click="restore">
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
        <loadingPage v-model:visible="workspaceStore.projectLoadingVisible" v-model:drawn="workspaceStore.projectLoadingDrawn" :active="opening" />
        <i ref="scanRef" class="tabScan" aria-hidden="true" />
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, shallowRef, watch } from "vue";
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
import { t } from "@code2verse/i18n/vue";
import uiNumber from "@code2verse/node-shared/uiNumber";
import { useStudioRunStore, type ArtifactTabId } from "@/stores/studioRun";
import loadingPage from "@/components/loadingPage.vue";
import { useWorkspaceStore } from "@/stores/workspace";
import finalFilmTab from "./finalFilmTab.vue";
import previsTab from "./previsTab.vue";
import unfinishedTab from "./unfinishedTab.vue";

const props = defineProps<{ projectOpen: boolean }>();

const studioRunStore = useStudioRunStore();
const workspaceStore = useWorkspaceStore();
const openCount = computed(() => studioRunStore.todo?.counts.open ?? 0);
const viewport = reactive({
  width: typeof window !== "undefined" ? window.innerWidth : 1600,
});

// Same widths as leftNav: the open list grows a little on big screens, the folded rail is 60px.
const openNavWidth = computed(() => Math.min(300, Math.max(248, Math.round(viewport.width * 0.14))));
const navWidth = computed(() => studioRunStore.leftCollapsed ? 60 : openNavWidth.value);
const available = computed(() => viewport.width - navWidth.value);
const minPaneAt = (free: number) => Math.min(420, Math.max(320, Math.round(free * 0.45)));
const minPaneWidth = computed(() => minPaneAt(available.value));
// Not even the chat's 340px floor (index.vue) and the smallest pane fit side by side.
const narrow = computed(() => available.value < 340 + minPaneWidth.value);

// The 3D tab (and the 故事板 name) only for a C2D project folder; an ordinary workspace keeps 画布 and, when the tab
// saved last was 3D, shows the canvas.
const tabs = computed<{ id: ArtifactTabId; label: string; icon: typeof IconVector }[]>(() => [
  { id: "canvas", label: studioRunStore.c2dFolder ? "故事板" : "画布", icon: IconVector },
  ...(studioRunStore.c2dFolder ? [{ id: "previs" as const, label: "3D 预演", icon: IconCube3dSphere }] : []),
  { id: "film", label: "成片与剪辑", icon: IconMovie },
  { id: "unfinished", label: "待办", icon: IconListCheck },
]);
const shownTab = computed<ArtifactTabId>(() => (studioRunStore.activeTab === "previs" && !studioRunStore.c2dFolder ? "canvas" : studioRunStore.activeTab));
// The story canvas takes a few seconds to come up; the other tabs say themselves what they wait for.
const opening = computed(() => !!studioRunStore.openingTitle || workspaceStore.projectLoading && shownTab.value === "canvas");

// The one selected-tab block slides between tabs: measured from the shown tab (offset* ignores the maximize scale),
// again whenever a tab or the bar changes size (labels, counts, narrow container) and when the tab set changes.
const tabBarRef = shallowRef<HTMLElement>();
const indicator = reactive({ x: 0, width: 0, ready: false });
const indicatorStyle = computed(() => ({ width: `${indicator.width}px`, transform: `translateX(${indicator.x}px)` }));
let tabResizeObserver: ResizeObserver | undefined;

function measureIndicator() {
  const bar = tabBarRef.value;
  const button = bar?.querySelector<HTMLElement>(`[data-tab-id="${shownTab.value}"]`);
  if (!bar || !button?.offsetWidth) return;
  indicator.x = button.offsetLeft;
  indicator.width = button.offsetWidth;
  if (indicator.ready) return;
  // First placement without sliding: commit the position, then turn the transition on.
  void nextTick(() => {
    bar.getBoundingClientRect();
    indicator.ready = true;
  });
}

function observeTabs() {
  tabResizeObserver?.disconnect();
  const bar = tabBarRef.value;
  if (!bar) return;
  if (typeof ResizeObserver !== "undefined") {
    tabResizeObserver ??= new ResizeObserver(() => measureIndicator());
    tabResizeObserver.observe(bar);
    bar.querySelectorAll<HTMLElement>(".tabButton").forEach((button) => tabResizeObserver?.observe(button));
  }
  measureIndicator();
}

watch(tabBarRef, () => {
  indicator.ready = false;
  observeTabs();
}, { flush: "post" });
watch(tabs, observeTabs, { flush: "post" });
watch(shownTab, measureIndicator, { flush: "post" });

// A line sweeps the pane once, towards the side the new tab lies on.
const scanRef = shallowRef<HTMLElement>();
watch(shownTab, (to, from) => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const order = tabs.value.map(tab => tab.id);
  const ends = ["translateX(0)", "translateX(100%)"];
  if (order.indexOf(to) < order.indexOf(from)) ends.reverse();
  scanRef.value?.animate([
    { opacity: 0, transform: ends[0] },
    { opacity: 1, offset: 0.3 },
    { opacity: 0, transform: ends[1] },
  ], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
});

// Maximized: the pane covers the whole shell (fixed overlay, no resize handle) until 还原 or Esc; never saved. In a
// narrow window that is the only way the pane opens.
const maximized = computed(() => !studioRunStore.rightCollapsed && (studioRunStore.rightMaximized || narrow.value));
// The 3D desk is worked on while talking to the director, so there it only grows until the chat column is at its
// minimum width. The project list folds away for that long, and in a window below 1200px while a project is open or
// opening (so the split does not jump once it has loaded); its saved state stays as it was, and so does a fold or
// unfold by hand in the meantime.
const narrowFold = computed(() => (props.projectOpen || !!studioRunStore.openingTitle) && viewport.width < 1200);
const navFolded = shallowRef(false);
// Beside the chat only when that clearly widens the pane: below about 1200px the list is folded anyway and the chat
// is near its floor, so 铺满 covers the whole window there. The gain is taken against the split with the list as it
// would be without this fold, so it does not change once the list has folded.
const besideChatWidth = computed(() => Math.min(520, Math.max(380, Math.round(viewport.width * 0.22))));
const besideGain = computed(() => {
  const listOpen = !studioRunStore.leftCollapsed || navFolded.value && !narrowFold.value;
  return viewport.width - 60 - besideChatWidth.value - splitWidth(viewport.width - (listOpen ? openNavWidth.value : 60), 380);
});
const besideChat = computed(() => props.projectOpen && maximized.value && shownTab.value === "previs" && !narrow.value && besideGain.value >= 80);
const foldNav = computed(() => besideChat.value || narrowFold.value);
function placeNav(fold: boolean) {
  if (fold ? studioRunStore.leftCollapsed : !navFolded.value) return;
  navFolded.value = studioRunStore.leftCollapsed = fold;
}
watch(foldNav, placeNav, { immediate: true });
watch(() => studioRunStore.leftCollapsed, collapsed => {
  if (collapsed !== foldNav.value) navFolded.value = false;
});

// A narrow window keeps the pane to its rail, the same way and unsaved; an overlay already open stays open.
let paneFolded = false;
function placePane(fold: boolean) {
  if (fold ? studioRunStore.rightCollapsed || studioRunStore.rightMaximized : !paneFolded) return;
  paneFolded = studioRunStore.rightCollapsed = fold;
}
watch(() => narrow.value && (props.projectOpen || !!studioRunStore.openingTitle), placePane, { immediate: true });

function restore() {
  studioRunStore.setRightMaximized(false);
  if (narrow.value) paneFolded = studioRunStore.rightCollapsed = true;
}

function collapse() {
  paneFolded = false;
  studioRunStore.setRightMaximized(false);
  studioRunStore.setRightCollapsed(true);
}

// Esc from inside the pane (the board and the desk keep their own keys; a field or an open picker keeps its Esc).
// 成片 and 待办 take the focus of a click on plain content; the canvas must not, its shortcuts listen on the page body.
function restoreOnEscape(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null;
  if (!maximized.value || event.defaultPrevented || target?.closest("input,textarea,select,[contenteditable]")) return;
  restore();
}

// The chat keeps 380px, beside the 3D desk up to 520px on big screens. Until the divider is dragged it takes 40% of
// the width beside the list (380 to 760px); after that the pane keeps its share.
const chatMin = computed(() => besideChat.value ? besideChatWidth.value : 380);
const maxPaneWidth = computed(() => Math.max(minPaneWidth.value, available.value - chatMin.value));
const effectiveWidth = computed(() => splitWidth(available.value, chatMin.value));

/** The pane's width beside a list that leaves `free` px, the chat kept to at least `chat`. */
function splitWidth(free: number, chat: number) {
  const share = studioRunStore.rightShare;
  const wanted = share ? share * free : free - Math.min(760, Math.max(380, free * 0.4));
  const min = minPaneAt(free);
  return Math.round(Math.min(Math.max(min, free - chat), Math.max(min, wanted)));
}

const paneStyle = computed(() => {
  const width = `${studioRunStore.rightCollapsed ? 40 : besideChat.value ? maxPaneWidth.value : effectiveWidth.value}px`;
  return { width, flexBasis: width };
});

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
  setPaneWidth(current.startWidth + (current.startX - event.clientX));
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
  setPaneWidth(effectiveWidth.value + (event.key === "ArrowLeft" ? 24 : -24));
}

function setPaneWidth(width: number) {
  studioRunStore.setRightShare(Math.min(maxPaneWidth.value, Math.max(minPaneWidth.value, width)) / available.value);
}

function onWindowResize() {
  stopResize();
  viewport.width = window.innerWidth;
}

window.addEventListener("resize", onWindowResize);
onBeforeUnmount(() => {
  placeNav(false);
  placePane(false);
  stopResize();
  window.removeEventListener("resize", onWindowResize);
  tabResizeObserver?.disconnect();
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
  border-inline-start: 1px solid var(--uiLine);
  outline: 0;
  background: var(--uiPage);

  &.resizing {
    user-select: none;
  }

  &.maximized {
    position: fixed;
    inset: 0;
    z-index: 100;
    border-inline-start: 0;
  }

  // 铺满、还原、展开时窗格只做一次短促的透明度与缩放（不逐帧改尺寸，3D 画布不会每帧重排）。
  // 两种状态用不同的动画名，切换时动画会重新播放；收起时整块藏在屏外，不播放。
  &:not(.collapsed, .maximized, .besideChat) > .paneBody {
    animation: paneSettle var(--uiBase) var(--uiEase);
  }

  &:is(.maximized, .besideChat) > .paneBody {
    animation: paneGrow var(--uiSlow) var(--uiEase);
  }

  // 拖动把手：平时不可见，悬停或聚焦时浮现一条 2px 的选中色细线。
  .resizeHandle {
    position: absolute;
    top: 0;
    bottom: 0;
    inset-inline-start: -4px;
    width: 8px;
    z-index: 12;
    cursor: ew-resize;
    touch-action: none;
    outline: none;

    &::after {
      content: "";
      position: absolute;
      inset-block: 0;
      inset-inline-start: 3px;
      width: 2px;
      border-radius: 999px;
      background: var(--uiLive);
      opacity: 0;
      transition: opacity var(--uiFast);
    }

    &:hover::after,
    &:focus-visible::after {
      opacity: 1;
    }
  }

  &.resizing .resizeHandle::after {
    opacity: 1;
  }

  .collapsedRail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 40px;
    height: 100%;
    padding: 8px 4px;
    box-sizing: border-box;
    background: var(--uiShell);
    animation: railIn var(--uiBase) var(--uiEase);

    .railExpand,
    .railTab {
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--uiMuted);
      font: inherit;
      cursor: pointer;
      transition: background-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

      > svg {
        flex-shrink: 0;
        stroke-width: 1.75;
      }

      &:hover {
        background: color-mix(in srgb, var(--uiInk) 6%, transparent);
        color: var(--uiInk);
      }

      &:active {
        transform: scale(0.97);
      }

      &:focus-visible {
        outline: 2px solid var(--uiLive);
        outline-offset: 1px;
      }
    }

    .railExpand {
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      margin-bottom: 4px;
      padding: 0;
    }

    .railTab {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      width: 32px;
      padding: 10px 2px;
      font-size: 12px;
      font-weight: 550;

      .railText {
        writing-mode: vertical-rl;
        letter-spacing: 2px;
      }

      &.active {
        background: var(--uiCard);
        color: var(--uiInk);
        box-shadow: var(--uiShadow), 0 0 0 1px var(--uiLine);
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
    height: 48px;
    padding: 0 8px 0 10px;
    border-bottom: 1px solid var(--uiLine);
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
      position: relative;
      display: flex;
      align-items: center;
      gap: 2px;
      min-width: 0;
      padding: 3px;
      border-radius: calc(var(--ui-radius) + 3px);
      background: var(--uiShell);
      box-shadow: inset 0 0 0 1px var(--uiLine);
    }

    // 唯一的选中底块：量出选中标签的位置与宽度后滑过去（transform + width 由脚本写入）。
    .tabIndicator {
      position: absolute;
      top: 3px;
      left: 0;
      height: 28px;
      border-radius: var(--ui-radius);
      background: var(--uiCard);
      box-shadow: var(--uiShadow), 0 0 0 1px var(--uiLine);
      pointer-events: none;
      opacity: 0;

      &.ready {
        opacity: 1;
        transition:
          transform var(--uiSlow) var(--uiEase),
          width var(--uiSlow) var(--uiEase),
          opacity var(--uiFast);
      }
    }

    .tabButton {
      position: relative;
      z-index: 1;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 10px;
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--uiMuted);
      font: inherit;
      font-size: 13px;
      font-weight: 550;
      cursor: pointer;
      white-space: nowrap;
      transition: color var(--uiFast), transform var(--uiFast) var(--uiEase);

      > svg {
        stroke-width: 1.75;
      }

      &:hover,
      &.active {
        color: var(--uiInk);
      }

      &:active {
        transform: scale(0.97);
      }

      &:focus-visible {
        outline: 2px solid var(--uiLive);
        outline-offset: 1px;
      }

      .readyDot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--uiOk);

        &.lacking { background: var(--uiWarn); }
      }

      .countNum {
        margin-inline-start: -2px;
        color: var(--uiMuted);
        font-family: var(--uiMono);
        font-size: 11px;
        font-weight: 400;
        font-variant-numeric: tabular-nums;

        &.must { color: var(--uiWarn); }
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
        min-width: 28px;
        height: 28px;
        padding: 0 8px;
        border: 0;
        border-radius: var(--ui-radius);
        background: transparent;
        color: var(--uiMuted);
        font: inherit;
        font-size: 12px;
        font-weight: 550;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

        > svg {
          flex-shrink: 0;
          stroke-width: 1.75;
        }

        &:hover {
          background: color-mix(in srgb, var(--uiInk) 6%, transparent);
          color: var(--uiInk);
        }

        &:active {
          transform: scale(0.97);
        }

        &:focus-visible {
          outline: 2px solid var(--uiLive);
          outline-offset: 1px;
        }
      }
    }
  }

  .paneContent {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;

    // 各标签层始终挂载，只交叉淡入淡出：离开的层先淡出（更短），淡完才 visibility: hidden；
    // 不动尺寸和位置，3D 画布与视频不会因切换而重新布局。
    .tabLayer {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      transition: opacity var(--uiBase) var(--uiEase), visibility 0s linear 0s;

      &.inactiveTab {
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
        transition: opacity var(--uiFast) var(--uiEase), visibility 0s linear var(--uiFast);
      }
    }

    .tabScan {
      position: absolute;
      z-index: 5;
      inset: 0;
      opacity: 0;
      pointer-events: none;

      &::before {
        content: "";
        position: absolute;
        inset-block: 0;
        left: 0;
        width: 1.5px;
        background: var(--uiLive);
        box-shadow: 0 0 16px 1px color-mix(in srgb, var(--uiLive) 55%, transparent);
      }
    }
  }
}

@keyframes paneSettle {
  from {
    opacity: 0.55;
    transform: scale(0.992);
  }
}

@keyframes paneGrow {
  from {
    opacity: 0.4;
    transform: scale(0.975);
  }
}

@keyframes railIn {
  from {
    opacity: 0;
  }
}
</style>
