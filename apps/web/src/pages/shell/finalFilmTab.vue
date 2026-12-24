<template>
  <section class="finalFilmTab" aria-label="成片与剪辑">
    <transition name="uiRise" mode="out-in">
      <div v-if="activeVideoUrl" class="film">
        <header class="filmHeader">
          <div class="filmMeta">
            <strong class="filmTitle">{{ studioRunStore.projectTitle || studioRunStore.activeProjectId || "当前项目成片" }}</strong>
            <span v-if="filmFacts" class="filmFact">{{ filmFacts }}</span>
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
            <el-button :class="{ uiInkButton: !missingCount && !exportCount }" size="small" round tag="a" :href="activeVideoUrl" download>{{ missingCount ? "下载预览片" : "下载成片" }}</el-button>
          </div>
        </header>
        <transition-group name="uiRow" tag="ul" class="notices">
          <li v-if="missingCount" key="missing" class="uiRow">
            <div class="notice">
              <uiStateIcon state="warn" />
              <span>成片缺 <uiNumber :value="missingCount" /> 段，共 {{ studioRunStore.missingSec.toFixed(1) }} 秒，片中先用占位画面顶着</span>
              <el-button :class="{ uiInkButton: !exportCount }" size="small" round @click="studioRunStore.setActiveTab('unfinished')">去补</el-button>
            </div>
          </li>
          <li v-if="exportCount" key="export" class="uiRow">
            <div class="notice">
              <uiStateIcon :state="exporting ? 'running' : 'warn'" />
              <span><uiNumber :value="exportCount" /> 段换了版本，成片还没更新</span>
              <el-button class="uiInkButton" size="small" round :disabled="exporting || studioRunStore.projectReadOnly"
                :title="!exporting && studioRunStore.projectReadOnly ? '正在处理别的任务，做完再导出' : undefined" @click="exportFilm">{{ exporting ? "正在导出…" : "导出成片" }}</el-button>
            </div>
          </li>
          <li v-if="verdict" key="verdict" class="uiRow">
            <div class="notice"><uiStateIcon :state="verdict.level === 'bad' ? 'bad' : 'warn'" /><span>{{ verdict.text }}</span></div>
          </li>
        </transition-group>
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
                :aria-valuetext="[clock(currentSec), currentClip && segmentLine(currentClip)].filter(Boolean).join(' · ')"
                @click="pressStrip"
                @pointermove="hoverStrip"
                @pointerleave="hover = undefined"
                @keydown="stripKey">
                <template v-for="clip in stripItems" :key="clip.callId">
                  <span
                    class="stripClip"
                    :class="[clip.states, { current: clip.callId === currentClip?.callId, hovered: clip.callId === hover?.callId, picked: clip.callId === pickedId }]"
                    :style="spanStyle(clip.range)" />
                  <span v-for="(mark, index) in clip.marks" :key="index" class="mark" :class="mark.kind" :style="spanStyle(mark.range)" />
                </template>
                <transition name="uiRise">
                  <span v-if="filmRange" class="stripRange" :style="spanStyle([filmRange.startSec, filmRange.endSec])" />
                </transition>
                <span v-if="currentClip" :key="currentClip.callId" class="stripFrame" :style="spanStyle(currentClip.range)" />
                <span ref="headRef" class="stripHead" :class="{ playing }" />
                <transition name="uiRise">
                  <span v-if="hover" class="stripHover" :style="{ left: hover.at }">
                    <span class="stripTip" :style="{ translate: `-${hover.at}` }">
                      <img v-if="hover.poster" :src="hover.poster" alt="" />
                      <span><time>{{ hover.time }}</time>{{ hover.label }}</span>
                    </span>
                  </span>
                </transition>
              </div>
              <div class="stripFoot">
                <span class="stripTime">{{ clock(currentSec) }} <span>/ {{ clock(stripSec) }}</span></span>
                <transition name="uiSwap" mode="out-in">
                  <div v-if="picked" :key="picked.callId" class="segmentBar" role="group" :aria-label="picked.label">
                    <strong>{{ picked.label }}</strong>
                    <span class="segmentNote" :title="picked.note">{{ picked.note }}</span>
                    <el-button size="small" text round @click="playSegment(picked)">看这一段</el-button>
                    <el-button size="small" text round @click="fixSegment(picked.callId)">返修</el-button>
                    <el-button size="small" text round title="在故事板看" aria-label="在故事板看" @click="studioRunStore.locateOnCanvas({ callId: picked.callId })">
                      <icon-vector class="foldIcon" :size="15" aria-hidden="true" /><span class="foldText">在故事板看</span>
                    </el-button>
                    <button type="button" class="segmentClose" aria-label="收起" title="收起" @click="pickedId = ''"><icon-x :size="14" aria-hidden="true" /></button>
                  </div>
                  <div v-else class="legend">
                    <span v-for="state in stateLegend" :key="state" class="legendItem"><span class="stripClip" :class="state" />{{ stateNames[state] }}</span>
                    <span v-for="kind in legend" :key="kind" class="legendItem"><span class="mark" :class="kind" />{{ markNames[kind] }}</span>
                  </div>
                </transition>
              </div>
            </div>
          </transition>
        </div>
      </div>
      <div v-else class="emptyFilm">
        <span class="emptyIcon"><icon-movie-off :size="20" stroke="1.75" aria-hidden="true" /></span>
        <h3 class="emptyTitle">这个项目还没有生成成片</h3>
        <p class="emptyDesc">完成视频拍摄与终剪交片后，可以在这里直接播放和检查成片。</p>
        <el-button v-if="studioRunStore.readyClipsCount" size="small" round @click="openCutDesk">打开剪辑台</el-button>
      </div>
    </transition>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, watchPostEffect } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { IconMovieOff, IconVector, IconX } from "@tabler/icons-vue";
