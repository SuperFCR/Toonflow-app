import { markMessages, t, translate } from "@code2verse/i18n/vue";
import type { FocusTarget } from "@code2verse/server/directorStream";
import { sceneLabel } from "@code2verse/node-shared/c2dLabels";
import { openTodo, type C2dTodo } from "@code2verse/node-shared/c2dTodo";
import { useStudioRunStore, type AssetProgress, type PastRunEntry, type RunOperation, type RunSpend, type RunStopKind, type RunSummaryPayload, type ScriptSummary } from "@/stores/studioRun";

// Run summaries carry the server's Chinese stage names, including custom labels.
markMessages(["收件", "剧本", "资产", "分镜", "预演", "预演 · 检查首帧构图", "预演 · 准备拍摄", "视频", "视频 · 退回上游修",
  "终剪", "终剪 · 退回上游修", "交片", "其他步骤"]);

/** Ledger stages that run inside a summary step under their own name. */
const ownerSteps: Record<string, string[]> = {
  video_prompt_v2_scene_director: ["shot_package", "generation", "repair_after_generation"],
  editing_agent: ["final_cut", "repair_after_final_cut"],
};

type Progress = {
  stage: string;
  active: { label: string; model?: string; wait?: string }[];
  operations: RunOperation[];
  assets?: AssetProgress;
  script?: ScriptSummary;
  todo: C2dTodo | null;
  missing: { count: number; seconds: number };
  spend?: RunSpend;
  focus?: FocusTarget[];
};

export function duration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const pad = (value: number) => String(value).padStart(2, "0");
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}:${pad(seconds % 60)}` : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}:${pad(seconds % 60)}`;
}

/** Summary steps worth showing: every required step, optional ones once they ran. */
export function visibleSteps(summary?: RunSummaryPayload | null) {
  const current = new Set(summary?.current ?? []);
  return (summary?.steps ?? []).filter(step => !step.optional || step.outcome || step.status || current.has(step.name));
}

export type StatusLine = { tone: "live" | "ok" | "warn" | "bad" | "plain"; text: string };

export function waitingText(kind?: RunStopKind | null) {
  if (kind === "needs_clarification") return translate("等待补充信息");
  return kind === "awaiting_approval" ? translate("等待确认方案") : "";
}
/** The sidecar's words for a stop may already say so (「工具出错，已停下」). */
export function stoppedText(kind?: string | null) {
  if (!kind) return translate("已停下");
  return kind.includes("已停下") ? translate(kind) : t`已停下：${translate(kind)}`;
}

/** Where the open project stands. The header, the run card and the project list all print this line. */
export function projectStatus(): StatusLine {
  const run = useStudioRunStore();
  const s = run.runSummary;
  if (!s) return { tone: "plain", text: translate("暂无运行") };
  if (s.state === "running") {
    const where = s.current_zh.map(label => translate(label)).join(" / ") || (s.stage_zh ? translate(s.stage_zh) : "");
    return { tone: "live", text: where ? t`正在跑：${where}` : translate("正在运行") };
  }
  const waiting = waitingText(s.stopKind);
  if (waiting) return { tone: "warn", text: waiting };
  // Stopped by hand, cut off or at the spending limit: nothing is broken, it only has to go on.
  if (s.state === "stopped" && (!s.stopKind || s.stopKind === "limit")) return { tone: "warn", text: stoppedText(s.stopKind_zh) };
  if (s.stopKind || s.state === "stopped" || s.state === "failed") return { tone: "bad", text: stoppedText(s.stopKind_zh) };
  if (run.hasFinalMp4) {
    if (run.missingCount) return { tone: "warn", text: t`成片缺 ${run.missingCount} 段` };
    if (openTodo(run.todo).some(item => item.key === "film:final")) return { tone: "warn", text: translate("成片等你看一遍") };
    return { tone: "ok", text: s.delivered ? translate("已交片") : translate("已出成片") };
  }
  return s.lastDone_zh ? { tone: "ok", text: t`已完成到 ${translate(s.lastDone_zh)}` } : { tone: "plain", text: translate("尚未运行") };
}

/** How an earlier run ended. What it asked or delivered then is history, so neither is coloured as a call to act. */
export function pastRunEnding(entry: PastRunEntry): StatusLine {
  if (entry.ended === "running") return { tone: "live", text: translate("进行中") };
  if (entry.delivered) return { tone: "plain", text: translate("出过一版成片") };
  const waiting = waitingText(entry.stopKind);
  if (waiting) return { tone: "plain", text: waiting };
  if (entry.stopKind) return { tone: entry.stopKind === "limit" ? "plain" : "bad", text: stoppedText(entry.stopKind_zh) };
  return { tone: "plain", text: entry.ended === "interrupted" ? translate("中途中断") : translate("已结束") };
}

