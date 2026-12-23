import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter, type WatchSource } from "vue";
import { c2dErrorText, c2dGet, c2dPost } from "./c2dClient";
import type { DeskInterpolation, DeskIssue, DeskKeyframe } from "./c2dCameraEdit";
import { needsCameraPrepare } from "./c2dWhitebox";

// The free TrumanMap scene board of a 03 location (sidecar monitor/studio_sidecar/trumanmap_bridge.py). The sidecar
// seeds each version (g1, g2 …) once from 03; the 「3D 预演」 tab hosts the editor (previsTab.vue, event c2dOpenTrumanMap).
// When the board closes, trumanMapPull says which 03 shots it changed; the user picks which camera moves to write
// back, and each goes through the desk's own apply (applyDeskPath in c2dCameraEdit.ts). Nothing flows back unasked.

/** One 03 location of GET trumanMapStatus, with its latest board (`generation` null: never opened). */
export type TrumanMapLocation = {
  locationId: string;
  /** 「第 1 场」, or 「第 1 场 · 第 1–19 镜」 when the scene spans several locations. This and the next two: newer sidecars only. */
  label?: string;
  /** In film order; `reason` (Chinese) says why a shot's camera cannot be changed (`editable` false). */
  shots?: { shotId: string; shotNo: number | null; level: string | null; editable: boolean; reason: string | null }[];
  /** Every board version that can be opened, newest first, with its shots still waiting to be written back. */
  versions?: { generation: number; editedShots: number }[];
  /** Why nothing can be written back right now (Chinese: a run holds the project), else null. */
  writeBlocked?: string | null;
  /** 02B scene ids of the location's shots. */
  sceneIds: string[];
  shotIds: string[];
  generation: number | null;
  dir: string | null;
  nodeId: string | null;
  /** 03 changed since the seed (world, shot specs or 03 cameras): the board shows an older 03. */
  stale: boolean;
  worldStale: boolean;
  specStaleShots: string[];
  cameraStaleShots: string[];
  /**
   * Shots the board changed: their seeded camera was changed or deleted, or another camera plays on 成片 over their
   * window. Renaming a camera or picking it on the 成片 row alone is not a change, and neither is a shot where what
   * the board plays already matches 03's current camera (e.g. written back; newer sidecars, `inSyncShots`). Newer
   * sidecars also leave out shots that cannot be written back and shots whose 03 camera is newer than the board's.
   */
  editedShots: string[];
  approximateShots: string[];
  droppedShots: string[];
  agentSessionsPresent: boolean;
  /** Why the latest board cannot be read (Chinese), else null. */
  boardIssue: string | null;
};

export type TrumanMapStatus = {
  projectId: string;
  /** Set (Chinese) when no board can be opened for this project at all; `locations` is then empty. */
  unavailableReason: string | null;
  /**
   * The same as a code: v4_snapshot_missing / v4_snapshot_stale (a Stage 03 V4 previs needs 「准备调机位」 first, see
   * needsCameraPrepare), overlay (read-only archive), null otherwise; missing on older sidecars.
   */
  unavailableCode?: string | null;
  locations: TrumanMapLocation[];
};

export type TrumanMapCamera = {
  shotId: string;
  cameraId: string;
  level: string | null;
  pullable: boolean | null;
  approximate: boolean | null;
  /** The seeded camera shots of this 03 shot on the board, in time order (one, or approximate sub-shots). */
  boardShotIds: string[];
  /** The 03 window on the board's time base (seconds), as seeded. */
  window: [number, number] | null;
};

/** POST trumanMapPrepare: the board version to open (`dir` is sceneProject.vue's `directory`). */
export type TrumanMapPrepared = {
  projectId: string;
  locationId: string;
  dir: string;
  generation: number;
  nodeId: string;
  created: boolean;
  stale: boolean;
  /** The project's own picture ratio (「16:9」); the board may have been switched to another one. */
  filmFormat?: string | null;
  /** Newer versions whose board files are not in this Studio. */
  missingVersions?: number[];
  approximate: string[];
  cameras: TrumanMapCamera[];
  dropped: { shotId: string; reason: string | null }[];
};

/**
 * Free: the latest version of the location's board, a new one the first time or when `newGeneration` is set, or the
 * older version `generation`.
 */
export function prepareTrumanMap(projectId: string, locationId: string, newGeneration = false, generation?: number, signal?: AbortSignal) {
  return c2dPost<TrumanMapPrepared>("trumanMapPrepare", { projectId, locationId, ...(newGeneration ? { newGeneration } : { generation }) }, signal);
}

export function getTrumanMapStatus(projectId: string, signal?: AbortSignal) {
  return c2dGet<TrumanMapStatus>("trumanMapStatus", { projectId }, signal);
}

/** Worst gap between a written-back path and what the board plays, per channel (metres, degrees, mm). */
export type TrumanMapResidual = { pos_m: number; ang_deg: number; roll_deg: number; focal_mm: number; fov_deg: number };

