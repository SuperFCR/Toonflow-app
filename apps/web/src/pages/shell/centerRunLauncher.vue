<template>
  <c2dRunDialog
    v-if="runDialogMounted && activeProjectId"
    v-model="runDialogVisible"
    :projectId="activeProjectId"
    :target="runDialogTarget"
    :fromStage="runDialogFromStage"
    :readOnly="studioRunStore.projectReadOnly"
    :callOrder="studioRunStore.projectCallOrder"
    :warnings="runDialogWarnings"
    :budgetUsd="studioRunStore.runSummary?.launch?.maxBudgetUsd ?? null"
    :beforeFilming="settleCameras"
    @started="onDialogStarted" />
  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  c2dErrorText,
  c2dPost,
  emitC2dRefresh,
  type C2dOpenRunDialogDetail,
  type C2dRunTarget,
} from "@code2verse/node-shared/c2dClient";
import { t, translate } from "@code2verse/i18n/vue";
import { loadDeskDraft } from "@code2verse/node-shared/c2dCameraEdit";
import { formatUsdAmount } from "@code2verse/node-shared/c2dCost";
import { shotLabel } from "@code2verse/node-shared/c2dLabels";
import { getTrumanMapStatus } from "@code2verse/node-shared/c2dTrumanMap";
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
const runDialogWarnings = ref<string[]>([]);

const activeProjectId = computed(() => {
  const dir = workspaceStore.project?.directory || "";
  return dir.split(/[\\/]/).filter(Boolean).at(-1) || studioRunStore.activeProjectId;
});

function openDefaultDialog(req: CenterLaunchRequest) {
  runDialogTarget.value = req.target;
  runDialogFromStage.value = req.fromStage ?? null;
  runDialogWarnings.value = launchWarnings(req);
  runDialogMounted.value = true;
  runDialogVisible.value = true;
}

/** The one place where chat text becomes a script: only for a project that has none. Anything else keeps the draft. */
async function preparePromptIfProvided(projectId: string, prompt?: string, onAccepted?: () => void) {
  const trimmed = prompt?.trim() || "";
  if (!trimmed) return true;
  if (!studioRunStore.needsScript) {
    if (studioRunStore.needsScript === false) ElMessage.warning(translate("这个项目已有剧本，这段文字没有保存。改剧本请在剧本卡里点「编辑原文」。"));
    return false;
  }
  const outcome = await spendConfirm.value?.runChange(
    { projectId, scriptText: trimmed },
    () => props.projectOpen && projectId === activeProjectId.value && !studioRunStore.projectReadOnly && !!studioRunStore.needsScript,
  );
  if (!outcome?.ok || projectId !== activeProjectId.value) return false;
  onAccepted?.();
  emitC2dRefresh();
  return true;
}

/** Camera work that is not in the previs yet would be filmed as it was before: ask first. False = do not start. */
async function settleCameras() {
  const projectId = activeProjectId.value;
  const refs = studioRunStore.shotRefs;
  const fixed = new Set(refs.filter(shot => !shot.cameraEditable).map(shot => shot.shotId));
  // ACT: a board status that cannot be read (no previs yet, for one) does not hold up the run.
  const status = await getTrumanMapStatus(projectId).catch(() => null);
  if (projectId !== activeProjectId.value) return false;
  const boards = (status?.locations ?? []).map(item => ({ locationId: item.locationId, shots: item.editedShots.filter(id => !fixed.has(id)) }))
    .filter(item => item.shots.length);
  const drafts = refs.filter(shot => shot.cameraEditable && loadDeskDraft(projectId, shot.shotId)).map(shot => shot.shotId);
  const shots = [...new Set([...boards.flatMap(item => item.shots), ...drafts])];
  if (!shots.length) return true;
  const names = shots.slice(0, 4).map(id => shotLabel(id, refs)).join("、") + (shots.length > 4 ? "…" : "");
  const choice = await ElMessageBox.confirm(
    t`${names} 改过的机位还没写回预演（共 ${shots.length} 镜）。现在开拍，用的还是旧机位。`,
    translate("有机位还没写回"),
    { confirmButtonText: translate("先写回"), cancelButtonText: translate("仍用旧机位拍"), distinguishCancelAndClose: true, type: "warning" },
  ).catch((action: string) => action);
  if (choice === "cancel") return true;
  if (choice === "confirm") {
    studioRunStore.openPrevis(boards[0] ? { projectId, mode: "board", locationId: boards[0].locationId } : { projectId, mode: "desk", shotId: drafts[0] });
  }
  return false;
}

