import { currentC2dLang, type C2dLang, type C2dTerm } from "./c2dLang";

// Display labels for Code2Verse ids and enum values, so cards never print raw ids (C_B01_S01, take_2, sc_01) or
// raw English enum values (lead_dolly_backward, hard_cut, direct_refs). Keep the raw id in a title attribute for
// support. Chinese terms follow Code2Verse docs/c2d2v/glossary.yaml where it has one (生成段 = 「第 N 段」,
// 生成版本 counted in 条, 开端图, 自定义运镜, 卡片版本). Helpers default to the host language (c2dLang).
//
// Id shapes (Code2Verse lib/c2d/shot_ids.py):
// - shot  `B{kk}_S{nn}`: shot nn inside story beat kk. A beat is not a scene: in a cross-cut B06 can be scene S04,
//   so an id alone never gives the scene number.
// - call  `C_<shot>` or `C_<shot1>__<shot2>` (derived from its shots, not numbered in film order); older or
//   hand-made projects use numbered ids such as C_SLICE_01, C_RB_02a, SEG01.
// - scene `S01` (02B sceneId) or `sc_01`.
// - take  `take_1`; card version `v3`.
// Film order (「第 N 镜」 / 「第 N 段」) is not in the id: pass the 1-based number, or the ids in film order
// (e.g. graph.beats02b.map(b => b.shotId), graph.calls04.map(c => c.callId), cut.clips.map(c => c.callId)). For
// 「第 S 场第 M 镜」 pass the shots with their scenes in film order (graph.beats02b). Without an order the numbers noted
// by rememberFilmNumbers are used; without those the shot label names the beat (「第 6 节拍第 1 镜」), never a scene
// number the id does not carry.

/** Where an id sits in film order: its 1-based number, or the ids in film order to look it up in. */
export type C2dOrder = number | readonly (string | null | undefined)[] | null | undefined;

/** A shot and its scene, e.g. an item of graph.beats02b ({ shotId: "B06_S01", sceneId: "S04" }). */
export interface C2dShotRef {
  shotId?: string | null;
  sceneId?: string | null;
}

/** Where a shot sits: a C2dOrder, or the shots with their scenes in film order (gives 「第 S 场第 M 镜」). */
export type C2dShotOrder = C2dOrder | readonly (C2dShotRef | null | undefined)[];

type Term = C2dTerm;

const SHOT_RE = /^B(\d+)_S(\d+)$/i;
const CALL_SHOTS_RE = /^C_(B\d+_S\d+(?:__B\d+_S\d+)*)$/i;
// C03, C_SLICE_01, C_RB_02a, SEG01 (not B01 / S01 / take_1, which are other kinds of id).
const NUMBERED_CALL_RE = /^(?:C_?(?:[A-Z]+_?)?|SEG_?)(\d+)([a-z]?)$/i;
const SCENE_RE = /^(?:L\d+)?(?:scene|sc|s)_?(\d+)$/i;
const TAKE_RE = /^take[\s_#-]*(\d+)$/i;
const CARD_VERSION_RE = /^v(\d+)$/i;
const HAN_RE = /\p{Script=Han}/u;

const ID_TERMS = {
  shot: { zh: "第 {n} 镜", en: "Shot {n}" },
  sceneShot: { zh: "第 {scene} 场第 {shot} 镜", en: "Scene {scene}, shot {shot}" },
  beatShot: { zh: "第 {beat} 节拍第 {shot} 镜", en: "Beat {beat}, shot {shot}" },
  beatShots: { zh: "第 {beat} 节拍第 {shots} 镜", en: "Beat {beat}, shots {shots}" },
  call: { zh: "第 {n} 段", en: "Segment {n}" },
  scene: { zh: "第 {n} 场", en: "Scene {n}" },
  take: { zh: "第 {n} 条", en: "Take {n}" },
  cardVersion: { zh: "第 {n} 版", en: "Version {n}" },
  listSep: { zh: "、", en: ", " },
  notRecorded: { zh: "未记录", en: "Not recorded" },
} satisfies Record<string, Term>;

function fill(term: Term, lang: C2dLang, values: Record<string, string | number>) {
  return term[lang].replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all));
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}

function orderNumber(id: string, order: C2dOrder): number | null {
  if (typeof order === "number") return Number.isInteger(order) && order > 0 ? order : null;
  if (!order) return null;
  const i = order.findIndex(x => str(x) === id);
  return i >= 0 ? i + 1 : null;
}

