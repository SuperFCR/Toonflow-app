<template>
  <div class="c2dStoryFrame" :class="{ collapsed: !info.expanded, crosscut: info.isCrosscut, missing: info.sceneMissing }">
    <Handle id="frameIn" type="target" :position="Position.Left" :connectable="false" class="frameHandle" :style="handleStyle" />
    <Handle id="frameOut" type="source" :position="Position.Right" :connectable="false" class="frameHandle" :style="handleStyle" />
    <header class="frameHeader" :style="{ height: `${headerH}px` }">
      <span class="badge">{{ info.badge }}</span>
      <div class="titles">
        <strong class="title" :title="titleTip">{{ titleText }}</strong>
        <span class="subtitle">{{ subtitleText }}</span>
      </div>
      <div class="chips">
        <span v-for="chip in pendingChips(info.pending)" :key="chip.level" class="chip" :class="chip.level">{{ chip.text }}</span>
        <span v-if="!pendingChips(info.pending).length" class="chip none">{{ L.noPending }}</span>
      </div>
      <!-- 白模预演: one free TrumanMap board per scene (per 03 location); the stage bar opens it. -->
      <div v-if="boards.length" class="boards">
        <div v-for="b in boards" :key="b.key" class="boardRow">
          <span v-for="chip in b.chips" :key="chip.text" class="chip" :class="chip.level" :title="chip.tip">{{ chip.text }}</span>
          <button
            type="button"
            class="toggle nodrag nopan"
            :disabled="!!b.disabledReason"
            :title="b.disabledReason || L.boardTip"
            @pointerdown.stop
            @click.stop="openBoard(b)">{{ b.label }}</button>
        </div>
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
        <span class="sectionLabel" :title="sec.span || undefined">{{ sectionText(sec) }}</span>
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
import { sceneLabel } from "@toonflow/node-shared/c2dLabels";
import { emitC2dOpenTrumanMap } from "@toonflow/node-shared/c2dClient";
import { trumanMapEntries, useTrumanMapStatus, type TrumanMapEntry, type TrumanMapLocation } from "@toonflow/node-shared/c2dTrumanMap";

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
  blocked: { zh: "卡住了", en: "Blocked" },
  decide: { zh: "等你决定", en: "Needs a decision" },
  stale: { zh: "需要更新", en: "Out of date" },
  running: { zh: "运行中", en: "Running" },
  noPending: { zh: "无待处理", en: "Nothing pending" },
  collapse: { zh: "收起", en: "Collapse" },
  expand: { zh: "展开", en: "Expand" },
  collapseSection: { zh: "收起本节", en: "Collapse section" },
  expandSection: { zh: "展开本节", en: "Expand section" },
  pinned: { zh: "有手动连线", en: "Hand-linked" },
  pinnedTip: { zh: "本节有手动连线，保持展开", en: "This section has hand-drawn links and stays open" },
  pinnedNoCollapse: { zh: "本节有手动连线，暂时不能收起", en: "This section has hand-drawn links and can't collapse yet" },
  // Labels built from the structured fields (newer sidecars); older sidecars only send ready-made Chinese text.
  crosscut: { zh: "交叉剪辑", en: "Cross-cut" },
  scenes: { zh: "第 {list} 场", en: "Scenes {list}" },
  sceneMissing: { zh: "场景缺失", en: "Scene missing" },
  orphans: { zh: "没有对应镜头的生成段", en: "Segments without shots" },
  shots: { zh: "{n} 镜", en: "{n} shots" },
  segments: { zh: "{n} 段", en: "{n} segments" },
  sections: { zh: "{n} 节", en: "{n} sections" },
  section: { zh: "第 {n} 节", en: "Section {n}" },
  film: { zh: "成片", en: "Final film" },
  plan: { zh: "计划", en: "Plan" },
  about: { zh: "约", en: "about" },
  seconds: { zh: "{n} 秒", en: "{n} s" },
  notInFilm: { zh: "{n} 段不在成片里", en: "{n} segments not in the film" },
  extras: { zh: "（{list}）", en: " ({list})" },
  listSep: { zh: "，", en: ", " },
  // 白模预演 (TrumanMap) board of the scene's 03 location.
  board: { zh: "白模预演 · {scene}（免费，不调用模型）", en: "Blockout board · {scene} (free, no model calls)" },
  boardTip: {
    zh: "在白模预演里打开这一场的 03 白模：免费，不调用模型；在里面的改动只留在白模预演里",
    en: "Open this scene's 03 blockout on the board: free, no model calls; changes stay on the board",
  },
  boardEdited: { zh: "白模预演改了 {n} 个机位", en: "{n} cameras changed on the board" },
  boardEditedTip: {
    zh: "这些改动只保存在白模预演里，还没有回到 03 白模和 04 视频",
    en: "These changes are kept on the board only; they have not gone back into 03 or 04",
  },
  boardStale: { zh: "白模预演已过时", en: "Board out of date" },
  boardStaleTip: {
    zh: "03 白模在第 {n} 版白模预演之后重新算过；打开时可以新建一版（免费）",
    en: "03 was solved again after board version {n}; you can start a new version (free) when opening it",
  },
  boardBroken: { zh: "白模预演文件有问题", en: "Board file problem" },
} satisfies Record<string, C2dTerm>;
type TermKey = keyof typeof TERMS;

