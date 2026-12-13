import axios from "axios";
import { createApp, h, nextTick, ref, type App } from "vue";
import { ElButton, ElResult } from "element-plus";
import { isRtlLocale } from "@toonflow/i18n";
import "@/assets/main.scss";
import "element-plus/es/components/message-box/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/result/style/css";
import "element-plus/theme-chalk/dark/css-vars.css";

import { createCreationApp } from "@/bootstrap/creation";
import { actualPlatform } from "@/lib/platform";
import { getMissingBrowserFeatures } from "@/lib/browserCapabilities";
import { detectLocale, locale, setLocale, translate } from "@toonflow/i18n/vue";

setLocale(detectLocale(navigator.languages));
axios.interceptors.request.use(config => {
  if (typeof config.url === "string" && /^\/(?:api|mcp|a2a)\//.test(config.url)) config.url = config.url.slice(1);
  if (typeof config.baseURL === "string" && /^\/(?:api|mcp|a2a)\//.test(config.baseURL)) config.baseURL = config.baseURL.slice(1);
  return config;
});
document.documentElement.classList.toggle("dark", window.matchMedia("(prefers-color-scheme: dark)").matches);
document.documentElement.lang = locale.value;
document.documentElement.dir = isRtlLocale(locale.value) ? "rtl" : "ltr";
let app: App<Element> | undefined;
const requiresMobileWebViewUpdate = actualPlatform.isMobile && getMissingBrowserFeatures().length > 0;
let isMounted = false;

async function initialize() {
  if (requiresMobileWebViewUpdate) throw new Error("当前移动端浏览器内核缺少 Code2Verse Studio 所需能力。请更新 Code2Verse Studio 和系统浏览器内核；部分系统需要通过系统更新升级。更新完成后，请完全退出并重新打开 Code2Verse Studio。");
  app = await createCreationApp();
  app.mount("#app");
  isMounted = true;
}

void initialize().catch(async (error) => {
  console.error("页面初始化失败：", error);
  if (isMounted) app?.unmount();
  const disconnecting = ref(false);
  const recoveryError = ref("");
  async function disconnectRemote() {
    if (disconnecting.value) return;
    disconnecting.value = true;
    recoveryError.value = "";
    try {
      const response = await fetch("api/connection/disconnect", { method: "POST", headers: { "x-toonflow-workspace": "1" } });
      if (!response.ok) throw new Error((await response.json()).message || "切回本机失败，请重试");
      window.location.reload();
    } catch (cause) {
      recoveryError.value = cause instanceof Error ? cause.message : "切回本机失败，请重试";
      disconnecting.value = false;
    }
  }
  createApp({
    render: () => h(ElResult, {
      icon: "error",
      title: requiresMobileWebViewUpdate ? "需要更新系统浏览器内核" : translate("启动失败"),
      subTitle: error instanceof Error ? error.message : translate("无法加载应用，请重试。"),
    }, {
      extra: () => [h(ElButton, {
        type: "primary",
        disabled: disconnecting.value,
        onClick: () => window.location.reload(),
      }, () => translate("重试")),
      actualPlatform.isRemoteConnection ? h(ElButton, { loading: disconnecting.value, onClick: disconnectRemote }, () => translate("断开并独立运行")) : null,
      recoveryError.value ? h("p", { role: "alert" }, recoveryError.value) : null],
    }),
  }).mount("#app");
  await nextTick();
});
