<template>
  <div v-if="chips.length" class="assetChips nodrag nopan" @pointerdown.stop>
    <button
      v-for="chip in chips"
      :key="chip.cardId"
      type="button"
      class="assetChip"
      :title="chip.title"
      :aria-label="chip.text"
      @click.stop="jump(chip.cardId)">
      {{ chip.initial }}
      <img v-if="chip.image" :key="chip.image" :src="chip.image" alt="" loading="lazy" @load="reveal" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { toRelativeApiUrl, useC2dCanvasNav } from "../c2dClient";
import { assetCardLabel } from "../c2dLabels";
import { c2dLang } from "../c2dLang";

// The 02A cards a 02B / 04 card uses: the card's own title while it is on the canvas, else a short label from its id.
const props = defineProps<{ cardIds?: string[]; projectId?: string }>();
const flow = useVueFlow();
const nav = useC2dCanvasNav();
const jumpTip = { zh: "跳到这张素材卡", en: "Go to this asset card" };

const chips = computed(() => (props.cardIds ?? []).map((cardId) => {
  const card = (flow.findNode(`c2d_02a_${cardId}`)?.data as { c2d?: { title?: string; mediaUrl?: string | null } } | undefined)?.c2d;
  const text = card?.title || assetCardLabel(cardId, c2dLang.value);
  const media = toRelativeApiUrl(card?.mediaUrl ?? null) ?? "";
  return {
    cardId,
    text,
    title: `${text}\n${jumpTip[c2dLang.value]}`,
    initial: [...(text.split(/[·:：]/).pop() ?? "").trim()][0]?.toUpperCase() ?? "",
    image: /\.(png|jpe?g|webp|gif)(?:[?&]|$)/i.test(media) ? media : "",
  };
}));

// The picture fades in over the initial once it has loaded; a picture that fails leaves the initial.
const reveal = (ev: Event) => (ev.target as HTMLElement).classList.add("loaded");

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
    position: relative;
    display: grid;
    flex: none;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusPill);
    background: var(--uiShell);
    color: var(--uiMuted);
    font: 600 11px/1 var(--uiFont);
    cursor: pointer;
    transition: border-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

    &:hover { border-color: var(--uiLive); color: var(--uiInk); }
    &:active { transform: scale(0.94); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }

    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: 50% 15%;
      opacity: 0;
      transition: opacity var(--uiSlow) var(--uiEase);

      &.loaded { opacity: 1; }
    }
  }
}
</style>
