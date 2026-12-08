import { currentC2dLang } from "./c2dLang";
import { callLabel, type C2dOrder } from "./c2dLabels";
import type { VideoSegment } from "./useVideoSegment";

// Stage 03 whitebox fields the Code2Verse Studio sidecar adds to graph.beats02b[i].whitebox and graph.whitebox.
// Older sidecars send neither, so every consumer must work without them.

/** studio_preview only labels old projects that the removed offline mode wrote (D7); nothing new is made with it. */
export type WhiteboxRenderer = "web" | "blender" | "studio_preview";
export type WhiteboxNotRenderedReason = "l1_l2" | "video_suppressed" | "missing_files" | "no_stage03";
export type WhiteboxIssueStage = "pre" | "post" | "review";
export type WhiteboxIssueSeverity = "error" | "warn";
export type WhiteboxSegmentSource = "draft_manifest" | "stage03_plan" | "rebuilt_from_shot_specs" | "legacy_names";

export type WhiteboxMedia = { rel: string; url: string };
export type WhiteboxVideo = WhiteboxMedia & {
  callId: string;
  /** This shot's range inside the call video file, seconds. */
  t0: number;
  t1: number;
  wholeFile: boolean;
  approx: boolean;
};
export type WhiteboxGodview = WhiteboxMedia & { location: string };
export type WhiteboxCameraPrimitive = { op: string; [field: string]: unknown };
export type WhiteboxCameraSource = "auto" | "user_patch";
export type WhiteboxCamera = {
  sourceMove: string;
  sourceMotion: string;
  primitives: WhiteboxCameraPrimitive[];
  newTerm: boolean;
  note: string;
  measuredText: string;
  /** Chinese reading of measuredText; null when it does not follow the known templates, missing on older sidecars. */
  measuredTextZh?: string | null;
  /** Missing on sidecars without hand-set camera paths. */
  cameraSource?: WhiteboxCameraSource;
};
export type WhiteboxIssue = { code: string; severity: WhiteboxIssueSeverity; stage: WhiteboxIssueStage; entity: string | null; detail: string };
export type WhiteboxAutoCorrection = { action: string; factor: number | null };

export type CameraEditState = "none" | "pending" | "applied" | "stale";
export type CameraEditReason = "not_web" | "overlay" | "level_l1_l2" | "no_stage03" | "v4_previs";
export type CameraPatchSource = "desk" | "ai_replan_note";
/** Hand-set camera path of one shot (Stage 03 patch file vs. the rendered whitebox). */
export type BeatCameraEdit = {
  supported: boolean;
  reason: CameraEditReason | null;
  state: CameraEditState;
  source: CameraPatchSource | null;
  note: string;
  updatedAt: string | null;
  patchSha: string | null;
  keyframeCount: number;
  staleReason: string | null;
};

export type SceneReviewState = "pending" | "passed" | "blocked" | "unavailable" | "none";
/**
 * B13: the semantic review of the beat's scene (web whitebox only). After a hand-set camera apply the scene is
 * "pending" (待复审): the gate does not review it by itself; the user asks for it (calls the LLM).
 */
export type BeatSceneReview = {
  sceneId: string;
  state: SceneReviewState;
  label: string | null;
  pending: boolean;
  pendingSince: string | null;
  lastVerdict: "passed" | "blocked" | "unavailable" | null;
  lastReason: string;
  message: string;
  canRequest: boolean;
};

export type BeatWhitebox = {
  renderer: WhiteboxRenderer | null;
  controlLevel: "L1" | "L2" | "L3" | "L4" | null;
  rendered: boolean;
  notRenderedReason: WhiteboxNotRenderedReason | null;
  video: WhiteboxVideo | null;
  still: WhiteboxMedia | null;
  stillEnd: WhiteboxMedia | null;
  plate: WhiteboxMedia | null;
  godview: WhiteboxGodview | null;
  allowDraftVideo: boolean | null;
  camera: WhiteboxCamera | null;
  issues: WhiteboxIssue[];
  autoCorrected: WhiteboxAutoCorrection[];
  /** The 04 call that holds this shot; missing on older sidecars. */
  callId?: string | null;
  cameraEdit?: BeatCameraEdit | null;
  /** Missing on sidecars without B13. */
  sceneReview?: BeatSceneReview | null;
};

