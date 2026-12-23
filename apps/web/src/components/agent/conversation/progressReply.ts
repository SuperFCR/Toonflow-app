import { markMessages, t, translate } from "@code2verse/i18n/vue";
import type { FocusTarget } from "@code2verse/server/directorStream";
import { sceneLabel } from "@code2verse/node-shared/c2dLabels";
import { useStudioRunStore, type AssetProgress, type RunOperation, type RunSpend, type RunSummaryPayload, type ScriptSummary } from "@/stores/studioRun";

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
  unfinished?: RunSummaryPayload["unfinished"];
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
    unfinished: run.runSummary?.unfinished, focus,
  });
  run.progressLog = [...run.progressLog, { at: run.serverNow(), question, answer }];
}

function progressReply(question: string, state: Progress) {
  const { stage, active, operations, assets, script, unfinished, spend, focus } = state;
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
    const issues = unfinished?.affecting ?? [];
    const reminders = unfinished?.reminders ?? [];
    const first = issues[0] ?? reminders[0];
    if (unfinished) sections.push(t`影响成片的待办有 ${issues.length} 项，另有 ${reminders.length} 条提醒。`);
    if (first?.msg_zh) sections.push([first.where_zh, first.msg_zh, first.fixHint_zh].filter(Boolean).join(" · "));
  }
  if (media || faults || costs) {
    if (assets?.quota) sections.push(translate("图片 API 额度耗尽，已停止出图。其他任务仍可独立运行。"));
    if (operations.some(o => o.billingError)) sections.push(translate("本轮出现过 HTTP 402，请核对对应服务的账单和额度。"));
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
