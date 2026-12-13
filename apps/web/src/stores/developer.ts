import { defineStore } from "pinia";
import { migratedLocalStorage } from "@/lib/storageMigration";

export const useDeveloperStore = defineStore("developer", {
  state: () => ({ developerConfirmed: false }),
  persist: { key: "code2verse.developer", storage: migratedLocalStorage },
});
