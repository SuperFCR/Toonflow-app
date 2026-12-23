<template>
  <div class="messageInput" :class="{ draggingAttachments, voiceActive }" @dragenter.capture="dragEnterAttachments" @dragover.capture="dragOverAttachments" @dragleave.capture="dragLeaveAttachments" @drop.capture="dropAttachments">
    <uiFold :open="selectedFocus.length > 0">
      <div class="focusInfo" :title="selectedFocus.map(item => item.title || item.id).join(' · ')">
        <template v-if="previsFocus">正在看 {{ studioRunStore.previsView?.label }}（3D）</template>
        <template v-else>画布关联 {{ selectedFocus.length }} 项 · {{ selectedFocus[0]?.title || selectedFocus[0]?.id }}</template>
      </div>
    </uiFold>
    <transition name="uiSwap">
      <div v-if="draggingAttachments" class="attachmentDropHint" role="status">
        <icon-paperclip :size="20" aria-hidden="true" />
        <span>松开添加附件</span>
        <small>图片、视频、文档或代码文件</small>
      </div>
    </transition>
    <uiFold :open="!!editingId">
      <div class="editingBanner"><span>编辑消息</span><el-button text size="small" :disabled="running || submitting || voiceActive" @click="cancelEdit">取消</el-button></div>
    </uiFold>
    <div
      class="senderResizeHandle"
      role="separator"
      aria-orientation="horizontal"
      aria-label="调整输入框高度"
      aria-valuemin="44"
      :aria-valuemax="senderMaxHeight"
      :aria-valuenow="senderHeight"
      tabindex="0"
      title="拖动调整输入框高度"
      @focus="senderHeight = sender?.chatElement.rollBox.clientHeight ?? 44"
      @pointerdown="startSenderResize"
      @pointermove="moveSenderResize"
      @pointerup="stopSenderResize"
      @pointercancel="stopSenderResize"
      @lostpointercapture="stopSenderResize"
      @keydown.up.prevent="setSenderHeight((sender?.chatElement.rollBox.clientHeight ?? 44) + 16)"
      @keydown.down.prevent="setSenderHeight((sender?.chatElement.rollBox.clientHeight ?? 44) - 16)" />
    <uiFold :open="draftAttachments.length > 0">
      <attachmentList class="draftAttachments" :attachments="draftAttachments" :directory="directory" removable restorable :disabled="locked" @remove="draftAttachments.splice($event, 1)" @restore="restoreTextAttachment" />
    </uiFold>
    <div class="senderInput" @pointerdown.capture="armVoiceInput" @contextmenu="voiceActive && $event.preventDefault()" @dragstart="voiceActive && $event.preventDefault()">
      <div ref="senderElement" class="senderEditor" @input="updateCommandQuery" @compositionend="updateCommandQuery" @keydown.capture="handleSenderKeydown"></div>
      <transition name="uiSwap">
        <div v-if="voiceActive" class="voiceOverlay" role="status" aria-live="polite">
          <div class="voiceFeedback">
            <span class="voiceWave" aria-hidden="true"><span v-for="(level, index) in voiceBars" :key="index" :style="{ transform: `scaleY(${(3 + level * 21) / 24})` }" /></span>
            <transition name="uiSwap" mode="out-in">
              <span :key="voiceState">{{ voiceState === 'starting' ? '正在启动语音识别…' : voiceState === 'listening' ? '开始说话，松开结束' : '正在识别…' }}</span>
            </transition>
          </div>
          <div v-if="voiceText" class="voiceTranscript">{{ voiceText }}</div>
        </div>
      </transition>
    </div>
    <teleport v-for="target in draftMentionTargets" :key="target.key" :to="target.element"><mentionThumbnail v-bind="mentionThumbnailProps(target.mention)" :directory="directory"><icon-photo :size="14" /></mentionThumbnail></teleport>
    <mentionContent ref="draftMentionPreview" :mentions="draftMentions" :directory="directory" removable @remove="removeDraftMention" />
    <div class="senderActions">
      <uiFold :open="c2d && !studioRunStore.pendingApproval && (!talkingToDirector || (showOptions && !productionRunning))">
        <div class="launchControls" role="group" aria-label="运行方式与花钱档位">
          <launchOptions />
          <el-button
            size="small"
            class="launchRunBtn uiInkButton"
            :disabled="studioRunStore.projectReadOnly || !!studioRunStore.director.question || !!studioRunStore.director.retrying"
            :title="studioRunStore.projectReadOnly ? '项目正在运行（只读）' : scriptChanged ? '剧本改过了：从剧本这一步重新做' : '估价并确认后发起运行'"
            @click="triggerButtonLaunch">
            <transition name="uiSwap" mode="out-in">
              <span :key="launchLabel">{{ launchLabel }}</span>
            </transition>
          </el-button>
        </div>
      </uiFold>
      <span v-if="commanding" class="noModelNotice"><span class="uiShimmer">正在 3D 预演里处理…</span></span>
      <span v-else-if="progressOnly" class="noModelNotice">制作中仅查询进度，不会提交修改或开始新任务。</span>
      <span v-else-if="recordPending" class="noModelNotice"><span class="uiShimmer">正在读取项目记录…</span></span>
      <span v-else-if="noDirector && !(studioRunStore.previsCommand && studioRunStore.previsView)" class="noModelNotice">
        {{ noDirector }}<el-button text size="small" @click="studioRunStore.locateOnCanvas({ source: 'upstream_01' })">打开剧本卡</el-button>
      </span>
      <span v-else-if="replying && !talkingToDirector" class="noModelNotice">回车提交给导演，确认估价后继续制作。</span>
      <modelPopover v-else-if="!c2d" v-model="selectedModel" v-model:reasoningEffort="reasoningEffort" :class="{ compactPopover: !hasChatModel }" :active="active" :disabled="disabled || running || submitting || voiceActive" />
      <span v-if="!c2d && !hasChatModel" class="noModelNotice" role="note">
        还没有配置聊天模型，暂时不能对话。
      </span>
      <div class="senderButtons">
        <el-button v-if="talkingToDirector && productionRunning" class="modeButton" text size="small" :disabled="locked" @click="localProgress = !localProgress">
          <transition name="uiSwap" mode="out-in"><span :key="String(localProgress)">{{ localProgress ? "返回总导演" : "进度问答" }}</span></transition>
        </el-button>
        <el-button v-if="talkingToDirector && !productionRunning && !studioRunStore.pendingApproval" class="modeButton" text size="small" :aria-expanded="showOptions" @click="showOptions = !showOptions">
          <transition name="uiSwap" mode="out-in"><span :key="String(showOptions)">{{ showOptions ? "收起制作设置" : "制作设置" }}</span></transition>
        </el-button>
        <transition name="uiSwap">
          <el-button v-if="commandsEnabled && planActive" class="planButton" text size="small" :disabled="locked || !!editingId" aria-label="退出计划模式" title="退出计划模式（/plan off）" @click="emit('exitPlan')">计划<icon-x :size="12" aria-hidden="true" /></el-button>
        </transition>
        <input ref="attachmentInput" type="file" :accept="attachmentAccept" multiple hidden :disabled="locked || running" @change="selectAttachments" />
        <el-button v-if="!c2d" text circle :disabled="locked || running" aria-label="添加附件" :title="running ? '生成期间仅支持发送文字' : '添加附件'" @click="attachmentInput?.click()"><icon-paperclip :size="17" stroke="1.75" /></el-button>
        <mentionMenu ref="mentionMenuRef" :directory="directory" :active="active" :disabled="locked || running || (replying && !talkingToDirector) || !directory" :query="mentionQuery" :editor="senderElement" :currentCanvasId="createCanvasContext?.()?.id" @open="captureMentionPosition" @select="insertMentions" @dismiss="mentionQuery = undefined" />
        <skillMenu v-if="!c2d" ref="skillMenuRef" :directory="directory" :active="active" :disabled="locked || replying || !directory || (running && (!commandsEnabled || !!editingId))" :commandsEnabled="commandsEnabled && !editingId" :running="running" :query="skillQuery" :editor="senderElement" @select="insertCommand" @dismiss="skillQuery = undefined" />
        <el-button class="voiceButton" :class="{ voiceActive }" text circle :disabled="!voiceSupported || (!voiceActive && locked)" :aria-label="voiceButtonLabel" :aria-pressed="voiceActive" :title="voiceButtonLabel" @click="voiceActive ? cancelVoiceInput() : startVoiceInput()"><icon-microphone :size="17" stroke="1.75" /></el-button>
        <contextUsagePopover v-if="!c2d" v-model:visible="contextMenuVisible" :usage="contextUsage" :stats="stats" :contextWindow="contextWindow" :disabled="voiceActive" />
        <transition name="uiSwap" mode="out-in">
          <el-button v-if="c2d && studioRunStore.director.question" key="directorStop" class="modeButton" text size="small" title="只停这条回复，不影响正在进行的制作" @click="studioRunStore.director.cancel()"><icon-player-stop-filled :size="11" aria-hidden="true" />停止回复</el-button>
          <el-button v-else-if="running" key="runStop" class="stopButton" circle :disabled="stopping" aria-label="停止生成" title="停止生成" @click="emit('stop')"><icon-player-stop-filled :size="13" /></el-button>
        </transition>
        <el-button class="sendButton" circle :disabled="locked || commanding || pendingPastes > 0 || (running && !!editingId) || (!!noDirector && !studioRunStore.previsCommand)" :aria-label="sendLabel" :title="sendTitle" @click="submitDraft()">
          <transition name="uiSwap" mode="out-in">
            <icon-playlist-add v-if="running && !replying" key="queue" :size="16" />
            <icon-arrow-up v-else key="send" :size="17" />
          </transition>
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { locale, t, translate } from "@code2verse/i18n/vue";
import { computed, inject, ref, shallowRef, watch } from "vue";
import { IconArrowUp, IconMicrophone, IconPaperclip, IconPhoto, IconPlayerStopFilled, IconPlaylistAdd, IconX } from "@tabler/icons-vue";
import { ElMessage } from "element-plus";
import { getReadableFileMimeType, readableFileAccept } from "@code2verse/server/documentFormats";
import { getMediaMimeType } from "@code2verse/node-shared/mediaTypes";
import type { AgentContext, AgentMention, AgentStats } from "@code2verse/server/agent/types";
import type { CanvasContext } from "@code2verse/tool-canvas/runtime";
import modelPopover from "@/components/modelPopover.vue";
import { getClipboardFiles } from "@/lib/clipboard";
import skillMenu from "../skillMenu.vue";
import { modelChoices } from "@/stores/settings";
import { readDraft, saveDraft, useStudioRunStore } from "@/stores/studioRun";
import launchOptions from "@/components/launchOptions.vue";
import uiFold from "@code2verse/node-shared/uiFold";
import mentionMenu from "../mentionMenu.vue";
import mentionContent from "../mentionContent.vue";
import mentionThumbnail from "../mentionThumbnail.vue";
import { directorFocus, type DirectorCanvas } from "@/stores/directorFocus";
import { c2dErrorText } from "@code2verse/node-shared/c2dClient";
import { cleanFocusTitle, type FocusTarget } from "@code2verse/server/directorStream";
import { mentionName, mentionParts, mentionThumbnailProps } from "../mentionText";
import attachmentList from "../attachmentList.vue";
import { createPastedTextFile, readTextAttachment } from "../textAttachments";
import type { AgentAttachment, AgentMessage } from "../types";
import contextUsagePopover from "./contextUsage.vue";
import useVoiceInput from "./useVoiceInput";
import { askProgress } from "./progressReply";
import xSender, { type AnyTagProps } from "x-sender";
import "x-sender/lib/XSender.css";

