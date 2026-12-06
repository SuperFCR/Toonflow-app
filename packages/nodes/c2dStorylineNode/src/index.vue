<template>
  <div class="c2dStoryFrame" :class="{ collapsed: !info.expanded, crosscut: info.isCrosscut, missing: info.sceneMissing }">
    <Handle id="frameIn" type="target" :position="Position.Left" :connectable="false" class="frameHandle" :style="handleStyle" />
    <Handle id="frameOut" type="source" :position="Position.Right" :connectable="false" class="frameHandle" :style="handleStyle" />
    <header class="frameHeader" :style="{ height: `${headerH}px` }">
      <span class="badge">{{ info.badge }}</span>
      <div class="titles">
        <strong class="title" :title="titleText">{{ titleText }}</strong>
        <span class="subtitle">{{ subtitleText }}</span>
      </div>
      <div class="chips">
        <span v-for="chip in pendingChips(info.pending)" :key="chip.level" class="chip" :class="chip.level">{{ chip.text }}</span>
        <span v-if="!pendingChips(info.pending).length" class="chip none">{{ L.noPending }}</span>
      </div>
      <button
        type="button"
        class="toggle nodrag nopan"
        :aria-expanded="!!info.expanded"
        @pointerdown.stop
        @click.stop="toggleFrame">{{ info.expanded ? L.collapse : L.expand }}</button>
    </header>
    <template v-if="info.expanded && info.multiSection">
      <div
        v-for="sec in info.sections ?? []"
        :key="sec.sectionId"
        class="sectionHeader"
        :style="{ top: `${sec.y}px`, height: `${sectionH}px` }">
        <span class="sectionLabel">{{ sectionText(sec) }}</span>
        <span v-for="chip in pendingChips(sec.pending)" :key="chip.level" class="chip" :class="chip.level">{{ chip.text }}</span>
        <span v-if="sec.pinned" class="pinned" :title="L.pinnedTip">{{ L.pinned }}</span>
        <button
          type="button"
          class="toggle nodrag nopan"
          :disabled="sec.pinned"
          :title="sec.pinned ? L.pinnedNoCollapse : undefined"
          :aria-expanded="sec.expanded"
          @pointerdown.stop
          @click.stop="toggleSection(sec)">{{ sec.expanded ? L.collapseSection : L.expandSection }}</button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Handle, Position, useNode } from "@vue-flow/core";
import { c2dFormat, c2dLang, type C2dLang, type C2dTerm } from "@toonflow/node-shared/c2dLang";

type Pending = { blocked?: number; decide?: number; stale?: number; running?: number };
/** Film range of a frame or section (sidecar storyline.span_times). */
type FilmSpan = { startSec: number; endSec: number; durationSec: number; approx: boolean; source: string; missingCalls: number };
type Section = {
  sectionId: string;
  index: number;
  label: string;
  expanded: boolean;
  pinned: boolean;
  y: number;
  pending?: Pending;
  film?: FilmSpan | null;
  span?: string;
  shotCount?: number;
};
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
  film?: FilmSpan | null;
  titleKind?: "scene" | "crosscut" | "missing" | "orphans";
  sceneIds?: string[];
  counts?: { shots: number; calls: number; sections: number };
};

defineOptions({ inheritAttrs: false });

// zh/en labels (English terms from Code2Verse docs/c2d2v/glossary.yaml: 生成段 = Segment, 成片 = Final film).
const TERMS = {
  blocked: { zh: "阻断", en: "Blocked" },
  decide: { zh: "需要人决定", en: "Needs a decision" },
  stale: { zh: "过期", en: "Out of date" },
  running: { zh: "运行中", en: "Running" },
  noPending: { zh: "无待处理", en: "Nothing pending" },
  collapse: { zh: "收起", en: "Collapse" },
  expand: { zh: "展开", en: "Expand" },
  collapseSection: { zh: "收起本节", en: "Collapse section" },
  expandSection: { zh: "展开本节", en: "Expand section" },
  pinned: { zh: "有手连线", en: "Hand-linked" },
  pinnedTip: { zh: "本节有手连线，保持展开", en: "This section has hand-drawn links and stays open" },
  pinnedNoCollapse: { zh: "本节有手连线，暂不能收起", en: "This section has hand-drawn links and can't collapse yet" },
  // English labels built from the structured fields; Chinese ones come ready-made from the sidecar.
  crosscut: { zh: "交叉剪辑", en: "Cross-cut" },
  sceneMissing: { zh: "场景缺失", en: "Scene missing" },
  orphans: { zh: "没有对应镜头的生成段", en: "Segments without shots" },
  shots: { zh: "{n} 镜", en: "{n} shots" },
  segments: { zh: "{n} 段", en: "{n} segments" },
  sections: { zh: "{n} 节", en: "{n} sections" },
  section: { zh: "第 {n} 节", en: "Section {n}" },
  film: { zh: "成片", en: "Final film" },
  plan: { zh: "计划", en: "Plan" },
  about: { zh: "约", en: "about" },
  seconds: { zh: "秒", en: "s" },
  notInFilm: { zh: "（{n} 段不在成片里）", en: " ({n} segments not in the film)" },
} satisfies Record<string, C2dTerm>;
type TermKey = keyof typeof TERMS;

