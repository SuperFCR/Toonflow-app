<template>
  <section class="previsTab" :aria-label="stageBarLabel('previsAria')">
    <header class="previsHeader">
      <el-segmented
        :modelValue="mode"
        size="small"
        :options="modeOptions"
        :disabled="locked"
        @change="(next: PrevisMode) => switchMode(next)" />
      <el-select
        v-if="mode === 'board'"
        :modelValue="locationId"
        size="small"
        :placeholder="stageBarLabel('previsPickLocation')"
        :disabled="locked || !locationOptions.length"
        @change="(id: string) => openBoard({ locationId: id })">
        <el-option v-for="item in locationOptions" :key="item.value" :label="item.label" :value="item.value" />
      </el-select>
      <el-select
        :modelValue="shotId"
        size="small"
        filterable
        :placeholder="stageBarLabel('previsPickShot')"
        :disabled="locked || !shotOptions.length"
        @change="pickShot">
        <el-option v-for="id in shotOptions" :key="id" :label="shotName(id)" :value="id" />
      </el-select>
    </header>

    <uiFold :open="!!notice">
      <p v-if="notice" class="previsNotice">
        <span>{{ notice.text }}</span>
        <el-button v-if="notice.action" size="small" round :disabled="notice.disabled" @click="notice.run">{{ notice.action }}</el-button>
      </p>
    </uiFold>

    <div class="previsBody">
      <!-- The board's editor renders in here (the plugin teleports into nodeProject.container). -->
      <div v-show="mode === 'board'" ref="boardHost" class="boardHost" />
      <transition name="uiRise">
        <div v-if="mode === 'desk' && deskShot" class="deskHost">
          <cameraDesk
            :key="`${projectId}:${deskShot}:${deskNonce}`"
            ref="deskRef"
            embedded
            :modelValue="true"
            :projectId="projectId"
            :shotId="deskShot"
            @update:modelValue="leaveToCanvas"
            @applied="emitC2dTrumanMapChanged(projectId)" />
        </div>
      </transition>
      <transition name="uiRise">
        <div v-if="mode === 'board' ? !board : !deskShot" class="previsEmpty">
          <span class="emptyIcon"><icon-cube3d-sphere :size="20" stroke="1.75" aria-hidden="true" /></span>
          <transition name="uiSwap" mode="out-in">
            <p :key="emptyText">{{ emptyText }}</p>
          </transition>
          <div v-if="mode === 'board' && (prepareAction || locationId)" class="emptyActions">
            <el-button
              v-if="prepareAction"
              class="uiInkButton"
              size="small"
              :disabled="prepareAction.disabled"
              @click="prepareAction.run">{{ prepareAction.action }}</el-button>
            <el-button
              v-if="locationId"
              :class="{ uiInkButton: !prepareAction && !writeBack }"
              size="small"
              round
              :loading="busy"
              :disabled="sheetRunning"
              @click="openBoard({ locationId, shotId: shotId || undefined })">{{ stageBarLabel("trumanMapNoticeOk") }}</el-button>
          </div>
        </div>
      </transition>
    </div>
    <!-- 白模预演: upstream's TrumanMap project page on a board folder the sidecar seeded; never given a `request`. -->
    <sceneProject
      v-if="board"
      :key="board.dir"
      ref="boardRef"
      :directory="board.dir"
      :focus="board.focus"
      :container="boardHost ?? undefined"
      @close="onBoardClosed" />

    <!-- After a board closed with changed 03 shots: pick which camera moves go back to 03 (free, one by one). A fresh
         sheet per pull: a write-back still running can never touch another pull's sheet. -->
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
import { computed, defineAsyncComponent, h, onMounted, onUnmounted, ref, shallowRef, useTemplateRef, watch } from "vue";
import { IconCube3dSphere } from "@tabler/icons-vue";
import { ElButton, ElMessage, ElMessageBox, ElOption, ElSegmented, ElSelect } from "element-plus";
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
import {
  callLabel,
  errorMessage,
  hasChinese,
  sceneLabel,
  shotLabel,
  stageBarLabel,
} from "@/pages/workspace/components/c2dStageBarLabels";
import c2dWriteBackSheet from "@/pages/workspace/components/c2dWriteBackSheet.vue";
import { useStudioRunStore } from "@/stores/studioRun";

