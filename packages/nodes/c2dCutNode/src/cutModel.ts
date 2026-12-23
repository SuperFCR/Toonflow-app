// Cut desk data shapes (from the sidecar's finalCut05) and the wording shared by the card and the cut desk.
import { callLabel, enumLabel, hasChinese, hasEnumLabel, regenCauseLabel, takeLabel } from "@code2verse/node-shared/c2dLabels";
import type { ClipEdits, ClipSpeech } from "@code2verse/node-shared/c2dCutMarks";
import { openTodo, type C2dTodo, type C2dTodoItem } from "@code2verse/node-shared/c2dTodo";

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
  edlTrimInSec?: number;
  edlTrimOutSec?: number;
  transitionIn?: { type?: string };
  audioPolicy?: string;
  rationale?: string;
  flaggedForRegen?: boolean;
  // Why 05 asks for a re-shoot: "scene_editor_note:<layer>" from the scene editor, else the editor's own words.
  regenReason?: string | null;
  callId: string;
  // The current film shows a stand-in (or nothing) for this segment.
  missing?: boolean;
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
  // "stage05": 04 handed the export take to 05's scene editor for its content review (not unreviewed).
  selectedReviewHandoff?: "stage05" | null;
  // Take seconds of the export take: the heard dialogue, and the $0 source edits (read-only here; the save takes in/out).
  speech?: ClipSpeech | null;
  clipEdits?: ClipEdits | null;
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
  missingClipsCount?: number;
  missingSec?: number;
  // The whole-film review in one plain sentence.
  filmVerdict?: { level: "ok" | "warn" | "bad"; text: string } | null;
  // The project's to-do list (graph.storyline.todo); a sidecar that does not put it on this card sends none.
  todo?: C2dTodo | null;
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
    // The review's own words about the film, only for 「技术详情」.
    summary?: string | null;
  };
};

export const fmtSec = (v: number | null | undefined) => (v == null ? "?" : String(Math.round(v * 100) / 100));

/**
 * A segment as the user sees it: 「第 N 段」 in film order (the clips come in film order). A segment missing from the
 * list gets its id-based label; an id of another shape is never shown raw.
 */
export function clipName(callId: string | null | undefined, clips: readonly TimelineClip[]) {
  const label = callLabel(callId, clips.map(c => c.callId));
  return label && label !== callId ? label : callId ? "列表外的一段" : "";
}

const DIMENSION_LABELS: Record<string, string> = {
  character_count_blocking: "人物数量与站位",
  scene_wall_plausibility: "场景是否合理",
  facial_acting_eyeline: "表演与视线",
  edit_rhythm_audio_continuity: "剪辑节奏与声音连贯",
};
/** 「建议重拍」, with the cause when 05 gives one: the scene editor's root-cause layer, else the editor's Chinese words. */
export function regenText(cl: TimelineClip) {
  const cause = regenCauseLabel(cl.regenReason, "zh");
  return cause ? `建议重拍（重拍归因：${cause}）` : "建议重拍";
}

