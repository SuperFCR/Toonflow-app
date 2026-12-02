import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.post("/", validateFields({
  projectId: z.string().max(128).optional(),
  resetLayout: z.boolean().optional(),
  sceneFilter: z.string().max(64).optional(),
  shotPage: z.number().int().min(1).max(999).optional(),
  shotPageSize: z.number().int().min(1).max(200).optional(),
  fallback: z.boolean().optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/syncCanvas", { method: "POST", body: req.body });
});
