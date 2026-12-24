import { c2dFormat, c2dLang, type C2dTerm } from "@code2verse/node-shared/c2dLang";

// zh/en labels of the Code2Verse stage bar (English terms from Code2Verse docs/c2d2v/glossary.yaml: 01 Script,
// 02A Assets, 02B Storyboard, 03 Blockout, 04 Video, 05 Final cut, 成片 = Final film, 场景框 = story frame).
// Follows the host language; Chinese by default.
const TERMS = {
  barAria: { zh: "Code2Verse 阶段与项目控制栏", en: "Code2Verse stages and project controls" },
  pickProject: { zh: "切换项目", en: "Switch project" },
  newScript: { zh: "新建项目", en: "New project" },
  stageTip: { zh: "{stage}：跳转到该阶段卡片（仅定位视图，不触发生成）", en: "{stage}: jump to this stage's cards (view only)" },
  stage01: { zh: "剧本", en: "Script" },
  stage02A: { zh: "资产", en: "Assets" },
  stage02B: { zh: "分镜", en: "Storyboard" },
  stage03: { zh: "预演", en: "Previs" },
  stage04: { zh: "视频", en: "Video" },
  stage05: { zh: "终剪", en: "Final cut" },
  todo: { zh: "待办", en: "To do" },
  todoTip: { zh: "打开待办：成片里还缺的画面和要你定的地方", en: "Open the to-do list: what the film still misses and what needs your decision" },
  noTodo: { zh: "没有待办", en: "Nothing to do" },
  running: { zh: "运行中", en: "Running" },
  view: { zh: "视图", en: "View" },
  viewTip: { zh: "展开或收起场景框、重排、连线方式、分镜连播", en: "Expand or collapse frames, re-layout, lines, animatic" },
  collapseAll: { zh: "收起全部", en: "Collapse all" },
  collapseAllTip: { zh: "收起全部场景框，查看全片结构", en: "Collapse every story frame to see the whole film" },
  expandAll: { zh: "展开全部", en: "Expand all" },
  expandAllTip: { zh: "展开全部场景框", en: "Expand every story frame" },
  expandAllTooMany: { zh: "超过 60 镜暂不支持全部展开，请逐场展开", en: "Over 60 shots: expand scenes individually" },
  animaticTip: { zh: "按顺序连续播放全部分镜", en: "Play every storyboard shot in order" },
  animatic: { zh: "分镜连播", en: "Animatic" },
  animaticTitle: { zh: "分镜连播", en: "Storyboard animatic" },
  animaticPosition: { zh: "全片 {i} / {n}", en: "{i} of {n}" },
  seconds: { zh: "{n} 秒", en: "{n}s" },
  audioTrail: { zh: "声音延后 {n} 秒", en: "L-Cut +{n}s" },
  audioTrailTip: { zh: "本镜声音延后 {n} 秒切入下一镜（L-Cut）", en: "This shot's sound trails {n}s into the next shot (L-cut)" },
  compileIssues: { zh: "{n} 处数据读取失败", en: "{n} read errors" },
  compileIssuesTip: {
    zh: "有 {n} 处数据读取失败，画布暂按缺失显示：{list}",
    en: "{n} parts could not be read and are shown as missing: {list}",
  },
  otherContent: { zh: "其他内容", en: "other content" },
  runButton: { zh: "开始制作", en: "Start production" },
  runButtonTip: {
    zh: "支持「全流程出片」或「先出预演」；执行前均先估价再确认",
    en: "Choose full production or previs first; estimated and confirmed before running",
  },
  readOnlyTip: {
    zh: "{who}正在运行本项目{stage}。运行期间卡片为只读状态，停止后可编辑。",
    en: "{who} is running this project{stage}. Cards are read-only while running; editable once stopped.",
  },
  readOnlyStage: { zh: "，当前进度「{stage}」", en: " (at \"{stage}\")" },
  whoStudio: { zh: "Studio 任务", en: "A Studio run" },
  whoCli: { zh: "命令行任务", en: "A command-line run" },
  whoJob: { zh: "Studio 任务「{title}」", en: "Studio job \"{title}\"" },
  whoJobUntitled: { zh: "Studio 后台任务", en: "A Studio job" },
  // The running tag (🔒 + this) and its hover card; the lock icon already says the cards are read-only.
  runTagCli: { zh: "命令行运行中", en: "Command-line run" },
  runTagStudio: { zh: "Studio 运行中", en: "Studio run" },
  runNow: { zh: "正在跑：{stage}", en: "Now running: {stage}" },
  runNowUnknown: { zh: "正在运行", en: "Running" },
  runElapsedUnderMinute: { zh: "已跑不到 1 分钟", en: "under a minute so far" },
  runElapsedMinutes: { zh: "已跑 {n} 分钟", en: "{n} min so far" },
  runElapsedHours: { zh: "已跑 {h} 小时 {m} 分钟", en: "{h} h {m} min so far" },
  runElapsedHoursOnly: { zh: "已跑 {h} 小时", en: "{h} h so far" },
  runRule: {
    zh: "运行期间卡片只能看、播放、对比；停下后可以改。画布会随运行自动更新。",
    en: "While it runs, cards can be viewed, played and compared; changes are possible once it stops. The canvas updates as the run goes.",
  },
  copyRunCommand: { zh: "复制运行命令", en: "Copy the run command" },
  copied: { zh: "已复制", en: "Copied" },
  copyFailed: { zh: "没能复制：浏览器不让访问剪贴板", en: "Could not copy: the browser blocked the clipboard" },
  runStartedCli: {
    zh: "有人从命令行开始运行这个项目，跑完前卡片只能看，画布会自动更新",
    en: "A command-line run started on this project; cards are read-only and the canvas updates automatically",
  },
  stop: { zh: "停止", en: "Stop" },
  offlineFound: { zh: "该项目包含旧版示意内容", en: "This project contains legacy sample content" },
  offlineCleanup: { zh: "清理旧版示意", en: "Clean up samples" },
  offlineCleanupConfirm: {
    zh: "将旧版示意内容移入备份并恢复正式生成结果；不调用模型、不计费，可在「返修记录」中撤销。",
    en: "Moves sample content to backup and restores generated results; no model calls, no cost, undoable in revision history.",
  },
  offlineCleanupStarted: { zh: "已开始清理，完成后画布将自动刷新", en: "Cleanup started; canvas refreshes when done" },
  offlineCleanupFailed: { zh: "清理失败", en: "Cleanup failed" },
  previsReady: { zh: "预演就绪 · 待调机位", en: "Previs ready · adjust cameras" },
  previsReadyTip: {
    zh: "预演已就绪，尚未拍摄视频。可点分镜卡的「调机位」在场景布局板里调整机位、关闭时写回预演，确认后点击「继续拍片」。",
    en: "previs is ready and nothing is filmed yet. Click \"Adjust camera\" on a storyboard card to adjust it on the layout board and write it back when you close the board, then click \"Continue filming\".",
  },
  startFilm: { zh: "继续拍片", en: "Continue filming" },
  runEnded: { zh: "上次运行：{state}", en: "Last run: {state}" },
  runStopped: { zh: "已停止", en: "stopped" },
  runFailed: { zh: "失败", en: "failed" },
  spendTip: {
    zh: "已花金额来自账本：现金 ${cash}；订阅额度 {subs} 笔（美元费用未知，非额外实付）；无金额记录记为未知，不按 0 计",
    en: "From the ledger: cash ${cash}; {subs} subscription records (USD unknown); unpriced records count as unknown, never $0",
  },
  relayoutTip: { zh: "按故事主线重排全部卡片并适配视野", en: "Lay out cards along the story and fit view" },
  relayout: { zh: "重排", en: "Re-layout" },
  assistant: { zh: "助手", en: "Assistant" },
  cancel: { zh: "取消", en: "Cancel" },
  relaidOut: { zh: "已按故事主线重排", en: "Laid out along the story" },
  projectSwitchFailed: { zh: "切换项目失败", en: "Could not switch project" },
  projectListFailed: { zh: "项目列表读取失败，请刷新重试", en: "Could not load projects; refresh to retry" },
  otherStep: { zh: "其他步骤", en: "Other step" },
  frameSwitchFailed: { zh: "切换场景框失败", en: "Could not change story frames" },
  jobFailed: { zh: "任务未完成", en: "Job did not finish" },
  jobCancelled: {
    zh: "已停止。已完成步骤已保留；已提交给视频服务的任务仍会计费。",
    en: "Stopped. Finished steps are kept; generations already submitted are still billed.",
  },
  withReason: { zh: "{label}：{reason}", en: "{label}: {reason}" },
  prevShot: { zh: "上一镜", en: "Previous shot" },
  nextShot: { zh: "下一镜", en: "Next shot" },
  play: { zh: "连播", en: "Play" },
  pause: { zh: "暂停", en: "Pause" },
  // Story canvas lines (the view cluster): smart = structure lines plus faint references a clicked card lights up.
  edgeModeTip: {
    zh: "画布连线：智能连线只常显结构线，点卡片照亮它的上下游；全部连线全部显示；隐藏连线都不显示",
    en: "Canvas lines: Smart lines shows structure lines and lights a clicked card's upstream and downstream; All lines shows every line; Hide lines shows none",
  },
  edgeSmart: { zh: "智能连线", en: "Smart lines" },
  edgeAll: { zh: "全部连线", en: "All lines" },
  edgeNone: { zh: "隐藏连线", en: "Hide lines" },
  listSep: { zh: "、", en: ", " },
  // 「准备调机位」 of a Stage 03 V4 previs (a story frame's button; free, no AI, no render).
  cameraPrepareRunning: { zh: "正在准备调机位（免费，不调用 AI）…", en: "Preparing camera editing (free, no AI)…" },
  cameraPrepareFailed: { zh: "准备调机位没做成", en: "Preparing camera editing failed" },
  // Write-back sheet: the board's camera moves of 03 shots, applied one by one through the desk's own apply.
  writeBackTitle: { zh: "{scene}：把布局板的运镜写回预演", en: "{scene}: write the board's camera moves back to previs" },
  writeBackReopenBoard: { zh: "返回布局板继续调", en: "Back to layout board" },
  writeBackGotIt: { zh: "知道了", en: "Got it" },
  writeBackStale: {
    zh: "这版布局板之后预演又更新过，有的镜头不能直接写回（下面会说明）。",
    en: "previs was updated after this board version, so some shots cannot be written back (see below).",
  },
  writeBackApproxOff: {
    zh: "用满 {n} 个关键帧仍和布局板差 {cm} 厘米、{deg} 度，比平时允许的大；可以在运镜台里细看后再写回",
    en: "Even with {n} keyframes it is {cm} cm and {deg}° off the board, more than usual; check it in the camera desk first",
  },
  writeBackRetimed: {
    zh: "时长没写回：布局板里这段是 {board} 秒，预演里是 {window} 秒；只写回预演这段时间里的运镜",
    en: "Timing not written back: on the board this is {board} s, in previs it is {window} s; only the move within the previs time is written back",
  },
  writeBackMeasured: { zh: "写回后：", en: "After write-back:" },
  writeBackIssues: { zh: "检查提示：", en: "Checks:" },
  writeBackDesk: { zh: "到运镜台里细看", en: "Check in the camera desk" },
  writeBackDeskTip: {
    zh: "不写回，把布局板的运镜放进这个镜头的运镜台草稿，在那里看过再应用",
    en: "Do not write back; put the board's move into this shot's camera desk draft to review and apply there",
  },
  writeBackDeskOpened: {
    zh: "已把布局板的运镜放进{shot}的运镜台草稿；其余镜头还没写回，再打开并关闭布局板会重新列出",
    en: "The board's move is now a camera desk draft of {shot}; the other shots were not written back and are listed again when you reopen and close the board",
  },
  writeBackSkip: { zh: "先不写回", en: "Not now" },
  writeBackApply: { zh: "写回选中的镜头", en: "Write back selected shots" },
  writeBackClose: { zh: "关闭", en: "Close" },
  writeBackWaiting: { zh: "等待中", en: "Waiting" },
  writeBackFailed: { zh: "{shot}没有写回：{reason}。后面的镜头没有动。", en: "{shot} was not written back: {reason}. The shots after it were left as they are." },
  writeBackFailedBare: { zh: "{shot}没有写回。后面的镜头没有动。", en: "{shot} was not written back. The shots after it were left as they are." },
} satisfies Record<string, C2dTerm>;

