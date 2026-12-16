import { afterAll, expect, mock, test } from "bun:test";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { directorMime } from "../src/lib/directorStream";

class Bridge extends EventEmitter {
  pid = 1;
  stdin = new PassThrough();
  stdout = new PassThrough();
  signals: string[] = [];
  exitCode: number | null = null;
  kill(signal: string) { this.signals.push(signal); }
  close(code: number) {
    this.exitCode = code;
    this.emit("close", code);
  }
}
let bridge: Bridge;
let argv: string[];
const original = process.env.C2D_DIRECTOR_DIALOGUE;
process.env.C2D_DIRECTOR_DIALOGUE = "/not-a-real-bridge";
mock.module("node:child_process", () => ({
  spawn: (_path: string, args: string[]) => {
    argv = args;
    bridge = new Bridge();
    return bridge;
  },
}));
mock.module("@/utils", () => ({ default: { mcpControl: { assertAppRequest() {} } } }));
afterAll(() => {
  if (original === undefined) delete process.env.C2D_DIRECTOR_DIALOGUE;
  else process.env.C2D_DIRECTOR_DIALOGUE = original;
  mock.restore();
});
const { default: router } = await import("../src/routes/c2d/directorThread");

function submit(stream = true) {
  const body = { projectId: "project", text: "draft", revision: "a".repeat(24), locale: "en", focusTargets: [{ id: "a", kind: "card" }] };
  const req = Object.assign(new EventEmitter(), {
    method: "POST", url: "/", body, complete: true, socket: { destroyed: false },
    get: () => stream ? directorMime : "application/json",
  });
  const headers: Record<string, string> = {};
  const res = Object.assign(new PassThrough(), {
    set(k: string | object, v: string) { Object.assign(headers, typeof k === "string" ? { [k]: v } : k); },
    flushHeaders() {},
    json(value: unknown) { this.end(JSON.stringify(value)); },
  });
  let output = "";
  res.on("data", data => { output += data; });
  router(req as never, res as never, err => { throw err; });
  return { req, res, headers, read: () => output.trim().split("\n").map(line => JSON.parse(line)) };
}

test("stream forwards status immediately and carries focus in stdin only", () => {
  const { req, headers, read } = submit();
  expect(argv).toEqual(["project", "reply", "--stream-ndjson"]);
  const { projectId, ...payload } = req.body;
  expect(projectId).toBe(argv[0]);
  expect(JSON.parse(bridge.stdin.read().toString())).toEqual(payload);
  expect(headers["X-Accel-Buffering"]).toBe("no");
  req.emit("close");
  expect(bridge.signals).toEqual([]);
  const frame = { type: "status", phase: "thinking", text: "ready" };
  bridge.stdout.write(JSON.stringify(frame) + "\n");
  expect(read()).toEqual([frame]);
  bridge.stdout.write('{"type":"result","thread":{"enabled":true}}\n');
  bridge.close(0);
  expect(read()[1]).toEqual({ type: "result", thread: { enabled: true } });
});

test("older plain JSON is wrapped for streaming clients and kept in its envelope for old clients", () => {
  for (const stream of [true, false]) {
    const { read } = submit(stream);
    bridge.stdout.write('{"enabled":true}');
    bridge.close(0);
    if (stream) expect(read()[0]).toEqual({ type: "result", thread: { enabled: true } });
    else expect(read()[0]).toMatchObject({ code: 200, data: { enabled: true } });
  }
});

test("exit codes map to conflict or unavailable and disconnect sends one SIGTERM", () => {
  for (let code = 5; code <= 14; code++) {
    const { read } = submit();
    bridge.close(code);
    expect(read()[0]).toMatchObject({ type: "error", code, status: code <= 6 ? 409 : 503 });
  }
  const { req, res } = submit();
  req.socket.destroyed = true;
  req.emit("close");
  res.emit("close");
  expect(bridge.signals).toEqual(["SIGTERM"]);
  bridge.close(0);
});

test("a bridge still holding the lock after the grace period receives SIGKILL", async () => {
  const { res } = submit();
  res.emit("close");
  expect(bridge.signals).toEqual(["SIGTERM"]);
  await Bun.sleep(2050);
  expect(bridge.signals).toEqual(["SIGTERM", "SIGKILL"]);
  bridge.close(1);
});