// The right pane's 「3D 预演」 tab. A story frame's 白模预演 (c2dOpenTrumanMap) and a storyboard card's 「调机位」 (with
// shotId) open a 03 location's free TrumanMap board here; a card's 3D 运镜台 (c2dOpenCameraDesk) opens one shot's
// camera desk. One of them is open at a time: switching closes the board (saved first) or leaves the desk (its own
// draft check). The sidecar seeds each board version once from 03 (trumanMapPrepare); upstream's sceneProject.vue edits
// it on its own private canvas, rendered into this tab. While a board is shown the AI fence answers the editor's model
// calls in the page. When it closes, trumanMapPull lists the 03 shots whose camera move the board changed and the
// write-back sheet below lets the user write them back (the desk's own free apply, shot by shot); nothing flows back
// unasked. While the sheet writes back the tab stays where it is and no other board's sheet replaces it.
// ACT: an open board stays mounted while another tab is shown or the pane is collapsed; it closes only on 完成返回, a
// mode or location switch, or a project change (closing it on every tab switch would offer the write-back each time).
// Meanwhile the plugin leaves the page's keys alone (studioHidden) and the AI fence is lifted until the tab is back.

type PrevisMode = "board" | "desk";
type BoardRequest = { locationId: string; sceneId?: string; boardIssue?: string | null; shotId?: string };
type OpenBoard = { projectId: string; dir: string; locationId: string; sceneName: string; focus?: SceneFocus; prepared: TrumanMapPrepared };

const trumanMapNoticeKey = "c2d.trumanMapNotice.v1";

const studioRunStore = useStudioRunStore();
const projectId = computed(() => studioRunStore.activeProjectId);
const status = useTrumanMapStatus(projectId);
const locations = computed(() => status.value?.status?.locations ?? []);
const mode = ref<PrevisMode>("board");
const locationId = ref("");
const shotId = ref("");
const deskShot = ref("");
// A new desk instance per open (the sheet's 细看 on the shot already shown must reload its draft).
const deskNonce = ref(0);
const board = shallowRef<OpenBoard | null>(null);
const writeBack = shallowRef<{ key: number; projectId: string; locationId: string; pull: TrumanMapPull; sceneName: string } | null>(null);
let writeBackSeq = 0;
// The sheet is writing camera moves back (its `running` event): the tab keeps its board, desk and sheet until it is done.
const sheetRunning = ref(false);
const busy = ref(false);
const locked = computed(() => busy.value || sheetRunning.value);
const boardHost = useTemplateRef<HTMLDivElement>("boardHost");
const boardRef = shallowRef<{ requestClose: () => Promise<boolean>; focus: (focus: SceneFocus) => void }>();
const deskRef = shallowRef<{ confirmLeave: () => Promise<boolean> }>();
let liftAiFence: (() => void) | null = null;
// After unmount an open in progress stops at its next await (no dialog, no board, no fence).
let disposed = false;

const sceneProject = defineAsyncComponent(() => import("@/pages/home/pages/trumanMap/sceneProject.vue").catch((err: unknown) => {
  ElMessage.error(errorMessage(stageBarLabel("trumanMapLoadFailed"), err));
  board.value = null;
  throw err;
}));
const cameraDesk = defineAsyncComponent(() => import("@code2verse/node-c2d-beat/cameraDesk").catch((err: unknown) => {
  ElMessage.error(errorMessage(stageBarLabel("previsDeskLoadFailed"), err));
  deskShot.value = "";
  throw err;
}));

const modeOptions = computed(() => [
  { label: stageBarLabel("previsModeBoard"), value: "board" },
  { label: stageBarLabel("previsModeDesk"), value: "desk" },
]);

/** 「第 1 场」, or 「第 1 场、第 2 场」 for a location shared by scenes; the location id when it has no scene. */
function locationName(loc: TrumanMapLocation) {
  return loc.sceneIds.map(id => sceneLabel(id)).join(stageBarLabel("listSep")) || loc.locationId;
}

// A scene spread over several locations: 「第 1 场 1/2」, 「第 1 场 2/2」 (03 time order).
const locationOptions = computed(() => {
  const names = locations.value.map(locationName);
  return locations.value.map((loc, i) => {
    const same = names.filter(name => name === names[i]);
    const nth = names.slice(0, i + 1).filter(name => name === names[i]).length;
    return { value: loc.locationId, label: same.length > 1 ? `${names[i]} ${nth}/${same.length}` : names[i]! };
  });
});

