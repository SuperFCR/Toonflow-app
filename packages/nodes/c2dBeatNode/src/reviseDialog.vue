<template>
  <el-dialog
    :modelValue="modelValue"
    :title="dialogTitle"
    class="reviseDialog"
    width="min(880px, calc(100vw - 24px))"
    appendToBody
    :closeOnClickModal="false"
    :beforeClose="beforeClose"
    @update:modelValue="(value: boolean) => emit('update:modelValue', value)"
    @closed="onClosed"
  >
    <div class="reviseRoot">
      <uiFold :open="Boolean(readOnly)"><div class="tint warn">{{ c2dReadOnlyTip }}：可以看选项、对比和返修记录，执行和退回要等运行停下。</div></uiFold>

      <!-- 每一步是外壳上的一行标题加一张内卡；换步时旧卡散去、新卡浮起。1. 选择问题类型 -->
      <transition name="uiRise" mode="out-in">
        <div v-if="step === 'ask'" key="ask" class="stepPane">
          <div class="stepHead">
            <strong>选择问题类型</strong>
            <el-button size="small" text @click="openRecords">返修记录</el-button>
          </div>
          <div class="sheet">
            <p class="lead">选择需要调整的方向，系统将按成本由低到高推荐返修方案，并标明是否调用大模型或产生生成费用。</p>
            <div class="categoryGrid">
              <button
                v-for="(item, i) in categoryItems"
                :key="item.key"
                type="button"
                class="categoryCard"
                :style="{ '--rowIndex': i }"
                @click="chooseCategory(item.key)">
                <strong>{{ fixCategoryLabels[item.key] }}</strong>
                <span>{{ item.hint }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- 2. 推荐修法 + 更多 -->
        <div v-else-if="step === 'options'" key="options" class="stepPane">
          <div class="stepHead">
            <strong>{{ options?.category_zh || fixCategoryLabels[category] }} · 返修方案</strong>
            <el-button size="small" text @click="step = 'ask'">上一步</el-button>
          </div>
          <div class="sheet">
            <div v-if="optionsLoading" class="waiting"><uiStateIcon state="running" /><span class="uiShimmer">正在加载返修方案…</span></div>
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
                  <span class="recommendTag">推荐</span>
                  <strong>{{ options.recommended.title_zh }}</strong>
                  <uiPill :text="costClassLabel(options.recommended.costClass)" :tone="classTone(options.recommended.costClass)" />
                  <span class="costText">{{ optionCost(options.recommended) }}</span>
                </div>
                <p v-if="options.recommended.desc_zh" class="descText">{{ options.recommended.desc_zh }}</p>
                <div class="stepsLine">调用大模型：{{ options.recommended.llmSteps.join("、") || "无" }}；花钱：{{ options.recommended.paidSteps.join("、") || "无" }}</div>
                <div v-if="!options.recommended.available" class="dangerText">{{ options.recommended.unavailable_zh || "暂不支持" }}</div>
                <el-button
                  v-if="!options.recommended.available && needsCameraPrepare(options.recommended.unavailable_code)"
                  size="small"
                  round
                  class="uiInkButton"
                  :loading="preparingCamera"
                  :disabled="readOnly || preparingCamera"
                  :title="readOnly ? c2dReadOnlyTip : wbTerm('cameraPrepareTip')"
                  @click="prepareCameraAndReload">{{ preparingCamera ? wbTerm("cameraPrepareRunning") : wbTerm("cameraPrepare") }}</el-button>
                <el-button v-else size="small" round class="uiInkButton" :disabled="!options.recommended.available" @click="chooseOption(options.recommended)">{{ optionButton(options.recommended) }}</el-button>
              </section>
              <div v-else class="mutedText">这类问题没有可推荐的修法。</div>

              <div v-if="options.more.length" class="moreBlock">
                <button type="button" class="moreToggle" :class="{ open: moreOpen }" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">
                  {{ moreOpen ? "收起更多" : `更多（${options.more.length}）` }}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.5 3.5 3.5 3.5-3.5" /></svg>
                </button>
                <uiFold :open="moreOpen">
                  <div class="moreList">
                    <section v-for="(opt, i) in options.more" :key="opt.action" class="optionCard" :style="{ '--rowIndex': i }">
                      <div class="optionHead">
                        <strong>{{ opt.title_zh }}</strong>
                        <uiPill :text="costClassLabel(opt.costClass)" :tone="classTone(opt.costClass)" />
                        <span class="costText">{{ optionCost(opt) }}</span>
                      </div>
                      <p v-if="opt.desc_zh" class="descText">{{ opt.desc_zh }}</p>
                      <div class="stepsLine">调用大模型：{{ opt.llmSteps.join("、") || "无" }}；花钱：{{ opt.paidSteps.join("、") || "无" }}</div>
                      <div v-if="!opt.available" class="dangerText">{{ opt.unavailable_zh || "暂不支持" }}</div>
                      <el-button
                        v-if="!opt.available && needsCameraPrepare(opt.unavailable_code)"
                        size="small"
                        round
                        :loading="preparingCamera"
                        :disabled="readOnly || preparingCamera"
                        :title="readOnly ? c2dReadOnlyTip : wbTerm('cameraPrepareTip')"
                        @click="prepareCameraAndReload">{{ preparingCamera ? wbTerm("cameraPrepareRunning") : wbTerm("cameraPrepare") }}</el-button>
                      <el-button v-else size="small" round :disabled="!opt.available" @click="chooseOption(opt)">{{ optionButton(opt) }}</el-button>
                    </section>
                  </div>
                </uiFold>
              </div>
              <ul v-if="options.notes_zh.length" class="noteList">
                <li v-for="(line, i) in options.notes_zh" :key="`on${i}`">{{ line }}</li>
              </ul>
            </template>
          </div>
        </div>

        <!-- 3. 修法要的输入（原因 / 一句话说明） -->
        <div v-else-if="step === 'form'" key="form" class="stepPane">
          <div class="stepHead">
            <strong>{{ chosen?.title_zh || fixModeLabels[mode] }}</strong>
            <el-button size="small" text @click="step = 'options'">上一步</el-button>
          </div>
          <div v-if="mode === 'reshoot'" class="sheet">
            <p class="lead">保持机位不变，记录驳回原因后直接重拍本段；不更换参考图，也不改写提示词。审片与终审所需步骤将在下一步列出。</p>
            <el-radio-group
              v-if="category === 'people'"
              v-model="failureType"
              size="small"
              class="segmented"
              :style="{ '--segmentIndex': failureType === 'character' ? 1 : 0 }">
              <el-radio-button value="action">{{ failureTypeLabels.action }}</el-radio-button>
              <el-radio-button value="character">{{ failureTypeLabels.character }}</el-radio-button>
            </el-radio-group>
            <el-input v-model="reason" type="textarea" :rows="2" maxlength="500" showWordLimit placeholder="请简述驳回原因（必填）" />
            <p v-if="chosen?.action === 'reshoot' && category === 'camera'" class="warnText">直接重拍不改机位：机位不会变。</p>
          </div>
          <div v-else-if="mode === 'replan'" class="sheet">
            <p class="lead">说一句本镜哪里不好，AI 只重新规划本镜（调用大模型，计入用量）；重拍本段要付费。</p>
            <el-input v-model="note" type="textarea" :rows="3" maxlength="500" showWordLimit placeholder="例如：镜头太远，看不清她的表情，推近一些" />
          </div>
        </div>

        <!-- 4. 影响与估价（fixImpact），确认按钮带金额 -->
        <div v-else-if="step === 'impact'" key="impact" class="stepPane">
          <div class="stepHead">
            <strong>影响确认 · {{ fixModeLabels[mode] }}</strong>
            <el-button size="small" text :disabled="impactLoading" @click="backFromImpact">上一步</el-button>
          </div>
          <uiFold :open="Boolean(reconfirmNotice)"><div class="tint warn">{{ reconfirmNotice }}</div></uiFold>
          <div class="sheet">
            <div v-if="impactLoading" class="waiting"><uiStateIcon state="running" /><span class="uiShimmer">正在估算影响…</span></div>
            <div v-else-if="impactError" class="dangerText">{{ impactError }}</div>
            <template v-else-if="impact">
              <div class="costHero">
                <span class="costLabel">费用</span>
                <strong class="amount">{{ formatCost(impactCost) }}</strong>
                <uiPill :text="costClassLabel(impactClass)" :tone="classTone(impactClass)" />
              </div>
              <p v-if="!impact.exact" class="warnText">{{ wbTerm("inexactImpact") }}</p>
              <p v-if="mode === 'swap'" class="lead">换用{{ swapTakeId ? takeLabel(swapTakeId) : "另一条生成版本" }}，再按当前剪辑导出成片。免费，不调用大模型；终审标为「需要重新审片」。</p>
              <p v-if="mode === 'reedit'" class="lead">整片重新剪辑：调用大模型；在次数上限内可能付费重拍。</p>
              <table v-if="impact.calls.length" class="impactTable">
                <thead>
                  <tr><th>段</th><th>为什么受影响</th><th>要做什么</th><th class="num">已用次数/上限</th><th class="num">每次预计费用</th></tr>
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
                    <td class="num">{{ call.quota ? `${call.quota.used}/${call.quota.max}` : "—" }}</td>
                    <td class="num">{{ costCell(call) }}</td>
                  </tr>
                </tbody>
              </table>
              <p v-if="needsReshoot && !reshootCalls.length" class="warnText">
                本次无受影响需重拍的段<template v-if="mode === 'camera'">；若仅更新预演，可在「{{ wbTerm("cameraDeskTitle") }}」中点击「{{ wbTerm("applyFree") }}」</template>。
              </p>

              <div v-if="planWarnings.length" class="tint bad">
                <div v-for="(line, i) in planWarnings" :key="`pw${i}`">{{ line }}</div>
              </div>

              <dl class="stepLists">
                <dt>会调用大模型的步骤</dt>
                <dd><ul><li v-for="(line, i) in impact.llm_steps_zh" :key="`l${i}`">{{ line }}</li><li v-if="!impact.llm_steps_zh.length">无</li></ul></dd>
                <dt>会花钱的步骤</dt>
                <dd><ul><li v-for="(line, i) in impact.paid_steps_zh" :key="`p${i}`">{{ line }}</li><li v-if="!impact.paid_steps_zh.length">无</li></ul></dd>
                <dt>预算</dt>
                <dd class="mono">{{ budgetText }}</dd>
                <template v-if="impact.notes_zh.length">
                  <dt>说明</dt>
                  <dd><ul><li v-for="(line, i) in impact.notes_zh" :key="`n${i}`">{{ line }}</li></ul></dd>
                </template>
              </dl>
              <p v-if="needsReshoot" class="mutedText">{{ wbTerm("quotaNotReset").replace("{max}", String(quotaMax || "—")) }}。生成开始后不能中途取消，只能在两步之间停下。</p>
              <div v-if="impact.blockers.length" class="tint bad">
                <div v-for="(blocker, i) in impact.blockers" :key="`b${i}`">
                  不能开始{{ blocker.call_id ? `（${segmentName(blocker.call_id)}）` : "" }}：{{ blockerText(blocker) }}
                </div>
              </div>
            </template>
          </div>
        </div>

        <!-- 5. 执行中 -->
        <div v-else-if="step === 'run'" key="run" class="stepPane">
          <div class="stepHead">
            <strong>执行中 · {{ fixModeLabels[mode] }}</strong>
          </div>
          <div class="sheet">
            <transition-group tag="ol" name="uiRow" class="runSteps">
              <li v-for="(item, i) in runSteps" :key="item.name" class="uiRow" :class="item.state">
                <div class="runStep">
                  <uiStateIcon :state="runStepIcon(item.state, i)" />
                  <div class="runStepBody">
                    <div class="runStepLine">
                      <span class="stepName">{{ item.label }}</span>
                      <transition name="uiSwap" mode="out-in">
                        <span v-if="item.state === 'ok'" key="ok" class="okText">完成</span>
                        <span v-else-if="item.state === 'failed'" key="failed" class="dangerText">失败</span>
                      </transition>
                      <span v-if="item.llmCalls" class="mutedText">调用大模型 {{ item.llmCalls }} 次</span>
                    </div>
                    <template v-if="item.message && item.state === 'failed'">
                      <div class="mutedText">这一步没成功，已停下</div>
                      <details class="mutedText"><summary>技术详情</summary>{{ item.message }}</details>
                    </template>
                    <div v-else-if="item.message" class="mutedText">{{ item.message }}</div>
                  </div>
                </div>
              </li>
            </transition-group>
            <uiFold :open="running">
              <div class="runProgress">
                <el-progress :percentage="job?.progress ?? 0" :strokeWidth="4" />
                <p class="mutedText"><span class="uiShimmer">{{ job?.message || "已提交…" }}</span>　生成中途不能取消；关掉这个窗口不会停止任务，进度会显示在顶部阶段栏右侧。</p>
              </div>
            </uiFold>
            <div v-if="runError" class="dangerText">{{ runError }}</div>
            <transition name="uiRise">
              <div v-if="runResult && !running" class="runResult">
                <p v-if="runResult.ok" class="okText">
                  {{ mode === "swap" ? "已换用" : mode === "reedit" ? "已重新剪辑" : `已重拍${runResult.reshotCalls.length ? `：${runResult.reshotCalls.map(id => segmentName(id)).join("、")}` : "（没有段需要重拍）"}` }}，成片已重新导出。
                  <a v-if="runResult.finalVideo" :href="mediaUrl(runResult.finalVideo)" target="_blank" rel="noopener">打开成片</a>
                </p>
                <template v-else>
                  <p class="dangerText">停在：{{ runResult.stoppedAt ? fixStoppedAtLabels[runResult.stoppedAt] || "未知步骤" : "未知步骤" }}，这次没有做完。</p>
                  <details v-if="runResult.message" class="mutedText"><summary>技术详情</summary>{{ runResult.message }}</details>
                </template>
                <p v-if="runResult.ok && !runResult.revisionId" class="mutedText">这次没有返修记录（Studio 后端版本较旧），不能对比和退回。</p>
              </div>
            </transition>
          </div>
        </div>

        <!-- 6. 对比：修之前 / 修之后，保留或退回 -->
        <div v-else-if="step === 'compare'" key="compare" class="stepPane">
          <div class="stepHead">
            <strong>对比 · {{ compareRow?.category_zh }} · {{ compareRow?.action_zh }}</strong>
            <el-button size="small" text @click="openRecords">返修记录</el-button>
          </div>
          <div class="sheet">
            <div v-if="compareLoading" class="waiting"><uiStateIcon state="running" /><span class="uiShimmer">正在读取返修记录…</span></div>
            <div v-else-if="compareError" class="dangerText">{{ compareError }}</div>
            <template v-else-if="compareRow">
              <div class="compareBar">
                <el-radio-group v-model="compareView" size="small" class="segmented" :style="{ '--segmentIndex': compareView === 'take' ? 1 : 0 }">
                  <el-radio-button value="film">成片片段</el-radio-button>
                  <el-radio-button value="take" :disabled="!hasTakeVideos">原片版本</el-radio-button>
                </el-radio-group>
                <el-button size="small" round @click="playBoth">并排播放</el-button>
                <uiPill v-if="compareRow.status === 'undone'" text="已撤销" />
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
              <p class="mutedText mono">{{ revisionCostText(compareRow) }}</p>
              <div v-if="undoBlockedText(compareRow)" class="warnText">{{ undoBlockedText(compareRow) }}</div>
            </template>
          </div>
        </div>

        <!-- 7. 返修记录 -->
        <div v-else-if="step === 'records'" key="records" class="stepPane">
          <div class="stepHead">
            <strong>返修记录</strong>
            <span class="headActions">
              <el-checkbox v-if="callId" v-model="recordsThisSegment" size="small" @change="loadRecords">仅看本段</el-checkbox>
              <el-button size="small" text @click="step = 'ask'">重选问题</el-button>
            </span>
          </div>
          <div class="sheet">
            <div v-if="recordsLoading" class="waiting"><uiStateIcon state="running" /><span class="uiShimmer">正在读取…</span></div>
            <div v-else-if="recordsError" class="dangerText">{{ recordsError }}</div>
            <div v-else-if="!records.length" class="mutedText">还没有返修记录。</div>
            <table v-else class="impactTable">
              <thead>
                <tr><th>时间</th><th>修了什么</th><th>段</th><th>状态</th><th class="num">花费</th><th /></tr>
              </thead>
              <tbody>
                <tr v-for="row in records" :key="row.id">
                  <td class="mono">{{ formatTime(row.createdAt) }}</td>
                  <td>{{ row.category_zh }} · {{ row.action_zh }}</td>
                  <td :title="row.callIds.join('、')">{{ row.callIds.map(id => segmentName(id)).join("、") }}</td>
                  <td><uiPill :text="revisionStatusLabels[row.status] || '未知'" :tone="revisionTone(row.status)" /></td>
                  <td class="num">{{ revisionCostText(row) }}</td>
                  <td class="rowActions">
                    <el-button size="small" text @click="showCompare(row)">查看对比</el-button>
                    <el-button
                      v-if="row.status === 'done'"
                      size="small"
                      text
                      class="warnButton"
                      :disabled="readOnly || undoing || !row.undo.possible"
                      :title="row.undo.possible ? '' : undoBlockedText(row)"
                      @click="undoRevision(row)">撤销返修</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </transition>
    </div>

    <template #footer>
      <div class="reviseFooter">
        <template v-if="step === 'compare' && compareRow">
          <el-button
            v-if="compareRow.status === 'done'"
            round
            class="warnButton"
            :loading="undoing"
            :disabled="readOnly || !compareRow.undo.possible"
            @click="undoRevision(compareRow)">撤销返修</el-button>
          <el-button round class="uiInkButton" @click="requestClose">保留结果</el-button>
        </template>
        <template v-else>
          <el-button round @click="requestClose">{{ step === "run" && !running ? "关闭" : "取消" }}</el-button>
          <el-button v-if="step === 'form'" round class="uiInkButton" :disabled="!canGoImpact" @click="goImpact()">下一步：确认影响</el-button>
          <el-button v-if="step === 'impact'" round class="uiInkButton" :disabled="!canConfirm" :title="readOnly ? c2dReadOnlyTip : ''" @click="confirmRun">{{ confirmText }}</el-button>
          <el-button v-if="step === 'run' && !running && !runResult?.ok" round @click="step = 'ask'">返回重选</el-button>
          <el-button v-if="step === 'run' && !running && runResult?.ok && runResult.revisionId" round class="uiInkButton" @click="showCompareById(runResult.revisionId)">查看对比</el-button>
        </template>
      </div>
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
import uiFold from "@code2verse/node-shared/uiFold";
import uiPill from "@code2verse/node-shared/uiPill";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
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

function classTone(value: C2dCostClass | undefined) {
  return ({ free: "ok", llm: "plain", paid: "warn" } as const)[value ?? "paid"] ?? "warn";
}

function revisionTone(status: string) {
  return ({ running: "live", done: "ok", failed: "bad", undone: "plain" } as const)[status as "running"] ?? "plain";
}

// Steps not reached yet stay hollow; while the job runs the first of them spins.
function runStepIcon(state: string, index: number) {
  if (state === "ok") return "ok";
  if (state === "failed") return "bad";
  return running.value && index === runSteps.value.findIndex(item => item.state === "pending") ? "running" : "idle";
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
// 外壳上是步骤标题与底栏；每一步的内容放在一张内卡里，金额用大号等宽数字，后果用次要色。
.reviseRoot {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  line-height: 20px;
  color: var(--el-text-color-regular);

  p { margin: 0; }

  // 提示条只用一层色调底。
  .tint {
    --tintTone: var(--uiLive);

    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 12px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--tintTone) 9%, transparent);
    color: var(--uiInk);
    overflow-wrap: anywhere;

    &.warn { --tintTone: var(--uiWarn); }
    &.bad { --tintTone: var(--uiBad); }
  }

  .stepPane {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .stepHead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 28px;
    padding-inline: 10px 2px;

    > strong {
      min-width: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--uiInk);
      overflow-wrap: anywhere;
    }

    .headActions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .el-button.is-text { color: var(--uiMuted); }
    .el-button.is-text:not(.is-disabled):hover { color: var(--uiInk); }
  }

  .sheet {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusCard);
    background: var(--uiCard);
    box-shadow: var(--uiShadow);
  }

  .waiting {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    color: var(--uiMuted);
  }

  // 问题类型是一排可点的行：悬停时染上主色底，按下微缩，入场依次浮起。
  .categoryGrid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 8px;

    .categoryCard {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      min-height: 72px;
      padding: 12px;
      border: 0;
      border-radius: var(--ui-radius);
      background: var(--el-fill-color-lighter);
      box-shadow: inset 0 0 0 1px transparent;
      color: var(--uiInk);
      font: inherit;
      text-align: start;
      cursor: pointer;
      animation: rowIn var(--uiSlow) var(--uiEase) calc(min(var(--rowIndex, 0), 5) * 30ms) backwards;
      transition: background-color var(--uiBase) var(--uiEase), box-shadow var(--uiBase) var(--uiEase), transform var(--uiFast) var(--uiEase);

      strong { font-weight: 550; }

      span {
        font-size: 12px;
        line-height: 18px;
        color: var(--uiMuted);
      }

      &:hover {
        background: color-mix(in srgb, var(--uiLive) 8%, transparent);
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--uiLive) 32%, transparent);
      }

      &:active { transform: scale(0.97); }
      &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 2px; }
    }
  }

  // 本段事实：纯文字、空格分隔，段名用墨色。
  .segmentLine {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    font-size: 12px;
    line-height: 18px;
    color: var(--uiMuted);

    span:first-child { font-weight: 550; color: var(--uiInk); }
  }

  .optionCard {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding: 12px;
    border-radius: var(--ui-radius);

    &.recommended {
      background: color-mix(in srgb, var(--uiLive) 6%, transparent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--uiLive) 22%, transparent);
    }

    .optionHead {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      align-self: stretch;
      gap: 6px 10px;

      strong { font-weight: 600; color: var(--uiInk); }
    }

    .recommendTag {
      font-size: 12px;
      font-weight: 550;
      color: var(--uiLive);
    }

    .descText {
      font-size: 12px;
      line-height: 18px;
    }

    .stepsLine {
      font-size: 12px;
      line-height: 18px;
      color: var(--uiMuted);
    }

    .el-button { margin-block-start: 4px; }
  }

  .costText {
    margin-inline-start: auto;
    font-family: var(--uiMono);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--uiInk);
  }

  .moreBlock {
    display: flex;
    flex-direction: column;
  }

  .moreToggle {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 4px;
    min-height: 28px;
    padding: 0 8px;
    border: 0;
    border-radius: var(--ui-radius);
    background: none;
    color: var(--uiMuted);
    font: inherit;
    font-size: 12px;
    font-weight: 550;
    cursor: pointer;
    transition: background-color var(--uiFast), color var(--uiFast);

    svg {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
      transition: transform var(--uiBase) var(--uiEase);
    }

    &:hover { background: var(--el-fill-color-light); color: var(--uiInk); }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
    &.open svg { transform: rotate(180deg); }
  }

  // 展开的其余修法：行间一条细线，依次浮起。
  .moreList .optionCard {
    padding-inline: 8px;
    border-radius: 0;
    border-block-start: 1px solid var(--uiLine);
    animation: rowIn var(--uiSlow) var(--uiEase) calc(min(var(--rowIndex, 0), 5) * 30ms + 60ms) backwards;
  }

  // 金额是这一步的主角；下面依次是受影响的段、步骤与预算。
  .costHero {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 12px;
    padding-block-end: 12px;
    border-block-end: 1px solid var(--uiLine);

    .costLabel {
      flex-basis: 100%;
      font-size: 12px;
      line-height: 18px;
      color: var(--uiMuted);
    }

    .amount {
      font-family: var(--uiMono);
      font-size: 26px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: 32px;
      letter-spacing: -0.01em;
      color: var(--uiInk);
    }
  }

  // 表格不画格子：行间一条细线，数字列右对齐等宽。
  .impactTable {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    line-height: 18px;

    th,
    td {
      padding-block: 8px;
      padding-inline: 0 12px;
      border-block-end: 1px solid var(--uiLine);
      text-align: start;
      vertical-align: top;

      &:last-child { padding-inline-end: 0; }
    }

    th {
      padding-block-start: 0;
      font-weight: 550;
      color: var(--uiMuted);
      white-space: nowrap;
    }

    td { color: var(--uiInk); }
    tbody tr:last-child td { border-block-end: 0; }

    .num {
      font-family: var(--uiMono);
      font-variant-numeric: tabular-nums;
      text-align: end;
      white-space: nowrap;
    }

    .mono { color: var(--uiMuted); white-space: nowrap; }

    .rowActions {
      text-align: end;
      white-space: nowrap;

      .el-button { margin-inline-start: 0; }
    }
  }

  .stepLists {
    display: grid;
    grid-template-columns: minmax(96px, max-content) minmax(0, 1fr);
    gap: 6px 16px;
    margin: 0;
    padding-block-start: 12px;
    border-block-start: 1px solid var(--uiLine);

    dt {
      font-size: 12px;
      color: var(--uiMuted);
    }

    dd {
      margin: 0;
      color: var(--uiInk);
    }

    ul {
      margin: 0;
      padding-inline-start: 16px;

      li::marker { color: var(--uiFaint); }
    }
  }

  // 执行步骤：每行一个状态图标，完成时从转圈长成实心勾。
  .runSteps {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;

    .runStep {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding-block: 6px;

      .uiStateIcon { margin-block-start: 2px; }
    }

    .runStepBody {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .runStepLine {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 2px 8px;
    }

    .stepName {
      font-weight: 550;
      color: var(--uiInk);
      transition: color var(--uiBase);
    }

    .pending .stepName {
      font-weight: 400;
      color: var(--uiMuted);
    }
  }

  .runProgress {
    display: flex;
    flex-direction: column;
    gap: 6px;

    :deep(.el-progress-bar__outer) { background: var(--uiLine); }
    :deep(.el-progress-bar__inner) { background: var(--uiLive); transition: width var(--uiSlow) var(--uiEase); }

    :deep(.el-progress__text) {
      min-width: 40px;
      font-family: var(--uiMono);
      font-size: 12px !important;
      font-variant-numeric: tabular-nums;
      color: var(--uiMuted);
    }
  }

  .runResult {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .compareBar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .compareGrid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 12px;

    figure {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 0;
    }

    figcaption {
      font-size: 12px;
      font-weight: 550;
      line-height: 18px;
      color: var(--uiMuted);
    }

    .compareVideo,
    .missingMedia {
      display: block;
      width: 100%;
      aspect-ratio: 16 / 9;
      border-radius: var(--ui-radius);
      background: var(--el-fill-color-light);
    }

    .missingMedia {
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      color: var(--uiFaint);
    }
  }

  // 两段式选择：一块白底滑块在两项之间滑动，文字随之由次要色变墨色。
  .segmented {
    position: relative;
    display: inline-grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    align-self: flex-start;
    padding: 2px;
    border-radius: var(--uiRadiusPill);
    background: var(--el-fill-color-light);

    &::before {
      content: "";
      position: absolute;
      inset-block: 2px;
      inset-inline-start: 2px;
      width: calc(50% - 2px);
      border-radius: var(--uiRadiusPill);
      background: var(--uiCard);
      box-shadow: var(--uiShadow);
      transform: translateX(calc(var(--segmentIndex, 0) * 100%));
      transition: transform var(--uiSlow) var(--uiEase);
    }

    &:dir(rtl)::before { transform: translateX(calc(var(--segmentIndex, 0) * -100%)); }

    :deep(.el-radio-button__inner) {
      position: relative;
      z-index: 1;
      width: 100%;
      padding: 5px 14px;
      border: 0 !important;
      border-radius: var(--uiRadiusPill) !important;
      background: transparent !important;
      box-shadow: none !important;
      color: var(--uiMuted);
      font-weight: 550;
      transition: color var(--uiBase) var(--uiEase);
    }

    :deep(.el-radio-button.is-active .el-radio-button__inner),
    :deep(.el-radio-button:not(.is-disabled) .el-radio-button__inner:hover) { color: var(--uiInk); }
    :deep(.el-radio-button.is-disabled .el-radio-button__inner) { color: var(--uiFaint); }
    :deep(.el-radio-button__original-radio:focus-visible + .el-radio-button__inner) { outline: 2px solid var(--uiLive); outline-offset: 1px; }
  }

  .noteList {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding-inline-start: 16px;
    font-size: 12px;
    line-height: 18px;
    color: var(--uiMuted);

    li::marker { color: var(--uiFaint); }
  }

  .mutedText {
    font-size: 12px;
    line-height: 18px;
    color: var(--uiMuted);
  }

  .mono {
    font-family: var(--uiMono);
    font-variant-numeric: tabular-nums;
  }

  details summary { cursor: pointer; }
  a { color: var(--uiLive); }

  .warnText { color: var(--uiWarn); }
  .dangerText { color: var(--uiBad); }
  .okText { color: var(--uiOk); }
}

