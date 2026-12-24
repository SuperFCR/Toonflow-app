<template>
  <section class="previsTab" aria-label="3D 预演">
    <header class="previsHeader">
      <el-segmented :modelValue="mode" size="small" :options="modeOptions" :disabled="locked" @change="(next: PrevisMode) => switchMode(next)" />
      <el-select
        v-if="mode !== 'desk' && locations.length > 1"
        :class="{ foldable: mode === 'overview' }"
        :modelValue="locationId"
        size="small"
        placeholder="选择场景"
        :disabled="locked"
        @change="pickLocation">
        <el-option v-for="loc in locations" :key="loc.locationId" :label="locationNames.get(loc.locationId)" :value="loc.locationId" />
      </el-select>
      <el-select class="shotPicker" :modelValue="shotId" size="small" filterable placeholder="选择镜头" :disabled="locked || !shotGroups.length" @change="pickShot">
        <el-option-group v-for="group in shotGroups" :key="group.label" :label="group.label">
          <el-option v-for="shot in group.shots" :key="shot.shotId" :label="shot.label" :value="shot.shotId">
            <span class="shotOption"><span>{{ shot.label }}</span><small v-if="!shot.editable">提示词控制</small></span>
          </el-option>
        </el-option-group>
      </el-select>
    </header>

    <uiFold :open="!!strip">
      <div v-if="strip" class="previsStrip">
        <div class="stripText"><p v-for="line in strip.lines" :key="line">{{ line }}</p></div>
        <el-button v-if="strip.action" size="small" round :disabled="strip.disabled" @click="strip.run?.()">{{ strip.action }}</el-button>
        <el-button v-if="strip.dismiss" size="small" text round @click="strip.dismiss()">{{ strip.dismissText }}</el-button>
      </div>
    </uiFold>

    <div class="previsBody">
      <!-- The board's editor renders in here (the plugin teleports into nodeProject.container) and covers the line below it. -->
      <div v-if="board" class="layer previsEmpty"><span class="uiShimmer">正在打开布局板…</span></div>
      <div v-show="board" ref="boardHost" class="layer" />
      <transition name="previsDive">
        <div v-if="mode === 'overview' && seen && locationId && !unavailableText" class="layer">
          <sceneOverview
            ref="overviewRef"
            v-model:shotId="shotId"
            :projectId="projectId"
            :locationId="locationId"
            :active="inView"
            :about="aboutShot"
            @desk="(shot: string) => openDesk(shot)"
            @board="(shot: string) => openBoard({ locationId, shotId: shot })" />
        </div>
        <div v-else-if="mode === 'desk' && deskShot" class="layer deskLayer">
          <cameraDesk
            :key="`${projectId}:${deskShot}:${deskNonce}`"
            ref="deskRef"
            embedded
            :modelValue="true"
            :projectId="projectId"
            :shotId="deskShot"
            :label="shotName(deskShot)"
            @update:modelValue="(open: boolean) => open || switchMode('overview')"
            @describe="(text: string) => (deskText = text)"
            @applied="emitC2dTrumanMapChanged(projectId)" />
        </div>
        <div v-else-if="!board" class="layer previsEmpty">
          <span class="emptyIcon"><icon-cube3d-sphere :size="20" stroke="1.75" aria-hidden="true" /></span>
          <template v-if="lobby">
            <strong>{{ lobby.title }}</strong>
            <p>{{ lobby.text }}</p>
            <div class="emptyActions">
              <el-button
                v-for="(item, i) in lobby.actions"
                :key="item.label"
                :class="{ uiInkButton: i === 0 }"
                size="small"
                round
                :disabled="locked"
                @click="item.run">{{ item.label }}</el-button>
            </div>
          </template>
          <span v-else-if="busy || !status?.status && !status?.error" class="uiShimmer">正在打开…</span>
          <template v-else>
            <strong v-if="notMade">还没有 3D 预演</strong>
            <p>{{ notMade ? "分镜做完后，程序会按剧本搭好场景、人物和机位，到时在这里看整场布局、调机位。" : unavailableText || "选一个镜头，进去调它的机位" }}</p>
            <el-button v-if="canPrepare" class="uiInkButton" size="small" round :disabled="studioRunStore.projectReadOnly" @click="emitC2dPrepareCameraEdit(projectId)">准备调机位（免费）</el-button>
          </template>
        </div>
      </transition>
    </div>
    <!-- 白模预演: upstream's TrumanMap project page on a board folder the sidecar seeded; never given a `request`. -->
    <sceneProject
      v-if="board"
      :key="board.prepared.dir"
      ref="boardRef"
      :directory="board.prepared.dir"
      :focus="board.focus"
      :container="boardHost ?? undefined"
      :filmFormat="board.prepared.filmFormat ?? undefined"
      @close="onBoardClosed" />

    <!-- A fresh sheet per pull: a write-back still running can never touch another pull's sheet. -->
    <transition name="uiRow" mode="out-in">
      <div v-if="writeBack" :key="writeBack.key" class="uiRow writeBack">
        <c2dWriteBackSheet
          :projectId="writeBack.projectId"
          :pull="writeBack.pull"
          :sceneName="writeBack.sceneName"
          :shotName="shotName"
          :callName="(id: string) => callLabel(id, studioRunStore.projectCallOrder)"
          @openDesk="openDeskFromSheet"
          @reopenBoard="reopenBoard"
          @applied="onWriteBackApplied"
          @running="(running: boolean) => (sheetRunning = running)"
          @close="writeBack = null" />
      </div>
    </transition>
  </section>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, shallowRef, useTemplateRef, watch } from "vue";
