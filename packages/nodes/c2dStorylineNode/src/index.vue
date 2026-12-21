<template>
  <div class="c2dStoryFrame" :class="{ collapsed: !info.expanded, crosscut: info.isCrosscut, missing: info.sceneMissing, assetGroup: isAssetGroup }">
    <Handle id="frameIn" type="target" :position="Position.Left" :connectable="false" class="frameHandle" :style="handleStyle" />
    <Handle id="frameOut" type="source" :position="Position.Right" :connectable="false" class="frameHandle" :style="handleStyle" />
    <header class="frameHeader" :style="{ height: `${headerH}px` }">
      <span v-if="!isAssetGroup" class="badge">{{ info.badge }}</span>
      <div class="titles">
        <strong class="title" :title="titleTip">{{ titleText }}</strong>
        <span class="subtitle">{{ subtitleText }}</span>
      </div>
      <div v-if="!isAssetGroup" class="chips">
        <span v-for="chip in pendingChips(info.pending)" :key="chip.level" class="chip" :class="chip.level">{{ chip.text }}</span>
        <span v-if="!pendingChips(info.pending).length" class="chip none">{{ L.noPending }}</span>
        <!-- 05 scene editor's notes and 04 scene director's notes: a popover over the cards (the frame lies under them). -->
        <button
          v-if="notesChip"
          ref="notesBtn"
          type="button"
          class="chip notesChip nodrag nopan"
          :class="{ flagged: flaggedNotes }"
          :aria-expanded="notesOpen"
          @pointerdown.stop
          @click.stop="toggleNotes">{{ notesChip }}</button>
      </div>
      <!-- 白模预演: one free TrumanMap board per scene (per 03 location); the stage bar opens it. -->
      <div v-if="boards.length" class="boards">
        <div v-for="b in boards" :key="b.key" class="boardRow">
          <span v-for="chip in b.chips" :key="chip.text" class="chip" :class="chip.level" :title="chip.tip">{{ chip.text }}</span>
          <!-- A Stage 03 V4 previs: the board is off until the free 「准备调机位」 ran; the stage bar runs it. -->
          <button
            v-if="b.needsPrepare"
            type="button"
            class="toggle nodrag nopan"
            :disabled="runReadOnly"
            :title="runReadOnly ? c2dReadOnlyTip : (b.disabledReason || L.prepareTip)"
            @pointerdown.stop
            @click.stop="prepareBoards">{{ L.prepare }}</button>
          <button
            v-else
            type="button"
            class="toggle nodrag nopan"
            :disabled="!!b.disabledReason"
            :title="b.disabledReason || L.boardTip"
            @pointerdown.stop
            @click.stop="openBoard(b)">{{ b.label }}</button>
        </div>
      </div>
      <button
        v-if="info.sceneCut"
        type="button"
        class="toggle nodrag nopan"
        :disabled="!playRange"
        :title="playRange ? c2dFormat(L.playSceneTip, { range: `${clock(playRange.startSec)}–${clock(playRange.endSec)}` }) : L.playSceneOff"
        @pointerdown.stop
        @click.stop="playScene">{{ L.playScene }}</button>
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
    <teleport to="body">
      <div v-if="notesOpen" ref="notesPop" class="sceneNotesPop" :style="notesPos" role="dialog" :aria-label="titleText">
        <section v-if="cutNotes.length">
          <h4>{{ L.editorHead }}</h4>
          <div v-for="(note, i) in cutNotes" :key="i" class="noteRow" :class="{ flagged: note.flaggedForRegen }">
            <p :title="note.callId"><strong v-if="note.flaggedForRegen" class="regen">{{ L.regen }}</strong>{{ noteText(note) }}</p>
            <div class="noteActions">
              <button type="button" class="toggle" @click="openPeer('cutPanel', note.callId)">{{ L.openCutDesk }}</button>
              <button type="button" class="toggle" @click="openPeer('rollout', note.callId)">{{ L.openVideoCard }}</button>
            </div>
          </div>
        </section>
        <section v-if="directorLines.length">
          <h4>{{ L.directorHead }}</h4>
          <p v-for="(line, i) in directorLines" :key="i" :title="line.callId || undefined">{{ line.text }}</p>
        </section>
      </div>
    </teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { Handle, Position, useNode } from "@vue-flow/core";
