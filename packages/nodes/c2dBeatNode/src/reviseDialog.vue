<template>
  <el-dialog
    :modelValue="modelValue"
    :title="dialogTitle"
    width="880px"
    appendToBody
    :closeOnClickModal="false"
    :beforeClose="beforeClose"
    @update:modelValue="(value: boolean) => emit('update:modelValue', value)"
    @closed="onClosed"
  >
    <div class="reviseRoot">
      <div v-if="readOnly" class="warnText">{{ c2dReadOnlyTip }}：可以看选项、对比和返修记录，执行和退回要等运行停下。</div>

      <!-- 1. 选择问题类型 -->
      <template v-if="step === 'ask'">
        <div class="stepHead">
          <strong>选择问题类型</strong>
          <el-button size="small" text type="primary" @click="openRecords">返修记录</el-button>
        </div>
        <p class="lead">选择需要调整的方向，系统将按成本由低到高推荐返修方案，并标明是否调用大模型或产生生成费用。</p>
        <div class="categoryGrid">
          <button v-for="item in categoryItems" :key="item.key" type="button" class="categoryCard" @click="chooseCategory(item.key)">
            <strong>{{ fixCategoryLabels[item.key] }}</strong>
            <span>{{ item.hint }}</span>
          </button>
        </div>
      </template>

      <!-- 2. 推荐修法 + 更多 -->
      <template v-else-if="step === 'options'">
        <div class="stepHead">
          <strong>{{ options?.category_zh || fixCategoryLabels[category] }} · 返修方案</strong>
          <el-button size="small" text @click="step = 'ask'">上一步</el-button>
        </div>
        <div v-if="optionsLoading" class="mutedText">正在加载返修方案…</div>
        <div v-else-if="optionsError" class="dangerText">{{ optionsError }}</div>
        <template v-else-if="options">
          <div class="segmentLine">
            <span :title="options.segment.callId">{{ segmentName(options.segment.callId) }}</span>
            <span>已拍 {{ options.segment.takes.used }}/{{ options.segment.takes.max }} 条</span>
            <span v-if="options.segment.currentTakeId" :title="options.segment.currentTakeId">当前用{{ takeLabel(options.segment.currentTakeId) }}</span>
            <span v-if="options.segment.otherUsableTakes.length">还有 {{ options.segment.otherUsableTakes.length }} 条可免费换用</span>
          </div>
          <div v-if="options.segment.takes.used === 0" class="warnText">
            本段尚未生成视频版本，无需返修。调整机位请点击本镜的「调机位」，在场景布局板里改好，关闭布局板时写回预演。
          </div>
          <div v-else-if="options.segment.takes.left <= 0" class="warnText">这段已拍满 {{ options.segment.takes.max }} 条，只能换用已有的生成版本或改剪辑。</div>
          <section v-if="options.recommended" class="optionCard recommended">
            <div class="optionHead">
              <el-tag size="small" type="success" effect="dark">推荐</el-tag>
              <strong>{{ options.recommended.title_zh }}</strong>
              <el-tag size="small" :type="classTag(options.recommended.costClass)" effect="plain">{{ costClassLabel(options.recommended.costClass) }}</el-tag>
              <span class="costText">{{ optionCost(options.recommended) }}</span>
            </div>
            <p v-if="options.recommended.desc_zh" class="descText">{{ options.recommended.desc_zh }}</p>
            <div class="stepsLine">调用大模型：{{ options.recommended.llmSteps.join("、") || "无" }}；花钱：{{ options.recommended.paidSteps.join("、") || "无" }}</div>
            <div v-if="!options.recommended.available" class="dangerText">{{ options.recommended.unavailable_zh || "暂不支持" }}</div>
            <el-button
              v-if="!options.recommended.available && needsCameraPrepare(options.recommended.unavailable_code)"
              size="small"
              type="primary"
              :loading="preparingCamera"
              :disabled="readOnly || preparingCamera"
              :title="readOnly ? c2dReadOnlyTip : wbTerm('cameraPrepareTip')"
              @click="prepareCameraAndReload">{{ preparingCamera ? wbTerm("cameraPrepareRunning") : wbTerm("cameraPrepare") }}</el-button>
            <el-button v-else size="small" type="primary" :disabled="!options.recommended.available" @click="chooseOption(options.recommended)">{{ optionButton(options.recommended) }}</el-button>
          </section>
          <div v-else class="mutedText">这类问题没有可推荐的修法。</div>

          <button v-if="options.more.length" type="button" class="moreToggle" @click="moreOpen = !moreOpen">{{ moreOpen ? "收起更多" : `更多（${options.more.length}）` }}</button>
          <template v-if="moreOpen">
            <section v-for="opt in options.more" :key="opt.action" class="optionCard">
              <div class="optionHead">
                <strong>{{ opt.title_zh }}</strong>
                <el-tag size="small" :type="classTag(opt.costClass)" effect="plain">{{ costClassLabel(opt.costClass) }}</el-tag>
                <span class="costText">{{ optionCost(opt) }}</span>
              </div>
              <p v-if="opt.desc_zh" class="descText">{{ opt.desc_zh }}</p>
              <div class="stepsLine">调用大模型：{{ opt.llmSteps.join("、") || "无" }}；花钱：{{ opt.paidSteps.join("、") || "无" }}</div>
              <div v-if="!opt.available" class="dangerText">{{ opt.unavailable_zh || "暂不支持" }}</div>
              <el-button
                v-if="!opt.available && needsCameraPrepare(opt.unavailable_code)"
                size="small"
                type="primary"
                plain
                :loading="preparingCamera"
                :disabled="readOnly || preparingCamera"
                :title="readOnly ? c2dReadOnlyTip : wbTerm('cameraPrepareTip')"
                @click="prepareCameraAndReload">{{ preparingCamera ? wbTerm("cameraPrepareRunning") : wbTerm("cameraPrepare") }}</el-button>
              <el-button v-else size="small" :disabled="!opt.available" @click="chooseOption(opt)">{{ optionButton(opt) }}</el-button>
            </section>
          </template>
          <ul v-if="options.notes_zh.length" class="noteList">
            <li v-for="(line, i) in options.notes_zh" :key="`on${i}`">{{ line }}</li>
          </ul>
        </template>
      </template>

      <!-- 3. 修法要的输入（原因 / 一句话说明） -->
      <template v-else-if="step === 'form'">
        <div class="stepHead">
          <strong>{{ chosen?.title_zh || fixModeLabels[mode] }}</strong>
          <el-button size="small" text @click="step = 'options'">上一步</el-button>
        </div>
        <template v-if="mode === 'reshoot'">
          <p class="lead">保持机位不变，记录驳回原因后直接重拍本段；不更换参考图，也不改写提示词。审片与终审所需步骤将在下一步列出。</p>
          <el-radio-group v-if="category === 'people'" v-model="failureType" size="small">
            <el-radio-button value="action">{{ failureTypeLabels.action }}</el-radio-button>
            <el-radio-button value="character">{{ failureTypeLabels.character }}</el-radio-button>
          </el-radio-group>
          <el-input v-model="reason" type="textarea" :rows="2" maxlength="500" showWordLimit placeholder="请简述驳回原因（必填）" />
          <p v-if="chosen?.action === 'reshoot' && category === 'camera'" class="warnText">直接重拍不改机位：机位不会变。</p>
        </template>
        <template v-else-if="mode === 'replan'">
          <p class="lead">说一句本镜哪里不好，AI 只重新规划本镜（调用大模型，计入用量）；重拍本段要付费。</p>
          <el-input v-model="note" type="textarea" :rows="3" maxlength="500" showWordLimit placeholder="例如：镜头太远，看不清她的表情，推近一些" />
        </template>
      </template>

      <!-- 4. 影响与估价（fixImpact），确认按钮带金额 -->
      <template v-else-if="step === 'impact'">
        <div class="stepHead">
          <strong>影响确认 · {{ fixModeLabels[mode] }}</strong>
          <el-button size="small" text :disabled="impactLoading" @click="backFromImpact">上一步</el-button>
        </div>
        <div v-if="reconfirmNotice" class="warnText">{{ reconfirmNotice }}</div>
        <div v-if="impactLoading" class="mutedText">正在估算影响…</div>
        <div v-else-if="impactError" class="dangerText">{{ impactError }}</div>
        <template v-else-if="impact">
          <p v-if="!impact.exact" class="warnText">{{ wbTerm("inexactImpact") }}</p>
          <p v-if="mode === 'swap'" class="lead">换用{{ swapTakeId ? takeLabel(swapTakeId) : "另一条生成版本" }}，再按当前剪辑导出成片。免费，不调用大模型；终审标为「需要重新审片」。</p>
          <p v-if="mode === 'reedit'" class="lead">整片重新剪辑：调用大模型；在次数上限内可能付费重拍。</p>
          <table v-if="impact.calls.length" class="impactTable">
            <thead>
              <tr><th>段</th><th>为什么受影响</th><th>要做什么</th><th>已用次数/上限</th><th>每次预计费用</th></tr>
            </thead>
            <tbody>
              <tr v-for="call in impact.calls" :key="call.call_id">
                <td :title="[call.call_id, ...call.shot_ids].join(' · ')">{{ segmentName(call.call_id, call.shot_ids) }}</td>
                <td>
                  {{ call.reason_zh || fixRoleLabels[call.role] || "受这次修改影响" }}
                  <div v-if="call.condition?.changed" class="warnText">条件已变{{ call.condition.reason ? `：${call.condition.reason}` : "" }}</div>
                </td>
                <td>
                  {{ fixActionLabels[call.action] || "其他处理" }}
                  <div v-if="call.action === 'reshoot' && call.opening_regen" class="mutedText">开端图要重画</div>
                </td>
                <td>{{ call.quota ? `${call.quota.used}/${call.quota.max}` : "—" }}</td>
                <td>{{ costCell(call) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="needsReshoot && !reshootCalls.length" class="warnText">
            本次无受影响需重拍的段<template v-if="mode === 'camera'">；若仅更新预演，可在「{{ wbTerm("cameraDeskTitle") }}」中点击「{{ wbTerm("applyFree") }}」</template>。
          </p>

          <div v-if="planWarnings.length" class="noteList">
            <div v-for="(line, i) in planWarnings" :key="`pw${i}`" class="dangerText">{{ line }}</div>
          </div>

          <dl class="stepLists">
            <dt>费用</dt>
            <dd><el-tag size="small" :type="classTag(impactClass)" effect="plain">{{ costClassLabel(impactClass) }}</el-tag> {{ formatCost(impactCost) }}</dd>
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
          <p v-if="needsReshoot" class="mutedText">{{ wbTerm("quotaNotReset").replace("{max}", String(quotaMax || "—")) }}。生成开始后不能中途取消，只能在两步之间停下。</p>
          <div v-if="impact.blockers.length" class="noteList">
            <div v-for="(blocker, i) in impact.blockers" :key="`b${i}`" class="dangerText">
              不能开始{{ blocker.call_id ? `（${segmentName(blocker.call_id)}）` : "" }}：{{ blockerText(blocker) }}
            </div>
          </div>
        </template>
      </template>

      <!-- 5. 执行中 -->
      <template v-else-if="step === 'run'">
        <div class="stepHead">
          <strong>执行中 · {{ fixModeLabels[mode] }}</strong>
        </div>
        <ol class="runSteps">
          <li v-for="item in runSteps" :key="item.name" :class="item.state">
            <span class="stepName">{{ item.label }}</span>
            <span v-if="item.state === 'ok'" class="okText">完成</span>
            <span v-else-if="item.state === 'failed'" class="dangerText">失败</span>
            <span v-if="item.llmCalls" class="mutedText">调用大模型 {{ item.llmCalls }} 次</span>
            <template v-if="item.message && item.state === 'failed'">
              <div class="mutedText">这一步没成功，已停下</div>
              <details class="mutedText"><summary>技术详情</summary>{{ item.message }}</details>
            </template>
            <div v-else-if="item.message" class="mutedText">{{ item.message }}</div>
          </li>
        </ol>
        <el-progress v-if="running" :percentage="job?.progress ?? 0" :strokeWidth="8" />
        <p v-if="running" class="mutedText">{{ job?.message || "已提交…" }}　生成中途不能取消；关掉这个窗口不会停止任务，进度会显示在顶部阶段栏右侧。</p>
        <div v-if="runError" class="dangerText">{{ runError }}</div>
        <template v-if="runResult && !running">
          <p v-if="runResult.ok" class="okText">
            {{ mode === "swap" ? "已换用" : mode === "reedit" ? "已重新剪辑" : `已重拍${runResult.reshotCalls.length ? `：${runResult.reshotCalls.map(id => segmentName(id)).join("、")}` : "（没有段需要重拍）"}` }}，成片已重新导出。
            <a v-if="runResult.finalVideo" :href="mediaUrl(runResult.finalVideo)" target="_blank" rel="noopener">打开成片</a>
          </p>
          <template v-else>
            <p class="dangerText">停在：{{ runResult.stoppedAt ? fixStoppedAtLabels[runResult.stoppedAt] || "未知步骤" : "未知步骤" }}，这次没有做完。</p>
            <details v-if="runResult.message" class="mutedText"><summary>技术详情</summary>{{ runResult.message }}</details>
          </template>
          <p v-if="runResult.ok && !runResult.revisionId" class="mutedText">这次没有返修记录（Studio 后端版本较旧），不能对比和退回。</p>
        </template>
      </template>

      <!-- 6. 对比：修之前 / 修之后，保留或退回 -->
      <template v-else-if="step === 'compare'">
        <div class="stepHead">
          <strong>对比 · {{ compareRow?.category_zh }} · {{ compareRow?.action_zh }}</strong>
          <el-button size="small" text type="primary" @click="openRecords">返修记录</el-button>
        </div>
        <div v-if="compareLoading" class="mutedText">正在读取返修记录…</div>
        <div v-else-if="compareError" class="dangerText">{{ compareError }}</div>
        <template v-else-if="compareRow">
          <div class="compareBar">
            <el-radio-group v-model="compareView" size="small">
              <el-radio-button value="film">成片片段</el-radio-button>
              <el-radio-button value="take" :disabled="!hasTakeVideos">原片版本</el-radio-button>
            </el-radio-group>
            <el-button size="small" @click="playBoth">并排播放</el-button>
            <el-tag v-if="compareRow.status === 'undone'" size="small" type="info">已撤销</el-tag>
          </div>
          <div class="compareGrid">
            <figure>
              <figcaption>修之前<template v-if="compareRow.compare?.before?.takeId"> · {{ takeLabel(compareRow.compare.before.takeId) }}</template></figcaption>
              <video v-if="beforeUrl" ref="beforeVideo" :src="beforeUrl" controls preload="metadata" class="compareVideo" />
              <div v-else class="missingMedia">没有修之前的画面</div>
            </figure>
            <figure>
              <figcaption>修之后<template v-if="compareRow.compare?.after?.takeId"> · {{ takeLabel(compareRow.compare.after.takeId) }}</template></figcaption>
              <video v-if="afterUrl" ref="afterVideo" :src="afterUrl" controls preload="metadata" class="compareVideo" />
              <div v-else class="missingMedia">没有修之后的画面</div>
            </figure>
          </div>
          <p class="mutedText">{{ revisionCostText(compareRow) }}</p>
          <div v-if="undoBlockedText(compareRow)" class="warnText">{{ undoBlockedText(compareRow) }}</div>
        </template>
      </template>

      <!-- 7. 返修记录 -->
      <template v-else-if="step === 'records'">
        <div class="stepHead">
          <strong>返修记录</strong>
          <span>
            <el-checkbox v-if="callId" v-model="recordsThisSegment" size="small" @change="loadRecords">仅看本段</el-checkbox>
            <el-button size="small" text @click="step = 'ask'">重选问题</el-button>
          </span>
        </div>
        <div v-if="recordsLoading" class="mutedText">正在读取…</div>
        <div v-else-if="recordsError" class="dangerText">{{ recordsError }}</div>
        <div v-else-if="!records.length" class="mutedText">还没有返修记录。</div>
        <table v-else class="impactTable">
          <thead>
            <tr><th>时间</th><th>修了什么</th><th>段</th><th>状态</th><th>花费</th><th /></tr>
          </thead>
          <tbody>
            <tr v-for="row in records" :key="row.id">
              <td>{{ formatTime(row.createdAt) }}</td>
              <td>{{ row.category_zh }} · {{ row.action_zh }}</td>
              <td :title="row.callIds.join('、')">{{ row.callIds.map(id => segmentName(id)).join("、") }}</td>
              <td>{{ revisionStatusLabels[row.status] || "未知" }}</td>
              <td>{{ revisionCostText(row) }}</td>
              <td class="rowActions">
                <el-button size="small" text type="primary" @click="showCompare(row)">查看对比</el-button>
                <el-button
                  v-if="row.status === 'done'"
                  size="small"
                  text
                  type="warning"
                  :disabled="readOnly || undoing || !row.undo.possible"
                  :title="row.undo.possible ? '' : undoBlockedText(row)"
                  @click="undoRevision(row)">撤销返修</el-button>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
    </div>

    <template #footer>
      <template v-if="step === 'compare' && compareRow">
        <el-button @click="requestClose">保留结果</el-button>
        <el-button
          v-if="compareRow.status === 'done'"
          type="warning"
          :loading="undoing"
          :disabled="readOnly || !compareRow.undo.possible"
          @click="undoRevision(compareRow)">撤销返修</el-button>
      </template>
      <template v-else>
        <el-button @click="requestClose">{{ step === "run" && !running ? "关闭" : "取消" }}</el-button>
        <el-button v-if="step === 'form'" type="primary" :disabled="!canGoImpact" @click="goImpact()">下一步：确认影响</el-button>
        <el-button v-if="step === 'impact'" type="primary" :disabled="!canConfirm" :title="readOnly ? c2dReadOnlyTip : ''" @click="confirmRun">{{ confirmText }}</el-button>
        <el-button v-if="step === 'run' && !running && !runResult?.ok" @click="step = 'ask'">返回重选</el-button>
        <el-button v-if="step === 'run' && !running && runResult?.ok && runResult.revisionId" type="primary" @click="showCompareById(runResult.revisionId)">查看对比</el-button>
      </template>
    </template>
  </el-dialog>

  <cameraDesk v-if="activeShotId" v-model="deskVisible" :projectId="projectId" :shotId="activeShotId" mode="fix" @next="onDeskPath" />
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, useTemplateRef, watch } from "vue";
import {
  ElButton,
  ElCheckbox,
  ElDialog,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElProgress,
  ElRadioButton,
  ElRadioGroup,
  ElTag,
} from "element-plus";
import { c2dReadOnlyTip, emitC2dRefresh, useC2dRunState } from "@code2verse/node-shared/c2dClient";
import { costClassLabel, formatCost, type C2dCostClass, type C2dCostRange } from "@code2verse/node-shared/c2dCost";
import { issueLabel, needsCameraPrepare, wbTerm } from "@code2verse/node-shared/c2dWhitebox";
import { callLabel, shotLabel, takeLabel } from "@code2verse/node-shared/c2dLabels";
import {
  C2dApiError,
  failureTypeLabels,
  fixActionLabels,
  fixCategoryLabels,
  fixModeLabels,
  fixRoleLabels,
  fixStepLabels,
  fixStoppedAtLabels,
  formatUsd,
  getFixImpact,
  getFixOptions,
  getRevisions,
  impactNeedsSpend,
  preparePrevisSnapshot,
  reconfirmImpactOf,
  startFixRun,
  startRevisionUndo,
  undoConflictOf,
  waitC2dJob,
  type C2dJob,
  type DeskInterpolation,
  type DeskKeyframe,
  type FailureType,
  type FixBlocker,
  type FixCategory,
  type FixImpactCall,
  type FixImpactRequest,
  type FixImpactResponse,
  type FixMode,
  type FixOption,
  type FixOptionsResponse,
  type FixRunJobResult,
  type FixStepName,
  type RevisionRow,
  type RevisionUndoJobResult,
} from "@code2verse/node-shared/c2dCameraEdit";
import { useVideoSegment } from "@code2verse/node-shared/useVideoSegment";
import cameraDesk from "./cameraDesk.vue";
import { clearDeskDraft } from "./deskCamera";

// D7 A4: 修这一段 starts from 「哪里不满意」 → fixOptions (recommended + 更多) → the fix's impact and cost → run →
// compare (before / after side by side) → 保留 or 退回. Free fixes say 免费; paid ones confirm with the amount.

type RunMode = Exclude<FixMode, "previs">;
export type ReviseNavigate = { kind: "openCard" | "openRollout" | "openCutPanel"; nodeId?: string; callId?: string; message: string };

const props = withDefaults(defineProps<{
  modelValue: boolean;
  projectId: string;
  shotId?: string | null;
  callId?: string | null;
  source?: "fix_dialog" | "cut_panel";
  /** Open on the revision list instead of 「哪里不满意」. */
  startAt?: "ask" | "records";
}>(), { shotId: null, callId: null, source: "fix_dialog", startAt: "ask" });

const emit = defineEmits<{ "update:modelValue": [value: boolean]; navigate: [target: ReviseNavigate] }>();

const { readOnly } = useC2dRunState(() => props.projectId);

const step = ref<"ask" | "options" | "form" | "impact" | "run" | "compare" | "records">("ask");
const category = ref<FixCategory>("camera");
const options = shallowRef<FixOptionsResponse | null>(null);
const optionsLoading = ref(false);
const optionsError = ref("");
const moreOpen = ref(false);
const chosen = shallowRef<FixOption | null>(null);
const targetShotId = ref<string | null>(null);
const activeShotId = computed(() => targetShotId.value || props.shotId);
const preparingCamera = ref(false);
const mode = ref<RunMode>("reshoot");
const swapTakeId = ref("");
const note = ref("");
const reason = ref("");
const failureType = ref<FailureType>("action");
const path = shallowRef<{ keyframes: DeskKeyframe[]; interpolation: DeskInterpolation } | null>(null);
const deskVisible = ref(false);
const impactRes = shallowRef<FixImpactResponse | null>(null);
const impactLoading = ref(false);
const impactError = ref("");
const reconfirmNotice = ref("");
const job = shallowRef<C2dJob<FixRunJobResult> | null>(null);
const running = ref(false);
const runError = ref("");
const records = ref<RevisionRow[]>([]);
const recordsLoading = ref(false);
const recordsError = ref("");
const recordsThisSegment = ref(true);
const compareRow = shallowRef<RevisionRow | null>(null);
const compareLoading = ref(false);
const compareError = ref("");
const compareView = ref<"film" | "take">("film");
const undoing = ref(false);
let waitAbort: AbortController | null = null;

const categoryItems: { key: FixCategory; hint: string }[] = [
  { key: "camera", hint: "机位、景别、镜头运动不对" },
  { key: "people", hint: "动作不对、人物不像" },
  { key: "quality", hint: "画面瑕疵、清晰度、闪烁" },
  { key: "edit", hint: "切点、头尾、节奏" },
];

const revisionStatusLabels: Record<string, string> = { running: "进行中", done: "已完成", failed: "失败", undone: "已撤销" };

const blockerLabels: Record<string, string> = {
  quota_exhausted: "这段已拍满 2 条，只能换用已有的生成版本或改剪辑",
  budget_exceeded: "最低花费已超过预算剩余",
  busy: "这一段正在生成中",
  not_compiled: "还没写视频提示词，没有可以重拍的段",
};

const segmentCallId = computed(() => props.callId || options.value?.segment.callId || null);
const dialogTitle = computed(() => `${wbTerm("fixSegment")}${segmentCallId.value ? ` · ${segmentName(segmentCallId.value)}` : props.shotId ? ` · ${shotLabel(props.shotId)}` : ""}`);

const impact = computed(() => impactRes.value?.impact ?? null);
const reshootCalls = computed(() => impact.value?.calls.filter(call => call.action === "reshoot") ?? []);
const needsReshoot = computed(() => mode.value === "camera" || mode.value === "replan" || mode.value === "reshoot");
const quotaMax = computed(() => Math.max(0, ...(impact.value?.calls ?? []).map(call => call.quota?.max ?? 0)));
const runResult = computed(() => (job.value?.status === "succeeded" ? job.value.result : null));
const impactClass = computed<C2dCostClass>(() => impact.value?.costClass ?? (mode.value === "swap" ? "free" : mode.value === "reedit" ? "llm" : "paid"));
// cost.total also counts the opening images and model steps (D7 C4); min/max alone are the video re-shoots.
const impactCost = computed<C2dCostRange>(() => {
  const cost = impact.value?.cost;
  const total = cost?.total;
  return {
    min_usd: total ? total.min_usd : cost?.min_usd ?? null,
    max_usd: total ? total.max_usd : cost?.max_usd ?? null,
    unknown_parts: total ? total.unknown_parts : cost?.unknown_calls.length ?? 0,
    approximate: total?.approximate,
    costClass: impact.value?.costClass,
  };
});

const canGoImpact = computed(() => {
  if (mode.value === "replan") return Boolean(note.value.trim());
  if (mode.value === "reshoot") return Boolean(reason.value.trim());
  return true;
});

const canConfirm = computed(() => Boolean(impact.value) && !impactLoading.value && !running.value && !readOnly.value
  && !impact.value!.blockers.length && (!needsReshoot.value || reshootCalls.value.length > 0));

const confirmText = computed(() => {
  if (impactClass.value === "free" && !impactNeedsSpendNow()) return mode.value === "swap" ? "换用并导出" : "确认执行";
  if (needsReshoot.value) return `确认重拍 ${reshootCalls.value.length} 段`;
  return "确认执行";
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
  const shotId = activeShotId.value;
  if (!plan || !shotId) return [];
  const lines: string[] = [];
  if (plan.allow_draft_video?.[shotId] === false) lines.push(`本镜：${wbTerm("draftVideoDropped")}`);
  const errors = (plan.issues?.[shotId] ?? []).filter(issue => issue.severity === "error");
  if (errors.length) lines.push(`本镜几何检查有 ${errors.length} 个错误（只报告，不会自动改你的机位）：${[...new Set(errors.map(issue => issueName(issue.code)))].join("、")}`);
  const renamed = Object.keys(plan.plate_renames ?? {});
  if (renamed.length) lines.push(`同机位组的底图跟着变：${renamed.map(id => shotLabel(id)).join("、")}`);
  for (const w of plan.warnings_zh ?? []) if (w) lines.push(w);
  return lines;
});

const plannedSteps = computed<FixStepName[]>(() => ({
  camera: ["apply", "recompile", "generate", "export"],
  replan: ["replan", "recompile", "generate", "export"],
  reshoot: ["reject", "generate", "export"],
  swap: ["swap", "export"],
  reedit: ["reedit", "export"],
} satisfies Record<RunMode, FixStepName[]>)[mode.value]);

const runSteps = computed(() => {
  const done = runResult.value?.steps ?? [];
  const names = [...plannedSteps.value, ...done.map(row => row.name).filter(name => !plannedSteps.value.includes(name as FixStepName))];
  return [...new Set(names)].map((name) => {
    const rows = done.filter(row => row.name === name);
    const failed = rows.some(row => !row.ok);
    return {
      name,
      label: fixStepLabels[name as FixStepName] || "其他步骤",
      state: failed ? "failed" : rows.length ? "ok" : "pending",
      llmCalls: rows.reduce((sum, row) => sum + (row.llmCalls || 0), 0),
      message: rows.map(row => row.message).filter(Boolean).join("；"),
    };
  });
});

// ---- compare media ----
const beforeVideoEl = useTemplateRef<HTMLVideoElement>("beforeVideo");
const afterVideoEl = useTemplateRef<HTMLVideoElement>("afterVideo");
const hasTakeVideos = computed(() => Boolean(compareRow.value?.compare?.before?.takeVideoUrl || compareRow.value?.compare?.after?.takeVideoUrl));
const beforeUrl = computed(() => {
  const side = compareRow.value?.compare?.before;
  return (compareView.value === "take" ? side?.takeVideoUrl : side?.url) || null;
});
const afterUrl = computed(() => {
  const side = compareRow.value?.compare?.after;
  return (compareView.value === "take" ? side?.takeVideoUrl : side?.url) || null;
});
function filmSegment(side: "before" | "after") {
  const row = compareRow.value?.compare?.[side];
  if (compareView.value !== "film" || typeof row?.t0 !== "number" || typeof row?.t1 !== "number") return null;
  return { t0: row.t0, t1: row.t1 };
}
useVideoSegment(beforeVideoEl, () => filmSegment("before"), { loop: true });
useVideoSegment(afterVideoEl, () => filmSegment("after"), { loop: true });

function playBoth() {
  for (const el of [beforeVideoEl.value, afterVideoEl.value]) void el?.play().catch(() => undefined);
}

// ---- helpers ----
// Older sidecars send no costClass: then even a swap carries confirmSpend (harmless; never the other way round).
function impactNeedsSpendNow() {
  return impactNeedsSpend(impact.value);
}

function classTag(value: C2dCostClass | undefined) {
  return ({ free: "success", llm: "warning", paid: "danger" } as const)[value ?? "paid"] ?? "danger";
}

function optionCost(opt: FixOption) {
  return formatCost({ ...opt.cost, costClass: opt.costClass === "free" ? "free" : undefined });
}

function optionButton(opt: FixOption) {
  switch (opt.next.type) {
    case "openCutPanel": return "前往剪辑台";
    case "openRollout": return "前往视频卡";
    case "openCard": return "前往资产卡";
    case "desk": return opt.next.fixMode === "camera" ? "打开 3D 运镜台（高级）" : "下一步";
    default: return opt.costClass === "free" ? "选择此方案" : "下一步：确认影响";
  }
}

// 「第 N 节拍第 M 镜」 from the segment id; a segment id of another shape names its shots, never the raw id.
function segmentName(callId: string | null | undefined, shotIds?: readonly string[] | null) {
  const label = callLabel(callId);
  if (label && label !== callId) return label;
  const shots = (shotIds ?? []).map(id => shotLabel(id)).filter(Boolean);
  return shots.length ? shots.join("、") : "这一段";
}

function issueName(code: string) {
  const label = issueLabel(code);
  return label !== code ? label : "其他几何问题";
}

function blockerText(blocker: FixBlocker) {
  return blockerLabels[blocker.code] || blocker.message_zh || "原因不明，请联系技术支持";
}

function costCell(call: FixImpactCall) {
  if (call.action === "reshoot") return formatUsd(call.cost_per_take_usd);
  if (call.action === "rereview") return "仅消耗模型";
  return "免费";
}

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function revisionCostText(row: RevisionRow) {
  const cost = row.cost;
  if (!cost) return "花费未记录";
  const known = typeof cost.spentKnownUsd === "number" ? cost.spentKnownUsd : null;
  const unknown = cost.spentUnknownCount ?? 0;
  if (known === null && !unknown) return cost.estimate ? `估价 ${formatCost({ ...cost.estimate })}` : "花费未记录";
  if (!known && !unknown) return "免费";
  if (!known) return `花费未知（${unknown} 笔）`;
  return unknown ? `已花 $${known.toFixed(2)}，另有 ${unknown} 笔未知` : `已花 $${known.toFixed(2)}`;
}

function undoBlockedText(row: RevisionRow) {
  if (row.status !== "done" || row.undo.possible) return "";
  const reasons = row.undo.blockedBy.map(item => (typeof item === "string" ? item : item.reason_zh || item.path_zh || "")).filter(Boolean);
  return `现在退不回：${reasons.join("；") || "之后又有改动碰过同样的内容"}。先退回更晚的那次返修。`;
}

// v busts the media cache: the re-exported film keeps its path.
function mediaUrl(rel: string) {
  const version = Math.round(job.value?.updatedAt ?? 0);
  return `/api/c2d/media?projectId=${encodeURIComponent(props.projectId)}&path=${encodeURIComponent(rel)}&v=${version}`;
}

function resetState() {
  step.value = props.startAt === "records" ? "records" : "ask";
  options.value = null;
  optionsError.value = "";
  moreOpen.value = false;
  chosen.value = null;
  targetShotId.value = null;
  note.value = "";
  reason.value = "";
  failureType.value = "action";
  path.value = null;
  swapTakeId.value = "";
  impactRes.value = null;
  impactError.value = "";
  reconfirmNotice.value = "";
  job.value = null;
  runError.value = "";
  compareRow.value = null;
  compareError.value = "";
  compareView.value = "film";
}

watch(() => props.modelValue, (open) => {
  if (!open) return;
  resetState();
  if (step.value === "records") void loadRecords();
}, { immediate: true });

// ---- steps ----
async function chooseCategory(key: FixCategory) {
  category.value = key;
  step.value = "options";
  moreOpen.value = false;
  options.value = null;
  optionsError.value = "";
  const callId = props.callId;
  if (!callId) {
    optionsError.value = "本镜暂无对应生成段，无需返修；调整机位请点击「调机位」。";
    return;
  }
  optionsLoading.value = true;
  try {
    options.value = await getFixOptions({ projectId: props.projectId, callId, ...(props.shotId ? { shotId: props.shotId } : {}), category: key });
  } catch (err) {
    optionsError.value = err instanceof Error ? err.message : "读取修法失败";
  } finally {
    optionsLoading.value = false;
  }
}

async function prepareCameraAndReload() {
  if (!props.projectId || preparingCamera.value || readOnly.value) return;
  preparingCamera.value = true;
  try {
    const outcome = await preparePrevisSnapshot(props.projectId);
    ElMessage.success(outcome.message);
    emitC2dRefresh(props.projectId);
    await chooseCategory(category.value);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "准备调机位失败");
  } finally {
    preparingCamera.value = false;
  }
}

