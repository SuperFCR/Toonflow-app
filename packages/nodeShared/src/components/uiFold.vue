<template>
  <transition name="uiRow">
    <div v-if="open" class="uiRow"><div><slot /></div></div>
  </transition>
</template>

<script setup lang="ts">
/** Folds its content open and shut by height, so what sits below glides instead of jumping. */
defineProps<{ open: boolean }>();
</script>