import { c2dFormat, c2dLang, type C2dLang, type C2dTerm } from "@code2verse/node-shared/c2dLang";
import { callLabel, sceneEditLayerLabel, sceneLabel } from "@code2verse/node-shared/c2dLabels";
import {
  c2dReadOnlyTip, emitC2dOpenPeerCard, emitC2dOpenTrumanMap, emitC2dPlayFilmRange, useC2dRunState,
} from "@code2verse/node-shared/c2dClient";
import {
  emitC2dPrepareCameraEdit,
  trumanMapEntries,
  useTrumanMapStatus,
  type TrumanMapEntry,
  type TrumanMapLocation,
} from "@code2verse/node-shared/c2dTrumanMap";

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
/** A 05 scene-editor note on one of the frame's segments (sidecar scene_work.scene_cut; windows in take seconds). */
type SceneCutNote = {
  callId: string;
  layer?: string | null;
  notes: string;
  sourceWindowS: [number, number] | null;
  flaggedForRegen: boolean;
};
type FrameInfo = {
  // "frame": a story frame (scene); "assetGroup": a 02A group (画风 / 角色 / 场景簇 / 道具 / 声音与配乐).
  kind?: "frame" | "assetGroup";
  count?: number;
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
  // 05 scene editor on the frame's segments; the button plays the film over the frame's seconds.
  sceneCut?: {
    notes: SceneCutNote[];
    previewUrl: string | null;
    startSec: number | null;
    endSec: number | null;
  } | null;
  // 04 scene director: shared scene notes, its replies to the review and its notes for the editor, per segment.
  sceneDirector?: {
    sceneNotes: string[];
    replies: { callId: string; text: string }[];
    editorNotes: { callId: string; text: string }[];
  } | null;
};

defineOptions({ inheritAttrs: false });

// zh/en labels (English terms from Code2Verse docs/c2d2v/glossary.yaml: 生成段 = Segment, 成片 = Final film).
const TERMS = {
  blocked: { zh: "异常阻塞", en: "Blocked" },
  decide: { zh: "待确认", en: "Needs confirmation" },
  stale: { zh: "待更新", en: "Needs update" },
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
  // 场景布局板 (TrumanMap) board of the scene's 03 location.
  board: { zh: "场景布局板 · {scene}", en: "Layout board · {scene}" },
  boardTip: {
    zh: "打开本场的场景布局板（本地布景参考，不调用模型，不自动回写 03/04）",
    en: "Open this scene's layout board (local reference, no model calls, does not overwrite 03/04)",
  },
  boardEdited: { zh: "布局板已调整 {n} 处机位", en: "{n} cameras edited on board" },
  boardEditedTip: {
    zh: "修改仅保存在场景布局板中，尚未同步至预演与视频",
    en: "Changes stay on the layout board and are not synced to 03/04",
  },
  boardStale: { zh: "布局板待更新", en: "Board outdated" },
  boardStaleTip: {
    zh: "预演在第 {n} 版布局板之后已更新，打开时可新建版本",
    en: "previs updated after board version {n}; you can create a new version when opening",
  },
  boardBroken: { zh: "布局板文件异常", en: "Board file error" },
  // Short verb + object (glossary rule_names); the tooltip (the sidecar's reason) says it is free and calls no AI.
  prepare: { zh: "准备调机位", en: "Prepare camera edit" },
  prepareTip: {
    zh: "这个项目使用 V4 预演，打开场景布局板、调机位前要先准备一次（免费，不调用 AI）",
    en: "This project uses V4 previs: prepare it once before opening the layout board or editing cameras (free, no AI)",
  },
  cards: { zh: "{n} 张", en: "{n} cards" },
  // The per-scene preview the 05 editor watched is not kept: the button plays the final film over this scene.
  playScene: { zh: "▶ 本场粗剪", en: "▶ Scene cut" },
  playSceneTip: { zh: "播放成片里本场这一段（{range}）", en: "Play this scene's part of the final film ({range})" },
  playSceneOff: {
    zh: "还没有成片，或成片里没有本场的位置；导出成片后可以看本场粗剪",
    en: "No final film yet, or the film has no times for this scene; export the film to watch the scene cut",
  },
  editorChip: { zh: "剪辑师 {n} 条", en: "Editor: {n} notes" },
  directorChip: { zh: "导演说明", en: "Director notes" },
  editorHead: { zh: "05 场剪辑师", en: "05 scene editor" },
  directorHead: { zh: "04 场景导演", en: "04 scene director" },
  segment: { zh: "某一段", en: "A segment" },
  sourceWindow: { zh: "源片 {a}–{b} 秒", en: "source {a}–{b} s" },
  regen: { zh: "建议重拍", en: "Re-shoot" },
  openCutDesk: { zh: "打开剪辑台", en: "Open cut desk" },
  openVideoCard: { zh: "打开视频卡", en: "Open video card" },
  reply: { zh: "回复审稿", en: "Reply to review" },
  forEditor: { zh: "给剪辑师", en: "For the editor" },
  colon: { zh: "：", en: ": " },
} satisfies Record<string, C2dTerm>;
type TermKey = keyof typeof TERMS;

