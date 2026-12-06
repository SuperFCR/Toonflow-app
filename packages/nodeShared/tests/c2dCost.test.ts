import { describe, expect, test } from "bun:test";
import { formatCost, formatSpent, formatStageCost, formatUsdAmount } from "../src/c2dCost";

// D7 A3: unknown is never $0, 「免费」 only when certainly free, 「尚无费用记录」 when nothing was spent.
describe("formatCost", () => {
  test("priced range and single amount", () => {
    expect(formatCost({ min_usd: 1.2, max_usd: 4.8, unknown_parts: 0 })).toBe("约 $1.20–$4.80");
    expect(formatCost({ min_usd: 0.48, max_usd: 0.48 })).toBe("约 $0.48");
  });

  test("unknown parts are named, short form for confirm buttons", () => {
    expect(formatCost({ min_usd: 1.2, max_usd: 4.8, unknown_parts: 3 })).toBe("约 $1.20–$4.80，另有 3 项费用未知");
    expect(formatCost({ min_usd: 1.2, max_usd: 4.8, unknown_parts: 3 }, { short: true })).toBe("约 $1.20–$4.80，另有 3 项未知");
  });

  test("nothing priced is unknown, never $0", () => {
    expect(formatCost(null)).toBe("未知");
    expect(formatCost(null, { short: true })).toBe("费用未知");
    expect(formatCost({ min_usd: null, max_usd: null, unknown_parts: 2 })).toBe("未知");
    expect(formatCost({ min_usd: 0, max_usd: 0, unknown_parts: 1 })).toBe("未知");
  });

  test("free only when certainly free", () => {
    expect(formatCost({ min_usd: 0, max_usd: 0, unknown_parts: 0 })).toBe("免费");
    expect(formatCost({ min_usd: null, max_usd: null, costClass: "free" })).toBe("免费");
  });

  test("subscription quota keeps the dollar cost unknown", () => {
    expect(formatCost({ min_usd: null, max_usd: null, subscription: { credits: 20 } })).toBe("订阅额度（约 20 积分），美元费用未知");
    expect(formatCost({ min_usd: 0.5, max_usd: 0.5, subscription: { credits_min: 10, credits_max: 20 } }))
      .toBe("约 $0.50，含订阅额度（约 10–20 积分），美元费用未知");
  });

  test("tiny amounts are not shown as $0.00", () => {
    expect(formatUsdAmount(0.001)).toBe("< $0.01");
    expect(formatUsdAmount(0)).toBe("$0");
    expect(formatCost({ min_usd: 0.001, max_usd: 0.001 })).toBe("约 < $0.01");
  });

  test("a stage that does not run", () => {
    expect(formatStageCost({ will_run: false, min_usd: 0, max_usd: 0, unknown_parts: 0 })).toBe("不需要重跑");
    expect(formatStageCost({ will_run: true, min_usd: 0.5, max_usd: 1, unknown_parts: 0 })).toBe("约 $0.50–$1.00");
  });
});

describe("formatSpent", () => {
  test("no record is not $0.00", () => {
    expect(formatSpent(null)).toBe("尚无费用记录");
    expect(formatSpent({ knownUsd: 0, unknownCount: 0, subscriptionCount: 0 })).toBe("尚无费用记录");
  });

  test("known, unknown and subscription records", () => {
    expect(formatSpent({ knownUsd: 3.1, unknownCount: 4 })).toBe("已花 $3.10，另有 4 笔未知");
    expect(formatSpent({ knownUsd: 3.1 })).toBe("已花 $3.10");
    expect(formatSpent({ knownUsd: 0, unknownCount: 2 })).toBe("已花金额未知（2 笔）");
    expect(formatSpent({ knownUsd: 0, subscriptionCount: 9 })).toBe("只用了订阅额度（9 笔），美元费用未知");
  });
});
