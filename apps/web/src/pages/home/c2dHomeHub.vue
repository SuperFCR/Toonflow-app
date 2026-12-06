<template>
  <section class="c2dHomeHub" aria-label="Code2Verse 统一项目看板">
    <div class="hubHeader">
      <div class="hubTitleGroup">
        <span class="hubBadge">Code2Verse Studio</span>
        <h3>全链路 Agentic Video 画布项目池（已统一纳管本机 `projects/` + 远端 `l20` 回流池）</h3>
      </div>
      <div class="hubActions">
        <el-tooltip content="把随包附带的示例复制成一个新的本地项目再打开（原件不受影响）。复制免费；示例里的付费动作照样先估价、再确认。" placement="bottom" :showArrow="false">
          <el-button
            size="small"
            :type="projects.length ? 'default' : 'success'"
            :class="{ sampleHighlight: !projects.length }"
            :loading="sampleOpening"
            :disabled="openingId !== ''"
            @click="openSampleProject">
            🎞️ 打开示例项目
          </el-button>
        </el-tooltip>
        <el-button
          size="small"
          type="primary"
          :disabled="!filteredProjects.length"
          :loading="openingId !== ''"
          @click="openC2dProject(filteredProjects[0]!.projectId)">
          🎬 一键进入推荐画布
        </el-button>
      </div>
    </div>
    <div v-if="!projects.length && loaded" class="sampleCallout">
      还没有任何项目。可以先「打开示例项目」看看一部真实跑完的短片：能看、调机位、返修、对比、退回。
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
          <span class="costText" :title="spendTitle(proj)">· {{ spendText(proj) }}</span>
        </div>
      </div>
    </div>
    <div v-else class="emptyHub">未找到匹配的 Code2Verse 项目</div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { ElButton, ElInput, ElMessage, ElTag, ElTooltip } from "element-plus";
import { formatSpent } from "@toonflow/node-shared/c2dCost";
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
  subscriptionCount?: number;
  unknownCount?: number;
  /** D7: same shape as graph.project.spend; older sidecars send only the totals above. */
  spend?: { knownUsd: number; unknownCount: number; subscriptionCount: number } | null;
};

const router = useRouter();
const workspaceStore = useWorkspaceStore();
const projects = ref<C2dProjectItem[]>([]);
const openingId = ref("");
const searchQuery = ref("");
const filterTab = ref<"all" | "shots" | "final">("all");
const showEphemeral = ref(false);
const loaded = ref(false);
const sampleOpening = ref(false);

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
  loaded.value = true;
}

// D7 A3: 「已花 $x.xx」 plus 「另有 N 笔未知」; 「尚无费用记录」 instead of $0.00.
function spendText(proj: C2dProjectItem) {
  return formatSpent(proj.spend ?? {
    knownUsd: proj.cashUsd ?? proj.knownUsd,
    unknownCount: proj.unknownCount ?? 0,
    subscriptionCount: proj.subscriptionCount ?? 0,
  });
}

function spendTitle(proj: C2dProjectItem) {
  const subs = proj.spend?.subscriptionCount ?? proj.subscriptionCount ?? 0;
  return subs ? `另有订阅额度 ${subs} 笔，美元费用未知（不是额外实付）` : "";
}

// D7 C6: the bundled sample is copied into a new local project (sample_<name>_<time>) and opened.
async function openSampleProject() {
  if (sampleOpening.value) return;
  sampleOpening.value = true;
  try {
    const res = await http<{ projectId: string; title?: string }>({
      method: "POST",
      url: "/api/c2d/openSample",
      data: {},
      timeout: 180000,
    });
    ElMessage.success(`已复制示例「${res.title || res.projectId}」为新项目，原件不受影响`);
    await loadProjects().catch(() => undefined);
    await openC2dProject(res.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "打开示例项目失败");
  } finally {
    sampleOpening.value = false;
  }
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

    .hubActions {
      display: flex;
      align-items: center;
      gap: 8px;

      .sampleHighlight {
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--el-color-success) 30%, transparent);
      }
    }
  }

  .sampleCallout {
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px dashed var(--el-color-success);
    font-size: 13px;
    color: var(--el-text-color-regular);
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
