// While the Studio's 白模预演 (TrumanMap) board is open, the page answers the editor's model calls itself, before they
// leave the browser: its AI chat (/api/singleAgent/*; the server also refuses it for Studio folders) and its context
// compaction, which posts to /api/ai/generate without a folder the server could check; /api/ai/media/generate too.
// TrumanMap and nodeScaffold's nodeAi send all of these with window.fetch (no axios, no XMLHttpRequest).

export const AI_OFF_ZH = "Studio 里的白模预演不调用模型：AI 对话和上下文压缩已关闭";

type FetchHost = {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  location?: { href: string };
};

/** True for a model call the fence answers: any method, any origin, path case and a trailing slash ignored. */
export function isFencedAiRequest(input: RequestInfo | URL, base = "http://localhost/"): boolean {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let path: string;
  try {
    path = new URL(raw, base).pathname.toLowerCase().replace(/\/+$/, "");
  } catch {
    return false;
  }
  return path === "/api/ai/generate" || path === "/api/ai/media/generate" || path === "/api/singleagent" || path.startsWith("/api/singleagent/");
}

/**
 * Put the fence on `host.fetch`: a fenced call gets a 403 answer in Toonflow's envelope ({code, data, message}), so the
 * editor shows AI_OFF_ZH; every other call goes through. The returned function lifts it (a second call does nothing);
 * if someone wrapped fetch after us, our wrapper is left in place but lets everything through.
 */
export function installAiFence(host: FetchHost): () => void {
  const original = host.fetch;
  let on = true;
  const fenced = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (on && isFencedAiRequest(input, host.location?.href)) {
      return Promise.resolve(new Response(JSON.stringify({ code: 403, data: null, message: AI_OFF_ZH }), {
        status: 403,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      }));
    }
    return original.call(host, input, init);
  };
  host.fetch = fenced;
  return () => {
    on = false;
    if (host.fetch === fenced) host.fetch = original;
  };
}