// `c2d`: the short-film project's director pane. Only there does the input talk to the director and the 3D tab, answer
// progress questions, reply to proposals and launch runs; it has no chat model, skills, attachments or context meter.
const props = withDefaults(defineProps<{ active: boolean; disabled?: boolean; busy?: boolean; remoteRunning?: boolean; stopping?: boolean; submitting?: boolean; deletingId?: string; directory?: string; contextUsage?: AgentContext; stats?: AgentStats; contextWindow?: number; planActive?: boolean; commandsEnabled?: boolean; c2d?: boolean }>(), { commandsEnabled: true, contextWindow: 0 });
const emit = defineEmits<{ submit: [mode?: "steer" | "followUp"]; stop: []; exitPlan: []; compact: [tokenToClear?: string]; automations: [timer: boolean, tokenToClear?: string, prompt?: string] }>();
const selectedModel = defineModel<string>("selectedModel", { default: "" });
const reasoningEffort = defineModel<string>("reasoningEffort", { default: "" });
const editingId = defineModel<string>("editingId");
const recording = defineModel<boolean>("voiceActive", { default: false });
const restoringAttachment = defineModel<boolean>("restoringAttachment", { default: false });
const createCanvasContext = inject<(() => (CanvasContext & DirectorCanvas) | undefined) | undefined>("canvas", undefined);
const draftAttachments = ref<AgentAttachment[]>([]);
const pendingPastes = ref(0);
const attachmentInput = ref<HTMLInputElement>();
const draggingAttachments = ref(false);
let attachmentDragDepth = 0;
const attachmentAccept = `image/*,video/*,${readableFileAccept}`;
const draftMentions = ref<AgentMention[]>([]);
const draftMentionTargets = shallowRef<{ key: symbol; element: HTMLElement; mention: AgentMention }[]>([]);
const draftMentionPreview = ref<InstanceType<typeof mentionContent>>();
let editDraft: { model: AnyTagProps[][]; mentions: AgentMention[]; attachments: AgentAttachment[] } | undefined;
let sender: xSender | undefined;
const senderElement = ref<HTMLElement>();
const skillMenuRef = ref<InstanceType<typeof skillMenu>>();
const skillQuery = ref<string>();
const commandPrefix = /^[^\S\r\n]*[/／、]([^\s/／、]*)$/u;
let lastCommandQuery: string | undefined;
const mentionMenuRef = ref<InstanceType<typeof mentionMenu>>();
const mentionQuery = ref<string>();
let mentionPosition: { node: ReturnType<xSender["getCurrentNode"]>; remove: number } | undefined;
let insertingMentions = false;
const senderHeight = ref(44);
const senderMaxHeight = ref(Math.max(44, window.innerHeight / 2));
let senderResize: { pointerId: number; y: number; height: number } | undefined;
const studioRunStore = useStudioRunStore();
/** The director pane is rebuilt per project, so the project open now is this draft's own. */
const draftKey = props.c2d ? studioRunStore.activeProjectId : "";
const hasChatModel = computed(() => modelChoices.value.length > 0);
const contextMenuVisible = ref(false);
const showOptions = ref(false);
const running = computed(() => props.busy || props.remoteRunning);
const talkingToDirector = computed(() => props.c2d && studioRunStore.director.active && !editingId.value);
const awaitingChoice = computed(() => props.c2d && !talkingToDirector.value && studioRunStore.pendingApproval && !studioRunStore.canSendDirective && !editingId.value);
const locked = computed(() => (talkingToDirector.value && (!!studioRunStore.director.question || !!studioRunStore.director.retrying)) || !!awaitingChoice.value || props.disabled || props.submitting || props.stopping || props.deletingId !== undefined || restoringAttachment.value || voiceActive.value);
const replying = computed(() => talkingToDirector.value || (props.c2d && studioRunStore.canSendDirective && !editingId.value));
const productionRunning = computed(() => studioRunStore.runSummary?.state === "running");
const localProgress = ref(false);
/** The 3D tab is carrying out the last message. */
const commanding = ref(false);
watch([productionRunning, () => studioRunStore.activeProjectId], () => { localProgress.value = false; });
const progressOnly = computed(() => props.c2d && productionRunning.value && !editingId.value && (!talkingToDirector.value || localProgress.value));
/** While the 3D tab is in view, 「这个镜头」 is the one it shows, not whatever is selected on the canvas behind it. */
const previsFocus = computed<FocusTarget | undefined>(() => {
  const view = props.c2d ? studioRunStore.previsView : null;
  const id = view?.shotId ?? view?.locationId;
  if (!view || !id) return;
  return { kind: view.shotId ? "shot" : "scene", id, stage: "sync_03_01", title: cleanFocusTitle([view.label, view.summary].filter(Boolean).join(" · ")) };
});
type FocusReference = Extract<AgentMention["source"], { kind: "canvas" }>;
function focusTargets(refs: FocusReference[]) {
  const read = (list: FocusReference[]) => createCanvasContext?.()?.getDirectorFocus?.(list) ?? directorFocus("", [], () => undefined, list);
  const shown = previsFocus.value;
  if (!shown) return studioRunStore.previsView ? refs.flatMap(ref => read([ref]).slice(0, 1)) : read(refs);
  // Named one by one, so that the canvas selection, which follows the references, stays out.
  return [shown, ...refs.flatMap(ref => read([ref]).slice(0, 1)).filter(item => item.id !== shown.id)].slice(0, 16);
}
const selectedFocus = computed(() => {
  if (!props.active) return [];
  if (previsFocus.value) return [previsFocus.value];
  return !studioRunStore.previsView && (talkingToDirector.value || progressOnly.value) ? createCanvasContext?.()?.getDirectorFocus?.([]) ?? [] : [];
});
/** Nobody to talk to yet, and the script or run record that would say why is still loading. */
const recordPending = computed(() => props.c2d && !talkingToDirector.value && !progressOnly.value && !studioRunStore.pendingApproval && studioRunStore.needsScript === undefined);
const noDirector = computed(() => {
  if (!props.c2d || talkingToDirector.value || progressOnly.value || studioRunStore.pendingApproval || studioRunStore.needsScript !== false) return "";
  return studioRunStore.runSummary?.runMode ? translate("这个项目没有接入总导演，暂时不能对话。改剧本请到剧本卡。") : translate("开始制作后才能和总导演对话。改剧本请到剧本卡。");
});
/** A new script was saved after the last run: going on would still use the old one. */
const scriptChanged = computed(() => props.c2d && !!studioRunStore.scriptSummary?.scriptPending && !!studioRunStore.runSummary?.runMode);
const launchLabel = computed(() => {
  if (studioRunStore.projectReadOnly) return translate("运行中（只读）");
  if (scriptChanged.value) return translate("按新剧本从头做");
  return talkingToDirector.value ? translate("按当前剧本制作") : translate("开始制作");
});
const sendLabel = computed(() => {
  if (progressOnly.value) return translate("查询制作进度");
  if (replying.value) return translate("提交给导演");
  if (running.value) return translate("排队发送");
  if (editingId.value) return translate("重发消息");
  if (noDirector.value) return translate("发送消息");
  return props.c2d ? translate("开始制作") : translate("发送消息");
});
const sendTitle = computed(() => running.value && !replying.value ? "排队发送，本轮完成后处理（Enter）；Ctrl/Cmd + Enter 引导当前任务" : `${sendLabel.value}（Enter）`);
const placeholder = computed(() => {
  if (progressOnly.value) return translate("查询当前进度，例如「图片生成了吗？」");
  if (props.c2d && studioRunStore.canSendDirective && studioRunStore.pendingApproval?.kind === "clarification") return translate("补充剧情或制作要求…");
  if (talkingToDirector.value) return translate("和总导演聊进度、修改建议或重试范围，付费前会请你确认…");
  if (awaitingChoice.value) return studioRunStore.approvalStale
    ? translate("画布内容已更新，请在提案卡中继续。")
    : translate("请在提案卡中选择方案。");
  if (replying.value) return translate("输入导演修改指令…");
  if (recordPending.value) return translate("正在读取项目记录…");
  if (noDirector.value) return studioRunStore.previsCommand && studioRunStore.previsView
    ? translate("用一句话说怎么改 3D 里的机位…") : translate("现在还没有人接收消息");
  if (running.value) return translate("输入文字，Enter 排队，Ctrl/Cmd + Enter 引导…");
  if (props.c2d && studioRunStore.launchRunMode === "ask") return studioRunStore.launchAskPolicy === "every_stage"
    ? translate("输入故事或剧本，每个阶段都会请你确认…")
    : translate("输入故事或剧本，付费生成和返修前会请你确认…");
  if (props.c2d && studioRunStore.launchRunMode === "auto") return translate("输入故事或剧本，确认估价后自动制作…");
  if (props.c2d) return translate("输入故事或剧本，确认估价后一次做完…");
  if (props.commandsEnabled && props.planActive) return translate("描述任务以生成计划…");
  return voiceSupported ? translate("输入消息，长按语音输入，@ 提及节点输出或全局素材…") : translate("输入消息，@ 提及节点输出或全局素材…");
});

