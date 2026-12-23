<template>
  <div class="c2dStoryFrame" :class="{ collapsed: !info.expanded, crosscut: info.isCrosscut, missing: info.sceneMissing, assetGroup: isAssetGroup }">
    <Handle id="frameIn" type="target" :position="Position.Left" :connectable="false" class="frameHandle" :style="handleStyle" />
    <Handle id="frameOut" type="source" :position="Position.Right" :connectable="false" class="frameHandle" :style="handleStyle" />
    <!-- Two rows: which scene and what waits for the user; then how long it is and what can be opened. -->
    <header class="frameHeader" :style="{ height: `${headerH}px` }">
      <div class="headRow">
        <strong class="title" :title="titleTip">{{ titleText }}</strong>
        <button
          v-if="todoCount(info.todo)"
          type="button"
          class="toggle todoChip nodrag nopan"
          :class="{ must: info.todo!.must }"
          :title="L.todoTip"
          @pointerdown.stop
          @click.stop="openTodoTab()">{{ L.todo }}<uiNumber :value="todoCount(info.todo)" /></button>
        <button
          type="button"
          class="toggle iconOnly nodrag nopan"
          :aria-expanded="!!info.expanded"
          :aria-label="info.expanded ? L.collapse : L.expand"
          :title="info.expanded ? L.collapse : L.expand"
          @pointerdown.stop
          @click.stop="toggleFrame"><svg class="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.25 3.5 3.5 3.5-3.5" /></svg></button>
      </div>
      <div class="headRow">
        <span class="facts" :title="info.film ? filmRange(info.film) : undefined">{{ subtitleText }}</span>
        <button v-if="notesCount" type="button" class="toggle nodrag nopan" :aria-expanded="popKind === 'notes'" @pointerdown.stop @click.stop="togglePop('notes', $event)">
          {{ L.notes }}<span class="num">{{ notesCount }}</span><i v-if="flaggedNotes" class="dot bad" />
        </button>
        <button
          v-if="playRange"
          type="button"
          class="toggle nodrag nopan"
          :title="c2dFormat(L.playSceneTip, { range: `${clock(playRange.startSec)}–${clock(playRange.endSec)}` })"
          @pointerdown.stop
          @click.stop="playScene">{{ L.playScene }}</button>
        <!-- A Stage 03 V4 previs: the boards are off until the free 「准备调机位」 ran; the stage bar runs it. -->
        <button
          v-if="needsPrepare"
          type="button"
          class="toggle nodrag nopan"
          :disabled="runReadOnly"
          :title="runReadOnly ? c2dReadOnlyTip : L.prepareTip"
          @pointerdown.stop
          @click.stop="prepareBoards">{{ L.prepare }}</button>
        <!-- One free TrumanMap board per 03 location of the scene; the stage bar opens it. -->
        <button v-else-if="boards.length" type="button" class="toggle nodrag nopan" :title="boardsTip" :aria-expanded="oneBoard ? undefined : popKind === 'boards'" @pointerdown.stop @click.stop="oneBoard ? openBoard(oneBoard) : togglePop('boards', $event)">
          {{ L.board }}<i v-if="boardsTone" class="dot" :class="boardsTone" />
          <svg v-if="!oneBoard" class="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.25 3.5 3.5 3.5-3.5" /></svg>
        </button>
      </div>
    </header>
    <template v-if="info.expanded && info.multiSection">
      <div v-for="sec in info.sections ?? []" :key="sec.sectionId" class="sectionHeader" :style="{ top: `${sec.y}px`, height: `${sectionH}px` }">
        <button type="button" class="sectionToggle nodrag nopan" :disabled="sec.pinned" :aria-expanded="sec.expanded" @pointerdown.stop @click.stop="toggleSection(sec)">
          <span class="sectionLabel">{{ sectionText(sec) }}</span>
          <span v-if="sec.pinned" class="pinned">{{ L.pinned }}</span>
          <svg v-else class="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.25 3.5 3.5 3.5-3.5" /></svg>
        </button>
        <button
          v-if="todoCount(sec.todo)"
          type="button"
          class="toggle todoChip nodrag nopan"
          :class="{ must: sec.todo!.must }"
          :title="L.todoTip"
          @pointerdown.stop
          @click.stop="openTodoTab(sec.sectionId)">{{ L.todo }}<uiNumber :value="todoCount(sec.todo)" /></button>
      </div>
    </template>
    <teleport to="body">
      <transition name="uiRise">
        <div v-if="popKind" ref="pop" class="scenePop" :class="popKind" :style="popPos" role="dialog" :aria-label="titleText">
          <template v-if="popKind === 'boards'">
            <button v-for="b in boards" :key="b.key" type="button" class="boardRow" :disabled="!!b.disabledReason" @click="openBoard(b)">
              <strong>{{ b.label }}</strong>
              <span v-if="b.disabledReason">{{ b.disabledReason }}</span>
              <span v-for="state in b.states" v-else :key="state.text" :class="state.tone">{{ state.text }}</span>
            </button>
          </template>
          <template v-else>
            <section v-if="cutNotes.length">
              <h4>{{ L.editorHead }}</h4>
              <div v-for="(note, i) in cutNotes" :key="i" class="noteRow">
                <p><strong v-if="note.flaggedForRegen" class="regen">{{ L.regen }}</strong>{{ noteText(note) }}</p>
                <div class="noteActions">
                  <button type="button" class="toggle" @click="openPeer('cutPanel', note.callId)">{{ L.openCutDesk }}</button>
                  <button type="button" class="toggle" @click="openPeer('rollout', note.callId)">{{ L.openVideoCard }}</button>
                </div>
              </div>
            </section>
            <section v-if="directorLines.length">
              <h4>{{ L.directorHead }}</h4>
              <p v-for="(line, i) in directorLines" :key="i">{{ line }}</p>
            </section>
          </template>
        </div>
      </transition>
    </teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { Handle, Position, useNode } from "@vue-flow/core";
