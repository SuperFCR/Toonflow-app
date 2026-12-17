// C2D 固定机位（pinned shots）的数据模型测试：schema、与手控运镜台（Code2Verse user_patch.sample_path）一致的插值、编辑函数。
// 金标准 fixtures/pinnedGoldens.json 由 Code2Verse 的 tests/tools/gen_trumanmap_pinned_goldens.py 用真实 sample_path 生成。
// 运行：cd packages/nodes/trumanMap && bun test tests/cameraDocument.pinned.test.ts（离线、不花钱）。
import { describe, expect, test } from "bun:test";
import goldens from "./fixtures/pinnedGoldens.json";
import {
  addPinnedKey, applyPinnedKeyGesture, applyTakeAngle, flyCamera, lookCamera, rollCamera, zoomCamera, applyTakeMove, applyTakeSize, cameraShotSchema, cameraTrackSchema, getCameraFov, getCameraTrackingAt,
  getPinnedPose, getShotKeyValues, getShotRoutePoints, isPinnedShot, movePinnedKey, pinShot, reframeCameraTake, removePinnedKey,
  sampleCameraTake, samplePinnedPoses, sampleSceneCamera, setFilmFormat, setPinnedKeyPose, splitCameraShot, stampPinnedKey, unpinShot, updateCameraTake,
  type CameraPose, type CameraShot, type FilmFormat, type SceneCamera, type ShotKey,
} from "../src/cameraDocument";
import { describeMovement } from "../src/shotList";

type V = { x: number; y: number; z: number };
type Golden = (typeof goldens.cases)[number];
const tolerance = goldens.tolerance;
const vec = (value: readonly number[]): V => ({ x: value[0]!, y: value[1]!, z: value[2]! });
const near = (a: number, b: number, eps = tolerance) => Math.abs(a - b) <= eps;
function expectNear(actual: number, expected: number, label: string, eps = tolerance) {
  if (!near(actual, expected, eps)) throw new Error(`${label}: ${actual} != ${expected} (|Δ|=${Math.abs(actual - expected)})`);
}
function expectVec(actual: V, expected: V, label: string, eps = tolerance) {
  for (const axis of ["x", "y", "z"] as const) expectNear(actual[axis], expected[axis], `${label}.${axis}`, eps);
}
const unit = (v: V) => { const l = Math.hypot(v.x, v.y, v.z); return { x: v.x / l, y: v.y / l, z: v.z / l }; };
const minus = (a: V, b: V) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const formatOf = (aspect: number) => (Object.entries({ "16:9": 16 / 9, "2.39:1": 2.39 }) as [FilmFormat, number][]).find(([, value]) => Math.abs(value - aspect) < 1e-12)?.[0];

function pinnedShotFrom(golden: Golden): CameraShot {
  const keys: ShotKey[] = golden.keys.map((key, index) => ({ id: `k${index}`, at: key.at, focal: key.focal, pan: 0, tilt: 0, roll: key.roll, position: vec(key.position), target: vec(key.target) }));
  const first = keys[0]!;
  return cameraShotSchema.parse({ id: golden.name, start: golden.start, end: golden.end, frame: { position: first.position, target: first.target, focalLength: first.focal },
    keys, ...(golden.interpolation === "linear" ? { easing: "linear" } : {}) });
}
const oldShot = (): CameraShot => ({
  id: "old", start: 1, end: 5, frame: { position: { x: 0, y: 1.6, z: 6 }, target: { x: 0, y: 1.4, z: 0 }, focalLength: 35, roll: 4 },
  path: [{ x: 0, y: 1.6, z: 6 }, { x: 1.5, y: 1.7, z: 5 }, { x: 2.5, y: 2, z: 3 }], aimEnd: { x: 0.5, y: 1.2, z: -0.5 },
  keys: [{ id: "a", at: 0.3, focal: 50, pan: 20, tilt: -10, roll: 15 }, { id: "b", at: 0.8, focal: 28, pan: -15, tilt: 5, roll: 400 }],
  shake: 0.3, front: 2,
});
const pinned = (): CameraShot => ({
  id: "p", start: 2, end: 6, frame: { position: { x: 0, y: 1.6, z: 6 }, target: { x: 0, y: 1.4, z: 0 }, focalLength: 35 },
  keys: [
    { id: "k0", at: 0, focal: 35, pan: 0, tilt: 0, roll: 0, position: { x: 0, y: 1.6, z: 6 }, target: { x: 0, y: 1.4, z: 0 } },
    { id: "k1", at: 0.3, focal: 50, pan: 0, tilt: 0, roll: 10, position: { x: 1, y: 1.7, z: 5.5 }, target: { x: 0.3, y: 1.4, z: 0.1 } },
    { id: "k2", at: 0.65, focal: 28, pan: 0, tilt: 0, roll: -5, position: { x: 2, y: 2.1, z: 4 }, target: { x: 0.6, y: 1.2, z: -0.4 } },
    { id: "k3", at: 1, focal: 40, pan: 0, tilt: 0, roll: 0, position: { x: 2.5, y: 2.2, z: 3 }, target: { x: 0.5, y: 1.1, z: -0.5 } },
  ],
});
const sameUp = (a: CameraPose, b: CameraPose, label: string, eps = 1e-6) => {
  const upA = a.up ?? orientUp(a), upB = b.up ?? orientUp(b);
  expectVec(unit(upA), unit(upB), label, eps);
};
// 没有up的画面（无关键点的普通镜头）：按roll从地平线水平的画面转过去。
function orientUp(pose: CameraPose): V {
  const f = unit(minus(pose.target, pose.position));
  const right = unit({ x: -f.z, y: 0, z: f.x });
  const up0 = { x: right.y * f.z - right.z * f.y, y: right.z * f.x - right.x * f.z, z: right.x * f.y - right.y * f.x };
  const side = { x: f.y * up0.z - f.z * up0.y, y: f.z * up0.x - f.x * up0.z, z: f.x * up0.y - f.y * up0.x };
  const a = (pose.roll ?? 0) * Math.PI / 180;
  return { x: up0.x * Math.cos(a) + side.x * Math.sin(a), y: up0.y * Math.cos(a) + side.y * Math.sin(a), z: up0.z * Math.cos(a) + side.z * Math.sin(a) };
}

