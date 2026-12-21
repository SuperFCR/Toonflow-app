<template>
  <section class="finalFilmTab" aria-label="成片与剪辑">
    <template v-if="activeVideoUrl">
      <header class="filmHeader">
        <div class="filmMeta">
          <strong class="filmTitle">{{ studioRunStore.projectTitle || studioRunStore.activeProjectId || "当前项目成片" }}</strong>
          <span v-if="clipSummary" class="filmSub">{{ clipSummary }}</span>
        </div>
        <div class="filmActions">
          <el-button size="small" plain @click="openCutDesk">打开剪辑台</el-button>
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
      <div v-if="filmRange" class="rangeBar" role="status">
        <span class="rangeTag">片段</span>
        <span class="rangeText">{{ rangeText }}</span>
        <el-button size="small" text @click="filmRange = undefined">清除片段</el-button>
      </div>
      <div class="videoStage">
        <video
          ref="playerRef"
          :key="activeVideoUrl"
          class="filmPlayer"
          :src="activeVideoUrl"
          controls
          preload="metadata"
          @loadedmetadata="readDuration"
          @timeupdate="readTime(); stopAtRangeEnd()"
          @seeked="readTime(true)"
          @play="readTime(true); followRange()" />
      </div>
      <div v-if="stripItems.length && stripSec > 0" class="filmStripBox">
        <div
          class="filmStrip"
          role="slider"
          tabindex="0"
          aria-label="成片时间轴"
          :aria-valuemin="0"
          :aria-valuemax="Math.round(stripSec)"
          :aria-valuenow="Math.round(currentSec)"
          @click="seekStrip"
          @keydown="stripKey">
          <template v-for="clip in stripItems" :key="clip.callId">
            <span class="stripClip" :style="clip.style" :title="clip.label" />
            <span v-for="(style, index) in clip.speech" :key="`speech${index}`" class="stripSpeech" :style="style" title="对白保护区" />
            <span v-for="(item, index) in clip.audio" :key="`audio${index}`" class="stripAudio" :style="item.style" :title="item.title" />
            <span v-for="(style, index) in clip.joins" :key="`join${index}`" class="stripJoin" :style="style" title="跳帧拼接" />
            <span v-if="clip.freeze" class="stripFreeze" :style="clip.freeze" title="末帧定格" />
          </template>
          <span v-if="filmRange" class="stripRange" :style="spanStyle([filmRange.startSec, filmRange.endSec])" />
          <span class="stripHead" :style="{ left: percent(currentSec) }" />
        </div>
        <div class="stripLegend">
          <span class="legendItem"><span class="swatch speech" />对白保护区</span>
          <span class="legendItem"><span class="swatch audio" />静音/压混</span>
          <span class="legendItem"><span class="swatch join" />跳帧拼接</span>
          <span class="legendItem"><span class="swatch freeze" />末帧定格</span>
        </div>
      </div>
    </template>
    <div v-else class="emptyFilm">
      <icon-movie-off class="emptyIcon" :size="30" aria-hidden="true" />
      <h3 class="emptyTitle">这个项目还没有生成成片</h3>
      <p class="emptyDesc">完成视频拍摄与终剪交片后，可以在这里直接播放和检查成片。</p>
      <el-button v-if="studioRunStore.totalClipsCount > 0" size="small" plain @click="openCutDesk">打开剪辑台</el-button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { IconMovieOff } from "@tabler/icons-vue";
import { t, translate } from "@code2verse/i18n/vue";
import { c2dGet, emitC2dOpenPeerCard, type C2dPlayFilmRangeDetail } from "@code2verse/node-shared/c2dClient";
import { clipFilmMarks, type Range } from "@code2verse/node-shared/c2dCutMarks";
import { callLabel } from "@code2verse/node-shared/c2dLabels";
import { useStudioRunStore, type FilmClip } from "@/stores/studioRun";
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

const playerRef = ref<HTMLVideoElement>();
const videoSec = ref(0);
const currentSec = ref(0);

// 「▶ 本场粗剪」 on a story frame plays this project's film over the scene's seconds and pauses at its end.
const filmRange = shallowRef<{ startSec: number; endSec: number; label: string }>();
const rangeText = computed(() => {
  const range = filmRange.value;
  if (!range) return "";
  const span = t`${range.startSec.toFixed(1)}–${range.endSec.toFixed(1)} 秒`;
  return range.label ? `${range.label} · ${span}` : span;
});
let rangeFrame = 0;
// Where playback was on the previous frame: the range stops playback only when it crosses the end, so playing on
// from there (or from anywhere past the end) is not stopped again.
let lastSec = 0;

function readDuration() {
  const sec = playerRef.value?.duration ?? 0;
  videoSec.value = Number.isFinite(sec) ? sec : 0;
}

// After a seek or on play the range restarts from where playback now is.
function readTime(restart = false) {
  currentSec.value = playerRef.value?.currentTime ?? 0;
  if (restart) lastSec = currentSec.value;
}

function playFilmRange(event: Event) {
  const detail = (event as CustomEvent<C2dPlayFilmRangeDetail>).detail;
  if (!detail || detail.projectId !== currentProjectId.value) return;
  studioRunStore.setActiveTab("film");
  const video = playerRef.value;
  if (!video || !(detail.endSec > detail.startSec)) return;
  filmRange.value = { startSec: detail.startSec, endSec: detail.endSec, label: detail.label ?? "" };
  video.currentTime = lastSec = detail.startSec;
  void video.play().catch(() => {});
  // Already playing: no new play event, so follow the range from here.
  followRange();
}

