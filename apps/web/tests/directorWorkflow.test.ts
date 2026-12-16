import { expect, test } from "bun:test";
import { setLocale } from "@code2verse/i18n/vue";
import type { C2dEstimateResponse } from "@code2verse/node-shared/c2dCost";
import { previewQuotes, retryImages } from "../src/components/agent/conversation/retryImages";
import { progressReply } from "../src/components/agent/conversation/progressReply";
import { eventOffsets, summaryLoader } from "../src/stores/runActivity";
import { directorFocus } from "../src/stores/directorFocus";

const cards = Array.from({ length: 8 }, (_, i) => ({ id: String(i), title: "image " + i, model: "model" }));
function price(token: string, max: number | null = 1, unknown = 1): C2dEstimateResponse {
  return { estimateToken: token, estimate: { kind: "cardOp", costClass: "paid",
    total: { min_usd: 0, max_usd: max, unknown_parts: unknown } } };
}

test("quotes preserve card order, use at most three workers, and stop scheduling on abort", async () => {
  let busy = 0, peak = 0;
  const abort = new AbortController();
  const quotes = await previewQuotes(cards, async card => {
    peak = Math.max(peak, ++busy);
    await Bun.sleep(card.id === "0" ? 8 : 1);
    busy--;
    return price(card.id);
  }, abort.signal);
  expect(peak).toBe(3);
  expect(quotes.map(q => q.estimateToken)).toEqual(cards.map(c => c.id));
  let calls = 0;
  const pending = previewQuotes(cards, async card => { calls++; return price(card.id); }, abort.signal);
  abort.abort();
  await expect(pending).rejects.toThrow();
  expect(calls).toBe(3);
});

test("each serial write uses a fresh token after the previous write, even after a rejected image", async () => {
  const progress = { done: 0, failedCards: [] as string[] };
  const order: string[] = [];
  await retryImages(cards, cards.map(c => price("old" + c.id)), {
    changed: "changed", progress,
    async prepare(card, index) {
      expect(order.length).toBe(index);
      return price("fresh" + card.id, index ? 0.5 : 1 + 1e-7, 0);
    },
    async generate(card, token) {
      await Promise.resolve();
      order.push(token);
      return { ok: card.id !== "0", circuitBroken: card.id === "2", card: { status: card.id === "4" ? "failed" : "ready" } };
    },
  });
  expect(order).toEqual(cards.map(c => "fresh" + c.id));
  expect(progress).toEqual({ done: 5, failedCards: ["image 0", "image 2", "image 4"] });
});

test("higher ceilings, missing prices, and additional unknown costs stop before the write", async () => {
  let writes = 0;
  for (const fresh of [price("a", 1.01), price("b", null), price("c", 1, 2)]) {
    await expect(retryImages(cards, cards.map(c => price(c.id)), {
      progress: { done: 0, failedCards: [] }, changed: "changed",
      prepare: async () => fresh,
      generate: async () => { writes++; return { ok: false }; },
    })).rejects.toThrow("changed");
  }
  expect(writes).toBe(0);
});

test("one trailing summary per burst, full reload wins and switching project cancels the old flight", async () => {
  const calls: [string, boolean, AbortSignal][] = [];
  const loader = summaryLoader(async (id, incremental, signal) => {
    calls.push([id, incremental, signal]);
    await Promise.resolve();
    return null;
  });
  const requests = cards.map(c => loader.request("p", { incremental: c.id !== "5" }));
  expect(calls).toHaveLength(1);
  await Promise.all(requests);
  expect(calls.map(([, mode]) => mode)).toEqual([true, false]);
  await Promise.all([loader.request("a"), loader.request("a"), loader.request("b")]);
  expect(calls[2]![2].aborted).toBe(true);
  expect(calls.map(([project]) => project)).toEqual(["p", "p", "a", "b"]);
});

test("server timestamps never reorder a run or depend on client timezone", () => {
  const rows = [4, 1, 2, 3].map(index => ({
    index, text_zh: String(index), stage: null, stage_zh: null, kind: "test",
    ts: [null, "2026-12-16 08:00:03", null, "2026-12-16 08:00:01", "2026-12-16 08:00:05"][index]!,
  }));
  expect(eventOffsets(rows, 1, "2026-12-16 08:00:00").map(r => [r.sequence, r.order]))
    .toEqual([[1, 3000], [2, 3000], [3, 3000], [4, 5000]]);
});