describe("schema", () => {
  test("old-style shots parse unchanged", () => {
    const shot = oldShot();
    expect(cameraShotSchema.parse(shot)).toEqual(shot);
    expect(isPinnedShot(shot)).toBe(false);
  });
  test("pinned shots parse and keep position/target", () => {
    const shot = pinned();
    expect(cameraShotSchema.parse(shot)).toEqual(shot);
    expect(isPinnedShot(shot)).toBe(true);
    const camera = cameraTrackSchema.parse({ id: "c", name: "c", frame: shot.frame, shots: [shot], track: { mode: "aim", point: { x: 0, y: 1, z: 0 } } });
    expect(camera.shots![0]!.keys![1]!.position).toEqual({ x: 1, y: 1.7, z: 5.5 });
  });
  const broken: [string, (shot: CameraShot) => unknown][] = [
    ["mixed keys", shot => ({ ...shot, keys: shot.keys!.map((key, index) => index === 2 ? { id: key.id, at: key.at, focal: key.focal, pan: 0, tilt: 0, roll: 0 } : key) })],
    ["position without target", shot => ({ ...shot, keys: shot.keys!.map((key, index) => index === 1 ? { ...key, target: undefined } : key) })],
    ["path", shot => ({ ...shot, path: [{ x: 0, y: 1.6, z: 6 }, { x: 1, y: 1.6, z: 6 }] })],
    ["aimEnd", shot => ({ ...shot, aimEnd: { x: 1, y: 1, z: 1 } })],
    ["track", shot => ({ ...shot, track: { mode: "aim", point: { x: 0, y: 1, z: 0 } } })],
    ["pan", shot => ({ ...shot, keys: shot.keys!.map((key, index) => index === 1 ? { ...key, pan: 5 } : key) })],
    ["tilt", shot => ({ ...shot, keys: shot.keys!.map((key, index) => index === 2 ? { ...key, tilt: -3 } : key) })],
    ["frame.roll", shot => ({ ...shot, frame: { ...shot.frame, roll: 5 } })],
    ["duplicate at", shot => ({ ...shot, keys: [...shot.keys!, { ...shot.keys![1]!, id: "dup" }] })],
    ["position on target", shot => ({ ...shot, keys: shot.keys!.map((key, index) => index === 3 ? { ...key, target: key.position } : key) })],
  ];
  test("the first pinned key may come after the shot start", () => {
    const shot = pinned();
    const later = { ...shot, frame: { position: shot.keys![1]!.position!, target: shot.keys![1]!.target!, focalLength: 50 }, keys: shot.keys!.slice(1) };
    expect(cameraShotSchema.safeParse(later).success).toBe(true);
    expect(isPinnedShot(later)).toBe(true);
  });
  for (const [name, change] of broken) test(`rejects pinned shot with ${name}`, () => {
    expect(cameraShotSchema.safeParse(change(pinned())).success).toBe(false);
  });
});

