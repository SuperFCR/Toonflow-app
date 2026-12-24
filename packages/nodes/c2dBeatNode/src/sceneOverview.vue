<template>
  <div ref="root" class="sceneOverview" tabindex="0" aria-label="场景总览" :style="{ '--lensW': `${lens.w}px` }" @keydown="onKey">
    <canvas ref="canvas" class="space" :class="{ pointing: hovered && !selected }" @pointermove="onPoint" @pointerleave="hovered = ''" @pointerdown="onPress" @click="onPick" />

    <template v-if="view">
      <!-- Name tags follow the people; placed by the render loop. -->
      <div class="tags" aria-hidden="true">
        <span v-for="person in people" :key="person.id" :ref="el => keepTag(person.id, el)" class="tag"><i :style="{ background: person.color }" />{{ person.name }}</span>
      </div>
      <transition name="uiRise">
        <div v-if="selected && arrived" class="lens" :style="lensStyle" aria-hidden="true"><i /><i /><i /><i /></div>
      </transition>

      <transition name="uiRise" mode="out-in">
        <div v-if="selected" ref="panel" :key="selected.shotId" class="shotPanel">
          <div class="shotText">
            <strong>{{ nameOf(selected) }}</strong>
            <span :title="about?.(selected.shotId)?.title">{{ about?.(selected.shotId)?.title }}</span>
          </div>
          <div class="shotFacts">
            <span>{{ (selected.t1 - selected.t0).toFixed(1) }} 秒</span>
            <span>机位高 {{ selected.cameras[0]?.pos[1].toFixed(1) }} 米</span>
            <span>{{ moveOf(selected) }}</span>
            <span v-if="selected.handSet" class="live">手调过</span>
          </div>
          <p v-if="!selected.editable" class="shotWhy">{{ selected.reason || "这一镜由文字控制，调机位不会影响成片" }}</p>
          <div class="shotActions">
            <el-button size="small" text round @click="back">回到全景</el-button>
            <el-button size="small" text round @click="emit('board', selected.shotId)">在布局板里看</el-button>
            <el-button v-if="selected.editable" size="small" round class="uiInkButton" @click="emit('desk', selected.shotId)">调这个机位</el-button>
          </div>
        </div>
        <p v-else class="hint">{{ hoveredShot ? `${nameOf(hoveredShot)} · 点一下飞过去` : "拖动转一圈，点一个机位飞进去看" }}</p>
      </transition>

      <div
        ref="rail"
        class="rail"
        :class="{ moreBefore, moreAfter }"
        role="listbox"
        aria-label="这一场的镜头"
        @wheel="onRailWheel"
        @scroll.passive="measureRail"
        @transitionend="measureRail">
        <button
          v-for="shot in view.shots"
          :key="shot.shotId"
          type="button"
          role="option"
          class="railShot"
          :class="{ current: shot.shotId === selected?.shotId, hot: shot.shotId === hovered, fixed: !shot.editable }"
          :aria-selected="shot.shotId === selected?.shotId"
          :title="[nameOf(shot), about?.(shot.shotId)?.title, shot.editable ? '' : '文字控镜'].filter(Boolean).join(' · ')"
          @pointerenter="hovered = shot.shotId"
          @pointerleave="hovered = ''"
          @click="select(shot.shotId)"
        >
          <img v-if="about?.(shot.shotId)?.poster" :src="about(shot.shotId)!.poster!" alt="" loading="lazy" />
          <span class="railNo">{{ shot.label.match(/\d+/)?.[0] ?? shot.shotNo }}</span>
          <i v-if="drafts.has(shot.shotId)" class="draftDot" title="有没写回的草稿" />
          <b v-if="shot.shotId === selected?.shotId" class="railTime" :style="{ transform: `scaleX(${progress})` }" />
        </button>
      </div>
    </template>

    <transition name="uiRise">
      <div v-if="!view" class="blank">
        <template v-if="error"><p>{{ error }}</p><el-button size="small" round @click="load">再试一次</el-button></template>
        <span v-else class="uiShimmer">正在搭建场景…</span>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ElButton } from "element-plus";