function triggerButtonLaunch() {
  if (scriptChanged.value) return studioRunStore.requestCenterLaunch({ fromStage: "upstream_01" });
  const { draft, text } = readMessage();
  studioRunStore.requestCenterLaunch(studioRunStore.needsScript && text ? { prompt: text, onAccepted: () => clearSent(draft) } : undefined);
}
const { voiceSupported, voiceState, voiceText, voiceActive, voiceButtonLabel, voiceLevel, armVoiceInput, startVoiceInput, clearVoicePress, cancelVoiceInput } = useVoiceInput({
  getSender: () => sender,
  active: () => props.active,
  disabled: () => props.disabled,
  locked: () => locked.value,
  onStart() {
    mentionQuery.value = undefined;
    skillQuery.value = undefined;
    contextMenuVisible.value = false;
  },
});
const voiceBars = computed(() => [0.35, 0.65, 0.85, 1, 0.85, 0.65, 0.35].map(weight => voiceLevel.value * weight));
watch(voiceActive, value => { recording.value = value; }, { flush: "sync" });
watch([locale, placeholder], () => {
  if (!sender) return;
  sender.updateConfig({ placeholder: placeholder.value });
  sender.chatElement.richText.setAttribute("aria-label", translate("消息"));
  for (const line of sender.chatEditor.NODES) for (const tag of line.children) {
    if (tag.type === "Mention") tag.$el.setAttribute("aria-label", t`预览 ${tag.name}`);
  }
});
watch([locked, () => props.active], ([locked, active]) => {
  if (!active || locked) resetAttachmentDrag();
  if (!active || locked) sender?.disable();
  else sender?.enable();
});
watch(() => props.active, active => {
  if (!active) contextMenuVisible.value = false;
}, { flush: "sync" });
watch(running, value => {
  if (!value) return;
  resetAttachmentDrag();
  mentionQuery.value = undefined;
  skillQuery.value = undefined;
  mentionPosition = undefined;
  mentionMenuRef.value?.closeMenu();
});

