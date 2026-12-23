import axios from "axios";
import { createApp, h, nextTick, type App } from "vue";
import { ElButton, ElResult } from "element-plus";
import { isRtlLocale } from "@code2verse/i18n";
import "@/assets/main.scss";
import "element-plus/es/components/message-box/style/css";
import "element-plus/es/components/button/style/css";
import "element-plus/es/components/result/style/css";
import "element-plus/theme-chalk/dark/css-vars.css";
import "@/assets/motion.scss";

import { createCreationApp } from "@/bootstrap/creation";
import { detectLocale, locale, setLocale, translate } from "@code2verse/i18n/vue";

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
let isMounted = false;

async function initialize() {
  app = await createCreationApp();
  app.mount("#app");
  isMounted = true;
}

void initialize().catch(async (error) => {
  console.error("页面初始化失败：", error);
  if (isMounted) app?.unmount();
  createApp({
    render: () => h(ElResult, {
      icon: "error",
      title: translate("启动失败"),
      subTitle: error instanceof Error ? error.message : translate("无法加载应用，请重试。"),
    }, {
      extra: () => [h(ElButton, {
        type: "primary",
        onClick: () => window.location.reload(),
      }, () => translate("重试"))],
    }),
  }).mount("#app");
  await nextTick();
});