const LEVELS = ["blocked", "decide", "stale", "running"] as const;

const { node } = useNode();
const info = computed<FrameInfo>(() => ((node.data as { c2d?: FrameInfo }).c2d ?? {}));
const L = computed(() => labels(c2dLang.value));
// English needs the structured fields (newer sidecars); without them the sidecar's Chinese text shows.
const composeEn = computed(() => c2dLang.value === "en" && !!info.value.counts);
const titleText = computed(() => {
  const i = info.value;
  if (!composeEn.value || !i.titleKind || i.titleKind === "scene") return i.title ?? "";
  if (i.titleKind === "crosscut") return `${L.value.crosscut} · ${(i.sceneIds ?? []).join(" / ")}`;
  return i.titleKind === "missing" ? L.value.sceneMissing : L.value.orphans;
});
const subtitleText = computed(() => {
  const i = info.value;
  if (!composeEn.value || !i.counts) return i.subtitle ?? "";
  const { shots, calls, sections } = i.counts;
  return [shots ? c2dFormat(L.value.shots, { n: shots }) : "", calls ? c2dFormat(L.value.segments, { n: calls }) : "",
    i.multiSection ? c2dFormat(L.value.sections, { n: sections }) : "", i.film ? filmLabel(i.film) : ""]
    .filter(Boolean).join(" · ");
});
const headerH = computed(() => info.value.headerH ?? 76);
const sectionH = computed(() => info.value.sectionHeaderH ?? 36);
// Handles sit on the header's middle line, so edges stay put when the frame collapses.
const handleStyle = computed(() => ({ top: `${headerH.value / 2}px` }));

function labels(lang: C2dLang) {
  return Object.fromEntries(Object.entries(TERMS).map(([key, term]) => [key, term[lang]])) as Record<TermKey, string>;
}

/** 00:06.0 (minutes:seconds.tenths); 1:02:03.4 from an hour on (sidecar storyline.timecode). */
function timecode(sec: number) {
  const tenths = Math.round(Math.max(0, sec) * 10);
  const hours = Math.floor(tenths / 36000);
  const minutes = Math.floor((tenths % 36000) / 600);
  const rest = tenths % 600;
  const text = `${String(minutes).padStart(2, "0")}:${String(Math.floor(rest / 10)).padStart(2, "0")}.${rest % 10}`;
  return hours ? `${hours}:${text}` : text;
}

function filmLabel(film: FilmSpan) {
  const about = film.approx ? `${L.value.about} ` : "";
  const head = film.source === "planned" ? L.value.plan : L.value.film;
  const missing = film.missingCalls && film.source !== "planned" ? c2dFormat(L.value.notInFilm, { n: film.missingCalls }) : "";
  return `${head} ${about}${timecode(film.startSec)}–${timecode(film.endSec)} · ${about}${film.durationSec.toFixed(1)} ${L.value.seconds}${missing}`;
}

function sectionText(sec: Section) {
  if (!composeEn.value || sec.shotCount === undefined) return sec.label;
  const time = sec.film ? `${sec.film.approx ? `${L.value.about} ` : ""}${timecode(sec.film.startSec)}–${timecode(sec.film.endSec)}` : "";
  return [c2dFormat(L.value.section, { n: sec.index }), sec.span ?? "", c2dFormat(L.value.shots, { n: sec.shotCount }), time]
    .filter(Boolean).join(" · ");
}

function pendingChips(pending?: Pending) {
  return LEVELS.filter((level) => (pending?.[level] ?? 0) > 0).map((level) => ({ level, text: `${L.value[level]} ${pending![level]}` }));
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