/** One 03 shot of GET trumanMapPull. Only `changed` rows carry a record. Times are 03 seconds. */
export type TrumanMapPullRow = {
  shotId: string;
  beatId: string | null;
  level: string | null;
  /**
   * False when 成片 plays the seeded camera, unchanged (name and front aside), over the whole 03 window, and also
   * (newer sidecars) when what the board plays there already matches 03's current camera, e.g. after a write-back:
   * the write-back sheet lists only changed rows, so such a shot is not offered again.
   */
  changed: boolean;
  /** The board was seeded with this shot (false: left out of the board). */
  seeded: boolean;
  window: [number, number];
  writable: boolean;
  /** Why this change cannot be written back (Chinese), else null. */
  blockedReason: string | null;
  /** Tick it by default: false for another camera than the seeded one and when 03's camera is newer (newer sidecars). */
  suggested?: boolean;
  /** Name of the camera that plays instead of the seeded one, else null. */
  otherCamera?: string | null;
  /** What the write-back would overwrite or show differently (Chinese). */
  warnings_zh?: string[];
  /** exact: the board's pinned shot 1:1; approx: a fitted desk path (see residual). */
  mode: "exact" | "approx" | null;
  /** The board times this shot differently (`boardWindow`); only the camera move is written back, never the timing. */
  retimed: boolean;
  boardWindow: [number, number] | null;
  keyframeCount: number;
  residual: TrumanMapResidual | null;
  withinTolerance: boolean | null;
  interpolation: DeskInterpolation | null;
  /** The desk preview of the record (free, no LLM): measured camera text and checks. */
  measuredText: string;
  measuredTextZh: string | null;
  issues: DeskIssue[];
  keyframeErrors: string[];
  /** What is not written back (shake, gimbal smoothing, …), Chinese. */
  notesZh: string[];
  /** What 成片 plays over the window (cameraId null: black). */
  program: { cameraId: string | null; cameraName: string | null; start: number; end: number }[];
  /** The body fixImpact / previsApply take for this shot. */
  record: { shotId: string; keyframes: DeskKeyframe[]; interpolation: DeskInterpolation } | null;
  /** sha256 of the shot's current desk record (a desk draft is kept only against the same record), else null. */
  basePatchSha: string | null;
};

export type TrumanMapPull = {
  projectId: string;
  locationId: string;
  /** null: the location has no board yet (`rows` is empty). */
  generation: number | null;
  nodeId: string | null;
  boardIssue: string | null;
  stale: boolean;
  worldStale: boolean;
  specStaleShots: string[];
  cameraStaleShots: string[];
  filmFormat: string | null;
  /** People moved or removed on the board: that stays on the board. null: a board seeded before this was recorded. */
  movedPeople?: { id: string; name: string; dx: number; dz: number; removed?: boolean }[] | null;
  /** Why nothing can be written back right now (Chinese), else null. */
  writeBlocked?: string | null;
  tolerance: TrumanMapResidual | null;
  rows: TrumanMapPullRow[];
  changedShots: string[];
};

/**
 * Read only and free: what the location's latest board (or its version `generation`) would write back (desk checks run
 * for changed shots).
 */
export function getTrumanMapPull(projectId: string, locationId: string, generation?: number, signal?: AbortSignal) {
  return c2dGet<TrumanMapPull>("trumanMapPull", { projectId, locationId, generation: generation === undefined ? undefined : String(generation) }, signal);
}

// ---- One status per project, shared by every story frame (and every plugin bundle: kept on window) ----

export const NO_STAGE03_ZH = "先生成 3D 预演";
const STATUS_LOADING_ZH = "正在读取场景布局板状态";
const STATUS_FAILED_ZH = "场景布局板状态读取失败，请刷新重试";

/** Sent after every status load ({projectId}). */
export const TRUMANMAP_STATUS_EVENT = "c2dTrumanMapStatus";
/** Ask every holder of the project's status to reload it ({projectId}); the stage bar sends it when a board closes. */
export const TRUMANMAP_CHANGED_EVENT = "c2dTrumanMapChanged";

export type TrumanMapStatusEntry = {
  /** The last status read; kept when a later reload fails. */
  status: TrumanMapStatus | null;
  /** Why the last reload failed (Chinese), else null. */
  error: string | null;
  loading: boolean;
};

type Slot = { status: TrumanMapStatus | null; error: string | null; asked: number; answered: number; running: Promise<void> | null };
const storeKey = Symbol.for("c2d.trumanMapStatus");

function slots(): Map<string, Slot> {
  const host = window as unknown as Record<symbol, Map<string, Slot> | undefined>;
  if (!host[storeKey]) host[storeKey] = new Map();
  return host[storeKey]!;
}

export function readTrumanMapStatus(projectId?: string | null): TrumanMapStatusEntry | null {
  const slot = projectId ? slots().get(projectId) : undefined;
  return slot ? { status: slot.status, error: slot.error, loading: slot.running !== null } : null;
}

/**
 * Reload the project's status. Calls of the same tick (every frame after one canvas sync) share one request; a call
 * made while a request is on its way gets one more request after it, so an answer is never older than the call.
 */