import { t, translate } from "@code2verse/i18n/vue";
import { c2dGet, c2dPost, emitC2dOpenPeerCard, emitC2dOpenRevise, emitC2dPlayFilmRange, emitC2dRefresh, toRelativeApiUrl, type C2dPlayFilmRangeDetail } from "@code2verse/node-shared/c2dClient";
import { clipFilmMarks, type Range } from "@code2verse/node-shared/c2dCutMarks";
import { callLabel } from "@code2verse/node-shared/c2dLabels";
import { openTodo } from "@code2verse/node-shared/c2dTodo";
import uiFold from "@code2verse/node-shared/uiFold";
import uiNumber from "@code2verse/node-shared/uiNumber";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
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
  const { readyClipsCount, totalClipsCount, filmDurationSec, totalTimelineSec } = studioRunStore;
  // The film's own length; the planned seconds leave out stand-ins and transitions.
  const sec = filmDurationSec ?? totalTimelineSec;
  // One unit, so a narrow header drops the facts together under the title instead of orphaning the seconds.
  return [totalClipsCount > 0 && t`已拍 ${readyClipsCount}/${totalClipsCount} 段`, !!sec && t`${sec.toFixed(1)} 秒`].filter(Boolean).join(" · ");
});

const missingCount = computed(() => studioRunStore.missingCount);
const verdict = computed(() => studioRunStore.filmVerdict?.level === "ok" ? null : studioRunStore.filmVerdict);
const exportIds = computed(() => new Set(openTodo(studioRunStore.todo).find(item => item.key === "film:export")?.callIds));
const exportCount = computed(() => exportIds.value.size);
const sending = ref(false);
const exporting = computed(() => sending.value || studioRunStore.runSummary?.activeJob?.kind === "export");