import { getPrevisOverview, loadDeskDraft, type DeskCamera, type DeskFrame, type PrevisOverview, type PrevisOverviewShot, type Vec3 } from "@code2verse/node-shared/c2dCameraEdit";
import { CameraMark, DeskScene } from "./deskScene";
import { framingOfCamera, mixFraming, type Framing } from "./deskCamera";

// The whole scene as a hologram with every shot's camera in it. Choosing a shot flies the view into that camera and plays
// it; from there its camera desk is one click away. Looking only: nothing here changes the previs.

const props = defineProps<{
  projectId: string;
  locationId: string;
  /** False while another tab is shown: drawing stops. */
  active: boolean;
  /** What a shot shows, from the storyboard. */
  about?: (shotId: string) => { title: string; poster: string | null } | undefined;
}>();
const shotId = defineModel<string>("shotId", { default: "" });
const emit = defineEmits<{ desk: [shotId: string]; board: [shotId: string] }>();

const view = shallowRef<PrevisOverview | null>(null);
const error = ref("");
const hovered = ref("");
const arrived = ref(false);
const progress = ref(0);
const drafts = shallowRef(new Set<string>());
const lens = ref({ x: 0, y: 0, w: 1, h: 1 });
const rootEl = useTemplateRef<HTMLDivElement>("root");
const canvasEl = useTemplateRef<HTMLCanvasElement>("canvas");
const railEl = useTemplateRef<HTMLDivElement>("rail");
const panelEl = useTemplateRef<HTMLDivElement>("panel");
// Shots off either end of the rail: that end fades out.
const moreBefore = ref(false);
const moreAfter = ref(false);

const shotOf = (id: string) => view.value?.shots.find(shot => shot.shotId === id) ?? null;
const selected = computed(() => shotOf(shotId.value));
const hoveredShot = computed(() => shotOf(hovered.value));
const lensStyle = computed(() => ({ left: `${lens.value.x}px`, top: `${lens.value.y}px`, width: `${lens.value.w}px`, height: `${lens.value.h}px` }));
const people = computed(() => Object.entries(view.value?.characters ?? {}).map(([id, person]) => ({
  id, name: person.name || "人物", height: person.height, color: `rgb(${(person.rgb ?? [0.6, 0.7, 0.9]).map(v => Math.round(v * 255)).join(" ")})`,
})));

const tags = new Map<string, HTMLElement>();
function keepTag(id: string, el: unknown) {
  if (el instanceof HTMLElement) tags.set(id, el);
  else tags.delete(id);
}

/** 「第 1 场第 3 镜」, as on the cards. */
const nameOf = (shot: PrevisOverviewShot) => `${shot.sceneLabel ?? ""}${shot.label}`;

function moveOf(shot: PrevisOverviewShot) {
  const a = shot.cameras[0], b = shot.cameras.at(-1);
  if (!a || !b) return "";
  const metres = Math.hypot(b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]);
  return metres < 0.05 ? "机位不动" : `机位走 ${metres.toFixed(1)} 米`;
}

let request: AbortController | null = null;
async function load() {
  request?.abort();
  const controller = request = new AbortController();
  teardown();
  view.value = null;
  error.value = "";
  if (!props.projectId || !props.locationId) return;
  try {
    const data = await getPrevisOverview(props.projectId, props.locationId, controller.signal);
    if (controller !== request) return;
    if (data.unavailableReason || !data.locationData || !data.shots.length) {
      error.value = data.unavailableReason || "这一场还没有预演";
      return;
    }
    build(data);
    view.value = data;
    drafts.value = new Set(data.shots.filter(shot => loadDeskDraft(props.projectId, shot.shotId)).map(shot => shot.shotId));
    if (selected.value) flyTo(selected.value);
  } catch (err) {
    if (!controller.signal.aborted) error.value = err instanceof Error ? err.message : "场景没能打开";
  }
}
watch([() => props.projectId, () => props.locationId], load, { flush: "post" });
onMounted(load);
defineExpose({ reload: load });

function select(id: string) {
  shotId.value = id === shotId.value ? "" : id;
}
function back() {
  shotId.value = "";
}
watch(selected, (shot, before) => {
  if (!stage || shot === before) return;
  flyTo(shot);
  if (shot) railEl.value?.querySelectorAll(".railShot")[view.value!.shots.indexOf(shot)]?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
});