function chooseOption(opt: FixOption) {
  chosen.value = opt;
  const next = opt.next;
  if (next.type === "openCard") {
    emit("navigate", { kind: "openCard", nodeId: next.nodeId, message: "已定位到资产卡：在卡上重新生成（付费，会先估价确认）。重做后，一键出片会重拍所有用到它的段。" });
    emit("update:modelValue", false);
    return;
  }
  if (next.type === "openRollout" || next.type === "openCutPanel") {
    emit("navigate", {
      kind: next.type,
      callId: next.callId,
      message: next.type === "openRollout" ? `已定位到${segmentName(next.callId)}的视频卡：改提示词、换视频模型都在那里，重拍前会先估价确认。` : `已定位到剪辑台：剪掉${segmentName(next.callId)}的头尾后导出成片（免费，不调用大模型）。`,
    });
    emit("update:modelValue", false);
    return;
  }
  if (next.type === "desk") {
    targetShotId.value = next.shotId ?? props.shotId ?? null;
    if (next.fixMode === "camera") {
      mode.value = "camera";
      if (!activeShotId.value) {
        ElMessage.warning(`「${wbTerm("cameraDesk")}」要在这一段的分镜卡上做`);
        return;
      }
      deskVisible.value = true;
      return;
    }
    mode.value = "replan";
    step.value = "form";
    return;
  }
  mode.value = next.mode;
  swapTakeId.value = next.takeId ?? "";
  if (category.value !== "people") failureType.value = ({ camera: "camera", quality: "artifact", edit: "other" } as const)[category.value as "camera" | "quality" | "edit"] ?? "other";
  if (next.mode === "reshoot" || next.mode === "replan") {
    step.value = "form";
    return;
  }
  if (next.mode === "camera") {
    if (!props.shotId) {
      ElMessage.warning(`「${wbTerm("cameraDesk")}」要在这一段的分镜卡上做`);
      return;
    }
    deskVisible.value = true;
    return;
  }
  void goImpact();
}

