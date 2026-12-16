import { expect, test } from "bun:test";
import plugin from "../src/index";

test("context keeps only bounded invoice and approval projections, even without runSummary", async () => {
  const previous = globalThis.fetch;
  const raw = "sensitive response".repeat(5000);
  let unavailable = false;
  globalThis.fetch = (async (url: URL) => {
    if (url.pathname.endsWith("/graph")) return Response.json({ code: 200, data: { ledger: {
      knownUsd: 7, raw, recentEntries: Array(25).fill({ stage: "director", result: { text: raw, outcome: { ok: false, error: "402 " + raw } } }),
    } } });
    if (unavailable) return Response.json({ code: 404 });
    return Response.json({ code: 200, data: { state: "stopped", stoppedReason_zh: "limit",
      pendingApproval: { kind: "repair_proposal", options: [{ id: "a", action: raw }] },
      unfinished: { affecting: Array(10).fill({ msg_zh: "missing", internal: raw }) } } });
  }) as typeof fetch;
  try {
    const tools = await plugin.createTools({ cwd: "sample", config: { sidecarOrigin: "http://offline.invalid" } } as never);
    const context = tools.find(tool => tool.name === "c2dGetContext")!;
    const read = async () => JSON.parse((await context.execute("r", {}, undefined)).content[0].text);
    const data = await read();
    expect(data.ledger.knownUsd).toBe(7);
    expect(data.ledger.recentFailures).toHaveLength(5);
    expect(data.ledger.recentFailures[0].reason).toBe("HTTP 402");
    expect(data.runSummary.pendingApproval.options).toEqual([{ id: "a" }]);
    expect(data.runSummary.unfinished.affecting).toHaveLength(5);
    expect(JSON.stringify(data)).not.toContain("sensitive response");
    unavailable = true;
    expect((await read()).ledger.knownUsd).toBe(7);
  } finally {
    globalThis.fetch = previous;
  }
});