export type StageBarLabelKey = keyof typeof TERMS;

/** Label in the host language, with `{name}` placeholders filled. Reactive when read during render. */
export function stageBarLabel(key: StageBarLabelKey, values?: Record<string, string | number>): string {
  const text = TERMS[key][c2dLang.value];
  return values ? c2dFormat(text, values) : text;
}

const STAGE_LABEL_KEYS = { "01": "stage01", "02A": "stage02A", "02B": "stage02B", "03": "stage03", "04": "stage04", "05": "stage05" } as const;

/** Stage name from its id (01 / 02A / 02B / 03 / 04 / 05); a Chinese label stays, any other id → 「其他步骤」. */
export function stageName(id: string): string {
  const key = STAGE_LABEL_KEYS[id.toUpperCase() as keyof typeof STAGE_LABEL_KEYS];
  if (key) return stageBarLabel(key);
  return hasChinese(id) ? id : stageBarLabel("otherStep");
}

// ---- Readable labels for ids, enum values and errors ----
// A local copy of the parts of @code2verse/node-shared/c2dLabels the stage bar needs (the web app's typecheck resolves
// node-shared from the runtime checkout); keep the wording in step with it.

const HAN_RE = /\p{Script=Han}/u;
const SHOT_RE = /^B(\d+)_S(\d+)$/i;
const CALL_SHOTS_RE = /^C_(B\d+_S\d+(?:__B\d+_S\d+)*)$/i;
const NUMBERED_CALL_RE = /^(?:C_?(?:[A-Z]+_?)?|SEG_?)(\d+)([a-z]?)$/i;
const SCENE_RE = /^(?:L\d+)?(?:scene|sc|s)_?(\d+)$/i;