function measureRail() {
  const rail = railEl.value;
  if (!rail) return;
  moreBefore.value = rail.scrollLeft > 1;
  moreAfter.value = rail.scrollLeft < rail.scrollWidth - rail.clientWidth - 1;
}
watch(view, measureRail, { flush: "post" });

/** A plain mouse wheel scrolls the rail sideways (a trackpad's sideways swipe already does). */
function onRailWheel(event: WheelEvent) {
  const rail = railEl.value;
  if (!rail || rail.scrollWidth <= rail.clientWidth || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  event.preventDefault();
  rail.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rail.clientWidth : 1);
}

function onKey(event: KeyboardEvent) {
  const shots = view.value?.shots ?? [];
  if (event.key === "Escape" && selected.value) back();
  else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    const next = shots.findIndex(shot => shot.shotId === shotId.value) + (event.key === "ArrowRight" ? 1 : -1);
    if (shots[next]) shotId.value = shots[next].shotId;
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

// ---- The room ----

type Seat = { shot: PrevisOverviewShot; mark: CameraMark; path: THREE.Line | null; handle: THREE.Mesh };
type Eye = { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number; frame: { x: number; y: number; w: number; h: number } };
type Stage = {
  renderer: THREE.WebGLRenderer; room: DeskScene; camera: THREE.PerspectiveCamera; orbit: OrbitControls; seats: Seat[]; scan: THREE.LineLoop;
  low: number; high: number; opened: number; resize: ResizeObserver;
};
let stage: Stage | null = null;
let request3d = 0;
let flight: { from: Eye; began: number; ms: number } | null = null;
let playFrom = 0;
let orbitEye: Eye | null = null;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const tone = { shot: 0x4f8fd6, fixed: 0x53627c, hot: 0xffffff, current: 0x35d0ff };

function build(data: PrevisOverview) {
  const canvas = canvasEl.value;
  if (!canvas || !data.locationData) return;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  const room = new DeskScene(data.locationData, data.characters, true);
  const low = data.bounds?.min ?? [-6, 0, -6], high = data.bounds?.max ?? [6, 3, 6];
  const middle = new THREE.Vector3((low[0] + high[0]) / 2, Math.min(1.2, (low[1] + high[1]) / 2), (low[2] + high[2]) / 2);
  const reach = Math.max(5, Math.hypot(high[0] - low[0], high[2] - low[2]) / 2);
  room.scene.fog = new THREE.Fog(0x0a1120, reach * 2.6, reach * 6);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 2000);
  camera.position.set(middle.x + reach * 0.9, middle.y + reach * 0.85, middle.z + reach * 1.25);
  const orbit = new OrbitControls(camera, canvas);
  orbit.target.copy(middle);
  orbit.enableDamping = true;
  orbit.maxPolarAngle = Math.PI * 0.495;
  orbit.minDistance = 1;
  orbit.maxDistance = reach * 4;
  orbit.autoRotate = !calm;
  orbit.autoRotateSpeed = 0.45;
  orbit.update();

  const handleShape = new THREE.SphereGeometry(0.38, 8, 6);
  const seats = data.shots.flatMap((shot): Seat[] => {
    const first = shot.cameras[0];
    if (!first) return [];
    const mark = new CameraMark(shot.editable ? tone.shot : tone.fixed, 0.75);
    mark.place(first, data.aspect ?? 16 / 9, 0.55);
    const moves = shot.cameras.some(at => Math.hypot(at.pos[0] - first.pos[0], at.pos[1] - first.pos[1], at.pos[2] - first.pos[2]) > 0.05);
    const path = moves ? new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(shot.cameras.map(at => new THREE.Vector3(...at.pos))),
      new THREE.LineBasicMaterial({ color: tone.shot, transparent: true, opacity: 0.6, depthTest: false }),
    ) : null;
    const handle = new THREE.Mesh(handleShape, new THREE.MeshBasicMaterial({ visible: false }));
    handle.position.set(...first.pos);
    room.scene.add(mark, handle);
    if (path) room.scene.add(path);
    return [{ shot, mark, path, handle }];
  });
  const scan = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([[low[0], low[2]], [high[0], low[2]], [high[0], high[2]], [low[0], high[2]]].map(([x, z]) => new THREE.Vector3(x, 0, z))),
    new THREE.LineBasicMaterial({ color: tone.current, transparent: true, opacity: 0.9 }),
  );
  scan.visible = false;
  room.scene.add(scan);
  room.applyFrame(data.shots[0]!.frames[0]!, { hidden: [], hidden_parts: {} });

  const resize = new ResizeObserver(fit);
  stage = { renderer, room, camera, orbit, seats, scan, low: Math.min(low[1], 0) - 0.05, high: high[1] + 0.3, opened: calm ? -Infinity : performance.now(), resize };
  resize.observe(rootEl.value!);
  fit();
  wake();
}

