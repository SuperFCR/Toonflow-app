<template>
  <div class="cameraViewLayer" :style="{ '--cameraColor': color, '--filmAspect': String(safeAspect), '--cvTop': `${topInset}px`, '--cvBottom': `${bottomInset}px`, '--cvSide': `${sideInset}px` }">
    <!-- 顶部相机视角控制栏（Blender 相机视角风格） -->
    <div class="cameraViewBar floatingPanel" role="toolbar" aria-label="相机视角" @pointerdown.stop>
      <i class="cameraDot" aria-hidden="true" />
      <strong class="cameraTitle" :title="name">{{ name }}</strong>
      <span class="focalTag">{{ Math.round(focalLength) }}mm</span>
      <span v-if="roll && Math.abs(roll) >= 0.5" class="focalTag">{{ Math.round(roll) }}°</span>
      <span v-if="refOnlyLevel" class="statusPill refOnly" title="文字控镜，调整机位仅作布局参考，关闭时不会写回 03 预演">{{ refOnlyLevel }} 仅参考</span>
      <span v-if="dirtyDraft" class="statusPill dirty" role="status">机位已调 · 按 K 记为关键点</span>
      <span v-else-if="keyActive" class="statusPill keyed">关键点 {{ keyTimeLabel }}</span>
      <span v-else-if="!hasShot" class="statusPill muted">播放头不在镜头段内</span>
      <div class="barActions">
        <button v-if="!hasShot && hasAnyShot" type="button" class="barButton subtle" :disabled="disabled" title="把播放头跳到这台机位的镜头段里" @click="emit('jumpToShot')">跳到镜头段</button>
        <button v-if="dirtyDraft" type="button" class="barButton subtle" :disabled="disabled" title="放弃当前未记成关键点的机位调整" @click="emit('revertDraft')"><icon-arrow-back-up :size="14" />还原</button>
        <button v-if="keyActive && !dirtyDraft" type="button" class="barButton subtle" :disabled="disabled" title="展开/收起当前关键点的精确坐标与参数" @click="emit('openKeyEditor')"><icon-adjustments-horizontal :size="14" />数值</button>
        <button type="button" class="barButton primary" :class="{ pulse: dirtyDraft }" :disabled="disabled || !hasShot" :title="hasShot ? '在当前播放头处记录固定机位关键点（位置、朝向、焦段、翻滚）· 快捷键 K' : '把播放头移进这段镜头里才能打关键点'" @click="emit('stampKey')"><icon-keyframe :size="14" />打关键点<kbd>K</kbd></button>
        <button type="button" class="barButton" title="退出相机视角，回到 3D 全局视角（0 或 Esc）" @click="emit('exit')"><icon-minimize :size="14" />退出<kbd>0</kbd></button>
      </div>
    </div>

    <!-- 直接交互层：覆在时间轴上方的主画布区，右键环视、左/中键平移、滚轮变焦、WASD+E/Q 自由飞行 -->
    <div
      ref="surface"
      class="cameraViewSurface"
      :class="gestureKind"
      aria-label="相机视角取景交互区"
      @pointerdown="beginGesture"
      @pointermove="moveGesture"
      @pointerup="endGesture"
      @pointercancel="loseGesture"
      @lostpointercapture="loseGesture"
      @wheel="onWheel"
      @contextmenu.prevent
    />

    <!-- 精确画幅取景框（与主渲染 getShotRect 严格像素对齐，零遮挡） -->
    <div class="cameraViewStage" aria-hidden="true">
      <div ref="frameEl" class="cameraViewFrame" :class="{ dirty: dirtyDraft }">
        <i class="frameMarks" />
        <i v-if="safeAspect < 1" class="safeArea" />
        <i v-if="gestureKind === 'look' || (roll && Math.abs(roll) >= 0.5)" class="horizon" :style="{ transform: `rotate(${roll ?? 0}deg)` }" />
      </div>
    </div>
    <div class="cameraViewHint" aria-hidden="true">
      <span><kbd>WASD</kbd> 移动</span>
      <span><kbd>E</kbd>/<kbd>Q</kbd> 升降</span>
      <span><kbd>Shift</kbd> 加速</span>
      <span>右键环视</span>
      <span>左键平移</span>
      <span>滚轮变焦</span>
      <span><kbd>Z</kbd>/<kbd>C</kbd> 翻滚</span>
      <span><kbd>K</kbd> 打关键点</span>
      <span><kbd>空格</kbd> 播放</span>
      <span><kbd>0</kbd> 退出</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { IconAdjustmentsHorizontal, IconArrowBackUp, IconKeyframe, IconMinimize } from "@tabler/icons-vue";