import { IconCube3dSphere } from "@tabler/icons-vue";
import { ElButton, ElMessage, ElOption, ElOptionGroup, ElSegmented, ElSelect } from "element-plus";
import { translate } from "@code2verse/i18n/vue";
import { readCameraNote, type CameraNote } from "@code2verse/node-c2d-beat/cameraWords";
import type { C2dOpenCameraDeskDetail, C2dOpenTrumanMapDetail } from "@code2verse/node-shared/c2dClient";
import {
  NO_STAGE03_ZH,
  emitC2dPrepareCameraEdit,
  emitC2dTrumanMapChanged,
  getTrumanMapPull,
  prepareTrumanMap,
  trumanMapLocationOfShot,
  useTrumanMapStatus,
  type TrumanMapLocation,
  type TrumanMapPrepared,
  type TrumanMapPull,
} from "@code2verse/node-shared/c2dTrumanMap";
import { needsCameraPrepare } from "@code2verse/node-shared/c2dWhitebox";
import uiFold from "@code2verse/node-shared/uiFold";
import type { SceneFocus } from "@/pages/home/pages/trumanMap/sceneProject.vue";
import { installAiFence } from "@/pages/workspace/components/c2dAiFence";
import { callLabel, errorMessage, hasChinese, sceneLabel, shotLabel } from "@/pages/workspace/components/c2dStageBarLabels";
import c2dWriteBackSheet from "@/pages/workspace/components/c2dWriteBackSheet.vue";
import { useStudioRunStore } from "@/stores/studioRun";

// The right pane's 「3D 预演」 tab. It opens on the scene overview (sceneOverview.vue: the whole location with every
// shot's camera); from there a shot goes to its camera desk (cameraDesk.vue, free write-back to 03) or to the
// location's free TrumanMap layout board. One of the three is shown at a time: leaving the board saves it, leaving the
// desk keeps a draft. The sidecar seeds each board version once from 03 (trumanMapPrepare); upstream's
// sceneProject.vue edits it on its own private canvas, rendered into this tab. While a board is shown the AI fence
// answers the editor's model calls in the page. When it closes, trumanMapPull lists the shots whose camera it changed
// and the write-back sheet lets the user write them back; nothing flows back unasked, and what still waits (any
// location, any version) stays announced in the strip.
// A short camera note typed in the chat (「再低一点」, 「第 3 镜慢慢推近」) is carried out here (previsCommand).
// ACT: an open board stays mounted while another tab is shown or the pane is collapsed; it closes only on 完成返回, a
// mode or location switch, or a project change (closing it on every tab switch would offer the write-back each time).
// Meanwhile the plugin leaves the page's keys alone (studioHidden) and the AI fence is lifted until the tab is back.

type PrevisMode = "overview" | "board" | "desk";
type BoardRequest = { locationId: string; shotId?: string; generation?: number; newGeneration?: boolean };
type OpenBoard = { projectId: string; locationId: string; sceneName: string; focus?: SceneFocus; prepared: TrumanMapPrepared };

const boardNoticeKey = "c2d.trumanMapNotice.v1";

