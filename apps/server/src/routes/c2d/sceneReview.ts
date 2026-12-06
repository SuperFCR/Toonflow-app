import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// B13: the semantic review of one web scene on the user's request. It calls the LLM, so the body must carry
// confirmLlm=true; the sidecar runs it as job stage03_scene_review (409 when the project is busy, 423 while a
// command-line runner holds it).
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  sceneId: z.string().min(1).max(128),
  confirmLlm: z.literal(true),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/sceneReview", { method: "POST", body: req.body, timeoutMs: 60000 });
});