// The film-order numbers the sidecar gives (calls04[].segmentNo, beats02b[].shotNo) of the project on screen, so a
// dialog or message that only has an id names a segment as its card does. Every node plugin bundles its own copy of
// this file, so they live on window.
const filmNumbersKey = Symbol.for("c2d.filmNumbers");
type FilmNumbers = { projectId: string; numbers: Map<string, number> };
const filmNumbersHost = () => (typeof window === "undefined" ? {} : window) as unknown as Record<symbol, FilmNumbers | undefined>;

/** Note film-order numbers of a project ([callId or shotId, 1-based number]); another project's are forgotten. */
export function rememberFilmNumbers(projectId: string | null | undefined, entries: readonly (readonly [string | null | undefined, number | null | undefined])[]) {
  if (!projectId) return;
  const host = filmNumbersHost();
  if (host[filmNumbersKey]?.projectId !== projectId) host[filmNumbersKey] = { projectId, numbers: new Map() };
  for (const [id, no] of entries) if (id && no) host[filmNumbersKey]!.numbers.set(id, no);
}

const filmNumber = (id: string) => filmNumbersHost()[filmNumbersKey]?.numbers.get(id) ?? null;

/** True when the text contains Chinese characters (e.g. to show an LLM-written note only when it is in Chinese). */
export function hasChinese(text: unknown): boolean {
  return typeof text === "string" && HAN_RE.test(text);
}

function shotParts(id: string): { beat: number; shot: number } | null {
  const m = SHOT_RE.exec(id);
  return m ? { beat: Number(m[1]), shot: Number(m[2]) } : null;
}

function joinNumbers(nums: number[], lang: C2dLang): string {
  const consecutive = nums.length > 1 && nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  return consecutive ? `${nums[0]}–${nums[nums.length - 1]}` : nums.join(ID_TERMS.listSep[lang]);
}

/** Label for shots given as `B{kk}_S{nn}` ids; null when one of them has another shape. */
function shotsText(ids: string[], lang: C2dLang): string | null {
  const parts = ids.map(shotParts);
  if (!parts.length || parts.some(p => !p)) return null;
  const all = parts as { beat: number; shot: number }[];
  if (all.length === 1) return fill(ID_TERMS.beatShot, lang, all[0]);
  if (all.every(p => p.beat === all[0].beat)) {
    return fill(ID_TERMS.beatShots, lang, { beat: all[0].beat, shots: joinNumbers(all.map(p => p.shot), lang) });
  }
  return all.map(p => fill(ID_TERMS.beatShot, lang, p)).join(ID_TERMS.listSep[lang]);
}

function isShotRefs(order: C2dShotOrder): order is readonly (C2dShotRef | null | undefined)[] {
  return Array.isArray(order) && order.some(x => x !== null && typeof x === "object");
}

/** 「第 S 场第 M 镜」: M counts the scene's shots in film order (a cross-cut scene keeps counting). */
function sceneShotText(id: string, shots: readonly (C2dShotRef | null | undefined)[], lang: C2dLang): string | null {
  const list = shots.filter((s): s is C2dShotRef => Boolean(s));
  const i = list.findIndex(s => str(s.shotId) === id);
  if (i < 0) return null;
  const scene = str(list[i].sceneId);
  const m = SCENE_RE.exec(scene);
  if (!m) return fill(ID_TERMS.shot, lang, { n: i + 1 });
  const nth = list.slice(0, i + 1).filter(s => str(s.sceneId) === scene).length;
  return fill(ID_TERMS.sceneShot, lang, { scene: Number(m[1]), shot: nth });
}

/**
 * Shot (02B shotId) label. With its 1-based film-order number or the shot ids in film order: 「第 12 镜」. With the
 * shots and their scenes in film order (graph.beats02b): 「第 4 场第 3 镜」. Otherwise its noted film number, else from the id:
 * B06_S01 → 「第 6 节拍第 1 镜」 (B06 is a story beat, not scene 6). Other shapes come back unchanged; empty → "".
 */
export function shotLabel(id: string | null | undefined, order?: C2dShotOrder, lang: C2dLang = currentC2dLang()): string {
  const raw = str(id);
  if (!raw) return "";
  if (isShotRefs(order)) {
    const text = sceneShotText(raw, order, lang);
    if (text) return text;
  } else {
    const n = orderNumber(raw, order);
    if (n) return fill(ID_TERMS.shot, lang, { n });
  }
  const noted = filmNumber(raw);
  return noted ? fill(ID_TERMS.shot, lang, { n: noted }) : shotsText([raw], lang) ?? raw;
}

