export const legacyPluginMessage = "这个插件是用旧版脚手架构建的，请用当前的脚手架重新构建后再安装";

export function throwLegacyPlugin(): never {
  throw Object.assign(new Error(legacyPluginMessage), { status: 400, code: "ELEGACYPLUGIN" });
}

export function assertCurrentPluginHeader(source: string) {
  const match = /^\/\*!\s*([a-z][a-zA-Z0-9]*)(Node|Tool|Ext|ToolClient):/.exec(source);
  if (match && match[1] !== "code2verse") throwLegacyPlugin();
}

export function assertCurrentNodeSource(source: string, name?: string) {
  assertCurrentPluginHeader(source);
  if (!source.includes("code2verseNodeHost") && /\b[a-z][a-zA-Z0-9]*NodeHost\b/.test(source)) throwLegacyPlugin();
  if (name && !source.includes(`code2verseNodes.${name}`) && new RegExp(`\\b[a-z][a-zA-Z0-9]*Nodes\\.${name}\\b`).test(source)) {
    throwLegacyPlugin();
  }
}

export function assertCurrentToolSource(source: string) {
  assertCurrentPluginHeader(source);
  const secondLine = source.split(/\r?\n/, 2)[1];
  if (secondLine) {
    const clientMatch = /^\/\*!\s*([a-z][a-zA-Z0-9]*)ToolClient:/.exec(secondLine);
    if (clientMatch && clientMatch[1] !== "code2verse") throwLegacyPlugin();
  }
  for (const match of source.matchAll(/["']([a-z][a-zA-Z0-9]*):tool-(?:zod|i18n)["']/g)) {
    if (match[1] !== "code2verse") throwLegacyPlugin();
  }
}

export function assertCurrentToolClientCode(code: string) {
  if ((!code.includes("code2verseToolHost") && /\b[a-z][a-zA-Z0-9]*ToolHost\b/.test(code))
    || (!code.includes("code2verseToolViews") && /\b[a-z][a-zA-Z0-9]*ToolViews\b/.test(code))) {
    throwLegacyPlugin();
  }
}

export function assertCurrentExtSource(source: string) {
  assertCurrentPluginHeader(source);
  if (!source.includes("code2verseExts") && /\b[a-z][a-zA-Z0-9]*Exts\b/.test(source)) throwLegacyPlugin();
}
