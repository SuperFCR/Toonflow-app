import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  callId: z.string().min(1).max(128),
  takeId: z.string().min(1).max(256),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/selectTake", { method: "POST", body: req.body });
});
