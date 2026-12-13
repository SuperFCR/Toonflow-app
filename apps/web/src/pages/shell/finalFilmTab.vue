<template>
  <section class="finalFilmTab" aria-label="成片播放">
    <template v-if="activeVideoUrl">
      <header class="filmHeader">
        <div class="filmMeta">
          <strong class="filmTitle">{{ studioRunStore.projectTitle || studioRunStore.activeProjectId || "当前项目成片" }}</strong>
          <span v-if="clipSummary" class="filmSub">{{ clipSummary }}</span>
        </div>
        <div class="filmActions">
          <el-button
            v-if="studioRunStore.cleanMp4Url && studioRunStore.finalMp4Url"
            size="small"
            :type="useCleanVersion ? 'primary' : 'default'"
            plain
            @click="useCleanVersion = !useCleanVersion">
            {{ useCleanVersion ? "切换到配乐成片" : "无配乐对照版" }}
          </el-button>
          <a class="downloadLink" :href="activeVideoUrl" download>下载成片</a>
        </div>
      </header>
      <div class="videoStage">
        <video
          :key="activeVideoUrl"
          class="filmPlayer"
          :src="activeVideoUrl"
          controls
          preload="metadata" />
      </div>
    </template>
    <div v-else class="emptyFilm">
      <icon-movie-off class="emptyIcon" :size="30" aria-hidden="true" />
      <h3 class="emptyTitle">这个项目还没有生成成片</h3>
      <p class="emptyDesc">完成视频拍摄与终剪交片后，可以在这里直接播放和检查成片。</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { IconMovieOff } from "@tabler/icons-vue";
import { c2dGet } from "@code2verse/node-shared/c2dClient";
import { useStudioRunStore } from "@/stores/studioRun";
import { useWorkspaceStore } from "@/stores/workspace";

const studioRunStore = useStudioRunStore();
const workspaceStore = useWorkspaceStore();
const useCleanVersion = ref(false);

const currentProjectId = computed(() => {
  if (studioRunStore.activeProjectId) return studioRunStore.activeProjectId;
  const dir = workspaceStore.project?.directory || "";
  return dir.split(/[\\/]/).filter(Boolean).at(-1) || "";
});

const activeVideoUrl = computed(() => {
  if (useCleanVersion.value && studioRunStore.cleanMp4Url) return studioRunStore.cleanMp4Url;
  return studioRunStore.finalMp4Url;
});

const clipSummary = computed(() => {
  const parts: string[] = [];
  if (studioRunStore.totalClipsCount > 0) {
    parts.push(`已选 ${studioRunStore.readyClipsCount}/${studioRunStore.totalClipsCount} 段`);
  }
  if (typeof studioRunStore.totalTimelineSec === "number" && studioRunStore.totalTimelineSec > 0) {
    parts.push(`约 ${studioRunStore.totalTimelineSec.toFixed(1)} 秒`);
  }
  return parts.join(" · ");
});

watch(currentProjectId, async (pid) => {
  useCleanVersion.value = false;
  if (!pid || studioRunStore.loadedFilmFor === pid) return;
  try {
    const summary = await c2dGet<{ delivery?: { filmUrl?: string | null } | null }>("runSummary", { projectId: pid });
    studioRunStore.applyFallbackFilmUrl(pid, summary.delivery?.filmUrl ?? null);
  } catch {
    // Stage bar sync will populate when ready.
  }
}, { immediate: true });
</script>

<style scoped lang="scss">
.finalFilmTab {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--el-bg-color);

  .filmHeader {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    flex-shrink: 0;

    .filmMeta {
      display: flex;
      align-items: baseline;
      gap: 10px;
      min-width: 0;

      .filmTitle {
        font-size: 14px;
        font-weight: 600;
        color: var(--el-text-color-primary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .filmSub {
        font-size: 12px;
        color: var(--el-text-color-secondary);
        white-space: nowrap;
      }
    }

    .filmActions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;

      .downloadLink {
        font-size: 12px;
        color: var(--el-color-primary);
        text-decoration: none;

        &:hover {
          text-decoration: underline;
        }
      }
    }
  }

  .videoStage {
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: #0b1120;

    .filmPlayer {
      max-width: 100%;
      max-height: 100%;
      width: 100%;
      border-radius: 10px;
      background: #000;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
    }
  }

  .emptyFilm {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 24px;
    text-align: center;

    .emptyIcon {
      color: var(--el-text-color-secondary);
    }

    .emptyTitle {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--el-text-color-primary);
    }

    .emptyDesc {
      margin: 0;
      max-width: 340px;
      font-size: 13px;
      line-height: 1.65;
      color: var(--el-text-color-secondary);
    }
  }
}
</style>