import uiNumber from "@code2verse/node-shared/uiNumber";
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
import type { C2dTodoCount } from "@code2verse/node-shared/c2dTodo";

/** Film range of a frame or section (sidecar storyline.span_times). */
type FilmSpan = { startSec: number; endSec: number; durationSec: number; approx: boolean; source: string; missingCalls: number };
type Section = {
  sectionId: string;
  index: number;
  label: string;
  expanded: boolean;
  pinned: boolean;
  y: number;
  todo?: C2dTodoCount;
  film?: FilmSpan | null;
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
  title?: string;
  subtitle?: string;
  isCrosscut?: boolean;
  sceneMissing?: boolean;
  expanded?: boolean;
  multiSection?: boolean;
  headerH?: number;
  sectionHeaderH?: number;
  todo?: C2dTodoCount;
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
  todo: { zh: "待办", en: "To do" },
  todoTip: { zh: "打开待办，只看这里的", en: "Open the to-do list for this part" },
  collapse: { zh: "收起", en: "Collapse" },
  expand: { zh: "展开", en: "Expand" },
  pinned: { zh: "有手动连线，保持展开", en: "Hand-linked, stays open" },
  // Labels built from the structured fields (newer sidecars); older sidecars only send ready-made Chinese text.
  crosscut: { zh: "交叉剪辑", en: "Cross-cut" },
  scenes: { zh: "第 {list} 场", en: "Scenes {list}" },
  sceneMissing: { zh: "场景缺失", en: "Scene missing" },
  orphans: { zh: "没有对应镜头的生成段", en: "Segments without shots" },
  shots: { zh: "{n} 镜", en: "{n} shots" },
  segments: { zh: "{n} 段", en: "{n} segments" },
  sections: { zh: "{n} 节", en: "{n} sections" },
  section: { zh: "第 {n} 节", en: "Section {n}" },
  plan: { zh: "计划", en: "planned" },
  about: { zh: "约", en: "about" },
  notInFilm: { zh: "{n} 段不在成片里", en: "{n} segments not in the film" },
  board: { zh: "3D 布局", en: "3D layout" },
  boardTip: { zh: "打开本场的 3D 布局，摆人物和机位（免费）", en: "Open this scene's 3D layout (free)" },
  boardNew: { zh: "还没打开过", en: "Not opened yet" },
  boardEdited: { zh: "改过 {n} 处机位，还没写回", en: "{n} cameras changed, not written back" },
  boardStale: { zh: "预演更新过，布局是旧的", en: "The previs is newer than this layout" },
  boardBroken: { zh: "打不开：{why}", en: "Cannot open: {why}" },
  prepare: { zh: "准备调机位", en: "Prepare camera edit" },
  prepareTip: { zh: "打开 3D 布局、调机位前要先准备一次（免费，不调用 AI）", en: "Needed once before the 3D layout and camera edits (free, no AI)" },
  cards: { zh: "{n} 张", en: "{n} cards" },
  // The per-scene preview the 05 editor watched is not kept: the button plays the final film over this scene.
  playScene: { zh: "▶ 播放本场", en: "▶ Play scene" },
  playSceneTip: { zh: "播放成片里的这一场（{range}）", en: "Play this scene in the final film ({range})" },
  notes: { zh: "场记", en: "Notes" },
  editorHead: { zh: "剪辑师的意见", en: "Editor's notes" },
  directorHead: { zh: "导演的说明", en: "Director's notes" },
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
    i.multiSection ? c2dFormat(L.value.sections, { n: sections }) : "", ...(i.film ? filmFacts(i.film) : [])]
    .filter(Boolean).join(" · ");
});
const { readOnly: runReadOnly } = useC2dRunState(() => info.value.projectId);
// One status per project for every frame, reloaded after each canvas sync (the sync replaces the node data).
const boardStatus = useTrumanMapStatus(() => (info.value.sceneIds?.length ? info.value.projectId : null), () => node.data);
const entries = computed(() => trumanMapEntries(boardStatus.value, info.value.sceneIds ?? []));
// 「准备调机位」 is project-wide: one button, also on a cross-cut frame.
const needsPrepare = computed(() => entries.value.some(e => e.needsPrepare));
const boards = computed(() => {
  // Without any location every scene has the same reason: one row says it.
  const list = entries.value.some(e => e.location) ? entries.value : entries.value.slice(0, 1);
  return list.map((entry) => {
    const scene = sceneLabel(entry.sceneId, null, c2dLang.value);
    const own = (entry.location as (TrumanMapLocation & { label?: string }) | null)?.label;
    return { ...entry, label: own || (entry.parts > 1 ? `${scene} · ${entry.part}/${entry.parts}` : scene), states: boardStates(entry.location) };
  });
});
/** The one board that opens at once; several boards, or one that cannot open, go through the menu. */
const oneBoard = computed(() => (boards.value.length === 1 && !boards.value[0]!.disabledReason ? boards.value[0]! : null));
const boardsTone = computed(() => {
  const tones = boards.value.flatMap(b => b.states.map(s => s.tone));
  return tones.includes("bad") ? "bad" : tones.includes("warn") ? "warn" : "";
});
const boardsTip = computed(() => [L.value.boardTip, ...(oneBoard.value?.states ?? []).map(s => s.text)].join("\n"));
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