function onDeskPath(next: { keyframes: DeskKeyframe[]; interpolation: DeskInterpolation }) {
  path.value = next;
  deskVisible.value = false;
  mode.value = "camera";
  void goImpact();
}

function backFromImpact() {
  step.value = mode.value === "reshoot" || mode.value === "replan" ? "form" : "options";
}

function impactRequest(): FixImpactRequest {
  const base: FixImpactRequest = {
    projectId: props.projectId,
    mode: mode.value,
    category: category.value,
    ...(activeShotId.value ? { shotId: activeShotId.value } : {}),
    ...(props.callId ? { callId: props.callId } : {}),
  };
  if (mode.value === "camera") return { ...base, keyframes: path.value?.keyframes ?? [], interpolation: path.value?.interpolation ?? "monotone_cubic" };
  if (mode.value === "replan") return { ...base, note: note.value.trim() };
  if (mode.value === "swap") return { ...base, ...(swapTakeId.value ? { takeId: swapTakeId.value } : {}) };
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
      ...(activeShotId.value ? { shotId: activeShotId.value } : {}),
      ...(props.callId ? { callId: props.callId } : {}),
      mode: mode.value,
      category: category.value,
      source: props.source,
      impactToken: res.impactToken,
      patchFileSha: res.patchFileSha,
      ...(impactNeedsSpendNow() ? { confirmSpend: true } : {}),
      ...(mode.value === "camera" && path.value ? path.value : {}),
      ...(mode.value === "replan" ? { note: note.value.trim() } : {}),
      ...(mode.value === "reshoot" ? { reason: reason.value.trim(), failureType: failureType.value } : {}),
      ...(mode.value === "swap" && swapTakeId.value ? { takeId: swapTakeId.value } : {}),
    });
    job.value = started.job;
    const done = await waitC2dJob<FixRunJobResult>(props.projectId, started.job.jobId, (row) => {
      job.value = row;
    }, { signal: waitAbort.signal });
    job.value = done;
    emitC2dRefresh(props.projectId);
    if (done.status !== "succeeded") {
      runError.value = done.error || done.message || "返修任务失败";
      return;
    }
    const result = done.result;
    // The job recomputed the impact itself; show it as is and confirm again with its token.
    const fresh = reconfirmImpactOf(result);
    if (fresh) {
      step.value = "impact";
      reconfirmNotice.value = `影响范围比刚才确认的大，已在重拍前停下（没有花视频钱）。请看新的影响再确认一次。${result?.message ? `（${result.message}）` : ""}`;
      impactError.value = "";
      impactRes.value = fresh;
      return;
    }
    if (result?.ok && mode.value === "camera" && activeShotId.value) clearDeskDraft(props.projectId, activeShotId.value);
    const notices = (result?.steps ?? [])
      .map(s => (typeof s.message === "string" ? s.message : ""))
      .filter(m => m.includes("一镜到底接缝") || m.includes("只用了这一镜的新机位"));
    if (result?.ok && notices.length) ElMessage.warning({ message: notices.join("；"), duration: 7000 });
    if (result?.ok && result.revisionId) {
      running.value = false;
      await showCompareById(result.revisionId);
    }
  } catch (err) {
    if (waitAbort?.signal.aborted) return;
    if (err instanceof C2dApiError && (err.errorCode === "impact_changed" || err.errorCode === "estimate_changed")) {
      running.value = false;
      await goImpact("影响范围或费用刚变了，以下是重新估算的结果，请再确认一次。");
      return;
    }
    runError.value = err instanceof Error ? err.message : "返修任务失败";
  } finally {
    running.value = false;
    waitAbort = null;
  }
}

