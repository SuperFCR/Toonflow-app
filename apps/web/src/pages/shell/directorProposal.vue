<template>
  <section v-if="studioRunStore.approvalStale" class="directorProposal" aria-label="画布内容已更新">
    <header>
      <strong>画布内容已更新</strong>
      <el-button
        type="primary"
        size="small"
        :disabled="studioRunStore.projectReadOnly"
        @click="studioRunStore.respondToApproval({ option: approval.options[0] })">
        按最新画布继续
      </el-button>
    </header>
    <p>原提案已过期。确认估价后，导演会根据最新画布重新处理受影响的阶段。</p>
  </section>
  <section v-else class="directorProposal" :aria-label="approval.title_zh">
    <header>
      <strong>{{ clarification ? "补充信息" : "导演提案" }}</strong>
      <span>预估费用 {{ costLabel(approval.estimate) }}</span>
    </header>
    <strong>{{ approval.title_zh }}</strong>
    <p v-if="approval.director_diagnosis_zh">{{ approval.director_diagnosis_zh }}</p>
    <button
      v-for="(option, index) in approval.options"
      :key="option.id"
      type="button"
      class="proposalOption"
      :class="{ recommended: index === 0 }"
      :disabled="studioRunStore.projectReadOnly"
      @click="studioRunStore.respondToApproval({ option })">
      <span v-if="index === 0" class="recommendLabel">推荐</span>
      <span>{{ option.label_zh || option.id }}</span>
      <span class="price">{{ optionCost(option, index) }}</span>
    </button>
    <div v-if="approval.can_grant_extra_take_for?.length" class="grantRow">
      <el-button
        v-for="callId in approval.can_grant_extra_take_for"
        :key="callId"
        :title="callId"
        size="small"
        :disabled="studioRunStore.projectReadOnly"
        @click="studioRunStore.respondToApproval({ grantExtraTake: callId })">
        特批 {{ callLabel(callId, studioRunStore.projectCallOrder) }} 重拍 +1 条
      </el-button>
    </div>
    <form v-if="studioRunStore.canSendDirective" @submit.prevent="submitDirective">
      <el-input
        v-model="directive"
        size="small"
        :aria-label="clarification ? '补充信息' : '导演指令'"
        :placeholder="clarification ? '补充剧情或制作要求…' : '输入导演修改指令…'" />
      <el-button nativeType="submit" size="small" type="primary" :disabled="!directive.trim() || studioRunStore.projectReadOnly">
        提交给导演
      </el-button>
    </form>
    <small>当前已释放运行锁，也可先在右栏画布直接改卡或调机位后再继续。</small>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { t, translate } from "@code2verse/i18n/vue";
import { formatUsdAmount } from "@code2verse/node-shared/c2dCost";
import { callLabel } from "@code2verse/node-shared/c2dLabels";
import { useStudioRunStore, type ApprovalCost, type ApprovalOption, type PendingApprovalPayload } from "@/stores/studioRun";

const props = defineProps<{ approval: PendingApprovalPayload }>();
const studioRunStore = useStudioRunStore();
const clarification = computed(() => props.approval.kind === "clarification");
const directive = ref("");

function costLabel({ known_usd, unknown_items }: ApprovalCost) {
  if (!unknown_items.length) return formatUsdAmount(known_usd);
  return known_usd ? t`${formatUsdAmount(known_usd)}，另有 ${unknown_items.length} 项待定` : translate("费用待定");
}

function optionCost(option: ApprovalOption, index: number) {
  const amount = option.estimated_usd ?? option.known_usd;
  if (amount != null) return costLabel({ known_usd: amount, unknown_items: option.unknown_items ?? [] });
  return index === 0 ? costLabel(props.approval.estimate) : translate("费用待定");
}

function submitDirective() {
  studioRunStore.respondToApproval({ directive: directive.value }, () => {
    directive.value = "";
  });
}
</script>

<style scoped lang="scss">
.directorProposal {
  display: grid;
  gap: 7px;
  padding: 10px;
  border-radius: 8px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  color: var(--el-text-color-primary);
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;

  header, form, .grantRow {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  header {
    flex-wrap: wrap;
    justify-content: space-between;
    font-size: 12px;
    color: var(--el-color-primary);
  }

  p, small {
    margin: 0;
    font-size: 12px;
    color: var(--el-text-color-regular);
    white-space: pre-line;
  }

  .proposalOption {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color);
    text-align: start;
    color: inherit;
    font: inherit;
    cursor: pointer;

    &.recommended { border-color: var(--el-color-primary-light-5); }
    &:hover:enabled { border-color: var(--el-color-primary); }
    &:disabled { opacity: 0.55; cursor: default; }

    .recommendLabel {
      flex: none;
      font-size: 12px;
      font-weight: 600;
      color: var(--el-color-primary);
    }

    .price {
      margin-inline-start: auto;
      flex-shrink: 0;
      max-width: 40%;
      text-align: end;
      font-variant-numeric: tabular-nums;
      font-size: 12px;
      color: var(--el-text-color-regular);
    }
  }

  .grantRow {
    flex-wrap: wrap;
    .el-button { margin: 0; }
  }
}
</style>