/**
 * Segment (生成段, 04 callId) label. With its place in film order (given or noted): 「第 3 段」. Otherwise numbered ids give their
 * number (C_SLICE_01 → 「第 1 段」, C_RB_02a → 「第 2a 段」) and shot-derived ids name their shots
 * (C_B02_S04__B02_S05 → 「第 2 节拍第 4–5 镜」). Other shapes come back unchanged; empty → "".
 */
export function callLabel(id: string | null | undefined, order?: C2dOrder, lang: C2dLang = currentC2dLang()): string {
  const raw = str(id);
  if (!raw) return "";
  const n = orderNumber(raw, order) ?? filmNumber(raw);
  if (n) return fill(ID_TERMS.call, lang, { n });
  const shots = CALL_SHOTS_RE.exec(raw);
  if (shots) return shotsText(shots[1].split("__"), lang) ?? raw;
  const numbered = NUMBERED_CALL_RE.exec(raw);
  if (numbered) return fill(ID_TERMS.call, lang, { n: `${Number(numbered[1])}${numbered[2].toLowerCase()}` });
  return raw;
}

/** An unknown segment ID is never exposed in a confirmation or mistaken for film order. */
export function dirtyVideoLabels(ids: readonly string[], lang: C2dLang = currentC2dLang()) {
  return [...new Set(ids)].map((id, index) => {
    const label = callLabel(id, undefined, lang);
    if (label && label !== id.trim()) return label;
    return lang === "en" ? `Unnumbered segment ${index + 1}` : `未编号片段 ${index + 1}`;
  }).join(lang === "en" ? ", " : "、");
}

/**
 * Scene label: S04 / sc_04 → 「第 4 场」; with a name, 「第 4 场 · 科技公司大堂」. In Chinese the name is shown only
 * when it contains Chinese (LLM-written English scene names are dropped). Unknown id shapes give the name, else the
 * id unchanged; empty → "".
 */
export function sceneLabel(id: string | null | undefined, name?: string | null, lang: C2dLang = currentC2dLang()): string {
  const raw = str(id);
  const title = str(name);
  const shownName = title && (lang === "en" || hasChinese(title)) && title !== raw ? title : "";
  const m = SCENE_RE.exec(raw);
  if (!m) return shownName || raw;
  const label = fill(ID_TERMS.scene, lang, { n: Number(m[1]) });
  return shownName ? `${label} · ${shownName}` : label;
}

/** Take (生成版本) label: take_2 / "Take #2" → 「第 2 条」. Other shapes come back unchanged; empty → "". */
export function takeLabel(id: string | null | undefined, lang: C2dLang = currentC2dLang()): string {
  const raw = str(id);
  const m = TAKE_RE.exec(raw);
  return m ? fill(ID_TERMS.take, lang, { n: Number(m[1]) }) : raw;
}

/** 02A card version (卡片版本) label: v3 → 「第 3 版」. Other shapes come back unchanged; empty → "". */
export function cardVersionLabel(id: string | null | undefined, lang: C2dLang = currentC2dLang()): string {
  const raw = str(id);
  const m = CARD_VERSION_RE.exec(raw);
  return m ? fill(ID_TERMS.cardVersion, lang, { n: Number(m[1]) }) : raw;
}

/**
 * A take 04 handed to 05 for review (review_handoff "stage05", engine generation.review: stage05): it passed the free
 * technical pre-check and is waiting for the 05 scene editor, which is normal flow, not 未审查 or 待确认. Else "".
 */
export function reviewHandoffLabel(handoff: string | null | undefined, lang: C2dLang = currentC2dLang()): string {
  return handoff === "stage05" ? (lang === "en" ? "Pre-check passed · to 05 scene edit" : "技术预检通过 · 交 05 场剪") : "";
}

// ---- Enum values ----

export type C2dEnumKind =
  | "shotSize"
  | "cameraMove"
  | "cameraAngle"
  | "transition"
  | "openingMode"
  | "generationMode"
  | "audioPolicy"
  | "audioMode"
  | "controlLevel"
  | "videoProvider"
  | "mediaModel"
  | "track"
  | "cardCategory"
  | "cardSource"
  | "cardStatus"
  | "executionMode";

// Keys are normalised: lower case, runs of spaces / hyphens become "_" ("L-cut" → l_cut, "medium close-up" →
// medium_close_up). Aliases share one Term object.
function table(entries: [string[], Term][]): Record<string, Term> {
  const out: Record<string, Term> = {};
  for (const [keys, term] of entries) for (const key of keys) out[key] = term;
  return out;
}

