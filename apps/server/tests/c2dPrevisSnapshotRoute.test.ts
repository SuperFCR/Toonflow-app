import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

// POST /api/c2d/previsSnapshot (「准备调机位」 of a Stage 03 V4 previs): checks the body, then forwards it unchanged to
// the Code2Verse sidecar's previsSnapshot (which starts the free stage03_v4_snapshot job). The sidecar is faked here.
type Forward = { path: string; options: { method?: string; body?: unknown; timeoutMs?: number } };
const forwards: Forward[] = [];
let asserted = 0;

mock.module("@/utils", () => ({
  default: {
    mcpControl: { assertAppRequest: () => void asserted++ },
    c2d: {
      forwardJson: (res: { json: (body: unknown) => unknown }, path: string, options: Forward["options"]) => {
        forwards.push({ path, options });
        return res.json({ code: 200, data: { ok: true, job: { jobId: "j1", jobType: "stage03_v4_snapshot" } }, message: "成功" });
      },
    },
  },
}));

let server: Server;
let base = "";

beforeAll(async () => {
  const express = (await import("express")).default;
  const route = (await import("../src/routes/c2d/previsSnapshot")).default;
  const app = express();
  app.use(express.json());
  app.use("/api/c2d/previsSnapshot", route);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server?.close();
});

const post = (body: unknown) => fetch(`${base}/api/c2d/previsSnapshot`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("previsSnapshot route", () => {
  test("forwards {projectId} to the sidecar's previsSnapshot as a POST", async () => {
    forwards.length = 0;
    const res = await post({ projectId: "chasing" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { job: { jobType: string } } }).data.job.jobType).toBe("stage03_v4_snapshot");
    expect(forwards).toEqual([{ path: "/api/c2d/previsSnapshot", options: { method: "POST", body: { projectId: "chasing" } } }]);
    expect(asserted).toBeGreaterThan(0);
  });

  test("a missing projectId is refused before the sidecar is asked", async () => {
    forwards.length = 0;
    const res = await post({});
    expect(res.status).toBe(400);
    expect(forwards).toEqual([]);
  });

  test("router.ts registers it (routes are registered by hand)", () => {
    const router = readFileSync(join(import.meta.dir, "..", "src", "router.ts"), "utf8");
    const name = /import (route\d+) from "\.\/routes\/c2d\/previsSnapshot";/.exec(router)?.[1];
    expect(name).toBeTruthy();
    expect(router).toContain(`app.use("/api/c2d/previsSnapshot", ${name});`);
  });
});