describe("desk-identical interpolation (goldens from user_patch.sample_path)", () => {
  test("goldens are present", () => {
    expect(goldens.cases.length).toBeGreaterThanOrEqual(8);
    expect(goldens.cases.some(item => item.name === "walk_camera_B02_S02")).toBe(true);
    expect(new Set(goldens.cases.map(item => item.keys.length))).toEqual(new Set([1, 2, 3, 4, 5]));
    // 第一个关键点晚于镜头开头（之前保持不动）的情况也在镜头段一层比对。
    expect(goldens.cases.some(item => item.keys[0]!.at > 0.1)).toBe(true);
  });
  for (const golden of goldens.cases) {
    test(`${golden.name}: desk sampler on raw seconds`, () => {
      const keys = golden.keys.map(key => ({ time: key.t, position: vec(key.position), target: vec(key.target), fov: key.fov, roll: key.roll }));
      const samples = samplePinnedPoses(keys, golden.samples.map(item => item.t), golden.interpolation as "monotone_cubic" | "linear");
      golden.samples.forEach((expected, index) => {
        const actual = samples[index]!;
        expectVec(actual.position, vec(expected.position), `${golden.name}@${expected.t} position`);
        expectVec(actual.target, vec(expected.target), `${golden.name}@${expected.t} target`);
        expectNear(actual.fov, expected.fov, `${golden.name}@${expected.t} fov`);
        expectNear(actual.roll, expected.roll, `${golden.name}@${expected.t} roll`);
      });
    });
    test(`${golden.name}: pinned shot (keys store focal, at = progress)`, () => {
      const shot = pinnedShotFrom(golden);
      expect(shot.keys!.map(key => key.at)).toEqual(golden.keys.map(key => key.at));
      let checked = 0;
      for (const expected of golden.samples) {
        if (expected.progress < 0 || expected.progress > 1) continue;
        const pose = getPinnedPose(shot, expected.progress, golden.aspect)!;
        expectVec(pose.position, vec(expected.position), `${golden.name}@${expected.t} position`);
        expectVec(pose.target, vec(expected.target), `${golden.name}@${expected.t} target`);
        expectNear(pose.fov, expected.fov, `${golden.name}@${expected.t} fov`);
        expectNear(pose.roll, expected.roll, `${golden.name}@${expected.t} roll`);
        expectNear(pose.focalLength, expected.focal, `${golden.name}@${expected.t} focal`);
        checked++;
      }
      expect(checked).toBeGreaterThan(40);
    });
    const format = formatOf(golden.aspect);
    if (!format) continue;
    test(`${golden.name}: sampleCameraTake / sampleSceneCamera at ${format}`, () => {
      setFilmFormat(format);
      try {
        const shot = pinnedShotFrom(golden);
        const camera: SceneCamera = cameraTrackSchema.parse({ id: "cam", name: "cam", frame: shot.frame, shots: [shot] });
        for (const expected of golden.samples) {
          if (expected.progress < 0 || expected.progress > 1) continue;
          const pose = sampleCameraTake(shot, expected.progress);
          expectVec(pose.position, vec(expected.position), `${golden.name}@${expected.t} position`);
          expectVec(pose.target, vec(expected.target), `${golden.name}@${expected.t} target`);
          expectNear(pose.focalLength, expected.focal, `${golden.name}@${expected.t} focal`);
          expectNear(getCameraFov(pose.focalLength), expected.fov, `${golden.name}@${expected.t} fov`);
          const wrapped = ((expected.roll + 180) % 360 + 360) % 360 - 180;
          expectNear(pose.roll ?? 0, Math.round(wrapped * 100) / 100, `${golden.name}@${expected.t} roll`, 0.0051);
          if (expected.progress < 1) {
            const scene = sampleSceneCamera(camera, golden.start + expected.progress * (golden.end - golden.start));
            expectVec(scene.position, pose.position, `${golden.name}@${expected.t} scene position`, 1e-9);
          }
        }
      } finally { setFilmFormat("16:9"); }
    });
  }
});