function submitDraft(mode: "steer" | "followUp" = "followUp") {
  if (locked.value || pendingPastes.value || !props.active || (running.value && editingId.value)) return;
  if (props.c2d) return void submitToProject();
  const draft = getDraftContent();
  const automation = props.commandsEnabled && !editingId.value && draft.trim().match(/^\/(automations|timer)(?:\s+([\s\S]+))?$/);
  if (automation) {
    if (sender?.getTagData().mention.length) return ElMessage.warning("此命令仅支持文字");
    return emit("automations", automation[1] === "timer", draft, automation[2]);
  }
  if (running.value && (draftAttachments.value.length || sender?.getTagData().mention.length)) {
    ElMessage.warning("生成期间仅支持发送文字，请先移除附件和提及；当前草稿已保留");
    return;
  }
  if (running.value) emit("submit", mode);
  else emit("submit");
}

/** The draft as it is, and as the plain text a director reads (`@name` for a reference). */
function readMessage() {
  const draft = getDraftContent();
  const mentions = draftMentions.value.filter(item => draft.includes(`{{mention:${item.id}}}`));
  const text = mentionParts(draft, mentions).map(part => part.mention ? `@${cleanFocusTitle(mentionName(part.mention)) ?? ""}` : part.text).join("");
  return { draft, mentions, text: text.trim() };
}

function clearSent(draft: string) {
  if (getDraftContent() === draft) void clearDraft();
}

async function submitToProject() {
  const run = studioRunStore;
  const projectId = run.activeProjectId;
  if (commanding.value) return;
  const { draft, mentions, text } = readMessage();
  if (draftAttachments.value.length || mentions.some(m => m.source.kind !== "canvas")) {
    return ElMessage.warning("总导演和进度问答仅支持文字与画布节点引用。");
  }
  const targets = focusTargets(mentions.flatMap(m => m.source.kind === "canvas" ? [m.source] : []));
  if (text && run.previsCommand) {
    commanding.value = true;
    try {
      const { handled, reply } = await run.previsCommand(text);
      if (projectId !== run.activeProjectId) return;
      if (handled) {
        run.progressLog = [...run.progressLog, { at: run.serverNow(), question: text, answer: reply || translate("已在 3D 预演里完成。"), by: "previs" }];
        return clearSent(draft);
      }
    } catch (error) {
      return ElMessage.error(c2dErrorText(error, translate("3D 预演没能完成这个操作，请稍后再试。")));
    } finally {
      commanding.value = false;
    }
  }
  if (progressOnly.value) {
    askProgress(text || translate("查询制作进度"), targets);
    clearSent(draft);
  } else if (talkingToDirector.value) {
    if (await run.director.send(text, undefined, targets)) clearSent(draft);
  } else if (recordPending.value) {
    if (!run.runSummaryLoading) void run.loadRunSummary(projectId);
  } else if (noDirector.value) {
    ElMessage.warning(noDirector.value);
  } else if (!text) {
    ElMessage.warning("请先写下要说的话。");
  } else if (run.canSendDirective) {
    if (mentions.length) return ElMessage.warning("导演指令仅支持文字，请先移除附件和提及。");
    run.respondToApproval({ directive: text }, () => clearSent(draft));
  } else {
    run.requestCenterLaunch({ prompt: text, onAccepted: () => clearSent(draft) });
  }
}

function getDraftContent() {
  // XSender 的文本模型延后一帧更新；发送时读取 DOM，避免漏掉刚输入的字符。
  const editor = sender?.chatElement.richText;
  if (!sender || !editor) return "";
  const lines = sender.chatEditor.NODES;
  const plainLine = lines.length <= 1 && editor.childElementCount <= 1 && !lines[0]?.children.some(tag => tag.type !== "Write");
  const draft = plainLine
    ? editor.textContent ?? ""
    : lines.map(line => line.children.map(tag => tag.type === "Mention" ? `{{mention:${tag.id}}}` : tag.$el.textContent ?? "").join("")).join("\n");
  // 中文输入法可将斜杠提交为全角斜杠或顿号。仅在识别到命令名时转换，保留普通消息中的标点。
  return draft.replace(/[\ufeff\u200b]/g, "").replace(/^([^\S\r\n]*)[／、](?=(?:plan|goal|compact|automations|timer)(?:\s|$)|skill:)/u, "$1/");
}

