<template>
  <span class="uiNumber">{{ format ? format(shown) : Math.round(shown) }}</span>
</template>

<script setup lang="ts">
import { onScopeDispose, ref, watch } from "vue";

/** A figure that counts to its new value; digits keep their width. */
const props = defineProps<{ value: number; format?: (value: number) => string }>();
const shown = ref(props.value);
let frame = 0;

watch(() => props.value, target => {
  cancelAnimationFrame(frame);
  const from = shown.value;
  if (!Number.isFinite(target - from) || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    shown.value = target;
    return;
  }
  const began = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - began) / 600));
    shown.value = t < 1 ? from + (target - from) * (1 - (1 - t) ** 3) : target;
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
});
onScopeDispose(() => cancelAnimationFrame(frame));
</script>

<style scoped lang="scss">
.uiNumber { font-variant-numeric: tabular-nums; }
</style>
