import type { DeskCamera, DeskKeyframe, Vec3 } from "@code2verse/node-shared/c2dCameraEdit";

// Camera gestures and keyframe edits of the previs desk. Y-up world in metres, vertical fov in degrees, roll in degrees
// (positive = picture tilts right, as job_scene's rotateZ(-roll)). Gesture math adapted from TrumanMap cameraDocument.ts.

export type Framing = { position: Vec3; target: Vec3; fov: number; roll: number };

export const deskLimits = { minFov: 5, maxFov: 120, maxRoll: 180, minTargetDistance: 0.05, maxKeyframes: 60 };
// Stage 03 V4 previs: 24 mm vertical sensor, focal 14–240 mm -> vertical FOV ≈ 5.73°–81.20° (v4_camera_common.py).
export const v4DeskLimits = { minFov: 5.73, maxFov: 81.2 };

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

/** Long edge = 36 mm, as camera_moves.vfov and the patch record (or 24 mm vertical sensor when `v4` is true). */
export function focalFromFov(fov: number, aspect: number, v4 = false) {
  if (v4) return 24 / (2 * Math.tan(fov * Math.PI / 360));
  return 36 / (2 * Math.max(aspect, 1) * Math.tan(fov * Math.PI / 360));
}

export function fovFromFocal(focal: number, aspect: number, v4 = false) {
  if (v4) return 2 * Math.atan(24 / (2 * focal)) * 180 / Math.PI;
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
export function zoomCamera(framing: Framing, factor: number, aspect: number, v4 = false): Framing {
  const focal = focalFromFov(framing.fov, aspect, v4) * (Number.isFinite(factor) && factor > 0 ? factor : 1);
  const lo = v4 ? v4DeskLimits.minFov : deskLimits.minFov;
  const hi = v4 ? v4DeskLimits.maxFov : deskLimits.maxFov;
  return { ...framing, fov: clamp(fovFromFocal(focal, aspect, v4), lo, hi) };
}

// ---- Whole-shot changes: the same change on every keyframe, so the shot keeps its own move ----

export type Lens = { aspect: number; v4: boolean };

const headingOf = (forward: Vec3) => Math.atan2(forward[0], forward[2]);
const pitchOf = (forward: Vec3) => Math.asin(clamp(forward[1], -1, 1));

/** `pose` changed the way `from` became `to`: the same shift in the room, turn, zoom, roll and distance. */
export function carryFraming(pose: Framing, from: Framing, to: Framing, lens: Lens): Framing {
  const a = cameraBasis(from), b = cameraBasis(to);
  const turned = lookCamera(pose, headingOf(a.forward) - headingOf(b.forward), pitchOf(b.forward) - pitchOf(a.forward));
  const { forward, distance } = cameraBasis(turned);
  const position = add(pose.position, sub(to.position, from.position));
  const zoom = focalFromFov(to.fov, lens.aspect, lens.v4) / focalFromFov(from.fov, lens.aspect, lens.v4);
  const next = { position, target: add(position, scale(forward, distance * b.distance / a.distance)), fov: pose.fov, roll: pose.roll };
  return rollCamera(Math.abs(zoom - 1) > 1e-6 ? zoomCamera(next, zoom, lens.aspect, lens.v4) : next, to.roll - from.roll);
}

/** One spoken or clicked change. `sign`: up, closer, right, longer lens = 1. `gradual`: grows over the shot from none. */
export type CameraEdit = {
  kind: "raise" | "closer" | "right" | "pan" | "tilt" | "roll" | "orbit" | "zoom" | "level" | "size" | "lens" | "still";
  sign?: 1 | -1;
  /** Metres, degrees, times or millimetres; without it a step that suits the distance to the subject. */
  amount?: number;
  /** Scales that step: 0.5 a touch, 2.2 a lot. */
  strength?: number;
  gradual?: boolean;
};

/** The size of a change in its own unit: metres, degrees, times, or (level, size, lens) the value to reach. */
export function editAmount(edit: CameraEdit, pose: Framing) {
  const { distance } = cameraBasis(pose);
  // The floor and the subject end a move early; what is said (and done) is what is left of it.
  if (edit.kind === "raise" && edit.sign === -1) return Math.min(edit.amount ?? Math.min(editStep(edit, distance), pose.position[1] / 2), Math.max(0, pose.position[1] - 0.1));
  if (edit.kind === "closer" && edit.sign !== -1) return Math.min(edit.amount ?? editStep(edit, distance), Math.max(0, distance - 0.5));
  return edit.amount ?? editStep(edit, distance);
}

function editStep(edit: CameraEdit, distance: number) {
  const k = edit.strength ?? 1;
  switch (edit.kind) {
    case "raise": return clamp(distance * 0.12, 0.15, 0.6) * k;
    case "closer": return clamp(distance * (edit.gradual ? 0.16 : 0.2), 0.3, 2) * k;
    case "right": return clamp(distance * 0.12, 0.2, 1) * k;
    case "orbit": return (edit.gradual ? 30 : 20) * k;
    case "zoom": return 1 + 0.25 * k;
    case "roll": return 8 * k;
    default: return 6 * k;
  }
}

/** One framing with `share` (0–1) of the change. Height keeps looking at the subject; closer stops half a metre away. */
function editFraming(pose: Framing, edit: CameraEdit, amount: number, share: number, lens: Lens): Framing {
  const by = (edit.sign ?? 1) * amount * share;
  const { forward, distance } = cameraBasis(pose);
  const rad = by * Math.PI / 180;
  switch (edit.kind) {
    case "raise": return { ...pose, position: [pose.position[0], Math.max(0.1, pose.position[1] + by), pose.position[2]] };
    case "level": return { ...pose, position: [pose.position[0], Math.max(0.2, pose.target[1] + amount), pose.position[2]] };
    case "closer": {
      const step = Math.min(by, Math.max(0, distance - 0.5));
      return Math.abs(forward[1]) > 0.7 ? moveCamera(pose, 0, 0, step) : flyCamera(pose, step, 0, 0);
    }
    case "right": return flyCamera(pose, 0, by, 0);
    case "pan": return lookCamera(pose, rad, 0);
    case "tilt": return lookCamera(pose, 0, rad);
    case "roll": return rollCamera(pose, by);
    case "orbit": {
      const [x, , z] = sub(pose.position, pose.target);
      const c = Math.cos(rad), s = Math.sin(rad);
      return { ...pose, position: [pose.target[0] + x * c + z * s, pose.position[1], pose.target[2] - x * s + z * c] };
    }
    case "zoom": return zoomCamera(pose, amount ** ((edit.sign ?? 1) * share), lens.aspect, lens.v4);
    case "lens": return zoomCamera(pose, amount / focalFromFov(pose.fov, lens.aspect, lens.v4), lens.aspect, lens.v4);
    case "size": return { ...pose, position: sub(pose.target, scale(forward, Math.max(0.5, amount / (2 * Math.tan(pose.fov * Math.PI / 360))))) };
    case "still": return pose;
  }
}

/** The change on every pose of a path; `share` runs from 0 at t0 to 1 at t1 for a gradual one. */
export function editPath<T extends { t: number }>(rows: readonly T[], read: (row: T) => Framing, edit: CameraEdit, amount: number, span: { t0: number; t1: number }, lens: Lens) {
  return rows.map(row => ({ t: row.t, framing: editFraming(read(row), edit, amount, edit.gradual ? clamp((row.t - span.t0) / Math.max(1e-6, span.t1 - span.t0), 0, 1) : 1, lens) }));
}

export function mixFraming(a: Framing, b: Framing, u: number): Framing {
  const mix = (x: number, y: number) => x + (y - x) * u;
  const vec = (x: Vec3, y: Vec3): Vec3 => [mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2])];
  return { position: vec(a.position, b.position), target: vec(a.target, b.target), fov: mix(a.fov, b.fov), roll: mix(a.roll, b.roll) };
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
export function checkKeyframes(keyframes: readonly DeskKeyframe[], tMin: number, tMax: number, v4 = false) {
  const errors: string[] = [];
  const minFov = v4 ? v4DeskLimits.minFov : deskLimits.minFov;
  const maxFov = v4 ? v4DeskLimits.maxFov : deskLimits.maxFov;
  if (keyframes.length > deskLimits.maxKeyframes) errors.push(`关键帧最多 ${deskLimits.maxKeyframes} 个，现在有 ${keyframes.length} 个`);
  keyframes.forEach((key, i) => {
    const label = `第 ${i + 1} 个关键帧`;
    const numbers = [key.t, ...key.position, ...key.target, key.fov, key.roll];
    if (!numbers.every(Number.isFinite)) errors.push(`${label}有非法数值`);
    if (i > 0 && key.t <= keyframes[i - 1]!.t) errors.push(`${label}的时间没有晚于上一个`);
    if (key.t < tMin - 1e-4 || key.t > tMax + 1e-4) errors.push(`${label}不在本镜时间范围内`);
    if (norm(sub(key.target, key.position)) < deskLimits.minTargetDistance) errors.push(`${label}的注视点离机位太近（不到 5 厘米）`);
    if (key.fov < minFov - 0.01 || key.fov > maxFov + 0.01) errors.push(`${label}的视角超出 ${minFov}–${maxFov} 度`);
    if (Math.abs(key.roll) > deskLimits.maxRoll) errors.push(`${label}的横滚超出 ±180 度`);
  });
  return errors;
}

