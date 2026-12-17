import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import express from "express";
import { buildMediaContentDisposition, forwardMediaStream } from "../src/utils/c2d";
import { assertOptionalAppOrigin } from "../src/utils/mcp/control";

let sidecar: Server;
let appServer: Server;
let base = "";
let prevSidecarOrigin: string | undefined;

beforeAll(async () => {
  sidecar = createServer((_req, res) => {
    res.writeHead(200, {
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
    });
    res.end("FAKE_MP4_BYTES");
  });
  sidecar.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => sidecar.once("listening", () => resolve()));
  const sidecarPort = (sidecar.address() as AddressInfo).port;
  prevSidecarOrigin = process.env.C2D_SIDECAR_ORIGIN;
  process.env.C2D_SIDECAR_ORIGIN = `http://127.0.0.1:${sidecarPort}`;

  const app = express();
  app.get("/api/c2d/media", (req, res) => {
    assertOptionalAppOrigin(req);
    forwardMediaStream(req, res, {
      projectId: typeof req.query.projectId === "string" ? req.query.projectId : undefined,
      path: typeof req.query.path === "string" ? req.query.path : undefined,
      v: typeof req.query.v === "string" ? req.query.v : undefined,
      download: typeof req.query.download === "string" ? req.query.download : undefined,
    });
  });
  app.use((err: { status?: number; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = err?.status || 500;
    res.status(status).json({ code: status, data: null, message: err?.message || "error" });
  });
  appServer = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => appServer.once("listening", () => resolve()));
  base = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
});

afterAll(() => {
  appServer?.close();
  sidecar?.close();
  if (prevSidecarOrigin === undefined) delete process.env.C2D_SIDECAR_ORIGIN;
  else process.env.C2D_SIDECAR_ORIGIN = prevSidecarOrigin;
});

describe("c2d media download", () => {
  test("media route uses assertOptionalAppOrigin and forwards download param", () => {
    const src = readFileSync(join(import.meta.dir, "..", "src", "routes", "c2d", "media.ts"), "utf8");
    expect(src).toContain("assertOptionalAppOrigin(req)");
    expect(src).not.toContain("getAppOrigin(req)");
    expect(src).toContain("forwardMediaStream");
    expect(src).toContain("download");
  });

  test("buildMediaContentDisposition extracts clean inline and attachment filenames", () => {
    expect(buildMediaContentDisposition("artifacts/videos/B02_S01.mp4")).toBe(
      'inline; filename="B02_S01.mp4"; filename*=UTF-8\'\'B02_S01.mp4',
    );
    expect(buildMediaContentDisposition("artifacts/final/雨夜追缉.mp4", true)).toContain("attachment;");
    expect(buildMediaContentDisposition("artifacts/final/雨夜追缉.mp4", true)).toContain(
      `filename*=UTF-8''${encodeURIComponent("雨夜追缉.mp4")}`,
    );
    expect(buildMediaContentDisposition("")).toBe('inline; filename="media"; filename*=UTF-8\'\'media');
  });

  test("allows native browser download without Origin or Referer and sets real filename", async () => {
    const res = await fetch(`${base}/api/c2d/media?projectId=chasing&path=artifacts/videos/B02_S01.mp4`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(res.headers.get("content-disposition")).toBe(
      'inline; filename="B02_S01.mp4"; filename*=UTF-8\'\'B02_S01.mp4',
    );
    expect(await res.text()).toBe("FAKE_MP4_BYTES");
  });

  test("sets attachment Content-Disposition when download=1", async () => {
    const res = await fetch(`${base}/api/c2d/media?projectId=chasing&path=videos/final.mp4&download=1`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="final.mp4"; filename*=UTF-8\'\'final.mp4',
    );
  });

  test("still blocks cross-origin Origin, Referer, and Sec-Fetch-Site: cross-site", async () => {
    const byOrigin = await fetch(`${base}/api/c2d/media?projectId=chasing&path=videos/a.mp4`, {
      headers: { Origin: "https://evil.example" },
    });
    expect(byOrigin.status).toBe(403);

    const byReferer = await fetch(`${base}/api/c2d/media?projectId=chasing&path=videos/a.mp4`, {
      headers: { Referer: "https://evil.example/steal" },
    });
    expect(byReferer.status).toBe(403);

    const byFetchSite = await fetch(`${base}/api/c2d/media?projectId=chasing&path=videos/a.mp4`, {
      headers: { "Sec-Fetch-Site": "cross-site" },
    });
    expect(byFetchSite.status).toBe(403);
  });

  test("accepts matching same-origin Referer", async () => {
    const res = await fetch(`${base}/api/c2d/media?projectId=chasing&path=videos/ok.mp4`, {
      headers: { Referer: `${base}/studio/` },
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("FAKE_MP4_BYTES");
  });
});
