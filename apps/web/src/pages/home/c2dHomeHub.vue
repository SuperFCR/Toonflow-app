<template>
  <section class="c2dHomeHub" aria-label="Code2Verse 统一项目看板">
    <div class="hubHeader">
      <div class="hubTitleGroup">
        <span class="hubBadge">Code2Verse Studio</span>
        <h3>全链路 Agentic Video 画布项目池（已统一纳管本机 `projects/` + 远端 `l20` 回流池）</h3>
      </div>
      <el-button
        size="small"
        type="primary"
        :disabled="!filteredProjects.length"
        :loading="openingId !== ''"
        @click="openC2dProject(filteredProjects[0]!.projectId)">
        🎬 一键进入推荐画布
      </el-button>
    </div>

    <div class="hubToolbar">
      <el-input
        v-model="searchQuery"
        size="small"
        placeholder="搜索剧目名称或项目 ID..."
        clearable
        class="searchBox" />
      <div class="filterTabs" role="tablist" aria-label="项目筛选">
        <button
          type="button"
          class="filterPill"
          :class="{ active: filterTab === 'all' }"
          @click="filterTab = 'all'">
          全部 ({{ baseProjects.length }})
        </button>
        <button
          type="button"
          class="filterPill"
          :class="{ active: filterTab === 'shots' }"
          @click="filterTab = 'shots'">
          🎞️ 含分镜
        </button>
        <button
          type="button"
          class="filterPill"
          :class="{ active: filterTab === 'final' }"
          @click="filterTab = 'final'">
          🎬 含成片
        </button>
        <button
          v-if="ephemeralCount > 0"
          type="button"
          class="filterPill"
          :class="{ active: showEphemeral }"
          @click="showEphemeral = !showEphemeral">
          ⚡ 临时沙盒 ({{ ephemeralCount }})
        </button>
      </div>
    </div>

    <div v-if="filteredProjects.length" class="hubGrid">
      <div
        v-for="proj in filteredProjects"
        :key="proj.projectId"
        class="hubCard"
        :data-project-id="proj.projectId"
        @click="openC2dProject(proj.projectId)">
        <div class="cardTop">
          <strong class="cardTitle">{{ proj.title }}</strong>
          <el-tag size="small" :type="proj.sourceBadge === 'merged' ? 'success' : (proj.sourceBadge === 'l20-synced' ? 'warning' : 'info')">
            {{ proj.sourceBadge }}
          </el-tag>
        </div>
        <div class="cardId">{{ proj.projectId }}</div>
        <div class="cardMeta">
          <span>{{ proj.shotsCount }} 镜</span>
          <span v-if="proj.callsTotal > 0">· {{ proj.callsReady }}/{{ proj.callsTotal }} 视频段</span>
          <span v-if="proj.hasFinalMp4" class="finalReady">· ✅ 成片 MP4</span>
          <span class="costText">· 现金 ${{ (proj.cashUsd ?? proj.knownUsd).toFixed(2) }} · 订阅等效 ${{ (proj.subscriptionEquivalentUsd ?? 0).toFixed(2) }}</span>
        </div>
      </div>
    </div>
    <div v-else class="emptyHub">未找到匹配的 Code2Verse 项目</div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { ElButton, ElInput, ElMessage, ElTag } from "element-plus";
import http from "@/lib/http";
import { useWorkspaceStore } from "@/stores/workspace";

type C2dProjectItem = {
  projectId: string;
  title: string;
  sourceBadge: string;
  isEphemeral?: boolean;
  shotsCount: number;
  callsTotal: number;
  callsReady: number;
  hasFinalMp4: boolean;
  knownUsd: number;
  cashUsd?: number;
  subscriptionEquivalentUsd?: number;
};

const router = useRouter();
const workspaceStore = useWorkspaceStore();
const projects = ref<C2dProjectItem[]>([]);
const openingId = ref("");
const searchQuery = ref("");
const filterTab = ref<"all" | "shots" | "final">("all");
const showEphemeral = ref(false);

const ephemeralCount = computed(() => projects.value.filter(p => p.isEphemeral).length);
const baseProjects = computed(() => (showEphemeral.value ? projects.value : projects.value.filter(p => !p.isEphemeral)));
const filteredProjects = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return baseProjects.value.filter(p => {
    if (filterTab.value === "shots" && p.shotsCount <= 0) return false;
    if (filterTab.value === "final" && !p.hasFinalMp4) return false;
    if (q && !p.title.toLowerCase().includes(q) && !p.projectId.toLowerCase().includes(q)) return false;
    return true;
  });
});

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
      data: { projectId, fallback: true },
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
  padding: 18px 20px;
  border-radius: 14px;
  border: 1px solid var(--el-border-color-light);
  background: var(--el-bg-color-overlay);
  display: flex;
  flex-direction: column;
  gap: 14px;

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

  .hubToolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;

    .searchBox {
      width: 260px;
    }

    .filterTabs {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;

      .filterPill {
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--el-border-color);
        background: var(--el-fill-color-blank);
        color: var(--el-text-color-regular);
        font-size: 12px;
        cursor: pointer;

        &.active {
          border-color: var(--el-color-primary);
          background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
          color: var(--el-color-primary);
          font-weight: 600;
        }
      }
    }
  }

  .hubGrid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 10px;

    .hubCard {
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid var(--el-border-color-lighter);
      background: var(--el-fill-color-lighter);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 5px;
      transition: border-color 0.15s ease, transform 0.12s ease;

      &:hover {
        border-color: var(--el-color-primary);
        transform: translateY(-1px);
      }

      .cardTop {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        font-size: 13px;

        .cardTitle {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }

      .cardId {
        font-size: 11px;
        font-family: monospace;
        color: var(--el-text-color-secondary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .cardMeta {
        font-size: 11px;
        color: var(--el-text-color-secondary);
        display: flex;
        flex-wrap: wrap;
        gap: 4px;

        .finalReady {
          color: var(--el-color-success);
          font-weight: 600;
        }

        .costText {
          color: var(--el-color-warning);
        }
      }
    }
  }

  .emptyHub {
    padding: 24px;
    text-align: center;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }
}
</style>
