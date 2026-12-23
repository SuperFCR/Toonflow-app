<template>
  <transition name="uiRise" appear>
    <section class="directorProposal" :aria-label="stale ? translate('画布内容已更新') : title">
      <header>
        <span class="tile" aria-hidden="true">
          <transition name="uiSwap" mode="out-in"><component :is="tileIcon" :key="String(stale)" :size="17" :stroke-width="1.75" /></transition>
        </span>
        <transition name="uiSwap" mode="out-in">
          <strong v-if="stale" key="stale" class="heading">画布内容已更新</strong>
          <span v-else key="proposal" class="heading">
            <small>{{ clarification ? "补充信息" : "导演提案" }}</small>
            <strong>{{ title }}</strong>
          </span>
        </transition>
      </header>

      <div class="sheet">
        <uiFold :open="stale">
          <p>原提案已过期。确认估价后，导演会根据最新画布重新处理受影响的阶段。</p>
        </uiFold>
        <uiFold :open="!stale">
          <p v-if="diagnosis.lead">{{ diagnosis.lead }}</p>
          <template v-if="diagnosis.rest">
            <uiFold :open="showDetail"><p class="detail">{{ diagnosis.rest }}</p></uiFold>
            <button class="detailToggle" :class="{ open: showDetail }" type="button" :aria-expanded="showDetail" @click="showDetail = !showDetail">
              {{ showDetail ? "收起明细" : "展开明细" }}<icon-chevron-down :size="14" aria-hidden="true" />
            </button>
          </template>
          <div v-if="listed" ref="choices" class="choices" role="radiogroup" :aria-label="title">
            <label v-for="(option, index) in approval.options" :key="option.id" class="choice" :class="{ chosen: index === chosenIndex }">
              <i v-if="index === chosenIndex" class="marker" aria-hidden="true" />
              <input
                type="radio"
                :name="approval.approval_id"
                :value="option.id"
                :checked="index === chosenIndex"
                :disabled="studioRunStore.projectReadOnly"
                @change="choose(option.id)" />
              <span class="name">{{ option.label_zh || option.id }}</span>
              <small v-if="index === 0 && approval.options.length > 1" class="recommend">推荐</small>
              <span v-if="approval.options.length > 1" class="price">{{ optionCost(option, index) }}</span>
            </label>
          </div>
          <div v-if="approval.can_grant_extra_take_for?.length" class="grants">
            <el-button
              v-for="callId in approval.can_grant_extra_take_for"
              :key="callId"
              :title="callId"
              size="small"
              round
              :disabled="studioRunStore.projectReadOnly"
              @click="studioRunStore.respondToApproval({ grantExtraTake: callId })">
              特批 {{ callLabel(callId, studioRunStore.projectCallOrder) }} 重拍 +1 条
            </el-button>
          </div>
          <small class="hint">也可以先在右栏修改卡片或调整机位。</small>
        </uiFold>
      </div>

      <footer>
        <transition name="uiSwap" mode="out-in">
          <span v-if="!stale" :key="cost" class="cost">{{ cost }}</span>
        </transition>
        <el-button class="uiInkButton" size="small" :disabled="studioRunStore.projectReadOnly" @click="proceed">
          <transition name="uiSwap" mode="out-in">
            <span :key="String(stale)">{{ stale ? "按最新画布继续" : "查看估价并继续" }}</span>
          </transition>
        </el-button>
      </footer>
    </section>
  </transition>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import { IconBulb, IconChevronDown, IconMessageQuestion, IconRefreshAlert } from "@tabler/icons-vue";
import { t, translate } from "@code2verse/i18n/vue";
import { formatUsdAmount } from "@code2verse/node-shared/c2dCost";
import { callLabel } from "@code2verse/node-shared/c2dLabels";
import uiFold from "@code2verse/node-shared/uiFold";
import { useStudioRunStore, type ApprovalCost, type ApprovalOption, type PendingApprovalPayload } from "@/stores/studioRun";

const props = defineProps<{ approval: PendingApprovalPayload }>();
const studioRunStore = useStudioRunStore();
const stale = computed(() => studioRunStore.approvalStale);
const clarification = computed(() => props.approval.kind === "clarification");
const tileIcon = computed(() => stale.value ? IconRefreshAlert : clarification.value ? IconMessageQuestion : IconBulb);
const title = computed(() => {
  const { stage, kind, title_zh } = props.approval;
  if (kind !== "before_spend" && kind !== "stage") return title_zh;
  const name = studioRunStore.runSummary?.steps.find(step => step.name === stage)?.name_zh;
  return name ? t`是否开始制作「${name}」？` : title_zh;
});

function costLabel({ known_usd, unknown_items }: ApprovalCost) {
  if (!unknown_items.length) return formatUsdAmount(known_usd);
  return known_usd ? t`${formatUsdAmount(known_usd)}，另有 ${unknown_items.length} 项待定` : translate("费用待定");
}

function optionCost(option: ApprovalOption, index: number) {
  const amount = option.estimated_usd ?? option.known_usd;
  if (amount != null) return costLabel({ known_usd: amount, unknown_items: option.unknown_items ?? [] });
  return index === 0 ? costLabel(props.approval.estimate) : translate("费用待定");
}

