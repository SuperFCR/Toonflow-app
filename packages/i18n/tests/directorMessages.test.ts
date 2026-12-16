import { expect, test } from "bun:test";
import sources from "../src/messageSources.json";
import en from "../src/locales/en.json";
import zh from "../src/locales/zhCn.json";

test("director, progress, retry and goal strings have translations with matching placeholders", () => {
  const relevant = /\/(directorThread\.ts|directorConversation\.vue|progressReply\.ts|runReport\.vue|directorRetry\.vue|runtime\/goal\.ts|conversation\/messageInput\.vue)$/;
  const fields = (text: string) => text.match(/\{\d+\}/g)?.sort() ?? [];
  const entries = Object.entries(sources).filter(([, files]) => files.some(name => relevant.test(name)));
  expect(entries.length).toBeGreaterThan(0);
  for (const [key] of entries) {
    const translation = en[key as keyof typeof en];
    expect(translation, key).toBeTruthy();
    expect(fields(translation), key).toEqual(fields(zh[key as keyof typeof zh]));
  }
});