// The last shot panel's height: between two shots there is none for a moment, and the lens must not jump meanwhile.
let panelHeight = 112;
function fit() {
  const box = rootEl.value;
  if (!stage || !box?.clientWidth || !box.clientHeight) return;
  stage.renderer.setSize(box.clientWidth, box.clientHeight, false);
  // The picture of a shot: as large as fits between 20px from the top and 16px above the panel, which sits 84px up.
  panelHeight = panelEl.value?.offsetHeight || panelHeight;
  const ratio = view.value?.aspect ?? 16 / 9;
  const width = box.clientWidth - 48, height = Math.max(80, box.clientHeight - 84 - panelHeight - 36);
  const w = Math.min(width, height * ratio);
  lens.value = { w, h: w / ratio, x: (box.clientWidth - w) / 2, y: 20 + Math.max(0, height - w / ratio) / 2 };
  measureRail();
}
// The panel is as wide as the lens (--lensW), so its height can change with it.
watch(panelEl, (el, old) => {
  if (old) stage?.resize.unobserve(old);
  if (el) stage?.resize.observe(el);
}, { flush: "post" });

const eyeNow = (): Eye => ({ position: stage!.camera.position.clone(), quaternion: stage!.camera.quaternion.clone(), fov: stage!.camera.fov, frame: { ...drawn } });
let drawn = { x: 0, y: 0, w: 1, h: 1 };
const wholePane = () => ({ x: 0, y: 0, w: rootEl.value?.clientWidth || 1, h: rootEl.value?.clientHeight || 1 });

/** Into a shot's camera, or (null) back out to where the user was looking from. */
function flyTo(shot: PrevisOverviewShot | null) {
  if (!stage) return;
  if (stage.orbit.enabled) orbitEye = { ...eyeNow(), frame: wholePane() };
  stage.orbit.enabled = false;
  stage.orbit.autoRotate = false;
  arrived.value = false;
  progress.value = 0;
  flight = { from: { ...eyeNow(), frame: drawn.w > 1 ? { ...drawn } : wholePane() }, began: performance.now(), ms: calm ? 1 : 1100 };
  playFrom = performance.now() + flight.ms;
  if (!shot) hovered.value = "";
}

function blendRows<T extends { t: number }>(rows: readonly T[], t: number): [T, T, number] {
  const next = rows.findIndex(row => row.t > t);
  if (next < 0) return [rows.at(-1)!, rows.at(-1)!, 0];
  if (next === 0) return [rows[0]!, rows[0]!, 0];
  const a = rows[next - 1]!, b = rows[next]!;
  return [a, b, (t - a.t) / Math.max(1e-6, b.t - a.t)];
}

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
/** People and moving things between two of the thinned frames. */
function frameAt(frames: readonly DeskFrame[], t: number): DeskFrame {
  const [a, b, u] = blendRows(frames, t);
  if (a === b) return a;
  const turn = Math.PI * 2;
  const chars = Object.fromEntries(Object.entries(a.chars ?? {}).map(([id, from]) => {
    const to = b.chars?.[id] ?? from;
    const swing = ((to.rot_z - from.rot_z + Math.PI) % turn + turn) % turn - Math.PI;
    return [id, { ...from, pos: [mix(from.pos[0], to.pos[0], u), mix(from.pos[1], to.pos[1], u)] as [number, number], elev: mix(from.elev ?? 0, to.elev ?? 0, u), rot_z: from.rot_z + swing * u }];
  }));
  const moved = Object.fromEntries(Object.entries(a.component_transforms ?? {}).map(([id, from]) => {
    const to = b.component_transforms?.[id] ?? from;
    return [id, { ...from, position: from.position.map((v, i) => mix(v, to.position[i]!, u)) as Vec3, yaw: mix(from.yaw, to.yaw, u) }];
  }));
  return { ...a, chars, component_transforms: moved };
}