const ID_TERMS = {
  shot: { zh: "第 {n} 镜", en: "Shot {n}" },
  scene: { zh: "第 {n} 场", en: "Scene {n}" },
  sceneShot: { zh: "第 {scene} 场第 {shot} 镜", en: "Scene {scene}, shot {shot}" },
  beatShot: { zh: "第 {beat} 节拍第 {shot} 镜", en: "Beat {beat}, shot {shot}" },
  beatShots: { zh: "第 {beat} 节拍第 {shots} 镜", en: "Beat {beat}, shots {shots}" },
  call: { zh: "第 {n} 段", en: "Segment {n}" },
  listSep: { zh: "、", en: ", " },
} satisfies Record<string, C2dTerm>;

function idText(key: keyof typeof ID_TERMS, values: Record<string, string | number> = {}) {
  return c2dFormat(ID_TERMS[key][c2dLang.value], values);
}

/** True when the text contains Chinese characters. */
export function hasChinese(text: unknown): boolean {
  return typeof text === "string" && HAN_RE.test(text);
}

/** `B{kk}_S{nn}` ids → 「第 kk 节拍第 nn 镜」 (a beat is not a scene); null when one id has another shape. */
function beatShotsText(ids: string[]): string | null {
  const parts = ids.map(id => SHOT_RE.exec(id)).map(m => (m ? { beat: Number(m[1]), shot: Number(m[2]) } : null));
  if (!parts.length || parts.some(p => !p)) return null;
  const all = parts as { beat: number; shot: number }[];
  if (all.length === 1) return idText("beatShot", all[0]);
  if (all.every(p => p.beat === all[0].beat)) {
    const nums = all.map(p => p.shot);
    const consecutive = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
    return idText("beatShots", { beat: all[0].beat, shots: consecutive ? `${nums[0]}–${nums[nums.length - 1]}` : nums.join(idText("listSep")) });
  }
  return all.map(p => idText("beatShot", p)).join(idText("listSep"));
}