/** Also 「导出成片」 of a to-do (c2dExportFilm), from the list or a card. */
async function exportFilm() {
  const projectId = currentProjectId.value;
  if (exporting.value) return;
  const confirmed = await ElMessageBox.confirm(
    translate("用现在选中的版本和切点重新导出，替换当前成片。剪辑台里还没保存的切点不会带上。免费，不调用 AI；不满意可以在「返修记录」里退回。"),
    translate("导出成片"),
    { confirmButtonText: translate("导出"), cancelButtonText: translate("取消") },
  ).then(() => true, () => false);
  if (!confirmed || projectId !== currentProjectId.value) return;
  sending.value = true;
  try {
    await c2dPost("reassemble", { projectId, revision: { category: "edit", source: "cut_panel" } });
    ElMessage.success(translate("已开始导出成片"));
    emitC2dRefresh(projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : translate("导出成片失败"));
  } finally {
    sending.value = false;
  }
}

const playerRef = ref<HTMLVideoElement>();
const headRef = ref<HTMLElement>();
const videoSec = ref(0);
const videoRatio = ref(16 / 9);
const currentSec = ref(0);
const playing = ref(false);

// 「▶ 播放本场」 on a story frame plays this project's film over the scene's seconds and pauses at its end.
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

const onExportAsked = (event: Event) => {
  if ((event as CustomEvent<{ projectId: string }>).detail?.projectId === currentProjectId.value) void exportFilm();
};
onMounted(() => {
  window.addEventListener("c2dPlayFilmRange", playFilmRange);
  window.addEventListener("c2dExportFilm", onExportAsked);
});
onBeforeUnmount(() => {
  window.removeEventListener("c2dPlayFilmRange", playFilmRange);
  window.removeEventListener("c2dExportFilm", onExportAsked);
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

// What a segment still needs: no picture at all, a pick nobody approved, or a newer version the film does not show yet.
type SegmentState = "missing" | "open" | "changed";
const stateNames = computed<Record<SegmentState, string>>(() => ({
  missing: translate("没有画面"),
  open: translate("等你决定"),
  changed: translate("换了版本，还没导出"),
}));
const todoByCall = computed(() => new Map(openTodo(studioRunStore.todo).flatMap(item => item.callId ? [[item.callId, item] as const] : [])));
const posters = computed(() => new Map(studioRunStore.shotRefs.flatMap(shot => shot.callId && shot.poster ? [[shot.callId, shot.poster] as const] : []).reverse()));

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
  const item = todoByCall.value.get(clip.callId);
  const seconds = (clip.filmEndSec - clip.filmStartSec).toFixed(1);
  const states: SegmentState[] = [];
  if (clip.missing) states.push("missing");
  else if (item) states.push("open");
  if (exportIds.value.has(clip.callId)) states.push("changed");
  const facts = [
    clip.missing ? t`${seconds} 秒没有画面` : t`${seconds} 秒`,
    states.includes("changed") ? translate("换了版本，导出成片后生效") : item?.reason,
  ].filter(Boolean);
  return {
    callId: clip.callId,
    label: callLabel(clip.callId, studioRunStore.projectCallOrder),
    range: [clip.filmStartSec, clip.filmEndSec] as Range,
    marks: drawn,
    states,
    note: facts.join(" · "),
    poster: toRelativeApiUrl(item?.thumbUrl ?? posters.value.get(clip.callId)),
  };
}));
type StripItem = (typeof stripItems.value)[number];
const segmentLine = (clip: StripItem) => `${clip.label} · ${clip.note}`;
const stateLegend = computed(() => (Object.keys(stateNames.value) as SegmentState[]).filter(state => stripItems.value.some(clip => clip.states.includes(state))));
const legend = computed(() => {
  const drawn = new Set(stripItems.value.flatMap(clip => clip.marks.map(mark => mark.kind)));
  return (Object.keys(markNames.value) as MarkKind[]).filter(kind => drawn.has(kind));
});
const currentClip = computed(() => clipAt(currentSec.value));

const pickedId = ref("");
const picked = computed(() => stripItems.value.find(clip => clip.callId === pickedId.value));

function playSegment({ range: [startSec, endSec], label }: StripItem) {
  emitC2dPlayFilmRange({ projectId: currentProjectId.value, startSec, endSec, label });
}