import { getCameraFov } from "./cameraDocument";
import { studioHidden } from "./studioKeys";
import type { ViewfinderDelta } from "./cameraViewfinder.vue";

const props = withDefaults(defineProps<{
  name: string;
  color: string;
  aspect: number;
  focalLength: number;
  roll?: number;
  topInset: number;
  bottomInset: number;
  sideInset: number;
  hasShot: boolean;
  hasAnyShot?: boolean;
  keyActive: boolean;
  keyTimeLabel?: string;
  dirtyDraft: boolean;
  disabled?: boolean;
  speed?: number;
}>(), { roll: 0, keyTimeLabel: "", disabled: false, speed: 6 });

const emit = defineEmits<{
  gestureStart: [];
  gesture: [delta: ViewfinderDelta];
  gestureEnd: [];
  gestureCancel: [];
  stampKey: [];
  revertDraft: [];
  openKeyEditor: [];
  jumpToShot: [];
  stepTime: [seconds: number];
  exit: [];
}>();

const safeAspect = computed(() => Number.isFinite(props.aspect) && props.aspect > 0 ? props.aspect : 16 / 9);
const refOnlyLevel = computed(() => /\b(L[12])\b/.exec(props.name)?.[1] ?? "");
const surface = ref<HTMLElement>();
const frameEl = ref<HTMLElement>();

const flyCodes = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "KeyQ", "KeyZ", "KeyC"]);
const modifierBoostCodes = new Set(["ShiftLeft", "ShiftRight"]);
const wheelIdleMs = 220;
const flyIdleMs = 260;

type DragState = { kind: "look" | "truck"; pointerId: number; mask: number; x: number; y: number; startX: number; startY: number; moved: boolean };
let drag: DragState | undefined;
let started = false;
let wheelTimer: ReturnType<typeof setTimeout> | undefined;
let flyTimer: ReturnType<typeof setTimeout> | undefined;
let loopFrame = 0;
let loopTime = 0;
let pendingYaw = 0;
let pendingPitch = 0;
let releasing = false;
let hostWindow: Window = window;
const heldKeys = new Set<string>();
const gestureKind = ref<"" | "look" | "truck">("");

function isEditingText(target: EventTarget | null) {
  const element = target as Element | null;
  return element?.nodeType === 1 && !!element.closest("input,textarea,select,[contenteditable]:not([contenteditable='false']),[role='textbox']");
}

function frameHeight() {
  return frameEl.value?.clientHeight || surface.value?.clientHeight || 480;
}

function push(delta: ViewfinderDelta) {
  if (!started) { started = true; emit("gestureStart"); }
  emit("gesture", delta);
}

function hasActiveFlyKeys() {
  for (const code of heldKeys) if (flyCodes.has(code)) return true;
  return false;
}

function stopLoop() {
  if (loopFrame) hostWindow.cancelAnimationFrame(loopFrame);
  loopFrame = 0;
  loopTime = 0;
}

let menuGuard: ReturnType<typeof setTimeout> | undefined;
function blockContextMenu(event: Event) { event.preventDefault(); event.stopPropagation(); releaseMenuGuard(); }
function releaseMenuGuard() {
  clearTimeout(menuGuard); menuGuard = undefined;
  hostWindow.removeEventListener("contextmenu", blockContextMenu, true);
}
function guardContextMenu() {
  releaseMenuGuard();
  hostWindow.addEventListener("contextmenu", blockContextMenu, true);
  menuGuard = setTimeout(releaseMenuGuard, 400);
}

function settle(cancel: boolean) {
  const current = drag, element = surface.value;
  drag = undefined;
  gestureKind.value = "";
  clearTimeout(wheelTimer); wheelTimer = undefined;
  clearTimeout(flyTimer); flyTimer = undefined;
  pendingYaw = pendingPitch = 0;
  releasing = false;
  heldKeys.clear();
  stopLoop();
  if (current && current.pointerId >= 0 && element?.hasPointerCapture(current.pointerId)) element.releasePointerCapture(current.pointerId);
  if (current?.kind === "look") guardContextMenu();
  if (!started) return;
  started = false;
  if (cancel) emit("gestureCancel"); else emit("gestureEnd");
}

