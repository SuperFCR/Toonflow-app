import { watch } from "vue";
import { tabAway } from "./tabAway";

export interface C2dEventMessage {
  type?: string;
  projectId?: string | null;
  reason?: string;
  revision?: string | null;
  contentRevision?: string | null;
  summary?: unknown;
  runState?: unknown;
  job?: { title?: string; progress?: number; status?: string; error?: string; message?: string };
}

interface Listener {
  projectId?: string;
  onMessage: (message: C2dEventMessage) => void;
  /** The stream is back after a gap: what changed meanwhile was not announced. */
  onGap: () => void;
}

// One stream for the whole page, shared by the home page, the side bar and the open project. It follows the open
// project, which the sidecar then watches for changes made outside Studio.
const listeners = new Map<Listener, { connected: boolean }>();
let source: EventSource | undefined;
let address = "";
let retryTimer: ReturnType<typeof setTimeout> | undefined;

function deliver(listener: Listener, state: { connected: boolean }, message: C2dEventMessage) {
  if (message.type === "ready") {
    if (state.connected) listener.onGap();
    state.connected = true;
  } else if (!listener.projectId || !message.projectId || message.projectId === listener.projectId) {
    listener.onMessage(message);
  }
}

function connect() {
  clearTimeout(retryTimer);
  source?.close();
  source = undefined;
  if (!address) return;
  const stream = source = new EventSource(address);
  stream.onmessage = event => {
    let message: C2dEventMessage;
    try { message = JSON.parse(event.data); } catch { return; }
    for (const [listener, state] of [...listeners]) deliver(listener, state, message);
  };
  // The browser reconnects a dropped stream by itself, but not one the server refused (502 while the sidecar restarts).
  stream.onerror = () => {
    if (stream.readyState === EventSource.CLOSED && stream === source) retryTimer = setTimeout(connect, 5000);
  };
}

function follow() {
  const projectId = [...listeners.keys()].find(listener => listener.projectId)?.projectId;
  const wanted = !listeners.size || tabAway.value ? "" : `api/c2d/events${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ""}`;
  if (wanted === address) return;
  address = wanted;
  connect();
}

watch(tabAway, follow);

/** Hears every project, or only `projectId` when given. Returns the function that stops listening. */
export function listenC2dEvents(listener: Listener) {
  listeners.set(listener, { connected: source?.readyState === EventSource.OPEN });
  follow();
  return () => {
    listeners.delete(listener);
    follow();
  };
}