const LEVELS = ["blocked", "decide", "stale", "running"] as const;

const { node } = useNode();
const info = computed<FrameInfo>(() => ((node.data as { c2d?: FrameInfo }).c2d ?? {}));
const L = computed(() => labels(c2dLang.value));
// Labels are built from the structured fields (newer sidecars), so no scene id or shot id is printed; without them
// the sidecar's ready-made Chinese text shows.
const composed = computed(() => !!info.value.counts);
const titleText = computed(() => {
  const i = info.value;
  if (!composed.value || !i.titleKind) return i.title ?? "";
  if (i.titleKind === "scene") return sceneTitle(i);
  if (i.titleKind === "crosscut") return `${L.value.crosscut} · ${scenesText(i.sceneIds ?? [])}`;
  return i.titleKind === "missing" ? L.value.sceneMissing : L.value.orphans;
});
// The sidecar's own title (scene ids, original scene name) stays in the tooltip for support.
const titleTip = computed(() => {
  const raw = info.value.title ?? "";
  return raw && raw !== titleText.value ? `${titleText.value}（${raw}）` : titleText.value;
});
const subtitleText = computed(() => {
  const i = info.value;
  if (!composed.value || !i.counts) return i.subtitle ?? "";
  const { shots, calls, sections } = i.counts;
  return [shots ? c2dFormat(L.value.shots, { n: shots }) : "", calls ? c2dFormat(L.value.segments, { n: calls }) : "",
    i.multiSection ? c2dFormat(L.value.sections, { n: sections }) : "", i.film ? filmLabel(i.film) : ""]
    .filter(Boolean).join(" · ");
});
// One status per project for every frame, reloaded after each canvas sync (the sync replaces the node data).
const boardStatus = useTrumanMapStatus(() => (info.value.sceneIds?.length ? info.value.projectId : null), () => node.data);
const boards = computed(() => trumanMapEntries(boardStatus.value, info.value.sceneIds ?? []).map((entry) => {
  const scene = sceneLabel(entry.sceneId, null, c2dLang.value);
  return { ...entry, label: c2dFormat(L.value.board, { scene: entry.parts > 1 ? `${scene} · ${entry.part}/${entry.parts}` : scene }), chips: boardChips(entry.location) };
}));
const headerH = computed(() => info.value.headerH ?? 76);
const sectionH = computed(() => info.value.sectionHeaderH ?? 36);
// Handles sit on the header's middle line, so edges stay put when the frame collapses.
const handleStyle = computed(() => ({ top: `${headerH.value / 2}px` }));

