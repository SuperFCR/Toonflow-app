// 兼容读取并一次性迁移旧版浏览器存储中的 toonflow.* 键名
const legacyDotPrefix = "toonflow.";
// 兼容读取并一次性迁移旧版浏览器存储中的 toonflow:* 键名
const legacyColonPrefix = "toonflow:";
const dotPrefix = "code2verse.";
const colonPrefix = "code2verse:";

export const clipboardDbName = "code2verse.nodeClipboard";
// 兼容读取并清理旧版节点剪贴板 IndexedDB 数据库名 toonflow.nodeClipboard
export const legacyClipboardDbName = "toonflow.nodeClipboard";

export function legacyStorageKey(key: string): string | undefined {
  if (key.startsWith(dotPrefix)) return `${legacyDotPrefix}${key.slice(dotPrefix.length)}`;
  if (key.startsWith(colonPrefix)) return `${legacyColonPrefix}${key.slice(colonPrefix.length)}`;
  return undefined;
}

export function readMigratedLocalStorage(key: string, explicitLegacyKey = legacyStorageKey(key)): string | null {
  try {
    const current = localStorage.getItem(key);
    if (current !== null) {
      if (explicitLegacyKey && localStorage.getItem(explicitLegacyKey) !== null) {
        localStorage.removeItem(explicitLegacyKey);
      }
      return current;
    }
    if (!explicitLegacyKey) return null;
    const legacy = localStorage.getItem(explicitLegacyKey);
    if (legacy === null) return null;
    localStorage.setItem(key, legacy);
    localStorage.removeItem(explicitLegacyKey);
    return legacy;
  } catch {
    return null;
  }
}

export const migratedLocalStorage = {
  getItem(key: string): string | null {
    return readMigratedLocalStorage(key);
  },
  setItem(key: string, value: string): void {
    localStorage.setItem(key, value);
    const legacy = legacyStorageKey(key);
    if (legacy && localStorage.getItem(legacy) !== null) localStorage.removeItem(legacy);
  },
  removeItem(key: string): void {
    localStorage.removeItem(key);
    const legacy = legacyStorageKey(key);
    if (legacy && localStorage.getItem(legacy) !== null) localStorage.removeItem(legacy);
  },
};
