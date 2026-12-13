export const USER_MESSAGE_ENTRY = "code2verseUserMessage";
export const REASONING_ENTRY = "code2verseReasoning";
export const GOAL_ENTRY = "code2verseGoal";
export const GOAL_ROUND_ENTRY = "code2verseGoalRound";
export const PLAN_MODE_ENTRY = "code2versePlanMode";
export const RETRIED_MESSAGE_ENTRY = "code2verseRetriedMessage";
export const TIMING_ENTRY = "code2verseTiming";
export const SUB_AGENT_ENTRY = "code2verseSubAgent";
export const SUB_AGENT_INFO_ENTRY = "code2verseSubAgentInfo";
export const DELETED_USER_ENTRY = "code2verseDeletedUser";
export const DELETED_ENTRY = "code2verseDeletedEntry";
export const IMAGE_ATTACHMENT_ENTRY = "code2verseImageAttachment";
export const IMAGE_OFFLOAD_ENTRY = "code2verseImageOffload";

export function isUserMessageMetaType(customType?: string) {
  if (customType === USER_MESSAGE_ENTRY || customType === "code2verseAttachments") return true;
  // 兼容读取旧版会话文件里的 toonflowUserMessage / toonflowAttachments 元数据条目
  return customType === "toonflowUserMessage" || customType === "toonflowAttachments";
}

export function isReasoningType(customType?: string) {
  if (customType === REASONING_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowReasoning 思考档位条目
  return customType === "toonflowReasoning";
}

export function isGoalType(customType?: string) {
  if (customType === GOAL_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowGoal 目标状态条目
  return customType === "toonflowGoal";
}

export function isGoalRoundType(customType?: string) {
  if (customType === GOAL_ROUND_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowGoalRound 目标轮次条目
  return customType === "toonflowGoalRound";
}

export function isPlanModeType(customType?: string) {
  if (customType === PLAN_MODE_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowPlanMode 计划模式条目
  return customType === "toonflowPlanMode";
}

export function isRetriedMessageType(customType?: string) {
  if (customType === RETRIED_MESSAGE_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowRetriedMessage 重试标记条目
  return customType === "toonflowRetriedMessage";
}

export function isTimingType(customType?: string) {
  if (customType === TIMING_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowTiming 耗时统计条目
  return customType === "toonflowTiming";
}

export function isSubAgentType(customType?: string) {
  if (customType === SUB_AGENT_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowSubAgent 子任务条目
  return customType === "toonflowSubAgent";
}

export function isSubAgentInfoType(customType?: string) {
  if (customType === SUB_AGENT_INFO_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowSubAgentInfo 子会话头条目
  return customType === "toonflowSubAgentInfo";
}

export function isDeletedUserType(customType?: string) {
  if (customType === DELETED_USER_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowDeletedUser 已删用户消息占位条目
  return customType === "toonflowDeletedUser";
}

export function isDeletedAnyEntryType(customType?: string) {
  if (isDeletedUserType(customType) || customType === DELETED_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowDeletedEntry 已删消息占位条目
  return customType === "toonflowDeletedEntry";
}

export function isImageAttachmentType(customType?: string) {
  if (customType === IMAGE_ATTACHMENT_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowImageAttachment 图片附件记录
  return customType === "toonflowImageAttachment";
}

export function isImageOffloadType(customType?: string) {
  if (customType === IMAGE_OFFLOAD_ENTRY) return true;
  // 兼容读取旧版会话文件里的 toonflowImageOffload 图片卸载记录
  return customType === "toonflowImageOffload";
}

export function isToolInterruptedDetails(details: unknown) {
  if (!details || typeof details !== "object") return false;
  const record = details as Record<string, unknown>;
  if (record.code2verseInterrupted === true) return true;
  // 兼容读取旧版会话工具结果里的 toonflowInterrupted 中断标记
  return record.toonflowInterrupted === true;
}
