<template>
  <svg class="uiStateIcon" :class="state" viewBox="0 0 16 16" aria-hidden="true">
    <circle class="track" cx="8" cy="8" r="6" />
    <circle class="arc" cx="8" cy="8" r="6" pathLength="100" />
    <circle class="disc" cx="8" cy="8" r="7" />
    <path v-if="state === 'ok'" class="mark" pathLength="10" d="M4.9 8.3 7.1 10.4 11.2 5.7" />
    <path v-else-if="state === 'warn' || state === 'bad'" class="mark" pathLength="10" d="M8 4.6v4.1M8 11.2v.05" />
  </svg>
</template>

<script setup lang="ts">
/** One 16px mark for a step's state: hollow, spinning, then a disc grows in and its mark is drawn. */
defineProps<{ state: "idle" | "running" | "ok" | "warn" | "bad" }>();
</script>

<style scoped lang="scss">
.uiStateIcon {
  --iconTone: var(--uiFaint);

  flex: none;
  width: 16px;
  height: 16px;

  &.running { --iconTone: var(--uiLive); }
  &.ok { --iconTone: var(--uiOk); }
  &.warn { --iconTone: var(--uiWarn); }
  &.bad { --iconTone: var(--uiBad); }

  .track, .arc {
    fill: none;
    stroke-width: 1.8;
    transition: opacity var(--uiBase);
  }

  .track { stroke: var(--uiLineStrong); }

  .arc {
    stroke: var(--iconTone);
    stroke-dasharray: 28 72;
    stroke-linecap: round;
    transform-origin: center;
    opacity: 0;
  }

  .disc {
    fill: var(--iconTone);
    transform: scale(0);
    transform-origin: center;
    transition: transform var(--uiSlow) var(--uiEase), fill var(--uiBase);
  }

  .mark {
    fill: none;
    stroke: var(--uiCard);
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 10;
    animation: stateMark var(--uiSlow) var(--uiEase) 90ms backwards;
  }

  &.running .arc {
    opacity: 1;
    animation: stateSpin 900ms linear infinite;
  }

  &:is(.ok, .warn, .bad) {
    .track { opacity: 0; }
    .disc { transform: scale(1); }
  }
}

@keyframes stateSpin { to { transform: rotate(360deg); } }
@keyframes stateMark { from { stroke-dashoffset: 10; } }
</style>
