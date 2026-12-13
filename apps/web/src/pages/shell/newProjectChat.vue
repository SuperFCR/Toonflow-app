<template>
  <section class="newProjectChat" aria-label="新建项目">
    <div class="composerStage">
      <div class="heroBlock">
        <h1 class="heroTitle">新建项目：说一句话</h1>
        <p class="heroSubtitle">写下你想拍的故事梗概或粘贴现成剧本，选好运行方式与花钱档位后即可发起制作；所有计费步骤在开始前都会弹出费用确认框。</p>
      </div>

      <div class="composerCard">
        <el-input
          v-model="form.scriptText"
          type="textarea"
          :rows="6"
          resize="none"
          placeholder="例如：雨夜老式居民楼 302 室，外卖员林川送餐时发现门缝渗水、屋内传来求救声……"
          class="promptArea"
          @keydown.ctrl.enter.prevent="submitNewProject(true)"
          @keydown.meta.enter.prevent="submitNewProject(true)" />

        <div class="launchSelectorsRow" aria-label="运行方式与花钱档位">
          <label class="selectorField">
            <span class="selectorLabel">运行方式</span>
            <el-select
              :modelValue="studioRunStore.launchRunMode"
              size="small"
              class="modeSelect"
              @update:modelValue="(val: LaunchRunMode) => studioRunStore.setLaunchRunMode(val)">
              <el-option label="全自动" value="auto" />
              <el-option label="原来的方式" value="default" />
            </el-select>
          </label>
          <label class="selectorField">
            <span class="selectorLabel">花钱档位</span>
            <el-select
              :modelValue="studioRunStore.launchSpendTier"
              size="small"
              class="tierSelect"
              @update:modelValue="(val: LaunchSpendTier) => studioRunStore.setLaunchSpendTier(val)">
              <el-option label="全流程出片（含视频）" value="full" />
              <el-option label="先出预演（只出图音）" value="previs" />
            </el-select>
          </label>
          <span v-if="!hasChatModel" class="noModelHint">
            还没有配置模型，助手暂时不能对话；运行记录和发起运行不受影响
          </span>
        </div>

        <div class="composerFooter">
          <div class="composerOptions">
            <el-input
              v-model="form.title"
              size="small"
              placeholder="项目名称（可选）"
              :maxlength="120"
              class="titleInput" />
            <el-select v-model="form.aspectRatio" size="small" class="ratioSelect">
              <el-option label="16:9 横屏" value="16:9" />
              <el-option label="9:16 竖屏" value="9:16" />
            </el-select>
            <input
              ref="fileInputRef"
              type="file"
              accept=".txt,.md,.json"
              class="hiddenFile"
              @change="onPickScriptFile" />
            <el-button size="small" text @click="fileInputRef?.click()">
              <icon-paperclip :size="15" aria-hidden="true" />
              <span>导入剧本文本</span>
            </el-button>
          </div>

          <div class="composerActions">
            <el-button
              v-if="sampleAvailable"
              size="small"
              :loading="sampleOpening"
              :disabled="creating"
              @click="openSample">
              体验示例项目
            </el-button>
            <el-button
              size="small"
              :loading="creating && !launchingAfterCreate"
              :disabled="!form.scriptText.trim() || creating || sampleOpening"
              @click="submitNewProject(false)">
              仅保存项目
            </el-button>
            <el-button
              type="primary"
              size="small"
              :loading="creating && launchingAfterCreate"
              :disabled="!form.scriptText.trim() || creating || sampleOpening"
              @click="submitNewProject(true)">
              {{ studioRunStore.launchRunMode === "auto" ? "开始制作（全自动）" : "开始制作" }}
            </el-button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import { IconPaperclip } from "@tabler/icons-vue";
import http from "@/lib/http";
import { modelChoices } from "@/stores/settings";
import { useStudioRunStore, type LaunchRunMode, type LaunchSpendTier } from "@/stores/studioRun";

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

const form = reactive({
  title: "",
  aspectRatio: "16:9",
  scriptText: "",
});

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
      studioRunStore.queueNewProjectLaunch(res.projectId, studioRunStore.launchRunMode, studioRunStore.launchSpendTier);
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
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 32px 24px;
  box-sizing: border-box;
  overflow-y: auto;
  background: var(--el-bg-color);

  .composerStage {
    display: flex;
    flex-direction: column;
    gap: 22px;
    width: 100%;
    max-width: 740px;
  }

  .heroBlock {
    display: flex;
    flex-direction: column;
    gap: 8px;

    .heroTitle {
      margin: 0;
      font-size: 26px;
      font-weight: 600;
      letter-spacing: -0.4px;
      color: var(--el-text-color-primary);
    }

    .heroSubtitle {
      margin: 0;
      font-size: 14px;
      line-height: 1.65;
      color: var(--el-text-color-secondary);
    }
  }

  .composerCard {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border-radius: 14px;
    border: 1px solid var(--el-border-color);
    background: var(--el-bg-color-overlay);
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.05);

    .promptArea {
      :deep(.el-textarea__inner) {
        padding: 8px 4px;
        border: 0;
        box-shadow: none;
        background: transparent;
        font-size: 14px;
        line-height: 1.65;
      }
    }

    .launchSelectorsRow {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      padding: 8px 10px;
      border-radius: 9px;
      background: var(--el-fill-color-lighter);

      .selectorField {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;

        .selectorLabel {
          color: var(--el-text-color-secondary);
          white-space: nowrap;
        }

        .modeSelect {
          width: 118px;
        }

        .tierSelect {
          width: 176px;
        }
      }

      .noModelHint {
        font-size: 12px;
        color: var(--el-text-color-secondary);
      }
    }

    .composerFooter {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--el-border-color-lighter);
    }

    .composerOptions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;

      .titleInput {
        width: 170px;
      }

      .ratioSelect {
        width: 108px;
      }

      .hiddenFile {
        display: none;
      }
    }

    .composerActions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
  }
}
</style>