function poseAt(cameras: readonly DeskCamera[], t: number): Framing {
  const [a, b, u] = blendRows(cameras, t);
  return mixFraming(framingOfCamera(a), framingOfCamera(b), u);
}

const smooth = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);
const probe = new THREE.PerspectiveCamera();
const point = new THREE.Vector3();

function draw(now: number) {
  request3d = 0;
  if (!stage || !props.active) return;
  request3d = requestAnimationFrame(draw);
  const { renderer, room, camera, orbit, seats, scan } = stage;
  const shot = selected.value;
  const box = wholePane();

  // The room is printed from the floor up when it opens.
  const rise = (now - stage.opened) / 1200;
  scan.visible = rise < 1;
  if (rise < 1) {
    const height = mix(stage.low, stage.high, 1 - (1 - Math.max(0, rise)) ** 2);
    renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), height)];
    scan.position.y = height - 0.02;
  } else if (renderer.clippingPlanes.length) renderer.clippingPlanes = [];

  const lead = shot ?? hoveredShot.value ?? view.value?.shots[0];
  let frame: DeskFrame | null = null;
  if (lead?.frames.length) {
    const length = Math.max(0.1, lead.t1 - lead.t0);
    const t = shot ? lead.t0 + (Math.max(0, now - playFrom) / 1000 % (length + 0.6)) : lead.t0;
    frame = frameAt(lead.frames, Math.min(t, lead.t1));
    room.applyFrame(frame, { hidden: [], hidden_parts: {} });
    if (shot) {
      progress.value = Math.min(1, (t - lead.t0) / length);
      const pose = poseAt(lead.cameras, Math.min(t, lead.t1));
      room.applyCamera(probe, { pos: pose.position, look: pose.target, fov: pose.fov, roll: pose.roll });
    }
  }

  let frameBox = box;
  if (shot || flight) {
    const goal: Eye = shot ? { position: probe.position, quaternion: probe.quaternion, fov: probe.fov, frame: lens.value } : orbitEye ?? { ...eyeNow(), frame: box };
    const u = flight ? Math.min(1, (now - flight.began) / flight.ms) : 1;
    const k = smooth(u);
    const from = flight?.from ?? goal;
    camera.position.lerpVectors(from.position, goal.position, k);
    camera.quaternion.slerpQuaternions(from.quaternion, goal.quaternion, k);
    camera.fov = mix(from.fov, goal.fov, k);
    frameBox = { x: mix(from.frame.x, goal.frame.x, k), y: mix(from.frame.y, goal.frame.y, k), w: mix(from.frame.w, goal.frame.w, k), h: mix(from.frame.h, goal.frame.h, k) };
    if (u >= 1 && flight) {
      flight = null;
      arrived.value = Boolean(shot);
      if (!shot) { orbit.enabled = true; orbit.update(); }
    }
  } else orbit.update();
  drawn = frameBox;
  camera.aspect = frameBox.w / frameBox.h;
  camera.setViewOffset(frameBox.w, frameBox.h, -frameBox.x, -frameBox.y, box.w, box.h);

  for (const { shot: own, mark, path } of seats) {
    const current = own === shot, hot = own.shotId === hovered.value;
    mark.visible = !current;
    mark.material.color.setHex(hot ? tone.hot : own.editable ? tone.shot : tone.fixed);
    mark.material.opacity = hot ? 1 : shot ? 0.22 : 0.75;
    if (path) {
      path.visible = !current || !arrived.value;
      (path.material as THREE.LineBasicMaterial).opacity = hot ? 1 : shot ? 0.15 : 0.55;
    }
  }
  renderer.render(room.scene, camera);

  for (const person of people.value) {
    const tag = tags.get(person.id);
    const at = frame?.chars?.[person.id];
    if (!tag) continue;
    if (at) point.set(at.pos[0], (at.elev ?? 0) + person.height * (at.height_factor ?? 1) + 0.22, at.pos[1]).project(camera);
    const shown = at && rise >= 0.9 && Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && point.z < 1;
    tag.style.opacity = shown ? "1" : "0";
    if (shown) tag.style.transform = `translate(-50%, -100%) translate(${(point.x + 1) / 2 * box.w}px, ${(1 - point.y) / 2 * box.h}px)`;
  }
}

