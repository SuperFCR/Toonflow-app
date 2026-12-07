// Cut desk data shapes (from the sidecar's finalCut05) and the wording shared by the card and the cut desk.

export type ClipTake = {
  takeId: string;
  label: string;
  selected?: boolean;
  videoRel?: string | null;
};

export type AppliedTransition = {
  mode?: string | null;
  fromCallId?: string | null;
  label?: string | null;
  requestedOverlapSec?: number | null;
  actualOverlapSec?: number | null;
  motivation?: string | null;
};

export type QcCheck = {
  key: string;
  label: string;
  status: "passed" | "warning" | "failed" | "needs_confirmation" | "not_run";
  source?: string | null;
  avDeltaSec?: number | null;
  truePeakDbfs?: number | null;
  issues?: unknown[];
  warnCount?: number;
  failCount?: number;
  framesChecked?: number | null;
  audioChecked?: boolean | null;
  flaggedChecks?: string[];
  matchesFilm?: boolean | null;
  summary?: string | null;
};

export type TimelineClip = {
  upstreamRolloutNodeId?: string;
  upstreamBeatNodeIds?: string[];
  upstreamCardIds?: string[];
  edlTrimInSec?: number;
  edlTrimOutSec?: number;
  transitionIn?: { type?: string };
  audioPolicy?: string;
  rationale?: string;
  flaggedForRegen?: boolean;
  callId: string;
  selectedTakeId?: string | null;
  takes?: ClipTake[];
  inSec: number;
  outSec: number;
  // Limit for an out-point the user moves (the save refuses past it): the take's known usable length, else the
  // plan / requested cut. An untouched out-point may sit above it and stays as it is.
  maxDurationSec?: number;
  // How far stage 05 is known to use the export take (measured length or the out it used); null when unknown.
  sourceUsableSec?: number | null;
  // The film's take is shorter than the plan and the old film report does not say how long it really is: an explicit
  // out could lie past its end, so only the in-point moves.
  outLocked?: boolean;
  // The plan length of the call (the window stage 05 uses when the EDL was cut for another take).
  planDurationSec?: number;
  // The EDL decision was cut for another take than the export's: stage 05 uses [0, plan] (edlTrim* show that).
  edlWindowReset?: boolean;
  durationSec?: number;
  trimSource?: "studio" | "current_final_cut" | "edl" | "none";
  // The trim a re-assembly passes on ([in, out]; a null side is left to 05), null when it follows the EDL.
  trimRaw?: [number | null, number | null] | null;
  // The current film (from its report): applied trim while its take is kept, position, join to the previous segment.
  inFilm?: boolean;
  filmTakeKept?: boolean;
  // The film's take file is not in this project (re-export is refused until it is synced back).
  filmTakeUnresolved?: boolean;
  // The export will use a different take from the film (newer Studio pick).
  exportChangesTake?: boolean;
  appliedInSec?: number | null;
  appliedOutSec?: number | null;
  appliedReason?: string | null;
  // Stage 05 locks this call to the song master (per call, whatever the take; the film's lock or a binding now):
  // saved trims do not apply, so the desk and the save refuse moving its in/out.
  masterLocked?: boolean;
  appliedReasonLabel?: string | null;
  filmStartSec?: number | null;
  filmEndSec?: number | null;
  filmTimingSource?: "report" | "report_audio" | "estimated" | null;
  appliedTransition?: AppliedTransition | null;
  // 02B's planned audio handle: a plan, not what the film did.
  audioHandleSec: number;
  videoRel?: string | null;
  // Playable URL of the take the export uses (also set for a film take outside the take list).
  videoUrl?: string | null;
  exportOffListFile?: string | null;
  selectedExecutionMode?: string | null;
  selectedReviewStatus?: string | null;
};

export type FinalVersion = {
  name: string;
  label?: string;
  isCurrentFinal?: boolean;
  mediaUrl?: string;
  sizeMb?: number;
};

export type QcIssue = string | Record<string, unknown>;

