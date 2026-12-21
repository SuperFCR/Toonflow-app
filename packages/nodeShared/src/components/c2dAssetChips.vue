<template>
  <div v-if="chips.length" class="assetChips nodrag nopan" @pointerdown.stop>
    <button
      v-for="chip in chips"
      :key="chip.cardId"
      type="button"
      class="assetChip"
      :title="chip.title"
      @click.stop="jump(chip.cardId)">{{ chip.text }}</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { useC2dCanvasNav } from "../c2dClient";
import { assetCardLabel } from "../c2dLabels";
import { c2dLang } from "../c2dLang";

// The 02A cards a 02B / 04 card uses: the card's own title while it is on the canvas, else a short label from its id.
const props = defineProps<{ cardIds?: string[]; projectId?: string }>();
const flow = useVueFlow();
const nav = useC2dCanvasNav();
const jumpTip = { zh: "跳到这张素材卡", en: "Go to this asset card" };

const chips = computed(() => (props.cardIds ?? []).map((cardId) => {
  const title = (flow.findNode(`c2d_02a_${cardId}`)?.data as { c2d?: { title?: string } } | undefined)?.c2d?.title;
  return { cardId, text: title || assetCardLabel(cardId, c2dLang.value), title: `${jumpTip[c2dLang.value]} · ${cardId}` };
}));

// The canvas pans to the card and lights its lines. A card in a collapsed 02A group is not on the canvas: the stage
// bar opens that group first, then jumps (c2dLocateTarget).
function jump(cardId: string) {
  if (nav?.jumpTo(`c2d_02a_${cardId}`, { spotlight: true })) return;
  window.dispatchEvent(new CustomEvent("c2dLocateTarget", { detail: { projectId: props.projectId, assetId: cardId } }));
}
</script>

<style scoped lang="scss">
.assetChips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;

  .assetChip {
    max-width: 100%;
    overflow: hidden;
    padding: 1px 6px;
    border: 1px solid var(--el-border-color);
    border-radius: 10px;
    background: var(--el-fill-color-lighter);
    color: var(--el-text-color-regular);
    font-size: 11px;
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;

    &:hover {
      border-color: var(--el-color-primary-light-5);
      color: var(--el-color-primary);
    }
  }
}
</style>