function wake() {
  if (!request3d && stage && props.active) request3d = requestAnimationFrame(draw);
}
watch(() => props.active, wake);

// ---- Pointing at a camera in the room ----

const ray = new THREE.Raycaster();
let pressed: { x: number; y: number } | null = null;
function seatUnder(event: MouseEvent) {
  if (!stage || selected.value || flight) return "";
  const box = canvasEl.value!.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2), stage.camera);
  const hit = ray.intersectObjects(stage.seats.map(seat => seat.handle))[0];
  return stage.seats.find(seat => seat.handle === hit?.object)?.shot.shotId ?? "";
}
function onPoint(event: PointerEvent) {
  if (!event.buttons) hovered.value = seatUnder(event);
}
function onPress(event: PointerEvent) {
  pressed = { x: event.clientX, y: event.clientY };
  if (stage) stage.orbit.autoRotate = false;
}
function onPick(event: MouseEvent) {
  if (!pressed || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 5) return;
  const id = seatUnder(event);
  if (id) shotId.value = id;
}

function teardown() {
  cancelAnimationFrame(request3d);
  request3d = 0;
  flight = null;
  orbitEye = null;
  if (!stage) return;
  const { renderer, room, orbit, seats, scan, resize } = stage;
  stage = null;
  resize.disconnect();
  orbit.dispose();
  for (const { mark, path, handle } of seats) {
    mark.dispose();
    path?.geometry.dispose();
    (path?.material as THREE.Material | undefined)?.dispose();
    handle.geometry.dispose();
    (handle.material as THREE.Material).dispose();
  }
  scan.geometry.dispose();
  (scan.material as THREE.Material).dispose();
  room.dispose();
  renderer.dispose();
}

onBeforeUnmount(() => {
  request?.abort();
  const renderer = stage?.renderer;
  teardown();
  renderer?.forceContextLoss();
});
</script>

