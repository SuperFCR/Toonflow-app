import { onScopeDispose } from "vue";
import { createLocalModelClient } from "@code2verse/plugin-server/localModelClient";

export * from "@code2verse/plugin-server/localModelClient";

export function useNodeModel() {
  const lifetime = new AbortController();
  onScopeDispose(() => lifetime.abort());
  return createLocalModelClient(lifetime.signal);
}
