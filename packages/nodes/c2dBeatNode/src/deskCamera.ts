import type { DeskCamera, DeskInterpolation, DeskKeyframe, Vec3 } from "@toonflow/node-shared/c2dCameraEdit";

// Camera gestures and keyframe edits of the previs desk. Y-up world in metres, vertical fov in degrees, roll in degrees
// (positive = picture tilts right, as job_scene's rotateZ(-roll)). Gesture math adapted from TrumanMap cameraDocument.ts.

export type Framing = { position: Vec3; target: Vec3; fov: number; roll: number };

export const deskLimits = { minFov: 5, maxFov: 120, maxRoll: 180, minTargetDistance: 0.05, maxKeyframes: 60 };

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => {
  const n = norm(a);
  return n > 1e-9 ? scale(a, 1 / n) : [0, 0, 1];
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** Long edge = 36 mm, as camera_moves.vfov and the patch record. */
export function focalFromFov(fov: number, aspect: number) {
  return 36 / (2 * Math.max(aspect, 1) * Math.tan(fov * Math.PI / 360));
}

export function fovFromFocal(focal: number, aspect: number) {
  return 2 * Math.atan(36 / (2 * focal * Math.max(aspect, 1))) * 180 / Math.PI;
}

export function framingOfCamera(camera: DeskCamera): Framing {
  return { position: [...camera.pos], target: [...camera.look], fov: camera.fov, roll: camera.roll ?? 0 };
}

export function framingOfKeyframe(key: DeskKeyframe): Framing {
  return { position: [...key.position], target: [...key.target], fov: key.fov, roll: key.roll };
}

/** Same rounding as the patch record (make_record rounds every number to 4 places). */
export function keyframeOf(t: number, framing: Framing): DeskKeyframe {
  return {
    t: round4(t),
    position: framing.position.map(round4) as Vec3,
    target: framing.target.map(round4) as Vec3,
    fov: round4(framing.fov),
    roll: round4(framing.roll),
  };
}

/** Forward, picture-right and picture-up (roll applied) and the distance to the target. */
export function cameraBasis(framing: Framing) {
  const offset = sub(framing.target, framing.position);
  const forward = unit(offset);
  const side = cross(forward, [0, 1, 0]);
  const right = norm(side) > 1e-6 ? unit(side) : ([1, 0, 0] as Vec3);
  const up = cross(right, forward);
  const r = framing.roll * Math.PI / 180;
  return {
    forward,
    right,
    up,
    screenRight: add(scale(right, Math.cos(r)), scale(up, -Math.sin(r))),
    screenUp: add(scale(right, Math.sin(r)), scale(up, Math.cos(r))),
    distance: Math.max(1e-6, norm(offset)),
  };
}

/** Pan/tilt from a fixed position: yaw > 0 turns right, pitch > 0 tilts up (radians); tilt stops at ±88°. */
export function lookCamera(framing: Framing, yaw: number, pitch: number): Framing {
  const { forward, distance } = cameraBasis(framing);
  const limit = 88 * Math.PI / 180;
  const nextPitch = clamp(Math.asin(clamp(forward[1], -1, 1)) + pitch, -limit, limit);
  const nextHeading = Math.atan2(forward[0], forward[2]) - yaw;
  const direction: Vec3 = [Math.cos(nextPitch) * Math.sin(nextHeading), Math.sin(nextPitch), Math.cos(nextPitch) * Math.cos(nextHeading)];
  return { ...framing, target: add(framing.position, scale(direction, distance)) };
}

/** Truck/pedestal along the picture's right/up and dolly along the view (metres); the target moves along. */
export function moveCamera(framing: Framing, right: number, up: number, forward = 0): Framing {
  const basis = cameraBasis(framing);
  const delta = add(add(scale(basis.screenRight, right), scale(basis.screenUp, up)), scale(basis.forward, forward));
  return { ...framing, position: add(framing.position, delta), target: add(framing.target, delta) };
}

/** WASD flight: forward along the level view, right along the level picture-right, lift straight up (metres). */
export function flyCamera(framing: Framing, forward: number, right: number, lift: number): Framing {
  const basis = cameraBasis(framing);
  const level = Math.hypot(basis.forward[0], basis.forward[2]) > 1e-6 ? unit([basis.forward[0], 0, basis.forward[2]]) : unit([basis.up[0], 0, basis.up[2]]);
  const delta = add(add(scale(level, forward), scale(basis.right, right)), [0, lift, 0]);
  return { ...framing, position: add(framing.position, delta), target: add(framing.target, delta) };
}

export function rollCamera(framing: Framing, degrees: number): Framing {
  const value = (((framing.roll + degrees + 180) % 360) + 360) % 360 - 180;
  return { ...framing, roll: value };
}

/** Zoom keeps the position: the focal length is multiplied by `factor`, then held inside the patch's fov range. */
export function zoomCamera(framing: Framing, factor: number, aspect: number): Framing {
  const focal = focalFromFov(framing.fov, aspect) * (Number.isFinite(factor) && factor > 0 ? factor : 1);
  return { ...framing, fov: clamp(fovFromFocal(focal, aspect), deskLimits.minFov, deskLimits.maxFov) };
}

// ---- Keyframes (always kept sorted by t) ----

export function keyframeIndexAt(keyframes: readonly DeskKeyframe[], t: number, tolerance: number) {
  return keyframes.findIndex(key => Math.abs(key.t - t) <= tolerance);
}

export function upsertKeyframe(keyframes: readonly DeskKeyframe[], key: DeskKeyframe, tolerance: number) {
  const rest = keyframes.filter(item => Math.abs(item.t - key.t) > tolerance);
  return [...rest, key].sort((a, b) => a.t - b.t);
}

export function removeKeyframe(keyframes: readonly DeskKeyframe[], t: number, tolerance: number) {
  return keyframes.filter(item => Math.abs(item.t - t) > tolerance);
}

const sameNumber = (a: number, b: number) => Math.abs(a - b) <= 1e-4;
const sameVector = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => sameNumber(v, b[i]!));

