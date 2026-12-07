import { c2dFormat, c2dLang, type C2dTerm } from "@toonflow/node-shared/c2dLang";

// zh/en labels of the 02B shot card (English terms from Code2Verse docs/c2d2v/glossary.yaml: 运镜 = Camera move).
// Follows the host language; Chinese by default.
const TERMS = {
  animatic: { zh: "分镜连播", en: "Play storyboard" },
  lineageHighlight: { zh: "高亮来源", en: "Highlight sources" },
  lineage: { zh: "看来源", en: "Sources" },
  beatLock: { zh: "跟着歌曲节拍", en: "Follows the song" },
  masterTrack: { zh: "歌曲母带", en: "Song master" },
  goalPlaceholder: { zh: "分镜叙事意图", en: "Story intent of the shot" },
  keyframes: { zh: "{n} 个关键帧", en: "{n} keyframes" },
  revisions: { zh: "返修记录", en: "Revisions" },
  reviseTip: {
    zh: "先说哪里不满意，再看能怎么修：免费、调用大模型还是付费，每个修法都写明；修完可以对比，不满意就退回",
    en: "Say what is wrong first, then pick a fix; each one says whether it is free, calls an AI model or is paid. Compare afterwards and undo if you do not like it",
  },
  focusedSources: { zh: "已在画布上标出{shot}用到的 {n} 张卡", en: "Marked the {n} cards {shot} uses" },
} satisfies Record<string, C2dTerm>;

export type BeatLabelKey = keyof typeof TERMS;

/** Label in the host language, with `{name}` placeholders filled. Reactive when read during render. */
export function beatLabel(key: BeatLabelKey, values?: Record<string, string | number>): string {
  const text = TERMS[key][c2dLang.value];
  return values ? c2dFormat(text, values) : text;
}