test("explicit references precede selected nodes, deduplicate and never include node payloads", () => {
  const nodes = Array.from({ length: 25 }, (_, i) => ({ id: "id" + i, data: { c2d: { cardId: "c" + i, title: "x".repeat(500), raw: "private" } } }));
  const refs = [{ kind: "canvas" as const, canvasId: "p", nodeId: "id6", nodeName: "six", canvasName: "p" }];
  const targets = directorFocus("p", nodes, id => nodes.find(n => n.id === id), refs);
  expect(targets).toHaveLength(16);
  expect(targets[0]).toEqual({ kind: "card", stage: "assets_02a", id: "c6", title: "x".repeat(200) });
  expect(targets.filter(t => t.id === "c6")).toHaveLength(1);
  expect(JSON.stringify(targets)).not.toContain("private");
});

test("diagnostics use the question, actual operation state and measured spend in both locales", () => {
  const state = {
    stage: "分镜", active: [{ label: "A", model: "model-Y", wait: "2:03" }],
    operations: [{ id: "a", stage: "image", call: "x", failed: true, billingError: true, flowTimeout: true }],
    assets: { totalCards: 51, readyCards: 31, images: 17, audio: 13, blocked: 15, quota: false },
    script: { scenesCount: 8, linesCount: 67, dialogueCount: 18 },
    spend: { knownUsd: 5, cashUsd: 3.25, subscriptionCount: 6, unknownCount: 1 },
    unfinished: { affecting: [], reminders: [] },
  };
  setLocale("zh-CN");
  expect(progressReply("已经花了多少钱", state)).toContain("$3.25");
  expect(progressReply("剧本有多少台词", state)).toContain("18 行");
  expect(progressReply("图片进度", state)).toContain("31/51");
  expect(progressReply("模型在干啥", state)).toContain("2:03");
  expect(progressReply("为什么卡住", state)).toContain("HTTP 402");
  expect(progressReply("什么问题", state)).toContain("Flow");
  expect(progressReply("费用", { ...state, spend: undefined })).toContain("无法确定费用");
  try {
    setLocale("en");
    expect(progressReply("cost", state)).toContain("Cash spent: $3.25");
    expect(progressReply("script", state)).toContain("18 lines of dialogue");
    expect(progressReply("pending", state)).toContain("Open issues");
    expect(progressReply("progress", state)).toContain("model-Y");
  } finally {
    setLocale("zh-CN");
  }
});

test("director cancellation discards partials, only a result commits, and activity bursts read once", async () => {
  const { effectScope, ref, nextTick } = await import("vue");
  const { default: axios } = await import("axios");
  const { useDirectorThread } = await import("../src/stores/directorThread");
  const scope = effectScope();
  const activity = ref("initial");
  const adapter = axios.defaults.adapter;
  const previousFetch = globalThis.fetch;
  let reads = 0;
  const original = { enabled: true, revision: "first", turns: [] };
  axios.defaults.adapter = async config => {
    reads++;
    return { config, data: { code: 200, data: original }, status: 200, statusText: "OK", headers: {} };
  };
  let aborted = false;
  let finish = false;
  let sentFocus;
  globalThis.fetch = (async (_url: string, options: RequestInit) => {
    expect(new Headers(options.headers).get("Accept")).toBe("application/x-ndjson");
    sentFocus = JSON.parse(options.body as string).focusTargets;
    const stream = new ReadableStream({
      start(controller) {
        const frame = (data: unknown) => controller.enqueue(new TextEncoder().encode(JSON.stringify(data) + "\n"));
        frame({ type: "status", phase: "thinking", text: "checking" });
        frame({ type: "thinking", delta: "summary" });
        frame({ type: "delta", delta: "part" });
        if (finish) {
          frame({ type: "result", thread: { ...original, revision: "last" } });
          controller.close();
        } else {
          options.signal!.addEventListener("abort", () => {
            aborted = true;
            controller.error(options.signal!.reason);
          });
        }
      },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8" } });
  }) as typeof fetch;
  try {
    const thread = scope.run(() => useDirectorThread(() => "example", () => activity.value))!;
    for (const state of ["running", "approval", "stopped"]) { activity.value = state; await nextTick(); }
    await Bun.sleep(240);
    expect(reads).toBe(1);
    const focus = [{ id: "card_1", kind: "card" as const }];
    const pending = thread.send("question", undefined, focus);
    await Bun.sleep(5);
    expect(sentFocus).toEqual(focus);
    expect(thread.data?.revision).toBe("first");
    expect([thread.status, thread.thinking, thread.partial]).toEqual(["checking", "summary", "part"]);
    thread.cancel();
    expect(await pending).toBe(false);
    expect(aborted).toBe(true);
    expect(thread.partial).toBe("");
    expect(thread.data?.revision).toBe("first");
    finish = true;
    expect(await thread.send("next")).toBe(true);
    expect(thread.data?.revision).toBe("last");
  } finally {
    scope.stop();
    globalThis.fetch = previousFetch;
    axios.defaults.adapter = adapter;
  }
});