// The first line says what is wrong; the rest of the diagnosis waits in a fold.
const diagnosis = computed(() => {
  const [lead = "", ...rest] = (props.approval.director_diagnosis_zh || "").trim().split("\n");
  return { lead, rest: rest.join("\n").trim() };
});
const showDetail = ref(false);

const chosen = ref(props.approval.options[0].id);
const chosenIndex = computed(() => Math.max(0, props.approval.options.findIndex(option => option.id === chosen.value)));
const listed = computed(() => props.approval.options.length > 1 || props.approval.options[0].id !== "approve");
const cost = computed(() => {
  const { options, estimate } = props.approval;
  return options.length > 1 ? optionCost(options[chosenIndex.value]!, chosenIndex.value) : costLabel(estimate);
});

/** The marker lives in the chosen row; it sets off from wherever it was last drawn, so it glides between rows. */
const choices = useTemplateRef<HTMLElement>("choices");
async function choose(id: string) {
  const from = choices.value?.querySelector(".marker")?.getBoundingClientRect();
  chosen.value = id;
  await nextTick();
  const marker = choices.value?.querySelector(".marker");
  if (!from || !marker || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const to = marker.getBoundingClientRect();
  marker.animate([{ transform: `translateY(${from.top - to.top}px) scaleY(${from.height / to.height})` }, { transform: "none" }],
    { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
}

function proceed() {
  const { options } = props.approval;
  studioRunStore.respondToApproval({ option: stale.value ? options[0] : options[chosenIndex.value]! });
}
</script>

<style scoped lang="scss">
.directorProposal {
  padding: 8px;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusShell);
  background: var(--uiShell);
  box-shadow: var(--uiShadow);
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;

  p { margin: 0; white-space: pre-line; }
  small { font-size: 12px; color: var(--uiMuted); }

  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 6px 12px 4px;

    .tile {
      display: grid;
      flex: none;
      place-items: center;
      width: 34px;
      height: 34px;
      border-radius: var(--ui-radius-large);
      background: var(--uiInk);
      color: var(--uiOnInk);
    }

    .heading {
      display: grid;
      flex: 1;
      min-width: 0;
      line-height: 18px;
    }

    strong { font-size: 14px; font-weight: 600; color: var(--uiInk); }
  }

  .sheet {
    padding: 12px 14px;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusCard);
    background: var(--uiCard);
  }

  .detail { padding-top: 6px; color: var(--uiMuted); }

  .detailToggle {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 28px;
    margin-inline-start: -8px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--uiRadiusPill);
    background: transparent;
    color: var(--uiMuted);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    transition: background-color var(--uiFast), color var(--uiFast);

    svg { transition: transform var(--uiBase) var(--uiEase); }
    &.open svg { transform: rotate(180deg); }
    &:hover { background: var(--el-fill-color); color: var(--uiInk); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: -2px; }
  }

  // 选中底色垫在所有行的文字下面，换选时从上一行滑过来。
  .choices {
    display: grid;
    gap: 2px;
    margin-inline: -8px;
    isolation: isolate;

    &:not(:first-child) { margin-top: 8px; }
  }

  .choice {
    position: relative;
    display: flex;
    gap: 9px;
    padding: 7px 8px;
    border-radius: var(--ui-radius);
    cursor: pointer;
    transition: background-color var(--uiFast), color var(--uiBase);

    &.chosen { color: var(--uiInk); }
    &:not(.chosen):hover { background: var(--el-fill-color-light); }
    &:has(input:focus-visible) { outline: 2px solid var(--uiLive); outline-offset: -2px; }
    &:has(input:disabled) { opacity: 0.55; cursor: default; }

    .marker {
      position: absolute;
      inset: 0;
      z-index: -1;
      border-radius: inherit;
      background: color-mix(in srgb, var(--uiLive) 12%, transparent);
      transform-origin: top;
    }

    input {
      display: grid;
      flex: none;
      place-items: center;
      width: 16px;
      height: 16px;
      margin: 2px 0;
      border: 1.5px solid var(--uiLineStrong);
      border-radius: 50%;
      outline: 0;
      appearance: none;
      cursor: inherit;
      transition: border-color var(--uiBase);

      &::before {
        content: "";
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--uiLive);
        transform: scale(0);
        transition: transform var(--uiBase) var(--uiEase);
      }

      &:checked { border-color: var(--uiLive); }
      &:checked::before { transform: none; }
    }

    .name { min-width: 0; font-weight: 550; }
    .recommend { flex: none; color: var(--uiLive); }

    .price {
      flex-shrink: 0;
      max-width: 45%;
      margin-inline-start: auto;
      font: 12px/20px var(--uiMono);
      font-variant-numeric: tabular-nums;
      text-align: end;
      color: var(--uiMuted);
    }
  }

  .grants {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;

    &:not(:first-child) { margin-top: 10px; }
    .el-button { margin: 0; }
  }

  .hint {
    display: block;

    &:not(:first-child) { margin-top: 8px; }
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    padding: 10px 4px 4px 8px;

    .cost {
      min-width: 0;
      font: 600 13px/20px var(--uiMono);
      font-variant-numeric: tabular-nums;
      color: var(--uiInk);
    }

    .el-button { margin-inline-start: auto; }
  }
}
</style>