function tick(time: number) {
  loopFrame = 0;
  const looking = drag?.kind === "look";
  const flying = hasActiveFlyKeys();
  if (!looking && !flying) {
    if (started && !drag && wheelTimer === undefined && flyTimer === undefined) settle(false);
    return;
  }
  const seconds = Math.min(0.05, Math.max(0, (time - loopTime) / 1000));
  loopTime = time;
  if (seconds > 0) {
    if (looking) {
      const amount = 1 - Math.exp(-seconds / 0.07);
      const yaw = pendingYaw * amount, pitch = pendingPitch * amount;
      if (Math.abs(yaw) + Math.abs(pitch) > 0.00001) {
        pendingYaw -= yaw; pendingPitch -= pitch;
        push({ kind: "look", yaw, pitch });
      }
    }
    if (flying && !releasing) {
      const axis = (positive: boolean, negative: boolean) => (positive ? 1 : 0) - (negative ? 1 : 0);
      const forward = axis(heldKeys.has("KeyW"), heldKeys.has("KeyS"));
      const right = axis(heldKeys.has("KeyD"), heldKeys.has("KeyA"));
      const lift = axis(heldKeys.has("KeyE"), heldKeys.has("KeyQ"));
      const size = Math.hypot(forward, right, lift);
      const boost = heldKeys.has("ShiftLeft") || heldKeys.has("ShiftRight") ? 2 : 1;
      const speed = (Number.isFinite(props.speed) ? Math.max(0, props.speed) : 6) * boost;
      if (size && speed) {
        const step = speed * seconds / size;
        push({ kind: "fly", forward: forward * step, right: right * step, lift: lift * step });
      }
      const roll = axis(heldKeys.has("KeyC"), heldKeys.has("KeyZ"));
      if (roll) push({ kind: "roll", degrees: roll * 40 * seconds });
    }
  }
  if (releasing && Math.abs(pendingYaw) + Math.abs(pendingPitch) <= 0.0005 && !flying) { settle(false); return; }
  loopFrame = hostWindow.requestAnimationFrame(tick);
}

function startLoop() {
  if (loopFrame) return;
  loopTime = performance.now();
  loopFrame = hostWindow.requestAnimationFrame(tick);
}

function beginGesture(event: PointerEvent) {
  if (props.disabled || drag) return;
  const look = event.button === 2;
  const truck = event.button === 0 || event.button === 1;
  if (!look && !truck) return;
  event.preventDefault();
  event.stopPropagation();
  (surface.value?.closest(".sceneStudio") as HTMLElement | null)?.focus({ preventScroll: true });
  if (wheelTimer !== undefined) { clearTimeout(wheelTimer); wheelTimer = undefined; }
  if (flyTimer !== undefined) { clearTimeout(flyTimer); flyTimer = undefined; }
  const mask = event.button === 2 ? 2 : event.button === 1 ? 4 : 1;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  drag = { kind: look ? "look" : "truck", pointerId: event.pointerId, mask, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
  gestureKind.value = drag.kind;
  releasing = false;
  if (look) startLoop();
}

function moveGesture(event: PointerEvent) {
  const current = drag;
  if (!current || event.pointerId !== current.pointerId) return;
  if (event.pointerType === "mouse" && !(event.buttons & current.mask)) { finishDrag(); return; }
  if (!current.moved && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 2) return;
  current.moved = true;
  const dx = event.clientX - current.x, dy = event.clientY - current.y;
  if (!dx && !dy) return;
  current.x = event.clientX; current.y = event.clientY;
  const height = frameHeight();
  if (current.kind === "look") {
    const fov = getCameraFov(props.focalLength, safeAspect.value) * Math.PI / 180;
    pendingYaw += dx / height * fov;
    pendingPitch += -dy / height * fov;
  } else {
    push({ kind: "truck", right: -dx / height, up: dy / height });
  }
}

function finishDrag() {
  const current = drag;
  if (!current) return;
  const element = surface.value;
  if (current.pointerId >= 0 && element?.hasPointerCapture(current.pointerId)) element.releasePointerCapture(current.pointerId);
  if (current.kind === "look") guardContextMenu();
  if (hasActiveFlyKeys() || flyTimer !== undefined) {
    drag = undefined;
    gestureKind.value = "";
    pendingYaw = pendingPitch = 0;
    return;
  }
  if (current.kind === "look" && Math.abs(pendingYaw) + Math.abs(pendingPitch) > 0.0005) {
    current.pointerId = -1;
    releasing = true;
    return;
  }
  settle(false);
}

function endGesture(event: PointerEvent) {
  if (drag && event.pointerId === drag.pointerId) finishDrag();
}

function loseGesture(event: PointerEvent) {
  if (drag && event.pointerId === drag.pointerId) settle(true);
}

function onWheel(event: WheelEvent) {
  event.preventDefault();
  event.stopPropagation();
  if (props.disabled) return;
  const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frameHeight() : 1;
  const deltaY = Math.min(240, Math.max(-240, event.deltaY * scale));
  if (!deltaY) return;
  if (!drag && !hasActiveFlyKeys()) {
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => { wheelTimer = undefined; if (!drag && !hasActiveFlyKeys() && flyTimer === undefined) settle(false); }, wheelIdleMs);
  }
  if (event.altKey) {
    push({ kind: "fly", forward: -deltaY * 0.015, right: 0, lift: 0 });
  } else {
    push({ kind: "zoom", factor: Math.exp(-deltaY * 0.0015) });
  }
}