function labels(lang: C2dLang) {
  return Object.fromEntries(Object.entries(TERMS).map(([key, term]) => [key, term[lang]])) as Record<TermKey, string>;
}

const SCENE_ID = /^(?:L\d+)?(?:scene|sc|s)_?(\d+)$/i;

/** 「第 1 场」, plus the scene name when the sidecar title carries a Chinese one (sceneLabel drops English names). */
function sceneTitle(i: FrameInfo) {
  const id = i.sceneIds?.[0] ?? "";
  const raw = i.title ?? "";
  if (!id) return raw;
  if (raw === id || !raw) return sceneLabel(id, null, c2dLang.value);
  const prefix = `${id} · `;
  return raw.startsWith(prefix) ? sceneLabel(id, raw.slice(prefix.length), c2dLang.value) : raw;
}

/** 「第 4 / 5 / 6 场」 for a cross-cut; ids of another shape are named one by one. */
function scenesText(ids: string[]) {
  const nums = ids.map(id => SCENE_ID.exec(id.trim())?.[1]);
  if (nums.length && nums.every(Boolean)) return c2dFormat(L.value.scenes, { list: nums.map(Number).join(" / ") });
  return ids.map(id => sceneLabel(id, null, c2dLang.value)).join(" / ");
}

/** 0:06 (minutes:seconds); 1:02:03 from an hour on. */
function clock(sec: number) {
  const total = Math.round(Math.max(0, sec));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

function filmRange(film: FilmSpan) {
  return `${film.approx ? `${L.value.about} ` : ""}${clock(film.startSec)}–${clock(film.endSec)}`;
}

function filmLabel(film: FilmSpan) {
  const head = film.source === "planned" ? L.value.plan : L.value.film;
  const dur = film.durationSec < 10 ? Number(film.durationSec.toFixed(1)) : Math.round(film.durationSec);
  const extras = [c2dFormat(L.value.seconds, { n: dur })];
  if (film.missingCalls && film.source !== "planned") extras.push(c2dFormat(L.value.notInFilm, { n: film.missingCalls }));
  return `${head} ${filmRange(film)}${c2dFormat(L.value.extras, { list: extras.join(L.value.listSep) })}`;
}

// The section's shot span (B01_S01–B01_S10) is not shown; it stays in the label's tooltip.
function sectionText(sec: Section) {
  if (!composed.value || sec.shotCount === undefined) return sec.label;
  return [c2dFormat(L.value.section, { n: sec.index }), c2dFormat(L.value.shots, { n: sec.shotCount }), sec.film ? filmRange(sec.film) : ""]
    .filter(Boolean).join(" · ");
}

/** Chips of the scene's latest board: cannot be read, 03 changed since, cameras changed on the board. */
function boardChips(loc: TrumanMapLocation | null) {
  const chips: { level: "blocked" | "stale" | "decide"; text: string; tip: string }[] = [];
  if (!loc?.generation) return chips;
  if (loc.boardIssue) return [{ level: "blocked", text: L.value.boardBroken, tip: loc.boardIssue }];
  if (loc.stale) chips.push({ level: "stale", text: L.value.boardStale, tip: c2dFormat(L.value.boardStaleTip, { n: loc.generation }) });
  if (loc.editedShots.length) chips.push({ level: "decide", text: c2dFormat(L.value.boardEdited, { n: loc.editedShots.length }), tip: L.value.boardEditedTip });
  return chips;
}

function openBoard(entry: TrumanMapEntry) {
  const projectId = info.value.projectId;
  if (!projectId || !entry.location || entry.disabledReason) return;
  emitC2dOpenTrumanMap({ projectId, locationId: entry.location.locationId, sceneId: entry.sceneId, boardIssue: entry.location.boardIssue });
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

.boards {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  max-height: 100%;
  overflow-y: auto;
  pointer-events: auto;
}

.boardRow {
  display: flex;
  align-items: center;
  gap: 4px;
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
