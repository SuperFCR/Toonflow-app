import { expect, test } from "bun:test";
import { directorDecoder } from "../src/lib/directorStream";
import { beginGoalRound, checkGoalProgress, GoalProgress } from "../src/agent/runtime/goal";
import { GOAL_ENTRY } from "../src/agent/runtime/entryTypes";
import type { ActiveAgentSession } from "../src/agent/runtime/sessions";

test("every UTF-8 byte may arrive separately, including heartbeats and the final unterminated line", () => {
  const frames = [
    { type: "status", phase: "preparing", text: "就绪" }, { type: "thinking", delta: "核对" },
    { type: "delta", delta: "第 1 场\n🎬" }, { type: "result", thread: { enabled: true, revision: "v2" } },
  ];
  const decode = directorDecoder();
  const bytes = new TextEncoder().encode(frames.map(frame => JSON.stringify(frame)).join("\r\n\n"));
  const actual = [...bytes].flatMap(byte => decode(Uint8Array.of(byte)));
  expect([...actual, ...decode()]).toEqual(frames);
});

test("legacy documents, errors and invalid frames stay distinct", () => {
  const encode = (s: string) => new TextEncoder().encode(s);
  for (const spaces of [0, 2]) {
    const decode = directorDecoder();
    const thread = { enabled: true, turns: [] };
    expect([...decode(encode(JSON.stringify(thread, null, spaces))), ...decode()]).toEqual([{ type: "result", thread }]);
  }
  const error = { type: "error", status: 409, message: "busy" };
  expect(directorDecoder()(encode(JSON.stringify(error) + "\n"))).toEqual([error]);
  const codeOnlyError = { type: "error", code: 10, error_tag: "quota" };
  expect(directorDecoder()(encode(JSON.stringify(codeOnlyError) + "\n"))).toEqual([codeOnlyError]);
  expect(() => directorDecoder()(encode('{"type":"result"}\n'))).toThrow();
});

test("automatic rounds warn on two matching failures, store a concrete block on three, keep the round number", () => {
  const start = { id: crypto.randomUUID(), revision: 1 };
  let goal = { ...start, status: "active", objective: "test", rounds: 8, maxRounds: 30, reason: "" };
  const active = { tools: new Map(), signal: new AbortController().signal, send() {},
    history: { getBranch: () => [{ type: "custom", customType: GOAL_ENTRY, data: { ...goal, reason: goal.reason || undefined } }],
      appendCustomEntry: (_: string, next: typeof goal) => { goal = next; } } } as unknown as ActiveAgentSession;
  const progress = new GoalProgress();
  for (let round = 1; round <= 3; round++) {
    beginGoalRound(active, round === 1 ? start : undefined);
    progress.record("c2dCardOp", "[estimate_changed] attempt " + round, true);
    checkGoalProgress(active, progress);
    expect(!!progress.warning).toBe(round === 2);
  }
  expect(goal.status).toBe("blocked");
  expect(goal.rounds).toBe(11);
  expect(goal.reason).toContain("c2dCardOp");
  expect(goal.reason).toContain("estimate_changed");
  expect(beginGoalRound(active)).toBeUndefined();
});

test("successful reads, questions, intervening user messages and different failures reset the streak", () => {
  const p = new GoalProgress();
  for (let i = 0; i < 4; i++) {
    p.record("get", "", false);
    expect(p.finishRound(false)).toBeUndefined();
  }
  for (const [name, message] of [["a", "x"], ["b", "x"], ["b", "y"]]) {
    p.record(name!, message!, true);
    expect(p.finishRound(false)).toBeUndefined();
    expect(p.warning).toBe("");
  }
  p.finishRound(false);
  p.finishRound(false);
  expect(p.warning).toBeTruthy();
  p.asked = true;
  expect(p.finishRound(false)).toBeUndefined();
  expect(p.warning).toBe("");
  p.finishRound(false);
  p.finishRound(true);
  expect(p.finishRound(false)).toBeUndefined();
  expect(p.finishRound(false)).toBeUndefined();
  expect(p.finishRound(false)).toBeTruthy();
});