function onWindowKeyDown(event: KeyboardEvent) {
  if (props.disabled || event.isComposing || isEditingText(event.target) || studioHidden(surface.value)) return;
  if (modifierBoostCodes.has(event.code)) { heldKeys.add(event.code); return; }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (flyCodes.has(event.code)) {
    event.preventDefault();
    event.stopPropagation();
    clearTimeout(flyTimer); flyTimer = undefined;
    releasing = false;
    heldKeys.add(event.code);
    startLoop();
    return;
  }
  if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && !(event.target as Element | null)?.closest(".timelinePanel,.cameraKeyEditor")) {
    event.preventDefault();
    event.stopPropagation();
    const step = (event.key === "ArrowRight" ? 1 : -1) * (event.shiftKey ? 1 : 0.1);
    emit("stepTime", step);
  }
}

function onWindowKeyUp(event: KeyboardEvent) {
  if (!heldKeys.delete(event.code)) return;
  if (flyCodes.has(event.code)) {
    event.preventDefault();
    event.stopPropagation();
  }
  // C2D: 按键松开后短暂防抖（260ms）再提交，避免键盘连发（auto-repeat）或连续切换 WASD/E/Q 时反复触发提交导致画面抖动。
  if (!hasActiveFlyKeys() && !drag && wheelTimer === undefined && started) {
    clearTimeout(flyTimer);
    flyTimer = setTimeout(() => {
      flyTimer = undefined;
      if (!hasActiveFlyKeys() && !drag && wheelTimer === undefined) settle(false);
    }, flyIdleMs);
  }
}

function onWindowBlur() { settle(false); }

watch(() => props.disabled, disabled => { if (disabled) settle(true); });

function resetSilent() {
  const current = drag, element = surface.value;
  drag = undefined;
  gestureKind.value = "";
  clearTimeout(wheelTimer); wheelTimer = undefined;
  clearTimeout(flyTimer); flyTimer = undefined;
  pendingYaw = pendingPitch = 0;
  releasing = false;
  heldKeys.clear();
  stopLoop();
  if (current && current.pointerId >= 0 && element?.hasPointerCapture(current.pointerId)) element.releasePointerCapture(current.pointerId);
  started = false;
}

defineExpose({ resetSilent });

onMounted(() => {
  hostWindow = surface.value?.ownerDocument.defaultView ?? window;
  hostWindow.addEventListener("keydown", onWindowKeyDown, true);
  hostWindow.addEventListener("keyup", onWindowKeyUp, true);
  hostWindow.addEventListener("blur", onWindowBlur);
});

onBeforeUnmount(() => {
  settle(false);
  releaseMenuGuard();
  hostWindow.removeEventListener("keydown", onWindowKeyDown, true);
  hostWindow.removeEventListener("keyup", onWindowKeyUp, true);
  hostWindow.removeEventListener("blur", onWindowBlur);
});
</script>

<style scoped lang="scss">
.cameraViewLayer {
  position: absolute;
  inset: 0;
  z-index: 7;
  pointer-events: none;
}

.cameraViewSurface {
  position: absolute;
  inset: 0 0 var(--cvBottom) 0;
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
  &.truck { cursor: grabbing; }
  &.look { cursor: move; }
}

.cameraViewStage {
  position: absolute;
  top: var(--cvTop);
  bottom: var(--cvBottom);
  left: var(--cvSide);
  right: var(--cvSide);
  display: grid;
  place-items: center;
  container-type: size;
  pointer-events: none;
}

