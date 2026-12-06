<template>
  <div class="c2dStoryFrame" :class="{ collapsed: !info.expanded, crosscut: info.isCrosscut, missing: info.sceneMissing }">
    <Handle id="frameIn" type="target" :position="Position.Left" :connectable="false" class="frameHandle" :style="handleStyle" />
    <Handle id="frameOut" type="source" :position="Position.Right" :connectable="false" class="frameHandle" :style="handleStyle" />
    <header class="frameHeader" :style="{ height: `${headerH}px` }">
      <span class="badge">{{ info.badge }}</span>
      <div class="titles">
        <strong class="title" :title="info.title">{{ info.title }}</strong>
        <span class="subtitle">{{ info.subtitle }}</span>
      </div>
      <div class="chips">
        <span v-for="chip in pendingChips(info.pending)" :key="chip.level" class="chip" :class="chip.level">{{ chip.text }}</span>
        <span v-if="!pendingChips(info.pending).length" class="chip none">无待处理</span>
      </div>
      <button
        type="button"
        class="toggle nodrag nopan"
        :aria-expanded="!!info.expanded"
        @pointerdown.stop
        @click.stop="toggleFrame">{{ info.expanded ? "收起" : "展开" }}</button>
    </header>
    <template v-if="info.expanded && info.multiSection">
      <div
        v-for="sec in info.sections ?? []"
        :key="sec.sectionId"
        class="sectionHeader"
        :style="{ top: `${sec.y}px`, height: `${sectionH}px` }">
        <span class="sectionLabel">{{ sec.label }}</span>
        <span v-for="chip in pendingChips(sec.pending)" :key="chip.level" class="chip" :class="chip.level">{{ chip.text }}</span>
        <span v-if="sec.pinned" class="pinned" title="本节有手连线，保持展开">有手连线</span>
        <button
          type="button"
          class="toggle nodrag nopan"
          :disabled="sec.pinned"
          :title="sec.pinned ? '本节有手连线，暂不能收起' : undefined"
          :aria-expanded="sec.expanded"
          @pointerdown.stop
          @click.stop="toggleSection(sec)">{{ sec.expanded ? "收起本节" : "展开本节" }}</button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Handle, Position, useNode } from "@vue-flow/core";

type Pending = { blocked?: number; decide?: number; stale?: number; running?: number };
type Section = { sectionId: string; index: number; label: string; expanded: boolean; pinned: boolean; y: number; pending?: Pending };
type FrameInfo = {
  projectId?: string;
  frameId?: string;
  badge?: string;
  title?: string;
  subtitle?: string;
  isCrosscut?: boolean;
  sceneMissing?: boolean;
  expanded?: boolean;
  multiSection?: boolean;
  headerH?: number;
  sectionHeaderH?: number;
  pending?: Pending;
  sections?: Section[];
};

defineOptions({ inheritAttrs: false });

const LEVELS = [
  { level: "blocked", label: "阻断" },
  { level: "decide", label: "需要人决定" },
  { level: "stale", label: "过期" },
  { level: "running", label: "运行中" },
] as const;

const { node } = useNode();
const info = computed<FrameInfo>(() => ((node.data as { c2d?: FrameInfo }).c2d ?? {}));
const headerH = computed(() => info.value.headerH ?? 76);
const sectionH = computed(() => info.value.sectionHeaderH ?? 36);
// Handles sit on the header's middle line, so edges stay put when the frame collapses.
const handleStyle = computed(() => ({ top: `${headerH.value / 2}px` }));

function pendingChips(pending?: Pending) {
  return LEVELS.filter(({ level }) => (pending?.[level] ?? 0) > 0).map(({ level, label }) => ({ level, text: `${label} ${pending![level]}` }));
}

// The stage bar runs the sync (sidecar keeps the collapse state) and re-applies the canvas.
function emitView(op: Record<string, unknown>) {
  window.dispatchEvent(new CustomEvent("c2dStorylineView", { detail: { projectId: info.value.projectId, op } }));
}

function toggleFrame() {
  emitView({ op: "toggleFrame", frameId: info.value.frameId, expanded: !info.value.expanded });
}

function toggleSection(sec: Section) {
  if (sec.pinned) return;
  emitView({ op: "toggleSection", sectionId: sec.sectionId, expanded: !sec.expanded });
}
</script>

<style scoped>
.c2dStoryFrame {
  position: relative;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  border: 1px solid color-mix(in srgb, var(--el-color-primary) 35%, transparent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--el-color-primary) 4%, transparent);
  pointer-events: none;
}

.c2dStoryFrame.crosscut {
  border-style: dashed;
}

.c2dStoryFrame.missing {
  border-color: color-mix(in srgb, var(--el-color-warning) 60%, transparent);
}

.frameHeader {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 14px;
  box-sizing: border-box;
  border-radius: 12px 12px 0 0;
  background: color-mix(in srgb, var(--el-color-primary) 9%, transparent);
}

.collapsed .frameHeader {
  border-radius: 12px;
}

.badge {
  flex: none;
  font-size: 22px;
  font-weight: 700;
  color: var(--el-color-primary);
}

.titles {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.title {
  font-size: 16px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subtitle {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px;
  max-width: 300px;
}

.chip {
  font-size: 12px;
  padding: 1px 7px;
  border-radius: 999px;
  white-space: nowrap;
  border: 1px solid currentColor;
}

.chip.blocked {
  color: #e5484d;
}

.chip.decide {
  color: #d97706;
}

.chip.stale {
  color: #8e4ec6;
}

.chip.running {
  color: #3b82f6;
}

.chip.none {
  color: var(--el-text-color-secondary);
  border-color: transparent;
}

.toggle {
  flex: none;
  pointer-events: auto;
  cursor: pointer;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color);
  background: var(--el-bg-color-overlay);
  color: var(--el-text-color-regular);
}

.toggle:hover:not(:disabled) {
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
}

.toggle:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.sectionHeader {
  position: absolute;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
  box-sizing: border-box;
  border-top: 1px dashed color-mix(in srgb, var(--el-color-primary) 30%, transparent);
  background: color-mix(in srgb, var(--el-color-primary) 6%, transparent);
}

.sectionLabel {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  color: var(--el-text-color-regular);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pinned {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.frameHandle {
  opacity: 0;
}
</style>