/** 「目标：终剪」: what a run was asked to reach, never what it reached. */
export function runGoal(until?: string | null) {
  const name = useStudioRunStore().runSummary?.steps.find(step => step.name === until)?.name_zh;
  return name ? t`目标：${translate(name)}` : "";
}

export function stageName() {
  const summary = useStudioRunStore().runSummary;
  return summary?.current_zh.map(label => translate(label)).join(" / ") || translate(summary?.stage_zh || "正在制作");
}

/** The running step a model call belongs to; the director's own calls sit under the first one. */
export function stepOfOperation(op: RunOperation) {
  const current = useStudioRunStore().runSummary?.current ?? [];
  if (op.stage === "director") return current[0];
  const owners = op.stage.startsWith("assets_v2_") ? ["assets_02a"] : op.stage.startsWith("02B.") ? ["storyboard_02b"] : ownerSteps[op.stage] ?? [op.stage];
  return current.find(step => owners.includes(step));
}

/** Model calls still waiting in a step the summary reports as running. */
export function activeOperations() {
  return useStudioRunStore().runOperations.filter(op => op.end == null && (op.stage === "director" || stepOfOperation(op)));
}

// Scene groups are `<location>__<beat>__<call>`; the location's card title is the readable part.
function sceneName(id: string | undefined, titles: Record<string, string>) {
  const location = id?.split("__")[0];
  return location ? titles[location] || sceneLabel(location) : "";
}

export function operationLabel(op: RunOperation) {
  const run = useStudioRunStore();
  const id = op.call;
  if (op.assetId && run.cardTitles[op.assetId]) return run.cardTitles[op.assetId]!;
  if (op.stage === "assets_v2_image") return translate("生成参考图");
  if (op.stage === "assets_v2_voice") return translate("设计角色声线");
  if (op.stage === "assets_v2_room_tone") return translate("制作环境底噪");
  if (op.stage.startsWith("02B.")) {
    const label = op.stage.endsWith("_entity") ? translate("分镜角色设计") :
      op.stage.endsWith("_scene") ? translate("分场设计") : translate("分镜设计");
    const subject = op.stage.endsWith("_scene") ? sceneLabel(id) : run.cardTitles[id];
    return subject ? `${label} · ${subject}` : label;
  }
  if (op.stage === "video_prompt_v2_scene_director") {
    const scene = sceneName(op.scene, run.cardTitles);
    return scene ? t`场景导演 · ${scene}` : translate("场景导演");
  }
  if (op.stage === "editing_agent") {
    if (op.scene === "film") return translate("全片剪辑师");
    const scene = sceneName(op.scene, run.cardTitles);
    return scene ? t`场景剪辑师 · ${scene}` : translate("剪辑师");
  }
  if (op.stage === "director") return translate("导演梳理创作要求");
  if (id.startsWith("probe_")) return t`检查 ${id.slice(6)} 是否可用`;
  if (/^ch\d_.*(writer|enrich)/.test(id)) return translate("撰写剧本初稿");
  if (id.startsWith("g1_canon")) return translate("核对原文与剧本");
  if (id.startsWith("general_script_verifier")) return translate("核验剧本整体质量");
  if (id.startsWith("v1_script_verifier")) return translate("核验剧情与台词");
  if (id.startsWith("ch_v1_script_repair")) return translate("根据核验意见修订剧本");
  if (id === "lead_global_blueprint") return translate("规划角色、场景和道具");
  const batch = /^fill_(char|scene|prop)_batch_(\d+)/.exec(id);
  if (batch) {
    const kind = batch[1] === "char" ? translate("完善角色设定") : batch[1] === "scene" ? translate("完善场景设定") : translate("完善道具设定");
    return t`${kind} · 第 ${Number(batch[2])} 批`;
  }
  if (id.startsWith("fill_style")) return translate("完善视觉风格");
  if (id.includes("world_verifier")) return translate("核验全片设定");
  return run.runSummary?.steps.find(step => step.name === op.stage)?.name_zh || translate("制作任务");
}

