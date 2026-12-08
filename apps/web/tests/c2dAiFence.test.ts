import { describe, expect, test } from "bun:test";
import { AI_OFF_ZH, installAiFence, isFencedAiRequest } from "../src/pages/workspace/components/c2dAiFence";

// A stand-in for window: a fetch that records what reached the network.
function fakeWindow() {
  const sent: string[] = [];
  const host = {
    location: { href: "http://127.0.0.1:60000/workspace" },
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(`${init?.method ?? "GET"} ${typeof input === "string" ? input : input instanceof URL ? input.href : input.url}`);
      return new Response(JSON.stringify({ code: 200, data: "network", message: "ok" }), { status: 200 });
    },
  };
  return { host, sent };
}

describe("which calls are fenced", () => {
  test("the editor's model calls, whatever the spelling", () => {
    for (const url of ["/api/ai/generate", "/api/ai/media/generate", "/api/singleAgent/create", "/api/singleAgent/run",
      "/api/singleAgent/toolResult", "/API/AI/Generate/", "http://127.0.0.1:60000/api/singleAgent/control?x=1", "/api/singleAgent"]) {
      expect([url, isFencedAiRequest(url)]).toEqual([url, true]);
    }
    expect(isFencedAiRequest(new URL("http://h/api/ai/generate"))).toBe(true);
    expect(isFencedAiRequest(new Request("http://h/api/singleAgent/run", { method: "POST" }))).toBe(true);
  });

  test("everything else the editor and the Studio use", () => {
    for (const url of ["/api/ai/models", "/api/ai/media/models", "/api/ai/media/tasks/status", "/api/ai/media/price",
      "/api/tools/get", "/api/nodes/get", "/api/workspaces/files/write", "/api/c2d/trumanMapPrepare", "/api/singleAgentX/run",
      "/api/ai/generateX", "/api/assets/save"]) {
      expect([url, isFencedAiRequest(url)]).toEqual([url, false]);
    }
  });
});

describe("the fence on fetch", () => {
  test("answers a model call with Toonflow's 403 envelope and never sends it", async () => {
    const { host, sent } = fakeWindow();
    const lift = installAiFence(host);
    const refused = await host.fetch("/api/ai/generate", { method: "POST", body: "{}" });
    expect(refused.status).toBe(403);
    expect(refused.ok).toBe(false);
    expect(await refused.json()).toEqual({ code: 403, data: null, message: AI_OFF_ZH });
    const agent = await host.fetch("/api/singleAgent/create", { method: "POST" });
    expect((await agent.json()).message).toBe(AI_OFF_ZH);
    const passed = await host.fetch("/api/tools/get");
    expect((await passed.json()).data).toBe("network");
    expect(sent).toEqual(["GET /api/tools/get"]);
    lift();
  });

  test("lifting puts the original fetch back, once", async () => {
    const { host, sent } = fakeWindow();
    const original = host.fetch;
    const lift = installAiFence(host);
    expect(host.fetch).not.toBe(original);
    lift();
    lift();
    expect(host.fetch).toBe(original);
    await host.fetch("/api/ai/generate", { method: "POST" });
    expect(sent).toEqual(["POST /api/ai/generate"]);
  });

  test("a wrapper added later stays, and our fence inside it lets everything through once lifted", async () => {
    const { host, sent } = fakeWindow();
    const lift = installAiFence(host);
    const inner = host.fetch;
    const outer = (input: RequestInfo | URL, init?: RequestInit) => inner(input, init);
    host.fetch = outer;
    expect((await host.fetch("/api/ai/generate", { method: "POST" })).status).toBe(403);
    lift();
    expect(host.fetch).toBe(outer);
    expect((await host.fetch("/api/ai/generate", { method: "POST" })).status).toBe(200);
    expect(sent).toEqual(["POST /api/ai/generate"]);
  });
});
