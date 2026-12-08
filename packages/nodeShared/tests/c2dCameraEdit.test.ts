import { afterEach, beforeAll, describe, expect, test } from "bun:test";

// applyDeskPath (the desk's apply, shared with the stage bar's write-back sheet) against a fetch recorder answering
// like the Toonflow proxy (envelope {code, data, message}), and the desk draft kept in localStorage.
type CameraEditModule = typeof import("../src/c2dCameraEdit");
let ce: CameraEditModule;
const realFetch = globalThis.fetch;
type Call = { url: string; method: string; body: Record<string, unknown> | undefined };
let calls: Call[] = [];
type Envelope = { code: number; data?: unknown; message?: string };

function answerWith(reply: (call: Call) => Envelope) {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const envelope = reply(call);
    return new Response(JSON.stringify(envelope), { status: envelope.code, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
}

const PATH = { keyframes: [{ t: 6.2, position: [1, 1.6, 6] as [number, number, number], target: [1, 0.9, 0] as [number, number, number], fov: 22.9, roll: 0 }], interpolation: "monotone_cubic" as const };

function impact(token: string, marked: string[] = []) {
  return {
    impact: { calls: [{ call_id: "C01", action: "rerender_previs" }, ...marked.map(id => ({ call_id: id, action: "mark_condition_changed" }))] },
    previsPlan: null, impactToken: token, patchFileSha: `sha_${token}`,
  };
}

function job(status: string, result: unknown, message = "") {
  return { jobs: [{ jobId: "j1", projectId: "p1", jobType: "stage03_previs_apply", targetId: "p1", title: "", status, progress: 100, message, result, error: null, createdAt: 0, updatedAt: 0 }] };
}

const okResult = { ok: true, stage: "apply", apply: { affected_calls: ["C01"], llm_calls: 0 }, message: "白模已重做（免费，没有调用大模型）" };
const routes = (call: Call) => call.url.split("?")[0]!.replace("/api/c2d/", "");

beforeAll(async () => {
  const store = new Map<string, string>();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  };
  ce = await import("../src/c2dCameraEdit");
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("applyDeskPath", () => {
  test("estimates, applies with that estimate's token and waits for the job", async () => {
    answerWith(call => ({
      fixImpact: { code: 200, data: impact("t1") },
      previsApply: { code: 200, data: { ok: true, job: { jobId: "j1" } } },
      jobs: { code: 200, data: job("succeeded", okResult, "正在按新机位重做") },
    } as Record<string, Envelope>)[routes(call)]!);
    const progress: string[] = [];
    let asked = 0;
    const outcome = await ce.applyDeskPath("p1", "B01_S02", "save", PATH, {
      onProgress: text => progress.push(text), confirmMarked: async () => { asked++; return true; }, intervalMs: 1,
    });
    expect(outcome).toEqual({ status: "applied", ok: true, result: okResult as never, code: null, message: okResult.message });
    expect(asked).toBe(0);
    expect(progress).toEqual(["正在估算影响…", "正在应用新机位并更新预演…", "正在按新机位重做"]);
    expect(calls.map(c => [routes(c), c.method])).toEqual([["fixImpact", "POST"], ["previsApply", "POST"], ["jobs", "GET"]]);
    expect(calls[0]!.body).toEqual({ projectId: "p1", shotId: "B01_S02", mode: "previs", ...PATH });
    expect(calls[1]!.body).toEqual({ projectId: "p1", shotId: "B01_S02", action: "save", ...PATH, patchFileSha: "sha_t1", impactToken: "t1" });
  });

  test("one impact_changed is estimated again; a second one is thrown", async () => {
    let estimates = 0;
    let applies = 0;
    answerWith((call) => {
      if (routes(call) === "fixImpact") return { code: 200, data: impact(`t${++estimates}`) };
      if (routes(call) === "previsApply") {
        return ++applies === 1 || call.body?.impactToken === "t9"
          ? { code: 409, data: { ok: false, errorCode: "impact_changed" }, message: "影响范围在你确认之后变了，请重新查看后再确认" }
          : { code: 200, data: { ok: true, job: { jobId: "j1" } } };
      }
      return { code: 200, data: job("succeeded", okResult) };
    });
    let told = 0;
    const outcome = await ce.applyDeskPath("p1", "B01_S02", "save", PATH, { onImpactChanged: () => told++, intervalMs: 1 });
    expect(outcome.status).toBe("applied");
    expect(told).toBe(1);
    expect(calls.filter(c => routes(c) === "previsApply").map(c => c.body?.impactToken)).toEqual(["t1", "t2"]);

    answerWith(call => routes(call) === "fixImpact"
      ? { code: 200, data: impact("t9") }
      : { code: 409, data: { ok: false, errorCode: "impact_changed" }, message: "影响范围在你确认之后变了，请重新查看后再确认" });
    const err = await ce.applyDeskPath("p1", "B01_S02", "save", PATH, { intervalMs: 1 }).catch(e => e);
    expect(err).toBeInstanceOf(ce.C2dApiError);
    expect(err.errorCode).toBe("impact_changed");
    expect(calls.filter(c => routes(c) === "previsApply").length).toBe(2);
  });

  test("declining the marked segments applies nothing", async () => {
    answerWith(() => ({ code: 200, data: impact("t1", ["C02"]) }));
    let seen: string[] = [];
    const outcome = await ce.applyDeskPath("p1", "B01_S02", "save", PATH, { confirmMarked: async ids => { seen = ids; return false; } });
    expect(outcome).toEqual({ status: "declined" });
    expect(seen).toEqual(["C02"]);
    expect(calls.map(routes)).toEqual(["fixImpact"]);
  });

  test("a busy project is refused with the sidecar's message; a failed job throws; render_failed is not ok", async () => {
    const busy = "项目上还有任务运行中：重拍第 1 段。等它结束后再试。";
    answerWith(call => routes(call) === "fixImpact"
      ? { code: 200, data: impact("t1") }
      : { code: 409, data: { ok: false, errorCode: "project_busy" }, message: busy });
    const err = await ce.applyDeskPath("p1", "B01_S02", "save", PATH).catch(e => e);
    expect([err.message, err.errorCode]).toEqual([busy, "project_busy"]);

    const failed = { ok: false, stage: "apply", apply: { error_code: "patch_changed" }, message: "机位在你打开之后被别处改过，请刷新后重试", errorCode: "patch_changed" };
    answerWith(call => ({
      fixImpact: { code: 200, data: impact("t1") },
      previsApply: { code: 200, data: { ok: true, job: { jobId: "j1" } } },
      jobs: { code: 200, data: job("succeeded", failed) },
    } as Record<string, Envelope>)[routes(call)]!);
    expect((await ce.applyDeskPath("p1", "B01_S02", "save", PATH, { intervalMs: 1 }).catch(e => e)).message).toBe(failed.message);

    const render = { ok: false, stage: "apply", apply: null, message: "机位已保存，但白模画面没录成，可以重试", errorCode: "render_failed" };
    answerWith(call => ({
      fixImpact: { code: 200, data: impact("t1") },
      previsApply: { code: 200, data: { ok: true, job: { jobId: "j1" } } },
      jobs: { code: 200, data: job("succeeded", render) },
    } as Record<string, Envelope>)[routes(call)]!);
    expect(await ce.applyDeskPath("p1", "B01_S02", "clear", null, { intervalMs: 1 })).toEqual({
      status: "applied", ok: false, result: render as never, code: "render_failed", message: render.message,
    });
    expect(calls[0]!.body).toEqual({ projectId: "p1", shotId: "B01_S02", mode: "previs", clear: true });
  });
});

describe("desk draft", () => {
  test("saved for a shot against its record, read back, cleared", () => {
    ce.saveDeskDraft("p1", "B01_S02", { ...PATH, basePatchSha: "rec1" });
    const draft = ce.loadDeskDraft("p1", "B01_S02");
    expect([draft?.basePatchSha, draft?.keyframes, draft?.interpolation]).toEqual(["rec1", PATH.keyframes, PATH.interpolation]);
    expect(ce.deskDraftKey("p1", "B01_S02")).toBe("c2dDesk:p1:B01_S02");
    ce.clearDeskDraft("p1", "B01_S02");
    expect(ce.loadDeskDraft("p1", "B01_S02")).toBeNull();
  });
});

// 「准备调机位」 of a Stage 03 V4 previs: POST previsSnapshot starts the free job stage03_v4_snapshot; the card and the
// stage bar wait for it with waitC2dJob and show the sidecar's message.
describe("preparePrevisSnapshot", () => {
  const snapJob = (status: string, result: unknown, jobId = "s1") => ({
    jobId, projectId: "p1", jobType: "stage03_v4_snapshot", targetId: "p1", title: "准备调机位", status, progress: 100, message: "", result, error: null, createdAt: 0, updatedAt: 0,
  });
  const ready = {
    ok: true, stage: "snapshot", errorCode: null, exitCode: 0, message: "已准备好调机位（免费，没有调用 AI）：2/3 个镜头可以调",
    snapshot: { ok: true, code: null, shots: 3, editable_shots: ["B01_S01", "B01_S02"], mismatched_shots: { B01_S03: "rows differ" } },
  };

  test("starts the job, waits for it and returns the sidecar's message", async () => {
    let polls = 0;
    answerWith(call => {
      if (routes(call) === "previsSnapshot") return { code: 200, data: { ok: true, job: snapJob("queued", null) } };
      // The first jobs read looks for a running snapshot job (none), the next ones follow the started job.
      polls++;
      return { code: 200, data: { jobs: polls === 1 ? [] : [snapJob(polls < 3 ? "running" : "succeeded", polls < 3 ? null : ready)] } };
    });
    const outcome = await ce.preparePrevisSnapshot("p1", { intervalMs: 1 });
    expect(outcome).toEqual({ editable: 2, shots: 3, message: ready.message });
    const posts = calls.filter(call => call.method === "POST");
    expect(posts.map(call => [routes(call), call.body])).toEqual([["previsSnapshot", { projectId: "p1" }]]);
  });

  test("a snapshot job already running is followed, not started again", async () => {
    answerWith(() => ({ code: 200, data: { jobs: [snapJob(calls.length > 2 ? "succeeded" : "running", calls.length > 2 ? ready : null, "s9")] } }));
    expect((await ce.preparePrevisSnapshot("p1", { intervalMs: 1 })).editable).toBe(2);
    expect(calls.every(call => call.method === "GET" && routes(call) === "jobs")).toBe(true);
  });

  test("a job that could not prepare and a refused start throw with the sidecar's message", async () => {
    const unavailable = { ok: false, stage: "snapshot", errorCode: "snapshot_unavailable", exitCode: 16, snapshot: { ok: false, code: "snapshot_unavailable" },
      message: "没法免费准备调机位：03 预演的缓存不完整，要重新出一次预演（会调用 AI）后才能调机位" };
    let polls = 0;
    answerWith(call => routes(call) === "previsSnapshot"
      ? { code: 200, data: { ok: true, job: snapJob("queued", null) } }
      : { code: 200, data: { jobs: ++polls === 1 ? [] : [snapJob("succeeded", unavailable)] } });
    expect((await ce.preparePrevisSnapshot("p1", { intervalMs: 1 }).catch(e => e)).message).toBe(unavailable.message);

    const busy = "03 预演正被别的任务改动，请稍后重试";
    answerWith(call => routes(call) === "previsSnapshot"
      ? { code: 409, data: { ok: false, errorCode: "stage03_busy" }, message: busy }
      : { code: 200, data: { jobs: [] } });
    const err = await ce.preparePrevisSnapshot("p1", { intervalMs: 1 }).catch(e => e);
    expect([err.message, err.errorCode]).toEqual([busy, "stage03_busy"]);
  });
});

describe("V4 apply refusals", () => {
  test("every V4 code has a plain Chinese label; unknown codes fall back", () => {
    expect(ce.previsApplyErrorLabel("v4_replan")).toBe("V4 预演项目暂不支持单镜重排，请改用调机位或重跑 03");
    expect(ce.previsApplyErrorLabel("fov_out_of_range")).toBe("视角超出 03 支持的范围");
    for (const code of ["v4_snapshot_missing", "v4_snapshot_stale", "snapshot_mismatch", "camera_gate_failed", "v4_oner_span"]) {
      expect(ce.previsApplyErrorLabels[code]).toMatch(/[一-鿿]/);
    }
    expect(ce.previsApplyErrorLabel("something_new")).toBe("更新预演失败");
  });

  test("camera_gate_failed shows the sidecar's message, which names the failed check", async () => {
    const gate = { ok: false, stage: "apply", errorCode: "camera_gate_failed", apply: { error_code: "camera_gate_failed" },
      message: "新机位没通过 03 预演的硬检查（镜头穿墙：B01_S02），没有写入任何文件" };
    answerWith(call => ({
      fixImpact: { code: 200, data: impact("t1") },
      previsApply: { code: 200, data: { ok: true, job: { jobId: "j1" } } },
      jobs: { code: 200, data: job("succeeded", gate) },
    } as Record<string, Envelope>)[routes(call)]!);
    expect((await ce.applyDeskPath("p1", "B01_S02", "save", PATH, { intervalMs: 1 }).catch(e => e)).message).toBe(gate.message);
  });
});
