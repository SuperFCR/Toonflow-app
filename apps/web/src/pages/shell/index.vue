<template>
  <div class="studioShell" :inert="openingLocal">
    <leftNav
      ref="leftNavRef"
      :projectOpen="projectOpen"
      @openSettings="settingsVisible = true"
      @openSettingsPanel="openSettingsPanel" />

    <main class="centerColumn" aria-label="对话与主工作区">
      <template v-if="studioRunStore.centerSection === 'projects'">
        <header class="sectionBar">
          <strong class="sectionHeading">最近打开的本地目录</strong>
          <el-button v-if="projectOpen" size="small" @click="studioRunStore.setCenterSection('chat')">返回当前项目对话</el-button>
        </header>
        <el-scrollbar class="sectionScroll">
          <div class="sectionBody">
            <projectsPage
              :disabled="openingLocal"
              :loading="openingLocal || !!relocationPicker?.selecting"
              @create="createLocalFolderProject()"
              @open="openLocalFolderProject" />
          </div>
        </el-scrollbar>
      </template>

      <template v-else-if="studioRunStore.centerSection === 'assets'">
        <header class="sectionBar">
          <strong class="sectionHeading">素材库</strong>
          <el-button v-if="projectOpen" size="small" @click="studioRunStore.setCenterSection('chat')">返回当前项目对话</el-button>
        </header>
        <div class="assetsWrap">
          <assetsPage :active="true" />
        </div>
      </template>

      <!-- Kept alive under the sections above: a look at 素材库 or 最近 must not cost a half-written message. -->
      <directorPane v-if="c2dMode" v-show="studioRunStore.centerSection === 'chat'" :key="studioRunStore.activeProjectId" class="centerAgent" />
      <agent v-else-if="projectOpen" :modelValue="studioRunStore.centerSection === 'chat'" :closable="false" class="centerAgent" />
      <newProjectChat v-else v-show="studioRunStore.centerSection === 'chat'" @opened="handleNewProjectOpened" />

      <transition name="uiRise">
        <projectOpening v-if="studioRunStore.openingTitle" :title="studioRunStore.openingTitle" />
      </transition>
    </main>

    <artifactPane :projectOpen="projectOpen">
      <template #canvas>
        <workspaceView
          v-if="projectOpen"
          ref="workspaceRef"
          embedded
          @openSettings="settingsVisible = true" />
      </template>
    </artifactPane>

    <scriptResults v-if="projectOpen && studioRunStore.scriptResultsVisible" :key="studioRunStore.activeProjectId" />
    <settings ref="settingsDialog" v-model="settingsVisible" />
    <modelInstallDialog ref="modelInstaller" />
    <workspacePicker ref="relocationPicker" hideTrigger />
    <centerRunLauncher :projectOpen="projectOpen" />
  </div>
</template>