export type GraphWhitebox = {
  renderer: WhiteboxRenderer | null;
  segmentSource: WhiteboxSegmentSource | null;
  godviews: WhiteboxGodview[];
  contact: WhiteboxMedia | null;
  newTermShotIds: string[];
  issueTotals: { error: number; warn: number };
};

/** Media fields of a beat; `whitebox` and `draftMediaSegment` are missing on older sidecars. */
export type BeatMediaFields = {
  draftMediaRel?: string | null;
  draftMediaUrl?: string | null;
  draftMediaSegment?: [number, number] | null;
  whitebox?: BeatWhitebox | null;
};

// ---- Glossary: one zh/en table so the i18n work can switch languages without touching the components. ----

export type WhiteboxLang = "zh" | "en";
export const DEFAULT_WHITEBOX_LANG: WhiteboxLang = "zh";
// Helpers below default to the host language (c2dLang: English for an English host, else Chinese).
const hostLang = (): WhiteboxLang => currentC2dLang();
type Term = Record<WhiteboxLang, string>;

export const whiteboxTerms = {
  whitebox: { zh: "白模", en: "Blockout" },
  details: { zh: "白模详情", en: "Blockout details" },
  segment: { zh: "本镜片段", en: "This shot's segment" },
  still: { zh: "开场静帧", en: "Blockout still (start)" },
  stillEnd: { zh: "收尾静帧", en: "Blockout still (end)" },
  plate: { zh: "空场底图", en: "Background plate" },
  godview: { zh: "俯视图", en: "Top view" },
  cameraText: { zh: "分镜里写的运镜", en: "Camera move in the storyboard" },
  cameraPrimitives: { zh: "运镜拆解", en: "Camera steps" },
  newTerm: { zh: "自定义运镜", en: "Custom camera move" },
  measured: { zh: "实测运镜", en: "Measured camera" },
  measuredOriginal: { zh: "写进视频提示词的是这段英文原文：", en: "" },
  note: { zh: "换算说明", en: "Translation note" },
  issues: { zh: "几何问题", en: "Geometry issues" },
  autoCorrected: { zh: "已自动修正", en: "Auto-corrected" },
  noIssues: { zh: "没有几何问题", en: "No geometry issues" },
  moreIssues: { zh: "共 {n} 条，详见白模详情", en: "{n} in total, see Blockout details" },
  wholeFile: { zh: "整段", en: "whole clip" },
  approx: { zh: "约", en: "about" },
  seconds: { zh: "秒", en: "s" },
  cameraDesk: { zh: "手控运镜", en: "Hand-set camera" },
  fixSegment: { zh: "修这一段", en: "Fix this segment" },
  cameraEditUnavailable: { zh: "手控运镜不可用", en: "Hand-set camera unavailable" },
  cameraSource: { zh: "机位来源", en: "Camera source" },
  applyFree: { zh: "按新轨迹重做预演（免费，不调用大模型）", en: "Redo the previs with this path (free, no AI)" },
  clearFree: { zh: "回到自动机位（免费，不调用大模型）", en: "Back to the automatic camera (free, no AI)" },
  markedCallsHint: {
    zh: "这些段已有生成视频：{calls}。重做预演后它们会标为『条件已变·待人工确认』，现在不重拍，也不花钱。之后点「一键出片」会自动重拍它们（付费，先估价确认）；也可以用『修这一段』单独处理。",
    en: "These segments already have videos: {calls}. After the previs is redone they are marked \"conditions changed, awaiting your confirmation\"; nothing is re-shot or paid now. \"Make the film\" re-shoots them later (paid, estimate first); or use \"Fix this segment\" for one of them.",
  },
  draftVideoDropped: {
    zh: "这样改后，这一段的白模视频不会交给视频模型（整段只用静帧）",
    en: "With this path the blockout video is not sent to the video model (the whole segment uses stills only)",
  },
  quotaNotReset: { zh: "每段最多拍 {max} 条，人工修改不会重置已拍的条数", en: "At most {max} takes per segment; a manual fix does not reset the count" },
  inexactImpact: { zh: "至少这些段；AI 规划完若范围变大，会停下来再问你", en: "At least these segments; if the AI re-plan widens the scope, it stops and asks again" },
  costUnknown: { zh: "费用未知", en: "Cost unknown" },
  sceneReviewButton: { zh: "大模型复查本场白模（调用大模型）", en: "AI review of this scene's blockout (calls the LLM)" },
  sceneReviewRunning: { zh: "复查中…", en: "Reviewing…" },
  sceneReviewConfirm: {
    zh: "将调用大模型复查这一场（{scene}）的白模（不花视频钱）。画面与上次审查相同时沿用上次结论，不调用。继续吗？",
    en: "This asks the LLM to review the blockout of this scene ({scene}) (no video cost). If the images did not change since the last review, the last verdict is kept without a call. Continue?",
  },
} satisfies Record<string, Term>;

