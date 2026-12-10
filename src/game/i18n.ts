/**
 * i18n.ts — 中英文切换。语言选择持久化到 localStorage。
 * 用法：L("中文文案", "English text") —— 按当前语言取一。
 */

import { storage } from "./storage";

export type Lang = "zh" | "en";

let current: Lang = storage.get<Lang>("neck.lang", "en");
if (typeof document !== "undefined") document.title = current === "zh" ? "颈间律动" : "Neck Rhythm";

export function getLang(): Lang { return current; }

export function setLang(l: Lang): void {
  current = l;
  storage.set("neck.lang", l);
  if (typeof document !== "undefined") document.title = l === "zh" ? "颈间律动" : "Neck Rhythm";
}

export function toggleLang(): Lang {
  setLang(current === "zh" ? "en" : "zh");
  return current;
}

/** 按当前语言二选一 */
export function L(zh: string, en: string): string {
  return current === "zh" ? zh : en;
}
