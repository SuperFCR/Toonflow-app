// ACT: 网页版只有浏览器形态；仅保留触屏指针与系统修饰键判断。
export const touchScreen = window.matchMedia("(any-pointer: coarse)").matches;
export const isWindows = /Windows/i.test(navigator.userAgent);
export const isMac = navigator.platform.includes("Mac");
