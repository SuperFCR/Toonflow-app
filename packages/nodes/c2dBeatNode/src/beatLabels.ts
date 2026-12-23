import { c2dFormat, c2dLang, type C2dTerm } from "@code2verse/node-shared/c2dLang";

// zh/en labels of the 02B shot card (English terms from Code2Verse docs/c2d2v/glossary.yaml: 运镜 = Camera move).
// Follows the host language; Chinese by default.
const TERMS = {
  animatic: { zh: "分镜连播", en: "Play storyboard" },
  beatLock: { zh: "跟着歌曲节拍", en: "Follows the song" },
  masterTrack: { zh: "歌曲母带", en: "Song master" },
  keyframes: { zh: "{n} 个关键帧", en: "{n} keyframes" },
  revisions: { zh: "返修记录", en: "Revisions" },
} satisfies Record<string, C2dTerm>;

export type BeatLabelKey = keyof typeof TERMS;

/** Label in the host language, with `{name}` placeholders filled. Reactive when read during render. */
export function beatLabel(key: BeatLabelKey, values?: Record<string, string | number>): string {
  const text = TERMS[key][c2dLang.value];
  return values ? c2dFormat(text, values) : text;
}
