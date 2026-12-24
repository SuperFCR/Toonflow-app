<template>
  <transition name="loadingPage">
    <div v-if="visible" class="loadingPage" role="status" aria-label="正在加载项目">
      <div class="loadingMark" :class="{ drawn, filling }" aria-hidden="true">
        <div class="logoWrap" :style="crop && { aspectRatio: `${crop.width} / ${crop.height}` }">
          <div class="logoOutline" @animationend="finishDrawing">
            <div ref="logoElement" class="logoPulse" v-html="logoSvg" />
          </div>
          <img class="logoFill" :src="logoUrl" alt="" :style="fillStyle" @animationend="finishFilling" />
        </div>
        <div class="loadingStatus">
          <uiStateIcon :state="filling ? 'ok' : 'running'" />
          <span class="loadingLine" />
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import logoRaw from "@code2verse/assets/logo.svg?raw";
import logoUrl from "@code2verse/assets/logo.svg";

const props = defineProps<{ active: boolean }>();
const visible = defineModel<boolean>("visible", { default: false });
const drawn = defineModel<boolean>("drawn", { default: false });
const logoDocument = new DOMParser().parseFromString(logoRaw, "image/svg+xml");
// 仅拆分当前 Logo 的绝对 M 轮廓；相对路径需解析命令，填充始终复用原图。
for (const [index, path] of [...logoDocument.querySelectorAll("path")].entries()) {
  const contours = path.getAttribute("d")!.match(/M[^M]*/g)!;
  path.replaceWith(...contours.map(contour => {
    const outline = path.cloneNode(false) as SVGPathElement;
    outline.setAttribute("d", contour);
    outline.setAttribute("pathLength", "1");
    outline.setAttribute("data-part", String(index));
    return outline;
  }));
}
// 尺寸由 viewBox 决定（文件里写死的宽高会让裁切后的标志仍按正方形排版）。
logoDocument.documentElement.removeAttribute("width");
logoDocument.documentElement.removeAttribute("height");
const logoSvg = new XMLSerializer().serializeToString(logoDocument.documentElement);
const logoElement = ref<HTMLElement>();
// Logo 文件是正方形，字只占中间一条：只显示画出来的部分，状态线才贴在字下面、和字一样宽。量一次，之后每次打开沿用。
type LogoCrop = { x: number; y: number; width: number; height: number; fileWidth: number; fileHeight: number };
let measuredCrop: LogoCrop | undefined;
const crop = shallowRef(measuredCrop);
watch(logoElement, (element) => {
  const svg = element?.querySelector("svg");
  if (!svg) return;
  if (!measuredCrop) {
    const box = svg.getBBox();
    const file = svg.viewBox.baseVal;
    const pad = 24; // 描边的一半和辉光
    if (box.width && file?.width) {
      measuredCrop = { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad, fileWidth: file.width, fileHeight: file.height };
    }
  }
  if (measuredCrop) svg.setAttribute("viewBox", `${measuredCrop.x} ${measuredCrop.y} ${measuredCrop.width} ${measuredCrop.height}`);
  crop.value = measuredCrop;
}, { flush: "post" });
// 实心填充用原图，按同样的裁切放大、平移。
const fillStyle = computed(() => {
  const c = crop.value;
  return c && {
    width: `${c.fileWidth / c.width * 100}%`,
    height: `${c.fileHeight / c.height * 100}%`,
    left: `${-c.x / c.width * 100}%`,
    top: `${-c.y / c.height * 100}%`,
  };
});
const filling = ref(false);
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const reducedMotion = ref(motionPreference.matches);

function updateMotionPreference(event: MediaQueryListEvent) {
  reducedMotion.value = event.matches;
}
motionPreference.addEventListener("change", updateMotionPreference);
onBeforeUnmount(() => motionPreference.removeEventListener("change", updateMotionPreference));

watch([() => props.active, reducedMotion], ([active, reducedMotion]) => {
  if (active) {
    if (!visible.value) {
      drawn.value = false;
      visible.value = true;
    }
    filling.value = false;
  }
  if (reducedMotion) {
    drawn.value = true;
    if (!active) visible.value = false;
  } else if (!active && drawn.value && visible.value) {
    filling.value = true;
  }
}, { immediate: true });

function finishDrawing(event: AnimationEvent) {
  if (event.target !== logoElement.value?.querySelector("path:last-of-type")) return;
  drawn.value = true;
  if (!props.active) filling.value = true;
}

function finishFilling() {
  if (!props.active) visible.value = false;
}
</script>

