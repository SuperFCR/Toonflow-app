export const directorMime = "application/x-ndjson";
export const directorIdleMs = 90_000;
export const directorLimitMs = 305_000;
export const focusKinds = ["card", "shot", "call", "scene", "beat", "node"] as const;
export type FocusTarget = { id: string; kind?: typeof focusKinds[number]; title?: string; stage?: string };

/** Only single-line display text may join the director context as a canvas label. */
export function cleanFocusTitle(value: unknown) {
  if (typeof value !== "string") return;
  return value.replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/`{3,}|<\|[^<>]*\|>|<\s*\/?\s*[a-z][^<>]*>/gi, " ")
    .replace(/\s+/g, " ").trim().slice(0, 200).trimEnd() || undefined;
}

export type DirectorFrame<T> =
  | { type: "status"; phase: "preparing" | "thinking" | "finalizing"; text: string }
  | { type: "thinking" | "delta"; delta: string }
  | { type: "result"; thread: T }
  | { type: "error"; code?: number; status?: number; error_tag?: string; message?: string };

// The bridge may still print a single JSON document, including a pretty-printed one.
export function directorDecoder<T>() {
  const decoder = new TextDecoder();
  let buffer = "";
  let legacy = false;
  function parse(line: string): DirectorFrame<T> {
    const frame = JSON.parse(line);
    if (typeof frame?.enabled === "boolean" && !frame.type) return { type: "result", thread: frame };
    switch (frame?.type) {
      case "status":
        if (typeof frame.text === "string" && ["preparing", "thinking", "finalizing"].includes(frame.phase)) return frame;
        break;
      case "thinking":
      case "delta":
        if (typeof frame.delta === "string") return frame;
        break;
      case "result":
        if (typeof frame.thread?.enabled === "boolean") return frame;
        break;
      case "error":
        if (typeof frame.message === "string" || typeof frame.code === "number") return frame;
    }
    throw new SyntaxError("Invalid director frame");
  }
  return (chunk?: Uint8Array) => {
    buffer += decoder.decode(chunk, { stream: !!chunk });
    if (buffer.length > 2 * 1024 * 1024) throw new RangeError("Director frame too large");
    if (buffer.trimStart().startsWith("{\n") || buffer.trimStart().startsWith("{\r\n")) legacy = true;
    const lines = legacy ? [buffer] : buffer.split("\n");
    buffer = chunk ? lines.pop()! : "";
    return lines.filter(line => line.trim()).map(parse);
  };
}