// Shot sizes (02B shotSize: wide / full / medium / MCU / CU / ECU / INSERT, plus spelled-out forms). The Chinese
// words match c2dWhitebox.ts primitiveSizeTerms (wide 远景, full 全景, medium 中景, medium_close 中近景, close 近景,
// insert 特写).
const SHOT_SIZE = table([
  [["extreme_wide", "extreme_long", "ews", "els"], { zh: "大远景", en: "Extreme wide" }],
  [["wide", "long", "ws", "ls", "establishing"], { zh: "远景", en: "Wide" }],
  [["full", "full_shot", "fs"], { zh: "全景", en: "Full" }],
  [["medium_wide", "medium_long", "mws", "mls"], { zh: "中全景", en: "Medium wide" }],
  [["medium", "mid", "ms"], { zh: "中景", en: "Medium" }],
  [["mcu", "medium_close", "medium_close_up", "medium_closeup"], { zh: "中近景", en: "Medium close-up" }],
  [["cu", "close", "close_up", "closeup"], { zh: "近景", en: "Close-up" }],
  [["ecu", "bcu", "extreme_close", "extreme_close_up", "extreme_closeup"], { zh: "大特写", en: "Extreme close-up" }],
  [["insert", "insert_shot"], { zh: "特写", en: "Insert" }],
]);

// Camera moves: 02B cameraMotion / secondaryMotion (storyboard_mt VALID_CAMERA_MOTION_HINTS) and the camera
// reference ids and aliases (lib/c2d/stage03_previs/camera_reference.json). Unknown moves are 自定义运镜 (glossary).
const CAMERA_MOVE = table([
  [["static", "hold", "fixed", "locked", "locked_off"], { zh: "固定", en: "Static" }],
  [["slow_push_in"], { zh: "缓慢推近", en: "Slow push-in" }],
  [["push_in", "dolly_in"], { zh: "推近", en: "Push-in" }],
  [["pull_back", "pull_out", "dolly_out"], { zh: "拉远", en: "Pull back" }],
  [["pull_back_reveal"], { zh: "拉远揭示", en: "Pull-back reveal" }],
  [["lateral_track", "truck", "truck_left", "truck_right", "parallel"], { zh: "横移", en: "Lateral track" }],
  [["pan"], { zh: "摇镜", en: "Pan" }],
  [["pan_left"], { zh: "向左摇", en: "Pan left" }],
  [["pan_right"], { zh: "向右摇", en: "Pan right" }],
  [["pan_follow"], { zh: "摇镜跟随", en: "Pan follow" }],
  [["tilt"], { zh: "上下摇", en: "Tilt" }],
  [["tilt_up"], { zh: "上摇", en: "Tilt up" }],
  [["tilt_down"], { zh: "下摇", en: "Tilt down" }],
  [["tilt_reveal"], { zh: "上摇揭示", en: "Tilt reveal" }],
  [["whip_pan"], { zh: "甩镜", en: "Whip pan" }],
  [["crane_up"], { zh: "升镜", en: "Crane up" }],
  [["crane_down"], { zh: "降镜", en: "Crane down" }],
  [["orbit", "orbit_arc", "arc"], { zh: "环绕", en: "Orbit" }],
  [["handheld"], { zh: "手持", en: "Handheld" }],
  [["handheld_drift"], { zh: "手持微晃", en: "Handheld drift" }],
  [["zoom"], { zh: "变焦", en: "Zoom" }],
  [["zoom_in"], { zh: "变焦推近", en: "Zoom in" }],
  [["zoom_out"], { zh: "变焦拉远", en: "Zoom out" }],
  [["crash_zoom"], { zh: "急推变焦", en: "Crash zoom" }],
  [["dolly_zoom"], { zh: "滑动变焦", en: "Dolly zoom" }],
  [["rack_focus"], { zh: "焦点转移", en: "Rack focus" }],
  [["follow", "follow_track"], { zh: "跟拍", en: "Follow" }],
  [["dolly_follow_forward"], { zh: "背后跟拍", en: "Follow from behind" }],
  [["lead", "lead_dolly_backward"], { zh: "后退跟拍", en: "Lead (moving backwards)" }],
  [["roll"], { zh: "镜头旋转", en: "Roll" }],
  [["pov"], { zh: "主观镜头", en: "Point of view" }],
  [["over_shoulder", "ots"], { zh: "过肩", en: "Over the shoulder" }],
  [["reaction"], { zh: "反应镜头", en: "Reaction" }],
  [["insert"], { zh: "插入特写", en: "Insert" }],
  [["chase_follow"], { zh: "车后跟拍", en: "Chase from behind" }],
  [["chase_parallel"], { zh: "车侧跟拍", en: "Chase alongside" }],
  [["chase_low"], { zh: "低机位跟车", en: "Low chase" }],
  [["chase_overhead"], { zh: "俯拍跟车", en: "Overhead chase" }],
  [["chase_inside"], { zh: "车内回看", en: "Inside the vehicle" }],
  [["segmented"], { zh: "分段运镜", en: "Segmented move" }],
]);

