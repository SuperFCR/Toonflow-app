import { toRelativeApiUrl } from "./c2dClient";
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
/**
 * Why a shot's camera cannot be hand-set. v4_previs comes only from sidecars older than the V4 camera edit; newer ones
 * send the v4_snapshot_* / v4_oner_span codes for a Stage 03 V4 previs instead.
 */
export type CameraEditReason =
  | "not_web"
  | "overlay"
  | "level_l1_l2"
  | "no_stage03"
  | "v4_previs"
  | "v4_snapshot_missing"
  | "v4_snapshot_stale"
  | "v4_snapshot_mismatch"
  | "v4_oner_span"
  | "v4_unit_not_cached";
/** V4 previs reasons a free 「准备调机位」 (POST previsSnapshot) clears; trumanMapStatus.unavailableCode uses them too. */
export const CAMERA_PREPARE_REASONS: readonly string[] = ["v4_snapshot_missing", "v4_snapshot_stale"];
export function needsCameraPrepare(reason: string | null | undefined) {
  return Boolean(reason) && CAMERA_PREPARE_REASONS.includes(reason!);
}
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
  engine?: string;
  unavailableCode?: string | null;
  unavailableReason?: string | null;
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
  // 「调机位」 opens the scene's layout board (TrumanMap) on this shot; the desk stays as 「3D 运镜台（高级）」.
  cameraDesk: { zh: "调机位", en: "Adjust camera" },
  cameraBoardTip: {
    zh: "在场景布局板里打开这一场，选中这个镜头（免费，不调用大模型）；关闭布局板时可以把改过的运镜写回预演",
    en: "Opens this scene's layout board on this shot (free, no LLM); when you close the board you can write changed camera moves back to the previs",
  },
  cameraBoardMissing: {
    zh: "03 预演里找不到这个镜头所在的场，打不开场景布局板；可以用「3D 运镜台（高级）」调机位",
    en: "This shot's scene is not in the 03 previs, so the layout board cannot open; use \"3D camera desk (advanced)\" instead",
  },
  cameraDeskTitle: { zh: "3D 运镜台（高级）", en: "3D camera desk (advanced)" },
  cameraDeskTip: {
    zh: "逐个关键帧手动设定这一镜的机位路线，应用后重做白模（免费）",
    en: "Set this shot's camera path keyframe by keyframe; applying redoes the blockout (free)",
  },
  fixSegment: { zh: "返修本段", en: "Revise segment" },
  cameraEditUnavailable: { zh: "调机位不可用", en: "Camera edit unavailable" },
  // 「准备调机位」 (POST previsSnapshot): a Stage 03 V4 previs needs it once before its cameras can be edited.
  // Button text stays a short verb + object (glossary rule_names); free / no AI is said in the tooltip.
  cameraPrepare: { zh: "准备调机位", en: "Prepare camera edit" },
  cameraPrepareTip: {
    zh: "从 03 已交付的结果整理出调机位要用的数据：免费，不调用 AI，不重新渲染，只写一个文件",
    en: "Builds the camera-edit data from the delivered 03 result: free, no AI, no re-render, writes one file",
  },
  cameraPrepareRunning: { zh: "正在准备调机位…", en: "Preparing camera editing…" },
  cameraPrepareDone: { zh: "已准备好调机位，可以调 {n} 个镜头", en: "Camera editing is ready for {n} shots" },
  cameraPrepareFailed: { zh: "准备调机位没做成", en: "Preparing camera editing failed" },
  cameraSource: { zh: "机位来源", en: "Camera source" },
  applyFree: { zh: "应用并更新预演", en: "Apply & update previs" },
  clearFree: { zh: "恢复自动机位", en: "Reset to auto camera" },
  markedCallsHint: {
    zh: "以下段已有生成视频：{calls}。更新预演后将标为「条件已变·待人工确认」，当前不重拍、不计费。后续运行「全流程出片」会自动重拍，也可通过「返修本段」单独处理。",
    en: "These segments already have videos: {calls}. After updating the previs they are marked \"conditions changed, awaiting confirmation\"; nothing is re-shot or billed now. \"Full production\" re-shoots them later, or use \"Revise segment\" for one.",
  },
  draftVideoDropped: {
    zh: "按此轨迹调整后，本段预演视频不送入视频模型（整段仅用参考静帧）",
    en: "With this path the blockout video is not sent to the video model (the whole segment uses stills only)",
  },
  quotaNotReset: { zh: "每段最多生成 {max} 条，人工修改不重置已用次数", en: "At most {max} takes per segment; a manual fix does not reset the count" },
  inexactImpact: { zh: "至少影响以下段；AI 重规划若扩大影响范围，将暂停并再次确认", en: "At least these segments; if AI re-plan widens the scope, it stops and asks again" },
  costUnknown: { zh: "费用未知", en: "Cost unknown" },
  sceneReviewButton: { zh: "AI 复查本场", en: "AI review scene" },
  sceneReviewRunning: { zh: "复查中…", en: "Reviewing…" },
  sceneReviewConfirm: {
    zh: "将调用大模型复查本场（{scene}）预演（仅消耗模型额度，不触发视频生成）。若画面未变将沿用上次结论，是否继续？",
    en: "This asks the LLM to review the previs of this scene ({scene}) (no video cost). If images did not change since the last review, the last verdict is kept without a call. Continue?",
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
  pending: { zh: "机位：手动·待更新预演", en: "Camera: manual, previs pending" },
  applied: { zh: "机位：手动·已生效", en: "Camera: manual, active" },
  stale: { zh: "机位：手动·已失效", en: "Camera: manual, outdated" },
};