// Technical-check findings come as "<code>:<details>" (Code2Verse editing_agent / final_cut_verify), e.g.
// offscreen_vo_missing_in_render:('C_B14_S06__B14_S07', 'B14_S06', 'char_low_male_voice', '周念死后…', 0.0).
const ISSUE_CODE_TEXT: Record<string, string> = {
  unrepaired_stage04_defect: "画面里的问题剪不掉",
  offscreen_vo_missing_in_render: "画外音{line}没有混进成片",
  speech_missing_in_render: "台词{line}在成片里听不到",
  speech_text_missing_in_render: "台词{line}在成片里没识别出来",
  speech_outside_render_window: "台词{line}落在剪掉的部分里",
  speech_outside_explicit_cut: "台词{line}超出了手动指定的切点",
  speech_active_right_at_cut: "切点正好落在说话中间",
  speech_measurement_unavailable: "台词{line}没法测量",
  speech_cut_mid_word: "台词在一个字中间被切断",
  audio_hard_cut: "声音在切点处突然断开",
  unplanned_black_frames: "成片里有意外的黑场",
  unplanned_black_spans: "成片里有意外的黑场",
  true_peak_clipping: "声音峰值过高，可能爆音",
  av_duration_desync: "画面和声音的长度对不上",
  effective_duration_mismatch: "成片长度和计划不一致",
  missing_master_wav: "找不到歌曲母带的音频",
  master_waveform_correlation_low: "歌曲母带和成片对不齐",
  native_vo_planned_timing_replaced: "画外音的时间点被调整过",
};
const CODED_ISSUE_RE = /^([a-z][a-z0-9_]*):\s*([\s\S]*)$/;
const CALL_ID_RE = /\bC_[A-Za-z0-9_]+/;
const QUOTED_HAN_RE = /['"「]([^'"」]*\p{Script=Han}[^'"」]*)['"」]/u;

function shortLine(text: string) {
  const t = text.trim();
  return t.length > 24 ? `${t.slice(0, 24)}…` : t;
}

/** "<code>:<details>" in words with the segment it names, or null when the text is not such a finding. */
function codedFinding(text: string) {
  const m = CODED_ISSUE_RE.exec(text.trim());
  if (!m) return null;
  const [, code, rest] = m;
  const callId = CALL_ID_RE.exec(rest)?.[0] ?? null;
  const tail = callId ? rest.slice(rest.indexOf(callId) + callId.length).replace(/^[:@\s]+/, "") : "";
  const line = QUOTED_HAN_RE.exec(rest)?.[1] ?? (hasChinese(tail) ? tail : "");
  return { callId, text: (ISSUE_CODE_TEXT[code] ?? "技术检查发现一个问题").replace("{line}", line ? `「${shortLine(line)}」` : "") };
}

/**
 * What the film's checks found, in plain words: per segment, and for the whole film under the key "". The engine's
 * own sentences are never used here (see `rawFindings`).
 */
export function checkFindings(cut: FinalCutData) {
  const found = new Map<string, { text: string[]; failed: boolean }>();
  const add = (callId: unknown, text: string, failed: boolean) => {
    const key = typeof callId === "string" ? callId : "";
    const row = found.get(key) ?? { text: [], failed: false };
    if (!row.text.includes(text)) row.text.push(text);
    found.set(key, { text: row.text, failed: row.failed || failed });
  };
  const rows = [...(cut.qc?.issues ?? []), ...(cut.qc?.reworkRecommendations ?? [])];
  // The review's rows come first: they say that a segment failed, the coded ones say why.
  for (const row of rows) {
    if (typeof row === "string" || !row.call_id) continue;
    const dims = Array.isArray(row.failed_dimensions) ? row.failed_dimensions : row.dimension ? [row.dimension] : [];
    const what = [...new Set(dims.map(d => DIMENSION_LABELS[String(d)] || "其他方面"))].join("、");
    const warned = ["warn", "warning"].includes(String(row.verdict || "").toLowerCase());
    add(row.call_id, `成片审片${warned ? "有提醒" : "没有通过"}${what ? `：${what}` : ""}`, !warned);
  }
  for (const row of rows) {
    const text = typeof row === "string" ? row : typeof row.issue === "string" ? row.issue : "";
    const coded = codedFinding(text);
    if (coded) add(typeof row === "string" ? coded.callId : row.call_id ?? coded.callId, coded.text, false);
  }
  return found;
}

/** Every finding as the engine wrote it, once each, for 「技术详情」. */
export function rawFindings(cut: FinalCutData) {
  const lines = (cut.qc?.issues ?? []).map(issue => typeof issue === "string" ? issue
    : [issue.call_id, issue.issue || issue.notes || issue.message || issue.reason].filter(Boolean).join("："));
  return [...new Set([...lines, cut.qc?.summary ?? "", ...(cut.qc?.checks ?? []).map(ck => ck.summary ?? "")])].filter(Boolean);
}

export type ProblemRow = { callId: string; name: string; text: string; tone: "bad" | "warn"; item?: C2dTodoItem };

/**
 * One row per segment that still needs something, in film order. The project's to-do list decides when the graph
 * sends it, so the card and 「待办」 never disagree; without it the rows come from the film report.
 */
export function problemRows(cut: FinalCutData): ProblemRow[] {
  const clips = cut.clips ?? [];
  const items = cut.todo ? new Map(openTodo(cut.todo).map(item => [item.callId, item])) : null;
  const findings = checkFindings(cut);
  return clips.flatMap((cl): ProblemRow[] => {
    const filler = !cl.missing ? "" : cl.inFilm ? `成片里补位 ${fmtSec(Math.round(tickLength(cl) * 10) / 10)} 秒` : "成片里没有这一段";
    const row = { callId: cl.callId, name: clipName(cl.callId, clips), tone: cl.missing ? "bad" as const : "warn" as const };
    if (items) {
      const item = items.get(cl.callId);
      return item ? [{ ...row, tone: item.class === "must" ? "bad" : "warn", text: [item.reason, filler].filter(Boolean).join(" · "), item }] : [];
    }
    const text = cl.missing ? `没拍成，${filler}` : findings.get(cl.callId)?.text.join("；") || (cl.flaggedForRegen ? regenText(cl) : "");
    return text ? [{ ...row, text }] : [];
  });
}

/** Seconds a segment takes in the film, else what is planned. */
export function tickLength(cl: TimelineClip) {
  if (cl.filmStartSec != null && cl.filmEndSec != null) return cl.filmEndSec - cl.filmStartSec;
  return cl.durationSec || 2;
}

/** 110.8 → 「1:51」 */
export const clock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// Post-production music cues ({ movie_t0, movie_t1, instrument, ... }): 「第 1 处：0:09–0:21」.
export function postAudioCueText(cue: Record<string, unknown>, idx: number) {
  const t0 = typeof cue.movie_t0 === "number" ? cue.movie_t0 : null;
  const t1 = typeof cue.movie_t1 === "number" ? cue.movie_t1 : null;
  return `第 ${idx + 1} 处：${t0 != null && t1 != null ? `${clock(t0)}–${clock(t1)}` : "时间未记录"}`;
}

export function postAudioCueTitle(cue: Record<string, unknown>) {
  return [cue.cue_id, cue.instrument].filter(v => typeof v === "string" && v).join(" · ");
}

// Film versions (成片版本): final_vN.mp4 → 「第 N 版成片」; final.mp4 is shown only while it is the current film.
export function versionLabel(ver: FinalVersion) {
  const m = /^final_v(\d+)\.mp4$/i.exec(ver.name);
  if (!m) return ver.isCurrentFinal ? "当前成片" : "其他成片版本";
  return `第 ${Number(m[1])} 版成片${ver.isCurrentFinal ? "（当前）" : ""}`;
}

const CHECK_STATUS_TEXT: Record<QcCheck["status"], string> = {
  passed: "通过", warning: "有提醒", failed: "未通过", needs_confirmation: "待人工确认", not_run: "未运行",
};
const VERIFY_CHECK_LABELS: Record<string, string> = { visual_integrity: "画面完整", continuity: "跨镜一致", audio_edit: "声音剪辑" };
// The film checks by key (the sidecar label carries gate codes such as 「G6 物理检查」).
const CHECK_LABELS: Record<string, string> = {
  g6_physical: "技术检查（音画同步、响度）",
  g6_multimodal: "成片终审（AI 看片）",
  final_cut_verify: "成片核验（看画面、听声音）",
};
const CHECK_SHORT_LABELS: Record<string, string> = { g6_physical: "技术检查", g6_multimodal: "终审", final_cut_verify: "成片核验" };

export function checkLabel(ck: QcCheck) {
  return CHECK_LABELS[ck.key] || (hasChinese(ck.label) ? ck.label.replace(/^G\d+\s*/, "") : "其他检查");
}

/** One line for a film without a verdict, so the card never says 「待质检」 next to a passed check. */
export function qcPendingText(checks: QcCheck[] | undefined) {
  const short = (ck: QcCheck) => CHECK_SHORT_LABELS[ck.key] || checkLabel(ck);
  const passed = (checks ?? []).filter(ck => ck.status === "passed").map(short);
  const notRun = (checks ?? []).filter(ck => ck.status === "not_run").map(short);
  if (passed.length && notRun.length) return `${passed.join("、")}已通过 · ${notRun.join("和")}还没做`;
  return "还没有质检结论";
}

// Report files by name; the file name itself is not shown.
function checkSourceText(source: string) {
  return source.split("/").pop() === "final_cut_verify.json" ? "成片核验报告" : "成片报告";
}

export function checkStatusText(ck: QcCheck) {
  const base = CHECK_STATUS_TEXT[ck.status] || "状态未知";
  if (ck.key === "final_cut_verify" && ck.status !== "not_run" && ck.matchesFilm === false) return `${base}（质检已过期）`;
  return base;
}

export function checkTitle(ck: QcCheck) {
  const parts = [ck.source ? `来源：${checkSourceText(ck.source)}` : "没有找到报告"];
  if (ck.avDeltaSec != null) parts.push(`音画差 ${ck.avDeltaSec} 秒`);
  if (ck.truePeakDbfs != null) parts.push(`真峰值 ${ck.truePeakDbfs} dBFS`);
  if (ck.issues?.length) parts.push(`问题 ${ck.issues.length} 条`);
  if (ck.warnCount) parts.push(`提醒 ${ck.warnCount} 条`);
  if (ck.failCount) parts.push(`未通过 ${ck.failCount} 条`);
  if (ck.framesChecked != null) parts.push(`看了 ${ck.framesChecked} 帧`);
  if (ck.audioChecked) parts.push("听了声音");
  if (ck.flaggedChecks?.length) parts.push(`有问题的项：${ck.flaggedChecks.map(k => VERIFY_CHECK_LABELS[k] || "其他").join("、")}`);
  if (ck.status === "needs_confirmation") parts.push(ck.key === "g6_physical" ? "有测量没拿到结果，需要人工确认" : "判官没有给出可用结论，需要人工确认");
  if (ck.matchesFilm === true) parts.push("核的就是当前成片");
  if (ck.matchesFilm == null && ck.key === "final_cut_verify" && ck.status !== "not_run") parts.push("无法确认核的是不是当前成片");
  return parts.join(" · ");
}

// The join's name: the mode's Chinese label, else a Chinese label from the sidecar ("L-cut" is not shown).
function joinName(tr: AppliedTransition) {
  if (hasEnumLabel("transition", tr.mode)) return enumLabel("transition", tr.mode);
  if (hasChinese(tr.label)) return String(tr.label);
  return enumLabel("transition", tr.mode || tr.label);
}

// The film's join into this clip, e.g. 「声音延后切 0.4 秒」.
export function transitionText(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  if (!tr) return "";
  const ov = tr.actualOverlapSec ?? 0;
  return ["l_cut", "j_cut"].includes(tr.mode || "") && ov > 0 ? `${joinName(tr)} ${fmtSec(ov)} 秒` : joinName(tr);
}

export function transitionTagText(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  if (!tr) return "";
  return tr.mode === "opening" ? "成片：片头" : `成片·接上一段：${transitionText(cl)}`;
}

export function transitionTitle(cl: TimelineClip, clips: readonly TimelineClip[] = []) {
  const tr = cl.appliedTransition;
  if (!tr) return "";
  const from = tr.fromCallId ? `从${clipName(tr.fromCallId, clips)}接进来` : "";
  const motivation = tr.motivation ? `剪辑动机${hasChinese(tr.motivation) ? "" : "（英文原文）"}：${tr.motivation}` : "";
  return [from, motivation].filter(Boolean).join(" · ");
}

// 02B's handle extends this clip's sound past its out-point, so it shows up on the join into the next clip.
export function planHandleTitle(cl: TimelineClip, clips: TimelineClip[]) {
  const i = clips.findIndex(c => c.callId === cl.callId);
  const next = i >= 0 ? clips[i + 1] ?? null : null;
  const plan = next ? `计划：接${clipName(next.callId, clips)}时声音延后 ${cl.audioHandleSec} 秒切` : "计划：最后一段，后面没有可接的片段";
  if (!cl.inFilm) return plan;
  // The join out of this clip in the film is the one whose previous clip is this clip (the film's order may differ).
  const joined = clips.find(c => c.appliedTransition?.fromCallId === cl.callId);
  if (joined) return `${plan}；成片里接${clipName(joined.callId, clips)}时实际是：${transitionText(joined) || "?"}`;
  if (next?.appliedTransition && !next.appliedTransition.fromCallId) return `${plan}；成片里接${clipName(next.callId, clips)}时实际是：${transitionText(next) || "?"}`;
  return `${plan}；成片里这段后面接的片段不在当前计划里`;
}

export function overlapNote(cl: TimelineClip) {
  const tr = cl.appliedTransition;
  const req = tr?.requestedOverlapSec ?? 0;
  const act = tr?.actualOverlapSec ?? 0;
  if (!tr || tr.mode === "opening" || req <= 0 || Math.abs(req - act) < 0.01) return "";
  return `接上一段时要求声音重叠 ${fmtSec(req)} 秒，成片实际 ${fmtSec(act)} 秒${act <= 0 ? "，落成了直接切" : ""}`;
}

const TRIM_SOURCE_TEXT: Record<string, string> = {
  studio: "你保存的切点", current_final_cut: "成片手动指定", edl: "剪辑决策表要求",
};

// Without an EDL row the in/out shown are the planned length; stage 05 picks its own window from it.
export function trimSourceText(cl: TimelineClip, edlFile: string | null | undefined) {
  if (cl.trimSource === "none") {
    if (edlFile === "edit_decision_plan.json") return "剪辑决策表里没有这段，按计划时长";
    if (edlFile === "edit_plan.json") return "旧版剪辑决策表不再读取，按计划时长";
    return "没有剪辑决策表，按计划时长";
  }
  // The EDL was cut for another take: stage 05 (like the CLI) starts from [0, plan] and re-checks it on this take
  // (its source-length floor can make the out longer), so the shown window is provisional.
  if ((cl.trimSource || "edl") === "edl" && cl.edlWindowReset) return "剪辑决策表是为另一条生成版本剪的，导出时会按这一条重新定切点，先按计划时长显示";
  return TRIM_SOURCE_TEXT[cl.trimSource || "edl"] || "要求";
}

const TIMING_TEXT: Record<string, string> = {
  report: "按报告", report_audio: "按报告换算", estimated: "推算：按实际切点累加，没算自动对齐",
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
  const req = `${trimSourceText(cl, edlFile)} ${fmtSec(cl.inSec)}–${fmtSec(cl.outSec)} 秒`;
  const applied = cl.appliedInSec != null && cl.appliedOutSec != null
    ? `成片实际 ${fmtSec(cl.appliedInSec)}–${fmtSec(cl.appliedOutSec)} 秒${cl.appliedReasonLabel ? `（${cl.appliedReasonLabel}）` : ""}`
    : "";
  // Stage 05 locks these to the song master before it reads any saved cut.
  const masterLocked = isMasterLocked(cl);
  if (cl.filmTakeUnresolved) {
    lines.push("成片用的那一条生成版本在这台电脑上找不到，找回来之前不能重新导出");
    if (applied) lines.push(applied);
  } else if (cl.exportChangesTake) {
    const pick = cl.takes?.find(t => t.takeId === cl.selectedTakeId);
    const picked = pick ? takeLabel(pick.label) || takeLabel(pick.takeId) : "";
    lines.push(`成片里这段用的是另一条生成版本，下次导出换成${picked ? `「${picked}」` : "新选的那一条"}`);
  } else if (applied) {
    const same = Math.abs((cl.appliedInSec ?? 0) - cl.inSec) < 0.02 && Math.abs((cl.appliedOutSec ?? 0) - cl.outSec) < 0.02;
    if (same) lines.push(applied);
    else if (cl.trimSource === "studio" && !masterLocked) {
      // A saved row with no out-point leaves the out-point to 05 (the edit plan's out, else its auto window).
      lines.push(cl.trimRaw && cl.trimRaw[1] == null
        ? `${applied}；下次导出入点改用你保存的 ${fmtSec(cl.inSec)} 秒，出点${cl.edlWindowReset ? "按这一条重新定（剪辑决策表是为另一条生成版本剪的）" : edlFile === "edit_decision_plan.json" && cl.edlTrimOutSec != null ? "沿用剪辑决策表" : "仍由自动剪辑决定"}`
        : `${applied}；下次导出改用你保存的 ${fmtSec(cl.inSec)}–${fmtSec(cl.outSec)} 秒`);
    }
    else lines.push(`${req} → ${applied}`);
  }
  if (masterLocked) lines.push("这段跟歌曲对齐，改切点导出时不会生效");
  if (cl.filmStartSec != null) {
    lines.push(`在成片 ${fmtSec(cl.filmStartSec)}–${fmtSec(cl.filmEndSec)} 秒（${TIMING_TEXT[cl.filmTimingSource || ""] || "来源未知"}）`);
  }
  return lines;
}

export function edlNoteFor(cut: FinalCutData) {
  if (cut.assemblyMode !== "native") return "";
  const tail = cut.filmDurationSec != null ? "；片段详情里的「成片实际」是这版成片真正用的切点" : "";
  const auto = "切点由自动剪辑从计划时长出发决定（留气口、切在静音处或保住台词尾音）";
  if (cut.edlFile === "edit_plan.json") return `剪辑决策表是旧版格式，重新导出不会读它，${auto}${tail}`;
  if (!cut.edlFile) return `这个项目没有剪辑决策表，${auto}${tail}`;
  return "";
}
