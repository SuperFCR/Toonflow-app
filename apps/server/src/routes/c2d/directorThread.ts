import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Router, type Response } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";
import { error, success } from "@/lib/responseFormat";
import u from "@/utils";

const router = Router();
const projectId = z.string().min(1).max(128).regex(/^[^/\\\0]+$/);
type Reply = { text: string; revision: string; locale: string; choice?: "quote" | "defer" };

const directorErrors: Record<number, string> = {
  7: "总导演没有返回可用的答复，请重新发送。",
  8: "总导演的订阅登录已失效，未切换到付费 API。",
  9: "当前订阅客户端不支持指定的导演模型，请检查客户端版本和模型权限。",
  10: "总导演的订阅额度不足或已限流，请稍后再试。",
  11: "等待总导演回复超时，请稍后重新发送。",
  12: "总导演客户端配置有误，请检查服务配置。",
  13: "总导演的订阅访问被拒绝，请检查订阅权限。",
  14: "总导演服务连接中断，请稍后重新发送。",
};

async function dialogue(res: Response, id: string, reply?: Reply) {
  res.set("Cache-Control", "no-store");
  const bridge = process.env.C2D_DIRECTOR_DIALOGUE;
  if (!bridge && !reply) return res.json(success({ enabled: false }));
  if (!bridge) return res.status(503).json(error("此服务尚未接入总导演", null, 503));

  // Only a user message can start a model turn. Keep project text out of process listings.
  const { PATH, TMPDIR, USER, LOGNAME } = process.env;
  const processResult = promisify(execFile)(bridge, [id, reply ? "reply" : "read"], {
    env: { PATH, TMPDIR, USER, LOGNAME, LANG: "C.UTF-8", OMP_NUM_THREADS: "1", OPENBLAS_NUM_THREADS: "1",
      C2D_ALLOW_NETWORK: reply && !reply.choice ? "1" : "0" },
    timeout: reply ? 110000 : 15000,
    maxBuffer: 2 * 1024 * 1024,
  });
  processResult.child.stdin?.end(reply && JSON.stringify(reply));
  try {
    const { stdout } = await processResult;
    return res.json(success(JSON.parse(stdout)));
  } catch (err) {
    const code = (err as { code?: number }).code;
    if (code === 4 && !reply) return res.json(success({ enabled: false }));
    if (code === 5) return res.status(409).json(error("总导演正在回复上一条消息，请稍候。", null, 409));
    if (code === 6) return res.status(409).json(error("导演提案或对话已更新，请查看后再发送。", null, 409));
    const message = directorErrors[code ?? 0] ?? "暂时无法连接总导演，请稍后重试。";
    return res.status(503).json(error(message, null, 503));
  }
}

router.get("/", validateFields({ projectId }, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return dialogue(res, req.query.projectId as string);
});

export default router.post("/", validateFields({
  projectId,
  text: z.string().trim().min(1).max(4000),
  choice: z.enum(["quote", "defer"]).optional(),
  revision: z.string().regex(/^[a-f0-9]{24}$/),
  locale: z.string().regex(/^[a-zA-Z-]{2,16}$/),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  const { projectId, text, revision, locale, choice } = req.body;
  return dialogue(res, projectId, { text, revision, locale, choice });
});