export const sceneReviewStateTerms: Record<SceneReviewState, Term> = {
  pending: { zh: "待复审", en: "Review pending" },
  passed: { zh: "审查通过", en: "Review passed" },
  blocked: { zh: "审查未通过", en: "Review failed" },
  unavailable: { zh: "审查无结论", en: "No review verdict" },
  none: { zh: "未审查", en: "Not reviewed" },
};

export const cameraEditStateTerms: Record<CameraEditState, Term> = {
  none: { zh: "机位：自动", en: "Camera: automatic" },
  pending: { zh: "机位：手控·待重做预演", en: "Camera: hand-set, previs not redone yet" },
  applied: { zh: "机位：手控·已生效", en: "Camera: hand-set, in effect" },
  stale: { zh: "机位：手控·已失效（分镜或场景改了）", en: "Camera: hand-set, outdated (the storyboard or the scene changed)" },
};

export const cameraEditReasonTerms: Record<CameraEditReason, Term> = {
  not_web: { zh: "暂不支持：这个作品的白模是旧方式做的，不能手控运镜", en: "Not supported: this work's blockout was made the older way, so the camera can't be hand-set" },
  overlay: { zh: "暂不支持：这是只读存档，不能直接改", en: "Not supported: this is a read-only archive" },
  level_l1_l2: { zh: "这一镜只用文字控制，白模不影响视频，改机位没有效果", en: "This shot is controlled by text only; its blockout does not reach the video, so a camera edit has no effect" },
  no_stage03: { zh: "还没有 03 白模", en: "No blockout yet" },
  v4_previs: { zh: "暂不支持：这个作品的白模是新版预演做的，3D 预演台还不能改机位", en: "Not supported yet: this work's blockout was made by the new previs, which the 3D camera desk cannot edit yet" },
};

// not_web also covers old offline preview projects (written by the removed offline mode), which are not Blender.
const studioPreviewNotWeb: Term = {
  zh: "暂不支持：这是旧版示意内容（不是真实生成），只能查看，不能手控运镜",
  en: "Not supported: this is old sample content (not really generated); it can only be viewed and the camera can't be hand-set",
};

export const cameraStaleReasonTerms: Record<string, Term> = {
  spec_changed: { zh: "02B 分镜已改", en: "The 02B shot changed" },
  scene_changed: { zh: "场景或人物走位已变", en: "The scene or blocking changed" },
  shot_missing: { zh: "镜头已不存在", en: "The shot no longer exists" },
  level_not_rendered: { zh: "这一镜已改成只用文字控制，白模不再影响视频", en: "The shot is now controlled by text only; its blockout no longer reaches the video" },
  invalid: { zh: "记录不合法", en: "Invalid record" },
};

export const cameraSourceTerms: Record<WhiteboxCameraSource | CameraPatchSource, Term> = {
  auto: { zh: "自动", en: "Automatic" },
  user_patch: { zh: "手控运镜", en: "Hand-set camera" },
  desk: { zh: "3D 预演台", en: "3D previs stage" },
  ai_replan_note: { zh: "一句话 AI 重规划", en: "AI re-plan from a note" },
};

export const rendererTerms: Record<WhiteboxRenderer, Term> = {
  web: { zh: "新版白模", en: "Current blockout" },
  blender: { zh: "旧版白模", en: "Older blockout" },
  studio_preview: { zh: "旧版示意内容（不是真实生成）", en: "Old sample content (not really generated)" },
};

