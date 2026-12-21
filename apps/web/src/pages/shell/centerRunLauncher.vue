<template>
  <c2dRunDialog
    v-if="runDialogMounted && activeProjectId"
    v-model="runDialogVisible"
    :projectId="activeProjectId"
    :target="runDialogTarget"
    :fromStage="runDialogFromStage"
    :readOnly="studioRunStore.projectReadOnly"
    :callOrder="studioRunStore.projectCallOrder"
    @started="onDialogStarted" />
  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from "vue";
import { ElMessage } from "element-plus";
import {
  c2dErrorText,
  c2dPost,
  emitC2dRefresh,
  type C2dOpenRunDialogDetail,
  type C2dRunTarget,
} from "@code2verse/node-shared/c2dClient";
import { t, translate } from "@code2verse/i18n/vue";
import c2dSpendConfirm from "@code2verse/node-shared/c2dSpendConfirm";
import c2dRunDialog from "@/pages/workspace/components/c2dRunDialog.vue";
import { useStudioRunStore, type CenterLaunchRequest } from "@/stores/studioRun";
import { useWorkspaceStore } from "@/stores/workspace";

const props = defineProps<{ projectOpen: boolean }>();

const workspaceStore = useWorkspaceStore();
const studioRunStore = useStudioRunStore();
const spendConfirm = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spendConfirm");

const runDialogMounted = ref(false);
const runDialogVisible = ref(false);
const runDialogTarget = ref<C2dRunTarget | null>(null);
const runDialogFromStage = ref<"upstream_01" | null>(null);

const activeProjectId = computed(() => {
  const dir = workspaceStore.project?.directory || "";
  return dir.split(/[\\/]/).filter(Boolean).at(-1) || studioRunStore.activeProjectId;
});

function openDefaultDialog(options?: { target?: C2dRunTarget | null; fromStage?: "upstream_01" | null }) {
  runDialogTarget.value = options?.target ?? null;
  runDialogFromStage.value = options?.fromStage ?? null;
  runDialogMounted.value = true;
  runDialogVisible.value = true;
}

async function preparePromptIfProvided(projectId: string, prompt?: string, onAccepted?: () => void) {
  const trimmed = prompt?.trim() || "";
  if (!trimmed) return null;
  const hadRunBefore = Boolean(studioRunStore.runSummary?.runMode);
  const outcome = await spendConfirm.value?.runChange(
    { projectId, scriptText: trimmed },
    () => props.projectOpen && projectId === activeProjectId.value && !studioRunStore.projectReadOnly &&
      studioRunStore.runSummary?.state !== "running" && !studioRunStore.pendingApproval,
  );
  if (!outcome?.ok || projectId !== activeProjectId.value) return false;
  onAccepted?.();
  emitC2dRefresh();
  return hadRunBefore ? ("upstream_01" as const) : null;
}

async function confirmRun(req: CenterLaunchRequest) {
  await nextTick();
  if (!spendConfirm.value) return;
  const { projectId, runMode, askPolicy, target, fromStage, approval } = req;
  const actionLabel = approval ? translate("继续制作") : translate("开始制作");
  const mode = studioRunStore.runModeLabels[runMode];
  const goal = target === "previs" ? translate("先出预演（只出图音）") : translate("全流程出片（含视频）");
  const lines = [runMode === "ask" ? `${mode} · ${studioRunStore.askPolicyLabels[askPolicy]} · ${goal}` : `${mode} · ${goal}`];
  if (approval) {
    lines.push(approval.label);
  } else {
    if (runMode === "auto") lines.push(translate("导演会自动推进制作，缺少关键信息时会请你补充。"));
    if (fromStage) lines.push(translate("将按最新原文重新生成剧本。"));
  }

  const request = { projectId, target, fromStage };
  const outcome = await spendConfirm.value.run({
    title: t`确认${actionLabel}`,
    actionLabel,
    lines,
    request: { ...request, kind: "run" },
    exec: estimateToken => {
      if (!estimateToken) throw new Error(translate("费用估价已失效，请重新确认。"));
      const pending = studioRunStore.pendingApproval;
      if (
        projectId !== activeProjectId.value ||
        approval?.id !== pending?.approval_id ||
        !!approval?.stale !== studioRunStore.approvalStale ||
        approval?.response.approvalEstimateToken !== pending?.estimate.estimate_token
      ) {
        throw new Error(translate("项目或提案已变化，请重新确认。"));
      }
      return c2dPost("runStart", {
        ...request,
        runMode,
        ...(runMode === "ask" && { askPolicy }),
        ...approval?.response,
        confirmSpend: true,
        estimateToken,
      });
    },
  });
  if (!outcome.ok) return;
  if (approval) req.onAccepted?.();
  ElMessage.success("已提交制作任务，可在对话中查看进度。");
  onDialogStarted();
}

watch(
  () => studioRunStore.launchRequest,
  async req => {
    if (!req) return;
    const projectId = activeProjectId.value;
    if (!projectId || !props.projectOpen || (req.projectId && req.projectId !== projectId)) {
      ElMessage.warning("请先打开或创建一个项目");
      return;
    }
    if (studioRunStore.projectReadOnly || studioRunStore.runSummary?.state === "running") {
      ElMessage.warning("项目正在运行（只读），停止后可发起新的运行");
      return;
    }
    if (studioRunStore.pendingApproval && !req.approval) {
      document.querySelector(".directorPane .directorProposal")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      ElMessage.warning("请先回应对话中的导演提案。");
      return;
    }
    try {
      const savedFromStage = await preparePromptIfProvided(projectId, req.prompt, req.onAccepted);
      if (savedFromStage === false) return;
      const fromStage = savedFromStage ?? req.fromStage;
      if (req.runMode === "default" || (req.runMode === "auto" && req.target === "continue")) {
        openDefaultDialog({ target: req.target, fromStage });
        return;
      }
      await confirmRun({ ...req, projectId, fromStage });
    } catch (err) {
      ElMessage.error(c2dErrorText(err, translate("无法发起运行")));
    }
  },
);

watch(
  () => [props.projectOpen, activeProjectId.value] as const,
  ([open, pid]) => {
    if (!open || !pid) return;
    const queued = studioRunStore.consumeNewProjectLaunch(pid);
    if (queued) studioRunStore.requestCenterLaunch(queued);
  },
  { immediate: true },
);

function handleOpenRunDialogEvent(ev: Event) {
  const detail = (ev as CustomEvent<C2dOpenRunDialogDetail>).detail;
  const pid = activeProjectId.value;
  if (!pid || (detail?.projectId && detail.projectId !== pid)) return;
  studioRunStore.requestCenterLaunch({
    projectId: pid,
    target: detail?.target ?? studioRunStore.launchSpendTier,
    fromStage: detail?.fromStage,
  });
}

function onDialogStarted() {
  const pid = activeProjectId.value;
  emitC2dRefresh(pid);
  if (pid) void studioRunStore.loadRunSummary(pid, { incremental: true });
}

onMounted(() => {
  window.addEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
});

onUnmounted(() => {
  window.removeEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
});
</script>