// Camera angle / perspective: 02B cameraPerspective (frontal / dorsal / profile / pov) and angle hints.
const CAMERA_ANGLE = table([
  [["frontal", "front"], { zh: "正面", en: "Front" }],
  [["dorsal", "back"], { zh: "背面", en: "Back" }],
  [["profile", "side"], { zh: "侧面", en: "Profile" }],
  [["three_quarter", "3_4"], { zh: "四分之三侧面", en: "Three-quarter" }],
  [["pov"], { zh: "主观视角", en: "Point of view" }],
  [["eye_level", "eye"], { zh: "平视", en: "Eye level" }],
  [["low_angle", "low"], { zh: "仰拍", en: "Low angle" }],
  [["high_angle", "high"], { zh: "俯拍", en: "High angle" }],
  [["overhead", "top_down", "birds_eye"], { zh: "顶视", en: "Overhead" }],
  [["dutch_angle", "dutch"], { zh: "倾斜构图", en: "Dutch angle" }],
  [["dorsal_follow"], { zh: "背后跟随视角", en: "Following from behind" }],
  [["over_shoulder", "ots"], { zh: "过肩", en: "Over the shoulder" }],
]);

// Transitions: 02B cutTransition / transitionFromPrev.type / onerTag (VALID_TRANSITION_TYPES, plus "L-cut" and
// "hard_cut" from the sidecar) and 05 transitionIn.type / appliedTransition.mode (hard_cut / l_cut / j_cut /
// dissolve / opening).
const TRANSITION = table([
  [["hard_cut", "cut"], { zh: "直接切", en: "Hard cut" }],
  [["hard_cut_eyeline"], { zh: "视线匹配切", en: "Eyeline cut" }],
  [["action_match_cut", "match_on_action"], { zh: "动作匹配切", en: "Match on action" }],
  [["graphic_match"], { zh: "图形匹配切", en: "Graphic match" }],
  [["match_cut"], { zh: "匹配剪辑", en: "Match cut" }],
  [["l_cut", "l_cut_audio_trail"], { zh: "声音延后切", en: "L-cut" }],
  [["j_cut", "j_cut_audio_prelap"], { zh: "声音提前进", en: "J-cut" }],
  [["contrast_shock_cut"], { zh: "反差冲击切", en: "Contrast cut" }],
  [["oner_continuous_relay"], { zh: "一镜到底接力", en: "Continuous oner relay" }],
  [["foreground_wipe"], { zh: "前景遮挡转场", en: "Foreground wipe" }],
  [["wipe"], { zh: "划像", en: "Wipe" }],
  [["dissolve"], { zh: "叠化", en: "Dissolve" }],
  [["crossfade", "cross_fade"], { zh: "交叉淡化", en: "Crossfade" }],
  [["fade"], { zh: "淡入淡出", en: "Fade" }],
  [["fade_in"], { zh: "淡入", en: "Fade in" }],
  [["fade_out"], { zh: "淡出", en: "Fade out" }],
  [["fade_to_black", "dip_to_black"], { zh: "黑场过渡", en: "Dip to black" }],
  [["opening"], { zh: "片头", en: "Opening" }],
]);

// 04 openingMode (lib/c2d/stage04_compile/opening_mode.py VALID_OPENING_MODES); 开端图 = Opening frame (glossary).
const OPENING_MODE = table([
  [["direct_refs"], { zh: "直接用参考图起拍（不用开端图）", en: "Starts from the reference images (no opening frame)" }],
  [["tail_frame_continuity"], { zh: "接上一段最后一帧", en: "Continues from the previous segment's last frame" }],
  [["opening_frame"], { zh: "先出开端图再拍", en: "Starts from an opening frame" }],
]);

// 04 generationMode (video provider supported_modes).
const GENERATION_MODE = table([
  [["reference_to_video"], { zh: "参考图生成视频", en: "Video from reference images" }],
  [["image_to_video"], { zh: "从图片生成视频", en: "Video from an image" }],
  [["text_to_video"], { zh: "只用文字生成视频", en: "Video from text only" }],
  [["video_edit"], { zh: "在白模视频上生成", en: "Generated over the blockout video" }],
]);

