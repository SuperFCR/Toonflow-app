<template>
  <div class="studioShell" :inert="openingLocal || workspaceStore.projectLoadingVisible">
    <leftNav
      ref="leftNavRef"
      :projectOpen="projectOpen"
      @openSettings="settingsVisible = true"
      @openSettingsPanel="openSettingsPanel"
      @openDeviceLink="mobileConnectVisible = true" />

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

      <template v-else-if="studioRunStore.centerSection === 'assets' && currentUser?.role !== 'user'">
        <header class="sectionBar">
          <strong class="sectionHeading">素材库</strong>
          <el-button v-if="projectOpen" size="small" @click="studioRunStore.setCenterSection('chat')">返回当前项目对话</el-button>
        </header>
        <div class="assetsWrap">
          <assetsPage :active="true" />
        </div>
      </template>

      <template v-else-if="projectOpen">
        <runRecordCard />
        <agent
          :modelValue="true"
          :closable="false"
          class="centerAgent" />
      </template>

      <newProjectChat
        v-else
        @opened="handleNewProjectOpened" />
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

    <settings ref="settingsDialog" v-model="settingsVisible" />
    <modelInstallDialog ref="modelInstaller" />
    <mobileConnect v-if="!publicWeb" v-model="mobileConnectVisible" />
    <workspacePicker ref="relocationPicker" hideTrigger />
    <centerRunLauncher :projectOpen="projectOpen" />
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, provide, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import axios from "axios";
import { ElMessage, ElMessageBox } from "element-plus";
import agent from "@/components/agent/index.vue";
import modelLoginGuide from "@/components/modelLoginGuide.vue";
import settings from "@/components/settings/index.vue";
import modelInstallDialog from "@/components/settings/panels/pluginMarket/modelInstallDialog.vue";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import workspacePicker from "@/pages/home/workspacePicker.vue";
import projectsPage from "@/pages/home/pages/projects/index.vue";
import assetsPage from "@/pages/home/pages/assets/index.vue";
import workspaceView from "@/pages/workspace/index.vue";
import { currentUser, publicWeb } from "@/stores/multiTenant";
import { multiTenantEnabled, toonflowAccountToken } from "@/stores/settings";
import { useStudioRunStore } from "@/stores/studioRun";
import { useWorkspaceStore, type Project } from "@/stores/workspace";
import artifactPane from "./artifactPane.vue";
import centerRunLauncher from "./centerRunLauncher.vue";
import leftNav from "./leftNav.vue";
import newProjectChat from "./newProjectChat.vue";
import runRecordCard from "./runRecordCard.vue";

const mobileConnect = defineAsyncComponent(() => import("@/components/mobileConnect.vue"));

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
const mobileConnectVisible = ref(false);
const openingLocal = ref(false);

const projectOpen = computed(() => route.path === "/workspace" && Boolean(workspaceStore.project));

watch(() => currentUser.value?.role, role => {
  if (role === "user" && studioRunStore.centerSection === "assets") {
    studioRunStore.setCenterSection("chat");
  }
});

watch(projectOpen, open => {
  if (!open) workspaceStore.projectLoading = false;
});

function openSettingsPanel(panelId: string) {
  settingsVisible.value = true;
  settingsDialog.value?.openPanel(panelId);
}

provide("openSettingsPanel", openSettingsPanel);
provide("openModelInstaller", (id: string) => modelInstaller.value?.open(id));
provide("modelLoginGuide", computed(() => (!multiTenantEnabled.value && !toonflowAccountToken.value ? modelLoginGuide : undefined)));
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
    studioRunStore.setCenterSection("chat");
    studioRunStore.setRightCollapsed(false);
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
  const chosen = await relocationPicker.value?.chooseDirectory();
  if (!chosen || openingLocal.value) return;
  openingLocal.value = true;
  try {
    const { directory, empty } = await useWorkspaceFiles(chosen).list();
    if (empty) {
      await useWorkspaceFiles(directory).writeJson("画布1.json", {
        toonflowCanvas: true,
        nodes: [],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
      }, true);
    }
    await workspaceStore.openProject(directory);
    studioRunStore.setCenterSection("chat");
    studioRunStore.setRightCollapsed(false);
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
      height: 46px;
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
