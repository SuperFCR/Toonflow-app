import type { FocusTarget } from "@code2verse/server/directorStream";
import type { AgentMention } from "@code2verse/server/agent/types";

type CanvasNode = { id: string; label?: unknown; data: Record<string, unknown> };
type Reference = Extract<AgentMention["source"], { kind: "canvas" }>;
export type DirectorCanvas = { getDirectorFocus?: (refs: Reference[]) => FocusTarget[] };

function focusNode(node: CanvasNode): FocusTarget {
  const item = node.data.c2d as Record<string, string> | undefined;
  const title = item?.title || node.data.label || node.label;
  const label = typeof title === "string" ? title.slice(0, 200) : undefined;
  for (const [kind, stage] of [["card", "assets_02a"], ["call", "generation"], ["shot", "storyboard_02b"],
    ["beat", "storyboard_02b"], ["scene", "upstream_01"]] as const) {
    const id = item?.[`${kind}Id`];
    if (typeof id === "string" && id.length && id.length <= 128) return { id, kind, stage, title: label };
  }
  return { id: node.id, kind: "node", title: label };
}

export function directorFocus(canvasId: string, selected: CanvasNode[], find: (id: string) => CanvasNode | undefined, refs: Reference[]) {
  const targets = new Map<string, FocusTarget>();
  function add(target: FocusTarget) {
    if (target.id.length && target.id.length <= 128 && targets.size < 16) targets.set(`${target.kind}/${target.id}`, target);
  }
  for (const ref of refs) {
    const node = ref.canvasId === canvasId && find(ref.nodeId);
    add(node ? focusNode(node) : { kind: "node", id: ref.nodeId, title: ref.nodeName.slice(0, 200) });
  }
  for (const node of selected) {
    if (targets.size >= 16) break;
    add(focusNode(node));
  }
  return [...targets.values()];
}
