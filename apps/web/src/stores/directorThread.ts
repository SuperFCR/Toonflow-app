import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from "vue";
import { directorDecoder, directorIdleMs, directorLimitMs, directorMime, type DirectorFrame, type FocusTarget } from "@code2verse/server/directorStream";
import type { C2dEstimateResponse } from "@code2verse/node-shared/c2dCost";
import { locale, translate } from "@code2verse/i18n/vue";
import http from "@/lib/http";

export type RetryImage = { id: string; title: string; model: string | null; version?: string };
export type RetryQuote = { id: string; quote: C2dEstimateResponse };
type Proposal =
  | { kind: "retry"; cards: RetryImage[]; quotes?: RetryQuote[] }
  | { kind: "option"; approvalId: string; optionId: string }
  | { kind: "directive"; approvalId: string; directive: string };
export type DirectorThread = {
  enabled: true;
  model: string;
  turnId: string | null;
  revision: string;
  turns: { role: "user" | "director" | "studio"; text: string }[];
  notice: { id: string; text: string; english?: string; imageCount?: number } | null;
  action: Proposal | null;
};
type Response = DirectorThread | { enabled: false };
type Turn = DirectorThread["turns"][number];

const url = "api/c2d/directorThread";
export function readDirectorThread(projectId: string) {
  return http<Response>({ method: "GET", url, params: { projectId } });
}

async function streamReply(body: object, controller: AbortController, update: (event: DirectorFrame<DirectorThread>) => void) {
  const expire = () => controller.abort(new DOMException("Timeout", "TimeoutError"));
  const limit = setTimeout(expire, directorLimitMs);
  let idle = setTimeout(expire, directorIdleMs);
  try {
    const response = await fetch(url, {
      method: "POST", signal: controller.signal, body: JSON.stringify(body),
      headers: { Accept: directorMime, "Accept-Language": locale.value, "Content-Type": "application/json", "x-code2verse-workspace": "1" },
    });
    if (!response.headers.get("Content-Type")?.includes(directorMime)) {
      const legacy = await response.json();
      if (response.ok && legacy.data?.enabled) return legacy.data as DirectorThread;
      throw Object.assign(new Error(legacy.message || translate("总导演没有返回可用的答复，请重新发送。")), { status: response.status });
    }
    const reader = response.body!.getReader();
    const decode = directorDecoder<DirectorThread>();
    for (;;) {
      const { done, value } = await reader.read();
      clearTimeout(idle);
      idle = setTimeout(expire, directorIdleMs);
      for (const frame of decode(value)) {
        if (frame.type === "error") {
          throw Object.assign(new Error(frame.message || translate("总导演没有返回可用的答复，请重新发送。")), { status: frame.status });
        }
        if (frame.type === "result") return frame.thread;
        update(frame);
      }
      if (done) throw new Error(translate("总导演服务连接中断，请稍后重新发送。"));
    }
  } finally {
    clearTimeout(idle);
    clearTimeout(limit);
  }
}