/** 「1:51」 (「计划 1:51」 before there is a film), then how many of its segments the film lacks. */
function filmFacts(film: FilmSpan) {
  const planned = film.source === "planned";
  const time = [planned ? L.value.plan : "", film.approx ? L.value.about : "", clock(film.durationSec)].filter(Boolean).join(" ");
  return [time, !planned && film.missingCalls ? c2dFormat(L.value.notInFilm, { n: film.missingCalls }) : ""];
}

// The sidecar's Chinese label names the section's shots by film number; other languages are composed.
function sectionText(sec: Section) {
  if (c2dLang.value === "zh" || !composed.value || sec.shotCount === undefined) return sec.label;
  return [c2dFormat(L.value.section, { n: sec.index }), c2dFormat(L.value.shots, { n: sec.shotCount }), sec.film ? filmRange(sec.film) : ""]
    .filter(Boolean).join(" · ");
}

/** What the scene's latest board needs: it cannot be read, 03 changed since, cameras changed on it, never opened. */
function boardStates(loc: TrumanMapLocation | null): { tone: "" | "warn" | "bad"; text: string }[] {
  if (!loc) return [];
  if (!loc.generation) return [{ tone: "", text: L.value.boardNew }];
  if (loc.boardIssue) return [{ tone: "bad", text: c2dFormat(L.value.boardBroken, { why: loc.boardIssue }) }];
  return [
    ...(loc.stale ? [{ tone: "warn" as const, text: L.value.boardStale }] : []),
    ...(loc.editedShots.length ? [{ tone: "warn" as const, text: c2dFormat(L.value.boardEdited, { n: loc.editedShots.length }) }] : []),
  ];
}

function openBoard(entry: TrumanMapEntry) {
  const projectId = info.value.projectId;
  if (!projectId || !entry.location || entry.disabledReason) return;
  popKind.value = "";
  emitC2dOpenTrumanMap({ projectId, locationId: entry.location.locationId });
}

function prepareBoards() {
  const projectId = info.value.projectId;
  if (projectId && !runReadOnly.value) emitC2dPrepareCameraEdit(projectId);
}

const todoCount = (todo?: C2dTodoCount) => (todo ? todo.must + todo.decide : 0);