const studioRunStore = useStudioRunStore();
const projectId = computed(() => studioRunStore.activeProjectId);
const status = useTrumanMapStatus(projectId);
const locations = computed(() => status.value?.status?.locations ?? []);
const mode = ref<PrevisMode>("overview");
const locationId = ref("");
const shotId = ref("");
const deskShot = ref("");
const deskText = ref("");
// A new desk instance per open (the sheet's 细看 on the shot already shown must reload its draft).
const deskNonce = ref(0);
const board = shallowRef<OpenBoard | null>(null);
/** What to know about the board that just opened; gone once dismissed. */
const boardLines = shallowRef<string[]>([]);
const writeBack = shallowRef<{ key: number; projectId: string; locationId: string; pull: TrumanMapPull; sceneName: string } | null>(null);
let writeBackSeq = 0;
// The sheet is writing camera moves back (its `running` event): the tab keeps its board, desk and sheet until it is done.
const sheetRunning = ref(false);
/** Waiting edits the user chose to leave for now, as `location:generation:count`. */
const leftForLater = ref(new Set<string>());
const busy = ref(false);
const locked = computed(() => busy.value || sheetRunning.value);
const boardHost = useTemplateRef<HTMLDivElement>("boardHost");
const boardRef = shallowRef<{ requestClose: () => Promise<boolean>; focus: (focus: SceneFocus) => void }>();
const deskRef = shallowRef<{ settle: () => void; runNote: (note: CameraNote) => Promise<string> }>();
const overviewRef = shallowRef<{ reload: () => void }>();
let liftAiFence: (() => void) | null = null;
// After unmount an open in progress stops at its next await (no board, no fence).
let disposed = false;

const inView = computed(() => studioRunStore.activeTab === "previs" && !studioRunStore.rightCollapsed);
// The overview reads and draws a whole scene: only once somebody looks at the tab.
const seen = ref(false);
watch(inView, (now) => {
  if (now) seen.value = true;
}, { immediate: true });

const sceneProject = defineAsyncComponent(() => import("@/pages/home/pages/trumanMap/sceneProject.vue").catch((err: unknown) => {
  ElMessage.error(errorMessage(translate("布局板没能加载，请刷新重试"), err));
  board.value = null;
  mode.value = "overview";
  throw err;
}));
const cameraDesk = defineAsyncComponent(() => import("@code2verse/node-c2d-beat/cameraDesk").catch((err: unknown) => {
  ElMessage.error(errorMessage(translate("运镜台没能加载，请刷新重试"), err));
  deskShot.value = "";
  mode.value = "overview";
  throw err;
}));
const sceneOverview = defineAsyncComponent(() => import("@code2verse/node-c2d-beat/sceneOverview").catch((err: unknown) => {
  ElMessage.error(errorMessage(translate("场景总览没能加载，请刷新重试"), err));
  throw err;
}));

const modeOptions = computed(() => [
  { label: translate("场景总览"), value: "overview" },
  { label: translate("布局板"), value: "board" },
  { label: translate("运镜台"), value: "desk" },
]);

// ---- Names ----

/** The sidecar's 「第 1 场 · 第 1–19 镜」; older ones: the scenes, numbered when a scene spreads over several locations. */
const locationNames = computed(() => {
  const plain = locations.value.map(loc => loc.label || loc.sceneIds.map(id => sceneLabel(id)).join("、") || loc.locationId);
  return new Map(locations.value.map((loc, i) => {
    const same = plain.filter(name => name === plain[i]).length;
    const nth = plain.slice(0, i + 1).filter(name => name === plain[i]).length;
    return [loc.locationId, same > 1 ? `${plain[i]} ${nth}/${same}` : plain[i]!];
  }));
});
const locationName = (id: string) => locationNames.value.get(id) ?? id;

/** 「第 4 场第 3 镜」, as the storyboard cards name it (the stage bar publishes the film-order shots). */
function shotName(id: string) {
  return shotLabel(id, studioRunStore.shotRefs);
}

const editableShots = computed(() => {
  const refs = new Map(studioRunStore.shotRefs.map(shot => [shot.shotId, shot.cameraEditable]));
  return new Set(locations.value.flatMap(loc => loc.shotIds.filter(id => loc.shots?.find(shot => shot.shotId === id)?.editable ?? refs.get(id) ?? true)));
});
const shotGroups = computed(() => {
  const shown = mode.value === "board" ? locations.value.filter(loc => loc.locationId === locationId.value) : locations.value;
  return shown.map(loc => ({
    label: locationName(loc.locationId),
    shots: loc.shotIds.map(id => ({ shotId: id, label: shotName(id), editable: editableShots.value.has(id) })),
  }));
});
const shotFacts = computed(() => new Map(studioRunStore.shotRefs.map(shot => [shot.shotId, shot])));
const aboutShot = (id: string) => shotFacts.value.get(id);

const selectedLocation = computed(() => locations.value.find(loc => loc.locationId === locationId.value) ?? null);
const firstEditable = (loc: TrumanMapLocation | null | undefined) => loc?.shotIds.find(id => editableShots.value.has(id)) ?? loc?.shotIds[0] ?? "";
watch(locations, (list) => {
  if (list.length && !selectedLocation.value) locationId.value = list[0]!.locationId;
}, { immediate: true });

// ---- What the tab says ----

