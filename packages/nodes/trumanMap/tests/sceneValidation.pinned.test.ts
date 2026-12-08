// C2D 守护测试：含固定机位的小画板必须能被 TrumanMap 自己的 parseSceneDocument 读进来（版本仍是1），
// 固定机位的关键点字段原样保留；违反固定机位规则的画板读不进来。离线、不花钱。
import { expect, test } from "bun:test";
import board from "./fixtures/pinnedBoard.json";
import { parseSceneDocument } from "../src/sceneValidation";
import { isPinnedShot } from "../src/cameraDocument";

const clone = () => JSON.parse(JSON.stringify(board));

test("TrumanMap parses the pinned fixture board and keeps the pose keys", () => {
  const doc = parseSceneDocument(clone());
  expect(doc.version).toBe(1);
  const [pinned, plain] = doc.cameras!;
  expect(isPinnedShot(pinned!.shots![0]!)).toBe(true);
  expect(isPinnedShot(plain!.shots![0]!)).toBe(false);
  expect(pinned!.shots![0]!.keys!.map(key => key.position)).toEqual(board.cameras[0]!.shots[0]!.keys!.map(key => key.position));
  expect(pinned!.shots![0]!.keys!.map(key => key.target)).toEqual(board.cameras[0]!.shots[0]!.keys!.map(key => key.target));
  expect(doc.timeline?.folders?.[0]?.items).toEqual(["camera:c2d_B02_S02", "camera:c2d_B02_S03"]);
});

test("TrumanMap rejects a board whose pinned shot breaks the rules", () => {
  const mixed = clone();
  delete mixed.cameras[0].shots[0].keys[2].position;
  delete mixed.cameras[0].shots[0].keys[2].target;
  expect(() => parseSceneDocument(mixed)).toThrow();
  const withPath = clone();
  withPath.cameras[0].shots[0].path = [{ x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 }];
  expect(() => parseSceneDocument(withPath)).toThrow();
  const extra = clone();
  extra.cameras[0].shots[0].keys[1].fov = 30;
  expect(() => parseSceneDocument(extra)).toThrow();
});
