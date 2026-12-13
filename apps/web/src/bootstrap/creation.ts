import { createApp, type App } from "vue";
import { createPinia } from "pinia";
import { createPersistedState } from "pinia-plugin-persistedstate";
import { actualPlatform } from "@/lib/platform";
import { pluginServerKey } from "@toonflow/plugin-server/vue";
import { createPluginServerHost } from "@/lib/pluginServer";

export async function createCreationApp(): Promise<App<Element>> {
  const [
    { default: appRoot }, { default: router }, { loadSettings, settingsStorage }, { registerLanguage },
    { registerDownloads }, { registerDesktopProtocol },
  ] = await Promise.all([
    import("@/App.vue"), import("@/router"), import("@/stores/settings"), import("@/lib/i18n"),
    import("@/lib/saveFile"), import("@/lib/desktopProtocol"),
  ]);
  await loadSettings();
  const app = createApp(appRoot);
  const pluginServer = createPluginServerHost();
  app.provide(pluginServerKey, pluginServer.createServer);
  app.onUnmount(pluginServer.dispose);
  app.onUnmount(registerLanguage());
  app.use(createPinia().use(createPersistedState({ storage: settingsStorage })));
  app.use(router);
  await router.isReady();
  app.onUnmount(registerDownloads());
  if (actualPlatform.isLocalDesktop) {
    app.onUnmount(registerDesktopProtocol());
  }
  return app;
}
