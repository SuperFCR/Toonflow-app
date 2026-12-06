import { beforeAll, describe, expect, test } from "bun:test";

// The helpers keep their state on `window` (node plugins bundle their own copy); a plain EventTarget stands in.
type ClientModule = typeof import("../src/c2dClient");
let client: ClientModule;

beforeAll(async () => {
  (globalThis as unknown as { window: EventTarget }).window = new EventTarget();
  client = await import("../src/c2dClient");
});

describe("run state", () => {
  test("read-only while a runner holds the lock or a Studio job is active", () => {
    const base = { held: false, readOnly: false, label: null, text: null, holder: null };
    expect(client.isC2dReadOnly(null)).toBe(false);
    expect(client.isC2dReadOnly(base)).toBe(false);
    expect(client.isC2dReadOnly({ ...base, held: true, readOnly: true })).toBe(true);
    expect(client.isC2dReadOnly({ ...base, activeJob: { jobId: "j1", status: "running" } })).toBe(true);
  });

  test("the last published state is kept per project and broadcast", () => {
    const seen: string[] = [];
    const stop = client.onC2dRunState(state => seen.push(`${state.projectId}:${state.readOnly}`));
    client.emitC2dRunState({ projectId: "p1", readOnly: true, runLock: null, run: { state: "running" } });
    client.emitC2dRunState({ projectId: "p2", readOnly: false, runLock: null, run: { state: "previs_ready" } });
    stop();
    expect(seen).toEqual(["p1:true", "p2:false"]);
    expect(client.readC2dRunState("p1")?.run?.state).toBe("running");
    expect(client.readC2dRunState("p2")?.run?.state).toBe("previs_ready");
    expect(client.readC2dRunState("p3")).toBeNull();
  });

  test("a 423 or project_running refusal counts as running", () => {
    expect(client.isProjectRunningError(new client.C2dApiError("busy", 423, null))).toBe(true);
    expect(client.isProjectRunningError(new client.C2dApiError("busy", 409, { errorCode: "project_running" }))).toBe(true);
    expect(client.isProjectRunningError(new client.C2dApiError("x", 409, { errorCode: "estimate_changed" }))).toBe(false);
  });
});

describe("routed revise request", () => {
  test("only the routed shot takes it, once", () => {
    client.setC2dPendingRevise({ projectId: "p1", callId: "C03", source: "cut_panel", routedShotId: "S05" });
    expect(client.takeC2dPendingRevise("p1", "S04")).toBeNull();
    expect(client.takeC2dPendingRevise("p2", "S05")).toBeNull();
    expect(client.takeC2dPendingRevise("p1", "S05")).toEqual({ projectId: "p1", callId: "C03", source: "cut_panel", routedShotId: "S05" });
    expect(client.takeC2dPendingRevise("p1", "S05")).toBeNull();
  });

  test("an old request expires", () => {
    client.setC2dPendingRevise({ projectId: "p1", callId: "C03", routedShotId: "S05" });
    expect(client.takeC2dPendingRevise("p1", "S05", -1)).toBeNull();
  });
});