function updateCommandQuery(event?: Event) {
  if (!sender || sender.chatEditor.isComposition) return;
  const query = sender.chatElement.richText.childElementCount <= 1 ? commandPrefix.exec(getDraftContent())?.[1] : undefined;
  // 粘贴与撤销走 XSender 的 change，键入走原生 input；延后的同一变更不能重新打开已关闭的菜单。
  if (!event && query === lastCommandQuery) return;
  lastCommandQuery = query;
  skillQuery.value = query;
}

function captureMentionPosition() {
  const node = sender?.getCurrentNode();
  mentionPosition = node?.instance?.$el.isConnected ? { node: { ...node }, remove: mentionQuery.value === undefined ? 0 : mentionQuery.value.length + 1 } : undefined;
  skillQuery.value = undefined;
}

function updateMentionQuery() {
  if (running.value || !sender || insertingMentions || sender.chatEditor.isComposition || !sender.chatElement.richText.contains(sender.getSelection().anchorNode)) return;
  const current = sender.getCurrentNode();
  const before = current?.instance?.type === "Write" ? current.instance.text.slice(0, current.offset) : "";
  mentionQuery.value = /(?:^|[^\w@])@([^\s@]*)$/.exec(before)?.[1];
  if (mentionQuery.value !== undefined) captureMentionPosition();
}

function handleSenderKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || sender?.chatEditor.isComposition) return;
  const id = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-agent-mention]")?.dataset.agentMention : undefined;
  if (id && ["Enter", " "].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    draftMentionPreview.value?.preview(id);
    return;
  }
  if (mentionMenuRef.value?.handleKeydown(event)) return;
  // XSender 的 change 晚于 DOM 一帧；用户已输入完整命令或参数时，应直接按草稿发送。
  const draftText = event.key === "Enter" && skillQuery.value !== undefined ? getDraftContent() : undefined;
  if (draftText !== undefined && commandPrefix.exec(draftText)?.[1] !== skillQuery.value) skillQuery.value = undefined;
  else skillMenuRef.value?.handleKeydown(event);
  if (event.defaultPrevented) return;
  if (running.value && event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    event.stopPropagation();
    submitDraft("steer");
  }
}

async function insertMentions(mentions: AgentMention[]) {
  const instance = sender;
  if (!instance || locked.value || running.value || !props.active) return;
  const currentIds = new Set(instance.getTagData().mention.map(item => item.id));
  if (currentIds.size + mentions.length > 20) return ElMessage.warning("每条消息最多提及 20 个输出或素材");
  insertingMentions = true;
  try {
    if (mentionPosition?.node.instance.$el.isConnected) mentionPosition.node.instance.focus(mentionPosition.node.offset);
    else instance.focus("last");
    if (mentionPosition?.remove) await instance.backspace(-mentionPosition.remove);
    for (const mention of mentions) {
      if (sender !== instance || locked.value || running.value || !props.active) break;
      draftMentions.value.push(mention);
      await instance.setMention({ id: mention.id, name: mentionName(mention) });
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "添加提及失败");
  } finally {
    mentionQuery.value = undefined;
    mentionPosition = undefined;
    insertingMentions = false;
  }
}

async function removeDraftMention(id: string) {
  if (!locked.value) await sender?.removeMention([id]);
}

async function insertCommand(token: string) {
  const instance = sender;
  if (!instance || locked.value || !props.active) return;
  if (running.value && token !== "/automations" && token !== "/timer") return;
  if (token === "/compact" || token === "/automations" || token === "/timer") {
    const draft = getDraftContent();
    const isCommand = draft.trim() === token || (skillQuery.value !== undefined && commandPrefix.exec(draft)?.[1] === skillQuery.value);
    if (token === "/compact") emit("compact", isCommand ? draft : undefined);
    else emit("automations", token === "/timer", isCommand ? draft : undefined);
    return;
  }
  const model = instance.getModel();
  const first = model[0]?.[0];
  const prefix = skillQuery.value !== undefined ? /^[^\S\r\n]*[/／、]\S*/u : /^\s*[/／、](?:skill:\S+|plan|goal|compact|automations|timer)(?:\s+|$)/u;
  if (first?.type === "Write") first.text = `${token} ${first.text.replace(prefix, "")}`;
  if (!model.length) model.push([]);
  if (first?.type !== "Write") model[0]!.unshift({ type: "Write", text: `${token} ` });
  skillQuery.value = undefined;
  mentionMenuRef.value?.closeMenu();
  await instance.reset({ clearHistory: false, chatNode: model });
  if (sender !== instance || !props.active) return;
  instance.focus("last");
  if (token === "/plan" && !editingId.value && !draftAttachments.value.length && getDraftContent().trim() === token) submitDraft();
}

async function fillPrompt(prompt: string, attachments?: AgentAttachment[]) {
  const instance = sender;
  if (!instance || locked.value) return false;
  if (running.value && attachments?.length) {
    ElMessage.warning("生成期间仅支持发送文字，当前草稿已保留");
    return false;
  }
  draftMentions.value = [];
  if (attachments) draftAttachments.value = [...attachments];
  await instance.reset({ clearHistory: false, chatNode: [[{ type: "Write", text: prompt }]] });
  if (sender !== instance) return false;
  instance.focus("last");
  return true;
}

async function fillQueuedMessage(prompt: string) {
  const instance = sender;
  if (!instance) return;
  draftMentions.value = [];
  draftAttachments.value = [];
  mentionQuery.value = undefined;
  skillQuery.value = undefined;
  mentionPosition = undefined;
  mentionMenuRef.value?.closeMenu();
  await instance.reset({ clearHistory: false, chatNode: [[{ type: "Write", text: prompt }]] });
  if (sender === instance) instance.focus("last");
}

async function editMessage(item: AgentMessage) {
  const instance = sender;
  if (!instance || locked.value || running.value || item.role !== "user") return;
  if (!editingId.value) editDraft = { model: instance.getModel(), mentions: [...draftMentions.value], attachments: [...draftAttachments.value] };
  editingId.value = item.id;
  draftMentions.value = [...item.mentions ?? []];
  draftAttachments.value = [...item.attachments ?? []];
  mentionMenuRef.value?.closeMenu();
  const model: AnyTagProps[][] = item.content.split("\n").map(line => mentionParts(line, item.mentions).map(part => part.mention
    ? { type: "Mention", id: part.mention.id, name: mentionName(part.mention) } : { type: "Write", text: part.text }));
  await instance.reset({ chatNode: model });
  if (sender === instance) instance.focus("last");
}