// ---- revisions: compare, records, undo ----
async function fetchRevisions(callId?: string) {
  const { revisions } = await getRevisions(props.projectId, callId);
  return revisions;
}

async function showCompareById(revisionId: string) {
  step.value = "compare";
  compareLoading.value = true;
  compareError.value = "";
  compareRow.value = null;
  compareView.value = "film";
  try {
    const rows = await fetchRevisions(props.callId ?? undefined);
    compareRow.value = rows.find(row => row.id === revisionId) ?? (await fetchRevisions()).find(row => row.id === revisionId) ?? null;
    if (!compareRow.value) compareError.value = "找不到这次返修记录";
  } catch (err) {
    compareError.value = err instanceof Error ? err.message : "读取返修记录失败";
  } finally {
    compareLoading.value = false;
  }
}

function showCompare(row: RevisionRow) {
  compareRow.value = row;
  compareView.value = "film";
  compareError.value = "";
  step.value = "compare";
}

async function loadRecords() {
  recordsLoading.value = true;
  recordsError.value = "";
  try {
    records.value = await fetchRevisions(recordsThisSegment.value && props.callId ? props.callId : undefined);
  } catch (err) {
    recordsError.value = err instanceof Error ? err.message : "读取返修记录失败";
  } finally {
    recordsLoading.value = false;
  }
}