// 05 audioPolicy (stage05_final_cut/editing_agent.py).
const AUDIO_POLICY = table([
  [["native_keep"], { zh: "保留原声", en: "Keep the original sound" }],
  [["duck_sfx_bed"], { zh: "压低原声，保留环境声", en: "Original sound lowered, ambience kept" }],
  [["mute_sfx_bed"], { zh: "原声静音", en: "Original sound muted" }],
  [["master_audio_replace"], { zh: "换成歌曲母带", en: "Replaced by the song master" }],
]);

// 02B shot audio modes (storyboard_v2 VALID_AUDIO_MODES) and the voice_only flag of voice cards / the script.
const AUDIO_MODE = table([
  [["native_dialogue"], { zh: "原声对白", en: "Native dialogue" }],
  [["extend_prev_audio"], { zh: "延续上一镜的声音", en: "Carries the previous shot's sound" }],
  [["sfx_only"], { zh: "只有音效", en: "Sound effects only" }],
  [["master_audio_sync"], { zh: "跟着歌曲节拍", en: "Follows the song" }],
  [["voice_only"], { zh: "画外音角色", en: "Voice only (off-screen)" }],
]);

// Control level L1–L4: the code is hidden; where it matters say how the shot is controlled.
const CONTROL_LEVEL = table([
  [["l1", "l2"], { zh: "由提示词控制", en: "Controlled by the prompt" }],
  [["l3", "l4"], { zh: "由预演控制", en: "Controlled by the previs" }],
]);

// 05 cut desk tracks.
const TRACK = table([
  [["v1"], { zh: "画面", en: "Picture" }],
  [["a1"], { zh: "声音", en: "Sound" }],
  [["a2"], { zh: "环境声", en: "Ambience" }],
  [["a3"], { zh: "歌曲", en: "Song" }],
  [["s1"], { zh: "字幕", en: "Subtitles" }],
]);

// 02A card category.
const CARD_CATEGORY = table([
  [["character_front"], { zh: "正面定妆图", en: "Front look" }],
  [["character_sheet"], { zh: "多角度设定图", en: "Multi-angle sheet" }],
  [["character_variant"], { zh: "角色造型", en: "Look variant" }],
  [["scene_master"], { zh: "主场景图", en: "Main scene image" }],
  [["scene_child"], { zh: "同场景其他空间", en: "Another space of the scene" }],
  [["prop"], { zh: "道具", en: "Prop" }],
  [["style"], { zh: "整体画风参考", en: "Overall style reference" }],
  [["voice"], { zh: "角色声线", en: "Character voice" }],
  [["room_tone"], { zh: "环境底噪", en: "Room tone" }],
  [["bgm"], { zh: "背景音乐", en: "Background music" }],
  [["master_track"], { zh: "歌曲母带", en: "Song master" }],
]);

// 02A card / card version sourceType.
const CARD_SOURCE = table([
  [["generated"], { zh: "AI 生成", en: "AI generated" }],
  [["edited_from_anchor"], { zh: "在原图基础上改", en: "Edited from its source image" }],
  [["user_ref"], { zh: "手动上传", en: "Uploaded" }],
  [["pending"], { zh: "待生成", en: "Not generated yet" }],
  [["deferred_tail_writeback"], { zh: "拍完后从视频最后一帧取图", en: "Taken from the video's last frame after shooting" }],
  [["canon"], { zh: "按剧本设定", en: "From the script" }],
  [["tts_fallback"], { zh: "语音合成（备用方案）", en: "Text-to-speech (fallback)" }],
  [["reserved_disabled"], { zh: "未启用", en: "Not enabled" }],
]);

// 02A card status.
const CARD_STATUS = table([
  [["ready"], { zh: "已就绪", en: "Ready" }],
  [["pending"], { zh: "待生成", en: "Not generated yet" }],
  [["deferred"], { zh: "等视频拍完后取图", en: "Waits for the video to be shot" }],
  [["disabled"], { zh: "未启用", en: "Not enabled" }],
  [["needs_attention"], { zh: "需要处理", en: "Needs attention" }],
]);

// executionMode of cards and takes; dry_preview is what the removed offline mode wrote.
const EXECUTION_MODE = table([
  [["live"], { zh: "真实生成", en: "Generated" }],
  [["user_ref"], { zh: "手动上传", en: "Uploaded" }],
  [["dry_preview"], { zh: "旧版示意内容（不是真实生成）", en: "Old sample content (not really generated)" }],
]);

