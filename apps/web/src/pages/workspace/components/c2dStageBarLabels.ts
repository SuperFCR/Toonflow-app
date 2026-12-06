import { c2dFormat, c2dLang, type C2dTerm } from "@toonflow/node-shared/c2dLang";

// zh/en labels of the Code2Verse stage bar (English terms from Code2Verse docs/c2d2v/glossary.yaml: 01 Script,
// 02A Assets, 02B Storyboard, 03 Blockout, 04 Video, 05 Final cut, 成片 = Final film, 场景框 = story frame).
// Follows the host language; Chinese by default.
const TERMS = {
  barAria: { zh: "Code2Verse 阶段与项目控制栏", en: "Code2Verse stages and project controls" },
  pickProject: { zh: "选择统一纳管项目", en: "Choose a project" },
  newScript: { zh: "+ 剧本", en: "+ Script" },
  stageTip: { zh: "点击聚焦定位到该阶段泳道（不会重跑覆盖产物）", en: "Focus this stage's lane (does not re-run or overwrite anything)" },
  stage01: { zh: "01 剧本", en: "01 Script" },
  stage02A: { zh: "02A 资产", en: "02A Assets" },
  stage02B: { zh: "02B 分镜", en: "02B Storyboard" },
  stage03: { zh: "03 空间", en: "03 Blockout" },
  stage04: { zh: "04 视频", en: "04 Video" },
  stage05: { zh: "05 终剪", en: "05 Final cut" },
  pendingAria: { zh: "待处理", en: "Pending" },
  blocked: { zh: "阻断", en: "Blocked" },
  decide: { zh: "需要人决定", en: "Needs a decision" },
  stale: { zh: "过期", en: "Out of date" },
  running: { zh: "运行中", en: "Running" },
  jumpNext: { zh: "点一次跳到下一条{label}", en: "Click to jump to the next item: {label}" },
  noPending: { zh: "无待处理", en: "Nothing pending" },
  collapseAll: { zh: "收起全部", en: "Collapse all" },
  collapseAllTip: { zh: "收起全部场景框，看全片结构", en: "Collapse every story frame to see the whole film" },
  expandAll: { zh: "展开全部", en: "Expand all" },
  expandAllTip: { zh: "展开全部场景框", en: "Expand every story frame" },
  expandAllTooMany: { zh: "超过 60 镜不能全部展开，请逐个展开场景", en: "Over 60 shots: expand the scenes one by one" },
  animaticTip: { zh: "打开 Stage 02B/03 分镜 Animatic 连续播放器", en: "Open the Stage 02B/03 animatic player" },
  animatic: { zh: "预演", en: "Animatic" },
  compileIssues: { zh: "⚠ {n} 处数据读不出来", en: "⚠ {n} parts could not be read" },
  compileIssuesTip: {
    zh: "下面这些部分的项目文件格式异常，画布按缺失显示，不是真实数据：{list}",
    en: "These parts have malformed project files and are shown as missing, not as real data: {list}",
  },
  runButton: { zh: "出片", en: "Make the film" },
  runButtonTip: {
    zh: "两种方式：一键出片，或先出预演给我看；都会先估价，再确认",
    en: "Two ways: run to the final film in one go, or stop at the previs first; both are estimated and confirmed first",
  },
  readOnly: { zh: "运行中 · 只读", en: "Running · read-only" },
  readOnlyTip: {
    zh: "{who}正在运行这个项目{stage}。运行期间所有卡片只能看、播放、对比，不能改；停下后可以改。{command}",
    en: "{who} is running this project{stage}. While it runs, cards can be viewed, played and compared but not changed; changes are possible once it stops.{command}",
  },
  whoStudio: { zh: "Studio 启动的运行", en: "A run started in the Studio" },
  whoCli: { zh: "命令行运行器", en: "A command-line runner" },
  whoJob: { zh: "Studio 后台任务「{title}」", en: "The Studio job \"{title}\"" },
  whoStudioShort: { zh: "Studio", en: "Studio" },
  whoCliShort: { zh: "命令行", en: "Command line" },
  stop: { zh: "停止", en: "Stop" },
  stopTitle: { zh: "停止这次运行", en: "Stop this run" },
  stopConfirm: {
    zh: "立刻结束这次运行。已经交给视频接口的生成仍会计费，结果可能拿不回来；已经完成的步骤保留。",
    en: "Ends this run now. Generations already handed to the video service are still billed and their results may be lost; finished steps are kept.",
  },
  stopConfirmButton: { zh: "立刻停止", en: "Stop now" },
  stopSent: { zh: "已发出停止，运行结束后项目恢复可改", en: "Stop sent; the project can be changed again once the run ends" },
  stopFailed: { zh: "停止失败", en: "Could not stop the run" },
  stopOnlyStudio: { zh: "这次运行不是 Studio 启动的，请到启动它的终端里停止", en: "This run was not started in the Studio; stop it in the terminal that started it" },
  offlineFound: { zh: "这个项目里有旧离线模式写入的假数据", en: "This project holds fake data the old Offline Mode wrote" },
  offlineCleanup: { zh: "清理（免费，可退回）", en: "Clean up (free, undoable)" },
  offlineCleanupConfirm: {
    zh: "把假数据移到备份目录，选用改回流水线自己的选用；不调用大模型、不花钱，可以在「返修记录」里退回",
    en: "Moves the fake data to a backup folder and restores the pipeline's own selections; no model calls, no cost, undoable from the revision history",
  },
  offlineCleanupStarted: { zh: "已开始清理，完成后画布自动刷新", en: "Cleanup started; the canvas refreshes when it is done" },
  offlineCleanupFailed: { zh: "清理失败", en: "Cleanup failed" },
  previsReady: { zh: "预演已出 · 等你调机位", en: "Previs ready · adjust the cameras" },
  previsReadyTip: {
    zh: "白模已出、还没拍视频。在白模卡的「手控运镜」里调机位、套用都免费；调好后点「开始出片」。",
    en: "The whitebox is ready and nothing is filmed yet. Adjusting and applying cameras on the previs desk is free; then press \"Start filming\".",
  },
  startFilm: { zh: "开始出片", en: "Start filming" },
  runEnded: { zh: "上次运行：{state}", en: "Last run: {state}" },
  runStopped: { zh: "已停止", en: "stopped" },
  runFailed: { zh: "失败", en: "failed" },
  spendTip: {
    zh: "已花金额来自账本：现金 ${cash}；订阅额度 {subs} 笔（美元费用未知，不是额外实付）；没有金额的记录算作未知，不按 0 计",
    en: "From the ledger: cash ${cash}; {subs} subscription records (dollar cost unknown, not an extra payment); records without an amount count as unknown, never as 0",
  },
  reviseNoShot: { zh: "找不到段 {call} 的分镜卡", en: "No shot card found for segment {call}" },
  relayoutTip: { zh: "按故事主线重排全部卡片并全览适应", en: "Lay out every card along the story and fit the view" },
  relayout: { zh: "重排", en: "Re-layout" },
  assistant: { zh: "助手", en: "Assistant" },
  cancel: { zh: "取消", en: "Cancel" },
  relaidOut: { zh: "已按故事主线重排", en: "Laid out along the story" },
  projectSwitchFailed: { zh: "切换项目失败", en: "Could not switch the project" },
  frameSwitchFailed: { zh: "切换场景框失败", en: "Could not change the story frames" },
  jobFailed: { zh: "后台任务失败", en: "Background job failed" },
  prevShot: { zh: "上一镜", en: "Previous shot" },
  nextShot: { zh: "下一镜", en: "Next shot" },
  play: { zh: "连播", en: "Play" },
  pause: { zh: "暂停", en: "Pause" },
} satisfies Record<string, C2dTerm>;

export type StageBarLabelKey = keyof typeof TERMS;

/** Label in the host language, with `{name}` placeholders filled. Reactive when read during render. */
export function stageBarLabel(key: StageBarLabelKey, values?: Record<string, string | number>): string {
  const text = TERMS[key][c2dLang.value];
  return values ? c2dFormat(text, values) : text;
}
