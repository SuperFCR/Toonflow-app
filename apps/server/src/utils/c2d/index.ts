import { request as httpRequest } from "node:http";
import { execFile } from "node:child_process";
import { basename } from "node:path";
import { promisify } from "node:util";
import type { Request, Response } from "express";
import { error, success } from "@/lib/responseFormat";

export function buildMediaContentDisposition(rawPath?: string, forceAttachment = false): string {
  const leaf = basename((rawPath || "").replace(/\\/g, "/")).replace(/[\r\n\0"]/g, "").trim();
  const safeName = leaf && leaf !== "." && leaf !== ".." ? leaf : "media";
  const asciiFallback = safeName.replace(/[^\x20-\x7e]/g, "_").replace(/[\\;]/g, "_") || "media";
  const encoded = encodeURIComponent(safeName).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const kind = forceAttachment ? "attachment" : "inline";
  return `${kind}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function getSidecarOrigin() {
  return (process.env.C2D_SIDECAR_ORIGIN || "http://127.0.0.1:8795").replace(/\/+$/, "");
}

export async function forwardJson(
  res: Response,
  sidecarPath: string,
  options: {
    method?: "GET" | "POST";
    query?: Record<string, string | undefined>;
    body?: unknown;
    timeoutMs?: number;
  } = {},
) {
  const url = new URL(`${getSidecarOrigin()}${sidecarPath}`);
  for (const [key, val] of Object.entries(options.query ?? {})) {
    if (val !== undefined && val !== "") url.searchParams.set(key, val);
  }
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: options.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(options.timeoutMs ?? 60000),
  });
  const payload = await response.json().catch(() => null) as { code?: number; data?: unknown; message?: string } | null;
  const status = payload?.code ?? response.status;
  if (status !== 200) {
    return res.status(status >= 400 && status < 600 ? status : 500).json(error(payload?.message || "Code2Verse Sidecar 请求失败", payload?.data ?? null, status));
  }
  return res.json(success(payload?.data ?? null, payload?.message || "成功"));
}

// A busy Sidecar can keep its runner attached while the new read-only views roll out.
export async function viewerDetails(res: Response, view: "productionModels" | "scriptResults", projectId?: string) {
  res.set("Cache-Control", "no-store");
  const reader = process.env.C2D_VIEWER_QUERY;
  if (!reader) return forwardJson(res, `/api/c2d/${view}`, { query: { projectId } });

  const {
    HOME, TMPDIR, PATH, C2D_PYTHON,
    C2D_PROJECTS_ROOT, C2D_PROJECTS_DIR, C2D_VIEWER_POOL,
    C2D_STUDIO_DIRECTOR_CONFIG, C2D_IMAGE_PROVIDER, C2D_IMAGE_MODEL,
  } = process.env;
  try {
    const { stdout } = await promisify(execFile)(reader, [view, projectId ?? ""], {
      env: {
        HOME, TMPDIR, PATH, C2D_PYTHON,
        C2D_PROJECTS_ROOT, C2D_PROJECTS_DIR, C2D_VIEWER_POOL,
        C2D_STUDIO_DIRECTOR_CONFIG, C2D_IMAGE_PROVIDER, C2D_IMAGE_MODEL,
        LANG: "C.UTF-8", C2D_ALLOW_NETWORK: "0", OMP_NUM_THREADS: "1",
      },
      maxBuffer: 8 * 1024 * 1024,
      timeout: 15000,
    });
    return res.json(success(JSON.parse(stdout)));
  } catch (err) {
    const missing = (err as { code?: number }).code === 4;
    const status = missing ? 404 : 503;
    return res.status(status).json(error(missing ? "找不到项目" : "暂时无法读取制作记录，请稍后刷新。", null, status));
  }
}

const mediaPartBytes = 1024 * 1024;

export function forwardMediaStream(req: Request, res: Response, query: { projectId?: string; path?: string; v?: string; download?: string }) {
  const url = new URL(`${getSidecarOrigin()}/api/c2d/media`);
  if (query.projectId) url.searchParams.set("projectId", query.projectId);
  if (query.path) url.searchParams.set("path", query.path);
  if (query.v) url.searchParams.set("v", query.v);
  const forceAttachment = query.download === "1" || query.download === "true";

  const headers: Record<string, string> = {};
  // A player asks for the rest of the file and stops reading once it has enough, which keeps one of the browser's six
  // connections busy. It gets a part at a time instead and asks for the next one when it needs it.
  const range = req.get("range");
  const from = forceAttachment ? undefined : range?.match(/^bytes=(\d+)-$/)?.[1];
  if (range) headers.Range = from ? `bytes=${from}-${Number(from) + mediaPartBytes - 1}` : range;

  const upstream = httpRequest(url, { method: "GET", headers }, (upRes) => {
    const status = upRes.statusCode ?? 502;
    res.status(status);
    for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "cache-control", "content-disposition"]) {
      const val = upRes.headers[name];
      if (typeof val === "string") res.setHeader(name, val);
    }
    if (status >= 200 && status < 300 && (forceAttachment || !upRes.headers["content-disposition"])) {
      res.setHeader("content-disposition", buildMediaContentDisposition(query.path, forceAttachment));
    }
    upRes.pipe(res);
  });
  upstream.on("error", () => {
    if (!res.headersSent) res.status(502).json(error("Code2Verse Sidecar 媒体连接失败", null, 502));
    else res.end();
  });
  req.on("close", () => upstream.destroy());
  upstream.end();
}

export function forwardEventStream(req: Request, res: Response, projectId?: string) {
  // A page keeps one stream: it follows the open project and hears of the others too, for the project list.
  const url = new URL(`${getSidecarOrigin()}/api/c2d/events?all=1`);
  if (projectId) url.searchParams.set("projectId", projectId);

  const upstream = httpRequest(url, { method: "GET", headers: { Accept: "text/event-stream" } }, (upRes) => {
    res.status(upRes.statusCode ?? 200);
    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    upRes.on("data", (chunk) => {
      res.write(chunk);
    });
    upRes.on("end", () => res.end());
  });
  upstream.on("error", () => {
    if (!res.headersSent) res.status(502).json(error("Code2Verse Sidecar 事件流连接失败", null, 502));
    else res.end();
  });
  req.on("close", () => upstream.destroy());
  upstream.end();
}
