<template>
  <header class="c2dStageBar" role="region" aria-label="Code2Verse 阶段与项目控制栏">
    <div class="leftCluster">
      <span class="brandBadge">Code2Verse</span>
      <el-select
        :modelValue="activeProjectId"
        placeholder="选择统一纳管项目"
        size="small"
        filterable
        class="projectSelect"
        @change="switchProject">
        <el-option
          v-for="item in projects"
          :key="item.projectId"
          :label="`${item.title} [${item.sourceBadge}]`"
          :value="item.projectId" />
      </el-select>
      <el-button size="small" type="primary" @click="createVisible = true">+ 新建/上传剧本</el-button>
    </div>

    <div class="stagesCluster">
      <button
        v-for="st in stages"
        :key="st.id"
        type="button"
        class="stagePill"
        :class="st.status"
        :title="`点击运行阶段 ${st.id} ($0 预演模式)`"
        @click="triggerStage(st.id)">
        <span class="dot" />
        <span>{{ st.label }}</span>
      </button>
      <el-button
        v-if="pausedAt02a"
        size="small"
        type="warning"
        :loading="busy"
        @click="release02aGate">
        ✅ 放行 02A 进入下游
      </el-button>
      <el-button
        v-else
        size="small"
        type="success"
        plain
        :loading="busy"
        @click="triggerStage('ALL')">
        ▶ 全流程预演
      </el-button>
    </div>

    <div class="rightCluster">
      <el-tag v-if="runningJobTitle" size="small" type="primary" effect="dark">
        ⏳ {{ runningJobTitle }} ({{ runningJobPct }}%)
      </el-tag>
      <el-tooltip content="账本统计：已知 API 花费 + 订阅/预演调用次数 (artifacts/ledger.jsonl)" placement="bottom" :showArrow="false">
        <span class="ledgerBadge">
          💰 ${{ ledger.knownUsd.toFixed(2) }} · 订阅 {{ ledger.subscriptionCount }} · 预演 {{ ledger.dryPreviewCount }}
        </span>
      </el-tooltip>
      <el-tooltip content="开启后右侧常驻 Agent 执行抽卡/Rollout 等操作不再弹确认卡" placement="bottom" :showArrow="false">
        <el-switch v-model="autoApprovePaid" size="small" activeText="免确认" @change="persistAutoApprove" />
      </el-tooltip>
    </div>
  </header>

  <el-dialog v-model="createVisible" title="新建 Code2Verse 剧本画布项目（支持三通道自动识别）" width="620px" appendToBody>
    <div class="createForm">
      <div class="formRow">
        <span>项目标题</span>
        <el-input v-model="newForm.title" placeholder="例如：雨夜追缉第一集" />
      </div>
      <div class="formRow">
        <span>画幅比例</span>
        <el-select v-model="newForm.aspectRatio" style="width: 140px">
          <el-option label="16:9 横屏电影" value="16:9" />
          <el-option label="9:16 竖屏短剧" value="9:16" />
        </el-select>
        <span>跑完 01 后停在 02A 审卡 (`--pause-at-02a`)</span>
        <el-switch v-model="newForm.pauseAt02a" />
      </div>
      <div class="uploadRow">
        <input ref="scriptFileRef" type="file" accept=".txt,.md,.json" class="hiddenInput" @change="loadScriptFile" />
        <el-button size="small" @click="scriptFileRef?.click()">📄 从本地上传剧本文件 (.txt / .md)</el-button>
      </div>
      <el-input
        v-model="newForm.scriptText"
        type="textarea"
        :rows="10"
        placeholder="直接粘贴一句话创意 (Ch1) / 小说章节 (Ch2) / 成品剧本 (Ch3，原台词 100% 逐字守恒，自动过滤 时间/地点/人物 抬头)" />
    </div>
    <template #footer>
      <el-button @click="createVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="submitCreate">创建项目并生成画布</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import http from "@/lib/http";
