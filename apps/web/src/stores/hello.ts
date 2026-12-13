import { computed } from "vue";
import { defineStore } from "pinia";
import { readMigratedLocalStorage } from "@/lib/storageMigration";
import { customProviders, saveSettings, settings } from "@/stores/settings";

export const useHelloStore = defineStore("hello", () => {
  readMigratedLocalStorage("code2verse.hello");
  const completed = computed(() => settings.value.helloCompleted === true);

  async function load() {
    const cached = readMigratedLocalStorage("code2verse.hello");
    if (typeof settings.value.helloCompleted === "boolean") return completed.value;
    let previouslyCompleted = false;
    try {
      previouslyCompleted = JSON.parse(cached ?? "null")?.completed === true;
    } catch {
      // ACT: 旧缓存不可读时仍可从已配置的模型恢复。
    }
    if (previouslyCompleted || customProviders.value.some(provider => typeof provider.apiKey === "string" && provider.apiKey.trim() && provider.models.length))
      await complete();
    return completed.value;
  }

  async function complete() {
    await saveSettings(() => ({ helloCompleted: true }));
  }

  async function reset() {
    await saveSettings(() => ({ helloCompleted: false }));
  }

  return { completed, load, complete, reset };
});