const ENUM_TABLES: Record<C2dEnumKind, Record<string, Term>> = {
  shotSize: SHOT_SIZE,
  cameraMove: CAMERA_MOVE,
  cameraAngle: CAMERA_ANGLE,
  transition: TRANSITION,
  openingMode: OPENING_MODE,
  generationMode: GENERATION_MODE,
  audioPolicy: AUDIO_POLICY,
  audioMode: AUDIO_MODE,
  controlLevel: CONTROL_LEVEL,
  videoProvider: {},
  mediaModel: {},
  track: TRACK,
  cardCategory: CARD_CATEGORY,
  cardSource: CARD_SOURCE,
  cardStatus: CARD_STATUS,
  executionMode: EXECUTION_MODE,
};

// Video services and models by key prefix: provider keys (Code2Verse tools/video/providers aliases: minimax_h3,
// seedance, magi_2, gflow_omni, veo_3) and model names (MiniMax-H3, MiniMax-H3-Highspeed, doubao-seedance-2-0-260128,
// magi-2, omni_1_2_flash, veo_3_1_lite).
// Brand names stay as they are. When a call records both, label the model: the provider key can be a default.
const VIDEO_PROVIDERS: [RegExp, Term][] = [
  [/^(?:minimax_)?h3_highspeed/, { zh: "MiniMax H3 快速版", en: "MiniMax H3 Highspeed" }],
  [/^(?:minimax_)?h3(?:$|_)/, { zh: "MiniMax H3", en: "MiniMax H3" }],
  [/^(?:minimax|hailuo)/, { zh: "MiniMax", en: "MiniMax" }],
  [/^(?:doubao_)?seedance/, { zh: "豆包 Seedance", en: "Seedance" }],
  [/^magi/, { zh: "MAGI-2", en: "MAGI-2" }],
  [/^(?:gflow_)?veo/, { zh: "Google Veo", en: "Google Veo" }],
  [/^(?:gflow|omni)/, { zh: "Google Flow", en: "Google Flow" }],
];

// 02A image, voice and sound models by provider key or model name (cards02a provider / model: gflow_image + nano2,
// codex_image / apimax_image + gpt-image-2.6-flare, nano_banana_pro, gflow_omni + omni-1.2, minimax_vd,
// room_tone_synth + shaped_pink_air_v1, audio_bank, user_ref).
const MEDIA_MODELS: [RegExp, Term][] = [
  [/^user_ref$/, { zh: "你上传的", en: "Uploaded by you" }],
  [/^(?:nano|gflow_image|gemini.*image)/, { zh: "Nano Banana", en: "Nano Banana" }],
  [/^(?:gpt_image|codex_image|apimax_image|openai_image)/, { zh: "GPT Image", en: "GPT Image" }],
  [/^minimax_vd/, { zh: "MiniMax 声线设计", en: "MiniMax voice design" }],
  [/^minimax/, { zh: "MiniMax 语音", en: "MiniMax speech" }],
  [/^gemini_tts/, { zh: "Gemini 语音", en: "Gemini speech" }],
  [/^qwen_tts/, { zh: "通义语音", en: "Qwen speech" }],
  [/^elevenlabs/, { zh: "ElevenLabs", en: "ElevenLabs" }],
  [/^(?:gflow_omni|omni)/, { zh: "Google Flow", en: "Google Flow" }],
  [/^(?:room_tone_synth|shaped_)/, { zh: "程序合成的环境底噪", en: "Synthesized room tone" }],
  [/^audio_bank/, { zh: "音频素材库", en: "Audio library" }],
];

const PATTERN_TABLES: Partial<Record<C2dEnumKind, [RegExp, Term][]>> = {
  videoProvider: VIDEO_PROVIDERS,
  mediaModel: MEDIA_MODELS,
};

const FALLBACK: Partial<Record<C2dEnumKind, Term>> = {
  cameraMove: { zh: "自定义运镜", en: "Custom camera move" },
  transition: { zh: "其他转场", en: "Other transition" },
  videoProvider: { zh: "其他视频服务", en: "Other video service" },
  mediaModel: { zh: "其他模型", en: "Other model" },
};
const DEFAULT_FALLBACK: Term = { zh: "其他", en: "Other" };

function enumKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function enumTerm(kind: C2dEnumKind, value: string): Term | null {
  const key = enumKey(value);
  const patterns = PATTERN_TABLES[kind];
  if (patterns) return patterns.find(([re]) => re.test(key))?.[1] ?? null;
  return ENUM_TABLES[kind]?.[key] ?? null;
}

