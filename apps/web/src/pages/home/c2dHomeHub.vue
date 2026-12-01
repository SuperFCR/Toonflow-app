<template>
  <section v-if="projects.length" class="c2dHomeHub" aria-label="Code2Verse 统一项目看板">
    <div class="hubHeader">
      <div class="hubTitleGroup">
        <span class="hubBadge">Code2Verse Studio</span>
        <h3>全链路 Agentic Video 画布项目池（已统一纳管本机 `projects/` + 远端 `l20` 回流池）</h3>
      </div>
      <el-button size="small" type="primary" :loading="openingId !== ''" @click="openC2dProject(projects[0]!.projectId)">
        🎬 一键进入最新画布
      </el-button>
    </div>
    <div class="hubGrid">
      <div v-for="proj in projects.slice(0, 8)" :key="proj.projectId" class="hubCard" @click="openC2dProject(proj.projectId)">
        <div class="cardTop">
          <strong>{{ proj.title }}</strong>
          <el-tag size="small" :type="proj.sourceBadge === 'merged' ? 'success' : (proj.sourceBadge === 'l20-synced' ? 'warning' : 'info')">
            {{ proj.sourceBadge }}
          </el-tag>
        </div>
        <div class="cardMeta">
          <span>{{ proj.shotsCount }} 镜</span>
          <span v-if="proj.callsTotal > 0">· {{ proj.callsReady }}/{{ proj.callsTotal }} 视频段</span>
          <span v-if="proj.hasFinalMp4" class="finalReady">· ✅ 含成片 MP4</span>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { ElButton, ElMessage, ElTag } from "element-plus";
import http from "@/lib/http";
import { useWorkspaceStore } from "@/stores/workspace";

type C2dProjectItem = {
  projectId: string;
  title: string;
  sourceBadge: string;
  shotsCount: number;
  callsTotal: number;
  callsReady: number;
  hasFinalMp4: boolean;
};

const router = useRouter();
const workspaceStore = useWorkspaceStore();
const projects = ref<C2dProjectItem[]>([]);
const openingId = ref("");

async function loadProjects() {
  const res = await http<{ projects: C2dProjectItem[] }>({
    method: "GET",
    url: "/api/c2d/projects",
  });
  projects.value = res.projects || [];
}

async function openC2dProject(projectId: string) {
  if (!projectId || openingId.value) return;
  openingId.value = projectId;
  try {
    const synced = await http<{ workspaceDirectory: string }>({
      method: "POST",
      url: "/api/c2d/syncCanvas",
      data: { projectId },
    });
    await workspaceStore.openProject(synced.workspaceDirectory);
    await router.push("/workspace");
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "打开项目画布失败");
  } finally {
    openingId.value = "";
  }
}

onMounted(() => {
  void loadProjects().catch(() => undefined);
});
</script>

<style lang="scss" scoped>
.c2dHomeHub {
  margin-bottom: 20px;
  padding: 16px 18px;
  border-radius: 14px;
  border: 1px solid var(--el-border-color-light);
  background: var(--el-bg-color-overlay);
  display: flex;
  flex-direction: column;
  gap: 12px;

  .hubHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;

    .hubTitleGroup {
      display: flex;
      align-items: center;
      gap: 10px;

      .hubBadge {
        padding: 3px 8px;
        border-radius: 6px;
        background: linear-gradient(135deg, #0ea5e9, #6366f1);
        color: #fff;
        font-size: 12px;
        font-weight: 700;
      }

      h3 {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
      }
    }
  }

  .hubGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 10px;

    .hubCard {
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--el-border-color-lighter);
      background: var(--el-fill-color-lighter);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: border-color 0.15s ease;

      &:hover {
        border-color: var(--el-color-primary);
      }

      .cardTop {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        font-size: 13px;
      }

      .cardMeta {
        font-size: 11px;
        color: var(--el-text-color-secondary);

        .finalReady {
          color: var(--el-color-success);
          font-weight: 600;
        }
      }
    }
  }
}
</style>