const LEVELS = ["blocked", "decide", "stale", "running"] as const;

const { node } = useNode();
const info = computed<FrameInfo>(() => ((node.data as { c2d?: FrameInfo }).c2d ?? {}));
const isAssetGroup = computed(() => info.value.kind === "assetGroup");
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
  // ACT: a 02A group's title and subtitle come only as the sidecar's Chinese text; send a group kind to translate them.
  if (isAssetGroup.value) return [c2dFormat(L.value.cards, { n: i.count ?? 0 }), i.subtitle ?? ""].filter(Boolean).join(" · ");
  if (!composed.value || !i.counts) return i.subtitle ?? "";
  const { shots, calls, sections } = i.counts;
  return [shots ? c2dFormat(L.value.shots, { n: shots }) : "", calls ? c2dFormat(L.value.segments, { n: calls }) : "",
    i.multiSection ? c2dFormat(L.value.sections, { n: sections }) : "", i.film ? filmLabel(i.film) : ""]
    .filter(Boolean).join(" · ");
});
const { readOnly: runReadOnly } = useC2dRunState(() => info.value.projectId);
// One status per project for every frame, reloaded after each canvas sync (the sync replaces the node data).
const boardStatus = useTrumanMapStatus(() => (info.value.sceneIds?.length ? info.value.projectId : null), () => node.data);
const boards = computed(() => {
  const entries = trumanMapEntries(boardStatus.value, info.value.sceneIds ?? []);
  // 「准备调机位」 is project-wide: on a cross-cut frame show one prepare button instead of N identical ones.
  const list = entries.length > 1 && entries.every(e => e.needsPrepare) ? [entries[0]!] : entries;
  return list.map((entry) => {
    const scene = sceneLabel(entry.sceneId, null, c2dLang.value);
    return { ...entry, label: c2dFormat(L.value.board, { scene: entry.parts > 1 ? `${scene} · ${entry.part}/${entry.parts}` : scene }), chips: boardChips(entry.location) };
  });
});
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