import { saveSettings, settings } from "@/stores/settings";
import { useWorkspaceStore } from "@/stores/workspace";
import { ElButton, ElDialog, ElInput, ElMessage, ElOption, ElSelect, ElSwitch, ElTag, ElTooltip } from "element-plus";

type ProjectSummary = {
  projectId: string;
  title: string;
  sourceBadge: string;
};

type StageItem = {
  id: string;
  label: string;
  status: string;
};

type SyncResponse = {
  projectId: string;
  workspaceDirectory: string;
  canvasFileName: string;
  revision: string;
  graph: {
    project: { pausedAt02a: boolean };
    stages: StageItem[];
    ledger: { knownUsd: number; subscriptionCount: number; dryPreviewCount: number };
    toonflowCanvas?: { nodes?: unknown[]; edges?: unknown[] };
  };
};

const props = defineProps<{
  activateCanvas?: (fileName: string) => Promise<void>;
  applyExternalCanvas?: (payload?: { nodes?: unknown[]; edges?: unknown[] }) => void;
}>();

const workspaceStore = useWorkspaceStore();
const projects = ref<ProjectSummary[]>([]);
const stages = ref<StageItem[]>([
  { id: "01", label: "01 剧本", status: "pending" },
  { id: "02A", label: "02A 资产", status: "pending" },
  { id: "02B", label: "02B 分镜", status: "pending" },
  { id: "03", label: "03 空间", status: "pending" },
  { id: "04", label: "04 Rollout", status: "pending" },
  { id: "05", label: "05 终剪", status: "pending" },
]);
const pausedAt02a = ref(false);
const ledger = reactive({ knownUsd: 0, subscriptionCount: 0, dryPreviewCount: 0 });
const busy = ref(false);
const createVisible = ref(false);
const scriptFileRef = ref<HTMLInputElement>();
const runningJobTitle = ref("");
const runningJobPct = ref(0);
const autoApprovePaid = ref(false);

const newForm = reactive({
  title: "",
  aspectRatio: "16:9",
  pauseAt02a: true,
  scriptText: "",
});

const activeProjectId = computed(() => {
  const dir = workspaceStore.project?.directory || "";
  const tail = dir.split(/[\\/]/).filter(Boolean).at(-1) || "";
  return projects.value.some(p => p.projectId === tail) ? tail : (projects.value[0]?.projectId || "");
});

let eventSource: EventSource | null = null;
let jobPollTimer: ReturnType<typeof setInterval> | null = null;

function watchActiveJobsUntilSettled(projectId: string) {
  if (jobPollTimer || !projectId) return;
  let idleTicks = 0;
  jobPollTimer = setInterval(async () => {
    try {
      const data = await http<{ jobs: { jobId: string; status: string; title?: string; progress?: number; error?: string }[] }>({
        method: "GET",
        url: "/api/c2d/jobs",
        params: { projectId },
      });
      const active = (data.jobs || []).find(j => j.status === "queued" || j.status === "running");
      if (active) {
        idleTicks = 0;
        runningJobTitle.value = active.title || "运行中";
        runningJobPct.value = active.progress ?? 10;
      } else {
        idleTicks++;
        if (runningJobTitle.value || idleTicks === 1) {
          runningJobTitle.value = "";
          await refreshCurrentGraph(projectId, true);
        }
        if (idleTicks >= 2 && jobPollTimer) {
          clearInterval(jobPollTimer);
          jobPollTimer = null;
        }
      }
    } catch {
      if (jobPollTimer) {
        clearInterval(jobPollTimer);
        jobPollTimer = null;
      }
    }
  }, 550);
}

function applyGraphSummary(graph: SyncResponse["graph"]) {
  stages.value = graph.stages || stages.value;
  pausedAt02a.value = !!graph.project?.pausedAt02a;
  ledger.knownUsd = graph.ledger?.knownUsd ?? 0;
  ledger.subscriptionCount = graph.ledger?.subscriptionCount ?? 0;
  ledger.dryPreviewCount = graph.ledger?.dryPreviewCount ?? 0;
}