// A project thread survives a fresh chat session and never shares a draft with another project.
// `clock(true)` stamps the turns found when the thread first loads, `clock(false)` the ones that arrive later.
export function useDirectorThread(project: () => string, activity: () => string, clock: (history: boolean) => number) {
  const thread = shallowRef<Response>();
  /** When each turn first appeared in this session, parallel to `data.turns`. */
  const stamps = shallowRef<number[]>([]);
  const question = ref("");
  const error = ref("");
  const retrying = ref("");
  const retryResult = ref("");
  const status = ref("");
  const thinking = ref("");
  const partial = ref("");
  /** What the last answered message was about: the director's proposal repeats its words, not its subject. */
  const focus = shallowRef<{ turnId: string | null; targets: FocusTarget[] }>();
  let seq = 0;
  let controller: AbortController | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    controller?.abort();
  }

  // The engine appends turns and keeps the last 80, so the old list minus a dropped head is a prefix of the new one.
  function adopt(next: Response) {
    const old = thread.value?.enabled ? thread.value.turns : undefined;
    const turns = next.enabled ? next.turns : [];
    const same = (turn: Turn, index: number) => turn.role === turns[index]?.role && turn.text === turns[index]?.text;
    if (!old) stamps.value = turns.map(() => clock(true));
    else {
      const dropped = old.findIndex((_, start) => old.slice(start).every((turn, index) => same(turn, index)));
      const kept = dropped < 0 ? [] : stamps.value.slice(dropped, dropped + turns.length);
      const now = clock(false);
      stamps.value = [...kept, ...turns.slice(kept.length).map(() => now)];
    }
    thread.value = next;
  }
  onScopeDispose(() => {
    clearTimeout(refreshTimer);
    cancel();
  });

  async function refresh() {
    clearTimeout(refreshTimer);
    const projectId = project();
    if (!projectId || question.value || retrying.value) return;
    const current = ++seq;
    try {
      const data = await readDirectorThread(projectId);
      if (seq !== current) return;
      if (data.enabled && thread.value?.enabled && data.revision !== thread.value.revision) error.value = "";
      adopt(data);
    } catch (err) {
      if (seq === current) error.value = (err as Error).message;
    }
  }

  watch(project, () => {
    cancel();
    clearTimeout(refreshTimer);
    status.value = thinking.value = partial.value = "";
    seq++;
    thread.value = undefined;
    focus.value = undefined;
    stamps.value = [];
    question.value = error.value = retrying.value = retryResult.value = "";
  }, { flush: "sync" });
  watch([project, activity], ([id]) => {
    clearTimeout(refreshTimer);
    if (id) refreshTimer = setTimeout(refresh, 180);
  }, { immediate: true });

  const data = computed(() => thread.value?.enabled ? thread.value : undefined);
  const active = computed(() => !!project() && thread.value?.enabled !== false);
  async function send(text: string, choice?: "quote" | "defer", focusTargets?: FocusTarget[]) {
    const projectId = project();
    if (!projectId || !text.trim() || question.value || retrying.value) return false;
    if (text.trim().length > 4000) {
      error.value = translate("请将每条导演消息控制在 4000 个字符以内。");
      return false;
    }
    error.value = "";
    if (!data.value) await refresh();
    if (!data.value || projectId !== project() || question.value) return false;
    const current = ++seq;
    const request = new AbortController();
    controller = request;
    retryResult.value = thinking.value = partial.value = "";
    status.value = translate("总导演正在查看项目记录…");
    question.value = text.trim();
    try {
      const updated = await streamReply({ projectId, revision: data.value.revision, locale: locale.value,
        text: question.value, choice, focusTargets }, request, frame => {
        if (seq !== current || request.signal.aborted) return;
        if (frame.type === "status") status.value = frame.text;
        if (frame.type === "thinking") thinking.value += frame.delta;
        if (frame.type === "delta") partial.value += frame.delta;
      });
      request.signal.throwIfAborted();
      if (seq !== current) return false;
      adopt(updated);
      // ACT: kept in memory only; after a reload the proposal is sent as the director wrote it.
      focus.value = { turnId: updated.turnId, targets: focusTargets ?? [] };
      return true;
    } catch (err) {
      if (seq !== current) return false;
      if (request.signal.aborted) {
        if (request.signal.reason?.name === "TimeoutError") error.value = translate("等待总导演回复超时，请稍后重新发送。");
      } else {
        error.value = err instanceof TypeError || err instanceof SyntaxError
          ? translate("总导演服务连接中断，请稍后重新发送。") : (err as Error).message;
        if ((err as { status?: number }).status === 409) refreshTimer = setTimeout(refresh, 180);
      }
      return false;
    } finally {
      request.abort();
      if (controller === request) controller = undefined;
      if (seq === current) question.value = status.value = thinking.value = partial.value = "";
    }
  }
  return reactive({ active, data, stamps, question, status, thinking, partial, focus, error, retrying, retryResult, send, refresh, cancel });
}