/** The 待办 tab opens on this frame, or on one of its sections. */
function openTodoTab(sectionId?: string) {
  const { projectId, frameId } = info.value;
  window.dispatchEvent(new CustomEvent("c2dOpenTodo", { detail: { projectId, frameId, sectionId } }));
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

/** 「第 3 段」 or the segment's shots; an id of another shape is never shown raw. */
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
  const line = (r: { callId: string; text: string }, kind: string) => `${callName(r.callId)} · ${kind}${L.value.colon}${r.text}`;
  return [...d.sceneNotes, ...d.replies.map(r => line(r, L.value.reply)), ...d.editorNotes.map(r => line(r, L.value.forEditor))];
});
const notesCount = computed(() => cutNotes.value.length + directorLines.value.length);

// ---- The boards menu and the notes: one popover over the cards (the frame lies under them) ----
const popKind = ref<"" | "boards" | "notes">("");
const popPos = ref<Record<string, string>>({});
const pop = ref<HTMLElement | null>(null);
let popAnchor: HTMLElement | null = null;

// Fixed under (or above, near the bottom of the window) its button; the canvas moving closes it.
function togglePop(kind: "boards" | "notes", ev: Event) {
  popAnchor = ev.currentTarget as HTMLElement;
  if (popKind.value === kind) {
    popKind.value = "";
    return;
  }
  const box = popAnchor.getBoundingClientRect();
  const left = `${Math.max(8, Math.min(box.left, window.innerWidth - 448))}px`;
  popPos.value = box.bottom > window.innerHeight * 0.55
    ? { left, bottom: `${window.innerHeight - box.top + 6}px` }
    : { left, top: `${box.bottom + 6}px` };
  popKind.value = kind;
}

function closePopOutside(ev: Event) {
  const target = ev.target as Node;
  if (!pop.value?.contains(target) && !popAnchor?.contains(target)) popKind.value = "";
}

function closePopOnEscape(ev: Event) {
  if ((ev as KeyboardEvent).key === "Escape") popKind.value = "";
}

function listenPop(on: boolean) {
  const method = on ? "addEventListener" : "removeEventListener";
  window[method]("pointerdown", closePopOutside, true);
  window[method]("wheel", closePopOutside, true);
  window[method]("keydown", closePopOnEscape);
}

watch(popKind, kind => listenPop(!!kind));
onBeforeUnmount(() => listenPop(false));

// 「打开剪辑台」 opens the cut desk on this segment; 「打开视频卡」 only goes to the card: the stage bar reveals the
// collapsed section holding it first, then focuses it (c2dLocateTarget), with no re-shoot.
function openPeer(kind: "cutPanel" | "rollout", callId: string) {
  const projectId = info.value.projectId;
  if (!projectId) return;
  popKind.value = "";
  if (kind === "rollout") window.dispatchEvent(new CustomEvent("c2dLocateTarget", { detail: { projectId, callId } }));
  else emitC2dOpenPeerCard(kind, { projectId, callId });
}
</script>

<style scoped>
/* 场景框与素材组：浅色外壳加一圈发丝边，标题栏安静，只有状态才用颜色。 */
.c2dStoryFrame {
  position: relative;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusShell);
  background: color-mix(in srgb, var(--uiShell) 88%, transparent);
  color: var(--el-text-color-regular);
  pointer-events: none;
  transition: border-color var(--uiBase) var(--uiEase), background-color var(--uiBase) var(--uiEase);

  &.crosscut { border-style: dashed; border-color: var(--uiLineStrong); }
  &.missing { border-color: color-mix(in srgb, var(--uiWarn) 55%, var(--uiLine)); }
  &.assetGroup { background: color-mix(in srgb, var(--uiShell) 70%, transparent); }

  .frameHeader {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    padding-inline: 16px 10px;
    box-sizing: border-box;
    border-bottom: 1px solid var(--uiLine);
    transition: border-color var(--uiBase) var(--uiEase);
  }

  .headRow {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 20px;

    .title,
    .facts {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      pointer-events: auto;
    }

    .title {
      color: var(--uiInk);
      font-size: 15px;
      font-weight: 600;
      line-height: 22px;
    }

    .facts {
      color: var(--uiMuted);
      font-family: var(--uiMono);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      line-height: 18px;
    }
  }

  &.collapsed .frameHeader { border-bottom-color: transparent; }
}

