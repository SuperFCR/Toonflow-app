// 网页版独立服务端运行环境判断，每次调用读取当前环境变量，不在导入时缓存。
export function getRuntimePlatform() {
  const os = (process.platform as string) === "openharmony" || (process.platform === "linux" && process.env.TOONFLOW_PLATFORM === "ohos") ? "ohos" : process.platform;
  const development = process.env.NODE_ENV === "dev";
  const desktopSystem = process.platform === "win32" || process.platform === "darwin";
  const nativeDevelopment = desktopSystem && development;

  return {
    os,
    development,
    local: nativeDevelopment,
    nativeDevelopment,
    browserSupported: development,
    // 独立 Linux 服务保留服务器工作区边界；本机开发模式限制 Host。
    requiresLocalHost: nativeDevelopment,
  };
}
