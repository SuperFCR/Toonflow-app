<template>
  <section class="finalFilmTab" aria-label="成片与剪辑">
    <transition name="uiRise" mode="out-in">
      <div v-if="activeVideoUrl" class="film">
        <header class="filmHeader">
          <div class="filmMeta">
            <strong class="filmTitle">{{ studioRunStore.projectTitle || studioRunStore.activeProjectId || "当前项目成片" }}</strong>
            <span v-for="fact in filmFacts" :key="fact" class="filmFact">{{ fact }}</span>
          </div>
          <div class="filmActions">
            <el-button size="small" round @click="openCutDesk">打开剪辑台</el-button>
            <el-button
              v-if="studioRunStore.cleanMp4Url && studioRunStore.finalMp4Url"
              size="small"
              round
              :type="useCleanVersion ? 'primary' : 'default'"
              plain
              @click="useCleanVersion = !useCleanVersion">
              <transition name="uiSwap" mode="out-in">
                <span :key="String(useCleanVersion)">{{ useCleanVersion ? "切换到配乐成片" : "无配乐对照版" }}</span>
              </transition>
            </el-button>
            <el-button class="uiInkButton" size="small" tag="a" :href="activeVideoUrl" download>下载成片</el-button>
          </div>
        </header>
        <uiFold :open="!!filmRange">
          <div class="rangeBar" role="status">
            <span class="rangeTag">片段</span>
            <span class="rangeText">{{ rangeText }}</span>
            <el-button size="small" text round @click="filmRange = undefined">清除片段</el-button>
          </div>
        </uiFold>
        <div class="filmBody" :style="{ '--filmRatio': videoRatio }">
          <transition name="uiSwap" mode="out-in">
            <video
              ref="playerRef"
              :key="activeVideoUrl"
              class="filmPlayer"
              :src="activeVideoUrl"
              controls
              preload="metadata"
              @loadedmetadata="readVideo"
              @timeupdate="readTime(); stopAtRangeEnd()"
              @seeked="readTime(true)"
              @play="readTime(true); followPlayback()"
              @pause="followPlayback" />
          </transition>
          <transition name="uiRise">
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
                @pointermove="hoverStrip"
                @pointerleave="hover = undefined"
                @keydown="stripKey">
                <template v-for="clip in stripItems" :key="clip.callId">
                  <span class="stripClip" :class="{ current: clip.callId === currentClip, hovered: clip.callId === hover?.callId }" :style="spanStyle(clip.range)" />
                  <span v-for="(mark, index) in clip.marks" :key="index" class="mark" :class="mark.kind" :style="spanStyle(mark.range)" />
                </template>
                <transition name="uiRise">
                  <span v-if="filmRange" class="stripRange" :style="spanStyle([filmRange.startSec, filmRange.endSec])" />
                </transition>
                <span ref="headRef" class="stripHead" :class="{ playing }" />
                <transition name="uiRise">
                  <span v-if="hover" class="stripHover" :style="{ left: hover.at }">
                    <span class="stripTip" :style="{ translate: `-${hover.at}` }"><time>{{ hover.time }}</time>{{ hover.label }}</span>
                  </span>
                </transition>
              </div>
              <div class="stripFoot">
                <span class="stripTime">{{ clock(currentSec) }} <span>/ {{ clock(stripSec) }}</span></span>
                <transition-group name="uiRise">
                  <span v-for="kind in legend" :key="kind" class="legendItem"><span class="mark" :class="kind" />{{ markNames[kind] }}</span>
                </transition-group>
              </div>
            </div>
          </transition>
        </div>
      </div>
      <div v-else class="emptyFilm">
        <span class="emptyIcon"><icon-movie-off :size="20" stroke="1.75" aria-hidden="true" /></span>
        <h3 class="emptyTitle">这个项目还没有生成成片</h3>
        <p class="emptyDesc">完成视频拍摄与终剪交片后，可以在这里直接播放和检查成片。</p>
        <el-button v-if="studioRunStore.totalClipsCount > 0" size="small" round @click="openCutDesk">打开剪辑台</el-button>
      </div>
    </transition>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchPostEffect } from "vue";