export function sameKeyframes(a: readonly DeskKeyframe[], b: readonly DeskKeyframe[]) {
  return a.length === b.length && a.every((key, i) => {
    const other = b[i]!;
    return sameNumber(key.t, other.t) && sameVector(key.position, other.position) && sameVector(key.target, other.target)
      && sameNumber(key.fov, other.fov) && sameNumber(key.roll, other.roll);
  });
}

/** Early, readable copy of the record rules; the sidecar's keyframeErrors stay authoritative. */
export function checkKeyframes(keyframes: readonly DeskKeyframe[], tMin: number, tMax: number) {
  const errors: string[] = [];
  if (keyframes.length > deskLimits.maxKeyframes) errors.push(`关键帧最多 ${deskLimits.maxKeyframes} 个，现在有 ${keyframes.length} 个`);
  keyframes.forEach((key, i) => {
    const label = `第 ${i + 1} 个关键帧`;
    const numbers = [key.t, ...key.position, ...key.target, key.fov, key.roll];
    if (!numbers.every(Number.isFinite)) errors.push(`${label}有非法数值`);
    if (i > 0 && key.t <= keyframes[i - 1]!.t) errors.push(`${label}的时间没有晚于上一个`);
    if (key.t < tMin - 1e-4 || key.t > tMax + 1e-4) errors.push(`${label}不在本镜时间范围内`);
    if (norm(sub(key.target, key.position)) < deskLimits.minTargetDistance) errors.push(`${label}的注视点离机位太近（不到 5 厘米）`);
    if (key.fov < deskLimits.minFov || key.fov > deskLimits.maxFov) errors.push(`${label}的视角超出 ${deskLimits.minFov}–${deskLimits.maxFov} 度`);
    if (Math.abs(key.roll) > deskLimits.maxRoll) errors.push(`${label}的横滚超出 ±180 度`);
  });
  return errors;
}

/** One keyframe per whole second from t0 plus the last time, picked from cameras on `times` (no smoothing). */
export function seedKeyframesFrom(times: readonly number[], cameras: readonly DeskCamera[]) {
  if (!times.length || cameras.length !== times.length) return [];
  const t0 = times[0]!;
  const picks = new Set<number>([0, times.length - 1]);
  for (let second = 1; t0 + second < times[times.length - 1]!; second++) {
    let best = 0;
    for (let i = 1; i < times.length; i++) if (Math.abs(times[i]! - t0 - second) < Math.abs(times[best]! - t0 - second)) best = i;
    picks.add(best);
  }
  return [...picks].sort((a, b) => a - b).map(i => keyframeOf(times[i]!, framingOfCamera(cameras[i]!)));
}

// ---- Unapplied draft, kept in this browser ----

export type DeskDraft = { keyframes: DeskKeyframe[]; interpolation: DeskInterpolation; basePatchSha: string | null; savedAt: string };

export function deskDraftKey(projectId: string, shotId: string) {
  return `c2dDesk:${projectId}:${shotId}`;
}

export function loadDeskDraft(projectId: string, shotId: string): DeskDraft | null {
  try {
    const raw = window.localStorage.getItem(deskDraftKey(projectId, shotId));
    const draft = raw ? JSON.parse(raw) as DeskDraft : null;
    return draft && Array.isArray(draft.keyframes) ? draft : null;
  } catch {
    return null;
  }
}

export function saveDeskDraft(projectId: string, shotId: string, draft: Omit<DeskDraft, "savedAt">) {
  try {
    window.localStorage.setItem(deskDraftKey(projectId, shotId), JSON.stringify({ ...draft, savedAt: new Date().toISOString() }));
  } catch {
    // Storage full or blocked: the draft only lives in memory then.
  }
}

export function clearDeskDraft(projectId: string, shotId: string) {
  try {
    window.localStorage.removeItem(deskDraftKey(projectId, shotId));
  } catch {
    // ignore storage errors
  }
}