function prepareBoards() {
  const projectId = info.value.projectId;
  if (projectId && !runReadOnly.value) emitC2dPrepareCameraEdit(projectId);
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

// ---- 05 scene cut and the scene notes ----
const playRange = computed(() => {
  const c = info.value.sceneCut;
  return c?.previewUrl && c.startSec != null && c.endSec != null ? { startSec: c.startSec, endSec: c.endSec } : null;
});

function playScene() {
  const projectId = info.value.projectId;
  if (projectId && playRange.value) emitC2dPlayFilmRange({ projectId, ...playRange.value, label: titleText.value });
}

const cutNotes = computed(() => info.value.sceneCut?.notes ?? []);
const flaggedNotes = computed(() => cutNotes.value.some(n => n.flaggedForRegen));

/** 「第 3 段」 or the segment's shots; an id of another shape is never shown raw (it stays in the row's tooltip). */
function callName(callId: string) {
  const label = callLabel(callId, undefined, c2dLang.value);
  return label && label !== callId ? label : L.value.segment;
}

/** 「<segment> · 源片 a–b 秒 · <layer> · notes」. */
function noteText(note: SceneCutNote) {
  const win = note.sourceWindowS?.map(v => Math.round(v * 100) / 100);
  return [callName(note.callId), win ? c2dFormat(L.value.sourceWindow, { a: win[0], b: win[1] }) : "",
    note.layer ? sceneEditLayerLabel(note.layer, c2dLang.value) : "", note.notes].filter(Boolean).join(" · ");
}

const directorLines = computed(() => {
  const d = info.value.sceneDirector;
  if (!d) return [];
  const line = (r: { callId: string; text: string }, kind: string) => ({ callId: r.callId, text: `${callName(r.callId)} · ${kind}${L.value.colon}${r.text}` });
  return [...d.sceneNotes.map(text => ({ callId: "", text })), ...d.replies.map(r => line(r, L.value.reply)),
    ...d.editorNotes.map(r => line(r, L.value.forEditor))];
});

const notesChip = computed(() => [cutNotes.value.length ? c2dFormat(L.value.editorChip, { n: cutNotes.value.length }) : "",
  directorLines.value.length ? L.value.directorChip : ""].filter(Boolean).join(" · "));

const notesOpen = ref(false);
const notesPos = ref<Record<string, string>>({});
const notesBtn = ref<HTMLElement | null>(null);
const notesPop = ref<HTMLElement | null>(null);

// Fixed under (or above, near the bottom of the window) the chip; the canvas moving closes it.
function toggleNotes() {
  const box = notesBtn.value?.getBoundingClientRect();
  if (notesOpen.value || !box) {
    notesOpen.value = false;
    return;
  }
  const left = `${Math.max(8, Math.min(box.left, window.innerWidth - 448))}px`;
  notesPos.value = box.bottom > window.innerHeight * 0.55
    ? { left, bottom: `${window.innerHeight - box.top + 6}px` }
    : { left, top: `${box.bottom + 6}px` };
  notesOpen.value = true;
}

function closeNotesOutside(ev: Event) {
  const target = ev.target as Node;
  if (!notesPop.value?.contains(target) && !notesBtn.value?.contains(target)) notesOpen.value = false;
}

function closeNotesOnEscape(ev: Event) {
  if ((ev as KeyboardEvent).key === "Escape") notesOpen.value = false;
}

function listenNotes(on: boolean) {
  const method = on ? "addEventListener" : "removeEventListener";
  window[method]("pointerdown", closeNotesOutside, true);
  window[method]("wheel", closeNotesOutside, true);
  window[method]("keydown", closeNotesOnEscape);
}

watch(notesOpen, listenNotes);
onBeforeUnmount(() => listenNotes(false));

// 「打开剪辑台」 opens the cut desk on this segment; 「打开视频卡」 only goes to the card: the stage bar reveals the
// collapsed section holding it first, then focuses it (c2dLocateTarget), with no re-shoot.
function openPeer(kind: "cutPanel" | "rollout", callId: string) {
  const projectId = info.value.projectId;
  if (!projectId) return;
  notesOpen.value = false;
  if (kind === "rollout") window.dispatchEvent(new CustomEvent("c2dLocateTarget", { detail: { projectId, callId } }));
  else emitC2dOpenPeerCard(kind, { projectId, callId });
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

.c2dStoryFrame.assetGroup {
  border-color: var(--el-border-color);
  background: color-mix(in srgb, var(--el-text-color-primary) 3%, transparent);
}

.assetGroup .frameHeader {
  background: color-mix(in srgb, var(--el-text-color-primary) 6%, transparent);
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

.notesChip {
  pointer-events: auto;
  cursor: pointer;
  background: var(--el-bg-color-overlay);
  color: var(--el-color-primary);
}

.notesChip.flagged {
  color: #e5484d;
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

.sceneNotesPop {
  position: fixed;
  z-index: 3000;
  width: 440px;
  max-height: 60vh;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--el-border-color-light);
  background: var(--el-bg-color-overlay);
  color: var(--el-text-color-regular);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
  font-size: 12px;
  line-height: 1.5;
}

.sceneNotesPop h4 {
  margin: 0 0 6px;
  font-size: 13px;
  color: var(--el-text-color-primary);
}

.sceneNotesPop section + section {
  margin-top: 10px;
}

.sceneNotesPop p {
  margin: 0 0 4px;
  white-space: pre-wrap;
  word-break: break-word;
}

.noteRow {
  padding: 5px 7px;
  margin-bottom: 5px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color-lighter);
}

.noteRow.flagged {
  border-color: color-mix(in srgb, #e5484d 55%, transparent);
  background: color-mix(in srgb, #e5484d 8%, transparent);
}

.noteRow .regen {
  margin-right: 6px;
  color: #e5484d;
}

.noteActions {
  display: flex;
  gap: 6px;
}
</style>