/** Pause (at the range end) when playback just crossed it; true while there is still a range to follow. */
function stopAtRangeEnd() {
  const video = playerRef.value;
  const range = filmRange.value;
  if (!video || !range || video.paused) return false;
  if (lastSec < range.endSec && video.currentTime >= range.endSec) {
    video.pause();
    video.currentTime = range.endSec;
    return false;
  }
  lastSec = video.currentTime;
  return true;
}

// Frame by frame while the page is shown; timeupdate stops it too when the page is hidden (no animation frames then).
function followRange() {
  cancelAnimationFrame(rangeFrame);
  if (stopAtRangeEnd()) rangeFrame = requestAnimationFrame(followRange);
}

onMounted(() => window.addEventListener("c2dPlayFilmRange", playFilmRange));
onBeforeUnmount(() => {
  window.removeEventListener("c2dPlayFilmRange", playFilmRange);
  cancelAnimationFrame(rangeFrame);
});
watch(activeVideoUrl, () => {
  filmRange.value = undefined;
  videoSec.value = 0;
  currentSec.value = 0;
});

// The film strip: each 05 clip in film seconds with its protected speech, $0 clip edits and the playhead.
type TimedClip = FilmClip & { filmStartSec: number; filmEndSec: number };
const stripClips = computed(() => studioRunStore.filmClips.filter((clip): clip is TimedClip =>
  typeof clip.filmStartSec === "number" && typeof clip.filmEndSec === "number" && clip.filmEndSec > clip.filmStartSec));
const stripSec = computed(() => videoSec.value || Math.max(0, ...stripClips.value.map(clip => clip.filmEndSec)));

function percent(sec: number) {
  return `${(sec / stripSec.value) * 100}%`;
}

function spanStyle([start, end]: Range) {
  return { left: percent(start), width: percent(Math.max(0, end - start)) };
}

// The speech, audio, jump and freeze marks are the export take's: drawn only while the film still plays that take
// (filmTakeKept, as the cut desk does); a newer pick keeps just its clip block until the film is exported again.
const stripItems = computed(() => stripClips.value.map(clip => {
  const marks = clip.filmTakeKept ? clipFilmMarks(clip) : null;
  return {
    callId: clip.callId,
    label: callLabel(clip.callId, studioRunStore.projectCallOrder),
    style: spanStyle([clip.filmStartSec, clip.filmEndSec]),
    speech: marks?.speech.map(spanStyle) ?? [],
    audio: marks?.audio.map(item => ({
      style: spanStyle(item.range),
      title: item.mute ? translate("静音") : typeof item.gainDb === "number" ? t`压混 ${item.gainDb} dB` : translate("压混"),
    })) ?? [],
    joins: marks?.joins.map(sec => ({ left: percent(sec) })) ?? [],
    freeze: marks?.freeze ? spanStyle(marks.freeze) : null,
  };
}));

function seekTo(sec: number) {
  const video = playerRef.value;
  if (video) video.currentTime = Math.min(Math.max(0, sec), stripSec.value);
}

function seekStrip(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  if (rect.width) seekTo(((event.clientX - rect.left) / rect.width) * stripSec.value);
}

function stripKey(event: KeyboardEvent) {
  const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
  if (!step) return;
  event.preventDefault();
  seekTo(currentSec.value + step);
}

// The 05 cut card on the story canvas opens the whole desk for an empty callId.
function openCutDesk() {
  if (currentProjectId.value) emitC2dOpenPeerCard("cutPanel", { projectId: currentProjectId.value, callId: "" });
}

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

  .rangeBar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 16px;
    border-bottom: 1px solid var(--el-border-color-lighter);
    flex-shrink: 0;
    font-size: 12px;

    .rangeTag {
      padding: 1px 8px;
      border-radius: 6px;
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
      font-weight: 600;
    }

    .rangeText {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--el-text-color-regular);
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

  .filmStripBox {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 16px 12px;
    border-top: 1px solid var(--el-border-color-lighter);
    flex-shrink: 0;

    .filmStrip {
      position: relative;
      height: 28px;
      border-radius: 6px;
      overflow: hidden;
      background: var(--el-fill-color-darker);
      cursor: pointer;

      &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 2px;
      }

      > span {
        position: absolute;
        top: 0;
        bottom: 0;
      }

      .stripClip {
        background: var(--el-fill-color-light);
        box-shadow: inset 2px 0 0 var(--el-border-color-darker);
      }

      .stripSpeech {
        background: color-mix(in srgb, #22c55e 32%, transparent);
      }

      .stripAudio {
        top: 50%;
        background: repeating-linear-gradient(-45deg, #f59e0b 0 2px, transparent 2px 5px);
      }

      .stripJoin {
        width: 2px;
        margin-left: -1px;
        background: #ef4444;
      }

      .stripFreeze {
        bottom: 50%;
        background: color-mix(in srgb, #8b5cf6 55%, transparent);
      }

      .stripRange {
        box-sizing: border-box;
        border: 2px solid var(--el-color-primary);
        border-radius: 4px;
        pointer-events: none;
      }

      .stripHead {
        width: 2px;
        margin-left: -1px;
        background: var(--el-text-color-primary);
        pointer-events: none;
      }
    }

    .stripLegend {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 14px;
      font-size: 11px;
      color: var(--el-text-color-secondary);

      .legendItem {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }

      .swatch {
        width: 14px;
        height: 10px;
        border-radius: 2px;

        &.speech {
          background: color-mix(in srgb, #22c55e 32%, transparent);
        }

        &.audio {
          background: repeating-linear-gradient(-45deg, #f59e0b 0 2px, transparent 2px 5px);
        }

        &.join {
          width: 2px;
          background: #ef4444;
        }

        &.freeze {
          background: color-mix(in srgb, #8b5cf6 55%, transparent);
        }
      }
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
