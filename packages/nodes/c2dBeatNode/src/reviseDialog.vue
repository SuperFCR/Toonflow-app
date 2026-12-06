<template>
  <el-dialog
    :modelValue="modelValue"
    :title="`${wbTerm('fixSegment')} · ${shotId}${callId ? `（${callId}）` : ''}`"
    width="820px"
    appendToBody
    :closeOnClickModal="false"
    :beforeClose="beforeClose"
    @update:modelValue="(value: boolean) => emit('update:modelValue', value)"
    @closed="onClosed"
  >
    <div class="fixRoot">
      <template v-if="step === 'choose'">
        <p class="lead">先选怎么修。下一步会列出受影响的段、要花的钱和会调用大模型的步骤，你确认后才开始。</p>
        <div class="choiceCards">
          <section class="choiceCard" :class="{ active: mode === 'camera' }" @click="mode = 'camera'">
            <h4>手调机位后重拍</h4>
            <p>在预演台里手调本镜机位。预演免费、不调用大模型；重拍本段要付费。</p>
            <el-button size="small" type="primary" plain @click.stop="openDesk">打开预演台</el-button>
            <p v-if="path" class="mutedText">已调好 {{ path.keyframes.length }} 个关键帧</p>
          </section>
          <section class="choiceCard" :class="{ active: mode === 'replan' }" @click="mode = 'replan'">
            <h4>一句话让 AI 重新规划本镜（调用大模型）</h4>
            <p>说一句本镜机位哪里不好，AI 只重新规划本镜（调用大模型，计入用量）；重拍本段要付费。</p>
            <el-input v-model="note" type="textarea" :rows="3" maxlength="500" showWordLimit placeholder="例如：镜头太远，看不清她的表情，推近一些" @click.stop />
          </section>
          <section class="choiceCard" :class="{ active: mode === 'reshoot' }" @click="mode = 'reshoot'">
            <h4>直接重拍本段（付费）</h4>
            <p>不改机位，把你写的问题记成人工否决后重拍本段。重拍前只由程序按你选的问题类型补充固定约束，不用大模型改写提示词；你写的原因只作记录。审片、终审等会调用大模型的步骤，下一步按本段实际情况列出。</p>
            <el-input v-model="reason" type="textarea" :rows="2" maxlength="500" showWordLimit placeholder="哪里不好（必填）" @click.stop />
            <el-radio-group v-model="failureType" size="small" @click.stop>
              <el-radio-button v-for="(label, key) in failureTypeLabels" :key="key" :value="key">{{ label }}</el-radio-button>
            </el-radio-group>
          </section>
        </div>
      </template>

      <template v-else-if="step === 'impact'">
        <div class="stepHead">
          <strong>影响确认 · {{ fixModeLabels[mode] }}</strong>
          <el-button size="small" text :disabled="impactLoading" @click="step = 'choose'">上一步</el-button>
        </div>
        <div v-if="reconfirmNotice" class="warnText">{{ reconfirmNotice }}</div>
        <div v-if="impactLoading" class="mutedText">正在估算影响…</div>
        <div v-else-if="impactError" class="dangerText">{{ impactError }}</div>
        <template v-else-if="impact">
          <p v-if="!impact.exact" class="warnText">{{ wbTerm("inexactImpact") }}</p>
          <table class="impactTable">
            <thead>
              <tr><th>段</th><th>为什么受影响</th><th>要做什么</th><th>已用次数/上限</th><th>每次预计费用</th></tr>
            </thead>
            <tbody>
              <tr v-for="call in impact.calls" :key="call.call_id">
                <td><code>{{ call.call_id }}</code><div class="mutedText">{{ call.shot_ids.join("、") }}</div></td>
                <td>
                  {{ call.reason_zh || fixRoleLabels[call.role] || call.role }}
                  <div v-if="call.condition?.changed" class="warnText">条件已变{{ call.condition.reason ? `：${call.condition.reason}` : "" }}</div>
                </td>
                <td>
                  {{ fixActionLabels[call.action] || call.action }}
                  <div v-if="call.action === 'reshoot' && call.opening_regen" class="mutedText">开端图要重画</div>
                </td>
                <td>{{ call.quota ? `${call.quota.used}/${call.quota.max}` : "—" }}</td>
                <td>{{ costCell(call) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="!reshootCalls.length" class="warnText">
            这次没有需要重拍的段<template v-if="mode === 'camera'">；只改白模的话，用预演台里的「{{ wbTerm("applyFree") }}」即可</template>。
          </p>

          <div v-if="planWarnings.length" class="noteList">
            <div v-for="(line, i) in planWarnings" :key="`pw${i}`" class="dangerText">{{ line }}</div>
          </div>

          <dl class="stepLists">
            <dt>会调用大模型的步骤</dt>
            <dd><ul><li v-for="(line, i) in impact.llm_steps_zh" :key="`l${i}`">{{ line }}</li><li v-if="!impact.llm_steps_zh.length">无</li></ul></dd>
            <dt>会花钱的步骤</dt>
            <dd><ul><li v-for="(line, i) in impact.paid_steps_zh" :key="`p${i}`">{{ line }}</li><li v-if="!impact.paid_steps_zh.length">无</li></ul></dd>
            <dt>预算</dt>
            <dd>{{ budgetText }}</dd>
            <template v-if="impact.notes_zh.length">
              <dt>说明</dt>
              <dd><ul><li v-for="(line, i) in impact.notes_zh" :key="`n${i}`">{{ line }}</li></ul></dd>
            </template>
          </dl>
          <p class="mutedText">{{ wbTerm("quotaNotReset").replace("{max}", String(quotaMax || "—")) }}。生成开始后不能中途取消，只能在两步之间停下。</p>
          <div v-if="impact.blockers.length" class="noteList">
            <div v-for="(blocker, i) in impact.blockers" :key="`b${i}`" class="dangerText">
              不能开始{{ blocker.call_id ? `（${blocker.call_id}）` : "" }}：{{ blocker.message_zh || blockerLabels[blocker.code] || blocker.code }}
            </div>
          </div>
        </template>
      </template>

      <template v-else>
        <div class="stepHead">
          <strong>执行中 · {{ fixModeLabels[mode] }}</strong>
        </div>
        <ol class="runSteps">
          <li v-for="item in runSteps" :key="item.name" :class="item.state">
            <span class="stepName">{{ item.label }}</span>
            <span v-if="item.state === 'ok'" class="okText">完成</span>
            <span v-else-if="item.state === 'failed'" class="dangerText">失败</span>
            <span v-if="item.llmCalls" class="mutedText">调用大模型 {{ item.llmCalls }} 次</span>
            <div v-if="item.message" class="mutedText">{{ item.message }}</div>
          </li>
        </ol>
        <el-progress v-if="running" :percentage="job?.progress ?? 0" :strokeWidth="8" />
        <p v-if="running" class="mutedText">{{ job?.message || "已提交…" }}　生成中途不能取消；关掉这个窗口不会停止作业，可在作业列表查看。</p>
        <div v-if="runError" class="dangerText">{{ runError }}</div>
        <template v-if="runResult && !running">
          <p v-if="runResult.ok" class="okText">
            已重拍{{ runResult.reshotCalls.length ? `：${runResult.reshotCalls.join("、")}` : "（没有段需要重拍）" }}，成片已重新导出。
            <a v-if="runResult.finalVideo" :href="mediaUrl(runResult.finalVideo)" target="_blank" rel="noopener">打开成片</a>
          </p>
          <p v-else class="dangerText">
            停在：{{ runResult.stoppedAt ? fixStoppedAtLabels[runResult.stoppedAt] || runResult.stoppedAt : "未知步骤" }}{{ runResult.message ? `。${runResult.message}` : "" }}
          </p>
        </template>
      </template>
    </div>

    <template #footer>
      <el-button @click="requestClose">{{ step === "run" && !running ? "关闭" : "取消" }}</el-button>
      <el-button v-if="step === 'choose'" type="primary" :disabled="!canGoImpact" @click="goImpact()">下一步：看影响</el-button>
      <el-button v-if="step === 'impact'" type="primary" :disabled="!canConfirm" @click="confirmRun">{{ confirmText }}</el-button>
      <el-button v-if="step === 'run' && !running && !runResult?.ok" @click="step = 'choose'">回到第一步</el-button>
    </template>
  </el-dialog>

  <cameraDesk v-model="deskVisible" :projectId="projectId" :shotId="shotId" mode="fix" @next="onDeskPath" />
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { ElButton, ElDialog, ElInput, ElMessage, ElMessageBox, ElProgress, ElRadioButton, ElRadioGroup } from "element-plus";
import { emitC2dRefresh } from "@toonflow/node-shared/c2dClient";
import { wbTerm } from "@toonflow/node-shared/c2dWhitebox";
import {
  C2dApiError,
  failureTypeLabels,
  fixActionLabels,
  fixModeLabels,
  fixRoleLabels,
  fixStepLabels,
  fixStoppedAtLabels,
  formatUsd,
  getFixImpact,
  reconfirmImpactOf,
  startFixRun,
  waitC2dJob,
  type C2dJob,
  type DeskInterpolation,
  type DeskKeyframe,
  type FailureType,
  type FixImpactCall,
  type FixImpactRequest,
  type FixImpactResponse,
  type FixRunJobResult,
  type FixStepName,
} from "@toonflow/node-shared/c2dCameraEdit";
import cameraDesk from "./cameraDesk.vue";
import { clearDeskDraft } from "./deskCamera";

type FixRunMode = "camera" | "replan" | "reshoot";

const props = defineProps<{
  modelValue: boolean;
  projectId: string;
  shotId: string;
  callId?: string | null;
}>();

const emit = defineEmits<{ "update:modelValue": [value: boolean] }>();

const step = ref<"choose" | "impact" | "run">("choose");
const mode = ref<FixRunMode>("camera");
const note = ref("");
const reason = ref("");
const failureType = ref<FailureType>("camera");
const path = shallowRef<{ keyframes: DeskKeyframe[]; interpolation: DeskInterpolation } | null>(null);
const deskVisible = ref(false);
const impactRes = shallowRef<FixImpactResponse | null>(null);
const impactLoading = ref(false);
const impactError = ref("");
const reconfirmNotice = ref("");
const job = shallowRef<C2dJob<FixRunJobResult> | null>(null);
const running = ref(false);
const runError = ref("");
let waitAbort: AbortController | null = null;

const blockerLabels: Record<string, string> = {
  quota_exhausted: "这一段的生成次数已用完",
  budget_exceeded: "最低花费已超过预算剩余",
  busy: "这一段正在生成中",
  not_compiled: "项目还没编译到 04，没有可重拍的段",
};

const impact = computed(() => impactRes.value?.impact ?? null);
const reshootCalls = computed(() => impact.value?.calls.filter(call => call.action === "reshoot") ?? []);
const quotaMax = computed(() => Math.max(0, ...(impact.value?.calls ?? []).map(call => call.quota?.max ?? 0)));
const runResult = computed(() => (job.value?.status === "succeeded" ? job.value.result : null));

const canGoImpact = computed(() => {
  if (mode.value === "camera") return Boolean(path.value?.keyframes.length);
  if (mode.value === "replan") return Boolean(note.value.trim());
  return Boolean(reason.value.trim());
});

const canConfirm = computed(() => Boolean(impact.value) && !impactLoading.value && !running.value
  && !impact.value!.blockers.length && reshootCalls.value.length > 0);

const confirmText = computed(() => {
  const cost = impact.value?.cost;
  const count = reshootCalls.value.length;
  const unknown = cost?.unknown_calls.length ?? count;
  if (!cost || unknown >= count) return `确认：重拍 ${count} 段（付费，${wbTerm("costUnknown")}）`;
  return `确认：重拍 ${count} 段（付费，预计 ${formatUsd(cost.min_usd)}–${formatUsd(cost.max_usd)}）${unknown ? `，另有 ${unknown} 段费用未知` : ""}`;
});

const budgetText = computed(() => {
  const budget = impact.value?.budget;
  if (!budget) return "—";
  const spent = typeof budget.spent_usd === "number" ? `已花 ${formatUsd(budget.spent_usd)}` : "已花金额未知";
  if (budget.limit_usd == null) return `没有设预算上限（${spent}）`;
  return `剩余 ${typeof budget.remaining_usd === "number" ? formatUsd(budget.remaining_usd) : "未知"}（上限 ${formatUsd(budget.limit_usd)}，${spent}）`;
});

const planWarnings = computed(() => {
  const plan = impactRes.value?.previsPlan;
  if (!plan) return [];
  const lines: string[] = [];
  if (plan.allow_draft_video?.[props.shotId] === false) lines.push(`本镜：${wbTerm("draftVideoDropped")}`);
  const errors = (plan.issues?.[props.shotId] ?? []).filter(issue => issue.severity === "error");
  if (errors.length) lines.push(`本镜几何检查有 ${errors.length} 个错误（只报告，不会自动改你的机位）：${errors.map(issue => issue.code).join("、")}`);
  const renamed = Object.keys(plan.plate_renames ?? {});
  if (renamed.length) lines.push(`同机位组的底图跟着变：${renamed.join("、")}`);
  return lines;
});

const plannedSteps = computed<FixStepName[]>(() => ({
  camera: ["apply", "recompile", "generate", "export"],
  replan: ["replan", "recompile", "generate", "export"],
  reshoot: ["reject", "generate", "export"],
} satisfies Record<FixRunMode, FixStepName[]>)[mode.value]);

const runSteps = computed(() => {
  const done = runResult.value?.steps ?? [];
  return plannedSteps.value.map((name) => {
    const rows = done.filter(row => row.name === name);
    const failed = rows.some(row => !row.ok);
    return {
      name,
      label: fixStepLabels[name],
      state: failed ? "failed" : rows.length ? "ok" : "pending",
      llmCalls: rows.reduce((sum, row) => sum + (row.llmCalls || 0), 0),
      message: rows.map(row => row.message).filter(Boolean).join("；"),
    };
  });
});

function costCell(call: FixImpactCall) {
  if (call.action === "reshoot") return formatUsd(call.cost_per_take_usd);
  if (call.action === "rereview") return "不花视频钱";
  return "免费";
}

// v busts the media cache: the re-exported film keeps its path.
function mediaUrl(rel: string) {
  const version = Math.round(job.value?.updatedAt ?? 0);
  return `/api/c2d/media?projectId=${encodeURIComponent(props.projectId)}&path=${encodeURIComponent(rel)}&v=${version}`;
}

watch(() => props.modelValue, (open) => {
  if (!open) return;
  step.value = "choose";
  mode.value = "camera";
  note.value = "";
  reason.value = "";
  failureType.value = "camera";
  path.value = null;
  impactRes.value = null;
  impactError.value = "";
  reconfirmNotice.value = "";
  job.value = null;
  runError.value = "";
}, { immediate: true });

function openDesk() {
  mode.value = "camera";
  deskVisible.value = true;
}

function onDeskPath(next: { keyframes: DeskKeyframe[]; interpolation: DeskInterpolation }) {
  path.value = next;
  deskVisible.value = false;
  mode.value = "camera";
  void goImpact();
}

function impactRequest(): FixImpactRequest {
  const base = { projectId: props.projectId, shotId: props.shotId, mode: mode.value };
  if (mode.value === "camera") return { ...base, keyframes: path.value?.keyframes ?? [], interpolation: path.value?.interpolation ?? "monotone_cubic" };
  if (mode.value === "replan") return { ...base, note: note.value.trim() };
  return base;
}

async function goImpact(notice = "") {
  step.value = "impact";
  reconfirmNotice.value = notice;
  impactRes.value = null;
  impactError.value = "";
  impactLoading.value = true;
  try {
    impactRes.value = await getFixImpact(impactRequest());
  } catch (err) {
    impactError.value = err instanceof Error ? err.message : "估算影响失败";
  } finally {
    impactLoading.value = false;
  }
}

async function confirmRun() {
  const res = impactRes.value;
  if (!res || !canConfirm.value) return;
  step.value = "run";
  running.value = true;
  runError.value = "";
  job.value = null;
  waitAbort = new AbortController();
  try {
    const started = await startFixRun({
      projectId: props.projectId,
      shotId: props.shotId,
      mode: mode.value,
      impactToken: res.impactToken,
      patchFileSha: res.patchFileSha,
      ...(mode.value === "camera" && path.value ? path.value : {}),
      ...(mode.value === "replan" ? { note: note.value.trim() } : {}),
      ...(mode.value === "reshoot" ? { reason: reason.value.trim(), failureType: failureType.value } : {}),
    });
    job.value = started.job;
    const done = await waitC2dJob<FixRunJobResult>(props.projectId, started.job.jobId, (row) => {
      job.value = row;
    }, { signal: waitAbort.signal });
    job.value = done;
    emitC2dRefresh(props.projectId);
    if (done.status !== "succeeded") {
      runError.value = done.error || done.message || "返修作业失败";
      return;
    }
    const result = done.result;
    // The job recomputed the impact itself; show it as is and confirm again with its token. Without one
    // (that recompute failed) the run step shows the stop and its message, and「回到第一步」starts over.
    const fresh = reconfirmImpactOf(result);
    if (fresh) {
      step.value = "impact";
      reconfirmNotice.value = `影响范围比刚才确认的大，已在重拍前停下（没有花视频钱）。请看新的影响再确认一次。${result?.message ? `（${result.message}）` : ""}`;
      impactError.value = "";
      impactRes.value = fresh;
      return;
    }
    if (result?.ok && mode.value === "camera") clearDeskDraft(props.projectId, props.shotId);
  } catch (err) {
    if (waitAbort?.signal.aborted) return;
    if (err instanceof C2dApiError && err.errorCode === "impact_changed") {
      running.value = false;
      await goImpact("影响范围刚变了，以下是重新估算的结果，请再确认一次。");
      return;
    }
    runError.value = err instanceof Error ? err.message : "返修作业失败";
  } finally {
    running.value = false;
    waitAbort = null;
  }
}

async function beforeClose(done: () => void) {
  if (running.value) {
    const ok = await ElMessageBox.confirm("返修作业会在后台继续（包括付费重拍），关掉窗口不会停止它，可在作业列表查看。确定关闭？", "关闭返修窗口", {
      confirmButtonText: "关闭窗口",
      cancelButtonText: "留在这里",
      type: "warning",
      closeOnClickModal: false,
      distinguishCancelAndClose: true,
    }).then(() => true, () => false);
    if (!ok) return;
    waitAbort?.abort();
    ElMessage.info("返修作业仍在后台运行，可在作业列表查看");
  }
  done();
}

function requestClose() {
  void beforeClose(() => emit("update:modelValue", false));
}

function onClosed() {
  waitAbort?.abort();
}
</script>

<style lang="scss" scoped>
.fixRoot {
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;

  .lead {
    margin: 0;
    color: var(--el-text-color-regular);
  }

  .choiceCards {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;

    .choiceCard {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px;
      border: 1px solid var(--el-border-color);
      border-radius: 8px;
      cursor: pointer;

      &.active {
        border-color: var(--el-color-primary);
        box-shadow: 0 0 0 1px var(--el-color-primary);
      }

      h4 {
        margin: 0;
        font-size: 13px;
      }

      p {
        margin: 0;
        font-size: 12px;
        line-height: 1.5;
        color: var(--el-text-color-regular);
      }
    }
  }

  .stepHead {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .impactTable {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;

    th,
    td {
      padding: 5px 6px;
      border-bottom: 1px solid var(--el-border-color-lighter);
      text-align: left;
      vertical-align: top;
    }

    th {
      color: var(--el-text-color-secondary);
      font-weight: 600;
    }
  }

  .stepLists {
    display: grid;
    grid-template-columns: 120px 1fr;
    gap: 4px 10px;
    margin: 0;

    dt {
      color: var(--el-text-color-secondary);
    }

    dd {
      margin: 0;
    }

    ul {
      margin: 0;
      padding-left: 16px;
    }
  }

  .runSteps {
    margin: 0;
    padding-left: 20px;

    li {
      margin-bottom: 4px;

      &.pending .stepName {
        color: var(--el-text-color-secondary);
      }

      span + span {
        margin-left: 6px;
      }
    }
  }

  .noteList {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .mutedText {
    color: var(--el-text-color-secondary);
  }

  .warnText {
    color: var(--el-color-warning-dark-2);
  }

  .dangerText {
    color: var(--el-color-danger);
  }

  .okText {
    color: var(--el-color-success);
  }
}
</style>
