// C2D 守护测试：Studio 分镜卡打开布局板时用 editorSelect 的 camera + shotId 选中某台机位上的一段镜头。
// 只查参数表收不收这些参数（编辑器里的选中逻辑在 sceneStudio.vue 的 hostSelect）。离线、不花钱。
import { expect, test } from "bun:test";
import { editorEvents } from "../src/editorEvents";

const select = editorEvents.editorSelect.parameters;

test("editorSelect takes a camera-shot id next to the camera", () => {
  expect(select.parse({ camera: "c2d_B01_S02", shotId: "c2d_B01_S02__1" })).toEqual({ camera: "c2d_B01_S02", shotId: "c2d_B01_S02__1" });
  expect(select.parse({ camera: "机位 1" })).toEqual({ camera: "机位 1" });
});

test("editorSelect rejects an empty or overlong shotId", () => {
  expect(select.safeParse({ camera: "c", shotId: "  " }).success).toBe(false);
  expect(select.safeParse({ camera: "c", shotId: "x".repeat(161) }).success).toBe(false);
  expect(select.safeParse({ camera: "c", shotKey: "x" }).success).toBe(false);
});
