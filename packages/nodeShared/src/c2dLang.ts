import { computed } from "vue";
import { locale } from "@code2verse/i18n/vue";

// Language of the Code2Verse Studio labels (c2d cards, story frames, stage bar). The c2d label tables carry
// Chinese and English (English terms from Code2Verse docs/c2d2v/glossary.yaml); English when the host locale
// is English, Chinese for every other locale. In a node plugin build `@code2verse/i18n/vue` is the host's own
// translator (pluginI18n), so this follows the host's language switch.

export type C2dLang = "zh" | "en";
export type C2dTerm = Record<C2dLang, string>;
export const DEFAULT_C2D_LANG: C2dLang = "zh";

export function c2dLangOf(value: unknown): C2dLang {
  return typeof value === "string" && value.toLowerCase().startsWith("en") ? "en" : DEFAULT_C2D_LANG;
}

/** Reactive: read it during render (or in a computed) and the labels switch with the host locale. */
export const c2dLang = computed<C2dLang>(() => c2dLangOf(locale.value));

export function currentC2dLang(): C2dLang {
  return c2dLang.value;
}

/** One label of a zh/en table in the current (or given) language. */
export function c2dText<K extends string>(table: Record<K, C2dTerm>, key: K, lang: C2dLang = currentC2dLang()): string {
  return table[key][lang];
}

/** Fill `{name}` placeholders of a label. */
export function c2dFormat(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all));
}