import { IconMovieOff } from "@tabler/icons-vue";
import { t, translate } from "@code2verse/i18n/vue";
import { c2dGet, emitC2dOpenPeerCard, type C2dPlayFilmRangeDetail } from "@code2verse/node-shared/c2dClient";
import { clipFilmMarks, type Range } from "@code2verse/node-shared/c2dCutMarks";
import { callLabel } from "@code2verse/node-shared/c2dLabels";
import uiFold from "@code2verse/node-shared/uiFold";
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

const filmFacts = computed(() => {
  const parts: string[] = [];
  if (studioRunStore.totalClipsCount > 0) {
    parts.push(`已选 ${studioRunStore.readyClipsCount}/${studioRunStore.totalClipsCount} 段`);
  }
  if (typeof studioRunStore.totalTimelineSec === "number" && studioRunStore.totalTimelineSec > 0) {
    parts.push(`约 ${studioRunStore.totalTimelineSec.toFixed(1)} 秒`);
  }
  return parts;
});

const playerRef = ref<HTMLVideoElement>();
const headRef = ref<HTMLElement>();
const videoSec = ref(0);
const videoRatio = ref(16 / 9);
const currentSec = ref(0);
const playing = ref(false);

// 「▶ 本场粗剪」 on a story frame plays this project's film over the scene's seconds and pauses at its end.
const filmRange = shallowRef<{ startSec: number; endSec: number; label: string }>();
const rangeText = computed(() => {
  const range = filmRange.value;
  if (!range) return "";
  const span = t`${range.startSec.toFixed(1)}–${range.endSec.toFixed(1)} 秒`;
  return range.label ? `${range.label} · ${span}` : span;
});
let playFrame = 0;
// Where playback was on the previous frame: the range stops playback only when it crosses the end, so playing on
// from there (or from anywhere past the end) is not stopped again.
let lastSec = 0;

function readVideo() {
  const { duration = 0, videoWidth = 0, videoHeight = 0 } = playerRef.value ?? {};
  videoSec.value = Number.isFinite(duration) ? duration : 0;
  if (videoWidth && videoHeight) videoRatio.value = videoWidth / videoHeight;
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
  followPlayback();
}

/** Pause (at the range end) when playback just crossed it. */
function stopAtRangeEnd() {
  const video = playerRef.value;
  const range = filmRange.value;
  if (!video || !range || video.paused) return;
  if (lastSec < range.endSec && video.currentTime >= range.endSec) {
    video.pause();
    video.currentTime = range.endSec;
    return;
  }
  lastSec = video.currentTime;
}

// Frame by frame while the page is shown, so the playhead glides; timeupdate stops at the range end too when the page
// is hidden (no animation frames then).
function followPlayback() {
  cancelAnimationFrame(playFrame);
  const video = playerRef.value;
  playing.value = Boolean(video && !video.paused);
  if (!video || video.paused) return;
  stopAtRangeEnd();
  placeHead(video.currentTime);
  playFrame = requestAnimationFrame(followPlayback);
}

function placeHead(sec: number) {
  if (headRef.value && stripSec.value > 0) headRef.value.style.transform = `translateX(${percent(sec)})`;
}

onMounted(() => window.addEventListener("c2dPlayFilmRange", playFilmRange));
onBeforeUnmount(() => {
  window.removeEventListener("c2dPlayFilmRange", playFilmRange);
  cancelAnimationFrame(playFrame);
});
watch(activeVideoUrl, () => {
  filmRange.value = undefined;
  videoSec.value = 0;
  currentSec.value = 0;
  playing.value = false;
});