export function loadTrumanMapStatus(projectId: string): Promise<void> {
  const store = slots();
  let slot = store.get(projectId);
  if (!slot) store.set(projectId, slot = { status: null, error: null, asked: 0, answered: 0, running: null });
  slot.asked++;
  if (slot.running) return slot.running;
  const current = slot;
  current.running = (async () => {
    try {
      await new Promise(resolve => setTimeout(resolve, 0));
      while (current.answered < current.asked) {
        const asked = current.asked;
        try {
          current.status = await getTrumanMapStatus(projectId);
          current.error = null;
        } catch (err) {
          current.error = c2dErrorText(err, STATUS_FAILED_ZH);
        }
        current.answered = asked;
      }
    } finally {
      current.running = null;
      window.dispatchEvent(new CustomEvent(TRUMANMAP_STATUS_EVENT, { detail: { projectId } }));
    }
  })();
  return current.running;
}

export function emitC2dTrumanMapChanged(projectId: string) {
  window.dispatchEvent(new CustomEvent(TRUMANMAP_CHANGED_EVENT, { detail: { projectId } }));
}

/**
 * A story frame's 「准备调机位」 ({projectId}): the stage bar runs the free snapshot job of a Stage 03 V4 previs
 * (preparePrevisSnapshot), says how it went and reloads the canvas and this status, so the board buttons turn on.
 */
export const CAMERA_PREPARE_EVENT = "c2dPrepareCameraEdit";
export function emitC2dPrepareCameraEdit(projectId: string) {
  window.dispatchEvent(new CustomEvent(CAMERA_PREPARE_EVENT, { detail: { projectId } }));
}

/**
 * Reactive status of one project for a card. Loaded when the card mounts, reloaded when `reloadWhen` changes (a story
 * frame passes its node data, which a canvas sync replaces) and on TRUMANMAP_CHANGED_EVENT; the frames of one canvas
 * share each request.
 */
export function useTrumanMapStatus(projectId: MaybeRefOrGetter<string | null | undefined>, reloadWhen?: WatchSource) {
  const version = shallowRef(0);
  const projectOf = (ev: Event) => (ev as CustomEvent<{ projectId?: string }>).detail?.projectId;
  const onStatus = (ev: Event) => {
    if (projectOf(ev) === toValue(projectId)) version.value++;
  };
  const onChanged = (ev: Event) => {
    const pid = toValue(projectId);
    if (pid && projectOf(ev) === pid) void loadTrumanMapStatus(pid);
  };
  window.addEventListener(TRUMANMAP_STATUS_EVENT, onStatus);
  window.addEventListener(TRUMANMAP_CHANGED_EVENT, onChanged);
  onScopeDispose(() => {
    window.removeEventListener(TRUMANMAP_STATUS_EVENT, onStatus);
    window.removeEventListener(TRUMANMAP_CHANGED_EVENT, onChanged);
  });
  watch(() => toValue(projectId), (pid) => {
    if (pid) void loadTrumanMapStatus(pid);
  }, { immediate: true });
  if (reloadWhen) {
    watch(reloadWhen, () => {
      const pid = toValue(projectId);
      if (pid) void loadTrumanMapStatus(pid);
    });
  }
  return computed(() => {
    void version.value;
    return readTrumanMapStatus(toValue(projectId));
  });
}

/** The 03 location holding this shot (the storyboard card's 「调机位」 opens its board), null when none does. */
export function trumanMapLocationOfShot(entry: TrumanMapStatusEntry | null, shotId: string): TrumanMapLocation | null {
  return entry?.status?.locations.find(loc => loc.shotIds.includes(shotId)) ?? null;
}

/** One 「白模预演」 button: a 02B scene and one 03 location of it (`parts` > 1 when the scene spans several). */
export type TrumanMapEntry = {
  key: string;
  sceneId: string;
  location: TrumanMapLocation | null;
  part: number;
  parts: number;
  /** Why the button is off (Chinese): no 03 location for the scene, no board possible, status not read yet. */
  disabledReason: string | null;
  /** The board is off only until a free 「准备调机位」 runs (Stage 03 V4 previs): the button offers that instead. */
  needsPrepare: boolean;
};

/** The buttons of a story frame, in the frame's scene order and the status's location (03 time) order. */
export function trumanMapEntries(entry: TrumanMapStatusEntry | null, sceneIds: readonly string[]): TrumanMapEntry[] {
  const status = entry?.status ?? null;
  const off = status ? status.unavailableReason || NO_STAGE03_ZH : entry?.error || STATUS_LOADING_ZH;
  const needsPrepare = needsCameraPrepare(status?.unavailableCode);
  return sceneIds.flatMap((sceneId): TrumanMapEntry[] => {
    const found = status?.locations.filter(loc => loc.sceneIds.includes(sceneId)) ?? [];
    if (!found.length) return [{ key: sceneId, sceneId, location: null, part: 1, parts: 1, disabledReason: off, needsPrepare }];
    return found.map((location, i) => ({
      key: `${sceneId}:${location.locationId}`, sceneId, location, part: i + 1, parts: found.length, disabledReason: null, needsPrepare: false,
    }));
  });
}