async function restoreEditingDraft() {
  const draft = editDraft;
  editDraft = undefined;
  editingId.value = undefined;
  draftMentions.value = draft?.mentions ?? [];
  draftAttachments.value = draft?.attachments ?? [];
  await sender?.reset({ chatNode: draft?.model });
}

async function cancelEdit() {
  if (running.value || props.submitting || props.deletingId !== undefined || voiceActive.value) return;
  clearVoicePress();
  await restoreEditingDraft();
}

function setSenderHeight(height: number) {
  if (!sender) return;
  senderMaxHeight.value = Math.max(44, window.innerHeight / 2);
  senderHeight.value = Math.max(44, Math.min(senderMaxHeight.value, Math.round(height)));
  sender.chatElement.rollBox.style.height = `${senderHeight.value}px`;
}

function startSenderResize(event: PointerEvent) {
  if (event.button !== 0 || senderResize || !sender || voiceActive.value) return;
  event.preventDefault();
  senderResize = { pointerId: event.pointerId, y: event.clientY, height: sender.chatElement.rollBox.getBoundingClientRect().height };
  senderHeight.value = senderResize.height;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
}

function moveSenderResize(event: PointerEvent) {
  if (senderResize?.pointerId !== event.pointerId) return;
  setSenderHeight(senderResize.height + senderResize.y - event.clientY);
}

function stopSenderResize(event: PointerEvent) {
  if (senderResize?.pointerId === event.pointerId) senderResize = undefined;
}

async function restoreTextAttachment(index: number) {
  const instance = sender;
  const attachment = draftAttachments.value[index];
  if (!instance || locked.value || !props.active || attachment?.mimeType !== "text/plain") return;
  restoringAttachment.value = true;
  try {
    const text = await readTextAttachment(attachment, props.directory);
    if (sender !== instance || !props.active || props.disabled || !draftAttachments.value.includes(attachment)) return;
    instance.focus("last");
    await instance.setText(`${instance.isEmpty(false) ? "" : "\n"}${text}`);
    if (sender === instance) draftAttachments.value = draftAttachments.value.filter(item => item !== attachment);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "还原文本附件失败，请重试");
  } finally {
    restoringAttachment.value = false;
  }
}

async function pasteAttachments(event: ClipboardEvent) {
  const instance = sender;
  const attachments = draftAttachments.value;
  pendingPastes.value++;
  try {
    const pending = getClipboardFiles(event, running.value || props.c2d ? undefined : createPastedTextFile);
    if (!pending) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const files = await pending;
    if (files.length && sender === instance && draftAttachments.value === attachments) addAttachments(files);
  } catch (error) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (sender === instance && props.active) ElMessage.warning(error instanceof Error ? error.message : "添加附件失败，请重试");
  } finally {
    pendingPastes.value--;
  }
}

function selectAttachments(event: Event) {
  const input = event.target as HTMLInputElement;
  addAttachments(Array.from(input.files ?? []));
  input.value = "";
}

function resetAttachmentDrag() {
  attachmentDragDepth = 0;
  draggingAttachments.value = false;
}

function dragEnterAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  attachmentDragDepth++;
  dragOverAttachments(event);
}

function dragOverAttachments(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  event.stopPropagation();
  draggingAttachments.value = !locked.value && !running.value && !props.c2d && props.active;
  if (draggingAttachments.value) attachmentDragDepth = Math.max(1, attachmentDragDepth);
  event.dataTransfer.dropEffect = draggingAttachments.value ? "copy" : "none";
}

function dragLeaveAttachments(event: DragEvent) {
  if (!attachmentDragDepth) return;
  event.stopPropagation();
  if (--attachmentDragDepth === 0) resetAttachmentDrag();
}

function dropAttachments(event: DragEvent) {
  resetAttachmentDrag();
  const files = Array.from(event.dataTransfer?.files ?? []);
  if (!files.length) return;
  event.preventDefault();
  event.stopPropagation();
  addAttachments(files);
}

function addAttachments(files: File[]) {
  if (locked.value) return;
  if (props.c2d) return ElMessage.warning("短片项目的对话仅支持文字与画布节点引用。");
  if (running.value) return ElMessage.warning("生成期间仅支持发送文字，请在本轮完成后添加附件");
  for (const file of files) {
    const readableMimeType = getReadableFileMimeType(file.name, file.type);
    const mimeType = readableMimeType ?? getMediaMimeType(file);
    if (!readableMimeType && !/^(image|video)\//.test(mimeType)) {
      ElMessage.warning("只支持图片、视频和受支持的文本或文档文件");
      continue;
    }
    if (!file.size || file.size > 100 * 1024 * 1024) {
      ElMessage.warning("附件不能为空且不能超过 100 MB");
      continue;
    }
    if (mimeType === "text/plain" && file.size > 400000) {
      ElMessage.warning("文本附件不能超过 400 KB（400000 字节），请缩减内容后重试。");
      continue;
    }
    if (draftAttachments.value.length >= 20) {
      ElMessage.warning("每条消息最多添加 20 个附件");
      break;
    }
    draftAttachments.value.push({ name: file.name, path: "", mimeType, file });
  }
}

