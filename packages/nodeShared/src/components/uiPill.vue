<template>
  <span class="uiPill" :class="tone">
    <i v-if="tone === 'live'" class="dot" aria-hidden="true" />
    <svg v-else-if="tone === 'ok'" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.4 5 8.8l4.6-5.4" /></svg>
    <transition name="uiSwap" mode="out-in" @beforeLeave="keepWidth" @enter="growWidth">
      <span :key="text" class="text">{{ text }}</span>
    </transition>
  </span>
</template>

<script setup lang="ts">
/** Status pill: a changed label blurs over to the new one while the pill's width follows. */
withDefaults(defineProps<{ text: string; tone?: "live" | "ok" | "warn" | "bad" | "plain" }>(), { tone: "plain" });

let width = 0;
function keepWidth(el: Element) {
  width = (el.parentElement as HTMLElement).offsetWidth;
}
function growWidth(el: Element) {
  const pill = el.parentElement as HTMLElement;
  if (width && width !== pill.offsetWidth) {
    pill.animate([{ width: `${width}px` }, { width: `${pill.offsetWidth}px` }], { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }
}
</script>

<style scoped lang="scss">
.uiPill {
  --pillTone: var(--uiMuted);

  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 22px;
  padding: 0 9px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--pillTone) 26%, transparent);
  border-radius: var(--uiRadiusPill);
  background: color-mix(in srgb, var(--pillTone) 10%, transparent);
  color: var(--pillTone);
  font-size: 12px;
  font-weight: 550;
  line-height: 1;
  white-space: nowrap;
  transition: color var(--uiBase), background-color var(--uiBase), border-color var(--uiBase);

  &.live { --pillTone: var(--uiLive); }
  &.ok { --pillTone: var(--uiOk); }
  &.warn { --pillTone: var(--uiWarn); }
  &.bad { --pillTone: var(--uiBad); }

  .dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
    animation: pillPulse 1.6s ease-in-out infinite;
  }

  svg {
    flex: none;
    width: 11px;
    height: 11px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 12;
    animation: pillCheck var(--uiSlow) var(--uiEase);
  }

  .text {
    min-width: 0;
    overflow: hidden;
    line-height: 20px;
    text-overflow: ellipsis;
  }
}

@keyframes pillPulse { 50% { opacity: 0.35; } }
@keyframes pillCheck { from { stroke-dashoffset: 12; } }
</style>
