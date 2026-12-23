import { c2dPost, emitC2dOpenCameraDesk, emitC2dOpenRevise, emitC2dPlayFilmRange } from "./c2dClient";
import { settle } from "./uiMotion";

// The one to-do list of a project (sidecar monitor/studio_sidecar/todo_list.py, graph.storyline.todo). Every count on
// the page reads `counts.open`; an item is one segment (or shot, scene, stage, the film) with all its reasons inside.

export type C2dTodoAction = "fix" | "desk" | "shoot" | "keep" | "watch" | "export" | "continue" | "locate";

export type C2dTodoItem = {
  key: string;
  /** must: the film has no real picture there; decide: it uses something not approved; info: folded, never counted. */
  class: "must" | "decide" | "info";
  state: "open" | "kept" | "running";
  unit: "call" | "shot" | "scene" | "stage" | "film";
  stage: string;
  stageZh: string;
  title: string;
  reason: string;
  more: string[];
  /** Engine wording, only under 「技术详情」. */
  raw: string[];
  seconds: number | null;
  startSec: number | null;
  endSec: number | null;
  callId: string | null;
  shotId: string | null;
  sceneId: string | null;
  frameId: string | null;
  sectionId: string | null;
  callIds?: string[];
  thumbUrl: string | null;
  /** The first one is the main button. */
  actions: C2dTodoAction[];
  fingerprint: string;
  keptAt: string | null;
};

export type C2dTodo = {
  counts: { must: number; decide: number; info: number; open: number; kept: number; running: number };
  items: C2dTodoItem[];
};

/** Open items of one story frame or section. */
export type C2dTodoCount = { must: number; decide: number };

export const todoActionLabels: Record<C2dTodoAction, string> = {
  fix: "返修",
  desk: "调机位",
  shoot: "补拍",
  keep: "保留现状",
  watch: "看这一段",
  export: "导出成片",
  continue: "继续制作",
  locate: "在故事板定位",
};

export const openTodo = (todo: C2dTodo | null | undefined) => todo?.items.filter(item => item.state === "open" && item.class !== "info") ?? [];

export type C2dTodoDecidedDetail = { projectId: string; key: string; state: "open" | "kept" };

/**
 * Keep an item as it is, or take that back; refused by the sidecar when the item changed meanwhile. The page's counts
 * follow at once (c2dTodoDecided, after the sweep over `row`); the graph brings the same a few seconds later.
 */
export async function decideTodo(projectId: string, item: Pick<C2dTodoItem, "key" | "fingerprint">, action: "accept" | "undo", row?: Element | null) {
  await c2dPost("pendingDecision", { projectId, key: item.key, fingerprint: item.fingerprint, action });
  if (action === "accept") await settle(row);
  const detail: C2dTodoDecidedDetail = { projectId, key: item.key, state: action === "accept" ? "kept" : "open" };
  window.dispatchEvent(new CustomEvent("c2dTodoDecided", { detail }));
}

/** The list with one item kept or open again, counted as the sidecar counts it (todo_counts). */
export function withTodoState(todo: C2dTodo, key: string, state: C2dTodoItem["state"]): C2dTodo {
  const items = todo.items.map(item => item.key === key ? { ...item, state } : item);
  const open = (kind: C2dTodoItem["class"]) => items.filter(item => item.state === "open" && item.class === kind).length;
  const [must, decide, info] = [open("must"), open("decide"), open("info")];
  return { items, counts: { ...todo.counts, must, decide, info, open: must + decide, kept: items.filter(item => item.state === "kept").length } };
}

const stageSources: Record<string, string> = { "02B": "storyboard", "03": "shot_package", "04": "generation", "05": "final_cut" };

/** Open the place where an item is dealt with; false when the caller has to do it (keep, continue). */
export function runTodoAction(projectId: string, item: C2dTodoItem, action: C2dTodoAction): boolean {
  const { callId, shotId } = item;
  if (action === "fix" && callId) emitC2dOpenRevise({ projectId, callId, source: "fix_segment" });
  else if (action === "desk" && shotId) emitC2dOpenCameraDesk({ projectId, shotId });
  else if (action === "watch" && item.startSec != null && item.endSec != null) {
    emitC2dPlayFilmRange({ projectId, startSec: item.startSec, endSec: item.endSec, label: item.title });
  } else if (action === "export") window.dispatchEvent(new CustomEvent("c2dExportFilm", { detail: { projectId } }));
  else if (action === "shoot" || action === "locate") {
    window.dispatchEvent(new CustomEvent("c2dLocateTarget", {
      detail: {
        projectId,
        // A record about several segments leads to the first of them.
        callId: callId ?? (item.class === "info" ? item.callIds?.[0] : null),
        shot: shotId,
        sceneId: item.sceneId,
        source: stageSources[item.stage],
        openRollout: action === "shoot",
      },
    }));
  } else return false;
  return true;
}
