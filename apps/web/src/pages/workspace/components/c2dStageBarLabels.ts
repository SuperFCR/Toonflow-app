import { c2dFormat, c2dLang, type C2dTerm } from "@toonflow/node-shared/c2dLang";

// zh/en labels of the Code2Verse stage bar (English terms from Code2Verse docs/c2d2v/glossary.yaml: 01 Script,
// 02A Assets, 02B Storyboard, 03 Blockout, 04 Video, 05 Final cut, 成片 = Final film, 场景框 = story frame).
// Follows the host language; Chinese by default.
const TERMS = {
  barAria: { zh: "Code2Verse 阶段与作品控制栏", en: "Code2Verse stages and work controls" },
  pickProject: { zh: "选择作品", en: "Choose a work" },
  newScript: { zh: "+ 新建作品", en: "+ New work" },
  stageTip: { zh: "跳到这个阶段的卡片（只是定位，不会重新生成）", en: "Jump to this stage's cards (only moves the view; nothing is regenerated)" },
  stage01: { zh: "01 剧本", en: "01 Script" },
  stage02A: { zh: "02A 资产", en: "02A Assets" },
  stage02B: { zh: "02B 分镜", en: "02B Storyboard" },
  stage03: { zh: "03 白模", en: "03 Blockout" },
  stage04: { zh: "04 视频", en: "04 Video" },
  stage05: { zh: "05 终剪", en: "05 Final cut" },
  pendingAria: { zh: "待处理", en: "Pending" },
  blocked: { zh: "卡住了", en: "Blocked" },
  decide: { zh: "等你决定", en: "Needs your decision" },
  stale: { zh: "需要更新", en: "Needs updating" },
  running: { zh: "运行中", en: "Running" },
  accepted: { zh: "你已接受", en: "Accepted by you" },
  pendingOpen: { zh: "点开看「{label}」的清单", en: "Open the list: {label}" },
  pendingHint: { zh: "点「定位到卡片」在画布上找到它", en: "Use 'Locate' to find it on the canvas" },
  decideHint: { zh: "只需要你看一眼的，可以直接「接受，保留现状」（免费，不重拍）；会影响后面的，请到卡片上处理", en: "Items that only need a look can be accepted as they are (free, nothing is reshot); others need the card" },
  acceptedHint: { zh: "你接受过的条目；情况一变（新的审片或换了片子）会重新回到「等你决定」", en: "Items you accepted; they come back if the review or take changes" },
  locate: { zh: "定位到卡片", en: "Locate" },
  acceptAsIs: { zh: "接受，保留现状（免费）", en: "Accept as is (free)" },
  undoAccept: { zh: "撤销接受", en: "Undo" },
  acceptDone: { zh: "已接受，这一条不再算待处理", en: "Accepted" },
  acceptUndone: { zh: "已撤销，这一条回到「等你决定」", en: "Undone" },
  acceptFailed: { zh: "接受没有成功", en: "Could not accept" },
  undoFailed: { zh: "撤销没有成功", en: "Could not undo" },
  pendingFilm: { zh: "成片", en: "Final film" },
  noPending: { zh: "无待处理", en: "Nothing pending" },
  collapseAll: { zh: "收起全部", en: "Collapse all" },
  collapseAllTip: { zh: "收起全部场景框，看全片结构", en: "Collapse every story frame to see the whole film" },
  expandAll: { zh: "展开全部", en: "Expand all" },
  expandAllTip: { zh: "展开全部场景框", en: "Expand every story frame" },
  expandAllTooMany: { zh: "超过 60 镜不能全部展开，请逐个展开场景", en: "Over 60 shots: expand the scenes one by one" },
  animaticTip: { zh: "按顺序连续播放全部分镜", en: "Play every storyboard shot in order" },
  animatic: { zh: "分镜连播", en: "Animatic" },
  animaticTitle: { zh: "🎬 分镜连播（只看，免费）", en: "🎬 Storyboard playback (view only, free)" },
  animaticPosition: { zh: "全片 {i} / {n}", en: "{i} of {n}" },
  seconds: { zh: "{n} 秒", en: "{n}s" },
  audioTrail: { zh: "声音延后 {n} 秒切", en: "Sound trails {n}s" },
  audioTrailTip: { zh: "这一镜的声音比画面晚 {n} 秒切走（L 切）", en: "This shot's sound runs {n}s past the picture cut (L-cut)" },
  compileIssues: { zh: "⚠ {n} 处数据读不出来", en: "⚠ {n} parts could not be read" },
  compileIssuesTip: {
    zh: "有 {n} 处内容读不出来，画布先按缺失显示：{list}",
    en: "{n} parts could not be read and are shown as missing: {list}",
  },
  otherContent: { zh: "其他内容", en: "other content" },
  runButton: { zh: "出片", en: "Make the film" },
  runButtonTip: {
    zh: "两种方式：一键出片，或先出预演给我看；都会先估算费用，再确认",
    en: "Two ways: run to the final film in one go, or stop at the previs first; both are estimated and confirmed first",
  },
  readOnlyTip: {
    zh: "{who}正在运行这个作品{stage}。运行期间所有卡片只能看、播放、对比，不能改；停下后可以改。",
    en: "{who} is running this work{stage}. While it runs, cards can be viewed, played and compared but not changed; changes are possible once it stops.",
  },
  readOnlyStage: { zh: "，进行到「{stage}」", en: " (now at \"{stage}\")" },
  whoStudio: { zh: "在 Studio 里开始的出片", en: "A run started in the Studio" },
  whoCli: { zh: "在命令行里开始的运行", en: "A run started from the command line" },
  whoJob: { zh: "Studio 里的任务「{title}」", en: "The Studio job \"{title}\"" },
  whoJobUntitled: { zh: "Studio 里的一个任务", en: "A Studio job" },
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
    zh: "命令行开始运行这个作品，卡片暂时只读，画布会自动更新",
    en: "A command-line run started on this work; cards are read-only for now and the canvas updates on its own",
  },
  runStartedStudio: {
    zh: "Studio 开始运行这个作品，卡片暂时只读，画布会自动更新",
    en: "A Studio run started on this work; cards are read-only for now and the canvas updates on its own",
  },
  runStartedJob: {
    zh: "{what}开始了，卡片暂时只读，做完后画布会自动更新",
    en: "{what} started; cards are read-only for now and the canvas updates when it is done",
  },
  stop: { zh: "停止", en: "Stop" },
  stopTitle: { zh: "停止这次运行", en: "Stop this run" },
  stopConfirm: {
    zh: "立刻结束这次运行。已经交给视频服务的生成仍会计费，结果可能拿不回来；已经完成的步骤保留。",
    en: "Ends this run now. Generations already handed to the video service are still billed and their results may be lost; finished steps are kept.",
  },
  stopConfirmButton: { zh: "立刻停止", en: "Stop now" },
  stopSent: { zh: "已发出停止，运行结束后作品恢复可改", en: "Stop sent; the work can be changed again once the run ends" },
  stopFailed: { zh: "停止失败", en: "Could not stop the run" },
  stopOnlyStudio: { zh: "这次运行不是在 Studio 里开始的，Studio 停不了它", en: "This run was not started in the Studio, so the Studio cannot stop it" },
  offlineFound: { zh: "这个作品里有旧版示意内容（不是真实生成）", en: "This work holds old sample content (not really generated)" },
  offlineCleanup: { zh: "清理（免费，可退回）", en: "Clean up (free, undoable)" },
  offlineCleanupConfirm: {
    zh: "把示意内容移到备份里，恢复正式生成的结果；不调用大模型、不花钱，可以在「返修记录」里退回",
    en: "Moves the sample content to a backup and restores the generated results; no model calls, no cost, undoable from the revision history",
  },
  offlineCleanupStarted: { zh: "已开始清理，完成后画布自动刷新", en: "Cleanup started; the canvas refreshes when it is done" },
  offlineCleanupFailed: { zh: "清理失败", en: "Cleanup failed" },
  previsReady: { zh: "预演已出 · 等你调机位", en: "Previs ready · adjust the cameras" },
  previsReadyTip: {
    zh: "白模已出、还没拍视频。在分镜卡的「手控运镜」（3D 预演台）里调机位、套用都免费；调好后点「开始出片」。",
    en: "The blockout is ready and nothing is filmed yet. Adjusting and applying cameras on the 3D previs stage is free; then press \"Start filming\".",
  },
  startFilm: { zh: "开始出片", en: "Start filming" },
  runEnded: { zh: "上次运行：{state}", en: "Last run: {state}" },
  runStopped: { zh: "已停止", en: "stopped" },
  runFailed: { zh: "失败", en: "failed" },
  spendTip: {
    zh: "已花金额来自账本：现金 ${cash}；订阅额度 {subs} 笔（美元费用未知，不是额外实付）；没有金额的记录算作未知，不按 0 计",
    en: "From the ledger: cash ${cash}; {subs} subscription records (dollar cost unknown, not an extra payment); records without an amount count as unknown, never as 0",
  },
  reviseNoShot: { zh: "找不到{call}对应的分镜卡", en: "No shot card found for {call}" },
  relayoutTip: { zh: "按故事主线重排全部卡片并全览适应", en: "Lay out every card along the story and fit the view" },
  relayout: { zh: "重排", en: "Re-layout" },
  assistant: { zh: "助手", en: "Assistant" },
  cancel: { zh: "取消", en: "Cancel" },
  relaidOut: { zh: "已按故事主线重排", en: "Laid out along the story" },
  projectSwitchFailed: { zh: "切换作品失败", en: "Could not switch the work" },
  projectListFailed: { zh: "暂时读不到作品，请稍后刷新页面重试", en: "Could not load the work; refresh the page to try again" },
  otherStep: { zh: "其他步骤", en: "Other step" },
  frameSwitchFailed: { zh: "切换场景框失败", en: "Could not change the story frames" },
  jobFailed: { zh: "任务没有完成", en: "The job did not finish" },
  jobCancelled: {
    zh: "已停止。已完成的步骤保留；已经交给视频服务的生成仍会计费。",
    en: "Stopped. Finished steps are kept; generations already handed to the video service are still billed.",
  },
  withReason: { zh: "{label}：{reason}", en: "{label}: {reason}" },
  prevShot: { zh: "上一镜", en: "Previous shot" },
  nextShot: { zh: "下一镜", en: "Next shot" },
  play: { zh: "连播", en: "Play" },
  pause: { zh: "暂停", en: "Pause" },
  // 白模预演 (TrumanMap) board of a 03 location, opened from a story frame.
  trumanMapNoticeTitle: { zh: "白模预演（免费）", en: "Blockout board (free)" },
  trumanMapNoticeFree: {
    zh: "白模预演是免费的场景板：在这里摆布景、人物和机位不会调用任何模型，也不花钱。",
    en: "The blockout board is free: arranging the set, figures and cameras here calls no model and costs nothing.",
  },
  trumanMapNoticeAi: { zh: "编辑器里的 AI 对话（包括上下文压缩）在 Studio 里已关闭。", en: "The editor's AI chat (context compaction included) is off in the Studio." },
  trumanMapNoticeKept: {
    zh: "你在这里改的机位、物体和人物只保存在这块场景板里，暂时不会回到 03 白模和 04 视频；把 c2d_ 开头的机位取回运镜台以后才会有。",
    en: "Cameras, objects and figures you change here stay on this board and do not flow back into 03 or 04 yet; taking c2d_ cameras back to the camera desk comes later.",
  },
  trumanMapNoticeVersions: { zh: "03 白模重新算过以后，可以新建一版（免费），旧版会保留。", en: "After 03 is solved again you can start a new version (free); the old one is kept." },
  trumanMapNoticeOk: { zh: "知道了，打开", en: "Got it, open" },
  trumanMapStaleTitle: { zh: "{scene}的 03 白模已经更新", en: "03 changed for {scene}" },
  trumanMapStale: {
    zh: "03 白模在第 {n} 版白模预演之后重新算过，第 {n} 版里的布景、人物或机位可能已经过时。旧版会保留，可以打开来参考；新建一版会按现在的 03 重新摆放（免费，不调用模型）。",
    en: "03 was solved again after board version {n}, so its set, figures or cameras may be out of date. The old version is kept for reference; a new version is laid out from the current 03 (free, no model calls).",
  },
  trumanMapBrokenTitle: { zh: "{scene}的白模预演打不开", en: "The board of {scene} cannot be opened" },
  trumanMapOpenOld: { zh: "打开旧版（仅参考）", en: "Open the old version (reference only)" },
  trumanMapNew: { zh: "新建第 {n} 版（免费）", en: "New version {n} (free)" },
  trumanMapCreated: { zh: "已按 03 白模新建第 {n} 版白模预演（免费）", en: "Board version {n} laid out from 03 (free)" },
  trumanMapOpen: { zh: "打开", en: "Open" },
  trumanMapApprox: {
    zh: "近似机位：{list}（这些镜头的运镜在白模预演里只能近似摆放，和 03 有差别）",
    en: "Approximate cameras: {list} (these moves can only be approximated on the board and differ from 03)",
  },
  trumanMapDropped: { zh: "没放进来：{shot}（{reason}）", en: "Left out: {shot} ({reason})" },
  trumanMapDroppedBare: { zh: "没放进来：{shot}", en: "Left out: {shot}" },
  listSep: { zh: "、", en: ", " },
  trumanMapOpenFailed: { zh: "打不开白模预演", en: "Could not open the blockout board" },
  trumanMapLoadFailed: { zh: "白模预演编辑器没有加载出来，请刷新页面后重试", en: "The blockout editor did not load; refresh the page and try again" },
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
// A local copy of the parts of @toonflow/node-shared/c2dLabels the stage bar needs (the web app's typecheck resolves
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
  "02a": { zh: "02A 资产", en: "02A Assets" },
  "05 effective_cut": { zh: "05 剪辑切点", en: "05 cut points" },
  "05 film_clip_facts": { zh: "05 成片片段信息", en: "05 film segment details" },
  "05 studio 切点": { zh: "05 在 Studio 里改的切点", en: "05 cut points changed in the Studio" },
  "05 剪辑决策表": { zh: "05 剪辑决策表", en: "05 edit decision list" },
  "05 final_checks": { zh: "05 成片检查结果", en: "05 film check results" },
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
