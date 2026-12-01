import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.post("/", validateFields({
  title: z.string().max(120).optional(),
  scriptText: z.string().min(1).max(200000),
  aspectRatio: z.string().max(16).optional(),
  pauseAt02a: z.boolean().optional(),
  autoBuild02b: z.boolean().optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/createProject", { method: "POST", body: req.body });
});
