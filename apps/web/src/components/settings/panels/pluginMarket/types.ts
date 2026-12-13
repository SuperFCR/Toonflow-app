import type { Rule } from "@form-create/element-ui";
import type { Raw } from "vue";

export type PluginType = "node" | "skill" | "tool" | "agent" | "ext";

export interface Plugin {
  key: string;
  marketIdentifiers?: string[];
  type: PluginType;
  name: string;
  displayName: string;
  author?: string;
  description?: string;
  readme?: string;
  github?: string;
  version?: string;
  installedAt?: number;
  enabled?: boolean;
  builtin?: boolean;
  /** C2D: 固定节点（白模预演 TrumanMap），不能从外部更新、覆盖或卸载。 */
  pinned?: boolean;
  canConfigure?: boolean;
  canManage?: boolean;
  configRules?: Raw<Rule[]>;
  config?: Record<string, unknown>;
  kind?: "local" | "remote";
  cardUrl?: string;
  loadError?: string;
}