/**
 * One keyframe per whole second from t0 plus the last time, picked from cameras on `times` (no smoothing). A camera that
 * never moves is one keyframe, and a whole second right before the end is left out: both would only get in the way.
 */
export function seedKeyframesFrom(times: readonly number[], cameras: readonly DeskCamera[]) {
  if (!times.length || cameras.length !== times.length) return [];
  const first = keyframeOf(times[0]!, framingOfCamera(cameras[0]!));
  if (cameras.every(camera => sameKeyframes([keyframeOf(first.t, framingOfCamera(camera))], [first]))) return [first];
  const t0 = times[0]!;
  const picks = new Set<number>([0, times.length - 1]);
  for (let second = 1; t0 + second < times[times.length - 1]! - 0.3; second++) {
    let best = 0;
    for (let i = 1; i < times.length; i++) if (Math.abs(times[i]! - t0 - second) < Math.abs(times[best]! - t0 - second)) best = i;
    picks.add(best);
  }
  return [...picks].sort((a, b) => a - b).map(i => keyframeOf(times[i]!, framingOfCamera(cameras[i]!)));
}

// ---- Unapplied draft, kept in this browser ----
// Lives in node-shared since the stage bar's write-back sheet (TrumanMap board -> 03) saves drafts for the desk too.
export { clearDeskDraft, deskDraftKey, loadDeskDraft, saveDeskDraft, type DeskDraft } from "@code2verse/node-shared/c2dCameraEdit";