const selectedLocation = computed(() => locations.value.find(loc => loc.locationId === locationId.value) ?? null);

/** 「第 4 场第 3 镜」, as the storyboard cards name it (the stage bar publishes the film-order shots). */
function shotName(id: string) {
  return shotLabel(id, studioRunStore.shotRefs);
}

// Board: the location's 03 shots. Desk: every 03 shot (and the one open, even before the status arrived).
const shotOptions = computed(() => {
  if (mode.value === "board") return selectedLocation.value?.shotIds ?? [];
  const all = [...new Set(locations.value.flatMap(loc => loc.shotIds))];
  return deskShot.value && !all.includes(deskShot.value) ? [deskShot.value, ...all] : all;
});

const unavailableText = computed(() => {
  const entry = status.value;
  if (!entry?.status) return entry?.error ?? "";
  return entry.status.unavailableReason || (entry.status.locations.length ? "" : NO_STAGE03_ZH);
});
const prepareAction = computed(() => needsCameraPrepare(status.value?.status?.unavailableCode)
  ? { action: stageBarLabel("previsPrepare"), disabled: studioRunStore.projectReadOnly, run: () => emitC2dPrepareCameraEdit(projectId.value) }
  : null);

// The selected location's board changed shots that were not written back (the sheet was skipped): offer it again.
const editedCount = computed(() => (mode.value === "board" && !board.value && !writeBack.value ? selectedLocation.value?.editedShots.length ?? 0 : 0));

// The strip above an open board that became unavailable, or above the empty tab when changes still wait.
const notice = computed(() => {
  if (mode.value === "board" && board.value && unavailableText.value) return { text: unavailableText.value, ...prepareAction.value };
  if (!editedCount.value || unavailableText.value) return null;
  return { text: stageBarLabel("previsEdited", { n: editedCount.value }), action: stageBarLabel("previsWriteBack"), disabled: false, run: writeBackSelected };
});
const emptyText = computed(() => {
  if (mode.value === "desk") return stageBarLabel("previsPickShot");
  return unavailableText.value || locationOptions.value.find(item => item.value === locationId.value)?.label || stageBarLabel("previsPickLocation");
});

function dropAiFence() {
  liftAiFence?.();
  liftAiFence = null;
}

/** A write-back in progress keeps the tab where it is: true (and says so) while the sheet runs. */
function writeBackRunning() {
  if (!sheetRunning.value) return false;
  ElMessage.warning({ message: stageBarLabel("previsWriteBackRunning"), grouping: true });
  return true;
}

/** The one-time notice of what the board is (free, AI off, nothing flows back yet); false when the user cancels. */
async function trumanMapNoticeAccepted() {
  try {
    if (localStorage.getItem(trumanMapNoticeKey)) return true;
  } catch {
    // no storage: the notice shows every time
  }
  const keys = ["trumanMapNoticeFree", "trumanMapNoticeAi", "trumanMapNoticeKept", "trumanMapNoticeVersions"] as const;
  const ok = await ElMessageBox.confirm(h("div", keys.map(key => h("p", stageBarLabel(key)))), stageBarLabel("trumanMapNoticeTitle"), {
    confirmButtonText: stageBarLabel("trumanMapNoticeOk"),
    cancelButtonText: stageBarLabel("cancel"),
    distinguishCancelAndClose: true,
  }).then(() => true, () => false);
  if (ok) {
    try {
      localStorage.setItem(trumanMapNoticeKey, "1");
    } catch {
      // shown again next time
    }
  }
  return ok;
}

/** A new version with cameras only placed approximately or shots left out says so before the editor opens. */
async function noteTrumanMapSeed(prepared: TrumanMapPrepared) {
  if (!prepared.approximate.length && !prepared.dropped.length) return;
  const lines = [stageBarLabel("trumanMapCreated", { n: prepared.generation })];
  if (prepared.approximate.length) lines.push(stageBarLabel("trumanMapApprox", { list: prepared.approximate.map(shotName).join(stageBarLabel("listSep")) }));
  for (const row of prepared.dropped) {
    const shot = shotName(row.shotId);
    lines.push(hasChinese(row.reason) ? stageBarLabel("trumanMapDropped", { shot, reason: row.reason! }) : stageBarLabel("trumanMapDroppedBare", { shot }));
  }
  await ElMessageBox.alert(h("div", lines.map(line => h("p", line))), stageBarLabel("trumanMapNoticeTitle"), {
    confirmButtonText: stageBarLabel("trumanMapOpen"),
  }).catch(() => undefined);
}

