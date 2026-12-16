import { spawn } from "node:child_process";
import { Router, type Request, type Response } from "express";
import { cleanFocusTitle, directorDecoder, directorIdleMs, directorLimitMs, directorMime, focusKinds, type DirectorFrame, type FocusTarget } from "@/lib/directorStream";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";
import { error, success } from "@/lib/responseFormat";
import u from "@/utils";

const router = Router();
const projectId = z.string().min(1).max(128).regex(/^[^/\\\0]+$/);
type Reply = { text: string; revision: string; locale: string; choice?: "quote" | "defer"; focusTargets?: FocusTarget[] };

const directorErrors: Record<number, string> = {
  5: "总导演正在回复上一条消息，请稍候。",
  6: "导演提案或对话已更新，请查看后再发送。",
  7: "总导演没有返回可用的答复，请重新发送。",
  8: "总导演的订阅登录已失效，未切换到付费 API。",
  9: "当前订阅客户端不支持指定的导演模型，请检查客户端版本和模型权限。",
  10: "总导演的订阅额度不足或已限流，请稍后再试。",
  11: "等待总导演回复超时，请稍后重新发送。",
  12: "总导演客户端配置有误，请检查服务配置。",
  13: "总导演的订阅访问被拒绝，请检查订阅权限。",
  14: "总导演服务连接中断，请稍后重新发送。",
};

async function dialogue(req: Request, res: Response, id: string, reply?: Reply) {
  const streaming = !!reply && !!req.get("Accept")?.includes(directorMime);
  res.set("Cache-Control", "no-store");
  if (streaming) res.set({ "Content-Type": directorMime + "; charset=utf-8", "X-Accel-Buffering": "no" });

  function fail(code: number, message = directorErrors[code] ?? "暂时无法连接总导演，请稍后重试。", status = code === 5 || code === 6 ? 409 : 503) {
    const body = error(message, null, status);
    if (streaming) return res.end(JSON.stringify({ type: "error", code, status, message: body.message }) + "\n");
    return res.status(status).json(body);
  }
  const bridge = process.env.C2D_DIRECTOR_DIALOGUE;
  if (!bridge && !reply) return res.json(success({ enabled: false }));
  if (!bridge) return fail(4, "此服务尚未接入总导演");

  const {
    PATH, TMPDIR, USER, LOGNAME, C2D_PYTHON,
    C2D_PROJECTS_ROOT, C2D_PROJECTS_DIR, C2D_DIRECTOR_THREADS_ROOT,
    C2D_STUDIO_DIRECTOR_CONFIG, C2D_STUDIO_CODEX, C2D_IMAGE_PROVIDER, C2D_IMAGE_MODEL,
  } = process.env;
  const child = spawn(bridge, [id, reply ? "reply" : "read", ...(streaming ? ["--stream-ndjson"] : [])], {
    env: {
      PATH, TMPDIR, USER, LOGNAME, C2D_PYTHON,
      C2D_PROJECTS_ROOT, C2D_PROJECTS_DIR, C2D_DIRECTOR_THREADS_ROOT,
      C2D_STUDIO_DIRECTOR_CONFIG, C2D_STUDIO_CODEX, C2D_IMAGE_PROVIDER, C2D_IMAGE_MODEL,
      LANG: "C.UTF-8", OMP_NUM_THREADS: "1", OPENBLAS_NUM_THREADS: "1",
      C2D_ALLOW_NETWORK: reply && !reply.choice ? "1" : "0",
    },
    stdio: ["pipe", "pipe", "ignore"],
  });
  let ended = false;
  let killTimer: ReturnType<typeof setTimeout> | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const limit = setTimeout(() => stop(11), reply ? directorLimitMs : 15000);
  const decode = directorDecoder<unknown>();
  let result: unknown;
  function stop(code?: number) {
    if (ended) return;
    ended = true;
    clearTimeout(idle);
    clearTimeout(limit);
    if (child.pid && child.exitCode == null && child.signalCode == null) {
      child.kill("SIGTERM");
      killTimer = setTimeout(() => {
        if (child.exitCode == null && child.signalCode == null) child.kill("SIGKILL");
      }, 2000);
    }
    if (code && !res.destroyed && !res.writableEnded) fail(code);
  }
  // A normal IncomingMessage close can mean the JSON request body was consumed.
  req.on("close", () => {
    if (!res.writableEnded && (!req.complete || req.aborted || req.socket.destroyed)) stop();
  });
  res.on("close", () => { if (!res.writableEnded) stop(); });
  function heartbeat() {
    clearTimeout(idle);
    idle = setTimeout(() => stop(11), directorIdleMs);
  }
  function forward(frames: DirectorFrame<unknown>[]) {
    for (const frame of frames) {
      if (ended) return;
      if (frame.type === "result") {
        result = frame.thread;
      } else if (frame.type === "error") {
        stop();
        fail(frame.code ?? 7, frame.message, frame.status);
      } else if (streaming && !res.write(JSON.stringify(frame) + "\n")) {
        child.stdout.pause();
        res.once("drain", () => child.stdout.resume());
      }
    }
  }
  if (streaming) res.flushHeaders();
  heartbeat();
  child.on("error", () => stop(14));
  child.stdin.on("error", err => {
    // A bridge that refuses a busy thread can exit before reading stdin. Preserve its exit code.
    if ((err as NodeJS.ErrnoException).code !== "EPIPE") stop(14);
  });
  child.stdout.on("error", () => stop(14));
  child.stdout.on("data", chunk => {
    if (ended) return;
    heartbeat();
    try { forward(decode(chunk)); } catch { stop(7); }
  });
  child.on("close", code => {
    clearTimeout(killTimer);
    if (ended) return;
    if (code === 4 && !reply) {
      stop();
      return res.json(success({ enabled: false }));
    }
    if (code !== 0) return stop(code ?? 14);
    try { forward(decode()); } catch { return stop(7); }
    if (ended) return;
    if (!result) return stop(7);
    stop();
    if (streaming) res.end(JSON.stringify({ type: "result", thread: result }) + "\n");
    else res.json(success(result));
  });
  if (res.destroyed || req.aborted) return stop();
  child.stdin.end(reply && JSON.stringify(reply));
}

router.get("/", validateFields({ projectId }, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return dialogue(req, res, req.query.projectId as string);
});

export default router.post("/", validateFields({
  projectId,
  text: z.string().trim().min(1).max(4000),
  choice: z.enum(["quote", "defer"]).optional(),
  focusTargets: z.array(z.object({
    id: z.string().min(1).max(128),
    kind: z.enum(focusKinds).optional(),
    title: z.string().max(200).optional(),
    stage: z.string().max(64).optional(),
  }).strict()).max(16).optional(),
  revision: z.string().regex(/^[a-f0-9]{24}$/),
  locale: z.string().regex(/^[a-zA-Z-]{2,16}$/),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  const { projectId, text, revision, locale, choice, focusTargets } = req.body;
  return dialogue(req, res, projectId, {
    text, revision, locale, choice,
    focusTargets: focusTargets?.map((target: FocusTarget) => ({ ...target, title: cleanFocusTitle(target.title) })),
  });
});