/** Answer a progress question from what the run reports right now and keep the answer as asked. */
export function askProgress(question: string, focus: FocusTarget[]) {
  const run = useStudioRunStore();
  const now = run.serverClock + performance.now() - run.runStartedAt;
  const answer = progressReply(question, {
    stage: stageName(),
    active: activeOperations().map(op => ({ label: operationLabel(op), model: op.model, wait: op.start == null ? undefined : duration(now - op.start) })),
    operations: run.runOperations, assets: run.assetProgress, script: run.scriptSummary, spend: run.runSpend,
    todo: run.todo, missing: { count: run.missingCount, seconds: run.missingSec }, focus,
  });
  run.progressLog = [...run.progressLog, { at: run.serverNow(), question, answer }];
}

function progressReply(question: string, state: Progress) {
  const { stage, active, operations, assets, script, todo, missing, spend, focus } = state;
  const sections: string[] = [];
  const costs = /花|费|钱|价格|成本|账单|预算|余额|cost|spen[dt]|budget|price|bill|\$/i.test(question);
  const media = /资产|图片|出图|配音|音频|角色|素材|image|asset|audio|voice/i.test(question);
  const faults = /失败|错误|出错|报错|卡住|为什么|怎么了|超时|额度|402|问题|异常|fail|error|stuck|why|timeout|quota/i.test(question);
  const tasks = /待办|清单|缺陷|未完成|待处理|问题|todo|pending|issue|unfinished/i.test(question);
  if (/剧本|对白|台词|场次|场景|screenplay|script|scene|dialogue/i.test(question)) {
    sections.push(script?.linesCount ? t`剧本有 ${script.scenesCount} 场、${script.linesCount} 行，其中对白 ${script.dialogueCount} 行。`
      : translate("还没有收到剧本成果。"));
  }
  if (costs) {
    if (spend) {
      sections.push(t`累计已知费用 $${spend.knownUsd.toFixed(2)}，订阅调用 ${spend.subscriptionCount} 次，另有 ${spend.unknownCount} 笔费用待定。`);
      if (spend.cashUsd != null) sections.push(t`现金支出 $${spend.cashUsd.toFixed(2)}。`);
      if (spend.subscriptionEquivalentUsd != null) sections.push(t`订阅调用按标价折合 $${spend.subscriptionEquivalentUsd.toFixed(2)}。`);
    } else sections.push(translate("尚未收到账单，无法确定费用。"));
  }
  if (tasks || faults) {
    if (missing.count) sections.push(t`成片缺 ${missing.count} 段，共 ${missing.seconds.toFixed(1)} 秒没有画面。`);
    // The list comes with the missing pictures first.
    const open = openTodo(todo);
    if (todo) sections.push(open.length ? t`待办 ${todo.counts.open} 处：要补 ${todo.counts.must} 处，要你定 ${todo.counts.decide} 处。` : translate("现在没有待办。"));
    sections.push(...open.slice(0, 3).map(item => `${item.title}：${item.reason}`));
  }
  if (media || faults || costs) {
    if (assets?.quota) sections.push(translate("出图额度用完了，已停止出图。其他任务不受影响。"));
    if (operations.some(o => o.billingError)) sections.push(translate("本轮有付费服务拒绝了请求，多半是余额不足，请核对账单和额度。"));
    if (operations.some(o => o.flowTimeout)) sections.push(translate("本轮有 Flow 请求等待新建项目按钮超时。"));
  }
  if (faults) {
    const failed = operations.filter(o => o.failed);
    sections.push(failed.length ? t`近期记录中有 ${failed.length} 次调用失败。` : translate("近期调用记录中没有发现失败。"));
  }
  const general = !sections.length || /进度|多久|等待|模型|现在|卡住|在做|哪步|progress|wait|model|stage|running|stuck/i.test(question);
  if (media || faults || general) {
    if (assets) sections.push(t`资产卡已就绪 ${assets.readyCards}/${assets.totalCards}，可用图片 ${assets.images} 张、音频 ${assets.audio} 条，待处理图片 ${assets.blocked} 张。`);
    else if (media) sections.push(translate("还没有收到资产统计。"));
  }
  if (general || faults) {
    if (active.length) sections.push(active.slice(0, 4).map(op =>
      [op.label, op.model, op.wait && t`已等待 ${op.wait}`].filter(Boolean).join(" · ")).join("\n"));
    else sections.push(translate("当前没有记录到进行中的模型调用。"));
  }
  for (const target of focus?.slice(0, 3) ?? []) {
    const op = operations.findLast(o => o.assetId === target.id || o.call === target.id);
    const status = !op ? translate("近期没有对应的调用记录") : op.end == null ? translate("进行中") : op.failed ? translate("调用失败") : translate("已返回");
    sections.push([target.title || target.id, status, op?.model].filter(Boolean).join(" · "));
  }
  return [t`当前阶段：${stage}。`, ...sections].join("\n");
}