/* 安静按钮：框头、分节与浮层共用（浮层挂在 body 下，所以放在框外层级）。 */
.toggle {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
  height: 28px;
  box-sizing: border-box;
  padding-inline: 10px;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusPill);
  background: var(--uiCard);
  color: var(--el-text-color-regular);
  font: inherit;
  font-size: 12px;
  font-weight: 550;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
  transition:
    background-color var(--uiFast) var(--uiEase),
    border-color var(--uiFast) var(--uiEase),
    color var(--uiFast) var(--uiEase),
    opacity var(--uiFast) var(--uiEase),
    transform var(--uiFast) var(--uiEase);

  &:hover:not(:disabled) {
    border-color: var(--uiLineStrong);
    background: color-mix(in srgb, var(--uiInk) 4%, var(--uiCard));
    color: var(--uiInk);
  }
  &:active:not(:disabled) { transform: scale(0.97); }
  &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
  &:disabled { cursor: not-allowed; opacity: 0.5; }

  &.iconOnly {
    width: 28px;
    justify-content: center;
    padding: 0;
  }

  .num { color: var(--uiMuted); font-family: var(--uiMono); }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--uiWarn);

    &.bad { background: var(--uiBad); }
  }
}

/* 待办：唯一带颜色的按钮，红色表示成片里还没有画面。 */
.todoChip {
  --todoTone: var(--uiWarn);

  border-color: color-mix(in srgb, var(--todoTone) 36%, var(--uiLine));
  color: var(--todoTone);

  &.must { --todoTone: var(--uiBad); }
  &:hover:not(:disabled) { border-color: var(--todoTone); color: var(--todoTone); }
}

.chevron {
  flex: none;
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.7;
  transition: transform var(--uiBase) var(--uiEase);
}

:is(.toggle, .sectionToggle)[aria-expanded="true"] .chevron { transform: rotate(180deg); }

/* 分节头：整行收放；待办叠在同一行，独立可点。 */
.sectionHeader {
  position: absolute;
  inset-inline: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 40px;
  align-items: center;
  box-sizing: border-box;
  border-top: 1px solid var(--uiLine);

  .sectionToggle {
    grid-area: 1 / 1 / 2 / -1;
    display: flex;
    align-items: center;
    gap: 12px;
    align-self: stretch;
    min-width: 0;
    padding-inline: 16px 17px;
    border: 0;
    background: color-mix(in srgb, var(--uiCard) 45%, transparent);
    color: var(--el-text-color-regular);
    font: inherit;
    font-size: 13px;
    font-weight: 550;
    text-align: start;
    cursor: pointer;
    pointer-events: auto;
    transition: background-color var(--uiFast) var(--uiEase), color var(--uiFast) var(--uiEase);

    &:hover:not(:disabled) { background: color-mix(in srgb, var(--uiInk) 4%, var(--uiCard)); color: var(--uiInk); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }
    &:disabled { cursor: default; }

    .chevron { margin-inline-start: auto; }
  }

  .todoChip {
    grid-area: 1 / 2;
    z-index: 1;
    height: 24px;
  }

  .sectionLabel {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pinned {
    color: var(--uiMuted);
    font-size: 12px;
    font-weight: 400;
    white-space: nowrap;
  }
}

/* 第一节紧贴框头时只留一条线。 */
.c2dStoryFrame .frameHeader:has(~ .sectionHeader) { border-bottom-color: transparent; }

.frameHandle {
  opacity: 0;
}

/* 浮层（3D 布局菜单、场记）：浮起的内卡，条目之间只用发丝线。 */
.scenePop {
  position: fixed;
  z-index: 3000;
  width: 440px;
  max-width: calc(100vw - 16px);
  max-height: 60vh;
  overflow-y: auto;
  box-sizing: border-box;
  padding: 12px 16px;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusCard);
  background: var(--uiCard);
  box-shadow: var(--uiShadowFloat);
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.6;

  &.boards {
    width: max-content;
    max-width: 440px;
    padding: 4px;
  }

  .boardRow {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 12px;
    width: 100%;
    padding: 7px 12px;
    border: 0;
    border-radius: var(--uiRadiusPill);
    background: transparent;
    color: var(--uiMuted);
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color var(--uiFast) var(--uiEase);

    strong { color: var(--uiInk); font-weight: 550; }
    span { font-size: 12px; }
    .warn { color: var(--uiWarn); }
    .bad { color: var(--uiBad); }

    &:hover:not(:disabled) { background: var(--uiShell); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }
    &:disabled { cursor: default; }
    &:disabled strong { color: var(--uiMuted); }
  }

  section + section {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--uiLine);
  }

  h4 {
    margin: 0 0 4px;
    color: var(--uiMuted);
    font-size: 12px;
    font-weight: 550;
    line-height: 16px;
  }

  p {
    margin: 0 0 4px;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .noteRow {
    padding-block: 8px;

    & + .noteRow { border-top: 1px solid var(--uiLine); }

    p { margin-bottom: 8px; }

    .regen {
      margin-inline-end: 6px;
      color: var(--uiBad);
      font-weight: 600;
    }
  }

  .noteActions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
}
</style>