export const notRenderedTerms: Record<WhiteboxNotRenderedReason, Term> = {
  l1_l2: { zh: "这一镜只用文字控制，没有白模", en: "Controlled by text only: no blockout" },
  video_suppressed: { zh: "几何问题，白模视频已停用", en: "Blockout video disabled (geometry issue)" },
  missing_files: { zh: "白模文件缺失", en: "Blockout files missing" },
  no_stage03: { zh: "还没有 03 白模", en: "No blockout yet" },
};

export const issueStageTerms: Record<WhiteboxIssueStage, Term> = {
  pre: { zh: "渲染前", en: "Before render" },
  post: { zh: "渲染后", en: "After render" },
  review: { zh: "审查", en: "Review" },
};

export const issueSeverityTerms: Record<WhiteboxIssueSeverity, Term> = {
  error: { zh: "错误", en: "Error" },
  warn: { zh: "提醒", en: "Warning" },
};

export const primitiveOpTerms: Record<string, Term> = {
  place: { zh: "机位", en: "Place" },
  move: { zh: "移动", en: "Move" },
  follow: { zh: "跟随", en: "Follow" },
  turn: { zh: "摇镜", en: "Turn" },
  orbit: { zh: "环绕", en: "Orbit" },
  lens: { zh: "焦距", en: "Lens" },
  shake: { zh: "晃动", en: "Shake" },
  compose: { zh: "构图", en: "Compose" },
  segments: { zh: "分段", en: "Segments" },
};

// Enum values that appear inside camera primitives; entity IDs and unknown values are shown as they are.
export const primitiveValueTerms: Record<string, Term> = {
  towards: { zh: "靠近", en: "towards" },
  away: { zh: "远离", en: "away" },
  left: { zh: "向左", en: "left" },
  right: { zh: "向右", en: "right" },
  up: { zh: "向上", en: "up" },
  down: { zh: "向下", en: "down" },
  track: { zh: "盯住目标", en: "track" },
  roll_left: { zh: "向左倾斜", en: "roll left" },
  roll_right: { zh: "向右倾斜", en: "roll right" },
  clockwise: { zh: "顺时针", en: "clockwise" },
  counterclockwise: { zh: "逆时针", en: "counterclockwise" },
  small: { zh: "小幅", en: "small" },
  medium: { zh: "中等", en: "medium" },
  large: { zh: "大幅", en: "large" },
  linear: { zh: "匀速", en: "linear" },
  smooth: { zh: "缓起缓停", en: "smooth" },
  tight: { zh: "紧跟", en: "tight" },
  loose: { zh: "松跟", en: "loose" },
  calm: { zh: "轻微", en: "calm" },
  normal: { zh: "一般", en: "normal" },
  tense: { zh: "剧烈", en: "tense" },
  center: { zh: "居中", en: "center" },
  left_third: { zh: "左三分之一", en: "left third" },
  right_third: { zh: "右三分之一", en: "right third" },
  zoom_in: { zh: "变焦推近", en: "zoom in" },
  zoom_out: { zh: "变焦拉远", en: "zoom out" },
  dolly_zoom: { zh: "滑动变焦", en: "dolly zoom" },
  focus: { zh: "转焦", en: "focus pull" },
  front: { zh: "正前", en: "front" },
  front_right: { zh: "右前", en: "front right" },
  back_right: { zh: "右后", en: "back right" },
  back: { zh: "正后", en: "back" },
  back_left: { zh: "左后", en: "back left" },
  front_left: { zh: "左前", en: "front left" },
  pov: { zh: "主观视角", en: "point of view" },
  shoulder: { zh: "过肩", en: "over the shoulder" },
  inside_back: { zh: "车内后排", en: "inside, from the back" },
  eye: { zh: "平视", en: "eye level" },
  low: { zh: "低机位", en: "low" },
  high: { zh: "高机位", en: "high" },
  overhead: { zh: "顶视", en: "overhead" },
};

// compose start_size / end_size; "medium" here is a shot size, not an amplitude.
export const primitiveSizeTerms: Record<string, Term> = {
  wide: { zh: "远景", en: "wide" },
  full: { zh: "全景", en: "full" },
  medium: { zh: "中景", en: "medium" },
  medium_close: { zh: "中近景", en: "medium close" },
  close: { zh: "近景", en: "close" },
  insert: { zh: "特写", en: "insert" },
};

