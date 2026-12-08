import { afterEach, beforeAll, describe, expect, test } from "bun:test";

// The status store lives on `window` (node plugins bundle their own copy); a plain EventTarget stands in, and fetch
// is replaced per test with a recorder answering like the Toonflow proxy (envelope {code, data, message}).
type TrumanMapModule = typeof import("../src/c2dTrumanMap");
type ClientModule = typeof import("../src/c2dClient");
let tm: TrumanMapModule;
let client: ClientModule;
const realFetch = globalThis.fetch;
type Call = { url: string; method: string; body: unknown; workspaceHeader: string | null };
let calls: Call[] = [];

type Envelope = { code: number; data?: unknown; message?: string };
function answerWith(reply: (call: Call) => Envelope | Promise<Envelope>) {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const call = { url: String(input), method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined, workspaceHeader: headers.get("x-toonflow-workspace") };
    calls.push(call);
    const envelope = await reply(call);
    return new Response(JSON.stringify(envelope), { status: envelope.code, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
}

const location = (id: string, sceneIds: string[], extra: Record<string, unknown> = {}) => ({
  locationId: id, sceneIds, shotIds: [], generation: null, dir: null, nodeId: null, stale: false, worldStale: false,
  specStaleShots: [], cameraStaleShots: [], editedShots: [], approximateShots: [], droppedShots: [],
  agentSessionsPresent: false, boardIssue: null, ...extra,
});

beforeAll(async () => {
  (globalThis as unknown as { window: EventTarget }).window = new EventTarget();
  tm = await import("../src/c2dTrumanMap");
  client = await import("../src/c2dClient");
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("requests", () => {
  test("prepare posts the location and sends newGeneration only when asked", async () => {
    answerWith(() => ({ code: 200, data: { dir: "/w/p1/assets/c2d_trumanmap/S01/g1", generation: 1 } }));
    const board = await tm.prepareTrumanMap("p1", "S01");
    await tm.prepareTrumanMap("p1", "S01", true);
    expect(board.generation).toBe(1);
    expect(calls.map(c => [c.url, c.method, c.workspaceHeader])).toEqual([
      ["/api/c2d/trumanMapPrepare", "POST", "1"],
      ["/api/c2d/trumanMapPrepare", "POST", "1"],
    ]);
    expect(calls[0].body).toEqual({ projectId: "p1", locationId: "S01" });
    expect(calls[1].body).toEqual({ projectId: "p1", locationId: "S01", newGeneration: true });
  });

  test("a refusal keeps the sidecar's code and Chinese message", async () => {
    answerWith(() => ({ code: 409, data: { ok: false, errorCode: "project_busy" }, message: "项目正在运行，等它结束再打开白模预演" }));
    const err = await tm.prepareTrumanMap("p1", "S01").catch(e => e);
    expect(err).toBeInstanceOf(client.C2dApiError);
    expect(err.errorCode).toBe("project_busy");
    expect(err.status).toBe(409);
  });

  test("pull is a GET of the location's write-back rows", async () => {
    const row = { shotId: "B01_S02", changed: true, writable: true, mode: "exact", record: { shotId: "B01_S02", keyframes: [], interpolation: "linear" } };
    answerWith(() => ({ code: 200, data: { projectId: "p1", locationId: "S01", generation: 1, rows: [row], changedShots: ["B01_S02"] } }));
    const pull = await tm.getTrumanMapPull("p1", "S01");
    expect(calls.map(c => [c.url, c.method, c.workspaceHeader, c.body])).toEqual([
      ["/api/c2d/trumanMapPull?projectId=p1&locationId=S01", "GET", "1", undefined],
    ]);
    expect(pull.changedShots).toEqual(["B01_S02"]);
    expect(pull.rows[0].record?.interpolation).toBe("linear");
  });

  test("the open event carries the location to the stage bar", () => {
    const seen: unknown[] = [];
    const listener = (ev: Event) => seen.push((ev as CustomEvent).detail);
    window.addEventListener("c2dOpenTrumanMap", listener);
    client.emitC2dOpenTrumanMap({ projectId: "p1", locationId: "S02", sceneId: "S02", boardIssue: null });
    window.removeEventListener("c2dOpenTrumanMap", listener);
    expect(seen).toEqual([{ projectId: "p1", locationId: "S02", sceneId: "S02", boardIssue: null }]);
  });

  test("a storyboard card's open event also names the shot", () => {
    const seen: unknown[] = [];
    const listener = (ev: Event) => seen.push((ev as CustomEvent).detail);
    window.addEventListener("c2dOpenTrumanMap", listener);
    client.emitC2dOpenTrumanMap({ projectId: "p1", locationId: "S02", sceneId: "S02", boardIssue: null, shotId: "B02_S02" });
    window.removeEventListener("c2dOpenTrumanMap", listener);
    expect(seen).toEqual([{ projectId: "p1", locationId: "S02", sceneId: "S02", boardIssue: null, shotId: "B02_S02" }]);
  });
});

describe("storyboard card", () => {
  test("the shot's 03 location comes from the status, null when no location holds it", () => {
    const status = { projectId: "p1", unavailableReason: null, locations: [
      location("S01", ["S01"], { shotIds: ["B01_S01", "B01_S02"] }), location("S02", ["S02"], { shotIds: ["B02_S01"] })] };
    const entry = { status, error: null, loading: false };
    expect(tm.trumanMapLocationOfShot(entry, "B01_S02")?.locationId).toBe("S01");
    expect(tm.trumanMapLocationOfShot(entry, "B02_S01")?.locationId).toBe("S02");
    expect(tm.trumanMapLocationOfShot(entry, "B03_S01")).toBeNull();
    expect(tm.trumanMapLocationOfShot({ status: null, error: "读取失败", loading: false }, "B01_S01")).toBeNull();
    expect(tm.trumanMapLocationOfShot(null, "B01_S01")).toBeNull();
  });
});

describe("shared status", () => {
  test("calls of one tick share one request; the answer is broadcast and read by everyone", async () => {
    answerWith(() => ({ code: 200, data: { projectId: "pa", unavailableReason: null, locations: [location("S01", ["S01"])] } }));
    const events: string[] = [];
    const listener = (ev: Event) => events.push((ev as CustomEvent).detail.projectId);
    window.addEventListener(tm.TRUMANMAP_STATUS_EVENT, listener);
    const loads = [tm.loadTrumanMapStatus("pa"), tm.loadTrumanMapStatus("pa"), tm.loadTrumanMapStatus("pa")];
    expect(tm.readTrumanMapStatus("pa")?.loading).toBe(true);
    await Promise.all(loads);
    window.removeEventListener(tm.TRUMANMAP_STATUS_EVENT, listener);
    expect(calls.map(c => c.url)).toEqual(["/api/c2d/trumanMapStatus?projectId=pa"]);
    expect(events).toEqual(["pa"]);
    const entry = tm.readTrumanMapStatus("pa");
    expect(entry?.loading).toBe(false);
    expect(entry?.status?.locations.map(l => l.locationId)).toEqual(["S01"]);
    expect(tm.readTrumanMapStatus("other")).toBeNull();
  });

  test("a call while a request is on its way gets one more request after it", async () => {
    let n = 0;
    let release!: () => void;
    const gate = new Promise<void>(resolve => (release = resolve));
    answerWith(async () => {
      await gate;
      return { code: 200, data: { projectId: "pb", unavailableReason: null, locations: [location(`L${++n}`, ["S01"])] } };
    });
    const first = tm.loadTrumanMapStatus("pb");
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(calls.length).toBe(1);
    const second = tm.loadTrumanMapStatus("pb");
    const third = tm.loadTrumanMapStatus("pb");
    release();
    await Promise.all([first, second, third]);
    expect(calls.length).toBe(2);
    expect(tm.readTrumanMapStatus("pb")?.status?.locations[0].locationId).toBe("L2");
  });

  test("a failed reload keeps the last status and records the reason", async () => {
    answerWith(() => ({ code: 200, data: { projectId: "pc", unavailableReason: null, locations: [location("S01", ["S01"])] } }));
    await tm.loadTrumanMapStatus("pc");
    answerWith(() => ({ code: 502, message: "Code2Verse Sidecar 请求失败" }));
    await tm.loadTrumanMapStatus("pc");
    const entry = tm.readTrumanMapStatus("pc");
    expect(entry?.status?.locations.length).toBe(1);
    expect(entry?.error).toBe("Code2Verse Sidecar 请求失败");
  });
});

describe("status for the cards", () => {
  test("cards mounting together share one request, reload together on a sync and on the changed event", async () => {
    const { effectScope, nextTick, shallowRef } = await import("vue");
    answerWith(call => ({ code: 200, data: { projectId: "pd", unavailableReason: null, locations: [location(`L${calls.indexOf(call) + 1}`, ["S01"])] } }));
    const settle = async () => {
      await nextTick();
      await new Promise(resolve => setTimeout(resolve, 5));
    };
    const scope = effectScope();
    const sync = shallowRef({});
    const views = scope.run(() => [1, 2, 3].map(() => tm.useTrumanMapStatus("pd", () => sync.value)))!;
    await settle();
    expect(calls.length).toBe(1);
    expect(views.map(v => v.value?.status?.locations[0].locationId)).toEqual(["L1", "L1", "L1"]);
    sync.value = {};
    await settle();
    expect(calls.length).toBe(2);
    expect(views[2].value?.status?.locations[0].locationId).toBe("L2");
    tm.emitC2dTrumanMapChanged("pd");
    tm.emitC2dTrumanMapChanged("other");
    await settle();
    expect(calls.map(c => c.url)).toEqual(Array(3).fill("/api/c2d/trumanMapStatus?projectId=pd"));
    scope.stop();
    tm.emitC2dTrumanMapChanged("pd");
    await settle();
    expect(calls.length).toBe(3);
  });
});

describe("frame buttons", () => {
  const status = (locations: ReturnType<typeof location>[], unavailableReason: string | null = null) => ({
    status: { projectId: "p1", unavailableReason, locations }, error: null, loading: false,
  });

  test("one button per scene, matched to its 03 location; a scene without one is off with 「先生成 03 预演」", () => {
    const entries = tm.trumanMapEntries(status([location("S01", ["S01"]), location("S02", ["S02"])]), ["S02", "S03"]);
    expect(entries.map(e => [e.sceneId, e.location?.locationId ?? null, e.disabledReason])).toEqual([
      ["S02", "S02", null],
      ["S03", null, "先生成 03 预演"],
    ]);
  });

  test("a scene spread over two locations gets one button per location, numbered", () => {
    const entries = tm.trumanMapEntries(status([location("hall", ["S04"]), location("yard", ["S04", "S05"])]), ["S04"]);
    expect(entries.map(e => [e.key, e.part, e.parts])).toEqual([["S04:hall", 1, 2], ["S04:yard", 2, 2]]);
  });

  test("no board possible, a failed read and a status not read yet each say why", () => {
    expect(tm.trumanMapEntries(status([], "暂不支持：当前为只读存档，无法打开场景布局板"), ["S01"])[0].disabledReason).toBe("暂不支持：当前为只读存档，无法打开场景布局板");
    expect(tm.trumanMapEntries({ status: null, error: "场景布局板状态读取失败，请刷新重试", loading: false }, ["S01"])[0].disabledReason).toBe("场景布局板状态读取失败，请刷新重试");
    expect(tm.trumanMapEntries(null, ["S01"])[0].disabledReason).toBe("正在读取场景布局板状态");
    expect(tm.trumanMapEntries(null, [])).toEqual([]);
  });
});

// A Stage 03 V4 previs without a usable snapshot: the board buttons offer 「准备调机位」 (the stage bar runs it).
describe("V4 previs: 准备调机位", () => {
  const v4 = (unavailableCode: string | null, reason: string | null) => ({
    status: { projectId: "p1", unavailableReason: reason, unavailableCode, locations: [] }, error: null, loading: false,
  });

  test("missing or stale snapshot: every scene's button needs the prepare step and says why", () => {
    const missing = tm.trumanMapEntries(v4("v4_snapshot_missing", "还没准备调机位：先点「准备调机位」（免费，不调用 AI）"), ["S01", "S02"]);
    expect(missing.map(e => [e.sceneId, e.needsPrepare, e.disabledReason])).toEqual([
      ["S01", true, "还没准备调机位：先点「准备调机位」（免费，不调用 AI）"],
      ["S02", true, "还没准备调机位：先点「准备调机位」（免费，不调用 AI）"],
    ]);
    expect(tm.trumanMapEntries(v4("v4_snapshot_stale", "03 预演在准备调机位之后又改过"), ["S01"])[0].needsPrepare).toBe(true);
  });

  test("a read-only archive, an older sidecar (no code) and a ready board do not offer it", () => {
    expect(tm.trumanMapEntries(v4("overlay", "暂不支持：当前为只读存档"), ["S01"])[0].needsPrepare).toBe(false);
    expect(tm.trumanMapEntries(v4(null, null), ["S01"])[0].needsPrepare).toBe(false);
    const ready = { status: { projectId: "p1", unavailableReason: null, unavailableCode: null, locations: [location("S01", ["S01"])] }, error: null, loading: false };
    expect(tm.trumanMapEntries(ready, ["S01"])[0]).toMatchObject({ needsPrepare: false, disabledReason: null });
  });

  test("the story frame's click goes to the stage bar as one event", () => {
    const seen: unknown[] = [];
    const listener = (ev: Event) => seen.push((ev as CustomEvent).detail);
    window.addEventListener(tm.CAMERA_PREPARE_EVENT, listener);
    tm.emitC2dPrepareCameraEdit("p1");
    window.removeEventListener(tm.CAMERA_PREPARE_EVENT, listener);
    expect(seen).toEqual([{ projectId: "p1" }]);
  });
});
