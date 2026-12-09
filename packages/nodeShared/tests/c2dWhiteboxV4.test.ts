import { beforeAll, describe, expect, test } from "bun:test";

// Beat card labels of the camera edit on a Stage 03 V4 previs (sidecar v4_camera_state reason codes).
type WhiteboxModule = typeof import("../src/c2dWhitebox");
let wb: WhiteboxModule;

beforeAll(async () => {
  (globalThis as unknown as { window: EventTarget }).window ??= new EventTarget();
  wb = await import("../src/c2dWhitebox");
});

describe("V4 camera edit reasons", () => {
  test("each V4 reason has its plain Chinese label", () => {
    expect(wb.cameraEditReasonLabel("v4_snapshot_missing", "web", "zh")).toBe("这个项目的 03 是 V4 预演，调机位前要先准备一次（免费，不调用 AI）");
    expect(wb.cameraEditReasonLabel("v4_snapshot_stale", "web", "zh")).toBe("03 已重新生成，需要重新准备调机位");
    expect(wb.cameraEditReasonLabel("v4_snapshot_mismatch", "web", "zh")).toBe("这一镜和已交付的 03 结果对不上，暂不能调机位，重跑 03 后可调");
    expect(wb.cameraEditReasonLabel("v4_oner_span", "web", "zh")).toBe("这一镜属于一镜到底段，暂不支持调机位");
    // Older sidecars still send v4_previs.
    expect(wb.cameraEditReasonLabel("v4_previs", "web", "zh")).toContain("新版引擎");
    for (const reason of ["v4_snapshot_missing", "v4_snapshot_stale", "v4_snapshot_mismatch", "v4_oner_span"]) {
      expect(wb.cameraEditReasonLabel(reason, "web", "en")).not.toBe(reason);
    }
  });

  test("only a missing or stale snapshot offers 「准备调机位」 (free and no AI in its tooltip)", () => {
    expect(["v4_snapshot_missing", "v4_snapshot_stale"].map(wb.needsCameraPrepare)).toEqual([true, true]);
    expect(["v4_snapshot_mismatch", "v4_oner_span", "v4_previs", "not_web", "level_l1_l2", null, undefined, ""].map(wb.needsCameraPrepare))
      .toEqual([false, false, false, false, false, false, false, false]);
    expect(wb.wbTerm("cameraPrepare", "zh")).toBe("准备调机位");
    expect(wb.wbTerm("cameraPrepareTip", "zh")).toContain("免费，不调用 AI");
  });

  test("V4 stale reasons of a hand-set camera are named", () => {
    expect(wb.cameraStaleReasonLabel("fov_out_of_range", "zh")).toBe("视角超出 03 支持的范围");
    expect(wb.cameraStaleReasonLabel("ai_repaired", "zh")).toContain("自动修复");
    expect(wb.cameraStaleReasonLabel("v4_oner_span", "zh")).toContain("一镜到底");
  });

  test("V4 Tier-1 hard-gate issue codes have Chinese labels", () => {
    for (const code of ["camera_in_wall", "camera_flicker_yaw_snap", "camera_whip", "fov_jump", "non_finite_value", "merged_actor_penetration"]) {
      const label = wb.issueLabel(code, "zh");
      expect(label).not.toBe(code);
      expect(/[\u4e00-\u9fff]/.test(label)).toBe(true);
    }
  });
});
