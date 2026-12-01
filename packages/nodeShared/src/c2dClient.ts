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
