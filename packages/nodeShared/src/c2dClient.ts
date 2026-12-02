export type C2dEnvelope<T> = {
  code: number;
  data: T;
  message?: string;
};

export async function c2dGet<T>(routeName: string, params?: Record<string, string | undefined>, signal?: AbortSignal): Promise<T> {
  const url = new URL(`/api/c2d/${routeName}`, window.location.origin);
  for (const [k, v] of Object.entries(params ?? {})) {
    if (v !== undefined && v !== "") url.searchParams.set(k, v);
  }
  const response = await fetch(url.pathname + url.search, {
    method: "GET",
    headers: { "x-toonflow-workspace": "1" },
    signal,
  });
  const payload = await response.json().catch(() => null) as C2dEnvelope<T> | null;
  if (!payload || payload.code !== 200) {
    throw new Error(payload?.message || `请求 /api/c2d/${routeName} 失败 (HTTP ${response.status})`);
  }
  return payload.data;
}

export async function c2dPost<T>(routeName: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/c2d/${routeName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-toonflow-workspace": "1",
    },
    body: JSON.stringify(body),
    signal,
  });
  const payload = await response.json().catch(() => null) as C2dEnvelope<T> | null;
  if (!payload || payload.code !== 200) {
    throw new Error(payload?.message || `请求 /api/c2d/${routeName} 失败 (HTTP ${response.status})`);
  }
  return payload.data;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("读取本地上传文件失败"));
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

export type C2dExecutionMode = "dry" | "live";

const C2D_MODE_STORAGE_KEY = "c2d.executionMode";

export function getC2dExecutionMode(): C2dExecutionMode {
  try {
    return window.localStorage.getItem(C2D_MODE_STORAGE_KEY) === "live" ? "live" : "dry";
  } catch {
    return "dry";
  }
}

export async function setC2dExecutionMode(mode: C2dExecutionMode): Promise<C2dExecutionMode> {
  const response = await fetch("/api/c2d/mode", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-toonflow-workspace": "1",
    },
    body: JSON.stringify({ executionMode: mode }),
  });
  const payload = await response.json().catch(() => null) as C2dEnvelope<{ executionMode?: C2dExecutionMode }> | null;
  if (!response.ok || !payload || payload.code !== 200) {
    throw new Error(payload?.message || `切换运行模式失败 (HTTP ${response.status})`);
  }
  const confirmed: C2dExecutionMode = payload.data?.executionMode === "live"
    ? "live"
    : payload.data?.executionMode === "dry"
      ? "dry"
      : mode;
  try {
    window.localStorage.setItem(C2D_MODE_STORAGE_KEY, confirmed);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent("c2dExecutionModeChange", { detail: { mode: confirmed } }));
  return confirmed;
}

export function onC2dExecutionModeChange(callback: (mode: C2dExecutionMode) => void) {
  const listener = (ev: Event) => {
    const mode = (ev as CustomEvent<{ mode?: C2dExecutionMode }>).detail?.mode;
    if (mode === "dry" || mode === "live") callback(mode);
  };
  window.addEventListener("c2dExecutionModeChange", listener);
  return () => window.removeEventListener("c2dExecutionModeChange", listener);
}