export const issueCodeTerms: Record<string, Term> = {
  penetration: { zh: "穿模", en: "Objects pass through each other" },
  camera_penetration: { zh: "机位穿模", en: "Camera inside an object" },
  floor_penetration: { zh: "穿地", en: "Below the floor" },
  floating: { zh: "悬空", en: "Floating in the air" },
  unsupported_vehicle_mount_pose: { zh: "载具姿态不支持", en: "Pose on the vehicle not supported" },
  out_of_frame: { zh: "出画", en: "Out of frame" },
  occluded: { zh: "被遮挡", en: "Partly hidden" },
  fully_occluded: { zh: "完全遮挡", en: "Fully hidden" },
  reflection_out_of_range: { zh: "反射超出范围", en: "Reflection out of range" },
  actor_count: { zh: "人数不符", en: "Wrong number of people" },
  path_blocked: { zh: "路线受阻", en: "Path blocked" },
  axis_crossing: { zh: "越轴", en: "Camera crosses the action line" },
  destination_unreachable_in_time: { zh: "来不及到位", en: "Can't get there in time" },
  seat_occupied: { zh: "座位已占", en: "Seat already taken" },
  seat_defaulted: { zh: "座位取默认", en: "Seat picked by default" },
  unknown_shot_size: { zh: "未知景别", en: "Unknown shot size" },
  unknown_camera_angle: { zh: "未知机位角度", en: "Unknown camera angle" },
  subject_out_of_frame: { zh: "主体出画", en: "Subject out of frame" },
  reverse_motion: { zh: "运动反向", en: "Moves the wrong way" },
  unmeasurable_subject: { zh: "主体无法测量", en: "Subject can't be measured" },
  blank_frame: { zh: "空白帧", en: "Blank frame" },
  shot_size: { zh: "景别偏差", en: "Shot size off" },
  push_size_change: { zh: "推镜幅度偏差", en: "Push-in amount off" },
  pull_size_change: { zh: "拉镜幅度偏差", en: "Pull-out amount off" },
  dolly_zoom_scale_drift: { zh: "滑动变焦尺度漂移", en: "Dolly zoom size drifts" },
  crane_amplitude: { zh: "升降幅度偏差", en: "Crane height change off" },
  orbit_amplitude: { zh: "环绕幅度偏差", en: "Orbit amount off" },
  camera_pitch: { zh: "俯仰偏差", en: "Camera tilt off" },
  frustum_unresolved: { zh: "机位视野没算出来", en: "Camera view not worked out" },
  draft_actor_collision: { zh: "人物相撞", en: "People bump into each other" },
  // Blender geometry checks (stage03_previs/spatial_agent.py rule names); 生成段 = Segment (glossary).
  geo_tiny_static_subject: { zh: "主体太小又几乎不动", en: "Subject tiny and nearly still" },
  geo_dead_time: { zh: "画面停滞，机位和人物都几乎不动", en: "Nothing moves: camera and people nearly still" },
  geo_subject_screen_overlap: { zh: "主体在画面里叠在一起", en: "Subjects overlap on screen" },
  geo_first_frame_anomaly: { zh: "首帧跳变", en: "Jump on the first frame" },
  geo_adjacent_subshot_too_similar: { zh: "同一生成段里相邻镜头太像", en: "Next shot in the segment looks too similar" },
};

function pick(map: Record<string, Term>, key: string, lang: WhiteboxLang) {
  return map[key]?.[lang] ?? key;
}

export function wbTerm(key: keyof typeof whiteboxTerms, lang: WhiteboxLang = hostLang()) {
  return whiteboxTerms[key][lang];
}

/** The 「实测运镜」 text to show: the Chinese reading in a Chinese UI, else the English that the video prompt gets. */
export function measuredShown(text: string, textZh?: string | null, lang: WhiteboxLang = hostLang()) {
  return lang === "zh" && textZh ? textZh : text;
}