/**
 * Where the board opens for a shot: its seeded camera (prepare's manifest rows, not the camera name), its first camera
 * shot and the 03 window start. A shot this version left out says so first and the whole board opens.
 */
async function trumanMapFocus(prepared: TrumanMapPrepared, shot: string): Promise<SceneFocus | undefined> {
  const row = prepared.cameras.find(item => item.shotId === shot);
  if (row) return { cameraId: row.cameraId, shotId: row.boardShotIds[0], start: row.window?.[0] };
  const dropped = prepared.dropped.find(item => item.shotId === shot);
  const name = shotName(shot);
  const text = dropped && hasChinese(dropped.reason)
    ? stageBarLabel("trumanMapNoShotWhy", { shot: name, n: prepared.generation, reason: dropped.reason! })
    : stageBarLabel("trumanMapNoShot", { shot: name, n: prepared.generation });
  await ElMessageBox.alert(text, stageBarLabel("trumanMapNoticeTitle"), { confirmButtonText: stageBarLabel("trumanMapOpen") }).catch(() => undefined);
  return undefined;
}

/** Save and close the open board; false when the save failed (the board stays, showing why). */
function closeBoard() {
  if (boardRef.value) return boardRef.value.requestClose();
  onBoardClosed();
  return Promise.resolve(true);
}

/** Close the open board, or leave the desk (false when the user stays for its draft). */
async function leaveCurrent() {
  if (board.value) return closeBoard();
  if (deskShot.value && deskRef.value && !(await deskRef.value.confirmLeave())) return false;
  deskShot.value = "";
  return true;
}

/** Open the latest version; when 03 changed since (or it cannot be read) the user picks the old one or a new one. */
async function openBoard(request: BoardRequest) {
  const pid = projectId.value;
  const target = request.locationId;
  if (!pid || !target || busy.value || writeBackRunning()) return;
  if (board.value?.locationId === target && mode.value === "board") {
    if (request.shotId) await focusBoardShot(request.shotId);
    return;
  }
  busy.value = true;
  // The tab unmounted or the project changed while waiting: stop there.
  const gone = () => disposed || pid !== projectId.value;
  try {
    if (!(await leaveCurrent()) || gone()) return;
    mode.value = "board";
    locationId.value = target;
    shotId.value = request.shotId ?? "";
    if (!(await trumanMapNoticeAccepted()) || gone()) return;
    const loc = locations.value.find(item => item.locationId === target);
    const sceneName = request.sceneId ? sceneLabel(request.sceneId) : loc ? locationName(loc) : target;
    let prepared = await prepareTrumanMap(pid, target);
    if (gone()) return;
    const issue = prepared.created ? "" : (request.boardIssue ?? loc?.boardIssue) || "";
    if (!prepared.created && (prepared.stale || issue)) {
      const choice = await ElMessageBox.confirm(
        issue || stageBarLabel("trumanMapStale", { n: prepared.generation }),
        stageBarLabel(issue ? "trumanMapBrokenTitle" : "trumanMapStaleTitle", { scene: sceneName }),
        {
          confirmButtonText: stageBarLabel("trumanMapNew", { n: prepared.generation + 1 }),
          cancelButtonText: stageBarLabel(issue ? "cancel" : "trumanMapOpenOld"),
          distinguishCancelAndClose: true,
          type: "warning",
        },
      ).then(() => "new" as const, (action: unknown) => (action === "cancel" && !issue ? "old" as const : null));
      if (!choice || gone()) return;
      if (choice === "new") prepared = await prepareTrumanMap(pid, target, true);
      if (gone()) return;
    }
    if (prepared.created) {
      emitC2dTrumanMapChanged(pid);
      await noteTrumanMapSeed(prepared);
      if (gone()) return;
    }
    const focus = request.shotId ? await trumanMapFocus(prepared, request.shotId) : undefined;
    if (gone()) return;
    board.value = { projectId: pid, dir: prepared.dir, locationId: target, sceneName, focus, prepared };
  } catch (err) {
    ElMessage.error(errorMessage(stageBarLabel("trumanMapOpenFailed"), err));
  } finally {
    busy.value = false;
  }
}