describe("editing helpers", () => {
  test("pinShot keeps the picture at 0, every key time and 1", () => {
    const shot = oldShot();
    let next = 0;
    const result = pinShot(shot, { createId: () => `new${next++}` });
    expect(cameraShotSchema.safeParse(result).success).toBe(true);
    expect(isPinnedShot(result)).toBe(true);
    expect(result.path).toBeUndefined();
    expect(result.aimEnd).toBeUndefined();
    expect(result.frame.roll).toBeUndefined();
    expect(result.shake).toBe(0.3);
    expect(result.front).toBe(2);
    expect(result.keys!.map(key => key.at)).toEqual([0, 0.3, 0.8, 1]);
    expect(result.keys!.map(key => key.id)).toEqual(["new0", "a", "b", "new1"]);
    for (const at of [0, 0.3, 0.8, 1]) {
      const before = sampleCameraTake(shot, at), after = sampleCameraTake(result, at);
      expectVec(after.position, before.position, `position@${at}`);
      expectVec(unit(minus(after.target, after.position)), unit(minus(before.target, before.position)), `direction@${at}`);
      expectNear(after.focalLength, before.focalLength, `focal@${at}`, 1e-6);
      sameUp(after, before, `up@${at}`);
    }
    // 绝对横滚保留整圈：原来0.8处是frame 4° + 关键点400°。
    expectNear(result.keys!.find(key => key.id === "b")!.roll, 404, "roll b", 1e-6);
    expect(result.keys!.every(key => key.pan === 0 && key.tilt === 0)).toBe(true);
    expect(result.frame.position).toEqual(result.keys![0]!.position!);
  });
  test("pinShot handles somersault keys (tilt past 90°) through the up vector", () => {
    const shot: CameraShot = { id: "s", start: 0, end: 2, frame: { position: { x: 0, y: 1.5, z: 5 }, target: { x: 0, y: 1.5, z: 0 }, focalLength: 35 },
      keys: [{ id: "a", at: 0, focal: 35, pan: 0, tilt: 0, roll: 0 }, { id: "b", at: 0.5, focal: 35, pan: 0, tilt: 150, roll: 0 }, { id: "c", at: 1, focal: 35, pan: 0, tilt: 360, roll: 0 }] };
    const result = pinShot(shot, { createId: () => "x" });
    for (const at of [0, 0.5, 1]) sameUp(sampleCameraTake(result, at), sampleCameraTake(shot, at), `up@${at}`);
  });
  test("pinShot can bake extra times and a caller-supplied (tracked) sample", () => {
    const shot = { ...oldShot(), keys: undefined };
    const result = pinShot(shot, { createId: () => crypto.randomUUID(), times: [0.5], sample: at => ({ ...sampleCameraTake(shot, at), target: { x: 9, y: 1, z: at } }) });
    expect(result.keys!.map(key => key.at)).toEqual([0, 0.5, 1]);
    expect(result.keys![1]!.target).toEqual({ x: 9, y: 1, z: 0.5 });
  });
  test("splitCameraShot keeps continuity at the cut and the key seconds", () => {
    const shot = pinned();
    const camera: SceneCamera = { id: "c", name: "c", frame: shot.frame, shots: [shot] };
    const time = 3.7; // progress 0.425
    const split = cameraTrackSchema.parse(splitCameraShot(camera, "p", time, "q"));
    const [head, tail] = split.shots!;
    expect(isPinnedShot(head) && isPinnedShot(tail)).toBe(true);
    const cut = getPinnedPose(shot, (time - 2) / 4)!;
    for (const [pose, label] of [[getPinnedPose(head!, 1)!, "head end"], [getPinnedPose(tail!, 0)!, "tail start"]] as const) {
      expectVec(pose.position, cut.position, `${label} position`, 1e-9);
      expectVec(pose.target, cut.target, `${label} target`, 1e-9);
      expectNear(pose.fov, cut.fov, `${label} fov`, 1e-9);
      expectNear(pose.roll, cut.roll, `${label} roll`, 1e-9);
    }
    expect(tail!.frame.position).toEqual(tail!.keys![0]!.position!);
    // 关键点在成片里的秒数不变：k1在2+0.3×4=3.2秒，k2在2+0.65×4=4.6秒。
    expectNear(head!.start + head!.keys!.find(key => key.id === "k1")!.at * (head!.end - head!.start), 3.2, "k1 seconds", 1e-9);
    expectNear(tail!.start + tail!.keys!.find(key => key.id === "k2")!.at * (tail!.end - tail!.start), 4.6, "k2 seconds", 1e-9);
    // 原关键点上的画面不变。
    expectVec(getPinnedPose(head!, 0.3 / 0.425)!.position, shot.keys![1]!.position!, "k1 pose", 1e-9);
  });
  test("reframeCameraTake shifts every pinned key", () => {
    const shot = pinned();
    const from = { position: { x: 0, y: 1.6, z: 6 }, target: { x: 0, y: 1.4, z: 0 }, focalLength: 35 };
    const to = { position: { x: 0.5, y: 1.8, z: 6 }, target: { x: 0.2, y: 1.4, z: -0.1 }, focalLength: 70, roll: 6 };
    const result = reframeCameraTake(shot, from, to) as CameraShot;
    expect(cameraShotSchema.safeParse(result).success).toBe(true);
    result.keys!.forEach((key, index) => {
      const old = shot.keys![index]!;
      expectVec(key.position!, { x: old.position!.x + 0.5, y: old.position!.y + 0.2, z: old.position!.z }, `position ${index}`, 1e-9);
      expectVec(key.target!, { x: old.target!.x + 0.2, y: old.target!.y, z: old.target!.z - 0.1 }, `target ${index}`, 1e-9);
      expectNear(key.focal, Math.min(200, old.focal * 2), `focal ${index}`, 1e-9);
      expectNear(key.roll, old.roll + 6, `roll ${index}`, 1e-9);
    });
    expect(result.frame).toEqual({ position: result.keys![0]!.position!, target: result.keys![0]!.target!, focalLength: result.keys![0]!.focal });
  });
  test("applyTakeSize / applyTakeAngle move every pinned key and keep the shot valid", () => {
    const shot = pinned();
    const sized = applyTakeSize(shot, "extremeWide") as CameraShot;
    expect(cameraShotSchema.safeParse(sized).success).toBe(true);
    const shift = minus(sized.keys![0]!.position!, shot.keys![0]!.position!);
    sized.keys!.forEach((key, index) => expectVec(minus(key.position!, shot.keys![index]!.position!), shift, `size shift ${index}`, 1e-9));
    expectNear(sized.frame.focalLength, sized.keys![0]!.focal, "size focal synced", 1e-9);
    const high = applyTakeAngle(shot, "high") as CameraShot;
    expect(cameraShotSchema.safeParse(high).success).toBe(true);
    const lift = minus(high.keys![0]!.position!, shot.keys![0]!.position!);
    expect(lift.y).toBeGreaterThan(1);
    high.keys!.forEach((key, index) => expectVec(minus(key.position!, shot.keys![index]!.position!), lift, `angle shift ${index}`, 1e-9));
    const dutch = applyTakeAngle(shot, "dutch") as CameraShot;
    expect(dutch.frame.roll).toBeUndefined();
    expect(dutch.keys!.map(key => key.roll)).toEqual([15, 25, 10, 15]);
    expect((applyTakeAngle(dutch, "dutch") as CameraShot).keys!.map(key => key.roll)).toEqual([0, 10, -5, 0]);
  });
  test("applyTakeMove replaces a pinned move, starting from the pinned start pose", () => {
    const shot = pinned();
    shot.keys![0] = { ...shot.keys![0]!, roll: 12 };
    const pushed = applyTakeMove(shot, "push", () => "id") as CameraShot;
    expect(isPinnedShot(pushed)).toBe(false);
    expect(cameraShotSchema.safeParse(pushed).success).toBe(true);
    expect(pushed.frame.position).toEqual(shot.keys![0]!.position!);
    expect(pushed.frame.roll).toBe(12);
    expect(pushed.path!.length).toBe(2);
    const cleared = applyTakeMove(shot, "clear", () => "id") as CameraShot;
    expect(cleared.keys).toBeUndefined();
    expect(cleared.frame).toEqual({ ...shot.frame, roll: 12 });
  });
  test("unpinShot puts the key positions into the path", () => {
    const shot = pinned();
    const result = unpinShot(shot);
    expect(cameraShotSchema.safeParse(result).success).toBe(true);
    expect(isPinnedShot(result)).toBe(false);
    expect(result.path).toEqual(shot.keys!.map(key => key.position!));
    expect(result.frame.position).toEqual(shot.keys![0]!.position!);
    expect(result.frame.target).toEqual(shot.keys![0]!.target!);
    expect(result.aimEnd).toEqual(shot.keys![3]!.target!);
    expect(result.keys!.map(key => [key.at, key.focal, key.pan, key.tilt, key.roll])).toEqual([[0, 35, 0, 0, 0], [0.3, 50, 0, 0, 10], [0.65, 28, 0, 0, -5], [1, 40, 0, 0, 0]]);
    expect(result.keys!.every(key => !key.position && !key.target)).toBe(true);
    // 再固定一次：关键点时刻的机位回到原来的位置（起止两端完全一致）。
    const again = pinShot(result, { createId: () => crypto.randomUUID() });
    expectVec(again.keys![0]!.position!, shot.keys![0]!.position!, "round trip start", 1e-9);
    expectVec(again.keys!.at(-1)!.position!, shot.keys![3]!.position!, "round trip end", 1e-9);
  });
  test("add / set / remove / move pinned keys", () => {
    const shot = pinned();
    const before = getPinnedPose(shot, 0.5)!;
    const added = addPinnedKey(shot, 0.5, "mid");
    expect(added.keys!.map(key => key.id)).toEqual(["k0", "k1", "mid", "k2", "k3"]);
    const after = getPinnedPose(added, 0.5)!;
    expectVec(after.position, before.position, "added position", 1e-9);
    expectNear(after.focalLength, before.focalLength, "added focal", 1e-9);
    expect(addPinnedKey(shot, 0.30001, "near")).toBe(shot);
    const moved = setPinnedKeyPose(shot, "k0", { position: { x: 5, y: 2, z: 5 }, target: { x: 0, y: 1, z: 0 }, focalLength: 60, roll: 7 });
    expect(moved.frame).toEqual({ position: { x: 5, y: 2, z: 5 }, target: { x: 0, y: 1, z: 0 }, focalLength: 60 });
    expect(moved.keys![0]!.roll).toBe(7);
    expect(cameraShotSchema.safeParse(moved).success).toBe(true);
    expect(setPinnedKeyPose(shot, "k1", { position: { x: 1, y: 1, z: 1 }, target: { x: 1, y: 1, z: 1 } })).toBe(shot);
    expect(removePinnedKey(shot, "k2").keys!.map(key => key.id)).toEqual(["k0", "k1", "k3"]);
    // 第一个关键点也能删：之后从新的第一个关键点的画面开始，frame跟着同步。
    const headless = removePinnedKey(shot, "k0");
    expect(headless.keys!.map(key => key.id)).toEqual(["k1", "k2", "k3"]);
    expect(headless.frame).toEqual({ position: shot.keys![1]!.position!, target: shot.keys![1]!.target!, focalLength: 50 });
    expect(cameraShotSchema.safeParse(headless).success).toBe(true);
    // 只剩一个关键点时不能删。
    const single = { ...shot, keys: shot.keys!.slice(2, 3) };
    expect(removePinnedKey(single, "k2")).toBe(single);
    expect(removePinnedKey(shot, "nope")).toBe(shot);
    // 任何关键点都能在镜头段里挪，关键点按时间重新排好；撞上别的关键点的时刻不行。
    expect(movePinnedKey(shot, "k2", 0.3)).toBe(shot);
    expect(movePinnedKey(shot, "k2", 0.30005)).toBe(shot);
    expect(movePinnedKey(shot, "k2", 0.9).keys!.map(key => key.at)).toEqual([0, 0.3, 0.9, 1]);
    const late = movePinnedKey(shot, "k0", 0.2);
    expect(late.keys!.map(key => [key.id, key.at])).toEqual([["k0", 0.2], ["k1", 0.3], ["k2", 0.65], ["k3", 1]]);
    expect(late.frame).toEqual(shot.frame);
    expect(cameraShotSchema.safeParse(late).success).toBe(true);
    const crossed = movePinnedKey(shot, "k3", 0.1);
    expect(crossed.keys!.map(key => key.id)).toEqual(["k0", "k3", "k1", "k2"]);
    expect(cameraShotSchema.safeParse(crossed).success).toBe(true);
    // 挪到镜头段之外会收进0–1。
    expect(movePinnedKey(shot, "k3", 1.5).keys!.at(-1)!.at).toBe(1);
  });
  test("a first key after the start holds its pose before it, like the desk", () => {
    const shot = movePinnedKey(pinned(), "k0", 0.2);
    for (const at of [0, 0.1, 0.2]) {
      const pose = getPinnedPose(shot, at)!;
      expectVec(pose.position, shot.keys![0]!.position!, `position@${at}`, 1e-12);
      expectVec(pose.target, shot.keys![0]!.target!, `target@${at}`, 1e-12);
      expectNear(pose.focalLength, 35, `focal@${at}`, 1e-9);
    }
    expectVec(sampleCameraTake(shot, 0).position, shot.frame.position, "sampleCameraTake@0", 1e-12);
  });
  test("updateCameraTake keeps frame equal to the pose at 0 (the first key's pose) and adds no start key", () => {
    const shot = { ...pinned(), frame: { position: { x: 9, y: 9, z: 9 }, target: { x: 0, y: 0, z: 0 }, focalLength: 12 } };
    const camera: SceneCamera = { id: "c", name: "c", frame: shot.frame, shots: [shot] };
    const updated = updateCameraTake(camera, "p", take => ({ ...take, keys: take.keys!.slice(1) }));
    const result = cameraTrackSchema.parse(updated).shots![0]!;
    expect(result.keys!.map(key => key.id)).toEqual(["k1", "k2", "k3"]);
    expect(result.keys![0]!.at).toBe(0.3);
    expect(result.frame).toEqual({ position: shot.keys![1]!.position!, target: shot.keys![1]!.target!, focalLength: 50 });
    const resynced = cameraTrackSchema.parse(updateCameraTake(camera, "p", take => take)).shots![0]!;
    expect(resynced.frame).toEqual({ position: shot.keys![0]!.position!, target: shot.keys![0]!.target!, focalLength: 35 });
  });
  test("splitting before the first key keeps a single-key head that holds", () => {
    const shot = movePinnedKey(pinned(), "k0", 0.5);
    const camera: SceneCamera = { id: "c", name: "c", frame: shot.frame, shots: [shot] };
    const [head, tail] = cameraTrackSchema.parse(splitCameraShot(camera, "p", 3, "q")).shots!;
    expect(head!.keys!.length).toBe(1);
    expectVec(getPinnedPose(head!, 0)!.position, shot.keys!.find(key => key.id === "k1")!.position!, "head hold", 1e-9);
    expect(isPinnedShot(tail)).toBe(true);
  });
  test("getShotKeyValues on a pinned shot gives the interpolated lens with pan/tilt 0", () => {
    const values = getShotKeyValues(pinned(), 0.3);
    expect(values).toEqual({ focal: values.focal, pan: 0, tilt: 0, roll: 10 });
    expectNear(values.focal, 50, "focal", 1e-9);
  });
  test("tracking does not apply inside a pinned shot", () => {
    const shot = pinned();
    const camera: SceneCamera = { id: "c", name: "c", frame: shot.frame, shots: [shot], track: { mode: "aim", point: { x: 50, y: 0, z: 50 } } };
    expect(getCameraTrackingAt(camera, 3)).toBeUndefined();
    expect(getCameraTrackingAt(camera, 7)).toEqual(camera.track);
    const pose = sampleSceneCamera(camera, 2, () => ({ x: 50, y: 0, z: 50 }));
    expectVec(pose.target, shot.keys![0]!.target!, "target", 1e-9);
  });
  test("route points follow the pinned interpolation", () => {
    const route = getShotRoutePoints(pinned(), 8)!;
    expect(route.length).toBe(9);
    expectVec(route[0]!, { x: 0, y: 1.6, z: 6 }, "start", 1e-12);
    expectVec(route[8]!, { x: 2.5, y: 2.2, z: 3 }, "end", 1e-12);
    expect(getShotRoutePoints({ frame: pinned().frame })).toBeUndefined();
  });
});