<style lang="scss" scoped>
.loadingPage {
  position: absolute;
  inset: 0;
  z-index: 6;
  display: grid;
  place-items: center;
  // 标志随所在区域缩放：窄栏里不挤，大屏上不显得空。
  container-type: size;
  background: var(--uiPage);

  // 网格单独成层，用 transform 从中心缩小入场，不逐帧重绘背景尺寸；四周渐隐，只在标志周围可见。
  &::before {
    content: "";
    position: absolute;
    inset: 0;
    background-image: radial-gradient(var(--uiLineStrong) 1px, transparent 1px);
    background-position: center;
    background-size: 20px 20px;
    mask-image: radial-gradient(closest-side, #000 20%, transparent 100%);
    animation: gridZoom 1.2s var(--uiEase) both;

    @media (prefers-reduced-motion: reduce) { animation: none; }
  }

  // 标志、状态环与进度线组成一个整体，入场一起浮起，收尾一起散焦淡出。
  .loadingMark {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    animation: markRise var(--uiSlow) var(--uiEase) backwards;
  }

  .loadingStatus {
    display: flex;
    align-self: stretch;
    align-items: center;
    gap: 10px;
    animation: markRise var(--uiSlow) var(--uiEase) 120ms backwards;
  }

  // 细线上一道主色高光往复扫过；完成时高光淡去，整条线染成完成色。
  .loadingLine {
    position: relative;
    flex: 1;
    height: 2px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--uiLine);
    transition: background-color var(--uiBase) var(--uiEase);

    &::after {
      content: "";
      position: absolute;
      inset: 0;
      border-radius: inherit;
      background: linear-gradient(90deg, transparent, var(--uiLive) 50%, transparent);
      transform: translateX(-100%);
      animation: lineSweep 1.4s var(--uiEase) infinite;
      transition: opacity var(--uiFast);
    }
  }

  .loadingMark.filling .loadingLine {
    background: var(--uiOk);

    &::after { opacity: 0; }
  }

  .logoWrap {
    position: relative;
    width: clamp(120px, 22cqi, 220px);
    aspect-ratio: 1;
    overflow: hidden;

    // 先沿轮廓投出黑色阴影再整体反相，暗色主题下即为亮色边缘辉光；描边与填充共用。
    .dark & { filter: drop-shadow(0 0 3px rgb(0 0 0 / 60%)) invert(1); }

    .logoOutline {
      width: 100%;
      line-height: 0;
      will-change: opacity, filter;
      // 时长不超过描边，避免收尾填充提前打断模糊过渡。
      animation: logoFocus 0.7s ease-out both;

      :deep(svg) { display: block; width: 100%; height: auto; overflow: visible; }
      :deep(path) {
        stroke: #000;
        stroke-width: 14;
        stroke-linecap: round;
        stroke-linejoin: round;
        fill: none;
        stroke-dasharray: 1;
        stroke-dashoffset: 1;
        animation: logoDraw 0.65s linear both;
      }
      :deep(path[data-part="1"]) { animation-delay: 0.08s; }
    }

    .logoFill {
      position: absolute;
      top: 0;
      left: 0;
      display: block;
      max-width: none;
      width: 100%;
      height: 100%;
      opacity: 0;
      will-change: opacity;
    }

    @media (prefers-reduced-motion: reduce) {
      .logoOutline { opacity: 0; animation: none; }
      .logoOutline :deep(path) { animation: none; }
      .logoFill { opacity: 1; }
    }
  }

  // 描完后轮廓缓慢呼吸，直到加载结束；结束时轮廓让位给实心填充。
  .loadingMark.drawn {
    .logoOutline :deep(path) { animation: none; stroke-dashoffset: 0; }
    .logoPulse { animation: logoPulse 1.8s ease-in-out infinite; will-change: opacity; }
  }

  .loadingMark.filling {
    .logoOutline { animation: logoOutlineOut var(--uiSlow) var(--uiEase) both; }
    .logoPulse { animation-play-state: paused; }
    .logoFill { animation: logoFill var(--uiSlow) var(--uiEase) both; }
  }

  @media (prefers-reduced-motion: reduce) {
    .loadingMark.drawn .logoPulse { animation: none; }
  }
}

// 退场：整层淡出，标志略微放大并散焦。
.loadingPage-leave-active {
  pointer-events: none;
  transition: opacity var(--uiBase) var(--uiEase) 80ms;

  .loadingMark { transition: transform var(--uiBase) var(--uiEase) 80ms, filter var(--uiBase) 80ms; }
}

.loadingPage-leave-to {
  opacity: 0;

  .loadingMark { transform: scale(1.03); filter: blur(4px); }
}

@keyframes gridZoom {
  from { opacity: 0; transform: scale(1.2); }
  to { opacity: 1; transform: scale(1); }
}

@keyframes markRise {
  from { opacity: 0; transform: translateY(8px); filter: blur(4px); }
}

@keyframes lineSweep {
  from { transform: translateX(-100%); }
  to { transform: translateX(100%); }
}

@keyframes logoFocus {
  from { opacity: 0; filter: blur(6px); }
  to { opacity: 1; filter: blur(0); }
}

@keyframes logoDraw {
  from { stroke-dashoffset: 1; }
  to { stroke-dashoffset: 0; }
}

@keyframes logoFill {
  0% { opacity: 0; }
  70%, 100% { opacity: 1; }
}

@keyframes logoOutlineOut {
  0% { opacity: 1; }
  70%, 100% { opacity: 0; }
}

@keyframes logoPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}
</style>
