import { c2dFormat, c2dLang, type C2dTerm } from "@toonflow/node-shared/c2dLang";

// zh/en labels of the 02B shot card (English terms from Code2Verse docs/c2d2v/glossary.yaml: 运镜 = Camera move).
// Follows the host language; Chinese by default.
const TERMS = {
  animatic: { zh: "预演连播", en: "Play animatic" },
  lineageHighlight: { zh: "血缘高亮", en: "Highlight sources" },
  lineage: { zh: "血缘", en: "Sources" },
  beatLock: { zh: "锁拍", en: "Beat-locked" },
  masterTrack: { zh: "母带", en: "Master track" },
  goalPlaceholder: { zh: "分镜叙事意图", en: "Story intent of the shot" },
  keyframes: { zh: "{n} 个关键帧", en: "{n} keyframes" },
  revisions: { zh: "返修记录", en: "Revisions" },
  reviseTip: {
    zh: "先说哪里不满意，再看能怎么修：免费、调用大模型还是付费，每个修法都写明；修完可以对比，不满意就退回",
    en: "Say what is wrong first, then pick a fix; each one says whether it is free, calls an AI model or is paid. Compare afterwards and undo if you do not like it",
  },
  focusedSources: { zh: "已聚焦 {shot} 关联的 {n} 个上游 02A 资产", en: "Focused {n} upstream 02A assets of {shot}" },
} satisfies Record<string, C2dTerm>;

export type BeatLabelKey = keyof typeof TERMS;

/** Label in the host language, with `{name}` placeholders filled. Reactive when read during render. */
export function beatLabel(key: BeatLabelKey, values?: Record<string, string | number>): string {
  const text = TERMS[key][c2dLang.value];
  return values ? c2dFormat(text, values) : text;
}
