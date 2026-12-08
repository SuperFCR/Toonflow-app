import { computed, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter, type WatchSource } from "vue";
import { c2dErrorText, c2dGet, c2dPost } from "./c2dClient";

// The free TrumanMap scene board of a 03 location (sidecar monitor/studio_sidecar/trumanmap_bridge.py). The sidecar
// seeds each version (g1, g2 …) once from 03; the stage bar hosts the editor (c2dStageBar.vue, event c2dOpenTrumanMap);
// nothing on the board flows back into 03 or 04.

/** One 03 location of GET trumanMapStatus, with its latest board (`generation` null: never opened). */
export type TrumanMapLocation = {
  locationId: string;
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
  /** Shots whose seeded c2d_<shot> camera was changed or deleted on the board. */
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
  locations: TrumanMapLocation[];
};

export type TrumanMapCamera = { shotId: string; cameraId: string; level: string | null; pullable: boolean | null; approximate: boolean | null };

/** POST trumanMapPrepare: the board version to open (`dir` is sceneProject.vue's `directory`). */
export type TrumanMapPrepared = {
  projectId: string;
  locationId: string;
  dir: string;
  generation: number;
  nodeId: string;
  created: boolean;
  stale: boolean;
  approximate: string[];
  cameras: TrumanMapCamera[];
  dropped: { shotId: string; reason: string | null }[];
};

/** Free: the latest version of the location's board, a new one the first time or when `newGeneration` is set. */
export function prepareTrumanMap(projectId: string, locationId: string, newGeneration = false, signal?: AbortSignal) {
  return c2dPost<TrumanMapPrepared>("trumanMapPrepare", newGeneration ? { projectId, locationId, newGeneration: true } : { projectId, locationId }, signal);
}

export function getTrumanMapStatus(projectId: string, signal?: AbortSignal) {
  return c2dGet<TrumanMapStatus>("trumanMapStatus", { projectId }, signal);
}

// ---- One status per project, shared by every story frame (and every plugin bundle: kept on window) ----

export const NO_STAGE03_ZH = "先生成 03 预演";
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

/** One 「白模预演」 button: a 02B scene and one 03 location of it (`parts` > 1 when the scene spans several). */
export type TrumanMapEntry = {
  key: string;
  sceneId: string;
  location: TrumanMapLocation | null;
  part: number;
  parts: number;
  /** Why the button is off (Chinese): no 03 location for the scene, no board possible, status not read yet. */
  disabledReason: string | null;
};

/** The buttons of a story frame, in the frame's scene order and the status's location (03 time) order. */
export function trumanMapEntries(entry: TrumanMapStatusEntry | null, sceneIds: readonly string[]): TrumanMapEntry[] {
  const status = entry?.status ?? null;
  const off = status ? status.unavailableReason || NO_STAGE03_ZH : entry?.error || STATUS_LOADING_ZH;
  return sceneIds.flatMap((sceneId): TrumanMapEntry[] => {
    const found = status?.locations.filter(loc => loc.sceneIds.includes(sceneId)) ?? [];
    if (!found.length) return [{ key: sceneId, sceneId, location: null, part: 1, parts: 1, disabledReason: off }];
    return found.map((location, i) => ({ key: `${sceneId}:${location.locationId}`, sceneId, location, part: i + 1, parts: found.length, disabledReason: null }));
  });
}