/** True when `value` has its own label for `kind` (so callers can hide values that would only show the fallback). */
export function hasEnumLabel(kind: C2dEnumKind, value: unknown): boolean {
  const raw = str(value);
  return Boolean(raw) && (hasChinese(raw) || enumTerm(kind, raw) !== null);
}

/**
 * Readable label of a raw enum value, e.g. enumLabel("cameraMove", "lead_dolly_backward") → 「后退跟拍」.
 * A value that is already Chinese comes back unchanged; an empty value → 「未记录」; an unknown value → a neutral
 * word (「自定义运镜」 for camera moves, 「其他转场」, 「其他视频服务」, 「其他模型」, else 「其他」), never the raw value.
 * Keep the raw value in a title attribute for support.
 */
export function enumLabel(kind: C2dEnumKind, value: unknown, lang: C2dLang = currentC2dLang()): string {
  const raw = str(value);
  if (!raw) return ID_TERMS.notRecorded[lang];
  if (hasChinese(raw)) return raw;
  return (enumTerm(kind, raw) ?? FALLBACK[kind] ?? DEFAULT_FALLBACK)[lang];
}

// ---- 02A asset cards and 05 scene-editor notes ----

// 02A card ids (sidecar card_ops.py): CHAR_<id>_front / _sheet, SCENE_<sceneId>_master, PROP_<id>_master, VOICE_<id>,
// AUDIO_room_tone_<cluster>, MASTER_TRACK_<id>, GLOBAL_STYLE_REF / STYLE_global_anchor.
const assetCardKinds: [RegExp, Term][] = [
  [/^CHAR_/i, { zh: "角色", en: "Character" }],
  [/^SCENE_/i, { zh: "场景", en: "Scene" }],
  [/^PROP_/i, { zh: "道具", en: "Prop" }],
  [/^(?:GLOBAL_STYLE_REF$|STYLE_)/i, { zh: "画风", en: "Style" }],
  [/^VOICE_/i, { zh: "声线", en: "Voice" }],
  [/^AUDIO_room_tone/i, { zh: "环境底噪", en: "Room tone" }],
  [/^MASTER_TRACK_/i, { zh: "歌曲母带", en: "Song master" }],
];

/**
 * Short label of a 02A card from its id alone, for when the card itself is not on the canvas (e.g. in a collapsed
 * group): CHAR_mia_front → 「角色」, SCENE_S01_master → 「场景 · 第 1 场」, unknown → 「素材」. Keep the id in a title.
 */
export function assetCardLabel(cardId: string | null | undefined, lang: C2dLang = currentC2dLang()): string {
  const raw = str(cardId);
  const kind = assetCardKinds.find(([re]) => re.test(raw))?.[1] ?? { zh: "素材", en: "Asset" };
  const scene = /^SCENE_(.+)_master$/i.exec(raw)?.[1];
  return scene && SCENE_RE.test(scene) ? `${kind[lang]} · ${sceneLabel(scene, null, lang)}` : kind[lang];
}

// 05 scene editor note layers (engine lib/c2d/editing/scene_cut/notes.py ROOT_CAUSE_LAYERS): where a flaw comes from.
const sceneEditLayers = table([
  [["none"], { zh: "不用返工", en: "No rework" }],
  [["stage05_editing"], { zh: "剪辑可处理", en: "Fixable in the edit" }],
  [["opening_or_ref_image"], { zh: "开端图或参考图", en: "Opening frame or reference image" }],
  [["prompt"], { zh: "视频提示词", en: "Video prompt" }],
  [["stage03_previs"], { zh: "白模预演", en: "Blockout previs" }],
]);

/**
 * Root-cause layer of a 05 scene-editor note, also read from a regen reason `scene_editor_note:<layer>`:
 * prompt → 「视频提示词」. Unknown → 「其他原因」 (the raw value belongs in a title).
 */
export function sceneEditLayerLabel(layer: string | null | undefined, lang: C2dLang = currentC2dLang()): string {
  const key = str(layer).replace(/^scene_editor_note:/, "");
  return (sceneEditLayers[key] ?? { zh: "其他原因", en: "Other cause" })[lang];
}

/**
 * The cause of a 05 re-shoot flag (a decision's regen_reason): the layer label for the scene editor's
 * `scene_editor_note:<layer>`, an editor's Chinese words as they are, else "" (program reasons are in English).
 */
export function regenCauseLabel(reason: string | null | undefined, lang: C2dLang = currentC2dLang()): string {
  const raw = str(reason);
  return raw.startsWith("scene_editor_note:") ? sceneEditLayerLabel(raw, lang) : hasChinese(raw) ? raw : "";
}