/** Scene id → 「第 1 场」 (S01 / scene_1 / L2S01); other shapes come back unchanged; empty → "". */
export function sceneLabel(id: string | null | undefined): string {
  const raw = (id ?? "").trim();
  const m = SCENE_RE.exec(raw);
  return m ? idText("scene", { n: Number(m[1]) }) : raw;
}

export type ShotRef = { shotId?: string | null; sceneId?: string | null };

/**
 * Shot label from the shots and their scenes in film order (graph.beats02b): 「第 4 场第 3 镜」 (counting that scene's
 * shots in film order, so a cross-cut keeps counting), 「第 12 镜」 when the scene id has no number. A shot that is not
 * in the list is named from its id (B06_S01 → 「第 6 节拍第 1 镜」), else the raw id; empty → "".
 */
export function shotLabel(id: string | null | undefined, shots: readonly ShotRef[] = []): string {
  const raw = (id ?? "").trim();
  if (!raw) return "";
  const i = shots.findIndex(s => (s.shotId ?? "").trim() === raw);
  if (i >= 0) {
    const scene = (shots[i].sceneId ?? "").trim();
    const m = SCENE_RE.exec(scene);
    if (!m) return idText("shot", { n: i + 1 });
    const nth = shots.slice(0, i + 1).filter(s => (s.sceneId ?? "").trim() === scene).length;
    return idText("sceneShot", { scene: Number(m[1]), shot: nth });
  }
  return beatShotsText([raw]) ?? raw;
}

