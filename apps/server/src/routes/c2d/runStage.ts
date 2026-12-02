import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  stage: z.string().min(1).max(16),
  pauseAt02a: z.boolean().optional(),
  scriptText: z.string().max(200000).optional(),
  title: z.string().max(120).optional(),
  aspectRatio: z.string().max(16).optional(),
  executionMode: z.enum(["dry", "live"]).optional(),
  forceOverwrite: z.boolean().optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/runStage", { method: "POST", body: req.body });
});