describe("viewfinder gestures on a pinned key (applyPinnedKeyGesture)", () => {
  const view = (shot: CameraShot, at: number) => toFrame(sampleCameraTake(shot, at));
  const toFrame = (pose: CameraPose) => ({ position: pose.position, target: pose.target, focalLength: pose.focalLength, ...(pose.roll ? { roll: pose.roll } : {}) });
  test("fly moves position and target together, look direction kept", () => {
    const shot = pinned();
    const from = view(shot, 0.3);
    const to = flyCamera(from, 1.5, -0.5, 0.25);
    const result = applyPinnedKeyGesture(shot, "k1", from, to);
    const move = minus(to.position, from.position);
    const key = result.keys!.find(item => item.id === "k1")!, old = shot.keys![1]!;
    expectVec(key.position!, { x: old.position!.x + move.x, y: old.position!.y + move.y, z: old.position!.z + move.z }, "position", 1e-9);
    expectVec(minus(key.target!, key.position!), minus(old.target!, old.position!), "look offset", 1e-9);
    expect(key.focal).toBe(old.focal);
    expect(key.roll).toBe(old.roll);
    expect(result.keys!.filter(item => item.id !== "k1")).toEqual(shot.keys!.filter(item => item.id !== "k1"));
    expect(cameraShotSchema.safeParse(result).success).toBe(true);
  });
  test("turning rotates the target around the position and keeps its distance", () => {
    const shot = pinned();
    const from = view(shot, 0.65);
    const to = lookCamera(from, 20 * Math.PI / 180, -10 * Math.PI / 180);
    const key = applyPinnedKeyGesture(shot, "k2", from, to).keys!.find(item => item.id === "k2")!, old = shot.keys![2]!;
    expectVec(key.position!, old.position!, "position", 1e-12);
    const offset = minus(key.target!, key.position!), before = minus(old.target!, old.position!);
    expectNear(Math.hypot(offset.x, offset.y, offset.z), Math.hypot(before.x, before.y, before.z), "distance", 1e-9);
    const yaw = (v: V) => Math.atan2(v.x, -v.z) * 180 / Math.PI, pitch = (v: V) => Math.asin(unit(v).y) * 180 / Math.PI;
    expectNear(yaw(offset) - yaw(before), 20, "yaw", 1e-6);
    expectNear(pitch(offset) - pitch(before), -10, "pitch", 1e-6);
    // 播放头正好在关键点上时，结果就是取景窗里看到的画面。
    expectVec(unit(offset), unit(minus(to.target, to.position)), "matches the viewfinder", 1e-9);
  });
  test("wheel scales the focal, Q/E adds roll (absolute, past a full turn)", () => {
    const shot = { ...pinned(), keys: pinned().keys!.map(key => key.id === "k3" ? { ...key, roll: 350 } : key) };
    const from = view(shot, 1);
    const zoomed = applyPinnedKeyGesture(shot, "k3", from, zoomCamera(from, 1.5)).keys!.find(item => item.id === "k3")!;
    expectNear(zoomed.focal, 60, "focal", 1e-9);
    expect(zoomed.position).toEqual(shot.keys![3]!.position!);
    const rolled = applyPinnedKeyGesture(shot, "k3", from, rollCamera(from, 25)).keys!.find(item => item.id === "k3")!;
    expectNear(rolled.roll, 375, "roll", 1e-6);
  });
  test("a key on a plain shot: pinShot then the gesture, in one edit", () => {
    const shot = oldShot();
    const from = view(shot, 0.3);
    const to = flyCamera(from, 1, 0, 0);
    const result = applyPinnedKeyGesture(pinShot(shot, { createId: () => crypto.randomUUID() }), "a", from, to);
    expect(isPinnedShot(result)).toBe(true);
    expect(cameraShotSchema.safeParse(result).success).toBe(true);
    expectVec(getPinnedPose(result, 0.3)!.position, to.position, "moved key", 1e-9);
    expectVec(getPinnedPose(result, 0.8)!.position, sampleCameraTake(shot, 0.8).position, "other key unchanged", 1e-9);
  });
  test("not pinned or unknown key: unchanged", () => {
    const shot = pinned(), from = view(shot, 0), to = flyCamera(from, 1, 0, 0);
    expect(applyPinnedKeyGesture(shot, "nope", from, to)).toBe(shot);
    const plain = oldShot();
    expect(applyPinnedKeyGesture(plain, "a", from, to)).toBe(plain);
  });
});