.cameraViewFrame {
  position: relative;
  width: min(100cqw, calc(100cqh * var(--filmAspect)));
  height: min(100cqh, calc(100cqw / var(--filmAspect)));
  outline: 1.5px solid color-mix(in srgb, var(--cameraColor) 78%, #fff);
  outline-offset: -1px;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 45%);
  transition: outline-color 140ms ease;
  &.dirty {
    outline-color: #f59e0b;
    outline-width: 2px;
  }
  .frameMarks {
    position: absolute;
    inset: 10px;
    background:
      linear-gradient(rgb(255 255 255 / 55%), rgb(255 255 255 / 55%)) left top / 12px 1.5px no-repeat,
      linear-gradient(rgb(255 255 255 / 55%), rgb(255 255 255 / 55%)) left top / 1.5px 12px no-repeat,
      linear-gradient(rgb(255 255 255 / 55%), rgb(255 255 255 / 55%)) right top / 12px 1.5px no-repeat,
      linear-gradient(rgb(255 255 255 / 55%), rgb(255 255 255 / 55%)) right top / 1.5px 12px no-repeat,
      linear-gradient(rgb(255 255 255 / 55%), rgb(255 255 255 / 55%)) left bottom / 12px 1.5px no-repeat,
      linear-gradient(rgb(255 255 255 / 55%), rgb(255 255 255 / 55%)) left bottom / 1.5px 12px no-repeat,
      linear-gradient(rgb(255 255 255 / 55%), rgb(255 255 255 / 55%)) right bottom / 12px 1.5px no-repeat,
      linear-gradient(rgb(255 255 255 / 55%), rgb(255 255 255 / 55%)) right bottom / 1.5px 12px no-repeat,
      linear-gradient(rgb(255 255 255 / 35%), rgb(255 255 255 / 35%)) center / 14px 1px no-repeat,
      linear-gradient(rgb(255 255 255 / 35%), rgb(255 255 255 / 35%)) center / 1px 14px no-repeat;
  }
  .safeArea {
    position: absolute;
    top: 9%;
    bottom: 22%;
    left: 6%;
    right: 6%;
    border: 1px dashed rgb(255 255 255 / 45%);
    border-radius: 4px;
  }
  .horizon {
    position: absolute;
    left: 25%;
    right: 25%;
    top: 50%;
    height: 1px;
    background: rgb(255 255 255 / 55%);
    box-shadow: 0 0 3px rgb(0 0 0 / 70%);
  }
}

.cameraViewBar {
  position: absolute;
  z-index: 12;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 140px);
  padding: 5px 8px 5px 11px;
  border-radius: 12px;
  pointer-events: auto;
  font-size: 12px;
  .cameraDot {
    width: 9px;
    height: 9px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--cameraColor);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--cameraColor) 30%, transparent);
  }
  .cameraTitle {
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  .focalTag {
    padding: 1px 6px;
    border-radius: 6px;
    background: var(--studioControlBackground);
    color: var(--el-text-color-regular);
    font-variant-numeric: tabular-nums;
    font-size: 11px;
  }
  .statusPill {
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 500;
    white-space: nowrap;
    &.dirty {
      background: rgb(245 158 11 / 20%);
      color: #f59e0b;
    }
    &.refOnly {
      background: rgb(148 163 184 / 18%);
      color: #cbd5e1;
      border: 1px solid rgb(148 163 184 / 30%);
    }
    &.keyed {
      background: color-mix(in srgb, var(--cameraColor) 18%, transparent);
      color: var(--cameraColor);
    }
    &.muted {
      background: var(--studioControlBackground);
      color: var(--el-text-color-secondary);
    }
  }
  .barActions {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: 2px;
  }
  .barButton {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 28px;
    padding: 0 9px;
    border: 0;
    border-radius: 7px;
    background: var(--studioControlBackground);
    color: var(--el-text-color-primary);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    &:hover:not(:disabled) { filter: brightness(1.08); }
    &:disabled { opacity: 0.45; cursor: not-allowed; }
    &.subtle { background: transparent; color: var(--el-text-color-regular); &:hover:not(:disabled) { background: var(--studioControlBackground); } }
    &.primary {
      background: var(--cameraColor);
      color: #fff;
      kbd { background: rgb(255 255 255 / 22%); color: #fff; }
      &.pulse { box-shadow: 0 0 0 2px rgb(245 158 11 / 55%); }
    }
    kbd {
      padding: 0 4px;
      border-radius: 4px;
      background: rgb(128 128 128 / 18%);
      font-family: inherit;
      font-size: 10px;
      line-height: 16px;
    }
  }
}

.cameraViewHint {
  position: absolute;
  bottom: calc(var(--cvBottom) - 26px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-wrap: nowrap;
  justify-content: center;
  gap: 4px 10px;
  max-width: calc(100% - 24px);
  overflow: hidden;
  padding: 3px 10px;
  border-radius: 8px;
  background: rgb(10 12 16 / 72%);
  color: rgb(255 255 255 / 80%);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
  pointer-events: none;
  kbd {
    padding: 0 4px;
    margin-right: 2px;
    border-radius: 3px;
    background: rgb(255 255 255 / 16%);
    color: #fff;
    font-family: inherit;
    font-size: 10px;
  }
}
</style>
