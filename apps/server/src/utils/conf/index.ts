import conf from "conf";
import { lstatSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from "@code2verse/file";
import { resolve } from "node:path";
import type { RemoteTeam } from "@/utils/teams";
import type { A2aSettings } from "@/agent/a2a/settings";
import { normalizeNodeMenu, serializeNodeMenu } from "@/lib/nodeMenu";
import type { SavedMcpServer } from "@code2verse/mcp/client";

// 兼容旧启动脚本设置的 TOONFLOW_DATA_DIR 环境变量
const dataDirectory = process.env.CODE2VERSE_DATA_DIR ?? process.env.TOONFLOW_DATA_DIR ?? resolve(import.meta.dirname, "../../../../../data");
mkdirSync(dataDirectory, { recursive: true });
const configDirectory = realpathSync(dataDirectory);
process.env.CODE2VERSE_DATA_DIR = configDirectory;

const config = new conf<{ settings: Record<string, unknown>; pluginInstalledAt: Record<string, number>; mediaGenerationDisabledOnce: boolean; disabledSkills: string[]; mcpServers: SavedMcpServer[]; mcpBundles: Record<string, string>; toolConfigs: Record<string, Record<string, unknown>>; nodeConfigs: Record<string, Record<string, unknown>>; extConfigs: Record<string, Record<string, unknown>>; remoteConnections: Record<string, RemoteTeam>; a2a: A2aSettings }>({
  cwd: configDirectory,
  configName: "settings",
  configFileMode: 0o600,
  watch: true,
});

export function removeLegacySettings(settings: Record<string, unknown>) {
  let changed = false;
  // ACT: 只清理已废弃字段，保留其他设置和插件配置。
  for (const [record, key] of [
    [settings, "developerConfirmed"],
    [settings, "network"],
    // 清理旧版设置文件中遗留的多租户开关字段
    [settings, "multiTenantEnabled"],
    [settings, "privacy"],
    // 兼容清理旧版设置文件中遗留的 toonflowProvider 字段
    [settings, "toonflowProvider"],
    // 兼容清理旧版设置文件中遗留的 toonflowAccount 字段
    [settings, "toonflowAccount"],
    // 清理旧版设置文件中遗留的线上插件市场标识字段
    [settings, "pluginMarketIdentifiers"],
    [settings.general, "systemPrompt"],
    [settings.ui, "startupAnimation"],
    [settings.ui, "mobileScale"],
    // 兼容清理旧版设置文件中遗留的 toonflow.developer 存储项
    [settings.stores, "toonflow.developer"],
    [settings.stores, "code2verse.developer"],
  ] as const) {
    if (record && typeof record === "object" && !Array.isArray(record) && Object.hasOwn(record, key)) {
      Reflect.deleteProperty(record, key);
      changed = true;
    }
  }
  const stores = settings.stores;
  if (stores && typeof stores === "object" && !Array.isArray(stores)) {
    const storeRecord = stores as Record<string, unknown>;
    for (const key of Object.keys(storeRecord)) {
      // 兼容把旧版设置文件 stores 中的 toonflow.* / toonflow:* 键名迁移为 code2verse.* / code2verse:*
      const migratedKey = key.startsWith("toonflow.")
        // 兼容截取旧版 toonflow.* 键名前缀长度
        ? `code2verse.${key.slice("toonflow.".length)}`
        // 兼容识别旧版设置文件 stores 中的 toonflow:* 键名
        : key.startsWith("toonflow:")
          // 兼容截取旧版 toonflow:* 键名前缀长度
          ? `code2verse:${key.slice("toonflow:".length)}`
          : undefined;
      if (!migratedKey) continue;
      if (!Object.hasOwn(storeRecord, migratedKey)) storeRecord[migratedKey] = storeRecord[key];
      Reflect.deleteProperty(storeRecord, key);
      changed = true;
    }
  }
  return changed;
}

export function cleanNodeMenuSettings(settings: Record<string, unknown>) {
  const general = settings.general;
  if (!general || typeof general !== "object" || Array.isArray(general) || !Object.hasOwn(general, "nodeMenu")) return false;
  const record = general as Record<string, unknown>;
  const installedTypes = new Set<string>();
  try {
    // ACT: 仅扫描已安装文件名；禁用节点保留配置，菜单清理与同步存盘间不插入异步等待。
    for (const file of readdirSync(resolve(configDirectory, "nodes"), { withFileTypes: true })) {
      if (file.isFile() && /^[a-z][a-zA-Z0-9]*\.umd\.js$/.test(file.name)) installedTypes.add(`remote-${file.name.slice(0, -7)}`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const nodeMenu = serializeNodeMenu(normalizeNodeMenu(record.nodeMenu), installedTypes);
  if (!nodeMenu.length) {
    delete record.nodeMenu;
    return true;
  }
  if (JSON.stringify(record.nodeMenu) === JSON.stringify(nodeMenu)) return false;
  record.nodeMenu = nodeMenu;
  return true;
}

const settings = config.get("settings", {});
if (removeLegacySettings(settings)) config.set("settings", settings);
// 清理旧版顶层配置中遗留的线上插件市场标识与设备互联配对记录
for (const key of ["pluginMarketIdentifiers", "mobileLink"] as const) {
  if (config.has(key as never)) config.delete(key as never);
}

if (!config.get("mediaGenerationDisabledOnce", false)) {
  const toolsDirectory = resolve(configDirectory, "tools");
  let legacyToolInstalled = false;
  try {
    const directory = lstatSync(toolsDirectory);
    if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("工具目录不能是符号链接或文件");
    legacyToolInstalled = readdirSync(toolsDirectory, { withFileTypes: true }).some(file => file.name === "mediaGeneration.tool.js" && file.isFile());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (legacyToolInstalled) {
    const markerPath = resolve(toolsDirectory, "mediaGeneration.disabled");
    try { writeFileSync(markerPath, "", { flag: "wx" }); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !lstatSync(markerPath).isFile()) throw error;
    }
  }
  // ACT: 只禁用升级前的旧安装一次；后续手动启用、重装和重启均保留用户选择。
  config.set("mediaGenerationDisabledOnce", true);
}

export default config;