watch(senderElement, (element, _previous, onCleanup) => {
  if (!element) return;
  const instance = new xSender(element, {
    autoFocus: props.active,
    placeholder: placeholder.value,
    chatStyle: { minHeight: "44px", maxHeight: "50vh", fontSize: "14px", lineHeight: "24px" },
    keyboardSendFun: event => event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229 && !sender?.chatEditor.isComposition,
    keyboardWrapFun: event => event.key === "Enter" && event.shiftKey && !event.isComposing && event.keyCode !== 229 && !sender?.chatEditor.isComposition,
  });
  sender = instance;
  if (!props.active || locked.value) instance.disable();
  instance.bus.on("agentConversation", xSender.EventSet.EVENT_COMMON_SEND, () => submitDraft());
  instance.bus.on("agentConversation", xSender.EventSet.EVENT_COMMON_CHANGE, () => {
    updateCommandQuery();
    const targets: typeof draftMentionTargets.value = [];
    for (const line of instance.chatEditor.NODES) for (const tag of line.children) {
      if (tag.type !== "Mention") continue;
      tag.$el.dataset.agentMention = tag.id;
      tag.$el.setAttribute("role", "button");
      tag.$el.setAttribute("tabindex", "0");
      tag.$el.setAttribute("aria-label", t`预览 ${tag.name}`);
      const mention = draftMentions.value.find(item => item.id === tag.id);
      if (!mention || !mentionThumbnailProps(mention).thumbnail) continue;
      const content = tag.$el.querySelector<HTMLElement>(".chat-tag-mention");
      if (!content) continue;
      let element = content.querySelector<HTMLElement>(".agentMentionThumbnail");
      if (!element) {
        element = document.createElement("span");
        element.className = "agentMentionThumbnail";
        const label = document.createElement("span");
        label.className = "agentMentionLabel";
        label.textContent = content.textContent;
        content.replaceChildren(element, label);
      }
      targets.push({ key: draftMentionTargets.value.find(target => target.element === element)?.key ?? Symbol(), element, mention });
    }
    draftMentionTargets.value = targets;
    if (draftKey) saveDraft(draftKey, readMessage().text);
    void instance.nextTick(() => { if (sender === instance) updateMentionQuery(); });
  });
  instance.bus.on("agentConversation", xSender.EventSet.EVENT_COMMON_TAG_CLICK, (tag: { type: string; id?: string }) => {
    if (tag.type === "Mention" && tag.id) draftMentionPreview.value?.preview(tag.id);
  });
  const editor = instance.chatElement.richText;
  const nextTick = instance.nextTick.bind(instance);
  instance.nextTick = callback => nextTick(() => { if (sender === instance && editor.isConnected) return typeof callback === "function" ? callback() : callback; });
  const chatEditor = instance.chatEditor as typeof instance.chatEditor & { insertNodes(nodes: AnyTagProps[][]): Promise<void> };
  const insertNodes = chatEditor.insertNodes.bind(chatEditor);
  chatEditor.insertNodes = async nodes => {
    // 异步粘贴和输入法回调在编辑器卸载后不再新建输入节点。
    if (sender === instance && editor.isConnected) await insertNodes(nodes);
  };
  editor.setAttribute("role", "textbox");
  editor.setAttribute("aria-label", translate("消息"));
  editor.setAttribute("aria-multiline", "true");
  element.addEventListener("paste", pasteAttachments, true);
  window.addEventListener("dragend", resetAttachmentDrag, true);
  window.addEventListener("drop", resetAttachmentDrag, true);
  window.addEventListener("blur", resetAttachmentDrag);
  const updateCursor = (event: Event) => { if (!(event instanceof KeyboardEvent) || event.key !== "Escape") updateMentionQuery(); };
  editor.addEventListener("keyup", updateCursor);
  editor.addEventListener("compositionend", updateCursor);
  const kept = draftKey && readDraft(draftKey);
  if (kept) void instance.reset({ clearHistory: false, chatNode: kept.split("\n").map(text => [{ type: "Write", text }]) });
  onCleanup(() => {
    cancelVoiceInput();
    draftMentionTargets.value = [];
    sender = undefined;
    senderResize = undefined;
    element.removeEventListener("paste", pasteAttachments, true);
    window.removeEventListener("dragend", resetAttachmentDrag, true);
    window.removeEventListener("drop", resetAttachmentDrag, true);
    window.removeEventListener("blur", resetAttachmentDrag);
    resetAttachmentDrag();
    editor.removeEventListener("keyup", updateCursor);
    editor.removeEventListener("compositionend", updateCursor);
    // XSender 1.4.6 的排队聚焦不会随 destroy 取消；保留回调所需字段，库修复后可恢复直接销毁。
    Object.assign(instance.chatEditor, { focusFirst: () => {}, focusLast: () => {}, focusMark: () => {}, cursorView: () => {} });
    for (const line of instance.chatEditor.NODES) for (const tag of line.children) {
      if (tag.type === "Write" || tag.type === "Input") tag.focus = () => {};
    }
    instance.bus.offKeyEvent("agentConversation");
    instance.bus.emit(xSender.EventSet.EVENT_COMMON_DESTROY);
  });
});


function getDraft() {
  return { prompt: getDraftContent(), attachments: draftAttachments.value, mentions: draftMentions.value, mentionedIds: sender?.getTagData().mention.map(mention => mention.id) ?? [] };
}

async function clearDraft() {
  if (draftKey) saveDraft(draftKey, "");
  draftAttachments.value = [];
  draftMentions.value = [];
  await sender?.reset();
}

async function clearCommandText(tokenToClear?: string) {
  if (tokenToClear && sender && !sender.getTagData().mention.length && getDraftContent() === tokenToClear) {
    await sender.reset({ clearHistory: false });
  }
}

defineExpose({ getDraft, clearDraft, clearCommandText, fillPrompt, fillQueuedMessage, editMessage, cancelEdit, restoreEditingDraft });
</script>

