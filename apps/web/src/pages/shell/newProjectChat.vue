<template>
  <section class="newProjectChat" aria-label="新建项目">
    <div class="composerStage">
      <div class="heroBlock">
        <h1 class="heroTitle">新建项目：说一句话</h1>
        <p class="heroSubtitle">写下故事梗概或粘贴剧本，确认估价后开始制作。选择「交互确认」，可设置导演暂停并请你确认的时机。</p>
      </div>

      <div class="composerCard">
        <el-input
          v-model="form.scriptText"
          type="textarea"
          :autosize="{ minRows: 6, maxRows: 18 }"
          resize="none"
          placeholder="例如：雨夜老式居民楼 302 室，外卖员林川送餐时发现门缝渗水、屋内传来求救声……"
          class="promptArea"
          @keydown.ctrl.enter.prevent="submitNewProject(true)"
          @keydown.meta.enter.prevent="submitNewProject(true)" />

        <div class="composerOptions">
          <el-input
            v-model="form.title"
            size="small"
            placeholder="项目名称（可选）"
            :maxlength="120"
            class="titleInput" />
          <el-segmented v-model="form.aspectRatio" size="small" :options="ratioOptions" ariaLabel="画幅">
            <template #default="{ item }">
              <span class="ratioLabel"><i :class="{ upright: item.value === '9:16' }" aria-hidden="true" />{{ item.label }}</span>
            </template>
          </el-segmented>
          <input
            ref="fileInputRef"
            type="file"
            accept=".txt,.md,.json"
            class="hiddenFile"
            @change="onPickScriptFile" />
          <el-button size="small" text round class="importButton" @click="fileInputRef?.click()">
            <icon-paperclip :size="15" stroke="1.75" aria-hidden="true" />
            <span>导入剧本文本</span>
          </el-button>
        </div>

        <div class="launchSelectors" aria-label="运行方式与花钱档位">
          <div class="launchSelectorsRow"><launchOptions /></div>
          <uiFold :open="!hasChatModel">
            <p class="noModelHint">未配置聊天模型，仍可制作短片和回应导演提案。</p>
          </uiFold>
        </div>

        <div class="composerActions">
          <transition name="uiRise">
            <el-button
              v-if="sampleAvailable"
              text
              round
              class="sampleButton"
              :loading="sampleOpening"
              :disabled="creating"
              @click="openSample">
              体验示例项目
            </el-button>
          </transition>
          <el-button
            round
            class="saveButton"
            :loading="creating && !launchingAfterCreate"
            :disabled="!form.scriptText.trim() || creating || sampleOpening"
            @click="submitNewProject(false)">
            仅保存项目
          </el-button>
          <el-button
            class="uiInkButton"
            :loading="creating && launchingAfterCreate"
            :disabled="!form.scriptText.trim() || creating || sampleOpening"
            @click="submitNewProject(true)">
            开始制作
          </el-button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { IconPaperclip } from "@tabler/icons-vue";
import { translate } from "@code2verse/i18n/vue";
import uiFold from "@code2verse/node-shared/uiFold";
import http from "@/lib/http";
import { modelChoices } from "@/stores/settings";
import { readDraft, saveDraft, useStudioRunStore } from "@/stores/studioRun";
import launchOptions from "@/components/launchOptions.vue";

const emit = defineEmits<{
  opened: [projectId: string];
}>();

const studioRunStore = useStudioRunStore();
const fileInputRef = ref<HTMLInputElement>();
const creating = ref(false);
const launchingAfterCreate = ref(false);
const sampleOpening = ref(false);
const sampleAvailable = ref(false);

const hasChatModel = computed(() => modelChoices.value.length > 0);

const ratioOptions = computed(() => [
  { label: translate("16:9 横屏"), value: "16:9" },
  { label: translate("9:16 竖屏"), value: "9:16" },
]);

const form = reactive({
  title: "",
  aspectRatio: "16:9",
  scriptText: "",
  ...JSON.parse(readDraft("new") || "{}") as { title?: string; aspectRatio?: string; scriptText?: string },
});
watch(form, () => saveDraft("new", form.scriptText || form.title ? JSON.stringify(form) : ""));

studioRunStore.setNewProjectOpen(true);
onScopeDispose(() => studioRunStore.setNewProjectOpen(false));

async function onPickScriptFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  form.scriptText = await file.text();
  if (!form.title) form.title = file.name.replace(/\.[^.]+$/, "");
}

async function submitNewProject(startRunAfterCreate: boolean) {
  const text = form.scriptText.trim();
  if (!text || creating.value) return;
  creating.value = true;
  launchingAfterCreate.value = startRunAfterCreate;
  try {
    const derivedTitle = form.title.trim() || text.split(/\r?\n/)[0]!.trim().slice(0, 24) || "新建短片项目";
    const res = await http<{ projectId: string }>({
      method: "POST",
      url: "api/c2d/createProject",
      data: {
        title: derivedTitle,
        scriptText: text,
        aspectRatio: form.aspectRatio,
      },
    });
    form.scriptText = "";
    form.title = "";
    if (startRunAfterCreate) {
      studioRunStore.queueNewProjectLaunch(res.projectId);
      ElMessage.success("项目已创建，请确认费用后开始运行");
    } else {
      ElMessage.success("项目已创建（尚未执行任何付费生成）");
    }
    emit("opened", res.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "创建项目失败");
  } finally {
    creating.value = false;
    launchingAfterCreate.value = false;
  }
}