// The film strip: each 05 clip in film seconds with its protected speech, $0 clip edits and the playhead.
type MarkKind = "speech" | "audio" | "join" | "freeze";
type StripMark = { kind: MarkKind; range: Range; title: string };
const markNames = computed<Record<MarkKind, string>>(() => ({
  speech: translate("对白保护区"),
  audio: translate("静音/压混"),
  join: translate("跳帧拼接"),
  freeze: translate("末帧定格"),
}));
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
  const drawn: StripMark[] = [
    ...(marks?.speech ?? []).map(range => ({ kind: "speech" as const, range, title: markNames.value.speech })),
    ...(marks?.audio ?? []).map(({ range, mute, gainDb }) => ({
      kind: "audio" as const,
      range,
      title: mute ? translate("静音") : typeof gainDb === "number" ? t`压混 ${gainDb} dB` : translate("压混"),
    })),
    ...(marks?.joins ?? []).map(sec => ({ kind: "join" as const, range: [sec, sec] as Range, title: markNames.value.join })),
    ...(marks?.freeze ? [{ kind: "freeze" as const, range: marks.freeze, title: markNames.value.freeze }] : []),
  ];
  return {
    callId: clip.callId,
    label: callLabel(clip.callId, studioRunStore.projectCallOrder),
    range: [clip.filmStartSec, clip.filmEndSec] as Range,
    marks: drawn,
  };
}));
const legend = computed(() => {
  const drawn = new Set(stripItems.value.flatMap(clip => clip.marks.map(mark => mark.kind)));
  return (Object.keys(markNames.value) as MarkKind[]).filter(kind => drawn.has(kind));
});
const currentClip = computed(() => clipAt(currentSec.value)?.callId);

function clipAt(sec: number) {
  return stripItems.value.find(({ range }) => sec >= range[0] && sec < range[1]);
}