const unavailableText = computed(() => {
  const entry = status.value;
  if (!entry?.status) return entry?.error ?? "";
  return entry.status.unavailableReason || (entry.status.locations.length ? "" : NO_STAGE03_ZH);
});
const notMade = computed(() => unavailableText.value === NO_STAGE03_ZH);
const canPrepare = computed(() => needsCameraPrepare(status.value?.status?.unavailableCode));

/** 03 was made again after this board: its set and people may not match any more (new cameras alone do not count). */
const outdated = (loc: TrumanMapLocation) => loc.generation !== null && (loc.worldStale || loc.specStaleShots.length > 0);

/** The board cannot just open: say why and let the user choose. */
const lobby = computed(() => {
  const loc = selectedLocation.value;
  if (mode.value !== "board" || board.value || busy.value || !loc || unavailableText.value) return null;
  const n = loc.generation ?? 0;
  const open = (label: string, request: Omit<BoardRequest, "locationId">) => ({
    label, run: () => enterBoard({ locationId: loc.locationId, shotId: shotId.value || undefined, ...request }),
  });
  const renew = open(n ? translate("按现在的预演新建第 {n} 版", { n: n + 1 }) : translate("新建布局板"), { newGeneration: n > 0 });
  const older = (loc.versions ?? []).filter(item => item.generation !== n).slice(0, 3)
    .map(item => open(translate("打开第 {n} 版", { n: item.generation }), { generation: item.generation }));
  if (loc.boardIssue) return { title: locationName(loc.locationId), text: loc.boardIssue, actions: [renew, ...older] };
  const same = open(n ? translate("打开第 {n} 版", { n }) : translate("打开布局板"), {});
  if (outdated(loc)) {
    return {
      title: locationName(loc.locationId),
      text: translate("第 {n} 版布局板做好之后，预演又重新生成过，布景和走位可能对不上。旧版会留着，随时能打开。", { n }),
      actions: [renew, same, ...older],
    };
  }
  return { title: locationName(loc.locationId), text: translate("布局板里可以摆人物、道具和机位，免费。"), actions: [same, ...older] };
});

/** Cameras changed on a board and never written back: the latest boards first, then older versions. */
const waiting = computed(() => {
  const rows = locations.value.flatMap(loc => (loc.versions ?? [{ generation: loc.generation ?? 0, editedShots: loc.editedShots.length }]).map(item => ({
    loc, generation: item.generation, count: item.editedShots, latest: item.generation === loc.generation,
  })));
  return rows.filter(row => row.count && !leftForLater.value.has(`${row.loc.locationId}:${row.generation}:${row.count}`))
    .sort((a, b) => Number(b.latest) - Number(a.latest));
});

type Strip = { lines: string[]; action?: string; disabled?: boolean; run?: () => void; dismiss?: () => void; dismissText?: string };
const strip = computed((): Strip | null => {
  if (board.value) {
    if (unavailableText.value) {
      return { lines: [unavailableText.value], ...(canPrepare.value ? { action: translate("准备调机位（免费）"), disabled: studioRunStore.projectReadOnly, run: () => emitC2dPrepareCameraEdit(projectId.value) } : {}) };
    }
    const blocked = selectedLocation.value?.writeBlocked;
    const lines = [...(blocked ? [blocked] : []), ...boardLines.value];
    return lines.length ? { lines, ...(boardLines.value.length ? { dismiss: dismissBoardLines, dismissText: translate("知道了") } : {}) } : null;
  }
  const row = waiting.value[0];
  if (!row || writeBack.value || unavailableText.value) return null;
  const { loc, generation, count, latest } = row;
  const place = `${locationName(loc.locationId)}${latest ? "" : translate("（第 {n} 版布局板）", { n: generation })}`;
  const rest = waiting.value.length - 1;
  return {
    lines: [
      translate("{place}：布局板改了 {n} 个镜头的机位，还没写回预演。拍摄仍会用旧机位。", { place, n: count }) + (rest ? translate("另外还有 {n} 处。", { n: rest }) : ""),
      ...(loc.writeBlocked ? [loc.writeBlocked] : []),
    ],
    action: translate("查看并写回"),
    disabled: locked.value,
    run: () => void offerWriteBack(projectId.value, loc.locationId, generation),
    dismiss: () => { leftForLater.value = new Set(leftForLater.value).add(`${loc.locationId}:${generation}:${count}`); },
    dismissText: translate("先放着"),
  };
});

function dismissBoardLines() {
  boardLines.value = [];
  try {
    localStorage.setItem(boardNoticeKey, "1");
  } catch {
    // no storage: said again next time
  }
}