.warnButton.el-button {
  --el-button-text-color: var(--uiWarn);
  --el-button-hover-text-color: var(--uiWarn);
  --el-button-hover-border-color: color-mix(in srgb, var(--uiWarn) 40%, transparent);
  --el-button-hover-bg-color: color-mix(in srgb, var(--uiWarn) 8%, transparent);
}

.reviseFooter {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;

  .el-button + .el-button { margin-inline-start: 0; }
}

@keyframes rowIn {
  from { opacity: 0; transform: translateY(6px); filter: blur(3px); }
}
</style>

<style lang="scss">
// 对话框是外壳：浅一档的底色，外圆角与内卡同心，标题与底栏落在外壳上。
.reviseDialog.el-dialog {
  --el-dialog-bg-color: var(--uiShell);
  --el-dialog-border-radius: var(--uiRadiusShell);
  --el-dialog-padding-primary: 8px;
  --el-dialog-box-shadow: var(--uiShadowFloat);

  border: 1px solid var(--uiLine);

  .el-dialog__header {
    padding-block: 8px 6px;
    padding-inline: 10px 48px;
  }

  .el-dialog__headerbtn { width: 40px; height: 40px; }
  .el-dialog__title { font-size: 12px; font-weight: 550; line-height: 18px; color: var(--uiMuted); }
}
</style>