export type FinalCutData = {
  projectId?: string;
  assemblyMode?: "native" | "dry_preview";
  // The current film's report cannot be read: save and export are refused (the sidecar says the same).
  baselineUnknown?: boolean;
  baselineUnknownReason?: string | null;
  baselineError?: string | null;
  finalMp4Url?: string | null;
  cleanMp4Url?: string | null;
  postAudioCues?: Record<string, unknown>[];
  pendingPostAudioCues?: Record<string, unknown>[];
  edlSummary?: Record<string, unknown>;
  hasFinalMp4?: boolean;
  totalTimelineSec?: number;
  filmDurationSec?: number | null;
  edlFile?: string | null;
  readyClipsCount?: number;
  totalClipsCount?: number;
  versions?: FinalVersion[];
  clips?: TimelineClip[];
  tracks?: {
    subtitlesEnabled?: boolean | null;
    subtitlesSource?: string;
    roomToneUrl?: string | null;
    masterTrackUrl?: string | null;
    masterTrackTitle?: string | null;
    masterTracks?: { trackId: string; title?: string; mediaUrl?: string | null }[];
  };
  qc?: {
    ok?: boolean | null;
    status?: "passed" | "failed" | "unknown" | "not_applicable";
    label?: string;
    previewOnly?: boolean;
    issues?: QcIssue[];
    checks?: QcCheck[];
    reworkRecommendations?: Record<string, unknown>[];
    contactSheetUrl?: string | null;
    audioCheckUrl?: string | null;
    lufs?: number | null;
    avDeltaSec?: number | null;
  };
};

export const fmtSec = (v: number | null | undefined) => (v == null ? "?" : String(Math.round(v * 100) / 100));

const DIMENSION_LABELS: Record<string, string> = {
  character_count_blocking: "人物数量与站位",
  scene_wall_plausibility: "场景是否合理",
  facial_acting_eyeline: "表演与视线",
  edit_rhythm_audio_continuity: "剪辑节奏与声音连贯",
};
const VERDICT_LABELS: Record<string, string> = { warn: "提醒", warning: "提醒", fail: "未通过", failed: "未通过" };

export function issueClip(issue: QcIssue, clips: TimelineClip[]) {
  if (typeof issue === "string" || !issue.call_id) return null;
  return clips.find(c => c.callId === issue.call_id) ?? null;
}

export function issueText(issue: QcIssue, clips: TimelineClip[]) {
  if (typeof issue === "string") return issue;
  const body = String(issue.notes || issue.message || issue.reason || JSON.stringify(issue));
  const dim = issue.dimension ? DIMENSION_LABELS[String(issue.dimension)] || String(issue.dimension) : "";
  const verdict = VERDICT_LABELS[String(issue.verdict || "").toLowerCase()] || "";
  // A call row gets a "定位 <call>" button; name the call in the text only when no clip matches it.
  const who = issue.call_id ? (issueClip(issue, clips) ? "" : String(issue.call_id)) : dim;
  const head = [who, verdict].filter(Boolean).join(" · ");
  return head ? `${head}：${body}` : body;
}

const CHECK_STATUS_TEXT: Record<QcCheck["status"], string> = {
  passed: "通过", warning: "有提醒", failed: "未通过", needs_confirmation: "待人工确认", not_run: "未运行",
};
const VERIFY_CHECK_LABELS: Record<string, string> = { visual_integrity: "画面完整", continuity: "跨镜一致", audio_edit: "声音剪辑" };

export function checkStatusText(ck: QcCheck) {
  const base = CHECK_STATUS_TEXT[ck.status] || ck.status;
  if (ck.key === "final_cut_verify" && ck.status !== "not_run" && ck.matchesFilm === false) return `${base}（核的是旧成片）`;
  return base;
}