async function openSample() {
  if (sampleOpening.value) return;
  sampleOpening.value = true;
  try {
    const res = await http<{ projectId: string; title?: string }>({
      method: "POST",
      url: "api/c2d/openSample",
      data: {},
      timeout: 180000,
    });
    ElMessage.success(`已复制示例「${res.title || res.projectId}」为本地项目`);
    emit("opened", res.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "打开示例项目失败");
  } finally {
    sampleOpening.value = false;
  }
}

onMounted(async () => {
  try {
    const res = await http<{ samples?: Array<{ available?: boolean }> }>({
      method: "GET",
      url: "api/c2d/projects",
    });
    sampleAvailable.value = Boolean(res.samples?.some(s => s.available));
  } catch {
    sampleAvailable.value = false;
  }
});
</script>

<style scoped lang="scss">
.newProjectChat {
  display: flex;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 48px clamp(12px, 4%, 24px);
  box-sizing: border-box;
  container-type: inline-size;
  overflow-y: auto;
  background: var(--uiPage);

  .composerStage {
    display: flex;
    flex-direction: column;
    gap: 32px;
    width: 100%;
    max-width: clamp(720px, 50cqi, 920px);
    margin: auto;
  }

  .heroBlock {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    text-align: center;

    .heroTitle {
      margin: 0;
      font-size: 28px;
      font-weight: 600;
      line-height: 1.25;
      letter-spacing: -0.02em;
      color: var(--uiInk);
      text-wrap: balance;
    }

    .heroSubtitle {
      max-width: 520px;
      margin: 0;
      font-size: 14px;
      line-height: 1.7;
      color: var(--uiMuted);
      text-wrap: balance;
    }
  }

  // 唯一的卡面：写内容、项目信息、运行方式、动作，自上而下，只靠一条细线分开。
  .composerCard {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 20px;
    border: 1px solid var(--uiLine);
    border-radius: var(--uiRadiusShell);
    background: var(--uiCard);
    box-shadow: var(--uiShadow);
    transition: border-color var(--uiBase);

    &:hover { border-color: var(--uiLineStrong); }
    &:has(textarea:focus) { border-color: color-mix(in srgb, var(--uiLive) 55%, transparent); }

    // 长稿随内容长高，矮窗口里最多占半屏，动作行留在视野里。
    .promptArea :deep(.el-textarea__inner) {
      max-height: 45dvh;
      padding: 4px;
      box-shadow: none;
      background: transparent;
      font-size: 14px;
      line-height: 1.75;
      color: var(--uiInk);

      &::placeholder { color: var(--uiFaint); }
    }

    .composerOptions,
    .launchSelectorsRow,
    .composerActions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .el-button { margin: 0; }

    .composerOptions {
      .titleInput {
        --el-input-border-color: transparent;
        --el-input-hover-border-color: var(--uiLineStrong);
        --el-input-bg-color: var(--el-fill-color-light);

        flex: 1 1 160px;
        max-width: 220px;
        height: 30px;
      }

      // 画幅：浅色凹槽里滑动一张卡片。
      .el-segmented {
        --el-segmented-color: var(--uiMuted);
        --el-segmented-bg-color: var(--uiShell);
        --el-segmented-item-hover-color: var(--uiInk);
        --el-segmented-item-hover-bg-color: transparent;
        --el-segmented-item-active-bg-color: transparent;
        --el-segmented-item-selected-color: var(--uiInk);
        --el-segmented-item-selected-bg-color: var(--uiCard);

        min-height: 30px;
        font-size: 12px;
        font-weight: 550;
        box-shadow: inset 0 0 0 1px var(--uiLine);

        :deep(.el-segmented__item) {
          padding: 0 10px;
          transition: color var(--uiBase);
        }

        :deep(.el-segmented__item-selected) {
          box-shadow: 0 0 0 1px var(--uiLine), var(--uiShadow);
          transition: transform var(--uiSlow) var(--uiEase), width var(--uiSlow) var(--uiEase);

          &.is-focus-visible::before { outline-color: var(--uiLive); }
        }

        .ratioLabel {
          display: inline-flex;
          align-items: center;
          gap: 6px;

          i {
            width: 13px;
            height: 8px;
            border: 1.5px solid currentColor;
            border-radius: 2px;

            &.upright { width: 8px; height: 13px; }
          }
        }
      }

      .importButton {
        --el-button-size: 30px;
        --el-button-text-color: var(--uiMuted);

        margin-inline-start: auto;
      }

      .hiddenFile { display: none; }
    }

    .launchSelectors {
      --el-border-color: var(--uiLine);

      padding-top: 16px;
      border-top: 1px solid var(--uiLine);

      .launchSelectorsRow {
        gap: 10px 16px;

        :deep(.el-select__wrapper) { min-height: 30px; }
        :deep(.el-button) { --el-button-size: 30px; --el-button-text-color: var(--uiMuted); }
      }

      .noModelHint {
        margin: 0;
        padding-top: 10px;
        font-size: 12px;
        line-height: 18px;
        color: var(--uiMuted);
      }
    }

    .composerActions {
      padding-top: 4px;

      .sampleButton { --el-button-text-color: var(--uiMuted); }
      .saveButton { margin-inline-start: auto; }
    }
  }

  // 标题、说明、卡面依次浮现。
  .heroTitle, .heroSubtitle, .composerCard { animation: partRise var(--uiSlow) var(--uiEase) backwards; }
  .heroSubtitle { animation-delay: 30ms; }
  .composerCard { animation-delay: 60ms; }

  @container (max-width: 560px) {
    .composerStage { gap: 24px; }
    .heroBlock .heroTitle { font-size: 22px; }

    .composerCard {
      padding: 14px;

      .composerActions .uiInkButton { flex: 1; }
    }
  }
}

@keyframes partRise {
  from { opacity: 0; transform: translateY(12px); filter: blur(4px); }
}
</style>