describe("camera-view keyframe stamping (stampPinnedKey)", () => {
  test("static 0-key shot stamps a single pinned key without phantom start/end keys", () => {
    const plain: CameraShot = { id: "s1", start: 0, end: 3, frame: { position: { x: 0, y: 1.6, z: 5 }, target: { x: 0, y: 1.4, z: 0 }, focalLength: 35 } };
    const pose1 = { position: { x: 2, y: 2.0, z: 4 }, target: { x: 0, y: 1.4, z: 0 }, focalLength: 50, roll: 5 };
    const step1 = stampPinnedKey(plain, 0, pose1, { id: "k1" })!;
    expect(isPinnedShot(step1.take)).toBe(true);
    expect(step1.keyId).toBe("k1");
    expect(step1.take.keys!.length).toBe(1);
    expect(cameraShotSchema.safeParse(step1.take).success).toBe(true);
    expectVec(step1.take.keys![0]!.position!, pose1.position, "k1.pos", 1e-9);
    // Stamp key #2 at t=0.5 -> only 2 keys total, no phantom end key pulling back to pose1!
    const pose2 = { position: { x: -2, y: 1.8, z: 3 }, target: { x: 0, y: 1.4, z: 0 }, focalLength: 35, roll: 0 };
    const step2 = stampPinnedKey(step1.take, 0.5, pose2, { id: "k2" })!;
    expect(step2.take.keys!.length).toBe(2);
    expect(cameraShotSchema.safeParse(step2.take).success).toBe(true);
    // Holds pose2 after 0.5 instead of snapping back to pose1 at 1.0
    expectVec(getPinnedPose(step2.take, 1)!.position, pose2.position, "holds pose2 at end", 1e-9);
  });
  test("updates existing pinned key at matching time without disturbing other keys", () => {
    const base = pinned();
    const updatedPose = { position: { x: 3.5, y: 2.5, z: 2.0 }, target: { x: 0, y: 1.5, z: 0 }, focalLength: 65, roll: 12 };
    const res = stampPinnedKey(base, 0.3, updatedPose)!;
    expect(res.keyId).toBe("k1");
    expect(res.take.keys!.length).toBe(base.keys!.length);
    expectVec(res.take.keys!.find(k => k.id === "k1")!.position!, updatedPose.position, "k1 updated", 1e-9);
    expectVec(res.take.keys!.find(k => k.id === "k0")!.position!, base.keys![0]!.position!, "k0 untouched", 1e-12);
    expectVec(res.take.keys!.find(k => k.id === "k3")!.position!, base.keys![3]!.position!, "k3 untouched", 1e-12);
  });
  test("static shot with plain keys preserves existing keys without adding phantom endpoints", () => {
    const plain: CameraShot = {
      id: "s2", start: 0, end: 4,
      frame: { position: { x: 0, y: 1.6, z: 5 }, target: { x: 0, y: 1.4, z: 0 }, focalLength: 35 },
      keys: [{ id: "a", at: 0.25, focal: 50, pan: 10, tilt: 0, roll: 0 }],
    };
    const nextPose = { position: { x: 1, y: 2.2, z: 4 }, target: { x: 0, y: 1.4, z: 0 }, focalLength: 50, roll: 0 };
    const res = stampPinnedKey(plain, 0.25, nextPose, { keyId: "a" })!;
    expect(isPinnedShot(res.take)).toBe(true);
    expect(res.take.keys!.length).toBe(1);
    expect(res.keyId).toBe("a");
    expectVec(res.take.keys![0]!.position!, nextPose.position, "updated a", 1e-9);
    expect(cameraShotSchema.safeParse(res.take).success).toBe(true);
  });
  test("plain shot with path preserves motion endpoints via pinShot and writes stamped pose", () => {
    const moved = oldShot();
    const stampedPose = { position: { x: 4, y: 3, z: 4 }, target: { x: 0, y: 1.2, z: 0 }, focalLength: 28, roll: -5 };
    const res = stampPinnedKey(moved, 0.5, stampedPose, { createId: () => crypto.randomUUID() })!;
    expect(isPinnedShot(res.take)).toBe(true);
    expect(cameraShotSchema.safeParse(res.take).success).toBe(true);
    expectVec(getPinnedPose(res.take, 0.5)!.position, stampedPose.position, "stamped mid", 1e-9);
    expectVec(getPinnedPose(res.take, 0)!.position, sampleCameraTake(moved, 0).position, "start preserved", 1e-9);
    expectVec(getPinnedPose(res.take, 1)!.position, sampleCameraTake(moved, 1).position, "end preserved", 1e-9);
  });
  test("rejects coincident position and target", () => {
    const p = { x: 1, y: 2, z: 3 };
    expect(stampPinnedKey(pinned(), 0.5, { position: p, target: p, focalLength: 35, roll: 0 })).toBeUndefined();
  });
});