// What the chat calls 「这个镜头」 while the tab is in view.
watch([mode, shotId, deskShot, deskText, locationId, board, locationNames, () => studioRunStore.shotRefs], () => {
  const shot = mode.value === "desk" ? deskShot.value : shotId.value;
  const shown = unavailableText.value ? null : mode.value === "desk" ? shot : locationId.value;
  studioRunStore.setPrevisView(shown ? {
    mode: mode.value,
    locationId: locationId.value || undefined,
    shotId: shot || undefined,
    label: shot ? shotName(shot) : locationName(locationId.value),
    summary: mode.value === "desk" ? deskText.value || undefined : undefined,
  } : null);
}, { immediate: true });

// ---- Going from one to the other ----

/** A write-back in progress keeps the tab where it is: true (and says so) while the sheet runs. */
function writeBackRunning() {
  if (!sheetRunning.value) return false;
  ElMessage.warning({ message: translate("正在把机位写回预演，写完再切换"), grouping: true });
  return true;
}

/** Save and close the open board; false when the save failed (the board stays, showing why). */
function closeBoard() {
  if (boardRef.value) return boardRef.value.requestClose();
  onBoardClosed();
  return Promise.resolve(true);
}

/** Close the open board (false: it could not be saved) or leave the desk, whose changes stay as a draft. */
async function leaveCurrent() {
  if (board.value) return closeBoard();
  if (deskShot.value) {
    deskRef.value?.settle();
    await nextTick(); // the desk keeps its draft in a watcher, which has to run before it goes
  }
  deskShot.value = "";
  deskText.value = "";
  return true;
}

/** One switch at a time; `work` does not start when the current board could not be saved. */
async function change(work: () => void | Promise<void>) {
  if (!projectId.value || busy.value || writeBackRunning()) return;
  busy.value = true;
  try {
    if (await leaveCurrent()) await work();
  } finally {
    busy.value = false;
  }
}

function switchMode(next: PrevisMode) {
  if (next === mode.value) return;
  if (next === "overview") {
    void change(() => { mode.value = next; });
  } else if (next === "desk") {
    const shot = shotId.value || firstEditable(selectedLocation.value);
    if (shot) void openDesk(shot);
    else void change(() => { mode.value = next; });
  } else if (locationId.value) void openBoard({ locationId: locationId.value, shotId: shotId.value || undefined });
}

function pickLocation(id: string) {
  if (mode.value === "board") return void openBoard({ locationId: id });
  shotId.value = "";
  locationId.value = id;
}

function pickShot(shot: string) {
  if (mode.value === "desk") return void openDesk(shot);
  if (mode.value === "board") return void openBoard({ locationId: locationId.value, shotId: shot });
  locationId.value = trumanMapLocationOfShot(status.value, shot)?.locationId ?? locationId.value;
  shotId.value = shot;
}

/** One shot's desk; `reload` opens it again on the shot already shown (to pick up a draft saved meanwhile). */
async function openDesk(shot: string, reload = false) {
  if (!shot || (!reload && mode.value === "desk" && deskShot.value === shot)) return;
  await change(() => {
    mode.value = "desk";
    shotId.value = shot;
    locationId.value = trumanMapLocationOfShot(status.value, shot)?.locationId ?? locationId.value;
    deskNonce.value++;
    deskShot.value = shot;
  });
}

/** The location's board: straight in, unless it is broken or older than the previs (the lobby then asks). */
async function openBoard(request: BoardRequest) {
  if (board.value?.locationId === request.locationId) {
    if (request.shotId) focusBoardShot(request.shotId);
    return;
  }
  const loc = locations.value.find(item => item.locationId === request.locationId);
  if (!loc?.boardIssue && !(loc && outdated(loc))) return enterBoard(request);
  await change(() => {
    mode.value = "board";
    locationId.value = request.locationId;
    shotId.value = request.shotId ?? "";
  });
}

async function enterBoard(request: BoardRequest) {
  const pid = projectId.value;
  await change(async () => {
    mode.value = "board";
    locationId.value = request.locationId;
    shotId.value = request.shotId ?? "";
    try {
      const prepared = await prepareTrumanMap(pid, request.locationId, request.newGeneration, request.generation);
      // The tab unmounted or the project changed while waiting: stop there.
      if (disposed || pid !== projectId.value) return;
      if (prepared.created) emitC2dTrumanMapChanged(pid);
      const focus = request.shotId ? boardFocus(prepared, request.shotId) : undefined;
      boardLines.value = openingLines(prepared, focus ? undefined : request.shotId);
      board.value = { projectId: pid, locationId: request.locationId, sceneName: locationName(request.locationId), focus, prepared };
    } catch (err) {
      mode.value = "overview";
      ElMessage.error(errorMessage(translate("布局板没能打开"), err));
    }
  });
}