export const cameraEditReasonTerms: Record<CameraEditReason, Term> = {
  not_web: { zh: "暂不支持：当前项目的预演由旧版生成，暂不支持调机位", en: "Not supported: this project's previs was made the older way, so the camera can't be edited" },
  overlay: { zh: "暂不支持：当前为只读存档，不可直接修改", en: "Not supported: this is a read-only archive" },
  level_l1_l2: { zh: "本镜由文字提示词控制，预演机位不参与视频生成，调整机位无效", en: "This shot is controlled by text only; its previs does not affect video, so camera edit has no effect" },
  no_stage03: { zh: "尚未生成 03 预演", en: "No 03 previs yet" },
  v4_previs: { zh: "暂不支持：当前项目的预演由新版引擎生成，暂不支持调机位", en: "Not supported yet: this project's previs was made by the new engine, whose camera can't be edited yet" },
  v4_snapshot_missing: {
    zh: "这个项目的 03 是 V4 预演，调机位前要先准备一次（免费，不调用 AI）",
    en: "This project's 03 is a V4 previs: prepare it once before editing cameras (free, no AI)",
  },
  v4_snapshot_stale: { zh: "03 已重新生成，需要重新准备调机位", en: "03 was made again: prepare camera editing again" },
  v4_snapshot_mismatch: {
    zh: "这一镜和已交付的 03 结果对不上，暂不能调机位，重跑 03 后可调",
    en: "This shot does not match the delivered 03 result, so its camera can't be edited until 03 runs again",
  },
  v4_oner_span: { zh: "这一镜属于一镜到底段，暂不支持调机位", en: "This shot is part of a one-take span; its camera can't be edited" },
  v4_unit_not_cached: {
    zh: "03 交付时这一段没通过审查、AI 方案没有存下来，要重出这一段的 03 才能调机位",
    en: "This unit did not pass review on 03 delivery so its AI plan was not cached; re-run 03 for this unit to edit its camera",
  },
};

// not_web also covers old offline preview projects (written by the removed offline mode), which are not Blender.
const studioPreviewNotWeb: Term = {
  zh: "暂不支持：当前为旧版示意内容，仅支持查看，不支持调机位",
  en: "Not supported: this is old sample content; it can only be viewed and the camera can't be edited",
};

export const cameraStaleReasonTerms: Record<string, Term> = {
  spec_changed: { zh: "02B 分镜已改", en: "The 02B shot changed" },
  scene_changed: { zh: "场景或人物走位已变", en: "The scene or blocking changed" },
  shot_missing: { zh: "镜头已不存在", en: "The shot no longer exists" },
  level_not_rendered: { zh: "这一镜已改成只用文字控制，白模不再影响视频", en: "The shot is now controlled by text only; its blockout no longer reaches the video" },
  invalid: { zh: "记录不合法", en: "Invalid record" },
  // Stage 03 V4 previs (lib/c2d/stage03_previs/v4_camera_common.stale_reason).
  fov_out_of_range: { zh: "视角超出 03 支持的范围", en: "The field of view is outside what 03 supports" },
  v4_oner_span: { zh: "这一镜属于一镜到底段", en: "The shot is part of a one-take span" },
  ai_repaired: { zh: "03 的自动修复改动了这一镜的机位", en: "03's automatic repair changed this shot's camera" },
};

export const cameraSourceTerms: Record<WhiteboxCameraSource | CameraPatchSource, Term> = {
  auto: { zh: "自动机位", en: "Automatic" },
  user_patch: { zh: "手动机位", en: "Manual camera" },
  desk: { zh: "3D 运镜台或场景布局板", en: "3D camera desk or layout board" },
  ai_replan_note: { zh: "AI 重规划", en: "AI re-plan" },
};

export const rendererTerms: Record<WhiteboxRenderer, Term> = {
  web: { zh: "Web 预演", en: "Web previs" },
  blender: { zh: "旧版预演", en: "Legacy previs" },
  studio_preview: { zh: "旧版示意内容", en: "Legacy sample content" },
};

export const notRenderedTerms: Record<WhiteboxNotRenderedReason, Term> = {
  l1_l2: { zh: "本镜由文字提示词控制，无预演画面", en: "Controlled by text only: no previs" },
  video_suppressed: { zh: "存在几何异常，预演视频已停用", en: "Previs video disabled (geometry issue)" },
  missing_files: { zh: "预演文件缺失", en: "Previs files missing" },
  no_stage03: { zh: "尚未生成 03 预演", en: "No 03 previs yet" },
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
  // Stage 03 V4 Tier-1 hard gates (lib/c2d/previs/v4_camera_apply.py GATE_LABELS).
  camera_in_wall: { zh: "机位穿墙或穿进物体里", en: "Camera inside wall or object" },
  camera_flicker_yaw_snap: { zh: "镜头朝向瞬间跳变", en: "Camera yaw snap flicker" },
  camera_whip: { zh: "摇镜过快甩镜头", en: "Camera whip too fast" },
  fov_jump: { zh: "视角突变", en: "FOV jump" },
  non_finite_value: { zh: "机位参数异常", en: "Non-finite camera value" },
  merged_actor_penetration: { zh: "人物穿模", en: "Merged actor penetration" },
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
  const rel = (u: string | null | undefined) => toRelativeApiUrl(u ?? null);
  const none: BeatMedia = { kind: "none", reason: wb?.notRenderedReason ?? null, plateUrl: rel(wb?.plate?.url) };
  if (wb && !wb.rendered) return none;
  if (wb?.video?.url) {
    const v = wb.video;
    return { kind: "video", url: rel(v.url) ?? v.url, segment: v.wholeFile ? null : { t0: v.t0, t1: v.t1 }, callId: v.callId, approx: v.approx };
  }
  if (wb?.still?.url) return { kind: "image", url: rel(wb.still.url) ?? wb.still.url };
  const draft = rel(beat.draftMediaUrl);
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