/** 「1:04.2」 */
function clock(sec: number) {
  const tenths = Math.round(sec * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, "0")}`;
}

watchPostEffect(() => placeHead(currentSec.value));

// Under the pointer: the time, the clip and its marks there (a jump counts within a few pixels).
const hover = shallowRef<{ at: string; time: string; label: string; callId?: string }>();
function hoverStrip(event: PointerEvent) {
  const { left, width } = (event.currentTarget as HTMLElement).getBoundingClientRect();
  if (!width) return;
  const sec = Math.min(Math.max(0, (event.clientX - left) / width), 1) * stripSec.value;
  const near = (4 / width) * stripSec.value;
  const clip = clipAt(sec);
  const marks = clip?.marks.filter(({ kind, range }) => sec >= range[0] - (kind === "join" ? near : 0) && sec <= range[1] + (kind === "join" ? near : 0)) ?? [];
  hover.value = {
    at: percent(sec),
    time: clock(sec),
    label: [clip?.label, ...new Set(marks.map(mark => mark.title))].filter(Boolean).join(" · "),
    callId: clip?.callId,
  };
}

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
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--uiPage);

  .film {
    display: flex;
    flex-direction: column;
    height: 100%;
    padding: 12px 16px 16px;
  }

  .el-button {
    --el-button-size: 28px;

    margin: 0;
  }

  .filmHeader {
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding-bottom: 12px;

    .filmMeta {
      display: flex;
      flex: 1 1 200px;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 12px;
      min-width: 0;
      line-height: 20px;

      .filmTitle {
        min-width: 0;
        overflow: hidden;
        font-size: 14px;
        font-weight: 600;
        color: var(--uiInk);
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .filmFact {
        font: 12px/20px var(--uiMono);
        font-variant-numeric: tabular-nums;
        color: var(--uiMuted);
        white-space: nowrap;
      }
    }

    .filmActions {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;

      .uiInkButton { text-decoration: none; }
    }
  }

  .rangeBar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
    padding: 2px 4px 2px 12px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--uiLive) 9%, transparent);
    font-size: 12px;

    .rangeTag {
      flex: none;
      font-weight: 550;
      color: var(--uiLive);
    }

    .rangeText {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-variant-numeric: tabular-nums;
      color: var(--el-text-color-regular);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  // 播放器按片子的真实比例取最大尺寸，时间轴与它同宽，底部留出时间轴和图例的高度。
  .filmBody {
    --filmWidth: clamp(160px, calc((100cqh - 104px) * var(--filmRatio)), 100cqw);

    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    min-height: 0;
    container-type: size;

    .filmPlayer {
      flex: none;
      width: var(--filmWidth);
      aspect-ratio: var(--filmRatio);
      border-radius: var(--uiRadiusCard);
      background: #000;
      box-shadow: 0 0 0 1px var(--uiLine), var(--uiShadow);
    }
  }

  .filmStripBox {
    flex: none;
    width: max(var(--filmWidth), min(100cqw, 560px));

    .mark {
      --markTone: var(--uiOk);

      border-radius: var(--uiRadiusPill);
      background: var(--markTone);

      &.audio { --markTone: var(--uiWarn); }
      &.join { --markTone: var(--uiBad); }
      &.freeze {
        border-radius: calc(var(--ui-radius) * 0.75);
        background: repeating-linear-gradient(-45deg, var(--uiMuted) 0 1.5px, transparent 1.5px 5px);
      }
    }

    .filmStrip {
      position: relative;
      height: 40px;
      border-radius: var(--ui-radius);
      cursor: pointer;

      &:focus-visible {
        outline: 2px solid var(--uiLive);
        outline-offset: 3px;
      }

      > span {
        position: absolute;
        inset-block: 0;
      }

      // 相邻片段靠透明边框留出细缝，不再画分隔线。
      .stripClip {
        box-sizing: border-box;
        border: solid transparent;
        border-width: 0 1px;
        border-radius: var(--ui-radius);
        background: color-mix(in srgb, var(--uiLive) 26%, var(--uiShell)) padding-box;
        transition: background-color var(--uiBase);

        &.hovered { background-color: color-mix(in srgb, var(--uiLive) 40%, var(--uiShell)); transition-duration: var(--uiFast); }
        &.current { background-color: color-mix(in srgb, var(--uiLive) 58%, var(--uiShell)); }
      }

      // 压混在上沿，对白在下沿，两者重叠时也分得清。
      > .mark {
        &.speech { inset-block: auto 7px; height: 4px; }
        &.audio { inset-block: 7px auto; height: 4px; }
        &.join { min-width: 2px; margin-left: -1px; }
        &.freeze { opacity: 0.55; }
      }

      .stripRange {
        box-sizing: border-box;
        border: 1.5px solid var(--uiLive);
        border-radius: var(--ui-radius);
        background: color-mix(in srgb, var(--uiLive) 14%, transparent);
        pointer-events: none;
      }

      // 与时间轴同宽的透明层，线画在它的起点：translateX 的百分比正好是片长的比例。
      .stripHead {
        inset-inline: 0;
        pointer-events: none;
        transition: transform var(--uiBase) var(--uiEase);

        &.playing { transition: none; }

        &::before {
          content: "";
          position: absolute;
          inset-block: -4px;
          left: -1px;
          width: 2px;
          border-radius: 999px;
          background: var(--uiInk);
          box-shadow: 0 0 0 1.5px var(--uiPage);
        }
      }

      .stripHover {
        width: 1px;
        background: var(--uiLineStrong);
        pointer-events: none;

        .stripTip {
          position: absolute;
          bottom: calc(100% + 8px);
          left: 0;
          display: flex;
          gap: 8px;
          padding: 4px 9px;
          border: 1px solid var(--uiLine);
          border-radius: var(--ui-radius);
          background: var(--uiCard);
          box-shadow: var(--uiShadowFloat);
          font-size: 12px;
          line-height: 18px;
          color: var(--uiMuted);
          white-space: nowrap;

          time { font-family: var(--uiMono); font-variant-numeric: tabular-nums; color: var(--uiInk); }
        }
      }
    }

    .stripFoot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 2px 14px;
      padding-top: 8px;
      font-size: 12px;
      line-height: 18px;
      color: var(--uiMuted);

      .stripTime {
        margin-inline-end: auto;
        font-family: var(--uiMono);
        font-variant-numeric: tabular-nums;
        color: var(--uiInk);

        span { color: var(--uiMuted); }
      }

      .legendItem {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .mark {
        width: 14px;
        height: 4px;

        &.join { width: 2px; height: 12px; }
        &.freeze { height: 10px; border-radius: 2px; }
      }
    }
  }

  .emptyFilm {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 100%;
    padding: 24px;
    text-align: center;

    .emptyIcon {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      margin-bottom: 6px;
      border: 1px solid var(--uiLine);
      border-radius: var(--ui-radius-large);
      background: var(--uiShell);
      color: var(--uiMuted);
    }

    .emptyTitle {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--uiInk);
    }

    .emptyDesc {
      margin: 0;
      max-width: 340px;
      font-size: 13px;
      line-height: 20px;
      color: var(--uiMuted);
    }

    .el-button { margin-top: 10px; }
  }
}
</style>