async function loadProjectList() {
  const data = await http<{ projects: ProjectSummary[]; defaultProjectId?: string }>({
    method: "GET",
    url: "/api/c2d/projects",
  });
  projects.value = data.projects || [];
  const toolConfigs = (settings.value.toolConfigs ?? {}) as Record<string, { autoApprovePaidOps?: boolean }>;
  autoApprovePaid.value = !!toolConfigs.c2dOperator?.autoApprovePaidOps;

  const currentTail = (workspaceStore.project?.directory || "").split(/[\\/]/).filter(Boolean).at(-1) || "";
  const currentValid = Boolean(currentTail && projects.value.some(p => p.projectId === currentTail));
  if ((!workspaceStore.project || !currentValid) && data.defaultProjectId) {
    await switchProject(data.defaultProjectId);
  } else if (activeProjectId.value) {
    await refreshCurrentGraph(activeProjectId.value, false);
  }
}

async function refreshCurrentGraph(projectId: string, reloadCanvasFile = true) {
  if (!projectId) return;
  const synced = await http<SyncResponse>({
    method: "POST",
    url: "/api/c2d/syncCanvas",
    data: { projectId },
  });
  applyGraphSummary(synced.graph);
  if (workspaceStore.project?.directory === synced.workspaceDirectory) {
    if (reloadCanvasFile && props.activateCanvas) {
      await props.activateCanvas(synced.canvasFileName).catch(() => undefined);
    }
    props.applyExternalCanvas?.(synced.graph.toonflowCanvas);
  }
}

async function switchProject(projectId: string) {
  if (!projectId) return;
  busy.value = true;
  try {
    const synced = await http<SyncResponse>({
      method: "POST",
      url: "/api/c2d/syncCanvas",
      data: { projectId },
    });
    applyGraphSummary(synced.graph);
    await workspaceStore.openProject(synced.workspaceDirectory);
    if (props.activateCanvas) {
      await props.activateCanvas(synced.canvasFileName).catch(() => undefined);
    }
    props.applyExternalCanvas?.(synced.graph.toonflowCanvas);
    connectEvents(projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "切换项目失败");
  } finally {
    busy.value = false;
  }
}

function connectEvents(projectId: string) {
  eventSource?.close();
  eventSource = null;
  if (!projectId) return;
  const es = new EventSource(`/api/c2d/events?projectId=${encodeURIComponent(projectId)}`);
  es.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data) as {
        type?: string;
        job?: { title?: string; progress?: number; status?: string; error?: string };
      };
      if (msg.type === "jobUpdate" && msg.job) {
        runningJobTitle.value = msg.job.title || "运行中";
        runningJobPct.value = msg.job.progress ?? 0;
      } else if (msg.type === "jobDone") {
        runningJobTitle.value = "";
        void refreshCurrentGraph(projectId, true);
      } else if (msg.type === "jobError" && msg.job) {
        runningJobTitle.value = "";
        ElMessage.error(msg.job.error || "后台任务失败");
      } else if (msg.type === "graphChanged") {
        void refreshCurrentGraph(projectId, true);
      }
    } catch {
      // ignore heartbeat parse
    }
  };
  eventSource = es;
}

async function triggerStage(stageId: string) {
  const pid = activeProjectId.value;
  if (!pid) return;
  busy.value = true;
  try {
    await http({
      method: "POST",
      url: "/api/c2d/runStage",
      data: { projectId: pid, stage: stageId, executionMode: "dry" },
    });
    watchActiveJobsUntilSettled(pid);
    ElMessage.success(`已启动阶段 ${stageId} ($0 预演模式)`);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "启动阶段失败");
  } finally {
    busy.value = false;
  }
}

async function release02aGate() {
  const pid = activeProjectId.value;
  if (!pid) return;
  busy.value = true;
  try {
    await http({
      method: "POST",
      url: "/api/c2d/approve02a",
      data: { projectId: pid },
    });
    pausedAt02a.value = false;
    ElMessage.success("02A 已放行，现在可以点击 02B / 04 / 05 继续推进");
    await refreshCurrentGraph(pid, false);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "放行失败");
  } finally {
    busy.value = false;
  }
}

