import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7: registers the source text and the aspect ratio only; nothing is generated (the run dialog starts every run).
export default router.post("/", validateFields({
  title: z.string().max(120).optional(),
  scriptText: z.string().min(1).max(200000),
  aspectRatio: z.string().max(16).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/createProject", { method: "POST", body: req.body });
});
