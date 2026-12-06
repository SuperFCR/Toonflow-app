import { c2dFormat, c2dLang, type C2dTerm } from "@toonflow/node-shared/c2dLang";

// zh/en labels of the 02B shot card and its note dialog (English terms from Code2Verse docs/c2d2v/glossary.yaml:
// Studio 批注 = Studio note, 运镜 = Camera move). Follows the host language; Chinese by default.
const TERMS = {
  studioNote: { zh: "Studio 批注", en: "Studio note" },
  animatic: { zh: "预演连播", en: "Play animatic" },
  lineageHighlight: { zh: "血缘高亮", en: "Highlight sources" },
  lineage: { zh: "血缘", en: "Sources" },
  note: { zh: "批注", en: "Note" },
  beatLock: { zh: "锁拍", en: "Beat-locked" },
  masterTrack: { zh: "母带", en: "Master track" },
  goalPlaceholder: { zh: "分镜叙事意图", en: "Story intent of the shot" },
  readOnlyNative: {
    zh: "这个项目已经跑过原生 Stage 03，运镜、景别、机位朝向、时长等参数由流水线决定，这里只读。改机位请用『手控运镜』；这里只存批注，流水线不读。",
    en: "This project has run the native Stage 03: camera move, shot size, camera yaw and duration come from the pipeline and are read-only here. Use the camera desk to change the camera; this dialog only saves a note, which the pipeline does not read.",
  },
  offlineHint: {
    zh: "Offline 预览项目：改参数只影响 Studio 预览，改了的分镜对应的预览调用会标成待重拍。批注不会触发重拍。",
    en: "Offline preview project: changes only affect the Studio preview, and the preview segments of a changed shot are marked for reshoot. A note never triggers a reshoot.",
  },
  notePlaceholder: { zh: "写给自己或协作者的备注", en: "A note for yourself or collaborators" },
  shotSize: { zh: "景别 (shotSize)", en: "Shot size (shotSize)" },
  cameraMove: { zh: "运镜 (cameraMotion)", en: "Camera move (cameraMotion)" },
  controlLevel: { zh: "控制级 (L1–L4)", en: "Control level (L1–L4)" },
  cameraYaw: { zh: "机位朝向 Yaw (°)", en: "Camera yaw (°)" },
  duration: { zh: "时长 (秒, 含手柄需 <= 15s)", en: "Duration (s, with handles <= 15 s)" },
  audioHandle: { zh: "L/J-cut 声轨手柄 (秒)", en: "L/J-cut audio handle (s)" },
  goal: { zh: "镜头叙事描述", en: "Story description of the shot" },
  cancel: { zh: "取消", en: "Cancel" },
  saveNote: { zh: "保存批注", en: "Save note" },
  save: { zh: "保存", en: "Save" },
  keyframes: { zh: "{n} 个关键帧", en: "{n} keyframes" },
  focusedSources: { zh: "已聚焦 {shot} 关联的 {n} 个上游 02A 资产", en: "Focused {n} upstream 02A assets of {shot}" },
  savedMarked: { zh: "分镜 {shot} 已保存，{n} 个预览调用标为待重拍", en: "Shot {shot} saved; {n} preview segments marked for reshoot" },
  saved: { zh: "分镜 {shot} 已保存", en: "Shot {shot} saved" },
  saveFailed: { zh: "保存分镜失败", en: "Could not save the shot" },
} satisfies Record<string, C2dTerm>;

export type BeatLabelKey = keyof typeof TERMS;

/** Label in the host language, with `{name}` placeholders filled. Reactive when read during render. */
export function beatLabel(key: BeatLabelKey, values?: Record<string, string | number>): string {
  const text = TERMS[key][c2dLang.value];
  return values ? c2dFormat(text, values) : text;
}