/** Another shot of the open board: its camera shot, from the same prepare. */
async function focusBoardShot(shot: string) {
  const open = board.value;
  if (!open) return;
  shotId.value = shot;
  const focus = await trumanMapFocus(open.prepared, shot);
  if (focus && board.value === open) boardRef.value?.focus(focus);
}

/** The editor's close (it saved the board first), or a failed load. */
function onBoardClosed() {
  const open = board.value;
  board.value = null;
  if (!open) return;
  emitC2dTrumanMapChanged(open.projectId);
  if (open.projectId === projectId.value) void offerWriteBack(open.projectId, open.locationId, open.sceneName);
}

/** The write-back sheet when the board changed 03 shots; otherwise confirm the board was saved. */
async function offerWriteBack(pid: string, location: string, sceneName: string) {
  const checking = ElMessage({ message: stageBarLabel("writeBackChecking"), duration: 0 });
  try {
    const pull = await getTrumanMapPull(pid, location);
    if (disposed || pid !== projectId.value) return;
    // A sheet still writing back is never replaced: this board's changes wait in the 「还没写回」 strip.
    if (sheetRunning.value || !pull.rows.some(row => row.changed)) {
      ElMessage.success(stageBarLabel("trumanMapSaved"));
      return;
    }
    writeBack.value = { key: ++writeBackSeq, projectId: pid, locationId: location, pull, sceneName };
  } catch (err) {
    ElMessage.error(errorMessage(stageBarLabel("writeBackPullFailed"), err));
  } finally {
    checking.close();
  }
}

function writeBackSelected() {
  const loc = selectedLocation.value;
  if (loc && projectId.value) void offerWriteBack(projectId.value, loc.locationId, locationName(loc));
}

function reopenBoard() {
  const current = writeBack.value;
  writeBack.value = null;
  if (current?.projectId === projectId.value) void openBoard({ locationId: current.locationId });
}

function onWriteBackApplied() {
  if (writeBack.value) emitC2dTrumanMapChanged(writeBack.value.projectId);
}

/** One shot's desk; `reload` opens it again on the shot already shown (to pick up a draft saved meanwhile). */
async function openDesk(shot: string, reload = false) {
  if (!projectId.value || !shot || busy.value || writeBackRunning()) return;
  if (!reload && mode.value === "desk" && deskShot.value === shot) return;
  busy.value = true;
  try {
    if (!(await leaveCurrent())) return;
    mode.value = "desk";
    shotId.value = shot;
    locationId.value = trumanMapLocationOfShot(status.value, shot)?.locationId ?? locationId.value;
    deskNonce.value++;
    deskShot.value = shot;
  } finally {
    busy.value = false;
  }
}

// 「在 3D 运镜台（高级）里细看」: the sheet saved the board's path as the shot's desk draft; the desk restores it.
function openDeskFromSheet(shot: string) {
  writeBack.value = null;
  void openDesk(shot, true);
}

async function switchMode(next: PrevisMode) {
  if (next === mode.value || busy.value || writeBackRunning()) return;
  if (next === "desk") {
    const shot = shotId.value || selectedLocation.value?.shotIds[0];
    if (shot) return openDesk(shot);
  } else {
    const loc = deskShot.value ? trumanMapLocationOfShot(status.value, deskShot.value) : selectedLocation.value;
    if (loc) return openBoard({ locationId: loc.locationId, shotId: deskShot.value || undefined });
  }
  busy.value = true;
  try {
    if (await leaveCurrent()) mode.value = next;
  } finally {
    busy.value = false;
  }
}

function pickShot(shot: string) {
  if (mode.value === "desk") {
    void openDesk(shot);
    return;
  }
  const loc = trumanMapLocationOfShot(status.value, shot);
  if (board.value && board.value.locationId === loc?.locationId) void focusBoardShot(shot);
  else if (loc) void openBoard({ locationId: loc.locationId, shotId: shot });
}