export function checkTitle(ck: QcCheck) {
  const parts = [ck.source ? `来源 ${ck.source}` : "没有找到报告"];
  if (ck.avDeltaSec != null) parts.push(`音画差 ${ck.avDeltaSec}s`);
  if (ck.truePeakDbfs != null) parts.push(`真峰值 ${ck.truePeakDbfs} dBFS`);
  if (ck.issues?.length) parts.push(`问题 ${ck.issues.length} 条`);
  if (ck.warnCount) parts.push(`提醒 ${ck.warnCount} 条`);
  if (ck.failCount) parts.push(`未通过 ${ck.failCount} 条`);
  if (ck.framesChecked != null) parts.push(`看了 ${ck.framesChecked} 帧`);
  if (ck.audioChecked) parts.push("听了声音");
  if (ck.flaggedChecks?.length) parts.push(`有问题的项：${ck.flaggedChecks.map(k => VERIFY_CHECK_LABELS[k] || k).join("、")}`);
  if (ck.status === "needs_confirmation") parts.push(ck.key === "g6_physical" ? "有测量没拿到结果，需要人工确认" : "判官没有给出可用结论，需要人工确认");
  if (ck.matchesFilm === true) parts.push("核的就是当前成片");
  if (ck.matchesFilm == null && ck.key === "final_cut_verify" && ck.status !== "not_run") parts.push("无法确认核的是不是当前成片");
  if (ck.summary) parts.push(ck.summary);
  return parts.join(" · ");
}

// The film's join into this clip, e.g. "L-cut +0.4s".
export function transitionText(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  if (!tr) return "";
  const ov = tr.actualOverlapSec ?? 0;
  return ["l_cut", "j_cut"].includes(tr.mode || "") && ov > 0 ? `${tr.label} +${fmtSec(ov)}s` : tr.label || tr.mode || "";
}

export function transitionTagText(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  if (!tr) return "";
  return tr.mode === "opening" ? "成片：片头" : `成片·接上一段：${transitionText(cl)}`;
}

export function transitionTitle(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  if (!tr) return "";
  const from = tr.fromCallId ? `从 ${tr.fromCallId} 接进来` : "";
  return [from, tr.motivation ? `剪辑动机：${tr.motivation}` : ""].filter(Boolean).join(" · ");
}

// 02B's handle extends this clip's sound past its out-point, so it shows up on the join into the next clip.
export function planHandleTitle(cl: TimelineClip, clips: TimelineClip[]) {
  const i = clips.findIndex(c => c.callId === cl.callId);
  const next = i >= 0 ? clips[i + 1] ?? null : null;
  const plan = next ? `计划：接 ${next.callId} 时声音延后 ${cl.audioHandleSec}s 切（L-cut）` : "计划：最后一段，后面没有可接的片段";
  if (!cl.inFilm) return plan;
  // The join out of this clip in the film is the one whose previous clip is this clip (the film's order may differ).
  const joined = clips.find(c => c.appliedTransition?.fromCallId === cl.callId);
  if (joined) return `${plan}；成片里接 ${joined.callId} 时实际是：${transitionText(joined) || "?"}`;
  if (next?.appliedTransition && !next.appliedTransition.fromCallId) return `${plan}；成片里接 ${next.callId} 时实际是：${transitionText(next) || "?"}`;
  return `${plan}；成片里这段后面接的片段不在当前计划里`;
}

export function overlapNote(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  const req = tr?.requestedOverlapSec ?? 0;
  const act = tr?.actualOverlapSec ?? 0;
  if (!tr || tr.mode === "opening" || req <= 0 || Math.abs(req - act) < 0.01) return "";
  return `接上一段时要求声音重叠 ${fmtSec(req)}s，成片实际 ${fmtSec(act)}s${act <= 0 ? "，落成了硬切" : ""}`;
}

const TRIM_SOURCE_TEXT: Record<string, string> = {
  studio: "你保存的切点", current_final_cut: "成片手动指定", edl: "剪辑表要求",
};

// Without an EDL row the in/out shown are the planned length; stage 05 picks its own window from it.
export function trimSourceText(cl: TimelineClip, edlFile: string | null | undefined) {
  if (cl.trimSource === "none") {
    if (edlFile === "edit_decision_plan.json") return "剪辑表里没有这段，按计划时长";
    if (edlFile === "edit_plan.json") return "旧剪辑表不读，按计划时长";
    return "没有剪辑表，按计划时长";
  }
  // The EDL was cut for another take: stage 05 (like the CLI) starts from [0, plan] and re-checks it on this take
  // (its source-length floor can make the out longer), so the shown window is provisional.
  if ((cl.trimSource || "edl") === "edl" && cl.edlWindowReset) return "剪辑表是为另一条 take 剪的，05 会按这条 take 重新定切点，先按计划时长显示";
  return TRIM_SOURCE_TEXT[cl.trimSource || "edl"] || "要求";
}