function fixSegment(callId: string) {
  emitC2dOpenRevise({ projectId: currentProjectId.value, callId, source: "fix_segment" });
}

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
const hover = shallowRef<{ at: string; time: string; label: string; callId?: string; poster?: string | null }>();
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
    label: [clip && segmentLine(clip), ...new Set(marks.map(mark => mark.title))].filter(Boolean).join(" · "),
    callId: clip?.callId,
    poster: clip?.poster,
  };
}

function seekTo(sec: number) {
  const video = playerRef.value;
  if (video) video.currentTime = Math.min(Math.max(0, sec), stripSec.value);
}

function pressStrip(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  if (!rect.width) return;
  const sec = ((event.clientX - rect.left) / rect.width) * stripSec.value;
  seekTo(sec);
  pickedId.value = clipAt(sec)?.callId ?? "";
}

function stripKey(event: KeyboardEvent) {
  const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
  if (step) seekTo(currentSec.value + step);
  else if (event.key === "Enter" || event.key === " ") pickedId.value = currentClip.value?.callId ?? "";
  else if (event.key === "Escape" && pickedId.value) pickedId.value = "";
  else return;
  event.preventDefault();
}

// The 05 cut card on the story canvas opens the whole desk for an empty callId.
function openCutDesk() {
  if (currentProjectId.value && !emitC2dOpenPeerCard("cutPanel", { projectId: currentProjectId.value, callId: "" })) ElMessage.info("剪辑台还在加载，好了会自动打开");
}