/** Hover text carrying the English original whenever the Chinese reading is the one shown. */
export function measuredOriginalTip(text: string, textZh?: string | null, lang: WhiteboxLang = hostLang()) {
  return lang === "zh" && textZh ? whiteboxTerms.measuredOriginal.zh + text : undefined;
}

export function rendererLabel(renderer: string, lang: WhiteboxLang = hostLang()) {
  return pick(rendererTerms, renderer, lang);
}

export function notRenderedLabel(reason: string, lang: WhiteboxLang = hostLang()) {
  return pick(notRenderedTerms, reason, lang);
}

export function issueStageLabel(stage: string, lang: WhiteboxLang = hostLang()) {
  return pick(issueStageTerms, stage, lang);
}

export function severityLabel(severity: string, lang: WhiteboxLang = hostLang()) {
  return pick(issueSeverityTerms, severity, lang);
}

/** Readable name of an issue code; unknown codes come back unchanged. */
export function issueLabel(code: string, lang: WhiteboxLang = hostLang()) {
  return pick(issueCodeTerms, code, lang);
}

export function cameraEditStateLabel(state: string, lang: WhiteboxLang = hostLang()) {
  return pick(cameraEditStateTerms, state, lang);
}

/** Why a shot's camera cannot be hand-set; pass the renderer so old offline preview projects are not called Blender. */
export function cameraEditReasonLabel(reason: string, renderer?: string | null, lang: WhiteboxLang = hostLang()) {
  if (reason === "not_web" && renderer === "studio_preview") return studioPreviewNotWeb[lang];
  return pick(cameraEditReasonTerms, reason, lang);
}

export function cameraStaleReasonLabel(reason: string, lang: WhiteboxLang = hostLang()) {
  return pick(cameraStaleReasonTerms, reason, lang);
}

export function sceneReviewStateLabel(state: string, lang: WhiteboxLang = hostLang()) {
  return sceneReviewStateTerms[state as SceneReviewState]?.[lang] ?? state;
}

export function cameraSourceLabel(source: string, lang: WhiteboxLang = hostLang()) {
  return pick(cameraSourceTerms, source, lang);
}

export function countIssues(issues: readonly WhiteboxIssue[] | null | undefined) {
  const counts = { error: 0, warn: 0 };
  for (const issue of issues ?? []) {
    if (issue.severity === "error") counts.error++;
    else counts.warn++;
  }
  return counts;
}

function primitiveValue(value: unknown, lang: WhiteboxLang, terms = primitiveValueTerms) {
  if (typeof value === "number") return String(Number(value.toFixed(2)));
  return typeof value === "string" ? pick(terms, value, lang) : JSON.stringify(value);
}

// Field pairs that read better as "from→to".
const RANGE_FIELDS: [string, string, string][] = [["start_mm", "end_mm", "mm"], ["start_size", "end_size", ""], ["focus_from", "focus_to", ""]];

function formatPrimitive(prim: WhiteboxCameraPrimitive, lang: WhiteboxLang): string {
  const name = pick(primitiveOpTerms, prim.op, lang);
  if (prim.op === "segments" && Array.isArray(prim.parts)) {
    const parts = prim.parts as { primitives?: WhiteboxCameraPrimitive[] }[];
    return `${name} ${parts.map((part, i) => `${i + 1}) ${formatPrimitives(part.primitives, lang)}`).join(" / ")}`;
  }
  const present = (v: unknown) => v !== undefined && v !== null && v !== "";
  const words: string[] = [];
  for (const [key, value] of Object.entries(prim)) {
    if (key === "op" || !present(value)) continue;
    const range = RANGE_FIELDS.find(([from, to]) => key === from || key === to);
    if (!range) {
      words.push(`${primitiveValue(value, lang)}${key.endsWith("_s") ? wbTerm("seconds", lang) : ""}`);
    } else if (key === range[0] || !present(prim[range[0]])) {
      const terms = range[0] === "start_size" ? primitiveSizeTerms : primitiveValueTerms;
      const [from, to] = [prim[range[0]], prim[range[1]]].map(v => (present(v) ? primitiveValue(v, lang, terms) : ""));
      words.push(`${from}${to ? `→${to}` : ""}${range[2]}`);
    }
  }
  return words.length ? `${name} ${words.join(" ")}` : name;
}

