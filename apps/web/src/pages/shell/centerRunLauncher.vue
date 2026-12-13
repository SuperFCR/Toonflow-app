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
import type { C2dJob } from "@code2verse/node-shared/c2dCameraEdit";
import c2dSpendConfirm from "@code2verse/node-shared/c2dSpendConfirm";
import c2dRunDialog from "@/pages/workspace/components/c2dRunDialog.vue";
import { useStudioRunStore, type LaunchSpendTier } from "@/stores/studioRun";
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
  await c2dPost("saveScript", { projectId, scriptText: trimmed });
  onAccepted?.();
  emitC2dRefresh();
  return hadRunBefore ? ("upstream_01" as const) : null;
}

async function openAutoConfirm(options: {
  projectId: string;
  target: LaunchSpendTier;
  fromStage?: "upstream_01" | null;
}) {
  await nextTick();
  if (!spendConfirm.value) return;
  const isPrevis = options.target === "previs";
  const actionLabel = isPrevis ? "全自动先出预演" : "全自动出片";
  const lines = [
    "按「全自动」一路往前做，中途不停下来问人；修不好的镜头用保底做法顶上，并记进右栏「清单」。",
    isPrevis
      ? "本次档位：先出图、声音和 03 预演（做到 03 编译为止，不拍 04 视频）。"
      : "本次档位：全流程出片（包含图片、声音、04 视频拍摄与 05 终剪交片）。",
    ...(options.fromStage === "upstream_01"
      ? ["将按刚输入的一句话需求从「01 剧本」开始重新生成。"]
      : []),
    "点击确认前不会开始运行，也不会产生任何费用。",
  ];

  const outcome = await spendConfirm.value.run({
    title: `确认${actionLabel}`,
    actionLabel,
    lines,
    request: {
      projectId: options.projectId,
      kind: "run",
      target: options.target,
      ...(options.fromStage ? { fromStage: options.fromStage } : {}),
    },
    exec: estimateToken =>
      c2dPost<{ ok: boolean; job?: C2dJob<unknown> }>("runStart", {
        projectId: options.projectId,
        target: options.target,
        runMode: "auto",
        ...(options.fromStage ? { fromStage: options.fromStage } : {}),
        confirmSpend: true,
        estimateToken,
      }),
  });
  if (!outcome.ok) return;
  ElMessage.success(`已开始${actionLabel}。上方「运行记录」会实时更新每一步进度。`);
  emitC2dRefresh();
  void studioRunStore.loadRunSummary(options.projectId, { incremental: true });
}

watch(
  () => studioRunStore.launchRequest,
  async req => {
    if (!req) return;
    const pid = activeProjectId.value;
    if (!pid) {
      ElMessage.warning("请先打开或创建一个项目");
      return;
    }
    if (studioRunStore.projectReadOnly) {
      ElMessage.warning("项目正在运行（只读），停止后可发起新的运行");
      return;
    }
    try {
      const savedFromStage = await preparePromptIfProvided(pid, req.prompt, req.onAccepted);
      const fromStage = savedFromStage ?? req.fromStage ?? null;
      if (studioRunStore.launchRunMode === "default" || req.targetOverride === "continue") {
        openDefaultDialog({
          target: req.targetOverride ?? studioRunStore.launchSpendTier,
          fromStage,
        });
        return;
      }
      const target: LaunchSpendTier = req.targetOverride === "previs"
        ? "previs"
        : req.targetOverride === "full"
          ? "full"
          : studioRunStore.launchSpendTier;
      await openAutoConfirm({ projectId: pid, target, fromStage });
    } catch (err) {
      ElMessage.error(c2dErrorText(err, "无法发起运行"));
    }
  },
);

watch(
  () => [props.projectOpen, activeProjectId.value] as const,
  async ([open, pid]) => {
    if (!open || !pid) return;
    const queued = studioRunStore.consumeNewProjectLaunch(pid);
    if (!queued) return;
    try {
      if (queued.runMode === "default") {
        openDefaultDialog({ target: queued.target, fromStage: null });
      } else {
        await openAutoConfirm({ projectId: pid, target: queued.target, fromStage: null });
      }
    } catch (err) {
      ElMessage.error(c2dErrorText(err, "无法打开发起确认框"));
    }
  },
  { immediate: true },
);

function handleOpenRunDialogEvent(ev: Event) {
  const detail = (ev as CustomEvent<C2dOpenRunDialogDetail>).detail;
  const pid = activeProjectId.value;
  if (!pid || (detail?.projectId && detail.projectId !== pid)) return;
  if (studioRunStore.launchRunMode === "auto" && detail?.target !== "continue") {
    const target: LaunchSpendTier = detail?.target === "previs" ? "previs" : studioRunStore.launchSpendTier;
    void openAutoConfirm({
      projectId: pid,
      target,
      fromStage: detail?.fromStage ?? null,
    }).catch(err => ElMessage.error(c2dErrorText(err, "无法打开发起确认框")));
    return;
  }
  openDefaultDialog({ target: detail?.target ?? null, fromStage: detail?.fromStage ?? null });
}

function onDialogStarted() {
  const pid = activeProjectId.value;
  emitC2dRefresh();
  if (pid) void studioRunStore.loadRunSummary(pid, { incremental: true });
}

onMounted(() => {
  window.addEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
});

onUnmounted(() => {
  window.removeEventListener("c2dOpenRunDialog", handleOpenRunDialogEvent);
});
</script>
