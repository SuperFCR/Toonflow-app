import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  callId: z.string().min(1).max(128),
  promptOverride: z.string().max(20000).optional(),
  promptSlots: z.record(z.string(), z.string()).optional(),
  numTakes: z.number().int().min(1).max(3).optional(),
  model: z.string().max(128).optional(),
  executionMode: z.enum(["dry", "live"]).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/rollout", { method: "POST", body: req.body });
});