/** What to know before editing: what flows back, what this version leaves out. */
function openingLines(prepared: TrumanMapPrepared, missingShot?: string) {
  let first = true;
  try {
    first = !localStorage.getItem(boardNoticeKey);
  } catch {
    // no storage: said every time
  }
  const lines = first ? [translate("布局板免费。关闭时只有改过的机位可以写回预演；人物和道具的移动留在布局板里，不会进成片。")] : [];
  if (missingShot) lines.push(missingLine(prepared, missingShot));
  if (prepared.created) {
    if (prepared.approximate.length) lines.push(translate("{shots}的运镜只能近似还原，和预演略有差异。", { shots: prepared.approximate.map(shotName).join("、") }));
    const dropped = prepared.dropped.filter(row => row.shotId !== missingShot);
    if (dropped.length) lines.push(translate("没带进来的镜头：{shots}", { shots: dropped.map(row => shotName(row.shotId) + (hasChinese(row.reason) ? `（${row.reason}）` : "")).join("、") }));
  }
  if (prepared.missingVersions?.length) lines.push(translate("第 {n} 版的文件不在这台机器上，打开的是能找到的最新一版。", { n: prepared.missingVersions.join("、") }));
  return lines;
}

function missingLine(prepared: TrumanMapPrepared, shot: string) {
  const reason = prepared.dropped.find(row => row.shotId === shot)?.reason;
  return translate("第 {n} 版布局板里没有{shot}{why}，所以没有定位过去。", { n: prepared.generation, shot: shotName(shot), why: hasChinese(reason) ? `（${reason}）` : "" });
}

/** Where a shot is on the board: its seeded camera (prepare's rows, not the camera's name) and its first moment. */
function boardFocus(prepared: TrumanMapPrepared, shot: string): SceneFocus | undefined {
  const row = prepared.cameras.find(item => item.shotId === shot);
  return row && { cameraId: row.cameraId, shotId: row.boardShotIds[0], start: row.window?.[0] };
}

function focusBoardShot(shot: string) {
  if (!board.value) return;
  shotId.value = shot;
  const focus = boardFocus(board.value.prepared, shot);
  if (focus) boardRef.value?.focus(focus);
  else boardLines.value = [missingLine(board.value.prepared, shot)];
}

// ---- After the board: write back ----

/** The editor's close (it saved the board first), or a failed load. */
function onBoardClosed() {
  const open = board.value;
  board.value = null;
  boardLines.value = [];
  // 完成返回: back to the overview. A switch in progress goes where it was going.
  if (!busy.value) mode.value = "overview";
  if (!open) return;
  emitC2dTrumanMapChanged(open.projectId);
  if (open.projectId === projectId.value) void offerWriteBack(open.projectId, open.locationId, open.prepared.generation, true);
}

/** The write-back sheet for what a board version changed; `closing`: it just closed, so also say when nothing did. */
async function offerWriteBack(pid: string, location: string, generation: number, closing = false) {
  const checking = ElMessage({ message: translate("正在看布局板改了哪些机位…"), duration: 0 });
  try {
    const pull = await getTrumanMapPull(pid, location, generation);
    if (disposed || pid !== projectId.value) return;
    // A sheet still writing back is never replaced: this board's changes wait in the strip.
    if (sheetRunning.value || !pull.rows.some(row => row.changed)) {
      ElMessage.success(translate(closing ? "布局板已保存" : "没有要写回的机位"));
      return;
    }
    writeBack.value = { key: ++writeBackSeq, projectId: pid, locationId: location, pull, sceneName: locationName(location) };
  } catch (err) {
    ElMessage.error(errorMessage(translate("没能查看布局板改了哪些机位，布局板本身已保存"), err));
  } finally {
    checking.close();
  }
}

function reopenBoard() {
  const current = writeBack.value;
  writeBack.value = null;
  if (current?.projectId === projectId.value) void enterBoard({ locationId: current.locationId, generation: current.pull.generation ?? undefined });
}

function onWriteBackApplied() {
  if (!writeBack.value) return;
  emitC2dTrumanMapChanged(writeBack.value.projectId);
  overviewRef.value?.reload();
}

// 「在运镜台里细看」: the sheet saved the board's path as the shot's desk draft; the desk restores it.
function openDeskFromSheet(shot: string) {
  writeBack.value = null;
  void openDesk(shot, true);
}

// ---- Camera notes from the chat ----

