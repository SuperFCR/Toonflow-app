import { toValue, watch, type MaybeRefOrGetter } from "vue";

/** A range inside a video file, in seconds. */
export type VideoSegment = { t0: number; t1: number };

// Segment times are only accurate to about half a frame (Blender cuts at round(t * fps), web times are rounded),
// so a real cut may sit up to half a frame either side of t0/t1. Start half a frame after t0 so the previous shot's
// last frame never shows. requestVideoFrameCallback reports a frame after it is on screen, so stop about 1.5 frames
// (24 fps) before t1: the next shot's first frame is never shown, and the park position stays inside this shot.
const START_NUDGE_S = 0.021;
const END_GUARD_S = 0.065;
// Frame times are quantised, so only a clearly earlier position (e.g. the user dragged back) counts as before t0.
const REWIND_SLACK_S = 0.25;

/**
 * Plays only [t0, t1] of a <video>'s file: seeks to t0 when metadata loads or when playback starts outside the
 * range, and pauses (or jumps back to t0 when looping) at t1. A `#t=` media fragment alone is not enough because
 * Chrome ignores its end on replay. A null segment plays the whole file. `onEnd` fires when the segment (or the
 * whole file) finishes and it is not looping.
 */
export function useVideoSegment(
  video: MaybeRefOrGetter<HTMLVideoElement | null | undefined>,
  segment: MaybeRefOrGetter<VideoSegment | null | undefined>,
  options: { loop?: MaybeRefOrGetter<boolean | undefined>; onEnd?: () => void } = {},
) {
  watch(
    [() => toValue(video), () => toValue(segment)?.t0, () => toValue(segment)?.t1, () => Boolean(toValue(options.loop))],
    ([el, t0, t1, loop], _prev, onCleanup) => {
      if (!el) return;
      // A segment that starts the file has no previous shot to hide.
      const range = t0 !== undefined && t1 !== undefined && t1 > t0 ? { t0: t0 > 0 ? t0 + START_NUDGE_S : t0, t1 } : null;
      let frameRequest: number | null = null;

      const toStart = () => {
        if (range && (el.currentTime < range.t0 - 0.01 || el.currentTime >= range.t1 - END_GUARD_S)) el.currentTime = range.t0;
      };
      const finish = () => {
        if (loop) {
          el.currentTime = range?.t0 ?? 0;
          void el.play().catch(() => undefined);
          return;
        }
        if (range) {
          el.pause();
          el.currentTime = Math.max(range.t0, range.t1 - END_GUARD_S);
        }
        options.onEnd?.();
      };
      const check = (t: number) => {
        if (!range || el.paused || el.seeking) return;
        if (t >= range.t1 - END_GUARD_S) finish();
        else if (t < range.t0 - REWIND_SLACK_S) el.currentTime = range.t0;
      };
      const watchFrames = () => {
        if (range && frameRequest === null && !el.paused && "requestVideoFrameCallback" in el) {
          frameRequest = el.requestVideoFrameCallback((_now, meta) => {
            frameRequest = null;
            check(meta.mediaTime);
            watchFrames();
          });
        }
      };
      const onPlay = () => {
        toStart();
        watchFrames();
      };
      const onTimeUpdate = () => check(el.currentTime);

      el.addEventListener("loadedmetadata", toStart);
      el.addEventListener("play", onPlay);
      el.addEventListener("timeupdate", onTimeUpdate);
      el.addEventListener("ended", finish);
      if (el.readyState >= HTMLMediaElement.HAVE_METADATA) toStart();
      if (!el.paused) watchFrames();

      onCleanup(() => {
        el.removeEventListener("loadedmetadata", toStart);
        el.removeEventListener("play", onPlay);
        el.removeEventListener("timeupdate", onTimeUpdate);
        el.removeEventListener("ended", finish);
        if (frameRequest !== null) el.cancelVideoFrameCallback(frameRequest);
      });
    },
    { immediate: true, flush: "post" },
  );
}
