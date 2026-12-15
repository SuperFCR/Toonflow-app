import { computed, reactive, ref, shallowRef, watch } from "vue";
import { locale, translate } from "@code2verse/i18n/vue";
import http from "@/lib/http";

export type RetryImage = { id: string; title: string; model: string | null };
type Proposal =
  | { kind: "retry"; cards: RetryImage[] }
  | { kind: "option"; approvalId: string; optionId: string }
  | { kind: "directive"; approvalId: string; directive: string };
type DirectorThread = {
  enabled: true;
  model: string;
  turnId: string | null;
  revision: string;
  turns: { role: "user" | "director"; text: string }[];
  notice: { id: string; text: string; english?: string } | null;
  action: Proposal | null;
};
type Response = DirectorThread | { enabled: false };

const url = "api/c2d/directorThread";
export function readDirectorThread(projectId: string) {
  return http<Response>({ method: "GET", url, params: { projectId } });
}

// A project thread survives a fresh chat session and never shares a draft with another project.
export function useDirectorThread(project: () => string, activity: () => string) {
  const thread = shallowRef<Response>();
  const question = ref("");
  const error = ref("");
  const loading = ref(false);
  const retrying = ref("");
  const retryResult = ref("");
  let seq = 0;

  async function refresh() {
    const projectId = project();
    if (!projectId || question.value || retrying.value) return;
    const current = ++seq;
    loading.value = true;
    try {
      const data = await readDirectorThread(projectId);
      if (seq === current) thread.value = data;
    } catch (err) {
      if (seq === current) error.value = (err as Error).message;
    } finally {
      if (seq === current) loading.value = false;
    }
  }

  watch(project, () => {
    seq++;
    thread.value = undefined;
    question.value = error.value = retrying.value = retryResult.value = "";
    loading.value = false;
  }, { flush: "sync" });
  watch([project, activity], () => void refresh(), { immediate: true });

  const data = computed(() => thread.value?.enabled ? thread.value : undefined);
  const active = computed(() => !!project() && thread.value?.enabled !== false);
  async function send(text: string) {
    const projectId = project();
    if (!projectId || !text.trim() || question.value) return false;
    if (text.trim().length > 4000) {
      error.value = translate("请将每条导演消息控制在 4000 个字符以内。");
      return false;
    }
    error.value = "";
    if (!data.value) await refresh();
    if (!data.value || projectId !== project() || question.value) return false;
    const current = ++seq;
    loading.value = false;
    retryResult.value = "";
    question.value = text.trim();
    try {
      const updated = await http<DirectorThread>({
        method: "POST", url, timeout: 115000,
        data: { projectId, revision: data.value.revision, locale: locale.value, text: question.value },
      });
      if (seq !== current) return false;
      thread.value = updated;
      return true;
    } catch (err) {
      if (seq === current) error.value = (err as Error).message;
      return false;
    } finally {
      if (seq === current) {
        question.value = "";
        if (error.value) void refresh();
      }
    }
  }
  return reactive({ active, data, question, error, loading, retrying, retryResult, send, refresh });
}