async function loadScriptFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  newForm.scriptText = await file.text();
  if (!newForm.title) newForm.title = file.name.replace(/\.[^.]+$/, "");
}

async function submitCreate() {
  if (!newForm.scriptText.trim()) {
    ElMessage.warning("请先输入或上传剧本内容");
    return;
  }
  busy.value = true;
  try {
    const res = await http<{ projectId: string }>({
      method: "POST",
      url: "/api/c2d/createProject",
      data: {
        title: newForm.title || "新建短剧项目",
        scriptText: newForm.scriptText,
        aspectRatio: newForm.aspectRatio,
        pauseAt02a: newForm.pauseAt02a,
      },
    });
    createVisible.value = false;
    newForm.scriptText = "";
    await loadProjectList();
    await switchProject(res.projectId);
    ElMessage.success("新项目已创建并生成画布");
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "创建失败");
  } finally {
    busy.value = false;
  }
}

async function persistAutoApprove(val: string | number | boolean) {
  const boolVal = Boolean(val);
  await saveSettings((current) => {
    const prevConfigs = (current.toolConfigs ?? {}) as Record<string, Record<string, unknown>>;
    return {
      toolConfigs: {
        ...prevConfigs,
        c2dOperator: {
          ...(prevConfigs.c2dOperator ?? {}),
          autoApprovePaidOps: boolVal,
        },
      },
    };
  });
}

function handleCustomRefresh(ev: Event) {
  const pid = (ev as CustomEvent<{ projectId?: string }>).detail?.projectId || activeProjectId.value;
  if (pid) {
    void refreshCurrentGraph(pid, true);
    watchActiveJobsUntilSettled(pid);
  }
}

watch(activeProjectId, (pid) => {
  if (pid) connectEvents(pid);
});

onMounted(() => {
  window.addEventListener("c2dRefresh", handleCustomRefresh);
  void loadProjectList().catch(() => undefined);
});

onScopeDispose(() => {
  window.removeEventListener("c2dRefresh", handleCustomRefresh);
  eventSource?.close();
  if (jobPollTimer) {
    clearInterval(jobPollTimer);
    jobPollTimer = null;
  }
});
</script>

<style lang="scss" scoped>
.c2dStageBar {
  position: fixed;
  top: 10px;
  left: 68px;
  right: calc(var(--agentWidth, 0px) + 16px);
  z-index: 25;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 12px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--el-bg-color-overlay) 92%, transparent);
  backdrop-filter: blur(10px);
  border: 1px solid var(--el-border-color-light);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
  pointer-events: auto;
  flex-wrap: wrap;

  .leftCluster,
  .stagesCluster,
  .rightCluster {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .brandBadge {
    font-size: 12px;
    font-weight: 700;
    padding: 3px 8px;
    border-radius: 6px;
    background: linear-gradient(135deg, #0ea5e9, #6366f1);
    color: #fff;
  }

  .projectSelect {
    width: 240px;
  }

  .stagePill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 999px;
    border: 1px solid var(--el-border-color);
    background: var(--el-fill-color-blank);
    color: var(--el-text-color-regular);
    font-size: 12px;
    cursor: pointer;

    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #94a3b8;
    }

    &.done .dot {
      background: #10b981;
    }

    &.paused {
      border-color: #f59e0b;

      .dot {
        background: #f59e0b;
      }
    }

    &.running {
      border-color: #3b82f6;

      .dot {
        background: #3b82f6;
      }
    }

    &.failed {
      border-color: #ef4444;

      .dot {
        background: #ef4444;
      }
    }
  }

  .ledgerBadge {
    font-size: 12px;
    padding: 3px 8px;
    border-radius: 6px;
    background: var(--el-fill-color-light);
    color: var(--el-text-color-regular);
    white-space: nowrap;
  }
}

.createForm {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .formRow {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
  }

  .uploadRow {
    display: flex;
    align-items: center;

    .hiddenInput {
      display: none;
    }
  }
}
</style>