describe("shot list wording", () => {
  const camera: SceneCamera = { id: "c", name: "机位", frame: pinned().frame };
  test("a moving pinned shot is not 固定", () => {
    const text = describeMovement(camera, pinned());
    expect(text).toContain("移动/推拉");
    expect(text).toContain("变焦");
    expect(text).toContain("斜角");
    expect(text).not.toBe("固定");
  });
  test("pinned pan in place, orbit, still", () => {
    const base = pinned();
    const still = { ...base, keys: base.keys!.map(key => ({ ...key, position: base.keys![0]!.position, target: base.keys![0]!.target, focal: 35, roll: 0 })) };
    expect(describeMovement(camera, still)).toBe("固定");
    const pan = { ...still, keys: still.keys!.map((key, index) => ({ ...key, target: { x: index, y: 1.4, z: 0 } })) };
    expect(describeMovement(camera, pan)).toBe("摇");
    const orbit = { ...still, keys: still.keys!.map((key, index) => ({ ...key, position: { x: 6 * Math.sin(index * 0.3), y: 1.6, z: 6 * Math.cos(index * 0.3) } })) };
    expect(describeMovement(camera, orbit)).toBe("移动/推拉");
    expect(describeMovement(camera, { ...still, shake: 0.4 })).toBe("手持");
  });
});