<script setup lang="ts">
import { computed, provide, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import axios from "axios";
import { ElMessage, ElMessageBox } from "element-plus";
import { emitC2dRefresh } from "@code2verse/node-shared/c2dClient";
import agent from "@/components/agent/index.vue";
import settings from "@/components/settings/index.vue";
import modelInstallDialog from "@/components/settings/panels/pluginManagement/modelInstallDialog.vue";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import workspacePicker from "@/pages/home/workspacePicker.vue";
import projectsPage from "@/pages/home/pages/projects/index.vue";
import assetsPage from "@/pages/home/pages/assets/index.vue";
import workspaceView from "@/pages/workspace/index.vue";
import { useStudioRunStore } from "@/stores/studioRun";
import { useWorkspaceStore, type Project } from "@/stores/workspace";
import artifactPane from "./artifactPane.vue";
import centerRunLauncher from "./centerRunLauncher.vue";
import directorPane from "./directorPane.vue";
import leftNav from "./leftNav.vue";
import newProjectChat from "./newProjectChat.vue";
import projectOpening from "./projectOpening.vue";
import scriptResults from "./scriptResults.vue";

const route = useRoute();
const router = useRouter();
const workspaceStore = useWorkspaceStore();
const studioRunStore = useStudioRunStore();

const leftNavRef = ref<InstanceType<typeof leftNav>>();
const workspaceRef = ref<InstanceType<typeof workspaceView>>();
const settingsDialog = ref<InstanceType<typeof settings>>();
const modelInstaller = ref<InstanceType<typeof modelInstallDialog>>();
const relocationPicker = ref<InstanceType<typeof workspacePicker>>();

const settingsVisible = ref(false);
const openingLocal = ref(false);

const projectOpen = computed(() => route.path === "/workspace" && Boolean(workspaceStore.project));
// A known short-film folder keeps the director pane while leftNav moves the store to another project, so switching
// between two of them never mounts the generic chat.
const c2dMode = computed(() => projectOpen.value && studioRunStore.c2dFolder);
// Follow the open short-film folder whatever opened it (a reload before anything loaded it, an MCP openProject):
// followFolder is a no-op when the run store already follows it.
watch([c2dMode, () => workspaceStore.project?.directory], ([on]) => {
  if (on) followFolder();
}, { immediate: true });

// The store follows the opened folder: a known short-film project is loaded again (the stage bar may already sit on
// it, e.g. A → plain folder → A, and then reloads nothing by itself); any other folder empties it, so it never shows
// the previous project's run, director or approvals.
function followFolder() {
  const tail = workspaceStore.project?.directory.split(/[\\/]/).filter(Boolean).at(-1) ?? "";
  if (tail === studioRunStore.activeProjectId) return;
  const known = studioRunStore.c2dProjectIds.includes(tail);
  studioRunStore.resetProjectFilm(known ? tail : "");
  if (!known) return;
  void studioRunStore.loadRunSummary(tail);
  emitC2dRefresh(tail);
}

watch(projectOpen, open => {
  if (!open) workspaceStore.projectLoading = false;
});

function openSettingsPanel(panelId: string) {
  settingsVisible.value = true;
  settingsDialog.value?.openPanel(panelId);
}

provide("openSettingsPanel", openSettingsPanel);
provide("openModelInstaller", (id: string) => modelInstaller.value?.open(id));
provide("canvas", () => workspaceRef.value?.getCanvasContext());
provide("mentionCanvas", () => workspaceRef.value?.getMentionSource());
provide("activateCanvasPanel", async () => {
  studioRunStore.setActiveTab("canvas");
  return (await workspaceRef.value?.activateCanvasPanel()) ?? false;
});
provide(
  "performWorkspaceFileAction",
  (directory: string, action: "copy" | "rename" | "move" | "delete", path: string, target?: string, entryType: "canvas" | "directory" = "canvas") => {
    if (!workspaceRef.value) throw new Error("画布尚未就绪");
    return workspaceRef.value.performWorkspaceAction(directory, action, path, target, entryType);
  },
);

async function handleNewProjectOpened(projectId: string) {
  await leftNavRef.value?.reloadProjects().catch(() => undefined);
  await leftNavRef.value?.openC2dProject(projectId);
}

async function openLocalFolderProject(project: Project) {
  if (openingLocal.value) return;
  // Only a first project opens the pane; switching keeps it as it is (a narrow window keeps its rail).
  const wasOpen = projectOpen.value;
  openingLocal.value = true;
  try {
    try {
      await workspaceStore.openProject(project.directory);
    } catch (err) {
      if (!axios.isAxiosError(err) || err.response?.status !== 404) throw err;
      const reselect = await ElMessageBox.confirm(`项目“${project.name}”的文件夹不存在，是否重新选择文件夹？`, "工作目录不存在", {
        confirmButtonText: "重新选择",
        cancelButtonText: "取消",
        type: "warning",
      }).then(() => true, () => false);
      if (!reselect) return;
      const chosen = await relocationPicker.value?.chooseDirectory();
      if (!chosen) return;
      await workspaceStore.openProject(chosen, project.directory);
    }
    followFolder();
    studioRunStore.setCenterSection("chat");
    if (!wasOpen) studioRunStore.setRightCollapsed(false);
    if (router.currentRoute.value.path !== "/workspace") await router.push("/workspace");
  } catch (err) {
    ElMessage.error(axios.isAxiosError<{ message?: string }>(err)
      ? err.response?.data.message || "无法打开项目，请重试"
      : err instanceof Error ? err.message : "无法打开项目，请重试");
  } finally {
    openingLocal.value = false;
  }
}

async function createLocalFolderProject() {
  if (openingLocal.value) return;
  const wasOpen = projectOpen.value;
  const chosen = await relocationPicker.value?.chooseDirectory();
  if (!chosen || openingLocal.value) return;
  openingLocal.value = true;
  try {
    const { directory, empty } = await useWorkspaceFiles(chosen).list();
    if (empty) {
      await useWorkspaceFiles(directory).writeJson("画布1.json", {
        code2verseCanvas: true,
        nodes: [],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      }, true);
    }
    await workspaceStore.openProject(directory);
    followFolder();
    studioRunStore.setCenterSection("chat");
    if (!wasOpen) studioRunStore.setRightCollapsed(false);
    if (router.currentRoute.value.path !== "/workspace") await router.push("/workspace");
  } catch (err) {
    ElMessage.error(axios.isAxiosError<{ message?: string }>(err)
      ? err.response?.data.message || "无法打开或创建项目，请重试"
      : err instanceof Error ? err.message : "无法打开或创建项目，请重试");
  } finally {
    openingLocal.value = false;
  }
}
</script>

<style scoped lang="scss">
.studioShell {
  display: flex;
  width: 100%;
  height: 100dvh;
  overflow: hidden;
  color: var(--el-text-color-primary);
  background: var(--el-bg-color);

  .centerColumn {
    position: relative;
    flex: 1 1 0%;
    min-width: 340px;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--el-bg-color);

    .centerAgent {
      flex: 1;
      min-height: 0;
    }

    .sectionBar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      height: 48px;
      padding: 0 20px;
      border-bottom: 1px solid var(--el-border-color-lighter);
      flex-shrink: 0;

      .sectionHeading {
        font-size: 15px;
        font-weight: 600;
      }
    }

    .sectionScroll {
      flex: 1;
      min-height: 0;

      .sectionBody {
        padding: 20px 24px 40px;
      }
    }

    .assetsWrap {
      position: relative;
      flex: 1;
      min-height: 0;
      padding: 16px 24px;
      display: flex;
      flex-direction: column;
      overflow: hidden;

      :deep(.assetsPanel) {
        flex: 1;
        min-height: 0;
      }
    }
  }
}
</style>