<style lang="scss">
.agentConversation {
  .messageInput {
    --chat-text: var(--uiInk);
    --chat-text-placeholder: var(--uiFaint);
    --chat-rect-padding: 12px;
    --chat-mention-text: var(--uiLive);
    position: relative;
    flex-shrink: 0;
    margin: 0 12px 12px;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusShell);
    background: var(--uiCard);
    box-shadow: 0 0 0 0 transparent, var(--uiShadow);
    transition: border-color var(--uiBase) var(--uiEase), box-shadow var(--uiSlow) var(--uiEase);

    &:hover { border-color: var(--uiLineStrong); }

    &:focus-within,
    &.draggingAttachments,
    &.voiceActive {
      border-color: color-mix(in srgb, var(--uiLive) 55%, transparent);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--uiLive) 14%, transparent), var(--uiShadow);
    }

    &.voiceActive {
      .senderInput {
        min-height: 100px;
        touch-action: none;
        user-select: none;
      }
    }

    .senderInput {
      position: relative;
      border-start-start-radius: calc(var(--uiRadiusShell) - 1px);
      border-start-end-radius: calc(var(--uiRadiusShell) - 1px);

      .voiceOverlay {
        position: absolute;
        inset: 0;
        z-index: 12;
        overflow: auto;
        padding: 12px 14px;
        border-radius: inherit;
        background: var(--uiCard);
        color: var(--uiMuted);
        font-size: 14px;
        line-height: 24px;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        pointer-events: none;

        .voiceFeedback {
          display: flex;
          align-items: center;
          gap: 10px;
          min-height: 24px;
          color: var(--uiLive);

          .voiceWave {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            height: 24px;
            flex-shrink: 0;

            > span {
              width: 3px;
              height: 24px;
              border-radius: 3px;
              background: currentColor;
              transform: scaleY(0.125);
              transition: transform 80ms linear;
            }
          }
        }

        .voiceTranscript { color: var(--uiInk); }
      }
    }

    .attachmentDropHint {
      position: absolute;
      inset: 0;
      z-index: 13;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      border-radius: inherit;
      background: color-mix(in srgb, var(--uiLive) 5%, var(--uiCard));
      color: var(--uiInk);
      font-size: 14px;
      font-weight: 550;
      pointer-events: none;

      > svg { color: var(--uiLive); }

      small {
        color: var(--uiMuted);
        font-size: 12px;
        font-weight: 400;
      }
    }

    .senderResizeHandle {
      position: absolute;
      z-index: 12;
      top: -4px;
      right: 12px;
      left: 12px;
      height: 10px;
      border-radius: 999px;
      cursor: ns-resize;
      touch-action: none;
      user-select: none;

      &::before {
        content: "";
        position: absolute;
        top: 3px;
        left: 50%;
        width: 32px;
        height: 3px;
        border-radius: 999px;
        background: var(--uiLineStrong);
        opacity: 0;
        transform: translateX(-50%) scaleX(0.6);
        transition: opacity var(--uiFast), transform var(--uiBase) var(--uiEase);
      }

      &:hover::before,
      &:active::before,
      &:focus-visible::before { opacity: 1; transform: translateX(-50%); }

      &:focus-visible {
        outline: 2px solid var(--uiLive);
        outline-offset: 2px;
      }
    }

    .draftAttachments {
      padding: 10px 12px 0;
    }

    .senderEditor .chat-placeholder-wrap {
      font-size: 14px;
      font-style: normal;
      line-height: 24px;
    }

    .editingBanner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 32px;
      padding: 0 6px 0 14px;
      border-bottom: 1px solid var(--uiLine);
      color: var(--uiMuted);
      font-size: 12px;
      font-weight: 550;

      .el-button { --el-button-text-color: var(--uiMuted); --el-button-hover-text-color: var(--uiInk); border-radius: var(--uiRadiusPill); }
    }

    .senderEditor .chat-tag-mention {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      max-width: 100%;
      vertical-align: middle;
      border-radius: var(--ui-radius);
      background: color-mix(in srgb, var(--uiLive) 10%, transparent);
      color: var(--uiLive);
      white-space: normal;
      overflow-wrap: anywhere;
      cursor: pointer;

      .agentMentionThumbnail {
        display: inline-flex;
        flex-shrink: 0;

        .mentionThumbnail { width: 24px; height: 24px; border-radius: calc(var(--ui-radius) * 0.75); }
      }
      .agentMentionLabel { min-width: 0; }
    }

    .focusInfo {
      padding: 10px 14px 0;
      color: var(--uiLive);
      font-size: 12px;
      font-weight: 550;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .el-button { --el-button-outline-color: var(--uiLive); }

    .senderActions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      padding: 2px 8px 8px 10px;

      // 制作设置与工具按钮同一行，放不下时整组换到上一行，按高度展开收起。
      > .uiRow {
        flex: 1 1 auto;
        min-width: 0;
      }

      .launchControls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 6px;
        min-height: 32px;

        .launchRunBtn {
          height: 28px;
          margin: 0;
          margin-inline-start: auto;
          padding: 0 14px;
          font-size: 12px;
        }
      }

      .modelPopover {
        flex: 1;
        min-width: 0;

        &.compactPopover { flex: 0 0 auto; }
      }

      .noModelNotice {
        flex: 1 1 180px;
        min-width: 0;
        padding-inline-start: 4px;
        font-size: 12px;
        line-height: 1.4;
        color: var(--uiMuted);

        .el-button { height: 24px; padding: 0 8px; color: var(--uiLive); font-size: 12px; }
      }

      .senderButtons {
        display: flex;
        flex: none;
        align-items: center;
        gap: 2px;
        margin-inline-start: auto;

        .el-button + .el-button { margin-left: 0; }

        > .el-button.is-circle,
        .mentionButton,
        .skillButton,
        .contextButton {
          --el-button-text-color: var(--uiMuted);
          --el-button-hover-text-color: var(--uiInk);
          width: 30px;
          height: 30px;
          flex-shrink: 0;
          margin: 0;
          padding: 0;

          &.is-text:not(.is-disabled):hover { color: var(--uiInk); }
        }

        .modeButton {
          --el-button-text-color: var(--uiMuted);
          height: 28px;
          margin: 0;
          padding: 0 10px;
          border-radius: var(--uiRadiusPill);
          font-size: 12px;

          &:not(.is-disabled):hover { color: var(--uiInk); }
          > span { gap: 4px; }
        }

        .planButton {
          flex: none;
          height: 24px;
          margin: 0 2px;
          padding: 0 8px;
          border-radius: var(--uiRadiusPill);
          background: color-mix(in srgb, var(--uiWarn) 12%, transparent);
          color: var(--uiWarn);
          font-size: 12px;
          font-weight: 550;

          &:not(.is-disabled):hover { background: color-mix(in srgb, var(--uiWarn) 20%, transparent); }
          > span { gap: 3px; }
        }

        .voiceButton {
          transition: background-color var(--uiFast), color var(--uiFast), box-shadow var(--uiBase) var(--uiEase), transform var(--uiFast) var(--uiEase);

          &.voiceActive,
          &.voiceActive:hover {
            background-color: var(--uiLive);
            color: var(--el-color-white);
            box-shadow: 0 0 0 4px color-mix(in srgb, var(--uiLive) 18%, transparent);
          }
        }

        .stopButton {
          --el-button-bg-color: var(--el-fill-color-light);
          --el-button-border-color: transparent;
          --el-button-text-color: var(--uiInk);
          --el-button-hover-bg-color: var(--el-fill-color);
          --el-button-hover-border-color: transparent;
          --el-button-hover-text-color: var(--uiInk);
          --el-button-active-bg-color: var(--el-fill-color-dark);
          --el-button-active-border-color: transparent;
          --el-button-disabled-bg-color: var(--el-fill-color-light);
          --el-button-disabled-border-color: transparent;
          position: relative;

          // 进行中：一段细弧绕着停止键转，说明还在工作。
          &::after {
            content: "";
            position: absolute;
            inset: -1px;
            border: 1.5px solid transparent;
            border-top-color: var(--uiLive);
            border-radius: 50%;
            animation: composerSpin 0.9s linear infinite;
            pointer-events: none;
          }
        }

        .sendButton {
          --el-button-bg-color: var(--uiInk);
          --el-button-border-color: transparent;
          --el-button-text-color: var(--uiOnInk);
          --el-button-hover-bg-color: color-mix(in srgb, var(--uiInk) 86%, var(--uiPage));
          --el-button-hover-border-color: transparent;
          --el-button-hover-text-color: var(--uiOnInk);
          --el-button-active-bg-color: var(--uiInk);
          --el-button-active-border-color: transparent;
          --el-button-disabled-bg-color: var(--el-fill-color);
          --el-button-disabled-border-color: transparent;
          --el-button-disabled-text-color: var(--uiFaint);
          width: 32px;
          height: 32px;
          flex-shrink: 0;
          margin: 0;
          margin-inline-start: 4px;
          padding: 0;
        }
      }
    }
  }
}

@keyframes composerSpin {
  to { transform: rotate(1turn); }
}
</style>