/** 「第 3 镜」 counts within the scene said, or the one in view while this tab is; else over the film, as 待办 and the cards count. */
function shotByNumber(note: CameraNote) {
  const inScene = (scene: string | null | undefined) => studioRunStore.shotRefs.filter(shot => shot.sceneId === scene)[note.shotNo! - 1]?.shotId ?? "";
  if (note.sceneNo) return inScene(studioRunStore.shotRefs.find(shot => shot.sceneId && sceneLabel(shot.sceneId) === `第 ${note.sceneNo} 场`)?.sceneId);
  const scene = studioRunStore.previsView && (shotFacts.value.get(shotId.value)?.sceneId ?? selectedLocation.value?.sceneIds[0]);
  return (scene && inScene(scene)) || (studioRunStore.shotRefs[note.shotNo! - 1]?.shotId ?? "");
}

/** The desk of `deskShot` once it is on the page; null when it was closed or could not be loaded. */
async function mountedDesk() {
  await nextTick();
  for (let waited = 0; deskShot.value && !deskRef.value && !disposed && waited < 20000; waited += 50) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return deskRef.value ?? null;
}

/**
 * A message this tab can carry out itself: every word understood, about a shot whose camera reaches the film. Anything
 * else (「第 3 镜推近」 of a prompt-controlled shot too: its prompt has to change) is for the director.
 */
async function runCameraNote(text: string) {
  const note = readCameraNote(text);
  if (!note || note.unknown.length || (note.sceneNo && !note.shotNo)) return { handled: false };
  const view = studioRunStore.previsView;
  const shot = note.shotNo ? shotByNumber(note) : view?.shotId ?? "";
  if (!shot || !editableShots.value.has(shot)) return { handled: false };
  // 「重做」 or 「就这样」 alone means the desk's buttons only on the open desk; 「第 3 镜重做」 asks for new footage.
  const edited = note.steps.some(step => !["undo", "redo", "reset", "play", "save"].includes(step.kind));
  const onDesk = view?.mode === "desk" && view.shotId === shot;
  if (!edited && (!onDesk || (note.shotNo && note.steps.some(step => step.kind === "redo")))) return { handled: false };
  if (board.value) return { handled: true, reply: translate("布局板开着，机位直接在板上拖。想用一句话改机位，先切到「运镜台」。") };
  studioRunStore.setActiveTab("previs");
  await openDesk(shot);
  const desk = deskShot.value === shot ? await mountedDesk() : null;
  if (!desk) return { handled: true, reply: translate("{shot}的运镜台没能打开，机位没有动。", { shot: shotName(shot) }) };
  const reply = `${shotName(shot)}：${await desk.runNote(note)}`;
  const saved = note.steps.some(step => step.kind === "save");
  return { handled: true, reply: edited && !saved ? translate("{reply}。还是草稿，满意了说「写回预演」就生效。", { reply }) : reply };
}

// ---- Requests from the cards ----

function onOpenTrumanMap(ev: Event) {
  const detail = (ev as CustomEvent<Partial<C2dOpenTrumanMapDetail>>).detail;
  const pid = projectId.value;
  if (!pid || !detail?.locationId || (detail.projectId && detail.projectId !== pid)) return;
  studioRunStore.openPrevis({ projectId: pid, mode: "board", locationId: detail.locationId, shotId: detail.shotId });
}

function onOpenCameraDesk(ev: Event) {
  const detail = (ev as CustomEvent<Partial<C2dOpenCameraDeskDetail>>).detail;
  const pid = projectId.value;
  if (!pid || !detail?.shotId || (detail.projectId && detail.projectId !== pid)) return;
  studioRunStore.openPrevis({ projectId: pid, mode: "desk", shotId: detail.shotId });
}

watch(() => studioRunStore.previsTarget, (target) => {
  if (!target || target.projectId !== projectId.value) return;
  if (target.mode === "desk" && target.shotId) void openDesk(target.shotId);
  else if (target.mode === "board" && target.locationId) void openBoard({ locationId: target.locationId, shotId: target.shotId });
});

// Another project: the board is saved and closed (no write-back offer for a project no longer shown), and dropped even
// when the save failed (the old project's board never stays under the new one); the desk dropped (its draft is kept in
// this browser), the sheet too (a write-back running finishes its current shot and stops), the rest reset.
watch(projectId, () => {
  const open = board.value;
  if (open) {
    void closeBoard().then((closed) => {
      if (!closed && board.value === open) board.value = null;
    });
  }
  deskShot.value = "";
  deskText.value = "";
  writeBack.value = null;
  sheetRunning.value = false;
  leftForLater.value = new Set();
  locationId.value = locations.value[0]?.locationId ?? "";
  shotId.value = "";
  mode.value = "overview";
});

// The AI fence is on while an open board is shown: the 3D tab active and the pane open. It goes on before the editor
// mounts and comes off after it unmounted (and in onUnmounted).
function dropAiFence() {
  liftAiFence?.();
  liftAiFence = null;
}
const fenceWanted = computed(() => Boolean(board.value) && inView.value);
watch(fenceWanted, (on) => {
  if (on) liftAiFence ??= installAiFence(window);
});
watch(fenceWanted, (on) => {
  if (!on) dropAiFence();
}, { flush: "post" });