<style lang="scss" scoped>
// Always dark: the hologram is light on a night room in both themes.
.sceneOverview {
  --holoInk: #e8f0ff;
  --holoMuted: #8ea3c4;
  --holoLine: rgb(120 160 220 / 22%);
  --holoCard: rgb(10 18 34 / 82%);
  --holoLive: #35d0ff;

  container-type: inline-size;
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  outline: 0;
  background: #0a1120;
  color: var(--holoInk);
  font-size: 12px;

  .space {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    cursor: grab;
    touch-action: none;

    &:active { cursor: grabbing; }
    &.pointing { cursor: pointer; }
  }

  .tags { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }

  .tag {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 1px 7px;
    border: 1px solid var(--holoLine);
    border-radius: 3px;
    background: var(--holoCard);
    font-size: 11px;
    line-height: 16px;
    white-space: nowrap;
    opacity: 0;
    transition: opacity var(--uiBase);

    i { width: 6px; height: 6px; border-radius: 50%; }
  }

  .lens {
    position: absolute;
    box-shadow: 0 0 0 4000px rgb(5 10 20 / 58%);
    pointer-events: none;

    i {
      position: absolute;
      width: 20px;
      height: 20px;
      border: solid var(--holoLive);
      border-width: 2px 0 0 2px;

      &:nth-child(1) { top: -1px; left: -1px; }
      &:nth-child(2) { top: -1px; right: -1px; rotate: 90deg; }
      &:nth-child(3) { right: -1px; bottom: -1px; rotate: 180deg; }
      &:nth-child(4) { bottom: -1px; left: -1px; rotate: 270deg; }
    }
  }

  .hint,
  .shotPanel {
    position: absolute;
    right: 24px;
    bottom: 84px;
    left: 24px;
    margin: 0;
  }

  .hint { color: var(--holoMuted); text-align: center; pointer-events: none; }

  // As wide as the lens above it, so their edges line up.
  .shotPanel {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px 16px;
    max-width: max(var(--lensW), 520px);
    margin-inline: auto;
    padding: 12px 14px;
    border: 1px solid var(--holoLine);
    border-radius: var(--uiRadiusCard);
    background: var(--holoCard);
    backdrop-filter: blur(14px);

    .shotText {
      display: flex;
      align-items: baseline;
      gap: 10px;
      min-width: 0;

      strong { flex: none; font-size: 13px; }

      span {
        display: -webkit-box;
        min-width: 0;
        overflow: hidden;
        color: var(--holoMuted);
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
      }
    }

    .shotFacts {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 14px;
      grid-row: 2;
      color: var(--holoMuted);
      font: 11px/1.6 var(--uiMono);

      span { white-space: nowrap; }
      .live { color: var(--holoLive); }
    }

    .shotWhy { grid-row: 3; margin: 0; color: #ffc46b; }

    .shotActions {
      display: flex;
      grid-row: 1 / span 2;
      grid-column: 2;
      gap: 4px;

      .el-button { margin: 0; }
      .is-text { --el-button-text-color: var(--holoMuted); --el-button-hover-text-color: var(--holoInk); --el-fill-color-light: rgb(120 160 220 / 14%); }
      .uiInkButton { --el-button-bg-color: var(--holoLive); --el-button-border-color: var(--holoLive); --el-button-text-color: #04131f; --el-button-hover-bg-color: #7fe2ff; --el-button-hover-text-color: #04131f; }
    }
  }

  // A narrower pane: the text takes the whole first row, the facts and the buttons share the second.
  @container (max-width: 780px) {
    .shotPanel .shotText, .shotPanel .shotWhy { grid-column: 1 / -1; }
    .shotPanel .shotActions { grid-row: 2; }
  }

  // Narrowest: one column, the buttons last.
  @container (max-width: 600px) {
    .shotPanel { grid-template-columns: minmax(0, 1fr); }
    .shotPanel .shotFacts, .shotPanel .shotWhy { grid-row: auto; }
    .shotPanel .shotActions { grid-area: auto; justify-content: flex-end; }
  }

  .rail {
    --before: 0px;
    --after: 0px;

    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    display: flex;
    gap: 4px;
    padding: 12px 24px 16px;
    overflow-x: auto;
    scrollbar-width: none;
    mask-image: linear-gradient(90deg, transparent, #000 var(--before), #000 calc(100% - var(--after)), transparent);

    &.moreBefore { --before: 28px; }
    &.moreAfter { --after: 28px; }

    // The row stays centred while it fits, and scrolls from its first shot when it does not.
    &::before,
    &::after { content: ""; flex: 1 0 0; }
  }

  .railShot {
    position: relative;
    flex: 0 0 auto;
    width: 38px;
    height: 44px;
    padding: 0;
    border: 1px solid var(--holoLine);
    border-radius: 4px;
    overflow: hidden;
    background: var(--holoCard);
    color: var(--holoInk);
    cursor: pointer;
    transition: width var(--uiSlow) var(--uiEase), border-color var(--uiFast), translate var(--uiBase) var(--uiEase);

    img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.34; transition: opacity var(--uiBase); }
    .railNo { position: relative; font: 600 12px/1 var(--uiMono); text-shadow: 0 1px 3px #000; }
    .draftDot { position: absolute; top: 4px; right: 4px; width: 5px; height: 5px; border-radius: 50%; background: #ffc46b; }
    .railTime { position: absolute; right: 0; bottom: 0; left: 0; height: 2px; background: var(--holoLive); transform-origin: left; }

    &.fixed { color: var(--holoMuted); border-style: dashed; }

    &.hot,
    &:focus-visible { border-color: var(--holoInk); outline: 0; translate: 0 -3px; img { opacity: 0.7; } }

    &.current { width: 78px; border-color: var(--holoLive); img { opacity: 0.85; } }
  }

  @container (max-width: 560px) {
    .rail { padding-inline: 12px; }
    .railShot:not(.current) { width: 32px; }
  }

  .blank {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 24px;
    color: var(--holoMuted);
    text-align: center;

    p { max-width: 380px; margin: 0; line-height: 1.7; }
    .uiShimmer { background-image: linear-gradient(100deg, var(--holoMuted) 0 38%, var(--holoInk) 50%, var(--holoMuted) 62% 100%); }
  }
}
</style>