function openRecords() {
  step.value = "records";
  void loadRecords();
}

function undoConfirmText(row: RevisionRow) {
  const takes = options.value?.segment.takes;
  const used = takes ? `退回后，这段仍算已拍 ${takes.used} 条（每段最多 ${takes.max} 条）。` : "退回后，用掉的生成次数不会退回。";
  return [
    `退回「${row.category_zh} · ${row.action_zh}」：免费，不调用大模型。`,
    `会恢复：这一段选用的生成版本、${wbTerm("cameraDesk")}调的机位和对应的白模与视频提示词、剪辑决策表和切点、成片。`,
    "退不回来的：",
    `· 已经花掉的钱（${revisionCostText(row)}）；`,
    `· 用掉的生成次数：${used}`,
    "· 新拍的生成版本不会删除，留作备选，以后可以免费换回来。",
    "终审结论会标为「需要重新审片」。",
  ].join("\n");
}

async function undoRevision(row: RevisionRow) {
  if (undoing.value || readOnly.value || !row.undo.possible) return;
  const ok = await ElMessageBox.confirm(undoConfirmText(row), "退回这次返修", {
    confirmButtonText: "确认撤销",
    cancelButtonText: "取消",
    type: "warning",
    distinguishCancelAndClose: true,
    customStyle: { whiteSpace: "pre-line" },
  }).then(() => true, () => false);
  if (!ok) return;
  undoing.value = true;
  try {
    const started = await startRevisionUndo(props.projectId, row.id);
    const done = await waitC2dJob<RevisionUndoJobResult>(props.projectId, started.job.jobId);
    emitC2dRefresh(props.projectId);
    if (done.status !== "succeeded" || done.result?.ok === false) {
      ElMessage.error(done.result?.message || done.error || done.message || "退回失败");
      return;
    }
    ElMessage.success(done.result?.message || "已退回；终审标为「需要重新审片」");
    const rows = await fetchRevisions(recordsThisSegment.value && props.callId ? props.callId : undefined).catch(() => null);
    if (rows) {
      records.value = rows;
      if (compareRow.value) compareRow.value = rows.find(item => item.id === compareRow.value!.id) ?? compareRow.value;
    }
  } catch (err) {
    const conflict = undoConflictOf(err);
    if (conflict) {
      const newer = conflict.newerRevisions
        .map(item => records.value.find(rec => rec.id === (typeof item === "string" ? item : item.id)))
        .map(rec => (rec ? `${formatTime(rec.createdAt)} 的返修` : ""))
        .filter(Boolean)
        .join("、");
      const files = conflict.conflicts.map(item => item.path_zh || "").filter(Boolean).join("、");
      ElMessage.warning(`先退回更晚的那次返修${newer ? `（${newer}）` : ""}：之后又有改动碰过同样的内容${files ? `（${files}）` : ""}。`);
      return;
    }
    ElMessage.error(err instanceof Error ? err.message : "退回失败");
  } finally {
    undoing.value = false;
  }
}

