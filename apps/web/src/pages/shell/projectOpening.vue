<template>
  <section class="projectOpening" role="status">
    <header class="openingHeader">
      <strong class="openingTitle">{{ title }}</strong>
      <uiPill tone="live" text="正在打开" />
    </header>
    <div class="openingCard" aria-hidden="true">
      <i class="sweep" />
      <span v-for="(width, i) in rowWidths" :key="i" class="openingRow" :style="{ '--row': i }">
        <i class="node" />
        <i class="uiSkeleton" :style="{ width: `${width}%` }" />
      </span>
    </div>
    <p class="openingNote uiShimmer">正在读取剧本、分镜和制作进度…</p>
  </section>
</template>

<script setup lang="ts">
import uiPill from "@code2verse/node-shared/uiPill";

/** Stands where the project will be from the click on, so the page moves at once although reading a long film takes
 * seconds: the title sits where the project header puts it, the rows where the last run's steps come up. */
defineProps<{ title: string }>();
const rowWidths = [34, 28, 46, 38, 52, 30, 42, 26];
</script>

<style scoped lang="scss">
.projectOpening {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 18px;
  background: var(--uiPage);

  .openingHeader {
    display: flex;
    flex: none;
    align-items: center;
    gap: 12px;
    height: 44px;
    padding: 0 16px;
    border-bottom: 1px solid var(--uiLine);
  }

  .openingTitle {
    overflow: hidden;
    color: var(--uiInk);
    font-size: 14px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .openingCard {
    position: relative;
    display: grid;
    gap: 20px;
    box-sizing: border-box;
    width: min(100% - 32px, 760px);
    margin-inline: auto;
    padding: 24px;
    overflow: hidden;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusShell);
    background: var(--uiShell);
  }

  // One light passes down the card over and over while the project is read.
  .sweep {
    position: absolute;
    inset: 0 0 auto;
    height: 40%;
    background: linear-gradient(transparent, color-mix(in srgb, var(--uiLive) 12%, transparent) 92%, var(--uiLive));
    animation: openingSweep 2.2s var(--uiEase) infinite;
  }

  .openingRow {
    display: flex;
    align-items: center;
    gap: 14px;
    animation: openingRow var(--uiSlow) var(--uiEase) calc(var(--row) * 55ms) backwards;
  }

  .node {
    flex: none;
    box-sizing: border-box;
    width: 14px;
    height: 14px;
    border: 1.5px solid var(--uiLineStrong);
    border-radius: 50%;
  }

  .openingNote {
    margin: 0;
    font-size: 13px;
    text-align: center;
  }

  @media (prefers-reduced-motion: reduce) {
    .sweep { display: none; }
    .openingRow { animation: none; }
  }
}

@keyframes openingSweep {
  from { transform: translateY(-100%); }
  to { transform: translateY(260%); }
}

@keyframes openingRow {
  from { opacity: 0; transform: translateX(-10px); filter: blur(3px); }
}
</style>