/** Short readable text for a list of camera primitives, e.g. "机位 A1 右前 平视 · 移动 靠近 小幅". */
export function formatPrimitives(prims: readonly WhiteboxCameraPrimitive[] | null | undefined, lang: WhiteboxLang = hostLang()) {
  return (prims ?? []).filter(p => p && typeof p.op === "string").map(p => formatPrimitive(p, lang)).join(" · ");
}

function seconds(t: number) {
  return String(Number(t.toFixed(2)));
}

/**
 * e.g. "第 3 段 · 约 1.2–3.4 秒". The segment is named with callLabel (pass `callOrder`, the call ids in film order,
 * for 「第 N 段」); the raw call id is never shown.
 */
export function segmentCaption(
  video: { callId?: string | null; t0: number; t1: number; wholeFile?: boolean; approx?: boolean; callOrder?: C2dOrder },
  lang: WhiteboxLang = hostLang(),
) {
  const range = video.wholeFile
    ? wbTerm("wholeFile", lang)
    : `${video.approx ? `${wbTerm("approx", lang)} ` : ""}${seconds(video.t0)}–${seconds(video.t1)} ${wbTerm("seconds", lang)}`;
  const name = callLabel(video.callId, video.callOrder, lang);
  return name ? `${name} · ${range}` : range;
}

export type BeatMedia =
  | { kind: "video"; url: string; segment: VideoSegment | null; callId: string | null; approx: boolean }
  | { kind: "image"; url: string }
  | { kind: "none"; reason: WhiteboxNotRenderedReason | null; plateUrl: string | null };

const VIDEO_PATH = /\.(?:mp4|webm|mov)(?:[?&#]|$)/i;

/**
 * What a card or player should show for a beat. A call video comes with this shot's range, or whole only when the
 * file is just this shot (wholeFile) or the sidecar is too old to say; otherwise it could open on another shot.
 * Shots that were not rendered never get a video. A video Stage 03 flagged (allowDraftVideo === false) is still shown,
 * since those are the shots most worth inspecting; whiteboxNotice() gives the warning to show next to it.
 */
export function resolveBeatMedia(beat: BeatMediaFields): BeatMedia {
  const wb = beat.whitebox;
  const none: BeatMedia = { kind: "none", reason: wb?.notRenderedReason ?? null, plateUrl: wb?.plate?.url ?? null };
  if (wb && !wb.rendered) return none;
  if (wb?.video?.url) {
    const v = wb.video;
    return { kind: "video", url: v.url, segment: v.wholeFile ? null : { t0: v.t0, t1: v.t1 }, callId: v.callId, approx: v.approx };
  }
  if (wb?.still?.url) return { kind: "image", url: wb.still.url };
  const draft = beat.draftMediaUrl;
  if (!draft) return none;
  if (!VIDEO_PATH.test(beat.draftMediaRel || draft)) return { kind: "image", url: draft };
  const seg = beat.draftMediaSegment;
  if (seg || !wb) {
    return { kind: "video", url: draft, segment: seg ? { t0: seg[0], t1: seg[1] } : null, callId: null, approx: false };
  }
  return none;
}

/**
 * Whether Stage 03 checked this shot's geometry, so that an empty issue list means "no geometry issues". The planner
 * writes allow_draft_video next to frustum_ok / physics_ok / geometry_warnings for each shot it checks: every shot on
 * web, only L3/L4 shots on Blender (L1/L2 go to skipped_l1_l2_shots), none on the old lazy L3/L4 route. So only a
 * boolean allowDraftVideo shows a check ran; the renderer or the control level alone does not.
 */
export function geometryCheckRan(wb: BeatWhitebox | null | undefined): boolean {
  return (wb?.renderer === "web" || wb?.renderer === "blender") && typeof wb.allowDraftVideo === "boolean";
}

/** Why a shot's whitebox is missing or must not be trusted: the not-rendered reason, or a shown video Stage 03 disabled. */
export function whiteboxNotice(wb: BeatWhitebox | null | undefined): WhiteboxNotRenderedReason | null {
  if (!wb) return null;
  return wb.notRenderedReason ?? (wb.allowDraftVideo === false && wb.video ? "video_suppressed" : null);
}
