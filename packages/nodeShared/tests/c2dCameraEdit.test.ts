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