// The desk sent the user to the run dialog or a video card: those live with the story canvas.
function leaveToCanvas(open: boolean) {
  if (open) return;
  studioRunStore.setRightMaximized(false);
  studioRunStore.setActiveTab("canvas");
}

function onOpenTrumanMap(ev: Event) {
  const detail = (ev as CustomEvent<Partial<C2dOpenTrumanMapDetail>>).detail;
  const pid = projectId.value;
  if (!pid || !detail?.locationId || (detail.projectId && detail.projectId !== pid)) return;
  const { locationId: target, sceneId, boardIssue, shotId: shot } = detail;
  studioRunStore.openPrevis({ projectId: pid, mode: "board", locationId: target, sceneId, boardIssue, shotId: shot });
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
  else if (target.mode === "board" && target.locationId) {
    void openBoard({ locationId: target.locationId, sceneId: target.sceneId, boardIssue: target.boardIssue, shotId: target.shotId });
  }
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
  writeBack.value = null;
  sheetRunning.value = false;
  locationId.value = "";
  shotId.value = "";
  mode.value = "board";
});

// The AI fence is on while an open board is shown: the 3D tab active and the pane open. It goes on before the editor
// mounts and comes off after it unmounted (and in onUnmounted).
const fenceWanted = computed(() => Boolean(board.value) && studioRunStore.activeTab === "previs" && !studioRunStore.rightCollapsed);
watch(fenceWanted, (on) => {
  if (on) liftAiFence ??= installAiFence(window);
});
watch(fenceWanted, (on) => {
  if (!on) dropAiFence();
}, { flush: "post" });

onMounted(() => {
  window.addEventListener("c2dOpenTrumanMap", onOpenTrumanMap);
  window.addEventListener("c2dOpenCameraDesk", onOpenCameraDesk);
});

onUnmounted(() => {
  window.removeEventListener("c2dOpenTrumanMap", onOpenTrumanMap);
  window.removeEventListener("c2dOpenCameraDesk", onOpenCameraDesk);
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

  .previsHeader {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--uiLine);

    // 分段控件：浅色凹槽里滑动一张浮起的卡片。
    .el-segmented {
      --el-segmented-padding: 2px;
      --el-segmented-color: var(--uiMuted);
      --el-segmented-bg-color: var(--uiShell);
      --el-segmented-item-hover-color: var(--uiInk);
      --el-segmented-item-hover-bg-color: transparent;
      --el-segmented-item-active-bg-color: transparent;
      --el-segmented-item-selected-color: var(--uiInk);
      --el-segmented-item-selected-bg-color: var(--uiCard);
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
        box-shadow: 0 0 0 1px var(--uiLine), var(--uiShadow);
        transition: transform var(--uiSlow) var(--uiEase), width var(--uiSlow) var(--uiEase);

        &.is-focus-visible::before { outline-color: var(--uiLive); }
      }
    }

    .el-select {
      flex: 0 1 150px;
      min-width: 110px;

      :deep(.el-select__wrapper) {
        min-height: 30px;
        background: transparent;
        box-shadow: inset 0 0 0 1px var(--uiLine);
        font-size: 12px;
        transition: background-color var(--uiFast), box-shadow var(--uiFast);

        &:hover:not(.is-disabled) { background: var(--el-fill-color-light); }
        &.is-focused { box-shadow: inset 0 0 0 1.5px var(--uiLive); }
      }
    }
  }

  .previsNotice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    margin: 0;
    padding: 6px 12px;
    border-bottom: 1px solid var(--uiLine);
    font-size: 12px;
    line-height: 18px;
    color: var(--el-text-color-regular);

    span { flex: 1 1 200px; }

    .el-button { --el-button-size: 26px; margin: 0; }
  }

  .previsBody {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;

    .boardHost,
    .deskHost,
    .previsEmpty {
      position: absolute;
      inset: 0;
    }

    // A short pane: the desk's timeline and apply buttons stay reachable.
    .deskHost {
      overflow-y: auto;
    }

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

      p { max-width: 360px; margin: 0; }

      .emptyActions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;

        .el-button { --el-button-size: 28px; margin: 0; }
      }
    }
  }

  .writeBack {
    flex: none;
    max-height: 45%;
  }
}
</style>
