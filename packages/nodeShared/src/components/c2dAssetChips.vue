<template>
  <div v-if="chips.length" class="assetChips nodrag nopan" @pointerdown.stop>
    <button v-for="chip in chips" :key="chip.cardId" type="button" class="assetChip" :title="chip.title" @click.stop="jump(chip.cardId)">
      <img v-if="chip.image" :key="chip.image" :src="chip.image" alt="" loading="lazy" />{{ chip.name }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { toRelativeApiUrl, useC2dCanvasNav } from "../c2dClient";
import { assetCardLabel, hasChinese } from "../c2dLabels";
import { c2dLang } from "../c2dLang";

// The people, place and props in a shot, one chip per 02A card, in one row that scrolls sideways: the name from the
// card's own title while it is on the canvas (「清玄 · 正面定妆图」 → 「清玄」), else a short label from its id.
const props = defineProps<{ cardIds?: string[]; projectId?: string }>();
const flow = useVueFlow();
const nav = useC2dCanvasNav();
const jumpTip = { zh: "跳到这张素材卡", en: "Go to this asset card" };

const chips = computed(() => (props.cardIds ?? []).map((cardId) => {
  const card = (flow.findNode(`c2d_02a_${cardId}`)?.data as { c2d?: { title?: string; mediaUrl?: string | null } } | undefined)?.c2d;
  const own = card?.title?.split(" · ")[0] ?? "";
  const name = own && (c2dLang.value === "en" || hasChinese(own)) ? own : assetCardLabel(cardId, c2dLang.value).split(" · ").pop()!;
  const media = toRelativeApiUrl(card?.mediaUrl ?? null) ?? "";
  return {
    cardId,
    name,
    title: `${card?.title || name}\n${jumpTip[c2dLang.value]}`,
    image: /\.(png|jpe?g|webp|gif)(?:[?&]|$)/i.test(media) ? media : "",
  };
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
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar { display: none; }

  .assetChip {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 5px;
    height: 24px;
    padding: 1px 8px;
    overflow: hidden;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusPill);
    background: transparent;
    color: var(--uiMuted);
    font: 550 11px/1 var(--uiFont);
    white-space: nowrap;
    cursor: pointer;
    transition: border-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

    &:has(img) { padding-inline-start: 1px; }
    &:hover { border-color: var(--uiLive); color: var(--uiInk); }
    &:active { transform: scale(0.96); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }

    img {
      width: 20px;
      height: 20px;
      border-radius: calc(var(--uiRadiusPill) - 1px);
      background: var(--uiShell);
      object-fit: cover;
      object-position: 50% 15%;
    }
  }
}
</style>
