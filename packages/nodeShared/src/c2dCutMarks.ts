/**
 * Where a 05 clip's protected speech and $0 clip edits fall, in film seconds. All engine times are take (source)
 * seconds: `speech` is the heard dialogue of the exported take (clip_reviews heard_speech_timing, or the scene
 * editor's heard lines), `clipEdits` the executed source_intervals / audio_windows / tail_freeze_s.
 */
export type ClipSpan = { t0: number; t1: number };
export type ClipSpeech = {
  status: string;
  source: "judge_audio" | "scene_editor";
  windows: (ClipSpan & { text?: string; speaker?: string })[];
  voiceSpans: ClipSpan[];
};
export type ClipEdits = {
  sourceIntervals: { inS: number; outS: number; hflip?: boolean }[];
  audioWindows: { inS: number; outS: number; mute?: boolean; gainDb?: number }[];
  tailFreezeSec: number | null;
};
export type CutMarkClip = {
  filmStartSec?: number | null;
  filmEndSec?: number | null;
  appliedInSec?: number | null;
  appliedOutSec?: number | null;
  inSec?: number | null;
  outSec?: number | null;
  speech?: ClipSpeech | null;
  clipEdits?: ClipEdits | null;
};
export type Range = [number, number];

/** The take seconds the clip keeps, in playback order: the source intervals, else the applied (or planned) trim. */
export function keptSourceRanges(clip: CutMarkClip): Range[] {
  const intervals = clip.clipEdits?.sourceIntervals ?? [];
  if (intervals.length) return intervals.map(iv => [iv.inS, iv.outS]);
  const a = clip.appliedInSec ?? clip.inSec;
  const b = clip.appliedOutSec ?? clip.outSec;
  return typeof a === "number" && typeof b === "number" && b > a ? [[a, b]] : [];
}

/** The film ranges that show take seconds a–b (one piece per kept range it touches); empty when cut away. */
export function sourceToFilm(clip: CutMarkClip, a: number, b: number): Range[] {
  const start = clip.filmStartSec;
  if (typeof start !== "number") return [];
  const end = typeof clip.filmEndSec === "number" ? clip.filmEndSec : Infinity;
  const out: Range[] = [];
  let elapsed = 0;
  for (const [inS, outS] of keptSourceRanges(clip)) {
    const lo = Math.max(a, inS);
    const hi = Math.min(b, outS);
    // ACT: playback_rate and transition overlaps are ignored, so a mark can drift by a transition's length.
    if (hi > lo) out.push([Math.min(end, start + elapsed + lo - inS), Math.min(end, start + elapsed + hi - inS)]);
    elapsed += outS - inS;
  }
  return out.filter(([x, y]) => y > x);
}

/**
 * Jump cuts inside the clip, in seconds from the clip's start: where a kept piece does not begin at the take second
 * the previous one ended (take time was cut away). Touching pieces (e.g. a flipped window between two plain ones)
 * remove nothing and make no jump.
 */
export function sourceJumps(clip: CutMarkClip): number[] {
  const jumps: number[] = [];
  let elapsed = 0;
  let prevOut: number | null = null;
  for (const [inS, outS] of keptSourceRanges(clip)) {
    if (prevOut !== null && Math.abs(inS - prevOut) > 1e-6) jumps.push(elapsed);
    elapsed += outS - inS;
    prevOut = outS;
  }
  return jumps;
}

/** Speech bands, muted or lowered audio, jump cuts between source pieces, and the frozen tail, in film seconds. */
export function clipFilmMarks(clip: CutMarkClip) {
  const speechSpans = clip.speech?.voiceSpans.length ? clip.speech.voiceSpans : clip.speech?.windows ?? [];
  const start = clip.filmStartSec;
  const end = clip.filmEndSec;
  const freezeSec = clip.clipEdits?.tailFreezeSec ?? 0;
  return {
    speech: speechSpans.flatMap(span => sourceToFilm(clip, span.t0, span.t1)),
    audio: (clip.clipEdits?.audioWindows ?? []).flatMap(w => sourceToFilm(clip, w.inS, w.outS).map(r => ({ range: r, mute: !!w.mute, gainDb: w.gainDb }))),
    joins: typeof start === "number" ? sourceJumps(clip).map(t => start + t) : [],
    freeze: freezeSec > 0 && typeof end === "number" ? ([end - freezeSec, end] as Range) : null,
  };
}

/** Whether take second t falls inside protected speech (an in/out point there cuts a line). */
export function cutsSpeech(clip: CutMarkClip, t: number): ClipSpan | null {
  const spans = clip.speech?.voiceSpans.length ? clip.speech.voiceSpans : clip.speech?.windows ?? [];
  return spans.find(span => t > span.t0 && t < span.t1) ?? null;
}
