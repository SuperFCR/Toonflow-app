import { c2dFormat, c2dLang, type C2dTerm } from "@code2verse/node-shared/c2dLang";

// zh/en labels of the 02B shot card (English terms from Code2Verse docs/c2d2v/glossary.yaml: 运镜 = Camera move).
// Follows the host language; Chinese by default.
const TERMS = {
  animatic: { zh: "分镜连播", en: "Play storyboard" },
  lineageHighlight: { zh: "追踪上游", en: "Trace upstream" },
  lineage: { zh: "追踪上游", en: "Trace upstream" },
  beatLock: { zh: "跟着歌曲节拍", en: "Follows the song" },
  masterTrack: { zh: "歌曲母带", en: "Song master" },
  goalPlaceholder: { zh: "分镜叙事意图", en: "Story intent of the shot" },
  keyframes: { zh: "{n} 个关键帧", en: "{n} keyframes" },
  revisions: { zh: "返修记录", en: "Revisions" },
  reviseTip: {
    zh: "定位本段问题并选择返修方案（换版本、调机位、AI 重规划、重拍或重剪）；完成后支持对比与撤销",
    en: "Identify the issue and choose a revision method; compare results and undo if needed",
  },
  focusedSources: { zh: "已在画布上标出{shot}用到的 {n} 张卡", en: "Marked the {n} cards {shot} uses" },
} satisfies Record<string, C2dTerm>;

export type BeatLabelKey = keyof typeof TERMS;

/** Label in the host language, with `{name}` placeholders filled. Reactive when read during render. */
export function beatLabel(key: BeatLabelKey, values?: Record<string, string | number>): string {
  const text = TERMS[key][c2dLang.value];
  return values ? c2dFormat(text, values) : text;
}