// ---- closing ----
async function beforeClose(done: () => void) {
  if (running.value) {
    const ok = await ElMessageBox.confirm("返修任务会在后台继续（包括付费重拍），关掉窗口不会停止它，进度会显示在顶部阶段栏右侧。确定关闭？", "关闭返修窗口", {
      confirmButtonText: "关闭窗口",
      cancelButtonText: "留在这里",
      type: "warning",
      closeOnClickModal: false,
      distinguishCancelAndClose: true,
    }).then(() => true, () => false);
    if (!ok) return;
    waitAbort?.abort();
    ElMessage.info("返修任务仍在后台运行，进度会显示在顶部阶段栏右侧");
  }
  beforeVideoEl.value?.pause();
  afterVideoEl.value?.pause();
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
.reviseRoot {
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;

  .lead {
    margin: 0;
    line-height: 1.5;
    color: var(--el-text-color-regular);
  }

  .stepHead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .categoryGrid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;

    .categoryCard {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 12px 10px;
      border: 1px solid var(--el-border-color);
      border-radius: 8px;
      background: var(--el-fill-color-blank);
      color: var(--el-text-color-primary);
      text-align: left;
      cursor: pointer;

      &:hover {
        border-color: var(--el-color-primary);
      }

      span {
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }
    }
  }

  .segmentLine {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .optionCard {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding: 10px;
    border: 1px solid var(--el-border-color);
    border-radius: 8px;

    &.recommended {
      border-color: var(--el-color-success);
    }

    .optionHead {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .descText {
      margin: 0;
      font-size: 12px;
      line-height: 1.5;
      color: var(--el-text-color-regular);
    }

    .stepsLine {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }
  }

  .costText {
    font-weight: 600;
  }

  .moreToggle {
    align-self: flex-start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--el-color-primary);
    cursor: pointer;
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

    .rowActions {
      white-space: nowrap;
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

  .compareBar {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .compareGrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;

    figure {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    figcaption {
      font-size: 12px;
      font-weight: 600;
    }

    .compareVideo {
      width: 100%;
      aspect-ratio: 16 / 9;
      border-radius: 6px;
      background: #0f172a;
    }

    .missingMedia {
      display: flex;
      align-items: center;
      justify-content: center;
      aspect-ratio: 16 / 9;
      border: 1px dashed var(--el-border-color);
      border-radius: 6px;
      color: var(--el-text-color-secondary);
    }
  }

  .noteList {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding-left: 16px;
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
