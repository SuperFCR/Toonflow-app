import { computed, inject, onScopeDispose, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

export type C2dEnvelope<T> = {
  code: number;
  data: T;
  message?: string;
};

/** A sidecar refusal with its envelope data kept (errorCode, estimate, runLock, activeJob …). */
export class C2dApiError extends Error {
  readonly status: number;
  readonly data: unknown;
  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
  get errorCode(): string | null {
    const code = (this.data as { errorCode?: unknown } | null)?.errorCode;
    return typeof code === "string" ? code : null;
  }
}

// Plain wording for sidecar refusals whose message starts with a machine code ("model_lock_conflict: …").
const C2D_ERROR_TEXT: Record<string, string> = {
  model_lock_conflict: "这一集已经固定用一个出图模型，单张卡不能换模型",
  card_not_generatable: "这张卡现在不能生成",
  assets_busy: "素材正在生成，等它结束再改",
};

/**
 * The text to show for a failed Studio request: a machine-code prefix ("card_not_generatable: …") is replaced by
 * plain wording, and an English-only message (a raw exception) gives way to `fallback`. Display only.
 */
export function c2dErrorText(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const message = err.message.trim();
  const prefixed = /^([a-z][a-z0-9_]*):\s*([\s\S]*)$/.exec(message);
  const code = [err instanceof C2dApiError ? err.errorCode : null, prefixed?.[1]].find(c => c && C2D_ERROR_TEXT[c]);
  if (code) return C2D_ERROR_TEXT[code];
  if (/翻译服务暂不可用/.test(message)) return "修改说明要先翻成英文，但翻译服务暂时不可用；请直接用英文写";
  const text = prefixed ? prefixed[2] : message;
  return /\p{Script=Han}/u.test(text) ? text : fallback;
}

/** GET without a body, POST with one; a non-200 envelope throws C2dApiError with the sidecar's data. */
export async function c2dRequest<T>(routeName: string, init: { query?: Record<string, string | undefined>; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(init.query ?? {})) {
    if (v !== undefined && v !== "") query.set(k, v);
  }
  const search = query.toString();
  const response = await fetch(`api/c2d/${routeName}${search ? `?${search}` : ""}`, {
    method: init.body === undefined ? "GET" : "POST",
    headers: init.body === undefined
      ? { "x-code2verse-workspace": "1" }
      : { "Content-Type": "application/json", "x-code2verse-workspace": "1" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  const payload = await response.json().catch(() => null) as C2dEnvelope<T> | null;
  if (!payload || payload.code !== 200) {
    // The message is shown to the user, so it names no route; the HTTP status stays on the error (`status`).
    throw new C2dApiError(payload?.message || `Studio 后端没有正常响应，请稍后重试（HTTP ${response.status}）`, payload?.code ?? response.status, payload?.data ?? null);
  }
  return payload.data;
}

export function c2dGet<T>(routeName: string, params?: Record<string, string | undefined>, signal?: AbortSignal): Promise<T> {
  return c2dRequest<T>(routeName, { query: params, signal });
}

export function c2dPost<T>(routeName: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  return c2dRequest<T>(routeName, { body, signal });
}

export function toRelativeApiUrl(url: string | null | undefined): string | null {
  return typeof url === "string" && url ? url.replace(/^\/(?=api\/)/, "") : null;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("读不了这个文件，请换一个文件再试"));
    reader.readAsDataURL(file);
  });
}

export function emitC2dRefresh(projectId?: string) {
  window.dispatchEvent(new CustomEvent("c2dRefresh", { detail: { projectId } }));
}

export function onC2dRefresh(callback: (projectId?: string) => void) {
  const listener = (ev: Event) => {
    const detail = (ev as CustomEvent<{ projectId?: string }>).detail;
    callback(detail?.projectId);
  };
  window.addEventListener("c2dRefresh", listener);
  return () => window.removeEventListener("c2dRefresh", listener);
}

// ---- D7: one rule, the project is read-only while it runs (graph.project.run / runLock) ----

export type C2dRunLockHolder = { entry?: string; pid?: number; host?: string; user?: string; command?: string; started_at?: string; state?: string };
/** A queued or running Studio job of the project (the sidecar adds it to runLock). */
export type C2dActiveJob = { jobId?: string; jobType?: string; title?: string; status?: string; progress?: number; message?: string };
export type C2dRunLock = {
  held: boolean;
  readOnly: boolean;
  label: string | null;
  text: string | null;
  ownedByStudio?: boolean;
  startedBy?: "studio" | "cli" | null;
  source_zh?: string | null;
  /** True only for a run the Studio started as its own process; runStop answers 403 not_studio_run otherwise. */
  stoppable?: boolean;
  jobId?: string | null;
  holder: C2dRunLockHolder | null;
  activeJob?: C2dActiveJob | null;
};
export type C2dRunStateName = "idle" | "running" | "previs_ready" | "done" | "stopped" | "failed";
export type C2dRunTarget = "full" | "previs" | "continue";
/** graph.project.run */
export type C2dRunInfo = {
  state: C2dRunStateName;
  target?: C2dRunTarget | null;
  startedBy?: "studio" | "cli" | null;
  stage?: string | null;
  stage_zh?: string | null;
  lastEvent_zh?: string | null;
  /** The latest failed stage or check nothing has passed since, in plain words; null when there is none. */
  lastError_zh?: string | null;
  /** Only while a command-line run holds the project: its command, for a copy button (never shown as text). */
  command?: string | null;
  startedAt?: string | null;
  jobId?: string | null;
  stoppedReason_zh?: string | null;
};
/** graph.project.spend */
export type C2dSpend = { knownUsd: number; unknownCount: number; subscriptionCount: number; label_zh?: string };
export type C2dRunState = {
  projectId: string;
  readOnly: boolean;
  runLock: C2dRunLock | null;
  run: C2dRunInfo | null;
};

export const c2dReadOnlyTip = "运行中 · 只读，停下后可以改";

/** Running = a live run-lock holder (any runner) or a queued/running Studio job of the project. */
export function isC2dReadOnly(lock: C2dRunLock | null | undefined): boolean {
  return Boolean(lock?.readOnly || lock?.activeJob);
}

// Node plugins bundle their own copy of this file, so the last state lives on window, keyed by project.
const runStateKey = Symbol.for("c2d.runState");
type RunStateStore = Map<string, C2dRunState>;

function runStateStore(): RunStateStore {
  const host = window as unknown as Record<symbol, RunStateStore | undefined>;
  if (!host[runStateKey]) host[runStateKey] = new Map();
  return host[runStateKey]!;
}

/** The stage bar publishes what it reads from graph.project and the jobs poll; every card follows it. */
export function emitC2dRunState(state: C2dRunState) {
  runStateStore().set(state.projectId, state);
  window.dispatchEvent(new CustomEvent("c2dRunState", { detail: state }));
}

export function readC2dRunState(projectId?: string | null): C2dRunState | null {
  return projectId ? runStateStore().get(projectId) ?? null : null;
}

export function onC2dRunState(callback: (state: C2dRunState) => void) {
  const listener = (ev: Event) => {
    const detail = (ev as CustomEvent<C2dRunState>).detail;
    if (detail?.projectId) callback(detail);
  };
  window.addEventListener("c2dRunState", listener);
  return () => window.removeEventListener("c2dRunState", listener);
}

/** Reactive run state of one project for a card: `readOnly` greys every write button. */
export function useC2dRunState(projectId: MaybeRefOrGetter<string | null | undefined>) {
  const latest = shallowRef<C2dRunState | null>(readC2dRunState(toValue(projectId)));
  const stop = onC2dRunState((next) => {
    if (next.projectId === toValue(projectId)) latest.value = next;
  });
  onScopeDispose(stop);
  const state = computed(() => {
    const pid = toValue(projectId);
    return latest.value?.projectId === pid ? latest.value : readC2dRunState(pid);
  });
  return {
    state,
    readOnly: computed(() => Boolean(state.value?.readOnly)),
    run: computed(() => state.value?.run ?? null),
    runLock: computed(() => state.value?.runLock ?? null),
  };
}

/** A sidecar refusal because the project is running (423 project_running); not one short save meeting another. */
export function isProjectRunningError(err: unknown) {
  return err instanceof C2dApiError && err.errorCode !== "project_busy" && (err.status === 423 || err.errorCode === "project_running");
}

// ---- D7 window events between the stage bar and the cards ----

export type C2dOpenRunDialogDetail = {
  projectId?: string;
  /** "continue" = 开始出片 after a previs; otherwise the dialog shows both ways to run. */
  target?: C2dRunTarget;
  /** "upstream_01" = re-run from 01 (the script card after saving the script). */
  fromStage?: "upstream_01";
};

export function emitC2dOpenRunDialog(detail: C2dOpenRunDialogDetail) {
  window.dispatchEvent(new CustomEvent("c2dOpenRunDialog", { detail }));
}

/**
 * 「白模预演」 on a story frame: the 「3D 预演」 tab opens the free TrumanMap board of this 03 location (c2dTrumanMap.ts).
 * A storyboard card's 「调机位」 also sends `shotId`: the board opens on that 03 shot (its camera shot selected, the
 * timeline and viewfinder open, the playhead at its start). Closing it offers the same write-back sheet.
 */
export type C2dOpenTrumanMapDetail = {
  projectId: string;
  locationId: string;
  /** The 03 shot to open the board on (storyboard card). */
  shotId?: string;
};

export function emitC2dOpenTrumanMap(detail: C2dOpenTrumanMapDetail) {
  window.dispatchEvent(new CustomEvent("c2dOpenTrumanMap", { detail }));
}

/** The repair dialog of one segment. The stage bar shows it, so it opens from any tab and any card, on the canvas or not. */
export type C2dOpenReviseDetail = {
  projectId: string;
  callId: string;
  /** The shot the user was looking at; else the segment's first one. */
  shotId?: string;
  source?: "cut_panel" | "fix_segment";
  /** records: the list of earlier repairs. */
  startAt?: "ask" | "records";
};

export function emitC2dOpenRevise(detail: C2dOpenReviseDetail) {
  window.dispatchEvent(new CustomEvent("c2dOpenRevise", { detail }));
}

/**
 * 「3D 运镜台」 for one 03 shot (a storyboard card, or the write-back sheet after the board saved its path as a desk
 * draft): the right pane's 「3D 预演」 tab switches to the shot's desk, which restores the draft.
 */
export type C2dOpenCameraDeskDetail = { projectId: string; shotId: string };

export function emitC2dOpenCameraDesk(detail: C2dOpenCameraDeskDetail) {
  window.dispatchEvent(new CustomEvent("c2dOpenCameraDesk", { detail }));
}

/** 「▶ 播放本场」 on a story frame: the 「成片与剪辑」 tab plays the film over this scene's seconds and stops at the end. */
export type C2dPlayFilmRangeDetail = { projectId: string; startSec: number; endSec: number; label?: string };

export function emitC2dPlayFilmRange(detail: C2dPlayFilmRangeDetail) {
  window.dispatchEvent(new CustomEvent("c2dPlayFilmRange", { detail }));
}

/**
 * The story canvas (c2dCanvas.json) provides this under the string key "c2dCanvasNav" (a Symbol would differ per
 * plugin bundle). `jumpTo` pans to a card at a readable zoom and offers 「↩ 返回刚才位置」; with `spotlight` it also
 * lights the card's upstream (blue) and downstream (amber) lines. False when the card is not on the canvas (e.g. in a
 * collapsed group or section: dispatch `c2dLocateTarget` so the stage bar opens it first). Null on any other canvas.
 */
export type C2dCanvasNav = {
  jumpTo: (nodeId: string, options?: { spotlight?: boolean }) => boolean;
};

export function useC2dCanvasNav(): C2dCanvasNav | null {
  return inject<C2dCanvasNav | null>("c2dCanvasNav", null);
}

type C2dPeerCard = "cutPanel" | "rollout";
type C2dPeerDetail = { projectId: string; callId: string };
const peerEvents = { cutPanel: "c2dOpenCutPanel", rollout: "c2dOpenRollout" } as const;
// Every plugin bundles its own copy of this module: a request that waits for its card lives on the window.
type PeerWindow = Window & { c2dWaitingPeer?: { kind: C2dPeerCard; detail: C2dPeerDetail; until: number } };

/**
 * Ask the owner of the cut panel / the rollout card (another plugin) to open it for this segment. A card that is not
 * on the canvas yet (its plugin is loading, its section just opened) opens it when it gets there, within half a
 * minute; the answer is whether it opened at once.
 */
export function emitC2dOpenPeerCard(kind: C2dPeerCard, detail: C2dPeerDetail) {
  const host = window as PeerWindow;
  host.c2dWaitingPeer = { kind, detail, until: Date.now() + 30_000 };
  window.dispatchEvent(new CustomEvent(peerEvents[kind], { detail }));
  return !host.c2dWaitingPeer;
}

/** The card's side: `open` answers whether the request was for this card. Call once it is mounted; returns the stop. */
export function onC2dOpenPeerCard(kind: C2dPeerCard, open: (detail: C2dPeerDetail) => boolean) {
  const host = window as PeerWindow;
  const take = () => {
    const waiting = host.c2dWaitingPeer;
    if (waiting?.kind === kind && Date.now() < waiting.until && open(waiting.detail)) delete host.c2dWaitingPeer;
  };
  window.addEventListener(peerEvents[kind], take);
  take();
  return () => window.removeEventListener(peerEvents[kind], take);
}