/** What this launch changes against how the project last ran, and what it drops. */
function launchWarnings({ runMode, askPolicy, approval }: CenterLaunchRequest) {
  if (approval) return [];
  const { launch, runMode: lastMode } = studioRunStore.runSummary ?? {};
  const lines: string[] = [];
  if (studioRunStore.pendingApproval) lines.push(translate("原提案作废，按新剧本重做。"));
  if ((launch?.runMode ?? lastMode) === "ask") {
    const { runModeLabels: modes, askPolicyLabels: policies } = studioRunStore;
    if (runMode !== "ask") lines.push(t`${modes.ask} → ${modes[runMode]}：之后不再请你确认。`);
    else if (launch?.askPolicy === "every_stage" && askPolicy !== "every_stage") {
      lines.push(t`${policies.every_stage} → ${policies.spend_and_repairs}：之后不再每个阶段都停下。`);
    }
  }
  return lines;
}

async function confirmRun(req: CenterLaunchRequest) {
  await nextTick();
  if (!spendConfirm.value) return;
  const { projectId, runMode, askPolicy, target, fromStage, approval } = req;
  const launch = studioRunStore.runSummary?.launch;
  // The proposal this launch answers, or drops by starting over; any other one that turns up stops it.
  const waitingId = approval?.id ?? (fromStage && studioRunStore.pendingApproval?.approval_id);
  const actionLabel = approval || req.resume ? translate("继续制作") : translate("开始制作");
  // An approval keeps the pauses the run was started with; the engine restores them itself.
  const pauses = approval ? launch?.askPolicy : askPolicy;
  const lines = [[
    studioRunStore.runModeLabels[runMode],
    runMode === "ask" && pauses && studioRunStore.askPolicyLabels[pauses],
    target === "previs" ? translate("先出预演（只出图音）") : translate("全流程出片（含视频）"),
  ].filter(Boolean).join(" · ")];
  // An answer goes on with the same run, so its limit stays the total set at the start; a new number would add to it.
  const keptLimit = approval && launch?.maxBudgetUsd;
  if (approval) {
    if (!approval.price) lines.push(approval.label);
    if (keptLimit) lines.push(t`这一轮的花费上限不变：开始时设的 ${formatUsdAmount(keptLimit)}，到了就停。`);
  } else {
    if (runMode === "auto") lines.push(translate("导演会自动推进制作，缺少关键信息时会请你补充。"));
    if (fromStage) lines.push(translate("将按最新原文重新生成剧本。"));
  }

  const request = { projectId, target, fromStage };
  const outcome = await spendConfirm.value.run({
    title: t`确认${actionLabel}`,
    actionLabel,
    lines,
    warnings: launchWarnings(req),
    ownStep: approval?.price
      ? { label: approval.label, price: approval.price, next: pauses === "every_stage" ? translate("每个阶段开始前都会再问你") : undefined }
      : undefined,
    budgetUsd: keptLimit ? undefined : launch?.maxBudgetUsd ?? null,
    request: { ...request, kind: "run", params: { runMode } },
    exec: (estimateToken, maxBudgetUsd) => {
      if (!estimateToken) throw new Error(translate("费用估价已失效，请重新确认。"));
      const pending = studioRunStore.pendingApproval;
      if (
        projectId !== activeProjectId.value ||
        waitingId !== pending?.approval_id ||
        (approval && (approval.stale !== studioRunStore.approvalStale || approval.response.approvalEstimateToken !== pending?.estimate.estimate_token))
      ) {
        throw new Error(translate("项目或提案已变化，请重新确认。"));
      }
      return c2dPost("runStart", {
        ...request,
        runMode,
        ...(runMode === "ask" && !approval && { askPolicy }),
        ...(maxBudgetUsd !== undefined && { maxBudgetUsd }),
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
    if (!studioRunStore.c2dFolder) {
      ElMessage.warning("这个文件夹不是短片项目，请先新建项目。");
      return;
    }
    if (studioRunStore.projectReadOnly || studioRunStore.runSummary?.state === "running") {
      ElMessage.warning("项目正在运行（只读），停止后可发起新的运行");
      return;
    }
    if (studioRunStore.pendingApproval && !req.approval && !req.fromStage) {
      document.querySelector(".directorPane .directorProposal")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      ElMessage.warning("请先回应对话中的导演提案。");
      return;
    }
    try {
      if (!await preparePromptIfProvided(projectId, req.prompt, req.onAccepted)) return;
      if (req.runMode === "default") {
        openDefaultDialog(req);
        return;
      }
      // "continue" exists only for runs without the director; with one, "full" goes on from where the project is.
      const target = req.target === "continue" ? "full" : req.target;
      if (target === "full" && !req.fromStage && (!await settleCameras() || studioRunStore.launchRequest !== req)) return;
      await confirmRun({ ...req, projectId, target });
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