onMounted(() => {
  window.addEventListener("c2dOpenTrumanMap", onOpenTrumanMap);
  window.addEventListener("c2dOpenCameraDesk", onOpenCameraDesk);
  studioRunStore.previsCommand = runCameraNote;
});

onUnmounted(() => {
  window.removeEventListener("c2dOpenTrumanMap", onOpenTrumanMap);
  window.removeEventListener("c2dOpenCameraDesk", onOpenCameraDesk);
  studioRunStore.previsCommand = null;
  studioRunStore.setPrevisView(null);
  // After the editor itself (children unmount first): the fence never outlives the tab.
  disposed = true;
  dropAiFence();
});
</script>

<style lang="scss" scoped>
.previsTab {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--uiPage);

  // 44px and flat like the 故事板 row, so the rule under it stays put when the tab changes.
  .previsHeader {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 7px 8px 7px 10px;
    border-bottom: 1px solid var(--uiLine);
    container-type: inline-size;

    // 分段控件：浅色凹槽里滑动一张浮起的卡片（颜色来自全局 .el-segmented）。
    .el-segmented {
      --el-segmented-padding: 2px;
      --el-segmented-item-active-bg-color: transparent;
      --el-segmented-item-selected-disabled-bg-color: var(--uiCard);

      max-width: 100%;
      min-height: 30px;
      border-radius: var(--ui-radius);
      font-size: 12px;
      font-weight: 550;
      box-shadow: inset 0 0 0 1px var(--uiLine);

      :deep(.el-segmented__item) {
        padding: 0 10px;
        transition: color var(--uiBase);
      }

      :deep(.el-segmented__item-selected) {
        transition: transform var(--uiSlow) var(--uiEase), width var(--uiSlow) var(--uiEase);

        &.is-focus-visible::before { outline-color: var(--uiLive); }
      }
    }

    // Plain text with its arrow, like the canvas picker: no outline until it has the focus.
    .el-select {
      flex: 0 1 150px;
      min-width: 110px;

      :deep(.el-select__wrapper) {
        min-height: 30px;
        background: transparent;
        box-shadow: none;
        font-size: 12px;
        transition: background-color var(--uiFast), box-shadow var(--uiFast);

        &:hover:not(.is-disabled) { background: var(--el-fill-color-light); }
        &.is-focused { box-shadow: inset 0 0 0 1.5px var(--uiLive); }
      }
    }

    // One row on a narrow pane: the overview's scene picker goes (the shot picker groups its shots by scene and
    // switches the scene too), and the shot picker takes the rest of the row.
    @container (max-width: 460px) {
      .el-select.shotPicker { flex: 1 1 0; }
      .el-select.foldable { display: none; }
    }
  }

  .previsStrip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    padding: 7px 12px;
    border-bottom: 1px solid var(--uiLine);
    font-size: 12px;
    line-height: 18px;
    color: var(--el-text-color-regular);

    .stripText { flex: 1 1 220px; }
    p { margin: 0; }

    .el-button { --el-button-size: 26px; margin: 0; }
  }

  .previsBody {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;

    .layer { position: absolute; inset: 0; }

    // A short pane: the desk's timeline and apply buttons stay reachable.
    .deskLayer { overflow-y: auto; }

    // 进出一个镜头像穿过取景框：离开的画面继续向前放大，新的从后面贴上来。
    .previsDive-enter-active { transition: opacity var(--uiBase) var(--uiEase), transform var(--uiSlow) var(--uiEase); }
    .previsDive-leave-active { transition: opacity var(--uiBase) var(--uiEase), transform var(--uiBase) var(--uiEase); }
    .previsDive-enter-from { opacity: 0; transform: scale(0.97); }
    .previsDive-leave-to { opacity: 0; transform: scale(1.05); }

    .previsEmpty {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 24px;
      font-size: 13px;
      line-height: 20px;
      text-align: center;
      color: var(--uiMuted);

      .emptyIcon {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        border: 1px solid var(--uiLine);
        border-radius: var(--ui-radius-large);
        background: var(--uiShell);
      }

      strong { color: var(--uiInk); font-weight: 600; }
      p { max-width: 380px; margin: 0; }

      .emptyActions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
      }

      .el-button { --el-button-size: 28px; margin: 0; }
    }
  }

  .writeBack {
    flex: none;
    max-height: 55%;
  }
}

.shotOption {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;

  small { color: var(--uiFaint); font-size: 11px; }
}
</style>