const TIMING_TEXT: Record<string, string> = {
  report: "按报告", report_audio: "按报告换算", estimated: "推算：按实际切点累加，未做帧对齐",
};

// What the film did with this clip, next to what is requested. `opened` is the clip as the desk was opened
// (not the values being edited).
export function isMasterLocked(cl: TimelineClip) {
  return cl.masterLocked ?? cl.appliedReason === "master_audio_sync_locked";
}

export function filmLines(opened: TimelineClip, edlFile: string | null | undefined) {
  const cl = opened;
  if (!cl.inFilm) return [];
  const lines: string[] = [];
  const req = `${trimSourceText(cl, edlFile)} ${fmtSec(cl.inSec)}–${fmtSec(cl.outSec)}s`;
  const applied = cl.appliedInSec != null && cl.appliedOutSec != null
    ? `成片实际 ${fmtSec(cl.appliedInSec)}–${fmtSec(cl.appliedOutSec)}s${cl.appliedReasonLabel ? `（${cl.appliedReasonLabel}）` : ""}`
    : "";
  // Stage 05 locks these to the song master before it reads any saved cut.
  const masterLocked = isMasterLocked(cl);
  if (cl.filmTakeUnresolved) {
    lines.push("成片用的 take 文件不在本项目里，同步回来之前不能重新导出");
    if (applied) lines.push(applied);
  } else if (cl.exportChangesTake) {
    const picked = cl.takes?.find(t => t.takeId === cl.selectedTakeId)?.label;
    lines.push(`成片里这段用的是另一条 take，下次导出换成${picked ? `「${picked}」` : "新选的 take"}`);
  } else if (applied) {
    const same = Math.abs((cl.appliedInSec ?? 0) - cl.inSec) < 0.02 && Math.abs((cl.appliedOutSec ?? 0) - cl.outSec) < 0.02;
    if (same) lines.push(applied);
    else if (cl.trimSource === "studio" && !masterLocked) {
      // A saved row with no out-point leaves the out-point to 05 (the edit plan's out, else its auto window).
      lines.push(cl.trimRaw && cl.trimRaw[1] == null
        ? `${applied}；下次导出入点改用你保存的 ${fmtSec(cl.inSec)}s，出点${cl.edlWindowReset ? "由 05 按这条 take 重新定（剪辑表是为另一条 take 剪的）" : edlFile === "edit_decision_plan.json" && cl.edlTrimOutSec != null ? "沿用剪辑表" : "仍由 05 自动决定"}`
        : `${applied}；下次导出改用你保存的 ${fmtSec(cl.inSec)}–${fmtSec(cl.outSec)}s`);
    }
    else lines.push(`${req} → ${applied}`);
  }
  if (masterLocked) lines.push("这段跟歌曲母带锁定，改切点导出时不会生效");
  if (cl.filmStartSec != null) {
    lines.push(`在成片 ${fmtSec(cl.filmStartSec)}–${fmtSec(cl.filmEndSec)}s（${TIMING_TEXT[cl.filmTimingSource || ""] || "来源未知"}）`);
  }
  return lines;
}

export function edlNoteFor(cut: FinalCutData) {
  if (cut.assemblyMode !== "native") return "";
  const tail = cut.filmDurationSec != null ? "；片段详情里的「成片实际」是这版成片真正用的切点" : "";
  const auto = "切点由 05 从计划时长出发自动决定（留气口、切在静音处或保住台词尾音）";
  if (cut.edlFile === "edit_plan.json") return `剪辑表是旧文件名 edit_plan.json，重新导出不会读它，${auto}${tail}`;
  if (!cut.edlFile) return `这个项目没有剪辑决策表，${auto}${tail}`;
  return "";
}
