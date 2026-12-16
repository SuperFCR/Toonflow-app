import { t, translate } from "@code2verse/i18n/vue";
import type { FocusTarget } from "@code2verse/server/directorStream";
import type { AssetProgress, RunOperation, RunSpend, RunSummaryPayload, ScriptSummary } from "@/stores/studioRun";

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

export function progressReply(question: string, state: Progress) {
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