watch(currentProjectId, async (pid) => {
  useCleanVersion.value = false;
  pickedId.value = "";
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
  container-type: size;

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

      a.el-button { text-decoration: none; }
    }
  }

  .notices {
    flex: none;
    margin: 0;
    padding: 0;
    list-style: none;

    .notice {
      display: flex;
      align-items: center;
      gap: 9px;
      min-height: 36px;
      border-top: 1px solid var(--uiLine);
      font-size: 13px;
      line-height: 20px;
      color: var(--uiInk);

      // 宽窗格里按钮跟着句子走，不被推到最右边。
      > span { flex: 0 1 auto; min-width: 0; padding-block: 6px; }
      .el-button { flex: none; margin-inline-start: 4px; }
    }

    > :last-child .notice { margin-bottom: 12px; }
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

  // 矮屏上播放器受高度限制，提示行省下的每一像素都还给画面。
  @container (height < 720px) {
    .filmHeader { padding-bottom: 8px; }

    .notices {
      .notice { min-height: 28px; }
      .notice > span { padding-block: 4px; }
      .notice .el-button { --el-button-size: 24px; }
      > :last-child .notice { margin-bottom: 8px; }
    }

    .rangeBar { margin-bottom: 8px; }
  }

  // 播放器按片子的真实比例取最大尺寸，时间轴与它同宽；116px = 间距 14 + 时间轴 40 + 底栏 62。
  // 受宽度限制时，多出的高度上下平分，不全堆在图例下面。
  .filmBody {
    --filmWidth: clamp(160px, calc((100cqh - 116px) * var(--filmRatio)), 100cqw);

    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: safe center;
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
    container-type: inline-size;

    // 与待办的时间轴同一套标法：缺画面是红色斜纹，等你决定是实心琥珀色。
    .stripClip {
      --clipTone: var(--uiLive);
      --clipMix: 26%;

      border-radius: var(--ui-radius);
      background: color-mix(in srgb, var(--clipTone) var(--clipMix), var(--uiShell));

      &.open { --clipTone: var(--uiWarn); --clipMix: 55%; }
      // 没有画面的段用斜纹：不靠颜色也能认出来。
      &.missing {
        --clipTone: var(--uiBad);

        background-image: repeating-linear-gradient(-45deg, color-mix(in srgb, var(--uiBad) 62%, transparent) 0 2px, transparent 2px 6px);
      }
      &.changed { box-shadow: inset 0 0 0 1.5px var(--uiLive); }
    }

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

      // 片段间的细缝用内阴影画，不占宽度：窄时间轴上一两秒的短段也看得见、点得到。
      .stripClip {
        box-shadow: inset -1px 0 var(--uiPage);
        transition: background-color var(--uiBase);

        &.changed { box-shadow: inset -1px 0 var(--uiPage), inset 0 0 0 1.5px var(--uiLive); }
        &.hovered { background-color: color-mix(in srgb, var(--clipTone) calc(var(--clipMix) + 14%), var(--uiShell)); transition-duration: var(--uiFast); }
        &.current:not(.missing) { background-color: color-mix(in srgb, var(--clipTone) calc(var(--clipMix) + 32%), var(--uiShell)); }
        &.picked { outline: 1.5px solid color-mix(in srgb, var(--uiInk) 60%, transparent); outline-offset: -2px; }
      }

      // 取景框四角落在正在播放的那一段上；换段时重新合拢一次。
      .stripFrame {
        --corner: linear-gradient(var(--uiInk) 0 0);

        inset-block: -4px;
        background:
          var(--corner) 0 0 / 5px 1.5px, var(--corner) 0 0 / 1.5px 5px,
          var(--corner) 100% 0 / 5px 1.5px, var(--corner) 100% 0 / 1.5px 5px,
          var(--corner) 0 100% / 5px 1.5px, var(--corner) 0 100% / 1.5px 5px,
          var(--corner) 100% 100% / 5px 1.5px, var(--corner) 100% 100% / 1.5px 5px;
        background-repeat: no-repeat;
        pointer-events: none;
        animation: frameLock var(--uiBase) var(--uiEase);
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
          display: grid;
          gap: 6px;
          width: max-content;
          max-width: 260px;
          padding: 5px 9px;
          border: 1px solid var(--uiLine);
          border-radius: var(--ui-radius);
          background: var(--uiCard);
          box-shadow: var(--uiShadowFloat);
          font-size: 12px;
          line-height: 18px;
          color: var(--uiMuted);

          img { width: 132px; aspect-ratio: 16 / 9; margin-top: 3px; border-radius: 4px; object-fit: cover; }
          time { margin-inline-end: 8px; font-family: var(--uiMono); font-variant-numeric: tabular-nums; color: var(--uiInk); }
        }
      }
    }

    .stripFoot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 2px 14px;
      min-height: 36px;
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

      .legend, .segmentBar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
      }

      .legend { gap: 2px 14px; }
      .legend .stripClip { width: 14px; height: 10px; border-radius: 2px; }

      .segmentBar {
        flex: 1 1 340px;
        flex-wrap: nowrap;
        gap: 2px;
        min-width: 0;

        strong { flex: none; margin-inline-end: 6px; font-weight: 600; color: var(--uiInk); }
        .segmentNote { flex: 0 1 auto; min-width: 0; margin-inline-end: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .el-button { flex: none; padding-inline: 8px; }
        .foldIcon { display: none; }
      }

      .segmentClose {
        display: grid;
        flex: none;
        place-items: center;
        width: 24px;
        height: 24px;
        padding: 0;
        border: 0;
        border-radius: var(--uiRadiusPill);
        background: none;
        color: var(--uiMuted);
        cursor: pointer;

        &:hover { color: var(--uiInk); }
        &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 1px; }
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

    // 一行放不下常见的原因时，选中段的说明换到按钮下面，最多两行；底栏固定用满预留的 62px，选段前后播放器不跳。
    @container (width < 900px) {
      .stripFoot {
        align-content: flex-start;
        align-items: baseline;
        min-height: 62px;
        padding-top: 6px;

        .segmentBar {
          flex: 1 1 0;
          flex-wrap: wrap;
          row-gap: 0;

          strong { margin-inline-end: auto; }
          .el-button { --el-button-size: 24px; }
          .segmentNote { display: -webkit-box; flex: 1 1 100%; order: 9; margin: 0; line-height: 16px; white-space: normal; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
        }
      }
    }

    @container (width < 480px) {
      .stripFoot .segmentBar .foldIcon { display: block; }
      .stripFoot .segmentBar .foldText { display: none; }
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

@keyframes frameLock {
  from { opacity: 0; transform: scale(1.35, 1.2); }
}
</style>