/**
 * Segment (生成段) label from the call ids in film order (graph.calls04): 「第 3 段」. Otherwise numbered ids give their
 * number (C_SLICE_01 → 「第 1 段」) and shot-derived ids name their shots (C_B02_S04__B02_S05 → 「第 2 节拍第 4–5 镜」);
 * other shapes come back unchanged; empty → "".
 */
export function callLabel(id: string | null | undefined, order: readonly string[] = []): string {
  const raw = (id ?? "").trim();
  if (!raw) return "";
  const n = order.indexOf(raw);
  if (n >= 0) return idText("call", { n: n + 1 });
  const shots = CALL_SHOTS_RE.exec(raw);
  if (shots) return beatShotsText(shots[1].split("__")) ?? raw;
  const numbered = NUMBERED_CALL_RE.exec(raw);
  if (numbered) return idText("call", { n: `${Number(numbered[1])}${numbered[2].toLowerCase()}` });
  return raw;
}

function table(entries: [string[], C2dTerm][]): Record<string, C2dTerm> {
  const out: Record<string, C2dTerm> = {};
  for (const [keys, term] of entries) for (const key of keys) out[key] = term;
  return out;
}

function enumKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

// Same words as c2dWhitebox primitiveSizeTerms (wide 远景, full 全景, medium 中景, medium_close 中近景, close 近景).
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

const CUSTOM_MOVE: C2dTerm = { zh: "自定义运镜", en: "Custom camera move" };

/** Shot size (02B shotSize) in words: medium → 「中景」; Chinese stays; empty or unknown → "" (hide it). */
export function shotSizeLabel(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || hasChinese(raw)) return raw;
  return SHOT_SIZE[enumKey(raw)]?.[c2dLang.value] ?? "";
}

/** Camera move (02B cameraMotion) in words: lead_dolly_backward → 「后退跟拍」; unknown → 「自定义运镜」; empty → "". */
export function cameraMoveLabel(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || hasChinese(raw)) return raw;
  return (CAMERA_MOVE[enumKey(raw)] ?? CUSTOM_MOVE)[c2dLang.value];
}

// graph.compileIssues[].section (Code2Verse graph_compiler.py) → what a person calls that part of the project.
const COMPILE_SECTIONS: Record<string, C2dTerm> = {
  "02a": { zh: "资产", en: "Assets" },
  "05 effective_cut": { zh: "剪辑切点", en: "cut points" },
  "05 film_clip_facts": { zh: "成片片段信息", en: "film segment details" },
  "05 studio 切点": { zh: "在 Studio 里改的切点", en: "cut points changed in the Studio" },
  "05 剪辑决策表": { zh: "剪辑决策表", en: "edit decision list" },
  "05 final_checks": { zh: "成片检查结果", en: "film check results" },
};

/** A part of the project the sidecar could not read, in words (no section keys, no exception names). */
export function compileSectionLabel(section: unknown): string {
  const raw = typeof section === "string" ? section.trim() : "";
  const known = COMPILE_SECTIONS[raw.toLowerCase()];
  if (known) return known[c2dLang.value];
  if (hasChinese(raw)) return raw;
  const stage = /^(0[1-5][ab]?)(?:\s|$)/i.exec(raw)?.[1]?.toUpperCase();
  const other = stageBarLabel("otherContent");
  return stage && stage in STAGE_LABEL_KEYS ? `${stageName(stage)} ${other}` : other;
}

// A machine error code in front of the message (「stage02b_required: …」, 「model_lock_conflict: …」).
const ERROR_CODE_PREFIX_RE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+\s*:\s*/;

/**
 * A server or network message fit to show a person: Chinese and without request paths or HTTP codes, with a leading
 * error code and the quotes of a Python KeyError taken off. Anything else (English exceptions, 「请求 /api/c2d/… 失败
 * (HTTP 500)」) gives null and goes to the console for support.
 */
export function readableError(err: unknown): string | null {
  const raw = err instanceof Error ? err.message.trim() : typeof err === "string" ? err.trim() : "";
  if (!raw) return null;
  const text = raw.replace(ERROR_CODE_PREFIX_RE, "").replace(/^(['"])(.*)\1$/s, "$2").trim();
  if (hasChinese(text) && !/\/api\/|\bHTTP\s*\d{3}\b/i.test(text)) return text;
  console.warn("[c2d]", raw);
  return null;
}

/** 「{label}：{reason}」 when the error has a readable reason, else just the label. */
export function errorMessage(label: string, err: unknown): string {
  const reason = readableError(err);
  return reason ? stageBarLabel("withReason", { label, reason }) : label;
}
